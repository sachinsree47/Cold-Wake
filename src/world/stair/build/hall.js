// The room round the grand staircase: two decks high, panelled in dark mahogany with gilt detail up to a gilt band
// at 6 m, a cream and gilt frieze above, a coffered ceiling at CEIL with a leaded-glass dome over the half landing.
// The lobby's double doors in the aft wall under a B DECK board stand burst open, thrown back into the hall, and
// through them the lift lobby lies flooded and dark under one dim red lamp (an unlit material: nothing in the hall
// lights it). The bow wall over the top landing has the doorway to A deck (its leaves are ExitDoors.js) under an A DECK
// board. Over the top landing an arch in each side wall: the port one opens on a dim flooded passage, the starboard
// one on the open promenade deck, its rail, and the night beyond (Vista.js). The dome has two panes broken out (layout
// DOME_HOLES), their glass on the half landing below. The ceiling rose the swinger hangs from is cracked, a wedge of it
// gone and the plaster round it split. Dressing: a tall cracked mirror and the carved clock stopped at 11:52 on the half
// landing, paintings (one knocked askew), potted palms in heavy jardinieres (they stay put in the water).
//
//   buildHall(b)           static geometry into the GeoBatch b (keys: the set's materials, plus 'lobby')
//   PILASTERS              x of the pilasters on each side wall
//   ROSE_TOP               the ceiling rose the swinger hangs from (plaster dust falls from here)
//   LOBBY                  the lobby beyond the doors: { x0 (far wall), x1 (= X0), halfZ, h, lamp: { x, y, z } }
//   PROMENADE              the deck outside the starboard arch: { x0, x1, z0, z1 (rail), y, h }

import * as THREE from 'three';
import { RNG } from '../../../core/mathx.js';
import { HZ, X0, X1, CEIL, STAIR, DOME, CHAND, EXIT, LOBBY_DOORS, ARCHES, DOME_SEG, DOME_ROWS, DOME_HOLES, DOME_HOLE, domePoint, stairHeightAt } from '../layout.js';
import { GeoBatch } from '../../cabin/build/GeoBatch.js';
import { ceilingRing } from './geo.js';
import { satlasRect } from '../paint.js';

const ARCH_DEPTH = 1.4;
const ARCH_WALL = 0.4; // the starboard arch goes straight through the wall onto the promenade
export const LOBBY = { x0: X0 - 6, x1: X0, halfZ: 3.0, h: 3.1, lamp: { x: X0 - 5.8, y: 1.75, z: 0.15 }, lift: -1.25 };
export const PROMENADE = { x0: 8.4, x1: 13.0, z0: HZ + ARCH_WALL, z1: HZ + 2.05, y: STAIR.topY, h: 2.55 };

export const PILASTERS = [-2.9, -1.0, 1.9, 3.35, 5.85, 7.9, 9.55, 11.8];
export const ROSE_TOP = { x: CHAND.top.x, y: CEIL, z: CHAND.top.z };

const BAND_Y = 6.0;
const BRASS = 0xd8b060;
const GILT = 0xc89a4c;
const DARK = 0x4a2010;
const R = (n, i) => satlasRect(n, i);
const floorAt = (x, half = 0.2) => Math.max(stairHeightAt(x - half), stairHeightAt(x + half - 1e-6));

