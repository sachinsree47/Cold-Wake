// Contract tests for world/flood/FloodWater.js

import { FloodWater } from '../../src/world/flood/FloodWater.js';
import { applyAttitude } from '../../src/core/attitude.js';
import { DEG } from '../../src/core/mathx.js';
import { CABIN } from '../../src/config.js';
import { simulate } from './_util.mjs';

export default async function (t) {
  const { THREE } = t;
  const game = t.game();
  const scene = new THREE.Scene();
  const room = new THREE.Group();
  scene.add(room);
  applyAttitude(room, 0, 0);

  const flood = t.noThrow(() => new FloodWater(game, { room }), 'construct FloodWater');
  if (!flood) return;
  t.ok(flood.group && flood.group.isObject3D, 'group is an Object3D');
  scene.add(flood.group);

  // ---- level and depth
  flood.setLevel(0.5);
  flood.update(1 / 60, 0);
  t.near(flood.level, 0.5, 1e-6, 'setLevel is immediate');
  t.near(flood.depthAt(0, 0), 0.5, 0.01, 'depth at the floor centre equals the level when the room is upright');
  t.near(flood.depthAt(2, 1.5), 0.5, 0.01, 'depth is uniform when the room is upright');

  applyAttitude(room, 4 * DEG, 0);
  flood.update(1 / 60, 0);
  t.near(flood.depthAt(0, 0), 0.5, 0.01, 'tilting about the centre keeps the centre depth');
  t.ok(flood.depthAt(0, 2) > flood.depthAt(0, -2) + 0.2, 'list to starboard: deeper at the hull wall than at the door');
  applyAttitude(room, 0, 2 * DEG);
  flood.update(1 / 60, 0);
  t.ok(flood.depthAt(2, 0) > flood.depthAt(-2, 0) + 0.1, 'trim by the bow: deeper at the forward end');
  flood.setLevel(-1);
  t.near(flood.depthAt(0, 0), 0, 1e-9, 'depth never goes negative');

  // ---- floatables
  applyAttitude(room, 3 * DEG, 1 * DEG);
  const cabinGroup = new THREE.Group();
  room.add(cabinGroup);
  const props = [];
  for (let i = 0; i < 4; i++) {
    const o = new THREE.Object3D();
    o.position.set(-1 + i * 0.7, 0.05, -0.5 + i * 0.4);
    cabinGroup.add(o);
    props.push({ object: o, restY: 0.05, floatHeight: 0.02, radius: 0.15 });
  }
  t.noThrow(() => flood.setFloatables(props), 'setFloatables');
  flood.setLevel(-0.6); // well below the lowest corner of the tilted floor: completely dry
  await simulate(1, (dt, time) => flood.update(dt, time));
  t.ok(props.every((p) => Math.abs(p.object.position.y - 0.05) < 0.03), 'props rest on the floor while it is dry');
  flood.setLevel(0.7);
  await simulate(4, (dt, time) => flood.update(dt, time));
  for (const p of props) {
    const depth = flood.depthAt(p.object.position.x, p.object.position.z);
    t.near(p.object.position.y, depth + p.floatHeight, 0.12, 'prop floats at the surface');
  }
  await simulate(25, (dt, time) => flood.update(dt, time));
  for (const p of props) {
    t.ok(
      Math.abs(p.object.position.x) <= CABIN.halfX && Math.abs(p.object.position.z) <= CABIN.halfZ,
      `floating prop stays inside the cabin (at ${p.object.position.x.toFixed(2)}, ${p.object.position.z.toFixed(2)})`,
    );
    t.ok(Number.isFinite(p.object.position.y) && Number.isFinite(p.object.rotation.x), 'prop transform stays finite');
  }
  flood.setLevel(-0.6);
  await simulate(6, (dt, time) => flood.update(dt, time));
  t.ok(props.every((p) => Math.abs(p.object.position.y - 0.05) < 0.05), 'props settle back when the water is gone');

  // ---- effects
  flood.setLevel(0.6);
  const leak = t.noThrow(
    () => flood.addLeak({ position: new THREE.Vector3(-1.5, 1.2, -2.15), direction: new THREE.Vector3(0, -0.2, 1), strength: 0.8, kind: 'jet' }),
    'addLeak',
  );
  t.ok(leak && typeof leak.setStrength === 'function' && typeof leak.remove === 'function', 'leak handle has setStrength/remove');
  for (const kind of ['spray', 'drip', 'sheet']) {
    t.noThrow(
      () => flood.addLeak({ position: new THREE.Vector3(0, 2.3, 0), direction: new THREE.Vector3(0, -1, 0), strength: 0.5, kind }),
      `addLeak kind=${kind}`,
    );
  }
  t.noThrow(() => {
    flood.splash(0, 0, 1);
    flood.wake(0.2, 0.1, 1.5);
    flood.surge(1);
    leak?.setStrength(0.2);
  }, 'splash / wake / surge / setStrength');
  await simulate(5, (dt, time) => {
    flood.wake(Math.sin(time), Math.cos(time), 1.2);
    flood.update(dt, time);
  });
  t.noThrow(() => leak?.remove(), 'leak.remove');

  applyAttitude(room, 0, 0);
  flood.setLevel(0.5);
  flood.update(1 / 60, 0);
  t.ok(flood.isUnderwater(new THREE.Vector3(0, 0.2, 0)) === true, 'a point below the surface is underwater');
  t.ok(flood.isUnderwater(new THREE.Vector3(0, 1.2, 0)) === false, 'a point above the surface is not underwater');

  const n = t.count(flood.group);
  t.info(`flood: ${n.meshes} meshes, ${n.triangles} triangles`);
  t.ok(n.triangles <= 60000, `flood triangle budget (<= 60k), got ${n.triangles}`);
  t.noThrow(() => flood.dispose(), 'dispose');
}
