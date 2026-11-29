// StairPool - the sea standing in the hall at the foot of the grand staircase (Part 4), rising as the heroes climb.
// One surface over the whole set at a level the level raises, from the lobby doors (X0) to the bow wall (X1), wall to
// wall: where a tread stands above it the surface is under that tread and discarded, so the waterline climbs the
// flights step by step. While the gap in the second flight is open (setGap) the floor under that flight is the cavity
// floor (y = 0), so the pool shows in the cavity under the stairs. Plus a thin strip on the walls: the wet line.
// Stock MeshPhongMaterials with shader injections (every scene light, the chandeliers and the torch, lights them):
//   * heavy green-black sea, lighter and clearer where it is shallow over a tread; slow swells (vertex) and two
//     scrolling ripple layers; the hall mirrored in it at grazing angles and the chandeliers' gold glints broken on it
//   * a boiling white zone where the falling water plunges in (it follows the shore up the stairs), rings spreading
//     from it, and foam drifting away from it across the hall on a slow current
//   * when the gap is open, a second boiling zone in the cavity where the free fall lands; when the pool is over the
//     top landing, where the arch cascades land
//   * foam lines where it meets a step (the tread it just covers, the riser standing out of it), the walls, the
//     newel posts and the banister posts
//   * the wet line: wavelets lapping a few centimetres up the walls, the panelling dark and glossy above them
//
//   new StairPool(parent)
//   setLevel(y)        stair-local y (NaN ignored, clamped -0.5 .. STAIR.topY + 0.5); level: number. Starts at
//                      STAIRCASE.pool.start (waist-deep)
//   setFlow(k)         how hard the stair water is falling into it (GrandStair passes water.flow; NaN ignored, clamped)
//   setGap(on)         the middle of the second flight is torn out (a StairWater on the same parent passes its own
//                      setGap on to this, so GrandStair need only tell the water); gap: boolean
//   shoreX             x where it meets the stairs: the first riser (of a tread that is still there) standing out of it
//   kick(x, z, k)      rings spreading from a point (StairWater calls it for a surge arriving and for a splash on it)
//   mesh, wall (the wet-line strip), material, update(dt, time), dispose()

import * as THREE from 'three';
import { STAIRCASE } from '../../config.js';
import { clamp } from '../../core/mathx.js';
import { HZ, SZ, X0, X1, TREADS, STAIR, ARCHES, NEWELS } from './layout.js';
import { GAP, GAP_PASS, THROW, gapFall, treadMissing, linkOf, envUniforms, trackEnv, STAIR_GLSL, ENV_GLSL } from './water/common.js';
import { noiseTexture, rippleTexture } from './water/textures.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const f = (v) => v.toFixed(4);
const KICKS = 4;

const POOL_VARY = 'varying vec3 vLocal;\nvarying vec3 vTanX;\nvarying vec3 vTanZ;\n';

