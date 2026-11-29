// Furniture and fixed dressing of stateroom C-47, each piece inside its CABIN.furniture / CABIN.bed footprint.
// Static pieces go into the room batch; the desk chair and the sea painting are built in their own local frames
// (they move between states / on jolts) and returned to Cabin.js.

import * as THREE from 'three';
import { CABIN, WARDROBE_POSE } from '../../../config.js';
import { atlasRect } from '../paint.js';
import { TINT, coatHookXs } from './room.js';

const { halfX: HX, halfZ: HZ, bed: BED, furniture: F } = CABIN;
const A = (name) => atlasRect(name);

/** Box given by corners, transformed by matrix `m` (for rotated pieces). uv scaled to roughly world density. */
function obox(b, key, m, x0, y0, z0, x1, y1, z1, o = {}) {
  const sx = x1 - x0;
  const sy = y1 - y0;
  const sz = z1 - z0;
  const g = new THREE.BoxGeometry(sx, sy, sz);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const tile = o.tile || 0.5;
  b.geo(key, g, { ...o, matrix: m, uv: o.rect ? undefined : [Math.max(sx, sz) / tile, Math.max(sy, sz) / tile] });
}

function knob(b, x, y, z, r = 0.014, tint = TINT.brass) {
  b.geo('metal', new THREE.SphereGeometry(r, 8, 6), { at: [x, y, z], tint });
}

// ------------------------------------------------------------------------------------------ bed

function buildBed(b) {
  const x0 = BED.minX + 0.03; // foot posts
  const x1 = BED.maxX - 0.03; // head posts
  const z0 = BED.minZ + 0.03;
  const z1 = BED.maxZ - 0.03;
  const top = BED.mattressTopY;
  const brass = { tint: TINT.brass, seg: 8 };
  // posts with ball finials and casters
  for (const [x, h] of [
    [x0, 0.86],
    [x1, 1.16],
  ]) {
    for (const z of [z0, z1]) {
      b.cyl('metal', 0.022, [x, 0.03, z], [x, h, z], brass);
      knob(b, x, h + 0.02, z, 0.033);
      b.geo('metal', new THREE.CylinderGeometry(0.03, 0.03, 0.03, 8), { at: [x, 0.42, z], tint: TINT.brass });
      b.geo('metal', new THREE.SphereGeometry(0.025, 6, 4), { at: [x, 0.025, z], tint: TINT.iron });
    }
  }
  // head and foot rails with spindles
  for (const [x, yLo, yHi, n] of [
    [x1, top + 0.05, 1.12, 7],
    [x0, 0.5, 0.82, 5],
  ]) {
    b.cyl('metal', 0.016, [x, yHi, z0], [x, yHi, z1], brass);
    b.cyl('metal', 0.014, [x, yLo, z0], [x, yLo, z1], brass);
    for (let i = 1; i <= n; i++) {
      const z = z0 + ((z1 - z0) * i) / (n + 1);
      b.cyl('metal', 0.009, [x, yLo, z], [x, yHi, z], { tint: TINT.brass, seg: 6 });
    }
  }
  // iron side rails and spring frame
  for (const z of [z0, z1]) b.box('paint', x0, 0.33, z - 0.012, x1, 0.4, z + 0.012, { tint: TINT.iron });
  b.box('paint', x0 + 0.02, 0.36, z0, x1 - 0.02, 0.42, z1, { tint: 0x3a3836, skip: 'py' });
  // mattress, sheet (its top is the lying surface, exactly at mattressTopY) and the drop of the sheet
  b.box('cloth', BED.minX + 0.05, 0.42, BED.minZ + 0.035, BED.maxX - 0.05, top - 0.02, BED.maxZ - 0.035, { uv: 0.35, tint: TINT.ticking, grad: [0.75, 1] });
  b.box('cloth', BED.minX + 0.05, top - 0.02, BED.minZ + 0.025, BED.maxX - 0.05, top, BED.maxZ - 0.025, { uv: 0.4, tint: TINT.linen, skip: 'ny' });
  b.quad('cloth', '-z', (BED.minX + BED.maxX) / 2, top - 0.1, BED.minZ + 0.022, BED.maxX - BED.minX - 0.1, 0.18, { uv: 0.4, tint: 0xe8e2d2, seg: [8, 2] });
  // pillow
  const pillow = new THREE.SphereGeometry(1, 16, 8);
  b.geo('cloth', pillow, { at: [BED.pillowX, top + 0.064, (BED.minZ + BED.maxZ) / 2], scale: [0.2, 0.066, 0.3], tint: TINT.linen, uv: [2, 1] });
  // blanket thrown back over the foot rail, one corner trailing down the room side
  const zm = (z0 + z1) / 2;
  const roll = new THREE.CylinderGeometry(0.05, 0.05, z1 - z0 - 0.04, 12);
  roll.rotateX(Math.PI / 2);
  b.geo('cloth', roll, { at: [BED.minX + 0.0, 0.85, zm], scale: [1.7, 0.75, 1], tint: TINT.blanket, uv: [3, 2] });
  const roll2 = new THREE.CylinderGeometry(0.035, 0.035, z1 - z0 - 0.2, 10);
  roll2.rotateX(Math.PI / 2);
  b.geo('cloth', roll2, { at: [BED.minX + 0.06, 0.895, zm + 0.04], scale: [1.6, 0.7, 1], tint: 0x46557a, uv: [3, 2] });
  b.box('cloth', BED.minX - 0.085, 0.28, z0 + 0.04, BED.minX - 0.06, 0.84, z1 - 0.04, { uv: 0.3, tint: TINT.blanket, grad: [0.65, 1] });
  // one corner trailing down the room side of the mattress
  b.box('cloth', BED.minX + 0.03, 0.3, BED.minZ + 0.008, BED.minX + 0.32, top + 0.006, BED.minZ + 0.026, { uv: 0.3, tint: TINT.blanket, grad: [0.65, 1] });
  // a darker stripe woven along the hem
  b.box('cloth', BED.minX - 0.088, 0.33, z0 + 0.04, BED.minX - 0.084, 0.38, z1 - 0.04, { uv: 0.3, tint: 0x8a3a30 });
  b.box('cloth', BED.minX + 0.03, 0.33, BED.minZ + 0.004, BED.minX + 0.32, 0.38, BED.minZ + 0.008, { uv: 0.3, tint: 0x8a3a30 });
}

