// The hand props of Part 9: the flare pistol (a 1950s break-open signal pistol: a fat 26.5 mm barrel hinged under the
// frame, a brass breech face, a chequered wooden grip), its cartridges (red paper case, brass head) and the flare
// itself once fired (a burning star on a small parachute, its smoke trail, its red light that lights the whole scene
// and throws moving shadows).
//
// FlarePistol
//   group            origin = the middle of the grip where the palm closes on it; +Z the way the barrel points, +Y up
//   setOpen(k)       0 shut .. 1 broken open (the barrel swung down 42 degrees about its hinge)
//   open             the value
//   breech, muzzle   Object3D: the mouth of the chamber (on the barrel, moves with it) and the muzzle
//   loaded           a Cartridge shown seated in the chamber (setLoaded(bool))
// Cartridge
//   group            origin at the middle of the case, +Z from the brass head toward the crimped nose
// Flare
//   group            add to the scene; light (PointLight, red), shadowLight (SpotLight, red, casts the shadows)
//   fire(from, dir, speed)       launch; dir world unit vector
//   update(dt, camera)           burning: up on its charge, then hanging under its canopy, drifting, dying
//   alive, k (0..1 brightness), pos (Vector3), age, apex
//   dispose()

import * as THREE from 'three';
import { clamp, RNG } from '../../core/mathx.js';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _c = new THREE.Vector3();

function canvas(w, h, draw) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The grip's chequering and the bluing of the steel, painted once. */
function gripTexture() {
  return canvas(64, 64, (g, w, h) => {
    g.fillStyle = '#4a2c18';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    for (let i = -h; i < w; i += 4) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + h, h);
      g.stroke();
      g.beginPath();
      g.moveTo(i + h, 0);
      g.lineTo(i, h);
      g.stroke();
    }
  });
}

let _mats = null;
function mats() {
  if (_mats) return _mats;
  _mats = {
    steel: new THREE.MeshStandardMaterial({ name: 'Pistol:steel', color: 0x2b2f34, metalness: 0.75, roughness: 0.42 }),
    worn: new THREE.MeshStandardMaterial({ name: 'Pistol:worn', color: 0x6c6f72, metalness: 0.8, roughness: 0.35 }),
    brass: new THREE.MeshStandardMaterial({ name: 'Pistol:brass', color: 0xb08a3e, metalness: 0.85, roughness: 0.32 }),
    wood: new THREE.MeshStandardMaterial({ name: 'Pistol:wood', color: 0xffffff, map: gripTexture(), metalness: 0, roughness: 0.7 }),
    paper: new THREE.MeshStandardMaterial({ name: 'Cartridge:paper', color: 0xa11d16, metalness: 0, roughness: 0.75 }),
    bore: new THREE.MeshBasicMaterial({ name: 'Pistol:bore', color: 0x050505 }),
  };
  return _mats;
}

export class Cartridge {
  constructor() {
    const m = mats();
    this.group = new THREE.Group();
    this.group.name = 'iceshelf:cartridge';
    const caseM = new THREE.Mesh(new THREE.CylinderGeometry(0.0128, 0.0128, 0.07, 14), m.paper);
    caseM.rotation.x = Math.PI / 2;
    caseM.position.z = 0.004;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.0152, 0.0152, 0.012, 16), m.brass);
    head.rotation.x = Math.PI / 2;
    head.position.z = -0.034;
    const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.0118, 0.0128, 0.006, 14), m.paper);
    nose.rotation.x = Math.PI / 2;
    nose.position.z = 0.042;
    this.group.add(caseM, head, nose);
    for (const o of this.group.children) o.castShadow = true;
  }

  dispose() {
    for (const o of this.group.children) o.geometry.dispose();
    this.group.removeFromParent();
  }
}

