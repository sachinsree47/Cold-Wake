// Boat - the wardrobe that becomes a boat (Part 5, WP30). A big mahogany wardrobe washed out of a cabin: found face
// down, awash and aground at DROWNED.boat.found, a door hanging off it and dinner jackets and a gown trailing out of it
// in the water. Heaved over on to its back about its long edge it floats, open side up: the boy sits in its bow, Ward
// kneels in its stern and paddles with the other door, torn off.
//
// THE WARDROBE lying on its back (HULL frame: origin at the middle of the outside of its back panel, the bottom; +Z the
// bow = the wardrobe's top end, with its cornice; +X its port side; +Y up, the open side). 1.9 long, 0.83 wide over its
// carcass (the folded door hangs flat outside the port side: 0.86 over all), 0.55 high, walls 2.5 cm, inside 0.47 deep
// over a 2.5 cm floor. The bow half was the hanging space behind two doors (one gone, the other folded right back
// against the port side with the mirror on its inside showing), the stern half the drawer space (the drawers gone,
// their runners left); a rail across the top between the two (a thwart), a brass hanging rail across the bow end.
//
//   new Boat(parent, tex, water, spray)       tex: { wood, metal }; water: Water (levelAt, ripple); spray: Spray
//   object (Group)                            the boat, posed in the passage frame (sits level in the world: the
//                                             passage's 7 degree trim is taken out)
//   setRighted(k), righted                    0 as found .. 1 on its back afloat at RIGHTED (x, z, yaw). Poses at once
//                                             (and resets place to RIGHTED). Between: it rolls up on to its side about
//                                             its starboard bottom edge (k 0..0.55), then over on to its back and afloat;
//                                             water pours out of it as it comes over.
//   place(x, z, yaw, opts = {})               afloat at (x, z), heading yaw (PI / 2 = bow forward, +X): sits on the
//                                             surface there (water.levelAt) with its freeboard and a slow bob of its own.
//                                             opts: roll, pitch (radians, added; + roll lowers the port side, + pitch
//                                             lowers the bow), load (0 empty: freeboard 0.42 .. 1 two aboard: 0.30
//                                             .. 2 two aboard and swamped: 0.16, the gunwale nearly awash; the level
//                                             passes 1 + bilge). NaN ignored, clamped (roll, pitch +-0.6, load 0..2).
//                                             Call every frame while it moves.
//   setBilge(k), bilge                        0..1 water lying inside it: a dark glossy sheet at its inside floor +
//                                             0.02 + 0.20 k (hidden at 0), level in the world (it runs to the low side
//                                             as it rolls and pitches). setRighted resets it to 0.
//   hat (Object3D, `grip` child at the brim), setHat('boat' | 'hand' | 'away'), hatMode   a silk top hat (crown 0.19
//                                             across, 0.16 tall, brim 0.30; origin the middle of the brim, crown +Y):
//                                             'boat' lying on its side on the floor in the starboard stern corner
//                                             (child of the hull), 'hand' detached at the set's origin for the level to
//                                             parent, 'away' hidden
//   bail(strength = 1)                        one hatful thrown over the starboard side from the stern: a short arc of
//                                             water breaking into drops, a splash and a ring where it lands on the
//                                             passage water about 0.6 m off the side (0.38 s later)
//   x, z, yaw, floorY, freeboard              where it is; floorY = passage y of its inside floor at its middle now
//   half: { length: 0.95, width: 0.43 }
//   anchors: { bow, stern, edge, sternEdge, paddleRest }   (children of the hull: they move with it)
//   paddle (Object3D, with a `grip` child), setPaddle('boat' | 'hand' | 'away'), paddleMode
//   wash(speed), splash(strength)
//   update(dt, time), dispose()

import * as THREE from 'three';
import { clamp, smoothstep, RNG } from '../../core/mathx.js';
import { makeCanvasTexture } from '../../core/textures.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { BOAT, TRIM } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const L2 = BOAT.len / 2; // 0.95
const CX = BOAT.carcass / 2; // 0.415
const WALL = BOAT.wall; // 0.025
const HT = BOAT.hgt; // 0.55
const HINGE_X = CX + 0.021; // the folded door's hinge, its thickness proud of the port side
const DOOR = { w: 0.37, l: 0.86, t: 0.02, zc: 0.5 };
const FREE_SWAMPED = 0.16; // freeboard at load 2
const FOUND = BOAT.found;
// on its back afloat: the found spot moved 0.86 to starboard (it rolls over that way)
export const RIGHTED = { x: FOUND.x - 0.86 * Math.cos(FOUND.ry), z: FOUND.z + 0.86 * Math.sin(FOUND.ry), ry: FOUND.ry };

const MAHOG = 0xb4552a;
const MAHOG_D = 0x7a3216;
const INNER = 0xb88a5c;
const RAW = 0xa87850;