// ------------------------------------------------------------------------------------------ wardrobe

// The wardrobe's two doors: [z0, z1] of each leaf. The aft one (index 0, panelled) is a real leaf that opens: it
// has swollen shut and the lifebelt hangs behind it (chapter 1, beat 3). The forward one carries the mirror.
const WD = (() => {
  const w = F.wardrobe;
  const fx = w.minX;
  const zm = (w.minZ + w.maxZ) / 2;
  const y0 = 0.38;
  const y1 = 1.88;
  const z0 = w.minZ + 0.03;
  const z1 = zm - 0.006;
  return {
    fx,
    zm,
    y0,
    y1,
    stile: 0.065,
    doors: [
      [z0, z1],
      [zm + 0.006, w.maxZ - 0.03],
    ],
    // the cupboard behind the aft door
    cavity: { x0: fx + 0.03, x1: w.maxX - 0.03, y0: 0.42, y1: 1.84, z0: w.minZ + 0.05, z1: zm - 0.035 },
  };
})();

/**
 * Where the opening wardrobe door is and how to work it, cabin-local. `hinge` is the leaf's pivot (its aft edge),
 * `handle` the knob, `stand` where the hero stands to pull it (facing the wardrobe, +X), `hook` where the lifebelt
 * hangs inside.
 */
export const WARDROBE_DOOR = {
  hinge: { x: WD.fx + 0.022, z: WD.doors[0][0] },
  width: WD.doors[0][1] - WD.doors[0][0],
  maxOpen: 1.62, // radians: swung back toward the corridor wall, clear of the cupboard
  handle: { x: WD.fx, y: WARDROBE_POSE.knobY, z: WD.doors[0][1] - 0.04 },
  // config WARDROBE_POSE: the knob half a metre ahead of the hero and a hand's breadth to the left (the hero faces
  // +X, so "left" is -Z), which also keeps the hero clear of the arc the leaf swings through
  stand: { x: WD.fx - WARDROBE_POSE.knobZ, z: WD.doors[0][1] - 0.04 + WARDROBE_POSE.knobX, ry: Math.PI / 2 },
  hook: { x: (WD.cavity.x0 + WD.cavity.x1) / 2 - 0.04, y: WARDROBE_POSE.hookY, z: (WD.cavity.z0 + WD.cavity.z1) / 2 },
};

/**
 * The opening leaf in its own frame: origin on the hinge line at the floor, the leaf running along +Z, its face
 * toward -X (the room). Rotate the group about Y by a negative angle to swing it out into the room.
 */
export function buildWardrobeLeaf(b) {
  const { y0, y1, stile: s } = WD;
  const wz = WARDROBE_DOOR.width;
  const x0 = -0.01;
  const x1 = 0.01;
  const fr = { uv: 0.5, rot: true };
  b.box('varnish', x0, y0, 0, x1, y1, s, fr);
  b.box('varnish', x0, y0, wz - s, x1, y1, wz, fr);
  b.box('varnish', x0, y1 - s, s, x1, y1, wz - s, { uv: 0.5 });
  b.box('varnish', x0, y0, s, x1, y0 + s * 1.4, wz - s, { uv: 0.5 });
  b.box('varnish', x0 + 0.006, y0 + s * 1.4, s, x1 - 0.002, y1 - s, wz - s, { uv: 0.5, rot: true, tint: 0xa08070 });
  b.box('varnish', x0 + 0.002, y0 + s * 1.4 + 0.04, s + 0.04, x0 + 0.008, y1 - s - 0.04, wz - s - 0.04, { uv: 0.5, rot: true, tint: 0xd0b0a0 });
  const kz = wz - 0.04;
  knob(b, x0 - 0.012, WARDROBE_POSE.knobY, kz, 0.016);
  b.box('metal', x0 - 0.004, 1.1, kz - 0.008, x0, 1.14, kz + 0.008, { tint: TINT.brass });
  // two small hinges on the edge
  for (const y of [0.6, 1.66]) b.cyl('metal', 0.007, [x0 - 0.002, y - 0.03, 0.004], [x0 - 0.002, y + 0.03, 0.004], { tint: TINT.brass, seg: 6 });
}

/**
 * The lifebelt as it hangs in the wardrobe, in its own frame: origin at the hook, hanging down, its front toward -X.
 * A 1950s pattern: two slabs of cork blocks in cream canvas (front and back) joined over the shoulders, with tapes.
 */
export function buildWardrobeLifebelt(b) {
  const cover = { uv: 'fit', rect: A('lifebelt') };
  const slab = (x, tilt) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, -0.36, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, tilt)), new THREE.Vector3(1, 1, 1));
    // four cork blocks, a seam between each
    for (let i = 0; i < 4; i++) {
      const y = -0.19 + i * 0.098;
      obox(b, 'atlas', m, -0.035, y, -0.15, 0.035, y + 0.09, 0.15, { rect: A('lifebelt') });
    }
  };
  slab(-0.045, 0.05);
  slab(0.05, -0.04);
  // shoulder straps over the hook, and the tapes hanging loose
  for (const z of [-0.09, 0.09]) {
    b.box('atlas', -0.07, -0.19, z - 0.022, 0.075, -0.165, z + 0.022, cover);
    b.box('atlas', -0.012, -0.17, z - 0.02, 0.012, 0, z + 0.02, cover);
  }
  for (const z of [-0.16, 0.16]) b.box('cloth', -0.088, -0.62, z - 0.012, -0.082, -0.3, z + 0.012, { uv: 0.2, tint: 0xd8cca8 });
  b.cyl('metal', 0.006, [0, 0.03, -0.12], [0, 0.03, 0.12], { tint: TINT.brass, seg: 6 });
}

