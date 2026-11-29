// The ship's fabric: shell plating, bulwarks, planked decks, the superstructure with its two covered promenade
// galleries, the boat-deck houses and bridge, and the funnels. Writes into a Kit (see kit.js); returns nothing.

import * as THREE from 'three';
import { SHIP } from '../../config.js';
import { RNG } from '../../core/mathx.js';
import { LAYOUT, HULL_TEX, sheerY, deckY, topY, halfBeam, hullSurface, hullH, stations, buildHullGeometry, stemX } from './hull.js';
import { gridGeo } from './geo.js';
import { trs } from './kit.js';

const PROM = SHIP.deckY.promenade;
const BOAT = SHIP.deckY.boat;
const CEIL = LAYOUT.galleryCeilY;
const WALL_Z = LAYOUT.galleryWallZ;
const EDGE_Z = LAYOUT.boatEdgeZ;
const HOUSE_FWD = LAYOUT.houseFwd;
const HOUSE_AFT = LAYOUT.houseAft;
const G_FWD = LAYOUT.galleryFwd;
const G_AFT = LAYOUT.galleryAft;

/** Shared paint colours (sRGB) for vertex-coloured parts. */
export const COLORS = {
  white: 0xffffff,
  cream: 0xe8e2d0,
  buff: 0xb48a52,
  black: 0x141414,
  iron: 0x2c2e32,
  red: 0x9c2f2a,
  ventRed: 0xa8322a,
  brass: 0xc9a24a,
  canvas: 0xbfb6a0,
  tarp: 0x3e463a,
  wood: 0xffffff,
  hullNavy: 0x1c2636,
  antifoul: 0x8c2f24,
};

/** Stations of the boat-deck houses, shared with the fittings builder (boats, vents and lamps avoid them). */
export const HOUSES = {
  wheelhouse: { x0: 42, x1: 46.5, z: 4.5, top: 19.0 },
  bridgeFront: 49.9,
  wing: { x0: 46.8, x1: 49.9, z: 12.3 },
  officers: { x0: 29, x1: 41.4, z: 6.0, top: BOAT + 2.6 },
  central: { x0: -54, x1: 19.5, z: 5.0, top: BOAT + 2.4 },
  casing: { x0: 19.5, x1: 28.6, z: 3.7, top: BOAT + 1.8 },
  poopHouse: { x0: -92, x1: -86.5, z: 3.0, top: 0 },
};

const _p = new THREE.Vector3();
const _n = new THREE.Vector3();

const hullUV = (p) => [p[0] / HULL_TEX.tileX, (hullH(p[0], p[1]) - HULL_TEX.lo) / (HULL_TEX.hi - HULL_TEX.lo)];
const metricUV = (p) => [p[0] / 4, p[1] / 4];

/** Plating between yLo(x) and yHi(x), optionally moved along its normal (negative = inboard) and turned inside out. */
function plating(x0, x1, yLo, yHi, side, { offset = 0, inner = false, uv = 'hull', rows = 4 } = {}) {
  const xs = stations(x0, x1);
  return gridGeo(
    xs.length,
    rows + 1,
    (i, j) => {
      const x = xs[i];
      const lo = yLo(x);
      const y = lo + (yHi(x) - lo) * (j / rows);
      hullSurface(x, y, side, _p, _n);
      return [_p.x + _n.x * offset, _p.y + _n.y * offset, _p.z + _n.z * offset];
    },
    (i, j, p) => (uv === 'hull' ? hullUV(p) : metricUV(p)),
    side < 0 !== inner,
  );
}

/**
 * A decal patch lying just off the plating over x0..x1 and y0..y1 with UVs 0..1 (u along x, reversed with `mirrorU`).
 * Used for the bow lettering and the damage gash.
 */
