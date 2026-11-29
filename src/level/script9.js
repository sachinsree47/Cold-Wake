// script9.js - Part 9, "The Flare" (chapter 5, the last; docs/story.md): the beats, every number, every word. Plain
// data: the level (Level9Flare.js) reads it, the tests read it.
//
// THE STORY OF THE PART (the owner's turn of 29 Nov 2026: Part 8 is out; chapter 4 ends with Ward and Tom lowered away
// in the last lifeboat, the parrot aboard). First light among the ice. The boat has fetched up in the night against
// a shelf of an iceberg. Scraped along the ice at the waterline beside her is red hull paint: the dark shape is the
// iceberg that sank the ship. The boat's locker: a flare pistol and two cartridges. Ward loads with numb fingers and
// fires from the boat: the sky goes red, nothing answers. A faint thudding: engines, beyond the berg's shoulder, where
// nobody down in the boat will ever be seen. Ward climbs the wall of ice (both hands and both feet, each placed in
// turn), loads the last cartridge on the top and puts it where the helicopter's crew will see it. The searchlight swings
// round. A crewman comes down on the wire for Tom first, hand to hand; then the ladder for Ward, and at the top a hand.
// In the cabin: the half message from the wireless room was heard; Tom has the last word. The last card, the title,
// the credits, the totals for the whole game.
//
// THE CONTROLS (the outline's keys replaced: "not the same few keys everywhere"; the mouse is the hand):
//   the locker  hold the button and push the mouse UP: lift the lid
//   loading     three movements, each in its own time: pull DOWN (break it open), drag the cartridge into the breech,
//               flick UP (snap it shut). Too slow with a numb hand, or let go short of the breech: it drops
//   aiming      the mouse moves the arm; the sight wavers with the cold; hold SHIFT to steady it; click to fire
//   the wall    hold the button and pull the mouse DOWN: a hand up and a foot up, each in turn. Let go halfway: it
//               slips. At the lip: push the mouse UP to heave over
//   the ladder  hold the button where the swinging rung will pass: the hand closes on it. Then pull DOWN, again and
//               again; when it lurches hold SHIFT
//   the hand    push the mouse UP as the ring closes

/** The beats, in order (debug.skipTo takes these). The score follows them (game.audio.setContext: beat, phase). */
export const BEATS9 = [
  'dawn', // in the boat against the ice at first light; the paint: "That's her paint. ...It's the ice."
  'locker', // the boat's locker; the pistol
  'load1', // the first cartridge, with numb fingers
  'climb', // up the wall of ice from the gunwale, the loaded pistol in the belt              (checkpoint 'climb')
  'fire1', // on the top: the first flare, straight up: nothing answers
  'thud', // the engines, out over the sea                                                  (checkpoint 'shelf')
  'load2', // on the top: the last cartridge
  'fire2', // the helicopter searching: the flare where its crew will see it
  'seen', // the searchlight swings round; it comes in over the boat
  'tom', // the crewman down on the wire for Tom: hand to hand, up together
  'ladder', // the ladder for Ward: the catch, the climb
  'hand', // "Give me your hand!"
  'lifted', // over the sill; the message; Tom's last word; the last card; the credits; the totals
];

export const CHECKPOINTS9 = ['climb', 'shelf'];

/** Phases. PLAYING: the clock runs, the cold drains, Ward can be hurt. */
export const PHASES9 = ['intro', 'rise', 'locker', 'take', 'load', 'drop', 'aim', 'flare', 'thud', 'step', 'climb', 'over', 'track', 'missed', 'seen', 'tom', 'move', 'catch', 'caught', 'ladder', 'reach', 'clasp', 'lifted', 'credits', 'complete', 'dead'];

/**
 * The cold: a night in an open boat. It starts at `start` and drains over `seconds` for a full meter while the player
 * acts; empty, it takes `drain` health a second. A first-time player is in play about 150-200 s.
 */
export const COLD9 = { start: 0.7, seconds: 600, drain: 2.5, low: 0.2, slipCold: 0.01 };

/**
 * The wall. From standing on the gunwale (feet `gunwale` over the sea, at the boat's height there) Ward climbs `holds`
 * hauls of `rise` m to the lip. A haul: the button held and the mouse pulled down `strokePx` px; in it the low hand goes
 * up first, then the body, then the low foot: each placed in turn. Let go past `slipAt` and before the end: a slip.
 * At the lip: push the mouse up `heavePx` px.
 */
export const CLIMB9 = { holds: 4, strokePx: 110, slipAt: 0.25, slipHurt: 4, heavePx: 120, keyStroke: 0.34 };

/** The locker lid: the button held and the mouse pushed up `px` px opens it. */
export const LOCKER9 = { px: 150 };

/**
 * Loading. 'break' (pull down `breakPx`), 'seat' (drag the cartridge to the breech on screen and let go there: past
 * 1 - `seatR` of the way), 'snap' (push up `snapPx` within `snapIn` s). Each step within `limit` s or it drops.
 */
export const LOAD9 = { breakPx: 100, seatR: 0.35, snapPx: 90, snapIn: 0.7, limit: 7, dropFor: 2.2 };

