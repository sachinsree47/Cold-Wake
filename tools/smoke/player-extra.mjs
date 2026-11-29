// Extra numeric checks for the player module (movement.js, PlayerController, ThirdPersonCamera).
//   node tools/smoke.mjs player-extra

import {
  createMoveState,
  stepMovement,
  intentFromInput,
  speedMultiplier,
  makeWalkScript,
  stepWalkScript,
  locomotionClip,
} from '../../src/player/movement.js';
import { PlayerController } from '../../src/player/PlayerController.js';
import { ThirdPersonCamera } from '../../src/player/ThirdPersonCamera.js';
import { CollisionWorld } from '../../src/core/collision.js';
import { Cabin } from '../../src/world/cabin/Cabin.js';
import { Humanoid } from '../../src/characters/Humanoid.js';
import { applyAttitude } from '../../src/core/attitude.js';
import { DEG, RNG, angleDelta } from '../../src/core/mathx.js';
import { CABIN, PLAYER, CAMERA, HERO } from '../../src/config.js';
import { isFree, simulate } from './_util.mjs';
import v8 from 'node:v8';
import vm from 'node:vm';

/**
 * A full garbage collection, whether or not node was started with --expose-gc. Without one on each side of a
 * measurement, `heapUsed` only says where the last scavenge happened to fall, and a memory check passes or fails
 * by luck (this one did: it failed on untouched v0.1.0 whenever the collector was actually run first).
 */
let collect = null;
function forceGc() {
  if (!collect) {
    if (typeof globalThis.gc === 'function') collect = globalThis.gc;
    else {
      v8.setFlagsFromString('--expose-gc');
      collect = vm.runInNewContext('gc');
    }
  }
  collect();
}

const DT = 1 / 60;

/** Run the pure simulation for `seconds` with a constant intent; returns the state. */
function run(s, intent, seconds, collision = null, dt = DT, each = null) {
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) {
    stepMovement(s, intent, dt, collision, PLAYER);
    each?.(s, i);
  }
  return s;
}

