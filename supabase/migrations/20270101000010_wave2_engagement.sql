-- 20270101000010_wave2_engagement.sql
-- Wave 2: saved events + in-app notifications, event media, check-in codes
-- and post-event feedback, society analytics, co-hosted events, and recurring
-- event series columns on public.forum_topics.
--
-- Apply as the `postgres` role (Supabase SQL editor or `supabase db push`).
-- Depends on: 20261228000001_profiles.sql (profiles, touch_updated_at),
-- 20261228000002_forum.sql (forum_topics, forum_comments, forum_reactions),
-- 20261230000005_reputation.sql (profiles.reputation),
-- 20261230000006_admin.sql (admin_audit_log service_role grants),
-- 20261230000008_auth_data_layer.sql (auth_identity_allowed(), restrictive
-- identity policies on existing tables),
-- 20270101000009_societies_events.sql (societies, society_members,
-- society_followers, is_society_manager, forum_event_rsvps, event_attendees,
-- event lifecycle columns on forum_topics).
--
-- Re-runnable: create table/index if not exists, add column if not exists,
-- named CHECK/FK constraints guarded by pg_constraint checks, drop policy/
-- trigger if exists before create, create or replace functions, idempotent
-- revoke/grant and notify. The private `event-media` Storage bucket is only
-- provisioned when the `storage.buckets` table exists (hosted Supabase), and
-- is upserted by id so re-running is safe.

-- ===========================================================================
-- 1. Alter public.forum_topics: view_count, recurring series columns, grants
-- ===========================================================================
alter table public.forum_topics
  add column if not exists view_count integer not null default 0,
  add column if not exists series_id uuid,
  add column if not exists series_index integer not null default 0;

-- Named CHECK constraints added idempotently (re-run safe).
do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'forum_topics_view_count_nonnegative'
      and conrelid = 'public.forum_topics'::regclass
  ) then
    alter table public.forum_topics
      add constraint forum_topics_view_count_nonnegative
      check (view_count >= 0);
  end if;

  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'forum_topics_series_consistency'
      and conrelid = 'public.forum_topics'::regclass
  ) then
    alter table public.forum_topics
      add constraint forum_topics_series_consistency
      check (
        (series_id is null and series_index = 0)
        or (series_id is not null and series_index between 0 and 11)
      );
  end if;
end;
$$;

create index if not exists forum_topics_series_id_idx
  on public.forum_topics (series_id, series_index)
  where series_id is not null;

-- Re-scope the updated_at trigger so view_count increments (and only
-- view_count) do not bump updated_at. Re-running drops and recreates it.
drop trigger if exists forum_topics_set_updated_at on public.forum_topics;
create trigger forum_topics_set_updated_at
  before update of
    author_id, event_name, description, host, society, society_id,
    location_name, location_lat, location_lng, location_place_id,
    starts_at, ends_at, all_day, timezone, status, cancelled_reason,
    rescheduled_from, pinned_update, capacity, waitlist_enabled,
    series_id, series_index
  on public.forum_topics
  for each row
  execute function public.touch_updated_at();

-- Move INSERT to column-level privileges so server-managed columns (id,
-- created_at, updated_at, view_count) cannot be forged by a direct PostgREST
-- insert. series_id / series_index are new client-insertable columns.
-- UPDATE keeps excluding society_id (immutable guard trigger remains in 0009)
-- and never grants view_count. The existing table-level DELETE grant stays.
revoke all on table public.forum_topics from public, anon, authenticated;
grant select, delete on table public.forum_topics to authenticated;
grant insert (
  author_id, event_name, description, host, society,
  location_name, location_lat, location_lng, location_place_id,
  starts_at, ends_at, all_day, timezone, status,
  cancelled_reason, rescheduled_from, pinned_update,
  society_id, capacity, waitlist_enabled, series_id, series_index
) on table public.forum_topics to authenticated;
grant update (
  event_name, description, host, society, location_name, location_lat,
  location_lng, location_place_id, starts_at, ends_at, all_day, timezone,
  status, cancelled_reason, rescheduled_from, pinned_update,
  capacity, waitlist_enabled, updated_at
) on table public.forum_topics to authenticated;
grant select, insert, update, delete on table public.forum_topics to service_role;

-- ===========================================================================
-- 2. public.event_saves
-- ===========================================================================
create table if not exists public.event_saves (
  user_id uuid not null
    references public.profiles (id) on delete cascade,
  topic_id uuid not null
    references public.forum_topics (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint event_saves_pkey primary key (user_id, topic_id)
);

create index if not exists event_saves_topic_id_idx
  on public.event_saves (topic_id);
create index if not exists event_saves_user_id_created_at_idx
  on public.event_saves (user_id, created_at desc);

alter table public.event_saves enable row level security;

drop policy if exists event_saves_select_own on public.event_saves;
create policy event_saves_select_own
  on public.event_saves
  for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Direct saves are allowed only by the owner and only on a visible non-draft
-- topic. The forum_topics subquery is subject to its own RLS, and the explicit
-- status check rejects a manager saving their own draft.
drop policy if exists event_saves_insert_own on public.event_saves;
create policy event_saves_insert_own
  on public.event_saves
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.forum_topics t
      where t.id = event_saves.topic_id
        and t.status <> 'draft'
    )
  );

drop policy if exists event_saves_delete_own on public.event_saves;
create policy event_saves_delete_own
  on public.event_saves
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists event_saves_require_allowed_identity on public.event_saves;
create policy event_saves_require_allowed_identity
  on public.event_saves
  as restrictive
  for all
  to authenticated
  using (public.auth_identity_allowed())
  with check (public.auth_identity_allowed());

