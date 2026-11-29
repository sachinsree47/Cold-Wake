// Contract tests for the task rules in src/tasks/ (brief 5.7). For every class: it completes with correct input,
// slips on wrong input, never completes with no input, cannot be won with one key, and survives a 0.25 s frame.

import {
  Task, TASK_KEYS, KEY_ACTIONS, IDLE, snapshot, readInput, makeSnapshot,
  HoldTapTask, AlternateTask, SequenceTask, RhythmTask, HoldReplyTask, AimTask, TimedGrabTask,
} from '../../src/tasks/index.js'; // prettier-ignore
import { Input } from '../../src/core/Input.js';

const DT = 1 / 60;
const S = snapshot;

/** Run a task with no key touched for `seconds`. */
function idle(task, seconds, extra) {
  for (let t = 0; t < seconds; t += DT) task.step(DT, IDLE, extra);
  return task;
}

/** Hold some keys for `seconds`. */
function hold(task, keys, seconds, extra) {
  const snap = S({ down: keys });
  for (let t = 0; t < seconds; t += DT) task.step(DT, snap, extra);
  return task;
}

/** One press of `key` (with `down` keys held), then a short gap. */
function press(task, key, down = [], gap = 0.1, extra) {
  task.step(DT, S({ down, pressed: Array.isArray(key) ? key : [key] }), extra);
  const events = { hit: task.hit, slip: task.slip, cue: task.cue, stageUp: task.stageUp || 0 };
  const snap = S({ down });
  for (let t = 0; t < gap; t += DT) {
    task.step(DT, snap, extra);
    if (task.cue) events.cue = task.cue;
  }
  return events;
}

/** `far`: what to pass as the third step() argument (TimedGrabTask's distance: a target out of reach). */
function common(t, name, make, far) {
  // never completes with no input
  let task = make();
  idle(task, 30, far);
  t.ok(!task.complete, `${name}: never completes with no input`);
  t.ok(task.progress >= 0 && task.progress <= 1 && Number.isFinite(task.progress), `${name}: progress stays within 0..1 (${task.progress})`);
  // one key pressed over and over never wins
  for (const key of TASK_KEYS) {
    task = make();
    for (let i = 0; i < 300 && !task.failed; i++) press(task, key, [], 0.12, far);
    t.ok(!task.complete, `${name}: pressing ${key} repeatedly never wins`);
  }
  // survives very long frames
  task = make();
  t.noThrow(() => {
    for (let i = 0; i < 40; i++) task.step(0.25, i % 2 ? IDLE : S({ pressed: ['A'] }), far);
    task.step(5, IDLE, far);
    task.step(NaN, IDLE, far);
    task.step(-1, IDLE, far);
  }, `${name}: survives 0.25 s frames and bad frame times`);
  t.ok(Number.isFinite(task.progress) && Number.isFinite(task.time), `${name}: state stays finite after long frames`);
  // the shared members
  task = make();
  t.ok(task instanceof Task, `${name}: is a Task`);
  for (const m of ['step', 'reset', 'win', 'keys']) t.ok(typeof task[m] === 'function', `${name}: ${m}() exists`);
  const keys = task.keys();
  t.ok(Array.isArray(keys) && keys.length > 0 && keys.every((k) => TASK_KEYS.includes(k.key) && ['next', 'hold', 'idle', 'forbidden'].includes(k.state)), `${name}: keys() lists task keys with a valid state`);
  task.win();
  t.ok(task.complete && task.progress === 1, `${name}: win() finishes it (for automated playthroughs)`);
  const time = task.time;
  task.step(DT, S({ pressed: ['A', 'D', 'W', 'S', 'F'] }));
  t.ok(task.complete && !task.hit && !task.slip && task.time === time, `${name}: nothing happens after completion`);
  task.reset();
  t.ok(!task.complete && !task.failed && task.progress === 0 && task.time === 0 && task.hits === 0 && task.slips === 0, `${name}: reset() starts again`);
}

