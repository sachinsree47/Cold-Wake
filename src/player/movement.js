// =====================================================================================================
// movement.js - the hero's locomotion as PURE FUNCTIONS OVER PLAIN DATA.
//
// No three.js, no DOM, no game object: numbers, plain { x, z } style objects and a CollisionWorld (itself plain
// data). The same file is meant to run unchanged on an authoritative server later, so everything that decides
// where the hero ends up lives here; PlayerController only feeds it input and shows the result.
//
//   const s = createMoveState(x, z, heading);
//   const intent = { x: 0, z: 0, run: false, jump: false };
//   intentFromInput(axis.x, axis.y, cameraYaw, runHeld, intent);       // keyboard -> room-local intent
//   intent.jump = jumpPressedThisFrame && jumpingAllowed;              // see THE JUMP below
//   s.waterDepth = depthAtFeet;                                        // environment, set before each step
//   stepMovement(s, intent, dt, collision, tuning);                    // one frame (sub-stepped internally)
//
//   const walk = makeWalkScript(s, x, z, { speed, heading, run });     // scripted straight-line walk (cutscenes)
//   if (stepWalkScript(s, walk, dt, tuning)) ...                       // true on the frame it is finished
//   const turn = makeTurnScript(s, heading, seconds);                  // scripted turn on the spot
//   if (stepTurnScript(s, turn, dt)) ...
//
// STATE (all room-local, floor plane = XZ, see config.js for the axes)
//   x, z            feet position                                    heading   yaw, radians (0 faces +Z)
//   vx, vz          drive velocity: what his legs are doing. It follows the intent with accel / decel; when an
//                   obstacle stops him only the component going INTO the obstacle is removed, so he slides.
//   gvx, gvz        ground velocity over the last step (after collisions)          speed   ground speed (m/s)
//   moved           distance covered during the last step
//   moving          really covering ground (hysteresis)              running   really faster than a walk (hysteresis)
//   wading          water above tuning.wadeDepth (hysteresis)        blocked   pushing into something this step
//   bump            speed (m/s) he ran into something with, on the first step of a contact; otherwise 0
//   footfalls, foot footsteps completed during the last step and the foot that landed last ('L' | 'R')
//   waterDepth      INPUT: depth of water at his feet
//   drag            INPUT: 1 = nothing in the way; below 1, his pace is multiplied by it (shoving through floating
//                   luggage). Like waterDepth it is the caller's to set every frame; a teleport does not reset it.
//   y, vy           height of the feet above the floor and vertical speed (a jump); y is 0 whenever he is grounded
//   grounded        feet on the floor                               airTime   seconds since take-off (0 on the floor)
//   jumped, landed  true on the step he took off / touched down      landSpeed downward speed (m/s) at that touch-down
//
// THE JUMP (intent.jump = Space pressed this frame; the caller decides whether jumping is allowed at all)
//   A short hop to clear LOW obstacles. He always comes down on the floor: the floor is y = 0 everywhere, and every
//   collider stops him exactly as on the ground, whatever his height - except boxes flagged `jumpable`, which are
//   ignored while his feet are above their top (and on the way up, if this jump will take them above it). The feet
//   are drawn up under him in the air, tuning.jumpTuck above the height of the jump. He can never stand on anything.
//   Take-off needs grounded and waterDepth < tuning.jumpMaxDepth; in water the take-off speed is scaled by
//   1 - 0.6 * waterDepth / jumpMaxDepth. A press up to tuning.jumpBuffer seconds before landing still counts.
//   The horizontal velocity is fixed at take-off (the full pace in the direction held, so a jump from a standstill
//   against an obstacle still carries him over it) and is not steered in the air.
//
// TUNING is config.PLAYER (walkSpeed, runSpeed, accel, decel, turnLambda, waterSpeedCurve, wadeDepth,
// stepLengthWalk, stepLengthRun, jumpSpeed, gravity, jumpMaxDepth, jumpBuffer). Anything in MOVE_DEFAULTS can be
// overridden by adding the same key to it.
// Nothing here allocates per call (stepMovement / stepWalkScript / stepTurnScript are allocation-free).
// =====================================================================================================

