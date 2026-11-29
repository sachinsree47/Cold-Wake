// =====================================================================================================
// Level9Flare - Part 9, "The Flare" (chapter 5, the last): first light in the last lifeboat against a shelf of the
// iceberg that sank the ship, Ward and Tom (and the parrot); the flare pistol from the boat's locker; the first flare
// and nothing; the engines beyond the berg's shoulder; the climb up the ice; the second flare; the helicopter; Tom up
// the wire first, hand to hand; the ladder; the hand; the cabin; the last card, the title, the credits and the totals
// for the whole game. The story and every number: script9.js.
//
// CONTRACT (used by states/Level9State.js and the tests):
//   new Level9Flare(game)   async build()   start({ checkpoint, carry })   update(dt)   dispose()
//   scene, camera, phase (PHASES9), beat (BEATS9), time, health, task (null: the hand's work is the level's own)
//   onRestart(checkpoint | null), onQuit                                      set by the state
//   set (IceShelf), hero, tom, crew (Humanoid), cold (1..0), pos (Vector3: the hero's feet), heading
//   debug: { info(), skipTo(beat), win(), setCold(k|null), timeScale(k), freezeAt(t), step(s), screen(what),
//            heliBearing() }
//
// HOW IT RUNS. The set's world frame (sea level y = 0). No PlayerController: the level places every figure itself
// (in the boat they ride her frame, which moves on the swell) and drives every camera itself (no shake). Each action
// that completes plays as a short film beat with the bars in and the HUD out; then control comes back.
//   intro    FILM: the boat against the ice at first light; Ward and Tom huddled; the paint; "It's the ice."
//   locker   the mouse lifts the lid         take   FILM: the pistol, the cartridges
//   load     break (pull down), seat (drag the cartridge), snap (flick up); drop: the cartridge in the bilge
//   aim      the mouse moves the arm, Shift steadies, a click fires          flare  FILM: the red sky; nothing
//   thud     the engines beyond the ice; "Stay in the boat, Tom."            (checkpoint 'climb')
//   step     ACTION: up on to the gunwale, hands on the ice
//   climb    pulls of the mouse: a hand, then a foot, each in turn            over   ACTION: over the lip
//   load/track  on the top (checkpoint 'shelf'): the second cartridge; the helicopter found by its sound
//   missed   it flies on (lost)        seen   FILM: the searchlight swings round, it comes in over the boat
//   tom      FILM: the crewman down the wire; hand to hand with Tom; up together
//   move     FILM: the machine slides over Ward; the ladder down
//   catch    the hand held where the rung swings past                    caught  ACTION: the hand closes, lifted
//   ladder   pulls up the rungs; Shift through the lurches               reach   the timed lunge for the hand
//   clasp    FILM: hand to hand, over the sill        lifted  FILM: the berg below; the message; "Can we keep the boat?"
//   credits  black; the last card; the title; the credits; the totals for the whole game
// =====================================================================================================

import * as THREE from 'three';
import { CHAPTERS, GAME, ICESHELF, PARTS } from '../config.js';
import { clamp, damp, lerp, smoothstep } from '../core/mathx.js';
import { fill, getProfile } from '../core/profile.js';
import { getFlag, getTotals, recordPart, retryHealth, saveCheckpoint, setFlag } from '../core/progress.js';
import { IceShelf } from '../world/iceshelf/IceShelf.js';
import { RUNG } from '../world/iceshelf/Helicopter.js';
import { Humanoid } from '../characters/Humanoid.js';
import { LIFT, climbOutOrigin } from '../characters/clips.js';
import { PartBase } from './PartBase.js';
import {
  AIM9,
  BEATS9,
  CLIMB9,
  COLD9,
  CREDITS9,
  CREW9,
  GAME_OVER9,
  HAND9,
  HINTS9,
  LADDER9,
  LINES9,
  LOAD9,
  LOCKER9,
  OBJECTIVES9,
  SEARCH9,
  TOM9,
  TOM_VOICE,
} from './script9.js';

const CH = CHAPTERS[4];
const PART = PARTS[8];
const S = ICESHELF;
const PLAYING = new Set(['locker', 'load', 'drop', 'aim', 'thud', 'climb', 'track', 'catch', 'ladder', 'reach']);
const PAUSABLE = new Set(['intro', 'rise', 'locker', 'take', 'load', 'drop', 'aim', 'flare', 'thud', 'step', 'climb', 'over', 'track', 'seen', 'tom', 'move', 'catch', 'caught', 'ladder', 'reach', 'clasp', 'lifted']);
const MUSIC = { dawn: 0.35, locker: 0.4, load1: 0.55, fire1: 0.8, thud: 0.6, climb: 0.75, load2: 0.6, fire2: 0.9, seen: 1, tom: 0.9, ladder: 0.95, hand: 1, lifted: 0.5 };
const at = (b) => BEATS9.indexOf(b);
const UP = new THREE.Vector3(0, 1, 0);
const D2R = Math.PI / 180;
const ease = (t) => t * t * (3 - 2 * t);
const crossed = (a, b, m) => a < m && b >= m;
/** The ladder: the catch rung (counted from the top), the feet five rungs under the hands, two rungs a pull. */
const CATCH_RUNG = 20;
const PER_PULL = 2;
const TOP_RUNG = 2;
const OPENING = 3.0;
/** The survivors (her frame: x toward the bow; yaw 0 = facing the bow, PI = aft). Between her thwarts, never in one. */
const CROWD = [
  { seed: 3, x: 0.55, z: 0.22, yaw: Math.PI, clip: 'duckBoat', act: 0.35, voice: { speaker: 'A man', role: 'man' } },
  { seed: 8, x: 0.55, z: -0.24, yaw: Math.PI, clip: 'duckBoat', act: 0.55, voice: { speaker: 'A woman', role: 'woman' } },
  { seed: 13, x: 1.58, z: 0.2, yaw: Math.PI, clip: 'duckBoat', act: 0.2, voice: { speaker: 'An old man', role: 'man' } },
  { seed: 21, x: 1.58, z: -0.22, yaw: Math.PI + 0.4, clip: 'duckBoat', act: 0.7, voice: { speaker: 'A woman', role: 'woman' } },
  { seed: 30, x: 2.62, z: 0.0, yaw: Math.PI, clip: 'idle', act: 0, voice: { speaker: 'A seaman', role: 'man' } },
]; // seconds of the opening cards before the dawn film runs
const LIFT_MOUNT = LIFT.mountAt; // from here in mountShoulders the boy sits on the adult's mount('shoulders')
/** In the boat (her frame, x toward the bow, z to starboard): where they are. */
// (her thwarts are at x -2.1, -1.05, 0, 1.05, 2.1, 0.24 wide: everyone keeps between them, nobody walks through one)
const TOM_SEAT = new THREE.Vector3(-0.58, 0, 0.0); // between the thwarts at 0 and -1.05, facing aft, to Ward
const TOM_REACH = new THREE.Vector3(-0.78, 0, 0.0); // standing up there for the crewman, facing forward
const CREW_AT = new THREE.Vector3(-0.33, 0, 0.0); // where the crewman lands, facing aft, 0.45 from Tom (clips.js LIFT)
const WARD_SIT = new THREE.Vector3(-1.62, 0, -0.04); // between the thwarts at -1.05 and -2.1, facing forward, to Tom
const CLIMB_AT = new THREE.Vector3(-1.5, 0, 0.5); // standing by the starboard side under the climb

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _cp = new THREE.Vector3(); // the wanted camera (its own: _shot uses _a.._d as scratch)
const _cl = new THREE.Vector3();

/** A smooth wander for the waver of a cold arm (-1..1-ish). */
const wander = (t, s) => 0.55 * Math.sin(t * 1.7 + s) + 0.3 * Math.sin(t * 3.3 + 2 * s) + 0.15 * Math.sin(t * 7.9 + 3 * s);

