// Contract tests for chapter 1 (brief 8.1 with the owner's changes): the script data, the water that never stops
// rising, the cabin's chapter props, the wardrobe and the porthole, the door task as the chapter tunes it, and a
// whole playthrough of Level1Cabin under Node (beats, a slip, a drowning that restarts the chapter, dispose).

import { CABIN, FLOOD, HEALTH, HERO } from '../../src/config.js';
import { DEG } from '../../src/core/mathx.js';
import { applyAttitude } from '../../src/core/attitude.js';
import { fill, setProfile, resetProfile } from '../../src/core/profile.js';
import { beginChapter, getFlag, getProgress, resetProgress } from '../../src/core/progress.js';
import { AlternateTask, snapshot, IDLE } from '../../src/tasks/index.js';
import { Cabin } from '../../src/world/cabin/Cabin.js';
import { WARDROBE_DOOR } from '../../src/world/cabin/build/furniture.js';
import { HUMANOID_CLIPS } from '../../src/characters/Humanoid.js';
import { Level1Cabin } from '../../src/level/Level1Cabin.js';
import { START_SPOT, HANDOVER, POV_END, lidsAt } from '../../src/level/IntroCutscene.js';
import { WaterDirector } from '../../src/level/WaterDirector.js';
import {
  ATTITUDE_AT,
  BEATS,
  DOOR_TASK,
  EMERGENCY_DELAY,
  HINTS,
  LINES,
  OBJECTIVES,
  PORTHOLE,
  SEA_AWAKE,
  WATER,
  WATER_RISE,
  attitudeFor,
  lightingFor,
  musicIntensity,
  outsideSeaAsleep,
} from '../../src/level/script.js';
import { isFree, pathExists, simulate } from './_util.mjs';

const DT = 1 / 60;
const ROOM = { minX: -CABIN.halfX, maxX: CABIN.halfX, minZ: -CABIN.halfZ, maxZ: CABIN.halfZ };

/** Water depth at a cabin-local spot for a level and an attitude progress (the same maths as the flood). */
function depthAt(level, k, x, z) {
  const a = attitudeFor(k);
  return Math.max(0, level + z * Math.sin(a.list) + x * Math.sin(a.trim));
}

/** Plays the door task the way the prompt strip asks: the expected key, both arms for the finish, Shift on a cue. */
function playDoor(task, { rate = 4, barge = false, brace = true, maxSeconds = 120 } = {}) {
  let next = 0;
  let presses = 0;
  let stageUps = 0;
  let surges = 0;
  for (let t = 0; t < maxSeconds && !task.complete; t += DT) {
    let snap = IDLE;
    const cue = task.cueState === 'active' || task.cueState === 'warn';
    if (cue && !barge) {
      snap = brace ? snapshot({ down: ['Shift'] }) : IDLE;
    } else if (t >= next) {
      next = t + 1 / rate;
      presses++;
      if (task.finishing) snap = snapshot({ pressed: ['A', 'D'] });
      else snap = snapshot({ pressed: [task.expected || 'A'] });
    }
    task.step(DT, snap);
    if (task.stageUp) stageUps++;
    if (task.slip === 'surge' || task.slip === 'unbraced') surges++;
  }
  return { presses, stageUps, surges, time: task.time };
}

