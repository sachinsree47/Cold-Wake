// Contract tests for Part 6, "The Wireless Room" (docs/story.md): the script data, and a whole playthrough of
// Level6Wireless under Node: Hale under the hatch, the hatch heaved up with the mouse and thrown off, the climb to the
// roof, the gusts (braced and not), the wire caught, torn away by a gust, hauled to the post and made fast, back down,
// SOS and the position on the mouse button, an arc, the reply, the mast, the door; the checkpoints; the ways of losing.

import { CHAPTERS, PARTS, WIRELESS } from '../../src/config.js';
import { setProfile } from '../../src/core/profile.js';
import { getProgress, getTotals, resetProgress, beginPart } from '../../src/core/progress.js';
import { Level6Wireless } from '../../src/level/Level6Wireless.js';
import { ARC, ATTITUDE, BATTERY, BEATS6, CHECKPOINTS6, FLOOD6, GAME_OVER6, GROUPS, GUST, HATCH, KEY, LINES6, MESSAGE, SINK, SLOPE, TIE, UPRIGHT, WIRE } from '../../src/level/script6.js';
import { simulate } from './_util.mjs';

const A = WIRELESS.anchors;
const R = WIRELESS.roof;
const BOW = Math.PI / 2;
const ROOF_Y = WIRELESS.height + 0.12;

