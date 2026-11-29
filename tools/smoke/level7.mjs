// Contract tests for Part 7, "The Last Boat" (docs/story.md; WP36, as the owner changed it on 29 Nov 2026 after playing
// it): the script data, and a whole playthrough of Level7Boat under Node with real keys and a real (simulated) mouse:
// inside at the door, the door opened with F, out on to the sloping deck with Tom walking beside, up through the sliding
// chairs, Pell and the six lines, up on to the davit's arm (a climb), out along it balancing with the mouse (a fall and
// the haul back up), the jammed turn knocked out on the slack, then the boarding as one film (Tom across into the
// hands of the man in the boat, Ward after him, lowered away, cast off, the bow going under) and the chapter's results;
// the checkpoint; losing.

import { BOATDECK, CHAPTERS, PARTS } from '../../src/config.js';
import { setProfile } from '../../src/core/profile.js';
import { getProgress, resetProgress, beginPart } from '../../src/core/progress.js';
import { Level7Boat } from '../../src/level/Level7Boat.js';
import { ARM, BEATS7, CHAIRS7, CHECKPOINTS7, DROP, GAME_OVER7, LINES7, SHIP7, SLOPE } from '../../src/level/script7.js';
import { armTop } from '../../src/world/boatdeck/layout.js';

const A = BOATDECK.anchors;
const AFT = -Math.PI / 2;
const DEG = Math.PI / 180;

