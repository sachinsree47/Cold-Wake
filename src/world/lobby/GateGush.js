// GateGush - the sea thrown out of the lift well through B deck's open gate into the lobby (Part 3, "The Lift Shaft"):
// when the car drops away under the two on its roof, the water lying on the roof and A deck's pour falling on it come out
// with them; when the car hits the water at the bottom, a smaller burst. Made of:
//
//   sheet    a thick, broken body of water leaving the opening low down (its mouth up to about 0.75 m deep at the
//            height of the flow), every parcel on its own parabola out and down to the carpet; it starts with a
//            leading edge that races out, and when the flow stops its tail leaves the sill and falls after it. Two
//            faces (top and under), recomputed on the CPU each frame. gushMaterial: lit by the scene's lights.
//   tongue   the water on the carpet: a fan from the sill with a foaming roller at its leading edge (clear edge,
//            ragged lobes), thin glassy water behind it, white where the sheet comes down on it; it runs out about 3.5 m
//            and then thins and drains away.
//   wet      the carpet darkened and glossy wherever the water has got to (it stays).
//   spray    lit droplets (LitSpray): broken off the mouth and the sheet, thrown up where it lands, flung from the
//            roller, raining on whatever is on the floor there; mist where it lands.
//
//   new GateGush(mats, parent)          parent: the lobby group (lobby-local frame, see Lobby.js)
//   start(strength = 1) -> seconds      a gush (strength 0.2 .. 1.5 scales its depth, speed and reach); restarts
//   active: boolean, t: seconds into it, front: metres the tongue has run from the sill, reach: the furthest so far
//   meshes: { sheet, tongue, wet }, spray, mist (LitSpray)
//   update(dt, time)                    a no-op for dt <= 0 or NaN; nothing is allocated per frame
//   dispose()                           its geometries, materials and particle systems (not the shared textures)

import * as THREE from 'three';
import { spriteTexture } from '../../core/textures.js';
import { clamp, smoothstep, RNG } from '../../core/mathx.js';
import { gushMaterial, wetMaterial } from './waterMat.js';
import { LitSpray } from './LitSpray.js';
import { LIFT, STBD } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const G = 9.8;
const X0 = LIFT.open.x0 + 0.04; // the opening, across
const X1 = LIFT.open.x1 - 0.04;
const CX = (X0 + X1) / 2;
const Z0 = STBD - 0.01; // the gate's plane (the water leaves it toward -Z)
const NS = 22; // sheet rows (along the flow)
const NU = 12; // sheet columns (across)
const TONGUE_U = 18;
const TONGUE_V = 26;
const FLOW_T = 1.5; // seconds the water keeps coming (at strength 1)
const T_MAX = 0.62; // seconds of flight drawn of the sheet (it is on the floor by then)
const LIFE = 6.5; // seconds until the tongue has drained away

/** The flow's strength at emission time te (0..1). */
function envelope(te, flowT) {
  if (te < 0) return 0;
  return smoothstep(0, 0.14, te) * (1 - smoothstep(flowT * 0.55, flowT, te));
}