export default async function (t) {
  // ---- the input snapshot
  t.eq(TASK_KEYS.join(), 'A,D,W,S,F,Shift,Space', 'the task keys');
  const input = new Input();
  input.simulate('KeyA', true);
  input.simulate('ShiftLeft', true);
  input.simulate('KeyF', true);
  input.simulate('KeyF', false);
  input.simulate('ArrowUp', true);
  const snap = readInput(input, makeSnapshot());
  t.ok(snap.down.A && snap.down.Shift && snap.down.W && !snap.down.D && !snap.down.F, 'readInput: held keys (the arrow keys count as W A S D)');
  t.ok(snap.pressed.A === 1 && snap.pressed.F === 1 && snap.pressed.D === 0, 'readInput: presses this frame');
  for (const k of TASK_KEYS) t.ok(input.bindings[KEY_ACTIONS[k]], `task key ${k} maps to a bound action`);
  t.ok(S({ pressed: ['S'] }).down.S, 'a pressed key also counts as down');

  // ---- HoldTapTask (the wardrobe: hold F, tap S three times)
  common(t, 'HoldTapTask', () => new HoldTapTask());
  let task = new HoldTapTask({ hold: 'F', tap: 'S', taps: 3 });
  t.ok(press(task, 'S', ['F']).hit && task.count === 1, 'HoldTapTask: a tap while holding counts');
  press(task, 'S', ['F']);
  t.near(task.progress, 2 / 3, 1e-9, 'HoldTapTask: progress follows the count');
  task.step(DT, IDLE);
  t.ok(task.slip === 'released' && task.count === 0 && task.progress === 0, 'HoldTapTask: letting go of the held key resets the pulls');
  press(task, 'S', []);
  t.eq(task.count, 0, 'HoldTapTask: a tap without holding does nothing');
  for (let i = 0; i < 3; i++) press(task, 'S', ['F']);
  t.ok(task.complete, 'HoldTapTask: three taps while holding complete it');
  task = new HoldTapTask();
  task.step(DT, S({ down: ['F'], pressed: ['S'] }));
  task.step(DT, S({ down: ['F'], pressed: ['S'] }));
  t.eq(task.count, 1, 'HoldTapTask: two taps a frame apart are one (key bounce)');

  // ---- AlternateTask (the door: alternate arms, a kick, both together, and hold on at a surge)
  common(t, 'AlternateTask', () => new AlternateTask());
  common(t, 'AlternateTask (door)', () => new AlternateTask({ stages: [{ until: 0.34 }, { until: 0.67, pattern: ['A', 'D', 'W'] }, { until: 1, pattern: ['A', 'D', 'W'], finish: ['A', 'D'] }], cue: {} }));
  task = new AlternateTask({ perHit: 0.1 });
  t.eq(task.expected, 'A', 'AlternateTask: starts on the first key');
  t.ok(press(task, 'A').hit && task.expected === 'D', 'AlternateTask: a correct press advances to the other key');
  let e = press(task, 'A');
  t.ok(e.slip === 'wrong' && !e.hit && Math.abs(task.progress - 0.1) < 1e-9, 'AlternateTask: the same key twice is a slip with no progress');
  for (let i = 0; i < 30 && !task.complete; i++) press(task, task.expected);
  t.ok(task.complete && task.hits === 10, `AlternateTask: alternating completes it (${task.hits} hits)`);
  // stages and the finish
  const door = () => new AlternateTask({ perHit: 0.06, stages: [{ until: 0.34, pattern: ['A', 'D'] }, { until: 0.67, pattern: ['A', 'D', 'W'] }, { until: 1, pattern: ['A', 'D', 'W'], finish: ['A', 'D'] }] });
  task = door();
  t.eq(task.stages, 3, 'AlternateTask: three stages');
  const ups = [];
  const used = new Set();
  for (let i = 0; i < 200 && !task.finishing; i++) {
    used.add(task.expected);
    const ev = press(task, task.expected);
    if (ev.stageUp) ups.push(ev.stageUp);
  }
  t.eq(ups.join(), '1,2', 'AlternateTask: stageUp reports each stage as it is passed');
  t.ok(used.has('W'), 'AlternateTask: the later stages add the kick (W)');
  t.ok(task.finishing && task.progress === 1 && !task.complete, 'AlternateTask: a full meter waits for the finishing move');
  t.eq(task.keys().filter((k) => k.state === 'next').map((k) => k.key).sort().join(), 'A,D', 'AlternateTask: the strip asks for both finish keys');
  press(task, 'A');
  press(task, 'A');
  t.ok(!task.complete, 'AlternateTask: one arm alone does not finish');
  idle(task, 0.5);
  task.step(DT, S({ pressed: ['A', 'D'] }));
  t.ok(task.complete && task.stageUp === 3, 'AlternateTask: both finish keys together complete it');
  task = door();
  for (let i = 0; i < 200 && !task.finishing; i++) press(task, task.expected);
  task.step(DT, S({ pressed: ['A'] }));
  task.step(DT, S({ down: ['A'], pressed: ['D'] }));
  t.ok(task.complete, 'AlternateTask: the finish keys may land a frame apart');
  // progress never falls below a stage passed
  task = new AlternateTask({ perHit: 0.06, decay: 0.5, decayDelay: 0.1, stages: [{ until: 0.34 }, { until: 1 }] });
  for (let i = 0; i < 8; i++) press(task, task.expected, [], 0.05);
  t.ok(task.stage === 1 && task.progress > 0.34, 'AlternateTask: past the first stage');
  idle(task, 5);
  t.near(task.progress, 0.34, 1e-9, 'AlternateTask: decay stops at the stage already passed');
  // a key that must be held
  task = new AlternateTask({ hold: 'W', perHit: 0.1 });
  press(task, 'A');
  t.eq(task.hits, 0, 'AlternateTask: presses do not count without the held key');
  press(task, 'A', ['W']);
  press(task, 'D', ['W']);
  t.eq(task.hits, 2, 'AlternateTask: they count while it is held');
  t.eq(task.keys()[0].state, 'hold', 'AlternateTask: the strip shows the held key');
  // surge cues
  const surge = () => new AlternateTask({ perHit: 0.05, stages: [{ until: 0.3 }, { until: 1 }], cue: { key: 'Shift', first: 2, every: 4, warn: 0.6, length: 1.2, grace: 0.25, penalty: 0.12 } });
  task = surge();
  for (let i = 0; i < 9; i++) press(task, task.expected, [], 0.1);
  t.eq(task.cueState, null, 'AlternateTask: no cue yet a second in');
  let warned = false;
  while (task.time < 1.5) {
    task.step(DT, IDLE);
    if (task.cue === 'warn') warned = true;
  }
  t.ok(warned && task.cueState === 'warn', 'AlternateTask: a surge is announced ahead');
  while (task.cueState !== 'active' && task.time < 5) task.step(DT, IDLE);
  t.eq(task.cueState, 'active', 'AlternateTask: the surge arrives');
  t.eq(task.expected, null, 'AlternateTask: no key is wanted during a surge');
  t.ok(task.keys().some((k) => k.key === 'Shift' && k.state === 'hold') && task.keys().some((k) => k.state === 'forbidden'), 'AlternateTask: the strip says hold Shift and forbids the arms');
  const before = task.progress;
  hold(task, ['Shift'], 0.4);
  e = press(task, 'A', ['Shift']);
  t.ok(e.slip === 'surge' && Math.abs(before - task.progress - 0.12) < 1e-9, `AlternateTask: barging during a surge throws back 0.12 (${before.toFixed(2)} -> ${task.progress.toFixed(2)})`);
  press(task, 'D', ['Shift']);
  t.near(task.progress, before - 0.12, 1e-9, 'AlternateTask: only one penalty per surge');
  while (task.cueState === 'active') task.step(DT, S({ down: ['Shift'] }));
  t.ok(press(task, task.expected).hit, 'AlternateTask: the work goes on after the surge');
  task = surge();
  for (let i = 0; i < 7; i++) press(task, task.expected, [], 0.05); // 0.35: past the first stage (floor 0.3)
  while (task.cueState !== 'active') task.step(DT, IDLE);
  hold(task, [], 0.3);
  press(task, 'A');
  t.near(task.progress, 0.3, 1e-9, 'AlternateTask: a surge never throws back below the stage passed');
  task = surge();
  while (task.cueState !== 'active') task.step(DT, IDLE);
  hold(task, ['Shift'], 2);
  t.eq(task.slips, 0, 'AlternateTask: holding on through a surge costs nothing');
  task = new AlternateTask({ cue: { first: 1, every: 5, length: 1, mustHold: true, penalty: 0.1 } });
  for (let i = 0; i < 4; i++) press(task, task.expected, [], 0.05);
  const p0 = task.progress;
  while (task.cueState !== 'active') task.step(DT, IDLE);
  idle(task, 0.6);
  t.ok(task.slips === 1 && task.progress < p0, 'AlternateTask: with mustHold, not holding on is itself a slip');

  // ---- SequenceTask (S, F, W: the fire door and the flare gun)
  common(t, 'SequenceTask', () => new SequenceTask());
  task = new SequenceTask({ keys: ['S', 'F', 'W'], window: 1 });
  t.eq(task.expected, 'S', 'SequenceTask: starts on the first key');
  press(task, 'S', [], 0.3);
  press(task, 'F', [], 0.3);
  t.near(task.progress, 2 / 3, 1e-9, 'SequenceTask: progress follows the keys in');
  press(task, 'W', [], 0.1);
  t.ok(task.complete && task.restarts === 0, 'SequenceTask: the keys in order, in time, complete it');
  task = new SequenceTask();
  press(task, 'S', [], 0.2);
  e = press(task, 'W', [], 0.1);
  t.ok(e.slip === 'wrong' && task.index === 0 && task.restarts === 1, 'SequenceTask: a wrong key restarts the sequence');
  press(task, 'S', [], 0.2);
  idle(task, 1.2);
  t.ok(task.index === 0 && task.restarts === 2, 'SequenceTask: a late key restarts the sequence');
  idle(task, 5);
  t.eq(task.restarts, 2, 'SequenceTask: waiting before the first key costs nothing');
  press(task, 'S', [], 0.2);
  press(task, 'S', ['Shift'], 0.05);
  t.eq(task.index, 0, 'SequenceTask: the first key twice is a wrong key');
  press(task, 'S', [], 0.2);
  task.step(DT, S({ down: ['Shift'], pressed: ['Shift'] }));
  t.eq(task.index, 1, 'SequenceTask: Shift neither advances nor breaks it');
  t.ok(task.remaining < 1 && task.remaining > 0.5, 'SequenceTask: remaining counts the window down');

  // ---- RhythmTask (the rope: hold F, press S on each "Heave!")
  common(t, 'RhythmTask', () => new RhythmTask());
  const rope = () => new RhythmTask({ key: 'S', hold: 'F', beats: 4, interval: 1.0, window: 0.25, lead: 1.0 });
  const until = (task, time, down) => {
    const snap = S({ down });
    let cues = 0;
    while (task.time < time - 1e-9) {
      task.step(Math.min(DT, time - task.time), snap);
      if (task.cue === 'beat') cues++;
    }
    return cues;
  };
  task = rope();
  t.eq(until(task, 0.99, ['F']), 0, 'RhythmTask: no shout before the first beat');
  t.eq(until(task, 1.05, ['F']), 1, 'RhythmTask: the first beat raises a cue');
  task.step(DT, S({ down: ['F'], pressed: ['S'] }));
  t.ok(task.hit && task.count === 1, 'RhythmTask: a press just after the beat counts');
  for (const at of [1.85, 3.1, 4.0]) {
    until(task, at, ['F']);
    task.step(DT, S({ down: ['F'], pressed: ['S'] }));
  }
  t.ok(task.complete && task.count === 4, 'RhythmTask: four beats in a row complete it (early, late and on time all within a quarter second)');
  task = rope();
  until(task, 1.0, ['F']);
  task.step(DT, S({ down: ['F'], pressed: ['S'] }));
  until(task, 1.5, ['F']);
  task.step(DT, S({ down: ['F'], pressed: ['S'] }));
  t.ok(task.slip === 'offbeat' && task.count === 0, 'RhythmTask: a press off the beat restarts the count');
  until(task, 2.0, ['F']);
  task.step(DT, S({ down: ['F'], pressed: ['S'] }));
  t.eq(task.count, 1, 'RhythmTask: the count starts again on the next beat');
  until(task, 3.5, ['F']);
  t.ok(task.count === 0 && task.slips === 2, 'RhythmTask: letting a beat go by restarts the count');
  until(task, 4.0, ['F']);
  task.step(DT, S({ down: ['F'], pressed: ['S'] }));
  task.step(DT, S({ down: ['F'], pressed: ['S'] }));
  t.eq(task.count, 0, 'RhythmTask: two presses for one beat is off the beat');
  until(task, 5.0, ['F']);
  task.step(DT, S({ down: ['F'], pressed: ['S'] }));
  task.step(DT, IDLE);
  t.ok(task.slip === 'released' && task.count === 0, 'RhythmTask: letting go of the grip restarts the count');
  until(task, 6.0, []);
  task.step(DT, S({ pressed: ['S'] }));
  t.eq(task.count, 0, 'RhythmTask: a press without the grip does nothing');

  // ---- HoldReplyTask (the door: hold Shift, answer each buck with W, bolts with A and D, never F)
  common(t, 'HoldReplyTask', () => new HoldReplyTask());
  const doorHold = (extra = {}) => new HoldReplyTask({ hold: 'Shift', reply: 'W', window: 0.5, first: 1, every: 2, duration: 8, extras: ['A', 'D'], ...extra });
  task = doorHold();
  let bucks = 0;
  let slips = 0;
  while (!task.complete && !task.failed && task.time < 20) {
    task.step(DT, S({ down: ['Shift'], pressed: task.pending ? ['W'] : [] }));
    if (task.cue === 'buck') bucks++;
    if (task.slip) slips++;
  }
  t.ok(task.complete && !task.failed && bucks === 4 && slips === 0, `HoldReplyTask: holding and answering every buck completes it (${bucks} bucks)`);
  t.near(task.integrity, 1, 1e-9, 'HoldReplyTask: the door stays shut');
  task = doorHold();
  hold(task, ['Shift'], 1.7);
  t.ok(task.slips === 1 && Math.abs(task.integrity - 0.75) < 0.02, `HoldReplyTask: a late answer costs integrity (${task.integrity.toFixed(2)})`);
  task = doorHold();
  hold(task, ['Shift'], 0.6);
  idle(task, 0.5);
  t.ok(task.slips >= 1 && task.integrity < 0.8, 'HoldReplyTask: letting go lets the door start to open');
  idle(task, 3);
  t.ok(task.failed && !task.complete && task.integrity === 0, 'HoldReplyTask: letting go for long loses it');
  task = doorHold({ forbidden: 'F' });
  hold(task, ['Shift'], 0.5);
  task.step(DT, S({ down: ['Shift'], pressed: ['F'] }));
  t.ok(task.failed && task.slip === 'forbidden', 'HoldReplyTask: pressing the forbidden key loses it at once');
  task = doorHold();
  task.forbidden = null;
  hold(task, ['Shift'], 0.5);
  task.step(DT, S({ down: ['Shift'], pressed: ['F'] }));
  t.ok(!task.failed, 'HoldReplyTask: F is harmless until it is forbidden');
  task.forbidden = 'F';
  t.ok(task.keys().some((k) => k.key === 'F' && k.state === 'forbidden'), 'HoldReplyTask: the strip shows the forbidden key');
  task = doorHold();
  hold(task, ['Shift'], 0.5);
  task.step(DT, S({ down: ['Shift'], pressed: ['A'] }));
  t.eq(task.extrasDone.size, 0, 'HoldReplyTask: a bolt cannot be slid before a good shove');
  while (!task.pending) task.step(DT, S({ down: ['Shift'] }));
  task.step(DT, S({ down: ['Shift'], pressed: ['W'] }));
  task.step(DT, S({ down: ['Shift'], pressed: ['A'] }));
  t.ok(task.extra === 'A' && task.extrasDone.has('A'), 'HoldReplyTask: after a good shove A slides a bolt');
  task.step(DT, S({ down: ['Shift'], pressed: ['A'] }));
  t.ok(task.extra === null && task.extrasDone.size === 1, 'HoldReplyTask: each bolt only once');

  // ---- AimTask (the flares)
  common(t, 'AimTask', () => new AimTask());
  task = new AimTask({ target: { minY: 0.3 }, start: { x: 0, y: -0.5 } });
  task.step(DT, S({ down: ['Shift'], pressed: ['F'] }));
  t.ok(task.slip === 'miss' && !task.complete && !task.failed, 'AimTask: firing below the horizon is a miss');
  hold(task, ['Shift', 'W'], 3);
  t.ok(task.onTarget && task.y > 0.3, 'AimTask: W raises the barrel until the sight clears the horizon');
  task.step(DT, S({ down: ['Shift'], pressed: ['F'] }));
  t.ok(task.complete && task.hit, 'AimTask: the trigger counts while the sight is on target');
  // the sway: Shift steadies it
  const spread = (down) => {
    const a = new AimTask({ start: { x: 0, y: 0 } });
    let max = 0;
    hold(a, down, 1.5);
    for (let i = 0; i < 400; i++) {
      a.step(DT, S({ down }));
      max = Math.max(max, Math.hypot(a.sx - a.x, a.sy - a.y));
    }
    return max;
  };
  const free = spread([]);
  const steady = spread(['Shift']);
  t.ok(free > 0.12 && steady < 0.06 && steady < free / 3, `AimTask: holding Shift steadies the sight (${free.toFixed(3)} free, ${steady.toFixed(3)} held)`);
  task = new AimTask({ start: { x: 0, y: 0 } });
  hold(task, ['Shift'], 2);
  const calm = Math.hypot(task.sx - task.x, task.sy - task.y);
  let wild = 0;
  for (let i = 0; i < 120; i++) {
    task.step(DT, IDLE);
    wild = Math.max(wild, Math.hypot(task.sx - task.x, task.sy - task.y));
  }
  t.ok(wild > calm * 2.5, 'AimTask: releasing Shift lets the sight swing out');
  // a moving target and the last cartridge
  task = new AimTask({ target: { x: 0.5, y: 0.4, r: 0.12 }, start: { x: 0, y: 0 }, shots: 1 });
  task.setTarget(-0.4, 0.2);
  for (let i = 0; i < 600 && !task.onTarget; i++) task.step(DT, S({ down: ['Shift', task.x > -0.4 ? 'A' : 'D', task.y < 0.2 ? 'W' : 'S'] }));
  t.ok(task.onTarget, 'AimTask: A, D, W and S track a moved target');
  task = new AimTask({ target: { x: 0.9, y: 0.9, r: 0.05 }, shots: 1 });
  task.step(DT, S({ pressed: ['F'] }));
  t.ok(task.failed && !task.complete && task.shotsLeft === 0, 'AimTask: missing with the last cartridge loses it');
  const a1 = new AimTask();
  const a2 = new AimTask();
  hold(a1, ['W'], 1.3);
  hold(a2, ['W'], 1.3);
  t.ok(a1.sx === a2.sx && a1.sy === a2.sy, 'AimTask: the sway is deterministic');

  // ---- TimedGrabTask (wreckage, rail, ladder, the hand)
  // (a grab is one well-timed press by nature: what stops key-mashing is that every miss costs the player in the
  // level and locks the grab out for a moment, which the checks below cover)
  common(t, 'TimedGrabTask', () => new TimedGrabTask({ reach: 1 }), 3);
  task = new TimedGrabTask({ keys: ['F'], reach: 1 });
  for (let i = 0; i < 40; i++) press(task, 'F', [], 0.05, 3);
  t.ok(task.slips >= 4 && task.slips <= 8, `TimedGrabTask: mashing while out of reach is a miss each time the lock-out ends (${task.slips} misses in 2.7 s)`);
  task = new TimedGrabTask({ keys: ['F'], reach: 1 });
  task.step(DT, S({ pressed: ['F'] }), 3);
  t.ok(task.slip === 'miss' && !task.complete && !task.inReach, 'TimedGrabTask: a grab out of reach is a miss');
  task.step(DT, S({ pressed: ['F'] }), 0.5);
  t.ok(!task.complete, 'TimedGrabTask: a grab straight after a miss is ignored (cooldown)');
  idle(task, 0.5, 0.5);
  t.ok(task.inReach && task.keys()[0].state === 'next', 'TimedGrabTask: the strip lights up when the target is in reach');
  task.step(DT, S({ pressed: ['F'] }), 0.5);
  t.ok(task.complete && task.hit, 'TimedGrabTask: a grab within reach completes it');
  task = new TimedGrabTask({ keys: ['W', 'F'], reach: 1 });
  task.step(DT, S({ pressed: ['F'] }), 0.2);
  t.ok(!task.complete && !task.slip, 'TimedGrabTask: one of two keys alone waits for the other');
  idle(task, 0.5, 0.2);
  task.step(DT, S({ pressed: ['W'] }), 0.2);
  t.ok(!task.complete, 'TimedGrabTask: keys half a second apart are not together');
  idle(task, 0.5, 0.2);
  task.step(DT, S({ pressed: ['W'] }), 0.2);
  task.step(DT, S({ down: ['W'], pressed: ['F'] }), 0.2);
  t.ok(task.complete, 'TimedGrabTask: W and F together make the lunge');
  task = new TimedGrabTask({ reach: 1 });
  task.step(DT, S({ pressed: ['F'] }));
  t.ok(task.slip === 'miss', 'TimedGrabTask: with no distance given the target is out of reach');
}
