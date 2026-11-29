// Rocket - a distress rocket: it climbs on a trail of sparks, bursts into white stars that hang and sink, and
// lights the scene for a moment. The film fires one from the bridge in the aftermath; nobody answers it (which is
// why the first flare failing in chapter 5 hurts). Everything is a closed-form function of time, so a seek lands
// on the same picture. One draw call (THREE.Points, additive).
//
//   new Rocket({ at, from, rise = 46, climb = 1.7, stars = 64, hang = 3.4, seed = 5 })
//       at     film time of the launch          from   world position of the launch (THREE.Vector3)
//       rise   metres it climbs                 climb  seconds it takes        hang   seconds the stars last
//   object: THREE.Points            add it to the scene
//   pose(t)                         place every point for film time t
//   flashAt(t) -> 0..1              how brightly the burst lights the scene (for a fill light)
//   burstAt: number                 film time of the burst          dispose()

import * as THREE from 'three';
import { RNG } from '../core/mathx.js';
import { spriteTexture } from '../core/textures.js';

const TRAIL = 14; // sparks strung out behind the head
const WHITE = [1, 0.97, 0.9];
const EMBER = [1, 0.62, 0.28];

export class Rocket {
  constructor({ at, from, rise = 46, climb = 1.7, stars = 64, hang = 3.4, seed = 5 } = {}) {
    this.at = at;
    this.from = from.clone();
    this.rise = rise;
    this.climb = climb;
    this.hang = hang;
    this.burstAt = at + climb;
    const rng = new RNG(seed);
    // a slight lean and drift, as a hand-fired rocket has
    this._lean = new THREE.Vector3(rng.range(-0.1, 0.1), 1, rng.range(-0.06, 0.12)).normalize();
    this._stars = [];
    for (let i = 0; i < stars; i++) {
      // directions spread over a sphere (a little flattened), each star with its own speed and life
      const u = rng.range(-1, 1);
      const a = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(1 - u * u);
      this._stars.push({ dir: new THREE.Vector3(r * Math.cos(a), u * 0.85, r * Math.sin(a)), speed: rng.range(20, 38), life: rng.range(0.7, 1) });
    }
    const n = 1 + TRAIL + stars;
    this._pos = new Float32Array(n * 3);
    this._col = new Float32Array(n * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this._pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this._col, 3));
    geo.boundingSphere = new THREE.Sphere(this.from.clone().setY(this.from.y + rise * 0.6), rise * 1.6);
    this._material = new THREE.PointsMaterial({
      map: spriteTexture('soft'),
      size: 7,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.object = new THREE.Points(geo, this._material);
    this.object.name = 'Rocket';
    this.object.visible = false;
    this._head = new THREE.Vector3();
  }

  /** Where the head is `s` seconds after launch: fast off the mark, slowing toward the top. */
  _headAt(s, out) {
    const k = Math.min(1, Math.max(0, s / this.climb));
    const h = this.rise * (1 - (1 - k) * (1 - k)); // decelerating climb
    return out.copy(this.from).addScaledVector(this._lean, h);
  }

  flashAt(t) {
    const s = t - this.burstAt;
    if (s < 0 || s > 1.6) return 0;
    return Math.exp(-s * 2.6) * (s < 0.06 ? s / 0.06 : 1);
  }

  pose(t) {
    const s = t - this.at;
    const end = this.climb + this.hang;
    const on = s >= 0 && s <= end;
    this.object.visible = on;
    if (!on) return;
    const pos = this._pos;
    const col = this._col;
    const set = (i, p, rgb, k) => {
      pos[i * 3] = p.x;
      pos[i * 3 + 1] = p.y;
      pos[i * 3 + 2] = p.z;
      col[i * 3] = rgb[0] * k;
      col[i * 3 + 1] = rgb[1] * k;
      col[i * 3 + 2] = rgb[2] * k;
    };
    const climbing = s < this.climb;
    // the head and its trail of embers
    this._headAt(s, this._head);
    set(0, this._head, WHITE, climbing ? 1.6 : 0);
    for (let i = 0; i < TRAIL; i++) {
      const back = s - (i + 1) * 0.045;
      const p = this._headAt(Math.max(0, back), _p);
      p.y -= (i + 1) * 0.12; // the embers sag as they cool
      const k = climbing && back >= 0 ? 0.9 * (1 - (i + 1) / (TRAIL + 1)) ** 1.5 : 0;
      set(1 + i, p, EMBER, k);
    }
    // the burst: stars thrown out, braked by the air, sinking slowly, flickering out one by one
    const b = s - this.climb;
    this._headAt(this.climb, this._head);
    for (let i = 0; i < this._stars.length; i++) {
      const st = this._stars[i];
      let k = 0;
      if (b >= 0) {
        const reach = (st.speed / 2.2) * (1 - Math.exp(-2.2 * b)); // exponential drag
        _p.copy(this._head).addScaledVector(st.dir, reach);
        _p.y -= 1.6 * b * b * 0.5 + 0.8 * b; // they sink
        const life = b / (this.hang * st.life);
        k = life >= 1 ? 0 : (1 - life) ** 1.4 * (0.75 + 0.25 * Math.sin(b * 23 + i * 1.7)) * (b < 0.05 ? b / 0.05 : 1) * 1.5;
      } else {
        _p.copy(this._head);
      }
      set(1 + TRAIL + i, _p, WHITE, k);
    }
    this.object.geometry.attributes.position.needsUpdate = true;
    this.object.geometry.attributes.color.needsUpdate = true;
  }

  dispose() {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this._material.dispose(); // (the sprite texture is the shared cached one)
  }
}

const _p = new THREE.Vector3();