function buildWardrobe(b) {
  const w = F.wardrobe;
  const fx = w.minX; // front face
  const c = WD.cavity;
  const inside = { uv: 0.5, tint: 0x7a6252 };
  b.box('varnish', fx + 0.01, 0, w.minZ + 0.01, w.maxX, 0.1, w.maxZ - 0.01, { uv: 0.5, tint: TINT.woodDark, skip: 'ny' });
  // the carcase: solid behind the mirrored door, a cupboard (floor, top, back and aft side) behind the opening one
  b.box('varnish', fx + 0.03, 0.1, c.z1, w.maxX, 1.9, w.maxZ - 0.02, { uv: 0.5 });
  b.box('varnish', fx + 0.03, 0.1, w.minZ + 0.02, w.maxX, c.y0, c.z1, inside);
  b.box('varnish', fx + 0.03, c.y1, w.minZ + 0.02, w.maxX, 1.9, c.z1, inside);
  b.box('varnish', c.x1, c.y0, w.minZ + 0.02, w.maxX, c.y1, c.z1, { ...inside, grad: [0.55, 0.8] });
  b.box('varnish', fx + 0.03, c.y0, w.minZ + 0.02, c.x1, c.y1, c.z0, { ...inside, grad: [0.6, 0.85] });
  // inside it: the rail, and a dark overcoat and a jacket pushed to the forward end, clear of the lifebelt
  b.cyl('metal', 0.009, [(c.x0 + c.x1) / 2, 1.74, c.z0], [(c.x0 + c.x1) / 2, 1.74, c.z1], { tint: TINT.brass, seg: 6 });
  b.box('cloth', c.x0 + 0.06, 0.62, c.z1 - 0.1, c.x1 - 0.05, 1.68, c.z1 - 0.045, { uv: 0.4, tint: 0x2a2c34, grad: [0.7, 1] });
  b.box('cloth', c.x0 + 0.08, 0.95, c.z1 - 0.17, c.x1 - 0.06, 1.68, c.z1 - 0.115, { uv: 0.4, tint: 0x5a4a3a, grad: [0.7, 1] });
  b.box('varnish', fx, 1.9, w.minZ, w.maxX, 1.96, w.maxZ, { uv: 0.5, tint: TINT.woodDark });
  b.box('varnish', fx - 0.012, 1.96, w.minZ - 0.012, w.maxX, w.height, w.maxZ + 0.012, { uv: 0.5 });
  // drawer across the base
  b.box('varnish', fx + 0.012, 0.12, w.minZ + 0.03, fx + 0.03, 0.36, w.maxZ - 0.03, { uv: 0.5 });
  for (const z of [w.minZ + 0.3, w.maxZ - 0.3]) {
    b.cyl('metal', 0.008, [fx + 0.0, 0.24, z - 0.06], [fx + 0.0, 0.24, z + 0.06], { tint: TINT.brass, seg: 6 });
    b.box('metal', fx + 0.0, 0.225, z - 0.07, fx + 0.012, 0.255, z - 0.055, { tint: TINT.brass });
    b.box('metal', fx + 0.0, 0.225, z + 0.055, fx + 0.012, 0.255, z + 0.07, { tint: TINT.brass });
  }
  // the mirrored door (forward). The panelled one (aft) is the opening leaf: buildWardrobeLeaf, hung by Cabin.js
  {
    const [z0, z1] = WD.doors[1];
    const { y0, y1, stile: s } = WD;
    const fr = { uv: 0.5, rot: true };
    b.box('varnish', fx + 0.012, y0, z0, fx + 0.032, y1, z0 + s, fr);
    b.box('varnish', fx + 0.012, y0, z1 - s, fx + 0.032, y1, z1, fr);
    b.box('varnish', fx + 0.012, y1 - s, z0 + s, fx + 0.032, y1, z1 - s, { uv: 0.5 });
    b.box('varnish', fx + 0.012, y0, z0 + s, fx + 0.032, y0 + s * 1.4, z1 - s, { uv: 0.5 });
    b.quad('mirror', '-x', fx + 0.026, (y0 + s * 1.4 + y1 - s) / 2, (z0 + z1) / 2, z1 - z0 - s * 2, y1 - s - (y0 + s * 1.4));
    const kz = z0 + 0.04;
    knob(b, fx + 0.0, 1.06, kz, 0.016);
    b.box('metal', fx + 0.008, 1.1, kz - 0.008, fx + 0.012, 1.14, kz + 0.008, { tint: TINT.brass });
    // the post between the two doors
    b.box('varnish', fx + 0.012, y0, WD.doors[0][1], fx + 0.03, y1, z0, { uv: 0.5, rot: true, tint: TINT.woodDark });
  }
  // the box of life belts on top
  const lx0 = fx + 0.07;
  const lz0 = w.minZ + 0.2;
  const lz1 = w.maxZ - 0.22;
  b.box('paint', lx0, w.height, lz0, w.maxX - 0.03, w.height + 0.24, lz1, { uv: 0.4, tint: 0xece6d4, skip: 'ny', grad: [0.8, 1] });
  b.quad('atlas', '-x', lx0 - 0.001, w.height + 0.12, (lz0 + lz1) / 2, 0.6, 0.225, { rect: A('lifebelts') });
  for (const z of [lz0, lz1]) b.box('wood', lx0 - 0.008, w.height, z - 0.03, lx0, w.height + 0.24, z + (z === lz0 ? 0.03 : -0.0), { uv: 0.4, rot: true, tint: 0xc09a70 });
  b.box('paint', lx0 - 0.004, w.height + 0.24, lz0 - 0.005, w.maxX - 0.025, w.height + 0.255, lz1 + 0.005, { uv: 0.4, tint: 0xddd6c0 });
  b.cyl('cloth', 0.012, [lx0 - 0.02, w.height + 0.16, lz0 + 0.12], [lx0 - 0.02, w.height + 0.16, lz0 + 0.24], { tint: 0xb8a070, seg: 5 });
}

