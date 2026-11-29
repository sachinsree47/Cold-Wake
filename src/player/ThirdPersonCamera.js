// =====================================================================================================
// ThirdPersonCamera - close chase camera for the hero inside a (possibly tilted) room.
//
// The camera pose is solved in ROOM-LOCAL space and then transformed by the room root's matrix into world space.
// The camera keeps WORLD up, so a listing ship reads as a tilted room with level water.
//
// How a frame is solved (all room-local, nothing allocated):
//   1. Mouse drag (game.input.look) orbits yaw / pitch directly and pauses the automatic behaviour for ~2 s.
//   2. Auto-follow: while the hero moves, yaw swings in behind his direction of travel - faster for sideways travel,
//      rate-limited so strafing curves gently, and NOT AT ALL while he walks toward the lens (> ~100 degrees off the
//      view direction), so holding S walks him toward the camera without the view spinning. Pitch drifts back to
//      CAMERA.pitch.
//   3. Pivot: CAMERA.targetHeight above his feet, smoothed (followLambda; his height in a jump follows with the
//      slower CAMERA.heightLambda, so the view rises and settles instead of bobbing), shifted to an over-the-shoulder offset
//      (the camera sits a little to his right, so what he faces - the door - stays visible past his right shoulder).
//      Sphere casts from his head keep the lift and the shift a hand's width away from walls and the ceiling.
//   4. Squeeze: a sphere cast along the ideal arm measures the free space behind him. When it is short (back to a
//      wall, a corner, the doorway) the pivot rises toward eye level, the shoulder swings toward the more open side and
//      the view steepens - but only if a steeper arm actually finds more room (over the bed, a trunk); against a bare
//      wall it stays level. With no room at all the shoulder offset is dropped and the lens sits at his head.
//      Everything relaxes slowly once there is room again.
//   5. Line of sight: if the shoulder offset would let a corner (wardrobe, door jamb) hide his head, it collapses at
//      once and eases back when the full offset is clear again.
//   6. Arm: a sphere cast (camera radius CAMERA.collisionRadius) against the room's CollisionWorld boxes plus the
//      floor / ceiling limits. The arm pulls in instantly when something gets between camera and hero and eases back
//      out slowly, so it never looks through a wall, furniture, the floor or the ceiling.
//   7. When the lens ends up within ~0.5 m of his body axis, the hero is hidden (fadeTarget) / faded (onFade) instead of
//      showing the inside of his head - the player then sees the room from his eye line until there is room again.
//   8. Room-local -> world, lookAt with world up, optional blend from a cutscene pose, then game.shake.apply(camera).
//
// CONTRACT
//   new ThirdPersonCamera(game, { camera, collision, room })     camera: THREE.PerspectiveCamera, room: room-root Object3D
//   yaw: number                       heading of the view direction on the floor plane (0 looks toward +Z)
//   pitch: number                     radians; positive = camera above the pivot looking down
//   distance: number                  desired arm length (CAMERA.distance)
//   enabled: boolean                  false = leave the THREE camera alone (cutscenes drive it directly)
//   follow(player)                    player: { position: Vector3 (room-local), heading: number, isMoving: boolean }
//                                     (optional: velocity: Vector3 for the travel direction, cuts: number - see below)
//   getYaw() -> number                pass to PlayerController.update(dt, yaw)
//   snap()                            jump straight to the ideal pose behind the hero (after teleports / cuts); keeps the
//                                     current pitch (it drifts back to CAMERA.pitch by itself)
//   blendFromCurrent(seconds = 1.2)   ease from wherever the THREE camera is right now (a cutscene pose) into the
//                                     gameplay pose over `seconds`
//   update(dt)                        reads mouse-drag look from game.input.look, auto-aligns behind the hero while he
//                                     moves (never while he walks toward the camera), resolves collisions, applies game.shake
//
// ADDED
//   constructor opts (all optional):
//     fadeTarget: Object3D            hidden (visible = false) while the lens is inside / against the hero's body, shown
//                                     again otherwise, when the camera is disabled and on dispose. Usually humanoid.group.
//     onFade(alpha)                   called whenever the hero's wanted opacity changes (1 = fully visible .. 0 = hidden)
//                                     for owners that can fade materials instead of hiding
//     shoulder = 0.32                 metres the pivot sits to the camera's right (0 = dead centre)
//     minY = 0.12                     hard floor for the lens (room-local), on top of the colliders
//     maxY = null                     hard ceiling for the lens (room-local). null (default) = follow the space: 0.1 m
//                                     under CABIN.height in the cabin, under CABIN.corridor.height in the corridor
//                                     (the hero's space limits the casts, the lens's own space limits where it ends up).
//                                     A number = one fixed limit everywhere.
//   ceilingAt(x, z) -> number         that ceiling limit (room-local y) over a room-local floor point
//   waterLevel: number | null         WORLD Y of a water surface the lens must stay above (pass flood.level every frame);
//                                     null (default) = ignore. The lens is lifted to waterLevel + waterClearance, but
//                                     never above the ceiling limit, so in water deeper than that the ceiling wins.
//   waterClearance = 0.18             metres kept between the lens and waterLevel
//   targetHeight = CAMERA.targetHeight, restPitch = CAMERA.pitch     the pivot's height above the feet and the pitch
//                                     the view drifts back to. A level may lower both (a hero bent double under a layer of
//                                     smoke is followed from low down, looking along under it); change them gradually.
//   floorAt: ((x, z) => y) | null     null (default) = the floor is flat at y = 0. A function = the height of the floor
//                                     under a room-local point (a staircase): the lens stays minY above it. The view
//                                     also follows target.groundY (PlayerController) closely, so climbing does not lag.
//   heroAlpha: number                 (getter) last wanted hero opacity, 1 .. 0
//   armLength: number                 (getter) current arm length after collisions
//   squeeze: number                   (getter) 0 = free space behind him .. 1 = fully cramped
//   isBlending: boolean               (getter) a blendFromCurrent is in progress
//   Cuts: if the followed object has a numeric `cuts` (PlayerController increments it on every teleport) the camera
//   re-frames instantly behind the hero when it changes - like snap() but an active blendFromCurrent keeps running,
//   so "teleport, then blendFromCurrent" glides correctly from the cutscene pose.
//   dispose()                         shows the fadeTarget again and lets go of the player
// =====================================================================================================

