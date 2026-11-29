// =====================================================================================================
// Companion - a second figure who follows the hero (Tom, the boy from the lift, in chapters 2 to 5).
//
// He does not path-find. He walks in the hero's footsteps: the hero's path is recorded as a trail of points, and the
// companion makes for the oldest one he has not reached, staying `distance` metres of trail behind. Wherever the
// hero could walk, he can follow, round furniture and through doorways, with no map of the room. He is a circle
// against the room's CollisionWorld and against the hero (the hero backing into him pushes him aside instead of
// walking through him), he stands on the same floor function as the hero (stairs) and he slows in water.
// All positions are ROOM-LOCAL, like the PlayerController's. Nothing is allocated per frame.
//
// CONTRACT
//   new Companion(game, { humanoid, collision = null, radius = 0.2, distance = 1.15 })
//   position: THREE.Vector3           feet, room-local (y from `ground`)
//   heading: number                   yaw, 0 faces +Z
//   speed: number                     ground speed now (m/s)
//   mode: 'stay' | 'follow' | 'walk' | 'held'   (read-only)
//   maxSpeed: number                  top pace when he has fallen behind (default: a little more than the hero's run)
//   waterDepth: number                set by the level every frame: depth at HIS feet. He wades from 0.45 m.
//   ground: ((x, z) => y) | null      height of the floor under a point (the same function as PlayerController.ground)
//   crouch: boolean                   set by the level: he goes bent double, at a crouching pace (under smoke)
//   side: number                      metres to the LEFT of the hero's track that he walks (default 0: in the hero's
//                                     footsteps). A level with a low camera behind the hero keeps him out of the picture's
//                                     middle with it.
//   follow(target, opts?)             target: { position: Vector3, heading } (the PlayerController). opts: { distance }
//   stay()                            stop where he is and wait (he turns to watch the target if he has one)
//   hold(clip = null)                 'held': the level owns his position (write to .position / .heading) and he plays
//                                     `clip` (looping) or, with null, whatever the level plays on his Humanoid
//   teleport(x, z, heading)           instant placement; forgets the trail
//   walkTo(x, z, opts?) -> Promise    scripted straight walk ignoring collisions, ending exactly on the spot.
//                                     opts: { speed = 1.5, heading (turn to it on arrival), run = false }. Always
//                                     resolves (timeout; a newer walkTo / teleport / follow / stay / hold resolves it).
//   lookAt: THREE.Vector3 | null      WORLD point his head turns toward (Humanoid.setLookTarget); null = none
//   gap: number                       (getter) metres of trail between him and the target (0 when not following)
//   update(dt)
//   dispose()                         resolves anything pending; the Humanoid is the owner's to dispose
// =====================================================================================================

import * as THREE from 'three';
import { PLAYER } from '../config.js';
import { clamp, damp, dampAngle } from '../core/mathx.js';

const CRUMB = 0.28; // metres of hero travel between trail points
const TRAIL = 96; // most trail points kept (ring); beyond it he cuts the corner to the newest ones
const REACH = 0.22; // a trail point is reached within this distance
const WADE_DEPTH = 0.45; // he is small: the deep-water gait starts here
const RUN_FROM = 2.0; // m/s above which he runs
const ACCEL = 7; // 1/s, how quickly his pace follows what he wants
const TURN = 9; // 1/s
const CROUCH_SPEED = 1.45; // m/s bent double (a little more than the hero's: he is smaller, and must keep up)
const PERSONAL = 0.52; // closest the hero's centre may come to his before he is nudged away

export class Companion {
  constructor(game, { humanoid, collision = null, radius = 0.2, distance = 1.15 } = {}) {
    this.game = game;
    this.humanoid = humanoid || null;
    this.collision = collision;
    this.radius = radius;
    this.distance = distance;
    this.position = new THREE.Vector3();
    this.heading = 0;
    this.speed = 0;
    this.mode = 'stay';
    this.maxSpeed = PLAYER.runSpeed * 1.08;
    this.waterDepth = 0;
    this.ground = null;
    this.crouch = false;
    this.side = 0;
    this.lookAt = null;
    this.target = null;
    this._trail = new Float32Array(TRAIL * 2);
    this._head = 0; // index of the oldest point
    this._count = 0;
    this._lastX = 0;
    this._lastZ = 0;
    this._walk = null; // { x, z, speed, heading, run, left, resolve }
    this._clip = null;
    this._gap = 0;
    this._p = { x: 0, y: 0, z: 0 };
  }

  get gap() {
    return this._gap;
  }