// ------------------------------------------------------------------------------------------ nightstand

function buildNightstand(b) {
  const n = F.nightstand;
  const fx = n.minX;
  b.box('varnish', fx + 0.01, 0, n.minZ + 0.01, n.maxX, 0.05, n.maxZ - 0.01, { uv: 0.5, tint: TINT.woodDark, skip: 'ny' });
  b.box('varnish', fx + 0.02, 0.05, n.minZ + 0.02, n.maxX, 0.565, n.maxZ - 0.02, { uv: 0.5 });
  b.box('varnish', fx - 0.005, 0.565, n.minZ - 0.005, n.maxX, n.height, n.maxZ + 0.005, { uv: 0.5, grad: [0.8, 1.05] });
  b.box('varnish', fx + 0.005, 0.44, n.minZ + 0.04, fx + 0.02, 0.545, n.maxZ - 0.04, { uv: 0.5 });
  b.box('varnish', fx + 0.005, 0.07, n.minZ + 0.04, fx + 0.02, 0.42, n.maxZ - 0.04, { uv: 0.5, rot: true });
  b.box('varnish', fx + 0.002, 0.11, n.minZ + 0.08, fx + 0.008, 0.38, n.maxZ - 0.08, { uv: 0.5, rot: true, tint: 0xa88878 });
  knob(b, fx - 0.005, 0.492, (n.minZ + n.maxZ) / 2, 0.013);
  knob(b, fx - 0.005, 0.25, n.maxZ - 0.08, 0.012);
  const top = n.height;
  // brass lamp base and stem (the shade is a glowing mesh made by the lights)
  const lp = nightLampPos();
  b.lathe(
    'metal',
    [
      [0.065, 0],
      [0.066, 0.012],
      [0.045, 0.028],
      [0.018, 0.045],
      [0.011, 0.07],
      [0.011, 0.27],
      [0.02, 0.28],
      [0.016, 0.3],
    ],
    { at: [lp.x, top, lp.z], seg: 14, tint: TINT.brass },
  );
  // travel alarm clock reading 11:55, facing into the room
  const cz = n.maxZ - 0.12;
  const cx = fx + 0.12;
  b.geo('metal', new THREE.CylinderGeometry(0.05, 0.05, 0.035, 16), { at: [cx, top + 0.06, cz], rot: [0, 0, Math.PI / 2], tint: TINT.brass });
  b.quad('atlas', '-x', cx - 0.0185, top + 0.06, cz, 0.088, 0.088, { rect: A('clock') });
  for (const dz of [-0.03, 0.03]) {
    b.geo('metal', new THREE.SphereGeometry(0.022, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), { at: [cx, top + 0.11, cz + dz], tint: TINT.brass });
    b.cyl('metal', 0.004, [cx, top + 0.005, cz + dz * 1.3], [cx, top + 0.03, cz + dz * 1.1], { tint: TINT.brass, seg: 4 });
  }
  b.geo('metal', new THREE.TorusGeometry(0.03, 0.004, 4, 10, Math.PI), { at: [cx, top + 0.115, cz], rot: [0, Math.PI / 2, 0], tint: TINT.brass });
  // a tumbler of water
  b.geo('metal', new THREE.CylinderGeometry(0.026, 0.022, 0.06, 10), { at: [n.maxX - 0.08, top + 0.03, n.minZ + 0.26], tint: 0x6f8a90 });
  b.geo('metal', new THREE.CylinderGeometry(0.03, 0.025, 0.002, 10), { at: [n.maxX - 0.08, top + 0.001, n.minZ + 0.26], tint: 0x506468 });
  // two books stacked under the lamp
  b.box('atlas', fx + 0.06, top, n.minZ + 0.03, fx + 0.22, top + 0.03, n.minZ + 0.16, { uv: 'fit', rect: A('book2') });
}

export function nightLampPos() {
  const n = F.nightstand;
  return { x: n.maxX - 0.15, y: n.height + 0.33, z: n.minZ + 0.13 };
}

// ------------------------------------------------------------------------------------------ desk

