// =====================================================================================================
// Level2Corridor - Chapter Two, "The Flooded Corridor": the sign that points the wrong way, the sealed door, the
// knocking in C-49, the wedge that should have stayed where it was, and the run aft with the sea coming behind.
//
// CONTRACT (used by states/Level2State.js and the tests):
//   new Level2Corridor(game)
//   async build()                     the set, the flood, the hero, the steward, the camera
//   scene, camera
//   start({ checkpoint })             begin the chapter, or take it up again at 'wedge' / 'firedoor'
//   update(dt)
//   phase: 'roam' | 'sealed' | 'wedge' | 'mistake' | 'firedoor' | 'stairs' | 'climb' | 'complete' | 'dead'
//   beat: one of script2.js BEATS2    where the story is; the water, the lamps, the music follow it
//   time: number                      seconds of gameplay so far (the results)
//   onRestart(checkpoint | null), onQuit, onContinue     set by the state. A death goes back to the last checkpoint
//                                     (before the wedge, before the fire door), else to the start of the chapter
//   room, corridor, flood, hero, player, cam, pell     the pieces, exposed for the tests
//   health, water (WaterDirector), things (Interactables), task (the task in progress or null)
//   debug: { info(), teleport(x, z, heading), skipTo(beat), winTask(), setWater(level | null) }
//   dispose()
// Objective ids in the HUD list: 'bow', 'aft', 'wedge', 'run'.
//
// HOW IT RUNS (brief 8.2; data in script2.js). All positions are CORRIDOR-LOCAL (+X the bow, +Z starboard).
//   roam       the player walks the hero. What happens depends on the beat and on where the hero is:
//                sign      toward the bow, deeper with every step, to the sealed door
//                knocking  back aft; a thud inside C-49; F at its door starts the wedge
//                run ...   after the mistake: the cases to jump, the cart to shoulder aside (hold Shift and W in
//                          front of it), the steam to time, F at the fire door, the steward, the stairs
//   sealed     the chalk on the watertight door: the hero reads it, the objective turns aft
//   wedge      AlternateTask (hold F, rock with A / D), then HoldTapTask (hold Shift, pull twice with S)
//   mistake    C-49 blows open: hold Shift in time or be swept toward the bow. From here the water climbs the
//              slope behind the hero at WATER2.chase and the lamps die as it reaches them.
//   firedoor   SequenceTask: S (the hose off), F (the handle), W (through), each within a second
//   stairs     the surge takes the hero's legs at the foot of the stairs: W and F together, in time
//   climb      up the stairs past the tally marks; the results
// The hero still wears the lifebelt of chapter 1: in deep water the figure floats until the ceiling stops it.
// =====================================================================================================

import * as THREE from 'three';
import { CHAPTERS, CORRIDOR, FLOOD, HERO, PALETTE, PARTS } from '../config.js';
import { applyAttitude } from '../core/attitude.js';
import { clamp, damp, lerp, smoothstep } from '../core/mathx.js';
import { fill, getProfile } from '../core/profile.js';
import { Health } from '../core/health.js';
import { getProgress, recordPart, retryHealth, saveCheckpoint } from '../core/progress.js';
import { Corridor } from '../world/corridor/Corridor.js';
import { FloodWater } from '../world/flood/FloodWater.js';
import { corridorLayout } from '../world/flood/layout.js';
import { Humanoid } from '../characters/Humanoid.js';
import { PlayerController } from '../player/PlayerController.js';
import { ThirdPersonCamera } from '../player/ThirdPersonCamera.js';
import { AlternateTask, HoldTapTask, SequenceTask, makeSnapshot, readInput } from '../tasks/index.js';
import { Interactables } from './Interactables.js';
import { placeShot, shotAt } from './shots.js';
import { markerPosition } from './marker.js';
import { WaterDirector } from './WaterDirector.js';
import { SPEAKER } from './script.js';
import {
  BEATS2,
  CART,
  FIRE_DOOR,
  GAME_OVER2,
  HINTS2,
  LINES2,
  LUNGE,
  MISTAKE,
  OBJECTIVES2,
  STEAM,
  WATER2,
  WEDGE_PULL,
  WEDGE_ROCK,
  attitude2,
  lampsDead,
  levelFor,
  riseFor,
  waterlineX,
} from './script2.js';

const CH = CHAPTERS[0]; // this is the second part of chapter 1
const PART = PARTS[1];
const A = CORRIDOR.anchors;
const PLAYING = new Set(['roam', 'sealed', 'wedge', 'mistake', 'firedoor', 'stairs']);
const PAUSABLE = new Set(['roam', 'sealed', 'wedge', 'mistake', 'firedoor', 'stairs', 'climb']);
const BOW = Math.PI / 2; // heading toward the bow (+X)
const AFT = -Math.PI / 2;
const TREAD_DEPTH = 1.45; // in the lifebelt the hero floats in water deeper than this
const AFLOAT = 0.42; // a case in water this deep is afloat: it can be pushed aside, it no longer blocks
const LANTERN = 2.6; // the steward's lantern: a small warm light (more than this and the bloom whites out the wall beside him)
const RUN_BEATS = new Set(['run', 'luggage', 'cart', 'steam', 'firedoor', 'steward', 'stairs']);
const MUSIC = { sign: 0.12, sealed: 0.18, knocking: 0.25, wedge: 0.4, mistake: 0.9, run: 0.8, luggage: 0.82, cart: 0.86, steam: 0.9, firedoor: 0.95, steward: 0.9, stairs: 1, climb: 0.5 };

// Composed shots (corridor-local, see shots.js).
const SEALED_SHOTS = [
  { start: 0, end: 7, from: { pos: [16.2, 1.5, -0.42], look: [19, 1.35, 0.05] }, to: { pos: [17.1, 1.45, -0.34], look: [19, 1.3, 0.08] } },
];
const KNOCK = CORRIDOR.doors.find((d) => d.n === CORRIDOR.knockCabin);
const MISTAKE_SHOTS = [
  { start: 0, end: 5, from: { pos: [KNOCK.x - 3.4, 1.55, -0.5], look: [KNOCK.x, 1.0, 0.6] }, to: { pos: [KNOCK.x - 4.0, 1.6, -0.45], look: [KNOCK.x + 1, 0.9, 0.3] } },
];
const ST = CORRIDOR.stairs;
const CLIMB_AT = 4.2; // seconds into the climb scene at which the hero starts up the stairs (the tally is read before)
const CLIMB_SHOTS = [
  // the tally on the starboard wall, the hero hauling up out of the water beside it
  { start: 0, end: 4.2, from: { pos: [ST.x + 2.6, 1.35, -0.5], look: [CORRIDOR.tally.x, 1.35, 0.8] }, to: { pos: [ST.x + 1.9, 1.4, -0.45], look: [CORRIDOR.tally.x, 1.35, 0.8] } },
  // from the corridor, up the stairs after the hero
  { start: 4.2, end: 12, from: { pos: [ST.x + 2.4, 1.2, 0.3], look: [ST.x - 1.4, 1.5, 0] }, to: { pos: [ST.x + 1.6, 1.35, 0.25], look: [ST.x - 2.0, 2.0, 0] } },
];

// The same climb when the corridor is deep in water: the corridor cameras above would be under the surface, so this
// one stands on the landing at the top of the stairs and looks down the flight at the hero coming up out of it.
const TOP_X = ST.x - ST.run;
const CLIMB_DEEP_SHOTS = [
  { start: 0, end: 5, from: { pos: [TOP_X - 0.95, ST.rise + 1.6, 0.24], look: [ST.x + 0.3, 1.9, 0] }, to: { pos: [TOP_X - 0.75, ST.rise + 1.5, 0.2], look: [ST.x - 0.9, 2.3, 0] } },
];

const _v = new THREE.Vector3();
const _mark = { x: 0, y: 0, onScreen: false };
const num = (v, i, k) => (Array.isArray(v) ? v[i] : v[k]);
/** Is corridor-local (x, z) inside a { min, max } box given with arrays or with { x, y, z }? */
const inZone = (zone, x, z) => !!zone && x >= num(zone.min, 0, 'x') && x <= num(zone.max, 0, 'x') && z >= num(zone.min, 2, 'z') && z <= num(zone.max, 2, 'z');

