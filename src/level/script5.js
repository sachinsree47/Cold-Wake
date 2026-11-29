// script5.js - Part 5, "The Drowned Deck" (the first half of chapter 3, "The Message"; docs/story.md): the beats,
// the water, the fuse board, the wardrobe that is a boat, and every word. Plain data: the level (Level5Boat.js)
// reads it, the tests read it.
//
// THE STORY OF THE PART. The wireless room is forward, and with the bow down forward is downhill: the passage runs
// into black water, and a broken cable is spitting sparks into it. Ward kills the cable at the fuse board (three
// switches of twelve; a wrong one starts something elsewhere in the ship), and the lamps go with it. The boy cannot
// swim. A wardrobe lies awash at the water's edge: heaved over on to its back, it floats. The boy sits in its bow with
// his torch; Ward pushes it through the first doorway, climbs in, and paddles down the dark passage: round what is
// afloat, bailing when the ship lurches, heads down under a fallen pipe and the second doorway, and through the
// furniture that has floated out of the cabins (no figures in the water: the owner's word, 29 Nov 2026).
// Then the deck head comes down to the water, and the two lie on their backs while Ward walks the boat along it with
// his palms, to a glazed light in the deck head: the glass broken, the boy lifted through, and as the boat is swept
// from under him Ward hauls himself out after, on to the deck above, by the door marked WIRELESS.
//
// (28 Nov 2026, the third Part 5. The first was a fire, which the owner called illogical; the second was a swim
// under water, of which the owner said: "I don't want that because it's so hard and the graphics isn't good too",
// and of the fuse board that it is good but too easy, so that what follows must be thrilling and take three minutes
// at the least. No swimming: everything is seen from above the water.)

import { DROWNED } from '../config.js';

const TAN = Math.tan((DROWNED.trimDeg * Math.PI) / 180);

/** The beats, in order (Level5Boat.debug.skipTo takes these ids). */
export const BEATS5 = [
  'passage', // the dry end: the sign, the water, the sparks
  'fuses', // the fuse board: three switches of twelve
  'wardrobe', // the cable dead: the wardrobe heaved over                              (checkpoint 'wardrobe')
  'launch', // the boy in, the boat pushed through the first doorway, Ward aboard
  'ride', // paddling: what is afloat, the second doorway, the dummies               (checkpoint 'ride')
  'ceiling', // the deck head comes down: on their backs, palms on the boards
  'well', // under the lay-light: the glass, the boy up through it                   (checkpoint 'well')
  'out', // the boat goes: Ward hauls himself out
  'door', // the deck above: the door marked WIRELESS
];

/** Where a retry may begin. */
export const CHECKPOINTS5 = ['wardrobe', 'ride', 'well'];

// ------------------------------------------------------------------------------------------------- the water
/**
 * The sea in the passage. Its edge (where it meets the floor) starts at DROWNED.waterline and creeps aft as the ship
 * goes down; every metre it moves is 12 cm more water at any place in the passage.
 *   idle     metres a second while the two are on foot (it is seen, it does not press)
 *   rate     metres a second once they are afloat: THE CLOCK. The boat needs `BOAT.room` of air under the deck head
 *            to reach the lay-light; when the edge has come aft of `shut` there is no longer that much, and the part
 *            is lost.
 *   after    metres a second once they are under the lay-light
 *   surge    metres a second when the ship lurches at the end (the well fills under Ward)       flood  where it stops
 *   retry    where the edge is when a retry begins at each checkpoint
 * A first-time player takes about a minute from climbing aboard to the lay-light; the clock gives a hundred seconds.
 */
export const SEA = {
  start: DROWNED.waterline,
  idle: 0.004,
  least: 0.1, // (before they are afloat the edge creeps no further than this: the clock proper starts at the launch)
  rate: 0.0032, // (about two minutes afloat in the worst order of the fuse board (DOMINO); a first-timer takes about 1.5)
  lurch: 0.06, // (the edge jumps this far aft when the ship lurches under the boat)
  after: 0.002,
  surge: 0.34,
  flood: 6.0, // (the well full to a hanging man's chest; the deck above stays dry but for its forward end)
  retry: { wardrobe: DROWNED.waterline - 0.1, ride: DROWNED.waterline - 0.1, well: 7.05 },
};

