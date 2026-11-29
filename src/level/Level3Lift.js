// =====================================================================================================
// Level3Lift - Part 3, "The Lift Shaft" (the first part of chapter 2, "Someone Inside"): the dark lobby at the top
// of the aft stairs, the banging in the lift shaft, the boy in the car stuck two decks down with the sea pouring in
// on it, the fire axe, the climb down the shaft, the boy (and a parrot) hauled out through the roof, the brake
// knocked off, the ride up the shaft on the car's roof, the jam, the fall, the jump for the lobby, and the doors
// chalked WATER BEYOND.
// (Rewritten on 28 Nov 2026. The first Part 3 wound the car up with a crank.)
//
// CONTRACT (used by states/Level3State.js and the tests):
//   new Level3Lift(game)
//   async build()                     the set, the hero, Tom and his torch, the parrot, the axe, the camera
//   scene, camera
//   start({ checkpoint, carry })      begin the part, or take it up again at 'climb' | 'brake' | 'lobby'
//   update(dt)
//   phase: 'roam' | 'gate' | 'case' | 'lock' | 'mount' | 'climb' | 'hatch' | 'cage' | 'boy' | 'talk' | 'brake' |
//          'ride' | 'land' | 'doors' | 'bolt' | 'burst' | 'leaving' | 'complete' | 'dead'
//   beat: one of script3.js BEATS3
//   time: number                      seconds of gameplay so far
//   onRestart(checkpoint | null), onQuit, onNextPart     set by the state. onNextPart: the chapter runs straight on
//                                     into Part 4; without it the part ends on a results screen of its own
//   room, lobby, hero, player, cam, tom (Humanoid), companion, torch, parrot, axe     the pieces, for the tests
//   health, things, task
//   shaftLevel, wellLevel, carY       the two waters and the car's floor (lobby-local y)
//   debug: { info(), teleport(x, z, heading), skipTo(beat), winTask(), setWater(shaft | null, well?),
//            point(x, y, z) (put the mouse on a point of the set), pointHold(index), holds(),
//            timeScale(k) (the level's own time: 0 freezes the picture), freezeAt(t) (freeze when the leap is t s old,
//            for frame-by-frame stills), leap() (where the two are in it) }
//   dispose()
// Objective ids in the HUD list: 'shaft', 'axe', 'climb', 'out', 'brake', 'ride', 'doors'.
//
// HOW IT RUNS (docs/story.md, Part 3; data in script3.js). All positions are LOBBY-LOCAL (+X the bow, +Z starboard).
//   roam     the player walks the hero. What F does depends on the beat (the gate, the axe's case, the gate again,
//            the doors).
//   lock     StrikeTask: the mouse aims, the button winds the axe up, letting go lands it on the gate's interlock.
//   climb    ReachTask: click the next hold down the ladder. Tom's torch follows the hand; a rusted hold breaks; when
//            the sea through C deck's gate swells, hold the button and cling.
//   cage, boy   GripTask: put the hand on what the boy holds up through the hatch, hold the button, haul.
//   brake    StrikeTask again, on the car's safety brake, between swells of the pour.
//   ride     CueTask: Shift (hold on, the pour), F (grab Tom), S (duck, the joist), then, after the jam and the rope,
//            Space as the falling roof passes B deck's gate.
//   land     THE LEAP (28 Nov 2026, rebuilt at the owner's word: "make the jumping perfectly logical"): crouched side
//            by side at the roof's edge, both push off with their legs (she shoves the boy out ahead), each follows
//            one ballistic arc forward and down through the gate, she lands on her hands and slides on her front, he
//            rolls over his shoulder, the cage flies from his fist and rolls away; the sea comes out with them
//            (lobby.water.gush); the flight is in slow motion. _leapStart / _updateLeap / _afterLeap.
//   bolt     GripTask on the staircase doors' bolt; then the water behind them, and Shift.
//   burst    the doors go; the lobby floods to FLOOD.level (0.45 m, the depth Part 4 begins with at these doors) and
//            stays so, the sea still streaming in through the doorway. She turns from the wall to the doorway, the boy
//            wades round in front of her and she lifts him on to her shoulders (liftChild / mountShoulders).
//   roam (_carrying)   the player wades through the doorway with him on the shoulders, into the flooded vestibule
//            (the flooded staircase hall seen beyond it); past the doorway: leaving, then the next part.
// In the shaft the hero is not walked by the PlayerController: the level places the figure itself (`_rig`), and the
// picture is a cut-away from outside the well's bow wall (`_side`).
// THE WATER NEVER WAITS: the well under the car fills (the part is lost when it reaches Tom's chest while he is in
// it), and the sea comes up the stairwell behind the lobby.
// =====================================================================================================

import * as THREE from 'three';
import { CAMERA, CHAPTERS, LOBBY, PARTS } from '../config.js';
import { applyAttitude } from '../core/attitude.js';
import { DEG, clamp, damp, lerp, smoothstep } from '../core/mathx.js';
import { fill, getProfile } from '../core/profile.js';
import { recordPart, retryHealth, saveCheckpoint } from '../core/progress.js';
import { Lobby } from '../world/lobby/Lobby.js';
import { Parrot } from '../world/props/Parrot.js';
import { FireAxe } from '../world/props/FireAxe.js';
import { Humanoid } from '../characters/Humanoid.js';
import { AXE, HUG, LADDER, LEAP, LIFT, RIDE as RIDE_SPOT, TUMBLE } from '../characters/clips.js';
import { PlayerController } from '../player/PlayerController.js';
import { ThirdPersonCamera } from '../player/ThirdPersonCamera.js';
import { CueTask, GripTask, ReachTask, StrikeTask, readInput } from '../tasks/index.js';
import { PartBase } from './PartBase.js';
import { Companion } from './Companion.js';
import { Torch } from './Torch.js';
import { BEATS3, BOLT, BRAKE, BURST, CLIMB, FLOOD, GAME_OVER3, HATCH, HINTS3, LINES3, LOCK, OBJECTIVES3, PARROT, RIDE, SHAFT, TOM, WELL } from './script3.js';

const CH = CHAPTERS[1]; // chapter 2
const PART = PARTS[2]; // part 3
const A = LOBBY.anchors;
const SH = LOBBY.shaft;
const HZ = LOBBY.halfZ;
const HX = LOBBY.halfX;
const LX = LOBBY.lift.x;
const CAR_H = LOBBY.lift.cageHeight;
const CAR_Z = HZ + 0.1 + 0.6; // the middle of the car (world/lobby/layout.js: cageZ)
const STUCK = -LOBBY.lift.stuckBelow;
const SCRIPTED = ['gate', 'case', 'mount', 'hatch', 'talk', 'land', 'doors', 'burst'];
const TASKS = ['lock', 'climb', 'cage', 'boy', 'brake', 'ride', 'bolt'];
const PLAYING = new Set(['roam', ...SCRIPTED, ...TASKS]);
const PAUSABLE = PLAYING;
const MUSIC = { arrive: 0.15, gate: 0.3, axe: 0.35, lock: 0.45, climb: 0.6, hatch: 0.7, brake: 0.8, ride: 1, lobby: 0.4, doors: 0.6 };
const at = (beat) => BEATS3.indexOf(beat);
const DEEP = 0.5; // m of water over the lobby floor at which the danger begins to show
const TORCH_CAR = 60; // the torch shining up the shaft from the car...
const TORCH_HAND = 20; // ...and carried at Tom's side
const HAND_Y = LADDER.hand; // the hands' rung above the feet on the ladder (Humanoid 'ladder')
const BODY_OFF = LADDER.z; // the ladder's plane in front of the figure's origin
const BOW = Math.PI / 2;
const REACH_DOWN = 0.46; // how far below the roof the kneeling hero's hand goes (Humanoid 'kneelReach')
const AXE_SHIFT = 0.52 - AXE.head; // the prop's fist is a third of the way up its haft; the clips hold it nearer the head

// The ride's timeline, worked out from RIDE: the car's floor climbs from STUCK to SH.jam, hangs, then falls.
const UP = (() => {
  const dist = SH.jam - STUCK;
  const tAcc = RIDE.speed / RIDE.accel;
  const dAcc = 0.5 * RIDE.accel * tAcc * tAcc;
  const jam = dAcc >= dist ? Math.sqrt((2 * dist) / RIDE.accel) : tAcc + (dist - dAcc) / RIDE.speed;
  /** Seconds into the ride at which the car's floor has risen `d` metres. */
  const timeAt = (d) => (d <= dAcc ? Math.sqrt((2 * Math.max(0, d)) / RIDE.accel) : tAcc + (d - dAcc) / RIDE.speed);
  const part = jam + RIDE.hang;
  /** Seconds after the rope parts at which the ROOF is `h` metres over the lobby floor. */
  const fallTo = (h) => Math.sqrt((2 * (SH.jam + CAR_H - h)) / RIDE.drop);
  const jumpFrom = part + fallTo(RIDE.jump[0]);
  const jumpTo = part + fallTo(RIDE.jump[1]);
  return { dist, tAcc, dAcc, jam, timeAt, part, jumpFrom, jumpTo, end: jumpTo + 0.2 };
})();
// the roof enters the pour when the car's roof reaches C deck's sill, and is through it at the top of the gush
const POUR_IN = UP.timeAt(SH.cGate.y0 - (STUCK + CAR_H));
const POUR_OUT = UP.timeAt(-1.2 - (STUCK + CAR_H));
export const RIDE_CUES = [
  { id: 'pour', at: POUR_IN - 0.05, key: 'Shift', hold: true, warn: 1.0, window: POUR_OUT - POUR_IN + 0.1, early: 0.3 },
  { id: 'tom', at: POUR_OUT + 0.4, key: 'F', warn: 0.4, window: 0.55, early: 0.3 },
  { id: 'joist', at: UP.jam - 0.55, key: 'S', hold: true, warn: 0.5, window: 0.65, early: 0.3 },
  { id: 'jump', at: UP.jumpFrom, key: 'Space', warn: 1.0, window: UP.jumpTo - UP.jumpFrom, early: 0.3, fatal: true },
];
export const RIDE_TIMES = UP;

// Composed shots (lobby-local, see shots.js).
const GATE_SHOTS = [
  // from inside the well, below the gate, looking up at the hero's face behind the lattice as the light from far
  // below climbs the shaft and finds it
  { start: 0, end: 5.2, from: { pos: [1.0, -1.35, HZ + 1.5], look: [0.62, 1.25, HZ] }, to: { pos: [0.92, -0.95, HZ + 1.4], look: [0.62, 1.35, HZ] } },
  // the well in section, craning down it: from the gate where the hero stands, past the sea coming through C
  // deck's gate, to the car far below with the boy's light in it and the black water under it
  { start: 5.2, end: 11.4, from: { pos: [SH.view.x - 1.5, 0.9, SH.view.z + 0.1], look: [0.8, 0.5, 3.75] }, to: { pos: [SH.view.x - 1.5, -4.3, SH.view.z + 0.1], look: [0.8, -4.7, 3.75] } },
  { start: 11.4, end: 30, from: { pos: [SH.view.x - 1.5, -4.3, SH.view.z + 0.1], look: [0.8, -4.7, 3.75] }, to: { pos: [SH.view.x - 1.7, -4.5, SH.view.z + 0.1], look: [0.8, -4.8, 3.75] } },
];
const CHALK_SHOTS = [
  { start: 0, end: 30, from: { pos: [1.5, 1.5, -0.55], look: [HX, 1.35, 0.05] }, to: { pos: [2.0, 1.45, -0.4], look: [HX, 1.3, 0.05] } },
];
const BURST_SHOTS = [
  // the two against the port wall, the doors beyond them: from high in the aft starboard part of the lobby, out of the
  // water's way (the wall of water runs in along the floor under the lens and spends itself before the aft wall)
  { start: 0, end: 30, from: { pos: [-1.6, 2.15, 1.9], look: [2.6, 0.7, -1.2] }, to: { pos: [-1.75, 2.2, 2.0], look: [2.5, 0.6, -1.1] } },
];
const LEAP_SHOTS = [
  // the leap, in one look: standing back across the lobby, a little to port of the gate's line and a little above the
  // two, looking at B deck's gate: its frame, the black well behind it with the car's roof dropping past the sill, the
  // two side by side coming out of it and down toward the lens with the water, the carpet they land on
  { start: 0, end: 30, from: { pos: [-0.8, 1.62, -0.55], look: [0.66, 0.68, 2.55] }, to: { pos: [-0.85, 1.6, -0.65], look: [0.66, 0.62, 2.45] } },
];
/** From the push on (shot time 0 = the push): held while they come out, then back and down to take in the landing. */
const LEAP_OUT_SHOTS = [
  { start: 0, end: 0.55, from: { pos: [-0.85, 1.6, -0.65], look: [0.66, 0.62, 2.45] }, to: { pos: [-0.88, 1.59, -0.7], look: [0.66, 0.58, 2.35] } },
  { start: 0.55, end: 2.6, from: { pos: [-0.88, 1.59, -0.7], look: [0.66, 0.58, 2.35] }, to: { pos: [-1.55, 1.35, -1.6], look: [0.6, 0.42, 1.45] } },
  { start: 2.6, end: 30, from: { pos: [-1.55, 1.35, -1.6], look: [0.6, 0.42, 1.45] }, to: { pos: [-1.62, 1.32, -1.7], look: [0.58, 0.44, 1.4] } },
];
/** The boy going up on to the shoulders, close and side-on (the two at the port wall by the doors, facing the bow). */
const LIFT_SHOTS = [
  { start: 0, end: 30, from: { pos: [2.15, 1.42, -0.85], look: [3.55, 1.3, -2.55] }, to: { pos: [2.05, 1.5, -0.8], look: [3.55, 1.45, -2.55] } },
];
/**
 * The first steps of the wade with the boy on the shoulders, under the player's keys: a placed camera out in the room
 * (aft and to starboard, high), so the two are whole and solid in the frame by the wall and the doorway is in view;
 * the play camera takes over once they are out in front of the doors, where there is room behind them.
 */
const WADE_SHOTS = [
  { start: 0, end: 60, from: { pos: [0.1, 1.95, 1.5], look: [3.0, 0.95, -0.9] }, to: { pos: [0.3, 1.95, 1.3], look: [3.3, 0.95, -0.6] } },
];
/** Where the two crouch at the roof's lobby-side edge (lobby-local hips x, z; both face the gate, -Z). */
const JUMP = { hero: { x: LX + 0.26, z: CAR_Z - 0.4 }, tom: { x: LX - 0.24, z: CAR_Z - 0.5 } };
/** The picture's speed while they are in the air. */
const LEAP_SLOW = 0.45;
const _UP = new THREE.Vector3(0, 1, 0);

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _ndc = new THREE.Vector2();
const _px = { x: 0, y: 0, onScreen: false };
const AXE_LEANING = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(new THREE.Vector3(-Math.cos(0.2), Math.sin(0.2), 0), new THREE.Vector3(-Math.sin(0.2), -Math.cos(0.2), 0), new THREE.Vector3(0, 0, 1)),
);
const _spots = [];
for (let i = 0; i < 8; i++) _spots.push({ x: 0, y: 0, state: 'near' });

