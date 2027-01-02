import type { CampusMapTile } from "@/lib/api";
import type { Topic } from "@/lib/types";

/** Projection origin used by the NSUT Dwarka 3D map and the map-count tiles. */
export const CAMPUS_ORIGIN_LAT = 28.6108;
export const CAMPUS_ORIGIN_LNG = 77.0382;
export const CAMPUS_METERS_PER_DEGREE = 111320;
export const CAMPUS_TILE_SIZE_M = 36;
export const CAMPUS_TILE_ORIGIN_X = 504;
export const CAMPUS_TILE_ORIGIN_Z = 576;
export const MAX_CAMPUS_MAP_EVENTS = 200;

/**
 * Mirrors `CAMPUS_BOUNDARY` in `public/nsut-3d-map/src/campus_osm_data.js` and
 * the polygon used by the 36 m map-count tile aggregation. Coordinates are
 * metres in the campus projection, ordered [x, z].
 */
export const CAMPUS_BOUNDARY: ReadonlyArray<readonly [number, number]> = [
  [-303.5, 245],
  [-294.9, 274.6],
  [-277, 335.1],
  [-276.6, 336.4],
  [-271.7, 352.7],
  [-269.8, 359.2],
  [-244.4, 445],
  [-231.9, 487.3],
  [-169.8, 534],
  [166.4, 438.4],
  [364.4, 379.3],
  [410.2, 91.3],
  [418.9, 38.9],
  [438.4, -89.2],
  [413.5, -89.5],
  [413.3, -71.6],
  [386.8, -72.2],
  [386.8, -89.8],
  [208.6, -92.8],
  [108.9, -95.1],
  [107.4, -161.6],
  [107.5, -170.1],
  [97.4, -170.3],
  [97.2, -157.3],
  [63.1, -157.8],
  [63.5, -188],
  [80.6, -187.7],
  [80.8, -205],
  [108.4, -204.6],
  [108.5, -212],
  [108.3, -235.3],
  [107.6, -390],
  [43.4, -388.8],
  [39.7, -567.9],
  [-149.2, -572],
  [-148.3, -521.5],
  [-159.1, -523.2],
  [-161.7, -390.9],
  [-162.5, -350.2],
  [-162.9, -331.8],
  [-359.7, -334],
  [-404.8, -334.5],
  [-426.8, -334.8],
  [-430, -399.3],
  [-488, -399.4],
  [-446.8, -263.2],
];

export interface CampusPoint {
  x: number;
  z: number;
}

export interface CampusEventPayload {
  id: string;
  name: string;
  venue: string;
  lat: number;
  lng: number;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/** Project a venue's latitude/longitude into the campus metre grid. */
export function projectCampusPoint(lat: number, lng: number): CampusPoint {
  const x =
    (lng - CAMPUS_ORIGIN_LNG) *
    CAMPUS_METERS_PER_DEGREE *
    Math.cos((CAMPUS_ORIGIN_LAT * Math.PI) / 180);
  const z = (CAMPUS_ORIGIN_LAT - lat) * CAMPUS_METERS_PER_DEGREE;
  return { x, z };
}

/** Ray-casting point-in-polygon test against the campus boundary. */
export function pointInPolygon(
  x: number,
  z: number,
  polygon: ReadonlyArray<readonly [number, number]> = CAMPUS_BOUNDARY,
): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i];
    const [xj, zj] = polygon[j];
    const crosses =
      zi > z !== zj > z &&
      x < ((xj - xi) * (z - zi)) / (zj - zi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

/** Whether a venue coordinate falls inside the 3D campus map. */
export function isInsideCampusBounds(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  const { x, z } = projectCampusPoint(lat, lng);
  return pointInPolygon(x, z);
}

/** The 36 m aggregate map-count tile containing a venue. */
export function campusTileForPoint(
  lat: number,
  lng: number,
): { tile_x: number; tile_z: number } {
  const { x, z } = projectCampusPoint(lat, lng);
  return {
    tile_x: Math.floor((x + CAMPUS_TILE_ORIGIN_X) / CAMPUS_TILE_SIZE_M),
    tile_z: Math.floor((z + CAMPUS_TILE_ORIGIN_Z) / CAMPUS_TILE_SIZE_M),
  };
}

/** Find the aggregate crowd count for a venue's 36 m block, if one exists. */
export function findCrowdTile(
  tiles: readonly CampusMapTile[],
  lat: number,
  lng: number,
): CampusMapTile | null {
  if (tiles.length === 0) return null;
  const { tile_x, tile_z } = campusTileForPoint(lat, lng);
  const match = tiles.find(
    (tile) => tile.tile_x === tile_x && tile.tile_z === tile_z,
  );
  return match && Number.isFinite(match.count) ? match : null;
}

export function formatCrowdBlockCount(count: number): string {
  return `Approx. opted-in crowd in this 36 m block: ${count}`;
}

/** Shape one topic for the iframe, or null when its venue can't be pinned. */
export function toCampusEventPayload(topic: Topic): CampusEventPayload | null {
  const lat = topic.location?.lat;
  const lng = topic.location?.lng;
  if (
    typeof lat !== "number" ||
    typeof lng !== "number" ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  ) {
    return null;
  }
  return {
    id: topic.id,
    name: topic.event_name,
    venue: topic.location?.name ?? "",
    lat,
    lng,
  };
}

/** Build the bounded, validated list posted to the 3D map. */
export function toCampusEventPayloads(
  topics: readonly Topic[],
): CampusEventPayload[] {
  const payloads: CampusEventPayload[] = [];
  const seen = new Set<string>();
  for (const topic of topics) {
    if (payloads.length >= MAX_CAMPUS_MAP_EVENTS) break;
    if (!isUuid(topic.id) || seen.has(topic.id)) continue;
    const payload = toCampusEventPayload(topic);
    if (!payload) continue;
    seen.add(topic.id);
    payloads.push(payload);
  }
  return payloads;
}

/** Read and validate the `?event=` deep link from the current URL. */
export function readEventIdFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get("event");
  return isUuid(value) ? value : null;
}

/** Update `?event=` in the address bar without adding history entries. */
export function replaceEventIdInLocation(eventId: string | null): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (eventId) {
    url.searchParams.set("event", eventId);
  } else {
    url.searchParams.delete("event");
  }
  const next = `${url.pathname}${url.search}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next === current) return;
  window.history.replaceState(window.history.state, "", next);
}
