// =====================================================================================================
// PlayerController - turns input into movement of the hero inside a room (camera-relative, collides with the
// room's CollisionWorld, slows down in water) and drives the Humanoid's locomotion clips.
//
// The simulation itself lives in player/movement.js as pure functions over plain data (it will later run on an
// authoritative server unchanged). This class is the thin client layer: it reads game.input, calls stepMovement /
// the scripted-move helpers, mirrors the result into THREE vectors and the Humanoid, keeps the stats and raises
// the 'step' events. It allocates nothing per frame.
//
// All positions are ROOM-LOCAL (the humanoid's group must be a child of the room root). The floor is y = 0.
//
// CONTRACT
//   new PlayerController(game, { humanoid, collision, tuning = PLAYER })
//   position: THREE.Vector3           feet position, room-local (y is 0 except during a jump)
//   heading: number                   yaw (radians): 0 faces +Z, PI/2 faces +X (same as Object3D.rotation.y)
//   velocity: THREE.Vector3           room-local m/s (ground velocity actually covered, after collisions)
//   speed: number                     horizontal ground speed (getter)
//   inputEnabled: boolean             false = ignore the keyboard (cutscenes); the hero still animates
//   waterDepth: number                set by the level every frame (depth at the hero's feet): slows movement per
//                                     tuning.waterSpeedCurve, makes starting / stopping / turning heavier, makes the
//                                     walk heavier little by little from 0.2 m (Humanoid.setWade) and swaps walk/run
//                                     for wade (idle for wadeIdle) above tuning.wadeDepth, in a slow cross-fade that
//                                     keeps the feet in step
//   drag: number                      set by the level every frame: 1 (default) = nothing in the way; below 1 the
//                                     hero's pace is multiplied by it (shoving through floating luggage)
//   crouch: boolean                   set by the level every frame: true = bent double (under smoke). The hero moves at
//                                     the crouching pace (the `crouchWalk` clip; `crouch` standing still), cannot
//                                     sprint or jump. Ignored afloat and while an action clip plays.
//   isMoving / isRunning: boolean     (getters) really covering ground / really faster than a walk. Pushing against a
//                                     wall without moving is NOT moving (and shows idle, not running on the spot).
//   stats: { distance, time: { forward, back, left, right }, runTime, steps, jumps }   accumulated while under player
//                                     control; time.* only counts while that direction key is held AND the hero actually
//                                     moves; runTime only while he is actually faster than a walk
//   resetStats()
//   on(type, fn) -> unsubscribe       'step' -> { foot: 'L' | 'R', depth, running }   (footfalls, for audio / splashes)
//                                     feet alternate, one event per stride length covered (scripted walks too).
//                                     'bump' -> { speed }   ran into a wall / furniture at `speed` m/s (> 1.2 m/s)
//                                     'jump' -> { depth }   took off          'land' -> { depth, speed }   touched down
//                                     (speed = downward m/s at the touch-down)
//   jumpEnabled: boolean              true (default) = Space jumps. The jump (movement.js) also needs: input enabled, on
//                                     the floor, water shallower than tuning.jumpMaxDepth, no walkTo / face running and
//                                     no action clip playing. Levels switch it off while a task is active.
//   isAirborne: boolean               (getter) off the floor in a jump. position.y is then the height of the feet;
//                                     it is 0 at every other time, except afloat (below).
//   floatDepth: number | null         null (default) = the hero stands on the floor however deep the water is. A
//                                     number = the hero is buoyant (wears a lifebelt): in water deeper than this at the
//                                     feet the figure is lifted by the excess (position.y), so the head stays out,
//                                     the `tread` clip plays and movement is at the slowest pace of waterSpeedCurve.
//                                     Not while an action clip plays (working a door the hero stays planted).
//   floatMax: number                  the most the water may lift the hero (default Infinity): set it to the room's
//                                     height less the hero's, so the head stops at the ceiling and the water then
//                                     rises over it
//   isFloating: boolean               (getter) afloat this frame
//   ground: ((x, z) => y) | null      null (default) = the floor is flat at y = 0. A function = the height of the floor
//                                     under a room-local point (a staircase, a landing): the hero stands on it, so
//                                     position.y = that height (+ a jump, + afloat). Give it a continuous function (a
//                                     ramp through the step noses): the feet follow it exactly, with no smoothing.
//                                     Collisions are still solved as on the flat floor: the set's boxes must be tall.
//   groundY: number                   height of the floor under the hero now (0 without `ground`)
//   teleport(x, z, heading)           instant placement: zeroes velocity, gait, turn smoothing and stride phase and
//                                     cancels (resolves) any walkTo / face in progress, so nothing glides after a cut
//   update(dt, cameraYaw)             cameraYaw = heading of the camera's view direction on the floor plane (room-local),
//                                     so that "forward" on the keyboard means "away from the camera"
//   walkTo(x, z, opts?) -> Promise    scripted straight-line move ignoring input and collisions, with the walk clip
//                                     (wade in deep water), turning smoothly, easing in to end EXACTLY on the target.
//                                     opts: { speed, heading (final heading to turn to on arrival), run (run gait) }.
//                                     Always resolves: snaps home after a timeout; a newer walkTo / teleport resolves it.
//   face(heading, opts?) -> Promise   scripted eased turn on the spot. opts: { duration = 0.3 }
//   playAction(clip, opts?) -> Promise  play a Humanoid clip as an action, suppressing locomotion animation (the hero
//                                     brakes to a stop and ignores movement keys while it plays).
//                                     opts: { loop = false, fade, then }. One-shots resolve when the clip ends and then release
//                                     the action; loops resolve immediately and stay until clearAction(). Calling it again
//                                     with the same one-shot restarts it (rapid 'ramDoor'); every promise resolves.
//                                     ADDED opts.then: a looping clip to hold as the action once the one-shot ends, e.g.
//                                     playAction('ramDoor', { then: 'brace' }) keeps him braced between shoves.
//                                     A one-shot also releases 0.5 s after humanoid.duration(clip) at the latest.
//   clearAction(opts?)                back to locomotion. opts: { fade = 0.2 }
//   action: string | null             current action clip
//
// ADDED
//   state: object                     the movement.js state (plain data: moving, running, wading, blocked, bump ...)
//   isScripted: boolean               (getter) a walkTo or face is in progress
//   isBlocked: boolean                (getter) pushing into an obstacle this frame
//   cuts: number                      incremented by every teleport (ThirdPersonCamera watches it to re-frame)
//   dispose()                         drop listeners and resolve anything pending
// =====================================================================================================

