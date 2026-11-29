// RETIRED (28 Nov 2026). The owner played the swim and said: "I don't want that because it's so hard and the
// graphics isn't good too." Part 5 is Level5Boat.js now (the wardrobe boat). Nothing imports this file, and it no
// longer loads: script5.js was rewritten and the names imported below are gone. Kept as a record of the dive (the
// swimmer itself, level/Diver.js, still works and is meant for Part 8's plunge).
// =====================================================================================================
// Level5Dive - Part 5, "The Drowned Deck" (the first part of chapter 3, "The Message"): the A deck passage runs
// downhill into black water with a live cable spitting into it; the fuse board; the wade in with the boy; and the
// swim, under the deck head and then under water, from air to air, the boy on the hero's belt.
// (Written on 28 Nov 2026 in place of "The Fire": see script5.js for why.)
//
// CONTRACT (used by states/Level5State.js and the tests):
//   new Level5Dive(game)
//   async build()                     the set, the hero, Tom and his torch, the swimmer, the camera
//   scene, camera
//   start({ checkpoint, carry })      begin the part, or take it up again at 'wade' | 'galley'
//   update(dt)
//   phase: 'intro' | 'roam' | 'shock' | 'fuses' | 'belt' | 'swim' | 'haul' | 'surface' | 'leaving' | 'complete' | 'dead'
//   beat: one of script5.js BEATS5
//   time: number                      seconds of gameplay so far
//   onRestart(checkpoint | null), onQuit, onNextPart     set by the state. onNextPart: the chapter runs straight on
//   room, set, hero, player, diver, cam, tom (Humanoid), companion, torch     the pieces, for the tests
//   health, things, task
//   line                              where the sea meets the passage floor (x): the clock of the part
//   air: { ward, tom }                the two breaths, 0..1
//   swimming: boolean                 the Diver has the hero (else the PlayerController)
//   under: boolean                    the lens is under water
//   debug: { info(), teleport(x, z, heading), swimTo(x, y, z, yaw), skipTo(beat), winTask(), setLine(x | null),
//            setAir(ward, tom), point(x, y, z), screen(what) }
//   dispose()
// Objective ids in the HUD list: 'cable', 'wade', 'wardrobe', 'stairs', 'door'.
//
// HOW IT RUNS (docs/story.md, Part 5; data in script5.js). All positions are PASSAGE-LOCAL (config DROWNED: +X = the
// bow = downhill, +Z starboard; the floor flat at y = 0, the deck head at 2.4). The room root is tilted, so the sea
// is a sloping plane here: set.water.levelAt(x) above the floor.
//   intro      the passage, the sign, the water, the cable
//   roam       on foot: dry, then wading. Into the water while the cable is live = a shock.
//   fuses      FuseTask at the board, in a close shot of it: the mouse throws the switches
//   belt       the boy takes the hero's belt, the torch goes under the lifebelt's strap
//   swim       level/Diver.js has the hero: at the surface while there is a gap under the deck head, then under
//              water from one pocket of air to the next. Two breaths; the boy's is the shorter.
//   haul       GripTask under water: the wardrobe across the doorway
//   surface    up in the stair well; then on foot again on the deck above, to the door marked WIRELESS
// THE WATER NEVER WAITS: its edge creeps aft along the passage the whole time (SEA).
// =====================================================================================================

import * as THREE from 'three';
import { CAMERA, CHAPTERS, DROWNED, PARTS } from '../config.js';
import { applyAttitude } from '../core/attitude.js';
import { DEG, clamp, damp, mulberry32, smoothstep } from '../core/mathx.js';
import { fill, getProfile } from '../core/profile.js';
import { getFlag, recordPart, retryHealth, saveCheckpoint, setFlag } from '../core/progress.js';
import { DrownedDeck } from '../world/drowned/DrownedDeck.js';
import { Humanoid } from '../characters/Humanoid.js';
import { GASP, HAUL as HAUL_POSE } from '../characters/clips.js';
import { PlayerController } from '../player/PlayerController.js';
import { ThirdPersonCamera } from '../player/ThirdPersonCamera.js';
import { FuseTask, GripTask, readInput } from '../tasks/index.js';
import { PartBase } from './PartBase.js';
import { Companion } from './Companion.js';
import { Diver } from './Diver.js';
import { Torch } from './Torch.js';
import { BEATS5, BREATH, CABLE, DEPTH, FUSES, GAME_OVER5, HINTS5, LINES5, OBJECTIVES5, SEA, SWIM, TOM, WARDROBE } from './script5.js';

const CH = CHAPTERS[2]; // chapter 3
const PART = PARTS[4]; // part 5
const D = DROWNED;
const PLAYING = new Set(['roam', 'shock', 'fuses', 'belt', 'swim', 'haul', 'surface']);
const PAUSABLE = new Set([...PLAYING, 'intro']);
const MUSIC = { passage: 0.3, fuses: 0.45, wade: 0.5, gap: 0.65, under: 0.9, galley: 1, stairs: 0.9, door: 0.4 };
const at = (beat) => BEATS5.indexOf(beat);
const BOW = Math.PI / 2; // heading forward, downhill (+X)
const AFT = -Math.PI / 2;
const TAN = Math.tan(D.trimDeg * DEG);
const HEAD = D.height; // the deck head
const UPPER = D.stairs.rise; // the floor of the deck above
const GAP_MIN = 0.12; // the least room over the water that can be breathed in
const WELL = D.well;
const WELL_X = (WELL.x0 + WELL.x1) / 2;
const HOOD = D.galley.hood;
const STAIR_X = (D.stairs.x0 + D.stairs.x1) / 2; // the middle of the stair (its well is to port of the passage)
const LAND_X = D.stairs.x1 - 0.7; // where the two stand on the deck above, by the head of the stair
const TORCH = { lit: 9, dark: 22, dive: 30, board: [2.2, 5] }; // the torch's strength: lamps alight, lamps out, under water; held on the fuse board a metre off (lamps alight, out)
// The fuse board's close shot: square on, a little aft of its middle (the hero stands at its forward end, an arm
// reaching in), far enough off for the twelve switches, their labels and the card, and aimed low so that all of it
// sits in the upper two thirds of the picture, clear of the words and the meter at the bottom.
const BOARD = { fov: 40, dist: 1.32, aft: 0.25, low: 0.2, stand: { x: D.fuse.x + 0.82, z: -D.halfZ + 0.45, ry: Math.PI + 0.45 }, reach: 0.52, tom: { x: D.fuse.x - 0.8, z: -0.3, ry: Math.PI - 0.5 } };
const GLOW = { under: 2.2, dark: 0.8, faces: 1.6 }; // the light that goes with the two of them: under water; above it with the lamps out; on their faces as they come up
const WET = 1.45; // the wet line once they have been under: everything below the chin
// where the hero hangs to haul the wardrobe: aft of the place on its aft face that the hands take (the set keeps a
// diver half a metre aft of it clear of the wardrobe), the hands one above the other as the `haulUnder` pose has them
const HAUL = { back: HAUL_POSE.start[0][2] + 0.04, up: (HAUL_POSE.start[0][1] - HAUL_POSE.start[1][1]) / 2 };
const SWIM_EYE = { above: 1.25, under: 0.85, close: 1.9 }; // the chase camera's pivot over the swimmer's "feet"; its arm under water

const INTRO_SHOTS = [
  // the sign on the port wall, the arrow forward
  { start: 0, end: 3.4, from: { pos: [1.75, 1.6, 0.8], look: [2.3, 1.55, -1.3] }, to: { pos: [1.95, 1.6, 0.7], look: [2.5, 1.55, -1.3] } },
  // and forward: the lamps, and the passage running down into the water
  { start: 3.4, end: 6.6, from: { pos: [2.3, 1.62, -0.25], look: [9, 0.7, 0.25] }, to: { pos: [3.0, 1.55, -0.15], look: [9, 0.55, 0.3] } },
  // low at the water's edge: the cable spitting on to it
  { start: 6.6, end: 30, from: { pos: [4.6, 0.55, -0.75], look: [D.cable.x, 1.0, D.cable.z] }, to: { pos: [5.0, 0.5, -0.6], look: [D.cable.x, 0.9, D.cable.z] } },
];

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _px = { x: 0, y: 0, onScreen: false };
const _keys = { forward: false, back: false, left: false, right: false, up: false, down: false };
const NO_KEYS = Object.freeze({ forward: false, back: false, left: false, right: false, up: false, down: false });

