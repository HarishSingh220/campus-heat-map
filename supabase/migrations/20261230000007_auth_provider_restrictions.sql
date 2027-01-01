-- 20261230000007_auth_provider_restrictions.sql
-- Restrict new signups to Google (NSUT domain only) and GitHub.
--
-- Replaces public.handle_new_user() again (same name/signature/SECURITY
-- DEFINER/search_path = ''), keeping the 0004 OAuth profile metadata logic:
--   1. Provider gate, BEFORE the profile insert:
--      - provider resolves from lower(raw_app_meta_data->>'provider'); when
--        that is blank/missing and raw_app_meta_data->'providers' is a JSON
--        array, falls back to its first element, lowercased.
--      - 'google': email (trimmed, lowercased) must be non-empty, contain
--        exactly one '@' with a non-empty local part and no whitespace, and
--        its domain after '@' must be exactly 'nsut.ac.in'. Subdomains,
--        lookalike domains and malformed addresses are rejected.
--      - 'github': allowed, including accounts whose email is NULL.
--      - any other provider (email/password, etc.): rejected.
--      Rejections raise SQLSTATE 23514 (check_violation).
--   2. display_name: display_name -> full_name -> name -> user_name ->
--      preferred_username -> 'New reader' (trimmed, truncated to 80 chars,
--      never derived from email).
--   3. avatar_url: avatar_url -> picture (trimmed, blank counts as null); only
--      kept when it starts with 'https://' and is <= 500 characters, otherwise
--      stored as NULL.
--
-- Existing auth.users and public.profiles rows are NOT modified or deleted by
-- this migration; the gate only applies to new auth.users inserts.
--
-- Apply as the `postgres` role (Supabase SQL editor or `supabase db push`).
-- Depends on: 20261228000001_profiles.sql, 20261228000003_privacy_hardening.sql,
-- 20261228000004_oauth_profile_metadata.sql.
-- Same function name/signature, so the existing on_auth_user_created trigger
-- picks up the new body automatically. No API schema change, so no PostgREST
-- schema reload notification is needed.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_provider text;
  v_email text;
  v_display_name text;
  v_avatar_url text;
begin
  -- 0. Signup provider gate.
  v_provider := lower(btrim(coalesce(new.raw_app_meta_data ->> 'provider', '')));
  if v_provider = ''
     and jsonb_typeof(new.raw_app_meta_data -> 'providers') = 'array'
  then
    v_provider := lower(btrim(coalesce(
      (new.raw_app_meta_data -> 'providers') ->> 0,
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

  -- 1. Display name resolution (trimmed; blank/whitespace-only is missing).
  --    a. display_name
  v_display_name := nullif(btrim(new.raw_user_meta_data ->> 'display_name'), '');
  --    b. full_name
  if v_display_name is null then
    v_display_name := nullif(btrim(new.raw_user_meta_data ->> 'full_name'), '');
  end if;
  --    c. name
  if v_display_name is null then
    v_display_name := nullif(btrim(new.raw_user_meta_data ->> 'name'), '');
  end if;
  --    d. user_name (GitHub)
  if v_display_name is null then
    v_display_name := nullif(btrim(new.raw_user_meta_data ->> 'user_name'), '');
  end if;
  --    e. preferred_username
  if v_display_name is null then
    v_display_name := nullif(btrim(new.raw_user_meta_data ->> 'preferred_username'), '');
  end if;
  --    f. Neutral fallback, truncated to 80 characters so the CHECK constraint
  --       can never make signup fail. Never derive from email.
  v_display_name := coalesce(left(v_display_name, 80), 'New reader');

  -- 2. Avatar URL: avatar_url, else picture; trimmed, blank counts as null.
  v_avatar_url := nullif(btrim(new.raw_user_meta_data ->> 'avatar_url'), '');
  if v_avatar_url is null then
    v_avatar_url := nullif(btrim(new.raw_user_meta_data ->> 'picture'), '');
  end if;

  -- Only store https:// URLs that fit the profiles.avatar_url CHECK (<= 500).
  if v_avatar_url is not null
     and (left(v_avatar_url, 8) <> 'https://' or char_length(v_avatar_url) > 500)
  then
    v_avatar_url := null;
  end if;

  -- 3. Insert the profile. Existing rows are never overwritten.
  insert into public.profiles (id, display_name, avatar_url)
  values (new.id, v_display_name, v_avatar_url)
  on conflict (id) do nothing;

  return new;
end;
$$;

-- Trigger functions do not need EXECUTE for callers; keep the function off the
-- Data API / RPC surface, same as previous migrations.
revoke all on function public.handle_new_user() from public, anon, authenticated;
