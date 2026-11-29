// The deck itself and everything along its edges: caulked teak planking, the waterway and its scuppers, the open rail
// (stanchions, three wires, a teak top rail) with the gap where the last boat is loaded, the stern rail with the
// ensign staff, a lifebuoy, mooring bitts and a coiled hawser, and the forward rail over the drop to the well deck.

import * as THREE from 'three';
import { AFT, BOW, HZ, RAIL_H, WATERWAY, SCUPPER_PITCH, STERN, GAP, WELL } from '../layout.js';
import { tubeGeo, sagLine, coilPoints } from './geo.js';
import { atlasRect } from '../paint.js';

const WHITE = 0xe4e0d4;
const IRON = 0x2a2c30;
const WIRE_Y = [0.3, 0.56, 0.8];
const TOP = [RAIL_H - 0.055, RAIL_H];

export function buildDeck(b, rng) {
  // ---- planking: the main field, a margin plank along the wall and one along the waterway (both run straight)
  b.box('deck', AFT, -0.22, -HZ, BOW, 0, WATERWAY.z0, { uv: [4, 2], sx: 40, sz: 6, skip: 'nx px' });
  // the steel waterway: a shallow gutter between the planks and the rail, painted grey, with a coaming lip
  b.box('paint', AFT, -0.22, WATERWAY.z0, BOW, WATERWAY.y, HZ, { uv: 2, tint: 0x5a5e62, sx: 20 });
  b.box('paint', AFT, WATERWAY.y, HZ - 0.03, BOW, 0.06, HZ, { uv: 2, tint: 0x6a6e70 });
  // scuppers: a grated slot in the waterway every few metres, with the side plating's drain mouth outside
  for (let x = AFT + 1.6; x < BOW - 0.5; x += SCUPPER_PITCH) {
    b.box('paint', x - 0.14, WATERWAY.y - 0.002, WATERWAY.z0 + 0.05, x + 0.14, WATERWAY.y + 0.004, HZ - 0.05, { uv: 2, tint: 0x0a0a0a });
    b.box('paint', x - 0.13, -0.2, HZ, x + 0.13, -0.1, HZ + 0.015, { tint: 0x050505 });
    // the rust it has left down the white side
    b.quad('paint', '+z', x, -0.75, HZ + 0.006, 0.12, 1.1, { tint: 0x6e4a30 });
  }

  // ---- the rail along the ship's side
  const stanchions = [];
  for (let x = AFT + 0.06; x <= BOW - 0.05; x += 1.5) {
    if (x > GAP.x0 - 0.75 && x < GAP.x1 + 0.75) continue;
    stanchions.push(x);
  }
  stanchions.push(GAP.x0 - 0.7, GAP.x1 + 0.7, BOW - 0.06);
  stanchions.sort((p, q) => p - q);
  const railZ = HZ + 0.035;
  for (const x of stanchions) stanchion(b, x, railZ, RAIL_H);
  // the three wires and the teak top rail, broken at the loading gap
  const runs = [
    [AFT + 0.06, GAP.x0 - 0.7],
    [GAP.x1 + 0.7, BOW - 0.06],
  ];
  for (const [x0, x1] of runs) {
    for (const y of WIRE_Y) b.cyl('paint', 0.007, [x0, y, railZ], [x1, y, railZ], { seg: 4, tint: 0x8a8c8a });
    b.box('wood', x0 - 0.03, TOP[0], railZ - 0.045, x1 + 0.03, TOP[1], railZ + 0.045, { uv: 1, sx: Math.ceil((x1 - x0) / 3) });
  }
  // the gap: the rail is unshipped between the davits; two heavy posts, and the chain that went across unhooked, hanging
  // from the after post and lying in a heap on the waterway
  for (const x of [GAP.x0 - 0.7, GAP.x1 + 0.7]) b.box('paint', x - 0.05, 0, railZ - 0.05, x + 0.05, RAIL_H + 0.04, railZ + 0.05, { tint: WHITE, uv: 2 });
  {
    const a = [GAP.x0 - 0.64, 0.95, railZ];
    b.geo('paint', tubeGeo([a, [GAP.x0 - 0.6, 0.5, railZ - 0.02], [GAP.x0 - 0.5, 0.06, railZ - 0.06]], 0.012, 4), { tint: 0x4a4a48 });
    b.geo('paint', tubeGeo(coilPoints(GAP.x0 - 0.2, WATERWAY.y, HZ - 0.13, 0.03, 0.1, 2.2, 0.012, 8), 0.012, 4), { tint: 0x4a4a48 });
    void sagLine;
    void IRON;
  }

  // ---- the stern rail (the taffrail) across the deck at x = AFT, heavier, with a teak cap
  const sx = AFT - 0.035;
  for (let z = -HZ + 0.05; z <= HZ + 0.04; z += 1.04) stanchion(b, sx, z, RAIL_H);
  for (const y of WIRE_Y) b.cyl('paint', 0.007, [sx, y, -HZ + 0.03], [sx, y, HZ + 0.07], { seg: 4, tint: 0x8a8c8a });
  b.box('wood', sx - 0.06, TOP[0] - 0.02, -HZ, sx + 0.06, TOP[1] + 0.01, HZ + 0.08, { uv: 1, sz: 4 });
  // the stern end of the deck: a white end plate dropping to the deck below aft
  b.box('plate', AFT - 0.12, -2.85, -HZ - 8, AFT, 0, HZ, { uv: 2, sz: 4, tint: 0xd8d4c8 });
  b.box('deck', AFT - 7, -3.05, -HZ - 8, AFT - 0.12, -2.85, HZ, { uv: [4, 2], tint: 0x6a6a6a, sx: 4 });
  // the ensign staff behind the rail, in two brackets, and the ensign hanging from it
  {
    const s = STERN.staff;
    const x = s.x - 0.32;
    b.cyl('wood', 0.04, [x, -1.4, s.z], [x, 4.6, s.z], { seg: 8, r1: 0.025, tint: 0xc8b090 });
    b.lathe('paint', [[0.001, 4.6], [0.06, 4.62], [0.06, 4.7], [0.001, 4.74]], { at: [x, 0, s.z], seg: 8, tint: 0xc9a24a });
    for (const y of [0.35, RAIL_H - 0.03]) b.box('paint', x - 0.05, y - 0.03, s.z - 0.06, sx + 0.02, y + 0.03, s.z + 0.06, { tint: IRON });
    // halyard
    b.cyl('rope', 0.005, [x - 0.05, 4.55, s.z], [x - 0.05, 0.9, s.z + 0.02], { seg: 3 });
    ensign(b, x, s.z, rng);
  }
  // the lifebuoy hung on the inboard face of the stern rail
  {
    const u = STERN.buoy;
    const g = new THREE.TorusGeometry(0.33, 0.075, 8, 20);
    // red and white quarters, as the ship's buoys are painted
    const col = [];
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getY(i), p.getX(i));
      const q = Math.floor(((a + Math.PI * 2 + Math.PI / 4) % (Math.PI * 2)) / (Math.PI / 2));
      const c = new THREE.Color(q % 2 ? 0xe8e4da : 0xb8281e);
      col.push(c.r, c.g, c.b);
    }
    paintVertexColours(b, 'paint', g, col, { at: [u.x + 0.09, 0.58, u.z], rot: [0, Math.PI / 2, 0] });
    b.box('paint', u.x + 0.02, 0.88, u.z - 0.03, u.x + 0.09, 1.0, u.z + 0.03, { tint: IRON });
    // its line, hung in a loose bight beside it
    b.geo('rope', tubeGeo(sagLine([u.x + 0.1, 0.96, u.z + 0.36], [u.x + 0.1, 0.96, u.z + 0.62], 0.42, 10), 0.011, 4));
  }
  // mooring bitts and the hawser: figure-of-eight turns round one pair, the rest flaked in a coil
  for (const bt of STERN.bitts) bitts(b, bt.x, bt.z);
  {
    const c = STERN.coil;
    b.geo('rope', tubeGeo(coilPoints(c.x, 0, c.z, 0.12, c.r, 4.5, 0.038, 10), 0.038, 4), { tint: 0x9a8a6a });
    b.geo('rope', tubeGeo(coilPoints(c.x + 0.02, 0.07, c.z + 0.01, 0.2, c.r - 0.06, 2.5, 0.036, 10), 0.036, 4), { tint: 0x8a7a5a });
    // the end led off to the bitts: figure-of-eight turns
    const bt = STERN.bitts[0];
    const pts = [[c.x - c.r, 0.04, c.z]];
    for (let i = 0; i < 3; i++) {
      const y = 0.1 + i * 0.09;
      pts.push([bt.x + 0.32, y, bt.z - 0.12], [bt.x + 0.1, y + 0.02, bt.z + 0.2], [bt.x - 0.1, y + 0.03, bt.z - 0.2], [bt.x - 0.32, y + 0.04, bt.z + 0.12]);
    }
    b.geo('rope', tubeGeo(pts, 0.036, 5), { tint: 0x9a8a6a });
  }

  // ---- the forward end: the rail across the deck and the drop to the well deck
  const fx = BOW + 0.035;
  for (let z = -HZ + 0.05; z <= HZ + 0.04; z += 1.04) stanchion(b, fx, z, RAIL_H);
  for (const y of WIRE_Y) b.cyl('paint', 0.007, [fx, y, -HZ + 0.03], [fx, y, HZ + 0.07], { seg: 4, tint: 0x8a8c8a });
  b.box('wood', fx - 0.045, TOP[0], -HZ, fx + 0.045, TOP[1], HZ + 0.08, { uv: 1, sz: 3 });
  // the front of the superstructure, white, down to the well deck
  b.box('plate', BOW, WELL.y, -HZ - 8, BOW + 0.12, 0, HZ, { uv: 2, sz: 5, sx: 1, tint: 0xd4d0c4 });
  // a row of square ports in it, dark
  for (let z = -HZ - 6; z < HZ - 0.5; z += 1.8) b.quad('glass', '+x', BOW + 0.125, -1.4, z, 0.5, 0.5, { tint: 0x101820 });
  wellDeck(b, rng);
}

