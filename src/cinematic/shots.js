// The opening film's shot list and its cue sheet.
//
// SHOTS: { name, stage: 'sea' | 'cabin', t0, t1, cast?, mood?, shake?: [offsetScale, angleScale], bloom?, frame(rig, t, u) }
//   bloom overrides the stage's bloom settings for that shot.
//   frame() places rig.camera for film time t (u = 0..1 through the shot). It must be a pure function of t.
//   rig = { camera, sea: SeaStage, cabin: CabinStage } and the helpers below.
// CUES: { t, dur?, run(film, d?) } fired when the playhead crosses t during playback; a seek landing inside a
//   cue's `dur` re-runs it with the time left. Cues with a `state` key (ambience, music, fade) are re-applied on a
//   seek: the last one of each key before the new time wins (a fade cue lands part-way to its `level` if the seek
//   falls inside its `secs`).

import * as THREE from 'three';
import { SHIP } from '../config.js';
import { deckY, halfBeam, topY } from '../world/ship/hull.js';
import { ease, lerp, smoothstep } from '../core/mathx.js';
import { T } from './timeline.js';
import { LINES } from './script.js';

const PROM = SHIP.deckY.promenade;
const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Vector3();
const _a = new THREE.Vector3();
const _up = new THREE.Vector3();

const mixV = (out, a, b, k) => out.set(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k));

/** Point the camera: world position, world target, vertical fov, optional up vector. */
function aim(camera, pos, target, fov, up) {
  camera.position.copy(pos);
  camera.up.copy(up || THREE.Object3D.DEFAULT_UP);
  camera.lookAt(target);
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
}

/** Camera riding with the ship (heading and position, horizon kept level). Points are ship-local [x, y, z]. */
function shipRig(rig, t, from, to, k, lookFrom, lookTo, kl, fov) {
  rig.sea.shipFrame(t, _m);
  mixV(_p, from, to, k).applyMatrix4(_m);
  mixV(_q, lookFrom, lookTo, kl).applyMatrix4(_m);
  aim(rig.camera, _p, _q, fov);
}

/** Camera standing on the ship: it heels and pitches with her (ship-local points). */
function onboardRig(rig, from, to, k, lookFrom, lookTo, kl, fov) {
  const g = rig.sea.ship.group;
  mixV(_p, from, to, k);
  g.localToWorld(_p);
  mixV(_q, lookFrom, lookTo, kl);
  g.localToWorld(_q);
  _up.set(0, 1, 0).applyQuaternion(g.quaternion);
  aim(rig.camera, _p, _q, fov, _up);
}

/** Camera inside the tilted cabin (room-local points); it tilts with the room so the water reads as sloping. */
function roomRig(rig, from, to, k, lookFrom, lookTo, kl, fov) {
  const room = rig.cabin.room;
  mixV(_p, from, to, k).applyMatrix4(room.matrixWorld);
  mixV(_q, lookFrom, lookTo, kl).applyMatrix4(room.matrixWorld);
  _up.set(0, 1, 0).applyQuaternion(room.quaternion);
  aim(rig.camera, _p, _q, fov, _up);
}

const io = ease.inOutSine;

// The spray and the near portholes must read as spray and portholes, not as white / orange blobs.
const SOFT_BLOOM = { strength: 0.5, radius: 0.4, threshold: 0.86 };

