// =====================================================================================================
// Level4Stairs - Part 4, "The Waterfall" (the second part of chapter 2, "Someone Inside"): the grand staircase
// hall, already waist-deep, and the staircase pouring into it; the wade to the foot of it with Tom on the hero's
// shoulders; the haul up the banister against the outflow; the surge that takes Tom, and the hero's hand on his
// wrist; the sideboard that tears the middle out of the second flight; the chandelier swung across the gap; and from
// the top landing the first sight of outside.
// (Rewritten on 28 Nov 2026: see script4.js for why.)
//
// CONTRACT (used by states/Level4State.js and the tests):
//   new Level4Stairs(game)
//   async build()                     the set, the hero, Tom, his torch and the parrot, the camera
//   scene, camera
//   start({ checkpoint, carry })      begin the part, or take it up again at 'landing' | 'swing' | 'top'
//   update(dt)
//   phase: 'roam' | 'intro' | 'washed' | 'foot' | 'sweep' | 'mounting' | 'swing' | 'fall' | 'landed' | 'vista' |
//          'leaving' | 'complete' | 'dead'
//   beat: one of script4.js BEATS4
//   time: number                      seconds of gameplay so far
//   onRestart(checkpoint | null), onQuit, onContinue, onReplayChapter     set by the state
//   room, stair, hero, player, cam, tom (Humanoid), companion, torch, parrot     the pieces, for the tests
//   health, things, task
//   poolLevel                         the sea standing in the hall (stair-local y): the clock of the part
//   gripping: boolean                 the hero has hold of a banister (Shift, in a surge)
//   debug: { info(), teleport(x, z, heading), skipTo(beat), winTask(), setWater(level | null), surge(),
//            calm(on), point(x, y, z) }
//   dispose()
// Objective ids in the HUD list: 'wade', 'climb', 'swing', 'exit'.
//
// HOW IT RUNS (docs/story.md, Part 4; data in script4.js). All positions are STAIR-LOCAL (+X = the bow = UP the
// stairs, +Z starboard = the hero's right as they climb). The floor has height here: the hero and Tom stand on
// stairWalkAt(x) (world/stair/profile.js).
//   intro      the hall, under water, and the staircase pouring into it
//   roam       the player walks. In the hall, wading with Tom on the shoulders, what floats is shoved aside and the
//              outflow stops them short of the stairs: F at the banister's post. On the stairs: a warning, then a
//              surge: Shift within reach of a banister, or be washed back down.
//   foot       GripTask: take the rail with the mouse, haul hand over hand up the drowned steps; hold in a surge
//   sweep      GripTask: a surge takes Tom's feet: put the hand on his, hold the button, haul him in
//   swing      SwingTask: click to catch the chandelier at its near peak, hold the button, pump with A and D, let
//              go over the far steps
//   vista      the top landing: the boats, the rocket, the parrot let go
// THE WATER NEVER WAITS: the pool climbs the stairs behind them the whole time, faster the higher they are. It
// starts at 0.45 m (the lobby's water at the end of Part 3): the opening shot finds the two wading in through the
// burst doors, the current running at them across the hall; wakes break round the legs of whoever stands in it.
// (28-29 Nov, WP29.) The boy is never moved by a cut: lifted down off the shoulders (liftDown / dismountShoulders,
// _footOver), up on to the back (climbOnBack, _climbStart), held by the wrist in the save (_poseSave / _poseTom),
// slid off the back after the last jump (slideOff, _slideStart). The chandelier's completion is a film beat
// (CHAND_SHOTS, slowed in the air, _swingLand / _updateFly), with the chandelier's fall in it; then control returns.
// debug.info().tomWhere also reports 'lifted' | 'walking' | 'climbing' | 'hugging' | 'sliding' (in between).
// =====================================================================================================

import * as THREE from 'three';
import { CAMERA, CHAPTERS, PARTS, STAIRCASE } from '../config.js';
import { applyAttitude } from '../core/attitude.js';
import { DEG, clamp, damp, lerp, mulberry32, smoothstep } from '../core/mathx.js';
import { fill, getProfile } from '../core/profile.js';
import { recordPart, retryHealth, saveCheckpoint } from '../core/progress.js';
import { GrandStair } from '../world/stair/GrandStair.js';
import { STAIR, onFlight, stairHeightAt, stairSlopeAt, stairWalkAt, stepAt } from '../world/stair/profile.js';
import { Parrot } from '../world/props/Parrot.js';
import { Humanoid } from '../characters/Humanoid.js';
import { DROP, HUG, LIFT, LIFT_DOWN } from '../characters/clips.js';
import { PlayerController } from '../player/PlayerController.js';
import { ThirdPersonCamera } from '../player/ThirdPersonCamera.js';
import { GripTask, SwingTask, readInput } from '../tasks/index.js';
import { PartBase } from './PartBase.js';
import { Companion } from './Companion.js';
import { Torch } from './Torch.js';
import { BEATS4, BREAK, FOOT, GAME_OVER4, HINTS4, LINES4, OBJECTIVES4, PARROT, POOL, SAVE, SURGE, SWEEP, SWING, TOM, WADE } from './script4.js';

const CH = CHAPTERS[1]; // chapter 2
const PART = PARTS[3]; // part 4
const S = STAIRCASE;
const PLAYING = new Set(['roam', 'washed', 'foot', 'sweep', 'mounting', 'swing', 'fall', 'landed', 'vista']);
const PAUSABLE = new Set([...PLAYING, 'intro']);
const MUSIC = { hall: 0.45, foot: 0.6, flight1: 0.75, sweep: 1, landing: 0.7, break: 0.95, swing: 1, top: 0.5, exit: 0.6 };
const at = (beat) => BEATS4.indexOf(beat);
const UP = Math.PI / 2; // heading up the stairs (+X)
const RAIL_Z = 1.5; // where the hero stands with a hand on a banister (the rails are at +-STAIRCASE.stairHalfZ)
const GRIP_FROM = S.stairHalfZ - S.railReach; // |z| from which a banister is in reach
const TOP_X = STAIR.f2x1; // the top landing begins here
const LAND_X = (STAIR.f1x1 + STAIR.f2x0) / 2; // the middle of the half landing
const GAP = { x0: STAIR.f2x0 + S.gap.from * S.going, x1: STAIR.f2x0 + S.gap.to * S.going };
const LIP_X = GAP.x0 - 0.42; // where the hero stands to jump for the chandelier (clear of the hole's collider)
const EXIT_X = STAIR.topX1 - 0.8;
// Where the hero stands when play begins in the hall: far enough in from the lobby doors (x = -4) for the chase camera
// to stand behind the two of them in the hall, not jammed against the doors (where it hid the hero: a lens within half
// a metre of the body hides the figure, ThirdPersonCamera step 7).
const HALL_START = { x: -2.5, z: 0.1 };
const X0_DOOR = S.hall.minX + 0.35; // just in through the lobby doors (where the opening shot finds them)
// The picture of the save: this far down the flight from the middle of the two of them, this high over the walking
// line there, at this z (out over the port half of the flight: the hero's face three-quarters on, the boy laid out
// along the steps, not end-on); looking at this height over the walking line between them.
const SAVE_VIEW = { back: 1.5, up: 1.85, z: -1.25, lookUp: 0.7 };
const TORCH_LIT = 6;
const TORCH_DARK = 15;

const INTRO_SHOTS = [
  // from out in the hall, low over the water: the two of them wading in through the burst doors, the water coming
  // across the hall at them; the lens turns with them to the white stairs pouring down ahead
  { start: 0, end: 3.6, from: { pos: [-1.0, 1.45, 1.75], look: [-3.7, 1.55, -0.1] }, to: { pos: [-1.35, 1.6, 1.55], look: [-2.4, 1.6, 0.0] } },
  // ...and comes round behind them as they stop, to where the play camera takes over (the two of them whole in it)
  { start: 3.6, end: 6.3, from: { pos: [-1.35, 1.6, 1.55], look: [-2.4, 1.6, 0.0] }, to: { pos: [-4.55, 2.0, 0.42], look: [0.6, 1.25, 0.1] } },
  { start: 6.3, end: 30, from: { pos: [-4.55, 2.0, 0.42], look: [0.6, 1.25, 0.1] }, to: { pos: [-4.6, 2.0, 0.42], look: [0.6, 1.25, 0.1] } },
];
const VISTA_SHOTS = [
  // between the two of them at the banister, out through the starboard arch, on a long lens: the sea, the boats
  { start: 0, end: 5.5, from: { pos: [10.7, STAIR.topY + 1.5, -0.35], look: [10.72, STAIR.topY + 1.2, 6] }, to: { pos: [10.7, STAIR.topY + 1.45, 0.25], look: [10.72, STAIR.topY + 1.15, 6] } },
  // the dome, from below, as the parrot goes
  { start: 5.5, end: 30, from: { pos: [8.6, STAIR.topY + 1.3, 1.4], look: [5.0, 7.6, 0] }, to: { pos: [8.9, STAIR.topY + 1.25, 1.2], look: [4.8, 8.2, 0] } },
];
/**
 * The film beat when the chandelier is done (shot time 0 = the hands opening), three shots cut together round where
 * the two actually come down (x1, y1 = the tread; rx, ry = the ring as the hands open; tAir = the flight, tPart = when
 * the chain parts), one continuous action across the cuts:
 *   1. close, from the port side level with them: off the ring and through the air (slowed), the lens drifting with them
 *   2. cut, low on the far steps in front of them: the feet meet the step, the knees take it, on to the hands toward
 *      the lens, the boy sliding off; a slow push in
 *   3. cut as the chain parts, low behind the two of them at the far lip, looking back past them across the hole: the
 *      chandelier flares, tears loose, strikes the edge and goes down; the lens tips down after it to the pool
 * Built once per jump into _chandShots (nothing per frame).
 */
function chandShots(out, rx, ry, x1, y1, tAir, tPart) {
  const a1 = tAir + 0.12;
  const s = (i, start, end, p0, l0, p1, l1) => {
    const o = out[i];
    o.start = start;
    o.end = end;
    o.from.pos = p0;
    o.from.look = l0;
    o.to.pos = p1;
    o.to.look = l1;
  };
  s(0, 0, a1, [rx + 0.1, ry - 0.55, -2.05], [rx + 0.35, ry - 0.8, 0], [x1 - 0.3, y1 + 1.35, -1.95], [x1 + 0.1, y1 + 0.85, 0]);
  s(1, a1, tPart, [x1 + 1.75, y1 + 0.5, -0.55], [x1 + 0.05, y1 + 0.5, -0.1], [x1 + 1.45, y1 + 0.45, -0.45], [x1 + 0.05, y1 + 0.45, -0.15]);
  s(2, tPart, tPart + 1.1, [x1 + 1.35, y1 + 1.0, 0.95], [7.45, 5.4, -0.15], [x1 + 1.3, y1 + 0.95, 0.9], [7.4, 3.9, -0.1]);
  s(3, tPart + 1.1, 30, [x1 + 1.3, y1 + 0.95, 0.9], [7.4, 3.9, -0.1], [x1 + 1.25, y1 + 0.9, 0.85], [7.35, 3.2, -0.1]);
  return out;
}
const _shot = () => ({ start: 0, end: 0, from: { pos: [0, 0, 0], look: [0, 0, 0] }, to: { pos: [0, 0, 0], look: [0, 0, 0] } });
const CHAND_SHOTS = [_shot(), _shot(), _shot(), _shot()];
const FLY_SLOW = 0.5; // the picture's speed while they are in the air
const LIFT_SPEED = 0.72; // the lift down off the shoulders, slower than the climb up: a weight let down with care
const PART_AFTER = 0.85; // seconds from the boy letting go to the chain parting (the hero still down on his hands)
const DOOR_SHOTS = [
  { start: 0, end: 30, from: { pos: [STAIR.topX1 - 2.4, STAIR.topY + 1.55, -0.6], look: [STAIR.topX1 + 3, STAIR.topY + 0.6, 0.1] }, to: { pos: [STAIR.topX1 - 1.5, STAIR.topY + 1.5, -0.4], look: [STAIR.topX1 + 4, STAIR.topY + 0.3, 0.1] } },
];

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _px = { x: 0, y: 0, onScreen: false };
const _q4 = new THREE.Quaternion();
const _UPV = new THREE.Vector3(0, 1, 0);

