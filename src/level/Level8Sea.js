// =====================================================================================================
// Level8Sea - Part 8, "Cold Water" (the second and last part of chapter 4): the stern rail of a ship standing on end,
// the drop, the ship taking Ward down with her, and a quarter of a kilometre of open sea at night to a dark shape that
// turns out to be ice. The story and every number: script8.js.
//
// CONTRACT (used by states/Level8State.js and the tests):
//   new Level8Sea(game)
//   async build()                     the set (sea, ship, wreckage, boats, ice), the hero, the camera
//   scene, camera
//   start({ checkpoint, carry })      begin the part (on the rail), or take it up again at a checkpoint (CHECKPOINTS8:
//                                     'under' the fight back up, 'swim' on the surface after it, 'wreck1'..'wreck3' on
//                                     a piece of wreckage)
//   update(dt)
//   phase: PHASES8 (script8.js)       beat: BEATS8 (script8.js)        time: seconds of play so far
//   onRestart(checkpoint | null), onQuit, onContinue, onReplayChapter     set by the state
//   set (OpenSea), hero (Humanoid), health, task
//   k                                 how far the ship has gone down (OpenSea ship.setSink)
//   cold                              1 .. 0: the cold meter, the clock of the part (carried into chapter 5 as the
//                                     progress flag 'cold')
//   pos, vel, heading                 where Ward is on the sea (world x, z), how fast (m/s), which way Ward faces
//   debug: { info(), teleport(x, z), skipTo(beat), winTask(), setCold(k | null), timeScale(k), freezeAt(t),
//            step(seconds), drop(), window(), screen(what), breaker(), stroke(n) }
//   dispose()
// Objective ids in the HUD list: 'rail', 'up', 'shape', 'boat'.
//
// HOW IT RUNS. WORLD frame: the sea is level at y = 0; the swim goes along +X from where she went down (x ~ 0) to the
// empty boat against the ice (OPENSEA.lifeboat). There is no floor and no PlayerController: the level places the
// figure itself every frame, and drives every camera itself (no camera shake anywhere).
//   intro    the film: the ship standing on end against the stars, Ward a figure hanging from the top of her
//   hang     the mouse button (or Shift) held is the grip. Three lurches (warned); then she slides, and the sea comes
//            up the planking. Let go (or Space) on a rising swell: the drop
//   leap     ACTION: kick off the planking, one ballistic fall, feet first, into the swell (slow motion)
//   pulled   FILM: up once for air; she goes down beside Ward and the sea closes over; the boil
//   fight    push the mouse up again and again (or W): kick for the light, the breath running out
//   surface  ACTION: up through the boil, the gasp, the coughing
//   gone     FILM: nothing where she was; voices from the last boat ("Land!"); the dark shape
//   swim     strokes with the mouse (or A, D), W kicks, Shift ducks a breaker, F / a click takes wreckage
//   haul     GripTask: push the mouse away (or W) to heave up on to a piece of wreckage
//   climb    ACTION: over the edge and flat on it          rest   on it the cold stops; it breaks up; Space slips off
//   cramp    GripTask: push the mouse away to stretch the leg out
//   photo    ACTION: the photograph from the shirt pocket ("Clara."), once, a second wind
//   end      FILM: a hand on the gunwale of the empty boat; the dark shape over it is ice. The chapter's results.
// THE COLD NEVER WAITS: from the drop on, in the water the meter runs down the whole time, and empty it takes health.
// =====================================================================================================

import * as THREE from 'three';
import { CHAPTERS, OPENSEA, PARTS } from '../config.js';
import { angleDelta, clamp, damp, lerp, smoothstep } from '../core/mathx.js';
import { fill, getProfile } from '../core/profile.js';
import { getFlag, recordPart, retryHealth, saveCheckpoint, setFlag } from '../core/progress.js';
import { OpenSea } from '../world/opensea/OpenSea.js';
import { RAIL, WRECK as WRECK_SIZE, sinkKey } from '../world/opensea/layout.js';
import { taffrailLine } from '../world/opensea/SinkingShip.js';
import { deckY } from '../world/ship/hull.js';
import { Humanoid } from '../characters/Humanoid.js';
import { SURFACE, climbOutOrigin } from '../characters/clips.js';
import { GripTask, readInput } from '../tasks/index.js';
import { PartBase } from './PartBase.js';
import {
  BEATS8,
  BOAT_VOICE,
  BOAT_VOICE2,
  BREAKER,
  COLD,
  CRAMP,
  DROP,
  END8,
  GAME_OVER8,
  HANG,
  HINTS8,
  LINES8,
  OBJECTIVES8,
  PARROT_VOICE,
  PHOTO,
  SWIM,
  UNDER,
  WRECK,
} from './script8.js';

const CH = CHAPTERS[3]; // chapter 4
const PART = PARTS[7]; // part 8
const O = OPENSEA;
const PLAYING = new Set(['hang', 'fight', 'swim', 'haul', 'rest', 'cramp']);
const PAUSABLE = new Set(['intro', 'hang', 'fight', 'gone', 'swim', 'haul', 'rest', 'cramp']);
const MUSIC = { rail: 0.8, under: 1, gone: 0.35, open: 0.5, breakers: 0.85, last: 0.65, ice: 0.25 };
const at = (beat) => BEATS8.indexOf(beat);
const AHEAD = Math.PI / 2; // heading along +X
/** How far below the sea surface the figure's origin is, by what it is doing (its feet, for these clips). */
const OFF = { swim: 1.1, tread: 1.45, duck: 0.6 };
const WAVES = 1.45; // the open sea's swell: heavier than the film's
const GRAV = 9.8;

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _px = { x: 0, y: 0, onScreen: false };
const UP = new THREE.Vector3(0, 1, 0);

/** Ease in and out. */
const ease = (t) => t * t * (3 - 2 * t);
/** True when `mark` lies in (from, to]. */
const crossed = (from, to, mark) => from < mark && to >= mark;

export class Level8Sea extends PartBase {
  constructor(game) {
    super(game);
    this.PLAYING = PLAYING;
    this.PAUSABLE = PAUSABLE;
    this.beat = 'rail';
    this.phase = 'intro';
    this.k = HANG.k0;
    this.cold = 1;
    this.pos = new THREE.Vector3(O.splash.x, 0, O.splash.z);
    this.vel = new THREE.Vector3();
    this.heading = AHEAD;
    this.onReplayChapter = null;
    this.haulTask = new GripTask(WRECK.haul);
    this.stretchTask = new GripTask(CRAMP.stretch);

    this._lost = 'cold';
    this._heldCold = null;
    this._t = 0; // seconds into the current phase (films and action beats are timelines on it)
    this._slow = 1; // the slow motion of the drop
    this._slowTo = 1;
    this._timeK = 1; // debug: the level's time scale (0 freezes the picture for a still)
    this._freezeAt = null;
    this._hipOff = new THREE.Vector3(0, 1, 0); // hips minus the group's origin (world axes), from the last frame
    this._hips = new THREE.Vector3();
    this._view = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fresh: true, lambda: 3.5, fov: 55 };
    this._hang = null;
    this._leap = null;
    this._pulled = null;
    this._fight = null;
    this._climb = null;
    this._cramp = null;
    this._photo = null;
    this._end = null;
    this._next = 0; // the next piece of wreckage still ahead
    this._on = -1; // the piece Ward is on (haul, climb, rest)
    this._restT = 0;
    this._duck = 0;
    this._since = 9; // seconds since the last stroke
    this._lastKey = null;
    this._pull = 0; // pixels pulled toward you since the button went down (the stroke being drawn)
    this._turn = 0; // pixels drawn sideways in it
    this._steer = 9; // seconds since the mouse last turned Ward
    this._kicking = false;
    this._strokes = 0;
    this._breakIn = 2;
    this._waves = new Map();
    this._crampDone = false;
    this._photoDone = false;
    this._breath = 2; // seconds to the next breath that shows in the cold air
    this._off = OFF.tread;
    this._dip = 0; // seconds of the head under (a breaker ducked, the cramp)
    this._shiver = 0;
    this._late = false;
    this._entry = new THREE.Vector3(); // where Ward went into the sea

