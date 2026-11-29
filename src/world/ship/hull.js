// Hull form of the S.S. Meridian.
//
// One analytic half-breadth function, halfBeam(x, y), defines the whole shell: a fine entry behind a near-vertical
// stem, flare forward, a full midsection with slight tumblehome, a long run and an overhanging counter stern.
// The lofted plating, the decks that sit on it and every fitting that has to touch the plating are all sampled
// from that single function, so nothing floats or interpenetrates.
//
// Ship-local frame: +X bow, +Y up, +Z starboard, origin amidships at the waterline.

import * as THREE from 'three';
import { SHIP } from '../../config.js';
import { clamp, lerp, smoothstep } from '../../core/mathx.js';

export const HALF_L = SHIP.length / 2;
export const HALF_B = SHIP.beam / 2;
export const DRAFT = SHIP.draft;
export const WEATHER = SHIP.deckY.weather;

/** Fore-and-aft arrangement and the handful of numbers every builder shares (metres, ship-local). */
export const LAYOUT = {
  fcBreak: 66, // aft end of the raised forecastle
  houseFwd: 50, // front of the superstructure
  houseAft: -62, // aft end of the superstructure
  poopBreak: -76, // front of the raised poop
  raise: 2.4, // forecastle / poop deck height above the sheer line
  bulwark: 1.15, // solid bulwark along the well decks
  bowBulwark: 1.1, // solid bulwark around the stem head
  bowBulwarkFrom: 86,
  bowBulwarkFull: 90,
  // the covered promenade galleries (A deck), one each side, open to the sea outboard
  galleryFwd: 46, // forward end wall
  galleryAft: -59, // aft end wall
  galleryWallZ: 7.05, // inboard wall
  galleryRailZ: 10.25, // rail and stanchion line (the plating is at 10.39)
  galleryWalkZ: 8.9, // the strolling line
  galleryLampZ: 9.6, // row of ceiling lamps, just outboard of the walk line
  galleryBeam: 0.14, // depth of the ceiling beams: 2.61 m clear under them
  galleryCeilY: SHIP.deckY.promenade + 2.75, // underside of the boat deck; 2.57 m clear under the beams
  bay: 2.5, // stanchion spacing
  boatEdgeZ: 10.7, // boat deck edge (overhangs the plating a little)
  // lighting zones along the length: 0 forward, 1 midships, 2 aft (the boundaries fall on stanchion lines)
  zoneFwd: 19,
  zoneAft: -26,
  funnelX: [24, -3, -30].slice(0, SHIP.funnels),
  funnelRake: 0.075, // run per rise, aft
  funnelA: 3.3, // funnel semi-axis fore-and-aft
  funnelB: 2.4, // funnel semi-axis athwartships
  mastRake: 0.052,
  mainmastX: -66,
};

// ---------------------------------------------------------------------------------------------- profile

/** Height of the sheer line (hull side top / well-deck level): flat amidships, rising toward bow and stern. */
export function sheerY(x) {
  if (x > 40) {
    const t = (x - 40) / (HALF_L - 40);
    return WEATHER + 1.5 * t * t;
  }
  if (x < -50) {
    const t = (-x - 50) / (HALF_L - 50);
    return WEATHER + 1.0 * t * t;
  }
  return WEATHER;
}

/** Walking surface of the open decks: forecastle, well decks, poop (not defined under the superstructure). */
export function deckY(x) {
  return sheerY(x) + (x > LAYOUT.fcBreak || x < LAYOUT.poopBreak ? LAYOUT.raise : 0);
}

/** Top edge of the plating: forecastle (with its bow bulwark), well-deck bulwarks, sheer line amidships, poop. */
export function topY(x) {
  const s = sheerY(x);
  if (x > LAYOUT.fcBreak) return s + LAYOUT.raise + LAYOUT.bowBulwark * smoothstep(LAYOUT.bowBulwarkFrom, LAYOUT.bowBulwarkFull, x);
  if (x > LAYOUT.houseFwd) return s + LAYOUT.bulwark;
  if (x >= LAYOUT.houseAft) return s;
  if (x >= LAYOUT.poopBreak) return s + LAYOUT.bulwark;
  return s + LAYOUT.raise;
}