function poolMaterial(tex, env) {
  const u = {
    uLevel: { value: STAIRCASE.pool.start },
    uTime: { value: 0 },
    uFlow: { value: 0 },
    uShore: { value: 0 },
    uGap: { value: 0 },
    uImp1: { value: new THREE.Vector2(0, 0) },
    uImp2: { value: new THREE.Vector2(0, 0) },
    uArch: { value: 0 },
    uKick: { value: Array.from({ length: KICKS }, () => new THREE.Vector4(0, 0, -99, 0)) },
    uNoise: { value: tex.noise },
    uRipple: { value: tex.ripple },
    ...env,
  };
  const m = new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0x4a4640, shininess: 300, transparent: true, depthWrite: false });
  m.name = 'stair:pool';
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader =
      `uniform float uLevel;\nuniform float uTime;\nuniform float uFlow;\nuniform vec2 uImp1;\nuniform vec2 uImp2;\n${POOL_VARY}\nvec3 wP;\n` +
      shader.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          /* glsl */ `
          // slow heavy swells, choppier near where the water falls in
          vec2 pp = position.xz;
          float T = uTime;
          float near = uFlow * max(uImp1.y * exp(-abs(pp.x - uImp1.x) / 1.2), uImp2.y * exp(-abs(pp.x - uImp2.x) / 1.0));
          float a1 = 0.022, a2 = 0.014, a3 = 0.008 + 0.02 * near;
          float p1 = pp.x * 0.85 + T * 0.75;
          float p2 = pp.y * 1.2 - pp.x * 0.45 + T * 0.95 + 1.0;
          float p3 = pp.x * 2.6 + pp.y * 1.9 - T * 2.3;
          float y = a1 * sin(p1) + a2 * sin(p2) + a3 * sin(p3);
          float dx = a1 * 0.85 * cos(p1) - a2 * 0.45 * cos(p2) + a3 * 2.6 * cos(p3);
          float dz = a2 * 1.2 * cos(p2) + a3 * 1.9 * cos(p3);
          wP = vec3(position.x, uLevel + y, position.z);
          vLocal = wP;
          vTanX = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));
          vTanZ = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));
          vec3 objectNormal = normalize(vec3(-dx, 1.0, -dz));
          #ifdef USE_TANGENT
            vec3 objectTangent = vec3(tangent.xyz);
          #endif`,
        )
        .replace('#include <begin_vertex>', 'vec3 transformed = wP;');
    shader.fragmentShader =
      `uniform float uLevel;\nuniform float uTime;\nuniform float uFlow;\nuniform float uShore;\nuniform float uGap;\nuniform vec2 uImp1;\nuniform vec2 uImp2;\nuniform float uArch;\nuniform vec4 uKick[${KICKS}];\nuniform sampler2D uNoise;\nuniform sampler2D uRipple;\n${POOL_VARY}\n${STAIR_GLSL}\n${ENV_GLSL}\nfloat pF;\nfloat pH;\nfloat pChurn;\n` +
      /* glsl */ `
      vec2 ringGrad(vec2 p, vec2 c, float ph, float k) {
        vec2 d = p - c;
        float r = length(d) + 1e-4;
        float g = (r - (0.12 + ph * 2.6)) / 0.1;
        return d / r * (-2.0 * g * exp(-g * g) * (1.0 - ph) * (1.0 - ph) * k);
      }
      ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
          float depth = uLevel - stairH(vLocal.x);
          if (depth < 0.0) discard;
          vec2 p = vLocal.xz;
          float T = uTime;
          // where the falling water plunges in: boiling white from the riser down past the impact
          float dI1 = uImp1.x - p.x;
          float ch1 = uImp1.y * step(p.x, uShore + 0.01) * exp(-max(dI1, 0.0) / 1.6);
          float dI2 = uImp2.x - p.x;
          float ch2 = uImp2.y * step(p.x, ${f(GAP.x1 + 0.05)}) * exp(-abs(dI2) / 0.6);
          float chA = uArch * exp(-length(vec2(p.x - ${f((ARCHES.x0 + ARCHES.x1) / 2)}, abs(p.y) - ${f(HZ - 0.7)})) / 0.55);
          pChurn = clamp((ch1 + ch2 + chA) * uFlow, 0.0, 1.3);
          // the foam it makes drifts away on a slow current, aft across the hall
          vec2 cur = vec2(-0.3, 0.0);
          vec2 pc = p - cur * T;
          float dd = min(dI1 < -0.05 ? 99.0 : max(dI1, 0.0) / max(uImp1.y, 0.05), dI2 < -1.0 ? 99.0 : max(dI2, 0.0) / max(uImp2.y, 0.05));
          float pch = texture2D(uNoise, pc * vec2(0.07, 0.12) + vec2(0.13, 0.71)).r;
          float drift = uFlow * max(uImp1.y, uImp2.y) * exp(-dd / 5.0) * smoothstep(0.44, 0.66, pch);
          float laceA = texture2D(uNoise, pc * vec2(0.3, 0.5)).b;
          float laceB = texture2D(uNoise, (p - cur * 1.35 * T) * vec2(0.7, 0.9) + 0.37).b;
          float boil1 = texture2D(uNoise, p * 0.8 + vec2(T * 0.45, -T * 0.32)).g;
          float boil2 = texture2D(uNoise, p * 1.3 + vec2(-T * 0.55, T * 0.27)).r;
          // where it meets things: the step it just covers, the riser standing out of it, walls, posts
          float riser = toRiser(vLocal.x);
          float risesOut = step(uLevel, stairH(vLocal.x + riser + 0.001));
          float contact = 1.0 - smoothstep(0.0, 0.06, depth);
          contact = max(contact, risesOut * (1.0 - smoothstep(0.0, 0.2, riser)));
          contact = max(contact, wallFoam(p.y, 0.2));
          contact = max(contact, postFoam(p, 0.1, 0.34));
          float bal = (1.0 - smoothstep(0.02, 0.12, abs(abs(p.y) - ${f(SZ)}))) * step(${f(NEWELS[0])}, p.x) * (1.0 - smoothstep(0.6, 0.95, depth));
          contact = max(contact, bal * 0.75);
          float blob = texture2D(uNoise, pc * vec2(0.5, 0.75) + 0.21).g;
          float amount = pChurn * 1.05 + contact * 0.6 + drift * 0.6 + 0.02;
          // foam floats in patches with lacy holes; where it boils it heaves in lumps
          float stA = texture2D(uNoise, pc * vec2(0.16, 0.55) + vec2(0.4, 0.1)).a;
          float pat = mix(blob * 0.55 + stA * 0.45 + laceB * 0.1 - 0.06, boil1 * 0.65 + boil2 * 0.6, clamp(pChurn, 0.0, 1.0));
          float thr = 1.0 - clamp(amount, 0.0, 1.2) * 0.85;
          pF = smoothstep(thr - 0.06, thr + 0.3, pat);
          pF = max(pF, risesOut * (1.0 - smoothstep(0.0, 0.045, riser)) * (0.6 + 0.4 * blob));
          // never a flat white sheet: the foam is torn by a drifting lace, the dark water showing through its holes
          float tear = smoothstep(0.1, 0.55, laceA * 0.75 + boil1 * 0.45 + 0.1 * clamp(pChurn, 0.0, 1.0));
          pF *= mix(1.0, 0.35 + 0.65 * tear, smoothstep(0.35, 0.95, pF));
          pH = (boil1 * 0.7 + blob * 0.3) * pF;
          vec3 sea = mix(vec3(0.03, 0.062, 0.052), vec3(0.005, 0.016, 0.014), clamp(depth / 1.1, 0.0, 1.0));
          vec3 col = mix(sea, vec3(0.3, 0.37, 0.35), smoothstep(0.0, 0.5, pF) * 0.8);
          col = mix(col, vec3(0.66, 0.68, 0.67) * (0.9 + 0.1 * boil1), smoothstep(0.45, 1.0, pF));
          diffuseColor.rgb = col;
          diffuseColor.a = mix(mix(0.5, 0.995, clamp(depth / 0.55, 0.0, 1.0)), 0.97, smoothstep(0.0, 0.6, pF)) * smoothstep(0.0, 0.012, depth);`,
        )
        .replace('#include <specularmap_fragment>', '#include <specularmap_fragment>\n specularStrength *= 1.0 - pF * 0.9;')
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `#include <normal_fragment_maps>
          {
            vec2 p = vLocal.xz;
            float T = uTime;
            vec2 r1 = texture2D(uRipple, p * 0.42 + vec2(T * 0.05, T * 0.017)).rg - 0.5;
            vec2 r2 = texture2D(uRipple, p * 1.1 + vec2(-T * 0.08, T * 0.045)).rg - 0.5;
            vec2 r3 = texture2D(uRipple, p * 2.3 + vec2(T * 0.33, -T * 0.21)).rg - 0.5;
            vec2 g = (r1 * 0.6 + r2 * 0.4) * 0.22 + r3 * (0.05 + 0.8 * pChurn);
            // rings spreading from where the water falls in, and from kicks (surges, splashes)
            float k1 = uFlow * uImp1.y * 0.35;
            if (k1 > 0.001 && abs(p.x - uImp1.x) < 3.0) {
              for (int i = 0; i < 3; i++) {
                float fi = float(i);
                vec2 c = vec2(uImp1.x - 0.3, -1.55 + fi * 1.45);
                float ph = fract(T * 0.8 + fi * 0.37);
                g += ringGrad(p, c, ph, k1) + ringGrad(p, c + vec2(-0.2, 0.4), fract(ph + 0.5), k1);
              }
            }
            float k2 = uFlow * uImp2.y * 0.35;
            if (k2 > 0.001 && abs(p.x - uImp2.x) < 3.0) {
              for (int i = 0; i < 2; i++) {
                float fi = float(i);
                vec2 c = vec2(uImp2.x, -1.0 + fi * 2.0);
                float ph = fract(T * 0.7 + fi * 0.41);
                g += ringGrad(p, c, ph, k2) + ringGrad(p, c + vec2(-0.3, -0.3), fract(ph + 0.5), k2);
              }
            }
            for (int i = 0; i < ${KICKS}; i++) {
              vec4 kk = uKick[i];
              float ph = (T - kk.z) / 1.8;
              if (ph > 0.0 && ph < 1.0) g += ringGrad(p, kk.xy, ph, kk.w * 0.5);
            }
            normal = normalize(normal + vTanX * g.x + vTanZ * g.y);
            normal = foamBump(-vViewPosition, normal, pH, 0.06);
          }`,
        )
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += pF * vec3(0.01);')
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `{
            vec3 Vv = normalize(vViewPosition);
            float NdV = clamp(dot(normal, Vv), 0.0, 1.0);
            float fres = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
            float clearK = 1.0 - pF;
            vec3 specL = min(reflectedLight.directSpecular, vec3(0.9));
            outgoingLight = waterShoulder(outgoingLight - reflectedLight.directSpecular) + specL;
            outgoingLight += stairEnv(reflect(-Vv, normal), -vViewPosition) * fres * clearK;
            float spec = dot(specL, vec3(0.3333));
            diffuseColor.a = clamp(diffuseColor.a + spec * clearK, 0.0, 1.0);
            float gsum = outgoingLight.r + outgoingLight.g + outgoingLight.b + diffuseColor.a;
            if (!(gsum > -1.0 && gsum < 1e4)) { outgoingLight = vec3(0.0); diffuseColor.a = 0.0; }
          }
          #include <opaque_fragment>`,
        );
  };
  m.customProgramCacheKey = () => 'stair-pool-v3';
  m.userData.uniforms = u;
  return m;
}