export class GateGush {
  constructor(mats, parent) {
    this.group = new THREE.Group();
    this.group.name = 'GateGush';
    parent.add(this.group);
    this._rng = new RNG(7411);
    this.active = false;
    this.t = 0;
    this.k = 1;
    this.front = 0;
    this.reach = 0;
    this._acc = { mouth: 0, sheet: 0, land: 0, roller: 0, mist: 0 };
    this._p = [0, 0, 0];
    this._m = { e: 0, h: 0, vb: 0, vt: 0 }; // (scratch: _mouth)
    this._frontV = 0;
    this._low = false;

    // ---- the sheet: two faces of (NS + 1) x (NU + 1)
    const n = 2 * (NS + 1) * (NU + 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aUv', new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aWater', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let f = 0; f < 2; f++) {
      const base = f * (NS + 1) * (NU + 1);
      for (let i = 0; i < NS; i++) {
        for (let j = 0; j < NU; j++) {
          const a = base + i * (NU + 1) + j;
          const b = a + 1;
          const d = a + NU + 1;
          const e = d + 1;
          if (f === 0) idx.push(a, d, b, b, d, e);
          else idx.push(a, b, d, b, e, d);
        }
      }
    }
    g.setIndex(idx);
    this._sheetGeo = g;
    this._sheetMat = mats.track(gushMaterial('lobby:gushSheet'));
    this._sheetU = this._sheetMat.userData.uniforms;
    this._sheetU.uSpeed.value = 2.6;
    this.sheet = new THREE.Mesh(g, this._sheetMat);
    this.sheet.name = 'GateGush:sheet';
    this.sheet.frustumCulled = false;
    this.sheet.renderOrder = 4;
    this.sheet.visible = false;
    this.group.add(this.sheet);

    // ---- the tongue on the carpet: a grid (TONGUE_V + 1) rows out from the sill x (TONGUE_U + 1) across
    const m = (TONGUE_V + 1) * (TONGUE_U + 1);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(m * 3), 3).setUsage(THREE.DynamicDrawUsage));
    tg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(m * 3), 3).setUsage(THREE.DynamicDrawUsage));
    tg.setAttribute('aUv', new THREE.BufferAttribute(new Float32Array(m * 2), 2).setUsage(THREE.DynamicDrawUsage));
    tg.setAttribute('aWater', new THREE.BufferAttribute(new Float32Array(m * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const tidx = [];
    for (let i = 0; i < TONGUE_V; i++) {
      for (let j = 0; j < TONGUE_U; j++) {
        const a = i * (TONGUE_U + 1) + j;
        const d = a + TONGUE_U + 1;
        tidx.push(a, a + 1, d, a + 1, d + 1, d);
      }
    }
    tg.setIndex(tidx);
    this._tongueGeo = tg;
    // ragged lobes of the leading edge (seeded)
    this._lobe = new Float32Array(TONGUE_U + 1);
    for (let j = 0; j <= TONGUE_U; j++) this._lobe[j] = this._rng.range(-1, 1);
    for (let k = 0; k < 2; k++) for (let j = 1; j < TONGUE_U; j++) this._lobe[j] = (this._lobe[j - 1] + 2 * this._lobe[j] + this._lobe[j + 1]) / 4;
    // and its sides meander (seeded, smoothed): how much wider or narrower each row is on either side
    this._edge = [new Float32Array(TONGUE_V + 1), new Float32Array(TONGUE_V + 1)];
    for (const e of this._edge) {
      for (let i = 0; i <= TONGUE_V; i++) e[i] = this._rng.range(-1, 1);
      for (let k = 0; k < 3; k++) for (let i = 1; i < TONGUE_V; i++) e[i] = (e[i - 1] + 2 * e[i] + e[i + 1]) / 4;
    }
    this._tongueMat = mats.track(gushMaterial('lobby:gushTongue'));
    this._tongueU = this._tongueMat.userData.uniforms;
    this._tongueU.uSpeed.value = 1.6;
    this.tongue = new THREE.Mesh(tg, this._tongueMat);
    this.tongue.name = 'GateGush:tongue';
    this.tongue.frustumCulled = false;
    this.tongue.renderOrder = 3;
    this.tongue.visible = false;
    this.group.add(this.tongue);

    // ---- the wet carpet
    const wg = new THREE.PlaneGeometry(5.6, 4.6, 1, 1);
    wg.rotateX(-Math.PI / 2);
    wg.translate(CX, 0.0045, STBD - 2.3);
    this._wetGeo = wg;
    this._wetMat = mats.track(wetMaterial('lobby:wet'));
    this._wetU = this._wetMat.userData.uniforms;
    this._wetU.uOrigin.value.set(CX, STBD);
    this._wetU.uSpread.value.set(0.5, 0.62);
    this.wet = new THREE.Mesh(wg, this._wetMat);
    this.wet.name = 'GateGush:wet';
    this.wet.renderOrder = 1;
    this.wet.visible = false;
    this.wet.receiveShadow = true;
    this.group.add(this.wet);

    // ---- spray and mist, lit by the scene's lights
    this.spray = new LitSpray({ capacity: 1500, texture: spriteTexture('drop'), stretch: 0.045, albedo: 0.8, maxOut: 0.6, renderOrder: 9, name: 'GateGush:spray' });
    this.mist = new LitSpray({ capacity: 260, texture: spriteTexture('smoke'), albedo: 0.55, maxOut: 0.42, renderOrder: 10, name: 'GateGush:mist' });
    this.group.add(this.spray.mesh, this.mist.mesh);

    this.meshes = { sheet: this.sheet, tongue: this.tongue, wet: this.wet };
  }

  start(strength = 1) {
    this.k = finite(strength) ? clamp(strength, 0.2, 1.5) : 1;
    this.t = 0;
    this.active = true;
    this.front = 0;
    this.reach = Math.max(this.reach, 0);
    this._flowT = FLOW_T * (0.55 + 0.45 * this.k);
    this.sheet.visible = true;
    this.tongue.visible = true;
    this.wet.visible = true;
    return LIFE;
  }

  /** Mouth depth, speeds of the under / upper face, at emission time te. */
  _mouth(te) {
    const e = envelope(te, this._flowT);
    const m = this._m;
    m.e = e;
    m.h = (0.12 + 0.63 * e) * this.k;
    m.vb = (1.5 + 0.7 * e) * (0.7 + 0.3 * this.k);
    m.vt = (2.3 + 1.1 * e) * (0.7 + 0.3 * this.k);
    return m;
  }

  /** Point of the sheet: across u (0..1), through w (0 under .. 1 upper face), tau seconds after leaving, into out. */
  _point(u, w, tau, out) {
    const te = this.t - tau;
    const e = envelope(te, this._flowT);
    const h = (0.12 + 0.63 * e) * this.k;
    const v = ((1.5 + 0.7 * e) + ((2.3 + 1.1 * e) - (1.5 + 0.7 * e)) * w) * (0.7 + 0.3 * this.k);
    const y0 = 0.03 + h * w;
    const spread = 1 + 1.5 * tau;
    out[0] = CX + (u - 0.5) * (X1 - X0) * spread + 0.04 * Math.sin(u * 9 + tau * 13 + this.t * 5) * tau;
    const y = y0 - 0.4 * tau - 0.5 * G * tau * tau + 0.025 * Math.sin(u * 7 - tau * 17 + this.t * 6);
    this._low = y < 0.03; // (down on the floor: the tongue carries it on from there)
    out[1] = Math.max(0.006 + 0.01 * w, y);
    out[2] = Z0 - v * tau;
    return e;
  }

  _poseSheet() {
    const g = this._sheetGeo;
    const pos = g.attributes.position.array;
    const nor = g.attributes.normal.array;
    const uv = g.attributes.aUv.array;
    const wat = g.attributes.aWater.array;
    const t = this.t;
    const tb = Math.min(t, T_MAX);
    const ta = Math.max(0, t - this._flowT);
    const span = tb - ta;
    this.sheet.visible = span > 0.01;
    if (!this.sheet.visible) return;
    const p = this._p;
    for (let f = 0; f < 2; f++) {
      const w = f === 0 ? 1 : 0;
      for (let i = 0; i <= NS; i++) {
        const tau = ta + span * (i / NS) ** 1.15;
        for (let j = 0; j <= NU; j++) {
          const u = j / NU;
          const k = f * (NS + 1) * (NU + 1) + i * (NU + 1) + j;
          const e = this._point(u, w, tau, p);
          pos[k * 3] = p[0];
          pos[k * 3 + 1] = p[1];
          pos[k * 3 + 2] = p[2];
          uv[k * 2] = (u - 0.5) * (X1 - X0) * (1 + 1.5 * tau);
          uv[k * 2 + 1] = 2.6 * tau + (f ? 0.37 : 0);
          const edge = Math.min(u, 1 - u);
          // white where it comes over the sill and as it breaks up, on the edges, at its front and tail
          const front = 1 - smoothstep(0, 0.07, tb - tau);
          const tail = ta > 0 ? 1 - smoothstep(0, 0.1, tau - ta) : 0;
          wat[k * 3] = clamp(0.14 + 0.5 * smoothstep(0.12, 0.5, tau) + 0.35 * (1 - smoothstep(0, 0.12, edge)) + 0.6 * front + 0.4 * tail + 0.25 * (1 - e), 0, 1);
          wat[k * 3 + 1] = clamp((0.35 + 0.65 * e) * (1 - 0.6 * smoothstep(0.2, 0.6, tau)), 0, 1);
          wat[k * 3 + 2] = this._low ? 0 : clamp(smoothstep(0, 0.16, edge) * (0.3 + 0.7 * e) * (1 - 0.7 * front) * (1 - 0.6 * tail), 0, 1);
        }
      }
    }
    // normals from the grid (along x across), facing out of each face
    for (let f = 0; f < 2; f++) {
      const sign = f === 0 ? 1 : -1;
      const base = f * (NS + 1) * (NU + 1);
      for (let i = 0; i <= NS; i++) {
        for (let j = 0; j <= NU; j++) {
          const k = base + i * (NU + 1) + j;
          const i0 = base + Math.max(0, i - 1) * (NU + 1) + j;
          const i1 = base + Math.min(NS, i + 1) * (NU + 1) + j;
          const j0 = base + i * (NU + 1) + Math.max(0, j - 1);
          const j1 = base + i * (NU + 1) + Math.min(NU, j + 1);
          const ax = pos[i1 * 3] - pos[i0 * 3];
          const ay = pos[i1 * 3 + 1] - pos[i0 * 3 + 1];
          const az = pos[i1 * 3 + 2] - pos[i0 * 3 + 2];
          const bx = pos[j1 * 3] - pos[j0 * 3];
          const by = pos[j1 * 3 + 1] - pos[j0 * 3 + 1];
          const bz = pos[j1 * 3 + 2] - pos[j0 * 3 + 2];
          let nx = ay * bz - az * by;
          let ny = az * bx - ax * bz;
          let nz = ax * by - ay * bx;
          const l = Math.hypot(nx, ny, nz) || 1;
          // (rows run out along -Z, columns along +X: the cross product points up for the top face)
          const s = (ny >= 0 ? 1 : -1) * sign / l;
          nx *= s;
          ny *= s;
          nz *= s;
          nor[k * 3] = nx;
          nor[k * 3 + 1] = ny;
          nor[k * 3 + 2] = nz;
        }
      }
    }
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
    g.attributes.aUv.needsUpdate = true;
    g.attributes.aWater.needsUpdate = true;
    this._sheetU.uFront.value = 2.6 * tb + 0.05;
  }

  /** How deep the water on the floor is (0..1 of its full) at time t. */
  _floorK(t) {
    return smoothstep(0.12, 0.4, t) * (1 - 0.75 * smoothstep(this._flowT, this._flowT + 2.2, t)) * (1 - smoothstep(LIFE - 1.6, LIFE, t));
  }

  _poseTongue() {
    const g = this._tongueGeo;
    const pos = g.attributes.position.array;
    const nor = g.attributes.normal.array;
    const uv = g.attributes.aUv.array;
    const wat = g.attributes.aWater.array;
    const t = this.t;
    const F = this.front;
    const fk = this._floorK(t);
    this.tongue.visible = F > 0.05 && fk > 0.01;
    if (!this.tongue.visible) return;
    // where the sheet comes down on the floor (its under face's landing distance at the height of the flow)
    const land = 0.75 * (0.7 + 0.3 * this.k);
    for (let i = 0; i <= TONGUE_V; i++) {
      const v = i / TONGUE_V;
      for (let j = 0; j <= TONGUE_U; j++) {
        const u = j / TONGUE_U;
        const k = i * (TONGUE_U + 1) + j;
        const Fu = F * (1 + 0.07 * this._lobe[j]) - 0.02;
        const d = Fu * Math.pow(v, 0.85);
        const half = (0.5 + 0.62 * d) * (1 + 0.16 * this._edge[u < 0.5 ? 0 : 1][i] * Math.min(1, d));
        const x = CX + (u - 0.5) * 2 * half;
        const side = 1 - Math.abs(u - 0.5) * 2;
        // a thin sheet with a roller just behind its leading edge, lower at the sides
        const toFront = Fu - d;
        const roller = 0.065 * Math.exp(-((toFront - 0.08) * (toFront - 0.08)) / 0.006) * (1 - 0.4 * smoothstep(2.5, 3.6, F));
        const sheet = 0.022 + 0.018 * (1 - smoothstep(0.2, 2.5, d));
        const h = (sheet + roller) * fk * (0.35 + 0.65 * Math.sqrt(side)) + 0.003;
        pos[k * 3] = x;
        pos[k * 3 + 1] = h + 0.004 * Math.sin(d * 9 - t * 6 + u * 11);
        pos[k * 3 + 2] = STBD - 0.02 - d;
        uv[k * 2] = x;
        uv[k * 2 + 1] = d;
        const impact = Math.exp(-((d - land) * (d - land)) / 0.12) * envelope(t - 0.3, this._flowT);
        wat[k * 3] = clamp(0.1 + 0.6 * impact + 0.3 * (1 - smoothstep(0, 0.3, side)) + 0.25 * (1 - smoothstep(0, 0.4, d)) + 0.5 * Math.exp(-(toFront * toFront) / 0.05), 0, 1);
        wat[k * 3 + 1] = clamp(0.25 + 0.35 * fk - 0.2 * smoothstep(1.5, 3.5, d), 0, 1);
        wat[k * 3 + 2] = clamp(smoothstep(0, 0.35, side) * fk, 0, 1);
      }
    }
    for (let i = 0; i <= TONGUE_V; i++) {
      for (let j = 0; j <= TONGUE_U; j++) {
        const k = i * (TONGUE_U + 1) + j;
        const i0 = Math.max(0, i - 1) * (TONGUE_U + 1) + j;
        const i1 = Math.min(TONGUE_V, i + 1) * (TONGUE_U + 1) + j;
        const j0 = i * (TONGUE_U + 1) + Math.max(0, j - 1);
        const j1 = i * (TONGUE_U + 1) + Math.min(TONGUE_U, j + 1);
        const ax = pos[i1 * 3] - pos[i0 * 3];
        const ay = pos[i1 * 3 + 1] - pos[i0 * 3 + 1];
        const az = pos[i1 * 3 + 2] - pos[i0 * 3 + 2];
        const bx = pos[j1 * 3] - pos[j0 * 3];
        const by = pos[j1 * 3 + 1] - pos[j0 * 3 + 1];
        const bz = pos[j1 * 3 + 2] - pos[j0 * 3 + 2];
        let nx = ay * bz - az * by;
        let ny = az * bx - ax * bz;
        let nz = ax * by - ay * bx;
        const l = Math.hypot(nx, ny, nz) || 1;
        const s = (ny >= 0 ? 1 : -1) / l;
        nor[k * 3] = nx * s;
        nor[k * 3 + 1] = ny * s;
        nor[k * 3 + 2] = nz * s;
      }
    }
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
    g.attributes.aUv.needsUpdate = true;
    g.attributes.aWater.needsUpdate = true;
    this._tongueU.uFront.value = F + 0.02;
    this._tongueU.uFlow.value = clamp(fk * 1.2);
  }

  _emit(h) {
    const r = this._rng;
    const t = this.t;
    const e = envelope(t, this._flowT);
    const k = this.k;
    const p = this._p;
    const S = this.spray;
    // off the mouth: water breaking over the sill and the lattice's foot
    this._acc.mouth += 120 * e * k * h;
    while (this._acc.mouth >= 1) {
      this._acc.mouth -= 1;
      const m = this._mouth(t);
      S.emit(r.range(X0, X1), r.range(0.03, 0.05 + m.h * 1.1), Z0 - 0.02, r.range(-0.9, 0.9), r.range(-0.2, 1.6), -r.range(1.2, 3.4), r.range(0.35, 0.8), 0.035, r.range(0.06, 0.11), 0.75, -9.8, 0.3);
    }
    // off the sheet: drops torn from its surface and its front as it goes
    const tb = Math.min(t, T_MAX);
    const ta = Math.max(0, t - this._flowT);
    if (tb - ta > 0.02) {
      this._acc.sheet += 140 * (0.35 + e) * k * h;
      while (this._acc.sheet >= 1) {
        this._acc.sheet -= 1;
        const front = r.next() < 0.35;
        const tau = front ? tb - r.range(0, 0.06) : r.range(ta, tb);
        this._point(r.next(), r.next() < 0.6 ? 1 : 0, tau, p);
        const m = this._mouth(t - tau);
        const vz = -(m.vb + m.vt) / 2;
        S.emit(p[0], p[1] + 0.01, p[2], r.range(-0.8, 0.8), r.range(0.2, 1.8) - G * tau * 0.6, vz * r.range(0.6, 1.1), r.range(0.3, 0.7), 0.03, r.range(0.05, 0.1), 0.7, -9.8, 0.25);
      }
    }
    // where it comes down on the floor: thrown up and out, raining back on whatever is there
    const fk = this._floorK(t);
    const land = 0.75 * (0.7 + 0.3 * k);
    if (t > 0.25) {
      this._acc.land += 150 * envelope(t - 0.25, this._flowT) * k * h;
      while (this._acc.land >= 1) {
        this._acc.land -= 1;
        const d = land + r.range(-0.35, 0.45);
        const half = 0.5 + 0.62 * d;
        S.emit(CX + r.range(-half, half) * 0.85, 0.03, STBD - d, r.range(-1.2, 1.2), r.range(1.0, 3.2), -r.range(0.5, 2.6), r.range(0.4, 0.95), 0.035, r.range(0.06, 0.12), 0.75, -9.8, 0.3);
      }
    }
    // flung off the roller as it runs out
    const F = this.front;
    if (F > 0.3 && fk > 0.1) {
      const speed = this._frontV;
      this._acc.roller += 70 * clamp(speed / 2.5) * fk * k * h;
      while (this._acc.roller >= 1) {
        this._acc.roller -= 1;
        const half = 0.5 + 0.62 * F;
        S.emit(CX + r.range(-half, half) * 0.9, 0.04, STBD - F + r.range(0, 0.12), r.range(-0.5, 0.5), r.range(0.3, 1.3), -speed * r.range(0.6, 1.2), r.range(0.3, 0.6), 0.028, r.range(0.05, 0.09), 0.65, -9.8, 0.4);
      }
    }
    // mist where it comes down and at the mouth
    this._acc.mist += 30 * (e + 0.3 * fk * (t < this._flowT + 1 ? 1 : 0)) * k * h;
    while (this._acc.mist >= 1) {
      this._acc.mist -= 1;
      const atMouth = r.next() < 0.35;
      const d = atMouth ? r.range(0.05, 0.3) : land + r.range(-0.3, 0.6);
      this.mist.emit(CX + r.range(-0.7, 0.7), atMouth ? r.range(0.2, 0.9) : r.range(0.1, 0.5), STBD - d, r.range(-0.3, 0.3), r.range(0.1, 0.5), -r.range(0.2, 0.9), r.range(1.3, 2.4), 0.35, r.range(0.9, 1.6), 0.13, 0.05, 0.9, r.range(-0.4, 0.4));
    }
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.05);
    const tm = finite(time) ? time : this.t;
    if (this.active) {
      this.t += h;
      const t = this.t;
      // the tongue's front: out from where the sheet first lands, fast at first, slowing as the water thins
      const Fmax = 3.5 * (0.6 + 0.4 * this.k);
      const F = t < 0.18 ? 0 : 0.3 + (Fmax - 0.3) * (1 - Math.exp(-(t - 0.18) / 1.05));
      this._frontV = h > 0 ? Math.max(0, (F - this.front) / h) : 0;
      this.front = F;
      this.reach = Math.max(this.reach, F);
      this._poseSheet();
      this._poseTongue();
      this._emit(h);
      if (t >= LIFE) {
        this.active = false;
        this.sheet.visible = false;
        this.tongue.visible = false;
      }
    }
    this._sheetU.uTime.value = tm;
    this._sheetU.uFlow.value = this.active ? 1 : 0;
    this._tongueU.uTime.value = tm;
    // the carpet stays dark where the water got to
    this._wetU.uReach.value = this.reach;
    this._wetU.uK.value = Math.min(1, this.reach * 2);
    this.spray.update(h);
    this.mist.update(h);
  }

  dispose() {
    this._sheetGeo.dispose();
    this._tongueGeo.dispose();
    this._wetGeo.dispose();
    this._sheetMat.dispose();
    this._tongueMat.dispose();
    this._wetMat.dispose();
    this.spray.dispose();
    this.mist.dispose();
    this.group.removeFromParent();
  }
}