/** Aiming (degrees): `perPx` a pixel; the waver `wobble0` warm .. `wobble` cold, times `steady` with Shift. */
export const AIM9 = { perPx: 0.22, wobble0: 1.2, wobble: 4.5, steady: 0.25, minPitch: 76, yawTol: 35, pitchMin: 76, pitchMax: 90, lowerMax: -15 };

/**
 * The search: the helicopter flies a line at `range` m, `height` m up, `speed`, from bearing `from` to `to` (degrees,
 * as the figure's heading: 0 = +Z, 90 = +X), and gives up after `seconds` s. A flare wide of it: it flies on `missWait`
 * s later.
 */
export const SEARCH9 = { range: 620, height: 55, from: 140, to: 30, seconds: 50, missWait: 5 };

/** The ladder: its length, the swing of its bottom, the catch, the climb, the lurches. */
export const LADDER9 = { length: 8.0, swing: 1.1, period: 3.2, catchPx: 60, catchM: 0.55, strokePx: 90, lurchEvery: 6.5, warn: 1.4, lurch: 1.3, slip: 2, slipHurt: 6 };

/** The hand: the gap closes every `period` s (the machine rocking); the lunge counts within `window` s of it. */
export const HAND9 = { period: 2.6, window: 0.45, lungePx: 70, missHurt: 3 };

/** Tom's rescue: the hover over the boat (door `doorUp` m over her boards), the wire's speed. */
export const TOM9 = { doorUp: 9, down: 3.5, up: 4 };

// ---------------------------------------------------------------------------------------------- the words
export const CREW9 = { speaker: 'The crewman', role: 'man' };
export const TOM_VOICE = { speaker: 'Tom', role: 'child' };

export const LINES9 = {
  firstLight: 'First light.',
  paint: "That's her paint.",
  ice: "...It's the ice.",
  tomHit: 'Is that what hit us?',
  manGone: "She's gone. She just... went under. All those people.",
  womanWhat: 'What are we going to do?',
  manNobody: "Nobody's coming. Not out here. Not in time.",
  locker: "There's a flare pistol in every boat! In the locker!",
  fingers: "My fingers... I can't feel them.",
  drop: 'No-- pick it up.',
  somebody: 'Come on. Somebody.',
  tomNobody: "Nobody's coming. Are they?",
  engines: 'Engines...',
  tomWhere: 'Where?',
  behind: "Behind the ice. They'll never see it from down here.",
  oneLeft: 'One left.',
  stay: 'Stay in the boat, Tom. I have to get up high.',
  tomGo: "Don't be long.",
  there: 'There. There!',
  missed: 'No... no, come back!',
  boyFirst: 'Boy first! Give me your hand, son.',
  goOn: "Go on, Tom. I'm right behind you.",
  hold: 'Hold on...',
  hand: 'Give me your hand!',
  gotYou: 'Got you. Got you.',
  message: 'We got half a message at two this morning. Your position, near enough. The other boats were picked up an hour ago.',
  tomBoat: '...Can we keep the boat?',
  last: 'At first light, {full} and Tom were lifted from the ice.',
};

export const OBJECTIVES9 = {
  locker: 'Open the locker',
  load: 'Load the flare pistol',
  fire: 'Fire it into the sky',
  climb: 'Climb the ice',
  signal: 'Put the flare where they will see it',
  ladder: 'Catch the ladder',
  climbL: 'Climb',
  hand: 'Take the hand',
};

export const HINTS9 = {
  climb: 'Hold the mouse button and pull the mouse DOWN: a hand up, then a foot. Let go only when the foot is up',
  heave: 'At the top: hold the button and push the mouse UP: over the lip',
  locker: 'Hold the button and push the mouse UP: lift the lid',
  break: 'Hold the button and pull the mouse DOWN: break it open',
  seat: 'Hold the button on the cartridge and drag it into the breech',
  snap: 'Hold the button and flick the mouse UP: snap it shut',
  aim: 'Push the mouse UP until the arm is straight overhead. Hold SHIFT: steady it. Click: fire',
  track: 'Listen: turn to face the engines (move the mouse sideways), the arm straight up, SHIFT to steady, click: fire',
  catch: 'Hold the button where the rung will swing past: the hand closes on it',
  climbL: 'Hold the button and pull the mouse DOWN: up the rungs',
  lurch: 'It lurches: HOLD SHIFT',
  hand: 'Push the mouse UP as the ring closes: reach',
};

export const GAME_OVER9 = {
  title: 'Lost on the ice',
  cold: 'Help came too late.',
  missed: 'The helicopter flew on.',
  hurt: 'Help came too late.',
};

/** The credits after the title (cards, in order): the cast is the story's; the last card is the team (at their asking). */
export const CREDITS9 = [
  { kicker: 'A game made entirely in code', title: 'Every ship, sea, face and sound', subtitle: 'built from nothing, in the browser' },
  { kicker: 'With', title: '{full}', subtitle: 'as Ward' },
  { kicker: 'And', title: 'Tom and Hale', subtitle: 'the crewman, and Admiral the parrot' },
  { kicker: 'The S.S. Meridian', title: 'Port Halden, winter 1958', subtitle: 'a story that never happened' },
  { kicker: 'Made by team', title: 'Brainy Fools', subtitle: 'Kishan Jai Soorya N · Sachin Madhumitha Sree D · Sangamithra S S' },
];
