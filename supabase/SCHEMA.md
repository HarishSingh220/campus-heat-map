# Supabase schema: profiles, forum, admin and location sharing

This directory holds the database migrations for the campus-heat-map project:

| File | Creates |
|---|---|
| `migrations/20261228000001_profiles.sql` | `public.profiles`, profile RLS/grants, `touch_updated_at()`, `handle_new_user()`, `auth.users` trigger, backfill of existing users |
| `migrations/20261228000002_forum.sql` | `public.forum_topics`, `public.forum_comments`, `public.forum_reactions`, their indexes, triggers, RLS policies and grants |
| `migrations/20261228000003_privacy_hardening.sql` | Replaces `handle_new_user()` with a neutral display-name fallback (no email local-part), replaces the broad `forum_reactions` SELECT policy with own-rows-only, adds `forum_reaction_summaries(uuid[])` RPC |
| `migrations/20261228000004_oauth_profile_metadata.sql` | Replaces `handle_new_user()` again to ingest OAuth metadata: display name from `display_name` → `full_name` → `name` → `user_name` → `preferred_username` → `'New reader'`, and `avatar_url` from `avatar_url` / `picture` (https, ≤ 500 chars only) |
| `migrations/20261229000001_location_sharing.sql` | Adds consent-based P2P location requests and approved lat/lng shares |
| `migrations/20261230000001_location_tracking.sql` | Adds temporary location sessions, owner-only latest positions, heatmap preference, and expiry/integrity safeguards |
| `migrations/20261230000005_reputation.sql` | Adds `public.profiles.reputation` (`integer not null default 0`, named check `profiles_reputation_range` 0..1000000), server-managed only (not in the `authenticated` UPDATE column grant) |
| `migrations/20261230000006_admin.sql` | `public.admin_audit_log` (RLS enabled, no policies, no client grants), `admin_list_users(p_search, p_limit, p_offset)` and `admin_update_profile(p_admin_id, p_user_id, p_patch)` SECURITY DEFINER RPCs (`service_role` only) |
| `migrations/20261230000007_auth_provider_restrictions.sql` | Replaces `handle_new_user()` again to restrict new signups to Google (`@nsut.ac.in` only) and GitHub (null email allowed), while preserving the `0004` display-name/avatar metadata logic |
| `migrations/20261230000008_auth_data_layer.sql` | Defence in depth: `auth_identity_allowed()` helper + RESTRICTIVE RLS policies on `profiles`, `forum_topics`, `forum_comments`, `forum_reactions`, and an `auth.users` BEFORE INSERT/UPDATE trigger that re-checks provider and `@nsut.ac.in` on email/`raw_app_meta_data` changes |
| `migrations/20270101145041_location_global_map_aggregation.sql` | Adds separate default-off campus-map consent and an aggregate-only RPC for fresh positions in coarse 36 m blocks |

`config.toml` is managed separately by the project lead (`supabase init` / `supabase link`).

## How to apply

Apply migrations **in filename order**. `0002_forum.sql` depends on the `profiles` table and the `touch_updated_at()` function created in `0001_profiles.sql`; `0003_privacy_hardening.sql` depends on both earlier migrations (`profiles`, `forum_reactions`, `auth.uid()`); `0004_oauth_profile_metadata.sql` depends on `0001` and replaces the `handle_new_user()` body from `0003`; `20261229000001_location_sharing.sql` adds the consent-based location request tables; `20261230000001_location_tracking.sql` adds temporary location sessions and latest positions; `0005_reputation.sql` depends on `profiles`; `0006_admin.sql` depends on `profiles` and the `reputation` column added by `0005`; `0007_auth_provider_restrictions.sql` depends on `0001`, `0003` and `0004` and replaces the `handle_new_user()` body from `0004`; `0008_auth_data_layer.sql` depends on `0001`–`0007`; `20270101145041_location_global_map_aggregation.sql` depends on the location-tracking tables and adds the separate campus-map preference and aggregate RPC.

The migrations must run as a role that owns the created objects and can create a trigger on `auth.users` — the Supabase `postgres` role, which is what the dashboard SQL editor and `supabase db push` use by default. `handle_new_user()` is `SECURITY DEFINER`, so its owner must have `INSERT` on `public.profiles` (owning the table is enough).

### Option A: Supabase SQL editor

1. Open the project's SQL editor.
2. Paste the full contents of `migrations/20261228000001_profiles.sql` and run it.
3. Paste the full contents of `migrations/20261228000002_forum.sql` and run it.
4. Paste the full contents of `migrations/20261228000003_privacy_hardening.sql` and run it. (This file ends with `notify pgrst, 'reload schema';` so PostgREST picks up the new policy and RPC.)
5. Paste the full contents of `migrations/20261228000004_oauth_profile_metadata.sql` and run it. (Function-only replacement for the signup trigger; no API schema change and no `notify pgrst` needed.)
6. Paste the full contents of `migrations/20261229000001_location_sharing.sql` and run it. (This creates consent-based location request/share tables and an atomic approval RPC.)
7. Paste the full contents of `migrations/20261230000001_location_tracking.sql` and run it. (Creates temporary location sessions, latest positions and their integrity/expiry safeguards.)
8. Paste the full contents of `migrations/20261230000005_reputation.sql` and run it. (Adds `profiles.reputation` and its check constraint; ends with `notify pgrst, 'reload schema';` so PostgREST picks up the new column.)
9. Paste the full contents of `migrations/20261230000006_admin.sql` and run it. (Creates `admin_audit_log` and the two admin RPCs; ends with `notify pgrst, 'reload schema';` so PostgREST picks up the new table and functions.)
10. Paste the full contents of `migrations/20261230000007_auth_provider_restrictions.sql` and run it. (Function-only replacement for the signup trigger; no API schema change and no `notify pgrst` needed.)
11. Paste the full contents of `migrations/20261230000008_auth_data_layer.sql` and run it. (Adds `auth_identity_allowed()`, restrictive RLS policies and the `auth.users` identity trigger; ends with `notify pgrst, 'reload schema';`.)
12. Paste the full contents of `migrations/20270101145041_location_global_map_aggregation.sql` and run it. (Adds default-off campus-map consent and the aggregate-only RPC.)

Also in the hosted Supabase dashboard: disable the Email provider (Authentication → Providers → Email) and remove/ban any existing email/password or non-`@nsut.ac.in` Google accounts. Migration `0007`/`0008` only gate new signups and changes; the API and RLS reject those legacy sessions, but disabling the provider prevents them from obtaining tokens at all.

### Option B: Supabase CLI

Once `supabase init` / linking has been done by the project lead:

```bash
supabase link --project-ref <project-ref>   # prompts for the database password
supabase db push
```

- Provide the database password through the CLI prompt or a local, uncommitted environment variable (`SUPABASE_DB_PASSWORD`). **Never commit passwords, connection strings, anon keys or `service_role` keys** — `.env` / `.env.*` are gitignored.
- Do **not** run `supabase db reset` or any destructive command against the linked remote project.
- The `service_role` / secret key is server-only and must never be shipped to the browser. Flask calls PostgREST with the signed-in user's access token so that RLS applies.
- If PostgREST briefly reports a table as missing from its schema cache after applying, run `notify pgrst, 'reload schema';` in the SQL editor (or wait for the automatic reload).

### Re-running

The SQL is written to be idempotent where practical: `create table if not exists`, `create index if not exists`, `drop policy/trigger if exists` before creation, `create or replace function`, and `on conflict (id) do nothing` for the backfill. Migration `0003` is also safe to re-run (`create or replace function`, `drop policy if exists`, idempotent `revoke`/`grant`, and `notify`); `0004` is safe to re-run (`create or replace function` and idempotent `revoke`). `0005` is safe to re-run (`add column if not exists` plus a `pg_constraint` existence check before adding `profiles_reputation_range`, and `notify`). `0006` is safe to re-run (`create table if not exists`, `create index if not exists`, `create or replace function`, idempotent `revoke`/`grant` and `notify`). `0007` is safe to re-run (`create or replace function` and idempotent `revoke`). `0008` is safe to re-run (`create or replace function`, `drop policy if exists`/`create policy`, `drop trigger if exists`/`create trigger`, idempotent `revoke`/`grant`, and `notify`). It does not delete or modify existing users/profiles, so re-running it never retroactively rejects existing accounts. A caveat: `create table if not exists` does not alter an already-existing table, so if a table was partially created with a different shape, inspect and fix it manually rather than relying on a re-run.

