# Core 1 location tracking

This branch adds the first map-independent location infrastructure slice.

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
- PUT /api/location/preferences — set anonymous heatmap participation separately from friend sharing.

All endpoints require a valid Supabase access token.

## Database

The migration creates location_preferences, location_sharing_sessions and live_locations. PostGIS is installed in the extensions schema. Row Level Security limits precise coordinates and session data to the owning user. The heatmap preference defaults to false.

## Local testing

Run the existing Flask API and Next.js frontend. Sign in, then open /location-debug. Start a 30-minute test session and check the browser position, upload counters and API acknowledgements.

Browser geolocation requires HTTPS (localhost is allowed) and permission. This web implementation is foreground/session based; it does not promise background location updates after a tab is suspended or closed.

## Database migration

The migration file is committed to the repository but is not applied to the hosted Supabase project by this change. Apply migrations in order in a development environment before testing against the live database.
