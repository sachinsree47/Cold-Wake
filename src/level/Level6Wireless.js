// =====================================================================================================
// Level6Wireless - Part 6, "The Wireless Room" (the second part of chapter 3, "The Message"): Hale pinned face down
// under the fallen tuning cabinet; its end heaved up while the boy drags him clear, then let fall; up the rungs and out
// on to the roof of a ship going down by the head, in the gale: the whipping aerial wire caught (it takes the hero off
// the feet down the slope to the rail: a scene), hauled back up to its post and made fast (a gust goes over: a scene);
// SOS and the ship's position sent in Morse with the mouse button as the key; the reply that begins, and the mast
// coming down through the skylight.
// (Rewritten on 28 Nov 2026: see script6.js for why. WP35, 29 Nov 2026: the cabinet, Hale's performance, the slope,
// the sinking ship seen from the roof, the two action scenes on the roof.)
//
// WP35 NOTES
//   - People stand nearly upright in the world on the sloping floor (_stand, UPRIGHT), not square to it; figures on
//     the floor (Hale face down or kneeling, the hero skidding) stay square to it.
//   - Faces and jaws: _face(fig, name, k) calls Humanoid.setExpression if this build has it; _showLine sets the
//     speaker's setTalking on while the line is up.
//   - The scenes on the roof run frame by frame from update() in level time (_updateYank), never as an awaited loop of
//     1/60 s waits (those run slow at a low frame rate and stall under the Node tests).
//   - debug.freeze(on) / debug.step(seconds) take stills of a moving scene frame by frame; debug.catchWire() starts the
//     drag scene where the hero stands.
//
// CONTRACT (used by states/Level6State.js and the tests):
//   new Level6Wireless(game)
//   async build()                     the set and its roof, the hero, Tom and his torch, Hale, the camera
//   scene, camera
//   start({ checkpoint, carry })      begin the part, or take it up again at 'roof' | 'sos' | 'position'
//   update(dt)
//   phase: 'intro' | 'roam' | 'lift' | 'freed' | 'climb' | 'wire' | 'yank' | 'tie' | 'made' | 'blown' | 'take' |
//          'send' | 'reply' | 'leaving' | 'complete' | 'dead'
//   beat: one of script6.js BEATS6
//   time: number                      seconds of gameplay so far
//   onRestart(checkpoint | null), onQuit, onContinue, onReplayChapter     set by the state
//   room, wireless (WirelessRoom), hero, player, cam, tom, companion, torch, hale     the pieces, for the tests
//   health, things, task (the task in hand)
//   hatchTask, wireTask (GripTask), tieTask (TurnTask), morse (MorseTask: the whole message, SOS then the position)
//   onRoof: boolean                   the hero is up on the roof
//   gust: null | 'warn' | 'blow'      the wind on the roof
//   charge                            1 .. 0: the batteries (the clock of the key)
//   demo                              true while Hale is tapping a group out
//   debug: { info(), teleport(x, z, heading), skipTo(beat), winTask(), setCharge(k | null), arc(), sendGroup(),
//            gustNow(), calm(on), toRoof(), point(x, y, z), screen(what), freeze(on), step(seconds), catchWire() }
//   dispose()
// Objective ids in the HUD list: 'hatch', 'roof', 'key', 'send', 'leave'.
//
// HOW IT RUNS (docs/story.md, Part 6; data in script6.js). All positions are ROOM-LOCAL (origin at the middle of
// the floor, +X the bow, +Z starboard). The roof is the same x and z, its surface at y = ROOF_Y.
//   intro      through the door: Hale, bent over the desk under the hatch
//   lift       GripTask: the mouse takes the hatch's edge and pushes away to lift; the boy hauls Hale clear
//   climb      up the rungs and out of the skylight (scripted), and down again
//   roam       on the roof: walk; in a gust hold Shift to get down, or be blown toward the rail
//   wire       GripTask: click the wire's end as it whips past; haul it to the post, stroking the mouse; Shift in a gust
//   tie        TurnTask: the button held, circle the mouse round the post
//   send       MorseTask on the mouse button. For every group Hale first taps it out on the desk; then the key is
//              the player's. A wrong mark and that group is begun again. Now and then the set arcs: hand off the key.
//   reply      the receiver comes alive; the mast comes down; the set is dead. What Hale says.
//   roam       (beat 'leave') F at the door: out, with Tom, to the last boat. The chapter's results.
// THE BATTERIES NEVER WAIT: slowly from the start, fast once the key is in use.
// =====================================================================================================

import * as THREE from 'three';
import { CAMERA, CHAPTERS, PARTS, WIRELESS } from '../config.js';
import { applyAttitude } from '../core/attitude.js';
import { DEG, clamp, damp, lerp, mulberry32, smoothstep } from '../core/mathx.js';
import { fill, getProfile } from '../core/profile.js';
import { recordPart, retryHealth, saveCheckpoint } from '../core/progress.js';
import { WirelessRoom } from '../world/wireless/WirelessRoom.js';
import { CABINET, HALE_PINNED, RUNGS } from '../world/wireless/layout.js';
import { Humanoid } from '../characters/Humanoid.js';
import { CLIPS, DRAG6, HATCH6, POST as POST_POSE, WIRE as WIRE_POSE, climbOutOrigin } from '../characters/clips.js';
import { PlayerController } from '../player/PlayerController.js';
import { ThirdPersonCamera } from '../player/ThirdPersonCamera.js';
import { GripTask, MorseTask, TurnTask, readInput, toMorse } from '../tasks/index.js';
import { PartBase } from './PartBase.js';
import { Companion } from './Companion.js';
import { Torch } from './Torch.js';
import { ARC, ATTITUDE, BATTERY, BEATS6, FLOOD6, GAME_OVER6, GROUPS, GUST, HALE, HATCH, HINTS6, KEY, LINES6, OBJECTIVES6, SINK, SLOPE, TAP, TIE, TOM, UPRIGHT, WIRE } from './script6.js';

const CH = CHAPTERS[2]; // chapter 3
const PART = PARTS[5]; // part 6
const A = WIRELESS.anchors;
const R = WIRELESS.roof;
const SKY = WIRELESS.skylight;
const ROOF_Y = WIRELESS.height + 0.12; // the roof's surface
const DESK_X = WIRELESS.halfX - WIRELESS.desk.depth; // the desk's front edge
const PLAYING = new Set(['roam', 'lift', 'wire', 'tie', 'blown', 'send']);
const PAUSABLE = new Set([...PLAYING, 'intro', 'reply', 'climb', 'freed', 'made', 'yank']);
const MUSIC = { enter: 0.25, hatch: 0.55, roof: 0.8, sos: 0.6, position: 0.85, reply: 0.5, leave: 0.35 };
const at = (beat) => BEATS6.indexOf(beat);
const BOW = Math.PI / 2;
const REPLY = toMorse('MERIDIAN').groups.join(' '); // what comes back, as marks and gaps
const TORCH_LAMPS = 6;
const TORCH_DARK = 15;
// where people stand (room x, z, heading)
const PINNED = HALE_PINNED.group; // Hale face down under the cabinet (his figure's origin, under the hips; his head aft)
const DRAG_TO = HALE_PINNED.free; // where the boy has dragged him to: his shoulders out from under it
const HALE_KNEEL = { x: -0.18, z: 0.22, ry: 0.1 }; // up on his knees, clear of it, curled round the hand
const HALE_VIA = { x: 0.62, z: 0.7 }; // round the cabinet's top end on his way to the desk
const HALE_TAP = { x: DESK_X - 0.32, z: 0.52, ry: BOW }; // at the desk beside the key, tapping on it
const GRIP_AT = { x: -0.02, y: 0.4, z: 0.6 }; // where the boy has Hale's left wrist (Hale reaching up to him)
const TOM_PULL = { x: -0.42, z: 0.78 }; // hauling on it (he faces the wrist)
const TOM_BACK = { x: -0.55, z: -0.55, ry: 0.7 };
const HERO_BACK = { x: -0.35, z: 0.95, ry: 2.6 }; // after the cabinet is down: beside Hale, facing him
const LIFT_STAND = { x: CABINET.pivot.x0 + CABINET.dep / 2, z: 0.64, ry: Math.PI }; // at its top end, facing port
const LIFT_REACH = 0.45; // her feet are this far behind its handholds (they move toward the wall as it comes up: she steps in)
const DUTCH = 0.5; // on the roof the lens rolls and pitches half the way with the ship: the horizon tilts plainly, the deck still slopes
const LADDER = { x: SKY.x + SKY.size / 2 - 0.06 - 0.3, z: SKY.z, ry: BOW, top: ROOF_Y + 0.32 - 1.55 }; // at the rungs; the feet's height with the hands on the coaming
const COAMING = 0.32; // the skylight's coaming stands this far above the roof
// out of the skylight: the `climbOut` pose ends half a metre forward and to port of the opening's middle; the level
// carries the figure on from there to clear the coaming
const ROOF_OUT = { x: SKY.x + 0.65, z: SKY.z - 0.9, ry: BOW };
const POST = { x: R.post.x, y: ROOF_Y + R.post.y, z: R.post.z };
// The wire is caught where its end whips past (the first time). It takes the hero off the feet down the slope to the
// forward rail, where the left foot fetches up against the middle stanchion (x = the rail, z = 0; the figure faces the
// bow, so its left is -Z): from there it is hauled back up the slope to where the post is an arm's length ahead
// (`tieOff`), round the way clear of the post.
const STANCHION = { x: R.halfX - 0.08, z: 0 };
const WIRE_PATH = {
  from: R.anchors.wireStand,
  stanchion: { x: STANCHION.x - 0.03 - DRAG6.sole, z: STANCHION.z + 0.12 },
  via: { x: 1.0, z: 0.28 },
  to: { x: POST.x - POST_POSE.z, z: POST.z },
};

// Composed shots (room-local, see shots.js).
const INTRO_SHOTS = [
  // from the door: a man face down on the floor, a steel cabinet across his shoulders, its dials to the room
  { start: 0, end: 4.6, from: { pos: [-1.95, 1.58, -0.12], look: [0.45, 0.28, -0.12] }, to: { pos: [-1.6, 1.42, -0.16], look: [0.42, 0.28, -0.12] } },
  // down on the floor with him: his face, the weight on his shoulder, his arm going in under its edge
  { start: 4.6, end: 40, from: { pos: [-0.5, 0.36, -0.42], look: [0.3, 0.27, -0.1] }, to: { pos: [-0.44, 0.34, -0.38], look: [0.3, 0.27, -0.1] } },
];
const LIFT_SHOTS = [
  // low, aft and to port of him: his face; the cabinet's top end coming up off his shoulder with the hero's hands under
  // it and the hero's whole body in the heave behind; the boy hauling on his wrist at the right
  { start: 0, end: 400, from: { pos: [-1.3, 1.08, -1.05], look: [0.25, 0.48, 0.4] }, to: { pos: [-1.22, 1.02, -0.98], look: [0.25, 0.48, 0.4] } },
];
const HURT_SHOTS = [
  // in front of him, low: Hale up on his knees round his hand, the hero beside him, the cabinet down behind them
  { start: 0, end: 60, from: { pos: [1.0, 1.08, 1.12], look: [-0.15, 0.5, 0.32] }, to: { pos: [0.94, 1.04, 1.08], look: [-0.15, 0.52, 0.32] } },
];
/** The wire takes the hero off the feet (shot time 0 = the catch): low at the forward rail, back up the slope at her. */
const DRAG_SHOTS = [
  { start: 0, end: 1.5, from: { pos: [STANCHION.x - 0.35, ROOF_Y + 0.5, 1.45], look: [0.8, ROOF_Y + 0.9, -0.15] }, to: { pos: [STANCHION.x - 0.4, ROOF_Y + 0.46, 1.38], look: [1.6, ROOF_Y + 0.6, -0.05] } },
  // the fetch-up and the hold: close, beside her, her face and the foot on the stanchion, the mast beyond
  { start: 1.5, end: 3.0, from: { pos: [STANCHION.x - 1.45, ROOF_Y + 0.7, 1.45], look: [STANCHION.x - 0.35, ROOF_Y + 0.42, 0.05] }, to: { pos: [STANCHION.x - 1.5, ROOF_Y + 0.8, 1.38], look: [STANCHION.x - 0.4, ROOF_Y + 0.6, 0.05] } },
  // up, and back to it: higher, behind and to starboard, the slope down to the bow and the sea beyond her
  { start: 3.0, end: 60, from: { pos: [STANCHION.x - 2.4, ROOF_Y + 1.5, 1.35], look: [STANCHION.x, ROOF_Y + 0.6, -0.1] }, to: { pos: [STANCHION.x - 2.55, ROOF_Y + 1.6, 1.25], look: [STANCHION.x, ROOF_Y + 0.5, -0.1] } },
];
/** Made fast (shot time 0 = the last turn): low behind the post up the taut wire to the mast, then the gust on her. */
const MADE_SHOTS = [
  { start: 0, end: 1.4, from: { pos: [POST.x - 0.75, ROOF_Y + 0.75, POST.z + 0.95], look: [POST.x + 1.6, ROOF_Y + 1.85, POST.z - 0.45] }, to: { pos: [POST.x - 0.7, ROOF_Y + 0.7, POST.z + 0.9], look: [POST.x + 1.8, ROOF_Y + 2.2, POST.z - 0.45] } },
  { start: 1.4, end: 60, from: { pos: [POST.x + 1.75, ROOF_Y + 0.95, POST.z - 0.8], look: [POST.x - 0.45, ROOF_Y + 0.8, POST.z] }, to: { pos: [POST.x + 1.6, ROOF_Y + 1.05, POST.z - 0.72], look: [POST.x - 0.45, ROOF_Y + 1.05, POST.z] } },
];
const TAP_SHOTS = [
  // the key, and his left hand on it
  { start: 0, end: 60, from: { pos: [0.92, 1.3, -0.6], look: [1.75, 0.86, 0.28] }, to: { pos: [1.0, 1.24, -0.5], look: [1.75, 0.86, 0.28] } },
];
const SKY_SHOTS = [
  // from the floor, up the trunk of the open skylight: the night, the rain coming in
  { start: 0, end: 60, from: { pos: [-0.1, 0.55, 1.02], look: [SKY.x - 0.05, 2.6, SKY.z] }, to: { pos: [-0.2, 0.5, 0.98], look: [SKY.x - 0.05, 2.6, SKY.z] } },
];
const CLIMB_SHOTS = [
  // low, from by the door: up the rungs into the opening
  { start: 0, end: 60, from: { pos: [-1.95, 0.85, -0.95], look: [SKY.x + 0.2, 1.9, SKY.z] }, to: { pos: [-1.9, 0.8, -0.85], look: [SKY.x + 0.2, 2.1, SKY.z] } },
];
const OUT_SHOTS = [
  // on the roof, from forward of the skylight: head and arms come up over its forward edge, the funnel beyond
  { start: 0, end: 2.6, from: { pos: [1.3, ROOF_Y + 1.2, 1.35], look: [SKY.x + 0.35, ROOF_Y + 0.3, SKY.z - 0.2] }, to: { pos: [1.15, ROOF_Y + 1.3, 1.25], look: [SKY.x + 0.25, ROOF_Y + 0.5, SKY.z - 0.45] } },
  // from behind, forward down the sloping ship: the bridge, the mast, the bow going under, the boats' lanterns
  { start: 2.6, end: 60, from: { pos: [-2.7, ROOF_Y + 2.0, -1.5], look: [7, ROOF_Y + 0.4, 0.6] }, to: { pos: [-2.3, ROOF_Y + 1.85, -1.3], look: [7, ROOF_Y + 0.2, 0.8] } },
];
const SEND_SHOTS = [
  // over the hero's left shoulder: the key under the hand, Hale beside it tapping, the spark gap beyond
  { start: 0, end: 400, from: { pos: [-0.55, 1.78, -1.0], look: [1.6, 0.95, 0.42] }, to: { pos: [-0.35, 1.7, -0.95], look: [1.6, 0.95, 0.42] } },
];
const REPLY_SHOTS = [
  // the desk: the receiver's lamp, the two of them listening
  { start: 0, end: 6.6, from: { pos: [0.25, 1.5, -0.95], look: [1.95, 1.0, -0.2] }, to: { pos: [0.45, 1.45, -0.85], look: [1.95, 1.0, -0.2] } },
  // from the desk, aft and up: the skylight as the wreck comes down through it
  { start: 6.6, end: 10.2, from: { pos: [1.35, 1.15, -1.1], look: [SKY.x, 2.0, SKY.z] }, to: { pos: [1.3, 1.1, -1.05], look: [SKY.x, 1.8, SKY.z] } },
  // the room, from the door, after
  { start: 10.2, end: 60, from: { pos: [-1.95, 1.55, -0.9], look: [0.9, 1.25, 0.5] }, to: { pos: [-1.7, 1.45, -0.7], look: [0.9, 1.2, 0.5] } },
];

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _tip = new THREE.Vector3();
const _aim = new THREE.Vector3();
const _px = { x: 0, y: 0, onScreen: false };
const _UP = new THREE.Vector3(0, 1, 0);
const _spot = { x: 0, y: 0 };
const easeOutQ = (x) => 1 - (1 - x) * (1 - x);
const _cam = new THREE.Vector3();