function buildHull(b) {
  const T = HT - 0.022; // walls stop under the face frame
  // the back panel (the bottom), raw boards with two grooves, and its inside (the floor)
  b.box('wood', -CX, 0, -L2, CX, WALL, L2, { uv: [0.5, 0.5], tint: RAW, rot: true });
  for (const x of [-0.14, 0.14]) b.box('wood', x - 0.004, -0.002, -L2 + 0.02, x + 0.004, 0.0005, L2 - 0.02, { uv: 0.3, tint: 0x2a1408 });
  // the sides: polished outside, paler inside (a lining), a raised panel on each half outside
  for (const s of [-1, 1]) {
    const xo = s * CX;
    const xi = s * (CX - WALL);
    b.box('wood', Math.min(xo, xi), WALL, -L2 + WALL, Math.max(xo, xi), T, L2 - WALL, { uv: [0.5, 0.5], tint: MAHOG, rot: true });
    b.box('wood', Math.min(xi, xi - s * 0.002), WALL, -L2 + WALL, Math.max(xi, xi - s * 0.002), T - 0.004, L2 - WALL, { uv: [0.5, 0.5], tint: INNER, rot: true, skip: s > 0 ? 'px py ny pz nz' : 'nx py ny pz nz' });
    for (const [z0, z1] of s > 0 ? [[-L2 + 0.12, -0.06]] : [
      [-L2 + 0.12, -0.06],
      [0.06, L2 - 0.14],
    ]) b.box('wood', Math.min(xo, xo + s * 0.007), 0.09, z0, Math.max(xo, xo + s * 0.007), HT - 0.09, z1, { uv: [0.5, 0.5], tint: 0x7a3620, rot: true, skip: s > 0 ? 'nx' : 'px' });
    // drawer runners inside the stern half
    for (const y of [0.17, 0.33]) b.box('wood', Math.min(xi, xi - s * 0.018), y, -L2 + WALL, Math.max(xi, xi - s * 0.018), y + 0.02, -0.06, { uv: 0.3, tint: 0x8a5a34 });
  }
  // the ends: the bow end (the wardrobe's top) under its cornice, the stern end (its foot) in its plinth
  b.box('wood', -CX, WALL, L2 - WALL, CX, T, L2, { uv: [0.5, 0.5], tint: MAHOG });
  b.box('wood', -CX + WALL, WALL, L2 - WALL - 0.002, CX - WALL, T - 0.004, L2 - WALL, { uv: [0.5, 0.5], tint: INNER, skip: 'pz px nx py ny' });
  b.box('wood', -CX - 0.008, -0.008, L2 - 0.075, CX + 0.008, HT, L2 + 0.004, { uv: [0.5, 0.25], tint: MAHOG_D, skip: 'nz' });
  b.box('wood', -CX - 0.014, -0.014, L2 - 0.035, CX + 0.014, HT + 0.004, L2 + 0.012, { uv: [0.5, 0.25], tint: 0x5a2410, skip: 'nz' });
  b.box('wood', -CX, WALL, -L2, CX, T, -L2 + WALL, { uv: [0.5, 0.5], tint: MAHOG });
  b.box('wood', -CX + WALL, WALL, -L2 + WALL, CX - WALL, T - 0.004, -L2 + WALL + 0.002, { uv: [0.5, 0.5], tint: INNER, skip: 'nz px nx py ny' });
  b.box('wood', -CX - 0.008, -0.008, -L2 - 0.006, CX + 0.008, HT, -L2 + 0.1, { uv: [0.5, 0.25], tint: 0x2e1206, skip: 'pz' });
  // the face frame round the opening (now the gunwale), the middle rail across (a thwart)
  b.box('wood', CX - 0.048, T, -L2, CX, HT, L2, { uv: [0.5, 0.25], tint: 0xa84c22, rot: true });
  b.box('wood', -CX, T, -L2, -CX + 0.048, HT, L2, { uv: [0.5, 0.25], tint: 0xa84c22, rot: true });
  b.box('wood', -CX + 0.048, T, L2 - 0.06, CX - 0.048, HT, L2, { uv: [0.5, 0.25], tint: 0xa84c22 });
  b.box('wood', -CX + 0.048, T, -L2, CX - 0.048, HT, -L2 + 0.06, { uv: [0.5, 0.25], tint: 0xa84c22 });
  b.box('wood', -CX + 0.048, T - 0.012, -0.075, CX - 0.048, HT, -0.005, { uv: [0.5, 0.25], tint: 0x6a2e16 });
  // the brass hanging rail across the bow end, on two sockets
  b.cyl('brass', 0.011, [-CX + WALL, 0.32, L2 - 0.12], [CX - WALL, 0.32, L2 - 0.12], { seg: 8, tint: 0xd0a850 });
  for (const s of [-1, 1]) b.geo('brass', new THREE.CylinderGeometry(0.022, 0.022, 0.01, 10).rotateZ(Math.PI / 2), { at: [s * (CX - WALL - 0.005), 0.32, L2 - 0.12], tint: 0xb08a40 });
  // hinges: the folded door's on the port edge, the torn paddle-door's empty plates on the starboard edge, a lock plate
  for (const z of [0.16, 0.84]) {
    b.cyl('brass', 0.008, [HINGE_X - 0.006, HT, z - 0.04], [HINGE_X - 0.006, HT, z + 0.04], { seg: 8, tint: 0xc8a050 });
    b.box('brass', -CX - 0.002, HT - 0.03, z - 0.035, -CX + 0.028, HT + 0.001, z + 0.035, { uv: 0.2, tint: 0x9a7a3a });
  }
  b.box('brass', -CX + 0.01, HT - 0.001, 0.47, -CX + 0.04, HT + 0.003, 0.53, { uv: 0.2, tint: 0xb89048 });
  // splinters where the hinge screws tore out
  b.box('wood', -CX - 0.004, HT - 0.012, 0.11, -CX + 0.004, HT + 0.006, 0.2, { uv: 0.2, tint: 0xc89a6a });
}