export default async function (t) {
  const { THREE } = t;

  // ------------------------------------------------------------------ speed curves (open floor)
  for (const [depth] of PLAYER.waterSpeedCurve) {
    const mult = speedMultiplier(PLAYER, depth);
    for (const runHeld of [false, true]) {
      const s = createMoveState(0, 0, 0);
      s.waterDepth = depth;
      run(s, { x: 0, z: 1, run: runHeld }, 2.5);
      const want = (runHeld ? PLAYER.runSpeed : PLAYER.walkSpeed) * mult;
      t.near(s.speed, want, 0.01, `steady ${runHeld ? 'run' : 'walk'} speed at depth ${depth} = ${want.toFixed(2)} m/s`);
      t.eq(locomotionClip(s), depth > PLAYER.wadeDepth ? 'wade' : runHeld ? 'run' : 'walk', `gait at depth ${depth} (${runHeld ? 'run' : 'walk'} held)`);
    }
  }

  // heavier starts and stops in deeper water
  const timeTo90 = (depth) => {
    const s = createMoveState(0, 0, 0);
    s.waterDepth = depth;
    const want = PLAYER.walkSpeed * speedMultiplier(PLAYER, depth) * 0.9;
    let time = 0;
    while (s.speed < want && time < 5) {
      stepMovement(s, { x: 0, z: 1, run: false }, DT, null, PLAYER);
      time += DT;
    }
    return time;
  };
  const stopDistance = (depth) => {
    const s = createMoveState(0, 0, 0);
    s.waterDepth = depth;
    run(s, { x: 0, z: 1, run: true }, 2);
    const z0 = s.z;
    run(s, { x: 0, z: 0, run: false }, 2);
    return s.z - z0;
  };
  const t0 = timeTo90(0);
  const t1 = timeTo90(1.35);
  t.ok(t0 > 0.05 && t0 < 0.2, `dry start is crisp (${t0.toFixed(3)} s to 90 % walk speed)`);
  t.ok(t1 > t0 * 1.3, `chest-deep start is heavier (${t1.toFixed(3)} s vs ${t0.toFixed(3)} s, relative to the lower target speed)`);
  const d0 = stopDistance(0);
  t.ok(d0 > 0.2 && d0 < 0.5, `running stop on a dry floor slides ${d0.toFixed(2)} m`);
  t.ok(stopDistance(0.95) / (PLAYER.runSpeed * speedMultiplier(PLAYER, 0.95)) > d0 / PLAYER.runSpeed, 'stopping in deep water takes longer relative to speed');

  // ------------------------------------------------------------------ frame-rate independence and sub-stepping
  const covered = (dt) => run(createMoveState(0, 0, 0), { x: 1, z: 0, run: false }, 1.2, null, dt).x;
  const ref = covered(1 / 60);
  for (const dt of [1 / 144, 1 / 30, 1 / 20, 0.1]) {
    t.near(covered(dt), ref, ref * 0.02, `distance in 1.2 s at ${Math.round(1 / dt)} fps matches 60 fps`);
  }
  // a long hitch cannot tunnel through a thin wall
  {
    const w = new CollisionWorld();
    w.addBox({ min: [1, 0, -5], max: [1.05, 2, 5] });
    const s = createMoveState(0, 0, Math.PI / 2);
    run(s, { x: 1, z: 0, run: true }, 1, w);
    stepMovement(s, { x: 1, z: 0, run: true }, 0.25, w, PLAYER);
    t.ok(s.x <= 1 - HERO.radius + 1e-6, `a 250 ms hitch does not tunnel through a 5 cm wall (x ${s.x.toFixed(3)})`);
  }

  // ------------------------------------------------------------------ no drift
  {
    const s = createMoveState(0.3, -0.2, 1);
    run(s, { x: 0, z: 0, run: false }, 10);
    t.ok(s.x === 0.3 && s.z === -0.2 && s.heading === 1 && !s.moving, 'standing still on open floor never drifts');
    const cabin = new Cabin(t.game());
    const p = createMoveState(-CABIN.halfX + HERO.radius, -1.2, 0);
    run(p, { x: 0, z: 0, run: false }, 10, cabin.collision);
    t.ok(Math.abs(p.x + CABIN.halfX - HERO.radius) < 1e-9 && Math.abs(p.z + 1.2) < 1e-9, 'standing against a wall never drifts');
    cabin.dispose();
  }

  // ------------------------------------------------------------------ wall sliding keeps the tangential speed
  {
    const w = new CollisionWorld();
    w.addBox({ min: [-10, 0, 1], max: [10, 2, 1.2] }); // wall in front (+Z)
    for (const deg of [20, 45, 70]) {
      const a = deg * DEG; // angle of the intent away from the wall's tangent (+X), into the wall
      const s = createMoveState(0, 1 - HERO.radius - 0.2, 0);
      const intent = { x: Math.cos(a), z: Math.sin(a), run: false };
      run(s, intent, 1.5, w);
      t.near(s.speed, PLAYER.walkSpeed * Math.cos(a), 0.02, `sliding along a wall at ${deg} keeps the tangential speed (${s.speed.toFixed(3)} m/s)`);
      t.ok(Math.abs(s.gvz) < 1e-6 && s.blocked, `...without moving into the wall (${deg})`);
    }
    // head-on: not moving, idle
    const s = createMoveState(0, 0.4, 0);
    run(s, { x: 0, z: 1, run: true }, 1.5, w);
    t.ok(!s.moving && locomotionClip(s) === 'idle', 'pushing head-on into a wall shows idle, not running on the spot');
  }

  // ------------------------------------------------------------------ corners: no jitter
  {
    const cabin = new Cabin(t.game());
    const s = createMoveState(-1.0, -1.0, 0);
    for (const ang of [0.6, 0.785, 1.0]) {
      const intent = { x: -Math.cos(ang), z: -Math.sin(ang), run: true };
      run(s, intent, 3, cabin.collision); // settle into the aft / door-wall corner (beside the washstand)
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      let minH = Infinity;
      let maxH = -Infinity;
      let flips = 0;
      let clip = locomotionClip(s);
      run(s, intent, 2, cabin.collision, DT, (st) => {
        minX = Math.min(minX, st.x);
        maxX = Math.max(maxX, st.x);
        minZ = Math.min(minZ, st.z);
        maxZ = Math.max(maxZ, st.z);
        minH = Math.min(minH, st.heading);
        maxH = Math.max(maxH, st.heading);
        const c = locomotionClip(st);
        if (c !== clip) flips++;
        clip = c;
      });
      t.ok(maxX - minX < 1e-4 && maxZ - minZ < 1e-4, `pushing into a corner (${ang}) does not jitter the position`);
      t.ok(maxH - minH < 1e-3 && flips === 0 && clip === 'idle', `...nor the heading or the clip (${clip})`);
    }
    cabin.dispose();
  }

  // ------------------------------------------------------------------ steps alternate at stride length
  {
    const s = createMoveState(0, 0, 0);
    const feet = [];
    run(s, { x: 0, z: 1, run: false }, 4, null, DT, (st) => {
      for (let i = 0; i < st.footfalls; i++) feet.push(st.foot);
    });
    const expected = (s.z - 0) / PLAYER.stepLengthWalk;
    t.ok(Math.abs(feet.length - expected) <= 1, `walk footfalls (${feet.length}) match distance / stride (${expected.toFixed(1)})`);
    t.ok(feet.every((f, i) => i === 0 || f !== feet[i - 1]) && feet[0] === 'L', 'feet alternate, starting with the left');
  }

  // ------------------------------------------------------------------ scripted walk
  {
    const s = createMoveState(0, 0, 0);
    const script = makeWalkScript(s, 1.3, -0.7, { heading: 2 }, PLAYER);
    let done = false;
    let time = 0;
    while (!done && time < 20) {
      done = stepWalkScript(s, script, DT, PLAYER);
      time += DT;
    }
    t.ok(done && s.x === 1.3 && s.z === -0.7 && Math.abs(angleDelta(s.heading, 2)) < 1e-9, `walk script lands exactly with the final heading (${time.toFixed(2)} s)`);
    const slow = makeWalkScript(s, -4, 3, { speed: 0.001 }, PLAYER);
    let n = 0;
    while (!stepWalkScript(s, slow, 0.5, PLAYER) && n < 1000) n++;
    t.ok(n < 1000 && s.x === -4 && s.z === 3, `a pathologically slow walk still finishes (${n} big steps)`);
  }

  // ------------------------------------------------------------------ controller: teleport, walkTo, stats
  const game = t.game();
  const input = game.input;
  const release = () => {
    for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft']) input.simulate(k, false);
    input.endFrame();
  };
  {
    const cabin = new Cabin(game);
    const hero = new Humanoid({ preset: 'hero' });
    const player = new PlayerController(game, { humanoid: hero, collision: cabin.collision });
    const frame = (dt = DT, yaw = Math.PI) => {
      player.update(dt, yaw);
      hero.update(dt);
      input.endFrame();
    };
    player.teleport(0, 0, Math.PI);
    input.simulate('KeyW', true);
    input.simulate('ShiftLeft', true);
    await simulate(0.5, () => frame());
    release();
    let resolved = false;
    player.walkTo(2, 0).then(() => (resolved = true));
    player.teleport(-0.5, 0.4, 1);
    await t.settle();
    t.ok(resolved, 'teleport resolves a pending walkTo');
    frame();
    t.ok(player.position.x === -0.5 && player.position.z === 0.4 && player.speed === 0 && player.heading === 1, 'teleport leaves nothing gliding');

    // stats: pushing a key into a wall without moving does not count
    player.teleport(0, -CABIN.halfZ + HERO.radius + 0.01, Math.PI);
    player.resetStats();
    input.simulate('KeyW', true);
    await simulate(1, () => frame());
    release();
    t.ok(player.stats.time.forward < 0.1, `holding W against a wall does not tick the tutorial (${player.stats.time.forward.toFixed(2)} s)`);
    t.eq(hero.current, 'idle', 'pushing into a wall shows idle');
    // stats: walking with Shift held but slower than a walk (in water) - runTime only while actually fast
    player.teleport(0.4, 0, Math.PI / 2);
    player.resetStats();
    let stepEvents = 0;
    const off = player.on('step', () => stepEvents++);
    input.simulate('KeyD', true);
    await simulate(0.9, () => frame());
    release();
    off();
    t.ok(player.stats.time.right > 0.6 && player.stats.runTime === 0, 'walking right ticks time.right and no runTime');
    t.eq(player.stats.steps, stepEvents, 'stats.steps counts the step events');
    // scripted walks do not count toward the tutorial
    player.resetStats();
    await (async () => {
      player.walkTo(-1, 0.5);
      await simulate(3, () => frame());
    })();
    t.ok(player.stats.distance === 0 && player.stats.steps === 0, 'scripted walks do not count in stats');
    // rapid one-shot restarts all resolve
    let count = 0;
    for (let i = 0; i < 5; i++) {
      player.playAction('ramDoor').then(() => count++);
      await simulate(0.1, () => frame());
    }
    await simulate(hero.duration('ramDoor') + 1, () => frame());
    await t.settle();
    t.ok(count === 5 && player.action === null, `every rapid ramDoor promise resolves (${count}/5) and the action releases`);
    let shoved = false;
    player.playAction('ramDoor', { then: 'brace' }).then(() => (shoved = true));
    await simulate(hero.duration('ramDoor') + 0.3, () => frame());
    await t.settle();
    t.ok(shoved && player.action === 'brace' && hero.current === 'brace', 'playAction(..., { then }) holds the follow-up loop');
    player.clearAction();
    frame();
    t.eq(player.action, null, 'clearAction drops the held loop');
    hero.dispose();
    cabin.dispose();
  }

  // ------------------------------------------------------------------ camera: random poses, random walk, corridor
  {
    const scene = new THREE.Scene();
    const room = new THREE.Group();
    scene.add(room);
    applyAttitude(room, 4 * DEG, 1.5 * DEG);
    const cabin = new Cabin(game);
    room.add(cabin.group);
    const hero = new Humanoid({ preset: 'hero' });
    room.add(hero.group);
    const player = new PlayerController(game, { humanoid: hero, collision: cabin.collision });
    const camera = game.makeCamera();
    const cam = new ThirdPersonCamera(game, { camera, collision: cabin.collision, room, fadeTarget: hero.group });
    cam.follow(player);
    const local = new THREE.Vector3();
    const head = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const camBoxes = (b) => b.blocksCamera;
    const c = CABIN.corridor;
    const dr = CABIN.door;
    const inRoom = (p, m = 0.02) =>
      (p.x >= dr.hingeX - m && p.x <= dr.hingeX + dr.width + m && p.z >= c.maxZ - m && p.z <= dr.wallZ + m && p.y >= -m && p.y <= dr.height + m) ||
      (Math.abs(p.x) <= CABIN.halfX + m && Math.abs(p.z) <= CABIN.halfZ + m && p.y >= -m && p.y <= CABIN.height + m) ||
      (p.x >= c.minX - m && p.x <= c.maxX + m && p.z >= c.minZ - m && p.z <= c.maxZ + m && p.y >= -m && p.y <= c.height + m);
    let bad = 0;
    let firstBad = '';
    const check = (label) => {
      room.updateMatrixWorld(true);
      room.worldToLocal(local.copy(camera.position));
      head.set(player.position.x, CAMERA.targetHeight, player.position.z);
      dir.subVectors(head, local);
      const len = dir.length();
      dir.normalize();
      const blocked = len > 0.05 && cabin.collision.raycast(local, dir, len) < len - 0.02;
      const ok = inRoom(local) && !cabin.collision.containsPoint(local, camBoxes) && !blocked && Number.isFinite(local.x);
      if (!ok) {
        bad++;
        if (!firstBad) firstBad = `${label}: cam ${local.x.toFixed(2)},${local.y.toFixed(2)},${local.z.toFixed(2)} hero ${player.position.x.toFixed(2)},${player.position.z.toFixed(2)} los ${blocked}`;
      }
    };

    const rng = new RNG(4711);
    let poses = 0;
    while (poses < 3000) {
      const x = rng.range(-CABIN.halfX, CABIN.halfX);
      const z = rng.range(-CABIN.halfZ, CABIN.halfZ);
      if (!isFree(cabin.collision, x, z)) continue;
      poses++;
      player.teleport(x, z, rng.range(-Math.PI, Math.PI));
      cam.snap();
      cam.yaw = rng.range(-Math.PI, Math.PI);
      cam.pitch = rng.range(CAMERA.pitchMin, CAMERA.pitchMax);
      check(`pose ${poses} snap`);
      for (let i = 0; i < 3; i++) {
        player.update(DT, cam.getYaw());
        cam.update(DT);
        check(`pose ${poses} frame ${i}`);
      }
    }
    t.ok(bad === 0, `camera stays inside the room with a clear view of the hero over ${poses} random poses (${bad} bad${firstBad ? '; first ' + firstBad : ''})`);

    // long random walk under keyboard control
    bad = 0;
    firstBad = '';
    player.teleport(0, 0, Math.PI);
    cam.snap();
    const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft'];
    let hold = 0;
    let maxStep = 0;
    let prev = camera.position.clone();
    for (let i = 0; i < 6000; i++) {
      if (--hold <= 0) {
        for (const k of keys) input.simulate(k, rng.chance(k === 'ShiftLeft' ? 0.4 : 0.35));
        if (rng.chance(0.1)) {
          input.look.dragging = true;
          input.look.dx = rng.range(-40, 40);
          input.look.dy = rng.range(-15, 15);
        }
        hold = rng.int(10, 70);
      }
      player.waterDepth = 0.2 + (i / 6000) * 1.3;
      player.update(DT, cam.getYaw());
      hero.update(DT);
      cam.update(DT);
      input.look.dragging = false;
      input.endFrame();
      check(`walk frame ${i}`);
      if (Math.abs(player.position.x) > CABIN.halfX - HERO.radius + 0.01 || Math.abs(player.position.z) > CABIN.halfZ - HERO.radius + 0.01) {
        bad++;
        if (!firstBad) firstBad = `hero left the cabin at frame ${i}`;
      }
      maxStep = Math.max(maxStep, camera.position.distanceTo(prev));
      prev.copy(camera.position);
    }
    release();
    t.ok(bad === 0, `camera and hero stay inside over a 100 s random walk (${bad} bad${firstBad ? '; first ' + firstBad : ''})`);
    t.info(`largest per-frame camera move during the random walk: ${maxStep.toFixed(3)} m (instant pull-ins are by design)`);

    // the per-frame path keeps nothing: after a full collection on each side, the heap is where it was after
    // 20,000 frames of walking + camera solving (a leak of even one small object a frame would show as 30+ bytes)
    {
      player.teleport(0, 0, Math.PI);
      cam.snap();
      input.simulate('KeyW', true);
      input.simulate('KeyD', true);
      const tick = () => {
        player.update(DT, cam.getYaw());
        cam.update(DT);
      };
      for (let i = 0; i < 2000; i++) tick(); // warm up the JIT
      forceGc();
      const before = process.memoryUsage().heapUsed;
      for (let i = 0; i < 20000; i++) tick();
      forceGc();
      const grown = (process.memoryUsage().heapUsed - before) / 20000;
      release();
      t.ok(grown < 16, `the hot path keeps nothing: the heap is flat after 20,000 frames (${grown.toFixed(1)} bytes / frame retained)`);
    }

    // hero hidden when the lens is squeezed into him, shown again in open space
    player.teleport(-0.5, -CABIN.halfZ + HERO.radius + 0.005, 0);
    cam.snap();
    await simulate(0.5, () => {
      player.update(DT, cam.getYaw());
      cam.update(DT);
    });
    t.ok(!hero.group.visible && cam.heroAlpha === 0, 'back against the wall: the hero is hidden rather than clipped');
    player.teleport(0, 0.2, Math.PI);
    cam.snap();
    cam.update(DT);
    t.ok(hero.group.visible && cam.heroAlpha === 1, 'open floor: the hero is visible again');

    // mouse drag pauses the auto swing, which resumes later
    player.teleport(0.5, 0.8, Math.PI);
    cam.snap();
    input.look.dragging = true;
    input.look.dx = 150;
    cam.update(DT);
    input.look.dragging = false;
    input.endFrame();
    const dragged = cam.getYaw();
    input.simulate('KeyA', true);
    await simulate(1.2, () => {
      player.update(DT, cam.getYaw());
      cam.update(DT);
      input.endFrame();
    });
    const paused = Math.abs(angleDelta(dragged, cam.getYaw()));
    await simulate(1.6, () => {
      player.update(DT, cam.getYaw());
      cam.update(DT);
      input.endFrame();
    });
    release();
    const resumed = Math.abs(angleDelta(dragged, cam.getYaw()));
    t.ok(paused < 1e-9 && resumed > 0.2, `auto swing pauses after a drag (${paused.toFixed(3)}) and resumes (${resumed.toFixed(2)})`);

    // through the doorway into the corridor
    bad = 0;
    firstBad = '';
    cabin.door.setOpen(1);
    const ds = CABIN.anchors.doorStand;
    const ex = CABIN.anchors.corridorExit;
    player.teleport(ds.x + 0.4, ds.z + 1.4, Math.PI);
    cam.snap();
    const stepAll = () => {
      player.update(DT, cam.getYaw());
      hero.update(DT);
      cam.update(DT);
      input.endFrame();
      check('corridor');
    };
    let arrived = false;
    player.walkTo(ds.x, ds.z).then(() => player.walkTo(ex.x, ex.z)).then(() => player.walkTo(c.maxX - 1, ex.z)).then(() => (arrived = true));
    for (let i = 0; i < 900 && !arrived; i++) {
      stepAll();
      if (i % 30 === 29) await t.settle();
    }
    t.ok(arrived, 'walked from the cabin through the doorway and along the corridor');
    t.ok(bad === 0, `the camera follows through the doorway without clipping (${bad} bad${firstBad ? '; first ' + firstBad : ''})`);

    // QA: the lens height limit follows the space (corridor ceiling 2.3 m, cabin 2.45 m)
    t.near(cam.ceilingAt(ex.x, ex.z), c.height - 0.1, 1e-9, 'ceiling limit in the corridor follows CABIN.corridor.height');
    t.near(cam.ceilingAt(0, 0), CABIN.height - 0.1, 1e-9, 'ceiling limit in the cabin follows CABIN.height');
    let highest = -Infinity;
    const rngC = new RNG(99);
    for (let i = 0; i < 200; i++) {
      player.teleport(rngC.range(c.minX + 0.6, c.maxX - 0.6), rngC.range(c.minZ + 0.35, c.maxZ - 0.35), rngC.range(-Math.PI, Math.PI));
      cam.snap();
      cam.yaw = rngC.range(-Math.PI, Math.PI);
      cam.pitch = CAMERA.pitchMax;
      for (let k = 0; k < 3; k++) cam.update(DT);
      room.updateMatrixWorld(true);
      room.worldToLocal(local.copy(camera.position));
      highest = Math.max(highest, local.y);
    }
    t.ok(highest <= c.height - 0.1 + 0.03, `lens stays under the corridor ceiling at full pitch (highest ${highest.toFixed(2)} m)`);

    // QA: waterLevel keeps the lens above deep water (looking up from below the surface), under the ceiling
    player.teleport(0, 0.2, Math.PI);
    cam.snap();
    cam.pitch = CAMERA.pitchMin;
    cam.update(DT);
    const dry = camera.position.y;
    cam.waterLevel = 1.75;
    cam.pitch = CAMERA.pitchMin;
    cam.update(DT);
    const wet = camera.position.y;
    t.ok(dry < 1.75 && wet >= 1.75 + cam.waterClearance - 0.02, `waterLevel lifts a low lens above the water (${dry.toFixed(2)} -> ${wet.toFixed(2)} m)`);
    cam.waterLevel = 5;
    cam.update(DT);
    room.updateMatrixWorld(true);
    room.worldToLocal(local.copy(camera.position));
    t.ok(local.y <= CABIN.height - 0.1 + 1e-6, `the ceiling still wins over waterLevel (lens at ${local.y.toFixed(2)} m)`);
    cam.waterLevel = null;

    cam.dispose();
    hero.dispose();
    cabin.dispose();
  }
}