## Relationship overview

```
auth.users (1) ──────── (0..1) public.profiles
                                    │
              ┌─────────────────────┼─────────────────────────┐
              │ author_id           │ author_id               │ user_id
              ▼                     ▼                         ▼
      public.forum_topics   public.forum_comments     public.forum_reactions
              │ 1                   ▲ 1                       ▲ 1
              └───────── topic_id ──┴────────── topic_id ─────┘
```

- `profiles.id` is the same UUID as `auth.users.id` (1:1).
- `forum_topics.author_id` → `profiles.id` (one profile writes many topics).
- `forum_comments.topic_id` → `forum_topics.id`; `forum_comments.author_id` → `profiles.id`.
- `forum_reactions.topic_id` → `forum_topics.id`; `forum_reactions.user_id` → `profiles.id`.
- Every foreign key is `ON DELETE CASCADE`:
  - deleting an `auth.users` row deletes its profile, which deletes that user's topics, comments and reactions;
  - deleting a forum topic deletes all comments and reactions on that topic;
  - deleting a profile also deletes that user's comments/reactions left on other people's topics.
- `public.admin_audit_log` is deliberately not connected by foreign keys: `admin_id` and `target_user_id` are plain UUID references, so audit rows survive deletion of the admin or target user.

## Tables

### `public.profiles`

One row per Supabase Auth user. Rows are created by the `on_auth_user_created` trigger (and backfilled for pre-existing users); users can edit only a subset of their own columns. New signups (from migration `0004` onward, covering Google and GitHub OAuth) start with a display name taken from auth metadata `display_name`, then `full_name`, then `name`, then `user_name`, then `preferred_username`, else `'New reader'` — never from the email address. Avatar URL comes from metadata `avatar_url`, else `picture`, trimmed; only `https://` URLs of at most 500 characters are stored (otherwise `NULL`). From migration `0007` onward, new signups are restricted to Google (@nsut.ac.in only) and GitHub; email/password and all other providers are rejected by the signup trigger. Existing profile rows are never overwritten by the trigger; display names/avatars created by earlier logic (including email-local-part names from `0001`) are left untouched. OAuth users, like all new signups, get `is_verified = false` and must be verified manually (or by an admin via `admin_update_profile`).

| Column | Type | Null? | Default | Notes |
|---|---|---|---|---|
| `id` | `uuid` | NO | none | Primary key; references `auth.users(id)` `ON DELETE CASCADE`. Never writable by clients. |
| `display_name` | `text` | NO | `'New reader'` | Length 1–80 characters (`char_length`). Used as the public author name. Set at signup by the trigger from the metadata fallback chain (truncated to 80 chars). |
| `avatar_url` | `text` | YES | `NULL` | When present, length ≤ 500 characters. Set at signup by the trigger from OAuth metadata only if it is an `https://` URL ≤ 500 chars; otherwise `NULL`. Existing profiles are not overwritten. |
| `bio` | `text` | YES | `NULL` | When present, length ≤ 300 characters. |
| `is_verified` | `boolean` | NO | `false` | Verification flag required to create forum topics. Writable only via SQL / `service_role` (including `admin_update_profile`), never by the user. |
| `reputation` | `integer` | NO | `0` | Server-managed reputation counter, 0–1000000 (`profiles_reputation_range`, migration `0005`). Readable by `authenticated` via table-level `SELECT`; **not** in the `UPDATE` column grant, so clients cannot change it. |
| `created_at` | `timestamptz` | NO | `now()` | Never writable by clients. |
| `updated_at` | `timestamptz` | NO | `now()` | Overwritten by the `profiles_set_updated_at` trigger on every `UPDATE`. |

**Constraints**

| Name | Type | Definition |
|---|---|---|
| `profiles_pkey` | Primary key | `(id)` |
| `profiles_id_fkey` | Foreign key | `(id) REFERENCES auth.users(id) ON DELETE CASCADE` |
| `profiles_display_name_length` | Check | `char_length(display_name) BETWEEN 1 AND 80` |
| `profiles_avatar_url_length` | Check | `avatar_url IS NULL OR char_length(avatar_url) <= 500` |
| `profiles_bio_length` | Check | `bio IS NULL OR char_length(bio) <= 300` |
| `profiles_reputation_range` | Check | `reputation >= 0 AND reputation <= 1000000` (added by migration `0005`) |

**Indexes**: primary key only.

**Triggers**: `profiles_set_updated_at` — `BEFORE UPDATE` for each row, executes `public.touch_updated_at()`.

**Table privileges**

| Role | Privileges on `public.profiles` |
|---|---|
| `PUBLIC` | none (revoked) |
| `anon` | none (revoked) |
| `authenticated` | `SELECT` (all columns); `UPDATE` only on columns `display_name`, `avatar_url`, `bio`, `updated_at` |
| `service_role` | Supabase default privileges (full access), bypasses RLS |
| `postgres` | owner; used by the trigger and migrations |

No `INSERT` or `DELETE` privilege is granted to `authenticated`; profiles are inserted by the trigger/backfill and deleted only by cascade from `auth.users`.

Migration `0005` adds `reputation` but intentionally does **not** add it to the `authenticated` `UPDATE` column grant. Because the `SELECT` grant is table-level, signed-in users can read everyone's `reputation` (e.g. via PostgREST `GET /rest/v1/profiles`), but a `PATCH` attempting to change `reputation` fails with a column permission error. Only SQL run as `postgres`, trusted `service_role` code, or the `admin_update_profile` RPC can change it.

---

### `public.forum_topics`

A forum topic is an event post created by a verified user.

| Column | Type | Null? | Default | Notes |
|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | Primary key. `gen_random_uuid()` is built into Postgres 13+ (no extension needed). |
| `author_id` | `uuid` | NO | none | References `public.profiles(id)` `ON DELETE CASCADE`. Must equal `auth.uid()` on insert. |
| `event_name` | `text` | NO | none | Event title, 1–120 characters. |
| `description` | `text` | NO | none | Event body, 1–5000 characters. |
| `host` | `text` | NO | none | Host name, 1–120 characters. |
| `society` | `text` | NO | none | Society/club name, 1–120 characters. |
| `location_name` | `text` | NO | none | Event venue label, 1–200 characters. |
| `location_lat` | `double precision` | NO | none | Event latitude, −90 to 90 inclusive. |
| `location_lng` | `double precision` | NO | none | Event longitude, −180 to 180 inclusive. |
| `location_place_id` | `text` | YES | `NULL` | Optional map provider place id; when present, ≤ 255 characters. |
| `created_at` | `timestamptz` | NO | `now()` | Feed ordering key. |
| `updated_at` | `timestamptz` | NO | `now()` | Maintained by trigger if a row is ever updated by a privileged role. |

These location columns describe a **public event venue** supplied by the post author. They are not a person's live location and are unrelated to location sharing, consent and expiry rules.

**Constraints**

| Name | Type | Definition |
|---|---|---|
| `forum_topics_pkey` | Primary key | `(id)` |
| `forum_topics_author_id_fkey` | Foreign key | `(author_id) REFERENCES public.profiles(id) ON DELETE CASCADE` |
| `forum_topics_event_name_length` | Check | `char_length(event_name) BETWEEN 1 AND 120` |
| `forum_topics_description_length` | Check | `char_length(description) BETWEEN 1 AND 5000` |
| `forum_topics_host_length` | Check | `char_length(host) BETWEEN 1 AND 120` |
| `forum_topics_society_length` | Check | `char_length(society) BETWEEN 1 AND 120` |
| `forum_topics_location_name_length` | Check | `char_length(location_name) BETWEEN 1 AND 200` |
| `forum_topics_location_lat_range` | Check | `location_lat BETWEEN -90 AND 90` |
| `forum_topics_location_lng_range` | Check | `location_lng BETWEEN -180 AND 180` |
| `forum_topics_location_place_id_length` | Check | `location_place_id IS NULL OR char_length(location_place_id) <= 255` |

