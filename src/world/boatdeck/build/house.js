// The inboard side of the deck: the deckhouse wall (white, riveted, a row of square windows, deck lamps), its roof
// edge and handrail, the frames of the start door and of the steel stair door (with the dark stairwell behind it),
// ventilator cowls, a skylight, the LIFEBELTS locker standing open and empty, the fire buckets, benches, the rocket
// socket and its spent box; the casing the funnel stands in (the funnel itself is Funnel.js).

import * as THREE from 'three';
import { AFT, BOW, WALL, WALL_H, START_DOOR, STAIR_DOOR, STAIRWELL_DEPTH, FUNNEL, PROPS, LAMPS, WINDOWS } from '../layout.js';
import { tubeGeo, ellipticShell, sagLine } from './geo.js';
import { atlasRect } from '../paint.js';

const WT = 0.16; // the wall's thickness as drawn
const WHITE = 0xe8e4d8;
const IRON = 0x24262a;
const RED = 0xa82a20;
const BRASS = 0xb08a48;

/** @returns {{ lamps: {x, y, z, live}[], steamTop: number[], funnelTop: number[], rocketMuzzle: number[] }} */
export function buildHouse(b, rng) {
  const out = { lamps: [], steamTop: null, funnelTop: null, rocketMuzzle: null };
  const openings = [
    [START_DOOR.x - START_DOOR.w / 2, START_DOOR.x + START_DOOR.w / 2, START_DOOR.h],
    [STAIR_DOOR.x - STAIR_DOOR.w / 2, STAIR_DOOR.x + STAIR_DOOR.w / 2, STAIR_DOOR.h],
  ].sort((p, q) => p[0] - q[0]); // aft to forward, whichever door is which
  // ---- the wall: solid between the doorways, a lintel over each
  let x = AFT - 0.2;
  for (const [o0, o1, oh] of openings) {
    b.box('plate', x, 0, WALL - WT, o0, WALL_H, WALL, { uv: 2, sx: Math.max(1, Math.round((o0 - x) / 1.5)), grad: [0.62, 1], skip: 'ny' });
    b.box('plate', o0, oh, WALL - WT, o1, WALL_H, WALL, { uv: 2, grad: [0.9, 1], skip: 'ny' });
    x = o1;
  }
  b.box('plate', x, 0, WALL - WT, BOW + 0.2, WALL_H, WALL, { uv: 2, sx: Math.round((BOW - x) / 1.5), grad: [0.62, 1], skip: 'ny' });
  // a varnished skirting at the deck and a moulding under the roof
  for (const [a, c] of [
    [AFT, openings[0][0]],
    [openings[0][1], openings[1][0]],
    [openings[1][1], BOW],
  ]) {
    b.box('wood', a, 0, WALL, c, 0.14, WALL + 0.025, { uv: 1, tint: 0x6a4a30 });
  }
  b.box('paint', AFT - 0.2, WALL_H - 0.1, WALL, BOW + 0.2, WALL_H, WALL + 0.04, { tint: WHITE, sx: 12 });

  // ---- windows: framed in varnished teak, some lit, most dark; none over a door, a vent or a lamp
  const busy = (wx) =>
    openings.some(([o0, o1]) => wx > o0 - 1.0 && wx < o1 + 1.4) || PROPS.vents.some((v) => Math.abs(v.x - wx) < 0.6) || Math.abs(wx - PROPS.skylight.x0) < 0.2;
  const cy = (WINDOWS.y0 + WINDOWS.y1) / 2;
  const wh = WINDOWS.y1 - WINDOWS.y0;
  for (let wx = AFT + 1.4; wx < BOW - 0.8; wx += WINDOWS.pitch) {
    if (busy(wx)) continue;
    const lit = rng.chance(0.42);
    b.box('wood', wx - WINDOWS.w / 2 - 0.06, WINDOWS.y0 - 0.06, WALL, wx + WINDOWS.w / 2 + 0.06, WINDOWS.y1 + 0.06, WALL + 0.04, { uv: 1, tint: 0x8a5a34, skip: 'nz' });
    b.quad(lit ? 'lit' : 'glass', '+z', wx, cy, WALL + 0.035, WINDOWS.w, wh, { rect: atlasRect('window', 3) });
    // the muntin and a sill
    b.box('wood', wx - 0.015, WINDOWS.y0, WALL + 0.035, wx + 0.015, WINDOWS.y1, WALL + 0.05, { tint: 0x6a4428 });
    b.box('wood', wx - WINDOWS.w / 2 - 0.09, WINDOWS.y0 - 0.1, WALL, wx + WINDOWS.w / 2 + 0.09, WINDOWS.y0 - 0.06, WALL + 0.08, { tint: 0x7a4c2c });
  }

  // ---- deck lamps: a cast bracket, a wire cage round the globe, a hood over it
  for (const lx of LAMPS.xs) {
    const live = LAMPS.live.includes(lx);
    const y = LAMPS.y;
    const z = WALL + 0.16;
    b.box('paint', lx - 0.06, y - 0.12, WALL, lx + 0.06, y + 0.14, WALL + 0.03, { tint: IRON });
    b.box('paint', lx - 0.02, y + 0.1, WALL, lx + 0.02, y + 0.13, z, { tint: IRON });
    b.lathe('paint', [[0.001, 0.07], [0.11, 0.0], [0.115, -0.015], [0.09, -0.01]], { at: [lx, y + 0.12, z], seg: 8, tint: 0x30322e });
    const globe = new THREE.SphereGeometry(0.075, 7, 4);
    const [u0, v0, u1, v1] = atlasRect(live ? 'lampLit' : 'lampDead', 6);
    const uv = globe.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
    b.geo(live ? 'lit' : 'glass', globe, { at: [lx, y, z] });
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.4;
      b.cyl('paint', 0.005, [lx + Math.cos(a) * 0.085, y + 0.11, z + Math.sin(a) * 0.085], [lx + Math.cos(a) * 0.04, y - 0.09, z + Math.sin(a) * 0.04], { seg: 3, open: true, tint: IRON });
    }
    if (live) b.lathe('paint', [[0.001, -0.11], [0.04, -0.1], [0.045, -0.08]], { at: [lx, y, z], seg: 8, tint: IRON });
    out.lamps.push({ x: lx, y, z, live });
  }

  // ---- the roof: its slab over the wall, a moulded edge, a handrail along it
  b.box('plate', AFT - 0.2, WALL_H, -19.4, BOW + 0.2, WALL_H + 0.16, WALL + 0.12, { uv: 2, sx: 16, sz: 4, tint: 0xcfcbbf });
  b.box('paint', AFT - 0.2, WALL_H + 0.1, WALL + 0.08, BOW + 0.2, WALL_H + 0.2, WALL + 0.16, { tint: 0xa89a7a, sx: 10 });
  const hz = WALL + 0.06;
  for (let hx = AFT; hx <= BOW; hx += 1.6) b.cyl('paint', 0.018, [hx, WALL_H + 0.16, hz], [hx, WALL_H + 1.0, hz], { seg: 5, open: true, tint: WHITE });
  b.cyl('paint', 0.006, [AFT, WALL_H + 0.6, hz], [BOW, WALL_H + 0.6, hz], { seg: 4, tint: 0x8a8c8a });
  b.box('wood', AFT, WALL_H + 0.97, hz - 0.035, BOW, WALL_H + 1.02, hz + 0.035, { uv: 1, sx: 16 });
  // a vent or two up there, dark shapes against the sky
  for (const vx of [-24, -12.5, 9.5]) cowl(b, vx, WALL_H + 0.16, -4.2, 0.28, 1.2, -1, false);

  // ---- the start door's frame (teak) and the stair door's (heavy steel, a coaming, the bolts' keepers)
  {
    const d = START_DOOR;
    const x0 = d.x - d.w / 2;
    const x1 = d.x + d.w / 2;
    b.box('wood', x0 - 0.08, 0, WALL - 0.02, x0, d.h + 0.08, WALL + 0.05, { uv: 1, tint: 0x7a4a28 });
    b.box('wood', x1, 0, WALL - 0.02, x1 + 0.08, d.h + 0.08, WALL + 0.05, { uv: 1, tint: 0x7a4a28 });
    b.box('wood', x0 - 0.08, d.h, WALL - 0.02, x1 + 0.08, d.h + 0.08, WALL + 0.05, { uv: 1, tint: 0x7a4a28 });
    b.box('wood', x0, 0, WALL - WT, x1, 0.1, WALL + 0.02, { uv: 1, tint: 0x5a3a20 });
    // the passage behind it: dark
    b.box('plate', x0, 0, WALL - WT - 2.2, x1, d.h, WALL - WT - 2.1, { tint: 0x3a3630 });
    b.box('plate', x0 - 0.02, d.h, WALL - WT - 2.2, x1 + 0.02, d.h + 0.02, WALL - WT, { tint: 0x2a2824 });
    b.box('deck', x0, -0.01, WALL - WT - 2.2, x1, 0.0, WALL - WT, { uv: [4, 2], tint: 0x3a3a3a });
    for (const sx of [x0, x1]) b.box('plate', sx - 0.02, 0, WALL - WT - 2.2, sx + 0.02, d.h, WALL - WT, { tint: 0x3a3630 });
  }
  {
    const d = STAIR_DOOR;
    const x0 = d.x - d.w / 2;
    const x1 = d.x + d.w / 2;
    const fz = WALL + 0.06;
    b.box('paint', x0 - 0.11, 0, WALL - 0.02, x0, d.h + 0.11, fz, { tint: 0xd8d4c6 });
    b.box('paint', x1, 0, WALL - 0.02, x1 + 0.11, d.h + 0.11, fz, { tint: 0xd8d4c6 });
    b.box('paint', x0 - 0.11, d.h, WALL - 0.02, x1 + 0.11, d.h + 0.11, fz, { tint: 0xd8d4c6 });
    // the raised coaming (sill) the door shuts against
    b.box('paint', x0, 0, WALL - WT, x1, 0.16, WALL + 0.02, { tint: 0x5a5c5e });
    // the bolts' keepers on the forward jamb, and the hinge knuckles on the aft one
    for (const y of [1.78, 0.32]) b.box('paint', x1 + 0.005, y - 0.06, WALL + 0.06, x1 + 0.1, y + 0.06, WALL + 0.12, { tint: 0x3a3c3e });
    for (const y of [0.35, 1.0, 1.7]) b.cyl('paint', 0.03, [x0 - 0.03, y - 0.09, WALL + 0.07], [x0 - 0.03, y + 0.09, WALL + 0.07], { seg: 8, tint: 0x3a3c3e });
    // the plate over it, and KEEP CLEAR stencilled beside it
    b.quad('atlas', '+z', d.x, d.h + 0.28, WALL + 0.012, 0.9, 0.22, { rect: atlasRect('stairs', 2) });
    b.quad('atlas', '+z', x1 + 0.45, 1.35, WALL + 0.012, 0.62, 0.16, { rect: atlasRect('keepClear', 2), spin: Math.PI / 2 });
    // the stairwell behind it: a landing and the first of the steps going down into the dark
    const back = WALL - WT - STAIRWELL_DEPTH;
    b.box('plate', x0 - 0.15, 0, back - 2.6, x0 - 0.05, d.h + 0.2, WALL - WT, { tint: 0x34322e });
    b.box('plate', x1 + 0.05, 0, back - 2.6, x1 + 0.15, d.h + 0.2, WALL - WT, { tint: 0x34322e });
    b.box('plate', x0 - 0.15, d.h, back - 2.6, x1 + 0.15, d.h + 0.2, WALL - WT, { tint: 0x24221e });
    b.box('paint', x0 - 0.05, -0.04, back, x1 + 0.05, 0, WALL - WT, { tint: 0x2a2c2e });
    for (let s = 0; s < 7; s++) {
      const y = -0.2 * (s + 1);
      b.box('paint', x0 - 0.05, y - 0.04, back - 0.25 * (s + 1), x1 + 0.05, y, back - 0.25 * s, { tint: 0x2a2c2e });
      b.box('paint', x0 - 0.05, y + 0.0, back - 0.25 * s - 0.03, x1 + 0.05, y + 0.2, back - 0.25 * s, { tint: 0x202224 });
    }
    // a handrail going down
    b.cyl('paint', 0.02, [x1 - 0.02, 0.9, back], [x1 - 0.02, -0.5, back - 1.75], { seg: 5, tint: BRASS });
  }

  // ---- ventilator cowls on the deck against the wall
  for (const v of PROPS.vents) cowl(b, v.x, 0, WALL + v.r + 0.08, v.r, v.h, rng.chance(0.5) ? 1 : -1);

  // ---- the skylight over the saloon: a teak coaming, a pitched glazed top lit from below, brass bars
  {
    const s = PROPS.skylight;
    const z0 = WALL;
    const z1 = WALL + s.depth;
    const zc = (z0 + z1) / 2;
    b.box('wood', s.x0, 0, z0, s.x1, 0.46, z1, { uv: 1, tint: 0x8a5a34, grad: [0.7, 1] });
    const ang = Math.atan2(s.h - 0.46, s.depth / 2);
    const slope = Math.hypot(s.h - 0.46, s.depth / 2);
    for (const side of [-1, 1]) {
      const g = new THREE.PlaneGeometry(s.x1 - s.x0 - 0.06, slope, 4, 1);
      const [u0, v0, u1, v1] = atlasRect('skylight', 2);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
      // a plane faces +Z; tip it back to the ridge
      b.geo('lit', g, { at: [(s.x0 + s.x1) / 2, 0.46 + (s.h - 0.46) / 2, zc + (side * s.depth) / 4], rot: [-side * (Math.PI / 2 - ang), side < 0 ? Math.PI : 0, 0] });
      for (let bx = s.x0 + 0.1; bx < s.x1 - 0.05; bx += 0.27) b.cyl('paint', 0.008, [bx, 0.47, zc + side * (s.depth / 2 - 0.02)], [bx, s.h + 0.005, zc], { seg: 4, tint: BRASS });
    }
    b.box('paint', s.x0, s.h - 0.01, zc - 0.03, s.x1, s.h + 0.03, zc + 0.03, { tint: BRASS });
  }

  // ---- the LIFEBELTS locker, its lid thrown back against the wall, empty
  {
    const L = PROPS.locker;
    const z0 = WALL;
    const z1 = WALL + L.depth;
    const t = 0.035;
    b.box('wood', L.x0, 0, z0, L.x1, 0.06, z1, { uv: 1, tint: 0x6a4428 });
    b.box('wood', L.x0, 0, z1 - t, L.x1, L.h, z1, { uv: 1, tint: 0x8a5a34, grad: [0.75, 1] });
    b.box('wood', L.x0, 0, z0, L.x1, L.h, z0 + t, { uv: 1, tint: 0x6a4428 });
    b.box('wood', L.x0, 0, z0, L.x0 + t, L.h, z1, { uv: 1, tint: 0x7a5030 });
    b.box('wood', L.x1 - t, 0, z0, L.x1, L.h, z1, { uv: 1, tint: 0x7a5030 });
    // inside: dark, empty
    b.box('wood', L.x0 + t, 0.06, z0 + t, L.x1 - t, 0.065, z1 - t, { tint: 0x2a1c10 });
    // the lid stands open, leant back against the wall above
    b.box('wood', L.x0 - 0.02, L.h, z0 + 0.02, L.x1 + 0.02, L.h + L.depth + 0.04, z0 + 0.075, { uv: 1, tint: 0x8a5a34 });
    b.quad('atlas', '+z', (L.x0 + L.x1) / 2, L.h * 0.55, z1 + 0.004, 1.1, 0.17, { rect: atlasRect('lifebelts', 2) });
    // brass hasp hanging open
    b.box('paint', (L.x0 + L.x1) / 2 - 0.03, L.h - 0.16, z1, (L.x0 + L.x1) / 2 + 0.03, L.h - 0.02, z1 + 0.012, { tint: BRASS });
  }

  // ---- the fire buckets on their rack (one hook empty, that bucket rolled away along the deck)
  {
    const F = PROPS.buckets;
    b.box('wood', F.x - 0.25, F.y, WALL, F.x + F.pitch * F.n + 0.05, F.y + 0.09, WALL + 0.05, { uv: 1, tint: 0x6a4428 });
    for (let i = 0; i < F.n; i++) {
      const bx = F.x + i * F.pitch;
      b.box('paint', bx - 0.01, F.y - 0.02, WALL + 0.05, bx + 0.01, F.y + 0.05, WALL + 0.12, { tint: IRON });
      if (i === 2) continue;
      bucket(b, bx, F.y - 0.42, WALL + 0.18, 0);
    }
    bucket(b, F.x + 2.1, 0.13, WALL + 1.1, 1);
  }

  // ---- benches against the wall
  for (const be of PROPS.benches) bench(b, be.x0, be.x1, WALL + 0.02, be.depth);

  // ---- the rocket socket at the rail, and the spent box of signals beside it
  {
    const r = PROPS.rocketSocket;
    b.box('paint', r.x - 0.16, 0, r.z - 0.16, r.x + 0.16, 0.03, r.z + 0.16, { tint: IRON });
    b.cyl('paint', 0.045, [r.x, 0.03, r.z], [r.x, 0.86, r.z], { seg: 8, tint: 0x30343a });
    const top = [r.x + 0.03, 1.32, r.z + 0.16];
    b.cyl('paint', 0.055, [r.x, 0.84, r.z], top, { seg: 10, tint: 0x30343a, r1: 0.05 });
    b.cyl('paint', 0.07, [r.x, 0.82, r.z], [r.x, 0.9, r.z], { seg: 10, tint: BRASS });
    out.rocketMuzzle = top;
    const box = PROPS.rocketBox;
    const bx0 = box.x - box.w / 2;
    const bx1 = box.x + box.w / 2;
    const bz0 = box.z - box.d / 2;
    const bz1 = box.z + box.d / 2;
    b.box('wood', bx0, 0, bz0, bx1, 0.03, bz1, { uv: 1, tint: 0x9a7a50 });
    b.box('wood', bx0, 0, bz0, bx1, box.h, bz0 + 0.02, { uv: 1, tint: 0x9a7a50 });
    b.box('wood', bx0, 0, bz1 - 0.02, bx1, box.h, bz1, { uv: 1, tint: 0x9a7a50 });
    b.box('wood', bx0, 0, bz0, bx0 + 0.02, box.h, bz1, { uv: 1, tint: 0x8a6a40 });
    b.box('wood', bx1 - 0.02, 0, bz0, bx1, box.h, bz1, { uv: 1, tint: 0x8a6a40 });
    b.quad('atlas', '-z', box.x, box.h * 0.55, bz0 - 0.003, box.w * 0.9, 0.08, { rect: atlasRect('signals', 2) });
    // its lid knocked off on the deck, and two spent cases in the straw
    b.geo('wood', new THREE.BoxGeometry(box.w, 0.02, box.d), { at: [box.x + 0.15, 0.012, bz0 - 0.32], rot: [0, 0.5, 0], tint: 0x9a7a50 });
    b.box('cloth', bx0 + 0.03, 0.03, bz0 + 0.03, bx1 - 0.03, 0.12, bz1 - 0.03, { tint: 0x8a7a40 });
    b.cyl('paint', 0.025, [bx0 + 0.1, 0.14, bz0 + 0.1], [bx1 - 0.06, 0.18, bz1 - 0.1], { seg: 6, tint: 0x5a2a1a });
    b.cyl('paint', 0.025, [box.x + 0.5, 0.025, box.z - 0.4], [box.x + 0.82, 0.025, box.z - 0.22], { seg: 6, tint: 0x3a1a12 });
  }

  // ---- the casing the funnel stands in on the roof, and the stays' eyeplates on the roof edge (the funnel itself, its
  // pipes and its stays are Funnel.js: they come down at the end)
  {
    const F = FUNNEL;
    b.box('plate', F.x - F.rx - 0.6, WALL_H + 0.16, F.z - F.rz - 0.6, F.x + F.rx + 0.6, WALL_H + 1.1, F.z + F.rz + 0.6, { uv: 2, tint: 0xbcb8ac });
    out.funnelTop = [F.x - F.rake * (F.y1 - F.y0), F.y1, F.z];
    out.steamTop = [F.x + F.rx + 0.32, F.y1 + 1.7, F.z + 0.7];
    for (const ex of [-12.5, 3.8, -17, 8.5]) b.box('paint', ex - 0.06, WALL_H + 0.16, WALL + 0.04, ex + 0.06, WALL_H + 0.22, WALL + 0.16, { tint: IRON });
  }
  void ellipticShell;
  void tubeGeo;
  void sagLine;
  return out;
}

