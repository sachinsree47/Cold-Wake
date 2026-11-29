// script8.js - Part 8, "Cold Water" (the second half of chapter 4; docs/story.md): the beats, the hold on the rail,
// the drop, the fight back up, the swim, the cold, the wreckage, the breakers, the cramp, the photograph and every
// word. Plain data: the level (Level8Sea.js) reads it, the tests read it.
//
// THE STORY OF THE PART. The Meridian stands nearly on end. Ward hangs from her stern rail, feet braced on the
// planking of a deck that is now a wall, thirty metres over the sea. She lurches down in jerks, then slides. Ward lets
// go on a rising swell and drops. She goes down beside Ward and takes the sea - and Ward - down with her. Ward fights
// back up into the moonlight. She is gone. Across the water the last boat is rowing away; somebody in it sees land.
// There is no land. There is a dark shape a quarter of a kilometre off, and nothing else to swim for.
//
// THE CHANGE FROM THE OUTLINE (28 Nov 2026, decided for the owner): there is no free swimming under water and the
// camera does not stay under. The ship taking Ward down is a short film beat seen from the surface (the suction, the
// sea closing over, the boil), with one physical input to fight back up (push the mouse up, again and again, or W).

/** The beats, in order (Level8Sea.debug.skipTo takes these ids). The score follows them. */
export const BEATS8 = [
  'rail', // hanging from the stern rail as she goes down: hold on through the lurches, let go on a rising swell
  'under', // she takes Ward down with her: fight back up                                    (checkpoint 'under')
  'gone', // she is gone; the voices from the last boat
  'open', // the open swim, three pieces of wreckage on the way                      (checkpoints 'swim', 'wreck1'..3)
  'breakers', // the swell breaks as it shoals on the ice
  'last', // the last stretch: nothing left to rest on
  'ice', // the empty lifeboat against the dark shape, which is ice. End of chapter 4.
];

/** Where a retry may begin. */
export const CHECKPOINTS8 = ['under', 'swim', 'wreck1', 'wreck2', 'wreck3'];

/** The phases (Level8Sea.phase). PLAYING: the clock runs and Ward can be hurt. */
export const PHASES8 = ['intro', 'hang', 'leap', 'pulled', 'fight', 'surface', 'gone', 'swim', 'haul', 'climb', 'rest', 'cramp', 'photo', 'end', 'complete', 'dead'];

// ------------------------------------------------------------------------------------------------- the rail
/**
 * The ship from the first frame: sink k0 (OpenSea's ship.setSink; 0.8 = standing nearly on end, the stern rail 28 m
 * up), as Part 7 leaves her.
 * Hold on: the mouse button (or Shift) held is Ward's grip. She lurches down in jerks: each is heard (a groan) and
 * felt `warn` seconds before it comes, lasts `length` seconds and drops her `dk`. Not holding as one strikes tears one
 * hand off the rail (`slipHurt`); a second one without a grip tears Ward off altogether (a drop from up there).
 * After the last lurch she slides: the rail comes down at `slide` m/s (eased in over `ease` s).
 *   intro      seconds of the opening film before the player has the grip
 *   feet       metres from the hands down to the feet, hanging      take: k at which the sea takes Ward off the rail
 */
export const HANG = {
  k0: 0.8,
  intro: 7.5,
  lurches: [
    { at: 3.2, dk: 0.035 },
    { at: 8.2, dk: 0.035 },
    { at: 13.0, dk: 0.03 },
  ],
  warn: 1.4,
  length: 0.9,
  slipHurt: 8,
  slide: 0.62,
  ease: 2.5,
  feet: 1.95,
  // where on the taffrail Ward hangs (ship-local z, port side: Level8Sea.build). Near the tip of the counter, where the
  // rail runs level across her when she stands on end (further round it runs down her side, through a hanging body),
  // a hand's breadth to port of the ensign staff and well clear of the lifebuoy
  railZ: -0.75,
  footAim: 22, // the hang clip's swing (degrees) that brings the feet on to the planking
};

