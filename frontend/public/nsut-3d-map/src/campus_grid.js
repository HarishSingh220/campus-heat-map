// Pure JS campus block directory (all 96 OSM + satellite buildings named) & 18m × 18m navigation grid.
// Zero Three.js dependencies so Node tests can verify every square & block directly.

import {
  CAMPUS_BOUNDARY,
  EXACT_BUILDINGS,
  EXACT_GROUNDS
} from './campus_osm_data.js';
import { EXTRA_BUILDINGS } from './campus_vegetation.js';

export const GRID_SIZE = 18; // 18m × 18m (~324 m², ~1/8th the area of 50m × 50m) — precise campus blocks & rooms
const REMOVED_OSM_IDS = new Set(['w1178355675', 'w1178355676']); // No standalone buildings in Sports Complex
export const ALL_BUILDINGS = [...EXACT_BUILDINGS.filter((b) => !REMOVED_OSM_IDS.has(b.id)), ...EXTRA_BUILDINGS];

// Explicit proper names for every single building in ALL_BUILDINGS (aligned with 2027 Google Maps + OSM + NSUT The Map)
export const BLOCK_NAME_OVERRIDES = {
  // Iconic Named Academic & Admin Blocks
  w352511730: { name: 'Admin Block (SBI & Union Bank, Auditorium & Open Entrance)', short: 'Admin · SBI Bank', major: true },
  r5260165:   { name: 'Central Library, SAC & Gym', short: 'Library · SAC/Gym', major: true },
  r12821731:  { name: 'Block-4 (ECE & BT)', short: 'Block-4', major: true },
  r12821732:  { name: 'Block-5 (COE & IT)', short: 'Block-5', major: true },
  r12821733:  { name: 'Block-8A / CBT (Connecting Block & Mini Audi)', short: 'Block-8A · CBT', major: true },
  r12824489:  { name: 'Block-6 (Mech, EE, ICE & HSS)', short: 'Block-6', major: true },
  w952148762: { name: 'APJ Complex (Lecture Theatres)', short: 'APJ Complex', major: true },
  w952148764: { name: 'Smart Block', short: 'Smart Block', major: true },
  w952148763: { name: 'Student Center', short: 'Student Center', major: true },
  w989260092: { name: 'Stationery & Shopping Complex', short: 'Stationery', major: true },
  w952148766: { name: 'F. Tech Block (Fashion Tech)', short: 'F. Tech Block', major: true },
  r12824490:  { name: 'Workshops (Central Workshop)', short: 'Workshops', major: true },
  w952148794: { name: 'TNP (Training & Placement)', short: 'TNP', major: true },
  r15484610:  { name: 'Design Block', short: 'Design Block', major: true },
  w952398107: { name: 'Clinic (NSUT Medical Centre)', short: 'Clinic', major: true },

  // Hostels (Boys & Girls)
  r12824485:  { name: 'Ramanujan (BH-4)', short: 'Ramanujan (BH)', major: true },
  r12824488:  { name: 'Bhaskara (BH-2)', short: 'Bhaskar (BH)', major: true },
  r12824486:  { name: 'Raman (BH-3)', short: 'Raman (BH)', major: true },
  r12824487:  { name: 'Aryabhata (BH-1)', short: 'Aryabhata (BH)', major: true },
  w952398088: { name: 'J.C. Bose Hostel (BH)', short: 'J.C. Bose (BH)', major: true },
  r12829797:  { name: 'Saraswati Hostel (GH-1)', short: 'Saraswati (GH)', major: true },
  w952148795: { name: 'Alaknanda Hostel (GH-2)', short: 'Alaknanda (GH)', major: true },
  w952398066: { name: 'Kaveri Hostel (GH)', short: 'Kaveri (GH)', major: true },

  // Faculty, Staff, Guest House & VC Residence
  w952398080: { name: 'University Guest House', short: 'Guest House', major: true },
  w951821835: { name: "Vice Chancellor's Residence (Director's House)", short: 'VC Residence', major: true },
  w952398067: { name: 'Staff Housing — North Block (Type II)', short: 'Staff Housing N', major: true },
  w952398069: { name: 'Staff Housing — Mid Block (Type II/III)', short: 'Staff Housing Mid', major: false },
  w952398073: { name: 'Staff Housing — South Block (Type III)', short: 'Staff Housing S', major: false },

  // Named Service / Utility / Gates (Verified via 2027 Google Maps & OSM)
  w1178272974: { name: 'Office of the Civil Works Engineer (PWD)', short: 'Civil Works Office', major: true },
  w1178355678: { name: 'CCTV & Security Control Room', short: 'CCTV Control', major: false },
  w1178355679: { name: 'Water Treatment Plant', short: 'Water Plant', major: false },
  w351081649:  { name: 'Main Electric Substation (SE)', short: 'Main Substation', major: false },
  w952398072:  { name: 'North Hostel Substation', short: 'North Substation', major: false },
  w952398096:  { name: 'South Academic Substation', short: 'South Substation', major: false },
  w952398106:  { name: 'Central Electric Substation', short: 'Electric Substation', major: false },
  w952787109:  { name: 'Faculty Housing — Park 2 Block & Substation', short: 'Faculty Park 2 Blk', major: false },
  w989260087:  { name: 'Central Pump House', short: 'Pump House', major: false },
  w1178355689: { name: 'Sports Ground Pump House', short: 'Sports Pump House', major: false },
  w1179782163: { name: 'North Pond Pump House', short: 'Pond Pump House', major: false },
  w1184939747: { name: 'Gate 1 Security Cabin (North)', short: 'Gate 1 Guard N', major: false },
  w1184939748: { name: 'Gate 1 Security Cabin (South)', short: 'Gate 1 Guard S', major: false },
  w1180003054: { name: 'North Gate (Gate 2) Guardhouse', short: 'Gate 2 Guard', major: false },
  w1178355677: { name: 'South-East Gate Guardhouse', short: 'SE Guardhouse', major: false },
  w1178355685: { name: 'Fashion Tech Guard Cabin', short: 'East Guard Cabin', major: false },
  w1178355688: { name: 'East Sports Gate Guardhouse', short: 'Sports Gate Guard', major: false },
  w1178355690: { name: 'Staff Quarters Guard Cabin', short: 'Quarters Guard', major: false },
  w1178384228: { name: 'Saraswati Hostel Guard Cabin', short: 'GH-1 Guard', major: false },

  // Campus Blocks & Research Facilities — 100% Verified against 2027 Google Maps & OSM
  w370679007:  { name: 'Nescafé — NSUT', short: 'Nescafé', major: true },
  w1033716971: { name: 'Amul Parlour', short: 'Amul', major: true },
  w1040173019: { name: 'Shivling Mandir (Campus Temple)', short: 'Shivling Mandir', major: true },
  w1177634920: { name: 'Team Daedalus Racing Garage (NSUT)', short: 'Daedalus Garage', major: true },
  w1177857404: { name: "Director's Parking Utility & Guard Block", short: 'Admin Utility', major: false },
  w984175158:  { name: 'Sports Pavilion — North Stand', short: 'North Stand', major: false },
  w984175159:  { name: 'Sports Pavilion — Central Stand', short: 'Central Stand', major: false },
  w984175161:  { name: 'Track Finish Pavilion Box', short: 'Finish Box', major: false },
  w984175160:  { name: 'Sports Pavilion — South Stand', short: 'South Stand', major: false },
  w952398078:  { name: 'Faculty Housing — North Block A', short: 'Faculty Block A', major: true },
  w952398079:  { name: 'Faculty Housing — North Block B', short: 'Faculty Block B', major: false },
  w351081640:  { name: 'Faculty Residence F-1 (Park 3)', short: 'Faculty F-1', major: false },
  w351081632:  { name: 'Faculty Residence F-2', short: 'Faculty F-2', major: false },
  w351081641:  { name: 'Faculty Residence F-3', short: 'Faculty F-3', major: false },
  w351081634:  { name: 'Faculty Residence F-4', short: 'Faculty F-4', major: false },
  w351081630:  { name: 'Faculty Residence F-5', short: 'Faculty F-5', major: false },
  w351081631:  { name: 'Faculty Residence F-6', short: 'Faculty F-6', major: false },
  w351081628:  { name: 'Faculty Residence F-7', short: 'Faculty F-7', major: false },
  w351081653:  { name: 'Faculty Residence F-8', short: 'Faculty F-8', major: false },
  w952787114:  { name: 'Hydroponics Facility & Nursery Office', short: 'Hydroponics', major: true },
  w1177634916: { name: 'Hydroponics & Nursery Greenhouse (West)', short: 'Nursery West', major: true },
  w1177634915: { name: 'South Campus Maintenance & Store Shed', short: 'South Store', major: false },
  w1177634917: { name: 'South Nursery Horticulture Shed', short: 'Nursery Shed', major: false },
  w952398097:  { name: 'Hostel Utility & Store', short: 'Hostel Store', major: false },
  w1177857403: { name: 'Hostel Laundry & Maintenance', short: 'Hostel Maint.', major: false },
  w1177891787: { name: 'Staff Community Centre', short: 'Staff Club', major: false },
  w1033709092: { name: 'APJ Chiller & Plant Room', short: 'APJ Plant', major: false },
  w1033709093: { name: 'Music Room (Smart Block Annex)', short: 'Music Room', major: true },
  w1159647801: { name: 'CPCB Air Quality Monitoring Station', short: 'CPCB Station', major: true },
  w1161778657: { name: 'East Perimeter Store & Security', short: 'East Store', major: false },
  w1178355680: { name: 'Central Workshop — Machine Shop', short: 'Workshop Shop A', major: false },
  w1178355681: { name: 'Vandak / Workshop Foundry Wing', short: 'Vandak Workshop', major: false },
  w1178355683: { name: 'North Workshop Store', short: 'Workshop Store', major: false },
  w1178355686: { name: 'NSUT Solar Concentrator Annex', short: 'Solar Lab Annex', major: false },
  w1178355687: { name: 'Central Restroom & Utility Block', short: 'Restroom Block', major: false },
  w1178384227: { name: 'Saraswati Hostel Utility Room', short: 'GH-1 Utility', major: false },
  w1180382083: { name: 'Academic Core Restroom Pavilion', short: 'Core Restroom', major: false }
};