function buildDesk(b) {
  const d = F.desk;
  const fx = d.maxX; // front faces +X
  const top = d.height;
  b.box('varnish', d.minX, top - 0.03, d.minZ, fx, top, d.maxZ, { uv: 0.5, grad: [0.75, 1.05] });
  b.box('varnish', fx - 0.012, top - 0.045, d.minZ, fx + 0.005, top - 0.03, d.maxZ, { uv: 0.5, tint: TINT.woodDark });
  // drawer pedestal (aft end) and two legs at the forward end
  const pz = d.minZ + 0.46;
  b.box('varnish', d.minX + 0.01, 0, d.minZ + 0.02, fx - 0.02, top - 0.03, pz, { uv: 0.5, rot: true });
  for (const [y0, y1] of [
    [0.05, 0.25],
    [0.27, 0.47],
    [0.49, 0.69],
  ]) {
    b.box('varnish', fx - 0.022, y0, d.minZ + 0.04, fx - 0.005, y1, pz - 0.02, { uv: 0.5 });
    b.cyl('metal', 0.007, [fx, (y0 + y1) / 2, d.minZ + 0.17], [fx, (y0 + y1) / 2, d.minZ + 0.29], { tint: TINT.brass, seg: 6 });
    for (const z of [d.minZ + 0.16, d.minZ + 0.3]) b.box('metal', fx - 0.006, (y0 + y1) / 2 - 0.012, z - 0.008, fx + 0.002, (y0 + y1) / 2 + 0.012, z + 0.008, { tint: TINT.brass });
  }
  for (const x of [d.minX + 0.04, fx - 0.04]) b.box('varnish', x - 0.028, 0, d.maxZ - 0.07, x + 0.028, top - 0.03, d.maxZ - 0.014, { uv: 0.5, rot: true });
  b.box('varnish', d.minX + 0.02, top - 0.13, pz, fx - 0.02, top - 0.03, d.maxZ - 0.02, { uv: 0.5 });
  b.box('varnish', d.minX, 0.3, pz, d.minX + 0.02, top - 0.03, d.maxZ - 0.02, { uv: 0.5, tint: TINT.woodDark });
  b.cyl('metal', 0.006, [fx - 0.0, top - 0.08, 0.05], [fx - 0.0, top - 0.08, 0.15], { tint: TINT.brass, seg: 6 });
  // gallery with pigeonholes at the back
  const gx = d.minX + 0.12;
  b.box('varnish', d.minX, top, d.minZ, d.minX + 0.02, top + 0.24, d.maxZ, { uv: 0.5 });
  b.box('varnish', d.minX, top + 0.17, d.minZ, gx, top + 0.19, d.maxZ, { uv: 0.5 });
  for (const z of [d.minZ, d.minZ + 0.42, d.maxZ - 0.5, d.maxZ - 0.02]) b.box('varnish', d.minX, top, z, gx, top + 0.24, z + 0.02, { uv: 0.5, rot: true });
  b.box('atlas', d.minX + 0.03, top, d.minZ + 0.05, d.minX + 0.04, top + 0.14, d.minZ + 0.3, { uv: 'fit', rect: A('envelope') });
  b.box('atlas', d.minX + 0.05, top, d.minZ + 0.1, d.minX + 0.058, top + 0.12, d.minZ + 0.33, { uv: 'fit', rect: A('letter') });
  b.box('atlas', d.minX + 0.03, top, d.maxZ - 0.42, d.minX + 0.04, top + 0.15, d.maxZ - 0.2, { uv: 'fit', rect: A('envelope') });
  for (let i = 0; i < 4; i++) {
    const z = d.maxZ - 0.48 + i * 0.07;
    b.box('atlas', d.minX + 0.025, top + 0.192, z, d.minX + 0.11, top + 0.26 + (i % 2) * 0.02, z + 0.05, { uv: 'fit', rect: A(['book', 'book2', 'book3', 'book'][i]) });
  }
  // blotter, a stray letter, inkwell and pen, framed photograph
  b.quad('atlas', '+y', -2.2, top + 0.0015, -0.12, 0.5, 0.34, { rect: A('blotter'), spin: Math.PI / 2 });
  b.quad('atlas', '+y', -2.12, top + 0.003, 0.24, 0.16, 0.21, { rect: A('letter2'), spin: 0.35 });
  const ik = [-2.32, top, 0.2];
  b.box('metal', ik[0] - 0.03, top, ik[2] - 0.03, ik[0] + 0.03, top + 0.045, ik[2] + 0.03, { tint: 0x2a3a48 });
  b.geo('metal', new THREE.CylinderGeometry(0.018, 0.02, 0.02, 10), { at: [ik[0], top + 0.055, ik[2]], tint: TINT.brass });
  b.box('metal', -2.28, top, 0.04, -2.12, top + 0.012, 0.1, { tint: TINT.brass });
  b.cyl('metal', 0.005, [-2.27, top + 0.016, 0.07], [-2.13, top + 0.02, 0.06], { tint: 0x1a1410, seg: 5 });
  // (the framed photograph stands here too: buildDeskPhoto, its own object because the hero can take it)
}

/** Where the framed photograph stands on the desk, cabin-local. */
export const DESK_PHOTO = { x: -2.4, y: F.desk.height + 0.085, z: 0.43 };

/** The framed photograph in its own frame: origin at the middle of the frame, the picture facing +X. */
export function buildDeskPhoto(b) {
  const lean = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, 0.35, -0.2, 'YXZ'));
  obox(b, 'varnish', lean, -0.01, -0.09, -0.07, 0.006, 0.09, 0.07, { tint: TINT.gilt });
  const pg = new THREE.PlaneGeometry(0.1, 0.14);
  pg.rotateY(Math.PI / 2);
  pg.translate(0.0065, 0, 0);
  b.geo('atlas', pg, { matrix: lean, rect: A('photo') });
  obox(b, 'varnish', lean, -0.06, -0.09, -0.01, -0.01, -0.08, 0.01, { tint: TINT.gilt });
}

// ------------------------------------------------------------------------------------------ armchair

function buildArmchair(b) {
  const f = F.armchair;
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3((f.minX + f.maxX) / 2, 0, (f.minZ + f.maxZ) / 2),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (25 * Math.PI) / 180),
    new THREE.Vector3(1, 1, 1),
  );
  const cloth = { tint: TINT.green, tile: 0.3 };
  obox(b, 'cloth', m, -0.3, 0.08, -0.3, 0.3, 0.4, 0.3, { ...cloth, grad: [0.65, 1] });
  obox(b, 'cloth', m, -0.19, 0.4, -0.2, 0.3, 0.49, 0.2, { tint: 0x54705c, tile: 0.3 });
  obox(b, 'cloth', m, -0.3, 0.4, -0.3, -0.18, 0.9, 0.3, { ...cloth, grad: [0.75, 1.05] });
  for (const s of [-1, 1]) {
    obox(b, 'cloth', m, -0.3, 0.4, s * 0.3 - 0.06, 0.29, 0.62, s * 0.3 + 0.06 - s * 0.12, { ...cloth, grad: [0.8, 1] });
    const roll = new THREE.CylinderGeometry(0.06, 0.06, 0.6, 10);
    roll.rotateZ(Math.PI / 2);
    roll.translate(0, 0.63, s * 0.245);
    b.geo('cloth', roll, { matrix: m, tint: 0x4a6652, uv: [2, 1] });
  }
  const back = new THREE.CylinderGeometry(0.07, 0.07, 0.6, 10);
  back.rotateX(Math.PI / 2);
  back.translate(-0.24, 0.9, 0);
  b.geo('cloth', back, { matrix: m, tint: 0x4a6652, uv: [2, 1] });
  for (const [x, z] of [
    [-0.25, -0.25],
    [0.25, -0.25],
    [-0.25, 0.25],
    [0.25, 0.25],
  ]) {
    const leg = new THREE.CylinderGeometry(0.025, 0.018, 0.08, 8);
    leg.translate(x, 0.04, z);
    b.geo('varnish', leg, { matrix: m, tint: TINT.woodDark });
  }
}