/**
 * The drop. Ward lets go (the button let up, or Space) and kicks off the planking at `kick` m/s (`up` m/s upward).
 * A CLEAN drop: the feet between `low` and `high` metres over the sea and the swell under Ward rising (faster than
 * `rising` m/s). In the window but on a falling swell: `flat` (a slap, a little hurt and cold). Higher: hurt
 * `highHurt` plus `perMetre` for every metre over `high`, and colder. Still on the rail when the sea reaches the feet:
 * LATE - she takes Ward down with her, and the fight back up is longer.
 *   slow    the picture's speed while Ward is in the air (an action beat, filmed in slow motion)
 */
export const DROP = { kick: 2.9, up: 0.7, low: 1.2, high: 7.5, rising: 0.1, flatHurt: 5, flatCold: 0.04, highHurt: 8, perMetre: 3.2, highCold: 0.1, slow: 0.5, depth: 2.3 };

// ------------------------------------------------------------------------------------------------- under
/**
 * Dragged under. The film beat (`film` s: up once for air, she slides down beside Ward, the sea closes over), then the
 * fight back up: push the mouse up (away from you) with the button held, again and again, or tap W. `perPx` progress
 * per pixel, `perTap` per tap of W, at most `maxRate` a second; the suction takes `drag` a second back (less as she
 * goes deeper: `dragEnd` at the end). Breath lasts `breath` s; then health goes at `drown` a second. A LATE drop starts
 * with `late` of the breath already gone.
 */
export const UNDER = { film: 6.5, perPx: 0.0011, perTap: 0.075, maxRate: 0.45, drag: 0.09, dragEnd: 0.03, breath: 13, late: 0.25, drown: 9 };

// ------------------------------------------------------------------------------------------------- the swim
/**
 * Swimming in a lifebelt, on the surface, the camera above the water. A STROKE: with the button held, pull the mouse
 * toward you (`strokePx` pixels is one stroke; drawn to one side it also turns Ward, `turn` radians a pixel); or A and
 * D in turn (the same one twice is a weak stroke, `weak`). Each stroke is a push of `stroke` m/s the way Ward faces;
 * the water takes speed off at `drag` a second. W held kicks: `kick` m/s^2 more, and the cold comes on `COLD.kick`
 * times as fast. Left alone (no turning for `assistAfter` s) the heading drifts toward what is being swum for at
 * `assist` rad/s. Below `idle` s since the last stroke Ward is swimming; after it, treading water.
 */
export const SWIM = { stroke: 0.95, weak: 0.3, strokePx: 55, turn: 0.0035, kick: 0.6, drag: 1.05, minInterval: 0.18, idle: 1.3, assist: 0.7, assistAfter: 1.6 };

/**
 * The cold, the clock of the part. In the water the meter runs down in `seconds`; on wreckage it stops and comes back
 * at `rest` a second (up to `restTo`). Empty, it takes `drain` health a second. `photo`: what the photograph gives
 * back, once. A first-time player swimming steadily (about 1.6 strokes a second) is in the water for about 200 s and
 * gets back about 0.45 from the three rests and the photograph; a slow one (one stroke a second) still arrives with a
 * little warmth left: tools/smoke/level8.mjs checks the sums.
 */
export const COLD = { seconds: 220, kick: 1.5, rest: 0.01, restTo: 0.95, drain: 3, photo: 0.15, low: 0.25 };

/**
 * Wreckage. Within `reach` of a piece the hand can take its edge: click it (or F). Then hold the button and push the
 * mouse away (or tap W) to heave up on to it (`haul`: a GripTask). It is an action beat: Ward goes over the edge and
 * lies flat on it. On it the cold stops. It breaks up `life` s after Ward is on it (`warn`: it says so first);
 * Space slips back into the water sooner. `radius`: the hand ring, px.
 */
