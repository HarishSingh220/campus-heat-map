-- 20270101000009_societies_events.sql
-- Wave 1: official societies/roles/claims/followers, event dates/status/
-- lifecycle fields on public.forum_topics, RSVP capacity + waitlist, and
-- audience-safe aggregate RPCs.
--
-- Apply as the `postgres` role (Supabase SQL editor or `supabase db push`).
-- Depends on: 20261228000001_profiles.sql (profiles, touch_updated_at),
-- 20261228000002_forum.sql (forum_topics, forum_comments, forum_reactions),
-- 20261230000006_admin.sql (admin_audit_log service_role grants),
-- 20261230000008_auth_data_layer.sql (auth_identity_allowed(), restrictive
-- identity policies on existing tables).
--
-- Re-runnable: create table/index/if not exists, add column if not exists,
-- named CHECK/FK constraints guarded by pg_constraint checks, drop policy/
-- trigger if exists before create, create or replace functions, idempotent
-- revoke/grant and notify. Does not touch existing data except backfilling
-- NULL starts_at/ends_at values on forum_topics once.

-- ===========================================================================
-- 1. public.societies
-- ===========================================================================
create table if not exists public.societies (
  id uuid primary key default gen_random_uuid(),
  name text not null
    constraint societies_name_length
      check (char_length(name) between 1 and 120),
  slug text not null
    constraint societies_slug_format
      check (
        char_length(slug) between 1 and 80
        and slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
      ),
  description text
    constraint societies_description_length
      check (description is null or char_length(description) <= 2000),
  logo_url text
    constraint societies_logo_url_format
      check (
        logo_url is null
        or (char_length(logo_url) <= 500 and left(logo_url, 8) = 'https://')
      ),
  contact_email text
    constraint societies_contact_email_format
      check (
        contact_email is null
        or (
          char_length(contact_email) <= 254
          and contact_email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
        )
      ),
  website_url text
    constraint societies_website_url_format
      check (
        website_url is null
        or (char_length(website_url) <= 500 and left(website_url, 8) = 'https://')
      ),
  instagram_url text
    constraint societies_instagram_url_format
      check (
        instagram_url is null
        or (char_length(instagram_url) <= 500 and left(instagram_url, 8) = 'https://')
      ),
  linkedin_url text
    constraint societies_linkedin_url_format
      check (
        linkedin_url is null
        or (char_length(linkedin_url) <= 500 and left(linkedin_url, 8) = 'https://')
      ),
  verified_at timestamptz,
  created_by uuid
    references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint societies_slug_key unique (slug)
);

create index if not exists societies_verified_at_idx
  on public.societies (verified_at);

drop trigger if exists societies_set_updated_at on public.societies;
create trigger societies_set_updated_at
  before update on public.societies
  for each row
  execute function public.touch_updated_at();

alter table public.societies enable row level security;

drop policy if exists societies_select_authenticated on public.societies;
create policy societies_select_authenticated
  on public.societies
  for select
  to authenticated
  using (true);

drop policy if exists societies_require_allowed_identity on public.societies;
create policy societies_require_allowed_identity
  on public.societies
  as restrictive
  for all
  to authenticated
  using (public.auth_identity_allowed())
  with check (public.auth_identity_allowed());

revoke all on table public.societies from public, anon, authenticated;
grant select on table public.societies to authenticated;
grant all on table public.societies to service_role;

-- ===========================================================================
-- 2. public.society_members
-- ===========================================================================
create table if not exists public.society_members (
  society_id uuid not null
    references public.societies (id) on delete cascade,
  user_id uuid not null
    references public.profiles (id) on delete cascade,
  role text not null
    constraint society_members_role_allowed
      check (role in ('owner', 'editor', 'viewer')),
  created_at timestamptz not null default now(),
  constraint society_members_pkey primary key (society_id, user_id)
);

create index if not exists society_members_user_id_idx
  on public.society_members (user_id);

alter table public.society_members enable row level security;