// ------------------------------------------------------------------------------------------ steamer trunk

function buildTrunk(b) {
  const t = F.trunk;
  const x0 = t.minX + 0.02;
  const x1 = t.maxX - 0.02;
  const z0 = t.minZ + 0.02;
  const z1 = t.maxZ - 0.02;
  const lidY = 0.415;
  b.box('atlas', x0, 0.025, z0, x1, lidY, z1, { uv: 'fit', rect: A('canvas'), skip: 'ny', grad: [0.75, 1] });
  b.box('atlas', x0 - 0.01, lidY, z0 - 0.01, x1 + 0.01, t.height - 0.01, z1 + 0.01, { uv: 'fit', rect: A('canvas'), tint: 0xd8ccb8 });
  b.box('wood', x0, 0, z0 + 0.03, x1, 0.025, z0 + 0.07, { uv: 0.4, tint: TINT.woodDark });
  b.box('wood', x0, 0, z1 - 0.07, x1, 0.025, z1 - 0.03, { uv: 0.4, tint: TINT.woodDark });
  // hardwood slats
  for (const x of [x0 + 0.02, (x0 + x1) / 2, x1 - 0.02]) {
    b.box('wood', x - 0.025, 0.025, z0 - 0.012, x + 0.025, lidY - 0.01, z0, { uv: 0.4, rot: true, tint: 0xc8a078 });
    b.box('wood', x - 0.025, t.height - 0.01, z0 - 0.012, x + 0.025, t.height + 0.002, z1 + 0.012, { uv: 0.4, rot: true, tint: 0xc8a078 });
  }
  b.box('wood', x0, 0.2, z0 - 0.014, x1, 0.24, z0 - 0.002, { uv: 0.4, tint: 0xc8a078 });
  // leather straps with buckles
  for (const x of [x0 + 0.18, x1 - 0.18]) {
    b.box('atlas', x - 0.022, t.height + 0.002, z0 - 0.016, x + 0.022, t.height + 0.012, z1 + 0.016, { uv: 'fit', rect: A('leather') });
    b.box('atlas', x - 0.022, 0.26, z0 - 0.018, x + 0.022, t.height + 0.012, z0 - 0.012, { uv: 'fit', rect: A('leather') });
    b.box('metal', x - 0.026, 0.3, z0 - 0.024, x + 0.026, 0.34, z0 - 0.016, { tint: TINT.brass });
  }
  // brass corners, lock and side handles
  for (const x of [x0 - 0.012, x1 - 0.028]) {
    for (const z of [z0 - 0.012, z1 - 0.028]) {
      for (const y of [0.025, t.height - 0.05]) b.box('metal', x, y, z, x + 0.04, y + 0.04, z + 0.04, { tint: TINT.brass });
    }
  }
  b.box('metal', (x0 + x1) / 2 - 0.04, lidY - 0.05, z0 - 0.02, (x0 + x1) / 2 + 0.04, lidY + 0.03, z0 - 0.008, { tint: TINT.brass });
  for (const x of [x0 - 0.02, x1 + 0.005]) b.box('atlas', x, 0.3, (z0 + z1) / 2 - 0.08, x + 0.015, 0.33, (z0 + z1) / 2 + 0.08, { uv: 'fit', rect: A('leather') });
  // travel labels
  b.quad('atlas', '-z', x0 + 0.15, 0.31, z0 - 0.0145, 0.13, 0.083, { rect: A('label1'), spin: 0.12 });
  b.quad('atlas', '-z', x1 - 0.1, 0.12, z0 - 0.0145, 0.13, 0.083, { rect: A('label2'), spin: -0.08 });
  b.quad('atlas', '+y', x1 - 0.12, t.height + 0.0025, z1 - 0.15, 0.12, 0.077, { rect: A('label4'), spin: 0.5 });
  b.quad('atlas', '+x', x1 + 0.0105, 0.18, (z0 + z1) / 2, 0.12, 0.077, { rect: A('label3'), spin: 0.1 });
}

// ------------------------------------------------------------------------------------------ washstand