// Camera numbers of the collision and aftermath shots, authored by looking at stills
// (node tools/shot.mjs "/?start=cinematic&t=<seconds>&speed=0.01&mute=1" out.png, at the start, middle and end).
// WIDE is in the frame of the ship as she lies at T.impact, STRIKE at T.strike; AFTER is in her frame at T.after.
const WIDE = { from: [128, 22, 2], to: [122, 20, 3], look: [84, 8.5, 9], fov: 38 };
// STRIKE is placed from the contact line as it lies at T.strike: [metres aft of its aft end, height, metres out from
// the plating] for the camera, [metres forward of the aft end, height, out] for the look. World-fixed: the hull
// grinds past the lens while the ice cliff that ends the contact stays where it is.
const STRIKE = { from: [-34, 1.3, 4.0], to: [-32, 1.6, 3.9], lookFrom: [8, 3.6, 0.5], lookTo: [7, 3.9, 0.5], fov: 34 };
// DECK_ICE rides the ship (ship-local, heeling with her): at the after end of the forecastle, leaning out over the
// starboard rail ([x, height above the deck, metres out from the plating's top edge]), looking aft and down her side
// at the ice grinding along the well deck's plating ([x, y, metres out from the plating at the waterline]).
const DECK_ICE = { from: [72, 2.8, 0.4], to: [71.4, 2.75, 0.5], lookFrom: [56, 4.2, 0.6], lookTo: [54, 3.9, 0.6], fov: 56 };
const _span = {};
// (the aftermath camera stands well inboard of the brief's starting value: from further out on the quarter the
// iceberg beside the bow hides the very thing the shot is for, the forecastle going down)
const AFTER = { from: [-152, 30, 60], to: [-140, 26, 54], look: [58, 5, 6], fov: 38 };