const STEM_WL = HALF_L - 0.8; // the stem at the waterline
const STEM_RAKE = HALF_L - STEM_WL;
const STEM_TOP_Y = sheerY(HALF_L) + LAYOUT.raise + LAYOUT.bowBulwark;
const FOREFOOT = 4.5; // how far the forefoot is cut back at the keel

const KNUCKLE_X = -(HALF_L - 0.8); // the counter's knuckle
const KNUCKLE_Y = 6;
const STERN_TOP_Y = sheerY(-HALF_L) + LAYOUT.raise;
const POST_X = -(HALF_L - 8); // sternpost at the waterline
const POST_Y = 0.5;
const POST_SLOPE = 0.3;
const COUNTER_EXP = 0.6;

/** x of the stem at height y. */
export function stemX(y) {
  if (y >= 0) return STEM_WL + STEM_RAKE * Math.min(1, y / STEM_TOP_Y);
  const d = Math.min(1, -y / DRAFT);
  return STEM_WL - FOREFOOT * (1 - Math.sqrt(1 - d * d));
}

/** x of the stern profile (taffrail, counter, sternpost) at height y. */
export function sternX(y) {
  if (y >= KNUCKLE_Y) return KNUCKLE_X - 0.8 * Math.min(1, (y - KNUCKLE_Y) / (STERN_TOP_Y - KNUCKLE_Y));
  if (y >= POST_Y) return POST_X - (POST_X - KNUCKLE_X) * Math.pow((y - POST_Y) / (KNUCKLE_Y - POST_Y), COUNTER_EXP);
  return POST_X + POST_SLOPE * (POST_Y - y);
}

/** Lowest point of the centreline profile at station x (the keel, the forefoot, the counter). */
export function bottomY(x) {
  if (x > STEM_WL) return Math.min(1, (x - STEM_WL) / STEM_RAKE) * STEM_TOP_Y;
  if (x > STEM_WL - FOREFOOT) {
    const c = 1 - (STEM_WL - x) / FOREFOOT;
    return -DRAFT * Math.sqrt(Math.max(0, 1 - c * c));
  }
  if (x < KNUCKLE_X) return KNUCKLE_Y + (STERN_TOP_Y - KNUCKLE_Y) * Math.min(1, (KNUCKLE_X - x) / 0.8);
  if (x < POST_X) return POST_Y + (KNUCKLE_Y - POST_Y) * Math.pow((POST_X - x) / (POST_X - KNUCKLE_X), 1 / COUNTER_EXP);
  if (x < POST_X + POST_SLOPE * (POST_Y + DRAFT)) return POST_Y - (x - POST_X) / POST_SLOPE;
  return -DRAFT;
}

// ---------------------------------------------------------------------------------------------- sections

/** The midship section: maximum beam at the waterline, slight tumblehome above, a firm bilge below. */
function midBeam(y) {
  if (y >= 0) return HALF_B - 0.4 * Math.pow(y / WEATHER, 1.6);
  const d = Math.min(1, -y / DRAFT);
  return HALF_B * Math.pow(Math.max(0, 1 - Math.pow(d, 5)), 0.2);
}

const ENTRANCE = 66; // length of the entry

/** 0 at the stem .. 1 where the entry has filled out. Fuller high up (flare), finer toward the keel. */
function fwdFactor(x, y) {
  const s = stemX(y) - x;
  if (s <= 0) return 0;
  if (s >= ENTRANCE) return 1;
  const n = y >= 0 ? 3.6 + Math.pow(y / WEATHER, 1.3) : 3.6 - 1.9 * Math.pow(Math.min(1, -y / DRAFT), 0.8);
  return 1 - Math.pow(1 - s / ENTRANCE, n);
}

