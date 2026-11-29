// =====================================================================================================
// Diver - a swimmer under water and at its surface, in a flooded part of the ship (Part 5; later the plunge of
// Part 8). The level feeds it the keys and tells it where there is air; it moves a point (the middle of the
// swimmer's trunk) through the water and poses the Humanoid on it.
//
// The keys mean what they mean on foot: W A S D are "away from the camera, left, toward it, right", and the swimmer
// turns to go that way. Up and down are keys of their own. A lifebelt lifts the whole time, so air is always up and
// going under something has to be swum for.
//
// All positions are SET-LOCAL (the humanoid's group must be a child of the room root). Nothing is allocated per frame.
//
// CONTRACT
//   new Diver({ humanoid, resolve = null, radius = 0.3, tuning = {} })
//       resolve(p: Vector3, radius)      pushes the swimmer's sphere out of everything solid (the set's
//                                        resolveSphere); null = nothing is solid
//       tuning: { thrust, lift, turn, drag, buoyancy, maxSpeed }   see script5.js SWIM
//   position: THREE.Vector3            the middle of the trunk
//   velocity: THREE.Vector3
//   yaw: number                        the way the body points on the level (0 faces +Z, PI / 2 faces +X)
//   pitch: number                      radians, + = heading up (follows the way it is moving)
//   airAt: ((x, y, z) => number | null) | null    set by the level: the height of the water's surface over this
//                                        point IF there is air above it there (the open gap under a deck head, a
//                                        pocket), else null. The swimmer cannot rise through such a surface: the
//                                        body rides just under it with the face in the air.
//   ceiling: number | null             set by the level: the height of what is overhead where the swimmer is (a deck
//                                        head, the top of a pocket). With the face in air and that within arm's reach
//                                        of the surface, the swimmer hangs with a hand flat on it.
//   inAir: boolean                     the face is in air now
//   surface: number | null             the surface over the swimmer now, where there is air above it
//   speed: number                      m/s
//   stroking: number                   0 gliding .. 1 swimming hard (eased)
//   proxy: { position, heading, isMoving, velocity, groundY, cuts }   something a ThirdPersonCamera can follow (its
//                                        position is a body's length under the trunk, as feet would be)
//   place(x, y, z, yaw)                put the swimmer there, at rest (the camera re-frames)
//   update(dt, keys, cameraYaw = 0)    keys: { forward, back, left, right, up, down } booleans
//   hold(clip | null, once = false)    the level poses the body itself (hauling at something, bursting up through the
//                                        surface): no swimming meanwhile, and the point stays where it is. null = swim again
//   held: boolean
// The clips it plays (characters/clips.js): swimUnder moving, swimHover still, gaspPocket hanging under a ceiling
// with the face in air. On a build of the figures without them it falls back to `tread`, whose origin is at the feet.
// =====================================================================================================

import * as THREE from 'three';
import { angleDelta, clamp, damp, dampAngle } from '../core/mathx.js';
import { GASP } from '../characters/clips.js';

const FACE = 0.3; // the face is in air when the trunk is within this of the surface
const RIDE = 0.2; // ...and the trunk rides this far under it
const LEGS = 0.95; // the proxy's "feet" under the trunk
const HANG = 0.52; // a ceiling this near over the surface is hung from (gaspPocket: a palm flat on it)

export class Diver {
  constructor({ humanoid = null, resolve = null, radius = 0.3, tuning = {} } = {}) {
    this.humanoid = humanoid;
    this.resolve = resolve;
    this.radius = radius;
    this.tuning = { thrust: 2.7, lift: 2.2, turn: 4, drag: 1.9, buoyancy: 0.5, maxSpeed: 1.55, ...tuning };
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.airAt = null;
    this.ceiling = null;
    this.inAir = false;
    this.surface = null;
    this.speed = 0;
    this.stroking = 0;
    this.held = false;
    this.proxy = { position: new THREE.Vector3(), heading: 0, isMoving: false, velocity: new THREE.Vector3(), groundY: 0, cuts: 0 };
    this._clip = '';
    const clips = humanoid ? humanoid.clips : [];
    this._has = { swim: clips.includes('swimUnder'), hover: clips.includes('swimHover'), gasp: clips.includes('gaspPocket') };
  }

  place(x, y, z, yaw = this.yaw) {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.speed = 0;
    this.stroking = 0;
    this.proxy.cuts++;
    this._air();
    this._publish(0);
  }

  hold(clip, once = false) {
    this.held = !!clip;
    const h = this.humanoid;
    if (!clip || !h) return;
    if (!h.clips.includes(clip)) return; // (an older build of the figures: it keeps the pose it has)
    if (once) h.playOnce(clip, { fade: 0.15 });
    else h.play(clip, { fade: 0.25 });
    this._clip = clip;
  }