import * as THREE from 'three';
import { CAMERA, CABIN, PLAYER } from '../config.js';
import { clamp, damp, dampAngle, angleDelta, ease, smoothstep } from '../core/mathx.js';

const MANUAL_HOLD = 2.0; // seconds the automatic swing / pitch return stay paused after a mouse drag
const GROUND_LAMBDA = 14; // 1/s, how closely the view follows the floor under the hero (stairs: target.groundY)
const PITCH_RETURN = 1.3; // 1/s, pitch drift back to CAMERA.pitch
const TRAVEL_SMOOTH = 6; // 1/s, smoothing of the travel direction the auto-follow chases (no jerk on key changes)
const ALIGN_MAX_RATE = 1.2; // rad/s cap on the auto swing at walking pace (keeps strafing circles wide)
const BACK_CONE_START = 1.75; // |angle| between view and travel where the auto swing starts fading out...
const BACK_CONE_END = 2.2; // ...and is gone (walking toward the camera)
const ARM_OUT = 2.2; // 1/s, ease-out of the arm once an obstruction clears
const SQUEEZE_IN = 5; // 1/s, how fast the cramped framing comes in...
const SQUEEZE_OUT = 1.4; // ...and relaxes
const SQUEEZE_PITCH = 0.42; // largest extra pitch tried when cramped
const PITCH_LIMIT = CAMERA.pitchMax + 0.3;
const SQUEEZE_LIFT = 0.22; // extra pivot height at full squeeze
const SQUEEZE_SHOULDER = 0.2; // extra shoulder shift at full squeeze
const SIDE_PROBE = 0.7; // rad: yaw offset of the probes that decide which shoulder is more open
const HIDE_BELOW = 0.48; // lens-to-body-axis distance that hides the hero...
const SHOW_ABOVE = 0.6; // ...and shows him again
const SHOULDER_RETURN = 1.5; // 1/s, shoulder offset easing back after a line-of-sight collapse
const PIVOT_CLEARANCE = 0.12; // the shifted pivot stays this far from walls so an arm along a wall is not knife-edge
const LOS_RADIUS = 0.03; // thickness of the camera-to-head sight line
const BODY_Y0 = 0.35; // the body axis the hide test measures against (room-local heights above his feet)
const BODY_Y1 = 1.68;
const CEILING_GAP = 0.1; // the lens centre stays this far under the ceiling of the space it is in
const WATER_CLEARANCE = 0.18; // default lens height kept above `waterLevel`
const IDENTITY = new THREE.Matrix4().elements;

