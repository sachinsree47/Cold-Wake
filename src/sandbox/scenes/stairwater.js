// Sandbox scene for the staircase water alone (world/stair/StairWater.js, StairPool.js) on a plain stand-in
// staircase built from world/stair/layout.js (the real set, GrandStair, is not used: it may be mid-rework). Grey-brown
// boxes for the treads, landings, hall floor and walls, a crimson runner, banister posts and newels, the arches in the
// side walls of the top landing with a dark passage behind each; the second flight stands on its own over a cavity
// down to the hall floor, and its middle treads can be torn out (gap=1). Lit like the real set: the landing
// chandelier's gold spot from high over the half landing (120 cd), the top chandelier's point light (55 cd), a dim warm
// hemisphere fill, and a small white torch spot light that can be moved.
//
//   /sandbox.html?scene=stairwater&view=wide&t=3&freeze=1
//
// Parameters
//   view=<name>      wide steps down shore pool surge gap gapbelow arches (default: orbit camera from the hall)
//   flow=0..1        the steady flow (default 1)
//   pool=<y>         the pool level (default STAIRCASE.pool.start = 0.95)
//   gap=1            tear out the middle of the second flight (STAIRCASE.gap) and show the free fall
//   surge=<k>        a surge of strength k: front=<x> puts its front at x at time t (it is launched 0.8 s earlier
//                    further up, so its spray is in flight); without front it enters at the top at surgeat=<s>
//   every=<s>        a surge every s seconds (strength surge=, default 1)
//   torch=0|1|x,y,z  the torch off / on (default on, in a hand on the half landing) / on at x,y,z
//   aim=x,y,z        where the torch points (default down the first flight)
//   torchI=<cd>      its strength (default 6, as in Part 4 under the chandeliers)
//   splash=x,z,k     a splash at t
//   fog=0            no fog
// api (window.__sandbox): advance(seconds) steps the scene in 1/60 s steps (for frozen sequences), water, pool,
// setPool(y), setGap(on), surge(k, fromX)

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STAIRCASE } from '../../config.js';
import { StairWater } from '../../world/stair/StairWater.js';
import { StairPool } from '../../world/stair/StairPool.js';
import { HZ, SZ, X0, X1, CEIL, RISE, GOING, TREADS, FLATS, STAIR, ARCHES, NEWELS, CHAND, railY, stairSlopeAt } from '../../world/stair/layout.js';
import { GAP, treadMissing } from '../../world/stair/water/common.js';

function box(list, x0, y0, z0, x1, y1, z1) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  list.push(g);
}