export class Level2Corridor {
  constructor(game) {
    this.game = game;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x040507);
    this.scene.fog = new THREE.Fog(0x08090b, 5, 30); // the far end is a red haze, never a black hole
    this.camera = game.makeCamera();
    this.phase = 'roam';
    this.beat = 'sign';
    this.time = 0;
    this.breath = 1;
    this.health = new Health();
    this._trim = attitude2(0).trim;
    this.water = new WaterDirector({ level: levelFor(WATER2.startDepth, A.start.x, this._trim), ceiling: WATER2.full, ease: WATER2.ease });
    this.things = new Interactables();
    this.task = null;
    this.rockTask = new AlternateTask(WEDGE_ROCK);
    this.pullTask = new HoldTapTask(WEDGE_PULL);
    this.hoseTask = new SequenceTask(FIRE_DOOR);
    this.onRestart = null;
    this.onContinue = null;
    this.onQuit = null;

    this._disposed = false;
    this._clock = 0;
    this._waits = [];
    this._snap = makeSnapshot();
    this._lines = { queue: [], until: 0 };
    this._shots = null;
    this._shotT = 0;
    this._att = 0; // 0..1: how far the ship has gone down by the bow during the chapter
    this._hurtFlash = 0;
    this._submerged = false;
    this._heartbeat = 0;
    this._heldWater = null;
    this._lamps = -1;
    this._lampPos = new THREE.Vector3();
    this._said = {}; // one-off lines and hints already given
    this._thud = 0; // seconds to the next thud inside C-49
    this._cartT = 0; // seconds of shoulder against the cart
    this._pushing = false;
    this._steamT = 0;
    this._steamHit = 0;
    this._hose = 1; // the hose through the fire door's handles, 1 = tangled .. 0 = off
    this._hoseTo = 1;
    this._doorOpen = 0;
    this._doorTo = 0;
    this._pell = null; // { t } while the steward is on his way up the stairs
    this._lunge = null; // { t, w, f } while the banister is in reach
    this._climb = -1;
    this._climbFrom = 0; // how far off the floor the water held the hero when the banister was caught
    this._slips = 0;
    this._luggage = [];

