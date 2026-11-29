// Everything bolted onto the fabric: rails and pillars, lifeboats under davits, ventilators, deck chairs, lamps and
// navigation lights, masts, crow's nest and bell, rigging, forecastle and poop gear, anchors, the rubbing strake and
// the lettering. Repeated parts are instanced through the Kit; the rest is merged per material.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SHIP } from '../../config.js';
import { RNG } from '../../core/mathx.js';
import { LAYOUT, sheerY, deckY, topY, halfBeam, hullSurface, hullY, hullXAt, stations } from './hull.js';
import { boxGeo, cylGeo, gridGeo, tubeGeo, latheGeo, flipGeo, normalise, setColor } from './geo.js';
import { trs, basisAt } from './kit.js';
import { COLORS, HOUSES, funnelCx, platingPatch } from './structure.js';

const PROM = SHIP.deckY.promenade;
const BOAT = SHIP.deckY.boat;
const CEIL = LAYOUT.galleryCeilY;
const EDGE_Z = LAYOUT.boatEdgeZ;
const RAIL_Z = LAYOUT.galleryRailZ;
const WALL_Z = LAYOUT.galleryWallZ;
const HALF_PI = Math.PI / 2;

/** x of the foremast / mainmast axis at height y (both rake aft). */
export const foremastX = (y) => SHIP.crowsNest.x - 0.75 - LAYOUT.mastRake * (y - SHIP.crowsNest.y);
export const mainmastX = (y) => LAYOUT.mainmastX - LAYOUT.mastRake * (y - sheerY(LAYOUT.mainmastX));

/** Merge [geometry, sRGB colour] pairs into one vertex-coloured geometry. */
function parts(list) {
  const geos = list.map(([g, c]) => normalise(setColor(g, c)));
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  return merged;
}

const at = (g, x, y, z) => g.translate(x, y, z);

// -------------------------------------------------------------------------------------------------- part shapes

function lifeboatGeo() {
  const L = 8.4;
  const B = 2.3;
  const D = 1.05;
  const nu = 16;
  const shape = (t) => Math.max(0.03, Math.pow(Math.sin(Math.PI * t), 0.55));
  const sheer = (t) => 0.24 * (2 * t - 1) * (2 * t - 1);
  const hull = gridGeo(
    nu + 1,
    9,
    (i, j) => {
      const t = i / nu;
      const th = (j / 8) * Math.PI;
      const s = shape(t);
      return [(t - 0.5) * L, sheer(t) - Math.sin(th) * D * (0.3 + 0.7 * Math.pow(s, 0.4)), Math.cos(th) * (B / 2) * s];
    },
    (i, j) => [i / 4, j / 4],
    true,
  );
  const cover = gridGeo(
    nu + 1,
    5,
    (i, j) => {
      const t = i / nu;
      const s = shape(t);
      const k = 1 - j / 2;
      return [(t - 0.5) * L, sheer(t) + 0.04 + 0.28 * (1 - k * k) * s, k * (B / 2 + 0.03) * s];
    },
    (i, j) => [i / 3, j / 3],
  );
  // varnished gunwale strake on each side
  const band = (side) =>
    gridGeo(
      nu + 1,
      2,
      (i, j) => {
        const t = i / nu;
        return [(t - 0.5) * L, sheer(t) - 0.02 - j * 0.12, side * (B / 2 + 0.035) * shape(t)];
      },
      null,
      side > 0,
    );
  return parts([
    [hull, 0xf4f0e6],
    [cover, COLORS.canvas],
    [band(1), 0x7a4a26],
    [band(-1), 0x7a4a26],
  ]);
}

function davitGeo() {
  const path = [
    [0, 0, 0],
    [0, 2.4, 0],
    [0, 3.15, -0.25],
    [0, 3.6, -0.75],
    [0, 3.7, -1.3],
    [0, 3.55, -1.65],
  ];
  return parts([
    [tubeGeo(path, 0.11, 6, 0.07), 0xf0ece0],
    [at(boxGeo(0.4, 0.12, 0.4), 0, 0.06, 0), 0xd8d2c0],
    [at(cylGeo(0.09, 0.09, 0.3, 6), 0, 3.4, -1.65), COLORS.iron],
  ]);
}

function ventGeo() {
  const path = [
    [0, 0, 0],
    [0, 1.25, 0],
    [0, 1.62, 0.07],
    [0, 1.88, 0.26],
    [0, 2.02, 0.5],
  ];
  const mouth = cylGeo(0.56, 0.42, 0.32, 12, { open: true }).rotateX(HALF_PI).translate(0, 2.04, 0.66);
  const inner = flipGeo(cylGeo(0.53, 0.39, 0.32, 12, { open: true }).rotateX(HALF_PI).translate(0, 2.04, 0.66));
  const throat = new THREE.CircleGeometry(0.4, 12).translate(0, 2.03, 0.52);
  return parts([
    [tubeGeo(path, 0.3, 10, 0.4), 0xf0ece0],
    [mouth, 0xf0ece0],
    [inner, COLORS.ventRed],
    [throat, 0x5a1612],
    [at(cylGeo(0.42, 0.46, 0.18, 10), 0, 0.09, 0), 0xd8d2c0],
  ]);
}