drop policy if exists society_members_select_authenticated on public.society_members;
drop policy if exists society_members_select_own on public.society_members;
create policy society_members_select_own
  on public.society_members
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists society_members_require_allowed_identity on public.society_members;
create policy society_members_require_allowed_identity
  on public.society_members
  as restrictive
  for all
  to authenticated
  using (public.auth_identity_allowed())
  with check (public.auth_identity_allowed());

revoke all on table public.society_members from public, anon, authenticated;
grant select on table public.society_members to authenticated;
grant all on table public.society_members to service_role;

-- ===========================================================================
-- 3. public.society_claims
-- ===========================================================================
create table if not exists public.society_claims (
  id uuid primary key default gen_random_uuid(),
  society_id uuid not null
    references public.societies (id) on delete cascade,
  user_id uuid not null
    references public.profiles (id) on delete cascade,
  message text not null
    constraint society_claims_message_length
      check (char_length(message) between 10 and 1000),
  status text not null default 'pending'
    constraint society_claims_status_allowed
      check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid
    references public.profiles (id) on delete set null
);

create unique index if not exists society_claims_pending_unique
  on public.society_claims (society_id, user_id)
  where status = 'pending';

create index if not exists society_claims_society_id_idx
  on public.society_claims (society_id);
create index if not exists society_claims_user_id_idx
  on public.society_claims (user_id);
create index if not exists society_claims_status_idx
  on public.society_claims (status);
create index if not exists society_claims_reviewed_by_idx
  on public.society_claims (reviewed_by);

alter table public.society_claims enable row level security;

drop policy if exists society_claims_select_own on public.society_claims;
create policy society_claims_select_own
  on public.society_claims
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists society_claims_insert_own on public.society_claims;
create policy society_claims_insert_own
  on public.society_claims
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and reviewed_at is null
    and reviewed_by is null
  );

drop policy if exists society_claims_require_allowed_identity on public.society_claims;
create policy society_claims_require_allowed_identity
  on public.society_claims
  as restrictive
  for all
  to authenticated
  using (public.auth_identity_allowed())
  with check (public.auth_identity_allowed());

revoke all on table public.society_claims from public, anon, authenticated;
grant select on table public.society_claims to authenticated;
-- Column-level INSERT so the database fills id/created_at defaults and a
-- claimant cannot backdate or future-date their claim to game the queue.
grant insert (society_id, user_id, message, status)
  on table public.society_claims to authenticated;
grant all on table public.society_claims to service_role;

-- ===========================================================================
-- 4. public.society_followers
-- ===========================================================================
create table if not exists public.society_followers (
  society_id uuid not null
    references public.societies (id) on delete cascade,
  user_id uuid not null
    references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint society_followers_pkey primary key (society_id, user_id)
);

create index if not exists society_followers_society_id_idx
  on public.society_followers (society_id);

alter table public.society_followers enable row level security;

drop policy if exists society_followers_select_own on public.society_followers;
create policy society_followers_select_own
  on public.society_followers
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists society_followers_require_allowed_identity on public.society_followers;
create policy society_followers_require_allowed_identity
  on public.society_followers
  as restrictive
  for all
  to authenticated
  using (public.auth_identity_allowed())
  with check (public.auth_identity_allowed());

revoke all on table public.society_followers from public, anon, authenticated;
grant select on table public.society_followers to authenticated;
grant all on table public.society_followers to service_role;

-- ===========================================================================
-- 5. Alter public.forum_topics: event lifecycle, society, capacity
-- ===========================================================================
alter table public.forum_topics
  add column if not exists starts_at timestamptz,
  add column if not exists ends_at timestamptz,
  add column if not exists all_day boolean not null default false,
  add column if not exists timezone text not null default 'Asia/Kolkata',
  add column if not exists status text not null default 'published',
  add column if not exists cancelled_reason text,
  add column if not exists rescheduled_from timestamptz,
  add column if not exists pinned_update text,
  add column if not exists society_id uuid,
  add column if not exists capacity integer,
  add column if not exists waitlist_enabled boolean not null default false;

