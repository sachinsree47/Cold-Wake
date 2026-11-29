// Contract tests for the jump (brief 5.2): the pure rule in player/movement.js, the `jumpable` flag in
// core/collision.js, and how PlayerController and ThirdPersonCamera show it.

import { createMoveState, stepMovement, makeWalkScript, stepWalkScript, jumpSpeedAt } from '../../src/player/movement.js';
import { CollisionWorld } from '../../src/core/collision.js';
import { PlayerController } from '../../src/player/PlayerController.js';
import { ThirdPersonCamera } from '../../src/player/ThirdPersonCamera.js';
import { Cabin } from '../../src/world/cabin/Cabin.js';
import { Humanoid, HUMANOID_CLIPS } from '../../src/characters/Humanoid.js';
import { RNG } from '../../src/core/mathx.js';
import { CABIN, PLAYER, HERO } from '../../src/config.js';
import { simulate } from './_util.mjs';

const DT = 1 / 60;

/** Fly one jump to the ground; returns { apex, air, x, z }. `intent` keeps its direction; jump is pressed once. */
function fly(s, intent, collision, tuning = PLAYER, dt = DT) {
  let apex = 0;
  let air = 0;
  stepMovement(s, { ...intent, jump: true }, dt, collision, tuning);
  if (s.grounded) return { apex: 0, air: 0, jumped: s.jumped };
  air += dt;
  apex = Math.max(apex, s.y);
  for (let i = 0; i < 600 && !s.grounded; i++) {
    stepMovement(s, { ...intent, jump: false }, dt, collision, tuning);
    air += dt;
    apex = Math.max(apex, s.y);
  }
  return { apex, air, jumped: true };
}