function deckChairGeo() {
  const wood = 0x8a5a32;
  const cushion = 0x6a2c26;
  const slab = (sx, sy, sz, x, y, z, rx = 0) => boxGeo(sx, sy, sz).rotateX(rx).translate(x, y, z);
  const list = [
    [slab(0.56, 0.8, 0.04, 0, 0.66, 0.24, -0.62), wood],
    [slab(0.5, 0.7, 0.05, 0, 0.67, 0.27, -0.62), cushion],
    [slab(0.56, 0.05, 0.52, 0, 0.36, 0.62), wood],
    [slab(0.5, 0.06, 0.5, 0, 0.4, 0.62), cushion],
    [slab(0.52, 0.04, 0.55, 0, 0.3, 1.1, 0.22), wood],
  ];
  for (const x of [-0.3, 0.3]) {
    list.push([slab(0.04, 0.05, 1.3, x, 0.3, 0.7), wood]);
    list.push([slab(0.04, 0.04, 0.6, x, 0.55, 0.52), wood]);
    for (const z of [0.12, 0.85, 1.32]) list.push([slab(0.04, z > 1.3 ? 0.22 : 0.34, 0.04, x, z > 1.3 ? 0.11 : 0.17, z), wood]);
  }
  return parts(list);
}

function benchGeo() {
  const list = [
    [boxGeo(1.8, 0.05, 0.44).translate(0, 0.45, 0.26), 0x8a5a32],
    [boxGeo(1.8, 0.4, 0.04).rotateX(-0.18).translate(0, 0.76, 0.06), 0x8a5a32],
  ];
  for (const x of [-0.82, 0.82]) {
    list.push([boxGeo(0.06, 0.45, 0.06).translate(x, 0.22, 0.44), COLORS.iron]);
    list.push([boxGeo(0.06, 0.95, 0.06).translate(x, 0.47, 0.06), COLORS.iron]);
    list.push([boxGeo(0.05, 0.05, 0.42).translate(x, 0.62, 0.26), COLORS.iron]);
  }
  return parts(list);
}

function lifebuoyGeo() {
  const g = new THREE.TorusGeometry(0.36, 0.075, 6, 16);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const white = new THREE.Color(0xf2efe6);
  const red = new THREE.Color(0xc0301e);
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getY(i), pos.getX(i)) + Math.PI / 4;
    const c = Math.floor((a + Math.PI * 2) / HALF_PI) % 2 ? red : white;
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function bollardGeo() {
  return parts([
    [at(cylGeo(0.17, 0.19, 0.5, 8), -0.32, 0.31, 0), COLORS.iron],
    [at(cylGeo(0.17, 0.19, 0.5, 8), 0.32, 0.31, 0), COLORS.iron],
    [at(cylGeo(0.22, 0.22, 0.05, 8), -0.32, 0.58, 0), COLORS.iron],
    [at(cylGeo(0.22, 0.22, 0.05, 8), 0.32, 0.58, 0), COLORS.iron],
    [at(boxGeo(1.05, 0.06, 0.42), 0, 0.03, 0), COLORS.iron],
  ]);
}

function stanchionGeo() {
  return boxGeo(0.045, 1, 0.045).translate(0, 0.5, 0);
}

function chainLinkGeo() {
  return new THREE.TorusGeometry(0.085, 0.028, 4, 8).scale(1.45, 1, 1);
}

// -------------------------------------------------------------------------------------------------- rails

/** Open rail along a polyline of deck-level points: a varnished top rail, a white mid rail, instanced stanchions. */
function rail(kit, pts, { height = 1.0, spacing = 1.4 } = {}) {
  if (pts.length < 2) return;
  const top = pts.map((p) => [p[0], p[1] + height, p[2]]);
  const mid = pts.map((p) => [p[0], p[1] + height * 0.5, p[2]]);
  kit.add('wood', tubeGeo(top, 0.035, 5));
  kit.add('paint', tubeGeo(mid, 0.02, 4), 0xf0ece0);
  let acc = spacing;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    while (acc <= len) {
      const t = acc / len;
      kit.instance('stanchion', stanchionGeo, 'paint', trs(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 0, 1, height, 1), 0xf0ece0);
      acc += spacing;
    }
    acc -= len;
  }
  for (const p of [pts[0], pts[pts.length - 1]]) kit.instance('stanchion', stanchionGeo, 'paint', trs(p[0], p[1], p[2], 0, 1.4, height, 1.4), 0xf0ece0);
}

/** Deck-edge points from x0 to x1 at y = yFn(x), inset from the plating. */
function edge(x0, x1, yFn, side, inset = 0.25) {
  const xs = stations(Math.min(x0, x1), Math.max(x0, x1));
  if (x0 > x1) xs.reverse();
  return xs.map((x) => [x, yFn(x), side * Math.max(0, halfBeam(x, yFn(x)) - inset)]).filter((p, i, arr) => i === 0 || Math.abs(p[2]) > 0.05 || i === arr.length - 1);
}