function stanchion(b, x, z, h) {
  b.cyl('paint', 0.021, [x, 0, z], [x, h - 0.05, z], { seg: 5, open: true, tint: WHITE });
  b.box('paint', x - 0.04, 0, z - 0.04, x + 0.04, 0.03, z + 0.04, { tint: 0x9a9a94, skip: 'ny' });
  b.box('paint', x - 0.026, WIRE_Y[1] - 0.012, z - 0.026, x + 0.026, WIRE_Y[1] + 0.012, z + 0.026, { tint: WHITE });
}

function bitts(b, x, z) {
  b.box('paint', x - 0.55, 0, z - 0.2, x + 0.55, 0.05, z + 0.2, { tint: IRON });
  for (const dx of [-0.32, 0.32]) {
    b.cyl('paint', 0.13, [x + dx, 0.05, z], [x + dx, 0.5, z], { seg: 8, open: true, tint: 0x1e2024 });
    b.cyl('paint', 0.16, [x + dx, 0.47, z], [x + dx, 0.53, z], { seg: 8, tint: 0x1e2024 });
  }
}

/** The red ensign hanging off its staff, limp in the still cold air: a few bent strips. */
function ensign(b, x, z) {
  const [u0, v0, u1, v1] = atlasRect('ensign', 2);
  const W = 1.5;
  const H = 0.75;
  const top = 4.45;
  const nu = 8;
  const pos = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i <= nu; i++) {
    const t = i / nu;
    // it hangs in the still air: the fly sags below the hoist and the cloth falls in loose folds
    const reach = W * t * (1 - 0.3 * t);
    const drop = W * 0.5 * t * t;
    const fold = Math.sin(t * Math.PI * 2.5) * 0.07 * Math.min(1, t * 3);
    for (let j = 0; j <= 1; j++) {
      const y = top - j * H - drop;
      pos.push(x - 0.04 - reach * 0.28 + fold, y, z + reach * 0.96);
      uv.push(u0 + (u1 - u0) * t, v1 - (v1 - v0) * j);
    }
  }
  for (let i = 0; i < nu; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  b.geo('atlas', g);
}

