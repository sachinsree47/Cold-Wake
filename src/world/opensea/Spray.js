// Spray, drips and mist over the open sea: two shared particle systems (core/particles.js), seeded.
//
//   new Spray({ seed })
//   burst(x, y, z, strength)      a splash: a crown of droplets thrown up and out, a puff of mist
//   drop(pos, vel, size, alpha)   one droplet under gravity (streams off the hull, drips off the screws)
//   mist(x, y, z, size, alpha, life, vel?)   a slow soft puff
//   bubble(x, y, z, size)         a white fleck that swells and pops on the surface (the boil)
//   update(dt), drops / mists (the ParticleSystems), dispose()

import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { RNG, TAU } from '../../core/mathx.js';

const WATER = 0xa9b6c2;
const WATER_END = 0x9fb2c2;

export class Spray {
  constructor({ seed = 5, capacity = 1400 } = {}) {
    this.rng = new RNG(seed);
    this.drops = new ParticleSystem({ capacity, texture: spriteTexture('soft'), renderOrder: 12 });
    this.drops.mesh.name = 'opensea:spray';
    this.mists = new ParticleSystem({ capacity: 420, texture: spriteTexture('smoke'), renderOrder: 11 });
    this.mists.mesh.name = 'opensea:mist';
    // falling water: streaks (the 'drop' sprite stands upright on screen)
    this.streams = new ParticleSystem({ capacity: 1600, texture: spriteTexture('drop'), renderOrder: 12 });
    this.streams.mesh.name = 'opensea:streams';
  }

  burst(x, y, z, strength = 1) {
    const s = Math.max(0, Math.min(3, strength));
    if (!(s > 0) || !Number.isFinite(x + y + z)) return;
    const r = this.rng;
    const n = Math.round(14 + 46 * s);
    // droplets as fine streaks (the upright 'drop' sprite stretched along its fall), never round soft balls
    for (let i = 0; i < n; i++) {
      const a = r.range(0, TAU);
      const out = r.range(0.4, 2.2) * (0.6 + 0.5 * s);
      const up = r.range(1.2, 4.6) * (0.55 + 0.45 * s);
      this.streams.emit({
        position: [x + Math.cos(a) * r.range(0, 0.25 * s), y + 0.05, z + Math.sin(a) * r.range(0, 0.25 * s)],
        velocity: [Math.cos(a) * out, up, Math.sin(a) * out],
        life: r.range(0.5, 1.1),
        size: [r.range(0.012, 0.03) * (0.8 + 0.3 * s), r.range(0.04, 0.09) * (0.8 + 0.3 * s)],
        color: WATER,
        colorEnd: WATER_END,
        alpha: r.range(0.45, 0.75),
        fadeIn: 0.02,
        fadeOut: 0.3,
        gravity: -9.8,
        drag: 0.5,
        rotation: r.range(-0.15, 0.15),
      });
    }
    // the sheet of water thrown up in the middle: streaks again, longer and brighter
    for (let i = 0; i < Math.round(6 + 10 * s); i++) {
      this.streams.emit({
        position: [x + r.range(-0.2, 0.2) * s, y + 0.1, z + r.range(-0.2, 0.2) * s],
        velocity: [r.range(-0.5, 0.5), r.range(2.5, 5.5) * (0.5 + 0.5 * s), r.range(-0.5, 0.5)],
        life: r.range(0.6, 1.0),
        size: [0.018 + 0.01 * s, 0.08 + 0.06 * s],
        color: 0xbcc7d1,
        colorEnd: WATER_END,
        alpha: 0.5,
        fadeIn: 0.02,
        fadeOut: 0.35,
        gravity: -9.8,
        drag: 0.8,
        rotation: r.range(-0.1, 0.1),
      });
    }
    for (let i = 0; i < Math.round(2 * s - 0.5); i++) {
      this.mist(x + r.range(-0.5, 0.5) * s, y + r.range(0.2, 0.7) * s, z + r.range(-0.5, 0.5) * s, 0.6 + 0.7 * s, 0.07, r.range(1.2, 2.0));
    }
  }

  drop(pos, vel, size = 0.2, alpha = 0.4, life = 1.2) {
    const r = this.rng;
    this.streams.emit({
      position: pos,
      velocity: vel,
      life,
      size: [size * 0.8, size * 2.2],
      color: WATER,
      colorEnd: WATER_END,
      alpha,
      fadeIn: 0.04,
      fadeOut: 0.2,
      gravity: -9.8,
      drag: 0.35,
      rotation: r.range(-0.08, 0.08),
    });
  }

  mist(x, y, z, size = 1.5, alpha = 0.15, life = 2.2, vel = null) {
    const r = this.rng;
    this.mists.emit({
      position: [x, y, z],
      velocity: vel || [r.range(-0.3, 0.3), r.range(0.2, 0.6), r.range(-0.3, 0.3)],
      life,
      size: [size * 0.5, size * 1.4],
      color: 0xb9c6d2,
      colorEnd: 0x8a9aa8,
      alpha,
      fadeIn: 0.15,
      fadeOut: 0.6,
      gravity: 0,
      drag: 0.8,
      rotation: r.range(0, TAU),
      spin: r.range(-0.4, 0.4),
    });
  }

  bubble(x, y, z, size = 0.4) {
    const r = this.rng;
    this.drops.emit({
      position: [x, y + 0.08, z],
      velocity: [0, r.range(0.05, 0.3), 0],
      life: r.range(0.5, 1.2),
      size: [size * 0.15, size * 0.38],
      color: 0xb8c4ce,
      colorEnd: 0x8e9eac,
      alpha: 0.26,
      fadeIn: 0.15,
      fadeOut: 0.4,
      gravity: 0,
      drag: 1,
      rotation: r.range(0, TAU),
    });
  }

  update(dt) {
    this.drops.update(dt);
    this.mists.update(dt);
    this.streams.update(dt);
  }

  dispose() {
    this.drops.dispose();
    this.mists.dispose();
    this.streams.dispose();
  }
}
