-- Global map participation is separate from the existing heatmap preference.
alter table public.location_preferences
  add column if not exists global_map_opt_in boolean not null default false;

grant update (global_map_opt_in, updated_at)
  on table public.location_preferences to authenticated;

-- Keep the privileged aggregation implementation outside the exposed API
-- schemas. The public wrapper only returns stable 2x2 grid-block counts.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.location_map_counts()
returns table (tile_x integer, tile_z integer, people_count bigint)
language sql
stable
security definer
set search_path = ''
as $location_map_counts$
  with campus_boundary as (
    select extensions.ST_GeomFromText(
      'POLYGON((
        -303.5 245, -294.9 274.6, -277 335.1, -276.6 336.4,
        -271.7 352.7, -269.8 359.2, -244.4 445, -231.9 487.3,
        -169.8 534, 166.4 438.4, 364.4 379.3, 410.2 91.3,
        418.9 38.9, 438.4 -89.2, 413.5 -89.5, 413.3 -71.6,
        386.8 -72.2, 386.8 -89.8, 208.6 -92.8, 108.9 -95.1,
        107.4 -161.6, 107.5 -170.1, 97.4 -170.3, 97.2 -157.3,
        63.1 -157.8, 63.5 -188, 80.6 -187.7, 80.8 -205,
        108.4 -204.6, 108.5 -212, 108.3 -235.3, 107.6 -390,
        43.4 -388.8, 39.7 -567.9, -149.2 -572, -148.3 -521.5,
        -159.1 -523.2, -161.7 -390.9, -162.5 -350.2, -162.9 -331.8,
        -359.7 -334, -404.8 -334.5, -426.8 -334.8, -430 -399.3,
        -488 -399.4, -446.8 -263.2, -303.5 245
      ))',
      0
    ) as shape
  ),
  projected_locations as (
    select
      (extensions.ST_X(l.location::extensions.geometry) + 77.0382)
        * 111320 * pg_catalog.cos(pg_catalog.radians(28.6108)) as x,
      (28.6108 - extensions.ST_Y(l.location::extensions.geometry))
        * 111320 as z
    from public.live_locations as l
    join public.location_sharing_sessions as s
      on s.id = l.session_id
     and s.user_id = l.user_id
    join public.location_preferences as p
      on p.user_id = l.user_id
     and p.global_map_opt_in
    where (select auth.uid()) is not null
      and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') <> 'true'
      and l.expires_at > now()
      and l.captured_at > now() - interval '90 seconds'
      and s.stopped_at is null
      and s.expires_at > now()
  ),
  campus_locations as (
    select
      -- The 36m tiles align to the existing 18m grid's (-504m, -576m) origin.
      pg_catalog.floor((p.x + 504) / 36)::integer as tile_x,
      pg_catalog.floor((p.z + 576) / 36)::integer as tile_z
    from projected_locations as p
    cross join campus_boundary as b
    where extensions.ST_Covers(
      b.shape,
      extensions.ST_SetSRID(extensions.ST_MakePoint(p.x, p.z), 0)
    )
  )
  select c.tile_x, c.tile_z, count(*)::bigint
  from campus_locations as c
  group by c.tile_x, c.tile_z;
$location_map_counts$;

revoke all on function private.location_map_counts()
  from public, anon, authenticated;
grant execute on function private.location_map_counts()
  to authenticated;

create or replace function public.location_map_counts()
returns table (tile_x integer, tile_z integer, people_count bigint)
language sql
stable
security invoker
set search_path = ''
as $location_map_counts$
  select counts.tile_x, counts.tile_z, counts.people_count
  from private.location_map_counts() as counts;
$location_map_counts$;

revoke all on function public.location_map_counts()
  from public, anon, authenticated;
grant execute on function public.location_map_counts()
  to authenticated;

notify pgrst, 'reload schema';