export function buildHall(b) {
  const L = X1 - X0;
  const cx = (X0 + X1) / 2;

  // ---- side walls: panelling to the band, plaster frieze above
  for (const s of [-1, 1]) {
    const face = s < 0 ? '+z' : '-z';
    const z = s * HZ;
    // panelling, cut round the arch onto A deck over the top landing
    const a0 = ARCHES.x0;
    const a1 = ARCHES.x1;
    const ay0 = STAIR.topY;
    const ay1 = STAIR.topY + ARCHES.h;
    b.quad('panel', face, (X0 + a0) / 2, BAND_Y / 2, z, a0 - X0, BAND_Y, { uv: [1, 2], seg: [14, 3] });
    b.quad('panel', face, (a1 + X1) / 2, BAND_Y / 2, z, X1 - a1, BAND_Y, { uv: [1, 2], seg: [1, 3] });
    b.quad('panel', face, (a0 + a1) / 2, (ay1 + BAND_Y) / 2, z, a1 - a0, BAND_Y - ay1, { uv: [1, 2] });
    b.quad('panel', face, (a0 + a1) / 2, ay0 / 2, z, a1 - a0, ay0, { uv: [1, 2] });
    // the arch: its architrave and the flooded passage behind it (dark; the sea comes in from here)
    const zo = z - s * 0.06;
    for (const ex of [a0 - 0.14, a1]) b.box('wood', ex, ay0, Math.min(z, zo), ex + 0.14, ay1 + 0.16, Math.max(z, zo), { tint: 0x4a2010, uv: 0.4, skip: 'ny' });
    b.box('wood', a0 - 0.18, ay1, Math.min(z, zo - s * 0.02), a1 + 0.18, ay1 + 0.18, Math.max(z, zo - s * 0.02), { tint: 0x4a2010, uv: 0.4 });
    b.box('brass', a0 - 0.18, ay1 + 0.07, Math.min(z, zo - s * 0.035), a1 + 0.18, ay1 + 0.1, Math.max(z, zo - s * 0.035), { tint: GILT });
    const depth = s > 0 ? ARCH_WALL : ARCH_DEPTH;
    const zb = z + s * depth;
    const dim = s > 0 ? 0x4a4440 : 0x3a3028;
    if (s < 0) b.quad('panel', '+z', (a0 + a1) / 2, (ay0 + ay1) / 2, zb, a1 - a0, ARCHES.h, { uv: [1, 2], tint: dim });
    b.quad('panel', '+x', a0, (ay0 + ay1) / 2, z + (s * depth) / 2, depth, ARCHES.h, { uv: [1, 2], tint: dim });
    b.quad('panel', '-x', a1, (ay0 + ay1) / 2, z + (s * depth) / 2, depth, ARCHES.h, { uv: [1, 2], tint: dim });
    b.quad('ceiling', '-y', (a0 + a1) / 2, ay1, z + (s * depth) / 2, a1 - a0, depth, { uv: 1.2, tint: 0x6a6050 });
    b.quad('floor', '+y', (a0 + a1) / 2, ay0, z + (s * depth) / 2, a1 - a0, depth, { uv: 2.4, tint: 0x6a6050 });
    if (s > 0) buildPromenade(b);
    b.quad('ceiling', face, cx, (BAND_Y + CEIL) / 2, z, L, CEIL - BAND_Y, { uv: [1.2, CEIL - BAND_Y], off: [0, -BAND_Y / (CEIL - BAND_Y)], seg: [16, 1] });
    // the gilt band and the cornice
    b.box('brass', X0, BAND_Y - 0.05, z - s * 0.06, X1, BAND_Y + 0.05, z, { tint: GILT, skip: s < 0 ? 'nz' : 'pz' });
    b.box('wood', X0, CEIL - 0.3, z - s * 0.2, X1, CEIL, z, { tint: DARK, uv: 0.5, skip: s < 0 ? 'nz py' : 'pz py', grad: [0.6, 1] });
    b.box('brass', X0, CEIL - 0.34, z - s * 0.23, X1, CEIL - 0.3, z, { tint: GILT, skip: s < 0 ? 'nz' : 'pz' });
    // pilasters with gilt capitals and bases
    for (const px of PILASTERS) {
      const base = floorAt(px);
      const zi = z - s * 0.08;
      b.box('wood', px - 0.17, base, Math.min(z, zi), px + 0.17, BAND_Y - 0.05, Math.max(z, zi), { tint: 0x5a2814, uv: [0.5, 2], skip: 'ny', grad: [0.75, 1] });
      b.quad('panel', s < 0 ? '+z' : '-z', px, (base + 0.4 + BAND_Y - 0.5) / 2, zi - s * 0.001, 0.2, BAND_Y - 0.9 - base, { uv: [0.6, 2], off: [0.2, 0.4], tint: 0xb08060 });
      b.box('brass', px - 0.2, BAND_Y - 0.35, Math.min(z, zi - s * 0.03), px + 0.2, BAND_Y - 0.05, Math.max(z, zi - s * 0.03), { tint: GILT });
      b.box('brass', px - 0.2, base, Math.min(z, zi - s * 0.02), px + 0.2, base + 0.12, Math.max(z, zi - s * 0.02), { tint: 0x9a7438, skip: 'ny' });
    }
  }

  // ---- end walls
  const endWall = (x, face, y0, holes = []) => {
    // panelling from y0 to the band, frieze above; holes: [z0, z1, y0, y1] cut out (rectangles of quads around them)
    const W = HZ * 2;
    if (!holes.length) b.quad('panel', face, x, (y0 + BAND_Y) / 2, 0, W, BAND_Y - y0, { uv: [1, 2], off: [0, 0], seg: [5, 3] });
    else {
      const [z0, z1, hy0, hy1] = holes[0];
      const part = (za, zb, ya, yb) => {
        if (zb - za < 1e-3 || yb - ya < 1e-3) return;
        b.quad('panel', face, x, (ya + yb) / 2, (za + zb) / 2, zb - za, yb - ya, { uv: [1, 2] });
      };
      part(-HZ, z0, y0, BAND_Y);
      part(z1, HZ, y0, BAND_Y);
      part(z0, z1, hy1, BAND_Y);
      part(z0, z1, y0, hy0);
    }
    b.quad('ceiling', face, x, (BAND_Y + CEIL) / 2, 0, W, CEIL - BAND_Y, { uv: [1.2, CEIL - BAND_Y], off: [0, -BAND_Y / (CEIL - BAND_Y)] });
    const d = face === '+x' ? 1 : -1;
    b.box('brass', x, BAND_Y - 0.05, -HZ, x + d * 0.06, BAND_Y + 0.05, HZ, { tint: GILT });
    b.box('wood', x, CEIL - 0.3, -HZ, x + d * 0.2, CEIL, HZ, { tint: DARK, uv: 0.5, grad: [0.6, 1], skip: 'py' });
    b.box('brass', x, CEIL - 0.34, -HZ, x + d * 0.23, CEIL - 0.3, HZ, { tint: GILT });
    // skirting, stopped either side of the opening
    const spans = holes.length ? [[-HZ, holes[0][0] - 0.14], [holes[0][1] + 0.14, HZ]] : [[-HZ, HZ]];
    for (const [za, zb] of spans) b.box('wood', x, y0, za, x + d * 0.03, y0 + 0.3, zb, { tint: 0x3a1a0c, uv: 0.5, skip: 'ny' });
  };
  const ld = LOBBY_DOORS;
  endWall(X0, '+x', 0, [[ld.z - ld.w / 2, ld.z + ld.w / 2, 0, ld.h]]);
  endWall(X1, '-x', STAIR.topY, [[EXIT.z - EXIT.w / 2, EXIT.z + EXIT.w / 2, STAIR.topY, STAIR.topY + EXIT.h]]);

  // ---- the lobby doors, burst open into the hall, with their architrave and the B DECK board; the lobby beyond
  buildLobbyDoors(b);
  architrave(b, X0, '+x', ld.z, ld.w, 0, ld.h);
  b.quad('atlas', '+x', X0 + 0.04, ld.h + 0.66, ld.z, 1.4, 0.7, { rect: R('boardB', 2) }); // (clear of the architrave's head)
  buildLobby(b);

  // ---- the A deck doorway: architrave, the board over it, the reveal of the wall
  architrave(b, X1, '-x', EXIT.z, EXIT.w, STAIR.topY, EXIT.h);
  b.quad('atlas', '-x', X1 - 0.04, STAIR.topY + EXIT.h + 0.48, EXIT.z, 1.45, 0.72, { rect: R('boardA', 2) });

  // ---- ceiling with the dome opening, the dome and its gilt rings, the rose for the top chandelier
  const dr = DOME.r;
  const dx = DOME.x;
  const ceil = (x0, x1, z0, z1) => b.quad('ceiling', '-y', (x0 + x1) / 2, CEIL, (z0 + z1) / 2, x1 - x0, z1 - z0, { uv: 1.2, seg: [Math.ceil((x1 - x0) / 2), 2] });
  ceil(X0, dx - dr, -HZ, HZ);
  ceil(dx + dr, X1, -HZ, HZ);
  ceil(dx - dr, dx + dr, -HZ, -dr);
  ceil(dx - dr, dx + dr, dr, HZ);
  b.geo('ceiling', ceilingRing(dx, dr, dr, CEIL, 40), {});
  const prof = [];
  for (let i = 0; i <= DOME_ROWS; i++) {
    const a = (i / DOME_ROWS) * (Math.PI / 2) * 0.93;
    prof.push([Math.cos(a) * dr, CEIL + Math.sin(a) * DOME.rise]);
  }
  buildDomeGlass(b);
  // the crown: a gilt ring and boss that close the top of the dome and carry the landing chandelier
  b.lathe('brass', [[prof[8][0] + 0.06, 0], [prof[8][0] + 0.06, 0.08], [0.06, 0.16], [0.001, 0.2]], { at: [dx, prof[8][1] - 0.08, 0], seg: 16, tint: GILT, flip: true });
  b.lathe('brass', [[dr + 0.2, -0.1], [dr + 0.02, -0.1], [dr - 0.02, 0.0], [dr + 0.2, 0.0]], { at: [dx, CEIL, 0], seg: 32, tint: GILT });
  // eight gilt ribs inside the glass
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    for (let i = 0; i < 8; i++) {
      const p0 = prof[i];
      const p1 = prof[i + 1];
      const r0 = p0[0] - 0.03;
      const r1 = p1[0] - 0.03;
      b.cyl('brass', 0.022, [dx + Math.cos(a) * r0, p0[1], Math.sin(a) * r0], [dx + Math.cos(a) * r1, p1[1], Math.sin(a) * r1], { seg: 5, tint: GILT });
    }
  }
  // the cracked ceiling rose the swinger hangs from
  buildRose(b);

  // ---- dressing
  buildMirror(b, DOME.x, STAIR.landY, HZ);
  buildClock(b, DOME.x, STAIR.landY, -HZ);
  painting(b, 'painting', -2.0, 3.1, -HZ, 1.6, 1.07, 0);
  painting(b, 'portrait', -1.95, 3.15, HZ, 0.8, 1.07, 0);
  painting(b, 'painting', 7.0, 4.95, -HZ, 1.5, 1.0, 0.13); // knocked askew by the lurch
  painting(b, 'portrait', 8.9, 5.35, HZ, 0.75, 1.0, 0);
  palm(b, -3.45, 0, 2.12);
  palm(b, STAIR.f1x1 + 0.3, STAIR.landY, 2.25);
  palm(b, STAIR.f2x0 - 0.35, STAIR.landY, -2.25);
  palm(b, X1 - 0.4, STAIR.topY, 2.22);
}

