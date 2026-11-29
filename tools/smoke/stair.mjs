// Contract tests for world/stair/GrandStair.js (Part 4's set, "The Waterfall", second version: the flooded hall, the
// floaters, the second flight that breaks, the swinging chandelier, the vista, the passage beyond the A deck doors).

import { GrandStair } from '../../src/world/stair/GrandStair.js';
import { STAIR, stairHeightAt, stepAt } from '../../src/world/stair/profile.js';
import { GAP, railY } from '../../src/world/stair/layout.js';
import { STAIRCASE, HERO } from '../../src/config.js';
import { walk, isFree, pathExists, simulate } from './_util.mjs';

export default async function (t) {
  const { THREE } = t;
  const game = t.game();
  const stair = t.noThrow(() => new GrandStair(game), 'construct GrandStair');
  if (!stair) return;
  const S = STAIRCASE;
  const r = HERO?.radius ?? 0.28;
  const col = stair.collision;
  const tick = (s) => simulate(s, (dt, time) => stair.update(dt, time));
  const fn = (o, names, what) => {
    for (const n of names) t.ok(o && typeof o[n] === 'function', `${what}.${n}() exists`);
  };
  const DEG = Math.PI / 180;

  // ---- contract members
  t.ok(stair.group?.isObject3D, 'group is an Object3D');
  t.ok(col && typeof col.resolveCircle === 'function', 'collision is a CollisionWorld');
  fn(stair, ['update', 'dispose', 'makeDebris', 'disposeDebris', 'railY'], 'stair');
  const w = stair.water;
  fn(w, ['setFlow', 'surge', 'depthAt', 'splash'], 'water');
  t.ok(typeof w.flow === 'number' && Array.isArray(w.surges) && typeof w.surgeSpeed === 'number', 'water.flow / surges / surgeSpeed');
  fn(stair.pool, ['setLevel'], 'pool');
  t.near(stair.pool.level, S.pool.start, 1e-9, `the pool starts at STAIRCASE.pool.start (${S.pool.start})`);
  const fl = stair.floaters;
  fn(fl, ['setLevel', 'push', 'update'], 'floaters');
  t.ok(Array.isArray(fl.items) && fl.current && typeof fl.current.x === 'number', 'floaters.items, floaters.current');
  const f2 = stair.flight2;
  fn(f2, ['break', 'setBroken'], 'flight2');
  t.ok(f2.broken === false && f2.gap && ['x0', 'x1', 'yNear', 'yFar'].every((k) => Number.isFinite(f2.gap[k])), 'flight2.broken false, flight2.gap { x0, x1, yNear, yFar }');
  t.near(f2.gap.x0, STAIR.f2x0 + S.gap.from * STAIR.going, 1e-9, 'gap.x0 is the riser of tread gap.from');
  t.near(f2.gap.x1, STAIR.f2x0 + S.gap.to * STAIR.going, 1e-9, 'gap.x1 is the riser of tread gap.to');
  t.near(f2.gap.yNear, stairHeightAt(f2.gap.x0 - 0.01), 1e-9, 'gap.yNear is the top of the last tread below the hole');
  t.near(f2.gap.yFar, stairHeightAt(f2.gap.x1 + 0.01), 1e-9, 'gap.yFar is the top of the first tread above it');
  const ch = stair.chandeliers;
  fn(ch, ['setPower', 'setFlicker', 'swing'], 'chandeliers');
  const sw = ch.swinger;
  t.ok(sw && ch.top === sw, 'chandeliers.swinger (= top)');
  fn(sw, ['drive', 'setAngle', 'slip', 'fall'], 'swinger');
  t.ok(sw.grip?.isObject3D && sw.fallen === false && typeof sw.angle === 'number', 'swinger.grip, fallen false, angle');
  t.ok(sw.pivot && Math.abs(sw.pivot.x - S.swing.x) < 1e-9 && Math.abs(sw.pivot.y - S.ceiling) < 1e-9 && sw.pivot.z === 0, 'swinger pivot at the ceiling over swing.x');
  t.near(sw.length, S.swing.length, 1e-9, 'swinger.length = swing.length');
  t.ok(ch.top.warn === undefined && ch.top.drop === undefined && ch.top.zone === undefined, 'the old top.warn / drop / zone are gone');
  t.eq(col.getByTag('wreck').length, 0, "no 'wreck' collider");
  t.ok(ch.landing?.light?.castShadow !== undefined, 'chandeliers.landing kept');
  fn(stair.vista, ['rocket'], 'vista');
  fn(stair.exit, ['setOpen'], 'exit');
  t.ok(stair.exit.group?.isObject3D && stair.exit.open === 0, 'exit.group, exit.open = 0');
  fn(stair.passage, ['setSparks'], 'passage');
  t.ok(stair.passage.light?.isPointLight, 'passage.light is a PointLight');
  t.ok(stair.dome?.hole && ['x', 'y', 'z'].every((k) => Number.isFinite(stair.dome.hole[k])) && stair.dome.hole.y > S.ceiling, `dome.hole above the ceiling (${JSON.stringify(stair.dome.hole)})`);
  t.ok(Array.isArray(stair.rails) && stair.rails.length === 2 && stair.rails.every((rl) => Math.abs(Math.abs(rl.z) - S.stairHalfZ) < 1e-6 && rl.x0 < STAIR.f1x0 + 0.01 && rl.x1 > STAIR.topX1 - 0.3), 'rails: two handrail lines at |z| = stairHalfZ from the foot to the doors');
  t.ok(stair.atmosphere?.fog && typeof stair.atmosphere.background === 'number', 'atmosphere');
  // no fire or smoke left beyond the doors
  let orange = 0;
  stair.group.traverse((o) => {
    if (/fire|smoke/i.test(o.name)) orange++;
    if (o.isLight && o.color && o.color.r > 0.9 && o.color.g < 0.6 && o.color.b < 0.3) orange++;
  });
  t.eq(orange, 0, 'no fire light, fire wall or smoke anywhere');

  // ---- anchors
  const want = { start: -2.5, foot: -0.4, landing: 4.6, swingStand: f2.gap.x0 - 0.25, swingLand: S.swing.landX, top: 9.9, exitStand: 11.2 };
  for (const [name, x] of Object.entries(want)) {
    const o = stair.anchors[name];
    t.ok(o?.isObject3D && o.parent === stair.group, `anchor "${name}" is a child of group`);
    if (!o) continue;
    if (!S.anchors?.[name]) t.near(o.position.x, x, 1e-6, `${name}.x`);
    t.near(o.position.y, stairHeightAt(o.position.x), 1e-6, `${name} stands on the walking surface`);
    t.near(o.rotation.y, Math.PI / 2, 1e-6, `${name} faces the bow`);
    t.ok(isFree(col, o.position.x, o.position.z, r), `${name} is on free floor (flight whole)`);
  }
  {
    const v = stair.anchors.vistaStand;
    t.ok(v && Math.abs(v.position.y - STAIR.topY) < 1e-6 && v.position.x > STAIR.f2x1 && Math.abs(v.rotation.y) < 1e-6 && v.position.z > 0.5, 'vistaStand on the top landing, facing the starboard arch (+Z)');
    t.ok(v && isFree(col, v.position.x, v.position.z, r), 'vistaStand is on free floor');
    const c = stair.anchors.catchRail;
    const cx = STAIR.f1x0 + ((STAIR.f1x1 - STAIR.f1x0) * 2) / 3;
    t.ok(c && Math.abs(c.position.x - cx) < 1e-6 && Math.abs(c.position.y - railY(cx)) < 1e-6 && Math.abs(c.position.z - S.stairHalfZ) < 1e-6, 'catchRail on the starboard handrail two thirds up the first flight');
    const sl = stair.anchors.swingLand;
    t.ok(sl && sl.position.x > STAIR.f2x1, 'swingLand is on the top landing');
    const sx = stair.anchors.start.position.x;
    t.ok(sx > STAIR.hallX0 + 1.3 && sx < STAIR.hallX0 + 1.8, 'start is 1.3 to 1.8 m in from the lobby doors (room for the chase camera behind)');
  }

  // ---- the geometry matches profile.js: tread tops, landings, the hall floor (the gap's pieces included, whole)
  stair.group.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const walkable = [...stair.staticMeshes, ...f2.meshes].filter((m) => /:(wood|runner|floor)$/.test(m.name));
  const solids = [...stair.staticMeshes, ...f2.meshes].filter((m) => !/:(ceiling|glass|lobby)$/.test(m.name));
  const xs = [];
  for (let x = STAIR.hallX0 + 0.2; x < STAIR.topX1 - 0.15; x += 0.037) {
    const st = stepAt(x);
    if (st.flight && (x - st.x0 < 0.05 || st.x1 - x < 0.025)) continue;
    if (Math.abs(x - STAIR.f1x0) < 0.025 || Math.abs(x - STAIR.f2x0) < 0.025) continue;
    xs.push(x);
  }
  let worst = 0;
  let worstAt = null;
  let blocked = 0;
  for (const x of xs) {
    for (const z of [0, 0.7, -1.5, 2.2]) {
      ray.set(new THREE.Vector3(x, stairHeightAt(x) + 0.6, z), down);
      ray.far = 2;
      const hit = ray.intersectObjects(walkable, false)[0];
      const err = hit ? Math.abs(hit.point.y - stairHeightAt(x)) : 9;
      if (err > worst) {
        worst = err;
        worstAt = [x, z];
      }
    }
    for (const z of x < STAIR.f1x0 - 0.2 ? [-0.9, 0, 0.9] : [-1.2, 0, 1.2]) {
      ray.set(new THREE.Vector3(x, stairHeightAt(x) + 2.1, z), down);
      ray.far = 2.1 - 0.02;
      const any = ray.intersectObjects(solids, false)[0];
      if (any && any.point.y > stairHeightAt(x) + 0.02) blocked++;
    }
  }
  t.ok(worst <= 0.012, `tread tops, landings and floor are at stairHeightAt(x) within 12 mm (worst ${(worst * 1000).toFixed(1)} mm at x=${worstAt?.[0].toFixed(2)}, z=${worstAt?.[1]})`);
  t.eq(blocked, 0, 'nothing of the set stands in the way up between the banisters below head height');
  let risers = 0;
  for (let i = 0; i < 24; i++) {
    const st = i < 12 ? STAIR.f1x0 + i * STAIR.going : STAIR.f2x0 + (i - 12) * STAIR.going;
    const y = stairHeightAt(st + 1e-6) - STAIR.rise / 2;
    ray.set(new THREE.Vector3(st - 0.2, y, 0.9), new THREE.Vector3(1, 0, 0));
    ray.far = 0.4;
    const hit = ray.intersectObjects(walkable, false)[0];
    if (hit && Math.abs(hit.point.x - st) < 0.012) risers++;
  }
  t.eq(risers, 24, 'a riser face at each of the 24 nosings (whole)');

  // ---- colliders
  const start = stair.anchors.start.position;
  const exitStand = stair.anchors.exitStand.position;
  const bounds = { minX: STAIR.hallX0, maxX: STAIR.topX1 + 2, minZ: -S.halfZ, maxZ: S.halfZ };
  t.ok(pathExists(col, start, exitStand, bounds, r, 0.08), 'a walking path from the start to exitStand (flight whole)');
  const fwd = walk(col, exitStand, { x: 1, z: 0 }, 3, r);
  t.ok(fwd.x < STAIR.topX1 - 0.05, `the shut A deck doors stop the hero (x=${fwd.x.toFixed(2)})`);
  stair.exit.setOpen(0.85);
  t.ok(!col.getByTag('exit')[0].enabled, 'exit stops blocking at open 0.85');
  const thru = walk(col, exitStand, { x: 1, z: 0 }, 2.5, r);
  t.ok(thru.x > STAIR.topX1 + 0.4, `with the doors open the hero walks through (x=${thru.x.toFixed(2)})`);
  stair.exit.setOpen(0);
  const backwall = walk(col, start, { x: -1, z: 0 }, 3, r);
  t.ok(backwall.x > STAIR.hallX0 - 0.05, `the dark doorway to the lobby is not walked into (x=${backwall.x.toFixed(2)})`);
  t.ok(col.getByTag('lobbyDoors').length === 1 && col.getByTag('prop').length >= 3, "'lobbyDoors' across the doorway, the burst leaves and the palm as 'prop'");
  {
    // the doorway from the lobby is 2.7 m clear: nothing of the set in it below that (the boy rides through at ~2.3 m)
    const solidsD = stair.staticMeshes.filter((m) => !/:(lobby)$/.test(m.name));
    let low = 9;
    for (const z of [-0.6, -0.3, 0, 0.3, 0.6]) {
      for (const x of [STAIR.hallX0 - 0.2, STAIR.hallX0 - 0.1, STAIR.hallX0 + 0.05]) {
        ray.set(new THREE.Vector3(x, 0.3, z), new THREE.Vector3(0, 1, 0));
        ray.far = 4;
        const hit = ray.intersectObjects(solidsD, false)[0];
        if (hit) low = Math.min(low, hit.point.y);
      }
    }
    t.ok(low >= 2.69, `the lobby doorway is 2.7 m clear (lowest thing over it at ${low.toFixed(2)} m)`);
  }
  let contained = true;
  for (let x = 0.1; x < STAIR.topX1 - 0.4; x += 0.25) {
    for (const dz of [1, -1]) {
      const e = walk(col, { x, z: 0 }, { x: 0, z: dz }, 3, r);
      if (Math.abs(e.z) > S.stairHalfZ - r + 0.01) contained = false;
    }
  }
  t.ok(contained, 'the banisters stop the hero at |z| < stairHalfZ - radius from the foot to the doors');
  const bans = col.getByTag('banister');
  t.ok(bans.length === 2 && bans.every((b) => b.min.y <= -1 && b.max.y >= 10 && b.min.x <= STAIR.f1x0 - 0.1 && b.max.x >= STAIR.topX1), 'two banister colliders, y -1 .. 10, foot to bow wall');
  let under = 0;
  for (let x = STAIR.hallX0 + 0.1; x < STAIR.topX1; x += 0.15) {
    const y = stairHeightAt(x);
    const d = col.raycast({ x, y: y + 1, z: 0.3 }, { x: 0, y: -1, z: 0 }, 3, (b) => b.tag === 'stairs' && !b.blocksPlayer && b.enabled !== false);
    if (Math.abs(d - 1) < 1e-6) under++;
  }
  const nUnder = Math.ceil((STAIR.topX1 - STAIR.hallX0 - 0.1) / 0.15);
  t.ok(under >= nUnder - 1, `camera-only boxes under the whole walking surface (${under}/${nUnder})`);
  t.ok(col.getByTag('stairs').every((b) => !b.blocksPlayer && b.blocksCamera), 'stairs boxes are camera-only');

  // ---- the gap: whole, broken, back
  const gapBox = col.getByTag('gap');
  t.ok(gapBox.length === 1 && !gapBox[0].enabled, "one 'gap' collider, off while the flight is whole");
  const gb = gapBox[0];
  t.ok(Math.abs(gb.min.x - (f2.gap.x0 - 0.1)) < 1e-9 && Math.abs(gb.max.x - (f2.gap.x1 + 0.1)) < 1e-9 && gb.min.z <= -S.halfZ && gb.max.z >= S.halfZ, 'it spans the hole wall to wall, x0 - 0.1 .. x1 + 0.1');
  let gapCalls = [];
  w.setGap = (on) => gapCalls.push(on);
  const secs = f2.break();
  t.ok(secs > 0.5 && secs < 1.2 && f2.broken, `break() returns about 0.8 s (${secs}) and broken is true`);
  t.ok(gb.enabled, 'the gap collider is on at once');
  t.eq(JSON.stringify(gapCalls), '[true]', 'break() called water.setGap(true)');
  t.eq(f2.break(), 0, 'break() again: 0, nothing happens');
  const walkUp = walk(col, { x: f2.gap.x0 - 0.8, z: 0 }, { x: 1, z: 0 }, 3, r);
  t.ok(walkUp.x < f2.gap.x0 - 0.1 - r + 0.02, `walking up the flight stops at the hole (x=${walkUp.x.toFixed(2)})`);
  const walkDown = walk(col, { x: f2.gap.x1 + 0.8, z: 0 }, { x: -1, z: 0 }, 3, r);
  t.ok(walkDown.x > f2.gap.x1 + 0.1 + r - 0.02, `and coming down from above (x=${walkDown.x.toFixed(2)})`);
  t.ok(!pathExists(col, start, exitStand, bounds, r, 0.08), 'no walking path past the hole');
  const fxBreak = () => f2.fx.count;
  await tick(0.3);
  t.ok(fxBreak() > 10, `splinters and dust (${fxBreak()})`);
  await tick(2.0);
  // no piece left in the hole's volume above the water / lip line, none outside the walls
  let worstPiece = -9;
  let outside = 0;
  for (const p of f2.pieces) {
    if (p.stay) continue;
    const cy = p.c.y + p.off.y;
    worstPiece = Math.max(worstPiece, cy - Math.max(stair.pool.level + 0.15, 0.5));
    if (Math.abs(p.c.z + p.off.z) > S.halfZ) outside++;
  }
  t.ok(worstPiece <= 0, `the pieces have come down into the cavity (highest ${worstPiece.toFixed(2)} m over the water)`);
  t.eq(outside, 0, 'no piece outside the walls');
  gapCalls = [];
  f2.setBroken(false);
  t.ok(!f2.broken && !gb.enabled && JSON.stringify(gapCalls) === '[false]', 'setBroken(false): whole again, collider off, water.setGap(false)');
  {
    stair.group.updateMatrixWorld(true);
    let back = 0;
    for (let x = f2.gap.x0 + 0.1; x < f2.gap.x1; x += 0.3) {
      ray.set(new THREE.Vector3(x, stairHeightAt(x) + 0.6, 0.3), down);
      ray.far = 2;
      const hit = ray.intersectObjects(walkable, false)[0];
      if (hit && Math.abs(hit.point.y - stairHeightAt(x)) < 0.012) back++;
    }
    t.eq(back, S.gap.to - S.gap.from, 'every tread of the gap back in place');
  }
  f2.setBroken(true);
  t.ok(f2.broken && gb.enabled && gapCalls[gapCalls.length - 1] === true, 'setBroken(true): at once');
  t.ok(isFree(col, f2.gap.x0 - 0.1 - r - 0.01, 0, r), 'the near lip in front of the hole is free floor');
  f2.setBroken(false);
  delete w.setGap;

  // ---- floaters
  t.ok(fl.items.length === 6, `six floaters (${fl.items.map((f) => f.kind).join(', ')})`);
  const kinds = fl.items.map((f) => f.kind).sort().join(',');
  t.eq(kinds, 'chair,chair,hat,palm,table,trunk', 'two chairs, the palm, a trunk, a table, a hat');
  t.ok(fl.items.every((f) => f.object?.isObject3D && f.radius > 0.1 && f.radius < 0.9 && Number.isFinite(f.x) && Number.isFinite(f.z)), 'each has an object, a radius, x and z');
  t.ok(fl.items.every((f) => f.x < 0.2 && f.x > STAIR.hallX0), 'they start in the hall');
  t.ok(fl.overlaps() < 1e-6, 'no two overlap at the start');
  t.noThrow(() => {
    fl.setLevel(NaN);
    fl.push(NaN, 0, 0.3, 1, 0);
    fl.push(0, 0, 0.3, Infinity, 0);
  }, 'floater setters survive odd input');
  t.eq(fl.push(NaN, 0, 0.3, 1, 0), 0, 'push with NaN touches nothing');
  fl.setLevel(99);
  t.ok(fl.level <= STAIR.topY + 0.5, 'setLevel clamps');
  fl.setLevel(S.pool.start);
  // a hero wading straight up the hall through them
  const trunk = fl.items.find((f) => f.kind === 'trunk');
  const tz = trunk.z;
  const touched = fl.push(trunk.x - trunk.radius - 0.2, tz, 0.3, 1.2, 0);
  t.ok(touched >= 1, `push touches the trunk (${touched})`);
  t.ok(trunk.vx > 0.5, `and gives it the body's speed along the line (vx ${trunk.vx.toFixed(2)})`);
  let worstOverlap = 0;
  let worstObstacle = 0;
  const posts = [];
  for (const s of [-1, 1]) for (const nx of [STAIR.f1x0 - 0.12]) posts.push([nx, s * S.stairHalfZ]);
  for (let k = 0; k < 220; k++) {
    // a body sweeping back and forth through the hall
    const x = -3.4 + ((k * 0.03) % 3.4);
    const z = Math.sin(k * 0.21) * 1.8;
    fl.push(x, z, 0.3, 1.0, Math.cos(k * 0.21) * 0.4);
    stair.update(1 / 60, k / 60);
    worstOverlap = Math.max(worstOverlap, fl.overlaps());
    for (const f of fl.items) {
      for (const [px, pz] of posts) worstObstacle = Math.max(worstObstacle, f.radius + 0.17 - Math.hypot(f.x - px, f.z - pz));
      worstObstacle = Math.max(worstObstacle, Math.abs(f.z) + f.radius - S.halfZ, STAIR.hallX0 + f.radius - f.x);
    }
  }
  t.ok(worstOverlap < 0.02, `floaters never overlap after pushes (worst ${(worstOverlap * 100).toFixed(1)} cm)`);
  t.ok(worstObstacle < 0.02, `nor go into the newel posts, the walls (worst ${(worstObstacle * 100).toFixed(1)} cm)`);
  // a current carries them, the dry treads stop them
  fl.current.x = 1.5;
  await tick(6);
  const shore = (y) => {
    for (let x = 0; x < STAIR.topX1; x += 0.01) if (stairHeightAt(x) > y) return x;
    return STAIR.topX1;
  };
  t.ok(fl.items.every((f) => f.x + f.radius <= shore(fl.level - f.draft) + 0.02), 'a current toward the stairs beaches them, never on a tread higher than their draught');
  t.ok(fl.overlaps() < 0.02, 'still apart, crowded at the foot of the stairs');
  fl.current.x = 0;
  // they ride the surface
  stair.pool.setLevel(3.0);
  await tick(0.2);
  t.ok(fl.items.every((f) => Math.abs(f.object.position.y - 3.0) < 0.06 || f.object.position.y > 3.0), 'they ride the water at its level');
  stair.pool.setLevel(S.pool.start);

  // ---- the swinger
  t.noThrow(() => {
    sw.setAngle(NaN);
    sw.slip(NaN);
    sw.drive(true);
    sw.setAngle(99);
  }, 'swinger setters survive odd input');
  await tick(0.05);
  t.ok(sw.angle <= 1.2 && sw.angle > 1.0, `setAngle clamps (${sw.angle.toFixed(3)})`);
  const gp = new THREE.Vector3();
  const pivot = new THREE.Vector3(sw.pivot.x, sw.pivot.y, sw.pivot.z);
  for (const deg of [S.swing.catchDeg, 0, S.swing.landDeg]) {
    sw.setAngle(deg * DEG);
    await tick(0.05);
    stair.group.updateMatrixWorld(true);
    sw.grip.getWorldPosition(gp);
    stair.group.worldToLocal(gp);
    t.near(gp.distanceTo(pivot), S.swing.length, 0.02, `at ${deg} deg the grip is swing.length from the pivot`);
    t.near(Math.atan2(gp.x - pivot.x, pivot.y - gp.y) / DEG, deg, 0.5, `and at ${deg} deg toward the bow`);
    // nothing of it through the ceiling, the walls, the stairs
    const box = new THREE.Box3();
    const tmp = new THREE.Box3();
    sw.group.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.computeBoundingBox();
      tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
      box.union(tmp);
    });
    const inv = new THREE.Matrix4().copy(stair.group.matrixWorld).invert();
    box.applyMatrix4(inv);
    let worstStairs = 9;
    for (let x = box.min.x; x <= box.max.x; x += 0.05) worstStairs = Math.min(worstStairs, box.min.y - stairHeightAt(x));
    t.ok(box.max.y <= S.ceiling - 0.01 && box.min.z >= -S.halfZ && box.max.z <= S.halfZ && worstStairs > 0.3, `at ${deg} deg it is clear of the ceiling, walls and stairs (top ${box.max.y.toFixed(2)}, z ${box.min.z.toFixed(2)}..${box.max.z.toFixed(2)}, ${worstStairs.toFixed(2)} m over the treads)`);
  }
  sw.setAngle(0);
  await tick(0.1);
  sw.grip.getWorldPosition(gp);
  stair.group.worldToLocal(gp);
  t.near(gp.y, S.ceiling - S.swing.length, 0.03, `at rest the ring is at about y ${(S.ceiling - S.swing.length).toFixed(2)}`);
  sw.setAngle(S.swing.landDeg * DEG);
  await tick(0.2);
  sw.drive(false);
  await tick(0.5);
  t.ok(sw.angle < S.swing.landDeg * DEG - 0.05, 'released, it swings back by itself');
  await tick(12);
  t.ok(Math.abs(sw.angle) < 10 * DEG, `and settles into a sway of a few degrees (${(sw.angle / DEG).toFixed(1)})`);
  const fx0 = ch.fx.count;
  sw.slip(1);
  t.ok(ch.fx.count > fx0 + 5, 'slip(): plaster falls from the rose');
  await tick(0.1);
  t.ok(sw.group.position.y < -0.01, 'slip(): it jerks down');
  await tick(1.5);
  t.ok(Math.abs(sw.group.position.y) < 0.01, 'and springs back');
  t.ok(sw.light.isPointLight && sw.light.intensity > 0, 'its light is a PointLight, burning');
  ch.swing(2);
  t.noThrow(() => {
    ch.setPower(NaN);
    ch.setPower(3);
    ch.setFlicker(NaN);
    ch.setFlicker(-1);
    ch.swing(NaN);
  }, 'chandelier setters survive odd input');
  t.ok(ch.power === 1 && ch.flicker === 0, 'setPower / setFlicker clamp, NaN ignored');
  // the fall, through the hole
  f2.setBroken(true);
  sw.setAngle(0);
  const fallS = sw.fall();
  t.ok(fallS > 0.3 && fallS < 2.5 && sw.falling, `fall() -> ${fallS.toFixed(2)} s, falling`);
  t.near(sw.fall(), fallS, 0.05, 'fall() again while it drops: the time left, nothing else');
  await tick(fallS + 0.1);
  t.ok(sw.light.intensity === 0, 'it has hit: its light is out');
  t.ok(ch.sparks.count > 10 || ch.fx.count > 10, 'glass and sparks');
  await tick(3);
  t.ok(sw.fallen && !sw.falling, 'fallen');
  const c = sw.bodyCentre(new THREE.Vector3());
  t.ok(c.x > f2.gap.x0 && c.x < f2.gap.x1 && c.y < f2.gap.yNear - 0.5, `it lies down in the cavity (${c.x.toFixed(2)}, ${c.y.toFixed(2)})`);
  t.eq(sw.fall(), 0, 'fall() once fallen: 0');
  let shadowLights = 0;
  stair.group.traverse((o) => {
    if (o.isLight && o.castShadow) shadowLights++;
  });
  t.ok(shadowLights <= 1, `at most one shadow-casting light (${shadowLights})`);

  // ---- vista, passage
  const rs = stair.vista.rocket();
  t.ok(rs > 2 && rs < 8, `rocket() -> ${rs} s`);
  await tick(1.7);
  t.ok(stair.vista.flash > 0.3, `the burst lights the night (flash ${stair.vista.flash.toFixed(2)})`);
  await tick(rs);
  t.ok(stair.vista.flash === 0 && !stair.vista.rocketing, 'and dies away');
  t.noThrow(() => {
    stair.passage.setSparks(NaN);
    stair.passage.setSparks(5);
  }, 'setSparks survives odd input');
  t.eq(stair.passage.sparks, 1, 'setSparks clamps');
  let maxI = 0;
  for (let i = 0; i < 60; i++) {
    stair.update(1 / 30, 50 + i / 30);
    maxI = Math.max(maxI, stair.passage.light.intensity);
  }
  t.ok(maxI > 1 && stair.passage.light.visible, `the cable's light flickers (max ${maxI.toFixed(1)}), never hidden`);
  stair.passage.setSparks(0);
  stair.update(1 / 30, 60);
  t.ok(stair.passage.light.intensity === 0 && stair.passage.light.visible, 'setSparks(0): intensity 0, still visible');

  // ---- debris factory
  const items = [];
  for (const kind of ['chair', 'trunk', 'trolley', 'sideboard', 'chair', 'trunk']) {
    const it = t.noThrow(() => stair.makeDebris(kind), `makeDebris('${kind}')`);
    if (!it) continue;
    items.push(it);
    t.ok(it.object?.isObject3D && it.object.parent === stair.group && it.kind === kind, `${kind}: object in the group`);
    t.ok(it.radius > 0.2 && it.radius < 1.2 && it.height > 0.3 && it.height < 1.2, `${kind}: radius ${it.radius} / height ${it.height}`);
    it.object.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(it.object);
    t.ok(Math.abs(bb.min.y) < 0.012 && Math.abs((bb.min.x + bb.max.x) / 2) < 0.12 && Math.abs((bb.min.z + bb.max.z) / 2) < 0.2, `${kind}: origin at its base centre`);
    // (the sideboard's doors swing out past its footprint: its carcass is what the radius is for)
    const body = kind === 'sideboard' ? new THREE.Box3().setFromObject(it.object.children[0]) : bb;
    t.ok(Math.hypot(Math.max(-body.min.x, body.max.x), Math.max(-body.min.z, body.max.z)) <= it.radius + 0.12 && body.max.y <= it.height + 0.06, `${kind}: fits its radius and height`);
  }
  const sb = items.find((i) => i.kind === 'sideboard');
  t.ok(sb && Array.isArray(sb.doors) && sb.doors.length === 2, 'the sideboard has two doors');
  if (sb) {
    const bb = new THREE.Box3().setFromObject(sb.object);
    t.ok(bb.max.x - bb.min.x > 1.9 && bb.max.x - bb.min.x < 2.15 && bb.max.y > 0.9 && bb.max.y < 1.05, `the sideboard is about 2.0 x 0.6 x 0.95 (${(bb.max.x - bb.min.x).toFixed(2)} x ${(bb.max.z - bb.min.z).toFixed(2)} x ${bb.max.y.toFixed(2)})`);
    const a0 = sb.doors[0].rotation.y;
    await tick(0.5);
    t.ok(Math.abs(sb.doors[0].rotation.y - a0) > 0.01, 'its doors swing');
  }
  t.ok(stair.debris.size === 6, 'six alive at once');
  let threw = false;
  try {
    stair.makeDebris('piano');
  } catch {
    threw = true;
  }
  t.ok(threw, 'an unknown kind throws');

  // ---- update is a no-op for dt <= 0 / NaN
  {
    stair.passage.setSparks(1);
    w.surge(1);
    await tick(0.3);
    const snap = () => JSON.stringify([w.surges, w.spray.count, ch.landing.angle, ch.fx.count, sw.angle, fl.items.map((f) => [f.x, f.z]), stair.passage.light.intensity]);
    const before = snap();
    stair.update(0, 5);
    stair.update(-1, 5);
    stair.update(NaN, 5);
    stair.update(undefined, 5);
    t.eq(snap(), before, 'update(0 / negative / NaN) changes nothing');
  }

  // ---- budgets (six pieces of debris alive, the flight whole, everything visible)
  f2.setBroken(false);
  stair.group.updateMatrixWorld(true);
  const n = t.count(stair.group);
  let calls = 0;
  stair.group.traverse((o) => {
    if ((o.isMesh || o.isPoints) && o.visible) calls++;
  });
  t.info(`stair: ${n.meshes} meshes, ${n.triangles} triangles, ${calls} draw calls at most (+ shadow pass), 6 debris alive`);
  t.ok(n.triangles <= 110000, `triangle budget (<= 110k), got ${n.triangles}`);
  t.ok(calls <= 80, `draw-call budget (<= 80), got ${calls}`);
  for (const it of items) stair.disposeDebris(it);
  t.ok(stair.debris.size === 0 && items.every((it) => it.object.parent === null), 'disposeDebris removes them');

  // ---- dispose releases everything it made
  const geos = new Set();
  const matsSet = new Set();
  const texs = new Set();
  stair.group.traverse((o) => {
    if (o.geometry) geos.add(o.geometry);
    if (o.material) for (const m of [].concat(o.material)) matsSet.add(m);
  });
  for (const it of items) {
    it.object.traverse((o) => {
      if (o.geometry) geos.add(o.geometry);
    });
  }
  for (const m of matsSet) {
    for (const v of Object.values(m)) if (v && v.isTexture) texs.add(v);
    if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u?.value?.isTexture) texs.add(u.value);
    if (m.userData?.uniforms) for (const u of Object.values(m.userData.uniforms)) if (u?.value?.isTexture) texs.add(u.value);
  }
  for (const m of Object.values(stair.mats.set)) matsSet.add(m);
  const pending = new Set([...geos, ...matsSet, ...texs]);
  for (const r0 of pending) r0.addEventListener('dispose', () => pending.delete(r0));
  const parent = new THREE.Group();
  parent.add(stair.group);
  t.noThrow(() => stair.dispose(), 'dispose');
  t.eq(pending.size, 0, `dispose released every geometry / material / texture (${geos.size} / ${matsSet.size} / ${texs.size}); left: ${[...pending].map((o) => o.name || o.type).slice(0, 6).join(', ')}`);
  t.ok(stair.group.parent === null, 'dispose detaches the group');
}