/** 0 at the stern profile .. 1 where the run has filled out. Pointed at the waterline, round above the knuckle. */
function aftFactor(x, y) {
  const s = x - sternX(y);
  if (s <= 0) return 0;
  const k = smoothstep(0, KNUCKLE_Y, y);
  const d = y < 0 ? Math.min(1, -y / DRAFT) : 0;
  const len = lerp(62, 37.2, k) + 12 * d;
  if (s >= len) return 1;
  const m = lerp(2.6, 2.4, k) - 0.7 * d;
  return Math.pow(1 - Math.pow(1 - s / len, m), 1 / lerp(1, 2, k));
}

/** Half-breadth of the hull (distance from the centreline to the plating) at ship-local (x, y). 0 outside the hull. */
export function halfBeam(x, y) {
  if (y < -DRAFT) return 0;
  return midBeam(y) * fwdFactor(x, y) * aftFactor(x, y);
}

const _e = 0.02;

/**
 * Point on the plating and its outward normal.
 * @param {number} side +1 starboard, -1 port
 */
export function hullSurface(x, y, side = 1, pos = new THREE.Vector3(), normal = new THREE.Vector3()) {
  const z = halfBeam(x, y);
  const zx1 = halfBeam(x + _e, y);
  const zx0 = halfBeam(x - _e, y);
  const zy1 = halfBeam(x, y + _e);
  const zy0 = halfBeam(x, y - _e);
  // On the centreline profile (z = 0) the function has a kink: use the one-sided slope pointing into the hull.
  const onEdge = z <= 1e-6;
  const dzdx = onEdge ? (zx1 > zx0 ? zx1 / _e : -zx0 / _e) : (zx1 - zx0) / (2 * _e);
  const dzdy = onEdge ? (zy1 > zy0 ? zy1 / _e : -zy0 / _e) : (zy1 - zy0) / (2 * _e);
  pos.set(x, y, z * side);
  normal.set(-dzdx, -dzdy, 1).normalize();
  normal.z *= side;
  return pos;
}

// ---------------------------------------------------------------------------------------------- texture space

/**
 * Hull texture space: plating height h (see hullH) from lo to hi maps to v = 0..1 (clamped below lo), and one texture
 * tile spans tileX metres fore-and-aft (u = x / tileX), painted on a width x height canvas.
 */
export const HULL_TEX = { lo: -3.5, hi: 15.5, tileX: 98, width: 2048, height: 512 };

/**
 * Plating height: equals y below the waterline, is stretched so the sheer line is always h = WEATHER, and counts
 * metres above the sheer line beyond that. Strakes, the sheer stripe and porthole rows follow h, so they sweep up
 * toward the bow and stern with the sheer as real plating does.
 */
export function hullH(x, y) {
  if (y <= 0) return y;
  const s = sheerY(x);
  return y <= s ? (y / s) * WEATHER : WEATHER + (y - s);
}

/** Inverse of hullH. */
export function hullY(x, h) {
  if (h <= 0) return h;
  const s = sheerY(x);
  return h <= WEATHER ? (h / WEATHER) * s : s + (h - WEATHER);
}

// ---------------------------------------------------------------------------------------------- lofting

const MASTER_STATIONS = [
  -98, -97.92, -97.8, -97.6, -97.2, -96.7, -96, -95.1, -94, -92.8, -91.5, -90.4, -90, -89.4, -88.4, -87.15, -85.5, -83,
  -80, -76, -72.5, -69, -65.5, -62, -56, -50, -44, -38, -32, -26, -18, -9, 0, 9, 19, 26, 32, 38, 44, 50, 54, 58, 62, 66,
  70, 74, 78, 81, 84, 86, 87, 88, 89, 90, 91.4, 92.7, 93.6, 94.5, 95.3, 96, 96.6, 97, 97.2, 97.35, 97.5, 97.65, 97.8, 97.9,
  98,
];

