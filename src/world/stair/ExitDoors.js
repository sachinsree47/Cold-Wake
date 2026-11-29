// ExitDoors - the double doors to A deck in the bow wall at the back of the top landing (Part 4), under the A DECK
// board (the board and the architrave are static set geometry, build/hall.js). The leaves swing away from the hero,
// into the passage beyond. Beyond them the A deck passage runs DOWNHILL (the ship is down by the bow) and a few metres
// on goes under black water. A green emergency lamp burns under the water on the starboard wall; a broken cable hangs
// from the ceiling to the surface and spits blue-white sparks there (the passage's only light: a small PointLight
// whose intensity flickers; it is never hidden, only dimmed to 0).
//
//   new ExitDoors(parent, mats, collision)
//   group                 the doorway: an Object3D at the threshold (x = X1, y = topY, z = EXIT.z), +X of it = A deck
//   setOpen(k)            0 shut .. 1 both leaves swung 95 degrees (back against the passage walls); NaN ignored, clamped. Poses at once; the 'exit'
//                         collider (across the doorway) blocks until open >= 0.85
//   open                  number
//   leaves                [port, starboard] hinge pivots
//   passage               { setSparks(k), sparks, light, waterY, tip: { x, y, z } }  k 0 (dead) .. 1 (spitting hard),
//                         NaN ignored, clamped; waterY / tip in the group's frame
//   light                 = passage.light
//   box                   the 'exit' collider
//   update(dt, time), dispose()   (dispose frees the passage's own materials; the set's are GrandStair's)

import * as THREE from 'three';
import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { RNG, clamp, valueNoise2 } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { satlasRect } from './paint.js';
import { EXIT } from './layout.js';

const OPEN_DEG = 95;
const THICK = 0.05;
const PW = 1.05; // half width of the passage beyond
const PH = 2.45; // its height
const FLAT = 1.2; // the passage is level for this far, then runs downhill
const SLOPE = Math.tan((11 * Math.PI) / 180);
const LEN = 8.5; // how far it is drawn (it goes on into the dark)
const WATER_Y = -0.42; // the black water's surface (group frame): it meets the floor about 3.4 m in
const SPARK_I = 11;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const floorAt = (x) => (x <= FLAT ? 0 : -(x - FLAT) * SLOPE);

/** A rectangle in the plane through (x0, y0) .. (x1, y1) (a line in x-y), across z = -w .. w, facing up (sign 1) or down. */
function slab(x0, y0, x1, y1, w, sign) {
  const g = new THREE.BufferGeometry();
  const pos = [x0, y0, -w, x1, y1, -w, x1, y1, w, x0, y0, w];
  const len = Math.hypot(x1 - x0, y1 - y0);
  const nx = (-(y1 - y0) / len) * sign;
  const ny = ((x1 - x0) / len) * sign;
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([nx, ny, 0, nx, ny, 0, nx, ny, 0, nx, ny, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([x0, -w, x1, -w, x1, w, x0, w].map((v) => v / 1.2), 2));
  g.setIndex(sign > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]);
  return g;
}