export class Level3Lift extends PartBase {
  constructor(game) {
    super(game);
    this.PLAYING = PLAYING;
    this.PAUSABLE = PAUSABLE;
    this.scene.background = new THREE.Color(0x020304);
    this.scene.fog = new THREE.FogExp2(0x040506, 0.05);
    this.beat = 'arrive';
    this.shaftLevel = SHAFT.start;
    this.wellLevel = WELL.start;
    this.carY = STUCK;
    this.lockTask = new StrikeTask(LOCK);
    this.brakeTask = new StrikeTask(BRAKE);
    this.cageTask = new GripTask(HATCH.cage);
    this.tomTask = new GripTask(HATCH.tom);
    this.boltTask = new GripTask(BOLT);
    this.rideTask = new CueTask({ duration: UP.end, cues: RIDE_CUES });
    this.climbTask = null; // built from the set's holds in build()

    this._lost = 'shaft';
    this._heldShaft = null;
    this._bang = 1.4; // seconds to the next bang in the shaft
    this._gate = 0;
    this._gateTo = 0;
    this._flood = 0; // what the doors let in (m over the floor), on top of the well
    this._floodTo = 0;
    this._lurch = 0;
    this._tomWhere = 'car'; // 'car' | 'roof' | 'hand' | 'follow' | 'side' | 'shoulders'
    this._axeWhere = 'case'; // 'case' | 'hand' | 'back'
    this._cageWhere = 'tom'; // 'tom' (in his hand) | 'hand' (the hero's) | 'roof' | 'floor'
    this._rig = { on: false, x: 0, y: 0, z: 0, heading: 0, ride: false };
    this._side = { on: false, fresh: true, pos: new THREE.Vector3(), look: new THREE.Vector3(), toPos: new THREE.Vector3(), toLook: new THREE.Vector3(), lambda: 4 };
    this._torchAim = new THREE.Vector3(LX, 3, CAR_Z);
    this._torchTo = new THREE.Vector3().copy(this._torchAim);
    this._torchPos = new THREE.Vector3();
    this._handL = new THREE.Vector3();
    this._handR = new THREE.Vector3();
    this._footL = new THREE.Vector3();
    this._footR = new THREE.Vector3();
    this._reach = new THREE.Vector3(); // where the reaching hand is (lobby-local)
    this._grab = new THREE.Vector3(); // what it is reaching for (lobby-local)
    this._climb = { y: 0, lead: 'R', trail: 0, prev: 0, shake: 0 };
    this._ride = { jammed: false, parted: false, frays: 0, leapt: false, crashed: false, fallV: 0, slide: 0 };
    this._ray = new THREE.Raycaster();
    this._talk = 0; // seconds the parrot's beak still moves
    this._strike = 0; // seconds of the blow's follow-through still to run
    this._holds = [];
    // the leap (_leapStart / _updateLeap): one record per figure, the cage once it is free, the picture's speed
    const body = () => ({ phase: 'still', t: 0, x0: 0, z0: 0, spec: LEAP, figure: null, tau: 0, tauF: 0.3, vh: 0, landed: false, hips: new THREE.Vector3(), pos: new THREE.Vector3(), v: new THREE.Vector3(), p1: new THREE.Vector3() });
    this._leap = { on: false, t: 0, rideTime: 0, slowTo: 1, after: false, hero: body(), tom: body() };
    this._cageBody = { c: new THREE.Vector3(), v: new THREE.Vector3(), axis: new THREE.Vector3(1, 0, 0), air: 0, roll: 0, down: false };
    this._cageQ = new THREE.Quaternion();
    this._lookTom = new THREE.Vector3();
    this._lookHero = new THREE.Vector3();
    this._slow = 1; // the slow motion (eased toward _leap.slowTo)
    this._timeK = 1; // debug: the level's time scale (0 freezes the picture for a still)
    this._freezeAt = null;

    this.debug = {
      /** Tests and stills: the level's time scale (0 = frozen); freezeAt(t): freeze when the leap is t s old. */
      timeScale: (k) => {
        const v = Number(k);
        if (Number.isFinite(v)) this._timeK = clamp(v, 0, 4);
        return this._timeK;
      },
      freezeAt: (t) => {
        const v = Number(t);
        this._freezeAt = Number.isFinite(v) ? v : null;
        this._timeK = 1;
        return this._freezeAt;
      },
      leap: () => {
        const L = this._leap;
        const f = (b) => ({ phase: b.phase, t: b.t, hips: b.hips.toArray(), pos: b.pos.toArray(), v: b.v.toArray(), tauF: b.tauF });
        return { on: L.on, t: L.t, hero: f(L.hero), tom: f(L.tom), cage: this._cageWhere, roof: this.lobby.lift.roofY, slow: this._slow };
      },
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
      setWater: (shaft, well) => {
        this._heldShaft = shaft === null || shaft === undefined ? null : Number(shaft);
        if (this._heldShaft !== null) this.shaftLevel = this._heldShaft;
        if (well !== undefined && well !== null) this.wellLevel = Number(well);
      },
      /** Put the mouse on a point of the set (tests, autopilots). */
      point: (x, y, z) => {
        this._project(x, y, z, _px);
        this.game.input.simulatePointer(_px.x, _px.y);
        return { x: _px.x, y: _px.y, onScreen: _px.onScreen };
      },
      pointHold: (index) => {
        const h = this._holds[index];
        return h ? this.debug.point(h.x, h.y, h.z) : null;
      },
      /**
       * Where something is on the screen now ({ x, y } in CSS px), for a real mouse to be moved to (browser tests):
       * 'lock' | 'brake' | 'bolt' | 'grab' (what is held up under the hatch) | 'hold' (the next sound hold in reach).
       */
      screen: (what) => {
        const lift = this.lobby.lift;
        if (what === 'hold') {
          const t = this.climbTask;
          let pick = null;
          for (let i = t.at + 1; i < this._holds.length; i++) if (t.canReach(this._holds[i].id) && this._holds[i].ok) pick = this._holds[i];
          if (!pick) return null;
          _c.set(pick.x, pick.y, pick.z);
        } else if (what === 'grab') _c.copy(this._grab);
        else this._local(what === 'lock' ? lift.lock.anchor : what === 'brake' ? lift.brake.anchor : this.lobby.exit.bolt.anchor, _c);
        this._project(_c.x, _c.y, _c.z, _px);
        return { x: _px.x, y: _px.y, onScreen: _px.onScreen };
      },
      holds: () => this._holds.map((h) => ({ id: h.id, ok: h.ok, x: h.x, y: h.y, z: h.z })),
      info: () => ({
        phase: this.phase,
        beat: this.beat,
        time: this.time,
        x: this.player.position.x,
        z: this.player.position.z,
        heading: this.player.heading,
        task: this.task ? this.task.progress : 0,
        health: this.health.value,
        shaft: this.shaftLevel,
        well: this.wellLevel,
        flood: this._flood,
        car: this.carY,
        gate: this._gate,
        rigged: this._rig.on,
        hero: { x: this.hero.group.position.x, y: this.hero.group.position.y, z: this.hero.group.position.z },
        climb: this.climbTask ? this.climbTask.at : 0,
        tomWhere: this._tomWhere,
        axe: this._axeWhere,
        cage: this._cageWhere,
        tom: { x: this.companion.position.x, z: this.companion.position.z, mode: this.companion.mode },
        torch: this.torch.on,
        ride: this.rideTask.time,
        results: { ...this.rideTask.results },
      }),
    };
  }

  get setGroup() {
    return this.lobby.group;
  }

  get gameOver() {
    return { title: 'Lost with the Meridian', reason: GAME_OVER3[this._lost] || GAME_OVER3.shaft };
  }

  async build() {
    const game = this.game;
    this.room = new THREE.Group();
    this.room.name = 'RoomRoot';
    this.scene.add(this.room);
    this.lobby = new Lobby(game);
    this.room.add(this.lobby.group);
    const air = this.lobby.atmosphere;
    if (air) {
      this.scene.fog = new THREE.FogExp2(air.fog.color, air.fog.density);
      this.scene.background = new THREE.Color(air.background);
    }
    applyAttitude(this.room, LOBBY.listDeg * DEG, LOBBY.trimDeg * DEG);

    this.hero = new Humanoid({ preset: 'hero', female: getProfile().gender === 'f' });
    this.hero.setLifebelt(true);
    this.hero.setWet(1);
    this.hero.setWetLevel(1.3); // out of the corridor, soaked to the chest
    this.room.add(this.hero.group);
    this.player = new PlayerController(game, { humanoid: this.hero, collision: this.lobby.collision });
    this.cam = new ThirdPersonCamera(game, { camera: this.camera, collision: this.lobby.collision, room: this.room, fadeTarget: this.hero.group, maxY: LOBBY.height - 0.1 });
    this.cam.follow(this.player);
    // a breath of cold light on the hero in the well, so the figure never goes to a black shape (never toggled)
    this.heroLight = new THREE.PointLight(0x8fa6c8, 0, 4.5, 1.6);
    this.room.add(this.heroLight);
    // ...and a wider one on the well itself whenever the picture is inside it: the torch is a beam, and without
    // this the steel, the ladder and the falling water are a black frame round one bright spot
    this.shaftLight = new THREE.PointLight(0x9db6dc, 0, 11, 1.1);
    this.room.add(this.shaftLight);

    // Tom, in the car, his torch, and the parrot that was in the lift when he got in
    this.tom = new Humanoid({ preset: 'boy' });
    this.companion = new Companion(game, { humanoid: this.tom, collision: this.lobby.collision });
    this.companion.target = this.player;
    this.torch = new Torch({ shadows: true });
    this.room.add(this.torch.group);
    this.parrot = new Parrot();
    this.room.add(this.parrot.group);
    if (this.parrot.flight) this.room.add(this.parrot.flight);
    this.axe = new FireAxe();
    this.axe.group.visible = false;
    this.room.add(this.axe.group);

    // the holds of the climb: from the first rung in reach of the gate down to the car's roof
    const roofY = STUCK + CAR_H;
    const all = this.lobby.shaft.holds.filter((h) => h.y <= 1.62 && h.y >= roofY + 1.42);
    this._holds = all.map((h) => ({ id: h.id, ok: h.ok !== false, x: h.x, y: h.y, z: h.z, kind: h.kind }));
    // the last move is off the ladder on to the roof, by the crosshead's post
    this._holds.push({ id: 'roof', ok: true, x: LX + 0.62, y: roofY + 1.3, z: CAR_Z, kind: 'car' });
    this.climbTask = new ReachTask({ holds: this._holds, reach: CLIMB.reach, minInterval: CLIMB.minInterval, recover: CLIMB.recover, cling: CLIMB.cling });

    this._offStep = this.player.on('step', (e) => this._onStep(e));
    this._offBlur = game.events.on('blur', () => {
      if (!this._disposed && !game.paused && !game.ui.modal && PLAYING.has(this.phase)) this._pause();
    });
    this._setupThings();
    game.setBloom({ strength: 0.5, radius: 0.55, threshold: 0.8 });
  }

  start({ checkpoint = null, carry = false } = {}) {
    const { audio, ui } = this.game;
    this._carry = carry;
    audio.setAmbience('cabinCalm', { fade: 1.5 });
    audio.playMusic('tension', { fade: 3 });
    ui.setLetterbox(false, 0);
    const beat = checkpoint && BEATS3.includes(checkpoint) ? checkpoint : 'arrive';
    this._world(beat);
    if (checkpoint) this.health.restore(retryHealth());
    this.cam.yaw = this.player.heading;
    this.cam.snap();
    this._beginPlay(!checkpoint);
    if (beat === 'climb') this._after(0.4, () => this._mountSequence());
    else if (beat === 'brake') this._after(0.4, () => this._brakeStart());
  }

  // ------------------------------------------------------------------------------------------- the world

  /** Put the world in the state it has at the start of a beat. */
  _world(beat) {
    const lobby = this.lobby;
    const lift = lobby.lift;
    const i = at(beat);
    this.beat = beat;
    this.phase = 'roam';
    this.task = null;
    this._hand(false);
    this._endShots(0);
    this._side.on = false;
    this._forget();
    this._hush();
    this._bang = 1.4;
    this._lurch = 0;
    this.game.ui.hideMash();
    this._ride.jammed = this._ride.parted = this._ride.leapt = this._ride.crashed = this._ride.jumpAsked = false;
    this._leap.on = false;
    this._carrying = false;
    this.cam.distance = CAMERA.distance;
    this.cam.targetHeight = CAMERA.targetHeight;
    this._leap.slowTo = 1;
    this._slow = 1;
    this.parrot.group.quaternion.identity();
    this._ride.frays = 0;
    this._ride.fallV = 0;
    this._ride.slide = 0;

    // the axe and its case
    if (i >= at('lock') && !lobby.axeCase.broken) lobby.axeCase.break();
    if (lobby.axeCase.axe) lobby.axeCase.axe.visible = i < at('lock');
    this._axeWhere = i < at('lock') ? 'case' : i === at('lock') || i === at('brake') ? 'hand' : 'back';
    // the gate and its lock
    if (i >= at('climb')) while (!lift.lock.broken) lift.lock.hit();
    this._gate = this._gateTo = i >= at('climb') ? 1 : 0;
    lift.setGate(this._gate);
    // the car, its hatch, its brake, its rope
    const gone = i >= at('lobby');
    this.carY = gone ? LOBBY.lift.shaftBottom + 0.15 : STUCK;
    lift.setY(this.carY);
    lift.hatch.setOpen(0);
    if (i >= at('ride')) while (!lift.brake.released) lift.brake.hit();
    if (gone) lift.rope.part();
    // (once they are working on the roof the sea comes through C deck's gate in swells, thin between them)
    lobby.shaft.pour.setFlow(i >= at('hatch') ? 0.12 : 1);
    lobby.shaft.topPour.setFlow(0);
    // the doors
    lobby.exit.setOpen?.(0);
    lobby.exit.setLeak(0.55);
    lobby.exit.bolt.setDrawn(0);
    this._flood = this._floodTo = 0;
    // the waters: later beats begin with what a brisk player would have left them
    this._heldShaft = null;
    this.shaftLevel = SHAFT.start + [0, 0.1, 0.2, 0.3, 0.4, 0.62, 0.74, 0.8, 0.8, 0.8][Math.max(0, i)];
    this.wellLevel = WELL.start + [0, 0.1, 0.2, 0.3, 0.4, 0.6, 0.72, 0.8, 0.9, 1.4][Math.max(0, i)];

    // Tom, the parrot, the torch
    const tom = this.tom;
    const c = this.companion;
    tom.setHandTarget?.('R', null);
    tom.setArmPose?.(null);
    tom.group.removeFromParent();
    this._tomWhere = i < at('brake') ? 'car' : i < at('lobby') ? 'roof' : 'follow';
    this._cageWhere = i < at('brake') ? 'tom' : i < at('lobby') ? 'roof' : 'tom';
    if (this._tomWhere === 'car') {
      lift.cage.add(tom.group);
      c.hold('idle');
      c.position.set(0.1, 0, 0.05);
      c.heading = Math.PI / 2; // facing the ladder's side
    } else if (this._tomWhere === 'roof') {
      this.room.add(tom.group);
      c.hold(this._clip(tom, 'crouch', 'idle'));
    } else {
      this.room.add(tom.group);
      c.teleport(A.landStand.x + 0.7, A.landStand.z - 0.2, Math.PI);
      c.follow(this.player);
    }
    if (this._cageWhere === 'tom') tom.setArmPose?.('carryCage');
    this.torch.setOn(i >= at('gate') ? 1 : 0.4, true);
    this._torchTo.set(LX, 3, CAR_Z);
    this._torchAim.copy(this._torchTo);

    // the hero
    const hero = this.hero;
    hero.setHandTarget?.('L', null);
    hero.setHandTarget?.('R', null);
    hero.setFootTarget?.('L', null);
    hero.setFootTarget?.('R', null);
    hero.setArmPose?.(this._axeWhere === 'hand' ? 'axeCarry' : null);
    hero.setLookTarget(null);
    this.player.clearAction({ fade: 0 });
    this._rig.on = false;
    const where = {
      arrive: [A.start.x, A.start.z, A.start.ry],
      gate: [A.gateStand.x - 0.2, A.gateStand.z - 0.9, 0],
      axe: [A.gateStand.x - 0.3, A.gateStand.z - 0.8, Math.PI],
      lock: [A.axeStand.x, A.axeStand.z + 0.4, 0],
      climb: [A.ladderTop.x, A.ladderTop.z, A.ladderTop.ry],
      hatch: [A.ladderTop.x, A.ladderTop.z, A.ladderTop.ry],
      brake: [A.ladderTop.x, A.ladderTop.z, A.ladderTop.ry],
      ride: [A.ladderTop.x, A.ladderTop.z, A.ladderTop.ry],
      lobby: [A.landStand.x, A.landStand.z, A.landStand.ry],
      doors: [A.exitStand.x - 0.6, A.exitStand.z, Math.PI / 2],
    }[beat];
    this.player.teleport(where[0], where[1], where[2]);
    if (beat === 'hatch' || beat === 'brake' || beat === 'ride') {
      // on the car's roof
      const s = this._roofSpots();
      const spot = beat === 'hatch' ? s.kneel : s.strike;
      this._rigTo(spot.x, 0, spot.z, spot.heading, true);
      hero.play(beat === 'hatch' ? this._clip(hero, 'kneelReach', 'crouch') : this._clip(hero, 'axeReady', 'idle'), { fade: 0 });
      this.climbTask.reset();
      this.climbTask.startAt(this._holds.length - 1);
      this._sideOn(true);
    } else this.climbTask.reset();
    this.things.setEnabled('gate', beat === 'arrive' || beat === 'gate');
    this.things.setEnabled('case', beat === 'axe');
    this.things.setEnabled('lock', beat === 'lock');
    this.things.setEnabled('exit', beat === 'lobby' || beat === 'doors');
    this._applyWorld(0);
    this._updateProps(0);
  }