function buildWashstand(b) {
  const w = F.washstand;
  const fz = w.maxZ; // front faces +Z
  b.box('varnish', w.minX + 0.01, 0, w.minZ, w.maxX - 0.01, 0.06, fz - 0.01, { uv: 0.5, tint: TINT.woodDark, skip: 'ny' });
  b.box('varnish', w.minX + 0.02, 0.06, w.minZ, w.maxX - 0.02, 0.8, fz - 0.025, { uv: 0.5 });
  const xm = (w.minX + w.maxX) / 2;
  for (const [x0, x1] of [
    [w.minX + 0.04, xm - 0.005],
    [xm + 0.005, w.maxX - 0.04],
  ]) {
    b.box('varnish', x0, 0.09, fz - 0.025, x1, 0.77, fz - 0.01, { uv: 0.5, rot: true });
    b.box('varnish', x0 + 0.05, 0.15, fz - 0.012, x1 - 0.05, 0.71, fz - 0.006, { uv: 0.5, rot: true, tint: 0xb89888 });
  }
  knob(b, xm - 0.04, 0.6, fz, 0.012);
  knob(b, xm + 0.04, 0.6, fz, 0.012);
  // marble top and splashback
  b.box('atlas', w.minX - 0.01, 0.8, w.minZ - 0.01, w.maxX + 0.01, w.height - 0.005, fz + 0.01, { uv: 'fit', rect: A('marble') });
  b.box('atlas', w.minX - 0.01, w.height - 0.005, w.minZ - 0.03, w.maxX + 0.01, 1.08, w.minZ + 0.015, { uv: 'fit', rect: A('marble') });
  // porcelain basin and jug (shiny: metal material tinted white)
  const bx = xm;
  const bz = (w.minZ + fz) / 2 + 0.02;
  const top = w.height - 0.005;
  b.lathe(
    'metal',
    [
      [0.001, top + 0.008],
      [0.09, top + 0.01],
      [0.15, top + 0.035],
      [0.175, top + 0.07],
      [0.185, top + 0.08],
      [0.17, top + 0.078],
      [0.14, top + 0.05],
      [0.08, top + 0.03],
      [0.001, top + 0.027],
    ],
    { at: [bx, 0, bz], seg: 18, tint: 0xf4f2ea },
  );
  b.lathe(
    'metal',
    [
      [0.001, top + 0.027],
      [0.06, top + 0.028],
      [0.075, top + 0.06],
      [0.072, top + 0.15],
      [0.05, top + 0.22],
      [0.055, top + 0.25],
      [0.07, top + 0.275],
      [0.064, top + 0.28],
      [0.045, top + 0.26],
      [0.001, top + 0.255],
    ],
    { at: [bx + 0.02, 0, bz - 0.01], seg: 14, tint: 0xf0eee4 },
  );
  b.geo('metal', new THREE.TorusGeometry(0.072, 0.008, 4, 16), { at: [bx + 0.02, top + 0.13, bz - 0.01], rot: [Math.PI / 2, 0, 0], tint: 0x3a5a8a });
  b.geo('metal', new THREE.TorusGeometry(0.06, 0.01, 5, 10, Math.PI), { at: [bx + 0.09, top + 0.17, bz - 0.01], rot: [0, 0, -Math.PI / 2], tint: 0xf0eee4 });
  b.box('metal', w.maxX - 0.13, top, fz - 0.12, w.maxX - 0.04, top + 0.02, fz - 0.05, { tint: 0xf0eee4 });
  b.box('atlas', w.maxX - 0.12, top + 0.02, fz - 0.11, w.maxX - 0.06, top + 0.04, fz - 0.07, { uv: 'fit', rect: A('marble'), tint: 0xd8e0b0 });
  // towel rail on the forward end with a towel over it
  const rx = w.maxX + 0.035;
  for (const z of [w.minZ + 0.04, fz - 0.06]) b.cyl('metal', 0.007, [w.maxX - 0.02, 0.72, z], [rx, 0.72, z], { tint: TINT.brass, seg: 5 });
  b.cyl('metal', 0.008, [rx, 0.72, w.minZ + 0.04], [rx, 0.72, fz - 0.06], { tint: TINT.brass, seg: 6 });
  b.box('cloth', rx - 0.012, 0.42, w.minZ + 0.07, rx + 0.012, 0.735, fz - 0.09, { uv: 0.2, tint: 0xf2eee4, grad: [0.75, 1] });
  b.box('cloth', rx - 0.012, 0.45, w.minZ + 0.08, rx + 0.016, 0.47, fz - 0.1, { uv: 0.2, tint: 0x9a3a30 });
  // mirror with a mahogany frame and a little glass shelf
  const mx0 = xm - 0.26;
  const mx1 = xm + 0.26;
  b.box('varnish', mx0, 1.16, -HZ, mx1, 1.8, -HZ + 0.025, { uv: 0.5, grad: [0.85, 1.05] });
  b.quad('mirror', '+z', xm, 1.48, -HZ + 0.026, mx1 - mx0 - 0.08, 0.56);
  b.box('metal', mx0 + 0.06, 1.12, -HZ, mx1 - 0.06, 1.13, -HZ + 0.1, { tint: 0x9fb0b8 });
  b.geo('metal', new THREE.CylinderGeometry(0.025, 0.022, 0.08, 10), { at: [mx0 + 0.13, 1.17, -HZ + 0.06], tint: 0xe8e4d8 });
  b.box('varnish', mx1 - 0.2, 1.13, -HZ + 0.03, mx1 - 0.08, 1.16, -HZ + 0.07, { uv: 0.3, tint: TINT.woodDark });
}

// ------------------------------------------------------------------------------------------ overcoat