The `BETWEEN` checks also reject `NaN`, `Infinity` and `-Infinity` (Postgres treats `NaN` as greater than every number, so the comparison is false).

**Indexes**

| Name | Definition | Purpose |
|---|---|---|
| `forum_topics_pkey` (implicit) | `(id)` | Primary key, FK target. |
| `forum_topics_created_at_idx` | `(created_at DESC)` | Newest-first feed listing. |
| `forum_topics_author_id_idx` | `(author_id)` | Topics by author; fast cascade delete. |

**Triggers**: `forum_topics_set_updated_at` — `BEFORE UPDATE` for each row, executes `public.touch_updated_at()`.

**Table privileges**

| Role | Privileges on `public.forum_topics` |
|---|---|
| `PUBLIC` | none |
| `anon` | none |
| `authenticated` | `SELECT`, `INSERT`, `DELETE` (no `UPDATE`) |
| `service_role` | Supabase default privileges, bypasses RLS |

---

### `public.forum_comments`

Comments on a forum topic. Any signed-in user may comment; authors may delete their own comments.

| Column | Type | Null? | Default | Notes |
|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | Primary key. |
| `topic_id` | `uuid` | NO | none | References `public.forum_topics(id)` `ON DELETE CASCADE`. |
| `author_id` | `uuid` | NO | none | References `public.profiles(id)` `ON DELETE CASCADE`. Must equal `auth.uid()` on insert. |
| `body` | `text` | NO | none | Comment text, 1–2000 characters. |
| `created_at` | `timestamptz` | NO | `now()` | Thread ordering key. |

**Constraints**

| Name | Type | Definition |
|---|---|---|
| `forum_comments_pkey` | Primary key | `(id)` |
| `forum_comments_topic_id_fkey` | Foreign key | `(topic_id) REFERENCES public.forum_topics(id) ON DELETE CASCADE` |
| `forum_comments_author_id_fkey` | Foreign key | `(author_id) REFERENCES public.profiles(id) ON DELETE CASCADE` |
| `forum_comments_body_length` | Check | `char_length(body) BETWEEN 1 AND 2000` |

**Indexes**

| Name | Definition | Purpose |
|---|---|---|
| `forum_comments_pkey` (implicit) | `(id)` | Primary key. |
| `forum_comments_topic_id_created_at_idx` | `(topic_id, created_at ASC)` | Comments of a topic in chronological order; its leading `topic_id` also serves topic lookups and cascades. |
| `forum_comments_author_id_idx` | `(author_id)` | Comments by author; fast cascade delete. |

**Triggers**: none (no `updated_at` column; comments are immutable).

**Table privileges**

| Role | Privileges on `public.forum_comments` |
|---|---|
| `PUBLIC` | none |
| `anon` | none |
| `authenticated` | `SELECT`, `INSERT`, `DELETE` (no `UPDATE`) |
| `service_role` | Supabase default privileges, bypasses RLS |

---

### `public.forum_reactions`

One emoji reaction per user, per topic, per allowed emoji.

| Column | Type | Null? | Default | Notes |
|---|---|---|---|---|
| `topic_id` | `uuid` | NO | none | Part of the composite primary key; references `public.forum_topics(id)` `ON DELETE CASCADE`. |
| `user_id` | `uuid` | NO | none | Part of the composite primary key; references `public.profiles(id)` `ON DELETE CASCADE`. Must equal `auth.uid()` on insert. |
| `emoji` | `text` | NO | none | Part of the composite primary key; must be one of the 8 allowed emoji (exact Unicode below). |
| `created_at` | `timestamptz` | NO | `now()` | Timestamp of the reaction. |

**Constraints**

| Name | Type | Definition |
|---|---|---|
| `forum_reactions_pkey` | Primary key | `(topic_id, user_id, emoji)` |
| `forum_reactions_topic_id_fkey` | Foreign key | `(topic_id) REFERENCES public.forum_topics(id) ON DELETE CASCADE` |
| `forum_reactions_user_id_fkey` | Foreign key | `(user_id) REFERENCES public.profiles(id) ON DELETE CASCADE` |
| `forum_reactions_emoji_allowed` | Check | `emoji IN ('👍', '❤️', '😂', '🎉', '🔥', '👀', '😮', '😢')` |

Because the PK includes `emoji`, one user can add several different emoji to the same topic, but cannot add the same emoji twice (duplicate insert fails with unique violation `23505`).

**Indexes**

| Name | Definition | Purpose |
|---|---|---|
| `forum_reactions_pkey` (implicit) | `(topic_id, user_id, emoji)` | Uniqueness; its leading `topic_id` already serves lookups and aggregates per topic. |
| `forum_reactions_user_id_idx` | `(user_id)` | "Topics I reacted to"; fast cascade delete. |
| `forum_reactions_topic_id_idx` | `(topic_id)` | Per-spec index for lookups by topic. Redundant with the PK's leading column (see notes). |

**Triggers**: none (no `updated_at` column; change a reaction by deleting and re-inserting).

**Table privileges**

| Role | Privileges on `public.forum_reactions` |
|---|---|
| `PUBLIC` | none |
| `anon` | none |
| `authenticated` | `SELECT`, `INSERT`, `DELETE` (no `UPDATE`) — table grant stays from `0002`, but RLS restricts `SELECT` to the caller's own rows |
| `service_role` | Supabase default privileges, bypasses RLS |

**Row visibility (migration `0003`)**: direct `SELECT` on `public.forum_reactions` returns only rows where `user_id = auth.uid()`. Per-topic reaction counts and the caller's own "did I react" flag are read through the `public.forum_reaction_summaries(uuid[])` RPC, which aggregates as definer and never returns other users' ids. The allowed emoji check (`forum_reactions_emoji_allowed`) is unchanged.

---

### `public.admin_audit_log`

Append-only audit trail for admin actions (added in migration `20261230000006_admin.sql`). The first writer is `public.admin_update_profile(...)`, which inserts one row per successful profile update with `action = 'profile.update'`.

| Column | Type | Null? | Default | Notes |
|---|---|---|---|---|
| `id` | `bigint` | NO | identity (`generated always as identity`) | Primary key; sequence `public.admin_audit_log_id_seq`. |
| `admin_id` | `uuid` | NO | none | UUID of the admin who performed the action. Intentionally **no foreign key**, so the audit row survives if that user is deleted. |
| `target_user_id` | `uuid` | YES | `NULL` | UUID of the affected user for user-targeted actions. Intentionally **no foreign key** (may become `NULL` for non-user actions). |
| `action` | `text` | NO | none | Action name, 1–64 characters (e.g. `'profile.update'`). |
| `details` | `jsonb` | NO | `'{}'::jsonb` | Action payload. For `profile.update`: `{"fields": [<sorted patched keys>], "patch": <original patch>}`. |
| `created_at` | `timestamptz` | NO | `now()` | When the action was recorded. |

**Constraints**

| Name | Type | Definition |
|---|---|---|
| `admin_audit_log_pkey` | Primary key | `(id)` |
| `admin_audit_log_action_length` | Check | `char_length(action) BETWEEN 1 AND 64` |

**Indexes**

| Name | Definition | Purpose |
|---|---|---|
| `admin_audit_log_pkey` (implicit) | `(id)` | Primary key. |
| `admin_audit_log_created_at_idx` | `(created_at DESC)` | Newest-first audit listing. |
| `admin_audit_log_target_user_id_idx` | `(target_user_id)` | Audit history for one user. |

**Triggers**: none.

**Row Level Security**: enabled in `20261230000006_admin.sql`. There are **no policies** for `anon` or `authenticated`, so RLS is a deny-all wall for those roles (and they also have no table privileges).

**Table privileges**

