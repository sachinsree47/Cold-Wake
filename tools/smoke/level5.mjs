// Contract tests for Part 5, "The Drowned Deck" (docs/story.md): the script data, and a whole playthrough of
// Level5Boat under Node: the live water, the fuse board, the wardrobe heaved over with the mouse, the boat pushed
// through the first doorway, Ward aboard, the paddle (steering, a doorway taken off the middle, a head left up, the
// heads down), what is afloat, the dummies, on their backs under the deck head, the lay-light's glass, the boy lifted
// through, the haul out of the well, the door; the checkpoints; the ways of losing.

import * as THREE from 'three';
import { DROWNED, PARTS } from '../../src/config.js';
import { setProfile } from '../../src/core/profile.js';
import { getProgress, resetProgress, beginPart, getFlag } from '../../src/core/progress.js';
import { Level5Boat } from '../../src/level/Level5Boat.js';
import { BEATS5, BOAT, CABLE, CHECKPOINTS5, DOMINO, FUSES, GAME_OVER5, GLASS, HEAVE, LEAK, LINES5, SEA, SHUT } from '../../src/level/script5.js';
import { simulate } from './_util.mjs';

const D = DROWNED;
const BOW = Math.PI / 2;
const TAN = Math.tan((D.trimDeg * Math.PI) / 180);
const BH2 = D.bulkheads[1];

