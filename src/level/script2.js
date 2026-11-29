// Chapter 2 script data, "The Flooded Corridor" (brief 8.2): the beats, the water, the lamps, the tasks and the
// words. Pure data + pure functions, like script.js for chapter 1. Positions come from CORRIDOR in config.js.
// Strings may carry profile tokens ({first}, {he} ...; core/profile.js); the level resolves them with fill().
//
// THE STORY OF THE CHAPTER. The hero comes out of C-47 into a corridor lit only by emergency lamps. The BOAT DECK
// sign points toward the bow, and every step that way is deeper. At the bow end a steel door is shut and chalked
// FLOODED. DO NOT OPEN. - so the way up must be aft. On the way back something thuds inside C-49, which is wedged
// and marked CLEAR like the hero's own cabin was. The hero works the wedge out: a mistake. The cabin was full to
// the ceiling and the knocking was a floating trunk; a wall of water fills the corridor. From there it is a run
// aft, uphill, the waterline climbing behind and the lamps dying one by one: floating luggage to jump, a linen
// cart to shoulder aside, a burst steam pipe to time, a fire door tied shut with a hose. At the far end a steward
// with a lantern goes up the stairs without hearing the shout, and the surge takes the hero's legs at the foot of
// them: one lunge for the banister.

import { CORRIDOR } from '../config.js';
import { clamp, DEG, lerp } from '../core/mathx.js';

/**
 * The beats, in order (Level2Corridor.debug.skipTo takes these ids):
 *   sign      out of the cabin: the sign, the deepening water toward the bow
 *   sealed    the watertight door and its chalk: find another way up, aft
 *   knocking  the thud inside C-49                     wedge     work the wedge out
 *   mistake   the door blows open: brace              run       aft, uphill, the water behind
 *   luggage / cart / steam / firedoor                  the four obstacles of the run, in order
 *   steward   the man with the lantern on the stairs  stairs    the lunge for the banister
 *   climb     the cutscene up the stairs, the tally marks, the chapter card
 */
export const BEATS2 = ['sign', 'sealed', 'knocking', 'wedge', 'mistake', 'run', 'luggage', 'cart', 'steam', 'firedoor', 'steward', 'stairs', 'climb'];

/** Checkpoints (core/progress.js): before the wedge, and before the fire door. */
export const CHECKPOINTS2 = ['wedge', 'firedoor'];

// ------------------------------------------------------------------------------------------------- the water
// The corridor is trimmed by the bow, so the water is deep forward and shallow aft: its level is given as the
// height of the surface above the floor AT MID-LENGTH (x = 0), and the waterline is where that surface meets the
// sloping floor. Before the mistake it holds; after it, it never stops climbing the slope behind the hero.
// (With 5 degrees of trim the depth changes by about 9 cm for every metre along the corridor: shin-deep outside
// C-47 is chest-deep at the sealed door 11 m further forward, and the floor is dry 3.5 m aft of the cabin.)
export const WATER2 = {
  startDepth: 0.3, // shin-deep where the hero comes out of C-47 (anchors.start)
  mistake: 0.3, // metres the level jumps when C-49 lets go
  chase: 1.0, // m/s the waterline comes aft along the floor after the mistake (starting value: the level's own
  //             test tunes it against the obstacles, so a clean run stays ahead and a long stop does not)
  // The whole corridor under TO THE CEILING, the foot of the stairs included: it stops here. (It was 3.6, which
  // left head room at the stairs: a hero in the lifebelt could float there for ever in a "full" corridor. The
  // owner's rule is that the water kills whoever takes too long.)
  full: 4.7,
  ease: 2.2, // seconds a jump in the level takes
};

/** The level (height of the surface above the floor at x = 0) that puts `depth` of water at corridor-local x. */
export const levelFor = (depth, x, trim) => depth - x * Math.sin(trim);
/** The rise in level, m/s, that moves the waterline aft along the floor at `chase` m/s. */
export const riseFor = (chase, trim) => chase * Math.sin(trim);

/** List and trim (radians) at chapter progress k in 0..1 (the ship goes further down by the bow as it goes on). */
export function attitude2(k) {
  const u = clamp(k);
  return { list: CORRIDOR.listDeg * DEG, trim: lerp(CORRIDOR.trimDeg.start, CORRIDOR.trimDeg.end, u) * DEG };
}

/** Water depth at corridor-local x for a level (height at x = 0) and a trim in radians, on the centre line. */
export function depthAlong(level, trim, x) {
  return Math.max(0, level + x * Math.sin(trim));
}

