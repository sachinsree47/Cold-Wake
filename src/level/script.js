// Chapter 1 script data: the beats, what the water, the lights and the room do at each, what the hero says.
// The EVENTS follow the player: the level moves from beat to beat as the player gets on (brief 8.1), so the set
// pieces - the porthole, the dead lights, the red lamp - are seen by a fast player and a slow one alike. The WATER
// follows the clock as well: it never stops rising (see WATER), so dawdling drowns the hero.
// Pure data + pure functions. Strings may carry profile tokens ({first}, {his} ...; core/profile.js); the level
// resolves them with fill() at the moment it shows them.

import { FLOOD } from '../config.js';
import { clamp, DEG, lerp, piecewise } from '../core/mathx.js';
import { getProfile } from '../core/profile.js';

/** The hero's label on subtitles: the first name the player chose. */
export const SPEAKER = () => getProfile().firstName;

/**
 * The beats, in order (Level1Cabin.debug.skipTo takes these ids):
 *   knock     the wake-up cutscene                         explore   find your feet: reach the wardrobe
 *   wardrobe  pull the swollen door, take the lifebelt     porthole  the glass cracks and blows in
 *   door      get to the cabin door and try it             force1 / force2 / force3   the three stages of forcing it
 *   escape    the corridor cutscene
 */
export const BEATS = ['knock', 'explore', 'wardrobe', 'porthole', 'door', 'force1', 'force2', 'force3', 'escape'];

// ------------------------------------------------------------------------------------------------- the water
// Height of the surface above the cabin floor centre (m). The owner's rule (it replaces the brief's "the water
// waits for the player"): THE WATER NEVER STOPS RISING. It is over the knee when the hero wakes, climbs steadily
// from the first second of control, jumps when the porthole goes and at each stage of the door, and goes on until
// the cabin is full. A player who takes too long drowns and starts the chapter again.
export const WATER = {
  sleep: FLOOD.timeline[0][1], // where the film leaves it (0.30 m): it creeps up from here while the hero sleeps
  start: 0.5, // when control begins: over the knee by the bed, at the knee by the door
  porthole: 0.9, // at least this once the porthole has blown in
  stageStep: 0.12, // each stage of the door that gives lets this much more in at once
  full: 2.62, // the cabin is full to the ceiling, the high corner included: it stops here
  after: 0.9, // the cabin empties into the corridor when the door goes (never above what it was, less a little)
  ease: 2, // seconds a jump in the level takes
};

/** How fast the water climbs in each beat, m/s (on top of the jumps). */
export const WATER_RISE = {
  knock: 0,
  explore: 0.005,
  wardrobe: 0.005,
  porthole: 0.006,
  door: 0.006,
  force1: 0.007,
  force2: 0.007,
  force3: 0.007,
  escape: 0,
};

// ---------------------------------------------------------------------------------------------- the attitude
// How far the room has gone from FLOOD.listDeg / trimDeg .start (0) to .end (1) at each beat.
export const ATTITUDE_AT = {
  knock: 0,
  explore: 0,
  wardrobe: 0.08,
  porthole: 0.3,
  door: 0.42,
  force1: 0.55,
  force2: 0.75,
  force3: 1,
  escape: 1,
};

/** List and trim (radians) for an attitude progress k in 0..1. */
export function attitudeFor(k) {
  const u = clamp(k);
  return {
    list: lerp(FLOOD.listDeg.start, FLOOD.listDeg.end, u) * DEG,
    trim: lerp(FLOOD.trimDeg.start, FLOOD.trimDeg.end, u) * DEG,
  };
}

// ------------------------------------------------------------------------------------------------ the lights
// 'steady'  the ceiling lamp, a little unsteady              (until the porthole)
// 'shaken'  dimmer and flickering hard                       (from the porthole until the door is tried)
// 'dead'    the power is gone; the red emergency lamp comes on EMERGENCY_DELAY seconds later
export const EMERGENCY_DELAY = 1.2;

/** Main-circuit state for a lighting mode, `since` seconds after it began, written into out. */
export function lightingFor(mode, since, out) {
  if (mode === 'dead') {
    out.power = 0;
    out.flicker = 0;
    out.emergency = since >= EMERGENCY_DELAY;
    out.corridor = 0.45;
  } else if (mode === 'shaken') {
    out.power = 0.8;
    out.flicker = 0.55;
    out.emergency = false;
    out.corridor = 1;
  } else {
    out.power = 1;
    out.flicker = 0.14;
    out.emergency = false;
    out.corridor = 1;
  }
  return out;
}