export class Level6Wireless extends PartBase {
  constructor(game) {
    super(game);
    this.PLAYING = PLAYING;
    this.PAUSABLE = PAUSABLE;
    this.scene.background = new THREE.Color(0x040302);
    this.scene.fog = new THREE.FogExp2(0x070504, 0.03);
    this.beat = 'enter';
    this.charge = 1;
    this.demo = false;
    this.onRoof = false;
    this.gust = null;
    this.hatchTask = new GripTask(HATCH.grip);
    this.wireTask = new GripTask(WIRE.grip);
    this.tieTask = new TurnTask(TIE);
    this.morse = new MorseTask({ key: 'M', groups: GROUPS.groups, names: GROUPS.names, dash: KEY.dash, tooLong: KEY.tooLong });
    this.onReplayChapter = null;

    this._lost = 'battery';
    this._heldCharge = null;
    this._rng = mulberry32(6106);
    this._demo = null; // { pattern, i, next, t } while Hale taps a group out
    this._arcIn = ARC.first;
    this._arc = null; // { t, stage: 'warn' | 'arc', shocked }
    this._key = 0; // the key as it is drawn, 0 up .. 1 down
    this._tone = false;
    this._dead = false; // the set has died
    this._receive = null; // { t } while the reply is coming in
    this._door = 0;
    this._doorTo = 0;
    this._againAt = -99;
    this._cursorState = 'open';
    this._rig = { on: false, x: 0, y: 0, z: 0, heading: BOW };
    this._haleMode = 'pinned'; // 'pinned' | 'free' | 'tap'
    this._haleTap = 0; // his tapping fingers, 0 up .. 1 down
    this._haleCry = 0;
    this._tomPull = false;
    this._hatchOff = false;
    this._fast = false; // the wire is on its post
    this._gust = { in: GUST.first, t: 0, struck: false, k: 0.25 };
    this._calm = false;
    this._braced = false;
    this._wind = { x: -0.45, z: 0.89 }; // the way things are blown on the roof (from the set, if it says)
    this._flood = 0;
    this._handL = new THREE.Vector3();
    this._handR = new THREE.Vector3();
    this._footL = new THREE.Vector3();
    this._footR = new THREE.Vector3();
    this._tomL = new THREE.Vector3();
    this._tomR = new THREE.Vector3();
    this._haleR = new THREE.Vector3();
    this._haleL = new THREE.Vector3();
    this._wireAt = new THREE.Vector3();
    this._tieAngle = 0;
    this._haleHold = 0;
    this._torchDown = false; // Tom has stood his torch on the desk
    this._torchAt = new THREE.Vector3();
    this._torchAim = new THREE.Vector3();
    this._out = { ...ROOF_OUT };
    // (WP35) Hale's performance, the drag, the slope, the action beats
    this._hale = { strain: 0.4, lift: 0, turn: 0, shiftIn: HATCH.shift[0], drag: 0, kneel: 0, pain: 0.8, look: null };
    this._talk = { fig: null, until: 0 };
    this._dragged = false; // the wire has taken the hero to the forward rail (the haul begins there)
    this._regrip = false; // after the beat: the wire is held for the player until the button is down again
    this._yank = null; // the drag beat in progress: { t, x0, z0 }
    this._slope = { idle: 0, again: 0, slip: null };
    this._sinkT = 0;
    this._qTilt = { room: new THREE.Quaternion(), roof: new THREE.Quaternion() };
    this._qa = new THREE.Quaternion();
    this._down = new THREE.Vector2(1, 0); // downhill on the floor, room-local x z (unit)
    this._slopeK = 0; // sine of the floor's steepest slope

    this.debug = {
      teleport: (x, z, heading) => {
        this.player.teleport(x, z, heading);
        this._slope.idle = 0;
        this.cam.snap();
      },
      skipTo: (beat) => this._skipTo(beat),
      winTask: () => {
        if (!this.task) return false;
        this._demo = null;
        this.demo = false;
        this.task.win();
        return true;
      },
      setCharge: (k) => {
        this._heldCharge = k === null || k === undefined ? null : Number(k);
        if (this._heldCharge !== null) this.charge = this._heldCharge;
      },
      arc: () => {
        if (this.phase !== 'send' || this._arc) return false;
        this._arcNow = true;
        return true;
      },
      // send the group in hand correctly, at once (tests must not depend on fast fingers)
      sendGroup: () => {
        const m = this.morse;
        if (this.phase !== 'send' || m.complete) return false;
        this._demo = null;
        this.demo = false;
        m._locked = false;
        const marks = m.pattern.slice(m.index);
        for (const mark of marks) m._send(mark);
        this._afterMarks();
        return true;
      },
      gustNow: () => {
        if (!this.onRoof || this.gust) return false;
        this._gust.in = 0;
        return true;
      },
      calm: (on = true) => (this._calm = !!on), // no gusts or arcs of the level's own (tests set up their own)
      // stills frame by frame: freeze the game (the picture stays), then step the level on by level time
      freeze: (on = true) => (this.game.setPaused(!!on), this.game.paused),
      step: (seconds) => {
        const g = this.game;
        const was = g.paused;
        g.paused = false;
        for (let i = 0, n = Math.round(seconds * 60); i < n; i++) this.update(1 / 60);
        g.paused = was;
        return { phase: this.phase, yank: this._yank ? this._yank.t : null };
      },
      catchWire: () => {
        // (the wire caught where the hero stands, as if a hand had closed on it: the scene begins)
        if (this.phase !== 'wire') return false;
        this.wireTask.phase = 'held';
        this._dragBeat();
        return true;
      },
      // straight on to the roof, out of the skylight (tests, stills)
      toRoof: () => {
        if (this.beat !== 'roof') this._skipTo('roof');
        this._toRoof();
        this.player.teleport(this._out.x, this._out.z, this._out.ry);
        this.things.setEnabled('ladder', false);
        this.things.setEnabled('wire', true);
        this.cam.yaw = BOW;
        this.cam.snap();
        return true;
      },
      point: (x, y, z) => {
        this._project(x, y, z, _px);
        this.game.input.simulatePointer(_px.x, _px.y);
        return { x: _px.x, y: _px.y, onScreen: _px.onScreen };
      },
      /** Where something is on the screen now ({ x, y } in CSS px): 'hatch' (its edge) | 'wire' (its end) | 'post'. */
      screen: (what) => {
        if (what === 'hatch') {
          const e = this._edgePoint();
          _a.set(e.x, e.y, e.z);
        } else if (what === 'wire') this.wireless.roof.wire.tipPosition(_a);
        else _a.set(POST.x, POST.y, POST.z);
        this._project(_a.x, _a.y, _a.z, _px);
        return { x: _px.x, y: _px.y, onScreen: _px.onScreen, state: this._cursorState };
      },
      info: () => ({
        phase: this.phase,
        beat: this.beat,
        time: this.time,
        x: this.player.position.x,
        y: this.player.position.y,
        z: this.player.position.z,
        health: this.health.value,
        charge: this.charge,
        task: this.task ? this.task.progress : 0,
        onRoof: this.onRoof,
        gust: this.gust,
        braced: this._braced,
        hatch: this.wireless.hatch.lift,
        hatchOff: this._hatchOff,
        hale: this._haleMode,
        wire: { phase: this.wireTask.phase, progress: this.wireTask.progress, fast: this._fast, dragged: this._dragged, regrip: this._regrip },
        yank: this._yank ? this._yank.t : null,
        cabinet: this.wireless.hatch.angle,
        haleDrag: this._hale.drag,
        sea: this.wireless.roof.night.rise,
        slipping: !!this._slope.slip,
        tie: this.tieTask.wound,
        group: this.morse.group,
        index: this.morse.index,
        name: this.morse.name,
        pattern: this.morse.pattern,
        progress: this.morse.progress,
        demo: this.demo,
        arc: this._arc ? this._arc.stage : null,
        key: this._key,
        dead: this._dead,
        power: this.wireless.set.power,
        aerial: this.wireless.aerial.fallen,
        flood: this._flood,
        door: this._door,
        tom: { x: this.companion.position.x, z: this.companion.position.z, mode: this.companion.mode },
      }),
    };
  }

  get setGroup() {
    return this.wireless.group;
  }

  get gameOver() {
    return { title: 'Lost with the Meridian', reason: GAME_OVER6[this._lost] || GAME_OVER6.battery };
  }

  async build() {
    const game = this.game;
    this.room = new THREE.Group();
    this.room.name = 'RoomRoot';
    this.scene.add(this.room);
    this.wireless = new WirelessRoom(game, { trimDeg: ATTITUDE.trimDeg, listDeg: ATTITUDE.listDeg });
    const w = this.wireless;
    this.room.add(w.group);
    const air = w.atmosphere;
    const sky = w.roof.atmosphere || air;
    this._fogRoom = new THREE.FogExp2(air.fog.color, air.fog.density);
    this._fogRoof = new THREE.FogExp2(sky.fog.color, sky.fog.density);
    this._bgRoom = new THREE.Color(air.background);
    this._bgRoof = new THREE.Color(sky.background);
    this.scene.fog = this._fogRoom;
    this.scene.background = this._bgRoom.clone();
    applyAttitude(this.room, ATTITUDE.listDeg * DEG, ATTITUDE.trimDeg * DEG);
    this._attitude();
    // how far the sea is up the ship when the hero first sees it from the roof: over the boat deck's forward end
    this._sink0 = w.roof.riseFor(SINK.meet, 0, -ROOF_Y);
    w.roof.setVisible(false);
    if (w.roof.wind && w.roof.wind.dir) this._wind = { x: w.roof.wind.dir.x, z: w.roof.wind.dir.z };
    // where someone just out of the skylight stands (the set knows where its coaming is)
    const out = w.roof.anchors.out;
    if (out) this._out = { x: out.position.x, z: out.position.z, ry: BOW };
    this._out = { x: SKY.x + HATCH6.stand, z: SKY.z, ry: BOW }; // (WP35: where hatchOut stands her up, ahead of the opening)

    const ground = () => (this.onRoof ? ROOF_Y : 0);
    this.hero = new Humanoid({ preset: 'hero', female: getProfile().gender === 'f' });
    this.hero.setLifebelt(true);
    this.hero.setWet(1); // (straight out of the drowned deck)
    this.hero.setWetLevel(1.45);
    this.room.add(this.hero.group);
    this.player = new PlayerController(game, { humanoid: this.hero, collision: w.collision });
    this.player.ground = ground;
    this.cam = new ThirdPersonCamera(game, { camera: this.camera, collision: w.collision, room: this.room, fadeTarget: this.hero.group, maxY: WIRELESS.height - 0.1 });
    this.cam.floorAt = ground;
    this.cam.follow(this.player);

    this.tom = new Humanoid({ preset: 'boy' });
    this.tom.setWet?.(1);
    this.tom.setWetLevel?.(1.05);
    this.room.add(this.tom.group);
    this.companion = new Companion(game, { humanoid: this.tom, collision: w.collision });
    this.companion.target = this.player;
    this.torch = new Torch({ shadows: true, intensity: TORCH_LAMPS });
    this.torch.spillIntensity = 0.9;
    this.torch.setOn(1, true);
    this.room.add(this.torch.group);
    // a little light on the hero up on the roof (the night gives the rest)
    this.glow = new THREE.PointLight(0xcfd8ee, 0, 5, 1.6);
    this.room.add(this.glow);
    // the torch's spill on Hale's face where he lies (never hidden: 0 when not wanted)
    this.haleLight = new THREE.PointLight(0xffe2b8, 0, 1.8, 1.5);
    this.room.add(this.haleLight);

    // Hale, the operator; while he lies pinned his body is in the way (the cabinet's own box is the set's)
    this.hale = new Humanoid({ preset: 'crew', seed: 5 });
    this.room.add(this.hale.group);
    this._haleBoxes = [
      w.collision.addBox({ min: [-0.08, 0, -0.32], max: [CABINET.pivot.x0, 0.6, 0.46], tag: 'hale', blocksCamera: false }),
      w.collision.addBox({ min: [CABINET.pivot.x0 + CABINET.dep, 0, -0.26], max: [DESK_X, 0.4, 0.26], tag: 'hale', blocksCamera: false }),
    ];

    this._offStep = this.player.on('step', (e) => this._onStep(e));
    this._offBlur = game.events.on('blur', () => {
      if (!this._disposed && !game.paused && !game.ui.modal && PLAYING.has(this.phase)) this._pause();
    });
    const add = (id, spot, prompt, fn, radius = 1.0) => this.things.add({ id, position: { x: spot.x, z: spot.z }, radius, front: false, prompt, enabled: false, onInteract: fn });
    add('hatch', A.hatchStand, 'Lift it off him', () => this._liftStart(), 1.15);
    add('ladder', A.ladderStand, 'Climb to the roof', () => this._climbUp(), 1.0);
    add('wire', WIRE_PATH.from, 'Catch the wire', () => this._wireStart(), 1.25);
    add('key', A.keyStand, 'Take the key', () => this._keySequence(), 1.05);
    add('door', A.doorStand, 'Open the door', () => this._leaveSequence(), 1.0);
    this.things.enabled = false;
    game.setBloom({ strength: 0.6, radius: 0.55, threshold: 0.78 });
  }

  start({ checkpoint = null, carry = false } = {}) {
    const { audio, ui } = this.game;
    this._carry = carry;
    audio.setAmbience('cabinCalm', { fade: 1.5 });
    audio.playMusic('tension', { fade: 3 });
    audio.startLoop('spark', { volume: 0, fade: 0 });
    audio.startLoop('wind', { volume: 0, fade: 0 });
    ui.setLetterbox(false, 0);
    const beat = checkpoint && BEATS6.includes(checkpoint) ? checkpoint : 'enter';
    this._world(beat);
    if (checkpoint) this.health.restore(retryHealth());
    this._beginPlay();
    if (beat === 'enter') this._introSequence();
    else if (beat === 'sos' || beat === 'position') this._beginSending();
  }

  /** A clip by name if this build of the figures has it, else the fallback. */
  _clip(figure, name, fallback) {
    // (the PART 6 (WP35) clips are in clips.js's table, not yet in Humanoid's list of names: CLIPS decides)
    return figure.clips.includes(name) || CLIPS[name] ? name : fallback;
  }

  /** (WP35) What the ship's attitude means for those standing in her: the tilt taken back, which way is downhill. */
  _attitude() {
    this.room.updateMatrixWorld(true);
    const inv = this._qa.copy(this.room.quaternion).invert();
    this._qTilt.room.identity().slerp(inv, UPRIGHT.room);
    this._qTilt.roof.identity().slerp(inv, UPRIGHT.roof);
    // the world's up in the room's frame: its part along the floor points uphill
    _a.set(0, 1, 0).applyQuaternion(inv);
    this._slopeK = Math.hypot(_a.x, _a.z);
    this._down.set(-_a.x, -_a.z).normalize();
  }

  /** A standing figure nearly upright in the world on the sloping floor (its heading about the room's up). */
  _stand(group, heading, roof = this.onRoof) {
    this._qa.setFromAxisAngle(_UP, heading);
    group.quaternion.copy(roof ? this._qTilt.roof : this._qTilt.room).multiply(this._qa);
  }

  /** Composed shots: and the hero shown again if the chase camera had hidden her (it is not updated while they run). */
  _setShots(shots) {
    super._setShots(shots);
    if (this.cam) this.cam.update(0); // (disabled: it shows its fadeTarget and returns)
  }

