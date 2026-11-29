// The lobby's furnishings and fittings, knocked about by the list, appended to the static batch in lobby-local metres:
// a green velvet sofa slid skew against the bow wall with a cushion thrown off it, a potted palm fallen on its side
// with its soil spilled, a side table on its side, a console table against the port wall with its lamp knocked over
// and a small seascape above it, the B deck plan hanging crooked in its gilt frame, the wall clock stopped at 11:52,
// the brass B DECK plate over the stairwell, a BOAT STATIONS notice, and the emergency lamp's caged ceiling fitting
// (its glowing globe is LobbyLights').
//
//   buildProps(b, rng)     everything above

import * as THREE from 'three';
import { TINT, cage } from '../../cabin/build/room.js';
import { latlasRect } from '../paint.js';
import { H, PORT, AFT, BOW, EXIT, SOFA, PALM, SIDE_TABLE, CONSOLE, CLOCK, DECK_PLAN, B_PLATE, LAMP } from '../layout.js';

const LA = (n) => latlasRect(n);
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);

/** A matrix: translate (x, y, z), rotate (rx, ry, rz). */
export function place(x, y, z, rx = 0, ry = 0, rz = 0) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
}

/** An axis-aligned box in the frame of matrix `m` (min/max corners in that frame). */
export function boxIn(b, key, m, x0, y0, z0, x1, y1, z1, o = {}) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  _m.copy(m).multiply(new THREE.Matrix4().makeTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
  b.geo(key, g, { ...o, matrix: _m.clone() });
}

/** A cylinder between two points given in the frame of `m`. */
function cylIn(b, key, m, r, p0, p1, o = {}) {
  const a = _v.set(...p0).applyMatrix4(m).toArray();
  const c = new THREE.Vector3(...p1).applyMatrix4(m).toArray();
  b.cyl(key, r, a, c, o);
}

// ------------------------------------------------------------------------------------------ furniture

function sofa(b) {
  const m = place(SOFA.x, 0, SOFA.z, 0, SOFA.ry, 0);
  const hl = SOFA.L / 2;
  const hd = SOFA.D / 2;
  const velvet = 0x3c5a48;
  const cloth = { uv: [2, 2], tint: velvet };
  // legs, base, three seat cushions, the back with a rolled top, the arms with rolls
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) boxIn(b, 'varnish', m, sx * (hl - 0.06) - 0.03, 0, sz * (hd - 0.06) - 0.03, sx * (hl - 0.06) + 0.03, 0.11, sz * (hd - 0.06) + 0.03, { tint: 0x6a4030 });
  boxIn(b, 'cloth', m, -hl, 0.1, -hd, hl, 0.4, hd, cloth);
  for (let i = 0; i < 3; i++) {
    const x0 = -hl + 0.12 + i * ((SOFA.L - 0.24) / 3);
    const x1 = x0 + (SOFA.L - 0.24) / 3 - 0.01;
    const lift = i === 2 ? 0.035 : 0; // one cushion pushed up and askew
    boxIn(b, 'cloth', place(0, lift, 0, 0, 0, i === 2 ? 0.08 : 0).premultiply(m), x0, 0.4, -hd + 0.18, x1, 0.53, hd - 0.01, { uv: [2, 2], tint: 0x466a54 });
  }
  boxIn(b, 'cloth', m, -hl, 0.4, -hd, hl, 0.86, -hd + 0.18, cloth);
  cylIn(b, 'cloth', m, 0.09, [-hl, 0.86, -hd + 0.09], [hl, 0.86, -hd + 0.09], { seg: 8, tint: velvet });
  for (const sx of [-1, 1]) {
    boxIn(b, 'cloth', m, sx > 0 ? hl - 0.13 : -hl, 0.1, -hd, sx > 0 ? hl : -hl + 0.13, 0.62, hd, cloth);
    cylIn(b, 'cloth', m, 0.075, [sx * (hl - 0.065), 0.62, -hd], [sx * (hl - 0.065), 0.62, hd + 0.01], { seg: 8, tint: velvet });
  }
  // a cushion thrown off on the floor in front of it
  b.geo('cloth', new THREE.BoxGeometry(0.42, 0.11, 0.42), { matrix: place(SOFA.x - 0.55, 0.055, SOFA.z - 0.85, 0.1, 0.7, 0.05), uv: [1, 1], tint: 0x8a3a30 });
}