import { PLAYER, HERO } from '../config.js';
import { piecewise, angleDelta, wrapAngle, smoothstep, ease } from '../core/mathx.js';

export const MOVE_DEFAULTS = Object.freeze({
  radius: HERO.radius, // collision circle
  bodyMinY: 0.05, // colliders overlapping this height span stop him
  bodyMaxY: 1.7,
  maxStep: 1 / 60, // longest simulation step; longer frames are split
  maxSubSteps: 12, // ...into at most this many (a frame longer than that is simulated in slow motion)
  maxTurnRate: 11, // rad/s cap on the exponential turn, so a 180 reversal reads as a turn, not a snap
  // Water makes him heavy: multiplier on accel and decel by depth, so starting and stopping take longer.
  waterInertiaCurve: [
    [0.0, 1.0],
    [0.15, 0.85],
    [0.5, 0.5],
    [0.95, 0.3],
    [1.35, 0.2],
    [1.7, 0.16],
  ],
  // ...and slower to turn.
  waterTurnCurve: [
    [0.0, 1.0],
    [0.5, 0.82],
    [1.35, 0.55],
  ],
  moveOn: 0.2, // ground speed above which he counts as moving...
  moveOff: 0.1, // ...and below which he no longer does
  runOn: 1.2, // run gait starts above walk pace x this...
  runOff: 1.06, // ...and ends below walk pace x this
  gaitHold: 0.15, // seconds a run survives a dip in speed while run is still held
  wadeHysteresis: 0.12, // metres below wadeDepth before he stops wading (the floor of a listing room slopes more than 0.1)
  wadeSpeed: 1.0, // ground speed the `wade` clip is authored for
  stepLengthWade: 0.6, // stride in deep water
  scriptBrake: 5, // m/s^2 a scripted walk slows down with on arrival
  scriptMinSpeed: 0.3, // it never crawls slower than this, so it always arrives
  scriptTurnDistance: 0.4, // within this distance of the target it starts turning to the requested final heading
  scriptTurnTime: 0.7, // longest final turn after arriving
});

const _p = { x: 0, y: 0, z: 0 };

const opt = (tuning, key) => (tuning[key] !== undefined ? tuning[key] : MOVE_DEFAULTS[key]);

// ------------------------------------------------------------------------------------------------ state

export function createMoveState(x = 0, z = 0, heading = 0) {
  return resetMoveState(
    {
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
      heading: 0,
      waterDepth: 0,
      drag: 1,
      gvx: 0,
      gvz: 0,
      speed: 0,
      moved: 0,
      moving: false,
      running: false,
      wading: false,
      blocked: false,
      bump: 0,
      footfalls: 0,
      foot: 'R',
      stride: 0.5,
      gaitTimer: 0,
      contact: false,
      y: 0,
      vy: 0,
      grounded: true,
      airTime: 0,
      jumped: false,
      landed: false,
      landSpeed: 0,
      jumpBuffer: 0,
    },
    x,
    z,
    heading,
  );
}

/** Put the hero somewhere with no motion at all (teleports, cuts). Keeps waterDepth and the wading flag. */
export function resetMoveState(s, x, z, heading) {
  s.x = x;
  s.z = z;
  s.heading = wrapAngle(heading);
  s.vx = s.vz = 0;
  s.gvx = s.gvz = 0;
  s.speed = 0;
  s.moved = 0;
  s.moving = false;
  s.running = false;
  s.blocked = false;
  s.bump = 0;
  s.footfalls = 0;
  s.foot = 'R'; // so the first step lands on the left
  s.stride = 0.5; // ...after half a stride
  s.gaitTimer = 0;
  s.contact = false;
  ground(s);
  s.jumped = false;
  s.landed = false;
  s.landSpeed = 0;
  return s;
}

/** Feet on the floor, no vertical motion, nothing buffered (teleports, scripted moves). */
function ground(s) {
  s.y = 0;
  s.vy = 0;
  s.grounded = true;
  s.airTime = 0;
  s.jumpBuffer = 0;
}

