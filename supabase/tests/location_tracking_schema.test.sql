begin;
select plan(24);
select ok(
  exists (select 1 from pg_extension where extname = 'postgis' and extnamespace = 'extensions'::regnamespace),
  'PostGIS is installed in the non-exposed extensions schema'
);
select has_table('public', 'location_preferences', 'location preferences table exists');
select has_column('public', 'location_preferences', 'global_map_opt_in', 'global map visibility has its own preference');
select has_table('public', 'location_sharing_sessions', 'location sharing sessions table exists');
select has_table('public', 'live_locations', 'latest live locations table exists');
select has_column('public', 'live_locations', 'location', 'precise location uses a PostGIS column');
select ok((select relrowsecurity from pg_class where oid = 'public.location_preferences'::regclass), 'location preferences has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.location_sharing_sessions'::regclass), 'location sessions has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.live_locations'::regclass), 'live locations has RLS enabled');
select ok(not has_table_privilege('anon', 'public.location_preferences', 'select'), 'anon cannot read location preferences');
select ok(not has_table_privilege('anon', 'public.location_sharing_sessions', 'select'), 'anon cannot read location sessions');
select ok(not has_table_privilege('anon', 'public.live_locations', 'select'), 'anon cannot read precise locations');
select ok(
  not has_function_privilege('anon', 'public.location_map_counts()', 'execute'),
  'anonymous clients cannot execute the map aggregation RPC'
);
select ok(
  has_function_privilege('authenticated', 'public.location_map_counts()', 'execute'),
  'signed-in clients can execute the aggregate-only map RPC'
);
select ok(
  (select p.proallargnames::text = '{tile_x,tile_z,people_count}'
   from pg_proc p
   where p.oid = 'public.location_map_counts()'::regprocedure),
  'the map RPC returns only tile indices and an aggregate count'
);
select ok(not has_schema_privilege('anon', 'private', 'usage'), 'anonymous clients cannot access the private aggregation schema');
select ok(has_schema_privilege('authenticated', 'private', 'usage'), 'authenticated callers can use the internal aggregation wrapper');
select ok(exists (select 1 from pg_trigger where tgrelid = 'public.location_sharing_sessions'::regclass and tgname = 'guard_location_session_write' and not tgisinternal), 'location sessions have an integrity trigger');
select ok(exists (select 1 from pg_trigger where tgrelid = 'public.live_locations'::regclass and tgname = 'guard_live_location_write' and not tgisinternal), 'live locations have a validation and expiry trigger');
select ok(exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'live_locations' and indexname = 'live_locations_location_gist_idx'), 'live locations have a GiST spatial index');
select ok(exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'live_locations' and indexname = 'live_locations_expiry_idx'), 'live locations have an expiry index');
select is((select count(*)::integer from pg_policies where schemaname = 'public' and tablename = 'location_preferences'), 3, 'location preferences have owner-scoped policies');
select is((select count(*)::integer from pg_policies where schemaname = 'public' and tablename = 'location_sharing_sessions'), 3, 'location sessions have owner-scoped policies');
select is((select count(*)::integer from pg_policies where schemaname = 'public' and tablename = 'live_locations'), 4, 'live locations have owner and active-session policies');
select * from finish();
rollback;