revoke all on table public.event_saves from public, anon, authenticated;
grant select, delete on table public.event_saves to authenticated;
-- Column-level INSERT keeps created_at server-generated so a user cannot
-- back/future-date saves to pin their own saved-events ordering.
grant insert (user_id, topic_id) on table public.event_saves to authenticated;
grant all on table public.event_saves to service_role;

-- ===========================================================================
-- 3. public.notifications
-- ===========================================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null
    references public.profiles (id) on delete cascade,
  kind text not null
    constraint notifications_kind_allowed
      check (kind in (
        'society_new_event',
        'event_reminder',
        'event_rescheduled',
        'event_cancelled'
      )),
  topic_id uuid not null
    references public.forum_topics (id) on delete cascade,
  society_id uuid
    references public.societies (id) on delete set null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint notifications_user_kind_topic_key
    unique (user_id, kind, topic_id)
);

create index if not exists notifications_user_id_created_at_idx
  on public.notifications (user_id, created_at desc);
create index if not exists notifications_user_id_unread_idx
  on public.notifications (user_id)
  where read_at is null;
create index if not exists notifications_topic_id_idx
  on public.notifications (topic_id);
create index if not exists notifications_society_id_idx
  on public.notifications (society_id);

alter table public.notifications enable row level security;

drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own
  on public.notifications
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists notifications_update_own_read_at on public.notifications;
create policy notifications_update_own_read_at
  on public.notifications
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists notifications_require_allowed_identity on public.notifications;
create policy notifications_require_allowed_identity
  on public.notifications
  as restrictive
  for all
  to authenticated
  using (public.auth_identity_allowed())
  with check (public.auth_identity_allowed());

-- Inserts happen only through security definer triggers / RPCs. Authenticated
-- users may read their own notifications and mark them read via read_at only.
revoke all on table public.notifications from public, anon, authenticated;
grant select on table public.notifications to authenticated;
grant update (read_at) on table public.notifications to authenticated;
grant all on table public.notifications to service_role;

-- ===========================================================================
-- 4. public.event_cohosts
-- ===========================================================================
create table if not exists public.event_cohosts (
  topic_id uuid not null
    references public.forum_topics (id) on delete cascade,
  society_id uuid not null
    references public.societies (id) on delete cascade,
  added_by uuid default auth.uid()
    references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint event_cohosts_pkey primary key (topic_id, society_id)
);

create index if not exists event_cohosts_society_id_idx
  on public.event_cohosts (society_id);

-- Guard: only society-hosted events can have co-hosts, the primary host
-- cannot be a co-host, a society cannot be added twice, and at most 5
-- co-hosts are allowed. SECURITY DEFINER so the checks see the full table
-- regardless of RLS. Raises check-violation SQLSTATE 23514 as required.
create or replace function public.guard_event_cohosts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_primary_society_id uuid;
  v_existing_count integer;
begin
  select t.society_id
    into v_primary_society_id
  from public.forum_topics t
  where t.id = new.topic_id;

  if not found then
    raise exception 'topic_not_found' using errcode = 'P0002';
  end if;

  -- Updating a row without changing its key (not exposed to clients) is a
  -- no-op for the invariants below.
  if tg_op = 'UPDATE'
     and new.topic_id = old.topic_id
     and new.society_id = old.society_id
  then
    return new;
  end if;

  if v_primary_society_id is null
     or new.society_id = v_primary_society_id
  then
    raise exception 'cohost_invalid' using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.event_cohosts c
    where c.topic_id = new.topic_id
      and c.society_id = new.society_id
  ) then
    raise exception 'cohost_invalid' using errcode = '23514';
  end if;

  select count(*)::integer
    into v_existing_count
  from public.event_cohosts c
  where c.topic_id = new.topic_id
    and c.society_id <> new.society_id;

  if v_existing_count >= 5 then
    raise exception 'cohost_invalid' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_event_cohosts()
  from public, anon, authenticated;

drop trigger if exists event_cohosts_guard on public.event_cohosts;
create trigger event_cohosts_guard
  before insert or update on public.event_cohosts
  for each row
  execute function public.guard_event_cohosts();

-- ===========================================================================
-- Helper: public.can_manage_event(uuid)
-- SECURITY DEFINER: author OR primary host owner/editor OR co-host society
-- owner/editor. Used by RLS policies on forum_topics, event_media,
-- event_checkin_codes and event_feedback, and by manager-only RPCs.
-- ===========================================================================
create or replace function public.can_manage_event(p_topic_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.auth_identity_allowed()
    and auth.uid() is not null
    and p_topic_id is not null
    and exists (
      select 1
      from public.forum_topics t
      where t.id = p_topic_id
        and (
          t.author_id = auth.uid()
          or (
            t.society_id is not null
            and public.is_society_manager(t.society_id)
          )
          or exists (
            select 1
            from public.event_cohosts c
            where c.topic_id = t.id
              and public.is_society_manager(c.society_id)
          )
        )
    );
$$;

revoke all on function public.can_manage_event(uuid) from public, anon;
grant execute on function public.can_manage_event(uuid) to authenticated;

alter table public.event_cohosts enable row level security;

-- Co-host rows inherit draft visibility from forum_topics RLS.
drop policy if exists event_cohosts_select_visible on public.event_cohosts;
create policy event_cohosts_select_visible
  on public.event_cohosts
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.forum_topics t
      where t.id = event_cohosts.topic_id
    )
  );

