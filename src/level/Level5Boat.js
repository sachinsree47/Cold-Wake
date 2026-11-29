// =====================================================================================================
// Level5Boat - Part 5, "The Drowned Deck" (the first part of chapter 3, "The Message"): the A deck passage runs
// downhill into black water with a live cable spitting into it; the fuse board; then a wardrobe heaved over on to its
// back for a boat, the boy in its bow with his torch, and the paddle down the dark passage: what is afloat, the
// ship's lurch and the bailing with a top hat, the pipe and the second doorway with heads down, the furniture choking
// the last compartment; the deck head coming down to the water and the two on their backs under it; the lay-light
// broken, the boy lifted through, and Ward hauled out after him.
// FILM BEATS (29 Nov 2026, the owner: "actionable movie realistic scenes when the task is completed"): each task's end
// is a short letterboxed shot from a camera the level places, one continuous movement run frame by frame in level time
// (_run), then control comes back: _overBeat (the wardrobe goes over and floats), _glassBeat (the glass comes down),
// _liftSequence (the boy up through the lay-light), _goesBeat (the boat swept from under Ward, left hanging), and
// _outSequence (hauled out on to the deck above). No camera shake anywhere in the part.
// THE CHASE CAMERAS (_chasePush, _chaseBoat) are low (under the deck head's pipes and lamps) and _clearLens keeps the
// lens off the steel: wherever the sight line to Ward crosses a bulkhead it goes through the doorway's opening above
// the water (behind the low second doorway the lens comes right down to the water), and the arm shortens if it must.
// PROPS: _props puts the paddle and the hat where the clips want them (PADDLE.inTop in the top hand's mount, DUCKB.board
// against the side, STRIKE.inR, BAIL.hat), easing every change of holder from where the prop was.
// (The third Part 5, 28 Nov 2026: see script5.js for why. No swimming, and nothing is seen from under water.)
//
// CONTRACT (used by states/Level5State.js and the tests):
//   new Level5Boat(game)
//   async build()                     the set, the hero, Tom and his torch, the camera
//   scene, camera
//   start({ checkpoint, carry })      begin the part, or take it up again at 'wardrobe' | 'ride' | 'well'
//   update(dt)
//   phase: 'intro' | 'roam' | 'shock' | 'fuses' | 'heave' | 'launch' | 'push' | 'board' | 'ride' | 'bump' | 'crawl' |
//          'glass' | 'lift' | 'hang' | 'out' | 'leaving' | 'complete' | 'dead'
//   beat: one of script5.js BEATS5
//   time: number                      seconds of gameplay so far
//   onRestart(checkpoint | null), onQuit, onNextPart     set by the state. onNextPart: the chapter runs straight on
//   room, set, hero, player, cam, tom (Humanoid), companion, torch     the pieces, for the tests
//   health, things, task
//   line                              where the sea meets the passage floor (x): the clock of the part
//   boat: { x, z, v, duck, aboard }   the wardrobe afloat: where it is, its way, how far down the heads are (0..1)
//   debug: { info(), teleport(x, z, heading), skipTo(beat), winTask(), setLine(x | null), boatTo(x, z), point(x, y, z),
//            screen(what) }
//   dispose()
// Objective ids in the HUD list: 'cable', 'wardrobe', 'ride', 'well', 'door'.
//
// HOW IT RUNS (docs/story.md, Part 5; data in script5.js). All positions are PASSAGE-LOCAL (config DROWNED: +X = the
// bow = downhill, +Z starboard; the floor flat at y = 0, the deck head at 2.4, the deck above at 2.6). The room root
// is tilted, so the sea is a sloping plane here: set.water.levelAt(x) above the floor.
//   intro      the passage, the sign, the water, the cable
//   roam       on foot. Into the water while the cable is live = a shock.
//   fuses      FuseTask at the board, in a close shot of it: the mouse throws the switches
//   heave      GripTask: the wardrobe's edge taken with the mouse and pushed away, over on to its back
//   launch     (a cut) the boy in the bow; then `push`: W wades it through the first doorway; `board`: Ward climbs in
//   ride       the mouse button paddles, the mouse steers, Shift gets the heads down. A doorway taken off the middle
//              scrapes; a head left up meets its top. What is afloat is run into and shoved aside.
//   crawl      GripTask: on their backs under the deck head, the boat walked along it by stroking the mouse
//   glass      StrikeTask: the lay-light's glass, from below
//   lift       the boy lifted through; then `hang`: GripTask, the rim taken and Ward hauled out as the well fills
//   roam       (beat 'door', on the deck above) F at the door marked WIRELESS
// THE WATER NEVER WAITS: its edge creeps aft the whole time, and afloat that is the clock: when the deck head has
// come down too near the water for the boat to get under it to the lay-light, the part is lost (SHUT).
// =====================================================================================================

import * as THREE from 'three';
import { CAMERA, CHAPTERS, DROWNED, PARTS } from '../config.js';
import { applyAttitude } from '../core/attitude.js';
import { CollisionWorld } from '../core/collision.js';
import { DEG, clamp, damp, lerp, mulberry32, smoothstep } from '../core/mathx.js';
import { fill, getProfile } from '../core/profile.js';
import { getFlag, recordPart, retryHealth, saveCheckpoint, setFlag } from '../core/progress.js';
import { DrownedDeck } from '../world/drowned/DrownedDeck.js';
import { Humanoid } from '../characters/Humanoid.js';
import * as POSES from '../characters/clips.js';
import { PlayerController } from '../player/PlayerController.js';
import { ThirdPersonCamera } from '../player/ThirdPersonCamera.js';
import { FuseTask, GripTask, StrikeTask, readInput } from '../tasks/index.js';
import { PartBase } from './PartBase.js';
import { Companion } from './Companion.js';
import { Torch } from './Torch.js';
import { BEATS5, BOAT, CABLE, CRAWL, DOMINO, FUSES, GAME_OVER5, GLASS, HAUL, HEAVE, HINTS5, LEAK, LINES5, OBJECTIVES5, SEA, SHUT, TOM } from './script5.js';

const CH = CHAPTERS[2]; // chapter 3
const PART = PARTS[4]; // part 5
const D = DROWNED;
const PLAYING = new Set(['roam', 'shock', 'fuses', 'heave', 'push', 'ride', 'bump', 'force', 'crawl', 'glass', 'hang']);
const PAUSABLE = new Set([...PLAYING, 'intro', 'launch', 'board', 'lift', 'out']);
const AFLOAT = new Set(['ride', 'bump', 'force', 'crawl']); // the phases in which the clock can shut the way
const MUSIC = { passage: 0.3, fuses: 0.45, wardrobe: 0.45, launch: 0.55, ride: 0.8, ceiling: 1, well: 0.9, out: 1, door: 0.4 };
const at = (beat) => BEATS5.indexOf(beat);
const BOW = Math.PI / 2; // heading forward, downhill (+X)
const AFT = -Math.PI / 2;
const TAN = Math.tan(D.trimDeg * DEG);
const HEAD = D.height; // the deck head
const UPPER = D.stairs.rise; // the floor of the deck above
const WELL = D.well;
const WELL_X = (WELL.x0 + WELL.x1) / 2;
const BH1 = D.bulkheads[0];
const BH2 = D.bulkheads[1];
const DOOR_HALF = D.door.halfZ;
const DOOR_TOP = D.door.top;
const HALF = { length: 0.95, width: 0.43 }; // the boat (the set's own numbers are used when it gives them)
const STOP_X = WELL.x1 - HALF.length - 0.05; // where the boat lies under the lay-light: its bow just short of the well's forward edge
const TORCH = { lit: 9, dark: 20, foot: 6, board: [1.6, 3.2], close: 3.5, heave: 6, lens: 0.3 }; // close: in close quarters; lens: its disc's brightness there // the torch's strength: lamps alight, lamps out; held on the fuse board
// The fuse board's close shot: square on, a little aft of its middle (the hero stands at its forward end, an arm
// reaching in), far enough off for the twelve switches, their labels and the card, and aimed low so that all of it
// sits in the upper two thirds of the picture, clear of the words and the meter at the bottom.
const BOARD = { fov: 40, dist: 1.32, aft: 0.25, low: 0.2, stand: { x: D.fuse.x + 0.82, z: -D.halfZ + 0.45, ry: Math.PI + 0.45 }, reach: 0.52, tom: { x: D.fuse.x - 1.25, z: -0.5, ry: Math.PI - 0.7 } };
const GLOW = { dark: 0.8, boat: 0.7, beat: 1.1 }; // (boat / beat: soft fills, never a key light) // the light that goes with the two of them once the lamps are out

const INTRO_SHOTS = [
  // the sign on the port wall, the arrow forward
  { start: 0, end: 3.4, from: { pos: [1.75, 1.6, 0.8], look: [2.3, 1.55, -1.3] }, to: { pos: [1.95, 1.6, 0.7], look: [2.5, 1.55, -1.3] } },
  // and forward: the lamps, and the passage running down into the water
  { start: 3.4, end: 6.6, from: { pos: [2.3, 1.62, -0.25], look: [9, 0.7, 0.25] }, to: { pos: [3.0, 1.55, -0.15], look: [9, 0.55, 0.3] } },
  // low at the water's edge: the cable spitting on to it
  { start: 6.6, end: 30, from: { pos: [6.4, 0.55, -0.75], look: [D.cable.x, 0.9, D.cable.z] }, to: { pos: [6.8, 0.5, -0.6], look: [D.cable.x, 0.8, D.cable.z] } },
];

// Ward's feet behind the boat's middle while he pushes it: boardBoat starts with them 0.95 behind the stern anchor
// (BOARDING.path), and the anchor is 0.45 behind the middle
const PUSH_BACK = HALF.length - 0.5 + 0.95;
const BOARD_FLOOR = -(POSES.BOARDING?.floor ?? -0.63); // boardBoat's passage floor under the boat's floor (m)
const PROP_EASE = 0.35; // seconds a prop takes from one holder to the next
// where the boy's origin is from the bow anchor (0.55 from the bow end): sitting, a little further forward, so that
// the paddle's sweep clears him (the clips were checked with him 1.0 ahead of the kneeling adult); lying, his crown
// at the bow wall (0.56 from the end)
const TOM_SIT = 0.03; // (sitBoat's origin 0.52 from the bow end: any further forward his ducked head goes through it)
const TOM_LIE = -0.01;
const TOM_HAUL = { x: 0.2, z: 0.18 }; // where the boy kneels at the lip to take Ward's hand: from the rim, forward, a little to starboard (Ward rolls out to port)
// where their hands meet and hold, from the rim (passage-local): just over the lip, in front of the boy's knees;
// it comes back toward him and up as he leans back and Ward hauls
const HOLD = { x: 0.07, y: 0.1, z: 0.04, back: 0.12, up: 0.1 };
// hanging from the lay-light's rim (the `hang` clip: its origin the hands, palms +-0.08, feet 1.98 below): the hands
// a little aft of the rim's marker, the body swung a few degrees aft off the well's forward wall; hauled, the body
// comes up `up` toward the hands (the arms bend), which is where climbOut starts (its feet 1.55 under the rim)
const HANG = { dx: -0.03, pitch: -7, half: 0.08, up: 0.43 };
const CLIMB_HALF = 0.35; // climbOut's opening: its middle this far aft of its front edge (CLIMB.opening / 2)
const CLIMB_CLEAR = 0.2; // and on along the deck at the end, clear of the coaming
const RAM = { y: 0.78, z: 1.0 }; // the paddle held out over the bow to force the door: its middle, from the kneeling origin
const WOOD_DOWN = 0.06; // the heaving palms: this far under the wardrobe's top edge, flat on its side
const PADDLE_SWAP = 0.8; // seconds the paddle takes across from one side to the other (PADDLE.sides)
const _m1 = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _m3 = new THREE.Matrix4();
const _p0 = new THREE.Vector3();
const _p1 = new THREE.Vector3();
const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion();
const _s0 = new THREE.Vector3();
const _s1 = new THREE.Vector3();
const _e2 = new THREE.Euler();
const _qFlip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _px = { x: 0, y: 0, onScreen: false };
const UP = new THREE.Vector3(0, 1, 0);

