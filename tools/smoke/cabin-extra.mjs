// Extra tests for world/cabin: geometry contract details, door stages, states, lights and props.

import { Cabin } from '../../src/world/cabin/Cabin.js';
import { CABIN, SLEEP } from '../../src/config.js';
import { simulate, walk, pathExists, isFree } from './_util.mjs';

export default async function (t) {
  const { THREE } = t;
  const cabin = t.noThrow(() => new Cabin(t.game()), 'construct Cabin');
  if (!cabin) return;
  const col = cabin.collision;
  const B = CABIN.bed;
  const tick = (s) => simulate(s, (dt, time) => cabin.update(dt, time));

  // ---- the lying area is flat at mattressTopY (cast down onto the render geometry)
  cabin.group.updateMatrixWorld(true);
  const meshes = [];
  cabin.group.traverse((o) => {
    if (o.isMesh && !o.geometry.isInstancedBufferGeometry && o.visible) meshes.push(o);
  });
  const ray = new THREE.Raycaster();
  let flat = true;
  let worst = 0;
  for (let x = 0.75; x <= 1.95; x += 0.15) {
    for (let z = B.minZ + 0.12; z <= B.maxZ - 0.25; z += 0.12) {
      ray.set(new THREE.Vector3(x, 2.3, z), new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObjects(meshes, false)[0];
      const y = hit ? hit.point.y : -1;
      worst = Math.max(worst, Math.abs(y - B.mattressTopY));
      if (Math.abs(y - B.mattressTopY) > 0.004) flat = false;
    }
  }
  t.ok(flat, `lying area is flat and clear at mattressTopY (worst deviation ${worst.toFixed(3)} m)`);
  t.near(SLEEP.mattressTopY, B.mattressTopY, 1e-6, 'SLEEP and CABIN agree on the mattress height');
  // pillow sits on the mattress at pillowX
  ray.set(new THREE.Vector3(B.pillowX, 2.3, (B.minZ + B.maxZ) / 2), new THREE.Vector3(0, -1, 0));
  const pillowHit = ray.intersectObjects(meshes, false)[0];
  t.ok(pillowHit && pillowHit.point.y > B.mattressTopY + 0.05 && pillowHit.point.y < B.mattressTopY + 0.2, 'pillow rests on the mattress at pillowX');

  // ---- colliders match the footprints and have believable heights
  const boundsOf = (tag) => {
    const boxes = col.getByTag(tag);
    const b = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, maxY: -Infinity };
    for (const x of boxes) {
      b.minX = Math.min(b.minX, x.min.x);
      b.maxX = Math.max(b.maxX, x.max.x);
      b.minZ = Math.min(b.minZ, x.min.z);
      b.maxZ = Math.max(b.maxZ, x.max.z);
      b.maxY = Math.max(b.maxY, x.max.y);
    }
    return b;
  };
  for (const [name, f] of [...Object.entries(CABIN.furniture), ['bed', B]]) {
    const b = boundsOf(name);
    const ok = ['minX', 'maxX', 'minZ', 'maxZ'].every((k) => Math.abs(b[k] - f[k]) <= 0.05);
    t.ok(ok, `${name} collider within 5 cm of its footprint`);
  }
  t.ok(boundsOf('trunk').maxY <= 0.55, 'the low trunk is a low collider');
  t.ok(boundsOf('bed').maxY <= 1.25, 'bed collider no taller than the headboard');
  t.ok(col.getByTag('floor').every((b) => !b.blocksPlayer) && col.getByTag('ceiling').every((b) => !b.blocksPlayer), 'floor / ceiling boxes are camera-only');
  const ex = CABIN.anchors.corridorExit;
  const up = col.raycast({ x: ex.x, y: 1.4, z: ex.z }, { x: 0, y: 1, z: 0 }, 10);
  t.ok(up <= CABIN.corridor.height - 1.4 + 0.05, 'corridor ceiling blocks the camera');

  // ---- door stages
  const d = cabin.door;
  const doorBox = col.getByTag('door')[0];
  t.ok(doorBox && doorBox.enabled, 'door collider enabled while shut');
  cabin.group.updateMatrixWorld(true);
  const hp = d.getHandlePosition(new THREE.Vector3());
  t.ok(Math.hypot(hp.x - CABIN.door.handleX, hp.y - CABIN.door.handleY, hp.z - CABIN.door.wallZ) < 0.05, 'handle within 5 cm of the config handle point');
  d.setJamStage(1);
  await tick(1.5);
  t.ok(d.openAmount * CABIN.door.maxOpenDeg > 1.8 && d.openAmount * CABIN.door.maxOpenDeg < 3.5, `stage 1 stands ajar 2-3 degrees (${(d.openAmount * 100).toFixed(1)})`);
  t.ok(doorBox.enabled, 'stage 1 still blocks');
  d.shove(1);
  let peak = 0;
  await simulate(0.4, (dt, time) => {
    cabin.update(dt, time);
    peak = Math.max(peak, d.angleDeg);
  });
  t.ok(peak > 2.5 + 1, `a shove jumps the leaf outward a degree or two (peak ${peak.toFixed(1)} deg)`);
  d.setJamStage(2);
  await tick(1.5);
  const deg2 = d.openAmount * CABIN.door.maxOpenDeg;
  t.ok(deg2 > 5.5 && deg2 < 8.5, `stage 2 stands ajar 6-8 degrees (${deg2.toFixed(1)})`);
  t.eq(d.jamStage, 2, 'jamStage reports 2');
  t.ok(doorBox.enabled, 'stage 2 still blocks');
  d.burstOpen();
  t.ok(!doorBox.enabled, 'burstOpen clears the door collider immediately');
  await tick(0.12);
  t.ok(d.openAmount > 0.3 && d.openAmount < 1, 'the leaf is mid-swing shortly after bursting');
  await tick(2.4);
  t.ok(d.isOpen && d.openAmount > 0.98, 'burst door settles fully open');
  cabin.group.updateMatrixWorld(true);
  const tip = new THREE.Vector3(CABIN.door.width, 1, 0).applyMatrix4(d.group.matrixWorld);
  t.ok(tip.z < CABIN.door.wallZ - 0.6 && tip.z > CABIN.corridor.minZ, `the leaf swung out into the corridor (latch edge at z=${tip.z.toFixed(2)})`);
  const out = walk(col, CABIN.anchors.doorStand, { x: 0, z: -1 }, 2, 0.28);
  t.ok(out.z < CABIN.corridor.maxZ - 0.3, 'the open leaf does not block the walk out');
  // the swung-open leaf is solid: walking aft along the corridor from the exit spot stops at the leaf, and a camera
  // ray across the leaf hits it (QA: before, the hero and the lens passed straight through it)
  const leafBox = col.getByTag('doorOpen')[0];
  t.ok(leafBox && leafBox.enabled && leafBox.blocksPlayer && leafBox.blocksCamera, 'open-leaf collider enabled once the door stands open');
  const legEnd = new THREE.Vector3(CABIN.door.width, 1, 0).applyMatrix4(d.group.matrixWorld);
  const leafX = (legEnd.x + CABIN.door.hingeX) / 2;
  const leafZ = (legEnd.z + CABIN.door.wallZ - 0.06) / 2;
  const aftWalk = walk(col, { x: CABIN.anchors.corridorExit.x, z: leafZ }, { x: -1, z: 0 }, 2, 0.28);
  t.ok(aftWalk.x > leafX + 0.2, `walking aft in the corridor stops at the open leaf (stopped at x=${aftWalk.x.toFixed(2)}, leaf at ${leafX.toFixed(2)})`);
  const camHit = col.raycast({ x: CABIN.anchors.corridorExit.x, y: 1.4, z: leafZ }, { x: -1, y: 0, z: 0 }, 3);
  t.ok(camHit < Math.abs(CABIN.anchors.corridorExit.x - leafX) + 0.1, `the open leaf blocks the camera (hit at ${camHit.toFixed(2)} m)`);
  const legal = { minX: CABIN.corridor.minX, maxX: CABIN.corridor.maxX, minZ: CABIN.corridor.minZ, maxZ: CABIN.halfZ };
  t.ok(pathExists(col, CABIN.anchors.doorStand, CABIN.anchors.corridorExit, legal, 0.28), 'doorStand -> corridorExit stays walkable with the open leaf');
  t.ok(isFree(col, CABIN.anchors.corridorExit.x, CABIN.anchors.corridorExit.z, 0.28), 'corridorExit stays free floor with the open leaf');
  d.setOpen(0);
  t.ok(doorBox.enabled && !d.isOpen, 'setOpen(0) shuts it and re-enables the collider');
  t.ok(!leafBox.enabled, 'setOpen(0) disables the open-leaf collider');
  d.setJamStage(0);
  t.eq(d.jamStage, 0, 'setJamStage(0) resets the damage');

  // ---- states and props
  t.ok(cabin.floatables.length >= 6, `at least six floatables (${cabin.floatables.length})`);
  const names = new Set(cabin.floatables.map((f) => f.object.name));
  t.eq(names.size, cabin.floatables.length, 'every floatable is its own object');
  for (const state of ['calm', 'flooding']) {
    cabin.setState(state);
    t.eq(cabin.state, state, `setState('${state}') sticks`);
    const ok = cabin.floatables.every(
      (f) => Math.abs(f.object.position.y - f.restY) < 1e-6 && f.restY >= 0 && Math.abs(f.object.position.x) < CABIN.halfX && Math.abs(f.object.position.z) < CABIN.halfZ,
    );
    t.ok(ok, `${state}: floatables rest inside the room with restY = position.y`);
  }
  cabin.setState('calm');
  const calmPos = cabin.floatables.map((f) => f.object.position.clone());
  cabin.setState('flooding');
  const moved = cabin.floatables.filter((f, i) => f.object.position.distanceTo(calmPos[i]) > 0.2).length;
  t.ok(moved >= 4, `flooding knocks things about (${moved} props moved)`);

  // ---- lights
  const L = cabin.lights;
  L.setPower(1);
  L.setFlicker(0);
  cabin.update(1 / 60, 0);
  const full = L.main.intensity;
  t.ok(full > 0 && L.bedside.intensity > 0, 'lamps lit at power 1');
  t.ok(L.bowlMat.color.r > 0.85, 'ceiling lamp glass glows bright enough to bloom at power 1');
  L.setPower(0);
  cabin.update(1 / 60, 0.1);
  t.ok(L.main.intensity === 0 && L.ambient.intensity > 0.1, 'power 0 leaves only the faint cold fill');
  t.ok(L.bowlMat.color.r < 0.1, 'dead lamp glass is dark');
  L.setEmergency(true);
  cabin.update(1 / 60, 0.2);
  t.ok(L.emergencyLight.intensity > 0 && L.emGlobeMat.color.r > 0.85, 'emergency lamp lights and glows');
  L.setPower(1);
  L.setFlicker(1);
  let minI = Infinity;
  for (let i = 0; i < 240; i++) {
    cabin.update(1 / 60, i / 60);
    minI = Math.min(minI, L.main.intensity);
  }
  t.ok(minI < full * 0.4, 'heavy flicker drops the light');
  L.setFlicker(0);
  cabin.jolt(1);
  await tick(0.3);
  t.ok(Math.abs(L.pendant.rotation.x) + Math.abs(L.pendant.rotation.z) > 0.01, 'jolt swings the pendant');
  cabin.setOutsideSea(2.4);
  t.near(cabin.outsideSea, 2.4, 1e-6, 'setOutsideSea is reflected by outsideSea');
  cabin.setCeilingVisible(false);
  t.ok(!cabin.ceiling.visible, 'setCeilingVisible hides the ceiling');

  const parent = new THREE.Group();
  parent.add(cabin.group);
  t.noThrow(() => cabin.dispose(), 'dispose');
  t.ok(cabin.group.parent === null, 'dispose detaches the group');
}
