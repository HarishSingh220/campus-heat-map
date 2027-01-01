-- 20261230000005_reputation.sql
-- Adds a server-managed reputation counter to public.profiles.
--
--   * reputation: integer, NOT NULL DEFAULT 0, checked 0..1000000 by the named
--     constraint profiles_reputation_range.
--   * Intentionally NOT added to the column-level UPDATE grant for
--     authenticated. Users can read it through the table-level SELECT grant,
--     but only service_role / SQL run as the table owner can change it.
--
-- Apply as the `postgres` role (Supabase SQL editor or `supabase db push`).
-- Depends on: 20261228000001_profiles.sql.
-- API schema change (new column), so notify PostgREST to reload.

alter table public.profiles
  add column if not exists reputation integer not null default 0;

-- Named CHECK constraint, added idempotently so re-running is safe.
do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conname = 'profiles_reputation_range'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_reputation_range
      check (reputation >= 0 and reputation <= 1000000);
  end if;
end;
$$;

-- The existing authenticated column grant from 0001 remains
--   update (display_name, avatar_url, bio, updated_at)
-- and deliberately excludes reputation.

-- Refresh PostgREST's schema cache so the new column is visible via the API.
notify pgrst, 'reload schema';