/** Take-off speed for water of this depth, or 0 when it is too deep to jump. */
export function jumpSpeedAt(tuning, depth) {
  const d = depth > 0 ? depth : 0;
  const max = tuning.jumpMaxDepth;
  if (!(tuning.jumpSpeed > 0) || !(max > 0) || d >= max) return 0;
  return tuning.jumpSpeed * (1 - (0.6 * d) / max);
}

// ------------------------------------------------------------------------------------------------ helpers

/** Speed multiplier for water of this depth (tuning.waterSpeedCurve). */
export function speedMultiplier(tuning, depth) {
  return piecewise(tuning.waterSpeedCurve, depth > 0 ? depth : 0);
}

/** Multiplier on accel / decel for water of this depth (heavier starts and stops). */
export function inertiaMultiplier(tuning, depth) {
  return piecewise(opt(tuning, 'waterInertiaCurve'), depth > 0 ? depth : 0);
}

/**
 * Camera-relative keys to a room-local intent.
 * @param {number} axisX right - left   @param {number} axisY forward - back   (Input.axis())
 * @param {number} cameraYaw heading of the view direction on the floor plane: "forward" means away from the camera
 * @param {boolean} run
 * @param {{ x: number, z: number, run: boolean }} out
 */
export function intentFromInput(axisX, axisY, cameraYaw, run, out) {
  const sin = Math.sin(cameraYaw);
  const cos = Math.cos(cameraYaw);
  // view forward = (sin, cos); the camera's right is forward rotated by -90 degrees = (-cos, sin)
  out.x = sin * axisY - cos * axisX;
  out.z = cos * axisY + sin * axisX;
  out.run = !!run;
  return out;
}

/** Looping clip that suits the state: 'idle' | 'walk' | 'run' | 'wade' | 'wadeIdle'. */
export function locomotionClip(s) {
  if (!s.moving) return s.wading ? 'wadeIdle' : 'idle';
  return s.wading ? 'wade' : s.running ? 'run' : 'walk';
}

/**
 * Playback rate for locomotionClip(s) so the stride matches the ground actually covered.
 * clipSpeed (optional): the clip's real ground speed at rate 1 for the figure that plays it
 * (Humanoid.groundSpeed(clip)). Without it the tuning speeds are assumed (walkSpeed / runSpeed / wadeSpeed).
 */
export function locomotionRate(s, tuning = PLAYER, clipSpeed = 0) {
  if (!s.moving) return 1;
  const has = clipSpeed > 0;
  if (s.wading) return clampRate(s.speed / (has ? clipSpeed : opt(tuning, 'wadeSpeed')), 0.6, 1.8);
  if (s.running) return clampRate(s.speed / (has ? clipSpeed : tuning.runSpeed), 0.55, 1.35);
  return clampRate(s.speed / (has ? clipSpeed : tuning.walkSpeed), 0.45, 1.6);
}

const clampRate = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Turn `heading` toward `target` exponentially (lambda) but never faster than maxRate. */
function turnToward(heading, target, lambda, maxRate, h) {
  const d = angleDelta(heading, target);
  let step = d * (1 - Math.exp(-lambda * h));
  const cap = maxRate * h;
  if (step > cap) step = cap;
  else if (step < -cap) step = -cap;
  return heading + step;
}

// ------------------------------------------------------------------------------------- player-driven step

// Per-frame constants shared by the sub-steps (set by stepMovement, read by subStep). One scratch object with double
// fields keeps the hot path free of allocations; stepMovement is not re-entrant, which a single-threaded loop never needs.
const F = { tx: 0.5, tz: 0.5, target: 0.5, dirX: 0.5, dirZ: 0.5, accel: 0.5, decel: 0.5, turn: 0.5, maxTurn: 0.5, radius: 0.5, y0: 0.5, y1: 0.5, gravity: 0.5, tuck: 0.5 };

