// Contract tests for the set of Part 9, "The Flare" (world/iceshelf/): the shelf and its edge, the Meridian's paint on
// the wall at the waterline, the last boat against the ice with its locker (the pistol and two cartridges) and the
// parrot, the helicopter and its ladder, the flare, and that it all builds, updates and goes.

import * as THREE from 'three';
import { ICESHELF } from '../../src/config.js';
import { IceShelf } from '../../src/world/iceshelf/IceShelf.js';
import { RUNG } from '../../src/world/iceshelf/Helicopter.js';

export default async function (t) {
  const g = t.game();
  let set = null;
  t.noThrow(() => (set = new IceShelf(g)), 'the set builds');
  if (!set) return;
  const scene = new THREE.Scene();
  set.attach(scene);
  const S = ICESHELF;
  t.near(set.groundAt(S.edgeX + 0.3, S.climbZ), S.top, 0.12, 'the top just inside the climb is the shelf top');
  t.ok(set.groundAt(S.edgeX - 0.3, S.climbZ) === -Infinity, 'just outside it, the sea');
  t.ok(set.onShelf(S.edgeX + 2, S.climbZ) && !set.onShelf(S.edgeX - 1, S.climbZ), 'walkable inside the edge, not off it');
  const wx = [0.5, 1.5, 2.5].map((y) => set.wallX(S.climbZ, y));
  t.ok(wx.every((x) => x > S.edgeX - 0.5 && x < S.edgeX) && Math.max(...wx) - Math.min(...wx) < 0.3, `the wall Ward climbs stands near upright just in front of the edge (${wx.map((x) => x.toFixed(2))})`);
  // the paint on the wall
  const pos = set.paint.mesh.geometry.attributes.position;
  let off = 0;
  for (let i = 0; i < pos.count; i += 5) off = Math.max(off, Math.abs(pos.getX(i) + 0.025 - set.wallX(pos.getZ(i), pos.getY(i))));
  t.ok(off < 0.01, `the paint lies on the face of the ice (${off.toFixed(3)} m)`);
  // the boat against the ice
  for (let i = 0; i < 60; i++) set.update(1 / 60, i / 60, null);
  const box = new THREE.Box3().setFromObject(set.floater.mesh);
  let faceMin = Infinity;
  for (let z = box.min.z; z <= box.max.z; z += 0.1) for (let y = box.min.y; y <= box.max.y; y += 0.1) faceMin = Math.min(faceMin, set.wallX(z, y));
  t.ok(box.max.x < faceMin && box.max.x > faceMin - 0.35, `the boat lies against the wall, not in it (her side at x ${box.max.x.toFixed(2)}, the ice at ${faceMin.toFixed(2)})`);
  const L = set.boat.locker;
  const stand = set.boatPoint(L.standLocal, new THREE.Vector3());
  const h = L.edge.y - stand.y;
  const ahead = Math.hypot(L.edge.x - stand.x, L.edge.z - stand.z);
  t.ok(h > 0.7 && h < 0.9 && ahead > 0.4 && ahead < 0.6, `the locker's lid at ${h.toFixed(2)} m, ${ahead.toFixed(2)} m ahead of where Ward stands to lift it`);
  const e0 = L.edge.clone();
  L.setOpen(1);
  t.ok(L.edge.y > e0.y + 0.2, 'opening it lifts its front edge');
  L.setOpen(0);
  t.ok(set.boat.pistol && set.boat.cartridges.length === 2, 'the pistol and two cartridges are in it');
  set.boat.pistol.setOpen(1);
  t.ok(set.boat.pistol.hinge.rotation.x > 0.5, 'the pistol breaks open');
  t.ok(!set.parrot || set.parrot.group.parent === set.floater.object, 'the parrot rides in the boat');
  // the helicopter and its ladder
  set.heli.group.position.set(10, 16, 6);
  set.heli.ladder.length = 12;
  set.update(1 / 60, 0, null);
  const r0 = set.heli.ladder.rung(0, new THREE.Vector3());
  const r1 = set.heli.ladder.rung(1, new THREE.Vector3());
  t.near(r0.y - r1.y, RUNG, 0.02, 'rungs a hand apart down the ladder');
  set.flare.fire(new THREE.Vector3(5, 3.5, 0), new THREE.Vector3(0, 1, 0.2).normalize());
  let top = 0;
  let lit = 0;
  for (let i = 0; i < 60 * 15; i++) {
    set.update(1 / 60, i / 60, null);
    top = Math.max(top, set.flare.pos.y);
    lit = Math.max(lit, set.flare.light.intensity);
  }
  t.ok(top > 40 && top < 120 && lit > 100, `the flare climbs to ${top.toFixed(0)} m and lights up`);
  t.ok(!set.flare.alive && set.flare.light.intensity === 0, 'and burns out');
  set.setRed(1);
  t.ok(set.sea.ambient.color.r > set.sea.ambient.color.b * 1.5, 'the red over everything');
  set.setRed(0);
  const c = t.count(set.group);
  t.info(`${c.meshes} meshes, ${c.triangles} triangles`);
  t.ok(c.triangles < 400000, 'within budget');
  t.noThrow(() => set.dispose(), 'disposes');
}
