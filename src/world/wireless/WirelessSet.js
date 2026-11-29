// WirelessSet - everything electrical in the wireless room (Part 6): the transmitter's four valves and the orange
// light they throw, the desk lamp, the receiver's lit tuning scale and pilot lamps, its signal lamp and tuning meter,
// the transmitter's three meters, the spark gap and its arcs, the sparks, the smoke, and the low fill light.
//
//   new WirelessSet(mats, parent, fx, key)      fx: { sparks, smoke } ParticleSystems; key: MorseKey
//   setPower(k)      0 dark .. 1 full: valves (with a filament's lag), lamp, scale, pilots, meters together
//   power            the k last set
//   arcWarn(k)       0..1, persists: sparks crawl round the spark gap, a violet flicker in the valve window, the lamp
//                    flickers harder as k rises.   warn: the k last set
//   arc(strength=1)  a violent blue-white arc for about a second (0.8 + 0.25 strength s): the room flashes blue, sparks
//                    shower to the floor, a wisp of smoke.   arcing: true while it lasts. strength clamped 0..2
//   receive(k)       0..1: the receiver's signal lamp and tuning meter follow k.   receiving: the k last set
//   die()            a last flash, the valves fade to black over 1.5 s, smoke pours from the cabinet. Idempotent.
//                    dead: true. Afterwards setPower / arcWarn / arc / receive do nothing.
//   lampAfterDeath   0..1 (default 0.1): what the desk lamp keeps after die() - a dim, failing glow
//   levels           { valves, lamp, panel, signal, window }: the brightness of each now (0..)
//   lights           { ambient, lamp, valves, arc }  (never hidden: switched off = intensity 0; no shadows)
//   needles          { aerial, ht, filament, tune }  Object3D (rotation.z = the needle's angle)
//   update(dt, time), dispose()

import * as THREE from 'three';
import { clamp, damp, valueNoise2, RNG } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { watlasRect, METER } from './paint.js';
import { TX, RX, LAMP } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

export const LIGHT = {
  ambient: 0.55, // the hemisphere fill at full power
  ambientDead: 0.22, // ... after the set has died
  lamp: 0.9, // candela, the desk lamp at full power
  valves: 2.4, // the valves' orange glow
  arc: 16, // the arc's flash at strength 1
  buzz: 0.5, // the gap buzzing while the key is down, at full power
};
const GLOW = { valves: 3.4, lamp: 1.1, panel: 0.55, signal: 2.2, window: 1.0 };

const MAX_VERTS = 1600;

/** A meter needle on a face: a holder at the pivot (its +z out of the face), the needle along +y (rotation.z). */
export function makeNeedle(mats, parent, at, ry, len, name, tint = 0x0c0b0a) {
  const holder = new THREE.Object3D();
  holder.name = `${name}:holder`;
  holder.position.set(at[0], at[1], at[2]);
  holder.rotation.y = ry;
  parent.add(holder);
  const b = new GeoBatch();
  b.geo('bakelite', new THREE.BoxGeometry(Math.max(0.0018, len * 0.045), len * 1.22, 0.0015), { at: [0, len * 0.39, 0], tint });
  b.geo('bakelite', new THREE.CylinderGeometry(len * 0.07, len * 0.07, 0.003, 8), { rot: [Math.PI / 2, 0, 0], at: [0, 0, 0.001], tint: 0x1a1816 });
  const mesh = b.build(() => mats.set.bakelite, holder, name)[0];
  mesh.castShadow = false;
  return { holder, mesh };
}