export function getBlockInfo(b) {
  const ov = BLOCK_NAME_OVERRIDES[b.id];
  if (ov) return { id: b.id, name: ov.name, short: ov.short, major: ov.major, cat: b.cat };
  const fallback = b.name || `NSUT Block (${b.id})`;
  return {
    id: b.id,
    name: fallback,
    short: b.short || fallback.slice(0, 18),
    major: b.major !== undefined ? Boolean(b.major) : Boolean(b.name),
    cat: b.cat
  };
}

function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if (((zi > z) !== (zj > z)) && (x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi)) inside = !inside;
  }
  return inside;
}

function colIndexToLetters(idx) {
  let n = idx;
  let s = '';
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

function inferSector(x, z) {
  if (x > 175 && z > -25 && z < 340) return 'Sports Complex';
  if (x < -195 && z < -120) return "Boys' Hostels";
  if (x > 65 && z > 210) return "Girls' Hostels & T&P";
  if (x < -215 && z > 105) return 'Gate 1 & Entry';
  if (z > 250) return 'Faculty & Guest Zone';
  if (z < -200) return 'North Quarters & Pond';
  if (x < -45 && z < -25) return 'SAC, APJ & Moksha';
  return 'Academic Core';
}

// Named open landmarks for squares that have no building inside them (verified against 2027 Google Maps + OSM)
const OPEN_LANDMARKS = [
  { name: 'Central Fountain Quad', x: -23, z: 82, r: 42 },
  { name: 'Flag Roundabout', x: -175, z: 126, r: 42 },
  { name: 'Netaji Statue Plaza', x: -310, z: 165, r: 42 },
  { name: 'Main Gate (Gate 1)', x: -288, z: 257, r: 45 },
  { name: 'Main Gate Foot Overbridge', x: -296, z: 329, r: 28 },
  { name: 'North Gate (Gate 2)', x: -447, z: -263, r: 45 },
  { name: 'Moksha Ground', x: -160, z: -1, r: 65 },
  { name: 'Nescii Lawn 1', x: -242, z: 85, r: 58 },
  { name: 'Nescii Lawn 2', x: -242, z: 166, r: 58 },
  { name: 'Shaheed Vatika Formal Garden', x: -236, z: 224, r: 56 },
  { name: 'Mother Dairy & Safal', x: -180.5, z: -149.0, r: 26 },
  { name: 'Flower Nursery & Polyhouses', x: 51.5, z: 397.5, r: 46 },
  { name: 'SBI & Union Bank (Under Admin)', x: -109, z: 130, r: 20 },
  { name: 'Amul Ground', x: -262, z: -98, r: 52 },
  { name: 'Shaheed Ashfaq Ullah Fitness Park (TNP Park)', x: 136, z: 149, r: 55 },
  { name: 'Sports Ground (Cricket)', x: 308, z: 60, r: 72 },
  { name: 'Cricket Practice Nets', x: 344, z: 128, r: 26 },
  { name: 'Sports Ground (Track & Pitch)', x: 306, z: 229, r: 72 },
  { name: 'Lawn Tennis Courts', x: 228, z: 153, r: 34 },
  { name: 'Basketball Courts', x: 206, z: 76, r: 34 },
  { name: 'Volleyball Courts', x: 210, z: 116, r: 30 },
  { name: 'Kabaddi Ground', x: 276, z: 142, r: 28 },
  { name: 'Badminton Court 2 (Ramanujan BH)', x: -355, z: -264, r: 24 },
  { name: 'North Campus Pond', x: -29, z: -482, r: 52 },
  { name: 'Maatr Van (North Park)', x: -56, z: -380, r: 58 },
  { name: 'North-East Wetland Pond', x: 86, z: -278, r: 44 },
  { name: 'Staff Quarters Playground', x: -26, z: -254, r: 45 },
  { name: 'Hostel 2-Wheeler Parking', x: -320, z: -135, r: 36 },
  { name: 'North Parking', x: -214, z: 24, r: 45 },
  { name: "Director's & Staff Parking", x: -201, z: 197, r: 48 },
  { name: 'Library Parking Lot', x: 130, z: 39, r: 42 },
  { name: 'Faculty Park 1', x: -178, z: 412, r: 28 },
  { name: 'Faculty Park 2', x: -192, z: 326, r: 28 },
  { name: 'Faculty Park 3', x: -118, z: 306, r: 32 },
  { name: 'Gym (Below Library)', x: 102, z: 74, r: 24 },
  { name: 'Monkey Alert Zone (North Gate)', x: -415, z: -278, r: 40 }
];

// Full perimeter ring road around the entire Sports Complex (exact OSM loop h951821834 + west spine)
export const WITCHES_LANE_LOOP = [
  [252.7, 387.8], [344.7, 362.9], [352.0, 357.9], [355.5, 349.8],
  [397.6, 63.7], [397.8, 58.4], [397.1, 52.8], [395.8, 48.2],
  [394.2, 44.0], [390.7, 35.2], [386.0, 26.7], [380.5, 17.7],
  [375.0, 10.5], [365.5, 1.3], [353.5, -7.8], [340.3, -15.0],
  [326.2, -19.2], [311.1, -21.4], [302.3, -21.5], [285.9, -18.9],
  [271.1, -14.3], [256.7, -6.5], [244.8, 2.4], [234.0, 14.5],
  [223.0, 34.2], [217.2, 39.5], [208.7, 42.1], [155.1, 50.4],
  [158.1, 60.9], [190.1, 173.1], [197.9, 200.4], [205.9, 227.9],
  [211.7, 247.8], [245.4, 363.1], [252.7, 387.8]
];

function distToPolyline(px, pz, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const dx = bx - ax, dz = bz - az;
    const l2 = dx * dx + dz * dz;
    const t = l2 < 1e-6 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
    const d = Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
    if (d < best) best = d;
  }
  return best;
}