  follow(target, opts = {}) {
    this._endWalk();
    this.target = target || this.target;
    if (opts.distance !== undefined) this.distance = opts.distance;
    this.mode = this.target ? 'follow' : 'stay';
    this._count = 0;
    if (this.target) {
      this._lastX = this.target.position.x;
      this._lastZ = this.target.position.z;
    }
  }

  stay() {
    this._endWalk();
    this.mode = 'stay';
    this._count = 0;
  }

  hold(clip = null) {
    this._endWalk();
    this.mode = 'held';
    this._count = 0;
    this.speed = 0;
    this._clip = null;
    if (clip) this.humanoid?.play(clip, { fade: 0.2 });
  }

  teleport(x, z, heading = this.heading) {
    this._endWalk();
    this.position.x = x;
    this.position.z = z;
    this.heading = heading;
    this.speed = 0;
    this._count = 0;
    this._clip = null;
    if (this.target) {
      this._lastX = this.target.position.x;
      this._lastZ = this.target.position.z;
    }
    this._publish();
  }

  walkTo(x, z, opts = {}) {
    this._endWalk();
    this.mode = 'walk';
    this._count = 0;
    const speed = opts.speed ?? (opts.run ? 3 : 1.5);
    const dist = Math.hypot(x - this.position.x, z - this.position.z);
    return new Promise((resolve) => {
      this._walk = { x, z, speed, heading: opts.heading, left: dist / Math.max(0.2, speed) + 1.5, resolve };
    });
  }

  update(dt) {
    if (!(dt > 0)) {
      this._publish();
      return;
    }
    const p = this.position;
    let want = 0; // pace he wants
    let dirX = 0;
    let dirZ = 0;
    let face = null; // heading to turn to while standing

    if (this.mode === 'walk' && this._walk) {
      const w = this._walk;
      const dx = w.x - p.x;
      const dz = w.z - p.z;
      const d = Math.hypot(dx, dz);
      w.left -= dt;
      if (d < 0.04 || w.left <= 0) {
        p.x = w.x;
        p.z = w.z;
        this.speed = 0;
        if (w.heading !== undefined) this.heading = dampAngle(this.heading, w.heading, TURN, dt);
        const turned = w.heading === undefined || Math.abs(angle(w.heading - this.heading)) < 0.06 || w.left <= -0.8;
        if (turned) {
          if (w.heading !== undefined) this.heading = w.heading;
          this.mode = 'stay';
          this._endWalk();
        }
      } else {
        // ease in over the last half metre so that he ends exactly on the spot
        want = Math.min(w.speed, Math.max(0.35, d * 3.2));
        dirX = dx / d;
        dirZ = dz / d;
        const step = Math.min(d, want * dt);
        p.x += dirX * step;
        p.z += dirZ * step;
        this.speed = want;
        this.heading = dampAngle(this.heading, Math.atan2(dirX, dirZ), TURN, dt);
      }
    } else if (this.mode === 'follow' && this.target) {
      const tp = this.target.position;
      // lay the trail
      if (Math.hypot(tp.x - this._lastX, tp.z - this._lastZ) >= CRUMB) {
        // (his track runs `side` metres to the left of the hero's, kept out of walls and furniture)
        const q = this._p;
        const h = this.target.heading || 0;
        q.x = tp.x + Math.cos(h) * this.side;
        q.z = tp.z - Math.sin(h) * this.side;
        q.y = 0;
        if (this.side !== 0 && this.collision) this.collision.resolveCircle(q, this.radius, 0.05, 1.2);
        this._push(q.x, q.z);
        this._lastX = tp.x;
        this._lastZ = tp.z;
      }
      // drop the points he has reached
      while (this._count > 0) {
        const i = this._head * 2;
        if (Math.hypot(this._trail[i] - p.x, this._trail[i + 1] - p.z) > REACH) break;
        this._shift();
      }
      // metres of trail from him to the hero
      let gx = this._count > 0 ? this._trail[this._head * 2] : tp.x;
      let gz = this._count > 0 ? this._trail[this._head * 2 + 1] : tp.z;
      let length = Math.hypot(gx - p.x, gz - p.z);
      let px = gx;
      let pz = gz;
      for (let k = 1; k < this._count; k++) {
        const i = ((this._head + k) % TRAIL) * 2;
        length += Math.hypot(this._trail[i] - px, this._trail[i + 1] - pz);
        px = this._trail[i];
        pz = this._trail[i + 1];
      }
      if (this._count > 0) length += Math.hypot(tp.x - px, tp.z - pz);
      // a straight line to the hero that is much shorter than the trail (the hero doubled back): cut across
      const direct = Math.hypot(tp.x - p.x, tp.z - p.z);
      if (this._count > 0 && direct < this.distance * 0.9) {
        this._count = 0;
        gx = tp.x;
        gz = tp.z;
        length = direct;
      }
      this._gap = length;
      const over = length - this.distance;
      if (over > 0.06) {
        want = clamp(over * 2.6 + 0.5, 0.6, this.maxSpeed);
        const d = Math.hypot(gx - p.x, gz - p.z) || 1;
        dirX = (gx - p.x) / d;
        dirZ = (gz - p.z) / d;
      } else face = Math.atan2(tp.x - p.x, tp.z - p.z);
      this._move(want, dirX, dirZ, dt);
      // the hero is never walked through: too close, he gives way
      const ax = p.x - tp.x;
      const az = p.z - tp.z;
      const a = Math.hypot(ax, az);
      if (a < PERSONAL && a > 1e-4) {
        const push = Math.min(PERSONAL - a, 3 * dt);
        this._slide((ax / a) * push, (az / a) * push);
      }
    } else if (this.mode === 'stay') {
      this._move(0, 0, 0, dt);
      if (this.target) {
        const tp = this.target.position;
        if (Math.hypot(tp.x - p.x, tp.z - p.z) > 0.6) face = Math.atan2(tp.x - p.x, tp.z - p.z);
      }
    } else {
      this.speed = 0;
    }

    if (face !== null && this.speed < 0.3) this.heading = dampAngle(this.heading, face, 3.5, dt);
    if (this.mode !== 'held') this._animate();
    this._publish();
  }

