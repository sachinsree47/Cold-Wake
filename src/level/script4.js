// script4.js - Part 4, "The Waterfall" (the second half of chapter 2, "Someone Inside"; docs/story.md): the beats,
// the water, the tasks' numbers and every word. Plain data: the level (Level4Stairs.js) reads it, the tests read it.
//
// THE STORY OF THE PART. The doors from the lift lobby have just been burst open by the sea behind them. The grand
// staircase hall is flooded (0.45 m at the doors, as the lobby behind them) and rising, with the furniture afloat, and the staircase is a waterfall pouring into
// it. The hero wades in with Tom on his shoulders, hauls the two of them up the banister against the outflow, and
// climbs between surges. A surge takes Tom: the hero catches his wrist from the banister and hauls him in. On the
// half landing a sideboard comes down on a great surge and tears the middle out of the second flight. The second
// chandelier hangs low over the gap on a slipped chain: with Tom on his back the hero jumps for it, swings, and lets
// go over the far side. From the top landing they see, for the first time, outside: the bow under water and the
// boats pulling away.
//
// (Rewritten on 28 Nov 2026. The owner on the first Part 4: the hall floor was dry under a pouring staircase, the
// water did not look like water, and the boy was "saved" without a hand ever touching him.)

import { STAIRCASE } from '../config.js';

/** The beats, in order (Level4Stairs.debug.skipTo takes these ids). */
export const BEATS4 = [
  'hall', // the flooded hall: wade to the staircase with Tom on the shoulders, shoving what floats
  'foot', // the foot of the stairs: hand over hand up the banister against the outflow
  'flight1', // the first flight, between surges
  'sweep', // a surge takes Tom: catch his wrist, hold him through the next, haul him in
  'landing', // the half landing                                               (checkpoint 'landing')
  'break', // the sideboard comes down and takes the middle of the second flight with it
  'swing', // the chandelier over the gap                                     (checkpoint 'swing')
  'top', // the top landing: the first sight of outside                       (checkpoint 'top')
  'exit', // the doors to A deck
];

/** Where a retry may begin. */
export const CHECKPOINTS4 = ['landing', 'swing', 'top'];

// ------------------------------------------------------------------------------------------------- the water

/**
 * The sea standing in the hall: stair-local height of its surface. It never stops rising; how fast depends on how
 * far the two have got (the higher they are, the faster it comes after them).
 *   start   when the part begins (STAIRCASE.pool.start: 0.45 m, as the lobby the two have just waded out of)
 *   rates   m/s by beat
 *   hero / tom   depth of water at the hero's feet / at Tom's (when he is on his own feet) at which the part is lost
 * In the hall a slow first-time player has well over two minutes before it is over the hero's head.
 */
export const POOL = {
  start: STAIRCASE.pool.start,
  rates: { hall: 0.0055, foot: 0.005, flight1: 0.0075, sweep: 0.005, landing: 0.0075, break: 0.0075, swing: 0.01, top: 0.012, exit: 0.012 },
  hero: 1.45,
  tom: 1.0,
};

/**
 * Wading the hall. Things afloat are shoved aside (the set moves them); while the hero is against one the pace is
 * multiplied by `drag`. Toward the foot of the stairs the outflow pushes back: from `currentFrom` the pace falls to
 * `current` of itself by `stop`, and nobody wades past `stop`.
 */
export const WADE = { radius: 0.42, drag: 0.6, currentFrom: -1.7, stop: -0.55, current: 0.32 };

/**
 * The foot of the stairs: a GripTask. Take hold of the banister rail and haul, hand over hand, from the post at
 * `from` up the drowned steps to `to` (x), along z = `z`. Surges come down meanwhile: then only hold.
 */
export const FOOT = {
  post: { x: -0.35, z: 1.45 },
  from: -0.35,
  to: 1.95,
  z: 1.5,
  radius: 64,
  grip: { perPx: 0.00115, perHit: 0.05, maxRate: 0.3, decay: 0.035, decayDelay: 0.9, drop: 0.2, surge: { first: 4.5, every: 8, warn: 1.2, length: 1.7 } },
};

/**
 * The surges, once they are on their own feet on the stairs.
 *   first / every   seconds to the first warning, then between surges ([min, max])
 *   warn    seconds between "A surge is coming!" and the front coming over the top
 *   hit     metres above the hero at which a front counts as on the hero
 *   hurt, swept   health lost, and metres carried back on a landing (on a flight: to its foot)
 */
export const SURGE = { first: 2.6, every: [7, 9], warn: 1.3, hit: 0.55, hurt: 12, swept: 1.4, strength: 1 };

/**
 * A surge takes Tom's feet (the first time the hero is past `at` on the first flight with him close): a GripTask.
 *   stand    where the hero holds the banister (x; z = +1.45, the starboard rail)
 *   slide    m/s Tom is carried down the middle of the flight; `from` / `gone`: x where he goes over and where he
 *            is out of reach (a miss: he fetches up against the banister at the water's edge and it begins again)
 *   reach    metres from the hero's shoulder within which his hand can be taken
 *   lane     z of his line down the flight (the starboard half of it: within a long arm of the hero at the rail)
 */
