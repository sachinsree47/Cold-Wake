// Contract tests for world/corridor/Corridor.js (chapter 2's set).

import { Corridor } from '../../src/world/corridor/Corridor.js';
import { CORRIDOR, HERO, PLAYER } from '../../src/config.js';
import { walk, isFree, pathExists, simulate, finite } from './_util.mjs';

export default async function (t) {
  const { THREE } = t;
  const game = t.game();
  const corridor = t.noThrow(() => new Corridor(game), 'construct Corridor');
  if (!corridor) return;
  const r = HERO.radius;
  const C = CORRIDOR;
  const col = corridor.collision;
  const tick = (s) => simulate(s, (dt, time) => corridor.update(dt, time));

  // ---- contract members
  t.ok(corridor.group && corridor.group.isObject3D, 'group is an Object3D');
  t.ok(col && typeof col.resolveCircle === 'function' && typeof col.raycast === 'function', 'collision is a CollisionWorld');
  const fn = (o, names, what) => {
    for (const n of names) t.ok(o && typeof o[n] === 'function', `${what}.${n}() exists`);
  };
  fn(corridor, ['update', 'dispose', 'door'], 'corridor');
  const kd = corridor.knockDoor;
  fn(kd, ['rattle', 'thud', 'setWedge', 'pullWedge', 'burstOpen'], 'knockDoor');
  t.ok(kd && kd.group?.isObject3D && kd.wedge?.isObject3D, 'knockDoor.group and knockDoor.wedge are Object3Ds');
  t.ok(kd && typeof kd.isOpen === 'boolean', 'knockDoor.isOpen is a boolean');
  for (const p of ['handle', 'wedgeSpot']) t.ok(kd && finite(kd[p]), `knockDoor.${p} is a point`);
  t.ok(corridor.heroDoor && corridor.heroDoor.n === C.heroCabin && corridor.heroDoor.group?.isObject3D && corridor.heroDoor.isOpen === true, 'heroDoor is C-47, open');
  const sd = corridor.sealedDoor;
  t.ok(sd && sd.group?.isObject3D && finite(sd.chalk), 'sealedDoor.group and chalk');
  t.ok(sd && Array.isArray(sd.leaks) && sd.leaks.length >= 3 && sd.leaks.every((l) => l.position.length === 3 && l.direction.length === 3 && l.direction[0] < 0), 'sealedDoor.leaks: positions and directions (jetting aft)');
  t.ok(sd && sd.leaks.every((l) => Math.abs(l.position[0] - C.sealedDoor.x) < 0.2 && Math.abs(l.position[2]) < C.halfZ), 'leaks are round the sealed door');
  t.ok(Array.isArray(corridor.luggage) && corridor.luggage.length === C.luggage.length, `luggage: ${C.luggage.length} pieces`);
  fn(corridor.cart, ['setPush'], 'cart');
  t.ok(corridor.cart?.group?.isObject3D && typeof corridor.cart.push === 'number', 'cart.group / cart.push');
  fn(corridor.steam, ['setOn'], 'steam');
  t.ok(typeof corridor.steam?.on === 'boolean' && finite(corridor.steam.zone.min) && finite(corridor.steam.zone.max) && finite(corridor.steam.origin), 'steam.on / zone / origin');
  fn(corridor.fireDoor, ['setHose', 'setOpen'], 'fireDoor');
  t.ok(corridor.fireDoor?.group?.isObject3D && typeof corridor.fireDoor.open === 'number' && finite(corridor.fireDoor.handles), 'fireDoor.group / open / handles');
  const st = corridor.stairs;
  t.ok(st && st.group?.isObject3D && finite(st.banister) && Number.isFinite(st.foot.x) && Number.isFinite(st.foot.z), 'stairs.group / banister / foot');
  t.ok(finite(corridor.tally), 'tally point');
  const L = corridor.lights;
  fn(L, ['setLit', 'setFlicker', 'setShadowNear'], 'lights');
  t.ok(L && typeof L.lit === 'number' && Array.isArray(L.lamps) && L.lamps.length === C.lamps.length && L.lamps.every(finite), 'lights.lit / lamps');
  t.ok(L && L.lamps.every((p, i) => Math.abs(p.x - C.lamps[i]) < 1e-6), 'lamps at CORRIDOR.lamps, bow first');
  t.ok(corridor.floodBounds === C.floodBounds, 'floodBounds is CORRIDOR.floodBounds');

  // ---- doors
  t.eq(corridor.doors.length, C.doors.length, 'one entry per CORRIDOR.doors');
  for (const d of C.doors) {
    const e = corridor.door(d.n);
    t.ok(e && e.side === d.side && e.group?.isObject3D && Number.isFinite(e.x), `door C-${d.n} entry`);
    if (e && d.n !== 38) t.near(e.x, d.x, 1e-6, `door C-${d.n} stands at its config x`);
  }
  t.ok(corridor.door(C.knockCabin).group === kd.group && corridor.door(C.heroCabin).group === corridor.heroDoor.group, 'the working doors are the knock and hero door groups');
  t.ok(corridor.door(1) === null, 'door(unknown) is null');

  // ---- anchors on free floor, matching config
  for (const [name, a] of Object.entries(C.anchors)) {
    const o = corridor.anchors[name];
    t.ok(o && o.isObject3D && o.parent === corridor.group, `anchor "${name}" is a child of group`);
    if (!o) continue;
    t.near(o.position.x, a.x, 1e-6, `${name}.x matches config`);
    t.near(o.position.z, a.z ?? 0, 1e-6, `${name}.z matches config`);
    if (a.ry !== undefined) t.near(o.rotation.y, a.ry, 1e-6, `${name} heading matches config`);
    if (a.y === undefined) t.ok(isFree(col, a.x, a.z, r), `${name} is on free floor`);
  }
  for (const name of ['sealedChalk', 'knockHandle', 'wedgeSpot', 'banister', 'tally', 'steam', 'fireDoorHandles']) {
    t.ok(corridor.anchors[name]?.isObject3D, `added anchor "${name}"`);
  }

  // ---- closed at both ends, contained by the walls
  const start = C.anchors.start;
  const fwd = walk(col, start, { x: 1, z: 0 }, 30, r);
  t.ok(fwd.x < C.sealedDoor.x, `the sealed door closes the bow end (stopped at x=${fwd.x.toFixed(2)})`);
  corridor.fireDoor.setOpen(1);
  const aft = walk(col, { x: -15.5, z: 0 }, { x: -1, z: 0 }, 10, r);
  t.ok(aft.x > C.stairs.x - 0.01, `the stairs foot closes the stern end (stopped at x=${aft.x.toFixed(2)})`);
  corridor.fireDoor.setOpen(0);
  for (const dz of [1, -1]) {
    const e = walk(col, { x: 10, z: 0 }, { x: 0, z: dz }, 3, r);
    t.ok(Math.abs(e.z) <= C.halfZ - r + 0.02, `a wall stops the hero walking toward ${dz > 0 ? 'starboard' : 'port'}`);
  }

  // ---- the run: no way through the obstacles as they start, a way once they are dealt with
  const bounds = { minX: -C.halfX, maxX: C.halfX, minZ: -C.halfZ, maxZ: C.halfZ };
  const goal = C.anchors.stairsFoot;
  t.ok(!pathExists(col, start, goal, bounds, r, 0.05), 'no walking path start -> stairsFoot with the obstacles as they start');
  // each obstacle alone blocks
  const setLuggage = (on) => col.setEnabled('luggage', on);
  for (const name of ['luggage', 'cart', 'fire door']) {
    // clear the other two
    setLuggage(name === 'luggage');
    corridor.cart.setPush(name === 'cart' ? 0 : 1);
    corridor.fireDoor.setOpen(name === 'fire door' ? 0 : 1);
    t.ok(!pathExists(col, start, goal, bounds, r, 0.05), `the ${name} alone closes the corridor`);
  }
  setLuggage(false);
  corridor.cart.setPush(1);
  corridor.fireDoor.setOpen(1);
  t.ok(pathExists(col, start, goal, bounds, r, 0.05), 'a walking path once the luggage is jumped, the cart pushed aside and the fire doors open');
  t.ok(col.getByTag('cart').length > 0 && col.getByTag('cart').every((b) => b.min.z > -C.halfZ + 2 * r + 0.05), 'the cart, pushed aside, leaves the port side of the corridor open');
  setLuggage(true);

  // ---- the luggage obeys the jump rules
  for (const [i, p] of corridor.luggage.entries()) {
    const b = p.box;
    t.ok(p.object?.isObject3D && p.object.parent === corridor.group, `luggage ${i}: object is a child of group`);
    t.ok(b && b.jumpable && b.tag === 'luggage' && col.boxes.includes(b), `luggage ${i}: a jumpable collider in the world`);
    t.ok(b.max.y <= PLAYER.jumpableMaxHeight + 1e-9, `luggage ${i}: no taller than jumpableMaxHeight (${b.max.y.toFixed(2)})`);
    t.ok(b.max.x - b.min.x <= PLAYER.jumpableMaxDepth + 1e-9, `luggage ${i}: no thicker along X than jumpableMaxDepth (${(b.max.x - b.min.x).toFixed(2)})`);
    t.ok(b.min.z - -C.halfZ < 2 * r && C.halfZ - b.max.z < 2 * r, `luggage ${i}: leaves no gap a hero can walk through`);
    t.near((b.min.x + b.max.x) / 2, C.luggage[i].x, 0.02, `luggage ${i}: at its config x`);
  }
  // the pieces are far enough apart to land between them: a hero fits standing between each pair
  const sorted = corridor.luggage.map((p) => p.box).sort((a, b) => b.min.x - a.min.x);
  for (let i = 0; i + 1 < sorted.length; i++) {
    const gap = sorted[i].min.x - sorted[i + 1].max.x;
    t.ok(gap > 2 * r + 0.05, `room to land between luggage ${i} and ${i + 1} (${gap.toFixed(2)} m)`);
  }
  // a jumping hero passes them: the boxes are skipped while his feet are above their tops
  {
    const p = { x: 3.6, y: 0, z: 0 };
    for (let i = 0; i < 80; i++) {
      p.x -= 0.05;
      col.resolveCircle(p, r, 0.05, 1.7, 4, 0.45);
    }
    t.ok(p.x < 0.2, `a hero with his feet up at 0.45 m crosses all three (reached x=${p.x.toFixed(2)})`);
    const q = walk(col, { x: 3.6, z: 0 }, { x: -1, z: 0 }, 4, r);
    t.ok(q.x > 3.0, 'a walking hero is stopped by the first case');
  }

  // ---- the working door
  t.ok(col.getByTag('knockDoor')[0]?.enabled, 'C-49 shut collider enabled');
  t.ok(!col.getByTag('knockDoorOpen')[0]?.enabled, 'C-49 open-leaf collider off while shut');
  const hp = kd.handle;
  t.ok(Math.abs(hp.x - (corridor.door(49).x + 0.35)) < 0.05 && Math.abs(hp.y - 1.0) < 0.05 && hp.z > C.halfZ - 0.12 && hp.z < C.halfZ, 'C-49 handle on the latch side, corridor face');
  const ws = kd.wedgeSpot;
  t.ok(ws.y < 0.1 && ws.z < C.halfZ && ws.z > C.halfZ - 0.45 && Math.abs(ws.x - hp.x) < 0.15, 'the wedge sits under the latch end on the corridor side');
  const w0 = kd.wedge.position.clone();
  t.noThrow(() => {
    kd.rattle(1);
    kd.thud(1);
    kd.thud(2.5);
    kd.setWedge(0.5);
    kd.setWedge(NaN);
    kd.setWedge(-3);
    kd.setWedge(7);
  }, 'rattle / thud / setWedge survive odd input');
  t.near(kd.wedgeK, 1, 1e-9, 'setWedge clamps to 1');
  kd.setWedge(NaN);
  t.near(kd.wedgeK, 1, 1e-9, 'setWedge(NaN) is ignored');
  t.ok(kd.wedge.position.z < w0.z - 0.05, 'a loose wedge has backed out into the corridor');
  await tick(0.6);
  t.ok(kd.angleDeg < 3, `the wedged leaf stays shut (${kd.angleDeg.toFixed(2)} deg)`);
  t.ok(!kd.isOpen, 'isOpen false before the burst');
  kd.pullWedge();
  t.ok(kd.wedgeFree && kd.wedge.parent === corridor.group, 'pullWedge frees the wedge (still in the set)');
  const pulled = kd.wedge.position.clone();
  await tick(0.3);
  t.ok(kd.wedge.position.distanceTo(pulled) < 1e-9, 'the set no longer moves a pulled wedge');
  kd.burstOpen();
  t.ok(!col.getByTag('knockDoor')[0].enabled, 'burstOpen clears the shut collider at once');
  await tick(2.5);
  t.ok(kd.isOpen, `the leaf slams open (${kd.angleDeg.toFixed(0)} deg)`);
  t.ok(col.getByTag('knockDoorOpen')[0].enabled, 'the open-leaf collider is on once it stands open');
  t.ok(isFree(col, C.anchors.knockStand.x, -0.3, r), 'the corridor stays passable beside the open leaf');
  t.ok(pathExists(col, C.anchors.sealedStand, C.anchors.start, bounds, r, 0.05), 'sealedStand -> start stays walkable past both open leaves');

  // ---- cart, steam, fire door, lights: setters survive bad input
  t.noThrow(() => {
    corridor.cart.setPush(NaN);
    corridor.cart.setPush(-1);
    corridor.cart.setPush(0.5);
    corridor.cart.setPush(9);
  }, 'cart.setPush odd input');
  t.near(corridor.cart.push, 1, 1e-9, 'cart.setPush clamps');
  corridor.cart.setPush(NaN);
  t.near(corridor.cart.push, 1, 1e-9, 'cart.setPush(NaN) is ignored');
  t.noThrow(() => {
    corridor.fireDoor.setHose(NaN);
    corridor.fireDoor.setHose(-2);
    corridor.fireDoor.setHose(0.4);
    corridor.fireDoor.setOpen(NaN);
    corridor.fireDoor.setOpen(3);
  }, 'fireDoor setters odd input');
  t.ok(corridor.fireDoor.open === 1 && corridor.fireDoor.hose === 0.4, 'fireDoor setters clamp and ignore NaN');
  corridor.fireDoor.setOpen(0);
  t.ok(col.getByTag('fireDoor')[0].enabled, 'fire door blocks while shut');
  corridor.fireDoor.setOpen(1);
  t.ok(!col.getByTag('fireDoor')[0].enabled && col.getByTag('fireDoorOpen').every((b) => b.enabled), 'fire door open: crossing collider off, leaves along the walls');
  t.noThrow(() => {
    corridor.steam.setOn(true);
    corridor.steam.setOn(undefined);
    corridor.steam.setOn(1);
  }, 'steam.setOn');
  t.ok(corridor.steam.on === true, 'steam.on follows setOn');
  await tick(0.5);
  t.ok(corridor.steam.ps.count > 20, `the jet emits while on (${corridor.steam.ps.count} particles)`);
  const z = corridor.steam.zone;
  t.ok(z.min.x < C.steam.x && z.max.x > C.steam.x && z.min.z <= -C.halfZ + 0.01 && z.max.z >= C.halfZ - 0.01 && z.min.y < C.steam.y && z.max.y > C.steam.y, 'steam zone spans the corridor at the pipe');
  corridor.steam.setOn(false);

  t.noThrow(() => {
    L.setLit(NaN);
    L.setLit(-4);
    L.setLit(99);
    L.setFlicker(NaN);
    L.setFlicker(4);
    L.setShadowNear(NaN);
    L.setShadowNear(1e9);
    L.setShadowNear(-12);
  }, 'lights setters odd input');
  t.eq(L.lit, C.lamps.length, 'setLit clamps to the lamp count');
  L.setFlicker(0);
  L.setLit(4);
  t.eq(L.lit, 4, 'setLit(4)');
  await tick(1.0);
  const dead = C.lamps.length - 4;
  t.ok(L.levels.slice(0, dead).every((v) => v === 0), 'setLit(4): the lamps from the bow are dead');
  t.ok(L.levels.slice(dead).every((v) => v > 0.5), 'setLit(4): the stern lamps burn');
  L.setShadowNear(-12);
  await tick(1.0);
  t.ok(L.spot.position.x === C.lamps[C.lamps.indexOf(-12)] && L.spot.intensity > 0, 'the shadow spot sits at the lit lamp nearest setShadowNear');
  L.setShadowNear(18);
  await tick(1.0);
  t.ok(L.spot.position.x === C.lamps[dead], 'with the bow lamps dead the spot goes to the nearest lit one');
  t.ok([L.spot, ...L.fills].filter((l) => l.castShadow).length <= 1, 'at most one shadow-casting light');
  let shadowLights = 0;
  corridor.group.traverse((o) => {
    if (o.isLight && o.castShadow) shadowLights++;
  });
  t.ok(shadowLights <= 1, `one shadow light in the whole set (${shadowLights})`);
  L.setLit(0);
  await tick(1.0);
  t.ok(L.levels.every((v) => v === 0) && L.spot.intensity === 0, 'setLit(0): all dead, no spot');
  L.setLit(C.lamps.length);

  // ---- update is a no-op for dt <= 0 / NaN
  {
    corridor.cart.setPush(0.3);
    const snap = () => JSON.stringify([kd.angleDeg, corridor.cart.body.rotation.x, corridor.steam.ps.count, L.levels, corridor.fx.count]);
    const before = snap();
    corridor.update(0, 5);
    corridor.update(-1, 5);
    corridor.update(NaN, 5);
    corridor.update(undefined, 5);
    t.eq(snap(), before, 'update(0 / negative / NaN) changes nothing');
  }

  // ---- budgets
  corridor.group.updateMatrixWorld(true);
  const n = t.count(corridor.group);
  let calls = 0;
  corridor.group.traverse((o) => {
    if ((o.isMesh || o.isPoints) && o.visible) calls++;
  });
  t.info(`corridor: ${n.meshes} meshes, ${n.triangles} triangles, ${calls} visible draw calls (+ shadow pass)`);
  t.ok(n.triangles <= 45000, `triangle budget (<= 45k), got ${n.triangles}`);
  t.ok(n.meshes <= 60, `draw-call budget (<= 60 meshes), got ${n.meshes}`);

  // ---- dispose releases everything it made
  const geos = new Set();
  const matsSet = new Set();
  const texs = new Set();
  corridor.group.traverse((o) => {
    if (o.geometry) geos.add(o.geometry);
    if (o.material) for (const m of [].concat(o.material)) matsSet.add(m);
  });
  for (const m of matsSet) {
    for (const v of Object.values(m)) if (v && v.isTexture) texs.add(v);
    if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u?.value?.isTexture) texs.add(u.value);
  }
  for (const m of Object.values(corridor.mats.set)) matsSet.add(m);
  const pending = new Set([...geos, ...matsSet, ...texs]);
  for (const r0 of pending) r0.addEventListener('dispose', () => pending.delete(r0));
  const parent = new THREE.Group();
  parent.add(corridor.group);
  t.noThrow(() => corridor.dispose(), 'dispose');
  t.eq(pending.size, 0, `dispose released every geometry / material / texture (${geos.size} / ${matsSet.size} / ${texs.size}); left: ${[...pending].map((o) => o.name || o.type).slice(0, 6).join(', ')}`);
  t.ok(corridor.group.parent === null, 'dispose detaches the group');
}