  _beginPlay(first) {
    const { ui } = this.game;
    const p = this.player;
    p.inputEnabled = !this._rig.on;
    p.jumpEnabled = !this._rig.on;
    p.resetStats();
    this.cam.enabled = true;
    this.things.enabled = true;
    ui.showHUD(true);
    ui.showControls(true);
    ui.setHealth(this.health.fraction);
    this._refreshObjectives();
    if (first) ui.showCard({ kicker: CH.kicker, title: CH.title, subtitle: PART.title, duration: 4.6, position: 'lower' });
  }

  /** A clip by name if this build of the figures has it, else the fallback. */
  _clip(figure, name, fallback) {
    return figure.clips.includes(name) ? name : fallback;
  }

  /** Where people are on the car's roof (lobby-local x, z; heading), from where the set put the hatch and the brake. */
  _roofSpots() {
    const lift = this.lobby.lift;
    const hx = LX + (lift.hatch.x ?? 0);
    const hz = CAR_Z + (lift.hatch.z ?? -0.3);
    const half = (lift.hatch.size ?? 0.6) / 2;
    this._local(lift.brake.anchor, _c);
    // striking: 0.75 m from the brake, on the starboard half of the roof, turned to it
    const sx = clamp(_c.x - 0.66, LX - 0.4, LX + 0.4);
    const sz = CAR_Z + 0.34;
    const brace = { x: LX + 0.22, z: CAR_Z + 0.34, heading: Math.PI * 0.75 };
    const jump = { x: LX - 0.1, z: CAR_Z - 0.3, heading: Math.PI };
    const s = this._spots || (this._spots = { tom: { x: 0, z: 0, heading: 0 }, tomJump: { x: 0, z: 0, heading: 0 } });
    // the boy crouches beside the braced hero (Humanoid 'rideBrace'), and is held against the hero's hip for the jump
    this._beside(brace.x, brace.z, brace.heading, RIDE_SPOT.x, RIDE_SPOT.z, s.tom);
    s.tom.heading = brace.heading;
    this._beside(jump.x, jump.z, jump.heading, HUG.x, HUG.z, s.tomJump);
    s.tomJump.heading = jump.heading + HUG.yaw * DEG;
    return {
      hatch: { x: hx, z: hz, half },
      // kneeling at the hatch's starboard edge, facing the lobby (the hole in front, on the figure's +Z side)
      kneel: { x: hx, z: hz + half, heading: Math.PI },
      strike: { x: sx, z: sz, heading: Math.atan2(_c.x - sx, _c.z - sz) },
      brace,
      // the two of them at the lobby-side edge, ready to jump for the gate
      jump,
      tom: s.tom,
      tomJump: s.tomJump,
      cage: { x: LX + 0.44, z: CAR_Z + 0.44 },
    };
  }

  /** WORLD position of an Object3D of the set, as a lobby-local point. */
  _local(object, out) {
    object.getWorldPosition(out);
    return this.room.worldToLocal(out);
  }

  /** A point given in a figure's own frame (x to its left, z ahead of it) as lobby-local x, z. */
  _beside(x, z, heading, lx, lz, out) {
    const c = Math.cos(heading);
    const s = Math.sin(heading);
    out.x = x + lx * c + lz * s;
    out.z = z - lx * s + lz * c;
    return out;
  }

  _rigTo(x, y, z, heading, ride = false) {
    const r = this._rig;
    r.on = true;
    r.x = x;
    r.y = y;
    r.z = z;
    r.heading = heading;
    r.ride = ride;
    this.player.inputEnabled = false;
    this.player.jumpEnabled = false;
  }

  /** Hand the hero back to the PlayerController, standing at x, z. */
  _unrig(x, z, heading) {
    const hero = this.hero;
    this._rig.on = false;
    hero.setHandTarget?.('L', null);
    hero.setHandTarget?.('R', null);
    hero.setFootTarget?.('L', null);
    hero.setFootTarget?.('R', null);
    this.player.teleport(x, z, heading);
    this.player.clearAction({ fade: 0.2 });
    hero.play('idle', { fade: 0.2 });
  }

  // ------------------------------------------------------------------------------------------- frame

  update(dt) {
    // the slow motion of the leap, and the debug time scale / freeze (everything of the level runs on the scaled dt)
    if (dt > 0 && !this.game.paused) this._slow = damp(this._slow, this._leap.on ? this._leap.slowTo : 1, 10, dt);
    if (this._freezeAt !== null && this._leap.on && this._leap.t >= this._freezeAt) {
      this._freezeAt = null;
      this._timeK = 0;
    }
    dt *= this._slow * this._timeK;
    if (!this._beginFrame(dt)) return;
    this._applyWorld(dt);
    const p = this.phase;
    if (p === 'roam') this._updateRoam(dt);
    else if (p === 'lock') this._updateStrike(dt, this.lockTask);
    else if (p === 'brake') this._updateStrike(dt, this.brakeTask);
    else if (p === 'climb') this._updateClimb(dt);
    else if (p === 'cage' || p === 'boy') this._updateGrip(dt);
    else if (p === 'ride') this._updateRide(dt);
    else if (p === 'land') this._updateLeap(dt);
    else if (p === 'bolt') this._updateBolt(dt);
    this._updateSet(dt);
    this._updateHealth(dt);
    if (PLAYING.has(this.phase)) {
      const over = this.shaftLevel - this.carY;
      const shaft = this._tomWhere === 'car' ? smoothstep(SHAFT.shoes, SHAFT.chest, over) * 0.75 : 0;
      this._danger(dt, Math.max(shaft, smoothstep(DEEP, WELL.deep, Math.max(this.wellLevel, this._flood)) * 0.8));
    }
    this._updateKeys();

    if (this._rig.on) this._placeRig();
    else this.player.update(dt, this.cam.getYaw());
    this._updateWake(dt);
    this._updateHero();
    this.hero.update(dt);
    this._updateTom(dt);
    this._updateProps(dt);
    this.lobby.update(dt, this._clock);
    this.torch.update(dt, this._clock);
    if (this._side.on && !this._shots) this._placeSide(dt);
    else {
      // (the game's own lens whenever the picture is not in the well; a longer one for the crane down it)
      const fov = this._shots === GATE_SHOTS && this._shotT > 5.2 ? 40 : CAMERA.fov;
      if (this.camera.fov !== fov) {
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
      }
      this._updateCamera(dt, this.room, this.cam);
    }
    if (this._handOn) this._updateCursor();
  }

  /** The waters, the ship's lurch, the music. */
  _applyWorld(dt) {
    const lobby = this.lobby;
    const playing = PLAYING.has(this.phase);
    const i = at(this.beat);
    if (playing && dt > 0) {
      if (this._heldShaft === null && i < at('lobby')) this.shaftLevel = Math.min(this.carY + CAR_H - 0.5, this.shaftLevel + SHAFT.rate * dt);
      this.wellLevel = Math.min(WELL.deep + 0.2, this.wellLevel + (i >= at('lobby') ? WELL.after : WELL.rate) * dt);
    }
    this._flood = dt > 0 ? damp(this._flood, this._floodTo, 1.6, dt) : this._floodTo;
    lobby.shaft.setWater(this.shaftLevel);
    lobby.stairwell.setWater(Math.min(0, this.wellLevel));
    const flood = Math.max(this.wellLevel, this._flood);
    lobby.flood?.setLevel(flood);
    const depth = Math.max(0, flood);
    this.player.waterDepth = this._rig.on ? 0 : depth;
    this.companion.waterDepth = this._tomWhere === 'follow' ? depth : 0;

    this._lurch = dt > 0 ? damp(this._lurch, 0, 1.6, dt) : 0;
    applyAttitude(this.room, (LOBBY.listDeg + 1.4 * this._lurch) * DEG, (LOBBY.trimDeg + 0.5 * this._lurch) * DEG);

    this.game.audio.setMusicIntensity(MUSIC[this.beat] ?? 0.3);
    if (!playing) return;
    // Tom, as the water finds him
    if (this._tomWhere === 'car') {
      const over = this.shaftLevel - this.carY;
      if (over > SHAFT.shoes && this._once('shoes')) this._say(LINES3.shoes, 2.2, false, TOM);
      if (over > SHAFT.knees && this._once('knees')) {
        this._say(LINES3.knees, 2.4, true, TOM);
        this.game.ui.toast(fill('The car is filling!'), { duration: 3, tone: 'warn' });
      }
      if (over > SHAFT.chest) {
        this._lost = 'shaft';
        this.game.audio.play('bubbles', { intensity: 1 });
        this._die();
      }
    }
    if (this.wellLevel > 0.02 && this._once('flood')) this.game.ui.toast(fill('The sea is coming up the stairs!'), { duration: 3.2, tone: 'warn' });
    if (this.wellLevel > WELL.deep && this.phase !== 'dead') {
      this._lost = 'lobby';
      this.game.audio.play('bubbles', { intensity: 1 });
      this._die();
    }
  }

  _setBeat(beat) {
    this.beat = beat;
    this._refreshObjectives();
  }

  // ------------------------------------------------------------------------------------------- roaming

  _setupThings() {
    const add = (id, spot, prompt, fn, radius = 1.05) =>
      this.things.add({ id, position: { x: spot.x, z: spot.z }, radius, front: false, prompt, enabled: false, onInteract: fn });
    add('gate', A.gateStand, 'Look into the shaft', () => this._gateSequence(), 1.15);
    add('case', A.axeStand, 'Break the glass', () => this._caseSequence());
    add('lock', A.gateStand, 'Break the lock', () => this._lockStart(), 1.15);
    add('exit', A.exitStand, 'The doors', () => this._doorsSequence(), 1.25);
    this.things.enabled = false;
  }

  _updateRoam(dt) {
    const { ui, input, audio, shake } = this.game;
    const p = this.player;
    const lobby = this.lobby;
    const item = this.things.update(p, input, ui);
    if (this.phase !== 'roam') return; // F started something
    if (this._carrying) {
      // wading for the doorway with the boy on the shoulders
      this._mark(HX + 0.6, 1.3, LOBBY.exit.z, 'Grand staircase');
      if (this._shots === WADE_SHOTS && (p.position.x > HX - 1.15 || p.position.z > -0.6)) {
        this.cam.yaw = p.heading;
        this._endShots(1.0);
      }
      if (p.position.x > HX + 0.45) this._leaveSequence();
      return;
    }

    if (this.beat === 'arrive') {
      // something bangs far down the shaft, again and again, until the hero goes to look
      this._bang -= dt;
      if (this._bang <= 0) {
        this._bang = 2.9;
        const d = Math.hypot(p.position.x - LX, p.position.z - HZ);
        lobby.lift.shudder(0.6);
        audio.play('doorThump', { intensity: 0.7, volume: clamp(0.95 - d / 9, 0.3, 0.85), pitch: 0.8 });
        shake.add(0.03);
        if (this._once('banging')) this._after(0.7, () => this._say(LINES3.banging, 2));
      }
      if (item) ui.setMarker(null);
      else this._mark(LX, 1.3, HZ - 0.05, 'Lift');
    } else if (this.beat === 'axe') {
      if (item) ui.setMarker(null);
      else this._mark(LOBBY.axe.x, LOBBY.axe.y, -HZ + 0.05, 'Fire axe');
    } else if (this.beat === 'lock') {
      if (item) ui.setMarker(null);
      else this._mark(LX, 1.3, HZ - 0.05, 'Gate');
    } else if (this.beat === 'lobby' || this.beat === 'doors') {
      if (item) ui.setMarker(null);
      else this._mark(HX - 0.1, 1.3, LOBBY.exit.z, 'Grand staircase');
    } else ui.setMarker(null);
  }

  _refreshObjectives() {
    const i = at(this.beat);
    const o = (id, text, from, to, hint) => ({ id, text: fill(text), done: i > to, active: i >= from && i <= to, hint: i >= from && i <= to ? hint : undefined });
    this.game.ui.setObjectives(
      [
        o('shaft', OBJECTIVES3.shaft, 0, at('gate'), i === 0 ? HINTS3.shaft : undefined),
        o('axe', OBJECTIVES3.axe, at('axe'), at('lock'), i === at('axe') ? HINTS3.axe : HINTS3.strike),
        o('climb', OBJECTIVES3.climb, at('climb'), at('climb'), HINTS3.climb),
        o('out', OBJECTIVES3.out, at('hatch'), at('hatch'), HINTS3.grip),
        o('brake', OBJECTIVES3.brake, at('brake'), at('brake'), HINTS3.brake),
        o('ride', OBJECTIVES3.ride, at('ride'), at('ride')),
        { id: 'doors', text: fill(OBJECTIVES3.doors), done: this.phase === 'complete', active: i >= at('lobby') },
      ].filter((x) => x.done || x.active),
      { title: PART.title },
    );
  }

  /** Begin a scripted beat: the player's hands off, nothing to use, nothing pointed at. */
  _take(phase, beat) {
    const p = this.player;
    this.phase = phase;
    if (beat) this._setBeat(beat);
    p.inputEnabled = false;
    p.jumpEnabled = false;
    this.things.enabled = false;
    this.game.ui.setMarker(null);
    this.game.ui.showPrompt(null);
  }

  /** A composed scene: the bars come in and the HUD goes, so nothing lies over the picture. */
  _cinema(on) {
    const { ui } = this.game;
    ui.setLetterbox(on, 0.6);
    ui.showHUD(!on);
    ui.showControls(!on);
    if (!on) ui.setHealth(this.health.fraction);
  }

