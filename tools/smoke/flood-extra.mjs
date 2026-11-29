// Extra tests for world/flood: depth consistency, surge, debris behaviour, leaks and cleanup.

import { FloodWater } from '../../src/world/flood/FloodWater.js';
import { applyAttitude } from '../../src/core/attitude.js';
import { DEG } from '../../src/core/mathx.js';
import { CABIN } from '../../src/config.js';
import { simulate } from './_util.mjs';

export default async function (t) {
  const { THREE } = t;
  const scene = new THREE.Scene();
  const room = new THREE.Group();
  scene.add(room);
  applyAttitude(room, 4 * DEG, 1.5 * DEG);
  const flood = new FloodWater(t.game(), { room });
  scene.add(flood.group);
  const baseChildren = flood.group.children.length;

  // ---- depth: depthAt == surfaceY - floorY everywhere, also while a surge is running
  flood.setLevel(0.4);
  flood.surge(1);
  await simulate(0.6, (dt, time) => flood.update(dt, time));
  let worst = 0;
  for (let i = 0; i < 50; i++) {
    const x = -2.5 + (i % 10) * 0.55;
    const z = -2.1 + Math.floor(i / 10) * 1.0;
    const expect = Math.max(0, flood.surfaceY(x, z) - flood.floorY(x, z));
    worst = Math.max(worst, Math.abs(expect - flood.depthAt(x, z)));
  }
  t.ok(worst < 1e-9, `depthAt matches surfaceY - floorY (worst ${worst})`);

  // the surge front lifts the water where it passes, then the room settles back to the set level
  const r = flood.wave.surgeFront.radius;
  const fx = CABIN.door.centerX;
  const fz = Math.min(CABIN.halfZ - 0.1, CABIN.door.wallZ + r);
  t.ok(flood.surfaceY(fx, fz) > 0.4 + 0.02, 'the surge ridge raises the surface where it passes');
  await simulate(6, (dt, time) => flood.update(dt, time));
  t.near(flood.surfaceY(0, 0), 0.4, 0.02, 'after the surge the surface settles back to the set level');

  // ---- underwater test respects the flooded area
  flood.setLevel(1.0);
  flood.update(1 / 60, 0);
  t.ok(flood.isUnderwater(new THREE.Vector3(0, 0.3, 0)), 'inside the cabin below the surface is underwater');
  t.ok(!flood.isUnderwater(new THREE.Vector3(4, 0.3, 0)), 'inside the neighbouring cabin (outside the flood area) is not');
  t.ok(flood.isUnderwater(new THREE.Vector3(-4, 0.2, -3.1)), 'the corridor floods too');

  // ---- debris
  applyAttitude(room, 3 * DEG, 1 * DEG);
  const cabin = new THREE.Group();
  room.add(cabin);
  const mk = (x, y, z, radius, floatHeight = 0.02) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    cabin.add(o);
    return { object: o, restY: y, floatHeight, radius };
  };
  const onBed = mk(1.4, CABIN.bed.mattressTopY + 0.04, 1.7, 0.12);
  const nearWardrobe = mk(1.6, 0.05, -1.5, 0.15);
  const twinA = mk(-0.5, 0.05, 0.3, 0.15);
  const twinB = mk(-0.45, 0.05, 0.32, 0.15);
  flood.setFloatables([onBed, nearWardrobe, twinA, twinB]);

  flood.setLevel(0.35);
  await simulate(3, (dt, time) => flood.update(dt, time));
  t.near(onBed.object.position.y, onBed.restY, 1e-9, 'a prop on the bed is untouched while the water is below the mattress');
  t.near(onBed.object.position.x, 1.4, 1e-9, 'and it has not drifted');

  flood.setLevel(0.75);
  let inWardrobe = false;
  let tilted = 0;
  const up = new THREE.Vector3();
  const wf = CABIN.furniture.wardrobe;
  await simulate(25, (dt, time) => {
    flood.update(dt, time);
    const p = nearWardrobe.object.position;
    if (p.x > wf.minX && p.x < wf.maxX && p.z > wf.minZ && p.z < wf.maxZ) inWardrobe = true;
    nearWardrobe.object.updateMatrixWorld(true);
    up.set(0, 1, 0).applyQuaternion(nearWardrobe.object.getWorldQuaternion(new THREE.Quaternion()));
    tilted = Math.max(tilted, Math.acos(Math.min(1, up.y)));
  });
  t.ok(!inWardrobe, 'a floating prop never enters the wardrobe footprint');
  t.ok(tilted < 0.2, `a floating prop stays roughly level with the world (max tilt ${tilted.toFixed(3)} rad)`);
  const gap = twinA.object.position.distanceTo(twinB.object.position);
  t.ok(gap >= (twinA.radius + twinB.radius) * 0.85, `overlapping props push apart (gap ${gap.toFixed(2)})`);
  t.ok(onBed.object.position.y > CABIN.bed.mattressTopY, 'the bed prop floats once the water is over the mattress');

  // ---- leaks: droplets appear, remove() cleans up its meshes
  const jet = flood.addLeak({
    kind: 'jet',
    position: new THREE.Vector3(-1.06, 1.25, -2.18),
    direction: new THREE.Vector3(0, 0, 1),
    strength: 1,
  });
  const sheet = flood.addLeak({ kind: 'sheet', position: new THREE.Vector3(-1.5, 1.0, -2.1), direction: new THREE.Vector3(0, 0, 1), width: 0.6 });
  await simulate(1.5, (dt, time) => flood.update(dt, time));
  t.ok(flood.drops.count > 20, `a jet throws droplets (${flood.drops.count} live)`);
  t.ok(flood.group.children.length > baseChildren, 'leaks add their stream meshes under flood.group');
  jet.remove();
  sheet.remove();
  jet.remove();
  t.eq(flood.group.children.length, baseChildren, 'remove() takes the stream meshes away (and is idempotent)');

  // ---- wading bodies reach the shader (contact ring, bow wave, V wake)
  for (let i = 0; i < 10; i++) {
    flood.wake(0.2 - i * 0.02, 0.1, 1.2);
    flood.update(1 / 60, i / 60);
  }
  const body = flood.material.uniforms.uBody.value[0];
  t.ok(body.w > 0.1 && Math.abs(body.x - 0.02) < 1e-6, `a wading body is uploaded with its speed (${body.w.toFixed(2)})`);
  t.near(Math.sin(body.z), -1, 1e-3, 'and with its heading (moving toward -X)');
  await simulate(1, (dt, time) => flood.update(dt, time));
  t.ok(flood.material.uniforms.uBody.value.every((b) => b.w < 0), 'a body that stops calling wake() drops out');

  // ---- light: the nightstand lamp follows the key while it is warm, goes dark on the emergency lamp
  flood.update(1 / 60, 0);
  t.ok(flood.light.bedsideRadiance.r > 0.1, 'the nightstand lamp glows on the water by default');
  t.noThrow(() => flood.setLight({ color: 0xff3a22, intensity: 0.4 }), 'setLight');
  flood.update(1 / 60, 0);
  t.ok(flood.light.bedsideRadiance.r === 0, 'switching to the emergency colour turns the nightstand glow off');
  flood.setLight({ bedside: 0.5 });
  flood.update(1 / 60, 0);
  t.ok(flood.light.bedsideRadiance.r > 0, 'bedside can be set explicitly');
  t.ok(flood.doorOpen === true && flood.material.uniforms.uDoorOpen.value === 1, 'surge() marks the doorway open');
  const n = t.count(flood.group);
  t.ok(n.triangles < 10000, `flood stays well inside the triangle budget (${n.triangles})`);
  flood.dispose();
  t.ok(!flood.group.parent, 'dispose detaches the group');
}
