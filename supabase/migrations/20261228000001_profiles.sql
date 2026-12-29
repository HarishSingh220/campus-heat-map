-- 20261228000001_profiles.sql
-- Public reader profiles (one row per Supabase Auth user), profile RLS,
-- updated_at maintenance and the auth.users signup trigger.
--
-- Apply as the `postgres` role (Supabase SQL editor or `supabase db push`).
-- Depends on: Supabase Auth (`auth.users`, `auth.uid()`).

-- ---------------------------------------------------------------------------
-- Table: public.profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key
    references auth.users (id) on delete cascade,
  display_name text not null default 'New reader'
    constraint profiles_display_name_length
      check (char_length(display_name) between 1 and 80),
  avatar_url text
    constraint profiles_avatar_url_length
      check (avatar_url is null or char_length(avatar_url) <= 500),
  bio text
    constraint profiles_bio_length
      check (bio is null or char_length(bio) <= 300),
  is_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row Level Security (enabled in the same migration that creates the table)
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;

-- Every signed-in user can read every profile (author names/avatars in the forum).
drop policy if exists profiles_select_authenticated on public.profiles;
create policy profiles_select_authenticated
  on public.profiles
  for select
  to authenticated
  using (true);

-- A user can update only their own profile row. Column-level privileges below
-- further limit which columns can be changed.
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- No INSERT/DELETE policies: rows are created by the auth trigger / backfill
-- and removed by the ON DELETE CASCADE when the auth user is deleted.

-- ---------------------------------------------------------------------------
-- Privileges
-- Supabase default privileges grant ALL on new public tables to anon and
-- authenticated. Strip everything from PUBLIC/anon/authenticated first, then
-- grant only what the Data API needs. service_role keeps its defaults.
-- ---------------------------------------------------------------------------
revoke all on table public.profiles from public, anon, authenticated;

grant select on table public.profiles to authenticated;

-- Not granted: id, created_at, is_verified. Those change only via SQL /
-- service_role, never from a user token.
grant update (display_name, avatar_url, bio, updated_at)
  on table public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Function/trigger: keep updated_at accurate on every UPDATE
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.touch_updated_at() from public, anon, authenticated;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Function: create a profile when a new auth user is inserted
-- SECURITY DEFINER because the trigger fires from the auth schema, which does
-- not have privileges on public.profiles. search_path is pinned empty and all
-- objects are schema-qualified.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display_name text;
begin
  -- 1. display_name from auth metadata (trimmed; blank counts as missing).
  v_display_name := nullif(btrim(new.raw_user_meta_data ->> 'display_name'), '');

  -- 2. Fallback: local part of the email address before '@'.
  if v_display_name is null then
    v_display_name := nullif(btrim(split_part(coalesce(new.email, ''), '@', 1)), '');
  end if;

  -- 3. Final fallback, and truncate to 80 characters so the CHECK constraint
  --    can never make signup fail.
  v_display_name := coalesce(left(v_display_name, 80), 'New reader');

  insert into public.profiles (id, display_name)
  values (new.id, v_display_name)
  on conflict (id) do nothing;

  return new;
end;
$$;

-- Trigger functions do not need EXECUTE for callers, so remove the default
-- PUBLIC grant to keep the function off the Data API / RPC surface.
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Backfill: profiles for auth users that already exist
-- Uses the same display_name logic as handle_new_user().
-- ---------------------------------------------------------------------------
insert into public.profiles (id, display_name)
select
  u.id,
  coalesce(
    left(
      coalesce(
        nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''),
        nullif(btrim(split_part(coalesce(u.email, ''), '@', 1)), '')
      ),
      80
    ),
    'New reader'
  )
from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Trigger on auth.users
-- ---------------------------------------------------------------------------
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();