export class Level5Dive extends PartBase {
  constructor(game) {
    super(game);
    this.PLAYING = PLAYING;
    this.PAUSABLE = PAUSABLE;
    this.scene.background = new THREE.Color(0x05080a);
    this.beat = 'passage';
    this.line = SEA.start;
    this.air = { ward: 1, tom: 1 };
    this.swimming = false;
    this.under = false;
    this.fuseTask = new FuseTask(FUSES);
    this.haulTask = new GripTask(WARDROBE.grip);

    this._lost = 'air';
    this._heldLine = null;
    this._rng = mulberry32(5105);
    this._upper = false; // on the deck above
    this._tomWhere = 'follow'; // 'follow' | 'stand' (a hand on the belt, on his feet) | 'belt' | 'side' (beside the hero at a surface)
    this._torchWho = 'tom'; // who has the torch: 'tom' | 'hero'
    this._record = false; // the lounge gramophone is playing
    this._cableDead = false;
    this._shockIn = 0;
    this._pick = null; // the switch under the cursor
    this._cursorState = 'open';
    this._cursorLabel = '';
    this._reachT = 0; // seconds the hero's hand stays on a switch
    this._reachX = D.fuse.x; // ...and where along the board that switch is
    this._reachW = new THREE.Vector3();
    this._fusePts = []; // [{ id, label, x, y, z }] passage-local
    this._board = { on: false, fresh: true, pos: new THREE.Vector3(), look: new THREE.Vector3(), aim: new THREE.Vector3() };
    this._tomOut = 0; // seconds Tom has had no air
    this._tugIn = 0;
    this._bubbleIn = 0;
    this._fright = 0;
    this._sawDummies = false;
    this._side = 0; // 0 Tom on the belt .. 1 beside the hero at a surface (eased)
    this._hang = 0; // seconds the hero has hung in air
    this._visited = {}; // pockets breathed in
    this._tapIn = 0;
    this._doorTo = 0;
    this._handL = new THREE.Vector3();
    this._handR = new THREE.Vector3();
    this._tomL = new THREE.Vector3();
    this._tomR = new THREE.Vector3();
    this._surfT = 0; // seconds since the two came up in the stair well
    this._surfaceShots = null;
    this._effort = 0; // how hard the hero is hauling (eased)
    this._gaspIn = 0;
    this._soaked = false; // the hero has been under
    this._stairZ = -D.halfZ - D.wall - D.stairs.halfZ; // the middle of the stair's well (taken from the set in build())

    this.debug = {
      teleport: (x, z, heading) => {
        if (this.swimming) this._toWalk(x, z, heading);
        else this.player.teleport(x, z, heading);
        this.cam.snap();
      },
      swimTo: (x, y, z, yaw = BOW) => {
        if (!this.swimming) this._toSwim(x, y, z, yaw);
        else this.diver.place(x, y, z, yaw);
        this._beltOn();
        this.phase = 'swim';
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
      setAir: (ward, tom) => {
        if (Number.isFinite(ward)) this.air.ward = clamp(ward);
        if (Number.isFinite(tom)) this.air.tom = clamp(tom);
      },
      point: (x, y, z) => {
        this._project(x, y, z, _px);
        this.game.input.simulatePointer(_px.x, _px.y);
        return { x: _px.x, y: _px.y, onScreen: _px.onScreen };
      },
      /** Where something is on the screen now ({ x, y } in CSS px): 'fuse:7' (a switch) | 'wardrobe' (its edge). */
      screen: (what) => {
        if (String(what).startsWith('fuse:')) {
          const f = this._fusePts.find((q) => q.id === Number(String(what).slice(5)));
          if (f) _a.set(f.x, f.y, f.z);
        } else this._local(this.set.wardrobe.anchor, _a);
        this._project(_a.x, _a.y, _a.z, _px);
        return { x: _px.x, y: _px.y, onScreen: _px.onScreen };
      },
      info: () => {
        const d = this.diver;
        const p = this.swimming ? d.position : this.player.position;
        return {
          phase: this.phase,
          beat: this.beat,
          time: this.time,
          x: p.x,
          y: p.y,
          z: p.z,
          heading: this.swimming ? d.yaw : this.player.heading,
          task: this.task ? this.task.progress : 0,
          health: this.health.value,
          line: this.line,
          depth: this.set.water.levelAt(p.x),
          swimming: this.swimming,
          under: this.under,
          inAir: this.swimming ? d.inAir : true,
          air: { ward: this.air.ward, tom: this.air.tom },
          cable: this.set.cable.live,
          fuses: this.fuseTask.done,
          wardrobe: this.set.wardrobe.shift,
          record: this._record,
          upper: this._upper,
          tomWhere: this._tomWhere,
          tom: { x: this.companion.position.x, y: this.companion.position.y, z: this.companion.position.z },
        };
      },
    };
  }

  get setGroup() {
    return this.set.group;
  }

  get gameOver() {
    return { title: 'Lost with the Meridian', reason: GAME_OVER5[this._lost] || GAME_OVER5.air };
  }

  async build() {
    const game = this.game;
    this.room = new THREE.Group();
    this.room.name = 'RoomRoot';
    this.scene.add(this.room);
    this.set = new DrownedDeck(game);
    this.room.add(this.set.group);
    const air = this.set.atmosphere;
    const wet = air.underwater || { fog: { color: 0x062018, density: 0.3 } };
    this._fogAir = new THREE.FogExp2(air.fog.color, air.fog.density);
    this._fogWater = new THREE.FogExp2(wet.fog.color, wet.fog.density);
    this._bgAir = new THREE.Color(air.background);
    this._bgWater = new THREE.Color(wet.background ?? wet.fog.color);
    this.scene.fog = this._fogAir;
    this.scene.background = this._bgAir.clone();
    applyAttitude(this.room, D.listDeg * DEG, D.trimDeg * DEG);

    // the switches of the fuse board, as points of the passage
    this.room.updateMatrixWorld(true);
    for (const s of this.set.fuses.switches) {
      this._local(s.anchor, _a);
      this._fusePts.push({ id: s.id, label: s.label, x: _a.x, y: _a.y, z: _a.z });
    }

    // (the stair and the deck above are in a well of their own, to port: nothing of them stands over the passage)
    const ground = (x, z) => this.set.floorAt(x, z);
    this.hero = new Humanoid({ preset: 'hero', female: getProfile().gender === 'f' });
    this.hero.setLifebelt(true);
    this.hero.setWet(1);
    this.hero.setWetLevel(1.3);
    this.room.add(this.hero.group);
    this.player = new PlayerController(game, { humanoid: this.hero, collision: this.set.collision });
    this.player.ground = ground;
    this.diver = new Diver({ humanoid: this.hero, resolve: (p, r) => this.set.resolveSphere(p, r), tuning: SWIM });
    this.diver.airAt = (x, y, z) => this._airAt(x, y, z);
    this.cam = new ThirdPersonCamera(game, { camera: this.camera, collision: this.set.collision, room: this.room, fadeTarget: this.hero.group, maxY: HEAD - 0.12 });
    this.cam.ceilingAt = (x, z) => this._lensCeiling(x, z);
    this.cam.floorAt = ground;
    this.cam.follow(this.player);

    this.tom = new Humanoid({ preset: 'boy' });
    this.tom.setWet?.(1);
    this.room.add(this.tom.group);
    this.companion = new Companion(game, { humanoid: this.tom, collision: this.set.collision });
    this.companion.ground = ground;
    this.companion.target = this.player;
    // (no shadow from the torch here: under the strap of a swimmer's lifebelt it would be shadowed by the swimmer's own arms)
    this.torch = new Torch({ shadows: false, intensity: TORCH.lit });
    this.torch.setOn(1, true);
    this.room.add(this.torch.group);
    // a little light of the swimmer's own, so that the two are never a black shape in black water
    this.glow = new THREE.PointLight(0xbfe6d6, 0, 4.2, 1.7);
    this.room.add(this.glow);
    this._hasBelt = this.hero.clips.includes('holdBelt'); // (this build of the figures has the dive's poses and mount)

    this._offStep = this.player.on('step', (e) => this._onStep(e));
    this._offBlur = game.events.on('blur', () => {
      if (!this._disposed && !game.paused && !game.ui.modal && PLAYING.has(this.phase)) this._pause();
    });
    const add = (id, x, z, prompt, fn, radius = 1.2) => this.things.add({ id, position: { x, z }, radius, front: false, prompt, enabled: false, onInteract: fn });
    add('board', BOARD.stand.x - 0.3, BOARD.stand.z, 'Open the fuse board', () => this._fuseStart(), 1.5);
    this._local(this.set.wardrobe.anchor, _a);
    this._haulThing = add('wardrobe', _a.x, _a.z, 'Take hold of the wardrobe', () => this._haulStart(), WARDROBE.reach);
    this._local(this.set.anchors.wirelessDoor, _a);
    this._doorAt = { x: _a.x, y: _a.y, z: _a.z };
    this._stairZ = _a.z;
    add('door', _a.x + 0.5, _a.z, 'Open the door', () => this._leaveSequence(), 0.95);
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
    if (!checkpoint) setFlag('gramophone', false);
    this._record = !!getFlag('gramophone');
    audio.playMusic(this._record ? 'waltz' : 'tension', { fade: 3, volume: this._record ? 0.55 : 1 });
    this._world(beat);
    if (checkpoint) this.health.restore(retryHealth());
    this.cam.snap();
    this._beginPlay();
    if (!checkpoint) this._introSequence();
  }

  /** A clip by name if this build of the figures has it, else the fallback. */
  _clip(figure, name, fallback) {
    return figure.clips.includes(name) ? name : fallback;
  }

  /** WORLD position of an Object3D of the set, as a passage-local point. */
  _local(object, out) {
    object.getWorldPosition(out);
    return this.set.group.worldToLocal(out);
  }

  /** Put the world in the state it has at the start of a beat. */
  _world(beat) {
    const set = this.set;
    const i = at(beat);
    const p = this.player;
    const c = this.companion;
    const hero = this.hero;
    const tom = this.tom;
    this.beat = beat;
    this.phase = 'roam';
    this.task = null;
    this._hand(false);
    this._endShots(0);
    this._boardOff(0);
    this._forget();
    this._hush();
    this.game.ui.hideMash();
    this._heldLine = null;
    this.line = { passage: SEA.start, fuses: SEA.start, wade: SEA.retry.wade, gap: 5.0, under: 4.9, galley: SEA.retry.galley, stairs: 4.6, door: 4.5 }[beat];
    set.water.setLine(this.line);
    const dead = i >= at('wade');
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
    const hauled = i >= at('galley');
    this.haulTask.reset();
    if (hauled) this.haulTask.win();
    set.wardrobe.setShift(hauled ? 1 : 0);
    set.door.setOpen(0);
    this._doorTo = 0;
    this.air.ward = 1;
    this.air.tom = 1;
    this._tomOut = 0;
    this._tugIn = 0;
    this._fright = 0;
    this._sawDummies = i >= at('galley');
    this._visited = {};
    this._side = 0;
    this._hang = 0;
    this._shockIn = 0;
    this._effort = 0;
    this._soaked = i >= at('gap');
    this._upper = beat === 'door';
    this._torchWho = i >= at('gap') && beat !== 'door' ? 'hero' : 'tom';
    this.things.setEnabled('board', !dead);
    this.things.setEnabled('wardrobe', beat === 'under');
    this.things.setEnabled('door', beat === 'door');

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
    const swimAt = { gap: [15.5, 0, BOW], under: [22.4, 0.1, BOW], galley: [WELL_X, 0, BOW], stairs: [D.galley.doorOut.x, D.halfZ - 0.4, BOW] }[beat];
    if (swimAt) {
      const [x, z, yaw] = swimAt;
      const y = beat === 'stairs' ? 1.3 : Math.min(set.water.levelAt(x), HEAD + WELL.depth) - 0.2;
      this._toSwim(x, y, z, yaw);
      this._beltOn();
      this.phase = 'swim';
    } else {
      const where = { passage: [A.start.x, A.start.z, BOW], fuses: [A.fuseStand.x, A.fuseStand.z + 0.4, BOW], wade: [this.line - 0.7, 0, BOW], door: [LAND_X, this._stairZ, AFT] }[beat];
      this._toWalk(where[0], where[1], where[2]);
      this._tomWhere = 'follow';
      if (beat === 'door') c.teleport(LAND_X + 0.55, this._stairZ - 0.25, AFT);
      else c.teleport(where[0] - 0.9, 0.35, where[2]);
      c.follow(p);
    }
    this._lens(true);
    this._applyWorld(0);
  }

  _beginPlay() {
    const { ui } = this.game;
    const p = this.player;
    p.inputEnabled = !this.swimming;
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
    if (!this._beginFrame(dt)) return;
    const { input } = this.game;
    this._applyWorld(dt);
    const ph = this.phase;
    if (ph === 'roam') this._updateRoam(dt);
    else if (ph === 'fuses') this._updateFuses(dt);
    else if (ph === 'swim') this._updateSwim(dt);
    else if (ph === 'haul') this._updateHaul(dt);
    this._updateBreath(dt);
    this._updateHealth(dt);
    if (PLAYING.has(this.phase)) {
      const short = this.swimming ? Math.max(smoothstep(0.45, 0.05, this.air.tom), smoothstep(0.35, 0, this.air.ward)) : 0;
      this._danger(dt, short * 0.9);
    }
    this._updateKeys();

    if (this.swimming) {
      let keys = NO_KEYS;
      if (this.phase === 'swim') {
        keys = _keys;
        keys.forward = input.isDown('forward');
        keys.back = input.isDown('back');
        keys.left = input.isDown('left');
        keys.right = input.isDown('right');
        keys.up = input.isDown('jump');
        keys.down = input.isDown('brace');
      }
      this.diver.ceiling = this._ceilingAt(this.diver.position.x, this.diver.position.z);
      this.diver.update(dt, keys, this.cam.getYaw());
    } else this.player.update(dt, this.cam.getYaw());
    this._updateHero(dt);
    this.hero.update(dt);
    this._updateTom(dt);
    this.set.update(dt, this._clock);
    this._updateTorch(dt);
    this.torch.update(dt, this._clock);
    this._lens(false);
    if (this._board.on && !this._shots) this._placeBoard(dt);
    else {
      const fov = CAMERA.fov;
      if (this.camera.fov !== fov) {
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
      }
      this._updateCamera(dt, this.room, this.cam);
    }
    if (this._handOn) this._updateCursor();
  }

  /** The sea's edge, the depth at the two of them, the cable's noise, the music. */
  _applyWorld(dt) {
    const { audio } = this.game;
    const set = this.set;
    const playing = PLAYING.has(this.phase);
    if (playing && dt > 0 && this._heldLine === null) this.line = Math.max(SEA.min, this.line - SEA.rate * dt);
    set.water.setLine(this.line);
    const p = this.player;
    const c = this.companion;
    const depthAt = (x, z) => Math.max(0, set.water.levelAt(x) - set.floorAt(x, z));
    p.waterDepth = this.swimming ? 0 : depthAt(p.position.x, p.position.z);
    c.waterDepth = this._tomWhere === 'follow' || this._tomWhere === 'stand' ? depthAt(c.position.x, c.position.z) : 0;
    const x = this.swimming ? this.diver.position.x : p.position.x;
    const near = 1 - smoothstep(2, 11, Math.abs(x - D.cable.x));
    audio.setLoopVolume('spark', set.cable.live * (0.25 + 0.75 * near) * (this._upper ? 0 : 1), 0.3);
    audio.setFlood(clamp(0.3 + (this.swimming ? 0.5 : p.waterDepth * 0.45)));
    audio.setMusicIntensity(MUSIC[this.beat] ?? 0.5);
    const want = this._doorTo;
    if (set.door.open !== want) set.door.setOpen(Math.abs(set.door.open - want) < 0.004 ? want : set.door.open + (want - set.door.open) * 0.07);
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
        o('cable', OBJECTIVES5.cable, 0, at('fuses'), this.phase === 'fuses' ? HINTS5.fuses : HINTS5.board),
        o('wade', i >= at('gap') ? OBJECTIVES5.air : OBJECTIVES5.wade, at('wade'), at('gap'), i >= at('gap') ? HINTS5.swim : undefined),
        o('wardrobe', OBJECTIVES5.wardrobe, at('under'), at('under'), this.phase === 'haul' ? HINTS5.haul : HINTS5.wardrobe),
        o('stairs', OBJECTIVES5.stairs, at('galley'), at('stairs'), HINTS5.air),
        { id: 'door', text: fill(OBJECTIVES5.door), done: this.phase === 'complete', active: i >= at('door') },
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

  /** Back to the player: on foot ('roam') or in the water ('swim'). */
  _free() {
    const p = this.player;
    this.phase = this.swimming ? 'swim' : 'roam';
    if (!this.swimming) {
      p.clearAction({ fade: 0.2 });
      p.inputEnabled = true;
      p.jumpEnabled = true;
    }
    this.things.enabled = true;
    this._refreshObjectives();
  }

  // --------------------------------------------------------------------------- who moves the hero: feet or water

  _toSwim(x, y, z, yaw) {
    const p = this.player;
    const cam = this.cam;
    this.swimming = true;
    p.inputEnabled = false;
    p.clearAction({ fade: 0 });
    this.hero.setGroundShadow(0, 0);
    this.diver.hold(null);
    this.diver.place(x, y, z, yaw);
    cam.floorAt = null;
    cam.targetHeight = SWIM_EYE.above;
    cam.follow(this.diver.proxy);
  }

  _toWalk(x, z, heading) {
    const p = this.player;
    const cam = this.cam;
    const hero = this.hero;
    this.swimming = false;
    this.diver.hold(null);
    hero.setAim(0, 0);
    hero.setAct(0);
    hero.setSpeed(1);
    hero.play('idle', { fade: 0.2 });
    p.teleport(x, z, heading);
    p.inputEnabled = this.phase === 'roam';
    cam.floorAt = p.ground;
    cam.targetHeight = CAMERA.targetHeight;
    cam.restPitch = CAMERA.pitch;
    cam.distance = CAMERA.distance;
    cam.waterLevel = null;
    cam.follow(p);
  }

  // ------------------------------------------------------------------------------------------- where air is

  /** The pocket (set.pockets) over a point of the plan, or null. */
  _pocketAt(x, z) {
    for (const k of this.set.pockets) if (x >= k.x0 && x <= k.x1 && z >= k.z0 && z <= k.z1) return k;
    return null;
  }

  /**
   * The height of the water's surface over a point, IF there is air above it there; else null. Under the flat deck
   * head that is the sea itself while it leaves room to breathe. In a pocket above the deck head (the lay-light well,
   * the galley's hood) air is trapped down to the level of the recess's highest lip, however high the sea stands
   * outside; the stair well is open to the deck above, so there it is the sea again.
   */
  _airAt(x, y, z) {
    const water = this.set.water;
    // (the set draws the surfaces: where it can say this itself, the swimmer breathes exactly what the player sees)
    if (typeof water.airAt === 'function') return water.airAt(x, z);
    const sea = Math.max(0, water.levelAt(x));
    const k = this._pocketAt(x, z);
    if (k) {
      const open = k.open ?? k.top - HEAD > 1.2;
      const s = open ? sea : Math.min(sea, (k.lip ?? HEAD) + (x - k.x0) * TAN);
      return s < k.top - GAP_MIN ? s : null;
    }
    return sea < HEAD - GAP_MIN ? sea : null;
  }

  /** What is overhead at a point of the plan: the deck head, or the top of a pocket. */
  _ceilingAt(x, z) {
    const k = this._pocketAt(x, z);
    return k ? k.top : HEAD;
  }

  /** The highest the lens may be over a point of the plan (ThirdPersonCamera.ceilingAt). */
  _lensCeiling(x, z) {
    if (this._upper) return UPPER + HEAD - 0.3;
    const top = this._ceilingAt(x, z);
    if (!this.under) return top - 0.1;
    const s = this._airAt(x, 0, z);
    return Math.min(top, s === null ? top : s) - 0.14;
  }

  /** Is the lens under water? The fog, the tint, the sound and the chase camera's rules go with it. */
  _lens(now) {
    const { ui, audio } = this.game;
    const d = this.diver;
    const cam = this.cam;
    let under = false;
    if (this.swimming) {
      // The lens is in air only where there is room for it: at the surface in the open gap under the deck head (or
      // in the stair well). In a pocket (the lay-light well, the hood) the swimmers' heads are up in it and the lens
      // stays below, looking up at them.
      const k = this._pocketAt(d.position.x, d.position.z);
      const closed = !!k && !(k.open ?? k.top - HEAD > 1.2);
      const room = d.surface === null || closed ? 0 : this._ceilingAt(d.position.x, d.position.z) - d.surface;
      const deep = d.surface === null ? 9 : d.surface - d.position.y;
      under = this.under ? !(deep < 0.3 && room > 0.6) : deep > 0.55 || room < 0.45;
    }
    if (under !== this.under || now) {
      this.under = under;
      this.scene.fog = under ? this._fogWater : this._fogAir;
      this.scene.background.copy(under ? this._bgWater : this._bgAir);
      ui.setUnderwater(under);
      audio.setUnderwater(under);
      if (!now) audio.play(under ? 'bubbles' : 'splash', { intensity: 0.7 });
    }
    if (!this.swimming) return;
    cam.targetHeight = damp(cam.targetHeight, under ? SWIM_EYE.under : SWIM_EYE.above, now ? 1e3 : 3, 1 / 60);
    // under water: close (the water is thick), from a little below; at the surface: low over it, looking along it
    // (the room is down by the bow: level, in the room's own frame, already looks down the slope at the water)
    cam.restPitch = under ? -0.04 : -0.1;
    cam.distance = damp(cam.distance, under ? SWIM_EYE.close : CAMERA.distance, now ? 1e3 : 3, 1 / 60);
    if (under || d.surface === null) cam.waterLevel = null;
    else cam.waterLevel = this.set.group.localToWorld(_v.set(d.position.x, d.surface, d.position.z)).y;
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
      if (dist < 3.2 && this._once('tapping')) this._say(LINES5.tapping, 2.8, false, TOM);
      if (item) ui.setMarker(null);
      else this._mark(this._doorAt.x, UPPER + 1.5, this._doorAt.z, 'Wireless');
      return;
    }

    const depth = p.waterDepth;
    // the cable: nobody wades into live water
    this._shockIn = Math.max(0, this._shockIn - dt);
    if (set.cable.live > 0.05 && depth > 0.03 && this._shockIn <= 0) {
      this._shock();
      return;
    }
    if (this._cableDead) {
      if (depth > 0.25 && this._once('cold')) this._say(LINES5.cold, 1.6, false, TOM);
      if (depth >= DEPTH.belt) {
        this._beltSequence();
        return;
      }
    }
    if (item) ui.setMarker(null);
    else if (!this._cableDead) this._mark(D.fuse.x, D.fuse.y + 0.45, -D.halfZ + 0.1, 'Fuse board');
    else this._mark(D.bulkheads[0], 1.5, 0, 'Forward');
  }

  /** Into water the cable is still feeding: thrown back out of it, hurt. */
  async _shock() {
    const { ui, audio, shake } = this.game;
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
    shake.add(0.6);
    this.set.water.ripple(p.position.x, p.position.z, 1.5);
    ui.toast(fill(HINTS5.shock), { duration: 3.6, tone: 'warn' });
    await p.walkTo(Math.max(1.2, this.line - 1.1), clamp(p.position.z, -0.8, 0.8), { speed: 3.4, heading: p.heading });
    if (!this._still('shock')) return;
    await this._wait(0.9);
    if (!this._still('shock')) return;
    if (this._once('shocked')) this._say(LINES5.live, 2.6);
    p.clearAction({ fade: 0.3 });
    this.phase = 'roam';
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
    if (this._once('card')) this._say(LINES5.board, 4.2, true);
    ui.toast(fill(HINTS5.fuses), { duration: 5 });
  }

  _updateFuses(dt) {
    const { ui, input, audio, shake } = this.game;
    const t = this.fuseTask;
    const set = this.set;
    if (this.task !== t) return;
    // which switch the hand is on
    let pick = null;
    let best = 1;
    for (const f of this._fusePts) {
      const k = this._pointerAt(f.x, f.y, f.z, FUSES.radius);
      if (k <= best && !t.pulled.has(f.id)) {
        best = k;
        pick = f;
      }
    }
    this._pick = pick;
    const snap = readInput(input, this._snap);
    snap.pick = pick ? pick.id : null;
    t.step(dt, snap);

    if (t.thrown !== null) {
      const id = t.thrown;
      const f = this._fusePts.find((q) => q.id === id);
      set.fuses.pull(id);
      audio.play('lightFlicker', { intensity: 0.8 });
      audio.play('doorKnock', { volume: 0.5, pitch: 1.6 });
      // the hero's hand goes to it
      this.set.group.localToWorld(this._reachW.set(f.x, f.y, f.z));
      this._reachT = 0.5;
      this._reachX = f.x;
      if (t.hit) {
        ui.pulseMash(1.2);
        set.cable.setLive(1 - t.done / FUSES.need.length);
        if (id === 3) {
          // the passage's own lamps
          set.lamps.setMain(0);
          this._after(0.5, () => this._say(LINES5.lights, 1.4, false, TOM));
        } else if (t.done === 1) this._say(LINES5.one, 1.2, true);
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
      if (t.sprung === 12) set.lamps.setEmergency(1);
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
      shake.add(0.15);
      this._fusesOver();
      return;
    }
    ui.showMash({
      label: 'Kill the cable',
      progress: t.progress,
      stage: Math.min(t.done, FUSES.need.length - 1),
      stages: FUSES.need.length,
      keys: t.keys(),
      hint: `The card: "${set.fuses.card.text}"`,
    });
    this._cursorState = pick ? 'on' : 'open';
    this._cursorLabel = pick ? `${pick.id}  ${pick.label}` : '';
  }

  /** What a wrong switch starts. */
  _wrongFuse(id) {
    const { audio, shake } = this.game;
    if (id === 5) {
      audio.play('horn', { intensity: 1 });
      shake.add(0.25);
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
    await this._wait(1.1);
    if (!this._still('fuses')) return;
    ui.flashObjective('cable');
    this._setBeat('wade');
    saveCheckpoint('wade', this.health.value);
    this.things.setEnabled('board', false);
    c.follow(this.player);
    this._free();
    ui.toast(fill(OBJECTIVES5.wade), { duration: 4 });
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
    // (a narrow window: far enough off for the whole width of it)
    const half = (x1 - x0) / 2 + 0.5;
    const wide = Math.tan((BOARD.fov * DEG) / 2) * this.camera.aspect;
    const dist = clamp(Math.max(BOARD.dist, half / wide), 0.9, 2.2);
    b.aim.set((x0 + x1) / 2, y, z);
    b.look.set(b.aim.x + 0.05, y - BOARD.low * (dist / BOARD.dist), z);
    b.pos.set(b.aim.x - BOARD.aft, y - 0.02, z + dist);
    b.on = true;
    b.fresh = true;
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

  // ------------------------------------------------------------------------------------------- into the water

  /** Chest-deep for the boy: he takes the hero's belt, the torch goes under the lifebelt's strap, and they swim. */
  async _beltSequence() {
    const { ui, audio } = this.game;
    const p = this.player;
    const c = this.companion;
    this._take('belt');
    this._setBeat('gap');
    const first = this._once('belt');
    p.face(BOW, { duration: 0.3 });
    await c.walkTo(p.position.x - 0.42, p.position.z, { heading: BOW, speed: 1.3 });
    if (!this._still('belt')) return;
    if (first) {
      this._say(LINES5.cant, 1.6, true, TOM);
      await this._wait(1.8);
      if (!this._still('belt')) return;
      this._say(LINES5.torch, 2.2, true);
      await this._wait(1.3);
      if (!this._still('belt')) return;
      this._torchWho = 'hero';
      audio.play('uiConfirm', { volume: 0.5 });
      await this._wait(1.1);
      if (!this._still('belt')) return;
      this._say(LINES5.belt, 2.8, true);
      await this._wait(1.2);
      if (!this._still('belt')) return;
    }
    this._torchWho = 'hero';
    this._tomWhere = 'stand';
    c.hold('wadeIdle');
    await this._wait(first ? 1.5 : 0.5);
    if (!this._still('belt')) return;
    // off the floor
    audio.play('splash', { intensity: 0.8 });
    this.set.water.ripple(p.position.x, p.position.z, 1.2);
    this._toSwim(p.position.x, this.set.water.levelAt(p.position.x) - 0.2, p.position.z, BOW);
    this._beltOn();
    this._free();
    if (first) {
      ui.toast(fill(HINTS5.swim), { duration: 6 });
      this._after(2.5, () => this.phase === 'swim' && this.diver.inAir && this._say(LINES5.faceUp, 1.8));
    }
  }

  /** Tom on the hero's belt, towed. */
  _beltOn() {
    const c = this.companion;
    const tom = this.tom;
    this._tomWhere = 'belt';
    this._side = 0;
    tom.setHandTarget('L', null);
    tom.setHandTarget('R', null);
    c.hold(this._clip(tom, 'holdBelt', 'tread'));
    this._tomClip = 'belt';
  }

  _updateSwim(dt) {
    const { ui, input, audio, shake } = this.game;
    const d = this.diver;
    const set = this.set;
    const p = d.position;
    // (the wardrobe's edge is where it is now)
    this._local(set.wardrobe.anchor, _a);
    this._haulThing.position.x = _a.x;
    this._haulThing.position.z = _a.z;
    const item = this.things.update(d.proxy, input, ui);
    if (this.phase !== 'swim') return; // F started something
    this._soaked = true;

    // back into the shallows: on their feet again
    if (set.water.levelAt(p.x) < DEPTH.belt - 0.2) {
      this._toWalk(p.x, p.z, d.yaw);
      this._tomWhere = 'follow';
      this.companion.teleport(p.x - 0.5 * Math.sin(d.yaw), p.z - 0.5 * Math.cos(d.yaw), d.yaw);
      this.companion.follow(this.player);
      this._setBeat('wade');
      this._free();
      return;
    }
    // up in the stair well, over the deck head: out
    if (d.inAir && p.y > HEAD + 0.15) {
      this._surfaceSequence();
      return;
    }

    // where the story is follows where they are
    const i = at(this.beat);
    if (i < at('under') && p.x > D.bulkheads[1] + 2.4) {
      this._setBeat('under');
      this.things.setEnabled('wardrobe', !this.haulTask.complete);
    }
    if (this.beat === 'galley' && p.x > D.collapse.x + 1.6 && Math.abs(p.z) < D.halfZ) this._setBeat('stairs');

    // what drifts in the water is shoved aside; the first of them is a fright
    if (set.dummies) {
      set.dummies.push(p.x, p.y, p.z, 0.45, d.velocity.x, d.velocity.y, d.velocity.z);
      if (!this._sawDummies) {
        for (const q of set.dummies.items) {
          if (Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) > 1.5) continue;
          this._sawDummies = true;
          this._fright = 1.6;
          audio.play('sting', { volume: 0.7 });
          shake.add(0.2);
          break;
        }
      }
    }
    this._fright = Math.max(0, this._fright - dt);

    // air: the lines that go with each place, said with the face out of the water
    if (d.inAir) this._hang += dt;
    else this._hang = 0;
    if (this._hang > 0.5) this._breathedAt(p.x, p.z);

    // the marker: the next air, or the job
    if (item) ui.setMarker(null);
    else if (this.beat === 'gap') ui.setMarker(null);
    else if (this.beat === 'under') {
      if (!this._visited.well || (this.air.tom < 0.5 && !d.inAir)) this._mark(WELL_X, HEAD - 0.1, 0, 'Air');
      else {
        this._local(set.wardrobe.anchor, _a);
        this._mark(_a.x, _a.y, _a.z, 'Wardrobe');
      }
    } else if (this.beat === 'galley') {
      if (!this._visited.hood) this._mark((HOOD.x0 + HOOD.x1) / 2, HEAD - 0.1, (HOOD.z0 + HOOD.z1) / 2, 'Air');
      else this._mark(D.galley.doorOut.x, 1.2, D.halfZ, 'Door');
    } else if (this.beat === 'stairs') {
      // round the end of the passage to port, and up over the stair
      if (p.x < D.stairs.x0 - 0.4 && p.z > -D.halfZ) this._mark(D.stairs.x0 + 0.6, 1.3, -D.halfZ - 0.1, 'Stairs');
      else this._mark(STAIR_X, HEAD + 0.3, this._stairZ, 'Air');
    } else ui.setMarker(null);
  }

  /** The hero hangs at a surface with the face in air: what is said there, once. */
  _breathedAt(x, z) {
    const k = this._pocketAt(x, z);
    if (!k) {
      if (this.beat === 'under' && this._once('last')) this._say(LINES5.breath, 1.6);
      return;
    }
    if (z > D.halfZ) {
      // the galley's hood
      this._visited.hood = true;
      if (this._once('ham')) {
        this._say(LINES5.ham, 1.6, false, TOM);
        if (this._record) this._after(2.4, () => this.swimming && this.diver.inAir && this._say(LINES5.dancing, 2, false, TOM));
      }
    } else if (x < D.bulkheads[2]) {
      // the lay-light well
      this._visited.well = true;
      if (this._once('well')) {
        this._say(LINES5.allAir, 2.2, false, TOM);
        this._after(2.6, () => this.swimming && this.diver.inAir && this._say(this.haulTask.complete ? LINES5.breath : LINES5.across, 2));
      }
    }
  }

  /** The two breaths. Under water they run down; with the face in air they come back. */
  _updateBreath(dt) {
    const { ui, audio } = this.game;
    const air = this.air;
    if (!this.swimming || !PLAYING.has(this.phase) || this.phase === 'surface') {
      if (!this.swimming) {
        air.ward = 1;
        air.tom = 1;
        ui.setBreath(null);
        ui.setBuddy(null);
      }
      return;
    }
    const d = this.diver;
    const W = BREATH.ward;
    const T = BREATH.tom;
    this._gaspIn = Math.max(0, this._gaspIn - dt);
    if (d.inAir) {
      if ((air.ward < 0.35 || air.tom < 0.35) && this._gaspIn <= 0) {
        this._gaspIn = 3;
        audio.play('gasp', { intensity: 1 });
      }
      air.ward = Math.min(1, air.ward + dt / W.refill);
      air.tom = Math.min(1, air.tom + dt / T.refill);
      this._tomOut = 0;
      this._tugIn = 0;
    } else {
      air.ward = Math.max(0, air.ward - dt / W.seconds);
      air.tom = Math.max(0, air.tom - dt / T.seconds);
      // bubbles from the two mouths
      this._bubbleIn -= dt;
      if (this._bubbleIn <= 0 && this.set.bubbles) {
        this._bubbleIn = 0.9 + this._rng() * 1.2;
        this.set.group.worldToLocal(this.hero.getBonePosition('head', _a));
        this.set.bubbles(_a.x, _a.y, _a.z, 3);
        if (air.tom < 0.6) {
          this.set.group.worldToLocal(this.tom.getBonePosition('head', _a));
          this.set.bubbles(_a.x, _a.y, _a.z, air.tom < 0.3 ? 6 : 3);
        }
      }
      // the boy's is the shorter: he tugs at the belt, twice
      if (air.tom <= T.tug && air.tom > 0) {
        this._tugIn -= dt;
        if (this._tugIn <= 0) {
          this._tugIn = T.tugEvery;
          this._tug();
        }
      }
      if (air.tom <= 0) {
        if (this._tomOut === 0) ui.toast(fill(HINTS5.back), { duration: 3, tone: 'warn' });
        this._tomOut += dt;
        if (this._tomOut > T.limp) {
          this._lost = 'tom';
          this._die();
          return;
        }
      }
      if (air.ward <= 0) {
        this._lost = 'air';
        this.health.damage(BREATH.drain * dt, 'air');
      }
    }
    const show = !d.inAir || air.ward < 1 || air.tom < 1;
    ui.setBreath(show ? air.ward : null);
    ui.setBuddy(show ? air.tom : null, 'Tom');
  }

  /** Two sharp tugs on the belt. */
  _tug() {
    const { ui, audio, shake } = this.game;
    const tom = this.tom;
    audio.play('doorThump', { volume: 0.5, pitch: 1.5 });
    shake.add(0.12);
    if (this._tomWhere === 'belt' && tom.clips.includes('tugBelt')) {
      tom.playOnce('tugBelt', { fade: 0.08 }).then(() => {
        if (!this._disposed && this._tomWhere === 'belt' && this._tomClip === 'belt') tom.play(this._clip(tom, 'holdBelt', 'tread'), { fade: 0.15 });
      });
    }
    if (this._once('tugHint')) ui.toast(fill(HINTS5.tug), { duration: 4, tone: 'warn' });
  }

  // ------------------------------------------------------------------------------------------- the wardrobe

  _haulStart() {
    const { ui } = this.game;
    const d = this.diver;
    const t = this.haulTask;
    if (t.complete || !this.swimming) return;
    this.phase = 'haul';
    this.things.enabled = false;
    ui.setMarker(null);
    ui.showPrompt(null);
    d.hold(this._clip(this.hero, 'haulUnder', 'swimHover'));
    this.task = t;
    this._hand(true);
    this._refreshObjectives();
    if (this._once('haulHint')) ui.toast(fill(HINTS5.haul), { duration: 5 });
  }

  /** Let go of it (Space, or F again): back to swimming, with what was gained kept. */
  _haulLeave() {
    const { ui } = this.game;
    const hero = this.hero;
    this.task = null;
    this._hand(false);
    ui.hideMash();
    hero.setHandTarget('L', null, { blend: 0.25 });
    hero.setHandTarget('R', null, { blend: 0.25 });
    hero.setAct(0);
    this.diver.hold(null);
    this._free();
  }

  _updateHaul(dt) {
    const { ui, input, audio, shake } = this.game;
    const t = this.haulTask;
    const d = this.diver;
    const set = this.set;
    const hero = this.hero;
    if (this.task !== t) return;
    this._local(set.wardrobe.anchor, _a);
    // the hero hangs behind its edge, facing it, and comes back with it as it comes
    const yaw = BOW;
    d.yaw = yaw;
    d.position.x = damp(d.position.x, _a.x - HAUL.back, 6, dt);
    d.position.y = damp(d.position.y, Math.max(0.75, _a.y), 6, dt);
    d.position.z = damp(d.position.z, clamp(_a.z, -0.85, 0.85), 6, dt);
    const snap = readInput(input, this._snap);
    snap.aim = t.phase === 'reach' ? this._pointerAt(_a.x, _a.y, _a.z, WARDROBE.radius) : 0;
    snap.pull = Math.max(0, input.pointer.dy);
    t.step(dt, snap);
    set.wardrobe.setShift(t.progress);
    const held = t.phase === 'held';
    set.group.localToWorld(this._handL.set(_a.x, _a.y + HAUL.up, _a.z));
    set.group.localToWorld(this._handR.set(_a.x, _a.y - HAUL.up, _a.z));
    hero.setHandTarget('L', held ? this._handL : null, { blend: 0.15, grip: 1 });
    hero.setHandTarget('R', held ? this._handR : null, { blend: 0.15, grip: 1 });
    this._effort = damp(this._effort, t.pulling ? 1 : 0, t.pulling ? 14 : 3, dt);
    hero.setAct(this._effort);

    if (t.cue === 'grip') audio.play('uiConfirm', { volume: 0.6 });
    if (t.hit && held) {
      ui.pulseMash(1);
      audio.play('scrape', { intensity: 0.7, pitch: 0.7 });
      shake.add(0.1);
      if (set.bubbles) set.bubbles(_a.x, _a.y - 0.3, _a.z, 4);
    }
    if (t.slip === 'released') {
      this._slips++;
      audio.play('uiBack', { volume: 0.7 });
    } else if (t.slip === 'miss') audio.play('uiBack', { volume: 0.5 });
    if (t.complete) {
      this.task = null;
      this._hand(false);
      ui.hideMash();
      hero.setHandTarget('L', null, { blend: 0.25 });
      hero.setHandTarget('R', null, { blend: 0.25 });
      hero.setAct(0);
      d.hold(null);
      set.wardrobe.setShift(1);
      audio.play('wardrobePull', { intensity: 1, pitch: 0.7 });
      audio.play('objective');
      shake.add(0.3);
      ui.flashObjective('wardrobe');
      this.things.setEnabled('wardrobe', false);
      this._setBeat('galley');
      saveCheckpoint('galley', this.health.value);
      this._free();
      if (this.air.tom < 0.6) ui.toast(fill('The doorway is clear. Back to the well for air first.'), { duration: 4, tone: 'warn' });
      return;
    }
    // Space, or F again: leave it and go for air
    if (input.wasPressed('jump') || input.wasPressed('interact')) {
      input.consume('jump');
      input.consume('interact');
      this._haulLeave();
      return;
    }
    ui.showMash({
      label: 'Haul the wardrobe clear',
      progress: t.progress,
      stage: 0,
      stages: 1,
      keys: [...t.keys(), { key: 'Space', state: 'idle' }],
      hint: t.phase === 'reach' ? 'Take hold: hold the mouse button on it. SPACE lets go, to go for air' : HINTS5.haul,
    });
    this._cursorState = held ? 'grip' : snap.aim <= 1 ? 'on' : 'open';
    this._cursorLabel = '';
  }

  // ------------------------------------------------------------------------------------------- up into air

  async _surfaceSequence() {
    const { ui, audio, shake } = this.game;
    const d = this.diver;
    const p = this.player;
    const c = this.companion;
    const tom = this.tom;
    const set = this.set;
    this._take('surface');
    this._setBeat('door');
    ui.setBreath(null);
    ui.setBuddy(null);
    const s = d.surface ?? set.water.levelAt(d.position.x);
    const x = d.position.x;
    const z = d.position.z;
    d.yaw = AFT;
    d.hold(this._clip(this.hero, 'surfaceGasp', 'tread'), this.hero.clips.includes('surfaceGasp'));
    this._tomWhere = 'side';
    this._tomClip = 'gasp';
    if (tom.clips.includes('surfaceGasp')) tom.playOnce('surfaceGasp', { fade: 0.12 });
    else c.hold('tread');
    audio.play('splash', { intensity: 1 });
    audio.play('gasp', { intensity: 1 });
    shake.add(0.3);
    set.water.ripple(x, z, 1.6);
    // from over the landing, close over the water, looking forward along the well: two heads come up in it
    const cz = this._stairZ + clamp(z - this._stairZ, -0.2, 0.2) * -1;
    this._faceLight = (this._faceLight || new THREE.Vector3()).set(x - 1.5, s + 1.15, cz + 0.15);
    this._surfT = 0;
    this._surfaceShots = [
      // the burst, from a little way off
      { start: 0, end: 2.4, from: { pos: [x - 2.0, s + 0.5, cz], look: [x + 0.1, s + 0.1, z] }, to: { pos: [x - 1.8, s + 0.42, cz], look: [x + 0.1, s + 0.1, z] } },
      // then close on the two faces, just over the water
      { start: 2.4, end: 30, from: { pos: [x - 1.15, s + 0.3, cz], look: [x, s + 0.14, z - 0.12] }, to: { pos: [x - 1.0, s + 0.27, cz], look: [x, s + 0.14, z - 0.12] } },
    ];
    this._setShots(this._surfaceShots);
    this._cinema(true);
    await this._wait(1.3);
    if (!this._still('surface')) return;
    audio.play('cough', { intensity: 0.8 });
    await this._wait(1.2);
    if (!this._still('surface')) return;
    this._say(LINES5.held, 3, true, TOM);
    await this._wait(3.2);
    if (!this._still('surface')) return;
    this._say(LINES5.saw, 1.2, true);
    await this._wait(1.5);
    if (!this._still('surface')) return;
    // on to the deck above, on their feet, knee-deep
    await ui.fade(1, 0.3);
    if (!this._still('surface')) return;
    this._upper = true;
    this._torchWho = 'tom';
    this._sculls(this.hero, d.position, d.yaw, s, 0.3, this._handL, this._handR, false);
    this._sculls(tom, c.position, c.heading, s, 0.24, this._tomL, this._tomR, false);
    this._toWalk(LAND_X, this._stairZ + 0.1, AFT);
    this._tomWhere = 'follow';
    tom.play('idle', { fade: 0 });
    c.teleport(LAND_X + 0.55, this._stairZ - 0.25, AFT);
    c.stay();
    this._lens(true);
    this.cam.snap();
    this._endShots(0);
    this._cinema(false);
    ui.fade(0, 0.5);
    audio.play('stepWade', { volume: 0.8 });
    await this._wait(0.9);
    if (!this._still('surface')) return;
    if (this._sawDummies) {
      this._say(LINES5.people, 2.2, true, TOM);
      await this._wait(2.4);
      if (!this._still('surface')) return;
      this._say(LINES5.dummies, 1.8, true);
      this._after(2.2, () => this._say(LINES5.winked, 1.8, false, TOM));
    }
    ui.flashObjective('stairs');
    audio.play('objective');
    this.things.setEnabled('door', true);
    c.follow(p);
    this._free();
  }

  async _leaveSequence() {
    const { audio, ui } = this.game;
    const p = this.player;
    this._take('leaving');
    ui.showControls(false);
    await p.walkTo(this._doorAt.x + 0.75, this._doorAt.z, { heading: AFT, speed: 1.3 });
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
    const total = recordPart(3, 5, { time: this.time, damage: this.health.taken, cleanTasks: Math.max(0, 4 - this._slips), tasks: 4 });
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
      ],
      nextTitle: null,
      onReplay: () => this.onRestart?.(null),
      onMenu: () => this.onQuit?.(),
    });
  }

