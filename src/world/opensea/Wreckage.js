// Wreckage big enough for one person to lie on, each one draw call (the table two, with its cloth): a planked
// hatch cover with rope beckets, a panelled mahogany cabin door with its brass number 47, a round saloon table
// upside down with its legs in the air and its cloth trailing in the sea. Each rides the swell by itself; loaded it
// sinks lower and tips; breakUp() works it apart plank by plank.
//
// Object frame: origin at the water surface under the piece's middle; its top (where a person lies) is `free` above
// the origin when nobody is on it. The long side runs along local X.

import * as THREE from 'three';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { RNG, TAU, clamp, smoothstep } from '../../core/mathx.js';
import { WRECK } from './layout.js';
import { ATLAS } from './paint.js';
import { PartRecorder, disposeParts } from './parts.js';

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);

/** A horizontal slice [v0, v1] (0..1) of an atlas region, for distinct grain on each plank. */
function slice(r, a, b) {
  return [r[0], r[1] + (r[3] - r[1]) * a, r[2], r[1] + (r[3] - r[1]) * b];
}

function buildHatch(b, rec, rng, S) {
  const top = S.free;
  const n = 7;
  const gap = 0.012;
  const pw = (S.width - gap * (n - 1)) / n;
  const L = S.length / 2;
  for (let i = 0; i < n; i++) {
    const z0 = -S.width / 2 + i * (pw + gap);
    rec.begin([0, top - 0.03, z0 + pw / 2]);
    const tint = new THREE.Color().setScalar(rng.range(0.68, 0.9));
    const short = rng.range(0, 0.04);
    b.box('w', -L + short, top - 0.055, z0, L - rng.range(0, 0.03), top, z0 + pw, { uv: 'fit', rect: slice(ATLAS.pine, i / n, (i + 1) / n), tint, grad: [0.75, 1] });
    // nail heads over the battens
    for (const x of [-0.82, 0, 0.82]) {
      for (const dz of [0.035, pw - 0.035]) b.box('w', x - 0.007, top, z0 + dz - 0.007, x + 0.007, top + 0.002, z0 + dz + 0.007, { uv: 'fit', rect: ATLAS.dark, tint: 0x4a4440 });
    }
    rec.end();
  }
  // battens across the underside, rope beckets through the end ones
  for (const x of [-0.82, 0, 0.82]) {
    rec.begin([x, top - 0.09, 0]);
    b.box('w', x - 0.055, top - 0.125, -S.width / 2 + 0.03, x + 0.055, top - 0.055, S.width / 2 - 0.03, { uv: 'fit', rect: slice(ATLAS.pine, 0.2, 0.35), tint: 0x9a8a78 });
    if (x !== 0) {
      const s = Math.sign(x);
      for (const z of [-0.3, 0.3]) {
        const g = new THREE.TorusGeometry(0.1, 0.019, 5, 10, Math.PI);
        g.rotateZ(-s * Math.PI / 2).translate(s * (L + 0.005), top - 0.06, z);
        b.geo('w', g, { rect: ATLAS.rope, tint: 0xb0a080 });
        // the becket's seizing
        b.box('w', s * L - 0.03, top - 0.075, z - 0.12, s * L + 0.03, top - 0.045, z + 0.12, { uv: 'fit', rect: ATLAS.rope, tint: 0x8a7a5a });
      }
    }
    rec.end();
  }
}

