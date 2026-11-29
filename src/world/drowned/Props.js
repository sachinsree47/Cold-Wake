// Props - the small moving things of the Part 5 set:
//   * the galley's pots hanging from their rail under the deck head, swaying with the water; three pans adrift upside
//     down against the galley's deck head (air caught in them), bobbing (one InstancedMesh)
//   * the ham on its hook by the galley's fore wall, turning slowly
//   * light things afloat at the sea's edge, riding the surface as the water comes aft: a life jacket, a man's hat,
//     letters (each sits level in the world: tilted by the trim)
//
//   new Props(parent, water, tex)     tex: { metal }
//   pots (InstancedMesh), ham (Mesh), floaters [{ object, kind, x, z, draft }], update(dt, time), dispose()

import * as THREE from 'three';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { H, TRIM, GALLEY } from './layout.js';
import { POT_HOOKS, HAM } from './build/rooms.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);

function potGeometry() {
  // a saucepan hanging by a ring on its long handle; origin at the ring
  const b = new GeoBatch();
  b.lathe('p', [[0.001, -0.36], [0.13, -0.36], [0.135, -0.34], [0.135, -0.18], [0.14, -0.17], [0.125, -0.17], [0.12, -0.34], [0.001, -0.34]], { seg: 16, tint: 0xc0c0b8 });
  b.box('p', -0.012, -0.19, 0.12, 0.012, -0.17, 0.32, { tint: 0x8a8a84 });
  b.geo('p', new THREE.TorusGeometry(0.03, 0.006, 4, 10), { at: [0, -0.15, 0.34], rot: [0, Math.PI / 2, 0], tint: 0x8a8a84 });
  const g = b.geometry('p');
  // hang it from the ring: rotate so the handle points up
  g.translate(0, 0.15, -0.34);
  g.rotateX(-Math.PI / 2 + 0.15);
  return g;
}

function floaterGeometry(kind) {
  const b = new GeoBatch();
  if (kind === 'jacket') {
    b.box('f', -0.26, -0.03, -0.17, 0.26, 0.04, 0.17, { tint: 0xe8e0c8 });
    b.box('f', -0.08, -0.031, -0.18, 0.08, 0.041, 0.18, { tint: 0xd06a20 });
    b.box('f', -0.22, 0.04, -0.03, 0.22, 0.05, 0.03, { tint: 0x4a3a2a });
  } else if (kind === 'case') {
    b.box('f', -0.31, -0.09, -0.2, 0.31, 0.09, 0.2, { tint: 0x5a3a20 });
    b.box('f', -0.32, -0.01, -0.21, 0.32, 0.01, 0.21, { tint: 0x3a2412 });
    b.box('f', -0.06, 0.09, -0.015, 0.06, 0.12, 0.015, { tint: 0x2a1a0a });
    for (const s of [-1, 1]) b.box('f', s * 0.2 - 0.02, 0.07, -0.205, s * 0.2 + 0.02, 0.095, 0.205, { tint: 0xb89040 });
  } else if (kind === 'hat') {
    b.geo('f', new THREE.CylinderGeometry(0.17, 0.17, 0.012, 18), { tint: 0x3a3a34 });
    b.geo('f', new THREE.CylinderGeometry(0.085, 0.1, 0.11, 14), { at: [0, 0.06, 0], scale: [1, 1, 1.2], tint: 0x34342e });
    b.geo('f', new THREE.CylinderGeometry(0.102, 0.102, 0.025, 14), { at: [0, 0.02, 0], scale: [1, 1, 1.2], tint: 0x1a1a18 });
  } else if (kind === 'cushion') {
    b.geo('f', new THREE.BoxGeometry(0.45, 0.09, 0.45, 2, 1, 2), { tint: 0x7a2a2a });
    for (let i = -2; i <= 2; i++) b.box('f', i * 0.09 - 0.02, 0.045, -0.225, i * 0.09 + 0.02, 0.047, 0.225, { tint: 0xd8c8a0 });
  } else if (kind === 'letters') {
    for (let i = 0; i < 4; i++) b.geo('f', new THREE.PlaneGeometry(0.21, 0.29).rotateX(-Math.PI / 2), { at: [i * 0.22 - 0.3, 0.002 * i, Math.sin(i * 2.1) * 0.25], rot: [0, i * 0.9, 0], tint: 0xe8e2d0 });
  } else if (kind === 'chair') {
    // a dining chair on its side: the seat on edge, the back flat
    b.box('f', -0.21, -0.2, -0.02, 0.21, 0.2, 0.02, { tint: 0x5a2a16 });
    b.box('f', -0.21, -0.2, 0.02, -0.18, 0.2, 0.45, { tint: 0x5a2a16 });
    for (const sx of [-0.18, 0.18]) for (const sy of [-0.17, 0.17]) b.cyl('f', 0.018, [sx, sy, -0.02], [sx, sy, -0.45], { seg: 6, tint: 0x4a2010 });
    b.box('f', -0.19, -0.18, 0.08, -0.17, 0.18, 0.42, { tint: 0x8a3a2a });
  }
  const g = b.geometry('f');
  g.deleteAttribute('uv');
  return g;
}

