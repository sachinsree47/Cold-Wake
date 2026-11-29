// IntroCutscene - chapter 1, beat 1, "The knock" (Level1Cabin phase 'intro').
//
// It begins THROUGH THE HERO'S EYES. The film left them asleep in the cabin; here the screen is the inside of their
// eyelids. Someone comes to the door: knocking, a muffled voice, three hammer blows, a scrape of chalk, footsteps
// going away - and each sound drags the eyes half open for a moment (the ceiling and the swinging lamp, then the
// cabin door, out of focus) before the tablets close them again. Then the lurch: the eyes snap open, the view
// rises as the hero sits up and looks round a cabin with water across its floor.
// Only then, on a blink, does the picture cut to the cabin from outside: the feet go down into water over the knee
// and are snatched back, go down again, and the hero stands in it with both hands to the head ("What's
// happening?!") before the first clear thought, the look at the door and the hand-over to the chase camera.
// (What the sounds were is learnt in the corridor: a wedge under the door, and "C-47 CLEAR" chalked on it.)
//
//   new IntroCutscene(level)   level: Level1Cabin (uses its pieces and its _say / _lurch / _addFrameLeak helpers)
//   begin()                    put the sleeper on the bed, close the letterbox and the eyes, take the camera
//   update(dt)                 runs the cues; calls level._beginPlay() at the end
//   drive(dt)                  places the THREE camera and the eyelids. The level calls it AFTER the hero has been
//                              animated for the frame, so the first-person view sits exactly at the eyes
//   skip()                     jump to the end (Enter, once skippable)
//   t, duration, skippable, finished, firstPerson (the view is still the hero's own),
//   floodLevel (the creeping water level the level should show)
//
// Everything is driven from update(dt) / drive(dt), so tearing the level down mid-way simply stops it.

import * as THREE from 'three';
import { CABIN, GAME } from '../config.js';
import { clamp, damp, lerp } from '../core/mathx.js';
import { roomToWorld } from '../core/attitude.js';
import { KNOCK_SPEAKER, LINES, WATER } from './script.js';
import { placeShot, shotAt } from './shots.js';

const WAKE = 11.0; // the lurch
const UP = WAKE + 0.25; // the `wakeUp` clip starts here; its own times (characters/clips.js WAKE_KEYS) are added to it
const FEET = UP + 3.65; // both feet go into the water...
const RECOIL = UP + 3.95; // ...and are snatched back out of it
const FEET_AGAIN = UP + 5.1; // down again, on purpose this time
const CLUTCH = UP + 6.6; // standing in it, hands to the head
const STEADY = UP + 8.6; // the clip is over: on the feet, the shaking dying away
export const HANDOVER = STEADY + 4.6;
/** The cut from the hero's eyes to the cabin seen from outside (behind a blink): sitting up, legs swinging out. */
export const POV_END = FEET - 0.45;

// ---- through the hero's eyes ---------------------------------------------------------------------------------
// The eyelids: [time, open 0..1, blur px], eased from key to key.
const LIDS = [
  [0, 0, 14],
  [1.5, 0, 14],
  // a first flutter: the ceiling, the lamp swinging, nothing in focus
  [2.05, 0.3, 13],
  [2.45, 0.2, 13],
  [2.95, 0, 14],
  // the knocking and the voice drag them open again: the head rolls toward the door
  [3.55, 0, 11],
  [4.05, 0.46, 10],
  [4.6, 0.36, 9],
  [4.85, 0.44, 9],
  [5.35, 0, 11],
  // the hammer: every blow a little wider
  [5.6, 0, 9],
  [5.85, 0.4, 8],
  [6.0, 0.3, 8],
  [6.12, 0.52, 7],
  [6.5, 0.4, 7],
  [6.68, 0.62, 6],
  [7.5, 0.5, 6.5],
  [8.3, 0, 9],
  // the footsteps go away and the tablets win
  [9.2, 0, 10],
  [9.65, 0.22, 11],
  [10.2, 0, 13],
  // the lurch: wide awake, blinking the sleep away while the room comes into focus
  [UP, 0, 10],
  [UP + 0.16, 1, 9],
  [UP + 0.62, 1, 6],
  [UP + 0.72, 0.08, 6],
  [UP + 0.9, 1, 5],
  [UP + 1.7, 1, 1.6],
  [UP + 1.78, 0.1, 1.5],
  [UP + 1.95, 1, 1],
  [UP + 2.6, 1, 0],
  // the cut to the cabin is hidden behind a blink
  [POV_END - 0.2, 1, 0],
  [POV_END - 0.03, 0, 0],
  [POV_END + 0.05, 0, 0],
  [POV_END + 0.3, 1, 0],
];
const LIDS_END = LIDS[LIDS.length - 1][0];