  dispose() {
    this._endWalk();
    this.target = null;
  }

  // ------------------------------------------------------------------------------------------- internals

  _move(want, dirX, dirZ, dt) {
    // water slows him as it slows the hero, and sooner: it is deeper on him
    const depth = this.waterDepth;
    const slow = depth > 0.15 ? clamp(1 - (depth - 0.15) * 0.95, 0.38, 1) : 1;
    if (this.crouch) want = Math.min(want, CROUCH_SPEED);
    this.speed = damp(this.speed, want * slow, ACCEL, dt);
    if (this.speed < 0.02 && want === 0) this.speed = 0;
    if (this.speed > 0 && (dirX !== 0 || dirZ !== 0)) {
      this._slide(dirX * this.speed * dt, dirZ * this.speed * dt);
      this.heading = dampAngle(this.heading, Math.atan2(dirX, dirZ), TURN, dt);
    }
  }

  _slide(dx, dz) {
    const p = this.position;
    const q = this._p;
    q.x = p.x + dx;
    q.z = p.z + dz;
    q.y = 0;
    if (this.collision) this.collision.resolveCircle(q, this.radius, 0.05, 1.2);
    p.x = q.x;
    p.z = q.z;
  }

  _animate() {
    const h = this.humanoid;
    if (!h) return;
    const deep = this.waterDepth > WADE_DEPTH;
    const moving = this.speed > 0.12;
    const low = this.crouch && !deep;
    const clip = moving ? (deep ? 'wade' : low ? 'crouchWalk' : this.speed > RUN_FROM ? 'run' : 'walk') : deep ? 'wadeIdle' : low ? 'crouch' : 'idle';
    if (clip !== this._clip || h.current !== clip) {
      const gait = moving && this._clip && this._clip !== 'idle' && this._clip !== 'wadeIdle';
      h.play(clip, { fade: gait ? 0.25 : 0.3, sync: gait });
      this._clip = clip;
    }
    if (moving) {
      const ground = h.groundSpeed(clip);
      // (the gait is played at the pace he really moves at, however slow: a floor of 0.5 here made his feet slide
      // whenever he went slower than half the gait's own speed)
      h.setSpeed(ground > 0 ? clamp(this.speed / ground, 0.2, 2.2) : 1);
    } else h.setSpeed(1);
    if (typeof h.setWade === 'function') h.setWade(clamp((this.waterDepth - 0.12) / (WADE_DEPTH - 0.12)));
  }

  _publish() {
    const p = this.position;
    const g = this.ground ? this.ground(p.x, p.z) : 0;
    if (this.mode !== 'held') p.y = Number.isFinite(g) ? g : 0;
    const h = this.humanoid;
    if (h) {
      h.group.position.copy(p);
      h.group.rotation.y = this.heading;
      h.setLookTarget?.(this.lookAt);
    }
  }

  _push(x, z) {
    if (this._count === TRAIL) this._shift();
    const i = ((this._head + this._count) % TRAIL) * 2;
    this._trail[i] = x;
    this._trail[i + 1] = z;
    this._count++;
  }

  _shift() {
    this._head = (this._head + 1) % TRAIL;
    this._count--;
  }

  _endWalk() {
    const w = this._walk;
    if (!w) return;
    this._walk = null;
    w.resolve();
  }
}

/** An angle wrapped to (-PI, PI]. */
function angle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