-- Backfill existing topics once; re-running only touches NULL values.
update public.forum_topics
set starts_at = coalesce(created_at, now())
where starts_at is null;

update public.forum_topics
set ends_at = starts_at + interval '2 hours'
where ends_at is null;

alter table public.forum_topics
  alter column starts_at set not null,
  alter column ends_at set not null;

-- Named CHECK / FK constraints added idempotently (re-run safe).
do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'forum_topics_society_id_fkey'
      and conrelid = 'public.forum_topics'::regclass
  ) then
    alter table public.forum_topics
      add constraint forum_topics_society_id_fkey
      foreign key (society_id) references public.societies (id)
      on delete set null;
  end if;

  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'forum_topics_timezone_length'
      and conrelid = 'public.forum_topics'::regclass
  ) then
    alter table public.forum_topics
      add constraint forum_topics_timezone_length
      check (char_length(timezone) between 1 and 64);
  end if;

  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'forum_topics_status_allowed'
      and conrelid = 'public.forum_topics'::regclass
  ) then
    alter table public.forum_topics
      add constraint forum_topics_status_allowed
      check (status in ('draft', 'published', 'cancelled', 'rescheduled', 'completed'));
  end if;

  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'forum_topics_cancelled_reason_length'
      and conrelid = 'public.forum_topics'::regclass
  ) then
    alter table public.forum_topics
      add constraint forum_topics_cancelled_reason_length
      check (cancelled_reason is null or char_length(cancelled_reason) <= 500);
  end if;

  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'forum_topics_cancelled_reason_required'
      and conrelid = 'public.forum_topics'::regclass
  ) then
    alter table public.forum_topics
      add constraint forum_topics_cancelled_reason_required
      check (
        status <> 'cancelled'
        or (cancelled_reason is not null and char_length(btrim(cancelled_reason)) > 0)
      );
  end if;

  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'forum_topics_pinned_update_length'
      and conrelid = 'public.forum_topics'::regclass
  ) then
    alter table public.forum_topics
      add constraint forum_topics_pinned_update_length
      check (pinned_update is null or char_length(pinned_update) <= 500);
  end if;

  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'forum_topics_capacity_range'
      and conrelid = 'public.forum_topics'::regclass
  ) then
    alter table public.forum_topics
      add constraint forum_topics_capacity_range
      check (capacity is null or (capacity >= 1 and capacity <= 10000));
  end if;

  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'forum_topics_ends_after_starts'
      and conrelid = 'public.forum_topics'::regclass
  ) then
    alter table public.forum_topics
      add constraint forum_topics_ends_after_starts
      check (ends_at > starts_at);
  end if;
end;
$$;

create index if not exists forum_topics_starts_at_idx
  on public.forum_topics (starts_at);
create index if not exists forum_topics_society_id_starts_at_idx
  on public.forum_topics (society_id, starts_at);
create index if not exists forum_topics_status_ends_at_idx
  on public.forum_topics (status, ends_at);

-- ===========================================================================
-- Helper: public.is_society_manager(uuid)
-- SECURITY DEFINER so policies can check membership without exposing the rest
-- of society_members (which is own-rows-only under RLS).
-- ===========================================================================
create or replace function public.is_society_manager(p_society_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.auth_identity_allowed()
    and auth.uid() is not null
    and p_society_id is not null
    and exists (
      select 1
      from public.society_members m
      where m.society_id = p_society_id
        and m.user_id = auth.uid()
        and m.role in ('owner', 'editor')
    );
$$;

revoke all on function public.is_society_manager(uuid) from public, anon;
grant execute on function public.is_society_manager(uuid) to authenticated;

-- forum_topics: hide drafts from everyone except the author and society managers.
drop policy if exists forum_topics_select_authenticated on public.forum_topics;
create policy forum_topics_select_authenticated
  on public.forum_topics
  for select
  to authenticated
  using (
    status <> 'draft'
    or author_id = (select auth.uid())
    or (society_id is not null and public.is_society_manager(society_id))
  );

-- Direct insert: verified author for personal events, or society manager for
-- society events; only draft/published; ends in the future and after start.
drop policy if exists forum_topics_insert_verified_author on public.forum_topics;
create policy forum_topics_insert_verified_author
  on public.forum_topics
  for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    and status in ('draft', 'published')
    and ends_at > starts_at
    and ends_at > now()
    and (
      (
        society_id is null
        and exists (
          select 1
          from public.profiles p
          where p.id = (select auth.uid())
            and p.is_verified
        )
      )
      or (
        society_id is not null
        and public.is_society_manager(society_id)
      )
    )
  );