export class WirelessSet {
  constructor(mats, parent, fx, key) {
    this.mats = mats;
    this.fx = fx;
    this.key = key;
    this.power = 1;
    this.warn = 0;
    this.arcing = false;
    this.receiving = 0;
    this.dead = false;
    this.lampAfterDeath = 0.1;
    this.levels = { valves: 1, lamp: 1, panel: 1, signal: 0, window: 0 };
    this._t = 0;
    this._rng = new RNG(4471);
    this._arc = null;
    this._death = null;
    this._wasPressed = false;
    this._acc = { key: 0, crawl: 0, shower: 0, smoke: 0 };
    this._meter = { aerial: 0, ht: 0.72, filament: 0.68, tune: 0 };
    this.group = new THREE.Group();
    this.group.name = 'WirelessSet';
    parent.add(this.group);

    // ---- lights
    const amb = new THREE.HemisphereLight(0x3c4656, 0x120e0c, LIGHT.ambient);
    amb.name = 'WirelessSet:fill';
    amb.position.set(0, 1, 0);
    const lamp = new THREE.PointLight(0xffc27a, LIGHT.lamp, 6, 2);
    lamp.name = 'WirelessSet:lamp';
    lamp.position.set(LAMP.shade.x - 0.03, LAMP.shade.y - 0.1, LAMP.shade.z);
    const valves = new THREE.PointLight(0xff7a2a, LIGHT.valves, 4.5, 2);
    valves.name = 'WirelessSet:valves';
    valves.position.set((TX.win.x0 + TX.win.x1) / 2, (TX.win.y0 + TX.win.y1) / 2, TX.faceZ - 0.28);
    const arc = new THREE.PointLight(0xb4c8ff, 0, 10, 2);
    arc.name = 'WirelessSet:arc';
    arc.position.set(TX.gap.x - 0.1, TX.gap.y - 0.15, TX.gap.z - 0.7);
    this.lights = { ambient: amb, lamp, valves, arc };
    this.group.add(amb, lamp, valves, arc);

    // ---- glowing things (unlit): the valves' filaments, the lamp's bulb, the scale and pilots, the signal lamp
    const g = mats.glow;
    const vb = new GeoBatch();
    for (const v of TX.valves) {
      const y0 = v.y0 + 0.095;
      const y1 = v.y1 - 0.125;
      vb.cyl('v', 0.006, [v.x, y0, v.z - 0.004], [v.x, y1, v.z - 0.004], { seg: 6, tint: new THREE.Color(1.0, 0.6, 0.28) });
      vb.cyl('v', 0.016, [v.x, y0 - 0.01, v.z - 0.004], [v.x, y1 + 0.01, v.z - 0.004], { seg: 8, open: true, tint: new THREE.Color(0.38, 0.17, 0.05) });
      vb.cyl('v', 0.042, [v.x, v.y0 + 0.06, v.z], [v.x, v.y1 - 0.06, v.z], { seg: 10, open: true, tint: new THREE.Color(0.12, 0.045, 0.012) });
    }
    this.valveGlow = vb.build(() => g.valves, this.group, 'valveGlow')[0];
    const lb = new GeoBatch();
    lb.geo('b', new THREE.SphereGeometry(0.026, 10, 8), { at: [LAMP.shade.x, LAMP.shade.y - 0.028, LAMP.shade.z], scale: [1, 1.15, 1], tint: new THREE.Color(1, 0.86, 0.62) });
    this.lampGlow = lb.build(() => g.lamp, this.group, 'lampGlow')[0];
    const pb = new GeoBatch();
    const panelX = RX.x0 - 0.0005;
    const pw = RX.z1 - RX.z0;
    const ph = RX.y1 - RX.y0;
    const pu = (u) => RX.z0 + pw * u;
    const pv = (v) => RX.y1 - ph * v;
    pb.quad('p', '-x', panelX - 0.0035, pv(0.325), pu(0.5), pw * 0.56, ph * 0.27, { rect: watlasRect('rxScale') });
    pb.quad('p', '-x', panelX - 0.0045, pv(0.325), pu(0.5), pw * 0.7, ph * 0.5, { rect: watlasRect('glowAmber'), tint: new THREE.Color(0.14, 0.08, 0.03) });
    pb.quad('p', '-x', panelX - 0.004, pv(0.12), pu(0.89), 0.05, 0.05, { rect: watlasRect('pilotRed') });
    pb.quad('p', '-z', 0.36, 1.46, TX.z0 - 0.006, 0.07, 0.07, { rect: watlasRect('pilotRed') });
    pb.quad('p', '-z', -0.17, 1.46, TX.z0 - 0.006, 0.07, 0.07, { rect: watlasRect('glowAmber') });
    this.panelGlow = pb.build(() => g.panel, this.group, 'panelGlow')[0];
    const sb = new GeoBatch();
    sb.quad('s', '-x', panelX - 0.0045, pv(0.33), pu(0.89), 0.085, 0.085, { rect: watlasRect('pilotGreen') });
    this.signalGlow = sb.build(() => g.signal, this.group, 'signalGlow')[0];
    const wb = new GeoBatch();
    const W = TX.win;
    wb.quad('w', '-z', (W.x0 + W.x1) / 2, (W.y0 + W.y1) / 2, TX.faceZ + 0.035, (W.x1 - W.x0) * 1.15, (W.y1 - W.y0) * 1.4, { tint: new THREE.Color(0.55, 0.32, 1.0) });
    this.windowGlow = wb.build(() => g.window, this.group, 'windowGlow')[0];
    for (const m of [this.valveGlow, this.lampGlow, this.panelGlow, this.signalGlow, this.windowGlow]) {
      m.castShadow = false;
      m.receiveShadow = false;
      m.renderOrder = 6;
    }

    // ---- the arc: thin crossed ribbons along jagged bolts and a flare, rebuilt every frame while it shows
    const ag = new THREE.BufferGeometry();
    this._aPos = new Float32Array(MAX_VERTS * 3);
    this._aUv = new Float32Array(MAX_VERTS * 2);
    this._aCol = new Float32Array(MAX_VERTS * 3);
    const aidx = new Uint16Array((MAX_VERTS / 4) * 6);
    for (let q = 0; q < MAX_VERTS / 4; q++) aidx.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3], q * 6);
    ag.setIndex(new THREE.BufferAttribute(aidx, 1));
    ag.setAttribute('position', new THREE.BufferAttribute(this._aPos, 3).setUsage(THREE.DynamicDrawUsage));
    ag.setAttribute('uv', new THREE.BufferAttribute(this._aUv, 2).setUsage(THREE.DynamicDrawUsage));
    ag.setAttribute('color', new THREE.BufferAttribute(this._aCol, 3).setUsage(THREE.DynamicDrawUsage));
    ag.setDrawRange(0, 0);
    this.arcMesh = new THREE.Mesh(ag, g.arc);
    this.arcMesh.name = 'WirelessSet:arc';
    this.arcMesh.frustumCulled = false;
    this.arcMesh.renderOrder = 12;
    this.arcMesh.visible = false;
    this.group.add(this.arcMesh);
    this._nv = 0;

    // ---- the meters' needles
    const mp = (m) => [m.x, m.y - m.r + m.r * 2 * METER.pivot, TX.z0 - 0.008];
    const mlen = (m) => m.r * 2 * 0.34;
    const [mA, mV, mF] = TX.meters;
    const tm = { z: pu(0.12), y: pv(0.33), r: 0.05 };
    this._needles = {
      aerial: makeNeedle(mats, this.group, mp(mA), Math.PI, mlen(mA), 'needle:aerial'),
      ht: makeNeedle(mats, this.group, mp(mV), Math.PI, mlen(mV), 'needle:ht'),
      filament: makeNeedle(mats, this.group, mp(mF), Math.PI, mlen(mF), 'needle:filament'),
      tune: makeNeedle(mats, this.group, [panelX - 0.007, tm.y - tm.r + tm.r * 2 * METER.pivot, tm.z], -Math.PI / 2, tm.r * 2 * 0.34, 'needle:tune', 0x3a0c08),
    };
    this.needles = {};
    for (const [k, n] of Object.entries(this._needles)) this.needles[k] = n.mesh;

    this._apply();
  }

  // ------------------------------------------------------------------ contract
  setPower(k) {
    if (!finite(k) || this.dead) return;
    this.power = clamp(k);
    // the lamp and the lit scale follow at once (the valves' filaments take their time, in update)
    this.levels.lamp = Math.pow(this.power, 0.6);
    this.levels.panel = this.power;
    this._apply();
  }

  arcWarn(k) {
    if (!finite(k) || this.dead) return;
    this.warn = clamp(k);
  }

  arc(strength = 1) {
    if (!finite(strength) || this.dead) return;
    const s = clamp(strength, 0, 2);
    if (s <= 0) return;
    this.arcing = true;
    this._arc = { t: 0, dur: 0.8 + 0.25 * s, s };
    const G = TX.gap;
    for (let i = 0; i < Math.round(45 * s); i++) this._showerSpark(1.2 + 0.6 * s);
    for (let i = 0; i < 5; i++) this._smoke(G.x, G.y + 0.03, G.z, 0.6);
  }

  receive(k) {
    if (!finite(k) || this.dead) return;
    this.receiving = clamp(k);
  }

  die() {
    if (this.dead) return;
    this.dead = true;
    this.warn = 0;
    this.receiving = 0;
    this.arcing = false;
    this._arc = null;
    this._death = { t: 0, from: Math.max(this.levels.valves, 0.15), lamp: this.levels.lamp };
    const G = TX.gap;
    for (let i = 0; i < 60; i++) this._showerSpark(2.0);
    for (let i = 0; i < 8; i++) this._smoke(G.x, G.y, G.z, 0.8);
  }

  // ------------------------------------------------------------------ particles
  _showerSpark(speed) {
    const r = this._rng;
    const G = TX.gap;
    const a = r.range(0, Math.PI * 2);
    this.fx.sparks.emit({
      position: [G.x + r.range(-0.03, 0.03), G.y + r.range(-0.02, 0.02), G.z - 0.06],
      velocity: [Math.cos(a) * speed * r.range(0.3, 1), r.range(-0.2, 1.1) * speed, -r.range(0.3, 1.2) * speed],
      life: r.range(0.45, 1.05),
      size: [r.range(0.02, 0.045), 0.006],
      color: 0xe6f0ff,
      colorEnd: 0xff6a1c,
      alpha: 1,
      fadeIn: 0,
      fadeOut: 0.4,
      gravity: -9.8,
      drag: 0.35,
    });
  }

  _crawlSpark(k) {
    const r = this._rng;
    const G = TX.gap;
    const s = r.sign();
    const a = r.range(0, Math.PI * 2);
    const rr = G.ballR + r.range(0.0, 0.02);
    this.fx.sparks.emit({
      position: [G.x + s * G.half + Math.cos(a) * rr, G.y + Math.sin(a) * rr, G.z + r.range(-0.015, 0.01)],
      velocity: [r.range(-0.25, 0.25), r.range(-0.15, 0.3), r.range(-0.25, 0.05)],
      life: r.range(0.06, 0.2),
      size: [r.range(0.012, 0.022) * (0.7 + k * 0.6), 0.004],
      color: 0xd8e4ff,
      colorEnd: 0x8a7aff,
      alpha: 1,
      fadeIn: 0,
      fadeOut: 0.5,
      gravity: 0,
      drag: 2,
    });
  }

  _keySpark() {
    const r = this._rng;
    const c = this.key.contact;
    this.fx.sparks.emit({
      position: [c.x + r.range(-0.002, 0.002), c.y + r.range(-0.002, 0.002), c.z + r.range(-0.004, 0.004)],
      velocity: [r.range(-0.3, 0.3), r.range(0.05, 0.45), r.range(-0.3, 0.3)],
      life: r.range(0.05, 0.14),
      size: [r.range(0.008, 0.016), 0.003],
      color: 0xeef4ff,
      colorEnd: 0x7a9aff,
      alpha: 1,
      fadeIn: 0,
      fadeOut: 0.5,
      gravity: -2,
      drag: 3,
    });
  }

  _smoke(x, y, z, k = 1) {
    const r = this._rng;
    this.fx.smoke.emit({
      position: [x + r.range(-0.05, 0.05), y, z + r.range(-0.04, 0.04)],
      velocity: [r.range(-0.06, 0.06), r.range(0.12, 0.3) * k, -r.range(0.0, 0.12)],
      life: r.range(2.2, 4.0),
      size: [r.range(0.06, 0.12), r.range(0.4, 0.75) * k],
      color: 0x262624,
      colorEnd: 0x121212,
      alpha: 0.55,
      fadeIn: 0.15,
      fadeOut: 0.6,
      gravity: 0.04,
      drag: 0.6,
      rotation: r.range(0, 6.28),
      spin: r.range(-0.4, 0.4),
    });
  }

  // ------------------------------------------------------------------ the arc mesh
  _quad(ax, ay, az, bx, by, bz, ex, ey, ez, cr, cg, cb) {
    if (this._nv + 4 > MAX_VERTS) return;
    const p = this._aPos;
    const u = this._aUv;
    const c = this._aCol;
    const i = this._nv;
    const set = (k, x, y, z, uu, vv) => {
      p[k * 3] = x;
      p[k * 3 + 1] = y;
      p[k * 3 + 2] = z;
      u[k * 2] = uu;
      u[k * 2 + 1] = vv;
      c[k * 3] = cr;
      c[k * 3 + 1] = cg;
      c[k * 3 + 2] = cb;
    };
    set(i, ax - ex, ay - ey, az - ez, 0, 0.5);
    set(i + 1, bx - ex, by - ey, bz - ez, 0, 0.5);
    set(i + 2, bx + ex, by + ey, bz + ez, 1, 0.5);
    set(i + 3, ax + ex, ay + ey, az + ez, 1, 0.5);
    this._nv += 4;
  }

  /** A jagged bolt from a to b: `segs` pieces, sideways jitter, an upward bow, two crossed ribbons of `width`. */
  _bolt(a, b, segs, jitter, bow, width, col) {
    const r = this._rng;
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const s = i / segs;
      const env = Math.sin(Math.PI * s);
      pts.push([
        a[0] + (b[0] - a[0]) * s + (i && i < segs ? r.range(-1, 1) * jitter * env : 0),
        a[1] + (b[1] - a[1]) * s + env * bow + (i && i < segs ? r.range(-1, 1) * jitter * env : 0),
        a[2] + (b[2] - a[2]) * s + (i && i < segs ? r.range(-1, 1) * jitter * env * 0.6 : 0),
      ]);
    }
    for (let i = 0; i < segs; i++) {
      const [ax, ay, az] = pts[i];
      const [bx, by, bz] = pts[i + 1];
      let dx = bx - ax;
      let dy = by - ay;
      let dz = bz - az;
      const L = Math.hypot(dx, dy, dz) || 1e-6;
      dx /= L;
      dy /= L;
      dz /= L;
      // e1 = d x Z (in the face's plane), e2 = d x e1
      let e1x = dy;
      let e1y = -dx;
      let e1z = 0;
      const l1 = Math.hypot(e1x, e1y) || 1;
      e1x /= l1;
      e1y /= l1;
      const e2x = dy * e1z - dz * e1y;
      const e2y = dz * e1x - dx * e1z;
      const e2z = dx * e1y - dy * e1x;
      const w = width / 2;
      for (const [k, cmul] of [[3.2, 0.2], [1, 1]]) { // prettier-ignore
        this._quad(ax, ay, az, bx, by, bz, e1x * w * k, e1y * w * k, e1z * w * k, col[0] * cmul, col[1] * cmul, col[2] * cmul);
        this._quad(ax, ay, az, bx, by, bz, e2x * w * k, e2y * w * k, e2z * w * k, col[0] * cmul, col[1] * cmul, col[2] * cmul);
      }
    }
  }

  _flare(x, y, z, size, col) {
    if (this._nv + 4 > MAX_VERTS) return;
    const p = this._aPos;
    const u = this._aUv;
    const c = this._aCol;
    const i = this._nv;
    const pts = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]; // prettier-ignore
    pts.forEach(([sx, sy, uu, vv], k) => {
      p.set([x + sx * size, y + sy * size, z], (i + k) * 3);
      u.set([uu, vv], (i + k) * 2);
      c.set(col, (i + k) * 3);
    });
    this._nv += 4;
  }

  _buildArc(h, t) {
    this._nv = 0;
    const r = this._rng;
    const G = TX.gap;
    const A = [G.x - G.half + G.ballR * 0.9, G.y, G.z];
    const B = [G.x + G.half - G.ballR * 0.9, G.y, G.z];
    const face = TX.faceZ - 0.016;
    const alive = !this.dead;
    let flare = 0;
    // the big arc (or the death flash)
    const big = this._arc ? this._arc.s * this._arcEnv : this._death && this._death.t < 0.25 ? 1.3 * (1 - this._death.t / 0.25) : 0;
    if (big > 0.02) {
      const s = Math.min(1.6, big);
      for (let i = 0; i < 2 + Math.round(s); i++) this._bolt(A, B, 8, 0.012 * s, r.range(0.005, 0.05) * s, 0.0045, [0.85, 0.92, 1.0]);
      const branches = 2 + Math.round(3 * s);
      for (let i = 0; i < branches; i++) {
        const from = r.chance(0.5) ? A : B;
        const a = r.range(0, Math.PI * 2);
        const d = r.range(0.05, 0.16) * (0.6 + 0.4 * s);
        const to = r.chance(0.6) ? [G.x + Math.cos(a) * d, G.y + Math.sin(a) * d * 0.6, face] : [G.x + Math.cos(a) * G.coverR * 0.9, G.y + Math.sin(a) * G.coverR * 0.9, G.z - G.coverR * 0.5];
        this._bolt(from, to, 7, 0.016 * s, 0, 0.0028, [0.62, 0.7, 1.0]);
      }
      flare = Math.max(flare, 0.045 + 0.035 * s);
    }
    // the gap buzzing while the key is down
    if (alive && this._buzz > 0) {
      this._bolt(A, B, 6, 0.004, r.range(0.0, 0.01), 0.0028 * (0.6 + 0.4 * this._buzz), [0.7, 0.8, 1.0].map((c) => c * this._buzz));
      flare = Math.max(flare, 0.032 * this._buzz);
    }
    // warning: little arcs crawling off the balls
    if (alive && this.warn > 0 && r.chance(0.25 + 0.6 * this.warn)) {
      const n = 1 + Math.round(this.warn * 2);
      for (let i = 0; i < n; i++) {
        const sgn = r.sign();
        const c = [G.x + sgn * G.half, G.y, G.z];
        const a = r.range(0, Math.PI * 2);
        const from = [c[0] + Math.cos(a) * G.ballR, c[1] + Math.sin(a) * G.ballR, c[2]];
        const d = G.ballR + r.range(0.01, 0.035 + 0.03 * this.warn);
        const a2 = a + r.range(-0.8, 0.8);
        const to = [c[0] + Math.cos(a2) * d, c[1] + Math.sin(a2) * d, c[2] + r.range(-0.01, 0.01)];
        this._bolt(from, to, 4, 0.005, 0, 0.0032, [0.6, 0.55, 1.0].map((v) => v * (0.5 + 0.5 * this.warn)));
      }
      flare = Math.max(flare, 0.03 * this.warn);
    }
    if (flare > 0) {
      const k = Math.min(0.8, flare * 8);
      this._flare(G.x, G.y, G.z - 0.002, flare, [0.55 * k, 0.65 * k, 1.0 * k]);
      this._flare(G.x, G.y, G.z - 0.003, flare * 0.35, [0.7 * k, 0.75 * k, 0.8 * k]);
    }
    const geo = this.arcMesh.geometry;
    geo.setDrawRange(0, (this._nv / 4) * 6);
    if (this._nv > 0) {
      geo.attributes.position.needsUpdate = true;
      geo.attributes.uv.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    }
    this.arcMesh.visible = this._nv > 0;
  }

  // ------------------------------------------------------------------ levels
  _flick(t, f, seed) {
    const n1 = valueNoise2(t * (4 + 9 * f), 1.7, seed);
    const n2 = valueNoise2(t * 33, 2.9, seed + 2);
    const drop = clamp((n1 - (1 - f * 0.75)) / 0.07);
    return clamp((1 - drop * 0.9) * (1 - f * 0.3 * n2));
  }

  _apply() {
    const L = this.levels;
    const lg = this.lights;
    lg.lamp.intensity = LIGHT.lamp * L.lamp;
    lg.valves.intensity = LIGHT.valves * L.valves;
    const fill = this.dead ? LIGHT.ambientDead : LIGHT.ambient * Math.min(1, this.power * 3);
    lg.ambient.intensity = fill;
    const g = this.mats.glow;
    g.valves.color.setScalar(GLOW.valves * L.valves);
    g.lamp.color.setScalar(GLOW.lamp * Math.min(1.2, L.lamp));
    g.panel.color.setScalar(GLOW.panel * L.panel);
    g.signal.color.setScalar(GLOW.signal * L.signal);
    g.window.color.setScalar(GLOW.window * L.window);
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = finite(time) ? time : this._t + h;
    const t = this._t;
    const r = this._rng;
    const L = this.levels;
    const alive = !this.dead;
    const pressed = alive && this.key.pressed && this.power > 0.1;

    // ---- the arc's envelope
    this._arcEnv = 0;
    if (this._arc) {
      const a = this._arc;
      a.t += h;
      if (a.t >= a.dur) {
        this._arc = null;
        this.arcing = false;
      } else {
        const rise = Math.min(1, a.t / 0.04);
        const tail = 1 - Math.pow(a.t / a.dur, 3);
        this._arcEnv = rise * tail * (r.chance(0.12) ? 0.25 : 1);
        this._acc.shower += 55 * a.s * h;
        while (this._acc.shower >= 1) {
          this._acc.shower -= 1;
          this._showerSpark(1.0 + 0.5 * a.s);
        }
        if (r.chance(h * 6)) this._smoke(TX.gap.x, TX.gap.y + 0.04, TX.gap.z, 0.5);
      }
    }
    const arcK = this._arc ? this._arcEnv * this._arc.s : 0;

    // ---- lamp, panel, valves
    if (alive) {
      const f = clamp(0.05 + 0.85 * this.warn + (this._arc ? 1 : 0));
      const fl = this._flick(t, f, 51);
      const load = pressed ? 0.93 : 1;
      const spit = this._arc ? 0.25 + 0.75 * r.next() : 1;
      L.lamp = Math.pow(this.power, 0.6) * fl * load * spit;
      L.panel = this.power * this._flick(t + 3.1, f, 61) * load * spit;
      let target = this.power * (1 - 0.12 * this.warn * valueNoise2(t * 9, 0.3, 71));
      if (this._arc) target *= 0.6 + 0.4 * r.next();
      L.valves = damp(L.valves, target, target > L.valves ? 2.6 : 3.4, h);
      if (Math.abs(L.valves - target) < 0.003) L.valves = target;
      L.signal = damp(L.signal, this.receiving, 40, h);
      if (Math.abs(L.signal - this.receiving) < 0.002) L.signal = this.receiving;
      L.window = this.warn * (valueNoise2(t * 17, 4.2, 81) > 0.55 ? 1 : 0.18) * (0.6 + 0.4 * r.next()) + arcK * 1.8 + (pressed ? 0.18 * this.power : 0);
      this._buzz = pressed ? this.power * (0.6 + 0.4 * r.next()) : 0;
    } else {
      const d = this._death;
      d.t += h;
      L.valves = d.t < 0.12 ? d.from * (1 + 0.4 * (d.t / 0.12)) : Math.max(0, d.from * 1.4 * (1 - (d.t - 0.12) / 1.38));
      L.panel = Math.max(0, 1 - d.t / 0.25) * (r.chance(0.5) ? 1 : 0.3);
      const fl = this._flick(t, 0.45, 91);
      const lampTarget = this.lampAfterDeath * fl;
      L.lamp = d.t < 0.6 ? d.lamp + (lampTarget - d.lamp) * (d.t / 0.6) * (r.chance(0.3) ? 0.2 : 1) : lampTarget;
      L.signal = 0;
      L.window = d.t < 0.3 ? 2 * (1 - d.t / 0.3) : 0;
      this._buzz = 0;
      // smoke pours out of the cabinet: through the window and the top, thinning over a dozen seconds
      if (d.t > 0.2) {
        const rate = 22 * Math.max(0, 1 - (d.t - 0.2) / 12);
        this._acc.smoke += rate * h;
        while (this._acc.smoke >= 1) {
          this._acc.smoke -= 1;
          const W = TX.win;
          if (r.chance(0.55)) this._smoke(r.range(W.x0, W.x1), r.range(W.y0 + 0.1, W.y1), TX.faceZ - 0.02, 0.9);
          else this._smoke(r.range(TX.tallX1 + 0.05, TX.x1 - 0.05), TX.h + 0.03, r.range(TX.faceZ + 0.02, TX.z1 - 0.04), 1.1);
        }
        if (d.t < 3 && r.chance(h * 5)) this._crawlSpark(1);
      }
    }

    // ---- the arc light
    let arcI = 0;
    if (arcK > 0) arcI = LIGHT.arc * arcK * (0.45 + 0.55 * r.next());
    if (this._death && this._death.t < 0.3) arcI = Math.max(arcI, LIGHT.arc * 1.1 * (1 - this._death.t / 0.3) * (0.5 + 0.5 * r.next()));
    if (this._buzz > 0) arcI = Math.max(arcI, LIGHT.buzz * this._buzz);
    if (alive && this.warn > 0 && r.chance(0.08 * this.warn)) arcI = Math.max(arcI, LIGHT.buzz * 0.5 * this.warn);
    this.lights.arc.intensity = arcI;

    // ---- sparks: the key's contacts, the crawl round the gap
    if (pressed) {
      if (!this._wasPressed) for (let i = 0; i < 6; i++) this._keySpark();
      this._acc.key += 40 * this.power * h;
      while (this._acc.key >= 1) {
        this._acc.key -= 1;
        this._keySpark();
      }
    }
    this._wasPressed = pressed;
    if (alive && this.warn > 0) {
      this._acc.crawl += (8 + 60 * this.warn) * this.warn * h;
      while (this._acc.crawl >= 1) {
        this._acc.crawl -= 1;
        this._crawlSpark(this.warn);
      }
    }

    // ---- meters
    const M = this._meter;
    const P = alive ? this.power : 0;
    M.aerial = damp(M.aerial, P * (pressed ? 0.78 + 0.06 * r.next() : 0.03) + arcK * 0.4, 14, h);
    M.ht = damp(M.ht, P * (0.72 - (pressed ? 0.06 : 0) - 0.06 * this.warn * r.next()), 8, h);
    M.filament = damp(M.filament, L.valves * 0.68, 6, h);
    const tuneT = alive ? this.receiving * 0.86 + (this.receiving > 0.05 ? (r.next() - 0.5) * 0.04 : 0) : 0;
    M.tune = damp(M.tune, tuneT, 30, h);
    const sw = METER.swing;
    const ang = (v) => -(-sw + clamp(v, 0, 1.08) * 2 * sw);
    this._needles.aerial.mesh.rotation.z = ang(M.aerial);
    this._needles.ht.mesh.rotation.z = ang(M.ht);
    this._needles.filament.mesh.rotation.z = ang(M.filament);
    this._needles.tune.mesh.rotation.z = ang(M.tune);

    this._buildArc(h, t);
    this._apply();
  }

  dispose() {
    for (const m of [this.valveGlow, this.lampGlow, this.panelGlow, this.signalGlow, this.windowGlow, this.arcMesh]) m.geometry.dispose();
    for (const n of Object.values(this._needles)) n.mesh.geometry.dispose();
    for (const l of Object.values(this.lights)) l.dispose?.();
    this.group.removeFromParent();
  }
}
