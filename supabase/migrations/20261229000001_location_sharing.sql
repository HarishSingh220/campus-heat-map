-- 20261229000001_location_sharing.sql
-- Explicit P2P location requests. A target must approve before coordinates
-- become readable by the requester.

create table if not exists public.location_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null
    references public.profiles (id) on delete cascade,
  target_id uuid not null
    references public.profiles (id) on delete cascade,
  status text not null default 'pending'
    constraint location_requests_status_allowed
      check (status in ('pending', 'approved', 'denied')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint location_requests_not_self
    check (requester_id <> target_id)
);

create index if not exists location_requests_requester_created_idx
  on public.location_requests (requester_id, created_at desc);
create index if not exists location_requests_target_created_idx
  on public.location_requests (target_id, created_at desc);

create unique index if not exists location_requests_one_pending_per_pair
  on public.location_requests (requester_id, target_id)
  where status = 'pending';

create or replace function public.touch_location_request_response()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status in ('approved', 'denied') then
    new.responded_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists location_requests_set_response_time on public.location_requests;
create trigger location_requests_set_response_time
  before update on public.location_requests
  for each row
  execute function public.touch_location_request_response();

create table if not exists public.location_shared_locations (
  request_id uuid primary key
    references public.location_requests (id) on delete cascade,
  requester_id uuid not null
    references public.profiles (id) on delete cascade,
  target_id uuid not null
    references public.profiles (id) on delete cascade,
  lat double precision not null
    constraint location_shared_locations_lat_range
      check (lat between -90 and 90),
  lng double precision not null
    constraint location_shared_locations_lng_range
      check (lng between -180 and 180),
  shared_at timestamptz not null default now()
);

alter table public.location_requests enable row level security;

drop policy if exists location_requests_select_own on public.location_requests;
create policy location_requests_select_own
  on public.location_requests
  for select
  to authenticated
  using (
    requester_id = (select auth.uid())
    or target_id = (select auth.uid())
  );

drop policy if exists location_requests_insert_own on public.location_requests;
create policy location_requests_insert_own
  on public.location_requests
  for insert
  to authenticated
  with check (
    requester_id = (select auth.uid())
    and target_id <> (select auth.uid())
    and status = 'pending'
  );

drop policy if exists location_requests_update_target_pending on public.location_requests;
create policy location_requests_update_target_pending
  on public.location_requests
  for update
  to authenticated
  using (
    target_id = (select auth.uid())
    and status = 'pending'
  )
  with check (
    target_id = (select auth.uid())
    and status in ('approved', 'denied')
  );

revoke all on table public.location_requests from public, anon, authenticated;
grant select, insert on table public.location_requests to authenticated;
grant update (status, responded_at) on table public.location_requests to authenticated;

alter table public.location_shared_locations enable row level security;

drop policy if exists location_shared_locations_select_participants on public.location_shared_locations;
create policy location_shared_locations_select_participants
  on public.location_shared_locations
  for select
  to authenticated
  using (
    requester_id = (select auth.uid())
    or target_id = (select auth.uid())
  );

drop policy if exists location_shared_locations_insert_target on public.location_shared_locations;
create policy location_shared_locations_insert_target
  on public.location_shared_locations
  for insert
  to authenticated
  with check (
    target_id = (select auth.uid())
    and exists (
      select 1
      from public.location_requests r
      where r.id = request_id
        and r.target_id = (select auth.uid())
        and r.requester_id = location_shared_locations.requester_id
        and r.target_id = location_shared_locations.target_id
        and r.status = 'approved'
    )
  );

revoke all on table public.location_shared_locations from public, anon, authenticated;
grant select, insert on table public.location_shared_locations to authenticated;

create or replace function public.approve_location_request(
  p_request_id uuid,
  p_lat double precision,
  p_lng double precision
)
returns public.location_shared_locations
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_request public.location_requests;
  v_location public.location_shared_locations;
begin
  if p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Invalid coordinates'
      using errcode = '22023';
  end if;

  select *
  into v_request
  from public.location_requests
  where id = p_request_id
    and target_id = auth.uid()
    and status = 'pending'
  for update;

  if not found then
    raise exception 'Pending location request not found'
      using errcode = 'P0002';
  end if;

  update public.location_requests
  set status = 'approved',
      responded_at = now()
  where id = p_request_id;

  insert into public.location_shared_locations (
    request_id,
    requester_id,
    target_id,
    lat,
    lng
  )
  values (
    p_request_id,
    v_request.requester_id,
    v_request.target_id,
    p_lat,
    p_lng
  )
  on conflict (request_id) do update
  set lat = excluded.lat,
      lng = excluded.lng,
      shared_at = now()
  returning * into v_location;

  return v_location;
end;
$$;

revoke all on function public.approve_location_request(uuid, double precision, double precision)
  from public, anon;
grant execute on function public.approve_location_request(uuid, double precision, double precision)
  to authenticated;

notify pgrst, 'reload schema';