/** The wet line on the walls: a strip that rides the level (aV: 0 at level - 0.06 .. 1 at level + 0.5). */
function wallMaterial(tex, poolU) {
  const u = { uLevel: poolU.uLevel, uTime: poolU.uTime, uGap: poolU.uGap, uNoise: { value: tex.noise } };
  const m = new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0x6a6258, shininess: 70, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.name = 'stair:wetline';
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader =
      'uniform float uLevel;\nattribute float aV;\nattribute float aAlong;\nvarying vec3 vLocal;\nvarying float vAlong;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `vec3 transformed = vec3(position.x, uLevel - 0.06 + aV * 0.56, position.z);
         vLocal = transformed;
         vAlong = aAlong;`,
      );
    shader.fragmentShader =
      `uniform float uLevel;\nuniform float uTime;\nuniform float uGap;\nuniform sampler2D uNoise;\nvarying vec3 vLocal;\nvarying float vAlong;\nfloat wetF;\n${STAIR_GLSL}\n` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
          if (stairH(vLocal.x) > uLevel + 0.02) discard;
          float hh = vLocal.y - uLevel;
          float n1 = texture2D(uNoise, vec2(vAlong * 0.35, 0.3)).r;
          float n2 = texture2D(uNoise, vec2(vAlong * 1.6, hh * 0.25 + 0.6)).a;
          // the wavelets lap up and fall back
          float lap = 0.025 + 0.03 * sin(vAlong * 2.3 + uTime * 1.9) * sin(vAlong * 0.7 - uTime * 1.1) + 0.02 * n1;
          if (hh < lap - 0.03) discard;
          float foamLine = (1.0 - smoothstep(0.0, 0.03, abs(hh - lap))) * (0.55 + 0.45 * texture2D(uNoise, vec2(vAlong * 2.0 - uTime * 0.1, 0.1)).b);
          // wet panelling above: dark and glossy, the top edge torn into runs
          float top = 0.03 + 0.05 * n1 + 0.03 * n2;
          wetF = 1.0 - smoothstep(top * 0.6, top, hh - lap);
          diffuseColor.rgb = mix(vec3(0.012, 0.01, 0.008), vec3(0.55, 0.57, 0.56), foamLine);
          float brk = smoothstep(0.35, 0.6, texture2D(uNoise, vec2(vAlong * 0.9, 0.77)).g);
          diffuseColor.a = max(wetF * 0.3, foamLine * 0.55 * brk);`,
        )
        .replace('#include <specularmap_fragment>', '#include <specularmap_fragment>\n specularStrength *= wetF;');
  };
  m.customProgramCacheKey = () => 'stair-wetline';
  m.userData.uniforms = u;
  return m;
}