export class Level4Stairs extends PartBase {
  constructor(game) {
    super(game);
    this.PLAYING = PLAYING;
    this.PAUSABLE = PAUSABLE;
    this.scene.background = new THREE.Color(0x0c0806);
    this.scene.fog = new THREE.FogExp2(0x1e140c, 0.028);
    this.beat = 'hall';
    this.poolLevel = POOL.start;
    this.gripping = false;
    this.footTask = new GripTask(FOOT.grip);
    this.sweepTask = new GripTask(SWEEP.grip);
    this.swingTask = new SwingTask(SWING);
    this.onReplayChapter = null;

    this._lost = 'hurt';
    this._heldPool = null;
    this._rng = mulberry32(4104);
    this._surgeIn = SURGE.first; // seconds to the next warning
    this._warn = 0; // seconds of warning left before the surge comes over the top
    this._warnOf = SURGE.warn; // what that warning began at
    this._surges = 0; // surges of the level's own that have come
    this._fronts = new Map(); // surge id -> { hero: handled }
    this._gripSide = 1;
    this._gripHint = 0;
    this._tomWhere = 'shoulders'; // 'shoulders' | 'follow' | 'rail' | 'slide' | 'hand' | 'side' | 'back'
    this._calm = false;
    this._footDone = false;
    this._sweepDone = false;
    this._sweepStill = false; // (after a miss) Tom is against the banister at the water's edge
    this._break = null; // { stage: 'warn' | 'run' | 'done', item, x, z, spin }
    this._broken = false;
    this._fell = false; // the chandelier has gone
    this._exitTo = 0;
    this._rig = { on: false, x: 0, y: 0, z: 0, heading: UP };
    this._side = { on: false, mode: 'swing', fresh: true, pos: new THREE.Vector3(), look: new THREE.Vector3(), toPos: new THREE.Vector3(), toLook: new THREE.Vector3() };
    this._reach = new THREE.Vector3(); // where the reaching hand is (stair-local)
    this._handW = new THREE.Vector3(); // ...and in the world, for the figure
    this._catchAt = new THREE.Vector3();
    this._tuck = 0;
    this._talk = 0;
    this._touch = 0;
    const V3 = () => new THREE.Vector3();
    // the save (see _poseSave / _poseTom): world targets for the figures, the boy's wrist and how far up his arm the
    // hero's hand has gone, the hug at the end
    this._save = {
      on: false, k: 0, wx: 0, reg: 0, regFrom: 0, regTo: 0, regT: 1, pull: 0, hug: 0, tilt: 0, splash: 0,
      wrist: V3(), catchAt: V3(), anchor: V3(), down: V3(), handW: V3(), railW: V3(), footL: V3(), footR: V3(), tomHand: V3(),
      hugFrom: V3(), hugTilt: 0, hugHeading: 0,
    };
    // the last jump (see _updateFly) and the boy sliding off the back (see _updateSlide)
    this._swingW = 0; // rad/s of the swing, for the speed the body has when the hands open
    this._fly = { on: false, t: 0, T: 0.3, touched: false, x0: 0, y0: 0, z0: 0, vx: 0, vy: 0, x1: 0, y1: 0, z1: 0, fix: 0 };
    this._slide = { on: false, t: 0, x0: 0, z0: 0, x1: 0, z1: 0, vy: 0, yaw0: 0, pitch0: 0, roll0: 0, cage: 0 };
    this._euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this._lift = { on: false, t: 0 }; // lifting the boy down off the shoulders (_footOver)
    this._climb = { on: false, t: 0, from: new THREE.Vector3(), fromQ: new THREE.Quaternion(), q: new THREE.Quaternion(), to: new THREE.Vector3() }; // up on the back (_swingStart)

    this.debug = {
      teleport: (x, z, heading) => {
        this.player.teleport(x, z, heading);
        this.cam.snap();
      },
      skipTo: (beat) => this._skipTo(beat),
      winTask: () => {
        if (!this.task) return false;
        this.task.win();
        return true;
      },
      setWater: (level) => {
        this._heldPool = level === null || level === undefined ? null : Number(level);
        if (this._heldPool !== null) this.poolLevel = this._heldPool;
      },
      surge: () => this._launchSurge(SURGE.strength, false),
      calm: (on = true) => (this._calm = !!on), // no surges of the level's own (tests set up their own)
      point: (x, y, z) => {
        this._project(x, y, z, _px);
        this.game.input.simulatePointer(_px.x, _px.y);
        return { x: _px.x, y: _px.y, onScreen: _px.onScreen };
      },
      /**
       * Where something is on the screen now ({ x, y } in CSS px), for a real mouse to be moved to (browser tests):
       * 'rail' (the banister a reach ahead, at the foot of the stairs) | 'tom' (his hand, while he is swept) |
       * 'ring' (the chandelier's ring).
       */
      screen: (what) => {
        if (what === 'rail') {
          const hx = lerp(FOOT.from, FOOT.to, this.footTask.progress) + 0.55;
          _a.set(hx, this.stair.railY(hx), S.stairHalfZ - 0.06);
        } else if (what === 'tom') _a.copy(this._reach);
        else this._local(this.stair.chandeliers.swinger.grip, _a);
        this._project(_a.x, _a.y, _a.z, _px);
        return { x: _px.x, y: _px.y, onScreen: _px.onScreen, reach: this._cursorState };
      },
      info: () => ({
        phase: this.phase,
        beat: this.beat,
        time: this.time,
        x: this.player.position.x,
        y: this.player.position.y,
        z: this.player.position.z,
        heading: this.player.heading,
        task: this.task ? this.task.progress : 0,
        health: this.health.value,
        pool: this.poolLevel,
        depth: this.player.waterDepth,
        gripping: this.gripping,
        warn: this._warn,
        surges: this.stair.water.surges.length,
        tomWhere: this._tomWhere,
        tom: { x: this.companion.position.x, z: this.companion.position.z, mode: this.companion.mode },
        footDone: this._footDone,
        sweepDone: this._sweepDone,
        broken: this._broken,
        fell: this._fell,
        rigged: this._rig.on,
        swing: { stage: this.swingTask.stage, angle: this.swingTask.angle, arc: this.swingTask.arc, canLand: this.swingTask.canLand },
      }),
    };
  }

  get setGroup() {
    return this.stair.group;
  }

  get gameOver() {
    return { title: 'Lost with the Meridian', reason: GAME_OVER4[this._lost] || GAME_OVER4.hurt };
  }

  async build() {
    const game = this.game;
    this.room = new THREE.Group();
    this.room.name = 'RoomRoot';
    this.scene.add(this.room);
    this.stair = new GrandStair(game);
    this.room.add(this.stair.group);
    const air = this.stair.atmosphere;
    if (air) {
      this.scene.fog = new THREE.FogExp2(air.fog.color, air.fog.density);
      this.scene.background = new THREE.Color(air.background);
    }
    applyAttitude(this.room, S.listDeg * DEG, S.trimDeg * DEG);

    const walk = (x) => stairWalkAt(x);
    this.hero = new Humanoid({ preset: 'hero', female: getProfile().gender === 'f' });
    this.hero.setLifebelt(true);
    this.hero.setWet(1);
    this.hero.setWetLevel(1.3);
    this.room.add(this.hero.group);
    this.player = new PlayerController(game, { humanoid: this.hero, collision: this.stair.collision });
    this.player.ground = walk;
    this.cam = new ThirdPersonCamera(game, { camera: this.camera, collision: this.stair.collision, room: this.room, fadeTarget: this.hero.group, maxY: S.ceiling - 0.3 });
    this.cam.floorAt = (x) => stairSlopeAt(x) + S.rise; // (the ramp runs along the foot of the risers: stay above the nosings)
    this.cam.follow(this.player);

    this.tom = new Humanoid({ preset: 'boy' });
    this.room.add(this.tom.group);
    this.companion = new Companion(game, { humanoid: this.tom, collision: this.stair.collision });
    this.companion.ground = walk;
    this.companion.target = this.player;
    // (the hall has its own light and its own shadow map: the torch adds light here, not a second shadow pass)
    this.torch = new Torch({ shadows: false, intensity: TORCH_LIT });
    this.torch.spillIntensity = 0.9;
    this.torch.setOn(1, true);
    this.room.add(this.torch.group);
    this.parrot = new Parrot();
    this.room.add(this.parrot.group);
    // the cage's strap, slung over the boy's shoulder while he rides on the hero's back (a unit length along +Y)
    {
      const g = new THREE.CylinderGeometry(0.009, 0.009, 1, 5, 1).translate(0, 0.5, 0);
      const m = new THREE.MeshLambertMaterial({ color: 0x3a2414 });
      this._strap = new THREE.Mesh(g, m);
      this._strap.name = 'Level4:cageStrap';
      this._strap.visible = false;
      this.room.add(this._strap);
    }
    if (this.parrot.flight) this.room.add(this.parrot.flight);

    this._offStep = this.player.on('step', (e) => this._onStep(e));
    this._offBlur = game.events.on('blur', () => {
      if (!this._disposed && !game.paused && !game.ui.modal && PLAYING.has(this.phase)) this._pause();
    });
    const add = (id, x, z, prompt, fn, radius = 1.2) => this.things.add({ id, position: { x, z }, radius, front: false, prompt, enabled: false, onInteract: fn });
    add('post', FOOT.post.x - 0.35, FOOT.post.z - 0.25, 'Take hold of the banister', () => this._footStart(), 1.35);
    add('swing', LIP_X, 0, 'Jump for the chandelier', () => this._swingStart(), 1.3);
    add('exit', EXIT_X, S.exit.z, 'Open the doors', () => this._leaveSequence());
    this.things.enabled = false;
    game.setBloom({ strength: 0.5, radius: 0.6, threshold: 0.8 });
  }

  start({ checkpoint = null, carry = false } = {}) {
    const { audio, ui } = this.game;
    this._carry = carry;
    audio.setAmbience('cabinFlood', { fade: 1.5 });
    audio.playMusic('flood', { fade: 3 });
    ui.setLetterbox(false, 0);
    const beat = checkpoint && BEATS4.includes(checkpoint) ? checkpoint : 'hall';
    this._world(beat);
    if (checkpoint) this.health.restore(retryHealth());
    this.cam.yaw = UP;
    this.cam.snap();
    this._beginPlay();
    if (!checkpoint) this._introSequence();
  }

  /** A clip by name if this build of the figures has it, else the fallback. */
  _clip(figure, name, fallback) {
    return figure.clips.includes(name) ? name : fallback;
  }

  /** Put the world in the state it has at the start of a beat. */
  _world(beat) {
    const stair = this.stair;
    const i = at(beat);
    this.beat = beat;
    this.phase = 'roam';
    this.task = null;
    this._hand(false);
    this._endShots(0);
    this._sideOff(0);
    this._forget();
    this._hush();
    this._fronts.clear();
    this._surgeIn = SURGE.first;
    this._warn = 0;
    this._surges = i > at('flight1') ? 1 : 0;
    this._break = null;
    this._release(false);
    this._rig.on = false;
    this._heldPool = null;
    this._cageLoose = false;
    this.torch.setOn(1, true);
    this.game.ui.hideMash();
    this.poolLevel = { hall: POOL.start, foot: 0.62, flight1: 0.78, sweep: 0.9, landing: 1.25, break: 1.32, swing: 1.6, top: 1.95, exit: 2.05 }[beat];
    this._footDone = i >= at('flight1');
    this._sweepDone = i >= at('landing');
    this._sweepStill = false;
    this._broken = i >= at('swing');
    this._fell = i >= at('top');
    stair.water.setFlow(1);
    stair.flight2.setBroken(this._broken);
    stair.chandeliers.setPower(1);
    stair.chandeliers.setFlicker(0.2);
    const swinger = stair.chandeliers.swinger;
    swinger.drive(false);
    if (this._fell && !swinger.fallen) {
      // a retry beyond the gap: it has already gone (run its fall through at once, before the first frame is seen)
      swinger.fall();
      this.stair.group.updateMatrixWorld(true);
      for (let k = 0; k < 120 && !swinger.fallen; k++) stair.chandeliers.update(0.05, k * 0.05, stair.group.matrixWorld);
    }
    stair.passage?.setSparks(0.6);
    this.things.setEnabled('post', beat === 'hall' || beat === 'foot');
    this.things.setEnabled('swing', beat === 'swing');
    this.things.setEnabled('exit', beat === 'exit');
    this._exitTo = 0;
    stair.exit.setOpen(0);

    const hero = this.hero;
    const tom = this.tom;
    const c = this.companion;
    hero.setHandTarget?.('L', null);
    hero.setHandTarget?.('R', null);
    hero.setArmPose?.(null);
    hero.setLookTarget(null);
    tom.setHandTarget?.('R', null);
    tom.setHandTarget?.('L', null, { blend: 0 });
    hero.setFootTarget?.('L', null, { blend: 0 });
    hero.setFootTarget?.('R', null, { blend: 0 });
    hero.setSpeed?.(1);
    tom.group.rotation.set(0, tom.group.rotation.y, 0);
    this._save.on = false;
    this._save.hug = 0;
    this._fly.on = false;
    this._slide.on = false;
    this._slowTo = 1;
    this._slow = 1;
    this._lift.on = false;
    this._climb.on = false;
    tom.setArmPose?.('carryCage');
    const where = {
      hall: [HALL_START.x, HALL_START.z],
      foot: [FOOT.post.x - 0.5, FOOT.post.z - 0.3],
      flight1: [FOOT.to, FOOT.z - 0.2],
      sweep: [SWEEP.at - 0.4, 1.2],
      landing: [STAIR.f1x1 + 0.5, 0.6],
      break: [STAIR.f1x1 + 0.5, 0.6],
      swing: [STAIR.f2x0 - 0.5, 0.2],
      top: [TOP_X + 0.5, 0],
      exit: [EXIT_X - 0.9, 0],
    }[beat];
    this.player.clearAction({ fade: 0 });
    this.player.teleport(where[0], where[1], UP);
    tom.group.removeFromParent();
    this.room.add(tom.group);
    if (i <= at('foot')) this._mountShoulders();
    else {
      this._tomWhere = 'follow';
      c.teleport(where[0] - 0.9, where[1] > 0.5 ? where[1] - 0.25 : 0.6, UP);
      c.follow(this.player);
    }
    this._applyWorld(0);
    this._updateProps(0);
  }

  _beginPlay() {
    const { ui } = this.game;
    const p = this.player;
    p.inputEnabled = true;
    p.jumpEnabled = true;
    p.resetStats();
    this.cam.enabled = true;
    this.things.enabled = true;
    ui.showHUD(true);
    ui.showControls(true);
    ui.setHealth(this.health.fraction);
    this._refreshObjectives();
  }

  // ------------------------------------------------------------------------------------------- frame