/** A cowl ventilator: trunk, a bend, a bell mouth facing `dir` (+1 bow, -1 stern); red inside the mouth. */
export function cowl(b, x, y0, z, r, h, dir, inner = true) {
  b.cyl('paint', r * 1.25, [x, y0, z], [x, y0 + 0.06, z], { seg: 9, tint: 0x3a3c3e });
  b.cyl('paint', r, [x, y0, z], [x, y0 + h * 0.72, z], { seg: 9, tint: 0xe6e2d6, open: true, grad: [0.6, 1] });
  const pts = [];
  const R = r * 1.1;
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * (Math.PI / 2);
    pts.push([x + dir * (R - Math.cos(a) * R), y0 + h * 0.72 + Math.sin(a) * R, z]);
  }
  const last = pts[pts.length - 1];
  pts.push([last[0] + dir * r * 0.5, last[1], z]);
  const rad = (i, n) => r * (1 + 0.55 * Math.pow(i / (n - 1), 2.2));
  b.geo('paint', tubeGeo(pts, rad, 9), { tint: 0xe6e2d6 });
  if (inner) b.geo('paint', tubeGeo(pts, (i, n) => rad(i, n) * 0.96, 9), { tint: 0x8a1e16, flip: true });
  const mouth = new THREE.CircleGeometry(r * 1.2, 9);
  b.geo('paint', mouth, { at: [last[0] - dir * r * 0.4, last[1], z], rot: [0, (dir * Math.PI) / 2, 0], tint: 0x3a0a06 });
}

