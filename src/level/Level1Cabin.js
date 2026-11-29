// =====================================================================================================
// Level1Cabin - Chapter One, "The Cabin": the knock, the lifebelt in the wardrobe, the porthole blowing in, the
// jammed door, and the wedge and the chalk mark found outside it.
//
// CONTRACT (used by states/Level1State.js and tools/e2e.mjs):
//   new Level1Cabin(game)
//   async build()                     construct the set, hero, player, camera, flood
//   scene, camera
//   start({ skipIntro })              begin: the wake-up cutscene (unless skipped) then gameplay
//   update(dt)
//   phase: 'intro' | 'explore' | 'wardrobe' | 'porthole' | 'door' | 'force' | 'escape' | 'complete' | 'dead'
//   beat: one of script.js BEATS      where the story is; the water, the room's attitude and the music follow it
//   time: number                      seconds of gameplay so far (for the results; nothing is scripted on it)
//   onRestart, onQuit, onContinue     callbacks set by the state. A death restarts the chapter from its beginning
//                                     (the owner's rule for this chapter: it has no checkpoint). onContinue (set only
//                                     when the next chapter exists) puts a Continue button first on the results screen
//   room, cabin, flood, hero, player, cam     the pieces, exposed for tools/e2e.mjs
//   health: Health                    the hero's health (core/health.js): full at the start, shown as the HUD bar under
//                                     the hero's name; knock-downs, being thrown back from the door and an empty breath
//                                     meter cost health, and at zero the chapter is lost
//   water: WaterDirector              the flood level: it never stops rising (a steady climb whose rate follows the
//                                     beat, plus a jump at the porthole and at each stage of the door) until the cabin
//                                     is full. Over the knee when the hero wakes; a player who dawdles drowns.
//   things: Interactables             what F can be used on: the wardrobe, the photograph, the cabin door
//   task: Task | null                 the task in progress (the wardrobe door, the cabin door), else null
//   debug                             for tests: info() -> { phase, beat, time, x, z, heading, depth, level, task,
//                                     stage, breath, health, doorOpen, lifebelt, photo, floating }, teleport(x, z, heading),
//                                     skipTo(beatId) (put the world at the start of a beat), winTask() (finish the
//                                     task in progress), setWater(level) (put the flood at a level and hold it there)
//   dispose()
// Objective ids used by the HUD list (the e2e test looks them up): 'lifebelt', 'door', 'force'.
// No checkpoint: the owner decided that drowning here means the chapter again from the waking.
// Pressing Esc/P pauses (game.setPaused(true) + ui.showPause), in the wake-up too; so does switching to another window
// or tab while the player has control (the game's 'blur' event). The level's `time` must not advance while paused.
//
// HOW IT RUNS (brief 8.1, with the owner's changes: the events follow the player's progress, the water also the clock)
//   intro      IntroCutscene.js: the knock, the hammer, the chalk, the lurch; the hero wakes shaking, puts both feet
//              into water over the knee, clutches the head ("What's happening?!"); then _beginPlay.
//   explore    free in the cabin, wading: get to the wardrobe by the forward wall. F on its handle starts the
//              wardrobe. (The brief's suitcase to jump is gone: nothing a hero could jump shows above water this deep.)
//   wardrobe   HoldTapTask: hold F on the handle, pull three times with S. Then F takes the lifebelt.
//   porthole   the pane cracks for 1.2 s and blows in: hold Shift before the wave, or be knocked down and dragged.
//              The water jumps to 0.9 m or more.
//   door       free again: get to the cabin door, F tries it. It is jammed; the lights die, the red lamp comes on.
//   force      AlternateTask in three stages (A/D; A/D/W; A/D/W then A+D together) with surges to brace through.
//              Each stage passed raises the water and opens another leak.
//   escape     the door bursts, the flood carries the hero out; the split wedge, the chalk on the door, the way to
//              the boat deck; fade to the results.
//   Scripted waits use the level's own clock (_wait), so pausing freezes them and dispose() releases them.
// =====================================================================================================

import * as THREE from 'three';
import { CABIN, CAMERA, DOOR_MASH, FLOOD, GAME, HERO, PALETTE } from '../config.js';
import { applyAttitude } from '../core/attitude.js';
import { clamp, damp, dampAngle, DEG, lerp, smoothstep } from '../core/mathx.js';
import { fill, getProfile } from '../core/profile.js';
import { Health } from '../core/health.js';
import { recordPart, setFlag } from '../core/progress.js';
import { Cabin } from '../world/cabin/Cabin.js';
import { DESK_PHOTO } from '../world/cabin/build/furniture.js';
import { FloodWater } from '../world/flood/FloodWater.js';
import { Humanoid } from '../characters/Humanoid.js';
import { PlayerController } from '../player/PlayerController.js';
import { ThirdPersonCamera } from '../player/ThirdPersonCamera.js';
import { AlternateTask, HoldTapTask, makeSnapshot, readInput } from '../tasks/index.js';
import { Interactables } from './Interactables.js';
import { IntroCutscene, START_SPOT } from './IntroCutscene.js';
import { placeShot, shotAt } from './shots.js';
import { markerPosition } from './marker.js';
import { WaterDirector } from './WaterDirector.js';
import {
  ATTITUDE_AT,
  BEATS,
  DEPTH_LINES,
  DOOR_TASK,
  HINTS,
  INTRO_LIGHT,
  LINES,
  OBJECTIVES,
  PORTHOLE,
  SEA_AWAKE,
  SPEAKER,
  WARDROBE_TASK,
  WATER,
  WATER_RISE,
  attitudeFor,
  depthWords,
  lightingFor,
  musicIntensity,
  outsideSeaAsleep,
} from './script.js';

const PLAYING = new Set(['explore', 'wardrobe', 'porthole', 'door', 'force']);
const PAUSABLE = new Set(['explore', 'wardrobe', 'porthole', 'door', 'force', 'escape']);
const ROAMING = new Set(['explore', 'door']); // the player walks the hero about
const EMERGENCY_LAMP = new THREE.Vector3(-1.5, 2.25, -2.05);
const CEILING_LAMP = new THREE.Vector3(CABIN.anchors.ceilingLamp.x, CABIN.anchors.ceilingLamp.y, CABIN.anchors.ceilingLamp.z);
const DOOR_YAW = Math.PI + 0.32; // chase-camera yaw for the door work: over the right shoulder, latch side in view
const DOOR_PITCH = 0.16;
const HINT_TOAST = 2.6; // seconds a "Not yet" toast stays up
const FLINCH_HOLD = 0.28; // seconds a lurch may hold the hero in a flinch before control comes back
const TREAD_DEPTH = 1.45; // with the lifebelt on, the hero floats in water deeper than this at the feet (B11)
const PH = CABIN.porthole;

// Clips the chapter plays (characters/clips.js).
const CLIP = {
  grip: 'gripHandle', // both hands on the wardrobe knob (loop)
  pull: 'pullHandle', // one heave on it
  don: 'donLifebelt', // lifebelt over the head, tapes tied
  braceWave: 'braceWave', // set against a wave (loop)
  knockdown: 'knockdown', // swept off the feet, under, and up again
  kick: 'kick', // a kick at the foot of the door
};

// Composed shots for the two beats in which the hero is planted (cabin-local, see shots.js); the chase camera
// would be jammed between the washstand and the wardrobe there.
// The wardrobe: from above the washstand, past the hero's left shoulder, the knob and then the open cupboard in view.
const WARDROBE_SHOTS = [
  { start: 0, end: 7, from: { pos: [0.42, 1.56, -1.98], look: [1.9, 1.1, -1.5] }, to: { pos: [0.72, 1.46, -1.9], look: [1.96, 1.14, -1.58] } },
];
// The porthole: first the pane itself as the cracks run across it, then - as it blows in - the whole cabin from the
// door side: the sea coming through in a column on the right, the hero on the left taking the wave.
const PORTHOLE_SHOTS = [
  { start: 0, end: PORTHOLE.crack, from: { pos: [0.68, 1.48, 0.45], look: [PH.x, PH.y, PH.z] }, to: { pos: [0.92, 1.52, 0.92], look: [PH.x, PH.y, PH.z] } },
  { start: PORTHOLE.crack, end: PORTHOLE.crack + 5, from: { pos: [-1.95, 1.8, -1.32], look: [1.2, 0.95, 0.6] }, to: { pos: [-1.62, 1.7, -1.12], look: [1.25, 0.9, 0.5] } },
];