function buildDoor(b, rec, rng, S) {
  const top = S.free;
  const T = 0.045;
  const L = S.length / 2;
  const W = S.width / 2;
  const M = ATLAS.mahogany;
  const y0 = top - T;
  const sw = 0.12;
  const piece = (x0, x1, z0, z1, ya, yb, r0, r1, tint = 0xffffff) => {
    rec.begin([(x0 + x1) / 2, (ya + yb) / 2, (z0 + z1) / 2]);
    b.box('w', x0, ya, z0, x1, yb, z1, { uv: 'fit', rect: slice(M, r0, r1), tint, grad: [0.8, 1] });
  };
  // stiles, full length
  piece(-L, L, -W, -W + sw, y0, top, 0, 0.12);
  rec.end();
  piece(-L, L, W - sw, W, y0, top, 0.12, 0.24);
  // the lock: brass knob and rose on the lock rail, both faces
  for (const [yy, s] of [[top, 1], [y0, -1]]) {
    b.cyl('w', 0.035, [0.05, yy, W - 0.07], [0.05, yy + s * 0.012, W - 0.07], { seg: 10, rect: ATLAS.brass, tint: 0xd8b860 });
    b.cyl('w', 0.008, [0.05, yy + s * 0.012, W - 0.07], [0.05, yy + s * 0.06, W - 0.07], { seg: 6, rect: ATLAS.brass });
    b.geo('w', new THREE.SphereGeometry(0.03, 10, 8), { at: [0.05, yy + s * 0.075, W - 0.07], rect: ATLAS.brass, tint: 0xe0c070 });
  }
  b.box('w', 0.0, top, W - 0.095, 0.1, top + 0.004, W - 0.045, { uv: 'fit', rect: ATLAS.dark, tint: 0x1a1408 }); // the keyhole plate
  rec.end();
  // rails: bottom, lock, frieze, top
  const rails = [[-L + sw, -L + 0.2], [-0.1, 0.1], [0.52, 0.64], [L - 0.15, L - 0.0]];
  rails.forEach(([a, c], i) => {
    piece(a, c, -W + sw, W - sw, y0, top, 0.3 + i * 0.1, 0.38 + i * 0.1);
    if (i === 2) {
      // the brass number on the frieze rail
      b.quad('w', '+y', (a + c) / 2, top + 0.003, 0, 0.17, 0.095, { rect: ATLAS.plate, spin: Math.PI / 2 });
      b.box('w', (a + c) / 2 - 0.058, top, -0.095, (a + c) / 2 + 0.058, top + 0.002, 0.095, { uv: 'fit', rect: ATLAS.brass, tint: 0x8a6a2a });
    }
    rec.end();
  });
  // four sunk panels with a bolection moulding round each
  const bays = [[-L + 0.2, -0.1], [0.1, 0.52], [0.64, L - 0.15]];
  bays.forEach(([a, c], i) => {
    for (const [z0, z1] of i === 1 ? [[-W + sw, -0.02], [0.02, W - sw]] : [[-W + sw, W - sw]]) {
      piece(a, c, z0, z1, y0 + 0.012, top - 0.012, 0.75 + i * 0.07, 0.8 + i * 0.07, 0xd8c8c0);
      const m = 0.018;
      b.box('w', a, top - 0.012, z0, c, top - 0.004, z0 + m, { uv: 'fit', rect: slice(M, 0.9, 0.95) });
      b.box('w', a, top - 0.012, z1 - m, c, top - 0.004, z1, { uv: 'fit', rect: slice(M, 0.9, 0.95) });
      rec.end();
    }
  });
  void rng;
}

function circleBand(R, z0, z1, n = 18) {
  const s = new THREE.Shape();
  const a0 = Math.asin(clamp(z0 / R, -1, 1));
  const a1 = Math.asin(clamp(z1 / R, -1, 1));
  // right arc from z0 up to z1, then the left arc back down
  s.moveTo(Math.cos(a0) * R, z0);
  for (let i = 1; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    s.lineTo(Math.cos(a) * R, Math.sin(a) * R);
  }
  for (let i = 0; i <= n; i++) {
    const a = a1 + ((a0 - a1) * i) / n;
    s.lineTo(-Math.cos(a) * R, Math.sin(a) * R);
  }
  return s;
}

