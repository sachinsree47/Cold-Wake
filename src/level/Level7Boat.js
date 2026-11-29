// =====================================================================================================
// Level7Boat - Part 7, "The Last Boat" (the first part of chapter 4): the boat deck at night, the ship down by the bow.
// Rewritten for WP36 (29 Nov 2026) to the outline the owner approved: the chairs sliding down the deck, Pell and the
// doors, out along the davit's arm over the sea, Tom held out over the gap and let go, the door that must not be
// opened, and the run up a deck that becomes a wall, to the stern rail.
//
// CONTRACT (used by states/Level7State.js and the tests):
//   new Level7Boat(game)
//   async build()                     the set, the sea, the hero, Tom, Pell, an officer, a seaman, the parrot
//   scene, camera
//   start({ checkpoint, carry })      begin the part, or take it up again at 'davit' | 'tom' | 'door' | 'run'
//   update(dt)
//   phase: 'intro' | 'roam' | 'scene' | 'arm' | 'hang' | 'knock' | 'freed' | 'hold' | 'drop' | 'door' | 'away' |
//          'catch' | 'end' | 'complete' | 'dead'
//   beat: one of script7.js BEATS7
//   time: number                      seconds of gameplay so far
//   onRestart(checkpoint | null), onQuit, onNextPart     set by the state
//   room, set (BoatDeck), sea (Seascape), hero, player, cam, tom, companion, pell, officer, seaman, parrot
//   health, things, task, armTask (GripTask: hauling back up on to the arm), knockTask (StrikeTask)
//   wl, trimDeg, rollDeg, height       how she lies: where the sea meets the deck (deck x), her trim and roll, and the
//                                      deck's height above the sea at x = 0
//   debug: { info(), teleport(x, z, heading), skipTo(beat), winTask(), holdSea(on), screen(what), step(seconds),
//            lean(radians), swingNow(m) }
//   dispose()
// Objective ids in the HUD list: 'boat', 'davit', 'tom', 'door', 'aft'.
//
// HOW IT RUNS (docs/story.md, Part 7; data in script7.js). All positions are DECK-LOCAL (= room-local: +X the bow and
// downhill, +Z starboard = outboard). The deck is flat in its own frame; the level tilts and sinks the room that
// carries it; the sea (a Seascape, level in the world) is what the deck goes down into. The camera keeps world up, so
// the deck reads as the slope it is.
//   intro   out of the start door forward; Tom climbs on to Ward's back (climbOnBack, then piggyback)
//   roam    (beat 'deck') up the deck, aft, W A S D, Space: the chairs come sliding down at them in waves set off by
//           how far up the deck the hero has come; a chair that catches the hero knocks him down the deck
//   scene   (beat 'pell') Tom slides off Ward's back; Pell, chalk on his hands; the six lines; the jammed fall
//   arm     out along the forward davit's arm: the mouse left / right is the body's weight against the lean, W edges
//           out; past the slip the hero comes off and hangs (hang: a GripTask, hold and stroke to haul up)
//   knock   kneeling at the head: a StrikeTask on the jammed turn, its mark open while the fall is slack
//   freed   (film) the turn flies out, the bow drops level with a crash, the hero thrown flat on the arm; back, and a
//           jump down to the deck
//   hold    (beat 'tom') the button held: the boy lifted by the wrists and held out over the gap; let up: let go - only
//           as her gunwale swings in under him (else he is hauled back); the arms tire
//   drop    (film) he drops into the boat
//   door    Pell goes below; F at the door shuts it; the button held = hands on it, push the mouse away when it bucks;
//           at the last, fists on it and F is offered: NOT pressing it is the right thing
//   away    (film) "Boat's away!"; the door goes; Pell's lantern floats out, alight; the bow goes under
//   roam    (beat 'run') up the deck as the sea comes up it: chairs, the funnel, the collapsible
//   catch   the deck is a wall: click the stern rail (or F) as it comes in reach
//   end     (film) a hand on the rail, the deck going up to the vertical; the boat's lantern out on the sea
// SHE NEVER STOPS GOING DOWN: she settles the whole time, and from the run on the sea comes up the deck faster than a
// walk.
// =====================================================================================================

import * as THREE from 'three';
import { BOATDECK, CHAPTERS, PARTS } from '../config.js';
import { applyAttitude } from '../core/attitude.js';
import { DEG, clamp, damp, lerp, smoothstep } from '../core/mathx.js';
import { fill, getProfile } from '../core/profile.js';
import { recordPart, retryHealth, saveCheckpoint } from '../core/progress.js';
import { BoatDeck } from '../world/boatdeck/BoatDeck.js';
import { armTop, BOAT as BOATL, DAVIT, GAP, LOOSE, PROPS } from '../world/boatdeck/layout.js';
import { Seascape } from '../world/seascape/Seascape.js';
import { Parrot } from '../world/props/Parrot.js';
import { Humanoid } from '../characters/Humanoid.js';
import { PlayerController } from '../player/PlayerController.js';
import { ThirdPersonCamera } from '../player/ThirdPersonCamera.js';
import { GripTask, StrikeTask, readInput } from '../tasks/index.js';
import { PartBase } from './PartBase.js';
import { Companion } from './Companion.js';
import { ARM, BEATS7, CHAIRS7, DOOR, DROP, END7, GAME_OVER7, HINTS7, LINES7, OBJECTIVES7, OFFICER, PARROT, PELL, RUN, SEAMAN, SHIP7, SLOPE, TOM, VOICE } from './script7.js';

const CH = CHAPTERS[3]; // chapter 4
const PART = PARTS[6]; // part 7
const D = BOATDECK;
const A = D.anchors;
const G = 9.81;
const PLAYING = new Set(['start', 'roam', 'arm', 'hang', 'knock', 'hold', 'door', 'catch']);
const PAUSABLE = new Set([...PLAYING, 'intro', 'opening', 'scene', 'climbArm', 'haulUp', 'freed', 'drop', 'board', 'away', 'end']);
const MUSIC = { deck: 0.55, pell: 0.3, davit: 0.75, tom: 0.6, door: 0.85, run: 1, rail: 1 };
// (the order of the world's states: the beats of the part, then the old ones that are cut - door, run, rail - kept only
// so that no state of theirs is ever reached; 'tom' is the boarding's first half)
const ORDER = [...BEATS7, 'door', 'run', 'rail'];
const at = (beat) => ORDER.indexOf(beat === 'tom' ? 'board' : beat);
const AFT = -Math.PI / 2; // heading up the deck
const BOWH = Math.PI / 2;
const WALL = -D.halfZ;
const HZ = D.halfZ;
const FX = BOATL.fwd; // the forward davit (the jammed one)
const BOY_REACH = 1.47; // the boy's palms above his feet, arms straight up (the hang clip's ring, scaled to him)
// Holding the boy out: the hero first stands back from the deck edge with the boy in front of him (z0); lifted, the boy
// is carried a step to the edge (z1, as far as the deck's edge lets a body go) and held out at arm's length.
const HOLD = { x: A.boatStand.x, z0: 1.95, z1: HZ - 0.29, lift: 0.11, reach0: 0.42, reach1: 0.62 };

// Composed shots (deck-local, see shots.js): { start, end, from: { pos, look }, to: { pos, look } }
const shot = (pos, look, pos2 = pos, look2 = look, end = 60) => [{ start: 0, end, from: { pos, look }, to: { pos: pos2, look: look2 } }];
const SHOTS = {
  intro: shot([9.6, 1.55, 1.3], [14.0, 1.0, -2.1], [10.3, 1.5, 1.0], [14.0, 1.05, -2.1], 9),
  climb: shot([11.6, 1.25, 0.9], [13.9, 1.0, -1.6], [11.9, 1.3, 0.8], [13.9, 1.05, -1.6], 6),
  meet: shot([-1.2, 1.6, 2.15], [-4.4, 1.15, 0.5], [-1.6, 1.6, 2.1], [-4.4, 1.2, 0.5], 12),
  two: shot([-3.7, 1.55, 2.25], [-3.7, 1.45, 0.45], [-3.6, 1.55, 2.2], [-3.75, 1.45, 0.45]),
  onPell: shot([-2.05, 1.72, -0.32], [-4.3, 1.58, 0.6], [-2.15, 1.72, -0.3], [-4.3, 1.58, 0.6]), // over Ward's right shoulder, on Pell
  onWard: shot([-5.3, 1.72, 1.3], [-3.1, 1.6, 0.38], [-5.2, 1.72, 1.28], [-3.1, 1.6, 0.38]), // over Pell's right shoulder, on Ward
  hands: shot([-3.35, 1.5, 1.45], [-4.3, 1.42, 0.55], [-3.45, 1.5, 1.4], [-4.3, 1.45, 0.55]),
  davitUp: shot([-3.6, 1.3, 0.55], [-1.3, 1.45, 2.4], [-3.7, 1.32, 0.5], [-1.3, 1.5, 2.45]),
  arm: shot([-2.15, 2.75, 0.95], [-1.3, 1.6, 3.95], [-2.1, 2.7, 1.0], [-1.3, 1.6, 3.95]),
  knock: shot([-0.15, 2.55, 2.85], [-1.3, 1.35, 4.3], [-0.2, 2.5, 2.9], [-1.3, 1.35, 4.3]),
  // (inside the passage, behind the hero's shoulder: the shut door, his hand to it, the night beyond as it opens)
  passage: shot([14.42, 1.72, -4.55], [14.12, 1.2, -1.9], [14.4, 1.7, -4.4], [14.12, 1.15, -1.6], 6),
  // (from out over the water forward of the boat, looking back at the ship's side: the man on the arm, the boat below)
  freed: shot([2.2, 1.7, 6.6], [-1.5, 1.15, 3.8], [2.0, 1.75, 6.5], [-1.5, 1.2, 3.8]),
  jumpDown: shot([2.3, 1.55, -0.7], [-1.0, 1.0, 2.1], [2.25, 1.55, -0.65], [-1.0, 0.95, 2.1]),
  tomTalk: shot([-3.1, 1.45, 1.05], [-4.9, 1.2, 2.45], [-3.2, 1.45, 1.1], [-4.9, 1.2, 2.45]),
  // (behind the hero's right shoulder, looking down past the boy into the gap and the boat swinging under it)
  hold: shot([-3.35, 1.95, 0.85], [-5.05, 0.45, 3.15], [-3.35, 1.95, 0.85], [-5.05, 0.45, 3.15]),
  // (the drop is filmed on from the hold's own camera, no cut; then from above the boat as he comes to the thwart)
  // (from the rail beside the falls, looking down the ship's side as she goes down it, then from out on the sea)
  lowering: shot([-2.7, 2.0, 2.45], [-5.2, -5.5, 4.8], [-2.8, 2.0, 2.45], [-5.4, -9.0, 5.2], 7),
  pullAway: shot([-13, 4.2, 19], [-3, -2.5, 3.5], [-13.5, 4.4, 20], [-1, -2.5, 3.5]),
  boatTop: shot([-3.1, 2.55, 2.15], [-4.9, -0.85, 3.75], [-3.2, 2.5, 2.2], [-4.9, -0.85, 3.75]),
  pellGoes: shot([0.1, 1.6, 1.4], [2.4, 1.15, -2.3], [0.3, 1.6, 1.3], [2.5, 1.15, -2.3]),
  // (from forward by the rail: the hero against the door, and up the deck beyond him the boat's falls paying out)
  door: shot([6.6, 2.25, 1.95], [0.2, 0.7, -0.8], [6.6, 2.25, 1.95], [0.2, 0.7, -0.8]),
  funnel: shot([-2.0, 0.45, 2.0], [-5.6, 10.5, -8.4], [-2.2, 0.5, 2.1], [2.5, 6.0, -7.6], 2.2),
  burst: shot([0.7, 0.55, 0.9], [2.6, 0.7, -2.2], [0.75, 0.5, 0.95], [2.6, 0.65, -2.2]),
  lantern: shot([4.1, 0.42, 0.8], [2.3, 0.25, -1.4], [4.6, 0.38, 0.9], [3.5, 0.2, -0.9]),
  sea: shot([7.2, 1.7, -0.7], [16.5, -0.1, 0.9], [6.8, 1.75, -0.7], [16, -0.1, 0.9]),
  caught: shot([-31.4, 2.3, -2.6], [-28.6, 0.5, -0.6], [-31.7, 2.8, -2.9], [-27.5, 0.0, -0.5]),
  // (over the rail above him, looking down the deck that is now a wall to the sea, the boat's lantern out on it)
  away: shot([-31.0, 2.6, -1.9], [-25, -0.4, 1.6], [-31.3, 3.0, -2.1], [-23, -0.6, 2.4]),
};

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _px = { x: 0, y: 0, onScreen: false };

export class Level7Boat extends PartBase {
  constructor(game) {
    super(game);
    this.PLAYING = PLAYING;
    this.PAUSABLE = PAUSABLE;
    this.beat = 'deck';
    this.wl = SHIP7.deck.wl;
    this.trimDeg = SHIP7.deck.trim;
    this.rollDeg = 0;
    this.height = this.wl * Math.sin(this.trimDeg * DEG);
    this.armTask = new GripTask(ARM.haul);
    this.knockTask = new StrikeTask(ARM.strike);

    this._lost = 'hurt';
    this._slow = 1;
    this._slowTo = 1;
    this._rollT = 0;
    this._lurch = 0; // the lurch envelope (degrees of extra roll), decaying
    this._lurchV = 0;
    this._lurchIn = ARM.lurch.first;
    this._lurchWarn = false;
    this._settleFloor = SHIP7.pell.wl + 0.5;
    this._sink = -1; // seconds since the run began (the sea coming up the deck), or -1
    this._holdSea = false;
    this._rig = { on: false, x: 0, y: 0, z: 0, heading: 0, roll: 0, pitch: 0 };
    this._waves = [];
    this._hitT = 0; // seconds until another chair may knock the hero down
    this._knocked = 0; // seconds of being knocked down left
    this._tomOn = 'stand'; // 'back' | 'stand' | 'held' | 'fall' | 'boat'
    this._climb = null; // Tom climbing on to the back
    this._slide = null; // Tom sliding off the back
    this._swing = 0; // the boat's swing on her falls (m)
    this._swingT = 0;
    this._swingA = 0.18;
    this._swingAto = 0.18;
    this._swingV = 0;
    this._tilt = 1;
    this._tiltTo = 1;
    this._lower = 0;
    this._lowerTo = 0;
    this._boatFree = false; // cast off and on the sea
    this._boatSea = null; // { t, x, z, yaw } in the world while she pulls away
    this._arm = null; // the walk along the arm: { s, b, v, sL, sR, stepT, moving }
    this._knock = null; // { wind, strike, t }
    this._jamK = 0;
    this._hold = null; // the boy over the gap: { u, uTo, state, arms, rest }
    this._door = null; // the door: { k, strength, nextBuck, warn, answered, pushT, pushAcc, bang, sound }
    this._doorOpen = 0;
    this._doorOpenTo = 0;
    this._pellAt = 'fall'; // 'fall' | 'meet' | 'walk' | 'door' | 'below'
    this._pellMove = null;
    this._lanternAt = 'deck'; // 'deck' | 'pell' | 'hidden' | 'afloat'
    this._lantern = { x: 0, z: 0, y: 0 };
    this._crew = 'boat'; // 'boat' | 'run' | 'rail'
    this._funnelGone = false;
    this._looseGone = false;
    this._catch = null; // { t, lunge }
    this._end = null;
    this._grip = new THREE.Vector3();
    this._gripL = new THREE.Vector3();
    this._gripR = new THREE.Vector3();
    this._handL = new THREE.Vector3();
    this._handR = new THREE.Vector3();
    this._footL = new THREE.Vector3();
    this._footR = new THREE.Vector3();
    this._look = new THREE.Vector3();
    this._cursor = 'open';
    this._startDoor = 0;
    this._startDoorTo = 0;
    this._knockSlide = null;
    this._freed = null;
    this._drop = null;

    this.debug = {
      teleport: (x, z, heading) => {
        this.player.teleport(x, z, heading);
        this.cam.snap();
      },
      skipTo: (beat) => this._skipTo(beat),
      winTask: () => this._winTask(),
      holdSea: (on = true) => (this._holdSea = !!on),
      lean: (b) => {
        if (this._arm) {
          this._arm.b = b;
          this._arm.v = 0;
        }
      },
      swingNow: (m) => {
        this._swing = m;
        this._swingV = 0;
      },
      /** Where something is on the screen now ({ x, y } CSS px): 'jam' | 'rail' | 'door' | 'centre'. */
      screen: (what) => {
        if (what === 'jam') this._jamPoint(_a);
        else if (what === 'rail') _a.set(D.aftX + 0.02, D.railH, this.player.position.z);
        else if (what === 'door') _a.set(D.stairDoor.x, 1.2, WALL + 0.05);
        else {
          const vp = this.game.viewport;
          return { x: vp.width / 2, y: vp.height / 2, onScreen: true };
        }
        this._project(_a.x, _a.y, _a.z, _px);
        return { x: _px.x, y: _px.y, onScreen: _px.onScreen };
      },
      info: () => this._info(),
    };
  }

  get setGroup() {
    return this.set.group;
  }

  get gameOver() {
    return { title: 'Lost with the Meridian', reason: GAME_OVER7[this._lost] || GAME_OVER7.hurt };
  }

  // ------------------------------------------------------------------------------------------- build