function ladder(kit, x0, y0, x1, y1, z, width = 0.7) {
  for (const s of [-1, 1]) kit.add('wood', tubeGeo([[x0, y0, z + (s * width) / 2], [x1, y1, z + (s * width) / 2]], 0.04, 4));
  const n = Math.max(3, Math.round((y1 - y0) / 0.3));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    kit.box('wood', x0 + (x1 - x0) * t - 0.1, x0 + (x1 - x0) * t + 0.1, y0 + (y1 - y0) * t - 0.02, y0 + (y1 - y0) * t + 0.02, z - width / 2, z + width / 2);
  }
}

function buildRails(kit) {
  const fc = LAYOUT.fcBreak + 0.3;
  const pb = LAYOUT.poopBreak - 0.3;
  for (const side of [1, -1]) {
    rail(kit, edge(fc, LAYOUT.bowBulwarkFrom + 1, deckY, side));
    // poop: down the side and round the counter to the centreline
    const aft = edge(pb, -SHIP.length / 2 + 0.6, deckY, side);
    rail(kit, aft);
    // boat deck edges (the boats hang inside them) and the aft end of the boat deck
    rail(kit, [
      [LAYOUT.houseAft - 0.2, BOAT, side * (EDGE_Z - 0.08)],
      [HOUSES.wing.x0, BOAT, side * (EDGE_Z - 0.08)],
    ], { height: 1.0, spacing: 1.6 });
    rail(kit, [
      [HOUSES.wing.x0 + 0.05, BOAT, side * EDGE_Z],
      [HOUSES.wing.x0 + 0.05, BOAT, side * (HOUSES.wing.z - 0.1)],
    ]);
    rail(kit, [
      [LAYOUT.houseAft - 0.2, BOAT, side * 1.4],
      [LAYOUT.houseAft - 0.2, BOAT, side * (EDGE_Z - 0.08)],
    ]);
    // breaks of the forecastle and poop, with a gap for the ladders
    rail(kit, [
      [fc, deckY(fc), side * 3.1],
      [fc, deckY(fc), side * (halfBeam(fc, deckY(fc)) - 0.25)],
    ]);
    rail(kit, [
      [pb, deckY(pb), side * 3.1],
      [pb, deckY(pb), side * (halfBeam(pb, deckY(pb)) - 0.25)],
    ]);
    ladder(kit, LAYOUT.fcBreak - 2.4, sheerY(63.6), LAYOUT.fcBreak - 0.05, deckY(LAYOUT.fcBreak), side * 2.4);
    ladder(kit, LAYOUT.poopBreak + 2.4, sheerY(-73.6), LAYOUT.poopBreak + 0.05, deckY(LAYOUT.poopBreak), side * 2.4);
    rail(kit, [
      [fc, deckY(fc), side * 1.7],
      [fc, deckY(fc), side * 0.05],
    ]);
    rail(kit, [
      [pb, deckY(pb), side * 1.7],
      [pb, deckY(pb), side * 0.05],
    ]);
  }
}

// -------------------------------------------------------------------------------------------------- promenade

function buildGalleryFittings(kit) {
  const rng = new RNG(4207);
  const bays = Math.round((LAYOUT.galleryFwd - LAYOUT.galleryAft) / LAYOUT.bay);
  for (const side of [1, -1]) {
    const ry = side > 0 ? 0 : Math.PI;
    for (let k = 1; k < bays; k++) {
      const x = LAYOUT.galleryFwd - LAYOUT.bay * k;
      kit.instance('pillar', () => boxGeo(0.16, CEIL - PROM, 0.16, 4).translate(0, (CEIL - PROM) / 2, 0), 'white', trs(x, PROM, side * RAIL_Z), 0xf0ece0);
      if (k % 6 === 4) kit.instance('lifebuoy', lifebuoyGeo, 'paint', trs(x, PROM + 1.55, side * (RAIL_Z + 0.16), ry));
    }
    // balusters between the rail bars
    for (let x = LAYOUT.galleryAft + 0.21; x < LAYOUT.galleryFwd; x += 0.42) {
      kit.instance('baluster', () => boxGeo(0.032, 0.92, 0.032).translate(0, 0.58, 0), 'paint', trs(x, PROM, side * RAIL_Z), 0xf0ece0);
    }
    // furniture against the inboard wall, never reaching the walk line
    for (let k = 0; k < bays; k++) {
      const x = LAYOUT.galleryFwd - LAYOUT.bay * (k + 0.5);
      if (k % 6 === 2) continue;
      const z = side * (WALL_Z + 0.12);
      if (k % 6 === 5) {
        kit.instance('bench', benchGeo, 'paint', trs(x, PROM, z, ry));
      } else if (rng.chance(0.8)) {
        const tint = [0xffffff, 0xe8e0d8, 0xd8e4dc, 0xf0e0d0][rng.int(0, 3)];
        kit.instance('deckChair', deckChairGeo, 'paint', trs(x + rng.range(-0.35, 0.35), PROM, z, ry + rng.range(-0.08, 0.08)), tint);
      }
      if (k % 6 === 0) kit.instance('lifebuoy', lifebuoyGeo, 'paint', trs(x + 0.95, PROM + 1.45, side * (WALL_Z + 0.09), ry));
    }
    // ceiling lamps every two bays: brass cap, glowing globe, glow sprite
    for (let x = LAYOUT.galleryFwd - LAYOUT.bay; x > LAYOUT.galleryAft + 0.1; x -= LAYOUT.bay * 2) {
      const z = side * LAYOUT.galleryLampZ;
      kit.instance('lampCap', () => cylGeo(0.05, 0.09, 0.16, 8).translate(0, -0.08, 0), 'metal', trs(x, CEIL - LAYOUT.galleryBeam, z), COLORS.brass);
      kit.instance('lampGlobe', () => new THREE.SphereGeometry(0.11, 10, 6), 'lamp', trs(x, CEIL - 0.32, z));
      kit.glows.add(x, CEIL - 0.33, z, 0xffc070, 0.42, 1.6, 0.75);
    }
  }
  // the three real lights of the starboard promenade
  for (const x of [31, -6, -43]) kit.light(x, CEIL - 0.85, LAYOUT.galleryWalkZ, 0xffc27a, 6, 20);
}

