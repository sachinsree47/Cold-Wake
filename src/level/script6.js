// script6.js - Part 6, "The Wireless Room" (the second half of chapter 3, "The Message"; docs/story.md): the
// beats, the hatch, the roof and its wind, the batteries, the message, the arcs, and every word. Plain data: the
// level (Level6Wireless.js) reads it, the tests read it.
//
// THE STORY OF THE PART. Hale, the operator, raised another ship; she asked for the Meridian's position, and then the
// transmitter's tuning cabinet tore off the port wall and came down on him (WP35, 29 Nov 2026: it was the skylight's
// hatch, which the owner read as "a wardrobe"): he lies face down under it, his hand crushed under its edge. Ward
// heaves its end up while the boy drags him clear by the wrist; it is let fall. The set is alive but nothing goes out:
// the aerial's lead-in has torn loose. Up through the skylight on to the roof of a ship going down by the head (the sea
// over the forward end of the boat deck), into the gale: the whipping wire is caught, takes Ward off the feet down the
// slope to the forward rail, is hauled back up hand over hand and made fast as a gust goes over.
// Back at the key Hale taps each group out with his good hand and Ward sends it: SOS, then where the ship is. A reply
// begins. Then the mast comes down through the skylight.
//
// (28 Nov 2026: the second Part 6. The first was the key alone; the owner asked for parts that each have their own
// kind of action, with the mouse as a hand. The key is the mouse button now.)

import { toMorse } from '../tasks/MorseTask.js';

/** The beats, in order (Level6Wireless.debug.skipTo takes these ids). */
export const BEATS6 = [
  'enter', // through the door: Hale bent over the desk, pinned
  'hatch', // the hatch heaved up, the boy hauling him clear, the hatch thrown over
  'roof', // up through the skylight: the wire caught, hauled to its post, made fast   (checkpoint 'roof')
  'sos', // at the key: S, O, S                                                       (checkpoint 'sos')
  'position', // the ship's position, figure by figure                                 (checkpoint 'position')
  'reply', // a reply begins; the mast comes down; the set dies
  'leave', // the last boat: out of the door with Tom
];

/** Where a retry may begin. */
export const CHECKPOINTS6 = ['roof', 'sos', 'position'];

/**
 * How the ship lies now (the drowned deck was at 7 degrees by the bow): the level tilts the room by this. WP35 (the
 * owner: "the ship has to be already sunk... it should be sinking"): 12 degrees by the bow and 6 to starboard, which
 * from the roof puts the forecastle well under and the sea at the foot of the bridge front. People stand nearly
 * upright in the world on that slope, not square to the deck (UPRIGHT), and lean into it.
 */
export const ATTITUDE = { listDeg: 7, trimDeg: 15 };
/** How much of the deck's tilt a standing figure takes back (1 = upright in the world), in the room and on the roof. */
export const UPRIGHT = { room: 0.7, roof: 0.85 };

// ----------------------------------------------------------------------------------------------- the cabinet
/**
 * The cabinet on Hale (beat 'hatch': the name is kept): a GripTask. Take its top end with the mouse button, and push the
 * mouse AWAY to heave it up (or tap W). It is heavy: stop lifting and it sinks back, let go and it falls on him.
 *   radius   pixels round its handholds that count as on it
 *   shift    seconds between the times its weight shifts on him while nobody is lifting (he cries out)
 *   drag     seconds the boy takes to drag him clear once it is up;  hold: seconds it is held up after that
 */
export const HATCH = { radius: 70, grip: { perPx: 0.0014, perHit: 0.06, maxRate: 0.5, decay: 0.16, decayDelay: 0.35, drop: 0.45 }, shift: [9, 14], drag: 1.5, hold: 1.0 };

// ------------------------------------------------------------------------------------------- the roof's slope
/**
 * The slope of the roof acts on the hero (ATTITUDE): uphill is slower, downhill quicker; standing about with a loose
 * stance, the wet canvas lets the feet go now and then (a slip down the slope); Shift held standing still braces.
 *   uphill    the pace going straight up the slope (fraction)      downhill   extra pace straight down it (fraction)
 *   loose     seconds standing still (not braced) before the feet go       slide   metres a slip slides
 *   again     seconds after a slip before the next can come                margin  metres from the rail a slip stops
 */
