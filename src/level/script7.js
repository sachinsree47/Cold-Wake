// script7.js - Part 7, "The Last Boat" (the first part of chapter 4; docs/story.md): the beats, the ship's going down,
// the numbers of every action and every word. Plain data: the level (Level7Boat.js) reads it, the tests read it.
// (Rewritten for WP36 on 29 Nov 2026 to the outline the owner approved on 28 Nov: the crowd and the rope-hauling are
// gone; the chairs, the davit's arm, the drop into the boat, the door that must not be opened and the run are in.)
//
// THE STORY OF THE PART. Out of the wireless room's passage on to the boat deck, Tom on Ward's back: the deck is a
// slope and the deck chairs come sliding down it. One boat is left, hanging crooked; at its fall is Amos Pell, the
// steward who wedged Ward's door, chalk on his hands. Its forward fall is jammed at the end of the davit's arm: Ward goes
// out along the arm over the sea and knocks it free. There is one place in the boat: Ward holds Tom out over the gap
// as she swings and lets go at the right moment (the parrot is on her bow). She still will not drop: her forward fall
// is fouled on the deck below. Pell goes down with his lantern; Ward holds the door shut on him, and does not open it.
// The boat is away. The door goes; Pell's lantern floats out, alight. The bow goes under, the deck becomes a hill and
// then a wall, and Ward runs up it to the stern rail.

/** The beats, in order (Level7Boat.debug.skipTo takes these ids). */
// (Changed on 29 Nov 2026 at the owner's word after playing it: the part begins INSIDE at the door, which the player
// opens; Tom walks, he is not carried; the door below, the run and the rail are cut. Once the fall is free Ward puts
// Tom in the boat and gets in himself; Pell and the officer lower them away; the boat pulls off as the bow goes under:
// the end of Part 7 and of Chapter 4, the results screen.)
export const BEATS7 = [
  'start', // inside, at the door out on to the boat deck: F opens it
  'deck', // up the sloping deck with Tom walking beside; the chairs slide down at them
  'pell', // Pell at the last boat, chalk on his hands: the argument about the doors        (a scene)
  'davit', // up on to the davit's arm, out along it balancing; knock the jammed fall free  (checkpoint 'davit')
  'board', // Tom into the boat, Ward after him; lowered away; she pulls off: the chapter's end (a film)
];

/** Where a retry may begin. */
export const CHECKPOINTS7 = ['davit'];

// ------------------------------------------------------------------------------------------------- the ship
/**
 * How she lies. The room that carries the deck is trimmed by the bow and listed to starboard; where the sea meets the
 * deck's centreline is `wl` (deck x: forward of it the deck is under). The room's height above the sea follows from it
 * (wl sin trim). She is already well down when the part begins, steeper beat by beat, and she settles the whole time.
 *   per beat: wl (deck x where the sea is), trim (degrees), at the start of that beat
 *   settle    metres of wl lost per second of play (never below the next beat's start + 0.5)
 *   roll      the ship's slow roll: degrees either way, period seconds (on top of the list); a lurch adds `lurch` deg
 */
export const SHIP7 = {
  start: { wl: 31.5, trim: 8 },
  deck: { wl: 31, trim: 8 },
  board: { wl: 27, trim: 9.5 },
  pell: { wl: 29.5, trim: 8.5 },
  davit: { wl: 28.5, trim: 9 },
  tom: { wl: 27, trim: 9.5 },
  door: { wl: 25.5, trim: 10 },
  run: { wl: 17.5, trim: 11 },
  rail: { wl: 2, trim: 26 },
  settle: 0.035,
  roll: { deg: 1.1, period: 7.5, lurch: 2.6 },
  listDeg: 4,
};

/**
 * The slope acting on bodies and loose things: g sin(trim) along the deck, a share of it lost to the wet teak's grip.
 * The hero walks uphill (aft) at a pace multiplied by `uphill(trimDeg)`; downhill a little faster.
 */
export const SLOPE = {
  uphill: (deg) => Math.max(0.42, 1 - 0.0155 * Math.max(0, deg - 6)),
  downhill: (deg) => Math.min(1.25, 1 + 0.01 * Math.max(0, deg - 6)),
  mu: 0.13, // the chairs' grip on the wet planks (they slide once the trim is over ~7.5 degrees)
};