import * as THREE from 'three';
import { PLAYER } from '../config.js';
import { Emitter } from '../core/Events.js';
import { damp, smoothstep } from '../core/mathx.js';
import {
  createMoveState,
  resetMoveState,
  intentFromInput,
  stepMovement,
  makeWalkScript,
  stepWalkScript,
  makeTurnScript,
  stepTurnScript,
  locomotionClip,
  locomotionRate,
  jumpSpeedAt,
} from './movement.js';

const BUMP_EVENT_SPEED = 1.2;
const LOCO_FADE = 0.2;
const IDLE_FADE = 0.3; // setting off and coming to rest: a little slower than one gait handing over to another
const WADE_FADE = 0.55; // walk <-> wade, idle <-> wadeIdle: the water changes the gait slowly
const WADE_FROM = 0.2; // depth (m) from which the walk begins to grow heavier; it is at its heaviest at tuning.wadeDepth
const DRY_GAITS = { walk: true, run: true };
/** 2 = a dry gait and the deep-water gait changing places, 1 = the two ways of standing still, 0 = anything else. */
const waterChange = (a, b) => ((a === 'wade' && DRY_GAITS[b]) || (b === 'wade' && DRY_GAITS[a]) ? 2 : (a === 'idle' && b === 'wadeIdle') || (a === 'wadeIdle' && b === 'idle') ? 1 : 0);
const JUMP_CLIP = 'jump';
const JUMP_CLIP_AIR = 0.56; // seconds of the `jump` clip spent in the air at speed 1 (see characters/clips.js)
const LAND_HOLD = 0.24; // seconds a standing landing keeps the clip (the knees absorbing) before idle takes over
const TREAD_CLIP = 'tread';
const CROUCH_WALK = 'crouchWalk';
const CROUCH_IDLE = 'crouch';
const CROUCH_PACE = 0.66; // the crouching pace as a share of the walk
const FLOAT_LAMBDA = 5; // how quickly the figure rises and settles with the water when afloat