export const SLOPE = { uphill: 0.62, downhill: 0.3, loose: 3.2, slide: 0.38, again: 6, margin: 0.75 };
/**
 * The sea over the ship seen from the roof: when the hero comes up it is already over the forward end of the boat deck
 * (`meet`: roof-frame x where it stands at the boat deck's level; the bridge is under), and it climbs `rise` metres more
 * (in the world) over `seconds` on the roof.
 */
export const SINK = { meet: 13.4, rise: 1.6, seconds: 150 };

// ------------------------------------------------------------------------------------------------ the roof
/**
 * The wind on the roof comes in gusts. A gust can be heard and seen coming for `warn` seconds and blows for `length`.
 * Get down (hold Shift) or be blown `push` metres a second toward the rail; against the rail it hurts.
 *   first, every   seconds on the roof to the first one, and from one to the next (every[0] .. every[1])
 */
export const GUST = { first: 7, every: [8, 12], warn: 1.3, length: 1.8, push: 1.5, hurt: 8, rail: 0.38 };

/**
 * The wire. Its end whips about over the roof, too fast to snatch at: hold the hand out where it comes past (the
 * mouse button down, the cursor in its path) and it is caught as it comes into the hand; a click on it does too
 * (a GripTask's 'reach'). Then haul it to the post hand over hand against the wind (stroke the mouse toward you, or
 * tap S). A gust with the wire in hand and not down on one knee tears it away.
 *   reach    how far from the hero the end can be caught (an arm and a lean)          radius   pixels round it that count
 */
export const WIRE = { reach: 0.9, radius: 75, grip: { perPx: 0.0011, perHit: 0.05, maxRate: 0.3, decay: 0.03, decayDelay: 1.2, drop: 0.25 } };

/** Making it fast: round the post, the button held (a TurnTask). */
export const TIE = { turns: 3, slack: 0.15, maxRate: 2.2, radius: 14 };

// --------------------------------------------------------------------------------------------- the message
/**
 * What is sent, in two stages. The position is the one ringed on the chart in the room and written on the pad
 * (42 03 N, 49 58 W: world/wireless `text`), to the nearest degree: 42 north, 50 west.
 */
export const MESSAGE = { sos: 'SOS', position: '42N50W' };
const sos = toMorse(MESSAGE.sos);
const pos = toMorse(MESSAGE.position);
/** Every group of the message in order, and where the position begins. */
export const GROUPS = { groups: [...sos.groups, ...pos.groups], names: [...sos.names, ...pos.names], positionFrom: sos.groups.length };

/** The key (the mouse button): a press shorter than `dash` seconds is a dot, longer a dash; leaning on it for `tooLong` is nothing. */
export const KEY = { dash: 0.24, tooLong: 1.5 };

/**
 * Hale taps each group out before it is sent.
 *   dot, dashLen   seconds from one tap to the next after a dot, after a dash        lead   seconds before the first tap
 *   after          seconds between his last tap and the key being the player's
 */
export const TAP = { dot: 0.24, dashLen: 0.5, lead: 0.35, after: 0.3 };

// ------------------------------------------------------------------------------------------- the batteries
/**
 * The batteries are the clock of the key.
 *   seconds   at the key from full to flat          idle    seconds from full to flat while nothing is being sent
 *   retry     the level a retry at 'position' begins with
 *   low       Hale says so, and the meter turns red                           dim     how dark the room is at flat (0..1 of full)
 */
export const BATTERY = { seconds: 175, idle: 1500, retry: 0.62, low: 0.25, dim: 0.22 };

/**
 * The set arcs over now and then. It can be seen and heard coming for `warn` seconds; then it arcs for `length`.
 * A hand on the key while it arcs takes the shock: hurt, and the group has to be begun again.
 *   first, every   seconds at the key to the first one, and from one to the next (every[0] .. every[1])
 */