// -------------------------------------------------------------------------------------------------- boat deck

export const BOATS_X = [38.6, 30.4, 13.2, 5.0, -11.0, -19.2, -39.4, -47.6];

function buildBoatDeckFittings(kit) {
  const rng = new RNG(2204);
  const boatZ = 8.9;
  for (const side of [1, -1]) {
    const ry = side > 0 ? 0 : Math.PI;
    for (const bx of BOATS_X) {
      kit.instance('lifeboat', lifeboatGeo, 'paint', trs(bx, BOAT + 1.55, side * boatZ));
      for (const dx of [-3.3, 3.3]) {
        kit.instance('davit', davitGeo, 'paint', trs(bx + dx, BOAT, side * (EDGE_Z - 0.3), ry));
        const tipZ = side * (EDGE_Z - 0.3 - 1.65);
        kit.line([bx + dx, BOAT + 3.4, tipZ], [bx + dx, BOAT + 1.75, side * boatZ]);
        // chocks under the boat
        kit.box('paint', bx + dx * 0.8 - 0.15, bx + dx * 0.8 + 0.15, BOAT, BOAT + 0.62, side * (boatZ - 0.7), side * (boatZ + 0.7), 0x8a6a45);
      }
    }
    // ventilators between the boats and on the house roofs; mouths turned to the wind
    for (const x of [44.2, 26.5, 21, 9.2, 0.5, -6.5, -15, -24, -29.5, -35, -43.5, -51.5, -58]) {
      const s = rng.range(0.75, 1.05);
      kit.instance('vent', ventGeo, 'paint', trs(x, BOAT, side * 6.1, HALF_PI + rng.range(-0.3, 0.3), s, s * rng.range(0.9, 1.25), s));
    }
    for (const x of [-9, -24, -37, -50, 16, 35]) {
      const top = x > 28 ? HOUSES.officers.top : HOUSES.central.top;
      kit.instance('vent', ventGeo, 'paint', trs(x, top + 0.18, side * 3.2, x < 0 ? -HALF_PI : HALF_PI, 0.7, 0.8, 0.7));
    }
    // lamps on the house sides
    for (const x of [38, 32, 16, 6, -6, -18, -30, -42, -50]) {
      const z = side * ((x > 28 ? HOUSES.officers.z : HOUSES.central.z) + 0.08);
      kit.box('lamp', x - 0.08, x + 0.08, BOAT + 2.0, BOAT + 2.2, z - 0.06, z + 0.06);
      kit.glows.add(x, BOAT + 2.1, z + side * 0.12, 0xffc884, 0.6, 1.4, 1);
    }
    // lifebuoys on the bridge wings
    kit.instance('lifebuoy', lifebuoyGeo, 'paint', trs(HOUSES.wing.x0 + 1.5, BOAT + 0.75, side * (HOUSES.wing.z + 0.02), ry));
  }
  // bridge instruments: compass binnacle and engine telegraphs
  const bx = 48.6;
  kit.add('metal', latheGeo([[0.22, 0], [0.18, 0.1], [0.14, 0.9], [0.24, 1.0], [0.24, 1.15], [0.12, 1.3], [0, 1.32]], 12).translate(bx, BOAT, 0), COLORS.brass);
  for (const z of [-1.6, 1.6]) {
    kit.add('metal', cylGeo(0.08, 0.12, 1.0, 8).translate(bx - 0.4, BOAT + 0.5, z), COLORS.brass);
    kit.add('metal', cylGeo(0.22, 0.22, 0.12, 12).rotateX(HALF_PI).translate(bx - 0.4, BOAT + 1.1, z), COLORS.brass);
  }
  kit.light(47.8, BOAT + 2.4, 0, 0xffd090, 5, 14);
}