  async _die() {
    if (this.phase === 'dead' || this.phase === 'complete') return;
    if (this.swimming) this.diver.hold(null);
    await super._die();
    this.game.ui.setBuddy(null);
  }

  // ------------------------------------------------------------------------------------------- the rest

  _updateHero(dt) {
    const hero = this.hero;
    // the light that goes with them: behind and above, so that their backs are never a black shape in the picture
    const dark = this.set.lamps.main < 0.5 && !this._upper && !this._board.on;
    const faces = this.phase === 'surface' && this._faceLight;
    this.glow.intensity = damp(this.glow.intensity, faces ? GLOW.faces : this.under ? GLOW.under : dark ? GLOW.dark : 0, 4, dt > 0 ? dt : 1);
    if (faces) {
      // the two faces come up into the picture: lit from beside the lens, high enough for its glint to fall short of them
      hero.setWetLevel(WET);
      this.glow.position.copy(this._faceLight);
      // once the gasping is over, their hands scull UNDER the water (a hand breaking the surface an arm's length
      // from a head reads as nobody's hand)
      this._surfT += dt;
      const d = this.diver;
      const s = d.surface ?? d.position.y + 0.2;
      const under = this._surfT > 1.5;
      this._sculls(hero, d.position, d.yaw, s, 0.3, this._handL, this._handR, under);
      this._sculls(this.tom, this.companion.position, this.companion.heading, s, 0.24, this._tomL, this._tomR, under);
      return;
    }
    if (this.swimming) {
      hero.setWetLevel(WET);
      const d = this.diver;
      // (at the surface it is kept under it: a light just over water is a white blob in the water)
      const up = this.under ? Math.min(0.5, (d.surface ?? Infinity) - d.position.y - 0.1) : -0.3;
      this.glow.position.set(d.position.x - 0.7 * Math.sin(d.yaw), d.position.y + up, d.position.z - 0.7 * Math.cos(d.yaw));
      // swimHover: how near the end of the breath
      if (!d.held && hero.current === 'swimHover') hero.setAct(smoothstep(0.4, 0.05, this.air.ward));
      return;
    }
    const p = this.player;
    const depth = p.waterDepth;
    this.glow.position.set(p.position.x - 0.8 * Math.sin(p.heading), p.position.y + 1.7, p.position.z - 0.8 * Math.cos(p.heading));
    hero.setGroundShadow(1 - smoothstep(0.05, 0.25, depth), p.position.y - p.groundY);
    if (this._soaked) hero.setWetLevel(WET);
    else if (depth > 0.05) hero.setWetLevel(Math.min(WET, depth));
    if (dt > 0 && this._reachT <= 0 && this.phase !== 'fuses') hero.setHandTarget('L', null, { blend: 0.3 });
  }