function cardinalSuffix(dx, dz) {
  const adx = Math.abs(dx), adz = Math.abs(dz);
  if (adx < 12 && adz < 12) return 'Center';
  if (adz > adx * 1.7) return dz < 0 ? 'North' : 'South';
  if (adx > adz * 1.7) return dx < 0 ? 'West' : 'East';
  return (dz < 0 ? 'N' : 'S') + (dx < 0 ? 'W' : 'E');
}

function buildCampusGrid() {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of CAMPUS_BOUNDARY) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const originX = Math.floor(minX / GRID_SIZE) * GRID_SIZE;
  const originZ = Math.floor(minZ / GRID_SIZE) * GRID_SIZE;
  const cols = Math.ceil((maxX - originX) / GRID_SIZE);
  const rows = Math.ceil((maxZ - originZ) / GRID_SIZE);

  const enrichedBuildings = ALL_BUILDINGS.map((b) => ({
    ...b,
    info: getBlockInfo(b)
  }));

  const squares = [];
  const byCode = new Map();
  const byKey = new Map();

  for (let c = 0; c < cols; c++) {
    const colLabel = colIndexToLetters(c);
    for (let r = 0; r < rows; r++) {
      const x0 = originX + c * GRID_SIZE;
      const z0 = originZ + r * GRID_SIZE;
      const x1 = x0 + GRID_SIZE;
      const z1 = z0 + GRID_SIZE;
      const cx = (x0 + x1) * 0.5;
      const cz = (z0 + z1) * 0.5;

      // Include square if center or any inner corner lies inside NSUT boundary wall
      const samples = [
        [cx, cz],
        [x0 + 3, z0 + 3], [x1 - 3, z0 + 3],
        [x0 + 3, z1 - 3], [x1 - 3, z1 - 3]
      ];
      if (!samples.some(([sx, sz]) => pointInPoly(sx, sz, CAMPUS_BOUNDARY))) continue;

      const code = `${colLabel}${r + 1}`;
      const sector = inferSector(cx, cz);

      // Find all buildings overlapping this 50m × 50m square
      const blocks = enrichedBuildings
        .filter((b) => b.b[2] >= x0 && b.b[0] <= x1 && b.b[3] >= z0 && b.b[1] <= z1)
        .sort((a, b) => (b.info.major ? 1 : 0) - (a.info.major ? 1 : 0) || Math.hypot(a.cx - cx, a.cz - cz) - Math.hypot(b.cx - cx, b.cz - cz));

      let baseLabel = '';
      let refX = cx, refZ = cz;
      // Check if an iconic open landmark (Fountain, Gate 1, Flag, Netaji Statue) sits right inside this square
      let directLm = null, directD = Infinity;
      for (const lm of OPEN_LANDMARKS) {
        const d = Math.hypot(lm.x - cx, lm.z - cz);
        if (d < 26 && d < directD) { directD = d; directLm = lm; }
      }
      const majorBlocks = blocks.filter((b) => b.info.major);
      if (directLm && (!majorBlocks.length || directD < 18)) {
        baseLabel = directLm.name;
        refX = directLm.x; refZ = directLm.z;
      } else if (blocks.length) {
        baseLabel = blocks[0].info.short;
        refX = blocks[0].cx; refZ = blocks[0].cz;
      } else if (distToPolyline(cx, cz, WITCHES_LANE_LOOP) <= 13) {
        baseLabel = "Witch's Lane (Haunted Lane)";
        refX = 300; refZ = 175;
      } else {
        // Check open landmarks
        let bestLm = null, bestD = Infinity;
        for (const lm of OPEN_LANDMARKS) {
          const d = Math.hypot(lm.x - cx, lm.z - cz);
          if (d < lm.r && d < bestD) { bestD = d; bestLm = lm; }
        }
        if (bestLm) {
          baseLabel = bestLm.name;
          refX = bestLm.x; refZ = bestLm.z;
        } else {
          // Nearest named landmark or sector lawn
          let nearB = null, nearD = Infinity;
          for (const b of enrichedBuildings) {
            if (!b.info.major) continue;
            const d = Math.hypot(b.cx - cx, b.cz - cz);
            if (d < nearD) { nearD = d; nearB = b; }
          }
          baseLabel = nearB && nearD < 110 ? `Near ${nearB.info.short}` : `${sector} Grounds`;
          if (nearB) { refX = nearB.cx; refZ = nearB.cz; }
        }
      }

      const sq = {
        code,
        col: c,
        row: r,
        colLabel,
        rowNum: r + 1,
        x0, z0, x1, z1, cx, cz,
        sector,
        baseLabel,
        refX, refZ,
        blocks: blocks.map((b) => ({ id: b.id, name: b.info.name, short: b.info.short })),
        address: '' // disambiguated below
      };
      squares.push(sq);
      byCode.set(code, sq);
      byKey.set(`${c},${r}`, sq);
    }
  }

  // Ensure every single square has a clean, distinct address
  const labelCounts = new Map();
  for (const sq of squares) labelCounts.set(sq.baseLabel, (labelCounts.get(sq.baseLabel) || 0) + 1);
  for (const sq of squares) {
    if ((labelCounts.get(sq.baseLabel) || 0) > 1) {
      const dir = cardinalSuffix(sq.cx - sq.refX, sq.cz - sq.refZ);
      sq.address = `${sq.code} · ${sq.baseLabel} (${dir})`;
    } else {
      sq.address = `${sq.code} · ${sq.baseLabel}`;
    }
  }

  return { originX, originZ, cols, rows, squares, byCode, byKey, enrichedBuildings };
}

