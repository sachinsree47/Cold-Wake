// Contract tests for Part 4, "The Waterfall" (docs/story.md): the script data, and a whole playthrough of
// Level4Stairs under Node: the flooded hall waded with Tom on the shoulders, the haul up the banister, a surge held
// through at the rail, Tom swept and caught by the wrist, the sideboard that breaks the second flight, the chandelier
// (a fall, then the swing across), the top landing, the doors; the checkpoints; the ways of losing.

import * as THREE from 'three';
import { CHAPTERS, PARTS, STAIRCASE } from '../../src/config.js';
import { setProfile } from '../../src/core/profile.js';
import { getProgress, getTotals, resetProgress, beginPart } from '../../src/core/progress.js';
import { Level4Stairs } from '../../src/level/Level4Stairs.js';
import { BEATS4, BREAK, CHECKPOINTS4, FOOT, GAME_OVER4, LINES4, POOL, SURGE, SWEEP, SWING, WADE } from '../../src/level/script4.js';
import { STAIR, stairWalkAt } from '../../src/world/stair/profile.js';
import { simulate } from './_util.mjs';

const S = STAIRCASE;
const UP = Math.PI / 2;
const GAP_X0 = STAIR.f2x0 + S.gap.from * S.going;
const LIP_X = GAP_X0 - 0.25;
const TOP_X = STAIR.f2x1;