/** The lobby doors, burst open from the lobby side: one leaf thrown right back against the wall, one torn half off its
 *  hinges and wedged out in the hall, leaning. */
function buildLobbyDoors(b) {
  const ld = LOBBY_DOORS;
  const half = ld.w / 2;
  const w = half - 0.01;
  const T = 0.05;
  for (const s of [-1, 1]) {
    const lb = new GeoBatch();
    // the leaf in its own frame: hinge on the origin, running toward -s (the middle when shut), x = 0 .. T
    const z0 = Math.min(0, -s * w);
    const z1 = Math.max(0, -s * w);
    lb.box('wood', 0, 0.01, z0, T, ld.h - 0.02, z1, { uv: 0.4, tint: 0x5a2814, skip: 'nx px' });
    lb.quad('atlas', '-x', -0.001, ld.h / 2, -s * w / 2, w, ld.h - 0.04, { rect: R('door', 2), flipU: s < 0 });
    lb.quad('atlas', '+x', T + 0.001, ld.h / 2, -s * w / 2, w, ld.h - 0.04, { rect: R('door', 2), flipU: s > 0 });
    lb.geo('brass', new THREE.SphereGeometry(0.03, 8, 6), { at: [T + 0.04, 1.05, -s * (w - 0.08)], tint: BRASS });
    // the lock edge splintered where the bolt tore out
    const r = new RNG(s > 0 ? 71 : 73);
    for (let i = 0; i < 6; i++) {
      const L = r.range(0.04, 0.12);
      lb.geo('wood', new THREE.BoxGeometry(0.012, L, 0.02), { at: [T / 2, 1.0 + r.range(-0.15, 0.15), -s * (w + 0.01)], rot: [r.range(-0.4, 0.4), 0, r.range(-0.3, 0.3)], tint: 0xb08458 });
    }
    const deg = s < 0 ? ld.openPort : ld.openStbd;
    const a = (deg * Math.PI) / 180;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(X0 + 0.012, s > 0 ? 0.03 : 0, ld.z + s * half),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s < 0 ? a : -a, s > 0 ? -0.07 : 0, 'YXZ')),
      new THREE.Vector3(1, 1, 1),
    );
    for (const key of [...lb.buckets.keys()]) {
      const g = lb.geometry(key);
      if (g) b.geo(key, g, { matrix: m });
    }
    lb.buckets.clear();
    // the hinges: brass knuckles on the jamb (the torn leaf hangs from the lower one only)
    for (const hy of s > 0 ? [0.3] : [0.3, ld.h - 0.3]) b.cyl('brass', 0.014, [X0 + 0.02, hy - 0.06, ld.z + s * half], [X0 + 0.02, hy + 0.06, ld.z + s * half], { seg: 6, tint: BRASS });
    if (s > 0) {
      // the upper hinge torn out of the jamb: splinters
      const r2 = new RNG(79);
      for (let i = 0; i < 5; i++) b.geo('wood', new THREE.BoxGeometry(0.03, r2.range(0.05, 0.12), 0.012), { at: [X0 + 0.02, ld.h - 0.3 + r2.range(-0.08, 0.08), ld.z + s * (half + 0.02)], rot: [r2.range(-0.4, 0.4), 0, r2.range(-0.5, 0.5)], tint: 0xb08458 });
    }
  }
  // the reveal through the aft wall
  for (const s of [-1, 1]) b.box('wood', X0 - 0.25, 0, Math.min(s * half, s * (half + 0.03)), X0, ld.h, Math.max(s * half, s * (half + 0.03)), { uv: 0.4, tint: 0x2a140a });
  b.box('wood', X0 - 0.25, ld.h, -half - 0.03, X0, ld.h + 0.04, half + 0.03, { uv: 0.4, tint: 0x2a140a });
}

