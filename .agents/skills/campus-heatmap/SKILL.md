---
name: campus-heatmap
description: How crowd data is aggregated, served and drawn. Use when building or changing the heatmap.
---

# Campus heatmap

## Flow
`live_locations` → SQL function `heatmap_cells()` → Flask `GET /api/heatmap` → MapLibre `heatmap` layer.

## Aggregation rules
- Count distinct users seen in the last 10 minutes who have `contribute_heatmap = true`.
- Snap to cells of about 25m. Return cell centres, never raw points.
- Drop cells with fewer than 5 users.
- Return a level (1 quiet, 2 busy, 3 packed), not an exact count.

```sql
create or replace function public.heatmap_cells()
returns table (lat double precision, lng double precision, level int)
language sql stable security definer set search_path = ''
as $$
  select (floor(l.lat / 0.000225) + 0.5) * 0.000225,
         (floor(l.lng / 0.000225) + 0.5) * 0.000225,
         case when count(*) >= 30 then 3 when count(*) >= 12 then 2 else 1 end
  from public.live_locations l
  join public.sharing_settings s on s.user_id = l.user_id
  where s.contribute_heatmap and l.updated_at > now() - interval '10 minutes'
  group by floor(l.lat / 0.000225), floor(l.lng / 0.000225)
  having count(*) >= 5
$$;
revoke execute on function public.heatmap_cells() from public, anon, authenticated;
grant execute on function public.heatmap_cells() to service_role;
```

## API
Respond with a GeoJSON FeatureCollection, each feature carrying `level`. Cache for 30 seconds so requests do not each hit the database.

## Drawing
Weight by `level`. Colour ramp from transparent through the three heat tokens. Scale radius with zoom. Update with `source.setData()`; do not rebuild the map.

## Development
Real data will be too sparse to see. Add a seed script that creates fake users around known buildings, for local databases only, and label demo mode on screen.
