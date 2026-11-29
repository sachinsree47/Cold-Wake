// Laylight - the lay-light over the third compartment (Part 5, WP30): the way out. A recess in the passage's deck head
// (the well, x 23.8 .. 25.2, z +-0.7, its walls are the shell's) topped at 2.85 by a frosted glass light in a steel
// frame with glazing bars (two each way), lit from above by the lamp of the deck above: from below it glows warm,
// with the torch's spot on it; from above it is a pale frosted floor in a raised coaming (Upper.js builds the coaming
// and the rail). A blow from below stars it, a second cracks it further (glass dust falls); broken, the glass and the
// bars come down in pieces into the boat and the water, and the well is open to the deck above from then on.
//
//   new Laylight(parent, opts)       opts: { paint (material for the steel, GeoBatch colours), water (levelAt, ripple),
//                                    spray (Spray), boat (Boat: pieces that fall into it stay in it), onBreak() }
//   buildLaylightFrame(b)            the frame round the glass, into the set's static batch (it stays when broken)
//   anchor                           Object3D at the middle of the glass's underside (24.5, 2.845, 0)
//   hit() -> cracks, cracks          0 whole, 1 starred, 2 cracked across (more hits: 2); nothing once broken
//   break() -> seconds, broken       the pieces fall (all down and settled within the seconds returned); 0 if broken
//   rim                              Object3D on the opening's FORWARD edge, at the top of the coaming on the deck
//                                    above: the coaming's forward side is a low lip flush with the glass's frame
//                                    (top 2.87, with its brass cap 2.88), the other three stand to 2.93:
//                                    (25.24, 2.882, 0), facing forward (rotation.y PI / 2)
//   setLamp(k)                       how bright the deck above's lamp makes it glow (DrownedDeck passes upper.lamp)
//   reset(), update(dt, time), dispose()

import * as THREE from 'three';
import { RNG, clamp } from '../../core/mathx.js';
import { makeCanvasTexture } from '../../core/textures.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { LAYLIGHT, TRIM } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const LL = LAYLIGHT;
const XC = (LL.x0 + LL.x1) / 2;
const SPAN = LL.x1 - LL.x0; // 1.4
const FR = 0.05; // the frame's width inside the opening
const GX = 9.8 * Math.sin(TRIM);
const GY = -9.8 * Math.cos(TRIM);
const N_GLASS = 34;
const N_BAR = 12;
const N = N_GLASS + N_BAR;

/** Glazing bar positions (two each way): the glass is 3 x 3 panes. */
const BARS = [-1, 1].map((s) => (s * (SPAN - 2 * FR)) / 6);

export function buildLaylightFrame(b) {
  const y = LL.glass;
  const tint = 0x3a3c38;
  // an angle-iron frame round the glass, its flange showing under the glass and up the well's walls a little
  b.box('paint', LL.x0, y - 0.035, LL.z0, LL.x1, y + 0.012, LL.z0 + FR, { uv: 0.3, tint });
  b.box('paint', LL.x0, y - 0.035, LL.z1 - FR, LL.x1, y + 0.012, LL.z1, { uv: 0.3, tint });
  b.box('paint', LL.x0, y - 0.035, LL.z0 + FR, LL.x0 + FR, y + 0.012, LL.z1 - FR, { uv: 0.3, tint });
  b.box('paint', LL.x1 - FR, y - 0.035, LL.z0 + FR, LL.x1, y + 0.012, LL.z1 - FR, { uv: 0.3, tint });
  // rivet heads along the frame's underside
  for (let i = 0; i < 8; i++) {
    const t = LL.x0 + 0.1 + (i * (SPAN - 0.2)) / 7;
    for (const z of [LL.z0 + FR / 2, LL.z1 - FR / 2]) b.geo('paint', new THREE.SphereGeometry(0.008, 5, 3), { at: [t, y - 0.036, z], tint: 0x2a2c28 });
    for (const x of [LL.x0 + FR / 2, LL.x1 - FR / 2]) b.geo('paint', new THREE.SphereGeometry(0.008, 5, 3), { at: [x, y - 0.036, LL.z0 + 0.1 + (i * (SPAN - 0.2)) / 7], tint: 0x2a2c28 });
  }
}

