// Extra tests for world/ship: budgets we aim for, the walkable promenade, lighting controls, effects and cleanup.

import { ShipExterior } from '../../src/world/ship/ShipExterior.js';
import { LAYOUT } from '../../src/world/ship/hull.js';
import { SHIP } from '../../src/config.js';
import { simulate, finite } from './_util.mjs';

const PROM = SHIP.deckY.promenade;

/** Every vertex of the ship's static meshes in ship space, instance by instance. */
function* shipVertices(THREE, ship) {
  const v = new THREE.Vector3();
  const m = new THREE.Matrix4();
  for (const mesh of ship.group.children) {
    if (!mesh.isMesh || mesh.name === 'ship:glows' || mesh.name === 'ship:damage') continue;
    const pos = mesh.geometry.attributes.position;
    const n = mesh.isInstancedMesh ? mesh.count : 1;
    for (let k = 0; k < n; k++) {
      if (mesh.isInstancedMesh) mesh.getMatrixAt(k, m);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        if (mesh.isInstancedMesh) v.applyMatrix4(m);
        yield [v, mesh.name];
      }
    }
  }
}

export default async function (t) {
  const { THREE } = t;
  const game = t.game();
  const scene = new THREE.Scene();
  const ship = new ShipExterior(game);
  scene.add(ship.group);
  scene.updateMatrixWorld(true);
  const A = ship.anchors;

  // budgets we aim for (the contract allows 160k / 260)
  const n = t.count(ship.group);
  t.info(`ship-extra: ${n.meshes} meshes, ${n.triangles} triangles`);
  t.ok(n.meshes <= 120, `under 120 draw calls (${n.meshes})`);
  t.ok(n.triangles <= 100000, `under 100k triangles (${n.triangles})`);
  t.ok(ship.lights.length >= 1 && ship.lights.length <= 6, `at most six PointLights (${ship.lights.length})`);
  let pointLights = 0;
  ship.group.traverse((o) => (pointLights += o.isPointLight ? 1 : 0));
  t.eq(pointLights, ship.lights.length, 'every PointLight is listed in ship.lights');

  for (const name of ['bowWaterline', 'sternWaterline', 'wellDeckFwd', 'wellDeckAft', 'bridgeWing', 'wheelhouse', 'poop', 'mastheadLight', 'boatDeckPort', 'promenadePort']) {
    t.ok(A[name] && A[name].isObject3D, `extra anchor "${name}"`);
  }
  t.ok(Math.abs(A.crowsNest.rotation.y - Math.PI / 2) < 1e-6, 'the lookout faces the bow');

  // the starboard promenade: long, straight, floored, clear along the walk line
  const pf = A.promenadeFwd.position;
  const pa = A.promenadeAft.position;
  t.ok(pf.x - pa.x >= 80, `promenade walk is at least 80 m (${(pf.x - pa.x).toFixed(1)})`);
  t.ok(Math.abs(pf.z - pa.z) < 1e-6 && Math.abs(pf.y - PROM) < 1e-6, 'walk line is straight and at deck level');
  const width = LAYOUT.galleryRailZ - LAYOUT.galleryWallZ;
  t.ok(width > 3.0 && width < 3.5, `gallery is about 3.2 m wide (${width.toFixed(2)})`);
  t.ok(LAYOUT.galleryCeilY - LAYOUT.galleryBeam - PROM >= 2.6, 'at least 2.6 m clear under the ceiling beams');
  let blocked = null;
  for (const [v, name] of shipVertices(THREE, ship)) {
    if (v.x > pa.x - 0.5 && v.x < pf.x + 0.5 && Math.abs(v.z - pf.z) < 0.32 && v.y > PROM + 0.03 && v.y < PROM + 2.5) {
      blocked = `${name} at ${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)}`;
      break;
    }
  }
  t.ok(!blocked, `nothing stands on the walk line${blocked ? ` (${blocked})` : ''}`);
  const ray = new THREE.Raycaster();
  const statics = ship.group.children.filter((o) => o.isMesh && o.name === 'ship:deck');
  for (const x of [pa.x, (pa.x + pf.x) / 2, pf.x, 0, -30]) {
    ray.set(new THREE.Vector3(x, PROM + 1, pf.z), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObjects(statics, false)[0];
    t.ok(hit && Math.abs(hit.point.y - PROM) < 0.02, `planked floor under the walk at x = ${x.toFixed(1)}`);
  }
  for (const s of A.railSpots.children) {
    const w = ship.group.worldToLocal(s.getWorldPosition(new THREE.Vector3()));
    t.ok(Math.abs(LAYOUT.galleryRailZ - w.z - 0.5) < 0.1, 'rail spot stands about 0.5 m inboard of the rail');
    t.ok(w.x < pf.x && w.x > pa.x, 'rail spot lies within the gallery');
  }

  // lights: blackout, normal, brown-out with variation between circuits
  ship.setLights(0);
  ship.update(1 / 60, 1);
  t.ok(ship.zoneLevels.x === 0 && ship.zoneLevels.y === 0 && ship.zoneLevels.z === 0, 'setLights(0) kills every circuit');
  t.ok(ship.lights.every((l) => l.intensity === 0), 'setLights(0) puts out the real lights');
  ship.setLights(1);
  ship.update(1 / 60, 2);
  t.ok(ship.zoneLevels.x === 1 && ship.lights.every((l) => l.intensity === l.userData.base), 'setLights(1) restores full power');
  ship.setFlicker(0.8);
  let min = 1;
  let spread = 0;
  await simulate(3, (dt, time) => {
    ship.update(dt, time);
    const z = ship.zoneLevels;
    min = Math.min(min, z.x, z.y, z.z);
    spread = Math.max(spread, Math.max(z.x, z.y, z.z) - Math.min(z.x, z.y, z.z));
  });
  t.ok(min < 0.3, `flicker drops the lights (min ${min.toFixed(2)})`);
  t.ok(spread > 0.2, `circuits flicker differently (max spread ${spread.toFixed(2)})`);
  ship.setFlicker(0);

  // effects follow a moving ship once attached to the scene
  ship.attachEffects(scene);
  t.ok(ship.effects.parent === scene, 'attachEffects re-parents the effects');
  ship.setSpeed(1);
  await simulate(5, (dt, time) => {
    ship.group.position.x += SHIP.cruiseSpeed * dt;
    scene.updateMatrixWorld(true);
    ship.update(dt, time);
  });
  const fx = ship._fx;
  t.ok(fx.smoke.count > 50 && fx.foam.count > 50, `smoke and foam under way (${fx.smoke.count}, ${fx.foam.count})`);
  t.ok(finite(fx.vel) && Math.abs(fx.vel.x - SHIP.cruiseSpeed) < 1, `measured ship velocity (${fx.vel.x.toFixed(2)} m/s)`);
  t.ok(fx.fluid.length() < 1, 'still air and water around a ship that really moves');
  ship.setSpeed(0);
  await simulate(12, (dt, time) => {
    scene.updateMatrixWorld(true);
    ship.update(dt, time);
  });
  t.ok(fx.foam.count < 10, `no bow wave or wake when stopped (${fx.foam.count})`);
  t.ok(fx.smoke.count > 5, 'wisps of steam when stopped');
  ship.prewarm(2);

  ship.showDamage(1);
  t.ok(ship._damage.visible && ship._damageMaterial.opacity === 1, 'showDamage reveals the gash');
  ship.showDamage(0);
  t.ok(!ship._damage.visible, 'showDamage(0) hides it');

  // deterministic build
  const again = new ShipExterior(game, { effects: false });
  t.eq(t.count(again.group).triangles, t.count(ship.group).triangles, 'a second build has the same triangle count');
  const sum = (s) => {
    let acc = 0;
    const hull = s.group.children.find((o) => o.name === 'ship:hull');
    const a = hull.geometry.attributes.position.array;
    for (let i = 0; i < a.length; i += 7) acc += a[i] * (i % 13);
    return acc;
  };
  t.eq(sum(again), sum(ship), 'hull geometry is identical between builds');
  again.dispose();

  ship.dispose();
  t.ok(!ship.group.parent && !ship.effects.parent, 'dispose detaches the ship and its effects');
}