| Role | Privileges |
|---|---|
| `PUBLIC` | none (revoked) |
| `anon` | none (revoked, including the identity sequence) |
| `authenticated` | none (revoked, including the identity sequence) |
| `service_role` | Explicitly granted `SELECT`, `INSERT` on the table and `USAGE`, `SELECT` on `public.admin_audit_log_id_seq` (also keeps Supabase default privileges and bypasses RLS) |
| `postgres` | owner; used by migrations and the `SECURITY DEFINER` admin RPC |

Direct PostgREST access by clients (`GET`/`POST /rest/v1/admin_audit_log`) fails with a permission error; only `service_role` server code or the `admin_update_profile` RPC (which runs as the function owner) writes rows.

## Functions and triggers

### `public.touch_updated_at()` (migration 0001)

```sql
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
```

- `SECURITY INVOKER` (default), `search_path` pinned empty.
- `EXECUTE` revoked from `PUBLIC`, `anon`, `authenticated`; it is only used as a trigger function, not an RPC.
- Attached as `BEFORE UPDATE ... FOR EACH ROW` trigger on:
  - `public.profiles` → trigger `profiles_set_updated_at`
  - `public.forum_topics` → trigger `forum_topics_set_updated_at`

`now()` is the transaction start timestamp; it always overwrites any client-supplied `updated_at` on update.

### `public.handle_new_user()` (migration 0001; body replaced in migrations 0003, 0004 and 0007)

Current definition (as of `0007_auth_provider_restrictions.sql`):

```sql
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

revoke all on function public.handle_new_user() from public, anon, authenticated;
```

#### Signup provider restrictions (migration `0007`)

The provider gate runs **before** the profile insert and applies to every insert into `auth.users` (GoTrue OAuth signup, email/password signup, magic link, etc.):

1. Provider is resolved from `lower(btrim(raw_app_meta_data->>'provider'))`. If that is blank/missing and `raw_app_meta_data->'providers'` is a JSON array, the first element (`->> 0`) is used, lowercased/trimmed.
2. `google`: the email is lowercased and trimmed; it must be non-empty, contain **exactly one** `@`, have a non-empty local part, contain no whitespace, and its domain after `@` must be exactly `nsut.ac.in`. Subdomains (`x@sub.nsut.ac.in`), lookalikes (`x@nsut.ac.in.evil.com`), trailing dots and malformed addresses are rejected. Rejection raises `23514` ("Google sign-in is limited to @nsut.ac.in email addresses.").
3. `github`: always allowed, including accounts whose `email` is `NULL`. Rejection does not apply.
4. Any other provider (`email` for email/password, `phone`, `anonymous`, etc.) is rejected with `23514` ("Only Google and GitHub sign-in are supported."). Google/GitHub OAuth accounts are still created with `is_verified = false`.

Existing `auth.users` and `public.profiles` rows are **not** deleted or modified by `0007`; accounts created before it (including non-`@nsut.ac.in` Google users and email/password users) remain in the database and must be handled by the API/frontend. The profile metadata logic below is unchanged from `0004` and runs only after the provider gate passes.

#### Display-name resolution order (new signups)

Each candidate is trimmed with `btrim`; blank/whitespace-only counts as missing and moves to the next candidate. The first non-blank value is used, truncated to 80 characters.

1. `raw_user_meta_data->>'display_name'`
2. `raw_user_meta_data->>'full_name'` (present in Google and GitHub metadata)
3. `raw_user_meta_data->>'name'` (Google/GitHub display name)
4. `raw_user_meta_data->>'user_name'` (GitHub)
5. `raw_user_meta_data->>'preferred_username'`
6. `'New reader'` (neutral fallback)

The function **never** derives a display name from the email address or email local-part (that behavior existed only in migration `0001` and was removed by `0003`). Truncation to 80 characters (`left(..., 80)`) means the `profiles_display_name_length` check can never make signup fail.

#### Avatar URL ingestion (new signups)

1. Take `raw_user_meta_data->>'avatar_url'`; trim it; blank/whitespace-only counts as missing.
2. If missing/blank, take `raw_user_meta_data->>'picture'` (Google sends `picture`; GitHub sends `avatar_url`); trim it; blank counts as missing.
   - The fallback to `picture` happens only when `avatar_url` is missing/blank. If the chosen value is non-blank but fails the URL check below, it is stored as `NULL` (the other metadata key is not tried).
3. Store the value only if it starts with `'https://'` (exact lowercase prefix, checked with `left(url, 8)`) **and** `char_length(url) <= 500`. Otherwise store `NULL`.
   - `http://`, `data:`, relative paths, etc. are dropped to `NULL`.
   - The table's `profiles_avatar_url_length` check only enforces the ≤ 500 limit; the `https://` rule is enforced in this trigger function so OAuth metadata cannot insert `http`/`data` URLs. See the caveat in the design notes about direct user PATCHes.

Inserted columns are `(id, display_name, avatar_url)`. All other profile columns take their defaults: `bio = NULL`, `is_verified = false`, `reputation = 0`, timestamps `now()`.

Properties:

- `SECURITY DEFINER`, created by the migration role (normally `postgres`, which owns `public.profiles`). It bypasses RLS to insert the profile when GoTrue inserts into `auth.users`.
- `search_path = ''`; every table/function reference is schema-qualified or in `pg_catalog`.
- `on conflict (id) do nothing` makes it safe if a profile row already exists, and guarantees existing profiles are **never** overwritten (display name, avatar or anything else).
- `EXECUTE` is revoked from `PUBLIC`, `anon` and `authenticated`, so it is not callable through PostgREST `/rpc`.
- `raw_user_meta_data` is user-controlled. It is only used to pick non-privileged display metadata, never for authorization. Authorization uses `public.profiles.is_verified`.
- `raw_app_meta_data` is server-managed by Supabase Auth and is only used by `0007` for the signup provider/domain gate (not for verification). The gate reads `provider` first, falling back to the first element of `providers` when `provider` is blank/missing; missing/unknown providers are rejected.
- Replacing the function body keeps the same name/signature, so the `on_auth_user_created` trigger created in `0001` keeps calling the new logic without being recreated.
- `0004` and `0007` do not emit `notify pgrst, 'reload schema';` because no table/column/policy/RPC schema changed; only the trigger function body changed.

**Trigger on `auth.users`** (created in migration 0001, unchanged)

```sql
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
```

**Backfill (ran once during migration 0001; not re-run in 0003, 0004 or 0007)**

Migration `0001` inserted a `public.profiles` row for every `auth.users` row that already existed, using the original display-name logic: metadata `display_name`, then the **email local-part**, then `'New reader'`, truncated to 80 characters, with `on conflict (id) do nothing`. Existing profile rows were never overwritten.

Migrations `0003`, `0004` and `0007` do **not** modify existing `public.profiles` rows (no destructive update): any names derived from email local-parts by the `0001` backfill (or by signups between `0001` and `0003`) remain as they are, existing avatars are not refreshed from OAuth metadata, and existing `auth.users` accounts are neither deleted nor re-validated against the `0007` provider/domain gate. Only new signups after the relevant migration use the newer logic; signups after `0004` (and still after `0007`, once the provider gate passes) use the five-key display-name chain and `avatar_url`/`picture` ingestion rules above.

### `on_auth_user_created` summary

- Table: `auth.users`
- Timing: `AFTER INSERT`, `FOR EACH ROW`
- Function: `public.handle_new_user()` (body from migration `0007`)

### `public.admin_list_users(p_search text, p_limit integer, p_offset integer)` (migration 0006)

```sql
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
```

Purpose: server-side admin user listing with email, without granting any client role access to `auth.users` or bypassing profile RLS for clients.

