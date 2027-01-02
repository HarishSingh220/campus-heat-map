# Temporary location tracking and campus map counts

Location sharing is temporary and opt-in. The campus map can show anonymous
counts in coarse grid blocks without exposing names or precise coordinates.

## Flow

1. A signed-in student explicitly starts a time-limited location session.
2. The browser obtains coordinates through the Geolocation API.
3. The frontend sends a heartbeat to the Flask API using the current Supabase access token.
4. Flask validates the authenticated user, active session, coordinates, accuracy and capture timestamp.
5. Flask upserts one latest location record for that user. It expires after 90 seconds or at session expiry, whichever comes first.
6. Stopping a session marks it stopped and deletes that user's latest live-location record.

No permanent trail of location updates is stored.

## API

- POST /api/location/sessions — start a 5–120 minute session (default 30).
- PUT /api/location/heartbeat — submit the latest latitude, longitude, accuracy and capture timestamp.
- DELETE /api/location/sessions/{session_id} — stop a session and clear its current location.
- GET /api/location/me — read the caller's own session and preference status.
- GET /api/location/map-counts — read aggregated campus grid-block counts.
- PUT /api/location/preferences — independently set heatmap and campus-map participation.

All endpoints require a valid Supabase access token.

## Database

The location-tracking migration creates location_preferences, location_sharing_sessions and live_locations. The campus-map migration adds a separate `global_map_opt_in` preference, defaulting to false.

Precise locations and session data remain owner-only under Row Level Security.
The map RPC aggregates fresh positions inside the database into stable 36 m
blocks (aligned to four existing 18 m grid cells) and returns only tile indices
and a count. It includes a count of one. The database checks the actual campus
boundary, including its edge, and excludes stopped, expired, stale or
non-opted-in positions. No names, user IDs, exact coordinates or timestamps
are returned to map clients.

A count of one still reveals someone's approximate area. The profile setting
explains this and can be turned off at any time; map visibility is independent
from heatmap contribution.

## Local testing

Run the Flask API and Next.js frontend. Sign in and enable campus-map visibility
from your profile. Start a temporary location session at `/location-debug`;
fresh opted-in positions inside campus appear as a highlighted block and count on the
homepage or at `/campus-map`. Counts refresh periodically and disappear when
their position expires or sharing is stopped.

Browser geolocation requires HTTPS (localhost is allowed) and permission. This web implementation is foreground/session based; it does not promise background location updates after a tab is suspended or closed.

## Database migration

The migrations are committed to the repository but are not applied to the
hosted Supabase project by this change. Apply migrations in order in a
development environment before testing against the live database.