export const SHOTS = [
  {
    // From the glitter road up to the ship, silhouetted against it, every window lit.
    name: 'voyage',
    stage: 'sea',
    t0: 0,
    t1: T.deck,
    frame(rig, t, u) {
      const k = io(smoothstep(0.12, 1, u));
      shipRig(rig, t, [230, 3, 360], [125, 19, 215], k, [-60, 0, -40], [-6, 13, 0], io(smoothstep(0.1, 0.75, u)), lerp(34, 30, u));
    },
  },
  {
    // Eye level on the starboard promenade, a slow dolly among the passengers.
    name: 'deck',
    stage: 'sea',
    cast: 'deck',
    t0: T.deck,
    t1: T.porthole,
    frame(rig, t, u) {
      onboardRig(rig, [-11.5, PROM + 1.62, 8.3], [-3.5, PROM + 1.6, 8.4], u, [0.5, PROM + 1.3, 9.9], [8.5, PROM + 1.3, 10.0], u, 50);
    },
  },
  {
    // Low on the water abreast of her: the great dark hull, the rows of portholes, the sea sliding by below, and one
    // warm porthole - C-47 - that the slow push settles on (it stops well short of the lights blooming into blobs).
    name: 'porthole',
    stage: 'sea',
    bloom: { strength: 0.45, radius: 0.45, threshold: 0.78 },
    t0: T.porthole,
    t1: T.cabin,
    frame(rig, t, u) {
      const k = io(smoothstep(0, 0.88, u));
      const p = SHIP.heroPorthole;
      rig.sea.fill.intensity = lerp(1.4, 1.9, k);
      const glow = rig.sea.heroGlow;
      glow.visible = true;
      glow.material.opacity = 0.3 + 0.3 * smoothstep(0.15, 0.8, u);
      shipRig(rig, t, [p.x - 20, 2.4, p.z + 74], [p.x - 7, 3.0, p.z + 42], k, [p.x + 9, p.y + 4.5, p.z], [p.x + 3, p.y + 1.4, p.z], k, lerp(32, 27, k));
    },
  },
  {
    name: 'cabin',
    stage: 'cabin',
    mood: 'calm',
    t0: T.cabin,
    t1: T.nest,
    frame(rig, t, u) {
      roomRig(rig, [-1.5, 1.62, -1.1], [-0.7, 1.38, -0.45], io(u), [1.8, 0.75, 1.5], [1.95, 0.72, 1.6], u, 50);
    },
  },
  {
    // Behind the lookout, high on the foremast, as the fog bank rolls over the bow.
    name: 'nest',
    stage: 'sea',
    cast: 'nest',
    t0: T.nest,
    t1: T.sighting,
    frame(rig, t, u) {
      const n = SHIP.crowsNest;
      onboardRig(rig, [n.x - 2.6, n.y + 2.0, n.z - 2.1], [n.x - 2.2, n.y + 1.85, n.z - 1.7], u, [n.x + 30, n.y - 2, 3], [n.x + 30, n.y - 3.5, 3], u, 52);
    },
  },
  {
    // His face: he sees it, and points.
    name: 'nestClose',
    stage: 'sea',
    cast: 'nest',
    t0: T.sighting,
    t1: T.sighting + 1.9,
    frame(rig, t, u) {
      const n = SHIP.crowsNest;
      onboardRig(rig, [n.x + 2.4, n.y + 1.45, n.z + 1.9], [n.x + 2.2, n.y + 1.5, n.z + 1.75], u, [n.x, n.y + 1.5, n.z], [n.x, n.y + 1.5, n.z], 1, 40);
    },
  },
  {
    // What he sees: the pale mass dead ahead.
    name: 'bergPov',
    stage: 'sea',
    cast: 'nest',
    t0: T.sighting + 1.9,
    t1: T.turn,
    frame(rig, t, u) {
      const g = rig.sea.ship.group;
      const n = SHIP.crowsNest;
      _p.set(n.x + 0.6, n.y + 1.6, n.z + 0.2);
      g.localToWorld(_p);
      _q.copy(rig.sea.berg.group.position).setY(9);
      aim(rig.camera, _p, _q, lerp(24, 19, u));
    },
  },
  {
    // Low on the water off the starboard bow: she heels into the turn, too slowly; the berg slides toward her.
    name: 'turn',
    stage: 'sea',
    t0: T.turn,
    t1: T.impactWide,
    frame(rig, t, u) {
      // a world-fixed camera ahead of the ship's track: her bow comes on, swinging away from the berg on the left
      rig.sea.shipFrame(T.impact, _m);
      mixV(_p, [170, 4.2, -24], [163, 4.8, -22], u).applyMatrix4(_m);
      rig.sea.shipFrame(t, _m2);
      _a.set(80, 9, 0).applyMatrix4(_m2);
      _q.copy(rig.sea.berg.group.position).setY(10).lerp(_a, 0.55);
      aim(rig.camera, _p, _q, 42);
    },
  },
  {
    // THE HIT, wide: fixed in the world ahead of the bow and above it, looking back at her. The bow and the ice
    // cliff on her starboard side are in one frame from just before they meet until two seconds after. (Not from
    // starboard: the berg would hide the contact.)
    name: 'impactWide',
    stage: 'sea',
    shake: [2.4, 1.0],
    bloom: SOFT_BLOOM,
    t0: T.impactWide,
    t1: T.strike,
    frame(rig, t, u) {
      rig.sea.fill.intensity += 1.0;
      rig.sea.shipFrame(T.impact, _m);
      mixV(_p, WIDE.from, WIDE.to, io(u)).applyMatrix4(_m);
      _q.set(...WIDE.look).applyMatrix4(_m);
      aim(rig.camera, _p, _q, WIDE.fov);
    },
  },
  {
    // The waterline, two seconds into the scrape: the ice wall grinds along the plating toward us.
    name: 'strike',
    stage: 'sea',
    shake: [3.2, 1.1],
    // softer bloom: the spray and the near portholes must read as spray and portholes, not as white / orange blobs
    bloom: SOFT_BLOOM,
    t0: T.strike,
    t1: T.deckIce,
    frame(rig, t, u) {
      // low on the water just aft of the contact line, looking forward along her side: the plating runs away to the
      // left, the sheared end of the berg's flank stands on it at the right, and between them the seam where ice
      // grinds on steel, spray and slabs bursting out of it toward us
      rig.sea.fill.intensity += 1.1;
      rig.sea.shipFrame(T.strike, _m);
      const x0 = rig.sea.contactAt(T.strike, _span).x0;
      const s = STRIKE;
      mixV(_a, s.from, s.to, u);
      _p.set(x0 + _a.x, _a.y, halfBeam(x0 + _a.x, 0.5) + _a.z).applyMatrix4(_m);
      mixV(_a, s.lookFrom, s.lookTo, u);
      _q.set(x0 + _a.x, _a.y, halfBeam(x0 + _a.x, 0.5) + _a.z).applyMatrix4(_m);
      aim(rig.camera, _p, _q, s.fov);
    },
  },
  {
    // From the forecastle, leaning out over the starboard rail and looking aft down her side: the ice wall hard on
    // the plating below, grinding aft, and blocks of it hurled up over the bulwark onto the well deck.
    name: 'deckIce',
    stage: 'sea',
    shake: [1.6, 0.8],
    t0: T.deckIce,
    t1: T.jolt,
    frame(rig, t, u) {
      const d = DECK_ICE;
      mixV(_p, d.from, d.to, io(u));
      _p.set(_p.x, deckY(_p.x) + _p.y, halfBeam(_p.x, Math.min(topY(_p.x), 14)) + _p.z);
      mixV(_q, d.lookFrom, d.lookTo, u);
      _q.z += halfBeam(_q.x, 0.5);
      const g = rig.sea.ship.group;
      g.localToWorld(_p);
      g.localToWorld(_q);
      _up.set(0, 1, 0).applyQuaternion(g.quaternion);
      aim(rig.camera, _p, _q, d.fov, _up);
    },
  },
  {
    // The promenade again: the lurch throws them off their feet.
    name: 'jolt',
    stage: 'sea',
    cast: 'jolt',
    shake: [1.4, 1],
    t0: T.jolt,
    t1: T.after,
    frame(rig, t, u) {
      onboardRig(rig, [22.5, PROM + 1.65, 8.35], [22.0, PROM + 1.62, 8.4], u, [8, PROM + 1.15, 9.5], [8, PROM + 1.1, 9.5], u, 52);
    },
  },
  {
    // The aftermath, wide, from the starboard quarter looking forward along her: stopped, listing, the stern high in
    // the foreground and the bow low, the iceberg still beside the bow where the scrape left it, steam roaring off,
    // the lights failing - and a distress rocket bursting white above the bridge. The picture says "stopped and
    // sinking" without a word.
    name: 'after',
    stage: 'sea',
    t0: T.after,
    t1: T.flood,
    frame(rig, t, u) {
      rig.sea.shipFrame(T.after, _m);
      mixV(_p, AFTER.from, AFTER.to, io(u)).applyMatrix4(_m);
      rig.sea.shipFrame(t, _m);
      _q.set(...AFTER.look).applyMatrix4(_m);
      aim(rig.camera, _p, _q, AFTER.fov);
    },
  },
  {
    // C-47 again: dark water spreading across the carpet.
    name: 'flood',
    stage: 'cabin',
    mood: 'flooding',
    t0: T.flood,
    t1: T.floodFace,
    frame(rig, t, u) {
      roomRig(rig, [-1.0, 0.42, -1.55], [-0.8, 0.36, -1.25], io(u), [1.0, 0.12, 1.1], [1.1, 0.16, 1.2], u, 56);
    },
  },
  {
    // The last picture: low across the flooded floor - a shoe and a bottle adrift in the dark water that is still
    // rising - to Elias, still asleep on the bed beyond (the level's wake-up takes it from here).
    name: 'floodFace',
    stage: 'cabin',
    mood: 'flooding',
    t0: T.floodFace,
    t1: T.end,
    frame(rig, t, u) {
      roomRig(rig, [0.0, 0.8, -0.8], [0.32, 0.68, -0.5], io(u), [1.55, 0.4, 1.15], [1.75, 0.47, 1.3], u, 50);
    },
  },
];