/**
 * THE DOMINO PROTOCOL: the fuse board decides the passage. The three circuits that feed the live cable each run
 * something else too, and the order they are cut in is the player's choice: whatever is cut EARLY has longer to do its
 * damage, so the one cut LAST is the trouble left behind.
 *   3  LIGHTING MAIN      the passage lamps. Out: dark; at the board the switches can only be read where Tom's torch
 *                         falls (readR m round the point it is on, which follows the hand with a lag and wavers).
 *   7  BILGE PUMP MOTOR   out: the sea's edge creeps idleOff times faster before the launch and further (leastOff m
 *                         aft of the waterline instead of SEA.least), and so reaches the junction box (junctionX)
 *                         sooner; when it does the box shorts and the green emergency lamps go out (with the main lamps
 *                         out as well: pitch dark but for the torch, the boy frightened, his warnings later: warnDark).
 *   11 W.T. DOOR MAGNET   out: the watertight door at the second bulkhead swings shut over shutTime s (a ratchet
 *                         ticking). Shut, it dams the passage: water backs up behind it (backup 0..1, full after fill s,
 *                         times pumpHelps while the pump still runs). A boat that reaches it with the door at least
 *                         `block` shut must force it with the paddle (grip, harder by `hard` x backup); when it goes the
 *                         surge carries the boat through (surgeV m/s) and ships surgeBilge x strength into it.
 * Switches stay where they are put and can be put back; the cable is dead only while all three are out.
 */
export const DOMINO = {
  circuits: { 3: 'lamps', 7: 'pump', 11: 'magnet' },
  names: { 3: 'LIGHTING MAIN', 7: 'BILGE PUMP', 11: 'W.T. DOOR MAGNET' },
  idleOff: 3,
  leastOff: 0.2,
  junctionX: 7.2, // (the sea's edge at the foot of the set's box, x 7.15: its own floodLine is beyond the clock)
  readR: 0.2,
  torchLag: 2.2,
  warnDark: 0.9,
  hold: 48, // (s the catch still holds the leaf after the magnet lets go, ticking)
  shutTime: 30, // (s it then takes to swing shut)
  fill: 60,
  pumpHelps: 0.4,
  block: 0.35, // (more shut than this, the leaf stands across the passage: no boat gets by it)
  hard: 1.5,
  surgeV: 1.1,
  surgeBilge: 0.45,
  grip: { perPx: 0.0012, perHit: 0.06, maxRate: 0.35, decay: 0.08, decayDelay: 0.6, drop: 0.2 },
};

/** The cable: wading into live water. `hurt` health, `again` seconds before it can bite again. */
export const CABLE = { hurt: 16, again: 1.6 };

/**
 * The fuse board (tasks/FuseTask.js). `need` are the three that feed this passage; a wrong switch springs back
 * after `back` seconds, except those in `stay` (what they started goes on). What each wrong one does is in the level
 * (5 the siren, 9 the gramophone, 12 the green lamps).
 */
export const FUSES = { need: [3, 7, 11], count: 12, back: 1.3, stay: [9], radius: 34 };

// -------------------------------------------------------------------------------------------------- the boat
/**
 * The wardrobe. `find`: where it lies awash. Heaving it over is a GripTask: take its edge with the mouse button and
 * push the mouse away (or tap W); stop and it sinks back.
 */
// lift: how far over (Boat.setRighted) the hands carry it while the task runs: up on its edge, the top edge rising to
// chest height and coming toward its pivot; past that the last shove (a film beat) sends it over on to its back.
// reach: feet to hands (m, level) while heaving: the hero stands at the port side and steps in after the edge.
export const HEAVE = { find: { x: 10.4, z: -0.45 }, stand: { x: 9.75, z: -0.45 }, radius: 72, lift: 0.18, reach: 0.46, wall: -1.0, grip: { perPx: 0.001, perHit: 0.05, maxRate: 0.3, decay: 0.12, decayDelay: 0.4, drop: 0.3 } };