const _goal = new THREE.Vector3();
const _head = new THREE.Vector3();
const _piv = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _ray = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _look = new THREE.Vector3();
const _q = new THREE.Quaternion();

export class ThirdPersonCamera {
  constructor(game, { camera, collision, room, fadeTarget = null, onFade = null, shoulder = 0.32, minY = 0.12, maxY = null } = {}) {
    this.game = game;
    this.camera = camera;
    this.collision = collision || null;
    this.room = room || null;
    this.fadeTarget = fadeTarget;
    this.onFade = onFade;
    this.shoulder = shoulder;
    this.minY = minY;
    this.maxY = maxY;
    this.waterLevel = null;
    this.waterClearance = WATER_CLEARANCE;
    this._maxY = CABIN.height - CEILING_GAP;
    this.yaw = Math.PI;
    this.pitch = CAMERA.pitch;
    this.targetHeight = CAMERA.targetHeight;
    this.restPitch = CAMERA.pitch;
    this.distance = CAMERA.distance;
    this.enabled = true;
    this.target = null;

    this._pivot = new THREE.Vector3(); // smoothed pivot (before shoulder / lift), room-local
    this._lift = 0; // damped height of the hero's feet above the floor (a jump)
    this._ground = 0; // damped height of the floor under him (stairs)
    this.floorAt = null;
    this._arm = CAMERA.distance;
    this._squeeze = 0;
    this._side = 1; // +1 = camera to his right (default), -1 = to his left
    this._boost = 0; // extra pitch chosen while cramped
    this._room = CAMERA.distance; // smoothed free arm length behind him (best of the tried pitches)
    this._shoulderK = 1; // 0..1 of the shoulder offset in use (collapses when a corner would hide him)
    this._travelYaw = Math.PI;
    this._manual = 0;
    this._cuts = undefined;
    this._fresh = true; // next solve is instant
    this._alpha = 1;
    this._hidden = false;
    this._blend = null;
    this._blendPos = new THREE.Vector3();
    this._blendQuat = new THREE.Quaternion();
  }

  get heroAlpha() {
    return this._alpha;
  }

  get armLength() {
    return this._arm;
  }

  get squeeze() {
    return this._squeeze;
  }

  get isBlending() {
    return !!this._blend;
  }

  follow(player) {
    this.target = player;
    this._reframe();
  }

  getYaw() {
    return this.yaw;
  }

  /** Highest room-local lens height over (x, z): maxY when it is a number, else the ceiling of that space less a gap. */
  ceilingAt(x, z) {
    if (typeof this.maxY === 'number') return this.maxY;
    if (z < CABIN.door.wallZ && x >= CABIN.corridor.minX && x <= CABIN.corridor.maxX) return CABIN.corridor.height - CEILING_GAP;
    return CABIN.height - CEILING_GAP;
  }

  snap() {
    if (!this.target) return;
    this._blend = null;
    this._reframe();
    this._solve(0);
  }

