---
name: live-location
description: Schema, RLS and Realtime design for friend location sharing. Use for database or live-update work.
---

# Friend location sharing

## Tables
- `profiles(id references auth.users, display_name, avatar_url)`
- `friendships(requester_id, addressee_id, status pending|accepted|blocked)`: one row per pair; only the addressee can accept.
- `sharing_settings(user_id, ghost boolean default true, share_until timestamptz, contribute_heatmap boolean default false)`
- `live_locations(user_id primary key, lat, lng, accuracy_m, updated_at)`: latest position only, no history.

## One visibility rule
Define `can_view_location(viewer, target)` once and use it everywhere. True when the viewer is the target, or all of: friendship accepted, neither blocked, target not in ghost mode, `share_until` in the future. RLS on `live_locations` also requires `updated_at > now() - interval '10 minutes'` for other people.

Put security definer helpers in a schema that the Data API does not expose.

## Writes
The browser calls Flask; Flask upserts with the user's own token so RLS applies. No client writes another user's row.

## Live updates
Use Realtime Broadcast on private channels, one inbox per viewer: `inbox:<viewer_id>`. A trigger on `live_locations` calls `realtime.send()` once for each friend who passes `can_view_location` at that moment. RLS on `realtime.messages` lets a user read only their own inbox.

Do not use one channel per sharer: channel permission is checked when joining, so someone removed could keep listening until they reconnect.

When ghost mode turns on, sharing expires or a friendship ends, delete or hide the position and broadcast a `hidden` event so flags disappear at once.

## Client
- `navigator.geolocation.watchPosition`, only after the user taps to share.
- Send at most every 10 seconds, and only after moving about 10m; send a heartbeat every 2 minutes.
- Call `clearWatch` and remove the channel on unmount and in ghost mode.
- Browsers pause or throttle location when the tab is hidden or the phone is locked. Show "last seen" honestly instead of promising background tracking.
