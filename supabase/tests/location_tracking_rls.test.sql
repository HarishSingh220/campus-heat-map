begin;
select plan(12);
insert into auth.users (id, email, raw_app_meta_data)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'location-owner@example.test', '{"provider":"github","providers":["github"]}'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'location-other@example.test', '{"provider":"github","providers":["github"]}')
on conflict (id) do nothing;

set local role authenticated;
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

select lives_ok(
  $test$insert into public.location_sharing_sessions (id, user_id, expires_at)
        values ('10000000-0000-0000-0000-000000000001', auth.uid(), now() + interval '30 minutes')$test$,
  'an authenticated owner can start their own location session'
);
select lives_ok(
  $test$insert into public.live_locations
        (user_id, session_id, location, accuracy_m, captured_at, expires_at)
        values (
          auth.uid(),
          '10000000-0000-0000-0000-000000000001',
          'SRID=4326;POINT(77.035 28.6129)'::extensions.geography,
          12, now(), now() + interval '3 minutes'
        )$test$,
  'an owner can store a location for their active session'
);
select is((select count(*)::integer from public.live_locations), 1,
  'the owner can read their own precise location');
select lives_ok(
  $test$insert into public.location_preferences (user_id) values (auth.uid())$test$,
  'an owner can create their heatmap preference'
);
select is(
  (select heatmap_opt_in from public.location_preferences where user_id = auth.uid()),
  false,
  'heatmap participation defaults to off'
);

set local request.jwt.claim.sub = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
select is((select count(*)::integer from public.live_locations), 0,
  'another authenticated student cannot read the owner location');
select is_empty(
  $test$update public.live_locations set accuracy_m = 1
        where user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
        returning user_id$test$,
  'another authenticated student cannot update the owner location'
);
select throws_ok(
  $test$insert into public.live_locations
        (user_id, session_id, location, accuracy_m, captured_at, expires_at)
        values (
          'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
          '10000000-0000-0000-0000-000000000001',
          'SRID=4326;POINT(77.035 28.6129)'::extensions.geography,
          12, now(), now() + interval '3 minutes'
        )$test$,
  'P0001', null,
  'a student cannot forge a location owned by another user'
);

set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
select throws_ok(
  $test$update public.live_locations set captured_at = now() - interval '5 minutes'
        where user_id = auth.uid()$test$,
  'P0001', null,
  'the database rejects stale location updates'
);
select lives_ok(
  $test$update public.location_sharing_sessions set stopped_at = now()
        where id = '10000000-0000-0000-0000-000000000001'$test$,
  'the owner can stop their own session'
);
select throws_ok(
  $test$update public.location_sharing_sessions set stopped_at = null
        where id = '10000000-0000-0000-0000-000000000001'$test$,
  'P0001', null,
  'a stopped location session cannot be reactivated'
);

set local role anon;
select throws_ok(
  $test$select * from public.live_locations$test$,
  '42501', null,
  'anonymous clients have no grant to read precise locations'
);
select * from finish();
rollback;