// Where the eyes look: [time, x, y, z (cabin-local), roll in degrees]. The view moves from one to the next and is
// smoothed on top, so it drifts the way a head does rather than panning like a camera.
const LOOK = [
  [0, 1.0, 2.45, 0.7, -14], // on the back: the ceiling, the lamp at the bottom of the picture
  [3.1, 1.2, 2.45, 0.9, -10],
  [3.9, -1.5, 1.25, -2.2, 24], // the head rolls on the pillow toward the door
  [5.4, -1.45, 1.2, -2.2, 22],
  [6.7, -1.5, 1.1, -2.2, 20],
  [8.4, -1.3, 1.3, -2.0, 23],
  [9.3, 0.6, 2.3, 0.2, -6], // ...and back
  [UP, 0.9, 2.45, 0.6, -8],
  [UP + 0.5, 0.2, 2.25, 0.1, 0], // startled: the lamp swinging and flickering overhead
  [UP + 1.25, -0.6, 1.2, -0.7, 3], // up on the elbows: the cabin
  [UP + 2.0, -1.4, 0.75, -1.9, 0], // sitting: the door, and water right across the floor
  [UP + 2.6, 0.3, 0.3, -0.2, -2],
  [POV_END, 1.35, 0.25, 0.45, 0], // over the edge of the bed, where the feet are about to go
];

const EYE_LAMBDA = 20; // how closely the view follows the head
const LOOK_LAMBDA = 5.5; // how lazily the gaze follows its target

// ---- the cabin from outside ----------------------------------------------------------------------------------
// Cabin-local shots (see shots.js), from the blink on.
const SHOTS = [
  // close on the edge of the bed, from the room: the feet go into the water, are snatched back, go down again
  { start: POV_END, end: CLUTCH - 0.5, from: { pos: [0.75, 0.95, -0.25], look: [1.55, 0.62, 0.95] }, to: { pos: [0.95, 1.05, -0.1], look: [1.55, 0.8, 0.95] } },
  // face on: standing in it, shaking, hands to the head, looking round the cabin
  { start: CLUTCH - 0.5, end: STEADY + 0.5, from: { pos: [1.15, 1.5, -1.0], look: [1.55, 1.48, 0.92] }, to: { pos: [1.3, 1.52, -0.65], look: [1.55, 1.5, 0.92] } },
  // from behind, over the bed: the hero looks at the door and takes the first steps toward it
  { start: STEADY + 0.5, end: HANDOVER + 0.01, from: { pos: [2.5, 1.74, 1.86], look: [-0.9, 0.98, -1.6] }, to: { pos: [2.4, 1.78, 1.7], look: [-1.1, 1.1, -2.0] } },
];

/** Where the hero looks on standing: most of the way from straight ahead (-Z) toward the cabin door. */
export const DOOR_GAZE = lerp(
  -Math.PI,
  Math.atan2(CABIN.anchors.doorStand.x - CABIN.anchors.bedStand.x, CABIN.anchors.doorStand.z - CABIN.anchors.bedStand.z),
  0.6,
);

/**
 * Where control is handed over: out on the rug, facing the door, so the chase camera has the whole diagonal of the
 * cabin behind the hero (it sits above the foot of the bed, clear of the bedside lamp) and the first frame shows the
 * hero, the room and the door to the right of the head.
 */
const START_X = 0.35;
const START_Z = -0.05;
export const START_SPOT = {
  x: START_X,
  z: START_Z,
  heading: Math.atan2(CABIN.anchors.doorStand.x - START_X, CABIN.anchors.doorStand.z - START_Z),
};

const _eye = new THREE.Vector3();
const _raw = new THREE.Vector3();
const _out = [0, 0, 0, 0];

/**
 * Sample a key table [[t, v1, v2, ...], ...] at time t into out (v1, v2, ...). eased: smooth-step from key to key
 * (each key is reached and left at rest); otherwise straight lines.
 */
export function sampleKeys(keys, t, out, eased = true) {
  const n = keys.length;
  let i = 0;
  while (i < n - 1 && t >= keys[i + 1][0]) i++;
  const a = keys[i];
  const b = keys[Math.min(n - 1, i + 1)];
  let k = b[0] > a[0] ? clamp((t - a[0]) / (b[0] - a[0])) : 0;
  if (eased) k = k * k * (3 - 2 * k);
  for (let j = 1; j < a.length; j++) out[j - 1] = a[j] + (b[j] - a[j]) * k;
  return out;
}