  update(dt) {
    // the slow motion of the chandelier's film beat (everything of the level runs on the scaled dt)
    if (dt > 0 && !this.game.paused) this._slow = damp(this._slow ?? 1, this._slowTo ?? 1, 10, dt);
    dt *= this._slow ?? 1;
    if (!this._beginFrame(dt)) return;
    this._applyWorld(dt);
    const ph = this.phase;
    if (ph === 'roam' || ph === 'washed') this._updateSurgeClock(dt);
    this._updateFronts(dt);
    if (ph === 'roam') this._updateRoam(dt);
    else if (ph === 'foot') this._updateFoot(dt);
    else if (ph === 'sweep') this._updateSweep(dt);
    else if (ph === 'swing') this._updateSwing(dt);
    this._updateBreak(dt);
    this._updateHealth(dt);
    if (PLAYING.has(this.phase)) {
      const threat = this._warn > 0 || this._frontAbove(this.player.position.x) ? 0.3 : 0;
      this._danger(dt, Math.max(threat, smoothstep(0.9, POOL.hero, this.player.waterDepth) * 0.85));
    }
    this._updateKeys();

    if (this._fly.on) this._updateFly(dt);
    if (this._rig.on) this._placeRig();
    else this.player.update(dt, this.cam.getYaw());
    // (nobody wades past the outflow: held after the move as well, the hall's water being shallow enough to walk in)
    if (!this._rig.on && !this._footDone && this.phase === 'roam' && this.player.position.x > WADE.stop) this.player.position.x = WADE.stop;
    if (this._save.on) this._poseSave(dt);
    if (PLAYING.has(this.phase) || this.phase === 'intro') this._wakes(dt);
    this._updateHero();
    this.hero.update(dt);
    this._updateTom(dt);
    this._updateProps(dt);
    this.stair.update(dt, this._clock);
    this.torch.update(dt, this._clock);
    if (this.cam.enabled && !this._shots && !this._side.on) {
      // the lens stays out of the pool
      const p = this.player.position;
      this.cam.waterLevel = this.stair.group.localToWorld(_v.set(p.x, this.poolLevel, p.z)).y;
    }
    if (this._side.on && !this._shots) this._placeSide(dt);
    else {
      // (a long lens for the look out through the arch; the game's own otherwise)
      const fov = this._shots === VISTA_SHOTS && this._shotT < 5.5 ? 36 : CAMERA.fov;
      if (this.camera.fov !== fov) {
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
      }
      this._updateCamera(dt, this.room, this.cam);
    }
    if (this._handOn) this._updateCursor();
  }

  /** The pool, what floats on it, the depth at the hero and at Tom, the music. */
  _applyWorld(dt) {
    const stair = this.stair;
    const playing = PLAYING.has(this.phase);
    if (playing && dt > 0 && this._heldPool === null) this.poolLevel = Math.min(STAIR.topY + 1.2, this.poolLevel + (POOL.rates[this.beat] ?? 0.008) * dt);
    stair.pool.setLevel(this.poolLevel);
    stair.floaters?.setLevel(this.poolLevel);
    const p = this.player;
    const c = this.companion;
    const heroDepth = this._rig.on ? 0 : Math.max(0, this.poolLevel - stairWalkAt(p.position.x));
    const onFeet = this._tomWhere === 'follow' || this._tomWhere === 'rail' || this._tomWhere === 'slide';
    const tomDepth = onFeet ? Math.max(0, this.poolLevel - stairWalkAt(c.position.x)) : 0;
    // running water over the treads counts for a little: it drags at the feet
    p.waterDepth = Math.max(heroDepth, Math.min(0.3, stair.water.depthAt(p.position.x)));
    c.waterDepth = onFeet ? Math.max(tomDepth, Math.min(0.2, stair.water.depthAt(c.position.x))) : 0;
    let drag = this.phase === 'roam' && onFlight(p.position.x) ? 0.8 : 1; // climbing against the stream
    if (this.phase === 'roam' && this.beat === 'hall' && stair.floaters && dt > 0) {
      // wading: what floats is shoved aside, and slows the wader while it is against him
      const v = p.velocity;
      const touched = stair.floaters.push(p.position.x, p.position.z, WADE.radius, v.x, v.z);
      this._touch = touched > 0 ? Math.min(1, this._touch + dt * 6) : Math.max(0, this._touch - dt * 3);
      drag *= lerp(1, WADE.drag, this._touch);
      if (touched > 0 && this._once('floater')) this._after(0.5, () => this.phase === 'roam' && this._say(LINES4.left, 2.6, false, TOM));
      // the outflow from the stairs
      drag *= lerp(1, WADE.current, smoothstep(WADE.currentFrom, WADE.stop, p.position.x));
    }
    p.drag = drag;
    this.game.audio.setFlood(clamp(0.35 + heroDepth * 0.5));
    this.game.audio.setMusicIntensity(MUSIC[this.beat] ?? 0.5);
    if (!playing) return;
    if (heroDepth > POOL.hero || tomDepth > POOL.tom) {
      this._lost = heroDepth > POOL.hero ? 'pool' : 'tom';
      this.game.audio.play('bubbles', { intensity: 1 });
      this._die();
    } else if ((heroDepth > 1.15 || tomDepth > 0.6) && this._clock - (this._said.poolAt ?? -99) > 12) {
      this._said.poolAt = this._clock;
      this.game.ui.toast(fill(this.beat === 'hall' ? 'The hall is filling: get to the stairs!' : 'The water is climbing the stairs behind you!'), { duration: 3, tone: 'warn' });
    }
  }

  _setBeat(beat) {
    if (this.beat === beat) return;
    this.beat = beat;
    this._refreshObjectives();
  }

  _refreshObjectives() {
    const i = at(this.beat);
    const o = (id, text, from, to, hint) => ({ id, text: fill(text), done: i > to, active: i >= from && i <= to, hint: i >= from && i <= to ? hint : undefined });
    this.game.ui.setObjectives(
      [
        o('wade', i >= at('foot') ? OBJECTIVES4.foot : OBJECTIVES4.wade, 0, at('foot'), i === 0 ? HINTS4.post : HINTS4.haul),
        o('climb', OBJECTIVES4.climb, at('flight1'), at('sweep'), this.beat === 'sweep' ? HINTS4.catch : HINTS4.rail),
        o('swing', this.beat === 'swing' ? OBJECTIVES4.swing : OBJECTIVES4.rail, at('landing'), at('swing'), this.beat === 'swing' ? HINTS4.swingCatch : HINTS4.rail),
        { id: 'exit', text: fill(i >= at('exit') ? OBJECTIVES4.exit : OBJECTIVES4.top), done: this.phase === 'complete', active: i >= at('top') },
      ].filter((x) => x.done || x.active),
      { title: PART.title },
    );
  }

  _cinema(on) {
    const { ui } = this.game;
    ui.setLetterbox(on, 0.6);
    ui.showHUD(!on);
    ui.showControls(!on);
    if (!on) ui.setHealth(this.health.fraction);
  }

  /** Begin a scripted beat: the player's hands off, nothing to use, nothing pointed at. */
  _take(phase) {
    const { ui } = this.game;
    const p = this.player;
    this.phase = phase;
    this._release(false);
    p.inputEnabled = false;
    p.jumpEnabled = false;
    this.things.enabled = false;
    ui.setMarker(null);
    ui.showPrompt(null);
    if (this._mashUp) {
      this._mashUp = false;
      ui.hideMash();
    }
  }

  _free() {
    const p = this.player;
    this.phase = 'roam';
    p.clearAction({ fade: 0.2 });
    p.inputEnabled = true;
    p.jumpEnabled = true;
    this.things.enabled = true;
    this._refreshObjectives();
  }

  _parrotSays(text, seconds = 1.6) {
    this._say(text, seconds, false, PARROT);
    this._talk = seconds;
    this.game.audio.play('uiMove', { volume: 0.5, pitch: 1.9 });
  }

  // ------------------------------------------------------------------------------------------- the hall

  async _introSequence() {
    const { ui } = this.game;
    const p = this.player;
    this.phase = 'intro';
    p.inputEnabled = false;
    this.things.enabled = false;
    // they come in through the burst doors from the lobby, wading, the boy on the hero's shoulders
    p.teleport(X0_DOOR, HALL_START.z, UP);
    p.walkTo(HALL_START.x, HALL_START.z, { heading: UP, speed: 0.5 });
    this._setShots(INTRO_SHOTS);
    this._cinema(true);
    ui.showCard({ kicker: CH.kicker, title: PART.title, duration: 3.6, position: 'lower' });
    // a surge comes down the whole staircase into the hall
    const id = this.stair.water.surge(1.2);
    this._fronts.set(id, { hero: true });
    this.game.audio.play('waterSurge', { intensity: 0.9 });
    await this._wait(1.6);
    if (!this._still('intro')) return;
    this._say(LINES4.coming, 2.4, true, TOM);
    await this._wait(2.7);
    if (!this._still('intro')) return;
    this._say(LINES4.up, 2.2, true);
    await this._wait(1.9);
    if (!this._still('intro')) return;
    this._cinema(false);
    this._endShots(1.1);
    this.phase = 'roam';
    p.inputEnabled = true;
    this.things.enabled = true;
    ui.toast(fill(HINTS4.wade), { duration: 4 });
  }

  _updateRoam(dt) {
    const { ui, input } = this.game;
    const p = this.player;
    const x = p.position.x;
    const item = this.things.update(p, input, ui);
    if (this.phase !== 'roam') return; // F started something

    // where the story is follows where the hero is
    if (!this._footDone) {
      // nobody wades past the outflow: the banister is the way up
      if (x > WADE.stop) p.position.x = WADE.stop;
      if (x > WADE.currentFrom && this._once('outflow')) {
        this._setBeat('foot');
        this._say(LINES4.post, 2.4);
        ui.toast(fill(HINTS4.post), { duration: 4 });
      }
    } else {
      if (!this._sweepDone) {
        if (x > SWEEP.at && this._surges >= 1 && this._tomNear() && this._warn <= 0 && !this._frontAbove(x - 3)) {
          this._sweepSequence();
          return;
        }
        // (the hero does not reach the landing with the boy left on the stairs)
        if (x > STAIR.f1x1 - 0.45) p.position.x = STAIR.f1x1 - 0.45;
      } else if (at(this.beat) < at('landing') && x > STAIR.f1x1 + 0.3) {
        this._setBeat('landing');
        if (this._once('landing')) {
          saveCheckpoint('landing', this.health.value);
          this.game.audio.play('objective');
          ui.flashObjective('climb');
        }
      }
      if (this.beat === 'landing' && x > BREAK.at) this._breakStart();
      // (nobody goes up the second flight while the thing is still coming down it)
      if (this.beat === 'break' && x > STAIR.f2x0 + 0.3) p.position.x = STAIR.f2x0 + 0.3;
      if (this.beat === 'top' && x > TOP_X + 0.9 && this._once('vista')) {
        this._vistaSequence();
        return;
      }
    }
    this._updateGrip(dt);

    // the marker: where to go
    if (item) ui.setMarker(null);
    else if (!this._footDone) this._mark(0.1, this.stair.railY(0.1) + 0.2, S.stairHalfZ - 0.06, 'Banister');
    else if (this.beat === 'flight1' || this.beat === 'sweep') this._mark(LAND_X, STAIR.landY + 1.2, 0, 'Half landing');
    else if (this.beat === 'swing') {
      this._local(this.stair.chandeliers.swinger.grip, _a);
      this._mark(_a.x, _a.y, _a.z, 'Chandelier');
    } else if (this.beat === 'top') this._mark(TOP_X + 1.4, STAIR.topY + 1.2, 0, 'Top landing');
    else if (this.beat === 'exit') this._mark(STAIR.topX1 - 0.1, STAIR.topY + 1.3, S.exit.z, 'A deck');
    else ui.setMarker(null);
  }

  _tomNear() {
    const c = this.companion.position;
    const p = this.player.position;
    return this._tomWhere === 'follow' && Math.hypot(c.x - p.x, c.z - p.z) < 3.2;
  }

  /** WORLD position of an Object3D of the set, as a stair-local point. */
  _local(object, out) {
    object.getWorldPosition(out);
    return this.stair.group.worldToLocal(out);
  }

  // ------------------------------------------------------------------------------- the foot of the stairs

  async _footStart() {
    const { ui } = this.game;
    const p = this.player;
    this._take('foot');
    this._setBeat('foot');
    await p.walkTo(FOOT.post.x, FOOT.z, { heading: UP, speed: 1.2 });
    if (!this._still('foot')) return;
    p.playAction('braceWave', { loop: true, fade: 0.2 });
    this.footTask.reset();
    this.task = this.footTask;
    this._reach.set(FOOT.from + 0.5, this.stair.railY(FOOT.from + 0.5), S.stairHalfZ - 0.06);
    this.cam.yaw = UP - 0.5;
    this.cam.pitch = 0.3;
    this._hand(true);
    ui.toast(fill(HINTS4.haul), { duration: 5 });
  }

  _updateFoot(dt) {
    const { ui, input, audio, shake } = this.game;
    const t = this.footTask;
    const p = this.player;
    const hero = this.hero;
    if (this.task !== t) return;
    // the rail a reach ahead of the hero
    const hx = lerp(FOOT.from, FOOT.to, t.progress);
    const rx = hx + 0.55;
    _a.set(rx, this.stair.railY(rx), S.stairHalfZ - 0.06);
    const snap = readInput(input, this._snap);
    snap.aim = t.phase === 'reach' ? this._pointerAt(_a.x, _a.y, _a.z, FOOT.radius) : 0;
    snap.pull = Math.max(0, input.pointer.dy);
    t.step(dt, snap);
    p.position.x = damp(p.position.x, hx, 8, dt);
    p.position.z = damp(p.position.z, FOOT.z, 6, dt);
    this._reach.lerp(_a, 1 - Math.exp(-9 * dt));
    this.stair.group.localToWorld(this._handW.copy(this._reach));
    hero.setHandTarget?.('R', t.phase === 'held' ? this._handW : null, { blend: 0.15, grip: 1 });

    if (t.cue === 'grip') audio.play('uiConfirm', { volume: 0.6 });
    if (t.cue === 'warn') {
      // a surge comes down while they hang on the rail: it cannot take them, but nothing is gained while it lasts
      this._say(LINES4.hold, 1.2, true);
      const id = this.stair.water.surge(1);
      this._fronts.set(id, { hero: true });
      audio.play('waterSurge', { intensity: 0.8 });
      ui.toast(fill(HINTS4.surge), { duration: 2.6, tone: 'warn' });
    } else if (t.cue === 'start') {
      shake.add(0.3);
      audio.play('splash', { intensity: 0.9 });
      this.stair.water.splash(p.position.x, p.position.z, 1.3);
      hero.setWetLevel(1.5);
      if (this._once('wet')) this._after(1.6, () => this._say(LINES4.wet, 2.4, false, TOM));
    }
    if (t.hit && t.phase === 'held') {
      ui.pulseMash(1);
      audio.play('stepWade', { volume: 0.7 });
    }
    if (t.slip === 'released') {
      this._slips++;
      audio.play('uiBack', { volume: 0.7 });
    }
    if (t.complete) {
      this.task = null;
      this._hand(false);
      ui.hideMash();
      hero.setHandTarget?.('R', null, { blend: 0.25 });
      this._footOver();
      return;
    }
    ui.showMash({
      label: 'Haul up the banister',
      progress: t.progress,
      stage: 0,
      stages: 1,
      keys: t.keys(),
      hint: t.cueState !== 'idle' ? HINTS4.surge : t.phase === 'reach' ? 'Take the rail: hold the mouse button on it' : HINTS4.pull,
    });
    this._cursorState = t.phase === 'held' ? 'grip' : snap.aim <= 1 ? 'on' : 'open';
  }

