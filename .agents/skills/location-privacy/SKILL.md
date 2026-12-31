---
name: location-privacy
description: Consent and safety checklist for location data. Use before writing or reviewing anything that collects or shows positions.
---

# Location privacy checklist

## Consent
- [ ] Sharing is off by default and needs an explicit tap, after a plain explanation of who will see what.
- [ ] Friendship must be accepted by both sides before any position is visible.
- [ ] Sharing has a duration (1h, 4h, until tonight). No silent "forever".
- [ ] Heatmap contribution is a separate choice from friend sharing.

## Control
- [ ] Ghost mode is one tap and takes effect immediately.
- [ ] Users see who can currently see them.
- [ ] Remove, block and delete-my-data all work.
- [ ] A visible indicator shows while sharing.

## Data
- [ ] Latest position only; a scheduled job deletes stale rows.
- [ ] Positions outside the campus boundary are rejected and not stored.
- [ ] No coordinates in logs, analytics, error reports or URLs.
- [ ] Heatmap hides cells under 5 users.

## Security
- [ ] RLS on every table, tested with a stranger account.
- [ ] Secret key only on the server.
- [ ] Rate limits on location updates and friend requests.
- [ ] Friend search does not expose emails or let anyone list all students.