export const WRECK = { reach: 1.35, radius: 70, haul: { perPx: 0.0017, perHit: 0.12, maxRate: 0.6, decay: 0.05, decayDelay: 0.8, drop: 0.3 }, climb: 1.6, life: 11, warn: 7.5, past: 6 };

/**
 * The breakers, near the ice: one every `every` s, `ahead` m in front. Shift held ducks under it (Ward takes a breath
 * and goes down; no strokes while ducked, and not for longer than `hold` s). Not ducked, it rolls Ward back `back` m.
 */
export const BREAKER = { every: 4.8, ahead: 26, width: 7, hit: 1.4, back: 7, hurt: 6, cold: 0.04, hold: 3.5 };

/**
 * The cramp: once, past `at` (x). Ward doubles up, a hand on the foot. Hold the button and push the mouse away (or
 * tap W) to stretch the leg out (`stretch`: a GripTask with nothing to reach for). Each `sink` s it lasts the head goes
 * under once (`hurt`).
 */
export const CRAMP = { at: 140, sink: 3.2, hurt: 4, stretch: { perPx: 0.0016, perHit: 0.1, maxRate: 0.5, decay: 0.1, decayDelay: 0.5, drop: 0.2 } };

/**
 * The photograph (only if it was taken from the desk in Part 1: the progress flag 'photo'). Offered once, when the
 * cold falls under `below` or Ward passes `at` (x), whichever comes first: F. A scene of `seconds` s.
 */
export const PHOTO = { below: 0.42, at: 205, seconds: 4.2 };

/** The end: within `reach` of the empty boat's near gunwale. */
export const END8 = { reach: 2.6, seconds: 7.5 };

// ------------------------------------------------------------------------------------------------ the words
export const BOAT_VOICE = { speaker: 'From the boat', role: 'man' };
export const BOAT_VOICE2 = { speaker: 'An officer', role: 'man' };
export const PARROT_VOICE = { speaker: 'The parrot', role: 'other' };

export const LINES8 = {
  // the hero
  hold: 'Hold on. Hold on...',
  going: "She's going.",
  now: 'Now!',
  gone: "She's gone.",
  something: "Then what's that? ...It's something.",
  cramp: 'Not now... not now!',
  better: 'Better. Go.',
  breaking: "It's coming apart.",
  photo: '{photo}.',
  keepGoing: 'Keep going. Keep... going.',
  boat: 'A boat. An empty boat.',
  ice: 'Ice.',
  // from the last boat, across the water
  land: "Land! There's land!",
  noLand: "There's no land for two hundred miles. Row!",
  parrot: 'Man overboard!',
};

export const OBJECTIVES8 = {
  hold: 'Hold on to the rail',
  drop: 'Let go on a rising swell',
  up: 'Fight back up',
  shape: 'Swim for the dark shape',
  rest: 'Rest on the wreckage',
  boat: 'Reach the empty boat',
};

export const HINTS8 = {
  hold: 'Hold the mouse button (or Shift): hold on. Never let go while she lurches',
  lurch: 'She is lurching: HOLD ON',
  drop: 'Watch the sea come up. Let go of the button (or Space) as a swell rises under you',
  up: 'Push the mouse up, again and again, with the button held (or tap W): kick for the light',
  swim: 'Hold the button and pull the mouse toward you: a stroke. Pull to one side to turn. (Or A and D in turn.) Hold W to kick: faster, but colder',
  grab: 'Click its edge (or F): take hold',
  haul: 'Hold the button and push the mouse away (or tap W): up on to it',
  rest: 'The cold stops while you are out of the water. SPACE slips back in',
  duck: 'A breaker: hold SHIFT to duck under it',
  cramp: 'Cramp! Hold the button and push the mouse away (or tap W): stretch the leg out',
  photo: 'F: the photograph',
};

/** Game over for this part. {he} / {him} follow the player's character. */
export const GAME_OVER8 = {
  cold: 'The cold took {him} before the ice did.',
  drown: 'The Meridian took {him} down with her.',
  fall: 'The fall was too far.',
  hurt: 'The sea beat {him}.',
};