  /** A face for a figure (the characters' setExpression, if this build has it). */
  _face(fig, name, amount = 1) {
    fig.setExpression?.(name, amount);
  }

  /** A line: the speaker's jaw works while it is up (the subtitle shows), and nobody else's. */
  _showLine(text, duration, urgent = false, who = null) {
    super._showLine(text, duration, urgent, who);
    const fig = !who ? this.hero : who === HALE ? this.hale : who === TOM ? this.tom : null;
    for (const f of [this.hero, this.hale, this.tom]) if (f && f !== fig) f.setTalking?.(false);
    if (fig) {
      fig.setTalking?.(true);
      this._talk.fig = fig;
      this._talk.until = this._clock + duration;
    }
  }

  /** Put the world in the state it has at the start of a beat. */
  _world(beat) {
    const w = this.wireless;
    const i = at(beat);
    const p = this.player;
    const c = this.companion;
    const hero = this.hero;
    this.beat = beat;
    this.phase = 'roam';
    this.task = null;
    this._hand(false);
    this._endShots(0);
    this._forget();
    this._hush();
    this._rig.on = false;
    this._demo = null;
    this.demo = false;
    this._arc = null;
    this._arcIn = ARC.first;
    this._receive = null;
    this._key = 0;
    this._setTone(false);
    this._heldCharge = null;
    this.charge = { enter: 1, hatch: 1, roof: 0.97, sos: 0.92, position: BATTERY.retry, reply: 0.2, leave: 0.2 }[beat];
    this.morse.reset();
    if (i >= at('position')) this.morse.skipTo(GROUPS.positionFrom);
    this.hatchTask.reset();
    this.wireTask.reset();
    this.tieTask.reset();
    w.key.setDown(0);
    w.set.arcWarn(0);
    w.set.receive(0);
    this._door = this._doorTo = 0;
    w.door.setOpen(0);
    // the cabinet: on him, or down flat on the floor
    this._hatchOff = i >= at('roof');
    if (this._hatchOff) {
      if (!w.hatch.off) {
        w.hatch.throwOff();
        for (let k = 0; k < 150; k++) w.hatch.update(1 / 60);
      }
    } else w.hatch.setLift(0);
    for (const b of this._haleBoxes) b.enabled = !this._hatchOff;
    Object.assign(this._hale, { strain: 0.4, lift: 0, turn: 0, shiftIn: HATCH.shift[0], drag: 0, kneel: 0, pain: 0.8 });
    this._dragged = this._fast;
    this._regrip = false;
    this._yank = null;
    this._dragHale = null;
    this._walkBack = false;
    this._slope.slip = null;
    this._slope.idle = 0;
    this._sinkT = 0;
    w.roof.setRise(this._sink0 || 0);
    // the wire: whipping, or on its post
    this._fast = i >= at('sos');
    this._dragged = this._fast;
    if (this._fast) {
      if (!w.roof.wire.fastened) w.roof.wire.fasten();
    } else w.roof.wire.setFree(true);
    this._dead = beat === 'leave';
    if (this._dead) {
      w.roof.mast.fall();
      w.aerial.fall();
      w.set.die();
    }
    this._flood = i >= at('reply') ? FLOOD6.to : 0;
    w.flood.setLevel(this._flood);
    this._toRoom(true);
    this._gust.in = GUST.first;
    this.gust = null;
    this._braced = false;
    this._applyPower();
    this.things.setEnabled('hatch', beat === 'enter' || beat === 'hatch');
    this.things.setEnabled('ladder', beat === 'roof');
    this.things.setEnabled('wire', false);
    this.things.setEnabled('key', false);
    this.things.setEnabled('door', beat === 'leave');
    p.clearAction({ fade: 0 });
    hero.setAct(0);
    hero.setAim(0, 0);
    hero.setLookTarget(null);
    hero.setHandTarget('L', null);
    hero.setHandTarget('R', null);
    hero.setFootTarget('L', null);
    hero.setFootTarget('R', null);
    this.tom.setHandTarget('L', null);
    this.tom.setHandTarget('R', null);
    this._tomPull = false;
    this._torchDown = false;
    this._haleSet(this._hatchOff ? 'tap' : 'pinned');
    if (i <= at('hatch')) {
      p.teleport(A.start.x, A.start.z, A.start.ry);
      c.teleport(A.start.x - 0.25, A.start.z - 0.7, BOW);
      c.follow(p);
    } else if (beat === 'roof') {
      p.teleport(-0.25, 0.75, -BOW);
      c.teleport(TOM_BACK.x, TOM_BACK.z, TOM_BACK.ry);
      c.stay();
    } else if (beat === 'leave') {
      p.teleport(-0.3, 0.65, -BOW);
      c.teleport(A.tomStand.x, A.tomStand.z, A.tomStand.ry);
      c.follow(p);
    } else {
      p.teleport(A.keyStand.x, A.keyStand.z, A.keyStand.ry);
      c.teleport(A.tomStand.x, A.tomStand.z, A.tomStand.ry);
      c.stay();
    }
    this.cam.yaw = p.heading;
    this.cam.snap();
  }

  _beginPlay() {
    const { ui } = this.game;
    const p = this.player;
    p.inputEnabled = true;
    p.jumpEnabled = false; // (nobody jumps about in a room this size, or on a roof in a gale)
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
    this._applyWorld(dt);
    const ph = this.phase;
    if (ph === 'roam') this._updateRoam(dt);
    else if (ph === 'lift') this._updateLift(dt);
    else if (ph === 'wire') this._updateWire(dt);
    else if (ph === 'tie') this._updateTie(dt);
    else if (ph === 'send') this._updateSend(dt);
    else if (ph === 'yank') this._updateYank(dt);
    if (this.onRoof) this._updateGust(dt);
    this._updateReceive(dt);
    this._updateHealth(dt);
    if (PLAYING.has(this.phase)) {
      const arc = this._arc && this._arc.stage === 'arc' ? 0.45 : 0;
      const flat = this.beat === 'sos' || this.beat === 'position' ? (1 - smoothstep(0, BATTERY.low, this.charge)) * 0.35 : 0;
      this._danger(dt, Math.max(arc, flat, this.gust === 'blow' && !this._braced ? 0.4 : 0));
    }
    this._updateKeys();

    if (this._rig.on) {
      const r = this._rig;
      this.hero.group.position.set(r.x, r.y, r.z);
      this.hero.group.rotation.set(0, r.heading, 0);
      this.hero.group.visible = true;
    } else {
      if (this.onRoof && this.phase === 'roam') this._slopeWalk(dt);
      this.player.update(dt, this.cam.getYaw());
      // on her feet she stands nearly upright in the world on the sloping floor, not square to it
      this._stand(this.hero.group, this.player.heading);
    }
    this.hero.setGroundShadow(this._rig.on && !this._yank ? 0 : 1, 0);
    this.hero.update(dt);
    if (this._yank) this._yankHold();
    if (this._talk.fig && this._clock >= this._talk.until) {
      this._talk.fig.setTalking?.(false);
      this._talk.fig = null;
    }
    // the sea climbs the ship while the hero is up there
    if (this.onRoof && dt > 0 && PAUSABLE.has(this.phase)) {
      this._sinkT += dt;
      this.wireless.roof.setRise(this._sink0 + SINK.rise * Math.min(1, this._sinkT / SINK.seconds));
    }
    this._updatePeople(dt);
    // the door, eased
    if (this._door !== this._doorTo) {
      this._door = Math.abs(this._door - this._doorTo) < 0.004 ? this._doorTo : damp(this._door, this._doorTo, 4, dt);
      this.wireless.door.setOpen(this._door);
    }
    this.wireless.update(dt, this._clock);
    this.torch.update(dt, this._clock);
    if (this.onRoof) {
      const p = this.player.position;
      this.glow.position.set(p.x - 0.4, ROOF_Y + 2.0, p.z - 0.5);
    }
    this._updateCamera(dt, this.room, this.cam);
    if (this.onRoof && !this._shots) this._dutch();
    if (this._handOn) this._updateCursor();
  }

  /** On the roof the lens rolls part of the way with the ship: the deck still slopes in the picture, the horizon tilts. */
  _dutch() {
    // (the whole camera turned about the hero by half the ship's tilt: it rolls AND pitches with her, the hero stays
    // where she was in the picture, and the level sea and horizon swing over in the frame)
    const c = this.camera;
    this._qa.identity().slerp(this.room.quaternion, DUTCH);
    this.hero.getBonePosition('chest', _a);
    c.getWorldDirection(_cam).applyQuaternion(this._qa);
    c.position.sub(_a).applyQuaternion(this._qa).add(_a);
    // (never down through the roof)
    _c.copy(c.position);
    this.room.worldToLocal(_c);
    if (_c.y < ROOF_Y + 0.35) c.position.y += ROOF_Y + 0.35 - _c.y;
    _b.copy(c.position).add(_cam);
    c.up.set(0, 1, 0).applyQuaternion(this._qa);
    c.lookAt(_b);
    c.updateMatrixWorld();
  }

  /** The batteries, the sea under the door, the wind's noise, the music. */
  _applyWorld(dt) {
    const { ui, audio } = this.game;
    const w = this.wireless;
    const playing = PLAYING.has(this.phase);
    const keyed = this.beat === 'sos' || this.beat === 'position';
    if (playing && dt > 0 && !this._dead) {
      if (this._heldCharge === null) this.charge = Math.max(0, this.charge - dt / (keyed ? BATTERY.seconds : BATTERY.idle));
      if (keyed && this.charge < BATTERY.low && this._once('lamps')) {
        this._say(LINES6.lamps, 2.2, false, HALE);
        audio.play('lightFlicker', { intensity: 0.7 });
      }
      if (this.charge <= 0) {
        this._lost = 'battery';
        this._setTone(false);
        w.set.setPower(0);
        ui.hideMash();
        this._die();
      }
    }
    this._applyPower();
    ui.setCharge(playing && keyed && !this._dead ? this.charge : null);
    // the sea comes in under the door while the position goes out
    if (this.beat === 'position' && dt > 0) {
      const m = this.morse;
      const k = clamp((m.group - GROUPS.positionFrom + (m.pattern.length ? m.index / m.pattern.length : 0)) / Math.max(1, m.count - GROUPS.positionFrom));
      this._flood = Math.max(this._flood, lerp(FLOOD6.from, FLOOD6.to, k));
    }
    if (w.flood.level !== this._flood) w.flood.setLevel(damp(w.flood.level, this._flood, 1.5, dt > 0 ? dt : 1));
    // the wind: a howl down the open skylight in the room, the whole gale on the roof
    const wind = this.onRoof ? 0.55 + 0.45 * this._gust.k : this._hatchOff || this.beat === 'hatch' || this.beat === 'enter' ? 0.16 : 0.1;
    audio.setLoopVolume('wind', this._dead ? 0.3 : wind, 0.4);
    audio.setMusicIntensity(MUSIC[this.beat] ?? 0.4);
  }

  /** The lamps and the valves fade with the batteries (never quite to nothing while there is any charge). */
  _applyPower() {
    const w = this.wireless;
    w.battery.setLevel(this.charge);
    if (!this._dead) w.set.setPower(this.charge <= 0 ? 0 : BATTERY.dim + (1 - BATTERY.dim) * smoothstep(0, 0.7, this.charge));
  }

  _setBeat(beat) {
    if (this.beat === beat) return;
    this.beat = beat;
    this._refreshObjectives();
  }

  _refreshObjectives() {
    const i = at(this.beat);
    const ph = this.phase;
    const roofText = ph === 'tie' ? OBJECTIVES6.tie : ph === 'wire' ? (this.wireTask.phase === 'held' ? OBJECTIVES6.haul : OBJECTIVES6.wire) : OBJECTIVES6.roof;
    const roofHint = ph === 'tie' ? HINTS6.tie : ph === 'wire' ? (this.wireTask.phase === 'held' ? HINTS6.haul : HINTS6.catch) : this.onRoof ? HINTS6.gust : HINTS6.ladder;
    this.game.ui.setObjectives(
      [
        { id: 'hatch', text: fill(OBJECTIVES6.hale), done: i > at('hatch'), active: i <= at('hatch'), hint: i <= at('hatch') ? HINTS6.hatch : undefined },
        { id: 'roof', text: fill(roofText), done: i > at('roof'), active: i === at('roof'), hint: i === at('roof') ? roofHint : undefined },
        { id: 'key', text: fill(OBJECTIVES6.key), done: ph === 'send' || i > at('sos'), active: i === at('sos') && ph !== 'send' },
        {
          id: 'send',
          text: fill(i >= at('position') ? OBJECTIVES6.position : OBJECTIVES6.sos),
          done: i > at('position'),
          active: (i === at('sos') && ph === 'send') || i === at('position'),
          hint: i === at('sos') || i === at('position') ? HINTS6.key : undefined,
        },
        { id: 'leave', text: fill(OBJECTIVES6.leave), done: ph === 'complete', active: i >= at('leave') },
      ].filter((o) => o.done || o.active),
      { title: PART.title },
    );
  }