function buildFunnelFittings(kit) {
  const top = SHIP.funnelTopY;
  LAYOUT.funnelX.forEach((fx, i) => {
    // steam pipes up the forward face, a whistle on the first two
    for (const z of [-0.65, 0.65]) {
      const pts = [];
      for (const y of [HOUSES.central.top, top + 0.7]) pts.push([funnelCx(fx, y) + LAYOUT.funnelA + 0.32, y, z]);
      kit.add('metal', tubeGeo(pts, z > 0 ? 0.2 : 0.15, 8), 0xa89878);
      kit.add('metal', cylGeo(z > 0 ? 0.24 : 0.19, z > 0 ? 0.2 : 0.15, 0.12, 8).translate(pts[1][0], pts[1][1], z), COLORS.black);
    }
    if (i < 2) kit.add('metal', cylGeo(0.14, 0.18, 0.9, 8).translate(funnelCx(fx, top - 3) + LAYOUT.funnelA + 0.75, top - 2.6, 0), COLORS.brass);
    // stays: three a side to the deck edge
    for (const side of [1, -1]) {
      for (const dx of [-5.5, 0, 5.5]) {
        kit.line([funnelCx(fx, 29.5) + dx * 0.25, 29.5, side * LAYOUT.funnelB * 0.95], [fx + dx, BOAT + 0.2, side * (EDGE_Z - 0.15)]);
      }
    }
  });
}

// -------------------------------------------------------------------------------------------------- masts

function buildMasts(kit) {
  const fFoot = sheerY(foremastX(10));
  const mFoot = sheerY(LAYOUT.mainmastX);
  const mastTop = SHIP.mastTopY;
  const mast = (xf, y0) => tubeGeo([[xf(y0), y0, 0], [xf(mastTop), mastTop, 0]], 0.34, 10, 0.13);
  kit.add('paint', mast(foremastX, fFoot), COLORS.buff);
  kit.add('paint', mast(mainmastX, mFoot), COLORS.buff);
  kit.add('paint', cylGeo(0.2, 0.2, 0.25, 8).translate(foremastX(mastTop), mastTop + 0.12, 0), COLORS.black);
  kit.add('paint', cylGeo(0.2, 0.2, 0.25, 8).translate(mainmastX(mastTop), mastTop + 0.12, 0), COLORS.black);

  // crow's nest: a buff tub with a white rim, a floor, brackets and the bell on a small gallows
  const cn = SHIP.crowsNest;
  const tub = cylGeo(1.1, 1.02, 1.15, 18, { open: true }).translate(cn.x, cn.y + 0.575, cn.z);
  const tubIn = flipGeo(cylGeo(1.06, 0.98, 1.15, 18, { open: true }).translate(cn.x, cn.y + 0.575, cn.z));
  kit.add('white', tub, 0xc8a070);
  kit.add('white', tubIn, 0x9a7a52);
  kit.add('paint', cylGeo(1.12, 1.12, 0.08, 18, { open: true }).translate(cn.x, cn.y + 1.15, cn.z), 0xf0ece0);
  kit.add('paint', new THREE.RingGeometry(1.06, 1.12, 18).rotateX(-HALF_PI).translate(cn.x, cn.y + 1.19, cn.z), 0xf0ece0);
  kit.add('paint', cylGeo(1.02, 1.02, 0.1, 18).translate(cn.x, cn.y - 0.05, cn.z), 0x6e5434);
  for (const a of [0.6, 2.5, 3.8, 5.6]) {
    kit.add('paint', tubeGeo([[foremastX(cn.y - 1.8), cn.y - 1.8, 0], [cn.x + Math.cos(a) * 0.95, cn.y - 0.1, Math.sin(a) * 0.95]], 0.05, 4), COLORS.buff);
  }
  const bell = [cn.x + 0.25, cn.y + 1.55, cn.z + 1.05]; // = the ell anchor
  kit.add('metal', tubeGeo([[bell[0], cn.y + 1.15, bell[2]], [bell[0], bell[1] + 0.42, bell[2]], [bell[0], bell[1] + 0.42, bell[2] - 0.28]], 0.025, 4), COLORS.iron);
  kit.add(
    'metal',
    latheGeo([[0.17, 0], [0.155, 0.04], [0.12, 0.14], [0.105, 0.25], [0.07, 0.31], [0, 0.32]], 14).translate(bell[0], bell[1] - 0.05, bell[2] - 0.28),
    COLORS.brass,
  );

  // yard, masthead lamp and the aerial spreaders
  kit.add('paint', tubeGeo([[foremastX(35), 35, -4.5], [foremastX(35), 35, 4.5]], 0.1, 6, 0.1), COLORS.buff);
  for (const xf of [foremastX, mainmastX]) kit.add('paint', tubeGeo([[xf(43.6), 43.6, -2.3], [xf(43.6), 43.6, 2.3]], 0.07, 5), COLORS.buff);
  const mh = [foremastX(36.2) + 0.28, 36.2, 0];
  kit.box('metal', mh[0] - 0.12, mh[0] + 0.12, mh[1] - 0.2, mh[1] + 0.22, -0.14, 0.14, COLORS.brass);
  kit.box('lamp', mh[0] + 0.12, mh[0] + 0.14, mh[1] - 0.12, mh[1] + 0.12, -0.1, 0.1);
  kit.glows.add(mh[0] + 0.22, mh[1], 0, 0xfff6e0, 0.9, 3.2, 2.6);
  kit.glows.add(mainmastX(30.5) - 0.25, 30.5, 0, 0xfff6e0, 0.7, 2.4, 1.6);

  // derricks lowered into crutches over the well-deck hatches for the passage, with their topping lifts
  for (const side of [1, -1]) {
    const fh = [55.6, 13.6, side * 1.4];
    kit.add('paint', tubeGeo([[55.6, sheerY(55.6) + 0.9, side * 1.4], [55.6, 13.5, side * 1.4]], 0.07, 5), COLORS.buff);
    kit.add('paint', tubeGeo([[foremastX(12.6) - 0.3, 12.6, side * 0.38], fh], 0.13, 6, 0.08), COLORS.buff);
    kit.line(fh, [foremastX(24.8), 24.8, side * 0.2]);
    const mh2 = [-72.4, 13.6, side * 1.4];
    kit.add('paint', tubeGeo([[-72.4, sheerY(-72.4) + 0.9, side * 1.4], [-72.4, 13.5, side * 1.4]], 0.07, 5), COLORS.buff);
    kit.add('paint', tubeGeo([[mainmastX(12.4) + 0.3, 12.4, side * 0.38], mh2], 0.13, 6, 0.08), COLORS.buff);
    kit.line(mh2, [mainmastX(25), 25, side * 0.2]);
  }

  // standing rigging
  const fTop = [foremastX(44.6), 44.6, 0];
  const mTop = [mainmastX(44.6), 44.6, 0];
  kit.line(fTop, [97.4, topY(97.4) + 0.05, 0]);
  kit.line([foremastX(35), 35, 0], [90.5, deckY(90.5) + 0.3, 0]);
  for (const side of [1, -1]) {
    for (const d of [1.2, 2.6, 4.0, 5.4]) {
      const x = foremastX(fFoot) - d;
      kit.line([foremastX(26.4), 26.4, side * 0.3], [x, topY(x), side * (halfBeam(x, topY(x)) - 0.05)]);
      const xm = mainmastX(mFoot) - d;
      kit.line([mainmastX(30), 30, side * 0.3], [xm, topY(xm), side * (halfBeam(xm, topY(xm)) - 0.05)]);
    }
    kit.line([foremastX(43), 43, 0], [51.5, topY(51.5), side * (halfBeam(51.5, topY(51.5)) - 0.05)]);
    kit.line(mTop, [-86, deckY(-86) + 1, side * (halfBeam(-86, deckY(-86)) - 0.3)]);
    kit.line([foremastX(35), 35, side * 4.4], [HOUSES.wing.x0 + 0.2, BOAT + 1.3, side * (HOUSES.wing.z - 0.1)]);
  }
  // wireless aerial: four wires between the spreaders and a lead-in down to the wireless room
  for (const z of [-1.5, 1.5]) kit.sagLine([foremastX(43.6), 43.6, z], [mainmastX(43.6), 43.6, z], 1.6, 12);
  kit.line([-50, 42.4, -0.6], [-50.5, HOUSES.central.top + 0.2, -0.5]);
  kit.line([-50, 42.4, 0.6], [-50.5, HOUSES.central.top + 0.2, 0.5]);
  // Jacob's ladder up the aft side of the foremast to the nest
  for (const side of [-1, 1]) kit.line([foremastX(fFoot + 0.4) - 0.5, fFoot + 0.4, side * 0.28], [foremastX(cn.y) - 0.42, cn.y, side * 0.28]);
  for (let y = fFoot + 0.7; y < cn.y; y += 0.38) {
    const t = (y - fFoot) / (cn.y - fFoot);
    const x = foremastX(y) - 0.5 + 0.08 * t;
    kit.line([x, y, -0.28], [x, y, 0.28]);
  }
  kit.light(cn.x + 0.2, cn.y + 2.6, 0.3, 0xcfd8ff, 2.5, 7);
}