    this.debug = {
      teleport: (x, z, heading) => {
        this.player.teleport(x, z, heading);
        this.cam.snap();
      },
      skipTo: (beat) => this._skipTo(beat),
      winTask: () => {
        if (this._lunge) {
          this._lungeWon();
          return true;
        }
        if (!this.task) return false;
        this.task.win();
        return true;
      },
      setWater: (level) => {
        this._heldWater = level === null || level === undefined ? null : Number(level);
        if (this._heldWater !== null) this.water.snap(this._heldWater);
      },
      info: () => ({
        phase: this.phase,
        beat: this.beat,
        time: this.time,
        x: this.player.position.x,
        z: this.player.position.z,
        heading: this.player.heading,
        depth: this.player.waterDepth,
        level: this.water.level,
        waterline: waterlineX(this.water.level, this._trim),
        task: this.task ? this.task.progress : 0,
        breath: this.breath,
        health: this.health.value,
        lamps: this._lamps,
        cart: this.corridor.cart.push,
        fireDoor: this._doorOpen,
        steam: this.corridor.steam.on,
        floating: this.player.isFloating,
      }),
    };
  }

  async build() {
    const game = this.game;
    this.room = new THREE.Group();
    this.room.name = 'RoomRoot';
    this.scene.add(this.room);
    this.corridor = new Corridor(game);
    this.room.add(this.corridor.group);
    // the fog the set is lit for: the far end fades into a warm murk, never into black
    const air = this.corridor.atmosphere;
    if (air) {
      this.scene.fog = new THREE.FogExp2(air.fog.color, air.fog.density);
      this.scene.background = new THREE.Color(air.background);
    }
    this.flood = new FloodWater(game, { room: this.room, layout: corridorLayout() });
    this.scene.add(this.flood.group);
    this.hero = new Humanoid({ preset: 'hero', female: getProfile().gender === 'f' });
    this.hero.setLifebelt(true); // from the wardrobe of C-47
    this.hero.setWet(1);
    this.hero.setWetLevel(1.0);
    this.room.add(this.hero.group);
    this.player = new PlayerController(game, { humanoid: this.hero, collision: this.corridor.collision });
    this.player.floatDepth = TREAD_DEPTH;
    this.player.floatMax = CORRIDOR.height - HERO.height - 0.04;
    this.cam = new ThirdPersonCamera(game, {
      camera: this.camera,
      collision: this.corridor.collision,
      room: this.room,
      fadeTarget: this.hero.group,
      maxY: CORRIDOR.height - 0.1,
    });
    this.cam.follow(this.player);
    // the steward: a crewman with a lantern, seen once, going up the aft stairs
    this.pell = new Humanoid({ preset: 'crew', seed: 2 });
    this.pell.group.visible = false;
    this.room.add(this.pell.group);
    this.lantern = new THREE.PointLight(0xffc88a, 0, 5, 2);
    this.room.add(this.lantern);
    // the cases: standing on the floor they block (jump them); afloat they are bodies the hero shoves aside
    this._luggage = (this.corridor.luggage || []).map((l) => {
      const b = l.box;
      const o = l.object;
      return {
        object: o,
        box: b,
        home: { x: o.position.x, z: o.position.z, y: o.position.y, yaw: o.rotation.y, roll: o.rotation.z, minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z },
        hx: (b.max.x - b.min.x) / 2,
        hz: (b.max.z - b.min.z) / 2,
        height: b.max.y - b.min.y,
        x: o.position.x,
        z: o.position.z,
        yaw: 0,
        vx: 0,
        vz: 0,
        w: 0,
        afloat: false,
        touch: 0,
      };
    });
    this._offStep = this.player.on('step', (e) => this._onStep(e));
    this._offLand = this.player.on('land', (e) => this._onLand(e));
    this._offBlur = game.events.on('blur', () => {
      if (!this._disposed && !game.paused && !game.ui.modal && PLAYING.has(this.phase)) this._pause();
    });
    this._setupThings();
    game.setBloom({ strength: 0.4, radius: 0.5, threshold: 0.82 });
  }

  start({ checkpoint = null, carry = false } = {}) {
    const { audio, ui } = this.game;
    this._carry = carry; // the cabin has just handed over: no card, and the line about the sign has been said
    // the sea finding its way round the sealed door
    for (const l of this.corridor.sealedDoor.leaks || []) {
      this.flood.addLeak({ position: new THREE.Vector3(...l.position), direction: new THREE.Vector3(...l.direction).normalize(), strength: 0.5, kind: 'jet' });
    }
    audio.setAmbience('cabinFlood', { fade: 1.5 });
    audio.playMusic('flood', { fade: 3 });
    this.player.inputEnabled = false;
    ui.setLetterbox(false, 0);
    if (checkpoint === 'wedge') this._world({ beat: 'knocking', x: KNOCK.x + 1.6, heading: AFT });
    else if (checkpoint === 'firedoor') this._world({ beat: 'firedoor', x: A.fireDoorStand.x + 1.4, heading: AFT });
    else this._world({ beat: 'sign', x: A.start.x, z: A.start.z, heading: A.start.ry });
    if (checkpoint) this.health.restore(retryHealth());
    this._applyWorld(0);
    this.cam.yaw = this.player.heading;
    this.cam.snap();
    this._beginPlay(!checkpoint);
  }

  /** Put the world in the state it has at the start of a beat, with the hero at corridor-local x. */
  _world({ beat, x, z = 0, heading = AFT }) {
    const c = this.corridor;
    const i = BEATS2.indexOf(beat);
    const run = RUN_BEATS.has(beat);
    this.beat = beat;
    this.phase = 'roam';
    this.task = null;
    this._lunge = null;
    this._pell = null;
    this.pell.group.visible = false;
    this.lantern.intensity = 0;
    this._endShots(0);
    this._said = {};
    this._thud = 1.2;
    this._resetLuggage();
    // the wedge and C-49
    if (i >= BEATS2.indexOf('mistake')) {
      if (!c.knockDoor.isOpen) {
        c.knockDoor.pullWedge();
        c.knockDoor.burstOpen();
      }
      if (c.knockDoor.wedge) c.knockDoor.wedge.visible = false;
    }
    // the obstacles already behind the hero
    const past = (name) => i > BEATS2.indexOf(name);
    this._cartT = past('cart') ? CART.hold : 0;
    c.cart.setPush(past('cart') ? 1 : 0);
    this._hose = this._hoseTo = past('firedoor') ? 0 : 1;
    this._doorOpen = this._doorTo = past('firedoor') ? 1 : 0;
    c.fireDoor.setHose(this._hose);
    c.fireDoor.setOpen(this._doorOpen); // (the set moves the door's colliders with it)
    // the water: still, before the mistake; after it the waterline is a few metres behind the hero and coming
    this._att = run ? 0.35 : 0;
    this._trim = attitude2(this._att).trim;
    if (run) {
      this.water.snap(Math.max(levelFor(WATER2.startDepth, A.start.x, this._trim) + WATER2.mistake, levelFor(0, x + 7, this._trim)));
      this.water.rate = riseFor(WATER2.chase, this._trim);
    } else {
      this.water.snap(levelFor(WATER2.startDepth, A.start.x, this._trim));
      this.water.rate = 0;
    }
    this.things.setEnabled('c49', beat === 'knocking');
    this.things.setEnabled('firedoor', run && !past('firedoor'));
    this.player.clearAction({ fade: 0 });
    this.player.teleport(x, z, heading);
  }

  _beginPlay(first) {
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
    if (first && !this._carry) {
      // started by itself (a link, a test): it says where it is. Coming from the cabin the chapter simply goes on.
      ui.showCard({ kicker: CH.kicker, title: PART.title, duration: 4.4, position: 'lower' });
      this._after(1.6, () => this._say(LINES2.corridor, 2.6));
    }
  }

  // ------------------------------------------------------------------------------------------- frame

  update(dt) {
    const { game } = this;
    const { input, ui } = game;
    if (this._disposed) return;
    if (game.paused) {
      this._updateKeys();
      return;
    }
    this._clock += dt;
    this._tickWaits(dt);
    this._tickLines();
    if (PAUSABLE.has(this.phase) && input.wasPressed('pause') && !ui.modal) {
      input.consume('pause');
      this._pause();
      return;
    }
    if (PLAYING.has(this.phase)) this.time += dt;

    this._applyWorld(dt);
    if (this.phase === 'roam') this._updateRoam(dt);
    else if (this.phase === 'wedge') this._updateWedge(dt);
    else if (this.phase === 'firedoor') this._updateFireDoor(dt);
    else if (this.phase === 'stairs') this._updateLunge(dt);
    this._updateSteam(dt);
    this._updateSet(dt);
    if (PLAYING.has(this.phase)) {
      this.health.update(dt);
      this._updateBreath(dt);
      this._updateHealth();
    }
    this._updateKeys();

    if (this.phase === 'climb') this._updateClimb(dt);
    else this.player.update(dt, this.cam.getYaw());
    this._updateHero();
    this.hero.update(dt);
    this._updatePell(dt);
    const p = this.player.position;
    if (this.player.waterDepth > 0.05) this.flood.wake(p.x, p.z, this.player.speed);
    this.corridor.update(dt, this.time);
    this.flood.update(dt, this.time);
    if (this._shots) {
      this._shotT += dt;
      placeShot(this.camera, this.room, shotAt(this._shots, this._shotT), this._shotT, -Infinity, game.shake);
    } else if (this.cam.enabled) {
      this.cam.waterLevel = this.flood.level;
      this.cam.update(dt);
    }
    const under = this.flood.isUnderwater(this.camera.getWorldPosition(_v));
    ui.setUnderwater(under);
    game.audio.setUnderwater(under);
  }

  /** The ship's attitude, the water, the lamps and the music, from where the story is. */
  _applyWorld(dt) {
    const run = RUN_BEATS.has(this.beat) || this.beat === 'mistake' || this.beat === 'climb';
    // after the mistake the ship goes further down by the bow, slowly, for as long as the run lasts
    if (run && dt > 0) this._att = Math.min(1, this._att + dt / 90);
    const a = attitude2(this._att);
    this._trim = a.trim;
    applyAttitude(this.room, a.list, a.trim);
    if (this._heldWater === null && PLAYING.has(this.phase)) this.water.update(dt);
    this.flood.setLevel(this.water.level);
    const p = this.player.position;
    this.player.waterDepth = this.flood.depthAt(p.x, p.z);

    // the lamps die from the bow as the water reaches them; the water is lit by the nearest one still burning
    const lights = this.corridor.lights;
    const dead = lampsDead(this.water.level, this._trim);
    if (dead !== this._lamps) {
      if (this._lamps >= 0 && dead > this._lamps) {
        this.game.audio.play('lightFlicker', { intensity: 0.8 });
        this.game.shake.add(0.06);
      }
      this._lamps = dead;
      lights.setDead(dead);
    }
    lights.setShadowNear(p.x);
    if (this._pell) lights.setFillNear(this.pell.group.position.x);
    lights.setFlicker(run ? 0.35 : 0.12);
    let near = null;
    for (let i = dead; i < CORRIDOR.lamps.length; i++) {
      const x = CORRIDOR.lamps[i];
      if (near === null || Math.abs(x - p.x) < Math.abs(near - p.x)) near = x;
    }
    this.flood.setLight({ position: this._lampPos.set(near ?? p.x, CORRIDOR.height - 0.15, 0), color: PALETTE.emergencyRed, intensity: near === null ? 0.08 : 0.55 });

    const audio = this.game.audio;
    audio.setFlood(clamp(this.player.waterDepth / 1.6));
    audio.setMusicIntensity(MUSIC[this.beat] ?? 0.3);
  }

  _setBeat(beat) {
    this.beat = beat;
    this._refreshObjectives();
  }

  // ------------------------------------------------------------------------------------------- roaming

  _setupThings() {
    const fs = A.fireDoorStand;
    this.things.add({
      id: 'c49',
      position: { x: A.knockStand.x, z: A.knockStand.z },
      radius: 1.15,
      front: false,
      prompt: 'Look under the door',
      enabled: false,
      onInteract: () => this._wedgeSequence(),
    });
    this.things.add({
      id: 'firedoor',
      position: { x: fs.x, z: fs.z },
      radius: 1.0,
      front: false,
      prompt: 'Clear the fire door',
      enabled: false,
      onInteract: () => this._fireDoorSequence(),
    });
    this.things.enabled = false;
  }

  _updateRoam(dt) {
    const { ui, input, audio } = this.game;
    const p = this.player;
    const x = p.position.x;
    const c = this.corridor;
    const item = this.things.update(p, input, ui);
    if (this.phase !== 'roam') return; // F started something

    // before the mistake nothing drives the hero aft: the cart is in the way, and the sign says the other way
    if (!RUN_BEATS.has(this.beat) && c.cart.push < 1 && x < CORRIDOR.cart.x + 1.3 && this._clock - (this._said.cartAt ?? -99) > 9) {
      this._said.cartAt = this._clock;
      this._say(LINES2.cartEarly, 2.8, true);
    }
    if (this.beat === 'sign') {
      this._mark(c.sealedDoor.chalk.x - 0.1, 1.35, 0, 'Boat deck');
      if (x > 12 && this._once('deeper')) this._say(LINES2.deeper, 2.8);
      if (x > A.sealedStand.x - 1.3) this._sealedSequence();
    } else if (this.beat === 'knocking') {
      // something heavy bumps the inside of C-49, again and again, until the hero does something about it
      const close = x < KNOCK.x + 2.4;
      this._thud -= dt;
      if (close && this._thud <= 0) {
        this._thud = 3.4;
        c.knockDoor.thud(1);
        audio.play('doorThump', { intensity: 0.9 });
        this.game.shake.add(0.05);
        if (this._once('knocking')) {
          this._say(LINES2.knocking, 2.2, true);
          this._refreshObjectives();
        }
      }
      if (item && item.id === 'c49') ui.setMarker(null);
      else if (this._said.knocking) this._mark(c.knockDoor.handle.x, 1.2, c.knockDoor.handle.z, 'C-49');
      else this._markAft();
      // the hero does not walk away from someone shut in a flooding cabin
      if (x < KNOCK.x - 2.6) {
        p.position.x = KNOCK.x - 2.6;
        if (this._clock - (this._said.leaveAt ?? -99) > 6) {
          this._said.leaveAt = this._clock;
          this._say(LINES2.leave, 2.4, true);
        }
      }
    } else {
      // the run
      this._updateCart(dt);
      const beat = this.beat;
      if (beat === 'run' && x < CORRIDOR.luggage[0].x + 2.2) this._setBeat('luggage');
      if (this.beat === 'luggage') {
        // standing on the floor the cases are jumped; once the water has lifted them they are shoved aside
        if (this._once('luggage')) ui.toast(fill(this._luggage.some((l) => !l.afloat) ? HINTS2.luggage : HINTS2.luggageAfloat), { duration: 3.2 });
        if (x < CORRIDOR.luggage[CORRIDOR.luggage.length - 1].x - 0.8) this._setBeat('cart');
      }
      if (this.beat === 'cart' && c.cart.push >= 1) this._setBeat('steam');
      if (this.beat === 'steam') {
        if (x < CORRIDOR.steam.x + 3.2 && this._once('steam')) {
          this._say(LINES2.steam, 2, true);
          ui.toast(fill(HINTS2.steam), { duration: 3 });
        }
        if (x < CORRIDOR.steam.x - 1.2) this._setBeat('firedoor');
      }
      if (this.beat === 'steward' && x < CORRIDOR.fireDoor.x - 0.7 && !this._pell && this._once('pell')) {
        // the steward is only there to be seen while the foot of the stairs is still fit to walk on: a hero who took
        // too long finds the water there already, and nobody
        if (this.flood.depthAt(A.pellStart.x, 0) < 0.45) this._stewardSequence();
        else this._setBeat('stairs');
      }
      if ((this.beat === 'steward' || this.beat === 'stairs') && x < A.stairsFoot.x + 0.8) this._lungeSequence();
      if (this.phase !== 'roam') return;
      if (item) ui.setMarker(null);
      else if (this.beat === 'firedoor') this._mark(c.fireDoor.handles.x, c.fireDoor.handles.y, c.fireDoor.handles.z, 'Fire door');
      else this._markAft();
    }
  }

  _markAft() {
    const x = Math.max(A.stairsFoot.x, this.player.position.x - 9);
    this._mark(x, 1.3, 0, x === A.stairsFoot.x ? 'Stairs' : 'Aft');
  }

  /** Point at a corridor-local spot: a gem on it in view, an arrow at the edge of the screen when it is not. */
  _mark(x, y, z, label) {
    const { ui, viewport } = this.game;
    _v.set(x, y, z);
    this.corridor.group.localToWorld(_v);
    ui.setMarker(markerPosition(this.camera, _v, viewport, _mark), { label });
  }

  _once(id) {
    if (this._said[id]) return false;
    this._said[id] = true;
    return true;
  }

  _refreshObjectives() {
    const i = BEATS2.indexOf(this.beat);
    const at = (name) => BEATS2.indexOf(name);
    const knocking = this.beat === 'knocking' && !!this._said.knocking;
    this.game.ui.setObjectives(
      [
        { id: 'bow', text: fill(OBJECTIVES2.bow), done: i > at('sign'), active: i === at('sign'), hint: i === at('sign') ? HINTS2.bow : undefined },
        { id: 'aft', text: fill(OBJECTIVES2.aft), done: knocking || i > at('knocking'), active: this.beat === 'sealed' || (this.beat === 'knocking' && !knocking) },
        {
          id: 'wedge',
          text: fill(i >= at('wedge') ? OBJECTIVES2.wedge : OBJECTIVES2.knock),
          done: i > at('wedge'),
          active: knocking || this.beat === 'wedge',
          hint: this.beat === 'wedge' ? HINTS2.wedge : undefined,
        },
        { id: 'run', text: fill(i >= at('steward') ? OBJECTIVES2.stairs : OBJECTIVES2.run), done: this.phase === 'climb' || this.phase === 'complete', active: i >= at('mistake') },
      ].filter((o) => o.done || o.active),
      { title: PART.title },
    );
  }

  // ---------------------------------------------------------------------------------- beat 2: the sealed door

  async _sealedSequence() {
    const p = this.player;
    this.phase = 'sealed';
    this._setBeat('sealed');
    p.inputEnabled = false;
    this.things.enabled = false;
    this.game.ui.setMarker(null);
    this.game.ui.showPrompt(null);
    await p.walkTo(A.sealedStand.x, A.sealedStand.z, { heading: A.sealedStand.ry });
    if (!this._still('sealed')) return;
    this._setShots(SEALED_SHOTS);
    this.game.audio.play('groan', { intensity: 0.7 });
    this._say(LINES2.sealed, 3, true);
    await this._wait(3.6);
    if (!this._still('sealed')) return;
    this._say(LINES2.aft, 2.6);
    await this._wait(2.4);
    if (!this._still('sealed')) return;
    this._endShots(0.9);
    this.phase = 'roam';
    this._setBeat('knocking');
    this.things.setEnabled('c49', true);
    this.things.enabled = true;
    this.game.ui.flashObjective('bow');
    this.game.audio.play('objective');
    p.inputEnabled = true;
  }

  // ------------------------------------------------------------------------------------ beat 4: the wedge

  async _wedgeSequence() {
    const p = this.player;
    this.phase = 'wedge';
    this._setBeat('wedge');
    saveCheckpoint('wedge', this.health.value);
    p.inputEnabled = false;
    p.jumpEnabled = false;
    this.things.enabled = false;
    this.game.ui.setMarker(null);
    this.game.ui.showPrompt(null);
    await p.walkTo(A.knockStand.x, A.knockStand.z, { heading: A.knockStand.ry });
    if (!this._still('wedge')) return;
    this._say(LINES2.like, 2.6, true);
    this.rockTask.reset();
    this.pullTask.reset();
    this.task = this.rockTask;
    this._aim(A.knockStand.ry + 0.5, 0.42);
  }

  _updateWedge(dt) {
    const { ui, input, audio, shake } = this.game;
    const p = this.player;
    const door = this.corridor.knockDoor;
    const t = this.task;
    if (!t) return; // still walking up to it
    t.step(dt, readInput(input, this._snap));
    if (t === this.rockTask) {
      door.setWedge(t.progress * 0.7);
      if (t.hit) {
        p.playAction('kick', { fade: 0.06 });
        door.rockWedge?.(t.hits % 2 ? 1 : -1);
        audio.play('woodCrack', { intensity: 0.3 + 0.5 * t.progress, volume: 0.7 });
        shake.add(0.05);
        ui.pulseMash(1);
      }
      if (t.slip) {
        this._slips++;
        audio.play('uiBack', { volume: 0.6 });
      }
      if (t.complete) {
        this.task = this.pullTask;
        return;
      }
      ui.showMash({ label: 'Rock the wedge loose', progress: t.progress, stage: 0, stages: 2, keys: t.keys(), hint: input.isDown('interact') ? 'Rock it: A, D, A, D' : 'Hold F to grip the wedge' });
    } else {
      door.setWedge(0.7 + 0.3 * t.progress);
      if (t.hit) {
        p.playAction('pullHandle', { fade: 0.06 });
        audio.play('wardrobePull', { intensity: t.progress });
        shake.add(0.1);
        ui.pulseMash(1.5);
      }
      if (t.slip) this._slips++;
      if (t.complete) {
        this._mistake();
        return;
      }
      ui.showMash({ label: 'Pull the wedge out', progress: t.progress, stage: 1, stages: 2, keys: t.keys(), hint: t.holding ? 'Pull with S' : 'Hold SHIFT: a foot on the frame' });
    }
  }

  // ---------------------------------------------------------------------------------- beat 5: the mistake

  async _mistake() {
    const { ui, audio, shake, input } = this.game;
    const p = this.player;
    const door = this.corridor.knockDoor;
    this.task = null;
    this.phase = 'mistake';
    this._setBeat('mistake');
    ui.flashObjective('wedge');
    door.pullWedge();
    if (door.wedge) door.wedge.visible = false;
    audio.play('woodCrack', { intensity: 1 });
    this._setShots(MISTAKE_SHOTS);
    ui.showMash({ label: 'Brace!', progress: 0, stage: 0, stages: 1, keys: [{ key: 'Shift', state: 'hold' }], hint: HINTS2.brace });
    await this._wait(0.35);
    if (!this._still('mistake')) return;
    // the cabin was full to the ceiling: the door goes, and the sea it was holding comes out in one piece
    door.burstOpen();
    audio.play('doorBurst', { intensity: 1 });
    audio.play('waterSurge', { intensity: 1 });
    shake.add(0.7);
    this.flood.surge(1.6, { x: KNOCK.x, z: CORRIDOR.halfZ - 0.1 });
    this.flood.splash(KNOCK.x, 0.3, 1.5);
    this.water.raiseBy(WATER2.mistake, 1.4);
    await this._wait(MISTAKE.wave);
    if (!this._still('mistake')) return;
    ui.hideMash();
    if (input.isDown('brace')) {
      p.playAction('braceWave', { loop: true, fade: 0.1 });
      await this._wait(1.3);
    } else {
      // swept off the feet and carried toward the bow
      this._hurt(10, 'swept');
      this._slips++;
      p.playAction('knockdown', { fade: 0.08 });
      audio.play('bubbles', { intensity: 0.8 });
      p.walkTo(Math.min(A.sealedStand.x, p.position.x + MISTAKE.swept), 0, { speed: 2.4, heading: p.heading });
      ui.toast(fill('Swept away! Hold SHIFT to brace when the water comes.'), { duration: 3.4, tone: 'warn' });
      await this._wait(MISTAKE.knockdown);
    }
    if (!this._still('mistake')) return;
    this._say(LINES2.mistake, 2.6, true);
    await this._wait(1.4);
    if (!this._still('mistake')) return;
    // from here the water does not stop: it climbs the slope after the hero
    p.clearAction({ fade: 0.25 });
    this._endShots(0.8);
    this.water.rate = riseFor(WATER2.chase, this._trim);
    this.phase = 'roam';
    this._setBeat('run');
    this.things.setEnabled('c49', false);
    this.things.setEnabled('firedoor', true);
    this.things.enabled = true;
    p.inputEnabled = true;
    p.jumpEnabled = true;
    this.cam.yaw = AFT;
    this._say(LINES2.run, 1.4, true);
    ui.toast(fill('Run aft! Hold SHIFT to sprint.'), { duration: 3, tone: 'warn' });
  }

  // --------------------------------------------------------------------------------------- 6b: the cart

  /** Shoulder to the cart: Shift and W held together in front of it. Letting go lets it roll back. */
  _updateCart(dt) {
    const { ui, input, audio } = this.game;
    const p = this.player;
    const cart = this.corridor.cart;
    if (cart.push >= 1) return;
    const cx = CORRIDOR.cart.x;
    const reach = p.position.x < cx + 1.25 && p.position.x > cx - 0.2 && !p.isAirborne;
    if (!reach) {
      if (this._pushing) this._stopPushing();
      if (this._cartT > 0) {
        this._cartT = Math.max(0, this._cartT - (dt * CART.hold) / CART.back);
        cart.setPush(this._cartT / CART.hold);
      }
      return;
    }
    if (this._once('cart')) {
      this._say(LINES2.cart, 1.8, true);
      if (this.beat !== 'cart') this._setBeat('cart');
    }
    const pushing = input.isDown('brace') && input.isDown('forward');
    if (pushing !== this._pushing) {
      if (pushing) {
        this._pushing = true;
        p.inputEnabled = false;
        p.face(AFT, { duration: 0.2 });
        p.playAction('brace', { loop: true, fade: 0.15 });
        audio.play('scrape', { intensity: 0.7 });
      } else this._stopPushing();
    }
    this._cartT = clamp(this._cartT + (pushing ? dt : (-dt * CART.hold) / CART.back), 0, CART.hold);
    const k = this._cartT / CART.hold;
    cart.setPush(k);
    if (k >= 1) {
      this._stopPushing();
      ui.hideMash();
      audio.play('impact', { intensity: 0.6 });
      this.game.shake.add(0.2);
      return;
    }
    ui.showMash({
      label: 'Shoulder the cart aside',
      progress: k,
      stage: 0,
      stages: 1,
      keys: [{ key: 'Shift', state: 'hold' }, { key: 'W', state: 'hold' }],
      hint: HINTS2.cart,
    });
  }

  _stopPushing() {
    this._pushing = false;
    this.player.inputEnabled = true;
    this.player.clearAction({ fade: 0.2 });
    if (this.corridor.cart.push < 1) this.game.ui.hideMash();
  }

  // -------------------------------------------------------------------------------------- 6c: the steam

  /** The pipe vents in pulses. Walking into the jet costs health and a shove back the way the hero came. */
  _updateSteam(dt) {
    const steam = this.corridor.steam;
    if (!PLAYING.has(this.phase)) {
      if (steam.on) steam.setOn(false);
      return;
    }
    this._steamT += dt;
    // a pipe under water does not vent steam across a corridor: once the sea covers the break it is drowned
    const drowned = this.flood.depthAt(CORRIDOR.steam.x, 0) > CORRIDOR.steam.y - 0.1;
    if (drowned && this._once('steamDrowned')) this.game.audio.play('bubbles', { intensity: 0.5, volume: 0.6 });
    const on = !drowned && this._steamT % (STEAM.on + STEAM.off) < STEAM.on;
    if (on !== steam.on) {
      steam.setOn(on);
      const d = Math.abs(this.player.position.x - CORRIDOR.steam.x);
      if (on && d < 14) this.game.audio.play('steam', { intensity: clamp(1 - d / 14, 0.15, 1) });
    }
    this._steamHit = Math.max(0, this._steamHit - dt);
    const p = this.player;
    if (on && this.phase === 'roam' && this._steamHit <= 0 && !p.isScripted && inZone(steam.zone, p.position.x, p.position.z)) {
      this._steamHit = 1.4;
      this._hurt(15, 'steam');
      this._slips++;
      p.playAction('flinch', { fade: 0.06 });
      p.walkTo(p.position.x + STEAM.shove, p.position.z, { speed: 3.2, heading: p.heading });
      this.game.audio.play('gasp', { pitch: 1.05 });
      this.game.ui.toast(fill('Scalded! Wait for the steam to stop.'), { duration: 2.6, tone: 'warn' });
    }
  }

  // ------------------------------------------------------------------------------------ 6d: the fire door

  async _fireDoorSequence() {
    const p = this.player;
    const s = A.fireDoorStand;
    this.phase = 'firedoor';
    this._setBeat('firedoor');
    saveCheckpoint('firedoor', this.health.value);
    p.inputEnabled = false;
    p.jumpEnabled = false;
    this.things.enabled = false;
    this.game.ui.setMarker(null);
    this.game.ui.showPrompt(null);
    if (this._pushing) this._stopPushing();
    await p.walkTo(s.x, s.z, { heading: s.ry });
    if (!this._still('firedoor')) return;
    if (this._once('hose')) this._say(LINES2.hose, 2.2, true);
    this.hoseTask.reset();
    this.task = this.hoseTask;
  }

  _updateFireDoor(dt) {
    const { ui, input, audio, shake } = this.game;
    const p = this.player;
    const t = this.hoseTask;
    if (this.task !== t) return;
    t.step(dt, readInput(input, this._snap));
    if (t.hit) {
      ui.pulseMash(1.2);
      if (t.index === 1) {
        this._hoseTo = 0; // the loop comes off
        p.playAction('pullHandle', { fade: 0.06 });
        audio.play('scrape', { intensity: 0.5 });
      } else if (t.index === 2) {
        p.playAction('gripHandle', { loop: true, fade: 0.1 });
        audio.play('doorRattle', { intensity: 0.6 });
      }
    }
    if (t.slip) {
      this._slips++;
      this._hoseTo = 1; // it snags again
      p.clearAction({ fade: 0.2 });
      audio.play('uiBack', { volume: 0.7 });
    }
    if (t.complete) {
      this.task = null;
      ui.hideMash();
      this._hoseTo = 0;
      this._doorTo = 1;
      p.playAction('ramDoor', { fade: 0.05 });
      audio.play('doorBurst', { intensity: 0.7 });
      shake.add(0.3);
      this.things.setEnabled('firedoor', false);
      // (the way is clear once the leaves are most of the way round: the set frees its colliders at 0.85)
      this._after(0.7, () => {
        if (!this._still('firedoor')) return;
        p.clearAction({ fade: 0.2 });
        this.phase = 'roam';
        this._setBeat('steward');
        this.things.enabled = true;
        p.inputEnabled = true;
        p.jumpEnabled = true;
      });
      return;
    }
    ui.showMash({ label: 'The fire door', progress: t.index / t.sequence.length, stage: t.index, stages: t.sequence.length, keys: t.keys(), hint: HINTS2.firedoor });
  }

  // ------------------------------------------------------------------------------- beat 7: the steward

  _stewardSequence() {
    const s = A.pellStart;
    this._setBeat('steward');
    this._pell = { t: 0 };
    this.pell.group.visible = true;
    this.pell.group.position.set(s.x, 0, s.z);
    this.pell.group.rotation.y = AFT;
    this.pell.play('walk', { fade: 0 });
    this.lantern.intensity = LANTERN;
    this._say(LINES2.shout, 1.8, true);
    this.hero.setMouth('shout');
    this._after(1.6, () => this.hero.setMouth('closed'));
  }

  /** He walks to the foot of the stairs and up them, the lantern with him, and does not look round. */
  _updatePell(dt) {
    const s = this._pell;
    if (!s) return;
    s.t += dt;
    const g = this.pell.group;
    const foot = ST.x;
    const top = A.pellTop;
    const walk = (A.pellStart.x - foot) / 1.25; // seconds to the foot of the stairs
    if (s.t < walk) g.position.set(A.pellStart.x - 1.25 * s.t, 0, lerp(A.pellStart.z, 0, s.t / walk));
    else {
      const k = clamp((s.t - walk) / 4.2);
      g.position.set(lerp(foot, top.x, k), top.y * k, 0);
      if (k >= 1) {
        this._pell = null;
        g.visible = false;
        this.lantern.intensity = 0;
        if (this.beat === 'steward') this._setBeat('stairs');
        return;
      }
    }
    this.pell.update(dt);
    this.lantern.position.set(g.position.x - 0.25, g.position.y + 1.05, g.position.z + 0.28);
    this.lantern.intensity = LANTERN * (1 + 0.12 * Math.sin(this._clock * 9));
  }

  // --------------------------------------------------------------------------------- beat 8: the stairs

  _lungeSequence() {
    const { ui, audio, shake } = this.game;
    const p = this.player;
    this.phase = 'stairs';
    this._setBeat('stairs');
    p.inputEnabled = false;
    p.jumpEnabled = false;
    this.things.enabled = false;
    ui.setMarker(null);
    ui.showPrompt(null);
    if (this._pushing) this._stopPushing();
    // The surge takes the hero's legs at the foot of the stairs. The sea comes up with it ONCE: a second try is
    // the same water, not another wave (a hero who kept missing used to fill the corridor by trying).
    this.flood.surge(1.4, { x: p.position.x + 4, z: 0 });
    this.flood.splash(p.position.x, p.position.z, 1.2);
    if (this._once('surge')) this.water.raiseBy(0.22, 0.9);
    audio.play('waterSurge', { intensity: 0.9 });
    shake.add(0.5);
    // afloat in deep water there are no legs to take: the hero is carried, and reaches for the banister just the same
    if (!p.isFloating) p.playAction('knockdown', { fade: 0.08 });
    this._lines.queue.length = 0; // nothing said earlier may come out after this
    this._lunge = { t: 0 };
  }

  _updateLunge(dt) {
    const { ui, input } = this.game;
    const L = this._lunge;
    if (!L) return;
    L.t += dt;
    if (input.wasPressed('interact')) input.consume('interact');
    // both keys down at the same moment: holding W (the player arrives with it held) and pressing F counts
    if (input.isDown('forward') && input.isDown('interact')) {
      this._lungeWon();
      return;
    }
    if (L.t >= LUNGE.window) {
      this._lungeLost();
      return;
    }
    ui.showMash({
      label: 'The banister!',
      progress: 1 - L.t / LUNGE.window,
      stage: 0,
      stages: 1,
      // (a key already held shows as held, so the strip says which one is still missing)
      keys: [{ key: 'W', state: input.isDown('forward') ? 'hold' : 'next' }, { key: 'F', state: input.isDown('interact') ? 'hold' : 'next' }],
      hint: HINTS2.lunge,
    });
  }

  async _lungeLost() {
    const { ui, audio } = this.game;
    const p = this.player;
    this._lunge = null;
    ui.hideMash();
    this._hurt(5, 'swept');
    this._slips++;
    audio.play('bubbles', { intensity: 0.7 });
    ui.toast(fill('Missed it! W and F together.'), { duration: 2.6, tone: 'warn' });
    await p.walkTo(p.position.x + LUNGE.swept, 0, { speed: 2.6, heading: AFT });
    if (!this._still('stairs')) return;
    p.clearAction({ fade: 0.25 });
    this.phase = 'roam';
    p.inputEnabled = true;
  }

  /** A hand on the banister: out of the water, past the tally marks, up the stairs. */
  _lungeWon() {
    const { ui, audio } = this.game;
    const p = this.player;
    this._lunge = null;
    this.task = null;
    this.phase = 'climb';
    this._setBeat('climb');
    this.water.rate = 0;
    ui.hideMash();
    ui.showPrompt(null);
    ui.showControls(false);
    ui.showHUD(false); // a cutscene from here: no objectives, no health bar
    ui.setBreath(null);
    ui.setDanger(0);
    ui.setLetterbox(true, 0.8);
    audio.play('objective');
    audio.play('gasp');
    p.inputEnabled = false;
    p.clearAction({ fade: 0.2 });
    // THE SCENE FOLLOWS THE WATER. How deep it stands at the foot of the stairs decides what is shown:
    //   shallow   the hero has a hand on the banister, standing; the chalk tally on the wall is read, then the climb
    //   deep      the tally is under water: nothing is read, nothing is said; the hero is afloat at the surface and
    //             hauls straight up the stairs out of it
    const depth = this.flood.depthAt(A.stairsFoot.x, 0);
    const lift = p.position.y; // how far the lifebelt has the hero off the floor right now
    const read = depth < LUNGE.tallyDepth;
    p.teleport(A.stairsFoot.x, 0, AFT);
    this.hero.group.position.y = lift;
    this._climbFrom = lift;
    this._lines.queue.length = 0;
    ui.clearSubtitle();
    if (read) {
      this.hero.play('idle', { fade: 0.3 });
      this.hero.setLookTarget(this.corridor.group.localToWorld(_v.set(CORRIDOR.tally.x, 1.4, CORRIDOR.halfZ)));
      this._climb = 0;
      this._setShots(CLIMB_SHOTS);
      this._after(1.2, () => this._say(LINES2.tally, 3, true));
    } else {
      this.hero.play('tread', { fade: 0.2 });
      this._climb = CLIMB_AT - 0.6; // a moment in the water at the banister, then straight up
      this._setShots(CLIMB_DEEP_SHOTS); // (from the landing: every camera in the corridor would be under water)
    }
  }

  /** The cutscene up the stairs: the hero is moved by hand (the floor of the game is flat; the stairs are scenery). */
  _updateClimb(dt) {
    if (this._climb < 0) return;
    this._climb += dt;
    const t = this._climb;
    const g = this.hero.group;
    if (t > CLIMB_AT) {
      if (this.hero.current !== 'walk') {
        this.hero.setLookTarget(null);
        this.hero.play('walk', { fade: 0.35 });
        this.hero.setSpeed(0.7);
      }
      const k = clamp((t - CLIMB_AT) / 4.6);
      // up the slope of the stairs, never below where the water was holding the hero
      g.position.set(lerp(A.stairsFoot.x, ST.x - ST.run, k), Math.max(this._climbFrom, ST.rise * smoothstep(0.08, 1, k)), 0);
      g.rotation.y = AFT;
    }
    if (t > CLIMB_AT + 3.4 && this._climb < 1e3) {
      this._climb = 1e3; // once
      this._complete();
    }
  }

  async _complete() {
    const { ui, audio } = this.game;
    audio.stopMusic({ fade: 2 });
    await ui.fade(1, 1.6);
    if (this._disposed) return;
    this.phase = 'complete';
    this._climb = -1;
    ui.showHUD(false);
    ui.setLetterbox(false, 0);
    ui.clearSubtitle();
    audio.play('levelComplete');
    // the end of chapter 1: the figures are those of both its parts, the cabin and this corridor
    const total = recordPart(1, 2, { time: this.time, damage: this.health.taken, cleanTasks: this._slips === 0 ? 4 : Math.max(0, 4 - this._slips), tasks: 4 });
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
      nextTitle: CHAPTERS[1] ? CHAPTERS[1].title : null,
      onContinue: this.onContinue ? () => this.onContinue() : undefined,
      onReplay: () => (this.onReplayChapter || this.onRestart)?.(null),
      onMenu: () => this.onQuit?.(),
    });
  }

  // ------------------------------------------------------------------------------------------- the set

  /** What the level moves in the set every frame: the hose, the fire door's leaves, the cases on the water. */
  _updateSet(dt) {
    const fd = this.corridor.fireDoor;
    if (this._hose !== this._hoseTo) {
      this._hose = Math.abs(this._hose - this._hoseTo) < 0.01 ? this._hoseTo : damp(this._hose, this._hoseTo, 9, dt);
      fd.setHose(this._hose);
    }
    if (this._doorOpen !== this._doorTo) {
      this._doorOpen = Math.abs(this._doorOpen - this._doorTo) < 0.01 ? this._doorTo : damp(this._doorOpen, this._doorTo, 5, dt);
      fd.setOpen(this._doorOpen);
    }
    this._updateLuggage(dt);
  }

  /**
   * The cases. Standing on the floor in shallow water a case is an obstacle: it blocks, and is jumped. Once the
   * water at it is deeper than a jump allows it is AFLOAT, and then it is a body in the water like the hero: wading
   * into it shoves it along and swings it round, the hero is held back while doing so, the walls and the other
   * cases stop it, and a case with nowhere left to go turns lengthwise along a wall so that the hero squeezes past.
   * It never lets the hero through as if it were not there, and it never traps the hero.
   */
  _updateLuggage(dt) {
    const p = this.player;
    const px = p.position.x;
    const pz = p.position.z;
    const c = this.corridor;
    const list = this._luggage;
    const reach = HERO.radius + 0.06;
    // how far aft a floating case can go: up to whatever still bars the corridor
    const aftEnd = c.cart.push < 1 ? CORRIDOR.cart.x + 0.85 : this._doorOpen < 0.85 ? CORRIDOR.fireDoor.x + 0.35 : A.stairsFoot.x + 0.3;
    const bowEnd = CORRIDOR.sealedDoor.x - 0.5;
    let drag = 1;
    for (let i = 0; i < list.length; i++) {
      const l = list[i];
      const depth = this.flood.depthAt(l.x, l.z);
      const afloat = depth > AFLOAT;
      if (afloat !== l.afloat) {
        l.afloat = afloat;
        l.box.enabled = !afloat;
        if (!afloat) this._groundCase(l);
      }
      if (afloat && dt > 0) {
        // the hero against the case's footprint (a box turned by its yaw), unless jumping clear over it
        const over = p.isAirborne && p.state.y > 0.25;
        const cs = Math.cos(l.yaw);
        const sn = Math.sin(l.yaw);
        const dx = px - l.x;
        const dz = pz - l.z;
        const lx = dx * cs - dz * sn;
        const lz = dx * sn + dz * cs;
        const qx = clamp(lx, -l.hx, l.hx);
        const qz = clamp(lz, -l.hz, l.hz);
        let nx = lx - qx;
        let nz = lz - qz;
        let d = Math.hypot(nx, nz);
        if (d < 1e-4) {
          // the hero's centre is over the case: out by the nearer face
          const ex = l.hx - Math.abs(lx);
          const ez = l.hz - Math.abs(lz);
          if (ex < ez) {
            nx = lx >= 0 ? 1 : -1;
            nz = 0;
            d = -ex;
          } else {
            nx = 0;
            nz = lz >= 0 ? 1 : -1;
            d = -ez;
          }
        } else {
          nx /= d;
          nz /= d;
        }
        const touching = !over && d < reach;
        if (touching) {
          // world direction from the case to the hero; the case is shoved the other way
          const wx = nx * cs + nz * sn;
          const wz = -nx * sn + nz * cs;
          const move = Math.min(reach - d, 3.2 * dt);
          l.x -= wx * move;
          l.z -= wz * move;
          const shove = Math.max(0.35, p.speed);
          l.vx = damp(l.vx, -wx * shove * 0.6, 8, dt);
          l.vz = damp(l.vz, -wz * shove * 0.6, 8, dt);
          // a push off its middle swings it round (torque about the vertical = arm x force)
          const ax = qx * cs + qz * sn;
          const az = -qx * sn + qz * cs;
          l.w += (az * -wx - ax * -wz) * 9 * shove * dt;
          drag = Math.min(drag, 0.5);
          if (l.touch <= 0) {
            this.flood.splash(l.x, l.z, 0.55);
            this.game.audio.play('doorThump', { intensity: 0.3, volume: 0.5, pitch: 1.3 });
          }
          l.touch = 0.5;
          this.flood.wake(l.x, l.z, shove);
        } else l.touch = Math.max(0, l.touch - dt);
        // it drifts on, slowing; the flood carries it gently aft
        l.x += (l.vx - 0.05) * dt;
        l.z += l.vz * dt;
        l.yaw += l.w * dt;
        const k = Math.exp(-2.6 * dt);
        l.vx *= k;
        l.vz *= k;
        l.w *= Math.exp(-2.2 * dt);
        this._confineCase(l, aftEnd, bowEnd);
        // nowhere left to go and the hero still against it: it turns lengthwise and slides to the wall
        if (touching) {
          const lx2 = (px - l.x) * Math.cos(l.yaw) - (pz - l.z) * Math.sin(l.yaw);
          const lz2 = (px - l.x) * Math.sin(l.yaw) + (pz - l.z) * Math.cos(l.yaw);
          const still = Math.hypot(lx2 - clamp(lx2, -l.hx, l.hx), lz2 - clamp(lz2, -l.hz, l.hz));
          if (still < reach - 0.04) {
            const side = l.z !== pz ? Math.sign(l.z - pz) : i % 2 ? 1 : -1;
            l.z += side * 1.3 * dt;
            // toward the nearer of the two lengthwise headings
            const goal = Math.round((l.yaw - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2;
            l.yaw += clamp(goal - l.yaw, -2.6 * dt, 2.6 * dt);
            l.w = 0;
            this._confineCase(l, aftEnd, bowEnd);
            drag = Math.min(drag, 0.4);
          }
        }
      }
    }
    // the cases keep apart from one another
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (!a.afloat && !b.afloat) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        const min = 0.42 + 0.42;
        if (d >= min || d < 1e-4) continue;
        const push = (min - d) / d;
        const ka = a.afloat ? (b.afloat ? 0.5 : 1) : 0;
        const kb = b.afloat ? (a.afloat ? 0.5 : 1) : 0;
        a.x -= dx * push * ka;
        a.z -= dz * push * ka;
        b.x += dx * push * kb;
        b.z += dz * push * kb;
        if (a.afloat) this._confineCase(a, aftEnd, bowEnd);
        if (b.afloat) this._confineCase(b, aftEnd, bowEnd);
      }
    }
    p.drag = drag;
    for (let i = 0; i < list.length; i++) {
      const l = list[i];
      const o = l.object;
      const lift = l.afloat ? Math.max(0, this.flood.depthAt(l.x, l.z) - 0.16) : 0;
      o.position.set(l.x, l.home.y + lift + (lift > 0 ? 0.012 * Math.sin(this._clock * 1.7 + i * 2.1) : 0), l.z);
      o.rotation.y = l.home.yaw + l.yaw;
      o.rotation.z = l.home.roll + (lift > 0 ? 0.05 * Math.sin(this._clock * 1.1 + i) : 0);
    }
  }

  /** Keep a floating case inside the corridor: between the walls, and between whatever closes it fore and aft. */
  _confineCase(l, aftEnd, bowEnd) {
    const cs = Math.abs(Math.cos(l.yaw));
    const sn = Math.abs(Math.sin(l.yaw));
    const ez = sn * l.hx + cs * l.hz; // half extent across the corridor
    const ex = cs * l.hx + sn * l.hz; // ...and along it
    const zmax = Math.max(0, CORRIDOR.halfZ - ez - 0.02);
    if (Math.abs(l.z) > zmax) {
      l.z = clamp(l.z, -zmax, zmax);
      l.vz = 0;
    }
    if (l.x < aftEnd + ex) {
      l.x = aftEnd + ex;
      l.vx = Math.max(0, l.vx);
    } else if (l.x > bowEnd - ex) {
      l.x = bowEnd - ex;
      l.vx = Math.min(0, l.vx);
    }
  }

  /** The water has left a case (tests only: in play it never falls): it stands on the floor where it is, square again. */
  _groundCase(l) {
    l.yaw = 0;
    l.vx = l.vz = l.w = 0;
    const b = l.box;
    b.min.x = l.x - l.hx;
    b.max.x = l.x + l.hx;
    b.min.z = Math.max(-CORRIDOR.halfZ, l.z - l.hz);
    b.max.z = Math.min(CORRIDOR.halfZ, l.z + l.hz);
  }

  /** Every case back where the set put it (a restart, a checkpoint, debug.skipTo). */
  _resetLuggage() {
    for (const l of this._luggage) {
      const h = l.home;
      l.x = h.x;
      l.z = h.z;
      l.yaw = 0;
      l.vx = l.vz = l.w = 0;
      l.afloat = false;
      l.touch = 0;
      l.box.enabled = true;
      l.box.min.x = h.minX;
      l.box.max.x = h.maxX;
      l.box.min.z = h.minZ;
      l.box.max.z = h.maxZ;
    }
    if (this.player) this.player.drag = 1;
  }

  _updateHero() {
    const hero = this.hero;
    const p = this.player;
    const depth = p.waterDepth;
    hero.setGroundShadow(1 - smoothstep(0.05, 0.25, depth), p.position.y);
    if (this.phase !== 'climb') hero.setWetLevel(depth - p.position.y);
  }

  // ------------------------------------------------------------------------------------------- shared plumbing

  _aim(yaw, pitch) {
    this.cam.yaw = yaw;
    this.cam.pitch = pitch;
  }

  _setShots(shots) {
    this._shots = shots;
    this._shotT = 0;
    this.cam.enabled = false;
  }

  _endShots(blend) {
    if (!this._shots) return;
    this._shots = null;
    this.cam.enabled = true;
    if (blend > 0) this.cam.blendFromCurrent(blend);
    else this.cam.snap();
  }

  _pause() {
    const { game } = this;
    const { ui } = game;
    game.setPaused(true);
    ui.showPause({
      onResume: () => {
        ui.hidePause();
        game.setPaused(false);
      },
      onRestart: () => this.onRestart?.(getProgress().checkpoint),
      onQuit: () => this.onQuit?.(),
    });
  }

  _updateKeys() {
    const { input, ui } = this.game;
    if (!ui.state.controls) return;
    ui.setKeyState({
      forward: input.isDown('forward'),
      back: input.isDown('back'),
      left: input.isDown('left'),
      right: input.isDown('right'),
      run: input.isDown('run'),
      brace: input.isDown('brace'),
      jump: input.isDown('jump'),
      interact: input.isDown('interact'),
    });
  }

  _onStep(e) {
    const { audio } = this.game;
    const d = e.depth;
    audio.play(d < 0.04 ? 'stepDry' : d < 0.35 ? 'stepWet' : 'stepWade', { volume: e.running ? 1 : 0.75, pitch: 0.92 + Math.random() * 0.16 });
    if (d < 0.03) return;
    const p = this.player.position;
    this.flood.splash(p.x, p.z, clamp(0.18 + d * 0.5 + (e.running ? 0.2 : 0), 0, 0.8));
  }

  _onLand(e) {
    const { audio } = this.game;
    const p = this.player.position;
    if (e.depth > 0.03) {
      this.flood.splash(p.x, p.z, clamp(0.35 + e.depth * 0.8 + e.speed * 0.06, 0, 1));
      audio.play('stepWet', { volume: 1, pitch: 0.82 });
    } else audio.play('stepDry', { volume: 1, pitch: 0.8 });
  }

  /** Breath, danger and drowning: the same rules as the cabin (afloat in the lifebelt until the ceiling). */
  _updateBreath(dt) {
    const { ui, audio } = this.game;
    const depth = this.player.waterDepth;
    const under = depth - this.player.position.y > FLOOD.drownDepth;
    if (under) {
      if (!this._submerged) audio.play('bubbles', { intensity: 0.8 });
      this.breath -= dt / FLOOD.breathSeconds;
    } else {
      if (this._submerged && this.breath < 0.95) audio.play('gasp');
      this.breath = Math.min(1, this.breath + dt * FLOOD.breathRecoverPerSec);
    }
    this._submerged = under;
    this.breath = Math.max(0, this.breath);
    ui.setBreath(this.breath < 0.999 ? this.breath : null);
    if (this.breath <= 0) this.health.drain('breath', dt);
    this._hurtFlash = Math.max(0, this._hurtFlash - dt * 2.2);
    // how close the waterline is behind the hero is the danger of this chapter
    const chase = RUN_BEATS.has(this.beat) ? 0.45 * (1 - smoothstep(0.1, 0.9, 1.1 - depth)) : 0;
    const danger = Math.max(chase * 0.5, smoothstep(1.15, FLOOD.drownDepth, depth) * 0.6, 1 - this.breath, this._hurtFlash * 0.7);
    ui.setDanger(danger);
    if (danger > 0.25) {
      this._heartbeat -= dt;
      if (this._heartbeat <= 0) {
        audio.play('heartbeat', { intensity: danger });
        this._heartbeat = lerp(1.05, 0.42, danger);
      }
    }
  }

  _hurt(amount, cause) {
    this.health.damage(amount, cause);
    this._hurtFlash = 1;
  }

  _updateHealth() {
    const h = this.health;
    if (h.hurt > 0) this._hurtFlash = 1;
    this.game.ui.setHealth(h.fraction);
    if (h.dead) this._die();
  }

  async _die() {
    const { ui, audio } = this.game;
    this.phase = 'dead';
    this.task = null;
    this._lunge = null;
    this.player.inputEnabled = false;
    ui.hideMash();
    ui.showPrompt(null);
    ui.setMarker(null);
    ui.clearSubtitle();
    audio.play('bubbles', { intensity: 1 });
    audio.play('gameOver');
    audio.stopMusic({ fade: 2 });
    await ui.fade(1, 2.4);
    if (this._disposed) return;
    ui.showHUD(false);
    ui.setBreath(null);
    ui.showGameOver({
      title: fill('Lost with the Meridian'),
      reason: fill(GAME_OVER2),
      onRetry: () => this.onRestart?.(getProgress().checkpoint), // from the last checkpoint
      onMenu: () => this.onQuit?.(),
    });
  }

  _say(text, duration = 2.6, urgent = false) {
    const L = this._lines;
    if (urgent) L.queue.length = 0;
    if (urgent || !this._lineBusy()) this._showLine(text, duration, urgent);
    else L.queue.push({ text, duration });
  }

  _lineBusy() {
    return this.game.ui.speaking || this._clock < this._lines.until;
  }

  _showLine(text, duration, urgent = false) {
    const { ui } = this.game;
    ui.showSubtitle(fill(text), { speaker: SPEAKER(), duration, role: 'hero', urgent });
    this._lines.until = this._clock + (ui.speaking ? 0.3 : duration + 0.35);
  }

  _tickLines() {
    const L = this._lines;
    if (L.queue.length && !this._lineBusy()) {
      const next = L.queue.shift();
      this._showLine(next.text, next.duration);
    }
  }

  _wait(seconds) {
    return new Promise((resolve) => this._waits.push({ t: seconds, resolve }));
  }

  /** Run fn after `seconds` of unpaused level time, unless the level has been torn down by then. */
  _after(seconds, fn) {
    this._wait(seconds).then(() => {
      if (!this._disposed) fn();
    });
  }

  _tickWaits(dt) {
    const w = this._waits;
    for (let i = w.length - 1; i >= 0; i--) {
      w[i].t -= dt;
      if (w[i].t <= 0) {
        const { resolve } = w[i];
        w.splice(i, 1);
        resolve();
      }
    }
  }

  _still(phase) {
    return !this._disposed && this.phase === phase;
  }

  // ------------------------------------------------------------------------------------------- debug

  /** debug.skipTo: put the world at the start of a beat (tests must not depend on walking or fast fingers). */
  _skipTo(beat) {
    if (!BEATS2.includes(beat) || this.phase === 'complete' || this.phase === 'dead') return false;
    const { ui } = this.game;
    ui.hideMash();
    ui.showPrompt(null);
    ui.setMarker(null);
    if (this._pushing) this._stopPushing();
    const where = {
      sign: { x: A.start.x, heading: BOW },
      sealed: { beat: 'sign', x: A.sealedStand.x - 1.6, heading: BOW },
      knocking: { x: KNOCK.x + 1.6 },
      wedge: { beat: 'knocking', x: A.knockStand.x, z: A.knockStand.z },
      mistake: { beat: 'knocking', x: A.knockStand.x, z: A.knockStand.z },
      run: { x: KNOCK.x - 1 },
      luggage: { x: CORRIDOR.luggage[0].x + 1.2 },
      cart: { x: CORRIDOR.cart.x + 1.0 },
      steam: { x: CORRIDOR.steam.x + 2.4 },
      firedoor: { x: A.fireDoorStand.x + 0.6 },
      steward: { x: CORRIDOR.fireDoor.x - 0.4 },
      stairs: { x: A.stairsFoot.x + 1.4 },
      climb: { beat: 'stairs', x: A.stairsFoot.x + 1.0 },
    }[beat];
    this._world({ beat: where.beat || beat, x: where.x, z: where.z || 0, heading: where.heading ?? AFT });
    this.player.inputEnabled = true;
    this.player.jumpEnabled = true;
    this.things.enabled = true;
    this.cam.enabled = true;
    this.cam.yaw = this.player.heading;
    this.cam.snap();
    this._refreshObjectives();
    if (beat === 'wedge') this._wedgeSequence();
    else if (beat === 'mistake') {
      this.phase = 'wedge';
      this._mistake();
    } else if (beat === 'climb') {
      this._lungeSequence();
      this._lungeWon();
    }
    return true;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    const { ui, audio } = this.game;
    for (const w of this._waits.splice(0)) w.resolve();
    this._offStep?.();
    this._offLand?.();
    this._offBlur?.();
    this.things.clear();
    ui.showHUD(false);
    ui.showControls(false);
    ui.hideMash();
    ui.showPrompt(null);
    ui.setMarker(null);
    ui.setBreath(null);
    ui.setHealth(null);
    ui.setDanger(0);
    ui.setUnderwater(false);
    ui.setObjectives(null);
    ui.setLetterbox(false, 0);
    ui.clearSubtitle();
    audio.setUnderwater(false);
    this.player.dispose();
    this.cam.dispose();
    this.flood.dispose();
    this.hero.dispose();
    this.pell.dispose();
    this.lantern.removeFromParent();
    this.lantern.dispose();
    this.corridor.dispose();
    this.scene.fog = null;
  }
}