export default async function (t) {
  // ================================================================================================ the data
  t.ok(PARTS[4].state === 'level5' && PARTS[4].chapter === 3 && PARTS[4].title === 'The Drowned Deck', 'the drowned deck is part 5, the first half of chapter 3 (state level5)');
  t.ok(CHECKPOINTS5.every((c) => BEATS5.includes(c)) && CHECKPOINTS5.length === 3, 'three checkpoints, each a beat');
  t.ok(!BEATS5.includes('under') && !BEATS5.includes('gap'), 'no swimming: nothing happens under water');
  t.ok(FUSES.need.length === 3 && FUSES.stay.includes(9), 'three switches of twelve; the gramophone stays on');
  t.ok(SEA.start > D.cable.x - 1.5 && SEA.start < D.cable.x, 'the cable hangs into the water just beyond its edge');
  // the clock: from climbing aboard to the lay-light, with room to spare for a first-timer
  const seconds = (SEA.retry.ride - SHUT) / SEA.rate;
  t.ok(seconds > 130 && seconds < 180, `afloat, the way to the lay-light stays open for ${Math.round(seconds)} s`);
  const door = D.door.top - (BH2 - SEA.retry.ride) * TAN;
  t.ok(door > 0.45 && door < 0.62, `the second doorway's top is ${door.toFixed(2)} m over the water: the boat goes under it, a head held up does not`);
  t.ok(SHUT < SEA.retry.well && SEA.flood < SHUT, 'under the lay-light the clock no longer shuts; the last surge floods on past it');
  for (const id of ['sign', 'live', 'board', 'dead', 'sure', 'no', 'cant', 'wont', 'wardrobe', 'boat', 'mirror', 'light', 'tip', 'heads', 'feet', 'leaks', 'hat', 'silk', 'bucket', 'bail', 'lurch', 'blocked', 'through', 'music', 'ceiling', 'rising', 'worse', 'window', 'cover', 'up', 'theBoat', 'gotYou', 'have', 'keep', 'noBoat', 'tapping']) {
    t.ok(typeof LINES5[id] === 'string' && LINES5[id].length > 1, `line "${id}"`);
  }

  // =============================================================================================== the part
  resetProgress();
  beginPart(3, true);
  setProfile({ gender: 'm', firstName: 'Elias' });
  const g = t.game();
  const input = g.input;
  const ui = g.ui;
  let level = new Level5Boat(g);
  await level.build();
  let restartedAt;
  level.onRestart = (cp) => (restartedAt = cp);
  let next = 0;
  level.onNextPart = () => next++;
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
  const tap = async (code) => {
    input.simulate(code, true);
    await run(0.05);
    input.simulate(code, false);
    await run(0.1);
  };
  const mouse = (down) => input.simulatePointer(NaN, NaN, down);
  const pointAt = (what) => {
    const s = level.debug.screen(what);
    input.simulatePointer(s.x, s.y);
    return s;
  };
  const click = async (what) => {
    pointAt(what);
    await run(0.05);
    mouse(true);
    await run(0.05);
    mouse(false);
    await run(0.3);
  };
  /** Strokes of the mouse: away from you (-1) or toward you (+1), the button as it is. */
  const stroke = async (n, dir) => {
    for (let k = 0; k < n; k++) {
      for (let f = 0; f < 11; f++) {
        const p = input.pointer;
        input.simulatePointer(p.x, p.y + 20 * dir);
        await run(1 / 60);
      }
      const p = input.pointer;
      input.simulatePointer(p.x, p.y - 220 * dir);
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
  const set = () => level.set;

  // ---- the dry end
  level.start({});
  await run(0.3);
  t.eq(level.phase, 'intro', 'the part opens on the passage');
  t.ok(set().cable.live === 1 && set().lamps.main === 1 && set().boat.righted === 0, 'the cable is live, the lamps alight, the wardrobe lies as it was washed up');
  t.near(info().line, SEA.start, 0.05, 'the sea meets the floor where the config says');
  t.ok(await until(() => level.phase === 'roam', 20), 'then the hero is free');
  t.ok(said.includes(LINES5.sign) && said.includes(LINES5.water) && said.includes(LINES5.live), '"Wireless. Forward." "It\'s all water." "That cable\'s live."');
  const line0 = info().line;
  await run(3);
  t.ok(info().line < line0 - 0.005, 'the sea creeps aft the whole time');
  const h0 = info().health;
  level.debug.teleport(info().line + 0.9, 0, BOW);
  await run(0.2);
  t.eq(level.phase, 'shock', 'wading into live water is a shock');
  t.near(info().health, h0 - CABLE.hurt, 0.6, '...that hurts');
  t.ok(await until(() => level.phase === 'roam', 8), 'thrown back out of it');

  // ---- the fuse board
  level.debug.teleport(D.fuse.x + 0.3, -0.6, Math.PI);
  await run(0.3);
  t.eq(ui.state.prompt, 'Open the fuse board', 'F at the board');
  await tap('KeyF');
  t.ok(await until(() => level.phase === 'fuses' && level.task === level.fuseTask, 8), 'the fuse board, close');
  await run(0.3);
  t.ok(input.pointerMode === 'aim', 'the mouse is a hand now');
  await click('fuse:9');
  t.ok(info().record && g.audio.music === 'waltz' && getFlag('gramophone') === true, 'the lounge gramophone: a dance tune, from now on');
  await click('fuse:3');
  await click('fuse:7');
  await click('fuse:11');
  t.ok(level.fuseTask.complete && set().cable.live === 0 && set().lamps.main === 0, 'the three that feed the passage: the cable is dead, the lamps out');
  t.ok(await until(() => level.phase === 'roam' && level.beat === 'wardrobe', 16), 'and the hero has the passage again');
  t.ok(said.includes(LINES5.dead) && said.includes(LINES5.sure) && said.includes(LINES5.no) && said.includes(LINES5.cant) && said.includes(LINES5.wont), '"It\'s dead." "Are you sure?" "No." "I can\'t swim." "You won\'t have to."');
  t.eq(getProgress().checkpoint, 'wardrobe', 'checkpoint: the cable dead');

  // ---- the wardrobe
  level.debug.teleport(set().boat.x - 1.0, set().boat.z + 0.2, BOW);
  await run(0.3);
  t.eq(ui.state.prompt, 'Heave the wardrobe over', 'F at the wardrobe');
  await tap('KeyF');
  t.ok(await until(() => level.phase === 'heave' && level.task === level.heaveTask, 8), 'both hands for it: the mouse');
  await run(0.4);
  let s = pointAt('wardrobe');
  t.ok(s.onScreen, 'its edge is in the picture');
  await run(0.1);
  mouse(true);
  await run(0.1);
  t.eq(level.heaveTask.phase, 'held', 'a hand on its edge, the button held');
  await stroke(5, -1);
  await run(0.15);
  const over = set().boat.righted;
  t.ok(over > 0.15 * HEAVE.lift && Math.abs(over - level.heaveTask.progress * HEAVE.lift) < 0.04, `pushing the mouse away heaves it up on to its edge (${over.toFixed(2)})`);
  {
    // her hands on its edge, the body doing the work: the palms where the level put them, she faces across it
    const e = new THREE.Vector3();
    set().boat.anchors.edge.getWorldPosition(e);
    const hl = level.hero.getBonePosition('handL', new THREE.Vector3());
    const hr = level.hero.getBonePosition('handR', new THREE.Vector3());
    t.ok(hl.distanceTo(e) < 0.4 && hr.distanceTo(e) < 0.4 && hl.distanceTo(hr) > 0.25, `both hands on the wardrobe's edge (${hl.distanceTo(e).toFixed(2)}, ${hr.distanceTo(e).toFixed(2)} m from its middle)`);
    t.ok(level.hero.handError('L') < 0.03 && level.hero.handError('R') < 0.03, `the palms reach it (${(level.hero.handError('L') * 100).toFixed(1)}, ${(level.hero.handError('R') * 100).toFixed(1)} cm)`);
    // and they stay on the same place on the wood, stroke after stroke, as it rises and as it sinks back
    const anchor = set().boat.anchors.edge;
    const local = (v) => anchor.worldToLocal(v.clone());
    const l0 = local(level._handL);
    let drift = 0;
    let err = 0;
    for (let k = 0; k < 4; k++) {
      await stroke(1, -1);
      await run(k === 2 ? 0.9 : 0.1); // (an uneven player: a pause in which it sinks back)
      anchor.updateWorldMatrix(true, false);
      drift = Math.max(drift, local(level._handL).distanceTo(l0));
      err = Math.max(err, level.hero.handError('L'), level.hero.handError('R'));
    }
    t.ok(drift < 0.005 && err < 0.03, `the palms stay on the same place on the wood (drift ${(drift * 100).toFixed(1)} cm, worst reach ${(err * 100).toFixed(1)} cm)`);
    t.eq(level.hero.current, 'liftEdge', 'heaving: liftEdge, her body under it');
  }
  mouse(false);
  await run(0.2);
  t.ok(set().boat.righted < over, 'let go, and it falls back');
  pointAt('wardrobe');
  await run(0.1);
  mouse(true);
  await run(0.1);
  level.debug.winTask();
  await run(0.1);
  mouse(false);
  t.ok(level.phase === 'launch' && ui.state.letterbox === true, 'the last shove: a film beat');
  {
    // it goes over in one movement, frame by frame: never back, never a jump
    let last = set().boat.righted;
    let worst = 0;
    let back = false;
    for (let k = 0; k < 120 && set().boat.righted < 1; k++) {
      await run(1 / 60);
      const r = set().boat.righted;
      worst = Math.max(worst, r - last);
      back ||= r < last - 1e-9;
      last = r;
    }
    t.ok(set().boat.righted === 1 && !back && worst < 0.08, `over on to its back in one movement (largest step ${worst.toFixed(3)} a frame)`);
  }
  t.ok(await until(() => info().boat.afloat && level.boat.roll === 0, 4), 'it rocks on the wave it made, and floats');
  t.ok(await until(() => level.phase === 'push', 20), 'the boy is in its bow; Ward at its stern');
  t.ok(said.includes(LINES5.wardrobe) && said.includes(LINES5.boat) && said.includes(LINES5.mirror), '"It\'s a wardrobe." "It\'s a boat." "It\'s got a mirror."');
  t.ok(info().tomWhere === 'boat' && level.tom.group.parent !== level.room, 'Tom rides the boat (his figure is on it)');

  // ---- pushed through the first doorway
  const px = info().boat.x;
  input.simulate('KeyW', true);
  await run(2);
  t.ok(info().boat.x > px + 0.6, `W wades it forward (${(info().boat.x - px).toFixed(2)} m in 2 s)`);
  t.ok(await until(() => level.phase === 'board' || level.phase === 'ride', 30), 'at the waist Ward climbs in');
  input.simulate('KeyW', false);
  t.ok(info().boat.x > D.bulkheads[0] + 0.5, 'through the first doorway by then');
  t.ok(await until(() => level.phase === 'ride', 8), 'aboard: the paddle');
  t.ok(info().boat.aboard && level.hero.group.parent !== level.room && said.includes(LINES5.tip), 'Ward rides the boat too: "Don\'t tip it!"');
  t.eq(getProgress().checkpoint, 'ride', 'checkpoint: aboard');
  // (the watertight door of the domino has its own tests below: here it is held open so the ride's own rules are tested)
  level.debug.door(0);
  level._dom.forced = true;
  t.ok(input.pointerMode === 'aim', 'the mouse is the paddle and the tiller');

  // ---- the paddle
  const r0 = info().boat.x;
  const l0 = info().line;
  pointAt('lane:0');
  await run(1.5);
  t.ok(Math.abs(info().boat.x - r0) < 0.1, 'it does not go by itself');
  mouse(true);
  await run(3);
  t.ok(info().boat.x > r0 + 0.8 && info().boat.v > 0.3, `the button paddles (${(info().boat.x - r0).toFixed(2)} m in 3 s)`);
  t.ok(info().line < l0 - 0.01, 'afloat the sea creeps on: the clock');
  level.debug.boatTo(14.5, 0);
  pointAt('lane:0.6');
  await run(2.5);
  t.ok(info().boat.z > 0.3, 'the mouse to the right steers it to starboard');
  level.debug.boatTo(14.2, info().boat.z);
  pointAt('lane:-0.6');
  await run(4);
  t.ok(info().boat.z < -0.3, 'and to the left, to port');
  // heads down, nobody paddles
  level.debug.boatTo(14.3, 0);
  pointAt('lane:0');
  await run(1.5);
  input.simulate('ShiftLeft', true);
  await run(0.6);
  const dx0 = info().boat.x;
  await run(2.5);
  t.ok(info().boat.x < dx0 + 0.6 && info().boat.v < 0.15, 'nobody paddles with their head on their knees: the boat only drifts, and loses way');
  input.simulate('ShiftLeft', false);
  await run(0.5);

  // ---- a wardrobe is not a boat
  t.ok(info().bilge > 0.1 && info().held === 'paddle', `it leaks: water in the boat (${info().bilge.toFixed(2)})`);
  t.ok(g.ui.state.bilge !== null && Math.abs(g.ui.state.bilge - info().bilge) < 0.02 && g.ui.state.buddy === null, 'a gauge says how much water is in the boat (not a pair of lungs)');
  level.debug.bilge(0.05);
  level._lurchT = -1; // (the steering above may have taken it past the place already)
  level.debug.boatTo(LEAK.lurchAt - 0.3, 0);
  const l1 = info().line;
  t.ok(await until(() => info().lurched, 6), 'the ship lurches under the boat');
  t.ok(info().bilge > 0.35 && info().line < l1 - SEA.lurch * 0.9, 'a good deal of the sea comes in, and the edge jumps aft');
  t.ok(said.includes(LINES5.lurch) && toasts.some((x) => /bail/i.test(x)), '"Hold on!", and the game says: hold F to bail');
  await run(4.2);
  t.ok(level.boat.roll === 0 && level.boat.pitch === 0, 'the boat settles again');
  // awash, it hardly moves
  level.debug.bilge(0.95);
  level.debug.boatTo(14.3, 0);
  await run(1);
  const hx = info().boat.x;
  await run(2);
  t.ok(info().boat.x < hx + 0.35, `full of water it hardly moves (${(info().boat.x - hx).toFixed(2)} m in 2 s)`);
  // bailing
  mouse(false);
  const wet = info().bilge;
  input.simulate('KeyF', true);
  await run(3);
  t.ok(info().bailing && info().held === 'hat' && info().hatfuls >= 2, `F: Ward bails with the hat (${info().hatfuls} hatfuls in 3 s)`);
  t.ok(info().bilge < wet - 0.35, `and the water goes down (${wet.toFixed(2)} -> ${info().bilge.toFixed(2)})`);
  t.ok(said.includes(LINES5.hat) && said.includes(LINES5.feet), '"My feet are wet." "Give me that hat."');
  mouse(true);
  const bx = info().boat.x;
  await run(1.5);
  t.ok(info().boat.x < bx + 0.15, 'nobody paddles while bailing');
  input.simulate('KeyF', false);
  await run(0.5);
  t.ok(!info().bailing && info().held === 'paddle', 'F let go: the paddle again');
  level.debug.bilge(0.05);
  mouse(false);
  // what is afloat is shoved aside
  const fl = set().floaters;
  const first = fl.items.find((q) => q.kind !== 'dummy');
  t.ok(!!first, 'there are things afloat in the way');
  level.debug.boatTo(first.x - 1.6, first.z);
  await run(0.1);
  const fx = first.x;
  pointAt(`lane:${first.z.toFixed(2)}`);
  mouse(true);
  await run(3);
  t.ok(first.x > fx + 0.1 || Math.abs(first.z - info().boat.z) > 0.5, 'run into, it is shoved along or aside');

  // ---- the pipe across the passage: as low over the water as a kneeling head
  const PIPE = set().lowThings[0];
  t.ok(PIPE && PIPE.y - set().water.levelAt(PIPE.x) < 0.8, `the pipe at ${PIPE.x} hangs ${(PIPE.y - set().water.levelAt(PIPE.x)).toFixed(2)} m over the water`);
  level.debug.boatTo(PIPE.x - 1.6, 0);
  pointAt('lane:0');
  mouse(true);
  const hp = info().health;
  t.ok(await until(() => level.phase === 'bump', 10), 'a head held up meets the pipe');
  t.ok(info().health < hp - 2 && toasts.some((x) => /pipe/i.test(x)), '...that hurts, and the game says: a pipe, heads down');
  t.ok(await until(() => level.phase === 'ride', 4), 'and on');
  level.debug.boatTo(PIPE.x - 1.6, 0);
  await until(() => info().boat.x - 0.45 > PIPE.x - 0.6, 10);
  input.simulate('ShiftLeft', true);
  await until(() => info().boat.x - 0.45 > PIPE.x + 0.3, 10);
  input.simulate('ShiftLeft', false);
  t.ok(info().boat.x - 0.45 > PIPE.x && level.phase === 'ride', 'under it with heads down');
  mouse(false);

  // ---- the second doorway
  // off the middle: a scrape, and no way through
  level.debug.boatTo(BH2 - 1.4, 0.5);
  pointAt('lane:0.5');
  mouse(true);
  await until(() => toasts.some((x) => /middle/i.test(x)), 20);
  await run(0.3);
  t.ok(info().boat.x < BH2 - 0.9 && toasts.some((x) => /middle/i.test(x)), 'taken off the middle, the bow meets the bulkhead');
  // through the middle with heads up: Ward's head meets the top
  level.debug.bilge(0.05); // (bailed out: it is not the water in it that holds it back here)
  level.debug.boatTo(BH2 - 1.4, 0);
  pointAt('lane:0');
  const h1 = info().health;
  t.ok(await until(() => level.phase === 'bump', 8), 'through the middle with his head up: it meets the top of the doorway');
  t.ok(info().health < h1 - BOAT.head + 2 && toasts.some((x) => /SHIFT/.test(x)), '...that hurts, and the game says: hold Shift');
  t.ok(await until(() => level.phase === 'ride', 4), 'and on');
  // heads down
  level.debug.boatTo(BH2 - 1.42, 0);
  await run(0.2);
  t.ok(await until(() => info().boat.x > BH2 - 1.38, 6), 'toward it again');
  input.simulate('ShiftLeft', true);
  await run(0.6);
  t.ok(info().boat.duck > 0.8 && level.hero.current === 'duckBoat', 'Shift: heads down');
  // (a tap of the paddle, down again: the way a person takes a doorway)
  for (let k = 0; k < 40 && info().boat.x < BH2 + 1.2; k++) {
    input.simulate('ShiftLeft', false);
    await run(0.35);
    if (info().boat.x > BH2 - 1.45) input.simulate('ShiftLeft', true);
    await run(info().boat.x > BH2 - 1.45 ? 1.2 : 0.2);
  }
  input.simulate('ShiftLeft', false);
  t.ok(info().boat.x > BH2 + 1.0 && level.phase !== 'bump', `under the doorway with heads down (boat at ${info().boat.x.toFixed(1)})`);
  t.ok(said.includes(LINES5.heads), '"Heads down!"');

  // ---- the last compartment, choked with what has floated out of the cabins (no figures: the owner's word)
  t.ok(await until(() => info().sawJam, 20), 'the torch finds the passage full of furniture and luggage');
  t.ok(await until(() => said.includes(LINES5.through), 6), '"It\'s blocked!" "It\'s furniture. We go through it."');
  t.ok(said.includes(LINES5.blocked), 'the boy said it first');
  t.ok(await until(() => said.includes(LINES5.music), 6), 'and with the record playing: "Somebody left the music on."');
  t.ok(fl.items.every((q) => q.kind !== 'dummy'), 'nobody stands in the water');
  t.ok(fl.items.filter((q) => q.x > BH2).length >= 4, 'several things are afloat beyond the second doorway');

  // ---- under the deck head
  t.ok(await until(() => level.phase === 'crawl', 40), 'the deck head comes down: on their backs');
  mouse(false);
  t.ok(level.beat === 'ceiling' && level.task === level.crawlTask && info().pose === 'lie' && level.hero.current === 'lieWalk', 'palms on the boards');
  t.ok(set().water.levelAt(info().boat.x + 0.95) > D.height - BOAT.lie - 0.02, 'there is no room to kneel here');
  const c0 = info().boat.x;
  mouse(true);
  await run(0.1);
  await stroke(6, 1);
  t.ok(info().boat.x > c0 + 0.2 && level.crawlTask.progress > 0.1, `stroke by stroke the boat is walked along (${(info().boat.x - c0).toFixed(2)} m)`);
  // the clock
  const room = info().room;
  t.ok(room > BOAT.room && room < 0.6, `air under the deck head at the well: ${room.toFixed(2)} m, and shrinking`);
  level.debug.winTask();
  await run(0.3);
  mouse(false);
  t.ok(level.phase === 'glass' && level.beat === 'well' && Math.abs(info().boat.x - (D.well.x1 - 1.0)) < 0.2, 'under the lay-light');
  t.eq(getProgress().checkpoint, 'well', 'checkpoint: under the lay-light');
  t.ok(said.includes(LINES5.ceiling) && said.includes(LINES5.window), '"The ceiling\'s coming down." "There\'s a window in the roof."');

  // ---- the glass
  t.ok(level.task === level.glassTask && !set().laylight.broken, 'the glass is whole');
  s = pointAt('glass');
  t.ok(s.onScreen, 'it is in the picture');
  for (let k = 0; k < GLASS.blows + 2 && !level.glassTask.complete; k++) {
    pointAt('glass');
    await run(0.2);
    mouse(true);
    await run(GLASS.windup + 0.25);
    mouse(false);
    await run(0.9);
  }
  t.ok(level.glassTask.complete && set().laylight.broken, `${GLASS.blows} blows from below: the glass comes down`);
  t.ok(level.phase === 'lift' || level.phase === 'hang', 'and the boy goes up through it');
  t.ok(await until(() => level.phase === 'hang', 20), 'he is out; the boat goes from under Ward');
  t.ok(info().tomWhere === 'upper' && level.tom.group.parent === level.room && said.includes(LINES5.up) && said.includes(LINES5.theBoat), '"Up you go." "The boat!"');
  t.ok(level.beat === 'out' && level.task === level.haulTask && !info().boat.aboard, 'Ward hangs from the rim');

  // ---- out of the well
  const w0 = info().line;
  await run(1);
  t.ok(info().line < w0 - 0.2, 'the well is filling under him');
  s = pointAt('rim');
  t.ok(s.onScreen, 'the rim is in the picture');
  await run(0.1);
  mouse(true);
  await run(0.1);
  t.eq(level.haulTask.phase, 'held', 'a hand on the rim, the button held');
  await stroke(4, 1);
  t.ok(level.haulTask.progress > 0.1 && said.includes(LINES5.gotYou), 'hauling: "I\'ve got you!"');
  const hh = info().health;
  mouse(false);
  await run(0.2);
  t.ok(info().health < hh - 3 && level.haulTask.phase === 'reach', 'let go, and he drops back in: that hurts');
  pointAt('rim');
  await run(0.1);
  mouse(true);
  await run(0.1);
  level.debug.winTask();
  await run(0.1);
  mouse(false);
  t.eq(level.phase, 'out', 'over the rim');
  t.ok(await until(() => level.phase === 'roam' && info().upper, 20), 'and on his feet on the deck above');
  t.ok(said.includes(LINES5.have) && said.includes(LINES5.keep) && said.includes(LINES5.noBoat), '"You have." "Can we keep the boat?" "No."');
  t.ok(Math.abs(info().y - set().upper.floorY) < 0.05 && level.player.collision === set().upper.collision && input.pointerMode === 'look', 'walking the deck above, the mouse the camera\'s again');

  // ---- the door
  const door5 = new THREE.Vector3();
  set().upper.anchors.doorStand.getWorldPosition(door5);
  set().group.worldToLocal(door5);
  level.debug.teleport(door5.x - 0.4, door5.z, BOW);
  await run(0.5);
  t.eq(ui.state.prompt, 'Open the door', 'F at the door marked WIRELESS');
  t.ok(await until(() => said.includes(LINES5.tapping), 4), '"Someone\'s in there. I can hear tapping."');
  await tap('KeyF');
  t.ok(await until(() => level.phase === 'complete', 12), 'through it');
  t.eq(next, 1, 'the chapter runs straight on into the wireless room');
  level.dispose();
  t.ok(input.pointerMode === 'look', 'dispose gives the mouse back');

  // ================================================================================ the checkpoints, the losses
  level = new Level5Boat(g);
  await level.build();
  level.start({ checkpoint: 'wardrobe' });
  await run(0.3);
  t.ok(level.phase === 'roam' && level.beat === 'wardrobe' && level.set.cable.live === 0 && level.set.boat.righted === 0, "a retry at 'wardrobe': the cable dead, the wardrobe still to heave over");
  t.ok(info().record && g.audio.music === 'waltz', 'and the gramophone is still playing');
  level.dispose();

  level = new Level5Boat(g);
  await level.build();
  level.start({ checkpoint: 'ride' });
  await run(0.5);
  t.ok(level.phase === 'ride' && info().boat.aboard && level.set.boat.righted === 1, "a retry at 'ride': aboard, paddle in hand");
  // the way shuts
  level.debug.setLine(SHUT + 0.02);
  level.debug.setLine(null);
  await run(10);
  t.ok(level.phase === 'dead' && level.gameOver.reason === GAME_OVER5.shut, 'too slow: the deck head comes down to the water before the lay-light is reached');
  level.dispose();

  level = new Level5Boat(g);
  await level.build();
  level.start({ checkpoint: 'well' });
  await run(0.5);
  t.ok(level.phase === 'glass' && level.beat === 'well' && info().boat.aboard, "a retry at 'well': under the lay-light, the glass whole");
  await run(30);
  t.ok(level.phase === 'glass', 'under the lay-light the clock no longer shuts the way');
  level.dispose();
  t.ok(restartedAt === undefined || restartedAt === null || typeof restartedAt === 'string', '(onRestart is only called from the menus)');
  // ======================================================================= THE DOMINO PROTOCOL: the board decides
  {
    resetProgress();
    beginPart(3, true);
    level = new Level5Boat(g);
    await level.build();
    level.start({ checkpoint: null });
    await run(0.2);
    level.debug.skipTo('fuses');
    t.ok(await until(() => level.phase === 'fuses' && level.task === level.fuseTask, 10), 'domino: at the board');
    await run(0.3);
    const dom = () => level.debug.info().domino;
    // LAMPS first: dark, and the board is read only in the torch
    await click('fuse:3');
    t.ok(!dom().lamps && level.set.lamps.main === 0 && /torch/i.test(dom().chain.lamps), `3 LIGHTING MAIN off: dark; the strip says "${dom().chain.lamps}"`);
    t.ok(ui.state.chain && ui.state.chain.length >= 1, 'the chain strip is on screen');
    pointAt('fuse:12');
    await run(0.05);
    t.ok(/dark/i.test(level._cursorLabel), `in the dark a switch the light has not found cannot be read ("${level._cursorLabel}")`);
    await run(2.5);
    t.ok(!/dark/i.test(level._cursorLabel) && /12/.test(level._cursorLabel), 'held still, the torch finds it and it can be read');
    // put it back, and off again
    await click('fuse:3');
    t.ok(dom().lamps && level.set.lamps.main === 1 && level.fuseTask.done === 0 && level.set.cable.live === 1, 'a thrown circuit clicked again is put back: the lamps on, the cable live');
    await click('fuse:3');
    // PUMP: the sea faster, the junction box sooner; the outcome depends on where the water is
    const l0 = info().line;
    await click('fuse:7');
    t.ok(!dom().pump && /faster/.test(dom().chain.pump) && /junction/i.test(dom().chain.pump), `7 BILGE PUMP off: "${dom().chain.pump}"`);
    // MAGNET with the pump OFF: a big backup is coming
    await click('fuse:11');
    t.ok(!dom().magnet && /PUMP IS OFF/.test(dom().chain.magnet), `11 W.T. DOOR MAGNET off with the pump off: "${dom().chain.magnet}"`);
    t.ok(level.fuseTask.complete && level.set.cable.live === 0, 'all three out: the cable is dead');
    t.deepEq?.(dom().order, [3, 7, 11]);
    t.ok(dom().order.join() === '3,7,11', `the order is kept (${dom().order.join(' ▸ ')})`);
    await run(40);
    t.ok(info().line < l0 - 0.15, `with the pump off the sea's edge creeps further and faster before the launch (${l0.toFixed(2)} -> ${info().line.toFixed(2)})`);
    t.ok(dom().door === 0, 'the catch still holds it for a while (ticking)');
    await run(25);
    t.ok(dom().door > 0.3 && dom().door < 1, `then the door swings shut (${dom().door.toFixed(2)})`);
    await run(20);
    t.ok(dom().door === 1 && /SHUT/.test(dom().chain.magnet), 'shut: it dams the passage');
    await run(30);
    t.ok(dom().backup > 0.4, `the pump off: the sea piles up behind it (backup ${dom().backup.toFixed(2)})`);
    // the junction box: the sea reaches it, the green lamps go
    level.debug.setLine(DOMINO.junctionX - 0.01);
    await run(0.2);
    level.debug.setLine(null);
    t.ok(dom().junction && level.set.lamps.emergency === 0 && /GREEN LAMPS ARE OUT/.test(dom().chain.pump), 'the sea at the junction box: it shorts, the green lamps go out (pitch dark but for the torch)');
    // the ride: the shut door stops the boat and must be forced; the surge ships water
    level.debug.skipTo('ride');
    await run(0.3);
    level.debug.door(1, 60);
    level._dom.forced = false;
    level._dom.backup = 1;
    level._dom.junction = false; // (the door test by itself)
    level.debug.bilge(0.05, { lurch: false });
    level.debug.boatTo(BH2 - 1.25, 0);
    pointAt('lane:0');
    mouse(true);
    t.ok(await until(() => level.phase === 'force', 8), 'the shut watertight door stops the boat: force it');
    const easy = level.forceTask.perPx;
    await stroke(3, -1);
    t.ok(level.forceTask.progress > 0 && level.forceTask.progress < 1, `real strokes of the mouse heave at it (${level.forceTask.progress.toFixed(2)})`);
    const w0 = info().bilge;
    t.ok(await (async () => { for (let k = 0; k < 60 && level.phase === 'force'; k++) await stroke(1, -1); return level.phase === 'ride'; })(), 'it gives');
    t.ok(info().bilge > w0 + 0.3 && dom().forced && /surge/.test(dom().chain.ride), `the surge carries the boat through and ships water (${w0.toFixed(2)} -> ${info().bilge.toFixed(2)})`);
    mouse(false);
    level.dispose();
    // the same click, another situation: the magnet cut with the pump still running is a small backup, a light door
    resetProgress();
    level = new Level5Boat(g);
    await level.build();
    level.start({ checkpoint: null });
    await run(0.2);
    level.debug.skipTo('fuses');
    await until(() => level.phase === 'fuses' && level.task === level.fuseTask, 10);
    await run(0.3);
    await click('fuse:11');
    t.ok(/pump still runs/.test(dom().chain.magnet), `11 off with the pump running: "${dom().chain.magnet}"`);
    await click('fuse:7');
    // the pump cut when the water is already at the junction box: it shorts at once
    level.debug.setLine(DOMINO.junctionX - 0.02);
    await run(0.1);
    level.debug.setLine(null);
    const jun = dom().junction;
    t.ok(jun, 'the water at the box: the junction has gone');
    await click('fuse:3');
    t.ok(/already gone/.test(dom().chain.lamps), `the lamps cut after the junction has gone: no light at all ("${dom().chain.lamps}")`);
    t.ok(dom().order.join() === '11,7,3', 'the order: door, pump, lamps');
    level.dispose();
    // the magnet cut LAST and quick with the wardrobe: the door is not yet shut, and they slip under it
    resetProgress();
    level = new Level5Boat(g);
    await level.build();
    level.start({ checkpoint: null });
    await run(0.2);
    level.debug.skipTo('ride');
    await run(0.3);
    level._dom.forced = false;
    level.debug.door(0.25);
    level.debug.bilge(0.05, { lurch: false });
    level.debug.boatTo(BH2 - 1.25, 0);
    pointAt('lane:0');
    mouse(true);
    input.simulate('ShiftLeft', true);
    await until(() => info().boat.x > BH2 + 1.0 || level.phase === 'force', 12);
    input.simulate('ShiftLeft', false);
    mouse(false);
    t.ok(level.phase !== 'force' && dom().slipped && info().boat.x > BH2, 'the door a quarter shut: quick enough, they shove past the leaf and through');
    level.dispose();
    // fairness: the worst order (the pump first: the sea at its furthest at the launch) still leaves the lay-light in reach
    const worst = (SEA.start - DOMINO.leastOff - SEA.lurch - SHUT) / SEA.rate;
    t.ok(worst > 100, `the worst order still leaves ${Math.round(worst)} s afloat to reach the lay-light (a first-timer needs about 90)`);
  }

}