export function platingPatch(x0, x1, y0, y1, side, { offset = 0.03, mirrorU = false, nu = 10, nv = 3 } = {}) {
  return gridGeo(
    nu + 1,
    nv + 1,
    (i, j) => {
      hullSurface(x0 + ((x1 - x0) * i) / nu, y0 + ((y1 - y0) * j) / nv, side, _p, _n);
      return [_p.x + _n.x * offset, _p.y + _n.y * offset, _p.z + _n.z * offset];
    },
    (i, j) => [mirrorU ? 1 - i / nu : i / nu, j / nv],
    side < 0,
  );
}

/** Planked deck between x0 and x1 at height yFn(x), half-width wFn(x). */
function deckStrip(x0, x1, yFn, wFn) {
  const xs = stations(x0, x1);
  return gridGeo(
    xs.length,
    2,
    (i, j) => {
      const x = xs[i];
      const w = Math.max(0, wFn(x));
      return [x, yFn(x), j === 0 ? w : -w];
    },
    (i, j, p) => [p[0] / 4, p[2] / 4],
  );
}

/** Varnished capping rail along the top edge of the plating (bulwark tops, deck edges). */
function capStrip(x0, x1, yFn, side, inset = 0.22) {
  const xs = stations(x0, x1);
  return gridGeo(
    xs.length,
    2,
    (i, j) => {
      const x = xs[i];
      const y = yFn(x);
      const w = halfBeam(x, y);
      return [x, y + 0.04, side * (j === 0 ? w + 0.04 : Math.max(0, w - inset))];
    },
    (i, j, p) => [p[0], p[2]],
    side < 0,
  );
}

/** Transverse bulkhead at x filling the hull section between y0 and y1, facing dir (+1 forward, -1 aft). */
function bulkhead(x, y0, y1, dir, inset = 0.05) {
  const n = 6;
  return gridGeo(
    n + 1,
    2,
    (i, j) => {
      const y = y0 + ((y1 - y0) * i) / n;
      const w = Math.max(0, halfBeam(x, y) - inset);
      return [x, y, j === 0 ? -w : w];
    },
    (i, j, p) => [p[2] / 4, p[1] / 4],
    dir < 0,
  );
}

/** Flat wall in the x-y plane at z, facing +Z (facing = 1) or -Z. */
function wallZ(x0, x1, y0, y1, z, facing) {
  return gridGeo(2, 2, (i, j) => [i ? x1 : x0, j ? y1 : y0, z], (i, j, p) => [p[0] / 4, p[1] / 4], facing < 0);
}

/** Flat horizontal panel facing down (ceilings) between the given corners. */
function ceiling(x0, x1, z0, z1, y) {
  return gridGeo(2, 2, (i, j) => [i ? x1 : x0, y, j ? z1 : z0], (i, j, p) => [p[0] / 4, p[2] / 4]);
}

// -------------------------------------------------------------------------------------------------- hull