function wallGeometry() {
  const pos = [];
  const av = [];
  const along = [];
  const idx = [];
  const nrm = [];
  const seg = (ax, az, bx, bz, n, s0) => {
    const base = pos.length / 3;
    const L = Math.hypot(bx - ax, bz - az);
    // facing into the hall
    const nx = (bz - az) / L;
    const nz = -(bx - ax) / L;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      for (const v of [0, 1]) {
        pos.push(ax + (bx - ax) * t, 0, az + (bz - az) * t);
        nrm.push(nx, 0, nz);
        av.push(v);
        along.push(s0 + L * t);
      }
    }
    for (let i = 0; i < n; i++) {
      const a = base + i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    return s0 + L;
  };
  const e = 0.004;
  let s = 0;
  s = seg(X1, -HZ + e, X0 + e, -HZ + e, 70, s);
  s = seg(X0 + e, -HZ + e, X0 + e, HZ - e, 18, s);
  seg(X0 + e, HZ - e, X1, HZ - e, 70, s);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aV', new THREE.Float32BufferAttribute(av, 1));
  g.setAttribute('aAlong', new THREE.Float32BufferAttribute(along, 1));
  g.setIndex(idx);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(X0, -0.6, -HZ), new THREE.Vector3(X1, STAIR.topY + 1.2, HZ));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  return g;
}