const GRID = buildCampusGrid();

export const GRID_ORIGIN_X = GRID.originX;
export const GRID_ORIGIN_Z = GRID.originZ;
export const GRID_COLS = GRID.cols;
export const GRID_ROWS = GRID.rows;
export const GRID_SQUARES = GRID.squares;
export const ENRICHED_BUILDINGS = GRID.enrichedBuildings;

export function getSquareAt(x, z) {
  const c = Math.floor((x - GRID_ORIGIN_X) / GRID_SIZE);
  const r = Math.floor((z - GRID_ORIGIN_Z) / GRID_SIZE);
  return GRID.byKey.get(`${c},${r}`) || null;
}

export function getSquareByCode(code) {
  if (!code) return null;
  return GRID.byCode.get(String(code).trim().toUpperCase()) || null;
}

export function searchCampus(query, limit = 8) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const out = [];

  // 1. Exact grid code match first (e.g. "I14", "G10")
  const exactSq = GRID.byCode.get(q.toUpperCase());
  if (exactSq) {
    out.push({ kind: 'square', title: exactSq.address, sub: `${exactSq.sector} · ${GRID_SIZE}m × ${GRID_SIZE}m Grid`, x: exactSq.cx, z: exactSq.cz, code: exactSq.code });
  }

  // 2. Named campus blocks
  for (const b of ENRICHED_BUILDINGS) {
    if (out.length >= limit) break;
    if (b.info.name.toLowerCase().includes(q) || b.info.short.toLowerCase().includes(q)) {
      const sq = getSquareAt(b.cx, b.cz);
      out.push({
        kind: 'block',
        title: b.info.name,
        sub: sq ? `Square ${sq.code} · ${sq.sector}` : 'NSUT Campus',
        x: b.cx, z: b.cz, code: sq ? sq.code : null, blockId: b.id
      });
    }
  }

  // 3. Matching grid square addresses / codes
  for (const sq of GRID_SQUARES) {
    if (out.length >= limit) break;
    if (exactSq && sq.code === exactSq.code) continue;
    if (sq.code.toLowerCase().startsWith(q) || sq.address.toLowerCase().includes(q) || sq.sector.toLowerCase().includes(q)) {
      out.push({ kind: 'square', title: sq.address, sub: `${sq.sector} · ${GRID_SIZE}m × ${GRID_SIZE}m Grid`, x: sq.cx, z: sq.cz, code: sq.code });
    }
  }

  return out.slice(0, limit);
}

// Keep unused import reference clean
void EXACT_GROUNDS;
