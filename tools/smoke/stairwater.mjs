// Contract tests for world/stair/StairWater.js and StairPool.js (the sea pouring down Part 4's grand staircase and
// standing in the hall), built on a bare THREE.Group with no set around them.

import { StairWater, SURGE_SLOTS, GAP, GAP_PASS } from '../../src/world/stair/StairWater.js';
import { StairPool } from '../../src/world/stair/StairPool.js';
import { STAIR, stairHeightAt } from '../../src/world/stair/profile.js';
import { STAIRCASE } from '../../src/config.js';
import { simulate } from './_util.mjs';

export default async function (t) {
  const { THREE } = t;
  const parent = new THREE.Group();
  const pool = t.noThrow(() => new StairPool(parent), 'construct StairPool on a bare group');
  const w = t.noThrow(() => new StairWater(parent), 'construct StairWater on a bare group');
  if (!w || !pool) return;
  const fn = (o, names, what) => {
    for (const n of names) t.ok(o && typeof o[n] === 'function', `${what}.${n}() exists`);
  };
  const tick = (s) => simulate(s, (dt, time) => {
    w.setPool(pool.level);
    pool.setFlow(w.flow);
    w.update(dt, time);
    pool.update(dt, time);
  });

  // ---- API
  fn(w, ['setFlow', 'surge', 'depthAt', 'surfaceAt', 'splash', 'setPool', 'setGap', 'shoreX', 'update', 'dispose'], 'water');
  fn(pool, ['setLevel', 'setFlow', 'setGap', 'kick', 'update', 'dispose'], 'pool');
  t.ok(w.mesh?.isMesh && w.mesh.parent === parent, 'water.mesh is in the parent');
  t.ok(pool.mesh?.isMesh && pool.mesh.parent === parent && pool.wall?.isMesh, 'pool.mesh and the wet line are in the parent');
  t.ok(typeof w.flow === 'number' && Array.isArray(w.surges) && typeof w.surgeSpeed === 'number', 'flow / surges / surgeSpeed');
  t.near(w.surgeSpeed, 5, 1e-9, 'surgeSpeed defaults to 5 m/s');
  t.near(pool.level, STAIRCASE.pool.start, 1e-9, `the pool starts at STAIRCASE.pool.start (${STAIRCASE.pool.start})`);
  t.ok(typeof pool.shoreX === 'number', 'pool.shoreX is a number');
  t.eq(SURGE_SLOTS, 4, 'four surge slots');

  // ---- setters clamp and ignore NaN
  w.setFlow(0.5);
  w.setFlow(NaN);
  t.eq(w.flow, 0.5, 'setFlow(NaN) ignored');
  w.setFlow(-3);
  t.eq(w.flow, 0, 'setFlow clamps to 0');
  w.setFlow(7);
  t.eq(w.flow, 1, 'setFlow clamps to 1');
  pool.setLevel(NaN);
  t.near(pool.level, STAIRCASE.pool.start, 1e-9, 'setLevel(NaN) ignored');
  pool.setLevel(99);
  t.ok(pool.level <= STAIR.topY + 0.5, 'setLevel clamps high');
  pool.setLevel(-9);
  t.ok(pool.level >= -0.5, 'setLevel clamps low');
  pool.setFlow(NaN);
  pool.setFlow(4);
  t.eq(pool.flow, 1, 'pool.setFlow clamps, NaN ignored');
  w.setPool(NaN);
  t.noThrow(() => {
    w.depthAt(NaN);
    w.surfaceAt(Infinity);
    w.splash(NaN, 0, 1);
    w.splash(2, 0, NaN);
    pool.kick(NaN, 0, 1);
    w.surge(NaN, NaN);
  }, 'odd input survives');
  t.ok(w.surges.length === 1 && w.surges[0].x === STAIR.topX1, 'surge(NaN) enters at the top with strength 1');
  await tick(5);
  t.eq(w.surges.length, 0, 'and has gone after 5 s');

  // ---- depthAt / surfaceAt finite everywhere, at every pool level, gap on and off, with surges running
  pool.setLevel(STAIRCASE.pool.start);
  let bad = 0;
  let samples = 0;
  for (const gap of [false, true]) {
    w.setGap(gap);
    for (const lv of [-0.5, 0, 0.25, 0.95, 1.6, 2.3, 2.9, 3.5, 4.0, 4.2]) {
      pool.setLevel(lv);
      w.setPool(pool.level);
      for (const surge of [false, true]) {
        if (surge) {
          w.surge(1.5, 9);
          w.update(1 / 60, 0);
        }
        for (let x = -4; x <= 12.0001; x += 0.05) {
          const d = w.depthAt(x);
          const s = w.surfaceAt(x);
          samples++;
          if (!Number.isFinite(d) || !Number.isFinite(s) || d < 0) bad++;
        }
      }
    }
  }
  t.eq(bad, 0, `depthAt / surfaceAt finite and depth >= 0 everywhere from x = -4 to 12 (${samples} samples)`);
  w.setGap(false);
  await tick(5);

  // ---- the pool: shore, gap following
  pool.setLevel(0.25);
  t.ok(pool.shoreX > 0 && pool.shoreX < 0.5, `pool at 0.25 meets the stairs at the second riser (${pool.shoreX})`);
  pool.setLevel(1.2);
  t.near(pool.shoreX, 2.1, 1e-6, 'at 1.2 m it has climbed to the eighth riser');
  w.setPool(1.2);
  t.near(w.shoreX(), pool.shoreX, 1e-9, 'water.shoreX() agrees with pool.shoreX');
  pool.setLevel(4.2);
  t.near(pool.shoreX, STAIR.topX1, 1e-9, 'at 4.2 m the pool is over the top landing (shoreX = topX1)');
  pool.setLevel(3.0);
  w.setGap(true);
  t.ok(pool.gap === true, 'water.setGap(true) reaches the pool built on the same parent');
  t.near(pool.shoreX, GAP.x1, 1e-9, `with the gap open, at 3.0 m the shore is the gap's upper edge (${GAP.x1})`);
  pool.setLevel(STAIRCASE.pool.start);
  w.setPool(pool.level);
  t.ok(pool.shoreX < STAIR.f1x1, 'and at the start level, on the first flight');

  // ---- steady flow, and the gap
  w.setGap(false);
  await tick(0.5);
  const steady = [0.95 + 2, 2.05 + 0.6, 4.6, 7.25, 10.5].map((x) => w.depthAt(x));
  t.ok(steady.every((d) => d > 0.005 && d < 0.08), `steady flow: a few centimetres (${steady.map((d) => d.toFixed(3)).join(', ')})`);
  w.setGap(true);
  t.eq(w.depthAt((GAP.x0 + GAP.x1) / 2), 0, 'with the gap open: no running water over the missing treads');
  t.near(w.depthAt(4.6), steady[2] * GAP_PASS, 1e-6, 'below the gap the flow is thinner (GAP_PASS)');
  t.near(w.depthAt(10.5), steady[4], 1e-9, 'above the gap it is unchanged');
  t.near(w.surfaceAt((GAP.x0 + GAP.x1) / 2), Math.max(pool.level, 0), 1e-9, 'over the gap the surface is the pool in the cavity');
  w.setGap(false);
  w.setFlow(0);
  t.eq(w.depthAt(2.05), 0, 'dry: depthAt = 0');
  w.setFlow(1);

  // ---- a surge travels down and dies
  pool.setLevel(0.25);
  const id = w.surge(1);
  t.ok(Number.isInteger(id) && w.surges.length === 1 && w.surges[0].id === id, 'surge() returns an id and the front is listed');
  t.near(w.surges[0].x, STAIR.topX1, 1e-6, 'a surge enters at the top (x = topX1)');
  await tick(1.0);
  const sx = w.surges[0]?.x;
  t.near(sx, STAIR.topX1 - w.surgeSpeed * 1.0, 0.12, `it travels down at surgeSpeed (x after 1 s: ${sx?.toFixed(2)})`);
  const front = w.depthAt(sx + 0.05);
  t.ok(front > 0.45 && front < 0.95, `depthAt in the front is large (${front.toFixed(2)} m)`);
  t.ok(w.depthAt(sx - 1.2) < 0.08, 'ahead of the front the steady flow');
  t.ok(w.surfaceAt(sx) > stairHeightAt(sx) + 0.4, 'surfaceAt follows the surge');
  await tick(2.6);
  t.eq(w.surges.length, 0, 'it dies at the pool at the foot');
  pool.setLevel(-0.5);
  w.surge(1.5);
  await tick(2.6);
  t.ok(w.surges.length === 1 && w.surges[0].x < 0 && w.surges[0].strength < 1.5, 'with no pool it spreads over the hall floor, weakening');
  await tick(1.0);
  t.eq(w.surges.length, 0, 'and dies across the hall floor');
  for (let i = 0; i < 6; i++) w.surge(1);
  t.ok(w.surges.length <= SURGE_SLOTS, 'at most four surges at once');
  const ids = w.surges.map((s) => s.id);
  t.ok(ids.every((v, i) => i === 0 || v > ids[i - 1]), 'listed oldest first');
  await tick(4);
  // with the gap open a surge goes over the edge and only GAP_PASS runs on below
  pool.setLevel(0.95);
  w.setGap(true);
  w.surge(1, GAP.x1 + 1.0);
  await tick(0.5);
  const sg = w.surges[0];
  t.ok(sg && sg.x < GAP.x1 && sg.strength <= GAP_PASS + 1e-6, `over the gap: what runs on is weak (x ${sg?.x.toFixed(2)}, strength ${sg?.strength.toFixed(2)})`);
  t.ok(w.spray.count > 50, `heavy spray where it goes over (${w.spray.count})`);
  await tick(4);
  t.eq(w.surges.length, 0, 'and it dies');
  w.setGap(false);

  // ---- nothing allocated per frame: arrays stay bounded
  t.ok(w.spray.count <= w.spray.capacity && w.mist.count <= w.mist.capacity, `particles bounded (${w.spray.count}/${w.spray.capacity}, ${w.mist.count}/${w.mist.capacity})`);
  const arr = w.surges;
  w.surge(1);
  await tick(0.2);
  t.ok(w.surges === arr, 'the surges array is reused');

  // ---- update is a no-op for dt <= 0 / NaN
  {
    const snap = () => JSON.stringify([w.surges, w.spray.count, w.mist.count]);
    const before = snap();
    w.update(0, 5);
    w.update(-1, 5);
    w.update(NaN, 5);
    pool.update(NaN, 5);
    t.eq(snap(), before, 'update(0 / negative / NaN) changes nothing');
  }
  w.splash(2, 0.5, 1);
  t.ok(w.spray.count > 10, 'splash() throws spray');

  // ---- budgets
  parent.updateMatrixWorld(true);
  const n = t.count(parent);
  let calls = 0;
  parent.traverse((o) => {
    if (o.isMesh || o.isPoints) calls++;
  });
  t.info(`water + pool: ${n.meshes} meshes, ${n.triangles} triangles, ${calls} draw calls`);
  t.ok(n.triangles <= 16000, `triangle budget (<= 16k), got ${n.triangles}`);
  t.ok(calls <= 6, `draw-call budget (<= 6), got ${calls}`);

  // ---- dispose frees everything
  const geos = new Set();
  const mats = new Set();
  const texs = new Set();
  parent.traverse((o) => {
    if (o.geometry) geos.add(o.geometry);
    if (o.material) for (const m of [].concat(o.material)) mats.add(m);
  });
  for (const m of mats) {
    for (const v of Object.values(m)) if (v && v.isTexture) texs.add(v);
    if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u?.value?.isTexture) texs.add(u.value);
    if (m.userData?.uniforms) for (const u of Object.values(m.userData.uniforms)) if (u?.value?.isTexture) texs.add(u.value);
  }
  for (const v of Object.values(w.tex)) texs.add(v);
  for (const v of Object.values(pool.tex)) texs.add(v);
  const pending = new Set([...geos, ...mats, ...texs]);
  for (const r of pending) r.addEventListener('dispose', () => pending.delete(r));
  t.noThrow(() => {
    w.dispose();
    pool.dispose();
  }, 'dispose');
  t.eq(pending.size, 0, `dispose released every geometry / material / texture (${geos.size} / ${mats.size} / ${texs.size}); left: ${[...pending].map((o) => o.name || o.type).join(', ')}`);
  t.eq(parent.children.length, 0, 'dispose detaches everything');
}