function buildTable(b, rec, rng, S) {
  const top = S.free; // the underside of the table top, facing up
  const R = S.length / 2;
  const T = 0.034;
  const boards = 4;
  for (let i = 0; i < boards; i++) {
    const z0 = -R + (2 * R * i) / boards + (i ? 0.004 : 0);
    const z1 = -R + (2 * R * (i + 1)) / boards - (i < boards - 1 ? 0.004 : 0);
    const g = new THREE.ExtrudeGeometry(circleBand(R, z0, z1), { depth: T, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1, curveSegments: 2 });
    // shape (x, y=z) extruded along +z -> lay it flat: shape y becomes world z, extrusion goes down from the top
    g.rotateX(Math.PI / 2).translate(0, top, 0);
    // uvs: planar from x / z, into a slice of the mahogany
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    for (let k = 0; k < p.count; k++) uv.setXY(k, (p.getX(k) / (2 * R)) + 0.5, (p.getZ(k) / (2 * R)) + 0.5);
    rec.begin([0, top - T / 2, (z0 + z1) / 2]);
    b.geo('w', g, { rect: slice(ATLAS.mahogany, i / boards, (i + 1) / boards), tint: new THREE.Color().setScalar(rng.range(0.8, 0.95)) });
    rec.end();
  }
  // the apron under the top (now above it): four rails between the legs
  const ar = R * 0.72;
  const legs = [0, 1, 2, 3].map((i) => (i / 4) * TAU + Math.PI / 4);
  for (let i = 0; i < 4; i++) {
    const a = legs[i];
    const c = legs[(i + 1) % 4];
    const ax = Math.cos(a) * ar;
    const az = Math.sin(a) * ar;
    const cx = Math.cos(c) * ar;
    const cz = Math.sin(c) * ar;
    const mx = (ax + cx) / 2;
    const mz = (az + cz) / 2;
    const len = Math.hypot(cx - ax, cz - az);
    rec.begin([mx, top + 0.05, mz]);
    const g = new THREE.BoxGeometry(len - 0.06, 0.1, 0.024);
    g.rotateY(-Math.atan2(cz - az, cx - ax)).translate(mx, top + 0.05, mz);
    b.geo('w', g, { rect: slice(ATLAS.mahogany, 0.1 * i, 0.1 * i + 0.08) });
    rec.end();
  }
  // turned legs, standing up into the air
  for (const a of legs) {
    const x = Math.cos(a) * ar;
    const z = Math.sin(a) * ar;
    rec.begin([x, top + 0.1, z]);
    const prof = [[0.045, 0], [0.045, 0.12], [0.034, 0.14], [0.05, 0.2], [0.03, 0.26], [0.03, 0.5], [0.024, 0.62], [0.03, 0.66], [0.034, 0.69], [0.001, 0.7]];
    const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 10);
    g.rotateZ(0.06 * Math.cos(a)).rotateX(-0.06 * Math.sin(a)).translate(x, top, z);
    b.geo('w', g, { rect: slice(ATLAS.mahogany, 0.5, 0.7), tint: 0xd0c0b8 });
    b.cyl('w', 0.012, [x, top + 0.7, z], [x, top + 0.74, z], { seg: 6, rect: ATLAS.brass }); // a castor's stem
    rec.end();
  }
}

export class Wreck {
  constructor(kind, mats, seed = 1) {
    const S = WRECK[kind];
    if (!S) throw new Error(`[opensea] unknown wreckage "${kind}"`);
    this.kind = kind;
    this.spec = S;
    this.rng = new RNG(seed * 977 + 3);
    this.radius = S.radius;
    this.deck = S.deck;
    this.free = S.free;
    this.x = 0;
    this.z = 0;
    this.load = 0;
    this.loadDir = Math.PI; // the load comes from -X (the swimmer arrives from astern)
    this.broken = false;
    this.breaking = -1;
    this.yaw = kind === 'hatch' ? Math.PI / 2 - 0.2 : kind === 'door' ? Math.PI / 2 + 0.3 : 0.4;
    this.object = new THREE.Group();
    this.object.name = `opensea:wreck:${kind}`;
    this.mats = mats;

    const b = new GeoBatch();
    const rec = new PartRecorder(b, 'w');
    if (kind === 'hatch') buildHatch(b, rec, this.rng, S);
    else if (kind === 'door') buildDoor(b, rec, this.rng, S);
    else buildTable(b, rec, this.rng, S);
    this.mesh = rec.build(mats.atlas, `opensea:wreck:${kind}:parts`);
    this.object.add(this.mesh);
    this.parts = this.mesh.userData.parts.map((p) => ({ ...p, off: new THREE.Vector3(), vel: new THREE.Vector3(), spin: 0, rot: 0, tilt: new THREE.Vector2() }));

    if (kind === 'table') this._buildCloth();
    this._tilt = new THREE.Vector2();
    this._phase = this.rng.range(0, TAU);
    this._t = 0;
    this._slop = 0;
  }

