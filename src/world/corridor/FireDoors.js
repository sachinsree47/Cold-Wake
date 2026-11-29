// FireDoors - the double fire doors across the corridor (brief 8.2 beat 6d, CORRIDOR.fireDoor): two painted steel
// leaves hinged at the walls that swing aft, D-pull handles on the bow face, and a canvas fire hose off the reel
// beside them tangled through both handles. The frame, the transom sign and the reel are static (build/shell.js).
//
//   new FireDoors(mats, parent, boxes)        boxes: { shut, open: [port, starboard] } colliders
//   group: THREE.Group                         both leaves and the hose
//   leaves: [port, starboard] pivot groups     handles: { x, y, z } the meeting point of the two handles (bow face)
//   hose: number      1 tangled through both handles .. 0 dragged off onto the floor       setHose(k)
//   open: number      0 shut .. 1 both leaves swung aft against the walls                  setOpen(k)
//   Both setters pose at once (NaN ignored, out of range clamped). The 'fireDoor' collider blocks until open >= 0.85;
//   from there the 'fireDoorOpen' boxes along the walls take over. The hose does not follow the leaves: drag it
//   off (setHose(0)) before opening them.
//   update(dt), dispose()

import * as THREE from 'three';
import { clamp, smoothstep, DEG } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { catlasRect } from './paint.js';
import { HZ, FIRE } from './layout.js';

const CA = (n) => catlasRect(n);
const T = FIRE.thick;
const LW = FIRE.leafW - 0.005;
const LH = FIRE.leafH;
const HANDLE_Y = 1.05;
const HANDLE_IN = 0.12; // handle centre from the meeting edge
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** One leaf in its hinge frame: x 0..T (bow face at x = T), y 0..LH, z 0..s*LW (s = +1 port leaf, -1 starboard). */
function buildLeaf(b, s) {
  const zc = (s * LW) / 2;
  const rect = CA('fireLeaf');
  b.box('catlas', 0, 0.01, Math.min(0, s * LW), T, LH, Math.max(0, s * LW), { uv: 'fit', rect: [rect[0], rect[1], rect[0] + (rect[2] - rect[0]) * 0.06, rect[3]] });
  // both big faces carry the painted leaf (flip so the vision panel sits toward the meeting edge on each)
  b.quad('catlas', '+x', T + 0.0015, LH / 2 + 0.005, zc, LW, LH - 0.01, { rect, seg: [2, 4] });
  b.quad('catlas', '-x', -0.0015, LH / 2 + 0.005, zc, LW, LH - 0.01, { rect, seg: [2, 4] });
  // D-pull handle on the bow face, near the meeting edge; a push plate on the stern face
  const steel = CA('steel');
  const hz = s * (LW - HANDLE_IN);
  b.cyl('catlas', 0.011, [T + 0.07, HANDLE_Y - 0.13, hz], [T + 0.07, HANDLE_Y + 0.13, hz], { seg: 6, rect: steel, tint: 0xe0e0d6 });
  for (const dy of [-0.13, 0.13]) b.cyl('catlas', 0.009, [T, HANDLE_Y + dy, hz], [T + 0.07, HANDLE_Y + dy, hz], { seg: 5, rect: steel, tint: 0xe0e0d6 });
  b.box('catlas', -0.004, HANDLE_Y - 0.12, hz - 0.05, 0, HANDLE_Y + 0.12, hz + 0.05, { uv: 'fit', rect: steel, tint: 0xd0d0c6 });
  // hinges at the wall edge
  for (const y of [0.3, 1.0, 1.75]) b.cyl('catlas', 0.014, [-0.006, y - 0.07, 0], [-0.006, y + 0.07, 0], { seg: 6, rect: steel, tint: 0x5a5a58 });
}

/** A tube of N rings along `points` (same topology for any path with the same point count). */
function tubeGeometry(points, radius, radial) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const g = new THREE.TubeGeometry(curve, 72, radius, radial, false);
  return g;
}

export class FireDoors {
  constructor(mats, parent, boxes) {
    this._boxes = boxes;
    this.open = 0;
    this.hose = 1;
    this._shake = 0;
    this._shakeVel = 0;
    this._geos = [];
    this.group = new THREE.Group();
    this.group.name = 'FireDoors';
    parent.add(this.group);
    const pivotX = FIRE.x - T / 2;
    this.leaves = [1, -1].map((s) => {
      const g = new THREE.Group();
      g.name = s > 0 ? 'FireDoors:port' : 'FireDoors:starboard';
      g.position.set(pivotX, 0, -s * (HZ - FIRE.post));
      const b = new GeoBatch();
      buildLeaf(b, s);
      for (const m of b.build((k) => mats.set[k], g, 'fireLeaf')) {
        m.castShadow = true;
        m.receiveShadow = true;
        this._geos.push(m.geometry);
      }
      g.userData.sign = s;
      this.group.add(g);
      return g;
    });
    // handles: where the two D-pulls stand when shut (bow face)
    this.handles = { x: pivotX + T + 0.07, y: HANDLE_Y, z: 0 };
    this._buildHose(mats);
    this._apply();
  }