- `SECURITY DEFINER` (owned by the migration role, normally `postgres`), `STABLE`, `search_path = ''`; `public.profiles`, `auth.users` and `auth` references are schema-qualified.
- Left-joins `public.profiles` to `auth.users` for `email::text` (profile rows always exist; the join is left as a safety net). Never returns `encrypted_password` or other auth secrets.
- `p_search` is trimmed; if null/blank, all profiles are returned. Otherwise it is matched case-insensitively (`ILIKE`) against `display_name` or email. Note: `%` and `_` in `p_search` act as normal `ILIKE` wildcards (admin-only input).
- `p_limit` defaults to 20 and is clamped to 1..50 (null becomes 20); `p_offset` defaults to 0 and is clamped to ≥ 0. `total_count` is `count(*) over ()`, the filtered row count before `LIMIT`/`OFFSET`.
- Ordered by `created_at DESC, id` (newest first, deterministic tie-break).
- `EXECUTE` revoked from `PUBLIC`, `anon`, `authenticated`; granted only to `service_role`. PostgREST exposes it as an RPC callable with the server-only `service_role` key, never from a browser token.

### `public.admin_update_profile(p_admin_id uuid, p_user_id uuid, p_patch jsonb)` (migration 0006)

```sql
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
-- (full body in 20261230000006_admin.sql)
$$;

revoke all on function public.admin_update_profile(uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.admin_update_profile(uuid, uuid, jsonb)
  to service_role;
```

(Abbreviated above; the applied definition is the full body in `migrations/20261230000006_admin.sql`.)

Purpose: validated, audited admin edit of a single profile, including `is_verified` and `reputation` which `authenticated` cannot change.

- `SECURITY DEFINER`, `search_path = ''`, schema-qualified (`public.profiles`, `public.admin_audit_log`, `auth.users`). `EXECUTE` revoked from `PUBLIC`, `anon`, `authenticated`; granted only to `service_role`.
- `p_patch` must be a non-empty JSON **object**; `NULL`, non-objects, `{}` and any key outside `display_name`, `avatar_url`, `bio`, `is_verified`, `reputation` raise SQLSTATE `22023` (`invalid_parameter_value`).
- Field validation inside the function (all bad values raise `22023`):
  - `display_name`: JSON string, trimmed, length 1..80.
  - `avatar_url`: JSON string or `null`; trimmed; blank string becomes `NULL`; otherwise must start with `https://`, be ≤ 500 characters and contain no whitespace.
  - `bio`: JSON string or `null`; trimmed; ≤ 300 characters; blank string becomes `NULL`.
  - `is_verified`: JSON boolean only (not a string/number/null).
  - `reputation`: JSON number whose text form matches `^[0-9]{1,7}$` and is an integer 0..1000000 (so negative numbers, decimals and strings are rejected).
- Locks the target row with `SELECT ... FOR UPDATE`; if the profile does not exist it raises SQLSTATE `P0002` with message `'Profile not found.'`.
- Updates only the supplied keys (a `CASE` per key preserves omitted columns); explicit `null` clears `avatar_url`/`bio`. The existing `profiles_set_updated_at` trigger updates `updated_at`.
- Inserts one `public.admin_audit_log` row in the same transaction: `admin_id = p_admin_id`, `target_user_id = p_user_id`, `action = 'profile.update'`, `details = {"fields": [sorted patched keys], "patch": <p_patch>}`. `p_admin_id` is trusted from the `service_role` caller; there is no `auth.uid()` check because the function is not callable by client roles.
- Returns the updated profile row (`id`, `email`, `display_name`, `avatar_url`, `bio`, `is_verified`, `reputation`, `created_at`, `updated_at`), joining `auth.users` with a left join for `email::text`.

### `public.forum_reaction_summaries(p_topic_ids uuid[])` (migration 0003)

```sql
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
```

Purpose: let the API show per-topic reaction counts and whether the caller has reacted, without exposing which user reacted with what.

- `SECURITY DEFINER` (owned by the migration role, normally `postgres`) so it can aggregate over all rows of `public.forum_reactions` even though the caller's direct `SELECT` is limited to their own rows. It returns only `(topic_id, emoji, reaction_count, reacted_by_me)` — never `user_id` or other users' identities.
- `reacted_by_me` is `bool_or(r.user_id = auth.uid())` within each `(topic_id, emoji)` group, i.e. true only if the calling user has that reaction.
- `p_topic_ids` of `NULL` returns no rows naturally (`= ANY (NULL)` evaluates to NULL, so no row passes the `WHERE` clause). Empty array also returns no rows.
- `revoke all ... from public, anon`; explicit `grant execute ... to authenticated`. It lives in the exposed `public` schema, so PostgREST exposes it as an RPC for `authenticated` (e.g. `POST /rest/v1/rpc/forum_reaction_summaries` with `{"p_topic_ids": ["<uuid>", ...]}`).
- `search_path = ''` and schema-qualified references (`public.forum_reactions`, `auth.uid()`).
- Operations note: `0003` ends with `notify pgrst, 'reload schema';` so PostgREST refreshes its schema cache after the policy/function changes.

## Row Level Security

RLS is enabled in the same migration that creates each table:

- `public.profiles` — enabled in `20261228000001_profiles.sql`
- `public.forum_topics`, `public.forum_comments`, `public.forum_reactions` — enabled in `20261228000002_forum.sql`
- `forum_reactions` SELECT policy replaced in `20261228000003_privacy_hardening.sql` (`forum_reactions_select_authenticated` dropped, `forum_reactions_select_own` created)
- `public.admin_audit_log` — enabled in `20261230000006_admin.sql`; **no policies** (deny-all for `anon` and `authenticated`), and no table/sequence grants to those roles

All client-facing policies are `TO authenticated` and use `(select auth.uid())` so the function is evaluated once per statement instead of once per row. There are **no policies for `anon`**, and table privileges are revoked from `anon` as well, so anon requests fail with a table permission error before RLS is even evaluated. `admin_audit_log` has RLS enabled with zero policies and no client grants, so it is completely inaccessible to `anon` and `authenticated`; only `service_role` and the `SECURITY DEFINER` admin RPC touch it. Migrations `0005`–`0007` add no new client RLS policies (profiles policies are unchanged; `reputation` is protected by the column-level UPDATE grant rather than a new policy). The aggregate RPC `public.forum_reaction_summaries(uuid[])` is the only sanctioned way to read other users' reactions in aggregate; it is executable by `authenticated` only and returns no user ids. The admin RPCs `admin_list_users` and `admin_update_profile` are executable by `service_role` only.

### Policy list

| Table | Policy | Command | Role | `USING` / `WITH CHECK` |
|---|---|---|---|---|
| `profiles` | `profiles_select_authenticated` | `SELECT` | `authenticated` | `USING (true)` |
| `profiles` | `profiles_update_own` | `UPDATE` | `authenticated` | `USING (id = (select auth.uid()))` / `WITH CHECK (id = (select auth.uid()))` |
| `forum_topics` | `forum_topics_select_authenticated` | `SELECT` | `authenticated` | `USING (true)` |
| `forum_topics` | `forum_topics_insert_verified_author` | `INSERT` | `authenticated` | `WITH CHECK (author_id = (select auth.uid()) AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (select auth.uid()) AND p.is_verified))` |
| `forum_topics` | `forum_topics_delete_own` | `DELETE` | `authenticated` | `USING (author_id = (select auth.uid()))` |
| `forum_comments` | `forum_comments_select_authenticated` | `SELECT` | `authenticated` | `USING (true)` |
| `forum_comments` | `forum_comments_insert_own` | `INSERT` | `authenticated` | `WITH CHECK (author_id = (select auth.uid()))` |
| `forum_comments` | `forum_comments_delete_own` | `DELETE` | `authenticated` | `USING (author_id = (select auth.uid()))` |
| `forum_reactions` | `forum_reactions_select_own` (migration `0003`) | `SELECT` | `authenticated` | `USING (user_id = (select auth.uid()))` |
| `forum_reactions` | `forum_reactions_insert_own` | `INSERT` | `authenticated` | `WITH CHECK (user_id = (select auth.uid()))` |
| `forum_reactions` | `forum_reactions_delete_own` | `DELETE` | `authenticated` | `USING (user_id = (select auth.uid()))` |

Notes on how the policies behave:

- **UPDATE requires a SELECT policy too.** Postgres needs to see the row before updating it. `profiles` has a permissive `SELECT` policy (`true`), so the `profiles_update_own` update works for the owner and silently matches 0 rows for another user.
- **Column privileges add a second wall on `profiles`.** Even for their own row, an authenticated user cannot change `id`, `created_at`, `is_verified` or `reputation`: those columns are not in the `UPDATE` column grant, so Postgres rejects the statement with a permission error even if the value is unchanged. `updated_at` is in the grant, but the trigger overwrites it. `reputation` is still readable because the `SELECT` grant is table-level.
- **The `EXISTS` check on `forum_topics` insert reads `public.profiles`.** That is allowed because every authenticated user can `SELECT` every profile. If the profile select policy were ever tightened to owner-only, this insert policy would need a `SECURITY DEFINER` helper instead.
- **`forum_reactions` SELECT is own-rows-only.** Migration `0003` dropped the old `forum_reactions_select_authenticated` (`USING (true)`) policy. With `forum_reactions_select_own`, a direct PostgREST `SELECT` on `forum_reactions` returns only rows where `user_id = auth.uid()`; other users' reaction rows are invisible (and asking for them by filter returns no rows). Insert and delete policies are unchanged. Reaction counts for display must come from the `forum_reaction_summaries` RPC.
- **`admin_audit_log` has RLS enabled with no policies.** For `anon`/`authenticated` there is also no table grant, so requests fail at the privilege check; even if a grant were accidentally added later, RLS would deny every row (no permissive policy exists). `service_role` bypasses RLS and has only `SELECT`/`INSERT` via the explicit grants above.
- **PostgREST / Data API:** all five tables live in the exposed `public` schema. Explicit grants make profiles/forum tables reachable via the Data API; RLS decides which rows are visible/writable once the table privilege check passes. Without a grant, PostgREST returns a permission error; with a grant but failing RLS, the request returns an RLS error or zero affected rows depending on the operation. `admin_audit_log` has no grants for `anon`/`authenticated` at all.

### Access matrix by role and actor

Actor definitions:

- **anon** — request with only the publishable/anon key, no user JWT (Postgres role `anon`).
- **authenticated** — request with a valid user JWT (Postgres role `authenticated`).
- **owner / author** — that authenticated user matches `auth.uid()` for `profiles.id`, `author_id` or `user_id`.
- **other user** — any other authenticated user.
- **verified** — the user's `profiles.is_verified = true`.
- **service_role** — server-only secret key, bypasses RLS; never exposed to the browser.

#### `public.profiles`

| Operation | anon | authenticated (other user) | authenticated (owner) | service_role |
|---|---|---|---|---|
| `SELECT` | ❌ no privilege | ✅ all rows | ✅ all rows (including own) | ✅ |
| `INSERT` | ❌ | ❌ no grant / no policy | ❌ (created by trigger/backfill) | ✅ |
| `UPDATE` | ❌ | ❌ no row matches `id = auth.uid()` | ✅ own row only; columns `display_name`, `avatar_url`, `bio`, `updated_at` only (`reputation` and `is_verified` rejected) | ✅ |
| `DELETE` | ❌ | ❌ no grant / no policy | ❌ (deleted only by `auth.users` cascade) | ✅ |

#### `public.forum_topics`

| Operation | anon | authenticated (unverified) | authenticated (verified, author = self) | authenticated (verified, author = someone else) | authenticated (non-author delete) | service_role |
|---|---|---|---|---|---|---|
| `SELECT` | ❌ | ✅ all rows | ✅ all rows | ✅ all rows | ✅ all rows | ✅ |
| `INSERT` | ❌ | ❌ RLS rejects | ✅ if all checks pass | ❌ RLS rejects | — | ✅ |
| `UPDATE` | ❌ | ❌ no grant / no policy | ❌ no grant / no policy | ❌ | ❌ | ✅ |
| `DELETE` | ❌ | ✅ own topics (verification not re-checked) | ✅ own topics | — | ❌ own-row predicate fails | ✅ |

#### `public.forum_comments`

| Operation | anon | authenticated (other user) | authenticated (author = self) | service_role |
|---|---|---|---|---|
| `SELECT` | ❌ | ✅ all rows | ✅ all rows | ✅ |
| `INSERT` | ❌ | ❌ RLS rejects if `author_id` is not self | ✅ with `author_id = auth.uid()` (verification not required) | ✅ |
| `UPDATE` | ❌ | ❌ no grant / no policy | ❌ no grant / no policy | ✅ |
| `DELETE` | ❌ | ❌ own-row predicate fails | ✅ own comments | ✅ |

#### `public.forum_reactions`

| Operation | anon | authenticated (other user) | authenticated (owner = self) | service_role |
|---|---|---|---|---|
| `SELECT` (direct table) | ❌ no privilege | ❌ other users' rows invisible; sees only own rows | ✅ own rows only (never other users' rows) | ✅ all rows |
| `INSERT` | ❌ | ❌ RLS rejects if `user_id` is not self | ✅ with `user_id = auth.uid()`, allowed emoji, existing topic, and unique `(topic_id, user_id, emoji)` | ✅ |
| `UPDATE` | ❌ | ❌ no grant / no policy | ❌ no grant / no policy | ✅ |
| `DELETE` | ❌ | ❌ own-row predicate fails | ✅ own reactions | ✅ |

#### `public.forum_reaction_summaries(p_topic_ids uuid[])` RPC (migration `0003`)

| Caller | Result |
|---|---|
| `anon` | ❌ permission denied — `EXECUTE` revoked from `PUBLIC` and `anon` (no table access either) |
| `authenticated` (any signed-in user) | ✅ rows of `(topic_id, emoji, reaction_count, reacted_by_me)` for the requested topic ids; `reacted_by_me` is true only for the caller's own reactions; no `user_id` or other identity is returned |
| `authenticated` with `NULL` or empty `p_topic_ids` | ✅ function returns zero rows (no error) |

The RPC reads all reactions internally as `SECURITY DEFINER` (bypassing the caller's own-rows-only RLS) but only returns aggregates plus the caller's own boolean. It does not replace `SELECT` for the caller's own rows, which still works directly on the table (needed, for example, to delete one's own reaction).

#### `public.admin_audit_log` (migration `0006`)

| Operation | anon | authenticated (any user, including owner/admin) | service_role |
|---|---|---|---|
| `SELECT` | ❌ no privilege; RLS deny-all | ❌ no privilege; RLS deny-all | ✅ all rows |
| `INSERT` | ❌ no privilege; RLS deny-all | ❌ no privilege; RLS deny-all | ✅ |
| `UPDATE` | ❌ no privilege; RLS deny-all | ❌ no privilege; RLS deny-all | ✅ (no explicit grant needed; service_role keeps defaults) |
| `DELETE` | ❌ no privilege; RLS deny-all | ❌ no privilege; RLS deny-all | ✅ (no explicit grant needed; service_role keeps defaults) |

#### Admin RPCs (migration `0006`)

| Function | anon | authenticated (any user) | service_role |
|---|---|---|---|
| `public.admin_list_users(text, integer, integer)` | ❌ permission denied (`EXECUTE` revoked) | ❌ permission denied (`EXECUTE` revoked) | ✅ paginated profiles + auth emails + `total_count` |
| `public.admin_update_profile(uuid, uuid, jsonb)` | ❌ permission denied (`EXECUTE` revoked) | ❌ permission denied (`EXECUTE` revoked) | ✅ validated update, audit row inserted, returns updated profile + email |

Both functions are `SECURITY DEFINER`, owned by the migration role (normally `postgres`), with `search_path = ''`. Neither is callable with an end-user JWT or the anon key; only server-side code holding the `service_role` key can invoke them.

### `service_role` and cascades

- `service_role` is not revoked from; it keeps Supabase's default table privileges and bypasses RLS. It is only for trusted server code (never sent to the browser).
- FK `ON DELETE CASCADE` actions are performed by the system as the table owner and are not blocked by the child tables' RLS delete policies. So:
  - topic author deletes their topic → all comments and reactions on it are removed, even other users' rows;
  - user's auth account is deleted → profile is deleted → that user's topics, comments and reactions are removed.

## Where `is_verified` is set

`profiles.is_verified` defaults to `false` and is **never** set to `true` by any user-facing path:

- Not present in the `UPDATE` column grant for `authenticated`, so PostgREST PATCH attempts to change it fail with a permission error.
- The `profiles_update_own` policy only limits rows; the column grant is what blocks the column.
- `handle_new_user()` does not set it; the backfill does not set it. Google and GitHub OAuth users are created with `is_verified = false` exactly like email/password users; having a Google/GitHub account or a verified email in OAuth metadata is **not** treated as verification.
- Neither `raw_user_meta_data` nor `raw_app_meta_data` is consulted for verification.
- OAuth users must still be verified manually with the SQL/service-role path below before they can create forum topics.

Only SQL run as `postgres` (dashboard SQL editor / migration), trusted server code using the `service_role` key (including the `public.admin_update_profile` RPC with `p_patch = '{"is_verified": true}'::jsonb`, which also writes an audit row), can set it:

```sql
-- Run in the Supabase SQL editor as postgres, or from trusted server-side code
-- using service_role. Never expose this path to the browser.
update public.profiles
set is_verified = true
where id = '<user-uuid>';
```

Setting `is_verified` also fires `profiles_set_updated_at`, so `updated_at` changes. To revoke verification, set it back to `false`; the user keeps ownership of any topics they already created and can still delete them.

## Allowed reaction emoji (exact Unicode)

The check constraint requires exact text equality. There is no trimming or emoji normalization, and the variation selector matters.

| Emoji | Unicode code points | Name |
|---|---|---|
| 👍 | `U+1F44D` | THUMBS UP SIGN |
| ❤️ | `U+2764 U+FE0F` | HEAVY BLACK HEART + VARIATION SELECTOR-16 |
| 😂 | `U+1F602` | FACE WITH TEARS OF JOY |
| 🎉 | `U+1F389` | PARTY POPPER |
| 🔥 | `U+1F525` | FIRE |
| 👀 | `U+1F440` | EYES |
| 😮 | `U+1F62E` | FACE WITH OPEN MOUTH |
| 😢 | `U+1F622` | CRYING FACE |

`❤️` must include `U+FE0F`; the bare heart `❤` (`U+2764` alone) is **rejected** by the constraint. Clients should send the exact strings above (or copy them from this table / the SQL check).

## Design notes, decisions and things to verify

