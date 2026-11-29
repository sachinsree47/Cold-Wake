// Bubbles - air from a mouth (Part 5). They rise, wobbling and growing a little, to whatever is overhead: where there
// is air above (waterModel.airAt) they burst on the surface with a ring; under a flat deck head with no air they run
// along it uphill (aft, -x: the ship is down by the bow) until they find air (the gap, a pocket) or fetch up against
// a bulkhead or a wall, where they gather and fade. Drawn as one InstancedMesh of small silvery spheres (stock Phong
// with a bright rim: a bubble under water shines like quicksilver).
//
//   new Bubbles(parent, water)
//   emit(x, y, z, count = 6)        passage-local
//   count, mesh, update(dt, time), dispose()

import * as THREE from 'three';
import { RNG } from '../../core/mathx.js';
import { HZ, H, BULKHEADS, GALLEY, SHOP, STAIR } from './layout.js';
import { pocketAt, airAt, ceilingAt } from './waterModel.js';

const MAX = 120;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/** How far aft a bubble sliding along the deck head at (x, z) can go before something stops it. */
function aftStop(x, z) {
  if (z > HZ + 0.05) return GALLEY.x0 + 0.05;
  if (z < -HZ - 0.05) return z < STAIR.z1 ? STAIR.landX0 : SHOP.x0 + 0.05;
  let stop = 0.05;
  for (const bx of BULKHEADS) if (bx + 0.12 < x && bx + 0.12 > stop) stop = bx + 0.12; // the plate over the doorway reaches the deck head
  return stop;
}

export class Bubbles {
  constructor(parent, water) {
    this.water = water;
    this.rng = new RNG(7731);
    this.count = 0;
    this._b = Array.from({ length: MAX }, () => ({ x: 0, y: 0, z: 0, r: 0.01, vy: 0, ph: 0, age: 0, state: 0, life: 0, stop: 0 }));
    const geo = new THREE.IcosahedronGeometry(1, 1);
    this.material = new THREE.MeshPhongMaterial({ color: 0xbfe0d8, emissive: 0x0c2a22, specular: 0xffffff, shininess: 140, transparent: true, opacity: 0.7 });
    this.material.name = 'drowned:bubbles';
    this.material.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `{ float rim = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))); outgoingLight += vec3(0.45, 0.6, 0.56) * pow(rim, 2.5); diffuseColor.a = max(diffuseColor.a, pow(rim, 1.5)); }
         #include <opaque_fragment>`,
      );
    };
    this.material.customProgramCacheKey = () => 'drowned-bubbles';
    this.mesh = new THREE.InstancedMesh(geo, this.material, MAX);
    this.mesh.name = 'Drowned:bubbles';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    parent.add(this.mesh);
  }

  emit(x, y, z, count = 6) {
    if (!finite(x) || !finite(y) || !finite(z)) return 0;
    const n = finite(count) ? Math.max(0, Math.min(40, Math.round(count))) : 6;
    let made = 0;
    for (let i = 0; i < n && this.count < MAX; i++) {
      const b = this._b[this.count++];
      const rg = this.rng;
      b.x = x + rg.range(-0.04, 0.04);
      b.y = y + rg.range(-0.03, 0.03) - i * 0.015;
      b.z = z + rg.range(-0.04, 0.04);
      b.r = rg.range(0.006, 0.026);
      b.vy = rg.range(0.25, 0.45);
      b.ph = rg.range(0, 6.28);
      b.age = 0;
      b.state = 0;
      b.life = 0;
      made++;
    }
    return made;
  }

  _kill(i) {
    const last = --this.count;
    if (i !== last) Object.assign(this._b[i], this._b[last]);
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    const t = finite(time) ? time : 0;
    const line = this.water.line;
    for (let i = this.count - 1; i >= 0; i--) {
      const b = this._b[i];
      b.age += h;
      const air = airAt(b.x, b.z, line);
      if (b.state === 0) {
        // rising, wobbling; bigger ones faster
        b.vy = Math.min(b.vy + h * 1.5, 0.35 + b.r * 18);
        b.y += b.vy * h;
        b.x += Math.sin(t * 9 + b.ph) * 0.12 * h;
        b.z += Math.cos(t * 7.3 + b.ph) * 0.12 * h;
        if (air !== null && b.y >= air - b.r) {
          this.water.ripple(b.x, b.z, 0.25 + b.r * 10);
          this._kill(i);
          continue;
        }
        const ceil = ceilingAt(b.x, b.z);
        if (ceil === null || b.age > 12) {
          this._kill(i);
          continue;
        }
        if (b.y >= ceil - b.r) {
          b.y = ceil - b.r;
          b.state = pocketAt(b.x, b.z) ? 2 : 1;
          b.stop = aftStop(b.x, b.z);
        }
      } else if (b.state === 1) {
        // along the deck head, uphill (aft)
        b.x -= (0.3 + b.r * 6) * h;
        b.z += Math.sin(t * 3 + b.ph) * 0.05 * h;
        const p = pocketAt(b.x, b.z);
        if (p && !p.open) {
          b.state = 0;
          b.vy = 0.3;
        } else if (air !== null) {
          this.water.ripple(b.x, b.z, 0.2);
          this._kill(i);
          continue;
        } else if (b.x <= b.stop) {
          b.x = b.stop;
          b.state = 2;
        }
        b.y = H - b.r;
      } else {
        // gathered under something: fade
        b.life += h;
        if (b.life > 2.5) {
          this._kill(i);
          continue;
        }
      }
    }
    for (let i = 0; i < this.count; i++) {
      const b = this._b[i];
      const fade = b.state === 2 ? Math.max(0.05, 1 - b.life / 2.5) : 1;
      const flat = b.state === 0 ? 1 : 0.55;
      _p.set(b.x, b.y, b.z);
      _s.set(b.r * fade, b.r * flat * fade, b.r * fade);
      _m.compose(_p, _q, _s);
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.count = this.count;
    if (this.count) this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.dispose?.();
  }
}