export class FlarePistol {
  constructor() {
    const m = mats();
    this.group = new THREE.Group();
    this.group.name = 'iceshelf:flarePistol';
    const add = (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const o = new THREE.Mesh(geo, mat);
      o.position.set(x, y, z);
      o.rotation.set(rx, ry, rz);
      o.castShadow = true;
      parent.add(o);
      return o;
    };
    // the grip: raked back, the palm's middle at the origin
    const grip = add(this.group, new THREE.BoxGeometry(0.03, 0.105, 0.042), m.wood, 0, -0.005, -0.012, -0.3, 0, 0);
    grip.name = 'grip';
    add(this.group, new THREE.BoxGeometry(0.033, 0.012, 0.046), m.steel, 0, -0.06, -0.026, -0.3, 0, 0); // butt cap
    // the frame over the grip: the standing breech, the hammer, the trigger and its guard
    add(this.group, new THREE.BoxGeometry(0.034, 0.05, 0.07), m.steel, 0, 0.058, 0.002);
    add(this.group, new THREE.BoxGeometry(0.012, 0.03, 0.016), m.steel, 0, 0.09, -0.03, 0.5, 0, 0); // hammer spur
    add(this.group, new THREE.TorusGeometry(0.018, 0.003, 6, 14, Math.PI), m.steel, 0, 0.032, 0.034, 0, Math.PI / 2, Math.PI);
    add(this.group, new THREE.BoxGeometry(0.005, 0.02, 0.006), m.worn, 0, 0.034, 0.03, 0.3, 0, 0); // trigger
    // the barrel: hinged under its breech end at the front of the frame; swings down to open
    this.hinge = new THREE.Group();
    this.hinge.position.set(0, 0.042, 0.04);
    this.group.add(this.hinge);
    const barrel = add(this.hinge, new THREE.CylinderGeometry(0.0185, 0.0185, 0.2, 18), m.steel, 0, 0.026, 0.1, Math.PI / 2, 0, 0);
    barrel.name = 'barrel';
    add(this.hinge, new THREE.CylinderGeometry(0.0205, 0.0205, 0.03, 18), m.steel, 0, 0.026, 0.012, Math.PI / 2, 0, 0); // breech ring
    add(this.hinge, new THREE.CylinderGeometry(0.0195, 0.0195, 0.012, 18), m.worn, 0, 0.026, 0.198, Math.PI / 2, 0, 0); // muzzle ring
    add(this.hinge, new THREE.CircleGeometry(0.0135, 16), m.bore, 0, 0.026, 0.2045, 0, 0, 0); // the bore at the muzzle
    add(this.hinge, new THREE.CircleGeometry(0.0135, 16), m.bore, 0, 0.026, -0.0035, 0, Math.PI, 0); // the chamber mouth
    add(this.hinge, new THREE.BoxGeometry(0.012, 0.012, 0.03), m.steel, 0, 0.0, 0.0); // hinge lug
    // the breech face on the frame, brass-ringed firing pin
    add(this.group, new THREE.CylinderGeometry(0.02, 0.02, 0.004, 18), m.worn, 0, 0.068, 0.037, Math.PI / 2, 0, 0);
    this.breech = new THREE.Object3D();
    this.breech.position.set(0, 0.026, -0.004);
    this.hinge.add(this.breech);
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0, 0.026, 0.21);
    this.hinge.add(this.muzzle);
    // a cartridge, seated (hidden until loaded)
    this.round = new Cartridge();
    this.round.group.position.set(0, 0.026, 0.035 + 0.0);
    this.round.group.visible = false;
    this.hinge.add(this.round.group);
    this.open = 0;
    this.loaded = false;
  }

  setOpen(k) {
    if (!Number.isFinite(k)) return;
    this.open = clamp(k, 0, 1);
    this.hinge.rotation.x = 0.73 * this.open; // the muzzle swings down
  }

  setLoaded(on) {
    this.loaded = !!on;
    this.round.group.visible = this.loaded;
  }

  dispose() {
    this.round.dispose();
    this.group.traverse((o) => o.isMesh && o.geometry.dispose());
    this.group.removeFromParent();
  }
}