function palm(b, rng) {
  const { x, z } = PALM;
  // the pot lying on its side, mouth toward the bow, and its stand rolled away
  const pot = [[0.13, 0], [0.15, 0.02], [0.2, 0.36], [0.215, 0.38], [0.22, 0.42], [0.19, 0.42], [0.18, 0.39]];
  const pm = place(x, 0.2, z, 0, 0.35, -Math.PI / 2 + 0.06);
  b.lathe('paint', pot, { seg: 12, matrix: pm, tint: 0x9a5034 });
  b.lathe('paint', pot.map(([r, y]) => [r * 0.92, y + 0.004]), { seg: 12, matrix: pm, tint: 0x3a2014, flip: true });
  // soil spilled out of it across the carpet, in clumps
  const mouth = new THREE.Vector3(0, 0.4, 0).applyMatrix4(pm);
  b.geo('latlas', new THREE.CircleGeometry(0.42, 12), { at: [mouth.x + 0.28, 0.008, mouth.z + 0.1], rot: [-Math.PI / 2, 0, 0.3], scale: [1.25, 0.8, 1], rect: LA('soil') });
  for (let i = 0; i < 9; i++) {
    const r = rng.range(0.03, 0.08);
    b.geo('latlas', new THREE.SphereGeometry(r, 6, 4), { at: [mouth.x + rng.range(0, 0.7), r * 0.35, mouth.z + rng.range(-0.25, 0.4)], scale: [1, 0.5, 1], rect: LA('soil') });
  }
  // the trunk from the pot mouth along the floor, the fronds splayed
  const t0 = [mouth.x - 0.05, 0.14, mouth.z];
  const t1 = [mouth.x + 0.62, 0.22, mouth.z + 0.18];
  b.cyl('varnish', 0.045, t0, t1, { r1: 0.032, seg: 7, tint: 0x6a4a2a, uv: [1, 3] });
  const frond = (len, yaw, pitch, roll, droop) => {
    const g = new THREE.PlaneGeometry(len, len * 0.62, 6, 1);
    g.translate(len / 2, 0, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / len;
      p.setZ(i, -droop * u * u);
    }
    g.computeVertexNormals();
    const m = place(t1[0], t1[1], t1[2], 0, yaw, 0).multiply(place(0, 0, 0, Math.PI / 2 + roll, 0, pitch));
    b.geo('latlas', g, { matrix: m, rect: LA('frond') });
  };
  for (let i = 0; i < 8; i++) {
    const yaw = -1.2 + i * 0.34 + rng.range(-0.1, 0.1);
    frond(rng.range(0.7, 1.0), yaw, rng.range(0.05, 0.4), rng.range(-0.4, 0.4), rng.range(0.1, 0.25));
  }
  // its stand: a turned mahogany pedestal rolled against the aft wall
  b.lathe('varnish', [[0.12, 0], [0.12, 0.03], [0.05, 0.06], [0.04, 0.5], [0.07, 0.54], [0.16, 0.56], [0.16, 0.6]], { seg: 10, matrix: place(AFT + 0.36, 0.16, z - 0.7, Math.PI / 2, 0.4, 0), tint: 0xb08068 });
}