  /** Out of the deep water, on the stairs: Tom gets down. */
  async _footOver() {
    const { ui, audio } = this.game;
    const p = this.player;
    const c = this.companion;
    this.phase = 'foot';
    this._footDone = true;
    this._setBeat('flight1');
    ui.flashObjective('wade');
    audio.play('objective');
    this._say(LINES4.down, 2.6, true);
    // he turns across the flight (in front of him the tread is level) and lifts the boy down off his shoulders: his
    // hands up under the boy's arms, over his head, down in front of him on to his feet (liftDown / dismountShoulders)
    p.clearAction({ fade: 0.2 });
    await p.face(Math.PI, { duration: 0.45 });
    if (!this._still('foot')) return;
    this.hero.setArmPose?.(null, { blend: 0 });
    p.playAction('liftDown', { fade: 0 });
    this.hero.setSpeed?.(LIFT_SPEED);
    c.hold(null);
    this.tom.playOnce('dismountShoulders', { fade: 0 });
    this.tom.setSpeed?.(LIFT_SPEED);
    this._lift.on = true;
    this._lift.t = 0;
    await this._wait(1.6 / LIFT_SPEED + 0.1);
    if (!this._still('foot')) return;
    this._lift.on = false;
    this._tomWhere = 'follow';
    this.tom.setArmPose?.('carryCage');
    c.stay();
    p.clearAction({ fade: 0.3 });
    await this._wait(0.35);
    if (!this._still('foot')) return;
    c.follow(p);
    this._surgeIn = SURGE.first;
    this.things.setEnabled('post', false);
    this.cam.yaw = UP;
    this._free();
    ui.toast(fill(HINTS4.rail), { duration: 4.5 });
  }

  /** The boy up on the hero's shoulders (as the lift lobby left them). */
  _mountShoulders() {
    const hero = this.hero;
    const tom = this.tom;
    const c = this.companion;
    const mount = hero.mount ? hero.mount('shoulders') : null;
    this._tomWhere = 'shoulders';
    if (mount) {
      tom.group.removeFromParent();
      mount.add(tom.group);
    }
    c.hold(this._clip(tom, 'rideShoulders', 'idle'));
    c.position.set(0, 0, 0);
    c.heading = 0;
    hero.setArmPose?.('carryShoulders');
    tom.setArmPose?.('carryCage');
  }

  /** The boy springs up on to the crouching hero's back (climbOnBack, then piggyback): his group from his feet to mount('back'). */
  _climbStart() {
    const tom = this.tom;
    const c = this.companion;
    const k = this._climb;
    // where his ankles are standing; the clip's origin is at his chest, so the group moves to keep them there
    tom.group.updateMatrixWorld(true);
    tom.getBonePosition('footL', _a);
    tom.getBonePosition('footR', _b);
    _a.add(_b).multiplyScalar(0.5);
    c.hold(null);
    tom.setArmPose?.(null);
    tom.setAct?.(1);
    tom.playOnce('climbOnBack', { fade: 0 });
    tom.update(0);
    tom.group.updateMatrixWorld(true);
    tom.getBonePosition('footL', _b);
    tom.getBonePosition('footR', _v);
    _b.add(_v).multiplyScalar(0.5);
    this.room.worldToLocal(_a);
    this.room.worldToLocal(_b);
    c.position.add(_a.sub(_b));
    k.from.copy(c.position);
    k.fromQ.setFromAxisAngle(_UPV, c.heading);
    k.on = true;
    k.t = 0;
    this._tomWhere = 'climbing';
  }

  /** Each frame of the climb: up on to the back (the mount moves with the crouching hero), then on it. */
  _climbStep(dt) {
    const k = this._climb;
    const c = this.companion;
    k.t += dt;
    const m = this.hero.mount('back');
    m.updateWorldMatrix(true, false);
    m.getWorldPosition(k.to);
    this.room.worldToLocal(k.to);
    m.getWorldQuaternion(k.q);
    this.room.getWorldQuaternion(_q4).invert();
    k.q.premultiply(_q4);
    const w = smoothstep(0.5, 1.32, k.t);
    c.position.lerpVectors(k.from, k.to, w);
    c.position.y += 0.18 * Math.sin(Math.PI * w);
    k.q.slerp(k.fromQ, 1 - w);
    if (k.t >= 1.5) {
      k.on = false;
      this._mountBack();
    }
  }

  /** On the hero's back, arms round the neck (for the swing). */
  _mountBack() {
    const hero = this.hero;
    const tom = this.tom;
    const c = this.companion;
    const mount = hero.mount ? hero.mount('back') : null;
    this._tomWhere = 'back';
    if (mount) {
      tom.group.removeFromParent();
      mount.add(tom.group);
    }
    c.hold(this._clip(tom, 'piggyback', 'idle'));
    c.position.set(0, 0, 0);
    c.heading = 0;
    hero.setArmPose?.('piggyback');
    tom.setArmPose?.(null);
  }

  /** Off the hero, on to his own feet at x, z. */
  _dismount(x, z) {
    const tom = this.tom;
    const c = this.companion;
    tom.group.removeFromParent();
    this.room.add(tom.group);
    this.hero.setArmPose?.(null);
    tom.setArmPose?.('carryCage');
    this._tomWhere = 'follow';
    c.teleport(x, z, UP);
    c.stay();
  }

  // ------------------------------------------------------------------------------------------- the surges

  /** When the next surge is announced, and when it comes over the top. Only on the first flight, on their own feet. */
  _updateSurgeClock(dt) {
    const { audio } = this.game;
    const x = this.player.position.x;
    if (this._warn > 0) {
      this._warn -= dt;
      if (this._warn <= 0) {
        this._warn = 0;
        if (this._break && this._break.stage === 'warn') this._breakRun();
        else this._launchSurge(SURGE.strength, true);
      }
      return;
    }
    const climbing = this._footDone && !this._sweepDone && x > STAIR.f1x0 + 0.2 && x < STAIR.f1x1 - 0.2;
    if (!climbing || this._calm || this.stair.water.surges.length > 0) return;
    this._surgeIn -= dt;
    if (this._surgeIn > 0) return;
    this._surgeIn = SURGE.every[0] + (SURGE.every[1] - SURGE.every[0]) * this._rng();
    this._warn = this._warnOf = SURGE.warn;
    this._gripHint = 0;
    audio.play('rumble', { intensity: 0.8 });
    audio.play('groan', { intensity: 0.6, volume: 0.7 });
    this.stair.chandeliers.swing(0.9);
    this.game.shake.add(0.12);
    this._say(LINES4.hold, 1.2, true);
    this._tomToRail();
  }

  _launchSurge(strength, counted) {
    const id = this.stair.water.surge(strength);
    this._fronts.set(id, { hero: false });
    this.game.audio.play('waterSurge', { intensity: 0.9 });
    if (counted) this._surges++;
    return id;
  }

  /** Is a surge front still above x (on its way down to it)? */
  _frontAbove(x) {
    for (const s of this.stair.water.surges) if (s.x > x - 0.4) return true;
    return false;
  }

  /** The fronts against the hero: gone past a hero with a hand on a banister, or the hero's legs taken. */
  _updateFronts() {
    const { audio, shake } = this.game;
    const p = this.player;
    const live = this.stair.water.surges;
    for (const s of live) {
      let f = this._fronts.get(s.id);
      if (!f) this._fronts.set(s.id, (f = { hero: false }));
      if (f.hero) continue;
      if (s.x > p.position.x + SURGE.hit) continue; // still above the hero
      f.hero = true;
      if (this.phase !== 'roam') continue; // (a scripted beat has the hero)
      if (this.gripping) {
        shake.add(0.25);
        audio.play('splash', { intensity: 0.9 });
        this.stair.water.splash(p.position.x, p.position.z, 1.2);
        this.hero.setWetLevel(1.1);
      } else if (p.position.x > STAIR.f1x0 + 0.3) this._washed(s);
    }
    if (this._fronts.size > 8) for (const id of this._fronts.keys()) if (!live.some((s) => s.id === id)) this._fronts.delete(id);
  }

  /** Shift at a banister while a surge is coming or passing: the hero holds on. */
  _updateGrip(dt) {
    const { ui, input } = this.game;
    const p = this.player;
    const x = p.position.x;
    const z = p.position.z;
    const threat = this._footDone && (this._warn > 0 || this._frontAbove(x - 1.6));
    const reach = Math.abs(z) >= GRIP_FROM && x > STAIR.f1x0 - 0.3 && !(this._broken && x > GAP.x0 - 0.1 && x < GAP.x1 + 0.1);
    const want = threat && input.isDown('brace') && reach && !p.isAirborne;
    if (want && !this.gripping) {
      this.gripping = true;
      this._gripSide = z >= 0 ? 1 : -1;
      p.inputEnabled = false;
      p.face(this._gripSide > 0 ? 0.35 : Math.PI - 0.35, { duration: 0.18 });
      p.playAction('braceWave', { loop: true, fade: 0.12 });
      this.game.audio.play('doorRattle', { intensity: 0.3, volume: 0.5 });
    } else if (!want && this.gripping) this._release(true);
    if (this.gripping) p.position.z = damp(z, this._gripSide * RAIL_Z, 10, dt);

    if (threat) {
      if (input.isDown('brace') && !reach && !this.gripping && this._gripHint <= 0) {
        this._gripHint = 4;
        ui.toast(fill(HINTS4.rail), { duration: 2.4, tone: 'warn' });
      }
      this._gripHint = Math.max(0, this._gripHint - dt);
      const big = this._break && this._break.stage !== 'done';
      ui.showMash({
        label: this._warn > 0 ? (big ? 'Something is coming down!' : 'A surge is coming!') : 'Hold on!',
        progress: this._warn > 0 ? 1 - this._warn / this._warnOf : 1,
        stage: 0,
        stages: 1,
        keys: [{ key: 'Shift', state: 'hold' }],
        hint: this.gripping ? 'Hold on until it has gone past' : reach ? 'Hold SHIFT: a hand on the banister' : HINTS4.rail,
      });
      this._mashUp = true;
    } else if (this._mashUp) {
      this._mashUp = false;
      ui.hideMash();
    }
  }

  /** Let go of the banister. */
  _release(animate) {
    if (!this.gripping) return;
    this.gripping = false;
    const p = this.player;
    p.inputEnabled = this.phase === 'roam';
    if (animate) p.clearAction({ fade: 0.2 });
  }

  /** A surge takes the hero's legs: hurt, and carried back down. */
  async _washed(surge) {
    const { ui, audio, shake } = this.game;
    const p = this.player;
    const x = p.position.x;
    this.phase = 'washed';
    this._slips++;
    this._hurt(SURGE.hurt, 'swept');
    this._release(false);
    if (this._mashUp) {
      this._mashUp = false;
      ui.hideMash();
    }
    ui.setMarker(null);
    ui.showPrompt(null);
    p.inputEnabled = false;
    p.playAction('knockdown', { fade: 0.08 });
    audio.play('bubbles', { intensity: 0.8 });
    shake.add(0.5);
    this.stair.water.splash(x, p.position.z, 1.5);
    this.hero.setWetLevel(1.6);
    // on the first flight: down to where the water stands. On the landing: a few steps back
    let to;
    if (x >= STAIR.f2x0) to = LAND_X + 0.3;
    else if (x >= STAIR.f1x1) to = Math.max(STAIR.f1x1 + 0.4, x - SURGE.swept);
    else to = Math.max(FOOT.to - 0.4, Math.min(x - 0.6, this.stair.water.shoreX() + 0.5));
    const speed = Math.max(2.6, (surge?.strength ?? 1) * 4.2);
    ui.toast(fill('Washed back down! Hold SHIFT at a banister when a surge comes.'), { duration: 3.6, tone: 'warn' });
    await p.walkTo(to, clamp(p.position.z, -1.2, 1.2), { speed, heading: p.heading });
    if (!this._still('washed')) return;
    await this._wait(0.9);
    if (!this._still('washed')) return;
    p.clearAction({ fade: 0.3 });
    this.phase = 'roam';
    p.inputEnabled = true;
  }

  _tomToRail() {
    const c = this.companion;
    if (this._tomWhere !== 'follow') return;
    if (c.position.x < STAIR.f1x0 + 0.3) return;
    const side = this.player.position.z >= 0 ? 1 : -1;
    this._tomWhere = 'rail';
    c.walkTo(c.position.x, side * (RAIL_Z - 0.05), { speed: 2.8, heading: side > 0 ? 0.3 : Math.PI - 0.3 }).then(() => {
      if (this._disposed || this._tomWhere !== 'rail') return;
      c.hold('braceWave');
    });
  }

  // -------------------------------------------------------------------------------------- a surge takes Tom

