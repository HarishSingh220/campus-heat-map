-- 20261230000008_auth_data_layer.sql
-- Defence in depth for OAuth-only sign-in (Google limited to @nsut.ac.in,
-- GitHub allowed):
--   1. public.auth_identity_allowed(): reads the request JWT claims and returns
--      true only for GitHub or NSUT-domain Google identities. Used by
--      RESTRICTIVE RLS policies so a legacy email/password or non-NSUT Google
--      JWT cannot read or write the forum tables directly through PostgREST.
--   2. RESTRICTIVE RLS policies on profiles, forum_topics, forum_comments and
--      forum_reactions requiring public.auth_identity_allowed(). Existing
--      permissive policies still apply; RESTRICTIVE policies are ANDed with
--      them.
--   3. BEFORE INSERT OR UPDATE trigger on auth.users that re-runs the provider
--      and @nsut.ac.in domain gate when email or raw_app_meta_data changes,
--      closing the "change email to an @nsut.ac.in address" bypass.
--
-- NOTE: disabling the hosted Email provider and removing/banning existing
-- email/password and non-NSUT Google accounts is still required in the
-- Supabase dashboard; this migration only blocks their data access and future
-- changes.
--
-- Apply as the `postgres` role (Supabase SQL editor or `supabase db push`).
-- Depends on: 20261228000001..00004, 20261230000005..00007.

-- ---------------------------------------------------------------------------
-- 1. Request-identity helper
-- ---------------------------------------------------------------------------
create or replace function public.auth_identity_allowed()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_claims jsonb;
  v_provider text;
  v_email text;
begin
  v_claims := auth.jwt();
  if v_claims is null or jsonb_typeof(v_claims) <> 'object' then
    return false;
  end if;

  v_provider := lower(btrim(coalesce(
    v_claims -> 'app_metadata' ->> 'provider',
    ''
  )));
  if v_provider = ''
     and jsonb_typeof(v_claims -> 'app_metadata' -> 'providers') = 'array'
  then
    v_provider := lower(btrim(coalesce(
      v_claims -> 'app_metadata' -> 'providers' ->> 0,
      ''
    )));
  end if;

  if v_provider = 'github' then
    return true;
  end if;

  if v_provider = 'google' then
    if v_claims -> 'email_verified' = 'false'::jsonb then
      return false;
    end if;
    v_email := lower(btrim(coalesce(v_claims ->> 'email', '')));
    return v_email <> ''
      and char_length(v_email) - char_length(replace(v_email, '@', '')) = 1
      and split_part(v_email, '@', 1) <> ''
      and split_part(v_email, '@', 2) = 'nsut.ac.in'
      and v_email !~ '[[:space:]]';
  end if;

  return false;
end;
$$;

revoke all on function public.auth_identity_allowed() from public, anon;
grant execute on function public.auth_identity_allowed() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. RESTRICTIVE RLS policies (ANDed with existing permissive policies)
-- ---------------------------------------------------------------------------
drop policy if exists profiles_require_allowed_identity on public.profiles;
create policy profiles_require_allowed_identity
  on public.profiles
  as restrictive
  for all
  to authenticated
  using (public.auth_identity_allowed())
  with check (public.auth_identity_allowed());

drop policy if exists forum_topics_require_allowed_identity on public.forum_topics;
create policy forum_topics_require_allowed_identity
  on public.forum_topics
  as restrictive
  for all
  to authenticated
  using (public.auth_identity_allowed())
  with check (public.auth_identity_allowed());

drop policy if exists forum_comments_require_allowed_identity on public.forum_comments;
create policy forum_comments_require_allowed_identity
  on public.forum_comments
  as restrictive
  for all
  to authenticated
  using (public.auth_identity_allowed())
  with check (public.auth_identity_allowed());

drop policy if exists forum_reactions_require_allowed_identity on public.forum_reactions;
create policy forum_reactions_require_allowed_identity
  on public.forum_reactions
  as restrictive
  for all
  to authenticated
  using (public.auth_identity_allowed())
  with check (public.auth_identity_allowed());

-- ---------------------------------------------------------------------------
-- 3. Gate auth.users email / app_metadata changes
-- ---------------------------------------------------------------------------
create or replace function public.enforce_auth_user_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_provider text;
  v_email text;
begin
  v_provider := lower(btrim(coalesce(new.raw_app_meta_data ->> 'provider', '')));
  if v_provider = ''
     and jsonb_typeof(new.raw_app_meta_data -> 'providers') = 'array'
  then
    v_provider := lower(btrim(coalesce(
      new.raw_app_meta_data -> 'providers' ->> 0,
      ''
    )));
  end if;

  if v_provider = 'google' then
    v_email := lower(btrim(coalesce(new.email, '')));
    if v_email = ''
       or char_length(v_email) - char_length(replace(v_email, '@', '')) <> 1
       or split_part(v_email, '@', 1) = ''
       or split_part(v_email, '@', 2) <> 'nsut.ac.in'
       or v_email ~ '[[:space:]]'
    then
      raise exception 'Google sign-in is limited to @nsut.ac.in email addresses.'
        using errcode = '23514';
    end if;
  elsif v_provider <> 'github' then
    raise exception 'Only Google and GitHub sign-in are supported.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_auth_user_identity() from public, anon, authenticated;

drop trigger if exists enforce_auth_user_identity on auth.users;
create trigger enforce_auth_user_identity
  before insert or update of email, raw_app_meta_data on auth.users
  for each row
  execute function public.enforce_auth_user_identity();

-- Refresh PostgREST's schema cache so the helper/policies are visible.
notify pgrst, 'reload schema';
