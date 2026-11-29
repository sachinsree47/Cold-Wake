// Boat - the last lifeboat hanging outboard on its two davits (build/lifeboat.js draws her).
//
//   group                  the boat's root (deck-local; the hanging pose is on its child `hang`)
//   setTilt(k), tilt       1 = hanging crooked, her bow end ~0.9 m HIGHER than her stern (her forward fall jammed in
//                          its head block while the after fall was lowered) .. 0 = level, her gunwale just under the
//                          deck's level, ready to load
//   setSwing(m), swing     she swings on her falls, m metres outboard (+) or in (-); parallel falls keep her level
//   fallLen                the falls' length up (head block to hook), her swing's pendulum
//   setLower(k), lower     0 = at the deck edge .. 1 = lowered `drop` metres, the falls paying out. Both pose at once.
//                          As she leaves the deck edge the bowsing-in tackles are let go and she swings out to hang
//                          clear of the ship's side (`swingOut` metres further outboard).
//   drop                   metres
//   jolt(strength = 1)     she lurches and swings on her falls, then settles
//   seat                   Object3D on the amidships thwart's inboard end: origin where the boy SITS, +Z the way he
//                          faces (aft along the boat)
//   away(), isAway         the falls are cast off; she is no longer drawn hanging
//   ADDITIONS: sternEnd, bowEnd (Object3Ds at her two ends, gunwale height), hooks (two Object3Ds, the lifting hooks),
//              lanternPos (boat-local), swingOut

import * as THREE from 'three';
import { clamp, smoothstep } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { BOAT } from './layout.js';
import { buildLifeboat, HULL, SEAT } from './build/lifeboat.js';

const TILT_DROP = 0.9; // bow end below stern end at tilt 1

export class Boat {
  constructor(parent, mats, opts = {}) {
    this.group = new THREE.Group();
    this.group.name = 'boat';
    parent.add(this.group);
    this.hang = new THREE.Group();
    this.hang.name = 'boat:hang';
    this.group.add(this.hang);
    this.hull = new THREE.Group();
    this.hull.name = 'boat:hull';
    this.hang.add(this.hull);
    const b = new GeoBatch();
    const { lantern } = buildLifeboat(b, opts.seed ?? 15);
    this.lanternPos = new THREE.Vector3(...lantern);
    this.meshes = b.build((k) => mats.set[k], this.hull, 'boat');
    for (const m of this.meshes) {
      m.castShadow = !!opts.shadows;
      m.receiveShadow = true;
    }
    // the hull is drawn with the aft hook at the hang pivot
    this.hull.position.set(HULL.hookX, -HULL.hookY, 0);
    this.drop = BOAT.drop;
    this.swingOut = 0.35;
    this.tilt = 1;
    this.lower = 0;
    this.swing = 0; // metres outboard (+) or in (-) of where she hangs still, on her falls (setSwing)
    this.fallLen = 2.1; // the falls' length from the head blocks to the hooks, when up (her swing's pendulum)
    this.isAway = false;
    this._jolt = { y: 0, vy: 0, roll: 0, vroll: 0, pitch: 0, vpitch: 0 };

    const mk = (name, x, y, z, ry = 0) => {
      const o = new THREE.Object3D();
      o.name = `boat:${name}`;
      o.position.set(x, y, z);
      o.rotation.y = ry;
      this.hull.add(o);
      return o;
    };
    this.seat = mk('seat', SEAT.x, SEAT.y, SEAT.z, SEAT.ry);
    this.sternEnd = mk('sternEnd', -HULL.half, HULL.depth + HULL.sheer, 0);
    this.bowEnd = mk('bowEnd', HULL.half, HULL.depth + HULL.sheer, 0);
    this.hooks = [mk('hookAft', -HULL.hookX, HULL.hookY, 0), mk('hookFwd', HULL.hookX, HULL.hookY, 0)];
    this.lanternGlow = mk('lantern', lantern[0], lantern[1] + 0.02, lantern[2]);
    this.pose();
  }

  setTilt(k) {
    if (Number.isNaN(k) || typeof k !== 'number') return;
    this.tilt = clamp(k);
    this.pose();
  }

  setLower(k) {
    if (Number.isNaN(k) || typeof k !== 'number') return;
    this.lower = clamp(k);
    this.pose();
  }

  /** She swings on her falls: `m` metres outboard (+) or inboard (-). Parallel falls carry her level, rising a little at the ends. */
  setSwing(m) {
    if (typeof m !== 'number' || Number.isNaN(m)) return;
    this.swing = clamp(m, -1.2, 1.2);
    this.pose();
  }

  jolt(strength = 1) {
    if (typeof strength !== 'number' || Number.isNaN(strength)) strength = 1;
    const s = clamp(strength, 0, 3);
    const j = this._jolt;
    j.vy -= 0.9 * s;
    j.vroll += 0.35 * s;
    j.vpitch += (this.tilt > 0.2 ? -0.12 : 0.08) * s;
  }

  away() {
    if (this.isAway) return;
    this.isAway = true;
    this.hull.visible = false;
  }

  pose() {
    const j = this._jolt;
    const len = BOAT.fwd - BOAT.aft;
    // the stern hangs where it hangs; the fouled forward fall lets the bow down
    const hookDrop = (TILT_DROP * this.tilt * (2 * HULL.hookX)) / (2 * HULL.half);
    const pitch = Math.atan2(hookDrop, len);
    const out = this.swingOut * smoothstep(0, 0.05, this.lower);
    // the aft hook's height when level: the keel at BOAT.keelY
    const L = this.fallLen + this.drop * this.lower;
    const s = this.swing;
    const rise = L - Math.sqrt(Math.max(0.01, L * L - s * s));
    const y = BOAT.keelY + HULL.hookY - this.drop * this.lower + j.y + rise;
    this.hang.position.set(BOAT.aft, y, BOAT.z + out + s + Math.sin(j.roll) * 1.8);
    // roll: outboard-going swing (a negative x rotation carries her bottom outboard). The jammed forward fall holds
    // her bow UP while her stern was lowered: freed, the bow comes down level (WP36)
    this.hang.rotation.set(-j.roll, 0, pitch + j.pitch, 'XYZ');
    this.hang.updateMatrix();
    this.hull.updateMatrix();
  }

  update(dt) {
    const j = this._jolt;
    if (dt > 0) {
      // springs: a bounce on the falls' stretch, a swing on their length, a pitch
      const h = Math.min(dt, 0.05);
      j.vy += (-60 * j.y - 3.5 * j.vy) * h;
      j.y += j.vy * h;
      j.vroll += (-4.2 * j.roll - 0.9 * j.vroll) * h;
      j.roll += j.vroll * h;
      // she swings outboard more freely than in (the ship's side is there)
      if (j.roll < -0.03) {
        j.roll = -0.03;
        j.vroll = Math.abs(j.vroll) * 0.3;
      }
      j.vpitch += (-12 * j.pitch - 2.2 * j.vpitch) * h;
      j.pitch += j.vpitch * h;
    }
    this.pose();
  }

  dispose() {
    this.group.removeFromParent();
  }
}
