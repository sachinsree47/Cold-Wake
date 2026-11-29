// Spray - droplets and grit in the air over the water (Part 5): the water pouring out of the wardrobe as it comes
// over, splashes beside the boat, drips off the paddle, glass dust falling from the lay-light. One THREE.Points (one
// draw call), a fixed pool (nothing allocated after construction), gravity world-down in the passage's tilted frame;
// a particle dies when it reaches the sea's surface (or its life runs out).
//
//   new Spray(parent, water, capacity = 420)      water: anything with levelAt(x)
//   emit(x, y, z, vx, vy, vz, spread, count, color = 0xbcd0ca, life = 2.2) -> number emitted (NaN ignored)
//   count                 particles alive
//   points, update(dt), dispose()

import * as THREE from 'three';
import { RNG } from '../../core/mathx.js';
import { spriteTexture } from '../../core/textures.js';
import { TRIM } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const GX = 9.8 * Math.sin(TRIM);
const GY = -9.8 * Math.cos(TRIM);
const _c = new THREE.Color();

export class Spray {
  constructor(parent, water, capacity = 420) {
    this.water = water;
    this.cap = capacity;
    this.rng = new RNG(7177);
    this.count = 0;
    this._next = 0;
    this.pos = new Float32Array(capacity * 3).fill(-50);
    this.col = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(18, 2, 0), 40);
    this.material = new THREE.PointsMaterial({ size: 0.028, sizeAttenuation: true, vertexColors: true, map: spriteTexture('soft'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.material.name = 'drowned:spray';
    this.points = new THREE.Points(g, this.material);
    this.points.name = 'Drowned:spray';
    this.points.renderOrder = 7;
    this.points.frustumCulled = false;
    parent.add(this.points);
  }

  emit(x, y, z, vx, vy, vz, spread, count, color = 0xbcd0ca, life = 2.2) {
    if (![x, y, z, vx, vy, vz, spread, count].every(finite)) return 0;
    const n = Math.max(0, Math.min(Math.round(count), this.cap));
    _c.set(color);
    const r = this.rng;
    for (let k = 0; k < n; k++) {
      const i = this._next;
      this._next = (this._next + 1) % this.cap;
      if (this.life[i] <= 0) this.count++;
      const j = i * 3;
      this.pos[j] = x + (r.next() - 0.5) * spread * 0.3;
      this.pos[j + 1] = y + (r.next() - 0.5) * spread * 0.15;
      this.pos[j + 2] = z + (r.next() - 0.5) * spread * 0.3;
      this.vel[j] = vx + (r.next() - 0.5) * spread;
      this.vel[j + 1] = vy + (r.next() - 0.3) * spread;
      this.vel[j + 2] = vz + (r.next() - 0.5) * spread;
      const b = 0.55 + r.next() * 0.45;
      this.col[j] = _c.r * b;
      this.col[j + 1] = _c.g * b;
      this.col[j + 2] = _c.b * b;
      this.life[i] = life * (0.6 + r.next() * 0.4);
    }
    return n;
  }

  update(dt) {
    if (!(dt > 0) || this.count === 0) return;
    const h = Math.min(dt, 0.1);
    let alive = 0;
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) continue;
      const j = i * 3;
      this.life[i] -= h;
      this.vel[j] += GX * h;
      this.vel[j + 1] += GY * h;
      this.pos[j] += this.vel[j] * h;
      this.pos[j + 1] += this.vel[j + 1] * h;
      this.pos[j + 2] += this.vel[j + 2] * h;
      if (this.life[i] <= 0 || this.pos[j + 1] < this.water.levelAt(this.pos[j]) - 0.01) {
        this.life[i] = 0;
        this.pos[j + 1] = -50;
        continue;
      }
      alive++;
    }
    this.count = alive;
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  dispose() {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