  /** Both hands of a figure hanging at a surface, held under it at its sides (or given back to the clip). */
  _sculls(figure, at, yaw, surface, half, left, right, on) {
    if (!on) {
      figure.setHandTarget('L', null, { blend: 0.3 });
      figure.setHandTarget('R', null, { blend: 0.3 });
      return;
    }
    const t = this._clock * 2.2;
    const lx = Math.cos(yaw);
    const lz = -Math.sin(yaw);
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const y = surface - 0.34;
    this.room.localToWorld(left.set(at.x + lx * half + fx * (0.2 + 0.05 * Math.sin(t)), y, at.z + lz * half + fz * (0.2 + 0.05 * Math.sin(t))));
    this.room.localToWorld(right.set(at.x - lx * half + fx * (0.2 - 0.05 * Math.sin(t)), y, at.z - lz * half + fz * (0.2 - 0.05 * Math.sin(t))));
    figure.setHandTarget('L', left, { blend: 0.4 });
    figure.setHandTarget('R', right, { blend: 0.4 });
  }

  _updateTom(dt) {
    const c = this.companion;
    const tom = this.tom;
    const hero = this.hero;
    const d = this.diver;
    const where = this._tomWhere;
    if (where === 'belt' || where === 'side') {
      // on the belt: his figure's origin is between his two hands, on the small of the hero's back. Hanging at a
      // surface, he comes up beside the hero with his own face out.
      const hang = where === 'side' || (d.inAir && this._hang > 0.35 && !d.held);
      this._side = damp(this._side, hang ? 1 : 0, 5, dt);
      const k = smoothstep(0, 1, this._side);
      if (this._hasBelt) this.room.worldToLocal(hero.mount('beltBack').getWorldPosition(_a));
      else _a.set(d.position.x - 0.3 * Math.sin(d.yaw), d.position.y - 0.1, d.position.z - 0.3 * Math.cos(d.yaw));
      const s = d.surface ?? d.position.y + 0.2;
      // beside: on the hero's right, a little behind; under a low ceiling, low enough for his palm to lie on it
      const roof = this._ceilingAt(d.position.x, d.position.z) - GASP.ceiling * (tom.height / 1.78);
      _b.set(d.position.x - 0.42 * Math.cos(d.yaw) - 0.12 * Math.sin(d.yaw), Math.min(s - 0.17, roof), d.position.z + 0.42 * Math.sin(d.yaw) - 0.12 * Math.cos(d.yaw));
      c.position.lerpVectors(_a, _b, k);
      c.heading = d.yaw;
      if (where === 'belt') {
        const clip = k > 0.5 ? 'gasp' : 'belt';
        if (clip !== this._tomClip) {
          this._tomClip = clip;
          tom.play(clip === 'gasp' ? this._clip(tom, 'gaspPocket', 'tread') : this._clip(tom, 'holdBelt', 'tread'), { fade: 0.3 });
        }
        if (clip === 'belt') {
          tom.setAim(0, (d.pitch * 180) / Math.PI);
          tom.setAct(Math.max(smoothstep(0.5, 0.05, this.air.tom), this._fright > 0 ? 1 : 0));
        } else {
          tom.setAim(0, 0);
          tom.setAct(smoothstep(0.9, 0.3, this.air.tom));
        }
      }
      if (tom.current === 'tread') c.position.y -= 0.8; // (an older build of the figures: its origin is at the feet)
    } else if (where === 'stand') {
      // on his feet behind the hero, both hands on the belt
      if (this._hasBelt) {
        const m = hero.mount('beltBack');
        m.getWorldPosition(this._handL);
        this._handR.copy(this._handL);
        _c.set(Math.cos(this.player.heading), 0, -Math.sin(this.player.heading)).transformDirection(this.room.matrixWorld);
        this._handL.addScaledVector(_c, 0.07);
        this._handR.addScaledVector(_c, -0.07);
        tom.setHandTarget('L', this._handL, { blend: 0.3, grip: 1 });
        tom.setHandTarget('R', this._handR, { blend: 0.3, grip: 1 });
      }
    }
    const p = this.player.position;
    const near = where === 'follow' && Math.hypot(c.position.x - p.x, c.position.z - p.z) < 2.2 && c.speed < 0.3 && this.phase !== 'fuses';
    c.lookAt = near ? hero.getBonePosition('head', _b) : null;
    c.update(dt);
    tom.update(dt);
    tom.setGroundShadow(where === 'follow' || where === 'stand' ? 1 - smoothstep(0.05, 0.25, c.waterDepth) : 0, 0);
    if ((where === 'follow' || where === 'stand') && c.waterDepth > 0.05) tom.setWetLevel?.(c.waterDepth);
  }