/** The flooded lift lobby beyond the doors: black, one dim red lamp over the lift. Unlit ('lobby' material, vertex colour). */
function buildLobby(b) {
  const L = LOBBY;
  const xa = L.x0;
  const xb = L.x1 - 0.25;
  const cx = (xa + xb) / 2;
  const D = xb - xa;
  const W = L.halfZ * 2;
  const base = 0xff5a46;
  b.quad('lobby', '+y', cx, 0.0, 0, D, W, { uv: 2.4, seg: [6, 6], tint: base });
  b.quad('lobby', '-y', cx, L.h, 0, D, W, { uv: 1.2, seg: [6, 6], tint: base });
  b.quad('lobby', '+z', cx, L.h / 2, -L.halfZ, D, L.h, { uv: [1, 2], seg: [6, 3], tint: base });
  b.quad('lobby', '-z', cx, L.h / 2, L.halfZ, D, L.h, { uv: [1, 2], seg: [6, 3], tint: base });
  b.quad('lobby', '+x', xa, L.h / 2, 0, W, L.h, { uv: [1, 2], seg: [6, 3], tint: base });
  // the lift on the far wall: its gate (dark lattice bars) and the shaft's black behind it
  const lz = L.lift;
  b.box('lobby', xa, 0, lz - 0.8, xa + 0.06, 2.2, lz + 0.8, { uv: 1, tint: 0x100404 });
  for (let i = 0; i <= 8; i++) b.box('lobby', xa + 0.06, 0, lz - 0.8 + i * 0.2 - 0.012, xa + 0.09, 2.2, lz - 0.8 + i * 0.2 + 0.012, { uv: 1, tint: 0xd06048 });
  for (const y of [0.3, 1.1, 1.9]) b.box('lobby', xa + 0.06, y - 0.015, lz - 0.8, xa + 0.095, y + 0.015, lz + 0.8, { uv: 1, tint: 0xd06048 });
  b.box('lobby', xa + 0.04, 2.2, lz - 0.95, xa + 0.1, 2.32, lz + 0.95, { uv: 1, tint: 0xe07050 });
  // the lamp: a caged bulb (glows on its own)
  b.geo('lobby', new THREE.SphereGeometry(0.06, 8, 6), { at: [L.lamp.x, L.lamp.y, L.lamp.z], tint: 0xff3020 });
  b.geo('lobby', new THREE.CylinderGeometry(0.075, 0.075, 0.13, 8, 1, true), { at: [L.lamp.x, L.lamp.y, L.lamp.z], tint: 0x601810 });
  // its light baked into the surfaces: a red falloff round the lamp, near black everywhere else
  const lp = L.lamp;
  b.shade((x, y, z) => {
    const d2 = (x - lp.x) ** 2 + (y - lp.y) ** 2 + (z - lp.z) ** 2;
    if (d2 < 0.01) return 14; // the bulb itself
    return 0.02 + 2.4 * Math.exp(-d2 / 0.9) + 0.22 * Math.exp(-d2 / 5);
  }, ['lobby']);
}