// -------------------------------------------------------------------------------------------------- weather decks

function hatch(kit, x, y, sx, sz) {
  kit.box('white', x - sx / 2, x + sx / 2, y, y + 0.75, -sz / 2, sz / 2, 0xd8d2c0);
  kit.box('paint', x - sx / 2 - 0.06, x + sx / 2 + 0.06, y + 0.75, y + 0.88, -sz / 2 - 0.06, sz / 2 + 0.06, COLORS.tarp);
  for (let i = 1; i < 4; i++) {
    const xx = x - sx / 2 + (sx * i) / 4;
    kit.box('paint', xx - 0.04, xx + 0.04, y + 0.85, y + 0.92, -sz / 2 - 0.07, sz / 2 + 0.07, 0x2a2e28);
  }
}

function winch(kit, x, y, z) {
  kit.box('metal', x - 0.6, x + 0.6, y, y + 0.7, z - 0.45, z + 0.45, COLORS.iron);
  kit.add('metal', cylGeo(0.28, 0.28, 1.3, 10).rotateX(HALF_PI).translate(x, y + 0.85, z), 0x3a3c40);
}

function capstan(kit, x, y, z) {
  kit.add('metal', latheGeo([[0.55, 0], [0.55, 0.08], [0.38, 0.14], [0.32, 0.55], [0.44, 0.68], [0.44, 0.8], [0.2, 0.86], [0, 0.88]], 14).translate(x, y, z), COLORS.iron);
}