export class ExitDoors {
  constructor(parent, mats, collision) {
    this.open = 0;
    this.sparks = 1;
    this._t = 0;
    this._acc = 0;
    this._burst = 0;
    this._rng = new RNG(5511);
    const setMat = (k) => mats.set[k];
    const x = EXIT.x;
    const y = EXIT.y;
    const zc = EXIT.z;
    const half = EXIT.w / 2;
    this.group = new THREE.Group();
    this.group.name = 'ExitDoors';
    this.group.position.set(x, y, zc);
    parent.add(this.group);

    // ---- the passage beyond (in the group's frame: x forward from the threshold, y up from the landing floor)
    const b = new GeoBatch();
    const xs = [0, FLAT, LEN];
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i];
      const c = xs[i + 1];
      b.geo('floor', slab(a, floorAt(a), c, floorAt(c), PW, 1), { tint: 0x3a3632 });
      b.geo('ceiling', slab(a, floorAt(a) + PH, c, floorAt(c) + PH, PW, -1), { tint: 0x3a352e });
    }
    for (const s of [-1, 1]) {
      // the walls follow the floor down; panelled, dim
      const pos = [];
      const idx = [];
      const nrm = [];
      const uv = [];
      xs.forEach((xx, i) => {
        pos.push(xx, floorAt(xx), s * PW, xx, floorAt(xx) + PH, s * PW);
        nrm.push(0, 0, -s, 0, 0, -s);
        uv.push(xx, floorAt(xx) / 2, xx, (floorAt(xx) + PH) / 2);
        if (i > 0) {
          const k = (i - 1) * 2;
          if (s < 0) idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
          else idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      b.geo('panel', g, { tint: 0x4a403c });
      // the door reveal through the bow wall
      b.box('wood', -0.02, 0, s * half, 0.25, EXIT.h, s * (half + 0.04), { tint: 0x3a1a0c, uv: 0.4 });
      // a handrail along the passage wall, going down with it
      const hr = [[1.05, 0.95], [FLAT, 0.95], [LEN, floorAt(LEN) + 0.95]]; // (clear of the open leaves)
      for (let i = 0; i + 1 < hr.length; i++) b.cyl('brass', 0.022, [hr[i][0], hr[i][1], s * (PW - 0.06)], [hr[i + 1][0], hr[i + 1][1], s * (PW - 0.06)], { seg: 6, tint: 0x9a7a40 });
    }
    b.box('wood', -0.02, EXIT.h, -half - 0.04, 0.25, EXIT.h + 0.06, half + 0.04, { tint: 0x3a1a0c, uv: 0.4 });
    b.box('brass', -0.06, 0, -half, 0.06, 0.012, half, { tint: 0xc8a050, skip: 'ny' });
    // where it is drawn to, the passage turns: a dark wall (nothing of the night shows through)
    b.quad('panel', '-x', LEN, floorAt(LEN) + PH / 2, 0, PW * 2, PH, { uv: [1, 2], tint: 0x1a1612 });
    // dead ceiling lamps down the passage
    for (const lx of [1.6, 4.4, 7.2]) b.geo('brass', new THREE.SphereGeometry(0.09, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), { at: [lx, floorAt(lx) + PH - 0.01, 0], rot: [Math.PI, 0, 0], tint: 0x8a8070 });
    // the cable: torn out of its conduit in the ceiling, hanging in a loop down to the water
    const tip = new THREE.Vector3(4.15, WATER_Y + 0.03, 0.28);
    const cable = new THREE.CatmullRomCurve3([
      new THREE.Vector3(3.3, floorAt(3.3) + PH - 0.02, 0.62),
      new THREE.Vector3(3.55, floorAt(3.5) + PH - 0.55, 0.6),
      new THREE.Vector3(3.95, 0.35, 0.45),
      new THREE.Vector3(4.1, WATER_Y + 0.35, 0.33),
      tip.clone(),
    ]);
    b.geo('atlas', new THREE.TubeGeometry(cable, 24, 0.017, 5, false), { rect: satlasRect('black') });
    b.box('brass', 3.2, floorAt(3.3) + PH - 0.06, 0.5, 3.45, floorAt(3.3) + PH, 0.74, { tint: 0x6a6050 });
    b.cyl('brass', 0.012, [tip.x, tip.y + 0.06, tip.z], [tip.x + 0.01, tip.y - 0.01, tip.z - 0.02], { seg: 5, tint: 0xd08a50 });
    this.staticMeshes = b.build(setMat, this.group, 'exitPassage');
    for (const m of this.staticMeshes) m.receiveShadow = true;

    // ---- the black water, and the green lamp burning under it
    this._own = [];
    const water = new THREE.MeshPhongMaterial({ color: 0x030507, specular: 0x9ab0c8, shininess: 60, transparent: true, opacity: 0.9, depthWrite: false });
    water.name = 'exit:water';
    this._own.push(water);
    const wg = new THREE.PlaneGeometry(LEN - 2.0, PW * 2, 12, 4).rotateX(-Math.PI / 2);
    // a gentle swell baked into the normals
    {
      const n = wg.attributes.normal;
      const p = wg.attributes.position;
      for (let i = 0; i < n.count; i++) {
        const px = p.getX(i);
        const pz = p.getZ(i);
        n.setXYZ(i, 0.06 * Math.sin(px * 3.1 + pz * 1.3), 1, 0.05 * Math.cos(px * 2.3 - pz * 2.9));
      }
      n.needsUpdate = true;
    }
    this.water = new THREE.Mesh(wg, water);
    this.water.name = 'exit:water';
    this.water.position.set(2.0 + (LEN - 2.0) / 2, WATER_Y, 0);
    this.water.renderOrder = 3;
    this.group.add(this.water);
    const glowMat = new THREE.MeshBasicMaterial({ map: spriteTexture('soft'), color: 0x30ff70, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
    glowMat.name = 'exit:greenGlow';
    this._own.push(glowMat);
    const lampMat = new THREE.MeshBasicMaterial({ color: 0x60ff90 });
    lampMat.name = 'exit:greenLamp';
    this._own.push(lampMat);
    this.greenLamp = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.05), lampMat);
    this.greenLamp.name = 'exit:greenLamp';
    this.greenLamp.position.set(5.2, WATER_Y - 0.5, PW - 0.03);
    this.group.add(this.greenLamp);
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.2).rotateX(-Math.PI / 2), glowMat);
    this.glow.name = 'exit:greenGlowUnder';
    this.glow.position.set(5.2, WATER_Y - 0.03, PW - 0.45);
    this.glow.renderOrder = 2;
    this.group.add(this.glow);
    this._glowMat = glowMat;
    // on the surface: the scum line where the floor goes under, and the sparks' light lying on the water in a streak
    const lineMat = new THREE.MeshBasicMaterial({ map: spriteTexture('soft'), color: 0x8a96a0, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false });
    lineMat.name = 'exit:waterline';
    this._own.push(lineMat);
    const xw = FLAT + -WATER_Y / SLOPE;
    this.waterline = new THREE.Mesh(new THREE.PlaneGeometry(0.22, PW * 2.1).rotateX(-Math.PI / 2), lineMat);
    this.waterline.name = 'exit:waterline';
    this.waterline.position.set(xw, WATER_Y + 0.006, 0);
    this.waterline.renderOrder = 4;
    this.group.add(this.waterline);
    const streakMat = new THREE.MeshBasicMaterial({ map: spriteTexture('soft'), color: 0x9ab8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    streakMat.name = 'exit:sparkStreak';
    this._own.push(streakMat);
    this.streak = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.5).rotateX(-Math.PI / 2), streakMat);
    this.streak.name = 'exit:sparkStreak';
    this.streak.position.set(4.15 - 1.1, WATER_Y + 0.008, 0.2);
    this.streak.renderOrder = 4;
    this.group.add(this.streak);
    this._streakMat = streakMat;

    // ---- the leaves: hinged at the jambs, swinging into the passage (+x)
    this.leaves = [-1, 1].map((s) => {
      const pivot = new THREE.Group();
      pivot.name = `ExitDoors:leaf${s < 0 ? 'Port' : 'Stbd'}`;
      pivot.position.set(0.04, 0, s * half);
      const lb = new GeoBatch();
      const w = half - 0.005;
      const z0 = Math.min(0, -s * w);
      const z1 = Math.max(0, -s * w);
      lb.box('wood', 0, 0.01, z0, THICK, EXIT.h - 0.01, z1, { uv: 0.4, tint: 0x5a2814, skip: 'nx px' });
      lb.quad('atlas', '-x', -0.001, EXIT.h / 2, -s * w / 2, w, EXIT.h - 0.02, { rect: satlasRect('door', 2), flipU: s > 0 });
      lb.quad('atlas', '+x', THICK + 0.001, EXIT.h / 2, -s * w / 2, w, EXIT.h - 0.02, { rect: satlasRect('door', 2), flipU: s < 0 });
      lb.geo('brass', new THREE.SphereGeometry(0.032, 8, 6), { at: [-0.04, 1.05, -s * (w - 0.1)], tint: 0xd8b060 });
      lb.cyl('brass', 0.01, [-0.04, 1.05, -s * (w - 0.1)], [0, 1.05, -s * (w - 0.1)], { seg: 5, tint: 0xd8b060 });
      for (const m of lb.build(setMat, pivot, 'exitLeaf')) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
      pivot.userData.side = s;
      this.group.add(pivot);
      return pivot;
    });

    // ---- the sparks and their light
    this.light = new THREE.PointLight(0xb8d4ff, 0, 6.5, 2);
    this.light.name = 'ExitDoors:sparkLight';
    this.light.position.set(tip.x, tip.y + 0.18, tip.z);
    this.group.add(this.light);
    this.fx = new ParticleSystem({ capacity: 160, texture: spriteTexture('spark'), blending: 'additive', renderOrder: 13 });
    this.fx.mesh.name = 'ExitDoors:sparks';
    this.group.add(this.fx.mesh);
    this._em = { position: [0, 0, 0], velocity: [0, 0, 0], life: 1, size: [0.05, 0.01], color: 0xe8f2ff, colorEnd: 0x5a8cff, alpha: 1, fadeIn: 0, fadeOut: 0.6, gravity: -9, drag: 0.6, rotation: 0, spin: 0 };
    const self = this;
    this.passage = {
      light: this.light,
      waterY: WATER_Y,
      tip: { x: tip.x, y: tip.y, z: tip.z },
      get sparks() {
        return self.sparks;
      },
      setSparks: (k) => this.setSparks(k),
    };

    // ---- collider across the doorway (stair-local)
    this.box = collision.addBox({ min: [x - 0.06, -1, zc - half], max: [x + 0.12, 10, zc + half], tag: 'exit' });
    this.setOpen(0);
  }

  setOpen(k) {
    if (!finite(k)) return;
    this.open = clamp(k);
    const a = (this.open * OPEN_DEG * Math.PI) / 180;
    for (const p of this.leaves) p.rotation.y = -p.userData.side * a;
    this.box.enabled = this.open < 0.85;
  }

  setSparks(k) {
    if (!finite(k)) return;
    this.sparks = clamp(k);
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = finite(time) ? time : this._t + h;
    const t = this._t;
    const k = this.sparks;
    const r = this._rng;
    // the cable spits in fits: bursts on a noisy clock, a crackle between
    const fit = valueNoise2(t * 1.7, 3, 61);
    const crackle = valueNoise2(t * 37, 5, 63);
    const on = k > 0 && (fit > 0.55 || crackle > 0.86);
    this._acc += (on ? 70 : 4) * k * h;
    const tip = this.passage.tip;
    const e = this._em;
    while (this._acc >= 1) {
      this._acc -= 1;
      const sp = r.range(0.8, 3.2);
      const a = r.range(0, Math.PI * 2);
      e.position[0] = tip.x + r.range(-0.03, 0.03);
      e.position[1] = tip.y + 0.02;
      e.position[2] = tip.z + r.range(-0.03, 0.03);
      e.velocity[0] = Math.cos(a) * sp * 0.6;
      e.velocity[1] = r.range(0.4, 1.6) * sp * 0.6;
      e.velocity[2] = Math.sin(a) * sp * 0.6;
      e.life = r.range(0.12, 0.45);
      e.size[0] = r.range(0.02, 0.045);
      e.size[1] = 0.006;
      this.fx.emit(e);
    }
    this.fx.update(h);
    this.fx.mesh.visible = this.fx.count > 0;
    const flash = on ? 0.6 + 0.4 * valueNoise2(t * 53, 1, 67) : 0.04 + 0.04 * crackle;
    this.light.intensity = SPARK_I * k * flash;
    this._streakMat.opacity = 0.55 * k * flash;
    this._glowMat.opacity = 0.42 + 0.08 * valueNoise2(t * 0.9, 7, 69);
  }

  dispose() {
    this.fx.dispose();
    this.group.traverse((o) => o.geometry?.dispose());
    for (const m of this._own) m.dispose();
    this.group.removeFromParent();
  }
}