/** A soft, torn smoke texture (no hard disc: a cloud of noise with frayed edges along a strip). */
function smokeTexture() {
  return canvas(128, 64, (g, w, h) => {
    const rng = new RNG(31);
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const x = rng.next() * w;
      const y = h / 2 + (rng.next() - 0.5) * h * 0.5;
      const r = 4 + rng.next() * 12;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const a = 0.05 + rng.next() * 0.08;
      gr.addColorStop(0, `rgba(255,255,255,${a})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
}

function haloTexture() {
  return canvas(64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,240,230,1)');
    gr.addColorStop(0.08, 'rgba(255,120,90,0.9)');
    gr.addColorStop(0.3, 'rgba(220,30,20,0.25)');
    gr.addColorStop(1, 'rgba(120,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
}

const TRAIL = 64;

export class Flare {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'iceshelf:flare';
    this.pos = new THREE.Vector3(0, -50, 0);
    this.vel = new THREE.Vector3();
    this.alive = false;
    this.k = 0;
    this.age = 0;
    this.apex = null;
    // the star: a white-hot core and its red bloom
    this.core = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff0e8, fog: false }));
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.halo.scale.set(9, 9, 1);
    this.group.add(this.core, this.halo);
    // the light over everything, and the one that throws the shadows (from the star down on to the shelf)
    this.light = new THREE.PointLight(0xff2a14, 0, 0, 1.25);
    this.shadowLight = new THREE.SpotLight(0xff3018, 0, 0, 0.75, 0.6, 1.0);
    this.shadowLight.castShadow = true;
    this.shadowLight.shadow.mapSize.set(1024, 1024);
    this.shadowLight.shadow.bias = -0.0005;
    this.shadowLight.shadow.camera.near = 5;
    this.shadowLight.shadow.camera.far = 220;
    this.shadowTarget = new THREE.Object3D();
    this.shadowLight.target = this.shadowTarget;
    this.group.add(this.light, this.shadowLight, this.shadowTarget);
    // the smoke trail: a camera-facing ribbon through the points the star has passed
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 2 * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(TRAIL * 2 * 2), 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRAIL * 2 * 4), 4));
    const idx = [];
    for (let i = 0; i < TRAIL - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    g.setIndex(idx);
    this.trail = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: smokeTexture(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.trail.frustumCulled = false;
    this.trail.name = 'iceshelf:flareSmoke';
    this.group.add(this.trail);
    this._pts = [];
    this._drop = 0;
    this.group.visible = false;
  }

  fire(from, dir, speed = 42) {
    this.pos.copy(from);
    this.vel.copy(dir).normalize().multiplyScalar(speed);
    this.alive = true;
    this.age = 0;
    this.apex = null;
    this._pts.length = 0;
    this._drop = 0;
    this.group.visible = true;
  }

  /** Put out at once (a retry). */
  reset() {
    this.alive = false;
    this.k = 0;
    this.group.visible = false;
    this.light.intensity = 0;
    this.shadowLight.intensity = 0;
    this._pts.length = 0;
  }

  update(dt, camera) {
    if (!(dt > 0)) return;
    // the smoke drifts and spreads even after the star is out
    for (const p of this._pts) {
      p.age += dt;
      p.p.x += 0.6 * dt;
      p.p.y += 0.15 * dt;
    }
    while (this._pts.length && this._pts[0].age > 26) this._pts.shift();
    if (this.alive) {
      this.age += dt;
      if (this.apex === null) {
        // on its charge: up, slowing under gravity and drag
        this.vel.y -= 9.8 * dt;
        this.vel.multiplyScalar(Math.exp(-0.35 * dt));
        this.pos.addScaledVector(this.vel, dt);
        if (this.vel.y <= 0) this.apex = this.pos.clone();
      } else {
        // the canopy opens: hanging, drifting down wind
        this.vel.lerp(_v.set(1.1, -2.2, 0.4), 1 - Math.exp(-2 * dt));
        this.pos.addScaledVector(this.vel, dt);
      }
      const burn = 11;
      const t = this.age;
      this.k = clamp(t / 0.25, 0, 1) * (t < burn ? 1 : clamp(1 - (t - burn) / 1.5, 0, 1)) * (0.88 + 0.12 * Math.sin(t * 37) * Math.sin(t * 13));
      if (t > burn + 1.5) {
        this.alive = false;
        this.k = 0;
      }
      this._drop -= dt;
      if (this._drop <= 0 && t < burn) {
        this._drop = this.apex ? 0.22 : 0.05;
        this._pts.push({ p: this.pos.clone(), age: 0 });
        if (this._pts.length > TRAIL) this._pts.shift();
      }
    }
    const k = this.k;
    this.core.position.copy(this.pos);
    this.halo.position.copy(this.pos);
    this.core.visible = this.halo.visible = k > 0.01;
    this.halo.scale.setScalar(6 + 5 * k);
    this.halo.material.opacity = k;
    this.light.position.copy(this.pos);
    this.light.intensity = 2600 * k;
    this.shadowLight.position.copy(this.pos);
    this.shadowLight.intensity = 9000 * k;
    this.shadowTarget.position.set(this.pos.x, 0, this.pos.z);
    this._updateTrail(camera);
  }

  _updateTrail(camera) {
    const g = this.trail.geometry;
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    const col = g.attributes.color;
    const n = this._pts.length;
    const camPos = camera ? camera.position : _c.set(0, 0, 0);
    for (let i = 0; i < TRAIL; i++) {
      const j = Math.min(n - 1, i);
      if (n < 2) {
        pos.setXYZ(i * 2, 0, -100, 0);
        pos.setXYZ(i * 2 + 1, 0, -100, 0);
        col.setXYZW(i * 2, 0, 0, 0, 0);
        col.setXYZW(i * 2 + 1, 0, 0, 0, 0);
        continue;
      }
      const p = this._pts[j];
      const q = this._pts[Math.min(n - 1, j + 1)].p;
      const o = this._pts[Math.max(0, j - 1)].p;
      _v.subVectors(q, o).normalize();
      _w.subVectors(camPos, p.p).normalize();
      _w.crossVectors(_v, _w).normalize();
      const width = 0.35 + 0.18 * p.age;
      pos.setXYZ(i * 2, p.p.x - _w.x * width, p.p.y - _w.y * width, p.p.z - _w.z * width);
      pos.setXYZ(i * 2 + 1, p.p.x + _w.x * width, p.p.y + _w.y * width, p.p.z + _w.z * width);
      uv.setXY(i * 2, j * 0.35, 0);
      uv.setXY(i * 2 + 1, j * 0.35, 1);
      // lit pink-red by the star while it burns, grey after; thinning with age
      const lit = 0.25 + 0.75 * this.k;
      const a = (i < n ? 1 : 0) * clamp(1 - p.age / 26, 0, 1) * 0.85;
      col.setXYZW(i * 2, 0.55 + 0.45 * lit, 0.5 * (1 - 0.6 * lit) + 0.12, 0.5 * (1 - 0.65 * lit) + 0.1, a);
      col.setXYZW(i * 2 + 1, 0.55 + 0.45 * lit, 0.5 * (1 - 0.6 * lit) + 0.12, 0.5 * (1 - 0.65 * lit) + 0.1, a);
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    col.needsUpdate = true;
  }

  dispose() {
    this.core.geometry.dispose();
    this.core.material.dispose();
    this.halo.material.map?.dispose();
    this.halo.material.dispose();
    this.trail.geometry.dispose();
    this.trail.material.map?.dispose();
    this.trail.material.dispose();
    this.shadowLight.shadow.map?.dispose();
    this.group.removeFromParent();
  }
}
