// Contract tests for world/seascape/Seascape.js (ocean, sky, iceberg)

import { Seascape, Iceberg, createIceChunk } from '../../src/world/seascape/Seascape.js';
import { simulate, finite } from './_util.mjs';

export default async function (t) {
  const { THREE } = t;
  const game = t.game();
  const scene = new THREE.Scene();
  const camera = game.makeCamera(45, 0.5, 6000);
  camera.position.set(120, 18, 90);

  const sea = t.noThrow(() => new Seascape(game, { seed: 2 }), 'construct Seascape');
  if (!sea) return;
  t.ok(sea.group && sea.group.isObject3D, 'group is an Object3D');
  t.noThrow(() => sea.attach(scene), 'attach(scene)');
  t.ok(sea.group.parent === scene, 'attach adds the group to the scene');
  t.ok(scene.fog && (scene.fog.isFog || scene.fog.isFogExp2), 'attach sets scene.fog');
  t.ok(scene.background && scene.background.isColor !== undefined, 'attach sets scene.background');
  t.ok(sea.moonDir && Math.abs(sea.moonDir.length() - 1) < 1e-3 && sea.moonDir.y > 0.05, 'moonDir is a unit vector above the horizon');

  let lights = 0;
  sea.group.traverse((o) => {
    if (o.isLight) lights++;
  });
  t.ok(lights >= 1, 'the seascape provides the exterior lighting');

  await simulate(2, (dt) => sea.update(dt, camera));
  t.ok(sea.time > 1.5, 'time advances with update');
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < 400; i++) {
    const h = sea.getHeightAt(-300 + i * 7.3, 200 - i * 3.1, i * 0.21);
    t.ok(Number.isFinite(h), 'getHeightAt is finite');
    min = Math.min(min, h);
    max = Math.max(max, h);
  }
  t.info(`wave height range sampled: ${min.toFixed(2)} .. ${max.toFixed(2)} m`);
  t.ok(min > -6 && max < 6, 'wave heights stay within +/- 6 m');
  t.near(sea.getHeightAt(10, 20, 3), sea.getHeightAt(10, 20, 3), 1e-12, 'getHeightAt is a pure function of (x, z, time)');
  t.ok(Number.isFinite(sea.getHeightAt(5, 5)), 'getHeightAt defaults time to the internal clock');

  t.noThrow(() => {
    sea.setFog({ density: 0.006 });
    sea.setFog({ color: 0x223344 });
    sea.setWaveScale(0.3);
    sea.setWaveScale(1);
  }, 'setFog / setWaveScale');
  // moving the camera far away must not leave it outside the ocean patch
  camera.position.set(5000, 30, -4200);
  await simulate(1, (dt) => sea.update(dt, camera));
  const box = t.bounds(sea.group);
  t.ok(finite(box.min) && finite(box.max), 'bounds stay finite after a long camera move');

  const n = t.count(sea.group);
  t.info(`seascape: ${n.meshes} meshes, ${n.triangles} triangles`);
  t.ok(n.triangles <= 140000, `seascape triangle budget (<= 140k), got ${n.triangles}`);

  // ---- iceberg
  const berg = t.noThrow(() => new Iceberg({ seed: 7, height: 26, radius: 34 }), 'construct Iceberg');
  if (berg) {
    scene.add(berg.group);
    t.ok(berg.height > 0 && berg.radius > 0, 'iceberg reports height and radius');
    await simulate(1, (dt, time) => berg.update(dt, time));
    const bb = t.bounds(berg.group);
    t.ok(bb.max.y > berg.height * 0.6 && bb.max.y < berg.height * 1.4, `iceberg rises about its stated height (top at ${bb.max.y.toFixed(1)} m)`);
    t.ok(bb.min.y < -1, 'iceberg has a mass below the waterline');
    const span = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
    t.ok(span > berg.radius * 1.2 && span < berg.radius * 4.5, `iceberg footprint is about its stated radius (span ${span.toFixed(1)} m)`);
    const bn = t.count(berg.group);
    t.info(`iceberg: ${bn.meshes} meshes, ${bn.triangles} triangles`);
    t.ok(bn.triangles <= 20000, `iceberg triangle budget (<= 20k), got ${bn.triangles}`);
    const same = new Iceberg({ seed: 7, height: 26, radius: 34 });
    t.eq(t.count(same.group).triangles, bn.triangles, 'same seed builds the same iceberg');
    same.dispose();
    t.noThrow(() => berg.dispose(), 'iceberg dispose');
  }

  const chunk = t.noThrow(() => createIceChunk(1.5, 3), 'createIceChunk');
  t.ok(chunk && chunk.isMesh && chunk.geometry, 'createIceChunk returns a mesh');
  if (chunk) {
    const cb = t.bounds(chunk);
    const size = Math.max(cb.max.x - cb.min.x, cb.max.y - cb.min.y, cb.max.z - cb.min.z);
    t.ok(size > 0.7 && size < 3.2, `ice chunk is about the requested size (${size.toFixed(2)} m for size 1.5)`);
  }

  t.noThrow(() => sea.dispose(), 'dispose');
}
