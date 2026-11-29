// Contract tests for world/opensea/OpenSea.js (Part 8's set, "Cold Water").

import { OpenSea } from '../../src/world/opensea/OpenSea.js';
import { OPENSEA } from '../../src/config.js';
import { simulate } from './_util.mjs';

export default async function (t) {
  const { THREE } = t;
  const game = t.game();
  const os = t.noThrow(() => new OpenSea(game), 'construct OpenSea');
  if (!os) return;
  const scene = new THREE.Scene();
  t.noThrow(() => os.attach(scene), 'attach(scene)');
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 6000);
  camera.position.set(9, 0.5, 0);
  camera.lookAt(-40, 5, 0);
  let clock = 0;
  const tick = (s) =>
    simulate(s, (dt) => {
      clock += dt;
      os.update(dt, clock, camera);
    });
  const fn = (o, names, what) => {
    for (const n of names) t.ok(o && typeof o[n] === 'function', `${what}.${n}() exists`);
  };
  const W = (o) => o.getWorldPosition(new THREE.Vector3());

  // ---- contract members
  t.ok(os.group?.isObject3D && os.group.parent === scene && os.sea?.group?.parent === scene, 'group and sea attached');
  fn(os, ['attach', 'getHeightAt', 'splash', 'wake', 'setDawn', 'update', 'dispose'], 'opensea');
  const ship = os.ship;
  t.ok(ship.group?.isObject3D && ship.stern?.isObject3D && typeof ship.sink === 'number' && Number.isFinite(ship.wreck?.x) && Number.isFinite(ship.wreck?.z), 'ship: group, stern, sink, wreck');
  fn(ship, ['setSink', 'setLights'], 'ship');
  t.ok(os.rail.group?.isObject3D && os.rail.top?.isObject3D && os.rail.deck?.isObject3D, 'rail: group, top, deck');
  t.ok(Array.isArray(os.wreckage) && os.wreckage.length === OPENSEA.wreckage.length, 'one piece of wreckage per OPENSEA.wreckage entry');
  os.wreckage.forEach((w, i) => {
    t.ok(w.kind === OPENSEA.wreckage[i].kind && w.object?.isObject3D && typeof w.breakUp === 'function' && typeof w.setLoad === 'function' && w.broken === false, `wreckage[${i}] '${w.kind}': kind, object, breakUp, setLoad, broken`);
    t.ok(w.radius > 0.7 && w.radius < 1.4 && w.deck >= 0 && w.deck < 0.15, `wreckage[${i}]: radius ${w.radius}, deck ${w.deck}`);
  });
  t.ok(os.lifeboat.object?.isObject3D && Number.isFinite(os.lifeboat.x) && Number.isFinite(os.lifeboat.z), 'lifeboat: object, x, z');
  t.ok(os.lastBoat.object?.isObject3D && typeof os.lastBoat.setLantern === 'function', 'lastBoat: object, setLantern');
  t.ok(os.berg.group?.isObject3D && typeof os.berg.setReveal === 'function', 'berg: group, setReveal');
  t.ok(typeof os.breakers.spawn === 'function' && Array.isArray(os.breakers.list) && os.breakers.speed > 3 && os.breakers.speed < 7, `breakers: spawn, list, speed ${os.breakers.speed}`);
  const bp = os.berg.group.position;
  t.ok(Math.abs(bp.x - OPENSEA.berg.x) < 1e-6 && Math.abs(bp.z - OPENSEA.berg.z) < 1e-6, 'the berg stands at OPENSEA.berg');

  await tick(0.5);

  // ---- sink 0: the stern rail at OPENSEA.jump, the deck spot lower and inboard
  os.group.updateMatrixWorld(true);
  const top = W(os.rail.top);
  const st = W(ship.stern);
  const J = OPENSEA.jump;
  t.ok(Math.abs(top.y - J.y) < 0.3 && Math.hypot(top.x - J.x, top.z - J.z) < 0.3, `rail.top at OPENSEA.jump (${top.x.toFixed(2)}, ${top.y.toFixed(2)}, ${top.z.toFixed(2)})`);
  t.ok(st.distanceTo(top) < 0.05, 'ship.stern is the rail top');
  const deck = W(os.rail.deck);
  const outward = top.clone().sub(deck).setY(0);
  t.ok(deck.y < top.y - 0.8 && deck.y > top.y - 1.4, `rail.deck is on the planking below the rail top (${(top.y - deck.y).toFixed(2)} m)`);
  t.ok(outward.length() > 0.45 && outward.length() < 0.8 && outward.normalize().x > 0.9, `rail.deck is 0.6 m inboard, the rail out toward +X (${outward.toArray().map((v) => v.toFixed(2))})`);
  const face = new THREE.Vector3(0, 0, 1).applyQuaternion(os.rail.deck.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
  t.ok(face.x > 0.9, 'rail.deck faces out over the rail (+X)');
  // (Part 8 begins with her standing on end, sink 0.8: then her stern rail stands over x ~ 0 and the splash point is beside it)
  ship.setSink(0.8);
  os.group.updateMatrixWorld(true);
  const top8 = W(ship.stern);
  t.ok(Math.abs(top8.x) < 4 && top8.y > 24 && Math.hypot(top8.x - OPENSEA.splash.x, top8.z - OPENSEA.splash.z) < 6, `standing on end her stern rail is over x ~ 0, ${top8.y.toFixed(1)} m up, beside the splash point`);
  ship.setSink(0);
  os.group.updateMatrixWorld(true);

  // ---- the ship goes down
  const highest = () => {
    os.group.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(ship.group, true).max.y;
  };
  const tops = [];
  for (const k of [0, 0.2, 0.35, 0.6, 0.8, 0.9, 1]) {
    ship.setSink(k);
    tops.push(highest());
  }
  t.ok(tops.every((h, i) => i === 0 || h < tops[i - 1]), `her highest point falls as sink rises (${tops.map((h) => h.toFixed(1)).join(', ')})`);
  t.ok(tops[tops.length - 1] < 1, `at sink 1 nothing of her is above y = 1 (${tops[tops.length - 1].toFixed(2)})`);
  ship.setSink(0.8);
  os.group.updateMatrixWorld(true);
  const rud = new THREE.Vector3(-92, -7.5, 0).applyMatrix4(ship.group.matrixWorld);
  t.ok(rud.y > 1, `standing on end the rudder is out of the water (${rud.y.toFixed(1)} m)`);
  // standing on end, as her rail comes down to the sea (where Part 8 drops from it), the water two metres out from under
  // the rail on the side her poop deck faces is open water, clear of the planking
  let clear = true;
  for (const k of [0.92, 0.93, 0.935]) {
    ship.setSink(k);
    os.group.updateMatrixWorld(true);
    const q = ship.stern.getWorldQuaternion(new THREE.Quaternion());
    const n = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const nh = n.clone().setY(0).normalize();
    const deckPt = W(ship.stern).addScaledVector(n, -1.1);
    const sp = W(ship.stern).addScaledVector(nh, 2).setY(0);
    if (sp.sub(deckPt).dot(n) < 0.5) clear = false;
  }
  t.ok(clear, 'standing on end, the sea under her stern rail is clear of her planking');
  ship.setSink(0);
  ship.setSink(NaN);
  t.eq(ship.sink, 0, 'setSink(NaN) ignored');
  ship.setSink(7);
  t.eq(ship.sink, 1, 'setSink clamps to 1');
  ship.setSink(-3);
  t.eq(ship.sink, 0, 'setSink clamps to 0');
  ship.setLights(NaN);
  t.eq(ship.lights, 1, 'setLights(NaN) ignored');
  ship.setLights(-2);
  t.eq(ship.lights, 0, 'setLights clamps');
  await tick(0.1);
  t.ok(ship.exterior.lights.every((l) => l.intensity === 0), 'lights 0: every ship light at intensity 0');
  ship.setLights(1);
  ship.setSink(1);
  await tick(3);
  t.ok(os.foam.count > 0 && os.spray.drops.count + os.spray.streams.count > 0, 'gone: the boil (foam and spray over the wreck)');
  ship.setSink(0);
  await tick(0.2);
  t.ok(os._ship.waterlineSegments > 10, `foam where the hull cuts the sea (${os._ship.waterlineSegments} segments)`);

  // ---- wreckage rides the swell at its x, z
  for (const [i, w] of os.wreckage.entries()) {
    const e = OPENSEA.wreckage[i];
    t.ok(w.x === e.x && w.z === e.z, `${w.kind} at OPENSEA (${e.x}, ${e.z})`);
    const h = os.getHeightAt(w.x, w.z);
    t.ok(Math.abs(w.object.position.y - h) < 0.4 && Math.abs(w.object.position.x - w.x) < 1e-6, `${w.kind} sits on the sea (${(w.object.position.y - h).toFixed(3)} m)`);
  }
  {
    const w = os.wreckage[0];
    w.x += 3;
    w.z -= 2;
    await tick(0.1);
    t.ok(Math.abs(w.object.position.x - w.x) < 1e-6 && Math.abs(w.object.position.z - w.z) < 1e-6, 'wreckage follows x / z when the level moves it');
    t.ok(Math.abs(w.object.position.y - os.getHeightAt(w.x, w.z)) < 0.4, 'and sits on the sea there');
    const free = w.object.position.y - os.getHeightAt(w.x, w.z);
    w.setLoad(NaN);
    t.eq(w.load, 0, 'setLoad(NaN) ignored');
    w.setLoad(4);
    t.eq(w.load, 1, 'setLoad clamps');
    await tick(0.1);
    const loaded = w.object.position.y - os.getHeightAt(w.x, w.z);
    t.ok(loaded < free - 0.02, `loaded it rides lower (${free.toFixed(3)} -> ${loaded.toFixed(3)})`);
    w.setLoad(0.4);
    await tick(0.3);
    const tilt = new THREE.Vector3(0, 1, 0).applyQuaternion(w.object.quaternion);
    t.ok(tilt.y < 0.999, 'half loaded it tips');
    w.setLoad(0);
  }
  for (const w of os.wreckage) {
    const sprays = os.spray.drops.count + os.spray.streams.count; // (droplets are streaks now)
    w.breakUp();
    t.ok(!w.broken, `${w.kind}: breaking, not yet broken`);
    t.ok(os.spray.drops.count + os.spray.streams.count > sprays, `${w.kind}: breakUp throws spray`);
    await tick(1.6);
    t.ok(w.broken === true, `${w.kind}: broken after 1.5 s`);
    const parts = w.object.children[0].userData.parts;
    const spread = parts.reduce((m, p) => Math.max(m, Math.hypot(p.bone.position.x - p.rest.x, p.bone.position.z - p.rest.z)), 0);
    t.ok(spread > 0.15, `${w.kind}: the pieces drift apart (${spread.toFixed(2)} m)`);
    t.noThrow(() => w.breakUp(), `${w.kind}: breakUp() twice is harmless`);
  }

  // ---- breakers
  {
    const id = os.breakers.spawn(230, 0, 1);
    t.ok(Number.isInteger(id) && os.breakers.list.length === 1 && os.breakers.list[0].id === id, 'spawn() returns an id and lists the breaker');
    const b = os.breakers.list[0];
    t.ok(b.x === 230 && b.z === 0 && b.strength === 1 && b.age === 0, 'list entry: { id, x, z, strength, age }');
    await tick(1.0);
    t.near(b.x, 230 - os.breakers.speed, 0.1, `it travels toward -X at speed (x after 1 s: ${b.x.toFixed(2)})`);
    await tick(2.2);
    const crestH = Math.max(...[0, 0.4, 0.8, 1.2].map((d) => os.getHeightAt(b.x - d, b.z) - os.sea.getHeightAt(b.x - d, b.z)));
    t.ok(crestH > 0.9 && crestH < 1.6, `it rears up about 1.3 m (${crestH.toFixed(2)} m) and getHeightAt includes it`);
    t.ok(os.getHeightAt(b.x, b.z + 9) === os.sea.getHeightAt(b.x, b.z + 9), 'outside its 14 m width the sea is untouched');
    await tick(6.0);
    t.ok(os.breakers.list.length === 0, 'spent after its 9 s of life, it leaves the list');
    t.eq(os.breakers.spawn(NaN, 0), -1, 'spawn(NaN) refused');
  }

  // ---- boats
  {
    const lb = os.lifeboat;
    t.ok(Math.abs(lb.object.position.y - os.getHeightAt(lb.x, lb.z)) < 0.3, 'the lifeboat rides the sea');
    const bp2 = os.berg.group.position;
    t.ok(Math.hypot(lb.x - bp2.x, lb.z - bp2.z) > os._berg.waterlineRadius(Math.atan2(lb.z - bp2.z, lb.x - bp2.x)) + 0.5, 'the lifeboat lies outside the ice');
    lb.x = bp2.x;
    lb.z = bp2.z;
    lb.x = bp2.x - 5;
    await tick(0.1);
    t.ok(Math.hypot(lb.x - bp2.x, lb.z - bp2.z) > 20, 'moved into the berg, it is put back outside the ice');
    lb.x = OPENSEA.lifeboat.x;
    lb.z = OPENSEA.lifeboat.z;
    t.ok(lb.gunwale?.isObject3D, 'lifeboat.gunwale anchor');
    const last = os.lastBoat;
    const y0 = last.object.position.y;
    last.x += 4;
    await tick(0.5);
    t.ok(Math.abs(last.object.position.x - last.x) < 1e-6 && Math.abs(last.object.position.y - os.getHeightAt(last.x, last.z)) < 0.35, `the last boat follows x / z and rides the sea (${y0.toFixed(2)})`);
    last.setLantern(NaN);
    t.eq(last.lantern, 1, 'setLantern(NaN) ignored');
    last.setLantern(3);
    t.eq(last.lantern, 1, 'setLantern clamps');
    last.setLantern(0);
    await tick(0.1);
    t.eq(last.light.intensity, 0, 'lantern 0: its light at intensity 0');
    last.setLantern(1);
    await tick(0.1);
    t.ok(last.light.intensity > 1, 'lantern 1: lit');
  }

  // ---- dawn and the berg
  {
    const z0 = os.sea.skyUniforms.uZenith.value.clone();
    const s0 = os.sea.sky.starHaze.z;
    const f0 = os.sea.ambient.intensity;
    os.setDawn(NaN);
    t.eq(os.dawn, 0, 'setDawn(NaN) ignored');
    os.setDawn(9);
    t.eq(os.dawn, 1, 'setDawn clamps');
    t.ok(!os.sea.skyUniforms.uZenith.value.equals(z0) && os.sea.sky.starHaze.z < s0 * 0.2 && os.sea.ambient.intensity > f0, 'dawn: the sky greys, the stars fade, the fill comes up');
    t.ok(os.sea.moonLight.intensity > 0.5, 'still moonlit (a flare will matter)');
    os.setDawn(0);
    t.ok(os.sea.skyUniforms.uZenith.value.equals(z0), 'setDawn(0) is the night again');
    const c0 = os._berg.material.color.clone();
    os.berg.setReveal(NaN);
    t.eq(os.reveal, 0, 'setReveal(NaN) ignored');
    t.ok(c0.r < 0.02 && os._berg.material.emissive.r < 0.01, 'reveal 0: a black shape');
    os.berg.setReveal(1);
    t.ok(os._berg.material.color.r > 0.75, 'reveal 1: ice in the (weak, grey) first light');
    os.berg.setReveal(-1);
    t.eq(os.reveal, 0, 'setReveal clamps');
  }

  // ---- splash and wake
  {
    const n0 = os.spray.drops.count + os.spray.streams.count;
    const f0 = os.foam.decals.length;
    t.noThrow(() => {
      os.splash(NaN, 0, 0);
      os.splash(9, 9, 0, NaN);
      os.wake(NaN, 0, 1);
      os.wake(9, 0, NaN);
    }, 'splash / wake survive odd input');
    os.splash(9, 9, 0, 1);
    t.ok(os.spray.drops.count + os.spray.streams.count > n0 + 20 && os.foam.decals.length > f0, 'splash(): spray and torn foam');
    let x = 9;
    for (let i = 0; i < 60; i++) {
      x += 1.2 / 60;
      os.wake(x, 0, 1.2);
      os.update(1 / 60, (clock += 1 / 60), camera);
    }
    t.ok(os.foam.decals.length > f0 + 5, 'wake(): the swimmer leaves foam behind');
  }

  // ---- no light is ever hidden
  {
    let hidden = 0;
    let lights = 0;
    for (const k of [0, 0.5, 1]) {
      ship.setLights(k);
      ship.setSink(k);
      os.lastBoat.setLantern(1 - k);
      await tick(0.1);
      scene.traverse((o) => {
        if (!o.isLight) return;
        lights++;
        let p = o;
        while (p) {
          if (p.visible === false) hidden++;
          p = p.parent;
        }
      });
    }
    t.ok(lights > 0 && hidden === 0, `no light (or its parent) ever has visible === false (${lights / 3} lights)`);
    ship.setLights(1);
    ship.setSink(0);
  }

  // ---- update(0 / NaN) changes nothing
  {
    os.breakers.spawn(220, 3, 1);
    await tick(0.5);
    const snap = () =>
      JSON.stringify([
        os.sea.time,
        ship.group.matrixWorld.elements,
        os.wreckage.map((w) => w.object.position.toArray()),
        os.lifeboat.object.position.toArray(),
        os.lastBoat.object.position.toArray(),
        os.breakers.list.map((b) => [b.x, b.age]),
        os.spray.drops.count,
        os.spray.streams.count,
        os.foam.decals.length,
      ]);
    const before = snap();
    os.update(0, 5, camera);
    os.update(-1, 5, camera);
    os.update(NaN, 5, camera);
    os.update(undefined, 5, camera);
    t.eq(snap(), before, 'update(0 / negative / NaN) changes nothing');
  }

  // ---- budget
  {
    ship.setSink(0);
    await tick(0.5);
    os.group.updateMatrixWorld(true);
    // what is drawn: visible objects only (spare breakers wait invisible in their pool)
    const n = { meshes: 0, triangles: 0 };
    let calls = 0;
    os.group.traverse((o) => {
      if (!o.visible) return;
      let p = o.parent;
      while (p && p.visible) p = p.parent;
      if (p) return;
      if (o.isMesh || o.isPoints || o.isLine || o.isSprite) calls++;
      if (o.isMesh || o.isPoints || o.isLine) {
        const c = t.count(o);
        n.meshes++;
        n.triangles += c.triangles;
      }
    });
    const sea = t.count(os.sea.group);
    t.info(`opensea: ${n.meshes} meshes, ${n.triangles} triangles, ${calls} draw calls (sea: ${sea.meshes} meshes, ${sea.triangles} triangles)`);
    // (135k since 29 Nov 2026: the foam decals are 8 x 8 grids so they follow a 1.5 m swell instead of standing off it)
    t.ok(n.triangles <= 150000, `triangle budget (<= 150k, with the near face of the ice), got ${n.triangles}`);
    t.ok(calls <= 70, `draw-call budget (<= 70), got ${calls}`);
  }

  // ---- dispose releases everything it made
  {
    const geos = new Set();
    const mats = new Set();
    const texs = new Set();
    scene.traverse((o) => {
      if (o.geometry && !o.isSprite) geos.add(o.geometry); // three's one sprite quad is shared by every Sprite
      if (o.material) for (const m of [].concat(o.material)) mats.add(m);
    });
    for (const m of mats) {
      for (const v of Object.values(m)) if (v && v.isTexture) texs.add(v);
      if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u?.value?.isTexture) texs.add(u.value);
    }
    // the core's sprite textures are shared by every particle system in the game and stay cached
    for (const x of [...texs]) if (x.name?.startsWith('sprite:')) texs.delete(x);
    const pending = new Set([...geos, ...mats, ...texs]);
    for (const r of pending) r.addEventListener('dispose', () => pending.delete(r));
    t.noThrow(() => os.dispose(), 'dispose');
    t.eq(pending.size, 0, `dispose released every geometry / material / texture (${geos.size} / ${mats.size} / ${texs.size}); left: ${[...pending].map((o) => o.name || o.type).slice(0, 8).join(', ')}`);
    t.ok(os.group.parent === null && os.sea.group.parent === null, 'dispose detaches the group and the sea');
  }
}