  blendFromCurrent(seconds = 1.2) {
    const cam = this.camera;
    cam.updateMatrixWorld();
    this._blendPos.copy(cam.position);
    this._blendQuat.copy(cam.quaternion);
    this._blend = { t: 0, duration: Math.max(0.01, seconds) };
  }

  update(dt) {
    if (!this.enabled || !this.target) {
      if (this._hidden) this._setHidden(false);
      return;
    }
    const tg = this.target;
    if (typeof tg.cuts === 'number' && tg.cuts !== this._cuts) this._reframe();

    const look = this.game.input?.look;
    if (look && look.dragging && (look.dx || look.dy)) {
      this.yaw -= look.dx * CAMERA.dragSensitivity;
      this.pitch = clamp(this.pitch + look.dy * CAMERA.dragSensitivity, CAMERA.pitchMin, CAMERA.pitchMax);
      this._manual = MANUAL_HOLD;
    } else if (this._manual > 0) {
      this._manual = Math.max(0, this._manual - dt);
    }
    if (this._manual <= 0 && dt > 0) {
      this._autoFollow(dt);
      this.pitch = damp(this.pitch, this.restPitch, PITCH_RETURN, dt);
    }
    this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
    this._solve(dt);
  }

  dispose() {
    if (this._hidden) this._setHidden(false);
    this.target = null;
    this._blend = null;
  }

  // ------------------------------------------------------------------------------------------- internals

  /** Instant re-frame behind the hero (teleports, follow, snap). Keeps any blend running. */
  _reframe() {
    const tg = this.target;
    if (!tg) return;
    this._cuts = tg.cuts;
    this.yaw = tg.heading;
    this._travelYaw = tg.heading;
    this._manual = 0;
    this._fresh = true;
  }

  _autoFollow(dt) {
    const tg = this.target;
    if (!tg.isMoving) return;
    const v = tg.velocity;
    let speed = PLAYER.walkSpeed;
    let travel = tg.heading;
    if (v) {
      speed = Math.hypot(v.x, v.z);
      if (speed > 0.05) travel = Math.atan2(v.x, v.z);
    }
    this._travelYaw = dampAngle(this._travelYaw, travel, TRAVEL_SMOOTH, dt);
    const delta = angleDelta(this.yaw, this._travelYaw);
    const off = Math.abs(delta);
    const weight = 1 - smoothstep(BACK_CONE_START, BACK_CONE_END, off); // 0 while he walks toward the lens
    if (weight <= 0) return;
    const pace = clamp(speed / PLAYER.walkSpeed, 0.3, 1.4);
    const lambda = CAMERA.autoAlignLambda * (0.7 + 0.8 * Math.sin(Math.min(off, Math.PI / 2))) * weight * pace;
    let step = delta * (1 - Math.exp(-lambda * dt));
    const cap = ALIGN_MAX_RATE * pace * weight * dt;
    step = clamp(step, -cap, cap);
    this.yaw += step;
  }