  // The save, as a person would do it (the owner on the first one: "it doesn't even look like I'm holding him"). The
  // hero is braced at the starboard banister facing down the flight, the left fist locked on the rail (a hand target
  // on it), the feet on the treads (foot targets), the right arm at full stretch down the stairs (railHaul). The boy
  // is carried down the stream on his back, feet first, face up, his right arm up to the hero; his figure hangs from
  // his right wrist (dangle), laid out down the steps (the group pitched until his heels are on the treads). Caught:
  // the hero's palm closes round his wrist (his wrist joint IS the hero's palm), his left hand clamps on the hero's
  // forearm (a hand target on it), the water breaks white over his shoulders. Hauled: the hero's hand goes up his arm
  // in regrips (forearm, above the elbow, under the arm) while the boy's own grip holds him, the hand comes in to the
  // hip, and at the end he is pulled in against the hero's side with an arm round him (gripReach at 1, hugSide at HUG).

  async _sweepSequence() {
    const { ui, audio, shake } = this.game;
    const p = this.player;
    const c = this.companion;
    const hero = this.hero;
    const tom = this.tom;
    this._take('sweep');
    this._setBeat('sweep');
    // the water comes; the hero has the starboard rail; the boy, out in the stream, has nothing
    audio.play('rumble', { intensity: 0.9 });
    this.stair.chandeliers.swing(1.2);
    const id = this.stair.water.surge(1.25);
    this._fronts.set(id, { hero: true });
    audio.play('waterSurge', { intensity: 1 });
    await p.walkTo(SWEEP.stand, RAIL_Z - 0.05, { heading: -UP, speed: 3 });
    if (!this._still('sweep')) return;
    p.playAction(this._clip(hero, 'railHaul', 'gripReach'), { loop: true, fade: 0.2 });
    hero.setAct?.(0);
    this._save.on = true;
    this._save.k = 0;
    await this._wait(0.5);
    if (!this._still('sweep')) return;
    shake.add(0.5);
    audio.play('splash', { intensity: 1 });
    this._tomWhere = 'slide';
    this._sweepStill = false;
    this._saveFrom(SWEEP.from);
    tom.setMouth('shout');
    tom.setArmPose?.(null);
    this._say(LINES4.slipped, 2.2, true, TOM);
    this.stair.water.splash(SWEEP.from, SWEEP.lane, 1.4);
    // (the cage is knocked out of his hand and fetches up on a step against the banister; his torch goes out)
    const cx = SWEEP.stand + 0.95;
    this._cageAt = this._cageAt || new THREE.Vector3();
    this._cageAt.set(cx, stairWalkAt(cx) + 0.5, RAIL_Z + 0.08);
    this._cageLoose = true;
    this.torch.setOn(0);
    this.sweepTask.reset();
    this.task = this.sweepTask;
    this.cam.yaw = -UP - 0.3;
    this.cam.pitch = 0.36;
    this._sideOn('sweep');
    this._hand(true);
    ui.toast(fill(HINTS4.catch), { duration: 3.5, tone: 'warn' });
  }

  /** The boy goes over at x: on his back in the stream, feet first, his right hand up. */
  _saveFrom(x) {
    const s = this._save;
    const c = this.companion;
    c.hold(this._clip(this.tom, 'dangle', 'knockdown'));
    this.tom.setAct?.(1);
    s.wx = x;
    s.reg = 0;
    s.regTo = 0;
    s.regT = 1;
    s.pull = 0;
    s.hug = 0;
    s.wrist.set(x, stairWalkAt(x) + SAVE.handUp, SWEEP.lane);
    c.position.copy(s.wrist);
    c.heading = -UP;
  }

  /** Pitch (radians below level) at which a body hanging from the wrist at w lies on the stairs (heels on a tread). */
  _layAngle(w) {
    let lo = 0;
    let hi = 1.45;
    for (let i = 0; i < 10; i++) {
      const a = (lo + hi) / 2;
      const fx = w.x - SAVE.body * Math.cos(a);
      const fy = w.y - SAVE.body * Math.sin(a);
      // (on the steps, or on the pool's surface where it stands over them: he floats, he is not laid under it)
      if (fy > Math.max(stairSlopeAt(fx) + SAVE.heel, this.poolLevel + 0.05)) lo = a;
      else hi = a;
    }
    return (lo + hi) / 2;
  }

  _updateSweep(dt) {
    const { ui, input, audio, shake } = this.game;
    const t = this.sweepTask;
    const p = this.player;
    const c = this.companion;
    const hero = this.hero;
    const s = this._save;
    if (this.task !== t) return;
    const snap = readInput(input, this._snap);
    // the hero's right shoulder, about (he faces down the flight: his right is toward the middle, -z)
    const shoulder = _b.set(p.position.x - 0.12, p.position.y + 1.25, p.position.z - 0.2);

    if (t.phase === 'reach') {
      // he is carried down the stream on his back, his right hand up toward the hero
      if (!this._sweepStill) s.wx -= SWEEP.slide * dt;
      s.wrist.set(s.wx, Math.max(stairWalkAt(s.wx) + SAVE.handUp, this.poolLevel + 0.3), SWEEP.lane);
      _a.copy(s.wrist);
      const dist = _a.distanceTo(shoulder);
      const can = dist <= SWEEP.reach;
      snap.aim = can ? this._pointerAt(_a.x, _a.y, _a.z, SWEEP.radius) : Infinity;
      this._reach.copy(_a);
      this._cursorState = can ? (snap.aim <= 1 ? 'on' : 'open') : 'bad';
      if (!this._sweepStill && s.wx <= SWEEP.gone) {
        this._sweepMissed();
        return;
      }
    } else {
      // held: the hand on him comes in as he is hauled (snap.aim is no longer needed)
      snap.aim = 0;
      this._cursorState = 'grip';
    }
    snap.pull = Math.max(0, input.pointer.dy);
    t.step(dt, snap);

    if (t.cue === 'grip') {
      audio.play('uiConfirm', { volume: 0.7 });
      shake.add(0.25);
      this._tomWhere = 'hand';
      s.catchAt.copy(this._reach);
      s.reg = 0;
      s.regTo = 0;
      s.regT = 1;
      this._say(LINES4.gotYou, 2, true);
      ui.toast(fill(HINTS4.pull), { duration: 4 });
    }
    if (t.cue === 'warn') {
      // another surge comes down while he hangs from the hero's hand
      this._say(LINES4.hold, 1.2, true);
      const id = this.stair.water.surge(1.1);
      this._fronts.set(id, { hero: true });
      audio.play('waterSurge', { intensity: 0.9 });
      ui.toast(fill(HINTS4.surge), { duration: 2.6, tone: 'warn' });
    } else if (t.cue === 'start') {
      shake.add(0.4);
      audio.play('splash', { intensity: 1 });
      this.stair.water.splash(s.wrist.x - 0.5, s.wrist.z, 1.5);
    }
    if (t.hit && t.phase === 'held') ui.pulseMash(1);
    if (t.slip === 'released') {
      // let go: the water has him again
      this._slips++;
      audio.play('uiBack', { volume: 0.8 });
      this._tomWhere = 'slide';
      this._saveFrom(Math.min(s.wrist.x, p.position.x - 0.35));
    } else if (t.slip === 'miss') audio.play('uiBack', { volume: 0.5 });
    if (t.complete) {
      this.task = null;
      this._hand(false);
      ui.hideMash();
      this._sweepOver();
      return;
    }
    ui.showMash({
      label: t.phase === 'reach' ? 'Catch his hand!' : 'Haul him in',
      progress: t.progress,
      stage: 0,
      stages: 1,
      keys: t.keys(),
      hint: t.cueState !== 'idle' ? HINTS4.surge : t.phase === 'reach' ? HINTS4.catch : HINTS4.pull,
    });
  }

  /**
   * The two figures of the save, every frame while it lasts (after the PlayerController has placed the hero, before
   * the hero is posed): the hero's feet on the treads, his left fist on the rail, his right hand where the boy is.
   */
  _poseSave(dt) {
    const s = this._save;
    const p = this.player;
    const hero = this.hero;
    const g = this.stair.group;
    const t = this.sweepTask;
    const held = this._tomWhere === 'hand';
    const k = held ? smoothstep(0, 1, t.progress) : 0;
    s.k = damp(s.k, held ? 0.15 + 0.75 * k : 0, 6, dt);
    hero.setAct?.(s.hug > 0 ? 1 : s.k);
    // feet on the treads: the left a step down toward the rail, the right braced behind
    const hx = p.position.x;
    const hz = p.position.z;
    const ank = 0.075 * hero.height / 1.78;
    for (const [side, dx, dz] of [['L', -0.27, 0.12], ['R', 0.17, -0.2]]) {
      let x = hx + dx;
      const st = stepAt(x);
      if (st.flight && x > st.x1 - 0.08) x = st.x1 - 0.08;
      const v = side === 'L' ? s.footL : s.footR;
      g.localToWorld(v.set(x, stairHeightAt(x) + ank, hz + dz));
      hero.setFootTarget?.(side, v, { blend: 0.25 });
    }
    // the left fist locked on the handrail, a little down the flight from the hip
    const rx = hx - 0.14;
    g.localToWorld(s.railW.set(rx, this.stair.railY(rx) + 0.025, S.stairHalfZ - 0.015));
    hero.setHandTarget?.('L', s.hug > 0.6 ? null : s.railW, { blend: 0.25, grip: 1 });
    // the right hand: out for his hand, on his wrist, up his arm, in to the hip
    if (s.hug > 0) return;
    if (!held) {
      // reaching for his hand (as far as an arm goes; the hand opens)
      g.localToWorld(s.handW.copy(this._reach));
      hero.setHandTarget?.('R', this._tomWhere === 'slide' ? s.handW : null, { blend: 0.2, grip: 0.25 });
      return;
    }
    // where the hand on him is: from where it closed, in toward the right hip as he is hauled
    _a.set(hx - 0.3, p.position.y + 0.82, hz - 0.42);
    s.anchor.copy(s.catchAt).lerp(_a, k);
    // regrips up his arm: the wrist, the forearm, above the elbow, under the arm
    const want = t.progress < 0.3 ? 0 : t.progress < 0.5 ? 1 : t.progress < 0.7 ? 2 : 3;
    if (want !== s.regTo && s.regT >= 1) {
      s.regFrom = s.reg;
      s.regTo = want;
      s.regT = 0;
    }
    if (s.regT < 1) {
      s.regT = Math.min(1, s.regT + dt / SAVE.regrip);
      s.reg = lerp(s.regFrom, s.regTo, smoothstep(0, 1, s.regT));
    }
    const regripping = s.regT < 1;
    g.localToWorld(s.handW.copy(s.anchor));
    hero.setHandTarget?.('R', s.handW, { blend: 0.12, grip: regripping ? 0.35 : 1 });
  }

  /** The boy, every frame of the save (after the hero is posed): where he hangs, how he lies, his grip, the water on him. */
  _poseTom(dt) {
    const s = this._save;
    const c = this.companion;
    const tom = this.tom;
    const where = this._tomWhere;
    if (where !== 'slide' && where !== 'hand') return false;
    // his wrist: in the stream, or in the hero's palm (less the length of arm the hand has gone up)
    const held = where === 'hand';
    if (held) {
      const m = this.hero.mount ? this.hero.mount('handR') : null;
      if (m) {
        m.getWorldPosition(_v);
        s.wrist.copy(this.stair.group.worldToLocal(_v));
      }
    }
    const a = this._layAngle(s.wrist);
    // the way down his body (from the wrist toward his feet) and the wrist itself behind the hand by the regrip
    const along = SAVE.grips[Math.floor(s.reg)] + (SAVE.grips[Math.min(3, Math.floor(s.reg) + 1)] - SAVE.grips[Math.floor(s.reg)]) * (s.reg - Math.floor(s.reg));
    s.down.set(-Math.cos(a), -Math.sin(a), 0);
    // (held, s.wrist is the hero's palm, `along` up the boy's arm from his wrist joint, which is his figure's origin)
    c.position.copy(s.wrist);
    if (held) c.position.addScaledVector(s.down, -along);
    // ...he hangs below the wrist along the stream, face up; the current swings him a little
    const sway = 0.12 * Math.sin(this._clock * 2.3) + 0.05 * Math.sin(this._clock * 5.1);
    c.heading = -UP + sway;
    tom.setAim?.(0, 90);
    s.tilt = a;
    // his left hand: clamped on the hero's forearm above the hand (held), clawing at the air (in the stream)
    if (held) {
      this.hero.getBonePosition('handR', _a);
      // (the forearm runs from the palm toward the shoulder: toward the chest, near enough at full stretch)
      this.hero.getBonePosition('chest', _v);
      _v.sub(_a).normalize();
      s.tomHand.copy(_a).addScaledVector(_v, 0.1 + along * 0.4);
      tom.setHandTarget?.('L', s.tomHand, { blend: 0.15, grip: 1 });
      tom.setAct?.(0.6 + 0.4 * Math.abs(Math.sin(this._clock * 3)));
    } else {
      tom.setHandTarget?.('L', null, { blend: 0.2 });
      tom.setAct?.(1);
    }
    // the water breaks white over his shoulders
    s.splash -= dt;
    if (s.splash <= 0) {
      s.splash = 0.09 + 0.08 * this._rng();
      const d = held ? along + 0.35 : 0.4;
      const x = s.wrist.x - Math.cos(a) * d;
      this.stair.water.splash(x, s.wrist.z + (this._rng() - 0.5) * 0.3, 0.35 + 0.25 * this._rng());
    }
    return true;
  }

  /** Out of reach: he fetches up against the banister at the water's edge; the hero goes down to him. */
  async _sweepMissed() {
    const { ui } = this.game;
    const p = this.player;
    const s = this._save;
    this._slips++;
    this.task = null;
    this._hand(false);
    ui.hideMash();
    const edge = clamp(this.stair.water.shoreX() + 0.4, 0.75, SWEEP.gone);
    this._sweepStill = true;
    s.wx = edge;
    ui.toast(fill('He is at the water\'s edge. Go down to him.'), { duration: 3, tone: 'warn' });
    p.clearAction({ fade: 0.2 });
    this._save.on = false;
    this.hero.setHandTarget?.('R', null, { blend: 0.2 });
    this.hero.setHandTarget?.('L', null, { blend: 0.2 });
    this.hero.setFootTarget?.('L', null, { blend: 0.2 });
    this.hero.setFootTarget?.('R', null, { blend: 0.2 });
    await p.walkTo(edge + 0.85, RAIL_Z - 0.05, { heading: -UP, speed: 2.4 });
    if (!this._still('sweep')) return;
    p.playAction(this._clip(this.hero, 'railHaul', 'gripReach'), { loop: true, fade: 0.2 });
    this._save.on = true;
    this.sweepTask.reset();
    this.task = this.sweepTask;
    this._hand(true);
  }

