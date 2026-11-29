// Debris - the cabin's loose props once the water reaches them.
//
// Each prop is left exactly where it rests until the water at its spot lifts it (depth + floatHeight > rest height).
// Afloat it rides the surface (local y = depth + floatHeight + a small bob on three overlapping periods), stays level
// with the WORLD rather than the tilted floor, rocks, turns slowly and drifts with a lazy circulation plus pushes from
// wakes, splashes and the surge. It is kept inside the cabin walls, out of furniture footprints whose tops are above
// it, and apart from other debris. When the water falls it sinks back onto whatever is under it (floor or furniture).
//
// Positions are in the prop's parent frame, which the cabin contract makes the cabin-local (= room-local) frame.

import * as THREE from 'three';
import { mulberry32, clamp, damp } from '../../core/mathx.js';

const UP = new THREE.Vector3(0, 1, 0);
const SINK_SPEED = 0.7; // m/s a stranded prop settles at
const PUSH_RADIUS = 0.75;

const _qParent = new THREE.Quaternion();
const _qHeading = new THREE.Quaternion();
const _qYaw = new THREE.Quaternion();
const _qRock = new THREE.Quaternion();
const _qRest = new THREE.Quaternion();
const _qFloat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _fwd = new THREE.Vector3();

function inside(fp, x, z, pad = 0) {
  return x > fp.minX - pad && x < fp.maxX + pad && z > fp.minZ - pad && z < fp.maxZ + pad;
}

export class Debris {
  /**
   * @param {{ depthAt(x: number, z: number): number, wave: import('./WaveField.js').WaveField, layout: object }} flood
   *        flood.layout (layout.js) gives the furniture footprints and the box of walls the props stay inside
   */
  constructor(flood) {
    this.flood = flood;
    this.items = [];
    this.footprints = flood.layout?.footprints || [];
    const box = flood.layout?.box || { halfX: 1e6, halfZ: 1e6 };
    this.halfX = box.halfX;
    this.halfZ = box.halfZ;
  }

  set(list) {
    this.items = (list || [])
      .filter((p) => p && p.object)
      .map((p, i) => {
        const rnd = mulberry32(9001 + i * 131);
        const o = p.object;
        const restY = Number.isFinite(p.restY) ? p.restY : o.position.y;
        const x = o.position.x;
        const z = o.position.z;
        // resting on top of a piece of furniture, or standing in a footprint (it IS that furniture, or sits under it)
        let support = 0;
        const own = new Set();
        for (const fp of this.footprints) {
          if (!inside(fp, x, z)) continue;
          if (restY >= fp.top - 0.02 && restY - fp.top < 0.4) support = Math.max(support, fp.top);
          else own.add(fp);
        }
        return {
          object: o,
          restY,
          floatHeight: Number.isFinite(p.floatHeight) ? p.floatHeight : 0,
          radius: Math.max(0.03, p.radius || 0.15),
          bottomOffset: restY - support,
          own,
          lifted: false,
          x,
          z,
          y: o.position.y,
          vx: 0,
          vz: 0,
          yaw: 0,
          yawVel: (rnd() - 0.5) * 0.25,
          afloat: 0,
          q0: o.quaternion.clone(),
          phase: [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28, rnd() * 6.28, rnd() * 6.28],
          swirl: rnd() < 0.5 ? 1 : -1,
        };
      });
  }

  /** Height the prop's origin rests at over (x, z) when no water holds it up. */
  _restAt(p, x, z) {
    const bottom = p.y - p.bottomOffset;
    let support = 0;
    for (const fp of this.footprints) {
      if (!p.own.has(fp) && inside(fp, x, z) && bottom >= fp.top - 0.05) support = Math.max(support, fp.top);
    }
    return support + p.bottomOffset;
  }

  update(dt, time) {
    const { flood } = this;
    const wave = flood.wave;
    const pushes = wave.pushes;
    const surge = wave.surgeFront;

    for (const p of this.items) {
      const depth = flood.depthAt(p.x, p.z);
      const floatY = depth + p.floatHeight;
      const rest = this._restAt(p, p.x, p.z);
      const buoyant = floatY > rest;
      if (!p.lifted) {
        if (!buoyant) continue;
        p.lifted = true;
        p.x = p.object.position.x;
        p.z = p.object.position.z;
        p.y = p.object.position.y;
      }
      p.afloat = damp(p.afloat, buoyant ? 1 : 0, buoyant ? 3 : 6, dt);

      if (buoyant && dt > 0) {
        // lazy circulation round the room plus a slow wander
        const r = Math.hypot(p.x, p.z) + 0.3;
        let ax = (-p.z / r) * 0.045 * p.swirl + Math.sin(time * 0.13 + p.phase[3]) * 0.025 - p.vx;
        let az = (p.x / r) * 0.045 * p.swirl + Math.cos(time * 0.11 + p.phase[4]) * 0.025 - p.vz;
        ax *= 0.5;
        az *= 0.5;
        for (const w of pushes) {
          const dx = p.x - w.x;
          const dz = p.z - w.z;
          const d = Math.hypot(dx, dz);
          if (d < PUSH_RADIUS && d > 1e-4) {
            const k = (w.speed * 1.4 + 0.15) * (1 - d / PUSH_RADIUS);
            ax += (dx / d) * k;
            az += (dz / d) * k;
            // a glancing push spins it: the sign depends on which side of the body it is on
            p.yawVel += Math.sign(dx * az - dz * ax || 1) * k * dt * 1.5;
          }
        }
        if (surge.active) {
          const dx = p.x - surge.x;
          const dz = p.z - surge.z;
          const d = Math.hypot(dx, dz) + 1e-4;
          const u = (d - surge.radius) / 0.6;
          const k = surge.amp * 22 * Math.exp(-u * u);
          ax += (dx / d) * k;
          az += (dz / d) * k;
          p.yawVel += k * dt * 0.8 * p.swirl;
        }
        p.vx += ax * dt;
        p.vz += az * dt;
        const sp = Math.hypot(p.vx, p.vz);
        if (sp > 1.2) {
          p.vx *= 1.2 / sp;
          p.vz *= 1.2 / sp;
        }
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.yawVel = damp(p.yawVel, 0.12 * p.swirl, 0.4, dt);
        p.yaw += p.yawVel * dt;
        this._collide(p, depth);
      } else if (!buoyant) {
        p.vx = damp(p.vx, 0, 8, dt);
        p.vz = damp(p.vz, 0, 8, dt);
      }

      const a = p.afloat;
      const bob =
        a * (0.011 * Math.sin(time * 1.55 + p.phase[0]) + 0.006 * Math.sin(time * 2.7 + p.phase[1]) + 0.003 * Math.sin(time * 4.3 + p.phase[2]));
      const target = Math.max(this._restAt(p, p.x, p.z), floatY + bob);
      p.y = target >= p.y ? target : Math.max(target, p.y - SINK_SPEED * dt);

      const o = p.object;
      o.position.set(p.x, p.y, p.z);
      this._orient(p, time);
    }

    this._separate();
  }

