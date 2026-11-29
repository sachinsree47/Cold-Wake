// Example sandbox scene - copy this file to start your own (see src/sandbox/main.js for the contract).
// Shows the greybox cabin with the flood surface and a stand-in hero, plus a particle fountain.
//
//   /sandbox.html?scene=example
//   /sandbox.html?scene=example&cam=2,2,1.5&look=-1.5,1,-2.2&t=3&freeze=1&water=0.6&tilt=4

import * as THREE from 'three';
import { DEG } from '../../core/mathx.js';
import { applyAttitude } from '../../core/attitude.js';
import { ParticleSystem, Emitter } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { Cabin } from '../../world/cabin/Cabin.js';
import { FloodWater } from '../../world/flood/FloodWater.js';
import { Humanoid } from '../../characters/Humanoid.js';
import { CABIN } from '../../config.js';

export default async function ({ game, DEBUG }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070a);

  const room = new THREE.Group();
  scene.add(room);
  applyAttitude(room, DEBUG.num('tilt', 3) * DEG, 1 * DEG);

  const cabin = new Cabin(game);
  room.add(cabin.group);

  const flood = new FloodWater(game, { room });
  scene.add(flood.group);
  flood.setFloatables(cabin.floatables);
  flood.setLevel(DEBUG.num('water', 0.45));

  const hero = new Humanoid({ preset: 'hero' });
  hero.group.position.set(CABIN.anchors.bedStand.x, 0, CABIN.anchors.bedStand.z);
  hero.group.rotation.y = CABIN.anchors.bedStand.ry;
  room.add(hero.group);

  const spray = new ParticleSystem({ capacity: 300, texture: spriteTexture('soft'), blending: 'additive' });
  room.add(spray.mesh);
  const emitter = new Emitter(spray, 60, (ps) =>
    ps.emit({
      position: [-1.5, 1.6, -2.1],
      velocity: [(Math.random() - 0.5) * 0.8, 0.6 + Math.random(), 1.2 + Math.random()],
      life: 0.9,
      size: [0.05, 0.02],
      color: 0xbfe8ff,
      alpha: 0.7,
      gravity: -9.8,
    }),
  );

  game.setBloom({ strength: 0.35, radius: 0.5, threshold: 0.85 });

  return {
    scene,
    view: { position: [0.4, 2.0, 1.9], target: [-0.8, 0.9, -1.2], fov: 60 },
    update(dt, t) {
      cabin.update(dt, t);
      hero.update(dt);
      flood.update(dt, t);
      emitter.update(dt);
      spray.update(dt);
    },
    dispose() {
      spray.dispose();
      flood.dispose();
      hero.dispose();
      cabin.dispose();
    },
    api: { cabin, flood, hero, room },
  };
}