// Lines and cards carry their duration, so a seek into the middle of one can show it for the time that is left.
const say = (text, dur, speaker) => ({ dur, run: (film, d = dur) => film.say(text, d, speaker) });
const sfx = (name, opts) => (film) => film.game.audio.play(name, opts);

export const CUES = [
  { t: 0, state: 'ambience', run: (f) => f.game.audio.setAmbience('sea', { fade: 3 }) },
  { t: 0, state: 'music', run: (f) => f.game.audio.stopMusic({ fade: 1 }) },
  { t: 0, state: 'fade', level: 1, run: (f) => f.fade(1, 0) },
  { t: 0.3, dur: 3.4, run: (f, d = 3.4) => f.card({ ...LINES.card, duration: d }) },
  { t: 1.7, state: 'fade', level: 0, secs: 2.3, run: (f) => f.fade(0, 2.3) },
  { t: 2.0, run: (f) => f.game.ui.showSkipHint('ENTER  Skip') },
  { t: 4.0, ...say(LINES.voyage1, 4.6) },
  { t: 9.0, ...say(LINES.voyage2, 4.2) },
  { t: T.deck - 1.0, state: 'music', run: (f) => f.game.audio.playMusic('waltz', { fade: 2.5 }) },
  { t: T.deck, state: 'ambience', run: (f) => f.game.audio.setAmbience('deck', { fade: 1.2 }) },
  { t: T.porthole, state: 'ambience', run: (f) => f.game.audio.setAmbience('sea', { fade: 1.5 }) },
  { t: T.porthole + 0.5, state: 'music', run: (f) => f.game.audio.stopMusic({ fade: 3 }) },
  { t: T.cabin, state: 'ambience', run: (f) => f.game.audio.setAmbience('cabinCalm', { fade: 0.8 }) },
  { t: T.cabin + 0.4, ...say(LINES.cabin, 3.4) },
  { t: T.nest, state: 'ambience', run: (f) => f.game.audio.setAmbience('sea', { fade: 1 }) },
  { t: T.sighting, run: sfx('sting', { intensity: 1 }) },
  { t: T.sighting + 0.55, ...say(LINES.lookout, 2.6, 'Lookout') },
  { t: T.sighting + 1.0, run: sfx('bell', { intensity: 1 }) },
  { t: T.sighting + 1.8, run: sfx('bell', { intensity: 1 }) },
  { t: T.sighting + 2.6, run: sfx('bell', { intensity: 1 }) },
  { t: T.sighting + 3.0, state: 'music', run: (f) => f.game.audio.playMusic('tension', { fade: 1 }) },
  // (no line may be on screen across T.impact: this one is gone half a second before the wide shot begins)
  { t: T.turn + 0.6, ...say(LINES.turn, 3.4) },
  { t: T.impact, run: (f) => f.strike() },
  { t: T.impact + 0.3, run: sfx('scrape', { intensity: 1 }) },
  { t: T.impact + 0.7, run: sfx('iceCrack', { intensity: 1 }) },
  { t: T.impact + 1.6, run: sfx('rumble', { intensity: 0.8 }) },
  { t: T.impact + 2.2, run: sfx('iceCrack', { intensity: 0.7, pan: 0.4 }) },
  { t: T.jolt + 0.45, run: (f) => f.lurch() },
  { t: T.after, state: 'ambience', run: (f) => f.game.audio.setAmbience('seaAfter', { fade: 2 }) },
  { t: T.after + 0.8, run: sfx('steam', { intensity: 0.8 }) },
  { t: T.after + 1.5, ...say(LINES.after, 4.5) },
  // the distress rocket (SeaStage fires it at T.after + 2.5; it bursts 1.7 s later, far enough off to sound late)
  { t: T.after + 2.5, run: sfx('rocket', { intensity: 0.8, pan: -0.2 }) },
  { t: T.after + 4.5, run: sfx('rocketBurst', { intensity: 0.9, pan: -0.2 }) },
  { t: T.flood - 2, state: 'music', run: (f) => f.game.audio.stopMusic({ fade: 4 }) },
  { t: T.flood, state: 'ambience', run: (f) => f.game.audio.setAmbience('cabinFlood', { fade: 1 }) },
  { t: T.floodFace + 0.4, ...say(LINES.last, T.fadeOut - T.floodFace - 0.4) }, // all of it over the last picture
  { t: T.fadeOut, state: 'fade', level: 1, secs: T.end - T.fadeOut - 0.2, run: (f) => f.fade(1, T.end - T.fadeOut - 0.2) },
].sort((a, b) => a.t - b.t);
