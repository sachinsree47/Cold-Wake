// Contract tests for world/ship/ShipExterior.js

import { ShipExterior } from '../../src/world/ship/ShipExterior.js';
import { SHIP } from '../../src/config.js';
import { simulate, finite } from './_util.mjs';

export default async function (t) {
  const { THREE } = t;
  const game = t.game();
  const scene = new THREE.Scene();
  const ship = t.noThrow(() => new ShipExterior(game), 'construct ShipExterior');
  if (!ship) return;
  scene.add(ship.group);
  t.ok(ship.group && ship.group.isObject3D, 'group is an Object3D');

  const A = ship.anchors || {};
  const names = [
    'bowTip', 'forecastle', 'crowsNest', 'bell', 'bridge', 'promenadeFwd', 'promenadeAft', 'railSpots', 'boatDeck',
    'impactPoint', 'heroPorthole', 'stern',
  ];
  for (let i = 1; i <= SHIP.funnels; i++) names.push(`funnel${i}`);
  for (const n of names) t.ok(A[n] && A[n].isObject3D, `anchor "${n}" exists`);

  const pos = (n) => {
    ship.group.updateMatrixWorld(true);
    return A[n] ? ship.group.worldToLocal(A[n].getWorldPosition(new THREE.Vector3())) : new THREE.Vector3(NaN, NaN, NaN);
  };
  const near3 = (n, c, eps) => {
    const p = pos(n);
    t.ok(finite(p) && Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) <= eps, `${n} is at its config position (got ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`);
  };
  near3('impactPoint', SHIP.impactPoint, 1.5);
  near3('heroPorthole', SHIP.heroPorthole, 1.5);
  near3('crowsNest', SHIP.crowsNest, 1.5);

  t.ok(pos('bowTip').x > SHIP.length / 2 - 8 && pos('bowTip').x < SHIP.length / 2 + 4, 'bowTip is at the forward end');
  t.ok(pos('stern').x < -SHIP.length / 2 + 8 && pos('stern').x > -SHIP.length / 2 - 4, 'stern is at the aft end');
  const pf = pos('promenadeFwd');
  const pa = pos('promenadeAft');
  t.ok(Math.abs(pf.y - SHIP.deckY.promenade) < 0.6 && Math.abs(pa.y - SHIP.deckY.promenade) < 0.6, 'promenade walkway is at promenade deck height');
  t.ok(pf.z > 2 && pa.z > 2 && Math.abs(pf.z - pa.z) < 0.5, 'promenade walkway is a fore-aft line on the starboard side');
  t.ok(pf.x - pa.x >= 40, `promenade walkway is long enough for strolling (${(pf.x - pa.x).toFixed(0)} m)`);
  t.ok(pf.z < SHIP.beam / 2, 'promenade walkway is inboard of the hull side');
  const rail = A.railSpots;
  t.ok(rail && rail.children.length >= 4, 'railSpots has at least 4 standing spots');
  for (const s of rail?.children || []) {
    const w = ship.group.worldToLocal(s.getWorldPosition(new THREE.Vector3()));
    t.ok(Math.abs(w.y - SHIP.deckY.promenade) < 0.6 && w.z > pf.z - 0.2, 'rail spot is on the promenade at the outboard side');
    const dir = s.getWorldDirection(new THREE.Vector3());
    t.ok(dir.z > 0.7, 'rail spot faces out to sea (+Z)');
  }
  let prevX = Infinity;
  for (let i = 1; i <= SHIP.funnels; i++) {
    const f = pos(`funnel${i}`);
    t.ok(Math.abs(f.y - SHIP.funnelTopY) < 4 && Math.abs(f.z) < 1, `funnel${i} top is on the centreline near funnelTopY`);
    t.ok(f.x < prevX, `funnel${i} is aft of the previous one`);
    prevX = f.x;
  }
  t.ok(pos('bridge').x > 20 && pos('bridge').y >= SHIP.deckY.boat - 1, 'bridge is forward, on or above the boat deck');
  t.ok(pos('forecastle').x > SHIP.length / 2 - 40, 'forecastle spot is near the bow');
  t.ok(pos('boatDeck').y >= SHIP.deckY.boat - 0.6, 'boatDeck spot is on the boat deck');

  // overall proportions
  const box = t.bounds(ship.group);
  const len = box.max.x - box.min.x;
  const beam = box.max.z - box.min.z;
  t.ok(len > SHIP.length * 0.92 && len < SHIP.length * 1.12, `overall length about ${SHIP.length} m (got ${len.toFixed(0)})`);
  t.ok(beam > SHIP.beam * 0.85 && beam < SHIP.beam * 1.5, `overall beam about ${SHIP.beam} m (got ${beam.toFixed(1)})`);
  t.ok(box.max.y >= SHIP.funnelTopY - 2, 'funnels / masts reach their height');
  t.ok(box.min.y <= -3, 'hull continues below the waterline (so the ship can pitch and list without showing a bottom edge)');
  t.ok(Math.abs((box.min.z + box.max.z) / 2) < 2.5, 'ship is centred on its centreline');

  t.noThrow(() => {
    ship.setLights(0);
    ship.setLights(1);
    ship.setFlicker(0.7);
    ship.setSpeed(1);
  }, 'setLights / setFlicker / setSpeed');
  await simulate(4, (dt, time) => ship.update(dt, time));
  ship.setSpeed(0);
  ship.setFlicker(0);
  await simulate(2, (dt, time) => ship.update(dt, time));

  const n = t.count(ship.group);
  t.info(`ship: ${n.meshes} meshes, ${n.triangles} triangles`);
  t.ok(n.triangles <= 160000, `ship triangle budget (<= 160k), got ${n.triangles}`);
  t.ok(n.meshes <= 260, `ship draw-call budget (<= 260 meshes), got ${n.meshes}`);
  t.noThrow(() => ship.dispose(), 'dispose');
}