// The escape, cabin-local (see shots.js). 1: from inside the cabin as the door gives way and the hero stumbles
// through. 2: low in the corridor, forward of the doorway: the two halves of the wedge floating by the jamb, the
// hero wading beyond them. 3: from aft, past the hero's shoulder: the chalk on the open door. 4: from aft along the
// corridor: the hero turns forward (+X, where the BOAT DECK arrow points) and sets off past the door.
const ESCAPE_T = { wedge: 2.4, chalk: 6.0, away: 9.6, end: 13.4 };
const ESCAPE_SHOTS = [
  { start: 0, end: ESCAPE_T.wedge, from: { pos: [-1.1, 1.58, -0.5], look: [-1.55, 1.15, -3.3] }, to: { pos: [-1.28, 1.5, -1.0], look: [-1.5, 1.25, -3.5] } },
  { start: ESCAPE_T.wedge, end: ESCAPE_T.chalk, from: { pos: [-0.28, 1.3, -3.38], look: [-0.88, 0.6, -2.82] }, to: { pos: [-0.42, 1.18, -3.26], look: [-0.86, 0.6, -2.84] } },
  { start: ESCAPE_T.chalk, end: ESCAPE_T.away, from: { pos: [-3.72, 1.6, -2.92], look: [-2.03, 1.32, -2.72] }, to: { pos: [-3.5, 1.56, -2.94], look: [-2.03, 1.32, -2.72] } },
  { start: ESCAPE_T.away, end: ESCAPE_T.end + 2, from: { pos: [-3.7, 1.52, -3.62], look: [1.5, 1.3, -3.05] }, to: { pos: [-3.5, 1.54, -3.56], look: [1.8, 1.28, -3.05] } },
];
// Where the hero wades to read the chalk: round the end of the open leaf, aft of it, then looking back at it.
const CHALK_PATH = [
  { x: -2.02, z: -3.58 },
  { x: -2.78, z: -3.36 },
];
const CHALK_MARK = { x: -2.03, y: 1.3, z: -2.72 };

// Leaks through the door frame, room-local (see the flood report). Each jam stage opens or strengthens one.
const FRAME_LEAKS = {
  hinge: { position: [-1.93, 0.55, -2.18], direction: [0.18, 0.12, 1], strength: 0.35, kind: 'jet' },
  latch: { position: [-1.06, 1.25, -2.18], direction: [0.12, 0.05, 1], strength: 0.55, kind: 'jet' },
  head: { position: [-1.4, 2.04, -2.18], direction: [0.05, -0.4, 1], strength: 0.6, kind: 'spray' },
};
// The sea through the broken porthole: a solid column across the room, falling toward the bed and the rug.
const PORTHOLE_LEAK = { position: [PH.x, PH.y - 0.02, PH.z - 0.06], direction: [-0.12, -0.18, -1], strength: 1, kind: 'jet', width: 0.3 };

const _v = new THREE.Vector3();
const _mark = { x: 0, y: 0, onScreen: false };
const _light = { power: 1, flicker: 0, emergency: false, corridor: 1 };

export class Level1Cabin {
  constructor(game) {
    this.game = game;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030508);
    this.scene.fog = new THREE.Fog(0x05080c, 4.5, 16);
    this.camera = game.makeCamera();
    this.phase = 'intro';
    this.beat = 'knock';
    this.time = 0;
    this.breath = 1;
    this.health = new Health(); // 0..100, full at the start of the chapter
    this.water = new WaterDirector({ level: WATER.sleep });
    this.things = new Interactables();
    this.task = null;
    this.doorTask = new AlternateTask(DOOR_TASK);
    this.wardrobeTask = new HoldTapTask(WARDROBE_TASK);
    this.onRestart = null;
    this.onContinue = null; // set by the state when the next chapter exists
    this.onNextPart = null; // set by the state when the chapter's next part exists: this part then runs on into it
    this.onQuit = null;