/** x of the waterline on the centre line (where the depth is zero): everything forward of it is under water. */
export function waterlineX(level, trim) {
  return -level / Math.sin(trim);
}

// ------------------------------------------------------------------------------------------------ the lamps
/**
 * How many emergency lamps are dead, counting from the bow: a lamp dies when the water at it reaches the ceiling
 * fitting's cable run (LAMP_DROWN deep), so the dark follows the waterline up the corridor.
 */
export const LAMP_DROWN = 1.35;
export function lampsDead(level, trim) {
  let dead = 0;
  for (const x of CORRIDOR.lamps) if (depthAlong(level, trim, x) >= LAMP_DROWN) dead++;
  return dead;
}

// ------------------------------------------------------------------------------------------------ the tasks
// (rules in src/tasks/; the key of each part of the body is the same everywhere: A / D the arms, W push, S pull,
// Shift brace, F the hands)

/** Beat 4, part one: hold F on the wedge and rock it loose with A and D. Letting go of F: it bites again. */
export const WEDGE_ROCK = { pattern: ['A', 'D'], hold: 'F', perHit: 0.1, decay: 0, minInterval: 0.08 };
/** Beat 4, part two: a foot braced on the frame (hold Shift) and two pulls with S. */
export const WEDGE_PULL = { hold: 'Shift', tap: 'S', taps: 2 };
/** Beat 5: the door blows open. The wave reaches the hero this long after; unbraced = swept and hurt. */
export const MISTAKE = { wave: 0.7, swept: 4, knockdown: 2.2 };
/** 6b: shoulder to the cart, Shift and W held together for this long (letting go lets it roll back). */
export const CART = { hold: 1.5, back: 0.6 };
/** 6c: the steam vents in pulses. */
export const STEAM = { on: 1.6, off: 1.4, shove: 1.2 };
/** 6d: drag the hose loop off (S), grab the handle (F), shove through (W), each within a second. */
export const FIRE_DOOR = { keys: ['S', 'F', 'W'], window: 1.0 };
/**
 * Beat 8: W and F together, within this long of the surge taking the hero's legs; a miss sweeps the hero back.
 * "Together" means both keys DOWN at the same moment (holding W and pressing F counts: the player arrives with W
 * held). The brief gives 1.5 s; the owner missed it on a first play, so the window is a little longer.
 * tallyDepth: with more water than this at the foot of the stairs the chalk tally is under it, and the climb
 * goes straight up the stairs without the look at the wall.
 */
export const LUNGE = { window: 2.2, swept: 3, tallyDepth: 0.95 };

// ------------------------------------------------------------------------------------------------ the words
export const LINES2 = {
  corridor: 'The boat deck... that way.', // (moved here from the end of chapter 1)
  deeper: "It's deeper this way. The bow's going down.",
  sealed: 'Same hand. The forward stairs are behind that.',
  aft: 'Aft, then. There must be another way up.',
  knocking: "Someone's in there.",
  leave: "I can't leave them in there.", // (mine, not the brief's: the hero will not walk past the knocking)
  like: 'He wedged them in. Like me.', // ("he" is whoever chalked the doors: not the player's character, no token)
  mistake: 'It was holding the sea back.',
  run: 'Run!',
  cart: 'Move, damn you!',
  cartEarly: 'Jammed solid. And the sign says the boat deck is forward.', // (mine: the cart, met before there is a reason to force it)
  steam: 'Wait for it...',
  hose: 'Tied shut. With a fire hose.',
  shout: 'You! Steward!',
  tally: '"C deck clear." Not quite.',
};

export const OBJECTIVES2 = {
  bow: 'Follow the sign to the boat deck',
  aft: 'Find another way up: go aft',
  knock: 'Something is knocking inside C-49',
  wedge: 'Get the wedge out from under the door',
  run: 'Run aft, ahead of the water',
  stairs: 'Reach the stairs',
};

export const HINTS2 = {
  bow: 'The arrow points toward the bow',
  wedge: 'Hold F and rock it with A and D, then hold SHIFT and pull with S',
  brace: 'Hold SHIFT!',
  luggage: 'Hold SHIFT to sprint, SPACE to jump the cases',
  luggageAfloat: 'The cases are afloat: shove through them',
  cart: 'Put a shoulder to it: hold SHIFT and W',
  steam: 'Wait for the steam to stop, then go',
  firedoor: 'S to drag the hose off, F to grab the handle, W to shove: quickly',
  lunge: 'W and F together: the banister!',
};

/** Game over for this chapter (the brief's line; {he} follows the player's character). */
export const GAME_OVER2 = 'The corridor filled before {he} reached the stairs.';
