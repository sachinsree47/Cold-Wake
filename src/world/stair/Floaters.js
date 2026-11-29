// Floaters - what was on the floor of the grand staircase hall and floats now that the sea stands in it (Part 4):
// two dining chairs (one upright and wallowing, one on its side), the potted palm that was knocked over (out of its
// jardiniere), a steamer trunk, a small round table upside down and a gentleman's hat. They ride the surface, bob,
// rock and turn slowly, drift with the current the level sets, and are shoved aside by whoever wades through them.
// They are circles in plan (radius = the true plan extent of the posed model), kept apart from each other, inside
// the walls, out of the newel posts (the bronze figure stands on the port one), the planted palms in their heavy
// pots, the burst lobby doors and the banisters, and off any tread that stands higher than their draught.
//
//   new Floaters(parent, mats)
//   items             [{ object, x, z, radius, kind, vx, vz, draft }]   object: the Object3D at the waterline over
//                     (x, z); x / z are live (stair-local)
//   setLevel(y)       the water's y (NaN ignored, clamped -0.5 .. topY + 0.5); the level gives it every frame
//   level             number
//   push(x, z, radius, vx, vz) -> count   a body of that radius at (x, z) moving at (vx, vz) m/s: every floater it
//                     overlaps is moved out along the line between them and given some of its speed (all of it
//                     along that line), then all are separated and kept in; NaN arguments: nothing, returns 0
//   current           { x, z } m/s: the drift of the water (the level sets it)
//   update(dt, time)  drift, drag, bob, turn, constraints; a no-op for dt <= 0 or NaN
//   overlaps()        the largest overlap between two floaters now (metres, 0 when none: for tests)
//   dispose()         their geometries (the material is the set's)

import * as THREE from 'three';
import { RNG, clamp } from '../../core/mathx.js';
import { HZ, SZ, X0, X1, STAIR, TREADS, NEWELS, LOBBY_DOORS, stairHeightAt } from './layout.js';
import { debrisGeometry } from './debris.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const DRAG = 0.9; // 1/s: how quickly a floater takes up the current's speed
const MARGIN = 0.02;

/** Where each floater starts (hall, stair-local) and how it floats: model, rotation, the fraction of its height under. */
export const FLOATER_SPECS = [
  { kind: 'chair', x: -2.25, z: -1.25, rot: [0.28, 0.6, 0.16], under: 0.42 },
  { kind: 'chair', x: -0.95, z: 1.45, rot: [Math.PI / 2, 2.2, 0.0], under: 0.55 },
  { kind: 'palm', x: -3.05, z: -1.95, rot: [0.08, -0.4, 0.05], under: 0.5 },
  { kind: 'trunk', x: -1.6, z: 0.25, rot: [0.03, 0.35, -0.05], under: 0.66 },
  { kind: 'table', x: -0.7, z: -0.75, rot: [Math.PI - 0.12, 0.4, 0.08], under: 0.1 },
  { kind: 'hat', x: -2.7, z: 0.95, rot: [0.12, 1.0, -0.08], under: 0.35 },
];

/** Things in the water that do not move: circles { x, z, r } and segments { ax, az, bx, bz, t }. */
function obstacles() {
  const circles = [];
  for (const s of [-1, 1]) for (const nx of NEWELS) circles.push({ x: nx, z: s * SZ, r: 0.17 });
  // the planted palms in their jardinieres (hall starboard corner, both landings, the top landing)
  // (the pot, and most of the fronds over it)
  for (const [x, z] of [[-3.45, 2.12], [STAIR.f1x1 + 0.3, 2.25], [STAIR.f2x0 - 0.35, -2.25], [X1 - 0.4, 2.22]]) circles.push({ x, z, r: 0.42 });
  const segs = [];
  // the banisters from the foot newel to the bow wall
  for (const s of [-1, 1]) segs.push({ ax: NEWELS[0], az: s * SZ, bx: X1, bz: s * SZ, t: 0.06 });
  // the burst lobby doors, thrown back into the hall
  const half = LOBBY_DOORS.w / 2;
  for (const [s, deg] of [[-1, LOBBY_DOORS.openPort], [1, LOBBY_DOORS.openStbd]]) {
    const a = (deg * Math.PI) / 180;
    const hz = s * half;
    segs.push({ ax: X0, az: hz, bx: X0 + Math.sin(a) * (half - 0.01), bz: hz - s * Math.cos(a) * (half - 0.01), t: 0.04 });
  }
  return { circles, segs };
}

/** The first x (going up the stairs) where the floor stands higher than y. */
function shoreX(y) {
  if (y < 0) return STAIR.f1x0;
  for (const t of TREADS) if (t.y > y) return t.x0;
  return X1;
}