  /** Hauled in: against the hero's side, the hero's arm round him. */
  async _sweepOver() {
    const { ui, audio } = this.game;
    const p = this.player;
    const c = this.companion;
    const hero = this.hero;
    const tom = this.tom;
    const s = this._save;
    this.phase = 'sweep';
    this._sweepDone = true;
    audio.play('objective');
    // in against the rail and the hero's side: his figure goes from hanging off the hand to standing in the hug
    this._tomWhere = 'hugging';
    s.hug = 0.001;
    s.hugFrom.copy(c.position);
    s.hugTilt = s.tilt;
    s.hugHeading = c.heading;
    tom.setHandTarget?.('L', null, { blend: 0.3 });
    tom.play(this._clip(tom, 'hugSide', 'crouch'), { fade: SAVE.hug * 0.85 });
    tom.setMouth('closed');
    hero.setHandTarget?.('R', null, { blend: SAVE.hug * 0.8 });
    p.playAction(this._clip(hero, 'gripReach', 'braceWave'), { loop: true, fade: SAVE.hug * 0.8 });
    hero.setAct?.(1);
    await this._wait(2.4);
    if (!this._still('sweep')) return;
    s.on = false;
    s.hug = 0;
    hero.setFootTarget?.('L', null, { blend: 0.3 });
    hero.setFootTarget?.('R', null, { blend: 0.3 });
    hero.setHandTarget?.('L', null, { blend: 0.3 });
    hero.setAct?.(0);
    this._tomWhere = 'follow';
    tom.group.rotation.x = 0;
    tom.group.rotation.z = 0;
    tom.setArmPose?.('carryCage');
    this._cageLoose = false; // (he has picked it up again)
    this.torch.setOn(1);
    c.teleport(p.position.x - 0.35, p.position.z - 0.5, UP);
    c.follow(p);
    this.cam.yaw = UP;
    this._sideOff(0.9);
    ui.flashObjective('climb');
    this._free();
  }

  // -------------------------------------------------------------------------------------- the sideboard

  _breakStart() {
    const { audio, ui, shake } = this.game;
    if (this._break) return;
    this._setBeat('break');
    this._break = { stage: 'warn', item: null, x: TOP_X, z: 0, spin: 0 };
    this._warn = this._warnOf = BREAK.warn;
    this._gripHint = 0;
    audio.play('rumble', { intensity: 1 });
    audio.play('groan', { intensity: 1 });
    this.stair.chandeliers.swing(1.6);
    this.stair.chandeliers.swinger.slip?.(0.6);
    shake.add(0.35);
    this._say(LINES4.big, 2.2, true);
    ui.toast(fill(HINTS4.rail), { duration: 3, tone: 'warn' });
    this._tomToRail();
  }

  /** The warning is over: the surge comes over the top with the sideboard on it. */
  _breakRun() {
    const b = this._break;
    b.stage = 'run';
    this._launchSurge(BREAK.strength, false);
    b.item = this.stair.makeDebris('sideboard');
    b.x = TOP_X + 0.6;
    this.game.audio.play('impact', { intensity: 0.9 });
  }

  _updateBreak(dt) {
    const b = this._break;
    if (!b || b.stage !== 'run' || !(dt > 0)) return;
    const { audio, shake, ui } = this.game;
    const stair = this.stair;
    const p = this.player;
    b.x -= BREAK.speed * dt;
    b.spin += dt * 2.4;
    const o = b.item.object;
    o.position.set(b.x, stairSlopeAt(b.x) + 0.12 + 0.1 * Math.abs(Math.sin(b.spin * 2)), b.z);
    o.rotation.set(0.25 * Math.sin(b.spin * 1.7), UP + 0.6 * Math.sin(b.spin), 0.3 * Math.sin(b.spin * 1.3));
    // it goes through the middle of the second flight
    if (!this._broken && b.x < GAP.x1 + 0.2) {
      this._broken = true;
      stair.flight2.break();
      audio.play('doorBurst', { intensity: 1, pitch: 0.6 });
      audio.play('impact', { intensity: 1 });
      audio.play('glassBurst', { intensity: 0.6 });
      shake.add(1);
    }
    // whoever is in the middle of the stairs when it passes
    if (this.phase === 'roam' && !b.struck && Math.abs(p.position.x - b.x) < 1.1 && Math.abs(p.position.z) < 1.25) {
      b.struck = true;
      this._struck();
    }
    if (b.x < stair.water.shoreX() - 0.4) {
      // into the pool
      stair.water.splash(b.x, b.z, 2);
      audio.play('waterSurge', { intensity: 0.9 });
      stair.disposeDebris(b.item);
      b.item = null;
      b.stage = 'done';
      this._after(1.6, () => this._breakOver());
    }
    if (this._mashUp && b.stage === 'done') {
      this._mashUp = false;
      ui.hideMash();
    }
  }

  async _struck() {
    const { audio, shake } = this.game;
    const p = this.player;
    this.phase = 'washed';
    this._slips++;
    this._hurt(BREAK.struck, 'blow');
    this._release(false);
    p.inputEnabled = false;
    p.playAction('knockdown', { fade: 0.06 });
    audio.play('impact', { intensity: 1 });
    shake.add(0.8);
    await p.walkTo(Math.max(STAIR.f1x1 + 0.4, p.position.x - 1.2), p.position.z >= 0 ? 1.3 : -1.3, { speed: 3.4, heading: p.heading });
    if (!this._still('washed')) return;
    await this._wait(1.0);
    if (!this._still('washed')) return;
    p.clearAction({ fade: 0.3 });
    this.phase = 'roam';
    p.inputEnabled = true;
  }

  async _breakOver() {
    const { audio, ui } = this.game;
    if (this._disposed || this.phase === 'dead' || this.beat !== 'break') return;
    this._setBeat('swing');
    saveCheckpoint('swing', this.health.value);
    audio.play('objective');
    this.things.setEnabled('swing', true);
    if (this._tomWhere === 'rail') {
      this._tomWhere = 'follow';
      this.companion.follow(this.player);
    }
    this._say(LINES4.stairs, 2.2, false, TOM);
    this._after(2.6, () => this.beat === 'swing' && this.phase === 'roam' && this._say(LINES4.gone, 2));
    this._after(5.0, () => this.beat === 'swing' && this.phase === 'roam' && this._say(LINES4.chand, 2.6));
    ui.toast(fill(OBJECTIVES4.swing), { duration: 4 });
  }

  // ------------------------------------------------------------------------------------------- the swing

  async _swingStart() {
    const { ui } = this.game;
    const p = this.player;
    const hero = this.hero;
    this._take('mounting');
    await p.walkTo(LIP_X, 0, { heading: UP, speed: 1.6 });
    if (!this._still('mounting')) return;
    if (this._once('back')) {
      this._say(LINES4.notGoing, 1.8, true, TOM);
      await this._wait(1.9);
      if (!this._still('mounting')) return;
      this._say(LINES4.back, 2.8, true);
      await this._wait(1.2);
      if (!this._still('mounting')) return;
    }
    // the boy comes round behind him; he crouches; the boy springs up on to his back, legs round the waist, arms round
    // the neck (climbOnBack), and the hero's hands go back under his thighs as he stands (piggyback)
    const c = this.companion;
    if (this._tomWhere === 'follow' || this._tomWhere === 'rail') {
      this._tomWhere = 'walking';
      await c.walkTo(LIP_X - 0.5, 0.06, { speed: 1.6, heading: UP });
      if (!this._still('mounting')) return;
    }
    p.playAction(this._clip(hero, 'crouch', 'idle'), { loop: true, fade: 0.3 });
    await this._wait(0.45);
    if (!this._still('mounting')) return;
    this._climbStart();
    await this._wait(1.55);
    if (!this._still('mounting')) return;
    p.clearAction({ fade: 0.4 });
    await this._wait(0.4);
    if (!this._still('mounting')) return;
    this._swingBegin();
    ui.toast(fill(HINTS4.swingCatch), { duration: 4.5 });
  }

  _swingBegin() {
    const swinger = this.stair.chandeliers.swinger;
    this.phase = 'swing';
    this.swingTask.reset();
    this.task = this.swingTask;
    swinger.drive(true);
    swinger.setAngle(this.swingTask.angle * DEG);
    this._rig.on = false;
    this._tuck = 0;
    this._sideOn();
    this._hand(true);
  }

  _updateSwing(dt) {
    const { ui, input, audio, shake } = this.game;
    const t = this.swingTask;
    const p = this.player;
    const hero = this.hero;
    const swinger = this.stair.chandeliers.swinger;
    if (this.task !== t) return;
    const was = t.stage;
    const snap = readInput(input, this._snap);
    const before = t.angle;
    t.step(dt, snap);
    if (dt > 0) this._swingW = damp(this._swingW, ((t.angle - before) * DEG) / dt, 20, dt);
    swinger.setAngle(t.angle * DEG);
    this._local(swinger.grip, _a);

    if (t.cue === 'catch') {
      // off the lip, both hands on the ring
      audio.play('uiConfirm', { volume: 0.7 });
      audio.play('creak', { intensity: 0.9 });
      shake.add(0.3);
      swinger.slip?.(0.5);
      this._say(LINES4.jumpNow, 1, true);
      this._rig.on = true;
      p.inputEnabled = false;
      hero.setArmPose?.(null);
      hero.play(this._clip(hero, 'hang', 'tread'), { fade: 0.12 });
      // the hero's hands are on the ring now: the boy holds on by himself, arms round the neck, legs round the waist
      this.tom.play(this._clip(this.tom, 'clingBack', 'piggyback'), { fade: 0.18 });
      this.tom.setAct?.(1);
    } else if (was === 'wait' && t.slip) {
      // a jump at the wrong moment: nothing to catch
      p.playAction('jump', { fade: 0.08 });
      audio.play('uiBack', { volume: 0.6 });
      this._slips++;
    }
    if (t.stage === 'on') {
      // the body hangs from the ring and swings with it; the knees come up over the stairs at either end
      const r = this._rig;
      r.x = _a.x;
      r.y = _a.y;
      r.z = _a.z;
      r.heading = UP;
      const want = t.angle > 3 ? smoothstep(3, 12, t.angle) : t.angle < -6 ? 0.6 * smoothstep(-6, -14, t.angle) : 0.12;
      this._tuck = damp(this._tuck, want, 9, dt);
      hero.setAim?.(0, t.angle);
      hero.setAct?.(this._tuck);
      if (t.hit) {
        audio.play('creak', { intensity: 0.7, pitch: 1.2 });
        swinger.slip?.(0.35);
        shake.add(0.15);
        ui.pulseMash(1.2);
      }
      if (t.slip === 'against') audio.play('uiBack', { volume: 0.6 });
      if (t.cue === 'ready') ui.toast(fill(HINTS4.swingGo), { duration: 3.5, tone: 'good' });
      if (t.forward && t.angle > t.amp * 0.8 && this._once('mindStep')) this._parrotSays(LINES4.parrot1, 1.6);
    }
    if (t.stage === 'land') {
      this.task = null;
      this._hand(false);
      ui.hideMash();
      ui.setRing(null);
      this._swingLand();
      return;
    }
    if (t.stage === 'fall') {
      this.task = null;
      this._hand(false);
      ui.hideMash();
      ui.setRing(null);
      this._swingFall();
      return;
    }
    const waiting = t.stage === 'wait';
    ui.showMash({
      label: waiting ? 'Jump for the chandelier' : 'Swing across',
      progress: t.progress,
      stage: 0,
      stages: 1,
      keys: t.keys(),
      hint: waiting ? HINTS4.swingCatch : t.canLand ? HINTS4.swingGo : t.ready ? 'Wait for the far side...' : HINTS4.swingPump,
    });
    this._cursorState = waiting ? 'open' : t.canLand ? 'on' : 'grip';
    // a ring that closes on the chandelier's ring as it swings to the hero
    if (waiting && t.catchIn < 1.3) {
      this._project(_a.x, _a.y, _a.z, _px);
      ui.setRing(_px, clamp(t.catchIn / 1.3), { label: 'Click' });
    } else if (!waiting && t.canLand) {
      this._project(SWING.landX, stairWalkAt(SWING.landX) + 0.4, 0, _px);
      ui.setRing(_px, 0, { label: 'Let go', state: 'go' });
    } else ui.setRing(null);
  }