// ------------------------------------------------------------------------------------------------- beat 1: the chairs
/**
 * The deck chairs come down the deck at them in waves, set off by how far the hero has come up it (not by the clock):
 * at each `at` (deck x the hero passes going aft) chairs are sent from `from` metres further up the deck, in a lane
 * (z), with a push. kind 'open' stands 0.98 m: go round it; 'folded' lies 0.14 m high and 'tip' (an open one on its
 * side, 0.55 m): jump them. 'stack' lets the lashed stack go (its folded chairs come down by the wall one by one).
 *   hurt / slide    a chair that catches the hero: health lost, and how far down the deck it knocks the hero
 */
export const CHAIRS7 = {
  waves: [
    { at: 13.0, from: 11, kind: 'open', z: 1.0, push: 2.4 },
    { at: 11.5, from: 11, kind: 'tip', z: -0.6, push: 2.6 },
    { at: 9.5, from: 10, kind: 'folded', z: 0.3, push: 3.0 },
    { at: 9.5, from: 11.5, kind: 'folded', z: 1.6, push: 2.8 },
    { at: 7.5, kind: 'stack' },
    { at: 5.0, from: 10, kind: 'open', z: -0.2, push: 2.6 },
    { at: 5.0, from: 11, kind: 'tip', z: 1.6, push: 2.4 },
    { at: 2.5, from: 9.5, kind: 'folded', z: 0.9, push: 3.2 },
    { at: 2.5, from: 10.5, kind: 'open', z: -1.4, push: 2.2 },
  ],
  hurt: 9,
  slide: 1.1,
  meet: -1.6, // the hero is at Pell's boat when he gets aft of this x
};

// ------------------------------------------------------------------------------------------------- beat 3: the arm
/**
 * Out along the davit's arm. The hero stands on its top flange facing out; W edges along it (only while steady); the
 * mouse moved left and right is the body's weight, held against the lean. The lean grows by itself (an inverted
 * pendulum: `fall` per radian), the ship's roll pushes it (`roll`, and a lurch now and then, warned), the mouse pulls it
 * back (`hand` per screen-quarter of the cursor off the middle), damped. Past `slip` radians the hero comes off and hangs
 * by the hands from the arm; hauling back up costs `hurt` and the hold is taken again where it was.
 * At the head: kneel, and knock the jammed turn out with the heel of the hand - a StrikeTask whose mark is open while
 * the fall is slack (the boat swinging up toward the arm, `slackAt` of her swing and higher).
 */
export const ARM = {
  speed: 0.22, // m/s along the arm
  steady: 0.16, // radians: the hero only edges along while the lean is within this
  fall: 2.6,
  hand: 5.2,
  damp: 2.4,
  roll: 0.55, // how hard the ship's roll pushes (per degree of roll per second)
  lurch: { first: 3.2, every: 6.5, warn: 1.3, kick: 0.45 }, // seconds; kick: radians per second given to the lean
  slip: 0.5,
  hurt: 8,
  kneelAt: 0.88, // of the arm's length: here the hero kneels to reach the block
  haul: { perPx: 0.0035, perHit: 0.12, maxRate: 0.7, decay: 0.03, decayDelay: 1.2, drop: 0.15 },
  strike: { blows: 3, windup: 0.55, minPower: 0.5, hold: 1.8 },
  slackAt: 0.25, // the mark is open while the boat's swing is past this share outboard-and-up of its throw
  kneel: { fall: 1.2, roll: 0.25 }, // kneeling the lean is far easier to hold
};

// ------------------------------------------------------------------------------------------------- beat 4: one place
/**
 * The boat, freed, swings on her falls (a pendulum of her falls' length; the ship's roll keeps her going, her gunwale
 * knocking the deck edge on the inward swing). The hero holds the boy out over the gap by the wrists (the button held)
 * and lets go (the button let up) when her gunwale is in under him: `window` metres of swing inboard of where she hangs
 * still. Let go when she is not under him and he will not open his hands: he hauls the boy back to the deck edge. Arms
 * held out tire in `arms` seconds: then he must draw the boy in and rest `rest` seconds.
 */
export const DROP = {
  swing: 0.62, // metres either way she swings once freed (kept up by the roll)
  period: 2.9, // seconds
  window: -0.42, // swing (m) at and inboard of which her gunwale is under the boy
  arms: 9,
  rest: 2.2,
};

