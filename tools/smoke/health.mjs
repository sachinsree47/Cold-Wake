// Contract tests for core/health.js and core/progress.js (brief 5.6): the damage table, recovery after six
// seconds, death at zero, and a checkpoint retry coming back with 60 or more.

import { Health } from '../../src/core/health.js';
import { beginChapter, getProgress, saveCheckpoint, clearCheckpoint, retryHealth, setFlag, getFlag, recordChapter, getTotals, resetProgress, CHAPTERS } from '../../src/core/progress.js';
import { HEALTH } from '../../src/config.js';

const DT = 1 / 60;
const run = (h, seconds) => {
  for (let t = 0; t < seconds - 1e-9; t += DT) h.update(DT);
};

export default async function (t) {
  // ---- the numbers of the brief
  t.eq(HEALTH.max, 100, 'health runs to 100');
  t.eq(HEALTH.regenDelay, 6, 'recovery waits 6 seconds');
  t.eq(HEALTH.regenPerSec, 3, 'recovery is 3 points per second');
  t.eq(HEALTH.retryMin, 60, 'a retry returns with at least 60');
  const table = { knockdown: 10, thrownBack: 8, slip: 5, furniture: 10, steam: 15, flatLanding: 15 };
  for (const [cause, amount] of Object.entries(table)) t.eq(HEALTH.damage[cause], amount, `damage table: ${cause} = ${amount}`);
  t.eq(HEALTH.drain.breath, 25, 'an empty breath meter drains 25 per second');
  t.eq(HEALTH.drain.cold, 6, 'an empty cold meter drains 6 per second');

  // ---- damage
  let h = new Health();
  t.ok(h.value === 100 && h.fraction === 1 && !h.dead, 'starts full');
  for (const [cause, amount] of Object.entries(table)) {
    h = new Health();
    t.eq(h.damage(cause), amount, `damage('${cause}') deals ${amount}`);
    t.eq(h.value, 100 - amount, `...and leaves ${100 - amount}`);
    t.eq(h.lastCause, cause, '...and records the cause');
  }
  h = new Health();
  h.update(DT);
  h.damage('knockdown');
  h.damage('slip');
  t.eq(h.hurt, 15, 'hurt adds up the damage of the frame');
  t.eq(h.taken, 15, 'taken totals the damage');
  h.update(DT);
  t.eq(h.hurt, 0, 'hurt is cleared by the next update');
  t.eq(h.damage(7, 'debris'), 7, 'an explicit amount with a label');
  t.eq(h.lastCause, 'debris', 'the label is recorded');
  t.eq(h.damage('no-such-cause'), 0, 'an unknown cause deals nothing');
  t.eq(h.damage(-5), 0, 'negative damage deals nothing');
  t.near(h.fraction, 0.78, 1e-9, 'fraction follows the value');

  // ---- recovery after six seconds without damage, 3 a second, never above the maximum
  h = new Health();
  h.damage(40, 'test');
  run(h, 5.9);
  t.eq(h.value, 60, 'no recovery in the first six seconds');
  run(h, 0.2);
  t.ok(h.value > 60 && h.value < 61, 'recovery starts after six seconds');
  const v0 = h.value;
  run(h, 4);
  t.near(h.value - v0, 12, 0.1, 'it recovers 3 points per second');
  h.damage('slip');
  const v1 = h.value;
  run(h, 5);
  t.eq(h.value, v1, 'new damage restarts the six-second wait');
  run(h, 60);
  t.eq(h.value, 100, 'recovery stops at the maximum');

  // ---- empty meters drain it; death at zero
  h = new Health();
  for (let i = 0; i < 60; i++) {
    h.update(DT);
    h.drain('breath', DT);
  }
  t.near(h.value, 75, 0.01, 'one second without breath costs 25');
  h = new Health();
  for (let i = 0; i < 600; i++) {
    h.update(DT);
    h.drain('cold', DT);
  }
  t.near(h.value, 40, 0.01, 'ten seconds of cold cost 60');
  h = new Health();
  let seconds = 0;
  while (!h.dead && seconds < 20) {
    h.update(DT);
    h.drain('breath', DT);
    seconds += DT;
  }
  t.ok(h.dead && h.value === 0, 'health reaching zero is death');
  t.near(seconds, 4, 0.05, 'breath at zero kills in four seconds, not at once');
  t.eq(h.lastCause, 'breath', 'the cause of death is known');
  t.eq(h.damage('steam'), 0, 'the dead take no more damage');
  run(h, 30);
  t.eq(h.value, 0, 'the dead do not recover');
  h = new Health();
  t.eq(h.damage(250, 'crush'), 100, 'damage is capped at what is left');
  t.ok(h.dead, 'overkill is death');

  // ---- a retry
  h = new Health();
  h.damage(250, 'crush');
  t.eq(h.restore(20), 60, 'a retry with 20 saved comes back with 60');
  t.ok(!h.dead && h.value === 60, 'and is alive again');
  t.eq(h.restore(85), 85, 'a retry with 85 saved keeps 85');
  t.eq(h.restore(undefined), 60, 'a retry with nothing saved comes back with 60');
  t.eq(h.restore(500), 100, 'never above the maximum');
  h.reset();
  t.ok(h.value === 100 && h.taken === 0 && h.lastCause === null, 'reset is a fresh chapter');

  // ---- progress: chapter, checkpoint, health saved there
  resetProgress();
  t.eq(CHAPTERS, 5, 'five chapters');
  let p = getProgress();
  t.ok(p.chapter === 1 && p.checkpoint === null, 'a new game starts at chapter 1 with no checkpoint');
  t.eq(retryHealth(), 60, 'a retry with no checkpoint returns 60');
  beginChapter(3);
  saveCheckpoint('rope', 42);
  p = getProgress();
  t.ok(p.chapter === 3 && p.checkpoint === 'rope' && p.health === 42, 'a checkpoint records its id and the health there');
  t.eq(retryHealth(), 60, 'a checkpoint saved at 42 retries at 60');
  saveCheckpoint('door', 88);
  t.eq(retryHealth(), 88, 'a checkpoint saved at 88 retries at 88');
  t.eq(new Health().restore(retryHealth()), 88, 'Health.restore takes it');
  beginChapter(4);
  t.ok(getProgress().checkpoint === null && getProgress().chapter === 4, 'a new chapter clears the checkpoint');
  saveCheckpoint('jump', 70);
  clearCheckpoint();
  t.eq(getProgress().checkpoint, null, 'clearCheckpoint');
  beginChapter(99);
  t.eq(getProgress().chapter, 5, 'the chapter is clamped to 1..5');

  // ---- what carries between chapters, and the totals
  t.eq(getFlag('photo'), undefined, 'no photograph yet');
  setFlag('photo');
  setFlag('cold', 0.4);
  t.ok(getFlag('photo') === true && getFlag('cold') === 0.4, 'flags carry story facts between chapters');
  recordChapter(2, { time: 170, damage: 25, cleanTasks: 3, tasks: 5 });
  recordChapter(1, { time: 150, damage: 10, cleanTasks: 2, tasks: 2 });
  t.eq(getTotals().map((c) => c.chapter).join(), '1,2', 'totals come back in chapter order');
  t.eq(getTotals()[1].damage, 25, 'totals keep what was recorded');
  resetProgress();
  t.ok(getFlag('photo') === undefined && getTotals().length === 0 && getProgress().chapter === 1, 'a new game forgets everything');
}