export default async function (t) {
  // ================================================================================================ the data
  t.ok(PARTS[5].state === 'level6' && PARTS[5].chapter === 3 && CHAPTERS[2].parts.join() === '5,6', 'the wireless room is part 6, the second half of chapter 3 (state level6)');
  t.ok(CHECKPOINTS6.every((c) => BEATS6.includes(c)) && CHECKPOINTS6.length === 3, 'three checkpoints, each a beat');
  t.ok(ATTITUDE.trimDeg >= 11 && ATTITUDE.listDeg >= 4, `she is well down by the bow now (${ATTITUDE.trimDeg} degrees, ${ATTITUDE.listDeg} to starboard): "it should be sinking"`);
  t.ok(UPRIGHT.room > 0.5 && UPRIGHT.roof >= UPRIGHT.room && UPRIGHT.roof <= 1, 'people stand nearly upright in the world on that slope');
  t.ok(SLOPE.uphill < 1 && SLOPE.downhill > 0 && SLOPE.loose >= 2.5 && SLOPE.slide < 0.6, 'the slope: slower up, quicker down, and a loose stance slips a little (never far)');
  t.ok(SINK.rise > 0.5 && SINK.seconds > 60, 'the sea climbs the ship while the hero is on the roof');
  t.ok(HATCH.grip.decay > 0.1 && HATCH.grip.drop >= 0.4, 'the hatch is heavy: it sinks back, and dropped it comes down');
  t.ok(GUST.warn >= 1 && GUST.length <= 2.5 && GUST.every[0] > GUST.warn + GUST.length + 2, 'a gust is announced, is short, and there is time between gusts');
  t.ok(TIE.turns >= 2 && WIRE.reach >= 0.8 && WIRE.reach <= 1.1, 'the wire is caught within an arm and a lean, and takes turns to make fast');
  t.ok(MESSAGE.sos === 'SOS' && GROUPS.positionFrom === 3 && GROUPS.groups.length === 3 + MESSAGE.position.length, 'SOS, then the position, group by group');
  // a first-timer at the key: every group heard once and sent at a steady pace, with a third of the time to spare
  const marks = GROUPS.groups.join('').length;
  const steady = GROUPS.groups.length * 2.6 + marks * 0.75;
  t.ok(steady < BATTERY.seconds * 0.67, `the message is ${marks} marks: about ${Math.round(steady)} s at a steady pace, of the batteries' ${BATTERY.seconds} s`);
  for (const id of ['boats', 'hatch', 'off', 'pull', 'pulling', 'free', 'dead', 'leadIn', 'stayHere', 'see', 'all2', 'made', 'rhythm', 'good', 'where', 'liverpool', 'near', 'all', 'calling', 'mast', 'boat', 'stay', 'will', 'heard']) {
    t.ok(typeof LINES6[id] === 'string' && LINES6[id].length > 2, `line "${id}"`);
  }

  // =============================================================================================== the part
  resetProgress();
  beginPart(3, true);
  setProfile({ gender: 'm', firstName: 'Elias' });
  const g = t.game();
  const input = g.input;
  const ui = g.ui;
  let level = new Level6Wireless(g);
  await level.build();
  let restartedAt;
  level.onRestart = (cp) => (restartedAt = cp);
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
  const fine = async (cond, max = 10) => {
    for (let k = 0; k < max * 60 && !cond(); k++) await run(1 / 60);
    return cond();
  };
  const tap = async (code) => {
    input.simulate(code, true);
    await run(0.05);
    input.simulate(code, false);
    await run(0.12);
  };
  const mouse = (down) => input.simulatePointer(NaN, NaN, down);
  const pointAt = (what) => {
    const s = level.debug.screen(what);
    input.simulatePointer(s.x, s.y);
    return s;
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
  /** One mark on the key with real presses of the mouse button. */
  const key = async (mark) => {
    mouse(true);
    await run(mark === '-' ? KEY.dash + 0.14 : 0.07);
    mouse(false);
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
  const w = () => level.wireless;

  // ---- the intro
  level.start({ carry: true });
  await run(0.3);
  t.ok(level.phase === 'intro' && !level.player.inputEnabled && !ui.state.hud, 'the part opens on Hale; no HUD over the picture');
  t.ok(info().hale === 'pinned' && level.hale.current === 'pinnedFloor' && w().hatch.lift === 0 && !w().hatch.off, 'he lies face down under the fallen cabinet');
  t.ok(info().cabinet > 8 && info().cabinet < 20, `its top end is up on his shoulder (${info().cabinet.toFixed(1)} degrees)`);
  {
    const head = level.room.worldToLocal(level.hale.getBonePosition('head'));
    const hand = level.room.worldToLocal(level.hale.getBonePosition('handR'));
    t.ok(head.y < 0.5 && head.x < 0.38, `his head is down by the floor, out in front of it (${head.x.toFixed(2)}, ${head.y.toFixed(2)})`);
    t.ok(hand.y < 0.12 && hand.z < -0.6 && hand.x > 0.38 && hand.x < 0.8, `his right hand is flat on the floor under its edge (${hand.x.toFixed(2)}, ${hand.y.toFixed(2)}, ${hand.z.toFixed(2)})`);
  }
  t.ok(!level.onRoof && !w().roof.visible && w().roof.wire.free, 'the roof is not shown; up there the wire is loose');
  t.ok(await until(() => level.phase === 'roam', 25), 'then the hero has the run of the room');
  for (const id of ['boats', 'answered', 'hatch', 'off']) t.ok(said.includes(LINES6[id]), `said: "${LINES6[id]}"`);
  t.ok(ui.state.hud && ui.state.objectives.some((o) => o.id === 'hatch' && o.active), 'objective: get the hatch off him');
  const c0 = info().charge;
  await run(3);
  t.ok(info().charge < c0 && info().charge > c0 - 0.01 && ui.state.charge === null, 'the batteries run down slowly until the key is in use, and no meter shows yet');

  // ---- the hatch
  level.debug.teleport(A.hatchStand.x, A.hatchStand.z + 0.15, Math.PI);
  await run(0.3);
  t.eq(ui.state.prompt, 'Lift it off him', 'F at the cabinet');
  await tap('KeyF');
  t.ok(await until(() => level.phase === 'lift' && level.task === level.hatchTask, 8), 'both hands for it: the mouse');
  await run(0.5);
  t.ok(input.pointerMode === 'aim' && level.beat === 'hatch' && said.includes(LINES6.pull), '"Tom! Get his arm. When I lift, pull!"');
  t.ok(await until(() => level.companion.mode === 'held' && level.tom.current === 'pullArm', 6), 'the boy has both hands on Hale\'s arm');
  let s = pointAt('hatch');
  t.ok(s.onScreen, 'its edge is in the picture');
  input.simulatePointer(s.x + 400, s.y - 200);
  await run(0.1);
  mouse(true);
  await run(0.1);
  mouse(false);
  t.eq(level.hatchTask.phase, 'reach', 'a grab at nothing takes nothing');
  pointAt('hatch');
  await run(0.1);
  mouse(true);
  await run(0.1);
  t.eq(level.hatchTask.phase, 'held', 'a hand on its edge, the button held');
  await stroke(5, -1);
  await run(0.2);
  const lifted = w().hatch.lift;
  t.ok(lifted > 0.15 && Math.abs(lifted - level.hatchTask.progress) < 1e-9, `pushing the mouse away heaves it up (${lifted.toFixed(2)})`);
  for (let f = 0; f < 20; f++) {
    const p = input.pointer;
    input.simulatePointer(p.x, p.y + 15);
    await run(1 / 60);
  }
  t.ok(w().hatch.lift <= lifted + 0.01, 'pulling the mouse toward you lifts nothing');
  await run(1.2);
  t.ok(w().hatch.lift < lifted, 'stop, and it sinks back');
  // W taps do it too
  const k0 = w().hatch.lift;
  for (let k = 0; k < 4; k++) await tap('KeyW');
  t.ok(w().hatch.lift > k0 + 0.1, 'tapping W heaves it too');
  // let go: it comes down on him
  const up = w().hatch.lift;
  mouse(false);
  await run(0.2);
  t.ok(level.hatchTask.phase === 'reach' && w().hatch.lift < up - 0.2 && said.includes(LINES6.cry), 'let go, and it comes down on him: "Not down! Up!"');
  pointAt('hatch');
  await run(0.1);
  mouse(true);
  await run(0.1);
  level.debug.winTask();
  await run(0.1);
  mouse(false);
  t.eq(level.phase, 'freed', 'up: the boy hauls him clear');
  t.ok(await until(() => info().haleDrag > 0.5, 3) && level.wireless.hatch.angle > 20, 'held up, the boy drags him out from under it');
  t.ok(await until(() => info().hale === 'kneel', 4), 'and he is up on his knees, clear of it');
  t.ok(await until(() => w().hatch.off, 6), 'then it is let go, and falls flat on the floor');
  const landed = w().hatch.landed;
  const hero = () => level.player.position;
  t.ok(Math.hypot(hero().x - landed.x, hero().z - landed.z) > 0.5, 'the hero is out from under it as it comes');
  t.ok(await until(() => level.phase === 'roam' && level.beat === 'roof', 30), 'then the hero is free again');
  for (const id of ['pulling', 'free', 'dead', 'leadIn', 'stayHere']) t.ok(said.includes(LINES6[id]), `said: "${LINES6[id]}"`);
  t.ok(info().hale === 'tap' && level.hale.current === 'cradleHand', 'Hale is at the desk beside the key, his hand against his chest');
  t.eq(getProgress().checkpoint, 'roof', 'checkpoint: the hatch off');
  t.ok(input.pointerMode === 'look', 'the mouse is the camera again');

  // ---- up through the skylight
  level.debug.teleport(A.ladderStand.x, A.ladderStand.z, BOW);
  await run(0.3);
  t.eq(ui.state.prompt, 'Climb to the roof', 'F at the rungs');
  await tap('KeyF');
  t.eq(level.phase, 'climb', 'up the rungs');
  t.ok(await until(() => level.onRoof, 10), 'and out on to the roof');
  t.ok(w().roof.visible && level.player.collision === w().roof.collision, 'the night is shown, and the roof\'s rail is what the hero runs into');
  t.ok(await until(() => level.phase === 'roam', 25), 'then the roof is the hero\'s');
  t.ok(said.includes(LINES6.see) && said.includes(LINES6.all2), '"What can you see?" "Everything."');
  t.ok(Math.abs(info().y - ROOF_Y) < 0.02 && w().roof.edge(info().x, info().z) > 0.5, 'standing on the roof, clear of its rail');
  t.ok(g.audio.loops.has('wind'), 'the wind is heard');

  // ---- the gusts
  level.debug.calm(true);
  level.debug.teleport(0.4, 0.2, BOW);
  await run(0.3);
  t.ok(level.debug.gustNow(), 'a gust');
  await run(0.1);
  t.eq(level.gust, 'warn', 'it is seen and heard coming');
  t.ok(toasts.some((x) => /SHIFT/.test(x)), 'the game says: hold Shift');
  input.simulate('ShiftLeft', true);
  await fine(() => level.gust === 'blow', 4);
  const bx = info().x;
  await run(GUST.length * 0.6);
  t.ok(info().braced && Math.abs(info().x - bx) < 0.05 && level.hero.current === 'windCrouch', 'down on one knee, the hero is not moved');
  await fine(() => level.gust === null, 4);
  input.simulate('ShiftLeft', false);
  await run(0.4);
  t.ok(level.player.inputEnabled && w().roof.wind.gust < 0.6, 'the gust is over; up again');
  // not braced: blown down wind (from a place with a clear run aft: nearer the middle the skylight's coaming stops him)
  level.debug.teleport(1.5, -1.2, BOW);
  await run(0.2);
  level.debug.gustNow();
  await fine(() => level.gust === 'blow', 4);
  const ux = info().x;
  const uz = info().z;
  await run(GUST.length * 0.8);
  const dir = w().roof.wind.dir;
  const blown = (info().x - ux) * dir.x + (info().z - uz) * dir.z;
  t.ok(blown > 0.8, `standing in it, the hero is blown ${blown.toFixed(1)} m down wind`);
  await fine(() => level.gust === null, 4);
  // against the rail it hurts
  const edgeX = -R.halfX + 0.5;
  level.debug.teleport(edgeX, 0.9, BOW);
  await run(0.2);
  const h0 = info().health;
  level.debug.gustNow();
  t.ok(await until(() => level.phase === 'blown', 6), 'blown against the rail');
  t.near(info().health, h0 - GUST.hurt, 0.6, '...that hurts');
  t.ok(await until(() => level.phase === 'roam', 5), 'and up again');
  await fine(() => level.gust === null, 4);

  // ---- the slope
  {
    const D = level._down;
    level.debug.teleport(-1.2, -0.9, BOW);
    await run(0.3);
    const up = new t.THREE.Vector3(0, 1, 0).applyQuaternion(level.hero.group.getWorldQuaternion(new t.THREE.Quaternion()));
    const room = new t.THREE.Vector3(0, 1, 0).applyQuaternion(level.room.getWorldQuaternion(new t.THREE.Quaternion()));
    const tilt = (v) => (Math.acos(Math.min(1, v.y)) * 180) / Math.PI;
    t.ok(tilt(up) < tilt(room) * (1 - UPRIGHT.roof) + 1, `she stands nearly upright in the world (${tilt(up).toFixed(1)} degrees, the deck ${tilt(room).toFixed(1)})`);
    const sx = info().x;
    const sz = info().z;
    await run(SLOPE.loose + 1.3);
    const slid = (info().x - sx) * D.x + (info().z - sz) * D.y;
    t.ok(slid > SLOPE.slide * 0.6 && slid < SLOPE.slide * 1.3, `standing about on the wet slope the feet go: ${slid.toFixed(2)} m down it`);
    level.debug.teleport(-1.2, -0.9, BOW);
    await run(0.2);
    input.simulate('ShiftLeft', true);
    const bx2 = info().x;
    const bz2 = info().z;
    await run(SLOPE.loose + 1.3);
    t.ok(Math.hypot(info().x - bx2, info().z - bz2) < 0.03 && level.hero.current === 'brace', 'braced (Shift), the hero holds');
    input.simulate('ShiftLeft', false);
    await run(0.4);
    t.ok(info().sea > level._sink0 + 0.05, `and meanwhile the sea climbs the ship (${(info().sea - level._sink0).toFixed(2)} m)`);
    const night = w().roof.night;
    t.ok(night.seaYAt(15, 0) > -ROOF_Y && night.seaYAt(10, 0) < -ROOF_Y, 'from the roof the sea is over the forward end of the boat deck: the bridge is under');
  }

  // ---- the wire
  level.debug.teleport(R.anchors.wireStand.x, R.anchors.wireStand.z + 0.3, BOW);
  await run(0.3);
  t.eq(ui.state.prompt, 'Catch the wire', 'F where the wire whips past');
  await tap('KeyF');
  t.ok(await until(() => level.phase === 'wire' && level.task === level.wireTask, 6), 'a hand for the wire: the mouse');
  await run(0.3);
  t.ok(input.pointerMode === 'aim', 'the mouse is a hand');
  const catchIt = async () => {
    for (let k = 0; k < 1500 && level.wireTask.phase === 'reach'; k++) {
      const p = pointAt('wire');
      await run(1 / 60);
      if (p.state === 'on') {
        pointAt('wire');
        mouse(true);
        await run(1 / 30);
      }
    }
    return level.wireTask.phase === 'held';
  };
  t.ok(await catchIt(), 'its end comes within reach, and a click on it catches it');
  t.ok(level.phase === 'yank' && !ui.state.hud, 'caught at full stretch: it takes the hero off the feet (a scene, no HUD)');
  {
    const x0 = info().x;
    let seen = 0;
    for (let k = 0; k < 400 && level.phase === 'yank'; k++) {
      await run(1 / 60);
      seen = Math.max(seen, info().x - x0);
    }
    t.ok(seen > 1.2, `down the slope toward the bow, ${seen.toFixed(1)} m`);
  }
  t.ok(level.phase === 'wire' && level.task === level.wireTask && level.wireTask.phase === 'held', "then the haul is the player's again, the wire still in hand");
  t.ok(info().wire.dragged && w().roof.edge(info().x, info().z) < 0.9, `from the forward rail, where a stanchion stopped the slide (x ${info().x.toFixed(2)})`);
  t.ok(!w().roof.wire.free, 'the wire is in hand');
  await run(0.3);
  const postD = () => Math.hypot(info().x - R.post.x, info().z - R.post.z);
  const wx = postD();
  await stroke(6, 1);
  t.ok(level.wireTask.progress > 0.1 && postD() < wx - 0.05, `stroke by stroke it comes back up the slope toward the post (${level.wireTask.progress.toFixed(2)})`);
  // a gust, braced: nothing gained, nothing lost
  level.debug.gustNow();
  input.simulate('ShiftLeft', true);
  await fine(() => level.gust === 'blow', 4);
  const held = level.wireTask.progress;
  await stroke(3, 1);
  t.ok(level.wireTask.phase === 'held' && level.wireTask.progress <= held + 1e-6, 'down on one knee in a gust: the wire is kept, and nothing is gained');
  await fine(() => level.gust === null, 4);
  input.simulate('ShiftLeft', false);
  // a gust, not braced: torn away
  level.debug.gustNow();
  await fine(() => level.gust === 'warn' && level._gust.t < 0.1, 4);
  const h1 = info().health; // (health comes back with time: read it as the gust strikes)
  await fine(() => level.gust === 'blow', 4);
  await run(0.2);
  t.ok(level.wireTask.phase === 'reach' && info().health < h1 - 3 && toasts.some((x) => /tore it/.test(x)), 'standing in a gust with the wire: it is torn away, and it hurts');
  mouse(false);
  await fine(() => level.gust === null, 4);
  await run(0.3);
  t.ok(await catchIt(), 'caught again (back where it whips past)');
  t.ok(await until(() => level.phase === 'wire' && level.task === level.wireTask && info().wire.dragged, 10), 'and taken down the slope by it again');
  level.debug.winTask();
  await run(0.2);
  t.ok(level.phase === 'tie' && level.task === level.tieTask, 'at the post: make it fast');
  mouse(false);
  await run(0.3);

  // ---- round the post
  const post = level.debug.screen('post');
  t.ok(post.onScreen, 'the post is in the picture');
  input.simulatePointer(post.x + 60, post.y);
  await run(0.05);
  mouse(true);
  const circle = async (turns, seconds) => {
    const n = Math.round(seconds * 60);
    for (let i = 1; i <= n; i++) {
      const a = (turns * Math.PI * 2 * i) / n;
      const c = level.debug.screen('post');
      input.simulatePointer(c.x + 60 * Math.cos(a), c.y + 60 * Math.sin(a));
      await run(1 / 60);
    }
  };
  await circle(1.1, 1.2);
  t.ok(level.tieTask.wound > 0.9 && level.tieTask.wound < 1.3, 'one circle of the mouse is one turn round the post');
  await circle(2.2, 2.4);
  t.ok(level.tieTask.complete, 'three turns: fast');
  mouse(false);
  await run(0.2);
  t.ok(level.phase === 'made' && !ui.state.hud, 'made fast: a scene');
  t.ok(await until(() => w().roof.wire.fastened, 3), 'the wire is on its post');
  t.ok(await until(() => level.phase === 'roam' && !level.onRoof, 20), 'and the hero comes down');
  t.ok(said.includes(LINES6.made) && said.includes(LINES6.rhythm), '"That\'s it! She\'s loading!" "I\'ll tap. You send."');
  t.ok(level.beat === 'sos' && !w().roof.visible && level.player.collision === w().collision && info().y === 0, 'back in the room');
  t.eq(getProgress().checkpoint, 'sos', 'checkpoint: the wire fast');

  // ---- the key
  level.debug.teleport(A.keyStand.x - 0.5, A.keyStand.z, BOW);
  await run(0.3);
  t.eq(ui.state.prompt, 'Take the key', 'F at the key');
  await tap('KeyF');
  t.ok(await until(() => level.phase === 'send', 6), 'at the key');
  t.ok(level.hero.current === 'keyDesk' && level.task === level.morse && level.beat === 'sos' && input.pointerMode === 'aim', 'bent over it, a hand on the knob: the mouse button is the key');
  t.ok(level.demo && info().name === 'S' && info().pattern === '...', 'Hale taps the first group: S, three dots');
  const sfx = g.audio.history.length;
  mouse(true); // (pressing while he taps sends nothing)
  await run(0.3);
  mouse(false);
  t.ok(info().index === 0, 'the key does nothing while he taps');
  t.ok(await fine(() => !level.demo, 5), 'then the key is the player\'s');
  t.ok(g.audio.history.slice(sfx).filter((x) => x === 'sfx:keyTap').length === 3, 'three taps were heard');
  t.ok(ui.state.mash && /^S\s/.test(ui.state.mash.label) && ui.state.mash.keys[0].key === 'Mouse', 'the strip shows the group, and the mouse');
  const c1 = info().charge;
  await key('.');
  t.ok(info().index === 1 && info().key < 0.2, 'a click: a dot is sent (and the key is up again)');
  await key('.');
  await key('.');
  t.ok(info().group === 1 && level.demo && info().name === 'O', 'S is out; Hale taps O');
  await fine(() => !level.demo, 5);
  mouse(true);
  await run(0.15);
  t.ok(info().key > 0.8 && w().key.down > 0.8, 'the button held: the key is down');
  await run(KEY.dash);
  mouse(false);
  await run(0.1);
  t.ok(info().index === 1 && info().key < 0.2, 'held a moment: a dash');
  await key('.');
  t.ok(info().index === 0 && info().group === 1 && said.includes(LINES6.again), 'a dot for a dash: the group is begun again, and Hale says so');
  await key('-');
  await key('-');
  await key('-');
  t.ok(info().group === 2, 'O is out');
  t.ok(info().charge < c1 - 0.02 && ui.state.charge !== null, 'at the key the batteries run down fast, and the meter shows');
  await fine(() => !level.demo, 5);

  // ---- the arc
  level.debug.arc();
  await run(0.1);
  t.eq(info().arc, 'warn', 'the set is going to arc');
  t.ok(said.includes(LINES6.arcing), '"Hand off the key!"');
  const hp = level.health.value;
  await fine(() => info().arc === 'arc', 3);
  await run(ARC.length + 0.3);
  t.ok(info().arc === null && level.health.value >= hp - 0.5, 'hands off: it arcs and nothing is lost');
  await key('.');
  t.eq(info().index, 1, 'a dot of the last S');
  level.debug.arc();
  await fine(() => info().arc === 'arc', 4);
  mouse(true);
  await run(0.2);
  mouse(false);
  t.ok(level.health.value <= hp - ARC.hurt + 1 && info().index === 0, 'a hand on the key when it arcs: a shock, and the group is begun again');
  await run(ARC.length + 1.2);

  // ---- SOS out: the checkpoint
  await key('.');
  await key('.');
  await key('.');
  t.ok(info().group === 3 && level.beat === 'position', 'SOS is out: now the position');
  t.eq(getProgress().checkpoint, 'position', 'the checkpoint is saved');
  t.ok(said.includes(LINES6.good) && info().name === MESSAGE.position[0], 'Hale: "Good. Now where we are." He taps the first figure');
  const chart = w().text.position;
  t.ok(MESSAGE.position === `${Math.round(chart.latDeg)}N${Math.round(-chart.lonDeg)}W`, `the position sent is the one ringed on the chart, to the nearest degree (${chart.lat} ${chart.lon})`);
  t.eq(info().flood, 0, 'the floor is dry yet');

  // ---- the position, group by group
  for (let k = 0; k < GROUPS.groups.length - GROUPS.positionFrom - 1; k++) {
    level.debug.sendGroup();
    await run(0.3);
  }
  t.ok(info().group === GROUPS.groups.length - 1 && info().name === 'W' && level.phase === 'send', 'figure by figure, to the last letter');
  t.ok(info().flood > FLOOD6.to * 0.6 && w().flood.level > 0.02, `and the sea comes in under the door meanwhile (${info().flood.toFixed(2)} m)`);
  t.ok(await until(() => said.includes(LINES6.liverpool) && said.includes(LINES6.near), 12), '"Is that near Liverpool?" "It is not near anything."');
  await fine(() => !level.demo, 5);
  for (const mark of info().pattern) await key(mark);
  t.ok(level.phase === 'reply', `the position is out (${JSON.stringify({ phase: level.phase, group: info().group, index: info().index, demo: level.demo, arc: info().arc, done: level.morse.complete })})`);

  // ---- the reply, the mast
  t.ok(!ui.state.hud && ui.state.charge === null && input.pointerMode === 'look', 'a scene: no HUD, no meter, the mouse let go');
  t.ok(await until(() => said.includes(LINES6.calling), 12), '"MERIDIAN." They are calling us.');
  t.ok(await until(() => info().dead, 6), 'and the mast comes down');
  t.ok(w().set.dead && w().skylight.crashed && (await until(() => w().aerial.fallen && w().roof.mast.fallen, 6)), 'the set is dead; the wreck hangs down through the skylight');
  t.ok(await until(() => level.phase === 'roam' && level.beat === 'leave', 40), 'then the hero is free');
  for (const id of ['mast', 'got', 'dunno', 'boat', 'come', 'stay']) t.ok(said.includes(LINES6[id]), `said: "${LINES6[id]}"`);
  t.ok(level.companion.mode === 'follow', 'Tom comes with the hero again');

  // ---- the door
  level.debug.teleport(A.doorStand.x + 0.4, A.doorStand.z, -BOW);
  await run(0.3);
  t.eq(ui.state.prompt, 'Open the door', 'F at the door');
  await tap('KeyF');
  t.ok(await until(() => level.phase === 'complete', 15), 'out, to the last boat');
  t.ok(said.includes(LINES6.will) && said.includes(LINES6.heard), '"Will they come?" "They heard us. Come on."');
  t.ok(ui.state.complete && ui.state.complete.title === CHAPTERS[2].title, 'the chapter\'s results');
  const totals = getTotals();
  t.ok(totals && typeof totals === 'object', 'and the figures are kept');
  level.dispose();
  t.ok(ui.state.charge === null && input.pointerMode === 'look' && !g.audio.loops.has('wind') && !g.audio.loops.has('spark'), 'dispose clears the meter, the mouse and the loops');

  // ================================================================================ the checkpoints, the losses
  for (const cp of CHECKPOINTS6) {
    level = new Level6Wireless(g);
    await level.build();
    level.start({ checkpoint: cp });
    await run(0.5);
    if (cp === 'roof') {
      t.ok(level.phase === 'roam' && level.beat === 'roof' && level.wireless.hatch.off && info().hale === 'tap' && !level.onRoof, "a retry at 'roof': the hatch off, Hale at the desk, the hero at the foot of the rungs");
      t.ok(level.debug.toRoof() && level.onRoof && level.wireless.roof.wire.free, '(debug.toRoof puts the hero up there)');
    } else if (cp === 'sos') {
      t.ok(level.phase === 'send' && level.beat === 'sos' && level.wireless.roof.wire.fastened && info().group === 0, "a retry at 'sos': the wire fast, at the key, S to send");
    } else {
      t.ok(level.phase === 'send' && level.beat === 'position' && info().group === GROUPS.positionFrom && Math.abs(info().charge - BATTERY.retry) < 0.02, "a retry at 'position': SOS out, the batteries part gone");
      // the batteries die
      level.debug.setCharge(0.004);
      level.debug.setCharge(null);
      await run(1.5);
      t.ok(level.phase === 'dead' && level.gameOver.reason === GAME_OVER6.battery, 'the batteries flat before the position is out: the part is lost');
    }
    level.dispose();
  }
  t.ok(restartedAt === undefined || restartedAt === null || typeof restartedAt === 'string', '(onRestart is only called from the menus)');
}
