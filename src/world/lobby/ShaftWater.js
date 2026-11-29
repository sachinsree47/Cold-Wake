// ShaftWater - the sea in the lift well (Part 3, "The Lift Shaft"). See the contract in Lobby.js (lobby.shaft, lift.crash).
//
//   pour      the sea forced through C deck's shut gate: a heavy tongue of water from the sill up to about y -1.2,
//             arcing across the well; it falls on the car's roof (and off its edges) while the car is under it, and on
//             down to the pit. A closed sheet (upper face, under face, two flanks) whose streamlines are parabolas from
//             the gate; recomputed on the CPU every frame (it heaves, and a pulse swells it, fans it out to the bow wall
//             and the ladder). Clipped in the shader to the water in the well and to the car's body.
//   topPour   water through A deck's gate, running down on the car (0 by default)
//   spill     the water off the car's roof: a sheet running across the roof and curtains off its edges
//   pit       the black water in the well, foam and rings where the water lands
//   crash     a column of water and spray up the well when the car hits the water, bursting out through B deck's gate
//             (the burst into the lobby is a GateGush at 0.6)
//   gush      the sea thrown out through B deck's gate into the lobby (GateGush.js): a thick broken sheet, its tongue
//             racing over the carpet, the carpet left dark and wet, lit spray and mist
// Spray and mist are particles coloured by the light that reaches them (LightProbe): they do not glow in the dark.
//
//   new ShaftWater(mats, parent, { lift, probe, pocketWater })
//   setWater(y), water
//   pour: { setFlow(k), flow, pulse(strength = 1) -> seconds, pulsing (0..1 now), zone: { y0, y1 } }
//   topPour: { setFlow(k), flow }
//   crash() -> seconds
//   gush(strength = 1) -> seconds   the water out of the gate (when the car drops away under the two on its roof)
//   gate: GateGush
//   spray, mist (ParticleSystems), meshes: { pour, topPour, spill, pit, column, tongue, pocket }
//   update(dt, time), dispose()

import * as THREE from 'three';
import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { clamp, smoothstep, RNG } from '../../core/mathx.js';
import { WaterSurface } from './Water.js';
import { fallMaterial, gushMaterial, poolMaterial } from './waterMat.js';
import { GateGush } from './GateGush.js';
import { SHAFT, LIFT, LADDER, STBD } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const G = 9.8;
const _pp = [0, 0, 0];

// ------------------------------------------------------------------------------------------ the falling sheet

/**
 * A tongue of water out of a gate: streamlines w (0 = the under face, from the sill; 1 = the upper face, from the top
 * of the water) leave the gate plane z0 with speed v(w) and fall. Across the gate, u runs from its aft to its bow edge.
 */