export const ARC = { first: 9, every: [10, 14], warn: 1.4, length: 0.9, hurt: 9 };

/** The sea comes in under the door while the position is sent: metres deep by the time the reply comes. */
export const FLOOD6 = { from: 0, to: 0.22 };

// ------------------------------------------------------------------------------------------------ the words
export { TOM } from './script3.js';
export const HALE = { speaker: 'Hale', role: 'man' };

export const LINES6 = {
  // Hale
  boats: "If it's the boats you want, they are on the deck above.",
  hatch: 'They answered. They asked where we are. Then that came off the wall on top of me.',
  aagh: 'Aagh! My hand...',
  off: 'Get it off me. Then we can talk.',
  cry: 'Not down! Up!',
  under: "It's on my hand. I can't get my hand out.",
  ahh: 'Ahh! Gently...',
  free: "It's broken. The hand, not the set.",
  dead: "She's alive. But nothing is going out. Listen.",
  leadIn: "The lead-in's torn off its post. It has to go back on, and I can't climb.",
  made: "That's it! She's loading! Come down!",
  rhythm: "The batteries have minutes. Can you hold a rhythm? I'll tap. You send.",
  again: 'No. That group again.',
  good: 'Good. Now where we are. Figure by figure.',
  where: 'Forty-two north. Fifty west.',
  near: 'It is not near anything.',
  arcing: "She's arcing! Hand off the key!",
  lamps: 'The lamps are going. Faster.',
  all: "That's all of it. Now listen.",
  calling: '"MERIDIAN." They are calling us. They have...',
  mast: "The mast. That's the mast gone.",
  dunno: "I don't know.",
  boat: "There's one boat left. Starboard side. Take the boy.",
  stay: "There's an emergency set. I'll try it. Go.",
  // the hero
  answered: 'Has anyone answered?',
  pull: 'Tom! Get his arm. When I lift, pull!',
  hold: 'Hold on. Hold on!',
  now: 'Now, Tom! Pull!',
  stayHere: 'Stay with him. Hold the light up the hatchway.',
  all2: 'Everything.',
  got: 'Did they get it?',
  come: 'Come with us.',
  heard: 'They heard us. Come on.',
  // Tom
  pulling: "I'm pulling!",
  see: 'What can you see?',
  liverpool: 'Is that near Liverpool?',
  will: 'Will they come?',
};

export const OBJECTIVES6 = {
  hale: 'Get the cabinet off him',
  roof: 'Up through the skylight: make the aerial fast',
  wire: 'Catch the wire',
  haul: 'Haul it to the post',
  tie: 'Make it fast',
  key: 'Take the key',
  sos: 'Send SOS',
  position: "Send the ship's position before the batteries die",
  leave: 'Take Tom to the last boat',
};

export const HINTS6 = {
  hatch: 'Hold the MOUSE BUTTON on its end and push the mouse away from you (or tap W)',
  slope: 'The roof slopes to the bow: hold SHIFT standing still to brace',
  regrip: 'Hold the MOUSE BUTTON: take a fresh grip on the wire',
  ladder: 'The rungs under the skylight',
  gust: 'A gust: hold SHIFT to get down',
  catch: 'Hold the MOUSE BUTTON and put your hand where the wire comes past',
  haul: 'Hold the MOUSE BUTTON and stroke the mouse toward you (or tap S). SHIFT in a gust',
  tie: 'Hold the MOUSE BUTTON and circle the mouse round the post',
  key: 'Tap the MOUSE BUTTON for a dot. Hold it for a dash. Send what Hale taps.',
  listen: 'Listen to Hale',
  arc: 'The set is arcing: take your hand OFF the key',
};

/** Game over for this part. {he} / {him} follow the player's character. */
export const GAME_OVER6 = {
  battery: 'The batteries died before the position was sent.',
  hurt: 'The dying set was too much for {him}.',
  wind: 'The wind took {him} off the roof.',
};