/** The open promenade deck outside the starboard arch: its planking, the deck above, the rail, the outside of the wall. */
function buildPromenade(b) {
  const P = PROMENADE;
  const cx = (P.x0 + P.x1) / 2;
  const L = P.x1 - P.x0;
  const D = P.z1 + 0.15 - P.z0;
  const cool = 0x8a96a8;
  // teak planking, wet
  for (let z = P.z0; z < P.z1 + 0.14; z += 0.14) b.box('wood', P.x0, P.y - 0.02, z + 0.004, P.x1, P.y + 0.002, Math.min(z + 0.136, P.z1 + 0.15), { uv: [2.0, 0.5], tint: 0x6a6460, skip: 'ny nx px' });
  b.quad('ceiling', '-y', cx, P.y + P.h, P.z0 + D / 2, L, D, { uv: 1.2, tint: 0x3a4048 });
  // the outside of the hall's wall, round the arch
  const ay1 = P.y + ARCHES.h;
  b.quad('panel', '+z', (P.x0 + ARCHES.x0) / 2, P.y + P.h / 2, P.z0, ARCHES.x0 - P.x0, P.h, { uv: [1, 2], tint: 0x6a6460 });
  b.quad('panel', '+z', (ARCHES.x1 + P.x1) / 2, P.y + P.h / 2, P.z0, P.x1 - ARCHES.x1, P.h, { uv: [1, 2], tint: 0x6a6460 });
  b.quad('panel', '+z', (ARCHES.x0 + ARCHES.x1) / 2, (ay1 + P.y + P.h) / 2, P.z0, ARCHES.x1 - ARCHES.x0, P.y + P.h - ay1, { uv: [1, 2], tint: 0x6a6460 });
  // the deck's edge and the rail: a teak cap on iron stanchions, two lower bars
  b.box('wood', P.x0, P.y - 0.25, P.z1 + 0.05, P.x1, P.y + 0.06, P.z1 + 0.15, { uv: 0.6, tint: 0x3a3430 });
  for (let x = P.x0 + 0.2; x < P.x1; x += 0.95) b.cyl('brass', 0.022, [x, P.y, P.z1], [x, P.y + 1.0, P.z1], { seg: 6, tint: 0x2a2a2c });
  b.box('wood', P.x0, P.y + 0.98, P.z1 - 0.05, P.x1, P.y + 1.05, P.z1 + 0.05, { uv: 0.6, tint: 0x7a5a3c });
  for (const y of [0.35, 0.68]) b.cyl('brass', 0.012, [P.x0, P.y + y, P.z1], [P.x1, P.y + y, P.z1], { seg: 5, tint: 0x2a2a2c });
  // the posts carrying the deck above, framing the view
  for (const x of [P.x0 + 0.12, P.x1 - 0.12]) b.box('wood', x - 0.1, P.y, P.z1 - 0.12, x + 0.1, P.y + P.h, P.z1 + 0.08, { uv: 0.6, tint: cool });
  // a lifebuoy on the rail
  b.geo('atlas', new THREE.TorusGeometry(0.3, 0.07, 6, 16), { at: [P.x0 + 0.75, P.y + 0.72, P.z1 - 0.1], rect: R('white'), tint: 0xd8d0c0 });
}

