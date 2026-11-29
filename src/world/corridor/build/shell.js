// The static part of the chapter 2 corridor: floor (lino and runner), panelled walls with skirting and the port
// handrail, the white ceiling with its beams, pipes and cable tray, the cabin doors with their brass plates and the
// steward's chalk, the open doorways of C-47 and C-49 with a glimpse of the dark cabins behind, the BOAT DECK sign,
// the dead fittings of the main lighting, the emergency lamp fittings (their glowing globes are CorridorLights'),
// the burst steam riser, the frame and hose reel of the fire doors, the aft stairs with their shaft and landing and
// the tally by the stairs. Everything is appended to GeoBatches in corridor-local metres (see Corridor.js).
// The watertight door is in sealed.js; the leaf builder shared by the working doors is in leaf.js.

import * as THREE from 'three';
import { TINT, cage } from '../../cabin/build/room.js';
import { atlasRect } from '../../cabin/paint.js';
import { catlasRect } from '../paint.js';
import { RNG } from '../../../core/mathx.js';
import { HZ, H, WT, D, PORT, STBD, SEALED, STAIRS, RUN, DOORS, LAMPS, LANDING_LAMP, STEAM, FIRE, TALLY, SIGN, DEAD_WALL_LAMPS, C } from '../layout.js';

const A = (n) => atlasRect(n);
const CA = (n) => catlasRect(n);
const OPEN_DOORS = [C.heroCabin, C.knockCabin]; // these have real doorways (the rest are shut leaves set in the wall)

/** Spans [x0, x1] of the starboard wall that are solid (gaps where the two working doorways are). */
function starboardSpans(x0, x1) {
  const gaps = DOORS.filter((d) => OPEN_DOORS.includes(d.n)).map((d) => [d.x - D.width / 2, d.x + D.width / 2]).sort((a, b) => a[0] - b[0]);
  const spans = [];
  let s = x0;
  for (const [g0, g1] of gaps) {
    spans.push([s, g0]);
    s = g1;
  }
  spans.push([s, x1]);
  return spans;
}

function wallQuad(b, side, x0, x1, y0, y1, o = {}) {
  if (x1 - x0 < 0.002 || y1 - y0 < 0.002) return;
  const facing = side > 0 ? '-z' : '+z';
  const z = side * HZ;
  b.quad(o.key || 'corridorWall', facing, (x0 + x1) / 2, (y0 + y1) / 2, z, x1 - x0, y1 - y0, {
    uv: [0.9, H],
    seg: [Math.max(1, Math.ceil((x1 - x0) / 1.2)), Math.max(1, Math.ceil((y1 - y0) / 0.46))],
    ...o,
  });
}

// ------------------------------------------------------------------------------------------ doors

/** A shut cabin door set into a wall face (leaf, casing, hinges, knob on the bow side, number plate, chalk). */
function shutDoor(b, d) {
  const { x, side, n } = d;
  const zf = side * HZ;
  const k = -side; // into the corridor
  const facing = side > 0 ? '-z' : '+z';
  const w = D.width;
  b.quad('door', facing, x, D.height / 2, zf + k * 0.012, w, D.height, { rect: [0.5, 0, 1, 1], seg: [1, 3] });
  casing(b, x, side);
  const hx = x + 0.35;
  const zz = (m) => zf + k * m;
  b.box('metal', hx - 0.025, 0.9, Math.min(zz(0.012), zz(0.018)), hx + 0.025, 1.1, Math.max(zz(0.012), zz(0.018)), { tint: TINT.brass });
  b.geo('metal', new THREE.SphereGeometry(0.028, 8, 5), { at: [hx, 1.0, zz(0.065)], tint: TINT.brass });
  b.cyl('metal', 0.01, [hx, 1.0, zz(0.015)], [hx, 1.0, zz(0.045)], { tint: TINT.brass, seg: 5 });
  for (const y of [0.28, 1.02, 1.78]) b.cyl('metal', 0.011, [x - w / 2, y - 0.055, zz(0.016)], [x - w / 2, y + 0.055, zz(0.016)], { tint: TINT.brass, seg: 6 });
  b.quad('catlas', facing, x, 1.59, zz(0.0135), 0.25, 0.146, { rect: CA(`plate${n}`) });
  b.quad('catlas', facing, x + 0.02, 1.3, zz(0.0138), 0.5, 0.22, { rect: CA(`chalk${n}`) });
  // shut door collider marker lives in Corridor._buildCollision
}

