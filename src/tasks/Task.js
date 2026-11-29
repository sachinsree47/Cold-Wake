// =====================================================================================================
// Task - the shared base of the task rules in src/tasks/, and the input snapshot they read.
//
// A task is a small set of rules for one physical job (force a door, haul a rope, load a flare gun), on the
// pattern of the old level/MashChallenge.js: PLAIN STATE, no rendering. Nothing in this folder touches three.js,
// the DOM or the audio; the level feeds a task one input snapshot per frame and shows what it reports.
//
// INPUT SNAPSHOT (plain data; one per frame)
//   { down: { A, D, W, S, F, Shift, Space }, pressed: { A, D, W, S, F, Shift, Space } }
//   down[k]     boolean: the key is held now
//   pressed[k]  number: presses of the key this frame
//   Inside a task each key is one part of the body: A = left arm, D = right arm, W = push up or forward,
//   S = pull down or back, Shift = brace / steady / hold on, Space = jump, F = the hands.
//   readInput(game.input, snap) fills a snapshot from the game's Input (the arrow keys count as W A S D).
//   snapshot({ down: ['F'], pressed: ['S'] }) builds one by hand (tests, autopilots).
//   THE MOUSE (the hand tasks of Part 3 on: ReachTask, StrikeTask, GripTask, SwingTask). A snapshot also carries
//     down.M / pressed.M     the LEFT mouse button (M is not in TASK_KEYS: it has no keyboard action)
//     pick      id | null    what the cursor is on (the LEVEL works this out from the picture and sets it)
//     aim       number       how far the cursor is from what it should be on, in target radii: <= 1 is on it
//     pull      number       how hard the mouse was dragged the wanted way this frame (pixels; the level's sign)
//     turn      number|null  the angle of the cursor about a thing being wound (radians; null when it has none)
//   readInput fills M and leaves pick / aim / pull / turn as the level last set them (IDLE: null, Infinity, 0, null).
//
// EVERY TASK
//   step(dt, snap) -> this        advance one frame. Frames longer than 0.25 s are treated as 0.25 s.
//   progress: 0..1                how far along (drives the prompt strip's meter)
//   complete: boolean             the job is done (stays true)
//   failed: boolean               the job is lost for good; the level restarts from its checkpoint (stays true)
//   hit: boolean                  this frame: a correct action landed
//   slip: string | null           this frame: a mistake, by kind ('wrong', 'late', 'released', 'surge' ...)
//   cue: string | null            this frame: something the player must react to began ('warn', 'beat', 'buck' ...)
//   hits, slips: number           totals since reset()
//   time: number                  seconds the task has run
//   keys() -> [{ key, state }]    what to show on the prompt strip: state 'next' (press now), 'hold' (keep held),
//                                 'idle' (part of the task, not wanted right now) or 'forbidden' (do not press)
//   reset()                       back to the start
//   win()                         finish at once (levels' debug.winTask(): automated playthroughs must not depend
//                                 on fast fingers)
// No task can be completed by pressing one key repeatedly, and none completes with no input.
// =====================================================================================================

export const TASK_KEYS = ['A', 'D', 'W', 'S', 'F', 'Shift', 'Space'];

/** Which Input action each task key reads. */
export const KEY_ACTIONS = { A: 'left', D: 'right', W: 'forward', S: 'back', F: 'interact', Shift: 'brace', Space: 'jump' };

export const MAX_TASK_DT = 0.25;

export function makeSnapshot() {
  const down = {};
  const pressed = {};
  for (const k of TASK_KEYS) {
    down[k] = false;
    pressed[k] = 0;
  }
  down.M = false;
  pressed.M = 0;
  return { down, pressed, pick: null, aim: Infinity, pull: 0, turn: null };
}

/** Fill a snapshot from the game's Input (core/Input.js). Allocation-free when `snap` is reused. */
export function readInput(input, snap = makeSnapshot()) {
  for (const k of TASK_KEYS) {
    const action = KEY_ACTIONS[k];
    snap.down[k] = !!input && input.isDown(action);
    snap.pressed[k] = input ? input.pressCount(action) : 0;
  }
  const p = input && input.enabled !== false ? input.pointer : null;
  snap.down.M = !!p && p.down;
  snap.pressed.M = p ? p.pressed : 0;
  return snap;
}

/**
 * Build a snapshot by hand: snapshot({ down: ['F'], pressed: ['S'] }). A pressed key also counts as down.
 * 'M' is the left mouse button; pick / aim / pull are the mouse's analogue values (see the header).
 */
export function snapshot({ down = [], pressed = [], pick = null, aim = Infinity, pull = 0, turn = null } = {}) {
  const snap = makeSnapshot();
  for (const k of down) snap.down[k] = true;
  for (const k of pressed) {
    snap.pressed[k] = (snap.pressed[k] || 0) + 1;
    snap.down[k] = true;
  }
  snap.pick = pick;
  snap.aim = aim;
  snap.pull = pull;
  snap.turn = turn;
  return snap;
}

export const IDLE = Object.freeze(makeSnapshot());

export class Task {
  constructor() {
    this.progress = 0;
    this.complete = false;
    this.failed = false;
    this.hit = false;
    this.slip = null;
    this.cue = null;
    this.hits = 0;
    this.slips = 0;
    this.time = 0;
  }

  reset() {
    this.progress = 0;
    this.complete = false;
    this.failed = false;
    this.hit = false;
    this.slip = null;
    this.cue = null;
    this.hits = 0;
    this.slips = 0;
    this.time = 0;
  }

  /** First line of every step(): clears the per-frame events and returns the usable dt (0 once finished). */
  _begin(dt) {
    this.hit = false;
    this.slip = null;
    this.cue = null;
    if (this.complete || this.failed) return 0;
    const h = dt > 0 ? Math.min(dt, MAX_TASK_DT) : 0;
    this.time += h;
    return h;
  }

  _hit() {
    this.hit = true;
    this.hits++;
  }

  _slip(kind = 'slip') {
    this.slip = kind;
    this.slips++;
  }

  _finish() {
    this.progress = 1;
    this.complete = true;
  }

  win() {
    if (this.failed) return;
    this._finish();
  }

  keys() {
    return [];
  }
}
