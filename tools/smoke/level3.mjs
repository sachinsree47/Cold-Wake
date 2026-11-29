// Contract tests for Part 3, "The Lift Shaft" (docs/story.md): the script data, and a whole playthrough of
// Level3Lift under Node: the banging, the gate, the fire axe, the lock, the climb down (a rusted hold, the water),
// the cage and the boy hauled up through the hatch, the brake, the ride (every cue), the jump, the doors and what is
// behind them; the checkpoints; the ways of losing.

import * as THREE from 'three';
import { CHAPTERS, LOBBY, PARTS, partInfo } from '../../src/config.js';
import { setProfile } from '../../src/core/profile.js';
import { getProgress, getTotals, resetProgress, beginPart } from '../../src/core/progress.js';
import { Level3Lift, RIDE_CUES, RIDE_TIMES } from '../../src/level/Level3Lift.js';
import { BEATS3, BRAKE, CHECKPOINTS3, CLIMB, FLOOD, GAME_OVER3, LINES3, LOCK, RIDE, SHAFT, WELL } from '../../src/level/script3.js';
import { simulate } from './_util.mjs';

const A = LOBBY.anchors;
const STUCK = -LOBBY.lift.stuckBelow;

export default async function (t) {
  // ================================================================================================ the data
  t.ok(PARTS[2].state === 'level3' && PARTS[2].chapter === 2 && PARTS[2].title === 'The Lift Shaft' && CHAPTERS[1].parts.join() === '3,4', 'the lift shaft is part 3, the first half of chapter 2 (state level3)');
  t.ok(partInfo(3).next === PARTS[3] && partInfo(4).next === null, 'part 3 runs on into part 4; part 4 ends the chapter');
  t.ok(CHECKPOINTS3.every((c) => BEATS3.includes(c)) && CHECKPOINTS3.length === 3, 'three checkpoints, each a beat');
  t.ok(SHAFT.start < STUCK - 0.5, 'the water in the well starts under the car');
  const allowed = (STUCK + SHAFT.chest - SHAFT.start) / SHAFT.rate;
  t.ok(allowed > 220 && allowed < 420, `a player has ${Math.round(allowed)} s to reach the boy (the water never waits, but a first-timer can do it)`);
  t.ok(LOCK.blows === 2 && BRAKE.blows === 3 && CLIMB.reach === 2, 'two blows for the lock, three for the brake; two holds of reach');
  t.ok(RIDE_CUES.map((c) => c.id).join() === 'pour,tom,joist,jump' && RIDE_CUES[3].fatal === true, 'the ride: the pour, Tom, the joist, the jump (the only one that loses the part)');
  t.ok(RIDE_CUES.every((c, i) => i === 0 || c.at > RIDE_CUES[i - 1].at + RIDE_CUES[i - 1].window - 0.01), 'the cues come one after another');
  t.ok(RIDE_TIMES.jam > 3.5 && RIDE_TIMES.jam < 6 && RIDE_TIMES.jumpTo - RIDE_TIMES.jumpFrom > 0.35, `the ride up lasts ${RIDE_TIMES.jam.toFixed(1)} s; the jump has ${(RIDE_TIMES.jumpTo - RIDE_TIMES.jumpFrom).toFixed(2)} s`);
  for (const id of ['banging', 'ask', 'stuck', 'locked', 'open', 'birdFirst', 'name', 'lift', 'aDeck', 'jump', 'again', 'no', 'chalk', 'parrot1']) t.ok(typeof LINES3[id] === 'string' && LINES3[id].length > 2, `line "${id}"`);

  // =============================================================================================== the part
  resetProgress();
  beginPart(2, true);
  setProfile({ gender: 'f', firstName: 'Ada' });
  const g = t.game();
  const input = g.input;
  const ui = g.ui;
  let level = new Level3Lift(g);
  await level.build();
  let restartedAt;
  let next = 0;
  level.onRestart = (cp) => (restartedAt = cp);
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
  /** Wait in REAL time (the UI's fades run on the wall clock), stepping the level meanwhile. */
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
    await run(0.12);
  };
  const mouse = (down) => input.simulatePointer(NaN, NaN, down);
  const local = (object) => level._local(object, new THREE.Vector3());
  const point = (v) => level.debug.point(v.x, v.y, v.z);
  /** One blow of the axe on a mark: wind up, let go. */
  const blow = async (mark, seconds = 0.75) => {
    point(local(mark));
    mouse(true);
    await run(seconds);
    point(local(mark));
    mouse(false);
    await run(0.1);
  };
  /** Stroke the mouse toward the player `n` times with the button held (each stroke about 220 px). */
  const stroke = async (n, axis = 'y') => {
    for (let k = 0; k < n; k++) {
      for (let f = 0; f < 11; f++) {
        const p = input.pointer;
        input.simulatePointer(p.x + (axis === 'x' ? 20 : 0), p.y + (axis === 'y' ? 20 : 0));
        await run(1 / 60);
      }
      const p = input.pointer;
      input.simulatePointer(p.x - (axis === 'x' ? 220 : 0), p.y - (axis === 'y' ? 220 : 0));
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

  // ---- beat: the dark lobby
  level.start({});
  await run(0.5);
  t.ok(level.phase === 'roam' && level.beat === 'arrive', 'the part opens with the hero free in the lobby');
  t.ok(ui.state.card && ui.state.card.title === CHAPTERS[1].title && ui.state.card.subtitle === PARTS[2].title, 'the card: chapter 2, "Someone Inside", The Lift Shaft');
  t.ok(level.hero.female === true && level.hero.lifebelt === true, 'the chosen character, still in the lifebelt');
  t.ok(info().tomWhere === 'car' && level.tom.group.parent === level.lobby.lift.cage, 'Tom is in the car (his figure rides with it)');
  t.near(info().car, STUCK, 0.01, 'the car is stuck two decks down');
  t.ok(level.debug.holds().length >= 8 && level.debug.holds().some((h) => !h.ok), `the climb has ${level.debug.holds().length} holds, some of them rusted through`);
  const shaft0 = info().shaft;
  await run(4);
  t.ok(said.includes(LINES3.banging), 'the banging: "Not again."');
  t.ok(info().shaft > shaft0 && info().well > WELL.start, 'both waters are rising from the first second');

  // ---- beat: the gate
  level.debug.teleport(A.gateStand.x, A.gateStand.z - 0.5, 0);
  await run(0.3);
  t.eq(ui.state.prompt, 'Look into the shaft', 'F at the lift gate');
  await tap('KeyF');
  t.ok(level.phase === 'gate' && !level.player.inputEnabled, 'the scene at the gate takes the hero');
  t.ok(await until(() => level.beat === 'axe' && level.phase === 'roam', 30), 'it ends with the hero free again: the gate is locked, the axe to find');
  for (const id of ['ask', 'stuck', 'someone', 'locked']) t.ok(said.includes(LINES3[id]), `said: "${LINES3[id]}"`);
  t.ok(level.torch.on > 0.95 && info().gate === 0, 'the torch is full on far below; the gate has not moved');

  // ---- beat: the fire axe
  level.debug.teleport(A.axeStand.x, A.axeStand.z + 0.5, Math.PI);
  await run(0.3);
  t.eq(ui.state.prompt, 'Break the glass', 'F at the red case');
  await tap('KeyF');
  t.ok(await until(() => level.beat === 'lock' && level.phase === 'roam', 12), 'the glass is broken and the axe taken');
  t.ok(level.lobby.axeCase.broken && info().axe === 'hand' && level.axe.group.visible, 'the axe is in the hero\'s hand');
  await run(0.2);
  const hand = level.room.worldToLocal(level.hero.getBonePosition('handR', new THREE.Vector3()));
  t.ok(level.axe.group.position.distanceTo(hand) < 0.4, 'drawn in that hand, not left in its case and not vanished');

  // ---- beat: the lock
  level.debug.teleport(A.gateStand.x, A.gateStand.z - 0.5, 0);
  await run(0.3);
  t.eq(ui.state.prompt, 'Break the lock', 'F at the gate, axe in hand');
  await tap('KeyF');
  t.ok(await until(() => level.phase === 'lock' && level.task === level.lockTask, 8), 'the axe on the gate\'s lock');
  await run(0.2);
  t.ok(input.pointerMode === 'aim' && ui.state.mash, 'the mouse is a hand now; the task meter is up');
  const lock = level.lobby.lift.lock;
  // off the mark
  level.debug.point(A.gateStand.x - 2, 1.0, A.gateStand.z);
  mouse(true);
  await run(0.75);
  mouse(false);
  await run(0.1);
  t.ok(level.lockTask.blowsLeft === 2 && level.lockTask.slips === 1 && !lock.broken, 'a blow off the mark does nothing');
  await blow(lock.anchor);
  t.ok(level.lockTask.blowsLeft === 1, 'a blow on the mark');
  t.ok(ui.state.cursor && ui.state.cursor.state, 'the hand\'s ring follows the mouse');
  await run(0.3);
  await blow(lock.anchor);
  t.ok(level.lockTask.complete && lock.broken, 'the second breaks the lock');
  t.ok(await until(() => info().gate > 0.9, 5), 'the gate folds open');
  t.eq(getProgress().checkpoint, 'climb', 'the checkpoint is saved');
  t.ok(said.includes(LINES3.open), '"I\'m coming down."');

  // ---- beat: the climb
  t.ok(await until(() => level.phase === 'climb' && level.task === level.climbTask, 12), 'on to the ladder: the climb begins');
  t.ok(info().rigged && Math.abs(info().hero.x - (LOBBY.shaft.x1 - 0.36)) < 0.25 && info().hero.z > LOBBY.halfZ, 'the hero is in the well, on the ladder on its bow wall');
  t.ok(info().axe === 'back', 'the axe is slung on the back');
  await run(0.3);
  t.ok(ui.state.spots > 0, 'the holds within reach are marked');
  const climb = level.climbTask;
  const holds = level.debug.holds();
  // a rusted hold breaks in the hand
  const health0 = level.health.value;
  let brokeOne = false;
  for (let guard = 0; guard < 60 && level.phase === 'climb'; guard++) {
    if (climb.cueState !== 'idle') {
      // the water: cling
      mouse(true);
      await until(() => climb.cueState === 'idle' || level.phase !== 'climb', 6);
      mouse(false);
      await run(0.1);
      continue;
    }
    if (climb.shaken > 0) {
      await run(climb.shaken + 0.05);
      continue;
    }
    // the furthest sound hold in reach; once, on purpose, a rusted one
    let pick = -1;
    let bad = -1;
    for (let i = climb.at + 1; i < holds.length; i++) {
      if (!climb.canReach(holds[i].id)) continue;
      if (holds[i].ok) pick = i;
      else bad = i;
    }
    const go = !brokeOne && bad >= 0 ? bad : pick;
    if (go < 0) {
      await run(0.2);
      continue;
    }
    level.debug.pointHold(go);
    await run(0.05);
    mouse(true);
    await run(0.05);
    mouse(false);
    if (go === bad && !brokeOne) {
      brokeOne = true;
      await run(0.1);
      t.ok(climb.broken.has(holds[bad].id) && level.health.value < health0 && said.includes(LINES3.broke), 'a rusted hold breaks in the hand: hurt, "Rusted through."');
    }
    await run(CLIMB.minInterval + 0.08);
  }
  t.ok(brokeOne, '(the climb had a rusted hold in reach)');
  t.ok(climb.complete, 'down the ladder to the car\'s roof');
  t.ok(climb.slips <= 3, `(${climb.slips} slips on the way)`);

  // ---- beat: the hatch
  t.ok(await until(() => level.phase === 'cage' && level.task === level.cageTask, 15), 'on the roof: the hatch is open, the cage held up');
  t.ok(level.lobby.lift.hatch.open > 0.9 && said.includes(LINES3.birdFirst), 'the hatch thrown back; "Him first."');
  t.ok(Math.abs(info().hero.y - level.lobby.lift.roofY) < 0.3, 'the hero is on the car\'s roof');
  // a grab off the mark misses
  level.debug.point(0.6, level.lobby.lift.roofY + 2.5, 3.7);
  await run(0.3);
  mouse(true);
  await run(0.05);
  mouse(false);
  await run(0.1);
  t.ok(level.cageTask.phase === 'reach', 'a grab at nothing takes nothing');
  point(level._grab);
  await run(0.5);
  mouse(true);
  await run(0.1);
  t.ok(level.cageTask.phase === 'held' && info().cage === 'hand', 'the hand on the ring, the button held: the cage is in the hero\'s hand');
  await stroke(8);
  t.ok(level.cageTask.complete, 'hauled up, stroke by stroke');
  mouse(false);
  t.ok(await until(() => level.phase === 'boy' && level.task === level.tomTask, 10), 'now the boy');
  t.ok(info().cage === 'roof' && said.includes(LINES3.bird), 'the cage stands on the roof; "Is that a parrot?"');
  /** He is a hand's breadth too short: his hand can only be taken at the top of a jump. */
  const takeHand = async () => {
    for (let k = 0; k < 200 && level.tomTask.phase === 'reach'; k++) {
      point(level._grab);
      await run(1 / 30);
      if (level._cursorState === 'on') {
        mouse(true);
        await run(1 / 30);
      }
    }
    return level.tomTask.phase === 'held';
  };
  // a grab while he is on the floor, out of reach, takes nothing
  for (let k = 0; k < 60 && level._cursorState === 'on'; k++) {
    point(level._grab);
    await run(1 / 30);
  }
  mouse(true);
  await run(0.05);
  mouse(false);
  await run(0.05);
  t.ok(level.tomTask.phase === 'reach', 'out of reach, between his jumps, there is nothing to take');
  t.ok(await takeHand() && info().tomWhere === 'hand', 'at the top of a jump: his wrist in the hero\'s hand');
  await stroke(3);
  const part = level.tomTask.progress;
  t.ok(part > 0.1 && part < 0.9, 'he comes up as the hero hauls');
  // let go: he drops back
  mouse(false);
  await run(0.2);
  t.ok(level.tomTask.phase === 'reach' && info().tomWhere === 'car' && level.tomTask.progress < part, 'let go, and he drops back into the car');
  t.ok(await takeHand(), 'taken again');
  await stroke(16);
  t.ok(level.tomTask.complete, 'hauled out');
  mouse(false);
  t.ok(await until(() => level.phase === 'brake' && level.task === level.brakeTask, 25), 'they talk; then the brake');
  t.ok(info().tomWhere === 'roof' && level.tom.group.parent === level.room && level.lobby.lift.hatch.open < 0.1, 'Tom is on the roof; the hatch is shut');
  for (const id of ['got', 'name', 'lift']) t.ok(said.includes(LINES3[id]), `said: "${LINES3[id]}"`);
  t.eq(getProgress().checkpoint, 'brake', 'the checkpoint is saved');

  // ---- beat: the brake
  const brake = level.lobby.lift.brake;
  for (let k = 0; k < 6 && !level.brakeTask.complete; k++) {
    if (level.brakeTask.cueState !== 'idle') await until(() => level.brakeTask.cueState === 'idle', 5);
    await blow(brake.anchor, 0.8);
    await run(0.25);
  }
  t.ok(level.brakeTask.complete && brake.released, 'three blows: the brake is off');
  t.ok(level.phase === 'ride' && level.task === level.rideTask, 'and the car goes up');

  // ---- beat: the ride
  const ride = level.rideTask;
  let top = STUCK;
  let sawJam = false;
  for (let guard = 0; guard < 400 && level.phase === 'ride'; guard++) {
    const a = ride.active;
    input.simulate('ShiftLeft', !!a && a.id === 'pour');
    input.simulate('KeyS', !!a && a.id === 'joist');
    if (a && a.id === 'tom' && ride.state === 'open' && !ride.answered) await tap('KeyF');
    else if (a && a.id === 'jump' && ride.state === 'open' && !ride.answered) await tap('Space');
    else await run(0.05);
    top = Math.max(top, info().car);
    if (Math.abs(info().car - LOBBY.shaft.jam) < 0.01) sawJam = true;
  }
  input.simulate('ShiftLeft', false);
  input.simulate('KeyS', false);
  t.near(top, LOBBY.shaft.jam, 0.02, 'the car climbed until it jammed between B deck and A deck');
  t.ok(sawJam && said.includes(LINES3.aDeck), 'it hung there; "A deck. It\'s under water too."');
  t.ok(ride.results.pour === 'ok' && ride.results.tom === 'ok' && ride.results.joist === 'ok' && ride.results.jump === 'ok', 'every cue answered: held on, Tom grabbed, ducked, jumped');
  t.ok(level.phase === 'land', 'out through B deck\'s gate');
  t.ok(await until(() => level.beat === 'lobby' && level.phase === 'roam', 25), 'on the lobby carpet, free again');
  t.ok(!info().rigged && Math.hypot(info().x - A.landStand.x, info().z - A.landStand.z) < 0.5, 'the hero is where they landed');
  t.ok(info().car < STUCK && level.lobby.lift.rope, 'the car has gone to the bottom of the well');
  t.ok(said.includes(LINES3.again) && said.includes(LINES3.no) && said.includes(LINES3.parrot3), '"Can we do it again?" "No." (and the parrot: "Going down!")');
  t.ok(info().tomWhere === 'follow' && info().tom.mode === 'follow', 'Tom follows');
  t.eq(getProgress().checkpoint, 'lobby', 'the checkpoint is saved');

  // ---- beat: the doors
  level.debug.teleport(A.exitStand.x - 0.4, A.exitStand.z, Math.PI / 2);
  await run(0.3);
  t.eq(ui.state.prompt, 'The doors', 'F at the doors of the grand staircase');
  await tap('KeyF');
  t.ok(await until(() => level.phase === 'bolt' && level.task === level.boltTask, 20), 'the chalk is read; then the bolt');
  t.ok(said.includes(LINES3.chalk) && said.includes(LINES3.noOther), '"Water beyond." "There isn\'t another way up."');
  const bolt = level.lobby.exit.bolt;
  point(local(bolt.anchor));
  await run(0.2);
  mouse(true);
  await run(0.1);
  t.ok(level.boltTask.phase === 'held', 'a hand on the bolt');
  await stroke(6, 'x');
  t.ok(level.boltTask.complete && bolt.drawn > 0.95, 'dragged across: the bolt is drawn');
  mouse(false);
  input.simulate('ShiftLeft', true);
  const health1 = level.health.value;
  t.ok(await until(() => info().flood > FLOOD.level * 0.8, 15), 'the doors go: the lobby floods to the waist');
  input.simulate('ShiftLeft', false);
  t.ok(level.health.value >= health1 - 0.5, 'braced: nothing is lost');
  t.ok(await until(() => info().tomWhere === 'shoulders' && level.phase === 'roam', 12), 'the boy goes up on the hero\'s shoulders; then the player has the hero again');
  t.ok(info().flood > FLOOD.level * 0.8 && level.lobby.exit.leakFx.streamMesh.visible, 'the lobby stays flooded, the sea still streaming in through the doorway');
  t.ok(level.player.waterDepth > 0.35, `the hero wades (water ${level.player.waterDepth.toFixed(2)} m)`);
  // wade through the doors with him, under the player's own keys
  level.debug.teleport(LOBBY.halfX - 1.2, LOBBY.exit.z, Math.PI / 2);
  level.cam.yaw = Math.PI / 2;
  input.simulate('KeyW', true);
  t.ok(await until(() => level.phase === 'leaving', 12), 'W carries him through the doorway');
  input.simulate('KeyW', false);
  await until(() => level.phase === 'complete', 10);
  t.ok(await real(() => level.phase === 'complete'), 'through the doors: the part is over');
  t.eq(next, 1, 'the chapter runs straight on into part 4 (no results screen)');
  t.ok(!ui.state.complete, 'no results screen is up');
  const total = getTotals().find((c) => c.chapter === 2);
  t.ok(total && total.time > 60 && total.tasks === 7, `the part's figures are recorded for chapter 2 (${total ? total.time.toFixed(0) : '?'} s)`);
  t.ok(input.pointerMode === 'look' && !ui.state.cursor, 'the mouse is the camera\'s again');
  level.dispose();
  t.ok(!level.tom.group.parent && !ui.state.hud, 'dispose clears the stage');

  // ========================================================================================= the checkpoints
  level = new Level3Lift(g);
  await level.build();
  level.onRestart = (cp) => (restartedAt = cp);
  level.start({ checkpoint: 'climb' });
  t.ok(await until(() => level.phase === 'climb', 10), 'a retry from "climb" begins on the ladder, the gate open');
  t.ok(info().gate > 0.9 && info().axe === 'back' && info().tomWhere === 'car' && info().shaft > SHAFT.start, 'the axe on the back, Tom in the car, the water where a brisk player left it');

  // ---- losing: the car fills
  level.debug.setWater(null);
  level.shaftLevel = info().car + SHAFT.chest - 0.01;
  await run(2.5);
  t.ok(level.phase === 'dead', 'the water reaches Tom\'s chest: the part is lost');
  t.ok(await real(() => ui.modal === 'gameover', 6000), 'game over');
  t.eq(level.gameOver.reason, GAME_OVER3.shaft, 'it says why');
  ui.hideGameOver();
  level.dispose();

  // ---- the ride again, from its checkpoint, and the jump missed
  level = new Level3Lift(g);
  await level.build();
  level.start({ checkpoint: 'brake' });
  t.ok(await until(() => level.phase === 'brake' && level.task === level.brakeTask, 6), 'a retry from "brake" begins on the roof, axe in hand');
  t.ok(info().rigged && info().tomWhere === 'roof' && info().axe === 'hand', 'both on the roof');
  level.debug.winTask();
  await run(0.2);
  t.eq(level.phase, 'ride', 'the brake off: the ride');
  const before = level.health.value;
  await until(() => level.phase !== 'ride', 14); // nothing answered
  t.ok(level.rideTask.results.pour === 'missed' && level.rideTask.results.joist === 'missed' && level.health.value < before - RIDE.hurt.joist + 0.5, 'nothing answered: the water and the joist both hurt');
  t.ok(level.rideTask.failed && level.rideTask.results.jump === 'missed', 'and the jump was missed');
  t.ok(await until(() => level.phase === 'dead', 4), 'the car takes them down with it');
  t.eq(level.gameOver.reason, GAME_OVER3.car, 'it says why');
  t.ok(await real(() => ui.modal === 'gameover', 6000), 'game over');
  ui.hideGameOver();
  level.dispose();

  // ---- losing: the lobby floods behind them
  level = new Level3Lift(g);
  await level.build();
  level.start({ checkpoint: 'lobby' });
  await run(0.5);
  t.ok(level.phase === 'roam' && level.beat === 'lobby' && info().tomWhere === 'follow', 'a retry from "lobby": free in the lobby with Tom, the car gone');
  level.wellLevel = WELL.deep - 0.01;
  await run(1.5);
  t.ok(level.phase === 'dead', 'standing about: the sea comes up the stairs and fills the lobby');
  t.eq(level.gameOver.reason, GAME_OVER3.lobby, 'it says why');
  await real(() => ui.modal === 'gameover', 6000);
  ui.hideGameOver();
  level.dispose();
  t.ok(restartedAt === undefined || typeof restartedAt === 'string' || restartedAt === null, '(onRestart is only called from the menus)');
}
