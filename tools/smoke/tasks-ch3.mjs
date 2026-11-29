// Contract tests for the task rules chapter 3 added: MorseTask (the wireless key) and SprayTask (the fire hose).

import { MorseTask, MORSE, SprayTask, snapshot, toMorse, IDLE } from '../../src/tasks/index.js';

const DT = 1 / 60;

/** Hold `key` for `seconds`, then let go for one frame. */
function press(task, seconds, key = 'F') {
  const down = snapshot({ down: [key] });
  const first = snapshot({ pressed: [key] });
  task.step(DT, first);
  for (let t = DT; t < seconds; t += DT) task.step(DT, down);
  task.step(DT, IDLE);
  return task;
}
const dot = (task) => press(task, 0.08);
const dash = (task) => press(task, 0.4);
const rest = (task, seconds = 0.2) => {
  for (let t = 0; t < seconds; t += DT) task.step(DT, IDLE);
};

export default async function (t) {
  // ------------------------------------------------------------------------------------------------ Morse
  t.eq(toMorse('SOS').groups.join(' '), '... --- ...', 'SOS is three dots, three dashes, three dots');
  t.eq(toMorse('48N42W').groups.join(' '), '....- ---.. -. ....- ..--- .--', 'the position, figure by figure');
  t.ok(Object.keys(MORSE).length === 36 && Object.values(MORSE).every((m) => /^[.-]{1,5}$/.test(m)), 'the table has the 26 letters and the 10 figures');

  let m = new MorseTask({ groups: ['...', '---', '...'], names: ['S', 'O', 'S'] });
  t.ok(m.group === 0 && m.index === 0 && m.expected === '.' && m.name === 'S' && m.progress === 0, 'it begins at the first mark of the first group');
  rest(m, 2);
  t.ok(m.progress === 0 && !m.complete, 'nothing happens with no input');
  dot(m);
  t.ok(m.hit && m.mark === '.' && m.index === 1, 'a short press is a dot');
  dot(m);
  dot(m);
  t.ok(m.group === 1 && m.index === 0 && m.cue === 'group' && m.name === 'O' && m.expected === '-', 'three dots: S is out, O is next');
  t.near(m.progress, 3 / 9, 1e-9, 'a third of the marks are sent');
  dash(m);
  t.ok(m.hit && m.mark === '-' && m.index === 1, 'a long press is a dash');
  dot(m); // wrong: a dot where a dash is wanted
  t.ok(m.slip === 'wrong' && m.mark === '.' && m.index === 0 && m.group === 1, 'a dot for a dash: the group starts again');
  t.near(m.progress, 3 / 9, 1e-9, 'and the meter falls back to the start of the group');
  dash(m);
  dash(m);
  dash(m);
  t.ok(m.group === 2 && m.slips === 1, 'the group sent again: on to the last S');
  // the key held far too long is no mark
  press(m, 1.7);
  t.ok(m.slips === 2 && m.index === 0, 'leaning on the key is nothing, and a slip');
  dot(m);
  dot(m);
  t.ok(!m.complete, 'not done before the last mark');
  dot(m);
  t.ok(m.complete && m.progress === 1, 'SOS is out: the task is complete');
  const hits = m.hits;
  dot(m);
  t.eq(m.hits, hits, 'nothing more is counted afterwards');

  // one key pressed over and over cannot send a message that has both marks in it
  m = new MorseTask({ groups: ['.-'] });
  for (let i = 0; i < 30; i++) dot(m);
  t.ok(!m.complete, 'tapping alone never sends a dash');
  for (let i = 0; i < 30; i++) dash(m);
  t.ok(!m.complete, 'holding alone never sends a dot');

  // a press and release inside one frame is a dot
  m = new MorseTask({ groups: ['..'] });
  m.step(DT, { down: { ...IDLE.down }, pressed: { ...IDLE.pressed, F: 1 } });
  t.ok(m.index === 1 && m.mark === '.', 'a press too short to see held is still a dot');

  // the shock: the group starts again and the key must come up before it counts
  m = new MorseTask({ groups: ['--', '.'] });
  dash(m);
  const down = snapshot({ down: ['F'] });
  m.step(DT, snapshot({ pressed: ['F'] }));
  m.step(DT, down);
  m.shock();
  t.ok(m.slip === 'shock' && m.index === 0 && m.group === 0, 'a shock: the group is begun again');
  for (let k = 0; k < 40; k++) m.step(DT, down);
  m.step(DT, IDLE);
  t.ok(m.index === 0 && !m.mark, 'the press that took the shock sends nothing');
  dash(m);
  dash(m);
  t.ok(m.group === 1, 'then it counts again');
  m.skipTo(0);
  t.ok(m.group === 0 && m.index === 0, 'skipTo goes back to a group');
  dash(m);
  t.ok(m.index === 1, 'and the key counts at once');
  m.lock();
  for (let k = 0; k < 30; k++) m.step(DT, down);
  m.step(DT, IDLE);
  t.ok(m.index === 1 && !m.mark, 'lock(): a press already under way sends nothing');
  dash(m);
  t.ok(m.group === 1, 'the next one does');
  m.win();
  t.ok(m.complete, 'win() finishes it');

  // ------------------------------------------------------------------------------------------------ spray
  let s = new SprayTask({ path: [[0, 0]], dwell: 5, travel: 1, start: { x: 0, y: -0.8 }, sway: 0, swayHeld: 0, fill: 0.5, drain: 0.1, radius: 0.2 });
  for (let i = 0; i < 120; i++) s.step(DT, IDLE);
  t.ok(s.progress === 0 && !s.onTarget && !s.complete, 'off the target with no input: nothing');
  const up = snapshot({ down: ['W'] });
  let n = 0;
  while (!s.onTarget && n++ < 200) s.step(DT, up);
  t.ok(s.onTarget && s.y > -0.3, `W swings the stream up onto the fire (after ${n} frames)`);
  const p0 = s.progress;
  for (let i = 0; i < 30; i++) s.step(DT, IDLE);
  t.ok(s.progress > p0 + 0.2, 'held on the target the meter fills');
  const left = snapshot({ down: ['A'] });
  for (let i = 0; i < 60; i++) s.step(DT, left);
  t.ok(!s.onTarget && s.x < -0.5, 'A swings it off to the left');
  const p1 = s.progress;
  for (let i = 0; i < 60; i++) s.step(DT, IDLE);
  t.ok(s.progress < p1 && s.progress > 0, 'off the target some of it is lost');
  t.ok(s.keys().some((k) => k.key === 'D' && k.state === 'next'), 'the strip says which way the fire is');
  const right = snapshot({ down: ['D'] });
  n = 0;
  while (!s.complete && n++ < 2000) s.step(DT, s.onTarget ? IDLE : right);
  t.ok(s.complete && s.progress === 1, 'back on it and held: the fire is down');

  // the target wanders, and bracing steadies the stream
  s = new SprayTask({ path: [[-0.5, 0], [0.5, 0]], dwell: 1, travel: 1 });
  const x0 = s.target.x;
  for (let i = 0; i < 100; i++) s.step(DT, IDLE);
  t.ok(Math.abs(s.target.x - x0) > 0.3, 'the heart of the fire moves about');
  let free = 0;
  let held = 0;
  s = new SprayTask({ sway: 0.25, swayHeld: 0.03 });
  for (let i = 0; i < 240; i++) {
    s.step(DT, IDLE);
    free = Math.max(free, Math.hypot(s.sx - s.x, s.sy - s.y));
  }
  const brace = snapshot({ down: ['Shift'] });
  for (let i = 0; i < 120; i++) s.step(DT, brace);
  for (let i = 0; i < 240; i++) {
    s.step(DT, brace);
    held = Math.max(held, Math.hypot(s.sx - s.x, s.sy - s.y));
  }
  t.ok(held < free * 0.4 && s.steadied, `Shift braces against the kick (sway ${free.toFixed(2)} free, ${held.toFixed(2)} braced)`);
  // the same input gives the same result
  const a = new SprayTask();
  const b = new SprayTask();
  for (let i = 0; i < 300; i++) {
    a.step(DT, i % 3 ? up : IDLE);
    b.step(DT, i % 3 ? up : IDLE);
  }
  t.ok(a.sx === b.sx && a.sy === b.sy && a.progress === b.progress, 'no randomness: the same input, the same motion');
}
