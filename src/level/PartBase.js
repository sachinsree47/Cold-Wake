// =====================================================================================================
// PartBase - what every part of the game from Part 3 on shares: the level clock, scripted waits, the queue of
// subtitle lines, composed camera shots, pausing, the key strip, health, being hurt, dying, and tearing down.
// (Parts 1 and 2 were written before it and carry their own copies of the same plumbing.)
//
// A part extends this class and provides:
//   PLAYING: Set<phase>               phases during which the clock of the part runs and the hero can be hurt
//   PAUSABLE: Set<phase>              phases during which Esc / P pauses
//   setGroup: Object3D                (getter) the set's group: positions passed to _mark are local to it
//   gameOver: { title, reason }       (getter) what the game-over screen says
// and calls from its update(dt):      if (!this._beginFrame(dt)) return;   ...its own frame...   this._endFrame(dt);
//
// CONTRACT (the part of a level's contract that is the same for every part)
//   scene, camera, phase, beat, time, health, things (Interactables), task
//   onRestart(checkpoint | null), onQuit, onContinue, onNextPart     set by the state
//   dispose()                         subclasses override and call super.dispose() first
//
// PLUMBING for subclasses
//   _say(text, duration = 2.6, urgent = false, who = null)     a subtitle line; who = { speaker, role } for anyone
//                                     but the hero. Lines queue behind one another unless urgent.
//   _wait(seconds) -> Promise         level time (stops while paused); _after(seconds, fn)
//   _still(phase)                     the sequence that awaited may go on: not disposed, still in `phase`
//   _once(id)                         true the first time it is asked for `id` (cleared by _forget())
//   _setShots(shots) / _endShots(blend)     composed shots (shots.js), then back to the chase camera
//   _mark(x, y, z, label)             the objective marker on a point of the set
//   _project(x, y, z, out)            where a point of the set is on the screen: out = { x, y, onScreen } (CSS px)
//   _hand(on)                         give the mouse to a hand task (the left button and the cursor are the task's, the
//                                     system cursor is hidden) or back to the camera (and clear the hand's HUD)
//   _pointerAt(x, y, z, radiusPx)     how far the mouse is from a point of the set, in radii (<= 1: on it)
//   _hurt(amount, cause)              damage, the red edge
//   _danger(dt, level 0..1)           the red edge and the heartbeat for this frame
//   _die()                            the part is lost: fade, the game-over screen, retry from the checkpoint
//   _updateKeys()                     the key strip
// =====================================================================================================

import * as THREE from 'three';
import { fill } from '../core/profile.js';
import { Health } from '../core/health.js';
import { getProgress } from '../core/progress.js';
import { lerp } from '../core/mathx.js';
import { makeSnapshot } from '../tasks/index.js';
import { Interactables } from './Interactables.js';
import { placeShot, shotAt } from './shots.js';
import { markerPosition } from './marker.js';
import { SPEAKER } from './script.js';

const _v = new THREE.Vector3();
const _mark = { x: 0, y: 0, onScreen: false };

export class PartBase {
  constructor(game) {
    this.game = game;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030405);
    this.camera = game.makeCamera();
    this.phase = 'roam';
    this.beat = '';
    this.time = 0;
    this.health = new Health();
    this.things = new Interactables();
    this.task = null;
    this.onRestart = null;
    this.onContinue = null;
    this.onQuit = null;
    this.onNextPart = null;

