// Breaking waves: a wall of water BREAKER.width across (z) that rears up for BREAKER.rise seconds, its crest
// whitening, travels toward -X at `speed`, pitches its lip forward over a concave face, lands, and rolls on as a
// low bore of white water that dies away, leaving a field of foam (life BREAKER.life seconds).
//
// Each live breaker is one mesh: a grid whose rows follow a cross-section (back slope, crest, lip top, lip
// underside, the face down to the trough) built in the vertex shader from four numbers, and laid on the same
// displaced surface the ocean draws. heightAt(x, z) is the CPU copy, so wreckage and boats ride over it.
//
//   new Breakers(sea, foam, spray)
//   spawn(x, z, strength = 1) -> id     list: [{ id, x, z, strength, age }]     speed (m/s)
//   heightAt(x, z) -> metres the breakers lift the sea at (x, z)
//   update(dt), group, dispose()

import * as THREE from 'three';
import { OCEAN_HEIGHT_GLSL } from '../seascape/Ocean.js';
import { WAVES } from '../seascape/waves.js';
import { SKY_GLSL } from '../seascape/Sky.js';
import { foamTexture } from '../seascape/paint.js';
import { clamp, smoothstep, RNG, TAU } from '../../core/mathx.js';
import { BREAKER } from './layout.js';

const BACK = 7.5;
const LEAD = 0.5;

/** Height factor across the breaker (v = -1 .. 1): a long straight ridge falling away near its ends (as in GLSL). */
export function across(v, seed = 0) {
  return smoothstep(1, 0.5, Math.abs(v)) * (0.85 + 0.15 * Math.cos(v * 2.3)) * (1 + 0.16 * Math.sin(v * 5.1 + seed) + 0.08 * Math.sin(v * 12.7 + seed * 2.3));
}

/** The break peels from the middle outward, unevenly: curl / collapse x at v. */
export function peel(x, v, seed = 0) {
  return clamp(x * 1.7 - Math.abs(v) * 1.1 + 0.18 * Math.sin(v * 6.3 + seed * 1.7), 0, 1);
}

/** The breaker's cross-section at u (0 back .. 1 front base). a = metres ahead of the crest, y up. JS twin of PROFILE_GLSL. */
export function profile(u, H, c, k, out = { a: 0, y: 0 }) {
  const Lf = 3.2 + (0.9 - 3.2) * c + 0.8 * k;
  const Tx0 = 0.95 * H * c;
  const Ty0 = H - 0.35 * H * c;
  const Tx = Tx0 + (1.3 * H + 0.4 - Tx0) * k;
  const Ty = Ty0 + (0.05 - Ty0) * k;
  const Qx = 0.18 * H * c + (0.6 * H - 0.18 * H * c) * k;
  const Qy = H * (1 - 0.45 * c) + (0.25 * H - H * (1 - 0.45 * c)) * k;
  const bez = (ax, ay, bx, by, cx, cy, w) => {
    const m = 1 - w;
    out.a = m * m * ax + 2 * m * w * bx + w * w * cx;
    out.y = m * m * ay + 2 * m * w * by + w * w * cy;
    return out;
  };
  if (u < 0.4) {
    const w = u / 0.4;
    out.a = -BACK * (1 - 0.35 * k) * (1 - w);
    out.y = H * Math.pow(Math.sin((w * Math.PI) / 2), 2.2);
    return out;
  }
  if (u < 0.6) return bez(0, H, 0.75 * H * c, H * (1 + 0.12 * c), Tx, Ty, (u - 0.4) / 0.2);
  if (u < 0.75) return bez(Tx, Ty, 0.62 * H * c, H * (1 - 0.3 * c), Qx, Qy, (u - 0.6) / 0.15);
  const c3x = Lf * 0.5 + (Qx + 0.05 - Lf * 0.5) * c;
  const c3y = H * (1 - c) + 0.05 * c;
  return bez(Qx, Qy, c3x, c3y, Lf, 0, (u - 0.75) / 0.25);
}

