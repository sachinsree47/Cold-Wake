// Loose props that FloodWater lifts and drifts once the water reaches them. Each is built in its own frame
// (origin at its centre) into a small GeoBatch and becomes a Group that is a direct child of cabin.group.
// Two poses per prop: 'calm' (tidy, before the collision) and 'flooding' (knocked about, papers scattered).

import * as THREE from 'three';
import { GeoBatch } from './GeoBatch.js';
import { atlasRect } from '../paint.js';
import { TINT } from './room.js';

const A = (n) => atlasRect(n);
const DESK_TOP = 0.76;

function shoes(b) {
  for (const [dx, dz, ry] of [
    [-0.06, -0.04, 0.08],
    [0.07, 0.05, -0.15],
  ]) {
    const m = new THREE.Matrix4().makeRotationY(ry).setPosition(dx, 0, dz);
    const sole = new THREE.BoxGeometry(0.28, 0.02, 0.095);
    sole.translate(0, -0.035, 0);
    b.geo('atlas', sole, { matrix: m, rect: A('black') });
    const upper = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    upper.scale(0.14, 0.075, 0.048);
    upper.translate(0, -0.025, 0);
    b.geo('atlas', upper, { matrix: m, rect: A('leather'), tint: 0x8a5a3a });
    const heel = new THREE.BoxGeometry(0.06, 0.03, 0.085);
    heel.translate(-0.105, -0.03, 0);
    b.geo('atlas', heel, { matrix: m, rect: A('black') });
  }
}

// A suitcase 0.58 m long, 0.36 m deep and 0.17 m thick, lying flat (its lid up), the handle on one long edge.
const SUITCASE = { long: 0.58, high: 0.36, thick: 0.17 };

function suitcase(b) {
  const hx = SUITCASE.long / 2;
  const hy = SUITCASE.thick / 2;
  const hz = SUITCASE.high / 2;
  b.box('atlas', -hx, -hy, -hz, hx, hy, hz, { uv: 'fit', rect: A('leather'), tint: 0xb07c52 });
  b.box('atlas', -hx - 0.005, -0.01, -hz - 0.005, hx + 0.005, 0.01, hz + 0.005, { uv: 'fit', rect: A('leather'), tint: 0x5a3a22 });
  for (const x of [-hx, hx - 0.03]) {
    for (const z of [-hz, hz - 0.03]) b.box('metal', x, -hy - 0.003, z, x + 0.035, hy + 0.003, z + 0.035, { tint: TINT.brass });
  }
  // two straps round it, the handle and its plate on the long edge
  for (const x of [-0.17, 0.17]) b.box('atlas', x - 0.02, -hy - 0.004, -hz - 0.004, x + 0.02, hy + 0.004, hz + 0.004, { uv: 'fit', rect: A('leather'), tint: 0x4a2e1c });
  b.box('metal', -0.08, -0.03, -hz - 0.01, 0.08, 0.03, -hz, { tint: TINT.brass });
  b.geo('atlas', new THREE.TorusGeometry(0.05, 0.012, 5, 10, Math.PI), { at: [0, 0, -hz - 0.01], rot: [-Math.PI / 2, 0, 0], rect: A('leather'), tint: 0x4a2e1c });
  b.quad('atlas', '+y', 0.15, hy + 0.0005, 0.07, 0.11, 0.07, { rect: A('label2'), spin: 0.3 });
  b.quad('atlas', '-y', -0.08, -hy - 0.0005, -0.04, 0.11, 0.07, { rect: A('label1'), spin: -0.2 });
}

function hat(b) {
  b.geo('cloth', new THREE.SphereGeometry(0.095, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), { at: [0, -0.02, 0], scale: [1, 1.05, 1.15], tint: 0x26221e });
  b.geo('cloth', new THREE.CylinderGeometry(0.155, 0.16, 0.012, 16), { at: [0, -0.024, 0], scale: [1, 1, 1.12], tint: 0x221e1a });
  b.geo('cloth', new THREE.CylinderGeometry(0.097, 0.097, 0.022, 14, 1, true), { at: [0, -0.008, 0], scale: [1, 1, 1.15], tint: 0x0e0c0a });
}

function bottle(b) {
  b.lathe(
    'metal',
    [
      [0.001, -0.13],
      [0.035, -0.13],
      [0.036, 0.04],
      [0.03, 0.07],
      [0.013, 0.09],
      [0.012, 0.13],
      [0.001, 0.13],
    ],
    { seg: 12, tint: 0x234a2a },
  );
  b.geo('atlas', new THREE.CylinderGeometry(0.0365, 0.0365, 0.07, 12, 1, true), { at: [0, -0.04, 0], rect: A('label1') });
  b.geo('atlas', new THREE.CylinderGeometry(0.013, 0.013, 0.02, 8), { at: [0, 0.135, 0], rect: A('leather') });
}

function book(b, cover) {
  b.box('atlas', -0.105, -0.016, -0.075, 0.105, 0.016, 0.075, { uv: 'fit', rect: A(cover) });
  b.box('atlas', -0.1, -0.013, -0.072, 0.098, 0.013, 0.078, { uv: 'fit', rect: A('sheet') });
}