function paintCracks(ctx, w, h) {
  // R: the frosting's mottle; G: the star of the first blow; B: the cracks of the second, out to the frame
  const img = ctx.createImageData(w, h);
  const rng = new RNG(919);
  for (let i = 0; i < w * h; i++) {
    const x = i % w;
    const y = (i / w) | 0;
    const n = 0.5 + 0.25 * Math.sin(x * 0.21 + Math.sin(y * 0.13) * 2) * Math.sin(y * 0.17 + x * 0.05) + (rng.next() - 0.5) * 0.35;
    img.data[i * 4] = Math.round(clamp(n) * 255);
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  ctx.globalCompositeOperation = 'lighter';
  const cx = w * 0.53;
  const cy = h * 0.47;
  const ray = (color, a0, len, width, jag) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    let x = cx;
    let y = cy;
    ctx.moveTo(x, y);
    let a = a0;
    const steps = 9;
    for (let k = 0; k < steps; k++) {
      a += (rng.next() - 0.5) * jag;
      x += (Math.cos(a) * len) / steps;
      y += (Math.sin(a) * len) / steps;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  };
  // the star: short rays and a crushed spot
  for (let i = 0; i < 9; i++) ray('rgb(0,255,0)', (i / 9) * Math.PI * 2 + rng.next() * 0.5, w * (0.08 + rng.next() * 0.12), 1.6, 0.5);
  ctx.fillStyle = 'rgb(0,200,0)';
  ctx.beginPath();
  ctx.arc(cx, cy, w * 0.018, 0, Math.PI * 2);
  ctx.fill();
  // the second blow: long rays to the frame and rings round the star
  for (let i = 0; i < 12; i++) ray('rgb(0,0,255)', (i / 12) * Math.PI * 2 + rng.next() * 0.4, w * (0.35 + rng.next() * 0.3), 1.4, 0.35);
  ctx.strokeStyle = 'rgb(0,0,230)';
  ctx.lineWidth = 1.2;
  for (const r of [0.11, 0.2, 0.31]) {
    ctx.beginPath();
    for (let k = 0; k <= 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      const rr = w * r * (0.85 + rng.next() * 0.3);
      if (k === 0) ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      else ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
}

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _mi = new THREE.Matrix4();
const _c = new THREE.Color();

export class Laylight {
  constructor(parent, opts = {}) {
    this.parent = parent;
    this.water = opts.water;
    this.spray = opts.spray || null;
    this.boat = opts.boat || null;
    this.onBreak = opts.onBreak || null;
    this.cracks = 0;
    this.broken = false;
    this.lamp = 1;
    this._settle = 0;
    this.rng = new RNG(5150);
    this.group = new THREE.Group();
    this.group.name = 'Laylight';
    parent.add(this.group);

    // the glass
    this.crackTex = makeCanvasTexture('drowned:laycracks', 256, 256, paintCracks, { srgb: false, wrap: 'clamp' });
    this._u = { uCrack: { value: this.crackTex }, uCracks: { value: 0 } };
    this.glassMaterial = new THREE.MeshLambertMaterial({ color: 0xb8c4bc, emissive: 0xffd8a0, emissiveIntensity: 0.9, transparent: true, opacity: 0.94, side: THREE.DoubleSide, depthWrite: true });
    this.glassMaterial.name = 'drowned:laylightGlass';
    this.glassMaterial.defines = { USE_UV: '' };
    this.glassMaterial.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this._u);
      s.fragmentShader =
        'uniform sampler2D uCrack;\nuniform float uCracks;\n' +
        s.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `#include <emissivemap_fragment>
          {
            vec4 ct = texture2D(uCrack, vUv);
            float crack = clamp(ct.g * step(0.5, uCracks) + ct.b * step(1.5, uCracks), 0.0, 1.0);
            vec2 d = vUv - 0.5;
            float rad = dot(d, d) * 2.0;
            diffuseColor.rgb *= (0.8 + 0.2 * ct.r) * (1.0 - crack * 0.45);
            totalEmissiveRadiance *= (0.72 + 0.28 * ct.r) * (1.0 - 0.45 * rad) * (gl_FrontFacing ? 0.1 : 1.0) * (1.0 + crack * 2.2);
          }`,
        );
    };
    this.glassMaterial.customProgramCacheKey = () => 'drowned-laylight-glass';
    const gg = new THREE.PlaneGeometry(SPAN - 2 * FR + 0.01, SPAN - 2 * FR + 0.01).rotateX(-Math.PI / 2);
    this.glass = new THREE.Mesh(gg, this.glassMaterial);
    this.glass.name = 'Laylight:glass';
    this.glass.position.set(XC, LL.glass, 0);
    this.glass.renderOrder = 3;
    this.group.add(this.glass);

    // the glazing bars (T-section, two each way): they come down with the glass
    {
      const b = new GeoBatch();
      const y = LL.glass;
      const half = (SPAN - 2 * FR) / 2;
      for (const o of BARS) {
        b.box('paint', XC + o - 0.012, y - 0.04, -half, XC + o + 0.012, y + 0.008, half, { uv: 0.3, tint: 0x3a3c38 });
        b.box('paint', XC - half, y - 0.04, o - 0.012, XC + half, y + 0.008, o + 0.012, { uv: 0.3, tint: 0x3a3c38 });
      }
      this.barMeshes = b.build(() => opts.paint, this.group, 'laylightBars');
    }

    // the pieces: one triangular prism, scaled per piece; glass pale, bars dark (instance colours)
    this.shardMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x1a1612 });
    this.shardMaterial.name = 'drowned:laylightShards';
    const sg = new THREE.CylinderGeometry(1, 1, 1, 3).rotateY(0.3);
    this.shards = new THREE.InstancedMesh(sg, this.shardMaterial, N);
    this.shards.name = 'Laylight:shards';
    this.shards.frustumCulled = false;
    this.group.add(this.shards);
    this.boatShards = new THREE.InstancedMesh(sg.clone(), this.shardMaterial, N);
    this.boatShards.name = 'Laylight:shardsInBoat';
    this.boatShards.frustumCulled = false;
    this.boatShards.count = 0;
    if (this.boat) this.boat.object.add(this.boatShards);
    else this.group.add(this.boatShards);
    this._p = new Float32Array(N * 3);
    this._vel = new Float32Array(N * 3);
    this._rot = new Float32Array(N * 3);
    this._spin = new Float32Array(N * 3);
    this._scale = new Float32Array(N * 3);
    this._state = new Uint8Array(N); // 0 parked, 1 falling, 2 sinking
    for (let i = 0; i < N; i++) {
      this.shards.setColorAt(i, _c.set(i < N_GLASS ? 0xb8c8c0 : 0x2e302c));
      this.boatShards.setColorAt(i, _c.set(0xb8c8c0));
    }
    this._park();

    this.anchor = new THREE.Object3D();
    this.anchor.name = 'anchor:laylight';
    this.anchor.position.set(XC, LL.glass - 0.005, 0);
    this.group.add(this.anchor);
    this.rim = new THREE.Object3D();
    this.rim.name = 'anchor:laylightRim';
    this.rim.position.set(LL.x1 + LL.cw / 2, LL.lip + 0.012, 0);
    this.rim.rotation.y = Math.PI / 2;
    this.group.add(this.rim);
    this.setLamp(1);
  }

  _park() {
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < N; i++) {
      this._state[i] = 0;
      this.shards.setMatrixAt(i, _m);
    }
    this.shards.instanceMatrix.needsUpdate = true;
    this.boatShards.count = 0;
  }

  setLamp(k) {
    if (!finite(k)) return;
    this.lamp = clamp(k);
    this.glassMaterial.emissiveIntensity = 0.12 + 0.95 * this.lamp;
  }

  hit() {
    if (this.broken) return this.cracks;
    this.cracks = Math.min(2, this.cracks + 1);
    this._u.uCracks.value = this.cracks;
    // glass dust falls from the star
    if (this.spray) this.spray.emit(XC + 0.04, LL.glass - 0.02, -0.03, 0, -0.3, 0, 0.35, 10 + this.cracks * 10, 0xd8e0da, 1.8);
    return this.cracks;
  }

  break() {
    if (this.broken) return 0;
    this.broken = true;
    this.cracks = 2;
    this._u.uCracks.value = 2;
    this.glass.visible = false;
    for (const m of this.barMeshes) m.visible = false;
    const r = this.rng;
    const half = (SPAN - 2 * FR) / 2;
    for (let i = 0; i < N; i++) {
      const j = i * 3;
      const bar = i >= N_GLASS;
      if (bar) {
        // bar segments: a pane long each
        const k = i - N_GLASS;
        const along = k % 2 === 0;
        const o = BARS[(k >> 1) % 2];
        const seg = ((k >> 2) % 3) - 1;
        this._p[j] = XC + (along ? o : (seg * half * 2) / 3);
        this._p[j + 2] = along ? (seg * half * 2) / 3 : o;
        this._scale[j] = 0.02;
        this._scale[j + 1] = 0.03;
        this._scale[j + 2] = 0.02;
        this._rot[j] = along ? Math.PI / 2 : 0;
        this._rot[j + 1] = 0;
        this._rot[j + 2] = along ? 0 : Math.PI / 2;
        this._scale[j + 1] = (half * 2) / 3; // the prism's height is its length
      } else {
        this._p[j] = XC + (r.next() - 0.5) * half * 1.9;
        this._p[j + 2] = (r.next() - 0.5) * half * 1.9;
        const s = 0.07 + r.next() * 0.12;
        this._scale[j] = s;
        this._scale[j + 1] = 0.006;
        this._scale[j + 2] = s * (0.5 + r.next() * 0.6);
        this._rot[j] = (r.next() - 0.5) * 0.4;
        this._rot[j + 1] = r.next() * 6.28;
        this._rot[j + 2] = (r.next() - 0.5) * 0.4;
      }
      this._p[j + 1] = LL.glass - 0.01 - r.next() * 0.02;
      // the blow came from below the middle: pieces go out from it as they drop
      const dx = this._p[j] - XC;
      const dz = this._p[j + 2];
      this._vel[j] = dx * 0.8 + (r.next() - 0.5) * 0.3;
      this._vel[j + 1] = -0.2 - r.next() * 0.8 + (bar ? -0.3 : 0.5);
      this._vel[j + 2] = dz * 0.8 + (r.next() - 0.5) * 0.3;
      this._spin[j] = (r.next() - 0.5) * (bar ? 3 : 12);
      this._spin[j + 1] = (r.next() - 0.5) * 6;
      this._spin[j + 2] = (r.next() - 0.5) * (bar ? 3 : 12);
      this._state[i] = 1;
    }
    if (this.spray) {
      this.spray.emit(XC, LL.glass - 0.03, 0, 0, -0.6, 0, 1.1, 60, 0xd0dcd6, 1.6);
    }
    this._settle = 1.6;
    this.onBreak?.();
    return 1.6;
  }

  reset() {
    this.cracks = 0;
    this.broken = false;
    this._u.uCracks.value = 0;
    this.glass.visible = true;
    for (const m of this.barMeshes) m.visible = true;
    this._park();
  }

  /** In the boat at passage point (x, y, z)? Returns the boat-local y of its floor there, else null; _v = local. */
  _inBoat(x, y, z) {
    const bt = this.boat;
    if (!bt || bt.righted < 1) return null;
    _mi.copy(bt.object.matrix).invert();
    _v.set(x, y, z).applyMatrix4(_mi);
    if (Math.abs(_v.x) < bt.half.width - 0.05 && Math.abs(_v.z) < bt.half.length - 0.05 && _v.y < 0.6) return 0.03;
    return null;
  }

  update(dt) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.05);
    if (this._settle <= 0 && !this.broken) return;
    let any = false;
    for (let i = 0; i < N; i++) {
      const st = this._state[i];
      if (st === 0) continue;
      any = true;
      const j = i * 3;
      const p = this._p;
      const v = this._vel;
      if (st === 1) {
        v[j] += GX * h;
        v[j + 1] += GY * h;
      } else {
        // sinking: slow, wavering, out of sight in half a metre
        v[j] *= Math.exp(-4 * h);
        v[j + 2] *= Math.exp(-4 * h);
        v[j + 1] = -0.45;
      }
      p[j] += v[j] * h;
      p[j + 1] += v[j + 1] * h;
      p[j + 2] += v[j + 2] * h;
      for (let a = 0; a < 3; a++) this._rot[j + a] += this._spin[j + a] * h * (st === 1 ? 1 : 0.3);
      const sea = this.water.levelAt(p[j]);
      if (st === 1) {
        const fy = this._inBoat(p[j], p[j + 1], p[j + 2]);
        if (fy !== null && _v.y <= fy + this._scale[j + 1] * 0.5) {
          // it lands in the boat: it stays there, lying flat
          const n = this.boatShards.count;
          if (n < N) {
            _e.set(0, this._rot[j + 1], 0);
            _q.setFromEuler(_e);
            _s.set(this._scale[j], i >= N_GLASS ? this._scale[j + 1] : this._scale[j + 1], this._scale[j + 2]);
            const lv = _v.set(_v.x, fy + 0.004, _v.z);
            if (i >= N_GLASS) {
              _e.set(0, this._rot[j + 1], Math.PI / 2);
              _q.setFromEuler(_e);
              this.boatShards.setColorAt(n, _c.set(0x2e302c));
            } else this.boatShards.setColorAt(n, _c.set(0xb8c8c0));
            _m.compose(lv, _q, _s);
            this.boatShards.setMatrixAt(n, _m);
            this.boatShards.count = n + 1;
            this.boatShards.instanceMatrix.needsUpdate = true;
            if (this.boatShards.instanceColor) this.boatShards.instanceColor.needsUpdate = true;
          }
          this._state[i] = 0;
          _m.makeScale(0, 0, 0);
          this.shards.setMatrixAt(i, _m);
          continue;
        }
        if (p[j + 1] < sea) {
          this._state[i] = 2;
          if (i % 9 === 0) this.water.ripple(p[j], p[j + 2], 0.35);
        }
      } else if (p[j + 1] < sea - 0.35) {
        this._state[i] = 0;
        _m.makeScale(0, 0, 0);
        this.shards.setMatrixAt(i, _m);
        continue;
      }
      _e.set(this._rot[j], this._rot[j + 1], this._rot[j + 2]);
      _q.setFromEuler(_e);
      _s.set(this._scale[j], this._scale[j + 1], this._scale[j + 2]);
      _v.set(p[j], p[j + 1], p[j + 2]);
      _m.compose(_v, _q, _s);
      this.shards.setMatrixAt(i, _m);
    }
    this.shards.instanceMatrix.needsUpdate = true;
    this._settle -= h;
    if (!any) this._settle = 0;
  }

  dispose() {
    this.group.removeFromParent();
    this.boatShards.removeFromParent();
    this.glass.geometry.dispose();
    this.glassMaterial.dispose();
    for (const m of this.barMeshes) m.geometry.dispose();
    this.shards.geometry.dispose();
    this.boatShards.geometry.dispose();
    this.shardMaterial.dispose();
    this.shards.dispose();
    this.boatShards.dispose();
    this.crackTex.dispose();
  }
}