/** Append a geometry with per-vertex colours of its own (multiplied over the tint). */
export function paintVertexColours(b, key, g, colours, o = {}) {
  const bucket = b._bucket(key);
  const base = bucket.col.length;
  b.geo(key, g, o);
  for (let i = 0; i < colours.length; i++) bucket.col[base + i] *= colours[i];
}

/** The forward well deck two decks down, with its bulwark, a hatch and the foremast: seen over the forward rail. */
function wellDeck(b) {
  const y = WELL.y;
  b.box('deck', BOW, y - 0.2, -HZ - 8, WELL.x1, y, HZ, { uv: [4, 2], sx: 6, sz: 3, tint: 0x8a8a8a });
  // the hull's bulwark along the starboard side
  b.box('hull', BOW, y, HZ - 0.12, WELL.x1, y + 1.1, HZ, { uv: 4, sx: 4 });
  b.box('wood', BOW, y + 1.1, HZ - 0.16, WELL.x1, y + 1.18, HZ + 0.02, { uv: 1, sx: 4 });
  // a hatch with its coaming and tarpaulin
  b.box('paint', BOW + 4, y, -5.5, BOW + 8.5, y + 0.75, -0.9, { uv: 2, tint: 0x3a3c3a });
  b.box('cloth', BOW + 3.95, y + 0.75, -5.55, BOW + 8.55, y + 0.82, -0.85, { tint: 0x2e3428 });
  // the foremast on the centreline and a derrick resting on its crutch
  b.cyl('paint', 0.32, [WELL.x1 - 2, y, -8.4], [WELL.x1 - 2.4, 24, -8.4], { seg: 12, tint: 0xb89a60, r1: 0.18 });
  b.cyl('paint', 0.14, [WELL.x1 - 2, y + 2, -8.4], [BOW + 5, y + 2.4, -4], { seg: 8, tint: 0xb89a60, r1: 0.1 });
}