    this.debug = {
      info: () => this._info(),
      teleport: (x, z = 0) => {
        this.pos.set(x, 0, z);
        this.vel.set(0, 0, 0);
        this._view.fresh = true;
        return true;
      },
      skipTo: (beat) => this._skipTo(beat),
      winTask: () => {
        if (this.phase === 'fight') {
          this._fight.progress = 1;
          this._fight.won = true;
          return true;
        }
        if (!this.task) return false;
        this.task.win();
        return true;
      },
      setCold: (k) => {
        this._heldCold = k === null || k === undefined ? null : Number(k);
        if (this._heldCold !== null) this.cold = this._heldCold;
      },
      /** Tests and stills: the level's time scale (0 = frozen); freezeAt(t): freeze when the current phase is t s old. */
      timeScale: (k) => {
        const v = Number(k);
        if (Number.isFinite(v)) this._timeK = clamp(v, 0, 4);
        return this._timeK;
      },
      freezeAt: (t) => {
        const v = Number(t);
        this._freezeAt = Number.isFinite(v) ? v : null;
        if (this._freezeAt !== null) this._timeK = 1;
        return this._freezeAt;
      },
      /** Run the level on by `seconds` of its own time now, in 1/60 s frames (for stills taken frame by frame). */
      step: (seconds = 1 / 60) => {
        const k = this._timeK;
        this._timeK = 1;
        const n = Math.max(1, Math.round(Number(seconds) * 60));
        for (let i = 0; i < n; i++) {
          this.update(1 / 60);
          this.game.input.endFrame?.();
        }
        this._timeK = k;
        return { phase: this.phase, t: this._t };
      },
      /** Let go of the rail now (whatever the sea is doing). */
      drop: () => (this.phase === 'hang' ? (this._leapStart(), true) : false),
      window: () => this._window(),
      /** What is under a point of the screen (CSS px): the mesh's name and the hit point in the ship's frame. */
      pick: (sx, sy) => {
        const vp = this.game.viewport;
        const rc = new THREE.Raycaster();
        rc.setFromCamera(new THREE.Vector2((sx / vp.width) * 2 - 1, -(sy / vp.height) * 2 + 1), this.camera);
        const hit = rc.intersectObjects(this.scene.children, true).find((h) => h.object.visible && h.object.isMesh);
        if (!hit) return null;
        const local = this.set.ship.group.worldToLocal(hit.point.clone());
        return { name: hit.object.name, mat: hit.object.material?.name, local: local.toArray().map((n) => +n.toFixed(2)), dist: +hit.distance.toFixed(2) };
      },
      screen: (what) => this._screen(what),
      breaker: () => this.set.breakers.spawn(this.pos.x + BREAKER.ahead, this.pos.z, 1),
      /** calm(true): the level sends no breakers of its own (debug.breaker() still sends one). */
      calm: (on = true) => {
        this._calm = !!on;
        return this._calm;
      },
      stroke: (n = 1) => {
        for (let i = 0; i < n; i++) this._stroke(this._lastKey === 'A' ? 'D' : 'A');
      },
    };
  }

  get setGroup() {
    return this.room;
  }

  get gameOver() {
    return { title: 'Lost with the Meridian', reason: GAME_OVER8[this._lost] || GAME_OVER8.cold };
  }

  async build() {
    const game = this.game;
    this.room = new THREE.Group(); // the world frame (nothing here tilts)
    this.room.name = 'RoomRoot';
    this.scene.add(this.room);
    this.set = new OpenSea(game);
    this.set.attach(this.scene);
    this.set.sea.setWaveScale(WAVES);

    this.hero = new Humanoid({ preset: 'hero', female: getProfile().gender === 'f' });
    this.hero.setLifebelt(true);
    this.hero.setWet(0.5);
    this.hero.setWetLevel(0.4);
    this.hero.setGroundShadow?.(0);
    this.scene.add(this.hero.group);
    this.photo = makePhotograph();
    this.photo.visible = false;
    this.hero.mount('handR').add(this.photo);

    // where Ward hangs: on the curve of the taffrail round the counter, on the port side, between the ensign staff on
    // the centreline and the port quarter's mooring bitts, with nothing under it down the planking for a body's breadth
    // either side (the steering-gear house is inboard of |z| 3.3, the bitts at z -4.75 further down): see HANG.railZ
    const line = taffrailLine(400);
    let best = line[0];
    for (const p of line) if (p.z < 0 && Math.abs(p.z - HANG.railZ) < Math.abs(best.z - HANG.railZ)) best = p;
    this._anchor = new THREE.Object3D();
    this._anchor.name = 'part8:hang';
    this._anchor.position.set(best.x, deckY(best.x) + RAIL.deckThick + RAIL.height, best.z);
    this._anchor.rotation.y = Math.atan2(best.nx, best.nz);
    this.set.ship.group.add(this._anchor);
    const tip = line[(line.length - 1) / 2];
    this._tip = new THREE.Object3D();
    this._tip.position.set(tip.x, deckY(tip.x) + RAIL.deckThick + RAIL.height, 0);
    this.set.ship.group.add(this._tip);

    this.camera.fov = 55;
    this.camera.near = 0.05;
    this.camera.far = 7000;
    this.camera.updateProjectionMatrix();
    this._offBlur = game.events.on('blur', () => {
      if (!this._disposed && !game.paused && !game.ui.modal && PAUSABLE.has(this.phase)) this._pause();
    });
    game.setBloom({ strength: 0.5, radius: 0.6, threshold: 0.8 });
  }

  start({ checkpoint = null, carry = false } = {}) {
    const { audio, ui } = this.game;
    this._carry = carry;
    audio.setAmbience('seaAfter', { fade: 1.5 });
    audio.playMusic('flood', { fade: 3 });
    ui.setLetterbox(false, 0);
    if (checkpoint) {
      this.health.restore(retryHealth());
      const cold = clamp(getFlag('cold8') ?? 0.8, 0.4, 1); // (read first: setting up the beat saves it again)
      const n = /^wreck[123]$/.test(checkpoint) ? Number(checkpoint.slice(5)) : 0;
      if (n) this._world('open', n);
      else if (checkpoint === 'swim') this._world('open');
      else this._world('under');
      this.cold = cold;
      setFlag('cold8', cold);
    } else this._world('rail');
    ui.setHealth(this.health.fraction);
    this._refreshObjectives();
    if (!checkpoint && !carry) ui.showCard({ kicker: CH.kicker, title: PART.title, duration: 4, position: 'lower' });
  }

  // ------------------------------------------------------------------------------------------- set up a beat

  /** Put the world in the state it has at the start of a beat (`piece`: on that piece of wreckage, 1-based). */
  _world(beat, piece = 0) {
    const { ui, audio } = this.game;
    const set = this.set;
    const i = at(beat);
    this.beat = beat;
    this.task = null;
    this._forget();
    this._hush();
    this._hand(false);
    ui.hideMash();
    ui.showPrompt(null);
    ui.setMarker(null);
    ui.setRing(null);
    ui.setBreath(null);
    audio.setUnderwater(false);
    this._heldCold = null;
    this.cold = 1;
    this._slow = this._slowTo = 1;
    this._hang = this._leap = this._pulled = this._fight = this._climb = this._cramp = this._photo = this._end = null;
    this._duck = this._dip = 0;
    this._since = 9;
    this._lastKey = null;
    this._pull = this._turn = 0;
    this._steer = 9;
    this._breakIn = 2;
    this._waves.clear();
    this._on = -1;
    this._restT = 0;
    this._late = false;
    this.vel.set(0, 0, 0);
    this.photo.visible = false;
    for (const s of ['L', 'R']) {
      this.hero.setHandTarget?.(s, null, { blend: 0 });
      this.hero.setFootTarget?.(s, null, { blend: 0 });
    }
    this._face(null);
    this.hero.setTalking?.(false);
    this.hero.setAim(0, 0);
    this.hero.setAct(0);
    // the ship: standing on end for the rail, gone after
    this.k = i <= at('rail') ? HANG.k0 : 1;
    set.ship.setSink(this.k);
    set.ship.setLights(i <= at('rail') ? 1 : 0);
    // the wreckage where the set put it, whole
    this._next = 0;
    for (let n = 0; n < set.wreckage.length; n++) {
      set.wreckage[n].x = O.wreckage[n].x;
      set.wreckage[n].z = O.wreckage[n].z;
      set.wreckage[n].setLoad(0);
    }
    if (i > at('rail')) {
      this.hero.setWet(1);
      this.hero.setWetLevel(1.8);
    }
    // taken up again on the surface after her going: the boil over her has been dying down for half a minute
    if (i > at('under')) this.set._ship.ageBoil(30);
    this._entry.set(O.splash.x, 0, O.splash.z);
    this.heading = AHEAD;
    if (beat === 'rail') {
      this._intro();
    } else if (beat === 'under') {
      this._fightStart();
    } else {
      // on the surface, the ship gone: at the surfacing point, or further on for a later beat, or on a piece
      const start = { gone: [O.splash.x + 1, O.splash.z], open: [O.splash.x + 1, O.splash.z], breakers: [O.breakers.from + 1, 0], last: [O.breakers.to + 1, -1], ice: [O.lifeboat.x - 9, O.lifeboat.z + 1] }[beat];
      this.pos.set(start[0], 0, start[1]);
      while (this._next < set.wreckage.length && set.wreckage[this._next].x < this.pos.x + 1) this._next++;
      if (this.pos.x > CRAMP.at) this._crampDone = true;
      if (piece) {
        const w = set.wreckage[piece - 1];
        this._next = piece - 1;
        this._on = piece - 1;
        this.pos.set(w.x, 0, w.z);
        this.phase = 'rest';
        w.setLoad(1);
        this.hero.play('cling', { fade: 0 });
        this._cinema(false);
      } else {
        this._swimStart(true);
      }
    }
    this._view.fresh = true;
  }

  // ------------------------------------------------------------------------------------------- frame

  update(dt) {
    if (dt > 0 && !this.game.paused) this._slow = damp(this._slow, this._slowTo, 9, dt);
    if (this._freezeAt !== null && this._t >= this._freezeAt) {
      this._freezeAt = null;
      this._timeK = 0;
    }
    dt *= this._slow * this._timeK;
    if (!this._beginFrame(dt)) return;
    const prev = this._t;
    this._t += dt;
    const p = this.phase;
    if (p === 'intro') this._updateIntro(dt, prev);
    else if (p === 'hang') this._updateHang(dt);
    else if (p === 'leap') this._updateLeap(dt);
    else if (p === 'pulled') this._updatePulled(dt, prev);
    else if (p === 'fight') this._updateFight(dt);
    else if (p === 'surface') this._updateSurface(dt, prev);
    else if (p === 'gone') this._updateGone(dt, prev);
    else if (p === 'swim') this._updateSwim(dt);
    else if (p === 'haul') this._updateHaul(dt);
    else if (p === 'climb') this._updateClimb(dt);
    else if (p === 'rest') this._updateRest(dt);
    else if (p === 'cramp') this._updateCramp(dt);
    else if (p === 'photo') this._updatePhoto(dt, prev);
    else if (p === 'end') this._updateEnd(dt, prev);
    this._applyWorld(dt);
    this._updateHealth(dt);
    if (PLAYING.has(this.phase)) this._danger(dt, Math.max((1 - smoothstep(0, COLD.low, this.cold)) * 0.7, this.phase === 'fight' ? 0.5 * (1 - this._fight.breath) : 0));
    else this._danger(dt, 0);
    this._updateKeys();
    this._updateCursor();
    this.hero.update(dt);
    this.hero.getBonePosition('hips', this._hips);
    this._hipOff.copy(this._hips).sub(this.hero.group.position);
    this._breathe(dt);
    this._placeCamera(dt);
    this.set.update(dt, this._clock, this.camera);
  }

  /** The ship, the boats, the sky, the cold, the score. */
  _applyWorld(dt) {
    const { ui, audio } = this.game;
    const set = this.set;
    set.ship.setSink(this.k);
    // the lights: burning on the rail, flickering as she slides, gone with her
    const kk = this.k;
    const lights = kk < 0.9 ? 1 : kk < 0.93 ? (Math.sin(this._clock * 29) > -0.2 ? 0.8 : 0.15) : 0;
    set.ship.setLights(lights);
    if (kk >= 0.93 && this._once('dark')) audio.play('lightFlicker', { intensity: 1 });
    // the last boat rows away with its lantern; the empty one lies against the ice
    const lb = set.lastBoat;
    const away = this._clock;
    lb.x = O.lastBoat.x + 0.55 * away;
    lb.z = O.lastBoat.z + 0.9 * away;
    lb.setLantern(clamp(1 - away / 400, 0.4, 1));
    // first light as the ice comes near
    const x = this.pos.x;
    const dawn = at(this.beat) >= at('gone') ? smoothstep(120, O.lifeboat.x, x) : 0;
    set.setDawn(dawn * 0.8);
    if (this.phase !== 'end') set.berg.setReveal(dawn * 0.55);
    // the cold: from the drop on, the whole time Ward is in the water
    const inWater = this.phase === 'swim' || this.phase === 'haul' || this.phase === 'cramp' || this.phase === 'fight';
    if (dt > 0 && this._heldCold === null) {
      if (inWater) this.cold = Math.max(0, this.cold - (dt / COLD.seconds) * (this._kicking ? COLD.kick : 1));
      else if (this.phase === 'rest') this.cold = Math.min(Math.max(this.cold, COLD.restTo), this.cold + COLD.rest * dt);
    }
    if (inWater && this.cold <= 0 && dt > 0) {
      this._lost = 'cold';
      this.health.damage(COLD.drain * dt, 'cold');
    }
    const showCold = at(this.beat) >= at('under') && this.phase !== 'end' && this.phase !== 'complete';
    ui.setCold(showCold ? this.cold : null);
    if (this.cold < COLD.low && inWater && this._once('coldLow')) ui.toast(fill('You are losing to the cold. Rest on wreckage where you can.'), { duration: 3.6, tone: 'warn' });
    audio.setMusicIntensity(MUSIC[this.beat] ?? 0.5);
    // the shiver: cold, and fear on the rail
    // (the shiver too moves gripping hands off what they hold: kept faint while they hold something)
    const cold = at(this.beat) >= at('gone') ? 0.25 + 0.6 * (1 - this.cold) : 0.2;
    const want = this.phase === 'hang' || this.phase === 'intro' ? 0.35 : cold; // (fear on the rail shows too)
    this._shiver = dt > 0 ? damp(this._shiver, want, want < this._shiver ? 8 : 1.5, dt) : want;
    this.hero.setShiver?.(this._shiver);
  }

  /** Phases in which Ward's hands are holding something (the rail, an edge, the gunwale, the foot, the photograph). */
  _gripping() {
    const p = this.phase;
    return p === 'intro' || p === 'hang' || p === 'haul' || p === 'end' || p === 'cramp' || p === 'photo' || (p === 'pulled' && this._late && this._t < 1.6);
  }

  /**
   * A face. (Humanoid's expression layer moves the head and shoulders AFTER the hands are put on their targets, which
   * pulls a gripping hand ~9 cm off what it holds at full strength: while the hands hold something the face is shown
   * at a little over a third, where the painted face still shows and the hands stay within 3 cm.)
   */
  _face(name, amount = 1) {
    // (Humanoid now applies faces and the shiver before solving the hands: no cap needed any more)
    this.hero.setExpression?.(name, amount);
  }

  _setBeat(beat) {
    if (this.beat === beat) return;
    this.beat = beat;
    this._refreshObjectives();
  }

  _refreshObjectives() {
    const i = at(this.beat);
    const list = [];
    if (i <= at('rail')) list.push({ id: 'rail', text: fill(this._hang && this._hang.slide ? OBJECTIVES8.drop : OBJECTIVES8.hold), active: true, done: false });
    else if (i === at('under')) list.push({ id: 'up', text: fill(OBJECTIVES8.up), active: this.phase === 'fight', done: this.phase === 'surface' });
    else {
      list.push({
        id: 'shape',
        text: fill(this.phase === 'rest' ? OBJECTIVES8.rest : OBJECTIVES8.shape),
        active: i < at('ice'),
        done: i >= at('ice'),
        hint: this.phase === 'rest' ? HINTS8.rest : this.phase === 'haul' ? HINTS8.haul : this.phase === 'swim' && i === at('open') ? HINTS8.swim : undefined,
      });
      if (i >= at('last')) list.push({ id: 'boat', text: fill(OBJECTIVES8.boat), active: i < at('ice'), done: i >= at('ice') });
    }
    this.game.ui.setObjectives(list, { title: PART.title });
  }

  /** A film or an action beat: the bars come in and the HUD goes, so nothing lies over the picture. */
  _cinema(on) {
    const { ui } = this.game;
    ui.setLetterbox(on, 0.5);
    ui.showHUD(!on);
    ui.showControls(!on);
    if (!on) ui.setHealth(this.health.fraction);
  }

  _phase(p) {
    this.phase = p;
    this._t = 0;
  }

  // ------------------------------------------------------------------------------------------- the rail

  /** Where the hands are on the rail, and the frame of the stern there (world). */
  _railFrame(out = this._rf || (this._rf = { S: new THREE.Vector3(), out: new THREE.Vector3(), T: new THREE.Vector3(), N: new THREE.Vector3(), Nh: new THREE.Vector3(), side: new THREE.Vector3(), palms: new THREE.Vector3(), heading: 0 })) {
    const a = this._anchor;
    if (this.set.ship.sink !== this.k) this.set.ship.setSink(this.k); // (the ship where the level has her this frame)
    a.getWorldPosition(out.S);
    a.getWorldQuaternion(_q);
    out.out.set(0, 0, 1).applyQuaternion(_q);
    out.T.set(1, 0, 0).applyQuaternion(_q);
    out.N.set(0, 1, 0).applyQuaternion(_q); // the deck's normal: away from the planking
    out.Nh.set(out.N.x, 0, out.N.z).normalize();
    out.palms.copy(out.S).addScaledVector(out.out, -0.05);
    out.heading = Math.atan2(-out.Nh.x, -out.Nh.z); // facing the planking
    // across the planking, toward the stern's tip (where the rail rises to the ensign staff)
    const tw = this._tip.getWorldPosition(this._tipW || (this._tipW = new THREE.Vector3()));
    out.side.set(-out.Nh.z, 0, out.Nh.x);
    if (out.side.x * (tw.x - out.S.x) + out.side.z * (tw.z - out.S.z) < 0) out.side.negate();
    return out;
  }

  /** Ship sink k at which her stern rail stands at height y (her last tenth: the rail coming down). */
  _kAt(y) {
    let lo = HANG.k0;
    let hi = 1;
    for (let i = 0; i < 30; i++) {
      const m = 0.5 * (lo + hi);
      if (sinkKey('y', m) > y) lo = m;
      else hi = m;
    }
    return 0.5 * (lo + hi);
  }

  /** The drop as it stands: feet over the sea, how fast the swell under Ward is rising, and whether it is clean. */
  _window() {
    const rf = this._railFrame();
    const sea = this.set.sea;
    const x = rf.palms.x + rf.Nh.x * 0.5;
    const z = rf.palms.z + rf.Nh.z * 0.5;
    const h = this.set.getHeightAt(x, z);
    const rise = (sea.getHeightAt(x, z, sea.time + 0.08) - sea.getHeightAt(x, z, sea.time - 0.08)) / 0.16;
    const feet = rf.palms.y - HANG.feet - h;
    const clean = feet >= DROP.low && feet <= DROP.high && rise > DROP.rising;
    return { feet, rise, clean, sea: h };
  }

  _intro() {
    this._phase('intro');
    this._cinema(true);
    this._hang = { t: 0, taken: false, gripping: true, slips: 0, lurch: -1, lurchT: 0, kFrom: HANG.k0, kTo: HANG.k0, slide: false, slideT: 0, y0: 0, warned: -1, oneHand: 0, footOn: 1, swing: 0, swingV: 0 };
    this.hero.play('hang', { fade: 0 });
    this._face('fear', 0.8);
    this._placeHang(0);
  }

  _updateIntro(dt, prev) {
    const t = this._t;
    this._placeHang(dt);
    if (crossed(prev, t, 4.0)) {
      this._say(LINES8.hold, 2.6, true);
      this.hero.setTalking?.(true);
    }
    if (crossed(prev, t, 6.4)) this.hero.setTalking?.(false);
    if (t >= HANG.intro) this._hangStart();
  }

  _hangStart() {
    const { ui } = this.game;
    this._phase('hang');
    this._cinema(false);
    this._hand(true);
    this._view.fresh = true;
    this._refreshObjectives();
    ui.toast(fill(HINTS8.hold), { duration: 5 });
  }

  _updateHang(dt) {
    const { ui, input, audio } = this.game;
    const H = this._hang;
    const snap = readInput(input, this._snap);
    H.t += dt;
    const gripping = !!(snap.down.M || snap.down.Shift);
    if (gripping) H.taken = true;
    H.gripping = gripping || !H.taken;
    // the lurches: warned, then she drops a step
    const L = HANG.lurches;
    const next = L[H.lurch + 1];
    if (next && H.t >= next.at - HANG.warn && H.warned < H.lurch + 1) {
      H.warned = H.lurch + 1;
      audio.play('groan', { intensity: 1, pitch: 0.75 });
      audio.play('creak', { intensity: 0.8, pitch: 0.6 });
    }
    if (next && H.t >= next.at) {
      H.lurch++;
      H.lurchT = 0;
      H.since = 0;
      H.kFrom = this.k;
      H.kTo = this.k + next.dk;
      audio.play('rumble', { intensity: 0.9 });
      audio.play('impact', { intensity: 0.5, pitch: 0.5 });
      H.swingV += 2.2;
      H.footOn = 0;
      if (!gripping) {
        if (H.oneHand > 0 || H.slips > 0) {
          // torn off the rail altogether: a drop from up there
          this._slips++;
          this._leapStart(true);
          return;
        }
        H.slips++;
        H.oneHand = 2.4;
        this._slips++;
        this._hurt(HANG.slipHurt, 'slip');
        this._lost = 'fall';
        audio.play('scrape', { intensity: 0.7 });
        ui.toast(fill('One hand torn off the rail! HOLD the mouse button (or Shift) when she lurches.'), { duration: 3.6, tone: 'warn' });
      }
    }
    let lurching = false;
    if (H.lurch >= 0) H.since = (H.since ?? 0) + dt;
    if (H.lurch >= 0 && H.lurchT < HANG.length) {
      H.lurchT += dt;
      const u = clamp(H.lurchT / HANG.length);
      this.k = lerp(H.kFrom, H.kTo, 1 - (1 - u) * (1 - u));
      lurching = true;
    } else if (H.footOn < 1) H.footOn = Math.min(1, H.footOn + dt * 1.2);
    if (H.oneHand > 0 && gripping) H.oneHand -= dt;
    const warning = next && H.t >= next.at - HANG.warn;
    // the slide: after the last lurch she goes, and the sea comes up the planking
    if (!H.slide && H.lurch === L.length - 1 && H.since >= HANG.length + 1.0) {
      H.slide = true;
      H.slideT = 0;
      H.y0 = sinkKey('y', this.k);
      audio.play('groan', { intensity: 1, pitch: 0.55 });
      audio.play('rumble', { intensity: 1 });
      this._say(LINES8.going, 1.6, true);
      ui.toast(fill(HINTS8.drop), { duration: 5.5 });
      this._refreshObjectives();
    }
    if (H.slide) {
      H.slideT += dt;
      const s = HANG.slide;
      const e = HANG.ease;
      const d = H.slideT < e ? (s * H.slideT * H.slideT) / (2 * e) : s * (H.slideT - e / 2);
      this.k = Math.max(this.k, this._kAt(H.y0 - d));
    }
    this._placeHang(dt);
    // let go: the button let up (once it has been taken), or Space
    const win = this._window();
    if (snap.pressed.Space > 0 || (H.taken && !gripping)) {
      input.consume('jump');
      this._leapStart(false);
      return;
    }
    // too late: the sea has Ward's legs, and she takes Ward down with her
    if (win.feet < 0.35) {
      this._late = true;
      this._pulledStart();
      return;
    }
    // the strip and the ring
    if (H.slide) {
      this._project(this._hips.x, win.sea + 0.2, this._hips.z, _px);
      const k = clamp((win.feet - DROP.low) / 14);
      ui.setRing(_px.onScreen ? _px : { x: this.game.viewport.width / 2, y: this.game.viewport.height * 0.7 }, k, { label: win.clean ? 'LET GO' : win.feet > DROP.high ? 'Too high' : 'Wait for the swell', state: win.clean ? 'go' : '' });
      ui.showMash({ label: win.clean ? 'NOW: let go' : 'Hold on', progress: 1 - k, stage: 1, stages: 2, keys: [{ key: 'Mouse', state: win.clean ? 'next' : 'hold' }, { key: 'Space', state: win.clean ? 'next' : 'idle' }], hint: HINTS8.drop });
    } else {
      ui.setRing(null);
      ui.showMash({ label: warning || lurching ? 'She is lurching: HOLD ON' : 'Hold on', progress: H.gripping ? 1 : 0.2, stage: 0, stages: 2, keys: [{ key: 'Mouse', state: 'hold' }, { key: 'Shift', state: 'hold' }], hint: warning || lurching ? HINTS8.lurch : HINTS8.hold });
    }
    this._cursorState = gripping ? 'grip' : 'open';
    this._face(lurching || warning ? 'fear' : 'strain', lurching ? 1 : 0.7);
  }

  /** The figure hanging from the rail: the hang clip at the palms, the hands on the cap, the feet on the planking. */
  _placeHang(dt) {
    const H = this._hang;
    const rf = this._railFrame();
    const hero = this.hero;
    const g = hero.group;
    // the swing: knocked off the planking by a lurch, it swings back and the feet find the planks again
    if (dt > 0) {
      const want = HANG.footAim * H.footOn;
      H.swingV += (-(H.swing - want) * 14 - H.swingV * 2.6) * dt;
      H.swing += H.swingV * dt * 10;
    }
    g.position.copy(rf.palms); // (the clip hangs at full stretch from palms 0.08 either side of its origin)
    g.rotation.set(0, rf.heading, 0);
    hero.setAim(0, clamp(H.swing, -10, 30));
    hero.setAct(H.footOn < 0.6 ? 0.55 : 0.25);
    // hands on the cap, a hand's breadth either side of the middle (one torn off: hanging by the left)
    _a.copy(rf.palms).addScaledVector(rf.T, 0.085);
    _b.copy(rf.palms).addScaledVector(rf.T, -0.085);
    const left = (this._handL || (this._handL = new THREE.Vector3())).copy(_a);
    const right = (this._handR || (this._handR = new THREE.Vector3())).copy(_b);
    // (which of the two is the figure's left: its left is +X of its own frame)
    const lx = Math.cos(rf.heading);
    const lz = -Math.sin(rf.heading);
    if (rf.T.x * lx + rf.T.z * lz < 0) {
      left.copy(_b);
      right.copy(_a);
    }
    hero.setHandTarget?.('L', left, { blend: 0.15, grip: 0.95 });
    hero.setHandTarget?.('R', H.oneHand > 0 ? null : right, { blend: 0.25, grip: 0.95 });
    // the feet on the planking (the deck's plane is 1.1 m in from the cap), when they are on it
    if (H.footOn > 0.5) {
      _c.copy(rf.S).addScaledVector(rf.N, -1.1); // a point of the deck
      for (const s of ['L', 'R']) {
        const side = s === 'L' ? 1 : -1;
        const f = s === 'L' ? (this._footL || (this._footL = new THREE.Vector3())) : (this._footR || (this._footR = new THREE.Vector3()));
        f.copy(rf.palms).addScaledVector(UP, -1.75 + (s === 'L' ? 0.12 : -0.05));
        f.x += lx * side * 0.13;
        f.z += lz * side * 0.13;
        const d = _v.copy(f).sub(_c).dot(rf.N) - 0.11;
        f.addScaledVector(rf.N, -d);
        hero.setFootTarget?.(s, f, { blend: 0.3 });
      }
    } else {
      hero.setFootTarget?.('L', null, { blend: 0.2 });
      hero.setFootTarget?.('R', null, { blend: 0.2 });
    }
  }

  // ------------------------------------------------------------------------------------------- the drop

  /** Let go: kick off the planking and fall. torn: torn off by a lurch (no kick to speak of). */
  _leapStart(torn = false) {
    const { ui, audio } = this.game;
    const rf = this._railFrame();
    const win = this._window();
    const hero = this.hero;
    const quality = torn ? 'high' : win.clean ? 'clean' : win.feet > DROP.high ? 'high' : 'flat';
    this._leap = { t: 0, quality, feet: win.feet, H: new THREE.Vector3().copy(this._hips), v: new THREE.Vector3(), inWater: false, wt: 0, heading: rf.heading, cam: null };
    const L = this._leap;
    const kick = torn ? 0.6 : DROP.kick;
    L.v.set(rf.Nh.x * kick, torn ? 0 : DROP.up, rf.Nh.z * kick);
    // the camera for it, placed once: off to the side, between Ward and the sea, the whole fall and the splash in it
    const land = _v.copy(L.H).addScaledVector(rf.Nh, kick * 1.2);
    const mid = (win.sea + L.H.y) * 0.5;
    const cam = new THREE.Vector3().copy(L.H).addScaledVector(rf.Nh, 6.8).addScaledVector(rf.side, 4.2);
    cam.y = Math.max(win.sea + 1.4, mid + 0.6);
    L.cam = { pos: cam, from: new THREE.Vector3().copy(L.H), to: new THREE.Vector3(land.x, win.sea + 0.4, land.z) };
    this._phase('leap');
    this._hand(false);
    this._cinema(true);
    ui.hideMash();
    ui.setRing(null);
    for (const s of ['L', 'R']) {
      hero.setHandTarget?.(s, null, { blend: 0.12 });
      hero.setFootTarget?.(s, null, { blend: 0.1 });
    }
    hero.setAim(0, 0);
    hero.setAct(0);
    hero.play('fallFeet', { fade: 0.22 });
    this._face('fear', 1);
    audio.play('gasp');
    if (quality === 'clean') this._say(LINES8.now, 0.9, true);
    this._slowTo = DROP.slow;
    this._view.fresh = true;
  }

  _updateLeap(dt) {
    const { audio } = this.game;
    const L = this._leap;
    const hero = this.hero;
    L.t += dt;
    hero.setAct(clamp(L.t / 0.9));
    if (!L.inWater) {
      L.v.y -= GRAV * dt;
      L.H.addScaledVector(L.v, dt);
      hero.getBonePosition('footL', _v);
      const sea = this.set.getHeightAt(L.H.x, L.H.z);
      if (_v.y <= sea + 0.02) {
        // into the sea
        L.inWater = true;
        L.wt = 0;
        this._entry.set(L.H.x, sea, L.H.z);
        const hard = L.quality === 'clean' ? 1.3 : L.quality === 'flat' ? 1.7 : 2.3;
        this.set.splash(L.H.x, sea, L.H.z, hard);
        audio.play('splash', { intensity: 1 });
        audio.play('bubbles', { intensity: 0.9 });
        hero.setWet(1);
        hero.setWetLevel(1.8);
        this._afterDrop(L);
      }
    } else {
      // under: the water takes the speed off it
      L.wt += dt;
      const k = Math.exp(-4.5 * dt);
      L.v.multiplyScalar(k);
      L.v.y = Math.min(L.v.y, -0.4 * (1 - L.wt));
      L.H.addScaledVector(L.v, dt);
      if (L.wt > 0.25) this._slowTo = 1;
      if (L.wt > 0.75) {
        this._pulledStart();
        return;
      }
    }
    hero.group.position.copy(L.H).sub(this._hipOff);
    hero.group.rotation.set(0, L.heading, 0);
  }

  /** What the drop cost. */
  _afterDrop(L) {
    const { ui } = this.game;
    if (L.quality === 'clean') return;
    this._slips++;
    this._lost = 'fall';
    if (L.quality === 'flat') {
      this._hurt(DROP.flatHurt, 'flatLanding');
      this.cold = Math.max(0, this.cold - DROP.flatCold);
      ui.toast(fill('A slap off the back of a swell! Let go as one rises under you.'), { duration: 3.6, tone: 'warn' });
    } else {
      const over = Math.max(0, L.feet - DROP.high);
      this._hurt(DROP.highHurt + DROP.perMetre * over, 'highFall');
      this.cold = Math.max(0, this.cold - DROP.highCold);
      ui.toast(fill('Too high! Wait for the sea to come up before you let go.'), { duration: 3.6, tone: 'warn' });
    }
  }

  // ------------------------------------------------------------------------------------------- dragged under

  _pulledStart() {
    const { audio, ui } = this.game;
    const hero = this.hero;
    const late = this._late;
    this._setBeat('under');
    this._phase('pulled');
    this._hand(false);
    this._cinema(true);
    ui.hideMash();
    ui.setRing(null);
    this._slowTo = 1;
    const rf = this._railFrame();
    this.heading = this._leap ? this._leap.heading : rf.heading;
    if (late) {
      // never let go: the sea came up the planking and over Ward on the rail
      this._entry.set(this._hips.x, 0, this._hips.z);
      audio.play('waterSurge', { intensity: 1 });
      this._slips++;
      ui.toast(fill('Too late! She took you down with her. Let go before the sea reaches you.'), { duration: 3.6, tone: 'warn' });
    }
    // where Ward is in the water (the hips), and the point she is going down at
    const w = new THREE.Vector3(this._entry.x, 0, this._entry.z);
    this._pulled = { t: 0, late, w, from: new THREE.Vector3().copy(this._hips), k0: this.k, cam: null, under: late, rail: new THREE.Vector3().copy(rf.palms) };
    const P = this._pulled;
    // the camera: on the water, off to the side, the stern going down past Ward behind
    const cam = new THREE.Vector3(w.x, 0, w.z).addScaledVector(rf.Nh, 6.2).addScaledVector(rf.side, 4.2);
    P.cam = cam;
    this.set._ship.wreck.x = w.x - rf.Nh.x * 1.2; // (the boil wells up where the last of her goes)
    this.set._ship.wreck.z = w.z - rf.Nh.z * 1.2;
    this.set._ship.flotsam.position.set(this.set._ship.wreck.x, 0, this.set._ship.wreck.z);
    if (!late) {
      hero.play('surfaceGasp', { fade: 0.15 });
      this._face('fear', 1);
    } else {
      hero.play('hang', { fade: 0.1 });
    }
    this.pos.set(w.x, 0, w.z);
    audio.play('rumble', { intensity: 1 });
    this._view.fresh = true;
  }

  _updatePulled(dt, prev) {
    const { audio } = this.game;
    const P = this._pulled;
    const hero = this.hero;
    const g = hero.group;
    const t = this._t;
    // she goes: the last of her slides down past Ward in four seconds, faster and faster
    const u = clamp(t / 4.2);
    this.k = lerp(P.k0, 1, u * u);
    const sea = this.set.getHeightAt(P.w.x, P.w.z);
    if (P.late) {
      // carried down on the rail, then let go deep down
      const rf = this._railFrame();
      if (t < 1.6) {
        g.position.copy(rf.palms);
        g.rotation.set(0, rf.heading, 0);
        hero.setHandTarget?.('L', this._handL, { blend: 0.1 });
        hero.setHandTarget?.('R', this._handR, { blend: 0.1 });
      } else {
        hero.setHandTarget?.('L', null);
        hero.setHandTarget?.('R', null);
        g.position.set(P.w.x, sea - 4, P.w.z);
      }
      if (crossed(prev, t, 0.2)) audio.play('bubbles', { intensity: 1 });
    } else {
      // up once for air (the gasp), then the suction: dragged toward her and under, the hands last
      const hx = P.w.x;
      const hz = P.w.z;
      if (t < 1.4) {
        const rise = ease(clamp(t / 0.35));
        g.position.set(hx, sea - SURFACE.y - 0.7 * (1 - rise), hz);
        if (crossed(prev, t, 0.24)) {
          this.set.splash(hx, sea, hz, 0.5);
          audio.play('gasp');
        }
      } else {
        if (crossed(prev, t, 1.4)) {
          // surfaceGasp has settled into tread's first pose with its trunk at the origin: tread (origin at the feet)
          // takes over at once with the group lowered by its trunk height (Humanoid.js, WP26)
          hero.play('tread', { fade: 0 });
          audio.play('waterSurge', { intensity: 1 });
          audio.play('gasp', { pitch: 1.2 });
        }
        const s = clamp((t - 1.4) / 1.5);
        const down = 2.6 * s * s;
        const toShip = 1.1 * s;
        const wx = this.set._ship.wreck.x;
        const wz = this.set._ship.wreck.z;
        const dx = wx - hx;
        const dz = wz - hz;
        const d = Math.hypot(dx, dz) || 1;
        g.position.set(hx + (dx / d) * toShip, sea - SURFACE.y - SURFACE.treadTrunk - down, hz + (dz / d) * toShip);
        // the hands up, reaching for the air that is going
        hero.getBonePosition('head', _a);
        const reach = (this._reachL || (this._reachL = new THREE.Vector3())).set(_a.x + 0.18 * Math.cos(this.heading), Math.max(_a.y + 0.55, sea + 0.25 - 0.3 * s), _a.z - 0.18 * Math.sin(this.heading));
        const reach2 = (this._reachR || (this._reachR = new THREE.Vector3())).set(_a.x - 0.2 * Math.cos(this.heading), Math.max(_a.y + 0.5, sea + 0.2 - 0.35 * s), _a.z + 0.2 * Math.sin(this.heading));
        hero.setHandTarget?.('L', reach, { blend: 0.35, grip: 0.4 });
        hero.setHandTarget?.('R', reach2, { blend: 0.35, grip: 0.5 });
        if (crossed(prev, t, 2.35)) {
          audio.play('bubbles', { intensity: 1 });
          this.set.splash(g.position.x, sea, g.position.z, 0.7);
        }
      }
      g.rotation.set(0, this.heading, 0);
    }
    if (t >= UNDER.film) this._fightStart();
  }

  // ------------------------------------------------------------------------------------------- the fight back up

  _fightStart() {
    const { ui, audio } = this.game;
    const hero = this.hero;
    this._setBeat('under');
    this._phase('fight');
    this._cinema(false);
    this._hand(true);
    this.k = 1;
    const w = this._pulled ? this._pulled.w : this._entry;
    this.pos.set(w.x, 0, w.z);
    // Ward comes up at the edge of the boil over her, on the side away from where she went (the camera outside it,
    // looking back at Ward with the white water behind)
    const wr = this.set._ship.wreck;
    let ox = w.x - wr.x;
    let oz = w.z - wr.z;
    const ol = Math.hypot(ox, oz);
    if (ol < 0.5) {
      ox = 1;
      oz = 0;
    } else {
      ox /= ol;
      oz /= ol;
    }
    this._fight = { progress: 0, breath: this._late ? 1 - UNDER.late : 1, bubble: 0, x: wr.x + ox * 7.5, z: wr.z + oz * 7.5 };
    this.heading = Math.atan2(ox, oz); // facing away from her
    for (const s of ['L', 'R']) hero.setHandTarget?.(s, null, { blend: 0.2 });
    hero.play('swimHover', { fade: 0.3 });
    hero.setAct(1);
    this._face('strain', 1);
    saveCheckpoint('under', this.health.value);
    setFlag('cold8', this.cold);
    audio.setUnderwater(true);
    ui.toast(fill(HINTS8.up), { duration: 5 });
    this._refreshObjectives();
    this._view.fresh = true;
  }

  _updateFight(dt) {
    const { ui, input, audio } = this.game;
    const F = this._fight;
    const snap = readInput(input, this._snap);
    const p = input.pointer;
    // (a tap of W is one frame long: what it is worth is banked and paid out over the next frames, as GripTask does)
    // (the mouse too: a quick flick of the hand is a kick whose worth is paid out over the next frames, so a real
    // stroke made in two or three frames is not cut down to one frame's worth)
    const cap = UNDER.maxRate * Math.max(dt, 1 / 120);
    F.bank = Math.min(0.25, (F.bank || 0) + (snap.down.M ? Math.max(0, -p.dy) : 0) * UNDER.perPx + (snap.pressed.W || 0) * UNDER.perTap);
    const paid = dt > 0 ? Math.min(F.bank, cap) : 0;
    F.bank -= paid;
    const gain = paid;
    const drag = lerp(UNDER.drag, UNDER.dragEnd, F.progress) * dt;
    F.progress = clamp(F.progress + gain - drag);
    if (gain > 0) F.bubble += gain * 40;
    F.breath = Math.max(0, F.breath - dt / UNDER.breath);
    ui.setBreath(F.breath);
    if (F.breath <= 0 && dt > 0) {
      this._lost = 'drown';
      this.health.damage(UNDER.drown * dt, 'drown');
    }
    // the bubbles of the struggle come up through the boil
    F.bubble += dt * 3;
    const sea = this.set.sea;
    while (F.bubble >= 1) {
      F.bubble -= 1;
      const bx = F.x + (Math.random() - 0.5) * 0.9;
      const bz = F.z + (Math.random() - 0.5) * 0.9;
      this.set.spray.bubble(bx, sea.getHeightAt(bx, bz), bz, 0.25 + 0.3 * Math.random());
    }
    // Ward, under the boil, rising with the progress (not seen: the sea is over the figure)
    const g = this.hero.group;
    const h = sea.getHeightAt(F.x, F.z);
    g.position.set(F.x, h - 3.4 + 1.6 * F.progress, F.z);
    g.rotation.set(0, this.heading, 0);
    this.hero.setAct(clamp(1 - F.breath + 0.4));
    this._cursorState = snap.down.M ? 'grip' : 'open';
    ui.showMash({ label: 'Kick for the surface', progress: F.progress, stage: 0, stages: 1, keys: [{ key: 'Mouse', state: 'hold' }, { key: 'W', state: 'next' }], hint: HINTS8.up });
    if (F.progress >= 1 || F.won) this._surfaceStart();
    else if (gain > 0 && Math.random() < 0.05) audio.play('bubbles', { intensity: 0.4, volume: 0.5 });
  }

  _surfaceStart() {
    const { ui, audio } = this.game;
    const F = this._fight;
    this._phase('surface');
    this._hand(false);
    this._cinema(true);
    ui.hideMash();
    ui.setBreath(null);
    audio.setUnderwater(false);
    this.pos.set(F.x, 0, F.z);
    this.hero.play('surfaceGasp', { fade: 0.05 });
    this.hero.setAct(0);
    this._face('pain', 0.8);
    this._view.fresh = true;
  }

  _updateSurface(dt, prev) {
    const { audio } = this.game;
    const t = this._t;
    const g = this.hero.group;
    const sea = this.set.getHeightAt(this.pos.x, this.pos.z);
    if (t < 1.4) {
      const rise = ease(clamp(t / 0.32));
      g.position.set(this.pos.x, sea - SURFACE.y - 0.9 * (1 - rise), this.pos.z);
      if (crossed(prev, t, 0.22)) {
        this.set.splash(this.pos.x, sea, this.pos.z, 0.9);
        audio.play('splash', { intensity: 0.6 });
        audio.play('gasp', { intensity: 1 });
      }
      if (crossed(prev, t, 0.6)) audio.play('cough', { intensity: 0.8 });
    } else {
      if (crossed(prev, t, 1.4)) {
        this.hero.play('tread', { fade: 0 });
        this._face('fear', 0.6);
      }
      g.position.set(this.pos.x, sea - OFF.tread, this.pos.z);
    }
    g.rotation.set(0, this.heading, 0);
    if (t >= 2.4) this._goneStart();
  }

  // ------------------------------------------------------------------------------------------- she is gone

  _goneStart() {
    this._setBeat('gone');
    this._phase('gone');
    this._cinema(true);
    this._goneFrom = this.heading;
    this._view.fresh = true;
  }

  _updateGone(dt, prev) {
    const t = this._t;
    const hero = this.hero;
    // Ward turns in the water, looking for her, then at the dark shape
    const look = t < 4 ? this._goneFrom - 0.9 * ease(clamp(t / 4)) : lerp(this._goneFrom - 0.9, AHEAD, ease(clamp((t - 7.5) / 3)));
    this.heading = look;
    this._placeSea(dt, 'tread');
    if (crossed(prev, t, 0.8)) this._say(LINES8.gone, 2, true);
    if (crossed(prev, t, 3.2)) this._say(LINES8.land, 2.2, true, BOAT_VOICE);
    if (crossed(prev, t, 5.6)) this._say(LINES8.noLand, 3, true, BOAT_VOICE2);
    if (crossed(prev, t, 8.8)) this._say(LINES8.parrot, 1.6, true, PARROT_VOICE);
    if (crossed(prev, t, 10.6)) {
      this._say(LINES8.something, 2.8, true);
      hero.setTalking?.(true);
    }
    if (crossed(prev, t, 13)) hero.setTalking?.(false);
    if (t >= 13.6) {
      this._setBeat('open');
      this._swimStart(false);
    }
  }

  // ------------------------------------------------------------------------------------------- the swim

  _swimStart(fromCheckpoint) {
    const { ui } = this.game;
    this._phase('swim');
    this._cinema(false);
    this._hand(true);
    this.hero.play('tread', { fade: fromCheckpoint ? 0 : 0.4 });
    this._face(null);
    this.hero.setTalking?.(false);
    if (!fromCheckpoint || at(this.beat) === at('open')) {
      saveCheckpoint('swim', this.health.value);
      setFlag('cold8', this.cold);
    }
    if (!fromCheckpoint) ui.toast(fill(HINTS8.swim), { duration: 7 });
    this._refreshObjectives();
    this._view.fresh = true;
  }

  /** What is being swum for: the next piece of wreckage still ahead, else the empty boat. */
  _goal() {
    const w = this.set.wreckage[this._next];
    return w && !w.broken ? w : this.set.lifeboat;
  }

  /** One arm stroke: a push the way Ward faces. The same key twice is a weak one; a stroke drawn with the mouse is good. */
  _stroke(key) {
    const good = key === 'M' || key !== this._lastKey;
    const push = SWIM.stroke * (good ? 1 : SWIM.weak);
    this.vel.x += Math.sin(this.heading) * push;
    this.vel.z += Math.cos(this.heading) * push;
    this._lastKey = key === 'M' ? (this._lastKey === 'A' ? 'D' : 'A') : key;
    this._since = 0;
    this._strokes++;
    if (this._strokes % 2 === 0) this.game.audio.play('splash', { intensity: 0.25, volume: 0.35, pitch: 1.2 });
  }

  _updateSwim(dt) {
    const { ui, input, audio } = this.game;
    const set = this.set;
    const snap = readInput(input, this._snap);
    const p = input.pointer;
    const x = this.pos.x;
    const goal = this._goal();

    // ducking under a breaker (Shift): no strokes, and only as long as a breath lasts
    const duck = snap.down.Shift && this._duck < BREAKER.hold;
    this._duck = duck ? this._duck + dt : snap.down.Shift ? this._duck : 0;

    // strokes: the mouse drawn toward you with the button held (sideways turns), or A and D in turn
    this._since += dt;
    if (snap.down.M && !duck) {
      this._pull += Math.max(0, p.dy);
      this._turn += p.dx;
      // (only while the stroke is being drawn toward you: bringing the hand back forward turns nothing)
      if (Math.abs(p.dx) > 0.5 && p.dy > 0.5) {
        this.heading -= p.dx * SWIM.turn;
        this._steer = 0;
      }
      if (this._pull >= SWIM.strokePx && this._since >= SWIM.minInterval) {
        this._pull = 0;
        this._turn = 0;
        this._stroke('M');
      }
    } else {
      this._pull = 0;
      this._turn = 0;
    }
    if (!duck && this._since >= SWIM.minInterval) {
      if (snap.pressed.A > 0) this._stroke('A');
      else if (snap.pressed.D > 0) this._stroke('D');
    }
    // left alone, the heading drifts round to what is being swum for
    this._steer += dt;
    if (this._steer > SWIM.assistAfter) {
      const bearing = Math.atan2(goal.x - x, goal.z - this.pos.z);
      const d = angleDelta(this.heading, bearing);
      this.heading += clamp(d, -SWIM.assist * dt, SWIM.assist * dt);
    }
    this._kicking = snap.down.W && !duck;
    if (this._kicking) {
      this.vel.x += Math.sin(this.heading) * SWIM.kick * dt;
      this.vel.z += Math.cos(this.heading) * SWIM.kick * dt;
    }
    const drag = Math.exp(-SWIM.drag * (duck ? 1.7 : 1) * dt);
    this.vel.x *= drag;
    this.vel.z *= drag;
    this.pos.x += this.vel.x * dt;
    this.pos.z = clamp(this.pos.z + this.vel.z * dt, -60, 60);
    const speed = Math.hypot(this.vel.x, this.vel.z);
    set.wake(this.pos.x, this.pos.z, speed);

    const swimming = this._since < SWIM.idle || this._kicking;
    this._placeSea(dt, swimming ? 'swim' : 'tread', duck);
    this.hero.setSpeed(swimming ? clamp(0.6 + speed * 0.45, 0.6, 1.6) : 1);
    this.hero.setAct(this._kicking ? 1 : 0);
    this._face(this._kicking ? 'effort' : this.cold < 0.35 ? 'pain' : null, 0.7);
    this._cursorState = snap.down.M ? 'grip' : 'open';

    if (this._wreckage(snap, dt)) return;
    this._breakers(dt, duck);
    this._beats();
    if (this.phase !== 'swim') return;
    // the cramp, once, midway
    if (!this._crampDone && this.pos.x > CRAMP.at) {
      this._crampStart();
      return;
    }
    // the photograph: once, when the cold is winning or near the end
    if (!this._photoDone && (this.cold < PHOTO.below || this.pos.x > PHOTO.at)) {
      if (getFlag('photo')) {
        ui.showPrompt('The photograph', { key: 'F' });
        if (snap.pressed.F > 0) {
          input.consume('interact');
          ui.showPrompt(null);
          this._photoStart();
          return;
        }
      } else {
        this._photoDone = true;
        this._say(LINES8.keepGoing, 2.4);
      }
    }
    // the empty boat
    const gw = set.lifeboat.gunwale.getWorldPosition(_v);
    if (Math.hypot(gw.x - this.pos.x, gw.z - this.pos.z) < END8.reach) {
      this._endStart();
      return;
    }
    const g = this._goal();
    if (g !== set.lifeboat || !this._grabUp) this._mark(g.x, 1.0, g.z, g === set.lifeboat ? (this.pos.x > 170 ? 'The boat' : 'The dark shape') : 'Wreckage');
  }

  /** Where the story is, from how far Ward has come. */
  _beats() {
    const x = this.pos.x;
    if (at(this.beat) === at('open') && x > O.breakers.from) {
      this._setBeat('breakers');
      this.game.ui.toast(fill(HINTS8.duck), { duration: 4, tone: 'warn' });
    }
    if (this.beat === 'breakers' && x > O.breakers.to) {
      this._setBeat('last');
      if (this._once('boatSeen')) this._say(LINES8.boat, 2.2);
    }
  }

  /** The figure in the sea at pos: riding the swell, the clip's own depth, ducked or dipped lower. */
  _placeSea(dt, clip, duck = false) {
    const hero = this.hero;
    if (hero.current !== clip && (clip === 'swim' || clip === 'tread')) hero.play(clip, { fade: 0.45 });
    if (this._dip > 0) this._dip -= dt;
    const h = this.set.getHeightAt(this.pos.x, this.pos.z);
    const want = (clip === 'swim' ? OFF.swim : OFF.tread) + (duck || this._dip > 0 ? OFF.duck : 0);
    this._off = dt > 0 ? damp(this._off, want, 4, dt) : want;
    hero.group.position.set(this.pos.x, h - this._off, this.pos.z);
    hero.group.rotation.set(0, this.heading, 0);
  }

  // ------------------------------------------------------------------------------------------- wreckage

  /** The near edge of piece w (toward Ward), on its top: where the hands go. */
  _edge(w, out = new THREE.Vector3(), from = null) {
    // toward Ward (or the given local direction), out to the piece's own outline: a rectangle (hatch, door) or a disc
    const S = WRECK_SIZE[w.kind];
    const c = Math.cos(w.yaw);
    const s = Math.sin(w.yaw);
    let lx;
    let lz;
    if (from) {
      lx = from.x;
      lz = from.z;
    } else {
      const dx = this.pos.x - w.x;
      const dz = this.pos.z - w.z;
      lx = dx * c - dz * s; // along the piece's length (local X)
      lz = dx * s + dz * c; // across it (local Z)
    }
    const l = Math.hypot(lx, lz) || 1;
    lx /= l;
    lz /= l;
    const r = w.kind === 'table' ? (S.length / 2) * 0.96 : Math.min((S.length / 2) / Math.max(Math.abs(lx), 1e-3), (S.width / 2) / Math.max(Math.abs(lz), 1e-3)) * 0.96;
    const ex = lx * r;
    const ez = lz * r;
    out.set(w.x + c * ex + s * ez, w.object.position.y + w.free, w.z - s * ex + c * ez);
    out.local = { x: lx, z: lz };
    return out;
  }

  /** The next piece: within reach the hand can take it (a click on its edge, or F). True when Ward took hold. */
  _wreckage(snap, dt) {
    const { ui, input, audio } = this.game;
    const w = this.set.wreckage[this._next];
    if (!w || w.broken) return false;
    const dx = w.x - this.pos.x;
    if (dx < -WRECK.past) {
      this._next++;
      ui.hideMash();
      ui.setRing(null);
      return false;
    }
    const toEdge = this._edge(w, _a).distanceTo(_b.set(this.pos.x, _a.y, this.pos.z));
    if (toEdge > WRECK.reach) {
      if (this._grabUp) {
        this._grabUp = false;
        ui.hideMash();
        ui.setRing(null);
      }
      return false;
    }
    this._grabUp = true;
    this._edge(w, _a);
    this._project(_a.x, _a.y, _a.z, _px);
    const on = this._pointerAt(_a.x, _a.y, _a.z, WRECK.radius) <= 1;
    ui.setRing(_px, 1, { label: 'Take hold', state: on ? 'go' : '' });
    ui.showMash({ label: 'Wreckage', progress: 1, stage: 0, stages: 2, keys: [{ key: 'Mouse', state: 'next' }, { key: 'F', state: 'next' }], hint: HINTS8.grab });
    const take = snap.pressed.F > 0 || (snap.pressed.M > 0 && on);
    if (!take) return false;
    input.consume('interact');
    this._grabUp = false;
    ui.setRing(null);
    ui.setMarker(null);
    this._phase('haul');
    this._on = this._next;
    this.haulTask.reset();
    // (the hand is on it already: the click, or F, was the grab)
    this.haulTask.step(0.016, { down: { M: true }, pressed: { M: 1 }, aim: 0, pull: 0 });
    this.task = this.haulTask;
    this._keyHold = !(snap.pressed.M > 0); // taken with F: the keyboard keeps the hold (W heaves) until the mouse takes over
    this._haulFrom = { x: this.pos.x, z: this.pos.z };
    this._haulLocal = this._edge(w, new THREE.Vector3()).local; // (the spot on its edge the hands went to)
    this.vel.set(0, 0, 0);
    this.heading = Math.atan2(w.x - this.pos.x, w.z - this.pos.z);
    audio.play('woodCrack', { intensity: 0.2, volume: 0.5, pitch: 1.4 });
    this._refreshObjectives();
    return true;
  }

  _updateHaul(dt) {
    const { ui, input, audio } = this.game;
    const t = this.haulTask;
    const w = this.set.wreckage[this._on];
    const snap = readInput(input, this._snap);
    snap.aim = 0;
    snap.pull = snap.down.M ? Math.max(0, -input.pointer.dy) : 0; // away from you is up
    snap.pressed.S = snap.pressed.W; // (the keyboard's way: tap W)
    if (snap.pressed.F > 0 && t.phase === 'reach') {
      snap.pressed.M = 1;
      snap.down.M = true;
    }
    if (snap.pressed.M > 0) this._keyHold = false;
    if (t.phase === 'held' && !snap.down.M && (snap.down.F || this._keyHold)) snap.down.M = true;
    t.step(dt, snap);
    if (t.hit) {
      ui.pulseMash(1);
      audio.play('splash', { intensity: 0.3, volume: 0.45 });
    }
    // up against the edge, the hands on it, rising with the heave
    const k = t.progress;
    this._edge(w, _a, this._haulLocal);
    const dir = Math.atan2(_a.x - this.pos.x, _a.z - this.pos.z);
    const d0 = Math.hypot(_a.x - this.pos.x, _a.z - this.pos.z) - 0.42;
    if (d0 > 0.02) {
      const step = Math.min(d0, dt * 1.4);
      this.pos.x += Math.sin(dir) * step;
      this.pos.z += Math.cos(dir) * step;
    }
    this.heading = dir;
    const sea = this.set.getHeightAt(this.pos.x, this.pos.z);
    const g = this.hero.group;
    g.position.set(this.pos.x, sea - OFF.tread + 0.4 * ease(k), this.pos.z);
    g.rotation.set(0, dir, 0);
    if (this.hero.current !== 'tread') this.hero.play('tread', { fade: 0.25 });
    const lx = Math.cos(dir);
    const lz = -Math.sin(dir);
    const held = t.phase === 'held';
    const hl = (this._handL || (this._handL = new THREE.Vector3())).set(_a.x + lx * 0.26, _a.y + 0.03, _a.z + lz * 0.26);
    const hr = (this._handR || (this._handR = new THREE.Vector3())).set(_a.x - lx * 0.26, _a.y + 0.03, _a.z - lz * 0.26);
    this.hero.setHandTarget?.('L', held ? hl : null, { blend: 0.2, grip: 0.9 });
    this.hero.setHandTarget?.('R', held ? hr : null, { blend: 0.2, grip: 0.9 });
    this._face('effort', 0.5 + 0.5 * k);
    w.setLoad(0.25 * k);
    this._cursorState = snap.down.M ? 'grip' : 'open';
    if (t.slip === 'released') ui.toast(fill('Keep the button held: never let go of it.'), { duration: 2.6, tone: 'warn' });
    if (t.complete) {
      this._climbStart();
      return;
    }
    ui.showMash({ label: held ? 'Up on to it' : 'Take hold of the edge', progress: k, stage: 1, stages: 2, keys: t.keys().map((x) => (x.key === 'S' ? { key: 'W', state: x.state } : x)), hint: HINTS8.haul });
  }

  /** ACTION: over the edge and flat on it (climbOut from its press-up, then lying on it). */
  _climbStart() {
    const { ui, audio } = this.game;
    const w = this.set.wreckage[this._on];
    this.task = null;
    this._phase('climb');
    this._hand(false);
    this._cinema(true);
    ui.hideMash();
    this._climb = { heading: this.heading, from: new THREE.Vector3().copy(this.hero.group.position), cam: null, local: this._edge(w, new THREE.Vector3()).local };
    this.hero.play('climbOut', { fade: 0.25 });
    // from its press-up on locked arms (0.45 s in: the haul has already brought Ward up to the edge)
    if (this.hero._clip && this.hero._clip.name === 'climbOut') this.hero._clip.time = 0.45;
    this.hero.setSpeed(1);
    this._face('effort', 1);
    for (const s of ['L', 'R']) this.hero.setHandTarget?.(s, null, { blend: 0.25 });
    audio.play('splash', { intensity: 0.5 });
    // the camera: low on the water to the side of the piece, both Ward and the piece in it
    const lx = Math.cos(this.heading);
    const lz = -Math.sin(this.heading);
    this._climb.cam = new THREE.Vector3(w.x + lx * 3.6 - Math.sin(this.heading) * 1.4, 0, w.z + lz * 3.6 - Math.cos(this.heading) * 1.4);
    this._view.fresh = true;
    void w;
  }

  _updateClimb(dt) {
    const w = this.set.wreckage[this._on];
    const C = this._climb;
    const hero = this.hero;
    const t = this._t;
    const g = hero.group;
    const top = w.object.position.y + w.free;
    // the frame (clips.js climbOut): origin at the middle of an opening whose far edge, 0.35 m on, is the piece's edge;
    // the roof (the piece's top) at y = 0; +Z into the piece
    const edge = this._edge(w, _c, C.local);
    const h = Math.atan2(w.x - edge.x, w.z - edge.z);
    C.heading = h;
    const ex = edge.x - Math.sin(h) * 0.35;
    const ez = edge.z - Math.cos(h) * 0.35;
    const ct = 0.45 + t; // climbOut's own time: from the press-up on locked arms
    const lying = clamp((t - 0.85) / 1.0);
    // lying, along the piece (a hatch or a door is long enough for a body only that way): it crawls round to it
    let hLie = h;
    if (w.kind !== 'table') {
      const a = Math.atan2(Math.cos(w.yaw), -Math.sin(w.yaw)); // the heading along its length (local +X)
      hLie = Math.abs(angleDelta(h, a)) < Math.PI / 2 ? a : a + Math.PI;
    }
    if (ct <= 1.32) {
      climbOutOrigin(Math.min(ct, 1.32), _v);
      const lx = Math.cos(h);
      const lz = -Math.sin(h);
      const px = ex + lx * _v.x + Math.sin(h) * _v.z;
      const pz = ez + lz * _v.x + Math.cos(h) * _v.z;
      const target = _a.set(px, top + _v.y, pz);
      // ease from where the haul left the figure into the clip's path over the first 0.25 s
      const b = ease(clamp(t / 0.25));
      g.position.lerpVectors(C.from, target, b);
      C.last = (C.last || new THREE.Vector3()).copy(g.position);
    } else {
      if (hero.current !== 'cling') {
        hero.play('cling', { fade: 0.6 });
        this._face('relief', 0.8);
        C.h0 = this._hips.clone(); // (where the hips were as the climb ended)
      }
      // it crawls on from where the climb left it to lie along the middle. The two clips' origins differ (kneeling: at
      // the knees; lying: under the body), so the HIPS are carried along a smooth path and the group follows them
      const rest = _a.set(w.x, top - 0.78, w.z);
      const want = _b.copy(rest).add(this._hipOff);
      _v.copy(C.h0).lerp(want, ease(lying));
      g.position.copy(_v).sub(this._hipOff);
    }
    w.setLoad(0.25 + 0.75 * ease(clamp(t / 1.4)));
    const hNow = h + angleDelta(h, hLie) * ease(lying);
    g.rotation.set(-0.1 * ease(lying), hNow, 0, 'YXZ'); // (lying: the head up a little, the legs trailing into the water)
    this.heading = hNow;
    this.pos.set(w.x, 0, w.z);
    if (t >= 2.0) {
      this._phase('rest');
      this._restT = 0;
      this._cinema(false);
      this.game.audio.play('objective');
      setFlag('cold8', this.cold);
      saveCheckpoint(`wreck${this._on + 1}`, this.health.value);
      this._refreshObjectives();
      this._view.fresh = true;
    }
  }

  _updateRest(dt) {
    const { ui, input, audio } = this.game;
    const w = this.set.wreckage[this._on];
    this._restT += dt;
    this.pos.set(w.x, 0, w.z);
    this.vel.set(0, 0, 0);
    const top = w.object.position.y + w.free;
    const g = this.hero.group;
    g.position.set(w.x, top - 0.78, w.z);
    g.rotation.set(-0.1, this.heading, 0, 'YXZ');
    if (this.hero.current !== 'cling') this.hero.play('cling', { fade: 0.4 });
    this._face(this._restT > WRECK.warn ? 'fear' : 'relief', 0.6);
    const leave = input.wasPressed('jump');
    if (leave) input.consume('jump');
    if (this._restT > WRECK.warn && this._once(`break${this._on}`)) {
      this._say(LINES8.breaking, 1.6, true);
      audio.play('woodCrack', { intensity: 0.6 });
    }
    if (leave || this._restT >= WRECK.life) {
      // back into the sea (the piece comes apart either way: it was only ever going to carry Ward so long)
      if (!leave) {
        w.breakUp();
        audio.play('woodCrack', { intensity: 1 });
        this.set.splash(w.x, this.set.getHeightAt(w.x, w.z), w.z, 1.0);
      } else w.setLoad(0);
      this._on = -1;
      this._next++;
      this._phase('swim');
      this.pos.x += Math.sin(this.heading) * 1.3;
      this.pos.z += Math.cos(this.heading) * 1.3;
      this.vel.set(Math.sin(this.heading) * 0.4, 0, Math.cos(this.heading) * 0.4);
      this.hero.play('tread', { fade: 0.4 });
      this._hand(true);
      ui.hideMash();
      this._refreshObjectives();
      return;
    }
    ui.showMash({ label: 'On the wreckage', progress: 1 - this._restT / WRECK.life, stage: 0, stages: 1, keys: [{ key: 'Space', state: 'idle' }], hint: HINTS8.rest });
  }

  // ------------------------------------------------------------------------------------------- the breakers

  _breakers(dt, duck) {
    const { ui, audio } = this.game;
    const set = this.set;
    const x = this.pos.x;
    if (this.beat === 'breakers' && !this._calm) {
      this._breakIn -= dt;
      if (this._breakIn <= 0) {
        this._breakIn = BREAKER.every;
        set.breakers.spawn(x + BREAKER.ahead, this.pos.z, 1);
        audio.play('waterSurge', { intensity: 0.6, volume: 0.7 });
      }
    }
    let coming = false;
    for (const b of set.breakers.list) {
      if (this._waves.get(b.id)) continue;
      const ahead = b.x - x;
      if (Math.abs(b.z - this.pos.z) > BREAKER.width) continue;
      if (ahead > BREAKER.hit) {
        if (ahead < 16) coming = true;
        continue;
      }
      this._waves.set(b.id, true);
      if (duck) {
        audio.play('bubbles', { intensity: 0.5 });
        continue;
      }
      this._slips++;
      this._lost = 'hurt';
      this._hurt(BREAKER.hurt, 'breaker');
      this.cold = Math.max(0, this.cold - BREAKER.cold);
      this.vel.x -= BREAKER.back * SWIM.drag;
      this._dip = 0.9;
      audio.play('waterSurge', { intensity: 1 });
      set.splash(x, set.getHeightAt(x, this.pos.z), this.pos.z, 1.6);
      ui.toast(fill('Rolled back! Hold SHIFT to duck under a breaker.'), { duration: 3.2, tone: 'warn' });
    }
    if (this._waves.size > 12) this._waves.clear();
    if (coming && !this._grabUp) {
      this._waveUp = true;
      ui.showMash({ label: 'A breaker!', progress: 1, stage: 0, stages: 1, keys: [{ key: 'Shift', state: 'hold' }], hint: HINTS8.duck });
    } else if (this._waveUp) {
      this._waveUp = false;
      if (!this._grabUp) ui.hideMash();
    }
  }

  // ------------------------------------------------------------------------------------------- the cramp

  _crampStart() {
    const { ui, audio } = this.game;
    this._crampDone = true;
    this._phase('cramp');
    this.stretchTask.reset();
    this.task = this.stretchTask;
    this._cramp = { sink: CRAMP.sink };
    this.vel.multiplyScalar(0.3);
    this._say(LINES8.cramp, 1.8, true);
    ui.toast(fill(HINTS8.cramp), { duration: 4.5, tone: 'warn' });
    audio.play('gasp', { pitch: 0.9 });
    this.hero.play('tread', { fade: 0.25 });
  }

  _updateCramp(dt) {
    const { ui, input, audio } = this.game;
    const t = this.stretchTask;
    const snap = readInput(input, this._snap);
    snap.aim = 0;
    snap.pull = snap.down.M ? Math.max(0, -input.pointer.dy) : 0;
    snap.pressed.S = snap.pressed.W;
    t.step(dt, snap);
    if (t.hit) ui.pulseMash(1);
    this.vel.multiplyScalar(Math.exp(-2 * dt));
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    const C = this._cramp;
    C.sink -= dt;
    if (C.sink <= 0) {
      // no legs: the head goes under, and comes up choking
      C.sink = CRAMP.sink;
      this._dip = 0.8;
      this._lost = 'hurt';
      this._hurt(CRAMP.hurt, 'cramp');
      audio.play('bubbles', { intensity: 0.7 });
      audio.play('cough', { intensity: 0.7 });
    }
    this._placeSea(dt, 'tread');
    // doubled up: the right knee drawn up, the right hand on the foot; stretching it out as the task goes
    const hero = this.hero;
    const k = ease(t.progress);
    const h = this.heading;
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    const rx = -Math.cos(h); // the figure's right
    const rz = Math.sin(h);
    hero.getBonePosition('hips', _a);
    // (the knee drawn right up, so the foot is within the arm's reach; stretching it, the hand slides up to the shin)
    const foot = (this._footR || (this._footR = new THREE.Vector3())).set(_a.x + rx * 0.12 + fx * (0.3 + 0.42 * k), _a.y - 0.12 - 0.42 * k, _a.z + rz * 0.12 + fz * (0.3 + 0.42 * k));
    hero.setFootTarget?.('R', foot, { blend: 0.3 });
    const s = 0.55 * k;
    const hand = (this._handR || (this._handR = new THREE.Vector3())).set(lerp(foot.x + fx * 0.05, _a.x + rx * 0.12 + fx * 0.32, s), lerp(foot.y + 0.07, _a.y - 0.02, s), lerp(foot.z + fz * 0.05, _a.z + rz * 0.12 + fz * 0.32, s));
    hero.setHandTarget?.('R', hand, { blend: 0.3, grip: 0.85 });
    this._face('pain', 1 - 0.4 * k);
    this._cursorState = snap.down.M ? 'grip' : 'open';
    if (t.complete) {
      this.task = null;
      hero.setFootTarget?.('R', null, { blend: 0.4 });
      hero.setHandTarget?.('R', null, { blend: 0.4 });
      this._say(LINES8.better, 1.4, true);
      ui.hideMash();
      this._phase('swim');
      return;
    }
    ui.showMash({ label: 'Cramp! Stretch it out', progress: t.progress, stage: 0, stages: 1, keys: t.keys().map((x) => (x.key === 'S' ? { key: 'W', state: x.state } : x)), hint: HINTS8.cramp });
  }

  // ------------------------------------------------------------------------------------------- the photograph

  _photoStart() {
    this._photoDone = true;
    this._phase('photo');
    this._hand(false);
    this._cinema(true);
    this.game.ui.hideMash();
    this._photo = { given: false };
    this.vel.multiplyScalar(0.2);
    this._view.fresh = true;
  }

  _updatePhoto(dt, prev) {
    const t = this._t;
    const hero = this.hero;
    this._placeSea(dt, 'tread');
    hero.getBonePosition('head', _a);
    hero.getBonePosition('chest', _b);
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    // out of the shirt pocket (0 - 0.8), up before the eyes (0.8 - 1.6), held there, then back (3.3 - 4.0)
    const up = t < 0.8 ? 0 : t < 1.6 ? ease((t - 0.8) / 0.8) : t < 3.3 ? 1 : 1 - ease(clamp((t - 3.3) / 0.7));
    const hand = (this._handR || (this._handR = new THREE.Vector3()));
    const pocket = _c.set(_b.x + fx * 0.16 + Math.cos(this.heading) * 0.08, _b.y + 0.05, _b.z + fz * 0.16 - Math.sin(this.heading) * 0.08);
    const face = _v.set(_a.x + fx * 0.36, _a.y - 0.06, _a.z + fz * 0.36);
    hand.lerpVectors(pocket, face, up);
    const palm = (this._palm || (this._palm = new THREE.Vector3())).set(-fx, 0.15, -fz).normalize();
    hero.setHandTarget?.('R', hand, { blend: 0.3, grip: 0.55, palm });
    this.photo.visible = t > 0.45 && t < 3.9;
    if (crossed(prev, t, 1.9)) {
      this._say(LINES8.photo, 2, true);
      hero.setTalking?.(true);
    }
    if (crossed(prev, t, 2.6)) {
      hero.setTalking?.(false);
      this._face('relief', 1);
      if (!this._photo.given) {
        this._photo.given = true;
        this.cold = Math.min(1, this.cold + COLD.photo);
        setFlag('photo8', true); // (Ward looked at it in the sea: Part 9 may use it)
        this.game.audio.play('objective');
      }
    }
    if (t >= PHOTO.seconds) {
      hero.setHandTarget?.('R', null, { blend: 0.4 });
      this.photo.visible = false;
      this._phase('swim');
      this._cinema(false);
      this._hand(true);
      this._view.fresh = true;
    }
  }

  // ------------------------------------------------------------------------------------------- the end

  _endStart() {
    const { ui, audio } = this.game;
    this._setBeat('ice');
    this._phase('end');
    this._hand(false);
    this._cinema(true);
    ui.hideMash();
    ui.showPrompt(null);
    ui.setMarker(null);
    ui.setRing(null);
    ui.setCold(null);
    audio.play('objective');
    this.vel.set(0, 0, 0);
    const gw = this.set.lifeboat.gunwale.getWorldPosition(new THREE.Vector3());
    const dx = this.pos.x - gw.x;
    const dz = this.pos.z - gw.z;
    const d = Math.hypot(dx, dz) || 1;
    this._end = { gw, out: new THREE.Vector3(dx / d, 0, dz / d), from: new THREE.Vector3(this.pos.x, 0, this.pos.z) };
    setFlag('cold', this.cold); // carried into the last chapter
    this._refreshObjectives();
    this._view.fresh = true;
  }

  _updateEnd(dt, prev) {
    const t = this._t;
    const E = this._end;
    const hero = this.hero;
    const lb = this.set.lifeboat;
    lb.gunwale.getWorldPosition(E.gw);
    // up to the boat's side, a hand on the gunwale, then the other
    const stand = _a.copy(E.gw).addScaledVector(E.out, 0.38);
    const b = ease(clamp(t / 1.2));
    this.pos.set(lerp(E.from.x, stand.x, b), 0, lerp(E.from.z, stand.z, b));
    this.heading = Math.atan2(-E.out.x, -E.out.z);
    this._placeSea(dt, 'tread');
    // both hands on it, Ward hauls up against her side, the chest to the gunwale
    this.hero.group.position.y += 0.5 * ease(clamp((t - 0.9) / 1.3));
    const lx = Math.cos(this.heading);
    const lz = -Math.sin(this.heading);
    const hr = (this._handR || (this._handR = new THREE.Vector3())).set(E.gw.x - lx * 0.24, E.gw.y + 0.03, E.gw.z - lz * 0.24);
    const hl = (this._handL || (this._handL = new THREE.Vector3())).set(E.gw.x + lx * 0.26, E.gw.y + 0.03, E.gw.z + lz * 0.26);
    if (t > 0.7) hero.setHandTarget?.('R', hr, { blend: 0.35, grip: 0.95 });
    if (t > 1.4) hero.setHandTarget?.('L', hl, { blend: 0.35, grip: 0.95 });
    this._face(t < 3.5 ? 'effort' : 'fear', 0.7);
    // the first grey light, and the dark shape over the boat is ice
    const r = smoothstep(2.2, 6, t);
    this.set.berg.setReveal(Math.max(0.55, r));
    this.set.setDawn(lerp(0.8, 0.95, r));
    if (crossed(prev, t, 1.2)) this.game.audio.play('woodCrack', { intensity: 0.3, pitch: 1.3, volume: 0.5 });
    if (crossed(prev, t, 4.6)) this._say(LINES8.ice, 1.8, true);
    if (crossed(prev, t, 3.2)) this.game.audio.play('iceCrack', { intensity: 0.5 });
    if (t >= END8.seconds && !this._ending) {
      this._ending = true;
      this._complete();
    }
  }

  async _complete() {
    const { ui, audio } = this.game;
    audio.stopMusic({ fade: 2 });
    await ui.fade(1, 1.8);
    if (this._disposed) return;
    this.phase = 'complete';
    ui.showHUD(false);
    ui.setLetterbox(false, 0);
    ui.clearSubtitle();
    audio.play('levelComplete');
    // the end of chapter 4: the figures are those of both its parts, the boat deck and the sea
    const total = recordPart(4, 8, { time: this.time, damage: this.health.taken, cleanTasks: Math.max(0, 3 - Math.min(3, this._slips)), tasks: 3 });
    const secs = Math.round(total.time);
    ui.showLevelComplete({
      chapter: CH.kicker,
      title: CH.title,
      hero: fill('{full}'),
      stats: [
        { label: 'Time', value: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` },
        { label: 'Damage taken', value: String(Math.round(total.damage)) },
        { label: 'Warmth left', value: `${Math.round(this.cold * 100)}%` },
      ],
      nextTitle: CHAPTERS[4] ? CHAPTERS[4].title : null,
      onContinue: this.onContinue ? () => this.onContinue() : undefined,
      onReplay: () => (this.onReplayChapter || this.onRestart)?.(null),
      onMenu: () => this.onQuit?.(),
    });
  }

  // ------------------------------------------------------------------------------------------- the figure, the air

  /** A breath that shows in the cold air, now and then, while the head is up. */
  _breathe(dt) {
    if (!(dt > 0)) return;
    const p = this.phase;
    const up = (p === 'intro' || p === 'hang' || p === 'gone' || p === 'swim' || p === 'rest' || p === 'cramp' || p === 'photo' || p === 'end' || (p === 'surface' && this._t > 0.5)) && this._dip <= 0 && this._duck <= 0;
    this._breath -= dt;
    if (!up || this._breath > 0) return;
    this._breath = (this.phase === 'swim' && this._since < 1.2) || p === 'hang' ? 1.4 : 2.4;
    const hero = this.hero;
    hero.getBonePosition('head', _a);
    const h = hero.group.rotation.y;
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    for (let i = 0; i < 3; i++) {
      this.set.spray.mist(_a.x + fx * 0.14, _a.y - 0.07, _a.z + fz * 0.14, 0.14 + 0.05 * i, 0.09, 1.3 + 0.3 * i, [fx * 0.35, 0.18, fz * 0.35]);
    }
  }

  _updateCursor() {
    const { input, ui } = this.game;
    if (!this._handOn) return;
    const p = input.pointer;
    if (!p.inside) {
      ui.setCursor(null);
      return;
    }
    ui.setCursor(p, { state: this._cursorState || 'open' });
  }

  // ------------------------------------------------------------------------------------------- the camera

  /** Every camera of the part. Placed once per phase where it is a film shot; always above the water; never shaken. */
  _placeCamera(dt) {
    const V = this._view;
    const cam = this.camera;
    const want = this._shot(_b, _c);
    if (!want) return;
    if (V.fresh || !(dt > 0)) {
      V.pos.copy(_b);
      V.look.copy(_c);
      V.fresh = false;
    } else {
      const k = 1 - Math.exp(-V.lambda * dt);
      V.pos.lerp(_b, k);
      V.look.lerp(_c, k);
    }
    // never under the water
    const floor = this.set.getHeightAt(V.pos.x, V.pos.z) + 0.3;
    if (V.pos.y < floor) V.pos.y = floor;
    cam.position.copy(V.pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(V.look);
    if (Math.abs(cam.fov - V.fov) > 0.01) {
      cam.fov = dt > 0 ? damp(cam.fov, V.fov, 4, dt) : V.fov;
      cam.updateProjectionMatrix();
    }
  }

  /** The wanted camera now: pos and look (world). False: leave it where it is. */
  _shot(pos, look) {
    const V = this._view;
    const p = this.phase;
    const hero = this.hero;
    hero.getBonePosition('head', _a);
    V.lambda = 3.5;
    V.fov = 55;
    if (p === 'intro' || p === 'hang') {
      const rf = this._railFrame();
      const t = this._t;
      if (p === 'intro' && t < 3.8) {
        // the wide: the ship standing on end against the stars, a figure hanging from the top of her, slowly closer
        const u = t / 3.8;
        pos.copy(rf.S).addScaledVector(rf.Nh, 36 - 8 * u).addScaledVector(rf.side, -12);
        pos.y = 4 + 2 * u;
        look.copy(rf.S).addScaledVector(UP, -7 + 3 * u);
        V.fresh = true;
        return true;
      }
      if (p === 'intro') {
        // close on Ward, from the side: the hands on the rail, the face, the planking, the drop below
        const u = (t - 3.8) / (HANG.intro - 3.8);
        // (low, under the rail's stanchions, a little in toward the planking: the face looking up at the hands)
        pos.copy(rf.palms).addScaledVector(rf.side, 2.0 - 0.25 * u).addScaledVector(rf.Nh, -0.45).addScaledVector(UP, -1.7);
        look.copy(rf.palms).addScaledVector(UP, -0.45).addScaledVector(rf.Nh, 0.05);
        V.lambda = 6;
        return true;
      }
      // the hold: out over the sea to the side and a little above, Ward at the top of the picture and as much of the
      // drop under Ward as fits (all of it, with the swells running up the planking, once the sea is near)
      // A FILM SHOT (second pass): out from the planking and a little above the hands, off to the side, looking down
      // past Ward at 46 degrees with a wide lens: Ward large at the top of the frame, the hands on the cap rail, the
      // deck falling away beneath as a wall, the sea a long way down coming up into the bottom of the picture.
      // (on the side away from the ensign staff: the flag would hang across the picture)
      _v.copy(rf.side).multiplyScalar(-0.42).addScaledVector(rf.Nh, 0.91).normalize();
      pos.copy(rf.palms).addScaledVector(_v, 3.1).addScaledVector(UP, 0.6);
      const hx = rf.palms.x - pos.x;
      const hz = rf.palms.z - pos.z;
      const hl = Math.hypot(hx, hz) || 1;
      look.set(pos.x + hx / hl, pos.y - Math.tan((40 * Math.PI) / 180), pos.z + hz / hl);
      V.fov = 70;
      V.lambda = 5;
      return true;
    }
    if (p === 'leap') {
      const L = this._leap;
      pos.copy(L.cam.pos);
      look.lerpVectors(L.cam.from, L.cam.to, ease(clamp(L.t / 1.3)));
      look.lerp(this._hips, 0.5);
      V.lambda = 8;
      return true;
    }
    if (p === 'pulled') {
      // on the water close to Ward, the last of her going down behind; then up and back as the sea closes over
      const P = this._pulled;
      const s = ease(clamp((this._t - 2.4) / 2.5));
      pos.set(P.w.x + (P.cam.x - P.w.x) * (0.62 + 0.9 * s), 0, P.w.z + (P.cam.z - P.w.z) * (0.62 + 0.9 * s));
      pos.y = this.set.getHeightAt(pos.x, pos.z) + 1.0 + 2.0 * s;
      look.set(P.w.x, lerp(Math.max(_a.y, this.set.getHeightAt(P.w.x, P.w.z) + 0.3) + 0.7, this.set.getHeightAt(P.w.x, P.w.z), s), P.w.z);
      V.lambda = 4;
      return true;
    }
    if (p === 'fight') {
      // outside the boil, looking down into it: the bubbles of the struggle coming up through it
      const F = this._fight;
      const side = _v.set(Math.sin(this.heading + 2.2), 0, Math.cos(this.heading + 2.2));
      pos.set(F.x + side.x * 9.5, this.set.getHeightAt(F.x, F.z) + 3.4, F.z + side.z * 9.5);
      look.set(F.x, this.set.getHeightAt(F.x, F.z) - 0.4, F.z);
      V.lambda = 2.5;
      return true;
    }
    if (p === 'surface') {
      // close on the face as it comes up, from low on the water
      const h = this.heading;
      pos.set(this.pos.x + Math.sin(h) * 2.4 + Math.cos(h) * 0.9, 0, this.pos.z + Math.cos(h) * 2.4 - Math.sin(h) * 0.9);
      // (not lower: from right at the water the sea is all grazing reflection of the grey horizon, a pale sheet)
      pos.y = this.set.getHeightAt(pos.x, pos.z) + 0.95;
      look.set(this.pos.x, Math.max(_a.y, this.set.getHeightAt(this.pos.x, this.pos.z)) + 0.05, this.pos.z);
      V.lambda = 5;
      return true;
    }
    if (p === 'climb') {
      const w = this.set.wreckage[this._on];
      pos.copy(this._climb.cam);
      pos.y = this.set.getHeightAt(pos.x, pos.z) + 1.0;
      look.set((w.x + this.hero.group.position.x) * 0.5, w.object.position.y + 0.35, (w.z + this.hero.group.position.z) * 0.5);
      V.lambda = 4;
      return true;
    }
    if (p === 'photo') {
      const h = this.heading;
      const t = this._t;
      if (t > 1.75 && t < 3.0) {
        // over the shoulder: the photograph in the wet hand, the sea beyond it
        this.photo.getWorldPosition(_v);
        pos.set(_a.x - Math.sin(h) * 0.42 + Math.cos(h) * 0.22, _a.y + 0.16, _a.z - Math.cos(h) * 0.42 - Math.sin(h) * 0.22);
        look.copy(_v);
        if (!V.cut2) V.fresh = V.cut2 = true;
        V.lambda = 8;
        return true;
      }
      if (t >= 3.0 && V.cut2) V.fresh = !(V.cut2 = false);
      // his face, from in front and a little to the side, above the water
      pos.set(_a.x + Math.sin(h) * 1.25 - Math.cos(h) * 0.6, _a.y + 0.22, _a.z + Math.cos(h) * 1.25 + Math.sin(h) * 0.6);
      look.set(_a.x + Math.sin(h) * 0.22, _a.y - 0.08, _a.z + Math.cos(h) * 0.22);
      V.lambda = 4;
      return true;
    }
    if (p === 'cramp') {
      // close on the face: the pain of it
      const h = this.heading;
      pos.set(_a.x + Math.sin(h) * 1.7 + Math.cos(h) * 0.8, _a.y + 0.35, _a.z + Math.cos(h) * 1.7 - Math.sin(h) * 0.8);
      look.set(_a.x, _a.y - 0.35, _a.z);
      V.lambda = 3;
      return true;
    }
    if (p === 'end') {
      const E = this._end;
      const t = this._t;
      // close on the hand at the gunwale, then up and back: the boat, Ward, and the ice over them
      const u = ease(clamp((t - 2.4) / 4.2));
      const side = _v.set(E.out.z, 0, -E.out.x);
      // (at the end: Ward and the boat small at the foot of the picture, the ice towering over them)
      pos.copy(E.gw).addScaledVector(E.out, 2.2 + 11 * u).addScaledVector(side, 1.4 + 4 * u);
      pos.y = E.gw.y + 0.35 + 1.2 * u;
      look.copy(E.gw).addScaledVector(UP, 0.1 + 3.6 * u).addScaledVector(E.out, -4 * u);
      V.lambda = 3;
      return true;
    }
    if (p === 'gone') {
      // behind Ward on the water, turning with Ward's look
      const h = this.heading;
      pos.set(this.pos.x - Math.sin(h) * 4.4 + Math.cos(h) * 0.9, 0, this.pos.z - Math.cos(h) * 4.4 - Math.sin(h) * 0.9);
      pos.y = this.set.getHeightAt(pos.x, pos.z) + 1.9;
      look.set(this.pos.x + Math.sin(h) * 20, 0.6, this.pos.z + Math.cos(h) * 20);
      V.lambda = 2.2;
      return true;
    }
    // the swim, the haul, the rest, the cramp: low behind Ward, above the water, riding the swell with Ward
    const h = this.heading;
    const near = p === 'rest' || p === 'haul' || p === 'cramp';
    const dist = near ? 3.1 : 3.7;
    pos.set(this.pos.x - Math.sin(h) * dist + Math.cos(h) * 0.5, 0, this.pos.z - Math.cos(h) * dist - Math.sin(h) * 0.5);
    const sea = this.set.getHeightAt(this.pos.x, this.pos.z);
    pos.y = Math.max(sea, this.set.getHeightAt(pos.x, pos.z)) + (near ? 1.5 : 1.25);
    look.set(this.pos.x + Math.sin(h) * 6, sea + 0.5, this.pos.z + Math.cos(h) * 6);
    V.lambda = 3;
    return true;
  }

  /** A point of the picture on the screen (tests, autopilots): 'edge' (the next piece's edge), 'hero', 'boat'. */
  _screen(what) {
    if (what === 'edge') {
      const w = this.set.wreckage[this._on >= 0 ? this._on : this._next];
      if (!w) return { x: NaN, y: NaN, onScreen: false };
      this._edge(w, _v);
      return { ...this._project(_v.x, _v.y, _v.z, { x: 0, y: 0, onScreen: false }) };
    }
    if (what === 'boat') {
      this.set.lifeboat.gunwale.getWorldPosition(_v);
      return { ...this._project(_v.x, _v.y, _v.z, { x: 0, y: 0, onScreen: false }) };
    }
    this.hero.getBonePosition('head', _v);
    return { ...this._project(_v.x, _v.y, _v.z, { x: 0, y: 0, onScreen: false }) };
  }

  // ------------------------------------------------------------------------------------------- debug

  _info() {
    const win = this.phase === 'hang' || this.phase === 'intro' ? this._window() : null;
    return {
      phase: this.phase,
      beat: this.beat,
      t: this._t,
      time: this.time,
      k: this.k,
      x: this.pos.x,
      z: this.pos.z,
      speed: Math.hypot(this.vel.x, this.vel.z),
      heading: this.heading,
      health: this.health.value,
      cold: this.cold,
      task: this.task ? this.task.progress : this._fight ? this._fight.progress : 0,
      breath: this._fight ? this._fight.breath : null,
      next: this._next,
      on: this._on,
      rest: this._restT,
      ducked: this._duck > 0,
      breakers: this.set.breakers.list.length,
      strokes: this._strokes,
      clip: this.hero.current,
      lurch: this._hang ? this._hang.lurch : -1,
      slide: !!(this._hang && this._hang.slide),
      oneHand: !!(this._hang && this._hang.oneHand > 0),
      feet: win ? win.feet : null,
      clean: win ? win.clean : null,
      quality: this._leap ? this._leap.quality : this._late ? 'late' : null,
      late: this._late,
      cramp: this.phase === 'cramp',
      photo: this._photoDone,
      hips: this._hips.toArray(),
      group: this.hero.group.position.toArray(),
    };
  }

  /** debug.skipTo: put the world at the start of a beat (tests must not depend on fast fingers). */
  _skipTo(beat) {
    if (!BEATS8.includes(beat) || this.phase === 'complete' || this.phase === 'dead') return false;
    this._world(beat === 'gone' ? 'open' : beat);
    if (beat !== 'rail' && beat !== 'under') {
      this._setBeat(beat === 'gone' ? 'open' : beat);
      if (beat === 'ice') {
        this.beat = 'last';
        this._endStart();
      }
    }
    this._refreshObjectives();
    return true;
  }

  dispose() {
    if (this._disposed) return;
    super.dispose();
    const { ui } = this.game;
    ui.setCold(null);
    ui.setRing(null);
    this._offBlur?.();
    this.photo.removeFromParent();
    this.photo.geometry.dispose();
    this.photo.material.map?.dispose();
    this.photo.material.dispose();
    this.hero.group.removeFromParent();
    this.hero.dispose();
    this.set.dispose();
  }
}

/** The photograph: a small print with a white border, a woman's (or a man's) face in sepia. Its own canvas. */
function makePhotograph() {
  let map = null;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#e8e0cc';
    g.fillRect(0, 0, 96, 128);
    const gr = g.createLinearGradient(0, 8, 0, 112);
    gr.addColorStop(0, '#6d5a43');
    gr.addColorStop(1, '#3b2f22');
    g.fillStyle = gr;
    g.fillRect(8, 8, 80, 104);
    // a head and shoulders, softly
    g.fillStyle = '#b39a78';
    g.beginPath();
    g.ellipse(48, 50, 15, 19, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#2d241b';
    g.beginPath();
    g.ellipse(48, 40, 19, 15, 0, Math.PI, Math.PI * 2);
    g.fill();
    g.fillRect(29, 40, 8, 26);
    g.fillRect(59, 40, 8, 26);
    g.fillStyle = '#54452f';
    g.beginPath();
    g.ellipse(48, 104, 34, 28, 0, Math.PI, Math.PI * 2);
    g.fill();
    // wet and creased
    g.strokeStyle = 'rgba(255,255,255,0.25)';
    g.beginPath();
    g.moveTo(10, 70);
    g.lineTo(86, 62);
    g.stroke();
    map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.1), new THREE.MeshStandardMaterial({ color: map ? 0xffffff : 0xd8cfb8, map, roughness: 0.55, side: THREE.DoubleSide }));
  m.name = 'part8:photograph';
  // held between the fingers and the thumb, the picture facing out of the palm
  m.position.set(0, 0.03, 0.03);
  return m;
}