function buildWeatherDecks(kit) {
  // forecastle: windlass with gypsies, capstans, hawse and chain pipes, chain, hatch, vents, bollards
  const wx = 86.6;
  const wy = deckY(wx);
  kit.box('metal', wx - 0.7, wx + 0.7, wy, wy + 0.7, -3.3, 3.3, COLORS.iron);
  for (const side of [1, -1]) {
    kit.add('metal', cylGeo(0.48, 0.48, 0.34, 12).rotateX(HALF_PI).translate(wx, wy + 0.78, side * 2.6), 0x34363a);
    capstan(kit, 91.4, deckY(91.4), side * 1.75);
    const hx = 92.9;
    kit.add('metal', cylGeo(0.36, 0.42, 0.22, 10).translate(hx, deckY(hx) + 0.06, side * 2.6), COLORS.iron);
    kit.add('paint', new THREE.CircleGeometry(0.28, 10).rotateX(-HALF_PI).translate(hx, deckY(hx) + 0.175, side * 2.6), 0x050505);
    kit.add('metal', cylGeo(0.3, 0.34, 0.25, 10).translate(84.7, deckY(84.7) + 0.08, side * 2.6), COLORS.iron);
    for (let x = 84.9, i = 0; x < hx - 0.1; x += 0.19, i++) {
      const y = deckY(x) + 0.08 + (x > wx - 0.6 && x < wx + 0.6 ? 0.75 * Math.cos(((x - wx) / 0.6) * HALF_PI) : 0);
      kit.instance('chainLink', chainLinkGeo, 'metal', trs(x, y, side * 2.6, 0, 1, 1, 1, i % 2 ? HALF_PI : 0), 0x3a3634);
    }
    for (const x of [70, 79]) kit.instance('bollard', bollardGeo, 'paint', trs(x, deckY(x), side * (halfBeam(x, deckY(x)) - 0.8)));
    for (const x of [52.5, 63.8]) kit.instance('bollard', bollardGeo, 'paint', trs(x, sheerY(x), side * (halfBeam(x, sheerY(x)) - 0.7)));
    for (const x of [-64.4, -74.2]) kit.instance('bollard', bollardGeo, 'paint', trs(x, sheerY(x), side * (halfBeam(x, sheerY(x)) - 0.7)));
    for (const x of [-80, -89, -94.6]) kit.instance('bollard', bollardGeo, 'paint', trs(x, deckY(x), side * Math.max(0.6, halfBeam(x, deckY(x)) - 0.8), x < -93 ? side * 0.6 : 0));
    winch(kit, 60.1, sheerY(60.1), side * 2.5);
    winch(kit, -63.9, sheerY(-63.9), side * 2.5);
    capstan(kit, -94.2, deckY(-94.2), side * 1.5);
    kit.instance('vent', ventGeo, 'paint', trs(73.2, deckY(73.2), side * 3.6, HALF_PI, 0.8, 0.9, 0.8));
    kit.instance('vent', ventGeo, 'paint', trs(-80.5, deckY(-80.5), side * 3.0, -HALF_PI, 0.8, 0.9, 0.8));
    kit.instance('vent', ventGeo, 'paint', trs(51.4, sheerY(51.4), side * 4.5, HALF_PI, 0.75));
    // lamps on the forecastle and poop break bulkheads
    for (const [x, dir] of [
      [LAYOUT.fcBreak - 0.2, -1],
      [LAYOUT.poopBreak + 0.2, 1],
    ]) {
      const y = sheerY(x) + 2.0;
      kit.box('lamp', x - 0.06, x + 0.06, y - 0.1, y + 0.1, side * 4.3 - 0.07, side * 4.3 + 0.07);
      kit.glows.add(x + dir * 0.12, y, side * 4.3, 0xffc884, 0.55, 1.4, 1);
    }
  }
  hatch(kit, 75.5, deckY(75.5), 3.0, 3.4);
  hatch(kit, 56.5, sheerY(56.5), 4.0, 4.6);
  hatch(kit, -71.4, sheerY(-71.4), 4.0, 4.6);
  kit.light(79, deckY(79) + 4.6, 0, 0xffd8a0, 18, 30);

  // poop: steering-gear house, ensign staff and flag, the stern light
  const ph = HOUSES.poopHouse;
  const py = deckY((ph.x0 + ph.x1) / 2);
  kit.box('white', ph.x0, ph.x1, py - 0.3, py + 2.3, -ph.z, ph.z);
  kit.box('white', ph.x0 - 0.15, ph.x1 + 0.15, py + 2.3, py + 2.45, -ph.z - 0.15, ph.z + 0.15, 0xd8d2c0);
  for (const side of [1, -1]) {
    kit.window(trs(ph.x0 + 1.6, py + 1.4, side * (ph.z + 0.02), side > 0 ? 0 : Math.PI), 0.6, 0.6, side > 0, 1);
    kit.window(trs(ph.x1 - 1.6, py + 1.4, side * (ph.z + 0.02), side > 0 ? 0 : Math.PI), 0.6, 0.6, true, 2);
  }
  const sx = -SHIP.length / 2 + 1.3;
  const sy = deckY(sx);
  const staffTop = [sx - 1.6, sy + 5.6, 0];
  kit.add('wood', tubeGeo([[sx, sy, 0], staffTop], 0.07, 6, 0.04));
  kit.add('metal', new THREE.SphereGeometry(0.09, 8, 6).translate(staffTop[0], staffTop[1] + 0.06, 0), COLORS.brass);
  const flag = gridGeo(
    7,
    4,
    (i, j) => [staffTop[0] - 0.05 - i * 0.26, staffTop[1] - 0.2 - j * 0.32 - i * i * 0.012, Math.sin(i * 1.1 + j * 0.4) * 0.12],
    (i, j) => [i / 6, j / 3],
  );
  const flagBack = flipGeo(flag.clone());
  kit.add('paint', flag, 0xa02a22);
  kit.add('paint', flagBack, 0xa02a22);
  kit.box('lamp', sx + 0.1, sx + 0.3, sy + 1.0, sy + 1.25, -0.1, 0.1);
  kit.glows.add(sx - 0.05, sy + 1.12, 0, 0xfff2dc, 0.7, 2.6, 2.2);
}