  /**
   * Let go over the far steps, as one physical action: the hands open with the speed the swing has there; the ankles
   * fly on one arc (the body swinging upright under them, swingLand) on to the tread under it, the knees take it, he
   * pitches forward up the steps on to his hands, and the boy slides off the back on to his own feet beside him (a
   * splash at each landing in the running water). Behind them the chandelier's chain parts and it goes down the hole.
   */
  async _swingLand() {
    const { ui, audio, shake } = this.game;
    const p = this.player;
    const hero = this.hero;
    const swinger = this.stair.chandeliers.swinger;
    const f = this._fly;
    this.phase = 'landed';
    this._sweepDone = true;
    // the swinging chandelier goes on by itself from where it is
    swinger.drive(false);
    // where the ankles are as the hands open (last frame's pose, like the rig), and how fast: the body turns about the
    // pivot with the swing, v = w x r
    hero.getBonePosition('footL', _a);
    hero.getBonePosition('footR', _b);
    this.stair.group.worldToLocal(_a);
    this.stair.group.worldToLocal(_b);
    _a.add(_b).multiplyScalar(0.5);
    const ank = (0.075 * hero.height) / 1.78;
    const w = this._swingW;
    const pv = swinger.pivot;
    let vx = -w * (_a.y - pv.y);
    const vy = w * (_a.x - pv.x);
    f.x0 = _a.x;
    f.y0 = _a.y - ank; // the floor point under the ankles: the clip's origin
    f.z0 = _a.z;
    // where they come down: the tread under the arc, the ankles a little in from its nosing (the toes on it)
    let T = 0.3;
    let x1 = f.x0;
    let top = 0;
    for (let i = 0; i < 5; i++) {
      x1 = Math.max(GAP.x1 + 0.1, f.x0 + vx * T);
      const st = stepAt(x1);
      if (st.flight) x1 = st.x0 + 0.11;
      top = stairHeightAt(x1);
      const dh = Math.max(0.05, f.y0 - top);
      T = (vy + Math.sqrt(vy * vy + 2 * 9.81 * dh)) / 9.81;
    }
    f.T = clamp(T, 0.14, 0.6);
    f.x1 = x1;
    f.y1 = top;
    f.z1 = clamp(f.z0, -0.6, 0.6);
    f.vx = (f.x1 - f.x0) / f.T;
    f.vy = vy;
    f.fix = f.y1 - (f.y0 + vy * f.T - 0.5 * 9.81 * f.T * f.T); // (what lands the arc exactly on the tread)
    f.t = 0;
    f.touched = false;
    f.on = true;
    const r = this._rig;
    chandShots(CHAND_SHOTS, r.x, r.y, f.x1, f.y1, f.T, f.T + 0.32 + PART_AFTER - 0.05);
    r.x = f.x0;
    r.y = f.y0;
    r.z = f.z0;
    r.heading = UP;
    // the figure: the hang it was in, its ankles brought to the origin, then the legs swinging down for the step
    hero.playOnce(this._clip(hero, 'swingLand', 'jump'), { fade: 0, hold: true });
    hero.setSpeed?.(DROP.touch / f.T);
    this.tom.setAct?.(1);
    // a film beat: a cut to the far side, slowed while they are in the air (control comes back when it is over)
    this._cinema(true);
    this._setShots(CHAND_SHOTS);
    this._slowTo = FLY_SLOW;
    await this._wait(f.T + 0.32);
    if (!this._still('landed')) return;
    // the boy lets go and slides off the back on to his feet beside the hero (to the hero's left: -z)
    this._slideStart(f.x1, f.z1 - 0.62);
    await this._wait(PART_AFTER);
    if (!this._still('landed')) return;
    // behind them the chandelier's chain parts
    this._fell = true;
    swinger.onStrike = () => {
      audio.play('glassBurst', { intensity: 1 });
      audio.play('impact', { intensity: 0.9, pitch: 0.8 });
      shake.add(0.4);
    };
    swinger.onImpact = () => {
      audio.play('waterSurge', { intensity: 1 });
      audio.play('splash', { intensity: 1 });
      shake.add(0.6);
      this.stair.chandeliers.setFlicker(0.35);
    };
    const eta = swinger.fall();
    audio.play('creak', { intensity: 1, pitch: 0.6 });
    audio.play('lightFlicker', { intensity: 0.8 });
    shake.add(0.25);
    await this._wait(Math.max(0.6, eta) + 2.0);
    if (!this._still('landed')) return;
    // up off the step: the player has the hero again
    f.on = false;
    this._rig.on = false;
    hero.setSpeed?.(1);
    hero.setAim?.(0, 0);
    hero.setAct?.(0);
    p.teleport(f.x1, f.z1, UP);
    p.inputEnabled = false;
    p.playAction(this._clip(hero, 'crouch', 'idle'), { loop: true, fade: 0.35 });
    this._sideOff(0);
    this.cam.yaw = UP;
    this.cam.pitch = CAMERA.pitch;
    this._endShots(1.2);
    this._cinema(false);
    this._say(LINES4.made, 1.6, true);
    await this._wait(1.7);
    if (!this._still('landed')) return;
    this._say(LINES4.again, 2.4, true, TOM);
    if (this.tom.clips.includes('cheer') && this._tomWhere === 'follow') this.tom.playOnce('cheer', { fade: 0.15 });
    await this._wait(2.2);
    if (!this._still('landed')) return;
    ui.flashObjective('swing');
    audio.play('objective');
    this._setBeat('top');
    saveCheckpoint('top', this.health.value);
    this.things.setEnabled('swing', false);
    if (this._tomWhere === 'follow') this.companion.follow(p);
    this.cam.yaw = UP;
    this._free();
  }

  /** The last jump, frame by frame: the ankles on their arc, then on the tread (the clip does the rest). */
  _updateFly(dt) {
    const f = this._fly;
    const r = this._rig;
    if (!(dt > 0)) return;
    f.t += dt;
    if (f.t < f.T) {
      const t = f.t;
      r.x = f.x0 + f.vx * t;
      r.y = f.y0 + f.vy * t - 0.5 * 9.81 * t * t + f.fix * (t / f.T);
      r.z = f.z0 + (f.z1 - f.z0) * (t / f.T);
      return;
    }
    r.x = f.x1;
    r.y = f.y1;
    r.z = f.z1;
    if (!f.touched) {
      f.touched = true;
      this._slowTo = 1; // (the picture's own speed again as their feet meet the step)
      const { audio, shake } = this.game;
      this.hero.setSpeed?.(1);
      audio.play('stepWade', { volume: 1, pitch: 0.75 });
      audio.play('impact', { intensity: 0.45 });
      shake.add(0.35);
      this.stair.water.splash(f.x1 + 0.05, f.z1 + 0.12, 0.9);
      this.stair.water.splash(f.x1 + 0.05, f.z1 - 0.12, 0.7);
      this.hero.setWetLevel(0.5);
    }
  }

  /** The boy lets go of the hero's back: from where he is (his figure's world placement) to his feet at (x, z). */
  _slideStart(x, z) {
    const tom = this.tom;
    const c = this.companion;
    const s = this._slide;
    tom.group.updateMatrixWorld(true);
    this.room.attach(tom.group); // (keeps where he is in the world)
    this._euler.setFromQuaternion(tom.group.quaternion, 'YXZ');
    s.on = true;
    s.t = 0;
    s.x0 = tom.group.position.x;
    s.z0 = tom.group.position.z;
    const st = stepAt(x);
    s.x1 = st.flight ? st.x0 + 0.15 : x; // (the middle of a tread: where his walking line is the tread)
    s.z1 = z;
    s.vy = 0;
    s.yaw0 = this._euler.y;
    s.pitch0 = this._euler.x;
    s.roll0 = this._euler.z;
    s.pitch = s.pitch0;
    s.roll = s.roll0;
    c.hold(null);
    c.position.copy(tom.group.position);
    c.heading = s.yaw0;
    this._tomWhere = 'sliding';
    tom.setAct?.(0);
    tom.playOnce(this._clip(tom, 'slideOff', 'idle'), { fade: 0, hold: true });
  }

  /** Sliding off: down and out to the side under gravity, turning upright (the feet are kept out of the steps after). */
  _slideStep(dt) {
    const s = this._slide;
    const c = this.companion;
    if (!(dt > 0)) return;
    s.t += dt;
    const k = smoothstep(0, 0.75, s.t);
    c.position.x = lerp(s.x0, s.x1, k);
    c.position.z = lerp(s.z0, s.z1, k);
    s.vy -= 9.81 * dt;
    c.position.y += s.vy * dt;
    const u = smoothstep(0, 0.6, s.t);
    c.heading = s.yaw0 + Math.atan2(Math.sin(UP - s.yaw0), Math.cos(UP - s.yaw0)) * u;
    s.pitch = s.pitch0 * (1 - u);
    s.roll = s.roll0 * (1 - u);
  }

  /** After the boy is posed: his feet never below the steps; at the end of slideOff, on his own feet (idle). */
  _slideFeet() {
    const s = this._slide;
    const c = this.companion;
    const tom = this.tom;
    const g = this.stair.group;
    tom.group.updateMatrixWorld(true);
    tom.getBonePosition('footL', _a);
    tom.getBonePosition('footR', _b);
    g.worldToLocal(_a);
    g.worldToLocal(_b);
    const ank = (0.075 * tom.height) / 1.74;
    const under = Math.max(stairHeightAt(_a.x) + ank - _a.y, stairHeightAt(_b.x) + ank - _b.y);
    if (under > 0) {
      c.position.y += under;
      tom.group.position.y += under;
      s.vy = Math.max(0, s.vy);
      if (s.t > 0.2 && !s.landed) {
        s.landed = true;
        this.stair.water.splash(c.position.x, c.position.z, 0.6);
        this.game.audio.play('stepWade', { volume: 0.8, pitch: 1.2 });
      }
    }
    if (s.t >= 1.5) {
      // standing: the same pose as idle, his group put at the floor under his ankles
      s.on = false;
      s.landed = false;
      _a.add(_b).multiplyScalar(0.5);
      tom.group.rotation.set(0, UP, 0);
      tom.play('idle', { fade: 0 });
      c.teleport(_a.x, _a.z, UP);
      c.stay();
      this._tomWhere = 'follow';
      tom.setArmPose?.('carryCage');
    }
  }

  /** Let go anywhere else: into the gap. Hauled out at the near lip, hurt, to try again. */
  async _swingFall() {
    const { ui, audio, shake } = this.game;
    const p = this.player;
    const hero = this.hero;
    const r = this._rig;
    this.phase = 'fall';
    this._slips++;
    audio.play('uiBack', { volume: 0.8 });
    let v = 0;
    for (let s = 0; s < 0.75; s += 1 / 60) {
      await this._wait(1 / 60);
      if (!this._still('fall')) return;
      v += 9.8 / 60;
      r.y -= v / 60;
    }
    audio.play('waterSurge', { intensity: 1 });
    shake.add(0.7);
    this.stair.water.splash(r.x, r.z, 2);
    this._hurt(SWING.fallHurt, 'fall');
    await ui.fade(1, 0.35);
    if (!this._still('fall')) return;
    // back on the near lip, soaked, the boy still on the back
    this._rig.on = false;
    hero.setAim?.(0, 0);
    hero.setAct?.(0);
    hero.setArmPose?.('piggyback');
    this.tom.play(this._clip(this.tom, 'piggyback', 'idle'), { fade: 0 });
    this.tom.setAct?.(0);
    hero.setWetLevel(1.8);
    p.teleport(LIP_X, 0, UP);
    p.clearAction({ fade: 0 });
    hero.play('idle', { fade: 0 });
    await this._wait(0.5);
    if (!this._still('fall')) return;
    ui.fade(0, 0.5);
    this._swingBegin();
    ui.toast(fill('Hold the mouse button until you are over the far steps.'), { duration: 4, tone: 'warn' });
  }

  // ------------------------------------------------------------------------------------- the top landing

  async _vistaSequence() {
    const { audio, ui } = this.game;
    const p = this.player;
    const c = this.companion;
    const stair = this.stair;
    this._take('vista');
    // to the banister under the arch, one each side of it
    p.walkTo(10.15, 1.58, { heading: 0, speed: 1.6 });
    c.walkTo(11.25, 1.62, { heading: 0, speed: 1.8 });
    this._setShots(VISTA_SHOTS);
    this._cinema(true);
    await this._wait(1.5);
    if (!this._still('vista')) return;
    stair.vista?.rocket();
    audio.play('lightFlicker', { intensity: 0.7 });
    this._say(LINES4.boatsGo, 2.2, true, TOM);
    await this._wait(2.4);
    if (!this._still('vista')) return;
    this._say(LINES4.boats, 1.8, true);
    await this._wait(1.8);
    if (!this._still('vista')) return;
    // the boy lets the parrot go: up through the broken dome
    this._say(LINES4.bird, 2.4, true, TOM);
    this.parrot.setDoorOpen?.(1);
    await this._wait(1.0);
    if (!this._still('vista')) return;
    if (this.parrot.release) {
      this.parrot.release();
      const hole = stair.dome?.hole || { x: LAND_X, y: S.ceiling + 0.9, z: 0.4 };
      stair.group.localToWorld(_v.set(hole.x, hole.y + 0.6, hole.z));
      this.parrot.flyTo(_v.clone(), { speed: 5.5 });
    }
    this._parrotSays(LINES4.parrot3, 2.2);
    await this._wait(3.2);
    if (!this._still('vista')) return;
    this._cinema(false);
    this._endShots(1.0);
    this._setBeat('exit');
    this.things.setEnabled('exit', true);
    c.follow(p);
    this.cam.yaw = UP;
    this._free();
  }

  async _leaveSequence() {
    const { audio, ui } = this.game;
    const p = this.player;
    this._take('leaving');
    ui.showControls(false);
    await p.walkTo(EXIT_X, S.exit.z, { heading: UP });
    if (!this._still('leaving')) return;
    p.playAction('tryDoor', { fade: 0.1 });
    await this._wait(0.6);
    if (!this._still('leaving')) return;
    this._exitTo = 1;
    this.stair.passage?.setSparks(1);
    audio.play('wardrobeOpen', { intensity: 0.9, pitch: 0.8 });
    audio.play('creak', { intensity: 0.6 });
    this._setShots(DOOR_SHOTS);
    this._cinema(true);
    await this._wait(1.2);
    if (!this._still('leaving')) return;
    this._say(LINES4.sign, 3.4, true);
    await this._wait(3.7);
    if (!this._still('leaving')) return;
    this._say(LINES4.forward, 2.2, true);
    await this._wait(2.4);
    if (!this._still('leaving')) return;
    this._complete();
  }