export default async function (t) {
  const { THREE } = t;

  // ================================================================================== the script data
  t.eq(BEATS.join(','), 'knock,explore,wardrobe,porthole,door,force1,force2,force3,escape', 'the beats, in order');
  for (const b of BEATS) {
    t.ok(WATER_RISE[b] >= 0, `a rate of climb for beat ${b}`);
    t.ok(ATTITUDE_AT[b] >= 0 && ATTITUDE_AT[b] <= 1, `an attitude for beat ${b}`);
    t.ok(musicIntensity(b, 0.5) >= 0 && musicIntensity(b, 0.5) <= 1, `a music level for beat ${b}`);
  }
  // the owner's rule: over the knee at the waking, and it never stops rising while the player has control
  t.eq(WATER.sleep, FLOOD.timeline[0][1], 'while the hero sleeps the water starts where the film left it');
  t.ok(WATER.start >= 0.45 && WATER.start <= 0.6, `the hero wakes in water over the knee (${WATER.start} m at the middle of the cabin)`);
  t.ok(depthAt(WATER.start, 0, CABIN.anchors.bedStand.x, CABIN.anchors.bedStand.z) > 0.5, 'above the knee joint (0.5 m) where the feet come down from the bed');
  t.ok(depthAt(WATER.start, 0, CABIN.bed.maxX, CABIN.bed.maxZ) < CABIN.bed.mattressTopY, 'but not yet over the mattress the hero sleeps on');
  for (const b of ['explore', 'wardrobe', 'porthole', 'door', 'force1', 'force2', 'force3']) t.ok(WATER_RISE[b] > 0, `the water climbs during ${b}`);
  t.ok(WATER_RISE.force1 >= WATER_RISE.door && WATER_RISE.door >= WATER_RISE.explore, 'and climbs faster as the chapter goes on');
  t.ok(WATER.porthole > WATER.start + 0.3, 'the porthole lets a great deal in at once');
  t.ok(WATER.full > CABIN.height, 'it goes on until the cabin is full to the ceiling');
  // doing nothing at all drowns the hero in a few minutes, not in seconds and not never
  const idle = (FLOOD.drownDepth - depthAt(WATER.start, 0, START_SPOT.x, START_SPOT.z)) / WATER_RISE.explore;
  t.ok(idle > 120 && idle < 300, `a hero who never moves is under water after ${idle.toFixed(0)} s`);
  let mono = true;
  for (let i = 1; i < BEATS.length - 1; i++) if (ATTITUDE_AT[BEATS[i]] < ATTITUDE_AT[BEATS[i - 1]]) mono = false;
  t.ok(mono, 'the room only ever heels further');
  t.near(attitudeFor(0).list, FLOOD.listDeg.start * DEG, 1e-9, 'the heel starts at FLOOD.listDeg.start');
  t.near(attitudeFor(1).list, FLOOD.listDeg.end * DEG, 1e-9, '...and ends at FLOOD.listDeg.end');
  t.near(attitudeFor(1).trim, FLOOD.trimDeg.end * DEG, 1e-9, 'the trim ends at FLOOD.trimDeg.end');
  t.eq(ATTITUDE_AT.force3, 1, 'the end values are reached by the last stage of the door');
  // the lights
  const L = {};
  lightingFor('steady', 5, L);
  t.ok(L.power === 1 && !L.emergency, 'steady: the lamp is on');
  lightingFor('shaken', 0, L);
  t.ok(L.power > 0 && L.power < 1 && L.flicker > 0.3 && !L.emergency, 'shaken: dimmer and flickering after the porthole');
  lightingFor('dead', EMERGENCY_DELAY - 0.05, L);
  t.ok(L.power === 0 && L.emergency === false, 'dead: dark first');
  lightingFor('dead', EMERGENCY_DELAY + 0.01, L);
  t.ok(L.power === 0 && L.emergency === true, `...and the red emergency lamp ${EMERGENCY_DELAY} s later`);
  t.eq(EMERGENCY_DELAY, 1.2, 'the emergency lamp comes on 1.2 s after the power goes');
  // the sea outside the porthole is above the glass before the pane goes
  const paneTop = CABIN.porthole.y + CABIN.porthole.radius;
  t.ok(SEA_AWAKE > paneTop, 'the sea is fully above the porthole glass when control begins');
  t.ok(outsideSeaAsleep(0) < paneTop && outsideSeaAsleep(HANDOVER) > paneTop, 'it climbs the glass while the hero sleeps');
  // words
  for (const id of ['knock', 'what', 'flooding', 'getOut', 'tablets', 'lifebelt', 'porthole', 'jammed', 'force', 'dark', 'stage1', 'stage2', 'caught', 'wedge', 'clear', 'photo', 'corridor']) {
    t.ok(typeof LINES[id] === 'string' && LINES[id].length > 2, `line "${id}" exists`);
  }
  t.eq(LINES.knock, 'C-47! Anyone in there?', 'the voice at the door');
  t.eq(LINES.caught, "It's caught at the bottom.", 'the wedge is felt before it is seen');
  t.eq(Object.keys(OBJECTIVES).join(','), 'lifebelt,door,force', 'objective ids');
  resetProfile();
  setProfile({ gender: 'f', firstName: 'Ada' });
  const every = [...Object.values(LINES), ...Object.values(OBJECTIVES), ...Object.values(HINTS)].map((s) => fill(s));
  t.ok(every.every((s) => !/[{}]/.test(s)), 'every line, objective and hint resolves its tokens');
  t.ok(every.every((s) => !/\b(Elias|he|his|him)\b/.test(s)), 'no "Elias", "he" or "his" is written into any of them');
  t.eq(fill(LINES.photo), 'Clara.', 'the photograph line names the person in it');
  setProfile({ gender: 'f', firstName: 'Clara' });
  t.eq(fill(LINES.photo), 'Anna.', '...and another name if the hero is called Clara');
  resetProfile();

  // ================================================================================== the water director
  let w = new WaterDirector({ level: WATER.start });
  t.eq(w.level, WATER.start, 'starts where it is told');
  for (let i = 0; i < 600; i++) w.update(DT);
  t.eq(w.level, WATER.start, 'with no rate it holds');
  w.rate = 0.005;
  for (let i = 0; i < Math.round(20 / DT); i++) w.update(DT);
  t.near(w.level, WATER.start + 0.1, 0.002, 'it climbs at its rate: 0.005 m/s is 10 cm in 20 s');
  t.ok(w.rising, 'rising');
  // a jump is eased in on top of the climb
  const l0 = w.level;
  w.raiseTo(0.9);
  let prev = w.level;
  let rose = true;
  for (let i = 0; i < Math.round(WATER.ease / DT); i++) {
    w.update(DT);
    if (w.level < prev - 1e-9) rose = false;
    prev = w.level;
  }
  t.near(w.level, 0.9 + WATER.ease * w.rate, 0.004, `a jump is reached in about ${WATER.ease} s, the steady climb going on underneath`);
  t.ok(rose && w.level > l0, 'the level never dips on the way up');
  w.raiseTo(0.6);
  for (let i = 0; i < 200; i++) w.update(DT);
  t.ok(w.level > 0.9, 'raiseTo never lowers the water');
  const l1 = w.level;
  w.rate = 0;
  w.raiseBy(0.12);
  for (let i = 0; i < Math.round(WATER.ease / DT) + 2; i++) w.update(DT);
  t.near(w.level, l1 + 0.12, 0.002, 'raiseBy adds a step');
  // two jumps close together add up
  w.raiseBy(0.1);
  for (let i = 0; i < 30; i++) w.update(DT);
  w.raiseBy(0.1);
  for (let i = 0; i < Math.round(WATER.ease / DT) + 2; i++) w.update(DT);
  t.near(w.level, l1 + 0.32, 0.003, 'a second jump during the first loses nothing of either');
  // to the ceiling and no further
  w.rate = 0.05;
  for (let i = 0; i < Math.round(80 / DT); i++) w.update(DT);
  t.near(w.level, WATER.full, 1e-9, 'it stops when the cabin is full');
  t.ok(w.full && !w.rising, 'full, and no longer rising');
  // the door goes: the cabin empties
  w = new WaterDirector({ level: 1.5 });
  w.rate = 0.007;
  w.lowerTo(0.9, 3);
  for (let i = 0; i < Math.round(3 / DT) + 2; i++) w.update(DT);
  t.near(w.level, 0.9, 0.003, 'lowerTo eases it down');
  for (let i = 0; i < 300; i++) w.update(DT);
  t.near(w.level, 0.9, 0.003, 'and it holds there (the climb is switched off)');
  w.snap(0.4);
  w.update(0.25);
  t.eq(w.level, 0.4, 'snap puts it there and drops every jump');
  w.rate = 0.01;
  w.update(NaN);
  w.update(-1);
  t.ok(Number.isFinite(w.level) && w.level === 0.4, 'bad frame times are survived');

  // ================================================================================== the cabin, flooding
  const game = t.game();
  const cabin = new Cabin(game);
  t.ok(cabin.wardrobe && cabin.wedge && cabin.photo, 'the cabin has its wardrobe door, wedge and photograph');
  t.ok(cabin.collision.getByTag('deskChair').every((b) => b.enabled), 'calm: the chair stands at the desk and is in the way');
  const stand = WARDROBE_DOOR.stand;
  cabin.setState('flooding');
  const col = cabin.collision;
  t.ok(col.getByTag('deskChair').every((b) => !b.enabled), 'flooding: the chair is free to float and stops nobody');
  t.eq(col.getByTag('suitcase').length + col.getByTag('fallenChair').length, 0, 'nothing bars the way to the wardrobe (the suitcase to jump is gone)');
  t.ok(isFree(col, stand.x, stand.z), 'the spot in front of the wardrobe is free');
  t.ok(pathExists(col, START_SPOT, stand, ROOM), 'the wardrobe can be waded to');
  t.ok(pathExists(col, stand, CABIN.anchors.doorStand, ROOM), 'and the door from there');
  const chairFloat = cabin.floatables.find((f) => f.object === cabin.chair);
  t.ok(chairFloat && chairFloat.floatHeight < 0, 'the chair is one of the floatables (it rides low in the water)');
  const handle = WARDROBE_DOOR.handle;
  t.ok(Math.hypot(handle.x - stand.x, handle.z - stand.z) < 0.95, 'from the stand the handle is in reach');
  t.ok(Math.hypot(WARDROBE_DOOR.hinge.x - stand.x, WARDROBE_DOOR.hinge.z - stand.z) >= WARDROBE_DOOR.width + HERO.radius - 0.02, 'the stand is clear of the arc the leaf swings through');

  // ================================================================================== wardrobe, porthole, wedge
  const wd = cabin.wardrobe;
  t.ok(wd.hasLifebelt && !wd.isOpen && wd.openAmount === 0, 'the wardrobe starts shut with the lifebelt inside');
  for (let i = 0; i < 3; i++) {
    wd.tug(1);
    for (let k = 0; k < 40; k++) wd.update(DT);
    t.ok(wd.openAmount < 0.08, `a tug moves the swollen door a finger's width (${wd.openAmount.toFixed(3)})`);
  }
  for (let k = 0; k < 120; k++) wd.update(DT);
  t.ok(wd.openAmount < 0.01 && !wd.isOpen, 'and it springs shut again');
  wd.open();
  let maxOpen = 0;
  for (let k = 0; k < 240; k++) {
    wd.update(DT);
    maxOpen = Math.max(maxOpen, wd.openAmount);
  }
  t.ok(wd.isOpen && wd.openAmount > 0.85 && maxOpen <= 1 + 1e-9, `open() swings it wide (${wd.openAmount.toFixed(2)}) and never past its stop`);
  t.ok(wd.door.rotation.y < -1, 'the leaf swings out into the room');
  wd.takeLifebelt();
  t.ok(!wd.hasLifebelt && !wd.lifebelt.visible, 'takeLifebelt empties the hook');
  wd.reset();
  t.ok(wd.hasLifebelt && !wd.isOpen && wd.openAmount === 0, 'reset shuts it and hangs the lifebelt back');
  wd.setOpen(1);
  t.ok(wd.isOpen && wd.openAmount > 0.9, 'setOpen puts it open at once');
  wd.update(NaN);
  wd.update(0);
  t.ok(Number.isFinite(wd.door.rotation.y), 'bad frame times are survived');
  // lifebelt hangs inside the wardrobe's footprint
  const lb = t.bounds(wd.lifebelt);
  const wf = CABIN.furniture.wardrobe;
  t.ok(lb.min.x > wf.minX && lb.max.x < wf.maxX && lb.min.z > wf.minZ && lb.max.z < wf.maxZ && lb.min.y > 0.4 && lb.max.y < wf.height, 'the lifebelt hangs inside the wardrobe');
  // porthole
  const ph = cabin.porthole;
  const cracks = ph.meshes.find((m) => m.name === 'porthole:cracks');
  const shards = ph.meshes.find((m) => m.name === 'porthole:shards');
  const glass = ph.meshes.find((m) => m.name === 'porthole:glass');
  t.ok(cracks && shards && glass, 'the porthole has glass, cracks and shards');
  t.ok(!cracks.visible && !shards.visible && glass.visible && ph.crack === 0 && !ph.broken, 'it starts whole');
  ph.setCrack(0.5);
  t.ok(cracks.visible && glass.visible && ph.crack === 0.5, 'setCrack shows the cracks');
  ph.setCrack(7);
  t.eq(ph.crack, 1, 'the crack amount is clamped');
  ph.setBroken(true);
  t.ok(ph.broken && !glass.visible && shards.visible && !cracks.visible, 'setBroken: the pane is gone, shards stand in the frame');
  ph.setBroken(false);
  ph.setCrack(0);
  t.ok(glass.visible && !shards.visible && !cracks.visible, 'and it can be made whole again (a restart)');
  // wedge and photograph
  t.ok(!cabin.wedge.visible && cabin.wedge.children.length === 2, 'the wedge is two halves, hidden until the door bursts');
  for (const half of cabin.wedge.children) {
    const h = half.userData.home;
    t.ok(h.z < CABIN.corridor.maxZ && h.z > CABIN.corridor.minZ && h.x > CABIN.door.hingeX, 'each half floats in the corridor, on the latch side of the doorway');
  }
  const wsize = t.bounds(cabin.wedge.children[0]).getSize(new THREE.Vector3());
  t.ok(Math.max(wsize.x, wsize.z) > 0.15 && Math.max(wsize.x, wsize.z) < 0.35 && wsize.y < 0.08, 'a half is a thin ramp of wood about a hand long');
  const pb = t.bounds(cabin.photo);
  const desk = CABIN.furniture.desk;
  t.ok(pb.min.x > desk.minX - 0.01 && pb.max.x < desk.maxX && pb.min.y > desk.height - 0.01, 'the photograph stands on the desk');
  const counted = t.count(cabin.group);
  t.info(`cabin with the chapter's props: ${counted.meshes} meshes, ${counted.triangles} triangles`);
  cabin.dispose();

  // ================================================================================== the door task
  t.eq(DOOR_TASK.stages.length, 3, 'three stages');
  t.eq(DOOR_TASK.stages[0].pattern.join(''), 'AD', 'stage 1: alternate A and D');
  t.eq(DOOR_TASK.stages[1].pattern.join(''), 'ADW', 'stage 2: A, D, then W');
  t.eq(DOOR_TASK.stages[2].finish.join(''), 'AD', 'stage 3 finishes with A and D together');
  t.eq(DOOR_TASK.cue.key, 'Shift', 'a surge is braced with Shift');
  t.eq(DOOR_TASK.cue.penalty, 0.12, 'a surge costs 0.12 of progress');
  let task = new AlternateTask(DOOR_TASK);
  let r = playDoor(task);
  t.ok(task.complete && r.stageUps === 3 && r.surges === 0, `played as the strip asks, the door is forced (${r.presses} presses, ${r.time.toFixed(0)} s)`);
  t.ok(r.time > 12 && r.time < 60, `it takes a real effort but not for ever (${r.time.toFixed(0)} s at 4 presses a second)`);
  task = new AlternateTask(DOOR_TASK);
  r = playDoor(task, { rate: 2 });
  t.ok(task.complete, `a slow player gets there too (${r.time.toFixed(0)} s at 2 presses a second)`);
  task = new AlternateTask(DOOR_TASK);
  r = playDoor(task, { barge: true, maxSeconds: 30 });
  t.ok(r.surges >= 2, `barging on through the surges is punished every time (${r.surges} times in 30 s)`);
  task = new AlternateTask(DOOR_TASK);
  r = playDoor(task, { brace: false, maxSeconds: 30 });
  t.ok(r.surges >= 2, 'stopping without holding Shift is punished too');
  task = new AlternateTask(DOOR_TASK);
  for (let i = 0; i < 60 * 40; i++) task.step(DT, i % 6 === 0 ? snapshot({ pressed: ['A'] }) : IDLE);
  t.ok(!task.complete && task.progress < 0.1, 'hammering one key gets nowhere');
  task = new AlternateTask(DOOR_TASK);
  for (let i = 0; i < 60 * 30; i++) task.step(DT, IDLE);
  t.ok(!task.complete && task.progress === 0, 'nor does doing nothing');
  // a surge can never take back a stage already passed
  task = new AlternateTask(DOOR_TASK);
  let lowest = 1;
  let passed = false;
  for (let i = 0, next = 0; i < 60 * 40 && !task.complete; i++) {
    const now = i * DT;
    let snap = IDLE;
    if (now >= next) {
      next = now + 0.2;
      snap = snapshot({ pressed: task.finishing ? ['A', 'D'] : [task.expected || 'A'] }); // barges through every surge
    }
    task.step(DT, snap);
    if (task.stage >= 1) {
      passed = true;
      lowest = Math.min(lowest, task.progress);
    }
  }
  t.ok(passed && lowest >= DOOR_TASK.stages[0].until - 1e-9, 'progress never falls below the stage already passed');

  // ================================================================================== the chapter, played
  for (const clip of ['gripHandle', 'pullHandle', 'donLifebelt', 'braceWave', 'knockdown', 'kick', 'tread']) {
    t.ok(HUMANOID_CLIPS.includes(clip), `the Humanoid has the clip "${clip}"`);
  }
  resetProgress();
  beginChapter(1);
  setProfile({ gender: 'f', firstName: 'Ada' });
  const g = t.game();
  const input = g.input;
  const ui = g.ui;
  let level = new Level1Cabin(g);
  await level.build();
  let restarts = 0;
  level.onRestart = () => restarts++;
  // one frame as Game._tick runs it: the UI first (menus swallow their keys), then the level
  const run = (seconds) =>
    simulate(seconds, (dt) => {
      ui.update(dt);
      level.update(dt);
      input.endFrame();
    });
  // the UI's fades run in real time (they are not part of the simulation): wait for one, the level still ticking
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
  const obj = (id) => ui.state.objectives.find((o) => o.id === id);

  // ---- beat 1: the knock
  level.start({});
  t.eq(level.phase, 'intro', 'the chapter opens on the wake-up');
  t.eq(level.beat, 'knock', 'beat: knock');
  t.ok(level.hero.female === true, 'the hero is the chosen character');
  t.ok(!level.player.inputEnabled && ui.state.letterbox === true, 'no control during it; letterboxed');
  const said = [];
  const showSubtitle = ui.showSubtitle.bind(ui);
  ui.showSubtitle = (text, opts) => {
    said.push({ text, speaker: opts?.speaker, role: opts?.role });
    return showSubtitle(text, opts);
  };
  // it begins through the hero's own eyes: lids shut, the figure not drawn, the camera at its eyes
  t.ok(level._intro.firstPerson && level.hero.firstPerson === true, "the wake-up begins through the hero's eyes (the figure is not drawn)");
  t.eq(ui.state.eyes.open, 0, 'the eyes are shut: the screen is the inside of the eyelids');
  t.ok(lidsAt(0).open === 0 && lidsAt(POV_END + 1).open === 1 && lidsAt(POV_END - 0.03).open < 0.05, 'eyelids: shut at first, a blink on the cut to the cabin, wide open after it');
  await run(4);
  t.ok(said.some((l) => l.text === 'C-47! Anyone in there?' && l.speaker === 'Voice' && l.role === 'voice'), 'a voice at the door: "C-47! Anyone in there?"');
  t.ok(ui.state.eyes.open > 0.2 && ui.state.eyes.open < 0.7 && ui.state.eyes.blur > 4, `the knocking drags the eyes half open, out of focus (${ui.state.eyes.open}, ${ui.state.eyes.blur} px)`);
  t.ok(level.camera.position.distanceTo(level.hero.getBonePosition('eyes')) < 0.1, "the camera sits at the hero's eyes");
  t.ok(level.flood.level < WATER.start, 'the water is still creeping in');
  await until(() => !level._intro || !level._intro.firstPerson, POV_END + 2);
  await run(0.6);
  t.ok(level.phase === 'intro' && level.hero.firstPerson === false, 'then the cabin from outside: the hero is on screen, still waking');
  t.ok(ui.state.eyes.open === 1 && ui.state.eyes.blur === 0, 'the eyelids are gone from the picture');
  t.ok(level._shiver > 0.5, 'the hero wakes shaking');
  await until(() => level.phase === 'explore', HANDOVER + 3);
  t.eq(level.phase, 'explore', `control is handed over after the wake-up (${HANDOVER} s)`);
  t.ok(level._shiver < 0.02, 'the shaking has died away by then');
  await run(1.5);
  t.ok(level.hero._shiver === 0, 'nothing trembles once the player has control');
  t.ok(said.some((l) => l.text === '...What?' && l.speaker === 'Ada' && l.role === 'hero'), "the hero's lines carry the chosen name and the hero's voice");

  // ---- beat 2: find your feet
  t.near(level.flood.level, WATER.start, 0.02, `the hero wakes in water over the knee (${WATER.start} m)`);
  t.ok(level.debug.info().depth > 0.4, 'knee-deep or more where the hero stands');
  t.eq(ui.state.health, 1, 'the health bar is up from the first second of control');
  t.ok(ui.state.hud && ui.state.controls, 'HUD and the controls panel are showing');
  t.ok(obj('lifebelt') && obj('lifebelt').active && !obj('lifebelt').done, 'objective: the lifebelt');
  t.ok(obj('lifebelt').hint === HINTS.lifebelt, 'its hint says where the wardrobe is');
  t.ok(level.player.inputEnabled, 'the player wades about freely');
  const lvStart = level.flood.level;
  await run(8);
  t.ok(said.some((l) => l.text === LINES.tablets) && said.some((l) => l.text === LINES.lifebelt), 'the hero remembers the tablets, and the lifebelt in the wardrobe');
  t.near(level.flood.level - lvStart, 8 * WATER_RISE.explore, 0.01, 'the water has been climbing all the while: it does not wait for the player');
  // F at the cabin door earns a reminder, nothing more
  const ds = CABIN.anchors.doorStand;
  level.debug.teleport(ds.x, ds.z + 0.3, Math.PI);
  await run(0.2);
  t.eq(ui.state.prompt, null, 'no prompt at the cabin door before the lifebelt is on');
  await tap('KeyF');
  t.eq(level.phase, 'explore', 'F there does not start the door');
  t.ok(/lifebelt/i.test(ui.state.toast || ''), 'it says to get the lifebelt first');
  // the photograph
  level.debug.teleport(-1.6, 0.43, -Math.PI / 2);
  await run(0.2);
  t.eq(ui.state.prompt, 'Take the photograph', 'the photograph on the desk can be taken');
  await tap('KeyF');
  t.ok(level.debug.info().photo && getFlag('photo') === true && !level.cabin.photo.visible, 'F takes it (flag "photo" for chapter 4)');
  t.ok(said.some((l) => l.text === 'Clara.'), 'the hero says who it is');
  // in front of the wardrobe: the hint changes, the handle is in reach
  const ws = level.cabin.wardrobe.stand;
  level.debug.teleport(ws.x, ws.z - 0.1, Math.PI / 2);
  await run(0.3);
  t.eq(obj('lifebelt').hint, HINTS.wardrobe, 'at the wardrobe the hint is about the handle');
  t.eq(ui.state.prompt, 'Open the wardrobe', 'the wardrobe prompt shows');

  // ---- beat 3: the wardrobe
  await tap('KeyF');
  t.eq(level.phase, 'wardrobe', 'F on the handle starts the wardrobe');
  await until(() => level.task !== null, 5);
  await run(0.1);
  t.ok(level.task === level.wardrobeTask && !level.player.inputEnabled, 'the task is on; the hero is planted');
  t.ok(ui.state.mash && ui.state.mash.keys.some((k) => k.key === 'F' && k.state === 'hold'), 'the strip asks for F held');
  // two pulls, then let go: the count starts again
  input.simulate('KeyF', true);
  await run(0.3);
  await tap('KeyS');
  await tap('KeyS');
  t.eq(level.wardrobeTask.count, 2, 'two pulls counted');
  t.ok(level.cabin.wardrobe.openAmount < 0.1 && !level.cabin.wardrobe.isOpen, 'the door has not come free yet');
  input.simulate('KeyF', false);
  await run(0.3);
  t.eq(level.wardrobeTask.count, 0, 'letting go of F resets the pulls');
  input.simulate('KeyF', true);
  await run(0.3);
  await tap('KeyS');
  await tap('KeyS');
  await tap('KeyS');
  input.simulate('KeyF', false);
  await until(() => ui.state.prompt === 'Take the lifebelt', 4);
  t.ok(level.cabin.wardrobe.isOpen, 'three pulls and the door comes free');
  t.eq(ui.state.prompt, 'Take the lifebelt', 'F takes the lifebelt');
  t.eq(ui.state.mash, null, 'the strip is gone');
  await tap('KeyF');
  await until(() => level.debug.info().lifebelt, 4);
  t.ok(level.debug.info().lifebelt && level.hero.lifebelt === true && !level.cabin.wardrobe.hasLifebelt, 'the hero wears it; the hook is empty');
  t.ok(obj('lifebelt').done && obj('door').active, 'objective ticked; the door is next');

  // ---- beat 4: the porthole (not braced the first time)
  t.eq(level.phase, 'porthole', 'as the lifebelt goes on the porthole starts to go');
  t.ok(said.some((l) => l.text === 'The porthole!'), '"The porthole!"');
  const h0 = level.health.value;
  await run(0.6);
  t.ok(level.cabin.porthole.crack > 0.2 && !level.cabin.porthole.broken, 'the glass is cracking');
  t.ok(ui.state.mash && ui.state.mash.keys[0].key === 'Shift' && ui.state.mash.keys[0].state === 'hold', 'the strip says: hold Shift');
  await until(() => level.cabin.porthole.broken, 3);
  t.ok(level.cabin.porthole.broken, `the pane blows in after ${PORTHOLE.crack} s`);
  t.eq(level.beat, 'porthole', 'beat: porthole');
  const before = { x: level.player.position.x, z: level.player.position.z };
  await until(() => level.phase === 'door', 8);
  t.eq(level.phase, 'door', 'then the hero is free again');
  t.near(h0 - level.health.value, HEALTH.damage.knockdown, 3.5, `not braced: knocked down, ${HEALTH.damage.knockdown} damage`);
  const dragged = Math.hypot(level.player.position.x - before.x, level.player.position.z - before.z);
  t.ok(dragged > 0.6 && dragged < 1.3 && level.player.position.z > before.z, `...and dragged about a metre toward the bed (${dragged.toFixed(2)} m)`);
  await run(2.5);
  t.ok(level.flood.level >= WATER.porthole && level.flood.level < WATER.porthole + 0.25, `the water has jumped to ${WATER.porthole} m or more (${level.flood.level.toFixed(2)} m)`);
  t.ok(!level.player.jumpEnabled, 'no more jumping in this water');
  t.ok(level.player.inputEnabled && ui.state.controls, 'the player has control again');

  // ---- beat 5: the door
  await run(0.2);
  level.debug.teleport(ds.x + 0.2, ds.z + 0.4, Math.PI);
  await run(0.3);
  t.eq(ui.state.prompt, 'Open the door', 'now the door has its prompt');
  await tap('KeyF');
  await until(() => said.some((l) => l.text === "It's jammed."), 8);
  t.ok(obj('door').done && obj('force').active, 'jammed: the door objective ticks, forcing it is next');
  t.ok(level.cabin.lights.power > 0, 'the lights are still on at that moment');
  await until(() => level.cabin.lights.power === 0, 3);
  t.ok(level.cabin.lights.power === 0 && !level.cabin.lights.emergency, 'then the lights die');
  await until(() => level.cabin.lights.emergency, 3);
  t.ok(level.cabin.lights.emergency, 'and the red emergency lamp comes on');
  await until(() => level.phase === 'force', 10);
  t.eq(level.phase, 'force', 'the hero sets about the door');
  t.eq(getProgress().checkpoint, null, 'no checkpoint is saved: drowning means the chapter again');
  t.ok(said.some((l) => l.text === LINES.dark) && said.some((l) => l.text === LINES.force), '"The power\'s gone..." and "I\'ll have to force it."');

  // ---- beat 6: force it. A slip first: barge through a surge
  await run(0.1);
  t.ok(level.task === level.doorTask && ui.state.mash && ui.state.mash.stages === 3, 'the door task is on, three stages');
  t.eq(ui.state.controls, false, 'the controls panel makes way for the strip');
  const door = level.doorTask;
  const press = async (keys) => {
    for (const k of keys) input.simulate(k, true);
    await run(0.05);
    for (const k of keys) input.simulate(k, false);
    await run(0.1);
  };
  const CODE = { A: 'KeyA', D: 'KeyD', W: 'KeyW' };
  await until(() => door.cueState === 'active', 12);
  const h1 = level.health.value;
  await run(DOOR_TASK.cue.grace + 0.1);
  input.simulate('ShiftLeft', true); // braced, but barging all the same
  await press(['KeyA']);
  t.near(h1 - level.health.value, HEALTH.damage.thrownBack, 1.5, `barging during a surge: thrown back, ${HEALTH.damage.thrownBack} damage`);
  input.simulate('ShiftLeft', false);
  // then properly, to the end of stage 1
  const work = async (stopAt) => {
    for (let n = 0; n < 400 && !stopAt(); n++) {
      if (door.cueState) {
        input.simulate('ShiftLeft', true);
        await run(0.1);
        continue;
      }
      input.simulate('ShiftLeft', false);
      if (door.finishing) await press(['KeyA', 'KeyD']);
      else await press([CODE[door.expected]]);
    }
    input.simulate('ShiftLeft', false);
  };
  await work(() => door.stage >= 1);
  t.eq(door.stage, 1, 'stage 1 is passed');
  t.eq(level.beat, 'force2', 'beat: force2');
  t.eq(level.cabin.door.jamStage, 1, 'the frame has cracked');
  const lv1 = level.flood.level;
  await run(2.5);
  t.ok(level.flood.level >= lv1 + WATER.stageStep - 0.03, `the stage that gave lets more water in at once (+${(level.flood.level - lv1).toFixed(2)} m)`);
  t.ok(said.some((l) => l.text === LINES.caught), '"It\'s caught at the bottom."');
  t.ok(ui.state.mash.keys.some((k) => k.key === 'W'), 'the strip now has W, the kick');
  await work(() => door.stage >= 2);
  t.eq(level.beat, 'force3', 'beat: force3');
  await run(2.5);
  t.ok(level.flood.level > lv1 + 2 * WATER.stageStep - 0.03 && level.flood.level < FLOOD.drownDepth, `stage 2 passed: higher again (${level.flood.level.toFixed(2)} m)`);
  const info = level.debug.info();
  t.ok(info.depth < FLOOD.drownDepth && ui.state.breath === null, 'the hero can still breathe at the door');

  // ---- too slow: the water goes over the head of a hero still working the door, and it is the chapter again
  level.debug.setWater(2.1);
  await until(() => ui.state.breath !== null && ui.state.breath < 1, 5);
  t.ok(ui.state.breath !== null && ui.state.breath < 1, 'water over the head at the door: the breath meter shows');
  t.ok(!level.debug.info().floating, 'working the door the hero is planted, lifebelt or not');
  await until(() => level.phase === 'dead', 40);
  t.eq(level.phase, 'dead', 'out of breath, then out of health: the chapter is lost');
  await real(2700); // the fade to black
  t.eq(ui.modal, 'gameover', 'the game-over screen opens');
  t.eq(restarts, 0, 'nothing restarts by itself');
  await tap('Enter');
  t.eq(restarts, 1, 'Retry starts the chapter again');
  level.dispose();
  ui.hideGameOver();
  ui.fade(0, 0);

  // ---- the chapter again: a new level, from the waking
  resetProgress();
  beginChapter(1);
  level = new Level1Cabin(g);
  await level.build();
  level.onRestart = () => restarts++;
  level.start({ skipIntro: true });
  await run(0.5);
  t.eq(level.phase, 'explore', 'the restart begins at the waking, without the cutscene');
  const ri = level.debug.info();
  t.ok(ri.health === HEALTH.max && !ri.lifebelt && !level.cabin.porthole.broken && level.cabin.wardrobe.hasLifebelt, 'everything is as it was: full health, no lifebelt, the porthole whole');
  t.near(level.flood.level, WATER.start, 0.02, 'and the water is back where the chapter starts');

  // ---- left alone, the water fills the cabin: without the lifebelt the hero drowns standing on the floor
  level.debug.setWater(1.75);
  await run(1);
  t.ok(!level.debug.info().floating && ui.state.breath !== null, 'no lifebelt: the hero stands under it and the breath runs');
  level.debug.setWater(null);
  level.debug.skipTo('door'); // lifebelt on, free in the cabin
  await run(0.5);
  t.ok(level.debug.info().lifebelt, 'with the lifebelt on');
  level.debug.setWater(1.95);
  await run(3);
  const fl = level.debug.info();
  t.ok(fl.floating && level.player.position.y > 0.3, `the hero floats in deep water (lifted ${level.player.position.y.toFixed(2)} m)`);
  t.ok(ui.state.breath === null && level.phase === 'door', 'head out of the water: no breath lost, still playing');
  t.eq(level.hero.current, 'tread', 'treading water');
  level.debug.setWater(null); // let it climb again: it goes on to the ceiling
  t.ok(level.water.rate > 0, 'released, the water climbs again');
  level.water.rate = 0.2; // (hurry it for the test)
  await until(() => level.water.full, 10);
  t.ok(level.water.full && level.flood.level >= CABIN.height, 'the cabin fills to the ceiling');
  t.ok(level.player.position.y <= CABIN.height - HERO.height, 'the ceiling stops the hero rising');
  await until(() => ui.state.breath !== null && ui.state.breath < 1, 5);
  t.ok(ui.state.breath !== null, 'no air left under the ceiling: the breath runs even in a lifebelt');
  await until(() => level.phase === 'dead', 40);
  t.eq(level.phase, 'dead', 'a cabin full of water drowns the hero');
  await real(2700);
  ui.hideGameOver();
  ui.fade(0, 0);
  level.dispose();

  // ---- once more, to the door, for the way out
  resetProgress();
  beginChapter(1);
  level = new Level1Cabin(g);
  await level.build();
  level.start({ skipIntro: true });
  await run(0.3);
  level.debug.skipTo('force1');
  await run(0.5);

  // ---- force the door through the debug hook, and out
  t.ok(level.debug.winTask(), 'debug.winTask finishes the task in progress');
  await run(0.2);
  t.eq(level.phase, 'escape', 'the door bursts');
  t.ok(level.cabin.door.isOpen || level.cabin.door.openAmount > 0, 'the leaf swings out');
  t.ok(level.cabin.wedge.visible, 'the split wedge is in the water outside');
  t.ok(obj('force').done, 'objective ticked');
  await until(() => level.phase === 'complete', 25);
  t.eq(level.phase, 'complete', 'the corridor scene runs to its end');
  t.ok(said.some((l) => l.text === LINES.wedge), '"Wedged. From out here."');
  t.ok(said.some((l) => l.text === LINES.clear), '"Clear"? I was in there.');
  t.ok(said.some((l) => l.text === LINES.corridor), 'and the way to the boat deck');
  t.ok(level.player.position.z < -2.3, 'the hero is out in the corridor');
  t.ok(level.flood.level <= WATER.after + 0.01, 'the cabin has emptied into the corridor');
  await real(1700); // the fade to black
  t.eq(ui.modal, 'complete', 'the results screen opens');
  const res = ui.state.complete;
  t.eq(res.hero, 'Ada Ward', "it carries the player's name");
  t.eq(res.stats.map((x) => x.label).join(','), 'Time,Damage taken,Highest water', 'time, damage taken, highest water');
  level.dispose();
  ui.hideLevelComplete();
  ui.fade(0, 0);
  t.ok(ui.state.objectives.length === 0 && ui.state.health === null && ui.state.mash === null, 'dispose clears the HUD');

  // ---- the beats can each be reached directly (debug.skipTo), braced this time
  for (const beat of ['wardrobe', 'porthole', 'door', 'force1', 'force2', 'force3', 'escape']) {
    resetProgress();
    beginChapter(1);
    level = new Level1Cabin(g);
    await level.build();
    level.start({ skipIntro: true });
    await run(0.2);
    t.ok(level.debug.skipTo(beat), `skipTo('${beat}') is accepted`);
    if (beat === 'porthole') input.simulate('ShiftLeft', true);
    await run(beat === 'porthole' ? 4.5 : 1.2);
    input.simulate('ShiftLeft', false);
    const i2 = level.debug.info();
    if (beat === 'wardrobe') t.ok(level.phase === 'wardrobe' && level.task === level.wardrobeTask, 'wardrobe: the task is on');
    else if (beat === 'porthole') {
      t.eq(level.phase, 'door', 'porthole: braced, the hero comes through it standing');
      t.eq(level.health.value, HEALTH.max, '...and unhurt');
    } else if (beat === 'door') t.ok(level.phase === 'door' && i2.lifebelt && level.player.inputEnabled, 'door: free in the cabin, lifebelt on');
    else if (beat === 'escape') t.eq(level.phase, 'escape', 'escape: the door has burst');
    else {
      t.eq(level.phase, 'force', `${beat}: at the door`);
      t.eq(level.beat, beat, `${beat}: the beat is set`);
      t.eq(level.doorTask.stage, Number(beat.slice(-1)) - 1, `${beat}: the task is at that stage`);
    }
    t.ok(!level.debug.skipTo('nowhere'), 'an unknown beat is refused');
    level.dispose();
  }
  resetProfile();
  resetProgress();
}
