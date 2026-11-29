// Contract tests for the shared core (collision, particles, attitude maths, input).

import { CollisionWorld } from '../../src/core/collision.js';
import { ParticleSystem, Emitter } from '../../src/core/particles.js';
import { applyAttitude, floorWorldY, waterDepthAt, floodLevelAt, attitudeAt } from '../../src/core/attitude.js';
import { piecewise, RNG, angleDelta, DEG } from '../../src/core/mathx.js';
import { Input } from '../../src/core/Input.js';
import { AdaptiveResolution } from '../../src/core/perf.js';
import { FLOOD } from '../../src/config.js';

export default async function (t) {
  const { THREE } = t;

  // ---- collision
  const w = new CollisionWorld();
  w.addBox({ min: [1, 0, -1], max: [2, 2, 1], tag: 'wall' });
  const p = { x: 0.9, y: 0, z: 0 };
  t.ok(w.resolveCircle(p, 0.3), 'circle overlapping a box is resolved');
  t.near(p.x, 0.7, 1e-6, 'circle pushed out along -x');
  const inside = { x: 1.1, y: 0, z: 0 };
  w.resolveCircle(inside, 0.3);
  t.near(inside.x, 0.7, 1e-6, 'centre inside a box exits through the nearest face');
  t.near(w.raycast({ x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }), 1, 1e-6, 'ray hits the box at distance 1');
  t.ok(w.raycast({ x: 0, y: 3, z: 0 }, { x: 1, y: 0, z: 0 }) === Infinity, 'ray above the box misses');
  t.near(w.cameraDistance({ x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, 3, 0.2), 0.8, 1e-6, 'camera stops short of the wall');
  w.setEnabled('wall', false);
  t.ok(w.raycast({ x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }) === Infinity, 'disabled boxes are ignored');

  // ---- particles
  const ps = new ParticleSystem({ capacity: 4 });
  let accepted = 0;
  for (let i = 0; i < 6; i++) if (ps.emit({ position: [0, 0, 0], velocity: [1, 0, 0], life: 0.5 })) accepted++;
  t.eq(accepted, 4, 'pool refuses particles beyond capacity');
  ps.update(0.25);
  t.eq(ps.count, 4, 'particles alive mid-life');
  ps.update(0.3);
  t.eq(ps.count, 0, 'particles die at end of life');
  let spawned = 0;
  const em = new Emitter(ps, 10, () => spawned++);
  em.update(0.55);
  t.eq(spawned, 5, 'emitter spawns rate * dt');

  // ---- attitude
  const room = new THREE.Object3D();
  applyAttitude(room, 4 * DEG, 0);
  t.ok(floorWorldY(room, 0, 2) < floorWorldY(room, 0, -2), 'list to starboard lowers the +Z side');
  t.ok(waterDepthAt(room, 0.5, 0, 2) > waterDepthAt(room, 0.5, 0, -2), 'water is deeper on the low side');
  applyAttitude(room, 0, 2 * DEG);
  t.ok(floorWorldY(room, 2, 0) < floorWorldY(room, -2, 0), 'trim by the bow lowers the +X end');
  t.near(floodLevelAt(0), FLOOD.timeline[0][1], 1e-9, 'flood timeline start');
  t.ok(floodLevelAt(100) > floodLevelAt(10), 'flood rises');
  t.ok(attitudeAt(300).list > attitudeAt(0).list, 'list grows');

  // ---- maths
  t.near(piecewise([[0, 0], [10, 5]], 4), 2, 1e-9, 'piecewise interpolates');
  t.near(angleDelta(3, -3), 2 * Math.PI - 6, 1e-9, 'angleDelta takes the short way round');
  const a = new RNG(5);
  const b = new RNG(5);
  t.eq(a.next(), b.next(), 'RNG is deterministic');

  // ---- input
  const input = new Input();
  input.simulate('KeyW', true);
  t.ok(input.isDown('forward') && input.wasPressed('forward'), 'KeyW maps to forward');
  t.near(input.axis().y, 1, 1e-9, 'axis forward');
  input.endFrame();
  t.ok(input.isDown('forward') && !input.wasPressed('forward'), 'edge clears at end of frame, hold persists');
  input.simulate('ArrowLeft', true);
  t.ok(input.isDown('left'), 'arrow keys are bound');
  for (let i = 0; i < 3; i++) {
    input.simulate('KeyF', true);
    input.simulate('KeyF', false);
  }
  t.eq(input.pressCount('interact'), 3, 'pressCount counts distinct presses within a frame');
  input.consume('interact');
  t.eq(input.pressCount('interact'), 0, 'consume swallows presses');
  input.reset();
  input.simulate('Escape', true);
  t.ok(input.wasPressed('pause') && !input.wasPressed('skip'), 'Escape pauses and never skips (B3)');
  input.simulate('Enter', true);
  t.ok(input.wasPressed('skip') && input.wasPressed('confirm'), 'Enter skips and confirms');
  input.reset();
  input.simulate('ShiftLeft', true);
  t.ok(input.isDown('run') && input.isDown('brace'), 'run and brace both follow Shift');
  t.ok(!input.isDown('jump'), 'Shift does not jump');
  input.simulate('ShiftLeft', false);
  input.simulate('ShiftRight', true);
  t.ok(input.isDown('run') && input.isDown('brace'), 'the right Shift key works too');
  input.reset();
  input.simulate('Space', true);
  t.ok(input.wasPressed('jump') && !input.isDown('run'), 'Space jumps and no longer runs');
  // keys typed into a text field belong to the field (trap T1): not recorded, not prevented
  const typed = (code, tagName, extra = {}) => {
    let prevented = false;
    const e = { code, repeat: false, target: { tagName, ...extra }, preventDefault: () => (prevented = true) };
    input._onKeyDown(e);
    return prevented;
  };
  input.reset();
  for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyM', 'KeyP', 'Space', 'Enter', 'Escape', 'ShiftLeft']) {
    t.ok(!typed(code, 'INPUT'), `${code} typed into a text field is not prevented`);
  }
  t.ok(!input.isDown('forward') && !input.wasPressed('mute') && !input.wasPressed('pause') && !input.wasPressed('confirm') && !input.anyPressed(), 'nothing typed into a text field reaches the game');
  t.ok(!typed('KeyM', 'TEXTAREA') && !typed('KeyM', 'SELECT') && !typed('KeyM', 'DIV', { isContentEditable: true }), 'textarea, select and content-editable count as text fields');
  t.ok(!input.wasPressed('mute'), 'M typed into any of them does not mute');
  t.ok(typed('KeyW', 'CANVAS') && input.isDown('forward'), 'a key pressed on the canvas is recorded and prevented');
  t.ok(typed('Space', 'BUTTON') && input.wasPressed('jump'), 'a key pressed on a button still reaches the game');
  input.reset();
  // a key that went down in the game and comes up inside a field must not stay held
  typed('Enter', 'BUTTON');
  t.ok(input.isDown('confirm'), 'Enter is held');
  input._onKeyUp({ code: 'Enter', target: { tagName: 'INPUT' } });
  t.ok(!input.isDown('confirm'), 'its key-up inside a text field still releases it');
  input.endFrame();
  typed('Enter', 'BUTTON');
  t.ok(input.wasPressed('confirm'), 'and the next press is seen again');
  input.reset();

  for (const action of Object.keys(input.bindings)) {
    t.ok(!input.bindings[action].some((c) => /^(Control|Alt|Meta|OS)/.test(c)), `${action} is never bound to Ctrl, Alt or the Windows key`);
  }
  input.reset();

  // ---- adaptive resolution (B4, B5)
  const run = (perf, fps, seconds, active = true) => {
    const changes = [];
    for (let s = 0; s < seconds; s += 1 / fps) {
      const c = perf.step(1 / fps, active);
      if (c) changes.push(c);
    }
    return changes;
  };
  let perf = new AdaptiveResolution();
  t.eq(run(perf, 60, 20).length, 0, 'a steady 60 fps never changes the scale');
  t.near(perf.fps, 60, 1.5, 'the tracker measures 60 fps');
  perf = new AdaptiveResolution();
  run(perf, 1, 12);
  t.ok(perf.fps < 2, `one frame a second reads as about 1 fps, not 60 (got ${perf.fps.toFixed(1)})`);
  t.ok(perf.scale < 1, 'a very slow machine steps the resolution down');
  perf = new AdaptiveResolution();
  run(perf, 60, 4);
  perf.step(1.2, true); // one long hitch
  t.eq(run(perf, 60, 6).length, 0, 'a single hitch does not drop the resolution');
  t.eq(perf.scale, 1, 'scale untouched by a hitch');
  perf = new AdaptiveResolution();
  t.ok(run(perf, 25, 12).includes('down'), 'a sustained 25 fps steps down');
  const low = perf.scale;
  t.eq(run(perf, 60, 20).filter((c) => c === 'up').length, 0, 'it does not climb straight back to the scale that just failed');
  t.ok(run(perf, 60, 80).includes('up'), 'it steps back up after a long spell above 55 fps (B5)');
  t.ok(perf.scale > low && perf.scale <= 1, 'the scale rose and never exceeds 1');
  run(perf, 60, 200);
  t.eq(perf.scale, 1, 'it climbs back to full resolution and stops there');
  perf = new AdaptiveResolution();
  t.eq(run(perf, 20, 12, false).length, 0, 'an inactive tracker (paused, hidden) never changes the scale');
  perf = new AdaptiveResolution();
  run(perf, 20, 200);
  t.ok(perf.atFloor && perf.scale > 0.4, 'the scale stops at its floor');
  perf = new AdaptiveResolution();
  perf.settle(3);
  t.eq(run(perf, 10, 2.5).length, 0, 'nothing is judged while a new scene settles');
}
