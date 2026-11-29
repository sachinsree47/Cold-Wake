// Contract tests for Part 9, "The Flare" (docs/story.md, script9.js): the data, and a whole playthrough of Level9Flare
// under Node with the mouse and keys: dawn in the last boat against the ice with Tom ("That's her paint. ...It's the
// ice."), the locker lifted, the pistol, the three movements of loading (a dropped cartridge included), the first flare
// (nothing answers), the engines beyond the ice, up on to the gunwale and up the wall (both hands and both feet, each
// placed in turn; a slip), over the lip, the last cartridge, the helicopter found by its sound and the flare put where
// its crew will see it, the crewman down the wire for Tom (hand to hand), the ladder caught and climbed through the
// lurches, the hand, the sill, the message, Tom's last word, the last card, the credits and the totals for the whole
// game. Then the losses (a missed second flare; the cold), the checkpoints, and every beat skipped to.

import * as THREE from 'three';
import { CHAPTERS, PARTS } from '../../src/config.js';
import { setProfile } from '../../src/core/profile.js';
import { beginPart, getProgress, getTotals, recordPart, resetProgress, setFlag } from '../../src/core/progress.js';
import { Level9Flare } from '../../src/level/Level9Flare.js';
import { AIM9, BEATS9, CHECKPOINTS9, CLIMB9, COLD9, GAME_OVER9, LINES9, SEARCH9 } from '../../src/level/script9.js';
import { simulate } from './_util.mjs';