  _buildCloth() {
    const NU = 9;
    const NV = 7;
    const g = new THREE.PlaneGeometry(1, 1, NU, NV);
    const col = new Float32Array(g.attributes.position.count * 3).fill(0.24);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const uv = g.attributes.uv;
    const r = ATLAS.cloth;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, r[0] + (r[2] - r[0]) * uv.getX(i), r[1] + (r[3] - r[1]) * uv.getY(i));
    this.cloth = new THREE.Mesh(g, this.mats.atlas);
    this.cloth.name = 'opensea:wreck:table:cloth';
    this.cloth.frustumCulled = false;
    this.cloth.userData = { NU, NV, dir: this.rng.range(0, TAU), drift: new THREE.Vector2() };
    this.object.add(this.cloth);
  }

  setLoad(k) {
    if (!Number.isFinite(k)) return;
    this.load = clamp(k, 0, 1);
  }

  breakUp() {
    if (this.broken || this.breaking >= 0) return;
    this.breaking = 0;
    const r = this.rng;
    for (const p of this.parts) {
      const dx = p.rest.x + r.range(-0.2, 0.2);
      const dz = p.rest.z + r.range(-0.2, 0.2);
      const l = Math.hypot(dx, dz) || 1;
      const s = r.range(0.25, 0.6);
      p.vel.set((dx / l) * s, 0, (dz / l) * s);
      p.spin = r.range(-0.5, 0.5);
      p.tilt.set(r.range(-0.25, 0.25), r.range(-0.25, 0.25));
    }
    this._world = this.object.position.clone();
    if (this.onBreak) this.onBreak(this.object.position.x, this.object.position.y + this.free, this.object.position.z);
  }

  /** @param {number} dt  @param {{ getSurfaceAt: Function, getHeightAt: Function, foam: object, spray: object, sea: object }} host */
  update(dt, host) {
    this._t += dt;
    const t = this._t;
    const o = this.object;
    const S = this.spec;
    const s = host.getSurfaceAt(this.x, this.z, {});
    // average the height over the piece so the swell lifts it as a whole, not at a point
    const c = Math.cos(this.yaw);
    const sn = Math.sin(this.yaw);
    const hl = S.length * 0.4;
    const h = (s.height * 2 + host.getHeightAt(this.x + c * hl, this.z - sn * hl) + host.getHeightAt(this.x - c * hl, this.z + sn * hl)) / 4;
    const lk = this.load;
    const sinkBy = (this.free - this.deck) * smoothstep(0, 0.9, lk);
    const bob = 0.018 * Math.sin(t * 2.3 + this._phase) * (1 - 0.6 * lk);
    o.position.set(this.x, h - sinkBy + bob, this.z);

    if (this.breaking < 0 && !this.broken) {
      // tilt toward the slope (wood lags behind the water), rock a little, tip toward a climber
      const k = 1 - Math.exp(-dt * 3);
      this._tilt.x += (-s.dz * 0.85 - this._tilt.x) * k;
      this._tilt.y += (s.dx * 0.85 - this._tilt.y) * k;
      const rock = 0.035 * (1 - 0.5 * lk);
      const tip = 0.2 * Math.sin(Math.PI * clamp(lk / 0.8, 0, 1));
      const ld = this.loadDir;
      _e.set(
        this._tilt.x + rock * Math.sin(t * 1.4 + this._phase) + Math.sin(ld) * tip,
        this.yaw,
        this._tilt.y + rock * 0.7 * Math.sin(t * 1.1 + this._phase * 1.7) - Math.cos(ld) * tip,
        'XZY',
      );
      // world tilt first, then the yaw
      _q.setFromEuler(_e);
      o.quaternion.copy(_q);
    } else {
      this._updateBreak(dt, host);
    }
    if (this.cloth) this._updateCloth(dt, host);
    // the sea slopping over its edges
    this._slop -= dt;
    if (host.foam) {
      if (this._slop <= 0 && !this.broken) {
        this._slop = this.rng.range(0.7, 2.2);
        const a = this.rng.range(0, TAU);
        const px = this.x + Math.cos(a) * S.length * 0.45;
        const pz = this.z + Math.sin(a) * S.width * 0.45;
        host.foam.add({ x: px, z: pz, kind: 'patch', length: 0.55, width: 0.35, angle: a, life: 2.0, grow: 1.6, alpha: 0.22 });
        if (lk > 0.2 && host.spray) host.spray.bubble(px, h, pz, 0.35);
      }
    }
  }

  _updateBreak(dt, host) {
    this.breaking += dt;
    const bt = this.breaking;
    const o = this.object;
    // settle level, keep the yaw: the pieces float by themselves from now on
    o.quaternion.setFromAxisAngle(UP, this.yaw);
    const c = Math.cos(this.yaw);
    const sn = Math.sin(this.yaw);
    const work = smoothstep(0, 0.45, bt); // it shudders and works loose, then comes apart
    const r = this.rng;
    for (const p of this.parts) {
      if (bt > 0.3) {
        p.off.addScaledVector(p.vel, dt * work);
        p.vel.multiplyScalar(Math.exp(-dt * 0.35));
        p.rot += p.spin * dt * work;
      } else {
        p.off.set(r.range(-0.01, 0.01), 0, r.range(-0.01, 0.01));
      }
      const lx = p.rest.x + p.off.x;
      const lz = p.rest.z + p.off.z;
      // world position of the piece, its own bit of sea
      const wx = o.position.x + c * lx + sn * lz;
      const wz = o.position.z - sn * lx + c * lz;
      const sh = host.getSurfaceAt(wx, wz, {});
      // waterlogged pieces float lower
      const y = sh.height - o.position.y + (p.rest.y - this.free) * 0.6 - 0.02 * work;
      p.bone.position.set(lx, y, lz);
      _e.set(p.tilt.x * work - sh.dz * 0.6, p.rot, p.tilt.y * work + sh.dx * 0.6, 'XYZ');
      p.bone.quaternion.setFromEuler(_e);
    }
    if (bt >= 1.5) this.broken = true;
  }

  _updateCloth(dt, host) {
    const cl = this.cloth;
    const d = cl.userData;
    const pos = cl.geometry.attributes.position;
    const o = this.object;
    o.updateMatrixWorld();
    const inv = new THREE.Matrix4().copy(o.matrixWorld).invert();
    const R = this.spec.length / 2;
    // after the break the cloth floats free and drifts off
    if (this.broken || this.breaking >= 0) d.drift.x += dt * 0.12;
    const dir = d.dir;
    const ux = Math.cos(dir);
    const uz = Math.sin(dir);
    const t = this._t;
    for (let j = 0; j <= d.NV; j++) {
      for (let i = 0; i <= d.NU; i++) {
        const u = i / d.NU; // 0 under the table .. 1 the far end, trailing in the sea
        const v = j / d.NV - 0.5; // across
        // a wet cloth: ragged at its far end, rucked, half awash
        const dist = R * 0.55 + u * (1.45 + 0.3 * Math.sin(v * 7.3 + dir * 3)) + d.drift.x;
        const across = v * (1.2 + 0.45 * u) + 0.12 * u * Math.sin(u * 5 + v * 2);
        const wx = this.x + ux * dist - uz * across + Math.sin(t * 0.9 + u * 4 + v * 3) * 0.06 * u;
        const wz = this.z + uz * dist + ux * across + Math.cos(t * 0.7 + u * 3) * 0.06 * u;
        const under = (1 - smoothstep(R * 0.55, R + 0.05, dist)) * (this.broken ? 0 : 1);
        const awash = 0.02 * Math.sin(u * 9 + v * 6.5 + t * 0.8) - 0.012;
        const wy = host.getHeightAt(wx, wz) + awash * smoothstep(0.1, 0.5, u) + 0.01 + under * (this.free - 0.06);
        _v.set(wx, wy, wz).applyMatrix4(inv);
        pos.setXYZ(j * (d.NU + 1) + i, _v.x, _v.y, _v.z);
      }
    }
    pos.needsUpdate = true;
    cl.geometry.computeVertexNormals();
  }

  dispose() {
    disposeParts(this.mesh);
    if (this.cloth) {
      this.cloth.geometry.dispose();
      this.cloth.removeFromParent();
    }
    this.object.removeFromParent();
  }
}