function buildHull(kit) {
  kit.add('hull', buildHullGeometry());
  const fcBreak = LAYOUT.fcBreak;
  const poopBreak = LAYOUT.poopBreak;
  for (const side of [1, -1]) {
    // B deck: the plating carries on up to the promenade deck between the house ends
    kit.add('hull', plating(HOUSE_AFT, HOUSE_FWD, sheerY, () => PROM, side, { rows: 3 }));
    // inboard faces of the bulwarks (white), then varnished caps on every exposed top edge
    const inner = { offset: -0.16, inner: true, uv: 'metric', rows: 2 };
    kit.add('white', plating(HOUSE_FWD, fcBreak, sheerY, topY, side, inner));
    kit.add('white', plating(HOUSE_AFT - 14, HOUSE_AFT, sheerY, topY, side, inner));
    kit.add('white', plating(LAYOUT.bowBulwarkFrom - 0.5, stemX(14), deckY, topY, side, inner));
    kit.add('wood', capStrip(HOUSE_FWD, fcBreak, topY, side));
    kit.add('wood', capStrip(fcBreak, SHIP.length / 2, topY, side));
    kit.add('wood', capStrip(-SHIP.length / 2, poopBreak, topY, side));
    kit.add('wood', capStrip(poopBreak, HOUSE_AFT, topY, side));
  }
  // forecastle and poop break bulkheads, the faces of the B-deck house
  kit.add('white', bulkhead(fcBreak, sheerY(fcBreak), deckY(fcBreak), -1, 0.17));
  kit.add('white', bulkhead(poopBreak, sheerY(poopBreak), deckY(poopBreak), 1, 0.17));
  kit.add('white', bulkhead(HOUSE_FWD, sheerY(HOUSE_FWD), PROM, 1, 0.03));
  kit.add('white', bulkhead(HOUSE_AFT, sheerY(HOUSE_AFT), PROM, -1, 0.03));
  // break bulkhead portholes and the B-deck front windows
  let s = 0;
  for (let z = -7.5; z <= 7.5; z += 2.5) {
    kit.window(trs(fcBreak - 0.18, sheerY(fcBreak) + 1.55, z, -Math.PI / 2), 0.42, 0.42, s++ % 3 !== 0, s);
    kit.window(trs(poopBreak + 0.18, sheerY(poopBreak) + 1.55, z, Math.PI / 2), 0.42, 0.42, s++ % 2 === 0, s);
    kit.window(trs(HOUSE_FWD + 0.04, 11.6, z, Math.PI / 2), 0.7, 0.75, s++ % 4 !== 1, s);
    kit.window(trs(HOUSE_AFT - 0.04, 11.6, z, -Math.PI / 2), 0.7, 0.75, s++ % 3 !== 1, s);
  }
}

function buildDecks(kit) {
  const inset = (y) => (x) => halfBeam(x, y(x)) - 0.16;
  kit.add('deck', deckStrip(LAYOUT.fcBreak, stemX(deckY(SHIP.length / 2)), deckY, inset(deckY)));
  kit.add('deck', deckStrip(HOUSE_FWD, LAYOUT.fcBreak, sheerY, inset(sheerY)));
  kit.add('deck', deckStrip(LAYOUT.poopBreak, HOUSE_AFT, sheerY, inset(sheerY)));
  kit.add('deck', deckStrip(-SHIP.length / 2, LAYOUT.poopBreak, deckY, inset(deckY)));
  kit.add('deck', deckStrip(HOUSE_AFT, HOUSE_FWD, () => PROM, (x) => halfBeam(x, PROM)));
  kit.add('deck', deckStrip(HOUSE_AFT - 0.3, HOUSE_FWD + 0.3, () => BOAT, () => EDGE_Z));
}

// -------------------------------------------------------------------------------------------------- A deck