-- Only the primary host's owner/editor can add co-hosts, and only as
-- themselves (added_by = auth.uid()).
drop policy if exists event_cohosts_insert_primary_manager on public.event_cohosts;
create policy event_cohosts_insert_primary_manager
  on public.event_cohosts
  for insert
  to authenticated
  with check (
    added_by = (select auth.uid())
    and exists (
      select 1
      from public.forum_topics t
      where t.id = event_cohosts.topic_id
        and t.society_id is not null
        and public.is_society_manager(t.society_id)
    )
  );

-- Only the primary host's owner/editor can remove co-hosts.
drop policy if exists event_cohosts_delete_primary_manager on public.event_cohosts;
create policy event_cohosts_delete_primary_manager
  on public.event_cohosts
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.forum_topics t
      where t.id = event_cohosts.topic_id
        and t.society_id is not null
        and public.is_society_manager(t.society_id)
    )
  );

drop policy if exists event_cohosts_require_allowed_identity on public.event_cohosts;
create policy event_cohosts_require_allowed_identity
  on public.event_cohosts
  as restrictive
  for all
  to authenticated
  using (public.auth_identity_allowed())
  with check (public.auth_identity_allowed());

revoke all on table public.event_cohosts from public, anon, authenticated;
grant select, delete on table public.event_cohosts to authenticated;
grant insert (topic_id, society_id, added_by)
  on table public.event_cohosts to authenticated;
grant all on table public.event_cohosts to service_role;

-- ===========================================================================
-- 5. Update forum_topics RLS: co-host managers can view drafts and edit
-- ===========================================================================
-- The explicit author_id clause keeps `INSERT ... RETURNING` / draft
-- visibility working for the creating author even while the new row is not
-- yet visible to can_manage_event()'s SECURITY DEFINER subquery; managers
-- and co-host managers are covered by can_manage_event(id).
drop policy if exists forum_topics_select_authenticated on public.forum_topics;
create policy forum_topics_select_authenticated
  on public.forum_topics
  for select
  to authenticated
  using (
    status <> 'draft'
    or author_id = (select auth.uid())
    or public.can_manage_event(id)
  );

-- Use the security definer helper for both USING and WITH CHECK so the policy
-- never embeds a subquery on event_cohosts (whose own SELECT policy reads
-- forum_topics, which would otherwise form an RLS policy cycle). author_id
-- and society_id are not updatable grants, so can_manage_event(id) on the row
-- remains the correct ownership check for WITH CHECK.
drop policy if exists forum_topics_update_author_or_society_manager on public.forum_topics;
create policy forum_topics_update_author_or_society_manager
  on public.forum_topics
  for update
  to authenticated
  using (public.can_manage_event(id))
  with check (
    public.can_manage_event(id)
    and (ends_at > now() or status in ('cancelled', 'completed'))
  );

-- ===========================================================================
-- 6. public.event_media + private Storage bucket `event-media`
-- ===========================================================================
create table if not exists public.event_media (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null
    references public.forum_topics (id) on delete cascade,
  storage_path text not null
    constraint event_media_storage_path_format
      check (char_length(storage_path) between 1 and 500),
  is_cover boolean not null default false,
  position integer not null default 0
    constraint event_media_position_range
      check (position >= 0 and position <= 9),
  created_by uuid default auth.uid()
    references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint event_media_storage_path_key unique (storage_path)
);

create index if not exists event_media_topic_position_idx
  on public.event_media (topic_id, position asc, created_at asc);
-- One cover per topic, enforced by a partial unique index. The API keeps at
-- most 6 media rows per topic (checked in Flask, not by a DB trigger).
create unique index if not exists event_media_one_cover_per_topic_idx
  on public.event_media (topic_id)
  where is_cover;
create index if not exists event_media_created_by_idx
  on public.event_media (created_by);

alter table public.event_media enable row level security;

-- Media is visible exactly when its topic is visible (draft topics are hidden
-- from non-managers by forum_topics RLS).
drop policy if exists event_media_select_visible on public.event_media;
create policy event_media_select_visible
  on public.event_media
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.forum_topics t
      where t.id = event_media.topic_id
    )
  );

drop policy if exists event_media_insert_editor on public.event_media;
create policy event_media_insert_editor
  on public.event_media
  for insert
  to authenticated
  with check (public.can_manage_event(topic_id));

drop policy if exists event_media_update_editor on public.event_media;
create policy event_media_update_editor
  on public.event_media
  for update
  to authenticated
  using (public.can_manage_event(topic_id))
  with check (public.can_manage_event(topic_id));

drop policy if exists event_media_delete_editor on public.event_media;
create policy event_media_delete_editor
  on public.event_media
  for delete
  to authenticated
  using (public.can_manage_event(topic_id));

drop policy if exists event_media_require_allowed_identity on public.event_media;
create policy event_media_require_allowed_identity
  on public.event_media
  as restrictive
  for all
  to authenticated
  using (public.auth_identity_allowed())
  with check (public.auth_identity_allowed());

revoke all on table public.event_media from public, anon, authenticated;
grant select, delete on table public.event_media to authenticated;
grant insert (topic_id, storage_path, is_cover, position, created_by)
  on table public.event_media to authenticated;
grant update (is_cover) on table public.event_media to authenticated;
grant all on table public.event_media to service_role;

-- Private Storage bucket for event cover/gallery uploads. Uploads go through
-- the Flask API using the server-side secret key, so no storage.objects RLS
-- policies are needed for browser clients. Guarded so local validation without
-- a Supabase storage schema still applies cleanly; idempotent on re-run.
do $$
begin
  if exists (
    select 1
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'storage'
      and c.relname = 'buckets'
      and c.relkind in ('r', 'p')
  ) then
    execute $bucket$
      insert into storage.buckets
        (id, name, "public", file_size_limit, allowed_mime_types)
      values (
        'event-media',
        'event-media',
        false,
        5242880,
        array['image/jpeg', 'image/png', 'image/webp']
      )
      on conflict (id) do update
      set name = excluded.name,
          "public" = excluded."public",
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types
    $bucket$;
  end if;