-- Update: author or society manager. Final row must keep ownership rules and
-- either remain in the future or be closed (cancelled/completed).
drop policy if exists forum_topics_update_author_or_society_manager on public.forum_topics;
create policy forum_topics_update_author_or_society_manager
  on public.forum_topics
  for update
  to authenticated
  using (
    author_id = (select auth.uid())
    or (society_id is not null and public.is_society_manager(society_id))
  )
  with check (
    (
      (society_id is null and author_id = (select auth.uid()))
      or (society_id is not null and public.is_society_manager(society_id))
    )
    and (ends_at > now() or status in ('cancelled', 'completed'))
  );

-- DELETE policy forum_topics_delete_own stays as-is (author only).

-- Draft visibility defense in depth: comments and reactions can only be
-- selected/inserted when the referenced forum_topics row is visible under its
-- own RLS (draft topics are hidden from non-authors/non-managers). The
-- EXISTS subquery is table-qualified to avoid ambiguity with policy columns.
drop policy if exists forum_comments_select_authenticated on public.forum_comments;
create policy forum_comments_select_authenticated
  on public.forum_comments
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.forum_topics t
      where t.id = forum_comments.topic_id
    )
  );

drop policy if exists forum_comments_insert_own on public.forum_comments;
create policy forum_comments_insert_own
  on public.forum_comments
  for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1
      from public.forum_topics t
      where t.id = forum_comments.topic_id
    )
  );

drop policy if exists forum_reactions_insert_own on public.forum_reactions;
create policy forum_reactions_insert_own
  on public.forum_reactions
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.forum_topics t
      where t.id = forum_reactions.topic_id
    )
  );

-- society_id is intentionally excluded from the authenticated UPDATE column
-- grant so a direct PostgREST PATCH cannot move an event to another society.
-- service_role keeps table-level UPDATE for admin reassignment. The trigger
-- below is defense in depth in case a column grant is widened by mistake.
create or replace function public.guard_forum_topics_society_id()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.society_id is distinct from old.society_id
     and current_user not in ('postgres', 'service_role', 'supabase_admin')
  then
    raise exception 'society_id is immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_forum_topics_society_id()
  from public, anon, authenticated;

drop trigger if exists forum_topics_guard_society_id on public.forum_topics;
create trigger forum_topics_guard_society_id
  before update of society_id on public.forum_topics
  for each row
  execute function public.guard_forum_topics_society_id();

revoke all on table public.forum_topics from public, anon, authenticated;
grant select, insert, delete on table public.forum_topics to authenticated;
grant update (
  event_name, description, host, society, location_name, location_lat,
  location_lng, location_place_id, starts_at, ends_at, all_day, timezone,
  status, cancelled_reason, rescheduled_from, pinned_update,
  capacity, waitlist_enabled, updated_at
) on table public.forum_topics to authenticated;
grant select, insert, update, delete on table public.forum_topics to service_role;

-- admin_audit_log: service_role insert/select remains from 0006.
grant select, insert on table public.admin_audit_log to service_role;
grant usage, select on sequence public.admin_audit_log_id_seq to service_role;