function buildPromenade(kit) {
  const rng = new RNG(1306);
  const railZ = LAYOUT.galleryRailZ;
  const hb = halfBeam(0, PROM);
  for (const side of [1, -1]) {
    const ry = side > 0 ? 0 : Math.PI;
    // inboard wall, skirting, and the ceiling (underside of the boat deck) with its beams
    kit.add('white', wallZ(G_AFT, G_FWD, PROM, CEIL, side * WALL_Z, side));
    kit.box('wood', G_AFT, G_FWD, PROM, PROM + 0.14, side * WALL_Z, side * (WALL_Z + 0.04));
    kit.add('white', ceiling(HOUSE_AFT - 0.3, HOUSE_FWD + 0.3, side > 0 ? WALL_Z : -EDGE_Z, side > 0 ? EDGE_Z : -WALL_Z, CEIL), 0xd8d2c0);
    for (let x = G_FWD; x >= G_AFT - 1e-6; x -= LAYOUT.bay) {
      kit.box('white', x - 0.07, x + 0.07, CEIL - LAYOUT.galleryBeam, CEIL, side * WALL_Z, side * EDGE_Z, 0xdcd6c4);
    }
    // boat-deck fascia along the gallery edge
    kit.box('white', HOUSE_AFT - 0.3, HOUSE_FWD + 0.3, CEIL - 0.05, BOAT, side * (EDGE_Z - 0.05), side * EDGE_Z);
    // wall bays: big windows, a door every sixth bay
    const bays = Math.round((G_FWD - G_AFT) / LAYOUT.bay);
    for (let k = 0; k < bays; k++) {
      const x = G_FWD - LAYOUT.bay * (k + 0.5);
      const z = side * (WALL_Z + 0.015);
      if (k % 6 === 2) {
        kit.box('wood', x - 0.5, x + 0.5, PROM, PROM + 2.1, side * WALL_Z, side * (WALL_Z + 0.06));
        kit.box('white', x - 0.6, x + 0.6, PROM + 2.1, PROM + 2.22, side * WALL_Z, side * (WALL_Z + 0.07));
        kit.box('metal', x + 0.34, x + 0.4, PROM + 1.0, PROM + 1.08, side * (WALL_Z + 0.06), side * (WALL_Z + 0.11), COLORS.brass);
        kit.window(trs(x, PROM + 1.6, side * (WALL_Z + 0.065), ry), 0.62, 0.7, true, k);
      } else {
        kit.box('wood', x - 0.68, x + 0.68, PROM + 0.86, PROM + 0.92, side * WALL_Z, side * (WALL_Z + 0.09));
        kit.window(trs(x, PROM + 1.55, z, ry), 1.3, 1.28, rng.chance(0.86) ? true : false, k);
      }
    }
    // the gallery's end walls (dir = the way each wall faces): a door and a window
    for (const [x, dir] of [
      [G_FWD, -1],
      [G_AFT, 1],
    ]) {
      const face = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      kit.box('wood', x, x + dir * 0.06, PROM, PROM + 2.1, side * 7.8, side * 8.8);
      kit.window(trs(x + dir * 0.065, PROM + 1.6, side * 8.3, face), 0.55, 0.65, true, 3);
      kit.window(trs(x + dir * 0.02, PROM + 1.55, side * 9.6, face), 0.7, 0.9, true, 1);
    }
  }
  // forward and aft blocks closing the galleries, with windows outboard and on the house front / back
  kit.box('white', G_FWD, HOUSE_FWD, PROM, CEIL, -hb, hb);
  kit.box('white', HOUSE_AFT, G_AFT, PROM, CEIL, -hb, hb);
  let s = 0;
  for (let z = -8.6; z <= 8.61; z += 2.15) {
    kit.window(trs(HOUSE_FWD + 0.02, PROM + 1.5, z, Math.PI / 2), 1.0, 1.05, s++ % 5 !== 2, s);
    kit.window(trs(HOUSE_AFT - 0.02, PROM + 1.5, z, -Math.PI / 2), 1.0, 1.05, s++ % 4 !== 3, s);
  }
  for (const side of [1, -1]) {
    const ry = side > 0 ? 0 : Math.PI;
    kit.window(trs((G_FWD + HOUSE_FWD) / 2, PROM + 1.5, side * (hb + 0.02), ry), 1.0, 1.05, true, 2);
    kit.window(trs((G_AFT + HOUSE_AFT) / 2, PROM + 1.5, side * (hb + 0.02), ry), 1.0, 1.05, side > 0, 5);
  }
  // rail: varnished cap, two white bars, toe board; balusters and pillars are instanced in fittings
  for (const side of [1, -1]) {
    kit.box('wood', G_AFT, G_FWD, PROM + 1.04, PROM + 1.1, side * (railZ - 0.07), side * (railZ + 0.07));
    kit.box('white', G_AFT, G_FWD, PROM + 0.66, PROM + 0.7, side * (railZ - 0.02), side * (railZ + 0.02), 0xf0ece0);
    kit.box('white', G_AFT, G_FWD, PROM + 0.33, PROM + 0.37, side * (railZ - 0.02), side * (railZ + 0.02), 0xf0ece0);
    kit.box('white', G_AFT, G_FWD, PROM, PROM + 0.12, side * (railZ - 0.03), side * (railZ + 0.03), 0xf0ece0);
  }
}