export default async function (t) {
  const { THREE } = t;
  const still = { x: 0, z: 0, run: false };
  const g = PLAYER.gravity;
  const v0 = PLAYER.jumpSpeed;

  // ---- the numbers
  t.near((v0 * v0) / (2 * g), 0.54, 0.02, 'config: apex is about 0.54 m');
  t.near((2 * v0) / g, 0.56, 0.02, 'config: air time is about 0.56 s');
  let s = createMoveState(0, 0, 0);
  let r = fly(s, still, null);
  t.near(r.apex, (v0 * v0) / (2 * g), 0.01, `apex matches (${r.apex.toFixed(3)} m)`);
  t.near(r.air, (2 * v0) / g, 0.02, `air time matches (${r.air.toFixed(3)} s)`);
  t.ok(s.grounded && s.y === 0 && s.vy === 0, 'he comes down exactly on the floor');
  for (const dt of [1 / 30, 1 / 144, 0.05]) {
    s = createMoveState(0, 0, 0);
    r = fly(s, still, null, PLAYER, dt);
    t.near(r.apex, (v0 * v0) / (2 * g), 0.012, `the apex does not depend on the frame rate (dt ${dt.toFixed(4)}: ${r.apex.toFixed(3)} m)`);
  }
  s = createMoveState(0, 0, 0);
  stepMovement(s, { ...still, jump: true }, 0.25, null); // one very long frame
  t.ok(Number.isFinite(s.y) && s.y >= 0 && s.y < 0.6, `a 0.25 s frame at take-off is survived (y ${s.y.toFixed(2)})`);
  for (let i = 0; i < 10; i++) stepMovement(s, still, 0.25, null);
  t.ok(s.grounded && s.y === 0, 'and he still lands');

  // ---- water
  t.eq(jumpSpeedAt(PLAYER, 0), v0, 'full take-off speed on a dry floor');
  t.near(jumpSpeedAt(PLAYER, PLAYER.jumpMaxDepth / 2), v0 * 0.7, 1e-9, 'take-off speed is scaled by 1 - 0.6 * depth / jumpMaxDepth');
  t.eq(jumpSpeedAt(PLAYER, PLAYER.jumpMaxDepth), 0, 'no take-off at jumpMaxDepth');
  s = createMoveState(0, 0, 0);
  s.waterDepth = 0.5;
  r = fly(s, still, null);
  t.ok(!r.jumped && s.grounded && s.y === 0, 'no jump in water 0.5 m deep');
  s = createMoveState(0, 0, 0);
  s.waterDepth = 0.2;
  r = fly(s, still, null);
  t.ok(r.apex > 0.1 && r.apex < (v0 * v0) / (2 * g) - 0.1, `a jump in 0.2 m of water is lower (${r.apex.toFixed(2)} m)`);

  // ---- only from the floor; a press just before landing is buffered
  s = createMoveState(0, 0, 0);
  stepMovement(s, { ...still, jump: true }, DT, null);
  const vy = s.vy;
  stepMovement(s, { ...still, jump: true }, DT, null);
  t.ok(s.vy < vy, 'a second press in the air does not jump again');
  s = createMoveState(0, 0, 0);
  stepMovement(s, { ...still, jump: true }, DT, null);
  let landedAt = -1;
  let rejumped = false;
  for (let i = 0; i < 80; i++) {
    const nearLanding = !s.grounded && s.vy < 0 && s.y < 0.25; // within about 0.1 s of the floor
    stepMovement(s, { ...still, jump: nearLanding && landedAt < 0 && s.jumpBuffer === 0 }, DT, null);
    if (s.landed && landedAt < 0) landedAt = i;
    else if (landedAt >= 0 && s.jumped) rejumped = true;
  }
  t.ok(landedAt >= 0 && rejumped, 'a press shortly before landing takes off again on landing');
  s = createMoveState(0, 0, 0);
  stepMovement(s, { ...still, jump: true }, DT, null);
  stepMovement(s, { ...still, jump: true }, DT, null); // far too early: 0.5 s before landing
  let early = false;
  for (let i = 0; i < 80; i++) {
    stepMovement(s, still, DT, null);
    if (s.jumped) early = true;
  }
  t.ok(!early, 'a press long before landing is forgotten');

  // ---- horizontal velocity is kept, with no steering in the air
  s = createMoveState(0, 0, 0);
  const fwd = { x: 0, z: 1, run: true };
  for (let i = 0; i < 60; i++) stepMovement(s, fwd, DT, null);
  t.near(s.speed, PLAYER.runSpeed, 0.05, 'running at full speed before the jump');
  stepMovement(s, { ...fwd, jump: true }, DT, null);
  const z0 = s.z;
  const x0 = s.x;
  let n = 0;
  while (!s.grounded && n++ < 200) stepMovement(s, { x: 1, z: 0, run: true }, DT, null); // steering hard right in the air
  t.ok(Math.abs(s.x - x0) < 0.02, `no air control: steering in the air does not move him sideways (${(s.x - x0).toFixed(3)} m)`);
  t.near(s.z - z0, PLAYER.runSpeed * ((2 * v0) / g), 0.15, 'the jump carries him forward at the speed he took off with');
  s = createMoveState(0, 0, 0);
  stepMovement(s, { ...fwd, jump: true }, DT, null);
  n = 0;
  while (!s.grounded && n++ < 200) stepMovement(s, still, DT, null); // keys released in the air
  t.ok(s.z > 1.5, 'releasing the keys in the air does not brake him');
  t.eq(s.footfalls, 0, 'no footfalls are counted in the air');

  // ---- jumpable boxes
  const lane = (height, depth, flags = { jumpable: true }) => {
    const w = new CollisionWorld();
    w.addBox({ min: [-3, 0, 2], max: [3, height, 2 + depth], tag: 'case', ...flags });
    return w;
  };
  // a running jump clears a jumpable box 0.35 m high and 0.4 m thick
  let w = lane(0.35, 0.4);
  s = createMoveState(0, 0, 0);
  for (let i = 0; i < 30; i++) stepMovement(s, fwd, DT, w);
  r = fly(s, fwd, w);
  t.ok(s.z > 2.4 + HERO.radius - 1e-6, `a running jump clears a jumpable box 0.35 m high and 0.4 m thick (landed at z ${s.z.toFixed(2)})`);
  // ...and without jumping it stops him
  s = createMoveState(0, 0, 0);
  for (let i = 0; i < 180; i++) stepMovement(s, fwd, DT, w);
  t.ok(s.z <= 2 - HERO.radius + 1e-6, 'without a jump the box stops him');
  // the largest allowed box, from a standstill right against it, at walking pace
  w = lane(PLAYER.jumpableMaxHeight, PLAYER.jumpableMaxDepth);
  s = createMoveState(0, 0, 0);
  const walk = { x: 0, z: 1, run: false };
  for (let i = 0; i < 180; i++) stepMovement(s, walk, DT, w);
  t.near(s.z, 2 - HERO.radius, 0.01, 'walked up against the box and stopped');
  fly(s, walk, w);
  for (let i = 0; i < 20; i++) stepMovement(s, still, DT, w);
  t.ok(s.z >= 2 + PLAYER.jumpableMaxDepth + HERO.radius - 1e-6, `a walking jump from a standstill clears the largest jumpable box (landed at z ${s.z.toFixed(2)})`);
  // he never ends up inside one, wherever the jump started
  let inside = 0;
  for (let start = 0.2; start <= 1.7; start += 0.05) {
    for (const intent of [walk, fwd]) {
      s = createMoveState(0, start, 0);
      fly(s, intent, w);
      for (let i = 0; i < 20; i++) stepMovement(s, still, DT, w);
      if (s.z > 2 - HERO.radius + 1e-6 && s.z < 2 + PLAYER.jumpableMaxDepth + HERO.radius - 1e-6) inside++;
    }
  }
  t.eq(inside, 0, 'a jump from any distance never ends inside the footprint of a jumpable box');
  // a box that is not jumpable stops him in the air exactly as on the ground
  w = lane(0.35, 0.4, {});
  s = createMoveState(0, 0, 0);
  for (let i = 0; i < 30; i++) stepMovement(s, fwd, DT, w);
  fly(s, fwd, w);
  t.ok(s.z <= 2 - HERO.radius + 1e-6, 'a box without the jumpable flag cannot be jumped, however low');
  // a tall jumpable box is not cleared either (the feet never get above its top)
  w = lane(0.7, 0.4);
  s = createMoveState(0, 0, 0);
  for (let i = 0; i < 30; i++) stepMovement(s, fwd, DT, w);
  fly(s, fwd, w);
  for (let i = 0; i < 20; i++) stepMovement(s, still, DT, w);
  t.ok(s.z <= 2 - HERO.radius + 1e-6 || s.z >= 2.4 + HERO.radius - 1e-6, 'a jumpable box taller than the jump never holds him inside it');

  // ---- scripted walks happen on the floor
  s = createMoveState(0, 0, 0);
  stepMovement(s, { ...still, jump: true }, DT, null);
  const script = makeWalkScript(s, 1, 0);
  stepWalkScript(s, script, DT);
  t.ok(s.grounded && s.y === 0, 'a scripted walk puts him back on the floor');

  // ---- in the cabin: a jump never ends inside furniture or walls
  const game = t.game();
  const input = game.input;
  const room = new THREE.Group();
  const cabin = new Cabin(game);
  room.add(cabin.group);
  const col = cabin.collision;
  const insideAnything = (st) => {
    const p = { x: st.x, y: 0, z: st.z };
    col.resolveCircle(p, HERO.radius, 0.05, 1.7);
    return Math.hypot(p.x - st.x, p.z - st.z) > 0.003;
  };
  const targets = {
    bed: { from: [0, 0.2], dir: [1, 1] },
    trunk: { from: [0, 0.3], dir: [0, 1] },
    'hull wall': { from: [-1, 0.5], dir: [0, 1] },
    'inboard wall': { from: [0.5, -0.5], dir: [0, -1] },
    wardrobe: { from: [1, -1.2], dir: [1, 0] },
    desk: { from: [-1, 0], dir: [-1, 0] },
  };
  for (const [name, { from, dir }] of Object.entries(targets)) {
    const len = Math.hypot(dir[0], dir[1]);
    const intent = { x: dir[0] / len, z: dir[1] / len, run: true };
    let bad = 0;
    for (let lead = 0; lead <= 40; lead += 4) {
      s = createMoveState(from[0], from[1], 0);
      for (let i = 0; i < lead; i++) stepMovement(s, intent, DT, col);
      fly(s, intent, col);
      for (let i = 0; i < 10; i++) stepMovement(s, intent, DT, col);
      if (insideAnything(s) || !Number.isFinite(s.x + s.z)) bad++;
    }
    t.eq(bad, 0, `a jump toward the ${name} never ends inside it`);
  }

  // ---- PlayerController: Space jumps, the figure rises, events fire, the camera follows without snapping
  const hero = new Humanoid({ preset: 'hero' });
  room.add(hero.group);
  const player = new PlayerController(game, { humanoid: hero, collision: col });
  const camera = game.makeCamera();
  const cam = new ThirdPersonCamera(game, { camera, collision: col, room });
  cam.follow(player);
  const frame = (dt) => {
    player.update(dt, cam.getYaw());
    hero.update(dt);
    cam.update(dt);
    input.endFrame();
  };
  t.ok(HUMANOID_CLIPS.includes('jump'), 'HUMANOID_CLIPS lists "jump"');
  player.teleport(-0.6, 0, Math.PI);
  await simulate(0.3, frame);
  let jumps = 0;
  let lands = 0;
  let landInfo = null;
  player.on('jump', () => jumps++);
  player.on('land', (e) => {
    lands++;
    landInfo = e;
  });
  player.resetStats();
  const camY0 = camera.position.y;
  input.simulate('Space', true);
  frame(DT);
  input.simulate('Space', false);
  t.ok(player.isAirborne && jumps === 1, 'Space takes off and raises a jump event');
  t.eq(hero.current, 'jump', 'the jump clip plays');
  let top = 0;
  let camTop = camY0;
  let camStep = 0;
  let prevCam = camera.position.y;
  await simulate(1.2, (dt) => {
    frame(dt);
    top = Math.max(top, player.position.y);
    camTop = Math.max(camTop, camera.position.y);
    camStep = Math.max(camStep, Math.abs(camera.position.y - prevCam));
    prevCam = camera.position.y;
  });
  t.near(top, (v0 * v0) / (2 * g), 0.02, `position.y follows the arc (top ${top.toFixed(2)} m)`);
  t.near(hero.group.position.y, 0, 1e-9, 'the figure is back on the floor');
  t.ok(!player.isAirborne && lands === 1 && landInfo && landInfo.speed > 3, 'landing raises a land event with the touch-down speed');
  t.eq(player.stats.jumps, 1, 'stats.jumps counts the jump');
  t.ok(camTop - camY0 > 0.05 && camTop - camY0 < top, `the camera follows the height, damped (rose ${(camTop - camY0).toFixed(2)} m of ${top.toFixed(2)})`);
  t.ok(camStep < 0.05, `the camera never snaps (largest step in a frame ${camStep.toFixed(3)} m)`);
  t.near(camera.position.y, camY0, 0.03, 'the camera settles back where it was');
  t.ok(['idle', 'wadeIdle'].includes(hero.current), `back to standing after the landing (${hero.current})`);

  // not while it is switched off, input is disabled, an action plays or a scripted move runs
  const tryJump = () => {
    input.simulate('Space', true);
    frame(DT);
    input.simulate('Space', false);
    const up = player.isAirborne;
    for (let i = 0; i < 60; i++) frame(DT);
    return up;
  };
  player.jumpEnabled = false;
  t.ok(!tryJump(), 'no jump while jumpEnabled is false');
  player.jumpEnabled = true;
  player.inputEnabled = false;
  t.ok(!tryJump(), 'no jump while input is disabled');
  player.inputEnabled = true;
  player.playAction('brace', { loop: true });
  t.ok(!tryJump(), 'no jump while an action clip plays');
  player.clearAction();
  player.walkTo(-0.2, 0.2);
  t.ok(!tryJump(), 'no jump during a scripted walk');
  player.teleport(-0.6, 0, Math.PI);
  player.waterDepth = 0.5;
  t.ok(!tryJump(), 'no jump in water 0.5 m deep');
  player.waterDepth = 0;
  t.ok(tryJump(), 'and it works again afterwards');

  // ---- a random walk with random jumps for 60 simulated seconds never leaves the room
  const rng = new RNG(4242);
  player.teleport(0, 0, 0);
  const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft'];
  let out = 0;
  let stuck = 0;
  let airborneFrames = 0;
  let k = 0;
  await simulate(60, (dt) => {
    if (k++ % 20 === 0) for (const key of keys) input.simulate(key, rng.chance(key === 'ShiftLeft' ? 0.5 : 0.35));
    if (rng.chance(0.06)) {
      input.simulate('Space', true);
      player.update(dt, cam.getYaw());
      input.simulate('Space', false);
    } else player.update(dt, cam.getYaw());
    hero.update(dt);
    cam.update(dt);
    input.endFrame();
    const p = player.position;
    if (player.isAirborne) airborneFrames++;
    const inCabin = Math.abs(p.x) <= CABIN.halfX + 1e-6 && Math.abs(p.z) <= CABIN.halfZ + 1e-6;
    if (!inCabin || !(p.y >= 0) || p.y > 0.6 || !Number.isFinite(p.x + p.y + p.z)) out++;
    if (!player.isAirborne && insideAnything(player.state)) stuck++;
  });
  for (const key of keys) input.simulate(key, false);
  t.ok(airborneFrames > 200, `the random walk really jumped (${airborneFrames} frames in the air)`);
  t.eq(out, 0, 'a random walk with random jumps never leaves the room or the floor');
  t.eq(stuck, 0, 'and never stands inside a collider');

  player.dispose();
  cam.dispose();
  hero.dispose();
  cabin.dispose();
}