// ------------------------------------------------------------------------------------------------- beat 5: the door
/**
 * The stair door, held shut while the boat is lowered (`seconds`). Both hands on it: the button held (a hand off it and
 * the door gives a hand's width each second). The water below throws itself at it now and then (`buck`, warned by a
 * rumble): push the mouse AWAY from you in time, or W, to shove it back - late, and it comes open a crack, it hurts and
 * the door's strength goes. At no strength it goes, with the boat still on her falls: lost. For the last `banging`
 * seconds Pell's fists are on it and F ("Open it") is offered: pressing it loses the boat.
 */
export const DOOR = {
  seconds: 30,
  buck: { first: 3.5, every: 4.2, warn: 1.0, window: 0.95 },
  late: 0.22, // the door's strength lost to a buck not answered
  loose: 0.12, // lost per second with no hands on it
  recover: 0.03, // won back per second while held
  lateHurt: 6,
  banging: 11,
  pushPx: 70, // pixels of a stroke away that count as a shove
};

// ------------------------------------------------------------------------------------------------- beat 6: the run
/**
 * The run aft. From the moment the hero has control again the sea comes up the deck from forward: the waterline (deck
 * x) goes aft by speed * t + accel * t * t from `from`, and the trim steepens with it (`trim` degrees at the start ..
 * `trimEnd` once the sea is at `steepAt`). The sea over the hero's feet past `deep` metres: lost. Up the deck come the
 * chairs (`waves`, as CHAIRS7, set off by the hero's x), the funnel (it goes as the hero passes `funnelAt`), and the
 * collapsible off the roof (it goes as the hero passes `looseAt`). Aft of `railAt` the deck is a wall: the stern rail
 * is in reach and must be caught with the mouse (or F) within `window` seconds of each lunge; a miss slides the hero
 * `slide` metres down the deck again.
 */
export const RUN = {
  from: 17,
  speed: 0.7,
  accel: 0.034,
  trim: 11,
  trimEnd: 33,
  steepAt: -16,
  deep: 1.1,
  funnelAt: -1.0,
  looseAt: -9.5,
  railAt: -27.4,
  window: 1.6,
  slide: 3.2,
  hurt: 10, // a chair, the boat
  crush: 34, // the collapsible landing on the hero
  waves: [
    { at: 1.5, from: 9, kind: 'tip', z: 1.4, push: 2.5 },
    { at: -1, from: 10, kind: 'open', z: -0.6, push: 2.2 },
    { at: -4.5, from: 9, kind: 'folded', z: 0.5, push: 3.4 },
    { at: -7, from: 10, kind: 'tip', z: 1.6, push: 2.6 },
    { at: -14, from: 9, kind: 'folded', z: 1.0, push: 3.0 },
    { at: -17, from: 8, kind: 'open', z: 1.7, push: 2.0 },
    { at: -19.5, from: 7.5, kind: 'tip', z: -0.8, push: 2.4 },
  ],
};

/**
 * After the catch: the deck goes up toward the vertical and the hero hangs from the stern rail (the hand-over). The
 * last frame is Part 8's first (script8.js HANG, opensea SINK_KEYS at k 0.8): the ship 74 degrees by the bow, listed
 * 6 degrees to PORT, the stern rail about 28 m over the sea (wl from 28 = (wl - aftX) sin(trim)); Ward hanging by
 * both hands from the taffrail on its port side at deck z `railZ`, feet braced on the planking (aim: the hang clip's
 * swing that puts them there).
 */
export const END7 = { trim: 74, listDeg: -6, railY: 28, railZ: -0.75, seconds: 6, aim: -60 };
END7.wl = END7.railY / Math.sin((END7.trim * Math.PI) / 180) - 30;

// ------------------------------------------------------------------------------------------------ the words
export { TOM } from './script3.js';
export const PELL = { speaker: 'Pell', role: 'man' };
export const OFFICER = { speaker: 'Officer', role: 'man' };
export const SEAMAN = { speaker: 'A man', role: 'man' };
export const PARROT = { speaker: 'The parrot', role: 'other' };
export const VOICE = { speaker: 'Behind the door', role: 'man' };