export class Floaters {
  constructor(parent, mats, opts = {}) {
    this.level = 0.95;
    this.current = { x: 0, z: 0 };
    this._t = 0;
    this._rng = new RNG(3301);
    this.group = new THREE.Group();
    this.group.name = 'Floaters';
    parent.add(this.group);
    this._obs = obstacles();
    this.items = [];
    const m4 = new THREE.Matrix4();
    const specs = opts.specs || FLOATER_SPECS;
    for (const sp of specs) {
      const g = debrisGeometry(sp.kind);
      g.applyMatrix4(m4.makeRotationFromEuler(new THREE.Euler(sp.rot[0], sp.rot[1], sp.rot[2], 'YXZ')));
      g.computeBoundingBox();
      const bb = g.boundingBox;
      const cx = (bb.min.x + bb.max.x) / 2;
      const cz = (bb.min.z + bb.max.z) / 2;
      const yOff = -(bb.min.y + sp.under * (bb.max.y - bb.min.y));
      g.translate(-cx, yOff, -cz);
      // the true plan radius of the posed model
      const P = g.attributes.position;
      let r = 0;
      for (let i = 0; i < P.count; i++) r = Math.max(r, Math.hypot(P.getX(i), P.getZ(i)));
      const mesh = new THREE.Mesh(g, mats.set.atlas);
      mesh.name = `floater:${sp.kind}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const object = new THREE.Group();
      object.name = `Floater:${sp.kind}`;
      object.rotation.order = 'YXZ';
      object.add(mesh);
      this.group.add(object);
      const r0 = this._rng;
      this.items.push({
        object,
        mesh,
        kind: sp.kind,
        x: sp.x,
        z: sp.z,
        radius: r + MARGIN,
        draft: -(bb.min.y + yOff) + 0.0,
        vx: 0,
        vz: 0,
        yaw: 0,
        yawRate: 0,
        turn: r0.sign() * r0.range(0.03, 0.07), // a slow turn of its own (rad/s)
        phase: r0.range(0, 6.28),
        mass: Math.max(0.02, r * r),
      });
    }
    this._constrain(4);
    this._pose(0);
  }

  setLevel(y) {
    if (!finite(y)) return;
    this.level = clamp(y, -0.5, STAIR.topY + 0.5);
  }

  push(x, z, radius, vx, vz) {
    if (!finite(x) || !finite(z) || !finite(radius) || !finite(vx) || !finite(vz)) return 0;
    const r = Math.max(0, radius);
    let n = 0;
    for (const f of this.items) {
      let dx = f.x - x;
      let dz = f.z - z;
      let d = Math.hypot(dx, dz);
      const min = r + f.radius;
      if (d >= min) continue;
      n++;
      if (d < 1e-6) {
        // dead centre: out along the body's motion, or to starboard
        const s = Math.hypot(vx, vz);
        dx = s > 1e-6 ? vx / s : 0;
        dz = s > 1e-6 ? vz / s : 1;
        d = 1;
      } else {
        dx /= d;
        dz /= d;
      }
      f.x = x + dx * min;
      f.z = z + dz * min;
      // all of the body's speed along the line between them, some of the rest; a turn from the glancing part
      const vn = vx * dx + vz * dz;
      const tx = vx - vn * dx;
      const tz = vz - vn * dz;
      const fn = f.vx * dx + f.vz * dz;
      if (vn > fn) {
        f.vx += (vn - fn) * dx;
        f.vz += (vn - fn) * dz;
      }
      f.vx += tx * 0.25;
      f.vz += tz * 0.25;
      f.yawRate += clamp((dx * tz - dz * tx) * 0.8, -1.2, 1.2);
    }
    if (n) this._constrain(6);
    return n;
  }

  /** Apart from each other, out of the fixed things, inside the walls, off the dry treads. */
  _constrain(iters) {
    const items = this.items;
    const { circles, segs } = this._obs;
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < items.length; i++) {
        const a = items[i];
        for (let j = i + 1; j < items.length; j++) {
          const b = items[j];
          let dx = b.x - a.x;
          let dz = b.z - a.z;
          const d = Math.hypot(dx, dz);
          const min = a.radius + b.radius;
          if (d >= min) continue;
          if (d < 1e-6) {
            dx = 1;
            dz = 0;
          } else {
            dx /= d;
            dz /= d;
          }
          const over = min - d;
          const wa = b.mass / (a.mass + b.mass);
          const wb = 1 - wa;
          a.x -= dx * over * wa;
          a.z -= dz * over * wa;
          b.x += dx * over * wb;
          b.z += dz * over * wb;
          // inelastic: they share their speed along the line
          const va = a.vx * dx + a.vz * dz;
          const vb = b.vx * dx + b.vz * dz;
          if (va > vb) {
            const vm = va * (1 - wa) + vb * wa;
            a.vx += (vm - va) * dx;
            a.vz += (vm - va) * dz;
            b.vx += (vm - vb) * dx;
            b.vz += (vm - vb) * dz;
          }
        }
      }
      for (const f of items) {
        for (const c of circles) {
          const dx = f.x - c.x;
          const dz = f.z - c.z;
          const d = Math.hypot(dx, dz);
          const min = f.radius + c.r;
          if (d >= min) continue;
          const nx = d > 1e-6 ? dx / d : 1;
          const nz = d > 1e-6 ? dz / d : 0;
          f.x = c.x + nx * min;
          f.z = c.z + nz * min;
          this._stop(f, nx, nz);
        }
        for (const s of segs) {
          const ex = s.bx - s.ax;
          const ez = s.bz - s.az;
          const L2 = ex * ex + ez * ez;
          const u = clamp(((f.x - s.ax) * ex + (f.z - s.az) * ez) / L2);
          const px = s.ax + ex * u;
          const pz = s.az + ez * u;
          let dx = f.x - px;
          let dz = f.z - pz;
          const d = Math.hypot(dx, dz);
          const min = f.radius + s.t;
          if (d >= min) continue;
          if (d < 1e-6) {
            // on the line: to the side its centre came from (toward the middle of the hall)
            dx = -ez;
            dz = ex;
            const l = Math.hypot(dx, dz);
            dx /= l;
            dz /= l;
            if (dx * -f.x + dz * -f.z < 0) {
              dx = -dx;
              dz = -dz;
            }
          } else {
            dx /= d;
            dz /= d;
          }
          f.x = px + dx * min;
          f.z = pz + dz * min;
          this._stop(f, dx, dz);
        }
        // the walls, and the treads that stand out of the water by more than its draught
        const xmax = Math.min(X1, shoreX(this.level - f.draft)) - f.radius;
        if (f.x > xmax) {
          f.x = xmax;
          this._stop(f, -1, 0);
        }
        if (f.x < X0 + f.radius) {
          f.x = X0 + f.radius;
          this._stop(f, 1, 0);
        }
        if (f.z > HZ - f.radius) {
          f.z = HZ - f.radius;
          this._stop(f, 0, -1);
        }
        if (f.z < -HZ + f.radius) {
          f.z = -HZ + f.radius;
          this._stop(f, 0, 1);
        }
      }
    }
  }

  /** Kill the speed into a surface whose outward normal is (nx, nz) (a little bounce). */
  _stop(f, nx, nz) {
    const vn = f.vx * nx + f.vz * nz;
    if (vn < 0) {
      f.vx -= vn * 1.2 * nx;
      f.vz -= vn * 1.2 * nz;
    }
  }

  _pose(t) {
    for (const f of this.items) {
      const o = f.object;
      const floor = stairHeightAt(f.x);
      const y = Math.max(this.level, floor + f.draft);
      const afloat = this.level > floor + f.draft - 0.01;
      const bob = afloat ? 0.018 * Math.sin(t * 1.3 + f.phase) + 0.008 * Math.sin(t * 2.9 + f.phase * 2) : 0;
      o.position.set(f.x, y + bob, f.z);
      o.rotation.set(afloat ? 0.05 * Math.sin(t * 0.9 + f.phase) : 0, f.yaw, afloat ? 0.05 * Math.sin(t * 1.1 + f.phase * 1.7) : 0);
    }
  }

  overlaps() {
    let worst = 0;
    for (let i = 0; i < this.items.length; i++) {
      for (let j = i + 1; j < this.items.length; j++) {
        const a = this.items[i];
        const b = this.items[j];
        worst = Math.max(worst, a.radius + b.radius - Math.hypot(a.x - b.x, a.z - b.z));
      }
    }
    return Math.max(0, worst);
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = finite(time) ? time : this._t + h;
    const k = 1 - Math.exp(-DRAG * h);
    const cx = finite(this.current?.x) ? this.current.x : 0;
    const cz = finite(this.current?.z) ? this.current.z : 0;
    const spin = Math.exp(-0.7 * h);
    for (const f of this.items) {
      const floor = stairHeightAt(f.x);
      const afloat = this.level > floor + f.draft - 0.01;
      if (afloat) {
        f.vx += (cx - f.vx) * k;
        f.vz += (cz - f.vz) * k;
      } else {
        // aground: it stops
        f.vx *= 1 - Math.min(1, 6 * h);
        f.vz *= 1 - Math.min(1, 6 * h);
      }
      f.x += f.vx * h;
      f.z += f.vz * h;
      f.yawRate *= spin;
      if (afloat) f.yaw += (f.yawRate + f.turn * (0.6 + 0.4 * Math.sin(this._t * 0.13 + f.phase))) * h;
    }
    this._constrain(4);
    this._pose(this._t);
  }

  dispose() {
    for (const f of this.items) f.mesh.geometry.dispose();
    this.group.removeFromParent();
  }
}
