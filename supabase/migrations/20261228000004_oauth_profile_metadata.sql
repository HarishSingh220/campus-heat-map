-- 20261228000004_oauth_profile_metadata.sql
-- OAuth profile metadata ingestion for new signups (Google, GitHub, email):
--   1. display_name: display_name -> full_name -> name -> user_name ->
--      preferred_username -> 'New reader' (trimmed, truncated to 80 chars,
--      never derived from email).
--   2. avatar_url: avatar_url -> picture (trimmed, blank counts as null); only
--      kept when it starts with 'https://' and is <= 500 characters, otherwise
--      stored as NULL. The table CHECK constraint only enforces <= 500, so the
--      https requirement is enforced here in the trigger function.
-- Existing public.profiles rows are NOT modified (on conflict (id) do nothing).
-- is_verified still defaults to false for all signups, including OAuth.
--
-- Apply as the `postgres` role (Supabase SQL editor or `supabase db push`).
-- Depends on: 20261228000001_profiles.sql, 20261228000003_privacy_hardening.sql.
-- Same function name/signature, so the existing on_auth_user_created trigger
-- picks up the new body automatically. No API schema change, so no PostgREST
-- schema reload notification is needed.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display_name text;
  v_avatar_url text;
begin
  -- 1. Display name resolution (trimmed; blank/whitespace-only is missing).
  --    a. display_name
  v_display_name := nullif(btrim(new.raw_user_meta_data ->> 'display_name'), '');
  --    b. full_name
  if v_display_name is null then
    v_display_name := nullif(btrim(new.raw_user_meta_data ->> 'full_name'), '');
  end if;
  --    c. name
  if v_display_name is null then
    v_display_name := nullif(btrim(new.raw_user_meta_data ->> 'name'), '');
  end if;
  --    d. user_name (GitHub)
  if v_display_name is null then
    v_display_name := nullif(btrim(new.raw_user_meta_data ->> 'user_name'), '');
  end if;
  --    e. preferred_username
  if v_display_name is null then
    v_display_name := nullif(btrim(new.raw_user_meta_data ->> 'preferred_username'), '');
  end if;
  --    f. Neutral fallback, truncated to 80 characters so the CHECK constraint
  --       can never make signup fail. Never derive from email.
  v_display_name := coalesce(left(v_display_name, 80), 'New reader');

  -- 2. Avatar URL: avatar_url, else picture; trimmed, blank counts as null.
  v_avatar_url := nullif(btrim(new.raw_user_meta_data ->> 'avatar_url'), '');
  if v_avatar_url is null then
    v_avatar_url := nullif(btrim(new.raw_user_meta_data ->> 'picture'), '');
  end if;

  -- Only store https:// URLs that fit the profiles.avatar_url CHECK (<= 500).
  if v_avatar_url is not null
     and (left(v_avatar_url, 8) <> 'https://' or char_length(v_avatar_url) > 500)
  then
    v_avatar_url := null;
  end if;

  -- 3. Insert the profile. Existing rows are never overwritten.
  insert into public.profiles (id, display_name, avatar_url)
  values (new.id, v_display_name, v_avatar_url)
  on conflict (id) do nothing;

  return new;
end;
$$;

-- Trigger functions do not need EXECUTE for callers; keep the function off the
-- Data API / RPC surface, same as previous migrations.
revoke all on function public.handle_new_user() from public, anon, authenticated;