/**
 * Afloat.
 *   push       m/s wading behind it (W)                 board   depth of water (m) at Ward's feet at which he climbs in
 *                                                       (0.6: just through the first doorway, so that there is a stretch
 *                                                       of paddling and steering before the pipe and the second doorway)
 *   speed      m/s paddling at full stretch             pick    1/s how fast it gathers way; `drift` how fast it loses it
 *   reach      metres either side of the middle of the passage it can be steered to; `slide` m/s sideways at most
 *   room       air (m) under the deck head it needs to get along at all (its sides stand 0.30 out of the water)
 *   lie        air under the deck head (m) below which nobody can kneel: on their backs from there
 *   duck       how far down (0..1) a head has to be to pass under a doorway's top
 *   head       health a head on a doorway's top costs; `back` m/s it sends the boat back
 *   funnel     metres off the middle within which a doorway takes the boat through without a scrape
 */
export const BOAT = { push: 0.75, board: 0.6, speed: 0.45, pick: 1.1, drift: 0.55, reach: 0.82, slide: 0.55, room: 0.33, lie: 0.66, duck: 0.6, head: 12, back: 0.5, funnel: 0.1 };

/**
 * A wardrobe is not a boat: it leaks, and what it runs into slops more over its side. The water in it (0 dry .. 1
 * awash) makes it heavy; Ward bails it with a silk hat out of the wardrobe (hold F), and nobody paddles while bailing.
 *   rate    a second, through its seams          hit     shipped at a scrape or a bump
 *   lurch   shipped when the ship lurches (once, at `lurchAt` metres along the passage)
 *   bail    a second, taken out with the hat     heavy   from here it is sluggish; `drag` of its speed is lost when awash
 *   tell    the boy says so                      shout   and shouts it
 */
export const LEAK = { rate: 0.03, hit: 0.1, lurch: 0.34, lurchAt: 15.0, bail: 0.2, heavy: 0.4, drag: 0.8, tell: 0.3, shout: 0.72 };

/** The edge of the sea aft of which the boat can no longer get under the deck head to the lay-light. */
export const SHUT = DROWNED.well.x0 - (DROWNED.height - BOAT.room) / TAN;

/** On their backs: a GripTask, hauled by stroking the mouse (palms walking along the deck head). */
export const CRAWL = { grip: { perPx: 0.0011, perHit: 0.05, maxRate: 0.2, decay: 0.01, decayDelay: 1.5, drop: 0 } };

/** The lay-light's glass: a StrikeTask from below (hold the button to draw the paddle down, let go to drive it up). */
export const GLASS = { blows: 3, windup: 0.55, minPower: 0.45, hold: 2.2, radius: 80 };

/** Out of the well: a GripTask (the hands on the rim, hauled by stroking the mouse; let go and Ward drops back in). */
export const HAUL = { radius: 80, grip: { perPx: 0.0013, perHit: 0.06, maxRate: 0.3, decay: 0.05, decayDelay: 0.8, drop: 0.3 }, fall: 8 };

// ------------------------------------------------------------------------------------------------ the words
export { TOM } from './script3.js';