export class StairPool {
  constructor(parent) {
    this.level = STAIRCASE.pool.start;
    this.flow = 0;
    this.gap = false;
    this._t = 0;
    this._kick = 0;
    this._fall = {};
    this.tex = { noise: noiseTexture(), ripple: rippleTexture() };
    this._env = envUniforms();
    this.material = poolMaterial(this.tex, this._env);
    this._u = this.material.userData.uniforms;
    const g = new THREE.PlaneGeometry(X1 - X0, HZ * 2, 64, 20).rotateX(-Math.PI / 2).translate((X0 + X1) / 2, 0, 0);
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    g.boundingBox = new THREE.Box3(new THREE.Vector3(X0, -0.6, -HZ), new THREE.Vector3(X1, STAIR.topY + 0.7, HZ));
    g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.name = 'StairPool';
    this.mesh.renderOrder = 2;
    this.mesh.receiveShadow = true;
    trackEnv(this.mesh, this._env);
    parent.add(this.mesh);
    this.wallMaterial = wallMaterial(this.tex, this._u);
    this.wall = new THREE.Mesh(wallGeometry(), this.wallMaterial);
    this.wall.name = 'StairPool:wetline';
    this.wall.renderOrder = 2;
    this.wall.receiveShadow = true;
    parent.add(this.wall);
    this._link = linkOf(parent);
    this._link.pool = this;
    if (this._link.water) this.gap = !!this._link.water.gap;
    this.setLevel(this.level);
  }

  get shoreX() {
    if (this.level <= 0) return X0;
    for (const t of TREADS) if (t.y > this.level && !treadMissing(t, this.gap)) return t.x0;
    return X1;
  }

  setLevel(y) {
    if (!finite(y)) return;
    this.level = clamp(y, -0.5, STAIR.topY + 0.5);
    this._refresh();
  }

  setFlow(k) {
    if (!finite(k)) return;
    this.flow = clamp(k);
    this._refresh();
  }

  setGap(on) {
    this.gap = !!on;
    this._refresh();
  }

  kick(x, z, k = 1) {
    if (!finite(x) || !finite(z)) return;
    const v = this._u.uKick.value[this._kick];
    this._kick = (this._kick + 1) % KICKS;
    v.set(x, z, this._t, finite(k) ? clamp(k, 0, 3) : 1);
  }

  /** Where the falling water plunges in (x, strength 0..1) for the shader. */
  _refresh() {
    const u = this._u;
    const lv = this.level;
    const sx = this.shoreX;
    u.uLevel.value = lv;
    u.uShore.value = sx;
    u.uGap.value = this.gap ? 1 : 0;
    const gapShore = this.gap && Math.abs(sx - GAP.x1) < 1e-6;
    if (lv > 0 && sx > X0 && sx < X1 && !gapShore) {
      const feed = this.gap && sx < GAP.x0 ? GAP_PASS : 1;
      u.uImp1.value.set(sx - THROW * (0.6 + 0.4 * this.flow), feed);
    } else u.uImp1.value.set(-99, 0);
    if (this.gap && lv > 0.02 && lv < GAP.topY) u.uImp2.value.set(gapFall(lv, this._fall).xl, 1);
    else u.uImp2.value.set(-99, 0);
    u.uArch.value = lv > STAIR.topY - 0.02 ? 1 : 0;
    const vis = lv > 0.002;
    this.mesh.visible = vis;
    this.wall.visible = vis;
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    this._t = finite(time) ? time : this._t + Math.min(dt, 0.1);
    this._u.uTime.value = this._t;
    this._u.uFlow.value = this.flow;
  }

  dispose() {
    if (this._link.pool === this) this._link.pool = null;
    this.mesh.removeFromParent();
    this.wall.removeFromParent();
    this.mesh.geometry.dispose();
    this.wall.geometry.dispose();
    this.material.dispose();
    this.wallMaterial.dispose();
    for (const t of Object.values(this.tex)) t.dispose();
  }
}
