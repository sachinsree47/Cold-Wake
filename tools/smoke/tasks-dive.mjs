// Contract tests for what the second Chapter 3 added: FuseTask (the fuse board), TurnTask (the aerial wire made
// fast), GripTask.loose() (a hold torn away), the Morse key on the mouse button, and level/Diver.js (the swimmer).

import * as THREE from 'three';
import { FuseTask, TurnTask, GripTask, MorseTask, toMorse, snapshot, IDLE } from '../../src/tasks/index.js';
import { Diver } from '../../src/level/Diver.js';

// (the swim is out of Part 5 since 28 Nov 2026; the swimmer is kept for Part 8, with the tuning it was built to)
const SWIM = { thrust: 2.7, lift: 2.2, turn: 4, drag: 1.9, buoyancy: 0.5, maxSpeed: 1.55 };

const DT = 1 / 60;
const run = (task, seconds, snap = IDLE) => {
  for (let t = 0; t < seconds - 1e-9; t += DT) task.step(DT, snap);
  return task;
};
const click = (extra = {}) => snapshot({ pressed: ['M'], ...extra });
const held = (extra = {}) => snapshot({ down: ['M'], ...extra });

export default async function (t) {
  // ----------------------------------------------------------------------------------------- FuseTask
  let f = new FuseTask({ need: [3, 7, 11], count: 12, back: 1, minInterval: 0.2, stay: [9] });
  run(f, 3);
  t.ok(!f.complete && f.done === 0 && f.pulled.size === 0, 'the board does nothing by itself');
  f.step(DT, click({ pick: null }));
  f.step(DT, click({ pick: 13 }));
  f.step(DT, click({ pick: 0 }));
  f.step(DT, click({ pick: 'x' }));
  t.ok(f.pulled.size === 0 && !f.hit && !f.slip, 'a click on nothing, or on a switch that is not there, throws nothing');
  f.step(DT, click({ pick: 3 }));
  t.ok(f.hit && f.thrown === 3 && f.done === 1 && f.pulled.has(3) && Math.abs(f.progress - 1 / 3) < 1e-9, 'a needed switch is thrown and stays');
  f.step(DT, click({ pick: 7 }));
  t.ok(f.thrown === null && f.done === 1, 'not two switches in one movement');
  run(f, 0.25);
  f.step(DT, click({ pick: 3 }));
  t.ok(f.thrown === null && f.done === 1, 'a thrown switch is not thrown again');
  run(f, 0.25);
  f.step(DT, click({ pick: 5 }));
  t.ok(f.slip === 'wrong' && f.thrown === 5 && f.pulled.has(5) && f.wrong.has(5) && f.done === 1, 'a wrong one is a slip, and is down for the moment');
  let sprung = null;
  for (let i = 0; i < 90 && sprung === null; i++) {
    f.step(DT, IDLE);
    if (f.sprung !== null) sprung = { id: f.sprung, cue: f.cue, t: f.time };
  }
  t.ok(sprung && sprung.id === 5 && sprung.cue === 'back' && !f.pulled.has(5), 'and springs back after a second');
  f.step(DT, click({ pick: 9 }));
  t.ok(f.slip === 'wrong' && f.pulled.has(9), 'the gramophone is a wrong one too');
  run(f, 3);
  t.ok(f.pulled.has(9) && f.wrong.has(9), '...but it stays down: what it started goes on');
  f.step(DT, click({ pick: 7 }));
  run(f, 0.25);
  t.ok(!f.complete && f.done === 2, 'two of three is not done');
  f.step(DT, click({ pick: 11 }));
  t.ok(f.complete && f.done === 3 && f.progress === 1, 'the third finishes the job');
  f.step(DT, click({ pick: 1 }));
  t.ok(f.thrown === null && !f.pulled.has(1), 'nothing more is thrown once it is done');
  f.reset();
  t.ok(!f.complete && f.done === 0 && f.pulled.size === 0 && f.wrong.size === 0, 'reset() puts every switch back');
  f.win();
  t.ok(f.complete && f.pulled.has(3) && f.pulled.has(7) && f.pulled.has(11), 'win() throws the needed three');
  t.eq(f.keys()[0].key, 'Mouse', 'the fuse board is worked with the mouse');

  // ----------------------------------------------------------------------------------------- TurnTask
  const circle = (task, turns, seconds, dir = 1, down = true) => {
    const n = Math.round(seconds / DT);
    for (let i = 1; i <= n; i++) task.step(DT, snapshot({ down: down ? ['M'] : [], turn: (dir * turns * Math.PI * 2 * i) / n }));
    return task;
  };
  let w = new TurnTask({ turns: 3, slack: 0.2, maxRate: 2 });
  run(w, 2);
  t.ok(w.wound === 0 && !w.complete, 'nothing winds itself');
  circle(w, 2, 2, 1, false);
  t.ok(w.wound === 0, 'going round with the button up winds nothing');
  w.step(DT, held({ turn: 0 }));
  circle(w, 1.02, 1);
  t.ok(Math.abs(w.wound - 1.02) < 0.03 && w.hits === 1 && Math.abs(w.progress - 1.02 / 3) < 0.02, 'one circle with the button held is one turn');
  w.step(DT, snapshot({ turn: 0 }));
  t.eq(w.slip, 'slack', 'letting the button up is a slip');
  run(w, 1, snapshot({ turn: 0 }));
  t.ok(w.wound < 0.87 && w.wound > 0.72, 'and what was wound slackens slowly');
  w = new TurnTask({ turns: 3, slack: 0.2, maxRate: 2 });
  w.step(DT, held({ turn: 0 }));
  circle(w, 1, 1);
  circle(w, 1, 1, -1);
  t.ok(Math.abs(w.wound) < 0.08, 'going back the other way unwinds it');
  w = new TurnTask({ turns: 3, slack: 0.2, maxRate: 2 });
  w.step(DT, held({ turn: 0 }));
  circle(w, 10, 0.5);
  t.ok(w.wound <= 1.05 && !w.complete, 'a wild circle counts for no more than the fastest hand could wind');
  w = new TurnTask({ turns: 3, slack: 0.2, maxRate: 2 });
  w.step(DT, held({ turn: 0 }));
  circle(w, 3.1, 3.2, -1);
  t.ok(w.complete && w.progress === 1 && w.hits >= 3, 'three turns either way round make it fast');
  w = new TurnTask({ turns: 2 });
  w.step(DT, held({ turn: null }));
  w.step(DT, held({ turn: NaN }));
  w.step(DT, held({ turn: 1 }));
  t.ok(w.wound === 0 && !w.turning, 'no angle (the cursor on the post itself) winds nothing, and the first angle is only a start');
  t.eq(w.keys()[0].state, 'hold', 'the wire is wound with the button held');

  // ----------------------------------------------------------------------------------------- GripTask.loose
  const g = new GripTask({ perPx: 0.002, perHit: 0.05, maxRate: 2, decay: 0, drop: 0.2 });
  g.loose('torn');
  t.ok(g.phase === 'reach' && !g.slip, 'nothing to tear away before a hold is taken');
  g.step(DT, click({ aim: 0.5 }));
  t.eq(g.phase, 'held', 'hold taken');
  for (let i = 0; i < 30; i++) g.step(DT, held({ aim: 0, pull: 10 }));
  const before = g.progress;
  t.ok(before > 0.5, 'hauled in some way');
  g.loose('torn');
  t.ok(g.phase === 'reach' && g.slip === 'torn' && Math.abs(g.progress - (before - 0.2)) < 1e-9 && g.slips === 1, 'loose(): the hold is torn away, with a slip of that kind, and some of the gain goes');
  g.step(DT, held({ aim: 0, pull: 10 }));
  t.ok(g.phase === 'reach' && g.slip === null, 'the button still down does not take it again: it must be pressed afresh');
  g.step(DT, click({ aim: 0.5 }));
  t.eq(g.phase, 'held', 'taken again');
  g.win();
  g.loose('torn');
  t.ok(g.complete && g.phase === 'held', 'nothing is torn from a finished job');

  // ----------------------------------------------------------------------------------------- Morse on the mouse
  const m = new MorseTask({ groups: toMorse('SOS').groups, key: 'M' });
  t.eq(m.keys()[0].key, 'Mouse', 'the Morse key can be the mouse button');
  const tap = (seconds) => {
    m.step(DT, click());
    run(m, seconds - DT, held());
    m.step(DT, IDLE);
    run(m, 0.12);
  };
  const dot = () => tap(0.08);
  const dash = () => tap(0.34);
  for (let i = 0; i < 3; i++) dot();
  run(m, 0.5);
  for (let i = 0; i < 3; i++) dash();
  run(m, 0.5);
  for (let i = 0; i < 3; i++) dot();
  run(m, 1.2);
  t.ok(m.complete, `SOS keyed on the mouse button is sent (progress ${m.progress.toFixed(2)})`);

  // ----------------------------------------------------------------------------------------- Diver
  // a tank 10 long, 3 wide, 2.4 high; its surface at 2.0 for x < 6 and no air beyond
  const walls = (p, r) => {
    p.x = Math.min(10 - r, Math.max(r, p.x));
    p.y = Math.min(2.4 - r, Math.max(r, p.y));
    p.z = Math.min(1.5 - r, Math.max(-1.5 + r, p.z));
  };
  const d = new Diver({ resolve: walls, tuning: SWIM });
  d.airAt = (x) => (x < 6 ? 2.0 : null);
  const swim = (seconds, keys = {}, camYaw = Math.PI / 2) => {
    for (let s = 0; s < seconds - 1e-9; s += DT) d.update(DT, keys, camYaw);
  };
  d.place(1, 1, 0, Math.PI / 2);
  t.ok(d.position.x === 1 && d.speed === 0 && d.proxy.cuts === 1 && !d.inAir, 'place() puts the swimmer there, at rest, and tells the camera of the cut');
  swim(6);
  t.ok(d.inAir && Math.abs(d.position.y - 1.8) < 1e-6, 'the lifebelt lifts: with no key held the swimmer comes up, and rides just under the surface with the face out');
  t.ok(Math.abs(d.position.x - 1) < 0.01 && Math.abs(d.position.z) < 0.01, '...straight up');
  swim(2, { down: true });
  t.ok(!d.inAir && d.position.y < 1.0, 'Shift swims down, against it');
  const y0 = d.position.y;
  swim(1, { up: true });
  t.ok(d.position.y > y0 + 0.4, 'Space swims up');
  d.place(1, 1.0, 0, Math.PI / 2);
  swim(3, { forward: true, down: true });
  t.ok(d.position.x > 3.5 && d.speed <= SWIM.maxSpeed + 1e-6 && d.speed > 0.9, `W swims away from the camera (${d.position.x.toFixed(2)} m in 3 s, ${d.speed.toFixed(2)} m/s)`);
  t.ok(d.proxy.isMoving && Math.abs(d.proxy.heading - Math.PI / 2) < 0.05 && Math.abs(d.proxy.position.y - (d.position.y - 0.95)) < 1e-9, 'the camera is given something to follow');
  d.place(3, 1.0, 0, Math.PI / 2);
  swim(2.5, { left: true });
  // camera looking along +X: its left is -Z
  t.ok(d.position.z < -0.8 && Math.abs(Math.atan2(Math.sin(d.yaw - Math.PI), Math.cos(d.yaw - Math.PI))) < 0.2, 'A swims to the camera\'s left, and the body turns that way');
  d.place(3, 1.0, 0, Math.PI / 2);
  swim(2.5, { back: true });
  t.ok(d.position.x < 1.6, 'S swims toward the camera');
  d.place(8, 1.2, 0, Math.PI / 2);
  swim(8, { up: true });
  t.ok(!d.inAir && d.surface === null && Math.abs(d.position.y - 2.1) < 0.01, 'where there is no air the swimmer comes up against the deck head and has none');
  swim(20, { forward: true });
  t.ok(d.position.x <= 9.7 + 1e-6 && d.position.x > 9.6, 'solid things stop the swimmer');
  d.place(5, 1.7, 0, Math.PI / 2);
  swim(1);
  const hx = d.position.x;
  d.hold('haulUnder');
  swim(2, { forward: true, up: true, down: true });
  t.ok(d.held && d.position.x === hx && d.speed === 0, 'held by the level, the swimmer does not move');
  d.hold(null);
  swim(1, { forward: true });
  t.ok(!d.held && d.position.x > hx + 0.2, 'and swims again when let go');
  d.update(0, { forward: true });
  d.update(NaN, { forward: true });
  t.ok(Number.isFinite(d.position.x) && Number.isFinite(d.yaw), 'a frame of no length changes nothing');
  t.ok(d.position instanceof THREE.Vector3 && d.velocity instanceof THREE.Vector3, 'position and velocity are vectors');
}