function sideTable(b) {
  const { x, z } = SIDE_TABLE;
  // on its side: the round top standing on its edge, the pedestal lying along the floor, three feet in the air
  const r = 0.28;
  const a = 0.6;
  const d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)); // the top's axis (from the top toward the feet)
  const c = new THREE.Vector3(x, r, z);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
  b.geo('varnish', new THREE.CylinderGeometry(r, r, 0.03, 16), { matrix: new THREE.Matrix4().compose(c, q, _s), tint: 0xb07a5a });
  const s0 = c.clone().addScaledVector(d, 0.015);
  const s1 = s0.clone().addScaledVector(d, 0.55);
  b.cyl('varnish', 0.03, s0.toArray(), s1.toArray(), { seg: 7, r1: 0.042, tint: 0xa07050 });
  const u = new THREE.Vector3(0, 1, 0);
  const v = new THREE.Vector3().crossVectors(d, u);
  for (let i = 0; i < 3; i++) {
    const t = (i / 3) * Math.PI * 2 + 0.4;
    const side = u.clone().multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t));
    const f = s1.clone().addScaledVector(side, 0.2).addScaledVector(d, 0.06);
    f.y = Math.max(f.y, 0.02);
    b.cyl('varnish', 0.016, s1.toArray(), f.toArray(), { seg: 5, tint: 0xa07050 });
  }
}

function consoleTable(b) {
  const { x, w, d, h } = CONSOLE;
  const z0 = PORT;
  const tint = 0xb08068;
  b.box('varnish', x - w / 2, h - 0.04, z0, x + w / 2, h, z0 + d, { uv: 0.5, tint });
  b.box('varnish', x - w / 2 + 0.03, h - 0.14, z0 + 0.02, x + w / 2 - 0.03, h - 0.04, z0 + d - 0.03, { uv: 0.5, tint: 0x8a5a44 });
  for (const sx of [-1, 1]) {
    for (const zz of [z0 + 0.04, z0 + d - 0.06]) b.box('varnish', x + sx * (w / 2 - 0.06) - 0.02, 0, zz, x + sx * (w / 2 - 0.06) + 0.02, h - 0.14, zz + 0.04, { uv: 0.5, rot: true, tint, skip: 'ny' });
  }
  b.box('varnish', x - w / 2 + 0.06, 0.12, z0 + 0.06, x + w / 2 - 0.06, 0.14, z0 + d - 0.06, { uv: 0.5, tint });
  // the table lamp, knocked over: base on its side, the shade rolled against the wall
  b.lathe('metal', [[0.07, 0], [0.07, 0.015], [0.02, 0.04], [0.012, 0.32], [0.02, 0.34]], { seg: 10, matrix: place(x - 0.1, h + 0.07, z0 + 0.2, 0, 0.3, Math.PI / 2 - 0.1), tint: TINT.brass });
  b.lathe('cloth', [[0.16, 0], [0.09, 0.18]], { seg: 12, matrix: place(x + 0.3, h + 0.0, z0 + 0.16, 0.3, 0, -1.1), tint: 0xd8c8a0 });
  b.lathe('cloth', [[0.155, 0.003], [0.085, 0.177]], { seg: 12, matrix: place(x + 0.3, h + 0.0, z0 + 0.16, 0.3, 0, -1.1), tint: 0x8a7a5a, flip: true });
  // a small seascape above it
  b.box('varnish', x - 0.29, 1.32, z0, x + 0.29, 1.72, z0 + 0.025, { uv: 0.4, tint: TINT.gilt });
  b.quad('latlas', '+z', x, 1.52, z0 + 0.0255, 0.5, 0.33, { rect: LA('painting') });
}

// ------------------------------------------------------------------------------------------ on the walls

