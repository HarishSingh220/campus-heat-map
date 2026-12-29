-- 20261230000001_location_tracking.sql
-- Core 1: authenticated, short-lived location tracking infrastructure.
-- Stores one latest position per user; this is not a location-history table.
-- Apply after the existing profiles migrations.

create schema if not exists extensions;
create extension if not exists postgis with schema extensions;

-- Heatmap participation is independent from future friend-to-friend sharing.
create table if not exists public.location_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  heatmap_opt_in boolean not null default false,
  updated_at timestamptz not null default now()
);

drop trigger if exists location_preferences_set_updated_at
  on public.location_preferences;
create trigger location_preferences_set_updated_at
  before update on public.location_preferences
  for each row execute function public.touch_updated_at();

create table if not exists public.location_sharing_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  stopped_at timestamptz,
  last_heartbeat_at timestamptz,
  created_at timestamptz not null default now(),
  constraint location_sessions_expiry_after_start check (expires_at > started_at),
  constraint location_sessions_stop_after_start
    check (stopped_at is null or stopped_at >= started_at)
);

create index if not exists location_sessions_user_active_idx
  on public.location_sharing_sessions (user_id, expires_at desc)
  where stopped_at is null;

create table if not exists public.live_locations (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  session_id uuid not null
    references public.location_sharing_sessions (id) on delete cascade,
  location extensions.geography(Point, 4326) not null,
  accuracy_m double precision not null check (accuracy_m between 0 and 10000),
  captured_at timestamptz not null,
  received_at timestamptz not null default now(),
  expires_at timestamptz not null,
  constraint live_locations_expiry_after_capture check (expires_at > captured_at)
);

create index if not exists live_locations_expiry_idx
  on public.live_locations (expires_at);
create index if not exists live_locations_location_gist_idx
  on public.live_locations using gist (location);
create index if not exists live_locations_session_idx
  on public.live_locations (session_id);

alter table public.location_preferences enable row level security;
alter table public.location_sharing_sessions enable row level security;
alter table public.live_locations enable row level security;

revoke all on table public.location_preferences from public, anon, authenticated;
revoke all on table public.location_sharing_sessions from public, anon, authenticated;
revoke all on table public.live_locations from public, anon, authenticated;

grant select, insert on table public.location_preferences to authenticated;
grant update (heatmap_opt_in, updated_at)
  on public.location_preferences to authenticated;

grant select, insert on table public.location_sharing_sessions to authenticated;
grant update (stopped_at, last_heartbeat_at)
  on public.location_sharing_sessions to authenticated;

grant select, insert, update, delete on table public.live_locations to authenticated;

drop policy if exists location_preferences_select_own on public.location_preferences;
create policy location_preferences_select_own
  on public.location_preferences for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists location_preferences_insert_own on public.location_preferences;
create policy location_preferences_insert_own
  on public.location_preferences for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists location_preferences_update_own on public.location_preferences;
create policy location_preferences_update_own
  on public.location_preferences for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists location_sessions_select_own on public.location_sharing_sessions;
create policy location_sessions_select_own
  on public.location_sharing_sessions for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists location_sessions_insert_own on public.location_sharing_sessions;
create policy location_sessions_insert_own
  on public.location_sharing_sessions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and expires_at > now()
    and expires_at <= now() + interval '2 hours'
  );

drop policy if exists location_sessions_update_own on public.location_sharing_sessions;
create policy location_sessions_update_own
  on public.location_sharing_sessions for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists live_locations_select_own on public.live_locations;
create policy live_locations_select_own
  on public.live_locations for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists live_locations_insert_own_active_session on public.live_locations;
create policy live_locations_insert_own_active_session
  on public.live_locations for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.location_sharing_sessions s
      where s.id = session_id
        and s.user_id = (select auth.uid())
        and s.stopped_at is null
        and s.expires_at > now()
    )
  );

drop policy if exists live_locations_update_own_active_session on public.live_locations;
create policy live_locations_update_own_active_session
  on public.live_locations for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.location_sharing_sessions s
      where s.id = session_id
        and s.user_id = (select auth.uid())
        and s.stopped_at is null
        and s.expires_at > now()
    )
  );

drop policy if exists live_locations_delete_own on public.live_locations;
create policy live_locations_delete_own
  on public.live_locations for delete to authenticated
  using (user_id = (select auth.uid()));

notify pgrst, 'reload schema';
