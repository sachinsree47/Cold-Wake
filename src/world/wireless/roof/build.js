// The static roof of the wireless house and the ship round it (Part 6), appended to GeoBatches in ROOF-frame metres
// (roof/layout.js). Keys are the boat deck's materials (boatdeck/materials.js: deck plate hull paint wood rope atlas
// funnel lit glass boat cloth skin lantern) plus 'porcelain' (the wireless room's).
//
//   buildRoof(b)                 the roof: wet canvas over planking, the margin, the rail and stanchions, the
//                                skylight's coaming (torn hinges, dogs), two cowls, the lashed locker, the lead-in post
//                                and its insulator, the eyes the mast's backstays are set up to; the house's walls
//   buildShip(b, seaYAt, rng)    the ship: hull, superstructure sides with windows, the boat deck, rails, davits (empty,
//                                and the last boat far forward to starboard), the long deckhouse and the funnel, the
//                                wheelhouse and its wings, the lower wireless mast, the well deck, the forecastle going
//                                under, the foremast. Returns { glows, lines, lamps, lantern, boatX }:
//                                glows [[x, y, z, size, r, g, b, overWater]] (roof frame), lines: static rope / guy
//                                segments [x0, y0, z0, x1, y1, z1, ...], lamps: where the two live deck lamps hang
//   mergeBatch(dst, src, matrix) append every bucket of `src` to `dst`, transformed

import * as THREE from 'three';
import { RNG } from '../../../core/mathx.js';
import { GeoBatch } from '../../cabin/build/GeoBatch.js';
import { tubeGeo } from '../../boatdeck/build/geo.js';
import { cowl } from '../../boatdeck/build/house.js';
import { buildLifeboat } from '../../boatdeck/build/lifeboat.js';
import { atlasRect } from '../../boatdeck/paint.js';
import { RHX, RHZ, RAIL_H, DECK_Y, BEAM, RSKY, POST, COWLS, LOCKER, SHIP, fcsleY, halfBreadth } from './layout.js';

const WHITE = 0xe4e0d4;
const CANVAS = 0x6f6d63;
const STEEL = 0x5a605a;

/** Append every bucket of `src` (a GeoBatch) to `dst`, positions and normals transformed by `matrix`. */
export function mergeBatch(dst, src, matrix) {
  const nm = new THREE.Matrix3().getNormalMatrix(matrix);
  const v = new THREE.Vector3();
  for (const [key, s] of src.buckets) {
    const d = dst._bucket(key);
    const base = d.pos.length / 3;
    for (let i = 0; i < s.pos.length; i += 3) {
      v.set(s.pos[i], s.pos[i + 1], s.pos[i + 2]).applyMatrix4(matrix);
      d.pos.push(v.x, v.y, v.z);
      v.set(s.nor[i], s.nor[i + 1], s.nor[i + 2]).applyMatrix3(nm).normalize();
      d.nor.push(v.x, v.y, v.z);
    }
    for (const u of s.uv) d.uv.push(u);
    for (const c of s.col) d.col.push(c);
    for (const i of s.idx) d.idx.push(i + base);
  }
  src.buckets.clear();
}

// ------------------------------------------------------------------------------------------ the roof

