// Contract tests for world/drowned/DrownedDeck.js (Part 5's set, "The Drowned Deck": the A deck passage going down into
// the sea; since WP30 the wardrobe boat (bilge, hat, bailing), the floaters (no figures), the lay-light and the deck
// above).

import { DrownedDeck } from '../../src/world/drowned/DrownedDeck.js';
import { CollisionWorld } from '../../src/core/collision.js';
import { DROWNED } from '../../src/config.js';
import { TAN, STAIR, RISE, H, HZ, stairWalkAt, stairStepAt, WELL, GALLEY, BULKHEADS, DOOR, LAYLIGHT, UPPER } from '../../src/world/drowned/layout.js';
import { airAt, pocketSurface, POCKETS } from '../../src/world/drowned/waterModel.js';
import { walk, isFree, pathExists, simulate } from './_util.mjs';

export default async function (t) {
  const { THREE } = t;
  const game = t.game();
  const set = t.noThrow(() => new DrownedDeck(game), 'construct DrownedDeck');
  if (!set) return;
  const fn = (o, names, what) => {
    for (const n of names) t.ok(o && typeof o[n] === 'function', `${what}.${n}() exists`);
  };
  const tick = (s) => simulate(s, (dt, time) => set.update(dt, time));
  const sea = (x, line) => (x - line) * TAN;
  const wp = (o) => {
    set.group.updateMatrixWorld(true);
    return set.group.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
  };

  // ---- members
  t.ok(set.group?.isObject3D, 'group');
  t.ok(set.collision && typeof set.collision.resolveCircle === 'function' && set.collision.bounds, 'collision with bounds');
  fn(set, ['update', 'dispose', 'resolveSphere', 'floorAt', 'bubbles'], 'set');
  fn(set.water, ['setLine', 'levelAt', 'ripple', 'airAt'], 'water');
  fn(set.cable, ['setLive'], 'cable');
  fn(set.fuses, ['pull', 'reset'], 'fuses');
  fn(set.lamps, ['setMain', 'setEmergency'], 'lamps');
  fn(set.door, ['setOpen'], 'door');
  fn(set.boat, ['setRighted', 'place', 'setPaddle', 'wash', 'splash'], 'boat');
  fn(set.floaters, ['shove', 'nearest', 'update', 'reset'], 'floaters');
  fn(set.laylight, ['hit', 'break'], 'laylight');
  fn(set.upper, ['setLamp'], 'upper');
  t.ok(set.wardrobe === undefined && set.dummies === undefined, 'the jammed wardrobe and the underwater dummies are gone');
  t.ok(set.atmosphere?.fog && Number.isFinite(set.atmosphere.fog.density) && typeof set.atmosphere.background === 'number', 'atmosphere');
  for (const name of [...Object.keys(DROWNED.anchors), 'sign', 'fuseBoard', 'cable', 'well', 'galleyHood', 'stairFoot', 'stairTop', 'wirelessDoor']) {
    t.ok(set.anchors[name]?.isObject3D, `anchor "${name}"`);
  }
  for (const [name, a] of Object.entries(DROWNED.anchors)) {
    const o = set.anchors[name];
    t.ok(Math.abs(o.position.x - a.x) < 1e-9 && Math.abs(o.position.z - a.z) < 1e-9 && Math.abs(o.rotation.y - a.ry) < 1e-9, `${name} at DROWNED.anchors`);
    t.ok(isFree(set.collision, a.x, a.z, 0.28), `${name} is free floor`);
  }
  t.ok(set.anchors.wirelessDoor === set.upper.anchors.doorStand, 'anchors.wirelessDoor is upper.anchors.doorStand');
  t.ok(set.collision.getByTag('wardrobe').length === 0 && !set.solids.some((s) => s.id === 'wardrobe'), 'no wardrobe in the colliders or solids');

  // ---- the fuse board (unchanged)
  const F = set.fuses;
  t.eq(F.switches.length, 12, 'twelve switches');
  t.eq(F.card.text, 'A DECK FWD PASSAGE: CIRCUITS 3 . 7 . 1_', 'card.text');
  t.eq(JSON.stringify(F.need), '[3,7,11]', 'need [3, 7, 11]');
  const a0 = F.switches[2].anchor.position.y;
  t.ok(F.pull(3) === true && F.switches[2].pulled && F.pull(3) === false && F.pull(NaN) === false, 'pull(3), and only once');
  await tick(0.3);
  t.ok(F.switches[2].anchor.position.y < a0 - 0.1 && set.cableObj.sparks.count > 0, 'the handle went down and sparked');
  t.ok(F.reset(3) === true, 'reset(3)');
  await tick(0.3);

  // ---- setters clamp and ignore NaN
  const W = set.water;
  t.near(W.line, 7.6, 1e-9, 'line starts at DROWNED.waterline (7.6)');
  W.setLine(NaN);
  t.near(W.line, 7.6, 1e-9, 'setLine(NaN) ignored');
  W.setLine(-999);
  t.ok(W.line >= -30 && W.line < -29, 'setLine clamps low');
  W.setLine(999);
  t.ok(W.line <= DROWNED.length + 2, 'setLine clamps high');
  W.setLine(7.6);
  for (const [o, s, v, what] of [
    [set.cable, 'setLive', 'live', 'cable'],
    [set.lamps, 'setMain', 'main', 'lamps.main'],
    [set.lamps, 'setEmergency', 'emergency', 'lamps.emergency'],
    [set.door, 'setOpen', 'open', 'door'],
    [set.boat, 'setRighted', 'righted', 'boat.setRighted'],
    [set.upper, 'setLamp', 'lamp', 'upper.setLamp'],
  ]) {
    o[s](0.4);
    o[s](NaN);
    t.near(o[v], 0.4, 1e-9, `${what}: NaN ignored`);
    o[s](5);
    t.eq(o[v], 1, `${what}: clamps high`);
    o[s](-5);
    t.eq(o[v], 0, `${what}: clamps low`);
  }
  set.cable.setLive(1);
  set.lamps.setMain(1);
  set.lamps.setEmergency(1);
  set.upper.setLamp(1);
  const lights = [];
  set.group.traverse((o) => o.isLight && lights.push(o));
  const pl = lights.filter((l) => l.isPointLight || l.isSpotLight);
  t.ok(lights.every((l) => l.visible) && pl.length <= 11, `lights all visible, at most 11 point / spot lights (${pl.length})`);
  t.ok(lights.every((l) => !l.castShadow), 'no shadow-casting light');
  set.upper.setLamp(0);
  t.ok(set.upperObj.lampLight.intensity === 0 && set.upperObj.lampLight.visible, 'upper.setLamp(0): intensity 0, still visible');
  set.upper.setLamp(1);
  // green light under the water both sides in compartments 2 and 3
  const green = set.lampsObj.emergencyLights.map((l) => l.position);
  for (const [x0, x1] of [
    [12, 19],
    [19, 26],
  ]) t.ok(green.some((p) => p.x > x0 && p.x < x1 && p.z < 0) && green.some((p) => p.x > x0 && p.x < x1 && p.z > 0), `green lamps both sides between x ${x0} and ${x1}`);

  // ---- the water's numbers (the brief's)
  for (const [x, want] of [
    [8.5, 0.11],
    [12, 0.54],
    [16, 1.03],
    [19, 1.4],
  ]) t.near(W.levelAt(x), want, 0.012, `depth at x ${x}: ${W.levelAt(x).toFixed(3)} (brief ${want})`);
  t.near(DOOR.top - W.levelAt(19), 0.55, 0.02, `air under the second doorway's top: ${(DOOR.top - W.levelAt(19)).toFixed(3)}`);
  t.near(H - W.levelAt(23.8), 0.41, 0.02, `air under the deck head at the well's aft edge: ${(H - W.levelAt(23.8)).toFixed(3)}`);
  t.near(H - W.levelAt(25.2), 0.24, 0.02, `air under the deck head at the well's forward edge: ${(H - W.levelAt(25.2)).toFixed(3)}`);
  t.near(7.6 + H / TAN, 27.1, 0.05, `the deck head goes under at x ${(7.6 + H / TAN).toFixed(2)}`);
  for (const line of [7.6, 3, -2]) {
    W.setLine(line);
    for (const x of [0, 4, 10, 20, 30]) t.near(W.levelAt(x), Math.max(0, sea(x, line)), 1e-9, `levelAt(${x}) at line ${line}`);
  }
  t.eq(W.levelAt(NaN), 0, 'levelAt(NaN) = 0');
  W.setLine(7.6);

  // ---- airAt (as before) and the well's planes
  const near = (a, b, msg) => t.ok(a !== null && Math.abs(a - b) < 1e-6, `${msg} (${a} vs ${b.toFixed(4)})`);
  for (const line of [7.6, 5.5]) {
    W.setLine(line);
    near(W.airAt(14, 0), sea(14, line), `line ${line}: the gap at x 14`);
    near(W.airAt(2, 0), 0, `line ${line}: the dry floor at x 2`);
    near(W.airAt(24.5, 0), Math.min(sea(24.5, line), H + (24.5 - WELL.x0) * TAN), `line ${line}: in the lay-light well`);
    t.eq(W.airAt(29.6, 0), null, `line ${line}: in the collapse: null`);
    t.eq(W.airAt(10, 3), null, `line ${line}: outside the passage: null`);
  }
  {
    let worst = 0;
    for (const line of [7.6, 5.5, 1]) {
      W.setLine(line);
      const U = set._water._u.uLines.value;
      for (const [i, p] of POCKETS.slice(0, 2).entries()) {
        const pl2 = i === 0 ? U.y : U.z;
        for (let x = p.x0; x <= p.x1; x += 0.2) {
          const a = airAt(x, (p.z0 + p.z1) / 2, line);
          if (a !== null) worst = Math.max(worst, Math.abs((x - pl2) * TAN - a), Math.abs(pocketSurface(p, x, line) - a));
        }
      }
    }
    t.ok(worst < 1e-9, `the water's pocket planes follow setLine and are airAt (worst ${worst})`);
    W.setLine(7.6);
  }
  t.ok(set.pockets.length === 4 && set.solids.length > 40, `pockets (4) and solids (${set.solids.length})`);

  // ---- walking in the passage
  const col = set.collision;
  t.ok(pathExists(col, set.anchors.start.position, set.anchors.fuseStand.position, { minX: 0, maxX: 6, minZ: -1.3, maxZ: 1.3 }, 0.28, 0.08), 'start to fuseStand walkable');
  t.ok(pathExists(col, set.anchors.start.position, { x: 24.5, z: 0 }, { minX: 0, maxX: 26, minZ: -1.3, maxZ: 1.3 }, 0.28, 0.1), 'the passage is open through both doorways to the well (nothing jammed)');
  const c2 = walk(col, { x: 27.5, z: 0 }, { x: 1, z: 0 }, 4, 0.28);
  t.ok(c2.x < DROWNED.collapse.x - 0.65, `the collapse still stops a walker (x ${c2.x.toFixed(2)})`);
  t.eq(set.floorAt(10, 0), 0, 'floorAt in the passage: 0');
  t.near(set.floorAt(29.7, STAIR.zc), RISE, 1e-9, 'floorAt on the landing: RISE');
  t.near(set.floorAt(32, STAIR.zc), stairWalkAt(32), 1e-9, 'floorAt on the stair: stairWalkAt');
  void stairStepAt;

  // ---- the boat
  const B = set.boat;
  t.ok(B.object?.isObject3D && B.paddle?.isObject3D && B.paddle.grip?.isObject3D, 'boat.object, paddle, paddle.grip');
  for (const n of ['bow', 'stern', 'edge', 'sternEdge', 'paddleRest']) t.ok(B.anchors[n]?.isObject3D, `boat.anchors.${n}`);
  t.ok(B.half.length === 0.95 && B.half.width === 0.43, 'half { length 0.95, width 0.43 }');
  {
    // its real size, from its geometry in its own frame (righted)
    B.setRighted(1);
    B.object.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(B.object.matrixWorld).invert();
    const box = new THREE.Box3();
    const tmp = new THREE.Box3();
    B.object.traverse((o) => {
      if (!o.isMesh || o.name === 'Boat:collar' || !o.visible || o.parent === set.laylightObj.boatShards) return;
      if (o === set.laylightObj.boatShards) return;
      let p = o;
      let inPaddle = false;
      while (p) {
        if (p === B.paddle) inPaddle = true;
        p = p.parent;
      }
      if (inPaddle) return;
      o.geometry.computeBoundingBox();
      tmp.copy(o.geometry.boundingBox).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      box.union(tmp);
    });
    const wdt = box.max.x - box.min.x;
    const len = box.max.z - box.min.z;
    const hgt = box.max.y - box.min.y;
    t.info(`boat over all: ${len.toFixed(3)} long, ${wdt.toFixed(3)} wide, ${hgt.toFixed(3)} high`);
    t.ok(wdt <= 0.865 && wdt > 0.82, `it is 0.86 wide (${wdt.toFixed(3)})`);
    t.ok(len <= 1.93 && len > 1.88, `it is 1.9 long (${len.toFixed(3)})`);
    t.ok(hgt <= 0.58 && hgt > 0.53, `it is 0.55 high (${hgt.toFixed(3)})`);
    t.ok(DOOR.halfZ * 2 - wdt >= 0.135, `it goes through a 1.0 doorway with ${((DOOR.halfZ * 2 - wdt) / 2 * 100).toFixed(1)} cm each side`);
  }
  // as found and righted
  B.setRighted(0);
  {
    const e = wp(B.anchors.edge);
    const bw = wp(B.anchors.bow);
    t.ok(Math.hypot(e.x - 10.4, e.z + 0.32) < 0.6 && e.y > 0.4, `as found the edge is up at (${e.x.toFixed(2)}, ${e.y.toFixed(2)}, ${e.z.toFixed(2)})`);
    t.ok(bw.y < 0.6, `as found it is face down (the bow anchor, on its floor, is up under its back: y ${bw.y.toFixed(2)})`);
    t.ok(isFree(col, e.x, e.z - 0.3, 0.28), `there is room for the hero at the edge, against the port wall (${e.x.toFixed(2)}, ${(e.z - 0.3).toFixed(2)})`);
    t.ok(set.boatObj.clothes.visible && set.boatObj.materials.cloth.opacity > 0.9, 'the clothes trail out of it as found');
  }
  let maxH = 0;
  let minZ = 9;
  let maxZ = -9;
  for (let k = 0; k <= 1.0001; k += 0.05) {
    B.setRighted(k);
    set.boatObj.hull.updateMatrixWorld(true);
    const bb = new THREE.Box3();
    for (const m of set.boatObj.meshes) if (m.parent === set.boatObj.hull) bb.expandByObject(m);
    set.group.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(set.group.matrixWorld).invert();
    bb.applyMatrix4(inv);
    maxH = Math.max(maxH, bb.max.y);
    minZ = Math.min(minZ, bb.min.z);
    maxZ = Math.max(maxZ, bb.max.z);
  }
  t.ok(minZ > -HZ && maxZ < HZ, `turning over it stays inside the passage (z ${minZ.toFixed(2)} .. ${maxZ.toFixed(2)})`);
  t.info(`turning over, it reaches y ${maxH.toFixed(2)}`);
  B.setRighted(1);
  t.near(B.x, B.RIGHTED.x, 1e-9, `righted at RIGHTED x ${B.RIGHTED.x.toFixed(2)}`);
  t.near(B.z, B.RIGHTED.z, 1e-9, `righted at RIGHTED z ${B.RIGHTED.z.toFixed(2)}`);
  {
    const bw = wp(B.anchors.bow);
    t.ok(bw.y > W.levelAt(bw.x) - 0.2 && bw.y < W.levelAt(bw.x), `righted it floats: its floor (${bw.y.toFixed(2)}) a little under the surface (${W.levelAt(bw.x).toFixed(2)})`);
    t.ok(!set.boatObj.clothes.visible, 'righted: empty, the clothes gone');
  }
  // place, the load, the freeboard, floorY following the water
  B.place(NaN, 0, 0);
  t.near(B.x, B.RIGHTED.x, 1e-9, 'place(NaN) ignored');
  B.place(14, 0, Math.PI / 2, { load: 0, roll: 9, pitch: -9 });
  t.near(B.freeboard, 0.42, 1e-9, 'empty: freeboard 0.42');
  t.ok(set.boatObj.roll === 0.6 && set.boatObj.pitch === -0.6, 'roll / pitch clamp to +-0.6');
  B.place(14, 0, Math.PI / 2, { load: 1, roll: 0, pitch: 0 });
  t.near(B.freeboard, 0.3, 1e-9, 'two aboard: freeboard 0.30');
  B.place(14, 0, Math.PI / 2, { load: 1.5 });
  t.near(B.freeboard, 0.23, 1e-9, 'load 1.5: freeboard 0.23');
  B.place(14, 0, Math.PI / 2, { load: 2 });
  t.near(B.freeboard, 0.16, 1e-9, 'load 2 (swamped): freeboard 0.16');
  B.place(14, 0, Math.PI / 2, { load: 5 });
  t.near(B.freeboard, 0.16, 1e-9, 'load clamps at 2');
  B.place(14, 0, Math.PI / 2, { load: NaN });
  t.near(B.freeboard, 0.16, 1e-9, 'load NaN ignored');
  B.place(14, 0, Math.PI / 2, { load: 1 });
  // the bilge
  fn(B, ['setBilge', 'setHat', 'bail'], 'boat');
  t.eq(B.bilge, 0, 'bilge 0 at the start');
  const sheet = set.boatObj.bilgeSheet;
  t.ok(!sheet.visible, 'bilge 0: hidden');
  B.setBilge(0.7);
  B.setBilge(NaN);
  t.near(B.bilge, 0.7, 1e-9, 'setBilge(NaN) ignored');
  t.ok(sheet.visible && Math.abs(sheet.position.y - (0.025 + 0.02 + 0.14)) < 1e-9, 'bilge 0.7: the sheet at floor + 0.02 + 0.14');
  B.setBilge(5);
  t.eq(B.bilge, 1, 'setBilge clamps high');
  t.ok(sheet.position.y < 0.55 - 0.2, 'full, it is still well inside the hull');
  B.place(14, 0, Math.PI / 2, { load: 2, roll: 0.2, pitch: 0.1 });
  set.boatObj.update(1 / 60, 3);
  {
    // it lies level: its roll and pitch undo the hull's
    sheet.updateWorldMatrix(true, false);
    const n = new THREE.Vector3(0, 1, 0).transformDirection(sheet.matrixWorld);
    const up = new THREE.Vector3(0, 1, 0).transformDirection(set.boatObj.object.parent.matrixWorld);
    const trimUp = new THREE.Vector3(-Math.sin((7 * Math.PI) / 180), Math.cos((7 * Math.PI) / 180), 0).transformDirection(set.group.matrixWorld);
    t.ok(n.angleTo(trimUp) < 0.03, `rolled and pitched, the bilge lies level in the world (${n.angleTo(trimUp).toFixed(3)} rad)`);
    void up;
  }
  B.setBilge(-1);
  t.ok(B.bilge === 0 && !sheet.visible, 'setBilge clamps low, hidden');
  B.setBilge(0.5);
  B.setRighted(1);
  t.eq(B.bilge, 0, 'setRighted resets the bilge');
  // the hat
  t.ok(B.hat?.isObject3D && B.hat.grip?.isObject3D, 'hat with a grip');
  t.eq(B.hatMode, 'boat', "hat 'boat' at the start");
  t.ok(B.hat.parent === set.boatObj.hatRest && set.boatObj.hatRest.parent === set.boatObj.hull, 'in the boat, a child of the hull');
  {
    const hb = new THREE.Box3();
    B.hat.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(B.hat.matrixWorld).invert();
    B.hat.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.computeBoundingBox();
      hb.union(o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)));
    });
    const brim = hb.max.x - hb.min.x;
    const tall = hb.max.y - hb.min.y;
    t.ok(Math.abs(brim - 0.3) < 0.02 && Math.abs(tall - 0.165) < 0.02, `the hat: brim ${brim.toFixed(3)}, ${tall.toFixed(3)} tall`);
    // lying in the boat it is inside the hull, on its floor
    B.place(14, 0, Math.PI / 2, { load: 1 });
    set.boatObj.update(1 / 60, 4);
    set.group.updateMatrixWorld(true);
    const wb = new THREE.Box3().setFromObject(B.hat);
    const bi = new THREE.Matrix4().copy(B.object.matrixWorld).invert();
    wb.applyMatrix4(bi);
    t.ok(wb.min.x > -0.415 && wb.max.x < 0.41 && wb.min.z > -0.95 && wb.min.y > 0.0 && wb.max.y < 0.55, `in the boat it lies inside the hull (${wb.min.toArray().map((v) => v.toFixed(2))} .. ${wb.max.toArray().map((v) => v.toFixed(2))})`);
    t.ok(wb.min.x < -0.2 && wb.min.z < -0.6, 'in the starboard stern corner');
  }
  B.setHat('nonsense');
  t.eq(B.hatMode, 'boat', 'setHat(unknown) ignored');
  B.setHat('hand');
  t.ok(B.hatMode === 'hand' && B.hat.visible && B.hat.parent === set.group && B.hat.position.length() === 0, "'hand': detached at the origin");
  B.setHat('away');
  t.ok(!B.hat.visible, "'away': hidden");
  B.setHat('boat');
  // bailing
  t.noThrow(() => B.bail(NaN), 'bail(NaN)');
  {
    const c0 = set.spray.count;
    const k0 = set._water._kick;
    B.bail(1);
    t.ok(set.spray.count > c0 + 20, `a hatful goes over (${set.spray.count - c0} drops)`);
    const fly = set.spray;
    let side = 0;
    for (let i = 0; i < fly.cap; i++) if (fly.life[i] > 0) side += fly.vel[i * 3 + 2] - 0; // starboard is +z for a bow-forward boat
    t.ok(side > 0, 'over the starboard side');
    const lx = set.boatObj._bail.x;
    const lz = set.boatObj._bail.z;
    t.ok(Math.abs(lx - 14 + 0.5) < 0.1 && Math.abs(lz - (0.43 + 0.6)) < 0.05, `it lands 0.6 m off the side (${lx.toFixed(2)}, ${lz.toFixed(2)})`);
    for (let i = 0; i < 30; i++) set.boatObj.update(1 / 60, 5 + i / 60);
    t.ok(set._water._kick !== k0, 'and rings the water where it lands');
  }
  for (const line of [7.6, 6.0, 4.5]) {
    W.setLine(line);
    for (const load of [0, 0.5, 1]) {
      B.place(16, 0.1, Math.PI / 2, { load });
      const want = W.levelAt(16) - (0.55 - B.freeboard) + 0.025;
      t.near(B.floorY, want, 0.015, `line ${line}, load ${load}: floorY ${B.floorY.toFixed(3)} follows the water (${want.toFixed(3)})`);
    }
  }
  W.setLine(7.6);
  {
    // heads at the second doorway: they clear its top only ducked
    B.place(19, 0, Math.PI / 2, { load: 1 });
    const seated = B.floorY + 0.88;
    const ducked = B.floorY + 0.62;
    t.ok(seated > DOOR.top && ducked < DOOR.top, `at the second doorway a seated head (${seated.toFixed(2)}) hits its top (${DOOR.top}), ducked (${ducked.toFixed(2)}) it clears`);
    t.ok(W.levelAt(19) + B.freeboard < DOOR.top - 0.15, 'the boat itself clears the doorway top');
    B.place(23.0, 0, Math.PI / 2, { load: 1 });
    t.ok(W.levelAt(23) + B.freeboard < H - 0.1, `under the low deck head at x 23 the gunwale (${(W.levelAt(23) + B.freeboard).toFixed(2)}) is under it (${H})`);
    t.ok(W.levelAt(12) - (0.55 - 0.3) > DOOR.sill + 0.05, 'loaded, its keel clears the first doorway\'s sill');
  }
  // the paddle
  B.setPaddle('nonsense');
  t.eq(B.paddleMode, 'boat', 'setPaddle(unknown) ignored');
  t.ok(B.paddle.parent === B.anchors.paddleRest, "'boat': the paddle lies at paddleRest");
  B.setPaddle('hand');
  t.ok(B.paddleMode === 'hand' && B.paddle.visible && B.paddle.parent === set.group, "'hand': handed over, visible");
  B.setPaddle('away');
  t.ok(!B.paddle.visible, "'away': hidden");
  B.setPaddle('boat');
  t.ok(B.paddle.visible && B.paddle.parent === B.anchors.paddleRest, "'boat' again");
  // wash and splash
  t.noThrow(() => {
    B.wash(NaN);
    B.splash(NaN);
  }, 'wash / splash (NaN)');
  const s0 = set.spray.count;
  B.splash(1);
  t.ok(set.spray.count > s0, 'splash throws spray');
  for (let i = 0; i < 90; i++) {
    B.place(14 + i * 0.012, 0, Math.PI / 2, { load: 1 });
    B.wash(0.7);
    set.update(1 / 60, 10 + i / 60);
  }
  t.ok(set._water._u.uKick.value.some((k) => k.z > 9.9), 'moving, it leaves rings in the water');

  // ---- the floaters
  const FL = set.floaters;
  const items = FL.items;
  const KINDS = ['chair', 'suitcase', 'cushion', 'hatbox', 'table', 'trunk', 'deckchair', 'lifebelt', 'bottles'];
  t.ok(items.every((it) => typeof it.id === 'string' && KINDS.includes(it.kind) && it.object?.isObject3D && it.radius > 0.1), `${items.length} floaters: id, kind (${[...new Set(items.map((i) => i.kind))].join(' ')}), object, radius`);
  t.ok(!items.some((it) => it.kind === 'dummy'), 'no dummies afloat (the owner: no figures in the water)');
  {
    // no human figure anywhere in the set: no dummy, mannequin, bust or Humanoid
    let figs = 0;
    set.group.traverse((o) => {
      if (/dumm|mannequin|bust|humanoid|figure/i.test(o.name)) figs++;
    });
    t.eq(figs, 0, 'no human figure anywhere in the set');
  }
  const furn = items.filter((it) => it.x >= 14.5 && it.x <= 18);
  const comp3 = items.filter((it) => it.x > 19.1 && it.x < 25.9);
  t.ok(furn.length >= 2 && furn.length <= 3, `${furn.length} pieces of furniture between x 14.5 and 18`);
  t.ok(comp3.length >= 6 && new Set(comp3.map((i) => i.kind)).size >= 5, `the third compartment has its flotsam (${comp3.map((i) => i.id).join(', ')})`);
  // something in the way of a boat coming straight on through the second doorway (its edge within the boat's half width)
  const nearest3 = Math.min(...comp3.filter((i) => Math.abs(i.z) - i.radius < 0.43).map((d) => d.x));
  t.ok(nearest3 - 19 > 0.9 && nearest3 - 19 < 1.5, `something in the way ${(nearest3 - 19).toFixed(2)} m beyond the second doorway`);
  {
    // each floats the way it would: the trunk low and heavy, a hatbox high and light, a chair mostly under
    const out = (id) => {
      const it = items.find((i) => i.id === id);
      return it.object.position.y + it._s.top - W.levelAt(it.x);
    };
    t.ok(out('trunk') < out('hatbox') && out('trunk') < 0.16, `the trunk rides lower (${out('trunk').toFixed(2)} out) than a hatbox (${out('hatbox').toFixed(2)})`);
    t.ok(items.find((i) => i.id === 'chair2')._s.lift < -0.1, 'the chair on its side is mostly under');
  }
  t.ok(set.floatersObj.overlaps() < 1e-6 && set.floatersObj.wallGap() < 1e-6, 'none overlap or touch a wall at the start');
  {
    // a boat (a disc as wide as it) can thread from the first doorway to the well among them
    const c = new CollisionWorld();
    for (const b of col.boxes) if (b.blocksPlayer) c.addBox({ min: b.min, max: b.max, tag: b.tag });
    for (const it of items) c.addBox({ min: [it.x - it.radius * 0.8, -1, it.z - it.radius * 0.8], max: [it.x + it.radius * 0.8, 9, it.z + it.radius * 0.8], tag: 'f' });
    t.ok(pathExists(c, { x: 12.6, z: 0 }, { x: 24.5, z: 0 }, { minX: 12.3, maxX: 25, minZ: -1.3, maxZ: 1.3 }, 0.43, 0.05), 'a boat 0.86 wide can thread its way past them all to the well');
    const wall = new CollisionWorld();
    for (const b of col.boxes) if (b.blocksPlayer) wall.addBox({ min: b.min, max: b.max, tag: b.tag });
    for (const it of furn) wall.addBox({ min: [it.x - it.radius, -1, it.z - it.radius], max: [it.x + it.radius, 9, it.z + it.radius], tag: 'f' });
    let blocked = 0;
    for (let z = -0.6; z <= 0.6; z += 0.3) {
      const e = walk(wall, { x: 12.6, z }, { x: 1, z: 0 }, 6.2, 0.43);
      if (e.x < 18.5) blocked++;
    }
    t.ok(blocked >= 2, `in the second compartment a boat going straight runs into something (${blocked} of 5 straight lines)`);
  }
  t.eq(FL.nearest(NaN, 0), null, 'nearest(NaN) null');
  const nr = FL.nearest(20.0, 0.3);
  t.ok(nr && items[nr.index].id === 'table' && Math.abs(nr.distance - (Math.hypot(items[nr.index].x - 20, items[nr.index].z - 0.3) - items[nr.index].radius)) < 1e-9, 'nearest() finds the table, distance to its edge');
  const out = { index: -1, distance: 0 };
  t.ok(FL.nearest(15, 0.5, out) === out && items[out.index].id === 'chair', 'nearest(x, z, out) fills out');
  // rise and fall with the water; heads never in the deck head
  {
    const y0 = items.map((it) => it.object.position.y);
    W.setLine(6.6);
    set.update(1 / 60, 20);
    const dy = items.map((it, i) => it.object.position.y - y0[i]);
    const capped = (it) => it.object.position.y >= H - it._s.top - 0.021;
    t.ok(dy.every((v, i) => capped(items[i]) || Math.abs(v - 0.1228) < 0.03), `they rise with the water (${dy.map((v) => v.toFixed(2)).join(' ')}), as far as the deck head lets them`);
    let worst = -9;
    for (const line of [7.6, 6, 5, 4]) {
      W.setLine(line);
      set.update(1 / 60, 21);
      for (const d of items) worst = Math.max(worst, d.object.position.y + d._s.top - H);
    }
    t.ok(worst <= 0, `nothing afloat ever goes into the deck head (worst ${(worst * 100).toFixed(1)} cm)`);
    W.setLine(7.6);
    set.update(1 / 60, 22);
  }
  // shoves
  const ci = items.findIndex((i) => i.id === 'chair');
  FL.shove(ci, NaN, 0);
  t.ok(items[ci].x === 14.9, 'shove(NaN) ignored');
  const x0c = items[ci].x;
  FL.shove(ci, 0.8, 0, 1);
  await simulate(1, (dt, time) => FL.update(dt, 30 + time));
  t.ok(items[ci].x > x0c + 0.2, `a shove sends it drifting (${(items[ci].x - x0c).toFixed(2)} m)`);
  await simulate(12, (dt, time) => FL.update(dt, 31 + time));
  const xs = items[ci].x;
  await simulate(1, (dt, time) => FL.update(dt, 44 + time));
  t.ok(Math.abs(items[ci].x - xs) < 0.01, 'and then it slows down and stops');
  {
    let wo = 0;
    let wg = 0;
    for (let k = 0; k < 600; k++) {
      const i = k % items.length;
      FL.shove(i, Math.sin(k * 1.7) * 1.6, Math.cos(k * 2.3) * 1.6, Math.sin(k) * 2);
      FL.update(1 / 60, 50 + k / 60);
      wo = Math.max(wo, set.floatersObj.overlaps());
      wg = Math.max(wg, set.floatersObj.wallGap());
    }
    t.ok(wo < 0.02, `floaters never overlap after many shoves (worst ${(wo * 100).toFixed(1)} cm)`);
    t.ok(wg < 0.005, `nor go into a wall or a bulkhead (worst ${(wg * 100).toFixed(1)} cm)`);
    t.ok(items.every((it) => BULKHEADS.filter((b) => b < it.x).length === BULKHEADS.filter((b) => b < it._s.x).length), 'each keeps to its compartment');
  }
  FL.reset();
  t.ok(items.every((it) => it.x === it._s.x && it.z === it._s.z), 'reset() puts them back');

  // ---- the lay-light
  const LY = set.laylight;
  t.ok(LY.anchor?.isObject3D && LY.rim?.isObject3D, 'laylight.anchor, rim');
  t.near(LY.anchor.position.y, LAYLIGHT.glass - 0.005, 1e-9, 'anchor: the glass underside (2.845)');
  t.ok(Math.abs(LY.rim.position.y - (LAYLIGHT.lip + 0.012)) < 1e-9 && LY.rim.position.x > LAYLIGHT.x1 && LY.rim.position.x < LAYLIGHT.x1 + 0.1, `rim on the forward edge, on the low lip (${LY.rim.position.toArray().map((v) => v.toFixed(3))})`);
  t.ok(LAYLIGHT.lip < LAYLIGHT.coaming - 0.05 && LAYLIGHT.lip >= LAYLIGHT.glass, 'the forward lip is lower than the rest of the coaming, not below the glass');
  t.ok(LY.cracks === 0 && !LY.broken, 'whole at the start');
  t.eq(LY.hit(), 1, 'hit: starred (1)');
  t.eq(LY.hit(), 2, 'hit: cracked across (2)');
  t.eq(LY.hit(), 2, 'hit again: still 2');
  // under it, the boat (two aboard)
  B.place(24.5, 0, Math.PI / 2, { load: 1 });
  set.update(1 / 60, 60);
  W.setLine(7.6);
  near(airAt(24.5, 0, 3.0), H + (24.5 - WELL.x0) * TAN, 'whole, at line 3 the well still holds its trapped air');
  const secs = LY.break();
  t.ok(secs > 0 && LY.broken && W.wellOpen && set.pockets.find((p) => p.id === 'well').open, `break(): ${secs} s, broken, the well open`);
  t.eq(LY.break(), 0, 'break() again: 0');
  t.eq(LY.hit(), 2, 'hit once broken: nothing');
  await simulate(secs + 0.3, (dt, time) => set.update(dt, 61 + time));
  const lo = set.laylightObj;
  t.ok(Array.from(lo._state).every((s) => s === 0), 'every piece has come down and settled');
  t.ok(lo.boatShards.count > 0, `pieces fell into the boat (${lo.boatShards.count})`);
  W.setLine(3.0);
  near(W.airAt(24.5, 0), sea(24.5, 3.0), 'open, at line 3 the well holds the sea itself, past the deck head');
  t.ok(sea(24.5, 3.0) > RISE, 'and the sea stands over the deck above there');
  W.setLine(7.6);

  // ---- the deck above
  const UP = set.upper;
  t.ok(UP.collision instanceof CollisionWorld && UP.collision !== col && UP.collision.bounds, 'upper.collision: its own CollisionWorld, bounds set');
  t.eq(UP.floorY, 2.6, 'upper.floorY 2.6');
  for (const n of ['out', 'tom', 'doorStand']) {
    const a = UP.anchors[n];
    t.ok(a?.isObject3D && Math.abs(a.position.y - 2.6) < 1e-9, `upper.anchors.${n} on the deck above`);
    t.ok(isFree(UP.collision, a.position.x, a.position.z, n === 'tom' ? 0.2 : 0.28), `${n} is free floor`);
  }
  const ucol = UP.collision;
  const ub = { minX: UPPER.x0, maxX: UPPER.x1, minZ: UPPER.z0, maxZ: UPPER.z1 };
  t.ok(pathExists(ucol, UP.anchors.out.position, UP.anchors.doorStand.position, ub, 0.28, 0.05), 'a path from out to doorStand');
  {
    let inside = 0;
    for (let x = LAYLIGHT.x0 + 0.05; x < LAYLIGHT.x1; x += 0.2) for (let z = LAYLIGHT.z0 + 0.05; z < LAYLIGHT.z1; z += 0.2) if (isFree(ucol, x, z, 0.2)) inside++;
    t.eq(inside, 0, 'the opening cannot be walked into');
    const e = walk(ucol, UP.anchors.out.position, { x: -1, z: 0 }, 2, 0.28);
    t.ok(e.x > LAYLIGHT.x1 + 0.08, `walking aft from out stops at the coaming (x ${e.x.toFixed(2)})`);
  }
  const dd = walk(ucol, UP.anchors.doorStand.position, { x: 1, z: 0 }, 2, 0.28);
  t.ok(dd.x < UPPER.x1, `the shut door stops a walker (x ${dd.x.toFixed(2)})`);
  set.door.setOpen(1);
  t.ok(!ucol.getByTag('wirelessDoor')[0].enabled && !set.solids.find((s) => s.id === 'wirelessDoor').enabled, 'open: the door collider and solid are off');
  set.door.setOpen(0);
  t.ok(ucol.getByTag('wirelessDoor')[0].enabled, 'shut again: on');

  // ---- low things
  t.ok(Array.isArray(set.lowThings) && set.lowThings.length >= 1, 'lowThings');
  for (const lt of set.lowThings) t.near(lt.y - W.levelAt(lt.x), 0.75, 0.05, `the low thing at x ${lt.x}: ${(lt.y - W.levelAt(lt.x)).toFixed(2)} over the water`);

  // ---- the circuits: the W.T. door, the pump, the junction box, the labels
  {
    const labels = Object.fromEntries(set.fuses.switches.map((s) => [s.id, s.label]));
    t.ok(labels[3] === 'LIGHTING MAIN' && labels[7] === 'BILGE PUMP MOTOR' && labels[11] === 'W.T. DOOR MAGNET', 'the board names circuits 3, 7, 11');
    t.ok(labels[5] === 'WHISTLE AND SIREN' && labels[9] === 'LOUNGE GRAMOPHONE' && labels[12] === 'EMERGENCY LIGHTING DO NOT PULL', 'and the others as before');
    const D2 = set.wtDoor;
    fn(D2, ['setShut', 'release', 'setLeak', 'surge'], 'wtDoor');
    t.ok(D2.anchor?.isObject3D && D2.shut === 0, 'wtDoor: open at the start, an anchor');
    D2.setShut(0.3);
    D2.setShut(NaN);
    t.near(D2.shut, 0.3, 1e-9, 'wtDoor.setShut(NaN) ignored');
    D2.setShut(5);
    t.eq(D2.shut, 1, 'setShut clamps high');
    D2.setShut(-1);
    t.eq(D2.shut, 0, 'setShut clamps low');
    // open, the leaf keeps clear of the doorway for a boat 0.86 wide; shut, it lies across it
    const leafBox = () => {
      set.group.updateMatrixWorld(true);
      const bb = new THREE.Box3();
      set.wtDoorObj.leaf.traverse((o) => o.isMesh && bb.expandByObject(o));
      return bb.applyMatrix4(new THREE.Matrix4().copy(set.group.matrixWorld).invert());
    };
    const ob = leafBox();
    t.ok(ob.min.z > 0.43 + 0.05 && ob.max.z < HZ, `open, the leaf is clear of the doorway (z ${ob.min.z.toFixed(2)} .. ${ob.max.z.toFixed(2)})`);
    D2.setShut(1);
    const sb = leafBox();
    t.ok(sb.min.z < -DOOR.halfZ && sb.max.z > DOOR.halfZ && sb.max.y > DOOR.top, 'shut, it covers the doorway');
    const a0 = wp(D2.anchor);
    t.ok(Math.abs(a0.y - (W.levelAt(a0.x) + 0.5)) < 0.05, `its anchor is 0.5 m over the water (${a0.y.toFixed(2)})`);
    D2.setLeak(1);
    set.update(1 / 60, 70);
    t.ok(set.wtDoorObj.jets.visible, 'shut with a leak: the jets show');
    D2.setShut(0.5);
    set.update(1 / 60, 70.1);
    t.ok(!set.wtDoorObj.jets.visible, 'half open: no jets');
    D2.setLeak(0);
    D2.release();
    t.ok(D2.released, 'release()');
    const c0 = set.spray.count;
    D2.surge(1);
    t.ok(set.spray.count > c0, 'surge throws water through the doorway');
    D2.setShut(0);
    // the floaters keep off the leaf
    t.ok(set.floatersObj.segments.length === 1, 'the leaf is an obstacle for the floaters');
    const P2 = set.pump;
    fn(P2, ['setRunning'], 'pump');
    t.ok(P2.running === false, 'pump stopped at the start');
    P2.setRunning(true);
    for (let i = 0; i < 90; i++) set.update(1 / 60, 71 + i / 60);
    t.ok(P2.running && set.pumpObj._run > 0.9 && set.pumpObj.lampMat.color.r > 1, 'running: up to speed, the pilot lamp lit');
    t.ok(isFree(col, set.anchors.fuseStand.position.x, set.anchors.fuseStand.position.z, 0.28), 'fuseStand still free beside the pump');
    const b0 = set._bubbles.count;
    P2.setRunning(false);
    t.ok(!P2.running && set._bubbles.count > b0, 'stopped: the grating bubbles');
    const J = set.junction;
    fn(J, ['setFlooded'], 'junction');
    t.ok(J.x > 6.5 && J.x < 7.6 && J.floodLine < J.x && Math.abs(W.levelAt(J.x) - 0) < 1e-9, `the junction box at x ${J.x}, just aft of the water's edge (floods at line ${J.floodLine.toFixed(2)})`);
    const s0 = set.cableObj.sparks.count;
    J.setFlooded(true);
    for (let i = 0; i < 10; i++) set.update(1 / 60, 75 + i / 60);
    t.ok(J.flooded && set.cableObj.sparks.count > s0, 'flooded: it sparks');
    J.setFlooded(false);
    t.ok(!J.flooded, 'setFlooded(false)');
    set.lamps.setEmergency(0);
    t.ok(set.lampsObj.emergencyLights.every((l) => l.intensity === 0 && l.visible), 'lamps.setEmergency(0) puts the green lamps out');
    set.lamps.setEmergency(1);
  }

  // ---- update no-op
  {
    const snap = () => JSON.stringify([items.map((d) => [d.x, d.z, d.yaw]), set.cableObj.sparks.count, set.spray.count, B.floorY]);
    const sn = snap();
    set.update(0, 1);
    set.update(-1, 1);
    set.update(NaN, 1);
    t.eq(snap(), sn, 'update(0 / negative / NaN) changes nothing');
  }

  // ---- budgets
  set.group.updateMatrixWorld(true);
  const cnt = t.count(set.group);
  let calls = 0;
  let tris = 0;
  set.group.traverse((o) => {
    if (!(o.isMesh || o.isPoints || o.isLine) || !o.visible) return;
    calls++;
    if (o.isPoints || o.isLine) return;
    const g = o.geometry;
    let k = g.index ? g.index.count / 3 : g.attributes.position.count / 3;
    if (o.isInstancedMesh) k *= o.count;
    if (g.isInstancedBufferGeometry) k *= g.instanceCount;
    tris += k;
  });
  t.info(`drowned: ${cnt.meshes} meshes, ${Math.round(tris)} triangles (points and lines not counted), ${calls} draw calls at most (+1 render of the mirror)`);
  t.ok(tris <= 95000, `triangle budget (<= 95k), got ${Math.round(tris)}`);
  t.ok(calls <= 80, `draw-call budget (<= 80), got ${calls}`);

  // ---- dispose
  const geos = new Set();
  const mats = new Set();
  const texs = new Set();
  B.setPaddle('hand');
  set.group.traverse((o) => {
    if (o.geometry) geos.add(o.geometry);
    if (o.material) for (const m of [].concat(o.material)) mats.add(m);
  });
  for (const m of mats) {
    for (const v of Object.values(m)) if (v && v.isTexture) texs.add(v);
    if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u?.value?.isTexture) texs.add(u.value);
    if (m.userData?.uniforms) for (const u of Object.values(m.userData.uniforms)) if (u?.value?.isTexture) texs.add(u.value);
  }
  const pending = new Set([...geos, ...mats, ...texs]);
  for (const r of pending) r.addEventListener('dispose', () => pending.delete(r));
  const parent = new THREE.Group();
  parent.add(set.group);
  t.noThrow(() => set.dispose(), 'dispose');
  t.eq(pending.size, 0, `dispose released every geometry / material / texture (${geos.size} / ${mats.size} / ${texs.size}); left: ${[...pending].map((o) => o.name || o.type).slice(0, 6).join(', ')}`);
  t.ok(set.group.parent === null, 'dispose detaches the group');
  void GALLEY;
}