export class Level9Flare extends PartBase {
  constructor(game) {
    super(game);
    this.PLAYING = PLAYING;
    this.PAUSABLE = PAUSABLE;
    this.part = 'level9';
    this.beat = 'dawn';
    this.phase = 'intro';
    this.cold = COLD9.start;
    this.pos = new THREE.Vector3();
    this.heading = 0;
    this._t = 0;
    this._timeK = 1;
    this._freezeAt = null;
    this._heldCold = null;
    this._lost = 'cold';
    this._view = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fresh: true, lambda: 4, fov: 55 };
    this._drag = 0;
    this._push = 0;
    this._shiver = 0;
    this._flares = 0;
    this._slipsN = 0;
    this._boat = null; // { at: Vector3 (her frame), yaw } while Ward is in the boat
    this._tomIn = 'boat';
    this._hips = new THREE.Vector3();
    this.debug = {
      info: () => this._info(),
      skipTo: (b) => this._skipTo(b),
      win: () => this._win(),
      setCold: (k) => {
        this._heldCold = k === null || k === undefined ? null : Number(k);
        if (this._heldCold !== null) this.cold = this._heldCold;
      },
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
      screen: (what) => this._screen(what),
      heliBearing: () => (this._search ? this._search.bearing : null),
    };
  }

  get setGroup() {
    return this.room;
  }

  get gameOver() {
    return { title: GAME_OVER9.title, reason: GAME_OVER9[this._lost] || GAME_OVER9.cold };
  }

  async build() {
    const game = this.game;
    this.room = new THREE.Group();
    this.room.name = 'RoomRoot';
    this.scene.add(this.room);
    this.set = new IceShelf(game);
    this.set.attach(this.scene);
    const shadows = (h) => h.group.traverse((o) => o.isMesh && (o.castShadow = true));
    this.hero = new Humanoid({ preset: 'hero', female: getProfile().gender === 'f' });
    this.hero.setLifebelt(true);
    this.hero.setWet(0.6);
    this.hero.setWetLevel(0.5);
    this.hero.setGroundShadow?.(0);
    shadows(this.hero);
    this.scene.add(this.hero.group);
    this.tom = new Humanoid({ preset: 'boy' });
    this.tom.setLifebelt?.(true);
    this.tom.setGroundShadow?.(0);
    this.tom.setWet?.(0.4);
    shadows(this.tom);
    this.scene.add(this.tom.group);
    this.crew = new Humanoid({ preset: 'crew', seed: 5 });
    this.crew.setGroundShadow?.(0);
    shadows(this.crew);
    this.scene.add(this.crew.group);
    // the others who got away in her: huddled on her boards forward of Tom and Ward, cold, watching
    this.crowd = CROWD.map((c) => {
      const h = new Humanoid({ preset: 'passenger', seed: c.seed });
      h.setGroundShadow?.(0);
      h.group.traverse((o) => o.isMesh && (o.castShadow = true));
      h.play(c.clip, { fade: 0 });
      this.scene.add(h.group);
      return { h, ...c };
    });
    this.crew.group.visible = false;
    // Humanoid reads a hand or foot target's vector every frame (it keeps the reference): this level computes its targets
    // in shared scratch vectors, so every figure keeps its own copy of each target, taken when it is set
    for (const h of [this.hero, this.tom, this.crew]) {
      for (const name of ['setHandTarget', 'setFootTarget']) {
        const set = h[name]?.bind(h);
        if (!set) continue;
        const keep = { L: new THREE.Vector3(), R: new THREE.Vector3() };
        h[name] = (side, v, opts) => set(side, v ? keep[side].copy(v) : null, opts);
      }
    }
    // the winch wire
    this.wire = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 5), new THREE.MeshStandardMaterial({ color: 0x8c9094, metalness: 0.7, roughness: 0.4 }));
    this.wire.visible = false;
    this.scene.add(this.wire);
    this.pistol = this.set.boat.pistol;
    this.cart = this.set.boat.cartridges[0];
    this.cart2 = this.set.boat.cartridges[1];
    this.photo = makePhotograph();
    this.photo.visible = false;
    this.hero.mount('handR').add(this.photo);
    this.camera.fov = 55;
    this.camera.near = 0.05;
    this.camera.far = 8000;
    this.camera.updateProjectionMatrix();
    this._offBlur = game.events.on('blur', () => {
      if (!this._disposed && !game.paused && !game.ui.modal && PAUSABLE.has(this.phase)) this._pause();
    });
    game.setBloom({ strength: 0.55, radius: 0.6, threshold: 0.82 });
    // settle the boat on the sea before the first frame
    for (let i = 0; i < 30; i++) this.set.update(1 / 30, i / 30, this.camera);
  }

  start({ checkpoint = null, carry = false } = {}) {
    const { audio, ui } = this.game;
    audio.setAmbience('seaAfter', { fade: 1.5 });
    audio.playMusic('flood', { fade: 3 });
    ui.setLetterbox(false, 0);
    if (checkpoint) {
      this.health.restore(retryHealth());
      this._world(checkpoint === 'shelf' ? 'load2' : 'thud');
      this.cold = clamp(getFlag('cold9') ?? COLD9.start, 0.4, 1);
    } else {
      this._world('dawn');
      this.cold = COLD9.start;
    }
    ui.setHealth(this.health.fraction);
    this._refreshObjectives();
    if (!checkpoint && !carry) ui.showCard({ kicker: CH.kicker, title: PART.title, duration: 4, position: 'lower' });
    // the opening cards come first (after the chapter card when there is one): the intro's clock starts before 0
    if (!checkpoint) this._t = -OPENING - (carry ? 0 : 4.2);
  }

  // ------------------------------------------------------------------------------------------- set up a beat

  _world(beat) {
    const { ui, audio } = this.game;
    const set = this.set;
    this.beat = beat;
    this.task = null;
    this._forget();
    this._hush();
    this._hand(false);
    ui.hideMash();
    ui.showPrompt(null);
    ui.setMarker(null);
    ui.setRing(null);
    ui.setSpots(null);
    this._heldCold = null;
    set.flare.reset();
    set.setRed(0);
    audio.stopLoop('engine', { fade: 0.3 });
    for (const h of [this.hero, this.tom, this.crew]) {
      for (const s of ['L', 'R']) {
        h.setHandTarget?.(s, null, { blend: 0 });
        h.setFootTarget?.(s, null, { blend: 0 });
      }
      h.setExpression?.(null);
      h.setTalking?.(false);
      h.setAct?.(0);
      h.setLookTarget?.(null);
    }
    this.photo.visible = false;
    this.crew.group.visible = false;
    this.wire.visible = false;
    this.tom.group.visible = true;
    this._tomIn = 'boat';
    this._tomUp = 0;
    this._mountT = 0;
    this.tom.play('sitBoat', { fade: 0 });
    set.heli.setRotor(0);
    set.heli.setLight(0);
    set.heli.ladder.length = 0;
    set.heli.group.position.set(-2000, 80, 600);
    set.boat.locker.setOpen(0);
    const L = set.boat.locker;
    L.group.add(this.pistol.group);
    this.pistol.group.position.set(-0.2, -0.62, -0.08);
    this.pistol.group.rotation.set(-Math.PI / 2, 0, 1.2);
    this.pistol.setOpen(0);
    this.pistol.setLoaded(false);
    for (const [i, c] of [this.cart, this.cart2].entries()) {
      L.group.add(c.group);
      c.group.position.set(-0.22, -0.63, 0.12 + 0.05 * i);
      c.group.rotation.set(0, Math.PI / 2, 0);
      c.group.visible = true;
    }
    this._held = false;
    this._flares = 0;
    this._search = null;
    this._hover = null;
    if (beat === 'dawn') {
      this._intro();
    } else if (beat === 'thud') {
      // taken up again before the climb: in the boat, the pistol loaded, one cartridge in a pocket
      L.setOpen(1);
      this._takePistol();
      this.cart.group.visible = false;
      this.cart2.group.visible = false;
      this.pistol.setLoaded(true);
      this._inBoat(L.standLocal, Math.PI);
      this.hero.play('idle', { fade: 0 });
      this._stepStart();
    } else if (beat === 'load2') {
      L.setOpen(1);
      this._flares = 1;
      this._takePistol();
      this.cart.group.visible = false;
      this._boat = null;
      this.pos.set(S.edgeX + 0.9, S.top, S.climbZ - 0.3);
      this.heading = Math.PI / 2;
      this.hero.play('idle', { fade: 0 });
      saveCheckpoint('shelf', this.health.value);
      this._thudStart();
    }
    this._view.fresh = true;
  }

  // ------------------------------------------------------------------------------------------- frame

  update(dt) {
    if (this._freezeAt !== null && this._t >= this._freezeAt) {
      this._freezeAt = null;
      this._timeK = 0;
    }
    dt *= this._timeK;
    if (!this._beginFrame(dt)) return;
    const prev = this._t;
    this._t += dt;
    this._readPointer(dt);
    if (this._boat) this._inBoat();
    const p = this.phase;
    if (p === 'intro') this._updateIntro(dt, prev);
    else if (p === 'rise') this._updateRise(dt);
    else if (p === 'locker') this._updateLocker(dt);
    else if (p === 'take') this._updateTake(dt, prev);
    else if (p === 'load') this._updateLoad(dt);
    else if (p === 'drop') this._updateDrop(dt);
    else if (p === 'aim' || p === 'track') this._updateAim(dt);
    else if (p === 'flare') this._updateFlare(dt, prev);
    else if (p === 'thud') this._updateThud(dt, prev);
    else if (p === 'step') this._updateStep(dt);
    else if (p === 'climb') this._updateClimb(dt);
    else if (p === 'over') this._updateOver(dt, prev);
    else if (p === 'missed') this._updateMissed(dt);
    else if (p === 'seen') this._updateSeen(dt, prev);
    else if (p === 'tom') this._updateTom(dt, prev);
    else if (p === 'move') this._updateMove(dt, prev);
    else if (p === 'catch') this._updateCatch(dt);
    else if (p === 'caught') this._updateCaught(dt, prev);
    else if (p === 'ladder') this._updateLadder(dt);
    else if (p === 'reach') this._updateReach(dt);
    else if (p === 'clasp') this._updateClasp(dt, prev);
    else if (p === 'lifted' || p === 'credits') this._updateLifted(dt, prev);
    if (this._search && (p === 'track' || p === 'flare' || p === 'missed' || p === 'load' || p === 'drop')) this._flySearch(dt);
    this._placeTom(dt);
    this._placeCrowd(dt);
    this._applyWorld(dt);
    this._updateHealth(dt);
    this._danger(dt, PLAYING.has(this.phase) ? (1 - smoothstep(0, COLD9.low, this.cold)) * 0.7 : 0);
    this._updateKeys();
    this._updateCursor();
    this.hero.update(dt);
    this.tom.update(dt);
    if (this._crewAtDoor && (this.phase === 'move' || this.phase === 'catch' || this.phase === 'caught' || this.phase === 'ladder')) this._placeCrewAtDoor();
    if (this.crew.group.visible) this.crew.update(dt);
    this.hero.getBonePosition('hips', this._hips);
    this._placeProps();
    this._placeCamera(dt);
    this.set.update(dt, this._clock, this.camera);
    // (the flare overhead, close: its light at the set's strength blew the bloom out over the ice)
    this.set.flare.light.intensity *= 0.06;
    this.set.flare.shadowLight.intensity *= 0.07;
  }

  _readPointer(dt) {
    const p = this.game.input.pointer;
    if (p.pressed) {
      // a stroke starts from where the button went down (what the mouse did before that frame is not part of it)
      this._drag = 0;
      this._push = 0;
    } else if (p.down) {
      this._drag = Math.max(0, this._drag + p.dy);
      this._push = Math.max(0, this._push - p.dy);
    }
    void dt;
  }

  /** The cold, the red of a flare, the shiver, the score. */
  _applyWorld(dt) {
    const { ui, audio } = this.game;
    if (dt > 0 && this._heldCold === null && PLAYING.has(this.phase)) this.cold = Math.max(0, this.cold - dt / COLD9.seconds);
    if (PLAYING.has(this.phase) && this.cold <= 0 && dt > 0) {
      this._lost = 'cold';
      this.health.damage(COLD9.drain * dt, 'cold');
    }
    const showCold = at(this.beat) < at('lifted') && this.phase !== 'intro' && this.phase !== 'complete' && this.phase !== 'credits';
    ui.setCold(showCold ? this.cold : null);
    if (this.cold < COLD9.low && PLAYING.has(this.phase) && this._once('coldLow')) ui.toast(fill('The cold is winning. Keep going.'), { duration: 3.4, tone: 'warn' });
    audio.setMusicIntensity?.(MUSIC[this.beat] ?? 0.5);
    const red = this.set.flare.k * (this.set.flare.apex ? 1 : 0.7);
    this._red = dt > 0 ? damp(this._red || 0, red, 5, dt) : red;
    this.set.setRed(this._red * 0.22); // a red glow from the flare; the scene stays plainly visible
    this.set.setDawn(clamp(0.3 + 0.7 * (at(this.beat) / at('lifted')), 0, 1));
    const holding = ['climb', 'step', 'locker', 'ladder', 'reach', 'caught', 'catch', 'load', 'aim', 'track'].includes(this.phase);
    const want = at(this.beat) >= at('lifted') ? 0.12 : 0.2 + 0.5 * (1 - this.cold);
    const w = holding ? Math.min(want, 0.04) : want;
    this._shiver = dt > 0 ? damp(this._shiver, w, 2, dt) : w;
    this.hero.setShiver?.(at(this.beat) >= at('lifted') ? this._shiver : Math.min(this._shiver, 0.03));
    // Tom: cold and frightened; still when he holds on to something
    const tw = this._tomIn === 'held' || this._tomIn === 'reach' ? 0.05 : at(this.beat) >= at('lifted') ? 0.25 : 0.5;
    this._tomShiver = dt > 0 ? damp(this._tomShiver || tw, tw, 2, dt) : tw;
    this.tom.setShiver?.(this._tomShiver);
  }

  _phase(p) {
    this.phase = p;
    this._t = 0;
  }

  _setBeat(b) {
    if (this.beat === b) return;
    this.beat = b;
    this._refreshObjectives();
  }

  _cinema(on) {
    const { ui } = this.game;
    ui.setLetterbox(on, 0.5);
    ui.showHUD(!on);
    ui.showControls(!on);
    if (on) {
      ui.hideMash();
      ui.showPrompt(null);
      ui.setMarker(null);
      ui.setRing(null);
      ui.setSpots(null);
      this._hand(false);
    } else ui.setHealth(this.health.fraction);
  }

  _face(name, amount = 1) {
    this.hero.setExpression?.(name, amount);
  }

  _tomSay(text, d = 2.4) {
    this._say(text, d, false, TOM_VOICE);
    this.tom.setTalking?.(true);
    this._after(Math.min(d, 2.2), () => this.tom.setTalking?.(false));
  }

  _crowdSay(i, text, d) {
    const c = this.crowd[i];
    this._say(text, d, false, c.voice);
    c.h.setTalking?.(true);
    this._after(Math.min(d, 2.4), () => c.h.setTalking?.(false));
  }

  _wardSay(text, d = 2.4, urgent = false) {
    this._say(text, d, urgent);
    this.hero.setTalking?.(true);
    this._after(Math.min(d, 2.2), () => this.hero.setTalking?.(false));
  }

  _refreshObjectives() {
    const p = this.phase;
    const b = this.beat;
    let id;
    let text;
    let hint;
    if (b === 'locker') [id, text, hint] = ['locker', OBJECTIVES9.locker, HINTS9.locker];
    else if (b === 'load1' || b === 'load2') [id, text] = ['load', OBJECTIVES9.load];
    else if (b === 'fire1') [id, text, hint] = ['fire', OBJECTIVES9.fire, HINTS9.aim];
    else if (b === 'climb' || b === 'thud') [id, text, hint] = ['climb', OBJECTIVES9.climb, this._climb && this._climb.n >= CLIMB9.holds ? HINTS9.heave : HINTS9.climb];
    else if (b === 'fire2') [id, text, hint] = ['signal', OBJECTIVES9.signal, HINTS9.track];
    else if (b === 'ladder') [id, text, hint] = p === 'ladder' ? ['climbL', OBJECTIVES9.climbL, HINTS9.climbL] : ['ladder', OBJECTIVES9.ladder, HINTS9.catch];
    else if (b === 'hand') [id, text, hint] = ['hand', OBJECTIVES9.hand, HINTS9.hand];
    if (!id) {
      this.game.ui.setObjectives(null);
      return;
    }
    this.game.ui.setObjectives([{ id, text: fill(text), active: true, done: false, hint }], { title: PART.title });
  }

  _strip(label, progress, keys, hint) {
    this.game.ui.showMash({ label, progress: clamp(progress, 0, 1), stage: 0, stages: 1, keys, hint });
  }

  // ------------------------------------------------------------------------------------------- placing figures

  /** Ward rides the boat: at `at` (her frame, on her boards) facing her local `yaw` (0 = the bow). */
  _inBoat(at = null, yaw = null) {
    if (at) this._boat = { at: at.clone(), yaw: yaw ?? 0 };
    const B = this._boat;
    _v.copy(B.at);
    _v.y = this.set.floor;
    this.set.boatPoint(_v, this.pos);
    this.heading = this.set.boatHeading(B.yaw);
  }

  /** The top of the ice under (x, z): the shelf, or (on the near face's rounded lip, in front of the slab) its top. */
  _iceY(x, z) {
    const y = this.set.groundAt(x, z);
    return Number.isFinite(y) && y > S.top - 0.3 ? y : S.top;
  }

  _place(clip, fade = 0.25) {
    const g = this.hero.group;
    g.position.copy(this.pos);
    g.rotation.set(0, this.heading, 0);
    if (clip && this.hero.current !== clip) this.hero.play(clip, { fade });
  }

  _fwd(out = new THREE.Vector3(), h = this.heading) {
    return out.set(Math.sin(h), 0, Math.cos(h));
  }

  _left(out = new THREE.Vector3(), h = this.heading) {
    return out.set(Math.cos(h), 0, -Math.sin(h));
  }

  /** A point in the hero's frame (x left, y up, z ahead) in the world. */
  _local(x, y, z, out = new THREE.Vector3()) {
    const h = this.heading;
    return out.set(this.pos.x + Math.cos(h) * x + Math.sin(h) * z, this.pos.y + y, this.pos.z - Math.sin(h) * x + Math.cos(h) * z);
  }

  /** Tom, wherever he is: huddled in the boat, up on his feet for the crewman, on his shoulders, in the cabin. */
  /** The survivors in the boat: in her frame, shivering, faces turned to whatever is happening. */
  _placeCrowd(dt) {
    const look = this.phase === 'flare' ? this.set.flare.pos : this.phase === 'seen' || this.phase === 'tom' || this.phase === 'move' ? this.set.heli.group.position : this.hero.getBonePosition('head', _d);
    for (const c of this.crowd) {
      _v.set(c.x, this.set.floor, c.z);
      this.set.boatPoint(_v, c.h.group.position);
      c.h.group.rotation.set(0, this.set.boatHeading(c.yaw), 0);
      c.h.setAct?.(c.act);
      c.h.setShiver?.(0.45);
      c.h.setExpression?.(this.phase === 'flare' || this.phase === 'seen' ? 'fear' : 'strain', 0.45);
      c.h.setLookTarget?.(look);
      if (dt > 0) c.h.update(dt);
    }
  }

  _placeTom(dt) {
    const tom = this.tom;
    const g = tom.group;
    const st = this._tomIn;
    const onFeet = st === 'reach' || (st === 'mount' && (this._mountT || 0) < LIFT_MOUNT);
    if (st === 'boat' || onFeet) {
      // getting up: off the boards and turned round to face the crewman, over 1.4 s (no jump: he turns as he rises)
      const up = st === 'boat' ? 0 : (this._tomUp = Math.min(1, (this._tomUp || 0) + (dt > 0 ? dt : 0) / 1.4));
      const k = ease(up);
      _v.lerpVectors(TOM_SEAT, TOM_REACH, k);
      _v.y = this.set.floor;
      this.set.boatPoint(_v, g.position);
      g.rotation.set(0, this.set.boatHeading(Math.PI * (1 - k)), 0);
    }
    if (st === 'boat') {
      if (tom.current !== 'sitBoat') tom.play('sitBoat', { fade: 0.6 });
      // huddled: ducked down in the cold, up when something happens; watching Ward
      const act = this.phase === 'intro' ? 0.65 - 0.4 * smoothstep(4, 6, this._t) : this.phase === 'flare' ? 0.1 : 0.45;
      this._tomAct = dt > 0 ? damp(this._tomAct ?? act, act, 2, dt) : act;
      tom.setAct?.(this._tomAct);
      this.hero.getBonePosition('head', _b);
      tom.setLookTarget?.(this.phase === 'flare' ? this.set.flare.pos : _b);
      tom.setExpression?.('fear', this.phase === 'flare' ? 0.8 : 0.5);
    } else if ((st === 'mount' && !onFeet) || st === 'held') {
      // on the crewman's shoulders (mountShoulders from LIFT.mountAt on, then rideShoulders): on his mount
      this.crew.mount('shoulders').getWorldPosition(g.position);
      this.crew.mount('shoulders').getWorldQuaternion(g.quaternion);
      tom.setExpression?.('fear', 0.6);
    } else if (st === 'cabin') {
      const H = this.set.heli.group;
      H.updateMatrixWorld(true);
      g.position.set(-1.25, 0, 0.25).applyMatrix4(H.matrixWorld);
      g.rotation.set(0, H.rotation.y + 0.6, 0);
      g.visible = true;
      if (tom.current !== 'sitBoat') tom.play('sitBoat', { fade: 0 });
      tom.setAct?.(0.2);
      tom.setLookTarget?.(this.hero.getBonePosition('head', _b));
    }
  }

  // ------------------------------------------------------------------------------------------- the boat, the paint

  _intro() {
    this._phase('intro');
    this._cinema(true);
    this._inBoat(WARD_SIT, 0);
    this.hero.play('duckBoat', { fade: 0 });
    this.hero.setAct?.(0.25);
    this._place(null);
    this._face('strain', 0.4);
  }

  _updateIntro(dt, prev) {
    const t = this._t;
    // a card over the still dawn: the night in the open boat is over
    if (crossed(prev, t, -OPENING + 0.2)) this.game.ui.showCard({ title: LINES9.firstLight, duration: 2.4, position: 'center' });
    this._place('duckBoat');
    this.hero.setAct?.(0.25 - 0.2 * smoothstep(5, 7, t));
    if (t > 4.5) this.hero.setLookTarget?.(_a.set(this.set.paint.x, this.set.paint.y, this.set.paint.z));
    if (crossed(prev, t, 7.2)) {
      this._wardSay(LINES9.paint, 2.4, true);
      this._face('fear', 0.5);
    }
    if (crossed(prev, t, 9.6)) {
      this._wardSay(LINES9.ice, 2.6);
      this._face('fear', 0.8);
    }
    if (crossed(prev, t, 12.4)) this._tomSay(LINES9.tomHit, 2.4);
    if (crossed(prev, t, 15.0)) this._crowdSay(0, LINES9.manGone, 2.6);
    if (crossed(prev, t, 17.8)) this._crowdSay(1, LINES9.womanWhat, 2.4);
    if (crossed(prev, t, 20.4)) this._crowdSay(2, LINES9.manNobody, 2.6);
    if (crossed(prev, t, 23.2)) this._tomSay(LINES9.locker, 2.8);
    if (t >= 26.0) {
      this.hero.setLookTarget?.(null);
      this._lockerStart();
    }
  }

  // ------------------------------------------------------------------------------------------- the locker

  _lockerStart() {
    this._setBeat('locker');
    this._phase('rise');
    this._riseDone = false;
    // up off the boards, a turn and two steps aft to the locker (one movement, no cut)
    this.hero.play('idle', { fade: 1.0 });
    this._walk = null;
    this._view.fresh = true;
  }

  /** Two steps in the boat from where Ward is to `to` (her frame) facing `yaw`, over `dur` s: each foot in turn. */
  _planSteps(to, yaw, dur) {
    const B = this._boat;
    let dy = yaw - B.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this._walk = { a0: B.at.clone(), y0: B.yaw, a1: to.clone(), y1: B.yaw + dy, t: 0, dur };
  }

  /** The step plan on by dt: the body eases along, each foot lifts, travels and is put down in turn. True when done. */
  _tickSteps(dt) {
    const W = this._walk;
    if (!W) return true;
    W.t += dt;
    const u = clamp(W.t / W.dur, 0, 1);
    const b = ease(u);
    this._boat.at.lerpVectors(W.a0, W.a1, b);
    this._boat.yaw = lerp(W.y0, W.y1, b);
    this._inBoat();
    const foot = (s, at, yaw, out) => {
      const lat = s === 'L' ? 0.1 : -0.1;
      // the figure's left in her frame, facing yaw (0 = her bow): (-sin yaw, 0, -cos yaw)
      out.set(at.x - Math.sin(yaw) * lat, this.set.floor + 0.085, at.z - Math.cos(yaw) * lat);
      return out;
    };
    for (const s of ['R', 'L']) {
      const k = s === 'R' ? smoothstep(0.05, 0.55, u) : smoothstep(0.45, 0.95, u);
      foot(s, W.a0, W.y0, _a);
      foot(s, W.a1, W.y1, _b);
      _a.lerp(_b, k);
      _a.y += 0.12 * Math.sin(Math.PI * k);
      this.hero.setFootTarget?.(s, this.set.boatPoint(_a, _c), { blend: 0.25 });
    }
    if (u >= 1) {
      this._walk = null;
      for (const s of ['L', 'R']) this.hero.setFootTarget?.(s, null, { blend: 0.35 });
      return true;
    }
    return false;
  }

  _updateRise(dt) {
    const t = this._t;
    this._place(null);
    if (t < 1.1) return; // standing up (the cross-fade out of sitting on the heels)
    if (!this._walk && !this._riseDone) this._planSteps(this.set.boat.locker.standLocal, Math.PI, 1.5);
    if (this._tickSteps(dt) && !this._riseDone) {
      this._riseDone = true;
      this._phase('locker');
      this._cinema(false);
      this._hand(true);
      this.hero.play('liftEdge', { fade: 0.5 });
      this._refreshObjectives();
    }
  }

  _lockerHands(blend = 0.25) {
    const L = this.set.boat.locker;
    const side = this._left(_c);
    this.hero.setHandTarget?.('L', _a.copy(L.edge).addScaledVector(side, 0.18).add(_d.set(0, -0.03, 0)), { blend, grip: 0.6, palm: UP });
    this.hero.setHandTarget?.('R', _b.copy(L.edge).addScaledVector(side, -0.18).add(_d.set(0, -0.03, 0)), { blend, grip: 0.6, palm: UP });
  }

  _updateLocker(dt) {
    const { input, audio } = this.game;
    const L = this.set.boat.locker;
    this._place('liftEdge', 0.3);
    const ptr = input.pointer;
    let k = L.open;
    if (ptr.down) k = Math.max(k, clamp(this._push / LOCKER9.px, 0, 1));
    else if (k < 1) k = Math.max(0, k - dt * 0.8);
    if (input.wasPressed('forward')) k = Math.min(1, k + 0.34);
    if (L.open === 0 && k > 0.05) audio.play('creak', { intensity: 0.5, volume: 0.6 });
    L.setOpen(k);
    this._lockerHands();
    this.hero.setAct?.(0.3 + 0.6 * k);
    this._face('effort', 0.4 + 0.4 * k);
    this._cursorState = ptr.down ? 'grip' : 'open';
    this._strip('The locker', k, [{ key: 'Mouse', state: ptr.down ? 'hold' : 'next' }], HINTS9.locker);
    if (k >= 1) this._takeStart();
  }

  _takeStart() {
    this._phase('take');
    this._cinema(true);
    this.game.audio.play('woodCrack', { intensity: 0.2, pitch: 1.5, volume: 0.4 });
    this._view.fresh = true;
  }

  _takePistol() {
    this._held = true;
    this.room.add(this.pistol.group);
    this.pistol.group.rotation.set(0, 0, 0);
  }

  _updateTake(dt, prev) {
    const t = this._t;
    this._place('liftEdge', 0.4);
    this.hero.setHandTarget?.('L', null, { blend: 0.4 });
    if (t < 1.6) {
      this.pistol.group.getWorldPosition(_a);
      this.hero.setHandTarget?.('R', _a, { blend: 0.6, grip: 0.3 + 0.6 * smoothstep(1.1, 1.5, t) });
    }
    if (crossed(prev, t, 1.5)) this._takePistol();
    if (crossed(prev, t, 2.2)) {
      this.cart2.group.visible = false; // the spare into a pocket
      this.game.audio.play('creak', { intensity: 0.2, volume: 0.3 });
    }
    if (t >= 1.5) this.hero.setHandTarget?.('R', null, { blend: 0.6 });
    if (t > 3.4) this._loadStart('load1');
  }

  // ------------------------------------------------------------------------------------------- loading

  _loadStart(beat) {
    this._setBeat(beat);
    this._phase('load');
    this._cinema(false);
    this._hand(true);
    this.hero.play('idle', { fade: 0.4 });
    if (this._boat) this._inBoat(this.set.boat.locker.standLocal, Math.PI);
    const c = beat === 'load1' ? this.cart : this.cart2;
    this.room.add(c.group);
    c.group.visible = true;
    this._loadC = c;
    this.pistol.setLoaded(false);
    this._load = { step: this.pistol.open >= 1 ? 'seat' : 'break', t: 0, grab: false, s: 0, snapT: 0, shut: 0 };
    this._refreshObjectives();
    this._view.fresh = true;
    if (beat === 'load1') this._after(1.2, () => this.phase === 'load' && this._wardSay(LINES9.fingers, 2.6));
  }

  _holdPoints() {
    const L = this._load;
    const seat = L && L.step === 'seat' ? L.s : 0;
    const R = this._local(-0.1, 1.12, 0.36, _a);
    this.pistol.breech.getWorldPosition(_c);
    const rest = this._local(0.2, 1.16, 0.4, _b); // the cartridge held out in the left fingers, in sight
    const wob = (1 - this.cold) * 0.012;
    const Lh = rest.lerp(_c.addScaledVector(this._fwd(_d), -0.06), ease(seat));
    Lh.x += wob * wander(this._clock * 2, 1);
    Lh.y += wob * wander(this._clock * 2, 2);
    return { R, L: Lh };
  }

  _updateLoad(dt) {
    const { input, ui, audio } = this.game;
    const L = this._load;
    const ptr = input.pointer;
    if (!this._boat) this.pos.y = this._iceY(this.pos.x, this.pos.z);
    this._place('idle');
    L.t += dt;
    const hp = this._holdPoints();
    this.hero.setHandTarget?.('R', hp.R, { blend: 0.3, grip: 1 });
    this.hero.setHandTarget?.('L', hp.L, { blend: 0.3, grip: 0.8 });
    this._face('strain', 0.45);
    this._cursorState = ptr.down ? 'grip' : 'open';
    if (L.t > LOAD9.limit && !(L.step === 'seat' && L.grab)) {
      this._dropStart();
      return;
    }
    if (L.step === 'break') {
      const k = ptr.down ? clamp(this._drag / LOAD9.breakPx, 0, 1) : 0;
      this.pistol.setOpen(ptr.down ? Math.max(this.pistol.open, k) : Math.max(0, this.pistol.open - dt * 2));
      if (input.wasPressed('back')) this.pistol.setOpen(1);
      this._strip('Break it open', this.pistol.open, [{ key: 'Mouse', state: ptr.down ? 'hold' : 'next' }], HINTS9.break);
      if (this.pistol.open >= 1) {
        audio.play('keyTap', { intensity: 0.8 });
        L.step = 'seat';
        L.t = 0;
      }
    } else if (L.step === 'seat') {
      const c = this._project(...this._cartWorld().toArray(), { x: 0, y: 0, onScreen: false });
      this.pistol.breech.getWorldPosition(_v);
      const bpt = this._project(_v.x, _v.y, _v.z, { x: 0, y: 0, onScreen: false });
      if (!L.grab) {
        if (ptr.pressed && Math.hypot(ptr.x - c.x, ptr.y - c.y) < 70) {
          L.grab = true;
          L.sx = ptr.x;
          L.sy = ptr.y;
          L.vx = bpt.x - c.x;
          L.vy = bpt.y - c.y;
        }
        if (input.wasPressed('interact')) L.s = 1;
        ui.setSpots([{ x: c.x, y: c.y, state: 'near' }]);
      } else {
        const len2 = Math.max(1, L.vx * L.vx + L.vy * L.vy);
        L.s = clamp(((ptr.x - L.sx) * L.vx + (ptr.y - L.sy) * L.vy) / len2, 0, 1);
        ui.setSpots([{ x: bpt.x, y: bpt.y, state: 'lit' }]);
        if (!ptr.down) {
          L.grab = false;
          if (L.s < 1 - LOAD9.seatR) {
            this._dropStart();
            return;
          }
          L.s = 1;
        }
      }
      this._strip('Seat the cartridge', L.s, [{ key: 'Mouse', state: L.grab ? 'hold' : 'next' }], HINTS9.seat);
      if (L.s >= 1 && !L.grab) {
        this.pistol.setLoaded(true);
        this._loadC.group.visible = false;
        audio.play('keyTap', { intensity: 0.5 });
        ui.setSpots(null);
        L.step = 'snap';
        L.t = 0;
      }
    } else if (L.step === 'snap') {
      if (ptr.pressed) L.snapT = 0;
      if (ptr.down) L.snapT += dt;
      const k = ptr.down ? clamp(this._push / LOAD9.snapPx, 0, 1) : 0;
      const fast = L.snapT <= LOAD9.snapIn;
      if (input.wasPressed('forward')) L.shut = 1;
      if (k >= 1 && fast) L.shut = 1;
      else if (k >= 1 && !fast && this._once('harder')) ui.toast('Harder: flick it shut', { duration: 2, tone: 'warn' });
      this.pistol.setOpen(L.shut >= 1 ? Math.max(0, this.pistol.open - dt * 9) : 1 - 0.35 * k);
      this._strip('Snap it shut', L.shut >= 1 ? 1 : k * 0.8, [{ key: 'Mouse', state: ptr.down ? 'hold' : 'next' }], HINTS9.snap);
      if (L.shut >= 1 && this.pistol.open <= 0) {
        audio.play('impact', { intensity: 0.25, volume: 0.6 });
        this._forget();
        if (this.beat === 'load1') this._stepStart();
        else this._aimStart('fire2');
      }
    }
  }

  _cartWorld() {
    return this._loadC.group.getWorldPosition(_v).clone();
  }

  _dropStart() {
    const { ui, audio } = this.game;
    this._phase('drop');
    ui.setSpots(null);
    ui.hideMash();
    this._slipsN++;
    const c = this._loadC.group;
    this._dropC = { p: c.getWorldPosition(new THREE.Vector3()), v: new THREE.Vector3(0.15, 0.5, 0.2), rest: false };
    audio.play('keyTap', { intensity: 0.3, volume: 0.5 });
    this._wardSay(LINES9.drop, 2, true);
    this._face('pain', 0.5);
  }

  _floorUnder(p) {
    if (this._boat) {
      _v.set(0, this.set.floor + 0.015, 0);
      return this.set.boatPoint(_v, _c).y;
    }
    return this._iceY(p.x, p.z) + 0.015;
  }

  _updateDrop(dt) {
    const D = this._dropC;
    if (!D.rest) {
      D.v.y -= 9.8 * dt;
      D.p.addScaledVector(D.v, dt);
      const g = this._floorUnder(D.p);
      if (D.p.y <= g) {
        D.p.y = g;
        if (Math.abs(D.v.y) > 1) D.v.set(D.v.x * 0.4, -D.v.y * 0.25, D.v.z * 0.4);
        else D.rest = true;
      }
    } else D.p.y = this._floorUnder(D.p);
    this._loadC.group.position.copy(D.p);
    this._loadC.group.rotation.set(Math.PI / 2, 0, 0);
    const t = this._t;
    const down = smoothstep(0.6, 1.2, t) * (1 - smoothstep(1.6, 2.1, t));
    this._place(down > 0.05 ? 'liftEdge' : 'idle', 0.3);
    if (down > 0.05) this.hero.setHandTarget?.('L', _a.copy(D.p).add(_b.set(0, 0.03, 0)), { blend: 0.3, grip: 0.4 + 0.5 * smoothstep(1.3, 1.5, t) });
    if (t >= LOAD9.dropFor) {
      this._phase('load');
      this._load.t = 0;
      this._load.s = 0;
      this._load.grab = false;
      this._load.step = this.pistol.open >= 1 ? 'seat' : 'break';
    }
  }

  // ------------------------------------------------------------------------------------------- aiming, firing

  _aimStart(beat) {
    this._setBeat(beat);
    this._phase(beat === 'fire2' ? 'track' : 'aim');
    this._hand(true);
    this._aim = { yaw: this.heading / D2R, pitch: 10, kick: 0, shown: { yaw: this.heading / D2R, pitch: 10 } };
    this.game.ui.hideMash();
    this._refreshObjectives();
    this._view.fresh = true;
  }

  _aimShown() {
    const A = this._aim;
    const steady = this.game.input.isDown('brace') ? AIM9.steady : 1;
    const amp = lerp(AIM9.wobble0, AIM9.wobble, 1 - this.cold) * steady;
    A.shown.yaw = A.yaw + amp * wander(this._clock * 0.9, 0.3);
    A.shown.pitch = A.pitch + amp * wander(this._clock * 0.8, 1.9) + A.kick * 10;
    return A.shown;
  }

  _dir(yawDeg, pitchDeg, out = new THREE.Vector3()) {
    const y = yawDeg * D2R;
    const p = pitchDeg * D2R;
    return out.set(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p));
  }

  _shoulder(out = new THREE.Vector3()) {
    return this._local(-0.19, 1.43, 0.02, out);
  }

  _updateAim(dt) {
    const { input, ui } = this.game;
    const A = this._aim;
    const ptr = input.pointer;
    A.yaw += ptr.dx * AIM9.perPx;
    A.pitch = clamp(A.pitch - ptr.dy * AIM9.perPx, AIM9.lowerMax, 89);
    if (input.isDown('left')) A.yaw -= 40 * dt;
    if (input.isDown('right')) A.yaw += 40 * dt;
    if (input.isDown("forward")) A.pitch = Math.min(89, A.pitch + 30 * dt);
    if (input.isDown('back')) A.pitch = Math.max(AIM9.lowerMax, A.pitch - 30 * dt);
    A.kick = Math.max(0, A.kick - dt * 4);
    const sh = this._aimShown();
    if (this._boat) {
      // in the boat the feet stay put: the body turns on them (her local yaw follows the aim)
      const local = sh.yaw * D2R - this.set.boatHeading(0);
      this._boat.yaw = local;
      this._inBoat();
    } else {
      let dh = sh.yaw * D2R - this.heading;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      this.heading += dh * (1 - Math.exp(-6 * dt));
      this.pos.y = this._iceY(this.pos.x, this.pos.z);
    }
    this._place('idle');
    const dir = this._dir(sh.yaw, sh.pitch, _d);
    this.hero.setHandTarget?.('R', this._shoulder(_a).addScaledVector(dir, 0.6), { blend: 0.3, grip: 1, pole: this._local(-0.6, 1.0, -0.3, _b) });
    this.hero.setHandTarget?.('L', null, { blend: 0.4 });
    this._face('strain', 0.4);
    this.pistol.muzzle.getWorldPosition(_c);
    const far = _c.addScaledVector(dir, 80);
    const scr = this._project(far.x, far.y, far.z, { x: 0, y: 0, onScreen: false });
    const ok = sh.pitch >= AIM9.minPitch; // straight up, both flares
    ui.setCursor(scr.onScreen ? scr : null, { state: ok ? 'on' : 'open' });
    this._strip(this.phase === 'aim' ? 'Straight up' : 'Face the engines', ok ? 1 : clamp(sh.pitch / AIM9.minPitch, 0, 1), [{ key: 'Mouse', state: 'next' }, { key: 'Shift', state: input.isDown('brace') ? 'hold' : 'idle' }], this.phase === 'aim' ? HINTS9.aim : HINTS9.track);
    if (this.phase === 'track') this._trackSound();
    if (ptr.pressed || input.wasPressed('interact')) {
      if (!ok) {
        if (this._once('higher' + this._flares)) ui.toast('Higher: over the horizon', { duration: 2, tone: 'warn' });
        this._forget();
        return;
      }
      this._fire(sh);
    }
  }

  _trackSound() {
    const S9 = this._search;
    if (!S9) return;
    let d = this._aim.yaw - S9.bearing;
    d = ((d + 540) % 360) - 180;
    const facing = Math.max(0, Math.cos(d * D2R));
    this.game.audio.setLoopVolume('engine', 0.18 + 0.5 * facing * facing, 0.2);
  }

  _fire(sh) {
    const { audio, ui } = this.game;
    // fired straight up: it climbs high, hangs under its canopy and comes down slowly
    const dir = this._dir(sh.yaw, Math.max(sh.pitch, 86), new THREE.Vector3());
    this.pistol.muzzle.getWorldPosition(_v);
    this.set.flare.fire(_v, dir, 48);
    this.pistol.setLoaded(false);
    audio.play('rocket', { intensity: 0.8 });
    this._aim.kick = 1;
    this._flares++;
    ui.setCursor(null);
    ui.hideMash();
    if (this.phase === 'track') {
      let d = sh.yaw - this._search.bearing;
      d = ((d + 540) % 360) - 180;
      // seen only while Ward faces it (found by its sound and its light) and the flare goes straight up
      this._search.hit = Math.abs(d) <= AIM9.yawTol && sh.pitch >= AIM9.minPitch;
    }
    this._phase('flare');
    this._cinema(true);
    this._fireYaw = sh.yaw;
    this._view.fresh = true;
  }

  _updateFlare(dt, prev) {
    const t = this._t;
    const second = this.beat === 'fire2';
    const dir = this._dir(this._aim.shown.yaw, this._aim.shown.pitch, _d);
    if (t < 1.4) this.hero.setHandTarget?.('R', this._shoulder(_a).addScaledVector(dir, 0.6), { blend: 0.2, grip: 1 });
    else this.hero.setHandTarget?.('R', null, { blend: 0.8 });
    this.hero.setLookTarget?.(this.set.flare.pos);
    this._place('idle');
    if (crossed(prev, t, 0.3)) this.game.audio.play('rocketBurst', { intensity: 0.4, volume: 0.5 });
    if (!second) {
      if (crossed(prev, t, 7.2)) {
        this._wardSay(LINES9.somebody, 2.6, true);
        this._face('fear', 0.6);
      }
      if (crossed(prev, t, 9.6)) this._tomSay(LINES9.tomNobody, 2.4);
      if (t >= 12.2) {
        this.hero.setLookTarget?.(null);
        this._setBeat('thud');
        saveCheckpoint('shelf', this.health.value);
        setFlag('cold9', this.cold);
        this._thudStart();
      }
    } else if (this._search.hit) {
      if (crossed(prev, t, 2.5)) this._wardSay(LINES9.there, 2.2, true);
      if (t >= 4.5) {
        this.hero.setLookTarget?.(null);
        this._seenStart();
      }
    } else if (t >= SEARCH9.missWait) {
      this.hero.setLookTarget?.(null);
      this._phase('missed');
      this._wardSay(LINES9.missed, 2.6, true);
      this._face('fear', 0.9);
    }
  }

  // ------------------------------------------------------------------------------------------- the engines, the wall

  _thudStart() {
    this._phase('thud');
    this._cinema(false);
    this.game.audio.startLoop('engine', { volume: 0.12, fade: 2 });
    // (the pistol into the belt for the climb)
    this._view.fresh = true;
  }

  _updateThud(dt, prev) {
    const t = this._t;
    this._place('idle');
    this.hero.setHandTarget?.('R', null, { blend: 0.5 });
    if (crossed(prev, t, 1.0)) {
      this._wardSay(LINES9.engines, 2.0, true);
      this._face('fear', 0.5);
    }
    if (crossed(prev, t, 3.0)) this._tomSay(LINES9.tomWhere, 1.6);
    if (crossed(prev, t, 4.8)) this._wardSay(LINES9.there, 2.0);
    if (t >= 6.4) this._comeIn();
  }

  /** The holds of the wall: hands at x = wall - 0.035, feet (ankles) at wall - 0.14, a hand's breadth either side. */
  _hold(kind, side, y, out = new THREE.Vector3()) {
    // (over the rounded lip a hand grips the edge, not the top surface half a metre in)
    const x = Math.min(this.set.wallX(S.climbZ, y), this.set.wallX(S.climbZ, S.top - 0.55) + 0.12);
    const zr = side === 'R' ? 1 : -1; // facing +X the right hand is to +Z
    return out.set(x - (kind === 'hand' ? 0.035 : 0.14), y, S.climbZ + zr * (kind === 'hand' ? 0.2 : 0.13));
  }

  _stepStart() {
    this._setBeat('climb');
    saveCheckpoint('climb', this.health.value);
    setFlag('cold9', this.cold);
    this._wardSay(LINES9.stay, 3.0, true);
    this._after(3.2, () => this._tomSay(LINES9.tomGo, 2.0));
    this._phase('step');
    this._cinema(true);
    this._held = false; // the pistol into the belt
    this.pistol.group.visible = false;
    // two steps to the starboard side under the climb, turning to face the ice (no cut), then up
    if (!this._boat) this._inBoat(CLIMB_AT, -Math.PI / 2);
    this._planSteps(CLIMB_AT, -Math.PI / 2, 1.5);
    this._shuffled = false;
    const gw = this.set.boatPoint(_a.set(CLIMB_AT.x, 0.65 + 0.03, 1.08), new THREE.Vector3());
    // the first holds: the hands at reach over the gunwale, the feet on the gunwale then the ice
    const f0 = gw.y;
    this._climb = {
      n: 0,
      p: 0,
      slip: 0,
      heave: 0,
      wait: false,
      f0,
      base: f0 - 0.085, // the group's height with the feet on the gunwale
      rise: (S.top - 1.55 - (f0 - 0.085)) / CLIMB9.holds,
      hand: { L: f0 + 1.55, R: f0 + 1.55 + 0.33 },
      foot: { L: f0 + 0.3, R: f0 },
      low: 'L', // the low hand (and its foot) moves next
    };
    this._climb.rise = (S.top - 1.55 - this._climb.base) / CLIMB9.holds;
    this._climb.hand.R = this._climb.hand.L + this._climb.rise;
    this._climb.foot.L = f0 + this._climb.rise;
    this._step = { to: new THREE.Vector3(this.set.wallX(S.climbZ, 1) - 0.3, this._climb.base, S.climbZ), t: 0 };
    this._face('effort', 0.5);
    this._view.fresh = true;
  }

  _updateStep(dt) {
    const T = this._step;
    if (!this._shuffled) {
      this._place('idle');
      if (!this._tickSteps(dt)) return;
      this._shuffled = true;
      T.from = this.pos.clone();
      T.feet = { L: this.hero.getBonePosition('footL', new THREE.Vector3()), R: this.hero.getBonePosition('footR', new THREE.Vector3()) };
      this._boat = null;
      this.heading = Math.PI / 2;
    }
    T.t += dt;
    const s = T.t;
    // up on to the gunwale, each limb in turn: both hands to the ice, the right foot on to the gunwale, the body up
    // over it, the left foot on to the first hold of the ice
    const C = this._climb;
    this.heading = Math.PI / 2;
    this.pos.lerpVectors(T.from, T.to, ease(clamp((s - 0.45) / 1.2, 0, 1)));
    this._place('ladder', 0.6);
    const hb = 0.45;
    this.hero.setHandTarget?.('L', this._hold('hand', 'L', C.hand.L, _a), { blend: hb, grip: 1 });
    this.hero.setHandTarget?.('R', this._hold('hand', 'R', C.hand.R, _a), { blend: hb + 0.2, grip: 1 });
    const kR = smoothstep(0.5, 1.0, s);
    const kL = smoothstep(1.05, 1.6, s);
    this._footHold('R', C.foot.R, _b);
    _a.copy(T.feet.R).lerp(_b, kR);
    _a.y += 0.25 * Math.sin(Math.PI * kR);
    this.hero.setFootTarget?.('R', _a, { blend: 0.2 });
    this._footHold('L', C.foot.L, _b);
    _a.copy(T.feet.L).lerp(_b, kL);
    _a.y += 0.2 * Math.sin(Math.PI * kL);
    _a.x -= 0.12 * Math.sin(Math.PI * kL);
    this.hero.setFootTarget?.('L', _a, { blend: 0.2 });
    if (s >= 1.9) {
      this._phase('climb');
      this._cinema(false);
      this._hand(true);
      this._refreshObjectives();
      this._view.fresh = true;
    }
  }

  /** Hands and feet on their holds; in a pull (p) the low hand goes up first, the body rises, then the low foot. */
  _climbLimbs(blend = 0.15) {
    const C = this._climb;
    const p = C.p;
    const lo = C.low;
    const hi = lo === 'L' ? 'R' : 'L';
    const r = C.rise;
    const handUp = smoothstep(0.0, 0.35, p);
    const footUp = smoothstep(0.62, 0.95, p);
    const hy = C.hand[lo] + 2 * r * handUp;
    this._hold('hand', lo, hy, _a);
    _a.x -= 0.1 * Math.sin(Math.PI * handUp);
    this.hero.setHandTarget?.(lo, _a, { blend, grip: 1 - 0.85 * Math.sin(Math.PI * handUp) });
    this.hero.setHandTarget?.(hi, this._hold('hand', hi, C.hand[hi], _b), { blend, grip: 1 });
    // the foot that moves is the other side's (left hand, right foot: the diagonal a climber uses)
    const flo = hi;
    const fhi = lo;
    const fy = C.foot[flo] + 2 * r * footUp;
    this._footHold(flo, fy, _c);
    if (C.foot[flo] <= C.f0 + 0.01) _c.lerp(this._footHold(flo, C.f0, _d), 1 - footUp); // off the gunwale
    _c.x -= 0.14 * Math.sin(Math.PI * footUp);
    this.hero.setFootTarget?.(flo, _c, { blend });
    this.hero.setFootTarget?.(fhi, this._footHold(fhi, C.foot[fhi], _d), { blend });
  }

  /** A foothold: on the ice, or (at the gunwale's height, the first step) on the gunwale of the boat as she lies now. */
  _footHold(side, y, out) {
    const C = this._climb;
    if (C && y <= C.f0 + 0.01) {
      const zr = side === 'R' ? 0.13 : -0.13;
      // her starboard gunwale under the climb: her frame x = CLIMB_AT.x (+- the foot's offset along her), z = the rail
      this.set.boatPoint(_v.set(CLIMB_AT.x - zr, 0.67 + 0.03 + 0.085, 1.06), out);
      return out;
    }
    return this._hold('foot', side, y, out);
  }

  _updateClimb(dt) {
    const { input, ui, audio } = this.game;
    const C = this._climb;
    const ptr = input.pointer;
    const atTop = C.n >= CLIMB9.holds;
    if (!atTop) {
      if (C.wait && !ptr.down) C.wait = false;
      if (C.slip > 0) {
        C.slip -= dt;
        C.p = Math.max(0, C.p - dt * 3);
      } else if (C.wait) {
        C.p = 0;
      } else if (ptr.down) {
        C.p = Math.max(C.p, clamp(this._drag / CLIMB9.strokePx, 0, 1));
      } else if (ptr.released && C.p > CLIMB9.slipAt && C.p < 1) this._slip();
      else C.p = Math.max(0, C.p - dt * 1.5);
      if (input.wasPressed('forward')) C.p = Math.min(1, C.p + CLIMB9.keyStroke);
      if (C.p >= 1) {
        // the pull is done: the low hand and foot are now the high ones
        C.hand[C.low] += 2 * C.rise;
        C.foot[C.low === 'L' ? 'R' : 'L'] += 2 * C.rise;
        C.low = C.low === 'L' ? 'R' : 'L';
        C.n++;
        C.p = 0;
        C.wait = ptr.down;
        this._drag = 0;
        this._push = 0;
        audio.play('iceChunk', { intensity: 0.3, volume: 0.5 });
        if (C.n >= CLIMB9.holds) this._refreshObjectives();
      }
      // the body rises in the middle of the pull, the legs pushing
      this.pos.y = C.base + (C.n + smoothstep(0.25, 0.8, C.p)) * C.rise;
      this._strip('Climb', (C.n + C.p) / CLIMB9.holds, [{ key: 'Mouse', state: ptr.down ? 'hold' : 'next' }], HINTS9.climb);
    } else {
      if (ptr.down) C.heave = Math.max(C.heave, clamp(this._push / CLIMB9.heavePx, 0, 1));
      else C.heave = Math.max(0, C.heave - dt);
      if (input.wasPressed('forward')) C.heave = Math.min(1, C.heave + 0.34);
      this.pos.y = C.base + CLIMB9.holds * C.rise + 0.05 * C.heave;
      this._strip('Over the lip', C.heave, [{ key: 'Mouse', state: ptr.down ? 'hold' : 'next' }], HINTS9.heave);
      if (C.heave >= 1) {
        this._overStart();
        return;
      }
    }
    this._cursorState = ptr.down ? 'grip' : 'open';
    this._place('ladder');
    this.hero.setAct?.(0.3);
    this._climbLimbs();
    this._face('effort', 0.6);
    ui.setRing(null);
  }

  _slip() {
    const C = this._climb;
    const { ui, audio } = this.game;
    C.slip = 0.45;
    this._slipsN++;
    audio.play('iceCrack', { intensity: 0.4, volume: 0.6 });
    ui.toast('It slipped. Hold on until the foot is up.', { duration: 2.6, tone: 'warn' });
    this._hurt(CLIMB9.slipHurt, 'slip');
    this.cold = Math.max(0, this.cold - COLD9.slipCold);
    this._face('pain', 0.7);
    this._tomSay('Hold on!', 1.4);
  }

  _overStart() {
    const { ui, audio } = this.game;
    this._phase('over');
    this._cinema(true);
    ui.hideMash();
    audio.play('objective');
    for (const s of ['L', 'R']) {
      this.hero.setHandTarget?.(s, null, { blend: 0.12 });
      this.hero.setFootTarget?.(s, null, { blend: 0.12 });
    }
    this.hero.playOnce('climbOut', { fade: 0.12 });
    const wx = this._hold("hand", "L", S.top - 0.05, _v).x + 0.035; // the edge the hands are on
    this._over = { o: new THREE.Vector3(wx - 0.35, S.top, S.climbZ), from: this.pos.clone() };
    this._face('effort', 0.8);
    this._view.fresh = true;
  }

  _updateOver(dt, prev) {
    const t = this._t;
    const O = this._over.o;
    climbOutOrigin(Math.min(t, 1.7), _v);
    _a.set(O.x + _v.z, O.y + _v.y, O.z - _v.x);
    // (the first tenth of a second eases from where the climb left the body)
    this.pos.lerpVectors(this._over.from, _a, smoothstep(0, 0.2, t));
    this._place(null);
    if (crossed(prev, t, 0.5)) this.game.audio.play('iceChunk', { intensity: 0.4, volume: 0.6 });
    if (crossed(prev, t, 2.0)) this._face('relief', 0.6);
    if (t >= 3.0) {
      // on the top: up, the pistol from the belt, the last cartridge
      this.pos.y = S.top;
      this.pistol.group.visible = true;
      this._held = true;
      // on the top: the pistol (loaded in the boat) from the belt, and up with it
      this._aimStart('fire1');
    }
  }

  // ------------------------------------------------------------------------------------------- the search

  /** The one flare was seen: the helicopter, heard out over the sea, turns in. */
  _comeIn() {
    this._startSearch();
    this._flySearch(0.01);
    this._search.hit = true;
    this._seenStart();
  }

  _startSearch() {
    this._search = { t: 0, bearing: SEARCH9.from, hit: false, pos: new THREE.Vector3() };
    this.set.heli.setRotor(1);
    this.set.heli.setLight(1);
    this.game.audio.startLoop('engine', { volume: 0.2, fade: 1 });
  }

  _flySearch(dt) {
    const S9 = this._search;
    if (this._hover) return;
    S9.t += dt;
    const k = clamp(S9.t / SEARCH9.seconds, 0, 1.4);
    S9.bearing = lerp(SEARCH9.from, SEARCH9.to, k);
    const b = S9.bearing * D2R;
    const H = this.set.heli;
    const range = SEARCH9.range * (1 + 0.4 * Math.max(0, k - 1));
    S9.pos.set(this.pos.x + Math.sin(b) * range, SEARCH9.height, this.pos.z + Math.cos(b) * range);
    H.group.position.copy(S9.pos);
    // flying along its line, the nose toward decreasing bearing
    const tb = b - 0.05;
    const nx = Math.sin(tb) - Math.sin(b);
    const nz = Math.cos(tb) - Math.cos(b);
    H.group.rotation.set(0, Math.atan2(-nz, nx), 0.08);
    H.aimLight(_v.set(S9.pos.x + 40 * Math.sin(this._clock * 0.7), 0, S9.pos.z + 40 * Math.cos(this._clock * 0.5)));
    if (this.phase === 'track' && S9.t > SEARCH9.seconds) {
      this._phase('missed');
      this._wardSay(LINES9.missed, 2.6, true);
    }
  }

  _updateMissed() {
    this._place('idle');
    this.game.audio.setLoopVolume('engine', Math.max(0, 0.4 - this._t * 0.1), 0.3);
    if (this._t > 3.5) {
      this._lost = 'missed';
      this._die();
    }
  }

  // ------------------------------------------------------------------------------------------- the rescue

  /** A hover with the door's sill at `door` (world), the door facing `out`. */
  _hoverAt(door, out) {
    const yaw = Math.atan2(out.x, out.z); // the heli's +Z (the door) along out
    const d = new THREE.Vector3(0, 0, 1.0).applyAxisAngle(UP, yaw);
    return { pos: new THREE.Vector3(door.x - d.x, door.y, door.z - d.z), yaw, outDir: out.clone().normalize() };
  }

  _seenStart() {
    const H = this.set.heli;
    this._setBeat('seen');
    this._phase('seen');
    this._cinema(true);
    this.game.audio.setLoopVolume('engine', 0.6, 2);
    // first over the boat, its door toward the ice (its body out over the sea)
    // (the wire comes down to where the crewman will stand, 0.45 aft of where Tom stands up for him)
    const land = this.set.boatPoint(_a.copy(CREW_AT).setY(this.set.floor), new THREE.Vector3());
    const out = new THREE.Vector3(1, 0, 0);
    this._hoverT = this._hoverAt(land.clone().addScaledVector(out, -0.35).add(_b.set(0, TOM9.doorUp, 0)), out);
    this._hoverT.boat = land;
    this._hover = this._hoverT;
    this._from = { pos: H.group.position.clone(), yaw: H.group.rotation.y };
    this._view.fresh = true;
  }

  _updateSeen(dt, prev) {
    const t = this._t;
    const H = this.set.heli;
    const V = this._hoverT;
    const u = ease(clamp((t - 1.5) / 7.5, 0, 1));
    H.group.position.lerpVectors(this._from.pos, V.pos, u);
    H.group.position.y = lerp(this._from.pos.y, V.pos.y, u) + 18 * Math.sin(Math.PI * u) * (1 - u);
    let dy = V.yaw - this._from.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    H.group.rotation.set(0, this._from.yaw + dy * ease(clamp((t - 1) / 6, 0, 1)), 0.12 * Math.sin(Math.PI * u));
    _v.copy(this.pos).add(_a.set(0, 1, 0));
    _v.x += (1 - smoothstep(0, 1.6, t)) * 40;
    H.setLight(0.6 - 0.45 * smoothstep(3, 6, t)); // it finds them, then is turned down (from behind Ward its beam whited out the frame)
    H.aimLight(_v);
    this._wash(dt, u);
    this.hero.setLookTarget?.(H.group.position);
    this.tom.setLookTarget?.(H.group.position);
    this._place('idle');
    this._face('fear', 0.4);
    if (t >= 10.5) {
      this.hero.setLookTarget?.(null);
      this._tomStart();
    }
  }

  _wash(dt, k) {
    if (!(dt > 0) || k < 0.3) return;
    const H = this.set.heli.group.position;
    const set = this.set;
    this._washAcc = (this._washAcc || 0) + 10 * k * dt * 6;
    while (this._washAcc >= 1) {
      this._washAcc -= 1;
      const a = Math.random() * Math.PI * 2;
      const r = 3 + Math.random() * 9;
      const x = H.x + Math.cos(a) * r;
      const z = H.z + Math.sin(a) * r;
      const gy = set.groundAt(x, z);
      const y = gy > -Infinity ? gy + 0.1 : set.getHeightAt(x, z) + 0.1;
      set.spray.mist(x, y, z, 0.5 + Math.random() * 0.6, 0.16, 1.6, [Math.cos(a) * 4, 0.6, Math.sin(a) * 4]);
      if (gy === -Infinity && Math.random() < 0.4) set.foam.add({ x, z, kind: 'patch', length: 1.5, width: 0.6, grow: 2.4, life: 1.6, fadeIn: 0.05, alpha: 0.6, angle: a });
    }
  }

  _holdHover(dt, V, extra = 0) {
    const H = this.set.heli;
    const t = this._clock;
    H.group.position.copy(V.pos);
    H.group.position.y += 0.15 * Math.sin(t * 0.9) + (this._lift || 0);
    H.group.rotation.set(0, V.yaw, 0.03 * Math.sin(t * 0.7));
    H.group.updateMatrixWorld(true);
    this._wash(dt, 1);
    void extra;
  }

  _tomStart() {
    this._setBeat('tom');
    this._phase('tom');
    this.crew.group.visible = true;
    this.crew.play('idle', { fade: 0 });
    this.crew.setArmPose?.(null, { blend: 0 });
    this.wire.visible = true;
    this._view.fresh = true;
  }

  /** The winch arm over the door (world). */
  _winch(out = new THREE.Vector3()) {
    this.set.heli.door.getWorldPosition(out);
    out.addScaledVector(this._hoverT.outDir, 0.35);
    out.y += 1.95; // the winch on its arm over the door: at the top of the wire his feet come level with the sill
    return out;
  }

  _wireTo(hook) {
    this._winch(_a);
    const len = Math.max(0.05, _a.distanceTo(hook));
    this.wire.position.lerpVectors(_a, hook, 0.5);
    this.wire.scale.set(1, len, 1);
    this.wire.quaternion.setFromUnitVectors(UP, _b.subVectors(_a, hook).normalize());
  }

  /**
   * Tom's rescue. The crewman rides the wire in a harness hooked at his chest (he stands in it, so there is no change of
   * pose when he lands), comes down into the boat 0.45 m from where Tom stands up for him, and they take each other's
   * right hand. Then he lifts the boy up on to his shoulders (liftChild / mountShoulders: the pair is made to meet), takes
   * his shins, and the wire hauls the two of them up to the door.
   */
  _updateTom(dt, prev) {
    const t = this._t;
    const V = this._hoverT;
    this._holdHover(dt, V);
    this.set.heli.aimLight(_a.copy(V.boat));
    this.set.heli.setLight(0); // (out over the boat: it is day now, and from the ice above its beam would fill the picture)
    this._place('idle');
    const crew = this.crew;
    const CHEST = 1.32; // the harness ring over his feet
    const floorY = this.set.boatPoint(_a.copy(CREW_AT).setY(this.set.floor), _c).y;
    const land = _c.clone();
    const winch = this._winch(new THREE.Vector3());
    const top = winch.y - 0.5 - CHEST; // his feet with the ring just under the winch arm
    const T_LAND = 0.4 + TOM9.down;
    const T_HANDS = T_LAND + 0.5;
    const T_LIFT = T_HANDS + 1.8;
    const T_UP = T_LIFT + 1.7;
    const T_IN = T_UP + TOM9.up;
    // where his feet are: down the wire, in the boat, up the wire, in at the door
    let feetY;
    if (t < T_LAND) feetY = lerp(top, floorY, ease(clamp((t - 0.4) / TOM9.down, 0, 1)));
    else if (t < T_UP) feetY = floorY;
    else feetY = lerp(floorY, top, ease(clamp((t - T_UP) / TOM9.up, 0, 1)));
    crew.group.position.set(land.x, feetY, land.z);
    if (t >= T_IN) crew.group.position.addScaledVector(V.outDir, -0.35 * ease(clamp((t - T_IN) / 1.0, 0, 1)));
    crew.group.rotation.set(0, this.set.boatHeading(Math.PI), 0); // facing aft, to Tom
    // the wire to the ring at his chest; his left hand on it over the ring
    const ring = _d.set(crew.group.position.x, crew.group.position.y + CHEST, crew.group.position.z);
    this._wireTo(ring);
    if (t < T_HANDS || t >= T_UP) crew.setHandTarget?.('L', _b.copy(ring).add(_a.set(0, 0.35, 0)), { blend: 0.3, grip: 1 });
    else crew.setHandTarget?.('L', null, { blend: 0.4 });
    crew.setLookTarget?.(this.tom.getBonePosition('head', _b));
    // Tom: up on his feet for him, then hand to hand
    if (t >= T_LAND - 1.2 && this._tomIn === 'boat') {
      this._tomIn = 'reach';
      this.tom.play('idle', { fade: 0.9 });
    }
    if (t >= T_HANDS && t < T_LIFT) {
      this.tom.getBonePosition('head', _a);
      crew.getBonePosition('chest', _b);
      const meet = _c.lerpVectors(_a, _b, 0.5);
      meet.y = _a.y + 0.05;
      const g = 0.2 + 0.8 * smoothstep(T_HANDS + 0.6, T_HANDS + 0.9, t);
      crew.setHandTarget?.('R', meet, { blend: 0.45, grip: g });
      this.tom.setHandTarget?.('R', meet, { blend: 0.45, grip: g });
      this.tom.setExpression?.('fear', 0.7);
    }
    if (crossed(prev, t, T_LIFT)) {
      // up on to his shoulders, the clips that meet: he takes the boy under the arms
      crew.setHandTarget?.('R', null, { blend: 0.25 });
      this.tom.setHandTarget?.('R', null, { blend: 0.25 });
      crew.playOnce('liftChild', { fade: 0.25 });
      this.tom.playOnce('mountShoulders', { fade: 0.25 });
      this._tomIn = 'mount';
      this._mountT = 0;
    }
    if (this._tomIn === 'mount') {
      this._mountT += dt;
      if (this._mountT >= 1.6) {
        crew.setArmPose?.('carryShoulders', { blend: 0 });
        crew.play('idle', { fade: 0 });
        this.tom.play('rideShoulders', { fade: 0 });
        this._tomIn = 'held';
      }
    }
    if (crossed(prev, t, T_LAND + 0.3)) {
      this._say(LINES9.boyFirst, 2.6, true, CREW9);
      crew.setTalking?.(true);
      this._after(2.2, () => crew.setTalking?.(false));
    }
    if (crossed(prev, t, T_LIFT - 0.2)) this._wardSay(LINES9.goOn, 2.4);
    this.hero.setLookTarget?.(crew.group.position);
    if (crossed(prev, t, T_IN)) {
      // at the sill: the boy is handed in off his shoulders, and he steps in after him
      this._tomIn = 'cabin';
      crew.setArmPose?.(null, { blend: 0.3 });
    }
    if (t >= T_IN + 1.0) {
      // he stays at the door, kneeling, for Ward: seen there through the ladder climb
      crew.play('kneelReach', { fade: 0.4 });
      this._crewAtDoor = true;
      crew.setHandTarget?.('L', null, { blend: 0 });
      crew.setLookTarget?.(null);
      this.wire.visible = false;
      this._moveStart();
    }
  }

  _moveStart() {
    this._setBeat('ladder');
    this._phase('move');
    // the hover over Ward: the ladder a little in front of him, on the ice
    this.heading = Math.PI / 2;
    const f = this._fwd(new THREE.Vector3());
    const ladderAt = this.pos.clone().addScaledVector(f, 0.75);
    const ice = this._iceY(this.pos.x, this.pos.z);
    const sillY = ice + 2.05 + (0.25 + CATCH_RUNG * RUNG);
    const out = f.clone().negate();
    const door = ladderAt.clone().addScaledVector(out, -0.04);
    door.y = sillY;
    this._hoverW = this._hoverAt(door, out);
    this._hoverW.ladderAt = ladderAt;
    this._from = { pos: this.set.heli.group.position.clone(), yaw: this.set.heli.group.rotation.y };
    this._view.fresh = true;
  }

  _updateMove(dt) {
    const t = this._t;
    const H = this.set.heli;
    const V = this._hoverW;
    const u = ease(clamp(t / 3, 0, 1));
    H.group.position.lerpVectors(this._from.pos, V.pos, u);
    let dy = V.yaw - this._from.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    H.group.rotation.set(0, this._from.yaw + dy * u, 0.03 * Math.sin(this._clock * 0.7));
    H.group.updateMatrixWorld(true);
    H.ladder.length = LADDER9.length * smoothstep(2.5, 4.5, t);
    H.ladder.sway.set(0, 0, 0);
    this._hover = V;
    this._wash(dt, 1);
    this._place('idle');
    this.hero.setLookTarget?.(H.group.position);
    if (t >= 5) {
      this.hero.setLookTarget?.(null);
      this._phase('catch');
      this._cinema(false);
      this._hand(true);
      this._refreshObjectives();
      this._view.fresh = true;
    }
  }

  _swayLadder(dt, extra = 0) {
    const H = this.set.heli;
    const V = this._hoverW;
    const side = _v.set(V.outDir.z, 0, -V.outDir.x);
    const t = this._clock;
    const s = Math.sin((2 * Math.PI * t) / LADDER9.period);
    const amp = this.phase === 'catch' ? LADDER9.swing : 0.25;
    H.ladder.sway.copy(side).multiplyScalar(amp * s + extra * Math.sin(t * 9)).addScaledVector(V.outDir, 0.15 * Math.cos(t * 1.3));
    this._holdHover(dt, V);
    H.aimLight(_a.set(this._hips.x, Math.max(0, this._hips.y - 1), this._hips.z));
  }

  _updateCatch(dt) {
    const { input, ui } = this.game;
    this._swayLadder(dt);
    const H = this.set.heli;
    const V = this._hoverW;
    const ptr = input.pointer;
    const rung = H.ladder.rung(CATCH_RUNG, new THREE.Vector3());
    this.heading = Math.atan2(-V.outDir.x, -V.outDir.z);
    this._place('wireReach', 0.4);
    let best = null;
    let bd = Infinity;
    const side = _b.set(V.outDir.z, 0, -V.outDir.x);
    const base = H.ladder.rung(CATCH_RUNG, _c).sub(H.ladder.sway.clone().multiplyScalar(Math.pow((0.25 + CATCH_RUNG * RUNG) / LADDER9.length, 1.35)));
    for (let i = -6; i <= 6; i++) {
      const p = base.clone().addScaledVector(side, (i / 6) * LADDER9.swing * 0.95);
      const sp = this._project(p.x, p.y, p.z, { x: 0, y: 0, onScreen: false });
      const d = Math.hypot(sp.x - ptr.x, sp.y - ptr.y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    const wait = best || base;
    this.hero.setHandTarget?.('R', wait, { blend: 0.25, grip: ptr.down ? 0.5 : 0 });
    this.hero.setAct?.(ptr.down ? 1 : 0.4);
    const rs = this._project(rung.x, rung.y, rung.z, { x: 0, y: 0, onScreen: false });
    this._cursorState = ptr.down ? 'grip' : 'open';
    ui.setSpots([{ x: rs.x, y: rs.y, state: 'far' }]);
    this._strip('The ladder', 0, [{ key: 'Mouse', state: ptr.down ? 'hold' : 'next' }], HINTS9.catch);
    const close = Math.hypot(rs.x - ptr.x, rs.y - ptr.y) < LADDER9.catchPx || input.isDown('interact');
    if ((ptr.down || input.isDown('interact')) && close && rung.distanceTo(wait) < LADDER9.catchM) this._caughtStart();
  }

  _caughtStart() {
    const { ui, audio } = this.game;
    this._phase('caught');
    this._cinema(true);
    ui.setSpots(null);
    audio.play('objective');
    this._climbL = { n: 0, p: 0, lurch: -1, next: LADDER9.lurchEvery, warned: false, slip: 0, clung: false, wait: false };
    this._lift = 0;
    this._view.fresh = true;
  }

  /** Ward on the ladder: hands on rung i (+ the pull's progress), feet five rungs under, the body behind the ropes. */
  _onLadder(handRung, p) {
    const H = this.set.heli;
    const V = this._hoverW;
    this.heading = Math.atan2(-V.outDir.x, -V.outDir.z);
    const left = this._left(_c);
    const lift = smoothstep(0.0, 0.4, p);
    const r0 = H.ladder.rung(handRung, new THREE.Vector3());
    const r1 = H.ladder.rung(handRung - PER_PULL, new THREE.Vector3());
    const hands = new THREE.Vector3().lerpVectors(r0, r1, smoothstep(0.3, 0.85, p));
    this.pos.copy(hands).addScaledVector(V.outDir, 0.3);
    this.pos.y = hands.y - 1.55 - 0.03;
    // each pull: one hand up, the body up, one foot up (they take turns)
    const lead = this._climbL.n % 2 === 0 ? 'L' : 'R';
    const trail = lead === 'L' ? 'R' : 'L';
    const sx = (s) => (s === 'L' ? 0.2 : -0.2);
    const leadP = new THREE.Vector3().lerpVectors(r0, r1, lift).addScaledVector(V.outDir, 0.08 * Math.sin(Math.PI * lift)).addScaledVector(left, sx(lead));
    const trailP = new THREE.Vector3().copy(r0).lerp(r1, smoothstep(0.85, 1, p)).addScaledVector(left, sx(trail));
    this.hero.setHandTarget?.(lead, leadP, { blend: 0.15, grip: 1 - 0.8 * Math.sin(Math.PI * lift) });
    this.hero.setHandTarget?.(trail, trailP, { blend: 0.15, grip: 1 });
    const fLead = smoothstep(0.6, 0.85, p);
    const fTrail = smoothstep(0.85, 1, p);
    const foot = (s, k, rungOff) => {
      const a = H.ladder.rung(handRung + rungOff, new THREE.Vector3());
      const b = H.ladder.rung(handRung + rungOff - PER_PULL, new THREE.Vector3());
      return a.lerp(b, k).addScaledVector(V.outDir, 0.14 + 0.08 * Math.sin(Math.PI * k)).addScaledVector(left, s === 'L' ? 0.13 : -0.13).add(_d.set(0, 0.085, 0));
    };
    this.hero.setFootTarget?.(lead, foot(lead, fLead, lead === 'L' ? 4 : 5), { blend: 0.2 });
    this.hero.setFootTarget?.(trail, foot(trail, fTrail, trail === 'L' ? 4 : 5), { blend: 0.2 });
    this._place('ladder', 0.3);
  }

  _updateCaught(dt, prev) {
    const t = this._t;
    this._lift = 1.7 * ease(clamp((t - 0.5) / 1.6, 0, 1));
    this._swayLadder(dt);
    this._onLadder(CATCH_RUNG, 0);
    this._face('fear', 0.5);
    if (crossed(prev, t, 0.6)) this.game.audio.play('creak', { intensity: 0.6, volume: 0.6 });
    if (t >= 2.6) {
      this._phase('ladder');
      this._cinema(false);
      this._hand(true);
      this._refreshObjectives();
      this._view.fresh = true;
    }
  }

  _updateLadder(dt) {
    const { input, ui, audio } = this.game;
    const C = this._climbL;
    const ptr = input.pointer;
    const shift = input.isDown('brace');
    C.next -= dt;
    let extra = 0;
    if (C.lurch < 0 && C.next <= LADDER9.warn && !C.warned) {
      C.warned = true;
      C.clung = false;
      ui.toast('It lurches: HOLD SHIFT', { duration: 1.6, tone: 'warn' });
      audio.play('groan', { intensity: 0.5, volume: 0.6 });
    }
    if (C.lurch < 0 && C.next <= 0) {
      C.lurch = 0;
      C.pAt = C.p;
    }
    if (C.lurch >= 0) {
      C.lurch += dt;
      extra = 0.7 * Math.sin((Math.PI * C.lurch) / LADDER9.lurch);
      if (shift) C.clung = true;
      if (C.lurch >= LADDER9.lurch) {
        if (!C.clung || C.p > C.pAt + 0.25) this._ladderSlip();
        C.lurch = -1;
        C.warned = false;
        C.next = LADDER9.lurchEvery;
      }
    }
    this._swayLadder(dt, extra);
    if (C.wait && !ptr.down) C.wait = false;
    if (C.slip > 0) C.slip -= dt;
    else if (C.wait) C.p = 0;
    else if (ptr.down && !(C.lurch >= 0 && shift)) C.p = Math.max(C.p, clamp(this._drag / LADDER9.strokePx, 0, 1));
    else if (!ptr.down) C.p = Math.max(0, C.p - dt * 1.2);
    if (input.wasPressed('forward') && C.lurch < 0) C.p = Math.min(1, C.p + 0.34);
    if (C.p >= 1) {
      C.n++;
      C.p = 0;
      C.wait = ptr.down;
      this._drag = 0;
      audio.play('creak', { intensity: 0.3, volume: 0.4 });
    }
    const rung = CATCH_RUNG - C.n * PER_PULL;
    this._onLadder(rung, C.p);
    this.hero.setAct?.(shift ? 1 : 0.15);
    this._face(C.lurch >= 0 ? 'fear' : 'effort', 0.5);
    this._cursorState = ptr.down ? 'grip' : 'open';
    const total = (CATCH_RUNG - TOP_RUNG) / PER_PULL;
    const alarm = C.warned || C.lurch >= 0;
    this._strip(alarm ? 'HOLD ON' : 'Climb', (C.n + C.p) / total, [{ key: 'Mouse', state: ptr.down ? 'hold' : 'next' }, { key: 'Shift', state: alarm ? 'next' : 'idle' }], alarm ? HINTS9.lurch : HINTS9.climbL);
    if (rung <= TOP_RUNG) this._reachStart();
  }

  _ladderSlip() {
    const C = this._climbL;
    const { ui, audio } = this.game;
    this._slipsN++;
    C.n = Math.max(0, C.n - Math.ceil(LADDER9.slip / PER_PULL));
    C.p = 0;
    C.slip = 0.6;
    this._hurt(LADDER9.slipHurt, 'slip');
    audio.play('impact', { intensity: 0.4, volume: 0.6 });
    ui.toast('Thrown off the rungs: down two', { duration: 2.4, tone: 'warn' });
    this._wardSay(LINES9.hold, 1.8, true);
  }

  // ------------------------------------------------------------------------------------------- the hand

  /** The crewman kneeling at the sill (world placement from the machine's frame), his right shoulder over its edge. */
  _placeCrewAtDoor() {
    const H = this.set.heli.group;
    H.updateMatrixWorld(true);
    this.crew.group.position.set(0.38, 0, 1.0).applyMatrix4(H.matrixWorld);
    this.crew.group.rotation.set(0, H.rotation.y, 0);
  }

  _reachStart() {
    this._setBeat('hand');
    this._phase('reach');
    this.crew.group.visible = true;
    this.crew.play('kneelReach', { fade: 0 });
    this._placeCrewAtDoor();
    this._handT = 0;
    this._say(LINES9.hand, 2.4, true, CREW9);
    this.crew.setTalking?.(true);
    this._after(2.2, () => this.crew.setTalking?.(false));
    this.game.ui.hideMash();
    this._refreshObjectives();
    this._view.fresh = true;
  }

  _meet(out = new THREE.Vector3()) {
    const H = this.set.heli;
    H.door.getWorldPosition(out);
    const V = this._hoverW;
    const right = _c.set(V.outDir.z, 0, -V.outDir.x); // the machine's nose side: Ward's right
    out.addScaledVector(V.outDir, 0.22).addScaledVector(right, 0.2);
    out.y -= 0.42;
    return out;
  }

  _updateReach(dt) {
    const { input, ui, audio } = this.game;
    this._swayLadder(dt);
    this._placeCrewAtDoor();
    this._onLadder(TOP_RUNG, 0);
    this._handT += dt;
    const ph = (this._handT % HAND9.period) / HAND9.period;
    const gap = 0.5 + 0.5 * Math.cos(2 * Math.PI * ph);
    const M = this._meet(new THREE.Vector3());
    this.crew.setAct?.(1 - 0.6 * gap);
    this.crew.setHandTarget?.('R', _a.copy(M).add(_b.set(0, 0.06 + 0.25 * gap, 0)), { blend: 0.3, grip: 0.2 });
    this.hero.setHandTarget?.('R', _a.copy(M).add(_b.set(0, -0.12 - 0.12 * gap, 0)).addScaledVector(this._hoverW.outDir, 0.05), { blend: 0.3, grip: 0.1 });
    this._face('fear', 0.6);
    const ptr = input.pointer;
    const sp = this._project(M.x, M.y, M.z, { x: 0, y: 0, onScreen: false });
    const near = Math.abs(ph - 0.5) * HAND9.period;
    ui.setRing(sp, clamp(near / (HAND9.period / 2), 0, 1), { label: 'Reach', state: near < HAND9.window ? 'go' : undefined });
    this._cursorState = ptr.down ? 'grip' : 'open';
    const lunge = (ptr.down && this._push >= HAND9.lungePx) || input.wasPressed('forward');
    if (lunge) {
      this._push = -1e9; // one lunge a press
      if (near < HAND9.window) {
        ui.setRing(null);
        this._claspStart();
      } else {
        this._hurt(HAND9.missHurt, 'miss');
        this._slipsN++;
        audio.play('impact', { intensity: 0.25, volume: 0.4 });
        ui.toast(near > HAND9.period / 4 ? 'Too far: wait for the ring to close' : 'Nearly: when the ring closes', { duration: 2, tone: 'warn' });
      }
    }
  }

  _claspStart() {
    this._setBeat('lifted');
    this._phase('clasp');
    this._cinema(true);
    this.game.audio.play('objective');
    this._clasp = { M: this._meet(new THREE.Vector3()), o: null };
    this._view.fresh = true;
  }

  _updateClasp(dt, prev) {
    const t = this._t;
    const C = this._clasp;
    const H = this.set.heli;
    const V = this._hoverW;
    this._swayLadder(dt);
    this._placeCrewAtDoor();
    // hand to hand: both palms on the meeting point; he hauls, Ward comes up the last of the ladder with it
    const up = 0.85 * ease(clamp((t - 0.5) / 1.3, 0, 1));
    const M = this._meet(C.M).add(_a.set(0, up, 0));
    if (t < 2.0) {
      this.crew.setHandTarget?.('R', M, { blend: 0.15, grip: 1 });
      this.hero.setHandTarget?.('R', M, { blend: 0.15, grip: 1 });
      this._onLadder(TOP_RUNG, 0);
      this.pos.y += up;
      this.hero.setHandTarget?.('R', M, { blend: 0.15, grip: 1 });
      this.hero.setHandTarget?.('L', null, { blend: 0.4 });
      this._place('ladder');
      this.crew.setAct?.(1);
    }
    if (crossed(prev, t, 0.3)) {
      this._say(LINES9.gotYou, 2, true, CREW9);
      this.crew.setTalking?.(true);
    }
    if (crossed(prev, t, 2.0)) {
      this.crew.setTalking?.(false);
      this.crew.setHandTarget?.('R', null, { blend: 0.3 });
      this.crew.playOnce('kneelHaul', { fade: 0.2 }); // sitting back as Ward comes over the sill
      for (const s of ['L', 'R']) {
        this.hero.setHandTarget?.(s, null, { blend: 0.12 });
        this.hero.setFootTarget?.(s, null, { blend: 0.12 });
      }
      C.from = this.pos.clone();
      this.hero.playOnce('climbOut', { fade: 0.15 });
    }
    if (t >= 2.0) {
      climbOutOrigin(Math.min(t - 2.0, 1.7), _v);
      const fwd = _b.copy(V.outDir).negate();
      const left = this._left(_c, Math.atan2(fwd.x, fwd.z));
      H.door.getWorldPosition(_d);
      const o = _d.addScaledVector(V.outDir, -0.35);
      _a.copy(o).addScaledVector(left, _v.x).addScaledVector(fwd, _v.z);
      _a.y = o.y + _v.y;
      this.pos.lerpVectors(C.from, _a, smoothstep(0, 0.2, t - 2.0));
      this._place(null);
    }
    this._face(t < 2.4 ? 'effort' : 'relief', 0.7);
    if (t >= 4.4) this._liftedStart();
  }

  _liftedStart() {
    this._crewAtDoor = false;
    this._phase('lifted');
    this.hero.play('duckBoat', { fade: 0.9 });
    this.hero.setAct?.(0);
    this.crew.play('talk', { fade: 0.9 });
    this._ride = { y0: this.set.heli.group.position.clone() };
    this._view.fresh = true;
  }

  _updateLifted(dt, prev) {
    const t = this._t;
    const H = this.set.heli;
    const V = this._hoverW;
    const u = ease(clamp(t / 14, 0, 1));
    H.group.position.copy(this._ride.y0).addScaledVector(V.outDir, -u * 70);
    H.group.position.y = this._ride.y0.y + u * 45;
    H.group.rotation.set(0, V.yaw + u * 0.4, 0.05 * Math.sin(t * 0.6) + 0.08 * u);
    H.ladder.length = Math.max(0, LADDER9.length * (1 - t / 3));
    H.ladder.sway.set(0, 0, 0);
    H.aimLight(_a.set(H.group.position.x, 0, H.group.position.z));
    H.setLight(0);
    H.group.updateMatrixWorld(true);
    if (this.phase === 'credits') return;
    // Ward sits on the cabin floor by the door; Tom beside him; the crewman with them
    this.pos.copy(_a.set(-0.5, 0, 0.35).applyMatrix4(H.group.matrixWorld));
    this.heading = H.group.rotation.y + Math.PI / 2 + 0.5;
    this._place(null);
    this.crew.group.position.copy(_a.set(0.45, 0, 0.72).applyMatrix4(H.group.matrixWorld));
    this.crew.group.rotation.set(0, H.group.rotation.y - Math.PI / 2 - 0.5, 0);
    this.tom.group.visible = true;
    this.game.audio.setLoopVolume('engine', 0.7, 1);
    if (crossed(prev, t, 4.5)) {
      this._say(LINES9.message, 8, true, CREW9);
      this.crew.setTalking?.(true);
    }
    if (crossed(prev, t, 12.0)) this.crew.setTalking?.(false);
    if (crossed(prev, t, 13.2)) {
      this._tomSay(LINES9.tomBoat, 3);
      this.tom.setExpression?.('relief', 0.6);
    }
    if (crossed(prev, t, 14.6)) this._face('relief', 0.9);
    if (getFlag('photo')) {
      this.photo.visible = t > 8;
      if (t > 8) this.hero.setHandTarget?.('R', this._local(-0.05, 0.62, 0.3, _b), { blend: 0.8, grip: 0.7 });
    }
    if (t >= 17.5 && !this._ending) {
      this._ending = true;
      this._credits();
    }
  }

  // ------------------------------------------------------------------------------------------- the end

  async _credits() {
    const { ui, audio } = this.game;
    this.phase = 'credits';
    audio.stopLoop('engine', { fade: 3 });
    audio.stopMusic({ fade: 4 });
    await ui.fade(1, 2.5);
    if (this._disposed) return;
    ui.showHUD(false);
    ui.clearSubtitle();
    await this._wait(0.8);
    if (this._disposed) return;
    await ui.showCard({ title: fill(LINES9.last), duration: 6, position: 'center' });
    if (this._disposed) return;
    audio.play('levelComplete');
    await ui.showCard({ title: GAME.title, subtitle: 'The End', duration: 5, position: 'center' });
    for (const c of CREDITS9) {
      if (this._disposed) return;
      await ui.showCard({ kicker: fill(c.kicker), title: fill(c.title), subtitle: fill(c.subtitle), duration: 4, position: 'center' });
    }
    if (this._disposed) return;
    this._complete();
  }

  _complete() {
    const { ui } = this.game;
    this.phase = 'complete';
    ui.setLetterbox(false, 0);
    recordPart(5, 9, { time: this.time, damage: this.health.taken, cleanTasks: Math.max(0, 4 - Math.min(4, this._slipsN)), tasks: 4 });
    const totals = getTotals();
    const time = totals.reduce((s, c) => s + c.time, 0);
    const damage = totals.reduce((s, c) => s + c.damage, 0);
    const clean = totals.reduce((s, c) => s + c.cleanTasks, 0);
    const tasks = totals.reduce((s, c) => s + c.tasks, 0);
    const mmss = (secs) => `${Math.floor(secs / 60)}:${String(Math.round(secs) % 60).padStart(2, '0')}`;
    const stats = totals.map((c) => ({ label: `${CHAPTERS[c.chapter - 1]?.title || 'Chapter ' + c.chapter}`, value: mmss(c.time) }));
    stats.push({ label: 'The whole crossing', value: mmss(time) });
    stats.push({ label: 'Damage taken', value: String(Math.round(damage)) });
    stats.push({ label: 'Tasks done cleanly', value: `${clean} of ${tasks}` });
    this.game.audio.play('levelComplete');
    ui.showLevelComplete({
      chapter: 'The End',
      title: GAME.title,
      hero: fill('{full}'),
      stats,
      nextTitle: null,
      onReplay: () => this.onRestart?.(null),
      onMenu: () => this.onQuit?.(),
    });
  }

  // ------------------------------------------------------------------------------------------- props each frame

  _placeProps() {
    if (this._held && this.phase !== 'credits') {
      this.hero.getBonePosition('handR', _a);
      let dir;
      if (this.phase === 'aim' || this.phase === 'track' || (this.phase === 'flare' && this._t < 1.4)) dir = this._dir(this._aim.shown.yaw, this._aim.shown.pitch, _b);
      else if (this.phase === 'load' || this.phase === 'drop') dir = this._fwd(_b).addScaledVector(this._left(_c), 0.55).add(_d.set(0, -0.35, 0)).normalize();
      else dir = this._fwd(_b).add(_d.set(0, -1.6, 0)).normalize();
      const up = _c.set(0, 1, 0);
      if (Math.abs(dir.y) > 0.95) up.copy(this._fwd(_d));
      _m.lookAt(_v.set(0, 0, 0), dir.clone().negate(), up);
      _q.setFromRotationMatrix(_m);
      this.pistol.group.quaternion.copy(_q);
      this.pistol.group.position.copy(_a).addScaledVector(_c.set(0, 1, 0).applyQuaternion(_q), -0.01);
    }
    if (this.phase === 'load' && this._loadC && this._loadC.group.visible) {
      this.hero.getBonePosition('handL', _a);
      const L = this._load;
      if (L.step === 'seat' && L.s > 0.6) {
        this.pistol.breech.getWorldPosition(_b);
        this.pistol.hinge.getWorldQuaternion(_q);
        const axis = _c.set(0, 0, 1).applyQuaternion(_q);
        const k = (L.s - 0.6) / 0.4;
        this._loadC.group.position.copy(_b).addScaledVector(axis, 0.035 - 0.08 * (1 - k)).lerp(_a, 1 - k);
        this._loadC.group.quaternion.copy(_q);
      } else {
        this._loadC.group.position.copy(_a).add(_b.set(0, 0.03, 0));
        this._loadC.group.quaternion.setFromAxisAngle(UP, this.heading);
      }
    }
  }

  _updateCursor() {
    const { input, ui } = this.game;
    if (!this._handOn || this.phase === 'aim' || this.phase === 'track') return;
    const p = input.pointer;
    if (!p.inside) {
      ui.setCursor(null);
      return;
    }
    ui.setCursor(p, { state: this._cursorState || 'open' });
  }

  // ------------------------------------------------------------------------------------------- the camera

  _placeCamera(dt) {
    const V = this._view;
    const cam = this.camera;
    if (!this._shot(_cp, _cl)) return;
    if (V.fresh || !(dt > 0)) {
      V.pos.copy(_cp);
      V.look.copy(_cl);
      V.fresh = false;
    } else {
      const k = 1 - Math.exp(-V.lambda * dt);
      V.pos.lerp(_cp, k);
      V.look.lerp(_cl, k);
    }
    const sea = this.set.getHeightAt(V.pos.x, V.pos.z) + 0.3;
    const ice = this.set.groundAt(V.pos.x, V.pos.z) + 0.25;
    V.pos.y = Math.max(V.pos.y, sea, ice);
    cam.position.copy(V.pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(V.look);
    if (Math.abs(cam.fov - V.fov) > 0.01) {
      cam.fov = dt > 0 ? damp(cam.fov, V.fov, 4, dt) : V.fov;
      cam.updateProjectionMatrix();
    }
  }

  _shot(pos, look) {
    const V = this._view;
    const p = this.phase;
    const t = this._t;
    this.hero.getBonePosition('head', _a);
    V.lambda = 4;
    V.fov = 55;
    const boat = this.set.floater.object.position;
    if (p === 'intro') {
      if (t < 6.5) {
        // wide from the water: the boat small against the wall of ice, the berg rising behind, first light
        const u = ease(clamp(t / 6.5, 0, 1));
        pos.set(boat.x - 16 + 8 * u, 2.2 + 0.4 * u, boat.z - 10 + 4 * u);
        look.set(boat.x + 1.5, lerp(5, 1.4, u), boat.z + 0.5);
        V.lambda = 2;
        return true;
      }
      if (t < 12) {
        if (!V.c1) V.fresh = V.c1 = true;
        // over the gunwale, close: the red smeared along the ice at the waterline; Ward's face turning to it
        pos.set(boat.x - 2.9, 1.5, this.set.paint.z + 3.6);
        look.set(this.set.paint.x, this.set.paint.y - 0.2, this.set.paint.z);
        V.fov = 50;
        V.lambda = 1.5;
        return true;
      }
      if (!V.c2) V.fresh = V.c2 = true;
      // everyone in the boat, from just off her port side: Ward and Tom aft, the others huddled forward
      pos.copy(this.set.boatPoint(_c.set(-0.4, 1.7, -2.3), pos));
      look.copy(this.set.boatPoint(_c.set(0.1, 0.55, 0), look));
      V.fov = 56;
      return true;
    }
    if (p === 'rise' || p === 'locker' || p === 'take' || p === 'load' || p === 'drop' || p === 'thud' || (p === 'aim' && this._boat)) {
      if (p === 'load' || p === 'drop') {
        pos.copy(this._local(-0.12, 1.58, 1.05, pos)); // in front and above: both hands, the pistol, the cartridge apart
        look.copy(this._local(0.02, 1.1, 0.34, look));
        V.fov = 42;
        V.lambda = 6;
        return true;
      }
      if (p === 'aim') return this._aimShot(pos, look);
      // from in front of Ward and to his left, above the gunwale: his face, his hands on the lid
      pos.copy(this._local(1.3, 1.75, 1.5, pos));
      look.copy(_a).add(_b.set(0, -0.45, 0));
      V.fov = 52;
      return true;
    }
    if (p === 'aim' || p === 'track') return this._aimShot(pos, look);
    if (p === 'flare') {
      // wide from out on the water, low: Ward (and the boat, the ice) at the foot of the frame, the flare climbing
      // away over them, its red on everything
      pos.set(Math.min(this.pos.x, S.edgeX) - 9, this.pos.y + 1.1, this.pos.z + 5);
      _c.subVectors(this.set.flare.pos, this.pos);
      const len = Math.min(_c.length(), 14);
      look.copy(this.pos).add(_d.set(0, 1.2, 0)).addScaledVector(_c.normalize(), len * clamp(t / 3, 0.15, 0.45));
      V.fov = 62;
      V.lambda = 1.6;
      return true;
    }
    if (p === 'step' || p === 'climb') {
      // out over the water to the side, level with the climber: the wall, the boat at its foot, Tom looking up
      pos.set(S.edgeX - 3.0, Math.max(this.pos.y + 1.3, 1.6), S.climbZ + 2.6);
      look.set(S.edgeX - 0.1, this.pos.y + 1.3, S.climbZ - 0.3);
      V.fov = 58;
      return true;
    }
    if (p === 'over') {
      pos.set(S.edgeX + 2.4, S.top + 0.55, S.climbZ + 1.6);
      look.set(S.edgeX + 0.1, S.top + 0.25, S.climbZ - 0.2);
      V.lambda = 6;
      return true;
    }
    if (p === 'missed') {
      pos.copy(this._local(-0.6, 1.9, -3.2, pos));
      look.copy(this._search ? this._search.pos : this._local(0, 1.5, 10, look));
      return true;
    }
    if (p === 'seen') {
      const H = this.set.heli.group.position;
      // behind Ward on the far side from the machine, a little above: him in the foreground, it coming in beyond him
      _c.subVectors(H, _a).setY(0).normalize();
      pos.copy(_a).addScaledVector(_c, -4.5).add(_d.set(0, 1.7, 0)).addScaledVector(_b.set(-_c.z, 0, _c.x), 3.6);
      look.copy(_a).addScaledVector(_c, 8).add(_d.set(0, 0.3, 0)); // (down enough that the ice he stands on is in the frame)
      V.fov = 58;
      V.lambda = 2.5;
      return true;
    }
    if (p === 'tom') {
      const V2 = this._hoverT;
      if (t < 7.9) {
        // from the shelf's edge looking down into the boat: the crewman coming down, the two hands, the lift
        pos.set(S.edgeX + 0.9, S.top + 2.3, V2.boat.z + 4.6);
        look.copy(this.crew.group.position).add(_b.set(0, 1.2, 0));
        V.fov = 50;
      } else {
        if (!V.c4) V.fresh = V.c4 = true;
        // from out on the water, low: the two of them going up the wire into the rotor wash, the boat under them
        pos.copy(V2.boat).add(_b.set(-5.5, 1.4, 3.5));
        look.copy(this.crew.group.position).add(_b.set(0, 1.4, 0));
        V.fov = 55;
      }
      V.lambda = 3;
      return true;
    }
    if (p === 'move') {
      pos.copy(this._local(1.4, 1.1, -3.4, pos));
      look.copy(this.set.heli.group.position).lerp(_a, 0.3);
      V.fov = 60;
      V.lambda = 2.5;
      return true;
    }
    if (p === 'catch' || p === 'caught' || p === 'ladder' || p === 'reach') {
      const H = this.set.heli;
      const Vh = this._hoverW;
      const side = _b.set(Vh.outDir.z, 0, -Vh.outDir.x);
      if (p === 'catch' || p === 'caught') {
        pos.copy(this.pos).addScaledVector(Vh.outDir, 3.6).addScaledVector(side, -1.8); // (on the side away from the low sun: facing it the glow washed the frame out)
        pos.y = this.pos.y + 1.3;
        look.copy(_a).add(_c.set(0, 0.7, 0)).addScaledVector(Vh.outDir, -0.6);
        V.fov = 60;
      } else {
        H.door.getWorldPosition(_c);
        pos.copy(_a).addScaledVector(Vh.outDir, 4.2).addScaledVector(side, -2.2);
        pos.y = _a.y + 0.9;
        look.copy(_a).lerp(_c, p === 'reach' ? 0.55 : 0.25);
        V.fov = 58;
      }
      V.lambda = 3;
      return true;
    }
    if (p === 'clasp') {
      const Vh = this._hoverW;
      const side = _b.set(Vh.outDir.z, 0, -Vh.outDir.x);
      const M = this._clasp.M;
      pos.copy(M).addScaledVector(Vh.outDir, 1.6).addScaledVector(side, -1.3).add(_c.set(0, -0.3, 0));
      look.copy(M).add(_c.set(0, t > 2 ? 0.6 : 0, 0));
      V.fov = 48;
      return true;
    }
    if (p === 'lifted' || p === 'credits' || p === 'complete') {
      const H = this.set.heli;
      const Vh = this._hoverW;
      if (p === 'lifted' && t < 5) {
        pos.copy(Vh.ladderAt).addScaledVector(Vh.outDir, -8).add(_b.set(0, 1.6, 0));
        look.copy(H.group.position);
      } else {
        if (!V.c3) V.fresh = V.c3 = true;
        H.group.updateMatrixWorld(true);
        pos.set(1.05, 1.35, -0.72).applyMatrix4(H.group.matrixWorld);
        look.set(-0.9, 0.45, 0.3).applyMatrix4(H.group.matrixWorld);
        V.fov = 62;
      }
      V.lambda = 3;
      return true;
    }
    return false;
  }

  _aimShot(pos, look) {
    const A = this._aim;
    // low, in front and to one side, looking up at him: the arm rising until it points straight up into the sky
    pos.copy(this._local(1.5, 1.0, 3.2, pos));
    look.copy(_a).add(_b.set(0, 0.1 + 0.55 * clamp(A.pitch / 90, 0, 1), 0));
    this._view.fov = 62;
    this._view.lambda = 7;
    return true;
  }

  _screen(what) {
    const o = { x: 0, y: 0, onScreen: false };
    if (what === 'cart' && this._loadC) return { ...this._project(...this._cartWorld().toArray(), o) };
    if (what === 'breech') {
      this.pistol.breech.getWorldPosition(_v);
      return { ...this._project(_v.x, _v.y, _v.z, o) };
    }
    if (what === 'rung' && this._hoverW) {
      this.set.heli.ladder.rung(CATCH_RUNG, _v);
      return { ...this._project(_v.x, _v.y, _v.z, o) };
    }
    if (what === 'meet' && this._hoverW) {
      this._meet(_v);
      return { ...this._project(_v.x, _v.y, _v.z, o) };
    }
    this.hero.getBonePosition('head', _v);
    return { ...this._project(_v.x, _v.y, _v.z, o) };
  }

  // ------------------------------------------------------------------------------------------- debug

  _info() {
    return {
      phase: this.phase,
      beat: this.beat,
      t: this._t,
      time: this.time,
      cold: this.cold,
      health: this.health.value,
      x: this.pos.x,
      y: this.pos.y,
      z: this.pos.z,
      heading: this.heading,
      clip: this.hero.current,
      inBoat: !!this._boat,
      tom: this._tomIn,
      climb: this._climb ? { n: this._climb.n, p: this._climb.p, heave: this._climb.heave } : null,
      lid: this.set.boat.locker.open,
      open: this.pistol.open,
      loaded: this.pistol.loaded,
      load: this._load ? this._load.step : null,
      aim: this._aim ? { yaw: this._aim.yaw, pitch: this._aim.pitch } : null,
      flares: this._flares,
      heli: this._search ? { t: this._search.t, bearing: this._search.bearing, hit: this._search.hit } : null,
      ladder: this._climbL ? { n: this._climbL.n, p: this._climbL.p, lurch: this._climbL.lurch, warned: this._climbL.warned } : null,
      slips: this._slipsN,
    };
  }

  _win() {
    const p = this.phase;
    if (p === 'intro') {
      this._lockerStart();
      return true;
    }
    if (p === 'locker') {
      this.set.boat.locker.setOpen(1);
      this._takeStart();
      return true;
    }
    if (p === 'load') {
      this.pistol.setOpen(0);
      this.pistol.setLoaded(true);
      this._loadC.group.visible = false;
      this._aimStart(this.beat === 'load1' ? 'fire1' : 'fire2');
      return true;
    }
    if (p === 'aim' || p === 'track') {
      if (p === 'track') this._aim.yaw = this._search.bearing;
      this._aim.pitch = 86;
      this._aim.shown.yaw = this._aim.yaw;
      this._aim.shown.pitch = 86;
      this._fire(this._aim.shown);
      return true;
    }
    if (p === 'climb') {
      this._climb.n = CLIMB9.holds;
      this._climb.heave = 1;
      this.pos.y = this._climb.base + CLIMB9.holds * this._climb.rise;
      this._overStart();
      return true;
    }
    if (p === 'catch') {
      this._caughtStart();
      return true;
    }
    if (p === 'ladder') {
      this._climbL.n = (CATCH_RUNG - TOP_RUNG) / PER_PULL; // at the top: the next frame hands over to the reach
      this._climbL.p = 0;
      return true;
    }
    if (p === 'reach') {
      this._claspStart();
      return true;
    }
    return false;
  }

  _skipTo(beat) {
    if (!BEATS9.includes(beat) || this.phase === 'complete' || this.phase === 'dead') return false;
    const fast = (phase) => {
      // run the films on to their end without waiting (no frames drawn)
      const k = this._timeK;
      this._timeK = 1;
      for (let i = 0; i < 2400 && this.phase === phase; i++) {
        this.update(1 / 30);
        this.game.input.endFrame?.();
      }
      this._timeK = k;
    };
    if (beat === 'dawn') this._world('dawn');
    else if (beat === 'locker') {
      this._world('dawn');
      this._lockerStart();
    } else if (beat === 'load1') {
      this._world('dawn');
      this._lockerStart();
      this.set.boat.locker.setOpen(1);
      this._takePistol();
      this.cart2.group.visible = false;
      this._loadStart('load1');
    } else if (beat === 'climb') this._world('thud');
    else if (beat === 'fire1' || beat === 'thud') {
      this._world('thud');
      fast('step');
      this._win();
      fast('over');
      if (beat === 'thud') {
        this._win();
        fast('flare');
      }
    } else if (beat === 'load2' || beat === 'fire2') {
      this._world('load2');
    } else {
      this._world('load2');
      this._comeIn();
      if (beat !== 'seen') {
        fast('seen');
        if (beat !== 'tom') {
          fast('tom');
          fast('move');
          if (beat !== 'ladder') {
            this._caughtStart();
            fast('caught');
            this._climbL.n = (CATCH_RUNG - TOP_RUNG) / PER_PULL;
            this._updateLadder(0);
            if (beat === 'lifted') this._claspStart();
          }
        }
      }
    }
    this._refreshObjectives();
    return true;
  }

  dispose() {
    if (this._disposed) return;
    super.dispose();
    const { ui, audio } = this.game;
    ui.setCold(null);
    ui.setRing(null);
    ui.setSpots(null);
    audio.stopLoop('engine', { fade: 0.3 });
    this._offBlur?.();
    this.photo.removeFromParent();
    this.photo.geometry.dispose();
    this.photo.material.map?.dispose();
    this.photo.material.dispose();
    this.wire.geometry.dispose();
    this.wire.material.dispose();
    this.wire.removeFromParent();
    for (const h of [this.hero, this.tom, this.crew, ...this.crowd.map((c) => c.h)]) {
      h.group.removeFromParent();
      h.dispose();
    }
    this.set.dispose();
  }
}

/** The photograph: a small print with a white border, a face in sepia (its own canvas). */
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
    g.fillStyle = '#b39a78';
    g.beginPath();
    g.ellipse(48, 50, 15, 19, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#2d241b';
    g.beginPath();
    g.ellipse(48, 40, 19, 15, 0, Math.PI, Math.PI * 2);
    g.fill();
    g.fillStyle = '#54452f';
    g.beginPath();
    g.ellipse(48, 104, 34, 28, 0, Math.PI, Math.PI * 2);
    g.fill();
    map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.09), new THREE.MeshStandardMaterial({ map, color: map ? 0xffffff : 0xd8cbb0, roughness: 0.6, side: THREE.DoubleSide }));
  m.name = 'part9:photograph';
  m.position.set(0, 0.02, 0.05);
  m.rotation.set(0, 0, Math.PI / 2);
  return m;
}