export const LINES7 = {
  // beat 1: out on deck
  tipping: "Everything's sliding!",
  back: 'On my back. Hold tight.',
  rocket: "That's the last rocket.",
  chair: 'Chair!',
  ow: 'Ow!',
  there: "There's a boat! There's still a boat!",
  // beat 2: Pell (the approved lines)
  chalk: "You're A.P. You wedged my door.",
  knocked: 'Forty-seven was clear. I knocked till my knuckles split.',
  asleep: 'I was asleep.',
  minute: 'Every door I shut bought the pumps a minute. Then somebody opened forty-nine. Was that you?',
  thought: 'I thought someone was inside.',
  soDidI: 'So did I. Every one of them.',
  jammed: "Her forward fall's jammed in the head block! She'll not come level!",
  goOut: "I'll go out to it.",
  onThat: 'On that? She\'s rolling like a pig!',
  // beat 3: the arm
  steady: 'Steady...',
  dontLook: "Don't look down. Don't look down.",
  whoa: 'Whoa!',
  hang: 'Hold on!',
  knock: 'Come on... come ON!',
  free: "She's free!",
  level: "She's level! Get the boy in!",
  // beat 4: one place
  oneMore: 'One more! A child!',
  admiral: 'Admiral!',
  parrot: 'Women and children first!',
  take: 'Hold my wrists. Look at me.',
  about: 'What about you?',
  behind: "I'm right behind you.",
  notYet: 'Not yet...',
  tired: "Can't... hold you... out...",
  now: 'Now!',
  gotHim: "Got him! He's in!",
  // beat 5: the door
  wontDrop: "She won't go down! The forward fall's fouled on the deck below!",
  clear: "I'll clear it.",
  shut: "Shut it behind me. Whatever you hear, don't open it till the boat's away.",
  open1: 'Ward! Open it!',
  open2: "Ward! For God's sake!",
  open3: 'WARD!',
  // beat 6: the run
  away: "Boat's away!",
  lantern: 'Pell.',
  aft: 'Up. Up the deck. GO!',
  funnel: 'The funnel!',
  look: 'Look out!',
  // the end
  hold: 'Hold on... hold on...',
  // the start (the door)
  wind: "Stay close to me. Whatever happens, you hold my hand.",
  // the boarding (the end of the chapter)
  inYouGo: 'In you go. Take his hands.',
  youToo: 'You too, Ward! Get in!',
  pellCome: 'Come with us.',
  pellLast: "Somebody has to lower her. Go on. Mind the boy.",
  lowerAway: 'Lower away! Together!',
  castOff: 'Cast off! Pull! Pull away from her!',
  pell: 'Pell...',
  tomLook: "She's going under.",
  row: "Don't look. Row.",
};

export const OBJECTIVES7 = {
  start: 'Open the door on to the boat deck',
  boat: 'Get Tom to the last boat',
  arm: "Go out along the davit's arm",
  jam: 'Knock the jammed fall free',
  tom: 'Put Tom in the boat',
  door: 'Shut the stair door behind Pell',
  hold: "Hold the door until the boat's away",
  run: 'The bow is going under: up the deck',
  rail: 'Catch the stern rail',
};

export const HINTS7 = {
  start: 'F: open the door',
  deck: 'W to go up the deck. A / D to get out of a chair\'s way. SPACE to jump a low one',
  davit: 'F at the davit to climb on to its arm',
  arm: 'Move the MOUSE left / right to keep your balance. Hold W to edge out along the arm',
  hang: 'Hold the MOUSE button and stroke it toward you to haul yourself up',
  jam: 'Hold the MOUSE button to wind up, let go when the rope goes slack (the ring closes)',
  tom: 'Hold the MOUSE button to hold him out. Let go when the boat swings IN under him',
  door: 'Hold the MOUSE button: hands on the door. When it bucks, push the mouse AWAY (or W)',
  dont: 'Do NOT open it. Keep holding',
  run: 'Up the deck: W and SHIFT. A / D round the chairs, SPACE over the low ones',
  rail: 'CLICK the rail (or F) to catch it',
};

/** Game over for this part. {he} / {him} follow the player's character. */
export const GAME_OVER7 = {
  hurt: 'The boat deck beat {him}.',
  door: 'The door went, and the sea took the last boat before it was clear.',
  opened: 'The door was opened, and the sea came up the stairs and over the last boat before it was clear.',
  sea: 'The sea came up the deck faster than {he} could climb it.',
  crushed: 'The boat off the roof came down on {him}.',
};