// -------------------------------------------------------------------------------------------------- boat deck

/** A deckhouse: walls and a slightly overhanging roof, with a row of windows on each face. */
function house(kit, h, rng, { windowW = 0.75, windowH = 0.8, pitch = 3, lit = 0.55, front = true, back = true } = {}) {
  const { x0, x1, z, top } = h;
  kit.box('white', x0, x1, BOAT, top, -z, z);
  kit.box('white', x0 - 0.15, x1 + 0.15, top, top + 0.18, -z - 0.15, z + 0.15, 0xd8d2c0);
  const wy = BOAT + Math.min(1.5, (top - BOAT) * 0.58);
  const n = Math.floor((x1 - x0 - 1) / pitch);
  const start = (x0 + x1) / 2 - ((n - 1) * pitch) / 2;
  for (let i = 0; i < n; i++) {
    const x = start + i * pitch;
    kit.window(trs(x, wy, z + 0.02, 0), windowW, windowH, rng.chance(lit), i);
    kit.window(trs(x, wy, -z - 0.02, Math.PI), windowW, windowH, rng.chance(lit), i + 1);
  }
  const m = Math.max(1, Math.floor((2 * z - 1) / pitch));
  for (let i = 0; i < m; i++) {
    const zz = -z + (2 * z * (i + 0.5)) / m;
    if (front) kit.window(trs(x1 + 0.02, wy, zz, Math.PI / 2), windowW, windowH, rng.chance(lit), i);
    if (back) kit.window(trs(x0 - 0.02, wy, zz, -Math.PI / 2), windowW, windowH, rng.chance(lit), i + 2);
  }
}

function buildBoatDeck(kit) {
  const rng = new RNG(1615);
  const H = HOUSES;
  // wheelhouse and navigating bridge: dark windows (the bridge is kept dark at night) with a faint lamp glow
  const wh = H.wheelhouse;
  kit.box('white', wh.x0, wh.x1, BOAT, wh.top, -wh.z, wh.z);
  kit.box('white', wh.x0 - 0.4, wh.x1 + 0.6, wh.top, SHIP.deckY.bridgeTop, -wh.z - 0.5, wh.z + 0.5, 0xd8d2c0);
  for (let i = 0; i < 7; i++) {
    const z = -3.6 + i * 1.2;
    kit.window(trs(wh.x1 + 0.02, BOAT + 1.75, z, Math.PI / 2), 0.85, 0.85, i === 3 ? 0.35 : 0.12, i);
  }
  for (const side of [1, -1]) {
    kit.window(trs(wh.x0 + 1.2, BOAT + 1.75, side * (wh.z + 0.02), side > 0 ? 0 : Math.PI), 0.85, 0.85, 0.2, 2);
    kit.window(trs(wh.x0 + 3.2, BOAT + 1.75, side * (wh.z + 0.02), side > 0 ? 0 : Math.PI), 0.85, 0.85, 0.12, 1);
  }
  // bridge front screen across the ship and out over the wings, with wing platforms
  const bf = H.bridgeFront;
  const wing = H.wing;
  kit.box('white', bf - 0.15, bf, BOAT, BOAT + 1.25, -wing.z, wing.z);
  kit.box('wood', bf - 0.25, bf + 0.05, BOAT + 1.25, BOAT + 1.31, -wing.z, wing.z);
  for (const side of [1, -1]) {
    kit.box('white', wing.x0, bf, BOAT - 0.3, BOAT, side * EDGE_Z, side * wing.z);
    kit.box('deck', wing.x0, bf, BOAT, BOAT + 0.01, side * EDGE_Z, side * wing.z);
    kit.box('white', wing.x0, bf, BOAT, BOAT + 1.25, side * (wing.z - 0.12), side * wing.z);
    kit.box('wood', wing.x0, bf, BOAT + 1.25, BOAT + 1.31, side * (wing.z - 0.18), side * (wing.z + 0.04));
    // brackets under the wing
    for (const x of [wing.x0 + 0.3, bf - 0.3]) kit.box('white', x - 0.08, x + 0.08, BOAT - 1.4, BOAT - 0.3, side * EDGE_Z, side * (EDGE_Z + 0.25), 0xd8d2c0);
  }
  house(kit, H.officers, rng, { lit: 0.6, pitch: 2.6 });
  house(kit, H.central, rng, { lit: 0.62, pitch: 3.2 });
  kit.box('white', H.casing.x0, H.casing.x1, BOAT, H.casing.top, -H.casing.z, H.casing.z, 0xd8d2c0);
  // skylights over the first-class stairs and lounge: glowing glass in a white frame
  for (const [x, len, wid] of [
    [-16.5, 6.4, 3.6],
    [8.5, 4.2, 3.0],
    [-44, 3.6, 2.8],
  ]) {
    const y0 = H.central.top + 0.18;
    kit.box('white', x - len / 2, x + len / 2, y0, y0 + 0.55, -wid / 2, wid / 2, 0xe0dacb);
    const slope = Math.atan2(0.7, wid / 2);
    const paneW = (len - 0.4) / 4;
    for (let i = 0; i < 4; i++) {
      const px = x - len / 2 + 0.2 + paneW * (i + 0.5);
      for (const side of [1, -1]) {
        const m = trs(px, y0 + 0.55 + 0.35, side * wid * 0.25, side > 0 ? 0 : Math.PI, 1, 1, 1, -(Math.PI / 2 - slope));
        kit.window(m, paneW - 0.12, Math.hypot(wid / 2, 0.7) - 0.1, 0.85, i);
      }
    }
    kit.box('white', x - len / 2, x + len / 2, y0 + 1.22, y0 + 1.3, -0.08, 0.08, 0xe0dacb);
  }
}

