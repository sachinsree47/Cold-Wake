// LinenCart - the steward's laundry hamper (brief 8.2 beat 6b): a tubular steel trolley with a canvas bag of sheets,
// four castors and a push bar, jammed diagonally across the corridor (CORRIDOR.cart). The hero shoulders it aside.
//
//   new LinenCart(materialFor, parent, collision)
//   group: THREE.Group        the cart (origin on the floor under its centre, long axis along local X)
//   push: number              0 jammed .. 1 shouldered aside against the starboard wall (read-only)
//   setPush(k)                poses the cart at once along its swing (centre and heading eased between the two ends,
//                             castors rolling and swivelling) and moves its colliders; the body rocks on its springs
//                             in update(). NaN is ignored, out-of-range input clamped.
//   boxes                     its colliders (tag 'cart'): 7 x 2 boxes that follow the rotated footprint
//   update(dt), dispose()

import * as THREE from 'three';
import { clamp, smoothstep, lerp, DEG } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { catlasRect } from './paint.js';
import { CART } from './layout.js';

const CA = (n) => catlasRect(n);
const NU = 7;
const NV = 2;
const WHEEL_R = 0.06;
const FRAME = 0x5a6670;
const LINEN = 0xeee8da;

function buildBody(b) {
  const L = CART.L / 2;
  const W = CART.W / 2;
  const top = CART.H;
  const steel = CA('steel');
  const tube = (p0, p1, r = 0.014) => b.cyl('catlas', r, p0, p1, { seg: 6, rect: steel, tint: FRAME });
  // the frame: corner posts, top and bottom rails, the push bar at the aft end
  const base = WHEEL_R * 2 + 0.03;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) tube([sx * L, base, sz * W], [sx * L, top, sz * W]);
    tube([sx * L, top, -W], [sx * L, top, W]);
    tube([sx * L, base, -W], [sx * L, base, W]);
  }
  for (const sz of [-1, 1]) {
    tube([-L, top, sz * W], [L, top, sz * W]);
    tube([-L, base, sz * W], [L, base, sz * W]);
  }
  // push bar
  tube([-L, top - 0.05, -W], [-L - 0.12, top + 0.08, -W], 0.012);
  tube([-L, top - 0.05, W], [-L - 0.12, top + 0.08, W], 0.012);
  tube([-L - 0.12, top + 0.08, -W], [-L - 0.12, top + 0.08, W], 0.017);
  // castor plates
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('catlas', sx * (L - 0.04) - 0.04, base - 0.012, sz * (W - 0.03) - 0.035, sx * (L - 0.04) + 0.04, base, sz * (W - 0.03) + 0.035, { uv: 'fit', rect: steel, tint: 0x3a3a3c });
  // the canvas bag, sagging inside the frame: outside and inside
  const canvas = CA('canvas');
  const bx = L - 0.025;
  const bz = W - 0.025;
  const bag0 = base + 0.06;
  b.box('catlas', -bx, bag0, -bz, bx, top - 0.02, bz, { uv: 'fit', rect: canvas, tint: 0xd8cfb4, skip: 'py', grad: [0.75, 1] });
  b.geo('catlas', new THREE.BoxGeometry(bx * 2 - 0.01, top - 0.02 - bag0 - 0.01, bz * 2 - 0.01), { at: [0, (top - 0.02 + bag0) / 2 + 0.005, 0], rect: canvas, tint: 0xa89c80, flip: true });
  // a heap of sheets in it
  const white = CA('white');
  for (const [x, z, s, h] of [[-0.35, 0.05, 0.36, 0.14], [0.05, -0.08, 0.42, 0.16], [0.42, 0.1, 0.3, 0.12], [-0.05, 0.16, 0.3, 0.1]]) { // prettier-ignore
    b.geo('catlas', new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), { at: [x, top - 0.1, z], scale: [s, h, s * 0.7], rect: white, tint: LINEN });
  }
  // sheets spilling over the bow-side rim and down the side, one trailing to the floor
  const drape = (x, side, w, drop, tint) => {
    const g = new THREE.PlaneGeometry(w, drop, 1, 6);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = (p.getY(i) + drop / 2) / drop; // 1 at the rim, 0 at the bottom
      const bulge = Math.sin(v * Math.PI) * 0.05 + (1 - v) * 0.04;
      p.setXYZ(i, p.getX(i), p.getY(i), bulge);
    }
    g.computeVertexNormals();
    b.geo('catlas', g, { at: [x, top - drop / 2 + 0.03, side * (W + 0.012)], rot: [0, side > 0 ? 0 : Math.PI, 0], rect: white, tint });
  };
  drape(0.25, 1, 0.42, 0.55, LINEN);
  drape(-0.3, 1, 0.3, 0.32, 0xe4dccc);
  drape(0.1, -1, 0.38, 0.62, LINEN);
  // the one on the floor, hanging off the bow end
  const fg = new THREE.PlaneGeometry(0.5, 0.9, 1, 8);
  const fp = fg.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const v = (fp.getY(i) + 0.45) / 0.9; // 0 = far end on the floor .. 1 = at the rim
    const y = v < 0.45 ? 0.012 : 0.012 + (v - 0.45) / 0.55 * (top - 0.02);
    const xo = v < 0.45 ? (0.45 - v) * 0.9 : 0;
    fp.setXYZ(i, fp.getX(i), y, xo + 0.012 + Math.sin(v * 9) * 0.01);
  }
  fg.computeVertexNormals();
  b.geo('catlas', fg, { at: [L + 0.005, 0, 0.05], rot: [0, Math.PI / 2, 0], rect: white, tint: 0xe8e2d2 });
}