export class PlayerController {
  constructor(game, { humanoid, collision, tuning = PLAYER } = {}) {
    this.game = game;
    this.humanoid = humanoid || null;
    this.collision = collision || null;
    this.tuning = tuning;
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.heading = 0;
    this.inputEnabled = true;
    this.jumpEnabled = true;
    this.waterDepth = 0;
    this.drag = 1;
    this.crouch = false;
    this.floatDepth = null;
    this.floatMax = Infinity;
    this.ground = null;
    this.groundY = 0;
    this._crouched = false;
    this._float = 0; // metres the water is holding the hero up off the floor
    this._floating = false;
    this.action = null;
    this.cuts = 0;
    this.state = createMoveState(0, 0, 0);
    this._intent = { x: 0, z: 0, run: false, jump: false };
    this._jumpClip = false; // the `jump` clip owns the body (in the air, or absorbing a standing landing)
    this._landHold = 0;
    this._events = new Emitter();
    this._walk = null; // { script, resolve }
    this._turn = null; // { script, resolve }
    this._actionToken = 0;
    this._actionResolve = null;
    this._actionTimer = 0; // safety: a one-shot releases after its duration even if the Humanoid never reports back
    this._then = null; // loop to hold after the current one-shot (playAction opts.then)
    this._clip = null;
    this.resetStats();
  }

  get speed() {
    return this.state.speed;
  }

  get isMoving() {
    return this.state.moving;
  }

  get isRunning() {
    return this.state.moving && this.state.running;
  }

  get isScripted() {
    return !!(this._walk || this._turn);
  }

  get isBlocked() {
    return this.state.blocked;
  }

  get isAirborne() {
    return !this.state.grounded;
  }

  get isFloating() {
    return this._floating;
  }

  /** Bent double this frame (crouch asked for, and nothing overriding it). */
  get isCrouched() {
    return this._crouched;
  }

  resetStats() {
    this.stats = { distance: 0, time: { forward: 0, back: 0, left: 0, right: 0 }, runTime: 0, steps: 0, jumps: 0 };
  }

  on(type, fn) {
    return this._events.on(type, fn);
  }

  teleport(x, z, heading = this.heading) {
    this._endWalk();
    this._endTurn();
    resetMoveState(this.state, x, z, heading);
    this.cuts++;
    this._publish();
    this._clip = null; // re-pick the locomotion clip next frame without inheriting a stale playback rate
    this._jumpClip = false;
    this._landHold = 0;
  }

  walkTo(x, z, opts = {}) {
    this._endWalk();
    this._endTurn();
    if (this._jumpClip) this._endJumpClip(); // a scripted walk happens on the floor, with the walk clip
    this._syncFromPublic();
    this.state.waterDepth = this.waterDepth;
    return new Promise((resolve) => {
      this._walk = { script: makeWalkScript(this.state, x, z, opts, this.tuning), resolve };
    });
  }

  face(heading, opts = {}) {
    this._endTurn();
    this._syncFromPublic();
    return new Promise((resolve) => {
      this._turn = { script: makeTurnScript(this.state, heading, opts.duration ?? 0.3), resolve };
    });
  }

  playAction(clip, opts = {}) {
    this._releaseAction();
    const token = ++this._actionToken;
    this.action = clip;
    this._clip = null;
    this._jumpClip = false;
    this._landHold = 0;
    const h = this.humanoid;
    this._then = null;
    if (opts.loop) {
      this._actionTimer = Infinity;
      h?.play(clip, { fade: opts.fade ?? 0.2 });
      return Promise.resolve();
    }
    // A repeated one-shot (rapid 'ramDoor') restarts the clip; the Humanoid resolves the earlier promise itself.
    const restart = h && h.current === clip;
    this._actionTimer = (h ? h.duration(clip) : 0) + 0.5;
    this._then = opts.then || null;
    return new Promise((resolve) => {
      this._actionResolve = resolve;
      const done = h ? h.playOnce(clip, { fade: opts.fade ?? (restart ? 0.04 : 0.12) }) : Promise.resolve();
      done.then(() => {
        if (token === this._actionToken) this._finishAction();
      });
    });
  }