/** Move the drive velocity toward the target: `accel` while that speeds him up or turns him, `decel` to brake. */
function drive(s, h) {
  const dx = F.tx - s.vx;
  const dz = F.tz - s.vz;
  const d = Math.hypot(dx, dz);
  if (d <= 0) return;
  // braking = the change points against the current velocity (releasing keys, reversing)
  const rate = (F.target > 0 && dx * s.vx + dz * s.vz >= -1e-9 ? F.accel : F.decel) * h;
  if (d <= rate) {
    s.vx = F.tx;
    s.vz = F.tz;
  } else {
    s.vx += (dx / d) * rate;
    s.vz += (dz / d) * rate;
  }
}

const _probe = { x: 0, y: 0, z: 0 };
const blocksPlayer = (b) => b.blocksPlayer;

/**
 * Did the push-out come from the outside corner of a box (a chair corner, a door jamb)? Box faces push along an axis
 * and a concave corner (two walls) pushes diagonally but has free space behind the contact point; only a convex
 * corner pushes diagonally with solid material right behind the contact point.
 */
function isConvexCorner(collision, p, nx, nz) {
  if (Math.abs(nx) < 0.2 || Math.abs(nz) < 0.2 || !collision.containsPoint) return false;
  const d = F.radius + 0.03;
  _probe.x = p.x - nx * d;
  _probe.y = (F.y0 + F.y1) * 0.5;
  _probe.z = p.z - nz * d;
  return collision.containsPoint(_probe, blocksPlayer);
}

/**
 * Corner rounding: a body clipping an outside corner is deflected around it instead of being stopped, so brushing
 * furniture or a door jamb keeps most of his pace. `headOn` is 1 when the corner is dead ahead (then he stops as
 * against a wall) and falls off as the corner sits further to the side of his path.
 */
function roundCorner(s, v0, headOn) {
  const vt = Math.hypot(s.vx, s.vz);
  if (vt < 1e-6) return;
  const keep = 1 - smoothstep(0.9, 0.99, headOn);
  const k = (vt + (v0 - vt) * keep) / vt;
  s.vx *= k;
  s.vz *= k;
}

function subStep(s, h, collision) {
  // In the air the horizontal velocity is whatever it was at take-off: no steering, no braking.
  if (s.grounded) drive(s, h);
  else {
    // exact for constant gravity, so the apex and the air time do not depend on the frame rate
    s.y += s.vy * h - 0.5 * F.gravity * h * h;
    s.vy -= F.gravity * h;
    s.airTime += h;
    if (s.y <= 0) {
      s.landSpeed = -s.vy;
      s.y = 0;
      s.vy = 0;
      s.grounded = true;
      s.airTime = 0;
      s.landed = true;
    }
  }
  const px = s.x;
  const pz = s.z;
  const ax = px + s.vx * h;
  const az = pz + s.vz * h;
  _p.x = ax;
  _p.z = az;
  let pushed = false;

  if (collision) {
    // A jumpable box is ignored while the feet are above its top, and on the way up while this jump is going to
    // clear it (the height the feet will reach counts, so a take-off right against the box carries over it; a hop
    // too weak to clear it, in deep water say, is blocked like a wall). "The feet" are where the jump clip draws
    // them: the knees come up, so they ride tuning.jumpTuck above the height of the jump itself. Once they come
    // down below the top the normal push-out moves the hero clear. Every other box is resolved as if the hero
    // stood on the floor.
    const feetY = s.grounded ? 0 : (s.vy > 0 ? s.y + (s.vy * s.vy) / (2 * F.gravity) : s.y) + F.tuck;
    collision.resolveCircle(_p, F.radius, F.y0, F.y1, 4, feetY);
    const cx = _p.x - ax;
    const cz = _p.z - az;
    const c2 = cx * cx + cz * cz;
    if (c2 > 1e-14) {
      // The correction points out of whatever he ran into (in a corner it is the sum of both walls' pushes, which
      // is exactly the blocked part of the motion). Remove only the velocity going into it: he slides along.
      pushed = true;
      const c = Math.sqrt(c2);
      const nx = cx / c;
      const nz = cz / c;
      const vn = s.vx * nx + s.vz * nz;
      if (vn < 0) {
        const v0 = Math.hypot(s.vx, s.vz);
        if (!s.contact && -vn > s.bump) s.bump = -vn;
        s.vx -= vn * nx;
        s.vz -= vn * nz;
        if (F.tx * nx + F.tz * nz < 0) s.blocked = true;
        if (isConvexCorner(collision, _p, nx, nz)) roundCorner(s, v0, -vn / v0);
      }
    }
  }
  s.contact = pushed;
  s.x = _p.x;
  s.z = _p.z;
  const mx = _p.x - px;
  const mz = _p.z - pz;
  const moved = Math.hypot(mx, mz);

  if (F.target > 0) {
    // Face where he is trying to go; while an obstacle deflects him, face where he is actually sliding.
    let fx = F.dirX;
    let fz = F.dirZ;
    if (pushed && moved > 1e-9) {
      const w = smoothstep(0.3, 0.7, moved / (h * F.target));
      fx += (mx / moved - fx) * w;
      fz += (mz / moved - fz) * w;
    }
    s.heading = turnToward(s.heading, Math.atan2(fx, fz), F.turn, F.maxTurn, h);
  }
  return moved;
}

