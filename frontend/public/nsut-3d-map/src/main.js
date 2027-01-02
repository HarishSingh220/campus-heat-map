// Clean 3D tactical pause-map view of NSUT Dwarka (exact OpenStreetMap polygons).
// Pure map only: cool-grey ground, blueprint-blue extruded 3D buildings with navy ink edges
// and courtyard cutouts, yellow arterial highway, crisp white roads/footpaths, soft green
// parks/fields, sandy Moksha Ground, turquoise water, and minimal icon map pins.

import * as THREE from 'three';
import {
  CAMPUS_BOUNDARY,
  EXACT_BUILDINGS,
  CONTEXT_BUILDINGS,
  EXACT_ROADS,
  EXACT_GROUNDS,
  EXACT_WALLS
} from './campus_osm_data.js';
import {
  GRID_SIZE,
  GRID_SQUARES,
  ENRICHED_BUILDINGS,
  WITCHES_LANE_LOOP,
  getBlockInfo,
  getSquareAt,
  searchCampus
} from './campus_grid.js';
import {
  TIP_CATEGORIES,
  CAMPUS_TIPS
} from './campus_tips.js';
import {
  SATELLITE_PLANTS,
  OSM_HEDGES,
  OSM_BENCHES
} from './campus_vegetation.js';

const LOW_STAND_IDS = new Set(['w984175158', 'w984175159', 'w984175160', 'w984175161']);
const BESPOKE_BUILDING_IDS = new Set(['w352511730', 'sat_nursery_polyhouse', 'sat_nursery_shadenet', 'sat_mother_dairy_safal']);

const PALETTE = {
  outerGround: '#9fb4c7',
  campusBaseGrass: '#88c58d',
  campusPlaza: '#cfd7df',
  campusBorder: '#7c8e9f',
  roadWhite: '#f6f8fa',
  roadEdge: '#a9b6c2',
  footway: '#e8eef3',
  highwayYellow: '#f7df76',
  highwayBorder: '#cbb451',
  highwayDivider: '#ffffff',
  grass: '#7ec184',
  grassPark: '#6cb575',
  grassSports: '#4da862',
  cricket: '#6ec079',
  sand: '#ebd18a',
  track: '#d8735b',
  tennis: '#23998e',
  court: '#6e8ead',
  parking: '#9eaab6',
  water: '#16a3c7',
  waterShallow: '#58c7e0',
  edgeInk: '#1c3b63',
  edgeSoft: '#496889',
  wall: '#8fa0b2'
};

// Procedural canvas texture helper for crisp stylized turf, courts, track, sand & parking
function makeTex(w, h, drawFn, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  drawFn(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeatX !== 1 || repeatY !== 1) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
  }
  return t;
}

function pointToSegDistSq(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  if (l2 < 1e-6) return (px - ax) ** 2 + (pz - az) ** 2;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
  return (px - (ax + dx * t)) ** 2 + (pz - (az + dz * t)) ** 2;
}

function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if (((zi > z) !== (zj > z)) && (x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi)) inside = !inside;
  }
  return inside;
}

// Sutherland-Hodgman half-plane clip in XZ: keeps points where a*x + b*z + c >= 0
function clipPolyHalfPlane(poly, a, b, c) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p1 = poly[i];
    const p2 = poly[(i + 1) % poly.length];
    const d1 = a * p1[0] + b * p1[1] + c;
    const d2 = a * p2[0] + b * p2[1] + c;
    if (d1 >= 0) out.push(p1);
    if ((d1 >= 0) !== (d2 >= 0)) {
      const t = d1 / (d1 - d2);
      out.push([p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t]);
    }
  }
  return out;
}

// Compute oriented bounding rectangle (center, width, depth, angle) of a 4+ vertex polygon
function orientedRect(pts) {
  let cx = 0, cz = 0;
  for (const [x, z] of pts) { cx += x; cz += z; }
  cx /= pts.length; cz /= pts.length;
  // Find longest edge to determine primary axis
  let bestLen = 0, ang = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > bestLen) { bestLen = len; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); }
  }
  const ca = Math.cos(-ang), sa = Math.sin(-ang);
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [x, z] of pts) {
    const dx = x - cx, dz = z - cz;
    const u = dx * ca - dz * sa;
    const v = dx * sa + dz * ca;
    if (u < minU) minU = u; if (u > maxU) maxU = u;
    if (v < minV) minV = v; if (v > maxV) maxV = v;
  }
  return { cx, cz, w: maxU - minU, d: maxV - minV, rotY: -ang };
}

// Icon SVGs (crisp monochrome inline vector paths inside tiny rounded map pins)
const ICONS = {
  gate: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 20V8l8-4 8 4v12h-4v-6a4 4 0 0 0-8 0v6H4z"/></svg>',
  admin: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L3 7v2h18V7l-9-5zM5 11v7h3v-7H5zm5.5 0v7h3v-7h-3zM16 11v7h3v-7h-3zM3 20v2h18v-2H3z"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 6.5C10.3 5 7.8 4.2 5 4.2c-1 0-1.9.1-2.6.3-.3.1-.4.3-.4.6v13.2c0 .4.4.7.8.6.7-.2 1.5-.3 2.2-.3 2.6 0 4.9.8 6.4 2.1.3.3.9.3 1.2 0 1.5-1.3 3.8-2.1 6.4-2.1.8 0 1.5.1 2.2.3.4.1.8-.2.8-.6V5.1c0-.3-.2-.5-.4-.6-.7-.2-1.6-.3-2.6-.3-2.8 0-5.3.8-7 2.3zm0 2.5v9.8c-1.5-.9-3.6-1.5-6-1.6V6.2c2.4.2 4.5.9 6 2.8zm2 0c1.5-1.9 3.6-2.6 6-2.8v11c-2.4.1-4.5.7-6 1.6V9z"/></svg>',
  grad: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3L1 9l11 6 9-4.9V17h2V9L12 3zm-7 9.2V16l7 4 7-4v-3.8l-7 3.8-7-3.8z"/></svg>',
  sac: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3a9 9 0 0 0-9 9v6a2 2 0 0 0 2 2h3v-8H5a7 7 0 0 1 14 0h-3v8h3a2 2 0 0 0 2-2v-6a9 9 0 0 0-9-9z"/></svg>',
  food: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 2v8a2 2 0 0 0 2 2v10h2V12a2 2 0 0 0 2-2V2h-2v6h-1V2H9v6H8V2H7zm9 0c-1.7 0-3 2-3 5v5h2v10h2V2h-1z"/></svg>',
  bed: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 7h2v7h14v-3a3 3 0 0 0-3-3H9v6H5V7H3zm1 9v4h2v-2h12v2h2v-4H4zm3.5-5.5A1.5 1.5 0 1 0 7.5 7a1.5 1.5 0 0 0 0 3.5z"/></svg>',
  sport: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2a8 8 0 0 1 6.7 3.6l-3.2 1.2-2.5-2.6V4zm-6.7 3.6A8 8 0 0 1 11 4.1v2.1L8.5 8.8 5.3 7.6zM12 10l2.6 1.9-1 3h-3.2l-1-3L12 10zm-7.5 2.5l2.7-1.1 1 3-2 2.4a8 8 0 0 1-1.7-4.3zm15 0a8 8 0 0 1-1.7 4.3l-2-2.4 1-3 2.7 1.1zM8.5 19.2l1.8-2.3h3.4l1.8 2.3a8 8 0 0 1-7 0z"/></svg>',
  med: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3z"/></svg>',
  flag: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 2v20h2v-8h10l-2-4 2-4H7V2H5z"/></svg>',
  statue: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2.6"/><path d="M9 9h6l1 6h-2v5h-4v-5H8l1-6zM6 21h12v1.5H6z"/></svg>',
  warn: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L1 21h22L12 2zm1 14h-2v-2h2v2zm0-4h-2V8h2v4z"/></svg>',
  ghost: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a8 8 0 0 0-8 8v11l3-2 2.5 2 2.5-2 2.5 2 2.5-2 3 2V10a8 8 0 0 0-8-8zm-3 9a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm6 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z"/></svg>'
};

const LANDMARK_PINS = [
  { id: 'gate1', label: 'Main Gate (Gate 1)', x: -288, z: 257, y: 12, icon: 'gate', cls: 'pin-dark' },
  { id: 'gate2', label: 'North Gate (Gate 2)', x: -447, z: -263, y: 10, icon: 'gate', cls: 'pin-dark' },
  { id: 'netaji', label: 'Netaji Subhas Chandra Bose Statue', x: -310, z: 165, y: 14, icon: 'statue', cls: 'pin-gold' },
  { id: 'admin', label: 'Admin Block (SBI & Union Bank & Open Entrance)', x: -116, z: 109, y: 22, icon: 'admin', cls: 'pin-blue' },
  { id: 'flag', label: 'Flag Roundabout (Nescii Lawns 1 & 2)', x: -175, z: 126, y: 24, icon: 'flag', cls: 'pin-gold' },
  { id: 'shaheed-vatika', label: 'Shaheed Vatika Formal Garden', x: -236, z: 224, y: 9, icon: 'sport', cls: 'pin-green' },
  { id: 'cpcb', label: 'CPCB Air Quality Monitoring Station', x: -295.3, z: 50.8, y: 11, icon: 'admin', cls: 'pin-teal' },
  { id: 'mother-dairy', label: 'Mother Dairy & Safal', x: -180.5, z: -149.0, y: 9, icon: 'food', cls: 'pin-teal' },
  { id: 'flower-nursery', label: 'Flower Nursery & Hydroponics Polyhouses', x: 51.5, z: 397.5, y: 10, icon: 'sport', cls: 'pin-green' },
  { id: 'daedalus', label: 'Team Daedalus Racing Garage & Solar Lab', x: 112.2, z: -29.7, y: 12, icon: 'grad', cls: 'pin-blue' },
  { id: 'monkey-zone', label: 'Monkey Alert Zone (North Gate / Hostels)', x: -415, z: -278, y: 11, icon: 'warn', cls: 'pin-gold' },
  { id: 'haunted-lane', label: 'Witch’s Lane (Haunted Lane · Sports Complex Loop Road)', x: 376.5, z: 206.5, y: 10, icon: 'ghost', cls: 'pin-dark' },
  { id: 'fountain', label: 'Central Fountain Quad', x: -23, z: 82, y: 8, icon: 'sport', cls: 'pin-teal' },
  { id: 'library', label: 'Central Library, SAC & Gym', x: 96, z: 48, y: 25, icon: 'book', cls: 'pin-teal' },
  { id: 'lib-gym', label: 'Gym (Below Library)', x: 102, z: 74, y: 8, icon: 'sport', cls: 'pin-green' },
  { id: 'block4', label: 'Block-4 (ECE & BT)', x: -55, z: 150, y: 20, icon: 'grad', cls: 'pin-blue' },
  { id: 'block5', label: 'Block-5 (COE & IT)', x: 42, z: 118, y: 20, icon: 'grad', cls: 'pin-blue' },
  { id: 'block6', label: 'Block-6 (ICE & MPAE)', x: -38, z: 29, y: 20, icon: 'grad', cls: 'pin-blue' },
  { id: 'apj', label: 'APJ Complex', x: -109, z: -132, y: 22, icon: 'grad', cls: 'pin-blue' },
  { id: 'sac', label: 'Student Center & Amphitheater', x: -124, z: -96, y: 16, icon: 'sac', cls: 'pin-pink' },
  { id: 'market', label: 'Stationery & Shopping Complex', x: -65, z: -169, y: 12, icon: 'food', cls: 'pin-pink' },
  { id: 'medical', label: 'Clinic (Medical Centre)', x: 39, z: -98, y: 13, icon: 'med', cls: 'pin-red' },
  { id: 'bh1', label: 'Ramanujan (BH)', x: -345, z: -246, y: 19, icon: 'bed', cls: 'pin-blue' },
  { id: 'bh2', label: 'Bhaskar (BH)', x: -228, z: -202, y: 19, icon: 'bed', cls: 'pin-blue' },
  { id: 'bh3', label: 'Raman (BH)', x: -262, z: -280, y: 19, icon: 'bed', cls: 'pin-blue' },
  { id: 'bh4', label: 'Aryabhata (BH)', x: -305, z: -171, y: 19, icon: 'bed', cls: 'pin-blue' },
  { id: 'gh1', label: 'Saraswati Hostel (GH)', x: 142, z: 366, y: 19, icon: 'bed', cls: 'pin-pink' },
  { id: 'alak', label: 'Alaknanda Hostel (GH)', x: 136, z: 307, y: 18, icon: 'bed', cls: 'pin-pink' },
  { id: 'kaveri', label: 'Kaveri Hostel (GH)', x: 24, z: -326, y: 18, icon: 'bed', cls: 'pin-pink' },
  { id: 'sports', label: 'Sports Ground — Track & Pitch', x: 306, z: 229, y: 10, icon: 'sport', cls: 'pin-green' },
  { id: 'cricket', label: 'Sports Ground — Cricket Field', x: 308, z: 60, y: 10, icon: 'sport', cls: 'pin-green' },
  { id: 'guest', label: 'Guest House', x: -3, z: 296, y: 14, icon: 'admin', cls: 'pin-gold' },
  { id: 'tnp', label: 'TNP (Training & Placement)', x: 135, z: 248, y: 18, icon: 'admin', cls: 'pin-blue' }
];