  _solve(dt) {
    const tg = this.target;
    const instant = this._fresh || !(dt > 0);
    const p = tg.position;
    this._maxY = this.ceilingAt(p.x, p.z); // the casts' ceiling plane follows the space the hero is in
    // The view follows the height of his feet (a jump) with damping, so it neither bobs nor snaps.
    // The floor he stands on (a staircase: target.groundY) is followed closely; only the jump on top of it is slow.
    const groundY = Number.isFinite(tg.groundY) ? tg.groundY : 0;
    const feetY = (Number.isFinite(p.y) ? p.y : 0) - groundY;
    this._lift = instant ? feetY : damp(this._lift, feetY, CAMERA.heightLambda ?? 6, dt);
    this._ground = instant ? groundY : damp(this._ground, groundY, GROUND_LAMBDA, dt);
    const eyeY = this.targetHeight + this._lift + this._ground;
    _goal.set(p.x, eyeY, p.z);
    if (instant) {
      this._pivot.copy(_goal);
    } else {
      const k = 1 - Math.exp(-CAMERA.followLambda * dt);
      this._pivot.x += (_goal.x - this._pivot.x) * k;
      this._pivot.z += (_goal.z - this._pivot.z) * k;
      this._pivot.y = _goal.y;
    }

    // ---- how cramped is it behind him? (ideal arm, no shoulder)
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    const rx = -cy; // the camera's right on the floor plane
    const rz = sy;
    setArmDir(_dir, this.yaw, this.pitch);
    const free = this._cast(this._pivot, _dir, this.distance);
    const cramped = 1 - smoothstep(CAMERA.minDistance, this.distance * 0.72, free);
    if (instant) this._squeeze = cramped;
    else this._squeeze = damp(this._squeeze, cramped, cramped > this._squeeze ? SQUEEZE_IN : SQUEEZE_OUT, dt);
    const sq = this._squeeze;

    let side = this._side > 0 ? 1 : -1;
    let boost = 0;
    let room = free;
    if (cramped > 0.05) {
      // which shoulder has more room? (arm swung toward each side)
      setArmDir(_dir, this.yaw - SIDE_PROBE, this.pitch);
      const right = this._cast(this._pivot, _dir, this.distance);
      setArmDir(_dir, this.yaw + SIDE_PROBE, this.pitch);
      const left = this._cast(this._pivot, _dir, this.distance);
      if (right > left + 0.2) side = 1;
      else if (left > right + 0.2) side = -1;
      // does a steeper view buy arm length (over a bed, a trunk)? Against a bare wall it does not, so stay level.
      let best = free;
      for (let i = 1; i <= 2; i++) {
        const b = (SQUEEZE_PITCH * i) / 2;
        setArmDir(_dir, this.yaw, Math.min(this.pitch + b, PITCH_LIMIT));
        const reach = this._cast(this._pivot, _dir, this.distance);
        if (reach > best + 0.15) {
          best = reach;
          boost = b;
        }
      }
      room = best;
    } else side = 1;
    if (instant) {
      this._side = side;
      this._boost = boost;
      this._room = room;
    } else {
      this._room = damp(this._room, room, room < this._room ? SQUEEZE_IN : SQUEEZE_OUT, dt);
      this._side = damp(this._side, side, cramped > 0.05 ? 3 : 1.5, dt);
      this._boost = damp(this._boost, boost, boost > this._boost ? SQUEEZE_IN : SQUEEZE_OUT, dt);
    }

    // ---- pivot + arm. The shoulder offset must never let a corner (the wardrobe, a door jamb) hide his head: when
    // the lens would lose sight of him it collapses at once, and eases back once the full offset is clear again.
    _head.set(p.x, eyeY, p.z);
    // with no room behind him at all, a shoulder offset only parks the lens beside him: stay at his head instead
    const roomK = smoothstep(0.15, 0.9, this._room);
    let reachable = this._place(p, rx, rz, sq, roomK);
    const clear = this._sees(reachable);
    if (instant) this._shoulderK = clear ? 1 : 0;
    else if (!clear) this._shoulderK = 0;
    else this._shoulderK = damp(this._shoulderK, 1, SHOULDER_RETURN, dt);
    if (this._shoulderK < 0.999) {
      reachable = this._place(p, rx, rz, sq, this._shoulderK * roomK);
      if (!this._sees(reachable)) {
        this._shoulderK = 0;
        reachable = this._place(p, rx, rz, sq, 0);
      }
    }

    // ---- the arm: in at once, out slowly
    if (instant || reachable < this._arm) this._arm = reachable;
    else this._arm = Math.min(reachable, damp(this._arm, reachable, ARM_OUT, dt));
    _pos.copy(_piv).addScaledVector(_dir, this._arm);
    // ceiling of the space the lens ended up in (never above the hero's), then stay clear of the water if asked
    const ceil = Math.min(this._maxY, this.ceilingAt(_pos.x, _pos.z));
    // (on a staircase the floor under the lens is not y = 0: stay minY above whatever it is there)
    const floor = this.floorAt ? this.floorAt(_pos.x, _pos.z) : 0;
    _pos.y = clamp(_pos.y, this.minY + (Number.isFinite(floor) ? floor : 0), ceil);
    if (this.room) this.room.updateWorldMatrix(true, false);
    if (this.waterLevel !== null && Number.isFinite(this.waterLevel)) {
      // world y of a room-local point = m1 x + m5 y + m9 z + m13; solve for the local y that sits clearance above
      const m = this.room ? this.room.matrixWorld.elements : IDENTITY;
      const want = (this.waterLevel + this.waterClearance - m[1] * _pos.x - m[9] * _pos.z - m[13]) / (m[5] || 1);
      if (_pos.y < want) _pos.y = Math.max(this.minY, Math.min(want, ceil));
    }
    // look at the pivot; with a collapsed arm keep looking the same way rather than at the lens itself
    _look.copy(_piv).addScaledVector(_dir, -Math.max(0, 1 - this._arm));
    this._fresh = false;

    this._updateFade(p);

    // ---- room-local -> world, world up (the room matrix was refreshed above)
    if (this.room) {
      _pos.applyMatrix4(this.room.matrixWorld);
      _look.applyMatrix4(this.room.matrixWorld);
    }
    const cam = this.camera;
    cam.up.set(0, 1, 0);
    cam.position.copy(_pos);
    cam.lookAt(_look);

    const b = this._blend;
    if (b) {
      b.t += dt > 0 ? dt : 0;
      const k = ease.inOutCubic(clamp(b.t / b.duration));
      _q.copy(cam.quaternion);
      cam.position.lerpVectors(this._blendPos, _pos, k);
      cam.quaternion.slerpQuaternions(this._blendQuat, _q, k);
      if (k >= 1) this._blend = null;
    }
    this.game.shake?.apply(cam);
  }