/**
 * Advance the hero by one frame under player control.
 * @param {object} s state from createMoveState()
 * @param {{ x: number, z: number, run: boolean }} intent desired direction of travel on the floor plane (length 0..1,
 *        0 = stand still) and whether he wants to run. Build it with intentFromInput().
 * @param {number} dt seconds
 * @param {{ resolveCircle: Function } | null} collision CollisionWorld, or null for open floor
 * @param {object} [tuning] config.PLAYER
 * @returns {object} s
 */
export function stepMovement(s, intent, dt, collision, tuning = PLAYER) {
  s.moved = 0;
  s.footfalls = 0;
  s.bump = 0;
  s.blocked = false;
  s.jumped = false;
  s.landed = false;
  if (!(dt > 0)) return s;

  const depth = s.waterDepth > 0 ? s.waterDepth : 0;
  // s.drag: something he is shoving through (a floating trunk) holds him back on top of the water
  const mult = speedMultiplier(tuning, depth) * (s.drag > 0 && s.drag < 1 ? s.drag : 1);
  let mag = Math.hypot(intent.x, intent.z);
  if (mag > 1e-6) {
    F.dirX = intent.x / mag;
    F.dirZ = intent.z / mag;
    if (mag > 1) mag = 1;
  } else {
    mag = 0;
    F.dirX = F.dirZ = 0;
  }
  const wantRun = mag > 0 && !!intent.run;
  F.target = (wantRun ? tuning.runSpeed : tuning.walkSpeed) * mult * mag;
  F.tx = F.dirX * F.target;
  F.tz = F.dirZ * F.target;
  const inertia = inertiaMultiplier(tuning, depth);
  F.accel = tuning.accel * inertia;
  F.decel = tuning.decel * inertia;
  const turnMul = piecewise(opt(tuning, 'waterTurnCurve'), depth);
  F.turn = tuning.turnLambda * turnMul;
  F.maxTurn = opt(tuning, 'maxTurnRate') * turnMul;
  F.radius = opt(tuning, 'radius');
  F.y0 = opt(tuning, 'bodyMinY');
  F.y1 = opt(tuning, 'bodyMaxY');
  F.gravity = tuning.gravity > 0 ? tuning.gravity : 14;
  F.tuck = tuning.jumpTuck > 0 ? tuning.jumpTuck : 0;

  // The jump: a press now, or one made just before he landed, takes off if he is on the floor in shallow water.
  if (intent.jump && !s.grounded) s.jumpBuffer = tuning.jumpBuffer || 0;
  if ((intent.jump || s.jumpBuffer > 0) && s.grounded) {
    const v = jumpSpeedAt(tuning, depth);
    s.jumpBuffer = 0;
    if (v > 0) {
      s.vy = v;
      s.grounded = false;
      s.airTime = 0;
      s.jumped = true;
      // he springs off at full pace in the direction held, even from a standstill against the obstacle
      if (F.target > 0) {
        s.vx = F.tx;
        s.vz = F.tz;
      }
    }
  }

  // Split long frames so a hitch can neither tunnel him through a wall nor change how the controls feel.
  const maxStep = opt(tuning, 'maxStep');
  const maxSub = opt(tuning, 'maxSubSteps');
  let n = Math.ceil(dt / maxStep - 1e-6);
  if (n < 1) n = 1;
  let sim = dt;
  if (n > maxSub) {
    n = maxSub;
    sim = maxSub * maxStep;
  }
  const h = sim / n;
  const x0 = s.x;
  const z0 = s.z;
  let path = 0;
  for (let i = 0; i < n; i++) path += subStep(s, h, collision);
  s.heading = wrapAngle(s.heading);
  if (s.jumpBuffer > 0) s.jumpBuffer = Math.max(0, s.jumpBuffer - dt);

  finishStep(s, dt, path, s.x - x0, s.z - z0, wantRun, tuning, mult);
  return s;
}

