begin;
select plan(20);

insert into auth.users (id, email, raw_app_meta_data)
values
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'map-owner@example.test', '{"provider":"github","providers":["github"]}'),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'map-other@example.test', '{"provider":"github","providers":["github"]}')
on conflict (id) do nothing;

set local role authenticated;
set local request.jwt.claim.sub = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

select lives_ok(
  $test$insert into public.location_sharing_sessions (id, user_id, expires_at)
        values (
          '20000000-0000-0000-0000-000000000001',
          auth.uid(),
          now() + interval '30 minutes'
        )$test$,
  'an owner can start a location session for the map'
);
select lives_ok(
  $test$insert into public.location_preferences (user_id)
        values (auth.uid())$test$,
  'an owner can create map preferences'
);
select is(
  (select global_map_opt_in from public.location_preferences where user_id = auth.uid()),
  false,
  'global map visibility defaults off'
);
select lives_ok(
  $test$insert into public.live_locations
        (user_id, session_id, location, accuracy_m, captured_at, expires_at)
        values (
          auth.uid(),
          '20000000-0000-0000-0000-000000000001',
          'SRID=4326;POINT(-77.0382 28.6108)'::extensions.geography,
          12, now(), now() + interval '3 minutes'
        )$test$,
  'an owner can store a fresh map position'
);
select is(
  (select count(*)::integer from public.location_map_counts()),
  0,
  'locations are not aggregated unless the separate map opt-in is enabled'
);

select lives_ok(
  $test$update public.location_preferences
        set global_map_opt_in = true
        where user_id = auth.uid()$test$,
  'an owner can enable global map visibility'
);
select is(
  (select global_map_opt_in from public.location_preferences where user_id = auth.uid()),
  true,
  'global map visibility is explicitly enabled'
);
select is(
  (select count(*)::integer from public.location_map_counts()
   where tile_x = 14 and tile_z = 16 and people_count = 1),
  1,
  'an opted-in singleton appears as one count in a stable 36m tile'
);
select is(
  (select count(*)::integer from public.location_map_counts()),
  1,
  'the RPC returns one aggregated tile and no per-person rows'
);

set local request.jwt.claim.sub = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
select lives_ok(
  $test$insert into public.location_sharing_sessions (id, user_id, expires_at)
        values (
          '20000000-0000-0000-0000-000000000002',
          auth.uid(),
          now() + interval '30 minutes'
        )$test$,
  'a second owner can start a location session'
);
select lives_ok(
  $test$insert into public.location_preferences (user_id)
        values (auth.uid())$test$,
  'a second owner can create map preferences'
);
select lives_ok(
  $test$insert into public.live_locations
        (user_id, session_id, location, accuracy_m, captured_at, expires_at)
        values (
          auth.uid(),
          '20000000-0000-0000-0000-000000000002',
          extensions.ST_SetSRID(
            extensions.ST_MakePoint(
              -77.0382 + 5 / (111320 * cos(radians(28.6108))),
              28.6108 - 5 / 111320
            ),
            4326
          )::extensions.geography,
          12, now(), now() + interval '3 minutes'
        )$test$,
  'a second owner can store a fresh position in the same grid block'
);
select lives_ok(
  $test$update public.location_preferences
        set global_map_opt_in = true
        where user_id = auth.uid()$test$,
  'the second owner can opt in independently'
);
select is(
  (select people_count::integer from public.location_map_counts()
   where tile_x = 14 and tile_z = 16),
  2,
  'two opted-in positions in a block are aggregated into one count'
);
select lives_ok(
  $test$update public.location_preferences
        set global_map_opt_in = false
        where user_id = auth.uid()$test$,
  'the second owner can turn map visibility off'
);
select is(
  (select people_count::integer from public.location_map_counts()
   where tile_x = 14 and tile_z = 16),
  1,
  'opting out immediately removes only that owner from the aggregate'
);

set local request.jwt.claim.sub = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
select lives_ok(
  $test$update public.live_locations
        set location = extensions.ST_SetSRID(
          extensions.ST_MakePoint(
            -77.0382 + 437.9 / (111320 * cos(radians(28.6108))),
            28.6108 + 88.5 / 111320
          ),
          4326
        )::extensions.geography,
        captured_at = now() + interval '1 second'
        where user_id = auth.uid()$test$,
  'an owner can update to a fresh position near the campus boundary'
);
select is(
  (select count(*)::integer from public.location_map_counts()
   where tile_x = 26 and tile_z = 13 and people_count = 1),
  1,
  'a position inside the campus edge is included in its tile count'
);

select lives_ok(
  $test$update public.location_sharing_sessions
        set stopped_at = now()
        where id = '20000000-0000-0000-0000-000000000001'$test$,
  'an owner can stop map sharing'
);
select is(
  (select count(*)::integer from public.location_map_counts()),
  0,
  'stopped sessions are excluded from map counts'
);

select * from finish();
rollback;