function stool(b) {
  b.geo('varnish', new THREE.CylinderGeometry(0.15, 0.15, 0.035, 14), { at: [0, 0.13, 0], tint: 0xb08060 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.cyl('varnish', 0.016, [Math.cos(a) * 0.09, 0.12, Math.sin(a) * 0.09], [Math.cos(a) * 0.14, -0.15, Math.sin(a) * 0.14], { seg: 6, tint: 0xa07050 });
  }
  b.geo('varnish', new THREE.TorusGeometry(0.11, 0.008, 4, 14), { at: [0, -0.04, 0], rot: [Math.PI / 2, 0, 0], tint: 0xa07050 });
}

function paper(b, region) {
  b.quad('atlas', '+y', 0, 0.0006, 0, 0.21, 0.28, { rect: A(region) });
  b.quad('atlas', '-y', 0, -0.0006, 0, 0.21, 0.28, { rect: A('sheet') });
}

/** Prop table: builder, float tuning and the two poses ([x, y, z] centre, [rx, ry, rz]). */
const PROPS = [
  {
    name: 'shoes',
    build: shoes,
    floatHeight: -0.01,
    radius: 0.17,
    calm: { pos: [1.02, 0.045, 1.0], rot: [0, 0.1, 0] },
    flooding: { pos: [0.98, 0.045, 0.92], rot: [0, 0.9, 0] },
  },
  {
    name: 'suitcase',
    build: suitcase,
    floatHeight: 0.04,
    radius: 0.34,
    calm: { pos: [-1.05, 0.085, 1.88], rot: [0, 0.05, 0] },
    flooding: { pos: [-1.0, 0.085, 1.78], rot: [0, 0.42, 0] },
  },
  {
    name: 'hat',
    build: hat,
    floatHeight: 0.03,
    radius: 0.17,
    calm: { pos: [0.18, 0.545, 1.82], rot: [0, 0.4, 0] },
    flooding: { pos: [-2.15, 0.07, -1.25], rot: [0.25, 1.2, 0.1] },
  },
  {
    name: 'bottle',
    build: bottle,
    floatHeight: 0.0,
    radius: 0.14,
    calm: { pos: [-2.37, DESK_TOP + 0.13, -0.6], rot: [0, 0, 0] },
    flooding: { pos: [1.85, 0.037, 0.32], rot: [0, 0.6, Math.PI / 2] },
  },
  {
    name: 'book',
    build: (b) => book(b, 'book'),
    floatHeight: 0.01,
    radius: 0.13,
    calm: { pos: [-2.16, DESK_TOP + 0.016, -0.5], rot: [0, 0.2, 0] },
    flooding: { pos: [-1.35, 0.016, 1.05], rot: [0, -0.7, 0] },
  },
  {
    name: 'book2',
    build: (b) => book(b, 'book3'),
    floatHeight: 0.01,
    radius: 0.13,
    calm: { pos: [-2.0, 0.506, 1.68], rot: [0, 0.3, 0] },
    flooding: { pos: [0.55, 0.016, 0.55], rot: [0, 2.1, 0] },
  },
  {
    name: 'stool',
    build: stool,
    floatHeight: 0.06,
    radius: 0.2,
    calm: { pos: [1.38, 0.15, -1.86], rot: [0, 0, 0] },
    flooding: { pos: [0.52, 0.15, -1.32], rot: [Math.PI / 2 - 0.25, 0.5, 0] },
  },
  {
    name: 'paper1',
    build: (b) => paper(b, 'letter'),
    floatHeight: 0.002,
    radius: 0.14,
    calm: { pos: [-2.18, DESK_TOP + 0.004, -0.12], rot: [0, 1.62, 0] },
    flooding: { pos: [-1.55, 0.006, -0.6], rot: [0, 0.6, 0] },
  },
  {
    name: 'paper2',
    build: (b) => paper(b, 'letter2'),
    floatHeight: 0.002,
    radius: 0.14,
    calm: { pos: [-2.2, DESK_TOP + 0.006, -0.1], rot: [0, 1.5, 0] },
    flooding: { pos: [-0.95, 0.007, 0.22], rot: [0, -0.4, 0] },
  },
  {
    name: 'paper3',
    build: (b) => paper(b, 'sheet'),
    floatHeight: 0.002,
    radius: 0.14,
    calm: { pos: [-2.16, DESK_TOP + 0.008, -0.13], rot: [0, 1.7, 0] },
    flooding: { pos: [0.15, 0.008, -0.95], rot: [0, 2.4, 0] },
  },
];

/** Builds every loose prop. Returns [{ object, restY, floatHeight, radius, poses }]. */
export function buildFloatables(materialFor, parent) {
  return PROPS.map((p) => {
    const g = new THREE.Group();
    g.name = `floatable:${p.name}`;
    const b = new GeoBatch();
    p.build(b);
    b.build(materialFor, g, p.name);
    parent.add(g);
    return { object: g, restY: 0, floatHeight: p.floatHeight, radius: p.radius, poses: { calm: p.calm, flooding: p.flooding } };
  });
}

/**
 * Moves the props into a state's pose and updates restY (call before the water reaches them). A pose may also set
 * `floatHeight` (how the prop rides when it stands or lies that way).
 */
export function poseFloatables(list, state) {
  for (const f of list) {
    const pose = f.poses[state] || f.poses.flooding;
    f.object.position.fromArray(pose.pos);
    f.object.rotation.set(pose.rot[0], pose.rot[1], pose.rot[2]);
    f.restY = pose.pos[1];
    if (pose.floatHeight !== undefined) f.floatHeight = pose.floatHeight;
  }
}