function buildDoor(b) {
  // the folded door, in its own frame: the hinge along Z at the origin, the door closed lying toward -X, its outside
  // face +Y (folded right back, that face lies against the wardrobe's side, so it carries nothing proud: its knob was
  // knocked off), its inside face -Y with the mirror in a moulded frame
  const { w, l, t } = DOOR;
  b.box('wood', -w, 0, -l / 2, 0, t, l / 2, { uv: [0.5, 0.5], tint: 0x6e3018, rot: true });
  b.box('wood', -w + 0.02, -0.004, -l / 2 + 0.02, -0.02, 0, l / 2 - 0.02, { uv: 0.3, tint: 0x3a1a0a, rot: true });
  b.box('mirror', -w + 0.035, -0.006, -l / 2 + 0.035, -0.035, -0.004, l / 2 - 0.035, { uv: 0.5, tint: 0xffffff });
  // the silvering gone brown in two corners
  b.box('mirror', -w + 0.035, -0.0065, l / 2 - 0.16, -w + 0.12, -0.006, l / 2 - 0.035, { uv: 0.5, tint: 0x6a5a40 });
  b.box('mirror', -0.12, -0.0065, -l / 2 + 0.035, -0.035, -0.006, -l / 2 + 0.11, { uv: 0.5, tint: 0x7a6a50 });
}

function buildHat(b) {
  // a silk top hat out of the wardrobe: origin at the middle of the brim, the crown up +Y
  const silk = 0x0c0c0e;
  b.lathe('h', [[0.001, 0.162], [0.094, 0.162], [0.099, 0.15], [0.096, 0.08], [0.092, 0.03], [0.094, 0.004]], { seg: 24, tint: silk });
  b.geo('h', new THREE.CylinderGeometry(0.0962, 0.093, 0.03, 24, 1, true), { at: [0, 0.02, 0], tint: 0x1c1c22 }); // the band
  // the brim, curled up at the sides
  const g = new THREE.RingGeometry(0.09, 0.15, 32, 2).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z);
    const side = Math.abs(x) / (r || 1);
    p.setY(i, ((r - 0.09) / 0.06) ** 2 * 0.025 * side * side);
  }
  g.computeVertexNormals();
  b.geo('h', g, { tint: silk });
  b.geo('h', g.clone().translate(0, -0.003, 0), { tint: 0x2a1e18, flip: true }); // its underside
  b.geo('h', new THREE.CircleGeometry(0.09, 20).rotateX(Math.PI / 2), { at: [0, 0.004, 0], tint: 0x3a2a1a }); // the lining
}

function buildPaddle(b) {
  // the torn-off door as a paddle: its own frame has the long axis +Y (0.88), width X (0.36), thickness Z (0.02);
  // origin at its middle
  const w = 0.36;
  const l = 0.88;
  const t = 0.02;
  b.box('wood', -w / 2, -l / 2, -t / 2, w / 2, l / 2, t / 2, { uv: [0.5, 0.5], tint: 0x6e3018 });
  b.box('wood', -w / 2 + 0.05, -l / 2 + 0.06, t / 2, w / 2 - 0.05, l / 2 - 0.06, t / 2 + 0.008, { uv: [0.5, 0.5], tint: 0x84401f });
  b.box('wood', -w / 2 + 0.07, -l / 2 + 0.08, t / 2 + 0.008, w / 2 - 0.07, l / 2 - 0.08, t / 2 + 0.012, { uv: [0.5, 0.5], tint: 0x6a2c14 });
  // the inside face: plain, a darker patch where the coats rubbed it
  b.box('wood', -w / 2 + 0.06, -l / 2 + 0.1, -t / 2 - 0.002, w / 2 - 0.06, l / 2 - 0.1, -t / 2, { uv: [0.5, 0.5], tint: 0x9a6a42 });
  b.geo('brass', new THREE.SphereGeometry(0.017, 10, 8), { at: [w / 2 - 0.035, 0.02, t / 2 + 0.03], tint: 0xe0c070 });
  b.cyl('brass', 0.006, [w / 2 - 0.035, 0.02, t / 2], [w / 2 - 0.035, 0.02, t / 2 + 0.02], { seg: 6, tint: 0xc8a050 });
  // the torn hinge edge: splinters and a bent hinge leaf still on it
  for (let i = 0; i < 5; i++) {
    const y = -l / 2 + 0.06 + i * 0.19;
    b.box('wood', -w / 2 - 0.006, y, -t / 2 + 0.002, -w / 2 + 0.002, y + 0.05 + (i % 2) * 0.04, t / 2 - 0.002, { uv: 0.2, tint: 0xc8986a });
  }
  b.box('brass', -w / 2 - 0.03, l / 2 - 0.2, -0.004, -w / 2 + 0.01, l / 2 - 0.13, 0.004, { uv: 0.2, tint: 0x9a7a3a, rot: true });
}

/** Trailing clothes in the found frame (F: origin at the found centre on the floor, +X port, +Z bow): flat shapes on the
 *  surface. Returns one BufferGeometry with vertex colours. */