// -------------------------------------------------------------------------------------------------- hull fittings

function buildHullFittings(kit) {
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (const side of [1, -1]) {
    // rubbing strake along the plating
    const pts = [];
    for (const x of stations(-84, 86)) {
      hullSurface(x, hullY(x, 8.45), side, p, n);
      pts.push([p.x + n.x * 0.07, p.y + n.y * 0.07, p.z + n.z * 0.07]);
    }
    kit.add('paint', tubeGeo(pts, 0.1, 5), 0x263042);
    // hawse pipe and the stowed anchor hanging below it
    hullSurface(92.6, 12.15, side, p, n);
    const ring = cylGeo(0.44, 0.46, 0.3, 12, { open: true }).rotateX(HALF_PI);
    ring.applyMatrix4(basisAt(p.clone().addScaledVector(n, 0.08), n));
    kit.add('metal', ring, COLORS.iron);
    const hole = new THREE.CircleGeometry(0.42, 12);
    hole.applyMatrix4(basisAt(p.clone().addScaledVector(n, 0.03), n));
    kit.add('paint', hole, 0x040404);
    hullSurface(92.1, 10.7, side, p, n);
    const anchor = parts([
      [at(boxGeo(0.3, 2.3, 0.24), 0, -0.55, 0), COLORS.iron],
      [at(boxGeo(1.5, 0.36, 0.34), 0, -1.75, 0), COLORS.iron],
      [boxGeo(0.34, 1.0, 0.24).rotateZ(-0.4).translate(-0.74, -1.3, 0.05), COLORS.iron],
      [boxGeo(0.34, 1.0, 0.24).rotateZ(0.4).translate(0.74, -1.3, 0.05), COLORS.iron],
      [boxGeo(0.4, 0.3, 0.3).translate(-0.86, -0.8, 0.05), COLORS.iron],
      [boxGeo(0.4, 0.3, 0.3).translate(0.86, -0.8, 0.05), COLORS.iron],
    ]);
    anchor.applyMatrix4(basisAt(p.clone().addScaledVector(n, 0.24), n));
    kit.add('metal', anchor);
    // the name on both bows (read from aft to forward on either side)
    kit.add('nameBow', platingPatch(77.2, 86.6, 11.05, 11.95, side, { offset: 0.03, mirrorU: side < 0, nu: 12, nv: 1 }));
  }
  // name and port of registry across the counter
  const nu = 16;
  const sternPatch = gridGeo(
    nu + 1,
    3,
    (i, j) => {
      const z = -4.4 + (8.8 * i) / nu;
      const y = 8.9 + 1.4 * j;
      const x = hullXAt(Math.abs(z), y, true);
      hullSurface(x, y, z < 0 ? -1 : 1, p, n);
      if (Math.abs(z) < 1e-3) n.set(-1, 0, 0);
      return [p.x + n.x * 0.04, p.y + n.y * 0.04, p.z + n.z * 0.04];
    },
    (i, j) => [i / nu, j / 2],
  );
  kit.add('nameStern', sternPatch);
  // rudder below the counter
  kit.box('paint', -92.6, -90.3, -8.6, 0.9, -0.22, 0.22, COLORS.antifoul);
}

// -------------------------------------------------------------------------------------------------- navigation lights

function buildNavLights(kit) {
  const w = HOUSES.wing;
  const x = (w.x0 + w.x1) / 2;
  for (const side of [1, -1]) {
    const z = side * (w.z + 0.16);
    kit.box('white', x - 0.45, x + 0.45, BOAT + 1.0, BOAT + 1.75, side * w.z, z + side * 0.05, 0xd8d2c0);
    kit.box('lamp', x + 0.1, x + 0.3, BOAT + 1.25, BOAT + 1.5, z, z + side * 0.07);
    kit.glows.add(x + 0.25, BOAT + 1.38, z + side * 0.18, side > 0 ? 0x30ff70 : 0xff2a1a, 0.8, 3, 2.4);
  }
}

/** Build every fitting into `kit`. */
export function buildFittings(kit) {
  buildRails(kit);
  buildGalleryFittings(kit);
  buildBoatDeckFittings(kit);
  buildFunnelFittings(kit);
  buildMasts(kit);
  buildWeatherDecks(kit);
  buildHullFittings(kit);
  buildNavLights(kit);
}
