// Contract tests for player/PlayerController.js and player/ThirdPersonCamera.js

import { PlayerController } from '../../src/player/PlayerController.js';
import { ThirdPersonCamera } from '../../src/player/ThirdPersonCamera.js';
import { Cabin } from '../../src/world/cabin/Cabin.js';
import { Humanoid } from '../../src/characters/Humanoid.js';
import { applyAttitude } from '../../src/core/attitude.js';
import { DEG, angleDelta, piecewise } from '../../src/core/mathx.js';
import { CABIN, PLAYER, CAMERA, HERO } from '../../src/config.js';
import { simulate, finite } from './_util.mjs';

export default async function (t) {
  const { THREE } = t;
  const game = t.game();
  const input = game.input;
  const scene = new THREE.Scene();
  const room = new THREE.Group();
  scene.add(room);
  applyAttitude(room, 3 * DEG, 1 * DEG);
  const cabin = new Cabin(game);
  room.add(cabin.group);
  const hero = new Humanoid({ preset: 'hero' });
  room.add(hero.group);

  const player = t.noThrow(() => new PlayerController(game, { humanoid: hero, collision: cabin.collision }), 'construct PlayerController');
  if (!player) return;
  const camera = game.makeCamera();
  const cam = t.noThrow(() => new ThirdPersonCamera(game, { camera, collision: cabin.collision, room }), 'construct ThirdPersonCamera');

  const frame = (dt, yaw) => {
    player.update(dt, yaw);
    hero.update(dt);
    cam?.update(dt);
    input.endFrame();
  };
  const release = () => {
    for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'KeyF', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) input.simulate(k, false);
    input.endFrame();
  };
  const YAW = Math.PI; // camera looks toward -Z, so "forward" is -Z and "right" is +X

  // ---- forward walk
  player.teleport(0, 0.6, 0);
  t.near(player.position.x, 0, 1e-6, 'teleport x');
  t.near(player.position.z, 0.6, 1e-6, 'teleport z');
  player.resetStats();
  input.simulate('KeyW', true);
  await simulate(1, (dt) => frame(dt, YAW));
  t.ok(player.position.z < 0.6 - 0.9, `W moves away from the camera (moved ${(0.6 - player.position.z).toFixed(2)} m in 1 s)`);
  t.ok(Math.abs(player.position.x) < 0.1, 'W does not drift sideways');
  t.ok(Math.abs(angleDelta(player.heading, Math.PI)) < 0.3, 'hero turns to face the direction of travel');
  t.ok(player.isMoving && !player.isRunning, 'isMoving while walking, not running');
  t.near(player.speed, PLAYER.walkSpeed, 0.35, 'steady walk speed on a dry floor');
  t.ok(player.stats.time.forward > 0.7 && player.stats.distance > 0.9, 'stats record forward time and distance');
  t.ok(player.stats.time.back === 0 && player.stats.time.left === 0 && player.stats.time.right === 0, 'stats only count held directions');
  t.near(hero.group.position.z, player.position.z, 1e-3, 'humanoid group follows the player position');
  t.ok(['walk', 'run'].includes(hero.current), `walking plays a locomotion clip (${hero.current})`);
  release();
  await simulate(0.6, (dt) => frame(dt, YAW));
  t.ok(!player.isMoving, 'hero stops when keys are released');
  t.eq(hero.current, 'idle', 'idle clip when standing still');

  // ---- strafe directions (camera-relative) and arrow keys
  player.teleport(0, 0, Math.PI);
  input.simulate('KeyD', true);
  await simulate(0.6, (dt) => frame(dt, YAW));
  t.ok(player.position.x > 0.4, 'D moves to the camera\'s right (+X when the camera looks toward -Z)');
  release();
  player.teleport(0, 0, Math.PI);
  input.simulate('ArrowLeft', true);
  await simulate(0.6, (dt) => frame(dt, YAW));
  t.ok(player.position.x < -0.4, 'Left arrow moves to the camera\'s left');
  release();
  player.teleport(0, 0, Math.PI);
  input.simulate('KeyS', true);
  await simulate(0.6, (dt) => frame(dt, YAW));
  t.ok(player.position.z > 0.4, 'S moves toward the camera');
  release();
  // a different camera yaw re-maps the same key
  player.teleport(0, 0, 0);
  input.simulate('KeyW', true);
  await simulate(0.6, (dt) => frame(dt, Math.PI / 2));
  t.ok(player.position.x > 0.4, 'W follows the camera yaw (camera looking toward +X)');
  release();

  // ---- run
  player.teleport(1.2, 0.8, 0); // a lane across the room that is clear of every furniture footprint
  player.resetStats();
  input.simulate('KeyA', true);
  input.simulate('ShiftLeft', true);
  await simulate(0.8, (dt) => frame(dt, YAW));
  t.ok(player.isRunning, 'isRunning while Shift is held and moving');
  t.ok(player.speed > PLAYER.walkSpeed * 1.4, `running is clearly faster than walking (${player.speed.toFixed(2)} m/s)`);
  t.ok(player.stats.runTime > 0.4, 'stats record run time');
  t.eq(hero.current, 'run', 'run clip while running');
  release();
  await simulate(0.5, (dt) => frame(dt, YAW));

  // ---- water slows and changes gait
  player.teleport(1.2, 0.8, 0); // a lane across the room that is clear of every furniture footprint
  player.waterDepth = 1.0;
  input.simulate('KeyA', true);
  input.simulate('ShiftLeft', true);
  await simulate(1.2, (dt) => {
    player.waterDepth = 1.0;
    frame(dt, YAW);
  });
  const expected = PLAYER.runSpeed * piecewise(PLAYER.waterSpeedCurve, 1.0);
  t.near(player.speed, expected, expected * 0.2, 'waist-deep water slows the hero per waterSpeedCurve');
  t.eq(hero.current, 'wade', 'wade clip in deep water');
  release();
  await simulate(0.8, (dt) => {
    player.waterDepth = 1.0;
    frame(dt, YAW);
  });
  t.eq(hero.current, 'wadeIdle', 'wadeIdle clip when standing in deep water');
  player.waterDepth = 0;

  // ---- walls
  for (const key of ['KeyW', 'KeyS', 'KeyA', 'KeyD']) {
    player.teleport(-0.4, -0.2, 0);
    input.simulate(key, true);
    input.simulate('ShiftLeft', true);
    await simulate(4, (dt) => frame(dt, YAW));
    release();
    t.ok(
      Math.abs(player.position.x) <= CABIN.halfX - HERO.radius + 0.04 && Math.abs(player.position.z) <= CABIN.halfZ - HERO.radius + 0.04,
      `running into a wall (${key}) keeps the hero in the cabin (${player.position.x.toFixed(2)}, ${player.position.z.toFixed(2)})`,
    );
  }

  // ---- footsteps
  let steps = 0;
  const off = player.on('step', (e) => {
    steps++;
    t.ok(e && (e.foot === 'L' || e.foot === 'R') && Number.isFinite(e.depth), 'step event payload');
  });
  player.teleport(1.5, 0, 0);
  input.simulate('KeyA', true);
  await simulate(1.5, (dt) => frame(dt, YAW));
  release();
  t.ok(steps >= 2 && steps <= 8, `footstep events fire at a walking cadence (${steps} in 1.5 s)`);
  t.ok(typeof off === 'function', 'on() returns an unsubscribe function');

  // ---- input lock
  player.teleport(0, 0, 0);
  player.inputEnabled = false;
  input.simulate('KeyW', true);
  await simulate(0.5, (dt) => frame(dt, YAW));
  release();
  t.ok(Math.hypot(player.position.x, player.position.z) < 0.02, 'inputEnabled = false ignores the keyboard');
  player.inputEnabled = true;

  // ---- scripted moves
  let arrived = false;
  const ds = CABIN.anchors.doorStand;
  player.teleport(-0.6, -0.6, 0);
  player.walkTo(ds.x, ds.z, { heading: ds.ry }).then(() => (arrived = true));
  await simulate(4, (dt) => frame(dt, YAW));
  await t.settle();
  t.ok(arrived, 'walkTo resolves');
  t.ok(Math.hypot(player.position.x - ds.x, player.position.z - ds.z) < 0.06, 'walkTo ends on the target');
  t.ok(Math.abs(angleDelta(player.heading, ds.ry)) < 0.1, 'walkTo applies the final heading');
  let turned = false;
  player.face(0).then(() => (turned = true));
  await simulate(1.2, (dt) => frame(dt, YAW));
  await t.settle();
  t.ok(turned && Math.abs(angleDelta(player.heading, 0)) < 0.1, 'face() turns the hero and resolves');

  // ---- actions suppress locomotion
  let acted = false;
  player.teleport(0, 0, Math.PI);
  player.playAction('tryDoor').then(() => (acted = true));
  t.eq(player.action, 'tryDoor', 'action is reported while it plays');
  input.simulate('KeyW', true);
  await simulate(0.4, (dt) => frame(dt, YAW));
  t.ok(Math.hypot(player.position.x, player.position.z) < 0.05, 'the hero does not walk during an action');
  release();
  await simulate(hero.duration('tryDoor') + 0.6, (dt) => frame(dt, YAW));
  await t.settle();
  t.ok(acted && player.action === null, 'one-shot action resolves and releases');
  player.playAction('brace', { loop: true });
  await simulate(0.3, (dt) => frame(dt, YAW));
  t.eq(hero.current, 'brace', 'looping action holds its clip');
  player.clearAction();
  await simulate(0.4, (dt) => frame(dt, YAW));
  t.eq(hero.current, 'idle', 'clearAction returns to locomotion');

  // ---- camera
  if (cam) {
    cam.follow(player);
    const local = new THREE.Vector3();
    const insideCabin = (label) => {
      room.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      room.worldToLocal(local.copy(camera.position));
      t.ok(finite(local), `${label}: camera position is finite`);
      t.ok(
        Math.abs(local.x) <= CABIN.halfX + 0.03 && Math.abs(local.z) <= CABIN.halfZ + 0.03 && local.y >= 0.03 && local.y <= CABIN.height + 0.03,
        `${label}: camera stays inside the cabin (local ${local.x.toFixed(2)}, ${local.y.toFixed(2)}, ${local.z.toFixed(2)})`,
      );
      const d = Math.hypot(local.x - player.position.x, local.z - player.position.z);
      t.ok(d <= CAMERA.distance + 0.35, `${label}: camera is within arm's length of the hero (${d.toFixed(2)} m)`);
    };
    const spots = [
      [0, 0, 0], [0, 0, Math.PI], [0, 0, Math.PI / 2], [0, 0, -Math.PI / 2],
      [-2.1, -1.7, Math.PI], [1.5, 0.9, Math.PI], [1.5, 0.9, 0], [-2.2, 0.9, Math.PI / 2],
      [CABIN.anchors.doorStand.x, CABIN.anchors.doorStand.z, Math.PI], [1.7, -0.4, -Math.PI / 2], [-0.3, 1.9, 0], [-0.3, -1.9, 0],
    ];
    for (const [x, z, h] of spots) {
      player.teleport(x, z, h);
      t.noThrow(() => cam.snap(), 'camera.snap');
      insideCabin(`snap at (${x}, ${z}, ${h.toFixed(2)})`);
      await simulate(0.5, (dt) => frame(dt, cam.getYaw()));
      insideCabin(`settled at (${x}, ${z}, ${h.toFixed(2)})`);
    }
    // steep pitch must not push the camera through the ceiling; flat pitch must not sink it into the floor
    player.teleport(0, 0, Math.PI);
    cam.pitch = CAMERA.pitchMax;
    cam.snap();
    await simulate(0.3, (dt) => frame(dt, cam.getYaw()));
    insideCabin('pitchMax');
    cam.pitch = CAMERA.pitchMin;
    cam.snap();
    await simulate(0.3, (dt) => frame(dt, cam.getYaw()));
    insideCabin('pitchMin');
    cam.pitch = CAMERA.pitch;

    t.ok(Number.isFinite(cam.getYaw()), 'getYaw is a number');
    // the camera looks at the hero
    player.teleport(0, 0, Math.PI);
    cam.snap();
    const fwd = camera.getWorldDirection(new THREE.Vector3());
    const toHero = room.localToWorld(new THREE.Vector3(0, CAMERA.targetHeight, 0)).sub(camera.position).normalize();
    t.ok(fwd.dot(toHero) > 0.9, 'camera looks at the hero');
    // mouse drag orbits
    const yaw0 = cam.getYaw();
    input.look.dragging = true;
    input.look.dx = 120;
    cam.update(1 / 60);
    input.look.dragging = false;
    input.endFrame();
    t.ok(Math.abs(angleDelta(yaw0, cam.getYaw())) > 0.1, 'mouse drag orbits the camera');
    // walking toward the camera must not spin it around
    player.teleport(0, 0.5, Math.PI);
    cam.snap();
    const yaw1 = cam.getYaw();
    input.simulate('KeyS', true);
    await simulate(0.8, (dt) => frame(dt, cam.getYaw()));
    release();
    t.ok(Math.abs(angleDelta(yaw1, cam.getYaw())) < 0.5, 'walking toward the camera does not swing it around');
    // blend from a cutscene pose
    camera.position.set(2, 2.2, 1.5);
    camera.lookAt(0, 1, 0);
    t.noThrow(() => cam.blendFromCurrent(0.6), 'blendFromCurrent');
    await simulate(1.2, (dt) => frame(dt, cam.getYaw()));
    insideCabin('after blend');
    // disabled camera leaves the THREE camera alone
    cam.enabled = false;
    camera.position.set(9, 9, 9);
    cam.update(1 / 60);
    t.ok(camera.position.x === 9, 'enabled = false leaves the camera untouched');
    cam.enabled = true;
  }

  hero.dispose();
  cabin.dispose();
}