1. **`forum_reactions_topic_id_idx` is redundant.** The primary key index `(topic_id, user_id, emoji)` already has `topic_id` as its leading column and serves `WHERE topic_id = ...` and per-topic counts. The extra index was kept because the schema spec asked for an index on `topic_id`; it only adds a little write overhead and can be dropped in a later migration if desired.
2. **Reaction identity privacy (migration `0003`).** The original `0002` policy `forum_reactions_select_authenticated` (`USING (true)`) let every signed-in user read every reaction row, including `user_id`. Migration `0003` drops it and replaces it with `forum_reactions_select_own` (`USING (user_id = (select auth.uid()))`), so a direct PostgREST `SELECT` on `forum_reactions` now returns only the caller's own rows. Table grants stay `SELECT, INSERT, DELETE` for `authenticated`; RLS filters the rows. Counts for UI display (and the caller's own "did I react" flag) go through the `public.forum_reaction_summaries(uuid[])` RPC, which runs as `SECURITY DEFINER` and returns only `(topic_id, emoji, reaction_count, reacted_by_me)` — never `user_id` or other users' identities. Remaining caveat: any authenticated user can ask for counts on any topic ids (topics themselves are readable by every authenticated user), and the counts reveal how many users used each emoji, but not who.
3. **No edit support.** `forum_topics`, `forum_comments` and `forum_reactions` have no `UPDATE` grant or policy. Editing posts/comments, or changing a reaction's emoji in place, requires a new migration. To change a reaction now, delete it and insert again. The `updated_at` trigger on `forum_topics` exists for future privileged updates.
4. **Verification gates topics only.** Creating a topic needs `profiles.is_verified = true`; commenting and reacting do not. Every auth user gets a profile automatically via the trigger/backfill.
5. **`updated_at` in the profile update grant.** The spec lists `updated_at` among the granted update columns. It is harmless because `profiles_set_updated_at` overwrites it with `now()` on every update, so a client cannot forge a timestamp, but strictly speaking the column grant is not required.
6. **Signup display-name handling (migrations `0003` and `0004`).** The trigger trims whitespace, treats blank metadata as missing, and uses the first present key in this order: `display_name` → `full_name` → `name` → `user_name` → `preferred_username` → `'New reader'`. The result is truncated to 80 characters so a long name cannot fail the length check. It **never** uses the email address or email local-part. Google metadata (`name`, `full_name`) and GitHub metadata (`name`, `full_name`, `user_name`) are covered by this chain. If metadata has a non-string key, `->>` converts it to text; weird values still end up as a non-empty string no longer than 80 chars.
7. **OAuth avatar ingestion (migration `0004`).** The trigger reads `raw_user_meta_data->>'avatar_url'` (GitHub) and falls back to `picture` (Google) only when `avatar_url` is missing/blank, trims the chosen value, and stores it only when it starts with `https://` and is ≤ 500 characters; otherwise `avatar_url` is inserted as `NULL`. `http://`, `data:` and over-long URLs from OAuth metadata are dropped. The trigger uses `on conflict (id) do nothing`, so existing profiles are never overwritten with OAuth metadata (new signup only).
8. **Existing display names and avatars were not rewritten.** Migration `0001` backfilled pre-existing `auth.users` and its trigger used the email local-part as the second fallback; therefore some profiles created before `0003` (backfilled users and signups between `0001` and `0003`) may have an email local-part as their `display_name`. Migrations `0003` and `0004` intentionally do not update existing `public.profiles` values (display names or avatars). If the product wants those cleaned up, do it as a separate reviewed data migration; automatic rewriting would change user-visible data. Separately, the `0001` backfill already ran with `on conflict (id) do nothing`, and new signups after `0004` use the five-key display-name chain and the `avatar_url`/`picture` rules above.
9. **The `https://` avatar rule is enforced only in the trigger (not by a table constraint).** `profiles_avatar_url_length` still only checks `<= 500`. An OAuth signup cannot insert an `http`/`data` URL through `handle_new_user()`, but `authenticated` users can still `PATCH` their own `avatar_url` through PostgREST with any text up to 500 characters (including non-https strings). If https-only must hold for all writes, add a database CHECK constraint (e.g. `avatar_url IS NULL OR (avatar_url LIKE 'https://%' AND char_length(avatar_url) <= 500)`) in a future migration and update validation clientside.
10. **OAuth users are unverified by default.** Both Google and GitHub signups get `profiles.is_verified = false` from `handle_new_user()`; no OAuth claim or `email_verified` metadata is read for verification. A moderator/admin must verify them manually via SQL or `service_role` (see "Where `is_verified` is set").
11. **Apply as `postgres`.** The `SECURITY DEFINER` function runs with the privileges of the role that created it. If the migration is applied by a role that does not own `public.profiles` and lacks `INSERT` on it, signups will start failing at the trigger. Also, creating the trigger on `auth.users` needs sufficient privilege on the `auth` schema; the SQL editor as `postgres` and `supabase db push` are the intended paths.
12. **Not added to Realtime.** No table is added to the `supabase_realtime` publication. The forum is read through PostgREST/Flask; add Realtime explicitly in a new migration if live updates are needed.
13. **No relation to live location.** These tables hold public event venue coordinates only. Friend live-location tables, consent and expiry rules are separate and are not part of these migrations.
14. **Reputation is server-managed (migration `0005`).** `profiles.reputation` is `integer not null default 0`, constrained by `profiles_reputation_range` to 0..1000000, and intentionally omitted from the `authenticated` `UPDATE` column grant. Clients can `SELECT` it (table-level grant), but direct PATCHes to `reputation` fail with a column permission error. Updates go through SQL as `postgres`, `service_role`, or `admin_update_profile` (which validates 0..1000000). Adding the column with a constant default backfills existing rows to 0; re-running `0005` skips both the column and constraint if present.
15. **Admin audit log design (migration `0006`).** `public.admin_audit_log` has RLS enabled and zero policies, no grants to `public`/`anon`/`authenticated` (table or sequence), and explicit `SELECT, INSERT` plus `USAGE, SELECT` sequence grants to `service_role`. It has no foreign keys on purpose: `admin_id` and `target_user_id` are plain UUID snapshots so audit history survives deletion of either user (no cascade). `admin_update_profile` writes the audit row in the same transaction as the profile update, so a failed update leaves no audit row and a successful one always audits. `p_admin_id` is supplied by the trusted `service_role` caller; the function does not verify it against an auth context.
16. **Admin RPCs and validation (migration `0006`).** Both are `SECURITY DEFINER`, `search_path = ''`, schema-qualified, and `EXECUTE` is granted only to `service_role` (`PUBLIC`/`anon`/`authenticated` revoked), so they are never reachable with a user JWT or anon key. `admin_list_users` left-joins auth emails, clamps `p_limit` to 1..50 (default 20), `p_offset` to ≥ 0, trims `p_search` (blank = no filter) and matches `display_name` or email with `ILIKE`; `%`/`_` in the search string act as SQL wildcards (admin-only input). `admin_update_profile` rejects null/non-object/empty patches and unknown keys with SQLSTATE `22023`, validates and normalizes each field (trimming strings; blank avatar/bio -> `NULL`; `avatar_url` must start with `https://`, be ≤ 500 chars and contain no whitespace; `is_verified` must be a JSON boolean; `reputation` must be a JSON number matching `^[0-9]{1,7}$` and integer 0..1000000), locks the row with `FOR UPDATE`, raises `P0002` `'Profile not found.'` if missing, updates only the supplied keys with a `CASE` per key, and audits `{"fields": [sorted patched keys], "patch": <original p_patch>}` under `action = 'profile.update'`. Because `profiles_set_updated_at` fires, any successful update bumps `updated_at`. `details.patch` stores the submitted patch as-is, so it can contain original whitespace/blank strings before normalization.
17. **Signup provider restrictions (migration `0007`).** New `auth.users` inserts only succeed for provider `google` with an email whose domain is exactly `nsut.ac.in` (after trim/lowercase: exactly one `@`, non-empty local part, no whitespace, no subdomains or lookalike domains) or provider `github` (null email allowed). Provider resolves from `lower(btrim(raw_app_meta_data->>'provider'))`, falling back to the first element of `raw_app_meta_data->'providers'` when blank/missing. Email/password, phone, anonymous and any other provider fail with SQLSTATE `23514`. Caveats: (a) this migration does **not** delete or disable existing `auth.users` accounts, including non-`@nsut.ac.in` Google accounts or email/password accounts created earlier — the API/frontend must reject or handle those accounts separately; (b) the gate fires on every `auth.users` insert, so test/admin users created through GoTrue's admin API with `service_role` must also carry an accepted provider and (for Google) an `@nsut.ac.in` email; (c) existing profiles/display names/avatars are untouched, and the `0004` metadata logic runs unchanged after the gate; (d) no `notify pgrst` is emitted because only the trigger function body changed.
18. **Suggested verification checklist** (against the linked project, using the Data API with anon key / user JWTs):
    - anon `GET /rest/v1/profiles` → permission error (no table privilege).
    - signed-in user `GET /rest/v1/profiles` → all profiles; `PATCH` own `display_name` → succeeds and bumps `updated_at`; `PATCH` own `is_verified: true` → permission error; `PATCH` another user's row → no row changed.
    - unverified user `POST /rest/v1/forum_topics` → RLS violation; after setting `is_verified = true` via SQL → insert with own `author_id` succeeds, insert with another `author_id` fails.
    - `DELETE /rest/v1/forum_topics?id=eq.<id>` as another user → no row deleted; as author → deletes topic and cascades its comments/reactions.
    - `POST /rest/v1/forum_comments` with own `author_id` succeeds for any signed-in user; with another `author_id` fails; delete only own comments.
    - `POST /rest/v1/forum_reactions` with each of the 8 emoji succeeds (and duplicate fails with `23505`); unsupported emoji or `❤` without `U+FE0F` fails check (`23514`); inserting/deleting a row with another `user_id` fails.
    - `GET /rest/v1/forum_reactions` as user A returns only user A's own reaction rows (user B's rows are not visible); `GET` with `user_id=eq.<B>` returns `[]` (not an error).
    - `POST /rest/v1/rpc/forum_reaction_summaries` with `{"p_topic_ids":["<topic-uuid>"]}` as an authenticated user returns `(topic_id, emoji, reaction_count, reacted_by_me)` rows and no `user_id`; the same call with only the anon key is denied; `{"p_topic_ids":null}` returns `[]`.
    - New signup display name (after `0004`, and after `0007` once the provider gate passes): uses metadata in order `display_name` → `full_name` → `name` → `user_name` → `preferred_username` (each trimmed, blank skipped, max 80 chars), otherwise `'New reader'`. A signup with no display metadata must **not** get the email local-part as display name (from `0007`, email/password signups are rejected earlier by the provider gate anyway). Existing profile display names are unchanged after applying `0003`/`0004`/`0007`.
    - New OAuth signup avatar (after `0004`): `avatar_url` metadata is used first, else `picture`; value is trimmed and stored only if it starts with `https://` and is ≤ 500 chars, otherwise `avatar_url` is `NULL` (e.g. `http://` and `data:` values become `NULL`; > 500 chars becomes `NULL`). An existing profile row is not overwritten (`on conflict (id) do nothing`). Google (`name`, `full_name`, `picture`) and GitHub (`name`, `full_name`, `user_name`, `avatar_url`) payload shapes should be tested end-to-end.
    - OAuth users start with `is_verified = false` and cannot insert `forum_topics` until verified manually via SQL; an OAuth `email_verified: true` claim must not change that.
    - After applying `0003`, confirm `forum_reactions_emoji_allowed` is unchanged (the 8 exact emoji from the table above still accepted, others rejected).
    - After `0005`: signed-in `GET /rest/v1/profiles` includes `reputation` (existing rows `0`); `PATCH` own row with `{"reputation": 10}` → permission error; `PATCH` own `display_name` still succeeds. SQL `update public.profiles set reputation = ...` works for `service_role`; `profiles_reputation_range` rejects `-1` and `1000001`.
    - After `0006`: `GET`/`POST /rest/v1/admin_audit_log` with anon key or any user JWT → permission error; `service_role` can select/insert; `pg_policies` shows no policy on `admin_audit_log` and `relrowsecurity = true`.
    - After `0006`: `POST /rest/v1/rpc/admin_list_users` with anon key or user JWT → permission denied; with `service_role` → filtered/paginated rows + `total_count`; check blank/whitespace `p_search` returns all, `p_limit` clamps (0/negative → 1, >50 → 50, null → 20), `p_offset < 0` behaves as 0, search matches `display_name` and email case-insensitively.
    - After `0006`: `POST /rest/v1/rpc/admin_update_profile` with anon key or user JWT → permission denied; with `service_role` update one field → only that column (plus `updated_at`) changes and one `admin_audit_log` row exists with `details->'fields'` sorted and `details->'patch'` equal to the submitted patch. Invalid patches (`null`, array, `{}`, unknown key, `display_name` blank/>80, `avatar_url` `http://`/space/>500, `bio` >300, non-boolean `is_verified`, string/negative/decimal/>1000000 `reputation`) → `22023` and no audit row; missing profile → `P0002` `Profile not found.`; explicit `{"avatar_url": null}` and `{"bio": null}` clear those columns; omitted fields stay unchanged.
    - After `0007`: Google signup with `user@nsut.ac.in` succeeds (and still gets 0004 display-name/avatar logic); Google with `user@sub.nsut.ac.in`, `user@nsut.ac.in.evil.com`, `@nsut.ac.in`, `user@@nsut.ac.in`, internal whitespace, or blank/null email fails with `23514`. GitHub signup with null email succeeds; email/password, anonymous/missing provider, and unknown providers fail with `23514`. Existing auth users/profiles are still present after applying `0007`.