// -------------------------------------------------------------------------------------------------- funnels

/** Centre x of funnel `fx` at height y (the funnels rake aft). */
export const funnelCx = (fx, y) => fx - LAYOUT.funnelRake * (y - BOAT);

function buildFunnels(kit) {
  const a = LAYOUT.funnelA;
  const b = LAYOUT.funnelB;
  const top = SHIP.funnelTopY;
  const nu = 28;
  const ring = (fx, k, y0, y1, nv, flip, uvScale) =>
    gridGeo(
      nu + 1,
      nv + 1,
      (i, j) => {
        const th = (i / nu) * Math.PI * 2;
        const y = y0 + ((y1 - y0) * j) / nv;
        return [funnelCx(fx, y) + a * k * Math.cos(th), y, b * k * Math.sin(th)];
      },
      (i, j) => [(i / nu) * 3, uvScale ? (y0 - BOAT + ((y1 - y0) * j) / nv) / (top - BOAT) : 0],
      flip,
    );
  const annulus = (fx, k0, k1, y) =>
    gridGeo(
      nu + 1,
      2,
      (i, j) => {
        const th = (i / nu) * Math.PI * 2;
        const k = j ? k1 : k0;
        return [funnelCx(fx, y) + a * k * Math.cos(th), y, b * k * Math.sin(th)];
      },
      null,
      true,
    );
  for (const fx of LAYOUT.funnelX) {
    kit.add('funnel', ring(fx, 1, BOAT, top, 8, true, true));
    kit.add('paint', ring(fx, 0.95, top - 1.4, top, 1, false, false), COLORS.black);
    kit.add('paint', annulus(fx, 1.02, 0.95, top), COLORS.black);
    kit.add('paint', annulus(fx, 0.95, 0, top - 1.4), 0x080808);
    // a thin black lip just under the rim and a white-band edge line
    kit.add('paint', ring(fx, 1.02, top - 0.35, top, 1, true, false), COLORS.black);
  }
}

/** Build the whole fabric of the ship into `kit`. */
export function buildStructure(kit) {
  buildHull(kit);
  buildDecks(kit);
  buildPromenade(kit);
  buildBoatDeck(kit);
  buildFunnels(kit);
}