/** The eyelids at intro time t: { open 0..1, blur px } (exported for the tests). */
export function lidsAt(t) {
  if (t >= LIDS_END) return { open: 1, blur: 0 };
  sampleKeys(LIDS, t, _out);
  return { open: clamp(_out[0]), blur: Math.max(0, _out[1]) };
}

export class IntroCutscene {
  constructor(level) {
    this.level = level;
    this.t = 0;
    this.duration = HANDOVER;
    this.finished = false;
    this._cue = 0;
    this._pov = { eye: new THREE.Vector3(), look: new THREE.Vector3(), roll: 0, live: false };
    this._lidsOff = false;
    const L = level;
    const ui = L.game.ui;
    const audio = L.game.audio;
    const door = L.cabin.door;
    // the door is aft and inboard of the bed: the sounds come from the left of the picture
    const knock = (intensity) => () => {
      audio.play('doorKnock', { intensity, pan: -0.35 });
      door.shove(0.12 * intensity);
    };
    const blow = (intensity) => () => {
      audio.play('hammer', { intensity, pan: -0.35 });
      door.shove(0.3 * intensity);
      L.game.shake.add(0.05);
    };
    const step = (volume, pan) => () => audio.play('stepWet', { volume, pan, pitch: 0.9 });
    // the hero's feet breaking the surface beside the bed, and the wet line it leaves on the legs
    const feet = (strength) => {
      const s = CABIN.anchors.bedStand;
      L.flood.splash(s.x - 0.1, s.z - 0.05, strength);
      L.flood.splash(s.x + 0.12, s.z - 0.02, strength * 0.8);
      L.hero.setWetLevel(L.flood.depthAt(s.x, s.z));
    };
    this._cues = [
      [0.8, () => ui.showCard({ kicker: GAME.chapter, title: GAME.levelName, duration: 4.4, position: 'lower' })],
      [1.0, () => ui.showSkipHint('ENTER  Skip')],
      [1.6, () => audio.play('drip', { volume: 0.8 })],
      // someone at the door
      [2.7, knock(0.9)],
      [3.3, () => ui.showSubtitle(LINES.knock, { speaker: KNOCK_SPEAKER, duration: 2.1, role: 'voice' })],
      [4.5, knock(0.6)],
      // no answer: the wedge goes in under the door, three blows
      [5.5, blow(0.8)],
      [6.05, blow(0.9)],
      [6.6, blow(1)],
      // the chalk
      [7.3, () => audio.play('chalk', { intensity: 0.8, pan: -0.35 })],
      // ...and away down the corridor
      [8.5, step(0.5, -0.45)],
      [8.95, step(0.4, -0.6)],
      [9.4, step(0.28, -0.75)],
      [9.85, step(0.18, -0.9)],
      // the ship lurches and the hero wakes
      [WAKE, () => {
        L._lurch(0.9);
        L._addFrameLeak('hinge');
        audio.play('woodCrack', { intensity: 0.35, volume: 0.6 });
      }],
      // woken with a start, shaking: the cold, the tablets, the fright
      [UP, () => {
        L.hero.setEyesClosed(false);
        L._shiver = L._shiverTo = 0.9;
        L.player.playAction('wakeUp', { fade: 0 });
      }],
      [UP + 0.3, () => audio.play('gasp')],
      [UP + 0.9, () => L._say(LINES.what, 1.9, true)],
      // out of the hero's eyes (the picture is black for an instant: the blink)
      [POV_END, () => this._endFirstPerson()],
      // the feet go down - into water over the knee
      [FEET, () => {
        feet(0.9);
        audio.play('splash', { intensity: 0.6 });
        L.game.shake.add(0.12);
      }],
      [RECOIL, () => {
        audio.play('gasp', { pitch: 1.08 });
        L._shiverTo = 1;
      }],
      [FEET_AGAIN, () => {
        feet(0.6);
        audio.play('stepWade', { volume: 0.9 });
      }],
      [FEET_AGAIN + 0.5, () => audio.play('stepWade', { volume: 0.7, pitch: 0.94 })],
      // on the feet in it, hands to the head
      [CLUTCH + 0.1, () => {
        L._say(LINES.happening, 1.8, true);
        audio.play('heartbeat', { intensity: 0.8 });
      }],
      [CLUTCH + 0.85, () => audio.play('heartbeat', { intensity: 0.9 })],
      // the hands come down: the shaking dies away and does not come back
      [STEADY - 0.4, () => {
        L._shiverTo = 0;
      }],
      [STEADY + 0.2, () => L._say(LINES.flooding, 2.4, true)],
      [STEADY + 2.2, () => L.player.face(DOOR_GAZE, { duration: 0.8 })],
      [STEADY + 2.5, () => L._say(LINES.getOut, 2.2, true)],
      [STEADY + 2.9, () => L.player.walkTo(START_SPOT.x, START_SPOT.z, { speed: 0.95, heading: START_SPOT.heading })],
    ];
  }