end;
$$;

-- ===========================================================================
-- 7. public.event_checkin_codes
-- ===========================================================================
create table if not exists public.event_checkin_codes (
  topic_id uuid primary key
    references public.forum_topics (id) on delete cascade,
  code text not null
    constraint event_checkin_codes_code_format
      check (code ~ '^[0-9]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists event_checkin_codes_set_updated_at
  on public.event_checkin_codes;
create trigger event_checkin_codes_set_updated_at
  before update on public.event_checkin_codes
  for each row
  execute function public.touch_updated_at();

alter table public.event_checkin_codes enable row level security;

drop policy if exists event_checkin_codes_select_manager
  on public.event_checkin_codes;
create policy event_checkin_codes_select_manager
  on public.event_checkin_codes
  for select
  to authenticated
  using (public.can_manage_event(topic_id));

drop policy if exists event_checkin_codes_require_allowed_identity
  on public.event_checkin_codes;
create policy event_checkin_codes_require_allowed_identity
  on public.event_checkin_codes
  as restrictive
  for all
  to authenticated
  using (public.auth_identity_allowed())
  with check (public.auth_identity_allowed());

-- No authenticated write privileges: codes are generated/rotated only via
-- the security definer RPC get_event_checkin_code().
revoke all on table public.event_checkin_codes
  from public, anon, authenticated;
grant select on table public.event_checkin_codes to authenticated;
grant all on table public.event_checkin_codes to service_role;

-- ===========================================================================
-- 8. public.event_checkins
-- ===========================================================================
create table if not exists public.event_checkins (
  topic_id uuid not null
    references public.forum_topics (id) on delete cascade,
  user_id uuid not null
    references public.profiles (id) on delete cascade,
  checked_in_at timestamptz not null default now(),
  constraint event_checkins_pkey primary key (topic_id, user_id)
);

create index if not exists event_checkins_user_id_idx
  on public.event_checkins (user_id);

alter table public.event_checkins enable row level security;

drop policy if exists event_checkins_select_own on public.event_checkins;
create policy event_checkins_select_own
  on public.event_checkins
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists event_checkins_require_allowed_identity
  on public.event_checkins;
create policy event_checkins_require_allowed_identity
  on public.event_checkins
  as restrictive
  for all
  to authenticated
  using (public.auth_identity_allowed())
  with check (public.auth_identity_allowed());

-- No authenticated write privileges: rows are created only by check_in_event().
revoke all on table public.event_checkins from public, anon, authenticated;
grant select on table public.event_checkins to authenticated;
grant all on table public.event_checkins to service_role;

-- ===========================================================================
-- 9. public.event_feedback
-- ===========================================================================
create table if not exists public.event_feedback (
  topic_id uuid not null
    references public.forum_topics (id) on delete cascade,
  user_id uuid not null
    references public.profiles (id) on delete cascade,
  rating smallint not null
    constraint event_feedback_rating_range
      check (rating >= 1 and rating <= 5),
  comment text
    constraint event_feedback_comment_length
      check (comment is null or char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint event_feedback_pkey primary key (topic_id, user_id)
);

create index if not exists event_feedback_user_id_idx
  on public.event_feedback (user_id);

drop trigger if exists event_feedback_set_updated_at on public.event_feedback;
create trigger event_feedback_set_updated_at
  before update on public.event_feedback
  for each row
  execute function public.touch_updated_at();

alter table public.event_feedback enable row level security;

drop policy if exists event_feedback_select_own on public.event_feedback;
create policy event_feedback_select_own
  on public.event_feedback
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists event_feedback_require_allowed_identity
  on public.event_feedback;
create policy event_feedback_require_allowed_identity
  on public.event_feedback
  as restrictive
  for all
  to authenticated
  using (public.auth_identity_allowed())
  with check (public.auth_identity_allowed());

-- No authenticated write privileges: rows are written only by
-- set_event_feedback() after validating the check-in and event end.
revoke all on table public.event_feedback from public, anon, authenticated;
grant select on table public.event_feedback to authenticated;
grant all on table public.event_feedback to service_role;

-- ===========================================================================
-- 10. RPC: event_save_summaries(uuid[]) / set_event_save(uuid, boolean)
-- ===========================================================================
create or replace function public.event_save_summaries(p_topic_ids uuid[])
returns table (
  topic_id uuid,
  save_count bigint,
  saved boolean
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
  if v_uid is null
     or not public.auth_identity_allowed()
     or p_topic_ids is null
  then
    return;
  end if;

  return query
  select
    d.topic_id,
    (
      select count(*)::bigint
      from public.event_saves s
      where s.topic_id = d.topic_id
    ) as save_count,
    exists (
      select 1
      from public.event_saves s
      where s.topic_id = d.topic_id
        and s.user_id = v_uid
    ) as saved
  from (
    select distinct t as topic_id
    from unnest(p_topic_ids) as t
    where t is not null
  ) d;
end;
$$;

revoke all on function public.event_save_summaries(uuid[]) from public, anon;
grant execute on function public.event_save_summaries(uuid[]) to authenticated;

create or replace function public.set_event_save(p_topic_id uuid, p_saved boolean)
returns table (
  topic_id uuid,
  saved boolean,
  save_count bigint
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_topic record;
  v_count bigint;
begin
  if v_uid is null or not public.auth_identity_allowed() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_saved is null then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_topic_id is null then
    raise exception 'topic_not_found' using errcode = 'P0002';
  end if;

  select t.id, t.status
    into v_topic
  from public.forum_topics t
  where t.id = p_topic_id;

  if not found then
    raise exception 'topic_not_found' using errcode = 'P0002';
  end if;

  -- Drafts are hidden from non-managers.
  if v_topic.status = 'draft'
     and not public.can_manage_event(p_topic_id)
  then
    raise exception 'topic_not_found' using errcode = 'P0002';
  end if;

  -- Even the author/manager cannot bookmark a draft.
  if p_saved and v_topic.status = 'draft' then
    raise exception 'topic_not_saveable' using errcode = 'P0001';
  end if;

  if p_saved then
    insert into public.event_saves (user_id, topic_id)
    values (v_uid, p_topic_id)
    on conflict (user_id, topic_id) do nothing;
  else
    delete from public.event_saves s
    where s.user_id = v_uid
      and s.topic_id = p_topic_id;
  end if;

  select count(*)::bigint
    into v_count
  from public.event_saves s
  where s.topic_id = p_topic_id;

  return query
  select p_topic_id as topic_id,
         p_saved as saved,
         v_count as save_count;
end;
$$;

revoke all on function public.set_event_save(uuid, boolean) from public, anon;
grant execute on function public.set_event_save(uuid, boolean) to authenticated;

-- ===========================================================================
-- 11. Notification trigger functions + triggers on public.forum_topics
-- ===========================================================================
create or replace function public.notify_society_new_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'published' then
    return null;
  end if;

  -- Only fire when the event becomes published (insert as published, or
  -- transition from a non-published status). Edits to an already-published
  -- event are handled by the lifecycle trigger below.
  if tg_op = 'UPDATE' then
    if old.status = 'published' then
      return null;
    end if;
  end if;

  if new.society_id is not null then
    insert into public.notifications (user_id, kind, topic_id, society_id)
    select f.user_id, 'society_new_event', new.id, new.society_id
    from public.society_followers f
    where f.society_id = new.society_id
    on conflict (user_id, kind, topic_id) do nothing;

    -- Followers of each co-host society are notified too; the unique
    -- (user_id, kind, topic_id) constraint collapses duplicates when someone
    -- follows multiple hosts of the same event.
    insert into public.notifications (user_id, kind, topic_id, society_id)
    select distinct f.user_id, 'society_new_event', new.id, c.society_id
    from public.event_cohosts c
    join public.society_followers f on f.society_id = c.society_id
    where c.topic_id = new.id
    on conflict (user_id, kind, topic_id) do nothing;
  end if;

  return null;
end;
$$;

revoke all on function public.notify_society_new_event()
  from public, anon, authenticated;

drop trigger if exists forum_topics_notify_new_event on public.forum_topics;
create trigger forum_topics_notify_new_event
  after insert or update of status on public.forum_topics
  for each row
  execute function public.notify_society_new_event();

create or replace function public.notify_event_lifecycle_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_society_id uuid;
begin
  if tg_op <> 'UPDATE' then
    return null;
  end if;

  if new.status in ('published', 'rescheduled')
     and old.status in ('published', 'rescheduled')
     and (
       old.starts_at is distinct from new.starts_at
       or old.ends_at is distinct from new.ends_at
     )
  then
    v_kind := 'event_rescheduled';
  elsif new.status = 'cancelled'
     and old.status is distinct from 'cancelled'
  then
    v_kind := 'event_cancelled';
  else
    return null;
  end if;

  v_society_id := new.society_id;

  insert into public.notifications (user_id, kind, topic_id, society_id)
  select distinct r.recipient_id, v_kind, new.id, v_society_id
  from (
    select s.user_id as recipient_id
    from public.event_saves s
    where s.topic_id = new.id
    union
    select r.user_id as recipient_id
    from public.forum_event_rsvps r
    where r.topic_id = new.id
      and r.status in ('going', 'interested')
  ) r
  on conflict (user_id, kind, topic_id) do nothing;

  return null;
end;
$$;

revoke all on function public.notify_event_lifecycle_change()
  from public, anon, authenticated;

drop trigger if exists forum_topics_notify_lifecycle on public.forum_topics;
create trigger forum_topics_notify_lifecycle
  after update of starts_at, ends_at, status
  on public.forum_topics
  for each row
  execute function public.notify_event_lifecycle_change();

-- ===========================================================================
-- 12. RPC: generate_event_reminders() for auth.uid()
-- Inserts event_reminder for saved events or going (not waitlisted) RSVPs
-- whose starts_at is within the next hour. Idempotent via the unique key.
-- ===========================================================================
create or replace function public.generate_event_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_inserted integer;
begin
  if v_uid is null or not public.auth_identity_allowed() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  insert into public.notifications (user_id, kind, topic_id, society_id)
  select distinct v_uid, 'event_reminder', t.id, t.society_id
  from public.forum_topics t
  where t.status in ('published', 'rescheduled')
    and t.starts_at > now()
    and t.starts_at <= now() + interval '1 hour'
    and (
      exists (
        select 1
        from public.event_saves s
        where s.topic_id = t.id
          and s.user_id = v_uid
      )
      or exists (
        select 1
        from public.forum_event_rsvps r
        where r.topic_id = t.id
          and r.user_id = v_uid
          and r.status = 'going'
          and not r.waitlisted
      )
    )
  on conflict (user_id, kind, topic_id) do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

revoke all on function public.generate_event_reminders() from public, anon;
grant execute on function public.generate_event_reminders() to authenticated;

-- ===========================================================================
-- 13. RPC: record_topic_view(uuid)
-- Best-effort increment for non-draft topics. No per-user view rows; drafts
-- and unknown ids are silently ignored.
-- ===========================================================================
create or replace function public.record_topic_view(p_topic_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.auth_identity_allowed() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_topic_id is null then
    return;
  end if;

  update public.forum_topics t
  set view_count = t.view_count + 1
  where t.id = p_topic_id
    and t.status <> 'draft';
end;
$$;

revoke all on function public.record_topic_view(uuid) from public, anon;
grant execute on function public.record_topic_view(uuid) to authenticated;

-- ===========================================================================
-- 14. RPC: get_event_checkin_code(uuid, boolean default false)
-- Manager/author only. rotate=true generates/rotates a six-digit code.
-- ===========================================================================
create or replace function public.get_event_checkin_code(
  p_topic_id uuid,
  p_rotate boolean default false
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_old_code text;
begin
  if v_uid is null or not public.auth_identity_allowed() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_topic_id is null
     or not exists (
       select 1 from public.forum_topics t where t.id = p_topic_id
     )
  then
    raise exception 'topic_not_found' using errcode = 'P0002';
  end if;

  if not public.can_manage_event(p_topic_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if coalesce(p_rotate, false) then
    select c.code
      into v_old_code
    from public.event_checkin_codes c
    where c.topic_id = p_topic_id;

    loop
      v_code := lpad(
        (floor(random() * 1000000))::integer::text,
        6,
        '0'
      );
      exit when v_old_code is null or v_code <> v_old_code;
    end loop;

    insert into public.event_checkin_codes as c (topic_id, code)
    values (p_topic_id, v_code)
    on conflict (topic_id) do update
      set code = excluded.code
    returning c.code into v_code;

    return v_code;
  end if;

  select c.code
    into v_code
  from public.event_checkin_codes c
  where c.topic_id = p_topic_id;

  return v_code;
end;
$$;

revoke all on function public.get_event_checkin_code(uuid, boolean)
  from public, anon;
grant execute on function public.get_event_checkin_code(uuid, boolean)
  to authenticated;

-- ===========================================================================
-- 15. RPC: check_in_event(uuid, text)
-- Published/rescheduled events only, within starts_at - 30 minutes to
-- ends_at + 24 hours, with a matching six-digit code. Idempotent.
-- ===========================================================================
create or replace function public.check_in_event(p_topic_id uuid, p_code text)
returns table (
  checked_in_at timestamptz,
  already_checked_in boolean
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_topic record;
  v_code text;
  v_inserted_at timestamptz;
  v_checked_at timestamptz;
begin
  if v_uid is null or not public.auth_identity_allowed() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_topic_id is null then
    raise exception 'topic_not_found' using errcode = 'P0002';
  end if;

  select t.id, t.status, t.starts_at, t.ends_at
    into v_topic
  from public.forum_topics t
  where t.id = p_topic_id;

  if not found then
    raise exception 'topic_not_found' using errcode = 'P0002';
  end if;

  if v_topic.status = 'draft'
     and not public.can_manage_event(p_topic_id)
  then
    raise exception 'topic_not_found' using errcode = 'P0002';
  end if;

  if v_topic.status not in ('published', 'rescheduled') then
    raise exception 'event_not_open' using errcode = 'P0001';
  end if;

  if now() < v_topic.starts_at - interval '30 minutes'
     or now() > v_topic.ends_at + interval '24 hours'
  then
    raise exception 'checkin_closed' using errcode = 'P0001';
  end if;

  select c.code
    into v_code
  from public.event_checkin_codes c
  where c.topic_id = p_topic_id;

  if v_code is null or p_code is null or p_code <> v_code then
    raise exception 'invalid_checkin_code' using errcode = 'P0001';
  end if;

  insert into public.event_checkins as c (topic_id, user_id)
  values (p_topic_id, v_uid)
  on conflict (topic_id, user_id) do nothing
  returning c.checked_in_at into v_inserted_at;

  if v_inserted_at is not null then
    return query select v_inserted_at, false;
    return;
  end if;

  select c.checked_in_at
    into v_checked_at
  from public.event_checkins c
  where c.topic_id = p_topic_id
    and c.user_id = v_uid;

  return query select v_checked_at, true;
end;
$$;

revoke all on function public.check_in_event(uuid, text) from public, anon;
grant execute on function public.check_in_event(uuid, text) to authenticated;

-- ===========================================================================
-- 16. RPC: event_checkin_summaries(uuid[])
-- ===========================================================================
create or replace function public.event_checkin_summaries(p_topic_ids uuid[])
returns table (
  topic_id uuid,
  checkin_count bigint,
  checked_in boolean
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
  if v_uid is null
     or not public.auth_identity_allowed()
     or p_topic_ids is null
  then
    return;
  end if;

  return query
  select
    d.topic_id,
    (
      select count(*)::bigint
      from public.event_checkins c
      where c.topic_id = d.topic_id
    ) as checkin_count,
    exists (
      select 1
      from public.event_checkins c
      where c.topic_id = d.topic_id
        and c.user_id = v_uid
    ) as checked_in
  from (
    select distinct t as topic_id
    from unnest(p_topic_ids) as t
    where t is not null
  ) d;
end;
$$;

revoke all on function public.event_checkin_summaries(uuid[])
  from public, anon;
grant execute on function public.event_checkin_summaries(uuid[])
  to authenticated;

-- ===========================================================================
-- 17. RPC: set_event_feedback(uuid, integer, text)
-- Requires own check-in row and an ended event (now >= ends_at).
-- ===========================================================================
create or replace function public.set_event_feedback(
  p_topic_id uuid,
  p_rating integer,
  p_comment text
)
returns table (
  topic_id uuid,
  rating smallint,
  comment text,
  created_at timestamptz,
  updated_at timestamptz,
  rating_count bigint,
  rating_average double precision
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_topic record;
begin
  if v_uid is null or not public.auth_identity_allowed() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_topic_id is null then
    raise exception 'topic_not_found' using errcode = 'P0002';
  end if;

  select t.id, t.status, t.ends_at
    into v_topic
  from public.forum_topics t
  where t.id = p_topic_id;

  if not found then
    raise exception 'topic_not_found' using errcode = 'P0002';
  end if;

  if v_topic.status = 'draft'
     and not public.can_manage_event(p_topic_id)
  then
    raise exception 'topic_not_found' using errcode = 'P0002';
  end if;

  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_comment is not null and char_length(p_comment) > 500 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  if now() < v_topic.ends_at then
    raise exception 'event_not_ended' using errcode = 'P0001';
  end if;

  if not exists (
    select 1
    from public.event_checkins c
    where c.topic_id = p_topic_id
      and c.user_id = v_uid
  ) then
    raise exception 'not_checked_in' using errcode = '42501';
  end if;

  insert into public.event_feedback as f (
    topic_id, user_id, rating, comment, updated_at
  )
  values (
    p_topic_id, v_uid, p_rating::smallint, p_comment, now()
  )
  on conflict (topic_id, user_id) do update
    set rating = excluded.rating,
        comment = excluded.comment,
        updated_at = now();

  return query
  select
    f.topic_id,
    f.rating,
    f.comment,
    f.created_at,
    f.updated_at,
    (
      select count(*)::bigint
      from public.event_feedback x
      where x.topic_id = p_topic_id
    ) as rating_count,
    (
      select avg(x.rating)::double precision
      from public.event_feedback x
      where x.topic_id = p_topic_id
    ) as rating_average
  from public.event_feedback f
  where f.topic_id = p_topic_id
    and f.user_id = v_uid;
end;
$$;

revoke all on function public.set_event_feedback(uuid, integer, text)
  from public, anon;
grant execute on function public.set_event_feedback(uuid, integer, text)
  to authenticated;

-- ===========================================================================
-- 18. RPC: event_feedback_summaries(uuid[])
-- ===========================================================================
create or replace function public.event_feedback_summaries(p_topic_ids uuid[])
returns table (
  topic_id uuid,
  rating_count bigint,
  rating_average double precision,
  my_rating smallint,
  my_comment text,
  my_updated_at timestamptz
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
  if v_uid is null
     or not public.auth_identity_allowed()
     or p_topic_ids is null
  then
    return;
  end if;

  return query
  select
    d.topic_id,
    (
      select count(*)::bigint
      from public.event_feedback f
      where f.topic_id = d.topic_id
    ) as rating_count,
    (
      select avg(f.rating)::double precision
      from public.event_feedback f
      where f.topic_id = d.topic_id
    ) as rating_average,
    (
      select f.rating
      from public.event_feedback f
      where f.topic_id = d.topic_id
        and f.user_id = v_uid
    ) as my_rating,
    (
      select f.comment
      from public.event_feedback f
      where f.topic_id = d.topic_id
        and f.user_id = v_uid
    ) as my_comment,
    (
      select f.updated_at
      from public.event_feedback f
      where f.topic_id = d.topic_id
        and f.user_id = v_uid
    ) as my_updated_at
  from (
    select distinct t as topic_id
    from unnest(p_topic_ids) as t
    where t is not null
  ) d;
end;
$$;

revoke all on function public.event_feedback_summaries(uuid[])
  from public, anon;
grant execute on function public.event_feedback_summaries(uuid[])
  to authenticated;

-- ===========================================================================
-- 19. RPC: event_feedback_list(uuid)
-- Manager/author (including co-host managers) only; no emails exposed.
-- ===========================================================================
create or replace function public.event_feedback_list(p_topic_id uuid)
returns table (
  user_id uuid,
  display_name text,
  avatar_url text,
  is_verified boolean,
  rating smallint,
  comment text,
  created_at timestamptz,
  updated_at timestamptz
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
  if v_uid is null or not public.auth_identity_allowed() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_topic_id is null
     or not exists (
       select 1 from public.forum_topics t where t.id = p_topic_id
     )
  then
    raise exception 'topic_not_found' using errcode = 'P0002';
  end if;

  if not public.can_manage_event(p_topic_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
  select
    p.id,
    p.display_name,
    p.avatar_url,
    p.is_verified,
    f.rating,
    f.comment,
    f.created_at,
    f.updated_at
  from public.event_feedback f
  join public.profiles p on p.id = f.user_id
  where f.topic_id = p_topic_id
  order by f.created_at asc, f.user_id asc;
end;
$$;

revoke all on function public.event_feedback_list(uuid) from public, anon;
grant execute on function public.event_feedback_list(uuid) to authenticated;

-- ===========================================================================
-- 20. RPC: society_analytics(uuid)
-- Society owner/editor only; primary-hosted and co-hosted events, ordered by
-- starts_at desc. All counts are bigint; averages/rates are double precision.
-- ===========================================================================
create or replace function public.society_analytics(p_society_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if v_uid is null or not public.auth_identity_allowed() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_society_id is null
     or not exists (
       select 1 from public.societies s where s.id = p_society_id
     )
  then
    raise exception 'society_not_found' using errcode = 'P0002';
  end if;

  if not public.is_society_manager(p_society_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with ev as (
    select
      t.id,
      t.event_name,
      t.starts_at,
      t.ends_at,
      t.status,
      t.view_count,
      (
        select count(*)
        from public.event_saves s
        where s.topic_id = t.id
      ) as save_count,
      (
        select count(*)
        from public.forum_event_rsvps r
        where r.topic_id = t.id
          and r.status = 'going'
          and not r.waitlisted
      ) as going_count,
      (
        select count(*)
        from public.forum_event_rsvps r
        where r.topic_id = t.id
          and r.status = 'interested'
      ) as interested_count,
      (
        select count(*)
        from public.forum_event_rsvps r
        where r.topic_id = t.id
          and r.status = 'going'
          and r.waitlisted
      ) as waitlisted_count,
      (
        select count(*)
        from public.event_checkins c
        where c.topic_id = t.id
      ) as checkin_count,
      (
        select avg(f.rating)::double precision
        from public.event_feedback f
        where f.topic_id = t.id
      ) as rating_average,
      (
        select count(*)
        from public.event_feedback f
        where f.topic_id = t.id
      ) as rating_count
    from public.forum_topics t
    where t.society_id = p_society_id
       or exists (
         select 1
         from public.event_cohosts c
         where c.topic_id = t.id
           and c.society_id = p_society_id
       )
  ),
  event_rows as (
    select
      e.*,
      case
        when e.going_count > 0
        then e.checkin_count::double precision
             / e.going_count::double precision
        else null
      end as attendance_rate
    from ev e
  ),
  event_json as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', e.id,
          'event_name', e.event_name,
          'starts_at', e.starts_at,
          'ends_at', e.ends_at,
          'status', e.status,
          'view_count', e.view_count,
          'save_count', e.save_count,
          'going_count', e.going_count,
          'interested_count', e.interested_count,
          'waitlisted_count', e.waitlisted_count,
          'checkin_count', e.checkin_count,
          'attendance_rate', e.attendance_rate,
          'average_rating', e.rating_average,
          'rating_count', e.rating_count
        )
        order by e.starts_at desc, e.id asc
      ),
      '[]'::jsonb
    ) as events
    from event_rows e
  ),
  agg as (
    select
      count(*)::bigint as events_total,
      count(*) filter (
        where e.status in ('published', 'rescheduled')
          and e.ends_at > now()
      )::bigint as events_upcoming,
      count(*) filter (
        where e.status <> 'draft'
          and (
            e.ends_at <= now()
            or e.status in ('cancelled', 'completed')
          )
      )::bigint as events_past,
      coalesce(sum(e.view_count), 0)::bigint as view_count,
      coalesce(sum(e.save_count), 0)::bigint as save_count,
      coalesce(sum(e.going_count), 0)::bigint as going_count,
      coalesce(sum(e.interested_count), 0)::bigint as interested_count,
      coalesce(sum(e.checkin_count), 0)::bigint as checkin_count,
      case
        when coalesce(sum(e.going_count), 0) > 0
        then sum(e.checkin_count)::double precision
             / sum(e.going_count)::double precision
        else null
      end as attendance_rate
    from event_rows e
  )
  select jsonb_build_object(
    'society_id', p_society_id,
    'followers_total', (
      select count(*)::bigint
      from public.society_followers f
      where f.society_id = p_society_id
    ),
    'followers_last_30_days', (
      select count(*)::bigint
      from public.society_followers f
      where f.society_id = p_society_id
        and f.created_at >= now() - interval '30 days'
    ),
    'events_total', a.events_total,
    'events_upcoming', a.events_upcoming,
    'events_past', a.events_past,
    'view_count', a.view_count,
    'save_count', a.save_count,
    'going_count', a.going_count,
    'interested_count', a.interested_count,
    'checkin_count', a.checkin_count,
    'attendance_rate', a.attendance_rate,
    'average_rating', (
      select avg(f.rating)::double precision
      from public.event_feedback f
      where exists (
        select 1 from event_rows er where er.id = f.topic_id
      )
    ),
    'rating_count', (
      select count(*)::bigint
      from public.event_feedback f
      where exists (
        select 1 from event_rows er where er.id = f.topic_id
      )
    ),
    'events', ej.events
  )
    into v_result
  from agg a
  cross join event_json ej;

  return v_result;
end;
$$;

revoke all on function public.society_analytics(uuid) from public, anon;
grant execute on function public.society_analytics(uuid) to authenticated;

-- ===========================================================================
-- 21. Recreate public.event_attendees(uuid) with check-in fields and
-- co-host manager permission. Drop first because the return type changes.
-- ===========================================================================
drop function if exists public.event_attendees(uuid);

create function public.event_attendees(p_topic_id uuid)
returns table (
  user_id uuid,
  display_name text,
  avatar_url text,
  is_verified boolean,
  status text,
  waitlisted boolean,
  created_at timestamptz,
  checked_in boolean,
  checked_in_at timestamptz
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
  if v_uid is null or not public.auth_identity_allowed() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_topic_id is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.forum_topics t where t.id = p_topic_id
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  -- Author, primary host owner/editor, or co-host owner/editor.
  if not public.can_manage_event(p_topic_id) then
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
    r.created_at,
    (c.user_id is not null) as checked_in,
    c.checked_in_at
  from public.forum_event_rsvps r
  join public.profiles p on p.id = r.user_id
  left join public.event_checkins c
    on c.topic_id = r.topic_id
   and c.user_id = r.user_id
  where r.topic_id = p_topic_id
    and r.status in ('going', 'interested')
  order by r.created_at asc, r.user_id asc;
end;
$$;

revoke all on function public.event_attendees(uuid) from public, anon;
grant execute on function public.event_attendees(uuid) to authenticated;

-- Refresh PostgREST's schema cache so the new tables/columns/RPCs are visible.
notify pgrst, 'reload schema';