export function buildRoof(b) {
  const S = RSKY;
  // ---- the house's walls under the roof (white plating, a row of portholes), its roof slab's edge
  const wt = 0.1;
  b.box('plate', -RHX, DECK_Y, -RHZ, RHX, -0.1, -RHZ + wt, { uv: 2, sx: 4, grad: [0.6, 1], skip: 'pz' });
  b.box('plate', -RHX, DECK_Y, RHZ - wt, RHX, -0.1, RHZ, { uv: 2, sx: 4, grad: [0.6, 1], skip: 'nz' });
  b.box('plate', -RHX, DECK_Y, -RHZ + wt, -RHX + wt, -0.1, RHZ - wt, { uv: 2, sz: 3, grad: [0.6, 1], skip: 'px' });
  b.box('plate', RHX - wt, DECK_Y, -RHZ + wt, RHX, -0.1, RHZ - wt, { uv: 2, sz: 3, grad: [0.6, 1], skip: 'nx' });
  for (const s of [-1, 1]) {
    for (const x of [-2.2, -0.6, 1.0, 2.5]) b.quad('glass', s > 0 ? '+z' : '-z', x, DECK_Y + 1.55, s * (RHZ + 0.004), 0.3, 0.3, { rect: atlasRect('porthole', 2) });
  }
  b.quad('glass', '+x', RHX + 0.004, DECK_Y + 1.55, -0.9, 0.3, 0.3, { rect: atlasRect('porthole', 2) });
  b.quad('glass', '+x', RHX + 0.004, DECK_Y + 1.55, 0.9, 0.3, 0.3, { rect: atlasRect('porthole', 2) });
  // the wooden margin round the edge, the canvas turned down over it
  b.box('wood', -RHX - 0.06, -0.12, -RHZ - 0.06, RHX + 0.06, -0.01, RHZ + 0.06, { uv: 1, tint: 0x4a3a2a, skip: 'py', sx: 6, sz: 4 });

  // ---- the canvas deck, round the opening (wet: dark and shining), seams along it every 0.8 m
  const top = (x0, x1, z0, z1) => {
    if (x1 - x0 < 0.01 || z1 - z0 < 0.01) return;
    b.quad('paint', '+y', (x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, z1 - z0, { uv: 1.2, tint: CANVAS, seg: [Math.ceil((x1 - x0) / 0.5), Math.ceil((z1 - z0) / 0.5)] });
  };
  top(-RHX, S.x0 - S.t, -RHZ, RHZ);
  top(S.x1 + S.t, RHX, -RHZ, RHZ);
  top(S.x0 - S.t, S.x1 + S.t, -RHZ, S.z0 - S.t);
  top(S.x0 - S.t, S.x1 + S.t, S.z1 + S.t, RHZ);
  for (let z = -RHZ + 0.45; z < RHZ - 0.2; z += 0.8) {
    const crosses = z > S.z0 - 0.05 && z < S.z1 + 0.05;
    const spans = crosses ? [[-RHX + 0.05, S.x0 - 0.05], [S.x1 + 0.05, RHX - 0.05]] : [[-RHX + 0.05, RHX - 0.05]];
    for (const [x0, x1] of spans) b.box('paint', x0, 0, z - 0.012, x1, 0.008, z + 0.012, { uv: 1, tint: 0x5e5c54, skip: 'ny', sx: Math.max(1, Math.round((x1 - x0) / 1.2)) });
  }
  // puddles where she lists: a darker sheen to starboard and forward
  b.shade((x, y, z) => (y > -0.005 && y < 0.03 ? 0.85 + 0.15 * Math.max(0, Math.min(1, (RHZ - z) / (RHZ * 2) + (RHX - x) / (RHX * 4))) : 1), ['paint']);

  // ---- the rail: stanchions, a pipe rail on top, a wire half way
  const inset = 0.08;
  const rx = RHX - inset;
  const rz = RHZ - inset;
  const stan = [];
  for (let i = 0; i <= 6; i++) stan.push([-rx + (2 * rx * i) / 6, -rz], [-rx + (2 * rx * i) / 6, rz]);
  for (let i = 1; i < 4; i++) stan.push([-rx, -rz + (2 * rz * i) / 4], [rx, -rz + (2 * rz * i) / 4]);
  for (const [x, z] of stan) {
    b.cyl('paint', 0.045, [x, 0, z], [x, 0.03, z], { seg: 8, tint: 0x3a3c3a });
    b.cyl('paint', 0.022, [x, 0, z], [x, RAIL_H, z], { seg: 6, tint: STEEL });
  }
  const railRun = (a, c) => {
    b.cyl('paint', 0.026, [a[0], RAIL_H, a[1]], [c[0], RAIL_H, c[1]], { seg: 7, tint: 0x6a706a, segL: 6 });
    b.cyl('paint', 0.008, [a[0], 0.46, a[1]], [c[0], 0.46, c[1]], { seg: 4, tint: 0x4a4e4a });
  };
  railRun([-rx, -rz], [rx, -rz]);
  railRun([-rx, rz], [rx, rz]);
  railRun([-rx, -rz], [-rx, rz]);
  railRun([rx, -rz], [rx, rz]);

  // ---- the skylight's coaming above the roof: four plates, a flat bar round its top, the torn hinges, two dogs
  {
    const y1 = S.coam;
    const t = S.t;
    const C = 0x6c726a;
    b.box('paint', S.x0 - t, -0.12, S.z0 - t, S.x1 + t, y1, S.z0, { uv: 0.5, tint: C, skip: 'pz' });
    b.box('paint', S.x0 - t, -0.12, S.z1, S.x1 + t, y1, S.z1 + t, { uv: 0.5, tint: C, skip: 'nz' });
    b.box('paint', S.x0 - t, -0.12, S.z0, S.x0, y1, S.z1, { uv: 0.5, tint: C, skip: 'px' });
    b.box('paint', S.x1, -0.12, S.z0, S.x1 + t, y1, S.z1, { uv: 0.5, tint: C, skip: 'nx' });
    const fb = 0.035;
    b.box('paint', S.x0 - fb, y1, S.z0 - fb, S.x1 + fb, y1 + 0.012, S.z0 + 0.002, { uv: 0.3, tint: 0x7a7e76 });
    b.box('paint', S.x0 - fb, y1, S.z1 - 0.002, S.x1 + fb, y1 + 0.012, S.z1 + fb, { uv: 0.3, tint: 0x7a7e76 });
    b.box('paint', S.x0 - fb, y1, S.z0, S.x0 + 0.002, y1 + 0.012, S.z1, { uv: 0.3, tint: 0x7a7e76 });
    b.box('paint', S.x1 - 0.002, y1, S.z0, S.x1 + fb, y1 + 0.012, S.z1, { uv: 0.3, tint: 0x7a7e76 });
    // the hinges on its forward side, torn open (the hatch went), a sheared pin standing out of one
    for (const z of [S.z0 + 0.15, S.z1 - 0.15]) {
      b.box('paint', S.x1 + t, y1 - 0.09, z - 0.05, S.x1 + 0.06, y1 + 0.01, z + 0.05, { uv: 0.2, tint: 0x4a4e4a });
      b.cyl('metal', 0.016, [S.x1 + 0.05, y1 - 0.02, z - 0.045], [S.x1 + 0.05, y1 - 0.02, z + 0.045], { seg: 6, tint: 0x6a6a64 });
    }
    // the dogs' lugs on the after side, a hand grab on the port side
    for (const z of [S.z0 + 0.2, S.z1 - 0.2]) b.box('paint', S.x0 - 0.05, y1 - 0.08, z - 0.025, S.x0 - t, y1 - 0.02, z + 0.025, { uv: 0.2, tint: 0x4a4e4a });
    b.geo('paint', tubeGeo([[S.x0 + 0.2, 0.12, S.z0 - t], [S.x0 + 0.2, 0.12, S.z0 - 0.07], [S.x1 - 0.2, 0.12, S.z0 - 0.07], [S.x1 - 0.2, 0.12, S.z0 - t]], 0.012, 5), { tint: 0x5a5e5a });
  }

  // ---- two cowls, the locker lashed to eyes in the roof
  for (const c of COWLS) cowl(b, c.x, 0, c.z, c.r, c.h, c.dir);
  {
    const L = LOCKER;
    b.box('wood', L.x0, 0, L.z0, L.x1, L.h, L.z1, { uv: 0.8, tint: 0x5c6258, grad: [0.6, 1], skip: 'ny' });
    b.box('wood', L.x0 - 0.02, L.h, L.z0 - 0.02, L.x1 + 0.02, L.h + 0.03, L.z1 + 0.02, { uv: 0.8, tint: 0x50564e });
    // the canvas cover over its forward half (the after corner is torn loose: WirelessRoof's flap)
    b.box('cloth', L.x0 + 0.35, L.h + 0.03, L.z0 - 0.03, L.x1 + 0.03, L.h + 0.04, L.z1 + 0.03, { uv: 1, tint: 0x6a6650, skip: 'ny' });
    b.box('cloth', L.x1 + 0.02, 0.25, L.z0 - 0.03, L.x1 + 0.03, L.h + 0.04, L.z1 + 0.03, { uv: 1, tint: 0x5e5a46 });
    // lashings over it to eyes in the roof
    for (const x of [L.x0 + 0.2, L.x1 - 0.2]) {
      const pts = [[x, 0.02, L.z0 - 0.15], [x, L.h + 0.06, L.z0 - 0.02], [x, L.h + 0.06, L.z1 + 0.02], [x, 0.02, L.z1 + 0.15]];
      b.geo('rope', tubeGeo(pts, 0.012, 5), { tint: 0x8a7a5a });
      for (const z of [L.z0 - 0.15, L.z1 + 0.15]) b.geo('paint', new THREE.TorusGeometry(0.025, 0.007, 4, 8), { at: [x, 0.02, z], rot: [0, Math.PI / 2, 0], tint: 0x3a3c3a });
    }
    b.quad('atlas', '+z', (L.x0 + L.x1) / 2 - 0.1, L.h * 0.55, L.z1 + 0.002, 0.42, 0.1, { rect: atlasRect('plaque', 2) });
  }

  // ---- the lead-in's post: a flange bolted to the roof, the steel post, two stays, the ribbed insulator
  {
    const P = POST;
    const y0 = P.top - P.insH;
    b.cyl('paint', 0.1, [P.x, 0, P.z], [P.x, 0.025, P.z], { seg: 10, tint: 0x3c403c });
    b.cyl('paint', P.r, [P.x, 0, P.z], [P.x, y0, P.z], { seg: 10, tint: STEEL, grad: [0.6, 1] });
    b.cyl('paint', P.r * 1.6, [P.x, y0 - 0.03, P.z], [P.x, y0, P.z], { seg: 10, tint: 0x4a4e4a });
    for (const [dx, dz] of [[-0.42, 0.18], [0.1, -0.42]]) b.cyl('paint', 0.012, [P.x + dx, 0.01, P.z + dz], [P.x, y0 * 0.6, P.z], { seg: 5, tint: STEEL }); // prettier-ignore
    const ribs = [[0.03, 0], [0.034, 0.015], [0.065, 0.03], [0.036, 0.05], [0.07, 0.075], [0.04, 0.1], [0.072, 0.13], [0.042, 0.155], [0.068, 0.18], [0.035, 0.205], [0.03, P.insH - 0.02], [0.012, P.insH - 0.005]];
    b.lathe('porcelain', ribs, { at: [P.x, y0, P.z], seg: 14, tint: 0xece6d4 });
    // the brass cap and the clamp the wire is made fast in
    b.cyl('metal', 0.02, [P.x, P.top - 0.012, P.z], [P.x, P.top + 0.012, P.z], { seg: 8, tint: 0xb08a40 });
    b.box('metal', P.x - 0.03, P.top + 0.005, P.z - 0.01, P.x + 0.03, P.top + 0.025, P.z + 0.01, { uv: 0.1, tint: 0xb08a40 });
  }
  // ---- the eyes at the forward corners the topmast's backstays are set up to (with their bottle screws)
  for (const s of [-1, 1]) {
    const x = RHX - 0.3;
    const z = s * (RHZ - 0.3);
    b.box('paint', x - 0.08, 0, z - 0.05, x + 0.08, 0.02, z + 0.05, { uv: 0.2, tint: 0x3a3c3a });
    b.geo('paint', new THREE.TorusGeometry(0.035, 0.01, 4, 8), { at: [x, 0.05, z], rot: [0, Math.PI / 2, 0], tint: 0x3a3c3a });
    b.cyl('paint', 0.016, [x, 0.08, z], [x + 0.08, 0.32, z + s * 0.02], { seg: 6, tint: 0x6a6a64 });
  }
  // ---- (WP35) what was loose up here has slid down the slope and fetched up in the low corner, forward and to
  //      starboard, against the rail: a lifebuoy off its bracket, a fire bucket on its side, a coil of spare aerial wire
  {
    const D = SLID;
    b.geo('paint', new THREE.TorusGeometry(0.27, 0.07, 8, 18), { at: [D.buoy.x, 0.3, D.buoy.z], rot: [0.1, Math.PI / 2 - 0.25, 1.2], tint: 0xd8d2c4 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      b.geo('paint', new THREE.TorusGeometry(0.271, 0.073, 8, 3, 0.45), { at: [D.buoy.x, 0.3, D.buoy.z], rot: [0.1, Math.PI / 2 - 0.25, 1.2 + a], tint: 0xa8281e });
    }
    b.cyl('paint', 0.12, [D.bucket.x - 0.12, 0.12, D.bucket.z - 0.1], [D.bucket.x + 0.12, 0.12, D.bucket.z + 0.12], { seg: 12, r1: 0.1, tint: 0xa8281e });
    b.geo('rope', new THREE.TorusGeometry(0.18, 0.035, 6, 16), { at: [D.coil.x, 0.035, D.coil.z], rot: [Math.PI / 2, 0, 0], tint: 0x6a5a40 });
    b.geo('rope', new THREE.TorusGeometry(0.15, 0.03, 6, 16), { at: [D.coil.x + 0.02, 0.09, D.coil.z], rot: [Math.PI / 2 + 0.12, 0, 0], tint: 0x6a5a40 });
    // the wet tracks they left across the canvas, down the slope
    for (const [x0, z0, x1, z1] of [[0.6, 0.3, D.buoy.x - 0.3, D.buoy.z], [1.4, 1.1, D.bucket.x - 0.15, D.bucket.z - 0.1]]) {
      const mx = (x0 + x1) / 2;
      const mz = (z0 + z1) / 2;
      b.quad('paint', '+y', mx, 0.004, mz, Math.hypot(x1 - x0, z1 - z0), 0.12, { uv: 1, tint: 0x45443e, spin: -Math.atan2(z1 - z0, x1 - x0) });
    }
  }
}

/** (WP35) Where the loose things lie, fetched up against the forward rail in the low corner. */
export const SLID = { buoy: { x: 3.0, z: 1.62 }, bucket: { x: 3.08, z: 2.0 }, coil: { x: 2.72, z: 2.12 } };

/** Corners and stops of the roof's furniture, for the colliders. */
export const ROOF_SOLIDS = {
  cowls: COWLS.map((c) => ({ x: c.x, z: c.z, r: c.r * 1.6 })),
  locker: LOCKER,
  post: { x: POST.x, z: POST.z, r: 0.1 },
  eyes: [-1, 1].map((s) => ({ x: RHX - 0.3, z: s * (RHZ - 0.3) })),
  slid: { x0: 2.5, z0: 1.3, x1: RHX, z1: 2.35 }, // (WP35) the pile in the low corner
};

// ------------------------------------------------------------------------------------------ the ship

/** The hull's flank on one side (s = +1 starboard): a strip from below the sea up to the top line. */
function hullSide(s) {
  const xs = [];
  for (let x = SHIP.stern; x < SHIP.fcsle.x1 - 0.01; x += 3) xs.push(x);
  xs.push(SHIP.fcsle.x1, SHIP.front, SHIP.front + 0.001, SHIP.well.x1, SHIP.well.x1 + 0.001, SHIP.aftDeck, SHIP.aftDeck - 0.001);
  xs.sort((a, b) => a - b);
  const topAt = (x) => {
    if (x > SHIP.well.x1) return fcsleY(x) + 1.0;
    if (x > SHIP.front) return SHIP.well.y + 1.1;
    if (x >= SHIP.aftDeck) return SHIP.hullTop;
    return SHIP.hullTop + 1.0;
  };
  const pos = [];
  const uv = [];
  const idx = [];
  xs.forEach((x, i) => {
    const z = s * halfBreadth(x);
    const t = topAt(x);
    pos.push(x, -34, z, x, t, z);
    uv.push(x / 3, -34 / 3, x / 3, t / 3);
    if (i > 0) {
      const k = (i - 1) * 2;
      if (s > 0) idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      else idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A deck following the hull's plan between x0 and x1 at height y(x), inset from the side. */
function planDeck(x0, x1, yAt, inset, step = 3) {
  const pos = [];
  const uv = [];
  const idx = [];
  const xs = [];
  for (let x = x0; x < x1; x += step) xs.push(x);
  xs.push(x1);
  xs.forEach((x, i) => {
    const hb = Math.max(0.05, halfBreadth(x) - inset);
    const y = yAt(x);
    pos.push(x, y, -hb, x, y, hb);
    uv.push(x / 4, -hb / 2, x / 4, hb / 2);
    if (i > 0) {
      const k = (i - 1) * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The arm of a davit standing at x on side s, curving outboard to its head. */
function davitPts(x, s) {
  const z0 = SHIP.davitZ * s;
  const R = SHIP.headZ - SHIP.davitZ;
  const yBend = SHIP.headY - R;
  const pts = [[x, DECK_Y, z0], [x, DECK_Y + 0.6, z0], [x, yBend, z0]];
  for (let i = 1; i <= 7; i++) {
    const a = (i / 7) * (Math.PI / 2);
    pts.push([x, yBend + Math.sin(a) * R, z0 + s * (1 - Math.cos(a)) * R]);
  }
  pts.push([x, SHIP.headY - 0.05, s * (SHIP.headZ + 0.14)]);
  return pts;
}

export function buildShip(b, seaYAt, downDir, rng = new RNG(6601)) {
  const glows = [];
  const lines = [];
  const lamps = [];
  const glow = (x, y, z, size, c, over = 0) => glows.push([x, y, z, size, c[0], c[1], c[2], over]);
  const WARM = [2.0, 1.45, 0.7];
  const DIM = [0.9, 0.62, 0.3];
  const seg = (a, c) => lines.push(a[0], a[1], a[2], c[0], c[1], c[2]);
  const poly = (pts) => {
    for (let i = 1; i < pts.length; i++) seg(pts[i - 1], pts[i]);
  };

  // ---- the hull (dark plating) and the white superstructure's sides with their windows
  for (const s of [-1, 1]) b.geo('hull', hullSide(s), { tint: 0x2a2c30, grad: [0.5, 1] });
  const ss0 = SHIP.aftDeck;
  const ss1 = SHIP.front;
  for (const s of [-1, 1]) {
    const z = s * BEAM;
    b.box('plate', ss0, SHIP.hullTop, Math.min(z, z - s * 0.12), SHIP.fwdDeck, DECK_Y, Math.max(z, z - s * 0.12), { uv: 2, sx: 26, grad: [0.55, 1] });
    b.box('plate', SHIP.fwdDeck, SHIP.hullTop, Math.min(z, z - s * 0.12), ss1, SHIP.bridge.y0 + 1.1, Math.max(z, z - s * 0.12), { uv: 2, sx: 3, grad: [0.55, 1] });
    // a band where the white meets the black, rows of windows (A deck) and portholes (B deck)
    b.box('plate', ss0, SHIP.hullTop - 0.06, Math.min(z, z + s * 0.03), ss1, SHIP.hullTop + 0.08, Math.max(z, z + s * 0.03), { uv: 2, tint: 0x6a2a24 });
    for (let x = ss0 + 2; x < ss1 - 1; x += 2.3) {
      const lit = rng.chance(0.18);
      const yw = x > SHIP.fwdDeck - 0.5 ? SHIP.bridge.y0 - 1.3 : DECK_Y - 1.4;
      b.quad(lit ? 'lit' : 'glass', s > 0 ? '+z' : '-z', x, yw, z + s * 0.005, 0.7, 0.75, { rect: atlasRect('window', 3) });
      if (lit && x > -30) glow(x, yw, z + s * 0.25, 0.7, DIM, 1);
      const lp = rng.chance(0.12);
      const yp = SHIP.hullTop + 1.2;
      b.quad(lp ? 'lit' : 'glass', s > 0 ? '+z' : '-z', x + 1.1, yp, z + s * 0.005, 0.32, 0.32, { rect: atlasRect('porthole', 2) });
      if (lp && x > -20) glow(x + 1.1, yp, z + s * 0.2, 0.45, DIM, 1);
    }
  }
  // portholes along the black hull forward, some still lit just above the sea
  for (const s of [-1, 1]) {
    for (let x = 18; x < 66; x += 2.2) {
      for (const y of [SHIP.hullTop - 1.4, SHIP.hullTop - 3.2]) {
        const sea = seaYAt(x, s * halfBreadth(x));
        if (y < sea + 0.35) continue;
        const z = s * (halfBreadth(x) + 0.01);
        const lit = rng.chance(0.4);
        b.quad(lit ? 'lit' : 'glass', s > 0 ? '+z' : '-z', x, y, z, 0.3, 0.3, { rect: atlasRect('porthole', 2) });
        if (lit) glow(x, y, z + s * 0.15, 0.5, WARM, 1);
      }
    }
  }

  // ---- the boat deck: wet teak round the houses, rails along its edges
  const deck = (x0, x1, z0, z1) => b.box('deck', x0, DECK_Y - 0.2, z0, x1, DECK_Y, z1, { uv: [4, 2], sx: Math.max(1, Math.round((x1 - x0) / 3)), sz: Math.max(1, Math.round((z1 - z0) / 3)), skip: 'ny' });
  const H = SHIP.house;
  deck(ss0, H.x0, -BEAM, BEAM);
  deck(H.x0, H.x1, H.hz, BEAM);
  deck(H.x0, H.x1, -BEAM, -H.hz);
  deck(H.x1, -RHX, -BEAM, BEAM);
  deck(-RHX, RHX, RHZ, BEAM);
  deck(-RHX, RHX, -BEAM, -RHZ);
  deck(RHX, SHIP.fwdDeck, -BEAM, BEAM);
  // the step down to the bridge deck: the boat deck's forward bulkhead (portholes), a rail along its edge, the bridge deck
  const BY = SHIP.bridge.y0;
  b.box('plate', SHIP.fwdDeck, BY, -BEAM, SHIP.fwdDeck + 0.15, DECK_Y, BEAM, { uv: 2, sz: 6 });
  for (let z = -BEAM + 1; z < BEAM - 0.5; z += 1.7) b.quad(rng.chance(0.2) ? 'lit' : 'glass', '+x', SHIP.fwdDeck + 0.155, BY + 1.45, z, 0.32, 0.32, { rect: atlasRect('porthole', 2) });
  for (let z = -BEAM + 0.1; z <= BEAM; z += 2.15) b.cyl('paint', 0.024, [SHIP.fwdDeck + 0.1, DECK_Y, z], [SHIP.fwdDeck + 0.1, DECK_Y + 1.05, z], { seg: 5, tint: 0xd8d4c8 });
  b.box('wood', SHIP.fwdDeck + 0.06, DECK_Y + 1.02, -BEAM, SHIP.fwdDeck + 0.14, DECK_Y + 1.08, BEAM, { uv: 1, sz: 6, tint: 0x6a4a30 });
  b.box('deck', SHIP.fwdDeck, BY - 0.2, -BEAM, SHIP.front, BY, BEAM, { uv: [4, 2], sx: 3, sz: 4, skip: 'ny' });
  for (const s of [-1, 1]) {
    const z = s * (BEAM - 0.08);
    for (let x = ss0; x <= SHIP.fwdDeck; x += 2.4) b.cyl('paint', 0.024, [x, DECK_Y, z], [x, DECK_Y + 1.05, z], { seg: 5, tint: 0xd8d4c8 });
    b.box('wood', ss0, DECK_Y + 1.02, z - 0.04, SHIP.fwdDeck, DECK_Y + 1.08, z + 0.04, { uv: 1, sx: 26, tint: 0x6a4a30 });
    b.cyl('paint', 0.01, [ss0, DECK_Y + 0.55, z], [SHIP.fwdDeck, DECK_Y + 0.55, z], { seg: 4, segL: 20, tint: 0xc8c4b8 });
  }
  b.box('wood', ss0 - 0.04, DECK_Y + 1.02, -BEAM, ss0 + 0.04, DECK_Y + 1.08, BEAM, { uv: 1, sz: 6, tint: 0x6a4a30 });

  // ---- davits: the empty pairs (falls run out to the sea), and the last boat's pair far forward to starboard
  const fallLen = (top) => Math.max(2, top[1] - seaYAt(top[0], top[2]) - 1.6);
  const davit = (x, s, empty) => {
    const pts = davitPts(x, s);
    b.geo('paint', tubeGeo(pts, (i, n) => 0.085 - 0.03 * (i / (n - 1)), 7), { tint: WHITE, grad: [0.7, 1] });
    b.cyl('paint', 0.16, [x, DECK_Y, s * SHIP.davitZ], [x, DECK_Y + 0.35, s * SHIP.davitZ], { seg: 8, tint: 0xc8c4b8 });
    const head = [x, SHIP.headY - 0.32, s * (SHIP.headZ + 0.1)];
    b.box('paint', head[0] - 0.08, head[1] - 0.12, head[2] - 0.06, head[0] + 0.08, head[1] + 0.12, head[2] + 0.06, { tint: 0x2a2c30 });
    if (!empty) return head;
    // the falls hang straight down (along the world's down) nearly to the sea, the lower block on the end
    const L = fallLen(head);
    for (const dz of [-0.05, 0.05]) {
      const e = [head[0] + downDir.x * L, head[1] + downDir.y * L, head[2] + dz + downDir.z * L];
      seg([head[0], head[1], head[2] + dz], e);
    }
    const e = [head[0] + downDir.x * L, head[1] + downDir.y * L, head[2] + downDir.z * L];
    b.box('paint', e[0] - 0.09, e[1] - 0.16, e[2] - 0.07, e[0] + 0.09, e[1], e[2] + 0.07, { tint: 0x2a2c30 });
    return head;
  };
  for (const s of [-1, 1]) {
    for (const [x0, x1] of SHIP.pairs) {
      davit(x0, s, true);
      davit(x1, s, true);
      for (const x of [x0 + 0.9, x1 - 0.9]) b.box('wood', x - 0.22, DECK_Y, s * (BEAM - 1.6) - 0.5, x + 0.22, DECK_Y + 0.3, s * (BEAM - 1.6) + 0.5, { uv: 1, tint: 0x8a7050 });
    }
  }
  const [bx0, bx1] = SHIP.boat.davits;
  davit(bx0, -1, true);
  davit(bx1, -1, true);
  const h0 = davit(bx0, 1, false);
  const h1 = davit(bx1, 1, false);
  // the last boat, swung out level with the deck and waiting, her falls taut to the hooks
  const bz = SHIP.headZ + 0.1;
  const tmp = new GeoBatch();
  const { lantern } = buildLifeboat(tmp, 15);
  mergeBatch(b, tmp, new THREE.Matrix4().makeTranslation(SHIP.boat.x, SHIP.boat.keel, bz));
  for (const [h, dx] of [[h0, -3.6], [h1, 3.6]]) {
    const hook = [SHIP.boat.x + dx, SHIP.boat.keel + 0.3, bz];
    seg([h[0], h[1], h[2] - 0.05], [hook[0], hook[1], hook[2] - 0.03]);
    seg([h[0], h[1], h[2] + 0.05], [hook[0], hook[1], hook[2] + 0.03]);
  }
  const lanternAt = [SHIP.boat.x + lantern[0], SHIP.boat.keel + lantern[1] + 0.11, bz + lantern[2]];
  glow(lanternAt[0], lanternAt[1], lanternAt[2], 0.7, WARM, 1);
  lamps.push({ x: lanternAt[0], y: lanternAt[1] + 0.3, z: lanternAt[2] - 0.3, intensity: 0.9, color: 0xffb860 });

  // ---- the long deckhouse aft, its roof, windows; the funnel on it
  {
    b.box('plate', H.x0, DECK_Y, -H.hz, H.x1, DECK_Y + H.h, H.hz, { uv: 2, sx: 14, sz: 4, grad: [0.62, 1], skip: 'ny' });
    b.box('paint', H.x0 - 0.15, DECK_Y + H.h, -H.hz - 0.15, H.x1 + 0.15, DECK_Y + H.h + 0.15, H.hz + 0.15, { uv: 2, sx: 10, sz: 3, tint: 0x8a8880 });
    for (const s of [-1, 1]) {
      for (let x = H.x0 + 1.5; x < H.x1 - 1; x += 2.25) {
        const lit = rng.chance(0.22);
        b.quad(lit ? 'lit' : 'glass', s > 0 ? '+z' : '-z', x, DECK_Y + 1.45, s * (H.hz + 0.005), 0.62, 0.6, { rect: atlasRect('window', 3) });
      }
    }
    for (const z of [-2.6, -0.9, 0.9, 2.6]) {
      const lit = Math.abs(z) < 1;
      b.quad(lit ? 'lit' : 'glass', '+x', H.x1 + 0.005, DECK_Y + 1.45, z, 0.62, 0.6, { rect: atlasRect('window', 3) });
    }
    // the front's deck lamp (alight), and a dead one on the side
    const lampP = [H.x1 + 0.12, DECK_Y + 2.15, 2.6];
    b.geo('lit', new THREE.SphereGeometry(0.08, 8, 6), { at: lampP, rect: atlasRect('lampLit', 3) });
    b.box('paint', H.x1, lampP[1] + 0.07, lampP[2] - 0.1, H.x1 + 0.2, lampP[1] + 0.11, lampP[2] + 0.1, { tint: 0x2a2a28 });
    glow(lampP[0] + 0.05, lampP[1], lampP[2], 1.1, WARM);
    lamps.push({ x: lampP[0] + 0.6, y: lampP[1] - 0.1, z: lampP[2], intensity: 1.1, color: 0xffc27a });
    // cowls and a skylight on its roof
    const y = DECK_Y + H.h + 0.15;
    for (const [x, z, r, dir] of [[-10, 3.2, 0.3, 1], [-12, -3.3, 0.28, 1], [-36, 3.3, 0.3, -1], [-40, -3.1, 0.26, 1]]) cowl(b, x, y, z, r, r * 6, dir); // prettier-ignore
    b.box('paint', -16, y, -1.2, -12.5, y + 0.6, 1.2, { uv: 1, tint: 0x6a6e66 });
    b.quad('glass', '+y', -14.25, y + 0.61, 0, 3.3, 2.2, { rect: atlasRect('skylight', 3) });
  }
  {
    const F = SHIP.funnel;
    const y0 = DECK_Y + H.h + 0.15;
    const h = F.y1 - y0;
    const g = new THREE.CylinderGeometry(1, 1, h, 28, 6, true);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const yy = p.getY(i) + h / 2;
      p.setXYZ(i, p.getX(i) * F.rx - yy * F.rake, yy, p.getZ(i) * F.rz);
    }
    g.computeVertexNormals();
    b.geo('funnel', g, { at: [F.x, y0, F.z] });
    // the soot-black inside, the casing round its foot, the steam pipes up its forward face
    b.geo('paint', new THREE.CircleGeometry(1, 20).scale(F.rx * 0.97, F.rz * 0.97, 1).rotateX(-Math.PI / 2), { at: [F.x - h * F.rake, F.y1 - 0.4, F.z], tint: 0x080808 });
    b.box('paint', F.x - F.rx - 0.4, y0, F.z - F.rz - 0.4, F.x + F.rx + 0.4, y0 + 0.9, F.z + F.rz + 0.4, { uv: 2, tint: 0xd8d4c6 });
    for (const dz of [-0.55, 0.55]) {
      b.cyl('paint', 0.16, [F.x + F.rx + 0.15, y0, dz], [F.x + F.rx + 0.15 - h * F.rake, F.y1 + 1.0, dz], { seg: 8, tint: 0x8a8880 });
    }
    // her guys: three a side from a band high on the funnel down to the house's roof and the deck
    for (const s of [-1, 1]) {
      for (const [fx, tx, tz] of [[0.6, -4, H.hz - 0.3], [0, 0, BEAM - 0.4], [-0.6, 4, H.hz - 0.3]]) {
        const top = [F.x + fx * F.rx - 12.5 * F.rake, y0 + 12.5, s * F.rz * Math.sqrt(1 - fx * fx) * 0.95];
        const foot = [F.x + tx, Math.abs(tz) > H.hz ? DECK_Y + 0.05 : y0 + 0.05, s * tz];
        seg(top, foot);
      }
    }
  }

  // ---- the wheelhouse forward, a little lower than this roof, its wings out over the sides
  {
    const Bd = SHIP.bridge; // (on the bridge deck)
    b.box('plate', Bd.x0, Bd.y0, -Bd.hz, Bd.x1, Bd.y0 + Bd.h, Bd.hz, { uv: 2, sx: 3, sz: 4, grad: [0.62, 1], skip: 'ny' });
    b.box('paint', Bd.x0 - 0.2, Bd.y0 + Bd.h, -Bd.hz - 0.2, Bd.x1 + 0.35, Bd.y0 + Bd.h + 0.15, Bd.hz + 0.2, { uv: 2, tint: 0x8a8880 });
    for (let z = -Bd.hz + 0.6; z < Bd.hz - 0.3; z += 0.9) {
      const lit = Math.abs(z) < 1.4;
      b.quad(lit ? 'lit' : 'glass', '+x', Bd.x1 + 0.005, Bd.y0 + 1.7, z, 0.72, 0.8, { rect: atlasRect('window', 3) });
    }
    glow(Bd.x1 + 0.3, Bd.y0 + 1.7, 0, 1.0, DIM);
    for (const s of [-1, 1]) {
      b.box('paint', Bd.x0 + 0.4, Bd.y0 - 0.15, s > 0 ? Bd.hz : -Bd.wing, Bd.x0 + 2.6, Bd.y0, s > 0 ? Bd.wing : -Bd.hz, { uv: 1, tint: 0x9a968a });
      b.box('plate', Bd.x0 + 0.4, Bd.y0, s * Bd.wing - 0.05, Bd.x0 + 2.6, Bd.y0 + 1.1, s * Bd.wing + 0.05, { uv: 2 });
      b.box('plate', Bd.x0 + 2.55, Bd.y0, s > 0 ? Bd.hz : -Bd.wing, Bd.x0 + 2.65, Bd.y0 + 1.1, s > 0 ? Bd.wing : -Bd.hz, { uv: 2 });
      // the side light on the wing's end (green to starboard, red to port)
      glow(Bd.x0 + 1.5, Bd.y0 + 1.35, s * (Bd.wing + 0.1), 0.6, s > 0 ? [0.3, 1.6, 0.6] : [1.8, 0.25, 0.2], 1);
    }
    // the superstructure's face, down to the well deck, rows of portholes
    b.box('plate', SHIP.front - 0.2, SHIP.well.y, -BEAM, SHIP.front, Bd.y0, BEAM, { uv: 2, sz: 6, sx: 1, grad: [0.55, 1] });
    for (const y of [Bd.y0 - 1.3, Bd.y0 - 3.6]) {
      for (let z = -BEAM + 0.8; z < BEAM - 0.5; z += 1.6) {
        const lit = rng.chance(0.15);
        b.quad(lit ? 'lit' : 'glass', '+x', SHIP.front + 0.005, y, z, 0.34, 0.34, { rect: atlasRect('porthole', 2) });
        if (lit) glow(SHIP.front + 0.2, y, z, 0.45, DIM);
      }
    }
  }

  // ---- the lower wireless mast between the house and the bridge (the topmast above its cap is WirelessRoof's)
  {
    const M = SHIP.mast;
    b.cyl('paint', M.r0, [M.x, DECK_Y, M.z], [M.x, M.break + 0.4, M.z], { seg: 12, r1: M.r0 * 0.8, tint: 0xc8b88a, grad: [0.6, 1] });
    b.box('paint', M.x - 0.3, M.break + 0.2, M.z - 0.3, M.x + 0.3, M.break + 0.5, M.z + 0.3, { tint: 0x2a2a28 }); // the cap
    b.box('paint', M.x - 0.12, M.break - 0.3, M.z - 1.1, M.x + 0.12, M.break - 0.18, M.z + 1.1, { tint: 0x8a8678 }); // crosstrees
    b.cyl('paint', 0.06, [M.x, M.break - 0.6, M.z], [M.x + 0.6, M.break - 1.0, M.z], { seg: 6, tint: 0x8a8678 }); // the lamp's bracket
    glow(M.x + 0.62, M.break - 1.1, M.z, 1.2, [1.9, 1.85, 1.6]);
    for (const s of [-1, 1]) {
      for (const dx of [-1.4, 1.4]) seg([M.x, M.break - 0.2, M.z + s * 1.05], [M.x + dx, DECK_Y + 0.05, M.z + s * 3.2]);
      b.box('paint', M.x - 0.1, DECK_Y, s * 3.2 - 0.1, M.x + 0.1, DECK_Y + 0.08, s * 3.2 + 0.1, { tint: 0x3a3a38 });
    }
  }

  // ---- the well deck forward of the bridge (awash at its forward end), the forecastle going under, the foremast
  {
    const W2 = SHIP.well;
    b.geo('deck', planDeck(W2.x0, W2.x1, () => W2.y, 0.15, 4), { uv: [1, 1], tint: 0x8a8a84 });
    b.box('paint', 26, W2.y, -2.2, 31, W2.y + 0.9, 2.2, { uv: 1, tint: 0x4a5048 }); // hatch coaming
    b.box('cloth', 25.9, W2.y + 0.9, -2.3, 31.1, W2.y + 0.95, 2.3, { uv: 1.2, tint: 0x3a4036 });
    for (const x of [24, 34]) {
      b.cyl('paint', 0.24, [x, W2.y, 0], [x, W2.y + 7.5, 0], { seg: 10, tint: 0xc8b88a });
      b.box('paint', x - 0.5, W2.y, 1.2, x + 0.5, W2.y + 0.8, 2.2, { tint: 0x3a3c3a }); // winch
      seg([x, W2.y + 7.2, 0], [x + 4.5, W2.y + 0.6, 0]);
    }
    // the forecastle's bulkhead, its deck sheering up to the stem, bitts, the windlass
    b.box('plate', W2.x1 - 0.2, W2.y, -halfBreadth(W2.x1) + 0.1, W2.x1, fcsleY(W2.x1), halfBreadth(W2.x1) - 0.1, { uv: 2, sz: 6, grad: [0.55, 1] });
    b.geo('deck', planDeck(SHIP.fcsle.x0, SHIP.fcsle.x1 - 0.5, fcsleY, 0.15, 3), { uv: [1, 1], tint: 0x8a8a84 });
    for (const [x, z] of [[46, 2.6], [46, -2.6], [70, 1.6], [70, -1.6]]) b.cyl('paint', 0.18, [x, fcsleY(x), z], [x, fcsleY(x) + 0.7, z], { seg: 8, tint: 0x2a2a28 }); // prettier-ignore
    b.box('paint', 76, fcsleY(76), -1.4, 79, fcsleY(76) + 1.1, 1.4, { tint: 0x3a3c3a });
    const F = SHIP.foremast;
    const fy = fcsleY(F.x);
    b.cyl('paint', 0.3, [F.x, fy, 0], [F.x, fy + F.h, 0], { seg: 10, r1: 0.14, tint: 0xc8b88a, grad: [0.5, 1] });
    b.box('paint', F.x - 0.12, fy + F.h - 2.2, -2.8, F.x + 0.12, fy + F.h - 2.0, 2.8, { tint: 0x8a8678 });
    glow(F.x + 0.3, fy + F.h - 3.2, 0, 1.3, [1.9, 1.85, 1.6]);
    seg([F.x, fy + F.h - 0.5, 0], [SHIP.fcsle.x1 - 0.5, fcsleY(SHIP.fcsle.x1) + 1, 0]); // forestay to the stem
    for (const s of [-1, 1]) {
      seg([F.x, fy + F.h - 2.1, 0], [F.x - 6, fy + 0.8, s * (halfBreadth(F.x - 6) - 0.2)]);
      seg([F.x, fy + F.h - 2.1, 0], [W2.x1 + 1.5, W2.y + 3.4, s * (halfBreadth(W2.x1) - 0.3)]);
    }
    // the stem's bulwark and rails along the forecastle (going under)
    for (const s of [-1, 1]) {
      for (let x = SHIP.fcsle.x0 + 1; x < SHIP.fcsle.x1 - 4; x += 2.6) {
        const z = s * (halfBreadth(x) - 0.15);
        b.cyl('paint', 0.03, [x, fcsleY(x), z], [x, fcsleY(x) + 1.0, z], { seg: 4, tint: 0xd0ccc0 });
      }
    }
  }
  return { glows, lines, lamps, lantern: lanternAt, boatX: SHIP.boat.x };
}