/** Varnished casing round a doorway on the corridor face. */
function casing(b, x, side, depth = 0.032) {
  const w = D.width;
  const zf = side * HZ;
  const z0 = Math.min(zf, zf - side * depth);
  const z1 = Math.max(zf, zf - side * depth);
  b.box('varnish', x - w / 2 - 0.08, 0, z0, x - w / 2, D.height + 0.08, z1, { uv: 0.5, rot: true, skip: 'ny' });
  b.box('varnish', x + w / 2, 0, z0, x + w / 2 + 0.08, D.height + 0.08, z1, { uv: 0.5, rot: true, skip: 'ny' });
  b.box('varnish', x - w / 2 - 0.08, D.height, z0, x + w / 2 + 0.08, D.height + 0.08, z1, { uv: 0.5 });
}

/** A real doorway in the starboard wall: reveals through the wall, a threshold, and the dark cabin behind it. */
function doorway(b, d) {
  const { x } = d;
  const w = D.width;
  const z0 = STBD;
  const z1 = STBD + WT;
  casing(b, x, 1, 0.02);
  // reveals (jamb linings) through the wall
  b.box('varnish', x - w / 2 - 0.02, 0, z0, x - w / 2, D.height, z1, { uv: 0.5, rot: true, tint: TINT.woodDark, skip: 'ny' });
  b.box('varnish', x + w / 2, 0, z0, x + w / 2 + 0.02, D.height, z1, { uv: 0.5, rot: true, tint: TINT.woodDark, skip: 'ny' });
  b.box('varnish', x - w / 2, D.height - 0.02, z0, x + w / 2, D.height, z1, { uv: 0.5, tint: TINT.woodDark });
  b.box('varnish', x - w / 2, 0, z0, x + w / 2, 0.014, z1, { uv: 0.5, tint: TINT.woodDark, skip: 'ny' });
  // the cabin behind: a short dark room (its far reaches fade to black in the bake)
  const r0 = z1;
  const r1 = z1 + 1.9;
  const rx0 = x - 1.4;
  const rx1 = x + 1.4;
  const ch = 2.45;
  b.quad('carpet', '+y', x, 0.0, (r0 + r1) / 2, rx1 - rx0, r1 - r0, { uv: 0.5, seg: [4, 4] });
  b.quad('wallpaper', '-z', x, ch / 2, r1, rx1 - rx0, ch, { uv: 0.6, seg: [4, 3] });
  b.quad('wallpaper', '+x', rx0, ch / 2, (r0 + r1) / 2, r1 - r0, ch, { uv: 0.6, seg: [3, 3] });
  b.quad('wallpaper', '-x', rx1, ch / 2, (r0 + r1) / 2, r1 - r0, ch, { uv: 0.6, seg: [3, 3] });
  b.quad('ceiling', '-y', x, ch, (r0 + r1) / 2, rx1 - rx0, r1 - r0, { uv: 0.6, seg: [3, 3] });
  // inner face of the corridor wall, round the doorway
  b.quad('wallpaper', '+z', (rx0 + x - w / 2) / 2, ch / 2, r0, x - w / 2 - rx0, ch, { uv: 0.6, seg: [2, 3] });
  b.quad('wallpaper', '+z', (x + w / 2 + rx1) / 2, ch / 2, r0, rx1 - x - w / 2, ch, { uv: 0.6, seg: [2, 3] });
  b.quad('wallpaper', '+z', x, (D.height + ch) / 2, r0, w, ch - D.height, { uv: 0.6 });
  // a wardrobe's dark bulk and a bed end, so the glimpse reads as a cabin
  b.box('varnish', rx1 - 0.62, 0, r0 + 0.1, rx1 - 0.02, 2.0, r0 + 1.3, { uv: 0.5, tint: TINT.woodDark, skip: 'ny' });
  b.box('metal', rx0 + 0.05, 0, r1 - 0.95, rx0 + 0.09, 1.1, r1 - 0.05, { tint: TINT.brass, skip: 'ny' });
  b.box('cloth', rx0 + 0.09, 0.35, r1 - 0.95, rx0 + 1.1, 0.62, r1 - 0.05, { uv: 0.5, tint: TINT.linen });
}