class FallSheet {
  constructor(material, o) {
    this.o = o; // { x0, x1, z0, ySill, yTop, vIn, vOut, tMax, zMax }
    this.NS = o.ns ?? 30;
    this.NU = o.nu ?? 10;
    this.NW = o.nw ?? 6;
    this.flow = 0;
    this.P = 0; // pulse envelope now
    const { NS, NU, NW } = this;
    const parts = [
      { kind: 0, a: NU }, // upper face: u across
      { kind: 1, a: NU }, // under face
      { kind: 2, a: NW }, // bow flank: w through
      { kind: 3, a: NW }, // aft flank
    ];
    let n = 0;
    for (const p of parts) {
      p.base = n;
      n += (NS + 1) * (p.a + 1);
    }
    this.parts = parts;
    this.count = n;
    const pos = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    const water = new Float32Array(n * 3);
    this._param = new Float32Array(n * 3); // u, w, t-index
    const idx = [];
    for (const p of parts) {
      for (let i = 0; i <= NS; i++) {
        for (let j = 0; j <= p.a; j++) {
          const k = p.base + i * (p.a + 1) + j;
          const c = j / p.a;
          const u = p.kind === 0 || p.kind === 1 ? c : p.kind === 2 ? 1 : 0;
          const w = p.kind === 0 ? 1 : p.kind === 1 ? 0 : c;
          this._param[k * 3] = u;
          this._param[k * 3 + 1] = w;
          this._param[k * 3 + 2] = i;
        }
      }
      for (let i = 0; i < NS; i++) {
        for (let j = 0; j < p.a; j++) {
          const a = p.base + i * (p.a + 1) + j;
          const b = a + 1;
          const d = a + p.a + 1;
          const e = d + 1;
          // wind each part so its front faces outward (see the normals in _pose)
          if (p.kind === 0 || p.kind === 3) idx.push(a, d, b, b, d, e);
          else idx.push(a, b, d, b, e, d);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aUv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aWater', new THREE.BufferAttribute(water, 3));
    g.setIndex(idx);
    this.geometry = g;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = o.name || 'FallSheet';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.receiveShadow = true;
    this.material = material;
    this._statics();
    this._pose(0);
  }

  /** t of row i. */
  tAt(i) {
    return this.o.tMax * Math.pow(i / this.NS, 1.3);
  }

  /** Position of a streamline point into out (array of 3), with the pulse P and time. */
  point(u, w, t, P, time, out) {
    const o = this.o;
    const swell = 1 + 0.45 * P;
    const yTop = o.yTop + (o.pulseTop ?? 0.5) * P;
    const ye = o.ySill + (yTop - o.ySill) * w;
    const v = (o.vIn + (o.vOut - o.vIn) * w) * swell;
    let z = o.z0 + v * t;
    let y = ye - 0.5 * G * t * t;
    // it heaves: a bulge running down the sheet
    const wave = Math.sin(t * 11 - time * 7 + u * 2.3) * 0.025 + Math.sin(t * 5 + time * 3.1 + u * 5) * 0.015;
    z += wave * (0.3 + w);
    y += wave * 0.4;
    if (z > o.zMax) z = o.zMax - (z - o.zMax) * 0.05; // against the outboard wall it runs down the plating
    // spread across: a little as it falls; a pulse fans it out to the walls (and the ladder on the bow wall)
    const fan = smoothstep(0, 0.16, t) * (1 - smoothstep(0.32, 0.7, t)) * P;
    const xa = o.x0 + 0.03 - 0.1 * t - 0.42 * fan;
    const xb = o.x1 - 0.03 + 0.1 * t + 0.68 * fan;
    let x = xa + (xb - xa) * u;
    x = clamp(x, SHAFT.x0 + 0.03, SHAFT.x1 - 0.03);
    out[0] = x;
    out[1] = y;
    out[2] = z;
    return out;
  }

  _statics() {
    const o = this.o;
    const uv = this.geometry.attributes.aUv.array;
    const water = this.geometry.attributes.aWater.array;
    const width = o.x1 - o.x0;
    for (let k = 0; k < this.count; k++) {
      const u = this._param[k * 3];
      const w = this._param[k * 3 + 1];
      const i = this._param[k * 3 + 2];
      const part = this.parts.findIndex((p) => k >= p.base && k < p.base + (this.NS + 1) * (p.a + 1));
      const t = this.tAt(i);
      const v = o.vIn + (o.vOut - o.vIn) * w;
      const s = Math.hypot(v * t, 0.5 * G * t * t);
      const flank = part >= 2;
      uv[k * 2] = flank ? w * 1.3 + (part === 2 ? 7 : 3) : u * width;
      uv[k * 2 + 1] = s;
      const tk = t / o.tMax;
      const edge = flank ? 0 : 1 - smoothstep(0, 0.12, Math.min(u, 1 - u));
      // broken white where the lattice chops it at the gate, along its edges, and more and more as it falls
      let foam = 0.18 + 0.55 * smoothstep(0.25, 1, tk) + 0.5 * (1 - smoothstep(0, 0.05, t)) + 0.3 * edge + (flank ? 0.28 : 0);
      if (part === 1) foam += 0.1;
      water[k * 3] = clamp(foam, 0, 1);
      water[k * 3 + 1] = clamp((1 - 0.85 * tk) * (flank ? 0.65 : 1), 0, 1);
      water[k * 3 + 2] = flank ? 1 : 0.55 + 0.45 * smoothstep(0, 0.06, Math.min(u, 1 - u));
    }
    this.geometry.attributes.aUv.needsUpdate = true;
    this.geometry.attributes.aWater.needsUpdate = true;
  }

  _pose(time) {
    const pos = this.geometry.attributes.position.array;
    const nor = this.geometry.attributes.normal.array;
    const p = _pp;
    for (let k = 0; k < this.count; k++) {
      this.point(this._param[k * 3], this._param[k * 3 + 1], this.tAt(this._param[k * 3 + 2]), this.P, time, p);
      pos[k * 3] = p[0];
      pos[k * 3 + 1] = p[1];
      pos[k * 3 + 2] = p[2];
    }
    // normals from the grid of each part: (d/dt) x (d/dacross), turned to face outward
    for (const part of this.parts) {
      const A = part.a;
      const sign = part.kind === 0 || part.kind === 3 ? 1 : -1;
      for (let i = 0; i <= this.NS; i++) {
        for (let j = 0; j <= A; j++) {
          const k = part.base + i * (A + 1) + j;
          const i0 = part.base + Math.max(0, i - 1) * (A + 1) + j;
          const i1 = part.base + Math.min(this.NS, i + 1) * (A + 1) + j;
          const j0 = part.base + i * (A + 1) + Math.max(0, j - 1);
          const j1 = part.base + i * (A + 1) + Math.min(A, j + 1);
          const tx = pos[i1 * 3] - pos[i0 * 3];
          const ty = pos[i1 * 3 + 1] - pos[i0 * 3 + 1];
          const tz = pos[i1 * 3 + 2] - pos[i0 * 3 + 2];
          const ax = pos[j1 * 3] - pos[j0 * 3];
          const ay = pos[j1 * 3 + 1] - pos[j0 * 3 + 1];
          const az = pos[j1 * 3 + 2] - pos[j0 * 3 + 2];
          let nx = ty * az - tz * ay;
          let ny = tz * ax - tx * az;
          let nz = tx * ay - ty * ax;
          const l = Math.hypot(nx, ny, nz) || 1;
          const s = sign / l;
          nx *= s;
          ny *= s;
          nz *= s;
          nor[k * 3] = nx;
          nor[k * 3 + 1] = ny;
          nor[k * 3 + 2] = nz;
        }
      }
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.normal.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.mesh.removeFromParent();
  }
}

/** Where streamline w of a sheet (with pulse P) reaches height y: { z, t } (or null if never in range). */
function landing(o, w, y, P = 0) {
  const yTop = o.yTop + (o.pulseTop ?? 0.5) * P;
  const ye = o.ySill + (yTop - o.ySill) * w;
  if (y > ye) return null;
  const t = Math.sqrt((2 * (ye - y)) / G);
  const v = (o.vIn + (o.vOut - o.vIn) * w) * (1 + 0.45 * P);
  return Math.min(o.z0 + v * t, o.zMax);
}

// ------------------------------------------------------------------------------------------ the water off the roof

/** The car-local spill: a thin sheet over the roof's outboard half and curtains off its three open edges. */
function buildSpill() {
  const pos = [];
  const uv = [];
  const water = [];
  const nor = [];
  const idx = [];
  const hw = LIFT.cage.w / 2;
  const hd = LIFT.cage.d / 2;
  const grid = (nu, nv, fn) => {
    const base = pos.length / 3;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const r = fn(i / nu, j / nv);
        pos.push(...r.p);
        nor.push(...r.n);
        uv.push(...r.uv);
        water.push(...r.w);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i;
        const d = a + nu + 1;
        idx.push(a, d + 1, a + 1, a, d, d + 1);
      }
    }
  };
  const y0 = 0.012;
  // across the roof's outboard half, toward the outboard edge (+z)
  grid(8, 4, (u, v) => ({ p: [-hw + 0.03 + u * (2 * hw - 0.06), y0, 0.02 + v * (hd - 0.04)], n: [0, 1, 0], uv: [u * 1.3, (1 - v) * 0.6 + 12], w: [0.55 + 0.25 * v, 0.25, 1 - smoothstep(0.85, 1, Math.abs(u - 0.5) * 2) * 0.6] }));
  // curtains: off the outboard edge (the most), and off the bow and aft edges (either side of the guide rails)
  const fall = 9; // metres of curtain: the shader stops it at the water
  const rows = 14;
  const curtain = (fnP, nrm, widthM, foamTop, strength = 1, thickTop = 0.35) => grid(6, rows, (u, v) => {
    const d = fall * Math.pow(v, 1.6);
    const out = 0.04 + 0.13 * Math.sqrt(d) * (1 - smoothstep(4, 9, d) * 0.3);
    return { p: fnP(u, -d, out), n: nrm, uv: [u * widthM, d], w: [clamp(foamTop - 0.25 * v + 0.35 * smoothstep(0.5, 1, v), 0, 1), thickTop * (1 - v), (1 - smoothstep(0.7, 1, Math.abs(u - 0.5) * 2)) * strength * (0.6 + 0.4 * (1 - v))] };
  });
  curtain((u, y, o) => [-hw + 0.05 + u * (2 * hw - 0.1), y0 + y, hd + o], [0, 0, 1], 1.2, 0.8, 1, 0.25);
  for (const [z0, z1] of [[-hd + 0.12, -0.07], [0.07, hd - 0.05]]) { // prettier-ignore
    curtain((u, y, o) => [hw + o, y0 + y, z1 - u * (z1 - z0)], [1, 0, 0], z1 - z0, 0.6, 0.45, 0.05);
    curtain((u, y, o) => [-hw - o, y0 + y, z0 + u * (z1 - z0)], [-1, 0, 0], z1 - z0, 0.6, 0.45, 0.05);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aWater', new THREE.Float32BufferAttribute(water, 3));
  g.setIndex(idx);
  return g;
}

/** The crash: a ragged column filling the well (unit height, scaled), and the tongue out through B deck's gate. */
function buildColumn() {
  const pos = [];
  const nor = [];
  const uv = [];
  const water = [];
  const idx = [];
  const cx = (SHAFT.x0 + SHAFT.x1) / 2;
  const cz = (SHAFT.front + SHAFT.z1) / 2;
  const rx = (SHAFT.x1 - SHAFT.x0) / 2 - 0.08;
  const rz = (SHAFT.z1 - SHAFT.front) / 2 - 0.06;
  const NA = 20;
  const NV = 8;
  const rng = new RNG(4441);
  const jag = Array.from({ length: NA + 1 }, () => rng.range(0.75, 1.0));
  jag[NA] = jag[0];
  for (let j = 0; j <= NV; j++) {
    const v = j / NV;
    for (let i = 0; i <= NA; i++) {
      const a = (i / NA) * Math.PI * 2;
      const narrow = 1 - 0.35 * v * v;
      const top = v === 1 ? jag[i] : 1;
      pos.push(cx + Math.cos(a) * rx * narrow, v * top, cz + Math.sin(a) * rz * narrow);
      nor.push(Math.cos(a), 0.2, Math.sin(a));
      uv.push((i / NA) * 6, (1 - v) * 9);
      water.push(0.75 + 0.25 * v, 0.4, 1 - smoothstep(0.8, 1, v) * 0.5);
    }
  }
  for (let j = 0; j < NV; j++) {
    for (let i = 0; i < NA; i++) {
      const a = j * (NA + 1) + i;
      const d = a + NA + 1;
      idx.push(a, d, a + 1, a + 1, d, d + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aWater', new THREE.Float32BufferAttribute(water, 3));
  g.setIndex(idx);
  return g;
}

/** The tongue of water out of B deck's opening into the lobby, origin at the middle of the sill. */
function buildTongue() {
  const pos = [];
  const nor = [];
  const uv = [];
  const water = [];
  const idx = [];
  const NU = 8;
  const NV = 12;
  const w = LIFT.open.x1 - LIFT.open.x0 - 0.06;
  for (const face of [0, 1]) {
    const base = pos.length / 3;
    for (let j = 0; j <= NV; j++) {
      const v = j / NV;
      const t = v * 0.55;
      for (let i = 0; i <= NU; i++) {
        const u = i / NU;
        const spread = 1 + v * 1.1;
        const yStart = face === 0 ? 1.7 : 0.15;
        const vz = face === 0 ? 3.4 : 4.4;
        const y = Math.max(0.02, yStart + 1.2 * t - 0.5 * G * t * t);
        pos.push((u - 0.5) * w * spread, y, -vz * t);
        nor.push(0, face === 0 ? 1 : -1, face === 0 ? -0.6 : 0.6);
        uv.push(u * w * spread, (1 - v) * 3);
        water.push(0.8 + 0.2 * v, 0.5 * (1 - v), (1 - smoothstep(0.75, 1, Math.abs(u - 0.5) * 2)) * (1 - smoothstep(0.8, 1, v)));
      }
    }
    for (let j = 0; j < NV; j++) {
      for (let i = 0; i < NU; i++) {
        const a = base + j * (NU + 1) + i;
        const d = a + NU + 1;
        if (face === 0) idx.push(a, a + 1, d, a + 1, d + 1, d);
        else idx.push(a, d, a + 1, a + 1, d, d + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aWater', new THREE.Float32BufferAttribute(water, 3));
  g.setIndex(idx);
  return g;
}

// ------------------------------------------------------------------------------------------ ShaftWater

const PULSE_RISE = 0.28;
const PULSE_HOLD = 0.4;
const PULSE_FALL = 0.55;
const CRASH_S = 2.6;

export class ShaftWater {
  constructor(mats, parent, opts) {
    this.lift = opts.lift;
    this.probe = opts.probe;
    this._rng = new RNG(6203);
    this._t = 0;
    this.water = SHAFT.water;
    this.group = new THREE.Group();
    this.group.name = 'ShaftWater';
    parent.add(this.group);
    this.meshes = {};

    // ---- particles: droplets and mist, coloured by the light at their birth
    this.spray = new ParticleSystem({ capacity: 1600, texture: spriteTexture('drop'), blending: 'normal', renderOrder: 9 });
    this.spray.mesh.name = 'ShaftWater:spray';
    this.mist = new ParticleSystem({ capacity: 320, texture: spriteTexture('smoke'), blending: 'normal', renderOrder: 10 });
    this.mist.mesh.name = 'ShaftWater:mist';
    this.group.add(this.spray.mesh, this.mist.mesh);
    this._E = { position: [0, 0, 0], velocity: [0, 0, 0], life: 1, size: [0.05, 0.2], color: new THREE.Color(), colorEnd: new THREE.Color(), alpha: 0.5, fadeIn: 0.05, fadeOut: 0.5, gravity: -8, drag: 0.5, rotation: 0 };
    this._base = new THREE.Color(0.8, 0.82, 0.8);
    this._acc = { exit: 0, land: 0, mist: 0, top: 0, pulse: 0, pocket: 0 };

    // ---- the pit
    this.pitMat = mats.track(poolMaterial('lobby:pit', { scum: 0.12, alpha: 0.95 }));
    this.pit = new WaterSurface(this.pitMat, { x0: SHAFT.x0 + 0.004, x1: SHAFT.x1 - 0.004, z0: SHAFT.front + 0.004, z1: SHAFT.z1 - 0.004, nx: 10, nz: 8, amp: 0.018, name: 'ShaftWater:pit' });
    this.group.add(this.pit.mesh);
    this.meshes.pit = this.pit.mesh;
    // the cut face of the water (seen from the cut-away camera beyond the bow wall): murky, dark
    const bg = new THREE.PlaneGeometry(SHAFT.z1 - SHAFT.front - 0.01, 1);
    bg.rotateY(Math.PI / 2);
    bg.translate(0, 0.5, 0);
    this._bodyGeo = bg;
    this.bodyMat = mats.track(new THREE.MeshPhongMaterial({ color: 0x0a1a1c, specular: 0x203030, shininess: 30, transparent: true, opacity: 0.9, depthWrite: false }));
    this.bodyMat.name = 'lobby:pitBody';
    this.body = new THREE.Mesh(bg, this.bodyMat);
    this.body.name = 'ShaftWater:pitBody';
    this.body.position.set(SHAFT.x1 - 0.006, SHAFT.y0, (SHAFT.front + SHAFT.z1) / 2);
    this.body.renderOrder = 2;
    this.group.add(this.body);
    this.meshes.body = this.body;
    // C deck's flooded landing behind its gate
    const C = SHAFT.landings.C;
    this.pocket = new WaterSurface(this.pitMat, { x0: C.x0 - 0.14, x1: C.x1 + 0.14, z0: STBD - 0.74, z1: STBD - 0.005, nx: 6, nz: 4, amp: 0.03, name: 'ShaftWater:pocketC' });
    this.pocket.setLevel(C.y0 + 1.42);
    this.group.add(this.pocket.mesh);
    this.meshes.pocket = this.pocket.mesh;

    // ---- C deck's pour
    const pourO = {
      name: 'ShaftWater:pour',
      x0: C.x0,
      x1: C.x1,
      z0: SHAFT.gateZ + 0.01,
      ySill: C.y0 + 0.03,
      yTop: C.y0 + 1.4, // about y -1.2
      pulseTop: 0.6,
      vIn: 1.55,
      vOut: 2.05,
      tMax: 1.3,
      zMax: SHAFT.z1 - 0.05,
    };
    this._pourO = pourO;
    // (the two pours are heavy water, not a curtain of strands: gushMaterial, as the water out of the gate)
    this._pour = new FallSheet(mats.track(gushMaterial('lobby:pour')), pourO);
    this._pourU = this._pour.material.userData.uniforms;
    this._pourU.uSpeed.value = 5.2;
    this.group.add(this._pour.mesh);
    this.meshes.pour = this._pour.mesh;
    // ---- A deck's: slower, thinner, through the lower lattice
    const A = SHAFT.landings.A;
    const topO = { name: 'ShaftWater:topPour', x0: A.x0 + 0.05, x1: A.x1 - 0.05, z0: SHAFT.gateZ + 0.01, ySill: A.y0 + 0.02, yTop: A.y0 + 0.95, pulseTop: 0, vIn: 0.55, vOut: 1.25, tMax: 1.62, zMax: SHAFT.z1 - 0.05, ns: 26, nu: 8, nw: 4 };
    this._topO = topO;
    this._top = new FallSheet(mats.track(gushMaterial('lobby:topPour')), topO);
    this._topU = this._top.material.userData.uniforms;
    this._topU.uSpeed.value = 3.8;
    this.group.add(this._top.mesh);
    this.meshes.topPour = this._top.mesh;
    // ---- off the roof
    this._spillMat = mats.track(fallMaterial('lobby:spill'));
    this._spillU = this._spillMat.userData.uniforms;
    this._spillU.uSpeed.value = 3.4;
    this.spill = new THREE.Mesh(buildSpill(), this._spillMat);
    this.spill.name = 'ShaftWater:spill';
    this.spill.frustumCulled = false;
    this.spill.renderOrder = 3;
    this.group.add(this.spill);
    this.meshes.spill = this.spill;
    // ---- the crash
    this._crashMat = mats.track(fallMaterial('lobby:crash'));
    this._crashU = this._crashMat.userData.uniforms;
    this._crashU.uSpeed.value = -9; // it runs UP the column
    this.column = new THREE.Mesh(buildColumn(), this._crashMat);
    this.column.name = 'ShaftWater:column';
    this.column.frustumCulled = false;
    this.column.renderOrder = 3;
    this.column.visible = false;
    this.group.add(this.column);
    this.meshes.column = this.column;
    this._tongueMat = mats.track(fallMaterial('lobby:tongue'));
    this._tongueU = this._tongueMat.userData.uniforms;
    this._tongueU.uSpeed.value = 6;
    this.tongue = new THREE.Mesh(buildTongue(), this._tongueMat);
    this.tongue.name = 'ShaftWater:tongue';
    this.tongue.position.set(LIFT.x, 0, STBD + 0.02);
    this.tongue.frustumCulled = false;
    this.tongue.renderOrder = 3;
    this.tongue.visible = false;
    this.group.add(this.tongue);
    this.meshes.tongue = this.tongue;
    this._crash = -1;
    this._crashGush = false;
    // ---- the water out of B deck's gate into the lobby
    this.gate = new GateGush(mats, this.group);
    this.meshes.gush = this.gate.sheet;

    // ---- the contract objects
    const self = this;
    this._pulse = { t: -1, s: 0 };
    this.pour = {
      flow: 0,
      pulsing: 0,
      zone: this._zone(),
      setFlow(k) {
        if (!finite(k)) return;
        this.flow = clamp(k);
      },
      pulse(strength = 1) {
        const s = finite(strength) ? clamp(strength, 0.2, 1.5) : 1;
        self._pulse.t = 0;
        self._pulse.s = s;
        return PULSE_RISE + PULSE_HOLD + PULSE_FALL;
      },
    };
    this.topPour = {
      flow: 0,
      setFlow(k) {
        if (!finite(k)) return;
        this.flow = clamp(k);
      },
    };
    this.setWater(SHAFT.water);
    this.update(1 / 60, 0);
  }

  /** The heights on the ladder a full pulse reaches (sampled from the sheet itself). */
  _zone() {
    const s = this._pour;
    const p = [0, 0, 0];
    let y0 = Infinity;
    let y1 = -Infinity;
    for (let i = 0; i <= s.NS; i++) {
      const t = s.tAt(i);
      for (let w = 0; w <= 1.0001; w += 0.25) {
        s.point(1, w, t, 1, 0, p);
        if (p[0] >= LADDER.x - 0.32 && p[2] >= LADDER.z - LADDER.half - 0.1 && p[2] <= LADDER.z + LADDER.half + 0.15) {
          y0 = Math.min(y0, p[1]);
          y1 = Math.max(y1, p[1]);
        }
      }
    }
    if (!Number.isFinite(y0)) return { y0: SHAFT.landings.C.y0 - 0.5, y1: SHAFT.landings.C.y1 };
    return { y0: Math.round(y0 * 100) / 100, y1: Math.round(y1 * 100) / 100 };
  }

  setWater(y) {
    if (!finite(y)) return;
    this.water = clamp(y, SHAFT.y0 + 0.05, SHAFT.top);
    this.pit.setLevel(this.water);
    if (this.body) this.body.scale.y = Math.max(0.01, this.water - SHAFT.y0);
  }

  gush(strength = 1) {
    return this.gate.start(strength);
  }

  crash() {
    this._crash = 0;
    this._crashGush = false;
    const r = this._rng;
    const y = this.water;
    // the first burst round the car
    for (let i = 0; i < 160; i++) this._wet(LIFT.x + r.range(-1.1, 1.2), y + r.range(0, 0.3), LIFT.cageZ + r.range(-0.6, 1.0), r.range(-1.5, 1.5), r.range(4, 12), r.range(-1.5, 1.5), r.range(0.6, 1.4), 0.08, r.range(0.25, 0.5), 0.7, -7, 0.4, false);
    return CRASH_S;
  }

  /** One droplet (big = a mist cloud), coloured by the light where it starts. */
  _wet(x, y, z, vx, vy, vz, life, s0, s1, alpha, gravity, drag, big) {
    const E = this._E;
    E.position[0] = x;
    E.position[1] = y;
    E.position[2] = z;
    E.velocity[0] = vx;
    E.velocity[1] = vy;
    E.velocity[2] = vz;
    E.life = life;
    E.size[0] = big ? s0 : s0 * 0.45;
    E.size[1] = big ? s1 : s1 * 0.3;
    this.probe.colorAt(x, y, z, this._base, E.color, big ? 0.03 : 0.05);
    if (big) E.color.multiplyScalar(0.45);
    E.colorEnd.copy(E.color).multiplyScalar(0.8);
    E.alpha = alpha;
    E.fadeIn = big ? 0.15 : 0.05;
    E.fadeOut = big ? 0.6 : 0.5;
    E.gravity = gravity;
    E.drag = drag;
    E.rotation = big ? this._rng.range(0, 6.28) : this._rng.range(-0.35, 0.35);
    (big ? this.mist : this.spray).emit(E);
  }

  _emit(h, roofY, intercept, pz0, pz1) {
    const r = this._rng;
    const C = SHAFT.landings.C;
    const k = this.pour.flow;
    const P = this.pour.pulsing;
    const o = this._pourO;
    // through the lattice at the gate: water breaking on the bars
    this._acc.exit += (k > 0 ? 70 * k + 260 * P : 0) * h;
    while (this._acc.exit >= 1) {
      this._acc.exit -= 1;
      const yTop = o.yTop + o.pulseTop * P;
      this._wet(r.range(C.x0, C.x1), r.range(o.ySill, yTop), SHAFT.gateZ + 0.03, r.range(-0.8, 0.8) + P * r.range(-1, 2.8), r.range(-0.3, 0.8), r.range(0.6, 2.2), r.range(0.3, 0.7), 0.03, r.range(0.1, 0.24), 0.55, -8, 0.5, false);
    }
    // where it lands: on the roof, or in the pit
    this._acc.land += (k > 0 ? 110 * k : 0) * h;
    while (this._acc.land >= 1) {
      this._acc.land -= 1;
      const onRoof = r.next() < intercept;
      const y = onRoof ? roofY + 0.02 : this.water + 0.02;
      const z = onRoof ? r.range(pz0, Math.min(pz1, LIFT.cageZ + 0.6)) : r.range(pz0, pz1);
      this._wet(r.range(C.x0 - 0.1, C.x1 + 0.1), y, z, r.range(-1.3, 1.3), r.range(1.2, 3.4), r.range(-1, 1.2), r.range(0.35, 0.8), 0.04, r.range(0.14, 0.3), 0.6, -8, 0.5, false);
    }
    this._acc.mist += (k > 0 ? 9 * k + 40 * P : 0) * h;
    while (this._acc.mist >= 1) {
      this._acc.mist -= 1;
      const y = intercept > 0.2 ? roofY + 0.2 : this.water + 0.3;
      this._wet(r.range(C.x0, C.x1), y, r.range(pz0, pz1), r.range(-0.3, 0.3), r.range(0.2, 0.8), r.range(-0.3, 0.3), r.range(1.2, 2.2), 0.3, r.range(0.8, 1.4), 0.09, 0.05, 0.8, true);
    }
    // a pulse: the water bursts across to the bow wall and against the ladder
    if (P > 0.05) {
      this._acc.pulse += 320 * P * h;
      while (this._acc.pulse >= 1) {
        this._acc.pulse -= 1;
        const y = r.range(this.pour.zone.y0, this.pour.zone.y1);
        this._wet(SHAFT.x1 - r.range(0.05, 0.4), y, r.range(SHAFT.front + 0.05, LADDER.z + 0.4), r.range(-2.2, 0.2), r.range(-0.5, 2.5), r.range(-0.4, 1.4), r.range(0.3, 0.7), 0.05, r.range(0.18, 0.4), 0.65, -8, 0.5, false);
      }
    }
    // A deck's water on the roof
    const kt = this.topPour.flow;
    this._acc.top += (kt > 0 ? 50 * kt : 0) * h;
    while (this._acc.top >= 1) {
      this._acc.top -= 1;
      const A = SHAFT.landings.A;
      const onRoof = roofY < A.y0 + 0.7 && roofY > A.y0 - 6;
      const y = onRoof ? roofY + 0.02 : A.y0 + r.range(0, 0.7);
      this._wet(r.range(A.x0, A.x1), y, onRoof ? r.range(SHAFT.front + 0.05, LIFT.cageZ - 0.2) : SHAFT.gateZ + 0.04, r.range(-0.8, 0.8), r.range(0.4, 2.0), r.range(-0.3, 0.8), r.range(0.3, 0.6), 0.03, r.range(0.1, 0.22), 0.55, -8, 0.5, false);
    }
    // the crash
    if (this._crash >= 0 && this._crash < CRASH_S) {
      const c = this._crash;
      const n = Math.round((c < 1.2 ? 900 : 200) * h);
      const top = this._colTop;
      for (let i = 0; i < n; i++) {
        const out = c > 0.35 && c < 1.6 && r.next() < 0.45;
        if (out) {
          // bursting out through B deck's gate into the lobby
          this._wet(r.range(LIFT.open.x0, LIFT.open.x1), r.range(0.1, 1.9), STBD + 0.05, r.range(-1.5, 1.5), r.range(-0.5, 2.5), -r.range(3, 7), r.range(0.4, 1.0), 0.05, r.range(0.2, 0.45), 0.7, -8, 0.3, r.next() < 0.12);
        } else {
          this._wet(LIFT.x + r.range(-1.1, 1.1), top - r.range(0, 0.6), LIFT.cageZ + r.range(-0.55, 1.0), r.range(-1, 1), r.range(1, 5), r.range(-1, 1), r.range(0.4, 0.9), 0.06, r.range(0.25, 0.5), 0.65, -8, 0.4, r.next() < 0.1);
        }
      }
    }
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = finite(time) ? time : this._t + h;
    const t = this._t;
    this.probe.refresh(h);
    const lift = this.lift;
    const roofY = lift.roofY;
    const cp = lift.cage.position;

    // ---- the pulse envelope
    const pl = this._pulse;
    let P = 0;
    if (pl.t >= 0) {
      pl.t += h;
      const a = pl.t;
      if (a < PULSE_RISE) P = smoothstep(0, PULSE_RISE, a);
      else if (a < PULSE_RISE + PULSE_HOLD) P = 1;
      else if (a < PULSE_RISE + PULSE_HOLD + PULSE_FALL) P = 1 - smoothstep(PULSE_RISE + PULSE_HOLD, PULSE_RISE + PULSE_HOLD + PULSE_FALL, a);
      else pl.t = -1;
      P *= pl.s;
    }
    this.pour.pulsing = P;

    // ---- the car's box: nothing of the pours inside it
    const hw = LIFT.slingX + 0.04;
    const hd = LIFT.cage.d / 2 + 0.02;
    for (let i = 0; i < 2; i++) {
      const U = i === 0 ? this._pourU : this._topU;
      U.uBoxMin.value.set(cp.x - hw, cp.y - 0.65, cp.z - hd);
      U.uBoxMax.value.set(cp.x + hw, roofY, cp.z + hd);
      U.uFloor.value = this.water;
      U.uTime.value = t;
    }

    // ---- the pour
    const k = this.pour.flow;
    const pour = this._pour;
    pour.mesh.visible = k > 0.001;
    if (pour.mesh.visible) {
      pour.P = P;
      pour._pose(t);
    }
    this._pourU.uFlow.value = smoothstep(0, 0.25, k);
    this._pourU.uFoamUp.value = 0.55 * P;
    // how much of it the roof catches
    const o = this._pourO;
    const zIn = landing(o, 0, roofY, P);
    const zOut = landing(o, 1, roofY, P);
    let intercept = 0;
    const cz0 = cp.z - LIFT.cage.d / 2;
    const cz1 = cp.z + LIFT.cage.d / 2;
    if (zOut !== null) {
      const a = zIn === null ? o.z0 : zIn;
      const b = Math.max(zOut, a + 0.01);
      intercept = clamp((Math.min(b, cz1) - Math.max(a, cz0)) / (b - a));
      if (zIn === null) intercept *= clamp((o.yTop - roofY) / (o.yTop - o.ySill));
    }
    if (roofY > o.yTop + o.pulseTop * P + 0.05) intercept = 0;
    this.intercept = intercept;
    const zl0 = landing(o, 0, this.water, P) ?? o.z0;
    const zl1 = landing(o, 1, this.water, P) ?? o.zMax;

    // ---- A deck's water
    const kt = this.topPour.flow;
    this._top.mesh.visible = kt > 0.001;
    if (this._top.mesh.visible) this._top._pose(t);
    this._topU.uFlow.value = smoothstep(0, 0.25, kt);
    const A = SHAFT.landings.A;
    const topOnRoof = kt > 0 && roofY < A.y0 + 0.75 && roofY > A.y0 - 5 ? 1 : 0;

    // ---- the spill off the roof
    const spillK = clamp(k * intercept * 1.4 + kt * topOnRoof * 0.6);
    this.spill.visible = spillK > 0.01;
    this.spill.position.set(cp.x, roofY, cp.z);
    this._spillU.uShift.value.copy(this.spill.position);
    this._spillU.uFlow.value = smoothstep(0, 0.3, spillK);
    this._spillU.uFloor.value = this.water;
    this._spillU.uTime.value = t;

    // ---- the crash
    if (this._crash >= 0) {
      this._crash += h;
      const c = this._crash;
      const up = smoothstep(0, 0.45, c);
      const down = smoothstep(1.0, CRASH_S, c);
      const top = this.water + (3.6 + (LIFT.open.h - this.water) * 0.6) * up * (1 - down);
      this._colTop = Math.max(this.water + 0.2, top);
      this.column.visible = c < CRASH_S;
      this.column.position.set(0, this.water, 0);
      this.column.scale.set(1, Math.max(0.05, this._colTop - this.water), 1);
      this._crashU.uFlow.value = 1 - smoothstep(CRASH_S - 0.6, CRASH_S, c);
      this._crashU.uTime.value = t;
      this._crashU.uFoamUp.value = 0.55;
      this._tongueU.uFoamUp.value = 0.6;
      // the tongue out of the gate, while the column stands over the sill
      // (the burst out through the gate is the gate's gush now; the old flat tongue is never shown)
      if (!this._crashGush && c > 0.32 && this._colTop > 0.6) {
        this._crashGush = true;
        this.gate.start(0.6);
      }
      this.tongue.visible = false;
      const grow = smoothstep(0.3, 0.75, c);
      this.tongue.scale.set(1, 1, Math.max(0.05, grow));
      this._tongueU.uFlow.value = smoothstep(0.3, 0.5, c) * (1 - smoothstep(1.4, 1.9, c));
      this._tongueU.uShift.value.copy(this.tongue.position);
      this._tongueU.uTime.value = t;
      if (c >= CRASH_S) {
        this._crash = -1;
        this.column.visible = false;
        this.tongue.visible = false;
      }
    }

    // ---- the pit: where the water lands
    const U = this.pitMat.userData.uniforms;
    U.uTime.value = t;
    const ld = U.uImpact.value;
    const open = k * (1 - intercept);
    ld[0].set(LIFT.x, (zl0 + zl1) / 2, 0.75 + 0.3 * k, clamp(open * 1.1));
    ld[1].set(cp.x, cp.z + LIFT.cage.d / 2 + 0.15, 0.7, clamp(spillK));
    const cr = this._crash >= 0 ? 1 - smoothstep(0.5, CRASH_S, this._crash) : 0;
    ld[2].set((SHAFT.x0 + SHAFT.x1) / 2, (SHAFT.front + SHAFT.z1) / 2, 1.4, cr);
    this.pit.amp = 0.018 + 0.03 * clamp(k + cr);
    this.pit.update(h, t);
    this.pocket.update(h, t);

    this._emit(h, roofY, intercept, Math.min(zl0, cz0), Math.max(zl1, cz1));
    this.spray.update(h);
    this.spray.mesh.visible = this.spray.count > 0;
    this.mist.update(h);
    this.mist.mesh.visible = this.mist.count > 0;
    this.gate.update(h, t);
  }

  dispose() {
    this.gate.dispose();
    this._pour.dispose();
    this._top.dispose();
    this.spill.geometry.dispose();
    this.column.geometry.dispose();
    this.tongue.geometry.dispose();
    this.pit.dispose();
    this._bodyGeo.dispose();
    this.pocket.dispose();
    this.spray.dispose();
    this.mist.dispose();
    this.group.removeFromParent();
  }
}