export default async function (t) {
  // ================================================================================================ the data
  t.ok(PARTS[6].state === 'level7' && PARTS[6].chapter === 4, 'the last boat is part 7, in chapter 4 (state level7)');
  t.ok(BEATS7.join() === 'start,deck,pell,davit,board', 'the beats as the owner changed them: the door, the deck, Pell, the davit, the boarding');
  t.ok(CHECKPOINTS7.join() === 'davit', 'one checkpoint: the davit');
  const trims = ['deck', 'pell', 'davit', 'board'].map((b) => SHIP7[b].trim);
  t.ok(trims.every((v, i) => i === 0 || v >= trims[i - 1]) && trims[0] >= 7, `she is down by the bow from the first frame, steeper as it goes (${trims.join(', ')} deg)`);
  t.ok(SHIP7.deck.wl * Math.sin(SHIP7.deck.trim * DEG) < 5, 'the sea is close: the deck stands less than 5 m over it');
  t.ok(SLOPE.uphill(8) < 1, 'going up the deck is slower');
  for (const id of ['chalk', 'knocked', 'asleep', 'minute', 'thought', 'soDidI', 'parrot', 'pellLast', 'castOff']) t.ok(typeof LINES7[id] === 'string' && LINES7[id].length > 2, `line "${id}"`);
  t.eq(LINES7.parrot, 'Women and children first!', 'the parrot on the bow');
  t.ok(DROP.window < 0 && DROP.window > -DROP.swing, 'the boat swings far enough in for the boy to be let down into her');
  t.ok(ARM.steady < ARM.slip && ARM.lurch.warn >= 1, 'on the arm: a steady band, a slip beyond it, and a lurch is warned');

  // =============================================================================================== the part
  resetProgress();
  beginPart(4, true);
  setProfile({ gender: 'm', firstName: 'Elias' });
  const g = t.game();
  const input = g.input;
  const ui = g.ui;
  let level = new Level7Boat(g);
  await level.build();
  let next = 0;
  level.onContinue = () => next++;
  const vp = g.viewport;
  const cx = vp.width / 2;
  const cy = vp.height / 2;
  /** Frame by frame (the level's sequences await its clock: their promises settle between frames). */
  let frames = 0;
  const drive = async (seconds, fn = null) => {
    const n = Math.round(seconds * 60);
    for (let i = 0; i < n; i++) {
      if (fn && fn(i / 60) === true) return true;
      ui.update(1 / 60);
      level.update(1 / 60);
      input.endFrame();
      for (let k = 0; k < 6; k++) await null;
      // (the UI's own timers - fades, cards - run on the wall clock: let them fire now and then)
      if (++frames % 20 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return false;
  };
  const run = (s) => drive(s);
  const until = async (cond, max = 30) => {
    for (let k = 0; k < max * 60 && !cond(); k++) await drive(1 / 60);
    return cond();
  };
  const tap = async (code) => {
    input.simulate(code, true);
    await run(0.05);
    input.simulate(code, false);
    await run(0.1);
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
  const keys = (list) => {
    for (const k of ['KeyW', 'KeyA', 'KeyD', 'ShiftLeft', 'Space']) input.simulate(k, list.includes(k));
  };
  /** Up the deck, dodging what comes down it: W, A / D out of an open chair's lane, Space over a low one. */
  const upTheDeck = () => {
    const p = level.player.position;
    let side = null;
    let jump = false;
    for (const it of level.set.chairs.items) {
      if (it.state !== 'slide' || Math.hypot(it.vx, it.vz) < 0.6) continue;
      const ahead = p.x - it.x;
      if (ahead < -0.4 || ahead > 3.2) continue;
      if (Math.abs(it.z - p.z) > it.r + 0.55) continue;
      if (it.h < 0.6 && ahead < 1.1) jump = true;
      else if (it.h >= 0.6) side = it.z > p.z ? 'KeyA' : 'KeyD';
    }
    if (side === 'KeyA' && p.z > 1.6) side = 'KeyD';
    if (side === 'KeyD' && p.z < -1.6) side = 'KeyA';
    if (!side && Math.abs(p.z - 0.2) > 0.45) side = p.z > 0.2 ? 'KeyD' : 'KeyA';
    level.cam.yaw = AFT;
    const list = ['KeyW'];
    if (side) list.push(side);
    if (jump && !level.player.isAirborne) list.push('Space');
    keys(list);
  };

  // ---- beat 1: the door
  level.start({});
  await run(0.5);
  t.ok(level.phase === 'start' && level.beat === 'start', 'the part begins inside, at the door');
  t.ok(level.player.position.z < -BOATDECK.halfZ - 0.3 && level.set.startDoor.open < 0.01, 'in the passage behind the shut door');
  t.ok(level.set.collision.getByTag('startDoor')[0].enabled, 'the shut door blocks the way');
  t.eq(ui.state.prompt, 'Open the door', 'F: open the door');
  await run(2);
  t.ok(level.phase === 'start' && level.set.startDoor.open < 0.01, 'nothing opens it but the player');
  await tap('KeyF');
  t.ok(level.phase === 'opening', 'F: a hand on the handle, then the shoulder to it');
  t.ok(await until(() => level.phase === 'roam' && level.beat === 'deck', 6), 'open: the deck is the player\'s to walk out on to');
  t.ok(level.set.startDoor.open > 0.9 && !level.set.collision.getByTag('startDoor')[0].enabled, 'the door stands open and the doorway is clear');
  t.ok(info().tomOn === 'stand' && level.companion.mode === 'follow' && level.tom.group.parent === level.room, 'Tom walks with Ward: he is not carried');

  // ---- beat 1: up the deck, the chairs
  const h0 = info().health;
  const reached = await drive(70, () => {
    upTheDeck();
    return level.phase !== 'roam';
  });
  keys([]);
  if (!reached) t.info(JSON.stringify(info()));
  t.ok(reached && level.beat === 'pell', `out of the door and up the deck to the last boat (${level.time.toFixed(1)} s, health ${info().health.toFixed(0)} of ${h0})`);
  t.ok(level._waves.filter((w) => !w.ofRun && w.done).length >= CHAIRS7.waves.length - 1, 'the chairs came down at them');
  const tomGap = Math.hypot(level.companion.position.x - level.player.position.x, level.companion.position.z - level.player.position.z);
  t.ok(tomGap < 3.5, `Tom kept up with him (${tomGap.toFixed(1)} m behind)`);

  // ---- beat 2: Pell
  t.ok(await until(() => level.phase === 'roam' && level.beat === 'davit', 60), 'Pell, the words, and the hero is free again');
  for (const id of ['chalk', 'knocked', 'asleep', 'minute', 'thought', 'soDidI', 'jammed', 'goOut']) t.ok(said.includes(LINES7[id]), `said: "${LINES7[id]}"`);
  t.eq(getProgress().checkpoint, 'davit', 'checkpoint: the davit');
  t.ok(level.pell.preset !== level.officer.preset, 'Pell is not dressed as the officer');
  t.ok(level._chalk.length === 2 && level._chalk.every((m) => m.parent), 'chalk on Pell\'s hands');

  // ---- beat 3: the climb, the arm
  level.debug.teleport(A.davitStand.x, A.davitStand.z - 0.5, 0);
  await run(0.3);
  t.eq(ui.state.prompt, 'Climb the davit', 'F at the davit');
  await tap('KeyF');
  t.ok(await until(() => level.phase === 'climbArm', 6), 'up on to the arm: a climb, both feet');
  let feetSeen = 0;
  const climbed = await drive(4, () => {
    if (level.hero.handError && level._climbArm) feetSeen++;
    return level.phase === 'arm';
  });
  t.ok(climbed && feetSeen > 20, 'the climb is played out frame by frame, then he stands on the arm');
  t.ok(info().rig && Math.abs(info().y - armTop(0.02).y) < 0.2, 'standing on the arm\'s flange');
  input.simulatePointer(cx, cy, false);
  level.debug.lean(0.05);
  t.ok(await until(() => level.phase === 'hang', 8), 'left alone, the lean grows and the hero comes off the arm...');
  t.ok(level.hero.current === 'hang', '...and hangs by the hands from it');
  input.simulatePointer(cx, cy, true);
  await run(0.1);
  for (let k = 0; k < 40 && level.phase === 'hang'; k++) {
    for (let f = 0; f < 10; f++) {
      input.simulatePointer(cx, cy + 6 * f, true);
      await run(1 / 60);
    }
    input.simulatePointer(cx, cy, true);
    await run(0.05);
  }
  input.simulatePointer(cx, cy, false);
  t.ok(level.phase === 'haulUp', 'hold the button and stroke the mouse toward you: he hauls himself up, a leg hooked over');
  t.ok(await until(() => level.phase === 'arm', 4), '...and is back on the arm with no cut');
  const balance = () => {
    const a = level._arm;
    if (!a) return;
    const want = (ARM.fall * Math.sin(a.b) + 2.2 * a.v + 2.5 * a.b) / (ARM.hand * 0.6);
    input.simulatePointer(cx + Math.max(-1.25, Math.min(1.25, want)) * vp.width * 0.25, cy, false);
    input.simulate('KeyW', Math.abs(a.b) < ARM.steady * 0.8);
  };
  const outThere = await drive(40, () => {
    balance();
    return level.phase !== 'arm';
  });
  input.simulate('KeyW', false);
  t.ok(outThere && level.phase === 'knock', 'balanced out along the arm to its head');
  t.ok(toasts.some((x) => /rolling/.test(x)), 'a lurch was warned');
  const knock = level.knockTask;
  await until(() => level._swing > 0.12 && level._swingV > 0, 8);
  input.simulatePointer(cx, cy, true);
  await run(0.5);
  input.simulatePointer(cx, cy, false);
  await run(0.1);
  t.ok(knock.blowsLeft === ARM.strike.blows, 'a blow while the rope is taut does nothing');
  for (let k = 0; k < 8 && !knock.complete; k++) {
    await until(() => level._swing > 0, 6);
    input.simulatePointer(cx, cy, true);
    await until(() => level._swing <= -ARM.slackAt * level._swingA - 0.01, 6);
    await run(0.05);
    input.simulatePointer(cx, cy, false);
    await run(0.15);
  }
  t.ok(knock.complete || level.phase === 'freed', 'wound up and let go as the fall goes slack: three blows and it is out');
  t.ok(await until(() => info().tilt < 0.05, 4), 'the bow drops level');

  // ---- beat 4: the boarding, a film, and the chapter's end
  t.ok(await until(() => level.beat === 'board', 15), 'back on the deck: the boarding');
  t.ok(!ui.state.hud, 'a film: no HUD over it');
  t.ok(await until(() => info().tomOn === 'boat', 30), 'Tom lifted across the gap and into the boat');
  t.ok(level.tom.group.parent === level.set.boat.seat, '...where he sits, in her frame');
  t.ok(said.includes(LINES7.parrot) && said.includes(LINES7.admiral), '"Women and children first!" "Admiral!"');
  t.ok(await until(() => !!level._heroIn, 20), 'and Ward steps across and down into her after him');
  t.ok(await until(() => info().boatFree, 30), 'lowered away down the side, and cast off');
  t.ok(said.includes(LINES7.pellLast) && level.pell.group.visible, 'Pell stays at the falls: his last words');
  t.ok(level.officer.group.parent === level.room, 'the officer stays on the deck with him');
  t.ok(await until(() => level.phase === 'leaving' || level.phase === 'complete', 30), 'she pulls away as the bow goes under');
  await new Promise((resolve) => setTimeout(resolve, 2000)); // (the fade to black is timed by the wall clock)
  t.ok(await until(() => level.phase === 'complete', 3), 'the end of the chapter');
  t.ok(ui.state.complete && ui.state.complete.title === CHAPTERS[3].title, 'the chapter\'s results screen');
  t.ok(level._clock > 120, `a play-through with an autopilot: ${(level._clock / 60).toFixed(1)} min, ${(level.time / 60).toFixed(1)} of it in the player's hands`);
  level.dispose();
  t.ok(input.pointerMode === 'look' && !g.audio.loops.has('panic'), 'dispose clears the mouse and the loops');

  // ================================================================================ the checkpoint, losing
  level = new Level7Boat(g);
  await level.build();
  level.start({ checkpoint: 'davit' });
  await run(0.5);
  t.ok(level.phase === 'roam' && level.beat === 'davit' && info().tilt > 0.9 && info().tomOn === 'stand', "a retry at 'davit': the boat crooked, Tom by her, the hero free");
  level._hurt(500, 'chair');
  t.ok(await until(() => level.phase === 'dead', 5) && level.gameOver.reason === GAME_OVER7.hurt, 'hurt past bearing: the part is lost');
  level.dispose();
  void next;
}