export const SWEEP = {
  at: 2.75,
  stand: 2.3,
  slide: 0.62,
  from: 3.25,
  gone: 1.35,
  reach: 1.35,
  lane: 0.95,
  radius: 62,
  grip: { perPx: 0.0013, perHit: 0.055, maxRate: 0.42, decay: 0.05, decayDelay: 0.8, drop: 0.3, surge: { first: 2.4, every: 7, warn: 1.1, length: 1.6 } },
};

/**
 * How the save looks (Level4Stairs._poseSave / _poseTom): the boy's raised hand rides `handUp` over the walking line
 * while he is carried down; his figure, hanging from that wrist, is laid down the steps until his heels are `heel`
 * over the slope `body` metres from the wrist; the hero's hand goes up his arm in regrips to `grips` metres from his
 * wrist (wrist, forearm, above the elbow, under the arm), each taking `regrip` seconds; `hug` seconds to pull him in.
 */
export const SAVE = { handUp: 0.45, body: 1.32, heel: 0.12, grips: [0, 0.13, 0.26, 0.37], regrip: 0.3, hug: 0.75 };

/** The sideboard. `at`: x on the half landing that sets it off. `warn`: seconds to get to a banister. */
export const BREAK = { at: STAIRCASE.flight1.x0 + STAIRCASE.flight1.steps * STAIRCASE.going + 0.55, warn: 2.4, strength: 1.7, struck: 20, speed: 4.6 };

/**
 * The swing: a SwingTask (tasks/SwingTask.js) on the chandelier that hangs over the gap.
 *   sway      degrees it swings by itself; its near peak is within a jump of the near lip
 *   needDeg   arc needed to reach the far steps; landDeg: how far over it must be when the hero lets go
 *   landX     x of the tread the hero comes down on
 *   fallHurt  health lost by letting go anywhere else (into the gap; hauled out at the near lip to try again)
 */
export const SWING = { sway: 12, landDeg: 22, needDeg: 22, maxDeg: 27, period: 3.8, gain: 5.5, loss: 2.5, catchWindow: 0.45, pumpZone: 0.85, landX: 8.78, fallHurt: 18 };

// ------------------------------------------------------------------------------------------------ the words
export const TOM = { speaker: 'Tom', role: 'child' };
export const PARROT = { speaker: 'The parrot', role: 'other' };

export const LINES4 = {
  // the hero
  up: 'Then we go up through it.',
  post: 'The banister. Hold on to my head.',
  down: 'Down you get. Hold the rail when I say.',
  hold: 'Hold on!',
  gotYou: "I've got you. I've got you.",
  big: 'Something is coming down. Get to the rail!',
  gone: 'The stairs are gone.',
  chand: 'That will hold. For a moment.',
  back: 'On my back. Arms round my neck. Do not let go.',
  jumpNow: 'Now!',
  made: "We're over.",
  boats: "They're leaving.",
  sign: "'Wireless.' If anyone has called for help, it was from there.",
  forward: 'Forward. And forward is down.',
  // Tom
  coming: "It's coming DOWN the stairs.",
  left: 'Left. LEFT. Your other left.',
  wet: 'I am getting wet. From the top.',
  slipped: 'I slipped! I slipped!',
  stairs: 'Where did the stairs go?',
  notGoing: "You're not going to...",
  again: 'That was better than the lift.',
  boatsGo: 'The boats are going!',
  bird: 'Go on, Admiral. Find a boat.',
  // the parrot
  parrot1: 'Mind the step!',
  parrot2: 'Mind the step.',
  parrot3: 'Abandon ship! Abandon ship!',
};

export const OBJECTIVES4 = {
  wade: 'Wade to the staircase',
  foot: 'Haul up the banister',
  climb: 'Climb to the half landing',
  tom: 'Catch Tom',
  rail: 'Get to a banister and hold on',
  swing: 'Cross the gap on the chandelier',
  top: 'Reach the top landing',
  exit: 'Go on to A deck',
};

export const HINTS4 = {
  wade: 'Things afloat can be shoved aside',
  post: 'F at the post on the right of the stairs',
  haul: 'Hold the MOUSE BUTTON on the rail and stroke the mouse toward you (or tap S)',
  surge: 'A surge: keep the button down and just hold',
  rail: 'Go to a banister (either side) and hold SHIFT',
  catch: "Put your hand on Tom's and HOLD the mouse button",
  pull: 'Keep the button down and stroke the mouse toward you',
  swingCatch: 'Click as the chandelier swings to you',
  swingPump: 'HOLD the mouse button. D as it swings forward, A as it swings back',
  swingGo: 'Let go of the button over the far steps',
};

/** Game over for this part. {he} / {him} follow the player's character. */
export const GAME_OVER4 = {
  pool: 'The sea filled the hall faster than {he} could climb out of it.',
  tom: 'The water reached the boy before {he} did.',
  hurt: 'The staircase beat {him}.',
};
