// Contract tests for Part 8, "Cold Water" (docs/story.md, script8.js): the script data and its sums, and whole
// playthroughs of Level8Sea under Node with the mouse and keys: hanging from the stern rail through the lurches, a
// clean drop on a rising swell (the fall checked frame by frame against her planking), dragged under and the fight
// back up, the surfacing, "Land!", the swim with mouse strokes and keys, a piece of wreckage taken with a click and
// climbed on to, resting, its breaking up, the cramp, the breakers (ducked and not), the photograph, the empty boat
// and the chapter's results. Then the other ways the rail can go (no grip: torn off; never letting go: taken down
// with her), the checkpoints, and the losses (drowned in the fight, beaten by the cold).

import * as THREE from 'three';
import { CHAPTERS, OPENSEA, PARTS } from '../../src/config.js';
import { setProfile } from '../../src/core/profile.js';
import { beginPart, getFlag, getProgress, getTotals, recordPart, resetProgress, setFlag } from '../../src/core/progress.js';
import { Level8Sea } from '../../src/level/Level8Sea.js';
import { BEATS8, BREAKER, CHECKPOINTS8, COLD, CRAMP, DROP, GAME_OVER8, HANG, LINES8, PHOTO, SWIM, UNDER, WRECK } from '../../src/level/script8.js';
import { deckY } from '../../src/world/ship/hull.js';
import { simulate } from './_util.mjs';

const O = OPENSEA;