  /** The torch: in Tom's hand, or under the strap of the hero's lifebelt, shining the way the hero goes. */
  _updateTorch(dt) {
    const torch = this.torch;
    const set = this.set;
    const dark = set.lamps.main < 0.5;
    torch.intensity = this._board.on ? TORCH.board[dark ? 1 : 0] : this.under ? TORCH.dive : dark ? TORCH.dark : TORCH.lit;
    if (this._torchWho === 'tom') {
      // at the fuse board he holds it on the switches
      torch.carry(this.tom, this.room, this._board.on ? this._board.aim : null, dt);
      return;
    }
    const hero = this.hero;
    this.room.worldToLocal(hero.getBonePosition('chest', _a));
    let yaw;
    let pitch;
    if (this.phase === 'surface') {
      // hanging at the surface, it shines down into the water under them (not into the lens)
      yaw = this.diver.yaw;
      pitch = -1.25;
    } else if (this.swimming) {
      yaw = this.diver.yaw;
      pitch = this.diver.held ? 0 : this.diver.pitch * 0.6 - 0.05;
    } else {
      yaw = this.player.heading;
      pitch = -0.12;
    }
    const cp = Math.cos(pitch);
    _b.set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp);
    _a.addScaledVector(_b, 0.2);
    _c.copy(_a).addScaledVector(_b, 4);
    torch.place(_a, _c);
  }

  /** The hand's ring, where the mouse is. */
  _updateCursor() {
    const { input, ui } = this.game;
    const p = input.pointer;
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
    this._world(beat);
    this.player.inputEnabled = !this.swimming;
    this.player.jumpEnabled = true;
    this.things.enabled = true;
    this.cam.enabled = true;
    this.cam.snap();
    this._refreshObjectives();
    if (beat === 'fuses') this._fuseStart();
    return true;
  }

  dispose() {
    if (this._disposed) return;
    super.dispose();
    const { ui, audio } = this.game;
    ui.setBuddy(null);
    audio.stopLoop('spark', { fade: 0.2 });
    this._offStep?.();
    this._offBlur?.();
    this.camera.fov = CAMERA.fov;
    this.camera.updateProjectionMatrix();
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
