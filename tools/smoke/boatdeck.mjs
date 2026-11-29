// Contract tests for world/boatdeck/BoatDeck.js (Part 7's set, "The Last Boat").

import { BoatDeck } from '../../src/world/boatdeck/BoatDeck.js';
import { BOATDECK, HERO } from '../../src/config.js';
import { walk, isFree, pathExists, simulate } from './_util.mjs';

export default async function (t) {
  const { THREE } = t;
  const game = t.game();
  const set = t.noThrow(() => new BoatDeck(game), 'construct BoatDeck');
  if (!set) return;
  const B = BOATDECK;
  const HZ = B.halfZ;
  const r = HERO?.radius ?? 0.28;
  const col = set.collision;
  const tick = (s) => simulate(s, (dt, time) => set.update(dt, time));
  const fn = (o, names, what) => {
    for (const n of names) t.ok(o && typeof o[n] === 'function', `${what}.${n}() exists`);
  };
  const local = (o) => set.group.worldToLocal(o.getWorldPosition(new THREE.Vector3()));

  // ---- contract members
  t.ok(set.group?.isObject3D, 'group is an Object3D');
  t.ok(col && typeof col.resolveCircle === 'function' && col.bounds, 'collision is a CollisionWorld with bounds');
  fn(set, ['update', 'dispose'], 'set');
  const { lights, chairs, rocket, boat, stairDoor, lantern, wash } = set;
  fn(lights, ['setPower', 'setFlicker'], 'lights');
  fn(chairs, ['setSlide'], 'chairs');
  t.ok(typeof chairs.slide === 'number', 'chairs.slide');
  fn(rocket, ['fire'], 'rocket');
  t.ok(rocket.fired === false && rocket.burstLight?.isPointLight && rocket.burstLight.intensity === 0, 'rocket.fired false, burstLight at 0');
  fn(boat, ['setTilt', 'setLower', 'jolt', 'away'], 'boat');
  t.ok(boat.group?.isObject3D && boat.seat?.isObject3D && typeof boat.tilt === 'number' && typeof boat.lower === 'number' && boat.drop > 10 && boat.isAway === false, 'boat.group / seat / tilt / lower / drop / isAway');
  fn(stairDoor, ['setOpen', 'buck', 'leak', 'setBolt', 'burst'], 'stairDoor');
  t.ok(typeof stairDoor.open === 'number' && stairDoor.bolts && typeof stairDoor.bolts.top === 'number' && typeof stairDoor.bolts.bottom === 'number' && stairDoor.burstOpen === false, 'stairDoor.open / bolts / burstOpen');
  t.ok(lantern?.object?.isObject3D && lantern.light?.isPointLight && typeof lantern.setLit === 'function', 'lantern { object, light, setLit }');
  fn(wash, ['setLine'], 'wash');
  t.ok(typeof wash.line === 'number', 'wash.line');
  for (const tag of ['wall', 'rail', 'startDoor', 'stairDoor', 'davit', 'prop']) t.ok(col.getByTag(tag).length > 0, `collider tag '${tag}'`);
  const deckBox = col.getByTag('deck')[0];
  t.ok(deckBox && deckBox.blocksPlayer === false, "the deck is a camera-only box");

  // ---- the WP36 pieces
  fn(chairs, ['launch', 'place', 'releaseStack', 'bump', 'update', 'moving'], 'chairs');
  t.ok(Array.isArray(chairs.items) && chairs.items.length >= 20, `chairs.items (${chairs.items.length})`);
  fn(set.funnel, ['fall', 'top', 'steamTop', 'stayAt', 'update'], 'funnel');
  fn(set.loose, ['release', 'update'], 'loose');
  fn(set.jam, ['set'], 'jam');
  fn(set, ['setSlope', 'davitHead', 'davitRoot', 'crash'], 'set');
  fn(boat, ['setSwing'], 'boat');
  t.ok(col.getByTag('gap').length === 1, "the deck edge where the rail is unshipped: tag 'gap'");

  // ---- anchors
  for (const [name, an] of Object.entries(B.anchors)) {
    const o = set.anchors[name];
    t.ok(o?.isObject3D && o.parent === set.group, `anchor "${name}" is a child of group`);
    if (!o) continue;
    t.ok(Math.abs(o.position.x - an.x) < 1e-9 && Math.abs(o.position.z - an.z) < 1e-9 && Math.abs(o.rotation.y - an.ry) < 1e-9, `anchor "${name}" matches BOATDECK.anchors`);
    t.ok(isFree(col, an.x, an.z, r), `anchor "${name}" is free standing room`);
  }
  for (const n of ['boatSeat', 'rocket', 'stairDoor', 'sternRail', 'funnel']) t.ok(set.anchors[n]?.parent === set.group, `anchor "${n}"`);
  // the davit a man goes out along: its arm runs out over the side, high enough to need a climb, low enough to reach
  {
    const root = set.davitRoot('fwd');
    const head = set.davitHead('fwd');
    t.ok(root.y > 1.0 && root.y < 1.6 && head.z - root.z > 1.4 && head.z > HZ + 1.2, `the forward davit's arm: root ${root.y.toFixed(2)} m up, ${(head.z - root.z).toFixed(2)} m out, its head ${(head.z - HZ).toFixed(2)} m outboard of the deck edge`);
    t.ok(Math.abs(head.z - B.boat.z) < 0.15, 'its head over the boat\'s middle line');
  }
  // ---- setters: clamps, NaN ignored
  boat.setTilt(0.4);
  boat.setTilt(NaN);
  t.eq(boat.tilt, 0.4, 'boat.setTilt(NaN) ignored');
  boat.setTilt(5);
  t.eq(boat.tilt, 1, 'setTilt clamps to 1');
  boat.setLower(-2);
  t.eq(boat.lower, 0, 'setLower clamps to 0');
  boat.setLower(NaN);
  t.eq(boat.lower, 0, 'setLower(NaN) ignored');
  t.noThrow(() => {
    boat.jolt(NaN);
    boat.jolt(99);
    boat.jolt();
  }, 'jolt survives odd input');
  boat.setSwing(NaN);
  t.eq(boat.swing, 0, 'boat.setSwing(NaN) ignored');
  boat.setSwing(9);
  t.ok(boat.swing <= 1.2, 'setSwing clamps');
  boat.setSwing(0);
  stairDoor.setOpen(NaN);
  t.eq(stairDoor.open, 0, 'stairDoor starts shut, NaN ignored');
  stairDoor.setOpen(4);
  t.eq(stairDoor.open, 1, 'setOpen clamps');
  stairDoor.setOpen(0);
  stairDoor.setBolt('top', 7);
  stairDoor.setBolt('bottom', NaN);
  stairDoor.setBolt('middle', 1);
  t.ok(stairDoor.bolts.top === 1 && stairDoor.bolts.bottom === 0 && !('middle' in stairDoor.bolts), 'setBolt clamps, ignores NaN and unknown bolts');
  t.noThrow(() => {
    stairDoor.leak(NaN);
    stairDoor.leak(-1);
    stairDoor.buck(NaN);
  }, 'leak / buck survive odd input');
  t.eq(stairDoor.leakLevel, 0, 'leak clamps');
  lights.setPower(NaN);
  lights.setPower(2);
  lights.setFlicker(-1);
  t.ok(lights.power === 1 && lights.flicker === 0, 'lights clamp, NaN ignored');
  lantern.setLit(NaN);
  lantern.setLit(-3);
  t.ok(lantern.lit === 0 && lantern.light.intensity === 0, 'lantern.setLit clamps; out = intensity 0');
  lantern.setLit(1);
  t.ok(lantern.light.intensity > 0, 'lantern lit');
  wash.setLine(NaN);
  t.eq(wash.line, B.bowX, 'wash starts at bowX (hidden), NaN ignored');
  wash.setLine(400);
  t.eq(wash.line, B.bowX, 'setLine clamps to bowX');
  wash.setLine(-400);
  t.eq(wash.line, B.aftX, 'setLine clamps to aftX');
  wash.setLine(5);
  t.eq(wash.line, 5, 'setLine(5)');
  wash.setLine(B.bowX);

  // ---- walking
  const A = set.anchors;
  const P = (n) => ({ x: A[n].position.x, z: A[n].position.z });
  const whole = { minX: B.aftX, maxX: B.bowX, minZ: -HZ, maxZ: HZ };
  stairDoor.setOpen(0);
  t.ok(pathExists(col, P('start'), P('meet'), whole, r, 0.1), 'a walker gets from the start door up the deck to the boat');
  for (const n of ['davitStand', 'boatStand', 'doorStand', 'pellRope', 'boatOfficer']) t.ok(pathExists(col, P('meet'), P(n), whole, r, 0.1), `from meet to ${n}`);
  t.ok(pathExists(col, P('doorStand'), P('railStand'), whole, r, 0.1), 'from doorStand all the way aft to railStand');
  // a way at least 1.8 m wide the whole length
  const blocking = (b) => b.enabled && b.blocksPlayer && b.tag !== 'stairDoor' && b.tag !== 'startDoor';
  let narrow = null;
  for (let x = B.aftX + 0.35; x < B.bowX - 0.35; x += 0.05) {
    let run = 0;
    let best = 0;
    for (let z = -HZ; z <= HZ; z += 0.02) {
      if (col.containsPoint({ x, y: 1, z }, blocking)) run = 0;
      else best = Math.max(best, (run += 0.02));
    }
    if (best < 1.8 && !narrow) narrow = [x, best];
  }
  t.ok(!narrow, `a way >= 1.8 m wide all along${narrow ? ` (only ${narrow[1].toFixed(2)} m at x = ${narrow[0].toFixed(2)})` : ''}`);
  // nobody through the rail, the wall, the stern rail, the forward rail, the loading gap or the shut stair door
  for (const x of [-25, -12, 0, 5, 16.5]) {
    const e = walk(col, { x, z: 1.0 }, { x: 0, z: 1 }, 4, r);
    t.ok(e.z < HZ - r + 0.01, `the rail holds at x=${x} (z=${e.z.toFixed(2)})`);
    const w = walk(col, { x, z: 0 }, { x: 0, z: -1 }, 4, r);
    t.ok(w.z > -HZ + r - 0.01, `the wall holds at x=${x} (z=${w.z.toFixed(2)})`);
  }
  {
    const e = walk(col, P('boatStand'), { x: 0, z: 1 }, 3, r);
    t.ok(e.z < HZ - r + 0.01 && e.z > HZ - r - 0.05, `at the loading gap a body goes to the deck's edge and no further (z=${e.z.toFixed(2)})`);
    const s = walk(col, { x: -27, z: 0.2 }, { x: -1, z: 0 }, 6, r);
    t.ok(s.x > B.aftX + r - 0.01, `the stern rail holds (x=${s.x.toFixed(2)})`);
    const f = walk(col, { x: 14, z: 0.5 }, { x: 1, z: 0 }, 6, r);
    t.ok(f.x < B.bowX - r + 0.01, `the forward rail holds (x=${f.x.toFixed(2)})`);
    const sd = walk(col, { x: B.startDoor.x, z: -1 }, { x: 0, z: -1 }, 3, r);
    t.ok(sd.z > -HZ + r - 0.08, `nobody goes back in at the start door (z=${sd.z.toFixed(2)})`);
  }
  for (const k of [0, 0.5, 0.84]) {
    stairDoor.setOpen(k);
    const e = walk(col, P('doorStand'), { x: 0, z: -1 }, 3, r);
    t.ok(e.z > -HZ + r - 0.1, `the stair door blocks at open ${k} (z=${e.z.toFixed(2)})`);
  }
  stairDoor.setOpen(0.85);
  t.ok(!col.getByTag('stairDoor')[0].enabled, 'the stair door stops blocking at 0.85');
  {
    const e = walk(col, P('doorStand'), { x: 0, z: -1 }, 3, r);
    t.ok(e.z > -HZ - 0.4, `open, the doorway lets you to the threshold and no further (z=${e.z.toFixed(2)})`);
  }
  stairDoor.setOpen(0);
  t.ok(col.getByTag('stairDoor')[0].enabled, 'shut again, it blocks');

  // ---- the boat: seat, tilt and lower measured at her two ends (once the jolts above have died away)
  await tick(14);
  boat.setTilt(0);
  boat.setLower(0);
  set.group.updateMatrixWorld(true);
  {
    const s = local(boat.seat);
    const bz = B.boat.z;
    t.ok(Math.abs(s.x - (B.boat.x0 + B.boat.x1) / 2) < 0.6 && s.z < bz && s.z > bz - B.boat.beam / 2, `boat.seat amidships, on the rail side of her centreline (${s.x.toFixed(2)}, ${s.z.toFixed(2)})`);
    t.ok(s.y > -0.8 && s.y < -0.2, `boat.seat at thwart height, under the deck's level: a boy is let down into her (y=${s.y.toFixed(2)})`);
    const q = boat.seat.getWorldQuaternion(new THREE.Quaternion());
    const gq = set.group.getWorldQuaternion(new THREE.Quaternion()).invert();
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q).applyQuaternion(gq);
    t.ok(Math.abs(fwd.y) < 0.05, `boat.seat's +Z is level (y=${fwd.y.toFixed(3)})`);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q).applyQuaternion(gq);
    t.ok(up.y > 0.99, 'boat.seat is upright');
    set.update(1 / 60, 0);
    const a = set.anchors.boatSeat.position;
    t.ok(a.distanceTo(s) < 1e-3, 'anchors.boatSeat follows boat.seat');
  }
  const ends = () => ({ stern: local(boat.sternEnd), bow: local(boat.bowEnd) });
  boat.setTilt(1);
  set.group.updateMatrixWorld(true);
  let e1 = ends();
  t.ok(Math.abs(e1.bow.y - e1.stern.y - 0.9) < 0.12, `tilt 1: her bow end about 0.9 m ABOVE her stern, held up by the jammed fall (${(e1.bow.y - e1.stern.y).toFixed(2)})`);
  t.ok(e1.stern.x < e1.bow.x && Math.abs(e1.stern.x - B.boat.x0) < 0.15 && Math.abs(e1.bow.x - B.boat.x1) < 0.15, `her ends at BOATDECK.boat x0 / x1 (${e1.stern.x.toFixed(2)}, ${e1.bow.x.toFixed(2)})`);
  boat.setTilt(0);
  set.group.updateMatrixWorld(true);
  const e0 = ends();
  t.ok(Math.abs(e0.bow.y - e0.stern.y) < 0.02, `tilt 0: level (${(e0.bow.y - e0.stern.y).toFixed(3)})`);
  t.ok(e0.stern.y > -0.4 && e0.stern.y < 0.4, `tilt 0: her gunwale about the deck's level (y=${e0.stern.y.toFixed(2)})`);
  {
    // swinging in, her inboard gunwale comes in under where a held boy would be; out, a gap opens
    boat.setSwing(-0.5);
    set.group.updateMatrixWorld(true);
    const inn = local(boat.seat).z;
    boat.setSwing(0.5);
    set.group.updateMatrixWorld(true);
    const out = local(boat.seat).z;
    boat.setSwing(0);
    t.ok(out - inn > 0.9, `she swings in and out on her falls (${(out - inn).toFixed(2)} m)`);
  }
  for (const s of [e0.stern, e0.bow]) t.ok(Math.abs(s.z - B.boat.z) < 0.05, `hanging at BOATDECK.boat.z (z=${s.z.toFixed(2)})`);
  boat.setLower(1);
  set.group.updateMatrixWorld(true);
  e1 = ends();
  t.ok(Math.abs(e0.stern.y - e1.stern.y - boat.drop) < 0.05 && Math.abs(e0.bow.y - e1.bow.y - boat.drop) < 0.05, `lower 1 drops her boat.drop (${boat.drop}) m (${(e0.stern.y - e1.stern.y).toFixed(2)})`);
  t.ok(e1.stern.z - e0.stern.z > 0.2, 'lowered, she swings out clear of the ship\'s side');
  boat.setTilt(1);
  set.group.updateMatrixWorld(true);
  const e2 = ends();
  t.ok(Math.abs(e2.bow.y - e2.stern.y - 0.9) < 0.12 && e2.stern.y < -10, 'tilt and lower pose at once');
  boat.setLower(0);
  boat.setTilt(1);
  // the falls follow her hooks
  set.update(1 / 60, 0);
  {
    const hook = local(boat.hooks[1]);
    t.ok(set.falls.boat[1].hook.distanceTo(hook) < 1e-3, 'the forward fall ends at her forward hook');
  }
  // a jolt moves her and she settles
  {
    set.group.updateMatrixWorld(true);
    const before = local(boat.bowEnd);
    boat.jolt(1);
    await tick(0.25);
    const mid = local(boat.bowEnd);
    await tick(8);
    const after = local(boat.bowEnd);
    t.ok(mid.distanceTo(before) > 0.03, `a jolt lurches her (${mid.distanceTo(before).toFixed(3)} m)`);
    t.ok(after.distanceTo(before) < 0.02, `and she settles (${after.distanceTo(before).toFixed(3)} m)`);
  }

  // ---- the chairs: sent down the deck, they slide, bang off things and stop; none ends inside anything
  {
    const solid = col.boxes.filter((b) => b.blocksPlayer && b.tag !== 'deck');
    const g9 = 9.81;
    const pull = g9 * Math.sin((10 * Math.PI) / 180);
    const open = chairs.items.findIndex((it) => it.kind === 'open');
    chairs.place(open, -6, 0.4, 1.6);
    const x0 = chairs.items[open].x;
    chairs.launch(open, 2.6, 0.3);
    t.ok(chairs.moving(open), 'launched, a chair slides');
    for (let k = 0; k < 600; k++) chairs.update(1 / 60, pull, 0.6);
    const it = chairs.items[open];
    t.ok(it.x > x0 + 3, `down the deck (+X) it went (${(it.x - x0).toFixed(1)} m)`);
    t.ok(!chairs.moving(open), 'and on a gentle slope it comes to rest');
    // the stack lets go: its chairs come off one after another
    const n = chairs.releaseStack(0.3);
    t.eq(n, 6, 'six folded chairs in the lashed stack');
    for (let k = 0; k < 30; k++) chairs.update(1 / 60, pull, 0.6);
    const off = chairs.items.filter((c) => c.kind === 'folded' && c.state !== 'stack' && c.state !== 'gone').length;
    t.ok(off > 0 && off < 6, `staggered: after half a second ${off} of 6 are off it`);
    // on a steep deck everything goes, and fetches up somewhere: never inside a wall, a rail, a davit or a prop
    const steep = g9 * Math.sin((26 * Math.PI) / 180);
    for (let k = 0; k < 900; k++) chairs.update(1 / 60, steep, 1.2);
    const live = chairs.items.filter((c) => c.state !== 'gone' && c.state !== 'stack');
    t.ok(live.every((c) => c.x > B.aftX && c.x < B.bowX && Math.abs(c.z) < HZ), 'they stay on the deck');
    const inside = live.filter((c) => solid.some((b) => b.tag !== 'stairDoor' && c.x > b.min.x + 0.05 && c.x < b.max.x - 0.05 && c.z > b.min.z + 0.05 && c.z < b.max.z - 0.05));
    t.eq(inside.length, 0, 'no chair ends inside anything');
    t.ok(live.filter((c) => c.x > 12).length >= 3, 'most of them heaped forward');
    t.ok(live.some((c) => c.kind === 'open' && Math.abs(c.roll) > 1), 'some went over on their sides');
  }

  // ---- the funnel: down forward on to the roof, never over the deck; the after stays part and lash
  {
    const F = set.funnel;
    let struck = 0;
    F.onImpact = () => struck++;
    F.fall();
    let lashed = false;
    let overDeck = false;
    const p = new THREE.Vector3();
    for (let k = 0; k < 60 * 8 && !F.down; k++) {
      set.update(1 / 60, k / 60);
      F.top(p);
      if (p.z > -B.halfZ - 0.1) overDeck = true;
      if (F.stays.some((s) => s.parted)) lashed = true;
    }
    for (let k = 0; k < 60; k++) set.update(1 / 60, 9 + k / 60);
    t.ok(F.down && struck === 1, `it comes down (${(F.angle / (Math.PI / 180)).toFixed(0)} deg) and strikes once`);
    t.ok(!overDeck, 'it falls along the ship, inboard of the deckhouse: never over the deck');
    F.top(p);
    t.ok(p.x > 5 && p.y > B.wallH, `its top lies forward on the roof (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
    t.ok(lashed && F.stays.filter((s) => s.parted).length === 2, 'its two after stays parted');
    const end = F.stayAt(0, 1, new THREE.Vector3());
    t.ok(end.z > -B.halfZ && end.y < B.wallH, `a parted stay hangs down across the deck from its eyeplate (${end.z.toFixed(1)}, ${end.y.toFixed(1)})`);
  }

  // ---- the collapsible: off the roof's edge, down in its lane by the wall, along it, and fetched up against the vent
  {
    const L = set.loose;
    let landed = 0;
    let stopped = 0;
    L.onLand = () => landed++;
    L.onStop = () => stopped++;
    t.ok(L.state === 'roof' && L.y > B.wallH, 'it starts on the roof');
    L.release();
    const pull = 9.81 * Math.sin((20 * Math.PI) / 180);
    let passed = false;
    for (let k = 0; k < 60 * 12 && L.state !== 'rest'; k++) {
      set.setSlope(pull, 0);
      set.update(1 / 60, k / 60);
      if (L.state === 'fall' && L.z - L.halfBeam < -B.halfZ + 0.05 && L.y < B.wallH) passed = true;
    }
    t.ok(landed === 1 && stopped === 1 && L.state === 'rest', 'it comes down, slides and stops');
    t.ok(!passed, 'coming down it clears the wall');
    t.ok(L.z - L.halfBeam > -B.halfZ && L.z + L.halfBeam < 0, `its lane is the inboard half of the deck (z ${(L.z - L.halfBeam).toFixed(2)} .. ${(L.z + L.halfBeam).toFixed(2)})`);
    const vent = set.collision.getByTag('prop').find((b) => b.min.x < -11 && b.max.x > -11.5);
    t.ok(vent && L.x + L.halfLen <= vent.min.x + 1e-6, 'it fetches up against the vent, not through it');
  }

  // ---- the jam
  set.jam.set(NaN);
  t.ok(set.jam.k === 0 && !set.jam.freed, 'the jammed turn in the head block; NaN ignored');
  set.jam.set(1);
  await tick(0.1);
  t.ok(set.jam.freed && !set.jam.object.visible, 'knocked out, it is gone');

  // ---- the rocket
  {
    const s = rocket.fire();
    t.ok(s > 0.5 && s < 4 && rocket.fired === true, `fire() returns the seconds to the burst (${s})`);
    await tick(s * 0.5);
    t.ok(rocket.burstLight.intensity < 0.5, 'climbing: little light');
    await tick(s * 0.5 + 0.3);
    const i1 = rocket.burstLight.intensity;
    t.ok(i1 > 2, `the burst lights the deck (${i1.toFixed(2)})`);
    await tick(2);
    t.ok(rocket.burstLight.intensity > 0 && rocket.burstLight.intensity < i1, 'and fades');
    await tick(5);
    t.eq(rocket.burstLight.intensity, 0, 'and is out');
  }

  // ---- the stair door: buck, burst
  {
    stairDoor.setOpen(0);
    stairDoor.leak(0.6);
    const sprays = set.water.spray.count;
    stairDoor.buck(1);
    t.ok(set.water.spray.count > sprays, 'a buck squirts water round the edges');
    await tick(0.05);
    t.ok(stairDoor.angle > 0, 'a buck jumps the door in its frame');
    await tick(1.5);
    t.ok(stairDoor.angle < 0.01, 'and it falls back shut');
    stairDoor.burst();
    t.ok(stairDoor.burstOpen === true && !col.getByTag('stairDoor')[0].enabled, 'burst: burstOpen, the collider no longer blocks');
    stairDoor.setOpen(0);
    t.ok(!col.getByTag('stairDoor')[0].enabled, 'burst stays burst');
    await tick(1.0);
    t.ok(stairDoor.open === 1 && stairDoor.angle > 2.8, `thrown wide (angle ${stairDoor.angle.toFixed(2)})`);
    t.ok(set.water.door.rushing > 0 && set.water.spray.count > 50, 'the stairwell pours out');
  }

  // ---- the lights: no light is ever hidden
  for (const k of [0, 1, 0.5, 0]) {
    lights.setPower(k);
    lights.setFlicker(1 - k);
    lantern.setLit(k);
    wash.setLine(k * 10);
    boat.setLower(k);
    await tick(0.1);
  }
  lights.setPower(0);
  await tick(0.05);
  t.ok(lights.lamps.length >= 1 && lights.lamps.length <= 3 && lights.lamps.every((L) => L.light.intensity === 0), `power 0: the deck lamps (${lights.lamps.length}) at intensity 0`);
  lights.setPower(1);
  lights.setFlicker(0);
  await tick(0.05);
  t.ok(lights.lamps.every((L) => L.light.intensity > 0), 'power 1: they burn');
  let hidden = 0;
  let nLights = 0;
  let shadowMaps = 0;
  set.group.traverse((o) => {
    if (!o.isLight) return;
    nLights++;
    if (!o.visible) hidden++;
    if (o.castShadow) shadowMaps++;
  });
  t.ok(nLights >= 5 && hidden === 0, `no light is hidden (${nLights} lights)`);
  t.eq(shadowMaps, 0, 'the set brings no shadow maps');

  // ---- update(0 / NaN) changes nothing
  boat.jolt(1);
  wash.setLine(8);
  stairDoor.leak(0.5);
  await tick(0.2);
  {
    const m = new THREE.Matrix4();
    const snap = () => {
      set.falls.ropes.getMatrixAt(3, m);
      return JSON.stringify([boat.hang.position, boat.hang.rotation.x, m.elements, set.water.spray.count, set.fx.smoke.count, lights.lamps[0].light.intensity, stairDoor.angle, lantern.light.intensity]);
    };
    const before = snap();
    set.update(0, 9);
    set.update(-1, 9);
    set.update(NaN, 9);
    set.update(undefined, 9);
    t.eq(snap(), before, 'update(0 / negative / NaN) changes nothing');
  }

  // ---- budgets, everything on
  rocket.fire();
  wash.setLine(10);
  stairDoor.leak(1);
  boat.setLower(0.3);
  await tick(2.2);
  set.group.updateMatrixWorld(true);
  const n = t.count(set.group);
  let calls = 0;
  set.group.traverse((o) => {
    if ((o.isMesh || o.isPoints) && o.visible) calls++;
  });
  t.info(`boatdeck: ${n.meshes} meshes, ${n.triangles} triangles, ${calls} draw calls at most, everything running`);
  t.ok(n.triangles <= 48000, `triangle budget (<= 48k), got ${n.triangles}`);
  t.ok(calls <= 56, `draw-call budget (<= 56), got ${calls}`);

  // ---- away
  boat.away();
  t.ok(boat.isAway && !boat.hull.visible, 'away(): she is no longer drawn hanging');
  await tick(0.2);
  t.ok(set.falls.boat.every((f) => f.free), 'and her falls are cast off');

  // ---- dispose releases everything it made
  const geos = new Set();
  const matsSet = new Set();
  const texs = new Set();
  set.group.traverse((o) => {
    if (o.geometry) geos.add(o.geometry);
    if (o.material) for (const m of [].concat(o.material)) matsSet.add(m);
  });
  for (const m of Object.values(set.mats.set)) matsSet.add(m);
  for (const m of set.mats.all) matsSet.add(m);
  for (const m of matsSet) {
    for (const v of Object.values(m)) if (v && v.isTexture) texs.add(v);
    if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u?.value?.isTexture) texs.add(u.value);
  }
  for (const tx of Object.values(set.mats.tex)) texs.add(tx);
  const pending = new Set([...geos, ...matsSet, ...texs]);
  for (const o of pending) o.addEventListener('dispose', () => pending.delete(o));
  const parent = new THREE.Group();
  parent.add(set.group);
  t.noThrow(() => set.dispose(), 'dispose');
  t.eq(pending.size, 0, `dispose released every geometry / material / texture (${geos.size} / ${matsSet.size} / ${texs.size}); left: ${[...pending].map((o) => o.name || o.type).slice(0, 6).join(', ')}`);
  t.ok(set.group.parent === null, 'dispose detaches the group');
}
