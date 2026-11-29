// Cable - the broken cable hanging from the deck head over the water (Part 5). A black rubber-sheathed cable out of
// a torn junction box, swaying a little, its end frayed to bare copper. While live it spits blue-white sparks that
// fall and die hissing on the surface (each with a ring), and when its end is near the water an arc jumps to it; a
// flickering blue-white PointLight lights the passage and the water. If the sea climbs over its end it fizzes under
// water instead (bubbles, a glow under the surface).
//
//   new Cable(parent, water, { bubbles })
//   setLive(k), live          0 dead .. 1 spitting and arcing (NaN ignored, clamped)
//   anchor                    Object3D at the cable's end (it sways with it)
//   light                     the PointLight (never hidden)
//   sparks                    the ParticleSystem (also used for the fuse board's switch sparks)
//   spark(x, y, z, n)         a little burst of sparks anywhere (passage-local)
//   tip                       Vector3: where the end is now (passage-local)
//   flash                     0..1 how bright it is this frame (for the water's mirror)
//   update(dt, time), dispose()

import * as THREE from 'three';
import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { clamp, RNG } from '../../core/mathx.js';
import { H, CABLE } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const ARC_N = 14;
const LIGHT_I = 7;

export class Cable {
  constructor(parent, water, opts = {}) {
    this.water = water;
    this.bubbles = opts.bubbles || null;
    this.live = 1;
    this.flash = 0;
    this._t = 0;
    this._next = 0;
    this._arcT = 0;
    this._burst = 0;
    this.rng = new RNG(4411);
    this.tip = new THREE.Vector3();
    this.group = new THREE.Group();
    this.group.name = 'Cable';
    this.group.position.set(CABLE.x, H - 0.07, CABLE.z);
    parent.add(this.group);
    this.parent = parent;

    const len = CABLE.len;
    const pts = [
      [0, 0, 0],
      [0.03, -0.35, 0.02],
      [-0.04, -0.8, 0.07],
      [-0.02, -1.25, 0.05],
      [0.05, -1.6, 0.0],
      [0.09, -len, -0.03],
    ].map((p) => new THREE.Vector3(...p));
    this._tipLocal = pts[pts.length - 1].clone();
    const curve = new THREE.CatmullRomCurve3(pts);
    this.material = new THREE.MeshPhongMaterial({ color: 0x141414, specular: 0x404040, shininess: 40 });
    this.material.name = 'drowned:cable';
    this.cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.014, 6, false), this.material);
    this.cable.name = 'Cable:sheath';
    this.group.add(this.cable);
    // the frayed copper end
    const strands = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const l = 0.04 + this.rng.range(0, 0.05);
      const g = new THREE.CylinderGeometry(0.0025, 0.0025, l, 3).translate(0, -l / 2, 0);
      g.rotateZ(Math.cos(a) * 0.5);
      g.rotateX(Math.sin(a) * 0.5);
      g.translate(this._tipLocal.x, this._tipLocal.y, this._tipLocal.z);
      strands.push(g);
    }
    this.copperMaterial = new THREE.MeshPhongMaterial({ color: 0xd07a40, specular: 0xffc080, shininess: 80, emissive: 0x000000 });
    this.copperMaterial.name = 'drowned:copper';
    const merged = new THREE.BufferGeometry();
    {
      const pos = [];
      const nrm = [];
      const idx = [];
      let off = 0;
      for (const g of strands) {
        pos.push(...g.attributes.position.array);
        nrm.push(...g.attributes.normal.array);
        for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
        off += g.attributes.position.count;
        g.dispose();
      }
      merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      merged.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      merged.setIndex(idx);
    }
    this.copper = new THREE.Mesh(merged, this.copperMaterial);
    this.copper.name = 'Cable:copper';
    this.group.add(this.copper);
    this.anchor = new THREE.Object3D();
    this.anchor.name = 'anchor:cable';
    this.anchor.position.copy(this._tipLocal);
    this.group.add(this.anchor);

    this.light = new THREE.PointLight(0xc4dcff, 0, 7, 2);
    this.light.name = 'Drowned:cableLight';
    parent.add(this.light);

    this.sparks = new ParticleSystem({ capacity: 260, texture: spriteTexture('spark'), blending: 'additive', renderOrder: 11 });
    this.sparks.mesh.name = 'Drowned:sparks';
    parent.add(this.sparks.mesh);

    // the arc: a few jagged lines from the end to the water
    const ag = new THREE.BufferGeometry();
    this._arcPos = new Float32Array(ARC_N * 3 * 2);
    ag.setAttribute('position', new THREE.BufferAttribute(this._arcPos, 3).setUsage(THREE.DynamicDrawUsage));
    ag.setDrawRange(0, 0);
    this.arcMaterial = new THREE.LineBasicMaterial({ color: 0xd8e8ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.arcMaterial.name = 'drowned:arc';
    this.arc = new THREE.LineSegments(ag, this.arcMaterial);
    this.arc.name = 'Cable:arc';
    this.arc.frustumCulled = false;
    this.arc.renderOrder = 12;
    parent.add(this.arc);
    this._place(0);
  }

  setLive(k) {
    if (!finite(k)) return;
    this.live = clamp(k);
  }

  spark(x, y, z, n = 8) {
    if (!finite(x) || !finite(y) || !finite(z)) return;
    const rg = this.rng;
    for (let i = 0; i < n; i++) {
      this.sparks.emit({
        position: [x, y, z],
        velocity: [rg.range(-0.9, 0.9), rg.range(-0.4, 1.2), rg.range(-0.9, 0.9)],
        life: rg.range(0.25, 0.55),
        size: [rg.range(0.02, 0.035), 0.004],
        color: 0xe8f0ff,
        colorEnd: 0xffa040,
        alpha: 1,
        fadeIn: 0,
        fadeOut: 0.6,
        gravity: -9.8,
        drag: 0.6,
        rotation: 0,
      });
    }
  }

  _place(t) {
    const g = this.group;
    g.rotation.set(Math.sin(t * 0.9) * 0.035 + Math.sin(t * 2.3) * 0.01, 0, Math.sin(t * 0.7 + 1) * 0.05);
    g.updateMatrix();
    this.tip.copy(this._tipLocal).applyMatrix4(g.matrix);
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = finite(time) ? time : this._t + h;
    const t = this._t;
    this._place(t);
    const rg = this.rng;
    const tip = this.tip;
    const sea = this.water.levelAt(tip.x);
    const gap = tip.y - sea;
    const live = this.live;
    // spits: bursts at random intervals, more when the end is near the water
    this._burst = Math.max(0, this._burst - h * 7);
    if (live > 0.02 && t >= this._next) {
      this._next = t + rg.range(0.08, 0.6) / (0.4 + live);
      this._burst = 1;
      if (gap > 0.02) {
        const n = Math.round(rg.range(4, 14) * live);
        this.spark(tip.x, tip.y - 0.02, tip.z, n);
      } else if (this.bubbles) this.bubbles.emit(tip.x, tip.y, tip.z, 3);
      if (gap < 0.35) this.water.ripple(tip.x + rg.range(-0.05, 0.05), tip.z + rg.range(-0.05, 0.05), 0.5 * live);
    }
    const flick = live > 0 ? clamp(0.25 + this._burst * 0.9 + (rg.next() < 0.3 ? rg.range(0, 0.4) : 0)) * live : 0;
    this.flash = flick;
    this.light.position.set(tip.x, Math.max(tip.y - 0.1, sea + 0.05), tip.z);
    this.light.intensity = LIGHT_I * flick;
    this.copperMaterial.emissive.setRGB(0.5 * flick, 0.6 * flick, 0.9 * flick);
    // sparks die on the surface
    const sp = this.sparks;
    sp.update(h);
    for (let i = sp.count - 1; i >= 0; i--) {
      const x = sp._pos[i * 3];
      const y = sp._pos[i * 3 + 1];
      if (y < this.water.levelAt(x) && sp._age[i] < sp._life[i]) {
        sp._age[i] = sp._life[i] - 0.03;
        sp._vel[i * 3 + 1] = 0;
        if (rg.next() < 0.25) this.water.ripple(x, sp._pos[i * 3 + 2], 0.15);
      }
    }
    // the arc
    this._arcT -= h;
    const ag = this.arc.geometry;
    if (live > 0.1 && gap > 0.01 && gap < 0.7 && this._burst > 0.35) {
      if (this._arcT <= 0) {
        this._arcT = 0.035;
        const a = this._arcPos;
        let k = 0;
        const ex = tip.x + rg.range(-0.12, 0.12);
        const ez = tip.z + rg.range(-0.12, 0.12);
        let px = tip.x;
        let py = tip.y;
        let pz = tip.z;
        for (let i = 1; i <= ARC_N; i++) {
          const s = i / ARC_N;
          const j = i === ARC_N ? 0 : 0.035;
          const nx = tip.x + (ex - tip.x) * s + rg.range(-j, j);
          const ny = tip.y + (sea - tip.y) * s;
          const nz = tip.z + (ez - tip.z) * s + rg.range(-j, j);
          a[k++] = px;
          a[k++] = py;
          a[k++] = pz;
          a[k++] = nx;
          a[k++] = ny;
          a[k++] = nz;
          px = nx;
          py = ny;
          pz = nz;
        }
        ag.attributes.position.needsUpdate = true;
        ag.setDrawRange(0, ARC_N * 2);
      }
      this.arcMaterial.opacity = clamp(this._burst);
    } else ag.setDrawRange(0, 0);
  }

  dispose() {
    this.group.removeFromParent();
    this.light.removeFromParent();
    this.arc.removeFromParent();
    this.cable.geometry.dispose();
    this.copper.geometry.dispose();
    this.material.dispose();
    this.copperMaterial.dispose();
    this.arc.geometry.dispose();
    this.arcMaterial.dispose();
    this.sparks.dispose();
  }
}