  /** Walls, furniture footprints (while their tops stand above the prop) and the corridor-side wall. */
  _collide(p, depth) {
    const r = p.radius;
    const bottom = depth + p.floatHeight - p.bottomOffset;
    for (const fp of this.footprints) {
      if (p.own.has(fp) || bottom >= fp.top || !inside(fp, p.x, p.z, r)) continue;
      const pushL = p.x - (fp.minX - r);
      const pushR = fp.maxX + r - p.x;
      const pushB = p.z - (fp.minZ - r);
      const pushF = fp.maxZ + r - p.z;
      const m = Math.min(pushL, pushR, pushB, pushF);
      if (m === pushL) {
        p.x -= pushL;
        p.vx = -Math.abs(p.vx) * 0.3;
      } else if (m === pushR) {
        p.x += pushR;
        p.vx = Math.abs(p.vx) * 0.3;
      } else if (m === pushB) {
        p.z -= pushB;
        p.vz = -Math.abs(p.vz) * 0.3;
      } else {
        p.z += pushF;
        p.vz = Math.abs(p.vz) * 0.3;
      }
    }
    const mx = Math.max(0, this.halfX - r);
    const mz = Math.max(0, this.halfZ - r);
    if (Math.abs(p.x) > mx) {
      p.x = clamp(p.x, -mx, mx);
      p.vx *= -0.3;
    }
    if (Math.abs(p.z) > mz) {
      p.z = clamp(p.z, -mz, mz);
      p.vz *= -0.3;
    }
  }

  _separate() {
    const items = this.items;
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      if (!a.lifted || a.afloat < 0.5) continue;
      for (let j = i + 1; j < items.length; j++) {
        const b = items[j];
        if (!b.lifted || b.afloat < 0.5) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        const min = (a.radius + b.radius) * 0.9;
        if (d >= min || d < 1e-5) continue;
        const push = (min - d) * 0.5;
        const nx = dx / d;
        const nz = dz / d;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
        const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        if (rel < 0) {
          a.vx += nx * rel * 0.5;
          a.vz += nz * rel * 0.5;
          b.vx -= nx * rel * 0.5;
          b.vz -= nz * rel * 0.5;
        }
        a.object.position.x = a.x;
        a.object.position.z = a.z;
        b.object.position.x = b.x;
        b.object.position.z = b.z;
      }
    }
    for (const p of items) {
      if (!p.lifted) continue;
      const mx = Math.max(0, this.halfX - p.radius);
      const mz = Math.max(0, this.halfZ - p.radius);
      p.x = clamp(p.x, -mx, mx);
      p.z = clamp(p.z, -mz, mz);
      p.object.position.x = p.x;
      p.object.position.z = p.z;
    }
  }

  /** Blend between resting on the (tilted) floor and floating level with the world. */
  _orient(p, time) {
    const o = p.object;
    _qYaw.setFromAxisAngle(UP, p.yaw);
    _qRest.copy(_qYaw).multiply(p.q0);
    if (p.afloat < 0.001 || !o.parent) {
      o.quaternion.copy(_qRest);
      return;
    }
    // small light things rock more than big ones
    const amp = clamp(0.05 / Math.max(p.radius, 0.08), 0.06, 0.4) * 0.22;
    _euler.set(
      amp * (Math.sin(time * 1.3 + p.phase[1]) + 0.5 * Math.sin(time * 2.3 + p.phase[2])),
      0,
      amp * (Math.sin(time * 1.1 + p.phase[0]) + 0.5 * Math.sin(time * 1.9 + p.phase[3])),
    );
    _qRock.setFromEuler(_euler);
    o.parent.getWorldQuaternion(_qParent);
    _fwd.set(0, 0, 1).applyQuaternion(_qParent);
    _qHeading.setFromAxisAngle(UP, Math.atan2(_fwd.x, _fwd.z));
    // world = heading * rock * yaw * q0  ->  local = parent^-1 * world
    _qFloat.copy(_qHeading).multiply(_qRock).multiply(_qYaw).multiply(p.q0);
    _qFloat.premultiply(_qParent.invert());
    o.quaternion.slerpQuaternions(_qRest, _qFloat, p.afloat);
  }

  dispose() {
    this.items = [];
  }
}
