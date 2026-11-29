// RETIRED (28 Nov 2026). The owner rejected the fire ("the fire putting out while a ship is drowning is not even
// logical"); Part 5 is Level5Dive.js now. Nothing imports this file, and it no longer loads: script5.js was
// rewritten for the drowned deck and the names imported below are gone. Kept only as a record of how the hose and
// the smoke were done.
// =====================================================================================================
// Level5Fire - Part 5, "The Fire" (the first part of chapter 3, "The Message"): the A deck passage past the burning
// galley. Smoke under the ceiling and coming down, a doorway full of flames, a fire hose on the wall, and the
// wireless room on the other side.
//
// CONTRACT (used by states/Level5State.js and the tests):
//   new Level5Fire(game)
//   async build()                     the set, the hero, Tom and his torch, the camera
//   scene, camera
//   start({ checkpoint, carry })      begin the part, or take it up again at 'spray' (the valve open, hose in hand)
//   update(dt)
//   phase: 'roam' | 'take' | 'valve' | 'spray' | 'burned' | 'shut' | 'leaving' | 'complete' | 'dead'
//   beat: one of script5.js BEATS5
//   time: number                      seconds of gameplay so far
//   onRestart(checkpoint | null), onQuit, onNextPart     set by the state
//   room, set (GalleyPassage), hero, player, cam, tom, companion, torch     the pieces, exposed for the tests
//   health, things, task
//   smokeFloor                        height of the clear air under the smoke (the clock of the part)
//   breath                            1 .. 0: how much clean air the hero has left
//   fireLevel                         1 .. 0: the fire in the doorway as it is drawn
//   hose: 'hook' | 'hand' | 'floor' | 'spray'      where the nozzle is
//   debug: { info(), teleport(x, z, heading), skipTo(beat), winTask(), setSmoke(y | null), flames() }
//   dispose()
// Objective ids in the HUD list: 'through', 'hose', 'fire', 'wireless'.
//
// HOW IT RUNS (docs/story.md, Part 5; data in script5.js). All positions are PASSAGE-LOCAL (origin on the floor at
// the staircase doors, +X the bow and the way on, +Z starboard).
//   roam       the player walks the hero. Shift is not a sprint here: it is staying low. Whoever's mouth is above
//              the smoke's floor breathes smoke (the breath meter, then health). What F does depends on the beat:
//                smoke    at the reel: the nozzle off its hook; it is carried, the hose trailing, as far as it reaches
//                hose     at the hand-wheel: the valve task
//                spray    at the spot in front of the doorway: the hose on the fire
//                door     beyond the bulkhead: shut its steel door
//                wireless at the door marked WIRELESS: on to Part 6
//   valve      AlternateTask: hold F, turn the wheel with A and D. Open = the checkpoint.
//   spray      SprayTask: W A S D steer the stream onto the heart of the fire as it moves about the doorway; Shift
//              braces. The meter is the fire going down.
//   through    (a beat of 'roam') the flames stay down for FIRE.back seconds: through the doorway, or be burned,
//              pushed back, and have to beat them down again
//   shut       the steel door pushed shut on the fire: the smoke beyond it clears
// THE SMOKE NEVER WAITS: its floor comes down the whole time, until not even a hero bent double is under it.
// =====================================================================================================

import * as THREE from 'three';
import { CAMERA, CHAPTERS, GALLEY, PARTS } from '../config.js';
import { applyAttitude } from '../core/attitude.js';
import { DEG, clamp, damp, smoothstep } from '../core/mathx.js';
import { fill, getProfile } from '../core/profile.js';
import { recordPart, retryHealth, saveCheckpoint } from '../core/progress.js';
import { GalleyPassage } from '../world/galley/GalleyPassage.js';
import { Humanoid } from '../characters/Humanoid.js';
import { PlayerController } from '../player/PlayerController.js';
import { ThirdPersonCamera } from '../player/ThirdPersonCamera.js';
import { AlternateTask, SprayTask, readInput } from '../tasks/index.js';
import { PartBase } from './PartBase.js';
import { Companion } from './Companion.js';
import { Torch } from './Torch.js';
import { BEATS5, FIRE, GAME_OVER5, HINTS5, HOSE, LINES5, OBJECTIVES5, SMOKE, SPRAY, TOM, VALVE } from './script5.js';

const CH = CHAPTERS[2]; // chapter 3
const PART = PARTS[4]; // part 5
const A = GALLEY.anchors;
const BX = GALLEY.bulkhead.x;
const HZ = GALLEY.halfZ;
const PLAYING = new Set(['roam', 'take', 'valve', 'spray', 'burned', 'shut']);
const PAUSABLE = PLAYING;
const MUSIC = { smoke: 0.3, hose: 0.45, valve: 0.6, spray: 0.9, through: 1, door: 0.8, wireless: 0.3 };
const at = (beat) => BEATS5.indexOf(beat);
const BOW = Math.PI / 2;
const REACH = GALLEY.hoseLength - HOSE.slack; // how far from the reel the nozzle can be carried
const SMOKE_RATE = (GALLEY.smoke.floorStart - GALLEY.smoke.floorEnd) / SMOKE.seconds;
const DOOR = GALLEY.bulkhead.door;
const DROP = { x: A.hoseStand.x + 0.5, y: 0.07, z: A.hoseStand.z + 0.2 }; // where the nozzle is let fall after the fire is down

const _v = new THREE.Vector3();
const _b = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _aim = new THREE.Vector3();