  /** A composed scene: the bars come in and the HUD goes, so nothing lies over the picture. */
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
    this.things.enabled = false;
    ui.setMarker(null);
    ui.showPrompt(null);
  }

  _free() {
    const p = this.player;
    this.phase = 'roam';
    p.clearAction({ fade: 0.2 });
    p.inputEnabled = true;
    this.things.enabled = true;
    this._refreshObjectives();
  }

  // ------------------------------------------------------------------------------------------- the intro

  async _introSequence() {
    const { ui } = this.game;
    const p = this.player;
    this.phase = 'intro';
    p.inputEnabled = false;
    this.things.enabled = false;
    this._setShots(INTRO_SHOTS);
    ui.setLetterbox(true, 0);
    ui.showHUD(false);
    ui.showControls(false);
    if (!this._carry) ui.showCard({ kicker: CH.kicker, title: PART.title, duration: 4, position: 'lower' });
    const H = this._hale;
    const hero = this.hero;
    // in through the door: the two of them stop dead at what they see
    p.walkTo(-0.95, 0.92, { heading: 2.2, speed: 1.1 });
    this._face(hero, 'fear', 0.7);
    this._face(this.tom, 'fear', 0.85);
    H.strain = 0.75; // he is fighting it as they come in
    await this._wait(1.3);
    if (!this._still('intro')) return;
    // he hears them: the head comes up and round to the door
    H.strain = 0.3;
    H.lift = 1;
    this._say(LINES6.boats, 3, true, HALE);
    await this._wait(3.3);
    if (!this._still('intro')) return;
    this._say(LINES6.answered, 1.8, true);
    await this._wait(2.1);
    if (!this._still('intro')) return;
    this._say(LINES6.hatch, 4.2, true, HALE);
    await this._wait(3.6);
    if (!this._still('intro')) return;
    // the ship works, the weight shifts on him: he cries out
    this._weightShifts(true);
    await this._wait(2.4);
    if (!this._still('intro')) return;
    this._say(LINES6.off, 2.6, true, HALE);
    await this._wait(2.8);
    if (!this._still('intro')) return;
    this._cinema(false);
    this._endShots(0.9);
    this.phase = 'roam';
    p.inputEnabled = true;
    this.things.enabled = true;
    this.cam.yaw = BOW;
    this._refreshObjectives();
  }

  // ------------------------------------------------------------------------------------------- roaming

  _updateRoam() {
    const { ui, input } = this.game;
    const w = this.wireless;
    const item = this.things.update(this.player, input, ui);
    if (this.phase !== 'roam') return; // F started something
    if (item) ui.setMarker(null);
    else if (at(this.beat) <= at('hatch')) {
      const e = this._edgePoint();
      this._mark(e.x, e.y + 0.25, e.z, 'Lift it off him');
    } else if (this.beat === 'roof') {
      if (!this.onRoof) this._mark(SKY.x + 0.3, 1.9, SKY.z, 'The roof');
      else {
        w.roof.wire.tipPosition(_tip);
        this._mark(_tip.x, _tip.y, _tip.z, 'The wire');
      }
    } else if (this.beat === 'sos') this._mark(w.key.spot.x, w.key.spot.y + 0.12, w.key.spot.z, 'The key');
    else if (this.beat === 'leave') this._mark(-WIRELESS.halfX + 0.1, 1.3, WIRELESS.door.z, 'The last boat');
    else ui.setMarker(null);
  }

  // ------------------------------------------------------------------------------------------- the cabinet

  /** The middle of the cabinet's handhold line now (its top end), room-local. */
  _edgePoint() {
    const a = this.wireless.hatch.anchor;
    a.getWorldPosition(_c);
    return this.wireless.group.worldToLocal(_c);
  }

  /** Where one of its two handholds is now, world. */
  _holdWorld(i, out) {
    return this.wireless.hatch.holds[i].getWorldPosition(out);
  }

  /** The ship works and the weight shifts on him: it settles on his shoulder, and he cries out. */
  _weightShifts(line = false) {
    const { audio } = this.game;
    const H = this._hale;
    this.wireless.hatch.shift();
    audio.play('creak', { intensity: 0.8, pitch: 0.55 });
    audio.play('scrape', { intensity: 0.4, pitch: 0.6 });
    audio.play('gasp', { pitch: 0.72 });
    H.cry = 1;
    H.strain = 1;
    H.shiftIn = HATCH.shift[0] + (HATCH.shift[1] - HATCH.shift[0]) * this._rng();
    this.hale.setMouth?.('shout');
    this._after(0.9, () => this.hale.setMouth?.('closed'));
    if (line) this._say(LINES6.aagh, 1.6, true, HALE);
    // (the two of them flinch at it)
    this._face(this.hero, 'fear', 1);
    this._face(this.tom, 'fear', 1);
  }

  async _liftStart() {
    const { ui } = this.game;
    const p = this.player;
    const c = this.companion;
    const hero = this.hero;
    this._take('lift');
    this._setBeat('hatch');
    this._say(LINES6.pull, 2.4, true);
    // the boy goes to Hale's head and takes his wrist (Hale reaches up to him)
    c.walkTo(TOM_PULL.x, TOM_PULL.z, { speed: 1.8, heading: Math.atan2(GRIP_AT.x - TOM_PULL.x, GRIP_AT.z - TOM_PULL.z) }).then(() => {
      if (this._disposed || this.phase !== 'lift') return;
      // (both hands for the wrist: he stands his torch on the floor, shining across at the cabinet)
      this._torchDown = true;
      this._tomPull = true;
      c.hold(this._clip(this.tom, 'pullArm', 'braceWave'));
      this._face(this.tom, 'effort', 0.8);
    });
    await p.walkTo(LIFT_STAND.x, LIFT_STAND.z, { heading: LIFT_STAND.ry, speed: 1.3 });
    if (!this._still('lift')) return;
    // down into the squat, the hands under its top end
    p.playAction(this._clip(hero, 'heaveEnd', 'liftEdge'), { loop: true, fade: 0.35 });
    hero.setAct(0);
    hero.setLookTarget(null);
    this._face(hero, 'strain', 0.6);
    this.hatchTask.reset();
    this.task = this.hatchTask;
    this._setShots(LIFT_SHOTS);
    this._hand(true);
    this._refreshObjectives();
    ui.toast(fill(HINTS6.hatch), { duration: 5 });
  }

  _updateLift(dt) {
    const { ui, input, audio } = this.game;
    const t = this.hatchTask;
    const w = this.wireless;
    const hero = this.hero;
    const H = this._hale;
    if (this.task !== t) return;
    const snap = readInput(input, this._snap);
    if (t.phase === 'reach') {
      // either handhold, or between them
      let best = Infinity;
      for (const i of [0, 1]) {
        w.group.worldToLocal(this._holdWorld(i, _a));
        best = Math.min(best, this._pointerAt(_a.x, _a.y, _a.z, HATCH.radius));
      }
      const e = this._edgePoint();
      snap.aim = Math.min(best, this._pointerAt(e.x, e.y, e.z, HATCH.radius));
    } else snap.aim = 0;
    snap.pull = Math.max(0, -input.pointer.dy); // away from you is up
    snap.pressed.S = snap.pressed.W; // (the keyboard's way: tap W)
    const was = t.progress;
    t.step(dt, snap);
    w.hatch.setLift(t.progress);
    const held = t.phase === 'held';
    // the hands on its handholds (they go where it goes, up or down); as its end comes up it swings away toward the
    // wall, and she steps in after it
    this._holdWorld(0, this._handL);
    this._holdWorld(1, this._handR);
    if (held) {
      const e = this._edgePoint();
      this.player.position.z = damp(this.player.position.z, e.z + LIFT_REACH, 4, dt);
    }
    hero.setHandTarget('L', held ? this._handL : null, { blend: 0.18, grip: 1 });
    hero.setHandTarget('R', held ? this._handR : null, { blend: 0.18, grip: 1 });
    // the effort: in the whole body, more the higher it is and the harder the player works
    const effort = held ? clamp(0.45 + 0.4 * t.progress + (t.pulling ? 0.25 : 0)) : 0.2;
    hero.setAct(effort);
    this._face(hero, held ? 'effort' : 'strain', held ? 0.5 + 0.5 * effort : 0.5);
    this.tom.setAct(held ? 0.4 + 0.6 * t.progress : 0.25);
    // Hale: the weight comes off him as it rises (the pain eases, he pushes with the boy)
    H.strain = held ? 0.35 + 0.55 * t.progress : 0.55;
    H.pain = lerp(0.95, 0.55, t.progress);
    if (t.cue === 'grip') {
      audio.play('uiConfirm', { volume: 0.6 });
      audio.play('creak', { intensity: 0.7, pitch: 0.55 });
      H.cry = 0.6; // it moves on him
    }
    if (t.hit && held) {
      ui.pulseMash(1);
      if (this._rng() < 0.5) audio.play('creak', { intensity: 0.5, pitch: 0.5 + 0.2 * this._rng() });
    }
    if (t.slip === 'released') {
      // let go: it comes down on him again (the set lets it fall)
      this._slips++;
      H.cry = 1;
      H.strain = 1;
      this.hale.setMouth?.('shout');
      this._after(0.8, () => this.hale.setMouth?.('closed'));
      audio.play('impact', { intensity: 0.45 + 0.5 * was, pitch: 0.7 });
      if (this._clock - this._againAt > 4) {
        this._againAt = this._clock;
        this._say(LINES6.cry, 1.4, true, HALE);
      }
    } else if (t.slip === 'miss') audio.play('uiBack', { volume: 0.5 });
    if (t.complete) {
      this.task = null;
      this._hand(false);
      ui.hideMash();
      this._liftOver();
      return;
    }
    ui.showMash({
      label: 'Heave it off him',
      progress: t.progress,
      stage: 0,
      stages: 1,
      keys: [{ key: 'Mouse', state: held ? 'hold' : 'next' }, { key: 'W', state: held ? 'next' : 'idle' }], // prettier-ignore
      hint: held ? 'Push the mouse AWAY from you, again and again. Do not let go' : 'Take its end: hold the mouse button on it',
    });
    this._cursorState = held ? 'grip' : snap.aim <= 1 ? 'on' : 'open';
  }

  /**
   * Up: held at the top, the boy drags him out by the wrist, he gets his knees under him clear of it, and the hero lets
   * it go: it falls flat on the floor. Then his hand, the dead set, the lead-in torn loose.
   */
  async _liftOver() {
    const { ui, audio, shake } = this.game;
    const p = this.player;
    const c = this.companion;
    const w = this.wireless;
    const hero = this.hero;
    const hale = this.hale;
    const H = this._hale;
    this.phase = 'freed';
    audio.play('objective');
    w.hatch.setLift(1);
    // her hands stay on it, holding it up over him (kept on its handholds every frame while the boy drags); her feet
    // where the lift has brought them (already there in play)
    w.group.updateMatrixWorld(true);
    p.position.z = this._edgePoint().z + LIFT_REACH;
    this._holdWorld(0, this._handL);
    this._holdWorld(1, this._handR);
    hero.setHandTarget('L', this._handL, { blend: 0.15, grip: 1 });
    hero.setHandTarget('R', this._handR, { blend: 0.15, grip: 1 });
    hero.setAct(1);
    this._face(hero, 'effort', 1);
    this._say(LINES6.now, 1.4, true);
    for (const b of this._haleBoxes) b.enabled = false;
    // the boy hauls: Hale comes out from under it on his front, the arm dragging out after him
    this._after(0.5, () => !this._disposed && this.phase === 'freed' && this._say(LINES6.pulling, 1.2, true, TOM));
    this._haleSet('dragged');
    H.strain = 1;
    H.pain = 1;
    // (frame by frame in _updatePeople: in heaves, the boy leaning back, stepping back)
    this._dragHale = { t: 0, tx0: c.position.x };
    await this._wait(HATCH.drag);
    if (!this._still('freed')) return;
    this._dragHale = null;
    H.drag = 1;
    // his knees under him, out from under it, round his hand; the boy lets go of the wrist
    this._tomPull = false;
    this._torchDown = false;
    this.tom.setHandTarget('L', null, { blend: 0.3 });
    this.tom.setHandTarget('R', null, { blend: 0.3 });
    c.stay();
    this._face(this.tom, 'fear', 0.5);
    this._haleSet('kneel');
    audio.play('groan', { intensity: 0.35, pitch: 1.2 });
    await this._wait(HATCH.hold);
    if (!this._still('freed')) return;
    w.hatch.clearBelow();
    // she lets it go: her hands fly off it, a step back; it falls flat on the floor
    hero.setHandTarget('L', null, { blend: 0.06 });
    hero.setHandTarget('R', null, { blend: 0.06 });
    p.playAction(this._clip(hero, 'heaveDrop', 'ramDoor'), { fade: 0.06 });
    this._face(hero, 'relief', 0.6);
    const still = w.hatch.throwOff();
    this._hatchOff = true;
    for (let s = 0; s < Math.max(0.6, still) && !w.hatch.off; s += 1 / 60) {
      await this._wait(1 / 60);
      if (!this._still('freed')) return;
    }
    audio.play('impact', { intensity: 1, pitch: 0.6 });
    audio.play('hammer', { intensity: 1, pitch: 0.5 });
    audio.play('arc', { intensity: 0.6, pitch: 1.4 });
    shake.add(0.25);
    H.cry = 0.5;
    await this._wait(1.1);
    if (!this._still('freed')) return;
    // the hero goes to him
    p.clearAction({ fade: 0.35 });
    ui.flashObjective('hatch');
    this._cinema(true);
    this._setShots(HURT_SHOTS);
    await p.walkTo(HERO_BACK.x, HERO_BACK.z, { heading: HERO_BACK.ry, speed: 1.2 });
    if (!this._still('freed')) return;
    hero.setLookTarget(hale.getBonePosition('head', _a));
    this._face(hero, 'fear', 0.4);
    this._say(LINES6.free, 2.6, true, HALE);
    await this._wait(2.8);
    if (!this._still('freed')) return;
    // he gets up, the hand held to him, and goes to the key round the end of the thing: his left hand on it. Nothing.
    hero.setLookTarget(null);
    this._setShots(TAP_SHOTS);
    this._haleSet('free');
    await this._wait(0.9);
    if (!this._still('freed')) return;
    await this._haleGo(HALE_VIA.x, HALE_VIA.z, 0.9, 1.0);
    if (!this._still('freed')) return;
    await this._haleGo(HALE_TAP.x, HALE_TAP.z, HALE_TAP.ry, 0.9);
    if (!this._still('freed')) return;
    this._haleSet('tap');
    for (let k = 0; k < 3; k++) {
      this._haleTap = 1;
      audio.play('keyTap', { intensity: 0.5 });
      await this._wait(0.28);
      if (!this._still('freed')) return;
    }
    this._say(LINES6.dead, 3, true, HALE);
    await this._wait(1.6);
    if (!this._still('freed')) return;
    this._setShots(SKY_SHOTS);
    audio.play('groan', { intensity: 0.5 });
    await this._wait(2.0);
    if (!this._still('freed')) return;
    this._say(LINES6.leadIn, 3.8, true, HALE);
    await this._wait(4.0);
    if (!this._still('freed')) return;
    this._say(LINES6.stayHere, 2.6, true);
    await this._wait(2.2);
    if (!this._still('freed')) return;
    this._face(hero, null, 0);
    this._face(this.tom, null, 0);
    this._cinema(false);
    this._endShots(1.0);
    this._setBeat('roof');
    saveCheckpoint('roof', this.health.value);
    this.things.setEnabled('hatch', false);
    this.things.setEnabled('ladder', true);
    this.cam.yaw = -BOW;
    this._free();
  }

  // ------------------------------------------------------------------------------------------- up and down

  /** The hero and the camera belong to the roof now: its rail, its night, its wind. */
  _toRoof() {
    const w = this.wireless;
    const p = this.player;
    const cam = this.cam;
    this.onRoof = true;
    w.roof.setVisible(true);
    p.collision = w.roof.collision;
    cam.collision = w.roof.collision;
    cam.maxY = ROOF_Y + 7;
    this.scene.fog = this._fogRoof;
    this.scene.background.copy(this._bgRoof);
    this.glow.intensity = 1.1;
    this._gust.in = GUST.first;
    this._gust.k = 0.25;
    this.gust = null;
    w.roof.wind.setGust(0.25);
  }

  _toRoom(now = false) {
    const w = this.wireless;
    const p = this.player;
    const cam = this.cam;
    if (!this.onRoof && !now) return;
    this.onRoof = false;
    w.roof.setVisible(false);
    p.collision = w.collision;
    cam.collision = w.collision;
    cam.maxY = WIRELESS.height - 0.1;
    this.scene.fog = this._fogRoom;
    this.scene.background.copy(this._bgRoom);
    this.glow.intensity = 0;
    this.gust = null;
    this._braced = false;
    this._slopeBrace = false;
    this.player.drag = 1;
    this.camera.up.set(0, 1, 0);
  }

  /** Up the rungs under the skylight, and out on to the roof. */
  async _climbUp() {
    const { ui, audio } = this.game;
    const p = this.player;
    const hero = this.hero;
    const w = this.wireless;
    const r = this._rig;
    this._take('climb');
    await p.walkTo(LADDER.x, LADDER.z, { heading: LADDER.ry, speed: 1.4 });
    if (!this._still('climb')) return;
    this._cinema(true);
    this._setShots(CLIMB_SHOTS);
    // on the rungs: a hand up, the body after it
    r.on = true;
    r.x = LADDER.x;
    r.y = 0;
    r.z = LADDER.z;
    r.heading = LADDER.ry;
    hero.play(this._clip(hero, 'ladder', 'idle'), { fade: 0.2 });
    hero.setAct(0);
    // WP35 (the owner: "make all the climbing mechanisms good by using both the legs"): hands and feet on the rungs,
    // each placed in turn: a hand up two rungs, the body rises, the other foot up two rungs; then the other side.
    // Every limb is held on its rung in the world (setHandTarget / setFootTarget) except while it moves, in an arc.
    const G = RUNGS;
    const topRung = Math.floor((G.top - G.bottom) / G.spacing + 1e-6);
    const rungY = (i) => G.bottom + i * G.spacing;
    const at = { hand: { R: 4, L: 3 }, foot: { R: -1, L: 0 } };
    const V = { hand: { L: this._handL, R: this._handR }, foot: { L: this._footL, R: this._footR } };
    const g = this.wireless.group;
    const place = (kind, side, i, j = i, k = 1) => {
      // (the hero faces the bow: the left hand and foot are to port, -Z)
      const sz = side === 'L' ? -1 : 1;
      const lift = Math.sin(Math.PI * k);
      if (kind === 'hand') g.localToWorld(V.hand[side].set(G.x - 0.035 - 0.08 * lift, lerp(rungY(i), rungY(j), k), G.z + sz * G.halfW));
      else {
        const y = (n) => (n < 0 ? 0.075 : rungY(n) + 0.07);
        g.localToWorld(V.foot[side].set(G.x - 0.1 - 0.12 * lift, lerp(y(i), y(j), k) + 0.05 * lift, G.z + sz * 0.13));
      }
    };
    for (const side of ['L', 'R']) {
      place('hand', side, at.hand[side]);
      place('foot', side, at.foot[side]);
      hero.setHandTarget(side, V.hand[side], { blend: 0.2, grip: 1 });
      hero.setFootTarget(side, V.foot[side], { blend: 0.2 });
    }
    await this._wait(0.25);
    if (!this._still('climb')) return;
    for (let k = 0; k < 4; k++) {
      const side = k % 2 ? 'L' : 'R';
      const other = side === 'L' ? 'R' : 'L';
      const h0 = at.hand[side];
      const h1 = Math.min(topRung, h0 + 2);
      const f0 = at.foot[other];
      const f1 = f0 + 2;
      const y0 = r.y;
      const c0 = this._clock;
      let knocked = false;
      for (let u = 0; u < 1; ) {
        await this._wait(1 / 60);
        if (!this._still('climb')) return;
        u = Math.min(1, (this._clock - c0) / 0.85); // (level time: the same at any frame rate)
        place('hand', side, h0, h1, smoothstep(0, 0.35, u));
        r.y = y0 + G.spacing * smoothstep(0.25, 0.8, u);
        place('foot', other, f0, f1, smoothstep(0.42, 0.88, u));
        if (!knocked && u >= 0.35) {
          knocked = true;
          audio.play('doorKnock', { volume: 0.4, pitch: 1.5 + 0.1 * k });
        }
      }
      at.hand[side] = h1;
      at.foot[other] = f1;
    }
    // the roof (a cut without a fade, on to the roof's lens): from the last rung through the hatch on to the roof in one
    // movement (clip hatchOut: hands flat on the coaming, the press, a knee over, the other foot through, standing up).
    // The group stays at the middle of the opening; the clip places every hand and foot where it stays.
    this._toRoof();
    this._setShots(OUT_SHOTS);
    r.x = SKY.x;
    r.y = ROOF_Y;
    r.z = SKY.z;
    hero.group.position.set(r.x, r.y, r.z);
    this._updateCamera(0, this.room, this.cam);
    hero.playOnce(this._clip(hero, 'hatchOut', 'climbOut'), { fade: 0 });
    // (the rung targets let go as the clip takes the same hands and feet: the hands reach on up to the coaming)
    hero.setHandTarget('L', null, { blend: 0.3 });
    hero.setHandTarget('R', null, { blend: 0.3 });
    hero.setFootTarget('L', null, { blend: 0.1 });
    hero.setFootTarget('R', null, { blend: 0.1 });
    audio.play('waterSurge', { intensity: 0.4, pitch: 1.4 }); // the gale
    const dur = HATCH6.duration;
    const c1 = this._clock;
    for (let s = 0; s < dur; ) {
      await this._wait(1 / 60);
      if (!this._still('climb')) return;
      s = Math.min(dur, this._clock - c1);
    }
    r.on = false;
    p.teleport(this._out.x, this._out.z, this._out.ry);
    // braced into the wind (the pose turns to where it comes from: degrees to the figure's left)
    const h = this._out.ry;
    const from = Math.atan2(-this._wind.x * Math.cos(h) + this._wind.z * Math.sin(h), -this._wind.x * Math.sin(h) - this._wind.z * Math.cos(h));
    hero.setAim(from / DEG, 0);
    hero.setAct(0.3);
    p.playAction(this._clip(hero, 'windLean', 'idle'), { loop: true, fade: 0.3 });
    // the whole night
    await this._wait(Math.max(0, 2.7 - dur));
    if (!this._still('climb')) return;
    w.roof.rocket();
    audio.play('rocket', { intensity: 0.9 });
    this._after(1.5, () => audio.play('rocketBurst', { intensity: 1 }));
    await this._wait(2.4);
    if (!this._still('climb')) return;
    this._say(LINES6.see, 1.6, true, TOM);
    await this._wait(1.9);
    if (!this._still('climb')) return;
    this._say(LINES6.all2, 1.4, true);
    await this._wait(1.7);
    if (!this._still('climb')) return;
    this._cinema(false);
    this._endShots(1.2);
    this.things.setEnabled('ladder', false);
    this.things.setEnabled('wire', true);
    this.cam.yaw = BOW;
    this._free();
    ui.toast(fill(HINTS6.gust), { duration: 5 });
  }

  /** Back down the skylight (a cut), the wire on its post. */
  /** A hand or a foot on rung i (moving to rung j, k of the way, in an arc out from the ladder), world, into V. */
  _rungAt(kind, side, i, j, k, V) {
    const G = RUNGS;
    const rungY = (n) => G.bottom + n * G.spacing;
    const sz = side === 'L' ? -1 : 1; // (facing the bow: the left hand and foot are to port)
    const lift = Math.sin(Math.PI * k);
    const g = this.wireless.group;
    if (kind === 'hand') return g.localToWorld(V.set(G.x - 0.035 - 0.08 * lift, lerp(rungY(i), rungY(j), k), G.z + sz * G.halfW));
    const y = (n) => (n < 0 ? 0.075 : rungY(n) + 0.07);
    return g.localToWorld(V.set(G.x - 0.1 - 0.12 * lift, lerp(y(i), y(j), k) + 0.05 * lift, G.z + sz * 0.13));
  }

  /**
   * Back down the skylight, the wire on its post: the way up played backward, a real climb. On the roof the knee-over
   * reversed (the climbOut pose run back: on to the knees beside the opening, the legs let down into it, the feet
   * finding the top rungs, the arms lowering the body); a cut to the room; then down the rungs, a foot down two rungs,
   * the body lowered, the hand on that side after it, the other side, to the floor.
   */
  async _climbDown() {
    const { audio } = this.game;
    const p = this.player;
    const hero = this.hero;
    const r = this._rig;
    await p.walkTo(this._out.x, this._out.z, { heading: BOW, speed: 1.4 });
    if (!this._still('made')) return;
    this._cinema(true);
    this._setShots(OUT_SHOTS);
    p.clearAction({ fade: 0.2 });
    // the way up played backward (clip hatchOut, its time set by the level): down on to the right knee, the left foot
    // stepped back over the coaming on to the top rung, the right knee back over, the hands flat on the coaming, the
    // body let down into the opening
    r.on = true;
    r.x = SKY.x;
    r.y = ROOF_Y;
    r.z = SKY.z;
    r.heading = BOW;
    const can = !!(CLIPS.hatchOut && hero._clip);
    const dur = HATCH6.duration;
    if (can) {
      hero.playOnce('hatchOut', { fade: 0.3 });
      hero.setSpeed(0);
      hero._clip.time = dur;
    }
    const V = { hand: { L: this._handL, R: this._handR }, foot: { L: this._footL, R: this._footR } };
    const G = RUNGS;
    const topRung = Math.floor((G.top - G.bottom) / G.spacing + 1e-6);
    const at = { hand: { R: topRung, L: topRung }, foot: { L: topRung - 3, R: topRung - 4 } };
    const c0 = this._clock;
    for (let s = 0; s < dur; ) {
      await this._wait(1 / 60);
      if (!this._still('made')) return;
      s = Math.min(dur, (this._clock - c0) * 0.85); // (a little slower than the way up: going down is careful)
      if (can) hero._clip.time = dur - s;
    }
    // the feet are on the rungs the clip put them on: they stay there
    for (const side of ['L', 'R']) hero.setFootTarget(side, this._rungAt('foot', side, at.foot[side], at.foot[side], 0, V.foot[side]), { blend: 0.05 });
    // cut: the room, from below: down the rungs
    this._toRoom();
    this._setShots(CLIMB_SHOTS);
    this._updateCamera(0, this.room, this.cam); // (the cut lands on this frame: no frame of the room from the roof's lens)
    r.y = LADDER.top;
    r.x = LADDER.x;
    r.z = LADDER.z;
    this.hero.group.position.set(r.x, r.y, r.z);
    hero.setSpeed(1);
    hero.play(this._clip(hero, 'ladder', 'idle'), { fade: 0.15 });
    hero.setAct(0);
    for (const side of ['L', 'R']) {
      hero.setHandTarget(side, this._rungAt('hand', side, at.hand[side], at.hand[side], 0, V.hand[side]), { blend: 0.15, grip: 1 });
      hero.setFootTarget(side, this._rungAt('foot', side, at.foot[side], at.foot[side], 0, V.foot[side]), { blend: 0.1 });
    }
    for (let k = 0; k < 4; k++) {
      const side = k % 2 ? 'R' : 'L';
      const f0 = at.foot[side];
      const f1 = Math.max(-1, f0 - 2);
      const h0 = at.hand[side];
      const h1 = h0 - 2;
      const y0 = r.y;
      const c1 = this._clock;
      let knocked = false;
      for (let u = 0; u < 1; ) {
        await this._wait(1 / 60);
        if (!this._still('made')) return;
        u = Math.min(1, (this._clock - c1) / 0.85);
        this._rungAt('foot', side, f0, f1, smoothstep(0, 0.4, u), V.foot[side]);
        r.y = y0 - G.spacing * smoothstep(0.25, 0.75, u);
        this._rungAt('hand', side, h0, h1, smoothstep(0.55, 0.92, u), V.hand[side]);
        if (!knocked && u >= 0.4) {
          knocked = true;
          audio.play('doorKnock', { volume: 0.35, pitch: 1.4 + 0.1 * k });
        }
      }
      at.foot[side] = f1;
      at.hand[side] = h1;
    }
    // the last step: the left foot off the bottom rung down on to the floor beside the right, the knees taking it
    {
      const fl = at.foot.L;
      const c2 = this._clock;
      for (let u = 0; u < 1; ) {
        await this._wait(1 / 60);
        if (!this._still('made')) return;
        u = Math.min(1, (this._clock - c2) / 0.55);
        this._rungAt('foot', 'L', fl, -1, smoothstep(0, 0.7, u), V.foot.L);
        r.y = -0.04 * Math.sin(Math.PI * smoothstep(0.55, 1, u)); // (a little give in the knees as it lands)
      }
      r.y = 0;
      audio.play('stepDry', { volume: 0.9, pitch: 0.85 });
    }
    // on the floor: hands off the rungs, a step back from the ladder
    for (const side of ['L', 'R']) {
      hero.setHandTarget(side, null, { blend: 0.3 });
      hero.setFootTarget(side, null, { blend: 0.25 });
    }
    await this._wait(0.3);
    if (!this._still('made')) return;
    r.on = false;
    p.teleport(LADDER.x, LADDER.z, BOW);
    p.clearAction({ fade: 0.2 });
    await p.walkTo(LADDER.x - 0.25, LADDER.z - 0.45, { heading: BOW - 0.4, speed: 1.0 });
    if (!this._still('made')) return;
    this._cinema(false);
    this._endShots(0.8);
    this.cam.yaw = BOW;
  }

  // ------------------------------------------------------------------------------------------- the slope

  /**
   * The roof slopes to the bow and to starboard (ATTITUDE): up it the hero is slower, down it quicker; standing about
   * with a loose stance on the wet canvas the feet go now and then (a slip down the slope); Shift held standing still
   * braces. Called before the player's own step, in 'roam' on the roof.
   */
  _slopeWalk(dt) {
    if (!(dt > 0)) return;
    const { input } = this.game;
    const p = this.player;
    const s = this._slope;
    const w = this.wireless;
    const v = p.velocity;
    const speed = Math.hypot(v.x, v.z);
    const f = clamp(this._slopeK / 0.22, 0, 1.2); // how steep, against the slope this was tuned on
    const along = speed > 0.05 ? (v.x * this._down.x + v.z * this._down.y) / speed : 0; // +1 straight down
    p.drag = along < 0 ? lerp(1, SLOPE.uphill, -along * f) : 1;
    if (along > 0 && !p.action && w.roof.edge(p.position.x, p.position.z) > SLOPE.margin) {
      const d = SLOPE.downhill * along * speed * f * dt;
      p.position.x += this._down.x * d;
      p.position.z += this._down.y * d;
      w.roof.collision.resolveCircle(p.position, 0.28, 0.05, 1.7);
    }
    s.again -= dt;
    if (s.slip) this._stepSlip(dt);
    if (s.slip || this.gust) {
      s.idle = 0;
      if (this._slopeBrace && this.gust) this._slopeBrace = false; // (the gust's crouch takes over)
      return;
    }
    // standing still: Shift braces (feet set wide across the slope), otherwise the stance is loose
    const still = speed < 0.05 && !p.isScripted;
    const brace = input.isDown('brace');
    if (still && brace && (!p.action || this._slopeBrace)) {
      if (!this._slopeBrace) {
        this._slopeBrace = true;
        p.playAction(this._clip(this.hero, 'brace', 'idle'), { loop: true, fade: 0.25 });
      }
      s.idle = 0;
      return;
    }
    if (this._slopeBrace) {
      this._slopeBrace = false;
      p.clearAction({ fade: 0.25 });
    }
    if (still && !p.action) s.idle += dt;
    else s.idle = 0;
    if (s.idle > SLOPE.loose && s.again <= 0 && w.roof.edge(p.position.x, p.position.z) > SLOPE.margin + 0.2) this._slip();
  }

  /** The feet go on the wet canvas: a skid down the slope, a hand to the deck, up again. */
  _slip() {
    const { audio, ui } = this.game;
    const p = this.player;
    const s = this._slope;
    const w = this.wireless;
    s.idle = 0;
    s.again = SLOPE.again;
    p.playAction(this._clip(this.hero, 'slip', 'stumble'), { fade: 0.08 });
    audio.play('stepWet', { volume: 1, pitch: 0.7 });
    audio.play('scrape', { intensity: 0.35, pitch: 1.6 });
    this._face(this.hero, 'fear', 0.8);
    if (this._once('slopeHint')) ui.toast(fill(HINTS6.slope), { duration: 4 });
    s.slip = { t: 0, gone: 0 };
    void w;
  }

  /** The slip, frame by frame: it slides from 0.1 s to 0.6 s, quick, then the feet catch; up again by 0.95 s. */
  _stepSlip(dt) {
    const s = this._slope;
    const p = this.player;
    const w = this.wireless;
    const sl = s.slip;
    sl.t += dt;
    const want = SLOPE.slide * easeOutQ(clamp((sl.t - 0.1) / 0.5));
    const d = want - sl.gone;
    if (d > 0 && w.roof.edge(p.position.x, p.position.z) > SLOPE.margin) {
      p.position.x += this._down.x * d;
      p.position.z += this._down.y * d;
      w.roof.collision.resolveCircle(p.position, 0.28, 0.05, 1.7);
    }
    sl.gone = want;
    if (sl.t >= 0.95) {
      s.slip = null;
      this._face(this.hero, null, 0);
      if (p.action && p.action !== 'brace') p.clearAction({ fade: 0.2 });
    }
  }

  // ------------------------------------------------------------------------------------------- the wind

  /** The gusts on the roof: a warning, then the blow. Down on one knee (Shift) rides it out. */
  _updateGust(dt) {
    const { ui, input, audio, shake } = this.game;
    const g = this._gust;
    const w = this.wireless;
    const p = this.player;
    const hero = this.hero;
    const roaming = this.phase === 'roam';
    const active = roaming || this.phase === 'wire';
    let want = 0.25;
    if (!this.gust) {
      if (active && !this._calm) g.in -= dt;
      if (g.in <= 0 && active) {
        this.gust = 'warn';
        g.t = GUST.warn;
        g.struck = false;
        audio.play('groan', { intensity: 0.7, pitch: 1.3 });
        if (roaming) ui.toast(fill(HINTS6.gust), { duration: 2.4, tone: 'warn' });
      }
    } else if (this.gust === 'warn') {
      g.t -= dt;
      want = 0.25 + 0.5 * (1 - g.t / GUST.warn);
      if (g.t <= 0) {
        this.gust = 'blow';
        g.t = GUST.length;
        audio.play('waterSurge', { intensity: 0.7, pitch: 1.5 });
      }
    } else {
      g.t -= dt;
      want = 1;
      if (g.t <= 0) {
        this.gust = null;
        g.in = GUST.every[0] + (GUST.every[1] - GUST.every[0]) * this._rng();
      }
    }
    if (this.phase === 'made' && this._clock < (this._madeGust || 0)) want = 1;
    g.k = damp(g.k, want, 5, dt);
    w.roof.wind.setGust(g.k);

    // the hero in it, on foot
    const blow = this.gust === 'blow';
    const braced = blow && input.isDown('brace') && (roaming || this.phase === 'wire');
    if (roaming) {
      if (braced && !this._braced) {
        p.inputEnabled = false;
        p.playAction(this._clip(hero, 'windCrouch', 'crouch'), { loop: true, fade: 0.15 });
      } else if (!braced && this._braced) {
        p.inputEnabled = true;
        p.clearAction({ fade: 0.25 });
      }
      if (blow && !braced) {
        // blown down wind, toward the rail
        if (w.roof.edge(p.position.x, p.position.z) > GUST.rail) {
          p.position.x += this._wind.x * GUST.push * dt;
          p.position.z += this._wind.z * GUST.push * dt;
        } else if (!g.struck) {
          g.struck = true;
          this._blown();
        }
      }
    }
    this._braced = braced;
  }

  /** Against the rail: hurt, and down. */
  async _blown() {
    const { ui, audio, shake } = this.game;
    const p = this.player;
    this.phase = 'blown';
    this._slips++;
    this._lost = 'wind';
    this._hurt(GUST.hurt, 'wind');
    p.inputEnabled = false;
    p.playAction('knockdown', { fade: 0.08 });
    audio.play('impact', { intensity: 0.8 });
    ui.setMarker(null);
    ui.showPrompt(null);
    ui.toast(fill('Blown against the rail! Hold SHIFT to get down when a gust comes.'), { duration: 3.6, tone: 'warn' });
    await this._wait(1.5);
    if (!this._still('blown')) return;
    p.clearAction({ fade: 0.3 });
    this.phase = 'roam';
    p.inputEnabled = true;
  }

  // ------------------------------------------------------------------------------------------- the wire

  /** Where the hero stands with the wire at haul progress k (before the drag: where its end whips past). */
  _wireSpot(k, out = _spot) {
    const P = WIRE_PATH;
    if (!this._dragged) {
      out.x = P.from.x;
      out.y = P.from.z;
      return out;
    }
    // back up the slope from the stanchion, then a step to starboard to have the post ahead
    const a = 0.72;
    if (k < a) {
      const s = k / a;
      out.x = lerp(P.stanchion.x, P.via.x, s);
      out.y = lerp(P.stanchion.z, P.via.z, s);
    } else {
      const s = (k - a) / (1 - a);
      out.x = lerp(P.via.x, P.to.x, s);
      out.y = lerp(P.via.z, P.to.z, s);
    }
    return out;
  }

  async _wireStart() {
    const { ui } = this.game;
    const p = this.player;
    const hero = this.hero;
    this._take('wire');
    const at = this._wireSpot(this.wireTask.progress, { x: 0, y: 0 });
    await p.walkTo(at.x, at.y, { heading: BOW, speed: 1.5 });
    if (!this._still('wire')) return;
    p.playAction(this._clip(hero, 'wireReach', 'idle'), { loop: true, fade: 0.2 });
    this.task = this.wireTask;
    this.cam.yaw = BOW - 0.25;
    this.cam.pitch = 0.1;
    this._hand(true);
    this._refreshObjectives();
    if (this._once('catchHint')) ui.toast(fill(HINTS6.catch), { duration: 5 });
  }

  _updateWire(dt) {
    const { ui, input, audio, shake } = this.game;
    const t = this.wireTask;
    const w = this.wireless;
    const wire = w.roof.wire;
    const p = this.player;
    const hero = this.hero;
    const g = w.group;
    if (this.task !== t) return;
    const snap = readInput(input, this._snap);
    const blow = this.gust === 'blow';
    let hint;
    let torn = false;
    if (t.phase === 'reach') {
      // its end whips past: within reach of the shoulder it can be caught
      wire.tipPosition(_tip);
      const dx = _tip.x - p.position.x;
      const dz = _tip.z - p.position.z;
      const can = !this._walkBack && Math.hypot(dx, dz) <= WIRE.reach && _tip.y - ROOF_Y <= R.wire.reach;
      snap.aim = can ? this._pointerAt(_tip.x, _tip.y, _tip.z, WIRE.radius) : Infinity;
      // (a hand held out in its path closes on it as it comes: the button down counts as the grab, and a hand held
      // out while it is somewhere else is not a miss)
      if (snap.aim > 1) snap.pressed.M = 0;
      else if (snap.down.M) snap.pressed.M = Math.max(1, snap.pressed.M);
      g.localToWorld(this._handR.copy(_tip));
      hero.setHandTarget('R', can ? this._handR : null, { blend: 0.14 });
      hero.setAct(can ? 1 : 0.3);
      this._project(_tip.x, _tip.y, _tip.z, _px);
      ui.setRing(_px, clamp((Math.hypot(dx, dz) - WIRE.reach * 0.6) / 1.4), { label: can ? 'Catch' : '', state: can ? 'go' : '' });
      this._cursorState = snap.down.M ? 'grip' : can ? (snap.aim <= 1 ? 'on' : 'open') : 'open';
      hint = HINTS6.catch;
    } else if (this._regrip && !snap.down.M) {
      // (out of the scene with the wire in hand: it is held for the player until the button is down again)
      hero.setSpeed(0.35);
      this.room.worldToLocal(hero.getBonePosition('handR', this._wireAt));
      wire.hold(this._wireAt);
      this._cursorState = 'open';
      ui.showMash({ label: 'Haul it to the post', progress: t.progress, stage: 1, stages: 3, keys: [{ key: 'Mouse', state: 'next' }], hint: HINTS6.regrip });
      return;
    } else {
      this._regrip = false;
      // in hand: hauled to the post, stroke by stroke. In a gust: down on one knee, or it is torn away
      const braced = blow && input.isDown('brace');
      if (blow && !braced) {
        t.loose('torn');
        torn = true;
        this._slips++;
        this._lost = 'wind';
        this._hurt(GUST.hurt * 0.75, 'wind');
        audio.play('arc', { intensity: 0.4, pitch: 1.6 });
        audio.play('uiBack', { volume: 0.8 });
        ui.toast(fill('The gust tore it out of your hands! Hold SHIFT when a gust comes.'), { duration: 3.4, tone: 'warn' });
      }
      snap.aim = 0;
      snap.pull = braced ? 0 : Math.max(0, input.pointer.dy);
      if (braced) snap.pressed.S = 0;
      const clip = braced ? this._clip(hero, 'windCrouch', 'crouch') : this._clip(hero, 'wireHaul', 'braceWave');
      if (p.action !== clip && t.phase === 'held') p.playAction(clip, { loop: true, fade: 0.18 });
      this._cursorState = 'grip';
      ui.setRing(null);
      hint = this.gust ? HINTS6.gust : HINTS6.haul;
    }
    t.step(dt, snap);

    if (t.cue === 'grip') {
      audio.play('uiConfirm', { volume: 0.7 });
      audio.play('arc', { intensity: 0.3, pitch: 1.8 });
      if (!this._dragged) {
        // the first time: the wire takes the hero off the feet, down the slope (a scene)
        this._dragBeat();
        return;
      }
      p.playAction(this._clip(hero, 'wireHaul', 'braceWave'), { loop: true, fade: 0.15 });
      this._refreshObjectives();
      if (this._once('haulHint')) ui.toast(fill(HINTS6.haul), { duration: 5 });
    }
    if (t.slip === 'miss') {
      this._slips++;
      audio.play('uiBack', { volume: 0.5 });
    }
    if (t.slip === 'released' || torn) {
      // it is away again, whipping over the roof: back to where it comes past, to catch it again (and be taken down
      // the slope by it again: the haul begins at the rail)
      if (!torn) {
        this._slips++;
        audio.play('uiBack', { volume: 0.7 });
      }
      wire.hold(null);
      hero.setHandTarget('L', null, { blend: 0.2 });
      hero.setHandTarget('R', null, { blend: 0.2 });
      this._refreshObjectives();
      if (this._dragged) {
        this._dragged = false;
        t.progress = 0;
        this._walkBack = true;
        p.clearAction({ fade: 0.2 });
        const home = this._wireSpot(0, { x: 0, y: 0 });
        p.walkTo(home.x, home.y, { heading: BOW, speed: 1.4 }).then(() => {
          this._walkBack = false;
          if (!this._disposed && this.phase === 'wire' && this.wireTask.phase === 'reach') p.playAction(this._clip(hero, 'wireReach', 'idle'), { loop: true, fade: 0.2 });
        });
      } else p.playAction(this._clip(hero, 'wireReach', 'idle'), { loop: true, fade: 0.2 });
    }
    const held = t.phase === 'held';
    // the hero goes to the post as it comes (backward, up the slope)
    if (!this._walkBack) {
      const spot = this._wireSpot(t.progress);
      p.position.x = damp(p.position.x, spot.x, 6, dt);
      p.position.z = damp(p.position.z, spot.y, 6, dt);
    }
    if (held) {
      // hand over hand (the pose's own hands, along a line ahead of the chest); the wire's end is in them. Down on
      // one knee in a gust it is in the right fist, low
      hero.setHandTarget('R', null, { blend: 0.15 });
      hero.setHandTarget('L', null, { blend: 0.15 });
      if (this._braced) this.room.worldToLocal(hero.getBonePosition('handR', this._wireAt));
      else this._wireAt.set(p.position.x + WIRE_POSE.far - 0.06, ROOF_Y + WIRE_POSE.y, p.position.z);
      hero.setSpeed(t.pulling ? 1.3 : 0.35);
      wire.hold(this._wireAt);
      if (t.hit) {
        ui.pulseMash(1);
        audio.play('creak', { intensity: 0.5, pitch: 1.5 });
      }
    }
    if (t.complete) {
      this.task = null;
      ui.hideMash();
      ui.setRing(null);
      this._tieStart();
      return;
    }
    ui.showMash({
      label: held ? 'Haul it to the post' : 'Catch the wire',
      progress: t.progress,
      stage: held ? 1 : 0,
      stages: 3,
      keys: this.gust ? [{ key: 'Shift', state: 'hold' }] : t.keys(),
      hint,
    });
  }

  /**
   * THE WIRE TAKES HER. Caught at full stretch in a gust, it snatches the hero off the feet: thrown forward, down on the
   * seat and skidding feet first down the sloping roof toward the bow (the level carries the figure, the clip wireDrag
   * poses it), until the left foot slams into the forward rail's middle stanchion; held there braced, then up on to a
   * knee and on to the feet, the wire still in the fists, and the first pull back up the slope. One movement, filmed
   * from the rail; then the haul is the player's again, from there.
   */
  _dragBeat() {
    const { ui, audio } = this.game;
    const p = this.player;
    const hero = this.hero;
    const r = this._rig;
    this.phase = 'yank';
    this.task = null;
    this._hand(false);
    ui.hideMash();
    ui.setRing(null);
    ui.setMarker(null);
    this._cinema(true);
    this._setShots(DRAG_SHOTS);
    r.on = true;
    r.x = p.position.x;
    r.y = ROOF_Y;
    r.z = p.position.z;
    r.heading = BOW;
    const x0 = r.x;
    const z0 = r.z;
    hero.setHandTarget('L', null, { blend: 0.08 });
    hero.setHandTarget('R', null, { blend: 0.08 });
    hero.setAim(0, 0);
    hero.setSpeed(1);
    hero.playOnce(this._clip(hero, 'wireDrag', 'stumble'), { fade: 0.06 });
    this._face(hero, 'fear', 1);
    this._gust.k = 1;
    audio.play('waterSurge', { intensity: 0.8, pitch: 1.5 });
    audio.play('gasp', { pitch: hero.female ? 1.25 : 0.95 });
    this._yank = { t: 0, x0, z0, fetched: false, stood: false };
  }

  /** The drag, frame by frame (level time: the same at any frame rate). */
  _updateYank(dt) {
    const { audio } = this.game;
    const Y = this._yank;
    if (!Y) return;
    const hero = this.hero;
    const r = this._rig;
    const S = WIRE_PATH.stanchion;
    const T1 = DRAG6.fetch;
    Y.t += dt;
    const t = Y.t;
    // the path: still on the catch, a stumbling step, then the skid, faster and faster, to the stanchion
    let f = 0;
    if (t > 0.1) {
      const u = clamp((t - 0.1) / (T1 - 0.1));
      f = 0.12 * smoothstep(0, 0.22, u) + 0.88 * Math.pow(clamp((u - 0.12) / 0.88), 1.5);
    }
    // (at the fetch-up the body is thrown on a few centimetres and comes back)
    const kick = t > T1 ? 0.05 * Math.exp(-(t - T1) * 9) * Math.sin((t - T1) * 18) : 0;
    r.x = lerp(Y.x0, S.x, f) + kick;
    r.z = lerp(Y.z0, S.z, f);
    r.heading = BOW;
    if (!Y.fetched && t >= T1) {
      Y.fetched = true;
      audio.play('impact', { intensity: 0.8, pitch: 0.9 });
      audio.play('hammer', { intensity: 0.7, pitch: 1.3 });
      audio.play('gasp', { pitch: hero.female ? 1.1 : 0.85 });
      this._face(hero, 'pain', 0.9);
      this._after(0.5, () => this._face(hero, 'effort', 1));
    }
    if (!Y.stood && t >= DRAG6.duration) {
      // on the feet: the first pull back up the slope, a step back with it
      Y.stood = true;
      hero.play(this._clip(hero, 'wireHaul', 'braceWave'), { fade: 0.15 });
      hero.setAct(0.7);
    }
    if (Y.stood) r.x = S.x - 0.12 * smoothstep(0, 1, (t - DRAG6.duration) / 0.7);
    if (t >= DRAG6.duration + 0.7) this._yankEnd();
  }

  /** The wire's end in the right fist all the way (after the figure is posed for the frame). */
  _yankHold() {
    this.room.worldToLocal(this.hero.getBonePosition('handR', this._wireAt));
    this.wireless.roof.wire.hold(this._wireAt);
  }

  /** The scene is over: the haul is the player's, from where the hero stands. */
  _yankEnd() {
    const { ui, input } = this.game;
    const p = this.player;
    const hero = this.hero;
    const r = this._rig;
    this._yank = null;
    this._dragged = true;
    r.on = false;
    p.teleport(r.x, r.z, BOW);
    p.playAction(this._clip(hero, 'wireHaul', 'braceWave'), { loop: true, fade: 0 });
    this._face(hero, 'effort', 0.7);
    this._cinema(false);
    this._endShots(0.9);
    this.cam.yaw = BOW - 0.3;
    this.cam.pitch = 0.18;
    this.phase = 'wire';
    this.task = this.wireTask;
    this._regrip = !input.pointer.down;
    this._hand(true);
    this._refreshObjectives();
    if (this._once('haulHint')) ui.toast(fill(HINTS6.haul), { duration: 5 });
  }

  /** At the post: round and round it. */
  _tieStart() {
    const { ui } = this.game;
    const p = this.player;
    const hero = this.hero;
    this.phase = 'tie';
    p.teleport(WIRE_PATH.to.x, WIRE_PATH.to.z, BOW);
    p.inputEnabled = false;
    p.playAction(this._clip(hero, 'tieOff', 'tryDoor'), { loop: true, fade: 0.2 });
    hero.setSpeed(1);
    hero.setHandTarget('L', null, { blend: 0.2 });
    this.tieTask.reset();
    this.task = this.tieTask;
    this.cam.yaw = BOW + 0.35;
    this.cam.pitch = 0.42;
    this._hand(true);
    this._refreshObjectives();
    ui.toast(fill(HINTS6.tie), { duration: 5 });
  }

  _updateTie(dt) {
    const { ui, input, audio } = this.game;
    const t = this.tieTask;
    const w = this.wireless;
    const hero = this.hero;
    const g = w.group;
    if (this.task !== t) return;
    const snap = readInput(input, this._snap);
    // the angle of the cursor about the post's top, on the screen
    this._project(POST.x, POST.y, POST.z, _px);
    const ptr = input.pointer;
    const dx = ptr.x - _px.x;
    const dy = ptr.y - _px.y;
    snap.turn = ptr.inside && _px.onScreen && Math.hypot(dx, dy) > TIE.radius ? Math.atan2(dy, dx) : null;
    t.step(dt, snap);
    if (snap.turn !== null) this._tieAngle = snap.turn;
    // the right hand goes round the post with it, the wire's end in it
    const a = this._tieAngle;
    // (the hero looks forward: right on the screen is starboard, down the screen is toward the hero)
    const c = POST_POSE.circle;
    this._wireAt.set(POST.x - c * Math.sin(a), POST.y - 0.05, POST.z + c * Math.cos(a));
    g.localToWorld(this._handR.copy(this._wireAt));
    hero.setHandTarget('R', this._handR, { blend: 0.1, grip: 1 });
    hero.setAct(t.progress);
    w.roof.wire.hold(this._wireAt);
    if (t.hit) {
      ui.pulseMash(1.2);
      audio.play('creak', { intensity: 0.6, pitch: 1.2 + 0.2 * t.hits });
    }
    if (t.slip === 'slack') {
      this._slips++;
      audio.play('uiBack', { volume: 0.6 });
    }
    if (t.complete) {
      this.task = null;
      this._hand(false);
      ui.hideMash();
      ui.setRing(null);
      this._wireDone();
      return;
    }
    ui.showMash({ label: 'Make it fast', progress: t.progress, stage: 2, stages: 3, keys: t.keys(), hint: HINTS6.tie });
    ui.setRing(_px, 1 - t.progress, { label: `${Math.floor(Math.abs(t.wound))} / ${TIE.turns}` });
    this._cursorState = snap.down.M ? 'grip' : 'open';
  }

  /**
   * MADE FAST. The last turn hauled tight: the wire snaps taut from the post to the spreader and sings, sparks run off
   * the insulator. Then the gust: down on one knee, an arm round the post, the spray going over her; it passes, she is
   * up, looking up the wire at the mast. Hale's shout comes up the skylight. Then down again.
   */
  async _wireDone() {
    const { ui, audio } = this.game;
    const p = this.player;
    const hero = this.hero;
    const w = this.wireless;
    this.phase = 'made';
    this._fast = true;
    this._cinema(true);
    this._setShots(MADE_SHOTS);
    // the last heave on it (tieOff at act 1: the fist hauled back to the chest)
    hero.setHandTarget('R', null, { blend: 0.12 });
    hero.setAct(1);
    this._face(hero, 'effort', 1);
    await this._wait(0.35);
    if (!this._still('made')) return;
    w.roof.wire.fasten();
    audio.play('arc', { intensity: 0.9, pitch: 1.2 });
    audio.play('creak', { intensity: 0.8, pitch: 1.8 });
    audio.play('objective');
    ui.flashObjective('roof');
    await this._wait(0.9);
    if (!this._still('made')) return;
    // the gust: down on one knee, the right arm round the post
    this._madeGust = this._clock + 2.0;
    audio.play('waterSurge', { intensity: 0.9, pitch: 1.4 });
    audio.play('groan', { intensity: 0.6, pitch: 1.3 });
    p.playAction(this._clip(hero, 'windCrouch', 'crouch'), { loop: true, fade: 0.22 });
    w.group.localToWorld(this._handR.set(POST.x - 0.04, ROOF_Y + 0.5, POST.z - 0.05));
    hero.setHandTarget('R', this._handR, { blend: 0.25, grip: 1 });
    hero.setAct(0.8);
    this._face(hero, 'strain', 1);
    await this._wait(2.1);
    if (!this._still('made')) return;
    // it passes: up, and a look up the wire at the mast
    hero.setHandTarget('R', null, { blend: 0.35 });
    p.playAction(this._clip(hero, 'windLean', 'idle'), { loop: true, fade: 0.45 });
    hero.setAct(0.1);
    hero.setLookTarget(w.group.localToWorld(_a.set(5.5, ROOF_Y + 8, 0.3)));
    this._face(hero, 'relief', 0.8);
    this._say(LINES6.made, 2.6, true, HALE);
    await this._wait(2.0);
    if (!this._still('made')) return;
    hero.setLookTarget(null);
    this._face(hero, null, 0);
    p.clearAction({ fade: 0.3 });
    await this._climbDown();
    if (!this._still('made')) return;
    this._setBeat('sos');
    saveCheckpoint('sos', this.health.value);
    this.things.setEnabled('wire', false);
    this.things.setEnabled('key', true);
    this._say(LINES6.rhythm, 4, true, HALE);
    this._free();
  }

  // ------------------------------------------------------------------------------------------- the key

  async _keySequence() {
    const p = this.player;
    const c = this.companion;
    this._take('take');
    c.walkTo(A.tomStand.x, A.tomStand.z, { speed: 1.4, heading: A.tomStand.ry }).then(() => {
      if (!this._disposed && c.mode !== 'follow') c.stay();
    });
    await p.walkTo(A.keyStand.x, A.keyStand.z, { heading: A.keyStand.ry });
    if (!this._still('take')) return;
    this._beginSending();
  }

  /** At the key: the hero's hand on it, the picture over the shoulder, and Hale taps the first group. */
  _beginSending() {
    const p = this.player;
    this.phase = 'send';
    this._setBeat(this.morse.group >= GROUPS.positionFrom ? 'position' : 'sos');
    p.inputEnabled = false;
    this.things.enabled = false;
    this.things.setEnabled('key', false);
    this.game.ui.setMarker(null);
    this.game.ui.showPrompt(null);
    p.teleport(A.keyStand.x, A.keyStand.z, A.keyStand.ry);
    p.playAction('keyDesk', { loop: true, fade: 0.25 });
    this.task = this.morse;
    this._arcIn = ARC.first;
    this._setShots(SEND_SHOTS);
    this._hand(true); // (the left button is the key)
    this._startDemo();
    this._refreshObjectives();
    if (this._once('keyHint')) this.game.ui.toast(fill(HINTS6.key), { duration: 6 });
  }

  /** Hale taps the group in hand out on the desk. */
  _startDemo() {
    this._demo = { pattern: this.morse.pattern, i: 0, t: 0, next: TAP.lead, end: Infinity };
    this.demo = true;
  }

  _updateDemo(dt) {
    const { ui, audio } = this.game;
    const d = this._demo;
    const m = this.morse;
    d.t += dt;
    if (d.i < d.pattern.length && d.t >= d.next) {
      const dash = d.pattern[d.i] === '-';
      audio.play('keyTap', { intensity: dash ? 0.9 : 0.2, pitch: 1 + 0.04 * (d.i % 2) });
      this._haleTap = 1;
      this._haleHold = dash ? 0.3 : 0.08; // a dash: his fingers stay down longer
      d.i++;
      d.next += dash ? TAP.dashLen : TAP.dot;
      if (d.i === d.pattern.length) d.end = d.next + TAP.after;
    }
    if (d.t >= d.end) {
      // the key is the player's (a press begun while he was still tapping does not count)
      this._demo = null;
      this.demo = false;
      m.skipTo(m.group);
      if (this.game.input.pointer.down) m.lock();
      return;
    }
    ui.showMash({ label: this._strip(m.name, d.pattern, d.i), progress: m.progress, stage: this.beat === 'position' ? 1 : 0, stages: 2, keys: [{ key: 'Mouse', state: 'idle' }], hint: HINTS6.listen });
  }

  /** "S   ● ● ○": the group's name and its marks, those done filled in. */
  _strip(name, pattern, done) {
    let s = '';
    for (let i = 0; i < pattern.length; i++) {
      const dash = pattern[i] === '-';
      s += (i ? ' ' : '') + (i < done ? (dash ? '▬▬' : '●') : dash ? '▭▭' : '○');
    }
    return `${name}    ${s}`;
  }

  _updateSend(dt) {
    const { ui, input, audio } = this.game;
    const m = this.morse;
    if (this.task !== m) return;
    this._updateArc(dt);
    if (this.phase !== 'send') return;
    if (this._demo) {
      this._updateDemo(dt);
      this._setKey(false, dt);
      this._cursorState = 'open';
      return;
    }
    m.step(dt, readInput(input, this._snap));
    this._setKey(m.holding && !m._locked, dt);
    if (m.mark) {
      if (m.hit) ui.pulseMash(1);
      else {
        this._slips++;
        audio.play('uiBack', { volume: 0.6 });
        if (this._clock - this._againAt > 5) {
          this._againAt = this._clock;
          this._say(LINES6.again, 1.6, false, HALE);
        }
      }
    } else if (m.slip === 'long') {
      this._slips++;
      audio.play('uiBack', { volume: 0.6 });
    }
    if (this._afterMarks()) return;
    const arcing = !!this._arc;
    const held = m.holding && !m._locked;
    ui.showMash({
      label: this._strip(m.name, m.pattern, m.index),
      progress: m.progress,
      stage: this.beat === 'position' ? 1 : 0,
      stages: 2,
      keys: [{ key: 'Mouse', state: arcing ? 'forbidden' : held ? 'hold' : 'next' }],
      hint: arcing ? HINTS6.arc : held ? (m.held >= KEY.dash ? 'A DASH: let go' : 'a dot...') : m.expected === '-' ? 'Next: a dash. HOLD the mouse button' : 'Next: a dot. TAP the mouse button',
    });
    this._cursorState = arcing ? 'bad' : held ? 'grip' : 'open';
  }

  /** What a finished group, or the finished message, leads to. Returns true when the sending is over. */
  _afterMarks() {
    const { ui, audio } = this.game;
    const m = this.morse;
    if (m.complete) {
      this._replySequence();
      return true;
    }
    if (m.cue !== 'group') return false;
    // a group is out: the next one is tapped
    if (m.group === GROUPS.positionFrom && this._once('sosOut')) {
      // SOS is out: the checkpoint
      saveCheckpoint('position', this.health.value);
      this._setBeat('position');
      ui.flashObjective('send');
      audio.play('objective');
      this._say(LINES6.good, 2.6, true, HALE);
      // (what the boy asks while it goes out)
      this._say(LINES6.where, 2.4, false, HALE);
      this._say(LINES6.liverpool, 2, false, TOM);
      this._say(LINES6.near, 2, false, HALE);
    }
    this._startDemo();
    return false;
  }

  /** The key, its spark and its note: down while the player's press is being timed. */
  _setKey(down, dt) {
    const live = down && !this._dead && this.charge > 0;
    this._key = dt > 0 ? damp(this._key, live ? 1 : 0, 40, dt) : live ? 1 : 0;
    this.wireless.key.setDown(this._key);
    this.hero.setAct(this._key);
    this._setTone(live);
  }

  _setTone(on) {
    if (on === this._tone) return;
    this._tone = on;
    this.game.audio.setLoopVolume('spark', on ? 0.42 : 0, on ? 0.006 : 0.025);
  }

  // ------------------------------------------------------------------------------------------- the arcs

  _updateArc(dt) {
    const { ui, audio, shake } = this.game;
    const set = this.wireless.set;
    const m = this.morse;
    const p = this.player;
    let a = this._arc;
    if (!a) {
      if (this._demo) return; // (none begins while Hale is tapping)
      if (!this._arcNow) {
        if (this._calm) return; // (tests ask for their own)
        this._arcIn -= dt;
        if (this._arcIn > 0) return;
      }
      this._arcNow = false;
      a = this._arc = { t: 0, stage: 'warn', shocked: false };
      audio.play('lightFlicker', { intensity: 0.9 });
      if (this._once('arcing')) this._say(LINES6.arcing, 2, true, HALE);
    }
    a.t += dt;
    if (a.stage === 'warn') {
      set.arcWarn(Math.min(1, a.t / ARC.warn));
      if (a.t < ARC.warn) return;
      a.stage = 'arc';
      a.t = 0;
      set.arc(1);
      audio.play('arc', { intensity: 0.9 });
      shake.add(0.22);
    }
    // a hand on the key while it arcs
    if (!a.shocked && m.holding && !this._demo) {
      a.shocked = true;
      m.shock();
      this._slips++;
      this._lost = 'hurt';
      this._hurt(ARC.hurt, 'shock');
      this._setKey(false, 0);
      p.playAction('flinch', { fade: 0.05, then: 'keyDesk' });
      audio.play('gasp', { pitch: this.hero.female ? 1.2 : 0.95 });
      shake.add(0.3);
      ui.toast(fill('A shock! Take your hand off the key when the set arcs.'), { duration: 3.4, tone: 'warn' });
    }
    if (a.t >= ARC.length) {
      set.arcWarn(0);
      this._arc = null;
      this._arcIn = ARC.every[0] + (ARC.every[1] - ARC.every[0]) * this._rng();
    }
  }

  // ------------------------------------------------------------------------------------------- the reply

  async _replySequence() {
    const { ui, audio, shake } = this.game;
    const p = this.player;
    const c = this.companion;
    const w = this.wireless;
    this.task = null;
    this.phase = 'reply';
    this._setBeat('reply');
    this._hand(false);
    this._demo = null;
    this.demo = false;
    this._arc = null;
    w.set.arcWarn(0);
    this._setKey(false, 0);
    ui.hideMash();
    ui.setMarker(null);
    ui.flashObjective('send');
    audio.play('objective');
    this._hush();
    this._cinema(true);
    this._setShots(REPLY_SHOTS);
    this._say(LINES6.all, 2.4, true, HALE);
    await this._wait(2.2);
    if (!this._still('reply')) return;
    p.clearAction({ fade: 0.3 });
    // the receiver comes alive: somebody is answering
    this._receive = { t: 0 };
    await this._wait(2.6);
    if (!this._still('reply')) return;
    this._say(LINES6.calling, 3.2, true, HALE);
    // (over their heads the mast is going: it takes a couple of seconds to come down)
    w.roof.mast.fall();
    audio.play('groan', { intensity: 1, pitch: 0.8 });
    audio.play('woodCrack', { intensity: 0.9, pitch: 0.7 });
    await this._wait(1.9);
    if (!this._still('reply')) return;
    // ...and it comes down: the aerial, through the skylight
    this._receive = null;
    w.set.receive(0);
    this._setTone(false);
    this._dead = true;
    if (!w.skylight.crashed) w.skylight.crash();
    w.aerial.fall();
    w.set.die();
    audio.play('impact', { intensity: 1 });
    audio.play('doorBurst', { intensity: 1, pitch: 0.6 });
    audio.play('arc', { intensity: 1 });
    audio.play('glassBurst', { intensity: 0.7 });
    audio.play('groan', { intensity: 0.9 });
    shake.add(0.9);
    p.playAction('flinch', { fade: 0.05 });
    ui.clearSubtitle();
    this._hush();
    await this._wait(3.4);
    if (!this._still('reply')) return;
    this._say(LINES6.mast, 2.4, true, HALE);
    await this._wait(2.7);
    if (!this._still('reply')) return;
    this._say(LINES6.got, 1.6, true);
    await this._wait(1.9);
    if (!this._still('reply')) return;
    this._say(LINES6.dunno, 1.6, true, HALE);
    await this._wait(2.3);
    if (!this._still('reply')) return;
    this._say(LINES6.boat, 3.4, true, HALE);
    await this._wait(3.7);
    if (!this._still('reply')) return;
    this._say(LINES6.come, 1.5, true);
    await this._wait(1.8);
    if (!this._still('reply')) return;
    this._say(LINES6.stay, 3, true, HALE);
    await this._wait(3.2);
    if (!this._still('reply')) return;
    this._cinema(false);
    this._endShots(1.0);
    this.phase = 'roam';
    this._setBeat('leave');
    this.things.setEnabled('door', true);
    this.things.enabled = true;
    p.inputEnabled = true;
    c.follow(p);
    this.cam.yaw = -BOW;
    this._refreshObjectives();
  }

  /** The reply, as the receiver shows it: its lamp and needle follow the marks of MERIDIAN. */
  _updateReceive(dt) {
    const r = this._receive;
    if (!r) return;
    r.t += dt;
    // 0.09 s a unit: a dot one unit on, a dash three, one off between marks, three between letters
    let t = r.t / 0.09;
    let on = false;
    for (const ch of REPLY) {
      const len = ch === '.' ? 1 : ch === '-' ? 3 : 2;
      if (t < len) {
        on = ch !== ' ';
        break;
      }
      t -= len + (ch === ' ' ? 0 : 1);
      if (t < 0) break;
    }
    this.wireless.set.receive(on ? 1 : 0.08);
    if (on !== r.on) {
      r.on = on;
      this.game.audio.setLoopVolume('spark', on ? 0.14 : 0, 0.01);
    }
  }

  // ------------------------------------------------------------------------------------------- the door

  async _leaveSequence() {
    const { audio, ui } = this.game;
    const p = this.player;
    this._take('leaving');
    ui.showControls(false);
    await p.walkTo(A.doorStand.x, A.doorStand.z, { heading: A.doorStand.ry });
    if (!this._still('leaving')) return;
    this._say(LINES6.will, 1.6, true, TOM);
    await this._wait(1.8);
    if (!this._still('leaving')) return;
    this._say(LINES6.heard, 2.2, true);
    p.playAction('tryDoor', { fade: 0.1 });
    await this._wait(0.7);
    if (!this._still('leaving')) return;
    this._doorTo = 1;
    audio.play('wardrobeOpen', { intensity: 0.7 });
    await this._wait(1.0);
    if (!this._still('leaving')) return;
    p.clearAction({ fade: 0.2 });
    p.walkTo(-WIRELESS.halfX - 0.9, WIRELESS.door.z, { speed: 1.5, heading: -BOW });
    await this._wait(1.5);
    if (!this._still('leaving')) return;
    this._complete();
  }

  async _complete() {
    const { ui, audio } = this.game;
    audio.stopMusic({ fade: 2 });
    await ui.fade(1, 1.6);
    if (this._disposed) return;
    this.phase = 'complete';
    ui.showHUD(false);
    ui.setLetterbox(false, 0);
    ui.clearSubtitle();
    audio.play('levelComplete');
    // the end of chapter 3: the figures are those of both its parts, the drowned deck and this room
    const total = recordPart(3, 6, { time: this.time, damage: this.health.taken, cleanTasks: Math.max(0, 4 - Math.min(4, Math.floor(this._slips / 2))), tasks: 4 });
    const secs = Math.round(total.time);
    ui.showLevelComplete({
      chapter: CH.kicker,
      title: CH.title,
      hero: fill('{full}'),
      stats: [
        { label: 'Time', value: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` },
        { label: 'Damage taken', value: String(Math.round(total.damage)) },
        { label: 'Slips', value: String(Math.max(0, total.tasks - total.cleanTasks)) },
      ],
      nextTitle: CHAPTERS[4] ? CHAPTERS[4].title : null, // (the next chapter played is The Flare: the boat deck chapter was cut)
      onContinue: this.onContinue ? () => this.onContinue() : undefined,
      onReplay: () => (this.onReplayChapter || this.onRestart)?.(null),
      onMenu: () => this.onQuit?.(),
    });
  }

  // ------------------------------------------------------------------------------------------- the people

  /**
   * Hale: 'pinned' face down under the cabinet; 'dragged' the same, being hauled out by the wrist; 'kneel' up on his
   * knees clear of it, curled round the hand; 'free' on his feet, the hand held to his chest; 'tap' at the desk.
   */
  _haleSet(mode) {
    const hale = this.hale;
    const g = hale.group;
    const was = this._haleMode;
    this._haleMode = mode;
    hale.setAct(0);
    hale.setAim(0, 0);
    if (mode === 'pinned' || mode === 'dragged') {
      if (mode === 'pinned') {
        hale.setHandTarget('L', null);
        hale.setHandTarget('R', null);
        g.position.set(PINNED.x, 0, PINNED.z);
        g.rotation.set(0, PINNED.ry, 0);
        hale.play(this._clip(hale, 'pinnedFloor', 'pinned'), { fade: 0 });
        hale.setShiver(0.4);
        hale.setLookTarget(null);
      }
      hale.setGroundShadow(0.6, 0);
    } else if (mode === 'kneel') {
      // up on to his knees where he lies, turning to face the room: the arm comes in to his chest
      hale.setHandTarget('L', null, { blend: 0.6 });
      hale.setHandTarget('R', null, { blend: 0.6 });
      this._kneelFrom = { x: g.position.x, z: g.position.z, ry: g.rotation.y, t: 0 };
      hale.play(this._clip(hale, 'freedCurl', 'cradleHand'), { fade: 1.0 });
      hale.setShiver(0.3);
      hale.setGroundShadow(1, 0);
    } else if (mode === 'tap') {
      hale.setHandTarget('L', null);
      hale.setHandTarget('R', null);
      g.position.set(HALE_TAP.x, 0, HALE_TAP.z);
      g.rotation.set(0, HALE_TAP.ry, 0);
      hale.play(this._clip(hale, 'cradleHand', 'leanRail'), { fade: was === 'free' ? 0.4 : 0 });
      hale.setShiver(0.12);
      hale.setGroundShadow(1, 0);
    } else {
      hale.setHandTarget('L', null, { blend: 0.4 });
      hale.setHandTarget('R', null, { blend: 0.4 });
      this._haleRy = was === 'kneel' ? HALE_KNEEL.ry : g.rotation.y;
      hale.play(this._clip(hale, 'cradleHand', 'flinch'), { fade: was === 'kneel' ? 0.9 : 0.15 });
      hale.setShiver(0.18);
      hale.setGroundShadow(1, 0);
    }
  }

  /** Hale walks (he has no controller of his own): a straight line, then his pose again. */
  async _haleGo(x, z, ry, seconds) {
    const hale = this.hale;
    const g = hale.group;
    const from = { x: g.position.x, z: g.position.z, ry: this._haleRy ?? g.rotation.y };
    const phase = this.phase;
    const pose = hale.current;
    hale.play('walk', { fade: 0.15 });
    hale.setSpeed(Math.min(1.6, Math.hypot(x - from.x, z - from.z) / Math.max(0.2, seconds) / 1.1));
    for (let s = 0; s < 1; ) {
      await this._wait(1 / 60);
      if (this._disposed || this.phase !== phase) return;
      s = Math.min(1, s + 1 / (60 * seconds));
      const k = smoothstep(0, 1, s);
      g.position.x = lerp(from.x, x, k);
      g.position.z = lerp(from.z, z, k);
      // (turning the short way round)
      let d = ry - from.ry;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this._haleRy = from.ry + d * Math.min(1, k * 1.6);
    }
    hale.setSpeed(1);
    hale.play(pose, { fade: 0.25 });
  }

  /** Tom and his torch, and Hale: who does what, who looks at whom. */
  _updatePeople(dt) {
    const c = this.companion;
    const w = this.wireless;
    const hale = this.hale;
    const tom = this.tom;
    const g = w.group;
    const sending = this.phase === 'send';
    // Hale
    const H = this._hale;
    const mode = this._haleMode;
    H.cry = Math.max(0, (H.cry || 0) - dt * 0.9);
    if (mode === 'pinned' || mode === 'dragged') {
      const D = this._dragHale;
      if (D && mode === 'dragged') {
        // the boy hauls in heaves, leaning back, stepping back; she holds it up over them
        D.t += dt;
        const k = Math.min(1, D.t / HATCH.drag);
        H.drag = clamp(k + 0.06 * Math.sin(k * Math.PI * 6) * (1 - k));
        c.position.x = D.tx0 + (DRAG_TO.x - PINNED.x) * H.drag;
        tom.setAct(0.7 + 0.3 * Math.abs(Math.sin(D.t * 5)));
        w.hatch.setLift(1);
        this._holdWorld(0, this._handL);
        this._holdWorld(1, this._handR);
      }
      // where the drag has got him to (0 under it .. 1 out)
      const dx = (DRAG_TO.x - PINNED.x) * H.drag;
      const dz = (DRAG_TO.z - PINNED.z) * H.drag;
      hale.group.position.set(PINNED.x + dx, 0, PINNED.z + dz);
      hale.group.rotation.set(0, PINNED.ry, 0);
      // the right hand: flat under its edge, dragged out after him (it stays on the floor)
      const hr = HALE_PINNED.handR;
      g.localToWorld(this._haleR.set(hr.x + dx, hr.y, hr.z + 0.25 * H.drag));
      hale.setHandTarget('R', this._haleR, { blend: 0.25 });
      // the left: pushing at the floor, or up to the boy's hands on its wrist
      if (this._tomPull) g.localToWorld(this._haleL.set(GRIP_AT.x + dx, GRIP_AT.y, GRIP_AT.z));
      else g.localToWorld(this._haleL.set(HALE_PINNED.handL.x + dx, HALE_PINNED.handL.y, HALE_PINNED.handL.z));
      hale.setHandTarget('L', this._haleL, { blend: 0.35 });
      // the struggle: he heaves at it now and then and fails; the weight shifts on him if nobody is lifting it
      if (mode === 'pinned' && (this.phase === 'roam' || (this.phase === 'lift' && this.hatchTask.phase !== 'held'))) {
        H.shiftIn -= dt;
        if (H.shiftIn <= 0) this._weightShifts(false);
        const fight = 0.5 + 0.5 * Math.sin(this._clock * 0.9) * Math.sin(this._clock * 0.37 + 1);
        H.strain = damp(H.strain, Math.max(0.25 + 0.55 * fight, H.cry), 2.5, dt);
      }
      // the head: up and round to whoever is speaking or near, down when the pain takes him
      const hd = hale.getBonePosition('head', _b);
      this.room.worldToLocal(hd);
      const tgt = this._talk.fig && this._talk.fig !== hale ? this._talk.fig : this.hero;
      tgt.getBonePosition('head', _a);
      this.room.worldToLocal(_a);
      const yaw = clamp(Math.atan2(_a.z - hd.z, -(_a.x - hd.x)) / DEG, -45, 45);
      const lift = H.cry > 0.5 ? 0.15 : this.phase === 'intro' ? H.lift : 0.85;
      H.turn = damp(H.turn, yaw, 3, dt);
      hale.setAim(H.turn, 40 * lift * (1 - 0.6 * H.cry));
      hale.setAct(clamp(H.strain + 0.4 * H.cry));
      // (the tremble is mostly the pose's own, in the trunk and head: the figure's shiver comes after its hand targets
      // and would slide the trapped hand about on the floor)
      hale.setShiver(0.3 + 0.3 * H.strain + 0.3 * H.cry);
      this._face(hale, 'pain', clamp(H.pain + 0.3 * H.cry));
    } else if (mode === 'kneel') {
      // up on to his knees, turning to face the room
      const K = this._kneelFrom;
      if (K && K.t < 1) {
        K.t = Math.min(1, K.t + dt / 1.0);
        const k = smoothstep(0, 1, K.t);
        hale.group.position.set(lerp(K.x, HALE_KNEEL.x, k), 0, lerp(K.z, HALE_KNEEL.z, k));
        hale.group.rotation.set(0, lerp(K.ry, HALE_KNEEL.ry, k), 0);
      }
      hale.setAct(0.6 + 0.4 * H.cry);
      // his head comes up when he speaks to the hero
      H.lift = damp(H.lift, this._talk.fig === hale ? 1 : 0.15, 3, dt);
      hale.setAim(0, 40 * H.lift);
      this._face(hale, 'pain', 0.85);
    } else if (mode === 'free') {
      this._stand(hale.group, this._haleRy ?? hale.group.rotation.y, false);
      this._face(hale, 'pain', 0.55);
    } else if (this._haleMode === 'tap') {
      this._stand(hale.group, HALE_TAP.ry, false);
      this._face(hale, 'pain', 0.4);
      // two fingers on the desk beside the key: down on a tap
      this._haleHold = Math.max(0, (this._haleHold || 0) - dt);
      if (this._haleHold <= 0) this._haleTap = Math.max(0, this._haleTap - dt * 9);
      g.localToWorld(this._haleL.set(DESK_X + 0.2, WIRELESS.desk.top + 0.03 + 0.05 * (1 - this._haleTap), HALE_TAP.z - 0.2));
      hale.setHandTarget('L', this._haleL, { blend: 0.15 });
      hale.setAct(this._haleTap);
    }
    // Tom, hauling on his wrist: both fists round it, one behind the other
    if (this._tomPull) {
      const dx = (DRAG_TO.x - PINNED.x) * H.drag;
      g.localToWorld(this._tomL.set(GRIP_AT.x + dx - 0.02, GRIP_AT.y + 0.01, GRIP_AT.z + 0.05));
      g.localToWorld(this._tomR.set(GRIP_AT.x + dx - 0.07, GRIP_AT.y, GRIP_AT.z + 0.1));
      tom.setHandTarget('L', this._tomL, { blend: 0.2, grip: 1 });
      tom.setHandTarget('R', this._tomR, { blend: 0.2, grip: 1 });
    }
    const pinned = mode === 'pinned' || mode === 'dragged';
    c.lookAt = sending ? null : this._tomPull || (pinned && !this.onRoof) ? hale.getBonePosition('head', _b) : this.hero.getBonePosition('head', _b);
    c.update(dt);
    this._stand(tom.group, c.heading, this.onRoof);
    tom.update(dt);
    // (while the room's own lamps burn the torch adds little; once the set is dead it is the light of the room)
    this.torch.intensity = this._dead ? TORCH_DARK : TORCH_LAMPS;
    // at the key the boy holds his light on it; with the hero on the roof, up the hatchway; hauling at Hale's arm it
    // stands on the desk, shining across it at the plate
    if (this._torchDown) this.torch.place(this._torchAt.set(-0.55, 0.06, -0.45), this._torchAim.set(0.45, 0.45, 0.1));
    else if (sending || this.phase === 'reply') this.torch.carry(tom, this.room, _aim.set(w.key.spot.x, w.key.spot.y, w.key.spot.z), dt);
    else if (this.onRoof || this.phase === 'climb') this.torch.carry(tom, this.room, _aim.set(SKY.x, WIRELESS.height + 0.4, SKY.z), dt);
    else if (pinned || mode === 'kneel') {
      // the boy keeps his light on the man on the floor
      this.torch.carry(tom, this.room, this.room.worldToLocal(hale.getBonePosition('head', _aim)), dt);
    } else this.torch.carry(tom, this.room, null, dt);
    // (and a little of its spill on his face down there, where the room's lamps do not reach)
    this.haleLight.intensity = !this.onRoof && (pinned || mode === 'kneel') ? 0.9 : 0;
    if (this.haleLight.intensity > 0) {
      hale.getBonePosition('head', _a);
      this.room.worldToLocal(_a);
      this.haleLight.position.set(_a.x - 0.55, _a.y + 0.45, _a.z + 0.2);
    }
    // Hale watches the key while it is being worked, the hero otherwise
    if (sending) hale.setLookTarget(g.localToWorld(_a.set(w.key.spot.x, w.key.spot.y, w.key.spot.z)));
    else if (pinned) hale.setLookTarget(null);
    else hale.setLookTarget(this.hero.getBonePosition('head', _a));
    // the hero and the boy look at the man under it while he is there
    if (pinned && !this.onRoof && (this.phase === 'roam' || this.phase === 'intro')) this.hero.setLookTarget(hale.getBonePosition('head', _a));
    hale.update(dt);
  }

  /** The hand's ring, where the mouse is. */
  _updateCursor() {
    const { input, ui } = this.game;
    const p = input.pointer;
    if (!p.inside) {
      ui.setCursor(null);
      return;
    }
    ui.setCursor(p, { state: this._cursorState || 'open' });
  }

  _onStep(e) {
    const { audio } = this.game;
    const wet = this.onRoof || this._flood > 0.02;
    audio.play(wet ? 'stepWet' : 'stepDry', { volume: e.running ? 1 : 0.7, pitch: 0.92 + Math.random() * 0.16 });
  }

  // ------------------------------------------------------------------------------------------- debug

  /** debug.skipTo: put the world at the start of a beat (tests must not depend on walking or fast fingers). */
  _skipTo(beat) {
    if (!BEATS6.includes(beat) || this.phase === 'complete' || this.phase === 'dead') return false;
    const { ui } = this.game;
    ui.hideMash();
    ui.showPrompt(null);
    ui.setMarker(null);
    ui.setRing(null);
    ui.setLetterbox(false, 0);
    this._world(beat === 'reply' ? 'position' : beat);
    this._beginPlay();
    if (beat === 'hatch') this._liftStart();
    else if (beat === 'sos' || beat === 'position') this._beginSending();
    else if (beat === 'reply') {
      this._beginSending();
      this.morse.win();
      this._replySequence();
    }
    return true;
  }

  dispose() {
    if (this._disposed) return;
    super.dispose();
    const { audio, ui } = this.game;
    audio.stopLoop('spark', { fade: 0.1 });
    audio.stopLoop('wind', { fade: 0.3 });
    ui.setCharge(null);
    this._offStep?.();
    this._offBlur?.();
    this.camera.fov = CAMERA.fov;
    this.player.dispose();
    this.cam.dispose();
    this.companion.dispose();
    this.torch.dispose();
    this.glow.removeFromParent();
    this.glow.dispose();
    this.haleLight.removeFromParent();
    this.haleLight.dispose();
    this.tom.group.removeFromParent();
    this.tom.dispose();
    this.hale.group.removeFromParent();
    this.hale.dispose();
    this.hero.dispose();
    this.wireless.dispose();
  }
}