  /**
   * Build the pivot (his head, lifted, then shifted to the shoulder by `scale` of the offset - each step kept out of
   * walls / the ceiling by a sphere cast) into _piv and the arm direction into _dir. Returns the free arm length.
   * Expects _head = his head position.
   */
  _place(p, rx, rz, sq, scale) {
    _piv.copy(_head);
    _ray.set(0, 1, 0);
    _piv.y += Math.max(0, this._cast(_head, _ray, this._pivot.y - _head.y + SQUEEZE_LIFT * sq + PIVOT_CLEARANCE) - PIVOT_CLEARANCE);
    _goal.copy(_piv);
    const shoulder = (this.shoulder + SQUEEZE_SHOULDER * sq) * this._side * scale;
    _ray.set(this._pivot.x - p.x + rx * shoulder, 0, this._pivot.z - p.z + rz * shoulder);
    const reach = _ray.length();
    if (reach > 1e-5) {
      _ray.multiplyScalar(1 / reach);
      _piv.addScaledVector(_ray, Math.max(0, Math.min(reach, this._cast(_goal, _ray, reach + PIVOT_CLEARANCE) - PIVOT_CLEARANCE)));
    }
    setArmDir(_dir, this.yaw, Math.min(this.pitch + this._boost, PITCH_LIMIT));
    return this._cast(_piv, _dir, this.distance);
  }

  /** Can a lens at arm length `len` (along _dir from _piv) see his head? */
  _sees(len) {
    _ray.copy(_piv).addScaledVector(_dir, len).sub(_head);
    const d = _ray.length();
    if (d < 0.05) return true;
    _ray.multiplyScalar(1 / d);
    return this._cast(_head, _ray, d, LOS_RADIUS) >= d - 0.01;
  }

  /** Lens distance to his body axis decides whether he is drawn. Uses the room-local lens position in _pos. */
  _updateFade(p) {
    const y = clamp(_pos.y, BODY_Y0 + this._lift, BODY_Y1 + this._lift);
    const d = Math.hypot(_pos.x - p.x, _pos.y - y, _pos.z - p.z);
    const alpha = smoothstep(HIDE_BELOW, SHOW_ABOVE, d);
    if (alpha !== this._alpha) {
      this._alpha = alpha;
      this.onFade?.(alpha);
    }
    if (this._hidden ? alpha >= 1 : alpha <= 0) this._setHidden(!this._hidden);
  }

