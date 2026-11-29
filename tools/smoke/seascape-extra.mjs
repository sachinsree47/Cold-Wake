// Extra tests for world/seascape: the wave model, fog plumbing, determinism and cleanup.

import { Seascape, Iceberg, IceField, createIceChunk } from '../../src/world/seascape/Seascape.js';
import { simulate } from './_util.mjs';

export default async function (t) {
  const { THREE } = t;
  const game = t.game();
  const scene = new THREE.Scene();
  const camera = game.makeCamera(45, 0.5, 6000);
  camera.position.set(0, 10, 0);

  const sea = new Seascape(game, { seed: 4 });
  sea.attach(scene);
  t.ok(scene.userData.seascape === sea, 'attach registers the seascape on the scene');
  t.ok(sea.moonLight && sea.moonLight.isDirectionalLight, 'moonLight is a DirectionalLight');
  t.ok(sea.ambient && sea.ambient.isHemisphereLight, 'ambient is a HemisphereLight');
  const toMoon = sea.moonLight.position.clone().normalize();
  t.near(toMoon.dot(sea.moonDir), 1, 1e-6, 'moonlight comes from moonDir');

  // wave scale scales the CPU surface linearly, 0 is glassy
  const h1 = sea.getHeightAt(13, -41, 7);
  sea.setWaveScale(0.5);
  t.near(sea.getHeightAt(13, -41, 7), h1 * 0.5, 1e-9, 'setWaveScale(0.5) halves the height');
  sea.setWaveScale(0);
  t.near(sea.getHeightAt(13, -41, 7), 0, 1e-12, 'wave scale 0 is flat');
  sea.setWaveScale(1);

  // heights stay inside the advertised maximum, and roughly +/- 1 m at scale 1
  let max = 0;
  for (let i = 0; i < 3000; i++) max = Math.max(max, Math.abs(sea.getHeightAt(i * 3.7 - 900, i * -2.3 + 500, i * 0.37)));
  t.ok(max <= sea.maxWaveHeight + 1e-9, `heights stay under maxWaveHeight (${max.toFixed(2)} <= ${sea.maxWaveHeight.toFixed(2)})`);
  t.ok(max > 0.5 && max < 1.6, `wave scale 1 gives about a metre of swell (max ${max.toFixed(2)} m)`);

  // the slope from getSurfaceAt matches finite differences of getHeightAt
  const s = sea.getSurfaceAt(37, 12, 4.2);
  const e = 1e-3;
  const fdx = (sea.getHeightAt(37 + e, 12, 4.2) - sea.getHeightAt(37 - e, 12, 4.2)) / (2 * e);
  const fdz = (sea.getHeightAt(37, 12 + e, 4.2) - sea.getHeightAt(37, 12 - e, 4.2)) / (2 * e);
  t.near(s.height, sea.getHeightAt(37, 12, 4.2), 1e-9, 'getSurfaceAt height matches getHeightAt');
  t.near(s.dx, fdx, 1e-4, 'getSurfaceAt dx matches the height field');
  t.near(s.dz, fdz, 1e-4, 'getSurfaceAt dz matches the height field');

  // the swell travels: the same spot changes height over time
  t.ok(Math.abs(sea.getHeightAt(0, 0, 0) - sea.getHeightAt(0, 0, 2.5)) > 1e-3, 'the waves move with time');

  // fog plumbing: scene fog, background and the sky's horizon band all follow setFog
  sea.setFog({ density: 0.005, color: 0x334455 });
  t.near(scene.fog.density, 0.005, 1e-12, 'setFog sets the fog density');
  const want = new THREE.Color(0x334455);
  t.ok(scene.fog.color.equals(want), 'setFog sets the fog colour');
  t.ok(scene.background.equals(want), 'the background follows the fog colour');
  t.ok(sea.skyUniforms.uHorizon.value.equals(want), 'the horizon band follows the fog colour');
  t.ok(sea.sky.starHaze.z < 0.5, 'thick fog swallows the stars');
  sea.setFog({ density: 0.0016 });
  t.ok(sea.sky.starHaze.z > 0.95, 'clear night brings the stars back');

  // the ocean is re-centred on the camera in whole grid steps
  camera.position.set(1234.5, 20, -987.6);
  sea.update(1 / 60, camera);
  const o = sea.ocean.mesh.position;
  t.ok(Math.abs(o.x - camera.position.x) < 5 && Math.abs(o.z - camera.position.z) < 5, 'the ocean follows the camera');
  const step = (v) => Math.abs(v / 4.8 - Math.round(v / 4.8)) < 1e-6;
  t.ok(step(o.x) && step(o.z), 'the ocean snaps to its grid step');

  // iceberg: deterministic per seed, varies across seeds, waterline sane, growlers on the water
  const a = new Iceberg({ seed: 11 });
  const b = new Iceberg({ seed: 11 });
  const c = new Iceberg({ seed: 12 });
  const pa = a.body.geometry.attributes.position.array;
  const pb = b.body.geometry.attributes.position.array;
  let same = pa.length === pb.length;
  for (let i = 0; same && i < pa.length; i++) same = pa[i] === pb[i];
  t.ok(same, 'same seed, identical berg vertices');
  const pc = c.body.geometry.attributes.position.array;
  t.ok(pc.length !== pa.length || pc.some((v, i) => v !== pa[i]), 'different seed, different berg');
  for (let k = 0; k < 16; k++) {
    const r = a.waterlineRadius((k / 16) * Math.PI * 2);
    t.ok(r > a.radius * 0.25 && r < a.radius * 1.4, `waterline radius is plausible (${r.toFixed(1)} m)`);
  }
  scene.add(a.group);
  a.group.position.set(300, 0, -40);
  await simulate(0.5, (dt) => {
    sea.update(dt, camera);
    a.update(dt);
  });
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const world = new THREE.Vector3();
  for (let i = 0; i < a.growlers.mesh.count; i++) {
    a.growlers.mesh.getMatrixAt(i, m);
    p.setFromMatrixPosition(m);
    world.copy(p).add(a.group.position);
    const surface = sea.getHeightAt(world.x, world.z);
    t.ok(Math.abs(p.y - surface) < 2, `growler ${i} floats at the surface`);
  }
  t.near(a.time, 0.5, 0.02, 'update(dt) counts the berg clock');
  a.update(0, 42);
  t.near(a.time, 42, 1e-12, 'update(dt, time) pins the berg clock');
  const bergTris = t.count(a.group).triangles;
  t.ok(bergTris >= 1500 && bergTris <= 6000, `berg within its 2-6k aim (${bergTris})`);

  // brash ice
  const field = new IceField({ seed: 2, count: 40, radius: 20, sea });
  t.eq(field.floaters.mesh.count, 40, 'IceField builds the requested number of pieces');
  t.noThrow(() => field.update(1 / 60), 'IceField update');

  // ice chunks: deterministic, sized, centred
  const c1 = createIceChunk(2, 9);
  const c2 = createIceChunk(2, 9);
  t.eq(c1.geometry.attributes.position.count, c2.geometry.attributes.position.count, 'same seed, same chunk');
  const cb = t.bounds(c1);
  const centre = cb.getCenter(new THREE.Vector3());
  t.ok(centre.length() < 0.3, 'chunk is centred on its origin');
  t.ok(c1.geometry.attributes.color && c1.geometry.attributes.uv, 'chunk carries vertex colours and UVs');

  // cleanup
  for (const x of [a, b, c, field]) t.noThrow(() => x.dispose(), 'ice dispose');
  t.ok(a.group.parent === null, 'dispose detaches the berg');
  c1.geometry.dispose();
  c1.material.dispose();
  c2.geometry.dispose();
  c2.material.dispose();
  sea.dispose();
  t.ok(sea.group.parent === null, 'dispose detaches the seascape');
  t.ok(scene.userData.seascape === undefined, 'dispose unregisters the seascape');
  t.ok(scene.fog === null, 'dispose removes the sea fog');
}
