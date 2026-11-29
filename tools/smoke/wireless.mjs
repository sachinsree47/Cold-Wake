// Contract tests for world/wireless/WirelessRoom.js (Part 6's set, the wireless room).

import { WirelessRoom } from '../../src/world/wireless/WirelessRoom.js';
import { WIRELESS, HERO } from '../../src/config.js';
import { walk, isFree, pathExists, simulate } from './_util.mjs';

export default async function (t) {
  const { THREE } = t;
  const game = t.game();
  const room = t.noThrow(() => new WirelessRoom(game), 'construct WirelessRoom');
  if (!room) return;
  const r = HERO?.radius ?? 0.28;
  const C = WIRELESS;
  const col = room.collision;
  let clock = 0; // a running clock: the set's flicker and tremble are functions of time
  const tick = (s) =>
    simulate(s, (dt) => {
      clock += dt;
      room.update(dt, clock);
    });
  const fn = (o, names, what) => {
    for (const n of names) t.ok(o && typeof o[n] === 'function', `${what}.${n}() exists`);
  };
  const lights = () => {
    const out = [];
    room.group.traverse((o) => o.isLight && out.push(o));
    return out;
  };
  let hiddenEver = 0;
  const checkHidden = () => {
    for (const l of lights()) if (l.visible === false) hiddenEver++;
  };

  // ---- contract members
  t.ok(room.group?.isObject3D, 'group is an Object3D');
  t.ok(col && typeof col.resolveCircle === 'function' && col.bounds, 'collision is a CollisionWorld with bounds');
  fn(room, ['update', 'dispose'], 'room');
  t.ok(room.atmosphere?.fog && Number.isFinite(room.atmosphere.fog.density) && room.atmosphere.background !== undefined, 'atmosphere { fog, background }');
  fn(room.key, ['setDown'], 'key');
  t.ok(typeof room.key.down === 'number' && Number.isFinite(room.key.spot?.x) && Number.isFinite(room.key.spot?.y) && Number.isFinite(room.key.spot?.z), 'key.down / key.spot');
  fn(room.set, ['setPower', 'arcWarn', 'arc', 'receive', 'die'], 'set');
  t.ok(typeof room.set.power === 'number' && typeof room.set.arcing === 'boolean' && typeof room.set.dead === 'boolean', 'set.power / arcing / dead');
  fn(room.battery, ['setLevel'], 'battery');
  t.ok(typeof room.battery.level === 'number', 'battery.level');
  fn(room.aerial, ['fall'], 'aerial');
  t.ok(room.aerial.fallen === false, 'aerial.fallen starts false');
  fn(room.door, ['setOpen'], 'door');
  t.ok(typeof room.door.open === 'number', 'door.open');
  for (const tag of ['wall', 'desk', 'transmitter', 'batteries', 'chair', 'door']) t.ok(col.getByTag(tag).length > 0, `collider tag '${tag}'`);
  t.ok(col.getByTag('floor').every((b) => !b.blocksPlayer) && col.getByTag('ceiling').every((b) => !b.blocksPlayer) && col.getByTag('floor').length && col.getByTag('ceiling').length, 'floor and ceiling are camera-only');

  // ---- anchors
  for (const [name, a] of Object.entries(C.anchors)) {
    const o = room.anchors[name];
    t.ok(o?.isObject3D && o.parent === room.group, `anchor "${name}" is a child of group`);
    if (!o) continue;
    t.near(o.position.x, a.x, 1e-9, `${name}.x`);
    t.near(o.position.z, a.z, 1e-9, `${name}.z`);
    t.near(o.rotation.y, a.ry ?? 0, 1e-9, `${name} heading`);
    t.ok(isFree(col, a.x, a.z, r), `${name} is on free floor`);
  }
  for (const n of ['key', 'clock', 'chart', 'voltmeter', 'sparkGap', 'valves', 'receiver', 'leadIn', 'lamp', 'door', 'emergencySet']) {
    t.ok(room.anchors[n]?.isObject3D && room.anchors[n].parent === room.group, `point of interest "${n}"`);
  }
  t.near(room.anchors.key.position.distanceTo(new THREE.Vector3(room.key.spot.x, room.key.spot.y, room.key.spot.z)), 0, 1e-9, 'the key anchor is on the knob');

  // ---- a closed room, everything reachable from start, the door blocks until opened
  const bounds = { minX: -C.halfX - 1.3, maxX: C.halfX + 0.2, minZ: -C.halfZ - 0.2, maxZ: C.halfZ + 0.2 };
  const start = C.anchors.start;
  for (const [d, what] of [[{ x: 1, z: 0 }, 'bow'], [{ x: 0, z: 1 }, 'starboard'], [{ x: 0, z: -1 }, 'port']]) { // prettier-ignore
    const e = walk(col, { x: -0.4, z: 0.1 }, d, 6, r);
    t.ok(Math.abs(e.x) <= C.halfX - r + 0.02 && Math.abs(e.z) <= C.halfZ - r + 0.02, `walls stop a walk toward the ${what} (${e.x.toFixed(2)}, ${e.z.toFixed(2)})`);
  }
  for (const [name, a] of Object.entries(C.anchors)) {
    if (name === 'start') continue;
    t.ok(pathExists(col, start, a, bounds, r, 0.05), `start reaches ${name}`);
  }
  const beyond = { x: -C.halfX - 0.6, z: C.door.z };
  room.door.setOpen(0);
  t.ok(col.getByTag('door')[0].enabled && !pathExists(col, start, beyond, bounds, r, 0.05), 'the shut door closes the room');
  t.ok(walk(col, start, { x: -1, z: 0 }, 3, r).x > -C.halfX, 'a walk aft from start stops at the shut door');
  room.door.setOpen(0.84);
  t.ok(col.getByTag('door')[0].enabled, 'the door still blocks at 0.84');
  room.door.setOpen(0.85);
  t.ok(!col.getByTag('door')[0].enabled && pathExists(col, start, beyond, bounds, r, 0.05), 'open from 0.85: the hero can go out by it');
  const rot1 = room.door.leaf.rotation.y;
  room.door.setOpen(NaN);
  t.eq(room.door.open, 0.85, 'door.setOpen(NaN) ignored');
  room.door.setOpen(7);
  t.eq(room.door.open, 1, 'door.setOpen clamps');
  t.ok(room.door.leaf.rotation.y > rot1, 'the leaf swings further open');
  {
    room.group.updateMatrixWorld(true);
    const edge = new THREE.Vector3(0.02, 1, -C.door.width + 0.05).applyMatrix4(room.door.leaf.matrixWorld);
    t.ok(edge.x < -C.halfX - 0.4, `the leaf swings out of the room (edge x=${edge.x.toFixed(2)})`);
  }
  room.door.setOpen(-3);
  t.eq(room.door.open, 0, 'door.setOpen clamps low');

  // ---- the key
  const K = room.key;
  t.near(K.spot.x, C.halfX - C.desk.depth + 0.2, 1e-9, 'key.spot.x = desk front + 0.2');
  t.near(K.spot.y, C.key.y, 1e-9, 'key.spot.y = WIRELESS.key.y');
  t.near(K.spot.z, C.key.z, 1e-9, 'key.spot.z = WIRELESS.key.z');
  room.group.updateMatrixWorld(true);
  const knob0 = new THREE.Vector3();
  K.knob.getWorldPosition(knob0);
  t.ok(knob0.distanceTo(new THREE.Vector3(K.spot.x, K.spot.y, K.spot.z)) < 1e-6, 'the knob is at key.spot');
  K.setDown(1);
  room.group.updateMatrixWorld(true);
  const knob1 = new THREE.Vector3();
  K.knob.getWorldPosition(knob1);
  const travel = knob0.y - knob1.y;
  t.ok(travel > 0.006 && travel < 0.011, `setDown(1) presses the knob down about 8 mm (${(travel * 1000).toFixed(1)} mm)`);
  t.ok(knob1.y - 0.006 > C.desk.top, 'the pressed knob stays clear of the desk top');
  t.near(K.knobPosition().y, knob1.y, 1e-6, 'knobPosition() agrees');
  K.setDown(NaN);
  t.eq(K.down, 1, 'key.setDown(NaN) ignored');
  K.setDown(-1);
  t.eq(K.down, 0, 'key.setDown clamps');
  K.setDown(3);
  t.eq(K.down, 1, 'key.setDown clamps high');
  // sparks at the contacts while down with power
  room.fx.sparks.clear();
  room.set.setPower(1);
  await tick(0.3);
  t.ok(room.fx.sparks.count > 0, 'the key down with power: sparks at its contacts');
  t.ok(room.set.lights.arc.intensity > 0 && room.set.arcMesh.visible, 'the key down with power: the spark gap buzzes with light');
  K.setDown(0);
  await tick(1.2);
  t.ok(room.fx.sparks.count === 0 && room.set.lights.arc.intensity === 0, 'key up: no sparks, the arc light at 0');
  room.set.setPower(0.05);
  K.setDown(1);
  await tick(0.3);
  t.ok(room.fx.sparks.count === 0 && room.set.lights.arc.intensity === 0, 'no sparks when the set has (almost) no power');
  K.setDown(0);
  room.set.setPower(1);
  checkHidden();

  // ---- the ledge
  {
    const L = room.ledge;
    t.near(L.y, C.transmitter.ledge, 1e-9, 'ledge top at WIRELESS.transmitter.ledge');
    t.near(L.z0, C.halfZ - C.transmitter.depth, 1e-9, 'ledge front edge at halfZ - depth');
    t.ok(L.z1 - L.z0 >= 0.28 - 1e-9, `ledge at least 0.28 deep (${(L.z1 - L.z0).toFixed(3)})`);
    t.ok(L.x0 <= 0.45 && L.x1 >= 1.45, 'ledge spans x 0.45 .. 1.45');
    // nothing in the clear volume over the ledge: test every static vertex
    let inside = 0;
    const box = new THREE.Box3(new THREE.Vector3(0.45 + 0.005, L.y + 0.004, L.z0 + 0.003), new THREE.Vector3(1.45 - 0.005, 1.65, L.z0 + 0.28 - 0.003));
    const v = new THREE.Vector3();
    room.group.updateMatrixWorld(true);
    room.group.traverse((o) => {
      if (!o.isMesh || o.name.includes('sparks') || o.name.includes('smoke') || o.name.includes('arc') || o.name.includes('Glow')) return;
      const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
        if (box.containsPoint(v)) inside++;
      }
    });
    t.eq(inside, 0, 'nothing on the ledge or over it up to 1.65 m');
    t.ok(!isFree(col, 0.95, L.z0 + 0.05, 0.1), 'the ledge is solid to the hero');
  }

  // ---- power
  const S = room.set;
  S.setPower(0);
  await tick(2.5);
  t.ok(lights().length >= 4, `the set's lights: fill, lamp, valves, arc (${lights().length})`);
  t.ok(lights().every((l) => l.intensity === 0), `setPower(0): every light at 0 (${lights().map((l) => `${l.name}=${l.intensity.toFixed(3)}`).join(', ')})`);
  t.ok(lights().every((l) => l.visible), 'setPower(0): no light hidden');
  t.ok(lights().every((l) => !l.castShadow), 'no light of the set casts shadows');
  t.eq(S.levels.valves, 0, 'the valves go dark');
  S.setPower(1);
  await tick(0.1);
  const v01 = S.levels.valves;
  await tick(2.5);
  t.ok(v01 < 0.7 && S.levels.valves > 0.95, `the valves warm up over a second or two (${v01.toFixed(2)} -> ${S.levels.valves.toFixed(2)})`);
  t.ok(S.lights.lamp.intensity > 0 && S.lights.valves.intensity > 0, 'setPower(1): lamp and valves alight');
  const needle0 = S.needles.filament.rotation.z;
  S.setPower(0.3);
  await tick(2.5);
  t.ok(S.needles.filament.rotation.z !== needle0, 'the meters follow the power');
  S.setPower(NaN);
  t.eq(S.power, 0.3, 'setPower(NaN) ignored');
  S.setPower(5);
  t.eq(S.power, 1, 'setPower clamps');
  S.setPower(-1);
  t.eq(S.power, 0, 'setPower clamps low');
  S.setPower(1);
  checkHidden();

  // ---- arc warning, arc
  S.arcWarn(NaN);
  t.eq(S.warn, 0, 'arcWarn(NaN) ignored');
  S.arcWarn(4);
  t.eq(S.warn, 1, 'arcWarn clamps');
  room.fx.sparks.clear();
  await tick(0.5);
  t.ok(room.fx.sparks.count > 0, 'arcWarn: sparks crawl round the gap');
  let flick = 0;
  for (let i = 0; i < 40; i++) {
    await tick(1 / 30);
    if (S.levels.window > 0.3) flick++;
  }
  t.ok(flick > 0, 'arcWarn: a violet flicker in the valve window');
  S.arcWarn(0);
  t.ok(!S.arcing, 'not arcing before arc()');
  S.arc(NaN);
  t.ok(!S.arcing, 'arc(NaN) ignored');
  S.arc();
  t.ok(S.arcing, 'arc() sets arcing');
  await tick(0.3);
  t.ok(S.arcing && room.fx.sparks.count > 20 && S.arcMesh.visible, 'the arc: sparks shower, the bolt shows');
  let maxArc = 0;
  for (let i = 0; i < 10; i++) {
    await tick(1 / 30);
    maxArc = Math.max(maxArc, S.lights.arc.intensity);
  }
  t.ok(maxArc > 8 * S.lights.lamp.intensity && maxArc > 6, `the arc flashes the room, far brighter than the lamp (peak ${maxArc.toFixed(1)} cd)`);
  await tick(1.2);
  t.ok(!S.arcing, 'arcing ends by itself');
  await tick(0.2);
  t.eq(S.lights.arc.intensity, 0, 'the arc light back at 0');
  S.arc(9);
  await tick(2.0);
  t.ok(!S.arcing, 'a strong arc (clamped) ends too');
  checkHidden();

  // ---- receive
  const tune0 = S.needles.tune.rotation.z;
  S.receive(1);
  await tick(0.3);
  t.ok(S.levels.signal > 0.9 && Math.abs(S.needles.tune.rotation.z - tune0) > 0.5, 'receive(1): the signal lamp and the tuning meter');
  S.receive(NaN);
  t.eq(S.receiving, 1, 'receive(NaN) ignored');
  S.receive(-2);
  t.eq(S.receiving, 0, 'receive clamps');
  await tick(0.3);
  t.ok(S.levels.signal < 0.05, 'receive(0): the signal lamp out');

  // ---- battery
  const B = room.battery;
  const vn0 = B.needle.rotation.z;
  B.setLevel(0.2);
  t.ok(B.needle.rotation.z > vn0 + 0.3, 'battery.setLevel(0.2): the needle falls toward the red');
  B.setLevel(NaN);
  t.eq(B.level, 0.2, 'battery.setLevel(NaN) ignored');
  B.setLevel(3);
  t.eq(B.level, 1, 'battery.setLevel clamps');
  B.setLevel(0.5);
  const tr = [];
  for (let i = 0; i < 8; i++) {
    await tick(0.1);
    tr.push(B.needle.rotation.z);
  }
  t.ok(Math.max(...tr) - Math.min(...tr) > 1e-4, 'the needle trembles');
  t.near(S.power, 1, 1e-9, 'battery.setLevel does not change the set');

  // ---- update(0) / update(NaN) change nothing
  {
    S.arcWarn(0.6);
    K.setDown(1);
    await tick(0.2);
    const snap = () => JSON.stringify([S.levels, S.lights.lamp.intensity, S.lights.arc.intensity, room.fx.sparks.count, room.fx.smoke.count, B.needle.rotation.z, S.needles.aerial.rotation.z, room.aerial.cable.geometry.attributes.position.array[30]]);
    const before = snap();
    room.update(0, 5);
    room.update(-1, 5);
    room.update(NaN, 5);
    room.update(undefined, 5);
    t.eq(snap(), before, 'update(0 / negative / NaN) changes nothing');
    K.setDown(0);
    S.arcWarn(0);
  }

  // ---- the aerial
  const A = room.aerial;
  const end0 = A.bushing.position.y;
  A.fall();
  t.ok(A.hole.visible, 'fall(): the deck head is torn');
  await tick(0.05);
  A.fall();
  await tick(1.5);
  t.ok(A.fallen, 'the lead-in has come down');
  t.ok(A.bushing.position.y < end0 - 0.4, `it whips down (the bushing from ${end0.toFixed(2)} to ${A.bushing.position.y.toFixed(2)})`);
  await tick(5);
  const yA = A.bushing.position.y;
  A.fall();
  await tick(1);
  t.ok(A.fallen && Math.abs(A.bushing.position.y - yA) < 1e-6, 'fall() is idempotent: it hangs where it came to rest');
  {
    const p = A.cable.geometry.attributes.position.array;
    let bad = 0;
    for (let i = 0; i < p.length; i += 3) if (!Number.isFinite(p[i]) || p[i + 1] < -0.01 || p[i + 1] > C.height + 0.01 || p[i + 2] > C.halfZ + 0.01) bad++;
    t.eq(bad, 0, 'the fallen cable stays in the room');
  }

  // ---- die
  const vBefore = S.levels.valves;
  S.die();
  t.ok(S.dead, 'die(): dead');
  await tick(0.3);
  t.ok(S.levels.valves > 0.2, `the valves still glowing just after (${S.levels.valves.toFixed(2)})`);
  await tick(1.5);
  t.ok(S.levels.valves === 0 && S.lights.valves.intensity === 0, `the valves black within about 1.5 s (from ${vBefore.toFixed(2)})`);
  t.ok(room.fx.smoke.count > 5, 'smoke comes out of the cabinet');
  S.die();
  t.ok(S.dead, 'die() is idempotent');
  S.setPower(1);
  await tick(1);
  t.ok(S.levels.valves === 0 && S.lights.valves.intensity === 0 && S.levels.panel === 0, 'setPower after die() does nothing to the valves');
  S.arc(1);
  t.ok(!S.arcing, 'arc() after die() does nothing');
  S.receive(1);
  await tick(0.2);
  t.ok(S.levels.signal === 0, 'receive() after die() does nothing');
  t.ok(S.lights.lamp.intensity <= 0.15 * 5 + 1e-9, `the lamp keeps only a little light (${S.lights.lamp.intensity.toFixed(2)} cd)`);
  checkHidden();
  t.eq(hiddenEver, 0, 'no light ever hidden after any sequence of setters');

  // =================================================================================== the second Part 6
  const wp = new THREE.Vector3();
  const A0 = C.anchors;
  const near =(a, b, eps) => Math.abs(a - b) <= eps;

  // ---- the cabinet that came down on Hale (WP35; the old name 'hatch' is kept as an alias)
  const HT = room.hatch;
  const CAB = await import('../../src/world/wireless/layout.js');
  const CB = CAB.CABINET;
  const HP = CAB.HALE_PINNED;
  t.ok(room.cabinet === HT, 'room.cabinet, also room.hatch (the old name)');
  fn(HT, ['setLift', 'throwOff', 'drop', 'shift', 'clearBelow', 'update', 'dispose'], 'cabinet');
  t.ok(HT.anchor?.isObject3D && HT.holds?.length === 2 && HT.lift === 0 && HT.off === false && HT.throwing === false, 'cabinet: anchor, two handholds, lift 0, not off');
  t.ok(Math.abs(HT.angle - CB.restDeg) < 1e-6 && CB.restDeg > 8 && CB.restDeg < 20, `at rest its top end is up ${CB.restDeg.toFixed(1)} degrees, on his shoulder`);
  t.ok(col.getByTag('cabinet').length === 1, 'it is in the way (collider "cabinet")');
  {
    // its underside, a plane through its foot: never through the man under it (the shoulder it rests on, the hand)
    room.group.updateMatrixWorld(true);
    const under = (z) => (z - CB.pivot.z) * Math.tan((HT.angle * Math.PI) / 180);
    t.ok(Math.abs(under(-0.2) - 0.245) < 0.01, `it rests on his right shoulder (${under(-0.2).toFixed(3)} m over the floor there)`);
    t.ok(under(HP.handR.z) > 0.06 && under(HP.handR.z) < 0.16, `his hand is under its edge, a hand's depth under it (${under(HP.handR.z).toFixed(3)} m)`);
    t.ok(HP.handR.x > CB.pivot.x0 && HP.handR.x < CB.pivot.x0 + CB.dep, 'the trapped hand is in under it, not beside it');
  }
  room.group.updateMatrixWorld(true);
  HT.anchor.getWorldPosition(wp);
  const a0 = wp.clone();
  HT.setLift(1);
  room.group.updateMatrixWorld(true);
  HT.anchor.getWorldPosition(wp);
  const a1 = wp.clone();
  t.info(`cabinet: handholds at lift 0 (${a0.x.toFixed(2)}, ${a0.y.toFixed(2)}, ${a0.z.toFixed(2)}), at lift 1 (${a1.x.toFixed(2)}, ${a1.y.toFixed(2)}, ${a1.z.toFixed(2)})`);
  t.ok(a0.y > 0.5 && a0.y < 0.8 && a1.y > a0.y + 0.2 && a1.y < 1.1, `its top end comes up from knee height to the waist (${a0.y.toFixed(2)} .. ${a1.y.toFixed(2)})`);
  t.ok(Math.abs(HT.angle - CB.liftDeg) < 1e-6, 'carried up at once by the hands');
  HT.setLift(NaN);
  t.eq(HT.lift, 1, 'cabinet.setLift(NaN) ignored');
  HT.setLift(-2);
  t.eq(HT.lift, 0, 'cabinet.setLift clamps');
  t.ok(HT.angle > CB.restDeg + 5, 'let down, it does not jump: it falls');
  let fell = 0;
  for (let i = 0; i < 60 && HT.angle > CB.restDeg + 1e-3; i++) {
    await tick(1 / 60);
    fell++;
  }
  t.ok(Math.abs(HT.angle - CB.restDeg) < 0.6 && fell > 6 && fell < 40, `...on to his shoulder again, under gravity (${fell} frames)`);
  HT.setLift(0.5);
  const sheetsY0 = room.draught.sheets.map((s) => s.p.y);
  HT.clearBelow();
  const hs = HT.throwOff();
  t.ok(hs > 0.6 && hs < 1.6 && HT.throwing, `throwOff() (drop) -> ${hs.toFixed(2)} s, falling`);
  t.ok(HT.throwOff() <= hs, 'throwOff() again returns what is left');
  HT.setLift(0.2);
  t.eq(HT.lift, 0.5, 'setLift is ignored once it is let go');
  let flew = 0;
  let minY = Infinity;
  for (let i = 0; i < 60; i++) {
    await tick(1 / 30);
    room.group.updateMatrixWorld(true);
    for (const m of HT.meshes) {
      const p = m.geometry.attributes.position;
      for (let j = 0; j < p.count; j += 7) minY = Math.min(minY, wp.fromBufferAttribute(p, j).applyMatrix4(m.matrixWorld).y);
    }
    flew = Math.max(flew, room.draught.sheets.filter((s, k) => s.flying && s.p.y > sheetsY0[k] + 0.1).length);
  }
  t.ok(HT.off && !HT.throwing && HT.angle === 0, 'it is down flat on its side on the floor, and still');
  t.ok(minY > -0.02, `it never goes through the floor (lowest ${minY.toFixed(3)})`);
  t.ok(flew >= 1, `papers fly when it hits the floor (${flew})`);
  t.ok(HT.valveLight.intensity === 0 && HT.valveLight.visible, 'its cracked valve died as it hit (its light at 0, never hidden)');
  {
    room.group.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const m of HT.meshes) box.expandByObject(m);
    t.ok(box.max.y < CB.wid + 0.08 && box.max.x < C.halfX - C.desk.depth && box.min.z > -C.halfZ - 0.01, `it lies on the floor clear of the desk, inside the room (y .. ${box.max.y.toFixed(2)})`);
    t.ok(isFree(col, A0.keyStand.x, A0.keyStand.z, r) && isFree(col, A0.ladderStand.x, A0.ladderStand.z, r) && isFree(col, A0.tomStand.x, A0.tomStand.z, r), 'the key, the rungs and the boy\'s place stay free');
  }
  t.eq(HT.throwOff(), 0, 'throwOff() once down returns 0');

  // ---- the skylight
  const SK = room.skylight;
  t.ok(SK.anchor?.isObject3D, 'skylight.anchor');
  const RG = SK.rungs;
  t.ok(['x', 'z', 'bottom', 'top', 'spacing'].every((k) => Number.isFinite(RG[k])) && RG.top > C.height && RG.bottom < 0.4 && RG.spacing > 0.2 && RG.spacing < 0.4, `rungs { x ${RG.x.toFixed(2)}, z ${RG.z}, bottom ${RG.bottom}, top ${RG.top.toFixed(2)}, spacing ${RG.spacing} }`);
  t.ok(Math.abs(RG.x - C.skylight.x) < C.skylight.size / 2 && Math.abs(RG.z - C.skylight.z) < C.skylight.size / 2, 'the rungs are under the opening');
  t.ok(col.getByTag('ladder').length > 0 && isFree(col, A0.ladderStand.x, A0.ladderStand.z, r), 'the ladder is solid; ladderStand stays free');
  t.ok(!col.getByTag('ceiling').some((b) => C.skylight.x > b.min.x && C.skylight.x < b.max.x && C.skylight.z > b.min.z && C.skylight.z < b.max.z), 'the deck head is open over the skylight (camera boxes)');
  fn(SK, ['crash'], 'skylight');
  const cs = SK.crash();
  t.ok(cs > 0.5 && SK.crashed && SK.wreck.visible, `skylight.crash() -> ${cs.toFixed(2)} s: the wreck comes down`);
  await tick(1.6);
  t.ok(room.aerial.fallen, 'crash tears the lead-in out too (aerial.fall)');
  t.ok(col.getByTag('wreck').every((b) => b.enabled), 'the wreck blocks once down');
  t.ok(pathExists(col, A0.keyStand, A0.doorStand, bounds, r, 0.05) && pathExists(col, A0.tomStand, A0.doorStand, bounds, r, 0.05), 'after the crash the door can still be reached from the key and from Tom');
  t.eq(SK.crash(), 0, 'crash() is idempotent');

  // ---- the flood and the draught
  const FL = room.flood;
  t.ok(FL.level === 0 && !FL.mesh.visible, 'flood: hidden at 0');
  FL.setLevel(0.1);
  t.ok(FL.mesh.visible && FL.level === 0.1, 'flood.setLevel(0.1) shows it');
  t.ok(FL.depthAt(C.halfX - 0.2, 0) > FL.depthAt(-C.halfX + 0.2, 0) && FL.depthAt(0, C.halfZ - 0.2) > FL.depthAt(0, -C.halfZ + 0.2), 'deeper to the bow and starboard (level in the world)');
  FL.setLevel(NaN);
  t.eq(FL.level, 0.1, 'flood.setLevel(NaN) ignored');
  FL.setLevel(4);
  t.eq(FL.level, 0.35, 'flood.setLevel clamps');
  FL.setLevel(-1);
  t.ok(FL.level === 0 && !FL.mesh.visible, 'flood.setLevel clamps low and hides it');
  room.wind.setGust(NaN);
  t.eq(room.wind.gust, 0, 'room wind.setGust(NaN) ignored');
  room.wind.setGust(3);
  t.eq(room.wind.gust, 1, 'room wind.setGust clamps');
  room.wind.setGust(0);

  // ---- the roof
  const RO = room.roof;
  const RFc = C.roof;
  const RY = C.height + 0.12;
  t.ok(RO.group?.isObject3D && RO.group.parent === room.group && near(RO.group.position.y, RY, 1e-9), `roof.group: a child of the room's group at y ${RY}`);
  t.ok(RO.visible === false && RO.content.visible === false, 'the roof is hidden to begin with');
  const rc = RO.collision;
  t.ok(typeof rc.resolveCircle === 'function' && rc.bounds, 'roof.collision with bounds');
  for (const tag of ['rail', 'skylight', 'vent', 'locker', 'post']) t.ok(rc.getByTag(tag).length > 0, `roof collider '${tag}'`);
  for (const [name, a] of Object.entries(RFc.anchors)) {
    const o = RO.anchors[name];
    t.ok(o?.isObject3D && o.parent === RO.group && near(o.position.x, a.x, 1e-9) && near(o.position.z, a.z, 1e-9) && near(o.rotation.y, a.ry ?? 0, 1e-9), `roof anchor "${name}"`);
    if (name !== 'up') t.ok(isFree(rc, a.x, a.z, r), `roof anchor "${name}" is on free roof`);
  }
  for (const n of ['out', 'post', 'skylight', 'wireHome']) t.ok(RO.anchors[n]?.isObject3D, `roof anchor "${n}"`);
  t.ok(isFree(rc, RO.anchors.out.position.x, RO.anchors.out.position.z, r), 'roof anchor "out" is clear of the coaming');
  t.near(RO.anchors.post.position.y, RFc.post.y, 1e-9, 'the post anchor at the insulator top');
  t.ok(!isFree(rc, C.skylight.x, C.skylight.z, 0.1), 'the skylight is a hole nobody walks into');
  {
    const e = walk(rc, { x: 0, z: 0 }, { x: 0, z: 1 }, 6, r);
    t.ok(e.z < RFc.halfZ - r + 0.02, `the rail stops a walk to starboard (${e.z.toFixed(2)})`);
    const w = walk(rc, { x: 0, z: -0.5 }, { x: -1, z: 0 }, 6, r);
    t.ok(w.x > -RFc.halfX, 'the rail stops a walk aft');
  }
  t.ok(RO.edge(0, 0) > 1.5 && RO.edge(RFc.halfX, 0) === 0 && near(RO.edge(0, RFc.halfZ - 1.08), 1.0, 1e-6) && RO.edge(NaN, 0) === 0, 'roof.edge(x, z): metres to the rail');
  t.ok(RO.atmosphere?.fog && Number.isFinite(RO.atmosphere.fog.density) && RO.atmosphere.background !== undefined, 'roof.atmosphere');
  const roofLights = () => {
    const out = [];
    RO.group.traverse((o) => o.isLight && out.push(o));
    return out;
  };
  t.ok(roofLights().length >= 4 && roofLights().every((l) => l.visible && !l.castShadow), `the roof's lights (${roofLights().length}): never hidden, no shadows`);
  t.ok(roofLights().every((l) => l.intensity === 0), 'hidden roof: every roof light at 0');
  t.ok(SK.sky.visible, 'the room shows its patch of sky while the roof is hidden');
  RO.setVisible(true);
  await tick(0.1);
  t.ok(RO.content.visible && !SK.sky.visible && RO.night.lights.moon.intensity > 0 && RO.lamps.every((l) => l.intensity > 0), 'setVisible(true): the night, the moon, the deck lamps');
  {
    const wd = RO.wind.dir;
    t.ok(near(Math.hypot(wd.x, wd.z), 1, 1e-6) && wd.x < -0.8, `wind.dir: unit, blowing aft (${wd.x.toFixed(2)}, ${wd.z.toFixed(2)})`);
    RO.wind.setGust(NaN);
    t.eq(RO.wind.gust, 0, 'roof wind.setGust(NaN) ignored');
    RO.wind.setGust(-1);
    t.eq(RO.wind.gust, 0, 'roof wind.setGust clamps low');
  }
  // the wire: free, within reach bounds, past wireStand, repeatable, wider in a gust
  const W2 = RO.wire;
  fn(W2, ['tipPosition', 'setFree', 'hold', 'fasten'], 'roof.wire');
  t.ok(W2.free === true && W2.fastened === false, 'the wire starts free');
  const ws = RFc.anchors.wireStand;
  const sample = async (secs, gust) => {
    RO.wind.setGust(gust);
    let yMin = Infinity;
    let yMax = -Infinity;
    let xMin = Infinity;
    let xMax = -Infinity;
    let zMin = Infinity;
    let zMax = -Infinity;
    let close = Infinity;
    for (let i = 0; i < secs * 30; i++) {
      await tick(1 / 30);
      W2.tipPosition(wp);
      yMin = Math.min(yMin, wp.y);
      yMax = Math.max(yMax, wp.y);
      xMin = Math.min(xMin, wp.x);
      xMax = Math.max(xMax, wp.x);
      zMin = Math.min(zMin, wp.z);
      zMax = Math.max(zMax, wp.z);
      close = Math.min(close, Math.hypot(wp.x - ws.x, wp.z - ws.z));
    }
    return { yMin, yMax, xMin, xMax, zMin, zMax, close, spread: (xMax - xMin) * (zMax - zMin) };
  };
  await sample(1, 0);
  const s0 = await sample(30, 0);
  t.info(`wire tip (room-local, calm, 30 s): x ${s0.xMin.toFixed(2)}..${s0.xMax.toFixed(2)}, y ${s0.yMin.toFixed(2)}..${s0.yMax.toFixed(2)}, z ${s0.zMin.toFixed(2)}..${s0.zMax.toFixed(2)}, nearest wireStand ${s0.close.toFixed(2)}`);
  t.ok(s0.yMin >= RY + 1.2 - 1e-6 && s0.yMax <= RY + 2.2 + 1e-6, 'the free end stays 1.2 .. 2.2 m above the roof');
  t.ok(s0.xMin > -RFc.halfX && s0.xMax < RFc.halfX && s0.zMin > -RFc.halfZ && s0.zMax < RFc.halfZ, 'and over the roof');
  t.ok(s0.close < 0.3, 'it comes past wireStand');
  const s1 = await sample(30, 1);
  t.ok(s1.spread > s0.spread * 1.15, `wider in a gust (${s0.spread.toFixed(2)} -> ${s1.spread.toFixed(2)} m2)`);
  t.ok(s1.yMin >= RY + 1.2 - 1e-6 && s1.yMax <= RY + 2.2 + 1e-6, 'still within reach bounds in a gust');
  RO.wind.setGust(0);
  {
    const { LeadIn } = await import('../../src/world/wireless/roof/Wire.js');
    const g0 = new THREE.Group();
    const A = new LeadIn(g0, room.mats);
    const B = new LeadIn(g0, room.mats);
    let diff = 0;
    for (let i = 0; i < 300; i++) {
      const gust = i > 150 ? 0.7 : 0;
      A.update(1 / 30, gust);
      B.update(1 / 30, gust);
      diff = Math.max(diff, A.tip.distanceTo(B.tip));
    }
    t.ok(diff === 0, 'the free motion is repeatable (seeded)');
    A.dispose();
    B.dispose();
  }
  const hand = new THREE.Vector3(0.4, RY + 1.6, -0.3);
  for (let i = 0; i < 20; i++) {
    W2.hold(hand);
    await tick(1 / 30);
  }
  W2.tipPosition(wp);
  t.ok(wp.distanceTo(hand) < 0.02 && !W2.free, `hold(point): the end in the hand (${wp.distanceTo(hand).toFixed(3)} m)`);
  W2.hold(null);
  t.ok(W2.free, 'hold(null) lets it go');
  await tick(1.5);
  W2.tipPosition(wp);
  t.ok(wp.distanceTo(hand) > 0.05, 'and it whips away again');
  RO.fx.sparks.clear();
  W2.fasten();
  await tick(0.6);
  W2.tipPosition(wp);
  t.ok(W2.fastened && near(wp.x, RFc.post.x, 0.03) && near(wp.z, RFc.post.z, 0.03) && near(wp.y, RY + RFc.post.y, 0.04), 'fasten(): made fast on the post');
  t.ok(RO.fx.sparks.count > 0, 'sparks at the insulator');
  W2.hold(new THREE.Vector3(0, RY + 1.5, 0));
  t.ok(W2.fastened, 'a fastened wire is not snatched back by hold()');
  W2.setFree(true);
  t.ok(W2.free && !W2.fastened, 'setFree(true) lets it go');
  W2.setFree(false);
  t.ok(W2.fastened && !W2.free, 'setFree(false) makes it fast');
  // the rocket
  const rs = RO.rocket();
  t.ok(rs > 3 && RO.night.rocketing, `rocket() -> ${rs.toFixed(2)} s`);
  let peak = 0;
  for (let i = 0; i < 90; i++) {
    await tick(1 / 30);
    peak = Math.max(peak, RO.night.lights.burst.intensity);
  }
  t.ok(peak > RO.night.lights.moon.intensity, `the burst lights everything (peak ${peak.toFixed(2)})`);
  await tick(rs);
  t.ok(!RO.night.rocketing && RO.night.lights.burst.intensity < 0.05, 'the burst dies away');
  // the mast
  fn(RO.mast, ['fall'], 'roof.mast');
  const SK2crashed = SK.crashed;
  const ms = RO.mast.fall();
  t.ok(ms > 1.2 && ms < 4 && !RO.mast.fallen, `mast.fall() -> ${ms.toFixed(2)} s`);
  t.ok(RO.mast.fall() <= ms, 'mast.fall() again returns what is left');
  await tick(ms + 0.5);
  t.ok(RO.mast.fallen && rc.getByTag('wreck').every((b) => b.enabled), 'the mast is down; its wreck blocks');
  t.ok(SK2crashed || SK.crashed, 'the mast coming down crashes the skylight');
  {
    room.group.updateMatrixWorld(true);
    const tip = RO.topmast.spreaderMid(new THREE.Vector3());
    t.ok(near(tip.x, C.skylight.x, 0.15) && tip.y > 0.2 && tip.y < 0.6, `the spreader's middle lies across the skylight (${tip.x.toFixed(2)}, ${tip.y.toFixed(2)})`);
  }
  t.eq(RO.mast.fall(), 0, 'mast.fall() is idempotent');
  RO.setVisible(false);
  t.ok(roofLights().every((l) => l.intensity === 0 && l.visible), 'setVisible(false): the roof lights at 0, none hidden');
  RO.setVisible(true);
  checkHidden();
  t.eq(hiddenEver, 0, 'no light ever hidden (the roof included)');

  // ---- budgets
  room.group.updateMatrixWorld(true);
  K.setDown(0);
  const n = t.count(room.group);
  let calls = 0;
  room.group.traverse((o) => {
    if ((o.isMesh || o.isPoints || o.isSprite) && o.visible) calls++;
  });
  t.info(`wireless: ${n.meshes} meshes, ${n.triangles} triangles (live particles included), ${calls} visible draw calls now`);
  room.fx.sparks.clear();
  room.fx.smoke.clear();
  room.fx.spray.clear();
  // the room alone (the roof taken off for the count), then room and roof
  const roofParent = room.roof.group.parent;
  roofParent.remove(room.roof.group);
  const n2 = t.count(room.group);
  roofParent.add(room.roof.group);
  t.info(`wireless room alone, without live particles: ${n2.meshes} meshes, ${n2.triangles} triangles`);
  // (WP35: the fallen cabinet that replaced the hatch is the scene's centre - dials, a coil, a glowing valve, its own
  // sparks - and costs four draw calls and some 1.5k triangles more than the plate did: the budget moved with it)
  t.ok(n2.triangles <= 28500, `room triangle budget (<= 28.5k), got ${n2.triangles}`);
  t.ok(n2.meshes <= 52, `room draw-call budget (<= 52 meshes; the wreck, the water and the rain are hidden until used), got ${n2.meshes}`);
  for (const p of Object.values(room.roof.fx)) p.clear();
  room.roof.night.fx.clear();
  const n3 = t.count(room.group);
  t.info(`wireless room + roof + surroundings: ${n3.meshes} meshes, ${n3.triangles} triangles`);
  t.ok(n3.triangles <= 110000, `room + roof triangle budget (<= 110k), got ${n3.triangles}`);
  t.ok(n3.meshes <= 90, `room + roof draw-call budget (<= 90 meshes), got ${n3.meshes}`);

  // ---- dispose releases everything it made
  const geos = new Set();
  const matsSet = new Set();
  const texs = new Set();
  room.group.traverse((o) => {
    if (o.geometry) geos.add(o.geometry);
    if (o.material) for (const m of [].concat(o.material)) matsSet.add(m);
  });
  for (const m of matsSet) {
    for (const v of Object.values(m)) if (v && v.isTexture) texs.add(v);
    if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u?.value?.isTexture) texs.add(u.value);
  }
  for (const m of Object.values(room.mats.set)) matsSet.add(m);
  for (const m of Object.values(room.mats.glow)) matsSet.add(m);
  matsSet.add(room.mats.glass);
  for (const tx of Object.values(room.mats.tex)) texs.add(tx);
  const pending = new Set([...geos, ...matsSet, ...texs]);
  for (const r0 of pending) r0.addEventListener('dispose', () => pending.delete(r0));
  const parent = new THREE.Group();
  parent.add(room.group);
  t.noThrow(() => room.dispose(), 'dispose');
  t.eq(pending.size, 0, `dispose released every geometry / material / texture (${geos.size} / ${matsSet.size} / ${texs.size}); left: ${[...pending].map((o) => o.name || o.type).slice(0, 6).join(', ')}`);
  t.ok(room.group.parent === null, 'dispose detaches the group');
}