export class Level5Fire extends PartBase {
  constructor(game) {
    super(game);
    this.PLAYING = PLAYING;
    this.PAUSABLE = PAUSABLE;
    this.scene.background = new THREE.Color(0x0a0604);
    this.scene.fog = new THREE.FogExp2(0x1a0e08, 0.06);
    this.beat = 'smoke';
    this.smokeFloor = GALLEY.smoke.floorStart;
    this.breath = 1;
    this.fireLevel = 1;
    this.hose = 'hook';
    this.valveTask = new AlternateTask(VALVE);
    this.sprayTask = new SprayTask(SPRAY);

    this._lost = 'smoke';
    this._heldSmoke = null;
    this._fireTo = 1;
    this._flow = 0; // the jet as it is drawn, eased toward _flowTo
    this._flowTo = 0;
    this._valve = 0;
    this._valveAngle = 0;
    this._nozzle = new THREE.Vector3(); // where the nozzle lies when it is on the floor
    this._nozzleDir = new THREE.Vector3(1, 0, 0);
    this._back = 0; // seconds until the flames come back (beat 'through')
    this._relight = 0; // seconds until they are back in full once the hero is through
    this._again = false; // the fire has been beaten down once already
    this._door = 1; // the bulkhead's door, 1 open .. 0 shut
    this._doorTo = 1;
    this._wdoor = 0;
    this._wdoorTo = 0;
    this._beyond = 1; // smoke beyond the bulkhead
    this._beyondTo = 1;
    this._cough = 0;
    this._douse = 0;
    this._loops = { fire: -1, hose: -1 };
    this._inSmoke = 0;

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
      setSmoke: (y) => {
        this._heldSmoke = y === null || y === undefined ? null : Number(y);
        if (this._heldSmoke !== null) this.smokeFloor = this._heldSmoke;
      },
      flames: () => {
        if (this.beat !== 'through') return false;
        this._back = 0.001;
        return true;
      },
      info: () => ({
        phase: this.phase,
        beat: this.beat,
        time: this.time,
        x: this.player.position.x,
        z: this.player.position.z,
        heading: this.player.heading,
        health: this.health.value,
        task: this.task ? this.task.progress : 0,
        smoke: this.smokeFloor,
        breath: this.breath,
        inSmoke: this._inSmoke,
        crouched: this.player.isCrouched,
        fire: this.fireLevel,
        hose: this.hose,
        flow: this._flow,
        valve: this._valve,
        back: this._back,
        door: this._door,
        beyond: this._beyond,
        tom: { x: this.companion.position.x, z: this.companion.position.z, mode: this.companion.mode, crouch: this.companion.crouch },
      }),
    };
  }

  get setGroup() {
    return this.set.group;
  }

  get gameOver() {
    return { title: 'Lost with the Meridian', reason: GAME_OVER5[this._lost] || GAME_OVER5.smoke };
  }

  async build() {
    const game = this.game;
    this.room = new THREE.Group();
    this.room.name = 'RoomRoot';
    this.scene.add(this.room);
    this.set = new GalleyPassage(game);
    this.room.add(this.set.group);
    const air = this.set.atmosphere;
    if (air) {
      this.scene.fog = new THREE.FogExp2(air.fog.color, air.fog.density);
      this.scene.background = new THREE.Color(air.background);
    }
    applyAttitude(this.room, GALLEY.listDeg * DEG, GALLEY.trimDeg * DEG);

    this.hero = new Humanoid({ preset: 'hero', female: getProfile().gender === 'f' });
    this.hero.setLifebelt(true);
    this.hero.setWet(1);
    this.hero.setWetLevel(1.6); // soaked through, from the staircase
    this.room.add(this.hero.group);
    this.player = new PlayerController(game, { humanoid: this.hero, collision: this.set.collision });
    this.cam = new ThirdPersonCamera(game, { camera: this.camera, collision: this.set.collision, room: this.room, fadeTarget: this.hero.group, maxY: GALLEY.height - 0.1 });
    this.cam.follow(this.player);

    this.tom = new Humanoid({ preset: 'boy' });
    this.room.add(this.tom.group);
    this.companion = new Companion(game, { humanoid: this.tom, collision: this.set.collision });
    this.companion.target = this.player;
    this.companion.side = 0.62; // (the camera is low and behind the hero here: he keeps to one side of the picture)
    // (the fire lights this place: the torch is a small thing in it, and casts no second shadow map)
    this.torch = new Torch({ shadows: false, intensity: 4 });
    this.torch.spillIntensity = 0.5;
    this.torch.setOn(1, true);
    this.room.add(this.torch.group);

    this._offStep = this.player.on('step', (e) => this._onStep(e));
    this._offBlur = game.events.on('blur', () => {
      if (!this._disposed && !game.paused && !game.ui.modal && PLAYING.has(this.phase)) this._pause();
    });
    this._setupThings();
    game.setBloom({ strength: 0.55, radius: 0.6, threshold: 0.78 });
  }

  start({ checkpoint = null, carry = false } = {}) {
    const { audio, ui } = this.game;
    this._carry = carry;
    audio.setAmbience('cabinCalm', { fade: 1.5 });
    audio.playMusic('tension', { fade: 3 });
    audio.startLoop('fire', { volume: 0, fade: 0 });
    audio.startLoop('hose', { volume: 0, fade: 0 });
    ui.setLetterbox(false, 0);
    if (checkpoint === 'spray') {
      this._world('spray');
      this.health.restore(retryHealth());
    } else this._world('smoke');
    this.cam.yaw = BOW;
    this.cam.snap();
    this._beginPlay(!checkpoint);
  }

  /** Put the world in the state it has at the start of a beat. */
  _world(beat) {
    const set = this.set;
    const i = at(beat);
    this.beat = beat;
    this.phase = 'roam';
    this.task = null;
    this._endShots(0);
    this._forget();
    this._hush();
    this._heldSmoke = null;
    this._again = false;
    this._back = beat === 'through' ? FIRE.back : 0;
    this._relight = 0;
    this.breath = 1;
    // the smoke: later beats begin with what a brisk player would have left of the clear air
    this.smokeFloor = GALLEY.smoke.floorStart - (i >= at('spray') ? SMOKE.retryDrop : 0) - (i >= at('door') ? 0.1 : 0);
    this._beyond = this._beyondTo = beat === 'wireless' ? 0 : 1;
    set.smoke.setFloor(this.smokeFloor);
    set.smoke.setDensity(1);
    set.smoke.setBeyond(this._beyond);
    // the valve and the hose
    this._valve = i >= at('spray') ? 1 : 0;
    this._valveAngle = this._valve * VALVE.turns * Math.PI * 2;
    set.valve.setOpen(this._valve);
    set.valve.turn(this._valveAngle);
    this.hose = i < at('hose') ? 'hook' : i < at('through') ? 'hand' : 'floor';
    set.hose.setTaken(this.hose !== 'hook');
    this._nozzle.set(DROP.x, DROP.y, DROP.z);
    this._nozzleDir.set(1, 0.14, -0.05).normalize();
    this._flow = this._flowTo = this.hose === 'floor' ? HOSE.dropFlow : 0;
    set.hose.setFlow(this._flow);
    // the fire and the doors
    this.fireLevel = this._fireTo = beat === 'through' || beat === 'door' ? 0 : 1;
    set.fire.setLevel(this.fireLevel);
    this._door = this._doorTo = beat === 'wireless' ? 0 : 1;
    set.fireDoor.setOpen(this._door);
    this._wdoor = this._wdoorTo = 0;
    set.wirelessDoor.setOpen(0);
    if (beat === 'door') this._relight = FIRE.after;
    // the two of them
    const where = {
      smoke: [A.start.x, A.start.z],
      hose: [A.reelStand.x + 0.2, A.reelStand.z + 0.3],
      valve: [A.valveStand.x, A.valveStand.z],
      spray: [A.valveStand.x + 0.6, -0.2],
      through: [A.hoseStand.x, A.hoseStand.z],
      door: [BX + 1.2, 0.2],
      wireless: [BX + 3.2, 0],
    }[beat];
    this.things.setEnabled('reel', beat === 'smoke');
    this.things.setEnabled('valve', beat === 'hose' || beat === 'valve');
    this.things.setEnabled('spray', beat === 'spray');
    this.things.setEnabled('fireDoor', beat === 'door');
    this.things.setEnabled('wireless', beat === 'wireless');
    this.hero.setLookTarget(null);
    this.player.crouch = false;
    this.player.clearAction({ fade: 0 });
    this.player.teleport(where[0], where[1], BOW);
    this.companion.crouch = false;
    this.companion.teleport(where[0] - 0.95, where[1] > 0 ? where[1] - 0.45 : where[1] + 0.45, BOW);
    this.companion.follow(this.player);
    this._applyWorld(0);
    this._placeHose(0);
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
    if (first) {
      ui.showCard({ kicker: CH.kicker, title: CH.title, subtitle: PART.title, duration: 4.6, position: 'lower' });
      this._after(1.4, () => this._say(LINES5.sign, 3.4));
    }
  }

  // ------------------------------------------------------------------------------------------- frame

  update(dt) {
    if (!this._beginFrame(dt)) return;
    this._applyWorld(dt);
    if (this.phase === 'roam') this._updateRoam(dt);
    else if (this.phase === 'valve') this._updateValve(dt);
    else if (this.phase === 'spray') this._updateSpray(dt);
    this._updateFlames(dt);
    this._updateSet(dt);
    this._updateHealth(dt);
    if (PLAYING.has(this.phase)) this._danger(dt, Math.max((1 - this.breath) * 0.9, this._inSmoke * 0.25));
    this._updateKeys();

    this.player.update(dt, this.cam.getYaw());
    this.hero.setGroundShadow(1, this.player.position.y);
    this.hero.update(dt);
    this._updateTom(dt);
    this._placeHose(dt);
    this.set.update(dt, this._clock);
    this.torch.update(dt, this._clock);
    this._updateCamera(dt, this.room, this.cam);
  }

  /** The smoke and what it does to whoever breathes it; staying low; the sounds of the fire and the hose. */
  _applyWorld(dt) {
    const { ui, input, audio } = this.game;
    const set = this.set;
    const p = this.player;
    const playing = PLAYING.has(this.phase);
    if (playing && dt > 0 && this._heldSmoke === null) this.smokeFloor = Math.max(GALLEY.smoke.floorEnd, this.smokeFloor - SMOKE_RATE * dt);
    set.smoke.setFloor(this.smokeFloor);

    // beyond the bulkhead there is smoke only until its door is shut
    const beyond = p.position.x > BX + 0.2;
    const thick = beyond ? this._beyond : 1;
    const smoky = thick > 0.25;
    // Shift is staying low wherever there is smoke (the tasks pose the hero low by themselves)
    p.crouch = smoky && this.phase === 'roam' && p.inputEnabled && input.isDown('brace');
    const c = this.companion;
    const tomBeyond = c.position.x > BX + 0.2;
    c.crouch = (tomBeyond ? this._beyond > 0.25 : true) && (p.isCrouched || this.smokeFloor < SMOKE.tomLow || this.phase === 'spray');

    // how deep the hero's mouth is in the smoke
    this.hero.getBonePosition('head', _v);
    this.room.worldToLocal(_v);
    const depth = smoky ? clamp((_v.y - SMOKE.mouth - this.smokeFloor) / SMOKE.band) * thick : 0;
    this._inSmoke = depth;
    // It bites only while the player can do something about it: walking about (Shift goes low) or at the hose
    // (whose stance is low). While the level has the hero at the reel, the wheel or the door, they hold their breath.
    const exposed = this.phase === 'roam' || this.phase === 'spray';
    if (playing && dt > 0 && exposed) {
      if (depth > 0.02) {
        this.breath = Math.max(0, this.breath - (dt * depth) / SMOKE.empty);
        this._cough -= dt * (0.4 + depth);
        if (this._cough <= 0) {
          this._cough = 1.5 + 0.9 * (1 - depth);
          audio.play('cough', { intensity: depth, pitch: this.hero.female ? 1.25 : 0.95, volume: 0.5 + 0.5 * depth });
        }
        if (this._once('low')) {
          this._say(LINES5.low, 2.4, true);
          ui.toast(fill(HINTS5.low), { duration: 4.5, tone: 'warn' });
          this._after(3.2, () => this._say(LINES5.down, 2.2, false, TOM));
        }
      } else this.breath = Math.min(1, this.breath + dt * SMOKE.refill);
      ui.setBreath(this.breath < 0.999 ? this.breath : null);
      if (this.breath <= 0) {
        this._lost = 'smoke';
        this.health.drain('breath', dt);
      }
    }

    // The view goes where the clear air is: under the smoke the camera comes down with it and looks along beneath
    // it (up in the layer there is nothing to see but brown); where there is no smoke it stands as usual.
    const low = smoky ? clamp(this.smokeFloor - 0.42, 0.72, CAMERA.targetHeight) : CAMERA.targetHeight;
    const k = dt > 0 ? 1 - Math.exp(-3 * dt) : 1;
    const cam = this.cam;
    cam.targetHeight += (low - cam.targetHeight) * k;
    cam.restPitch += ((smoky ? 0.03 : CAMERA.pitch) - cam.restPitch) * k;
    if (smoky && cam.pitch > 0.12) cam.pitch += (0.03 - cam.pitch) * k;
    cam.maxY = smoky ? Math.max(this.smokeFloor - 0.1, cam.targetHeight + 0.16) : GALLEY.height - 0.1;

    // the fire and the hose, heard
    const dist = Math.abs(p.position.x - BX);
    const fire = clamp(1.15 - dist / 13) * (0.4 + 0.6 * Math.max(this.fireLevel, 0.35)) * (this._door < 0.2 ? 0.22 : 1);
    if (Math.abs(fire - this._loops.fire) > 0.03) {
      this._loops.fire = fire;
      audio.setLoopVolume('fire', fire, 0.3);
    }
    if (Math.abs(this._flow - this._loops.hose) > 0.03) {
      this._loops.hose = this._flow;
      audio.setLoopVolume('hose', this._flow * 0.8, 0.2);
    }
    audio.setMusicIntensity(MUSIC[this.beat] ?? 0.4);
  }

  _setBeat(beat) {
    if (this.beat === beat) return;
    this.beat = beat;
    this._refreshObjectives();
  }

  _refreshObjectives() {
    const i = at(this.beat);
    this.game.ui.setObjectives(
      [
        { id: 'through', text: fill(OBJECTIVES5.through), done: i >= at('wireless'), active: i < at('wireless'), hint: i === at('smoke') ? HINTS5.low : undefined },
        {
          id: 'hose',
          text: fill(i >= at('hose') ? OBJECTIVES5.valve : OBJECTIVES5.hose),
          done: i >= at('spray'),
          active: !!this._said.sawHose && i < at('spray'),
          hint: this.phase === 'valve' ? HINTS5.valve : undefined,
        },
        {
          id: 'fire',
          text: fill(this.beat === 'through' ? OBJECTIVES5.go : this.beat === 'door' ? OBJECTIVES5.door : OBJECTIVES5.spray),
          done: i >= at('wireless'),
          active: i >= at('spray') && i < at('wireless'),
          hint: this.phase === 'spray' ? HINTS5.spray : undefined,
        },
        { id: 'wireless', text: fill(OBJECTIVES5.wireless), done: this.phase === 'complete', active: i >= at('wireless') },
      ].filter((o) => o.done || o.active),
      { title: PART.title },
    );
  }

  // ------------------------------------------------------------------------------------------- roaming

  _setupThings() {
    const add = (id, spot, prompt, fn, radius = 1.0) => this.things.add({ id, position: { x: spot.x, z: spot.z }, radius, front: false, prompt, enabled: false, onInteract: fn });
    add('reel', A.reelStand, 'Take the fire hose', () => this._takeSequence());
    add('valve', A.valveStand, 'Open the valve', () => this._valveSequence());
    add('spray', A.hoseStand, 'Play the hose on the fire', () => this._spraySequence(), 1.15);
    add('fireDoor', A.through, 'Shut the fire door', () => this._shutSequence(), 1.2);
    add('wireless', A.wirelessStand, 'Open the door', () => this._leaveSequence(), 1.1);
    this.things.enabled = false;
  }

  _updateRoam(dt) {
    const { ui, input } = this.game;
    const p = this.player;
    const set = this.set;
    const x = p.position.x;
    const item = this.things.update(p, input, ui);
    if (this.phase !== 'roam') return; // F started something

    // what the hero sees on the way in
    if (x > 3.4 && this._once('galley')) this._say(LINES5.galley, 2.6);
    if (x > 4.2 && this.beat === 'smoke' && this._once('sawHose')) {
      this._say(LINES5.hose, 1.6);
      this._refreshObjectives();
    }

    // the hose comes with the hero only as far as it reaches
    if (this.hose === 'hand') {
      const rx = set.hose.reel.x;
      const rz = set.hose.reel.z;
      const d = Math.hypot(x - rx, p.position.z - rz);
      // (the set knows how far the hose it draws really reaches at hand height: never further than that)
      const reach = set.hose.reach > 1 ? Math.min(REACH, set.hose.reach - 0.08) : REACH;
      if (d > reach) {
        p.position.x = rx + ((x - rx) / d) * reach;
        p.position.z = rz + ((p.position.z - rz) / d) * reach;
        if (this._clock - (this._said.shortAt ?? -99) > 6) {
          this._said.shortAt = this._clock;
          this._say(LINES5.short, 1.8, true);
        }
      }
    }
    // nobody walks into the fire: the set's collider stands in the doorway; this is the heat a step short of it
    if (this.fireLevel > 0.5 && x > BX - 1.1 && x < BX + 0.3 && this._clock - (this._said.heatAt ?? -99) > 2.5) {
      this._said.heatAt = this._clock;
      this._hurt(4, 'fire');
      this._lost = 'fire';
      this.game.audio.play('gasp', { pitch: 1.1 });
      ui.toast(fill('Too hot! Beat the flames back first.'), { duration: 2.6, tone: 'warn' });
    }
    if (this.beat === 'wireless' && x > A.wirelessStand.x - 3 && this._once('tapping')) this._say(LINES5.tapping, 2.8, false, TOM);

    // the marker
    if (item) ui.setMarker(null);
    else if (this.beat === 'smoke') {
      if (this._said.sawHose) this._mark(set.hose.hook.x, set.hose.hook.y, set.hose.hook.z + 0.05, 'Fire hose');
      else this._mark(BX - 0.2, 1.3, 0, 'Wireless room');
    } else if (this.beat === 'hose') this._mark(set.valve.wheel.x, set.valve.wheel.y, set.valve.wheel.z + 0.05, 'Valve');
    else if (this.beat === 'spray') this._mark(A.hoseStand.x, 0.9, A.hoseStand.z, 'Doorway');
    else if (this.beat === 'through') this._mark(BX + 0.6, 1.2, 0, 'Through!');
    else if (this.beat === 'door') this._mark(BX + 0.25, 1.2, -DOOR.halfZ, 'Fire door');
    else if (this.beat === 'wireless') this._mark(GALLEY.length - 0.1, 1.3, GALLEY.wireless.z, 'Wireless');
    else ui.setMarker(null);
  }

  /** Begin a scripted beat: the player's hands off, nothing to use, nothing pointed at. */
  _take(phase) {
    const p = this.player;
    this.phase = phase;
    p.inputEnabled = false;
    p.jumpEnabled = false;
    p.crouch = false;
    this.things.enabled = false;
    this.game.ui.setMarker(null);
    this.game.ui.showPrompt(null);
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

  // ------------------------------------------------------------------------------------- the hose and valve

  async _takeSequence() {
    const { audio, ui } = this.game;
    const p = this.player;
    this._take('take');
    await p.walkTo(A.reelStand.x, A.reelStand.z, { heading: A.reelStand.ry });
    if (!this._still('take')) return;
    p.playAction('tryDoor', { fade: 0.1 });
    await this._wait(0.55);
    if (!this._still('take')) return;
    this.hose = 'hand';
    this.set.hose.setTaken(true);
    audio.play('scrape', { intensity: 0.45, volume: 0.7 });
    audio.play('doorRattle', { intensity: 0.3, volume: 0.5 });
    this._said.sawHose = true;
    await this._wait(0.6);
    if (!this._still('take')) return;
    this._setBeat('hose');
    this.things.setEnabled('reel', false);
    this.things.setEnabled('valve', true);
    audio.play('objective');
    this._say(LINES5.dry, 1.8, true);
    this._release();
  }

  async _valveSequence() {
    const p = this.player;
    this._take('valve');
    this._setBeat('valve');
    await p.walkTo(A.valveStand.x, A.valveStand.z, { heading: A.valveStand.ry });
    if (!this._still('valve')) return;
    // the nozzle is put down at the hero's feet while both hands are on the wheel
    this.hose = 'floor';
    this._nozzle.set(A.valveStand.x - 0.55, 0.07, A.valveStand.z + 0.25);
    this._nozzleDir.set(1, 0.05, 0.25).normalize();
    p.playAction('gripHandle', { loop: true, fade: 0.15 });
    this.valveTask.reset();
    this.task = this.valveTask;
    this._say(LINES5.turn, 1.6, true);
    this.cam.yaw = Math.PI - 0.5;
    this._refreshObjectives();
  }

  _updateValve(dt) {
    const { ui, input, audio, shake } = this.game;
    const t = this.valveTask;
    if (this.task !== t) return;
    t.step(dt, readInput(input, this._snap));
    this._valve = t.progress;
    if (t.hit) {
      audio.play('scrape', { intensity: 0.2 + 0.3 * t.progress, volume: 0.5, pitch: 1.3 });
      ui.pulseMash(1);
    }
    if (t.slip) {
      this._slips++;
      audio.play('uiBack', { volume: 0.5 });
    }
    if (t.progress > 0.55 && this._once('hammer')) {
      // the main takes up: the pipe bangs and the flat hose swells
      audio.play('groan', { intensity: 0.6 });
      audio.play('doorThump', { intensity: 0.7 });
      shake.add(0.1);
    }
    if (t.complete) {
      this._valveOpen();
      return;
    }
    ui.showMash({ label: 'Open the valve', progress: t.progress, stage: 0, stages: 1, keys: t.keys(), hint: input.isDown('interact') ? 'Turn it: A, D, A, D' : 'Hold F: a hand on the pipe' });
  }

  /** The valve is open: water in the hose, the nozzle in the hero's hands, the checkpoint. */
  _valveOpen() {
    const { ui, audio } = this.game;
    this.task = null;
    this._valve = 1;
    ui.hideMash();
    ui.flashObjective('hose');
    audio.play('objective');
    audio.play('splash', { intensity: 0.7 });
    this.hose = 'hand';
    this._setBeat('spray');
    saveCheckpoint('spray', this.health.value);
    this.things.setEnabled('valve', false);
    this.things.setEnabled('spray', true);
    this._say(LINES5.works, 1.8, true, TOM);
    this.cam.yaw = BOW;
    this._release();
  }

  // ------------------------------------------------------------------------------------- the fire, fought

  async _spraySequence() {
    const p = this.player;
    this._take('spray');
    await p.walkTo(A.hoseStand.x, A.hoseStand.z, { heading: A.hoseStand.ry });
    if (!this._still('spray')) return;
    this.hose = 'spray';
    p.playAction('hose', { loop: true, fade: 0.2 });
    // Tom stands clear, against the port wall, where he can see
    const c = this.companion;
    c.walkTo(A.hoseStand.x - 1.0, -HZ + 0.42, { speed: 1.6, heading: BOW + 0.5 }).then(() => {
      if (!this._disposed && this.phase === 'spray') c.stay();
    });
    this.sprayTask.reset();
    if (this._again) this.sprayTask.progress = FIRE.again;
    this.task = this.sprayTask;
    this._flowTo = 1;
    this._douse = 0;
    this.cam.yaw = BOW + 0.32; // (from the hero's starboard quarter: the doorway is beside the hero in the picture, not behind)
    this._refreshObjectives();
  }

  _updateSpray(dt) {
    const { ui, input, audio, shake } = this.game;
    const t = this.sprayTask;
    const set = this.set;
    if (this.task !== t) return;
    t.step(dt, readInput(input, this._snap));
    // the stream follows the aim; the trunk and the hands swing with it
    this.hero.setAim(-t.sx * 15, t.sy * 13);
    this.hero.setAct(0.55 + 0.45 * Math.sin(this._clock * 17));
    this._fireTo = 1 - 0.9 * t.progress;
    if (t.hit) ui.pulseMash(0.8);
    // steam where the water goes in
    this._douse -= dt;
    if (this._douse <= 0 && this._flow > 0.5) {
      this._douse = 0.14;
      const e = set.hose.jetEnd;
      set.fire.douse(e.x, e.y, e.z, t.onTarget ? 1 : 0.35);
      if (t.onTarget && this._once('hiss')) audio.play('steam', { intensity: 0.5, volume: 0.6 });
    }
    if (t.onTarget) shake.add(0.004);
    if (t.complete) {
      this._fireDown();
      return;
    }
    // where the fire is hottest: something to steer at
    this._mark(BX - 0.15, 1.05 + 0.85 * t.target.y, DOOR.halfZ * 0.95 * t.target.x, t.onTarget ? 'On it!' : 'The heart of the fire');
    ui.showMash({ label: 'Beat the flames back', progress: t.progress, stage: 0, stages: 1, keys: t.keys(), hint: t.onTarget ? 'Hold it there!' : HINTS5.spray });
  }

  /** The flames are down. The nozzle is let fall, still running, and there are FIRE.back seconds to get through. */
  _fireDown() {
    const { ui, audio } = this.game;
    const p = this.player;
    const e = this.set.hose.jetEnd;
    this.task = null;
    ui.hideMash();
    ui.setMarker(null);
    this._fireTo = 0;
    this.set.fire.douse(e.x, e.y, e.z, 2);
    audio.play('steam', { intensity: 0.9 });
    audio.play('objective');
    this.hose = 'floor';
    this._nozzle.set(DROP.x, DROP.y, DROP.z);
    this._nozzleDir.set(1, 0.14, -0.05).normalize();
    this._flowTo = HOSE.dropFlow;
    this.hero.setAim(0, 0);
    this.hero.setAct(0);
    this._back = FIRE.back;
    this._again = true;
    this._setBeat('through');
    this.things.setEnabled('spray', false);
    this.companion.follow(p, { distance: 0.85 });
    this.cam.yaw = BOW; // (W is straight at the doorway)
    this._say(LINES5.now, 1.8, true);
    this._release();
  }

  /** The flames' clock: how long they stay down, the hero getting through, their coming back. */
  _updateFlames(dt) {
    const { ui } = this.game;
    const p = this.player;
    if (this._relight > 0 && PLAYING.has(this.phase)) {
      this._relight -= dt;
      if (this._relight <= 0) {
        this._fireTo = 1;
        if (this._door > 0.5) this.set.fire.flare(0.8);
      }
    }
    if (this.beat !== 'through' || this.phase !== 'roam') return;
    if (p.position.x > BX + 0.45) {
      this._through();
      return;
    }
    this._back -= dt;
    if (this._back <= 0) {
      this._flamesBack();
      return;
    }
    ui.showMash({ label: 'The flames are coming back', progress: this._back / FIRE.back, stage: 0, stages: 1, keys: [{ key: 'W', state: 'next' }], hint: HINTS5.go });
  }

  /** Too slow: the fire has the doorway again. Whoever is in it is burned and thrown back; it must be fought again. */
  async _flamesBack() {
    const { ui, audio, shake } = this.game;
    const p = this.player;
    ui.hideMash();
    this._back = 0;
    this._fireTo = 1;
    this.fireLevel = Math.max(this.fireLevel, 0.6);
    this.set.fire.flare(1);
    audio.play('rumble', { intensity: 0.7 });
    shake.add(0.3);
    this._setBeat('spray');
    this.things.setEnabled('spray', true);
    this.companion.follow(p);
    this._slips++;
    if (p.position.x > BX - FIRE.zone - 0.5) {
      // in the doorway when it came back
      this.phase = 'burned';
      this._lost = 'fire';
      this._hurt(FIRE.burn, 'fire');
      p.inputEnabled = false;
      p.crouch = false;
      this.things.enabled = false;
      ui.setMarker(null);
      p.playAction('knockdown', { fade: 0.06 });
      audio.play('gasp', { pitch: 1.15 });
      ui.toast(fill('Burned! Beat the flames down again, then go straight through.'), { duration: 3.8, tone: 'warn' });
      await p.walkTo(Math.min(p.position.x, BX - FIRE.shove), clamp(p.position.z, -0.6, 0.6), { speed: 3.2, heading: BOW });
      if (!this._still('burned')) return;
      await this._wait(1.1);
      if (!this._still('burned')) return;
      this._release();
    } else ui.toast(fill('The flames are back. Beat them down again, then go straight through.'), { duration: 3.6, tone: 'warn' });
    this._say(LINES5.slow, 1.8, true);
  }

  /** Through the doorway with the fire down. Tom comes through on the hero's heels. */
  _through() {
    const { ui, audio } = this.game;
    const c = this.companion;
    ui.hideMash();
    this._back = 0;
    this._relight = FIRE.after;
    this._setBeat('door');
    this.things.setEnabled('fireDoor', true);
    audio.play('objective');
    ui.flashObjective('fire');
    if (c.position.x < BX + 0.5) {
      c.walkTo(BX + 1.35, -0.2, { speed: 4, heading: BOW }).then(() => {
        if (!this._disposed && this.phase !== 'dead') c.follow(this.player);
      });
    }
    this._say(LINES5.shut, 1.8, true);
  }

  // ------------------------------------------------------------------------------------------- the door

  async _shutSequence() {
    const { audio, shake, ui } = this.game;
    const p = this.player;
    this._take('shut');
    await p.walkTo(A.through.x, A.through.z, { heading: A.through.ry });
    if (!this._still('shut')) return;
    p.playAction('brace', { loop: true, fade: 0.15 });
    this._doorTo = 0;
    audio.play('scrape', { intensity: 0.8 });
    audio.play('creak', { intensity: 0.7 });
    await this._wait(1.0);
    if (!this._still('shut')) return;
    p.playAction('ramDoor', { fade: 0.05 });
    audio.play('doorBurst', { intensity: 0.5, pitch: 0.7 });
    audio.play('impact', { intensity: 0.6 });
    shake.add(0.3);
    this._door = 0;
    this.set.fireDoor.setOpen(0);
    this._relight = 0;
    this._fireTo = 1;
    this._beyondTo = 0;
    this._flowTo = 0; // (the hose is on the other side of the door now)
    ui.flashObjective('fire');
    audio.play('objective');
    await this._wait(0.9);
    if (!this._still('shut')) return;
    this._say(LINES5.out, 1.6, true, TOM);
    await this._wait(1.9);
    if (!this._still('shut')) return;
    this._say(LINES5.steel, 2.6, true);
    // a few steps on, facing the way on: the camera has the passage behind the hero to itself, not the door
    p.clearAction({ fade: 0.2 });
    await p.walkTo(A.through.x + 1.3, 0, { heading: BOW, speed: 1.5 });
    if (!this._still('shut')) return;
    this._setBeat('wireless');
    this.things.setEnabled('fireDoor', false);
    this.things.setEnabled('wireless', true);
    this.cam.yaw = BOW;
    this._release();
  }

  async _leaveSequence() {
    const { audio, ui } = this.game;
    const p = this.player;
    this._take('leaving');
    ui.showControls(false);
    await p.walkTo(A.wirelessStand.x, A.wirelessStand.z, { heading: A.wirelessStand.ry });
    if (!this._still('leaving')) return;
    p.playAction('tryDoor', { fade: 0.1 });
    await this._wait(0.6);
    if (!this._still('leaving')) return;
    this._wdoorTo = 1;
    audio.play('wardrobeOpen', { intensity: 0.7 });
    await this._wait(0.9);
    if (!this._still('leaving')) return;
    p.clearAction({ fade: 0.2 });
    p.walkTo(GALLEY.length + 0.9, GALLEY.wireless.z, { speed: 1.5, heading: BOW });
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
    ui.setBreath(null);
    ui.clearSubtitle();
    const total = recordPart(3, 5, { time: this.time, damage: this.health.taken, cleanTasks: Math.max(0, 2 - this._slips), tasks: 2 });
    if (this.onNextPart) {
      this.onNextPart(); // the chapter runs straight on into the wireless room
      return;
    }
    // played on its own (the wireless room is not in this build): the part's own results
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

  /** What the level moves in the set every frame: the fire, the valve, the jet, the doors, the smoke beyond. */
  _updateSet(dt) {
    const set = this.set;
    const ease = (now, to, lambda) => (Math.abs(now - to) < 0.003 ? to : damp(now, to, lambda, dt));
    if (this.fireLevel !== this._fireTo) {
      // down as the water goes in; up again in a rush
      this.fireLevel = ease(this.fireLevel, this._fireTo, this._fireTo > this.fireLevel ? 2.2 : 5);
      set.fire.setLevel(this.fireLevel);
    }
    if (set.valve.open !== this._valve) {
      set.valve.setOpen(this._valve);
      this._valveAngle = this._valve * VALVE.turns * Math.PI * 2;
      set.valve.turn(this._valveAngle);
    }
    if (this._flow !== this._flowTo) {
      this._flow = ease(this._flow, this._flowTo, 5);
      set.hose.setFlow(this._flow);
    }
    if (this._door !== this._doorTo) {
      this._door = ease(this._door, this._doorTo, 2.6);
      set.fireDoor.setOpen(this._door);
    }
    if (this._wdoor !== this._wdoorTo) {
      this._wdoor = ease(this._wdoor, this._wdoorTo, 4);
      set.wirelessDoor.setOpen(this._wdoor);
    }
    if (this._beyond !== this._beyondTo) {
      this._beyond = ease(this._beyond, this._beyondTo, 0.7);
      set.smoke.setBeyond(this._beyond);
    }
  }

  /** Where the nozzle is and where it points: in the hero's hand, in both hands on the fire, or on the floor. */
  _placeHose(dt) {
    const set = this.set;
    if (this.hose === 'hook') return;
    if (this.hose === 'floor') {
      // lying on the floor, running, it writhes a little
      const k = this._flow * 0.05;
      _dir.set(this._nozzleDir.x, this._nozzleDir.y + k * Math.sin(this._clock * 9), this._nozzleDir.z + k * 1.6 * Math.sin(this._clock * 6.3)).normalize();
      set.hose.setNozzle(this._nozzle, _dir);
      return;
    }
    const hero = this.hero;
    if (this.hose === 'spray') {
      // both hands on it: the stream goes where the task's aim is, raised a little for the fall of the water
      const t = this.sprayTask;
      hero.getBonePosition('handL', _pos);
      this.room.worldToLocal(_pos);
      _aim.set(BX, 1.05 + 0.85 * t.sy + 0.2, DOOR.halfZ * 0.95 * t.sx);
      _dir.copy(_aim).sub(_pos).normalize();
      _pos.addScaledVector(_dir, 0.12);
      set.hose.setNozzle(_pos, _dir);
      return;
    }
    // carried in the right hand, pointing at the floor ahead
    hero.getBonePosition('handR', _pos);
    this.room.worldToLocal(_pos);
    const h = this.player.heading;
    _dir.set(Math.sin(h), -0.55, Math.cos(h)).normalize();
    _pos.addScaledVector(_dir, 0.1);
    set.hose.setNozzle(_pos, _dir);
    void dt;
  }

  _updateTom(dt) {
    const c = this.companion;
    const tom = this.tom;
    const p = this.player.position;
    const near = Math.hypot(c.position.x - p.x, c.position.z - p.z) < 2.2 && c.speed < 0.3;
    c.lookAt = near && !c.crouch ? this.hero.getBonePosition('head', _b) : null;
    c.update(dt);
    tom.update(dt);
    this.torch.carry(tom, this.room, null, dt);
  }

  _onStep(e) {
    this.game.audio.play('stepDry', { volume: e.running ? 1 : 0.7, pitch: 0.92 + Math.random() * 0.16 });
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
    if (at(beat) > at('smoke')) this._said.sawHose = this._said.low = this._said.galley = true;
    this.player.inputEnabled = true;
    this.player.jumpEnabled = true;
    this.things.enabled = true;
    this.cam.enabled = true;
    this.cam.yaw = BOW;
    this.cam.snap();
    this._refreshObjectives();
    if (beat === 'valve') this._valveSequence();
    return true;
  }

  dispose() {
    if (this._disposed) return;
    super.dispose();
    const { audio } = this.game;
    audio.stopLoop('fire', { fade: 0.4 });
    audio.stopLoop('hose', { fade: 0.2 });
    this._offStep?.();
    this._offBlur?.();
    this.player.dispose();
    this.cam.dispose();
    this.companion.dispose();
    this.torch.dispose();
    this.tom.group.removeFromParent();
    this.tom.dispose();
    this.hero.dispose();
    this.set.dispose();
  }
}