export default async function (t) {
  // ================================================================================================ the data
  t.ok(PARTS[7].state === 'level8' && PARTS[7].chapter === 4 && CHAPTERS[3].parts.join() === '7,8', 'cold water is part 8, the second half of chapter 4 (state level8)');
  t.ok(CHECKPOINTS8.join() === 'under,swim,wreck1,wreck2,wreck3' && BEATS8[0] === 'rail' && BEATS8[BEATS8.length - 1] === 'ice', 'beats from the rail to the ice; checkpoints in the water, on the surface, at each piece of wreckage');
  t.ok(HANG.lurches.length === 3 && HANG.lurches.every((l, i) => i === 0 || l.at - HANG.lurches[i - 1].at > HANG.warn + HANG.length + 1), 'three lurches, each warned, with time between them');
  // the swim: a first-timer's sums (cold.seconds against the time in the water, the rests, the photograph)
  const far = O.lifeboat.x - O.splash.x;
  const speed = (rate) => (rate * SWIM.stroke) / SWIM.drag;
  const gains = 3 * WRECK.life * COLD.rest + COLD.photo;
  const left = (rate, extra = 20) => 1 - (far / speed(rate) + extra) / COLD.seconds + gains;
  t.ok(left(1.6) > 0.35 && left(1.6) < 0.85, `steady (1.6 strokes a second, ${speed(1.6).toFixed(2)} m/s): ${(far / speed(1.6)).toFixed(0)} s in the water, ${(left(1.6) * 100).toFixed(0)}% warmth left`);
  t.ok(left(1.0) > 0.03, `slow (1 stroke a second): still ${(left(1.0) * 100).toFixed(0)}% left - a first-timer gets there with a little to spare`);
  t.ok(left(1.6, 0) - gains < 0.75, 'and the wreckage and the photograph matter: without them a steady swimmer arrives near the end of the warmth');
  t.ok(O.wreckage.length === 3 && O.wreckage.every((w, i) => i === 0 || w.x > O.wreckage[i - 1].x + 40), 'three pieces of wreckage, well apart');
  t.ok(CRAMP.at > O.wreckage[1].x && CRAMP.at < O.wreckage[2].x && PHOTO.at < O.lifeboat.x, 'the cramp midway, the photograph before the end');
  for (const id of ['hold', 'going', 'gone', 'something', 'cramp', 'photo', 'ice', 'land', 'noLand', 'parrot']) t.ok(typeof LINES8[id] === 'string' && LINES8[id].length > 2, `line "${id}"`);

  // =============================================================================================== the part
  resetProgress();
  beginPart(4, true);
  recordPart(4, 7, { time: 200, damage: 10, cleanTasks: 2, tasks: 3 }); // (the boat deck, already played)
  beginPart(4, false);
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
      await new Promise((resolve) => setTimeout(resolve, 40));
      await run(0.05);
    }
    return cond();
  };
  const tap = async (code) => {
    input.simulate(code, true);
    await run(0.05);
    input.simulate(code, false);
    await run(0.14);
  };
  const mouse = (down) => input.simulatePointer(NaN, NaN, down);
  const center = () => input.simulatePointer(640, 360);
  /** Strokes of the mouse with the button as it is: dir -1 away from you (up), +1 toward you (down). */
  const stroke = async (n, dir, dx = 0) => {
    for (let k = 0; k < n; k++) {
      for (let f = 0; f < 10; f++) {
        const p = input.pointer;
        input.simulatePointer(p.x + dx, p.y + 9 * dir);
        await run(1 / 60);
      }
      const p = input.pointer;
      input.simulatePointer(p.x - 10 * dx, p.y - 90 * dir);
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
  const fresh = async (opts = {}) => {
    level?.dispose();
    input.simulatePointer(640, 360, false);
    level = new Level8Sea(g);
    await level.build();
    level.start(opts);
    await run(0.2);
    return level;
  };

  // ---- the opening: the ship on end, Ward hanging from her stern rail
  await fresh({ carry: true });
  t.ok(level.phase === 'intro' && !ui.state.hud && ui.state.cold === null, 'the part opens on a film of the stern: no HUD, no cold meter yet');
  t.near(level.k, HANG.k0, 1e-6, 'the ship stands nearly on end, as Part 7 leaves her');
  const rail = level._railFrame();
  t.ok(rail.S.y > 24 && Math.abs(rail.S.x) < 4, `her stern rail is ${rail.S.y.toFixed(1)} m over the sea, over x = ${rail.S.x.toFixed(1)}`);
  await run(0.5);
  const hero = level.hero;
  t.ok(hero.current === 'hang' && hero.handError('L') < 0.05 && hero.handError('R') < 0.05, `hanging from the rail by both hands (palms ${hero.handError('L').toFixed(3)} / ${hero.handError('R').toFixed(3)} m off the cap)`);
  // the body hangs clear of her planking (the deck's plane is 1.1 m in from the cap)
  const deckGap = (p) => {
    const rf = level._railFrame();
    return new THREE.Vector3().copy(p).sub(rf.S).addScaledVector(rf.N, 1.1).dot(rf.N);
  };
  const v = new THREE.Vector3();
  hero.getBonePosition('chest', v);
  const chestGap = deckGap(v);
  hero.getBonePosition('footL', v);
  const footGap = deckGap(v);
  t.ok(chestGap > 0.3 && footGap > 0.03 && footGap < 0.3, `clear of the planking (chest ${chestGap.toFixed(2)} m), the feet braced on it (${footGap.toFixed(2)} m)`);
  t.ok(await until(() => level.phase === 'hang', 12), 'then the hold is the player\'s');
  t.ok(said.includes(LINES8.hold) && ui.state.hud && input.pointerMode === 'aim', '"Hold on. Hold on..."; the HUD; the mouse is the grip');
  t.ok(ui.state.mash && ui.state.mash.keys.some((k) => k.key === 'Mouse' && k.state === 'hold'), 'the strip says: hold the mouse button');

  // ---- the lurches, held
  center();
  mouse(true);
  await run(0.3);
  const hp0 = level.health.value;
  const k0 = level.k;
  t.ok(await until(() => info().lurch >= 0, 6), 'she lurches');
  await run(HANG.length + 0.2);
  t.ok(level.phase === 'hang' && level.k > k0 + 0.02 && level.health.value >= hp0 - 0.01 && !info().oneHand, 'held through it: the rail drops a step, both hands stay on');
  t.ok(await until(() => info().slide, 25), 'after the third she slides');
  t.ok(said.includes(LINES8.going) && ui.state.objectives.some((o) => o.id === 'rail' && /Let go/.test(o.text)), '"She\'s going." Let go on a rising swell');
  // wait for a clean moment: the feet low enough, a swell rising under Ward
  let falls = 0;
  t.ok(await until(() => info().clean === true && ui.state.ring?.state === 'go', 25), `the sea comes up the planking: a clean moment comes (feet ${info().feet?.toFixed(1)} m over it), and the ring says LET GO`);
  const before = level.health.value;
  mouse(false);
  await run(1 / 60);
  t.ok(level.phase === 'leap' && info().quality === 'clean', 'the button let up on a rising swell: a clean drop');
  // the fall, frame by frame: clear of her planking, one smooth arc, feet first into the sea
  let minGap = Infinity;
  let prevY = Infinity;
  let smooth = true;
  let hitsGear = 0;
  const local = new THREE.Vector3();
  const inBox = (p, x0, x1, z0, z1, h) => p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1 && p.y < deckY(p.x) + h && p.y > deckY(p.x) - 0.5;
  for (let i = 0; i < 400 && level.phase === 'leap'; i++) {
    await run(1 / 60);
    for (const b of ['hips', 'footL', 'footR', 'head', 'handL', 'handR', 'chest']) {
      hero.getBonePosition(b, v);
      minGap = Math.min(minGap, deckGap(v));
      // the port quarter's mooring bitts stand out of her planking under the rail: nothing of Ward goes through them
      // (bone centres, with a body's thickness to spare; the steering-gear house is taken out of the poop for this)
      level.set.ship.group.worldToLocal(local.copy(v));
      if (inBox(local, -93.9, -92.5, -5.1, -4.4, 0.62)) hitsGear++;
    }
    hero.getBonePosition('hips', v);
    if (prevY !== Infinity && Math.abs(v.y - prevY) > 0.25) smooth = false;
    prevY = v.y;
    falls++;
  }
  t.ok(minGap > 0.15, `in the fall no part of Ward comes within ${minGap.toFixed(2)} m of her planking`);
  t.eq(hitsGear, 0, 'nor through the bitts under the rail');
  t.ok(smooth && falls > 20, `one continuous movement (${falls} frames, no jump of more than 25 cm between two)`);
  t.ok(level.health.value >= before - 0.01 && level.phase === 'pulled', 'into the sea clean, and on into her going down');
  t.ok(level.beat === 'under' && !ui.state.hud, 'a film: no HUD');
  t.ok(await until(() => level.phase === 'fight', 10), 'dragged under: now fight');
  t.ok(level.k >= 1 && getProgress().checkpoint === 'under', 'she is gone; the checkpoint is saved');
  t.ok(ui.state.breath !== null && ui.state.cold !== null && input.pointerMode === 'aim', 'the breath and the cold meters are up; the mouse is a hand');

  // ---- the fight back up
  center();
  await run(1.0);
  const lost = info().task;
  t.ok(lost <= 0.01, 'doing nothing, the suction keeps Ward down');
  mouse(true);
  await stroke(4, -1);
  const up1 = info().task;
  t.ok(up1 > 0.1, `push the mouse up, again and again: kicking up (${up1.toFixed(2)})`);
  mouse(false);
  for (let k = 0; k < 4; k++) await tap('KeyW');
  t.ok(info().task > up1, 'W taps kick too');
  const b0 = info().breath;
  mouse(true);
  await stroke(30, -1);
  mouse(false);
  t.ok(b0 < 0.95 && level.phase !== 'fight', `the breath was going (${b0.toFixed(2)}); up into the boil`);
  t.ok(level.phase === 'surface' || level.phase === 'gone', 'up through the surface');
  t.ok(await until(() => level.phase === 'gone', 5), 'the gasp, the coughing; then nothing where she was');
  t.ok(await until(() => level.phase === 'swim', 20), 'and the swim begins');
  for (const id of ['gone', 'land', 'noLand', 'parrot', 'something']) t.ok(said.includes(LINES8[id]), `said: "${LINES8[id]}"`);
  t.ok(level.beat === 'open' && getProgress().checkpoint === 'swim', 'the open swim; the checkpoint is saved');
  t.ok(ui.state.hud && ui.state.objectives.some((o) => o.id === 'shape' && o.active), 'objective: swim for the dark shape');

  // ---- strokes with the mouse, keys, the kick, the cold
  level.debug.setCold(0.9);
  level.debug.teleport(30, 8);
  level.heading = Math.PI / 2;
  await run(1.5);
  const xa = info().x;
  center();
  mouse(true);
  await stroke(8, 1);
  mouse(false);
  const mouseGain = info().x - xa;
  t.ok(mouseGain > 3 && info().strokes >= 8, `the button held and the mouse pulled toward you: strokes (${mouseGain.toFixed(1)} m in eight)`);
  await run(3);
  const h0 = level.heading;
  mouse(true);
  await stroke(4, 1, -6);
  mouse(false);
  t.ok(level.heading - h0 > 0.15, 'a stroke drawn to the left turns Ward left');
  await run(3);
  const xb = info().x;
  for (let k = 0; k < 4; k++) {
    await tap('KeyA');
    await tap('KeyD');
  }
  const alt = info().x - xb;
  t.ok(alt > 2 && info().clip === 'swim', `A and D in turn: ${alt.toFixed(1)} m in eight strokes, swimming`);
  await run(3);
  const xc = info().x;
  for (let k = 0; k < 8; k++) await tap('KeyA');
  t.ok(info().x - xc < alt * 0.6, 'the same arm over and over gets less than half as far');
  await run(3);
  t.eq(info().clip, 'tread', 'left alone, Ward only treads water');
  t.ok(Math.abs(level.heading - Math.atan2(level.set.wreckage[0].x - info().x, level.set.wreckage[0].z - info().z)) < 0.4, 'and the heading comes round to what is being swum for');
  level.debug.setCold(null);
  const c0 = info().cold;
  await run(4);
  const slowCold = c0 - info().cold;
  input.simulate('KeyW', true);
  const xd = info().x;
  const c1 = info().cold;
  await run(4);
  input.simulate('KeyW', false);
  t.ok(info().x > xd + 1.5 && c1 - info().cold > slowCold * 1.3, 'W kicks: further, and the cold comes on faster');
  t.ok(level.hero.group.position.y < 0 && level.hero.group.position.y > -1.8, 'the figure is down in the sea, the head and shoulders up');

  // ---- wreckage: a click on its edge, the heave, the climb, the rest
  const w = level.set.wreckage[0];
  /** Put Ward in the water d metres short of the edge of piece p that faces the way Ward comes from (-X). */
  const near = (p, d) => {
    level.debug.teleport(p.x - 3, p.z);
    const e = level._edge(p, new THREE.Vector3());
    level.debug.teleport(e.x - d, e.z);
  };
  near(w, 1.0);
  level.heading = Math.PI / 2;
  await run(0.5);
  t.ok(ui.state.mash && ui.state.mash.label === 'Wreckage' && ui.state.ring, 'within reach of the first piece: the hand can take it');
  const edge = level.debug.screen('edge');
  t.ok(edge.onScreen, 'its edge is in the picture');
  input.simulatePointer(edge.x + 300, edge.y - 200);
  await run(0.05);
  mouse(true);
  await run(0.05);
  mouse(false);
  t.eq(level.phase, 'swim', 'a click off the edge takes nothing');
  const e2 = level.debug.screen('edge');
  input.simulatePointer(e2.x, e2.y);
  await run(0.05);
  mouse(true);
  await run(0.1);
  t.ok(level.phase === 'haul' && level.haulTask.phase === 'held', 'a click on the edge: the hand closes on it');
  await run(0.8);
  t.ok(hero.handError('L') < 0.08 && hero.handError('R') < 0.08, `both hands on the edge (${hero.handError('L').toFixed(2)} / ${hero.handError('R').toFixed(2)} m)`);
  await stroke(5, -1);
  t.ok(level.haulTask.progress > 0.15, `push the mouse away: heaving up (${level.haulTask.progress.toFixed(2)})`);
  level.debug.winTask();
  await run(0.1);
  mouse(false);
  t.ok(level.phase === 'climb' && !ui.state.hud, 'up: an action beat, over the edge');
  t.ok(await until(() => level.phase === 'rest', 5), 'flat on it');
  t.ok(info().on === 0 && info().clip === 'cling' && getProgress().checkpoint === 'wreck1', 'lying on the hatch; the checkpoint is saved');
  t.ok(level.hero.group.position.y > w.object.position.y - 0.9, 'the figure lies on it, not under the water');
  const c2 = info().cold;
  await run(3);
  t.ok(info().cold >= c2, 'out of the water the cold stops');
  await until(() => level.phase === 'swim', WRECK.life + 3);
  t.ok((w.broken || w.breaking >= 0) && said.includes(LINES8.breaking) && info().next === 1, 'after a while it comes apart, and Ward is in the sea again');
  // the next one, with F, and left early
  const w2 = level.set.wreckage[1];
  near(w2, 0.9);
  await run(0.3);
  await tap('KeyF');
  t.ok(level.phase === 'haul', 'F takes hold too');
  for (let k = 0; k < 3; k++) await tap('KeyW');
  t.ok(level.haulTask.progress > 0.1, 'and W heaves');
  level.debug.winTask();
  await until(() => level.phase === 'rest', 5);
  await tap('Space');
  t.ok(level.phase === 'swim' && !w2.broken && info().next === 2, 'Space slips back into the water sooner');

  // ---- the cramp
  level.debug.teleport(CRAMP.at + 1, 0);
  await run(0.3);
  t.ok(level.phase === 'cramp' && said.includes(LINES8.cramp), 'midway: a cramp');
  const xk = info().x;
  input.simulate('KeyW', true);
  for (let k = 0; k < 4; k++) await tap('KeyA');
  input.simulate('KeyW', false);
  t.ok(info().x - xk < 0.6, 'no swimming while it lasts');
  const hpk = level.health.value;
  await run(CRAMP.sink + 0.3);
  t.ok(level.health.value < hpk, 'left alone, the head goes under');
  hero.getBonePosition('footR', v);
  const handOnFoot = hero.handError('R');
  t.ok(handOnFoot < 0.1, `a hand on the foot (${handOnFoot.toFixed(2)} m)`);
  center();
  mouse(true);
  await stroke(14, -1);
  mouse(false);
  t.ok(level.phase === 'swim' && said.includes(LINES8.better), 'the mouse pushed away stretches it out: "Better. Go."');

  // ---- the breakers
  level.debug.skipTo('breakers');
  level.debug.calm(true);
  await run(0.3);
  level.debug.breaker();
  const takenB = level.health.taken;
  const xr = info().x;
  await until(() => toasts.some((s) => /^Rolled back/.test(s)), 10);
  t.ok(level.health.taken >= takenB + BREAKER.hurt - 0.01, 'a breaker, not ducked: hurt');
  await run(2.5);
  t.ok(info().x < xr - 2, 'and rolled back');
  for (const b of level.set.breakers.list.slice()) level.set.breakers._remove(b);
  level.debug.breaker();
  await until(() => level.set.breakers.list[0] && level.set.breakers.list[0].x < info().x + 7, 10);
  const takenC = level.health.taken;
  input.simulate('ShiftLeft', true);
  await until(() => level.set.breakers.list.every((b) => b.x < info().x - 1), 6);
  input.simulate('ShiftLeft', false);
  t.ok(level.health.taken <= takenC + 0.01, 'Shift ducks under the next one: nothing lost');
  level.debug.calm(false);

  // ---- the photograph
  level.debug.skipTo('last');
  setFlag('photo', true);
  level.debug.setCold(PHOTO.below - 0.05);
  await run(0.3);
  t.eq(ui.state.prompt, 'The photograph', 'the cold winning: F, the photograph');
  level.debug.setCold(null);
  const cp = info().cold;
  await tap('KeyF');
  t.ok(level.phase === 'photo' && !ui.state.hud, 'a scene: out of the shirt pocket');
  t.ok(await until(() => level.phase === 'swim', PHOTO.seconds + 2), 'and back into the pocket');
  t.ok(said.includes(fillPhoto(LINES8.photo)) || said.some((s) => /^(Clara|Anna)\.$/.test(s)), '"Clara."');
  t.ok(info().cold > cp + COLD.photo * 0.8, 'a second wind: the warmth comes back a little');
  t.ok(level.photo && !level.photo.visible, 'the photograph is put away');

  // ---- the empty boat, the ice, the results
  level.debug.setCold(0.4);
  const gw = level.set.lifeboat.gunwale.getWorldPosition(new THREE.Vector3());
  level.debug.teleport(gw.x - 3.5, gw.z);
  level.debug.setCold(null);
  center();
  mouse(true);
  await stroke(6, 1);
  t.ok(await until(() => level.phase === 'end', 12), 'strokes to the empty boat');
  mouse(false);
  await run(2.6);
  t.ok(hero.handError('R') < 0.08 && hero.handError('L') < 0.08, `both hands on its gunwale (${hero.handError('R').toFixed(2)} / ${hero.handError('L').toFixed(2)} m)`);
  t.ok(await real(() => level.phase === 'complete' && !!ui.state.complete, 16000), 'the chapter is over');
  t.ok(ui.state.complete.title === CHAPTERS[3].title && said.includes(LINES8.ice), 'the results screen is the chapter\'s: "The Last Boat". "Ice."');
  const total = getTotals().find((c) => c.chapter === 4);
  t.ok(total && total.time > 200 + 5 && total.tasks === 6, `its figures are those of both parts (${total ? Math.round(total.time) : '?'} s)`);
  t.ok(Math.abs(getFlag('cold') - level.cold) < 0.01 && getFlag('cold') > 0, 'how cold Ward is goes on into the last chapter');
  ui.hideLevelComplete();
  level.dispose();
  t.ok(!level.hero.group.parent && !ui.state.hud && ui.state.cold === null && input.pointerMode === 'look', 'dispose clears the stage');
  level = null;

  // =================================================================== the rail: no grip, and never letting go
  await fresh({});
  await until(() => level.phase === 'hang', 12);
  await until(() => info().oneHand, 8);
  t.ok(info().oneHand && level.health.value < level.health.max && toasts.some((s) => /One hand/.test(s)), 'no grip when she lurches: one hand torn off the rail, and it hurts');
  t.ok(await until(() => level.phase === 'leap', 10), 'no grip at the next: torn off altogether');
  t.eq(info().quality, 'high', 'a drop from up there');
  const hpHigh = level.health.value;
  await until(() => level.phase === 'pulled', 6);
  t.ok(level.health.value < hpHigh - DROP.highHurt, 'it hurts');

  await fresh({});
  await until(() => level.phase === 'hang', 12);
  center();
  mouse(true);
  t.ok(await until(() => level.phase === 'pulled', 50), 'never letting go: the sea comes up the planking and over Ward');
  t.ok(info().late && toasts.some((s) => /^Too late/.test(s)), 'too late: she takes Ward down with her');
  mouse(false);
  await until(() => level.phase === 'fight', 10);
  t.ok(info().breath < 1 - UNDER.late + 0.02, 'and the fight starts short of breath');

  // ================================================================================== the checkpoints, the losses
  await fresh({ checkpoint: 'under' });
  t.ok(level.phase === 'fight' && level.k === 1 && info().task === 0, 'a retry at \'under\' begins in the fight back up');
  // drowned: nothing done
  t.ok(await until(() => level.phase === 'dead', UNDER.breath + 20), 'no kicking: the breath runs out, then the health');
  t.ok(level.gameOver.reason === GAME_OVER8.drown, '"The Meridian took him down with her."');
  t.ok(await real(() => ui.modal === 'gameover', 6000), 'game over');
  ui.hideGameOver();

  await fresh({ checkpoint: 'swim' });
  t.ok(level.phase === 'swim' && level.beat === 'open' && level.k === 1 && Math.abs(info().x - O.splash.x) < 3, 'a retry at \'swim\' begins on the surface where Ward came up');

  await fresh({ checkpoint: 'wreck2' });
  t.ok(level.phase === 'rest' && info().on === 1 && Math.abs(info().x - O.wreckage[1].x) < 1, 'a retry at the second piece begins on it');
  await tap('Space');
  level.debug.setCold(0.004);
  level.debug.setCold(null);
  const hpd = level.health.value;
  await run(3);
  t.ok(info().cold === 0 && level.health.value < hpd - COLD.drain * 2, 'the meter empty, the cold takes health');
  level.health.damage(level.health.value - 1, 'test');
  await until(() => level.phase === 'dead', 6);
  t.ok(level.phase === 'dead' && level.gameOver.reason === GAME_OVER8.cold, 'and then Ward');
  t.ok(await real(() => ui.modal === 'gameover', 6000), 'game over');
  ui.hideGameOver();
  level.dispose();
}

function fillPhoto(s) {
  return s.replace('{photo}', 'Clara');
}