// (WP30: only the light things at the water's edge, clear of the wardrobe and of the boat's way to the first doorway;
// what the boat runs into is Floaters.js)
const FLOATERS = [
  { kind: 'jacket', x: 8.15, z: 0.85, draft: 0.02, yaw: 0.4 },
  { kind: 'letters', x: 7.85, z: -0.45, draft: 0.0, yaw: 1.2 },
  { kind: 'hat', x: 8.9, z: -1.0, draft: 0.01, yaw: 0 },
];

export class Props {
  constructor(parent, water, tex) {
    this.water = water;
    this.group = new THREE.Group();
    this.group.name = 'Props';
    parent.add(this.group);
    // pots
    this.potMaterial = new THREE.MeshPhongMaterial({ map: tex.metal, vertexColors: true, specular: 0xb0b0a8, shininess: 90, side: THREE.DoubleSide });
    this.potMaterial.name = 'drowned:pots';
    this._pans = [
      { x: GALLEY.x0 + 1.5, z: GALLEY.z0 + 1.6, yaw: 0.3 },
      { x: GALLEY.x0 + 4.4, z: GALLEY.z1 - 1.1, yaw: 2.0 },
      { x: GALLEY.x1 - 0.9, z: GALLEY.z0 + 1.3, yaw: 4.1 },
    ];
    const n = POT_HOOKS.length + this._pans.length;
    this.pots = new THREE.InstancedMesh(potGeometry(), this.potMaterial, n);
    this.pots.name = 'Props:pots';
    this.pots.castShadow = true;
    this.group.add(this.pots);
    // ham
    this.hamMaterial = new THREE.MeshLambertMaterial({ color: 0x9a5030 });
    this.hamMaterial.name = 'drowned:ham';
    const hg = new THREE.LatheGeometry(
      [[0.01, -0.5], [0.07, -0.47], [0.13, -0.38], [0.15, -0.25], [0.12, -0.12], [0.06, -0.06], [0.03, 0.0]].map(([r, y]) => new THREE.Vector2(r, y)),
      14,
    );
    hg.scale(1, 1, 0.8);
    this.ham = new THREE.Mesh(hg, this.hamMaterial);
    this.ham.name = 'Props:ham';
    this.ham.position.set(HAM.x, HAM.y - 0.06, HAM.z);
    this.group.add(this.ham);
    // floaters
    this.floatMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.floatMaterial.name = 'drowned:floaters';
    this.floaters = FLOATERS.map((f, i) => {
      const object = new THREE.Mesh(floaterGeometry(f.kind), this.floatMaterial);
      object.name = `Floater:${f.kind}`;
      this.group.add(object);
      return { object, kind: f.kind, x: f.x, z: f.z, draft: f.draft, yaw: f.yaw, ph: i * 1.7 };
    });
    this.update(1 / 60, 0);
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const t = finite(time) ? time : 0;
    let i = 0;
    for (const h of POT_HOOKS) {
      _p.set(h.x, h.y, h.z);
      _e.set(Math.sin(t * 0.8 + h.x * 2.1) * 0.12, Math.sin(t * 0.3 + h.x) * 0.5 + h.x * 3, Math.sin(t * 0.63 + h.x * 1.3) * 0.1);
      _q.setFromEuler(_e);
      _m.compose(_p, _q, _s);
      this.pots.setMatrixAt(i++, _m);
    }
    for (const pan of this._pans) {
      // upside down under the deck head: the pot's rim up, its handle out sideways
      _p.set(pan.x + Math.sin(t * 0.2 + pan.yaw) * 0.04, H - 0.16 + Math.sin(t * 0.9 + pan.yaw) * 0.012, pan.z);
      _e.set(Math.PI / 2 - 0.15 + Math.sin(t * 0.5 + pan.yaw) * 0.05, pan.yaw + t * 0.05, 0);
      _q.setFromEuler(_e);
      _m.compose(_p, _q, _s);
      this.pots.setMatrixAt(i++, _m);
    }
    this.pots.instanceMatrix.needsUpdate = true;
    this.ham.rotation.set(Math.sin(t * 0.6) * 0.06, t * 0.12, Math.sin(t * 0.47) * 0.05);
    for (const f of this.floaters) {
      const sea = this.water.levelAt(f.x);
      const afloat = sea > f.draft + 0.01;
      const bob = afloat ? Math.sin(t * 1.1 + f.ph) * 0.008 : 0;
      f.object.position.set(f.x + (afloat ? Math.sin(t * 0.07 + f.ph) * 0.15 : 0), afloat ? sea - f.draft + bob : 0.005 + f.draft * 0.3, f.z + (afloat ? Math.cos(t * 0.05 + f.ph) * 0.1 : 0));
      f.object.rotation.set(afloat ? Math.sin(t * 0.8 + f.ph) * 0.03 : 0, f.yaw + (afloat ? t * 0.03 : 0), afloat ? TRIM : 0, 'ZYX');
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.pots.geometry.dispose();
    this.potMaterial.dispose();
    this.ham.geometry.dispose();
    this.hamMaterial.dispose();
    for (const f of this.floaters) f.object.geometry.dispose();
    this.floatMaterial.dispose();
    this.pots.dispose?.();
  }
}