  get skippable() {
    return !this.finished && this.t > 1;
  }

  /** The picture is still what the hero sees. */
  get firstPerson() {
    return !this.finished && this.t < POV_END;
  }

  /** The water creeps up to the gameplay start level while the hero sleeps. */
  get floodLevel() {
    return lerp(WATER.sleep, WATER.start, Math.min(1, this.t / HANDOVER));
  }

  begin() {
    const L = this.level;
    const { ui } = L.game;
    const s = CABIN.anchors.bedStand;
    L.cam.enabled = false;
    L.player.inputEnabled = false;
    L.player.teleport(s.x, s.z, s.ry);
    L.hero.setEyesClosed(true);
    L.hero.setFirstPerson?.(true);
    L.player.playAction('sleep', { loop: true, fade: 0 });
    ui.showHUD(false);
    ui.setLetterbox(true, 0);
    ui.setEyes?.(0, LIDS[0][2]);
    this.drive(0);
  }

  update(dt) {
    if (this.finished) return;
    this.t += dt;
    while (this._cue < this._cues.length && this.t >= this._cues[this._cue][0]) this._cues[this._cue++][1]();
    if (this.t >= HANDOVER) this._finish();
  }

  /** Camera and eyelids for this frame (after the hero has been posed). */
  drive(dt) {
    if (this.finished) return;
    const L = this.level;
    const ui = L.game.ui;
    if (this.t < LIDS_END) {
      const lids = lidsAt(this.t);
      ui.setEyes?.(lids.open, lids.blur);
    } else if (!this._lidsOff) {
      this._lidsOff = true;
      ui.setEyes?.(1, 0);
    }
    if (this.t < POV_END) this._driveEyes(dt);
    else placeShot(L.camera, L.room, shotAt(SHOTS, this.t), this.t, L.flood.level + 0.16, L.game.shake);
  }

  /** The camera at the hero's eyes, looking where the script says, the head's own movement carrying it. */
  _driveEyes(dt) {
    const L = this.level;
    const pov = this._pov;
    const camera = L.camera;
    L.hero.getBonePosition('eyes', _eye);
    sampleKeys(LOOK, this.t, _out, false);
    roomToWorld(L.room, _out[0], _out[1], _out[2], _raw);
    const roll = _out[3];
    // behind closed lids (and on the very first frames) there is nothing to smooth: start from where things are
    if (!pov.live || !(dt > 0) || this.t < 1.2) {
      pov.eye.copy(_eye);
      pov.look.copy(_raw);
      pov.roll = roll;
      pov.live = true;
    } else {
      const ke = 1 - Math.exp(-EYE_LAMBDA * dt);
      const kl = 1 - Math.exp(-LOOK_LAMBDA * dt);
      pov.eye.lerp(_eye, ke);
      pov.look.lerp(_raw, kl);
      pov.roll = damp(pov.roll, roll, LOOK_LAMBDA, dt);
    }
    camera.position.copy(pov.eye);
    camera.up.set(0, 1, 0);
    camera.lookAt(pov.look);
    camera.rotateZ((pov.roll * Math.PI) / 180);
    L.game.shake?.apply(camera);
    camera.updateMatrixWorld();
  }

  _endFirstPerson() {
    this.level.hero.setFirstPerson?.(false);
  }

  skip() {
    if (!this.skippable) return;
    const L = this.level;
    L.hero.setEyesClosed(false);
    L._shiver = L._shiverTo = 0;
    L.player.clearAction({ fade: 0.1 });
    L.player.teleport(START_SPOT.x, START_SPOT.z, START_SPOT.heading);
    L.game.ui.clearSubtitle();
    // An early skip would otherwise leave the chapter card playing out over gameplay (an empty card replaces it).
    if (L.game.ui.state.card) L.game.ui.showCard({ title: '', duration: 0 });
    L._addFrameLeak('hinge'); // skipped before the lurch cue: same leaks as a restart
    this._finish();
  }

  _finish() {
    this.finished = true;
    const L = this.level;
    this._endFirstPerson();
    L.game.ui.setEyes?.(1, 0);
    L.game.ui.showSkipHint(null);
    L._beginPlay({ blend: 1.5 });
  }
}