function standIn() {
  const stone = [];
  const stoneGap = [];
  const carpet = [];
  const carpetGap = [];
  const wall = [];
  const iron = [];
  const ironGap = [];
  const RUN = 0.8; // half width of the runner
  // the hall floor (on through the cavity under the second flight to the top landing's block)
  box(stone, X0, -0.2, -HZ, X1, 0, HZ);
  // flight 1: solid steps; flight 2: thick slabs over a cavity
  for (const t of TREADS) {
    const gone = treadMissing(t, true);
    const s = gone ? stoneGap : stone;
    const c = gone ? carpetGap : carpet;
    if (t.flight === 1) box(s, t.x0, 0, -HZ, t.x1, t.y, HZ);
    else box(s, t.x0, t.y - 0.42, -HZ, t.x1, t.y, HZ);
    box(c, t.x0 - 0.004, t.y, -RUN, t.x1, t.y + 0.006, RUN);
    box(c, t.x0 - 0.008, t.y - RISE, -RUN, t.x0 - 0.002, t.y, RUN);
    // a baluster on each banister at each tread
    for (const z of [-SZ, SZ]) box(gone ? ironGap : iron, t.x0 + 0.13, t.y, z - 0.022, t.x0 + 0.17, t.y + 0.86 + RISE * 0.5, z + 0.022);
  }
  // the half landing and the top landing: solid blocks
  for (const fl of FLATS) {
    if (fl.name === 'hall') {
      box(carpet, -2.2, 0, -RUN, fl.x1, 0.006, RUN);
      continue;
    }
    box(stone, fl.x0, 0, -HZ, fl.x1, fl.y, HZ);
    box(carpet, fl.x0, fl.y, -RUN, fl.x1, fl.y + 0.006, RUN);
    for (const z of [-SZ, SZ]) for (let x = fl.x0 + 0.15; x < fl.x1; x += 0.3) box(iron, x - 0.02, fl.y, z - 0.022, x + 0.02, fl.y + 1.03, z + 0.022);
  }
  // handrails (in pieces so the ones over the gap can go) and newels
  for (const z of [-SZ, SZ]) {
    for (let x = NEWELS[0]; x < X1 - 0.15; x += 0.3) {
      const x1 = Math.min(x + 0.3, X1 - 0.12);
      const ya = railY(x);
      const yb = railY(x1);
      const g = new THREE.BoxGeometry(Math.hypot(x1 - x, yb - ya), 0.07, 0.09);
      g.rotateZ(Math.atan2(yb - ya, x1 - x));
      g.translate((x + x1) / 2, (ya + yb) / 2, z);
      (x > GAP.x0 - 0.15 && x < GAP.x1 ? ironGap : iron).push(g);
    }
    for (const nx of NEWELS) {
      const base = stairSlopeAt(nx) + (nx > STAIR.f2x1 ? 0 : 0);
      const hb = nx < 0 ? 0 : TREADS.reduce((y, t) => (nx >= t.x0 && nx < t.x1 ? t.y : y), base);
      box(iron, nx - 0.1, Math.min(hb, base), z - 0.1, nx + 0.1, railY(nx) + 0.22, z + 0.1);
    }
  }
  // the side walls with the arches over the top landing, a dark passage behind each
  const sill = STAIR.topY + ARCHES.sill;
  for (const s of [-1, 1]) {
    const z0 = s > 0 ? HZ : -HZ - 0.2;
    const z1 = s > 0 ? HZ + 0.2 : -HZ;
    box(wall, X0, 0, z0, ARCHES.x0, CEIL, z1);
    box(wall, ARCHES.x1, 0, z0, X1, CEIL, z1);
    box(wall, ARCHES.x0, 0, z0, ARCHES.x1, sill, z1);
    box(wall, ARCHES.x0, sill + ARCHES.h, z0, ARCHES.x1, CEIL, z1);
    const p0 = s > 0 ? HZ : -HZ - 1.4;
    const p1 = s > 0 ? HZ + 1.4 : -HZ;
    box(wall, ARCHES.x0 - 0.2, sill + ARCHES.h, p0, ARCHES.x1 + 0.2, sill + ARCHES.h + 0.2, p1);
    box(wall, ARCHES.x0 - 0.2, sill - 0.2, p0, ARCHES.x1 + 0.2, sill, p1);
    box(wall, ARCHES.x0 - 0.2, sill, p0, ARCHES.x0, sill + ARCHES.h, p1);
    box(wall, ARCHES.x1, sill, p0, ARCHES.x1 + 0.2, sill + ARCHES.h, p1);
    box(wall, ARCHES.x0, sill, s > 0 ? HZ + 1.4 : -HZ - 1.6, ARCHES.x1, sill + ARCHES.h, s > 0 ? HZ + 1.6 : -HZ - 1.4);
  }
  // the end walls and the ceiling
  box(wall, X0 - 0.2, 0, -HZ, X0, CEIL, HZ);
  box(wall, X1, 0, -HZ, X1 + 0.2, CEIL, HZ);
  box(wall, X0, CEIL, -HZ, X1, CEIL + 0.2, HZ);
  return { stone, stoneGap, carpet, carpetGap, wall, iron, ironGap };
}

