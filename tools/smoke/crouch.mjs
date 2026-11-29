// Staying low (chapter 3): PlayerController.crouch and Companion.crouch, and the clips they play.

import { Humanoid } from '../../src/characters/Humanoid.js';
import { PlayerController } from '../../src/player/PlayerController.js';
import { Companion } from '../../src/level/Companion.js';
import { PLAYER } from '../../src/config.js';
import { simulate } from './_util.mjs';

export default async function (t) {
  const THREE = await import('three');
  const g = t.game();
  const input = g.input;
  const hero = new Humanoid({ preset: 'hero' });
  const player = new PlayerController(g, { humanoid: hero, collision: null });
  const v = new THREE.Vector3();
  const run = (seconds, fn) =>
    simulate(seconds, (dt) => {
      fn?.(dt);
      player.update(dt, 0);
      hero.update(dt);
      input.endFrame();
    });
  const headY = () => hero.getBonePosition('head', v).y;

  // standing
  await run(0.6);
  const standing = headY();
  t.ok(hero.current === 'idle' && standing > 1.6, `standing: head at ${standing.toFixed(2)} m`);

  // bent double, standing still
  player.crouch = true;
  await run(0.8);
  const low = headY();
  t.ok(player.isCrouched && hero.current === 'crouch', 'crouch: the `crouch` clip standing still');
  t.ok(low < 1.25 && low < standing - 0.4, `the head is down at ${low.toFixed(2)} m, under a smoke floor of 1.4`);

  // bent double, moving
  input.simulate('KeyW', true);
  await run(1.5);
  t.ok(hero.current === 'crouchWalk', 'moving: the `crouchWalk` clip');
  t.ok(player.speed > 0.9 && player.speed < PLAYER.walkSpeed * 0.75, `at a crouching pace (${player.speed.toFixed(2)} m/s; a walk is ${PLAYER.walkSpeed})`);
  t.ok(headY() < 1.3, 'and the head stays down while walking');
  // no sprint, no jump
  input.simulate('ShiftLeft', true);
  await run(0.8);
  t.ok(!player.isRunning && player.speed < PLAYER.walkSpeed * 0.75, 'Shift does not sprint while bent double');
  input.simulate('ShiftLeft', false);
  input.simulate('Space', true);
  await run(0.2);
  input.simulate('Space', false);
  await run(0.3);
  t.ok(!player.isAirborne && player.stats.jumps === 0, 'and there is no jumping');
  // the feet do not skate: distance covered matches the clip's stride
  t.ok(Math.abs(hero.groundSpeed('crouchWalk') - 1.25) < 0.01, 'the crouching gait is authored for 1.25 m/s');

  // up again
  player.crouch = false;
  await run(0.8);
  t.ok(hero.current === 'walk' && headY() > 1.55 && player.speed > PLAYER.walkSpeed * 0.9, 'letting go: upright and walking again');
  input.simulate('KeyW', false);
  await run(0.6);

  // an action clip overrides it (the level poses the hero for tasks)
  player.crouch = true;
  player.playAction('hose', { loop: true });
  await run(0.5);
  t.ok(!player.isCrouched && hero.current === 'hose', 'an action clip owns the body: not "crouched" while it plays');
  t.ok(headY() < 1.5, `the hose stance is low too (head at ${headY().toFixed(2)} m)`);
  hero.setAim(20, 10);
  hero.setAct(1);
  await run(0.2);
  t.ok(Number.isFinite(headY()), 'setAim and setAct pose without a NaN');
  player.clearAction();
  player.crouch = false;
  await run(0.5);

  // the key at the desk: the right hand is where the key is (config WIRELESS.key from keyStand)
  player.teleport(0, 0, 0);
  hero.setAct(0);
  player.playAction('keyDesk', { loop: true });
  await run(0.6);
  const hand = hero.getBonePosition('handR', v);
  t.ok(Math.abs(hand.x - -0.35) < 0.09 && Math.abs(hand.z - 0.53) < 0.09 && hand.y > 0.78 && hand.y < 0.98, `keyDesk: the right hand is over the key (${hand.x.toFixed(2)}, ${hand.y.toFixed(2)}, ${hand.z.toFixed(2)})`);
  const up = hand.y;
  hero.setAct(1);
  await run(0.2);
  const dn = hero.getBonePosition('handR', v).y;
  t.ok(dn < up - 0.005, `and goes down with the key (${up.toFixed(3)} -> ${dn.toFixed(3)}; at ${hand.x.toFixed(2)}, ${hand.z.toFixed(2)})`);
  player.clearAction();

  // Tom
  const tom = new Humanoid({ preset: 'boy' });
  const c = new Companion(g, { humanoid: tom });
  const target = { position: new THREE.Vector3(0, 0, 0), heading: 0 };
  c.teleport(0, -1.2, 0);
  c.follow(target);
  c.crouch = true;
  await simulate(3, (dt) => {
    target.position.z += 1.25 * dt;
    c.update(dt);
    tom.update(dt);
  });
  t.ok(tom.current === 'crouchWalk' && c.speed < 1.6, `Tom goes bent double after the hero (${c.speed.toFixed(2)} m/s)`);
  t.ok(c.gap < 2.2, `and keeps up (${c.gap.toFixed(2)} m of trail behind)`);
  await simulate(1.5, (dt) => {
    c.update(dt);
    tom.update(dt);
  });
  t.ok(tom.current === 'crouch', 'and stays down when the hero stops');
  c.dispose();
  tom.dispose();
  player.dispose();
  hero.dispose();
}
