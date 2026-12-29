-- 20261228000002_forum.sql
-- Campus forum: event-posted topics, comments and emoji reactions.
--
-- Apply as the `postgres` role (Supabase SQL editor or `supabase db push`).
-- Depends on: 20261228000001_profiles.sql (public.profiles,
-- public.touch_updated_at(), auth.uid()).

-- ===========================================================================
-- public.forum_topics
-- ===========================================================================
create table if not exists public.forum_topics (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null
    references public.profiles (id) on delete cascade,
  event_name text not null
    constraint forum_topics_event_name_length
      check (char_length(event_name) between 1 and 120),
  description text not null
    constraint forum_topics_description_length
      check (char_length(description) between 1 and 5000),
  host text not null
    constraint forum_topics_host_length
      check (char_length(host) between 1 and 120),
  society text not null
    constraint forum_topics_society_length
      check (char_length(society) between 1 and 120),
  location_name text not null
    constraint forum_topics_location_name_length
      check (char_length(location_name) between 1 and 200),
  location_lat double precision not null
    constraint forum_topics_location_lat_range
      check (location_lat between -90 and 90),
  location_lng double precision not null
    constraint forum_topics_location_lng_range
      check (location_lng between -180 and 180),
  location_place_id text
    constraint forum_topics_location_place_id_length
      check (location_place_id is null or char_length(location_place_id) <= 255),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists forum_topics_created_at_idx
  on public.forum_topics (created_at desc);
create index if not exists forum_topics_author_id_idx
  on public.forum_topics (author_id);

drop trigger if exists forum_topics_set_updated_at on public.forum_topics;
create trigger forum_topics_set_updated_at
  before update on public.forum_topics
  for each row
  execute function public.touch_updated_at();

alter table public.forum_topics enable row level security;

drop policy if exists forum_topics_select_authenticated on public.forum_topics;
create policy forum_topics_select_authenticated
  on public.forum_topics
  for select
  to authenticated
  using (true);

-- Only a verified profile may create a topic, and only as themselves.
-- The EXISTS subquery is allowed because profiles_select_authenticated lets
-- every signed-in user read public.profiles.
drop policy if exists forum_topics_insert_verified_author on public.forum_topics;
create policy forum_topics_insert_verified_author
  on public.forum_topics
  for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.is_verified
    )
  );

drop policy if exists forum_topics_delete_own on public.forum_topics;
create policy forum_topics_delete_own
  on public.forum_topics
  for delete
  to authenticated
  using (author_id = (select auth.uid()));

-- No UPDATE policy and no UPDATE privilege: topics cannot be edited.
revoke all on table public.forum_topics from public, anon, authenticated;
grant select, insert, delete on table public.forum_topics to authenticated;

-- ===========================================================================
-- public.forum_comments
-- ===========================================================================
create table if not exists public.forum_comments (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null
    references public.forum_topics (id) on delete cascade,
  author_id uuid not null
    references public.profiles (id) on delete cascade,
  body text not null
    constraint forum_comments_body_length
      check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

-- The composite index also serves lookups/cascades by topic_id alone.
create index if not exists forum_comments_topic_id_created_at_idx
  on public.forum_comments (topic_id, created_at asc);
create index if not exists forum_comments_author_id_idx
  on public.forum_comments (author_id);

alter table public.forum_comments enable row level security;

drop policy if exists forum_comments_select_authenticated on public.forum_comments;
create policy forum_comments_select_authenticated
  on public.forum_comments
  for select
  to authenticated
  using (true);

drop policy if exists forum_comments_insert_own on public.forum_comments;
create policy forum_comments_insert_own
  on public.forum_comments
  for insert
  to authenticated
  with check (author_id = (select auth.uid()));

drop policy if exists forum_comments_delete_own on public.forum_comments;
create policy forum_comments_delete_own
  on public.forum_comments
  for delete
  to authenticated
  using (author_id = (select auth.uid()));

-- No UPDATE policy and no UPDATE privilege: comments cannot be edited.
revoke all on table public.forum_comments from public, anon, authenticated;
grant select, insert, delete on table public.forum_comments to authenticated;

-- ===========================================================================
-- public.forum_reactions
-- ===========================================================================
create table if not exists public.forum_reactions (
  topic_id uuid not null
    references public.forum_topics (id) on delete cascade,
  user_id uuid not null
    references public.profiles (id) on delete cascade,
  emoji text not null
    constraint forum_reactions_emoji_allowed
      check (emoji in ('👍', '❤️', '😂', '🎉', '🔥', '👀', '😮', '😢')),
  created_at timestamptz not null default now(),
  constraint forum_reactions_pkey primary key (topic_id, user_id, emoji)
);

-- "Topics I reacted to"
create index if not exists forum_reactions_user_id_idx
  on public.forum_reactions (user_id);
-- Kept per spec for lookups by topic. Note: the primary key index
-- (topic_id, user_id, emoji) already has topic_id as its leading column, so
-- this index is redundant in practice (see SCHEMA.md).
create index if not exists forum_reactions_topic_id_idx
  on public.forum_reactions (topic_id);

alter table public.forum_reactions enable row level security;

-- Every signed-in user can read reactions so PostgREST can compute per-topic
-- counts. This does expose who reacted with what (see SCHEMA.md).
drop policy if exists forum_reactions_select_authenticated on public.forum_reactions;
create policy forum_reactions_select_authenticated
  on public.forum_reactions
  for select
  to authenticated
  using (true);

drop policy if exists forum_reactions_insert_own on public.forum_reactions;
create policy forum_reactions_insert_own
  on public.forum_reactions
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists forum_reactions_delete_own on public.forum_reactions;
create policy forum_reactions_delete_own
  on public.forum_reactions
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- No UPDATE policy and no UPDATE privilege: remove and add again to change.
revoke all on table public.forum_reactions from public, anon, authenticated;
grant select, insert, delete on table public.forum_reactions to authenticated;