const VIEWS = {
  wide: { pos: [-3.6, 1.7, -1.5], look: [6, 3.0, 0.3], fov: 66 },
  steps: { pos: [2.55, 1.85, -1.75], look: [2.25, 1.3, 0.6], fov: 55 },
  down: { pos: [10.4, 5.75, 0.7], look: [3.5, 2.2, -0.3], fov: 64 },
  shore: { pos: [-0.9, 1.95, -1.3], look: [1.6, 0.95, 0.4], fov: 60 },
  pool: { pos: [-3.7, 1.6, 1.8], look: [3.0, 0.9, -0.7], fov: 64 },
  gap: { pos: [4.0, 3.75, -1.0], look: [7.6, 2.7, 0.4], fov: 66 },
  gapbelow: { pos: [5.75, 1.5, -1.9], look: [7.4, 2.1, 0.6], fov: 72 },
  arches: { pos: [10.0, 5.75, -1.6], look: [10.9, 4.55, 2.6], fov: 70 },
};

export default async function ({ game, DEBUG }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c0806);
  if (DEBUG.flag('fog', true)) scene.fog = new THREE.FogExp2(0x1e140c, 0.028);
  const room = new THREE.Group();
  room.name = 'StairWaterSandbox';
  scene.add(room);

  // ---- the stand-in staircase
  const parts = standIn();
  const mats = {
    stone: new THREE.MeshStandardMaterial({ color: 0x6e5d4b, roughness: 0.85 }),
    carpet: new THREE.MeshStandardMaterial({ color: 0x7c1418, roughness: 0.95 }),
    wall: new THREE.MeshStandardMaterial({ color: 0x47362a, roughness: 0.8 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x3a2e24, roughness: 0.5, metalness: 0.3 }),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.78, 0.45) }),
  };
  const meshes = [];
  const gapMeshes = [];
  const addMerged = (list, mat, name, gap) => {
    if (!list.length) return;
    const g = mergeGeometries(list, false);
    for (const p of list) p.dispose();
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    room.add(m);
    meshes.push(m);
    if (gap) gapMeshes.push(m);
  };
  addMerged(parts.stone, mats.stone, 'stone', false);
  addMerged(parts.stoneGap, mats.stone, 'stoneGap', true);
  addMerged(parts.carpet, mats.carpet, 'carpet', false);
  addMerged(parts.carpetGap, mats.carpet, 'carpetGap', true);
  addMerged(parts.wall, mats.wall, 'wall', false);
  addMerged(parts.iron, mats.iron, 'iron', false);
  addMerged(parts.ironGap, mats.iron, 'ironGap', true);
  // the chandeliers' glowing bodies (the water mirrors them)
  const bulbs = [];
  for (const c of [CHAND.landing, CHAND.top]) {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const g = new THREE.SphereGeometry(0.06, 8, 6);
      g.translate(c.x + Math.cos(a) * 0.75 * c.scale, c.y, c.z + Math.sin(a) * 0.75 * c.scale);
      bulbs.push(g);
    }
  }
  const bulbGeo = mergeGeometries(bulbs, false);
  for (const b of bulbs) b.dispose();
  const bulbMesh = new THREE.Mesh(bulbGeo, mats.glow);
  room.add(bulbMesh);

  // ---- lights, as the real set
  const GOLD = new THREE.Color(1.0, 0.72, 0.4);
  const hemi = new THREE.HemisphereLight(0xffd8a0, 0x3a2414, 0.58);
  hemi.name = 'Chandeliers:ambient';
  room.add(hemi);
  const spot = new THREE.SpotLight(GOLD, 120, 0, 1.3, 0.65, 2);
  spot.name = 'Chandeliers:landingSpot';
  spot.position.set(4.6, 7.0, 0);
  spot.target.position.set(4.0, 0, 0);
  spot.castShadow = DEBUG.flag('shadows', true);
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.camera.near = 0.4;
  spot.shadow.camera.far = 16;
  spot.shadow.bias = -0.0012;
  spot.shadow.normalBias = 0.04;
  room.add(spot, spot.target);
  const point = new THREE.PointLight(GOLD, 55, 0, 2);
  point.name = 'Chandeliers:topLight';
  point.position.set(CHAND.top.x, CHAND.top.y, CHAND.top.z);
  room.add(point);
  const torchArg = DEBUG.str('torch', '1');
  const torchPos = DEBUG.vec('torch') || [4.2, STAIR.landY + 1.25, -0.5];
  const torchAim = DEBUG.vec('aim') || [1.0, 0.9, 0.2];
  const torch = new THREE.SpotLight(0xffe8c0, torchArg === '0' ? 0 : DEBUG.num('torchI', 6), 13, 0.44, 0.55, 1.5);
  torch.name = 'Torch';
  torch.position.fromArray(torchPos);
  torch.target.position.fromArray(torchAim);
  room.add(torch, torch.target);

  // ---- the water
  const pool = new StairPool(room);
  const water = new StairWater(room);
  const setGap = (on) => {
    water.setGap(on);
    for (const m of gapMeshes) m.visible = !on;
  };
  water.setFlow(DEBUG.num('flow', 1));
  pool.setLevel(DEBUG.num('pool', STAIRCASE.pool.start));
  setGap(DEBUG.flag('gap', false));
  water.setPool(pool.level);

  // ---- events
  const T = DEBUG.t;
  const pending = [];
  if (DEBUG.params.has('surge')) {
    const s = DEBUG.num('surge', 1);
    if (DEBUG.params.has('front')) {
      const lead = Math.min(0.8, T);
      pending.push({ at: T - lead, fn: () => water.surge(s, DEBUG.num('front', 6) + lead * water.surgeSpeed) });
    } else pending.push({ at: DEBUG.num('surgeat', 0), fn: () => water.surge(s) });
  }
  if (DEBUG.params.has('splash')) {
    const p = (DEBUG.str('splash') || '').split(',').map(parseFloat);
    if (p.length >= 2 && p.every(Number.isFinite)) pending.push({ at: Math.max(0, T - 0.15), fn: () => water.splash(p[0], p[1], p[2] ?? 1) });
  }
  const every = DEBUG.num('every', 0);
  let nextSurge = every > 0 ? 0.5 : Infinity;

  // ---- camera
  const viewName = DEBUG.str('view', '');
  let view = VIEWS[viewName] ? { ...VIEWS[viewName] } : null;
  if (viewName === 'surge') {
    const fx = DEBUG.num('front', 6);
    const cx = Math.max(X0 + 0.4, fx - 3.4);
    view = { pos: [cx, Math.max(stairSlopeAt(cx), pool.level) + 1.75, -1.65], look: [fx + 0.6, stairSlopeAt(fx) + 0.35, 0.5], fov: 64 };
  }
  if (viewName === 'gapbelow') view.pos[1] = Math.max(pool.level, 0) + 0.75;
  let camera;
  if (view) {
    camera = game.makeCamera(view.fov, 0.05, 200);
    camera.position.fromArray(view.pos);
    camera.lookAt(new THREE.Vector3(...view.look));
  }
  game.setBloom({ strength: 0.5, radius: 0.6, threshold: 0.8 });

  let t = 0;
  const step = (dt, time) => {
    t = time;
    for (const p of pending) {
      if (!p.done && time >= p.at) {
        p.done = true;
        p.fn();
      }
    }
    if (time >= nextSurge) {
      water.surge(DEBUG.num('surge', 1));
      nextSurge = time + every;
    }
    water.setPool(pool.level);
    pool.setFlow(water.flow);
    water.update(dt, time);
    pool.update(dt, time);
  };

  return {
    scene,
    camera,
    view: { position: [-3.6, 2.0, -1.6], target: [4, 2.4, 0], fov: 66 },
    update(dt, time) {
      if (dt > 0) step(dt, time);
    },
    dispose() {
      water.dispose();
      pool.dispose();
      for (const m of meshes) m.geometry.dispose();
      bulbGeo.dispose();
      for (const m of Object.values(mats)) m.dispose();
    },
    api: {
      water,
      pool,
      scene,
      setGap,
      setPool: (y) => pool.setLevel(y),
      surge: (k, x) => water.surge(k, x),
      advance(seconds) {
        const n = Math.round(seconds * 60);
        for (let i = 0; i < n; i++) step(1 / 60, t + 1 / 60);
        return n;
      },
    },
  };
}