-- ===========================================================================
-- public.forum_event_rsvps
-- ===========================================================================
create table if not exists public.forum_event_rsvps (
  topic_id uuid not null
    references public.forum_topics (id) on delete cascade,
  user_id uuid not null
    references public.profiles (id) on delete cascade,
  status text not null
    constraint forum_event_rsvps_status_allowed
      check (status in ('going', 'interested', 'not_going')),
  waitlisted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint forum_event_rsvps_pkey primary key (topic_id, user_id)
);

create index if not exists forum_event_rsvps_topic_status_waitlisted_idx
  on public.forum_event_rsvps (topic_id, status, waitlisted);
create index if not exists forum_event_rsvps_user_id_idx
  on public.forum_event_rsvps (user_id);

drop trigger if exists forum_event_rsvps_set_updated_at on public.forum_event_rsvps;
create trigger forum_event_rsvps_set_updated_at
  before update on public.forum_event_rsvps
  for each row
  execute function public.touch_updated_at();

alter table public.forum_event_rsvps enable row level security;

drop policy if exists forum_event_rsvps_select_own on public.forum_event_rsvps;
create policy forum_event_rsvps_select_own
  on public.forum_event_rsvps
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists forum_event_rsvps_require_allowed_identity on public.forum_event_rsvps;
create policy forum_event_rsvps_require_allowed_identity
  on public.forum_event_rsvps
  as restrictive
  for all
  to authenticated
  using (public.auth_identity_allowed())
  with check (public.auth_identity_allowed());

revoke all on table public.forum_event_rsvps from public, anon, authenticated;
grant select on table public.forum_event_rsvps to authenticated;
grant all on table public.forum_event_rsvps to service_role;