export default async function (t) {
  // ================================================================================================ the data
  t.ok(PARTS[8].state === 'level9' && PARTS[8].chapter === 5 && CHAPTERS[4].parts.join() === '9', 'the flare is part 9, all of chapter 5 (state level9)');
  t.ok(BEATS9[0] === 'dawn' && BEATS9[BEATS9.length - 1] === 'lifted' && CHECKPOINTS9.join() === 'climb,shelf', 'beats from the dawn to the lift; checkpoints before the climb and on the top');
  t.ok(COLD9.start * COLD9.seconds > 300, `the cold gives ${(COLD9.start * COLD9.seconds).toFixed(0)} s of play: a first-timer has time to spare`);
  t.ok(SEARCH9.seconds > 35, 'the helicopter searches long enough to be found and signalled');
  for (const id of ['paint', 'ice', 'tomHit', 'somebody', 'engines', 'oneLeft', 'boyFirst', 'hand', 'message', 'tomBoat', 'last']) t.ok(typeof LINES9[id] === 'string' && LINES9[id].length > 3, `line "${id}"`);
  t.ok(LINES9.message.includes('half a message') && !LINES9.message.includes('boy who') && LINES9.last.includes('{full}') && /Tom/.test(LINES9.last), 'the half message was heard; the last card names them both');

  // =============================================================================================== the part
  resetProgress();
  for (let c = 1; c <= 4; c++) {
    beginPart(c, true);
    recordPart(c, c * 2, { time: 300, damage: 5, cleanTasks: 3, tasks: 3 });
  }
  setFlag('photo', true);
  beginPart(5, true);
  setProfile({ gender: 'm', firstName: 'Eli' });
  const g = t.game();
  const input = g.input;
  const ui = g.ui;
  let level = null;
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
  const real = async (cond, ms = 6000) => {
    const end = Date.now() + ms;
    while (Date.now() < end && !cond()) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      await run(0.1);
    }
    return cond();
  };
  const mouse = (down) => input.simulatePointer(NaN, NaN, down);
  const center = () => input.simulatePointer(640, 360);
  const stroke = async (dir, px = 140, release = true) => {
    mouse(true);
    await run(1 / 60);
    for (let f = 0; f < 10; f++) {
      const p = input.pointer;
      input.simulatePointer(p.x, p.y + (dir * px) / 10);
      await run(1 / 60);
    }
    if (release) {
      mouse(false);
      await run(1 / 60);
      input.simulatePointer(640, 360 - dir * 40);
      await run(0.05);
    }
  };
  const info = () => level.debug.info();
  const said = [];
  const toasts = [];
  const showSubtitle = ui.showSubtitle.bind(ui);
  ui.showSubtitle = (text, opts) => {
    said.push(text);
    return showSubtitle(text, opts);
  };
  const toast = ui.toast.bind(ui);
  ui.toast = (text, opts) => {
    toasts.push(text);
    return toast(text, opts);
  };
  const cards = [];
  const showCard = ui.showCard.bind(ui);
  ui.showCard = (o) => {
    cards.push(o);
    return showCard(o);
  };
  const fresh = async (opts = {}) => {
    level?.dispose();
    input.simulatePointer(640, 360, false);
    level = new Level9Flare(g);
    await level.build();
    level.start(opts);
    await run(0.2);
    return level;
  };
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();

  // ---- dawn in the boat
  await fresh({ carry: true });
  const hero = level.hero;
  t.ok(level.phase === 'intro' && !ui.state.hud && info().inBoat && info().tom === 'boat', 'the part opens on a film: Ward and Tom in the boat; no HUD');
  t.near(level.cold, COLD9.start, 0.001, 'cold after a night in an open boat');
  const boat = new THREE.Box3().setFromObject(level.set.floater.mesh);
  hero.getBonePosition('footL', v);
  t.ok(boat.containsPoint(v), 'Ward is in the boat');
  level.tom.getBonePosition('head', w);
  t.ok(boat.containsPoint(new THREE.Vector3(w.x, boat.min.y + 0.1, w.z)) && v.distanceTo(w) < 2.5, 'Tom close by him in the boat');
  t.ok(await until(() => level.phase === 'locker', 60), 'the opening cards, the scene, then the locker');
  t.ok(cards.some((o) => o.title === LINES9.firstLight), 'a card: First light.');
  for (const id of ['paint', 'ice', 'tomHit', 'manGone', 'womanWhat', 'manNobody', 'locker']) t.ok(said.includes(LINES9[id]), `said: "${LINES9[id]}"`);
  await run(0.8);
  t.ok(hero.handError('L') < 0.1 && hero.handError('R') < 0.1, `both hands under the lid's edge (${hero.handError('L').toFixed(2)} / ${hero.handError('R').toFixed(2)})`);
  center();
  await stroke(-1, 200, false);
  await run(0.1);
  mouse(false);
  t.ok(level.phase === 'take' || info().lid >= 1, 'pushed up: the lid opens');
  t.ok(await until(() => level.phase === 'load', 8), 'the pistol; loading');

  // ---- loading: break, a dropped cartridge, seat, snap
  center();
  await stroke(+1, 130);
  t.ok(info().open >= 1 && info().load === 'seat', 'pulled down: broken open');
  await run(0.1);
  let c = level.debug.screen('cart');
  input.simulatePointer(c.x, c.y);
  await run(1 / 60);
  mouse(true);
  await run(1 / 60);
  input.simulatePointer(c.x + 2, c.y + 1);
  await run(0.05);
  mouse(false);
  await run(0.05);
  t.eq(level.phase, 'drop', 'let go short of the breech: the cartridge drops');
  t.ok(await until(() => level.phase === 'load', 5), 'picked up again');
  await run(0.1);
  c = level.debug.screen('cart');
  const b = level.debug.screen('breech');
  input.simulatePointer(c.x, c.y);
  await run(1 / 60);
  mouse(true);
  for (let f = 1; f <= 12; f++) {
    input.simulatePointer(c.x + ((b.x - c.x) * f) / 12, c.y + ((b.y - c.y) * f) / 12);
    await run(1 / 60);
  }
  mouse(false);
  await run(0.05);
  t.ok(info().loaded && info().load === 'snap', 'dragged into the breech: seated');
  center();
  await stroke(-1, 140);
  await run(0.3);
  t.ok(info().open === 0 && info().loaded && (level.phase === 'step' || level.phase === 'climb'), 'flicked up: snapped shut, loaded; nothing fired from the boat: up the ice');
  t.ok(info().flares === 0 && getProgress().checkpoint === 'climb', 'the checkpoint before the climb');
  t.ok(await until(() => level.phase === 'climb', 6), 'the climb is the player\'s');
  t.ok(said.includes(LINES9.stay) && said.includes(LINES9.tomGo), '"Stay in the boat, Tom." "Don\'t be long."');
  await run(0.4);
  const limbs = () => Math.max(hero.handError('L'), hero.handError('R'));
  t.ok(limbs() < 0.07, `both hands on holds of the ice (${limbs().toFixed(3)} m)`);

  // ---- the climb: hand and foot in turn; a slip
  const feet = () => {
    hero.getBonePosition('footL', v);
    hero.getBonePosition('footR', w);
    return [v.y, w.y];
  };
  center();
  await run(0.6); // (the step up on to the gunwale settles)
  const y0 = info().y;
  const f0 = feet();
  let maxStep = 0;
  mouse(true);
  await run(1 / 60);
  let prevP = hero.group.position.clone();
  let handFirst = null;
  let footAfter = null;
  for (let f = 0; f < 14; f++) {
    input.simulatePointer(640, input.pointer.y + 10);
    await run(1 / 60);
    maxStep = Math.max(maxStep, hero.group.position.distanceTo(prevP));
    prevP = hero.group.position.clone();
    const p = info().climb.p;
    const [a, bb] = feet();
    if (handFirst === null && p > 0.3) handFirst = Math.max(Math.abs(a - f0[0]), Math.abs(bb - f0[1])) < 0.06;
    if (p > 0.97 || info().climb.n === 1) footAfter = true;
  }
  mouse(false);
  await run(0.1);
  const f1 = feet();
  t.ok(info().climb.n === 1 && info().y > y0 + 0.2, `a pull down: up a step (${(info().y - y0).toFixed(2)} m)`);
  t.ok(handFirst === true && footAfter && Math.max(Math.abs(f1[0] - f0[0]), Math.abs(f1[1] - f0[1])) > 0.3, `the hand goes up first, the feet stay planted, then one foot steps up (feet first ${handFirst}, then by ${(f1[0] - f0[0]).toFixed(2)} / ${(f1[1] - f0[1]).toFixed(2)} m)`);
  t.ok(maxStep < 0.08, `no jump in the body (largest step ${maxStep.toFixed(3)} m a frame)`);
  const hp = level.health.value;
  input.simulatePointer(640, 320);
  await run(0.05);
  mouse(true);
  await run(1 / 60);
  for (let f = 0; f < 6; f++) {
    input.simulatePointer(640, input.pointer.y + 9);
    await run(1 / 60);
  }
  mouse(false);
  await run(0.6);
  t.ok(info().climb.n === 1 && level.health.value < hp && toasts.some((s) => /slipped/.test(s)), 'let go halfway: it slips, and it hurts');
  for (let k = 0; k < 3; k++) {
    center();
    await stroke(+1);
  }
  t.eq(info().climb.n, CLIMB9.holds, 'hand over hand, foot over foot to the lip');
  await run(0.3);
  t.ok(limbs() < 0.08, 'the hands on the holds at the top');
  center();
  await stroke(-1, 160);
  t.eq(level.phase, 'over', 'pushed up: over the lip, an action beat');
  maxStep = 0;
  let prev = hero.group.position.clone();
  for (let i = 0; i < 200 && level.phase === 'over'; i++) {
    await run(1 / 60);
    maxStep = Math.max(maxStep, hero.group.position.distanceTo(prev));
    prev = hero.group.position.clone();
  }
  t.ok(maxStep < 0.12, `one continuous movement over the lip (largest step ${maxStep.toFixed(3)} m a frame)`);
  t.ok(level.phase === 'aim' && level.beat === 'fire1' && Math.abs(info().y - 3.4) < 0.25 && !info().inBoat, 'on the top of the ice: the first flare');

  // ---- the first flare: straight up
  center();
  await run(0.2);
  mouse(true);
  await run(1 / 60);
  mouse(false);
  await run(0.1);
  t.eq(level.phase, 'aim', 'not fired until the arm is straight up');
  for (let f = 0; f < 40 && info().aim.pitch < 86; f++) {
    input.simulatePointer(640, input.pointer.y - 12);
    await run(1 / 60);
  }
  t.ok(info().aim.pitch >= AIM9.minPitch, `the mouse raises the arm straight overhead (${info().aim.pitch.toFixed(0)} degrees)`);
  input.simulate('ShiftLeft', true);
  await run(0.1);
  mouse(true);
  await run(1 / 60);
  mouse(false);
  input.simulate('ShiftLeft', false);
  await run(0.1);
  t.ok(level.phase === 'flare' && info().flares === 1, 'a click: the first flare');
  const fx0 = level.set.flare.pos.clone();
  await run(4);
  const fx1 = level.set.flare.pos.clone();
  t.ok(fx1.y - fx0.y > 40 && Math.hypot(fx1.x - fx0.x, fx1.z - fx0.z) < 0.3 * (fx1.y - fx0.y), `it goes straight up (${(fx1.y - fx0.y).toFixed(0)} m up, ${Math.hypot(fx1.x - fx0.x, fx1.z - fx0.z).toFixed(0)} m across)`);
  t.ok(level.set.red > 0.3 && level.set.flare.light.intensity > 100, `the sky goes red (${level.set.red.toFixed(2)})`);
  t.ok(await until(() => level.phase === 'thud', 14), 'nothing answers');
  t.ok(said.includes(LINES9.somebody) && said.includes(LINES9.tomNobody) && getProgress().checkpoint === 'shelf', '"Come on. Somebody." Tom: "Nobody\'s coming." The checkpoint');
  t.ok(await until(() => level.phase === 'load', 12), 'the engines; the last cartridge');
  t.ok(said.includes(LINES9.engines) && said.includes(LINES9.oneLeft), '"Engines..." "One left."');

  // ---- the second flare
  level.debug.win();
  t.eq(level.phase, 'track', 'loaded: find the engines');
  for (let k = 0; k < 400; k++) {
    let d = level.debug.heliBearing() - info().aim.yaw;
    d = ((d + 540) % 360) - 180;
    const up = 86 - info().aim.pitch;
    if (Math.abs(d) < 3 && Math.abs(up) < 3) break;
    input.simulatePointer(input.pointer.x + Math.max(-15, Math.min(15, d / AIM9.perPx)), input.pointer.y - Math.max(-15, Math.min(15, up / AIM9.perPx)));
    await run(1 / 60);
  }
  input.simulate('ShiftLeft', true);
  await run(0.1);
  mouse(true);
  await run(1 / 60);
  mouse(false);
  input.simulate('ShiftLeft', false);
  await run(0.1);
  t.ok(level.phase === 'flare' && info().heli.hit, 'turned to the sound, steadied, fired: where its crew will see it');
  t.ok(await until(() => level.phase === 'seen', 8), '"There. There!"');
  t.ok(await until(() => level.phase === 'tom', 14), 'it comes in over the boat: Tom first');
  // ---- Tom: the crewman down the wire, hand to hand, up together
  t.ok(await until(() => level._t > 5.6, 10), 'the crewman comes down the wire');
  const meet = level.crew.getBonePosition('handR', new THREE.Vector3()).distanceTo(level.tom.getBonePosition('handR', new THREE.Vector3()));
  t.ok(meet < 0.14 && level.crew.handError('R') < 0.1 && level.tom.handError('R') < 0.1, `the crewman's hand and Tom's meet (${meet.toFixed(2)} m)`);
  const crewFoot = level.crew.getBonePosition('footL', new THREE.Vector3());
  const tomFoot = level.tom.getBonePosition('footL', new THREE.Vector3());
  t.ok(crewFoot.distanceTo(tomFoot) > 0.4, 'standing apart in the boat, not in each other');
  t.ok(said.includes(LINES9.boyFirst), '"Boy first!"');
  t.ok(await until(() => info().tom === 'mount', 4), 'he lifts Tom up on to his shoulders, in shot');
  t.ok(await until(() => info().tom === 'held', 4), 'Tom riding on his shoulders');
  level.tom.getBonePosition('hips', v);
  level.crew.getBonePosition('head', w);
  t.ok(v.y > w.y - 0.25 && v.distanceTo(w) < 0.5, `Tom sits on the crewman's shoulders (hips ${(v.y - w.y).toFixed(2)} m against his head)`);
  t.ok(await until(() => level.phase === 'move', 10), 'up together, in at the door');
  t.ok(await until(() => level.phase === 'catch', 8), 'the machine over Ward; the ladder');
  let caught = false;
  for (let k = 0; k < 600 && !caught; k++) {
    const r = level.debug.screen('rung');
    input.simulatePointer(r.x, r.y, true);
    await run(1 / 60);
    caught = level.phase === 'caught';
  }
  mouse(false);
  t.ok(caught, 'the hand held on the rung\'s swing, the button down: it closes on it');
  t.ok(await until(() => level.phase === 'ladder', 5), 'lifted off the ice; climb');
  await run(0.3);
  t.ok(limbs() < 0.1, `hands on the rungs (${limbs().toFixed(2)})`);
  center();
  await stroke(+1, 120);
  t.ok(info().ladder.n === 1, 'a pull: up two rungs');
  await until(() => info().ladder.warned, 10);
  input.simulate('ShiftLeft', true);
  await until(() => !info().ladder.warned && info().ladder.lurch < 0, 5);
  input.simulate('ShiftLeft', false);
  t.ok(info().ladder.n === 1, 'Shift held through the lurch: no slip');
  await until(() => info().ladder.warned, 10);
  await until(() => !info().ladder.warned && info().ladder.lurch < 0, 5);
  t.ok(info().ladder.n === 0 && toasts.some((s) => /down two/.test(s)), 'a lurch not held: thrown down two rungs');
  for (let k = 0; k < 30 && level.phase === 'ladder'; k++) {
    if (info().ladder.warned || info().ladder.lurch >= 0) {
      input.simulate('ShiftLeft', true);
      await until(() => !info().ladder.warned && info().ladder.lurch < 0, 5);
      input.simulate('ShiftLeft', false);
    }
    center();
    await stroke(+1, 120);
  }
  t.eq(level.phase, 'reach', 'to the top of the ladder');
  t.ok(said.includes(LINES9.hand), '"Give me your hand!"');
  await until(() => ui.state.ring && ui.state.ring.k > 0.8, 4);
  center();
  await stroke(-1, 100);
  t.ok(level.phase === 'reach' && toasts.some((s) => /ring/.test(s)), 'too early: missed');
  await until(() => ui.state.ring && ui.state.ring.state === 'go', 4);
  center();
  await stroke(-1, 100);
  t.eq(level.phase, 'clasp', 'as the ring closes: hand to hand');
  await run(0.8);
  const meetD = level.crew.getBonePosition('handR', new THREE.Vector3()).distanceTo(hero.getBonePosition('handR', new THREE.Vector3()));
  t.ok(level.crew.handError('R') < 0.1 && hero.handError('R') < 0.1 && meetD < 0.15, `the two hands meet (crewman ${level.crew.handError('R').toFixed(2)}, Ward ${hero.handError('R').toFixed(2)}, apart ${meetD.toFixed(2)} m)`);
  t.ok(await until(() => level.phase === 'lifted', 8), 'over the sill');
  t.ok(info().tom === 'cabin', 'Tom is in the cabin');
  t.ok(await until(() => said.includes(LINES9.message), 10), 'the message: the half message was heard');
  t.ok(await until(() => said.includes(LINES9.tomBoat), 14), 'Tom has the last word: "...Can we keep the boat?"');
  t.ok(await real(() => level.phase === 'complete', 90000), `black; the last card; the title; the credits (${level.phase}, ${cards.length} cards)`);
  t.ok(cards.some((o) => o.title === 'At first light, Eli Ward and Tom were lifted from the ice.'), 'the last card, with the player\'s full name and Tom');
  t.ok(cards.some((o) => /COLD WAKE/i.test(o.title)) && cards.length >= 5, 'the title and the credits');
  t.ok(ui.state.complete && /COLD WAKE/i.test(ui.state.complete.title || ''), 'the totals for the whole game');
  t.ok(getTotals().length === 5 && (ui.state.complete?.stats || []).some((s) => s.label === 'The whole crossing'), 'five chapters added up');
  ui.hideLevelComplete();
  level.dispose();
  t.ok(!level.hero.group.parent && !ui.state.hud && ui.state.cold === null && input.pointerMode === 'look', 'dispose clears the stage');
  level = null;

  // ================================================================================ a missed flare; the cold; checkpoints
  await fresh({ checkpoint: 'shelf' });
  t.ok(level.beat === 'load2' && level.phase === 'load', 'a retry at \'shelf\' begins on the top with the last cartridge');
  level.debug.win();
  level._aim.yaw = level.debug.heliBearing() + 90;
  level._aim.pitch = 86;
  await run(0.1);
  mouse(true);
  await run(1 / 60);
  mouse(false);
  t.ok(await until(() => level.phase === 'dead', 15), 'a flare wide of it: the helicopter flies on');
  t.eq(level.gameOver.reason, GAME_OVER9.missed, '"The helicopter flew on."');
  await until(() => ui.modal === 'gameover', 6);
  ui.hideGameOver();

  await fresh({ checkpoint: 'climb' });
  t.ok(level.phase === 'step' && info().inBoat && info().loaded, 'a retry at the climb begins in the boat, loaded, stepping up to the ice');
  await until(() => level.phase === 'climb', 20);
  level.debug.setCold(0.002);
  level.debug.setCold(null);
  const hpc = level.health.value;
  await run(3);
  t.ok(level.cold === 0 && level.health.value < hpc, 'the meter empty: the cold takes health');
  level.health.damage(level.health.value - 1, 'test');
  await until(() => level.phase === 'dead', 5);
  t.eq(level.gameOver.reason, GAME_OVER9.cold, '"Help came too late."');
  await until(() => ui.modal === 'gameover', 6);
  ui.hideGameOver();

  for (const beat of BEATS9) {
    await fresh({});
    const ok = t.noThrow(() => level.debug.skipTo(beat), `skipTo ${beat}`);
    await run(0.5);
    t.ok(ok !== false && level.phase !== 'dead', `skipTo('${beat}') lands in ${level.phase}`);
  }
  level.dispose();
}