export const LINES5 = {
  // the hero
  sign: "'Wireless.' Forward.",
  down: 'And forward is under water.',
  live: "That cable's live. Nobody goes in till it's dead.",
  board: "'A deck forward passage: circuits three, seven, one...' The last figure is washed out.",
  notThat: 'Not that one.',
  one: "That's one.",
  dead: "It's dead.",
  no: 'No.',
  wont: "You won't have to.",
  boat: "It's a boat.",
  light: "In you get. You're the light.",
  heads: 'Heads down!',
  pipe: 'Pipe! Get down!',
  rising: "The water's coming up.",
  back: 'On your back. Now.',
  cover: 'Cover your face.',
  up: 'Up you go.',
  have: 'You have.',
  noBoat: 'No.',
  // Tom
  water: "It's all water.",
  sparks: "It's sparking!",
  siren: 'That was the whistle!',
  record: "Somebody's put a record on.",
  green: "Put it back! That's the green lamps!",
  lights: 'The lights!',
  sure: 'Are you sure?',
  cant: "I can't swim.",
  wardrobe: "It's a wardrobe.",
  mirror: "It's got a mirror.",
  tip: "Don't tip it!",
  feet: 'My feet are wet.',
  leaks: "It's a wardrobe. It leaks.",
  hat: "Give me that hat.",
  silk: "That's a silk hat!",
  bucket: "It's a bucket now.",
  bail: 'Bail! Bail!',
  lurch: 'Hold on!',
  blocked: "It's blocked!",
  through: "It's furniture. We go through it.",
  music: 'Somebody left the music on.',
  ceiling: "The ceiling's coming down.",
  worse: "That's worse.",
  window: "There's a window in the roof.",
  theBoat: 'The boat!',
  gotYou: "I've got you! I've got you!",
  keep: 'Can we keep the boat?',
  tapping: "Someone's in there. I can hear tapping.",
  // the domino: what each circuit does
  choose: "Three, the lamps. Seven, the bilge pump. Eleven, the door magnet. They all have to go. The last one goes last.",
  pumpOff: "The pumping's stopped.",
  pumpWhy: 'Then the sea comes up faster.',
  magnetOff: "The big door's moving!",
  magnetWhy: "It's shutting. We'd better be quick.",
  junction: "The green lamps! They've gone!",
  dark: "I can't see. I can't see anything.",
  putBack: 'Back on.',
  doorShut: "It's shut! The door's shut!",
  force: 'Then we open it.',
  slipped: 'Under it before it shut.',
  readIt: 'Hold the light still. I need to read it.',
};

export const OBJECTIVES5 = {
  cable: 'Kill the cable at the fuse board',
  wardrobe: 'The wardrobe floats: heave it over',
  launch: 'Push the boat through the doorway',
  ride: 'Paddle forward before the deck head meets the water',
  ceiling: 'Walk the boat along the deck head',
  glass: 'Break the lay-light',
  out: 'Haul yourself out',
  door: 'The door marked WIRELESS',
};

export const HINTS5 = {
  board: 'The fuse board is on the left-hand wall',
  fuses: 'Click a switch to throw it. The card says which circuits feed this passage',
  shock: 'The water is live. Kill the cable at the fuse board first',
  heave: 'Hold the MOUSE BUTTON on its edge and push the mouse away from you (or tap W)',
  push: 'Hold W to push it',
  paddle: 'Hold the MOUSE BUTTON to paddle. Move the mouse left and right to steer',
  duck: 'A doorway: hold SHIFT to get your heads down',
  pipe: 'A pipe across the passage: hold SHIFT to get your heads down',
  force: 'The watertight door is shut: hold the MOUSE BUTTON on it and push the mouse away from you (or tap W)',
  board3: 'The three circuits all have to go, and the one you cut LAST does the least harm. Click a thrown switch to put it back',
  middle: 'Straight through the middle of a doorway',
  bail: 'The boat is filling. Hold F to bail it out with the hat',
  heavy: 'Too much water in the boat to paddle: hold F to bail',
  crawl: 'Hold the MOUSE BUTTON and stroke the mouse toward you (or tap S)',
  glass: 'Hold the MOUSE BUTTON on the glass to draw back, let go to strike',
  haul: 'Hold the MOUSE BUTTON on the rim and stroke the mouse toward you (or tap S). Do not let go',
};

/** Game over for this part. {he} / {his} / {him} follow the player's character. */
export const GAME_OVER5 = {
  shock: 'The water was still live.',
  shut: 'The deck head came down to the water, with the two of them under it.',
  hurt: 'The drowned deck was too much for {him}.',
  well: 'The well filled before {he} was out of it.',
};