const PROFILE_GLSL = /* glsl */ `
  vec2 bez(vec2 a, vec2 b, vec2 c, float w) { float m = 1.0 - w; return m * m * a + 2.0 * m * w * b + w * w * c; }
  vec2 profile(float u, float H, float c, float k) {
    float Lf = mix(3.2, 0.9, c) + 0.8 * k;
    vec2 T = mix(vec2(0.95 * H * c, H - 0.35 * H * c), vec2(1.3 * H + 0.4, 0.05), k);
    vec2 Q = mix(vec2(0.18 * H * c, H * (1.0 - 0.45 * c)), vec2(0.6 * H, 0.25 * H), k);
    if (u < 0.4) {
      float w = u / 0.4;
      return vec2(-${BACK.toFixed(2)} * (1.0 - 0.35 * k) * (1.0 - w), H * pow(sin(w * 1.5707963), 2.2));
    }
    if (u < 0.6) return bez(vec2(0.0, H), vec2(0.75 * H * c, H * (1.0 + 0.12 * c)), T, (u - 0.4) / 0.2);
    if (u < 0.75) return bez(T, vec2(0.62 * H * c, H * (1.0 - 0.3 * c)), Q, (u - 0.6) / 0.15);
    vec2 c3 = vec2(mix(Lf * 0.5, Q.x + 0.05, c), mix(H, 0.05, c));
    return bez(Q, c3, vec2(Lf, 0.0), (u - 0.75) / 0.25);
  }
`;