/** Shared bookkeeping after a step: ground speed, moving / running / wading flags and footfalls. */
function finishStep(s, dt, path, dx, dz, wantRun, tuning, mult) {
  const speed = path / dt;
  s.moved = path;
  s.speed = speed;
  s.gvx = dx / dt;
  s.gvz = dz / dt;

  if (s.moving) {
    if (speed < opt(tuning, 'moveOff')) s.moving = false;
  } else if (speed > opt(tuning, 'moveOn')) s.moving = true;

  const depth = s.waterDepth > 0 ? s.waterDepth : 0;
  if (s.wading) {
    if (depth < tuning.wadeDepth - opt(tuning, 'wadeHysteresis')) s.wading = false;
  } else if (depth > tuning.wadeDepth) s.wading = true;

  // The run gait follows the ground he really covers. Starting is immediate; a brief dip (clipping a chair) is
  // ridden out while run is still held, so the gait does not flicker.
  const walkPace = tuning.walkSpeed * mult;
  const fast = s.moving && speed > walkPace * opt(tuning, s.running ? 'runOff' : 'runOn');
  if (fast === s.running) s.gaitTimer = 0;
  else if (fast) {
    s.running = true;
    s.gaitTimer = 0;
  } else {
    s.gaitTimer += dt;
    if (!wantRun || !s.moving || s.gaitTimer >= opt(tuning, 'gaitHold')) {
      s.running = false;
      s.gaitTimer = 0;
    }
  }

  if (!s.grounded) {
    s.stride = 0.5; // no footfalls in the air; the first one after landing comes half a stride in
  } else if (s.moving) {
    const stride = s.wading ? opt(tuning, 'stepLengthWade') : s.running ? tuning.stepLengthRun : tuning.stepLengthWalk;
    s.stride += path / stride;
    while (s.stride >= 1) {
      s.stride -= 1;
      s.foot = s.foot === 'L' ? 'R' : 'L';
      s.footfalls++;
    }
  } else {
    s.stride = 0.5; // the first footfall after setting off comes half a stride in
  }
}

// ------------------------------------------------------------------------------------------- scripted moves

/**
 * Describe a scripted straight-line walk for stepWalkScript().
 * @param {object} s state (to measure the distance and the water)
 * @param {number} x target   @param {number} z target
 * @param {{ speed?: number, heading?: number, run?: boolean }} [opts] speed in m/s (default: walking pace - or
 *        running pace with run - for the water he stands in); heading = yaw to end up facing; run = show the run gait
 */
export function makeWalkScript(s, x, z, opts = {}, tuning = PLAYER) {
  const mult = speedMultiplier(tuning, s.waterDepth);
  const speed = Math.max(0.05, opts.speed ?? (opts.run ? tuning.runSpeed : tuning.walkSpeed) * mult);
  const dist = Math.hypot(x - s.x, z - s.z);
  return {
    x,
    z,
    speed,
    run: !!opts.run,
    heading: opts.heading,
    phase: 'walk', // 'walk' -> 'turn' (only with a final heading) -> 'done'
    elapsed: 0,
    turnTime: 0,
    // generous: covers the run-up, the gentle arrival and the final turn. Past this the walk simply snaps home.
    timeout: dist / Math.max(speed, opt(tuning, 'scriptMinSpeed')) + 3,
  };
}