  clearAction(opts = {}) {
    this._releaseAction();
    this._then = null;
    this._actionToken++;
    this.action = null;
    this._actionTimer = 0;
    this._clip = null;
    this._playLocomotion(opts.fade ?? 0.2);
  }

  update(dt, cameraYaw = 0) {
    const s = this.state;
    const t = this.tuning;
    const input = this.game?.input;
    this._syncFromPublic();
    // Afloat (a lifebelt): water deeper than floatDepth lifts the hero until only the head is out, instead of
    // covering them. Not while an action clip plays: working a door or a handle the hero is planted on the floor.
    const floating = this.floatDepth !== null && this.waterDepth > this.floatDepth && !this.action;
    this._floating = floating;
    const lift = floating ? Math.min(this.floatMax, this.waterDepth - this.floatDepth) : 0;
    this._float = dt > 0 ? damp(this._float, lift, FLOAT_LAMBDA, dt) : lift;
    const curve = t.waterSpeedCurve;
    // ...and moves at the slowest pace the water allows
    s.waterDepth = floating && curve && curve.length ? Math.max(this.waterDepth, curve[curve.length - 1][0]) : this.waterDepth;
    const crouched = this.crouch && !floating && !this.action;
    this._crouched = crouched;
    s.drag = crouched ? this.drag * CROUCH_PACE : this.drag;
    const intent = this._intent;
    intent.x = intent.z = 0;
    intent.run = false;
    intent.jump = false;

    if (this.action && this._actionTimer !== Infinity) {
      this._actionTimer -= dt;
      if (this._actionTimer <= 0) this._finishAction();
    }

    let controlled = false;
    if (this._walk) {
      if (stepWalkScript(s, this._walk.script, dt, t)) this._endWalk();
    } else {
      controlled = this.inputEnabled && !this.action && !this._turn && !!input;
      if (controlled) {
        const a = input.axis();
        intentFromInput(a.x, a.y, cameraYaw, input.isDown('run') && !crouched, intent);
        intent.jump = this.jumpEnabled && !crouched && input.wasPressed('jump');
      }
      stepMovement(s, intent, dt, this.collision, t);
      if (this._turn && stepTurnScript(s, this._turn.script, dt)) this._endTurn();
    }

    if (controlled && dt > 0) this._accumulate(input, dt);
    if (s.footfalls > 0) this._emitSteps(controlled);
    if (s.bump > BUMP_EVENT_SPEED) this._events.emit('bump', { speed: s.bump });
    if (s.jumped) this._onJump();
    if (s.landed) this._onLand();
    if (this._landHold > 0) {
      this._landHold -= dt;
      if (this._landHold <= 0) this._endJumpClip();
    }

    if (!this.action && !this._jumpClip) this._playLocomotion(LOCO_FADE);
    this._publish();
  }

  dispose() {
    this._endWalk();
    this._endTurn();
    this._releaseAction();
    this._events.clear();
  }

  // ------------------------------------------------------------------------------------------- internals

  /** Took off: the `jump` clip takes the body, timed so that its air phase lasts as long as this jump will. */
  _onJump() {
    const s = this.state;
    this.stats.jumps++;
    const air = (2 * jumpSpeedAt(this.tuning, s.waterDepth)) / (this.tuning.gravity || 14); // seconds this jump lasts
    const h = this.humanoid;
    if (h && !this.action) {
      this._jumpClip = true;
      this._landHold = 0;
      this._clip = null;
      h.playOnce(JUMP_CLIP, { fade: 0.06, speed: air > 0.05 ? Math.min(3, JUMP_CLIP_AIR / air) : 1 });
    }
    this._events.emit('jump', { depth: this.waterDepth });
  }

  /** Touched down: keep running if he is, otherwise let the clip absorb the landing before idle takes over. */
  _onLand() {
    const s = this.state;
    this._events.emit('land', { depth: this.waterDepth, speed: s.landSpeed });
    if (!this._jumpClip) return;
    if (s.moving && !s.jumped) this._endJumpClip();
    else this._landHold = LAND_HOLD;
  }

  _endJumpClip() {
    this._jumpClip = false;
    this._landHold = 0;
    this._clip = null; // re-pick the locomotion clip; _playLocomotion cross-fades out of the jump
  }

