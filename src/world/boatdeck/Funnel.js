// Funnel (WP36) - the funnel behind the deckhouse as its own object, so it can come down at the end: the casing (red,
// a black top), its lip, the steam pipe and the whistle's pipe up its forward face, the band its stays are made fast
// to, and the four stays down to eyeplates on the roof's edge over the deck. Its pivot is the middle of its foot, on
// the casing it stands in. When the bow goes under it breaks off at the foot and falls FORWARD along the ship's
// centreline (inboard of the deckhouse: it never comes over the deck itself) and crashes down on the deckhouse roof
// forward; as it goes the two after stays come taut and part at the band, and their free ends lash down across the
// deck from their eyeplates. The forward stays go slack and fall with it.
//
//   group          deck-local; pivot: the Object3D that tips (its children are the funnel)
//   fall()         it goes (once). falling: boolean; angle: radians from upright (0 .. ANGLE_DOWN, eased by gravity)
//   down: boolean  it has come down (on the roof)
//   onImpact       optional callback, called once as it strikes the roof
//   stays: [{ eye: Vector3, end: Vector3, parted, lash (0..1 the swing of a parted stay) }]   deck-local
//   stayAt(i, k, out)  a point k (0 eyeplate .. 1 band / free end) along stay i, deck-local
//   top(out), steamTop(out)    deck-local points of its top and its steam pipe's mouth, as it is now
//   update(dt)
//   dispose()

import * as THREE from 'three';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { ellipticShell } from './build/geo.js';
import { FUNNEL, WALL, WALL_H } from './layout.js';