  async _complete() {
    const { ui, audio } = this.game;
    audio.stopMusic({ fade: 2 });
    await ui.fade(1, 1.6);
    if (this._disposed) return;
    this.phase = 'complete';
    ui.showHUD(false);
    ui.setLetterbox(false, 0);
    ui.clearSubtitle();
    audio.play('levelComplete');
    // the end of chapter 2: the figures are those of both its parts, the lift shaft and this staircase
    const total = recordPart(2, 4, { time: this.time, damage: this.health.taken, cleanTasks: Math.max(0, 5 - this._slips), tasks: 5 });
    const secs = Math.round(total.time);
    ui.showLevelComplete({
      chapter: CH.kicker,
      title: CH.title,
      hero: fill('{full}'),
      stats: [
        { label: 'Time', value: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` },
        { label: 'Damage taken', value: String(Math.round(total.damage)) },
        { label: 'Slips', value: String(Math.max(0, total.tasks - total.cleanTasks)) },
      ],
      nextTitle: CHAPTERS[2] ? CHAPTERS[2].title : null,
      onContinue: this.onContinue ? () => this.onContinue() : undefined,
      onReplay: () => (this.onReplayChapter || this.onRestart)?.(null),
      onMenu: () => this.onQuit?.(),
    });
  }

  // ------------------------------------------------------------------------------------------- the rest

  /** The figure, placed by the level (hanging from the chandelier, in the air). */
  _placeRig() {
    const r = this._rig;
    const g = this.hero.group;
    g.position.set(r.x, r.y, r.z);
    g.rotation.y = r.heading;
    g.visible = true;
  }

  _updateHero() {
    const p = this.player;
    const depth = this._rig.on ? 0 : p.waterDepth;
    this.hero.setGroundShadow(this._rig.on ? 0 : 1 - smoothstep(0.05, 0.25, depth), p.position.y - p.groundY);
    if (depth > 0.05) this.hero.setWetLevel(depth);
    // the doors swing as the level asks
    const exit = this.stair.exit;
    if (exit.open !== this._exitTo) {
      const k = Math.abs(exit.open - this._exitTo) < 0.004 ? this._exitTo : exit.open + (this._exitTo - exit.open) * 0.06;
      exit.setOpen(k);
    }
    this._talk = Math.max(0, this._talk - 1 / 60);
    this.parrot.setTalk?.(this._talk > 0 ? 0.6 + 0.4 * Math.sin(this._clock * 22) : 0);
  }

  _updateTom(dt) {
    const c = this.companion;
    const tom = this.tom;
    const p = this.player.position;
    const where = this._tomWhere;
    // the surge has gone past him: he lets go of the banister and comes on after the hero
    if (where === 'rail' && this._warn <= 0 && !this._frontAbove(c.position.x - 1.2) && !(this._break && this._break.stage !== 'done')) {
      this._tomWhere = 'follow';
      c.follow(this.player);
    }
    let tilt = 0;
    const L = this._lift;
    if (L.on && dt > 0) {
      // lifted down off the shoulders: at the clip's switch time his figure leaves the mount for his feet, 0.45 in
      // front of the hero and facing him (dismountShoulders), exactly where the clip has put him
      L.t += dt * LIFT_SPEED;
      if (where === 'shoulders' && L.t >= LIFT_DOWN.switchAt) {
        const h = this.player.heading;
        tom.group.removeFromParent();
        this.room.add(tom.group);
        c.position.set(p.x + Math.sin(h) * LIFT.z, p.y, p.z + Math.cos(h) * LIFT.z);
        c.heading = h + Math.PI;
        this._tomWhere = 'lifted';
      }
    }
    if (where === 'side' || where === 'hugging') {
      // held against the hero's hip (Humanoid 'hugSide': HUG, in the hero's own frame); 'hugging': on the way there
      // from hanging off the hero's hand (the end of the save)
      const h = this.player.heading;
      const cos = Math.cos(h);
      const sin = Math.sin(h);
      c.position.set(p.x + HUG.x * cos + HUG.z * sin, p.y, p.z - HUG.x * sin + HUG.z * cos);
      c.heading = h + HUG.yaw * DEG;
      const s = this._save;
      if (where === 'hugging') {
        s.hug = Math.min(1, s.hug + dt / SAVE.hug);
        const k = smoothstep(0, 1, s.hug);
        c.position.lerpVectors(s.hugFrom, c.position, k);
        c.heading = s.hugHeading + Math.atan2(Math.sin(c.heading - s.hugHeading), Math.cos(c.heading - s.hugHeading)) * k;
        tilt = s.hugTilt * (1 - k);
        if (s.hug >= 1) this._tomWhere = 'side';
      }
    } else if (this._poseTom(dt)) tilt = this._save.tilt;
    else if (where === 'sliding') this._slideStep(dt);
    else if (where === 'climbing' && dt > 0) this._climbStep(dt);
    else if (where === 'rail' && c.mode === 'held') c.position.y = stairWalkAt(c.position.x);
    const near = where === 'follow' && Math.hypot(c.position.x - p.x, c.position.z - p.z) < 2.2 && c.speed < 0.3;
    c.lookAt = near ? this.hero.getBonePosition('head', _b) : null;
    c.update(dt);
    // (laid down the steps: the figure pitched about its origin; sliding off the back: turned as it falls)
    const g = tom.group;
    g.rotation.order = 'YXZ';
    if (where === 'sliding') {
      g.rotation.x = this._slide.pitch;
      g.rotation.z = this._slide.roll;
    } else if (where === 'climbing' && this._climb.on) g.quaternion.copy(this._climb.q);
    else {
      g.rotation.x = tilt;
      g.rotation.z = 0;
    }
    tom.update(dt);
    if (where === 'sliding') this._slideFeet();
    this.torch.intensity = this._fell ? TORCH_DARK : TORCH_LIT;
    this.torch.carry(tom, this.room, null, dt);
    tom.setGroundShadow?.(where === 'follow' || where === 'rail' ? 1 - smoothstep(0.05, 0.25, c.waterDepth) : 0, 0);
  }

  /** The parrot's cage hangs from Tom's left hand (until the bird is let go, and after). */
  _updateProps(dt) {
    const tom = this.tom;
    const m = tom.mount ? tom.mount('handL') : null;
    if (m) {
      m.updateWorldMatrix(true, false);
      m.getWorldPosition(_v);
    } else tom.getBonePosition('handL', _v);
    if (this._cageLoose && this._cageAt) this.parrot.group.position.copy(this._cageAt);
    else {
      this.room.worldToLocal(_v);
      // on the hero's back the boy's hands are round the hero's neck: the cage hangs at his own back, by its ring from
      // his shoulder (and back into his hand as he slides off)
      const back = this._tomWhere === 'back' ? 1 : this._tomWhere === 'sliding' ? 1 - smoothstep(0, 0.5, this._slide.t) : 0;
      const strap = this._strap;
      if (back > 0) {
        tom.getBonePosition('chest', _a);
        this.hero.getBonePosition('chest', _b);
        this.room.worldToLocal(_a);
        this.room.worldToLocal(_b);
        _b.subVectors(_a, _b).setY(0).normalize();
        // the strap: from over his shoulder (the top of his chest) down his back to the cage's ring
        strap.position.copy(_a);
        strap.position.y += 0.1;
        _a.addScaledVector(_b, 0.13);
        _a.y += 0.06;
        _v.lerp(_a, back);
        _b.subVectors(_v, strap.position);
        const len = _b.length();
        if (len > 1e-3) {
          strap.quaternion.setFromUnitVectors(_UPV, _b.divideScalar(len));
          strap.scale.set(1, len, 1);
        }
      }
      strap.visible = back > 0.5;
      this.parrot.group.position.copy(_v);
    }
    this.parrot.update?.(dt, this._clock);
  }

  // ------------------------------------------------------------------------------------------- the picture

  /**
   * A picture of the level's own instead of the chase camera:
   *   'swing'   the chandelier, from the side, across the hall, with a wider lens
   *   'sweep'   the hero at the rail and the boy in the water, from just up the stairs, close on the two hands
   */
  _sideOn(mode = 'swing') {
    const s = this._side;
    if (s.on && s.mode === mode) return;
    s.on = true;
    s.mode = mode;
    s.fresh = true;
    this.cam.enabled = false;
    this.camera.fov = mode === 'swing' ? 66 : CAMERA.fov;
    this.camera.updateProjectionMatrix();
  }

  _sideOff(blend = 0.9) {
    const s = this._side;
    if (!s.on) return;
    s.on = false;
    this.camera.fov = CAMERA.fov;
    this.camera.updateProjectionMatrix();
    this.cam.enabled = true;
    if (blend > 0) this.cam.blendFromCurrent(blend);
    else this.cam.snap();
  }

  _placeSide(dt) {
    const s = this._side;
    const sw = S.swing;
    if (s.mode === 'sweep') {
      // from down the flight, over the middle of it, looking up the stream at the two of them: the hero braced at the
      // rail, his face, his hand on the boy's wrist and the boy's on his forearm, the boy's face turned up in the white
      // water (laid down the steps, his face is turned toward a lens below him)
      const p = this.player.position;
      const w = this._save.wrist;
      const mx = (p.x + w.x) / 2;
      const cx = mx - SAVE_VIEW.back;
      s.toPos.set(cx, Math.max(stairWalkAt(cx) + SAVE_VIEW.up, this.poolLevel + 0.6), SAVE_VIEW.z);
      s.toLook.set(mx + 0.05, stairWalkAt(mx) + SAVE_VIEW.lookUp, (p.z + w.z) / 2);
    } else {
      // from the port side of the hall, level with the ring, square on to the swing; once the chain has parted the
      // lens tips down after the chandelier, to the pool in the hole
      const low = this._fell ? 1 : 0;
      s.toPos.set(sw.x + 0.25, 4.55 - 0.25 * low, -S.halfZ + 0.16);
      s.toLook.set(sw.x + 0.2 + 0.2 * low, 4.2 - 1.1 * low, 0);
    }
    if (s.fresh || !(dt > 0)) {
      s.fresh = false;
      s.pos.copy(s.toPos);
      s.look.copy(s.toLook);
    } else {
      const k = 1 - Math.exp(-4 * dt);
      s.pos.lerp(s.toPos, k);
      s.look.lerp(s.toLook, k);
    }
    const cam = this.camera;
    this.room.updateWorldMatrix(true, false);
    cam.position.copy(_v.copy(s.pos).applyMatrix4(this.room.matrixWorld));
    cam.up.set(0, 1, 0);
    cam.lookAt(_a.copy(s.look).applyMatrix4(this.room.matrixWorld));
    this.game.shake.apply(cam);
    cam.updateMatrixWorld();
  }

  /** The hand's ring, where the mouse is. */
  _updateCursor() {
    const { input, ui } = this.game;
    const p = input.pointer;
    if (!p.inside) {
      ui.setCursor(null);
      return;
    }
    ui.setCursor(p, { state: this._cursorState || 'open' });
  }

  /** Wakes: the current breaking round the legs of whoever stands in the pool, a bow wave ahead of a wader. */
  _wakes(dt) {
    if (!(dt > 0)) return;
    this._wakeT = (this._wakeT || 0) - dt;
    if (this._wakeT > 0) return;
    this._wakeT = 0.2 + 0.1 * this._rng();
    const pool = this.stair.pool;
    const p = this.player;
    const legs = (x, z, depth, vx, vz, k) => {
      if (depth < 0.12 || depth > 1.3) return;
      const sp = Math.hypot(vx, vz);
      pool.kick?.(x + 0.12, z + (this._rng() - 0.5) * 0.2, k * (0.35 + 0.5 * Math.min(1, sp)));
      if (sp > 0.3) this.stair.water.splash(x + (vx / sp) * 0.3, z + (vz / sp) * 0.3, k * (0.2 + 0.25 * Math.min(1, sp)));
    };
    if (!this._rig.on) legs(p.position.x, p.position.z, this.poolLevel - stairWalkAt(p.position.x), p.velocity.x, p.velocity.z, 1);
    const c = this.companion;
    if (this._tomWhere === 'follow' || this._tomWhere === 'rail') legs(c.position.x, c.position.z, this.poolLevel - stairWalkAt(c.position.x), 0, 0, 0.7);
  }

  _onStep(e) {
    const { audio } = this.game;
    const d = e.depth;
    audio.play(d < 0.35 ? 'stepWet' : 'stepWade', { volume: e.running ? 1 : 0.75, pitch: 0.92 + Math.random() * 0.16 });
    const p = this.player.position;
    if (this._rng() < 0.5) this.stair.water.splash(p.x, p.z, 0.25 + Math.min(0.4, d));
  }

  // ------------------------------------------------------------------------------------------- debug

  /** debug.skipTo: put the world at the start of a beat (tests must not depend on walking or fast fingers). */
  _skipTo(beat) {
    if (!BEATS4.includes(beat) || this.phase === 'complete' || this.phase === 'dead') return false;
    const { ui } = this.game;
    ui.hideMash();
    ui.showPrompt(null);
    ui.setMarker(null);
    ui.setLetterbox(false, 0);
    ui.showHUD(true);
    ui.showControls(true);
    this._world(beat);
    this.player.inputEnabled = true;
    this.player.jumpEnabled = true;
    this.things.enabled = true;
    this.cam.enabled = true;
    this.cam.yaw = UP;
    this.cam.snap();
    this._refreshObjectives();
    if (beat === 'foot') this._footStart();
    else if (beat === 'sweep') this._sweepSequence();
    else if (beat === 'break') this._breakStart();
    return true;
  }

  dispose() {
    if (this._disposed) return;
    super.dispose();
    this._offStep?.();
    this._offBlur?.();
    if (this._break && this._break.item) this.stair.disposeDebris(this._break.item);
    if (this._side.on) {
      this.camera.fov = CAMERA.fov;
      this.camera.updateProjectionMatrix();
    }
    this.player.dispose();
    this.cam.dispose();
    this.companion.dispose();
    this.torch.dispose();
    this.tom.group.removeFromParent();
    this.tom.dispose();
    this.hero.dispose();
    this.parrot.group.removeFromParent();
    this.parrot.dispose?.();
    this._strap.removeFromParent();
    this._strap.geometry.dispose();
    this._strap.material.dispose();
    this.stair.dispose();
  }
}