-- ===========================================================================
-- RPC A: public.society_follow_summaries(uuid[])
-- ===========================================================================
create or replace function public.society_follow_summaries(p_society_ids uuid[])
returns table (
  society_id uuid,
  follower_count bigint,
  following boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.auth_identity_allowed() or p_society_ids is null then
    return;
  end if;

  return query
  select
    d.society_id,
    (
      select count(*)::bigint
      from public.society_followers f
      where f.society_id = d.society_id
    ) as follower_count,
    exists (
      select 1
      from public.society_followers f
      where f.society_id = d.society_id
        and f.user_id = v_uid
    ) as following
  from (
    select distinct s as society_id
    from unnest(p_society_ids) as s
    where s is not null
  ) d;
end;
$$;

revoke all on function public.society_follow_summaries(uuid[]) from public, anon;
grant execute on function public.society_follow_summaries(uuid[]) to authenticated;

-- ===========================================================================
-- RPC B: public.set_society_follow(uuid, boolean)
-- ===========================================================================
create or replace function public.set_society_follow(p_society_id uuid, p_follow boolean)
returns table (
  society_id uuid,
  following boolean,
  follower_count bigint
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_count bigint;
begin
  if v_uid is null or not public.auth_identity_allowed() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_society_id is null then
    raise exception 'society_not_found' using errcode = 'P0002';
  end if;
  if p_follow is null then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  -- A user can only follow a verified society, but may always unfollow a
  -- society that later becomes unverified (or was verified when followed).
  if not exists (
    select 1
    from public.societies s
    where s.id = p_society_id
      and (not p_follow or s.verified_at is not null)
  ) then
    raise exception 'society_not_found' using errcode = 'P0002';
  end if;

  if p_follow then
    insert into public.society_followers (society_id, user_id)
    values (p_society_id, v_uid)
    on conflict (society_id, user_id) do nothing;
  else
    delete from public.society_followers f
    where f.society_id = p_society_id
      and f.user_id = v_uid;
  end if;

  select count(*)::bigint
  into v_count
  from public.society_followers f
  where f.society_id = p_society_id;

  return query
  select p_society_id as society_id,
         p_follow as following,
         v_count as follower_count;
end;
$$;

revoke all on function public.set_society_follow(uuid, boolean) from public, anon;
grant execute on function public.set_society_follow(uuid, boolean) to authenticated;

-- ===========================================================================
-- RPC C: public.forum_event_rsvp_summaries(uuid[])
-- ===========================================================================
create or replace function public.forum_event_rsvp_summaries(p_topic_ids uuid[])
returns table (
  topic_id uuid,
  going_count bigint,
  interested_count bigint,
  waitlisted_count bigint,
  my_status text,
  my_waitlisted boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.auth_identity_allowed() or p_topic_ids is null then
    return;
  end if;

  return query
  select
    d.topic_id,
    (
      select count(*)::bigint
      from public.forum_event_rsvps r
      where r.topic_id = d.topic_id
        and r.status = 'going'
        and not r.waitlisted
    ) as going_count,
    (
      select count(*)::bigint
      from public.forum_event_rsvps r
      where r.topic_id = d.topic_id
        and r.status = 'interested'
    ) as interested_count,
    (
      select count(*)::bigint
      from public.forum_event_rsvps r
      where r.topic_id = d.topic_id
        and r.status = 'going'
        and r.waitlisted
    ) as waitlisted_count,
    (
      select r.status
      from public.forum_event_rsvps r
      where r.topic_id = d.topic_id
        and r.user_id = v_uid
    ) as my_status,
    coalesce(
      (
        select r.waitlisted
        from public.forum_event_rsvps r
        where r.topic_id = d.topic_id
          and r.user_id = v_uid
      ),
      false
    ) as my_waitlisted
  from (
    select distinct t as topic_id
    from unnest(p_topic_ids) as t
    where t is not null
  ) d;
end;
$$;

revoke all on function public.forum_event_rsvp_summaries(uuid[]) from public, anon;
grant execute on function public.forum_event_rsvp_summaries(uuid[]) to authenticated;

-- ===========================================================================
-- RPC D: public.set_event_rsvp(uuid, text)
-- ===========================================================================
create or replace function public.set_event_rsvp(p_topic_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_topic record;
  v_capacity integer;
  v_waitlist_enabled boolean;
  v_going integer;
  v_waitlisted boolean := false;
  v_keep_spot boolean := false;
  v_next_user uuid;
  v_going_count bigint;
  v_interested_count bigint;
  v_waitlisted_count bigint;
  v_my_status text;
  v_my_waitlisted boolean;
begin
  if v_uid is null or not public.auth_identity_allowed() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_topic_id is null then
    raise exception 'topic_not_found' using errcode = 'P0002';
  end if;
  if p_status is null or p_status not in ('going', 'interested', 'not_going') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;

  select t.id, t.author_id, t.status, t.ends_at, t.capacity,
         t.waitlist_enabled, t.society_id
    into v_topic
  from public.forum_topics t
  where t.id = p_topic_id
  for update;

  if not found then
    raise exception 'topic_not_found' using errcode = 'P0002';
  end if;

  if v_topic.status = 'draft'
     and v_topic.author_id <> v_uid
     and not (
       v_topic.society_id is not null
       and public.is_society_manager(v_topic.society_id)
     )
  then
    raise exception 'topic_not_found' using errcode = 'P0002';
  end if;

  if v_topic.status not in ('published', 'rescheduled')
     or v_topic.ends_at <= now()
  then
    raise exception 'event_closed' using errcode = 'P0001';
  end if;

  v_capacity := v_topic.capacity;
  v_waitlist_enabled := v_topic.waitlist_enabled;

  -- FIFO fairness: before a new 'going' request takes any free slot, promote
  -- existing waitlisted rows into all available slots first. This also keeps
  -- a waitlisted caller subject to FIFO if earlier waitlisted rows exist.
  if p_status = 'going' and v_capacity is not null then
    loop
      select count(*)::integer
        into v_going
      from public.forum_event_rsvps r
      where r.topic_id = p_topic_id
        and r.status = 'going'
        and not r.waitlisted;
      exit when v_going >= v_capacity;

      select r.user_id
        into v_next_user
      from public.forum_event_rsvps r
      where r.topic_id = p_topic_id
        and r.status = 'going'
        and r.waitlisted
      order by r.updated_at asc, r.created_at asc
      limit 1;

      exit when v_next_user is null;

      update public.forum_event_rsvps r
      set waitlisted = false
      where r.topic_id = p_topic_id
        and r.user_id = v_next_user;

      v_next_user := null;
    end loop;
  end if;

  if p_status = 'going' then
    if v_capacity is not null then
      select count(*)::integer
        into v_going
      from public.forum_event_rsvps r
      where r.topic_id = p_topic_id
        and r.status = 'going'
        and not r.waitlisted
        and r.user_id <> v_uid;

      if v_going >= v_capacity then
        select exists (
          select 1
          from public.forum_event_rsvps r
          where r.topic_id = p_topic_id
            and r.user_id = v_uid
            and r.status = 'going'
            and not r.waitlisted
        ) into v_keep_spot;

        if v_keep_spot then
          v_waitlisted := false;
        elsif v_waitlist_enabled then
          v_waitlisted := true;
        else
          raise exception 'event_full' using errcode = 'P0001';
        end if;
      else
        v_waitlisted := false;
      end if;
    else
      v_waitlisted := false;
    end if;
  else
    v_waitlisted := false;
  end if;

  insert into public.forum_event_rsvps as r (topic_id, user_id, status, waitlisted)
  values (p_topic_id, v_uid, p_status, v_waitlisted)
  on conflict (topic_id, user_id) do update
    set status = excluded.status,
        waitlisted = excluded.waitlisted,
        updated_at = now()
    where r.status is distinct from excluded.status
       or r.waitlisted is distinct from excluded.waitlisted;

  -- Promote earliest waitlisted going rows when slots are available.
  if v_capacity is not null then
    loop
      select count(*)::integer
        into v_going
      from public.forum_event_rsvps r
      where r.topic_id = p_topic_id
        and r.status = 'going'
        and not r.waitlisted;
      exit when v_going >= v_capacity;

      select r.user_id
        into v_next_user
      from public.forum_event_rsvps r
      where r.topic_id = p_topic_id
        and r.status = 'going'
        and r.waitlisted
      order by r.updated_at asc, r.created_at asc
      limit 1;

      exit when v_next_user is null;

      update public.forum_event_rsvps r
      set waitlisted = false
      where r.topic_id = p_topic_id
        and r.user_id = v_next_user;

      v_next_user := null;
    end loop;
  end if;

  select
    count(*) filter (where r.status = 'going' and not r.waitlisted),
    count(*) filter (where r.status = 'interested'),
    count(*) filter (where r.status = 'going' and r.waitlisted)
    into v_going_count, v_interested_count, v_waitlisted_count
  from public.forum_event_rsvps r
  where r.topic_id = p_topic_id;

  select r.status, r.waitlisted
    into v_my_status, v_my_waitlisted
  from public.forum_event_rsvps r
  where r.topic_id = p_topic_id
    and r.user_id = v_uid;

  return jsonb_build_object(
    'topic_id', p_topic_id,
    'my_status', v_my_status,
    'my_waitlisted', coalesce(v_my_waitlisted, false),
    'going_count', v_going_count,
    'interested_count', v_interested_count,
    'waitlisted_count', v_waitlisted_count
  );
end;
$$;

revoke all on function public.set_event_rsvp(uuid, text) from public, anon;
grant execute on function public.set_event_rsvp(uuid, text) to authenticated;

-- ===========================================================================
-- RPC F: public.clear_event_rsvp(uuid)
-- ===========================================================================
create or replace function public.clear_event_rsvp(p_topic_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_topic record;
  v_capacity integer;
  v_going integer;
  v_next_user uuid;
  v_going_count bigint;
  v_interested_count bigint;
  v_waitlisted_count bigint;
begin
  if v_uid is null or not public.auth_identity_allowed() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_topic_id is null then
    raise exception 'topic_not_found' using errcode = 'P0002';
  end if;

  select t.id, t.author_id, t.status, t.ends_at, t.capacity, t.society_id
    into v_topic
  from public.forum_topics t
  where t.id = p_topic_id
  for update;

  if not found then
    raise exception 'topic_not_found' using errcode = 'P0002';
  end if;

  if v_topic.status = 'draft'
     and v_topic.author_id <> v_uid
     and not (
       v_topic.society_id is not null
       and public.is_society_manager(v_topic.society_id)
     )
  then
    raise exception 'topic_not_found' using errcode = 'P0002';
  end if;

  if v_topic.status not in ('published', 'rescheduled')
     or v_topic.ends_at <= now()
  then
    raise exception 'event_closed' using errcode = 'P0001';
  end if;

  v_capacity := v_topic.capacity;

  delete from public.forum_event_rsvps r
  where r.topic_id = p_topic_id
    and r.user_id = v_uid;

  -- Promote earliest waitlisted going rows if a slot was freed.
  if v_capacity is not null then
    loop
      select count(*)::integer
        into v_going
      from public.forum_event_rsvps r
      where r.topic_id = p_topic_id
        and r.status = 'going'
        and not r.waitlisted;
      exit when v_going >= v_capacity;

      select r.user_id
        into v_next_user
      from public.forum_event_rsvps r
      where r.topic_id = p_topic_id
        and r.status = 'going'
        and r.waitlisted
      order by r.updated_at asc, r.created_at asc
      limit 1;

      exit when v_next_user is null;

      update public.forum_event_rsvps r
      set waitlisted = false
      where r.topic_id = p_topic_id
        and r.user_id = v_next_user;

      v_next_user := null;
    end loop;
  end if;

  select
    count(*) filter (where r.status = 'going' and not r.waitlisted),
    count(*) filter (where r.status = 'interested'),
    count(*) filter (where r.status = 'going' and r.waitlisted)
    into v_going_count, v_interested_count, v_waitlisted_count
  from public.forum_event_rsvps r
  where r.topic_id = p_topic_id;

  return jsonb_build_object(
    'topic_id', p_topic_id,
    'my_status', null::text,
    'my_waitlisted', false,
    'going_count', v_going_count,
    'interested_count', v_interested_count,
    'waitlisted_count', v_waitlisted_count
  );
end;
$$;

revoke all on function public.clear_event_rsvp(uuid) from public, anon;
grant execute on function public.clear_event_rsvp(uuid) to authenticated;

-- ===========================================================================
-- RPC E: public.event_attendees(uuid)
-- Organizer-only (topic author or society owner/editor); no emails exposed.
-- ===========================================================================
create or replace function public.event_attendees(p_topic_id uuid)
returns table (
  user_id uuid,
  display_name text,
  avatar_url text,
  is_verified boolean,
  status text,
  waitlisted boolean,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_author_id uuid;
  v_society_id uuid;
begin
  if v_uid is null or not public.auth_identity_allowed() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_topic_id is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select t.author_id, t.society_id
    into v_author_id, v_society_id
  from public.forum_topics t
  where t.id = p_topic_id;

  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if v_uid <> v_author_id
     and not (
       v_society_id is not null
       and public.is_society_manager(v_society_id)
     )
  then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
  select
    p.id,
    p.display_name,
    p.avatar_url,
    p.is_verified,
    r.status,
    r.waitlisted,
    r.created_at
  from public.forum_event_rsvps r
  join public.profiles p on p.id = r.user_id
  where r.topic_id = p_topic_id
    and r.status in ('going', 'interested')
  order by r.created_at asc, r.user_id asc;
end;
$$;

revoke all on function public.event_attendees(uuid) from public, anon;
grant execute on function public.event_attendees(uuid) to authenticated;

-- Refresh PostgREST's schema cache so the new tables/columns/RPCs are visible.
notify pgrst, 'reload schema';
