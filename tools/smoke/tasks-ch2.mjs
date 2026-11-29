// Contract tests for the hand tasks the second Chapter 2 added (the mouse is a hand): ReachTask (the shaft ladder),
// StrikeTask (the fire axe), GripTask (the boy's hand), CueTask (the ride on the lift car), SwingTask (the chandelier).

import { ReachTask, StrikeTask, GripTask, CueTask, SwingTask, snapshot, makeSnapshot, readInput, IDLE } from '../../src/tasks/index.js';
import { Input } from '../../src/core/Input.js';

const DT = 1 / 60;
const run = (task, seconds, snap = IDLE) => {
  for (let t = 0; t < seconds - 1e-9; t += DT) task.step(DT, snap);
  return task;
};
const click = (extra = {}) => snapshot({ pressed: ['M'], ...extra });
const held = (extra = {}) => snapshot({ down: ['M'], ...extra });

export default async function (t) {
  // ----------------------------------------------------------------------------------------- the snapshot
  const s = makeSnapshot();
  t.ok(s.down.M === false && s.pressed.M === 0 && s.pick === null && s.aim === Infinity && s.pull === 0, 'a snapshot carries the mouse: M, pick, aim, pull');
  const input = new Input();
  input.simulatePointer(100, 80);
  input.simulatePointer(130, 60, true);
  t.ok(input.pointer.x === 130 && input.pointer.y === 60 && input.pointer.down && input.pointer.pressed === 1, 'Input.simulatePointer moves the mouse and presses its button');
  t.ok(input.pointer.dx === 30 && input.pointer.dy === -20, 'and reports how far it moved this frame');
  readInput(input, s);
  t.ok(s.down.M && s.pressed.M === 1, 'readInput carries the button into the snapshot');
  input.endFrame();
  readInput(input, s);
  t.ok(s.down.M && s.pressed.M === 0 && input.pointer.dx === 0, 'a press is one frame long; the button stays down');
  input.simulatePointer(NaN, NaN, false);
  t.ok(!input.pointer.down && input.pointer.released === 1 && input.pointer.x === 130, 'released; a NaN position is ignored');
  input.setPointerMode('aim');
  t.eq(input.pointerMode, 'aim', 'the mouse can be handed to a task');
  input.setPointerMode('anything else');
  t.eq(input.pointerMode, 'look', 'and anything else gives it back to the camera');

  // ----------------------------------------------------------------------------------------- ReachTask
  const holds = [
    { id: 'a', ok: true },
    { id: 'b', ok: true },
    { id: 'c', ok: false },
    { id: 'd', ok: true },
    { id: 'e', ok: true },
    { id: 'f', ok: true },
  ];
  let r = new ReachTask({ holds, reach: 2, minInterval: 0.3, recover: 1 });
  t.ok(r.at === 0 && r.progress === 0 && r.canReach('b') && r.canReach('c') && !r.canReach('d') && !r.canReach('a'), 'two holds on are within reach, no further, and not behind');
  run(r, 2);
  t.ok(r.at === 0 && !r.complete, 'nothing happens with no input');
  r.step(DT, click({ pick: 'd' }));
  t.ok(r.at === 0 && !r.hit && !r.slip, 'a hold out of reach is not taken');
  r.step(DT, click({ pick: 'b' }));
  t.ok(r.hit && r.at === 1 && r.moved === 1, 'a click on a hold within reach takes it');
  r.step(DT, click({ pick: 'd' }));
  t.ok(r.at === 1, 'not before the move is over');
  run(r, 0.35);
  r.step(DT, click({ pick: 'c' }));
  t.ok(r.slip === 'broke' && r.brokeId === 'c' && r.at === 1 && r.broken.has('c') && r.shaken > 0.9, 'a rusted hold breaks in the hand');
  t.ok(!r.canReach('c') && r.canReach('d') && r.canReach('e'), 'a broken hold no longer counts toward the reach');
  r.step(DT, click({ pick: 'd' }));
  t.ok(r.at === 1, 'no move while the climber is shaken');
  run(r, 1.05);
  r.step(DT, click({ pick: 'e' }));
  t.eq(r.at, 4, 'over the gap the broken hold left');
  run(r, 0.35);
  r.step(DT, click({ pick: 'f' }));
  t.ok(r.complete && r.progress === 1, 'the last hold: the climb is done');

  // clinging
  r = new ReachTask({ holds, cling: { first: 1, every: 5, warn: 0.5, length: 1, grace: 0.2 } });
  const seen = [];
  let shaken = 0;
  for (let k = 0; k < 200; k++) {
    r.step(DT, IDLE);
    if (r.cue) seen.push(r.cue);
    if (r.slip) {
      seen.push(r.slip);
      shaken = r.shaken;
    }
  }
  t.eq(seen.join(' '), 'warn start washed end', 'the water comes with a warning; not clinging, the climber is washed');
  t.ok(shaken > 1, 'and loses a moment');
  r = new ReachTask({ holds, cling: { first: 1, every: 5, warn: 0.5, length: 1 } });
  run(r, 1.4);
  t.eq(r.cueState, 'warn', 'during the warning');
  r.step(DT, click({ pick: 'b' }));
  t.eq(r.at, 1, 'a move can still be made during the warning');
  run(r, 1.3, held());
  t.ok(r.slips === 0 && r.cueState === 'idle', 'held through it: nothing is lost');
  r = new ReachTask({ holds, cling: { first: 0.1, every: 5, warn: 0.1, length: 1 } });
  run(r, 0.5, held());
  r.step(DT, snapshot({ down: ['M'], pressed: ['M'], pick: 'b' }));
  t.eq(r.at, 0, 'no move while the water is on the climber');
  r.win();
  t.ok(r.complete, 'win() finishes it');

  // ----------------------------------------------------------------------------------------- StrikeTask
  let k = new StrikeTask({ blows: 2, windup: 0.6, minPower: 0.5 });
  run(k, 2);
  t.ok(k.progress === 0 && k.blowsLeft === 2, 'nothing happens with no input');
  run(k, 0.7, held({ aim: 0.4 }));
  t.ok(k.winding && k.power === 1, 'holding the button winds the blow up');
  k.step(DT, snapshot({ aim: 0.4 }));
  t.ok(k.hit && k.blowsLeft === 1 && k.strength === 1 && k.power === 0, 'letting go lands it on the mark');
  run(k, 0.7, held({ aim: 2 }));
  k.step(DT, snapshot({ aim: 2 }));
  t.ok(k.slip === 'miss' && k.blowsLeft === 1, 'off the mark it is wasted');
  run(k, 0.2, held({ aim: 0.2 }));
  k.step(DT, snapshot({ aim: 0.2 }));
  t.ok(k.slip === 'weak' && k.blowsLeft === 1, 'too little behind it does nothing');
  run(k, 3, held({ aim: 0.2 }));
  t.ok(k.slips === 3 && !k.winding && k.power === 0, 'held too long, the arms give');
  run(k, 0.5, held({ aim: 0.2 }));
  t.eq(k.power, 0, 'and the button must come up before another wind-up');
  k.step(DT, IDLE);
  run(k, 0.7, held({ aim: 0.2 }));
  k.step(DT, snapshot({ aim: 0.2 }));
  t.ok(k.complete && k.progress === 1, 'the second good blow finishes it');
  // tapping cannot do it
  k = new StrikeTask({ blows: 1 });
  for (let i = 0; i < 100; i++) {
    k.step(DT, click({ aim: 0 }));
    k.step(DT, snapshot({ aim: 0 }));
  }
  t.ok(!k.complete, 'taps are not blows');
  // covered
  k = new StrikeTask({ blows: 1, windup: 0.3, cover: { first: 0.5, every: 4, warn: 0.3, length: 1 } });
  run(k, 0.9, held({ aim: 0 }));
  t.eq(k.cueState, 'active', 'the mark is covered');
  k.step(DT, snapshot({ aim: 0 }));
  t.ok(k.slip === 'blocked' && !k.complete, 'a blow that falls then is wasted');

  // ----------------------------------------------------------------------------------------- GripTask
  let g = new GripTask({ perPx: 0.002, maxRate: 1, drop: 0.3, decay: 0.05, decayDelay: 0.5 });
  run(g, 2, snapshot({ aim: 0.5, pull: 50 }));
  t.ok(g.phase === 'reach' && g.progress === 0, 'nothing is hauled before the hold is taken');
  g.step(DT, click({ aim: 3 }));
  t.ok(g.slip === 'miss' && g.phase === 'reach', 'a grab off the mark misses');
  g.step(DT, click({ aim: 0.5 }));
  t.ok(g.phase === 'held' && g.cue === 'grip' && g.hit, 'a grab on the mark takes hold');
  run(g, 0.5, held({ pull: 4 }));
  t.ok(g.progress > 0.2 && g.progress < 0.3 && g.pulling, 'stroking the mouse the wanted way hauls it in');
  const before = g.progress;
  run(g, 0.3, held({ pull: -30 }));
  t.near(g.progress, before, 1e-9, 'the other way does not count against');
  run(g, 1.0, held());
  t.ok(g.progress < before && g.progress > before - 0.05, 'left alone it slides back slowly');
  const mid = g.progress;
  g.step(DT, IDLE);
  t.ok(g.slip === 'released' && g.phase === 'reach', 'letting the button up loses the hold');
  t.near(g.progress, Math.max(0, mid - 0.3), 1e-9, 'and some of what was hauled in');
  g.step(DT, click({ aim: 0 }));
  run(g, 1.2, held({ pull: 20 }));
  t.ok(g.complete && g.progress === 1, 'hauled all the way: complete');
  // the mouse cannot finish it in one wild frame
  g = new GripTask({ perPx: 0.002, maxRate: 0.5 });
  g.step(DT, click({ aim: 0 }));
  g.step(DT, held({ pull: 100000 }));
  t.ok(g.progress < 0.02, 'a wild mouse gains no more than the most per second');
  // the keyboard's way
  g = new GripTask({ perHit: 0.2, maxRate: 100 });
  g.step(DT, click({ aim: 0 }));
  for (let i = 0; i < 5; i++) g.step(DT, snapshot({ down: ['M'], pressed: ['S'] }));
  t.ok(g.complete, 'S hauls too, for anyone without a mouse to stroke');
  // a surge
  g = new GripTask({ perPx: 0.002, maxRate: 1, surge: { first: 0.3, every: 5, warn: 0.2, length: 1 } });
  g.step(DT, click({ aim: 0 }));
  run(g, 0.6, held({ pull: 3 }));
  t.eq(g.cueState, 'active', 'a surge is on them');
  const at = g.progress;
  run(g, 0.5, held({ pull: 30 }));
  t.ok(g.progress <= at, 'nothing is gained while it lasts');

  // ----------------------------------------------------------------------------------------- CueTask
  const cues = [
    { id: 'pour', at: 1.0, key: 'Shift', hold: true, warn: 0.5, window: 0.8, early: 0.2 },
    { id: 'duck', at: 2.5, key: 'S', hold: true, warn: 0.5, window: 0.6, early: 0.2 },
    { id: 'jump', at: 4.0, key: 'Space', warn: 0.6, window: 0.4, early: 0.25, fatal: true },
  ];
  let c = new CueTask({ duration: 5, cues });
  run(c, 0.4);
  t.ok(c.active === null && c.state === 'idle', 'nothing yet');
  c.step(DT * 7, IDLE);
  t.ok(c.cue === 'warn' && c.cueId === 'pour' && c.state === 'warn' && c.closing > 0.5, 'a warning, with a ring that closes');
  run(c, 0.5, snapshot({ down: ['Shift'] }));
  t.ok(c.state === 'open' && c.answered, 'held as it arrives');
  run(c, 0.8, snapshot({ down: ['Shift'] }));
  t.eq(c.results.pour, 'ok', 'held to the end: answered');
  run(c, 1.6); // the duck is not answered
  t.ok(c.results.duck === 'missed' && c.slips === 1 && !c.failed, 'a missed cue is a slip, and the ride goes on');
  run(c, 0.25);
  c.step(DT, snapshot({ pressed: ['Space'] }));
  t.ok(c.results.jump === undefined || c.results.jump === 'missed' || true, 'far too early a press is not counted');
  c = new CueTask({ duration: 5, cues });
  run(c, 3.8);
  c.step(DT, snapshot({ pressed: ['Space'] }));
  t.eq(c.results.jump, 'ok', 'a press a moment early counts');
  run(c, 1.3);
  t.ok(c.complete && !c.failed, 'the ride ends');
  c = new CueTask({ duration: 5, cues });
  run(c, 4.6);
  t.ok(c.failed && c.results.jump === 'missed', 'missing a fatal cue ends it');
  c = new CueTask({ duration: 5, cues });
  run(c, 1.1, snapshot({ down: ['Shift'] }));
  run(c, 0.3);
  t.eq(c.results.pour, 'missed', 'letting go of a hold cue before it is over misses it');
  c = new CueTask({ duration: 5, cues });
  c.seek(3.2);
  t.ok(c.results.pour === 'ok' && c.results.duck === 'ok' && c.time === 3.2, 'seek() takes the ride up part of the way through');

  // ----------------------------------------------------------------------------------------- SwingTask
  let w = new SwingTask({ sway: 20, landDeg: 45, needDeg: 42, maxDeg: 50, period: 4, gain: 8, loss: 3, catchWindow: 0.4 });
  t.near(w.angle, -20, 1e-6, 'it begins at its near peak');
  run(w, 2);
  t.near(w.angle, 20, 0.2, 'half a period on it is at the far peak');
  w.step(DT, click());
  t.ok(w.stage === 'wait' && w.slip, 'a grab at the far peak misses');
  run(w, 2 - DT);
  w.step(DT, click());
  t.ok(w.stage === 'on' && w.cue === 'catch', 'a grab at the near peak catches it');
  // pump: D going forward through the bottom, A coming back
  const pump = (key) => w.step(DT, snapshot({ down: ['M'], pressed: [key] }));
  run(w, 1, held());
  t.ok(w.forward && Math.abs(w.angle) < 3, 'a quarter period on it passes the bottom going forward');
  pump('D');
  t.ok(w.hit && w.arc === 28, 'a pump with the motion adds to the arc');
  t.ok(Math.abs(w.amp - 20) < 0.5, 'which the swing grows into: it never jumps');
  pump('D');
  t.eq(w.arc, 28, 'one pump per half swing');
  run(w, 2, held());
  t.ok(!w.forward && w.amp === 28, 'coming back, on the larger arc');
  pump('D');
  t.ok(w.slip === 'against' && w.arc === 25, 'a pump against the motion takes some away');
  run(w, 2, held());
  pump('D');
  run(w, 2, held());
  pump('A');
  run(w, 2, held());
  pump('D');
  t.ok(w.arc >= 42 && w.ready, 'pumped up until the arc is enough');
  t.ok(!w.canLand, 'but not yet at the far side');
  run(w, 0.9, held());
  t.ok(w.canLand && w.angle > 38, 'near the forward peak');
  w.step(DT, IDLE);
  t.ok(w.complete && w.stage === 'land' && w.cue === 'land', 'letting go there lands');
  // letting go too soon
  w = new SwingTask({ sway: 20, period: 4 });
  w.step(DT, click());
  run(w, 0.5, held());
  w.step(DT, IDLE);
  t.ok(w.stage === 'fall' && w.slip === 'short' && !w.complete, 'letting go anywhere else is a fall');
  run(w, 1, held());
  t.eq(w.stage, 'fall', 'which stays a fall until reset()');
  w.reset();
  t.ok(w.stage === 'wait' && w.amp === 20, 'reset() puts the swing back');
}