function buildCoat(b) {
  const [cx, sx] = coatHookXs();
  const z = -HZ + 0.075;
  const wool = { tint: 0x5a524a, uv: [2, 3] };
  const body = new THREE.CylinderGeometry(0.17, 0.22, 0.98, 12, 3);
  b.geo('cloth', body, { at: [cx, 1.15, z], scale: [1, 1, 0.34], ...wool, grad: [0.7, 1] });
  const shoulders = new THREE.SphereGeometry(0.17, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  b.geo('cloth', shoulders, { at: [cx, 1.64, z], scale: [1, 0.35, 0.34], ...wool });
  for (const s of [-1, 1]) {
    b.cyl('cloth', 0.05, [cx + s * 0.15, 1.6, z + 0.03], [cx + s * 0.17, 1.0, z + 0.035], { ...wool, seg: 8 });
    // lapel: a narrow strip angled toward the top button
    const lapel = new THREE.BoxGeometry(0.035, 0.26, 0.012);
    lapel.rotateZ(s * 0.32);
    b.geo('cloth', lapel, { at: [cx + s * 0.045, 1.5, z + 0.058], tint: 0x4a443e });
  }
  b.geo('cloth', new THREE.TorusGeometry(0.075, 0.025, 6, 12), { at: [cx, 1.66, z], rot: [Math.PI / 2, 0, 0], scale: [1, 0.5, 1], tint: 0x4a443e });
  b.box('cloth', cx - 0.17, 1.02, z + 0.045, cx + 0.17, 1.07, z + 0.07, { tint: 0x4a443e });
  for (let i = 0; i < 3; i++) knob(b, cx + 0.02, 1.35 - i * 0.14, z + 0.06, 0.008, 0x1a1612);
  // a knitted scarf on the second hook
  b.box('cloth', sx - 0.05, 0.98, -HZ + 0.04, sx + 0.01, 1.66, -HZ + 0.07, { tint: 0x8a2a2a, uv: 0.15, grad: [0.75, 1] });
  b.box('cloth', sx + 0.0, 1.12, -HZ + 0.05, sx + 0.06, 1.68, -HZ + 0.08, { tint: 0x7a2424, uv: 0.15, grad: [0.75, 1] });
}

/** Static furniture into the room batch. Returns contact-shadow footprints for the floor bake. */
export function buildFurniture(b) {
  buildBed(b);
  buildWardrobe(b);
  buildNightstand(b);
  buildDesk(b);
  buildArmchair(b);
  buildTrunk(b);
  buildWashstand(b);
  buildCoat(b);
  const fp = (f, k, grow = 0) => ({ minX: f.minX - grow, maxX: f.maxX + grow, minZ: f.minZ - grow, maxZ: f.maxZ + grow, k });
  return [
    fp(BED, 0.55),
    fp(F.wardrobe, 0.6),
    fp(F.nightstand, 0.5),
    fp(F.desk, 0.45),
    fp(F.deskChair, 0.3, -0.05),
    fp(F.armchair, 0.55, -0.04),
    fp(F.trunk, 0.5),
    fp(F.washstand, 0.55),
  ];
}

// ------------------------------------------------------------------------------------------ movable pieces

/** Bentwood desk chair in its own frame: origin on the floor at the footprint centre, seat facing -X (the desk). */
export function buildChair(b) {
  const wood = { tint: 0x8a5a40, seg: 6 };
  const sy = 0.46;
  b.geo('cloth', new THREE.CylinderGeometry(0.19, 0.19, 0.02, 16), { at: [0, sy, 0], tint: 0xc8a466, uv: [3, 3] });
  b.geo('varnish', new THREE.TorusGeometry(0.19, 0.016, 6, 18), { at: [0, sy - 0.005, 0], rot: [Math.PI / 2, 0, 0], tint: 0x8a5a40 });
  for (const [x, z] of [
    [0.13, 0.13],
    [0.13, -0.13],
    [-0.13, 0.13],
    [-0.13, -0.13],
  ]) {
    b.cyl('varnish', 0.016, [x, sy - 0.01, z], [x * 1.3, 0, z * 1.3], wood);
  }
  b.geo('varnish', new THREE.TorusGeometry(0.15, 0.009, 5, 16), { at: [0, 0.2, 0], rot: [Math.PI / 2, 0, 0], tint: 0x8a5a40 });
  for (const z of [-0.12, 0.12]) b.cyl('varnish', 0.015, [0.13, sy, z], [0.19, 0.88, z * 0.95], wood);
  b.cyl('varnish', 0.02, [0.19, 0.86, -0.13], [0.2, 0.86, 0.13], { ...wood, seg: 8 });
  b.cyl('varnish', 0.013, [0.17, 0.7, -0.12], [0.18, 0.7, 0.12], wood);
  b.box('varnish', 0.165, 0.58, -0.03, 0.18, 0.84, 0.03, { uv: 0.3, rot: true, tint: 0x8a5a40 });
}

/** Framed sea painting in its own frame: origin at the hanging nail, canvas facing +X. Returns its size. */
export function buildPainting(b) {
  const w = 0.56;
  const h = 0.385;
  const cy = -0.29;
  b.quad('atlas', '+x', 0.016, cy, 0, w, h, { rect: A('painting') });
  const t = 0.05;
  const gilt = { tint: TINT.gilt };
  b.box('metal', 0, cy + h / 2, -w / 2 - t, 0.03, cy + h / 2 + t, w / 2 + t, gilt);
  b.box('metal', 0, cy - h / 2 - t, -w / 2 - t, 0.03, cy - h / 2, w / 2 + t, gilt);
  b.box('metal', 0, cy - h / 2, -w / 2 - t, 0.03, cy + h / 2, -w / 2, gilt);
  b.box('metal', 0, cy - h / 2, w / 2, 0.03, cy + h / 2, w / 2 + t, gilt);
  b.box('metal', 0.026, cy - h / 2 - 0.012, -w / 2 - 0.012, 0.036, cy + h / 2 + 0.012, -w / 2, { tint: 0xa87830 });
  b.box('metal', 0.026, cy - h / 2 - 0.012, w / 2, 0.036, cy + h / 2 + 0.012, w / 2 + 0.012, { tint: 0xa87830 });
  b.cyl('metal', 0.0025, [0.005, 0, 0], [0.005, cy + h / 2 + t, -w / 2 + 0.03], { tint: 0x8a8a80, seg: 3 });
  b.cyl('metal', 0.0025, [0.005, 0, 0], [0.005, cy + h / 2 + t, w / 2 - 0.03], { tint: 0x8a8a80, seg: 3 });
  knob(b, 0.008, 0, 0, 0.008);
  return { w, h };
}

export const PAINTING_NAIL = { x: -HX + 0.014, y: 1.93, z: -0.05 };