  _buildHose(mats) {
    const hx = this.handles.x;
    const hz = HZ - FIRE.post - (LW - HANDLE_IN); // |z| of each handle
    const rx = FIRE.reelX;
    const reel = new THREE.Vector3(rx - 0.05, 1.18, -HZ + 0.13);
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    // tangled: off the reel, sagging across to the port handle, through it (between bar and leaf), across to the
    // starboard handle and through that, then a loop hanging down to a heap on the floor
    const tangled = [
      reel,
      V(rx - 0.25, 0.9, -0.62),
      V(hx + 0.18, 0.95, -0.36),
      V(hx - 0.035, 1.06, -hz - 0.01),
      V(hx + 0.06, 1.1, -0.02),
      V(hx - 0.035, 1.02, hz + 0.01),
      V(hx + 0.14, 0.7, 0.32),
      V(hx + 0.22, 0.28, 0.4),
      V(hx + 0.32, 0.03, 0.22),
      V(hx + 0.58, 0.03, 0.42),
      V(hx + 0.36, 0.03, 0.56),
    ];
    // dragged off: hanging from the reel into loose loops on the floor by the port wall, bow side of the doors
    const dragged = [
      reel,
      V(rx - 0.12, 0.85, -0.66),
      V(rx - 0.18, 0.4, -0.64),
      V(rx - 0.1, 0.03, -0.55),
      V(rx + 0.25, 0.03, -0.45),
      V(rx + 0.5, 0.03, -0.62),
      V(rx + 0.3, 0.03, -0.7),
      V(rx + 0.05, 0.03, -0.4),
      V(rx + 0.45, 0.03, -0.3),
      V(rx + 0.75, 0.03, -0.5),
      V(rx + 0.6, 0.03, -0.66),
    ];
    const gA = tubeGeometry(tangled, 0.024, 6);
    const gB = tubeGeometry(dragged, 0.024, 6);
    this._posA = Float32Array.from(gA.attributes.position.array);
    this._posB = Float32Array.from(gB.attributes.position.array);
    this._norA = Float32Array.from(gA.attributes.normal.array);
    this._norB = Float32Array.from(gB.attributes.normal.array);
    gB.dispose();
    const rect = CA('hoseCanvas');
    const uv = gA.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, rect[0] + (rect[2] - rect[0]) * ((uv.getX(i) * 12) % 1), rect[1] + (rect[3] - rect[1]) * uv.getY(i));
    gA.setAttribute('color', new THREE.Float32BufferAttribute(new Array(uv.count * 3).fill(1), 3));
    gA.attributes.position.setUsage(THREE.DynamicDrawUsage);
    gA.attributes.normal.setUsage(THREE.DynamicDrawUsage);
    this._hoseGeo = gA;
    this.hoseMesh = new THREE.Mesh(gA, mats.set.catlas);
    this.hoseMesh.name = 'FireDoors:hose';
    this.hoseMesh.frustumCulled = false; // the vertices move between two paths; its bounds would go stale
    this.group.add(this.hoseMesh);
  }

  setHose(k) {
    if (!finite(k)) return;
    const v = clamp(k);
    if (Math.abs(v - this.hose) > 1e-4 && this.open < 0.05) this._shakeVel += (this.hose - v) * 8;
    this.hose = v;
    this._applyHose();
  }

  setOpen(k) {
    if (!finite(k)) return;
    this.open = clamp(k);
    this._apply();
  }

  _applyHose() {
    const e = smoothstep(0, 1, this.hose);
    const P = this._hoseGeo.attributes.position;
    const N = this._hoseGeo.attributes.normal;
    const pa = P.array;
    const na = N.array;
    const A = this._posA;
    const B = this._posB;
    const NA = this._norA;
    const NB = this._norB;
    for (let i = 0; i < pa.length; i++) {
      pa[i] = B[i] + (A[i] - B[i]) * e;
      na[i] = NB[i] + (NA[i] - NB[i]) * e;
    }
    P.needsUpdate = true;
    N.needsUpdate = true;
  }

  _apply() {
    const e = smoothstep(0, 1, this.open);
    const ang = e * FIRE.openDeg * DEG;
    const shake = this._shake * 0.012;
    for (const g of this.leaves) {
      const s = g.userData.sign;
      // the port leaf (s = +1) swings with negative rotation.y, the starboard one positive: both toward -X
      g.rotation.y = -s * (ang + shake);
    }
    const shut = this.open < 0.85;
    this._boxes.shut.enabled = shut;
    for (const b of this._boxes.open) b.enabled = !shut;
  }

  update(dt) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.05);
    this._shakeVel += (-220 * this._shake - 10 * this._shakeVel) * h;
    this._shake += this._shakeVel * h;
    if (this.open < 0.05) this._apply();
  }

  dispose() {
    for (const g of this._geos) g.dispose();
    this._hoseGeo.dispose();
    this.group.removeFromParent();
  }
}