  _accumulate(input, dt) {
    const s = this.state;
    const st = this.stats;
    st.distance += s.moved;
    if (!s.moving) return;
    if (input.isDown('forward')) st.time.forward += dt;
    if (input.isDown('back')) st.time.back += dt;
    if (input.isDown('left')) st.time.left += dt;
    if (input.isDown('right')) st.time.right += dt;
    if (s.running) st.runTime += dt;
  }

  _emitSteps(controlled) {
    const s = this.state;
    const n = s.footfalls;
    for (let i = 0; i < n; i++) {
      // s.foot is the foot that landed last; earlier footfalls of this frame alternate backwards from it
      const back = n - 1 - i;
      const foot = back % 2 === 0 ? s.foot : s.foot === 'L' ? 'R' : 'L';
      if (controlled) this.stats.steps++;
      this._events.emit('step', { foot, depth: this.waterDepth, running: s.running });
    }
  }

  _playLocomotion(fade) {
    const h = this.humanoid;
    if (!h) return;
    const s = this.state;
    // afloat, the legs tread water whether the hero is going anywhere or not
    const tread = this._floating && Array.isArray(h.clips) && h.clips.includes(TREAD_CLIP);
    let clip = tread ? TREAD_CLIP : locomotionClip(s);
    // bent double under smoke (not in deep water: there the water decides the gait)
    if (this._crouched && !tread && !s.wading) clip = s.moving ? CROUCH_WALK : CROUCH_IDLE;
    // knee-deep water makes the walk itself heavier, little by little (Humanoid.setWade) ...
    if (typeof h.setWade === 'function') h.setWade(smoothstep(WADE_FROM, this.tuning.wadeDepth, this.waterDepth));
    if (clip !== this._clip || h.current !== clip) {
      // ... and where the deep-water gait takes over from it (or hands back), the change is slow and keeps step
      const water = h.current === this._clip ? waterChange(this._clip, clip) : 0;
      const rest = clip === 'idle' || this._clip === 'idle' || clip === 'wadeIdle' || this._clip === 'wadeIdle';
      h.play(clip, { fade: fade <= 0 ? 0 : water ? WADE_FADE : rest ? IDLE_FADE : fade, sync: water === 2 });
      this._clip = clip;
    }
    // the clip's real ground speed for this figure (wade is authored for 0.95 m/s, not 1.0), so feet stay planted
    const clipSpeed = typeof h.groundSpeed === 'function' ? h.groundSpeed(clip) : 0;
    h.setSpeed(tread ? 1 : locomotionRate(s, this.tuning, clipSpeed));
  }

  /** Pick up direct writes to position / heading made by other code since the last frame. */
  _syncFromPublic() {
    const s = this.state;
    if (this.position.x !== s.x || this.position.z !== s.z) {
      s.x = this.position.x;
      s.z = this.position.z;
    }
    if (this.heading !== s.heading) s.heading = this.heading;
  }

  _publish() {
    const s = this.state;
    const g = this.ground ? this.ground(s.x, s.z) : 0;
    this.groundY = Number.isFinite(g) ? g : 0;
    this.position.set(s.x, s.y + this._float + this.groundY, s.z);
    this.velocity.set(s.gvx, s.vy, s.gvz);
    this.heading = s.heading;
    const h = this.humanoid;
    if (h) {
      h.group.position.copy(this.position);
      h.group.rotation.y = s.heading;
    }
  }

  _endWalk() {
    const w = this._walk;
    if (!w) return;
    this._walk = null;
    w.resolve();
  }

  _endTurn() {
    const tr = this._turn;
    if (!tr) return;
    this._turn = null;
    tr.resolve();
  }

  /** A one-shot ended: resolve it, then hold its `then` loop as the action or go back to locomotion. */
  _finishAction() {
    this._releaseAction();
    const next = this._then;
    this._then = null;
    this._clip = null;
    if (next) {
      this.action = next;
      this._actionTimer = Infinity;
      this.humanoid?.play(next, { fade: 0.15 });
    } else {
      this.action = null;
      this._actionTimer = 0;
    }
  }

  _releaseAction() {
    const r = this._actionResolve;
    if (!r) return;
    this._actionResolve = null;
    r();
  }
}
