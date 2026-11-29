// Contract tests for chapter 2, "The Flooded Corridor" (brief 8.2): the script data, and a whole playthrough of
// Level2Corridor under Node: the sign, the sealed door, the knocking, the wedge, the mistake, the run (cases,
// cart, steam, fire door), the steward, the lunge for the banister, the climb; the checkpoints; a drowning.

import { CHAPTERS, CORRIDOR, HEALTH, PARTS, partInfo } from '../../src/config.js';
import { setProfile } from '../../src/core/profile.js';
import { beginChapter, getProgress, getTotals, resetProgress } from '../../src/core/progress.js';
import { Level2Corridor } from '../../src/level/Level2Corridor.js';
import { BEATS2, CART, CHECKPOINTS2, LINES2, LUNGE, MISTAKE, STEAM, WATER2, attitude2, depthAlong, lampsDead, levelFor, riseFor, waterlineX } from '../../src/level/script2.js';
import { simulate } from './_util.mjs';

const A = CORRIDOR.anchors;
const KNOCK = CORRIDOR.doors.find((d) => d.n === CORRIDOR.knockCabin);
const BOW = Math.PI / 2;
const AFT = -Math.PI / 2;

export default async function (t) {
  // ================================================================================================ the data
  const trim = attitude2(0).trim;
  const L0 = levelFor(WATER2.startDepth, A.start.x, trim);
  t.near(depthAlong(L0, trim, A.start.x), WATER2.startDepth, 1e-9, 'shin-deep where the hero comes out of C-47');
  t.ok(depthAlong(L0, trim, A.sealedStand.x) > 1.0, `chest-deep at the sealed door (${depthAlong(L0, trim, A.sealedStand.x).toFixed(2)} m)`);
  t.ok(waterlineX(L0, trim) > 2 && waterlineX(L0, trim) < A.start.x, `the floor is dry aft of x = ${waterlineX(L0, trim).toFixed(1)} before the mistake`);
  t.near(riseFor(1, trim), Math.sin(trim), 1e-12, 'riseFor: the rise that moves the waterline 1 m/s along the floor');
  t.eq(lampsDead(L0, trim), 0, 'every lamp burns at the start');
  t.ok(lampsDead(WATER2.full, trim) === CORRIDOR.lamps.length, 'and every one is dead once the corridor is under');
  t.ok(lampsDead(levelFor(1.4, 13, trim), trim) === 2, 'they die from the bow: with 1.4 m at x = 13, the two forward lamps');
  t.ok(CHECKPOINTS2.every((c) => BEATS2.includes(c)), 'the checkpoints are beats');
  for (const id of ['corridor', 'sealed', 'knocking', 'like', 'mistake', 'shout', 'tally']) t.ok(typeof LINES2[id] === 'string' && LINES2[id].length > 3, `line "${id}"`);
  t.ok(PARTS[1].state === 'level2' && PARTS[1].chapter === 1 && CHAPTERS[0].parts.join() === '1,2', 'the corridor is part 2, the second half of chapter 1 (state level2)');
  t.ok(partInfo(1).next === PARTS[1] && partInfo(2).next === null && partInfo(2).nextChapter === CHAPTERS[1], 'part 1 runs on into part 2; after part 2 comes chapter 2');

  // ============================================================================================ the chapter
  resetProgress();
  beginChapter(2);
  setProfile({ gender: 'f', firstName: 'Ada' });
  const g = t.game();
  const input = g.input;
  const ui = g.ui;
  let level = new Level2Corridor(g);
  await level.build();
  let restartedAt;
  level.onRestart = (cp) => (restartedAt = cp);
  const run = (seconds) =>
    simulate(seconds, (dt) => {
      ui.update(dt);
      level.update(dt);
      input.endFrame();
    });
  const real = async (ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      await new Promise((resolve) => setTimeout(resolve, 40));
      await run(0.05);
    }
  };
  const until = async (cond, max = 30) => {
    for (let k = 0; k < max * 4 && !cond(); k++) await run(0.25);
    return cond();
  };
  const tap = async (code) => {
    input.simulate(code, true);
    await run(0.05);
    input.simulate(code, false);
    await run(0.12);
  };
  const info = () => level.debug.info();
  const said = [];
  const showSubtitle = ui.showSubtitle.bind(ui);
  ui.showSubtitle = (text, opts) => {
    said.push(text);
    return showSubtitle(text, opts);
  };

  // ---- beat 1: the sign
  level.start({});
  await run(0.5);
  t.ok(level.phase === 'roam' && level.beat === 'sign', 'the chapter opens with the hero free in the corridor');
  t.ok(level.hero.female === true && level.hero.lifebelt === true, 'the chosen character, still in the lifebelt of chapter 1');
  t.near(info().depth, WATER2.startDepth, 0.08, `shin-deep outside C-47 (${info().depth.toFixed(2)} m)`);
  t.ok(ui.state.hud && ui.state.objectives.some((o) => o.id === 'bow' && o.active), 'objective: follow the sign toward the bow');
  t.ok(level.water.rate === 0, 'the water holds before the mistake');
  await run(3);
  t.ok(said.includes(LINES2.corridor), 'the hero reads the sign: "The boat deck... that way."');
  level.debug.teleport(13, 0, BOW);
  await run(2.5);
  t.ok(info().depth > 0.7 && said.includes(LINES2.deeper), `every step toward the bow is deeper (${info().depth.toFixed(2)} m at x = 13)`);

  // ---- beat 2: the sealed door
  level.debug.teleport(A.sealedStand.x - 1.0, 0, BOW);
  await run(0.3);
  t.eq(level.phase, 'sealed', 'near the watertight door the hero stops to read it');
  await until(() => level.phase === 'roam', 14);
  t.ok(level.beat === 'knocking' && said.includes(LINES2.sealed) && said.includes(LINES2.aft), 'the chalk is read; the way up must be aft');
  t.ok(ui.state.objectives.some((o) => o.id === 'aft' && o.active), 'objective: find another way up, aft');

  // ---- beat 3: the knocking
  level.debug.teleport(KNOCK.x + 1.5, 0, AFT);
  await run(2.5);
  t.ok(said.includes(LINES2.knocking), 'something thuds inside C-49: "Someone\'s in there."');
  level.debug.teleport(KNOCK.x - 4, 0, AFT);
  await run(0.3);
  t.ok(info().x >= KNOCK.x - 2.7 && said.includes(LINES2.leave), 'the hero will not walk away from the knocking');
  level.debug.teleport(A.knockStand.x, A.knockStand.z - 0.3, 0);
  await run(0.3);
  t.eq(ui.state.prompt, 'Look under the door', 'F at the door of C-49');

  // ---- beat 4: the wedge
  await tap('KeyF');
  t.eq(level.phase, 'wedge', 'F starts the wedge');
  t.eq(getProgress().checkpoint, 'wedge', 'checkpoint: before the wedge');
  await until(() => level.task === level.rockTask, 6);
  await run(0.1);
  t.ok(level.task === level.rockTask && ui.state.mash, 'part one: rock it loose (the task meter is up)');
  // rocking without holding F does nothing
  await tap('KeyA');
  await tap('KeyD');
  t.eq(level.rockTask.progress, 0, 'A and D without F held do nothing');
  input.simulate('KeyF', true);
  await tap('KeyA');
  await tap('KeyD');
  t.ok(level.rockTask.progress > 0.15 && level.corridor.knockDoor.wedgeK > 0, 'holding F, alternating A and D works the wedge loose');
  input.simulate('KeyF', false);
  level.debug.winTask();
  await run(0.2);
  t.ok(level.task === level.pullTask, 'part two: a foot on the frame, pull');
  t.ok(!level.corridor.knockDoor.isOpen && level.water.rate === 0, 'the door still holds');

  // ---- beat 5: the mistake (braced)
  input.simulate('ShiftLeft', true);
  const before = info();
  level.debug.winTask();
  await run(0.1);
  t.eq(level.phase, 'mistake', 'the wedge comes out');
  await run(0.35 + MISTAKE.wave + 0.6);
  t.ok(level.corridor.knockDoor.isOpen || level.corridor.knockDoor.burst, 'C-49 blows open');
  t.eq(info().health, before.health, 'braced with Shift: not hurt');
  input.simulate('ShiftLeft', false);
  await until(() => level.phase === 'roam', 8);
  t.ok(level.beat === 'run' && said.includes(LINES2.mistake), 'then the run: "It was holding the sea back."');
  t.ok(info().level > before.level + WATER2.mistake * 0.6, `the corridor takes the cabin's water (level ${before.level.toFixed(2)} -> ${info().level.toFixed(2)})`);
  t.near(level.water.rate, riseFor(WATER2.chase, level._trim), 1e-6, 'and from now on the water climbs the slope behind the hero');
  const w0 = info().waterline;
  await run(4);
  t.near(w0 - info().waterline, 4 * WATER2.chase, 0.8, `the waterline comes aft at about ${WATER2.chase} m/s`);

  // ---- 6a: the luggage blocks a walker, a jump clears it; afloat it gives way
  const lug = level.corridor.luggage;
  t.ok(lug.length === 3 && lug.every((l) => l.box.jumpable), 'three jumpable cases');
  level.debug.setWater(levelFor(0.2, CORRIDOR.luggage[0].x, level._trim)); // hold the water shallow there
  await run(0.2);
  t.ok(lug[0].box.enabled, 'in shallow water a case stands on the floor and blocks');
  level.debug.setWater(levelFor(0.6, CORRIDOR.luggage[0].x, level._trim));
  await run(0.2);
  t.ok(!lug[0].box.enabled && lug[0].object.position.y > 0.2, 'afloat, it rides the water: no longer a fixed obstacle');
  // ...but it is still THERE: a wading hero shoves it along, is held back by it, and gets through all three
  level.debug.setWater(levelFor(0.8, CORRIDOR.luggage[2].x, level._trim)); // all three afloat
  await run(0.2);
  const cx0 = lug[0].object.position.x;
  level.debug.teleport(cx0 + 0.8, lug[0].object.position.z * 0.3, AFT);
  await run(0.2);
  input.simulate('KeyW', true);
  let dragged = 1;
  await simulate(1.5, (dt) => {
    ui.update(dt);
    level.update(dt);
    input.endFrame();
    dragged = Math.min(dragged, level.player.drag);
  });
  t.ok(lug[0].object.position.x < cx0 - 0.25, `wading into a floating case shoves it along (${(cx0 - lug[0].object.position.x).toFixed(2)} m aft)`);
  t.ok(dragged <= 0.5, `the hero is held back while shoving (pace x ${dragged})`);
  t.ok(Math.abs(lug[0].object.rotation.y) < 4 && lug.every((l) => Math.abs(l.object.position.z) < CORRIDOR.halfZ), 'the case stays between the walls');
  await until(() => info().x < CORRIDOR.cart.x + 1.3, 25);
  input.simulate('KeyW', false);
  t.ok(info().x < CORRIDOR.cart.x + 1.3, 'the hero pushes through all three and reaches the cart: floating cases never trap');
  t.ok(lug.every((l) => l.object.position.x > CORRIDOR.cart.x + 0.5), 'the cases fetch up short of the jammed cart, not through it');
  level.debug.teleport(CORRIDOR.cart.x + 6.5, 0, AFT);
  await run(0.6);
  t.eq(level.player.drag, 1, 'clear of them, nothing holds the hero back');
  level.debug.setWater(levelFor(0, CORRIDOR.cart.x + 6, level._trim)); // the waterline a few metres short of the cart
  await run(0.2);

  // ---- 6b: the cart
  level.debug.teleport(CORRIDOR.cart.x + 1.0, 0, AFT);
  await run(0.4);
  t.ok(said.includes(LINES2.cart) && ui.state.mash, 'at the cart: the meter, and a word for it');
  input.simulate('ShiftLeft', true);
  input.simulate('KeyW', true);
  await run(CART.hold * 0.5);
  const half = info().cart;
  t.ok(half > 0.3 && half < 0.8 && level.hero.current === 'brace', `Shift and W held: the cart gives (${half.toFixed(2)})`);
  input.simulate('KeyW', false);
  await run(0.3);
  t.ok(info().cart < half, 'letting go lets it roll back');
  input.simulate('KeyW', true);
  await until(() => info().cart >= 1, 5);
  input.simulate('ShiftLeft', false);
  input.simulate('KeyW', false);
  await run(0.3);
  t.ok(info().cart >= 1 && level.player.inputEnabled && !ui.state.mash, 'shouldered aside: the way is open');

  // ---- 6c: the steam
  const steam = level.corridor.steam;
  await until(() => steam.on, STEAM.on + STEAM.off + 1);
  const hp = info().health;
  level.debug.teleport(CORRIDOR.steam.x, 0, AFT);
  await run(0.15);
  t.near(hp - info().health, 15, 0.5, 'walking into the jet costs 15 health');
  await run(1.0);
  t.ok(info().x > CORRIDOR.steam.x + 0.5, 'and a shove back the way the hero came');
  let cycles = 0;
  let last = steam.on;
  await simulate(2 * (STEAM.on + STEAM.off), (dt) => {
    ui.update(dt);
    level.update(dt);
    input.endFrame();
    if (steam.on !== last) cycles++;
    last = steam.on;
  });
  t.ok(cycles >= 3 && cycles <= 5, `it vents in pulses (${cycles} changes in two cycles)`);

  // ---- 6d: the fire door
  level.debug.setWater(null);
  level.debug.teleport(A.fireDoorStand.x + 0.4, 0, AFT);
  await run(0.3);
  t.eq(ui.state.prompt, 'Clear the fire door', 'F at the fire door');
  await tap('KeyF');
  t.eq(level.phase, 'firedoor', 'the fire door task');
  t.eq(getProgress().checkpoint, 'firedoor', 'checkpoint: before the fire door');
  await until(() => level.task === level.hoseTask, 5);
  await tap('KeyW'); // the wrong key first
  t.ok(level.hoseTask.restarts >= 0 && level.hoseTask.index === 0, 'a wrong key gets nowhere');
  await tap('KeyS');
  t.eq(level.hoseTask.index, 1, 'S: the hose loop comes off');
  await tap('KeyF');
  await tap('KeyW');
  t.ok(level.hoseTask.complete, 'F then W, each within a second: through');
  await until(() => level.phase === 'roam', 4);
  await run(1.5);
  t.ok(level.beat === 'steward' && info().fireDoor > 0.85, 'the doors stand open');

  // ---- beat 7: the steward
  level.debug.teleport(CORRIDOR.fireDoor.x - 1.0, 0, AFT);
  await run(0.3);
  t.ok(level.pell.group.visible && said.includes(LINES2.shout), 'a crewman with a lantern, ahead: "You! Steward!"');
  const px0 = level.pell.group.position.x;
  await run(3);
  t.ok(level.pell.group.position.x < px0 - 1.5, 'he goes on toward the stairs without looking round');
  await until(() => !level.pell.group.visible, 12);
  t.ok(!level.pell.group.visible && level.beat === 'stairs', 'and up them, out of sight');

  // ---- beat 8: the stairs
  level.water.rate = 0; // (so that what the surge itself adds can be measured)
  await run(WATER2.ease + 0.5);
  const lvA = info().level;
  level.debug.teleport(A.stairsFoot.x + 0.5, 0, AFT);
  await run(0.2);
  t.eq(level.phase, 'stairs', "at the foot of the stairs the surge takes the hero's legs");
  const hp2 = info().health;
  // one key alone is not a lunge
  input.simulate('KeyF', true);
  await run(0.3);
  input.simulate('KeyF', false);
  t.eq(level.phase, 'stairs', 'F alone does nothing');
  await run(LUNGE.window);
  t.ok(info().health < hp2 && level.phase !== 'climb', 'no lunge in time: swept back and hurt');
  await until(() => level.phase === 'roam', 6);
  await run(1.5);
  const lvB = info().level;
  t.ok(lvB > lvA + 0.15, `the surge brought the sea up with it (${(lvB - lvA).toFixed(2)} m)`);
  level.debug.teleport(A.stairsFoot.x + 0.5, 0, AFT);
  await run(0.2);
  t.eq(level.phase, 'stairs', 'again');
  await run(1.2);
  t.near(info().level, lvB, 0.01, 'a second try is the same water: missing again and again does not fill the corridor');
  // the player arrives with W held: holding it and pressing F is "together"
  input.simulate('KeyW', true);
  await run(0.3);
  t.eq(level.phase, 'stairs', 'W held alone is not yet the lunge');
  input.simulate('KeyF', true);
  await run(0.1);
  input.simulate('KeyW', false);
  input.simulate('KeyF', false);
  t.eq(level.phase, 'climb', 'W held and F pressed: a hand on the banister');
  t.ok(!ui.state.hud, 'the HUD is gone for the climb');
  await run(3);
  t.ok(said.includes(LINES2.tally), 'the tally marks: "C deck clear." Not quite.');
  await run(6);
  t.ok(level.hero.group.position.y > 0.8, `the hero climbs the stairs (${level.hero.group.position.y.toFixed(2)} m up)`);
  await real(1900);
  t.eq(level.phase, 'complete', 'the chapter is complete');
  t.ok(ui.state.complete && ui.state.complete.title === CHAPTERS[0].title && ui.state.complete.chapter === CHAPTERS[0].kicker, 'the results screen is the chapter\'s: Chapter One, The Cabin');
  t.ok(getTotals().some((c) => c.chapter === 1 && c.time > 0), 'the chapter total is recorded');
  ui.hideLevelComplete();
  ui.fade(0, 0);
  level.dispose();

  // ---- the checkpoints
  level = new Level2Corridor(g);
  await level.build();
  level.onRestart = (cp) => (restartedAt = cp);
  level.start({ checkpoint: 'firedoor' });
  await run(0.5);
  let ci = info();
  t.ok(level.phase === 'roam' && level.beat === 'firedoor' && Math.abs(ci.x - A.fireDoorStand.x) < 2, 'checkpoint "firedoor": the hero is at the fire door');
  t.ok(ci.cart >= 1 && level.corridor.knockDoor.isOpen && level.water.rate > 0, 'the cart is aside, C-49 is open, the water is coming');
  t.ok(ci.waterline > ci.x + 3 && ci.waterline < ci.x + 12, `the waterline is close behind (${(ci.waterline - ci.x).toFixed(1)} m)`);
  t.ok(ci.health >= HEALTH.retryMin, 'with the health of a retry');

  // ---- left at the fire door, the corridor fills and the hero drowns; the retry goes to the checkpoint
  getProgress(); // (the checkpoint saved in the first run is still the last one)
  level.water.rate = 0.25; // (hurry the sea for the test)
  await until(() => level.phase === 'dead', 60);
  t.eq(level.phase, 'dead', 'the corridor fills before the hero reaches the stairs');
  await real(2700);
  t.ok(ui.state.modal === 'gameover', 'game over');
  ui.hideGameOver();
  ui.fade(0, 0);
  level.dispose();

  level = new Level2Corridor(g);
  await level.build();
  level.start({ checkpoint: 'wedge' });
  await run(0.5);
  ci = info();
  t.ok(level.beat === 'knocking' && Math.abs(ci.x - KNOCK.x) < 3 && !level.corridor.knockDoor.isOpen && level.water.rate === 0, 'checkpoint "wedge": back before the wedge, the door shut, the water still');

  // ---- the mistake, not braced
  level.debug.skipTo('mistake');
  const hp3 = info().health;
  const x3 = info().x;
  await until(() => level.hero.current === 'knockdown', 4);
  await run(0.1);
  // (a retry starts below full health, which was coming back until the wave hit: 10 off, less what had returned)
  t.ok(hp3 - info().health > 4 && hp3 - info().health <= 10.01, `not braced: knocked down, 10 damage (${(hp3 - info().health).toFixed(1)} net of what had come back)`);
  await until(() => level.phase === 'roam' && level.beat === 'run', 12);
  t.ok(info().x > x3 + 2, `and swept toward the bow (${(info().x - x3).toFixed(1)} m)`);

  // ---- THE WATER DECIDES WHAT THE OBJECTS DO (the owner: "the objects interaction has to be logical")
  // before the mistake nothing drives the hero aft: at the cart there is a word, and no shoving
  level.debug.skipTo('sign');
  level.debug.teleport(CORRIDOR.cart.x + 1.0, 0, AFT);
  input.simulate('ShiftLeft', true);
  input.simulate('KeyW', true);
  await run(1.2);
  input.simulate('ShiftLeft', false);
  input.simulate('KeyW', false);
  t.ok(said.includes(LINES2.cartEarly) && info().cart === 0 && !ui.state.mash, 'before the mistake the cart is left alone: "Jammed solid. And the sign says the boat deck is forward."');
  // a steam pipe under water vents no steam
  level.debug.skipTo('steam');
  level.debug.setWater(levelFor(CORRIDOR.steam.y + 0.2, CORRIDOR.steam.x, level._trim));
  const hpS = info().health;
  level.debug.teleport(CORRIDOR.steam.x, 0, AFT);
  let vented = false;
  await simulate(STEAM.on + STEAM.off + 0.5, (dt) => {
    ui.update(dt);
    level.update(dt);
    input.endFrame();
    vented = vented || level.corridor.steam.on;
  });
  t.ok(!vented && info().health >= hpS, 'once the sea covers the burst pipe it is drowned: no jet, no scald');
  // the steward is not seen walking under water
  level.debug.skipTo('steward');
  level.debug.setWater(levelFor(0.9, A.pellStart.x, level._trim));
  level.debug.teleport(CORRIDOR.fireDoor.x - 1.0, 0, AFT);
  await run(0.4);
  t.ok(!level.pell.group.visible && level.beat === 'stairs', 'with the water already at the foot of the stairs there is no steward to see');
  // deep water at the stairs: the tally is under it, so nothing is read; the hero hauls out from the surface
  level.debug.skipTo('stairs');
  level.debug.setWater(levelFor(1.9, A.stairsFoot.x, level._trim));
  await run(2.5);
  t.ok(info().floating, 'afloat at the foot of the stairs');
  const tallyBefore = said.filter((l) => l === LINES2.tally).length;
  level.debug.teleport(A.stairsFoot.x + 0.5, 0, AFT);
  await run(0.3);
  t.eq(level.phase, 'stairs', 'the banister is still to be caught');
  input.simulate('KeyW', true);
  input.simulate('KeyF', true);
  await run(0.1);
  input.simulate('KeyW', false);
  input.simulate('KeyF', false);
  t.eq(level.phase, 'climb', 'caught');
  const y0 = level.hero.group.position.y;
  let lowest = y0;
  await simulate(3.5, (dt) => {
    ui.update(dt);
    level.update(dt);
    input.endFrame();
    lowest = Math.min(lowest, level.hero.group.position.y);
  });
  t.ok(y0 > 0.2 && lowest >= y0 - 0.02, `the hero starts at the surface (${y0.toFixed(2)} m up) and is never put down under the water`);
  t.ok(level.hero.group.position.y > y0 + 0.4, 'and climbs out of it up the stairs');
  t.eq(said.filter((l) => l === LINES2.tally).length, tallyBefore, 'the tally is under water: it is not read out');
  await real(6000); // (the ending runs on real timers and has grown a little longer)
  t.eq(level.phase, 'complete', 'the chapter completes from deep water too');
  ui.hideLevelComplete();
  ui.fade(0, 0);
  level.dispose();
  // a full corridor is full to the ceiling everywhere, the foot of the stairs included
  t.ok(depthAlong(WATER2.full, attitude2(1).trim, A.stairsFoot.x) > CORRIDOR.height + 0.2, `WATER2.full leaves no air at the stairs (${depthAlong(WATER2.full, attitude2(1).trim, A.stairsFoot.x).toFixed(2)} m under a ${CORRIDOR.height} m ceiling)`);

  level = new Level2Corridor(g);
  await level.build();
  level.start({});
  await run(0.3);

  // ---- every beat can be skipped to, and dispose leaves nothing running
  for (const beat of BEATS2) {
    t.ok(level.debug.skipTo(beat), `skipTo("${beat}")`);
    await run(0.2);
  }
  level.dispose();
  t.ok(ui.state.objectives.length === 0 && ui.state.health === null && !ui.state.hud, 'dispose() clears the HUD');
  await run(0.2); // an update after dispose is harmless
}