    this._disposed = false;
    this._clock = 0; // unpaused seconds since start, every phase (subtitles, waits)
    this._waits = [];
    this._snap = makeSnapshot();
    this._done = { lifebelt: false, door: false, force: false };
    this._intro = null;
    this._leaks = {};
    this._lines = { queue: [], until: 0 };
    this._depthLine = 0;
    this._att = 0; // how far the room has heeled, 0..1 (eases toward ATTITUDE_AT[beat])
    this._tilt = { amp: 0, t: 0 };
    this._flickerKick = 0;
    this._lightMode = 'steady';
    this._lightSince = 0;
    this._light = { power: -1, flicker: -1, emergency: null, corridor: -1 }; // last applied
    this._hurtFlash = 0;
    this._hintAt = -99;
    this._near = false; // the hero is in front of the wardrobe (which hint the objective shows)
    // The shaking of the waking (IntroCutscene sets these). It dies away before control is handed over and never
    // comes back: nothing trembles while the player has the hero in hand.
    this._shiver = 0;
    this._shiverTo = 0;
    this._submerged = false;
    this._heartbeat = 0;
    this._maxDepth = 0;
    this._escapeTime = 0;
    this._aim = null; // { yaw, pitch, t }: the chase camera eases to this framing while t > 0
    this._shots = null; // a scripted camera (the escape) while set
    this._shotT = 0;
    this._lifebelt = false; // the hero wears it
    this._photo = false; // the photograph was taken
    this._takeReady = false; // the wardrobe is open and F takes the lifebelt
    this._gripping = false;
    this._trying = false; // the hero is trying the cabin door's handle (beat 5, scripted)
    this._lookAt = new THREE.Vector3();
    this._crack = -1; // seconds since the porthole began to crack (< 0: not cracking)
    this._surge = false; // a surge is coming through the frame
    this._blows = 0;
    this._slips = 0;
    this._heldWater = null; // debug.setWater: the level is pinned here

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
        this._heldWater = level === null || level === undefined ? null : Number(level);
        if (this._heldWater !== null) this.water.snap(this._heldWater);
        else this.water.rate = WATER_RISE[this.beat] ?? 0; // released: it climbs again from where it is
      },
      info: () => ({
        phase: this.phase,
        beat: this.beat,
        time: this.time,
        x: this.player.position.x,
        z: this.player.position.z,
        heading: this.player.heading,
        depth: this.player.waterDepth,
        level: this.flood.level,
        task: this.task ? this.task.progress : 0,
        stage: this.task && this.task.stage !== undefined ? this.task.stage : 0,
        breath: this.breath,
        health: this.health.value,
        doorOpen: this.cabin.door.openAmount,
        lifebelt: this._lifebelt,
        photo: this._photo,
        floating: this.player.isFloating,
      }),
    };
  }

  async build() {
    const game = this.game;
    this.room = new THREE.Group();
    this.room.name = 'RoomRoot';
    this.scene.add(this.room);
    this.cabin = new Cabin(game);
    this.room.add(this.cabin.group);
    this.cabin.setState('flooding');
    this.flood = new FloodWater(game, { room: this.room });
    this.scene.add(this.flood.group);
    this.flood.setFloatables(this.cabin.floatables);
    this.hero = new Humanoid({ preset: 'hero', female: getProfile().gender === 'f' });
    this.room.add(this.hero.group);
    this.player = new PlayerController(game, { humanoid: this.hero, collision: this.cabin.collision });
    this.cam = new ThirdPersonCamera(game, {
      camera: this.camera,
      collision: this.cabin.collision,
      room: this.room,
      fadeTarget: this.hero.group,
    });
    this.cam.follow(this.player);
    this._offStep = this.player.on('step', (e) => this._onStep(e));
    this._offBump = this.player.on('bump', (e) => this._onBump(e));
    this._offLand = this.player.on('land', (e) => this._onLand(e));
    // switching to another window or tab pauses the game while the player has control
    this._offBlur = game.events.on('blur', () => {
      if (!this._disposed && !game.paused && !game.ui.modal && PLAYING.has(this.phase)) this._pause();
    });
    this._setupThings();
    game.setBloom({ strength: 0.35, radius: 0.5, threshold: 0.85 });
  }

  start({ skipIntro = false } = {}) {
    const { audio } = this.game;
    this.player.inputEnabled = false;
    this._leaks.sheet = this.flood.addLeak({
      position: new THREE.Vector3(-1.5, 0.025, -2.17),
      direction: new THREE.Vector3(0, 0, 1),
      strength: 0.8,
      kind: 'sheet',
      width: 0.8,
    });
    this._leaks.drip = this.flood.addLeak({
      position: new THREE.Vector3(0.75, 2.42, 0.55),
      direction: new THREE.Vector3(0, -1, 0),
      strength: 0.6,
      kind: 'drip',
    });
    audio.setAmbience('cabinFlood', { fade: 1.5 });
    audio.playMusic('flood', { fade: 3 });
    audio.setMusicIntensity(0.05);

    if (skipIntro) {
      this.player.teleport(START_SPOT.x, START_SPOT.z, START_SPOT.heading);
      this._addFrameLeak('hinge');
      this.water.snap(WATER.start);
      this._applyWorld(0);
      this._beginPlay({ blend: 0 });
      return;
    }
    this.phase = 'intro';
    this._intro = new IntroCutscene(this);
    this._intro.begin();
    this._applyWorld(0);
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

    if (this.phase === 'intro') {
      if (input.wasPressed('skip')) {
        // Enter skips the wake-up (once it has run a second)
        input.consume('skip');
        if (this._intro.skippable) this._intro.skip();
        else this._intro.update(dt);
      } else if (input.wasPressed('pause') && !ui.modal) {
        // Esc or P pauses the wake-up like the rest of the level
        input.consume('pause');
        this._pause();
        return;
      } else {
        this._intro.update(dt);
      }
    } else if (PAUSABLE.has(this.phase) && input.wasPressed('pause') && !ui.modal) {
      input.consume('pause');
      this._pause();
      return;
    }

    if (PLAYING.has(this.phase) || this.phase === 'escape') this.time += dt;
    if (PLAYING.has(this.phase)) this._updateDepthLines();

    this._applyWorld(dt);
    if (this.phase === 'explore') this._updateExplore();
    else if (this.phase === 'wardrobe') this._updateWardrobe(dt);
    else if (this.phase === 'porthole') this._updatePorthole(dt);
    else if (this.phase === 'door') this._updateDoor();
    else if (this.phase === 'force') this._updateForce(dt);
    else if (this.phase === 'escape') this._updateWedge();
    if (PLAYING.has(this.phase)) {
      this.health.update(dt); // recovery first, then whatever hurts this frame
      this._updateBreath(dt);
      this._updateHealth(dt);
    }
    this._updateKeys();
    this._updateCamera(dt);

    this.player.update(dt, this.cam.getYaw());
    this._updateHero(dt);
    this.hero.update(dt);
    const p = this.player.position;
    if (this.player.waterDepth > 0.05) this.flood.wake(p.x, p.z, this.player.speed);
    this.cabin.update(dt, this.time);
    this.flood.update(dt, this.time);
    if (this.phase === 'intro' && this._intro) {
      // after the hero has been posed: the wake-up begins through the hero's own eyes
      this._intro.drive(dt);
    } else if (this._shots) {
      this._shotT += dt;
      placeShot(this.camera, this.room, shotAt(this._shots, this._shotT), this._shotT, this.flood.level + 0.16, game.shake);
    } else if (this.cam.enabled) {
      this.cam.waterLevel = this.flood.level; // keeps the lens above the surface once the water is deep
      this.cam.update(dt);
    }

    const under = this.flood.isUnderwater(this.camera.getWorldPosition(_v));
    ui.setUnderwater(under);
    game.audio.setUnderwater(under);
  }

  /** Room attitude, water level, lights, porthole and sound, all from the beat the story has reached. */
  _applyWorld(dt) {
    const intro = this.phase === 'intro' ? this._intro : null;
    // the room heels a little further with every beat
    this._att = dt > 0 ? damp(this._att, ATTITUDE_AT[this.beat] ?? 0, 0.45, dt) : ATTITUDE_AT[this.beat] ?? 0;
    const a = attitudeFor(this._att);
    const tilt = this._tilt;
    tilt.t += dt;
    const extra = tilt.amp * Math.sin(tilt.t * 2.4) * Math.exp(-tilt.t * 0.75);
    applyAttitude(this.room, a.list + extra, a.trim + extra * 0.3);

    if (intro) {
      this.water.snap(intro.floodLevel);
    } else if (this._heldWater === null && (PLAYING.has(this.phase) || this.phase === 'escape')) {
      // the water never stops rising while the player has the chapter in hand (script.js WATER)
      this.water.update(dt);
    }
    this.flood.setLevel(this.water.level);
    const p = this.player.position;
    const depth = this.flood.depthAt(p.x, p.z);
    this.player.waterDepth = depth;
    if (!intro && this.phase !== 'complete') this._maxDepth = Math.max(this._maxDepth, depth);

    this.cabin.setOutsideSea(intro ? outsideSeaAsleep(intro.t) : SEA_AWAKE);
    this._flickerKick = Math.max(0, this._flickerKick - dt * 0.8);
    this._lightSince += dt;
    const L = intro ? INTRO_LIGHT : lightingFor(this._lightMode, this._lightSince, _light);
    this._setLighting(L.power, Math.max(L.flicker, this._flickerKick * (L.power > 0 ? 1 : 0)), L.emergency, L.corridor);

    const audio = this.game.audio;
    audio.setFlood(clamp(this.flood.level / 1.8));
    if (!intro) audio.setMusicIntensity(musicIntensity(this.beat, this.task ? this.task.progress : 0));
  }

  _setLighting(power, flicker, emergency, corridor) {
    const s = this._light;
    const lights = this.cabin.lights;
    power = Math.round(power * 50) / 50;
    flicker = Math.round(flicker * 50) / 50;
    if (power === s.power && flicker === s.flicker && emergency === s.emergency && corridor === s.corridor) return;
    if (s.power > 0 && power === 0) {
      this.game.audio.play('lightFlicker', { intensity: 1 });
      this.game.shake.add(0.15);
    }
    if (emergency && s.emergency === false) this.game.audio.play('lightFlicker', { intensity: 0.4, pitch: 0.8 });
    s.power = power;
    s.flicker = flicker;
    s.emergency = emergency;
    s.corridor = corridor;
    lights.setPower(power);
    lights.setFlicker(flicker);
    lights.setEmergency(emergency);
    lights.setCorridorPower(corridor);
    if (emergency) this.flood.setLight({ position: EMERGENCY_LAMP, color: PALETTE.emergencyRed, intensity: 0.5 });
    else this.flood.setLight({ position: CEILING_LAMP, color: PALETTE.lampWarm, intensity: power * (1 - flicker * 0.3) });
  }

  _setLights(mode) {
    if (this._lightMode === mode) return;
    this._lightMode = mode;
    this._lightSince = 0;
  }

  /** The story moves on: how fast the water climbs, the heel of the room and the music follow. */
  _setBeat(beat) {
    this.beat = beat;
    if (this._heldWater === null) this.water.rate = WATER_RISE[beat] ?? 0;
  }

  /** Thoughts as the water climbs: only the deepest line crossed this frame is said. */
  _updateDepthLines() {
    const depth = this.player.waterDepth;
    let line = null;
    while (this._depthLine < DEPTH_LINES.length && depth >= DEPTH_LINES[this._depthLine].depth) line = DEPTH_LINES[this._depthLine++];
    if (line && ROAMING.has(this.phase)) this._say(line.text, 2.8);
  }

  /** The ship lurches: shake, tilt kick, swinging lamp, flicker, groan and a slosh through the room. */
  _lurch(strength) {
    const { audio, shake } = this.game;
    shake.add(0.25 + 0.35 * strength);
    this.cabin.jolt(0.8 + strength);
    this._tilt.amp = (0.4 + 0.6 * strength) * DEG;
    this._tilt.t = 0;
    this._flickerKick = 1;
    this.flood.surge(0.15 + 0.15 * strength);
    audio.play('groan', { intensity: 0.5 + 0.5 * strength });
    audio.play('creak', { intensity: 0.8, delay: 0.7, pan: -0.4 });
    // A short startle only, and only while the player is walking about: the clip is cut after FLINCH_HOLD.
    if (ROAMING.has(this.phase) && !this.player.action && !this.player.isScripted && strength >= 0.65) this._flinch();
  }

  async _flinch() {
    const p = this.player;
    const phase = this.phase;
    p.playAction('flinch', { fade: 0.08 });
    await this._wait(FLINCH_HOLD);
    if (this._still(phase) && p.action === 'flinch') p.clearAction({ fade: 0.35 });
  }

  // ------------------------------------------------------------------------------------------- play

  /** Hand control to the player. blend: seconds to glide the chase camera in from the cutscene pose (0 = cut). */
  _beginPlay({ blend }) {
    const { ui } = this.game;
    const p = this.player;
    this.phase = 'explore';
    this.time = 0;
    this.water.snap(WATER.start);
    this._setBeat('explore');
    p.clearAction({ fade: 0.2 });
    p.teleport(p.position.x, p.position.z, p.heading);
    p.inputEnabled = true;
    p.jumpEnabled = true;
    p.resetStats();
    this.hero.setEyesClosed(false);
    this._shiverTo = 0;
    this.cam.enabled = true;
    if (blend > 0) this.cam.blendFromCurrent(blend);
    else this.cam.snap();
    this.things.enabled = true;
    ui.setLetterbox(false, 0.9);
    ui.showSkipHint(null);
    ui.showHUD(true);
    ui.showControls(true);
    ui.setHealth(this.health.fraction); // on screen from the first second of control, under the hero's name
    this._refreshObjectives();
    this._openingLines();
  }

  async _openingLines() {
    await this._wait(1.4);
    if (!this._still('explore')) return;
    this._say(LINES.tablets, 2.8);
    this._say(LINES.lifebelt, 2.4);
  }

  _refreshObjectives() {
    const d = this._done;
    const near = this._nearWardrobe();
    const hint = (id) => {
      if (id === 'lifebelt' && !d.lifebelt) return this.phase === 'wardrobe' || near ? HINTS.wardrobe : HINTS.lifebelt;
      if (id === 'door' && d.lifebelt && !d.door) return HINTS.door;
      if (id === 'force' && d.door && !d.force) return HINTS.force;
      return undefined;
    };
    this.game.ui.setObjectives(
      [
        { id: 'lifebelt', text: fill(OBJECTIVES.lifebelt), done: d.lifebelt, active: !d.lifebelt, hint: hint('lifebelt') },
        { id: 'door', text: fill(OBJECTIVES.door), done: d.door, active: d.lifebelt && !d.door, hint: hint('door') },
        // active from "It's jammed." on, so there is never a moment without an objective
        { id: 'force', text: fill(OBJECTIVES.force), done: d.force, active: d.door && !d.force, hint: hint('force') },
      ],
      { title: GAME.levelName },
    );
    this._near = near;
  }

  _tick(id) {
    this._done[id] = true;
    this._refreshObjectives();
    this.game.ui.flashObjective(id);
    this.game.audio.play('objective');
  }

  /** Is the hero in front of the wardrobe (the hint then says how to work its handle)? */
  _nearWardrobe() {
    if (!this.player) return false;
    const p = this.player.position;
    const h = this.cabin.wardrobe.handle;
    return Math.hypot(p.x - h.x, p.z - h.z) < 1.3;
  }

  // ---------------------------------------------------------------------------- what F can be used on

  _setupThings() {
    const w = this.cabin.wardrobe;
    const ds = CABIN.anchors.doorStand;
    this.things.add({
      id: 'wardrobe',
      position: { x: w.handle.x, z: w.handle.z },
      radius: 0.95,
      prompt: 'Open the wardrobe',
      onInteract: () => this._wardrobeSequence(),
    });
    this.things.add({
      id: 'photo',
      position: { x: DESK_PHOTO.x, z: DESK_PHOTO.z },
      radius: 1.05,
      prompt: 'Take the photograph',
      onInteract: () => this._takePhoto(),
    });
    this.things.add({
      id: 'door',
      position: { x: ds.x, z: ds.z },
      radius: DOOR_MASH.interactRadius,
      // no prompt until the lifebelt is on: F there only earns a reminder
      prompt: () => (this.phase === 'door' && this._clock - this._hintAt >= HINT_TOAST ? 'Open the door' : null),
      onInteract: () => {
        if (this.phase === 'door') this._doorSequence();
        else if (this._clock - this._hintAt > 5) {
          this._hintAt = this._clock;
          this.game.ui.toast(fill('Not yet - the lifebelt first. It is in the wardrobe.'), { duration: HINT_TOAST });
        }
      },
    });
    this.things.enabled = false;
  }

  _takePhoto() {
    if (this._photo) return;
    this._photo = true;
    setFlag('photo', true); // a second wind in chapter 4, and it is in the hero's hand in the last shot
    this.cabin.photo.visible = false;
    this.things.remove('photo');
    this.game.audio.play('prompt');
    this._say(LINES.photo, 2.2, true);
  }

  /** Point at a cabin-local spot: a gem on it while it is in view, an arrow at the edge of the screen when not. */
  _markLocal(x, y, z, label) {
    const { ui, viewport } = this.game;
    _v.set(x, y, z);
    this.cabin.group.localToWorld(_v);
    ui.setMarker(markerPosition(this.camera, _v, viewport, _mark), { label });
  }

  _updateExplore() {
    const { ui, input } = this.game;
    const w = this.cabin.wardrobe;
    const item = this.things.update(this.player, input, ui);
    if (this.phase !== 'explore') return; // F started something
    if (item && item.id === 'wardrobe') ui.setMarker(null);
    else this._markLocal(w.handle.x, w.handle.y, w.handle.z, 'Wardrobe');
    if (this._nearWardrobe() !== this._near) this._refreshObjectives();
  }

  _onBump(e) {
    this.game.shake.add(Math.min(0.2, e.speed * 0.05));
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

  _updateCamera(dt) {
    const cam = this.cam;
    const aim = this._aim;
    if (aim && aim.t > 0) {
      aim.t -= dt;
      cam.yaw = dampAngle(cam.yaw, aim.yaw, 4, dt);
      cam.pitch = damp(cam.pitch, aim.pitch, 4, dt);
    }
    if (this.phase === 'force') cam.distance = damp(cam.distance, lerp(2.35, 1.95, this.doorTask.progress), 3, dt);
    // in deep water look down on the hero from higher up, so the lens is not skimming the surface
    const deep = smoothstep(0.8, 1.4, this.player.waterDepth);
    if (deep > 0 && ROAMING.has(this.phase) && !this.game.input.look.dragging) {
      cam.pitch = damp(cam.pitch, lerp(CAMERA.pitch, 0.6, deep), 2.5, dt);
    }
  }

  /** What the figure shows of the water: the contact shadow fading in it, the wet line, wet hair; where the head turns. */
  _updateHero(dt) {
    const hero = this.hero;
    const p = this.player;
    const depth = p.waterDepth;
    hero.setGroundShadow(1 - smoothstep(0.05, 0.25, depth), p.position.y);
    if (this.phase !== 'intro') hero.setWetLevel(depth - p.position.y);
    // the shaking: quick to come on, a couple of seconds to die away, then gone for good
    this._shiver = dt > 0 ? damp(this._shiver, this._shiverTo, this._shiverTo > this._shiver ? 6 : 1.8, dt) : this._shiver;
    hero.setShiver(this._shiver > 0.012 ? this._shiver : 0);
    if (depth - p.position.y > 1.5) hero.setWet(1);
    // the head turns a little toward what the hero is after
    let look = null;
    if (this.phase === 'explore') {
      const h = this.cabin.wardrobe.handle;
      look = this._lookAt.set(h.x, h.y + 0.3, h.z);
    } else if (this.phase === 'porthole') {
      look = this._lookAt.set(PH.x, PH.y, PH.z);
    } else if (this.phase === 'door') {
      look = this._lookAt.set(CABIN.door.handleX, 1.3, CABIN.door.wallZ);
    }
    if (look) this.cabin.group.localToWorld(look);
    hero.setLookTarget(look);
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
      onRestart: () => this.onRestart?.(),
      onQuit: () => this.onQuit?.(),
    });
  }

  // ------------------------------------------------------------------------------------ beat 3: the wardrobe

  async _wardrobeSequence() {
    const { ui } = this.game;
    const p = this.player;
    const w = this.cabin.wardrobe;
    this.phase = 'wardrobe';
    this._setBeat('wardrobe');
    this.things.enabled = false;
    ui.showPrompt(null);
    ui.setMarker(null);
    p.inputEnabled = false;
    p.jumpEnabled = false;
    this._refreshObjectives();
    await p.walkTo(w.stand.x, w.stand.z, { heading: w.stand.ry });
    if (!this._still('wardrobe')) return;
    this._setShots(WARDROBE_SHOTS);
    this.wardrobeTask.reset();
    this.task = this.wardrobeTask;
    this._gripping = false;
  }

  _updateWardrobe(dt) {
    const { ui, input, audio, shake } = this.game;
    const p = this.player;
    const w = this.cabin.wardrobe;
    if (this._takeReady) {
      // the door is open: F takes the lifebelt
      if (input.wasPressed('interact')) {
        input.consume('interact');
        this._takeLifebelt();
      }
      return;
    }
    const t = this.wardrobeTask;
    if (this.task !== t) return; // still walking up to it
    t.step(dt, readInput(input, this._snap));
    if (t.holding !== this._gripping && !t.complete) {
      this._gripping = t.holding;
      if (t.holding) p.playAction(CLIP.grip, { loop: true, fade: 0.15 });
      else p.clearAction({ fade: 0.2 });
    }
    if (t.hit) {
      const k = t.count / t.taps;
      p.playAction(CLIP.pull, { then: CLIP.grip, fade: 0.06 });
      w.tug(0.6 + 0.5 * k);
      shake.add(0.06 + 0.06 * k);
      audio.play('wardrobePull', { intensity: k });
      ui.pulseMash(1 + k);
    }
    if (t.slip === 'released') audio.play('uiBack', { volume: 0.6 });
    if (t.complete) {
      this._wardrobeOpens();
      return;
    }
    ui.showMash({
      label: 'Pull the wardrobe door',
      progress: t.progress,
      stage: t.count,
      stages: t.taps,
      keys: t.keys(),
      hint: t.holding ? 'Pull with S' : 'Hold F to grip the handle',
    });
  }

  async _wardrobeOpens() {
    const { ui, audio, shake } = this.game;
    const p = this.player;
    this.task = null;
    ui.hideMash();
    this.cabin.wardrobe.open();
    audio.play('wardrobeOpen');
    shake.add(0.2);
    p.clearAction({ fade: 0.3 });
    await this._wait(0.7);
    if (!this._still('wardrobe')) return;
    this._takeReady = true;
    ui.showPrompt('Take the lifebelt');
  }

  async _takeLifebelt() {
    const { ui, audio } = this.game;
    const p = this.player;
    this._takeReady = false;
    ui.showPrompt(null);
    const donned = p.playAction(CLIP.don, { fade: 0.15 });
    // (the clip: hands on it at 0.42 s, down over the head by 0.8 s)
    await this._wait(0.42);
    if (!this._still('wardrobe')) return;
    this.cabin.wardrobe.takeLifebelt();
    audio.play('prompt');
    await this._wait(0.38);
    if (!this._still('wardrobe')) return;
    this._wearLifebelt();
    this._tick('lifebelt');
    // as the lifebelt goes on, the porthole starts to go
    this._portholeSequence(donned);
  }

  _wearLifebelt() {
    this._lifebelt = true;
    this.hero.setLifebelt(true);
    // with it on, deep water lifts the hero instead of covering them - as far as the ceiling allows
    this.player.floatDepth = TREAD_DEPTH;
    this.player.floatMax = CABIN.height - HERO.height - 0.04;
  }

  // ------------------------------------------------------------------------------------ beat 4: the porthole

  async _portholeSequence(donned) {
    const { ui, audio } = this.game;
    const p = this.player;
    this.phase = 'porthole';
    this._crack = 0;
    audio.play('glassCrack', { intensity: 0.9, pan: 0.5 });
    this._say(LINES.porthole, 1.6, true);
    // swing the view round to the porthole, over the hero's shoulder
    const toPorthole = Math.atan2(PH.x - p.position.x, PH.z - p.position.z);
    this._setShots(PORTHOLE_SHOTS);
    // the tapes are tied by now: the hero turns to face what is coming
    donned.then(() => {
      if (this._still('porthole')) p.face(toPorthole, { duration: 0.45 });
    });
    await this._wait(PORTHOLE.crack);
    if (!this._still('porthole')) return;
    this._burstPorthole();
    await this._wait(PORTHOLE.wave);
    if (!this._still('porthole')) return;
    // the wave is on the hero now: braced, or not
    const braced = this.game.input.isDown('brace');
    const pos = p.position;
    this.flood.splash(pos.x, pos.z + 0.3, 1);
    this.game.shake.add(braced ? 0.35 : 0.7);
    this.hero.setWet(1);
    let hold;
    if (braced) {
      p.playAction(CLIP.braceWave, { loop: true, fade: 0.12 });
      audio.play('splash', { intensity: 0.8 });
      hold = 0.9;
    } else {
      this._knockdown();
      hold = PORTHOLE.knockdown;
    }
    await this._wait(hold);
    if (!this._still('porthole')) return;
    this._crack = -1;
    ui.hideMash();
    this._beginDoorBeat();
  }

  /** The pane blows in: the sea comes through as a column and the water jumps. */
  _burstPorthole() {
    const { audio, shake } = this.game;
    this.cabin.porthole.setCrack(1);
    this.cabin.porthole.setBroken(true);
    this._addPortholeLeak();
    audio.play('glassBurst', { pan: 0.4 });
    audio.play('waterSurge', { delay: 0.15 });
    shake.add(0.6);
    this._lurch(0.75);
    this.flood.surge(0.8);
    this._setBeat('porthole');
    // the sea is in: the level jumps, and climbs faster from now on
    this.water.raiseTo(Math.max(WATER.porthole, this.water.level + 0.2));
    this._setLights('shaken');
    // glass across the room
    const chips = this.cabin.fx.chips;
    for (let i = 0; i < 40; i++) {
      chips.emit({
        position: [PH.x + (Math.random() - 0.5) * 0.3, PH.y + (Math.random() - 0.5) * 0.3, PH.z - 0.08],
        velocity: [(Math.random() - 0.5) * 2.2, Math.random() * 1.6 - 0.2, -2 - Math.random() * 3.5],
        life: 0.7 + Math.random() * 0.6,
        size: 0.012 + Math.random() * 0.02,
        color: 0xd8f0f4,
        alpha: 0.9,
        fadeOut: 0.3,
        gravity: -6,
        drag: 0.4,
        spin: (Math.random() - 0.5) * 12,
      });
    }
  }

  _addPortholeLeak() {
    if (this._leaks.porthole) return;
    const d = PORTHOLE_LEAK;
    this._leaks.porthole = this.flood.addLeak({
      position: new THREE.Vector3(...d.position),
      direction: new THREE.Vector3(...d.direction).normalize(),
      strength: d.strength,
      kind: d.kind,
      width: d.width,
    });
  }

  /** Not braced: swept off the feet, dragged a metre toward the bed, hurt. */
  _knockdown() {
    const { audio, ui } = this.game;
    const p = this.player;
    this._hurt('knockdown');
    p.playAction(CLIP.knockdown, { fade: 0.08 });
    // toward the bed: the wave came from the porthole above it and the room heels that way
    const bx = (CABIN.bed.minX + CABIN.bed.maxX) / 2;
    const bz = CABIN.bed.minZ - 0.5;
    const dx = bx - p.position.x;
    const dz = bz - p.position.z;
    const d = Math.hypot(dx, dz) || 1;
    const reach = Math.min(PORTHOLE.drag, Math.max(0, d - 0.3));
    p.walkTo(p.position.x + (dx / d) * reach, p.position.z + (dz / d) * reach, { speed: 1.4, heading: p.heading });
    audio.play('splash', { intensity: 1 });
    audio.play('bubbles', { intensity: 0.7 });
    audio.play('gasp', { delay: 1.5 });
    ui.toast(fill('Knocked down! Hold SHIFT to brace when a wave is coming.'), { duration: 3.6, tone: 'warn' });
  }

  _updatePorthole(dt) {
    const { ui, input } = this.game;
    if (this._crack < 0) return;
    this._crack += dt;
    const k = clamp(this._crack / PORTHOLE.crack);
    if (!this.cabin.porthole.broken) this.cabin.porthole.setCrack(k);
    ui.showMash({
      label: 'Brace!',
      progress: k,
      stage: 0,
      stages: 1,
      keys: [{ key: 'Shift', state: 'hold' }],
      hint: input.isDown('brace') ? 'Hold on...' : 'Hold SHIFT before the wave hits',
    });
  }

  // ---------------------------------------------------------------------------------------- beat 5: the door

  /** The porthole is behind us: free again, and the cabin door is the only way out. */
  _beginDoorBeat() {
    const { ui } = this.game;
    const p = this.player;
    this.phase = 'door';
    this._setBeat('door');
    this._trying = false;
    p.clearAction({ fade: 0.3 });
    p.inputEnabled = true;
    p.jumpEnabled = false; // no hopping about in water this deep
    this.things.enabled = true;
    this.things.setEnabled('wardrobe', false);
    this._aim = null;
    // Back to the chase camera. The hero is in the corner by the wardrobe, so the only side with room for the
    // camera is the bed side: it looks aft across the cabin, the door wall ahead and the door to the right.
    this.cam.yaw = Math.PI + 0.2;
    this.cam.pitch = CAMERA.pitch;
    this._endShots(1.2);
    ui.showControls(true);
    this._refreshObjectives();
  }

  /** Hand the picture to a composed shot list (the chase camera stands down) ... */
  _setShots(shots) {
    this._shots = shots;
    this._shotT = 0;
    this.cam.enabled = false;
  }

  /** ...and back to the chase camera, gliding in over `blend` seconds (0 = cut). */
  _endShots(blend = 0) {
    if (!this._shots) return;
    this._shots = null;
    this.cam.enabled = true;
    if (blend > 0) this.cam.blendFromCurrent(blend);
    else this.cam.snap();
  }

  _updateDoor() {
    const { ui, input } = this.game;
    if (this._trying) return; // the hero is at the handle
    const item = this.things.update(this.player, input, ui);
    if (this.phase !== 'door' || this._trying) return;
    if (item && item.id === 'door') ui.setMarker(null);
    else {
      this.cabin.door.getHandlePosition(_v);
      ui.setMarker(markerPosition(this.camera, _v, this.game.viewport, _mark), { label: 'Door' });
    }
  }

  async _doorSequence() {
    const { ui, audio } = this.game;
    const p = this.player;
    const ds = CABIN.anchors.doorStand;
    this.things.enabled = false;
    this._trying = true; // (the phase stays 'door' until the door has been found jammed)
    ui.showPrompt(null);
    ui.setMarker(null);
    p.inputEnabled = false;
    p.jumpEnabled = false;
    this._aim = { yaw: DOOR_YAW, pitch: DOOR_PITCH, t: 1.6 };
    await p.walkTo(ds.x, ds.z, { heading: ds.ry });
    if (!this._still('door')) return;
    const tried = p.playAction('tryDoor');
    await this._wait(0.38);
    if (!this._still('door')) return;
    this.cabin.door.rattle(1);
    audio.play('doorRattle');
    await this._wait(0.5);
    if (!this._still('door')) return;
    this.cabin.door.rattle(0.7);
    await tried;
    if (!this._still('door')) return;
    this._say(LINES.jammed, 1.6, true);
    this._tick('door');
    p.playAction('brace', { loop: true });
    await this._wait(0.7);
    if (!this._still('door')) return;
    // the lights die; the red emergency lamp comes on a moment later
    this._setLights('dead');
    await this._wait(1.9);
    if (!this._still('door')) return;
    this._say(LINES.dark, 2.0, true);
    await this._wait(2.2);
    if (!this._still('door')) return;
    this._say(LINES.force, 2.6, true);
    this._beginForce();
  }

  // ------------------------------------------------------------------------------------ beat 6: force it

  _beginForce() {
    const { ui } = this.game;
    this.phase = 'force';
    this._setBeat('force1');
    this.doorTask.reset();
    this.task = this.doorTask;
    this._surge = false;
    ui.showControls(false);
    this._refreshObjectives();
  }

  _updateForce(dt) {
    const { ui, input, audio, shake } = this.game;
    const p = this.player;
    const t = this.doorTask;
    const snap = readInput(input, this._snap);
    t.step(dt, snap);

    if (t.cue === 'warn') {
      // the frame groans: a surge is about to come through it
      this.cabin.door.rattle(0.6);
      audio.play('creak', { intensity: 1, pan: -0.2 });
      audio.play('groan', { intensity: 0.4 });
    } else if (t.cue === 'start') {
      this._surge = true;
      this._boostLeaks(2.2);
      this.flood.surge(0.45);
      audio.play('waterSurge', { intensity: 0.7 });
      shake.add(0.3);
      const ds = CABIN.anchors.doorStand;
      this.flood.splash(ds.x, ds.z - 0.3, 0.9);
    } else if (t.cue === 'end') {
      this._surge = false;
      this._boostLeaks(1);
    }

    if (t.hit) {
      const k = t.progress;
      this._blows++;
      const kick = snap.pressed.W > 0 && !t.finishing;
      p.playAction(kick ? CLIP.kick : 'ramDoor', { then: 'brace' });
      this.cabin.door.shove(0.5 + 0.5 * k);
      shake.add(0.1 + 0.12 * k);
      audio.play('doorThump', { intensity: k, pitch: (kick ? 0.8 : 0.95) + Math.random() * 0.1 });
      ui.pulseMash(1 + k * 0.6);
      const ds = CABIN.anchors.doorStand;
      if (p.waterDepth > 0.05) this.flood.splash(ds.x + 0.1, ds.z - 0.15, 0.35 + 0.4 * k);
    }
    if (t.slip === 'surge' || t.slip === 'unbraced') this._thrownBack();
    else if (t.slip === 'wrong') {
      this._slips++;
      audio.play('uiBack', { volume: 0.5 });
    }
    if (t.stageUp > 0 && t.stageUp < t.stages) this._jamStage(t.stageUp);

    let hint = HINTS.force;
    if (t.cueState === 'active') hint = t.braced ? 'Hold on...' : 'SURGE! Stop - hold SHIFT';
    else if (t.cueState === 'warn') hint = 'A surge is coming - hold SHIFT';
    else if (t.finishing) hint = 'Now both arms together: A and D';
    else if (t.stage >= 1) hint = 'A, D, then W to kick the foot of the door';
    ui.showMash({ label: 'Force the door!', progress: t.progress, stage: t.stage, stages: t.stages, keys: t.keys(), hint, marks: [0.34, 0.67, 1] });
    if (t.complete) this._escape();
  }

  /** Barging while the surge came through (or not holding on): thrown back from the door, hurt. */
  _thrownBack() {
    const { audio, shake, ui } = this.game;
    this._slips++;
    this._hurt('thrownBack');
    this.player.playAction('stumble', { then: 'brace', fade: 0.08 });
    shake.add(0.5);
    audio.play('splash', { intensity: 0.9 });
    audio.play('gasp', { delay: 0.35 });
    ui.pulseMash(2.4);
    const ds = CABIN.anchors.doorStand;
    this.flood.splash(ds.x, ds.z + 0.2, 1);
  }

  /** While a surge runs, every leak in the frame spurts. */
  _boostLeaks(k) {
    for (const name of ['hinge', 'latch', 'head']) {
      const leak = this._leaks[name];
      if (leak) leak.setStrength(Math.min(1.6, (leak.base ?? FRAME_LEAKS[name].strength) * k));
    }
  }

  /** A stage of the frame gives: the door cracks, more water forces its way in, the room lurches, the water climbs. */
  _jamStage(stage) {
    const { audio, shake, ui } = this.game;
    this.cabin.door.setJamStage(stage);
    audio.play('woodCrack', { intensity: 0.6 + 0.3 * stage });
    shake.add(0.3);
    ui.pulseMash(2);
    this.water.raiseBy(WATER.stageStep); // more of the frame has opened
    if (stage === 1) {
      this._setLeak('hinge', 0.6);
      this._addFrameLeak('latch');
      this._setBeat('force2');
      this._lurch(0.7);
      this._say(LINES.stage1, 1.6, true);
      this._say(LINES.caught, 2.4); // the wedge, felt before it is seen
    } else {
      this._setLeak('latch', 1);
      this._addFrameLeak('head');
      this._setBeat('force3');
      this._lurch(0.85);
      this._say(LINES.stage2, 1.8, true);
    }
  }

  _setLeak(name, strength) {
    const leak = this._leaks[name];
    if (!leak) return;
    leak.base = strength;
    leak.setStrength(this._surge ? Math.min(1.6, strength * 2.2) : strength);
  }

  _addFrameLeak(name) {
    if (this._leaks[name]) return;
    const d = FRAME_LEAKS[name];
    this._leaks[name] = this.flood.addLeak({
      position: new THREE.Vector3(...d.position),
      direction: new THREE.Vector3(...d.direction).normalize(),
      strength: d.strength,
      kind: d.kind,
    });
    this._leaks[name].base = d.strength;
  }

  // ---------------------------------------------------------------------------------- beat 7: the corridor

  async _escape() {
    const { ui, audio, shake } = this.game;
    const p = this.player;
    const ex = CABIN.anchors.corridorExit;
    this.phase = 'escape';
    this.task = null;
    this._escapeTime = this.time;
    this._heldWater = null;
    this._setBeat('escape');
    this.water.lowerTo(Math.min(WATER.after, this.water.level - 0.25), 3); // the cabin empties into the corridor
    ui.hideMash();
    ui.clearSubtitle();
    ui.showPrompt(null);
    ui.setMarker(null);
    this._done.force = true;
    this._refreshObjectives();
    ui.flashObjective('force');
    this.cabin.door.burstOpen();
    this.cabin.wedge.visible = true;
    for (const name of ['hinge', 'latch', 'head', 'sheet']) {
      this._leaks[name]?.remove();
      this._leaks[name] = null;
    }
    this.flood.surge(1);
    shake.add(0.8);
    audio.play('doorBurst');
    audio.play('waterSurge');
    audio.setMusicIntensity(1);
    this._setShots(ESCAPE_SHOTS);
    const at = (t) => this._wait(Math.max(0.05, t - this._shotT));

    // the door gives and the flood carries the hero out
    const burst = p.playAction('burstThrough', { fade: 0.06 });
    await this._wait(0.3);
    if (!this._still('escape')) return;
    p.walkTo(ex.x, ex.z, { speed: 1.9, heading: ex.ry });
    await burst;
    if (!this._still('escape')) return;
    p.clearAction({ fade: 0.3 });

    // the wedge, split in two, floating by the jamb
    await at(ESCAPE_T.wedge + 0.3);
    if (!this._still('escape')) return;
    await p.face(Math.atan2(-0.85 - ex.x, -2.8 - ex.z), { duration: 0.7 });
    if (!this._still('escape')) return;
    this._say(LINES.wedge, 2.4, true);

    // round the open door to see what is written on it
    await at(ESCAPE_T.chalk - 1.5);
    if (!this._still('escape')) return;
    await p.walkTo(CHALK_PATH[0].x, CHALK_PATH[0].z, { speed: 1.3 });
    if (!this._still('escape')) return;
    const read = CHALK_PATH[1];
    await p.walkTo(read.x, read.z, { speed: 1.2, heading: Math.atan2(CHALK_MARK.x - read.x, CHALK_MARK.z - read.z) });
    if (!this._still('escape')) return;
    await at(ESCAPE_T.chalk + 1.0);
    if (!this._still('escape')) return;
    this._say(LINES.clear, 2.6, true);

    // ...and forward, where the BOAT DECK arrow points
    await at(ESCAPE_T.away + 0.4);
    if (!this._still('escape')) return;
    await p.face(Math.PI / 2, { duration: 0.8 });
    if (!this._still('escape')) return;
    this._say(LINES.corridor, 2.4, true);
    p.walkTo(-0.4, -3.58, { speed: 0.95, heading: Math.PI / 2 });
    await at(ESCAPE_T.end);
    if (!this._still('escape')) return;
    this._complete();
  }

  /** The two halves of the wedge ride the water outside the doorway, turning slowly. */
  _updateWedge() {
    const wedge = this.cabin.wedge;
    if (!wedge.visible) return;
    for (const [i, half] of wedge.children.entries()) {
      const home = half.userData.home;
      const drift = this._shotT * 0.035;
      half.position.x = home.x + drift * (i ? 0.6 : 1);
      half.position.z = home.z - drift * (i ? 1 : 0.3);
      const depth = this.flood.depthAt(half.position.x, half.position.z);
      half.position.y = Math.max(0.012, depth + 0.004 + 0.008 * Math.sin(this._clock * 2.1 + i * 1.9));
      half.rotation.y = home.ry + this._shotT * (i ? -0.12 : 0.09);
      half.rotation.z = 0.06 * Math.sin(this._clock * 1.7 + i);
    }
  }

  async _complete() {
    const { ui, audio } = this.game;
    this.phase = 'complete';
    audio.stopMusic({ fade: 1.6 });
    audio.play('levelComplete');
    await ui.fade(1, 1.4);
    if (this._disposed) return;
    ui.showHUD(false);
    ui.clearSubtitle();
    recordPart(1, 1, { time: this._escapeTime, damage: this.health.taken, cleanTasks: this._slips === 0 ? 2 : 1, tasks: 2 });
    // The chapter goes on: the corridor is its second part, and the results come after that. (Only when this part
    // is played by itself, with nothing registered to follow it, does it show a results screen of its own.)
    if (this.onNextPart) {
      this.onNextPart();
      return;
    }
    const secs = Math.round(this._escapeTime);
    const stats = [
      { label: 'Time', value: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` },
      { label: 'Damage taken', value: String(Math.round(this.health.taken)) },
      { label: 'Highest water', value: `${fill(depthWords(this._maxDepth))} (${this._maxDepth.toFixed(2)} m)` },
    ];
    if (this._photo) stats.push({ label: 'Kept', value: 'The photograph' });
    ui.showLevelComplete({
      chapter: GAME.chapter,
      title: GAME.levelName,
      hero: fill('{full}'),
      stats,
      nextTitle: GAME.nextLevelName,
      onContinue: this.onContinue ? () => this.onContinue() : undefined, // on to chapter 2, once it exists
      onReplay: () => this.onRestart?.(),
      onMenu: () => this.onQuit?.(),
    });
  }

  // ------------------------------------------------------------------------------------------- debug

  /** The state of the cabin once beats 1 to 4 are behind us (debug.skipTo). */
  _worldAfterPorthole() {
    const p = this.player;
    this._intro = null;
    this._addFrameLeak('hinge');
    this.cabin.wardrobe.setOpen(1);
    this.cabin.wardrobe.takeLifebelt();
    this._wearLifebelt();
    this._done.lifebelt = true;
    this.cabin.porthole.setCrack(1);
    this.cabin.porthole.setBroken(true);
    this._addPortholeLeak();
    this.hero.setEyesClosed(false);
    this.hero.setWet(1);
    this.hero.setWetLevel(WATER.porthole);
    this._setLights('shaken');
    this.beat = 'door';
    this._att = ATTITUDE_AT.door;
    this.water.snap(WATER.porthole);
    this.things.setEnabled('wardrobe', false);
    p.inputEnabled = false;
    p.jumpEnabled = false;
    p.resetStats();
  }

  /** debug.skipTo: put the world at the start of a beat (tests must not depend on walking or fast fingers). */
  _skipTo(beat) {
    if (!BEATS.includes(beat) || this.phase === 'complete' || this.phase === 'dead') return false;
    const { ui } = this.game;
    const p = this.player;
    if (this.phase === 'intro' && this._intro && !this._intro.finished) {
      this._intro.t = Math.max(this._intro.t, 1.01);
      this._intro.skip();
    }
    ui.hideMash();
    ui.showPrompt(null);
    ui.setMarker(null);
    this.task = null;
    this._takeReady = false;
    this._crack = -1;
    this._endShots(0);
    if (beat === 'knock' || beat === 'explore') return true; // (the skip above has done it)
    const w = this.cabin.wardrobe;
    if (beat === 'wardrobe') {
      p.teleport(w.stand.x, w.stand.z, w.stand.ry);
      this.cam.snap();
      this._wardrobeSequence();
      return true;
    }
    if (beat === 'porthole') {
      p.teleport(w.stand.x, w.stand.z, w.stand.ry);
      this.cam.snap();
      this.phase = 'wardrobe';
      this.things.enabled = false;
      p.inputEnabled = false;
      w.setOpen(1);
      w.takeLifebelt();
      this._wearLifebelt();
      this._tick('lifebelt');
      this._portholeSequence(Promise.resolve());
      return true;
    }
    this._worldAfterPorthole();
    if (beat === 'door') {
      p.teleport(START_SPOT.x, START_SPOT.z, START_SPOT.heading);
      this.cam.snap();
      this._refreshObjectives();
      this._beginDoorBeat();
      return true;
    }
    // the door itself: at the stand, the lights dead
    const ds = CABIN.anchors.doorStand;
    this._done.door = true;
    this._setLights('dead');
    this._lightSince = 10;
    p.teleport(ds.x, ds.z, ds.ry);
    p.playAction('brace', { loop: true, fade: 0 });
    this.cam.yaw = DOOR_YAW;
    this.cam.pitch = DOOR_PITCH;
    this.cam.snap();
    this.things.enabled = false;
    this._beginForce();
    if (beat === 'escape') {
      this._escape();
      return true;
    }
    // force2 / force3: as if the earlier stages had just been passed
    const stage = beat === 'force3' ? 2 : beat === 'force2' ? 1 : 0;
    const t = this.doorTask;
    for (let s = 1; s <= stage; s++) {
      t.stage = s;
      t.floor = t.progress = DOOR_TASK.stages[s - 1].until;
      this._jamStage(s);
    }
    return true;
  }

  // ------------------------------------------------------------------------------------------- the water

  _onStep(e) {
    const { audio } = this.game;
    const d = e.depth;
    const name = d < 0.04 ? 'stepDry' : d < 0.35 ? 'stepWet' : 'stepWade';
    audio.play(name, { volume: e.running ? 1 : 0.75, pitch: 0.92 + Math.random() * 0.16 });
    if (d < 0.03) return;
    const h = this.player.heading;
    const side = e.foot === 'L' ? 1 : -1; // the left hand is toward local +X when facing +Z
    const p = this.player.position;
    const fx = p.x + Math.cos(h) * 0.11 * side + Math.sin(h) * 0.15;
    const fz = p.z - Math.sin(h) * 0.11 * side + Math.cos(h) * 0.15;
    this.flood.splash(fx, fz, clamp(0.18 + d * 0.5 + (e.running ? 0.2 : 0), 0, 0.8));
  }

  /** Coming down from a jump: a splash and a wet slap in water, a thud on the dry floor. */
  _onLand(e) {
    const { audio } = this.game;
    const p = this.player.position;
    if (e.depth > 0.03) {
      this.flood.splash(p.x, p.z, clamp(0.35 + e.depth * 0.8 + e.speed * 0.06, 0, 1));
      audio.play('stepWet', { volume: 1, pitch: 0.82 });
    } else {
      audio.play('stepDry', { volume: 1, pitch: 0.8 });
    }
  }

  /** Breath, danger and drowning. The door side of the tilted room is the high side. */
  _updateBreath(dt) {
    const { ui, audio } = this.game;
    const depth = this.player.waterDepth;
    // What counts is how far up the body the water stands. Afloat in the lifebelt the figure is lifted with the
    // water (PlayerController.floatDepth), so the head stays out - until the ceiling stops it rising. Working the
    // door the hero is planted on the floor, under it.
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
    // out of breath is not instant death: health drains instead, and the game ends when that is gone
    if (this.breath <= 0) this.health.drain('breath', dt);
    this._hurtFlash = Math.max(0, this._hurtFlash - dt * 2.2);
    const danger = Math.max(smoothstep(1.15, FLOOD.drownDepth, depth) * 0.6, 1 - this.breath, this._hurtFlash * 0.7);
    ui.setDanger(danger);
    if (danger > 0.25) {
      this._heartbeat -= dt;
      if (this._heartbeat <= 0) {
        audio.play('heartbeat', { intensity: danger });
        this._heartbeat = lerp(1.05, 0.42, danger);
      }
    }
  }

  /**
   * One-off damage by cause (HEALTH.damage). The red edge is kicked here: health.hurt is cleared at the start of
   * every health.update, which runs after the beats in a frame, so _updateHealth would never see this hit.
   */
  _hurt(cause) {
    this.health.damage(cause);
    this._hurtFlash = 1;
  }

  /** Show the health bar, pulse the red edge on damage, and end the chapter when the health is gone. */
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
      reason: fill('The cabin filled before the door gave way.'),
      onRetry: () => this.onRestart?.(), // the chapter again, from the waking
      onMenu: () => this.onQuit?.(),
    });
  }

  // ------------------------------------------------------------------------------------------- helpers

  /** A thought from the hero. Urgent lines replace what is showing; others wait their turn. */
  _say(text, duration = 2.6, urgent = false) {
    const L = this._lines;
    if (urgent) L.queue.length = 0;
    if (urgent || !this._lineBusy()) this._showLine(text, duration, urgent);
    else L.queue.push({ text, duration });
  }

  /** A line is still being spoken (or, with no voice, still on screen for its time). */
  _lineBusy() {
    return this.game.ui.speaking || this._clock < this._lines.until;
  }

  _showLine(text, duration, urgent = false) {
    const { ui } = this.game;
    // tokens are resolved now, with the profile as it is at this moment; the hero's lines are spoken in the hero's voice
    ui.showSubtitle(fill(text), { speaker: SPEAKER(), duration, role: 'hero', urgent });
    // spoken: the next thought waits for the voice (ui.speaking), plus a breath; silent: for the line's time on screen
    this._lines.until = this._clock + (ui.speaking ? 0.3 : duration + 0.35);
  }

  _tickLines() {
    const L = this._lines;
    if (L.queue.length && !this._lineBusy()) {
      const next = L.queue.shift();
      this._showLine(next.text, next.duration);
    }
  }

  /** Resolve after `seconds` of unpaused level time (released at once on dispose). */
  _wait(seconds) {
    return new Promise((resolve) => this._waits.push({ t: seconds, resolve }));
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

  /** A scripted sequence may go on only while the level is alive and still in its phase. */
  _still(phase) {
    return !this._disposed && this.phase === phase;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    const { ui, audio } = this.game;
    for (const w of this._waits.splice(0)) w.resolve();
    this._offStep?.();
    this._offBump?.();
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
    ui.showSkipHint(null);
    ui.setEyes?.(1, 0);
    ui.clearSubtitle();
    audio.setUnderwater(false);
    this.player.dispose();
    this.cam.dispose();
    this.flood.dispose();
    this.hero.dispose();
    this.cabin.dispose();
    this.scene.fog = null;
  }
}