function makeShape(outer, holes = []) {
  const shape = new THREE.Shape();
  outer.forEach(([x, z], i) => {
    if (i === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  shape.closePath();
  for (const h of holes) {
    if (!h || h.length < 3) continue;
    const path = new THREE.Path();
    h.forEach(([x, z], i) => {
      if (i === 0) path.moveTo(x, -z);
      else path.lineTo(x, -z);
    });
    path.closePath();
    shape.holes.push(path);
  }
  return shape;
}

// Ribbon polyline builder in XZ plane with rounded caps at vertices
function buildRoadGeo(polylines, widthFn, y) {
  const positions = [];
  const addQuad = (ax, az, bx, bz, cx, cz, dx, dz) => {
    positions.push(ax, y, az, bx, y, bz, cx, y, cz, ax, y, az, cx, y, cz, dx, y, dz);
  };
  for (const r of polylines) {
    const hw = widthFn(r) * 0.5;
    const pts = r.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[i + 1];
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;
      const nx = (-dz / len) * hw;
      const nz = (dx / len) * hw;
      // Tiny overlap extension seals miter joints cleanly on curved roads
      const ex = (dx / len) * (hw * 0.35);
      const ez = (dz / len) * (hw * 0.35);
      addQuad(
        x1 - ex + nx, z1 - ez + nz,
        x2 + ex + nx, z2 + ez + nz,
        x2 + ex - nx, z2 + ez - nz,
        x1 - ex - nx, z1 - ez - nz
      );
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function mergeGeos(list) {
  let total = 0;
  for (const g of list) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const norm = new Float32Array(total * 3);
  let off = 0;
  for (const g of list) {
    const src = g.index ? g.toNonIndexed() : g;
    const p = src.attributes.position.array;
    const n = src.attributes.normal.array;
    pos.set(p, off);
    norm.set(n, off);
    off += p.length;
    if (src !== g) src.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  return merged;
}

function pickBuildingColors(b) {
  if (LOW_STAND_IDS.has(b.id)) return { wall: '#6fa4d8', roof: '#9ec7ed', edge: PALETTE.edgeInk };
  switch (b.cat) {
    case 'admin':
    case 'library':
      return { wall: '#3e7ec4', roof: '#76b6f2', edge: PALETTE.edgeInk };
    case 'academic':
    case 'workshop':
      return { wall: '#4687cc', roof: '#7ab6ee', edge: PALETTE.edgeInk };
    case 'hostel':
      return { wall: '#3b73b5', roof: '#6da9e4', edge: PALETTE.edgeInk };
    case 'sac':
    case 'canteen':
      return { wall: '#4a85c4', roof: '#85bef2', edge: PALETTE.edgeInk };
    case 'faculty':
      return { wall: '#4e84bd', roof: '#83b5e3', edge: PALETTE.edgeInk };
    case 'medical':
      return { wall: '#4d97cf', roof: '#9ad0f5', edge: PALETTE.edgeInk };
    default:
      return { wall: '#5e8fc2', roof: '#8eb8e0', edge: '#2a4d75' };
  }
}

function groundStyle(g) {
  const name = (g.name || '').toLowerCase();
  if (name.includes('moksha')) return { color: PALETTE.sand, y: 0.16, kind: 'moksha' };
  switch (g.kind) {
    case 'water': return { color: PALETTE.water, y: 0.24, kind: 'water' };
    case 'pitch_cricket': return { color: PALETTE.cricket, y: 0.20, kind: 'cricket' };
    case 'pitch_soccer': return { color: PALETTE.grassSports, y: 0.16, kind: 'soccer' };
    case 'pitch_tennis': return { color: PALETTE.tennis, y: 0.25, kind: 'tennis' };
    case 'pitch_basketball': return { color: '#6b8ba8', y: 0.25, kind: 'basketball' };
    case 'pitch_volleyball': return { color: '#7fa1b8', y: 0.25, kind: 'volleyball' };
    case 'pitch_kabaddi': return { color: '#d7a972', y: 0.25, kind: 'kabaddi' };
    case 'pitch_handball':
    case 'pitch_cricket_nets':
      return { color: PALETTE.court, y: 0.24, kind: 'court' };
    case 'parking': return { color: PALETTE.parking, y: 0.18, kind: 'parking' };
    case 'sports_centre': return { color: '#75bc7e', y: 0.08, kind: 'sports_centre' };
    case 'garden': return { color: '#6eb878', y: 0.14, kind: 'garden' };
    case 'park': return { color: '#69b374', y: 0.13, kind: 'park' };
    case 'grass': return { color: '#7ec485', y: 0.12, kind: 'grass' };
    default: return { color: PALETTE.grass, y: 0.10, kind: 'grass' };
  }
}

function initMap() {
  const canvas = document.getElementById('map-canvas');
  const labelsLayer = document.getElementById('labels-layer');
  const pinsLayer = document.getElementById('pins-layer');
  const addressBar = document.getElementById('address-bar');
  const addrCodeEl = document.getElementById('addr-code');
  const addrTitleEl = document.getElementById('addr-title');
  const addrSubEl = document.getElementById('addr-sub');
  const addrCloseBtn = document.getElementById('addr-close');
  const searchInput = document.getElementById('search-input');
  const searchResults = document.getElementById('search-results');
  const btn2D = document.getElementById('btn-2d');
  const btnGrid = document.getElementById('btn-grid');
  const btnLabels = document.getElementById('btn-labels');
  const btnTips = document.getElementById('btn-tips');
  const tipsDrawer = document.getElementById('tips-drawer');
  const tipsCloseBtn = document.getElementById('tips-close');
  const tipsFiltersEl = document.getElementById('tips-filters');
  const tipsListEl = document.getElementById('tips-list');
  const errorBox = document.getElementById('error-box');

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (err) {
    errorBox.hidden = false;
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // Sun & buildings are static: bake shadow map ONCE!

  const scene = new THREE.Scene();
  // Clean cool-slate backdrop framing the NSUT campus island without outer clutter
  scene.background = new THREE.Color('#9db4c8');
  scene.fog = new THREE.Fog('#9db4c8', 950, 1750);

  const perspCam = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 2, 3200);
  const orthoCam = new THREE.OrthographicCamera(-400, 400, 300, -300, 10, 3200);
  let is2D = false;
  let saved3D = { yaw: -0.34, pitch: 0.80 };
  const getActiveCamera = () => (is2D ? orthoCam : perspCam);

  // Soft crisp daylight matching the bright 3D pause-map screenshots
  const hemi = new THREE.HemisphereLight('#eef6ff', '#8ea2b8', 0.96);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#ffffff', 0.72);
  sun.position.set(360, 560, 260);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -640;
  sun.shadow.camera.right = 580;
  sun.shadow.camera.top = 660;
  sun.shadow.camera.bottom = -640;
  sun.shadow.camera.near = 100;
  sun.shadow.camera.far = 1500;
  sun.shadow.bias = -0.0006;
  scene.add(sun);

  const fill = new THREE.DirectionalLight('#d8ebff', 0.25);
  fill.position.set(-400, 320, -320);
  scene.add(fill);

  // Procedural textures for lush manicured grass, mowed sports turf, track lanes, courts, sand & parking
  const baseGrassTex = makeTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = PALETTE.campusBaseGrass;
    ctx.fillRect(0, 0, w, h);
    // Subtle diagonal mowed lawn bands + soft organic tonal stipple
    ctx.fillStyle = 'rgba(255,255,255,0.055)';
    for (let i = -h; i < w + h; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0); ctx.lineTo(i + 16, 0); ctx.lineTo(i + 16 - h, h); ctx.lineTo(i - h, h);
      ctx.closePath(); ctx.fill();
    }
    let s = 1337;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(26,74,38,0.06)';
      ctx.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 5, 2 + rnd() * 5);
    }
  }, 0.028, 0.028);

  const lawnTex = makeTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#7ec485';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    for (let y = 0; y < h; y += 32) ctx.fillRect(0, y, w, 16);
    let s = 4242;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(20,70,34,0.05)';
      ctx.fillRect(rnd() * w, rnd() * h, 3, 3);
    }
  }, 0.045, 0.045);

  const sandTex = makeTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = PALETTE.sand;
    ctx.fillRect(0, 0, w, h);
    // Subtle sunlit sandy texture with soft worn earth ripples
    let s = 9001;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 1100; i++) {
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,250,230,0.12)' : 'rgba(166,132,68,0.10)';
      ctx.fillRect(rnd() * w, rnd() * h, 3 + rnd() * 6, 2 + rnd() * 4);
    }
  }, 0.04, 0.04);

  const parkingTex = makeTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = PALETTE.parking;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(241,245,249,0.72)';
    ctx.lineWidth = 2.5;
    for (let x = 16; x < w; x += 24) {
      ctx.beginPath(); ctx.moveTo(x, 6); ctx.lineTo(x, 46); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, 82); ctx.lineTo(x, 122); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(0, 64); ctx.lineTo(w, 64);
    ctx.setLineDash([8, 6]); ctx.stroke();
  }, 0.08, 0.08);

  const footballTex = makeTex(512, 768, (ctx, w, h) => {
    // Alternating lush mowed stadium stripes
    const stripes = 12;
    const sh = h / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#50ad66' : '#5ebb73';
      ctx.fillRect(0, i * sh, w, sh + 1);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 6;
    const padX = 36, padY = 44;
    const fw = w - padX * 2, fh = h - padY * 2;
    ctx.strokeRect(padX, padY, fw, fh);
    // Halfway line & center circle
    ctx.beginPath(); ctx.moveTo(padX, h / 2); ctx.lineTo(w - padX, h / 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(w / 2, h / 2, fw * 0.16, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(w / 2, h / 2, 6, 0, Math.PI * 2); ctx.fill();
    // Penalty boxes & goal boxes
    const penW = fw * 0.54, penH = fh * 0.16;
    const goalW = fw * 0.26, goalH = fh * 0.06;
    ctx.strokeRect((w - penW) / 2, padY, penW, penH);
    ctx.strokeRect((w - penW) / 2, h - padY - penH, penW, penH);
    ctx.strokeRect((w - goalW) / 2, padY, goalW, goalH);
    ctx.strokeRect((w - goalW) / 2, h - padY - goalH, goalW, goalH);
  });

  const cricketTex = makeTex(512, 512, (ctx, w, h) => {
    // Mowed concentric / striped cricket outfield
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#69bd76' : '#77ca83';
      ctx.fillRect(0, (i * h) / 16, w, h / 16 + 1);
    }
    // Crisp white boundary rope & 30-yard fielding circle
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.arc(w / 2, h / 2, w * 0.44, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([10, 8]);
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(w / 2, h / 2, w * 0.23, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    // Central 22-yard pitch + popping creases
    ctx.fillStyle = '#e7cf98';
    ctx.fillRect(w / 2 - 11, h / 2 - 42, 22, 84);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 15, h / 2 - 32); ctx.lineTo(w / 2 + 15, h / 2 - 32);
    ctx.moveTo(w / 2 - 15, h / 2 + 32); ctx.lineTo(w / 2 + 15, h / 2 + 32);
    ctx.stroke();
  });

  const tennisTex = makeTex(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#259d92';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1f877d';
    ctx.fillRect(26, 34, w - 52, h - 68);
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 4.5;
    ctx.strokeRect(26, 34, w - 52, h - 68);
    ctx.strokeRect(50, 34, w - 100, h - 68);
    ctx.beginPath();
    ctx.moveTo(26, h / 2); ctx.lineTo(w - 26, h / 2);
    ctx.moveTo(50, h * 0.28); ctx.lineTo(w - 50, h * 0.28);
    ctx.moveTo(50, h * 0.72); ctx.lineTo(w - 50, h * 0.72);
    ctx.moveTo(w / 2, h * 0.28); ctx.lineTo(w / 2, h * 0.72);
    ctx.stroke();
  });

  const basketballTex = makeTex(256, 448, (ctx, w, h) => {
    ctx.fillStyle = '#5f84a6';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c86f58';
    ctx.fillRect(w * 0.34, 24, w * 0.32, h * 0.19);
    ctx.fillRect(w * 0.34, h - 24 - h * 0.19, w * 0.32, h * 0.19);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 24, w - 36, h - 48);
    ctx.beginPath(); ctx.moveTo(18, h / 2); ctx.lineTo(w - 18, h / 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(w / 2, h / 2, 28, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(w / 2, 24 + 28, 72, 0.12 * Math.PI, 0.88 * Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(w / 2, h - 24 - 28, 72, 1.12 * Math.PI, 1.88 * Math.PI); ctx.stroke();
  });

  const volleyballTex = makeTex(256, 448, (ctx, w, h) => {
    ctx.fillStyle = '#d99a64';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#6893b4';
    ctx.fillRect(0, 0, w, 26); ctx.fillRect(0, h - 26, w, 26);
    ctx.fillRect(0, 0, 24, h); ctx.fillRect(w - 24, 0, 24, h);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 26, w - 48, h - 52);
    ctx.beginPath();
    ctx.moveTo(24, h / 2); ctx.lineTo(w - 24, h / 2);
    ctx.moveTo(24, h * 0.35); ctx.lineTo(w - 24, h * 0.35);
    ctx.moveTo(24, h * 0.65); ctx.lineTo(w - 24, h * 0.65);
    ctx.stroke();
  });

  // Clean architectural diorama backdrop plane (soft blue-slate surround so NSUT stands out)
  const basePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(5200, 5200),
    new THREE.MeshStandardMaterial({ color: '#9db4c8', roughness: 0.98, metalness: 0 })
  );
  basePlane.rotation.x = -Math.PI / 2;
  basePlane.position.y = -3.8;
  basePlane.receiveShadow = true;
  scene.add(basePlane);

  // Raised architectural NSUT campus slab — lush green manicured campus base (no ugly grey voids!)
  const campusSlabGeo = new THREE.ExtrudeGeometry(makeShape(CAMPUS_BOUNDARY), { depth: 3.8, bevelEnabled: false });
  campusSlabGeo.rotateX(-Math.PI / 2);
  const campusMesh = new THREE.Mesh(
    campusSlabGeo,
    [
      new THREE.MeshStandardMaterial({ map: baseGrassTex, roughness: 0.94, metalness: 0 }),
      new THREE.MeshStandardMaterial({ color: '#5b7367', roughness: 0.92, metalness: 0 })
    ]
  );
  campusMesh.position.y = -3.76;
  campusMesh.receiveShadow = true;
  scene.add(campusMesh);

  // Crisp subtle paved plaza pads directly under dense building clusters (academic core, hostels, SAC/APJ, Gate 1)
  const plazaMat = new THREE.MeshStandardMaterial({ color: PALETTE.campusPlaza, roughness: 0.94, metalness: 0 });
  const plazaZones = [
    // Academic core & Central Fountain plaza
    [[-132, 134], [-115, 76], [-58, 12], [18, 2], [122, 26], [116, 78], [64, 152], [-44, 182], [-128, 154]],
    // APJ + SAC + Shopping Complex paved quad
    [[-168, -110], [-146, -168], [-22, -186], [-18, -118], [-110, -78]],
    // Boys' Hostels courtyard apron
    [[-404, -330], [-238, -322], [-194, -196], [-322, -148], [-398, -242]]
  ];
  for (const pts of plazaZones) {
    const pGeo = new THREE.ShapeGeometry(makeShape(pts));
    pGeo.rotateX(-Math.PI / 2);
    const pm = new THREE.Mesh(pGeo, plazaMat);
    pm.position.y = 0.06;
    pm.receiveShadow = true;
    scene.add(pm);
  }

  const campusEdgePts = CAMPUS_BOUNDARY.map(([x, z]) => new THREE.Vector3(x, 0.55, z));
  campusEdgePts.push(campusEdgePts[0].clone());
  scene.add(new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(campusEdgePts),
    new THREE.LineBasicMaterial({ color: PALETTE.edgeInk })
  ));

  // Grounds: manicured lawns, sandy Moksha Ground, textured sports fields & courts, parking, water
  const waterGlowMat = new THREE.MeshBasicMaterial({ color: PALETTE.waterShallow });
  for (const g of EXACT_GROUNDS) {
    if (!g.pts || g.pts.length < 3) continue;
    const st = groundStyle(g);
    const geo = new THREE.ShapeGeometry(makeShape(g.pts));
    geo.rotateX(-Math.PI / 2);

    let mat;
    if (st.kind === 'moksha') {
      mat = new THREE.MeshStandardMaterial({ map: sandTex, roughness: 0.96, metalness: 0 });
    } else if (st.kind === 'parking') {
      mat = new THREE.MeshStandardMaterial({ map: parkingTex, roughness: 0.93, metalness: 0 });
    } else if (st.kind === 'grass' || st.kind === 'park' || st.kind === 'garden' || st.kind === 'sports_centre') {
      mat = new THREE.MeshStandardMaterial({ map: lawnTex, color: st.color, roughness: 0.95, metalness: 0 });
    } else {
      mat = new THREE.MeshStandardMaterial({ color: st.color, roughness: 0.93, metalness: 0 });
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = st.y;
    mesh.receiveShadow = true;
    scene.add(mesh);

    // Subtle crisp border around manicured gardens & Moksha Ground
    if (st.kind === 'garden' || st.kind === 'moksha') {
      scene.add(new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(g.pts.map(([x, z]) => new THREE.Vector3(x, st.y + 0.05, z))),
        new THREE.LineBasicMaterial({ color: st.kind === 'moksha' ? '#c8ae68' : '#4a8d56', transparent: true, opacity: 0.7 })
      ));
    }

    if (st.kind === 'water') {
      const edgeLine = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(g.pts.map(([x, z]) => new THREE.Vector3(x, st.y + 0.06, z))),
        new THREE.LineBasicMaterial({ color: '#c8f1fa' })
      );
      scene.add(edgeLine);
      if (g.name === 'Pond') {
        const ring = new THREE.Mesh(new THREE.RingGeometry(10, 15, 24), waterGlowMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(g.cx, st.y + 0.04, g.cz);
        scene.add(ring);
      }
    } else if (st.kind === 'soccer') {
      // Single unified Group so red 8-lane track, white lanes, oval infield, football pitch & goalposts align 100%
      const trackGroup = new THREE.Group();
      trackGroup.position.set(g.cx + 2, 0, g.cz);
      trackGroup.rotation.y = -0.18;

      const rx = 38.5, rz = 60.5, innerRx = rx - 8.5, innerRz = rz - 8.5;
      const trackShape = new THREE.Shape();
      trackShape.absellipse(0, 0, rx, rz, 0, Math.PI * 2, false, 0);
      const hole = new THREE.Path();
      hole.absellipse(0, 0, innerRx, innerRz, 0, Math.PI * 2, true, 0);
      trackShape.holes.push(hole);
      const tGeo = new THREE.ShapeGeometry(trackShape, 56);
      tGeo.rotateX(-Math.PI / 2);
      const tMesh = new THREE.Mesh(tGeo, new THREE.MeshStandardMaterial({ color: PALETTE.track, roughness: 0.90, metalness: 0 }));
      tMesh.position.y = 0.25;
      tMesh.receiveShadow = true;
      trackGroup.add(tMesh);

      // Crisp concentric white lane lines on the running track (hex color avoids THREE.Color alpha warning)
      const laneMat = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.72 });
      for (const frac of [0.04, 0.35, 0.66, 0.96]) {
        const lrX = innerRx + frac * 8.5;
        const lrZ = innerRz + frac * 8.5;
        const lPts = [];
        for (let k = 0; k <= 56; k++) {
          const a = (k / 56) * Math.PI * 2;
          lPts.push(new THREE.Vector3(Math.cos(a) * lrX, 0.28, Math.sin(a) * lrZ));
        }
        trackGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(lPts), laneMat));
      }

      // Clean oval emerald infield matching the track's inner curve exactly
      const infieldShape = new THREE.Shape();
      infieldShape.absellipse(0, 0, innerRx + 0.2, innerRz + 0.2, 0, Math.PI * 2, false, 0);
      const infieldGeo = new THREE.ShapeGeometry(infieldShape, 56);
      infieldGeo.rotateX(-Math.PI / 2);
      const infield = new THREE.Mesh(infieldGeo, new THREE.MeshStandardMaterial({ color: '#54b26a', roughness: 0.92, metalness: 0 }));
      infield.position.y = 0.27;
      infield.receiveShadow = true;
      trackGroup.add(infield);

      // Striped emerald Football Pitch fitted cleanly inside the oval infield
      const pitchPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(44, 74),
        new THREE.MeshStandardMaterial({ map: footballTex, roughness: 0.92, metalness: 0 })
      );
      pitchPlane.rotation.x = -Math.PI / 2;
      pitchPlane.position.y = 0.31;
      pitchPlane.receiveShadow = true;
      trackGroup.add(pitchPlane);

      const goalMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 });
      for (const side of [-1, 1]) {
        const gp = new THREE.Group();
        const bar = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.35, 0.35), goalMat);
        bar.position.y = 2.6;
        const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.6, 0.35), goalMat);
        p1.position.set(-3.45, 1.3, 0);
        const p2 = p1.clone();
        p2.position.x = 3.45;
        gp.add(bar, p1, p2);
        gp.position.set(0, 0.31, side * 34);
        trackGroup.add(gp);
      }
      scene.add(trackGroup);

      // 4 crisp corner stadium floodlight masts (well outside track & stands)
      const mastMat = new THREE.MeshStandardMaterial({ color: '#425870', roughness: 0.5, metalness: 0.5 });
      const headMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
      [[350, 178], [358, 282], [274, 294], [344, 232]].forEach(([mx, mz]) => {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.58, 20, 8), mastMat);
        mast.position.set(mx, 10, mz);
        mast.castShadow = true;
        scene.add(mast);
        const head = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.4, 1.2), headMat);
        head.position.set(mx, 20.2, mz);
        head.lookAt(g.cx, 0, g.cz);
        scene.add(head);
      });
    } else if (st.kind === 'cricket') {
      // Mowed striped Cricket Oval overlay with 30-yard circle, boundary rope & 22-yard pitch
      const oval = new THREE.Mesh(
        new THREE.CircleGeometry(57, 48),
        new THREE.MeshStandardMaterial({ map: cricketTex, roughness: 0.92, metalness: 0 })
      );
      oval.rotation.x = -Math.PI / 2;
      oval.position.set(g.cx, st.y + 0.04, g.cz);
      oval.receiveShadow = true;
      scene.add(oval);

      // White boundary sight screens at north & south ends
      const screenMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.7 });
      for (const sz of [-58, 58]) {
        const sc = new THREE.Mesh(new THREE.BoxGeometry(11, 3.6, 0.6), screenMat);
        sc.position.set(g.cx, 1.9, g.cz + sz);
        sc.castShadow = true;
        scene.add(sc);
      }
    } else if (st.kind === 'tennis' || st.kind === 'basketball' || st.kind === 'volleyball') {
      const r = orientedRect(g.pts);
      const tex = st.kind === 'tennis' ? tennisTex : st.kind === 'basketball' ? basketballTex : volleyballTex;
      // Orient plane so long axis matches texture height
      const swap = r.w > r.d;
      const pw = swap ? r.d : r.w;
      const pd = swap ? r.w : r.d;
      const courtPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(pw * 0.96, pd * 0.96),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.90, metalness: 0 })
      );
      courtPlane.rotation.x = -Math.PI / 2;
      courtPlane.rotation.z = swap ? -(r.rotY + Math.PI / 2) : -r.rotY;
      courtPlane.position.set(r.cx, st.y + 0.04, r.cz);
      courtPlane.receiveShadow = true;
      scene.add(courtPlane);

      if (st.kind === 'tennis' || st.kind === 'volleyball') {
        const net = new THREE.Mesh(
          new THREE.BoxGeometry(pw * 0.78, 1.15, 0.25),
          new THREE.MeshBasicMaterial({ color: '#ffffff' })
        );
        net.position.set(r.cx, st.y + 0.62, r.cz);
        net.rotation.y = swap ? r.rotY + Math.PI / 2 : r.rotY;
        scene.add(net);
      } else if (st.kind === 'basketball') {
        // Basketball hoop posts + backboards at both ends
        const hoopMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.45 });
        const rimMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
        const ang = swap ? r.rotY + Math.PI / 2 : r.rotY;
        for (const end of [-1, 1]) {
          const hg = new THREE.Group();
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 3.4, 6), hoopMat);
          pole.position.y = 1.7;
          const board = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.1, 0.12), hoopMat);
          board.position.set(0, 3.1, -end * 0.45);
          const rim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.06, 6, 12), rimMat);
          rim.rotation.x = Math.PI / 2;
          rim.position.set(0, 2.85, -end * 0.85);
          hg.add(pole, board, rim);
          const dist = pd * 0.42;
          hg.position.set(r.cx + Math.sin(ang) * end * dist, st.y, r.cz + Math.cos(ang) * end * dist);
          hg.rotation.y = ang;
          scene.add(hg);
        }
      }
    }
  }

  // Exact campus road network: clean Azad Hind Fauj Marg (no stray stubs!) + exact OSM campus roads + missing gate/forecourt links
  const highways = EXACT_ROADS
    .filter((r) => r.name === 'Azad Hind Fauj Marg')
    .map((r) => ({ ...r, pts: r.pts.filter(([, z]) => z >= -540 && z <= 525) }))
    .filter((r) => r.pts.length >= 2);

  // Clean internal campus service roads (keep vertices inside campus or within 18m of gates) + exact missing connectors
  const extraCampusStreets = [
    // Main Gate (Gate 1) driveway connecting Azad Hind Fauj Marg straight into campus ring road
    { w: 7.4, pts: [[-312, 260], [-288, 256], [-274, 250]] },
    // North Gate (Gate 2) driveway connecting Azad Hind Fauj Marg straight into hostel spine
    { w: 6.4, pts: [[-462, -267], [-446, -263], [-428, -258]] },
    // Flag Roundabout ceremonial drive straight into Admin Block's big open entrance plaza
    { w: 7.2, pts: [[-162, 122], [-142, 114], [-126, 108]] },
    // Connecting boulevard from Flag/Admin north along Moksha Ground -> Student Center / APJ / Smart Block
    { w: 6.0, pts: [[-158, 104], [-172, 62], [-194, 4], [-182, -52], [-152, -74], [-110, -76]] },
    // Workshop / Clinic / F.Tech / Library north-south avenue
    { w: 6.0, pts: [[28, -210], [45, -146], [56, -98], [58, -56], [62, 12]] },
    // Connected northern loop road (links NW U16 road around the west side straight into North Pond road!)
    { w: 5.4, pts: [[-148, -310], [-164, -352], [-168, -408], [-148, -444], [-102, -456], [-48, -460]] }
  ];

  const streets = [
    ...EXACT_ROADS
      .filter((r) => r.in === 1 && ['tertiary', 'unclassified', 'residential', 'service', 'living_street'].includes(r.hw))
      .map((r) => ({ ...r, w: r.name && /main/i.test(r.name) ? 7.2 : Math.max(5.2, r.w) })),
    ...extraCampusStreets
  ];
  const footpaths = EXACT_ROADS.filter((r) => r.in === 1 && ['footway', 'path', 'steps', 'pedestrian', 'cycleway'].includes(r.hw));

  if (streets.length) {
    scene.add(new THREE.Mesh(
      buildRoadGeo(streets, (r) => r.w + 1.4, 0.32),
      new THREE.MeshBasicMaterial({ color: PALETTE.roadEdge })
    ));
    scene.add(new THREE.Mesh(
      buildRoadGeo(streets, (r) => r.w, 0.36),
      new THREE.MeshBasicMaterial({ color: PALETTE.roadWhite })
    ));
  }

  if (footpaths.length) {
    scene.add(new THREE.Mesh(
      buildRoadGeo(footpaths, (r) => Math.max(1.8, r.w * 0.85), 0.39),
      new THREE.MeshBasicMaterial({ color: PALETTE.footway })
    ));
  }

  // Witch's Lane (Haunted Lane) — subtle highlighted dashed route overlay along the full Sports Complex perimeter loop road!
  if (WITCHES_LANE_LOOP.length >= 2) {
    scene.add(new THREE.Mesh(
      buildRoadGeo([{ w: 5.8, pts: WITCHES_LANE_LOOP }], () => 5.6, 0.40),
      new THREE.MeshBasicMaterial({ color: '#7c3aed', transparent: true, opacity: 0.24, depthWrite: false })
    ));
    const lanePts = WITCHES_LANE_LOOP.map(([x, z]) => new THREE.Vector3(x, 0.48, z));
    const laneGeo = new THREE.BufferGeometry().setFromPoints(lanePts);
    const laneLine = new THREE.Line(
      laneGeo,
      new THREE.LineDashedMaterial({ color: '#a855f7', dashSize: 6, gapSize: 4 })
    );
    laneLine.computeLineDistances();
    scene.add(laneLine);
  }

  if (highways.length) {
    scene.add(new THREE.Mesh(
      buildRoadGeo(highways, (r) => Math.max(14, r.w + 4.5), 0.42),
      new THREE.MeshBasicMaterial({ color: PALETTE.highwayBorder })
    ));
    scene.add(new THREE.Mesh(
      buildRoadGeo(highways, (r) => Math.max(11.5, r.w + 1.5), 0.46),
      new THREE.MeshBasicMaterial({ color: PALETTE.highwayYellow })
    ));
    scene.add(new THREE.Mesh(
      buildRoadGeo(highways, () => 0.9, 0.50),
      new THREE.MeshBasicMaterial({ color: PALETTE.highwayDivider })
    ));
  }

  // Real perimeter wall segments rendered in 1 single InstancedMesh draw call (instead of 120+ individual Meshes!)
  const wallSegs = [];
  for (const w of EXACT_WALLS) {
    if (!w.pts || w.pts.length < 2) continue;
    for (let i = 0; i < w.pts.length - 1; i++) {
      const [x1, z1] = w.pts[i], [x2, z2] = w.pts[i + 1];
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 0.5) continue;
      wallSegs.push([(x1 + x2) * 0.5, (z1 + z2) * 0.5, len, -Math.atan2(z2 - z1, x2 - x1)]);
    }
  }
  if (wallSegs.length) {
    const wallInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 2.8, 0.85),
      new THREE.MeshLambertMaterial({ color: '#6b85a1' }),
      wallSegs.length
    );
    wallInst.castShadow = true;
    wallInst.receiveShadow = true;
    const dWall = new THREE.Object3D();
    wallSegs.forEach(([x, z, len, ry], i) => {
      dWall.position.set(x, 1.4, z);
      dWall.rotation.set(0, ry, 0);
      dWall.scale.set(len, 1, 1);
      dWall.updateMatrix();
      wallInst.setMatrixAt(i, dWall.matrix);
    });
    scene.add(wallInst);
  }
  void CONTEXT_BUILDINGS;

  // Distinct architectural facade & roof textures per building type (zero generalized flat boxes!)
  function makeFacadeTex(baseHex, winHex, ledgeHex, style = 'academic') {
    return makeTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      const fh = h / 4;
      if (style === 'admin') {
        // Formal vertical pilasters + tall ceremonial double-height glass bays + cream cornices
        for (let f = 0; f < 4; f++) {
          const y = f * fh;
          ctx.fillStyle = ledgeHex;
          ctx.fillRect(0, y, w, 5);
          for (let x = 6; x < w - 4; x += 24) {
            ctx.fillStyle = winHex;
            ctx.fillRect(x, y + 7, 14, fh - 10);
            ctx.fillStyle = 'rgba(219, 234, 254, 0.28)';
            ctx.fillRect(x + 2, y + 9, 4, fh - 14);
          }
          // Vertical classical pilasters
          ctx.fillStyle = 'rgba(226, 238, 250, 0.35)';
          for (let x = 0; x < w; x += 24) ctx.fillRect(x, y + 5, 4, fh - 5);
        }
      } else if (style === 'hostel') {
        // Deep horizontal balcony/corridor galleries + vertical divider fins
        for (let f = 0; f < 4; f++) {
          const y = f * fh;
          ctx.fillStyle = ledgeHex;
          ctx.fillRect(0, y, w, 5);
          ctx.fillStyle = winHex;
          ctx.fillRect(0, y + 6, w, fh - 14);
          // Balcony railing bar
          ctx.fillStyle = '#a8ccf0';
          ctx.fillRect(0, y + fh - 9, w, 4);
          ctx.fillStyle = baseHex;
          for (let x = 0; x < w; x += 22) ctx.fillRect(x, y + 5, 4, fh - 5);
        }
      } else if (style === 'library') {
        // Sleek horizontal curtain-wall glazing + bright teal-silver aluminum louvers
        for (let f = 0; f < 4; f++) {
          const y = f * fh;
          ctx.fillStyle = winHex;
          ctx.fillRect(0, y + 4, w, fh - 7);
          ctx.fillStyle = 'rgba(186, 230, 253, 0.30)';
          for (let x = 4; x < w; x += 16) ctx.fillRect(x, y + 5, 2, fh - 9);
          ctx.fillStyle = ledgeHex;
          ctx.fillRect(0, y, w, 5);
        }
      } else {
        // Academic & faculty rhythmic window bays + concrete sun-breakers
        for (let f = 0; f < 4; f++) {
          const y = f * fh;
          ctx.fillStyle = ledgeHex;
          ctx.fillRect(0, y, w, 4);
          for (let x = 5; x < w - 4; x += 20) {
            ctx.fillStyle = winHex;
            ctx.fillRect(x, y + 7, 13, fh - 12);
            ctx.fillStyle = 'rgba(191, 219, 254, 0.22)';
            ctx.fillRect(x + 1, y + 8, 11, 3);
          }
        }
      }
    }, 0.085, 0.085);
  }

  const metalRoofTex = makeTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#99c4ea';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 12) {
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(x, 0, 3, h);
      ctx.fillStyle = 'rgba(28,59,99,0.16)';
      ctx.fillRect(x + 3, 0, 2, h);
    }
  }, 0.09, 0.09);

  const concreteRoofTex = makeTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#87bcf0';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(28,59,99,0.12)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < w; i += 32) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
    }
  }, 0.055, 0.055);

  const facadeTexAdmin = makeFacadeTex('#3b78bd', '#16385e', '#d6e6f7', 'admin');
  const facadeTexAcademic = makeFacadeTex('#4687cc', '#1f4a7a', '#7ab3e6', 'academic');
  const facadeTexHostel = makeFacadeTex('#3b73b5', '#17375e', '#6ea2d6', 'hostel');
  const facadeTexLibrary = makeFacadeTex('#3474b8', '#144c69', '#8ce0d8', 'library');
  const facadeTexFaculty = makeFacadeTex('#4e84bd', '#254a73', '#8ab4dc', 'academic');

  // ALL 94 real NSUT campus buildings — shared material cache + merged edges/parapets/courtyards for 3.5x fewer draw calls!
  const pickMeshes = [];
  const edgeMat = new THREE.LineBasicMaterial({ color: PALETTE.edgeInk, transparent: true, opacity: 0.85 });
  const parapetMat = new THREE.LineBasicMaterial({ color: '#d9ebfc', transparent: true, opacity: 0.85 });
  const courtyardMat = new THREE.MeshLambertMaterial({ map: lawnTex, color: '#78c280' });
  const standCanopyMat = new THREE.MeshLambertMaterial({ color: '#e2ecf5' });

  const wallMatCache = new Map();
  const roofMatCache = new Map();
  const getWallMat = (key, tex, color) => {
    if (!wallMatCache.has(key)) {
      wallMatCache.set(key, tex
        ? new THREE.MeshLambertMaterial({ map: tex })
        : new THREE.MeshLambertMaterial({ color }));
    }
    return wallMatCache.get(key);
  };
  const getRoofMat = (key, opts) => {
    if (!roofMatCache.has(key)) roofMatCache.set(key, new THREE.MeshLambertMaterial(opts));
    return roofMatCache.get(key);
  };

  const mergedEdgeCoords = [];
  const mergedParapetCoords = [];
  const courtyardGeos = [];

  for (const b of ENRICHED_BUILDINGS) {
    if (!b.outer || b.outer.length < 3) continue;
    // Bespoke landmark models (Admin Block open entrance, Nursery Polyhouses/Shade-Net, Mother Dairy & Safal) built below!
    if (BESPOKE_BUILDING_IDS.has(b.id)) continue;
    const isStand = LOW_STAND_IDS.has(b.id);
    const height = isStand ? 4.4 : b.h;
    const pal = pickBuildingColors(b);
    let geo;
    try {
      geo = new THREE.ExtrudeGeometry(makeShape(b.outer, b.holes || []), { depth: height, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
    } catch (_) {
      continue;
    }

    const wallKey = isStand || height < 6.5 ? `solid_${pal.wall}`
      : b.cat === 'hostel' ? 'tex_hostel'
      : b.cat === 'faculty' ? 'tex_faculty'
      : 'tex_academic';
    const wallTex = wallKey === 'tex_hostel' ? facadeTexHostel
      : wallKey === 'tex_faculty' ? facadeTexFaculty
      : wallKey === 'tex_academic' ? facadeTexAcademic : null;
    const wallMat = getWallMat(wallKey, wallTex, pal.wall);

    let roofMat;
    if (b.id === 'w952148762' || b.id === 'w952148764') {
      roofMat = getRoofMat('roof_metal', { map: metalRoofTex });
    } else if (b.id === 'w952398080') {
      roofMat = getRoofMat('roof_guest', { color: '#d8836a' });
    } else if (b.id === 'w952398107' || b.id === 'w1159647801' || b.id === 'w1177634920') {
      roofMat = getRoofMat('roof_white', { color: '#eef4fa' });
    } else if (height >= 12) {
      roofMat = getRoofMat(`roof_conc_${pal.roof}`, { map: concreteRoofTex, color: pal.roof });
    } else {
      roofMat = getRoofMat(`roof_flat_${pal.roof}`, { color: pal.roof });
    }

    const mesh = new THREE.Mesh(geo, [roofMat, wallMat]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { id: b.id, name: b.info.name, short: b.info.short, cx: b.cx, cz: b.cz };
    scene.add(mesh);
    pickMeshes.push(mesh);

    // Collect crisp ink edges into 1 single batched LineSegments geometry
    const eg = new THREE.EdgesGeometry(geo, 24);
    const ep = eg.attributes.position.array;
    for (let i = 0; i < ep.length; i += 3) mergedEdgeCoords.push(ep[i], ep[i + 1] + 0.02, ep[i + 2]);
    eg.dispose();

    // Collect rooftop parapet coping trim into 1 single batched LineSegments geometry
    if (!isStand && height >= 10) {
      const py = height + 0.55;
      for (let i = 0; i < b.outer.length; i++) {
        const a = b.outer[i], c = b.outer[(i + 1) % b.outer.length];
        mergedParapetCoords.push(a[0], py, a[1], c[0], py, c[1]);
      }
    }

    // Collect green landscaped courtyards into 1 single merged Mesh
    if (b.holes && b.holes.length) {
      for (const hole of b.holes) {
        if (!hole || hole.length < 3) continue;
        const hGeo = new THREE.ShapeGeometry(makeShape(hole));
        hGeo.rotateX(-Math.PI / 2);
        courtyardGeos.push(hGeo);
      }
    }

    // Pitched canopy over the 4 Sports Complex spectator stands
    if (isStand) {
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(5, (b.b[2] - b.b[0]) * 0.72), 0.5, Math.max(8, (b.b[3] - b.b[1]) * 0.88)),
        standCanopyMat
      );
      canopy.position.set(b.cx, height + 1.4, b.cz);
      canopy.castShadow = true;
      scene.add(canopy);
    }
  }

  if (mergedEdgeCoords.length) {
    const allEdgesGeo = new THREE.BufferGeometry();
    allEdgesGeo.setAttribute('position', new THREE.Float32BufferAttribute(mergedEdgeCoords, 3));
    scene.add(new THREE.LineSegments(allEdgesGeo, edgeMat));
  }
  if (mergedParapetCoords.length) {
    const allParapetGeo = new THREE.BufferGeometry();
    allParapetGeo.setAttribute('position', new THREE.Float32BufferAttribute(mergedParapetCoords, 3));
    scene.add(new THREE.LineSegments(allParapetGeo, parapetMat));
  }
  if (courtyardGeos.length) {
    // Merge all courtyard turf cutouts into 1 draw call (preserve UVs via BufferGeometry attributes)
    let totalV = 0;
    const nonIdx = courtyardGeos.map((g) => {
      if (g.index) {
        const ng = g.toNonIndexed();
        g.dispose();
        totalV += ng.attributes.position.count;
        return ng;
      }
      totalV += g.attributes.position.count;
      return g;
    });
    const cPos = new Float32Array(totalV * 3);
    const cNorm = new Float32Array(totalV * 3);
    const cUv = new Float32Array(totalV * 2);
    let po = 0, uo = 0;
    for (const g of nonIdx) {
      cPos.set(g.attributes.position.array, po);
      cNorm.set(g.attributes.normal.array, po);
      cUv.set(g.attributes.uv.array, uo);
      po += g.attributes.position.array.length;
      uo += g.attributes.uv.array.length;
      g.dispose();
    }
    const mergedCourtyards = new THREE.BufferGeometry();
    mergedCourtyards.setAttribute('position', new THREE.BufferAttribute(cPos, 3));
    mergedCourtyards.setAttribute('normal', new THREE.BufferAttribute(cNorm, 3));
    mergedCourtyards.setAttribute('uv', new THREE.BufferAttribute(cUv, 2));
    const cm = new THREE.Mesh(mergedCourtyards, courtyardMat);
    cm.position.y = 0.19;
    cm.receiveShadow = true;
    scene.add(cm);
  }

  // ---- BESPOKE HERO ARCHITECTURAL DETAILS (Exact-Footprint Admin Block, Central Library, APJ, SAC, Workshop, Medical, Guest House, Nescafé) ----

  // 1. ADMINISTRATIVE BLOCK (w352511730) — EXACT 49-pt OSM footprint (curved west facade + twin rear cylindrical drums)
  //    with the iconic REAL wide open see-through ground/first-floor breezeway, grand entrance steps, white cylindrical
  //    portico columns, Science & Engineering relief mural above the portal, sky-cutout parapet frames, rear cantilevered
  //    balcony, and 3 rooftop translucent vaulted skylights (NO fake clock tower!).
  const creamMat = new THREE.MeshStandardMaterial({ color: '#eef3f8', roughness: 0.76 });
  const plazaStoneMat = new THREE.MeshStandardMaterial({ color: '#d8e1ea', roughness: 0.85 });
  const adminWallMat = new THREE.MeshStandardMaterial({ map: facadeTexAdmin, roughness: 0.80, metalness: 0.08 });
  const adminRoofMat = new THREE.MeshStandardMaterial({ map: concreteRoofTex, color: '#76b6f2', roughness: 0.84 });
  const adminDarkMat = new THREE.MeshStandardMaterial({ color: '#275587', roughness: 0.75 });
  const glassAtriumMat = new THREE.MeshStandardMaterial({ color: '#1b537a', roughness: 0.22, metalness: 0.45 });
  const skylightMat = new THREE.MeshStandardMaterial({ color: '#cbe6fa', roughness: 0.42, metalness: 0.18 });

  const adminOsm = ENRICHED_BUILDINGS.find((b) => b.id === 'w352511730');
  if (adminOsm && adminOsm.outer && adminOsm.outer.length >= 3) {
    const adminMeta = { id: 'w352511730', name: adminOsm.info.name, short: adminOsm.info.short, cx: adminOsm.cx, cz: adminOsm.cz };
    const portalH = 7.6; // tall double-height open see-through entrance breezeway
    const totalH = 15.8; // real 3-4 storey height matching Block-4/5/6

    // Breezeway centerline from Flag Roundabout side (-133.2, 113.8) straight through to Central Fountain side (-101.2, 105.2)
    // Unit normal pointing South-ish perpendicular to breezeway axis: (nx, nz) = (0.260, 0.966)
    const pCx = -117.2, pCz = 109.5;
    const nx = 0.260, nz = 0.966;
    const halfGap = 8.4; // ~16.8m wide grand open see-through entrance passage!
    const cMid = -(nx * pCx + nz * pCz);

    // Lower North Wing & Lower South Wing clipped cleanly from the EXACT 49-pt OSM polygon (preserving curved west wall & rear drums!)
    const lowerNorthPoly = clipPolyHalfPlane(adminOsm.outer, -nx, -nz, -cMid - halfGap);
    const lowerSouthPoly = clipPolyHalfPlane(adminOsm.outer, nx, nz, cMid - halfGap);
    for (const wingPoly of [lowerNorthPoly, lowerSouthPoly]) {
      if (wingPoly.length < 3) continue;
      const wGeo = new THREE.ExtrudeGeometry(makeShape(wingPoly), { depth: portalH, bevelEnabled: false });
      wGeo.rotateX(-Math.PI / 2);
      const wMesh = new THREE.Mesh(wGeo, [adminRoofMat, adminWallMat]);
      wMesh.castShadow = true;
      wMesh.receiveShadow = true;
      wMesh.userData = adminMeta;
      scene.add(wMesh);
      pickMeshes.push(wMesh);
      const wEdge = new THREE.LineSegments(new THREE.EdgesGeometry(wGeo, 24), edgeMat);
      wEdge.position.y = 0.02;
      scene.add(wEdge);
    }

    // Upper Bridge & Main Floor Volume (y = portalH .. totalH) using the FULL exact 49-pt OSM polygon!
    const upperGeo = new THREE.ExtrudeGeometry(makeShape(adminOsm.outer), { depth: totalH - portalH, bevelEnabled: false });
    upperGeo.rotateX(-Math.PI / 2);
    const upperMesh = new THREE.Mesh(upperGeo, [adminRoofMat, adminWallMat]);
    upperMesh.position.y = portalH;
    upperMesh.castShadow = true;
    upperMesh.receiveShadow = true;
    upperMesh.userData = adminMeta;
    scene.add(upperMesh);
    pickMeshes.push(upperMesh);
    const upperEdge = new THREE.LineSegments(new THREE.EdgesGeometry(upperGeo, 24), edgeMat);
    upperEdge.position.y = portalH + 0.02;
    scene.add(upperEdge);

    // Crisp white rooftop parapet coping rim matching Block-4/5/6 exactly
    const adminParapet = adminOsm.outer.map(([x, z]) => new THREE.Vector3(x, totalH + 0.55, z));
    adminParapet.push(adminParapet[0].clone());
    scene.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(adminParapet),
      new THREE.LineBasicMaterial({ color: '#d9ebfc', transparent: true, opacity: 0.90 })
    ));

    // Local architectural accent group aligned with Admin Block's exact breezeway axis (-15° / rotY = +0.262)
    const adminAcc = new THREE.Group();
    adminAcc.position.set(pCx, 0, pCz);
    adminAcc.rotation.y = 0.262;

    // 1) Wide granite open-air breezeway floor + stepped ceremonial entrance stairs facing Flag Roundabout
    const floorPad = new THREE.Mesh(new THREE.BoxGeometry(36, 0.45, 18.2), plazaStoneMat);
    floorPad.position.set(-1, 0.28, 0);
    floorPad.receiveShadow = true;
    adminAcc.add(floorPad);
    for (let st = 0; st < 4; st++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22 + st * 0.16, 17.6 - st * 0.4), creamMat);
      step.position.set(-19.5 + st * 1.15, 0.18 + st * 0.12, 0);
      step.receiveShadow = true;
      adminAcc.add(step);
    }

    // 2) 8 Tall White Cylindrical Portico Columns lining both sides of the open see-through breezeway (ref_admin_front.jpg!)
    for (const sz of [-7.4, 7.4]) {
      for (const sx of [-15.2, -9.2, -2.5, 4.5, 11.2]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.56, portalH, 10), creamMat);
        col.position.set(sx, portalH * 0.5, sz);
        col.castShadow = true;
        adminAcc.add(col);
      }
    }

    // 3) Mid-height recessed sky-bridge walkway inside the breezeway (visible straight through ref_admin_front.jpg!)
    const innerBridge = new THREE.Mesh(new THREE.BoxGeometry(5.5, 1.35, 17.2), creamMat);
    innerBridge.position.set(2.5, 4.6, 0);
    adminAcc.add(innerBridge);

    // 4) Iconic Front Science & Engineering Relief Mural Panel above the open entrance portal (ref_admin_front.jpg!)
    const muralTex = makeTex(256, 128, (ctx, w, h) => {
      // Sky-blue ceramic mural backdrop with stylized Ashoka Chakra, golden rocket, satellite & atom emblem
      const grd = ctx.createLinearGradient(0, 0, w, h);
      grd.addColorStop(0, '#bae6fd');
      grd.addColorStop(1, '#7dd3fc');
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#c88c66';
      ctx.fillRect(8, 36, w - 16, h - 46);
      // Central golden wheel / Ashoka Chakra motif
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(w * 0.46, h * 0.52, 34, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(w * 0.46, h * 0.52);
        ctx.lineTo(w * 0.46 + Math.cos(a) * 32, h * 0.52 + Math.sin(a) * 32);
        ctx.lineWidth = 2.5; ctx.stroke();
      }
      // Golden rocket diagonally right-up + white dish & atom
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath(); ctx.ellipse(w * 0.65, h * 0.36, 28, 9, -0.45, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath(); ctx.arc(w * 0.68, h * 0.72, 18, 0, Math.PI); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(w * 0.84, h * 0.54, 14, 6, 0.6, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(w * 0.84, h * 0.54, 14, 6, -0.6, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#1c3b63'; ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, w - 4, h - 4);
    });
    const muralPanel = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 6.2, 14.5),
      new THREE.MeshStandardMaterial({ map: muralTex, roughness: 0.62 })
    );
    muralPanel.position.set(-16.9, 11.9, 0);
    adminAcc.add(muralPanel);

    // Subtle open parapet cutout accents flanking the front mural (ref_admin_front.jpg!)
    for (const sz of [-13.5, 13.5]) {
      const recess = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.2, 8.2), adminDarkMat);
      recess.position.set(-16.6, 13.4, sz);
      adminAcc.add(recess);
    }

    // 5) Rear cantilevered balcony facing Central Fountain between the two rounded drums (ref_admin_full.jpg!)
    const rearBalc = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.1, 14.2), creamMat);
    rearBalc.position.set(16.6, 8.2, 0);
    rearBalc.castShadow = true;
    const rearWin = new THREE.Mesh(new THREE.BoxGeometry(0.8, 3.2, 12.6), glassAtriumMat);
    rearWin.position.set(15.7, 10.6, 0);
    const rearVisor = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.75, 14.2), adminDarkMat);
    rearVisor.position.set(16.5, 13.6, 0);
    adminAcc.add(rearBalc, rearWin, rearVisor);

    // 6) 3 Real Rooftop Translucent Vaulted Skylight Sheds (exact match to 19z satellite crop_admin_19z.png!)
    [
      { x: -1.5, z: -7.5, w: 18, d: 5.2 },
      { x: 0.5, z: 1.8, w: 20, d: 6.0 },
      { x: 2.0, z: 13.5, w: 16, d: 5.0 }
    ].forEach((sk) => {
      const vault = new THREE.Mesh(new THREE.CylinderGeometry(sk.d * 0.5, sk.d * 0.5, sk.w, 12, 1, false, 0, Math.PI), skylightMat);
      vault.rotation.z = Math.PI / 2;
      vault.scale.set(0.45, 1, 1);
      vault.position.set(sk.x, totalH + 0.15, sk.z);
      vault.castShadow = true;
      adminAcc.add(vault);
    });
    // Rooftop stepped mechanical/stair penthouses (subtle low flat blocks, zero tall spire!)
    const northPent = new THREE.Mesh(new THREE.BoxGeometry(10.5, 2.2, 7.5), adminDarkMat);
    northPent.position.set(-2.0, totalH + 1.1, -16.5);
    northPent.castShadow = true;
    adminAcc.add(northPent);

    scene.add(adminAcc);
  }

  // 2. APJ ABDUL KALAM LECTURE COMPLEX (w952148762) — Clerestory Skylight Monitors & South Canopy
  const apjGroup = new THREE.Group();
  apjGroup.position.set(-109.1, 16.5, -131.6);
  apjGroup.rotation.y = 0.30;
  for (let i = -1.5; i <= 1.5; i += 1) {
    const monitor = new THREE.Mesh(new THREE.BoxGeometry(52, 2.2, 5.5), new THREE.MeshStandardMaterial({ color: '#cbe6fa', roughness: 0.5, metalness: 0.2 }));
    monitor.position.set(0, 1.1, i * 13.5);
    monitor.castShadow = true;
    apjGroup.add(monitor);
    const mEdge = new THREE.LineSegments(new THREE.EdgesGeometry(monitor.geometry, 20), edgeMat);
    mEdge.position.copy(monitor.position);
    apjGroup.add(mEdge);
  }
  scene.add(apjGroup);

  // 3. CONNECTING BLOCK MINI AUDITORIUM (r12821733) — Curved Acoustic Barrel-Vault Roof
  const miniVault = new THREE.Mesh(
    new THREE.CylinderGeometry(9.5, 9.5, 24, 16, 1, false, 0, Math.PI),
    new THREE.MeshStandardMaterial({ color: '#78b4eb', roughness: 0.72, metalness: 0.1 })
  );
  miniVault.position.set(-10.9, 13.5, 123.7);
  miniVault.rotation.set(0, 0.30, Math.PI / 2);
  miniVault.scale.set(0.45, 1, 1);
  miniVault.castShadow = true;
  scene.add(miniVault);

  // 4. STUDENTS' ACTIVITY CENTRE (SAC, w952148763) — Curved Roof Shell & Vibrant Awning
  const sacShell = new THREE.Mesh(
    new THREE.CylinderGeometry(9.5, 9.5, 26, 14, 1, false, 0, Math.PI),
    new THREE.MeshStandardMaterial({ color: '#6ba8e3', roughness: 0.75 })
  );
  sacShell.position.set(-123.7, 12.0, -95.8);
  sacShell.rotation.set(0, 0.30, Math.PI / 2);
  sacShell.scale.set(0.38, 1, 1);
  sacShell.castShadow = true;
  scene.add(sacShell);

  // 5. CENTRAL WORKSHOP (r12824490) — Classic Industrial Sawtooth North-Light Roof Bays
  const wsGroup = new THREE.Group();
  wsGroup.position.set(69.5, 10.5, -146.4);
  wsGroup.rotation.y = 0.28;
  for (let i = -2; i <= 2; i++) {
    const ridge = new THREE.Mesh(new THREE.ConeGeometry(7.2, 3.2, 3), new THREE.MeshStandardMaterial({ color: '#9ac4eb', roughness: 0.75 }));
    ridge.scale.set(1.4, 1, 1.35);
    ridge.position.set(i * 11, 1.6, 0);
    ridge.castShadow = true;
    wsGroup.add(ridge);
  }
  scene.add(wsGroup);

  // 6. MEDICAL CENTRE (w952398107) — Crisp 3D Rooftop Red Cross Emblem
  const crossMat = new THREE.MeshBasicMaterial({ color: '#dc2626' });
  const cH = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.35, 2.2), crossMat);
  const cV = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.35, 7.5), crossMat);
  cH.position.set(39.3, 8.72, -97.8);
  cV.position.set(39.3, 8.72, -97.8);
  scene.add(cH, cV);

  // 7. NESCAFÉ PAVILION (w370679007) — Pitched Canopy + 4 Outdoor Café Umbrella Tables
  const nesRoof = new THREE.Mesh(new THREE.ConeGeometry(12.2, 3.8, 4), new THREE.MeshStandardMaterial({ color: '#3b73b5', roughness: 0.78 }));
  nesRoof.position.set(-148.4, 10.9, 69.2);
  nesRoof.rotation.y = Math.PI / 4 + 0.28;
  nesRoof.castShadow = true;
  scene.add(nesRoof);
  [[-160, 62], [-162, 70], [-156, 78], [-146, 81]].forEach(([ux, uz], idx) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.5, 6), creamMat);
    pole.position.set(ux, 1.3, uz);
    const umb = new THREE.Mesh(new THREE.ConeGeometry(2.2, 0.9, 8), new THREE.MeshStandardMaterial({ color: idx % 2 ? '#f7df76' : '#ff5b9b', roughness: 0.7 }));
    umb.position.set(ux, 2.75, uz); umb.castShadow = true;
    scene.add(pole, umb);
  });

  // 7b. MOTHER DAIRY & SAFAL TWIN KIOSKS (-180.5, -149.0 — exact OSM coordinates between Bhaskara BH & APJ!)
  const mdGroup = new THREE.Group();
  mdGroup.position.set(-180.5, 0.3, -149.0);
  mdGroup.rotation.y = 0.28;
  const mdBody = new THREE.Mesh(new THREE.BoxGeometry(6.2, 4.2, 5.2), new THREE.MeshStandardMaterial({ color: '#eef6ff', roughness: 0.8 }));
  mdBody.position.set(-3.4, 2.1, 0); mdBody.castShadow = true;
  mdBody.userData = { id: 'sat_mother_dairy_safal', name: 'Mother Dairy & Safal (Maggi & Snacks)', short: 'Mother Dairy · Safal', cx: -180.5, cz: -149.0 };
  pickMeshes.push(mdBody);
  const mdBand = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.0, 5.4), new THREE.MeshStandardMaterial({ color: '#1d6fd6', roughness: 0.7 }));
  mdBand.position.set(-3.4, 3.5, 0);
  const mdRoof = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.45, 6.2), new THREE.MeshStandardMaterial({ color: '#2563eb', roughness: 0.75 }));
  mdRoof.position.set(-3.4, 4.42, 0); mdRoof.castShadow = true;
  // Companion Safal green/white booth directly beside Mother Dairy
  const sfBody = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.8, 5.0), new THREE.MeshStandardMaterial({ color: '#f0fdf4', roughness: 0.8 }));
  sfBody.position.set(3.2, 1.9, 0); sfBody.castShadow = true;
  sfBody.userData = mdBody.userData;
  pickMeshes.push(sfBody);
  const sfBand = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.95, 5.2), new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.7 }));
  sfBand.position.set(3.2, 3.2, 0);
  const sfRoof = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.45, 6.0), new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.75 }));
  sfRoof.position.set(3.2, 4.02, 0); sfRoof.castShadow = true;
  mdGroup.add(mdBody, mdBand, mdRoof, sfBody, sfBand, sfRoof);
  scene.add(mdGroup);

  // 7c. MASSIVE FLOWER NURSERY & HYDROPONICS POLYHOUSE COMPLEX (51.5, 397.5 — 6 white arched tunnels + shade-net house + flowerbeds!)
  const nurseryGroup = new THREE.Group();
  nurseryGroup.position.set(51.5, 0.25, 397.5);
  nurseryGroup.rotation.y = 0.33; // exact -19° NNW-SSE alignment matching satellite photo!
  const nPad = new THREE.Mesh(new THREE.BoxGeometry(20, 0.28, 74), new THREE.MeshStandardMaterial({ color: '#6cb876', roughness: 0.94 }));
  nPad.receiveShadow = true;
  nurseryGroup.add(nPad);
  const polyMat = new THREE.MeshStandardMaterial({ color: '#eef7fc', roughness: 0.48, metalness: 0.08 });
  const polyRibMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.65 });
  for (let ti = 0; ti < 6; ti++) {
    const tz = -29.5 + ti * 11.8;
    const tunnel = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 4.8, 16.5, 14, 1, false, 0, Math.PI), polyMat);
    tunnel.rotation.z = Math.PI / 2;
    tunnel.scale.set(0.76, 1, 1);
    tunnel.position.set(0, 0.45, tz);
    tunnel.castShadow = true;
    tunnel.receiveShadow = true;
    tunnel.userData = { id: 'sat_nursery_polyhouse', name: 'Flower Nursery & Hydroponics Polyhouses', short: 'Flower Nursery', cx: 51.5, cz: 397.5 };
    nurseryGroup.add(tunnel);
    pickMeshes.push(tunnel);
    const rib = new THREE.Mesh(new THREE.BoxGeometry(16.8, 0.32, 0.42), polyRibMat);
    rib.position.set(0, 4.15, tz);
    nurseryGroup.add(rib);
  }
  scene.add(nurseryGroup);

  // Dark green shade-net nursery greenhouse + raised colorful flowerbed plots directly west of polyhouses (19.5, 421.0)
  const shadeGroup = new THREE.Group();
  shadeGroup.position.set(19.5, 0.25, 421.0);
  shadeGroup.rotation.y = 0.31;
  const shadeFrame = new THREE.Mesh(new THREE.BoxGeometry(33, 3.6, 25), new THREE.MeshStandardMaterial({ color: '#2b5e3b', roughness: 0.90, transparent: true, opacity: 0.88 }));
  shadeFrame.position.y = 1.9;
  shadeFrame.castShadow = true;
  shadeFrame.userData = { id: 'sat_nursery_shadenet', name: 'Nursery Shade-Net Plant House', short: 'Nursery Shade-Net', cx: 19.5, cz: 421.0 };
  shadeGroup.add(shadeFrame);
  pickMeshes.push(shadeFrame);
  const shEdge = new THREE.LineSegments(new THREE.EdgesGeometry(shadeFrame.geometry, 20), edgeMat);
  shEdge.position.copy(shadeFrame.position);
  shadeGroup.add(shEdge);
  // Vibrant marigold, rose, lavender & dahlia open flowerbed rows just north of shade-net
  const bloomCols = ['#facc15', '#f43f5e', '#a855f7', '#fb923c', '#f472b6', '#fef08a'];
  bloomCols.forEach((col, i) => {
    const bed = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.65, 9.5), new THREE.MeshStandardMaterial({ color: col, roughness: 0.82 }));
    bed.position.set(-13 + i * 5.2, 0.52, -17.5);
    shadeGroup.add(bed);
  });
  scene.add(shadeGroup);

  // 7d. SHAHEED VATIKA FORMAL SYMMETRICAL MUGHAL-STYLE GARDEN (-236, 224 — verified directly in diff_sw.png & FLIIQB!)
  const vatikaGroup = new THREE.Group();
  vatikaGroup.position.set(-236, 0.20, 224);
  vatikaGroup.rotation.y = 0.26;
  const vBase = new THREE.Mesh(new THREE.BoxGeometry(58, 0.16, 86), new THREE.MeshStandardMaterial({ map: lawnTex, color: '#6cb876', roughness: 0.94 }));
  vBase.receiveShadow = true;
  vatikaGroup.add(vBase);
  const vPathMat = new THREE.MeshStandardMaterial({ color: '#e6ded0', roughness: 0.90 });
  const vMainWalk = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.24, 82), vPathMat);
  const vCrossWalk = new THREE.Mesh(new THREE.BoxGeometry(54, 0.24, 5.6), vPathMat);
  vMainWalk.receiveShadow = true; vCrossWalk.receiveShadow = true;
  vatikaGroup.add(vMainWalk, vCrossWalk);
  // Central octagonal ceremonial plaza & ornamental fountain ring
  const vOct = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 11.0, 0.30, 8), vPathMat);
  const vPool = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 5.4, 0.42, 8), new THREE.MeshStandardMaterial({ color: PALETTE.water, roughness: 0.5 }));
  const vRim = new THREE.Mesh(new THREE.TorusGeometry(5.5, 0.45, 6, 8), creamMat);
  vRim.rotation.x = Math.PI / 2; vRim.position.y = 0.45;
  vatikaGroup.add(vOct, vPool, vRim);
  // 8 symmetrical clipped dark-emerald hedge parterres + floral inner borders
  const hedgeMat = new THREE.MeshStandardMaterial({ color: '#276a3b', roughness: 0.90 });
  const floralMat = new THREE.MeshStandardMaterial({ color: '#f472b6', roughness: 0.85 });
  for (const sx of [-15.5, 15.5]) {
    for (const sz of [-25, -12, 12, 25]) {
      const hOuter = new THREE.Mesh(new THREE.BoxGeometry(19, 1.35, 8.6), hedgeMat);
      hOuter.position.set(sx, 0.78, sz); hOuter.castShadow = true;
      const hInner = new THREE.Mesh(new THREE.BoxGeometry(13.5, 1.48, 4.0), floralMat);
      hInner.position.set(sx, 0.82, sz);
      vatikaGroup.add(hOuter, hInner);
    }
  }
  scene.add(vatikaGroup);

  // 7e. REAL OSM CLIPPED HEDGES (Netaji Statue -> Flag Roundabout 103m avenue hedge + Admin frontage hedge!)
  for (const h of OSM_HEDGES) {
    if (!h.pts || h.pts.length < 2) continue;
    if (h.area && h.pts.length >= 3) {
      const hg = new THREE.ExtrudeGeometry(makeShape(h.pts), { depth: 1.4, bevelEnabled: false });
      hg.rotateX(-Math.PI / 2);
      const hm = new THREE.Mesh(hg, hedgeMat);
      hm.position.y = 0.25; hm.castShadow = true;
      scene.add(hm);
    } else {
      for (let i = 0; i < h.pts.length - 1; i++) {
        const [x1, z1] = h.pts[i], [x2, z2] = h.pts[i + 1];
        const len = Math.hypot(x2 - x1, z2 - z1);
        if (len < 0.5) continue;
        const seg = new THREE.Mesh(new THREE.BoxGeometry(len, 1.45, 2.2), hedgeMat);
        seg.position.set((x1 + x2) * 0.5, 0.95, (z1 + z2) * 0.5);
        seg.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
        seg.castShadow = true;
        scene.add(seg);
      }
    }
  }

  // 7f. REAL VERIFIED SPECIAL LANDMARKS (Twin Gate 1 Fountains, Main Gate Foot Overbridge, CPCB Mast, Solar Concentrator, Cricket Nets, Staff Playground, NE Pond, Badminton Court 2)
  // Twin Main Gate Fountains (exact OSM nodes 12638564954 & 12638564955)
  for (const [fx, fz] of [[-294.8, 241.3], [-284.5, 268.8]]) {
    const gf = new THREE.Group();
    gf.position.set(fx, 0.3, fz);
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 0.6, 18), creamMat);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 0.68, 18), new THREE.MeshBasicMaterial({ color: PALETTE.waterShallow }));
    const spout = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.2, 10), new THREE.MeshBasicMaterial({ color: '#c8f5ff', transparent: true, opacity: 0.85 }));
    spout.position.y = 1.4;
    gf.add(basin, water, spout);
    scene.add(gf);
  }
  // Main Gate Pedestrian Foot Overbridge (FOB) crossing Azad Hind Fauj Marg (-296, 329)
  const fobGroup = new THREE.Group();
  fobGroup.position.set(-296, 0, 329);
  fobGroup.rotation.y = 0.27;
  const fobSpan = new THREE.Mesh(new THREE.BoxGeometry(52, 2.2, 4.4), new THREE.MeshStandardMaterial({ color: '#e2ecf5', roughness: 0.65 }));
  fobSpan.position.y = 7.4; fobSpan.castShadow = true;
  const fobRoof = new THREE.Mesh(new THREE.BoxGeometry(53, 0.45, 5.0), new THREE.MeshStandardMaterial({ color: '#589be0', roughness: 0.7 }));
  fobRoof.position.y = 9.6; fobRoof.castShadow = true;
  const fobEdge = new THREE.LineSegments(new THREE.EdgesGeometry(fobSpan.geometry, 20), edgeMat);
  fobEdge.position.copy(fobSpan.position);
  fobGroup.add(fobSpan, fobRoof, fobEdge);
  for (const px of [-22, 22]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(3.6, 8.6, 4.6), new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.8 }));
    pier.position.set(px, 4.3, 0); pier.castShadow = true;
    fobGroup.add(pier);
  }
  scene.add(fobGroup);

  // CPCB Air Quality Monitoring Station sensor mast (-295.3, 50.8)
  const cpcbMast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.20, 6.2, 8), new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.5, roughness: 0.35 }));
  cpcbMast.position.set(-295.3, 8.6, 50.8);
  const cpcbTip = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 10), new THREE.MeshBasicMaterial({ color: '#38bdf8' }));
  cpcbTip.position.set(-295.3, 11.8, 50.8);
  scene.add(cpcbMast, cpcbTip);

  // NSUT Solar Concentrator parabolic reflector dish (121.5, -17.5)
  const dish = new THREE.Mesh(new THREE.SphereGeometry(4.2, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.75, roughness: 0.22, side: THREE.DoubleSide }));
  dish.position.set(121.5, 9.2, -17.5);
  dish.rotation.set(Math.PI + 0.35, 0.3, 0);
  scene.add(dish);

  // Staff Quarters Playground turf (-26, -254) + North-East Wetland Pond (86, -278) + Ramanujan BH Badminton Court 2 (-355, -264) + Cricket Nets (344, 128)
  const staffPg = new THREE.Mesh(new THREE.PlaneGeometry(34, 28), new THREE.MeshStandardMaterial({ map: lawnTex, color: '#58b86b', roughness: 0.94 }));
  staffPg.rotation.set(-Math.PI / 2, 0, 0.26);
  staffPg.position.set(-26, 0.22, -254);
  staffPg.receiveShadow = true;
  scene.add(staffPg);

  const nePondShape = new THREE.Shape();
  nePondShape.absellipse(0, 0, 22, 30, 0, Math.PI * 2, false, 0);
  const nePondGeo = new THREE.ShapeGeometry(nePondShape, 32);
  nePondGeo.rotateX(-Math.PI / 2);
  const nePond = new THREE.Mesh(nePondGeo, new THREE.MeshStandardMaterial({ color: '#2b9c96', roughness: 0.78 }));
  nePond.position.set(74, 0.23, -284);
  nePond.rotation.y = 0.14;
  scene.add(nePond);

  const badmCourt = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 13.8), new THREE.MeshStandardMaterial({ color: '#22a36e', roughness: 0.88 }));
  badmCourt.rotation.set(-Math.PI / 2, 0, 0.28);
  badmCourt.position.set(-355, 0.26, -264);
  scene.add(badmCourt);

  const netsCage = new THREE.Mesh(new THREE.BoxGeometry(16, 3.6, 22), new THREE.MeshStandardMaterial({ color: '#334155', wireframe: true }));
  netsCage.position.set(344, 2.0, 128);
  netsCage.rotation.y = 0.18;
  scene.add(netsCage);

  // 55 REAL OSM PARK BENCHES rendered in 1 InstancedMesh!
  if (OSM_BENCHES.length) {
    const benchInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(2.1, 0.75, 0.75),
      new THREE.MeshStandardMaterial({ color: '#b47c48', roughness: 0.85 }),
      OSM_BENCHES.length
    );
    const dBench = new THREE.Object3D();
    OSM_BENCHES.forEach(([bx, bz], i) => {
      dBench.position.set(bx, 0.58, bz);
      dBench.rotation.set(0, (i * 0.7) % Math.PI, 0);
      dBench.scale.set(1, 1, 1);
      dBench.updateMatrix();
      benchInst.setMatrixAt(i, dBench.matrix);
    });
    scene.add(benchInst);
  }

  // 8. CENTRAL LIBRARY (r5260165) — Authentic NSUT Library Architecture (ref_library_tele.jpg + crop_library_19z.png!)
  //    Keeps the exact 28-pt OSM curved-east footprint + OPEN green central courtyard (holes[0]), removes fake pyramid,
  //    and adds: recessed west glass curtain-wall atrium, flanking twin staircase towers, boxy central roof penthouse,
  //    2 real flanking skylight sheds north & south of the open courtyard, eastern clerestory skylights & curved terrace
  //    parapet, and the iconic external Ramp Walk along the south flank!
  const libGroup = new THREE.Group();
  libGroup.position.set(93.8, 0, 48.8);
  libGroup.rotation.y = 0.282; // matches exact OSM building angle (atan2(12.5, 42.3) = 16.4°)
  const libH = 19.5;
  const libTowerMat = new THREE.MeshStandardMaterial({ color: '#4687cc', roughness: 0.80, metalness: 0.06 });
  const libRoofTopMat = new THREE.MeshStandardMaterial({ color: '#7bb7ef', roughness: 0.84 });
  const libGlassTex = makeTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#184b70';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#cfe5f7';
    ctx.lineWidth = 4;
    for (let x = 0; x <= w; x += 24) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y <= h; y += 24) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  });
  // Recessed West Entrance Multi-Pane Glass Curtain-Wall Atrium + Stepped Portico (ref_library_tele.jpg!)
  const libAtrium = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 12.2, 12.8),
    new THREE.MeshStandardMaterial({ map: libGlassTex, roughness: 0.25, metalness: 0.35 })
  );
  libAtrium.position.set(-22.2, 10.6, 0.2);
  libGroup.add(libAtrium);
  // Wide twin entry stairs & shaded ground-floor entrance portal leading to Library & Ground-Floor Gym
  const libPorch = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.55, 16.5), plazaStoneMat);
  libPorch.position.set(-25.8, 0.32, 0.2);
  libPorch.receiveShadow = true;
  libGroup.add(libPorch);
  // Flanking Twin Symmetrical Staircase Tower Volumes + Boxy Central Rooftop Penthouse (ref_library_tele.jpg!)
  [
    { x: -19.5, z: -14.2, w: 8.5, h: 2.6, d: 8.2 },
    { x: -19.5, z: 14.4, w: 8.5, h: 2.6, d: 8.2 },
    { x: -15.5, z: 0.2, w: 8.2, h: 3.4, d: 9.6 }
  ].forEach((t) => {
    const g = new THREE.BoxGeometry(t.w, t.h, t.d);
    const m = new THREE.Mesh(g, [libTowerMat, libTowerMat, libRoofTopMat, libRoofTopMat, libTowerMat, libTowerMat]);
    m.position.set(t.x, libH + t.h * 0.5, t.z);
    m.castShadow = true;
    libGroup.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(g, 20), edgeMat);
    e.position.copy(m.position);
    libGroup.add(e);
  });
  // 2 Real Long Rooftop Skylight Sheds flanking the North & South sides of the OPEN central courtyard (crop_library_19z.png!)
  for (const sz of [-12.2, 12.6]) {
    const sk = new THREE.Mesh(new THREE.BoxGeometry(20.5, 1.5, 5.0), skylightMat);
    sk.position.set(0.5, libH + 0.78, sz);
    sk.castShadow = true;
    libGroup.add(sk);
    const ske = new THREE.LineSegments(new THREE.EdgesGeometry(sk.geometry, 20), edgeMat);
    ske.position.copy(sk.position);
    libGroup.add(ske);
  }
  // 6 Small Clerestory Rooftop Skylight Monitors along the Curved Eastern Wing (crop_library_19z.png!)
  for (let i = 0; i < 6; i++) {
    const ang = -0.58 + (i / 5) * 1.16;
    const cl = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.1, 2.2), skylightMat);
    cl.position.set(13.5 + Math.cos(ang) * 4.5, libH + 0.58, Math.sin(ang) * 19.5);
    cl.rotation.y = -ang * 0.5;
    libGroup.add(cl);
  }
  // Iconic External "Ramp Walk to the Library" along the South Facade (crop_library_19z.png!)
  const rampBase = new THREE.Mesh(new THREE.BoxGeometry(34, 4.5, 4.2), libTowerMat);
  rampBase.position.set(-1.5, 2.25, 25.8);
  rampBase.castShadow = true;
  const rampSlope = new THREE.Mesh(new THREE.BoxGeometry(32, 0.85, 3.8), creamMat);
  rampSlope.position.set(-1.5, 5.2, 25.8);
  rampSlope.rotation.z = 0.14;
  rampSlope.castShadow = true;
  const rampEdge = new THREE.LineSegments(new THREE.EdgesGeometry(rampBase.geometry, 20), edgeMat);
  rampEdge.position.copy(rampBase.position);
  libGroup.add(rampBase, rampSlope, rampEdge);
  scene.add(libGroup);

  // Connecting skywalk bridge linking Block 4 <-> Connecting Block <-> Block 5
  const bridgeMat = new THREE.MeshStandardMaterial({ color: '#8ac2f4', roughness: 0.7, metalness: 0.1 });
  [
    { x1: -12, z1: 112, x2: 18, z2: 118, y: 10.5 }
  ].forEach(({ x1, z1, x2, z2, y }) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const br = new THREE.Mesh(new THREE.BoxGeometry(len, 3.2, 4.4), bridgeMat);
    br.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    br.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    br.castShadow = true;
    scene.add(br);
    const be = new THREE.LineSegments(new THREE.EdgesGeometry(br.geometry, 20), edgeMat);
    be.position.copy(br.position); be.rotation.copy(br.rotation);
    scene.add(be);
  });

  // Gate 1 DTC Bus Shelter & Entry Boom Barriers
  const shelter = new THREE.Group();
  shelter.position.set(-306, 0.3, 274);
  shelter.rotation.y = 1.84;
  const shRoof = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.5, 3.4), new THREE.MeshStandardMaterial({ color: '#f7df76', roughness: 0.7 }));
  shRoof.position.y = 3.4; shRoof.castShadow = true;
  const shBack = new THREE.Mesh(new THREE.BoxGeometry(10.2, 3.2, 0.25), new THREE.MeshStandardMaterial({ color: '#3b73b5', roughness: 0.8 }));
  shBack.position.set(0, 1.7, -1.5);
  shelter.add(shRoof, shBack);
  scene.add(shelter);

  // Stylized instanced parked cars inside the 4 real parking lots + park benches & avenue lamps
  const carSpots = [];
  for (const g of EXACT_GROUNDS) {
    if (g.kind !== 'parking' || !g.pts || g.pts.length < 3) continue;
    const r = orientedRect(g.pts);
    const colsN = Math.max(2, Math.floor(r.w / 6.2));
    const rowsN = Math.max(1, Math.floor(r.d / 10.5));
    const ca = Math.cos(-r.rotY), sa = Math.sin(-r.rotY);
    for (let ci = 0; ci < colsN; ci++) {
      for (let ri = 0; ri < rowsN; ri++) {
        if ((ci + ri) % 3 === 1) continue; // realistic partial occupancy
        const u = -r.w * 0.38 + (ci / Math.max(1, colsN - 1)) * (r.w * 0.76);
        const v = -r.d * 0.34 + (ri / Math.max(1, rowsN - 1)) * (r.d * 0.68);
        const wx = r.cx + u * ca - v * sa;
        const wz = r.cz + u * sa + v * ca;
        if (pointInPoly(wx, wz, g.pts)) carSpots.push([wx, wz, r.rotY, (ci * 7 + ri * 3) % 4]);
      }
    }
  }
  if (carSpots.length) {
    const carBody = new THREE.InstancedMesh(new THREE.BoxGeometry(2.1, 1.15, 4.2), new THREE.MeshLambertMaterial({ color: '#ffffff' }), carSpots.length);
    const carCab = new THREE.InstancedMesh(new THREE.BoxGeometry(1.75, 0.75, 2.2), new THREE.MeshLambertMaterial({ color: '#1e3a5f' }), carSpots.length);
    const carPalette = [new THREE.Color('#f1f5f9'), new THREE.Color('#94a3b8'), new THREE.Color('#60a5fa'), new THREE.Color('#fbbf24')];
    const dCar = new THREE.Object3D();
    carSpots.forEach(([x, z, ry, ci], i) => {
      dCar.position.set(x, 0.75, z); dCar.rotation.set(0, ry, 0); dCar.scale.set(1, 1, 1); dCar.updateMatrix();
      carBody.setMatrixAt(i, dCar.matrix);
      carBody.setColorAt(i, carPalette[ci]);
      dCar.position.set(x, 1.55, z); dCar.updateMatrix();
      carCab.setMatrixAt(i, dCar.matrix);
    });
    carBody.instanceColor.needsUpdate = true;
    scene.add(carBody, carCab);
  }

  // ---- 18m × 18m CAMPUS NAVIGATION GRID (Single draw call, ~1/8th area precision squares) ----
  const gridGroup = new THREE.Group();
  const gridLinePts = [];
  for (const sq of GRID_SQUARES) {
    const y = 0.44;
    gridLinePts.push(
      sq.x0, y, sq.z0, sq.x1, y, sq.z0,
      sq.x1, y, sq.z0, sq.x1, y, sq.z1,
      sq.x1, y, sq.z1, sq.x0, y, sq.z1,
      sq.x0, y, sq.z1, sq.x0, y, sq.z0
    );
  }
  const gridLineGeo = new THREE.BufferGeometry();
  gridLineGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridLinePts, 3));
  gridGroup.add(new THREE.LineSegments(
    gridLineGeo,
    new THREE.LineBasicMaterial({ color: '#1c3b63', transparent: true, opacity: 0.22 })
  ));
  scene.add(gridGroup);

  // Active selected 50m × 50m square highlight frame (crisp gold/cyan ground box)
  const highlightGroup = new THREE.Group();
  highlightGroup.visible = false;
  const hlFill = new THREE.Mesh(
    new THREE.PlaneGeometry(GRID_SIZE - 0.8, GRID_SIZE - 0.8),
    new THREE.MeshBasicMaterial({ color: '#f7df76', transparent: true, opacity: 0.26, depthWrite: false })
  );
  hlFill.rotation.x = -Math.PI / 2;
  hlFill.position.y = 0.56;
  const hs = GRID_SIZE * 0.5;
  const hlBorder = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-hs, 0.62, -hs), new THREE.Vector3(hs, 0.62, -hs),
      new THREE.Vector3(hs, 0.62, hs), new THREE.Vector3(-hs, 0.62, hs)
    ]),
    new THREE.LineBasicMaterial({ color: '#f7df76' })
  );
  highlightGroup.add(hlFill, hlBorder);
  scene.add(highlightGroup);

  // (Admin Block Clock Tower moved into bespoke adminGroup above)

  // Netaji Subhas Chandra Bose Statue (-309.6, 165.4) — circular stepped plaza + pedestal + gold statue
  const statueGroup = new THREE.Group();
  statueGroup.position.set(-309.6, 0.4, 165.4);
  const stRing = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 10.2, 0.5, 28), new THREE.MeshStandardMaterial({ color: '#eef2f6', roughness: 0.9 }));
  const stRing2 = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.2, 0.85, 24), new THREE.MeshStandardMaterial({ color: '#78b1e6', roughness: 0.85 }));
  const stBase = new THREE.Mesh(new THREE.BoxGeometry(3.4, 5.2, 3.4), new THREE.MeshStandardMaterial({ color: '#dce6f0', roughness: 0.8 }));
  stBase.position.y = 2.8; stBase.castShadow = true;
  const bronzeMat = new THREE.MeshStandardMaterial({ color: '#d8a641', metalness: 0.65, roughness: 0.32 });
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.15, 3.4, 12), bronzeMat);
  torso.position.y = 7.1; torso.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 12), bronzeMat);
  head.position.y = 9.5;
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 2.5, 8), bronzeMat);
  arm.position.set(0.9, 8.6, 0.5); arm.rotation.set(0.5, 0, -0.7);
  statueGroup.add(stRing, stRing2, stBase, torso, head, arm);
  scene.add(statueGroup);

  // National Flag Plaza inside Roundabout (-174.7, 126.4) — 24m mast + waving Tricolor
  const flagGroup = new THREE.Group();
  flagGroup.position.set(-174.7, 0.4, 126.4);
  const fBase = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.2, 0.8, 20), new THREE.MeshStandardMaterial({ color: '#69a7e2', roughness: 0.85 }));
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 24, 8), new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.35, roughness: 0.4 }));
  mast.position.y = 12; mast.castShadow = true;
  const flagTex = (() => {
    const c = document.createElement('canvas'); c.width = 192; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ff9933'; ctx.fillRect(0, 0, 192, 43);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 43, 192, 42);
    ctx.fillStyle = '#138808'; ctx.fillRect(0, 85, 192, 43);
    ctx.strokeStyle = '#000080'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(96, 64, 16, 0, Math.PI * 2); ctx.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const flagMesh = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 5.6, 12, 4), new THREE.MeshBasicMaterial({ map: flagTex, side: THREE.DoubleSide }));
  flagMesh.position.set(4.35, 20.6, 0);
  flagGroup.add(fBase, mast, flagMesh);
  scene.add(flagGroup);

  // Central Fountain sculptural centerpiece (-22.7, 82.4)
  const ftnGroup = new THREE.Group();
  ftnGroup.position.set(-22.7, 0.3, 82.4);
  const ftnRim = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.55, 8, 28), new THREE.MeshStandardMaterial({ color: '#eef4fa', roughness: 0.85 }));
  ftnRim.rotation.x = Math.PI / 2;
  const ftnBowl = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 1.2, 2.8, 16), new THREE.MeshStandardMaterial({ color: '#dce8f5', roughness: 0.75 }));
  ftnBowl.position.y = 1.4;
  const ftnJet = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4.2, 12), new THREE.MeshBasicMaterial({ color: '#7ee6ff', transparent: true, opacity: 0.78 }));
  ftnJet.position.y = 4.2;
  ftnGroup.add(ftnRim, ftnBowl, ftnJet);
  scene.add(ftnGroup);

  // Gate 1 Grand Arch (-288.1, 256.7) & North Gate Arch (-446.8, -263.2)
  function addGateArch(gx, gz, rotY, width) {
    const gg = new THREE.Group();
    gg.position.set(gx, 0, gz);
    gg.rotation.y = rotY;
    const gMat = new THREE.MeshStandardMaterial({ color: '#589be0', roughness: 0.8 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#f7df76', roughness: 0.7 });
    for (const sx of [-width / 2, width / 2]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(2.8, 9.2, 2.8), gMat);
      p.position.set(sx, 4.6, 0); p.castShadow = true; gg.add(p);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(width + 5.2, 2.6, 3.6), gMat);
    lintel.position.y = 9.8; lintel.castShadow = true; gg.add(lintel);
    const band = new THREE.Mesh(new THREE.BoxGeometry(width + 5.5, 0.7, 3.9), trimMat);
    band.position.y = 11.2; gg.add(band);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(lintel.geometry, 20), edgeMat);
    edges.position.copy(lintel.position); gg.add(edges);
    scene.add(gg);
  }
  addGateArch(-288.1, 256.7, 1.84, 15);
  addGateArch(-446.8, -263.2, 1.84, 11);

  // Open-air stepped Amphitheater beside Students' Centre (-134, -72)
  for (let tier = 0; tier < 4; tier++) {
    const r = 13 - tier * 2.2;
    const step = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r, 0.75, 20, 1, false, 0, Math.PI),
      new THREE.MeshStandardMaterial({ color: tier % 2 ? '#e4ecf4' : '#7cb4e8', roughness: 0.88 })
    );
    step.position.set(-140, 0.5 + tier * 0.72, -72);
    step.rotation.y = -0.35;
    step.receiveShadow = true;
    scene.add(step);
  }

  // Rooftop architectural accents: solar panel banks on Hostels + water tanks across campus roofs
  const solarPts = [];
  const tankPts = [];
  for (const b of EXACT_BUILDINGS) {
    if (b.cat === 'hostel' || b.id === 'r12821731' || b.id === 'r12821732' || b.id === 'r12824489') {
      const h = b.h;
      const bw = b.b[2] - b.b[0], bd = b.b[3] - b.b[1];
      for (let gx = -bw * 0.32; gx <= bw * 0.32; gx += 12) {
        for (let gz = -bd * 0.32; gz <= bd * 0.32; gz += 12) {
          const px = b.cx + gx, pz = b.cz + gz;
          if (!b.outer || b.outer.length < 3) continue;
          let inside = false;
          for (let i = 0, j = b.outer.length - 1; i < b.outer.length; j = i++) {
            const xi = b.outer[i][0], zi = b.outer[i][1], xj = b.outer[j][0], zj = b.outer[j][1];
            if (((zi > pz) !== (zj > pz)) && (px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi)) inside = !inside;
          }
          if (!inside) continue;
          if (b.holes?.some((hole) => {
            let hIn = false;
            for (let i = 0, j = hole.length - 1; i < hole.length; j = i++) {
              const xi = hole[i][0], zi = hole[i][1], xj = hole[j][0], zj = hole[j][1];
              if (((zi > pz) !== (zj > pz)) && (px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi)) hIn = !hIn;
            }
            return hIn;
          })) continue;
          if ((Math.round(px + pz) & 1) === 0) solarPts.push([px, h + 0.7, pz]);
          else tankPts.push([px, h + 1.1, pz]);
        }
      }
    }
  }
  if (solarPts.length) {
    const sm = new THREE.InstancedMesh(new THREE.BoxGeometry(5.2, 0.25, 3.0), new THREE.MeshStandardMaterial({ color: '#1e3a66', roughness: 0.35, metalness: 0.55 }), solarPts.length);
    const dummy = new THREE.Object3D();
    solarPts.forEach(([x, y, z], i) => { dummy.position.set(x, y, z); dummy.rotation.set(0.28, -0.18, 0); dummy.updateMatrix(); sm.setMatrixAt(i, dummy.matrix); });
    scene.add(sm);
  }
  if (tankPts.length) {
    const tm = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.1, 1.1, 2.0, 10), new THREE.MeshStandardMaterial({ color: '#e2eaf2', roughness: 0.7 }), tankPts.length);
    const dummy = new THREE.Object3D();
    tankPts.forEach(([x, y, z], i) => { dummy.position.set(x, y, z); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); tm.setMatrixAt(i, dummy.matrix); });
    scene.add(tm);
  }

  // ---- SATELLITE-MATCHED REAL NSUT VEGETATION CANOPY (2,742 real trees, ashoka avenues & shrubs — lightweight 60fps!) ----
  // Low-poly 3-lobe rounded canopy (60 tris/tree instead of 240 tris — 4x faster!) + MeshLambertMaterial + grounded shadowDisc
  function buildSoftCanopyGeo() {
    const g1 = new THREE.IcosahedronGeometry(1.0, 0);
    g1.scale(1.06, 0.76, 1.06);
    g1.translate(0, 0.24, 0);
    const g2 = new THREE.IcosahedronGeometry(0.75, 0);
    g2.scale(1.0, 0.74, 1.0);
    g2.translate(0.56, -0.02, 0.34);
    const g3 = new THREE.IcosahedronGeometry(0.70, 0);
    g3.scale(1.0, 0.74, 1.0);
    g3.translate(-0.50, -0.05, -0.30);
    const merged = mergeGeos([g1, g2, g3]);
    merged.computeVertexNormals();
    g1.dispose(); g2.dispose(); g3.dispose();
    return merged;
  }

  const broadleafList = SATELLITE_PLANTS.filter((p) => p[3] === 0);
  const ashokaList = SATELLITE_PLANTS.filter((p) => p[3] === 1);
  const shrubList = SATELLITE_PLANTS.filter((p) => p[3] === 2);

  const forestGreens = [
    new THREE.Color('#2f7e44'),
    new THREE.Color('#3b8f4e'),
    new THREE.Color('#479e58'),
    new THREE.Color('#54ac63'),
    new THREE.Color('#358348')
  ];
  const shrubGreens = [
    new THREE.Color('#5cb468'),
    new THREE.Color('#6dc274'),
    new THREE.Color('#4ca45a')
  ];
  const dummy = new THREE.Object3D();

  // 1) Broadleaf Forest Canopy Trees (2,665 trees in 3 ultra-light instanced draw calls — grounded shadowDisc replaces heavy shadow-casting!)
  if (broadleafList.length) {
    const trunkInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.28, 0.48, 3.0, 4),
      new THREE.MeshLambertMaterial({ color: '#705e4c' }),
      broadleafList.length
    );
    const crownInst = new THREE.InstancedMesh(
      buildSoftCanopyGeo(),
      new THREE.MeshLambertMaterial({ color: '#ffffff' }),
      broadleafList.length
    );
    const shadowDisc = new THREE.InstancedMesh(
      new THREE.CircleGeometry(1, 7).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#275933', transparent: true, opacity: 0.25, depthWrite: false }),
      broadleafList.length
    );

    broadleafList.forEach(([x, z, r, , shade], i) => {
      const hScale = 0.78 + (shade / 4) * 0.42;
      dummy.position.set(x, 1.4 * hScale, z);
      dummy.scale.set(1, hScale, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, 2.9 * hScale + r * 0.40, z);
      dummy.scale.set(r, r * 0.80, r);
      dummy.rotation.set(0, (i * 1.618) % (Math.PI * 2), 0);
      dummy.updateMatrix();
      crownInst.setMatrixAt(i, dummy.matrix);
      crownInst.setColorAt(i, forestGreens[shade % forestGreens.length]);

      dummy.position.set(x + 1.0, 0.21, z + 1.0);
      dummy.scale.set(r * 1.16, 1, r * 1.16);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      shadowDisc.setMatrixAt(i, dummy.matrix);
    });
    crownInst.instanceColor.needsUpdate = true;
    scene.add(shadowDisc, trunkInst, crownInst);
  }

  // 2) Formal Avenue Ashoka / Cypress Trees (slender dark-emerald conical silhouettes lining Flag Ave & Shaheed Vatika)
  if (ashokaList.length) {
    const ashInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1.0, 4.2, 6),
      new THREE.MeshLambertMaterial({ color: '#256c3c' }),
      ashokaList.length
    );
    ashokaList.forEach(([x, z, r], i) => {
      dummy.position.set(x, 1.1 + r * 2.1, z);
      dummy.scale.set(r, r, r);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      ashInst.setMatrixAt(i, dummy.matrix);
    });
    scene.add(ashInst);
  }

  // 3) Low Understory Shrubs & Garden Bushes (layered foliage around parks & lawns)
  if (shrubList.length) {
    const shrubInst = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1.0, 0).scale(1.15, 0.62, 1.15),
      new THREE.MeshLambertMaterial({ color: '#ffffff' }),
      shrubList.length
    );
    shrubList.forEach(([x, z, r, , shade], i) => {
      dummy.position.set(x, r * 0.45 + 0.18, z);
      dummy.scale.set(r, r, r);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.updateMatrix();
      shrubInst.setMatrixAt(i, dummy.matrix);
      shrubInst.setColorAt(i, shrubGreens[shade % shrubGreens.length]);
    });
    shrubInst.instanceColor.needsUpdate = true;
    scene.add(shrubInst);
  }

  // Build floating block & key area name tags (APJ, Admin, Mother Dairy & Flower Nursery prioritized so NEVER hidden!)
  let showGrid = true;
  let showLabels = true;

  const AREA_LABELS = [
    { short: 'Nescii Lawn 1', x: -242, y: 3, z: 85, major: true, forceShow: true },
    { short: 'Nescii Lawn 2', x: -242, y: 3, z: 166, major: true, forceShow: true },
    { short: 'Shaheed Vatika', x: -236, y: 5, z: 224, major: true, forceShow: false, offsetY: 16 },
    { short: 'Maatr Van', x: -56, y: 4, z: -380, major: true, forceShow: false },
    { short: 'Staff Quarters Ground', x: -26, y: 4, z: -254, major: false, forceShow: false },
    { short: "Witch's Lane (Haunted Lane)", x: 376.5, y: 6, z: 206.5, major: true, forceShow: false, offsetY: 16 }
  ];

  const PRIORITY_IDS = new Set(['w952148762', 'w352511730', 'sat_mother_dairy_safal', 'sat_nursery_polyhouse']);
  const orderedBuildings = [...ENRICHED_BUILDINGS].sort((a, b) => {
    const prio = (id) => (id === 'w952148762' ? 0 : id === 'w352511730' ? 1 : PRIORITY_IDS.has(id) ? 2 : 3);
    return prio(a.id) - prio(b.id);
  });

  const blockLabelEls = [
    ...orderedBuildings.filter((b) => !LOW_STAND_IDS.has(b.id)).map((b) => {
      const el = document.createElement('div');
      el.className = b.info.major ? 'block-tag' : 'block-tag is-minor';
      el.textContent = b.info.short;
      labelsLayer.appendChild(el);
      const isAPJ = b.id === 'w952148762';
      return {
        el,
        major: b.info.major,
        forceShow: PRIORITY_IDS.has(b.id),
        offsetY: isAPJ ? 17 : (b.info.major ? 14 : 0),
        x: b.cx,
        y: isAPJ ? 22 : (LOW_STAND_IDS.has(b.id) ? 4.4 : b.h) + 3.2,
        z: b.cz,
        wEst: b.info.short.length * 6.4 + 14,
        vec: new THREE.Vector3()
      };
    }),
    ...AREA_LABELS.map((a) => {
      const el = document.createElement('div');
      el.className = 'block-tag';
      el.textContent = a.short;
      labelsLayer.appendChild(el);
      return {
        el,
        major: a.major,
        forceShow: Boolean(a.forceShow),
        offsetY: a.offsetY || 0,
        x: a.x,
        y: a.y,
        z: a.z,
        wEst: a.short.length * 6.4 + 14,
        vec: new THREE.Vector3()
      };
    })
  ];

  // Pooled grid square code labels (48 reusable DOM nodes — 60fps even with ~1,900 18m squares!)
  const GRID_LABEL_POOL_SIZE = 48;
  const gridLabelPool = Array.from({ length: GRID_LABEL_POOL_SIZE }, () => {
    const el = document.createElement('div');
    el.className = 'grid-tag';
    el.style.display = 'none';
    labelsLayer.appendChild(el);
    return el;
  });
  const tmpGridVec = new THREE.Vector3();

  // Minimal icon map pins (clean, crisp, tapping shows exact block + 50m square address!)
  const pinEls = LANDMARK_PINS.map((p) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `map-pin ${p.cls}`;
    btn.title = p.label;
    btn.setAttribute('aria-label', p.label);
    btn.innerHTML = ICONS[p.icon] || ICONS.admin;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      selectLocation(p.x, p.z, p.label);
      flyTarget = { x: p.x, z: p.z, dist: Math.min(state.dist, 400) };
    });
    pinsLayer.appendChild(btn);
    return { p, btn, vec: new THREE.Vector3(p.x, p.y, p.z) };
  });

  // Tight framing straight over the 143.3-acre NSUT campus island (minimal outer clutter!)
  const DEFAULT_STATE = { tx: -28, tz: 18, dist: 720, yaw: -0.34, pitch: 0.80 };
  const state = { ...DEFAULT_STATE };
  const vel = { tx: 0, tz: 0 };
  let flyTarget = null;
  let selectedSquare = null;
  let overlayDirty = true;

  function selectLocation(x, z, explicitTitle = null) {
    const sq = getSquareAt(x, z);
    selectedSquare = sq;
    if (sq) {
      highlightGroup.position.set(sq.cx, 0, sq.cz);
      highlightGroup.visible = true;
      addrCodeEl.textContent = sq.code;
      addrTitleEl.textContent = explicitTitle || sq.address.replace(`${sq.code} · `, '');
      const blkList = sq.blocks.slice(0, 3).map((b) => b.short).join(', ');
      addrSubEl.textContent = blkList
        ? `${sq.sector} · ${GRID_SIZE}m × ${GRID_SIZE}m · ${blkList}`
        : `${sq.sector} · ${GRID_SIZE}m × ${GRID_SIZE}m Campus Grid Square`;
      addressBar.hidden = false;
    } else if (explicitTitle) {
      highlightGroup.visible = false;
      addrCodeEl.textContent = 'NSUT';
      addrTitleEl.textContent = explicitTitle;
      addrSubEl.textContent = 'NSUT Dwarka Sector-3 Campus';
      addressBar.hidden = false;
    }
    overlayDirty = true;
  }

  addrCloseBtn.addEventListener('click', () => {
    addressBar.hidden = true;
    highlightGroup.visible = false;
    selectedSquare = null;
    overlayDirty = true;
  });

  function set2DMode(enable) {
    if (enable === is2D) return;
    if (enable) {
      saved3D = { yaw: state.yaw, pitch: state.pitch };
      is2D = true;
      state.yaw = 0; // crisp North-up 2D map
    } else {
      is2D = false;
      state.yaw = saved3D.yaw;
      state.pitch = saved3D.pitch;
    }
    btn2D.classList.toggle('is-on', is2D);
    btn2D.setAttribute('aria-pressed', String(is2D));
    btn2D.textContent = is2D ? '3D' : '2D';
    updateCamera();
  }

  btn2D.addEventListener('click', () => set2DMode(!is2D));

  btnGrid.addEventListener('click', () => {
    showGrid = !showGrid;
    gridGroup.visible = showGrid;
    btnGrid.classList.toggle('is-on', showGrid);
    btnGrid.setAttribute('aria-pressed', String(showGrid));
    overlayDirty = true;
  });

  btnLabels.addEventListener('click', () => {
    showLabels = !showLabels;
    btnLabels.classList.toggle('is-on', showLabels);
    btnLabels.setAttribute('aria-pressed', String(showLabels));
    overlayDirty = true;
  });

  // ---- Interactive "Did You Know?" Tips Column (starts collapsed) ----
  let showTips = false;
  let activeTipCategory = 'all';

  function setTipsOpen(open) {
    showTips = Boolean(open);
    tipsDrawer.hidden = !showTips;
    btnTips.classList.toggle('is-on', showTips);
    btnTips.setAttribute('aria-pressed', String(showTips));
  }

  function renderTipsList() {
    tipsListEl.textContent = '';
    const list = activeTipCategory === 'all'
      ? CAMPUS_TIPS
      : CAMPUS_TIPS.filter((t) => t.category === activeTipCategory);
    for (const tip of list) {
      const sq = getSquareAt(tip.x, tip.z);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'tip-card';
      const top = document.createElement('div');
      top.className = 'tip-card-top';
      const badge = document.createElement('span');
      badge.className = `tip-badge cat-${tip.category}`;
      badge.textContent = tip.badge;
      const code = document.createElement('span');
      code.className = 'tip-grid-code';
      code.textContent = sq ? sq.code : 'NSUT';
      top.append(badge, code);
      const title = document.createElement('div');
      title.className = 'tip-card-title';
      title.textContent = tip.title;
      const body = document.createElement('div');
      body.className = 'tip-card-body';
      body.textContent = tip.summary;
      card.append(top, title, body);
      card.addEventListener('click', () => {
        selectLocation(tip.x, tip.z, tip.locationLabel);
        flyTarget = { x: tip.x, z: tip.z, dist: tip.dist || 330 };
        if (window.innerWidth <= 640) setTipsOpen(false);
      });
      tipsListEl.appendChild(card);
    }
  }

  for (const cat of TIP_CATEGORIES) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `tip-chip${cat.id === activeTipCategory ? ' is-active' : ''}`;
    chip.textContent = cat.label;
    chip.setAttribute('role', 'tab');
    chip.setAttribute('aria-selected', String(cat.id === activeTipCategory));
    chip.addEventListener('click', () => {
      activeTipCategory = cat.id;
      for (const el of tipsFiltersEl.children) {
        const isAct = el === chip;
        el.classList.toggle('is-active', isAct);
        el.setAttribute('aria-selected', String(isAct));
      }
      renderTipsList();
    });
    tipsFiltersEl.appendChild(chip);
  }
  renderTipsList();

  btnTips.addEventListener('click', () => setTipsOpen(!showTips));
  tipsCloseBtn.addEventListener('click', () => setTipsOpen(false));

  // Search box for jumping straight to any square code (e.g. K15) or block name (e.g. Block 5)
  function renderSearch(q) {
    const items = searchCampus(q, 8);
    searchResults.textContent = '';
    if (!items.length) {
      searchResults.hidden = true;
      return;
    }
    for (const it of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-item';
      const left = document.createElement('div');
      const t = document.createElement('div');
      t.className = 'search-item-title';
      t.textContent = it.title;
      const s = document.createElement('div');
      s.className = 'search-item-sub';
      s.textContent = it.sub;
      left.append(t, s);
      btn.appendChild(left);
      if (it.code) {
        const c = document.createElement('span');
        c.className = 'search-item-code';
        c.textContent = it.code;
        btn.appendChild(c);
      }
      btn.addEventListener('click', () => {
        selectLocation(it.x, it.z, it.kind === 'block' ? it.title : null);
        flyTarget = { x: it.x, z: it.z, dist: 340 };
        searchResults.hidden = true;
        searchInput.blur();
      });
      searchResults.appendChild(btn);
    }
    searchResults.hidden = false;
  }

  searchInput.addEventListener('input', () => renderSearch(searchInput.value));
  searchInput.addEventListener('focus', () => { if (searchInput.value.trim()) renderSearch(searchInput.value); });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const first = searchCampus(searchInput.value, 1)[0];
      if (first) {
        selectLocation(first.x, first.z, first.kind === 'block' ? first.title : null);
        flyTarget = { x: first.x, z: first.z, dist: 340 };
        searchResults.hidden = true;
        searchInput.blur();
      }
    } else if (e.key === 'Escape') {
      searchResults.hidden = true;
      searchInput.blur();
    }
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#map-nav')) searchResults.hidden = true;
  });

  function updateCamera() {
    state.tx = THREE.MathUtils.clamp(state.tx, -380, 320);
    state.tz = THREE.MathUtils.clamp(state.tz, -400, 380);
    state.dist = THREE.MathUtils.clamp(state.dist, 95, 1150);
    state.pitch = THREE.MathUtils.clamp(state.pitch, 0.30, 1.50);

    if (is2D) {
      // True top-down OrthographicCamera — zero perspective lean, razor-sharp 18m squares!
      const aspect = window.innerWidth / Math.max(1, window.innerHeight);
      const halfH = state.dist * 0.44;
      const halfW = halfH * aspect;
      orthoCam.left = -halfW;
      orthoCam.right = halfW;
      orthoCam.top = halfH;
      orthoCam.bottom = -halfH;
      orthoCam.position.set(state.tx, 900, state.tz);
      orthoCam.up.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
      orthoCam.lookAt(state.tx, 0, state.tz);
      orthoCam.updateProjectionMatrix();
    } else {
      const cp = Math.cos(state.pitch);
      const sp = Math.sin(state.pitch);
      perspCam.position.set(
        state.tx + Math.sin(state.yaw) * cp * state.dist,
        sp * state.dist,
        state.tz + Math.cos(state.yaw) * cp * state.dist
      );
      perspCam.up.set(0, 1, 0);
      perspCam.lookAt(state.tx, 0, state.tz);
    }
  }

  function panByScreen(dx, dy) {
    const scale = state.dist * 0.00115;
    const sinY = Math.sin(state.yaw);
    const cosY = Math.cos(state.yaw);
    const moveX = (-dx * cosY - dy * sinY) * scale;
    const moveZ = (dx * sinY - dy * cosY) * scale;
    state.tx += moveX;
    state.tz += moveZ;
    vel.tx = moveX * 0.55;
    vel.tz = moveZ * 0.55;
    flyTarget = null;
  }

  // Pointer & Google Maps multi-touch controls (1-finger pan, 2-finger pinch/twist/tilt, click building)
  const pointers = new Map();
  let lastSingle = null;
  let lastPinch = null;
  let tapStart = null;
  let dragMode = 'pan';

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPt = new THREE.Vector3();

  function pickBuildingOrSquare(clientX, clientY) {
    ndc.x = (clientX / window.innerWidth) * 2 - 1;
    ndc.y = -(clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(ndc, getActiveCamera());
    const hits = raycaster.intersectObjects(pickMeshes, false);
    if (hits.length) {
      const info = hits[0].object.userData;
      selectLocation(info.cx, info.cz, info.name);
      flyTarget = { x: info.cx, z: info.cz, dist: Math.min(state.dist, 420) };
      return;
    }
    // Otherwise select the exact 50m × 50m campus grid square clicked on the ground!
    if (raycaster.ray.intersectPlane(groundPlane, hitPt)) {
      const sq = getSquareAt(hitPt.x, hitPt.z);
      if (sq) {
        selectLocation(sq.cx, sq.cz, null);
      }
    }
  }

  function pinchMetrics() {
    const arr = Array.from(pointers.values());
    const dx = arr[1].x - arr[0].x;
    const dy = arr[1].y - arr[0].y;
    return { dist: Math.max(8, Math.hypot(dx, dy)), angle: Math.atan2(dy, dx), cy: (arr[0].y + arr[1].y) * 0.5 };
  }

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.classList.add('is-dragging');
    if (pointers.size === 1) {
      dragMode = (e.button === 2 || e.shiftKey) ? 'orbit' : (e.ctrlKey ? 'tilt' : 'pan');
      lastSingle = { x: e.clientX, y: e.clientY };
      tapStart = { x: e.clientX, y: e.clientY, t: performance.now() };
      lastPinch = null;
    } else if (pointers.size === 2) {
      lastPinch = pinchMetrics();
      tapStart = null;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 1 && lastSingle) {
      const dx = e.clientX - lastSingle.x;
      const dy = e.clientY - lastSingle.y;
      lastSingle = { x: e.clientX, y: e.clientY };
      if (dragMode === 'orbit') {
        state.yaw -= dx * 0.006;
        state.pitch += dy * 0.005;
        flyTarget = null;
      } else if (dragMode === 'tilt') {
        state.pitch += dy * 0.006;
        flyTarget = null;
      } else {
        panByScreen(dx, dy);
      }
    } else if (pointers.size === 2 && lastPinch) {
      const m = pinchMetrics();
      state.dist *= THREE.MathUtils.clamp(lastPinch.dist / m.dist, 0.85, 1.18);
      state.yaw += m.angle - lastPinch.angle;
      state.pitch += (m.cy - lastPinch.cy) * 0.004;
      lastPinch = m;
      flyTarget = null;
    }
  });

  function endPointer(e) {
    if (tapStart && pointers.size === 1 && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) < 7 && performance.now() - tapStart.t < 280) {
      pickBuildingOrSquare(e.clientX, e.clientY);
    }
    pointers.delete(e.pointerId);
    if (pointers.size === 0) {
      lastSingle = null;
      lastPinch = null;
      tapStart = null;
      canvas.classList.remove('is-dragging');
    } else if (pointers.size === 1) {
      const rem = Array.from(pointers.values())[0];
      lastSingle = { x: rem.x, y: rem.y };
      lastPinch = null;
    }
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    state.dist *= Math.exp(e.deltaY * 0.0012);
    flyTarget = null;
  }, { passive: false });

  // Keyboard pan/rotate/reset (skip when typing inside search box!)
  const keys = new Set();
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const k = e.key.toLowerCase();
    if (k === 'r') { flyTarget = { x: DEFAULT_STATE.tx, z: DEFAULT_STATE.tz, dist: DEFAULT_STATE.dist }; if (!is2D) { state.yaw = DEFAULT_STATE.yaw; state.pitch = DEFAULT_STATE.pitch; } else { state.yaw = 0; } return; }
    if (k === 'g') { btnGrid.click(); return; }
    if (k === '2') { set2DMode(!is2D); return; }
    if (k === 't') { setTipsOpen(!showTips); return; }
    keys.add(k);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (!w || !h) return;
    perspCam.aspect = w / h;
    perspCam.updateProjectionMatrix();
    updateCamera();
    renderer.setSize(w, h, false);
    overlayDirty = true;
  });

  // Expose tiny QA helper (with draw-call & triangle telemetry)
  window.__nsutMap = {
    setView(v) { Object.assign(state, v); flyTarget = null; updateCamera(); overlayDirty = true; },
    set2D(flag) { set2DMode(Boolean(flag)); overlayDirty = true; },
    selectSquare(code) {
      const sq = GRID_SQUARES.find((s) => s.code === String(code).toUpperCase());
      if (sq) { selectLocation(sq.cx, sq.cz, null); flyTarget = { x: sq.cx, z: sq.cz, dist: 340 }; }
      return sq || null;
    },
    getState() {
      return {
        ...state,
        is2D,
        campusBuildings: ENRICHED_BUILDINGS.length,
        plants: SATELLITE_PLANTS.length,
        hedges: OSM_HEDGES.length,
        benches: OSM_BENCHES.length,
        gridSize: GRID_SIZE,
        gridSquares: GRID_SQUARES.length,
        selectedSquare: selectedSquare ? selectedSquare.code : null,
        showGrid,
        showLabels,
        pins: LANDMARK_PINS.length,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles
      };
    }
  };

  // Dirty-gated DOM overlay updater — 0.00ms idle CPU/DOM work & cached display state while dragging!
  let lastOverlayKey = '';
  const setVis = (item, vis, mode) => {
    if (item._vis !== vis) {
      item._vis = vis;
      item.el.style.display = vis ? mode : 'none';
    }
  };

  function renderOverlays(w, h) {
    const key = `${state.tx.toFixed(1)},${state.tz.toFixed(1)},${state.dist.toFixed(1)},${state.yaw.toFixed(3)},${state.pitch.toFixed(3)},${is2D ? 1 : 0},${showGrid ? 1 : 0},${showLabels ? 1 : 0},${selectedSquare ? selectedSquare.code : ''},${w}x${h}`;
    if (!overlayDirty && key === lastOverlayKey) return;
    overlayDirty = false;
    lastOverlayKey = key;

    const cam = getActiveCamera();
    // 1. Landmark icon pins
    const pinRects = [];
    for (const item of pinEls) {
      item.vec.set(item.p.x, item.p.y, item.p.z).project(cam);
      if (item.vec.z > 1 || item.vec.x < -1.04 || item.vec.x > 1.04 || item.vec.y < -1.04 || item.vec.y > 1.04) {
        if (item._vis !== false) { item._vis = false; item.btn.style.display = 'none'; }
        continue;
      }
      const px = (item.vec.x * 0.5 + 0.5) * w;
      const py = (-item.vec.y * 0.5 + 0.5) * h;
      if (item._vis !== true) { item._vis = true; item.btn.style.display = 'flex'; }
      item.btn.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0)`;
      pinRects.push([px - 15, py - 28, px + 15, py + 2]);
    }

    // 2. Clean de-cluttered block name tags (offset +14px below pin tip so major blocks ALWAYS show their name!)
    const showMinor = state.dist < 420;
    const placed = [...pinRects];
    for (const item of blockLabelEls) {
      if (!showLabels || (!item.major && !showMinor)) {
        setVis(item, false, 'block');
        continue;
      }
      item.vec.set(item.x, item.y, item.z).project(cam);
      if (item.vec.z > 1 || item.vec.x < -0.94 || item.vec.x > 0.94 || item.vec.y < -0.92 || item.vec.y > 0.90) {
        setVis(item, false, 'block');
        continue;
      }
      const px = (item.vec.x * 0.5 + 0.5) * w;
      const py = (-item.vec.y * 0.5 + 0.5) * h + (item.offsetY || 0);
      const hw = item.wEst * 0.5;
      const hh = 11;
      if (px - hw < 8 || px + hw > w - 8 || py - hh < 8 || py + hh > h - 8) { setVis(item, false, 'block'); continue; }
      if (px - hw < 385 && py - hh < 62) { setVis(item, false, 'block'); continue; }
      let overlaps = false;
      if (!item.forceShow) {
        for (let i = 0; i < placed.length; i++) {
          const r = placed[i];
          if (px + hw > r[0] && px - hw < r[2] && py + hh > r[1] && py - hh < r[3]) {
            overlaps = true; break;
          }
        }
      }
      if (overlaps) {
        setVis(item, false, 'block');
        continue;
      }
      placed.push([px - hw, py - hh, px + hw, py + hh]);
      setVis(item, true, 'block');
      item.el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%)`;
    }

    // 3. Pooled 18m grid square code labels (sparse reference codes in overview, denser on zoom, always on selected!)
    let poolIdx = 0;
    if (showGrid) {
      const step = state.dist <= 240 ? 1 : state.dist <= 440 ? 2 : 5;
      const radiusSq = (state.dist <= 240 ? 130 : state.dist <= 440 ? 220 : 480) ** 2;
      for (let s = 0; s < GRID_SQUARES.length && poolIdx < GRID_LABEL_POOL_SIZE; s++) {
        const sq = GRID_SQUARES[s];
        const isSel = selectedSquare && sq.code === selectedSquare.code;
        if (!isSel) {
          if (step > 1 && ((sq.col % step) !== 0 || (sq.row % step) !== 0)) continue;
          const dx = sq.cx - state.tx, dz = sq.cz - state.tz;
          if (dx * dx + dz * dz > radiusSq) continue;
        }
        tmpGridVec.set(sq.cx, 0.7, sq.cz).project(cam);
        if (tmpGridVec.z > 1 || tmpGridVec.x < -0.94 || tmpGridVec.x > 0.94 || tmpGridVec.y < -0.90 || tmpGridVec.y > 0.90) continue;
        const px = (tmpGridVec.x * 0.5 + 0.5) * w;
        const py = (-tmpGridVec.y * 0.5 + 0.5) * h;
        if (px < 390 && py < 62) continue;
        if (!isSel) {
          let overlaps = false;
          for (let i = 0; i < placed.length; i++) {
            const r = placed[i];
            if (px + 18 > r[0] && px - 18 < r[2] && py + 10 > r[1] && py - 10 < r[3]) {
              overlaps = true; break;
            }
          }
          if (overlaps) continue;
        }
        placed.push([px - 18, py - 10, px + 18, py + 10]);
        const el = gridLabelPool[poolIdx++];
        if (el.textContent !== sq.code) el.textContent = sq.code;
        if (el._vis !== true) { el._vis = true; el.style.display = 'block'; }
        el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%)`;
      }
    }
    for (let i = poolIdx; i < GRID_LABEL_POOL_SIZE; i++) {
      const el = gridLabelPool[i];
      if (el._vis !== false) { el._vis = false; el.style.display = 'none'; }
    }
  }

  // Bake static shadow map ONCE before first render (0.00ms shadow pass cost on every subsequent frame!)
  renderer.shadowMap.needsUpdate = true;

  let prev = performance.now();
  let lastIdleRender = 0;
  let lastCamSig = '';
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;

    // Keyboard pan & yaw
    const kp = 420 * (state.dist / 800) * dt;
    let moved = false;
    if (keys.has('w') || keys.has('arrowup')) { panByScreen(0, kp); moved = true; }
    if (keys.has('s') || keys.has('arrowdown')) { panByScreen(0, -kp); moved = true; }
    if (keys.has('a') || keys.has('arrowleft')) { panByScreen(kp, 0); moved = true; }
    if (keys.has('d') || keys.has('arrowright')) { panByScreen(-kp, 0); moved = true; }
    if (keys.has('q')) { state.yaw += 1.2 * dt; moved = true; }
    if (keys.has('e')) { state.yaw -= 1.2 * dt; moved = true; }

    if (flyTarget) {
      const k = 1 - Math.exp(-5.5 * dt);
      state.tx += (flyTarget.x - state.tx) * k;
      state.tz += (flyTarget.z - state.tz) * k;
      state.dist += (flyTarget.dist - state.dist) * k;
      moved = true;
      if (Math.hypot(flyTarget.x - state.tx, flyTarget.z - state.tz) < 0.8 && Math.abs(flyTarget.dist - state.dist) < 1) {
        flyTarget = null;
      }
    } else if (pointers.size === 0 && (Math.abs(vel.tx) > 0.02 || Math.abs(vel.tz) > 0.02)) {
      state.tx += vel.tx;
      state.tz += vel.tz;
      vel.tx *= 0.86;
      vel.tz *= 0.86;
      moved = true;
    } else if (pointers.size === 0) {
      vel.tx = 0;
      vel.tz = 0;
    }

    const camSig = `${state.tx.toFixed(2)},${state.tz.toFixed(2)},${state.dist.toFixed(2)},${state.yaw.toFixed(4)},${state.pitch.toFixed(4)},${is2D ? 1 : 0},${showGrid ? 1 : 0},${showLabels ? 1 : 0},${selectedSquare ? selectedSquare.code : ''}`;
    const active = moved || pointers.size > 0 || camSig !== lastCamSig || overlayDirty;
    if (!active && now - lastIdleRender < 90) return; // Gentle ~11fps idle shimmer, instant 60fps on any movement!
    lastIdleRender = now;
    lastCamSig = camSig;

    updateCamera();
    if (flagMesh) {
      const fPos = flagMesh.geometry.attributes.position;
      const t = now * 0.004;
      for (let i = 0; i < fPos.count; i++) {
        const fx = fPos.getX(i);
        fPos.setZ(i, Math.sin(fx * 0.7 - t) * 0.32 * ((fx + 4.25) / 8.5));
      }
      fPos.needsUpdate = true;
    }
    if (ftnJet) {
      const s = 0.85 + Math.sin(now * 0.006) * 0.16;
      ftnJet.scale.set(1, s, 1);
    }
    renderer.render(scene, getActiveCamera());
    renderOverlays(window.innerWidth, window.innerHeight);
    window.__nsutMapReady = true;
  }

  updateCamera();
  requestAnimationFrame(animate);
}

initMap();