/** The lamp while the hero sleeps: on, but already unsteady. */
export const INTRO_LIGHT = Object.freeze({ power: 0.92, flicker: 0.42, emergency: false, corridor: 1 });

// The sea outside the porthole (cabin-local y; porthole centre 1.6, radius 0.26). While the hero sleeps the
// waterline climbs the glass; by the time control begins the pane is wholly under water, so the sea is leaning on it
// well before it gives (beat 4).
const SEA_ASLEEP = [
  [0, 1.42],
  [6, 1.62],
  [12, 1.9],
  [18, 2.08],
];
export const SEA_AWAKE = 2.1;
export const outsideSeaAsleep = (t) => piecewise(SEA_ASLEEP, t);

// -------------------------------------------------------------------------------------------------- the door
// Rules of the jammed door (tasks/AlternateTask.js): three stages, alternate the arms, kick the foot of the door
// from the second stage on, finish with both arms together; on a surge stop and hold Shift.
export const DOOR_TASK = {
  stages: [
    { until: 0.34, pattern: ['A', 'D'] },
    { until: 0.67, pattern: ['A', 'D', 'W'] },
    { until: 1, pattern: ['A', 'D', 'W'], finish: ['A', 'D'] },
  ],
  perHit: 0.0225, // about fifteen blows a stage
  decay: 0.035,
  decayDelay: 1.1,
  cue: { key: 'Shift', first: 5.5, every: 7, warn: 0.9, length: 1.5, grace: 0.45, penalty: 0.12, mustHold: true },
};

/** The wardrobe door (tasks/HoldTapTask.js): hold F on the handle, pull three times with S. */
export const WARDROBE_TASK = { hold: 'F', tap: 'S', taps: 3 };

/** The porthole: the pane cracks for this long, then blows in; the wave reaches the hero a moment later. */
export const PORTHOLE = { crack: 1.2, wave: 0.55, knockdown: 2, drag: 1 };

// ------------------------------------------------------------------------------------------------ the words
// Thoughts as the water climbs the hero's body (depth at the feet, once each).
export const DEPTH_LINES = [
  { depth: 0.66, text: "It's past my knees. It's coming in so fast." },
  { depth: 0.98, text: 'So cold... I can hardly feel my legs.' },
  { depth: 1.3, text: 'Keep your head up. Get to the door.' },
];

export const LINES = {
  knock: 'C-47! Anyone in there?', // the voice outside the door (Amos Pell, not yet met)
  what: '...What?',
  happening: "What's happening?!", // feet in the water, hands to the head
  flooding: 'Water. The cabin is flooding.',
  getOut: 'I have to get out of here.',
  tablets: 'The sleeping tablets. How long was I out?',
  lifebelt: 'Lifebelt. In the wardrobe.',
  porthole: 'The porthole!',
  dark: "The power's gone...",
  jammed: "It's jammed.",
  force: "The frame's twisted. I'll have to force it.",
  stage1: 'Come on... come on!',
  caught: "It's caught at the bottom.",
  stage2: "It's giving. Again!",
  wedge: 'Wedged. From out here.',
  clear: '"Clear"? I was in there.',
  photo: '{photo}.',
  corridor: 'The boat deck... that way.',
};

/** Who speaks the knock: an unseen voice on the far side of the door. */
export const KNOCK_SPEAKER = 'Voice';

export const OBJECTIVES = {
  lifebelt: 'Get the lifebelt from the wardrobe',
  door: 'Get to the cabin door',
  force: 'Force the door open',
};

export const HINTS = {
  lifebelt: 'Wade to the wardrobe by the forward wall. Hold SHIFT to go faster',
  wardrobe: 'Hold F on the handle and pull with S',
  door: 'Open it with F',
  force: 'Alternate A and D. On a surge, stop and hold SHIFT',
};

/** Music intensity for the 'flood' track: builds with the beats, and with the fight for the door. */
export function musicIntensity(beat, taskProgress = 0) {
  const base = { knock: 0.05, explore: 0.14, wardrobe: 0.2, porthole: 0.45, door: 0.5, force1: 0.58, force2: 0.7, force3: 0.82, escape: 1 }[beat] ?? 0.14;
  return clamp(base + (beat.startsWith('force') ? 0.15 * taskProgress : 0));
}

/** How a depth reads in words, for the level-complete stats. */
export function depthWords(d) {
  if (d < 0.2) return 'Ankle-deep';
  if (d < 0.65) return 'Knee-deep';
  if (d < 0.95) return 'Thigh-deep';
  if (d < 1.2) return 'Waist-deep';
  if (d < 1.45) return 'Chest-deep';
  return 'Over {his} head';
}