/** Loft stations between x0 and x1 inclusive. Builders that share an edge with the hull must use the same list. */
export function stations(x0, x1) {
  const list = MASTER_STATIONS.filter((x) => x > x0 + 1e-6 && x < x1 - 1e-6);
  return [x0, ...list, x1];
}

// Fixed row heights keep neighbouring stations (and neighbouring segments) vertex-for-vertex aligned.
const LEVELS = [8.6, 7.2, KNUCKLE_Y, 5, 4, 3, 2, 1.2, POST_Y, 0, -1, -2.5, -4.5, -6.5, -8, -8.7, -8.95, -DRAFT];

const SEGMENTS = [
  [-HALF_L, LAYOUT.poopBreak, (x) => sheerY(x) + LAYOUT.raise],
  [LAYOUT.poopBreak, LAYOUT.houseAft, (x) => sheerY(x) + LAYOUT.bulwark],
  [LAYOUT.houseAft, LAYOUT.houseFwd, (x) => sheerY(x)],
  [LAYOUT.houseFwd, LAYOUT.fcBreak, (x) => sheerY(x) + LAYOUT.bulwark],
  [LAYOUT.fcBreak, HALF_L, (x) => sheerY(x) + LAYOUT.raise + LAYOUT.bowBulwark * smoothstep(LAYOUT.bowBulwarkFrom, LAYOUT.bowBulwarkFull, x)],
];

/** The shell plating, both sides, as one indexed geometry with analytic normals and side-projected UVs. */
export function buildHullGeometry() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const index = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (const [x0, x1, top] of SEGMENTS) {
    const xs = stations(x0, x1);
    for (const side of [1, -1]) {
      const base = positions.length / 3;
      let rows = 0;
      for (const x of xs) {
        const t = top(x);
        const s = sheerY(x);
        const bot = Math.min(bottomY(x), t);
        const ys = [t];
        if (top(0.5 * (x0 + x1)) > sheerY(0.5 * (x0 + x1)) + 1e-3) ys.push(Math.min(s, t));
        for (const level of LEVELS) ys.push(level);
        rows = ys.length;
        for (const raw of ys) {
          const y = clamp(raw, bot, t);
          hullSurface(x, y, side, p, n);
          positions.push(p.x, p.y, p.z);
          normals.push(n.x, n.y, n.z);
          uvs.push(x / HULL_TEX.tileX, (hullH(x, y) - HULL_TEX.lo) / (HULL_TEX.hi - HULL_TEX.lo));
        }
      }
      const same = (a, b) =>
        Math.abs(positions[a * 3] - positions[b * 3]) < 1e-6 &&
        Math.abs(positions[a * 3 + 1] - positions[b * 3 + 1]) < 1e-6 &&
        Math.abs(positions[a * 3 + 2] - positions[b * 3 + 2]) < 1e-6;
      const tri = (a, b, c) => {
        if (same(a, b) || same(b, c) || same(a, c)) return;
        if (side > 0) index.push(a, b, c);
        else index.push(a, c, b);
      };
      for (let i = 0; i < xs.length - 1; i++) {
        for (let j = 0; j < rows - 1; j++) {
          const a = base + i * rows + j; // upper, aft
          const b = a + 1; // lower, aft
          const c = base + (i + 1) * rows + j + 1; // lower, forward
          const d = c - 1; // upper, forward
          tri(a, b, c);
          tri(a, c, d);
        }
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  return g;
}

/**
 * x of the plating at half-breadth |z| and height y, searching aft of amidships (aft = true) or forward of it.
 * Used to wrap lettering and other decals around the counter and the bow.
 */
export function hullXAt(z, y, aft) {
  let lo = aft ? sternX(y) : 0;
  let hi = aft ? 0 : stemX(y);
  for (let i = 0; i < 40; i++) {
    const mid = 0.5 * (lo + hi);
    const inside = halfBeam(mid, y) >= Math.abs(z);
    if (aft ? inside : !inside) hi = mid;
    else lo = mid;
  }
  return 0.5 * (lo + hi);
}