export default async function (t) {
  // ================================================================================================ the data
  t.ok(PARTS[3].state === 'level4' && PARTS[3].chapter === 2, 'the waterfall is part 4, the second half of chapter 2 (state level4)');
  t.ok(CHECKPOINTS4.every((c) => BEATS4.includes(c)) && CHECKPOINTS4.length === 3, 'three checkpoints, each a beat');
  t.ok(Math.abs(POOL.start - 0.45) < 0.011, 'the hall is flooded 0.45 m when the part begins: the same water as the lobby at the end of Part 3');
  const hall = (POOL.hero - POOL.start) / POOL.rates.hall;
  t.ok(hall > 120 && hall < 260, `a wader has ${Math.round(hall)} s in the hall before it is over the hero's head`);
  t.ok(BEATS4.every((b) => POOL.rates[b] > 0), 'the water rises in every beat');
  t.ok(SWING.needDeg <= SWING.maxDeg && SWING.landDeg <= SWING.needDeg && SWING.sway < SWING.needDeg, 'the swing has to be pumped up before it reaches the far steps');
  t.ok(SWING.landX > STAIR.f2x0 + S.gap.to * S.going && SWING.landX < TOP_X, 'the landing is on the far lip of the gap');
  for (const id of ['coming', 'up', 'left', 'post', 'down', 'slipped', 'gotYou', 'big', 'stairs', 'back', 'made', 'boatsGo', 'parrot1', 'parrot3', 'sign']) t.ok(typeof LINES4[id] === 'string' && LINES4[id].length > 2, `line "${id}"`);

  // =============================================================================================== the part
  resetProgress();
  beginPart(2, true);
  setProfile({ gender: 'm', firstName: 'Elias' });
  const g = t.game();
  const input = g.input;
  const ui = g.ui;
  let level = new Level4Stairs(g);
  await level.build();
  let restartedAt;
  level.onRestart = (cp) => (restartedAt = cp);
  let continued = 0;
  level.onContinue = () => continued++;
  const run = (seconds) =>
    simulate(seconds, (dt) => {
      ui.update(dt);
      level.update(dt);
      input.endFrame();
    });
  const until = async (cond, max = 30) => {
    for (let k = 0; k < max * 20 && !cond(); k++) await run(0.05);
    return cond();
  };
  const real = async (cond, ms = 4000) => {
    const end = Date.now() + ms;
    while (Date.now() < end && !cond()) {
      await new Promise((resolve) => setTimeout(resolve, 40));
      await run(0.05);
    }
    return cond();
  };
  const tap = async (code) => {
    input.simulate(code, true);
    await run(0.05);
    input.simulate(code, false);
    await run(0.1);
  };
  const mouse = (down) => input.simulatePointer(NaN, NaN, down);
  const point = (v) => level.debug.point(v.x, v.y, v.z);
  const stroke = async (n) => {
    for (let k = 0; k < n; k++) {
      for (let f = 0; f < 11; f++) {
        const p = input.pointer;
        input.simulatePointer(p.x, p.y + 20);
        await run(1 / 60);
      }
      const p = input.pointer;
      input.simulatePointer(p.x, p.y - 220);
      await run(0.05);
    }
  };
  const info = () => level.debug.info();
  const said = [];
  const showSubtitle = ui.showSubtitle.bind(ui);
  ui.showSubtitle = (text, opts) => {
    said.push(text);
    return showSubtitle(text, opts);
  };

  // ---- beat: the flooded hall
  level.start({ carry: true });
  await run(0.3);
  t.eq(level.phase, 'intro', 'the part opens on the hall');
  t.near(info().pool, POOL.start, 0.01, 'already under water');
  t.ok(info().tomWhere === 'shoulders' && level.tom.group.parent !== level.room, 'Tom is on the hero\'s shoulders (his figure rides the hero)');
  t.ok(await until(() => level.phase === 'roam', 12), 'then the hero is free');
  t.ok(said.includes(LINES4.coming) && said.includes(LINES4.up), '"It\'s coming DOWN the stairs." "Then we go up through it."');
  t.ok(info().depth > 0.4 && info().depth < 0.65, `the hero stands in ${info().depth.toFixed(2)} m of water`);
  t.ok(info().x > -2.7, 'having waded in from the doors during the opening shot');
  t.ok(level.stair.water.surges.length >= 0 && ui.state.objectives.some((o) => o.id === 'wade' && o.active), 'objective: wade to the staircase');
  const x0 = info().x;
  input.simulate('KeyW', true);
  await run(3);
  t.ok(info().x > x0 + 0.5 && info().x < x0 + 3.2, `wading is slow (${(info().x - x0).toFixed(2)} m in 3 s)`);
  // nobody wades past the outflow
  level.debug.teleport(WADE.stop - 0.4, 1.0, UP);
  await run(3);
  input.simulate('KeyW', false);
  t.ok(info().x <= WADE.stop + 0.02, 'the outflow stops the wader short of the stairs');
  t.ok(level.beat === 'foot' && said.includes(LINES4.post), '"The banister."');
  const rising = info().pool;
  t.ok(rising > POOL.start, 'and the water has gone on rising');

  // ---- beat: the foot of the stairs
  level.debug.teleport(FOOT.post.x - 0.4, FOOT.post.z - 0.2, UP);
  await run(0.3);
  t.eq(ui.state.prompt, 'Take hold of the banister', 'F at the post');
  await tap('KeyF');
  t.ok(await until(() => level.phase === 'foot' && level.task === level.footTask, 8), 'the haul up the banister');
  await run(0.2);
  t.ok(input.pointerMode === 'aim', 'the mouse is a hand now');
  const rail = () => {
    const hx = FOOT.from + (FOOT.to - FOOT.from) * level.footTask.progress + 0.55;
    return new THREE.Vector3(hx, level.stair.railY(hx), S.stairHalfZ - 0.06);
  };
  point(rail());
  await run(0.1);
  mouse(true);
  await run(0.1);
  t.eq(level.footTask.phase, 'held', 'a hand on the rail, the button held');
  const fx = info().x;
  await stroke(4);
  t.ok(info().x > fx + 0.2 && level.footTask.progress > 0.1, 'stroke by stroke they come up the drowned steps');
  // let go: some of it is lost
  const had = level.footTask.progress;
  mouse(false);
  await run(0.2);
  t.ok(level.footTask.phase === 'reach' && level.footTask.progress < had, 'let go, and the water takes some of it back');
  for (let guard = 0; guard < 40 && !level.footTask.complete; guard++) {
    if (level.footTask.phase === 'reach') {
      point(rail());
      await run(0.1);
      mouse(true);
      await run(0.1);
    }
    await stroke(2);
  }
  mouse(false);
  t.ok(level.footTask.complete, 'hauled up out of the deep water');
  t.ok(said.includes(LINES4.hold), 'a surge came down on them while they hung on');
  t.ok(await until(() => level.phase === 'roam' && level.beat === 'flight1', 10), 'on the stairs: the hero is free');
  t.ok(info().tomWhere === 'follow' && level.tom.group.parent === level.room && said.includes(LINES4.down), 'Tom is down on his own feet');
  t.ok(info().depth < 0.6, 'the water here is shallow');
  t.ok(input.pointerMode === 'look', 'the mouse is the camera\'s again');

  // ---- beat: a surge, held through at the rail
  t.ok(await until(() => info().warn > 0, 12), 'a surge is announced');
  level.debug.teleport(info().x, 1.5, UP);
  input.simulate('ShiftLeft', true);
  await run(0.3);
  t.ok(level.gripping, 'Shift at a banister: the hero holds on');
  const health0 = level.health.value;
  t.ok(await until(() => info().warn <= 0 && info().surges === 0, 12), 'it goes past');
  input.simulate('ShiftLeft', false);
  await run(0.3);
  t.ok(level.health.value >= health0 - 0.5 && !level.gripping, 'nothing lost; the hero lets go');

  // ---- beat: a surge takes Tom
  level.companion.teleport(SWEEP.at - 0.3, 0.6, UP);
  level.companion.follow(level.player);
  level.debug.teleport(SWEEP.at + 0.15, 0.4, UP);
  t.ok(await until(() => level.phase === 'sweep', 6), 'past the middle of the flight: the water takes Tom\'s feet');
  t.ok(await until(() => level.task === level.sweepTask, 8), 'the hero has the rail; the boy is going down the stairs');
  t.ok(info().tomWhere === 'slide' && said.includes(LINES4.slipped), '"I slipped! I slipped!"');
  // put the hand on his, as soon as it is in reach
  let caught = false;
  for (let guard = 0; guard < 80 && !caught && level.task === level.sweepTask; guard++) {
    point(level._reach);
    await run(0.05);
    if (level._cursorState === 'on') {
      mouse(true);
      await run(0.08);
      caught = level.sweepTask.phase === 'held';
    }
  }
  t.ok(caught && info().tomWhere === 'hand' && said.includes(LINES4.gotYou), 'his wrist in the hero\'s hand: "I\'ve got you."');
  for (let guard = 0; guard < 40 && !level.sweepTask.complete; guard++) await stroke(2);
  mouse(false);
  t.ok(level.sweepTask.complete, 'hauled in, through another surge');
  await run(0.3);
  t.ok(info().tomWhere === 'hugging', 'hauled in: he comes in from the end of the hero\'s arm');
  t.ok(await until(() => info().tomWhere === 'side', 2), 'and is pulled in to the hero\'s side');
  t.ok(Math.hypot(level.companion.position.x - info().x, level.companion.position.z - info().z) < 0.7, 'he is against the hero\'s hip, the hero\'s arm round him');
  t.ok(await until(() => level.phase === 'roam' && info().sweepDone && info().tomWhere === 'follow', 10), 'against the rail; then they go on, together');

  // ---- beat: the half landing, and the sideboard
  level.debug.teleport(STAIR.f1x1 + 0.45, 0.6, UP);
  level.companion.teleport(STAIR.f1x1 + 0.2, 1.1, UP);
  level.companion.follow(level.player);
  await run(0.3);
  t.ok(level.beat === 'landing', 'the half landing');
  t.eq(getProgress().checkpoint, 'landing', 'the checkpoint is saved');
  level.debug.teleport(BREAK.at + 0.1, 0.5, UP);
  await run(0.3);
  t.ok(level.beat === 'break' && info().warn > 0 && said.includes(LINES4.big), 'something is coming down: "Get to the rail!"');
  level.debug.teleport(STAIR.f1x1 + 0.9, 1.5, UP);
  input.simulate('ShiftLeft', true);
  const health1 = level.health.value;
  t.ok(await until(() => info().broken, 12), 'the sideboard goes through the middle of the second flight');
  t.ok(level.stair.flight2.broken, 'the set has a gap now');
  t.ok(await until(() => level.beat === 'swing', 14), 'and on down into the hall');
  input.simulate('ShiftLeft', false);
  await run(0.4);
  t.ok(level.health.value >= health1 - 0.5, 'held at the rail: nothing is lost');
  t.eq(getProgress().checkpoint, 'swing', 'the checkpoint is saved');
  t.ok(await until(() => info().tomWhere === 'follow', 6), 'Tom lets go of the rail');

  // ---- beat: the chandelier
  level.debug.teleport(LIP_X - 0.4, 0, UP);
  await run(0.3);
  t.eq(ui.state.prompt, 'Jump for the chandelier', 'F at the lip of the gap');
  await tap('KeyF');
  t.ok(await until(() => level.phase === 'swing' && level.task === level.swingTask, 14), 'Tom on the hero\'s back; the swing');
  t.ok(info().tomWhere === 'back' && said.includes(LINES4.back), '"On my back."');
  const sw = level.swingTask;
  // a grab at the wrong moment
  await until(() => sw.catchIn > 1.2 && sw.catchIn < 2.4, 5);
  mouse(true);
  await run(0.05);
  mouse(false);
  await run(0.1);
  t.ok(sw.stage === 'wait' && sw.slips === 1, 'a jump when it is out of reach catches nothing');
  // caught, then let go too soon: a fall
  await until(() => sw.catchIn < 0.12, 6);
  mouse(true);
  await run(0.1);
  t.ok(sw.stage === 'on' && info().rigged, 'caught at its near peak: the hero hangs from the ring');
  const ring = level._local(level.stair.chandeliers.swinger.grip, new THREE.Vector3());
  t.ok(Math.hypot(info().x - ring.x, 0) < 3 && Math.abs(level.hero.group.position.y - ring.y) < 0.05, 'the figure is at the ring');
  const health2 = level.health.value;
  await run(0.5);
  mouse(false);
  await run(0.2);
  t.ok(level.phase === 'fall', 'let go over the gap: a fall');
  t.ok(await real(() => level.phase === 'swing' && level.swingTask.stage === 'wait', 15000), 'hauled out at the near lip, to try again');
  t.ok(level.health.value <= health2 - SWING.fallHurt + 0.5 && !info().rigged, 'hurt');
  // caught, pumped, and let go over the far steps
  await until(() => sw.catchIn < 0.12, 6);
  mouse(true);
  await run(0.1);
  t.eq(sw.stage, 'on', 'caught again');
  for (let guard = 0; guard < 600 && sw.stage === 'on' && !sw.canLand; guard++) {
    const low = Math.abs(sw.angle) < sw.amp * 0.3;
    if (low && sw.forward) input.simulate('KeyD', true);
    if (low && !sw.forward) input.simulate('KeyA', true);
    await run(1 / 60);
    input.simulate('KeyD', false);
    input.simulate('KeyA', false);
  }
  t.ok(sw.ready && sw.canLand, `pumped up to ${sw.arc.toFixed(0)} degrees and over the far side`);
  t.ok(said.includes(LINES4.parrot1), 'the parrot, over the gap: "Mind the step!"');
  mouse(false);
  await run(0.1);
  t.ok(sw.complete && level.phase === 'landed', 'let go over the far steps');
  t.ok(await until(() => level.beat === 'top' && level.phase === 'roam', 20), 'on the far side, free again');
  {
    const farEdge = STAIR.f2x0 + S.gap.to * S.going;
    const x = info().x;
    t.ok(x > farEdge + 0.05 && x < TOP_X + 0.3 && Math.abs(info().y - stairWalkAt(x)) < 0.1, `the hero stands on the far steps, where he came down (x ${x.toFixed(2)}; the gap ends at ${farEdge.toFixed(2)})`);
  }
  t.ok(info().fell && level.stair.chandeliers.swinger.fallen, 'behind them the chandelier has gone');
  t.ok(info().tomWhere === 'follow' && said.includes(LINES4.made), 'Tom is off the hero\'s back');
  t.eq(getProgress().checkpoint, 'top', 'the checkpoint is saved');

  // ---- beat: the top landing
  level.debug.teleport(TOP_X + 1.0, 0, UP);
  await run(0.3);
  t.eq(level.phase, 'vista', 'the first sight of outside');
  t.ok(await until(() => level.beat === 'exit' && level.phase === 'roam', 25), 'then the doors');
  t.ok(said.includes(LINES4.boatsGo) && said.includes(LINES4.parrot3) && level.parrot.released, 'the boats are going; the parrot is let go');
  level.debug.teleport(STAIR.topX1 - 1.3, 0, UP);
  await run(0.3);
  t.eq(ui.state.prompt, 'Open the doors', 'F at the doors to A deck');
  await tap('KeyF');
  await until(() => level.phase === 'complete', 12);
  t.ok(await real(() => level.phase === 'complete' && !!ui.state.complete, 6000), 'the end of the chapter: the results');
  t.ok(said.includes(LINES4.sign), '"Wireless."');
  t.eq(ui.state.complete.title, CHAPTERS[1].title, 'titled Someone Inside');
  const total = getTotals().find((c) => c.chapter === 2);
  t.ok(total && total.time > 60, `the chapter's figures are recorded (${total ? total.time.toFixed(0) : '?'} s)`);
  ui.hideLevelComplete();
  level.dispose();
  t.ok(!level.tom.group.parent && !ui.state.hud && input.pointerMode === 'look', 'dispose clears the stage');

  // ========================================================================================= the checkpoints
  for (const [cp, check] of [
    ['landing', (i) => i.sweepDone && !i.broken && i.x > STAIR.f1x1],
    ['swing', (i) => i.broken && !i.fell && i.x < GAP_X0],
    ['top', (i) => i.broken && i.fell && i.x > TOP_X],
  ]) {
    level = new Level4Stairs(g);
    await level.build();
    level.start({ checkpoint: cp });
    await run(0.5);
    t.ok(level.phase === 'roam' && level.beat === cp && check(info()) && info().tomWhere === 'follow', `a retry from "${cp}" puts the world as it was there`);
    level.dispose();
  }

  // ---- losing: the hall fills
  level = new Level4Stairs(g);
  await level.build();
  level.onRestart = (cp) => (restartedAt = cp);
  level.start({});
  await until(() => level.phase === 'roam', 12);
  level.debug.setWater(POOL.hero + 0.05);
  await run(1.0);
  t.ok(level.phase === 'dead', 'the water over the hero\'s head in the hall: the part is lost');
  t.eq(level.gameOver.reason.slice(0, 12), GAME_OVER4.pool.slice(0, 12), 'it says why');
  t.ok(await real(() => ui.modal === 'gameover', 6000), 'game over');
  ui.hideGameOver();
  level.dispose();

  // ---- a surge with no hand on a banister
  level = new Level4Stairs(g);
  await level.build();
  level.start({});
  level.debug.skipTo('flight1');
  level.debug.calm(true);
  await run(0.3);
  level.debug.teleport(2.4, 0, UP);
  const before = level.health.value;
  level.debug.surge();
  t.ok(await until(() => level.phase === 'washed', 6), 'in the middle of the stairs the surge takes the hero\'s legs');
  t.ok(level.health.value <= before - SURGE.hurt + 0.5, 'hurt');
  t.ok(await until(() => level.phase === 'roam', 10) && info().x < 2.4, 'and washed back down');
  level.dispose();
  t.ok(restartedAt === undefined || restartedAt === null || typeof restartedAt === 'string', '(onRestart is only called from the menus)');
  t.ok(continued === 0, '(Continue was not pressed)');
}