  async build() {
    const game = this.game;
    this.sea = new Seascape(game);
    this.sea.attach(this.scene);
    this.room = new THREE.Group();
    this.room.name = 'RoomRoot';
    this.scene.add(this.room);
    this.set = new BoatDeck(game);
    this.room.add(this.set.group);

    this.hero = new Humanoid({ preset: 'hero', female: getProfile().gender === 'f' });
    this.hero.setLifebelt(true);
    this.hero.setWet(0.6);
    this.hero.setWetLevel(0.5);
    this.room.add(this.hero.group);
    this.player = new PlayerController(game, { humanoid: this.hero, collision: this.set.collision });
    this.cam = new ThirdPersonCamera(game, { camera: this.camera, collision: this.set.collision, room: this.room, fadeTarget: this.hero.group, maxY: 4.5 });
    this.cam.follow(this.player);

    this.tom = new Humanoid({ preset: 'boy' });
    this.tom.setWet?.(0.6);
    this.room.add(this.tom.group);
    this.companion = new Companion(game, { humanoid: this.tom, collision: this.set.collision });
    this.companion.target = this.player;

    // the men: Pell (a steward, chalk on his hands), the officer loading the boat, a seaman at her falls
    const man = (seed, preset = 'crew') => {
      const h = new Humanoid({ preset, seed });
      this.room.add(h.group);
      return h;
    };
    this.pell = man(3, 'passenger'); // the steward in his own coat and cap: never mistaken for the officer's uniform
    this.officer = man(4);
    this.seaman = man(9, 'passenger'); // a man off the after deck, helping at the boat
    // chalk on Pell's palms: a smear of white on each
    this._chalk = [];
    const chalkMat = new THREE.MeshLambertMaterial({ color: 0xdcd8cc, transparent: true, opacity: 0.85, depthWrite: false });
    this._chalkMat = chalkMat;
    for (const side of ['handL', 'handR']) {
      // a thin smear over the palm and the heel of the hand (it is what is left of the chalk he marked the doors with)
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.04, 12), chalkMat);
      m.scale.set(0.9, 1.3, 1);
      m.position.set(0, -0.01, 0.006);
      m.name = `pell:chalk${side}`;
      this.pell.mount(side).add(m);
      this._chalk.push(m);
    }

    // the parrot, Admiral, on the boat's bow (let go under the dome in Part 4: here it is)
    this.parrot = new Parrot({ shadows: false, seed: 3 });
    this.parrot.group.visible = false;
    this.scene.add(this.parrot.group);
    this.parrot.release();
    this.set.boat.bowEnd.add(this.parrot.flight);
    this.parrot.flight.position.set(-0.25, 0.02, 0);
    this.parrot.bird.position.set(0, 0, 0);
    this.parrot.bird.rotation.set(0, -Math.PI / 2, 0);
    this._parrotTalk = 0;

    // a little light that goes with the hero (the night and three deck lamps give the rest)
    this.glow = new THREE.PointLight(0xc8d4ee, 1.5, 6, 1.6);
    this.room.add(this.glow);

    this._offStep = this.player.on('step', (e) => this.game.audio.play(this.player.waterDepth > 0.05 ? 'stepWet' : 'stepDry', { volume: e.running ? 1 : 0.7, pitch: 0.92 + Math.random() * 0.16 }));
    this._offBlur = game.events.on('blur', () => {
      if (!this._disposed && !game.paused && !game.ui.modal && PLAYING.has(this.phase)) this._pause();
    });
    const add = (id, spot, prompt, fn, radius = 1.0) => this.things.add({ id, position: { x: spot.x, z: spot.z }, radius, front: false, prompt, enabled: false, onInteract: fn });
    add('startDoor', { x: D.startDoor.x, z: WALL - 0.55 }, 'Open the door', () => this._openStartDoor(), 0.8);
    add('davit', A.davitStand, 'Climb the davit', () => this._armStart(), 1.1);
    add('door', A.doorStand, 'Shut the door', () => this._doorStart(), 1.2);
    this.things.enabled = false;
    game.setBloom({ strength: 0.55, radius: 0.6, threshold: 0.8 });
    // the set's own moving things tell the level when they strike
    this.set.funnel.onImpact = () => this._funnelDown();
    this.set.loose.onLand = () => this._looseLands();
    this.set.loose.onStop = () => {
      this.game.audio.play('impact', { intensity: 1, pitch: 0.7 });
      this.set.crash(this.set.loose.x + this.set.loose.halfLen, 0.4, this.set.loose.z, 0.6);
    };
  }

  start({ checkpoint = null, carry = false } = {}) {
    const { audio, ui } = this.game;
    this._carry = carry;
    audio.setAmbience('seaAfter', { fade: 1.5 });
    audio.playMusic('flood', { fade: 3 });
    audio.startLoop('panic', { volume: 0.35, fade: 2 });
    ui.setLetterbox(false, 0);
    const beat = checkpoint && BEATS7.includes(checkpoint) ? checkpoint : 'start';
    this._world(beat);
    if (checkpoint) this.health.restore(retryHealth());
    this._beginPlay();
    if (beat === 'start') this._startBeat();
    else if (beat === 'board') this._boardSequence();
  }

  /** A clip by name if this build of the figures has it, else the fallback. */
  _clip(figure, name, fallback) {
    return figure.clips.includes(name) ? name : fallback;
  }

  // ------------------------------------------------------------------------------------------- the world at a beat

  /** Put the world in the state it has at the start of a beat. */
  _world(beat) {
    const set = this.set;
    const i = at(beat);
    const p = this.player;
    const hero = this.hero;
    this.beat = beat;
    this.phase = 'roam';
    this.task = null;
    this._hand(false);
    this._boarding = false;
    this._heroIn = null;
    this._boardJump = null;
    this._boardSink = null;
    this._climbArm = null;
    this._lowerRate = null;
    this._lowerLin = null;
    this._boatCam = null;
    this._endShots(0);
    this._forget();
    this._hush();
    this._slow = this._slowTo = 1;
    this._unrigQuiet();
    this._arm = null;
    this._knock = null;
    this._hold = null;
    this._door = null;
    this._catch = null;
    this._end = null;
    this._knocked = 0;
    this._hitT = 0;
    this._holdSea = false;
    this.armTask.reset();
    this.knockTask.reset();
    // the ship
    const S = SHIP7[beat] || SHIP7.deck;
    this.wl = S.wl;
    this.trimDeg = S.trim;
    this._settleFloor = (SHIP7[BEATS7[i + 1]] || S).wl + 0.5;
    this._sink = beat === 'run' ? 0 : -1;
    this._lurch = this._lurchV = 0;
    this._lurchIn = ARM.lurch.first;
    // the boat: crooked until the arm; level and swinging for the boy; lowered for the door; on the sea after
    this._tilt = this._tiltTo = i >= at('tom') ? 0 : 1;
    this._lower = this._lowerTo = 0;
    this._swingA = this._swingAto = i >= at('tom') ? DROP.swing : 0.18;
    this._swing = 0;
    this._swingV = 0;
    this._jamK = i >= at('tom') ? 1 : 0;
    set.jam.set(this._jamK);
    set.boat.setTilt(this._tilt);
    set.boat.setLower(0);
    if (this._boatFree) this._reattachBoat();
    // the stair door
    this._doorOpen = this._doorOpenTo = 0;
    set.stairDoor.setOpen(0);
    set.stairDoor.leak(i >= at('run') ? 0.3 : 0);
    if (i >= at('run')) set.stairDoor.burst();
    this._startDoor = this._startDoorTo = beat === 'deck' ? 0 : 0.15;
    set.startDoor.setOpen(this._startDoor);
    this._knockSlide = null;
    set.lights.setPower(i >= at('run') ? 0.3 : 0.85);
    set.lights.setFlicker(i >= at('door') ? 0.55 : 0.3);
    // the chairs
    this._placeChairs(beat);
    // Tom
    this._climb = null;
    this._slide = null;
    this.tom.setHandTarget('L', null, { blend: 0 });
    this.tom.setHandTarget('R', null, { blend: 0 });
    this.tom.setFootTarget('L', null, { blend: 0 });
    this.tom.setFootTarget('R', null, { blend: 0 });
    hero.setArmPose?.(null);
    hero.setHandTarget('L', null, { blend: 0 });
    hero.setHandTarget('R', null, { blend: 0 });
    hero.setFootTarget('L', null, { blend: 0 });
    hero.setFootTarget('R', null, { blend: 0 });
    hero.setLookTarget(null);
    hero.setExpression?.(null);
    hero.setTalking?.(false);
    hero.setAct(0);
    hero.setAim(0, 0);
    if (i >= at('door')) this._seatTom();
    else {
      this._tomOn = 'stand';
      this.tom.group.removeFromParent();
      this.room.add(this.tom.group);
      this.tom.group.rotation.set(0, 0, 0);
    }
    // Pell, the officer, the seaman
    this._crew = i >= at('run') ? 'rail' : 'boat';
    this._pellMove = null;
    this._pellAt = i >= at('run') ? 'below' : i >= at('door') ? 'door' : 'fall';
    this._lanternAt = i >= at('run') ? 'afloat' : 'deck';
    set.lantern.setLit(1);
    set.lantern.object.position.set(D.stairDoor.x - 0.8, 0.37, WALL + 0.35);
    this._lantern.x = D.stairDoor.x + 0.4;
    this._lantern.z = WALL + 0.6;
    this._placeCrew();
    // the hero
    const where = {
      start: [D.startDoor.x, WALL - 0.62, 0], // inside the passage, facing the shut door
      board: [A.boatStand.x + 0.6, 1.6, AFT],
      deck: [A.start.x, A.start.z, AFT],
      pell: [A.meet.x, A.meet.z, AFT],
      davit: [A.meet.x + 0.6, A.meet.z + 0.4, BOWH - 0.6],
      tom: [A.boatStand.x + 0.6, 1.6, AFT],
      door: [A.boatStand.x + 0.8, 1.7, BOWH],
      run: [D.stairDoor.x - 1.4, -0.9, AFT],
      rail: [RUN.railAt + 2, 0.3, AFT],
    }[beat];
    p.clearAction({ fade: 0 });
    p.drag = 1;
    p.teleport(where[0], where[1], where[2]);
    // the boy: on the deck by the hero (from 'pell' on he stands by the boat, out of the way)
    const c = this.companion;
    if (this._tomOn === 'stand') {
      if (beat === 'start') {
        c.teleport(D.startDoor.x - 0.05, WALL - 1.3, 0);
        c.stay();
      } else if (beat === 'deck') {
        c.teleport(A.start.x + 0.6, A.start.z + 0.5, AFT);
        c.follow(p, { distance: 1.0 });
      } else {
        c.teleport(A.boatStand.x + 1.2, 0.9, BOWH);
        c.stay();
      }
    }
    // the start door: shut (and blocking) until the player opens it
    this._startDoor = this._startDoorTo = beat === 'start' ? 0 : 1;
    set.startDoor.setOpen(this._startDoor);
    for (const b of set.collision.getByTag('startDoor')) b.enabled = beat === 'start';
    this.things.setEnabled('startDoor', beat === 'start');
    this.things.setEnabled('davit', beat === 'davit');
    this.things.setEnabled('door', false);
    this._funnelGone = false;
    this._looseGone = false;
    this.cam.yaw = where[2];
    this.cam.snap();
    this._applyWorld(0);
    // from the run on she is on the sea, some way off, pulling away with the boy in her
    if (i >= at('run')) {
      this._lower = this._lowerTo = this._lowerMax();
      set.boat.setLower(this._lower);
      set.boat.setSwing(0);
      this._castOff();
      this._boatSea.t = beat === 'rail' ? 30 : 14;
      this._updateBoat(0);
    }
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

  /** The chairs as they stand at the start of a beat: those still to come standing where they will be sent from; those
   * that have come down already lying in a heap at the forward end. */
  _placeChairs(beat) {
    const ch = this.set.chairs;
    const i = at(beat);
    this._waves = [];
    const openIdx = [];
    const foldIdx = [];
    ch.items.forEach((it, k) => (it.kind === 'open' ? openIdx : foldIdx).push(k));
    let heap = 0;
    const toHeap = (k) => {
      const x = D.bowX - 0.9 - (heap % 3) * 0.95;
      const z = -1.6 + Math.floor(heap / 3) * 1.1 + (heap % 2) * 0.3;
      ch.place(k, x, z, 1.2 + heap * 0.7);
      const it = ch.items[k];
      it.state = 'rest';
      if (it.kind === 'open' && heap % 2) {
        it.rollTo = it.roll = 1.45;
        it.h = 0.55;
      }
      heap++;
    };
    const use = (w, beatOfWave) => {
      if (w.kind === 'stack') {
        this._waves.push({ ...w, done: false, k: -1 });
        return;
      }
      const list = w.kind === 'folded' ? foldIdx : openIdx;
      const k = list.find((n) => !ch.items[n]._used && ch.items[n].state !== 'stack');
      if (k === undefined) return;
      ch.items[k]._used = true;
      if (at(beat) > at(beatOfWave)) {
        toHeap(k);
        return;
      }
      const x = w.at - w.from;
      ch.place(k, x, w.z, Math.PI / 2 + (k % 3) * 0.5);
      const it = ch.items[k];
      if (w.kind === 'tip') {
        it.rollTo = it.roll = k % 2 ? 1.45 : -1.45;
        it.h = 0.55;
      }
      this._waves.push({ ...w, done: false, k });
    };
    for (const it of ch.items) it._used = false;
    for (const w of CHAIRS7.waves) use(w, 'deck');
    for (const w of RUN.waves) use(w, 'run');
    // the stack: lashed until the deck beat sends it; heaped forward after
    if (i > at('deck')) {
      for (const k of foldIdx) if (ch.items[k].state === 'stack') toHeap(k);
      this._waves = this._waves.filter((w) => w.kind !== 'stack');
    }
    // the waves of beats already past are done
    this._waves = this._waves.filter((w) => (RUN.waves.includes(w) ? i <= at('run') : i <= at('deck')) || true);
    for (const w of this._waves) {
      const ofRun = RUN.waves.some((r) => r.at === w.at && r.z === w.z && r.kind === w.kind);
      w.ofRun = ofRun;
      if ((!ofRun && i > at('deck')) || (ofRun && i > at('run'))) w.done = true;
    }
    // chairs not used by any wave are put away (out of the picture, under the forward heap)
    for (const it of ch.items) if (!it._used && it.state !== 'stack') it.state = 'gone';
  }

  _placeCrew() {
    const set = (h, x, z, ry, clip) => {
      if (h.group.parent !== this.room) {
        h.group.removeFromParent();
        this.room.add(h.group);
      }
      h.group.position.set(x, 0, z);
      h.group.rotation.set(0, ry, 0);
      h.setHandTarget('L', null, { blend: 0 });
      h.setHandTarget('R', null, { blend: 0 });
      h.setTalking?.(false);
      h.setExpression?.(null);
      h.play(clip, { fade: 0 });
      h.group.visible = true;
    };
    if (this._crew === 'rail') {
      set(this.officer, D.aftX + 0.7, 2.2, AFT, 'braceWave');
      set(this.seaman, D.aftX + 0.7, 0.9, AFT, 'braceWave');
    } else {
      set(this.officer, A.boatOfficer.x, A.boatOfficer.z, A.boatOfficer.ry, 'talk');
      set(this.seaman, A.handRope.x, A.handRope.z, A.handRope.ry, 'idle');
    }
    const pv = this._pellAt;
    if (pv === 'below') this.pell.group.visible = false;
    else if (pv === 'door') set(this.pell, A.boatOfficer.x + 1.2, 1.0, BOWH, 'idle');
    else set(this.pell, A.pellRope.x, A.pellRope.z, A.pellRope.ry, 'gripHandle');
  }

  // ------------------------------------------------------------------------------------------- frame

  update(dt) {
    // the slow motion of an action beat (everything of the level runs on the scaled dt)
    if (dt > 0 && !this.game.paused) this._slow = damp(this._slow, this._slowTo, 8, dt);
    dt *= this._slow;
    if (!this._beginFrame(dt)) return;
    this._applyWorld(dt);
    const ph = this.phase;
    if (ph === 'roam') this._updateRoam(dt);
    else if (ph === 'arm') this._updateArm(dt);
    else if (ph === 'hang') this._updateHang(dt);
    else if (ph === 'knock') this._updateKnock(dt);
    else if (ph === 'hold') this._updateHold(dt);
    else if (ph === 'door') this._updateDoor(dt);
    else if (ph === 'catch') this._updateCatch(dt);
    else if (ph === 'climbArm') this._updateClimbArm(dt);
    else if (ph === 'start') this._updateStart(dt);
    else if (ph === 'haulUp') this._updateHaulUp(dt);
    if (this._boardJump) this._updateBoardJump(dt);
    if (this._heroIn) this._placeHeroIn();
    if (this._freed) this._updateFreed(dt);
    if (this._drop) this._updateDrop(dt);
    if (this._end) this._updateEnd(dt);
    this._updateBoat(dt);
    this._updateHealth(dt);
    if (PLAYING.has(this.phase)) {
      const sea = this._sink >= 0 ? smoothstep(0.2, RUN.deep, this.player.waterDepth) * 0.9 : 0;
      const arm = this._arm && this.phase === 'arm' ? smoothstep(ARM.steady, ARM.slip, Math.abs(this._arm.b)) * 0.6 : 0;
      const door = this._door ? (1 - this._door.strength) * 0.8 : 0;
      this._danger(dt, Math.max(sea, arm, door, this.phase === 'hang' ? 0.5 : 0));
    }
    this._updateKeys();

    if (this._rig.on) this._placeRig();
    else {
      if (this._knocked > 0) this._knocked = Math.max(0, this._knocked - dt);
      this._updateKnockSlide(dt);
      this.player.update(dt, this.cam.getYaw());
    }
    // the start door, eased open and shut
    if (this._startDoor !== this._startDoorTo) {
      this._startDoor = Math.abs(this._startDoor - this._startDoorTo) < 0.004 ? this._startDoorTo : damp(this._startDoor, this._startDoorTo, 3.2, dt);
      this.set.startDoor.setOpen(this._startDoor);
    }
    this.hero.setGroundShadow(this._rig.on ? 0 : 1 - smoothstep(0.05, 0.25, this.player.waterDepth), this._rig.on ? 0 : this.player.position.y);
    this.hero.update(dt);
    this._updateTom(dt);
    this._updatePeople(dt);
    this.set.update(dt, this._clock);
    this._updateCrewRun(dt);
    this.glow.position.copy(this._rig.on ? _v.set(this._rig.x - 0.6, this._rig.y + 2.0, this._rig.z - 0.8) : _v.set(this.player.position.x + 1.4, 2.4, this.player.position.z + 1.3));
    if (this._boatCam) this._placeBoatCamera();
    else this._updateCamera(dt, this.room, this.cam);
    this.sea.update(dt, this.camera);
    if (this._handOn) this._updateCursor();
  }

  /** How she lies: the settle, the roll and its lurches, and from the run on the sea coming up the deck. */
  _applyWorld(dt) {
    const set = this.set;
    const p = this.player;
    const playing = PLAYING.has(this.phase) || ['scene', 'freed', 'drop', 'away', 'intro'].includes(this.phase);
    if (dt > 0) {
      this._rollT += dt;
      // a lurch: a shove of extra roll that dies away
      this._lurchV += (-9 * this._lurch - 3.2 * this._lurchV) * dt;
      this._lurch += this._lurchV * dt;
    }
    const R = SHIP7.roll;
    this.rollDeg = R.deg * Math.sin((2 * Math.PI * this._rollT) / R.period) + this._lurch;
    if (this._end) {
      // (the end sets wl and trim itself)
    } else if (this._boardSink) {
      // seen from the boat pulling away: she goes down by the head, faster and faster
      const B = this._boardSink;
      if (dt > 0) B.t += dt;
      this.wl = B.wl0 - 1.1 * B.t - 0.18 * B.t * B.t;
      this.trimDeg = B.trim0 + 0.9 * B.t + 0.05 * B.t * B.t;
    } else if (this._sink < 0) {
      if (playing && dt > 0 && !this._holdSea) this.wl = Math.max(this._settleFloor, this.wl - SHIP7.settle * dt);
    } else {
      if (dt > 0 && !this._holdSea && (PLAYING.has(this.phase) || this.phase === 'away')) this._sink += dt;
      const t = this._sink;
      this.wl = Math.max(D.aftX + 2.5, RUN.from - RUN.speed * t - RUN.accel * t * t);
      const k = smoothstep(RUN.from, RUN.steepAt, this.wl);
      this.trimDeg = lerp(RUN.trim, RUN.trimEnd, k) + (this.phase === 'catch' ? 3 * smoothstep(0, 0.6, this._catch ? this._catch.t : 0) : 0);
    }
    const trim = this.trimDeg * DEG;
    this.height = this.wl * Math.sin(trim);
    this.room.position.y = this.height;
    // (at the end she rolls over on to her port side as she stands up: Part 8's list)
    const listDeg = this._end ? lerp(SHIP7.listDeg + this.rollDeg, END7.listDeg, this._end.k || 0) : SHIP7.listDeg + this.rollDeg;
    applyAttitude(this.room, listDeg * DEG, trim);
    set.wash.setLine(this.wl);
    // how deep the hero stands in it
    const sin = Math.sin(trim);
    p.waterDepth = Math.max(0, (p.position.x - this.wl) * sin);
    this.companion.waterDepth = 0;
    if (PLAYING.has(this.phase) && this._sink >= 0 && p.waterDepth > RUN.deep && !this._rig.on) {
      this._lost = 'sea';
      this.game.audio.play('bubbles', { intensity: 1 });
      this._die();
    }
    // the slope's pull on loose things, and on the hero's pace
    set.setSlope(G * Math.sin(trim), G * Math.sin((SHIP7.listDeg + this.rollDeg) * DEG) * 0.5);
    const vx = p.velocity ? p.velocity.x : 0;
    p.drag = vx < -0.05 ? SLOPE.uphill(this.trimDeg) : vx > 0.05 ? Math.min(1, SLOPE.downhill(this.trimDeg)) : SLOPE.uphill(this.trimDeg);
    // the last metres up to the stern rail are too steep to run: bent double, a hand to the planks
    p.crouch = this.phase === 'roam' && this._sink >= 0 && p.position.x < RUN.railAt + 4.5;
    // standing still on a steep deck the hero slides back down it
    if (dt > 0 && this.phase === 'roam' && this.trimDeg > 17 && !p.isMoving && !p.isAirborne) p.position.x += 0.05 * (this.trimDeg - 17) * dt;
    this.game.audio.setMusicIntensity(MUSIC[this.beat] ?? 0.5);
  }

  /** The ship lurches: a shove of roll, a groan; loose things go. */
  _lurchNow(strength = 1) {
    const { audio } = this.game;
    this._lurchV += SHIP7.roll.lurch * 3.2 * strength;
    audio.play('groan', { intensity: 0.9 * strength });
    audio.play('creak', { intensity: 0.7 * strength });
  }

  _setBeat(beat) {
    if (this.beat === beat) return;
    this.beat = beat;
    this._refreshObjectives();
  }

  _refreshObjectives() {
    const i = at(this.beat);
    const ph = this.phase;
    const davitText = this._knock ? OBJECTIVES7.jam : OBJECTIVES7.arm;
    const davitHint = ph === 'hang' ? HINTS7.hang : ph === 'knock' ? HINTS7.jam : ph === 'arm' ? HINTS7.arm : HINTS7.davit;
    this.game.ui.setObjectives(
      [
        { id: 'start', text: fill(OBJECTIVES7.start), done: i > at('start'), active: i === at('start'), hint: i === at('start') ? HINTS7.start : undefined },
        { id: 'boat', text: fill(OBJECTIVES7.boat), done: i > at('deck'), active: i === at('deck'), hint: i === at('deck') ? HINTS7.deck : undefined },
        { id: 'davit', text: fill(davitText), done: i > at('davit'), active: i === at('davit'), hint: i === at('davit') ? davitHint : undefined },
        { id: 'tom', text: fill(OBJECTIVES7.tom), done: i > at('tom'), active: i === at('tom'), hint: i === at('tom') ? HINTS7.tom : undefined },
        {
          id: 'door',
          text: fill(this._door ? OBJECTIVES7.hold : OBJECTIVES7.door),
          done: i > at('door'),
          active: i === at('door'),
          hint: ph === 'door' ? HINTS7.door : undefined,
        },
        { id: 'aft', text: fill(i >= at('rail') ? OBJECTIVES7.rail : OBJECTIVES7.run), done: ph === 'end' || ph === 'complete', active: i >= at('run'), hint: i >= at('run') ? (ph === 'catch' ? HINTS7.rail : HINTS7.run) : undefined },
      ].filter((o) => o.done || o.active),
      { title: PART.title },
    );
  }

  // ------------------------------------------------------------------------------------------- shared moves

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

  _release() {
    const p = this.player;
    this.phase = 'roam';
    p.clearAction({ fade: 0.25 });
    p.inputEnabled = true;
    p.jumpEnabled = true;
    this.things.enabled = true;
    this._refreshObjectives();
  }

  /** A composed scene: the bars come in and the HUD goes, so nothing lies over the picture. */
  _cinema(on) {
    const { ui } = this.game;
    ui.setLetterbox(on, 0.6);
    ui.showHUD(!on);
    ui.showControls(!on);
    if (!on) ui.setHealth(this.health.fraction);
  }

  /** A line of dialogue, the speaker's mouth working while it is up (subtitles only). */
  _line(text, seconds, who, figure, face = null, amount = 0.6) {
    this._say(text, seconds, true, who);
    if (figure) {
      figure.setTalking?.(true);
      if (face !== undefined) figure.setExpression?.(face, amount);
      const tag = (figure._talkTag = (figure._talkTag || 0) + 1);
      this._after(seconds, () => {
        if (figure._talkTag === tag) figure.setTalking?.(false);
      });
    }
  }

  /** Lines one after another; resolves false if the scene was left meanwhile. */
  async _dialogue(list, phase) {
    for (const [text, seconds, who, figure, face, shotName] of list) {
      if (shotName) this._setShots(SHOTS[shotName]);
      this._line(text, seconds, who, figure, face);
      await this._wait(seconds + 0.3);
      if (!this._still(phase)) return false;
    }
    return true;
  }

  /** The hero is placed by the level (on the davit's arm, hanging, at the rail), not walked by the controller. */
  _rigTo(x, y, z, heading) {
    const r = this._rig;
    r.on = true;
    r.x = x;
    r.y = y;
    r.z = z;
    r.heading = heading;
    r.roll = 0;
    r.pitch = 0;
    this.player.inputEnabled = false;
    this.player.jumpEnabled = false;
    this.hero.group.rotation.order = 'YXZ';
  }

  _placeRig() {
    const r = this._rig;
    const g = this.hero.group;
    g.position.set(r.x, r.y, r.z);
    g.rotation.set(r.pitch, r.heading, r.roll, 'YXZ');
    g.updateMatrixWorld(true);
    this.player.position.set(r.x, 0, r.z);
  }

  /** Hand the hero back to the PlayerController, standing at x, z. */
  _unrig(x, z, heading) {
    const hero = this.hero;
    this._unrigQuiet();
    hero.setHandTarget('L', null, { blend: 0.2 });
    hero.setHandTarget('R', null, { blend: 0.2 });
    hero.setFootTarget('L', null, { blend: 0.2 });
    hero.setFootTarget('R', null, { blend: 0.2 });
    this.player.teleport(x, z, heading);
    this.player.clearAction({ fade: 0.2 });
  }

  _unrigQuiet() {
    const g = this.hero.group;
    this._rig.on = false;
    g.rotation.order = 'XYZ';
    g.rotation.x = 0;
    g.rotation.z = 0;
  }

  /** A deck-local point as a world point (the hand and foot targets are world points). */
  _world3(x, y, z, out) {
    return this.room.localToWorld(out.set(x, y, z));
  }

  // ------------------------------------------------------------------------------------------- beat 1: the door

  /** Inside, in the passage from the wireless room, at the shut door. The player opens it (F). */
  _startBeat() {
    const { ui } = this.game;
    this.phase = 'start';
    this._setBeat('start');
    this.player.inputEnabled = false; // (he is at the door: a hand to it is all there is to do)
    this.things.enabled = true;
    this.cam.yaw = 0;
    this.cam.snap();
    this._setShots(SHOTS.passage);
    if (!this._carry) ui.showCard({ kicker: CH.kicker, title: CH.title, duration: 4.4, position: 'lower' });
    this.tom.setExpression?.('fear', 0.5);
    this._after(1.2, () => this.beat === 'start' && this._line(LINES7.wind, 2.6, null, this.hero, 'strain', 0.4));
    this._refreshObjectives();
    ui.toast(fill(HINTS7.start), { duration: 4 });
  }

  _updateStart() {
    const { ui, input } = this.game;
    this.things.update(this.player, input, ui);
  }

  /**
   * The door opened by the player: the right hand on the handle, a turn, then the shoulder to it, pushing it out
   * against the slope and the wind (it opens outward and the deck falls away under it); the sea's roar comes in. Then
   * the deck is the player's to walk out on to, the boy after.
   */
  async _openStartDoor() {
    const { audio } = this.game;
    const p = this.player;
    const hero = this.hero;
    this.phase = 'opening';
    this.things.setEnabled('startDoor', false);
    this.game.ui.showPrompt(null);
    const S = D.startDoor;
    this._world3(S.x + S.width / 2 - 0.1, 1.0, WALL - 0.05, this._handR);
    p.playAction('tryDoor', { fade: 0.15 });
    hero.setHandTarget('R', this._handR, { blend: 0.25, grip: 1 });
    hero.setExpression?.('effort', 0.6);
    await this._wait(0.7);
    if (!this._still('opening')) return;
    audio.play('creak', { intensity: 0.6, pitch: 0.8 });
    // the shoulder to it: it gives a hand's width, the wind holds it, then it goes
    p.playAction('ramDoor', { fade: 0.08, then: 'brace' });
    this._startDoorTo = 0.18;
    await this._wait(0.6);
    if (!this._still('opening')) return;
    p.playAction('ramDoor', { fade: 0.05, then: 'brace' });
    audio.play('wardrobeOpen', { intensity: 0.8 });
    this._startDoorTo = 1;
    hero.setHandTarget('R', null, { blend: 0.3 });
    await this._wait(0.7);
    if (!this._still('opening')) return;
    for (const b of this.set.collision.getByTag('startDoor')) b.enabled = false;
    this._setBeat('deck');
    this.companion.follow(p, { distance: 1.0 });
    hero.setExpression?.(null);
    this.cam.yaw = 0;
    this._endShots(1.0);
    this._release();
    this.game.ui.toast(fill(HINTS7.deck), { duration: 5.5 });
  }

  async _introSequence() {
    const { ui, audio } = this.game;
    const p = this.player;
    const c = this.companion;
    const set = this.set;
    this.phase = 'intro';
    p.inputEnabled = false;
    this.things.enabled = false;
    ui.setLetterbox(true, 0);
    ui.showHUD(false);
    ui.showControls(false);
    this._setShots(SHOTS.intro);
    if (!this._carry) ui.showCard({ kicker: CH.kicker, title: CH.title, duration: 4.4, position: 'lower' });
    // they are still inside: the door opens, they come out on to the slope
    p.teleport(A.start.x + 0.1, WALL - 0.5, 0);
    c.teleport(A.start.x - 0.1, WALL - 1.2, 0);
    this.hero.group.visible = true;
    await this._wait(1.2);
    if (!this._still('intro')) return;
    this._startDoorTo = 1;
    audio.play('wardrobeOpen', { intensity: 0.6 });
    await this._wait(0.7);
    if (!this._still('intro')) return;
    p.walkTo(A.start.x, A.start.z, { speed: 1.2, heading: AFT });
    await this._wait(0.6);
    if (!this._still('intro')) return;
    c.walkTo(A.start.x + 0.25, A.start.z + 0.8, { speed: 1.2, heading: AFT });
    // a chair comes skittering down the deck past them and bangs into the forward rail
    const w = this._waves.find((x) => !x.done && x.kind === 'open');
    if (w) {
      w.done = true;
      this.set.chairs.launch(w.k, 3.2, 0.5);
      this._lurchNow(0.6);
    }
    await this._wait(1.8);
    if (!this._still('intro')) return;
    this._line(LINES7.tipping, 1.8, TOM, this.tom, 'fear', 0.8);
    this.tom.setLookTarget?.(null);
    await this._wait(2.0);
    if (!this._still('intro')) return;
    this._setShots(SHOTS.climb);
    this._line(LINES7.back, 2.0, null, this.hero, 'strain', 0.35);
    await this._wait(0.6);
    if (!this._still('intro')) return;
    // Ward crouches; the boy springs up on to his back, arms round the neck, legs round the waist
    await c.walkTo(A.start.x + 0.55, A.start.z, { speed: 1.0, heading: AFT });
    if (!this._still('intro')) return;
    p.playAction(this._clip(this.hero, 'crouch', 'idle'), { loop: true, fade: 0.3 });
    await this._wait(0.45);
    if (!this._still('intro')) return;
    this._climbStart();
    await this._wait(1.6);
    if (!this._still('intro')) return;
    p.clearAction({ fade: 0.4 });
    await this._wait(0.5);
    if (!this._still('intro')) return;
    this._startDoorTo = 0.15;
    this._cinema(false);
    this._endShots(1.0);
    this.cam.yaw = AFT;
    this.phase = 'roam';
    p.inputEnabled = true;
    p.jumpEnabled = true;
    this.things.enabled = true;
    this._refreshObjectives();
    ui.toast(fill(HINTS7.deck), { duration: 5.5 });
  }

  /** The boy springs up on to the crouching hero's back (climbOnBack, then piggyback): his group from his feet to mount('back'). */
  _climbStart() {
    const tom = this.tom;
    const c = this.companion;
    tom.group.updateMatrixWorld(true);
    tom.getBonePosition('footL', _a);
    tom.getBonePosition('footR', _b);
    _a.add(_b).multiplyScalar(0.5);
    c.hold(null);
    tom.setAct?.(1);
    tom.playOnce(this._clip(tom, 'climbOnBack', 'idle'), { fade: 0 });
    tom.update(0);
    tom.group.updateMatrixWorld(true);
    tom.getBonePosition('footL', _b);
    tom.getBonePosition('footR', _v);
    _b.add(_v).multiplyScalar(0.5);
    this.room.worldToLocal(_a);
    this.room.worldToLocal(_b);
    c.position.add(_a.sub(_b));
    this._climb = { t: 0, from: c.position.clone(), fromQ: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.heading), to: new THREE.Vector3(), q: new THREE.Quaternion() };
    this._tomOn = 'climbing';
  }

  _climbStep(dt) {
    const k = this._climb;
    const c = this.companion;
    k.t += dt;
    const m = this.hero.mount('back');
    m.updateWorldMatrix(true, false);
    m.getWorldPosition(k.to);
    this.room.worldToLocal(k.to);
    m.getWorldQuaternion(k.q);
    this.room.getWorldQuaternion(_q).invert();
    k.q.premultiply(_q);
    const w = smoothstep(0.5, 1.32, k.t);
    c.position.lerpVectors(k.from, k.to, w);
    c.position.y += 0.18 * Math.sin(Math.PI * w);
    k.q.slerp(k.fromQ, 1 - w);
    this.tom.group.quaternion.copy(k.q);
    if (k.t >= 1.5) {
      this._climb = null;
      this._mountBack();
    }
  }

  _mountBack() {
    const hero = this.hero;
    const tom = this.tom;
    const c = this.companion;
    tom.group.removeFromParent();
    hero.mount('back').add(tom.group);
    tom.group.quaternion.identity();
    c.hold(this._clip(tom, 'piggyback', 'idle'));
    c.position.set(0, 0, 0);
    c.heading = 0;
    hero.setArmPose?.('piggyback');
    tom.setAct?.(0.3);
    this._tomOn = 'back';
  }

  // ------------------------------------------------------------------------------------------- beat 1: up the deck

  _updateRoam(dt) {
    const { ui, input } = this.game;
    const p = this.player;
    const x = p.position.x;
    const item = this.things.update(p, input, ui);
    if (this.phase !== 'roam') return; // F started something
    this._hitT = Math.max(0, this._hitT - dt);
    // the waves of chairs, set off by how far up the deck the hero has come
    if (this.beat === 'deck' || this.beat === 'run') {
      for (const w of this._waves) {
        if (w.done || (this.beat === 'run') !== !!w.ofRun) continue;
        if (x > w.at) continue;
        w.done = true;
        if (w.kind === 'stack') {
          this.set.chairs.releaseStack(0.32);
          this.game.audio.play('scrape', { intensity: 0.8, pitch: 0.8 });
          this.game.audio.play('hammer', { intensity: 0.4, pitch: 1.4 });
        } else {
          this.set.chairs.launch(w.k, w.push, (w.z > 0 ? 0.25 : 0.4) * (0.6 + 0.4 * Math.random()));
          if (this._once(`wave${Math.round(w.at)}`) && Math.random() < 0.5) this.game.audio.play('scrape', { intensity: 0.5 });
        }
        this._lurchNow(0.35);
      }
      this._chairHits();
      this._tomDucks();
    }
    // beat 1: the last rocket goes up as they come up the deck; at the boat, the scene
    if (this.beat === 'deck') {
      if (x < 9.5 && this._once('rocket')) this._rocket();
      if (x < 4.5 && this._once('there')) this._line(LINES7.there, 2.2, TOM, this.tom, 'fear', 0.4);
      if (x < CHAIRS7.meet) {
        this._pellSequence();
        return;
      }
    }
    // beat 6: the funnel, the collapsible, the rail
    if (this.beat === 'run' || this.beat === 'rail') {
      if (x < RUN.funnelAt && !this._funnelGone) this._funnelGoes();
      if (x < RUN.looseAt && !this._looseGone) this._looseGoes();
      this._looseHits();
      this._stayHits();
      if (x < RUN.railAt) {
        this._catchStart();
        return;
      }
    }
    // the boy must not be left on the deck: nobody goes far from the boat until he is in it
    if ((this.beat === 'davit' || this.beat === 'tom') && this._tomOn === 'stand') p.position.x = clamp(p.position.x, -11.5, 4);
    if (this.beat === 'door') p.position.x = clamp(p.position.x, -11.5, 6);

    if (item) ui.setMarker(null);
    else if (this.beat === 'deck') this._mark(A.meet.x, 1.4, A.meet.z + 1.2, 'The last boat');
    else if (this.beat === 'davit') this._mark(FX, DAVIT.rootY + 0.3, DAVIT.rootZ, 'The davit');
    else if (this.beat === 'door' && this._pellAt === 'below') this._mark(D.stairDoor.x, 1.2, WALL + 0.1, 'The stair door');
    else if (this._sink >= 0) this._mark(D.aftX + 0.3, 1.2, 0, 'The stern rail');
    else ui.setMarker(null);
  }

  _rocket() {
    const { audio } = this.game;
    this.officer.playOnce('point', { fade: 0.2 });
    audio.play('rocket', { intensity: 0.9 });
    const burst = this.set.rocket.fire();
    this._after(Math.max(0.5, burst || 2), () => {
      audio.play('rocketBurst', { intensity: 1 });
      this._line(LINES7.rocket, 2.6, OFFICER, this.officer, null);
      this.officer.play('talk', { fade: 0.5 });
    });
  }

  /** A chair that catches the hero knocks him down the deck (unless it is low and he is over it). */
  _chairHits() {
    const { audio, ui } = this.game;
    const p = this.player;
    const ch = this.set.chairs;
    if (this._hitT > 0) return;
    for (let k = 0; k < ch.items.length; k++) {
      const it = ch.items[k];
      if (it.state !== 'slide') continue;
      const sp = Math.hypot(it.vx, it.vz);
      if (sp < 0.7) continue;
      const d = Math.hypot(it.x - p.position.x, it.z - p.position.z);
      if (d > it.r * 0.8 + 0.3) continue;
      const feet = p.position.y + (p.isAirborne ? 0.2 : 0);
      if (feet > it.h - 0.06) continue; // jumped clear
      // caught: knocked off his feet and down the deck; the chair glances off
      this._hitT = 1.6;
      this._slips++;
      this._hurt(this._sink >= 0 ? RUN.hurt : CHAIRS7.hurt, 'chair');
      ch.bump(k, -0.6 * it.vx, (it.z > p.position.z ? 1 : -1) * 0.8);
      audio.play('impact', { intensity: 0.6, pitch: 1.2 });
      audio.play('gasp');
      this.hero.setExpression?.('pain', 0.8);
      this._after(1.2, () => this.hero.setExpression?.(null));
      if (this._tomOn === 'back') this._line(LINES7.ow, 0.9, TOM, this.tom, 'pain', 0.7);
      this._knockDown(CHAIRS7.slide);
      if (this._once('chairTip')) ui.toast(fill('A / D to get out of its way. SPACE to jump the low ones.'), { duration: 3.4, tone: 'warn' });
      return;
    }
  }

  /** The boy walking beside: a chair that comes at him is ducked and shoved off (he flinches; it glances away). */
  _tomDucks() {
    const c = this.companion;
    const ch = this.set.chairs;
    if (this._tomOn !== 'stand' || (this._tomDuckT || 0) > this._clock) return;
    for (let k = 0; k < ch.items.length; k++) {
      const it = ch.items[k];
      if (it.state !== 'slide' || Math.hypot(it.vx, it.vz) < 0.6) continue;
      if (Math.hypot(it.x - c.position.x, it.z - c.position.z) > it.r * 0.8 + 0.25) continue;
      this._tomDuckT = this._clock + 1.4;
      ch.bump(k, -0.5 * it.vx, (it.z > c.position.z ? 1 : -1) * 0.9);
      // he stops, flinches and sidesteps out of its way (the level holds him for it), then follows on
      const away = it.z > c.position.z ? -1 : 1;
      c.hold(null);
      this.tom.playOnce?.('flinch', { fade: 0.08, hold: false });
      this.tom.setExpression?.('fear', 0.9);
      this._tomStep = { t: 0, z0: c.position.z, z1: clamp(c.position.z + away * 0.45, -HZ + 0.3, HZ - 0.3) };
      this._after(0.9, () => {
        this._tomStep = null;
        if (!this._disposed && this._tomOn === 'stand' && this.beat === 'deck') this.companion.follow(this.player, { distance: 1.0 });
        this.tom.setExpression?.('fear', 0.4);
      });
      this.game.audio.play('impact', { intensity: 0.3, pitch: 1.5 });
      return;
    }
  }

  /** Off his feet: a stumble, and carried a little way down the deck (the slide is run frame by frame in update). */
  _knockDown(metres) {
    const p = this.player;
    this._knocked = 1.4;
    p.playAction('stumble', { fade: 0.08 });
    this._knockSlide = { t: 0, x0: p.position.x, x1: p.position.x + metres };
  }

  _updateKnockSlide(dt) {
    const s = this._knockSlide;
    if (!s || this._rig.on) return;
    s.t += dt;
    const k = smoothstep(0, 0.5, s.t);
    this.player.position.x = lerp(s.x0, s.x1, k);
    if (s.t >= 0.5) this._knockSlide = null;
  }

  // ------------------------------------------------------------------------------------------- beat 2: Pell

  async _pellSequence() {
    const p = this.player;
    const c = this.companion;
    const pell = this.pell;
    this._take('scene');
    this._setBeat('pell');
    this._cinema(true);
    this._setShots(SHOTS.meet);
    this._chairsSettle();
    // the boy comes up beside him (he has walked every step of it)
    c.walkTo(A.meet.x - 0.15, A.meet.z + 0.62, { speed: 1.2, heading: AFT }).then(() => !this._disposed && this._tomOn === 'stand' && c.stay());
    await p.walkTo(A.meet.x, A.meet.z, { heading: AFT, speed: 1.3 });
    if (!this._still('scene')) return;
    // Pell lets go of the fall and turns, and comes to them
    this._pellAt = 'meet';
    pell.setHandTarget('L', null, { blend: 0.25 });
    pell.setHandTarget('R', null, { blend: 0.25 });
    pell.play('walk', { fade: 0.25 });
    await this._pellWalk(A.meet.x - 1.2, A.meet.z + 0.15, 1.1);
    if (!this._still('scene')) return;
    pell.play('idle', { fade: 0.3 });
    pell.group.rotation.y = BOWH;
    p.clearAction({ fade: 0.4 });
    await this._wait(0.6);
    if (!this._still('scene')) return;
    this.hero.setLookTarget(pell.getBonePosition('head', _v).clone());
    pell.setLookTarget(this.hero.getBonePosition('head', _w).clone());
    // the chalk: Ward sees his hands
    this._setShots(SHOTS.hands);
    this._pellHands(true);
    await this._wait(1.6);
    if (!this._still('scene')) return;
    this._pellHands(false);
    const ok = await this._dialogue(
      [
        [LINES7.chalk, 3.0, null, this.hero, 'strain', 'onWard'],
        [LINES7.knocked, 4.2, PELL, pell, 'pain', 'onPell'],
        [LINES7.asleep, 2.0, null, this.hero, 'fear', 'onWard'],
        [LINES7.minute, 5.6, PELL, pell, 'strain', 'onPell'],
        [LINES7.thought, 2.6, null, this.hero, 'pain', 'onWard'],
        [LINES7.soDidI, 3.2, PELL, pell, 'relief', 'two'],
      ],
      'scene',
    );
    if (!ok) return;
    this._pellHands(true);
    this._after(1.2, () => this._pellHands(false));
    // the officer: the forward fall is jammed at the davit's head
    this.officer.playOnce('point', { fade: 0.2 });
    this._setShots(SHOTS.davitUp);
    this._line(LINES7.jammed, 3.4, OFFICER, this.officer, 'strain');
    await this._wait(3.6);
    if (!this._still('scene')) return;
    this._setShots(SHOTS.two);
    this._line(LINES7.goOut, 1.8, null, this.hero, 'strain', 0.4);
    await this._wait(2.0);
    if (!this._still('scene')) return;
    this._line(LINES7.onThat, 2.2, PELL, pell, 'fear', 0.5);
    await this._wait(2.4);
    if (!this._still('scene')) return;
    // Pell back to the after fall; the boy waits by the boat
    this.hero.setLookTarget(null);
    pell.setLookTarget(null);
    this.hero.setExpression?.(null);
    pell.setExpression?.(null);
    pell.play('walk', { fade: 0.25 });
    this._pellWalk(A.pellRope.x, A.pellRope.z, 1.2).then(() => {
      if (this._disposed || this._pellAt !== 'walk') return;
      pell.group.rotation.y = A.pellRope.ry;
      pell.play('gripHandle', { fade: 0.3 });
      this._pellAt = 'fall';
    });
    this._pellAt = 'walk';
    this._cinema(false);
    this._endShots(0.9);
    this._setBeat('davit');
    saveCheckpoint('davit', this.health.value);
    this.things.setEnabled('davit', true);
    this.cam.yaw = BOWH - 0.6;
    this._release();
    this.game.ui.toast(fill(HINTS7.davit), { duration: 4 });
  }

  /** The chairs stop where they are (the beat is over: none comes on through a scene). */
  _chairsSettle() {
    for (const it of this.set.chairs.items) {
      if (it.state === 'slide') {
        it.vx *= 0.3;
        it.vz *= 0.3;
      }
    }
  }

  /** Pell holds up his hands, palms out: the chalk, the split knuckles. */
  _pellHands(up) {
    const pell = this.pell;
    if (!up) {
      pell.setHandTarget('L', null, { blend: 0.35 });
      pell.setHandTarget('R', null, { blend: 0.35 });
      return;
    }
    const g = pell.group;
    g.updateMatrixWorld(true);
    g.localToWorld(this._handL.set(0.16, 1.28, 0.32));
    g.localToWorld(this._handR.set(-0.16, 1.3, 0.32));
    const fwd = _w.set(0, 0, 1).transformDirection(g.matrixWorld);
    pell.setHandTarget('L', this._handL, { blend: 0.35, palm: fwd.clone(), grip: 0.1 });
    pell.setHandTarget('R', this._handR, { blend: 0.35, palm: fwd.clone(), grip: 0.1 });
  }

  /** Walk Pell in a straight line to (x, z) at `speed`. */
  _pellWalk(x, z, speed) {
    const g = this.pell.group;
    const dx = x - g.position.x;
    const dz = z - g.position.z;
    const d = Math.hypot(dx, dz);
    g.rotation.y = Math.atan2(dx, dz);
    this._pellMove = { x0: g.position.x, z0: g.position.z, x, z, t: 0, d: Math.max(0.2, d / speed) };
    this.pell.setSpeed(Math.min(1.4, speed / 1.1));
    return this._wait(this._pellMove.d);
  }

  /** The boy slides down off Ward's back on to his feet at x, z (clingBack, then slideOff). */
  _slideStart(x, z) {
    const tom = this.tom;
    const c = this.companion;
    const hero = this.hero;
    if (this._tomOn !== 'back') return;
    // his arms round the neck now, Ward's hands off his legs
    tom.play(this._clip(tom, 'clingBack', 'piggyback'), { fade: 0.25 });
    hero.setArmPose?.(null, { blend: 0.3 });
    this._after(0.3, () => {
      if (this._tomOn !== 'back' || this._disposed) return;
      // into the room's frame, where he is now
      tom.group.updateMatrixWorld(true);
      tom.group.getWorldPosition(_a);
      tom.group.getWorldQuaternion(_q);
      this.room.worldToLocal(_a);
      tom.group.removeFromParent();
      this.room.add(tom.group);
      const local = new THREE.Quaternion().copy(this.room.getWorldQuaternion(new THREE.Quaternion()).invert()).multiply(_q);
      tom.group.quaternion.copy(local);
      c.hold(null);
      c.position.copy(_a);
      const e = new THREE.Euler().setFromQuaternion(local, 'YXZ');
      c.heading = e.y;
      this._slide = { t: 0, x0: _a.x, z0: _a.z, y0: _a.y, x1: x, z1: z, yaw0: e.y, pitch0: e.x, roll0: e.z, vy: 0 };
      tom.setAct?.(0);
      tom.playOnce(this._clip(tom, 'slideOff', 'idle'), { fade: 0, hold: true });
      this._tomOn = 'sliding';
    });
  }

  _slideStep(dt) {
    const s = this._slide;
    const c = this.companion;
    const tom = this.tom;
    s.t += dt;
    const k = smoothstep(0, 0.75, s.t);
    c.position.x = lerp(s.x0, s.x1, k);
    c.position.z = lerp(s.z0, s.z1, k);
    s.vy -= 9.81 * dt;
    c.position.y = Math.max(0, c.position.y + s.vy * dt);
    const u = smoothstep(0, 0.6, s.t);
    const yaw1 = AFT;
    c.heading = s.yaw0 + Math.atan2(Math.sin(yaw1 - s.yaw0), Math.cos(yaw1 - s.yaw0)) * u;
    tom.group.rotation.set(s.pitch0 * (1 - u), c.heading, s.roll0 * (1 - u), 'YXZ');
    // his feet never under the deck
    tom.group.position.copy(c.position);
    tom.group.updateMatrixWorld(true);
    tom.getBonePosition('footL', _a);
    tom.getBonePosition('footR', _b);
    this.room.worldToLocal(_a);
    this.room.worldToLocal(_b);
    const ank = (0.075 * tom.height) / 1.74;
    const under = Math.max(ank - _a.y, ank - _b.y);
    if (under > 0) {
      c.position.y += under;
      s.vy = Math.max(0, s.vy);
    }
    if (s.t >= 1.5) {
      _a.add(_b).multiplyScalar(0.5);
      this._slide = null;
      tom.group.rotation.set(0, AFT, 0);
      tom.play('idle', { fade: 0 });
      c.teleport(_a.x, _a.z, AFT);
      c.stay();
      this._tomOn = 'stand';
    }
  }

  // ------------------------------------------------------------------------------------------- beat 3: the arm

  /** Up on to the forward davit's arm: hands on its root, and (a cut) standing on it. */
  async _armStart() {
    const { ui } = this.game;
    const p = this.player;
    const hero = this.hero;
    this._take('scene');
    this.things.setEnabled('davit', false);
    this._cinema(true);
    this._setShots(SHOTS.davitUp);
    await p.walkTo(A.davitStand.x + 0.05, A.davitStand.z - 0.25, { heading: 0, speed: 1.3 });
    if (!this._still('scene')) return;
    // reaching up: both hands on the arm's root
    p.playAction(this._clip(hero, 'wireReach', 'idle'), { loop: true, fade: 0.25 });
    hero.setAct(0.7);
    this._world3(FX + 0.09, DAVIT.rootY + DAVIT.arm + 0.02, DAVIT.rootZ - 0.08, this._handL);
    this._world3(FX - 0.09, DAVIT.rootY + DAVIT.arm + 0.02, DAVIT.rootZ - 0.08, this._handR);
    hero.setHandTarget('L', this._handL, { blend: 0.35, grip: 1 });
    hero.setHandTarget('R', this._handR, { blend: 0.35, grip: 1 });
    hero.setExpression?.('effort', 0.7);
    this._line(LINES7.dontLook, 2.2, null, hero, 'fear', 0.5);
    await this._wait(1.0);
    if (!this._still('scene')) return;
    // the climb (one movement, no cut): the hands stay on the arm's root; a foot up on to the post's foot casting, the
    // body heaved up and in over the rail, the other foot on to the arm, and up to stand on it
    p.clearAction({ fade: 0 });
    hero.play(this._clip(hero, 'ladder', 'idle'), { fade: 0.25 });
    hero.setAct(0.6);
    const g = hero.group;
    this._rigTo(g.position.x, 0, g.position.z, 0);
    this._climbArm = { t: 0, x0: g.position.x, z0: g.position.z };
    this.phase = 'climbArm';
  }

  /** Each frame of the climb up on to the arm's root (see _armStart). */
  _updateClimbArm(dt) {
    const C = this._climbArm;
    const hero = this.hero;
    const r = this._rig;
    if (!C) return;
    C.t += dt;
    const T = 1.6;
    const k = Math.min(1, C.t / T);
    const top = armTop(0.02);
    // the body: up and forward along a heave (slow off the deck, quicker over the top, easing to stand)
    const up = smoothstep(0.15, 0.85, k);
    r.x = lerp(C.x0, FX, smoothstep(0, 0.6, k));
    r.y = top.y * up;
    r.z = lerp(C.z0, top.z, smoothstep(0.1, 0.95, k));
    // the feet: the left up on to the foot casting at the post, then both on the arm's flange
    const ank = 0.08;
    const lStep = k < 0.25 ? 0 : k < 0.55 ? 1 : 2;
    if (lStep === 0) this._world3(r.x + 0.1, ank, r.z - 0.05, this._footL);
    else if (lStep === 1) this._world3(FX + 0.09, 0.42 + ank, DAVIT.z - 0.12, this._footL);
    else this._world3(FX + 0.045, top.y + ank, top.z + 0.06, this._footL);
    if (k < 0.5) this._world3(r.x - 0.1, ank + (k > 0.4 ? 0.1 : 0), r.z - 0.05, this._footR);
    else this._world3(FX - 0.045, top.y + ank, top.z - 0.06, this._footR);
    hero.setFootTarget('L', this._footL, { blend: 0.18 });
    hero.setFootTarget('R', this._footR, { blend: 0.18 });
    // the hands on the root until he is up, then out for balance (the arm phase takes them from here)
    if (k < 0.85) {
      hero.setHandTarget('L', this._handL, { blend: 0.2, grip: 1 });
      hero.setHandTarget('R', this._handR, { blend: 0.2, grip: 1 });
    }
    hero.setAct(0.6 + 0.4 * Math.sin(Math.PI * k));
    if (k >= 1) {
      const { ui } = this.game;
      this._climbArm = null;
      this.hero.setAct(0);
      this._armBegin(0.02);
      this._setShots(SHOTS.arm);
      this._cinema(false);
      ui.showControls(true);
      ui.toast(fill(HINTS7.arm), { duration: 6 });
    }
  }

  /** On the arm at s (0 root .. 1 head), standing, balancing. */
  _armBegin(s) {
    const hero = this.hero;
    this.phase = 'arm';
    this._setBeat('davit');
    this._arm = { s, b: 0, v: 0, sL: s + 0.06, sR: s - 0.06, stepT: 0, lead: 'R', lurchIn: ARM.lurch.first, warn: false };
    hero.play('idle', { fade: 0.3 });
    hero.setArmPose?.(null);
    hero.setExpression?.('fear', 0.45);
    this._hand(true);
    this.task = null;
    const t = armTop(s);
    this._rigTo(FX, t.y, t.z, 0);
    this._placeArmLimbs(0);
    this._refreshObjectives();
  }

  _updateArm(dt) {
    const { ui, input, audio } = this.game;
    const a = this._arm;
    if (!a) return;
    const vp = this.game.viewport;
    const pt = input.pointer;
    // the mouse is the body's weight: off the middle of the screen, a pull against the lean
    const off = pt.inside ? clamp((pt.x - vp.width / 2) / (vp.width * 0.25), -1.3, 1.3) : 0;
    // the ship's roll and its lurches push it
    a.lurchIn -= dt;
    if (!a.warn && a.lurchIn <= ARM.lurch.warn) {
      a.warn = true;
      audio.play('groan', { intensity: 0.7 });
      ui.toast(fill("She's rolling: hold your balance!"), { duration: 1.6, tone: 'warn' });
    }
    if (a.lurchIn <= 0) {
      a.warn = false;
      a.lurchIn = ARM.lurch.every;
      const dir = Math.sin(this._rollT * 1.7) >= 0 ? 1 : -1;
      a.v += dir * ARM.lurch.kick;
      this._lurchNow(0.8);
    }
    const rollRate = (2 * Math.PI * SHIP7.roll.deg * Math.cos((2 * Math.PI * this._rollT) / SHIP7.roll.period)) / SHIP7.roll.period + this._lurchV;
    // b > 0 leans to the figure's left (+X); the mouse to the right (screen right = -X here) pushes it back
    const acc = ARM.fall * Math.sin(a.b) + ARM.roll * rollRate * 0.12 - ARM.hand * off * 0.6 - ARM.damp * a.v;
    a.v += acc * dt;
    a.b += a.v * dt;
    // W edges out along it, only while steady
    const steady = Math.abs(a.b) < ARM.steady;
    a.moving = steady && input.isDown('forward');
    if (a.moving) a.s = Math.min(ARM.kneelAt, a.s + (ARM.speed / armLen()) * dt);
    this._placeArmLimbs(dt);
    if (Math.abs(a.b) > ARM.slip) {
      this._armSlip();
      return;
    }
    if (a.s >= ARM.kneelAt - 1e-6) {
      this._knockBegin();
      return;
    }
    // what the player sees: the lean on a level across the top of the screen, the cursor
    const cx = vp.width / 2;
    const y = vp.height * 0.2;
    ui.setSpots([
      { x: cx - vp.width * 0.18, y, state: 'far' },
      { x: cx + vp.width * 0.18, y, state: 'far' },
      { x: cx, y, state: 'near' },
      { x: cx - clamp(a.b / ARM.slip, -1, 1) * vp.width * 0.18, y, state: steady ? 'near' : 'lit' },
    ]);
    this._cursor = steady ? 'on' : 'bad';
    ui.showMash({
      label: 'Out along the arm',
      progress: a.s / ARM.kneelAt,
      stage: 0,
      stages: 1,
      keys: [{ key: 'Mouse', state: steady ? 'idle' : 'next' }, { key: 'W', state: steady ? 'next' : 'idle' }], // prettier-ignore
      hint: steady ? 'Steady. Hold W to edge out' : 'Move the MOUSE the other way: catch the lean!',
    });
  }

  /** Feet on the arm's flange, stepping as he goes; arms out against the lean; the body leaning from the ankles. */
  _placeArmLimbs(dt) {
    const a = this._arm;
    const hero = this.hero;
    const r = this._rig;
    // a step: the back foot slides past the front one
    if (a.moving) {
      a.stepT += dt;
      const front = Math.max(a.sL, a.sR);
      const want = a.s + 0.1;
      if (front < want) {
        if (a.lead === 'R') a.sR = Math.min(want + 0.08, a.sR + (ARM.speed / armLen()) * dt * 2.4);
        else a.sL = Math.min(want + 0.08, a.sL + (ARM.speed / armLen()) * dt * 2.4);
        if (Math.max(a.sL, a.sR) >= want) a.lead = a.lead === 'R' ? 'L' : 'R';
      }
    }
    const lift = (side) => (a.moving && a.lead === side ? 0.05 : 0);
    const tl = armTop(clamp(a.sL, 0, 1));
    const tr = armTop(clamp(a.sR, 0, 1));
    const mid = armTop(clamp((a.sL + a.sR) / 2, 0, 1));
    // when she is going to lurch he sinks into a crouch on the flange (the feet stay put: the knees take it)
    a.ck = dt > 0 ? damp(a.ck || 0, a.warn || Math.abs(this._lurchV) > 1 ? 1 : 0, 5, dt) : a.ck || 0;
    r.x = FX;
    r.y = mid.y - 0.14 * a.ck;
    r.z = mid.z;
    r.heading = 0;
    r.roll = -a.b; // (rotation about the figure's forward axis: -b leans it to its left, +X)
    this._placeRig();
    const ank = 0.08;
    this._world3(FX + 0.045, tl.y + ank + lift('L'), tl.z, this._footL);
    this._world3(FX - 0.045, tr.y + ank + lift('R'), tr.z, this._footR);
    hero.setFootTarget('L', this._footL, { blend: 0.12 });
    hero.setFootTarget('R', this._footR, { blend: 0.12 });
    // arms out for balance, swung against the lean (in the figure's own frame, then into the world)
    const sw = clamp(-a.b * 2.4, -0.9, 0.9);
    const g = hero.group;
    g.localToWorld(this._handL.set(0.68 * Math.cos(sw), 1.32 + 0.68 * Math.sin(sw) * 0.9, 0.08));
    g.localToWorld(this._handR.set(-0.68 * Math.cos(sw), 1.32 - 0.68 * Math.sin(sw) * 0.9, 0.08));
    hero.setHandTarget('L', this._handL, { blend: 0.2, grip: 0.3 });
    hero.setHandTarget('R', this._handR, { blend: 0.2, grip: 0.3 });
    this._jamPoint(_a);
    hero.setLookTarget(this._world3(_a.x, _a.y, _a.z, this._look));
  }

  /** The jammed turn in the forward head block (deck-local). */
  _jamPoint(out) {
    return out.set(FX, DAVIT.headY - 0.25, DAVIT.headZ - 0.06);
  }

  /** Off the arm: caught by the hands, hanging under it. */
  _armSlip() {
    const { ui, audio } = this.game;
    const a = this._arm;
    const hero = this.hero;
    this.phase = 'hang';
    this._slips++;
    this._hurt(ARM.hurt, 'fall');
    audio.play('gasp');
    audio.play('impact', { intensity: 0.5, pitch: 1.4 });
    this._line(LINES7.whoa, 1.0, null, hero, 'fear', 1);
    hero.setFootTarget('L', null, { blend: 0.1 });
    hero.setFootTarget('R', null, { blend: 0.1 });
    hero.setHandTarget('L', null, { blend: 0.05 });
    hero.setHandTarget('R', null, { blend: 0.05 });
    hero.setLookTarget(null);
    hero.play(this._clip(hero, 'hang', 'tread'), { fade: 0.12 });
    hero.setExpression?.('strain', 0.9);
    const t = armTop(a.s);
    // the ring of the hang clip: the hands on the bottom flange's edges, under the arm
    this._rigTo(FX, t.y - 2 * DAVIT.arm - 0.02, t.z, 0);
    this._rig.roll = 0;
    this.armTask.reset();
    this.task = this.armTask;
    ui.setSpots(null);
    ui.toast(fill(HINTS7.hang), { duration: 4, tone: 'warn' });
    this._refreshObjectives();
    this._after(0.6, () => this.phase === 'hang' && this._line(LINES7.hang, 1.4, TOM, null));
  }

  _updateHang(dt) {
    const { ui, input } = this.game;
    const t = this.armTask;
    if (this.task !== t) return;
    const snap = readInput(input, this._snap);
    snap.aim = 0; // the hands are on it already: the button takes the hold
    snap.pull = Math.max(0, input.pointer.dy); // toward you hauls
    t.step(dt, snap);
    const held = t.phase === 'held';
    this.hero.setAct(held ? 0.3 + 0.7 * t.progress : 0.1);
    this.hero.setAim(0, 6 * Math.sin(this._clock * 1.7));
    this._cursor = held ? 'grip' : 'on';
    if (t.complete) {
      this.task = null;
      this._armUp();
      return;
    }
    ui.showMash({
      label: 'Haul yourself up',
      progress: t.progress,
      stage: 0,
      stages: 1,
      keys: [{ key: 'Mouse', state: held ? 'hold' : 'next' }, { key: 'S', state: held ? 'next' : 'idle' }], // prettier-ignore
      hint: held ? 'Stroke the mouse TOWARD you, again and again' : 'Hold the MOUSE button: a grip on the arm',
    });
  }

  /** Back up on the arm (a cut, the next shot): balancing again where he was. */
  _armUp() {
    const { ui } = this.game;
    ui.hideMash();
    // (no cut) the hands stay on the flange; a leg swung up and hooked over the arm, the other after it, and up to stand
    const s = this._arm ? this._arm.s : 0.1;
    const t = armTop(s);
    const hero = this.hero;
    this._world3(FX + 0.075, t.y - 2 * DAVIT.arm - 0.01, t.z, this._handL);
    this._world3(FX - 0.075, t.y - 2 * DAVIT.arm - 0.01, t.z, this._handR);
    hero.setHandTarget('L', this._handL, { blend: 0, grip: 1 });
    hero.setHandTarget('R', this._handR, { blend: 0, grip: 1 });
    hero.setAim(0, 0);
    hero.play(this._clip(hero, 'ladder', 'idle'), { fade: 0.3 });
    hero.setExpression?.('effort', 1);
    // the hang's ring is at the hands; the climb's origin is at the feet, ~1.95 under them
    this._rigTo(FX, t.y - 2 * DAVIT.arm - 0.02 - 1.95, t.z - 0.05, 0);
    this.phase = 'haulUp';
    this._haul = { t: 0, s, y0: this._rig.y, z0: this._rig.z };
  }

  /** Each frame of the haul back up on to the arm (see _armUp). */
  _updateHaulUp(dt) {
    const H = this._haul;
    const hero = this.hero;
    const r = this._rig;
    if (!H) return;
    H.t += dt;
    const k = Math.min(1, H.t / 1.5);
    const t = armTop(H.s);
    // the body: a heave up level with the arm (the arms bending), then over on to it and up
    r.y = lerp(H.y0, t.y, smoothstep(0.1, 0.9, k));
    r.z = lerp(H.z0, t.z, smoothstep(0.3, 1, k));
    // the legs: the left swung up and hooked over the flange first, the right brought up after it
    const ank = 0.08;
    if (k < 0.15) this._world3(FX + 0.1, r.y + ank, r.z - 0.05, this._footL);
    else this._world3(FX + 0.05, t.y + ank, t.z + 0.12, this._footL);
    if (k < 0.55) this._world3(FX - 0.1, r.y + ank + 0.1 * smoothstep(0.3, 0.55, k), r.z - 0.05, this._footR);
    else this._world3(FX - 0.045, t.y + ank, t.z - 0.06, this._footR);
    hero.setFootTarget('L', this._footL, { blend: 0.2 });
    hero.setFootTarget('R', this._footR, { blend: 0.2 });
    if (k < 0.85) {
      hero.setHandTarget('L', this._handL, { blend: 0.2, grip: 1 });
      hero.setHandTarget('R', this._handR, { blend: 0.2, grip: 1 });
    }
    hero.setAct(0.6 + 0.4 * Math.sin(Math.PI * k));
    if (k >= 1) {
      this._haul = null;
      hero.setAct(0);
      this._armBegin(H.s);
      this._arm.b = 0;
    }
  }

  // ------------------------------------------------------------------------------------------- beat 3: the jam

  _knockBegin() {
    const { ui } = this.game;
    const hero = this.hero;
    this.phase = 'knock';
    ui.setSpots(null);
    this._knock = { wind: 0, strikeT: -1, b: this._arm.b * 0.5, v: 0 };
    // kneeling on the flange at the head, the right hand down at the block
    hero.setFootTarget('L', null, { blend: 0.3 });
    hero.setFootTarget('R', null, { blend: 0.3 });
    hero.play(this._clip(hero, 'kneelReach', 'crouch'), { fade: 0.4 });
    hero.setExpression?.('effort', 0.6);
    const top = armTop(1).y;
    this._rigTo(FX - 0.17, top, DAVIT.headZ + 0.02, 0);
    this.knockTask.reset();
    this.task = this.knockTask;
    this._setShots(SHOTS.knock);
    ui.toast(fill(HINTS7.jam), { duration: 5 });
    this._refreshObjectives();
  }

  _updateKnock(dt) {
    const { ui, input, audio } = this.game;
    const t = this.knockTask;
    const k = this._knock;
    const hero = this.hero;
    if (this.task !== t || !k) return;
    // the fall goes slack as she swings up toward the arm: the mark is open then
    const slack = this._swing <= -ARM.slackAt * this._swingA;
    const snap = readInput(input, this._snap);
    this._jamPoint(_a);
    const onIt = this._pointerAt(_a.x, _a.y, _a.z, 70);
    snap.aim = slack ? Math.min(onIt, 1) : 9; // (the hand is at the block: the moment is what counts)
    const before = t.blowsLeft;
    t.step(dt, snap);
    // kneeling the lean is easier, but still there
    k.v += (ARM.kneel.fall * Math.sin(k.b) - 2.5 * k.v + ARM.kneel.roll * this._lurchV * 0.2) * dt;
    k.b = clamp(k.b + k.v * dt, -0.2, 0.2);
    this._rig.roll = -k.b;
    // the right hand: up as it winds, down on the turn as it strikes
    if (t.strength > 0 || t.hit || t.slip) k.strikeT = 0;
    if (k.strikeT >= 0) k.strikeT += dt;
    const striking = k.strikeT >= 0 && k.strikeT < 0.3;
    const strikeK = striking ? Math.sin((Math.PI * k.strikeT) / 0.3) : 0;
    const up = t.power;
    this._world3(FX, _a.y + 0.06 + 0.42 * up - 0.12 * strikeK, _a.z - 0.06 + 0.06 * up, this._handR);
    hero.setHandTarget('R', this._handR, { blend: 0.08, grip: 1 });
    this._world3(FX + 0.075, armTop(0.9).y - 0.02, armTop(0.9).z, this._handL);
    hero.setHandTarget('L', this._handL, { blend: 0.25, grip: 1 });
    hero.setAct(0.6);
    // both knees on the flange, the feet behind them along it (a beam is not a floor)
    const kz = DAVIT.headZ + 0.02 - 0.62;
    const ky = DAVIT.rootY + (DAVIT.headY - DAVIT.rootY) * ((kz - DAVIT.rootZ) / (DAVIT.headZ - DAVIT.rootZ)) + DAVIT.arm + 0.09;
    this._world3(FX + 0.06, ky, kz, this._footL);
    this._world3(FX - 0.06, ky, kz, this._footR);
    hero.setFootTarget('L', this._footL, { blend: 0.3 });
    hero.setFootTarget('R', this._footR, { blend: 0.3 });
    if (t.hit) {
      audio.play('hammer', { intensity: 0.9, pitch: 0.9 });
      this.set.boat.jolt(0.4);
      ui.pulseMash(1.3);
      this._jamK = Math.min(0.3, (ARM.strike.blows - t.blowsLeft) * 0.1);
      this.set.jam.set(this._jamK);
      if (t.blowsLeft === 1) this._line(LINES7.knock, 1.6, null, hero, 'effort', 1);
    } else if (t.slip) {
      audio.play('uiBack', { volume: 0.5 });
      if (t.slip === 'miss' && this._once('taut')) ui.toast(fill("The rope's bar-taut: wait for the boat to swing in and the fall to go slack."), { duration: 3.4, tone: 'warn' });
    }
    void before;
    if (t.complete) {
      this.task = null;
      ui.hideMash();
      ui.setRing(null);
      this._freedStart();
      return;
    }
    // the ring on the jam: closing as the slack comes
    this._project(_a.x, _a.y, _a.z, _px);
    const closing = clamp((this._swing + ARM.slackAt * this._swingA) / (this._swingA * (1 + ARM.slackAt)), 0, 1);
    ui.setRing(_px.onScreen ? _px : null, slack ? 0 : closing, { label: 'Mouse', state: slack ? 'go' : '' });
    this._cursor = t.winding ? 'wind' : 'on';
    ui.setCursor(input.pointer.inside ? input.pointer : null, { state: this._cursor, power: t.power });
    ui.showMash({
      label: 'Knock the jammed turn out',
      progress: t.progress,
      stage: ARM.strike.blows - t.blowsLeft,
      stages: ARM.strike.blows,
      keys: [{ key: 'Mouse', state: t.winding ? 'hold' : slack ? 'next' : 'idle' }],
      hint: t.winding ? (slack ? 'NOW: let go!' : 'Hold it... wait for the slack') : 'Hold the MOUSE button to wind up',
    });
  }

  // ------------------------------------------------------------------------------------------- beat 3: free (film)

  /**
   * THE FREEING (an action beat, one continuous movement): the jammed turn flies out of the block; the forward fall
   * runs and the boat's bow drops a metre to level with a crash; the jolt throws the hero flat on the arm, where he
   * hugs it as she swings; then (a cut) back at the arm's root, and a jump down on to the deck.
   */
  _freedStart() {
    const { audio } = this.game;
    this.phase = 'freed';
    this._hand(false);
    this._cinema(true);
    this._setShots(SHOTS.freed);
    this._freed = { t: 0, stage: 'fly', thrown: false, jump: null };
    audio.play('uiConfirm', { volume: 0.7 });
    audio.play('scrape', { intensity: 1, pitch: 1.3 });
    this._slowTo = 0.55;
  }

  _updateFreed(dt) {
    const F = this._freed;
    const { audio } = this.game;
    const hero = this.hero;
    if (!F || this._disposed) return;
    F.t += dt;
    // the turn flies out and drops away down the ship's side
    this._jamK = Math.min(1, 0.3 + F.t / 0.9);
    this.set.jam.set(this._jamK);
    // the fall runs: her bow drops level, fast, and brings up short on it
    if (F.t > 0.15 && this._tiltTo > 0) {
      this._tiltTo = 0;
      this._tiltRate = 5.5;
    }
    if (F.t > 0.42 && !F.crash) {
      F.crash = true;
      this.set.boat.jolt(2.2);
      this._swingV += 1.6;
      this._swingAto = DROP.swing;
      audio.play('impact', { intensity: 1, pitch: 0.75 });
      audio.play('creak', { intensity: 1, pitch: 0.6 });
    }
    // the jolt up the fall throws the hero flat on the arm: hugging it
    if (F.t > 0.45 && !F.thrown) {
      F.thrown = true;
      hero.setHandTarget('R', null, { blend: 0.15 });
      hero.setHandTarget('L', null, { blend: 0.15 });
      hero.setFootTarget('L', null, { blend: 0.3 });
      hero.setFootTarget('R', null, { blend: 0.3 });
      hero.play(this._clip(hero, 'reachDown', 'crouch'), { fade: 0.6 }); // (a slower fall forward on to the arm: no fold)
      hero.setAct(0.2);
      hero.setExpression?.('fear', 1);
      this._rigTo(FX - 0.19, armTop(1).y, DAVIT.headZ + 0.04, 0);
    }
    if (F.thrown) {
      // the left hand round the flange's edge, holding on
      this._world3(FX + 0.085, armTop(0.72).y - 0.03, armTop(0.72).z, this._handL);
      hero.setHandTarget('L', this._handL, { blend: 0.25, grip: 1 });
    }
    if (F.t > 1.1 && this._slowTo < 1) this._slowTo = 1;
    if (F.t > 1.3 && !F.said) {
      F.said = true;
      this._line(LINES7.free, 1.4, null, hero, 'relief', 0.8);
    }
    if (F.t > 3.0 && !F.said2) {
      F.said2 = true;
      this._line(LINES7.level, 2.2, OFFICER, this.officer, 'strain');
    }
    if (F.t > 3.6 && !F.jump) this._jumpDownStart();
    if (F.jump) this._jumpDownStep(dt);
  }

  /** (a cut) at the arm's root, facing inboard; a jump down on to the deck, landing on bent knees. */
  _jumpDownStart() {
    const F = this._freed;
    const hero = this.hero;
    this._setShots(SHOTS.jumpDown);
    hero.setHandTarget('L', null, { blend: 0 });
    hero.setHandTarget('R', null, { blend: 0 });
    hero.setExpression?.('effort', 0.5);
    hero.play('idle', { fade: 0 });
    const t = armTop(0.04);
    this._rigTo(FX, t.y, t.z, Math.PI - 0.5);
    const land = { x: FX + 0.75, z: 1.85 };
    F.jump = { t: -0.35, x0: FX, z0: t.z, y0: t.y, x1: land.x, z1: land.z, air: 0.62, played: false };
  }

  _jumpDownStep(dt) {
    const J = this._freed.jump;
    const hero = this.hero;
    J.t += dt;
    if (J.t < 0) return; // a breath, crouched to go
    if (!J.played) {
      J.played = true;
      hero.playOnce('jump', { fade: 0.08 });
      hero.setSpeed(0.56 / J.air);
      this.game.audio.play('stepDry', { volume: 0.8, pitch: 0.7 });
    }
    const k = Math.min(1, J.t / J.air);
    // one arc: up a little off the flange, down on to the deck
    const vy = (0 - J.y0 + 0.5 * G * J.air * J.air) / J.air;
    const y = Math.max(0, J.y0 + vy * J.t - 0.5 * G * J.t * J.t);
    this._rig.x = lerp(J.x0, J.x1, k);
    this._rig.z = lerp(J.z0, J.z1, k);
    this._rig.y = k >= 1 ? 0 : y;
    if (k >= 1 && !J.landed) {
      J.landed = true;
      hero.setSpeed(1);
      this.game.audio.play('stepDry', { volume: 1, pitch: 0.6 });
      this.game.audio.play('impact', { intensity: 0.3, pitch: 1.4 });
    }
    if (J.landed && J.t > J.air + 0.55) {
      this._freed = null;
      this._unrig(J.x1, J.z1, Math.PI);
      this.hero.setExpression?.(null);
      this._boardSequence();
    }
  }

  // ------------------------------------------------------------------------------------------- beat 4: one place

  /** The boat level and swinging; one place left; the parrot on her bow; the boy to the deck edge. */
  async _tomScene(fromCheckpoint) {
    const { ui } = this.game;
    const p = this.player;
    const c = this.companion;
    this._take('scene');
    this._setBeat('tom');
    if (!fromCheckpoint) saveCheckpoint('tom', this.health.value);
    this._cinema(true);
    this._setShots(SHOTS.tomTalk);
    this._line(LINES7.oneMore, 2.0, OFFICER, this.officer, 'strain');
    this.officer.playOnce('point', { fade: 0.2 });
    const stand = HOLD;
    c.walkTo(stand.x, stand.z0 + 0.42, { speed: 1.2, heading: Math.PI });
    await p.walkTo(stand.x, stand.z0, { heading: 0, speed: 1.3 });
    if (!this._still('scene')) return;
    this._parrotSay(LINES7.parrot, 2.0);
    await this._wait(0.4);
    if (!this._still('scene')) return;
    this._line(LINES7.admiral, 1.4, TOM, this.tom, 'relief', 0.8);
    await this._wait(2.0);
    if (!this._still('scene')) return;
    this.hero.setLookTarget(this.tom.getBonePosition('head', _v).clone());
    this.companion.lookAt = this.hero.getBonePosition('head', _w).clone();
    const ok = await this._dialogue(
      [
        [LINES7.take, 2.2, null, this.hero, 'strain'],
        [LINES7.about, 1.8, TOM, this.tom, 'fear'],
        [LINES7.behind, 2.2, null, this.hero, 'relief'],
      ],
      'scene',
    );
    if (!ok) return;
    this.companion.lookAt = null;
    this.hero.setLookTarget(null);
    this._holdBegin();
    this._cinema(false);
    ui.showControls(true);
    ui.toast(fill(HINTS7.tom), { duration: 6 });
  }

  _parrotSay(text, seconds) {
    this._say(text, seconds, true, PARROT);
    this._parrotTalk = seconds;
    this.game.audio.play('uiMove', { volume: 0.5, pitch: 1.9 });
    this.parrot.flap?.(0.6);
  }

  // ------------------------------------------------------------------------------------------- the boarding (the end)

  /**
   * THE BOARDING (one film, the end of the part and of the chapter): the boat level and swinging; the parrot on her
   * bow; Ward lifts the boy by the wrists, carries him the step to the edge and lets him down across the gap into the
   * hands of the man standing in her as she swings in; then steps across and down himself; Pell and the officer at the
   * falls lower her away down the ship's side; she casts off and pulls away as the bow goes under. The results.
   */
  async _boardSequence() {
    const p = this.player;
    const c = this.companion;
    this._take('board');
    this._setBeat('board');
    this._boarding = true;
    this._cinema(true);
    this._setShots(SHOTS.tomTalk);
    this._seamanAboard();
    c.walkTo(HOLD.x, HOLD.z0 + 0.42, { speed: 1.2, heading: Math.PI });
    await p.walkTo(HOLD.x, HOLD.z0, { heading: 0, speed: 1.3 });
    if (!this._still('board')) return;
    this._parrotSay(LINES7.parrot, 2.0);
    await this._wait(0.5);
    if (!this._still('board')) return;
    this._line(LINES7.admiral, 1.4, TOM, this.tom, 'relief', 0.8);
    await this._wait(1.9);
    if (!this._still('board')) return;
    this.hero.setLookTarget(this.tom.getBonePosition('head', _v).clone());
    this._line(LINES7.inYouGo, 2.0, null, this.hero, 'strain', 0.5);
    await this._wait(1.2);
    if (!this._still('board')) return;
    this.hero.setLookTarget(null);
    // the lift, by the wrists, hand to hand; let go as she swings in (the hold's own mechanics, run as a film)
    this._holdBegin();
    this._hold.auto = true;
    this.phase = 'hold';
    this._hand(false);
  }

  /** The boy is in her: Ward goes after him, a step across the gap and down into her as she swings in. */
  async _wardBoards() {
    this.phase = 'board';
    this._setShots(SHOTS.hold);
    this._line(LINES7.youToo, 1.8, OFFICER, this.officer, 'strain');
    await this._wait(1.2);
    if (!this._still('board')) return;
    // (he waits for her to come in under him: one step, not a leap at the dark)
    for (let k = 0; k < 400 && this._swing > -0.36; k++) {
      await this._wait(1 / 60);
      if (!this._still('board')) return;
    }
    const p = this.player.position;
    this._rigTo(p.x, 0, p.z, 0);
    this.hero.playOnce('jump', { fade: 0.1 });
    this.hero.setSpeed(0.56 / 0.62);
    this.hero.setExpression?.('effort', 0.8);
    this._boardJump = { t: 0, x0: p.x, z0: p.z, local: new THREE.Vector3(-0.72, 0.17, -0.38) }; // (on her bottom boards between two thwarts, beside the boy)
    this.game.audio.play('stepDry', { volume: 0.8, pitch: 0.7 });
  }

  /** The step across and down into her: one arc from the deck edge to her bottom boards, wherever she is by then. */
  _updateBoardJump(dt) {
    const J = this._boardJump;
    const r = this._rig;
    J.t += dt;
    const T = 0.62;
    const k = Math.min(1, J.t / T);
    this._hullToRoom(J.local, _a);
    r.x = lerp(J.x0, _a.x, k);
    r.z = lerp(J.z0, _a.z, k);
    r.y = lerp(0, _a.y, k) + 0.35 * Math.sin(Math.PI * k);
    if (k >= 1) {
      this._boardJump = null;
      this.hero.setSpeed(1);
      this.game.audio.play('impact', { intensity: 0.4, pitch: 1.2 });
      this.set.boat.jolt(0.6);
      // down among them on the bottom boards, kneeling, facing the boy
      this.hero.play(this._clip(this.hero, 'duckBoat', 'crouch'), { fade: 0.35 });
      this.hero.setAct(0.1);
      this._heroIn = { local: J.local.clone() };
      this._lowerAway();
    }
  }

  /** A point of the boat's hull frame in the room's (deck-local) frame. */
  _hullToRoom(local, out) {
    this.set.boat.hull.updateWorldMatrix(true, false);
    out.copy(local);
    this.set.boat.hull.localToWorld(out);
    return this.room.worldToLocal(out);
  }

  /** In the boat: the level keeps him on her bottom boards, turned with her (facing aft along her, toward the boy). */
  _placeHeroIn() {
    const r = this._rig;
    this._hullToRoom(this._heroIn.local, _a);
    r.x = _a.x;
    r.y = _a.y;
    r.z = _a.z;
    // (turned to the boy on the thwart amidships)
    this._hullToRoom(_b.set(this._heroIn.local.x + (this._heroIn.local.x < 0 ? 1 : -1), this._heroIn.local.y, this._heroIn.local.z), _w);
    r.heading = Math.atan2(_w.x - _a.x, _w.z - _a.z);
    r.roll = 0;
    r.pitch = 0;
  }

  /** Pell and the officer lower her away; she goes down the ship's side to the sea, casts off and pulls away. */
  async _lowerAway() {
    const pell = this.pell;
    this._setShots(SHOTS.boatTop);
    await this._wait(0.6);
    if (!this._still('board')) return;
    this._line(LINES7.pellCome, 1.6, null, this.hero, 'pain', 0.6);
    await this._wait(1.9);
    if (!this._still('board')) return;
    pell.setLookTarget(this.hero.getBonePosition('head', _v).clone());
    this._line(LINES7.pellLast, 3.2, PELL, pell, 'relief', 0.6);
    // from in the boat, looking up at him at the after davit's fall
    this._boatCamera(new THREE.Vector3(1.9, 1.05, 0.35), () => _w.set(BOATL.aft + 0.2, 1.5, DAVIT.z - 0.3));
    await this._wait(3.5);
    if (!this._still('board')) return;
    pell.setLookTarget(null);
    // lowered away: the falls running, the two men paying out and growing smaller above, the side sliding up past
    this._line(LINES7.lowerAway, 1.8, OFFICER, this.officer, 'effort');
    pell.play('gripHandle', { fade: 0.3 });
    this._lowerLin = { t: 0, T: 7.5, from: this._lower, to: this._lowerMax() };
    await this._wait(4.0);
    if (!this._still('board')) return;
    // the two of them, side by side in her, faces up at the ship going past
    this.tom.setExpression?.('fear', 0.8);
    this.hero.setExpression?.('fear', 0.5);
    this._boatCamera(new THREE.Vector3(-1.9, 1.15, 0.55), () => this._hullToRoom(_b.set(0.4, 0.75, -0.45), _w));
    await this._wait(3.7);
    if (!this._still('board')) return;
    // her keel meets the sea: a splash along her length; the falls cast off
    this._splashBoat();
    this.game.audio.play('splash', { intensity: 1 });
    this._line(LINES7.castOff, 2.0, null, this.hero, 'effort', 0.8);
    this._castOff();
    await this._wait(1.2);
    if (!this._still('board')) return;
    this._boatCam = null;
    this._setShots(SHOTS.pullAway);
    this._boardSink = { t: 0, wl0: this.wl, trim0: this.trimDeg }; // the bow goes under as they pull away
    await this._wait(3.0);
    if (!this._still('board')) return;
    this._line(LINES7.pell, 1.4, null, this.hero, 'pain', 0.7);
    await this._wait(2.0);
    if (!this._still('board')) return;
    this._line(LINES7.tomLook, 1.8, TOM, this.tom, 'fear', 0.9);
    await this._wait(2.1);
    if (!this._still('board')) return;
    this._line(LINES7.row, 1.8, null, this.hero, 'strain', 0.6);
    await this._wait(2.6);
    if (!this._still('board')) return;
    this._complete();
  }

  /** A camera carried in the boat: at a point of her hull frame, looking at a room-local point given each frame. */
  _boatCamera(local, look) {
    this._endShots(0);
    this.cam.enabled = false;
    this._boatCam = { local: local.clone(), look };
  }

  _placeBoatCamera() {
    const B = this._boatCam;
    const cam = this.camera;
    this.set.boat.hull.updateWorldMatrix(true, false);
    cam.position.copy(B.local);
    this.set.boat.hull.localToWorld(cam.position);
    const t = B.look();
    this.room.localToWorld(_a.copy(t));
    cam.up.set(0, 1, 0);
    cam.lookAt(_a);
    cam.updateMatrixWorld();
  }

  /** Her keel meeting the sea: white water thrown out along both sides of her. */
  _splashBoat() {
    const W = this.set.water;
    for (let i = 0; i < 140; i++) {
      const x = (Math.random() * 2 - 1) * 3.8;
      const side = Math.random() < 0.5 ? -1 : 1;
      this._hullToRoom(_b.set(x, 0.05, side * (0.9 + Math.random() * 0.3)), _a);
      W._emit({
        position: [_a.x, _a.y, _a.z],
        velocity: [(Math.random() - 0.5) * 1.2, 1.2 + Math.random() * 2.6, side * (0.6 + Math.random() * 1.8)],
        life: 0.7 + Math.random() * 0.8,
        size: [0.12 + Math.random() * 0.15, 0.5 + Math.random() * 0.6],
        color: 0xdfe8ee,
        alpha: 0.5 + Math.random() * 0.3,
        gravity: -9,
        drag: 0.5,
      });
    }
  }

  /** The man off the after deck is in the boat by now, standing in her by where the boy will come down, to take him. */
  _seamanAboard() {
    const h = this.seaman;
    h.setHandTarget('L', null, { blend: 0 });
    h.setHandTarget('R', null, { blend: 0 });
    h.group.removeFromParent();
    this.set.boat.hull.add(h.group);
    h.group.position.set(0.62, 0.15, -0.3);
    h.group.rotation.set(0, -Math.PI / 2 - 0.5, 0);
    h.play('idle', { fade: 0 });
    h.group.visible = true;
  }

  _holdBegin() {
    const hero = this.hero;
    const c = this.companion;
    this._seamanAboard();
    this.phase = 'hold';
    this._setShots(SHOTS.hold);
    this._hold = { lift: 0, reach: 0, state: 'down', arms: 1, rest: 0, walking: false };
    this._hand(true);
    this.player.teleport(HOLD.x, HOLD.z0, 0);
    c.hold(null);
    c.position.set(HOLD.x, 0, HOLD.z0 + HOLD.reach0);
    c.heading = Math.PI;
    this.tom.play('idle', { fade: 0.25 });
    hero.setExpression?.('strain', 0.4);
    this._tomOn = 'held';
    this._refreshObjectives();
  }

  /** He will not let go over the sea: the boy back in to the deck, and down on his feet. */
  _holdBack(why) {
    const H = this._hold;
    const hero = this.hero;
    H.state = 'back';
    H.walking = false;
    this._slips++;
    if (why === 'tired') {
      H.rest = DROP.rest;
      this._line(LINES7.tired, 1.8, null, hero, 'pain', 0.9);
    } else if (this._clock - (H.saidAt || -9) > 3) {
      H.saidAt = this._clock;
      this._line(LINES7.notYet, 1.4, null, hero, 'strain', 0.8);
    }
    if (why === 'early' && this._once('notUnder')) this.game.ui.toast(fill('Not while the boat is out! Let go when she swings IN under him.'), { duration: 3.6, tone: 'warn' });
  }

  _updateHold(dt) {
    const { ui, input, audio } = this.game;
    const H = this._hold;
    const hero = this.hero;
    const tom = this.tom;
    const c = this.companion;
    if (!H) return;
    const pl = this.player;
    const p = pl.position;
    // (at the chapter's end this is a film: he lifts, holds and lets go himself, on the moment)
    const down = H.auto ? !(H.state === 'out' && H.reach > 0.9 && this._swing <= DROP.window) : input.pointer.down;
    const pressed = H.auto ? H.state === 'down' : input.pointer.pressed > 0;
    if (H.rest > 0) H.rest = Math.max(0, H.rest - dt);
    // the button: lift him (his wrists in Ward's hands, his hands on Ward's wrists), carry him the step to the edge,
    // and hold him out; let up: let go - if she is under him; else he is brought back in
    if (H.state === 'down' && pressed && H.rest <= 0) {
      H.state = 'lift';
      audio.play('gasp', { volume: 0.5 });
      tom.setExpression?.('fear', 0.9);
      hero.setExpression?.('strain', 0.8);
    }
    if ((H.state === 'lift' || H.state === 'step') && !down) this._holdBack('early');
    if (H.state === 'lift') {
      H.lift = Math.min(1, H.lift + dt / 0.45);
      if (H.lift >= 1) {
        H.state = 'step';
        pl.walkTo(HOLD.x, HOLD.z1, { speed: 0.75, heading: 0 }).then(() => {
          if (this._hold === H && H.state === 'step') H.state = 'out';
        });
      }
    } else if (H.state === 'out') {
      H.reach = Math.min(1, H.reach + dt / 0.4);
      H.arms -= dt / DROP.arms;
      if (!down) {
        if (H.reach > 0.85 && this._swing <= DROP.window) {
          this._dropStart();
          return;
        }
        this._holdBack('early');
      } else if (H.arms <= 0) {
        H.arms = 0;
        this._holdBack('tired');
      }
    } else if (H.state === 'back') {
      H.reach = Math.max(0, H.reach - dt / 0.35);
      if (H.reach <= 0 && !H.walking) {
        H.walking = true;
        pl.walkTo(HOLD.x, HOLD.z0, { speed: 0.75, heading: 0 }).then(() => {
          if (this._hold === H && H.state === 'back') H.state = 'lower';
        });
      }
    } else if (H.state === 'lower') {
      H.lift = Math.max(0, H.lift - dt / 0.4);
      if (H.lift <= 0) {
        H.state = 'down';
        tom.setExpression?.('fear', 0.4);
      }
    }
    if (H.state !== 'out') H.arms = Math.min(1, H.arms + dt / (DROP.rest * 1.5));
    // the grip: Ward's hands on the boy's wrists, from in front of him to held out over the gap at arm's length
    const gy = BOY_REACH + HOLD.lift * smoothstep(0, 1, H.lift);
    const gz = lerp(HOLD.reach0, HOLD.reach1, smoothstep(0, 1, H.reach));
    const sway = 0.03 * Math.sin(this._clock * 2.1) * H.reach;
    this._grip.set(p.x + sway, gy, p.z + gz);
    this._world3(this._grip.x + 0.085, gy, this._grip.z - 0.02, this._gripL);
    this._world3(this._grip.x - 0.085, gy, this._grip.z - 0.02, this._gripR);
    hero.setHandTarget('L', this._gripL, { blend: 0.25, grip: 1 });
    hero.setHandTarget('R', this._gripR, { blend: 0.25, grip: 1 });
    // the boy: his hands on Ward's wrists, his feet off the deck as he is lifted, legs hanging
    c.position.set(this._grip.x, gy - BOY_REACH, this._grip.z);
    c.heading = Math.PI;
    this._world3(this._grip.x + 0.085, gy - 0.05, this._grip.z + 0.02, this._handL);
    this._world3(this._grip.x - 0.085, gy - 0.05, this._grip.z + 0.02, this._handR);
    tom.setHandTarget('R', this._handL, { blend: 0.25, grip: 1 });
    tom.setHandTarget('L', this._handR, { blend: 0.25, grip: 1 });
    tom.setLookTarget(hero.getBonePosition('head', this._look));
    // the ring on her gunwale: closing as she swings in under him
    const gunwale = this._gunwalePoint(_a);
    this._project(gunwale.x, gunwale.y, gunwale.z, _px);
    const under = this._swing <= DROP.window;
    const closing = clamp((this._swing - DROP.window) / (this._swingA - DROP.window), 0, 1);
    const out = H.state === 'out';
    if (H.auto) return; // (a film: nothing over the picture)
    ui.setRing(_px.onScreen && out ? _px : null, under ? 0 : closing, { label: 'Let go', state: under ? 'go' : '' });
    this._cursor = down ? 'grip' : 'open';
    ui.showMash({
      label: H.rest > 0 ? 'Rest your arms' : 'Hold him out over the gap',
      progress: out ? H.arms : 1 - H.rest / DROP.rest,
      stage: 0,
      stages: 1,
      keys: [{ key: 'Mouse', state: out ? (under ? 'next' : 'hold') : H.rest > 0 ? 'idle' : down ? 'hold' : 'next' }],
      hint: out ? (under ? 'NOW: let go of the button!' : 'Hold on... wait for her to swing IN under him') : H.rest > 0 ? 'Your arms are spent: a moment...' : H.state === 'down' ? 'Hold the MOUSE button: lift him out over the gap' : 'Keep holding...',
    });
  }

  /** The middle of her inboard gunwale amidships, deck-local, as she is now. */
  _gunwalePoint(out) {
    return out.set(BOATL.cx, BOATL.keelY + BOATL.depth + 0.05, BOATL.z - BOATL.beam / 2 + this._swing);
  }

  // ------------------------------------------------------------------------------------------- beat 4: the drop (film)

  /**
   * THE DROP (an action beat): the hands open; the boy drops a metre into the boat as her gunwale comes in under him,
   * lands bent-kneed on her bottom boards among the others and sits down on the thwart; she swings out again. Filmed
   * from over the water at the boat's bow, in slow motion through the fall.
   */
  _dropStart() {
    const { ui, audio } = this.game;
    const tom = this.tom;
    const c = this.companion;
    this.phase = 'drop';
    this.task = null;
    ui.hideMash();
    ui.setRing(null);
    this._hand(false);
    this._cinema(true);
    this._line(LINES7.now, 0.9, null, this.hero, 'effort', 1);
    audio.play('uiConfirm', { volume: 0.7 });
    this.hero.setHandTarget('L', null, { blend: 0.12 });
    this.hero.setHandTarget('R', null, { blend: 0.12 });
    tom.setHandTarget('L', null, { blend: 0.2 });
    tom.setHandTarget('R', null, { blend: 0.2 });
    tom.setLookTarget(null);
    this._tomOn = 'fall';
    this._drop = { t: 0, x: c.position.x, y: c.position.y, z: c.position.z, vy: 0, landed: false, seated: false };
    this._slowTo = 0.45;
  }

  _updateDrop(dt) {
    const Dp = this._drop;
    const tom = this.tom;
    const c = this.companion;
    if (!Dp || this._disposed) return;
    Dp.t += dt;
    // the man in the boat reaches up and takes the boy's hands as he comes down, and holds them until he sits
    const catcher = this.seaman;
    if (catcher.group.parent === this.set.boat.hull) {
      const hold = !Dp.seated || Dp.t < 2.2;
      catcher.setHandTarget('L', hold ? tom.getBonePosition('handR', this._handL).clone() : null, { blend: 0.25, grip: 0.8 });
      catcher.setHandTarget('R', hold ? tom.getBonePosition('handL', this._handR).clone() : null, { blend: 0.25, grip: 0.8 });
      catcher.setExpression?.('effort', hold ? 0.7 : 0);
    }
    if (!Dp.landed) {
      Dp.vy -= G * dt;
      Dp.y += Dp.vy * dt;
      // the hands in the boat reach for him: he comes down well inside her gunwale
      Dp.z = damp(Dp.z, BOATL.z - BOATL.beam / 2 + this._swing + 0.55, 3, dt);
      // the floor of the boat under him (her bottom boards, 0.15 over the keel), deck-local
      const floor = this._boatFloorY();
      c.position.set(Dp.x, Math.max(Dp.y, floor), Dp.z);
      if (Dp.y <= floor) {
        Dp.landed = true;
        Dp.t = 0;
        this.game.audio.play('impact', { intensity: 0.5, pitch: 1.3 });
        tom.play(this._clip(tom, 'crouch', 'idle'), { fade: 0.12 });
        this._slowTo = 1;
        // he is hers now: into her frame
        tom.group.updateMatrixWorld(true);
        tom.group.getWorldPosition(_a);
        this.set.boat.hull.worldToLocal(_a);
        tom.group.removeFromParent();
        this.set.boat.hull.add(tom.group);
        c.position.copy(_a);
        c.heading = Math.PI / 2;
        Dp.from = _a.clone();
      }
      return;
    }
    // landed: a moment crouched, then on to the thwart beside the others
    if (!Dp.cut && Dp.t > 0.55) {
      Dp.cut = true;
      this._setShots(SHOTS.boatTop);
    }
    if (!Dp.seated && Dp.t > 0.7) {
      const seat = this.set.boat.seat.position;
      const k = smoothstep(0.7, 1.6, Dp.t);
      c.position.set(lerp(Dp.from.x, seat.x, k), lerp(Dp.from.y, seat.y - 0.36, k), lerp(Dp.from.z, seat.z, k));
      c.heading = lerp(Math.PI / 2, -Math.PI / 2, k) ;
      if (k >= 1) {
        Dp.seated = true;
        this._tomOn = 'boat';
        this._seatTom();
        this.game.ui.flashObjective('tom');
        this.game.audio.play('objective');
        this._line(LINES7.gotHim, 1.8, OFFICER, this.officer, 'relief');
      }
    }
    if (Dp.seated && Dp.t > 3.4) {
      this._drop = null;
      this.hero.setExpression?.('relief', 0.7);
      if (this._boarding) this._wardBoards();
      else this._pellGoesSequence();
    }
  }

  _boatFloorY() {
    const s = this.set.boat.seat;
    s.getWorldPosition(_b);
    this.room.worldToLocal(_b);
    return _b.y - 0.62 + 0.15;
  }

  /** Tom on the thwart: huddled, as low as a boy sitting. */
  _seatTom() {
    const tom = this.tom;
    const c = this.companion;
    c.hold(this._clip(tom, 'crouch', 'idle'));
    tom.group.removeFromParent();
    this.set.boat.seat.add(tom.group);
    tom.group.rotation.set(0, 0, 0);
    c.position.set(0, -0.36, 0);
    c.heading = 0;
    tom.group.position.set(0, -0.36, 0);
    this._tomOn = 'boat';
  }

  // ------------------------------------------------------------------------------------------- beat 5: the door

  /** The boat will not drop: Pell takes his lantern below. */
  async _pellGoesSequence() {
    const { audio, ui } = this.game;
    const pell = this.pell;
    this.phase = 'scene';
    this._setBeat('door');
    saveCheckpoint('door', this.health.value);
    this._cinema(true);
    this._setShots(SHOTS.pellGoes);
    this._lowerTo = 0.04;
    this._line(LINES7.wontDrop, 3.4, OFFICER, this.officer, 'strain');
    await this._wait(3.6);
    if (!this._still('scene')) return;
    // Pell comes forward, takes up his lantern by the stair door
    this._pellAt = 'walk';
    pell.group.visible = true;
    pell.setHandTarget('L', null);
    pell.setHandTarget('R', null);
    pell.play('walk', { fade: 0.25 });
    this._line(LINES7.clear, 1.6, PELL, pell, 'strain');
    await this._pellWalk(D.stairDoor.x - 0.8, WALL + 0.85, 1.3);
    if (!this._still('scene')) return;
    this._lanternAt = 'pell';
    this._doorOpenTo = 1;
    audio.play('creak', { intensity: 0.6, pitch: 0.7 });
    pell.play('walk', { fade: 0.2 });
    await this._pellWalk(D.stairDoor.x + 0.05, WALL + 0.75, 1.0);
    if (!this._still('scene')) return;
    pell.play('idle', { fade: 0.3 });
    pell.group.rotation.y = BOWH + 0.9;
    pell.setLookTarget(this.hero.getBonePosition('head', _v).clone());
    this.hero.setLookTarget(pell.getBonePosition('head', _w).clone());
    this._line(LINES7.shut, 5.0, PELL, pell, 'fear', 0.5);
    await this._wait(5.3);
    if (!this._still('scene')) return;
    pell.setLookTarget(null);
    this.hero.setLookTarget(null);
    pell.play('walk', { fade: 0.25 });
    await this._pellWalk(D.stairDoor.x, WALL - 0.7, 1.0);
    if (!this._still('scene')) return;
    pell.group.visible = false;
    this._pellAt = 'below';
    this._lanternAt = 'hidden';
    this._cinema(false);
    this._endShots(0.9);
    this.things.setEnabled('door', true);
    this.cam.yaw = BOWH + 0.5;
    this._release();
    ui.toast(fill('Shut the stair door behind him: F at the door.'), { duration: 3.5 });
  }

  /** F at the door: shut it, and hold it. */
  async _doorStart() {
    const { audio, ui } = this.game;
    const p = this.player;
    const hero = this.hero;
    this._take('scene');
    this.things.setEnabled('door', false);
    this.pell.group.visible = false;
    this._pellAt = 'below';
    this._lanternAt = 'hidden';
    await p.walkTo(A.doorStand.x, A.doorStand.z - 0.07, { heading: Math.PI, speed: 1.4 });
    if (!this._still('scene')) return;
    p.playAction('ramDoor', { fade: 0.08, then: 'brace' });
    this._doorOpenTo = 0;
    await this._wait(0.45);
    if (!this._still('scene')) return;
    this._doorOpen = 0;
    this.set.stairDoor.setOpen(0);
    audio.play('doorBurst', { intensity: 0.4, pitch: 0.7 });
    this.phase = 'door';
    this._door = { t: 0, strength: 1, nextBuck: DOOR.buck.first, warn: false, answered: false, buckAt: -1, pushAcc: 0, pushT: 0, bang: 0, said: 0, held: false };
    this._lowerTo = 0.04;
    this._hand(true);
    this._setShots(SHOTS.door);
    hero.setExpression?.('strain', 0.6);
    this._refreshObjectives();
    ui.toast(fill(HINTS7.door), { duration: 6 });
  }

  _updateDoor(dt) {
    const { ui, input, audio } = this.game;
    const Dr = this._door;
    const set = this.set;
    const hero = this.hero;
    if (!Dr) return;
    Dr.t += dt;
    const held = input.pointer.down;
    Dr.held = held;
    // a push of the mouse away from you (or W) is a shove
    Dr.pushT = Math.max(0, Dr.pushT - dt);
    if (Dr.pushT <= 0) Dr.pushAcc = 0;
    if (input.pointer.dy < 0) {
      Dr.pushAcc += -input.pointer.dy;
      Dr.pushT = 0.3;
    }
    const shove = held && (Dr.pushAcc >= DOOR.pushPx || input.wasPressed('forward'));
    if (shove) {
      Dr.pushAcc = 0;
      Dr.pushT = 0;
      this.player.playAction('ramDoor', { fade: 0.05, then: 'brace' });
      if (Dr.warn || Dr.buckAt >= 0) Dr.answered = true;
    }
    // hands on it: the palms flat on the door
    if (held) {
      this._world3(D.stairDoor.x + 0.2, 1.28, WALL + 0.04, this._handL);
      this._world3(D.stairDoor.x - 0.18, 1.22, WALL + 0.04, this._handR);
      hero.setHandTarget('L', this._handL, { blend: 0.2, grip: 0 });
      hero.setHandTarget('R', this._handR, { blend: 0.2, grip: 0 });
      Dr.strength = Math.min(1, Dr.strength + DOOR.recover * dt);
    } else {
      hero.setHandTarget('L', null, { blend: 0.2 });
      hero.setHandTarget('R', null, { blend: 0.2 });
      Dr.strength = Math.max(0, Dr.strength - DOOR.loose * dt);
      this._doorOpen = Math.max(this._doorOpen, 0.04 * (1 - Dr.strength));
    }
    // the bucks: warned by a rumble from below, then the water throws itself at it
    Dr.nextBuck -= dt;
    if (!Dr.warn && Dr.nextBuck <= DOOR.buck.warn) {
      Dr.warn = true;
      Dr.answered = false;
      audio.play('groan', { intensity: 0.6, pitch: 0.6 });
      set.stairDoor.leak(0.5);
    }
    if (Dr.nextBuck <= 0 && Dr.buckAt < 0) {
      Dr.buckAt = 0;
      set.stairDoor.buck(Dr.answered ? 0.5 : 1.4);
      audio.play('doorThump', { intensity: 1 });
    }
    if (Dr.buckAt >= 0) {
      Dr.buckAt += dt;
      if (Dr.buckAt > 0.28) {
        if (!Dr.answered) {
          // late: it comes open a crack, the water spurts out round it, it hurts
          this._slips++;
          Dr.strength = Math.max(0, Dr.strength - DOOR.late);
          this._hurt(DOOR.lateHurt, 'door');
          audio.play('waterSurge', { intensity: 0.6 });
          this._doorOpen = 0.12;
          hero.setExpression?.('pain', 0.8);
          this._after(0.8, () => this.phase === 'door' && hero.setExpression?.('strain', 0.6));
          if (this._once('late')) ui.toast(fill('Late! Push the mouse AWAY the moment it bucks.'), { duration: 3, tone: 'warn' });
        }
        Dr.buckAt = -1;
        Dr.warn = false;
        Dr.nextBuck = DOOR.buck.every;
        set.stairDoor.leak(0.25 + 0.5 * (1 - Dr.strength));
      }
    }
    this._doorOpen = damp(this._doorOpen, 0, 2.5, dt);
    set.stairDoor.setOpen(this._doorOpen);
    // the boat goes down the ship's side while it lasts
    const k = clamp(Dr.t / DOOR.seconds);
    this._lowerTo = Math.max(0.04, k * this._lowerMax());
    // the last seconds: fists on the other side, and the key offered that must not be pressed
    const banging = Dr.t > DOOR.seconds - DOOR.banging;
    if (banging) {
      Dr.bang -= dt;
      if (Dr.bang <= 0) {
        Dr.bang = 0.55 + 0.25 * Math.random();
        audio.play('doorKnock', { intensity: 1 });
        set.stairDoor.buck(0.25);
      }
      Dr.said -= dt;
      if (Dr.said <= 0) {
        Dr.said = 3.2;
        const n = (Dr.n = (Dr.n || 0) + 1);
        this._say(n === 1 ? LINES7.open1 : n === 2 ? LINES7.open2 : LINES7.open3, 2.2, true, VOICE);
        hero.setExpression?.('pain', 0.9);
      }
      ui.showPrompt('Open the door', { key: 'F' });
      if (input.wasPressed('interact')) {
        input.consume('interact');
        this._opened();
        return;
      }
    }
    if (Dr.strength <= 0) {
      this._swamped('door');
      return;
    }
    if (Dr.t >= DOOR.seconds) {
      this._awaySequence();
      return;
    }
    this._cursor = held ? 'grip' : 'open';
    const warnK = Dr.warn ? clamp(Dr.nextBuck / DOOR.buck.warn, 0, 1) : 1;
    this._project(D.stairDoor.x, 1.25, WALL + 0.05, _px);
    ui.setRing(Dr.warn && _px.onScreen ? _px : null, warnK, { label: 'Push', state: Dr.answered ? 'go' : '' });
    ui.showMash({
      label: banging ? "Hold it. Don't open it." : 'Hold the door',
      progress: Dr.strength,
      stage: 0,
      stages: 1,
      keys: banging
        ? [{ key: 'Mouse', state: 'hold' }, { key: 'F', state: 'forbidden' }] // prettier-ignore
        : [{ key: 'Mouse', state: held ? 'hold' : 'next' }, { key: 'W', state: Dr.warn ? 'next' : 'idle' }], // prettier-ignore
      hint: banging ? HINTS7.dont : !held ? 'Hold the MOUSE button: both hands on it' : Dr.warn ? 'It is coming: push the mouse AWAY!' : 'Hold it shut. The boat is going down...',
    });
  }

  /** The keel at the sea: how far down she may be lowered (as a share of her drop). */
  _lowerMax() {
    // the deck-local height of the sea under her middle: the room's matrix tells
    this.room.updateMatrixWorld(true);
    _a.set(BOATL.cx, 0, BOATL.z);
    this.room.localToWorld(_a);
    // her keel 0.25 m into the water: its deck-local height then is -0.25 - (the deck's height over the sea there)
    return clamp((BOATL.keelY + 0.25 + _a.y) / this.set.boat.drop, 0, 1);
  }

  /** F: the door opened on Pell, and the sea with him: the stairwell pours out and over the boat on her falls. */
  _opened() {
    const { ui, audio } = this.game;
    this.task = null;
    ui.hideMash();
    ui.showPrompt(null);
    ui.setRing(null);
    this._hand(false);
    this._lost = 'opened';
    this.player.playAction('tryDoor', { fade: 0.1 });
    this._after(0.5, () => {
      if (this._disposed) return;
      this.set.stairDoor.burst();
      audio.play('doorBurst', { intensity: 1 });
      audio.play('waterSurge', { intensity: 1 });
      this.player.playAction('knockdown', { fade: 0.05 });
      this._after(1.6, () => this._die());
    });
    this.phase = 'away';
  }

  /** The door went while the boat was still on her falls: the sea takes her. */
  _swamped(why) {
    const { ui, audio } = this.game;
    this.task = null;
    ui.hideMash();
    ui.showPrompt(null);
    ui.setRing(null);
    this._hand(false);
    this._lost = why;
    this.set.stairDoor.burst();
    audio.play('doorBurst', { intensity: 1 });
    audio.play('waterSurge', { intensity: 1 });
    this.player.playAction('knockdown', { fade: 0.05 });
    this._die();
  }

  // ------------------------------------------------------------------------------------------- beat 6: away (film)

  /**
   * "Boat's away!" The banging has stopped. Then the door goes; Ward is thrown off it; Pell's lantern comes out on the
   * water, still alight; the bow goes under and the sea comes over the forward rail.
   */
  async _awaySequence() {
    const { ui, audio } = this.game;
    const p = this.player;
    const set = this.set;
    this.phase = 'away';
    this.task = null;
    ui.hideMash();
    ui.showPrompt(null);
    ui.setRing(null);
    this._hand(false);
    this.hero.setHandTarget('L', null, { blend: 0.2 });
    this.hero.setHandTarget('R', null, { blend: 0.2 });
    ui.flashObjective('door');
    audio.play('objective');
    this._lowerTo = this._lowerMax();
    this._line(LINES7.away, 1.8, OFFICER, null);
    this._castOff();
    this._cinema(true);
    await this._wait(2.0);
    if (!this._still('away')) return;
    this.hero.setExpression?.('fear', 0.7);
    await this._wait(1.0);
    if (!this._still('away')) return;
    // the door goes
    this._setShots(SHOTS.burst);
    set.stairDoor.burst();
    audio.play('doorBurst', { intensity: 1 });
    audio.play('waterSurge', { intensity: 1 });
    p.playAction('knockdown', { fade: 0.05 });
    p.walkTo(A.doorStand.x - 1.1, -1.0, { speed: 2.6, heading: AFT });
    this.hero.setExpression?.('pain', 0.8);
    this._lanternAt = 'afloat';
    this._lantern.x = D.stairDoor.x;
    this._lantern.z = WALL + 0.25;
    this._lantern.y = 0.2;
    set.lights.setPower(0.3);
    await this._wait(1.8);
    if (!this._still('away')) return;
    this._setShots(SHOTS.lantern);
    await this._wait(1.4);
    if (!this._still('away')) return;
    this._line(LINES7.lantern, 1.8, null, this.hero, 'pain', 0.6);
    await this._wait(2.0);
    if (!this._still('away')) return;
    // the bow goes under: the sea comes over the forward rail and up the deck
    this._setShots(SHOTS.sea);
    this._sink = 0;
    this._holdSea = false;
    this.trimDeg = RUN.trim;
    this._lurchNow(1.2);
    audio.play('waterSurge', { intensity: 1, pitch: 0.7 });
    await this._wait(2.2);
    if (!this._still('away')) return;
    this._setBeat('run');
    saveCheckpoint('run', this.health.value);
    this._cinema(false);
    this._endShots(0.8);
    this.cam.yaw = AFT;
    this.hero.setExpression?.(null);
    this._line(LINES7.aft, 1.8, null, this.hero, 'fear', 0.5);
    ui.toast(fill(HINTS7.run), { duration: 4.5, tone: 'warn' });
    this._release();
  }

  /** Her falls let go: she is on the sea, and pulls away from the ship (out of the deck's frame into the world). */
  _castOff() {
    const set = this.set;
    if (this._boatFree) return;
    this._boatFree = true;
    set.falls.castOff();
    const boat = set.boat;
    boat.setTilt(0);
    const g = boat.group;
    g.updateMatrixWorld(true);
    // where her hang point (the after hook) is in the world, and which way she heads
    boat.hang.getWorldPosition(_a);
    boat.hang.getWorldQuaternion(_q);
    const e = new THREE.Euler().setFromQuaternion(_q, 'YXZ');
    const M = new THREE.Matrix4().copy(g.matrixWorld);
    g.removeFromParent();
    this.scene.add(g);
    M.decompose(g.position, g.quaternion, g.scale);
    this._boatSea = { t: 0, x: _a.x, z: _a.z, y0: _a.y, yaw: e.y, m: new THREE.Matrix4(), inv: new THREE.Matrix4() };
    // the officer went down with her (he lowered her and dropped in as she went); the man off the after deck was
    // already in her: nobody of them is left on the deck
    // (boarding at the chapter's end, the officer stays at the falls with Pell: only the man goes with them)
    (this._boarding ? [null, this.seaman] : [this.officer, this.seaman]).forEach((h, i) => {
      if (!h) return;
      h.setHandTarget('L', null, { blend: 0 });
      h.setHandTarget('R', null, { blend: 0 });
      h.group.removeFromParent();
      boat.hull.add(h.group);
      h.group.position.set(i ? -1.5 : 2.65, 0.6 - 0.36, i ? 0.35 : -0.35);
      h.group.rotation.set(0, i ? Math.PI / 2 : -Math.PI / 2, 0);
      h.play(this._clip(h, 'crouch', 'idle'), { fade: 0 });
      h.group.visible = true;
    });
    this._crew = 'away';
  }

  _reattachBoat() {
    const g = this.set.boat.group;
    g.removeFromParent();
    this.set.group.add(g);
    g.position.set(0, 0, 0);
    g.quaternion.identity();
    this._boatFree = false;
    this._boatSea = null;
    for (const f of this.set.falls.boat) f.free = false;
  }

  // ------------------------------------------------------------------------------------------- beat 6: the run

  /**
   * The funnel goes: a cut to it (from the deck, looking up past the roof's edge) as it breaks off at its foot and comes
   * down forward over the deckhouse, in slow motion; back to the run as it strikes. (The sea does not come on while
   * the picture is away from the player: the run's clock is stopped for the insert.)
   */
  async _funnelGoes() {
    const { audio } = this.game;
    const p = this.player;
    this._funnelGone = true;
    this.set.funnel.fall();
    audio.play('groan', { intensity: 1, pitch: 0.5 });
    audio.play('creak', { intensity: 1, pitch: 0.4 });
    this._line(LINES7.funnel, 1.4, SEAMAN, null);
    this._take('scene');
    p.inputEnabled = false;
    this._cinema(true);
    this._setShots(SHOTS.funnel);
    this._slowTo = 0.6;
    this.hero.setExpression?.('fear', 0.9);
    await this._wait(2.0);
    if (!this._still('scene')) return;
    this._slowTo = 1;
    this._cinema(false);
    this._endShots(0.6);
    this.cam.yaw = AFT;
    this.hero.setExpression?.(null);
    this._release();
  }

  _funnelDown() {
    const { audio } = this.game;
    const set = this.set;
    audio.play('impact', { intensity: 1, pitch: 0.5 });
    audio.play('hammer', { intensity: 1, pitch: 0.4 });
    this._lurchNow(1);
    set.funnel.top(_a);
    set.crash(_a.x, _a.y, _a.z, 1.6);
    set.crash(-4.5 + 6, 3, -6.5, 1.0);
  }

  /** A parted stay lashing across the deck: whoever it catches goes down. */
  _stayHits() {
    const set = this.set;
    const p = this.player.position;
    if (this._hitT > 0 || this._knocked > 0) return;
    set.funnel.stays.forEach((s, i) => {
      if (!s.parted || s.lash > 1.05 || s.lash < 0.15) return;
      if (Math.abs(p.x - s.eye.x) > 1.0) return;
      // the wire's lower half sweeps the deck
      for (let k = 0.3; k <= 1; k += 0.1) {
        set.funnel.stayAt(i, k, _a);
        if (Math.abs(_a.x - p.x) < 0.5 && Math.abs(_a.z - p.z) < 0.5 && _a.y > 0.1 && _a.y < 1.8) {
          this._hitT = 1.6;
          this._slips++;
          this._hurt(RUN.hurt, 'stay');
          this.game.audio.play('impact', { intensity: 0.7, pitch: 1.6 });
          this._knockDown(1.4);
          return;
        }
      }
    });
  }

  _looseGoes() {
    const { audio } = this.game;
    this._looseGone = true;
    this.set.loose.release();
    audio.play('scrape', { intensity: 1, pitch: 0.6 });
    audio.play('hammer', { intensity: 0.6, pitch: 1.6 });
    this._line(LINES7.look, 1.2, SEAMAN, null);
  }

  _looseLands() {
    const L = this.set.loose;
    const p = this.player.position;
    this.game.audio.play('impact', { intensity: 1, pitch: 0.65 });
    this.set.crash(L.x, 0.2, L.z, 0.8);
    this._lurchNow(0.6);
    // under it as it came down: crushed
    if (PLAYING.has(this.phase) && Math.abs(p.x - L.x) < L.halfLen + 0.1 && Math.abs(p.z - L.z) < L.halfBeam + 0.15) {
      this._hurt(RUN.crush, 'crushed');
      this._lost = this.health.value <= RUN.crush ? 'crushed' : this._lost;
      this._knockDown(1.0);
    }
  }

  /** The collapsible sliding down its lane: whoever is in its way is knocked down the deck. */
  _looseHits() {
    const L = this.set.loose;
    const p = this.player.position;
    if (L.state !== 'slide' || this._hitT > 0) return;
    if (Math.abs(p.x - L.x) < L.halfLen + 0.25 && Math.abs(p.z - L.z) < L.halfBeam + 0.28) {
      this._hitT = 2;
      this._slips++;
      this._hurt(RUN.hurt + 4, 'boat');
      this.game.audio.play('impact', { intensity: 0.9 });
      this._knockDown(2.2);
      p.z = Math.max(p.z, L.z + L.halfBeam + 0.3);
    }
  }

  /** Where the collapsible fetches up: the first thing in its lane forward of it (the locker). */
  _looseStop() {
    return PROPS.locker.x0;
  }

  // ------------------------------------------------------------------------------------------- beat 6: the rail

  _catchStart() {
    const { ui } = this.game;
    const p = this.player;
    this._take('catch');
    this._setBeat('rail');
    this._catch = { t: 0, x0: p.position.x, z: END7.railZ }; // (he lunges for the rail beside the ensign staff)
    p.playAction(this._clip(this.hero, 'wireReach', 'idle'), { loop: true, fade: 0.15 });
    this.hero.setAct(1);
    this.hero.setExpression?.('effort', 1);
    this._hand(true);
    this._refreshObjectives();
    if (this._once('railHint')) ui.toast(fill(HINTS7.rail), { duration: 3 });
  }

  _updateCatch(dt) {
    const { ui, input, audio } = this.game;
    const C = this._catch;
    const p = this.player;
    if (!C) return;
    C.t += dt;
    // the lunge: up the last of the deck at the rail, a hand out for it
    const k = smoothstep(0, RUN.window, C.t);
    p.position.x = lerp(C.x0, D.aftX + 0.75, smoothstep(0, 0.5, C.t));
    p.position.z = damp(p.position.z, C.z, 9, dt);
    this._world3(D.aftX + 0.02, D.railH + 0.02, p.position.z - 0.12, this._handR);
    this.hero.setHandTarget('R', this._handR, { blend: 0.2, grip: 0.4 });
    const rail = { x: D.aftX + 0.02, y: D.railH, z: p.position.z };
    const onIt = this._pointerAt(rail.x, rail.y, rail.z, 90);
    const click = input.pointer.pressed > 0 && onIt <= 1.6;
    if (click || input.wasPressed('interact')) {
      input.consume('interact');
      this._caught();
      return;
    }
    if (C.t >= RUN.window) {
      // missed it: down the deck again, with the sea coming up it
      this._catch = null;
      this._slips++;
      ui.setRing(null);
      this._hurt(5, 'slide');
      audio.play('scrape', { intensity: 0.8 });
      ui.toast(fill('Missed it! CLICK the rail (or F) as you come up to it.'), { duration: 3, tone: 'warn' });
      this.hero.setHandTarget('R', null, { blend: 0.2 });
      this._hand(false);
      this.phase = 'roam';
      this._setBeat('run');
      p.clearAction({ fade: 0.1 });
      p.inputEnabled = true;
      p.jumpEnabled = true;
      this.things.enabled = true;
      this._knockDown(RUN.slide);
      return;
    }
    this._project(rail.x, rail.y, rail.z, _px);
    ui.setRing(_px.onScreen ? _px : null, 1 - k, { label: 'Click', state: '' });
    this._cursor = onIt <= 1.6 ? 'on' : 'open';
    ui.showMash({ label: 'The rail!', progress: 1 - k, stage: 0, stages: 1, keys: [{ key: 'Mouse', state: 'next' }, { key: 'F', state: 'next' }], hint: HINTS7.rail }); // prettier-ignore
  }

  // ------------------------------------------------------------------------------------------- the end (film)

  /**
   * THE CATCH (an action beat): the hand closes on the stern rail; the other comes up beside it; the deck under him
   * goes on tipping up toward the vertical and he hangs from the rail flat against it, the sea far down the deck; out
   * on the water, the boat's lantern, pulling away. Then straight on into Part 8.
   */
  _caught() {
    const { ui, audio } = this.game;
    const p = this.player;
    this.phase = 'end';
    this._catch = null;
    ui.hideMash();
    ui.setRing(null);
    ui.setMarker(null);
    this._hand(false);
    audio.play('objective');
    audio.play('gasp');
    this._cinema(true);
    this._setShots(SHOTS.caught);
    const z = END7.railZ; // (the lunge took him there: on the port side of the ensign staff, Part 8's place)
    this.hero.setHandTarget('R', null, { blend: 0.1 });
    // the ring of the hang clip on the top rail; his body down the deck behind him, face to the planks
    this.hero.play(this._clip(this.hero, 'hang', 'tread'), { fade: 0.25 });
    this.hero.setExpression?.('strain', 1);
    this._rigTo(D.aftX + 0.04, D.railH + 0.01, z, AFT);
    this._end = { t: 0, trim0: this.trimDeg, wl0: this.wl, z, said: false, cut: false };
    this._line(LINES7.hold, 2.2, null, this.hero, 'strain', 0.9);
  }

  _updateEnd(dt) {
    const E = this._end;
    const hero = this.hero;
    if (!E || this._disposed) return;
    E.t += dt;
    const k = smoothstep(0, END7.seconds, E.t);
    E.k = k;
    this.trimDeg = lerp(E.trim0, END7.trim, k);
    // (the stern rail's height over the sea eases to Part 8's, not the waterline itself: no lurch upward)
    const s0 = Math.sin(E.trim0 * DEG);
    const railY = lerp((E.wl0 + 30) * s0, END7.railY, k);
    this.wl = railY / Math.sin(this.trimDeg * DEG) - 30;
    // his body hangs down the deck below the rail, the feet braced on the planking (alone: the others went in the boat)
    hero.setAim(0, lerp(-56, END7.aim, k));
    hero.setAct(0.25 + 0.15 * Math.sin(E.t * 2.2));
    if (E.t > 3.0 && !E.cut) {
      E.cut = true;
      this._setShots(SHOTS.away);
    }
    if (E.t > END7.seconds + 1.0 && this.phase === 'end') {
      this.phase = 'leaving';
      this._complete();
    }
  }

  /** The end of Part 7 and of Chapter 4 (the owner, 29 Nov: Part 8 is out of the story): the chapter's results. */
  async _complete() {
    const { ui, audio } = this.game;
    this.phase = 'leaving';
    audio.stopMusic({ fade: 2 });
    await ui.fade(1, 1.6);
    if (this._disposed) return;
    this.phase = 'complete';
    ui.showHUD(false);
    ui.setLetterbox(false, 0);
    ui.clearSubtitle();
    // (played as the short scene between the wireless room and the ice, it has no results of its own: on to Part 9)
    if (this.onNextPart) {
      this.onNextPart();
      return;
    }
    audio.play('levelComplete');
    const total = recordPart(4, 7, { time: this.time, damage: this.health.taken, cleanTasks: Math.max(0, 3 - Math.min(3, Math.floor(this._slips / 2))), tasks: 3 });
    const secs = Math.round(total.time);
    ui.showLevelComplete({
      chapter: CH.kicker,
      title: CH.title,
      hero: fill('{full}'),
      stats: [
        { label: 'Time', value: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` },
        { label: 'Damage taken', value: String(Math.round(total.damage)) },
        { label: 'Slips', value: String(this._slips) },
      ],
      nextTitle: CHAPTERS[4] ? CHAPTERS[4].title : null,
      onContinue: this.onContinue ? () => this.onContinue() : undefined,
      onReplay: () => this.onRestart?.(null),
      onMenu: () => this.onQuit?.(),
    });
  }

  // ------------------------------------------------------------------------------------------- the boat, the people

  /** The boat on her falls: her tilt, her lowering, her swing (a pendulum, kept going by the roll); then on the sea. */
  _updateBoat(dt) {
    const set = this.set;
    const boat = set.boat;
    const ease = (now, to, lambda) => (Math.abs(now - to) < 0.002 ? to : damp(now, to, lambda, dt));
    if (this._tilt !== this._tiltTo) {
      this._tilt = ease(this._tilt, this._tiltTo, this._tiltRate || 3);
      boat.setTilt(this._tilt);
    }
    if (this._lowerLin && !this._boatFree) {
      // lowered away at the pace of two men paying out: steady, easing in and out
      const L = this._lowerLin;
      if (dt > 0) L.t += dt;
      this._lower = this._lowerTo = lerp(L.from, L.to, smoothstep(0, L.T, L.t));
      boat.setLower(this._lower);
    } else if (this._lower !== this._lowerTo) {
      this._lower = ease(this._lower, this._lowerTo, this._lowerRate || 0.9);
      boat.setLower(this._lower);
    }
    if (this._boatFree) {
      // on the sea: pulling away from the ship's side, out to starboard and astern, her lantern going with her
      const S = this._boatSea;
      if (dt > 0) S.t += dt;
      const t = S.t;
      // out from the ship's side and astern of her, pulling at the oars (gathering way)
      const run = 1.5 * Math.max(0, t - 1.5);
      const yaw = S.yaw + 0.35 * smoothstep(1.5, 9, t);
      const x = S.x - 0.35 * run;
      const z = S.z + 0.94 * run + 0.5 * smoothstep(0, 1.5, t);
      const sea = this.sea.getHeightAt(x, z);
      // her hang point (the after hook, 0.3 over her keel) sits 0.05 over the sea: her keel a hand into it
      const y = lerp(S.y0, sea + 0.05, smoothstep(0, 1.5, t));
      _q.setFromEuler(new THREE.Euler(0.03 * Math.sin(this._clock * 0.9), yaw, 0.025 * Math.sin(this._clock * 1.3), 'YXZ'));
      S.m.compose(_a.set(x, y, z), _q, _b.set(1, 1, 1));
      boat.hang.updateMatrix();
      S.inv.copy(boat.hang.matrix).invert();
      S.m.multiply(S.inv);
      S.m.decompose(boat.group.position, boat.group.quaternion, boat.group.scale);
      return;
    }
    // the swing: a pendulum of her falls' length, driven a little by the roll; her gunwale knocks the deck edge
    if (dt > 0) {
      const w = (2 * Math.PI) / DROP.period;
      this._swingA = damp(this._swingA, this._swingAto, 0.5, dt);
      this._swingT += dt;
      const target = this._swingA * Math.sin(w * this._swingT);
      this._swingV += ((target - this._swing) * 9 - this._swingV * 2.2) * dt;
      this._swing += this._swingV * dt;
      const inLimit = HZ + 0.02 - (BOATL.z - BOATL.beam / 2);
      if (this._swing < inLimit) {
        if (this._swingV < -0.4 && this._lower < 0.1) {
          this.game.audio.play('impact', { intensity: 0.35, pitch: 0.9 });
          boat.jolt(0.25);
        }
        this._swing = inLimit;
        this._swingV = Math.abs(this._swingV) * 0.35;
      }
      // lowered, she hangs further out and swings less
      if (this._lower > 0.05) this._swingAto = Math.min(this._swingAto, 0.15);
    }
    boat.setSwing(this._swing);
  }

  _updateTom(dt) {
    const c = this.companion;
    const tom = this.tom;
    if (this._climb) this._climbStep(dt);
    if (this._tomStep && dt > 0) {
      const s = this._tomStep;
      s.t += dt;
      c.position.z = lerp(s.z0, s.z1, smoothstep(0, 0.35, s.t));
    }
    if (this._slide) this._slideStep(dt);
    if (this._tomOn === 'stand') {
      const p = this.player.position;
      const near = Math.hypot(c.position.x - p.x, c.position.z - p.z) < 2.4 && c.speed < 0.3;
      c.lookAt = near && !this._rig.on ? this.hero.getBonePosition('head', _b).clone() : this._rig.on ? this.hero.getBonePosition('head', _b).clone() : null;
    }
    if (this._tomOn === 'boat' && !this._boatFree) tom.setLookTarget(this.hero.getBonePosition('head', _b));
    if (!this._slide) c.update(dt);
    else {
      tom.group.position.copy(c.position);
    }
    tom.update(dt);
    // the parrot on the bow: talking when it talks
    if (this._parrotTalk > 0) {
      this._parrotTalk = Math.max(0, this._parrotTalk - dt);
      this.parrot.setTalk?.(0.5 + 0.5 * Math.sin(this._clock * 22));
    } else this.parrot.setTalk?.(0);
    this.parrot.update(dt, this._clock);
  }

  _updatePeople(dt) {
    const set = this.set;
    const pell = this.pell;
    // Pell walking (he has no controller of his own)
    const m = this._pellMove;
    if (m && dt > 0) {
      m.t = Math.min(m.d, m.t + dt);
      const k = m.t / m.d;
      pell.group.position.set(lerp(m.x0, m.x, k), 0, lerp(m.z0, m.z, k));
      if (m.t >= m.d) {
        this._pellMove = null;
        pell.setSpeed(1);
      }
    }
    // at the after fall, his hands on the hauling part above the cleat
    if (this._pellAt === 'fall' && pell.group.visible && !this._pellMove) {
      // his fists on the hauling part where it comes down the post to the cleat
      this._world3(BOATL.aft + 0.015, 0.9, DAVIT.z - 0.14, this._handL);
      this._world3(BOATL.aft + 0.015, 1.08, DAVIT.z - 0.15, this._handR);
      pell.setHandTarget('L', this._handL, { blend: 0.3, grip: 1 });
      pell.setHandTarget('R', this._handR, { blend: 0.3, grip: 1 });
    } else if (this._pellAt !== 'fall' && this._pellAt !== 'meet') {
      pell.setHandTarget('L', null, { blend: 0.3 });
      pell.setHandTarget('R', null, { blend: 0.3 });
    }
    if (pell.group.visible) pell.update(dt);
    // the lantern: by the stair door; in Pell's hand; below with him; afloat on the water from the door
    const lantern = set.lantern.object;
    if (this._lanternAt === 'pell' && pell.group.visible) {
      pell.getBonePosition('handL', _v);
      this.room.worldToLocal(_v);
      lantern.position.copy(_v);
      lantern.position.y -= 0.02;
      lantern.rotation.set(0, 0, 0);
      lantern.visible = true;
    } else if (this._lanternAt === 'afloat') {
      // out of the door on the rush of water and down the deck with it, then lifted and turned on the sea as it comes
      const L = this._lantern;
      const wl = Number.isFinite(this.wl) ? this.wl : D.bowX;
      const sin = Math.sin(this.trimDeg * DEG);
      if (dt > 0) {
        const afloatX = Math.min(wl + 0.4, D.bowX - 0.5);
        L.x = damp(L.x, Math.max(D.stairDoor.x + 0.3, Math.min(L.x + 1.4 * dt, afloatX)), 1.6, dt);
        L.z = damp(L.z, 0.2, 0.5, dt);
      }
      const depth = Math.max(0, (L.x - wl) * sin);
      const run = set.water.door.run || 0;
      lantern.position.set(L.x, Math.max(0.05 + 0.03 * run, depth) + 0.17 + 0.025 * Math.sin(this._clock * 2.1), L.z);
      lantern.rotation.set(0.2 * Math.sin(this._clock * 1.3), this._clock * 0.35, 0.16 * Math.sin(this._clock * 1.7));
      lantern.visible = true;
    } else if (this._lanternAt === 'hidden') lantern.visible = false;
    else {
      lantern.position.set(D.stairDoor.x - 0.8, 0.37, WALL + 0.35);
      lantern.rotation.set(0, 0, 0);
      lantern.visible = true;
    }
    this.officer.update(dt);
    this.seaman.update(dt);
  }

  /** From the run on, the officer and the seaman go aft up the deck ahead of the hero, and hold on at the stern rail. */
  _updateCrewRun(dt) {
    if (this._crew !== 'run' || !(dt > 0)) return;
    const all = [this.officer, this.seaman];
    for (let i = 0; i < all.length; i++) {
      const h = all[i];
      const g = h.group;
      const stop = D.aftX + 0.75;
      const side = i ? 0.9 : 2.2; // (to starboard of the ensign staff: Ward's place on the rail is to port of it)
      h.setHandTarget('L', null, { blend: 0.2 });
      h.setHandTarget('R', null, { blend: 0.2 });
      if (g.position.x > stop + 0.02) {
        if (h.current !== 'run') h.play('run', { fade: 0.3 });
        g.position.x = Math.max(stop, g.position.x - (3.0 + 0.3 * i) * SLOPE.uphill(this.trimDeg) * dt);
        g.position.z = damp(g.position.z, side, 1.2, dt);
        g.rotation.y = AFT;
      } else if (h.current !== 'braceWave') {
        h.play('braceWave', { fade: 0.3 });
        g.rotation.y = AFT;
      }
    }
  }

  /** The hand's ring, where the mouse is. */
  _updateCursor() {
    const { input, ui } = this.game;
    const p = input.pointer;
    if (this.phase === 'knock') return; // (the knock draws its own, with the wind-up)
    if (!p.inside) {
      ui.setCursor(null);
      return;
    }
    ui.setCursor(p, { state: this._cursor || 'open' });
  }

  // ------------------------------------------------------------------------------------------- debug

  _winTask() {
    if (this.phase === 'arm' && this._arm) {
      this._arm.s = ARM.kneelAt;
      return true;
    }
    if (this.phase === 'hold' && this._hold) {
      this._hold.reach = 1;
      this._hold.lift = 1;
      this.player.teleport(HOLD.x, HOLD.z1, 0);
      this.companion.position.set(HOLD.x, HOLD.lift, HOLD.z1 + HOLD.reach1);
      this._swing = DROP.window - 0.08;
      this._swingV = -0.2;
      this._dropStart();
      return true;
    }
    if (this.phase === 'door' && this._door) {
      this._door.t = DOOR.seconds;
      return true;
    }
    if (!this.task) return false;
    this.task.win();
    return true;
  }

  _info() {
    const p = this.player.position;
    return {
      phase: this.phase,
      beat: this.beat,
      time: this.time,
      x: p.x,
      z: p.z,
      y: this._rig.on ? this._rig.y : p.y,
      health: this.health.value,
      wl: this.wl,
      trimDeg: this.trimDeg,
      rollDeg: this.rollDeg,
      height: this.height,
      depth: this.player.waterDepth,
      task: this.task ? this.task.progress : 0,
      tilt: this._tilt,
      swing: this._swing,
      lower: this._lower,
      boatFree: this._boatFree,
      jam: this._jamK,
      arm: this._arm ? { s: this._arm.s, b: this._arm.b } : null,
      hold: this._hold ? { state: this._hold.state, u: this._hold.u, arms: this._hold.arms } : null,
      door: this._door ? { t: this._door.t, strength: this._door.strength, warn: this._door.warn } : null,
      doorBurst: this.set.stairDoor.burstOpen,
      tomOn: this._tomOn,
      pell: this._pellAt,
      lantern: this._lanternAt,
      funnel: this.set.funnel.angle,
      loose: this.set.loose.state,
      rig: this._rig.on,
      sink: this._sink,
      slips: this._slips,
    };
  }

  /** debug.skipTo: put the world at the start of a beat (tests must not depend on walking or fast fingers). */
  _skipTo(beat) {
    if (!BEATS7.includes(beat) || this.phase === 'complete' || this.phase === 'dead') return false;
    const { ui } = this.game;
    ui.hideMash();
    ui.showPrompt(null);
    ui.setMarker(null);
    ui.setRing(null);
    ui.setSpots(null);
    ui.setLetterbox(false, 0);
    ui.showHUD(true);
    ui.showControls(true);
    this._freed = null;
    this._drop = null;
    this._world(beat === 'pell' ? 'deck' : beat);
    this._beginPlay();
    this._boarding = false;
    if (beat === 'pell') {
      this.player.teleport(CHAIRS7.meet - 0.2, 0.4, AFT);
      this.companion.teleport(CHAIRS7.meet + 0.6, 0.9, AFT);
      this._pellSequence();
    } else if (beat === 'start') this._startBeat();
    else if (beat === 'board') this._boardSequence();
    return true;
  }

  /** (tests, stills) the boy straight on to the hero's back. */
  _mountBackNow() {
    this.tom.group.removeFromParent();
    this.tom.play(this._clip(this.tom, 'piggyback', 'idle'), { fade: 0 });
    this._mountBack();
  }

  dispose() {
    if (this._disposed) return;
    super.dispose();
    const { audio } = this.game;
    audio.stopLoop('panic', { fade: 0.4 });
    this._offStep?.();
    this._offBlur?.();
    this.player.dispose();
    this.cam.dispose();
    this.companion.dispose();
    this.glow.removeFromParent();
    this.glow.dispose();
    for (const m of this._chalk) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    this._chalkMat.dispose();
    this.parrot.flight.removeFromParent();
    this.parrot.group.removeFromParent();
    this.parrot.dispose();
    if (this._boatFree) this._reattachBoat();
    for (const h of [this.tom, this.pell, this.officer, this.seaman, this.hero]) {
      h.group.removeFromParent();
      h.dispose();
    }
    this.set.dispose();
    this.sea.dispose();
  }
}

/** The length of the davit's arm from its root to its head (m). */
function armLen() {
  return Math.hypot(DAVIT.headZ - DAVIT.rootZ, DAVIT.headY - DAVIT.rootY);
}

void GAP;
void LOOSE;