function bucket(b, x, y, z, fallen) {
  const prof = [
    [0.001, 0.0],
    [0.06, 0.005],
    [0.1, 0.04],
    [0.13, 0.12],
    [0.145, 0.36],
    [0.155, 0.37],
    [0.14, 0.37],
    [0.13, 0.13],
    [0.001, 0.06],
  ];
  if (!fallen) {
    b.lathe('paint', prof, { at: [x, y, z], seg: 7, tint: RED });
    b.quad('atlas', '+z', x, y + 0.24, z + 0.142, 0.17, 0.08, { rect: atlasRect('fire', 2) });
    b.geo('paint', tubeGeo(sagLine([x - 0.14, y + 0.37, z], [x + 0.14, y + 0.37, z], -0.12, 6), 0.006, 3), { tint: IRON });
  } else {
    b.lathe('paint', prof, { at: [x, y, z], rot: [0, 0, Math.PI / 2 + 0.1], seg: 7, tint: RED });
  }
}

function bench(b, x0, x1, z0, depth) {
  const z1 = z0 + depth;
  for (const x of [x0 + 0.08, x1 - 0.08]) {
    b.box('paint', x - 0.025, 0, z0 + 0.05, x + 0.025, 0.42, z0 + 0.09, { tint: IRON });
    b.box('paint', x - 0.025, 0, z1 - 0.09, x + 0.025, 0.42, z1 - 0.05, { tint: IRON });
    b.box('paint', x - 0.025, 0.38, z0 + 0.02, x + 0.025, 0.42, z1, { tint: IRON });
    b.box('paint', x - 0.025, 0.42, z0 + 0.02, x + 0.025, 0.85, z0 + 0.07, { tint: IRON });
  }
  for (let i = 0; i < 4; i++) {
    const zz = z0 + 0.1 + i * ((depth - 0.12) / 4);
    b.box('wood', x0, 0.42, zz, x1, 0.45, zz + (depth - 0.12) / 4 - 0.015, { uv: 1, tint: 0x8a5a34 });
  }
  for (let i = 0; i < 3; i++) b.box('wood', x0, 0.52 + i * 0.11, z0 + 0.035, x1, 0.6 + i * 0.11, z0 + 0.06, { uv: 1, tint: 0x8a5a34 });
}
