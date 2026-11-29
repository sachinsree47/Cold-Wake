// Contract tests for world/cabin/Cabin.js

import { Cabin } from '../../src/world/cabin/Cabin.js';
import { CABIN, HERO } from '../../src/config.js';
import { walk, isFree, pathExists, simulate, finite } from './_util.mjs';

export default async function (t) {
  const { THREE } = t;
  const game = t.game();
  const cabin = t.noThrow(() => new Cabin(game), 'construct Cabin');
  if (!cabin) return;
  const r = HERO.radius;
  const { halfX, halfZ, door, corridor } = CABIN;

  t.ok(cabin.group && cabin.group.isObject3D, 'group is an Object3D');
  const col = cabin.collision;
  t.ok(col && typeof col.resolveCircle === 'function' && typeof col.raycast === 'function', 'collision is a CollisionWorld');

  // ---- anchors
  for (const name of ['bedStand', 'doorStand', 'corridorExit', 'ceilingLamp', 'porthole', 'doorHandle', 'bedPillow']) {
    t.ok(cabin.anchors[name] && cabin.anchors[name].isObject3D, `anchor "${name}" exists`);
  }
  for (const name of ['bedStand', 'doorStand', 'corridorExit']) {
    const a = cabin.anchors[name];
    const c = CABIN.anchors[name];
    if (!a) continue;
    t.near(a.position.x, c.x, 0.02, `${name}.x matches config`);
    t.near(a.position.z, c.z, 0.02, `${name}.z matches config`);
    t.near(a.position.y, 0, 0.02, `${name} is on the floor`);
    t.near(Math.cos(a.rotation.y), Math.cos(c.ry), 0.02, `${name} heading matches config`);
    t.ok(a.parent === cabin.group, `${name} is a direct child of cabin.group`);
  }

  // ---- walls keep the hero in
  const start = { x: -0.4, z: -0.2 };
  t.ok(isFree(col, start.x, start.z, r), 'room centre area is free floor');
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7]]) {
    const end = walk(col, start, { x: dx, z: dz }, 9, r);
    t.ok(
      Math.abs(end.x) <= halfX - r + 0.03 && Math.abs(end.z) <= halfZ - r + 0.03,
      `walls contain the hero walking toward (${dx}, ${dz}): ended at ${end.x.toFixed(2)}, ${end.z.toFixed(2)}`,
    );
  }

  // ---- key spots are standable and connected
  const bs = CABIN.anchors.bedStand;
  const ds = CABIN.anchors.doorStand;
  t.ok(isFree(col, bs.x, bs.z, r), 'bedStand is free floor');
  t.ok(isFree(col, ds.x, ds.z, r), 'doorStand is free floor');
  const interior = { minX: -halfX, maxX: halfX, minZ: -halfZ, maxZ: halfZ };
  t.ok(pathExists(col, bs, ds, interior, r), 'a walkable route exists from the bed to the door');
  // at least ~5.5 m2 of open floor for the movement tutorial
  let freeCells = 0;
  for (let x = -halfX + 0.1; x < halfX; x += 0.2) for (let z = -halfZ + 0.1; z < halfZ; z += 0.2) if (isFree(col, x, z, r)) freeCells++;
  t.ok(freeCells * 0.04 >= 5.5, `enough open floor for the tutorial (${(freeCells * 0.04).toFixed(1)} m2 standable)`);

  // ---- the door
  const d = cabin.door;
  t.ok(d && d.group && d.group.isObject3D, 'door.group exists');
  for (const m of ['setOpen', 'rattle', 'shove', 'setJamStage', 'burstOpen', 'getHandlePosition', 'update']) {
    t.ok(d && typeof d[m] === 'function', `door.${m}() exists`);
  }
  cabin.group.updateMatrixWorld(true);
  const hp = d.getHandlePosition(new THREE.Vector3());
  t.ok(finite(hp) && Math.hypot(hp.x - door.handleX, hp.y - door.handleY, hp.z - door.wallZ) < 0.3, 'door handle is where config says');
  let end = walk(col, ds, { x: 0, z: -1 }, 3, r);
  t.ok(end.z > door.wallZ, 'the shut door blocks the doorway');
  t.noThrow(() => {
    d.rattle(1);
    d.shove(1);
    d.setJamStage(1);
    d.setJamStage(2);
  }, 'door rattle/shove/setJamStage');
  await simulate(1, (dt, time) => cabin.update(dt, time));
  t.ok(d.openAmount < 0.3, 'a jammed door is only slightly ajar');
  end = walk(col, ds, { x: 0, z: -1 }, 3, r);
  t.ok(end.z > door.wallZ, 'a jammed (ajar) door still blocks the doorway');
  t.ok(!d.isOpen, 'door.isOpen is false before it bursts');
  d.burstOpen();
  await simulate(2.5, (dt, time) => cabin.update(dt, time));
  t.ok(d.openAmount > 0.95, `door swings fully open after burstOpen (openAmount ${d.openAmount.toFixed(2)})`);
  t.ok(d.isOpen, 'door.isOpen after burstOpen');
  end = walk(col, ds, { x: 0, z: -1 }, 5, r);
  t.ok(end.z < door.wallZ - 0.35, `the hero can walk out through the open door (reached z=${end.z.toFixed(2)})`);
  t.ok(end.z > corridor.minZ, 'the corridor far wall stops the hero');
  const ex = CABIN.anchors.corridorExit;
  t.ok(isFree(col, ex.x, ex.z, r), 'corridorExit is free floor');
  const far = walk(col, ex, { x: 1, z: 0 }, 20, r);
  t.ok(far.x < corridor.maxX, 'corridor is closed at its forward end');
  const aft = walk(col, ex, { x: -1, z: 0 }, 20, r);
  t.ok(aft.x > corridor.minX, 'corridor is closed at its aft end');
  t.noThrow(() => d.setOpen(0.3), 'door.setOpen');
  t.near(d.openAmount, 0.3, 0.02, 'setOpen sets openAmount');
  d.setOpen(0);

  // ---- camera blockers: walls, floor and ceiling must stop a camera ray
  const up = col.raycast({ x: 0, y: 1.4, z: 0 }, { x: 0, y: 1, z: 0 }, 10);
  t.ok(up <= CABIN.height - 1.4 + 0.3, `ceiling blocks the camera (hit at ${up})`);
  const side = col.raycast({ x: 0, y: 1.4, z: 0 }, { x: -1, y: 0, z: 0 }, 10);
  t.ok(side <= halfX + 0.05, 'wall blocks the camera');
  const down = col.raycast({ x: 0, y: 1.4, z: 0 }, { x: 0, y: -1, z: 0 }, 10);
  t.ok(down <= 1.45, 'floor blocks the camera');

  // ---- lights, states, props
  const L = cabin.lights;
  t.ok(L && ['setPower', 'setFlicker', 'setEmergency', 'update'].every((m) => typeof L[m] === 'function'), 'lights API');
  t.noThrow(() => {
    L.setPower(0.4);
    L.setFlicker(0.8);
    L.setEmergency(true);
    cabin.setState('calm');
    cabin.setState('flooding');
    cabin.setOutsideSea(1.2);
    cabin.setOutsideSea(2.4);
    cabin.setOutsideSea(null);
    cabin.jolt(1);
  }, 'lights / setState / setOutsideSea / jolt');
  t.ok(Array.isArray(cabin.floatables) && cabin.floatables.length >= 2, 'has floatable props');
  for (const f of cabin.floatables || []) {
    t.ok(
      f.object && f.object.isObject3D && f.object.parent === cabin.group && Number.isFinite(f.restY) && Number.isFinite(f.floatHeight) && f.radius > 0,
      'floatable entry is well formed and a direct child of cabin.group',
    );
    t.ok(Math.abs(f.object.position.x) < halfX && Math.abs(f.object.position.z) < halfZ, 'floatable starts inside the cabin');
  }
  await simulate(3, (dt, time) => cabin.update(dt, time));

  const n = t.count(cabin.group);
  t.info(`cabin: ${n.meshes} meshes, ${n.triangles} triangles`);
  t.ok(n.triangles <= 90000, `cabin triangle budget (<= 90k), got ${n.triangles}`);
  t.ok(n.meshes <= 400, `cabin draw-call budget (<= 400 meshes), got ${n.meshes}`);
  t.noThrow(() => cabin.dispose(), 'dispose');
}