    this._disposed = false;
    this._clock = 0;
    this._waits = [];
    this._snap = makeSnapshot();
    this._lines = { queue: [], until: 0 };
    this._shots = null;
    this._shotT = 0;
    this._said = {};
    this._hurtFlash = 0;
    this._heartbeat = 0;
    this._slips = 0;
  }

  // ------------------------------------------------------------------------------------------- the frame

  /** Start of update(dt). False = nothing more this frame (torn down, paused, or the pause menu has just opened). */
  _beginFrame(dt) {
    const { game } = this;
    const { input, ui } = game;
    if (this._disposed) return false;
    if (game.paused) {
      this._updateKeys();
      return false;
    }
    this._clock += dt;
    game.audio.setContext?.({ part: this.part ?? game.stateName, beat: this.beat, phase: this.phase });
    this._tickWaits(dt);
    this._tickLines();
    if (this.PAUSABLE.has(this.phase) && input.wasPressed('pause') && !ui.modal) {
      input.consume('pause');
      this._pause();
      return false;
    }
    if (this.PLAYING.has(this.phase)) this.time += dt;
    return true;
  }

  /** Health for this frame: recovery, the bar, death. Call once the part has done its own damage. */
  _updateHealth(dt) {
    const h = this.health;
    if (!this.PLAYING.has(this.phase)) return;
    if (h.hurt > 0) this._hurtFlash = 1;
    this.game.ui.setHealth(h.fraction);
    if (h.dead) this._die();
    else h.update(dt);
  }

  /** The camera for this frame: a composed shot if one is running, else the chase camera. */
  _updateCamera(dt, room, cam) {
    if (this._shots) {
      this._shotT += dt;
      placeShot(this.camera, room, shotAt(this._shots, this._shotT), this._shotT, -Infinity, this.game.shake);
    } else if (cam.enabled) cam.update(dt);
  }

  // ------------------------------------------------------------------------------------------- words

  _say(text, duration = 2.6, urgent = false, who = null) {
    const L = this._lines;
    if (urgent) L.queue.length = 0;
    if (urgent || !this._lineBusy()) this._showLine(text, duration, urgent, who);
    else L.queue.push({ text, duration, who });
  }

  _lineBusy() {
    return this.game.ui.speaking || this._clock < this._lines.until;
  }

  _showLine(text, duration, urgent = false, who = null) {
    const { ui } = this.game;
    ui.showSubtitle(fill(text), { speaker: who ? who.speaker : SPEAKER(), duration, role: who ? who.role || 'other' : 'hero', urgent });
    this._lines.until = this._clock + (ui.speaking ? 0.3 : duration + 0.35);
  }

  _tickLines() {
    const L = this._lines;
    if (L.queue.length && !this._lineBusy()) {
      const next = L.queue.shift();
      this._showLine(next.text, next.duration, false, next.who);
    }
  }

  _hush() {
    this._lines.queue.length = 0;
  }

  // ------------------------------------------------------------------------------------------- time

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

  _once(id) {
    if (this._said[id]) return false;
    this._said[id] = true;
    return true;
  }

  _forget() {
    this._said = {};
  }

  // ------------------------------------------------------------------------------------------- camera, HUD

  _setShots(shots) {
    this._shots = shots;
    this._shotT = 0;
    if (this.cam) this.cam.enabled = false;
  }

  _endShots(blend) {
    if (!this._shots) return;
    this._shots = null;
    if (!this.cam) return;
    this.cam.enabled = true;
    if (blend > 0) this.cam.blendFromCurrent(blend);
    else this.cam.snap();
  }

  /** Point at a spot of the set: a gem on it in view, an arrow at the edge of the screen when it is not. */
  _mark(x, y, z, label) {
    const { ui, viewport } = this.game;
    _v.set(x, y, z);
    this.setGroup.localToWorld(_v);
    ui.setMarker(markerPosition(this.camera, _v, viewport, _mark), { label });
  }

  /** Where a point of the set is on the screen (CSS px). The camera must have been placed for the frame. */
  _project(x, y, z, out = { x: 0, y: 0, onScreen: false }) {
    _v.set(x, y, z);
    this.setGroup.localToWorld(_v);
    return markerPosition(this.camera, _v, this.game.viewport, out);
  }

  /** The mouse becomes a hand (a task owns its left button and draws its cursor), or goes back to the camera. */
  _hand(on) {
    const { input, ui } = this.game;
    this._handOn = !!on;
    input.setPointerMode(on ? 'aim' : 'look');
    if (!on) {
      ui.setCursor(null);
      ui.setSpots(null);
      ui.setRing(null);
    }
  }

  /** How far the mouse is from a point of the set, in radii of `radiusPx` (<= 1 is on it; Infinity off screen). */
  _pointerAt(x, y, z, radiusPx = 46) {
    const p = this.game.input.pointer;
    this._project(x, y, z, _mark);
    if (!_mark.onScreen || !p.inside) return Infinity;
    return Math.hypot(p.x - _mark.x, p.y - _mark.y) / radiusPx;
  }

  _pause() {
    const { game } = this;
    const { ui } = game;
    game.setPaused(true);
    // the menu wants the ordinary cursor back; a hand task takes it again on resume
    const hand = !!this._handOn;
    if (hand) game.input.setPointerMode('look');
    ui.showPause({
      onResume: () => {
        ui.hidePause();
        game.setPaused(false);
        if (hand && this._handOn && !this._disposed) game.input.setPointerMode('aim');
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

  // ------------------------------------------------------------------------------------------- harm

  _hurt(amount, cause) {
    this.health.damage(amount, cause);
    this._hurtFlash = 1;
  }

  /** The red edge of the screen and the heartbeat: the larger of `level` and the flash of a recent hurt. */
  _danger(dt, level = 0) {
    const { ui, audio } = this.game;
    this._hurtFlash = Math.max(0, this._hurtFlash - dt * 2.2);
    const danger = Math.max(level, this._hurtFlash * 0.7);
    ui.setDanger(danger);
    if (danger > 0.25) {
      this._heartbeat -= dt;
      if (this._heartbeat <= 0) {
        audio.play('heartbeat', { intensity: danger });
        this._heartbeat = lerp(1.05, 0.42, danger);
      }
    }
  }

  async _die() {
    if (this.phase === 'dead' || this.phase === 'complete') return;
    const { ui, audio } = this.game;
    this.phase = 'dead';
    this.task = null;
    this._hand(false);
    if (this.player) this.player.inputEnabled = false;
    this.things.enabled = false;
    ui.hideMash();
    ui.showPrompt(null);
    ui.setMarker(null);
    ui.clearSubtitle();
    this._hush();
    audio.play('gameOver');
    audio.stopMusic({ fade: 2 });
    await ui.fade(1, 2.2);
    if (this._disposed) return;
    ui.showHUD(false);
    ui.setBreath(null);
    const over = this.gameOver;
    ui.showGameOver({
      title: fill(over.title),
      reason: fill(over.reason),
      onRetry: () => this.onRestart?.(getProgress().checkpoint), // from the last checkpoint
      onMenu: () => this.onQuit?.(),
    });
  }

  // ------------------------------------------------------------------------------------------- teardown

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    const { ui, audio } = this.game;
    for (const w of this._waits.splice(0)) w.resolve();
    this.things.clear();
    this._hand(false);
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
    this.scene.fog = null;
  }
}