function wheelGeometry() {
  const g = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.035, 12);
  g.rotateX(Math.PI / 2); // axle along local Z
  const uv = g.attributes.uv;
  const r = CA('rubber');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, r[0] + (r[2] - r[0]) * uv.getX(i), r[1] + (r[3] - r[1]) * uv.getY(i));
  const n = g.attributes.position.count;
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n * 3).fill(1), 3));
  return g;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);

export class LinenCart {
  constructor(materialFor, parent, collision) {
    this.push = 0;
    this._spin = 0;
    this._swivel = 0;
    this._rock = 0;
    this._rockVel = 0;
    this._last = null;
    this.group = new THREE.Group();
    this.group.name = 'LinenCart';
    this.body = new THREE.Group();
    this.body.name = 'LinenCart:body';
    this.group.add(this.body);
    const b = new GeoBatch();
    buildBody(b);
    this.meshes = b.build(materialFor, this.body, 'cart');
    for (const m of this.meshes) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
    this._wheelGeo = wheelGeometry();
    this.wheels = new THREE.InstancedMesh(this._wheelGeo, materialFor('catlas'), 4);
    this.wheels.name = 'LinenCart:castors';
    this.wheels.castShadow = false;
    this.group.add(this.wheels);
    parent.add(this.group);
    this.boxes = [];
    for (let i = 0; i < NU * NV; i++) this.boxes.push(collision.addBox({ min: [0, 0, 0], max: [0, CART.H + 0.08, 0], tag: 'cart' }));
    this._pose(0);
  }

  /** 0 jammed .. 1 shouldered aside. */
  setPush(k) {
    if (!(typeof k === 'number' && Number.isFinite(k))) return;
    const v = clamp(k);
    const d = v - this.push;
    this.push = v;
    if (Math.abs(d) > 1e-5) this._rockVel += clamp(d * 20, -2, 2);
    this._pose(v);
  }

  _pose(k) {
    const e = smoothstep(0, 1, k);
    const J = { x: CART.x, z: 0, deg: CART.jamDeg };
    const S = CART.aside;
    // the forward-starboard end, wedged against the wall, is the pivot: the aft-port end swings round to the wall
    const deg = lerp(J.deg, S.deg, e);
    const x = lerp(J.x, S.x, e) - Math.sin(e * Math.PI) * 0.12;
    const z = lerp(J.z, S.z, e);
    if (this._last) {
      const dist = Math.hypot(x - this._last.x, z - this._last.z) + Math.abs(deg - this._last.deg) * DEG * CART.L * 0.4;
      this._spin += dist / WHEEL_R;
      this._swivel = clamp(this._swivel + (deg - this._last.deg) * 0.08, -1.2, 1.2);
    }
    this._last = { x, z, deg };
    this.group.position.set(x, 0, z);
    this.group.rotation.y = deg * DEG;
    this._wheels();
    // colliders: the rotated footprint cut into NU x NV cells, each cell's axis-aligned bounds
    const th = deg * DEG;
    const c = Math.cos(th);
    const s = Math.sin(th);
    const hu = CART.L / NU / 2;
    const hv = CART.W / NV / 2;
    const ex = Math.abs(c) * hu + Math.abs(s) * hv;
    const ez = Math.abs(s) * hu + Math.abs(c) * hv;
    let i = 0;
    for (let iu = 0; iu < NU; iu++) {
      for (let iv = 0; iv < NV; iv++) {
        const u = -CART.L / 2 + (iu + 0.5) * (CART.L / NU);
        const v = -CART.W / 2 + (iv + 0.5) * (CART.W / NV);
        const wx = x + u * c + v * s;
        const wz = z - u * s + v * c;
        const bx = this.boxes[i++];
        bx.min.x = wx - ex;
        bx.max.x = wx + ex;
        bx.min.z = wz - ez;
        bx.max.z = wz + ez;
      }
    }
  }

  _wheels() {
    const L = CART.L / 2 - 0.04;
    const W = CART.W / 2 - 0.03;
    let i = 0;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        _e.set(0, this._swivel * (sx > 0 ? 1 : 0.4), -this._spin);
        _q.setFromEuler(_e);
        _m.compose(_p.set(sx * L + 0.02, WHEEL_R, sz * W), _q, _s);
        this.wheels.setMatrixAt(i++, _m);
      }
    }
    this.wheels.instanceMatrix.needsUpdate = true;
  }

  update(dt) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.05);
    this._rockVel += (-90 * this._rock - 5 * this._rockVel) * h;
    this._rock += this._rockVel * h;
    this.body.rotation.x = this._rock * 0.06;
    this.body.rotation.z = this._rock * 0.02;
  }

  dispose() {
    for (const m of this.meshes) m.geometry.dispose();
    this._wheelGeo.dispose();
    this.wheels.dispose();
    this.group.removeFromParent();
  }
}