  _setHidden(hidden) {
    this._hidden = hidden;
    if (this.fadeTarget) this.fadeTarget.visible = !hidden;
    if (!hidden && this._alpha < 1) {
      this._alpha = 1;
      this.onFade?.(1);
    }
  }

  /**
   * Sphere cast (radius r, default CAMERA.collisionRadius) from `o` along unit `d`: how far the lens centre can travel, up to
   * `max`. Boxes are inflated by the radius (slab test, no allocation); the floor / ceiling limits are planes.
   * A box the origin already touches only blocks if the ray heads further into it.
   */
  _cast(o, d, max, r = CAMERA.collisionRadius) {
    let best = max;
    if (d.y < -1e-6) best = Math.min(best, Math.max(0, (o.y - this.minY) / -d.y));
    else if (d.y > 1e-6) best = Math.min(best, Math.max(0, (this._maxY - o.y) / d.y));
    const boxes = this.collision?.boxes;
    if (!boxes) return best;
    RB.r = r;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (!b.enabled || !b.blocksCamera) continue;
      RB.max = best;
      rayBox(o, d, b.min, b.max);
      const t = RB.t;
      if (t < 0) {
        // origin inside the inflated box: block only when moving toward the real box
        const cx = clamp(o.x, b.min.x, b.max.x) - o.x;
        const cyy = clamp(o.y, b.min.y, b.max.y) - o.y;
        const cz = clamp(o.z, b.min.z, b.max.z) - o.z;
        const inside = cx === 0 && cyy === 0 && cz === 0;
        if (!inside && cx * d.x + cyy * d.y + cz * d.z > 0) best = 0;
      } else if (t < best) best = t;
    }
    return best;
  }
}

/** Arm direction (from pivot toward the lens) for a view yaw / pitch. */
function setArmDir(out, yaw, pitch) {
  const cp = Math.cos(pitch);
  return out.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
}

/** rayBox's inputs (radius, limit) and output, as fields: numbers passed to or returned from a function that V8 does
 *  not inline are boxed on the heap, and _cast calls this once per box per cast (~30 x 10 a frame). */
const RB = { r: 0, max: 0, t: 0 };

/**
 * Ray vs AABB (min / max inflated by RB.r) slab test. Sets RB.t to the entry distance in [0, RB.max), Infinity on a
 * miss (or beyond RB.max), or -1 when the origin is already inside the box.
 */
function rayBox(o, d, mn, mx) {
  const r = RB.r;
  const x0 = mn.x - r;
  const y0 = mn.y - r;
  const z0 = mn.z - r;
  const x1 = mx.x + r;
  const y1 = mx.y + r;
  const z1 = mx.z + r;
  if (o.x >= x0 && o.x <= x1 && o.y >= y0 && o.y <= y1 && o.z >= z0 && o.z <= z1) {
    RB.t = -1;
    return;
  }
  let tmin = 0;
  let tmax = RB.max;
  // x
  if (Math.abs(d.x) < 1e-9) {
    if (o.x < x0 || o.x > x1) return void (RB.t = Infinity);
  } else {
    let t1 = (x0 - o.x) / d.x;
    let t2 = (x1 - o.x) / d.x;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return void (RB.t = Infinity);
  }
  // y
  if (Math.abs(d.y) < 1e-9) {
    if (o.y < y0 || o.y > y1) return void (RB.t = Infinity);
  } else {
    let t1 = (y0 - o.y) / d.y;
    let t2 = (y1 - o.y) / d.y;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return void (RB.t = Infinity);
  }
  // z
  if (Math.abs(d.z) < 1e-9) {
    if (o.z < z0 || o.z > z1) return void (RB.t = Infinity);
  } else {
    let t1 = (z0 - o.z) / d.z;
    let t2 = (z1 - o.z) / d.z;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return void (RB.t = Infinity);
  }
  RB.t = tmin;
}