/** The latch jamb of C-47 torn away when the hero burst through (chapter 1's stage 3, seen from the corridor). */
function burstJamb(b, x, rng) {
  const x1 = x + D.width / 2;
  const raw = A('rawWood');
  b.box('atlas', x1, 0.82, STBD - 0.03, x1 + 0.03, 1.34, STBD + 0.04, { uv: 'fit', rect: raw });
  const place = (px, py, pz, rx, ry, rz) => new THREE.Matrix4().compose(new THREE.Vector3(px, py, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
  // (No splinters standing out of the jamb: the owner saw them as "thorns attached to the doors", 28 Nov 2026.)
  // chips of casing on the lino
  for (let i = 0; i < 7; i++) {
    const chip = new THREE.BoxGeometry(rng.range(0.02, 0.06), 0.006, rng.range(0.008, 0.016));
    b.geo('atlas', chip, { matrix: place(x1 + rng.range(-0.1, 0.25), 0.004, STBD - rng.range(0.05, 0.4), 0, rng.range(0, Math.PI), 0), rect: raw });
  }
  b.quad('atlas', '-z', x1 + 0.04, 1.5, STBD - 0.0335, 0.07, 0.6, { rect: A('crackFrame') });
}

// ------------------------------------------------------------------------------------------ fittings

function wallLampDead(b, x) {
  const z = PORT;
  const y = 1.85;
  b.box('metal', x - 0.07, y - 0.1, z, x + 0.07, y + 0.1, z + 0.015, { tint: TINT.brass });
  b.cyl('metal', 0.012, [x, y + 0.08, z + 0.01], [x, y + 0.08, z + 0.13], { tint: TINT.brass, seg: 5 });
  b.geo('paint', new THREE.SphereGeometry(0.065, 10, 6), { at: [x, y, z + 0.13], tint: 0x3a3430 });
  cage(b, x, y, z + 0.13, 0.085, 0.15, TINT.brass);
}

/** The ceiling bulkhead fitting of an emergency lamp: cast base, wire guard (the globe is CorridorLights'). */
function emergencyFitting(b, L, wall = null) {
  if (wall) {
    // wall-mounted (the stair landing): back plate and arm
    b.box('metal', L.x - 0.14, L.y - 0.09, L.z - 0.08, L.x - 0.12, L.y + 0.09, L.z + 0.08, { tint: TINT.iron });
    cage(b, L.x, L.y, L.z, 0.075, 0.13, TINT.iron);
    return;
  }
  b.cyl('metal', 0.1, [L.x, H - 0.035, L.z], [L.x, H, L.z], { tint: TINT.iron, seg: 12 });
  b.cyl('metal', 0.05, [L.x, H - 0.05, L.z], [L.x, H - 0.035, L.z], { tint: TINT.iron, seg: 10 });
  cage(b, L.x, L.y - 0.005, L.z, 0.078, 0.13, TINT.iron);
  // a little red-painted tag plate: EMERGENCY
  b.box('paint', L.x - 0.06, H - 0.05, L.z + 0.1, L.x + 0.06, H, L.z + 0.104, { tint: 0x8a2018 });
}

function handrail(b, x0, x1, y = 0.92) {
  if (x1 - x0 < 0.2) return;
  const z = PORT + 0.075;
  b.cyl('varnish', 0.028, [x0, y, z], [x1, y, z], { seg: 8, segL: Math.ceil((x1 - x0) / 1.5), tint: 0xc09080, uv: [1, (x1 - x0) / 0.5] });
  for (let x = x0 + 0.25; x < x1 - 0.1; x += 1.3) {
    b.cyl('metal', 0.008, [x, y - 0.03, PORT], [x, y - 0.03, z], { tint: TINT.brass, seg: 4 });
    b.box('metal', x - 0.03, y - 0.06, PORT, x + 0.03, y, PORT + 0.008, { tint: TINT.brass });
  }
}

/** The burst steam riser on the port wall: lagged pipe split open at STEAM.y, scalded paint round the split. */
function steamRiser(b, rng) {
  const { x, y } = STEAM;
  const z = STEAM.z;
  const r = 0.034;
  const lag = 0.056;
  const lagTint = 0xd8d2c0;
  const pipeZ = PORT + 0.22; // the cream overhead pipe it tees off
  const pipeY = H - 0.13;
  b.cyl('paint', r, [x, pipeY, pipeZ], [x, pipeY, z], { tint: TINT.paintCream, seg: 8 });
  b.geo('paint', new THREE.SphereGeometry(r * 1.25, 8, 5), { at: [x, pipeY, z], tint: TINT.paintCream });
  b.cyl('paint', r, [x, pipeY, z], [x, 0.06, z], { tint: TINT.paintCream, seg: 8, segL: 6 });
  // lagging, split and torn round the burst
  b.cyl('cloth', lag, [x, 0.22, z], [x, y - 0.12, z], { tint: lagTint, seg: 10, segL: 4, uv: [1, 3] });
  b.cyl('cloth', lag, [x, y + 0.14, z], [x, pipeY - 0.1, z], { tint: lagTint, seg: 10, segL: 4, uv: [1, 3] });
  for (const [ya, yb, dir] of [[y - 0.12, y - 0.04, 1], [y + 0.14, y + 0.06, -1]]) { // prettier-ignore
    b.cyl('cloth', lag, [x, ya, z], [x, yb, z], { r1: lag * 1.35, tint: 0xb8ae98, seg: 7, open: true });
    for (let i = 0; i < 5; i++) {
      const a = rng.range(0, Math.PI * 2);
      const len = rng.range(0.05, 0.12);
      const g = new THREE.PlaneGeometry(0.03, len);
      g.translate(0, (dir * len) / 2, 0);
      b.geo('cloth', g, { at: [x + Math.cos(a) * lag, yb, z + Math.sin(a) * lag * 0.7], rot: [dir * rng.range(0.3, 0.8), a, 0], tint: 0xc8c0a8 });
    }
  }
  // the split itself: a black gash with curled lips
  b.box('catlas', x - 0.012, y - 0.05, z - r - 0.004, x + 0.012, y + 0.07, z - r + 0.004, { uv: 'fit', rect: CA('black') });
  b.box('paint', x - 0.028, y - 0.05, z - r - 0.012, x - 0.012, y + 0.07, z - r - 0.002, { tint: 0x8a7a5a });
  b.box('paint', x + 0.012, y - 0.05, z - r - 0.012, x + 0.028, y + 0.07, z - r - 0.002, { tint: 0x8a7a5a });
  // brackets and a stop valve that nobody can reach in time
  for (const by of [0.55, 1.75]) {
    b.box('metal', x - 0.05, by - 0.02, PORT, x + 0.05, by + 0.02, z - 0.03, { tint: TINT.iron });
  }
  b.geo('metal', new THREE.TorusGeometry(0.06, 0.009, 4, 14), { at: [x, 0.45, z + 0.09], rot: [0, 0, 0], tint: TINT.pipeRed });
  b.cyl('metal', 0.012, [x, 0.45, z], [x, 0.45, z + 0.09], { tint: TINT.iron, seg: 5 });
}

// ------------------------------------------------------------------------------------------ fire doors (static)

function fireDoorFrame(b) {
  const x = FIRE.x;
  const t = 0.06;
  for (const s of [-1, 1]) {
    const z0 = s * HZ;
    const z1 = s * (HZ - FIRE.post);
    b.box('steel', x - t, 0, Math.min(z0, z1), x + t, FIRE.leafH + 0.02, Math.max(z0, z1), { uv: 1, tint: 0x9aa49a, skip: 'ny' });
  }
  b.box('steel', x - t, FIRE.leafH + 0.02, -HZ, x + t, H, HZ, { uv: 1, tint: 0x9aa49a });
  b.quad('catlas', '+x', x + t + 0.002, (FIRE.leafH + 0.02 + H) / 2 - 0.005, 0, 0.78, 0.18, { rect: CA('transom') });
  b.quad('catlas', '-x', x - t - 0.002, (FIRE.leafH + 0.02 + H) / 2 - 0.005, 0, 0.78, 0.18, { rect: CA('transom') });
  // a threshold strip and the floor catches
  b.box('metal', x - t, 0, -HZ, x + t, 0.006, HZ, { tint: TINT.iron, skip: 'ny' });
  // pipe collars through the head
  for (const [z, y, r] of [[PORT + 0.22, H - 0.13, 0.05], [PORT + 0.38, H - 0.1, 0.034]]) { // prettier-ignore
    b.cyl('metal', r + 0.02, [x - t - 0.02, y, z], [x + t + 0.02, y, z], { tint: TINT.iron, seg: 10 });
  }
  // hose reel on the port wall, bow side
  const rx = FIRE.reelX;
  const ry = 1.35;
  const rz = PORT + 0.1;
  b.box('metal', rx - 0.04, ry - 0.3, PORT, rx + 0.04, ry + 0.3, PORT + 0.02, { tint: TINT.iron });
  b.cyl('metal', 0.02, [rx, ry, PORT], [rx, ry, rz + 0.08], { tint: TINT.iron, seg: 6 });
  b.geo('catlas', new THREE.CylinderGeometry(0.23, 0.23, 0.012, 18), { at: [rx, ry, rz - 0.07], rot: [Math.PI / 2, 0, 0], rect: CA('reel') });
  b.geo('catlas', new THREE.CylinderGeometry(0.23, 0.23, 0.012, 18), { at: [rx, ry, rz + 0.07], rot: [Math.PI / 2, 0, 0], rect: CA('reel') });
  for (let i = 0; i < 4; i++) {
    b.geo('catlas', new THREE.TorusGeometry(0.1 + i * 0.03, 0.022, 5, 18), { at: [rx, ry, rz + (i % 2 ? 0.03 : -0.03)], rect: CA('hoseCanvas') });
  }
  b.quad('catlas', '+z', rx, ry + 0.42, PORT + 0.003, 0.4, 0.1, { rect: CA('transom') });
}

// ------------------------------------------------------------------------------------------ stairs

function buildStairs(b, c) {
  const S = STAIRS;
  const sideZ = HZ;
  // steps: stacked slabs from each nosing back to the landing
  for (let i = 0; i < S.steps; i++) {
    const xf = S.footX - i * S.tread;
    const y0 = i * S.riser;
    const y1 = (i + 1) * S.riser;
    b.box('paint', S.landingX, y0, -sideZ, xf, y1, sideZ, { uv: 0.5, tint: 0x5e5248, skip: 'ny nx', grad: [0.8, 1] });
    b.quad('catlas', '+y', xf - S.tread / 2 - 0.01, y1 + 0.002, 0, S.tread - 0.05, sideZ * 2 - 0.12, { rect: CA('rubber') });
    b.box('metal', xf - 0.035, y1 - 0.012, -sideZ, xf + 0.004, y1 + 0.004, sideZ, { tint: TINT.brass });
  }
  // the landing
  b.quad('lino', '+y', (S.landingX + S.topX) / 2, S.rise + 0.002, 0, S.topX - S.landingX, sideZ * 2, { uv: 0.6, seg: [3, 2] });
  // shaft walls above the corridor height, the header over the corridor and the landing's back wall
  for (const s of [-1, 1]) wallQuad(b, s, S.landingX, RUN.x0, H, S.topY, { key: 'corridorWall' });
  b.quad('corridorWall', '-x', RUN.x0, (H + S.topY) / 2, 0, sideZ * 2, S.topY - H, { uv: [0.9, H], seg: [2, 3] });
  b.quad('corridorWall', '+x', S.landingX, (S.rise + S.topY) / 2, 0, sideZ * 2, S.topY - S.rise, { uv: [0.9, H], seg: [2, 3] });
  c.quad('ceiling', '-y', (S.landingX + RUN.x0) / 2, S.topY, 0, RUN.x0 - S.landingX, sideZ * 2, { uv: 0.6, seg: [4, 2] });
  // the slab edge where the corridor ceiling stops
  c.box('paint', RUN.x0 - 0.02, H - 0.14, -HZ, RUN.x0 + 0.06, H, HZ, { uv: 0.5, tint: TINT.paintWhite, skip: 'py' });
  // the way out on to B deck: a doorway in the landing's port wall (where the steward goes out of sight)
  const dx0 = S.landingX + 0.25;
  const dx1 = S.topX - 0.2;
  b.quad('paint', '+z', (dx0 + dx1) / 2, S.rise + 1.0, PORT + 0.004, dx1 - dx0, 2.0, { tint: 0x0c0a09 });
  b.box('varnish', dx0 - 0.07, S.rise, PORT, dx0, S.rise + 2.07, PORT + 0.03, { uv: 0.5, rot: true });
  b.box('varnish', dx1, S.rise, PORT, dx1 + 0.07, S.rise + 2.07, PORT + 0.03, { uv: 0.5, rot: true });
  b.box('varnish', dx0 - 0.07, S.rise + 2.0, PORT, dx1 + 0.07, S.rise + 2.07, PORT + 0.03, { uv: 0.5 });
  // handrails on both walls up the flight and along the landing, newel posts at the foot
  const rail = (s) => {
    const z = s * (HZ - 0.07);
    const p0 = [S.footX + 0.02, S.railH + 0.12, z];
    const p1 = [S.topX, S.rise + S.railH, z];
    const p2 = [S.landingX + 0.05, S.rise + S.railH, z];
    b.cyl('varnish', 0.027, p0, p1, { seg: 8, segL: 3, tint: 0xc09080, uv: [1, 6] });
    b.cyl('varnish', 0.027, p1, p2, { seg: 8, tint: 0xc09080, uv: [1, 3] });
    for (let i = 1; i < 4; i++) {
      const t = i / 4;
      const px = p0[0] + (p1[0] - p0[0]) * t;
      const py = p0[1] + (p1[1] - p0[1]) * t;
      b.cyl('metal', 0.008, [px, py - 0.03, s * HZ], [px, py - 0.03, z], { tint: TINT.brass, seg: 4 });
    }
    // newel post
    const nx = S.footX + 0.02;
    b.box('varnish', nx - 0.04, 0, z - 0.04, nx + 0.04, 1.0, z + 0.04, { uv: 0.5, rot: true, skip: 'ny' });
    b.box('varnish', nx - 0.05, 0.97, z - 0.05, nx + 0.05, 1.01, z + 0.05, { uv: 0.5 });
    b.geo('varnish', new THREE.SphereGeometry(0.045, 10, 6), { at: [nx, 1.05, z] });
  };
  rail(-1);
  rail(1);
}

// ------------------------------------------------------------------------------------------ the shell

/**
 * Builds the static corridor into batch `b`; the ceiling and everything hung from it go into `c`.
 * @returns {{ lamps: Array<{x,y,z}> }}
 */
export function buildShell(b, c) {
  const rng = new RNG(2049);
  const x0 = RUN.x0;
  const x1 = RUN.x1;
  const len = x1 - x0;
  const cx = (x0 + x1) / 2;
  const width = HZ * 2;

  // floor: lino, a runner down the middle (it stops short of both ends)
  b.quad('lino', '+y', (STAIRS.landingX + x1) / 2, 0, 0, x1 - STAIRS.landingX, width, { uv: 0.6, seg: [44, 6] });
  const rw = 0.72;
  const vMin = -(rw / 2) / rw;
  b.quad('runner', '+y', (STAIRS.footX + 0.3 + x1 - 0.3) / 2, 0.003, 0, x1 - 0.3 - STAIRS.footX - 0.3, rw, { uv: [0.5, rw], off: [0, -(vMin - Math.floor(vMin))], seg: [40, 1] });

  // walls (the starboard one opens at the two working doorways)
  wallQuad(b, -1, STAIRS.landingX, x1, 0, H);
  for (const [a, z] of starboardSpans(STAIRS.landingX, x1)) wallQuad(b, 1, a, z, 0, H);
  for (const d of DOORS.filter((dd) => OPEN_DOORS.includes(dd.n))) wallQuad(b, 1, d.x - D.width / 2, d.x + D.width / 2, D.height, H, { seg: [1, 1] });

  // skirting, both sides, broken at the doorways and stopping at the stairs
  const skirt = (a0, a1, side) => {
    if (a1 - a0 < 0.05) return;
    const z0 = side * HZ;
    const z1 = side * (HZ - 0.022);
    b.box('varnish', a0, 0, Math.min(z0, z1), a1, 0.12, Math.max(z0, z1), { uv: 0.5, tint: TINT.skirting, skip: 'ny', grad: [0.7, 1], sx: Math.ceil((a1 - a0) / 2) });
  };
  const skirtFrom = STAIRS.footX;
  skirt(skirtFrom, FIRE.x - 0.06, -1);
  skirt(FIRE.x + 0.06, x1, -1);
  {
    const gaps = DOORS.filter((d) => d.side > 0).map((d) => [d.x - D.width / 2 - 0.08, d.x + D.width / 2 + 0.08]);
    gaps.push([FIRE.x - 0.06, FIRE.x + 0.06]);
    gaps.sort((a, z) => a[0] - z[0]);
    let s = skirtFrom;
    for (const [g0, g1] of gaps) {
      skirt(s, g0, 1);
      s = g1;
    }
    skirt(s, x1, 1);
  }

  // ceiling, beams, pipes and the cable tray
  c.quad('ceiling', '-y', cx, H, 0, len, width, { uv: 0.6, seg: [36, 3] });
  for (let x = x0 + 0.5; x < x1 - 0.2; x += 1.8) {
    if (Math.abs(x - FIRE.x) < 0.3) continue;
    if (LAMPS.some((L) => Math.abs(L.x - x) < 0.18)) continue;
    c.box('paint', x - 0.06, H - 0.08, -HZ, x + 0.06, H, HZ, { uv: 0.5, tint: TINT.paintWhite, skip: 'py' });
  }
  const pipes = [
    { z: PORT + 0.22, y: H - 0.13, r: 0.05, tint: TINT.paintCream },
    { z: PORT + 0.38, y: H - 0.1, r: 0.034, tint: TINT.pipeRed },
  ];
  for (const p of pipes) {
    c.cyl('paint', p.r, [x0, p.y, p.z], [x1, p.y, p.z], { tint: p.tint, seg: 8, segL: 24, uv: [1, len / 0.5] });
    for (let x = x0 + 1.1; x < x1; x += 2.4) c.cyl('paint', p.r + 0.014, [x - 0.03, p.y, p.z], [x + 0.03, p.y, p.z], { tint: p.tint, seg: 8 });
  }
  const trayZ = STBD - 0.22;
  const trayY = H - 0.12;
  c.box('paint', x0, trayY - 0.012, trayZ - 0.1, x1, trayY, trayZ + 0.1, { uv: 0.5, tint: 0x8a8a84, sx: 20 });
  for (let i = 0; i < 3; i++) {
    c.cyl('paint', 0.014, [x0, trayY + 0.014, trayZ - 0.05 + i * 0.05], [x1, trayY + 0.014, trayZ - 0.05 + i * 0.05], { tint: 0x1e1c1a, seg: 5, segL: 20 });
  }
  for (let x = x0 + 0.5; x < x1; x += 1.5) {
    c.box('metal', x - 0.01, trayY - 0.02, trayZ - 0.11, x + 0.01, H, trayZ - 0.09, { tint: TINT.iron });
    c.box('metal', x - 0.01, trayY - 0.02, trayZ + 0.09, x + 0.01, H, trayZ + 0.11, { tint: TINT.iron });
    for (const p of pipes) {
      c.box('metal', x - 0.008, p.y - p.r - 0.012, p.z - p.r - 0.01, x + 0.008, p.y - p.r, p.z + p.r + 0.01, { tint: TINT.iron });
      c.box('metal', x - 0.008, p.y - p.r, p.z - p.r - 0.01, x + 0.008, H, p.z - p.r, { tint: TINT.iron });
    }
  }

  // cabin doors: shut leaves in the wall, and the two real doorways
  for (const d of DOORS) {
    if (OPEN_DOORS.includes(d.n)) doorway(b, d);
    else shutDoor(b, d);
  }
  burstJamb(b, DOORS.find((d) => d.n === C.heroCabin).x, rng);

  // port handrail, broken at the port doors, the steam riser, the fire doors and the hose reel
  {
    const gaps = DOORS.filter((d) => d.side < 0).map((d) => [d.x - D.width / 2 - 0.14, d.x + D.width / 2 + 0.14]);
    gaps.push([STEAM.x - 0.16, STEAM.x + 0.16], [FIRE.x - 0.12, FIRE.reelX + 0.3]);
    gaps.sort((a, z) => a[0] - z[0]);
    let s = STAIRS.footX + 0.3;
    for (const [g0, g1] of gaps) {
      handrail(b, s, g0);
      s = Math.max(s, g1);
    }
    handrail(b, s, x1 - 0.1);
  }

  // BOAT DECK sign opposite C-47, arrow toward the bow; the framed deck plan; a fire bucket
  const sz = SIGN.side * HZ;
  const sk = -SIGN.side;
  const sFacing = SIGN.side > 0 ? '-z' : '+z';
  b.box('varnish', SIGN.x - 0.46, SIGN.y - 0.145, Math.min(sz, sz + sk * 0.014), SIGN.x + 0.46, SIGN.y + 0.145, Math.max(sz, sz + sk * 0.014), { uv: 0.5, tint: TINT.woodDark });
  b.quad('atlas', sFacing, SIGN.x, SIGN.y, sz + sk * 0.0155, 0.84, 0.236, { rect: A('sign') });
  const px = 4.85;
  b.box('varnish', px - 0.27, 1.22, PORT, px + 0.27, 1.6, PORT + 0.02, { uv: 0.5, tint: TINT.gilt });
  b.quad('atlas', '+z', px, 1.41, PORT + 0.0215, 0.48, 0.33, { rect: A('deckPlan') });
  const bx = 8.3;
  b.geo('paint', new THREE.CylinderGeometry(0.13, 0.1, 0.24, 12), { at: [bx, 1.0, STBD - 0.15], tint: 0xb02a1e });
  b.quad('atlas', '-z', bx, 1.0, STBD - 0.282, 0.16, 0.1, { rect: A('bucket') });
  b.box('metal', bx - 0.02, 1.08, STBD - 0.04, bx + 0.02, 1.2, STBD, { tint: TINT.iron });

  // the dead main lighting and the emergency lamp fittings
  for (const x of DEAD_WALL_LAMPS) wallLampDead(b, x);
  for (const L of LAMPS) emergencyFitting(c, L);
  emergencyFitting(b, LANDING_LAMP, true);

  steamRiser(b, rng);
  fireDoorFrame(b);
  buildStairs(b, c);

  // the tally and the steward's last word, on the starboard wall by the stairs; a sign for the stairs opposite
  const tz = TALLY.side * HZ;
  b.quad('catlas', TALLY.side > 0 ? '-z' : '+z', TALLY.x, TALLY.y, tz - TALLY.side * 0.003, TALLY.w, TALLY.h, { rect: CA('tally') });
  b.box('varnish', -16.1 - 0.44, 1.62, PORT, -16.1 + 0.44, 1.83, PORT + 0.014, { uv: 0.5, tint: TINT.woodDark });
  b.quad('catlas', '+z', -16.1, 1.725, PORT + 0.0155, 0.8, 0.17, { rect: CA('stairSign') });

  return { lamps: LAMPS };
}

/** Baked occlusion: floor seams and wall corners darker; the cabins behind the open doorways fade to black. */
export function bakeShell(b) {
  const smooth = (e0, e1, v) => {
    const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  b.shade((x, y, z) => {
    const az = Math.abs(z);
    let k = 1;
    if (az <= HZ + 0.001) {
      const toWall = HZ - az;
      k *= 0.7 + 0.3 * smooth(0, 0.3, Math.max(toWall, Math.min(y, H - y) * 1.4));
    } else {
      // inside a cabin: darker the deeper in
      k *= 0.5 * (1 - smooth(HZ + WT, HZ + WT + 1.9, az)) + 0.1;
    }
    // the shaft above the corridor ceiling is darker than the corridor
    if (y > H + 0.05) k *= 0.75;
    return k;
  });
}