/**
 * Advance a scripted walk by one frame: a straight line to the target ignoring input and collisions, easing in to
 * land EXACTLY on it, then (with a final heading) turning on the spot. Returns true once finished; on that frame the
 * hero stands exactly on the target with exactly the final heading. Can never hang: past script.timeout it snaps.
 */
export function stepWalkScript(s, script, dt, tuning = PLAYER) {
  s.moved = 0;
  s.footfalls = 0;
  s.bump = 0;
  s.blocked = false;
  s.jumped = false;
  s.landed = false;
  if (!s.grounded) ground(s); // a scripted walk always happens on the floor
  if (script.phase === 'done') return true;
  if (!(dt > 0)) return false;
  script.elapsed += dt;
  const mult = speedMultiplier(tuning, s.waterDepth);
  const timedOut = script.elapsed >= script.timeout;
  let path = 0;
  let gx = 0;
  let gz = 0;

  if (script.phase === 'walk') {
    const dx = script.x - s.x;
    const dz = script.z - s.z;
    const dist = Math.hypot(dx, dz);
    let arrived = timedOut || dist < 1e-4;
    if (!arrived) {
      const ux = dx / dist;
      const uz = dz / dist;
      // pace along the line: run up with the normal acceleration, ease off on a braking curve near the target
      const minV = Math.min(script.speed, opt(tuning, 'scriptMinSpeed'));
      const cap = Math.max(minV, Math.min(script.speed, Math.sqrt(2 * opt(tuning, 'scriptBrake') * dist)));
      let v = s.vx * ux + s.vz * uz;
      v = v < cap ? Math.min(cap, Math.max(v, 0) + tuning.accel * inertiaMultiplier(tuning, s.waterDepth) * dt) : cap;
      if (v < minV) v = minV;
      const step = v * dt;
      if (step >= dist) {
        path = dist;
        arrived = true;
      } else {
        path = step;
        s.vx = ux * v;
        s.vz = uz * v;
      }
      gx = ux * path;
      gz = uz * path;
      const face = script.heading !== undefined && dist < opt(tuning, 'scriptTurnDistance') ? script.heading : Math.atan2(ux, uz);
      s.heading = wrapAngle(turnToward(s.heading, face, tuning.turnLambda, opt(tuning, 'maxTurnRate'), dt));
    }
    if (arrived) {
      s.x = script.x;
      s.z = script.z;
      s.vx = s.vz = 0;
      script.phase = script.heading === undefined ? 'done' : 'turn';
    } else {
      s.x += gx;
      s.z += gz;
    }
  } else if (script.phase === 'turn') {
    script.turnTime += dt;
    s.heading = wrapAngle(turnToward(s.heading, script.heading, tuning.turnLambda, opt(tuning, 'maxTurnRate'), dt));
    if (timedOut || script.turnTime >= opt(tuning, 'scriptTurnTime') || Math.abs(angleDelta(s.heading, script.heading)) < 0.01) {
      script.phase = 'done';
    }
  }
  if (timedOut && script.phase !== 'done') script.phase = 'done';
  if (script.phase === 'done') {
    s.x = script.x;
    s.z = script.z;
    s.vx = s.vz = 0;
    if (script.heading !== undefined) s.heading = wrapAngle(script.heading);
  }

  finishStep(s, dt, path, gx, gz, script.run, tuning, mult);
  // a scripted walk shows the gait it asked for, whatever the pace
  if (s.moving) s.running = script.run;
  return script.phase === 'done';
}

/** Describe a scripted turn on the spot to `heading` over `duration` seconds (eased, lands exactly). */
export function makeTurnScript(s, heading, duration = 0.3) {
  return { from: s.heading, delta: angleDelta(s.heading, heading), to: wrapAngle(heading), duration: Math.max(0, duration), t: 0 };
}

/** Advance a scripted turn. Returns true once finished (heading is then exactly the target). */
export function stepTurnScript(s, script, dt) {
  script.t += dt > 0 ? dt : 0;
  if (script.t >= script.duration) {
    s.heading = script.to;
    return true;
  }
  s.heading = wrapAngle(script.from + script.delta * ease.inOutSine(script.t / script.duration));
  return false;
}
