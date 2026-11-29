// script3.js - Part 3, "The Lift Shaft" (chapter 2, "Someone Inside"; docs/story.md): the beats, the waters, the
// tasks' numbers and every word. Plain data: the level (Level3Lift.js) reads it, the tests read it.
//
// THE STORY OF THE PART. The hero has just let the sea into C deck by opening a door someone was knocking behind.
// At the top of the aft stairs something is banging again, inside the lift shaft. This time there is someone: Tom,
// nine years old, in a car stuck two decks down with the sea pouring in on it. The hero breaks the gate's lock with a
// fire axe, climbs down the shaft, gets the boy (and a parrot) out through the roof, knocks the brake off, and the
// two of them ride the car up the shaft on its roof until it jams and falls. They jump for the lobby. The only way
// on is through doors chalked WATER BEYOND.
//
// (Rewritten on 28 Nov 2026. The first Part 3 wound the car up with a crank; the owner found it short and dull.)

import { LOBBY } from '../config.js';

/** The beats, in order (Level3Lift.debug.skipTo takes these ids). */
export const BEATS3 = [
  'arrive', // the dark lobby, the banging in the shaft
  'gate', // at the lift gate: a torch far below, a voice, the gate that will not fold
  'axe', // the fire axe's case across the lobby
  'lock', // the axe on the gate's interlock: hold the mouse button, let go on the mark
  'climb', // down the shaft ladder, a hold at a time                         (checkpoint 'climb')
  'hatch', // on the car's roof: the hatch, the parrot, the boy's hand
  'brake', // the axe on the safety brake                                    (checkpoint 'brake')
  'ride', // up the shaft on the roof; the jam; the fall; the jump
  'lobby', // back in the lobby, the car gone                                 (checkpoint 'lobby')
  'doors', // WATER BEYOND: the bolt, and what is behind it
];

/** Where a retry may begin. */
export const CHECKPOINTS3 = ['climb', 'brake', 'lobby'];

// ------------------------------------------------------------------------------------------------- the water
// Lobby-local heights (y = 0 is the lobby floor). Neither water ever stops.

/**
 * The lift shaft. The car's floor is LOBBY.lift.stuckBelow under the lobby; the sea is coming through C deck's gate
 * on to it and filling the well under it.
 *   start   surface when the part begins        rate   m/s
 *   shoes / knees / chest   above the car's floor by this much: Tom says so; at `chest` the part is lost
 * A slow first-time player needs about four minutes to reach the boy; the clock allows a little more.
 */
export const SHAFT = { start: LOBBY.shaft.water, rate: 0.0062, shoes: 0.08, knees: 0.45, chest: 0.9 };

/**
 * The well of the aft stairs, the way the hero came up: the same sea, a deck behind.
 *   start, rate   surface when the part begins, and its climb (m/s)
 *   after   m/s once they are back in the lobby: now it comes for both of them
 *   deep    over the lobby floor by this much: the part is lost
 */
export const WELL = { start: -2.6, rate: 0.006, after: 0.03, deep: 1.45 };

/**
 * What the doors let in: the lobby floods to `level` in `seconds`, and stays so (the sea goes on streaming in through
 * the doorway). 0.45 m: the number agreed with Part 4, whose first frame has the staircase hall under 0.45 m at these
 * same doors, so what is seen through the doorway and walked into is the same water (28 Nov 2026, the owner: "it was
 * flooded, and then when I entered that room, it was not flooded").
 */
export const FLOOD = { level: 0.45, seconds: 2.4 };

// ------------------------------------------------------------------------------------------------- the tasks

/** The fire axe on the gate's interlock: StrikeTask. `radius`: how near the mark the cursor must be (px). */
export const LOCK = { blows: 2, windup: 0.6, minPower: 0.5, hold: 1.8, radius: 62 };

/**
 * The climb down: ReachTask over the set's holds (lobby.shaft.holds), from the top of the ladder to the car's roof.
 *   pickRadius   px: how near a hold the cursor must be to be on it
 *   hurt         health lost when a hold breaks / when the water tears a hand loose
 * The sea through C deck's gate swells every few seconds: hold the mouse button and cling until it has passed.
 */
export const CLIMB = {
  reach: 2,
  minInterval: 0.42,
  recover: 1.1,
  cling: { first: 7.5, every: [8.5, 11], warn: 1.2, length: 1.5, grace: 0.35 },
  pickRadius: 44,
  hurt: { broke: 6, washed: 10 },
};

/**
 * On the roof: two things come up through the hatch, each a GripTask. First the parrot's cage (light: it teaches the
 * grip), then the boy.
 */
export const HATCH = {
  radius: 58,
  cage: { perPx: 0.0026, perHit: 0.12, maxRate: 0.9, decay: 0.03, decayDelay: 1.0, drop: 0.3 },
  tom: { perPx: 0.0017, perHit: 0.075, maxRate: 0.6, decay: 0.06, decayDelay: 0.7, drop: 0.35 },
};

/** The axe on the safety brake: StrikeTask. The pour swells over it now and then. */
export const BRAKE = { blows: 3, windup: 0.65, minPower: 0.55, hold: 1.8, radius: 60, cover: { first: 3.4, every: 5.6, warn: 0.9, length: 1.3 } };