const ANGLE_DOWN = 1.4; // it comes to rest with its lip on the roof forward, propped on the wreck of its casing
const ROPE = 0.014;
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Funnel {
  constructor(parent, mats) {
    const F = FUNNEL;
    this.group = new THREE.Group();
    this.group.name = 'funnel';
    parent.add(this.group);
    this.pivot = new THREE.Group();
    this.pivot.name = 'funnel:pivot';
    this.pivot.position.set(F.x, WALL_H + 1.1, F.z);
    this.group.add(this.pivot);
    const y0 = 0; // (the pivot is at the casing's top, WALL_H + 1.1)
    const H = F.y1 - (WALL_H + 1.1);
    const shift = -F.rake * (F.y1 - F.y0);
    this._H = H;
    this._shift = shift;
    const b = new GeoBatch();
    b.geo('funnel', ellipticShell(F.rx, F.rz, y0, H, 24, 6, shift), {});
    b.geo('paint', ellipticShell(F.rx - 0.08, F.rz - 0.08, H - 2, H + 0.02, 20, 1, shift * (2 / H), true), { at: [shift * ((H - 2) / H), 0, 0], tint: 0x0a0a0a });
    b.geo('paint', ellipticShell(F.rx + 0.08, F.rz + 0.08, H - 0.3, H, 28, 1), { at: [shift * ((H - 0.3) / H), 0, 0], tint: 0x141414 });
    // the steam pipe and its exhaust, up the forward face
    const p0 = [F.rx + 0.32, 0, 0.7];
    const p1 = [F.rx + 0.32 + shift * 1.02, H + 1.6, 0.7];
    b.cyl('paint', 0.24, p0, p1, { seg: 10, segL: 4, tint: 0xa8a090 });
    b.cyl('paint', 0.3, [p1[0], p1[1] - 0.25, p1[2]], [p1[0], p1[1] + 0.05, p1[2]], { seg: 10, tint: 0x2a2a2a });
    for (let k = 0; k < 4; k++) {
      const t = (k + 1) / 5;
      const yb = p0[1] + (p1[1] - p0[1]) * t;
      const xb = p0[0] + (p1[0] - p0[0]) * t;
      b.cyl('paint', 0.03, [xb, yb, p0[2]], [xb - 0.3, yb, p0[2]], { seg: 4, tint: 0x4a4a44 });
    }
    this._steam = new THREE.Vector3(p1[0], p1[1] + 0.1, p1[2]);
    b.cyl('paint', 0.1, [F.rx + 0.2, 0, -0.6], [F.rx + 0.2 + shift, H - 0.5, -0.6], { seg: 8, tint: 0xa8a090 });
    // the band the stays are made fast to
    const band = (F.y0 + (F.y1 - F.y0) * 0.68) - (WALL_H + 1.1);
    const bx = shift * (band / H);
    b.box('paint', bx - F.rx - 0.02, band - 0.12, -F.rz - 0.02, bx + F.rx + 0.02, band + 0.12, F.rz + 0.02, { tint: 0x1a1a1a });
    this.meshes = b.build((k) => mats.set[k], this.pivot, 'funnel');
    this._top = new THREE.Vector3(shift, H, 0);

    // the stays: band points (pivot-local) and eyeplates on the roof's edge (deck-local)
    this.stays = [
      [-0.8, 1, -12.5],
      [0.7, 1, 3.8],
      [-0.95, 0.4, -17],
      [0.9, 0.4, 8.5],
    ].map(([ax, az, ex]) => ({
      band: new THREE.Vector3(bx + ax * F.rx, band, az * F.rz),
      eye: new THREE.Vector3(ex, WALL_H + 0.18, WALL + 0.1),
      end: new THREE.Vector3(),
      aft: ex < F.x,
      parted: false,
      lash: 0,
      lashV: 0,
      len: 0,
    }));
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 4, 1, true);
    cyl.translate(0, 0.5, 0);
    this._segs = 10; // a parted stay is drawn as a whipping chain of segments
    this.ropes = new THREE.InstancedMesh(cyl, mats.track(new THREE.MeshLambertMaterial({ color: 0x2a2a28 })), this.stays.length * this._segs);
    this.ropes.name = 'funnel:stays';
    this.ropes.frustumCulled = false;
    this.group.add(this.ropes);
    this._pts = Array.from({ length: this._segs + 1 }, () => new THREE.Vector3());

    this.falling = false;
    this.down = false;
    this.angle = 0;
    this._w = 0;
    this.onImpact = null;
    this._pose();
  }

  fall() {
    if (this.falling || this.down) return;
    this.falling = true;
    this._w = 0.25; // (the lurch that breaks it off gives it its start)
  }

  top(out = new THREE.Vector3()) {
    return this.group.worldToLocal(this.pivot.localToWorld(out.copy(this._top)));
  }

  steamTop(out = new THREE.Vector3()) {
    return this.group.worldToLocal(this.pivot.localToWorld(out.copy(this._steam)));
  }

  /** A point k along stay i (0 its eyeplate .. 1 the band, or its free end once parted), deck-local. */
  stayAt(i, k, out = new THREE.Vector3()) {
    const s = this.stays[i];
    this._stayPoints(s);
    const f = Math.min(this._segs - 1e-6, Math.max(0, k) * this._segs);
    const j = Math.floor(f);
    return out.lerpVectors(this._pts[j], this._pts[j + 1], f - j);
  }

  _stayPoints(s) {
    const P = this._pts;
    const n = this._segs;
    if (!s.parted) {
      // made fast: eye to band, a little sag
      this.pivot.updateMatrix();
      _b.copy(s.band).applyMatrix4(this.pivot.matrix);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        P[i].lerpVectors(s.eye, _b, t);
        P[i].y -= 0.25 * 4 * t * (1 - t) * (this.angle > 0.02 && !s.aft ? 1 + 6 * Math.min(1, this.angle) : 1);
      }
      return;
    }
    // parted: the free end swings down and out across the deck from the eyeplate (lash 0 up toward the funnel, 1 hanging
    // down the ship's side over the rail), the wire trailing in a curve behind its end
    const L = s.len;
    const a0 = Math.atan2(s.dir0y, s.dir0z);
    const a1 = -1.25; // hanging, a little outboard of straight down
    const a = a0 + (a1 - a0) * s.lash;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const lag = 0.45 * (1 - s.lash) * t * (1 - Math.min(1, s.lashV * 0.05));
      const ai = a + (a0 - a) * lag;
      P[i].set(s.eye.x + s.dirx * L * t, s.eye.y + Math.sin(ai) * L * t, s.eye.z + Math.cos(ai) * L * t);
    }
  }

  update(dt) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.05);
    if (this.falling && !this.down) {
      // a toppling column: the angular acceleration grows as it leans
      this._w += (1.0 * Math.sin(Math.max(0.05, this.angle)) + 0.1) * h;
      this.angle += this._w * h;
      if (this.angle >= ANGLE_DOWN) {
        this.angle = ANGLE_DOWN;
        this.down = true;
        this.falling = false;
        this.onImpact?.();
      }
      // the after stays come taut and part
      for (const s of this.stays) {
        if (!s.aft || s.parted || this.angle < 0.32) continue;
        this.pivot.updateMatrix();
        _b.copy(s.band).applyMatrix4(this.pivot.matrix);
        s.parted = true;
        _d.subVectors(_b, s.eye);
        s.len = 2.6; // (parted near the eyeplate's bottlescrew: the short end whips; it comes to hang down the wall)
        _d.normalize();
        s.dirx = _d.x * 0.3;
        s.dir0y = _d.y;
        s.dir0z = _d.z;
        s.lash = 0;
        s.lashV = 0;
      }
    }
    for (const s of this.stays) {
      if (!s.parted) continue;
      // the free end: swung down by its own weight and the snap, overshooting a little, settling
      s.lashV += (9 * (1 - s.lash) - 1.6 * s.lashV) * h;
      s.lash = Math.min(1.12, s.lash + s.lashV * h);
      if (s.lash > 1.1) s.lashV = -Math.abs(s.lashV) * 0.3;
    }
    this._pose();
  }

  _seg(r, a, b) {
    _d.subVectors(b, a);
    const len = _d.length() || 1e-4;
    _q.setFromUnitVectors(UP, _d.multiplyScalar(1 / len));
    _m.compose(a, _q, _s.set(ROPE, len, ROPE));
    this.ropes.setMatrixAt(r, _m);
  }

  _pose() {
    // it falls forward: about the deck's z axis, the top toward +X
    this.pivot.rotation.set(0, 0, -this.angle);
    this.pivot.updateMatrix();
    let r = 0;
    for (const s of this.stays) {
      this._stayPoints(s);
      if (!s.parted) {
        for (let i = 0; i < this._segs; i++) this._seg(r++, this._pts[i], this._pts[i + 1]);
        continue;
      }
      // parted at the bottlescrew: the short end lashes from the eyeplate (the first segments of the chain); the long
      // part recoils up to the band and goes down with the funnel (the last segments, shrinking to a stub)
      const n = this._segs - 3;
      for (let i = 0; i < n; i++) this._seg(r++, this._pts[Math.floor((i * this._segs) / n)], this._pts[Math.floor(((i + 1) * this._segs) / n)]);
      _b.copy(s.band).applyMatrix4(this.pivot.matrix);
      s.recoil = Math.min(1, (s.recoil || 0) + 0.06);
      const stub = 1 - 0.92 * s.recoil;
      _a.copy(s.eye).sub(_b).multiplyScalar(stub).add(_b);
      for (let i = 0; i < 3; i++) {
        const p0 = new THREE.Vector3().lerpVectors(_b, _a, i / 3);
        const p1 = new THREE.Vector3().lerpVectors(_b, _a, (i + 1) / 3);
        this._seg(r++, p0, p1);
      }
    }
    this.ropes.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.group.removeFromParent();
    this.ropes.geometry.dispose();
    this.ropes.dispose();
  }
}