  update(dt, keys = {}, cameraYaw = 0) {
    if (!(dt > 0)) {
      this._publish(0);
      return;
    }
    const T = this.tuning;
    const p = this.position;
    const v = this.velocity;
    const free = !this.held;
    const ix = free ? (keys.right ? 1 : 0) - (keys.left ? 1 : 0) : 0;
    const iz = free ? (keys.forward ? 1 : 0) - (keys.back ? 1 : 0) : 0;
    const rise = free ? (keys.up ? 1 : 0) - (keys.down ? 1 : 0) : 0;
    let push = 0;
    if (ix !== 0 || iz !== 0) {
      // the way wanted, on the level: away from the lens is (sin, cos) of its heading, its right is (-cos, sin)
      const s = Math.sin(cameraYaw);
      const c = Math.cos(cameraYaw);
      const want = Math.atan2(s * iz - c * ix, c * iz + s * ix);
      this.yaw = dampAngle(this.yaw, want, T.turn, dt);
      push = Math.max(0.2, Math.cos(angleDelta(this.yaw, want)));
    }
    v.x += Math.sin(this.yaw) * push * T.thrust * dt;
    v.z += Math.cos(this.yaw) * push * T.thrust * dt;
    v.y += (rise * T.lift + (free ? T.buoyancy : 0)) * dt;
    v.multiplyScalar(Math.exp(-T.drag * dt));
    const sp = v.length();
    if (sp > T.maxSpeed) v.multiplyScalar(T.maxSpeed / sp);
    if (free) {
      p.addScaledVector(v, dt);
      if (this.resolve) {
        const bx = p.x;
        const by = p.y;
        const bz = p.z;
        this.resolve(p, this.radius);
        // what stopped the swimmer takes that part of the speed
        if (Math.abs(p.x - bx) > 1e-5) v.x *= 0.3;
        if (Math.abs(p.y - by) > 1e-5) v.y *= 0.3;
        if (Math.abs(p.z - bz) > 1e-5) v.z *= 0.3;
      }
    } else v.set(0, 0, 0);
    this._air();
    this.speed = v.length();
    this.stroking = damp(this.stroking, push > 0 || rise !== 0 ? 1 : 0, 6, dt);
    // the body tips the way it is going (and the head comes up at the surface)
    const flat = Math.hypot(v.x, v.z);
    const want = this.inAir ? 0.16 : this.speed > 0.15 ? clamp(Math.atan2(v.y, Math.max(flat, 0.35)), -1.05, 1.05) : 0;
    this.pitch = damp(this.pitch, want, 4, dt);
    this._publish(dt);
  }

  /** The surface, where there is air over it: the body rides just under it. */
  _air() {
    const p = this.position;
    const surf = this.airAt ? this.airAt(p.x, p.y, p.z) : null;
    if (surf !== null && Number.isFinite(surf)) {
      this.surface = surf;
      const top = surf - RIDE;
      if (p.y > top) {
        p.y = top;
        if (this.velocity.y > 0) this.velocity.y = 0;
      }
      this.inAir = p.y >= surf - FACE;
    } else {
      this.surface = null;
      this.inAir = false;
    }
  }

  _publish(dt) {
    const p = this.position;
    const q = this.proxy;
    q.position.set(p.x, p.y - LEGS, p.z);
    q.groundY = p.y - LEGS;
    q.heading = this.yaw;
    q.velocity.copy(this.velocity);
    q.isMoving = this.speed > 0.2;
    const h = this.humanoid;
    if (!h) return;
    const g = h.group;
    g.rotation.y = this.yaw;
    if (this.held) {
      g.position.copy(p);
      return;
    }
    const moving = this.stroking > 0.25 || this.speed > 0.4;
    const hang = this.inAir && !moving && this._has.gasp && this.ceiling !== null && this.surface !== null && this.ceiling - this.surface < HANG;
    const want = hang ? 'gaspPocket' : moving && this._has.swim ? 'swimUnder' : this._has.hover ? 'swimHover' : this._has.swim ? 'swimUnder' : 'tread';
    if (want !== this._clip || h.current !== want) {
      h.play(want, { fade: 0.3 });
      this._clip = want;
    }
    if (want === 'tread') {
      // (an older build of the figures: its origin is at the feet)
      g.position.set(p.x, p.y - LEGS, p.z);
      return;
    }
    g.position.copy(p);
    // hanging under a ceiling: low enough for the raised palm to lie flat on it (the mouth is still out)
    if (hang) g.position.y = Math.min(p.y, this.ceiling - GASP.ceiling * ((h.height || 1.78) / 1.78));
    if (want === 'swimUnder') {
      h.setAim(0, clamp((this.pitch * 180) / Math.PI, -70, 70));
      h.setAct(1 - this.stroking);
      h.setSpeed(0.75 + 0.5 * clamp(this.speed / this.tuning.maxSpeed, 0, 1));
    } else if (dt > 0) {
      h.setAim(0, 0);
      h.setSpeed(1);
    }
  }
}