/**
 * The ride. One CueTask from the brake letting go to the jump.
 *   up      the car's floor climbs from -LOBBY.lift.stuckBelow at `accel` m/s^2 up to `speed` m/s until it jams at
 *           LOBBY.shaft.jam (the level works the times out from these)
 *   hang    seconds the car hangs jammed before the rope parts
 *   drop    m/s^2 it falls at once the rope has gone (the wrecked safety gear screeching on the rails)
 *   jump    the roof's height over the lobby floor between which a jump lands in the lobby: [top, bottom]. Always
 *           well above the floor, so the leap goes forward and DOWN through the gate (the roof goes on down by about
 *           0.4 m while the legs push); never much higher than 1.0, or a body diving out would meet the gate's head
 *           (2.1 m). A press up to the cue's `early` before the window is held until the roof is at `top`.
 *   hurt    health lost by each cue missed
 */
export const RIDE = {
  accel: 0.7,
  speed: 2.2,
  hang: 2.7,
  drop: 0.6,
  jump: [1.05, 0.4],
  hurt: { pour: 8, tom: 6, joist: 18 },
};

/** The bolt of the staircase doors: GripTask (take it, then drag it across). */
export const BOLT = { radius: 60, perPx: 0.003, perHit: 0.14, maxRate: 1.1, decay: 0.08, decayDelay: 0.5, drop: 0.5 };

/** When the doors go: `warn` seconds to get hold (Shift), `hurt` if not braced. */
export const BURST = { warn: 1.3, hurt: 12 };

// ------------------------------------------------------------------------------------------------ the words
export const TOM = { speaker: 'Tom', role: 'child' };
export const PARROT = { speaker: 'The parrot', role: 'other' };

export const LINES3 = {
  // the hero
  banging: 'Not again.',
  ask: 'Is someone down there?',
  someone: 'This time someone is.',
  locked: "It won't fold. It's locked until the car comes.",
  axeSign: "'In case of fire.' Close enough.",
  axe: 'Stand clear of the gate!',
  open: "I'm coming down. Shine that on the ladder.",
  broke: 'Rusted through.',
  cling: 'Here it comes!',
  roof: "I'm on the roof. Mind your head.",
  bird: 'Is that a parrot?',
  hand: 'Now you. Give me your hand.',
  got: "I've got you. I've got you.",
  howUp: "That ladder won't take the two of us.",
  brake: 'Hold on to something.',
  holdOn: 'Hold on!',
  tomGrab: 'Tom!',
  down: 'Down! Get down!',
  aDeck: "A deck. It's under water too.",
  jump: 'JUMP!',
  no: 'No.',
  chalk: "'Water beyond. Do not open.' He was right, the last time.",
  noOther: "There isn't another way up.",
  bolt: 'Behind me. Hold on to my belt.',
  // Tom
  stuck: "It's stuck! The water's coming in the top!",
  light: 'Not that one! It is all rust!',
  shoes: "It's over my shoes!",
  knees: "It's up to my knees! Please!",
  birdFirst: 'Him first. He was in here when I got in. He bites.',
  name: "I'm Tom. I was going up to find my father.",
  lift: 'The lift man told me. The big weight wants to go down. The car wants to go up. That brake stops them.',
  up: "It's going UP!",
  there: 'Are we there?',
  rope: 'The rope!',
  again: 'Can we do it again?',
  // the parrot
  parrot1: 'Going up!',
  parrot2: 'Mind the doors!',
  parrot3: 'Going down!',
};

export const OBJECTIVES3 = {
  shaft: 'Find what is banging in the lift shaft',
  axe: 'Break the gate open with the fire axe',
  climb: 'Climb down to the car',
  out: 'Get the boy out through the roof',
  brake: 'Knock the brake off',
  ride: 'Stay on the roof',
  doors: 'Open the doors to the grand staircase',
};

export const HINTS3 = {
  shaft: 'The lift is in the starboard wall',
  axe: 'The red case on the far wall',
  strike: 'Hold the MOUSE BUTTON to wind the axe up. Let go on the mark',
  climb: "Click the next hold. Tom's torch follows your hand: look before you trust one",
  cling: 'Water coming down: HOLD the mouse button and cling',
  grip: 'Put your hand on it and HOLD the mouse button',
  haul: 'Keep the button down and stroke the mouse toward you (or tap S)',
  brake: 'Hold the MOUSE BUTTON to wind up, let go on the brake. Not while the water is on it',
  pour: 'SHIFT: hold on',
  tom: 'F: grab Tom',
  joist: 'S: get down',
  jump: 'SPACE as the ring closes',
  bolt: 'Take the bolt (hold the mouse button) and drag it across',
  burst: 'SHIFT: brace',
  wade: 'Carry him through the doors: W to wade',
};

/** Game over for this part. {he} / {him} follow the player's character. */
export const GAME_OVER3 = {
  shaft: 'The car filled before {he} reached the boy.',
  car: 'The car took them down with it.',
  lobby: 'The sea came up the stairs and filled the lobby.',
};
