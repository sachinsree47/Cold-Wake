// Contract tests for world/galley/GalleyPassage.js (Part 5's set, "The Fire").

import { GalleyPassage } from '../../src/world/galley/GalleyPassage.js';
import { GALLEY, HERO } from '../../src/config.js';
import { walk, isFree, pathExists, simulate } from './_util.mjs';

export default async function (t) {
  const { THREE } = t;
  const game = t.game();
  const set = t.noThrow(() => new GalleyPassage(game), 'construct GalleyPassage');
  if (!set) return;
  const G = GALLEY;
  const HZ = G.halfZ;
  const BX = G.bulkhead.x;
  const r = HERO?.radius ?? 0.28;
  const col = set.collision;
  const tick = (s) => simulate(s, (dt, time) => set.update(dt, time));
  const fn = (o, names, what) => {
    for (const n of names) t.ok(o && typeof o[n] === 'function', `${what}.${n}() exists`);
  };

  // ---- contract members
  t.ok(set.group?.isObject3D, 'group is an Object3D');
  t.ok(col && typeof col.resolveCircle === 'function' && col.bounds, 'collision is a CollisionWorld with bounds');
  fn(set, ['update', 'dispose'], 'set');
  const a = set.atmosphere;
  t.ok(a && Number.isFinite(a.fog?.color) && a.fog.density > 0 && Number.isFinite(a.background), 'atmosphere { fog { color, density }, background }');
  const { smoke, fire, hose, valve, fireDoor, wirelessDoor, lights } = set;
  fn(smoke, ['setFloor', 'setDensity', 'setBeyond'], 'smoke');
  t.ok(['floor', 'density', 'beyond'].every((k) => typeof smoke[k] === 'number'), 'smoke.floor / density / beyond');
  fn(fire, ['setLevel', 'flare', 'douse'], 'fire');
  t.ok(typeof fire.level === 'number' && fire.light?.isPointLight && fire.galleyLight?.isPointLight && fire.plane === BX, 'fire.level, light, galleyLight, plane');
  fn(hose, ['setTaken', 'setNozzle', 'setFlow'], 'hose');
  t.ok(typeof hose.taken === 'boolean' && typeof hose.flow === 'number' && hose.jetEnd?.isVector3, 'hose.taken / flow / jetEnd');
  for (const k of ['hook', 'reel']) t.ok(['x', 'y', 'z'].every((c) => Number.isFinite(hose[k]?.[c])), `hose.${k} {x, y, z}`);
  t.near(hose.reel.x, G.reel.x, 1e-9, 'hose.reel at GALLEY.reel');
  t.near(hose.reel.z, -HZ, 1e-9, 'hose.reel on the port wall face');
  t.ok(typeof hose.reach === 'number' && hose.reach > 2.5 && hose.reach < G.hoseLength, `hose.reach (${hose.reach.toFixed(2)})`);
  fn(valve, ['setOpen', 'turn'], 'valve');
  t.ok(typeof valve.open === 'number' && ['x', 'y', 'z'].every((c) => Number.isFinite(valve.wheel?.[c])), 'valve.open, valve.wheel');
  t.near(valve.wheel.x, G.valve.x, 1e-9, 'valve.wheel at GALLEY.valve');
  fn(fireDoor, ['setOpen'], 'fireDoor');
  fn(wirelessDoor, ['setOpen'], 'wirelessDoor');
  fn(lights, ['setPower', 'setFlicker'], 'lights');

  // ---- anchors
  for (const [name, an] of Object.entries(G.anchors)) {
    const o = set.anchors[name];
    t.ok(o?.isObject3D && o.parent === set.group, `anchor "${name}" is a child of group`);
    if (!o) continue;
    t.ok(Math.abs(o.position.x - an.x) < 1e-9 && Math.abs(o.position.z - an.z) < 1e-9 && Math.abs(o.rotation.y - an.ry) < 1e-9, `anchor "${name}" matches GALLEY.anchors`);
  }
  for (const n of ['reel', 'nozzleHook', 'valve', 'hatch', 'galleyDoor', 'doorway', 'fireDoor', 'wirelessDoor', 'stairDoors']) t.ok(set.anchors[n]?.parent === set.group, `point of interest "${n}"`);

  // ---- setters: clamps, NaN ignored
  t.noThrow(() => {
    smoke.setFloor(1.1);
    smoke.setFloor(NaN);
  }, 'smoke.setFloor(NaN)');
  t.eq(smoke.floor, 1.1, 'NaN leaves the floor alone');
  smoke.setFloor(-3);
  t.eq(smoke.floor, 0.4, 'setFloor clamps to 0.4');
  smoke.setFloor(9);
  t.eq(smoke.floor, G.height, 'setFloor clamps to GALLEY.height');
  smoke.setDensity(4);
  smoke.setDensity(NaN);
  smoke.setBeyond(-1);
  t.ok(smoke.density === 1 && smoke.beyond === 0, 'setDensity / setBeyond clamp');
  smoke.setFloor(G.smoke.floorStart);
  smoke.setBeyond(1);
  t.ok(smoke.densityAt(6, 0.5) === 0 && smoke.densityAt(6, 2.2) > 0.4, 'clear air under the floor, smoke under the ceiling');
  t.ok(smoke.floorAt(11) < smoke.floorAt(2), 'the smoke lies lower toward the fire');
  fire.setLevel(NaN);
  t.eq(fire.level, 1, 'fire starts at 1, NaN ignored');
  fire.setLevel(-1);
  t.eq(fire.level, 0, 'setLevel clamps to 0');
  fire.setLevel(7);
  t.eq(fire.level, 1, 'setLevel clamps to 1');
  t.noThrow(() => {
    fire.flare(NaN);
    fire.flare(9);
    fire.douse(NaN, 1, 0);
    fire.douse(11.4, 1, 0, NaN);
  }, 'flare / douse survive odd input');
  hose.setFlow(NaN);
  hose.setFlow(3);
  t.eq(hose.flow, 1, 'setFlow clamps');
  hose.setFlow(0);
  valve.setOpen(NaN);
  valve.setOpen(-2);
  t.eq(valve.open, 0, 'valve.setOpen clamps');
  valve.setOpen(0.4);
  t.eq(valve.open, 0.4, 'valve.open is exactly what was set');
  valve.turn(NaN);
  valve.turn(2.5);
  t.eq(valve.angle, 2.5, 'valve.turn sets the angle, NaN ignored');
  fireDoor.setOpen(NaN);
  t.eq(fireDoor.open, 1, 'the fire door starts open');
  wirelessDoor.setOpen(5);
  t.eq(wirelessDoor.open, 1, 'wirelessDoor.setOpen clamps');
  wirelessDoor.setOpen(0);
  lights.setPower(NaN);
  lights.setPower(2);
  lights.setFlicker(-1);
  t.ok(lights.power === 1 && lights.flicker === 0, 'lights clamp');

  // ---- walking
  const A = set.anchors;
  const P = (n) => ({ x: A[n].position.x, z: A[n].position.z });
  for (const n of Object.keys(G.anchors)) t.ok(isFree(col, A[n].position.x, A[n].position.z, r), `${n} is on free floor`);
  fire.setLevel(1);
  t.ok(pathExists(col, P('start'), P('hoseStand'), { minX: 0, maxX: BX, minZ: -HZ, maxZ: HZ }, r, 0.08), 'a walker gets from start to hoseStand');
  t.ok(pathExists(col, { x: BX + 0.45, z: 0 }, P('wirelessStand'), { minX: BX, maxX: G.length, minZ: -HZ, maxZ: HZ }, r, 0.08), 'from just past the bulkhead to wirelessStand');
  // a way at least 1.2 m wide (free floor, any height) from the start to the bulkhead and on to the bow door
  const blocking = (b) => b.enabled && b.blocksPlayer && b.tag !== 'fire' && b.tag !== 'fireDoor' && b.tag !== 'wireless';
  let narrow = null;
  for (let x = 0.3; x < G.length - 0.3; x += 0.05) {
    if (Math.abs(x - BX) < 0.4) continue;
    let run = 0;
    let best = 0;
    for (let z = -HZ; z <= HZ; z += 0.02) {
      if (col.containsPoint({ x, y: 1, z }, blocking)) run = 0;
      else best = Math.max(best, (run += 0.02));
    }
    if (best < 1.2 && !narrow) narrow = [x, best];
  }
  t.ok(!narrow, `a way >= 1.2 m wide all along${narrow ? ` (only ${narrow[1].toFixed(2)} m at x = ${narrow[0].toFixed(2)})` : ''}`);
  const hs = P('hoseStand');
  for (const lv of [1, 0.5, 0.31]) {
    fire.setLevel(lv);
    const e = walk(col, { x: hs.x, z: 0 }, { x: 1, z: 0 }, 5, r);
    t.ok(e.x < BX - 0.2, `the doorway blocks at fire level ${lv} (x=${e.x.toFixed(2)})`);
  }
  fire.setLevel(0);
  {
    const e = walk(col, { x: hs.x, z: 0 }, { x: 1, z: 0 }, 5, r);
    t.ok(e.x > BX + 1.0, `at level 0 the way through is clear (x=${e.x.toFixed(2)})`);
  }
  fireDoor.setOpen(0);
  {
    const e = walk(col, P('through'), { x: -1, z: 0 }, 3, r);
    t.ok(e.x > G.bulkhead.x + 0.06, `the shut fire door blocks (x=${e.x.toFixed(2)})`);
    t.ok(col.getByTag('fireDoor')[0].enabled, 'fireDoor collider on while shut');
  }
  fireDoor.setOpen(0.2);
  t.ok(!col.getByTag('fireDoor')[0].enabled, 'fireDoor collider off at open 0.2');
  fireDoor.setOpen(1);
  const ws = P('wirelessStand');
  for (const k of [0, 0.84]) {
    wirelessDoor.setOpen(k);
    const e = walk(col, ws, { x: 1, z: 0 }, 2, r);
    t.ok(e.x < G.length - r + 0.01, `the wireless door blocks at open ${k} (x=${e.x.toFixed(2)})`);
  }
  wirelessDoor.setOpen(0.85);
  t.ok(!col.getByTag('wireless')[0].enabled, 'the wireless door stops blocking at 0.85');
  wirelessDoor.setOpen(0);

  // ---- the hose
  const inside = (p) => {
    const inRecess = p.x > 4.9 && p.x < 6.2 && p.y > 0.55 && p.y < 2.0;
    return p.x >= 0 && p.x <= G.length && p.y >= 0 && p.z <= HZ + 1e-6 && p.z >= (inRecess ? -HZ - 0.3 : -HZ - 1e-6);
  };
  t.ok(hose.points.every(inside) && hose.length < 2, `on the hook: a short end inside the recess (${hose.length.toFixed(2)} m)`);
  hose.setTaken(true);
  const hand = new THREE.Vector3(hs.x, 1.1, hs.z);
  hose.setNozzle(hand, new THREE.Vector3(1, 0, 0));
  t.ok(!hose.clamped && hose.length <= G.hoseLength + 1e-6, `at hoseStand hand height the hose reaches (${hose.length.toFixed(2)} m <= ${G.hoseLength})`);
  t.ok(hose.points.every(inside), 'and lies inside the walls (and the recess)');
  t.ok(hose.points.filter((p) => p.y < 0.05).length > 10, 'and lies along the floor');
  t.ok(hose.end.distanceTo(hand) < 1e-6, 'the nozzle is drawn in the hand');
  hose.setNozzle({ x: 16, y: 1.0, z: 0.3 }, { x: 1, y: 0, z: 0 });
  t.ok(hose.clamped && hose.length <= G.hoseLength + 1e-3 && hose.end.x < 15, `asked too far, the nozzle end stops where the hose runs out (x=${hose.end.x.toFixed(2)}, ${hose.length.toFixed(2)} m)`);
  t.ok(hose.points.every(inside), 'even then, inside the walls');
  {
    const q = new THREE.Vector3(16, 1, 0.3);
    t.ok(hose.limit(q) === true && q.x < 15, 'limit() clamps a wanted position');
  }
  hose.setNozzle({ x: NaN, y: 0, z: 0 }, [1, 0, 0]);
  t.ok(Number.isFinite(hose.end.x), 'setNozzle(NaN) is ignored');
  // the jet: from hoseStand at the middle of the doorway
  const aim = new THREE.Vector3(BX, 1.0, 0).sub(hand).normalize();
  hose.setNozzle(hand, aim);
  hose.setFlow(1);
  await tick(0.8);
  {
    const e = hose.jetEnd;
    const onPlane = Math.abs(e.x - (BX - G.bulkhead.thick / 2)) < 0.02 && Math.abs(e.z) < G.bulkhead.door.halfZ && e.y > 0 && e.y < G.bulkhead.door.height;
    const short = hose.jetHit === 'floor' && e.x > BX - 0.8;
    t.ok(onPlane || short, `aimed at the doorway the jet ends on the bulkhead plane in the opening (${hose.jetHit} at ${e.x.toFixed(2)}, ${e.y.toFixed(2)}, ${e.z.toFixed(2)})`);
  }
  hose.setNozzle(hand, new THREE.Vector3(1, -1, 0.1).normalize());
  await tick(0.2);
  t.ok(hose.jetHit === 'floor' && Math.abs(hose.jetEnd.y) < 1e-6, `aimed at the floor it ends on the floor (${hose.jetHit}, y=${hose.jetEnd.y.toFixed(3)})`);
  hose.setNozzle(hand, new THREE.Vector3(0.2, 0.3, 1).normalize());
  await tick(0.2);
  t.ok(hose.jetHit === 'wall' && Math.abs(hose.jetEnd.z - HZ) < 1e-6, 'aimed at the starboard wall it ends on it');
  t.ok(hose.spray.count > 10, 'the jet throws spray');

  // ---- the fire: douse, flare, lights
  fire.setLevel(1);
  const steam0 = fire.particles.steam.count;
  fire.douse(BX - 0.1, 1.0, 0, 1);
  t.ok(fire.particles.steam.count > steam0, 'douse() puts up steam');
  fire.flare(1);
  t.ok(fire.flaring > 0, 'flare() starts a flare');
  await tick(0.5);
  const i1 = fire.light.intensity;
  t.ok(i1 > 0 && fire.galleyLight.intensity > 0, 'the fire lights burn');
  fire.setLevel(0);
  await tick(2.5);
  t.ok(fire.light.intensity < i1 && fire.galleyLight.intensity > 0, 'the doorway light follows the level; the galley burns on');
  // no light ever hidden, after any sequence of setters
  for (const k of [0, 1, 0.5, 0]) {
    fire.setLevel(k);
    lights.setPower(k);
    fireDoor.setOpen(k);
    smoke.setDensity(k);
    await tick(0.1);
  }
  let hidden = 0;
  let nLights = 0;
  let shadowMaps = 0;
  set.group.traverse((o) => {
    if (!o.isLight) return;
    nLights++;
    if (!o.visible) hidden++;
    if (o.castShadow) shadowMaps++;
  });
  t.ok(nLights >= 4 && hidden === 0, `no light is hidden (${nLights} lights)`);
  t.eq(shadowMaps, 0, 'the set brings no shadow maps');

  // ---- update(0 / NaN) changes nothing
  fire.setLevel(1);
  hose.setFlow(1);
  await tick(0.3);
  {
    const snap = () => JSON.stringify([hose.jetEnd, hose.spray.count, fire.particles.flames.count, fire.light.intensity, smoke.puffs.count, valve.group.position, lights.lamps[0].light.intensity]);
    const before = snap();
    set.update(0, 9);
    set.update(-1, 9);
    set.update(NaN, 9);
    set.update(undefined, 9);
    t.eq(snap(), before, 'update(0 / negative / NaN) changes nothing');
  }

  // ---- budgets, everything on
  fireDoor.setOpen(1);
  smoke.setDensity(1);
  fire.flare(1);
  fire.douse(BX - 0.1, 0.8, 0, 2);
  await tick(0.4);
  set.group.updateMatrixWorld(true);
  const n = t.count(set.group);
  let calls = 0;
  set.group.traverse((o) => {
    if (o.isMesh || o.isPoints) calls++;
  });
  t.info(`galley: ${n.meshes} meshes, ${n.triangles} triangles, ${calls} draw calls at most, everything running`);
  t.ok(n.triangles <= 35000, `triangle budget (<= 35k), got ${n.triangles}`);
  t.ok(calls <= 45, `draw-call budget (<= 45), got ${calls}`);

  // ---- dispose releases everything it made
  const geos = new Set();
  const matsSet = new Set();
  const texs = new Set();
  set.group.traverse((o) => {
    if (o.geometry) geos.add(o.geometry);
    if (o.material) for (const m of [].concat(o.material)) matsSet.add(m);
  });
  for (const m of Object.values(set.mats.set)) matsSet.add(m);
  for (const m of matsSet) {
    for (const v of Object.values(m)) if (v && v.isTexture) texs.add(v);
    if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u?.value?.isTexture) texs.add(u.value);
  }
  for (const tx of Object.values(set.mats.tex)) texs.add(tx);
  const pending = new Set([...geos, ...matsSet, ...texs]);
  for (const o of pending) o.addEventListener('dispose', () => pending.delete(o));
  const parent = new THREE.Group();
  parent.add(set.group);
  t.noThrow(() => set.dispose(), 'dispose');
  t.eq(pending.size, 0, `dispose released every geometry / material / texture (${geos.size} / ${matsSet.size} / ${texs.size}); left: ${[...pending].map((o) => o.name || o.type).slice(0, 6).join(', ')}`);
  t.ok(set.group.parent === null, 'dispose detaches the group');
}