  _release() {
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

  // ------------------------------------------------------------------------------------- beat: the gate

  async _gateSequence() {
    const { audio, ui } = this.game;
    const p = this.player;
    this._take('gate', 'gate');
    await p.walkTo(A.gateStand.x, A.gateStand.z, { heading: A.gateStand.ry });
    if (!this._still('gate')) return;
    this._setShots(GATE_SHOTS);
    this._cinema(true);
    this._say(LINES3.ask, 2, true);
    await this._wait(1.4);
    if (!this._still('gate')) return;
    // a light comes on far below and climbs the shaft to the hero's face
    this.torch.setOn(1);
    audio.play('lightFlicker', { intensity: 0.5 });
    this._torchTo.set(A.gateStand.x, 1.45, HZ - 0.05);
    await this._wait(1.2);
    if (!this._still('gate')) return;
    this._say(LINES3.stuck, 2.8, true, TOM);
    this.tom.setMouth('shout');
    await this._wait(3.0);
    if (!this._still('gate')) return;
    this.tom.setMouth('closed');
    this._say(LINES3.someone, 2.2, true);
    await this._wait(6.4); // (the picture cranes down the well to the car meanwhile)
    if (!this._still('gate')) return;
    // the gate will not fold: it is locked while the car is away
    this._endShots(0);
    this.cam.yaw = 0.2;
    this.cam.snap();
    p.playAction('tryDoor', { fade: 0.1 });
    audio.play('doorRattle', { intensity: 0.6 });
    await this._wait(0.9);
    if (!this._still('gate')) return;
    this._say(LINES3.locked, 2.6, true);
    await this._wait(1.6);
    if (!this._still('gate')) return;
    this._cinema(false);
    this._setBeat('axe');
    this.things.setEnabled('gate', false);
    this.things.setEnabled('case', true);
    ui.flashObjective('shaft');
    audio.play('objective');
    // a step back from the gate before the player has the hero (with the wall at the back the lens would be pushed
    // into the figure and hide it), the picture turned toward the port wall and the red case
    this.hero.group.visible = true;
    await p.walkTo(A.gateStand.x - 0.2, A.gateStand.z - 0.95, { heading: Math.PI + 0.6, speed: 1.1 });
    if (!this._still('gate')) return;
    this.cam.yaw = Math.PI + 0.6;
    this.cam.blendFromCurrent?.(0.6);
    this._release();
  }

  // --------------------------------------------------------------------------------- beat: the fire axe

  async _caseSequence() {
    const { audio, ui, shake } = this.game;
    const p = this.player;
    this._take('case', null);
    await p.walkTo(A.axeStand.x, A.axeStand.z, { heading: A.axeStand.ry });
    if (!this._still('case')) return;
    this._say(LINES3.axeSign, 2.2, true);
    await this._wait(0.9);
    if (!this._still('case')) return;
    p.playAction(this._clip(this.hero, 'elbowGlass', 'ramDoor'), { fade: 0.08 });
    await this._wait(0.32);
    if (!this._still('case')) return;
    this.lobby.axeCase.break();
    audio.play('glassBurst', { intensity: 0.9 });
    shake.add(0.12);
    await this._wait(0.7);
    if (!this._still('case')) return;
    this._takeAxe();
    audio.play('scrape', { intensity: 0.4, volume: 0.6 });
    await this._wait(0.5);
    if (!this._still('case')) return;
    this._setBeat('lock');
    this.things.setEnabled('case', false);
    this.things.setEnabled('lock', true);
    audio.play('objective');
    ui.toast(fill(HINTS3.strike), { duration: 4.5 });
    this._torchTo.set(LX + 0.7, 1.1, HZ);
    // (a step back from the wall first, for the same reason as at the gate)
    await p.walkTo(A.axeStand.x + 0.2, A.axeStand.z + 0.95, { heading: 0.3, speed: 1.1 });
    if (!this._still('case')) return;
    this.cam.yaw = 0.3; // back across the lobby, toward the gate
    this.cam.blendFromCurrent?.(0.6);
    this._release();
  }

  _takeAxe() {
    const set = this.lobby.axeCase.axe;
    if (set) set.visible = false;
    this._axeWhere = 'hand';
    this.hero.setArmPose?.('axeCarry');
  }

  // ------------------------------------------------------------------------- the axe: the lock, the brake

  async _lockStart() {
    const p = this.player;
    this._take('lock', 'lock');
    // beside the gate's bow jamb, where the interlock is
    this._local(this.lobby.lift.lock.anchor, _c);
    await p.walkTo(clamp(_c.x - 0.25, LX - 0.3, LX + 0.75), HZ - 0.82, { heading: 0.3 });
    if (!this._still('lock')) return;
    this._say(LINES3.axe, 1.8, true);
    this.hero.setArmPose?.(null);
    p.playAction(this._clip(this.hero, 'axeReady', 'brace'), { loop: true, fade: 0.2 });
    this.lockTask.reset();
    this.task = this.lockTask;
    this.cam.yaw = 0.42;
    this.cam.pitch = 0.22;
    this._hand(true);
  }

  _brakeStart() {
    const { ui } = this.game;
    const s = this._roofSpots();
    this._take('brake', 'brake');
    saveCheckpoint('brake', this.health.value);
    this._tomWhere = 'roof';
    this._cageWhere = 'roof';
    this._axeWhere = 'hand';
    this._rigTo(s.strike.x, 0, s.strike.z, s.strike.heading, true);
    this.hero.setArmPose?.(null);
    this.hero.play(this._clip(this.hero, 'axeReady', 'brace'), { fade: 0.25 });
    this._say(LINES3.brake, 1.8, true);
    this.brakeTask.reset();
    this.task = this.brakeTask;
    this._sideOn(false);
    this._hand(true);
    ui.toast(fill(HINTS3.brake), { duration: 4.5 });
  }

  /** The lock (in the lobby, the chase camera) and the brake (on the roof, the cut-away): the same rules. */
  _updateStrike(dt, t) {
    const { ui, input, audio, shake } = this.game;
    if (this.task !== t) return;
    const brake = t === this.brakeTask;
    const lift = this.lobby.lift;
    const mark = brake ? lift.brake.anchor : lift.lock.anchor;
    this._local(mark, _c);
    const snap = readInput(input, this._snap);
    snap.aim = this._pointerAt(_c.x, _c.y, _c.z, brake ? BRAKE.radius : LOCK.radius);
    t.step(dt, snap);
    const hero = this.hero;
    hero.setAct?.(t.power);
    if (t.cue === 'warn' && brake) this._say(LINES3.cling, 1.2, true);
    if (t.cue === 'start' && brake) {
      this.lobby.shaft.pour.pulse(1);
      audio.play('waterSurge', { intensity: 0.6, volume: 0.7 });
    }
    if (t.strength > 0) {
      // a blow has fallen, good or not
      this._strike = 0.45;
      const strike = this._clip(hero, 'axeStrike', null);
      if (strike) {
        if (this._rig.on) hero.playOnce(strike, { fade: 0.05 }).then(() => this._still(this.phase) && this.task === t && hero.play(this._clip(hero, 'axeReady', 'brace'), { fade: 0.12 }));
        else this.player.playAction(strike, { fade: 0.05, then: this._clip(hero, 'axeReady', 'brace') });
      }
    }
    if (t.hit) {
      const left = brake ? lift.brake.hit() : lift.lock.hit();
      audio.play('hammer', { intensity: 0.9, pitch: 0.8 + 0.1 * (t.blows - left) });
      audio.play('impact', { intensity: 0.5 });
      shake.add(0.28);
      lift.shudder(brake ? 1.2 : 0.5);
      ui.pulseMash(1.4);
    } else if (t.slip === 'miss') {
      audio.play('scrape', { intensity: 0.7 });
      shake.add(0.1);
      this._slips++;
    } else if (t.slip === 'blocked') {
      audio.play('splash', { intensity: 0.7 });
      this._slips++;
    } else if (t.slip === 'weak') audio.play('uiBack', { volume: 0.5 });
    if (t.complete) {
      this.task = null;
      this._hand(false);
      ui.hideMash();
      hero.setAct?.(0);
      if (brake) this._rideStart();
      else this._gateOpens();
      return;
    }
    ui.showMash({
      label: brake ? 'Knock the brake off' : 'Break the lock',
      progress: t.progress,
      stage: 0,
      stages: 1,
      keys: t.keys(),
      hint: brake && t.cueState !== 'idle' ? 'Wait: the water is on it' : t.winding ? 'Let go on the mark' : HINTS3.strike,
    });
    this._cursorState = snap.aim <= 1 ? (t.winding ? 'wind' : 'on') : t.winding ? 'wind' : 'open';
    this._cursorPower = t.power;
    this._cursorLabel = '';
  }

  async _gateOpens() {
    const { audio, ui } = this.game;
    const p = this.player;
    this.phase = 'mount';
    this._gateTo = 1;
    audio.play('doorBurst', { intensity: 0.5 });
    audio.play('scrape', { intensity: 0.6 });
    ui.flashObjective('axe');
    this._axeWhere = 'back';
    p.clearAction({ fade: 0.2 });
    this._say(LINES3.open, 2.6, true);
    saveCheckpoint('climb', this.health.value);
    await this._wait(1.1);
    if (!this._still('mount')) return;
    this._mountSequence();
  }

  // ------------------------------------------------------------------------------------- beat: the climb

  /** From the open gate on to the ladder (also where a retry from 'climb' begins). */
  async _mountSequence() {
    const p = this.player;
    const hero = this.hero;
    this._take('mount', 'climb');
    this._axeWhere = 'back';
    hero.setArmPose?.(null);
    await p.walkTo(A.ladderTop.x, A.ladderTop.z, { heading: A.ladderTop.ry, speed: 1.4 });
    if (!this._still('mount')) return;
    // swing round the gate's bow post on to the ladder
    const first = this._holds[0];
    const lx = first.x - BODY_OFF;
    const ly = first.y - HAND_Y;
    const lz = SH.ladder.z;
    this._climb.y = ly;
    if (this._step) this._step.init = false;
    this._climb.lead = 'R';
    this._climb.prev = 0;
    this._rigTo(A.ladderTop.x, 0, A.ladderTop.z, 0);
    hero.play(this._clip(hero, 'ladder', 'idle'), { fade: 0.35 });
    this._sideOn(true);
    const r = this._rig;
    for (let t = 0; t < 1; t += 0) {
      await this._wait(1 / 60);
      if (!this._still('mount')) return;
      t = Math.min(1, t + 1 / 54);
      const k = smoothstep(0, 1, t);
      // through the gate's opening first, then along to the ladder
      const u = Math.min(1, k * 2);
      const w = Math.max(0, k * 2 - 1);
      r.x = lerp(lerp(A.ladderTop.x, LX + 0.52, u), lx, w);
      r.z = lerp(lerp(A.ladderTop.z, HZ + 0.22, u), lz, w);
      r.y = lerp(0, ly, k);
      r.heading = lerp(0, BOW, k);
      if (t >= 1) break;
    }
    this._placeHands(0, true);
    this.climbTask.reset();
    this.task = this.climbTask;
    this.phase = 'climb';
    this._hand(true);
    this.game.ui.toast(fill(HINTS3.climb), { duration: 5 });
  }

  /** Hands (and feet) for the hold the climber is on. `both`: both hands on it at once. */
  _placeHands(index, both = false) {
    const c = this._climb;
    const hero = this.hero;
    const h = this._holds[index];
    const prev = this._holds[both ? index : c.prev] || h;
    // facing the bow, the left hand is toward the lobby (-Z)
    const lead = c.lead === 'R' ? this._handR : this._handL;
    const trail = c.lead === 'R' ? this._handL : this._handR;
    const side = (hand) => (hand === this._handR ? 0.14 : -0.14);
    // (the palm closes on the rung from the climber's side of it, a little above its middle)
    this.lobby.group.localToWorld(lead.set(h.x - 0.035, h.y + 0.03, h.z + (h.kind === 'rung' ? side(lead) : 0)));
    this.lobby.group.localToWorld(trail.set(prev.x - 0.035, prev.y + 0.03, prev.z + (prev.kind === 'rung' ? side(trail) : 0)));
    hero.setHandTarget?.('L', this._handL, { blend: 0.2, grip: 1 });
    hero.setHandTarget?.('R', this._handR, { blend: 0.2, grip: 1 });
  }

  _updateClimb(dt) {
    const { ui, input, audio, shake } = this.game;
    const t = this.climbTask;
    if (this.task !== t) return;
    const c = this._climb;
    const hero = this.hero;
    const pick = this._pickHold();
    const snap = readInput(input, this._snap);
    snap.pick = pick >= 0 ? this._holds[pick].id : null;
    const was = t.at;
    t.step(dt, snap);

    if (t.moved >= 0) {
      // one hand goes to the new hold; the other stays where both were, and follows a moment later
      c.prev = was;
      c.lead = c.lead === 'R' ? 'L' : 'R';
      c.trail = CLIMB.minInterval * 0.7;
      this._placeHands(t.at);
      audio.play('stepDry', { volume: 0.7, pitch: 1.5 });
      ui.pulseMash(1);
    }
    if (c.trail > 0) {
      c.trail -= dt;
      if (c.trail <= 0) this._placeHands(t.at, true);
    }
    if (t.slip === 'broke') {
      this.lobby.shaft.breakHold(t.brokeId);
      audio.play('scrape', { intensity: 0.9, pitch: 1.3 });
      audio.play('impact', { intensity: 0.5 });
      shake.add(0.3);
      c.shake = 0.5;
      this._slips++;
      this._hurt(CLIMB.hurt.broke, 'fall');
      this._say(LINES3.broke, 1.6, true);
      hero.setMouth('open');
      this._after(0.6, () => hero.setMouth('closed'));
    } else if (t.slip === 'washed') {
      audio.play('splash', { intensity: 1 });
      shake.add(0.4);
      c.shake = 0.7;
      this._slips++;
      this._hurt(CLIMB.hurt.washed, 'water');
      ui.toast(fill(HINTS3.cling), { duration: 3.5, tone: 'warn' });
    }
    if (t.cue === 'warn') {
      this._say(LINES3.cling, 1.2, true);
      audio.play('groan', { intensity: 0.6 });
    } else if (t.cue === 'start') {
      this.lobby.shaft.pour.pulse(1);
      audio.play('waterSurge', { intensity: 0.8, volume: 0.8 });
      shake.add(0.2);
      this._lurch = 0.8;
    }
    // Tom shines the torch on whatever the hand is over; the first time it lights a rusted hold he says so
    const lit = pick >= 0 ? this._holds[pick] : this._holds[Math.min(this._holds.length - 1, t.at + 1)];
    this._torchTo.set(lit.x, lit.y, lit.z);
    if (pick >= 0 && !this._holds[pick].ok && t.canReach(this._holds[pick].id) && this._once('rust')) this._say(LINES3.light, 2.4, true, TOM);

    // the body follows the hands down
    const h = this._holds[t.at];
    const targetY = (t.at === this._holds.length - 1 ? h.y - 1.3 : h.y - HAND_Y) + 0;
    c.y = damp(c.y, targetY, 5, dt);
    c.shake = Math.max(0, c.shake - dt);
    const r = this._rig;
    r.y = c.y - (c.shake > 0 ? 0.06 * Math.sin(this._clock * 40) * c.shake : 0);
    r.x = damp(r.x, h.x - BODY_OFF, 5, dt);
    r.z = damp(r.z, lerp(SH.ladder.z, h.z, 0.35), 5, dt);
    this._clingK = t.clinging ? Math.min(1, (this._clingK || 0) + dt * 6) : Math.max(0, (this._clingK || 0) - dt * 4);
    hero.setAct?.(this._clingK);
    this._placeFeet(c.y, dt);

    if (t.complete) {
      this.task = null;
      this._hand(false);
      ui.hideMash();
      this._roofSequence();
      return;
    }
    const cling = t.cueState !== 'idle';
    ui.showMash({
      label: 'Climb down to the car',
      progress: t.progress,
      stage: 0,
      stages: 1,
      keys: t.keys(),
      hint: cling ? HINTS3.cling : t.shaken > 0 ? 'Hold on...' : 'Click the next hold',
    });
    this._cursorState = cling ? (t.clinging ? 'grip' : 'bad') : pick >= 0 && t.canReach(this._holds[pick].id) ? 'on' : 'open';
    this._cursorPower = 0;
    this._cursorLabel = cling ? 'Hold' : '';
    // marks on the holds within reach, and on the next couple beyond
    let n = 0;
    for (let i = t.at + 1; i < this._holds.length && n < _spots.length && i <= t.at + 4; i++) {
      const hd = this._holds[i];
      if (t.broken.has(hd.id)) continue;
      this._project(hd.x, hd.y, hd.z, _px);
      if (!_px.onScreen) continue;
      const s = _spots[n++];
      s.x = _px.x;
      s.y = _px.y;
      s.state = i === pick && t.canReach(hd.id) ? 'lit' : t.canReach(hd.id) ? 'near' : 'far';
    }
    this._spotList = this._spotList || [];
    this._spotList.length = 0;
    for (let i = 0; i < n; i++) this._spotList.push(_spots[i]);
    ui.setSpots(cling ? null : this._spotList);
  }

  /**
   * Feet on the rungs under the climber (a rung every SH.ladder.spacing down from SH.ladder.top), stepped ONE FOOT AT
   * A TIME (28 Nov 2026, the owner: "the user only gets down in one leg"): each foot keeps its own rung until the body
   * has gone far enough for it to step, then it lifts off (out from the ladder and a little up), comes down past the
   * other foot to the next rung and is put down; only then may the other foot go. Going up, the lower foot steps up
   * past the higher. The hands alternate the same way (_placeHands), so feet and hands take turns.
   */
  _placeFeet(y, dt = 0) {
    const hero = this.hero;
    if (!hero.setFootTarget) return;
    const sp = SH.ladder.spacing;
    const rung = (h) => SH.ladder.top - Math.round((SH.ladder.top - h) / sp) * sp;
    const st = this._step || (this._step = { L: 0, R: 0, mv: null, from: 0, to: 0, t: 0, init: false });
    const low = rung(y + 0.04);
    if (!st.init) {
      st.init = true;
      st.L = low + sp;
      st.R = low;
      st.mv = null;
    }
    if (!st.mv) {
      const lo = Math.min(st.L, st.R);
      const hi = Math.max(st.L, st.R);
      if (lo > low + 0.01) {
        // down: the higher foot goes down past the lower one
        st.mv = st.L >= st.R ? 'L' : 'R';
        st.from = hi;
        st.to = lo - sp;
      } else if (hi < low + sp - 0.01) {
        // up: the lower foot goes up past the higher one
        st.mv = st.L <= st.R ? 'L' : 'R';
        st.from = lo;
        st.to = hi + sp;
      }
      st.t = 0;
    }
    let swing = 0;
    let fy = 0;
    if (st.mv) {
      st.t = Math.min(1, st.t + dt / 0.32);
      const k = smoothstep(0, 1, st.t);
      swing = Math.sin(Math.PI * st.t);
      fy = lerp(st.from, st.to, k) + 0.05 * swing;
      if (st.t >= 1) {
        st[st.mv] = st.to;
        st.mv = null;
        swing = 0;
      }
    }
    // the ankles stand a little above and behind the rung each foot is on; a moving foot comes out off the rungs
    const x = this._rig.x + 0.16;
    const yL = st.mv === 'L' ? fy : st.L;
    const yR = st.mv === 'R' ? fy : st.R;
    this.lobby.group.localToWorld(this._footL.set(x - (st.mv === 'L' ? 0.12 * swing : 0), yL + 0.085, SH.ladder.z - LADDER.footX));
    this.lobby.group.localToWorld(this._footR.set(x - (st.mv === 'R' ? 0.12 * swing : 0), yR + 0.085, SH.ladder.z + LADDER.footX));
    hero.setFootTarget('L', this._footL, { blend: 0.25 });
    hero.setFootTarget('R', this._footR, { blend: 0.25 });
  }

  /** Index of the hold the mouse is on (the nearest within CLIMB.pickRadius px), or -1. */
  _pickHold() {
    const p = this.game.input.pointer;
    if (!p.inside) return -1;
    const t = this.climbTask;
    let best = -1;
    let bestD = CLIMB.pickRadius;
    for (let i = t.at + 1; i < this._holds.length && i <= t.at + 5; i++) {
      const h = this._holds[i];
      if (t.broken.has(h.id)) continue;
      this._project(h.x, h.y, h.z, _px);
      if (!_px.onScreen) continue;
      const d = Math.hypot(p.x - _px.x, p.y - _px.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  // ------------------------------------------------------------------------------- beat: the hatch, the boy

  async _roofSequence() {
    const { audio, ui } = this.game;
    const hero = this.hero;
    const lift = this.lobby.lift;
    const s = this._roofSpots();
    this._take('hatch', 'hatch');
    ui.flashObjective('climb');
    audio.play('objective');
    hero.setHandTarget?.('L', null, { blend: 0.3 });
    hero.setHandTarget?.('R', null, { blend: 0.3 });
    hero.setFootTarget?.('L', null, { blend: 0.3 });
    hero.setFootTarget?.('R', null, { blend: 0.3 });
    // off the ladder, on to the roof, down on the knees at the hatch
    const r = this._rig;
    const from = { x: r.x, y: r.y - lift.roofY, z: r.z, heading: r.heading };
    r.ride = true;
    hero.play(this._clip(hero, 'crouch', 'idle'), { fade: 0.3 });
    for (let t = 0; t < 1; ) {
      await this._wait(1 / 60);
      if (!this._still('hatch')) return;
      t = Math.min(1, t + 1 / 50);
      const k = smoothstep(0, 1, t);
      r.x = lerp(from.x, s.kneel.x, k);
      r.z = lerp(from.z, s.kneel.z, k);
      r.y = lerp(from.y, 0, k) + 0.12 * Math.sin(Math.PI * k);
      r.heading = lerp(from.heading, s.kneel.heading, k);
    }
    audio.play('stepDry', { volume: 0.9, pitch: 0.7 });
    this._say(LINES3.roof, 2, true);
    this.lobby.shaft.pour.setFlow(0.12); // (between swells it is a trickle: the work at the hatch is seen through it)
    // the boy's light comes up through the hatch at the hero's face
    this._torchTo.set(s.hatch.x, lift.roofY + 0.7, s.hatch.z + 0.25);
    await this._wait(0.7);
    if (!this._still('hatch')) return;
    lift.hatch.setOpen(1);
    audio.play('wardrobeOpen', { intensity: 0.8, pitch: 1.2 });
    hero.play(this._clip(hero, 'kneelReach', 'crouch'), { fade: 0.35 });
    await this._wait(1.0);
    if (!this._still('hatch')) return;
    // the boy holds the cage up first
    this._say(LINES3.birdFirst, 3.4, true, TOM);
    this._tomUnderHatch();
    this.companion.hold(this._clip(this.tom, 'reachUp', 'idle'));
    this.parrot.flap?.(1);
    await this._wait(1.6);
    if (!this._still('hatch')) return;
    this._gripStart('cage');
  }

  _gripStart(what) {
    const { ui } = this.game;
    const t = what === 'cage' ? this.cageTask : this.tomTask;
    this.phase = what === 'cage' ? 'cage' : 'boy';
    t.reset();
    // the hand starts just inside the hatch
    const s = this._roofSpots();
    this._reach.set(s.hatch.x, this.lobby.lift.roofY - 0.25, s.hatch.z);
    this.task = t;
    this._hand(true);
    this._sideOn(false);
    ui.toast(fill(HINTS3.grip), { duration: 4 });
  }

  /** The reaching hand and what it reaches for, on the roof: the cage's ring, then the boy's hand. */
  _updateGrip(dt) {
    const { ui, input, audio } = this.game;
    const cage = this.phase === 'cage';
    const t = cage ? this.cageTask : this.tomTask;
    if (this.task !== t) return;
    const hero = this.hero;
    const tom = this.tom;
    const lift = this.lobby.lift;
    const s = this._roofSpots();
    const roofY = lift.roofY;
    const low = roofY - REACH_DOWN; // as far down as the kneeling arm goes
    // What is held up under the hatch. The cage: the boy holds it over his head, its ring just under the roof. His own
    // hand: he is too short to reach the hero's by a hand's breadth, so he jumps for it, and it can only be taken
    // at the top of a jump.
    const jump = Math.max(0, Math.sin(this._clock * 3.1)) ** 1.5;
    this._jump = jump;
    // (it sways a little under the hatch, so the hand has to be brought to it)
    this._grab.set(
      s.hatch.x + 0.09 * Math.sin(this._clock * 1.3),
      cage ? roofY - 0.22 + 0.03 * Math.sin(this._clock * 2.6) : this.carY + 1.6 + 0.26 * jump,
      s.hatch.z - 0.02 + 0.06 * Math.cos(this._clock * 0.9),
    );
    const within = this._grab.y >= low - 0.03;

    // The picture looks down on the roof: the hand follows the mouse across the open hatch, and goes down into it
    // as far as the arm reaches (or as far as what is held up, if that is nearer).
    const snap = readInput(input, this._snap);
    if (t.phase === 'reach') {
      const depth = within ? Math.max(low, this._grab.y) : low + 0.12;
      if (this._mouseOnLevel(roofY - 0.25, _a)) {
        _a.x = clamp(_a.x, s.hatch.x - s.hatch.half + 0.07, s.hatch.x + s.hatch.half - 0.07);
        _a.z = clamp(_a.z, s.hatch.z - s.hatch.half + 0.07, s.hatch.z + s.hatch.half - 0.07);
        _a.y = depth;
        this._reach.lerp(_a, 1 - Math.exp(-14 * dt));
      }
      snap.aim = Infinity;
      if (within) {
        snap.aim = Math.hypot(this._reach.x - this._grab.x, this._reach.z - this._grab.z) / 0.13;
        const near = this._pointerAt(this._grab.x, this._grab.y, this._grab.z, HATCH.radius);
        if (near < snap.aim) snap.aim = near;
      }
    } else {
      // held: the load comes up with the haul, and a little way out of the hatch at the end
      const k = t.progress;
      _a.set(s.hatch.x, lerp(low, roofY + 0.42, smoothstep(0, 1, k)), lerp(s.hatch.z - 0.04, s.hatch.z + s.hatch.half * 0.3, smoothstep(0.7, 1, k)));
      this._reach.lerp(_a, 1 - Math.exp(-10 * dt));
      snap.aim = 0;
    }
    snap.pull = Math.max(0, input.pointer.dy); // stroking the mouse toward the player
    t.step(dt, snap);
    this.lobby.group.localToWorld(this._handR.copy(this._reach));
    hero.setHandTarget?.('R', this._handR, { blend: 0.12, grip: t.phase === 'held' ? 1 : 0.2 });
    hero.setAct?.(t.phase === 'held' ? 1 - 0.7 * t.progress : clamp((roofY - 0.1 - this._reach.y) / 0.5, 0, 1));

    // Tom below: on tiptoe, the arm up; once his wrist is held he hangs from it
    if (cage) {
      // he holds the cage up from underneath, on tiptoe
      this._cageWhere = t.phase === 'held' ? 'hand' : 'tom';
      this.lobby.group.localToWorld(this._handL.copy(this._grab).setY(this._grab.y - 0.47));
      tom.setHandTarget?.('R', t.phase === 'held' ? null : this._handL, { blend: 0.2 });
      tom.setAct?.(0);
    } else if (t.phase === 'held') {
      if (this._tomWhere !== 'hand') {
        this._tomWhere = 'hand';
        tom.group.removeFromParent();
        this.room.add(tom.group);
        this.companion.hold(this._clip(tom, 'dangle', 'tread'));
        tom.setHandTarget?.('R', null);
      }
      tom.setAim?.(0, 0);
      tom.setAct?.(0.4);
    } else {
      if (this._tomWhere !== 'car') {
        // let go: he drops back into the car
        this._tomWhere = 'car';
        tom.group.removeFromParent();
        lift.cage.add(tom.group);
        this._tomUnderHatch();
        this.companion.hold(this._clip(tom, 'reachUp', 'idle'));
        audio.play('stepDry', { volume: 0.8 });
      }
      // he jumps for the hand over and over
      this.lobby.group.localToWorld(this._handL.copy(this._grab));
      tom.setHandTarget?.('R', this._handL, { blend: 0.12 });
      tom.setAct?.(this._jump);
    }

    if (t.cue === 'grip') {
      audio.play('uiConfirm', { volume: 0.6 });
      if (!cage) this._say(LINES3.got, 2, true);
      ui.toast(fill(HINTS3.haul), { duration: 4 });
    }
    if (t.hit && t.phase === 'held') ui.pulseMash(1);
    if (t.slip === 'released') {
      this._slips++;
      audio.play('uiBack', { volume: 0.7 });
    }
    if (t.complete) {
      this.task = null;
      this._hand(false);
      ui.hideMash();
      if (cage) this._cageUp();
      else this._boyUp();
      return;
    }
    ui.showMash({
      label: cage ? 'Take the cage' : "Take the boy's hand",
      progress: t.progress,
      stage: cage ? 0 : 1,
      stages: 2,
      keys: t.keys(),
      hint: t.phase === 'reach' ? HINTS3.grip : HINTS3.haul,
    });
    this._cursorState = t.phase === 'held' ? 'grip' : snap.aim <= 1 ? 'on' : 'open';
    this._cursorPower = 0;
    this._cursorLabel = '';
  }

  /** Tom, in the car, stands under the hatch (he was standing by the lattice with his torch). */
  _tomUnderHatch() {
    const lift = this.lobby.lift;
    this.companion.position.set(lift.hatch.x ?? 0, 0, lift.hatch.z ?? -0.3);
    this.companion.heading = 0;
  }

  async _cageUp() {
    const hero = this.hero;
    this.phase = 'hatch';
    this._cageWhere = 'roof';
    this.tom.setHandTarget?.('R', null);
    hero.setHandTarget?.('R', null, { blend: 0.3 });
    this.parrot.flap?.(0.6);
    this._say(LINES3.bird, 1.6, true);
    await this._wait(1.4);
    if (!this._still('hatch')) return;
    this._parrotSays(LINES3.parrot2, 1.6);
    await this._wait(1.0);
    if (!this._still('hatch')) return;
    this._say(LINES3.hand, 2, true);
    await this._wait(0.8);
    if (!this._still('hatch')) return;
    this._gripStart('boy');
  }

  async _boyUp() {
    const { audio, ui } = this.game;
    const hero = this.hero;
    const tom = this.tom;
    const lift = this.lobby.lift;
    const s = this._roofSpots();
    this.phase = 'talk';
    this._setBeat('hatch');
    ui.flashObjective('out');
    audio.play('objective');
    // up and over the edge, on to the roof beside the hatch; the hatch dropped shut
    // (he still hangs from the hero's hand while the hero rises on the knees, drawing him up out of the hole)
    hero.setHandTarget?.('R', null, { blend: 0.3 });
    hero.playOnce(this._clip(hero, 'kneelHaul', 'crouch'), { fade: 0.15 });
    await this._wait(1.05);
    if (!this._still('talk')) return;
    this._tomWhere = 'roof';
    this.companion.hold(null);
    tom.play(this._clip(tom, 'crouch', 'idle'), { fade: 0.3 });
    this.companion.position.set(s.hatch.x + 0.05, lift.roofY, s.hatch.z + 0.1);
    this._tomTo = { x: s.tom.x, z: s.tom.z, heading: s.tom.heading };
    await this._wait(0.5);
    if (!this._still('talk')) return;
    lift.hatch.setOpen(0);
    audio.play('wardrobeOpen', { intensity: 0.7, pitch: 0.8 });
    hero.play(this._clip(hero, 'crouch', 'idle'), { fade: 0.4 });
    tom.setArmPose?.(null);
    this._say(LINES3.name, 3, true, TOM);
    await this._wait(3.3);
    if (!this._still('talk')) return;
    this._say(LINES3.howUp, 2.4, true);
    await this._wait(2.7);
    if (!this._still('talk')) return;
    this._say(LINES3.lift, 5.2, true, TOM);
    this._torchTo.copy(this._local(lift.brake.anchor, _c));
    await this._wait(5.4);
    if (!this._still('talk')) return;
    this._brakeStart();
  }

  // -------------------------------------------------------------------------------------- beat: the ride

  _rideStart() {
    const { audio, ui, shake } = this.game;
    const hero = this.hero;
    const s = this._roofSpots();
    this.phase = 'ride';
    this._setBeat('ride');
    ui.flashObjective('brake');
    this._axeWhere = 'back';
    this._rigTo(s.brace.x, 0, s.brace.z, s.brace.heading, true);
    hero.play(this._clip(hero, 'rideBrace', 'crouch'), { fade: 0.2 });
    this.companion.hold(this._clip(this.tom, 'crouch', 'idle'));
    this._tomTo = { x: s.tom.x, z: s.tom.z, heading: s.tom.heading };
    this.rideTask.reset();
    this.task = this.rideTask;
    this._sideOn(false);
    this.lobby.shaft.pour.setFlow(0.8); // (they go up through it)
    const r = this._ride;
    r.jammed = r.parted = r.leapt = r.crashed = r.jumpAsked = false;
    r.frays = 0;
    r.fallV = 0;
    r.slide = 0;
    audio.play('doorBurst', { intensity: 0.8 });
    audio.play('creak', { intensity: 1 });
    shake.add(0.5);
    this._say(LINES3.up, 1.6, true, TOM);
    this.tom.setMouth('shout');
    this._after(1.2, () => this.tom.setMouth('closed'));
  }

  /** Height of the car's floor `t` seconds into the ride. */
  _carAt(t) {
    if (t <= UP.jam) {
      const d = t <= UP.tAcc ? 0.5 * RIDE.accel * t * t : UP.dAcc + (t - UP.tAcc) * RIDE.speed;
      return STUCK + Math.min(UP.dist, d);
    }
    if (t <= UP.part) return SH.jam;
    const tau = t - UP.part;
    return SH.jam - 0.5 * RIDE.drop * tau * tau;
  }

  _updateRide(dt) {
    const { ui, input, audio, shake } = this.game;
    const t = this.rideTask;
    const r = this._ride;
    const hero = this.hero;
    const lift = this.lobby.lift;
    const shaft = this.lobby.shaft;
    if (this.task !== t) return;
    const snap = readInput(input, this._snap);
    t.step(dt, snap);
    const time = t.time;
    this.carY = this._carAt(time);
    const rising = time < UP.jam;
    if (rising) {
      shake.add(0.035);
      lift.shudder(0.25);
    }

    // what comes at them
    const a = t.active;
    if (t.cue === 'warn') {
      if (t.cueId === 'pour') this._say(LINES3.holdOn, 1.2, true);
      else if (t.cueId === 'tom') this._say(LINES3.tomGrab, 1, true);
      else if (t.cueId === 'joist') this._say(LINES3.down, 1.2, true);
      else if (t.cueId === 'jump') this._say(LINES3.jump, 1.4, true);
      audio.play('uiMove', { volume: 0.6 });
    }
    if (t.cue === 'open' && t.cueId === 'pour') {
      shaft.pour.pulse(0.8);
      audio.play('waterSurge', { intensity: 0.9 });
      shake.add(0.3);
    }
    // the boy slides for the edge when the water hits; F brings him back
    if (a && a.id === 'tom') r.slide = Math.min(1, r.slide + dt * 2.2);
    else r.slide = Math.max(0, r.slide - dt * 3);
    if (t.hitId) {
      audio.play('uiConfirm', { volume: 0.5 });
      if (t.hitId === 'tom') r.slide = 0;
    }
    if (t.slip) {
      this._slips++;
      const hurt = RIDE.hurt[t.slip];
      if (hurt) {
        this._hurt(hurt, t.slip === 'joist' ? 'blow' : 'water');
        shake.add(0.45);
        audio.play('impact', { intensity: 0.9 });
        hero.setMouth('open');
        this._after(0.5, () => hero.setMouth('closed'));
      }
    }
    // the hero's body
    const held = (id) => a && a.id === id && t.state === 'open' && t.answered;
    const want = held('joist') || (a && a.id === 'joist' && snap.down.S) ? 'duck' : time >= UP.part ? 'edgeCrouch' : 'rideBrace';
    const clip = this._clip(hero, want, 'crouch');
    if (hero.current !== clip) hero.play(clip, { fade: 0.14 });
    hero.setAct?.(held('pour') || (a && a.id === 'pour' && snap.down.Shift) ? 1 : rising ? 0.45 : 0.1);

    // the jam
    if (!r.jammed && time >= UP.jam) {
      r.jammed = true;
      lift.jam();
      shaft.topPour.setFlow(1);
      audio.play('impact', { intensity: 1 });
      audio.play('doorBurst', { intensity: 1, pitch: 0.7 });
      shake.add(0.9);
      this._lurch = 1;
      this._after(0.7, () => this.phase === 'ride' && this._say(LINES3.there, 1.4, false, TOM));
      this._after(1.5, () => this.phase === 'ride' && this._say(LINES3.aDeck, 2.2, true));
    }
    // the rope, strand by strand
    if (r.jammed && !r.parted) {
      const k = (time - UP.jam) / RIDE.hang;
      const strands = k > 0.85 ? 3 : k > 0.6 ? 2 : k > 0.32 ? 1 : 0;
      if (strands > r.frays) {
        r.frays = strands;
        lift.rope.fray(strands / 3);
        audio.play('hammer', { intensity: 0.5, pitch: 1.6 + 0.2 * strands });
        shake.add(0.15);
        if (strands === 2) this._say(LINES3.rope, 1.2, true, TOM);
      }
      if (time >= UP.part) {
        r.parted = true;
        lift.rope.part();
        audio.play('creak', { intensity: 1, pitch: 1.3 });
        audio.play('scrape', { intensity: 1 });
        shake.add(0.6);
        // the two of them crouched side by side at the lobby-side edge, facing the open gate as the car drops: the
        // hero's left hand on the boy's back, the boy with the cage's ring in his fist (clips edgeCrouch /
        // edgeCrouchBoy); the picture goes into the lobby, low, looking back at the gate
        this._rigTo(JUMP.hero.x, 0, JUMP.hero.z, Math.PI, true);
        this.hero.play(this._clip(this.hero, 'edgeCrouch', 'crouch'), { fade: 0.2 });
        this._tomWhere = 'leap';
        this.tom.setArmPose?.(null);
        this.companion.hold(this._clip(this.tom, 'edgeCrouchBoy', 'crouch'));
        this.companion.position.set(JUMP.tom.x, lift.roofY, JUMP.tom.z);
        this.companion.heading = Math.PI;
        this._cageWhere = 'tom';
        this._side.on = false;
        this._setShots(LEAP_SHOTS);
      }
    }
    if (r.parted) {
      shake.add(0.05);
      lift.shudder(0.6);
    }
    lift.setY(this.carY);

    // the jump (a press a moment early is held until the roof is low enough to go out under the gate's head)
    if (t.hitId === 'jump') this._ride.jumpAsked = true;
    if (this._ride.jumpAsked && lift.roofY <= RIDE.jump[0] + 0.001) {
      this.task = null;
      ui.hideMash();
      ui.setRing(null);
      this._leapStart(time);
      return;
    }
    if (t.failed) {
      this.task = null;
      ui.hideMash();
      ui.setRing(null);
      this._carTakesThem();
      return;
    }
    const hint = a ? HINTS3[a.id] : rising ? 'Hold on' : r.parted ? HINTS3.jump : '...';
    ui.showMash({ label: 'Ride the car', progress: t.progress, stage: 0, stages: 1, keys: t.keys(), hint });
    if (a && t.state === 'warn' && !a.hold) {
      // a ring that closes on the moment
      if (a.id === 'jump') this._project(LX, 1.05, HZ - 0.05, _px);
      else this._project(this._rig.x, lift.roofY + 1.0, this._rig.z, _px);
      ui.setRing(_px.onScreen ? _px : { x: this.game.viewport.width / 2, y: this.game.viewport.height * 0.45 }, t.closing, { label: a.key === 'Space' ? 'Space' : a.key });
    } else if (a && a.id === 'jump' && t.state === 'open') {
      this._project(LX, 1.05, HZ - 0.05, _px);
      ui.setRing(_px.onScreen ? _px : { x: this.game.viewport.width / 2, y: this.game.viewport.height * 0.45 }, 0, { label: 'Space', state: 'go' });
    } else ui.setRing(null);
  }

  /**
   * THE LEAP. Out through B deck's gate as the falling roof passes it. Both figures push off the roof with their legs
   * (the hero shoving the boy out ahead with her left hand), each then follows ONE ballistic arc forward and down
   * through the opening, lands (her hands then her front, sliding on the wet carpet; he on his hand and over his
   * shoulder in a roll), and the two scramble up. The cage flies out of the boy's fist and rolls away across the floor.
   * Driven frame by frame from update() (_updateLeap): the clips gateLeap / gateTumble pose the bodies (characters/
   * clips.js LEAP / TUMBLE: the hips' path in the clip's frame), the level carries the hips along the path. The
   * flight is filmed in slow motion (LEAP_SLOW).
   */
  _leapStart(rideTime) {
    const { audio, shake } = this.game;
    const lift = this.lobby.lift;
    const L = this._leap;
    this.phase = 'land';
    this._cinema(true);
    this._setShots(LEAP_OUT_SHOTS);
    audio.play('uiConfirm', { volume: 0.6 });
    audio.play('stepDry', { volume: 1, pitch: 0.5 });
    shake.add(0.2);
    L.on = true;
    L.t = 0;
    L.rideTime = rideTime;
    L.done = false;
    L.after = false;
    const roof = lift.roofY;
    const body = (b, x, z, figure, clip, spec) => {
      b.phase = 'push';
      b.t = 0;
      b.x0 = x;
      b.z0 = z;
      b.spec = spec;
      b.figure = figure;
      b.tau = 0;
      b.tauF = 0.3;
      b.vh = 0;
      b.hips.set(x, roof + spec.hipY(0), z);
      b.pos.set(x, roof, z);
      figure.playOnce(this._clip(figure, clip, 'jump'), { fade: 0.06 });
    };
    body(L.hero, this._rig.x, this._rig.z, this.hero, 'gateLeap', LEAP);
    body(L.tom, this.companion.position.x, this.companion.position.z, this.tom, 'gateTumble', TUMBLE);
    this._rig.ride = false;
    this._tomWhere = 'leap';
    this.companion.hold(null);
    this.companion.heading = Math.PI;
    // the water on the roof and A deck's pour come out with them; his torch goes where they are going
    this.lobby.water.gush?.(1);
    this._torchTo.set(LX + 0.1, 0.1, 0.4);
    this.lobby.shaft.topPour.setFlow(1);
  }

  /** One figure's path: the push off the roof, the arc, the slide or the roll to a stop. dir: -Z (out of the well). */
  _leapBody(b, dt, roofY, carV) {
    const S = b.spec;
    b.t += dt;
    if (b.phase === 'push') {
      const t = Math.min(b.t, S.push);
      const d = S.drive(t) - S.drive0;
      // (the hips never go under the lobby floor's level with the body: a late press leaves the legs reaching
      // back down to the roof's edge in the well)
      b.hips.set(b.x0, Math.max(roofY + S.hipY(t), S.hipTouch + 0.12), b.z0 - d);
      b.pos.set(b.hips.x, b.hips.y - S.hipY(t), b.hips.z);
      if (b.t >= S.push) {
        // toe-off: the legs' drive and the car's own fall make the one velocity the body keeps
        b.v.set(0, carV + (2 * (S.hip1 - S.hip0)) / S.push, -(2 * (S.drive1 - S.drive0)) / S.push);
        b.p1.copy(b.hips);
        const g = 9.8;
        const h = Math.max(0, b.p1.y - S.hipTouch);
        b.tauF = Math.max(0.12, (b.v.y + Math.sqrt(b.v.y * b.v.y + 2 * g * h)) / g);
        b.tau = b.t - S.push;
        b.figure.setSpeed(clamp(S.flight / b.tauF, 0.4, 2.5));
        b.phase = 'fly';
      }
      return;
    }
    if (b.phase === 'fly') {
      b.tau += dt;
      const tau = Math.min(b.tau, b.tauF);
      b.hips.set(b.p1.x + b.v.x * tau, b.p1.y + b.v.y * tau - 4.9 * tau * tau, b.p1.z + b.v.z * tau);
      const clipT = S.push + (tau / b.tauF) * S.flight;
      b.pos.set(b.hips.x, b.hips.y - S.hipY(clipT), b.hips.z);
      if (b.tau >= b.tauF) {
        b.phase = 'slide';
        b.figure.setSpeed(1);
        b.vh = Math.abs(b.v.z);
        b.pos.y = 0;
        b.landed = true;
      }
      return;
    }
    if (b.phase === 'slide') {
      // (sliding on the front on wet carpet / rolling: the speed is lost in about half a second)
      b.vh = Math.max(0, b.vh - (b === this._leap.hero ? 5.2 : 4.0) * dt);
      b.pos.z -= b.vh * dt;
      b.pos.y = 0;
      if (b.vh <= 0) b.phase = 'still';
    }
  }

  _updateLeap(dt) {
    const L = this._leap;
    if (!L.on || this.phase !== 'land') return;
    const { audio, shake } = this.game;
    const lift = this.lobby.lift;
    const r = this._ride;
    L.t += dt;
    if (L.after) return; // (the scene after it moves them now)
    // the car: still screeching down on the wrecked safety gear while they push off it; free once they have left
    const pushing = L.hero.phase === 'push' || L.tom.phase === 'push';
    if (pushing) {
      L.rideTime += dt;
      this.carY = this._carAt(L.rideTime);
      lift.setY(this.carY);
    } else if (!r.leapt) {
      r.leapt = true;
      r.fallV = RIDE.drop * (L.rideTime - UP.part);
    }
    const carV = -RIDE.drop * (L.rideTime - UP.part);
    const roofY = lift.roofY;
    const hb = L.hero;
    const tb = L.tom;
    const was = hb.phase;
    const wasT = tb.phase;
    this._leapBody(hb, dt, roofY, carV);
    this._leapBody(tb, dt, roofY, carV);
    // the hero: the rig carries her group
    const rg = this._rig;
    rg.x = hb.pos.x;
    rg.y = hb.pos.y;
    rg.z = hb.pos.z;
    rg.heading = Math.PI;
    // the boy
    const c = this.companion;
    c.position.copy(tb.pos);
    c.heading = Math.PI;
    // landing: the sounds, the shake, the cage let go, the two soaked
    if (wasT === 'fly' && tb.phase !== 'fly') {
      audio.play('splash', { intensity: 0.7 });
      audio.play('impact', { intensity: 0.4, pitch: 1.3 });
      this._cageFree(tb);
      this.tom.setWet?.(1);
      this.tom.setWetLevel?.(1.4);
    }
    if (was === 'fly' && hb.phase !== 'fly') {
      audio.play('splash', { intensity: 1 });
      audio.play('impact', { intensity: 0.6 });
      shake.add(0.35);
      this.hero.setWetLevel(1.7);
    }
    // the slow motion: from the push to the touch-down, the picture runs at LEAP_SLOW
    const flying = hb.phase === 'fly' || (hb.phase === 'push' && hb.t > LEAP.push - 0.08);
    L.slowTo = flying ? LEAP_SLOW : 1;
    // both down and still, and their clips played out: on with the scene
    if (!L.after && hb.phase === 'still' && tb.phase === 'still' && hb.t > LEAP.duration + 0.05 && tb.t > TUMBLE.duration + 0.05) {
      L.after = true;
      this._afterLeap();
    }
  }

  /** The cage leaves the boy's fist at his touch-down and goes on by itself: through the air, then over and over. */
  _cageFree(tb) {
    const cg = this._cageBody;
    const cage = this.parrot.group;
    this._cageWhere = 'free';
    // its centre (about 0.22 under the ring), the boy's speed and a little of the throw
    cg.c.copy(cage.position);
    cg.c.y -= 0.22;
    // (flung out to his left, away from the hero and off his own line, so the roll does not go over it)
    cg.v.set(-2.3, 1.0, -Math.max(1.2, Math.abs(tb.v.z) * 0.5));
    cg.air = 0;
    cg.roll = 0;
    cg.down = false;
    cg.axis.set(1, 0, 0);
    this.parrot.flap?.(1);
  }

  /** The cage, free: its centre falls, bounces once, and rolls like a little barrel to a stop. */
  _updateCage(dt) {
    const cg = this._cageBody;
    const R = 0.15;
    cg.air += dt;
    cg.v.y -= 9.8 * dt;
    cg.c.addScaledVector(cg.v, dt);
    const tip = Math.min(1, cg.air / 0.35);
    const rest = lerp(0.24, R, tip);
    if (cg.c.y < rest) {
      cg.c.y = rest;
      if (cg.v.y < -0.6) {
        cg.v.y *= -0.3;
        this.game.audio.play('scrape', { intensity: 0.4, pitch: 1.6, volume: 0.6 });
        this.parrot.flap?.(1);
      } else cg.v.y = 0;
      cg.down = true;
      const k = Math.exp(-1.6 * dt);
      cg.v.x *= k;
      cg.v.z *= k;
    }
    // (on its side: the axis across the way it rolls)
    const sp = Math.hypot(cg.v.x, cg.v.z);
    if (sp > 0.05) cg.axis.set(-cg.v.z / sp, 0, cg.v.x / sp);
    cg.roll += (sp / R) * dt * (cg.down ? 1 : 0.5);
    _q.setFromUnitVectors(_UP, cg.axis);
    this._cageQ.identity().slerp(_q, tip);
    _qb.setFromAxisAngle(cg.axis, cg.roll);
    this._cageQ.premultiply(_qb);
    const cage = this.parrot.group;
    cage.quaternion.copy(this._cageQ);
    // the ring: up the cage's own axis from its centre
    _v.set(0, 0.22, 0).applyQuaternion(this._cageQ);
    cage.position.copy(cg.c).add(_v);
  }

  /** Down and still: the boy goes to fetch the cage, a word or two, and the hero is free again. */
  async _afterLeap() {
    const { audio, ui } = this.game;
    const hero = this.hero;
    const tom = this.tom;
    const c = this.companion;
    const hb = this._leap.hero;
    this._unrig(hb.pos.x, hb.pos.z, Math.PI);
    this.player.inputEnabled = false;
    this._tomWhere = 'follow';
    c.teleport(this._leap.tom.pos.x, this._leap.tom.pos.z, Math.PI);
    c.hold('idle');
    this._parrotSays(LINES3.parrot3, 1.6);
    await this._wait(1.0);
    if (!this._still('land')) return;
    // he fetches the cage
    const cg = this._cageBody.c;
    await c.walkTo(cg.x + 0.32, cg.z + 0.22, { speed: 1.3, heading: -2.2 });
    if (!this._still('land')) return;
    this._cageWhere = 'tom';
    this.parrot.group.quaternion.identity();
    tom.setArmPose?.('carryCage');
    c.hold('idle');
    this._say(LINES3.again, 2, true, TOM);
    if (tom.clips.includes('cheer')) tom.playOnce('cheer', { fade: 0.15 });
    await this._wait(2.2);
    if (!this._still('land')) return;
    this._say(LINES3.no, 1.2, true);
    await this._wait(1.3);
    if (!this._still('land')) return;
    this._leap.on = false;
    this._cinema(false);
    this._endShots(0.9);
    ui.flashObjective('ride');
    audio.play('objective');
    saveCheckpoint('lobby', this.health.value);
    this._setBeat('lobby');
    this.companion.follow(this.player);
    this.things.setEnabled('exit', true);
    this.cam.yaw = Math.PI / 2;
    hero.setLookTarget(null);
    this._release();
  }

/** The jump missed: the car takes them down the well with it. */
  async _carTakesThem() {
    const { audio, shake } = this.game;
    this.phase = 'land';
    this._ride.leapt = true;
    this._ride.fallV = Math.max(1, RIDE.drop * (this.rideTask.time - UP.part));
    this._side.on = false;
    this._lost = 'car';
    this._rig.ride = true;
    audio.play('scrape', { intensity: 1 });
    shake.add(0.8);
    await this._wait(0.9);
    if (this._disposed) return;
    this.health.damage(1000, 'fall');
    this._die();
  }

  // -------------------------------------------------------------------------------------- beat: the doors

  async _doorsSequence() {
    const { ui } = this.game;
    const p = this.player;
    const c = this.companion;
    this._take('doors', 'doors');
    await p.walkTo(A.boltStand.x - 0.5, A.boltStand.z, { heading: BOW });
    if (!this._still('doors')) return;
    c.walkTo(A.boltStand.x - 1.1, A.boltStand.z + 0.7, { speed: 1.4, heading: BOW });
    this._setShots(CHALK_SHOTS);
    this._cinema(true);
    this._torchTo.set(HX, 1.4, 0);
    this._say(LINES3.chalk, 3.8, true);
    await this._wait(4.2);
    if (!this._still('doors')) return;
    this._say(LINES3.noOther, 2.2, true);
    await this._wait(2.5);
    if (!this._still('doors')) return;
    this._cinema(false);
    this._endShots(0.8);
    await p.walkTo(A.boltStand.x, A.boltStand.z, { heading: BOW });
    if (!this._still('doors')) return;
    // the axe has done its work: it is stood against the wall beside the doors, and stays there
    this._axeWhere = 'wall';
    this.game.audio.play('stepDry', { volume: 0.5, pitch: 1.4 });
    p.playAction(this._clip(this.hero, 'gripHandle', 'brace'), { loop: true, fade: 0.2 });
    this.cam.yaw = BOW - 0.35;
    this.cam.pitch = 0.2;
    this.boltTask.reset();
    this.task = this.boltTask;
    this.phase = 'bolt';
    this._hand(true);
    ui.toast(fill(HINTS3.bolt), { duration: 4.5 });
  }

  _updateBolt(dt) {
    const { ui, input, audio } = this.game;
    const t = this.boltTask;
    const exit = this.lobby.exit;
    if (this.task !== t) return;
    this._local(exit.bolt.anchor, _c);
    const snap = readInput(input, this._snap);
    snap.aim = this._pointerAt(_c.x, _c.y, _c.z, BOLT.radius);
    // the bolt is dragged across the doors: the mouse's sideways movement counts, either way
    snap.pull = Math.abs(input.pointer.dx);
    t.step(dt, snap);
    exit.bolt.setDrawn(t.progress);
    exit.setLeak(0.55 + 0.45 * t.progress);
    this.lobby.group.localToWorld(this._handR.copy(_c));
    this.hero.setHandTarget?.('R', t.phase === 'held' ? this._handR : null, { blend: 0.15, grip: 1 });
    if (t.cue === 'grip') audio.play('uiConfirm', { volume: 0.6 });
    if (t.hit && t.phase === 'held') {
      audio.play('scrape', { intensity: 0.5, volume: 0.6, pitch: 1.2 });
      ui.pulseMash(1);
    }
    if (t.slip === 'released') {
      this._slips++;
      audio.play('uiBack', { volume: 0.7 });
    }
    if (t.complete) {
      this.task = null;
      this._hand(false);
      ui.hideMash();
      this.hero.setHandTarget?.('R', null, { blend: 0.2 });
      this._burstSequence();
      return;
    }
    ui.showMash({ label: 'Draw the bolt', progress: t.progress, stage: 0, stages: 1, keys: t.keys(), hint: t.phase === 'reach' ? HINTS3.grip : 'Drag it across' });
    this._cursorState = t.phase === 'held' ? 'grip' : snap.aim <= 1 ? 'on' : 'open';
    this._cursorPower = 0;
    this._cursorLabel = '';
  }

  async _burstSequence() {
    const { audio, ui, input, shake } = this.game;
    const p = this.player;
    const hero = this.hero;
    const tom = this.tom;
    const c = this.companion;
    const exit = this.lobby.exit;
    this.phase = 'burst';
    audio.play('hammer', { intensity: 0.8, pitch: 0.7 });
    audio.play('creak', { intensity: 1 });
    exit.setLeak(1);
    shake.add(0.3);
    this._say(LINES3.bolt, 2, true);
    p.clearAction({ fade: 0.15 });
    this._setShots(BURST_SHOTS);
    // back from the doors to the port wall beside them: a hand flat on the wall, the boy held against the hip
    // (Humanoid 'holdChild': the wall is 0.4 m to the figure's left)
    // (aft of the console against that wall: room round them for the lift, and the doorway a few steps away)
    const bx = 1.45;
    const bz = -HZ + 0.42;
    c.walkTo(bx - 0.3, bz + 0.5, { speed: 2.4, heading: BOW });
    await p.walkTo(bx, bz, { heading: BOW, speed: 2.6 });
    if (!this._still('burst')) return;
    this._tomWhere = 'side';
    c.hold(this._clip(tom, 'hugSide', 'crouch'));
    p.playAction(this._clip(hero, 'holdChild', 'braceWave'), { loop: true, fade: 0.2 });
    ui.showMash({ label: 'The doors', progress: 1, stage: 0, stages: 1, keys: [{ key: 'Shift', state: 'hold' }], hint: HINTS3.burst });
    await this._wait(BURST.warn);
    if (!this._still('burst')) return;
    // the doors go
    const braced = input.isDown('brace');
    const seconds = exit.burst();
    this._floodTo = FLOOD.level;
    audio.play('doorBurst', { intensity: 1 });
    audio.play('waterSurge', { intensity: 1 });
    audio.setAmbience('cabinFlood', { fade: 1.2 });
    shake.add(1);
    this._lurch = 1;
    ui.hideMash();
    this._cinema(true); // (the brace was the last thing asked of the player in the part: from here on it is a scene)
    if (!braced) {
      this._slips++;
      this._hurt(BURST.hurt, 'water');
      p.playAction('knockdown', { fade: 0.08 });
      ui.toast(fill(HINTS3.burst), { duration: 3, tone: 'warn' });
    }
    await this._wait(Math.max(FLOOD.seconds, Number(seconds) || 0));
    if (!this._still('burst')) return;
    // The water stands over the boy's knees now; he goes up on the shoulders. First he wades round from her hip to
    // stand in front of her, facing her, the cage still in his left hand (no jump: a few steps). Then (Humanoid
    // 'liftChild' and 'mountShoulders': he stands LIFT.z in front of the hero, facing him; her hands take him under
    // the arms, his right hand on her forearm; LIFT.mountAt seconds in, his figure passes to the hero's shoulders;
    // both clips last 1.6 s) up he goes, over her head and down on to her shoulders.
    p.clearAction({ fade: 0.35 });
    // she turns from the wall toward the open doorway, the boy still at her hip (he turns with her)...
    const toDoor = Math.atan2(HX + 0.3 - p.position.x, LOBBY.exit.z - p.position.z);
    await p.face(toDoor, { duration: 0.7 });
    if (!this._still('burst')) return;
    // ...and the picture goes in close, side-on from the room
    {
      const fx = Math.sin(toDoor);
      const fz = Math.cos(toDoor);
      const ox = p.position.x;
      const oz = p.position.z;
      const sh = LIFT_SHOTS[0];
      sh.from.pos = [ox - fz * 2.15 + fx * 0.55, 1.4, oz + fx * 2.15 + fz * 0.55];
      sh.from.look = [ox + fx * 0.25, 1.25, oz + fz * 0.25];
      sh.to.pos = [ox - fz * 2.25 + fx * 0.65, 1.5, oz + fx * 2.25 + fz * 0.65];
      sh.to.look = [ox + fx * 0.25, 1.5, oz + fz * 0.25];
      this._setShots(LIFT_SHOTS);
      this.hero.group.visible = true; // (the play camera may have left her hidden: this is a placed shot)
    }
    this._tomWhere = 'lift';
    this._beside(p.position.x, p.position.z, p.heading, 0, LIFT.z, _c);
    c.hold(null);
    tom.setArmPose?.('carryCage');
    tom.play('walk', { fade: 0.2 });
    await c.walkTo(_c.x, _c.z, { speed: 0.7, heading: p.heading + Math.PI });
    if (!this._still('burst')) return;
    c.hold(null);
    c.heading = p.heading + Math.PI;
    tom.play('idle', { fade: 0.2 });
    await this._wait(0.35);
    if (!this._still('burst')) return;
    c.position.y = 0;
    // (faces apart while he goes up: he looks up past her left shoulder at where he is going, she down at her hands)
    {
      const fx = Math.sin(p.heading);
      const fz = Math.cos(p.heading);
      this.room.localToWorld(this._lookTom.set(p.position.x + fz * 0.5 - fx * 0.6, 2.6, p.position.z - fx * 0.5 - fz * 0.6));
      this.room.localToWorld(this._lookHero.set(p.position.x + fx * 0.4, 0.9, p.position.z + fz * 0.4));
      tom.setLookTarget(this._lookTom);
      hero.setLookTarget(this._lookHero);
    }
    const both = hero.clips.includes('liftChild') && tom.clips.includes('mountShoulders');
    if (both) {
      p.playAction('liftChild', { fade: 0.2 });
      tom.playOnce('mountShoulders', { fade: 0.15 });
    } else p.playAction(this._clip(hero, 'crouch', 'idle'), { loop: true, fade: 0.2 });
    await this._wait(LIFT.mountAt);
    if (!this._still('burst')) return;
    this._seatOnShoulders();
    await this._wait(1.6 - LIFT.mountAt);
    if (!this._still('burst')) return;
    this._mountShoulders(0);
    tom.setLookTarget(null);
    hero.setLookTarget(null);
    p.clearAction({ fade: 0.3 });
    // a few wading steps away from the wall toward the doorway, still in the placed shot, so that the play camera
    // has room behind them when it takes over: they stay whole and solid in the frame
    await p.walkTo(p.position.x + Math.sin(p.heading) * 1.1, p.position.z + Math.cos(p.heading) * 1.1, { heading: p.heading, speed: 0.7 });
    if (!this._still('burst')) return;
    this.hero.group.visible = true;
    this._endShots(0);
    this._wadeIn();
  }

  /**
   * The boy up on the shoulders, the lobby flooded: the player wades through the open doors with him (the water
   * still streaming in through them round the hero's legs), into the flooded vestibule; past the doorway the part
   * ends (_leaveSequence) and the chapter runs on into the flooded staircase hall.
   */
  _wadeIn() {
    const { ui } = this.game;
    const p = this.player;
    this.phase = 'roam';
    this._carrying = true;
    this._cinema(false);
    p.inputEnabled = true;
    p.jumpEnabled = false;
    this.things.enabled = false;
    // (she is already turned toward the open doorway: W takes them to it.) The camera stands further back and higher
    // with the boy up there, or his cage and his torch fill the lens.
    this.cam.yaw = p.heading;
    this._setShots(WADE_SHOTS);
    this.cam.distance = CAMERA.distance * 1.3;
    this.cam.targetHeight = CAMERA.targetHeight + 0.12;
    this.cam.enabled = false; // (the placed shot first: see _updateRoam)
    this._refreshObjectives();
    ui.toast(fill(HINTS3.wade), { duration: 4 });
  }

  /** His figure passes to the hero's shoulders mount (whatever clip he is playing). */
  _seatOnShoulders() {
    const mount = this.hero.mount ? this.hero.mount('shoulders') : null;
    if (!mount) return false;
    const c = this.companion;
    this._tomWhere = 'shoulders';
    this.tom.group.removeFromParent();
    mount.add(this.tom.group);
    c.position.set(0, 0, 0);
    c.heading = 0;
    return true;
  }

  /** The boy up on the hero's shoulders: he rides there from here on, the hero's hands on his shins. */
  _mountShoulders(blend = 0.25) {
    const hero = this.hero;
    const tom = this.tom;
    if (!this._seatOnShoulders()) return;
    this.companion.hold(this._clip(tom, 'rideShoulders', 'idle'));
    hero.setArmPose?.('carryShoulders', { blend });
    tom.setArmPose?.('carryCage');
  }

  async _leaveSequence() {
    const p = this.player;
    this.phase = 'leaving';
    this._carrying = false;
    p.inputEnabled = false;
    this.game.ui.setMarker(null);
    this.game.ui.showControls(false);
    this.game.ui.flashObjective('doors');
    // on through the vestibule, wading, toward the hall's light
    p.walkTo(HX + 1.25, LOBBY.exit.z, { speed: 0.75, heading: BOW });
    await this._wait(1.9);
    if (!this._still('leaving')) return;
    this._complete();
  }

  async _complete() {
    const { ui, audio } = this.game;
    await ui.fade(1, 1.0);
    if (this._disposed) return;
    this.phase = 'complete';
    ui.setLetterbox(false, 0);
    ui.clearSubtitle();
    const total = recordPart(2, 3, { time: this.time, damage: this.health.taken, cleanTasks: Math.max(0, 7 - this._slips), tasks: 7 });
    if (this.onNextPart) {
      // the chapter runs straight on into the grand staircase
      this.onNextPart();
      return;
    }
    ui.showHUD(false);
    audio.stopMusic({ fade: 2 });
    audio.play('levelComplete');
    const secs = Math.round(total.time);
    ui.showLevelComplete({
      chapter: CH.kicker,
      title: PART.title,
      hero: fill('{full}'),
      stats: [
        { label: 'Time', value: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` },
        { label: 'Damage taken', value: String(Math.round(total.damage)) },
        { label: 'Slips', value: String(this._slips) },
      ],
      nextTitle: null,
      onReplay: () => this.onRestart?.(null),
      onMenu: () => this.onQuit?.(),
    });
  }

  // ------------------------------------------------------------------------------------------- the set

  /** What the level moves in the set every frame: the gate; the car once the two have left it. */
  _updateSet(dt) {
    const lift = this.lobby.lift;
    const r = this._ride;
    if (this._gate !== this._gateTo) {
      this._gate = Math.abs(this._gate - this._gateTo) < 0.002 ? this._gateTo : damp(this._gate, this._gateTo, 6, dt);
      lift.setGate(this._gate);
    }
    if (r.leapt && !r.crashed && dt > 0) {
      // the car, alone (or not), falls free to the water
      r.fallV += 9.8 * dt;
      this.carY -= r.fallV * dt;
      if (this.carY <= this.shaftLevel - 0.6) {
        r.crashed = true;
        this.carY = Math.max(LOBBY.lift.shaftBottom + 0.15, this.shaftLevel - 0.6);
        lift.crash();
        this.game.audio.play('waterSurge', { intensity: 1 });
        this.game.audio.play('impact', { intensity: 1, pitch: 0.6 });
        this.game.shake.add(0.9);
      }
      lift.setY(this.carY);
    }
    this._talk = Math.max(0, this._talk - dt);
    this.parrot.setTalk?.(this._talk > 0 ? 0.6 + 0.4 * Math.sin(this._clock * 22) : 0);
  }

  /** The figure, placed by the level (in the well, on the roof, in the air). */
  _placeRig() {
    const r = this._rig;
    const g = this.hero.group;
    g.position.set(r.x, r.y + (r.ride ? this.lobby.lift.roofY : 0), r.z);
    g.rotation.y = r.heading;
    g.visible = true;
  }

  _updateHero() {
    const p = this.player;
    const depth = this._rig.on ? 0 : p.waterDepth;
    this.hero.setGroundShadow(this._rig.on ? 0 : 1 - smoothstep(0.05, 0.25, depth), p.position.y);
    if (depth > 0.02) this.hero.setWetLevel(depth);
    // the cold light on the figure in the well
    const g = this.hero.group.position;
    this.heroLight.position.set(g.x + 1.4, g.y + 1.5, g.z + 0.3);
    // (stronger on the car's roof, where the figures are small in the picture and the car under them is all lattice)
    const want = this._rig.on ? (this._rig.ride ? 2.4 : 0.9) : 0;
    this.heroLight.intensity += (want - this.heroLight.intensity) * 0.1;
    // the well's own light: beside the camera's line of sight, level with what it looks at
    const inWell = this._side.on || (this._shots === GATE_SHOTS && this._shotT > 5.2);
    if (inWell) {
      this.room.worldToLocal(_v.copy(this.camera.position));
      this.shaftLight.position.set(SH.x1 - 0.5, _v.y + 0.3, HZ + SH.depth * 0.5);
    }
    this.shaftLight.intensity += ((inWell ? 2.4 : 0) - this.shaftLight.intensity) * 0.08;
  }

  /** A wake round the hero's legs in the flooded lobby: foam and rings, stronger the faster the wading. */
  _updateWake(dt) {
    const p = this.player.position;
    const w = this._wakeAt || (this._wakeAt = { x: p.x, z: p.z, k: 0 });
    const depth = this.player.waterDepth;
    if (dt > 0) {
      const sp = Math.hypot(p.x - w.x, p.z - w.z) / dt;
      w.k = damp(w.k, depth > 0.12 && !this._rig.on ? clamp(0.25 + sp * 0.6, 0, 1) : 0, 6, dt);
    }
    w.x = p.x;
    w.z = p.z;
    this.lobby.flood.setWake?.(p.x, p.z, w.k);
  }

  /** Tom and the torch, wherever he is. */
  _updateTom(dt) {
    const lobby = this.lobby;
    const lift = lobby.lift;
    const c = this.companion;
    const tom = this.tom;
    const where = this._tomWhere;
    this._torchAim.lerp(this._torchTo, dt > 0 ? 1 - Math.exp(-4 * dt) : 1);
    if (where === 'car') {
      c.lookAt = this._rig.on ? this.hero.getBonePosition('head', _b) : null;
      c.update(dt);
      tom.update(dt);
      // (seen from the roof, straight down the beam, its full strength is only glare)
      this.torch.intensity = at(this.beat) >= at('hatch') ? 16 : TORCH_CAR;
      // he holds it up at arm's length, clear of the lattice
      this._torchPos.set(LX + 0.32, this.carY + 1.25, CAR_Z + 0.1);
      this.torch.place(this._torchPos, this._torchAim);
      return;
    }
    if (where === 'hand') {
      // hanging from the hero's hand: his figure's origin is his own right wrist (Humanoid 'dangle'), which is in
      // the hero's palm
      const m = this.hero.mount ? this.hero.mount('handR') : null;
      if (m) {
        m.getWorldPosition(_b);
        c.position.copy(this.room.worldToLocal(_b));
      } else c.position.copy(this._reach);
      c.heading = 0;
      c.update(dt);
      tom.update(dt);
    } else if (where === 'leap') {
      // crouched at the roof's edge (riding down with it), then the leap: _updateLeap puts him
      if (!this._leap.on) c.position.y = lift.roofY;
      c.lookAt = null;
      c.update(dt);
      tom.update(dt);
    } else if (where === 'roof' || where === 'side') {
      const to = this._tomTo;
      if (to) {
        c.position.x = damp(c.position.x, to.x - (where === 'roof' ? this._ride.slide * 0.42 : 0), 7, dt);
        c.position.z = damp(c.position.z, to.z + (where === 'roof' ? this._ride.slide * 0.5 : 0), 7, dt);
        c.heading = to.heading;
      }
      c.position.y = lift.roofY;
      if (this.phase === 'burst') {
        // (in the lobby, against the hero's hip: Humanoid 'hugSide')
        const p = this.player;
        this._beside(p.position.x, p.position.z, p.heading, HUG.x, HUG.z, c.position);
        c.position.y = 0;
        c.heading = p.heading + HUG.yaw * DEG;
      } else if (this._ride.leapt && where === 'side') {
        // carried through the air against the hero's hip
        const g = this.hero.group;
        this._beside(g.position.x, g.position.z, g.rotation.y, HUG.x, HUG.z, c.position);
        c.position.y = g.position.y;
        c.heading = g.rotation.y + HUG.yaw * DEG;
      }
      c.update(dt);
      tom.update(dt);
    } else {
      // on his feet in the lobby, or up on the shoulders
      const near = Math.hypot(c.position.x - this.player.position.x, c.position.z - this.player.position.z) < 2.2 && c.speed < 0.3;
      c.lookAt = where === 'follow' && near ? this.hero.getBonePosition('head', _b) : null;
      c.update(dt);
      tom.update(dt);
      tom.setGroundShadow?.(where === 'follow' ? 1 - smoothstep(0.05, 0.25, c.waterDepth) : 0, 0);
    }
    // (his torch in his fist while he is lifted: dimmer, or it is only a glare in the picture)
    this.torch.intensity = where === 'lift' ? 4 : TORCH_HAND;
    if (where === 'shoulders') {
      // up on the shoulders his torch hand rests on the hero's head: it shines ahead of the two of them, a little down
      const g = this.hero.group;
      this.hero.getBonePosition('head', _b);
      this.room.worldToLocal(_b);
      _c.set(_b.x + Math.sin(g.rotation.y) * 3, _b.y - 0.9, _b.z + Math.cos(g.rotation.y) * 3);
      this.torch.carry(tom, this.room, _c, dt);
    } else if (where === 'follow') this.torch.carry(tom, this.room, null, dt);
    else {
      // on the roof he keeps it on whatever the hero is working at
      tom.getBonePosition('handR', _b);
      this.room.worldToLocal(_b);
      this._torchPos.copy(_b);
      this.torch.place(this._torchPos, this._torchAim);
    }
  }

  /** The axe and the parrot's cage, wherever they are. */
  _updateProps(dt) {
    const hero = this.hero;
    const tom = this.tom;
    const axe = this.axe.group;
    // the axe
    axe.visible = this._axeWhere !== 'case';
    if (this._axeWhere === 'wall') {
      // done with: stood head down against the bow wall beside the doors, the haft leaning on the wall
      // (FireAxe: the haft along +Y, the head at the +Y end: +Y is turned down and 0.2 rad out from the wall)
      axe.position.set(HX - 0.09, 0.59, LOBBY.exit.z - LOBBY.exit.width / 2 - 0.42);
      axe.quaternion.copy(AXE_LEANING);
    } else if (axe.visible && hero.mount) {
      const m = hero.mount(this._axeWhere === 'hand' ? 'handR' : 'back');
      m.updateWorldMatrix(true, false);
      m.getWorldPosition(_v);
      m.getWorldQuaternion(_q);
      this.room.worldToLocal(_v);
      axe.position.copy(_v);
      this.room.getWorldQuaternion(this._roomQ || (this._roomQ = new THREE.Quaternion()));
      axe.quaternion.copy(this._roomQ).invert().multiply(_q);
      if (this._axeWhere === 'back') {
        // slung head-up across the back
        axe.rotateZ(0.5);
        axe.translateY(-0.2);
      } else axe.translateY(-AXE_SHIFT); // (the clips hold it nearer the head than the prop's own fist mark)
    } else if (axe.visible) {
      hero.getBonePosition('handR', _v);
      axe.position.copy(this.room.worldToLocal(_v));
    }
    // the parrot's cage: its ring is the group's origin
    const cage = this.parrot.group;
    const lift = this.lobby.lift;
    if (this._cageWhere === 'tom') {
      const m = tom.mount ? tom.mount('handL') : null;
      if (m) {
        m.updateWorldMatrix(true, false);
        m.getWorldPosition(_v);
      } else tom.getBonePosition('handL', _v);
      cage.position.copy(this.room.worldToLocal(_v));
      if (this.phase === 'cage') {
        // held up under the hatch for the hero to take
        cage.position.copy(this._grab);
      }
    } else if (this._cageWhere === 'hand') cage.position.copy(this._reach);
    else if (this._cageWhere === 'roof') {
      const s = this._roofSpots();
      _v.set(s.cage.x, lift.roofY + 0.47, s.cage.z);
      if (dt > 0) cage.position.lerp(_v, 1 - Math.exp(-9 * dt));
      else cage.position.copy(_v);
    } else if (this._cageWhere === 'floor') {
      _v.set(A.landStand.x + 1.25, 0.47, A.landStand.z + 0.35);
      if (dt > 0) cage.position.lerp(_v, 1 - Math.exp(-7 * dt));
      else cage.position.copy(_v);
    } else if (this._cageWhere === 'free' && dt > 0) this._updateCage(dt);
    this.parrot.update?.(dt, this._clock);
    // (free, it is a rigid thing rolling over: its own swing under the ring is not wanted)
    if (this._cageWhere === 'free' && this.parrot.cage) this.parrot.cage.quaternion.identity();
  }

  // ------------------------------------------------------------------------------------------- the picture

  /** The cut-away into the well, from outside its bow wall. `snap`: cut to it; otherwise ease. */
  _sideOn(snap) {
    const s = this._side;
    if (!s.on || snap) s.fresh = true;
    s.on = true;
    this.cam.enabled = false;
  }

  _sideOff(blend = 0.9) {
    const s = this._side;
    if (!s.on) return;
    s.on = false;
    this.cam.enabled = true;
    if (blend > 0) this.cam.blendFromCurrent(blend);
    else this.cam.snap();
  }

  _placeSide(dt) {
    const s = this._side;
    const lift = this.lobby.lift;
    const g = this.hero.group.position;
    const p = this.phase;
    const vx = SH.view.x;
    const vz = SH.view.z;
    let fov = 44; // (the well is a tall narrow slot: a longer lens fills more of the picture with it)
    if (p === 'mount' || p === 'climb') {
      // the climber, face on through the ladder, a little from above so the car and the water show under him
      s.toPos.set(vx - 0.9, g.y + 2.05, vz - 0.25);
      s.toLook.set(1.2, g.y + 0.75, 3.6);
      s.lambda = 3.2;
    } else if (p === 'ride') {
      // (riding up with them; once it has jammed, a little higher, to take in the joist and A deck's gate)
      const up = this.rideTask.time < UP.jam;
      s.toPos.set(vx - 0.9, lift.roofY + (up ? 0.95 : 1.7), vz + 0.3);
      s.toLook.set(0.75, lift.roofY + (up ? 0.75 : 1.2), 3.75);
      s.lambda = 16;
    } else if (p === 'brake') {
      // the brake is on the bow guide rail at the roof's bow edge: from outside the bow wall it is in front of the
      // hero, who swings the axe down at it toward the lens
      s.toPos.set(vx - 1.5, lift.roofY + 1.3, CAR_Z + 0.62);
      s.toLook.set(LX + 0.45, lift.roofY + 0.6, CAR_Z + 0.05);
      s.lambda = 3.5;
      fov = 46;
    } else {
      // On the roof (the hatch, the cage, the boy): from inside the well, high over the roof's starboard edge,
      // looking down on it and into the open hatch: the hero kneels at the bottom of the picture, the hatch (and the
      // boy's upturned face in it) is in the middle, the bow to the right. (From outside the bow wall the ladder and
      // the car's guide rail are in front of the figures; from a corner of the well everything is a diagonal.)
      // (From OUTSIDE the well after all, through its bow wall, but high and well to starboard: from there the
      // sight lines to the hatch pass the bow wall to starboard of both the ladder and the car's guide rail, the
      // hoist ropes are beyond the hatch, and the sea coming through C deck's gate is behind it. Inside the well
      // there is no room: every position has a wall, the ropes or the falling water in front of the lens.)
      s.toPos.set(vx - 1.9, lift.roofY + 1.9, HZ + SH.depth + 0.3);
      s.toLook.set(LX, lift.roofY + 0.3, CAR_Z - 0.15);
      s.lambda = 3.5;
      fov = 40;
    }
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    if (s.fresh || !(dt > 0)) {
      s.fresh = false;
      s.pos.copy(s.toPos);
      s.look.copy(s.toLook);
    } else {
      const k = 1 - Math.exp(-s.lambda * dt);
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

  /** Where the mouse's ray meets the plane x = `x` of the set (lobby-local point in `out`); false if it does not. */
  _mouseOnPlane(x, out) {
    const { input, viewport } = this.game;
    const p = input.pointer;
    if (!p.inside) return false;
    _ndc.set((p.x / viewport.width) * 2 - 1, -((p.y / viewport.height) * 2 - 1));
    this._ray.setFromCamera(_ndc, this.camera);
    _m.copy(this.lobby.group.matrixWorld).invert();
    const o = _a.copy(this._ray.ray.origin).applyMatrix4(_m);
    const d = _b.copy(this._ray.ray.direction).transformDirection(_m);
    if (Math.abs(d.x) < 1e-5) return false;
    const t = (x - o.x) / d.x;
    if (t <= 0) return false;
    out.set(x, o.y + d.y * t, o.z + d.z * t);
    return true;
  }

  /** Where the mouse's ray meets the level plane y = `y` of the set (lobby-local point in `out`); false if it does not. */
  _mouseOnLevel(y, out) {
    const { input, viewport } = this.game;
    const p = input.pointer;
    if (!p.inside) return false;
    _ndc.set((p.x / viewport.width) * 2 - 1, -((p.y / viewport.height) * 2 - 1));
    this._ray.setFromCamera(_ndc, this.camera);
    _m.copy(this.lobby.group.matrixWorld).invert();
    const o = _a.copy(this._ray.ray.origin).applyMatrix4(_m);
    const d = _b.copy(this._ray.ray.direction).transformDirection(_m);
    if (Math.abs(d.y) < 1e-5) return false;
    const t = (y - o.y) / d.y;
    if (t <= 0) return false;
    out.set(o.x + d.x * t, y, o.z + d.z * t);
    return true;
  }

  /** The hand's ring, where the mouse is. */
  _updateCursor() {
    const { input, ui } = this.game;
    const p = input.pointer;
    if (!p.inside) {
      ui.setCursor(null);
      return;
    }
    ui.setCursor(p, { state: this._cursorState || 'open', label: this._cursorLabel || '', power: this._cursorPower || 0 });
  }

  _onStep(e) {
    const { audio } = this.game;
    const d = e.depth;
    audio.play(d < 0.04 ? 'stepDry' : d < 0.35 ? 'stepWet' : 'stepWade', { volume: e.running ? 1 : 0.75, pitch: 0.92 + Math.random() * 0.16 });
  }

  // ------------------------------------------------------------------------------------------- debug

  /** debug.skipTo: put the world at the start of a beat (tests must not depend on walking or fast fingers). */
  _skipTo(beat) {
    if (!BEATS3.includes(beat) || this.phase === 'complete' || this.phase === 'dead') return false;
    const { ui } = this.game;
    ui.hideMash();
    ui.showPrompt(null);
    ui.setMarker(null);
    ui.setLetterbox(false, 0);
    ui.showHUD(true);
    ui.showControls(true);
    this._world(beat);
    this.player.inputEnabled = !this._rig.on;
    this.player.jumpEnabled = !this._rig.on;
    this.things.enabled = true;
    this.cam.enabled = true;
    this.cam.yaw = this.player.heading;
    this.cam.snap();
    this._refreshObjectives();
    if (beat === 'gate') this._gateSequence();
    else if (beat === 'lock') this._takeAxe();
    else if (beat === 'climb') this._mountSequence();
    else if (beat === 'hatch') {
      // on the roof, the climb done
      const s = this._roofSpots();
      this._rigTo(s.kneel.x, 0, s.kneel.z, s.kneel.heading, true);
      this._sideOn(true);
      this._take('hatch', 'hatch');
      this.lobby.lift.hatch.setOpen(1);
      this.companion.hold(this._clip(this.tom, 'reachUp', 'idle'));
      this._after(0.2, () => this._still('hatch') && this._gripStart('cage'));
    } else if (beat === 'brake') {
      this._sideOn(true);
      this._brakeStart();
    } else if (beat === 'ride') {
      this._sideOn(true);
      this._tomWhere = 'roof';
      this._rideStart();
    } else if (beat === 'doors') this._doorsSequence();
    return true;
  }

  dispose() {
    if (this._disposed) return;
    super.dispose();
    this._offStep?.();
    this._offBlur?.();
    this.player.dispose();
    this.cam.dispose();
    this.companion.dispose();
    this.torch.dispose();
    this.tom.group.removeFromParent();
    this.tom.dispose();
    this.hero.dispose();
    this.parrot.group.removeFromParent();
    this.parrot.dispose?.();
    this.axe.group.removeFromParent();
    this.axe.dispose?.();
    this.heroLight.removeFromParent();
    this.shaftLight.removeFromParent();
    this.lobby.dispose();
  }
}
