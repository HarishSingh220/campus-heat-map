-- 20261228000003_privacy_hardening.sql
-- Privacy hardening after review:
--   1. New signups no longer derive display_name from the email local-part.
--      Existing profiles.display_name values are intentionally NOT modified.
--   2. forum_reactions is no longer fully readable by every signed-in user;
--      SELECT is restricted to the caller's own reactions. Aggregate counts
--      (and "did I react") remain available through
--      public.forum_reaction_summaries(uuid[]), a SECURITY DEFINER function
--      that returns only counts plus the caller's own boolean.
--
-- Apply as the `postgres` role (Supabase SQL editor or `supabase db push`).
-- Depends on: 20261228000001_profiles.sql, 20261228000002_forum.sql.
-- The allowed reaction emoji CHECK constraint
-- (forum_reactions_emoji_allowed) is unchanged by this migration.

-- ---------------------------------------------------------------------------
-- 1. Neutral display-name fallback for new signups
-- Same function name/signature/owner as migration 0001, so the existing
-- on_auth_user_created trigger picks up the new body automatically.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display_name text;
begin
  -- 1. display_name from auth metadata (trimmed; blank counts as missing).
  v_display_name := nullif(btrim(new.raw_user_meta_data ->> 'display_name'), '');

  -- 2. Fallback: full_name from auth metadata (trimmed; blank counts as missing).
  if v_display_name is null then
    v_display_name := nullif(btrim(new.raw_user_meta_data ->> 'full_name'), '');
  end if;

  -- 3. Neutral fallback. Truncate to 80 characters so the CHECK constraint can
  --    never make signup fail. Never derive from the email address.
  v_display_name := coalesce(left(v_display_name, 80), 'New reader');

  insert into public.profiles (id, display_name)
  values (new.id, v_display_name)
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_user()
  from public, anon, authenticated;

-- No UPDATE of existing public.profiles rows: the email-local-part names that
-- migration 0001 already created/backfilled stay as they are.

-- ---------------------------------------------------------------------------
-- 2. Reaction identity privacy
-- Table-level SELECT/INSERT/DELETE grants from migration 0002 stay in place;
-- RLS now narrows SELECT to the caller's own rows.
-- ---------------------------------------------------------------------------
drop policy if exists forum_reactions_select_authenticated on public.forum_reactions;
drop policy if exists forum_reactions_select_own on public.forum_reactions;
create policy forum_reactions_select_own
  on public.forum_reactions
  for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Insert/delete policies are unchanged from migration 0002.

-- Aggregate read model: counts per (topic, emoji) plus whether the caller has
-- that reaction. Runs as definer so it can read all rows, but never returns
-- other users' ids. Null input yields no rows (= ANY (NULL) is NULL -> filtered).
create or replace function public.forum_reaction_summaries(p_topic_ids uuid[])
returns table (
  topic_id uuid,
  emoji text,
  reaction_count bigint,
  reacted_by_me boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.topic_id,
    r.emoji,
    count(*)::bigint as reaction_count,
    bool_or(r.user_id = auth.uid()) as reacted_by_me
  from public.forum_reactions r
  where r.topic_id = any(p_topic_ids)
  group by r.topic_id, r.emoji
$$;

revoke all on function public.forum_reaction_summaries(uuid[]) from public, anon;
grant execute on function public.forum_reaction_summaries(uuid[]) to authenticated;

-- Refresh PostgREST's schema cache so the policy/function changes are visible.
notify pgrst, 'reload schema';
