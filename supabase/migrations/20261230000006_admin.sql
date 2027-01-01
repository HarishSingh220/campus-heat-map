-- 20261230000006_admin.sql
-- Admin moderation support:
--   1. public.admin_audit_log: append-only audit trail for admin actions.
--      RLS is enabled with NO policies (deny all for anon/authenticated), no
--      grants to anon/authenticated, and SELECT/INSERT plus identity-sequence
--      access for service_role only. No foreign keys on purpose, so audit rows
--      survive deletion of the admin or target user.
--   2. public.admin_list_users(p_search, p_limit, p_offset): paginated profile
--      listing with auth email and total filtered count (service_role only).
--   3. public.admin_update_profile(p_admin_id, p_user_id, p_patch): validates
--      an allow-listed JSON patch, locks and updates the profile, writes an
--      audit row and returns the updated profile with email (service_role only).
--
-- Apply as the `postgres` role (Supabase SQL editor or `supabase db push`).
-- Depends on: 20261228000001_profiles.sql, 20261230000005_reputation.sql.
-- API schema change (new table + RPCs), so notify PostgREST to reload.

-- ---------------------------------------------------------------------------
-- Table: public.admin_audit_log
-- ---------------------------------------------------------------------------
create table if not exists public.admin_audit_log (
  id bigint generated always as identity primary key,
  admin_id uuid not null,
  target_user_id uuid,
  action text not null
    constraint admin_audit_log_action_length
      check (char_length(action) between 1 and 64),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_log_created_at_idx
  on public.admin_audit_log (created_at desc);

create index if not exists admin_audit_log_target_user_id_idx
  on public.admin_audit_log (target_user_id);

-- ---------------------------------------------------------------------------
-- Row Level Security (enabled in the same migration that creates the table)
-- No policies on purpose: anon/authenticated are denied every row even if a
-- grant were ever added by mistake. Only service_role (BYPASSRLS) and
-- SECURITY DEFINER functions owned by postgres touch this table.
-- ---------------------------------------------------------------------------
alter table public.admin_audit_log enable row level security;

-- ---------------------------------------------------------------------------
-- Privileges: no client access at all; service_role gets read/append only.
-- ---------------------------------------------------------------------------
revoke all on table public.admin_audit_log from public, anon, authenticated;
revoke all on sequence public.admin_audit_log_id_seq from public, anon, authenticated;

grant select, insert on table public.admin_audit_log to service_role;
grant usage, select on sequence public.admin_audit_log_id_seq to service_role;

-- ---------------------------------------------------------------------------
-- Function: public.admin_list_users(p_search, p_limit, p_offset)
-- Lists profiles newest first with the auth email and the filtered row count.
-- p_search is trimmed; when non-empty it matches display_name or email with a
-- case-insensitive ILIKE. p_limit is clamped to 1..50 (default 20) and
-- p_offset to >= 0 (default 0). SECURITY DEFINER to read auth.users and bypass
-- profile RLS; EXECUTE is granted to service_role only.
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_users(
  p_search text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid,
  email text,
  display_name text,
  avatar_url text,
  bio text,
  is_verified boolean,
  reputation integer,
  created_at timestamptz,
  updated_at timestamptz,
  total_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with params as (
    select
      nullif(btrim(coalesce(p_search, '')), '') as search_term,
      least(greatest(coalesce(p_limit, 20), 1), 50) as row_limit,
      greatest(coalesce(p_offset, 0), 0) as row_offset
  ),
  filtered as (
    select
      p.id,
      u.email::text as email,
      p.display_name,
      p.avatar_url,
      p.bio,
      p.is_verified,
      p.reputation,
      p.created_at,
      p.updated_at
    from public.profiles p
    left join auth.users u on u.id = p.id
    cross join params prm
    where prm.search_term is null
       or p.display_name ilike '%' || prm.search_term || '%'
       or coalesce(u.email::text, '') ilike '%' || prm.search_term || '%'
  )
  select
    f.id,
    f.email,
    f.display_name,
    f.avatar_url,
    f.bio,
    f.is_verified,
    f.reputation,
    f.created_at,
    f.updated_at,
    count(*) over () as total_count
  from filtered f
  order by f.created_at desc, f.id
  limit (select prm.row_limit from params prm)
  offset (select prm.row_offset from params prm);
$$;

revoke all on function public.admin_list_users(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.admin_list_users(text, integer, integer)
  to service_role;

-- ---------------------------------------------------------------------------
-- Function: public.admin_update_profile(p_admin_id, p_user_id, p_patch)
-- Applies a strictly validated, allow-listed patch to one profile, records an
-- admin_audit_log row and returns the updated profile joined with auth email.
--
-- p_patch must be a non-empty JSON object containing only keys from:
--   display_name  string, trimmed, 1..80 chars
--   avatar_url    string or null; trimmed, blank -> null; must start with
--                 https://, <= 500 chars, no whitespace
--   bio           string or null; trimmed, blank -> null, <= 300 chars
--   is_verified   JSON boolean
--   reputation    JSON number matching ^[0-9]{1,7}$, integer 0..1000000
-- Invalid input raises SQLSTATE 22023; a missing profile raises SQLSTATE P0002
-- with message 'Profile not found.'. Omitted fields are left untouched and
-- explicit null values clear avatar_url/bio. The profiles_set_updated_at
-- trigger touches updated_at.
--
-- SECURITY DEFINER so it can update the profile and insert the audit row;
-- EXECUTE is granted to service_role only.
-- ---------------------------------------------------------------------------
create or replace function public.admin_update_profile(
  p_admin_id uuid,
  p_user_id uuid,
  p_patch jsonb
)
returns table (
  id uuid,
  email text,
  display_name text,
  avatar_url text,
  bio text,
  is_verified boolean,
  reputation integer,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_has_display_name boolean := false;
  v_display_name text;
  v_has_avatar_url boolean := false;
  v_avatar_url text;
  v_has_bio boolean := false;
  v_bio text;
  v_has_is_verified boolean := false;
  v_is_verified boolean;
  v_has_reputation boolean := false;
  v_reputation integer;
  v_raw jsonb;
  v_text text;
  v_trimmed text;
  v_fields text[];
begin
  -- 1. Validate the patch envelope: non-null JSON object, non-empty, and only
  --    allow-listed keys.
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'Profile patch must be a JSON object.'
      using errcode = '22023';
  end if;

  if p_patch = '{}'::jsonb then
    raise exception 'Profile patch must not be empty.'
      using errcode = '22023';
  end if;

  perform 1
  from jsonb_object_keys(p_patch) as k(field_name)
  where k.field_name not in (
    'display_name', 'avatar_url', 'bio', 'is_verified', 'reputation'
  );

  if found then
    raise exception 'Profile patch contains an unsupported field.'
      using errcode = '22023';
  end if;

  -- 2. Validate and normalize each provided field.

  -- display_name: string, trimmed, 1..80 characters.
  if p_patch ? 'display_name' then
    v_has_display_name := true;
    if jsonb_typeof(p_patch -> 'display_name') <> 'string' then
      raise exception 'display_name must be a string.'
        using errcode = '22023';
    end if;
    v_display_name := btrim(p_patch ->> 'display_name');
    if char_length(v_display_name) < 1 or char_length(v_display_name) > 80 then
      raise exception 'display_name must be between 1 and 80 characters.'
        using errcode = '22023';
    end if;
  end if;

  -- avatar_url: null, or string trimmed -> null when blank; https:// URL of at
  -- most 500 chars with no whitespace.
  if p_patch ? 'avatar_url' then
    v_has_avatar_url := true;
    v_raw := p_patch -> 'avatar_url';
    if jsonb_typeof(v_raw) = 'null' then
      v_avatar_url := null;
    elsif jsonb_typeof(v_raw) <> 'string' then
      raise exception 'avatar_url must be a string or null.'
        using errcode = '22023';
    else
      v_trimmed := btrim(p_patch ->> 'avatar_url');
      if v_trimmed = '' then
        v_avatar_url := null;
      else
        if left(v_trimmed, 8) <> 'https://'
           or char_length(v_trimmed) > 500
           or v_trimmed ~ '[[:space:]]'
        then
          raise exception 'avatar_url must be an https:// URL of at most 500 characters with no spaces.'
            using errcode = '22023';
        end if;
        v_avatar_url := v_trimmed;
      end if;
    end if;
  end if;

  -- bio: null, or string trimmed -> null when blank; at most 300 chars.
  if p_patch ? 'bio' then
    v_has_bio := true;
    v_raw := p_patch -> 'bio';
    if jsonb_typeof(v_raw) = 'null' then
      v_bio := null;
    elsif jsonb_typeof(v_raw) <> 'string' then
      raise exception 'bio must be a string or null.'
        using errcode = '22023';
    else
      v_trimmed := btrim(p_patch ->> 'bio');
      if char_length(v_trimmed) > 300 then
        raise exception 'bio must be at most 300 characters.'
          using errcode = '22023';
      end if;
      v_bio := nullif(v_trimmed, '');
    end if;
  end if;

  -- is_verified: JSON boolean only (not strings/numbers/null).
  if p_patch ? 'is_verified' then
    v_has_is_verified := true;
    if jsonb_typeof(p_patch -> 'is_verified') <> 'boolean' then
      raise exception 'is_verified must be a JSON boolean.'
        using errcode = '22023';
    end if;
    v_is_verified := (p_patch ->> 'is_verified')::boolean;
  end if;

  -- reputation: JSON number whose text form is 1..7 digits, integer 0..1000000.
  if p_patch ? 'reputation' then
    v_has_reputation := true;
    if jsonb_typeof(p_patch -> 'reputation') <> 'number' then
      raise exception 'reputation must be a JSON number.'
        using errcode = '22023';
    end if;
    v_text := p_patch ->> 'reputation';
    if v_text !~ '^[0-9]{1,7}$' then
      raise exception 'reputation must be an integer between 0 and 1000000.'
        using errcode = '22023';
    end if;
    v_reputation := v_text::integer;
    if v_reputation < 0 or v_reputation > 1000000 then
      raise exception 'reputation must be between 0 and 1000000.'
        using errcode = '22023';
    end if;
  end if;

  -- 3. Lock the target profile row; fail with P0002 if it does not exist.
  perform 1
  from public.profiles p
  where p.id = p_user_id
  for update;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  -- 4. Update only the provided fields; CASE per key keeps omitted columns
  --    untouched. Explicit JSON null clears avatar_url/bio. The
  --    profiles_set_updated_at trigger overwrites updated_at.
  update public.profiles p
  set
    display_name = case when v_has_display_name then v_display_name else p.display_name end,
    avatar_url = case when v_has_avatar_url then v_avatar_url else p.avatar_url end,
    bio = case when v_has_bio then v_bio else p.bio end,
    is_verified = case when v_has_is_verified then v_is_verified else p.is_verified end,
    reputation = case when v_has_reputation then v_reputation else p.reputation end
  where p.id = p_user_id;

  -- 5. Audit: sorted list of patched keys + the raw validated patch.
  v_fields := array(
    select k.field_name
    from jsonb_object_keys(p_patch) as k(field_name)
    order by k.field_name
  );

  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (
    p_admin_id,
    p_user_id,
    'profile.update',
    jsonb_build_object(
      'fields', to_jsonb(v_fields),
      'patch', p_patch
    )
  );

  -- 6. Return the updated profile joined with the auth email.
  return query
  select
    p.id,
    u.email::text,
    p.display_name,
    p.avatar_url,
    p.bio,
    p.is_verified,
    p.reputation,
    p.created_at,
    p.updated_at
  from public.profiles p
  left join auth.users u on u.id = p.id
  where p.id = p_user_id;
end;
$$;

revoke all on function public.admin_update_profile(uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.admin_update_profile(uuid, uuid, jsonb)
  to service_role;

-- Refresh PostgREST's schema cache so the table and RPCs are visible.
notify pgrst, 'reload schema';
