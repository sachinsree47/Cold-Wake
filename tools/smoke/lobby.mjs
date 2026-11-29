// Contract tests for world/lobby/Lobby.js (Part 3's set, "The Lift Shaft") and the props it uses (props/FireAxe.js,
// props/Parrot.js).

import { Lobby } from '../../src/world/lobby/Lobby.js';
import { FireAxe } from '../../src/world/props/FireAxe.js';
import { Parrot } from '../../src/world/props/Parrot.js';
import { LOBBY, HERO } from '../../src/config.js';
import { LIFT, LADDER, CW, JOIST, SHAFT } from '../../src/world/lobby/layout.js';
import { walk, isFree, pathExists, simulate, finite } from './_util.mjs';

/** Everything an object tree made: geometries, materials, textures, each marked off when disposed. */
function tracker(THREE, roots, extra = []) {
  const set = new Set(extra);
  for (const root of roots) {
    root.traverse((o) => {
      if (o.geometry) set.add(o.geometry);
      if (o.material) {
        for (const m of [].concat(o.material)) {
          set.add(m);
          for (const v of Object.values(m)) if (v && v.isTexture) set.add(v);
        }
      }
    });
  }
  for (const r of set) r.addEventListener('dispose', () => set.delete(r));
  return set;
}

export default async function (t) {
  const { THREE } = t;
  const game = t.game();
  const lobby = t.noThrow(() => new Lobby(game), 'construct Lobby');
  if (!lobby) return;
  const r = HERO?.radius ?? 0.28;
  const C = LOBBY;
  const col = lobby.collision;
  const tick = (s) => simulate(s, (dt, time) => lobby.update(dt, time));
  const fn = (o, names, what) => {
    for (const n of names) t.ok(o && typeof o[n] === 'function', `${what}.${n}() exists`);
  };
  const num = (v) => typeof v === 'number' && Number.isFinite(v);

  // ---- contract members
  t.ok(lobby.group?.isObject3D, 'group is an Object3D');
  t.ok(col && typeof col.resolveCircle === 'function' && col.bounds, 'collision is a CollisionWorld with bounds');
  fn(lobby, ['update', 'dispose'], 'lobby');
  const sh = lobby.shaft;
  t.ok(sh && sh.bounds && ['x0', 'x1', 'z0', 'z1', 'y0', 'y1'].every((k) => num(sh.bounds[k])), 'shaft.bounds');
  t.ok(Array.isArray(sh.holds) && sh.holds.length > 20, 'shaft.holds');
  fn(sh, ['breakHold', 'setWater'], 'shaft');
  fn(sh.pour, ['setFlow', 'pulse'], 'shaft.pour');
  fn(sh.topPour, ['setFlow'], 'shaft.topPour');
  t.ok(num(sh.water) && num(sh.pour.flow) && num(sh.topPour.flow) && num(sh.pour.zone?.y0) && num(sh.pour.zone?.y1), 'shaft.water / pour.flow / topPour.flow / pour.zone');
  t.ok(sh.view.x === C.shaft.view.x && sh.view.z === C.shaft.view.z, 'shaft.view = LOBBY.shaft.view');
  t.eq(sh.topPour.flow, 0, 'topPour starts dry');
  const lift = lobby.lift;
  fn(lift, ['setY', 'shudder', 'jam', 'crash', 'setGate'], 'lift');
  fn(lift.hatch, ['setOpen'], 'lift.hatch');
  fn(lift.brake, ['hit'], 'lift.brake');
  fn(lift.rope, ['fray', 'part'], 'lift.rope');
  fn(lift.lock, ['hit'], 'lift.lock');
  t.ok(lift.cage?.isObject3D && lift.roof?.isObject3D && lift.brake.anchor?.isObject3D && lift.lock.anchor?.isObject3D, 'lift.cage / roof / brake.anchor / lock.anchor');
  t.ok(lift.counterweight?.isObject3D && lift.landingGate && lift.cageGate, 'lift.counterweight / landingGate / cageGate');
  t.ok(num(lift.y) && num(lift.roofY) && num(lift.gate) && num(lift.crosshead?.y), 'lift.y / roofY / gate / crosshead.y');
  t.ok(num(lift.hatch.x) && num(lift.hatch.z) && num(lift.hatch.size) && lift.hatch.size > 0.5 && lift.hatch.size < 0.7, 'lift.hatch x / z / size (about 0.6)');
  t.info(`crosshead underside ${lift.crosshead.y.toFixed(2)} m over the roof (its top ${(LIFT.crossTop - LIFT.roofTop).toFixed(2)})`);
  const ac = lobby.axeCase;
  fn(ac, ['break'], 'axeCase');
  t.ok(ac.anchor?.isObject3D && ac.axe?.isObject3D && ac.broken === false, 'axeCase.anchor / axe / broken');
  const ex = lobby.exit;
  fn(ex, ['setOpen', 'setLeak', 'burst'], 'exit');
  fn(ex.bolt, ['setDrawn'], 'exit.bolt');
  t.ok(ex.bolt.anchor?.isObject3D && num(ex.open) && num(ex.bolt.drawn), 'exit.bolt.anchor / open / drawn');
  fn(lobby.stairwell, ['setWater'], 'stairwell');
  fn(lobby.flood, ['setLevel'], 'flood');
  fn(lobby.lights, ['setEmergency', 'setFlicker', 'setWell'], 'lights');

  // ---- anchors
  for (const [name, a] of Object.entries(C.anchors)) {
    const o = lobby.anchors[name];
    t.ok(o?.isObject3D && o.parent === lobby.group, `anchor "${name}" is a child of group`);
    if (!o) continue;
    t.near(o.position.x, a.x, 1e-9, `${name}.x`);
    t.near(o.position.z, a.z, 1e-9, `${name}.z`);
    t.near(o.rotation.y, a.ry ?? 0, 1e-9, `${name} heading`);
    if (!['tomOut', 'lockerStand', 'winderStand'].includes(name)) t.ok(isFree(col, a.x, a.z, r), `${name} is on free floor`);
  }
  t.ok(isFree(col, C.anchors.tomOut.x, C.anchors.tomOut.z, 0.2), 'tomOut is on free floor (a child)');
  for (const n of ['lamp', 'gateSpot', 'lock', 'axeCase', 'bolt', 'exitDoors', 'stairTop', 'rung', 'wellLamp', 'joist', 'cutaway']) t.ok(lobby.anchors[n]?.isObject3D, `added anchor "${n}"`);

  // ---- closed room; the stairwell and the well out of reach
  const bounds = { minX: -C.halfX - 0.2, maxX: C.halfX + 1.8, minZ: -C.halfZ - 0.2, maxZ: C.halfZ + 2.2 };
  const start = C.anchors.start;
  for (const [d, what] of [[{ x: 1, z: 0 }, 'bow'], [{ x: -1, z: 0 }, 'stern'], [{ x: 0, z: 1 }, 'starboard'], [{ x: 0, z: -1 }, 'port']]) { // prettier-ignore
    const e = walk(col, { x: 1.6, z: -0.5 }, d, 9, r);
    t.ok(Math.abs(e.x) <= C.halfX - r + 0.02 && Math.abs(e.z) <= C.halfZ - r + 0.02, `walls stop a walk toward the ${what} (${e.x.toFixed(2)}, ${e.z.toFixed(2)})`);
  }
  const inWell = { x: (C.stairwell.minX + C.stairwell.maxX) / 2, z: (C.stairwell.minZ + C.stairwell.maxZ) / 2 };
  t.ok(!isFree(col, inWell.x, inWell.z, r) && !pathExists(col, start, inWell, bounds, r, 0.05), 'the stairwell is not floor and cannot be walked into');
  const inShaft = { x: C.lift.x, z: C.halfZ + C.shaft.depth / 2 };
  for (const g of [0, 1]) {
    lift.setGate(g);
    t.ok(!pathExists(col, start, inShaft, bounds, r, 0.05), `no walking path into the well (gate ${g})`);
  }
  t.ok(col.getByTag('shaft')[0]?.enabled, "the 'shaft' collider is on");
  lift.setGate(0);
  const gateFront = { x: C.lift.x, z: C.halfZ - 0.22 };
  t.ok(col.getByTag('liftGate')[0].enabled && !isFree(col, gateFront.x, gateFront.z, r), 'the shut landing gate blocks');
  lift.setGate(0.85);
  t.ok(!col.getByTag('liftGate')[0].enabled && isFree(col, gateFront.x, gateFront.z, r), 'the gate stops blocking from 0.85');
  lift.setGate(0);
  t.ok(col.getByTag('axeCase').length === 1 && !isFree(col, C.axe.x, -C.halfZ + 0.1, 0.2), 'the axe case stands out of the port wall');
  for (const s of ['gateStand', 'axeStand', 'ladderTop', 'landStand', 'boltStand', 'exitStand']) t.ok(pathExists(col, start, C.anchors[s], bounds, r, 0.05), `start reaches ${s}`);
  const beyond = { x: C.halfX + 1.0, z: 0 };
  ex.setOpen(0);
  t.ok(!pathExists(col, start, beyond, bounds, r, 0.05), 'the shut exit closes the lobby');
  ex.setOpen(1);
  t.ok(!col.getByTag('exit')[0].enabled && col.getByTag('exitOpen').every((b) => b.enabled), 'open: the exit collider off, the leaves against the wall on');
  t.ok(pathExists(col, start, beyond, bounds, r, 0.05), 'the open exit lets the hero through to the vestibule');
  t.ok(isFree(col, C.anchors.boltStand.x, C.anchors.boltStand.z, r) && isFree(col, 1.9, 0.2, r), 'the open leaves leave boltStand and the middle of the lobby free');
  {
    lobby.group.updateMatrixWorld(true);
    const edge = new THREE.Vector3(0, 1, 0.8).applyMatrix4(ex.leaves[0].matrixWorld);
    t.ok(edge.x < C.halfX && edge.x > C.halfX - 0.3 && edge.z < -0.95, `open leaves lie back against the bow wall on the lobby side (edge ${edge.x.toFixed(2)}, ${edge.z.toFixed(2)})`);
    ex.setOpen(0.5);
    lobby.group.updateMatrixWorld(true);
    const mid = new THREE.Vector3(0, 1, 0.8).applyMatrix4(ex.leaves[0].matrixWorld);
    t.ok(mid.x < C.halfX - 0.4, `the leaves swing into the lobby (half open: ${mid.x.toFixed(2)})`);
  }
  ex.setOpen(0);

  // ---- the holds
  const H = sh.holds;
  let sorted = true;
  for (let i = 1; i < H.length; i++) if (H[i].y > H[i - 1].y) sorted = false;
  t.ok(sorted, 'holds sorted from the top down');
  t.ok(new Set(H.map((h) => h.id)).size === H.length, 'hold ids unique');
  t.ok(H.every((h) => num(h.x) && num(h.y) && num(h.z) && typeof h.ok === 'boolean' && (h.kind === 'rung' || h.kind === 'bracket')), 'every hold has x y z ok kind');
  const rungs = H.filter((h) => h.kind === 'rung');
  t.ok(rungs.every((h) => Math.abs(h.x - LADDER.x) < 1e-9 && Math.abs(h.z - C.shaft.ladder.z) < 1e-9), 'rungs on the ladder line (z = LOBBY.shaft.ladder.z)');
  t.near(rungs[0].y, C.shaft.ladder.top, 1e-6, 'the top rung at LOBBY.shaft.ladder.top');
  const expected = Math.floor((C.shaft.ladder.top - LADDER.bottom) / C.shaft.ladder.spacing + 1e-6) + 1;
  const missing = expected - rungs.length;
  t.ok(missing >= 2, `at least two rungs missing (${missing})`);
  let spacingOk = true;
  for (const h of rungs) if (Math.abs(((C.shaft.ladder.top - h.y) / C.shaft.ladder.spacing) % 1) > 1e-6 && Math.abs(((C.shaft.ladder.top - h.y) / C.shaft.ladder.spacing) % 1) < 1 - 1e-6) spacingOk = false;
  t.ok(spacingOk, 'rungs every LOBBY.shaft.ladder.spacing');
  const bad = H.filter((h) => !h.ok);
  t.ok(bad.length >= 3 && bad.length <= 4, `3 or 4 bad holds (${bad.length})`);
  let pairs = 0;
  for (let i = 1; i < H.length; i++) if (!H[i].ok && !H[i - 1].ok) pairs++;
  t.eq(pairs, 0, 'never two bad holds in a row');
  t.ok(H.slice(0, 4).every((h) => h.ok), 'none of the top four is bad');
  const brackets = H.filter((h) => h.kind === 'bracket');
  t.ok(brackets.length >= 2 && brackets.every((h) => Math.hypot(h.x - LADDER.x, h.z - LADDER.z) <= 0.5), `grips beside the gaps within 0.5 m of the ladder line (${brackets.map((h) => Math.hypot(h.x - LADDER.x, h.z - LADDER.z).toFixed(2)).join(', ')})`);
  t.ok(H.every((h) => h.x > sh.bounds.x0 && h.x < sh.bounds.x1 && h.z > sh.bounds.z0 && h.z < sh.bounds.z1 && h.y > sh.bounds.y0), 'every hold inside the well');
  // a gap in the climb is bridged by a grip
  for (let i = 1; i < rungs.length; i++) {
    const gap = rungs[i - 1].y - rungs[i].y;
    if (gap > C.shaft.ladder.spacing * 1.5 && rungs[i].y > LIFT.stuckY + LIFT.roofTop - 1) t.ok(brackets.some((b) => b.y < rungs[i - 1].y && b.y > rungs[i].y), `the gap between ${rungs[i - 1].y.toFixed(1)} and ${rungs[i].y.toFixed(1)} has a grip`);
  }
  {
    const b0 = bad[0];
    const fx0 = lobby.fx.count;
    t.noThrow(() => {
      sh.breakHold(b0.id);
      sh.breakHold(b0.id);
      sh.breakHold('nonsense');
      sh.breakHold(undefined);
    }, 'breakHold odd input');
    t.ok(lobby.parts.broken.has(b0.id) && lobby.fx.count > fx0, 'breakHold: the rung gives way, rust flakes');
    sh.breakHold(brackets[0].id);
    const by0 = lobby.parts.brackets[brackets[0].id].position.y;
    await tick(0.6);
    t.ok(lobby.parts.brackets[brackets[0].id].position.y < by0 - 0.5, 'a broken bracket falls down the well');
  }

  // ---- the lift
  t.near(lift.y, -C.lift.stuckBelow, 1e-9, 'the car starts stuckBelow under B deck');
  t.near(lift.cageFloorY, lift.y, 0.02, 'cage at the floor height');
  const cw0 = lift.counterweight.position.y;
  lift.setY(0);
  t.near(lift.y, 0, 1e-9, 'setY(0)');
  t.ok(lift.counterweight.position.y < cw0 - 5, 'the counterweight goes down as the car goes up');
  t.noThrow(() => {
    lift.setY(NaN);
    lift.setY(99);
  }, 'setY odd input');
  t.near(lift.y, C.shaft.jam, 1e-9, 'setY clamps at the jam');
  lift.setY(-99);
  t.ok(lift.y > C.lift.shaftBottom && lift.y < LIFT.stuckY, `setY clamps at the pit buffers (${lift.y})`);
  lift.setY(NaN);
  t.ok(num(lift.y), 'setY(NaN) ignored');
  t.near(lift.roofY - lift.cageFloorY, LIFT.roofTop, 0.02, 'roofY is the roof over the floor');
  // the crosshead meets the joist exactly at the jam
  {
    const top = C.shaft.jam + LIFT.crossTop;
    t.near(top, JOIST.under, 1e-6, `at y = jam the crosshead's top touches the joist (${top.toFixed(3)} vs ${JOIST.under})`);
  }
  // nothing passes through anything at any car height
  const ropeEnds = (i) => {
    const m = new THREE.Matrix4();
    lift.ropes.getMatrixAt(i, m);
    const a = new THREE.Vector3().setFromMatrixPosition(m);
    const e = m.elements;
    return [a, a.clone().add(new THREE.Vector3(e[4], e[5], e[6]))];
  };
  const car = new THREE.Box3();
  const cwb = new THREE.Box3();
  let worst = { cw: Infinity, ladder: Infinity, gate: Infinity, rope: 0, cross: Infinity };
  for (let y = LIFT.minY; y <= C.shaft.jam + 1e-6; y += 0.25) {
    lift.setY(y);
    lobby.group.updateMatrixWorld(true);
    car.setFromObject(lift.body, true);
    cwb.setFromObject(lift.counterweight, true);
    const sepX = cwb.min.x > car.max.x ? cwb.min.x - car.max.x : car.min.x - cwb.max.x;
    worst.cw = Math.min(worst.cw, sepX);
    worst.ladder = Math.min(worst.ladder, LADDER.x - LADDER.r - car.max.x);
    worst.gate = Math.min(worst.gate, car.min.z - (SHAFT.front + 0.006)); // the sills, flush with the plating
    worst.cross = Math.min(worst.cross, JOIST.under - (y + LIFT.crossTop));
    // the ropes: hitched on the crosshead, and plumb down onto the counterweight
    const [a] = ropeEnds(0);
    const [, b] = ropeEnds(2 + 8);
    const hitch = lift.cageFloorY + LIFT.crossTop + 0.1;
    worst.rope = Math.max(worst.rope, Math.abs(a.y - hitch), Math.abs(b.y - (lift.counterweight.position.y + CW.h + 0.03)));
  }
  t.ok(worst.cw > 0.02, `car and counterweight never touch (closest ${worst.cw.toFixed(3)} m)`);
  t.ok(worst.ladder > 0.05, `car clear of the ladder (closest ${worst.ladder.toFixed(3)} m)`);
  t.ok(worst.gate > 0.002, `car clear of the landing sills and gates (closest ${worst.gate.toFixed(3)} m)`);
  t.ok(worst.cross >= -1e-6, `the crosshead never above the joist (closest ${worst.cross.toFixed(3)} m)`);
  t.ok(worst.rope < 0.03, `ropes attached at both ends at every height (worst ${worst.rope.toFixed(3)} m)`);
  {
    // they pass each other about halfway up the ride
    let pass = null;
    for (let y = LIFT.stuckY; y <= C.shaft.jam; y += 0.05) {
      lift.setY(y);
      const mid = lift.cageFloorY + LIFT.cage.h / 2;
      const cmid = lift.counterweight.position.y + CW.h / 2;
      if (pass === null && cmid <= mid) pass = y;
    }
    const frac = (pass - LIFT.stuckY) / (C.shaft.jam - LIFT.stuckY);
    t.ok(pass !== null && frac > 0.3 && frac < 0.7, `the counterweight passes the car about halfway up the ride (at y = ${pass?.toFixed(2)}, ${(frac * 100).toFixed(0)} %)`);
  }
  lift.setY(LIFT.stuckY);
  // hatch
  t.noThrow(() => {
    lift.hatch.setOpen(NaN);
    lift.hatch.setOpen(3);
  }, 'hatch.setOpen odd input');
  t.eq(lift.hatch.open, 1, 'hatch.setOpen clamps');
  t.ok(Math.abs(lift.hatch.lid.rotation.z) > 2.5, 'the hatch thrown back');
  lift.hatch.setOpen(0);
  t.ok(lift.hatch.z < 0 && Math.abs(lift.hatch.z) + lift.hatch.size / 2 <= LIFT.cage.d / 2 + 1e-9, 'the hatch in the lobby-side half of the roof');
  // brake
  {
    const a = lift.brake.anchor.position;
    t.ok(a.x > LIFT.cage.w / 2 && a.y - LIFT.roofTop > 0.2 && a.y - LIFT.roofTop < 0.45, `the brake on the bow side, 0.2 .. 0.45 over the roof (${a.x.toFixed(2)}, ${(a.y - LIFT.roofTop).toFixed(2)})`);
    const s0 = lobby.sparks.count;
    const left = [lift.brake.hit(), lift.brake.hit()];
    t.ok(left[0] === 2 && left[1] === 1 && !lift.brake.released && lobby.sparks.count > s0, 'brake: two blows leave one, sparks');
    t.eq(lift.brake.hit(), 0, 'the third blow');
    t.ok(lift.brake.released, 'brake released');
    t.eq(lift.brake.hit(), 0, 'more blows do nothing');
    const y0 = lift.brake.shoe.position.y;
    await tick(0.5);
    t.ok(lift.brake.shoe.position.y < y0 - 0.5 || !lift.brake.shoe.visible, 'the shoe falls down the well');
  }
  // lock
  t.ok(lift.lock.hit() === 1 && !lift.lock.broken && lift.lock.hit() === 0 && lift.lock.broken && lift.lock.hit() === 0, 'lock: two blows break it');
  await tick(1.0);
  // shudder / jam / rope
  t.noThrow(() => {
    lift.shudder(NaN);
    lift.shudder(9);
  }, 'shudder odd input');
  lift.setY(C.shaft.jam);
  const jy = lobby.parts.joist.group.position.y;
  lift.jam();
  await tick(0.4);
  t.ok(lobby.parts.joist.shifted && lobby.parts.joist.group.position.y < jy, 'jam: the joist lurches');
  t.noThrow(() => {
    lift.rope.fray(NaN);
    lift.rope.fray(0.5);
  }, 'fray odd input');
  t.eq(lift.rope.strands, 2, 'fray(0.5): one rope gone');
  lift.rope.fray(0.8);
  t.eq(lift.rope.strands, 1, 'fray(0.8): two gone');
  const cwAtPart = lift.counterweight.position.y;
  lift.rope.part();
  t.ok(lift.rope.parted && lift.rope.strands === 0, 'part()');
  await tick(2.0);
  t.ok(lift.counterweight.position.y < cwAtPart - 2 && lift.counterweight.position.y >= SHAFT.y0, 'with the rope gone the counterweight falls to its buffer');
  lift.setY(-6.0);
  t.ok(num(lift.y), 'after part() the level can still drop the car');
  const cs = lift.crash();
  t.ok(cs > 1 && cs < 5, `crash() returns its length (${cs})`);
  await tick(0.5);
  t.ok(lobby.water.column.visible && lobby.water.spray.count > 50, 'the crash: a column and spray');
  await tick(3);
  t.ok(!lobby.water.column.visible, 'the column falls back');

  // ---- the water in the well
  t.noThrow(() => {
    sh.setWater(NaN);
    sh.setWater(-99);
  }, 'shaft.setWater odd input');
  t.ok(sh.water > C.lift.shaftBottom - 1e-9 && sh.water < C.lift.shaftBottom + 0.2, 'shaft.setWater clamps at the pit');
  sh.setWater(-3);
  t.near(lobby.water.pit.mesh.position.y, -3, 1e-9, 'shaft.setWater moves the pit water');
  sh.setWater(C.shaft.water);
  t.noThrow(() => {
    sh.pour.setFlow(NaN);
    sh.pour.setFlow(5);
    sh.topPour.setFlow(-2);
  }, 'pour setters odd input');
  t.ok(sh.pour.flow === 1 && sh.topPour.flow === 0, 'pour setters clamp');
  const pd = sh.pour.pulse(1);
  t.ok(pd > 0.6 && pd < 2, `pulse() returns about a second (${pd})`);
  await tick(0.5);
  t.ok(sh.pour.pulsing > 0.5, 'the pour swells');
  await tick(1.5);
  t.ok(sh.pour.pulsing === 0, 'and settles');
  const z = sh.pour.zone;
  t.ok(z.y0 < z.y1 && z.y1 <= C.shaft.cGate.y1 + 0.7 && z.y0 >= C.lift.shaftBottom && z.y1 > C.shaft.cGate.y0, `pour.zone on the ladder beside C deck's gate (${z.y0} .. ${z.y1})`);

  // ---- axe case
  t.ok(ac.glass.visible, 'the glass is whole');
  ac.break();
  ac.break();
  t.ok(ac.broken && !ac.glass.visible && ac.teeth.visible, 'break(): the glass goes, its teeth stay in the frame');

  // ---- exit
  t.noThrow(() => {
    ex.setLeak(NaN);
    ex.setLeak(4);
    ex.bolt.setDrawn(NaN);
    ex.bolt.setDrawn(-1);
  }, 'exit setters odd input');
  t.ok(ex.leak === 1 && ex.bolt.drawn === 0, 'exit setters clamp');
  await tick(0.5);
  const lf = ex.leakFx;
  t.ok(lf.seam.visible && lf.sill.visible && lf.face.visible && lf.spray.count > 0 && lf._wet.mesh.visible, 'leaking: jets from the seam and the sill, water down the face, spray, a wet pool');
  {
    // the jets are hardest low down: the seam sheet's lowest row reaches further into the room than its highest
    const p = lf.seam.geometry.attributes.position.array;
    const NT = 9;
    const lowEnd = p[(NT - 1) * 3];
    const highEnd = p[(15 * NT + NT - 1) * 3];
    t.ok(lowEnd < highEnd - 0.3, `the seam's jets are hardest at the foot (reach ${(-lowEnd).toFixed(2)} m low, ${(-highEnd).toFixed(2)} m high)`);
    t.ok(lf.sill.visible && lf._sillLen > 0.8, `the sill's sheet runs out over the carpet (${(lf._sillLen || 0).toFixed(2)} m)`);
  }
  ex.bolt.setDrawn(1);
  t.ok(ex.bolt.rod.position.z < -0.05, 'the bolt draws back');
  const bs = ex.burst();
  t.ok(bs > 1 && bs < 5 && ex.bursting, `burst() returns its length (${bs})`);
  await tick(0.6);
  t.ok(ex.open > 0.9 && ex.wave.visible, 'the leaves fly open, the wall of water comes in');
  await tick(bs);
  t.ok(!ex.bursting && !col.getByTag('exit')[0].enabled, 'after the burst the doorway is clear');

  // ---- stairwell water and the flood sheet
  lobby.stairwell.setWater(3);
  t.ok(lobby.stairwell.water < 0, 'stairwell water clamps under the floor');
  lobby.flood.setLevel(1.0);
  t.ok(lobby.flood.surface.mesh.visible && !lobby.stairwell.surface.mesh.visible, 'flood to the waist: the sheet shows, the stairwell hides');
  lobby.flood.setLevel(NaN);
  t.near(lobby.flood.level, 1.0, 1e-9, 'flood.setLevel(NaN) ignored');
  lobby.flood.setLevel(9);
  t.near(lobby.flood.level, 1.6, 1e-9, 'flood clamps at 1.6');
  lobby.flood.setLevel(0);

  // ---- lights
  t.noThrow(() => {
    lobby.lights.setEmergency(NaN);
    lobby.lights.setFlicker(5);
    lobby.lights.setWell(-3);
  }, 'lights setters odd input');
  lobby.lights.setWell(1);
  let lights = 0;
  let hidden = 0;
  let shadowLights = 0;
  lobby.group.traverse((o) => {
    if (!o.isLight) return;
    lights++;
    if (!o.visible) hidden++;
    if (o.castShadow) shadowLights++;
  });
  t.ok(lights <= 3 && hidden === 0 && shadowLights === 0, `the set's own lights: a fill and two dim lamps, visible, no shadow (${lights}, ${hidden} hidden, ${shadowLights} shadow)`);

  // ---- update is a no-op for dt <= 0 / NaN
  {
    const snap = () => JSON.stringify([lift.cageFloorY, lobby.fx.count, lobby.lights.level, lobby.water.spray.count, lobby.water.pour.pulsing]);
    const before = snap();
    lobby.update(0, 5);
    lobby.update(-1, 5);
    lobby.update(NaN, 5);
    lobby.update(undefined, 5);
    t.eq(snap(), before, 'update(0 / negative / NaN) changes nothing');
  }

  // ---- budgets: the busiest it gets (everything pouring, leaking, the car in the pour)
  sh.pour.setFlow(1);
  sh.topPour.setFlow(1);
  ex.setLeak(1);
  await tick(0.3);
  lobby.group.updateMatrixWorld(true);
  const n = t.count(lobby.group);
  let calls = 0;
  let visTris = 0;
  lobby.group.traverse((o) => {
    if (!(o.isMesh || o.isSprite) || !o.visible) return;
    let p = o;
    while (p && p.visible) p = p.parent;
    if (p) return;
    calls++;
    if (o.geometry?.index) visTris += (o.geometry.index.count / 3) * (o.isInstancedMesh ? o.count : 1);
  });
  t.info(`lobby: ${n.meshes} meshes, ${n.triangles} triangles in all; ${calls} visible draw calls, ${Math.round(visTris)} visible triangles (+ the torch's shadow pass)`);
  t.ok(n.triangles <= 90000, `triangle budget (<= 90k), got ${n.triangles}`);
  t.ok(calls <= 70, `draw-call budget (<= 70 visible), got ${calls}`);

  // ---- dispose releases everything it made
  const pending = tracker(THREE, [lobby.group], [...Object.values(lobby.mats.set), ...Object.values(lobby.mats.tex)]);
  const parent = new THREE.Group();
  parent.add(lobby.group);
  const left0 = pending.size;
  t.noThrow(() => lobby.dispose(), 'dispose');
  t.eq(pending.size, 0, `dispose released every geometry / material / texture (${left0}); left: ${[...pending].map((o) => o.name || o.type).slice(0, 6).join(', ')}`);
  t.ok(lobby.group.parent === null, 'dispose detaches the group');

  // ================================================================ props
  {
    const axe = t.noThrow(() => new FireAxe(), 'construct FireAxe');
    if (axe) {
      const bx = t.bounds(axe.group);
      t.ok(bx.max.y - bx.min.y > 0.85 && bx.max.y - bx.min.y < 0.98, `the axe about 0.9 m long (${(bx.max.y - bx.min.y).toFixed(2)})`);
      t.ok(bx.min.y < -0.25 && bx.min.y > -0.35 && bx.max.y > 0.55, 'origin a third of the way up the haft, the head at +Y');
      t.ok(bx.max.z > 0.14 && bx.min.z < -0.1, 'the blade toward +Z, the pick toward -Z');
      t.ok(bx.max.x - bx.min.x < 0.06, 'the head flat in X');
      const p = tracker(THREE, [axe.group]);
      axe.dispose();
      t.eq(p.size, 0, 'FireAxe.dispose frees everything');
    }
    const bird = t.noThrow(() => new Parrot(), 'construct Parrot');
    if (bird) {
      fn(bird, ['setTalk', 'flap', 'setDoorOpen', 'release', 'flyTo', 'update', 'dispose'], 'parrot');
      t.ok(bird.group.isObject3D && bird.bird.isObject3D && bird.flight.isObject3D, 'parrot.group / bird / flight');
      const bc = t.bounds(bird.cage);
      t.ok(bc.max.y <= 0.04 && bc.min.y > -0.5 && bc.min.y < -0.4, `the cage hangs under its ring, about 0.45 high (${bc.min.y.toFixed(2)})`);
      t.ok(bc.max.x - bc.min.x > 0.26 && bc.max.x - bc.min.x < 0.36, `the cage about 0.3 across (${(bc.max.x - bc.min.x).toFixed(2)})`);
      const bb = t.bounds(bird.bird);
      t.ok(Math.max(bb.max.y - bb.min.y, bb.max.z - bb.min.z) > 0.24 && Math.max(bb.max.y - bb.min.y, bb.max.z - bb.min.z) < 0.36, `the bird about 0.3 m (${(bb.max.y - bb.min.y).toFixed(2)})`);
      t.noThrow(() => {
        bird.setTalk(NaN);
        bird.setTalk(3);
        bird.setDoorOpen(-1);
        bird.flap(NaN);
        bird.update(NaN, 0);
      }, 'parrot odd input');
      t.ok(bird.talk === 1 && bird.doorOpen === 0, 'parrot setters clamp');
      const scene = new THREE.Scene();
      scene.add(bird.group, bird.flight);
      // swing: jerk the ring sideways and the cage swings, then settles plumb
      for (let i = 0; i < 10; i++) {
        bird.group.position.x += 0.06;
        bird.update(1 / 60, i / 60);
      }
      const sw = Math.abs(bird.cage.rotation.z) + Math.abs(bird.cage.rotation.x);
      for (let i = 0; i < 360; i++) bird.update(1 / 60, i / 60);
      const rest = Math.abs(bird.cage.rotation.z) + Math.abs(bird.cage.rotation.x);
      t.ok(sw > 0.05 && rest < 0.01, `the cage swings from the ring and settles (${sw.toFixed(3)} -> ${rest.toFixed(4)})`);
      bird.group.rotation.y = 1.0;
      for (let i = 0; i < 120; i++) bird.update(1 / 60, i / 60);
      scene.updateMatrixWorld(true);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(bird.cage.getWorldQuaternion(new THREE.Quaternion()));
      t.ok(up.y > 0.99, 'the cage stays plumb when the hand turns');
      bird.setDoorOpen(1);
      bird.release();
      t.ok(bird.released && bird.bird.parent === bird.flight, 'release(): the bird is a child of flight');
      let done = false;
      bird.flyTo(new THREE.Vector3(2, 1.5, 1), { speed: 5, perch: true }).then((v) => (done = v));
      await simulate(2, (dt, time) => bird.update(dt, time));
      const wp = bird.bird.getWorldPosition(new THREE.Vector3());
      t.ok(done === true && wp.distanceTo(new THREE.Vector3(2, 1.5, 1)) < 0.02, `flyTo arrives and resolves (${wp.toArray().map((v) => v.toFixed(2))})`);
      const p = tracker(THREE, [bird.group, bird.flight]);
      bird.dispose();
      t.eq(p.size, 0, 'Parrot.dispose frees everything');
    }
  }
  void finite;
}