function deckPlan(b) {
  const { x, y, tilt } = DECK_PLAN;
  // hanging crooked on its wire from one nail
  const m = place(x, y, PORT + 0.012, 0, 0, tilt);
  boxIn(b, 'varnish', m, -0.32, -0.23, -0.01, 0.32, 0.23, 0.012, { uv: [1, 1], tint: TINT.gilt });
  const c = new THREE.Vector3(0, 0, 0.0125).applyMatrix4(m);
  b.quad('latlas', '+z', c.x, c.y, c.z, 0.56, 0.38, { rect: LA('deckPlan'), spin: tilt });
  b.cyl('metal', 0.006, [x, y + 0.36, PORT], [x, y + 0.36, PORT + 0.03], { tint: TINT.brass, seg: 4 });
  b.cyl('metal', 0.0015, [x, y + 0.36, PORT + 0.012], [x - 0.24, y + 0.21, PORT + 0.012], { tint: 0x8a8a84, seg: 3 });
  b.cyl('metal', 0.0015, [x, y + 0.36, PORT + 0.012], [x + 0.22, y + 0.24, PORT + 0.012], { tint: 0x8a8a84, seg: 3 });
}

function clock(b) {
  const { x, y, z } = CLOCK;
  b.geo('varnish', new THREE.CylinderGeometry(0.19, 0.2, 0.05, 20), { at: [x - 0.025, y, z], rot: [0, 0, Math.PI / 2], tint: 0x7a4a30 });
  b.quad('latlas', '-x', x - 0.051, y, z, 0.35, 0.35, { rect: LA('clock') });
  b.geo('metal', new THREE.TorusGeometry(0.178, 0.01, 4, 24), { at: [x - 0.053, y, z], rot: [0, Math.PI / 2, 0], tint: TINT.brass });
}

function plates(b) {
  // B DECK, over the stairwell on the port wall
  b.box('metal', B_PLATE.x - 0.22, B_PLATE.y - 0.085, PORT, B_PLATE.x + 0.22, B_PLATE.y + 0.085, PORT + 0.008, { tint: TINT.brass });
  b.quad('latlas', '+z', B_PLATE.x, B_PLATE.y, PORT + 0.0085, 0.42, 0.158, { rect: LA('bDeck') });
  // BOAT STATIONS on the aft wall, in a narrow frame
  const nz = 0.9;
  b.box('varnish', AFT, 1.28, nz - 0.18, AFT + 0.02, 1.72, nz + 0.18, { uv: 0.4, tint: 0x6a4030 });
  b.quad('latlas', '+x', AFT + 0.0205, 1.5, nz, 0.32, 0.4, { rect: LA('notice') });
  // GRAND STAIRCASE, the painted board over the exit
  // (over the casing's head, EXIT.h + 0.1, in the bay)
  const sy = EXIT.h + 0.31;
  b.box('varnish', BOW - 0.03, sy - 0.12, -0.8, BOW, sy + 0.12, 0.8, { uv: 0.4, tint: 0x5a3020 });
  b.quad('latlas', '-x', BOW - 0.031, sy, 0, 1.52, 0.21, { rect: LA('staircase') });
}

/** The emergency lamp's fitting on the ceiling over the stairhead: cast base, wire guard, a red tag. */
function lampFitting(b) {
  const L = LAMP;
  b.cyl('metal', 0.1, [L.x, H - 0.035, L.z], [L.x, H, L.z], { tint: TINT.iron, seg: 12 });
  b.cyl('metal', 0.05, [L.x, H - 0.05, L.z], [L.x, H - 0.035, L.z], { tint: TINT.iron, seg: 10 });
  cage(b, L.x, L.y - 0.005, L.z, 0.078, 0.13, TINT.iron);
  b.box('paint', L.x - 0.06, H - 0.05, L.z + 0.1, L.x + 0.06, H, L.z + 0.104, { tint: 0x8a2018 });
  // its conduit along the ceiling to the port wall
  b.cyl('metal', 0.012, [L.x, H - 0.015, L.z], [L.x, H - 0.015, PORT + 0.02], { tint: 0x5a5a56, seg: 5 });
  b.cyl('metal', 0.012, [L.x, H - 0.015, PORT + 0.02], [L.x, 2.2, PORT + 0.02], { tint: 0x5a5a56, seg: 5 });
}

export function buildProps(b, rng) {
  sofa(b);
  palm(b, rng);
  sideTable(b);
  consoleTable(b);
  deckPlan(b);
  clock(b);
  plates(b);
  lampFitting(b);
}