function clothesGeometry() {
  const b = new GeoBatch();
  // a piece of sodden cloth: a fine grid cut to the outline (so it can ruck up), mostly just under the surface with its
  // folds breaking it
  const inside = (pts, x, z) => {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, zi] = pts[i];
      const [xj, zj] = pts[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  void inside;
  const flat = (pts, tint, y = 0) => {
    // the exact outline, its triangles split down to about 4 cm so the cloth can ruck up between its edges
    const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
    const sg = new THREE.ShapeGeometry(sh, 4);
    const P = sg.attributes.position;
    let tris = [];
    const ix = sg.index;
    for (let i = 0; i < ix.count; i += 3) {
      const t = [];
      for (let k = 0; k < 3; k++) t.push([P.getX(ix.getX(i + k)), P.getY(ix.getX(i + k))]);
      tris.push(t);
    }
    sg.dispose();
    const mid = (a, c) => [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
    const len = (a, c) => Math.hypot(a[0] - c[0], a[1] - c[1]);
    for (let pass = 0; pass < 6; pass++) {
      const out = [];
      for (const [a, c, d] of tris) {
        if (Math.max(len(a, c), len(c, d), len(d, a)) < 0.05) {
          out.push([a, c, d]);
          continue;
        }
        const ab = mid(a, c);
        const bc = mid(c, d);
        const ca = mid(d, a);
        out.push([a, ab, ca], [ab, c, bc], [ca, bc, d], [ab, bc, ca]);
      }
      tris = out;
    }
    const pos = [];
    for (const t of tris) {
      for (const [x, z] of [t[0], t[2], t[1]]) {
        const ruck = Math.sin(x * 11 + z * 5) * Math.sin(z * 13 - x * 3);
        pos.push(x, y - 0.006 + ruck * 0.011 + Math.sin(x * 23 + z * 19) * 0.002, z);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    b.geo('c', g, { tint });
  };
  // the gown: a long deep-red ribbon out from under the starboard edge, trailing aft and outboard
  const gown = [];
  const N = 9;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const x = -0.42 - u * 0.5 - Math.sin(u * 2.6) * 0.12;
    const z = 0.35 - u * 1.25;
    const hw = 0.15 + u * 0.12 + Math.sin(u * 7) * 0.03;
    gown.push([x - hw * 0.6, z - hw * 0.3, x + hw * 0.6, z + hw * 0.3]);
  }
  flat([...gown.map((g) => [g[0], g[1]]), ...gown.reverse().map((g) => [g[2], g[3]])], 0x4c0a12, 0.002);
  // a dinner jacket spread out astern, arms wide, the white shirt front and the satin lapels
  flat(
    [
      [-0.26, -1.0],
      [0.26, -1.0],
      [0.62, -1.22],
      [0.6, -1.32],
      [0.24, -1.16],
      [0.22, -1.56],
      [-0.24, -1.58],
      [-0.25, -1.16],
      [-0.58, -1.36],
      [-0.64, -1.24],
    ],
    0x0e0e12,
    0.004,
  );
  flat(
    [
      [-0.06, -1.0],
      [0.06, -1.0],
      [0.0, -1.3],
    ],
    0xe8e2d4,
    0.007,
  );
  for (const s of [-1, 1]) flat([[s * 0.06, -1.0], [s * 0.15, -1.02], [s * 0.04, -1.32]], 0x24242c, 0.008);
  // a second jacket, half sunk, by the starboard bow
  flat(
    [
      [-0.46, 0.62],
      [-0.86, 0.48],
      [-0.98, 0.78],
      [-0.7, 1.02],
      [-0.48, 0.92],
    ],
    0x121216,
    0.003,
  );
  // a white dress shirt, sleeves out, by the jacket
  flat(
    [
      [0.5, -0.82],
      [0.82, -0.9],
      [0.9, -1.12],
      [0.62, -1.08],
      [0.52, -1.0],
    ],
    0xd8d4c8,
    0.005,
  );
  const g = b.geometry('c');
  g.deleteAttribute('uv');
  return g;
}

function paintFoam(ctx, w, h) {
  // across: v = 0 at the hull (a bright line where the water meets it), out to nothing; along: broken streaks
  const img = ctx.createImageData(w, h);
  const rng = new RNG(311);
  const streak = new Float32Array(w);
  for (let i = 0; i < w; i++) streak[i] = rng.next();
  for (let j = 0; j < h; j++) {
    const v = j / (h - 1);
    for (let i = 0; i < w; i++) {
      const s0 = streak[i];
      const s1 = streak[(i + 1) % w];
      const s = s0 * 0.6 + s1 * 0.4;
      const line = Math.exp(-((v - 0.06) ** 2) / 0.0012);
      const foam = Math.max(0, s - 0.35 - v * 0.9) * 2.2 * (1 - v);
      const a = Math.min(1, line * 0.95 + foam);
      const k = (j * w + i) * 4;
      img.data[k] = 230;
      img.data[k + 1] = 238;
      img.data[k + 2] = 232;
      img.data[k + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** A flat ring round the hull at the waterline: inner edge on the hull's outline, outer edge `out` beyond. */
function collarGeometry(out) {
  const pts = [];
  const n = 48;
  const hx = BOAT.wid / 2 + 0.004;
  const hz = L2 + 0.012;
  for (let i = 0; i < n; i++) {
    // a rounded rectangle traced as a superellipse
    const a = (i / n) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const e = 0.14;
    pts.push([Math.sign(c) * Math.abs(c) ** e * hx, Math.sign(s) * Math.abs(s) ** e * hz, c, s]);
  }
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  let along = 0;
  for (let i = 0; i <= n; i++) {
    const p = pts[i % n];
    const q = pts[(i + 1) % n];
    const dx = q[0] - p[0];
    const dz = q[1] - p[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = dz / len;
    const nz = -dx / len;
    pos.push(p[0], 0, p[1], p[0] + nx * out, 0, p[1] + nz * out);
    nor.push(0, 1, 0, 0, 1, 0);
    uv.push(along / 1.2, 0, along / 1.2, 1);
    along += len;
    if (i < n) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const _qTrim = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), TRIM);
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _mo = new THREE.Matrix4();
const _s1 = new THREE.Vector3(1, 1, 1);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const Y_AXIS = new THREE.Vector3(0, 1, 0);

export class Boat {
  constructor(parent, tex, water, spray) {
    this.water = water;
    this.spray = spray;
    this.parent = parent;
    this.righted = 0;
    this.x = RIGHTED.x;
    this.z = RIGHTED.z;
    this.yaw = RIGHTED.ry;
    this.roll = 0;
    this.pitch = 0;
    this.load = 0;
    this.half = { length: L2, width: BOAT.wid / 2 };
    this.freeboard = BOAT.freeEmpty;
    this.floorY = 0;
    this.paddleMode = 'boat';
    this._speed = 0;
    this._t = 0;
    this._trail = 0;
    this._bowTrail = 0;
    this._px = this.x;
    this._pz = this.z;
    this._landed = true;

    this.materials = {
      wood: new THREE.MeshPhongMaterial({ map: tex.wood, vertexColors: true, specular: 0x7a5a40, shininess: 70 }),
      brass: new THREE.MeshPhongMaterial({ map: tex.metal, vertexColors: true, specular: 0xc0a060, shininess: 80 }),
      mirror: new THREE.MeshPhongMaterial({ color: 0x5a6466, specular: 0xffffff, shininess: 420, vertexColors: true }),
      cloth: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, depthWrite: false }),
    };
    // French polish: a warm sheen along the edges that face away from the eye, so the hull reads as polished mahogany
    // even where the torch is not on it (it catches what little light there is at a grazing angle)
    this.materials.wood.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `{ float fr = clamp(1.0 - abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0); // (clamped: pow of a negative is NaN)
           outgoingLight += diffuseColor.rgb * (pow(fr, 3.0) * 0.45 + 0.06) * vec3(1.0, 0.75, 0.6); }
         #include <opaque_fragment>`,
      );
    };
    this.materials.wood.customProgramCacheKey = () => 'drowned-boat-polish';
    this.foamTex = makeCanvasTexture('drowned:foam', 128, 32, paintFoam, { srgb: true });
    this.materials.foam = new THREE.MeshLambertMaterial({ map: this.foamTex, color: 0x9aa8a2, transparent: true, depthWrite: false, opacity: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const [k, m] of Object.entries(this.materials)) m.name = `drowned:boat:${k}`;

    this.object = new THREE.Group();
    this.object.name = 'Boat';
    parent.add(this.object);
    this.hull = new THREE.Group();
    this.hull.name = 'Boat:hull';
    this.hull.matrixAutoUpdate = false;
    this.object.add(this.hull);
    const meshes = (this.meshes = []);
    {
      const b = new GeoBatch();
      buildHull(b);
      meshes.push(...b.build((k) => this.materials[k], this.hull, 'boat'));
    }
    // the inside is dry: a depth-only box filling it to just under the gunwale, drawn after everything opaque and before
    // the water, so the sea's surface is never drawn inside the hull
    this.maskMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true });
    this.maskMaterial.name = 'drowned:boat:mask';
    {
      const mh = HT - WALL - 0.035;
      const mg = new THREE.BoxGeometry(2 * (CX - WALL) - 0.006, mh, 2 * (L2 - WALL) - 0.006).translate(0, WALL + mh / 2, 0);
      this.mask = new THREE.Mesh(mg, this.maskMaterial);
      this.mask.name = 'Boat:dryMask';
      this.mask.renderOrder = 1;
      this.hull.add(this.mask);
    }
    // the folded door with the mirror, on its hinge
    this.door = new THREE.Group();
    this.door.name = 'Boat:door';
    this.door.position.set(HINGE_X, HT, DOOR.zc);
    this.hull.add(this.door);
    {
      const b = new GeoBatch();
      buildDoor(b);
      meshes.push(...b.build((k) => this.materials[k], this.door, 'boatDoor'));
    }
    // the paddle
    this.paddle = new THREE.Group();
    this.paddle.name = 'Boat:paddle';
    {
      const b = new GeoBatch();
      buildPaddle(b);
      meshes.push(...b.build((k) => this.materials[k], this.paddle, 'paddle'));
    }
    const grip = new THREE.Object3D();
    grip.name = 'paddle:grip';
    grip.position.set(0, 0.3, 0);
    this.paddle.add(grip);
    this.paddle.grip = grip;
    // the top hat (it bails)
    this.materials.silk = new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x8a8a90, shininess: 70, side: THREE.DoubleSide });
    this.hat = new THREE.Group();
    this.hat.name = 'Boat:hat';
    {
      const b = new GeoBatch();
      buildHat(b);
      meshes.push(...b.build(() => this.materials.silk, this.hat, 'hat'));
    }
    const hatGrip = new THREE.Object3D();
    hatGrip.name = 'hat:grip';
    hatGrip.position.set(0.14, 0.005, 0);
    this.hat.add(hatGrip);
    this.hat.grip = hatGrip;
    this.hatMode = 'boat';
    this.hatRest = new THREE.Object3D();
    this.hatRest.name = 'boat:hatRest';
    // lying on its side in the starboard stern corner, the crown inboard
    this.hatRest.position.set(-(CX - WALL) + 0.012, WALL + 0.15, -L2 + WALL + 0.17);
    this.hatRest.rotation.set(0.15, 0, -Math.PI / 2);
    this.hull.add(this.hatRest);
    // the bilge: a few centimetres of black water lying in it (the passage water's look: dark, glossy, rippled)
    this.bilge = 0;
    this.materials.bilge = new THREE.MeshPhongMaterial({ color: 0x050807, specular: 0x6a6a64, shininess: 45, bumpMap: water.tex?.noise || null, bumpScale: 0.9 }); // opaque: drawn before the dry mask
    this.materials.silk.name = 'drowned:boat:silk';
    this.materials.bilge.name = 'drowned:boat:bilge';
    this.bilgeSheet = new THREE.Mesh(new THREE.PlaneGeometry(2 * (CX - WALL) - 0.004, 2 * (L2 - WALL) - 0.004, 4, 8).rotateX(-Math.PI / 2), this.materials.bilge);
    this.bilgeSheet.name = 'Boat:bilge';
    this.bilgeSheet.visible = false;
    this.hull.add(this.bilgeSheet);
    this._bail = { t: -1, x: 0, z: 0, s: 1 };
    // the waterline collar
    this.collar = new THREE.Mesh(collarGeometry(0.16), this.materials.foam);
    this.collar.name = 'Boat:collar';
    this.collar.renderOrder = 3;
    this.object.add(this.collar);
    // the trailing clothes (in the set's frame, at the found spot)
    this.clothes = new THREE.Mesh(clothesGeometry(), this.materials.cloth);
    this.clothes.name = 'Boat:clothes';
    this.clothes.renderOrder = 3;
    parent.add(this.clothes);

    // anchors
    const anchor = (name, x, y, z, rx = 0, ry = 0) => {
      const o = new THREE.Object3D();
      o.name = `boat:${name}`;
      o.position.set(x, y, z);
      o.rotation.set(rx, ry, 0);
      this.hull.add(o);
      return o;
    };
    this.anchors = {
      bow: anchor('bow', 0, WALL, L2 - 0.55),
      stern: anchor('stern', 0, WALL, -L2 + 0.5),
      edge: anchor('edge', -CX, 0, 0, 0, Math.PI / 2),
      sternEdge: anchor('sternEdge', 0, HT, -L2),
      paddleRest: anchor('paddleRest', -0.19, WALL + 0.012, -0.05, -Math.PI / 2, 0),
    };
    this.setPaddle('boat');
    this.setHat('boat');
    this.setRighted(0);
  }

  // ---------------------------------------------------------------------------------------------- poses
  _draft() {
    return HT - this.freeboard;
  }

  /** Passage y of the bottom of the hull afloat at x (aground on the floor if the water is too shallow). */
  _floatBottom(x, t) {
    const bob = Math.sin(t * 1.25 + 0.7) * 0.007 + Math.sin(t * 0.53) * 0.004;
    return Math.max(0, this.water.levelAt(x) - this._draft() + bob);
  }

  setRighted(k) {
    if (!finite(k)) return;
    const prev = this.righted;
    this.righted = clamp(k);
    this.x = RIGHTED.x;
    this.z = RIGHTED.z;
    this.yaw = RIGHTED.ry;
    this.roll = 0;
    this.pitch = 0;
    this.load = 0;
    this.freeboard = BOAT.freeEmpty;
    this._px = this.x;
    this._pz = this.z;
    if (this.bilgeSheet) this.setBilge(0);
    this._poseRighting(this._t);
    // water pouring out of it as it comes over; a slap as it lands
    const dk = this.righted - prev;
    if (dk > 0 && this.righted > 0.3 && this.righted < 0.97 && this.spray) {
      const n = Math.min(40, Math.round(dk * 260));
      _v.set(0, HT * 0.5, 0).applyMatrix4(this.hull.matrixWorld);
      this.parent.worldToLocal(_v);
      for (let i = 0; i < 3; i++) this.spray.emit(_v.x + (i - 1) * 0.55 * Math.sin(this.yaw), _v.y, _v.z + (i - 1) * 0.55 * Math.cos(this.yaw), 0.4 * -Math.cos(this.yaw), 0.3, 0.4 * Math.sin(this.yaw), 0.9, n / 3, 0xb8cac4, 1.6);
    }
    if (prev < 0.94 && this.righted >= 0.94) this.splash(1.4);
  }

  _poseRighting(t) {
    const k = this.righted;
    const F = FOUND;
    // the object sits at RIGHTED, afloat, level in the world
    const yb = this._floatBottom(RIGHTED.x, t);
    this.object.position.set(RIGHTED.x, yb, RIGHTED.z);
    _q.setFromAxisAngle(Y_AXIS, RIGHTED.ry);
    this.object.quaternion.copy(_qTrim).multiply(_q);
    this.object.updateMatrix();
    this.object.updateMatrixWorld(true);
    if (k >= 1) {
      this.hull.matrix.identity();
    } else {
      // the hull's pose in the found frame F (no trim; origin at the found centre on the floor; +X port, +Z bow)
      const s1 = smoothstep(0, 0.55, k);
      const s2 = smoothstep(0.55, 1, k);
      let ang;
      if (k <= 0.55) {
        // up on to its side about the starboard bottom edge P = (-CX, 0)
        const th = (Math.PI / 2) * s1;
        ang = Math.PI + th;
        const c = Math.cos(th);
        const s = Math.sin(th);
        _v.set(-CX + c * CX - s * HT, s * CX + c * HT, 0);
      } else {
        ang = Math.PI * 1.5 + (Math.PI / 2) * s2;
        const c1x = -CX - HT;
        const c1y = CX;
        const ybF = yb; // afloat bottom, floor-relative (F has its origin on the floor)
        _v.set(c1x + (-0.86 - c1x) * s2, c1y + (ybF - c1y) * s2 + Math.sin(Math.PI * s2) * 0.07, 0);
      }
      // askew as found: the stern end up on something, a little rolled; out by the time it is on its side
      const ask = 1 - s1;
      _q.setFromAxisAngle(Z_AXIS, ang);
      _e.set(-0.035 * ask, 0, 0.025 * ask);
      _q2.setFromEuler(_e);
      _q.premultiply(_q2);
      // into the passage frame: F's yaw, the trim coming in as it floats
      _q2.setFromAxisAngle(Y_AXIS, F.ry);
      _q.premultiply(_q2);
      _q2.identity().slerp(_qTrim, s2);
      _q.premultiply(_q2);
      _v.applyAxisAngle(Y_AXIS, F.ry);
      _v.x += F.x;
      _v.z += F.z;
      _m.compose(_v, _q, _s1);
      _mo.copy(this.object.matrix).invert();
      this.hull.matrix.multiplyMatrices(_mo, _m);
    }
    this.hull.matrixWorldNeedsUpdate = true;
    // the folded door: hanging askew off one hinge as found, flat against the port side from k 0.3
    const dk = smoothstep(0, 0.3, k);
    this.door.rotation.set(0, (1 - dk) * 0.16, -((255 + 15 * dk) * Math.PI) / 180, 'ZYX');
    this.door.position.y = HT - (1 - dk) * 0.03;
    // the clothes fade (they sink and drift off) as it comes up
    const ca = 1 - smoothstep(0.04, 0.45, k);
    this.materials.cloth.opacity = ca;
    this.clothes.visible = ca > 0.001;
    this.clothes.position.set(F.x, Math.max(0.004, this.water.levelAt(F.x)) + 0.004, F.z);
    _q.setFromAxisAngle(Y_AXIS, F.ry);
    this.clothes.quaternion.copy(_qTrim).multiply(_q);
    this.collar.visible = k >= 1;
    this.collar.position.y = this._draft();
    this._floorFromHull();
  }

  _floorFromHull() {
    this.hull.updateMatrixWorld(true);
    _v.set(0, WALL, 0).applyMatrix4(this.hull.matrixWorld);
    this.parent.worldToLocal(_v);
    this.floorY = _v.y;
  }

  place(x, z, yaw, opts = {}) {
    if (!finite(x) || !finite(z) || !finite(yaw)) return;
    if (this.righted < 1) this.setRighted(1);
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    if (opts) {
      if (finite(opts.roll)) this.roll = clamp(opts.roll, -0.6, 0.6);
      if (finite(opts.pitch)) this.pitch = clamp(opts.pitch, -0.6, 0.6);
      if (finite(opts.load)) this.load = clamp(opts.load, 0, 2);
    }
    // 0 empty .. 1 the two aboard .. 2 the two and a bilge full of water: the gunwale nearly awash
    const ld = this.load;
    this.freeboard = ld <= 1 ? BOAT.freeEmpty + (BOAT.freeLoaded - BOAT.freeEmpty) * ld : BOAT.freeLoaded - (BOAT.freeLoaded - FREE_SWAMPED) * (ld - 1);
    this._poseAfloat(this._t);
  }

  _poseAfloat(t) {
    const yb = this._floatBottom(this.x, t);
    this.object.position.set(this.x, yb, this.z);
    const rock = Math.sin(t * 0.83 + 1.1) * 0.012;
    const nod = Math.sin(t * 0.61) * 0.007;
    _e.set(this.pitch + nod, this.yaw, -this.roll + rock, 'YXZ');
    _q.setFromEuler(_e);
    this.object.quaternion.copy(_qTrim).multiply(_q);
    this.object.updateMatrix();
    this.collar.position.y = this._draft();
    this.floorY = yb + WALL;
    // (the hull's matrix is set by hand: flag its world matrix, so getWorldPosition on the anchors is right at once)
    this.hull.matrixWorldNeedsUpdate = true;
    if (this.bilgeSheet.visible) this._poseBilge(rock, nod);
  }

  // ---------------------------------------------------------------------------------------------- the bilge, the hat
  setBilge(k) {
    if (!finite(k)) return;
    this.bilge = clamp(k);
    this.bilgeSheet.visible = this.bilge > 0.001;
    this._poseBilge();
  }

  _poseBilge(rock = 0, nod = 0) {
    const s = this.bilgeSheet;
    s.position.y = WALL + 0.02 + 0.2 * this.bilge;
    // it lies level in the world: undo the roll and the pitch of the hull (it runs to the low side)
    _e.set(this.pitch + nod, 0, -this.roll + rock, 'YXZ');
    s.quaternion.setFromEuler(_e).invert();
  }

  setHat(where) {
    if (where !== 'boat' && where !== 'hand' && where !== 'away') return;
    this.hatMode = where;
    const h = this.hat;
    if (where === 'boat') {
      this.hatRest.add(h);
      h.position.set(0, 0, 0);
      h.rotation.set(0, 0, 0);
      h.visible = true;
    } else if (where === 'hand') {
      // detached, at the origin: the level parents it to the hero's hand
      h.removeFromParent();
      this.parent.add(h);
      h.position.set(0, 0, 0);
      h.rotation.set(0, 0, 0);
      h.visible = true;
    } else h.visible = false;
  }

  /** One hatful thrown over the starboard side from the stern. */
  bail(strength = 1) {
    if (!finite(strength)) return;
    const s = clamp(strength, 0, 2);
    if (s <= 0 || !this.spray) return;
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    // starboard in the passage frame: (-cos yaw, 0, sin yaw)
    const ox = this.x - sy * 0.5 - cy * 0.38;
    const oz = this.z - cy * 0.5 + sy * 0.38;
    const oy = this.floorY + 0.55;
    const v = 1.6 + 0.4 * s;
    // a short sheet of water leaving the hat, breaking up into drops as it goes
    for (let i = 0; i < 6; i++) {
      const k = i / 5;
      this.spray.emit(ox - cy * 0.04 * i, oy + 0.02 * k, oz + sy * 0.04 * i, -cy * v * (0.85 + 0.25 * k), 0.9 + 0.5 * k, sy * v * (0.85 + 0.25 * k), 0.1 + 0.22 * k, 12 * s, 0xd2e0dc, 1.2);
    }
    const land = 0.6;
    this._bail.x = this.x - sy * 0.5 - cy * (0.43 + land);
    this._bail.z = this.z - cy * 0.5 + sy * (0.43 + land);
    this._bail.t = 0.38;
    this._bail.s = s;
  }

  // ---------------------------------------------------------------------------------------------- the paddle
  setPaddle(where) {
    if (where !== 'boat' && where !== 'hand' && where !== 'away') return;
    this.paddleMode = where;
    const p = this.paddle;
    if (where === 'boat') {
      this.anchors.paddleRest.add(p);
      p.position.set(0, 0, 0);
      p.rotation.set(0, 0, 0);
      p.visible = true;
    } else if (where === 'hand') {
      if (!p.parent || p.parent === this.anchors.paddleRest) {
        // hand it over where it lies; the level parents / places it from now on
        p.updateMatrixWorld(true);
        const parent = this.parent;
        parent.attach(p);
      }
      p.visible = true;
    } else {
      p.visible = false;
    }
  }

  // ---------------------------------------------------------------------------------------------- water
  wash(speed) {
    if (!finite(speed)) return;
    this._speed = clamp(Math.abs(speed), 0, 3);
  }

  splash(strength) {
    if (!finite(strength)) return;
    const s = clamp(strength, 0, 3);
    if (s <= 0) return;
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    const side = (this._splashSide = -(this._splashSide || 1));
    const x = this.x + cy * side * 0.5;
    const z = this.z - sy * side * 0.5;
    const y = this.water.levelAt(x);
    this.water.ripple(x, z, 0.6 + s * 0.6);
    this.spray?.emit(x, y + 0.02, z, cy * side * 0.4, 0.9 + s * 0.5, -sy * side * 0.4, 0.8 + s * 0.3, 12 + s * 14, 0xc4d4ce, 1.4);
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = finite(time) ? time : this._t + h;
    // a bailed hatful lands on the passage water
    const bl = this._bail;
    if (bl.t > 0) {
      bl.t -= h;
      if (bl.t <= 0) {
        const y = this.water.levelAt(bl.x);
        this.water.ripple(bl.x, bl.z, 0.5 + 0.4 * bl.s);
        this.spray?.emit(bl.x, y + 0.01, bl.z, 0, 0.75 + 0.3 * bl.s, 0, 0.55, 10 * bl.s, 0xbccdc7, 0.9);
      }
    }
    if (this.righted < 1) {
      this._poseRighting(this._t);
      return;
    }
    this._poseAfloat(this._t);
    // the wake: rings off the stern and the bow as it moves
    const moved = Math.hypot(this.x - this._px, this.z - this._pz);
    this._px = this.x;
    this._pz = this.z;
    const sp = this._speed;
    if (moved < 0.5) {
      this._trail += moved;
      this._bowTrail += moved;
    }
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    if (sp > 0.06 && this._trail > 0.34) {
      this._trail = 0;
      this.water.ripple(this.x - sy * (L2 + 0.1), this.z - cy * (L2 + 0.1), 0.35 + Math.min(1, sp) * 0.6);
    }
    if (sp > 0.12 && this._bowTrail > 0.55) {
      this._bowTrail = 0;
      this.water.ripple(this.x + sy * (L2 - 0.1), this.z + cy * (L2 - 0.1), 0.3 + Math.min(1, sp) * 0.5);
    }
    if (sp > 0.45 && this.spray && Math.sin(this._t * 23.0) > 0.6) {
      const bx = this.x + sy * L2;
      const bz = this.z + cy * L2;
      this.spray.emit(bx, this.water.levelAt(bx) + 0.02, bz, sy * sp * 0.5, 0.35, cy * sp * 0.5, 0.35, 2, 0xb8c8c2, 0.8);
    }
    // the collar: a bright line where the water meets the hull, foam by speed
    this.materials.foam.opacity = 0.32 + Math.min(1, sp / 0.8) * 0.55;
    this.foamTex.offset.x = (this.foamTex.offset.x + h * (0.04 + sp * 0.5)) % 1;
  }

  dispose() {
    this.object.removeFromParent();
    this.clothes.removeFromParent();
    this.paddle.removeFromParent();
    this.hat.removeFromParent();
    this.bilgeSheet.geometry.dispose();
    for (const m of this.meshes) m.geometry.dispose();
    this.collar.geometry.dispose();
    this.clothes.geometry.dispose();
    this.mask.geometry.dispose();
    this.maskMaterial.dispose();
    for (const m of Object.values(this.materials)) m.dispose();
    this.foamTex.dispose();
    void _v2;
  }
}