export class Level5Boat extends PartBase {
  constructor(game) {
    super(game);
    this.PLAYING = PLAYING;
    this.PAUSABLE = PAUSABLE;
    this.scene.background = new THREE.Color(0x05080a);
    this.beat = 'passage';
    this.line = SEA.start;
    this.boat = { x: HEAVE.find.x, z: HEAVE.find.z, v: 0, yaw: BOW, roll: 0, pitch: 0, duck: 0, aboard: false, afloat: false, load: 0, water: 0 };
    this._bailing = 0; // 0..1: Ward is bailing (the hat in his hands, the paddle laid down)
    this._bailT = 0; // the bailing stroke's clock (seconds)
    this._bailN = 0; // hatfuls thrown
    this._lurchT = -1; // seconds since the ship lurched under the boat (-1: it has not)
    this._shoutAt = -9;
    this.fuseTask = new FuseTask(FUSES);
    this.heaveTask = new GripTask(HEAVE.grip);
    this.crawlTask = new GripTask(CRAWL.grip);
    this.glassTask = new StrikeTask({ blows: GLASS.blows, windup: GLASS.windup, minPower: GLASS.minPower, hold: GLASS.hold });
    this.haulTask = new GripTask(HAUL.grip);
    this.forceTask = new GripTask(DOMINO.grip); // (the shut watertight door: _forceBegin makes it as heavy as the water behind it)
    this._dom = null;
    this.rideTask = { progress: 0, complete: false, win: () => (this._rideWon = true), keys: () => [] }; // (the ride is its own rules: see _updateRide)

    this._lost = 'hurt';
    this._heldLine = null;
    this._rng = mulberry32(5105);
    this._upper = false; // on the deck above
    this._tomWhere = 'follow'; // 'follow' | 'boat' | 'lifted' | 'upper'
    this._record = false; // the lounge gramophone is playing
    this._cableDead = false;
    this._shockIn = 0;
    this._pick = null; // the switch under the cursor
    this._cursorState = 'open';
    this._cursorLabel = '';
    this._reachT = 0; // seconds the hero's hand stays on a switch
    this._reachX = D.fuse.x;
    this._reachW = new THREE.Vector3();
    this._fusePts = []; // [{ id, label, x, y, z }] passage-local
    this._board = { on: false, pos: new THREE.Vector3(), look: new THREE.Vector3(), aim: new THREE.Vector3() };
    this._cut = { on: false, fresh: true, fov: CAMERA.fov, pos: new THREE.Vector3(), look: new THREE.Vector3(), toPos: new THREE.Vector3(), toLook: new THREE.Vector3(), sight: new THREE.Vector3(), thread: false, rate: 3.5 };
    this._pose = ''; // what the hero is doing in the boat: 'paddle' | 'lie' | 'strike' | 'lift' | 'hang' | ''
    this._paddling = 0; // 0 resting .. 1 digging (eased)
    this._side = 1; // which side the paddle is on (+1 left)
    this._sideT = 0;
    this._rideWon = false;
    this._rideFrom = 0;
    this._lieX = 0; // where the two went down on their backs
    this._bumpT = 0;
    this._sawJam = false;
    this._warned = 0;
    this._hangY = 0;
    this._hangT = 0;
    this._tomDuck = 0;
    this._liftK = 0;
    this._tomPath = null; // { t, dur } while Tom wriggles out
    this._doorTo = 0;
    this._tapIn = 0;
    this._handL = new THREE.Vector3();
    this._handR = new THREE.Vector3();
    this._tomL = new THREE.Vector3();
    this._tomR = new THREE.Vector3();
    this._aim = new THREE.Vector3();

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
      setLine: (x) => {
        this._heldLine = x === null || x === undefined ? null : Number(x);
        if (this._heldLine !== null) this.line = this._heldLine;
      },
      // so much water in the boat (0..1); `lurch: false` keeps the ship from lurching under it
      bilge: (k, { lurch = true } = {}) => {
        this.boat.water = clamp(Number(k) || 0);
        if (!lurch) this._lurchT = 9;
        return true;
      },
      // the domino, for tests: the door's state (0 open .. 1 shut) and how long it has stood shut (s)
      door: (k, shutFor = 0) => {
        const d = this._dom;
        d.doorK = clamp(Number(k) || 0);
        d.magnet = d.doorK <= 0 ? d.magnet : false;
        d.magnetAt = d.magnet ? null : this._clock - DOMINO.hold;
        d.shutAt = d.doorK >= 1 ? this._clock - shutFor : null;
        this.set.wtDoor?.setShut?.(d.doorK);
        return true;
      },
      // put the boat somewhere (afloat phases)
      boatTo: (x, z = 0) => {
        this.boat.x = x;
        this.boat.z = z;
        this.boat.v = 0;
        return true;
      },
      point: (x, y, z) => {
        this._project(x, y, z, _px);
        this.game.input.simulatePointer(_px.x, _px.y);
        return { x: _px.x, y: _px.y, onScreen: _px.onScreen };
      },
      /**
       * Where something is on the screen now ({ x, y } in CSS px): 'fuse:7' (a switch) | 'wardrobe' (the edge taken to
       * heave it over) | 'glass' (the lay-light) | 'rim' (the rim Ward hauls out by) | 'lane:0.3' (the place on the
       * screen that steers the boat 0.3 m to starboard of the middle).
       */
      screen: (what) => {
        const w = String(what);
        if (w.startsWith('lane:')) {
          const z = Number(w.slice(5)) || 0;
          const vp = this.game.viewport;
          return { x: vp.width * (0.5 + (z / BOAT.reach) * 0.5 * 0.8), y: vp.height * 0.6, onScreen: true };
        }
        if (w.startsWith('fuse:')) {
          const f = this._fusePts.find((q) => q.id === Number(w.slice(5)));
          if (f) _a.set(f.x, f.y, f.z);
        } else if (w === 'wardrobe') this._local(this.set.boat.anchors.edge, _a);
        else if (w === 'glass') this._local(this.set.laylight.anchor, _a);
        else this._local(this.set.laylight.rim, _a);
        this._project(_a.x, _a.y, _a.z, _px);
        return { x: _px.x, y: _px.y, onScreen: _px.onScreen, state: this._cursorState };
      },
      info: () => {
        const p = this.player.position;
        const b = this.boat;
        return {
          phase: this.phase,
          beat: this.beat,
          time: this.time,
          x: b.aboard ? b.x : p.x,
          y: p.y,
          z: b.aboard ? b.z : p.z,
          task: this.task ? this.task.progress : 0,
          health: this.health.value,
          line: this.line,
          shut: SHUT,
          room: this._room(WELL.x0),
          cable: this.set.cable.live,
          fuses: this.fuseTask.done,
          righted: this.set.boat.righted,
          boat: { x: b.x, z: b.z, v: b.v, duck: b.duck, aboard: b.aboard, afloat: b.afloat },
          pose: this._pose,
          glass: this.set.laylight.cracks,
          broken: this.set.laylight.broken,
          record: this._record,
          upper: this._upper,
          tomWhere: this._tomWhere,
          sawJam: this._sawJam,
          bilge: this.boat.water,
          bailing: this._bailing > 0.5,
          hatfuls: this._bailN,
          lurched: this._lurchT >= 0,
          held: this._held,
          lamps: { main: this.set.lamps.main, emergency: this.set.lamps.emergency },
          domino: this._dom ? { order: this._dom.order.slice(), pump: this._dom.pump, magnet: this._dom.magnet, lamps: this._dom.lamps, junction: this._dom.junction, door: this._dom.doorK, backup: this._dom.backup, forced: this._dom.forced, slipped: this._dom.slipped, chain: { ...this._dom.lines } } : null,
          props: { paddle: this._propSt?.paddle.key ?? null, hat: this._propSt?.hat.key ?? null, paddleParent: this.set.boat.paddle?.parent?.name ?? null },
          padYaw: this._padYaw ?? 0,
          clip: this.hero.current,
        };
      },
    };
  }

  /** A subtitle line: the figure whose line it is talks while it is up. */
  _showLine(text, duration, urgent = false, who = null) {
    super._showLine(text, duration, urgent, who);
    const fig = who ? (who === TOM ? this.tom : null) : this.hero;
    for (const f of [this.hero, this.tom]) f?.setTalking?.(f === fig);
    this._talkUntil = this._clock + duration;
  }

  get setGroup() {
    return this.set.group;
  }

  get gameOver() {
    return { title: 'Lost with the Meridian', reason: GAME_OVER5[this._lost] || GAME_OVER5.hurt };
  }

  async build() {
    const game = this.game;
    this.room = new THREE.Group();
    this.room.name = 'RoomRoot';
    this.scene.add(this.room);
    this.set = new DrownedDeck(game);
    const set = this.set;
    this.room.add(set.group);
    const air = set.atmosphere;
    this.scene.fog = new THREE.FogExp2(air.fog.color, air.fog.density);
    this.scene.background = new THREE.Color(air.background);
    applyAttitude(this.room, D.listDeg * DEG, D.trimDeg * DEG);
    if (set.boat.half) Object.assign(HALF, set.boat.half);

    // the switches of the fuse board, as points of the passage
    this.room.updateMatrixWorld(true);
    for (const s of set.fuses.switches) {
      this._local(s.anchor, _a);
      this._fusePts.push({ id: s.id, label: s.label, x: _a.x, y: _a.y, z: _a.z });
    }

    const ground = () => (this._upper ? set.upper.floorY : 0);
    this.hero = new Humanoid({ preset: 'hero', female: getProfile().gender === 'f' });
    this.hero.setLifebelt(true);
    this.hero.setWet(1);
    this.hero.setWetLevel(1.3);
    this.room.add(this.hero.group);
    this.player = new PlayerController(game, { humanoid: this.hero, collision: set.collision });
    this.player.ground = ground;
    this.cam = new ThirdPersonCamera(game, { camera: this.camera, collision: set.collision, room: this.room, fadeTarget: this.hero.group, maxY: HEAD - 0.12 });
    this.cam.floorAt = ground;
    this.cam.follow(this.player);

    this.tom = new Humanoid({ preset: 'boy' });
    this.tom.setWet?.(1);
    this.room.add(this.tom.group);
    this.companion = new Companion(game, { humanoid: this.tom, collision: set.collision });
    this.companion.ground = ground;
    this.companion.target = this.player;
    this.torch = new Torch({ shadows: false, intensity: TORCH.lit });
    this.torch.setOn(1, true);
    this.room.add(this.torch.group);
    // a little light that goes with the two of them once the lamps are out, so that they are never a black shape
    this.glow = new THREE.PointLight(0xd8e6dc, 0, 4.6, 1.6);
    this.room.add(this.glow);

    this._offStep = this.player.on('step', (e) => this._onStep(e));
    this._offBlur = game.events.on('blur', () => {
      if (!this._disposed && !game.paused && !game.ui.modal && PLAYING.has(this.phase)) this._pause();
    });
    const add = (id, x, z, prompt, fn, radius = 1.2) => this.things.add({ id, position: { x, z }, radius, front: false, prompt, enabled: false, onInteract: fn });
    add('board', BOARD.stand.x - 0.3, BOARD.stand.z, 'Open the fuse board', () => this._fuseStart(), 1.5);
    add('wardrobe', HEAVE.stand.x, HEAVE.stand.z, 'Heave the wardrobe over', () => this._heaveStart(), 1.5);
    this._local(set.upper.anchors.doorStand, _a);
    this._doorAt = { x: _a.x, y: _a.y, z: _a.z };
    add('door', _a.x, _a.z, 'Open the door', () => this._leaveSequence(), 1.0);
    this.things.enabled = false;
    game.setBloom({ strength: 0.55, radius: 0.6, threshold: 0.78 });
  }

  start({ checkpoint = null, carry = false } = {}) {
    const { audio, ui } = this.game;
    this._carry = carry;
    audio.setAmbience('cabinFlood', { fade: 1.5 });
    audio.startLoop('spark', { volume: 0, fade: 0 });
    ui.setLetterbox(false, 0);
    const beat = checkpoint && BEATS5.includes(checkpoint) ? checkpoint : 'passage';
    if (!checkpoint) {
      setFlag('gramophone', false);
      setFlag('p5domino', null);
    }
    this._record = !!getFlag('gramophone');
    audio.playMusic(this._record ? 'waltz' : 'tension', { fade: 3, volume: this._record ? 0.55 : 1 });
    this._world(beat);
    if (checkpoint) this.health.restore(retryHealth());
    this.cam.snap();
    this._beginPlay();
    if (!checkpoint) this._introSequence();
  }

  /** A clip by name if this build of the figures has it, else the fallback. */
  _clip(figure, ...names) {
    for (let i = 0; i < names.length - 1; i++) if (figure.clips.includes(names[i])) return names[i];
    return names[names.length - 1];
  }

  /** WORLD position of an Object3D of the set, as a passage-local point. */
  _local(object, out) {
    object.getWorldPosition(out);
    return this.set.group.worldToLocal(out);
  }

  /** Air under the deck head at x (m). */
  _room(x) {
    return HEAD - Math.max(0, this.set.water.levelAt(x));
  }

  /** Put the world in the state it has at the start of a beat. */
  _world(beat) {
    const set = this.set;
    const i = at(beat);
    const p = this.player;
    const c = this.companion;
    const hero = this.hero;
    const tom = this.tom;
    const b = this.boat;
    this.beat = beat;
    this.phase = 'roam';
    this.task = null;
    this._hand(false);
    this._endShots(0);
    this._boardOff(0);
    this._cutOff(0);
    this._forget();
    this._hush();
    this.game.ui.hideMash();
    this._heldLine = null;
    this.line = { passage: SEA.start, fuses: SEA.start, wardrobe: SEA.retry.wardrobe, launch: SEA.retry.wardrobe, ride: SEA.retry.ride, ceiling: 7.25, well: SEA.retry.well, out: SEA.retry.well - 0.1, door: SEA.flood }[beat];
    set.water.setLine(this.line);
    const dead = i >= at('wardrobe');
    this._cableDead = dead;
    this.fuseTask.reset();
    if (dead) this.fuseTask.win();
    for (const s of set.fuses.switches) {
      if (dead && FUSES.need.includes(s.id)) set.fuses.pull(s.id);
      else if (this._record && s.id === 9) set.fuses.pull(s.id);
      else set.fuses.reset(s.id);
    }
    set.cable.setLive(dead ? 0 : 1);
    set.lamps.setMain(dead ? 0 : 1);
    set.lamps.setEmergency(1);
    this._domReset(beat); // (the domino: as the board was left at the checkpoint)
    set.door.setOpen(0);
    this._doorTo = 0;
    this._shockIn = 0;
    this._upper = beat === 'door';
    // the wardrobe: as found, or a boat
    const righted = i >= at('launch');
    this.heaveTask.reset();
    if (righted) this.heaveTask.win();
    this.crawlTask.reset();
    this.glassTask.reset();
    this.haulTask.reset();
    this.rideTask.progress = 0;
    this._rideWon = false;
    set.boat.setRighted(righted ? 1 : 0);
    set.boat.setPaddle?.(righted ? 'boat' : 'away');
    set.floaters?.reset?.();
    this._sawJam = i >= at('ceiling');
    this.boat.water = i >= at('ceiling') ? 0.3 : 0;
    this._lurchT = i >= at('ceiling') ? 9 : -1;
    this._bailing = 0;
    this._bailT = 0;
    this._bailN = 0;
    this._shoutAt = -9;
    this._heavyAt = -9;
    this._held = 'none';
    this.game.ui.setBilge(null);
    this._warned = 0;
    this._bumpT = 0;
    this._liftK = 0;
    this._liftIn = 1;
    this._heaveK = 0;
    this._glowAt = null;
    this._frontCam = false;
    this._tomFrom = null;
    this._tomPath = null;
    this._padYaw = 0;
    this._hangY = 0;
    this.hero.setExpression?.(null);
    this.things.setEnabled('board', !dead);
    this.things.setEnabled('wardrobe', beat === 'wardrobe');
    this.things.setEnabled('door', beat === 'door');

    this._ashore();
    hero.setHandTarget('L', null);
    hero.setHandTarget('R', null);
    hero.setLookTarget(null);
    hero.setAim(0, 0);
    hero.setAct(0);
    tom.setHandTarget('L', null);
    tom.setHandTarget('R', null);
    tom.setAim(0, 0);
    tom.setAct(0);
    p.clearAction({ fade: 0 });
    const A = D.anchors;
    b.v = 0;
    b.z = righted ? 0 : HEAVE.find.z;
    b.yaw = BOW;
    b.afloat = righted;
    b.load = 0;
    b.duck = 0;
    const boardX = this.line + BOAT.board / TAN + PUSH_BACK; // (the boat where Ward climbed in: his feet in BOAT.board of water)
    if (beat === 'ride' || beat === 'ceiling' || beat === 'well' || beat === 'out') {
      b.x = beat === 'ride' ? boardX : beat === 'ceiling' ? this.line + (HEAD - BOAT.lie) / TAN - HALF.length : STOP_X;
      this._aboard();
      if (beat === 'ride') this._rideBegin();
      else if (beat === 'ceiling') this._crawlBegin();
      else if (beat === 'well') this._glassBegin();
      else this._liftSequence(true);
    } else if (beat === 'door') {
      b.x = STOP_X + 3;
      set.laylight.break?.();
      const o = this._upperAt('out');
      p.teleport(o.x, o.z, BOW);
      const t = this._upperAt('tom');
      this._tomWhere = 'follow';
      c.teleport(t.x, t.z, BOW);
      c.follow(p);
    } else {
      b.x = righted ? HEAVE.find.x + 0.2 : HEAVE.find.x;
      const where = { passage: [A.start.x, A.start.z, BOW], fuses: [A.fuseStand.x, A.fuseStand.z + 0.4, BOW], wardrobe: [this.line - 0.7, 0, BOW], launch: [HEAVE.stand.x, HEAVE.stand.z, BOW] }[beat];
      p.teleport(where[0], where[1], where[2]);
      this._tomWhere = 'follow';
      c.teleport(where[0] - 0.9, 0.35, where[2]);
      c.follow(p);
      if (beat === 'launch') this._launchSequence();
    }
    this._placeBoat(0);
    this._applyWorld(0);
  }

  _beginPlay() {
    const { ui } = this.game;
    const p = this.player;
    p.inputEnabled = this.phase === 'roam';
    p.jumpEnabled = true;
    p.resetStats();
    this.cam.enabled = !this._cut.on;
    this.things.enabled = this.phase === 'roam';
    ui.showHUD(true);
    ui.showControls(true);
    ui.setHealth(this.health.fraction);
    this._refreshObjectives();
  }

  // ------------------------------------------------------------------------------------------- frame

  update(dt) {
    if (!this._beginFrame(dt)) return;
    this._applyWorld(dt);
    this._domUpdate(dt);
    const ph = this.phase;
    if (ph === 'roam') this._updateRoam(dt);
    else if (ph === 'fuses') this._updateFuses(dt);
    else if (ph === 'heave') this._updateHeave(dt);
    else if (ph === 'push') this._updatePush(dt);
    else if (ph === 'ride' || ph === 'bump') this._updateRide(dt);
    else if (ph === 'force') this._updateForce(dt);
    else if (ph === 'crawl') this._updateCrawl(dt);
    else if (ph === 'glass') this._updateGlass(dt);
    else if (ph === 'hang') this._updateHang(dt);
    this._updateClock();
    this._updateHealth(dt);
    if (PLAYING.has(this.phase)) {
      // the way is shutting: the nearer the deck head is to the least the boat needs, the redder
      const tight = AFLOAT.has(this.phase) ? smoothstep(BOAT.room + 0.12, BOAT.room + 0.01, this._room(WELL.x0)) : 0;
      this._danger(dt, tight * 0.8);
    }
    this._updateKeys();

    if (!this.boat.aboard && !this._rigged) this.player.update(dt, this.cam.getYaw());
    this._placeBoat(dt);
    if (this._talkUntil !== undefined && this._clock > this._talkUntil) {
      this._talkUntil = undefined;
      this.hero.setTalking?.(false);
      this.tom.setTalking?.(false);
    }
    this._updateHero(dt);
    this.hero.update(dt);
    this._props(dt);
    this._updateTom(dt);
    this.set.update(dt, this._clock);
    this._updateTorch(dt);
    this.torch.update(dt, this._clock);
    // (and its lens disc, which faces the lens in those shots, no longer blooms over the frame)
    if (this._closeTorch()) this.torch._lensMat?.color.setScalar(TORCH.lens);
    if (this._board.on && !this._shots) this._placeBoard(dt);
    else if (this._cut.on && !this._shots) this._placeCut(dt);
    else {
      if (this.camera.fov !== CAMERA.fov) {
        this.camera.fov = CAMERA.fov;
        this.camera.updateProjectionMatrix();
      }
      this._updateCamera(dt, this.room, this.cam);
    }
    if (this._handOn) this._updateCursor();
  }

  /** The sea's edge, the depth at the two of them, the cable's noise, the music, the door. */
  _applyWorld(dt) {
    const { audio } = this.game;
    const set = this.set;
    const playing = PLAYING.has(this.phase) || this.phase === 'lift';
    if (playing && dt > 0 && this._heldLine === null) {
      const rate = this.phase === 'hang' ? SEA.surge : this.beat === 'well' || this.beat === 'out' ? SEA.after : AFLOAT.has(this.phase) ? SEA.rate : this._domSea().idle;
      const least = this.phase === 'hang' ? SEA.flood : this.boat.aboard ? 0 : SEA.start - this._domSea().least;
      this.line = Math.max(least, this.line - rate * dt);
    }
    set.water.setLine(this.line);
    const p = this.player;
    const c = this.companion;
    const floor = this._upper ? set.upper.floorY : 0;
    const depthAt = (x) => Math.max(0, set.water.levelAt(x) - floor);
    p.waterDepth = this.boat.aboard ? 0 : depthAt(p.position.x);
    c.waterDepth = this._tomWhere === 'follow' ? depthAt(c.position.x) : 0;
    const x = this.boat.aboard ? this.boat.x : p.position.x;
    const near = 1 - smoothstep(2, 11, Math.abs(x - D.cable.x));
    audio.setLoopVolume('spark', set.cable.live * (0.25 + 0.75 * near) * (this._upper ? 0 : 1), 0.3);
    audio.setFlood(clamp(0.3 + (this.boat.aboard ? 0.4 : p.waterDepth * 0.45)));
    audio.setMusicIntensity(MUSIC[this.beat] ?? 0.5);
    const want = this._doorTo;
    if (set.door.open !== want) set.door.setOpen(Math.abs(set.door.open - want) < 0.004 ? want : set.door.open + (want - set.door.open) * 0.07);
  }

  /** Afloat, the deck head coming down is the clock: say so in time, and when the way has shut the part is lost. */
  _updateClock() {
    const { ui } = this.game;
    if (!AFLOAT.has(this.phase) || this.boat.x >= STOP_X - 0.05) return;
    const left = (this.line - SHUT) / SEA.rate; // seconds
    if (left < 45 && this._warned < 1) {
      this._warned = 1;
      ui.toast(fill('The deck head is coming down to the water. Get to the lay-light!'), { duration: 4, tone: 'warn' });
    } else if (left < 18 && this._warned < 2) {
      this._warned = 2;
      this._say(LINES5.ceiling, 1.8, true, TOM);
    }
    if (this.line <= SHUT) {
      this._lost = 'shut';
      this.game.audio.play('groan', { intensity: 1 });
      this._die();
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
    const ph = this.phase;
    this.game.ui.setObjectives(
      [
        o('cable', OBJECTIVES5.cable, 0, at('fuses'), ph === 'fuses' ? HINTS5.fuses : HINTS5.board),
        o('wardrobe', i >= at('launch') ? OBJECTIVES5.launch : OBJECTIVES5.wardrobe, at('wardrobe'), at('launch'), i >= at('launch') ? HINTS5.push : HINTS5.heave),
        o('ride', i >= at('ceiling') ? OBJECTIVES5.ceiling : OBJECTIVES5.ride, at('ride'), at('ceiling'), i >= at('ceiling') ? HINTS5.crawl : HINTS5.paddle),
        o('well', i >= at('out') ? OBJECTIVES5.out : OBJECTIVES5.glass, at('well'), at('out'), i >= at('out') ? HINTS5.haul : HINTS5.glass),
        { id: 'door', text: fill(OBJECTIVES5.door), done: ph === 'complete', active: i >= at('door') },
      ].filter((q) => q.done || q.active),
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
    p.inputEnabled = false;
    p.jumpEnabled = false;
    this.things.enabled = false;
    ui.setMarker(null);
    ui.showPrompt(null);
  }

  /** Back to the player, on foot. */
  _free() {
    const p = this.player;
    this.phase = 'roam';
    p.clearAction({ fade: 0.2 });
    p.inputEnabled = true;
    p.jumpEnabled = true;
    this.things.enabled = true;
    this._refreshObjectives();
  }

  // ------------------------------------------------------------------------------------------- the dry end

  async _introSequence() {
    const { ui, audio } = this.game;
    const p = this.player;
    this.phase = 'intro';
    p.inputEnabled = false;
    this.things.enabled = false;
    this._setShots(INTRO_SHOTS);
    this._cinema(true);
    ui.showCard({ kicker: CH.kicker, title: PART.title, duration: 3.6, position: 'lower' });
    await this._wait(1.9);
    if (!this._still('intro')) return;
    this._say(LINES5.sign, 2.2, true);
    await this._wait(2.4);
    if (!this._still('intro')) return;
    this._say(LINES5.water, 1.8, true, TOM);
    await this._wait(2.0);
    if (!this._still('intro')) return;
    this._say(LINES5.down, 2.4, true);
    await this._wait(1.4);
    if (!this._still('intro')) return;
    audio.play('arc', { intensity: 1 });
    await this._wait(1.2);
    if (!this._still('intro')) return;
    this._say(LINES5.sparks, 1.6, true, TOM);
    await this._wait(1.8);
    if (!this._still('intro')) return;
    this._say(LINES5.live, 3, true);
    await this._wait(2.6);
    if (!this._still('intro')) return;
    this._cinema(false);
    this._endShots(1.1);
    this.phase = 'roam';
    p.inputEnabled = true;
    this.things.enabled = true;
    ui.toast(fill(HINTS5.board), { duration: 4.5 });
  }

  _updateRoam(dt) {
    const { ui, input, audio } = this.game;
    const p = this.player;
    const set = this.set;
    const x = p.position.x;
    const item = this.things.update(p, input, ui);
    if (this.phase !== 'roam') return; // F started something

    if (this._upper) {
      // the deck above: the door, and the tapping behind it
      const dist = Math.hypot(x - this._doorAt.x, p.position.z - this._doorAt.z);
      this._tapIn -= dt;
      if (dist < 6 && this._tapIn <= 0) {
        this._tapIn = this._rng() < 0.3 ? 0.55 : this._rng() < 0.5 ? 0.14 : 0.3;
        audio.play('keyTap', { volume: 0.25 + 0.5 * (1 - dist / 6), pitch: 0.9 });
      }
      if (dist < 3 && this._once('tapping')) this._say(LINES5.tapping, 2.8, false, TOM);
      if (item) ui.setMarker(null);
      else this._mark(this._doorAt.x + 0.5, UPPER + 1.5, this._doorAt.z, 'Wireless');
      return;
    }

    const depth = p.waterDepth;
    // the cable: nobody wades into live water
    this._shockIn = Math.max(0, this._shockIn - dt);
    if (set.cable.live > 0.05 && depth > 0.03 && this._shockIn <= 0) {
      this._shock();
      return;
    }
    // (nobody wades on past the wardrobe: the boy cannot swim)
    if (this._cableDead && x > HEAVE.find.x + 1.6) p.position.x = HEAVE.find.x + 1.6;
    if (item) ui.setMarker(null);
    else if (!this._cableDead) this._mark(D.fuse.x, D.fuse.y + 0.45, -D.halfZ + 0.1, 'Fuse board');
    else this._mark(HEAVE.find.x, 0.9, HEAVE.find.z, 'Wardrobe');
  }

  /** Into water the cable is still feeding: thrown back out of it, hurt. */
  async _shock() {
    const { ui, audio } = this.game;
    const p = this.player;
    this.phase = 'shock';
    this._slips++;
    this._lost = 'shock';
    this._hurt(CABLE.hurt, 'shock');
    this._shockIn = CABLE.again;
    ui.setMarker(null);
    ui.showPrompt(null);
    p.inputEnabled = false;
    p.playAction('knockdown', { fade: 0.06 });
    audio.play('arc', { intensity: 1 });
    audio.play('impact', { intensity: 0.7 });
    this.set.water.ripple(p.position.x, p.position.z, 1.5);
    ui.toast(fill(HINTS5.shock), { duration: 3.6, tone: 'warn' });
    await p.walkTo(Math.max(1.2, this.line - 1.1), clamp(p.position.z, -0.8, 0.8), { speed: 3.4, heading: p.heading });
    if (!this._still('shock')) return;
    await this._wait(0.9);
    if (!this._still('shock')) return;
    if (this._once('shocked')) this._say(LINES5.live, 2.6);
    p.clearAction({ fade: 0.3 });
    this.phase = 'roam';
    this._lost = 'hurt';
    p.inputEnabled = true;
  }

  // ------------------------------------------------------------------------------------------ the fuse board

  async _fuseStart() {
    const { ui } = this.game;
    const p = this.player;
    const c = this.companion;
    this._take('fuses');
    this._setBeat('fuses');
    c.walkTo(BOARD.tom.x, BOARD.tom.z, { heading: BOARD.tom.ry, speed: 1.6 }).then(() => !this._disposed && this.phase === 'fuses' && c.stay());
    await p.walkTo(BOARD.stand.x, BOARD.stand.z, { heading: BOARD.stand.ry, speed: 1.4 });
    if (!this._still('fuses')) return;
    this.task = this.fuseTask;
    this._boardOn();
    this._hand(true);
    this._refreshObjectives();
    if (this._once('card')) {
      this._say(LINES5.board, 4.2, true);
      this._say(LINES5.choose, 5.2); // (the choice the board is: each of the three runs something else as well)
    }
    ui.toast(fill(HINTS5.fuses), { duration: 5 });
    this._after(5.5, () => this.phase === 'fuses' && ui.toast(fill(HINTS5.board3), { duration: 7 }));
    this._dom.readAim.set(D.fuse.x, D.fuse.y, -D.halfZ);
  }

  _updateFuses(dt) {
    const { ui, input, audio } = this.game;
    const t = this.fuseTask;
    const set = this.set;
    if (this.task !== t) return;
    // which switch the hand is on
    let pick = null;
    let best = 1;
    for (const f of this._fusePts) {
      const k = this._pointerAt(f.x, f.y, f.z, FUSES.radius);
      // (a thrown circuit of the three can be picked too: a click puts it back)
      if (k <= best && (!t.pulled.has(f.id) || FUSES.need.includes(f.id))) {
        best = k;
        pick = f;
      }
    }
    this._pick = pick;
    const snap = readInput(input, this._snap);
    snap.pick = pick ? pick.id : null;
    if (pick && snap.pressed.M > 0 && FUSES.need.includes(pick.id) && t.pulled.has(pick.id)) {
      // put back: its system runs again, and the cable is live again
      t.pulled.delete(pick.id);
      t.done = Math.max(0, t.done - 1);
      t.progress = t.done / FUSES.need.length;
      set.fuses.reset(pick.id);
      set.cable.setLive(1 - t.done / FUSES.need.length);
      audio.play('doorKnock', { volume: 0.5, pitch: 1.2 });
      this._domRestore(pick.id);
      snap.pressed.M = 0;
    }
    t.step(dt, snap);
    // in the dark the board can only be read where the boy's torch falls; it follows the hand, late, and wavers
    const d = this._dom;
    if (pick) d.readAim.lerp(_v.set(pick.x, pick.y, pick.z), 1 - Math.exp(-DOMINO.torchLag * dt));
    const readable = set.lamps.main >= 0.5 || (pick && d.readAim.distanceTo(_v.set(pick.x, pick.y, pick.z)) < DOMINO.readR);

    if (t.thrown !== null) {
      const id = t.thrown;
      const f = this._fusePts.find((q) => q.id === id);
      set.fuses.pull(id);
      audio.play('lightFlicker', { intensity: 0.8 });
      audio.play('doorKnock', { volume: 0.5, pitch: 1.6 });
      // the hero's hand goes to it
      set.group.localToWorld(this._reachW.set(f.x, f.y, f.z));
      this._reachT = 0.5;
      this._reachX = f.x;
      if (t.hit) {
        ui.pulseMash(1.2);
        set.cable.setLive(1 - t.done / FUSES.need.length);
        // the domino: what this circuit also ran stops, and its chain starts
        this._domCut(id);
        if (!t.complete) audio.play('uiConfirm', { volume: 0.6 });
      } else {
        // a wrong one: somewhere in the ship something answers
        this._slips++;
        this._wrongFuse(id);
      }
    }
    if (t.sprung !== null) {
      set.fuses.reset(t.sprung);
      audio.play('doorKnock', { volume: 0.4, pitch: 1.3 });
      if (t.sprung === 12 && !this._dom.junction) set.lamps.setEmergency(1);
    }
    if (this._reachT > 0) {
      this._reachT -= dt;
      this.hero.setHandTarget('L', this._reachT > 0 ? this._reachW : null, { blend: this._reachT > 0 ? 0.12 : 0.3 });
    }
    // he stands at the forward end of the board, clear of the card, and steps in to a switch that is out of reach
    const p = this.player;
    const stepTo = this._reachT > 0 ? Math.min(BOARD.stand.x, Math.max(D.fuse.x + 0.25, this._reachX + BOARD.reach)) : BOARD.stand.x;
    p.position.x = damp(p.position.x, stepTo, this._reachT > 0 ? 14 : 5, dt);
    if (t.complete) {
      this.task = null;
      this._hand(false);
      ui.hideMash();
      this._fusesOver();
      return;
    }
    ui.showMash({
      label: 'Kill the cable',
      progress: t.progress,
      stage: Math.min(t.done, FUSES.need.length - 1),
      stages: FUSES.need.length,
      keys: t.keys(),
      hint: set.lamps.main >= 0.5 ? `The card: "${set.fuses.card.text}"` : 'In the dark: hold the cursor still on a switch until Tom\'s light finds it',
    });
    this._cursorState = pick ? 'on' : 'open';
    const thrown = pick && t.pulled.has(pick.id) && FUSES.need.includes(pick.id);
    this._cursorLabel = !pick ? '' : !readable ? '?  (too dark to read)' : `${pick.id}  ${pick.label}${thrown ? '  (OFF: click to put back)' : ''}`;
  }

  /** What a wrong switch starts. */
  _wrongFuse(id) {
    const { audio } = this.game;
    if (id === 5) {
      audio.play('horn', { intensity: 1 });
      if (this._once('siren')) this._after(1.4, () => this._say(LINES5.siren, 2, false, TOM));
    } else if (id === 9) {
      // the lounge gramophone: it plays on, through everything that follows
      this._record = true;
      setFlag('gramophone', true);
      audio.playMusic('waltz', { fade: 0.8, volume: 0.55 });
      if (this._once('record')) this._after(2.2, () => this._say(LINES5.record, 2.2, false, TOM));
    } else if (id === 12) {
      this.set.lamps.setEmergency(0);
      if (this._once('green')) this._say(LINES5.green, 2.2, true, TOM);
    } else this._say(LINES5.notThat, 1.2, true);
  }

  async _fusesOver() {
    const { ui, audio } = this.game;
    const c = this.companion;
    this.phase = 'fuses';
    this._cableDead = true;
    this.set.cable.setLive(0);
    this.set.lamps.setMain(0);
    this.hero.setHandTarget('L', null, { blend: 0.3 });
    audio.play('objective');
    await this._wait(0.7);
    if (!this._still('fuses')) return;
    this._boardOff(1.0);
    this._say(LINES5.dead, 1.4, true);
    await this._wait(1.7);
    if (!this._still('fuses')) return;
    this._say(LINES5.sure, 1.4, true, TOM);
    await this._wait(1.6);
    if (!this._still('fuses')) return;
    this._say(LINES5.no, 1, true);
    await this._wait(1.3);
    if (!this._still('fuses')) return;
    // and the boy cannot swim
    this._say(LINES5.cant, 1.6, true, TOM);
    await this._wait(1.8);
    if (!this._still('fuses')) return;
    this._say(LINES5.wont, 1.6, true);
    await this._wait(1.2);
    if (!this._still('fuses')) return;
    ui.flashObjective('cable');
    this._setBeat('wardrobe');
    this._save('wardrobe');
    this.things.setEnabled('board', false);
    this.things.setEnabled('wardrobe', true);
    c.follow(this.player);
    this._free();
    ui.toast(fill(OBJECTIVES5.wardrobe), { duration: 4 });
  }

  _boardOn() {
    const b = this._board;
    // square on to the switches, far enough off to take in all twelve and the card
    let x0 = Infinity;
    let x1 = -Infinity;
    let y = 0;
    let z = 0;
    for (const f of this._fusePts) {
      x0 = Math.min(x0, f.x);
      x1 = Math.max(x1, f.x);
      y += f.y / this._fusePts.length;
      z += f.z / this._fusePts.length;
    }
    const half = (x1 - x0) / 2 + 0.5;
    const wide = Math.tan((BOARD.fov * DEG) / 2) * this.camera.aspect;
    const dist = clamp(Math.max(BOARD.dist, half / wide), 0.9, 2.2);
    b.aim.set((x0 + x1) / 2, y, z);
    b.look.set(b.aim.x + 0.05, y - BOARD.low * (dist / BOARD.dist), z);
    b.pos.set(b.aim.x - BOARD.aft, y - 0.02, z + dist);
    b.on = true;
    this.game.ui.showControls(false);
    this.cam.enabled = false;
    this.camera.fov = BOARD.fov;
    this.camera.updateProjectionMatrix();
  }

  _boardOff(blend = 0.9) {
    const b = this._board;
    if (!b.on) return;
    b.on = false;
    this.game.ui.showControls(true);
    this.camera.fov = CAMERA.fov;
    this.camera.updateProjectionMatrix();
    this.cam.enabled = true;
    this.cam.yaw = BOW;
    if (blend > 0) this.cam.blendFromCurrent(blend);
    else this.cam.snap();
  }

  _placeBoard() {
    const b = this._board;
    const cam = this.camera;
    this.room.updateWorldMatrix(true, false);
    cam.position.copy(_v.copy(b.pos).applyMatrix4(this.room.matrixWorld));
    // (the room's own up: the board is square in the picture, as it is to someone standing at it)
    cam.up.set(0, 1, 0).transformDirection(this.room.matrixWorld);
    cam.lookAt(_a.copy(b.look).applyMatrix4(this.room.matrixWorld));
    this.game.shake.apply(cam);
    cam.updateMatrixWorld();
  }

  // ------------------------------------------------------------------------------------- a picture of the level's own

  /** A camera the level places itself (passage-local), eased toward where it is asked to be. */
  _cutTo(px, py, pz, lx, ly, lz, fov = CAMERA.fov, snap = false) {
    const c = this._cut;
    c.toPos.set(px, py, pz);
    c.toLook.set(lx, ly, lz);
    if (!c.on || snap) c.fresh = true;
    c.on = true;
    c.fov = fov;
    c.thread = false; // (a chase sets it after: keep the lens off the steel, with a clear sight of c.sight)
    c.rate = 3.5;
    this.cam.enabled = false;
  }

  /**
   * Keep a lens (passage-local `cam`, changed in place) where a real camera could be: never in or behind the steel of
   * a bulkhead with the subject beyond it (wherever the line from the lens to `to` crosses a bulkhead, it passes
   * through the doorway's opening ABOVE THE WATER, so behind a low doorway the lens comes right down to the water),
   * inside the doorway when it is at the plate, under the low pipe and the deck head's beams and lamps, over the
   * water. Returns false if no height satisfies the sight line (the arm is too long there).
   */
  _clearLens(cam, to) {
    const w = this.set.water;
    let ok = true;
    const over = Math.max(0, w.levelAt(cam.x)) + 0.12;
    for (const bh of D.bulkheads) {
      const lo = Math.max(0, w.levelAt(bh)) + 0.1;
      const hi = DOOR_TOP - 0.1;
      const zr = DOOR_HALF - 0.17;
      // the lens itself at the plate: in the opening
      const near = 1 - smoothstep(0.3, 0.95, Math.abs(cam.x - bh));
      if (near > 0) {
        cam.y = lerp(cam.y, clamp(cam.y, lo, Math.max(lo, hi)), near);
        cam.z = lerp(cam.z, clamp(cam.z, -zr, zr), near);
      }
      // the sight line through it
      if ((cam.x - bh) * (to.x - bh) < 0) {
        const f = (bh - cam.x) / (to.x - cam.x);
        if (f < 0.97) {
          const yMax = (hi - to.y * f) / (1 - f);
          const yMin = (lo - to.y * f) / (1 - f);
          if (yMax < Math.max(yMin, over)) ok = false;
          cam.y = clamp(cam.y, Math.max(yMin, over), Math.max(yMax, Math.max(yMin, over)));
          const za = (zr - to.z * f) / (1 - f);
          const zb = (-zr - to.z * f) / (1 - f);
          cam.z = clamp(cam.z, Math.min(za, zb), Math.max(za, zb));
        }
      }
    }
    // the pipe across the passage: the lens under it (and the sight line too)
    for (const q of this.set.lowThings || []) {
      const k = 1 - smoothstep(0.35, 1.2, Math.abs(cam.x - q.x));
      if (k > 0) cam.y = Math.min(cam.y, lerp(HEAD - 0.42, q.y - 0.16, k));
      if ((cam.x - q.x) * (to.x - q.x) < 0) {
        const f = (q.x - cam.x) / (to.x - cam.x);
        if (f < 0.97) cam.y = Math.min(cam.y, (q.y - 0.1 - to.y * f) / (1 - f));
      }
    }
    cam.y = Math.min(cam.y, HEAD - 0.42); // (the bowls of the lamps and the beams hang this low)
    if (cam.y < over) {
      if (over > HEAD - 0.3) ok = false;
      cam.y = over;
    }
    return ok;
  }

  _cutOff(blend = 0.9) {
    const c = this._cut;
    if (!c.on) return;
    c.on = false;
    this.camera.fov = CAMERA.fov;
    this.camera.updateProjectionMatrix();
    this.cam.enabled = true;
    if (blend > 0) this.cam.blendFromCurrent(blend);
    else this.cam.snap();
  }

  _placeCut(dt) {
    const c = this._cut;
    if (c.fresh || !(dt > 0)) {
      c.fresh = false;
      c.pos.copy(c.toPos);
      c.look.copy(c.toLook);
    } else {
      const k = 1 - Math.exp(-(c.rate || 3.5) * dt);
      c.pos.lerp(c.toPos, k);
      c.look.lerp(c.toLook, k);
    }
    if (c.thread) this._clearLens(c.pos, c.sight); // (the eased lens too: it must never lag into the steel)
    const cam = this.camera;
    if (cam.fov !== c.fov) {
      cam.fov = c.fov;
      cam.updateProjectionMatrix();
    }
    this.room.updateWorldMatrix(true, false);
    cam.position.copy(_v.copy(c.pos).applyMatrix4(this.room.matrixWorld));
    cam.up.set(0, 1, 0);
    cam.lookAt(_a.copy(c.look).applyMatrix4(this.room.matrixWorld));
    this.game.shake.apply(cam);
    cam.updateMatrixWorld();
  }

  /** The picture from astern of the boat, over the water, looking the way it goes. */
  _chaseBoat(snap = false) {
    const b = this.boat;
    const w = this.set.water;
    const lv = (x) => Math.max(0, w.levelAt(x));
    // what must be seen: Ward's back and shoulders in the stern (the boy and the way ahead beyond him)
    const sight = this._cut.sight.set(b.x - HALF.length + 0.5, lv(b.x) + 0.42, b.z);
    // low over the water behind the boat, under the deck head's pipes and lamps; the arm shortens where a bulkhead
    // would otherwise stand between the lens and him (behind the low doorway the lens goes right down to the water)
    // Through the low second doorway no lens can follow: the picture CUTS to the far side of it, low over the water,
    // looking back at the boat coming through with their heads down, and cuts back behind them once the boat is far
    // enough through for the lens to be forward of the plate (never left behind the steel).
    const through = b.x + HALF.length > BH2 + 0.05 && b.x - 1.0 < BH2 + 0.3;
    if (through) {
      const fx = Math.max(BH2 + 1.6, b.x + HALF.length + 0.7); // (ahead of the bow, even when a surge carries it on)
      this._cutTo(fx, Math.min(lv(fx) + 0.52, HEAD - 0.25), -0.8, b.x - 0.3, lv(b.x) + 0.3, b.z * 0.5, 64, snap || !this._frontCam);
      this._frontCam = true;
      return;
    }
    const back = this._frontCam;
    this._frontCam = false;
    // and once he is through a doorway the lens follows him through it at once (never left behind the plate):
    // close over his shoulder until the boat has drawn away from the bulkhead
    let armMax = 2.35;
    const head = b.x - HALF.length + 0.5;
    for (const bh of D.bulkheads) if (head > bh + 0.85 && b.x - armMax < bh + 0.3) armMax = Math.max(1.0, b.x - bh - 0.3);
    for (let arm = armMax; arm >= 0.95; arm -= 0.1) {
      _v.set(b.x - arm, lv(b.x - arm) + 0.92, b.z * 0.45);
      if (this._clearLens(_v, sight)) break;
    }
    const lx = b.x + 1.9;
    this._cutTo(_v.x, _v.y, _v.z, lx, lv(lx) + 0.38, b.z * 0.6, 60, snap || back);
    this._cut.thread = true;
  }

  // ------------------------------------------------------------------------------------------- the wardrobe

  /**
   * The wardrobe's long top edge as it lies now (passage-local): its middle `e`, the direction along it `a` (x, z) and the
   * level direction out of it toward the port side `n` (where the hero stands to heave it over to starboard).
   */
  _edge(out = this._edgeAt || (this._edgeAt = { e: new THREE.Vector3(), a: { x: 1, z: 0 }, n: { x: 0, z: -1 } })) {
    const boat = this.set.boat;
    this._local(boat.anchors.edge, out.e);
    const yaw = boat.yaw ?? BOW;
    out.a.x = Math.sin(yaw);
    out.a.z = Math.cos(yaw);
    out.n.x = out.a.z;
    out.n.z = -out.a.x;
    return out;
  }

  /** Where the hero's feet go to heave at the edge `E`: HEAVE.reach out from it on the port side, off the wall. */
  _heaveFeet(E, out) {
    out.x = E.e.x + E.n.x * HEAVE.reach;
    out.z = Math.max(HEAVE.wall, E.e.z + E.n.z * HEAVE.reach);
    out.ry = Math.atan2(-E.n.x, -E.n.z);
    return out;
  }

  async _heaveStart() {
    const { ui } = this.game;
    const p = this.player;
    const c = this.companion;
    this._take('heave');
    // the hero goes round to its port side, facing across it; the boy stands back aft of it, the light on it
    const E = this._edge();
    const st = this._heaveFeet(E, {});
    // (the boy aft of it on the starboard side, out of the picture's line to her hands, his light on the wood)
    c.walkTo(st.x - 1.5, 0.6, { heading: BOW + 0.35, speed: 1.6 }).then(() => !this._disposed && this.phase === 'heave' && c.stay());
    await p.walkTo(st.x, st.z, { heading: st.ry, speed: 1.4 });
    if (!this._still('heave')) return;
    p.heading = st.ry;
    this._heaveK = this.set.boat.righted;
    p.playAction(this._clip(this.hero, 'liftEdge', 'brace'), { loop: true, fade: 0.25 });
    this.task = this.heaveTask;
    this._heaveCam(true);
    this._hand(true);
    ui.toast(fill(HINTS5.heave), { duration: 5 });
  }

  /**
   * The heave's picture: one fixed camera for the whole heave (no following, no jumps), aft of her and out over the
   * water to starboard, a little above: her left side in profile, her arms out to the wood and both hands on it.
   */
  _heaveCam(snap = false) {
    const E = this._edge();
    const p = this.player.position;
    // (on HER side of it, aft and above: the port face she pushes, her arms and both palms on it are in plain sight)
    this._cutTo(p.x - 1.45, 1.72, p.z - 0.15, E.e.x - 0.05, 0.5, E.e.z - 0.1, 54, snap);
  }

  /**
   * Both palms flat on the wardrobe's port side just under its top edge, PLATE's half spacing apart along it, and
   * STAYING on that same place on the wood as it rises and rolls: the two contact points are fixed in the frame of the
   * set's edge anchor (a child of the hull), worked out once from the box as it lies, so the hands travel with it and
   * can neither hang beside it nor pass into it. The palms face into the wood. on = false: let go.
   */
  _heaveHands(E, blend = 0.15, on = true) {
    const hero = this.hero;
    const anchor = this.set.boat.anchors.edge;
    anchor.updateWorldMatrix(true, false);
    if (!this._woodPts) {
      // (as found, righted 0: the anchor's +Z faces into the box across its port side)
      const half = POSES.PLATE?.half ?? 0.22;
      const k0 = this.set.boat.righted;
      if (k0 > 0) this.set.boat.setRighted(0), anchor.updateWorldMatrix(true, false);
      anchor.getWorldPosition(_p0);
      _p1.set(0, 0, 1).transformDirection(anchor.matrixWorld); // into the wood
      const along = _s0.set(0, 1, 0).cross(_p1).normalize(); // along the edge (level)
      // (the hero faces across it, to starboard: her left hand is forward along the edge (+X), her right aft)
      if (along.dot(_s1.set(1, 0, 0).transformDirection(this.room.matrixWorld)) < 0) along.negate();
      const pt = (s) => anchor.worldToLocal(_v.copy(_p0).addScaledVector(along, s * half).addScaledVector(_p1, -0.018).add(_s1.set(0, -WOOD_DOWN, 0)));
      this._woodPts = [pt(1).clone(), pt(-1).clone()];
      this._woodIn = anchor.worldToLocal(_v.copy(_p0).add(_p1)).sub(anchor.worldToLocal(_s1.copy(_p0))).normalize().clone();
      this._palmDir = new THREE.Vector3();
      if (k0 > 0) this.set.boat.setRighted(k0), anchor.updateWorldMatrix(true, false);
    }
    anchor.localToWorld(this._handL.copy(this._woodPts[0]));
    anchor.localToWorld(this._handR.copy(this._woodPts[1]));
    this._palmDir.copy(this._woodIn).transformDirection(anchor.matrixWorld);
    hero.setHandTarget('L', on ? this._handL : null, { blend, grip: 0.35, palm: this._palmDir });
    hero.setHandTarget('R', on ? this._handR : null, { blend, grip: 0.35, palm: this._palmDir });
  }

  _updateHeave(dt) {
    const { ui, input, audio } = this.game;
    const t = this.heaveTask;
    const set = this.set;
    const hero = this.hero;
    if (this.task !== t) return;
    this._local(set.boat.anchors.edge, _a);
    const snap = readInput(input, this._snap);
    snap.aim = t.phase === 'reach' ? this._pointerAt(_a.x, _a.y, _a.z, HEAVE.radius) : 0;
    snap.pull = Math.max(0, -input.pointer.dy); // away from you is up and over
    snap.pressed.S = snap.pressed.W;
    const was = t.progress;
    t.step(dt, snap);
    // the hands carry it up on to its edge; stop and it sinks back (the last of it is the shove: _overBeat)
    // (eased: a heavy box rises with the strokes and, let go, falls back over a moment, never in one frame)
    const want = t.progress * HEAVE.lift;
    this._heaveK = damp(this._heaveK ?? 0, want, want > (this._heaveK ?? 0) ? 9 : 6, dt);
    set.boat.setRighted(this._heaveK);
    const held = t.phase === 'held';
    // her palms on the wood (they travel with it); her feet stay planted where she took hold
    const E = this._edge();
    // (the hands stay on the wood the whole heave, loaded or resting: never hanging in the air over it)
    this._heaveHands(E, 0.35, true);
    hero.setAct(held ? 0.35 + 0.65 * clamp(t.pulling ? 1 : t.progress) : 0.1);
    hero.setExpression?.(held ? 'effort' : null, 0.5 + 0.5 * t.progress);
    if (t.cue === 'grip') audio.play('uiConfirm', { volume: 0.6 });
    if (t.hit && held) {
      ui.pulseMash(1);
      audio.play('creak', { intensity: 0.6, pitch: 0.7 + 0.2 * this._rng() });
      if (this._rng() < 0.5) set.boat.splash?.(0.4);
    }
    if (t.slip === 'released') {
      this._slips++;
      audio.play('splash', { intensity: 0.5 + 0.5 * was });
    } else if (t.slip === 'miss') audio.play('uiBack', { volume: 0.5 });
    if (t.complete) {
      this.task = null;
      this._hand(false);
      ui.hideMash();
      hero.setExpression?.(null);
      this._overBeat();
      return;
    }
    ui.showMash({
      label: 'Heave it over',
      progress: t.progress,
      stage: 0,
      stages: 1,
      keys: [{ key: 'Mouse', state: held ? 'hold' : 'next' }, { key: 'W', state: held ? 'next' : 'idle' }], // prettier-ignore
      hint: held ? 'Push the mouse AWAY from you, again and again' : 'Take its edge: hold the mouse button on it',
    });
    this._cursorState = held ? 'grip' : snap.aim <= 1 ? 'on' : 'open';
    this._cursorLabel = '';
  }

  /**
   * Level time, frame by frame: fn(s, k) every frame for `dur` seconds (s seconds in, k = s / dur), ending exactly on
   * s = dur. False if the phase changed (or the level went) on the way.
   */
  async _run(dur, phase, fn) {
    const t0 = this._clock;
    for (;;) {
      const s = Math.min(dur, this._clock - t0);
      fn(s, dur > 0 ? s / dur : 1);
      if (s >= dur) return true;
      await this._wait(1e-4);
      if (!this._still(phase)) return false;
    }
  }

  /**
   * FILM BEAT: the wardrobe goes over. From the far side of it, low over the water: the last shove (Ward's hands carry
   * the edge on over the top, let go), the box falls over on to its back away from her toward the lens and slaps down
   * on the water, rocks, and floats. One movement, from where the heave left it. Then control comes back (the words and
   * the boy getting in follow in _launchSequence).
   */
  async _overBeat() {
    const { ui, audio } = this.game;
    const p = this.player;
    const b = this.boat;
    const set = this.set;
    const hero = this.hero;
    this._take('launch');
    this._setBeat('launch');
    this.things.setEnabled('wardrobe', false);
    ui.flashObjective('wardrobe');
    this._cinema(true);
    audio.play('objective');
    const E = this._edge();
    const k0 = set.boat.righted;
    // low on the starboard side, aft of it (the first bulkhead is just forward of it): it comes over toward the lens's
    // side, with her beyond it heaving and the boy behind her with the light
    this._cutTo(E.e.x - 1.6, 1.15, 1.08, E.e.x + 0.15, 0.5, -0.4, 54, true); // (forward of the dead cable at 8.5)
    this._glowAt = (this._glowAt || new THREE.Vector3()).set(E.e.x - 1.0, 1.5, 0.95);
    p.playAction(this._clip(hero, 'shoveOver', 'ramDoor'), { fade: 0.1 });
    let landed = false;
    const SHOVE = 0.26; // (shoveOver: the drive peaks here, then the hands let go)
    const FALL = 0.95;
    const ok = await this._run(SHOVE + FALL + 0.1, 'launch', (s) => {
      let k;
      // (her hands carry it only as far as they reach, then it is over its balance and goes by itself)
      if (s < SHOVE) k = lerp(k0, 0.27, smoothstep(0, SHOVE, s));
      else {
        const f = clamp((s - SHOVE) / FALL);
        k = Math.min(1, 0.27 + 0.73 * (0.35 * f + 0.65 * f * f)); // (falling: faster and faster, no stall at the top)
      }
      set.boat.setRighted(k);
      const E2 = this._edge();
      if (s < SHOVE - 0.03) this._heaveHands(E2, 0.08, true);
      else if (s < SHOVE + 0.05) this._heaveHands(E2, 0.14, false);
      hero.setAct(1);
      if (!landed && k >= 1) {
        landed = true;
        audio.play('waterSurge', { intensity: 0.8 });
        audio.play('splash', { intensity: 1, pitch: 0.8 });
        set.water.ripple(set.boat.x, set.boat.z, 1.4);
        set.boat.splash?.(1.2);
      }
    });
    if (!ok) return;
    // afloat: it rocks on the wave it made, and settles
    b.afloat = true;
    b.x = set.boat.x;
    b.z = set.boat.z;
    b.yaw = set.boat.yaw;
    b.load = 0;
    this._cutTo(E.e.x - 1.55, 1.3, 1.0, set.boat.x + 0.1, 0.5, set.boat.z - 0.25, 54);
    if (!(await this._run(1.7, 'launch', (s) => {
      b.roll = 0.17 * Math.exp(-2.2 * s) * Math.sin(7.5 * s);
      b.pitch = 0.05 * Math.exp(-2 * s) * Math.sin(5.5 * s + 1);
    }))) return;
    b.roll = 0;
    b.pitch = 0;
    this._launchSequence();
  }

  /** It floats. The words; then (a cut) the boy in its bow with the light, the torn-off door for a paddle. */
  async _launchSequence() {
    const { ui } = this.game;
    const p = this.player;
    const b = this.boat;
    this._take('launch');
    this._setBeat('launch');
    this.things.setEnabled('wardrobe', false);
    this._cinema(true);
    // across the boat from the starboard side, forward of it and low: the mirror, Ward and the boy beyond it
    this._cutTo(b.x - 1.55, 1.15, 1.05, b.x + 0.25, 0.55, -0.45, 54, true);
    this._glowAt = (this._glowAt || new THREE.Vector3()).set(b.x - 0.7, 1.45, 0.9);
    p.clearAction({ fade: 0.4 });
    await this._wait(0.6);
    if (!this._still('launch')) return;
    this._say(LINES5.wardrobe, 1.6, true, TOM);
    await this._wait(1.8);
    if (!this._still('launch')) return;
    this._say(LINES5.boat, 1.4, true);
    await this._wait(1.6);
    if (!this._still('launch')) return;
    this._say(LINES5.mirror, 1.6, true, TOM);
    await this._wait(1.8);
    if (!this._still('launch')) return;
    this._say(LINES5.light, 2.2, true);
    await this._wait(1.2);
    if (!this._still('launch')) return;
    // (the cut: time has passed) the boy sits in the bow with his torch; Ward stands at the stern, hands on it
    this._tomAboard();
    b.x = HEAVE.find.x + 0.2;
    b.z = 0;
    b.load = 0.4;
    b.yaw = BOW;
    b.roll = 0;
    b.pitch = 0;
    this._rig(b.x - PUSH_BACK, 0, 0, BOW);
    this.set.boat.setPaddle?.('boat');
    this._pose = 'push';
    this.hero.play(this._clip(this.hero, 'wadePush', 'wadeIdle'), { fade: 0 });
    this._placeBoat(0);
    this._pushHands(0);
    this._chasePush(true);
    this._glowAt = null;
    await this._wait(1.6);
    if (!this._still('launch')) return;
    this._cinema(false);
    this.phase = 'push';
    this._refreshObjectives();
    ui.toast(fill(HINTS5.push), { duration: 4 });
  }

  /** W wades the boat forward, through the first doorway; at the waist Ward climbs in. */
  _updatePush(dt) {
    const { ui, input, audio } = this.game;
    const b = this.boat;
    const hero = this.hero;
    const w = this.set.water;
    const go = input.isDown('forward') ? 1 : input.isDown('back') ? -0.5 : 0;
    b.v = damp(b.v, go * BOAT.push, go ? 2.2 : 3.5, dt);
    b.x = clamp(b.x + b.v * dt, HEAVE.find.x + 0.2, 99);
    const hx = b.x - PUSH_BACK;
    this._rigAt.x = hx;
    const depth = Math.max(0, w.levelAt(hx));
    // the gait follows the pace (the wade's own ground speed); standing still he holds it
    const moving = Math.abs(b.v) > 0.08;
    const clip = moving ? this._clip(hero, 'wadePush', 'wade') : this._clip(hero, 'wadePush', 'wadeIdle');
    if (hero.current !== clip) hero.play(clip, { fade: 0.25 });
    const gs = hero.groundSpeed?.(clip) || 0.6;
    hero.setSpeed(moving ? clamp(Math.abs(b.v) / gs, 0.3, 1.6) : 0.25);
    hero.setAct(clamp(Math.abs(b.v) / BOAT.push));
    hero.setWetLevel(Math.min(1.45, depth));
    this._pushHands(0.2);
    if (moving && this._rng() < dt * 2.2) {
      audio.play('stepWade', { volume: 0.7, pitch: 0.9 + 0.2 * this._rng() });
      w.ripple(hx, 0.1, 0.5);
    }
    this.set.boat.wash?.(Math.abs(b.v));
    this.set.floaters && this._runInto(dt);
    this._chasePush();
    ui.showMash({ label: 'Push the boat', progress: clamp((depth - 0.2) / (BOAT.board - 0.2)), stage: 0, stages: 1, keys: [{ key: 'W', state: go > 0 ? 'hold' : 'next' }], hint: HINTS5.push });
    if (depth >= BOAT.board) {
      ui.hideMash();
      this._boardSequence();
    }
  }

  /** Ward's palms on the top of the stern, a shoulder's width apart (PUSH.half). */
  _pushHands(blend = 0.2) {
    const hero = this.hero;
    const half = POSES.PUSH?.half ?? 0.25;
    this._local(this.set.boat.anchors.sternEdge, _a);
    // (he faces the bow: his left hand is to port, -Z)
    this.set.group.localToWorld(this._handL.set(_a.x, _a.y + 0.02, _a.z - half));
    this.set.group.localToWorld(this._handR.set(_a.x, _a.y + 0.02, _a.z + half));
    hero.setHandTarget('L', this._handL, { blend, grip: 1 });
    hero.setHandTarget('R', this._handR, { blend, grip: 1 });
  }

  /**
   * The picture while the boat is pushed: from behind Ward and off his right shoulder, at a standing man's eye height:
   * his back, his arms out to the stern, the boy in the bow with the light, the doorway ahead.
   */
  _chasePush(snap = false) {
    const b = this.boat;
    const hx = b.x - PUSH_BACK;
    // (off his LEFT shoulder: the dead cable hangs on the starboard side of the passage just aft of where he starts)
    this._cutTo(hx - 1.75, 1.55, -0.62, b.x + 1.6, 0.7, 0.1, 58, snap);
    this._cut.sight.set(hx + 0.1, 1.15, 0);
    this._cut.thread = true;
  }

  /** Waist-deep: over the stern and in, on to the knees, the paddle in hand. */
  async _boardSequence() {
    const { ui, audio } = this.game;
    const b = this.boat;
    const hero = this.hero;
    this.phase = 'board';
    b.v = 0;
    hero.setHandTarget('L', null, { blend: 0.15 });
    hero.setHandTarget('R', null, { blend: 0.15 });
    this._say(LINES5.tip, 1.4, true, TOM);
    const has = hero.clips.includes('boardBoat');
    const dur = has ? hero.duration('boardBoat') : 1.3;
    if (has) hero.playOnce('boardBoat', { fade: 0.12 });
    audio.play('splash', { intensity: 0.8 });
    const path = POSES.boardBoatOrigin || null;
    // from the starboard side, low over the water: the heave up over the stern, the boat dipping under him
    this._local(this.set.boat.anchors.stern, _a);
    const lv = Math.max(0, this.set.water.levelAt(_a.x));
    this._cutTo(_a.x + 0.15, lv + 0.95, 1.12, _a.x - 0.45, lv + 0.3, -0.15, 52, true);
    // the figure rides the stern anchor (the clip's BOAT FRAME): the path is in it. The clip's path starts with the
    // feet on a floor 0.63 under the boat's floor (0.8 m of water); here it is shallower, so the feet start where the
    // floor really is and the difference is taken out by the time his belly is over the edge.
    const anchor = this.set.boat.anchors.stern;
    const floor0 = BOARD_FLOOR - Math.max(0, this.set.boat.floorY ?? _a.y);
    b.aboard = true; // (his figure is the boat's from here: nothing else places it)
    this.hero.group.removeFromParent();
    anchor.add(this.hero.group);
    this.hero.group.rotation.set(0, 0, 0);
    this._rigged = false;
    if (!(await this._run(dur, 'board', (s, k) => {
      // the boat takes his weight: down by the stern, and it rocks
      b.pitch = -0.1 * Math.sin(Math.PI * k);
      b.roll = 0.07 * Math.sin(k * 14) * (1 - k);
      b.load = lerp(0.4, 1, smoothstep(0.3, 0.9, k));
      if (path) path(s, _c);
      else _c.set(0, lerp(-0.63, 0, smoothstep(0, 0.8, k)), lerp(-0.95, 0, smoothstep(0.2, 1, k)));
      _c.y += floor0 * (1 - smoothstep(0.35, 1.05, s));
      this.hero.group.position.copy(_c);
    }))) return;
    b.pitch = 0;
    b.roll = 0;
    this._aboard();
    audio.play('objective');
    this._save('ride');
    this._rideBegin();
    ui.toast(fill(HINTS5.paddle), { duration: 6 });
  }

  // ------------------------------------------------------------------------------------- who is where: feet or boat

  /** The level places the hero itself (wading behind the boat, climbing in). */
  _rig(x, y, z, heading) {
    this._rigged = true;
    this._rigAt = this._rigAt || new THREE.Vector3();
    this._rigAt.set(x, y, z);
    this._rigYaw = heading;
    const p = this.player;
    p.inputEnabled = false;
    p.clearAction({ fade: 0 });
    this.hero.setGroundShadow(0, 0);
  }

  _unrig() {
    this._rigged = false;
  }

  /** Ward kneels in the stern (his figure rides the boat). */
  _aboard() {
    const b = this.boat;
    const hero = this.hero;
    const anchor = this.set.boat.anchors.stern;
    b.aboard = true;
    b.afloat = true;
    b.load = 1;
    this._rigged = false;
    this.player.inputEnabled = false;
    hero.group.removeFromParent();
    anchor.add(hero.group);
    hero.group.position.set(0, 0, 0);
    hero.group.rotation.set(0, 0, 0);
    hero.setGroundShadow(0, 0);
    hero.setWetLevel(1.45);
    this._tomAboard();
    this._inHand('paddle');
  }

  /** The boy sits in the bow. */
  _tomAboard() {
    const tom = this.tom;
    const c = this.companion;
    const anchor = this.set.boat.anchors.bow;
    this._tomWhere = 'boat';
    c.hold(this._clip(tom, 'sitBoat', 'crouch'));
    tom.group.removeFromParent();
    anchor.add(tom.group);
    c.position.set(0, 0, TOM_SIT);
    c.heading = 0;
    tom.setAim(0, -6);
    tom.setAct(0);
  }

  /** Everybody on their own feet in the room again (the figures leave the boat). */
  _ashore() {
    const hero = this.hero;
    const tom = this.tom;
    this.boat.aboard = false;
    this._rigged = false;
    this._pose = '';
    if (hero.group.parent !== this.room) {
      hero.group.removeFromParent();
      this.room.add(hero.group);
      hero.group.rotation.set(0, 0, 0);
    }
    if (tom.group.parent !== this.room) {
      tom.group.removeFromParent();
      this.room.add(tom.group);
      tom.group.rotation.set(0, 0, 0);
    }
    hero.setSpeed(1);
    this._held = 'none';
    this._bailing = 0;
    this.game.ui.setBilge(null);
    this.set.boat.setPaddle?.(this.set.boat.righted >= 1 ? 'boat' : 'away');
    this.set.boat.setHat?.(this.set.boat.righted >= 1 ? 'boat' : 'away');
    if (this._propSt) this._propSt.paddle.key = this._propSt.hat.key = null; // (_props places them again)
    this._tomFeetOff();
    this.tom.setFootTarget?.('L', null, { blend: 0 });
    this.tom.setFootTarget?.('R', null, { blend: 0 });
  }

  /** The boat where the level has it, on the water; the figure the level is placing. */
  _placeBoat(dt) {
    const b = this.boat;
    const boat = this.set.boat;
    if (b.afloat) boat.place(b.x, b.z, b.yaw, { roll: b.roll, pitch: b.pitch, load: b.aboard ? b.load + b.water : b.load });
    boat.setBilge?.(b.afloat ? b.water : 0);
    if (this._rigged) {
      const g = this.hero.group;
      g.position.copy(this._rigAt);
      g.rotation.y = this._rigYaw;
      g.visible = true;
    }
    if (dt > 0 && b.aboard) boat.wash?.(Math.abs(b.v));
  }

  // ------------------------------------------------------------------------------------------- the paddle

  _rideBegin() {
    const b = this.boat;
    this.phase = 'ride';
    this._setBeat('ride');
    this._pose = 'paddle';
    this.task = this.rideTask;
    this.rideTask.progress = 0;
    this._rideWon = false;
    this._rideFrom = b.x;
    this._held = 'paddle';
    this._padYaw = 0;
    this._side = 1;
    this._sideT = 0;
    this.hero.setAim(0, 0);
    this.hero.setAct(0);
    this.hero.play(this._clip(this.hero, 'paddleKneel', 'crouch'), { fade: 0.25 });
    this._hand(true);
    this._chaseBoat(true);
    this._refreshObjectives();
  }

  /** The heads-down places ahead of the boat: the second doorway's top and the pipe across the passage. */
  _lowOver() {
    const list = (this._lows ||= [{ id: 'door', x: BH2, top: DOOR_TOP, line: LINES5.heads, hint: HINTS5.duck }, ...(this.set.lowThings || []).map((q, i) => ({ id: `pipe${i}`, x: q.x, top: q.y - 0.05, line: LINES5.pipe, hint: HINTS5.pipe }))]);
    return list;
  }

  /** Where the two have to be on their backs: the bow where the air under the deck head is less than BOAT.lie. */
  _lieAt() {
    return this.line + (HEAD - BOAT.lie) / TAN - HALF.length;
  }

  _updateRide(dt) {
    const { ui, input, audio } = this.game;
    const b = this.boat;
    const hero = this.hero;
    const w = this.set.water;
    const ptr = input.pointer;
    const stunned = this.phase === 'bump';
    if (stunned) {
      this._bumpT -= dt;
      if (this._bumpT <= 0) this.phase = 'ride';
    }
    // a wardrobe is not a boat: it leaks. F bails it with the hat, and nobody paddles while bailing
    const bailing = !stunned && input.isDown('interact') && (b.water > 0.02 || this._bailing > 0.5);
    this._leak(dt, bailing);
    // the paddle: the button (or W); the mouse's place across the screen is where the boat is steered to
    const paddling = !stunned && !bailing && (ptr.down || input.isDown('forward'));
    const vp = this.game.viewport;
    let zWant = b.z;
    if (ptr.inside) zWant = clamp(((ptr.x / Math.max(1, vp.width) - 0.5) / 0.4) * BOAT.reach, -BOAT.reach, BOAT.reach);
    if (input.isDown('left')) zWant = b.z - 0.5;
    else if (input.isDown('right')) zWant = b.z + 0.5;
    zWant = clamp(zWant, -BOAT.reach, BOAT.reach);
    this._paddling = damp(this._paddling, paddling ? 1 : 0, 5, dt);
    // heads down
    const ducking = input.isDown('brace');
    b.duck = damp(b.duck, ducking ? 1 : 0, ducking ? 9 : 5, dt);
    // (nobody paddles with their head on their knees; but with the bow in a doorway and their heads down they draw
    // the boat through by its frame, hand over hand, however little way it had)
    // (under the pipe likewise: hand over hand along it)
    const inDoor = (b.x + HALF.length > BH2 - 0.12 && b.x - HALF.length + 0.5 < BH2 + 0.2) || this._lowOver().some((q) => q.id !== 'door' && Math.abs(b.x - HALF.length + 0.5 - q.x) < 0.7);
    const heavy = 1 - LEAK.drag * smoothstep(LEAK.heavy, 1, b.water); // (full of water it hardly moves)
    const want = paddling && b.duck < 0.5 ? BOAT.speed * heavy : inDoor && b.duck > BOAT.duck ? Math.max(0.3, Math.min(b.v, BOAT.speed)) : 0;
    if (paddling && heavy < 0.35 && this._clock - (this._heavyAt ?? -9) > 6) {
      this._heavyAt = this._clock;
      ui.toast(fill(HINTS5.heavy), { duration: 3.5, tone: 'warn' });
    }
    b.v = damp(b.v, want, want > b.v ? BOAT.pick : BOAT.drift, dt);
    const slide = clamp((zWant - b.z) * 1.6, -BOAT.slide, BOAT.slide) * clamp(Math.abs(b.v) / 0.25 + 0.25);
    b.z = clamp(b.z + slide * dt, -BOAT.reach, BOAT.reach);
    b.yaw = BOW - clamp(slide * 0.55, -0.3, 0.3);
    let nx = b.x + b.v * dt;

    // the second doorway: taken off the middle it scrapes; a head left up meets its top
    const bowX = nx + HALF.length;
    const sternX = nx - HALF.length;
    const jamb = BH2 - 0.12;
    // the domino: the watertight door, shut (or near enough), stops the boat; it must be forced
    const dm = this._dom;
    // (the leaf swings shut across the passage AFT of the bulkhead, 1.18 m from its hinge: while it is moving the boat
    // is held outside its sweep; once it is shut the bow can go up to it)
    const sweep = (this.set.wtDoor?.x ?? BH2) - 1.3;
    if (dm && !dm.forced && b.x + HALF.length <= jamb && dm.doorK >= DOMINO.block && dm.doorK < 1 && bowX > sweep) {
      nx = Math.min(nx, sweep - HALF.length);
      b.v = Math.min(b.v, 0);
      dm.slam = true; // (the water piling against it slams the rest of the way)
      if (this._once('doorSwinging')) this._chain('ride', 'THE DOOR SWINGS SHUT in front of the boat ▸ the water slams it ▸ it must be forced');
    }
    if (dm && !dm.forced && b.x + HALF.length <= jamb && bowX > (dm.doorK >= 1 ? jamb - 0.04 : sweep)) {
      if (dm.doorK >= 1) {
        b.x = jamb - 0.05 - HALF.length;
        b.v = 0;
        this._forceBegin();
        return;
      }
      if (!dm.magnet && dm.doorK < DOMINO.block && !dm.slipped) {
        dm.slipped = true;
        dm.forced = true; // (no longer closing: the bow shoves the leaf back against the wall as they go: _domUpdate)
        dm.pushBack = true;
        this._say(LINES5.slipped, 1.4, true);
        this._chain('ride', `THE DOOR IS ${Math.round(dm.doorK * 100)}% SHUT ▸ quick enough: the bow shoves it back ▸ through before it closes`);
      }
    }
    if (b.x + HALF.length <= jamb && bowX > jamb && Math.abs(b.z) > DOOR_HALF - HALF.width - 0.01) {
      // the bow meets the bulkhead beside the doorway
      nx = jamb - HALF.length - 0.02;
      b.v = -0.3;
      this._ship(LEAK.hit);
      this._slips++;
      audio.play('doorThump', { intensity: 0.8, pitch: 0.8 });
      audio.play('scrape', { intensity: 0.6 });
      if (this._once('middle')) ui.toast(fill(HINTS5.middle), { duration: 3.5, tone: 'warn' });
    }
    if (bowX > jamb && sternX < BH2 + 0.12) {
      // in the doorway: it holds the boat to its middle
      const lim = DOOR_HALF - HALF.width - 0.01;
      b.z = clamp(b.z, -lim, lim);
      b.yaw = BOW;
    } else if (bowX > jamb - 1.4 && bowX <= jamb && Math.abs(b.z) < BOAT.funnel + 0.25) {
      b.z = damp(b.z, clamp(b.z, -BOAT.funnel * 0.5, BOAT.funnel * 0.5), 2.5, dt); // (nearly right: it finds the middle)
    }
    // heads: Ward's is at the stern, the boy's in the bow. The top of the doorway is DOOR_TOP; the water rises.
    const headX = nx - HALF.length + 0.5;
    const wardUp = this._headUp(b.duck); // how far Ward's head stands over the water now
    let hit = null;
    for (const q of this._lowOver()) {
      const top = q.top - Math.max(0, w.levelAt(q.x)); // air under it
      const edge = q.id === 'door' ? q.x - 0.14 : q.x - 0.06;
      if (!stunned && !hit && b.x - HALF.length + 0.5 <= edge && headX > edge && wardUp > top - 0.02) hit = q;
      // (pitch dark, the boy frightened, his warning comes late)
      if (headX > q.x - (this._pitchDark() ? DOMINO.warnDark : 1.6) && this._once(`warn-${q.id}`)) {
        if (q.id === 'door') this._say(q.line, 1.2, true);
        else this._say(q.line, 1.4, true, TOM);
        ui.toast(fill(q.hint), { duration: 4 });
      }
    }
    if (hit) {
      // his head meets it
      nx = b.x - 0.05;
      b.v = -BOAT.back;
      this.phase = 'bump';
      this._bumpT = 1.1;
      this._ship(LEAK.hit);
      this._slips++;
      this._lost = 'hurt';
      this._hurt(BOAT.head, 'head');
      audio.play('impact', { intensity: 0.9 });
      ui.toast(fill(hit.hint), { duration: 3.6, tone: 'warn' });
    }
    b.x = nx;

    // what is afloat is run into and shoved aside; the dummies are a fright the first time the light finds one
    this._runInto(dt);

    // the poses
    const duckClip = this._clip(hero, 'duckBoat', 'crouch');
    const padClip = this._clip(hero, 'paddleKneel', 'crouch');
    const bailClip = this._clip(hero, 'bailBoat', 'duckBoat', 'crouch');
    const clip = b.duck > 0.25 ? duckClip : this._bailing > 0.5 ? bailClip : padClip;
    if (hero.current !== clip) hero.play(clip, { fade: 0.18 });
    if (clip === duckClip) hero.setAct(b.duck);
    else if (clip === bailClip) {
      hero.setAim(0, 0);
      hero.setAct(1);
      hero.setSpeed(1);
    } else {
      // the paddle goes over to the side the boat is to be turned AWAY from (paddling on the left turns it to the
      // right), a few strokes a side otherwise; never more often than a change of side takes
      this._sideT -= dt;
      const lean = zWant - b.z;
      const want = Math.abs(lean) > 0.12 ? (lean > 0 ? 1 : -1) : this._sideT <= -3.2 ? -this._side : this._side;
      if (want !== this._side && this._sideT <= 0) {
        this._side = want;
        this._sideT = PADDLE_SWAP + 0.6;
      }
      // the change of side is the clip's own: the aim yaw eased from one side's value to the other's
      const sides = POSES.PADDLE?.sides ?? [0, -30];
      const to = this._side > 0 ? sides[0] : sides[1];
      const rate = Math.abs(sides[0] - sides[1]) / PADDLE_SWAP;
      this._padYaw += clamp(to - this._padYaw, -rate * dt, rate * dt);
      hero.setAim(this._padYaw, 0);
      const swapping = Math.abs(this._padYaw - to) > 0.5;
      hero.setAct(swapping ? Math.max(0.35, this._paddling * 0.6) : this._paddling * 0.6);
      hero.setSpeed(0.7 + 0.6 * this._paddling);
      if (this._paddling > 0.5 && !swapping && this._rng() < dt * 1.5) {
        audio.play('stepWade', { volume: 0.55, pitch: 0.75 + 0.2 * this._rng() });
        w.ripple(b.x - 0.4, b.z + this._side * -0.6, 0.5);
      }
    }

    // on: where the deck head is too low to kneel under, on their backs
    const lieAt = this._lieAt();
    this.rideTask.progress = clamp((b.x - this._rideFrom) / Math.max(0.5, lieAt - this._rideFrom));
    if (b.x >= lieAt || this._rideWon) {
      if (this._rideWon) b.x = Math.max(b.x, lieAt);
      this._crawlBegin();
      return;
    }
    this._chaseBoat();
    const hx = b.x - HALF.length + 0.5;
    const low = this._lowOver().find((q) => hx > q.x - 1.6 && hx < q.x + 0.35);
    ui.showMash({
      label: low ? 'Heads down!' : this._bailing > 0.5 ? 'Bail' : 'Paddle',
      progress: this.rideTask.progress,
      stage: 0,
      stages: 1,
      keys: [{ key: 'Mouse', state: paddling ? 'hold' : 'next' }, { key: 'Shift', state: low ? (ducking ? 'hold' : 'next') : 'idle' }, { key: 'F', state: bailing ? 'hold' : b.water > LEAK.heavy * 0.6 ? 'next' : 'idle' }], // prettier-ignore
      hint: low ? low.hint : b.water > LEAK.heavy * 0.6 ? HINTS5.bail : HINTS5.paddle,
    });
    ui.setBilge(b.water, LEAK.heavy);
    this._cursorState = paddling ? 'grip' : 'open';
    this._cursorLabel = '';
  }

  /** Water comes over the side (a scrape, a bump, the ship's lurch): `k` of a boatful. */
  _ship(k) {
    const b = this.boat;
    b.water = clamp(b.water + k, 0, 0.96);
    this.set.boat.splash?.(clamp(k * 4, 0.3, 1));
  }

  /**
   * The leak, the bailing, the ship's lurch. The water in the boat is b.water (0 dry .. 1 awash): it comes in through
   * the seams all the time they are aboard and paddling, more at every knock, and a great deal when the ship lurches;
   * F takes it out a hatful at a time.
   */
  _leak(dt, bailing) {
    const { ui, audio } = this.game;
    const b = this.boat;
    const set = this.set;
    const was = this._bailing > 0.5;
    this._bailing = damp(this._bailing, bailing ? 1 : 0, 9, dt);
    const now = this._bailing > 0.5;
    b.water = clamp(b.water + LEAK.rate * dt, 0, 1);
    // the hat and the paddle change hands
    if (now !== was) {
      this._inHand(now ? 'hat' : 'paddle');
      this._bailT = 0;
      if (now && this._once('hat')) {
        this._say(LINES5.hat, 1.2, true);
        this._after(1.3, () => this._say(LINES5.silk, 1.4, true, TOM));
        this._after(2.8, () => this._say(LINES5.bucket, 1.4, false));
      }
    }
    if (now) {
      // one hatful a stroke: down, scoop, over the side
      const span = Math.max(0.5, this.hero.duration?.(this._clip(this.hero, 'bailBoat', 'duckBoat', 'crouch')) || 0.9);
      const tip = (POSES.BAIL?.tip ?? 0.62) * span;
      const n0 = Math.floor((this._bailT - tip) / span);
      this._bailT += dt;
      if (Math.floor((this._bailT - tip) / span) > n0) {
        this._bailN++;
        b.water = clamp(b.water - LEAK.bail * span, 0, 1);
        set.boat.bail?.(1);
        audio.play('splash', { volume: 0.45, pitch: 1.3 + 0.2 * this._rng() });
        set.water.ripple(b.x - 0.5, b.z + 0.95, 0.6);
      }
    }
    // the ship lurches under them, once: the sea comes down the passage after the boat and a good deal of it comes in
    if (this._lurchT < 0 && this.phase === 'ride' && b.x > LEAK.lurchAt && b.duck < 0.3) {
      this._lurchT = 0;
      this.line -= SEA.lurch;
      this._ship(LEAK.lurch);
      b.v = Math.max(b.v, 0.75);
      audio.play('groan', { intensity: 1 });
      audio.play('splash', { intensity: 0.9, pitch: 0.7 });
      set.water.ripple(b.x - 1.2, b.z, 1);
      this._say(LINES5.lurch, 1.2, true);
      ui.toast(fill(HINTS5.bail), { duration: 5, tone: 'warn' });
      this.hero.setExpression?.('fear', 0.8);
      this.tom.setExpression?.('fear', 1);
      this._after(2.2, () => {
        this.hero.setExpression?.(null);
        this.tom.setExpression?.(null);
      });
    }
    if (this._lurchT >= 0 && this._lurchT < 4) {
      const t = (this._lurchT += dt);
      b.pitch = 0.16 * Math.exp(-1.5 * t) * Math.sin(4.4 * t);
      b.roll = 0.12 * Math.exp(-1.3 * t) * Math.sin(5.6 * t + 0.8);
      if (t >= 4) b.pitch = b.roll = 0;
    }
    // the boy keeps count
    if (b.water > LEAK.tell && this._once('feet')) {
      this._say(LINES5.feet, 1.4, true, TOM);
      this._after(1.5, () => AFLOAT.has(this.phase) && this._say(LINES5.leaks, 1.6, true));
      if (this._lurchT < 0) ui.toast(fill(HINTS5.bail), { duration: 5, tone: 'warn' });
    }
    if (b.water > LEAK.shout && !now && this._clock - this._shoutAt > 7) {
      this._shoutAt = this._clock;
      this._say(LINES5.bail, 1.2, true, TOM);
    }
  }

  /** What Ward has in his hands in the boat: 'paddle' | 'hat' | 'none' (the other is put down: see _propWant). */
  _inHand(what) {
    this._held = what;
  }

  /**
   * Where the paddle and the hat should be now, by what Ward is doing:
   *   paddle  'hand'    in both hands, paddling (PADDLE.inTop in the top hand's mount: the clip keeps the other hand on it)
   *           'wall'    stood on its long edge against the starboard side (DUCKB.board): heads down, bailing, lying
   *           'strike'  held end-on for the blows at the glass (STRIKE.inR in mount('handR'))
   *           'boat'    lying in the boat (the set's own paddleRest)        'away'  not seen
   *   hat     'hand'    both fists on its brim (BAIL.hat in mount('handR'), its opening up)    'boat'    in the stern corner
   */
  _propWant() {
    const b = this.boat;
    const righted = this.set.boat.righted >= 1;
    if (!righted) return { paddle: 'away', hat: 'away' };
    const pose = this._pose;
    if (pose === 'push' || pose === '' || (!b.aboard && pose === 'paddle')) return { paddle: 'boat', hat: 'boat' };
    if (pose === 'strike') return { paddle: 'strike', hat: 'boat' };
    if (pose === 'paddle' && this.phase === 'force') return { paddle: 'ram', hat: 'boat' };
    if (pose === 'paddle') {
      if (this._held === 'hat') return { paddle: 'wall', hat: 'hand' };
      if (b.duck > 0.25 || this._held === 'none') return { paddle: 'wall', hat: 'boat' };
      return { paddle: 'hand', hat: 'boat' };
    }
    return { paddle: 'wall', hat: 'boat' }; // lying, lifting, hanging: put by
  }

  /**
   * Put the paddle and the hat where _propWant says, every frame after the figures are posed. A change of holder is
   * eased over PROP_EASE seconds from where the prop was in the world, so that nothing jumps from one place to another;
   * the paddle's change of top hand (left / right side) needs no easing: the clip has both hands on it there.
   */
  _props(dt) {
    const boat = this.set.boat;
    const want = this._propWant();
    const st = (this._propSt ||= {
      paddle: { key: null, k: 1, m: new THREE.Matrix4(), p: new THREE.Vector3(), q: new THREE.Quaternion() },
      hat: { key: null, k: 1, m: new THREE.Matrix4(), p: new THREE.Vector3(), q: new THREE.Quaternion() },
    });
    for (const name of ['paddle', 'hat']) {
      const obj = boat[name];
      if (!obj) continue;
      const s = st[name];
      const key = want[name];
      if (key !== s.key) {
        obj.updateWorldMatrix(true, false);
        s.m.copy(obj.matrixWorld);
        s.k = s.key === null || s.key === 'away' || !obj.visible || key === 'away' || !(dt > 0) ? 1 : 0;
        s.key = key;
        this._holdProp(name, obj, key);
        s.p.copy(obj.position); // (its pose in the new holder: what the easing ends on)
        s.q.copy(obj.quaternion);
      } else if (name === 'paddle' && key === 'hand') {
        const top = this.hero.mount(this._paddleTop());
        if (obj.parent !== top) top.add(obj); // (the same local pose in either hand's mount)
      }
      if (s.k < 1 && obj.parent) {
        s.k = Math.min(1, s.k + dt / PROP_EASE);
        const w = smoothstep(0, 1, s.k);
        // from the world pose it had to the pose its new holder gives it
        obj.parent.updateWorldMatrix(true, false);
        _m1.multiplyMatrices(obj.parent.matrixWorld, _m3.compose(s.p, s.q, obj.scale));
        s.m.decompose(_p0, _q0, _s0);
        _m1.decompose(_p1, _q1, _s1);
        _p0.lerp(_p1, w);
        _q0.slerp(_q1, w);
        _m1.compose(_p0, _q0, _s1);
        _m2.copy(obj.parent.matrixWorld).invert().multiply(_m1);
        _m2.decompose(obj.position, obj.quaternion, _s0);
        if (s.k >= 1) {
          obj.position.copy(s.p);
          obj.quaternion.copy(s.q);
        }
      }
    }
  }

  /** The mount the paddle's top hand is: the right hand while it is on the left side (aim yaw >= PADDLE.switchYaw). */
  _paddleTop() {
    const sw = POSES.PADDLE?.switchYaw ?? -15;
    return this._padYaw >= sw ? 'handR' : 'handL';
  }

  /** The pose a held prop has in its holder: sets obj.position / quaternion (false: the set places it itself). */
  _propLocal(name, obj, key) {
    const P = (pose) => (obj.position.fromArray(pose.position), obj.quaternion.fromArray(pose.quaternion), true);
    if (name === 'paddle') {
      if (key === 'hand' && POSES.PADDLE?.inTop) return P(POSES.PADDLE.inTop);
      if (key === 'wall' && POSES.DUCKB?.board) return P(POSES.DUCKB.board);
      if (key === 'strike' && POSES.STRIKE?.inR) return P(POSES.STRIKE.inR);
      // (forcing the door: held level out over the bow, its end on the leaf; in the kneeling figure's frame)
      if (key === 'ram') return (obj.position.set(0, RAM.y, RAM.z + (this._ramK || 0)), obj.quaternion.setFromAxisAngle(_s1.set(1, 0, 0), Math.PI / 2), true);
      if (key === 'hand') return P({ position: [0, 0.105, 0.47], quaternion: [0, 0, 0, 1] });
      if (key === 'wall') return P({ position: [-0.39, 0.18, 0], quaternion: [0.5, 0.5, 0.5, 0.5] });
      if (key === 'strike') return P({ position: [0, 0.22, 0.195], quaternion: [0, 0, 0, 1] });
    } else if (key === 'hand') {
      const h = POSES.BAIL?.hat || { position: [0, 0, 0.16], rotation: [0, 0, -Math.PI / 2] };
      // (BAIL.hat has the opening along +Y; the set's hat has its crown +Y: turned over about X)
      obj.quaternion.setFromEuler(_e2.set(h.rotation[0], h.rotation[1], h.rotation[2])).multiply(_qFlip);
      obj.position.fromArray(h.position);
      return true;
    }
    return false;
  }

  /** Give a prop to its holder, in its final pose there. */
  _holdProp(name, obj, key) {
    const boat = this.set.boat;
    const hero = this.hero;
    if (name === 'paddle') {
      boat.setPaddle?.(key === 'boat' ? 'boat' : key === 'away' ? 'away' : 'hand');
      if (key === 'hand') hero.mount(this._paddleTop()).add(obj);
      else if (key === 'strike') hero.mount('handR').add(obj);
      else if (key === 'wall') boat.anchors.stern.add(obj);
      else if (key === 'ram') hero.group.add(obj); // (DUCKB.board is in the kneeling figure's frame: the stern anchor)
    } else {
      boat.setHat?.(key === 'hand' ? 'hand' : key);
      if (key === 'hand') hero.mount('handR').add(obj);
    }
    if (key === 'hand' || key === 'wall' || key === 'strike' || key === 'ram') this._propLocal(name, obj, key);
    obj.visible = key !== 'away';
  }

  /** How far Ward's head stands over the water, kneeling in the stern, by how far down he is (0..1). */
  _headUp(duck) {
    const floor = -0.47 + (this.set.boat.freeboard ?? 0.3); // the boat's floor over the water (negative: it is 0.47 deep inside)
    return floor + lerp(0.98, 0.46, clamp(duck)); // (sitting on the heels the top of the head is 0.98 over the floor; folded flat, 0.46)
  }

  /** The boat's bow against what is afloat: shoved aside, and the boat loses way. */
  _runInto(dt) {
    const { audio } = this.game;
    const b = this.boat;
    const fl = this.set.floaters;
    if (!fl || !fl.items) return;
    const fx = b.x + HALF.length * 0.7;
    for (let i = 0; i < fl.items.length; i++) {
      const q = fl.items[i];
      const dx = q.x - fx;
      const dz = q.z - b.z;
      const d = Math.hypot(dx, dz);
      const reach = HALF.width + q.radius + 0.05;
      if (d > reach + 1.6) continue;
      // beyond the second doorway the light finds the passage full of what has floated out of the cabins
      if (q.x > BH2 + 0.3 && !this._sawJam && b.aboard && b.x > BH2 - 0.4) this._jamSequence();
      if (d > reach || Math.abs(b.v) < 0.03) continue;
      const side = dz >= 0 ? 1 : -1;
      const push = Math.max(0.25, Math.abs(b.v)) * dt * 2.4;
      fl.shove(i, (dx / (d || 1)) * push + b.v * dt * 0.8, side * push * 1.6, side * 0.6);
      const heavy = q.radius > 0.34; // (a trunk or a table takes the way off the boat; a hat box does not)
      b.v *= heavy ? 1 - 2.6 * dt : 1 - 1.4 * dt;
      if (this._clock - (q._hitAt ?? -9) > 1.2) {
        q._hitAt = this._clock;
        audio.play('doorThump', { volume: 0.5, pitch: heavy ? 0.7 : 1.1 });
        this.set.water.ripple(q.x, q.z, 0.7);
      }
    }
  }

  /** The torch finds the last compartment choked with furniture and luggage: the only way is through it. */
  _jamSequence() {
    this._sawJam = true;
    this._say(LINES5.blocked, 1.6, true, TOM);
    this._after(1.8, () => AFLOAT.has(this.phase) && this._say(LINES5.through, 1.8, true));
    if (this._record) this._after(4.0, () => AFLOAT.has(this.phase) && this._say(LINES5.music, 2, false, TOM));
  }

  // ------------------------------------------------------------------------------------- under the deck head

  /** On their backs: the paddle laid down, palms on the boards. */
  _crawlBegin() {
    const { ui } = this.game;
    const b = this.boat;
    const hero = this.hero;
    const tom = this.tom;
    this.phase = 'crawl';
    this._setBeat('ceiling');
    this._pose = 'lie';
    this._lieX = b.x;
    b.v = 0;
    b.duck = 1;
    this.crawlTask.reset();
    this.task = this.crawlTask;
    this._hand(true);
    this._inHand('none');
    this._bailing = 0;
    ui.setBilge(null);
    hero.play(this._clip(hero, 'lieWalk', 'crouch'), { fade: 0.35 });
    hero.group.position.set(0, 0, 0.25); // (he lies further forward than he knelt)
    hero.setAim(0, 0);
    hero.setSpeed(1);
    this.companion.hold(this._clip(tom, 'lieBoat', 'crouch'));
    this.companion.position.set(0, 0, TOM_LIE); // (his crown at the bow wall)
    tom.setAim(0, 0);
    if (this._once('lie')) {
      this._say(LINES5.ceiling, 1.8, true, TOM);
      this._after(2.0, () => this.phase === 'crawl' && this._say(LINES5.rising, 1.6, true));
      this._after(3.8, () => this.phase === 'crawl' && this._say(LINES5.worse, 1.4, false, TOM));
      ui.toast(fill(HINTS5.crawl), { duration: 5 });
    }
    this._refreshObjectives();
  }

  _updateCrawl(dt) {
    const { ui, input, audio } = this.game;
    const t = this.crawlTask;
    const b = this.boat;
    const hero = this.hero;
    const w = this.set.water;
    if (this.task !== t) return;
    const snap = readInput(input, this._snap);
    // (the hands are on the deck head whenever the button is: there is nothing to miss)
    if (snap.down.M && t.phase === 'reach') snap.pressed.M = Math.max(1, snap.pressed.M);
    snap.aim = 0;
    snap.pull = Math.max(0, input.pointer.dy);
    t.step(dt, snap);
    const held = t.phase === 'held';
    const to = lerp(this._lieX, STOP_X, t.progress);
    b.v = (to - b.x) / Math.max(dt, 1 / 120);
    b.x = damp(b.x, to, 8, dt);
    b.z = damp(b.z, 0, 1.2, dt);
    b.yaw = BOW;
    this._runInto(dt);
    // the palms on the boards over him, walking: the clip's own stroke (lieWalkPalm) at the height the deck head is
    // over the boat's floor, its pace the boat's, so that a planted palm stays where it is on the boards while the
    // boat goes on under it
    const floorY = this.set.boat.floorY ?? Math.max(0, w.levelAt(b.x)) - 0.17;
    const hx = b.x - HALF.length + 0.75; // the small of his back
    const ceil = this._ceilAt(hx + 0.5);
    const lw = POSES.LIEWALK || { cycle: 1.6, plant: 0.55 };
    const perStroke = 0.52 / (lw.plant * lw.cycle); // (m/s of boat at setSpeed(1): a palm pushes 0.52 m in a plant)
    hero.setSpeed(clamp(Math.max(0, b.v) / perStroke, 0, 1.6));
    const palm = POSES.lieWalkPalm;
    if (palm) {
      const tc = hero._clip?.time ?? this._clock;
      const cy = clamp(ceil - floorY, (lw.ceilings?.[0] ?? 0.5) + 0.01, (lw.ceilings?.[1] ?? 0.75) - 0.01);
      hero.group.updateWorldMatrix(true, false);
      hero.group.localToWorld(palm(tc, 0, cy, this._handL));
      hero.group.localToWorld(palm(tc, 1, cy, this._handR));
      hero.setHandTarget('L', this._handL, { blend: 0.25 });
      hero.setHandTarget('R', this._handR, { blend: 0.25 });
    }
    hero.setAct(t.pulling ? 1 : 0.2);
    this._tomFeetOnWard();
    this.tom.setAct(smoothstep(0.5, 0.25, ceil - floorY - 0.47));
    if (t.hit && held) {
      ui.pulseMash(1);
      audio.play('doorKnock', { volume: 0.35, pitch: 0.6 + 0.2 * this._rng() });
    }
    if (b.x > WELL.x0 - HALF.length - 0.2 && this._once('window')) this._say(LINES5.window, 2, true, TOM);
    if (t.complete) {
      this.task = null;
      ui.hideMash();
      b.x = STOP_X;
      b.v = 0;
      hero.setHandTarget('L', null, { blend: 0.25 });
      hero.setHandTarget('R', null, { blend: 0.25 });
      audio.play('objective');
      ui.flashObjective('ride');
      this._save('well');
      this._glassBegin();
      return;
    }
    // the picture: from over the bow, low, looking aft at the two faces under the boards (it stays under the well
    // once the bow is there: the only place with room for a lens)
    // (far enough ahead of the bow for the lens to see over its end into the boat)
    const cx = Math.min(b.x + HALF.length + 0.9, WELL.x1 - 0.2);
    const lvl = Math.max(0, w.levelAt(cx));
    const cy = lvl + Math.max(0.1, Math.min(0.32, this._ceilAt(cx) - lvl - 0.1));
    // (looking a little down the boat: the lamp bowls on the deck head stay higher in the picture)
    this._cutTo(cx, cy, 0.3, b.x - 0.5, Math.max(0, w.levelAt(b.x)) + 0.22, -0.05, 60);
    ui.showMash({ label: 'Walk it along the deck head', progress: t.progress, stage: 0, stages: 1, keys: t.keys(), hint: HINTS5.crawl });
    this._cursorState = held ? 'grip' : 'open';
    this._cursorLabel = '';
  }

  /**
   * Lying head to toe in a boat too short for two lying full length, the boy's soles rest on the top of Ward's
   * lifebelt (the points of Ward's chest frame the clips were checked with).
   */
  _tomFeetOnWard() {
    const j = this.hero._joints?.[2];
    if (!j) return;
    const fl = (this._tomFeet ||= [new THREE.Vector3(), new THREE.Vector3()]);
    j.updateWorldMatrix(true, false);
    j.localToWorld(fl[0].set(0.06, 0.2, 0.26));
    j.localToWorld(fl[1].set(-0.06, 0.2, 0.26));
    if (!this._tomFeetOn) {
      this._tomFeetOn = true;
      this.tom.setFootTarget('L', fl[0], { blend: 0.4 });
      this.tom.setFootTarget('R', fl[1], { blend: 0.4 });
    }
  }

  _tomFeetOff() {
    if (!this._tomFeetOn) return;
    this._tomFeetOn = false;
    this.tom.setFootTarget('L', null, { blend: 0.3 });
    this.tom.setFootTarget('R', null, { blend: 0.3 });
  }

  /** What is overhead at x on the passage's middle line: the deck head, or the lay-light's glass in the well. */
  _ceilAt(x) {
    return x >= WELL.x0 && x <= WELL.x1 ? HEAD + WELL.depth : HEAD;
  }

  // ------------------------------------------------------------------------------------------ the lay-light

  /** Under the lay-light: Ward kneels up with the paddle, the boy keeps his head down. */
  _glassBegin() {
    const { ui } = this.game;
    const b = this.boat;
    const hero = this.hero;
    const tom = this.tom;
    const w = this.set.water;
    this.phase = 'glass';
    this._setBeat('well');
    this._pose = 'strike';
    b.x = STOP_X;
    b.z = 0;
    b.v = 0;
    b.yaw = BOW;
    b.duck = 0;
    this.glassTask.reset();
    this.task = this.glassTask;
    this._hand(true);
    this._inHand('paddle');
    if (this._once('window')) this._say(LINES5.window, 2, true, TOM);
    // (he is under the middle of the well now, forward of where he knelt to paddle)
    hero.group.position.set(0, 0, WELL_X - 0.15 - (STOP_X - HALF.length + 0.5));
    hero.play(this._clip(hero, 'strikeUpReady', 'crouch'), { fade: 0.3 });
    hero.setAim(0, 0);
    hero.setAct(0);
    this.companion.hold(this._clip(tom, 'sitBoat', 'crouch'));
    this.companion.position.set(0, 0, TOM_SIT);
    tom.setAct(0.8);
    const lvl = Math.max(0, w.levelAt(WELL_X));
    // (aft of him on the port side, low under the deck head: the board is on his right, the glass over him)
    this._cutTo(WELL.x0 - 0.22, lvl + 0.3, -0.42, WELL_X + 0.1, HEAD + WELL.depth - 0.05, 0.05, 66, true);
    if (this._once('cover')) this._say(LINES5.cover, 1.6, true);
    this._refreshObjectives();
    ui.toast(fill(HINTS5.glass), { duration: 5 });
  }

  _updateGlass(dt) {
    const { ui, input, audio } = this.game;
    const t = this.glassTask;
    const set = this.set;
    const hero = this.hero;
    if (this.task !== t) return;
    this._local(set.laylight.anchor, _a);
    const snap = readInput(input, this._snap);
    snap.aim = this._pointerAt(_a.x, _a.y, _a.z, GLASS.radius);
    t.step(dt, snap);
    hero.setAct(t.winding ? t.power : 0);
    if (t.hit) {
      // a blow
      const left = t.blowsLeft;
      hero.playOnce(this._clip(hero, 'strikeUp', 'ramDoor'), { fade: 0.05 }).then(() => {
        if (!this._disposed && this.phase === 'glass') hero.play(this._clip(hero, 'strikeUpReady', 'crouch'), { fade: 0.15 });
      });
      ui.pulseMash(1.3);
      if (left > 0) {
        set.laylight.hit();
        audio.play('glassCrack', { intensity: 0.9 });
      }
    } else if (t.slip) {
      this._slips++;
      audio.play('uiBack', { volume: 0.5 });
    }
    if (t.complete) {
      this.task = null;
      this._hand(false);
      ui.hideMash();
      this._glassBeat();
      return;
    }
    ui.showMash({ label: 'Break the glass', progress: t.progress, stage: 0, stages: 1, keys: t.keys(), hint: t.winding ? 'Let go to strike' : HINTS5.glass });
    this._cursorState = t.winding ? 'wind' : snap.aim <= 1 ? 'on' : 'open';
    this._cursorLabel = '';
    ui.setCursor(input.pointer.inside ? input.pointer : null, { state: this._cursorState, power: t.winding ? t.power : 0 });
  }

  /**
   * FILM BEAT: the glass comes down. From low in the bow, looking up past the boy at Ward and the light: the last blow
   * goes home, the glass and its bars come down in pieces into the boat and the water, both of them folded over with
   * their arms over their heads (Ward lets the board drop against the side); then the light of the deck above pours
   * down the open well. Then the lift.
   */
  async _glassBeat() {
    const { audio } = this.game;
    const set = this.set;
    const hero = this.hero;
    const b = this.boat;
    this._take('lift');
    this._setBeat('well');
    this._cinema(true);
    const lvl = Math.max(0, set.water.levelAt(WELL_X));
    // up in the well's recess at its forward port corner, under the glass, looking down and aft into the boat: Ward
    // and the boy folding over, the pieces of glass coming down past the lens on to them
    this._cutTo(WELL.x1 - 0.15, Math.min(lvl + 0.65, HEAD + WELL.depth - 0.12), -0.55, WELL_X - 0.35, lvl + 0.15, 0.05, 72, true);
    // (the blow lands at STRIKE.time into strikeUp: the glass gives then)
    await this._wait(Math.max(0.02, (POSES.STRIKE?.time ?? 0.12) - 0.02));
    if (!this._still('lift')) return;
    const fall = set.laylight.broken ? 1.2 : set.laylight.break() || 1.2;
    audio.play('glassBurst', { intensity: 1 });
    audio.play('objective');
    this._pose = 'cover';
    const duck = this._clip(hero, 'duckBoat', 'crouch');
    hero.play(duck, { fade: 0.14 });
    this._tomDuck = 1;
    const ok = await this._run(clamp(fall, 1.3, 2.2), 'lift', (s) => {
      hero.setAct(smoothstep(0, 0.22, s));
      this.tom.setAct(smoothstep(0, 0.25, s));
      if (s > 0.35 && this._once('glassSplash')) b && set.boat.splash?.(0.6);
    });
    if (!ok) return;
    // the light from above down the open well; the boat rocks on what fell into it
    this._cutTo(WELL.x1 - 0.15, Math.min(lvl + 0.65, HEAD + WELL.depth - 0.12), -0.55, WELL_X - 0.3, lvl + 0.35, 0.05, 72);
    if (!(await this._run(0.7, 'lift', (s) => hero.setAct(1 - smoothstep(0.2, 0.7, s))))) return;
    this._liftSequence(false);
  }

  /**
   * The deck above for the chase camera: its walls and the door, but not the lay-light's coaming and rail (the lens
   * may pass over the low box behind the hero; it used to be pushed into the back of her head there).
   */
  _upperLens() {
    if (this._upperCam) return this._upperCam;
    const w = (this._upperCam = new CollisionWorld());
    w.bounds = this.set.upper.collision.bounds;
    for (const b of this.set.upper.collision.boxes) if (b.tag !== 'laylight') w.boxes.push(b);
    return w;
  }

  /** A spot of the deck above (set.upper.anchors), passage-local. */
  _upperAt(name) {
    const a = this.set.upper.anchors[name];
    this._local(a, _c);
    return { x: _c.x, y: _c.y, z: _c.z };
  }

  /** The glass is out. Ward stands up through it and lifts the boy up on to the deck above. Then the boat goes. */
  async _liftSequence(skip) {
    const { ui, audio } = this.game;
    const b = this.boat;
    const hero = this.hero;
    const tom = this.tom;
    const c = this.companion;
    const set = this.set;
    this._take('lift');
    this._setBeat('well');
    this._pose = 'lift';
    this.task = null;
    this._cinema(true);
    set.laylight.broken || set.laylight.break();
    b.x = STOP_X;
    b.v = 0;
    b.duck = 0;
    const rim = this._local(set.laylight.rim, new THREE.Vector3());
    this._rimAt = rim;
    // FILM BEAT: the boy goes up through the lay-light. From the deck above, forward of the opening and off to port,
    // looking down and aft into it: Ward stands up into the light with the boy, lifts him by the waist, and the boy
    // wriggles out over the rim and turns round on his knees to look back down.
    this._cutTo(rim.x + 1.2, UPPER + 0.85, -0.85, rim.x - 0.4, rim.y + 0.12, 0.0, 54, true); // (close and low: his hands on the boy, the boy's hands on the rim)
    // Ward gets up off his knees and stands, his feet under the opening (the move eased with the clip's fade)
    const zFrom = hero.group.position.z;
    const zTo = rim.x - (POSES.LIFTUP?.rim?.[2] ?? 0.5) - (STOP_X - HALF.length + 0.5);
    hero.play(this._clip(hero, 'liftThrough', 'idle'), { fade: 0.6 });
    hero.setHandTarget('L', null, { blend: 0.4 });
    hero.setHandTarget('R', null, { blend: 0.4 });
    hero.setAim(0, 0);
    hero.setAct(0);
    // the boy gets up from his seat and stands in front of him, Ward's hands on his waist
    this._tomWhere = 'lifted';
    tom.group.updateWorldMatrix(true, false);
    tom.group.getWorldPosition(_b);
    this.room.worldToLocal(_b);
    this._tomFrom = { x: _b.x, y: _b.y, z: _b.z };
    c.hold(null);
    tom.play(this._clip(tom, 'liftedThrough', 'reachUp'), { fade: 0.6 });
    tom.setAct(0);
    this._liftK = 0;
    this._liftIn = 0;
    if (!(await this._run(0.6, 'lift', (s, k) => {
      hero.group.position.z = lerp(zFrom, zTo, smoothstep(0, 1, k));
      this._liftIn = smoothstep(0, 1, k);
    }))) return;
    if (!skip) this._say(LINES5.up, 1.4, true);
    // the lift: one movement, up to the rim
    if (!(await this._run(skip ? 1.2 : 2.0, 'lift', (s, k) => (this._liftK = smoothstep(0, 1, k))))) return;
    // out over the rim on his own: the clip's own path (RIM FRAME: the rim, +Z forward, its floor the coaming's top),
    // down off the coaming on to the deck as he goes over it
    this._tomWhere = 'upper';
    const has = tom.clips.includes('wriggleOut');
    const dur = has ? tom.duration('wriggleOut') : 0.9;
    const path = POSES.wriggleOutOrigin;
    const from = c.position.clone();
    if (has) tom.playOnce('wriggleOut', { fade: 0.1 });
    hero.setAct(0.6);
    let pushing = true;
    const drop = rim.y - UPPER;
    if (!(await this._run(dur, 'lift', (s, k) => {
      if (path) {
        path(s, _c);
        const end = smoothstep(0, 0.25, k); // (from where the lift left his hips into the clip's path)
        c.position.set(lerp(from.x, rim.x + _c.z, end), rim.y + _c.y - drop * smoothstep(0.12, 0.45, _c.z), lerp(from.z, rim.z - _c.x, end));
        // (her cupped hands go up with his foot as he gets his knee over, then let go)
        if (pushing && s < 0.55) this._liftHands(1);
        else if (pushing) {
          pushing = false;
          hero.setHandTarget('L', null, { blend: 0.4 });
          hero.setHandTarget('R', null, { blend: 0.4 });
          hero.setAct(0.2);
        }
      } else c.position.set(lerp(from.x, rim.x + 0.5, k), lerp(from.y, UPPER, smoothstep(0, 0.6, k)), from.z);
      c.heading = BOW; // (the clip turns him round to face the opening)
    }))) return;
    // he shuffles round on his knees to the starboard side of the opening, where Ward's collar will come up
    const kneel = c.position.clone();
    const haul = { x: rim.x + TOM_HAUL.x, z: rim.z + TOM_HAUL.z };
    if (!(await this._run(0.5, 'lift', (s, k) => {
      const w = smoothstep(0, 1, k);
      c.position.set(lerp(kneel.x, haul.x, w), UPPER, lerp(kneel.z, haul.z, w));
    }))) return;
    // braced on his knees facing the opening, ready to heave back (the same facing the wriggle ended in)
    c.heading = AFT;
    tom.play(this._clip(tom, 'haulCollar', 'crouch'), { fade: 0 });
    tom.setAct(0.3);
    // and the ship lurches: the sea comes up the passage, and takes the boat from under him
    audio.play('groan', { intensity: 1 });
    audio.play('rumble', { intensity: 1 });
    audio.play('waterSurge', { intensity: 1 });
    this._say(LINES5.theBoat, 1.2, true, TOM);
    await this._goesBeat();
    if (this.phase !== 'lift') return;
    this._cinema(false);
    this._hangBegin();
    ui.toast(fill(HINTS5.haul), { duration: 5, tone: 'warn' });
  }

  /**
   * FILM BEAT: the boat goes. Ward's hands go to the rim; the surge takes the boat forward from under his feet and he is
   * left hanging from the rim by his hands, his legs dropping into the filling well (the change from standing in the
   * boat to hanging is one movement: his hands stay on the rim while his feet drop away). Filmed from the deck above.
   */
  async _goesBeat() {
    const hero = this.hero;
    const b = this.boat;
    const set = this.set;
    const rim = this._rimAt;
    this._holdHands = false;
    // from above the aft end of the opening, looking forward and down: his back and his hands on the rim, the boy
    // beyond on his knees, the boat going away under the deck head below
    this._cutTo(rim.x - 1.55, UPPER + 1.45, -0.35, rim.x - 0.05, rim.y - 0.55, 0.05, 58);
    this._cut.rate = 2.2;
    // the hands to the rim, a shoulder's width apart
    this._rimHands(0.35);
    if (!(await this._run(0.45, 'lift', () => this._rimHands(0.35)))) return;
    // out of the boat: the figure is the room's now, where it was in the world
    hero.group.updateWorldMatrix(true, false);
    this.room.attach(hero.group);
    b.aboard = false;
    const A = hero.group.position.clone();
    const yaw0 = hero.group.rotation.y;
    this._rig(A.x, A.y, A.z, yaw0);
    this._pose = 'hang';
    hero.play(this._clip(hero, 'hang', 'tread'), { fade: 0.4 });
    hero.setAim(0, HANG.pitch);
    const B = { x: rim.x + HANG.dx, y: rim.y, z: rim.z };
    this._hangY = 0;
    await this._run(0.4, 'lift', (s, k) => {
      const w = smoothstep(0, 1, k);
      this._rigAt.set(lerp(A.x, B.x, w), lerp(A.y, B.y, w), lerp(A.z, B.z, w));
      this._rigYaw = lerp(yaw0, BOW, w);
      // the boat is swept on forward under the deck head
      b.v = damp(b.v, 1.6, 2.5, 1 / 60);
      this._rimHands(0.1);
    });
  }

  /** Ward's hands on the boy: under his arms (k < 0.5), then both cupped under his right foot (k >= 0.5). */
  _liftHands(k) {
    const hero = this.hero;
    const tom = this.tom;
    const across = _s0.set(0, 0, 1).applyQuaternion(this.room.getWorldQuaternion(_q));
    if (k < 0.5) {
      tom.getBonePosition('chest', _c);
      this._handL.copy(_c).addScaledVector(across, -0.13).y -= 0.08;
      this._handR.copy(_c).addScaledVector(across, 0.13).y -= 0.08;
    } else {
      tom.getBonePosition('footR', _c);
      this._handL.copy(_c).addScaledVector(across, -0.045).y -= 0.05;
      this._handR.copy(_c).addScaledVector(across, 0.045).y -= 0.05;
    }
    const sw = k < 0.5 ? 'arms' : 'foot';
    const blend = this._liftGrip !== sw ? 0.3 : 0.12;
    this._liftGrip = sw;
    hero.setHandTarget('L', this._handL, { blend, grip: 0.8 });
    hero.setHandTarget('R', this._handR, { blend, grip: 0.8 });
  }

  /** Ward's palms on the lay-light's forward rim, a shoulder's width apart (blend: seconds). */
  _rimHands(blend = 0.2) {
    const rim = this._rimAt || this._local(this.set.laylight.rim, (this._rimAt = new THREE.Vector3()));
    const hero = this.hero;
    // (he faces the bow: his left hand is to port; held by the boy, it is up over the lip in both of his)
    if (this._holdHands) this.set.group.localToWorld(this._handL.copy(this._holdAt()));
    else this.set.group.localToWorld(this._handL.set(rim.x - 0.02, rim.y + 0.01, rim.z - HANG.half));
    this.set.group.localToWorld(this._handR.set(rim.x - 0.02, rim.y + 0.01, rim.z + HANG.half));
    hero.setHandTarget('L', this._handL, { blend, grip: 1 });
    hero.setHandTarget('R', this._handR, { blend, grip: 1 });
  }

  /** Where Ward's left hand is held by the boy (passage-local), by how far the haul has gone. */
  _holdAt() {
    const rim = this._rimAt;
    const k = this.haulTask?.progress ?? 0;
    return (this._holdV ||= new THREE.Vector3()).set(rim.x + HOLD.x + HOLD.back * k, rim.y + HOLD.y + HOLD.up * k, rim.z + HOLD.z);
  }

  /** Hanging from the rim by the hands, the well filling under him: taken with the mouse, hauled out by strokes. */
  _hangBegin() {
    const hero = this.hero;
    const b = this.boat;
    const set = this.set;
    const rim = this._rimAt || (this._rimAt = this._local(set.laylight.rim, new THREE.Vector3()));
    this.phase = 'hang';
    this._setBeat('out');
    this._pose = 'hang';
    this._hangT = 0;
    this._hangY = 0;
    this._holdHands = false;
    if (!this._rigged) {
      // off the boat: the figure hangs from the rim (the `hang` pose's origin is the hands)
      hero.group.updateWorldMatrix(true, false);
      this.room.attach(hero.group);
      b.aboard = false;
      this._rig(rim.x + HANG.dx, rim.y, rim.z, BOW);
      hero.play(this._clip(hero, 'hang', 'tread'), { fade: 0.2 });
    }
    this._rigAt.set(rim.x + HANG.dx, rim.y, rim.z);
    this._rigYaw = BOW;
    this._rimHands(0.2);
    hero.setAim(0, HANG.pitch);
    hero.setAct(0.2);
    this.haulTask.reset();
    this.task = this.haulTask;
    this._hand(true);
    this._refreshObjectives();
  }

  _updateHang(dt) {
    const { ui, input, audio } = this.game;
    const t = this.haulTask;
    const set = this.set;
    const hero = this.hero;
    const tom = this.tom;
    const b = this.boat;
    if (this.task !== t) return;
    this._hangT += dt;
    // the boat is swept forward under the deck head and out of sight
    b.v = damp(b.v, 1.6, 1.5, dt);
    b.x += b.v * dt;
    b.load = 0;
    const rim = this._local(set.laylight.rim, _b);
    const snap = readInput(input, this._snap);
    snap.aim = t.phase === 'reach' ? this._pointerAt(rim.x, rim.y, rim.z, HAUL.radius) : 0;
    snap.pull = Math.max(0, input.pointer.dy);
    const was = t.phase;
    t.step(dt, snap);
    const held = t.phase === 'held';
    // his hands stay on the rim; hauling, his body comes up toward them stroke by stroke (the arms bend: a pull-up)
    this._hangY = damp(this._hangY, held ? HANG.up * t.progress + (t.pulling ? 0.03 : 0) : 0, 6, dt);
    this._rigAt.set(rim.x + HANG.dx, rim.y + this._hangY, rim.z); // (the figure up; its hands held on the rim)
    this._rimHands(0.15);
    hero.setAct(held ? 0.3 + 0.7 * t.progress : 0.15);
    hero.setAim(0, HANG.pitch + 2 * Math.sin(this._clock * 1.7));
    hero.setExpression?.(held ? 'strain' : 'fear', held ? 0.5 + 0.5 * t.progress : 0.8);
    tom.setExpression?.('effort', held ? 0.6 + 0.4 * t.progress : 0.5);
    hero.setWetLevel(1.45);
    // hand to hand: once Ward has the rim, his left hand goes up over the lip into the boy's; the boy holds it by the
    // hand and the wrist with both of his (a hand's width apart along Ward's forearm) and leans back with the haul
    if (held && !this._holdHands) {
      this._holdHands = true;
      this._rimHands(0.45);
    }
    if (this._holdHands) {
      hero.getBonePosition('handL', _c);
      _a.set(-0.05, -0.03, 0).applyQuaternion(this.room.getWorldQuaternion(_q)); // (down the forearm: aft and down)
      this._tomL.copy(_c).add(_s1.set(0, 0.035, 0));
      this._tomR.copy(_c).add(_a);
      tom.setHandTarget('L', this._tomL, { blend: 0.35, grip: 1 });
      tom.setHandTarget('R', this._tomR, { blend: 0.35, grip: 1 });
      tom.setAim?.(0, -10 - 15 * t.progress); // (leaning back with his whole weight)
    } else {
      // reaching down for it
      this.set.group.localToWorld(this._tomL.copy(this._holdAt()).add(_s1.set(0, 0.05, 0.05)));
      this.set.group.localToWorld(this._tomR.copy(this._holdAt()).add(_s1.set(0, 0.05, -0.05)));
      tom.setHandTarget('L', this._tomL, { blend: 0.4, grip: 0.3 });
      tom.setHandTarget('R', this._tomR, { blend: 0.4, grip: 0.3 });
    }
    this._holdErr = Math.max(tom.handError('L'), tom.handError('R'), hero.handError('L'));
    tom.setAct(held ? 0.5 + 0.5 * t.progress : 0.3);
    if (t.cue === 'grip') {
      audio.play('uiConfirm', { volume: 0.7 });
      if (this._once('got')) this._say(LINES5.gotYou, 2, true, TOM);
    }
    if (t.hit && held) {
      ui.pulseMash(1);
      audio.play('creak', { intensity: 0.5, pitch: 1.3 });
    }
    if (t.slip === 'released' && was === 'held') {
      // let go: back down into the well (and out of the boy's hands)
      this._holdHands = false;
      this._slips++;
      this._lost = 'well';
      this._hurt(HAUL.fall, 'fall');
      audio.play('splash', { intensity: 0.9 });
    } else if (t.slip === 'miss') audio.play('uiBack', { volume: 0.5 });
    // the well fills: once the water is over his head with no hold taken, he is drowning in it
    const level = Math.max(0, set.water.levelAt(rim.x));
    if (level > rim.y - 0.75 && !held && this._hangT > 2.5) {
      this._lost = 'well';
      this.health.damage(9 * dt, 'well');
    }
    if (t.complete) {
      this.task = null;
      this._hand(false);
      ui.hideMash();
      tom.setHandTarget('L', null, { blend: 0.2 });
      tom.setHandTarget('R', null, { blend: 0.2 });
      this._outSequence();
      return;
    }
    ui.showMash({
      label: held ? 'Haul yourself out' : 'Take the rim!',
      progress: t.progress,
      stage: 0,
      stages: 1,
      keys: t.keys(),
      hint: held ? HINTS5.haul : 'Take the rim: hold the mouse button on it',
    });
    this._cursorState = held ? 'grip' : snap.aim <= 1 ? 'on' : 'open';
    this._cursorLabel = '';
  }

  /**
   * FILM BEAT: hauled out. From the deck above, low and forward of the opening: Ward comes up over the rim on locked
   * arms, a knee over, rolls out on to the deck beside the boy and comes up on his knee, the water slopping in the well
   * behind him. One movement (climbOut's own path, in the frame of the opening's rim), checked against the coaming:
   * he goes down off its top on to the deck as he comes over it.
   */
  async _outSequence() {
    const { ui, audio } = this.game;
    const p = this.player;
    const c = this.companion;
    const hero = this.hero;
    const set = this.set;
    this._take('out');
    this._lost = 'hurt';
    this._cinema(true);
    audio.play('objective');
    const rim = this._rimAt || (this._rimAt = this._local(set.laylight.rim, new THREE.Vector3()));
    this._cutTo(rim.x + 2.2, UPPER + 0.95, -1.05, rim.x - 0.1, rim.y - 0.1, 0.0, 50, true);
    const has = hero.clips.includes('climbOut');
    const dur = has ? hero.duration('climbOut') : 1.2;
    const path = POSES.climbOutOrigin || null;
    // the clip's opening: its middle 0.35 aft of its front edge, the rim
    const O = { x: rim.x - CLIMB_HALF, y: rim.y, z: rim.z };
    if (path) path(0, _c);
    else _c.set(0, -1.55, 0);
    // (from where the haul left him: his feet under his hands, into the clip's own start, eased out by the press-up)
    hero.getBonePosition('footL', _b);
    hero.getBonePosition('footR', _a);
    _b.add(_a).multiplyScalar(0.5);
    this.room.worldToLocal(_b);
    const off = { x: _b.x - (O.x + _c.z), y: 0, z: _b.z - (O.z - _c.x) };
    if (has) hero.playOnce('climbOut', { fade: 0 });
    hero.setHandTarget('L', null, { blend: 0.3 });
    hero.setHandTarget('R', null, { blend: 0.3 });
    hero.setAim(0, 0);
    hero.setExpression?.('effort', 0.9);
    c.humanoid.setExpression?.('relief', 0.8);
    this._after(dur, () => hero.setExpression?.('relief', 0.6));
    this._tomFeetOff();
    c.humanoid.setHandTarget('L', null, { blend: 0.3 });
    c.humanoid.setHandTarget('R', null, { blend: 0.3 });
    const drop = rim.y - UPPER;
    const ok = await this._run(dur, 'out', (s, k) => {
      if (path) path(s, _c);
      else _c.set(0.45 * k, lerp(-1.55, 0, k), 0.55 * k);
      const ease = 1 - smoothstep(0, 0.45, s);
      const fwd = CLIMB_CLEAR * smoothstep(dur * 0.65, dur, s); // (off the coaming's edge, clear of it)
      this._rigAt.set(O.x + _c.z + off.x * ease + fwd, O.y + _c.y - drop * smoothstep(0.85, 1.35, s), O.z - _c.x + off.z * ease);
      this._rigYaw = BOW;
    });
    if (!ok) return;
    const fin = this._rigAt.clone();
    this._unrig();
    this._upper = true;
    this._ashore();
    p.collision = set.upper.collision;
    this.cam.collision = this._upperLens();
    this.cam.maxY = UPPER + HEAD - 0.3;
    c.collision = set.upper.collision;
    p.teleport(fin.x, fin.z, BOW);
    p.playAction(this._clip(hero, 'crouch', 'idle'), { loop: true, fade: 0.3 });
    this._tomWhere = 'follow';
    c.teleport(c.position.x, c.position.z, AFT);
    c.stay();
    this._cutTo(rim.x + 1.6, UPPER + 1.0, -0.9, fin.x - 0.2, UPPER + 0.6, 0.0, 54);
    this._say(LINES5.have, 1.2, true);
    await this._wait(1.6);
    if (!this._still('out')) return;
    this._say(LINES5.keep, 1.8, true, TOM);
    await this._wait(2.0);
    if (!this._still('out')) return;
    this._say(LINES5.noBoat, 0.9, true);
    await this._wait(1.0);
    if (!this._still('out')) return;
    this._cinema(false);
    ui.flashObjective('well');
    this._setBeat('door');
    this.things.setEnabled('door', true);
    this.cam.yaw = BOW;
    this._cutOff(1.0);
    c.follow(p);
    this._free();
  }


  async _leaveSequence() {
    const { audio, ui } = this.game;
    const p = this.player;
    this._take('leaving');
    ui.showControls(false);
    await p.walkTo(this._doorAt.x, this._doorAt.z, { heading: BOW, speed: 1.3 });
    if (!this._still('leaving')) return;
    p.playAction('tryDoor', { fade: 0.1 });
    await this._wait(0.6);
    if (!this._still('leaving')) return;
    this._doorTo = 1;
    audio.play('wardrobeOpen', { intensity: 0.8, pitch: 0.9 });
    audio.play('keyTap', { volume: 0.9 });
    await this._wait(1.4);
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
    const total = recordPart(3, 5, { time: this.time, damage: this.health.taken, cleanTasks: Math.max(0, 6 - this._slips), tasks: 6, order: this._domOrder() });
    setFlag('p5order', this._domOrder()); // (the chapter's results can name it)
    if (this.onNextPart) {
      // the chapter runs straight on into the wireless room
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
        { label: 'Fuse order', value: this._domOrder() },
      ],
      nextTitle: null,
      onReplay: () => this.onRestart?.(null),
      onMenu: () => this.onQuit?.(),
    });
  }

  // ------------------------------------------------------------------------------- THE DOMINO PROTOCOL (script5 DOMINO)
  //
  // The fuse board decides the passage. Three systems are joined through the three circuits that feed the cable:
  //   POWER  the board (_updateFuses: _domCut / _domRestore)
  //   WATER  the bilge pump (the sea's creep in _applyWorld), the junction box, the watertight door and what backs up
  //          behind it (_domUpdate)
  //   RIDE   the light the ride has (lamps, emergency lamps, the torch), the door in the way (_updateRide -> force), the
  //          water the surge ships into the boat (the bilge, bailing)
  // One click sets off a chain whose links are each seen (the set) and written in the chain strip (ui.setChain).

  /** The domino's state for the start of a beat: before the board everything runs; after it, as it was left. */
  _domReset(beat) {
    const dead = at(beat) >= at('wardrobe');
    const saved = dead ? this._domLoad() : null;
    this._dom = {
      order: saved?.order ?? (dead ? [7, 11, 3] : []),
      pump: !dead,
      magnet: !dead,
      lamps: !dead,
      junction: saved?.junction ?? false,
      doorK: saved?.doorK ?? 0,
      shutAt: saved?.shutAt ?? null, // level clock when it shut (null: not shut)
      magnetAt: dead ? this._clock - DOMINO.hold : null, // level clock when the magnet let go
      slam: false,
      backup: saved?.backup ?? 0,
      forced: dead && !saved, // (a jump past the board with no board played: the door stands open)
      slipped: false,
      tick: 0,
      lines: {},
      fresh: {},
      readAim: new THREE.Vector3(),
    };
    if (saved && saved.shutAt !== null) this._dom.shutAt = this._clock - (saved.shutFor ?? 0);
    const set = this.set;
    set.pump?.setRunning?.(this._dom.pump);
    set.junction?.setFlooded?.(this._dom.junction);
    set.wtDoor?.setShut?.(this._dom.doorK);
    set.wtDoor?.setLeak?.(this._dom.backup);
    if (this._dom.junction) set.lamps.setEmergency(0);
    this.game.ui.setChain?.(null);
    if (dead && saved) this._domChainsFromState();
  }

  _domLoad() {
    try {
      const s = getFlag('p5domino');
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  }

  /** A checkpoint, with the domino's state (so a retry carries the same trouble into the ride). */
  _save(cp) {
    const d = this._dom;
    if (d) setFlag('p5domino', JSON.stringify({ order: d.order, junction: d.junction, doorK: d.doorK, shutAt: d.shutAt, shutFor: d.shutAt === null ? 0 : this._clock - d.shutAt, backup: d.backup }));
    saveCheckpoint(cp, this.health.value);
  }

  /** The sea's creep before the launch: faster with the pump stopped, and further. */
  _domSea() {
    const off = this._dom && !this._dom.pump;
    return { idle: SEA.idle * (off ? DOMINO.idleOff : 1), least: off ? DOMINO.leastOff : SEA.least };
  }

  /**
   * The waterline (the sea's edge on the floor, `line`) at which the junction box goes under: the set's floodLine when
   * the sea can reach it before the clock runs out, else the script's DOMINO.junctionX.
   */
  _junctionX() {
    const f = this.set.junction?.floodLine;
    return Number.isFinite(f) && f > SHUT + 0.15 && f < SEA.start ? f : DOMINO.junctionX;
  }

  /** Rebuild the chain strip from the state a checkpoint saved (a retry starts with the trouble it had). */
  _domChainsFromState() {
    const d = this._dom;
    if (d.junction) this._chain('pump', 'THE JUNCTION BOX IS UNDER ▸ the green lamps are out');
    else this._chain('pump', `THE SEA ▸ junction box under ${this._junctionWhen()}`);
    if (d.doorK >= 1) this._chain('magnet', `THE DOOR IS SHUT ▸ ${d.backup > 0.5 ? 'the sea piling up behind it' : 'a little water behind it'} ▸ it will have to be forced`);
    else if (!d.forced) this._chain('magnet', `W.T. DOOR MAGNET OFF ▸ the door is swinging shut ▸ shut in ${this._eta((1 - d.doorK) * DOMINO.shutTime)}`);
    this._chain('lamps', `FUSE ORDER ${this._domOrder()}`);
  }

  /** Seconds until the sea's edge reaches the junction box at the present rate (Infinity if it never will). */
  _junctionEta() {
    const d = this._dom;
    const jx = this._junctionX();
    if (d.junction) return 0;
    if (this.line <= jx) return 0;
    const afloat = AFLOAT.has(this.phase) || this.boat.aboard;
    const sea = this._domSea();
    // (before the launch it stops creeping short of the box: then it goes on, afloat, at SEA.rate)
    if (!afloat && SEA.start - sea.least > jx) return (Math.min(this.line, SEA.start - sea.least) - jx) / SEA.rate;
    return (this.line - jx) / (afloat ? SEA.rate : sea.idle);
  }

  /** "in 0:40" / "about 0:40 into the ride" / "soon": when the junction box goes under, in words for the strip. */
  _junctionWhen() {
    const eta = this._junctionEta();
    if (!Number.isFinite(eta)) return 'later';
    const afloat = AFLOAT.has(this.phase) || this.boat.aboard;
    const sea = this._domSea();
    if (!afloat && SEA.start - sea.least > this._junctionX()) return `about ${this._eta(eta)} into the ride`;
    return `in ${this._eta(eta)}`;
  }

  /** A chain's line in the strip (by system); it flashes for a moment when it changes. */
  _chain(sys, text) {
    const d = this._dom;
    if (d.lines[sys] === text) return;
    d.lines[sys] = text;
    d.fresh[sys] = this._clock + 2.5;
    this._chainShow();
  }

  _chainShow() {
    const d = this._dom;
    const lines = ['pump', 'magnet', 'lamps', 'ride'].filter((k) => d.lines[k]).map((k) => ({ text: d.lines[k], fresh: this._clock < (d.fresh[k] ?? -1) }));
    this.game.ui.setChain?.(lines.length ? lines : null);
  }

  /** A circuit thrown: its chain starts. The outcome depends on the state the others are in. */
  _domCut(id) {
    const { audio } = this.game;
    const d = this._dom;
    const set = this.set;
    const sys = DOMINO.circuits[id];
    if (!sys) return;
    d.order = d.order.filter((x) => x !== id).concat(id);
    if (sys === 'pump') {
      d.pump = false;
      set.pump?.setRunning?.(false);
      audio.play('creak', { intensity: 0.4, pitch: 0.5 });
      this._after(0.8, () => this._say(LINES5.pumpOff, 1.4, false, TOM));
      this._after(2.4, () => this._say(LINES5.pumpWhy, 1.6, false));
      if (this.line <= this._junctionX()) {
        // (the water is already at the box: it shorts at once)
        this._chain('pump', 'BILGE PUMP OFF ▸ the water is already at the junction box ▸ it shorts NOW');
        this._domJunction();
      } else this._chain('pump', `BILGE PUMP OFF ▸ the sea rises ${DOMINO.idleOff}x faster ▸ junction box under ${this._junctionWhen()} ▸ green lamps will fail`);
    } else if (sys === 'magnet') {
      d.magnet = false;
      d.magnetAt = this._clock;
      audio.play('doorThump', { intensity: 0.5, pitch: 0.6 });
      this._after(0.9, () => this._say(LINES5.magnetOff, 1.4, false, TOM));
      this._after(2.5, () => this._say(LINES5.magnetWhy, 1.8, false));
      const left = DOMINO.hold + (1 - d.doorK) * DOMINO.shutTime;
      this._chain('magnet', d.pump ? `W.T. DOOR MAGNET OFF ▸ the door shuts in ${this._eta(left)} ▸ the pump still runs: little water will back up behind it` : `W.T. DOOR MAGNET OFF ▸ the door shuts in ${this._eta(left)} ▸ the PUMP IS OFF: the sea will pile up behind it`);
    } else {
      d.lamps = false;
      set.lamps.setMain(0);
      this._after(0.5, () => this._say(LINES5.lights, 1.4, false, TOM));
      if (d.junction || set.lamps.emergency < 0.5) {
        this._chain('lamps', 'LIGHTING MAIN OFF ▸ the green lamps are already gone ▸ NO LIGHT but Tom\'s torch');
        this._after(1.8, () => this._say(LINES5.dark, 1.6, true, TOM));
      } else this._chain('lamps', this.phase === 'fuses' && this.fuseTask.done < FUSES.need.length ? 'LIGHTING MAIN OFF ▸ dark ▸ the board can only be read in Tom\'s torch' : 'LIGHTING MAIN OFF ▸ the passage is dark ▸ the green lamps and the torch are all there is');
    }
  }

  /** A circuit put back: its system runs again (and the cable is live again). */
  _domRestore(id) {
    const d = this._dom;
    const set = this.set;
    const sys = DOMINO.circuits[id];
    if (!sys) return;
    d.order = d.order.filter((x) => x !== id);
    this._say(LINES5.putBack, 0.9, true);
    if (sys === 'pump') {
      d.pump = true;
      set.pump?.setRunning?.(true);
      this._chain('pump', d.junction ? 'BILGE PUMP ON ▸ too late for the junction box' : 'BILGE PUMP ON ▸ the sea is held back again');
    } else if (sys === 'magnet') {
      d.magnet = true;
      d.magnetAt = null;
      this._chain('magnet', d.doorK > 0.02 ? 'W.T. DOOR MAGNET ON ▸ the door swings back open' : 'W.T. DOOR MAGNET ON ▸ the door is held open');
    } else {
      d.lamps = true;
      set.lamps.setMain(1);
      this._chain('lamps', 'LIGHTING MAIN ON ▸ the lamps are back');
    }
  }

  /** The junction box shorts: the green emergency lamps go out. */
  _domJunction() {
    const d = this._dom;
    if (d.junction) return;
    d.junction = true;
    this.set.junction?.setFlooded?.(true);
    this.set.lamps.setEmergency(0);
    this.game.audio.play('arc', { intensity: 0.7 });
    this._say(LINES5.junction, 1.6, true, TOM);
    this._chain('pump', `${d.lines.pump ? d.lines.pump.split(' ▸ ')[0] : 'THE SEA'} ▸ the junction box is under ▸ it shorted ▸ the GREEN LAMPS ARE OUT${d.lamps ? '' : ': only the torch'}`);
  }

  /** Every frame: the door ratchets shut, the water backs up behind it, the sea reaches the junction box. */
  _domUpdate(dt) {
    const d = this._dom;
    if (!d || !(dt > 0)) return;
    const { audio } = this.game;
    const set = this.set;
    // the junction box
    if (!d.junction && this.line <= this._junctionX()) this._domJunction();
    // (slipped past a door still closing: the bow has shoved the leaf back open)
    if (d.pushBack && d.doorK > 0) {
      d.doorK = Math.max(0, d.doorK - dt / 1.0);
      set.wtDoor?.setShut?.(d.doorK);
    }
    // the watertight door: the magnet off, it swings shut; on again (and not yet forced) it swings back open
    if (!d.forced) {
      const want = d.magnet ? 0 : 1;
      // (the catch holds it DOMINO.hold s, ticking, then it swings; in front of a waiting boat the backed-up flow slams it)
      const held = want && d.magnetAt !== null && this._clock - d.magnetAt < DOMINO.hold && !d.slam;
      if (held) {
        d.tick -= dt;
        if (d.tick <= 0) {
          d.tick = 0.9;
          audio.play('doorKnock', { volume: 0.12, pitch: 2.1 });
        }
      }
      if (d.doorK !== want && !held) {
        const was = d.doorK;
        d.doorK = want ? Math.min(1, d.doorK + dt / (d.slam ? 1.6 : DOMINO.shutTime)) : Math.max(0, d.doorK - dt / 6);
        set.wtDoor?.setShut?.(d.doorK);
        d.tick -= dt;
        if (d.tick <= 0 && d.doorK > 0 && d.doorK < 1) {
          d.tick = 0.55;
          audio.play('doorKnock', { volume: 0.18, pitch: 1.9 });
        }
        if (was < 1 && d.doorK >= 1) {
          d.shutAt = this._clock;
          audio.play('doorThump', { intensity: 0.9, pitch: 0.5 });
          this._chain('magnet', `${d.pump ? 'THE DOOR IS SHUT ▸ the pump still runs: a little water backs up behind it' : 'THE DOOR IS SHUT ▸ the pump is off: the sea is piling up behind it'} ▸ it will have to be forced`);
        }
        if (want === 0 && d.doorK <= 0) d.shutAt = null;
      }
      if (d.doorK >= 1 && d.shutAt !== null) {
        const b = clamp((this._clock - d.shutAt) / DOMINO.fill) * (d.pump ? DOMINO.pumpHelps : 1);
        d.backup = Math.max(d.backup, b);
        set.wtDoor?.setLeak?.(d.backup);
      }
    }
    // the strip: the junction's countdown while it is coming, and the fresh flashes going off
    if (!d.junction && !d.pump && d.lines.pump && d.lines.pump.startsWith('BILGE PUMP OFF ▸ the sea')) {
      const eta = this._junctionEta();
      if (Number.isFinite(eta)) this._chain('pump', `BILGE PUMP OFF ▸ the sea rises faster ▸ junction box under ${this._junctionWhen()} ▸ green lamps will fail`);
    }
    if (Object.values(d.fresh).some((t) => t > this._clock - dt && t <= this._clock)) this._chainShow();
  }

  _eta(s) {
    if (!Number.isFinite(s)) return 'a while';
    const n = Math.max(0, Math.round(s));
    return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
  }

  /** Pitch dark (both kinds of lamp out): the boy is frightened, the torch wavers, his warnings come late. */
  _pitchDark() {
    return this.set.lamps.main < 0.5 && this.set.lamps.emergency < 0.5;
  }

  /** The order the circuits went in, for the results: "7 PUMP ▸ 11 DOOR ▸ 3 LAMPS". */
  _domOrder() {
    const short = { 3: 'LAMPS', 7: 'PUMP', 11: 'DOOR' };
    return (this._dom?.order || []).map((id) => `${id} ${short[id]}`).join(' ▸ ') || '-';
  }

  // ------------------------------------------------------------------------------------------- forcing the door

  /** The boat at the shut watertight door: force it with the paddle (a grip task, harder with more water behind it). */
  _forceBegin() {
    const { ui } = this.game;
    const d = this._dom;
    this.phase = 'force';
    this.boat.v = 0;
    const g = DOMINO.grip;
    const k = 1 / (1 + DOMINO.hard * d.backup);
    this.forceTask = new GripTask({ ...g, perPx: g.perPx * k, perHit: g.perHit * k, maxRate: g.maxRate * k });
    this.task = this.forceTask;
    this._held = 'paddle';
    this._say(LINES5.doorShut, 1.4, true, TOM);
    this._after(1.5, () => this.phase === 'force' && this._say(LINES5.force, 1.2, true));
    this._chain('ride', `THE DOOR IS SHUT ▸ force it with the paddle ▸ ${d.backup > 0.5 ? 'a lot of water behind it: it is heavy' : 'not much water behind it'}`);
    ui.toast(fill(HINTS5.force), { duration: 5, tone: 'warn' });
  }

  _updateForce(dt) {
    const { ui, input, audio } = this.game;
    const t = this.forceTask;
    const d = this._dom;
    const b = this.boat;
    if (this.task !== t) return;
    const snap = readInput(input, this._snap);
    if (snap.down.M && t.phase === 'reach') snap.pressed.M = Math.max(1, snap.pressed.M); // (the paddle is on it already)
    snap.aim = 0;
    snap.pull = Math.max(0, -input.pointer.dy);
    snap.pressed.S = snap.pressed.W;
    t.step(dt, snap);
    const held = t.phase === 'held';
    // the door gives a little with each heave (it creaks open against the water) and closes again if he stops
    d.doorK = 1 - 0.25 * t.progress;
    this.set.wtDoor?.setShut?.(d.doorK);
    // both hands on the paddle held out over the bow, its end on the leaf, driving it with each stroke; the boy ducks
    this._ramK = damp(this._ramK || 0, t.pulling ? 0.06 : 0, 10, dt);
    const pad = this.set.boat.paddle;
    if (pad && pad.parent === this.hero.group && this._propSt?.paddle.k >= 1) pad.position.z = RAM.z + this._ramK;
    this.hero.group.updateWorldMatrix(true, false);
    this.hero.group.localToWorld(this._handR.set(-0.08, RAM.y + 0.02, RAM.z - 0.36 + this._ramK));
    this.hero.group.localToWorld(this._handL.set(0.08, RAM.y + 0.02, RAM.z - 0.18 + this._ramK));
    this.hero.setHandTarget('L', this._handL, { blend: 0.3, grip: 1 });
    this.hero.setHandTarget('R', this._handR, { blend: 0.3, grip: 1 });
    this.tom.setAct(1);
    this.hero.setAct(held ? 0.6 + 0.4 * t.progress : 0.2);
    this.hero.setExpression?.(held ? 'effort' : null, 0.6 + 0.4 * t.progress);
    if (t.hit && held) {
      ui.pulseMash(1);
      audio.play('creak', { intensity: 0.7, pitch: 0.5 + 0.2 * this._rng() });
    }
    this._chaseBoat();
    if (t.complete) {
      // it goes: the surge carries the boat through and ships water into it
      const s = 0.35 + 0.65 * d.backup;
      d.forced = true;
      d.doorK = 0;
      this.set.wtDoor?.release?.();
      this.set.wtDoor?.surge?.(s);
      this.set.wtDoor?.setShut?.(0);
      audio.play('waterSurge', { intensity: 0.6 + 0.4 * s });
      audio.play('doorThump', { intensity: 1, pitch: 0.6 });
      b.v = DOMINO.surgeV * (0.5 + 0.5 * s);
      b.duck = 1; // (heads down: the surge takes them under the top of the doorway)
      this._ship(DOMINO.surgeBilge * s);
      this.hero.setExpression?.('fear', 0.7);
      this._after(1.6, () => this.hero.setExpression?.(null));
      this._chain('ride', `THE DOOR GIVES ▸ the surge carries the boat through ▸ it ships water (${Math.round(DOMINO.surgeBilge * s * 100)}%) ▸ BAIL`);
      this.hero.setHandTarget('L', null, { blend: 0.3 });
      this.hero.setHandTarget('R', null, { blend: 0.3 });
      this._ramK = 0;
      this.task = this.rideTask;
      this.phase = 'ride';
      this._doorSurgeT = 1.4;
      ui.hideMash();
      ui.toast(fill(HINTS5.duck), { duration: 3, tone: 'warn' });
      return;
    }
    ui.showMash({ label: 'Force the door', progress: t.progress, stage: 0, stages: 1, keys: t.keys(), hint: HINTS5.force });
    this._cursorState = held ? 'grip' : 'open';
    this._cursorLabel = '';
  }

  // ------------------------------------------------------------------------------------------- the rest

  _updateHero(dt) {
    const hero = this.hero;
    const b = this.boat;
    // the light that goes with them once the lamps are out: behind and above, so that they are never a black shape
    const dark = this.set.lamps.main < 0.5 && !this._upper && !this._board.on && this._pose !== 'hang'; // (no fill in the well while he hangs: it shone up off the water in the middle of the picture)
    this.glow.intensity = damp(this.glow.intensity, dark ? (b.aboard ? GLOW.boat : GLOW.dark) : 0, 4, dt > 0 ? dt : 1);
    if (this._glowAt) {
      // (a film beat lights its own subject: from the lens's side)
      this.glow.position.copy(this._glowAt);
      if (dt > 0) this.glow.intensity = damp(this.glow.intensity, GLOW.beat, 4, dt);
      return;
    }
    if (b.aboard || this._pose === 'push') {
      // (behind the boat on the lens's side and low: the stern, Ward's back and the hull's mahogany are lit, not a
      // black box against the light ahead)
      // (a SOFT fill only, high and well back: the boy's torch ahead is the key light. Low and close it burnt her back
      // white.)
      const lx = b.x - 1.6;
      const lvl = Math.max(0, this.set.water.levelAt(lx));
      this.glow.position.set(lx, Math.min(lvl + 1.15, HEAD - 0.12), b.z * 0.5);
      return;
    }
    if (this._rigged) return;
    const p = this.player;
    const depth = p.waterDepth;
    this.glow.position.set(p.position.x - 0.8 * Math.sin(p.heading), p.position.y + 1.7, p.position.z - 0.8 * Math.cos(p.heading));
    hero.setGroundShadow(1 - smoothstep(0.05, 0.25, depth), p.position.y - p.groundY);
    if (depth > 0.05) hero.setWetLevel(Math.min(1.45, depth));
    if (dt > 0 && this._reachT <= 0 && this.phase === 'roam') hero.setHandTarget('L', null, { blend: 0.3 });
  }

  _updateTom(dt) {
    const c = this.companion;
    const tom = this.tom;
    const hero = this.hero;
    const b = this.boat;
    const where = this._tomWhere;
    if (where === 'boat') {
      // in the bow: his light on the way ahead; his head goes down when Ward's does, and by itself at a doorway
      if (this._pose === 'paddle' || this._pose === 'push') {
        // (the first doorway is high enough for a boy sitting up; the pipe and the second doorway are not)
        const tx = b.x + HALF.length - 0.55 + TOM_SIT;
        const nearLow = this.phase !== 'push' && this._lowOver().some((q) => tx > q.x - 1.0 && tx < q.x + 0.5);
        const down = Math.max(b.duck, nearLow ? 1 : 0);
        this._tomDuck = damp(this._tomDuck, down, 7, dt);
        tom.setAct(this._tomDuck);
        tom.setAim(clamp(-b.z * 18, -30, 30), -6);
      }
    } else if (where === 'lifted') {
      // lifted by the waist: his hips in front of Ward, rising with the lift
      const k = this._liftK;
      hero.setAct(k);
      tom.setAct(k);
      hero.group.updateWorldMatrix(true, false);
      // (where the boy's hips are in the adult's frame: the clips' own path)
      if (POSES.liftThroughPath) POSES.liftThroughPath(k, _a);
      else _a.set(0, lerp(0.717, 1.13, k), lerp(0.34, 0.47, k));
      hero.group.localToWorld(_a);
      this.room.worldToLocal(_a);
      if (tom.group.parent !== this.room) {
        tom.group.removeFromParent();
        this.room.add(tom.group);
      }
      // (getting up off his seat into it: eased from where he sat)
      const f = this._tomFrom;
      const w = this._liftIn ?? 1;
      if (f && w < 1) _a.set(lerp(f.x, _a.x, w), lerp(f.y, _a.y, w), lerp(f.z, _a.z, w));
      c.position.copy(_a);
      c.heading = BOW;
      // Ward's hands on him the whole way: under his arms for the lift, then (as his hands reach the rim) cupped under
      // his right foot for the last push up
      this._liftHands(k);
    }
    const p = this.player.position;
    const near = where === 'follow' && Math.hypot(c.position.x - p.x, c.position.z - p.z) < 2.2 && c.speed < 0.3 && this.phase !== 'fuses';
    c.lookAt = near ? hero.getBonePosition('head', _b) : null;
    c.update(dt);
    tom.update(dt);
    tom.setGroundShadow(where === 'follow' ? 1 - smoothstep(0.05, 0.25, c.waterDepth) : 0, 0);
    if (where === 'follow' && c.waterDepth > 0.05) tom.setWetLevel?.(c.waterDepth);
  }

  /** The torch is the boy's the whole part: on the fuse board, on the wardrobe, and from the bow on the way ahead. */
  _updateTorch(dt) {
    const torch = this.torch;
    const set = this.set;
    const b = this.boat;
    const dark = set.lamps.main < 0.5;
    // close under the deck head, in the well and on the deck above every surface is a hand's breadth from the lens:
    // at full strength the torch burnt a white hole in the middle of the picture there
    const close = this._closeTorch();
    torch.intensity = this._board.on ? TORCH.board[dark ? 1 : 0] : close ? (this.phase === 'heave' ? TORCH.heave : TORCH.close) : dark ? (this.boat.aboard ? TORCH.dark : TORCH.foot) : TORCH.lit; // (on foot the two of them are close to it: at full strength it burnt her white)
    let aim = null;
    if (this._board.on) {
      // (in the dark he holds the light on the hand's switch, late and shaky; lit, on the middle of the board)
      if (dark && this._dom) aim = this._aim.copy(this._dom.readAim).add(_c.set(0.03 * Math.sin(this._clock * 7.3), 0.025 * Math.sin(this._clock * 5.1 + 1), 0));
      else aim = this._board.aim;
    }
    else if (this.phase === 'heave') {
      this._local(set.boat.anchors.edge, this._aim);
      aim = this._aim;
    } else if (this._tomWhere === 'boat') {
      // ahead of the boat, low over the water (up at the glass under the lay-light)
      // (lying: up at the boards over Ward's face, aft, away from the lens in the bow)
      if (this._pose === 'lie') aim = this._aim.set(b.x - 0.7, this._ceilAt(b.x - 0.7) - 0.02, b.z);
      else if (this._pose === 'strike') this._local(set.laylight.anchor, (aim = this._aim));
      else aim = this._aim.set(b.x + 4.5, Math.max(0, set.water.levelAt(b.x + 4.5)) + 0.45, b.z * 0.4);
    } else if (this._tomWhere === 'upper') {
      // (his hands busy on Ward's: the torch in his fist points down at the deck in front of his knees, away from the well)
      const cp = this.companion.position;
      if (this.phase === 'hang' || this.phase === 'out' || this._pose === 'hang') aim = this._aim.set(cp.x + 0.7, UPPER, cp.z + 0.1);
      else this._local(set.laylight.rim, (aim = this._aim));
    }
    // pitch dark: the boy is frightened and his light wavers
    if (aim && this._pitchDark() && this._tomWhere === 'boat') aim = this._aim.add(_c.set(0, 0.08 * Math.sin(this._clock * 3.7), 0.1 * Math.sin(this._clock * 2.3)));
    const afraid = this._pitchDark() && this._tomWhere === 'boat' && this.phase !== 'launch';
    if (afraid !== !!this._tomAfraid) {
      this._tomAfraid = afraid;
      this.tom.setExpression?.(afraid ? 'fear' : null, 0.8);
    }
    torch.spillIntensity = this._pose === 'hang' ? 0.2 : 1.6; // (its glow round his hands shone back off the water in the well)
    torch.carry(this.tom, this.room, aim, dt);
  }

  /** The torch is in close quarters: lying under the deck head, in the well, lifted through, on the deck above. */
  _closeTorch() {
    const p = this._pose;
    const ph = this.phase;
    return ph === 'heave' || p === 'lie' || p === 'strike' || p === 'cover' || p === 'lift' || p === 'hang' || this._tomWhere === 'lifted' || this._tomWhere === 'upper';
  }

  /** The hand's ring, where the mouse is. */
  _updateCursor() {
    const { input, ui } = this.game;
    const p = input.pointer;
    if (this.phase === 'glass') return; // (the glass draws its own, with the wind-up)
    if (!p.inside) {
      ui.setCursor(null);
      return;
    }
    ui.setCursor(p, { state: this._cursorState || 'open', label: this._cursorLabel || '' });
  }

  _onStep(e) {
    const { audio } = this.game;
    const d = e.depth;
    audio.play(d < 0.02 ? 'stepDry' : d < 0.35 ? 'stepWet' : 'stepWade', { volume: e.running ? 1 : 0.75, pitch: 0.92 + Math.random() * 0.16 });
    const p = this.player.position;
    if (d > 0.02 && this._rng() < 0.6) this.set.water.ripple(p.x, p.z, 0.25 + Math.min(0.5, d));
  }

  // ------------------------------------------------------------------------------------------- debug

  /** debug.skipTo: put the world at the start of a beat (tests must not depend on walking or fast fingers). */
  _skipTo(beat) {
    if (!BEATS5.includes(beat) || this.phase === 'complete' || this.phase === 'dead') return false;
    const { ui } = this.game;
    ui.hideMash();
    ui.showPrompt(null);
    ui.setMarker(null);
    ui.setLetterbox(false, 0);
    ui.showHUD(true);
    ui.showControls(true);
    if (this._upper) {
      this._upper = false;
      this.player.collision = this.set.collision;
      this.cam.collision = this.set.collision;
      this.cam.maxY = HEAD - 0.12;
      this.companion.collision = this.set.collision;
    }
    this._world(beat);
    if (beat === 'door') {
      this.player.collision = this.set.upper.collision;
      this.cam.collision = this._upperLens();
      this.cam.maxY = UPPER + HEAD - 0.3;
      this.companion.collision = this.set.upper.collision;
    }
    if (this.phase === 'roam') {
      this.player.inputEnabled = true;
      this.player.jumpEnabled = true;
      this.things.enabled = true;
      this.cam.enabled = true;
      this.cam.snap();
    }
    this._refreshObjectives();
    if (beat === 'fuses') this._fuseStart();
    return true;
  }

  dispose() {
    if (this._disposed) return;
    super.dispose();
    const { audio } = this.game;
    audio.stopLoop('spark', { fade: 0.2 });
    this._offStep?.();
    this._offBlur?.();
    this.camera.fov = CAMERA.fov;
    this.camera.updateProjectionMatrix();
    this._ashore();
    this.player.dispose();
    this.cam.dispose();
    this.companion.dispose();
    this.torch.dispose();
    this.glow.removeFromParent();
    this.glow.dispose();
    this.tom.group.removeFromParent();
    this.tom.dispose();
    this.hero.dispose();
    this.set.dispose();
  }
}