const VERT = /* glsl */ `
  uniform float uWavePhase[${WAVES.length}];
  uniform float uWaveScale;
  uniform vec2 uOrigin;
  uniform vec4 uB;      // x, z, height, half width
  uniform vec4 uShape;  // curl, collapse, foam fade, crest whiteness
  varying vec3 vWorld;
  varying vec3 vNormal2;
  varying float vFoam;
  varying vec2 vUV;
  #include <common>
  #include <fog_pars_vertex>
  ${OCEAN_HEIGHT_GLSL}
  ${PROFILE_GLSL}

  // a long straight ridge that only falls away near its ends
  uniform float uSeed;
  uniform float uTime;
  float across(float v) {
    return smoothstep(1.0, 0.5, abs(v)) * (0.85 + 0.15 * cos(v * 2.3)) * (1.0 + 0.16 * sin(v * 5.1 + uSeed) + 0.08 * sin(v * 12.7 + uSeed * 2.3));
  }
  // the breaking peels from the middle out toward the ends as it goes on, unevenly
  float peel(float x, float v) { return clamp(x * 1.7 - abs(v) * 1.1 + 0.18 * sin(v * 6.3 + uSeed * 1.7), 0.0, 1.0); }

  vec3 place(float u, float v) {
    float t = across(v);
    float c = peel(uShape.x, v);
    float k = peel(uShape.y, v);
    vec2 p = profile(u, uB.z * t, c, k);
    // white water tumbling: the bore's surface heaves in lumps
    p.y += k * uB.z * t * 0.16 * sin(v * 19.0 + uSeed + uTime * 2.1) * sin(u * 23.0 - uTime * 3.3) * smoothstep(0.3, 0.6, u) * (1.0 - smoothstep(0.92, 1.0, u));
    float lead = ${LEAD.toFixed(2)} * (1.0 - v * v); // a crescent: the middle leads
    vec2 w = vec2(uB.x - p.x - lead, uB.y + v * uB.w);
    float d = distance(w, cameraPosition.xz);
    float tuck = 0.07 * (1.0 - t) + 0.07 * (1.0 - smoothstep(0.0, 0.06, u)) + 0.07 * smoothstep(0.94, 1.0, u);
    return vec3(w.x, seaHeight(w - uOrigin, d) + p.y - tuck, w.y);
  }

  void main() {
    float u = position.x + 0.5;
    float v = position.y * 2.0;
    vec3 P = place(u, v);
    vec3 Pu = place(min(u + 0.01, 1.0), v) - place(max(u - 0.01, 0.0), v);
    vec3 Pv = place(u, min(v + 0.04, 1.0)) - place(u, max(v - 0.04, -1.0));
    vec3 N = normalize(cross(Pv, Pu));
    if (N.y < 0.0 && u < 0.45) N = -N;
    vNormal2 = N;
    vWorld = P;
    vUV = vec2(u, v);
    float t = across(v);
    float Ht = uB.z * t;
    float cv = peel(uShape.x, v);
    float kv = peel(uShape.y, v);
    vec2 pp = profile(u, Ht, cv, kv);
    // white where the water stands highest and thinnest: the crest, the pitching lip; then the bore everywhere
    float high = smoothstep(0.7, 0.98, pp.y / max(Ht, 0.02)) * (u < 0.4 || u > 0.75 ? 1.0 : 0.0);
    float crest = high * uShape.w;
    float lip = smoothstep(0.44, 0.52, u) * (1.0 - smoothstep(0.6, 0.64, u)) * cv;
    float under = smoothstep(0.62, 0.66, u) * (1.0 - smoothstep(0.73, 0.76, u)) * cv * 0.25;
    float face = smoothstep(0.76, 0.95, u) * kv * 0.6;
    float back = (1.0 - smoothstep(0.05, 0.35, u)) * kv * 0.5;
    vFoam = clamp(max(max(crest, max(lip, under)), max(face, back)) * smoothstep(0.0, 0.25, t), 0.0, 1.0) * uShape.z;
    vec4 mvPosition = viewMatrix * vec4(P, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */ `
  uniform vec3 uDeep;
  uniform vec3 uFoamColor;
  uniform sampler2D uFoam;
  uniform float uTime;
  varying vec3 vWorld;
  varying vec3 vNormal2;
  varying float vFoam;
  varying vec2 vUV;
  #include <common>
  #include <fog_pars_fragment>
  ${SKY_GLSL}
  void main() {
    vec3 N = normalize(vNormal2);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vWorld);
    if (dot(N, V) < 0.0) N = normalize(N - 2.0 * dot(N, V) * V * 0.5);
    float NV = clamp(dot(N, V), 0.0, 1.0);
    float fres = 0.02 + 0.98 * pow(1.0 - NV, 5.0);
    vec3 R = reflect(-V, N);
    R.y = abs(R.y) + 0.03;
    vec3 L = normalize(vec3(uMoonDir.x, 0.35, uMoonDir.z));
    float scatter = clamp(dot(N, L) * 2.2 - 0.4, 0.0, 1.0);
    vec3 col = uDeep * (0.75 + 0.7 * scatter);
    col = mix(col, skyGradient(normalize(R)), fres);
    vec3 H = normalize(V + uMoonDir);
    col += vec3(0.75, 0.82, 0.95) * pow(max(dot(N, H), 0.0), 90.0) * 0.6;
    // streaked foam: stretched along the run of the face
    vec2 fuv = vec2(vWorld.z * 0.35, vUV.x * 0.9) + vec2(0.0, -uTime * 0.18);
    vec3 a = texture2D(uFoam, fuv).rgb;
    vec3 b = texture2D(uFoam, fuv * vec2(2.3, 1.7) + 0.37).rgb;
    float streak = smoothstep(0.25, 0.75, a.g * 0.7 + b.b * 0.5 + b.g * 0.3);
    float f = clamp(vFoam * (0.2 + 0.9 * streak + 0.5 * max(a.r, b.r)) + vFoam * vFoam * 0.2, 0.0, 1.0);
    col = mix(col, uFoamColor * (0.8 + 0.35 * a.g), f);
    gl_FragColor = vec4(seaDither(col), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

let NEXT_ID = 1;

export class Breakers {
  constructor(sea, foam, spray) {
    this.sea = sea;
    this.foam = foam;
    this.spray = spray;
    this.speed = BREAKER.speed;
    this.life = BREAKER.life;
    this.list = [];
    this.group = new THREE.Group();
    this.group.name = 'opensea:breakers';
    this.rng = new RNG(4421);
    this.geometry = new THREE.PlaneGeometry(1, 1, 48, 22);
    const ou = sea.ocean.uniforms;
    const su = sea.skyUniforms;
    this._origin = new THREE.Vector2();
    this._time = { value: 0 };
    this._foamTex = foamTexture();
    this.pool = [];
    for (let i = 0; i < BREAKER.max; i++) {
      const uniforms = {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uWavePhase: ou.uWavePhase,
        uWaveScale: ou.uWaveScale,
        uOrigin: { value: this._origin },
        uZenith: su.uZenith,
        uHorizon: su.uHorizon,
        uGlowColor: su.uGlowColor,
        uMoonDir: su.uMoonDir,
        uSkyParams: su.uSkyParams,
        uDeep: ou.uDeep,
        uFoamColor: { value: new THREE.Color(0.48, 0.53, 0.58) },
        uFoam: { value: this._foamTex },
        uTime: this._time,
        uB: { value: new THREE.Vector4() },
        uSeed: { value: 0 },
        uShape: { value: new THREE.Vector4() },
      };
      const material = new THREE.ShaderMaterial({
        name: 'OpenSeaBreaker',
        uniforms,
        vertexShader: VERT,
        fragmentShader: FRAG,
        fog: true,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.geometry, material);
      mesh.name = 'opensea:breaker';
      mesh.frustumCulled = false; // shaped on the GPU
      mesh.visible = false;
      mesh.renderOrder = 1;
      this.group.add(mesh);
      this.pool.push({ mesh, material, breaker: null });
    }
    this._p = { a: 0, y: 0 };
  }

  spawn(x, z, strength = 1) {
    if (!(Number.isFinite(x) && Number.isFinite(z))) return -1;
    const s = Number.isFinite(strength) ? clamp(strength, 0.1, 2) : 1;
    if (this.list.length >= BREAKER.max) this._remove(this.list[0]);
    const b = { id: NEXT_ID++, x, z, strength: s, age: 0, seed: this.rng.range(0, 6.28), _sprayAt: 0, _foamAt: 0, _burst: false };
    this.list.push(b);
    const slot = this.pool.find((p) => !p.breaker);
    slot.breaker = b;
    b._slot = slot;
    this._shape(b);
    return b.id;
  }

  _remove(b) {
    const i = this.list.indexOf(b);
    if (i >= 0) this.list.splice(i, 1);
    if (b._slot) {
      b._slot.breaker = null;
      b._slot.mesh.visible = false;
      b._slot = null;
    }
  }

  /** Height, curl, collapse and foam of breaker b at its age. */
  _shape(b) {
    const t = b.age;
    const Hm = BREAKER.height * b.strength;
    const rise = Math.pow(smoothstep(0, BREAKER.rise, t), 0.8);
    const k = smoothstep(BREAKER.curl, BREAKER.curl + 1.2, t);
    const H = Hm * rise * (1 - 0.55 * smoothstep(BREAKER.curl, BREAKER.curl + 1.4, t) - 0.4 * smoothstep(BREAKER.curl + 1.4, this.life, t));
    const c = smoothstep(BREAKER.rise, BREAKER.curl - 0.3, t);
    const fade = 1 - smoothstep(this.life - 1.4, this.life, t);
    const crest = smoothstep(0.45, 0.85, rise) * (0.55 + 0.45 * c);
    b.H = H;
    b.c = c;
    b.k = k;
    b.fade = fade;
    b.crest = crest;
    return b;
  }

  heightAt(x, z) {
    let h = 0;
    for (const b of this.list) {
      const v = (z - b.z) / (BREAKER.width / 2);
      if (Math.abs(v) >= 1) continue;
      const ahead = b.x - x - LEAD * (1 - v * v); // metres ahead of the crest (toward -X)
      if (ahead < -BACK || ahead > 4.5) continue;
      const H = b.H * across(v, b.seed);
      const cc = peel(b.c, v, b.seed);
      const kk = peel(b.k, v, b.seed);
      // walk the upper surface (back, then the face) and interpolate y at `ahead`
      let prevA = -BACK;
      let prevY = 0;
      let best = 0;
      for (let i = 1; i <= 28; i++) {
        const u = i < 14 ? (i / 14) * 0.4 : 0.75 + ((i - 14) / 14) * 0.25;
        const p = profile(u, H, cc, kk, this._p);
        if (ahead >= Math.min(prevA, p.a) && ahead <= Math.max(prevA, p.a) && Math.abs(p.a - prevA) > 1e-5) {
          const w = (ahead - prevA) / (p.a - prevA);
          best = Math.max(best, prevY + (p.y - prevY) * w);
        }
        prevA = p.a;
        prevY = p.y;
      }
      h += best;
    }
    return h;
  }

  update(dt) {
    const o = this.sea.ocean.mesh.position;
    this._origin.set(o.x, o.z);
    this._time.value = (this._time.value + dt) % 1000;
    const r = this.rng;
    for (const b of this.list.slice()) {
      b.age += dt;
      b.x -= this.speed * dt;
      if (b.age >= this.life) {
        this._remove(b);
        continue;
      }
      this._shape(b);
      const m = b._slot.material.uniforms;
      m.uB.value.set(b.x, b.z, b.H, BREAKER.width / 2);
      m.uShape.value.set(b.c, b.k, b.fade, b.crest);
      m.uSeed.value = b.seed;
      b._slot.mesh.visible = true;
      // spindrift off the crest as it steepens, spray from the lip as it pitches, a burst where it lands
      const W = BREAKER.width / 2;
      if (b.c > 0.2 && b.k < 0.9) {
        b._sprayAt -= dt;
        while (b._sprayAt <= 0) {
          b._sprayAt += 0.03 / b.strength;
          const v = r.range(-0.8, 0.8);
          const cc = peel(b.c, v, b.seed);
          if (cc < 0.3) continue;
          const p = profile(0.6, b.H * across(v, b.seed), cc, peel(b.k, v, b.seed), this._p);
          const x = b.x - p.a - LEAD * (1 - v * v);
          const z = b.z + v * W;
          const y = this.sea.getHeightAt(x, z) + p.y;
          this.spray.drop([x, y, z], [-this.speed * r.range(0.6, 1.1), r.range(0.4, 2.0), r.range(-0.4, 0.4)], r.range(0.05, 0.12), 0.6, r.range(0.5, 1.0));
          if (r.next() < 0.12) this.spray.mist(x + 0.5, y + 0.2, z, 1.6, 0.1, 1.6, [-this.speed * 0.7, 0.4, 0]);
        }
      }
      if (!b._burst && b.k > 0.35) {
        b._burst = true;
        for (let i = 0; i < 7; i++) {
          const v = -0.75 + (i / 6) * 1.5;
          const x = b.x - 1.3 * b.H - LEAD * (1 - v * v);
          const z = b.z + v * W;
          this.spray.burst(x, this.sea.getHeightAt(x, z), z, 0.8 * b.strength * (1 - Math.abs(v) * 0.5));
        }
      }
      // the bore leaves its foam behind it
      if (b.k > 0.15) {
        b._foamAt -= dt;
        if (b._foamAt <= 0) {
          b._foamAt = 0.35;
          this.foam.add({ x: b.x - 0.8, z: b.z, kind: 'patch', length: 3.2, width: BREAKER.width * 1.02, angle: 0, life: 7, grow: 1.25, alpha: 0.75 * b.fade, fadeIn: 0.05, seed: r.range(0, 9) });
        }
      }
    }
  }

  dispose() {
    for (const p of this.pool) p.material.dispose();
    this.geometry.dispose();
    this.group.removeFromParent();
  }
}

void TAU;