/** The dome's leaded glass, with two panes broken out and jagged shards left round the holes; glass below. */
function buildDomeGlass(b) {
  const S = DOME_SEG;
  const N = DOME_ROWS;
  const hole = (i, j) => DOME_HOLES.some((h) => j >= h.r0 && j < h.r1 && (((i - (2 + 4 * h.pane)) % S) + S) % S < 4);
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  const n0 = new THREE.Vector3();
  for (let i = 0; i <= S; i++) {
    const phi = (i / S) * Math.PI * 2;
    for (let j = 0; j <= N; j++) {
      const p = domePoint(phi, j);
      pos.push(p.x, p.y, p.z);
      n0.set(DOME.x - p.x, -(p.y - CEIL) * 0.6 - 0.2, -p.z).normalize();
      nor.push(n0.x, n0.y, n0.z);
      uv.push(i / S, j / N);
    }
  }
  for (let i = 0; i < S; i++) {
    for (let j = 0; j < N; j++) {
      if (hole(i, j)) continue;
      // wound to face in (down into the hall), matching the normals
      const a = i * (N + 1) + j;
      const c = a + N + 1;
      idx.push(a, a + 1, c, c, a + 1, c + 1);
    }
  }
  // shards: teeth of glass from the leading round each hole, pointing in
  const r = new RNG(4242);
  for (const h of DOME_HOLES) {
    const p0 = ((2 + 4 * h.pane) / S) * Math.PI * 2;
    const p1 = ((6 + 4 * h.pane) / S) * Math.PI * 2;
    const pm = (p0 + p1) / 2;
    const tm = (h.r0 + h.r1) / 2;
    const edges = [
      [p0, h.r0, p1, h.r0],
      [p1, h.r0, p1, h.r1],
      [p1, h.r1, p0, h.r1],
      [p0, h.r1, p0, h.r0],
    ];
    for (const [ap, at, bp, bt] of edges) {
      const n = 5;
      for (let k = 0; k < n; k++) {
        if (r.chance(0.25)) continue;
        const ph0 = ap + ((bp - ap) * k) / n;
        const t0 = at + ((bt - at) * k) / n;
        const ph1 = ap + ((bp - ap) * (k + 1)) / n;
        const t1 = at + ((bt - at) * (k + 1)) / n;
        const um = r.range(0.25, 0.75);
        const inset = r.range(0.12, 0.42);
        const tph = ph0 + (ph1 - ph0) * um;
        const tt = t0 + (t1 - t0) * um;
        const base = pos.length / 3;
        for (const [ph, t] of [[ph0, t0], [ph1, t1], [tph + (pm - tph) * inset, tt + (tm - tt) * inset]]) {
          const p = domePoint(ph, t);
          pos.push(p.x, p.y - 0.004, p.z);
          n0.set(DOME.x - p.x, -0.4, -p.z).normalize();
          nor.push(n0.x, n0.y, n0.z);
          uv.push(ph / (Math.PI * 2), t / N);
        }
        // wind it to face in, like the rest
        const A = new THREE.Vector3().fromArray(pos, base * 3);
        const B = new THREE.Vector3().fromArray(pos, base * 3 + 3).sub(A);
        const C = new THREE.Vector3().fromArray(pos, base * 3 + 6).sub(A);
        if (B.clone().cross(C).dot(n0) > 0) idx.push(base, base + 1, base + 2);
        else idx.push(base, base + 2, base + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  b.geo('glass', g, {});
  // the glass that came down: shards on the half landing under the holes (and a few bits of lead came)
  const land = STAIR.landY;
  for (let i = 0; i < 70; i++) {
    const a = r.range(0, Math.PI * 2);
    const d = Math.sqrt(r.next()) * 1.1;
    const x = Math.min(STAIR.f2x0 - 0.05, Math.max(STAIR.f1x1 + 0.05, DOME_HOLE.x - 0.25 + Math.cos(a) * d));
    const z = Math.min(1.75, Math.max(-1.75, DOME_HOLE.z * 0.8 + Math.sin(a) * d));
    const s = r.range(0.02, 0.09);
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, s, 0, s * r.range(0.2, 0.6), s * r.range(-0.3, 0.5), 0, -s * r.range(0.6, 1.2)], 3));
    tri.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    tri.setAttribute('uv', new THREE.Float32BufferAttribute([0.5, 0.5, 0.6, 0.5, 0.5, 0.6], 2));
    tri.setIndex([0, 1, 2]);
    b.geo('frame', tri, { at: [x, land + 0.012, z], rot: [r.range(-0.08, 0.08), r.range(0, 6.28), r.range(-0.08, 0.08)], tint: r.chance(0.3) ? 0x9ab8c8 : 0xe8f0f4 });
  }
  for (let i = 0; i < 6; i++) {
    const x = DOME_HOLE.x - 0.3 + r.range(-0.5, 0.4);
    const z = DOME_HOLE.z * 0.8 + r.range(-0.6, 0.6);
    const L = r.range(0.12, 0.3);
    const a = r.range(0, Math.PI);
    b.cyl('brass', 0.006, [x, land + 0.01, z], [x + Math.cos(a) * L, land + 0.01, z + Math.sin(a) * L], { seg: 4, tint: 0x3a3430 });
  }
}

/** The ceiling rose the swinger hangs from: a wedge broken out of it, the plaster round it cracked and fallen. */
function buildRose(b) {
  const x = ROSE_TOP.x;
  const z = ROSE_TOP.z;
  // (bottom up, so the lathe faces out and down, toward whoever looks up at it)
  const pts = [[0.001, -0.14], [0.12, -0.12], [0.22, -0.07], [0.38, -0.04], [0.42, 0]].map(([r, y]) => new THREE.Vector2(r, y));
  b.geo('brass', new THREE.LatheGeometry(pts, 16, 0.9, Math.PI * 2 - 1.2), { at: [x, CEIL, z], tint: GILT });
  // where the wedge came away: bare lath, dark
  const r = new RNG(5151);
  const patch = [new THREE.Vector2(0, 0)];
  for (let i = 0; i <= 10; i++) {
    const a = -0.35 + (i / 10) * 1.5;
    const d = 0.25 + r.range(0.15, 0.4);
    patch.push(new THREE.Vector2(Math.sin(a) * d, Math.cos(a) * d));
  }
  const sh = new THREE.ShapeGeometry(new THREE.Shape(patch));
  sh.rotateX(Math.PI / 2);
  b.geo('atlas', sh, { at: [x, CEIL - 0.003, z], rect: R('dark') });
  // cracks running out across the coffers
  for (let k = 0; k < 7; k++) {
    let a = r.range(0, Math.PI * 2);
    let px = x + Math.cos(a) * 0.38;
    let pz = z + Math.sin(a) * 0.38;
    const n = r.int(3, 6);
    for (let i = 0; i < n; i++) {
      a += r.range(-0.6, 0.6);
      const L = r.range(0.12, 0.3);
      const qx = px + Math.cos(a) * L;
      const qz = pz + Math.sin(a) * L;
      const w = 0.012 * (1 - i / n) + 0.004;
      const g = new THREE.PlaneGeometry(L, w).rotateX(Math.PI / 2);
      b.geo('atlas', g, { at: [(px + qx) / 2, CEIL - 0.002, (pz + qz) / 2], rot: [0, -a, 0], rect: R('dark') });
      px = qx;
      pz = qz;
    }
  }
}

/** Architrave round an opening in an end wall at x (face '+x' or '-x'): jambs, head and a gilt bead. */
function architrave(b, x, face, zc, w, y0, h) {
  const d = face === '+x' ? 1 : -1;
  const t = 0.07;
  for (const s of [-1, 1]) {
    const z0 = zc + s * (w / 2);
    const z1 = zc + s * (w / 2 + 0.14);
    b.box('wood', x, y0, Math.min(z0, z1), x + d * t, y0 + h + 0.18, Math.max(z0, z1), { tint: 0x4a2010, uv: 0.4, skip: 'ny' });
    b.box('brass', x + d * t, y0 + 0.2, zc + s * (w / 2 + 0.06) - 0.012, x + d * (t + 0.01), y0 + h, zc + s * (w / 2 + 0.06) + 0.012, { tint: GILT });
  }
  b.box('wood', x, y0 + h, zc - w / 2 - 0.2, x + d * (t + 0.03), y0 + h + 0.24, zc + w / 2 + 0.2, { tint: 0x4a2010, uv: 0.4 });
  b.box('brass', x + d * (t + 0.03), y0 + h + 0.1, zc - w / 2 - 0.2, x + d * (t + 0.045), y0 + h + 0.13, zc + w / 2 + 0.2, { tint: GILT });
}

function buildMirror(b, x, y, z) {
  const W = 1.0;
  const H = 2.3;
  const y0 = y + 0.4;
  b.quad('atlas', '-z', x, y0 + H / 2, z - 0.035, W, H, { rect: R('mirror', 2) });
  const fz0 = z - 0.06;
  b.box('brass', x - W / 2 - 0.09, y0 - 0.09, fz0, x + W / 2 + 0.09, y0, z, { tint: GILT });
  b.box('brass', x - W / 2 - 0.09, y0 + H, fz0, x + W / 2 + 0.09, y0 + H + 0.09, z, { tint: GILT });
  for (const s of [-1, 1]) b.box('brass', x + s * (W / 2) - (s > 0 ? 0 : 0.09), y0, fz0, x + s * (W / 2) + (s > 0 ? 0.09 : 0), y0 + H, z, { tint: GILT });
  // a crest over it
  b.lathe('brass', [[0.001, 0], [0.18, 0.02], [0.2, 0.08], [0.12, 0.2], [0.001, 0.26]], { at: [x, y0 + H + 0.09, z - 0.02], seg: 8, scale: [1, 1, 0.25], tint: GILT });
}

function buildClock(b, x, y, z) {
  // a carved mahogany panel standing proud of the wall with the clock in it, gilt figures either side
  const y0 = y + 1.25;
  const y1 = y + 2.65;
  b.box('wood', x - 0.5, y0, z, x + 0.5, y1, z + 0.14, { tint: 0x5a2814, uv: 0.4, grad: [0.8, 1] });
  b.box('wood', x - 0.58, y1, z, x + 0.58, y1 + 0.1, z + 0.18, { tint: 0x4a2010, uv: 0.4 });
  b.box('wood', x - 0.56, y0 - 0.08, z, x + 0.56, y0, z + 0.17, { tint: 0x4a2010, uv: 0.4 });
  b.quad('atlas', '+z', x, y0 + 0.78, z + 0.142, 0.52, 0.52, { rect: R('clock', 2) });
  b.lathe('brass', [[0.27, 0], [0.29, 0.015], [0.27, 0.03]], { at: [x, y0 + 0.78, z + 0.14], rot: [Math.PI / 2, 0, 0], seg: 24, tint: GILT });
  for (const s of [-1, 1]) {
    // two stylised gilt figures (Honour and Glory) leaning on the clock
    b.lathe('brass', [[0.06, 0], [0.08, 0.06], [0.05, 0.3], [0.04, 0.42], [0.001, 0.5]], { at: [x + s * 0.38, y0 + 0.05, z + 0.17], seg: 8, rot: [0, 0, -s * 0.18], tint: GILT });
    b.geo('brass', new THREE.SphereGeometry(0.05, 8, 6), { at: [x + s * 0.33, y0 + 0.58, z + 0.17], tint: GILT });
  }
}

function painting(b, rect, x, y, z, w, h, spin) {
  const s = z < 0 ? 1 : -1;
  const face = s > 0 ? '+z' : '-z';
  b.quad('atlas', face, x, y, z + s * 0.032, w, h, { rect: R(rect, 2), spin });
  b.geo('wood', new THREE.BoxGeometry(w * 0.96, h * 0.96, 0.03), { at: [x, y, z + s * 0.016], rot: [0, 0, s > 0 ? spin : -spin], tint: 0x3a1a0c });
}

/** A palm in a jardiniere (pot on the floor at y). fallen: the pot lies on its side, fronds spilled over the floor. */
function palm(b, x, y, z, { fallen = false } = {}) {
  const potRect = R('pot', 2);
  const palmRect = R('palm', 2);
  const pot = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  if (fallen) q.setFromEuler(new THREE.Euler(0, 2.75, Math.PI / 2 - 0.08)); // lying with its base aft, fronds over the floor
  pot.compose(new THREE.Vector3(x, y + (fallen ? 0.21 : 0), z), q, new THREE.Vector3(1, 1, 1));
  const lathe = new THREE.LatheGeometry([[0.14, 0], [0.18, 0.04], [0.21, 0.3], [0.24, 0.42], [0.22, 0.45]].map(([r, h]) => new THREE.Vector2(r, h)), 12);
  b.geo('atlas', lathe, { matrix: pot, rect: potRect });
  // soil
  const soil = new THREE.CircleGeometry(0.21, 10).rotateX(-Math.PI / 2).translate(0, 0.4, 0).applyMatrix4(pot);
  b.geo('atlas', soil, { rect: R('dark') });
  // fronds: bent planes arching out of the pot
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const g = new THREE.PlaneGeometry(0.62, 0.9, 1, 4);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const v = (p.getY(k) + 0.45) / 0.9; // 0 at the pot .. 1 at the tip
      p.setXYZ(k, p.getX(k), v * 0.8, -v * v * 0.45); // arch outward (-z of the frond) and droop
    }
    g.computeVertexNormals();
    const m = new THREE.Matrix4().compose(new THREE.Vector3(0, 0.4, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.25 - (i % 2) * 0.2, a, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m).applyMatrix4(pot);
    b.geo('iron', g, { rect: palmRect });
  }
  b.geo('atlas', new THREE.CylinderGeometry(0.03, 0.04, 0.35, 5).translate(0, 0.55, 0).applyMatrix4(pot), { rect: R('dark') });
  if (fallen) {
    // spilled soil on the floor
    b.geo('atlas', new THREE.CircleGeometry(0.3, 9).rotateX(-Math.PI / 2).translate(x + 0.35, y + 0.004, z + 0.25), { rect: R('dark') });
  }
}
