// Water materials for the Part 3 set: stock MeshPhongMaterials with a shader injection, so every scene light (the
// boy's torch, the hero's, the red lamps) lights the water and glints on it. Built on the flood's shared data
// textures (flow streaks, foam lace, ripple slopes), as the grand staircase's water is.
//
//   fallMaterial(name)    falling and pouring sheets. Geometry attributes:
//                           aUv    (u across the sheet in metres, s along the flow in metres, growing downstream)
//                           aWater (foam 0..1: how broken and white the water is here; thick 0..1: how deep the sheet
//                                  is, dark and glassy when thick, thin and see-through when not; fade 0..1: the
//                                  sheet's own edge fade)
//                         Uniforms in material.userData.uniforms:
//                           uTime, uSpeed (m/s the streaks run), uFlow (0..1 strength: fades the sheet), uFoamUp
//                           (extra whiteness: a pulse), uShift (vec3: the mesh's offset in the set's frame, if any),
//                           uFloor (y under which nothing is drawn: the water in the well), uBoxMin / uBoxMax (a box in
//                           the set's frame inside which nothing is drawn: the car), uTrans (light through it from
//                           behind)
//   poolMaterial(name, o) standing water seen from above (the pit, the flood over the lobby, the stairwell): dark and
//                         glassy, rippled, with foam and spreading rings round up to three impact points. Uniforms:
//                           uTime, uImpact[3] (vec4: x, z, radius, strength in the set's frame), uScum (0..1 general
//                           floating scum), uShift
//   gushMaterial(name)    a heavy body of water in motion (the gush out of B deck's gate and its tongue on the carpet):
//                         fallMaterial's attributes, plus uFront (the leading edge); solid and glassy where thick, churned
//                         white with relief where it breaks, never a curtain of strands (see the function)
//   wetMaterial(name)     the carpet darkened and glossy where the water has run (uReach, uOrigin, uSpread, uK)
// Translucency: a lit sheet also lets some light through from behind (the torch below a pouring sheet shows on its
// top), the diffuse term of the lights is given a share of the light falling on the far face (wTrans per pixel).

import * as THREE from 'three';
import { flowTexture, foamTexture, rippleTexture } from '../flood/floodTextures.js';

/** The Blinn-Phong light functions with a back-light (translucency) share in the diffuse term. */
const PHONG_TRANSLUCENT = /* glsl */ `
varying vec3 vViewPosition;
struct BlinnPhongMaterial {
  vec3 diffuseColor;
  vec3 specularColor;
  float specularShininess;
  float specularStrength;
};
void RE_Direct_BlinnPhong( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
  float ndl = dot( geometryNormal, directLight.direction );
  float dotNL = saturate( ndl );
  vec3 irradiance = dotNL * directLight.color;
  reflectedLight.directDiffuse += ( dotNL + saturate( -ndl ) * wTrans ) * directLight.color * BRDF_Lambert( material.diffuseColor );
  reflectedLight.directSpecular += irradiance * BRDF_BlinnPhong( directLight.direction, geometryViewDir, geometryNormal, material.specularColor, material.specularShininess ) * material.specularStrength;
}
void RE_IndirectDiffuse_BlinnPhong( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
  reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct RE_Direct_BlinnPhong
#define RE_IndirectDiffuse RE_IndirectDiffuse_BlinnPhong
`;

function textures() {
  return { flow: flowTexture(), foam: foamTexture(), ripple: rippleTexture() };
}

export function fallMaterial(name = 'lobby:fall') {
  const tex = textures();
  const u = {
    uTime: { value: 0 },
    uSpeed: { value: 4.5 },
    uFlow: { value: 1 },
    uFoamUp: { value: 0 },
    uShift: { value: new THREE.Vector3() },
    uFloor: { value: -100 },
    uBoxMin: { value: new THREE.Vector3(1e5, 1e5, 1e5) },
    uBoxMax: { value: new THREE.Vector3(-1e5, -1e5, -1e5) },
    uTrans: { value: 0.75 },
    uFlowTex: { value: tex.flow },
    uFoamTex: { value: tex.foam },
    uRipple: { value: tex.ripple },
  };
  const m = new THREE.MeshPhongMaterial({
    color: 0xffffff,
    specular: 0xb8b0a0,
    shininess: 90,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  m.name = name;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader =
      `attribute vec2 aUv;\nattribute vec3 aWater;\nuniform vec3 uShift;\nvarying vec2 vFUv;\nvarying vec3 vWater;\nvarying vec3 vSet;\nvarying vec3 vTanA;\nvarying vec3 vTanB;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vFUv = aUv;
         vWater = aWater;
         vSet = position + uShift;
         vec3 nrm = normalize(normal);
         vec3 side = abs(nrm.y) < 0.9 ? normalize(cross(vec3(0.0, 1.0, 0.0), nrm)) : vec3(1.0, 0.0, 0.0);
         vTanA = normalize(normalMatrix * side);
         vTanB = normalize(normalMatrix * cross(nrm, side));`,
      );
    shader.fragmentShader =
      `uniform float uTime;\nuniform float uSpeed;\nuniform float uFlow;\nuniform float uFoamUp;\nuniform float uFloor;\nuniform vec3 uBoxMin;\nuniform vec3 uBoxMax;\nuniform float uTrans;\nuniform sampler2D uFlowTex;\nuniform sampler2D uFoamTex;\nuniform sampler2D uRipple;\nvarying vec2 vFUv;\nvarying vec3 vWater;\nvarying vec3 vSet;\nvarying vec3 vTanA;\nvarying vec3 vTanB;\nfloat wFoam;\nfloat wTrans;\nfloat wSp;\n` +
      shader.fragmentShader
        .replace('#include <lights_phong_pars_fragment>', PHONG_TRANSLUCENT)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           if (vSet.y < uFloor) discard;
           if (all(greaterThan(vSet, uBoxMin)) && all(lessThan(vSet, uBoxMax))) discard;
           wSp = uTime * uSpeed;
           vec2 q = vFUv;
           // long streaks stretched down the fall at two scales; broken white water stretched along it too
           float st1 = texture2D(uFlowTex, vec2(q.x * 1.25, q.y * 0.16 - wSp * 0.16)).r;
           float st2 = texture2D(uFlowTex, vec2(q.x * 2.9 + 0.37, q.y * 0.33 - wSp * 0.36)).r;
           float st3 = texture2D(uFlowTex, vec2(q.x * 5.3 + 0.71, q.y * 0.6 - wSp * 0.63)).r;
           float lace = texture2D(uFoamTex, vec2(q.x * 0.75, q.y * 0.07 - wSp * 0.072)).r;
           float lace2 = texture2D(uFoamTex, vec2(q.x * 1.7 + 0.21, q.y * 0.16 - wSp * 0.17)).r;
           float foamK = clamp(vWater.x + uFoamUp, 0.0, 1.0);
           float thick = vWater.y;
           float streak = st1 * 0.5 + st2 * 0.32 + st3 * 0.18;
           float broken = lace * 0.62 + lace2 * 0.38;
           float pat = mix(streak, broken, 0.4);
           // white where it breaks: the more broken the water, the lower the threshold
           wFoam = smoothstep(0.66 - foamK * 0.36, 0.82 - foamK * 0.3, pat + foamK * 0.1);
           // dark and glassy where it is thick: a deep bottle green with bright strands of sheen running down it
           vec3 deep = vec3(0.012, 0.03, 0.032);
           float sheenK = smoothstep(0.55, 0.85, st2 * 0.6 + st3 * 0.4);
           vec3 sheen = deep + vec3(0.07, 0.1, 0.1) * sheenK;
           vec3 white = mix(vec3(0.55, 0.6, 0.6), vec3(0.95, 0.96, 0.94), smoothstep(0.55, 0.9, streak));
           diffuseColor.rgb = mix(sheen, white, wFoam);
           // thin water lets the light and the background through; far down it breaks into strands and rain
           // (28 Nov: the owner found the pours "streaks": the thin parts no longer open into see-through rain
           // between the strands; the water stays a body that thins, broken up but not a curtain of white lines)
           float body = mix(0.36, 0.9, thick);
           float strands = smoothstep(0.6, 0.82, streak + lace * 0.25);
           float rain = (1.0 - thick) * (1.0 - strands) * (1.0 - wFoam);
           float a = mix(body, 0.97, wFoam) * (1.0 - rain * 0.5);
           diffuseColor.a = a * uFlow * vWater.z;
           if (diffuseColor.a < 0.01) discard;           wTrans = uTrans * mix(0.35, 1.0, wFoam) * (1.0 - 0.5 * thick);`,
        )
        .replace(
          '#include <specularmap_fragment>',
          `#include <specularmap_fragment>
           specularStrength *= 1.0 - wFoam * 0.8;`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
           vec2 r1 = texture2D(uRipple, vec2(vFUv.x * 1.1, vFUv.y * 0.6 - wSp * 0.62)).rg - 0.5;
           vec2 r2 = texture2D(uRipple, vec2(vFUv.x * 2.3 + 0.5, vFUv.y * 1.3 - wSp * 1.3)).rg - 0.5;
           vec2 rr = (r1 + r2 * 0.6) * 1.6;
           normal = normalize(normal + vTanA * rr.x + vTanB * rr.y);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           totalEmissiveRadiance += wFoam * vec3(0.014, 0.016, 0.018);`,
        );
  };
  m.customProgramCacheKey = () => 'lobby-fall';
  m.userData.uniforms = u;
  return m;
}

/**
 * gushMaterial(name): a heavy body of water in motion (the sea thrown out through B deck's gate, its tongue racing
 * over the carpet, and the two pours down the well). The same attributes and uniforms as fallMaterial (aUv: across,
 * along in metres; aWater: foam, thick, fade; uTime, uSpeed, uFlow, uFoamUp, uShift, uFloor, uBoxMin / uBoxMax), plus
 * uFront (the `along` of the leading edge: the water is ragged and broken white there and stops at it). Unlike a falling sheet it is never a curtain of strands: it is a solid, glassy, dark body
 * where it is thick, churned white where it breaks, with relief on the foam (bump from the foam's own height), a dim
 * reflection of the lobby on the clear water at grazing angles, and every scene light on it. Lit foam is held under
 * the bloom threshold so white water never glows by itself.
 */
export function gushMaterial(name = 'lobby:gush') {
  const tex = textures();
  const u = {
    uTime: { value: 0 },
    uSpeed: { value: 2.5 },
    uFlow: { value: 1 },
    uFoamUp: { value: 0 },
    uFront: { value: 100 },
    uShift: { value: new THREE.Vector3() },
    uFloor: { value: -100 },
    uBoxMin: { value: new THREE.Vector3(1e5, 1e5, 1e5) },
    uBoxMax: { value: new THREE.Vector3(-1e5, -1e5, -1e5) },
    uFlowTex: { value: tex.flow },
    uFoamTex: { value: tex.foam },
    uRipple: { value: tex.ripple },
  };
  const m = new THREE.MeshPhongMaterial({
    color: 0xffffff,
    specular: 0xd0c4b0,
    shininess: 60,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  m.name = name;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader =
      `attribute vec2 aUv;\nattribute vec3 aWater;\nuniform vec3 uShift;\nvarying vec2 vFUv;\nvarying vec3 vWater;\nvarying vec3 vSet;\nvarying vec3 vTanA;\nvarying vec3 vTanB;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vFUv = aUv;
         vWater = aWater;
         vSet = position + uShift;
         vec3 nrm = normalize(normal);
         vec3 side = abs(nrm.y) < 0.9 ? normalize(cross(vec3(0.0, 1.0, 0.0), nrm)) : vec3(1.0, 0.0, 0.0);
         vTanA = normalize(normalMatrix * side);
         vTanB = normalize(normalMatrix * cross(nrm, side));`,
      );
    shader.fragmentShader =
      `uniform float uTime;\nuniform float uSpeed;\nuniform float uFlow;\nuniform float uFoamUp;\nuniform float uFront;\nuniform float uFloor;\nuniform vec3 uBoxMin;\nuniform vec3 uBoxMax;\nuniform sampler2D uFlowTex;\nuniform sampler2D uFoamTex;\nuniform sampler2D uRipple;\nvarying vec2 vFUv;\nvarying vec3 vWater;\nvarying vec3 vSet;\nvarying vec3 vTanA;\nvarying vec3 vTanB;\nfloat wFoam;\nfloat wTrans;\nfloat wH;\n` +
      shader.fragmentShader
        .replace('#include <lights_phong_pars_fragment>', PHONG_TRANSLUCENT + GUSH_GLSL)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           if (vSet.y < uFloor) discard;
           if (all(greaterThan(vSet, uBoxMin)) && all(lessThan(vSet, uBoxMax))) discard;
           float sp = uTime * uSpeed;
           vec2 q = vFUv;
           // churned water: big soft foam cells dragged along the flow at two speeds, torn along by streaks
           // (blotches, the foam texture's mottle channel, more than its lace: patches of white, not a web of lines)
           float c1 = texture2D(uFoamTex, vec2(q.x * 0.33, q.y * 0.17 - sp * 0.17)).g;
           float c2 = texture2D(uFoamTex, vec2(q.x * 0.8 + 0.37, q.y * 0.4 - sp * 0.44)).g;
           float c3 = texture2D(uFoamTex, vec2(q.x * 1.7 + 0.61, q.y * 0.85 - sp * 0.9)).r;
           float st = texture2D(uFlowTex, vec2(q.x * 1.1 + 0.2, q.y * 0.22 - sp * 0.24)).r;
           float turb = c1 * 0.48 + c2 * 0.34 + c3 * 0.18;
           float foamK = clamp(vWater.x + uFoamUp, 0.0, 1.0);
           // the leading edge: broken white, ragged, and nothing beyond it
           float toFront = uFront - q.y;
           float rag = (c1 - 0.5) * 0.45 + (c2 - 0.5) * 0.2;
           float atFront = 1.0 - smoothstep(0.0, 0.3, toFront + rag * 0.6);
           foamK = max(foamK, atFront * 0.9);
           wFoam = smoothstep(0.84 - foamK * 0.6, 1.02 - foamK * 0.5, turb + 0.1 * st + foamK * 0.16);
           wH = wFoam * (0.7 + 0.3 * c2); // the foam's relief (bump height)
           float thick = vWater.y;
           vec3 deep = mix(vec3(0.02, 0.032, 0.03), vec3(0.045, 0.06, 0.055), st * (1.0 - thick));
           vec3 white = vec3(0.66, 0.68, 0.65) * (0.8 + 0.2 * c1);
           diffuseColor.rgb = mix(deep, white, wFoam);
           float body = mix(0.5, 0.93, thick);
           float a = mix(body, 0.97, wFoam);
           // ragged where it thins out at its edges
           a *= smoothstep(0.0, 0.5, vWater.z + rag * 0.9);
           a *= smoothstep(-0.05, 0.1, toFront + rag * 0.6);
           diffuseColor.a = a * uFlow;
           if (diffuseColor.a < 0.012) discard;
           wTrans = 0.55 * mix(0.4, 1.0, wFoam) * (1.0 - 0.6 * thick);`,
        )
        .replace(
          '#include <specularmap_fragment>',
          `#include <specularmap_fragment>
           specularStrength *= 1.0 - wFoam * 0.75;`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
           vec2 r1 = texture2D(uRipple, vec2(vFUv.x * 1.3, vFUv.y * 0.7 - sp * 0.7)).rg - 0.5;
           vec2 r2 = texture2D(uRipple, vec2(vFUv.x * 2.9 + 0.5, vFUv.y * 1.6 - sp * 1.6)).rg - 0.5;
           vec2 rr = (r1 + r2 * 0.6) * 1.3 * (1.0 - wFoam * 0.5);
           normal = normalize(normal + vTanA * rr.x + vTanB * rr.y);
           normal = gushBump(-vViewPosition, normal, wH, 0.9);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           // a dim reflection of the lobby on the clear water at grazing angles (warm panelling, the dark above)
           vec3 Vd = normalize(vViewPosition);
           float fres = pow(1.0 - clamp(abs(dot(normal, Vd)), 0.0, 1.0), 4.0);
           totalEmissiveRadiance += vec3(0.05, 0.03, 0.018) * fres * (1.0 - wFoam) * uFlow;`,
        )
        .replace(
          '#include <opaque_fragment>',
          `outgoingLight = gushShoulder(outgoingLight);
           #include <opaque_fragment>`,
        );
  };
  m.customProgramCacheKey = () => 'lobby-gush';
  m.userData.uniforms = u;
  return m;
}

const GUSH_GLSL = /* glsl */ `
  // the relief of foam: bump mapping from a scalar height in screen space
  vec3 gushBump(vec3 pos, vec3 n, float h, float scale) {
    vec3 sx = dFdx(pos);
    vec3 sy = dFdy(pos);
    vec3 r1 = cross(sy, n);
    vec3 r2 = cross(n, sx);
    float det = dot(sx, r1);
    vec2 dh = vec2(dFdx(h), dFdy(h)) * scale;
    vec3 grad = sign(det) * (dh.x * r1 + dh.y * r2);
    vec3 nn = abs(det) * n - grad;
    float l = length(nn);
    return l > 1e-8 ? nn / l : n;
  }
  // a soft shoulder: lit white water stays under the bloom threshold
  vec3 gushShoulder(vec3 c) {
    float L = max(max(c.r, c.g), c.b);
    if (L <= 0.45) return c;
    float Lc = 0.45 + 0.27 * (1.0 - exp(-(L - 0.45) / 0.27));
    return c * (Lc / L);
  }
`;

/**
 * wetMaterial(name): the carpet darkened and glossy where water has run, and (uGloss) a film of water standing on it.
 * A sheet laid just over the floor; its alpha is the wetness, a fan out from a source: uniforms uReach (how far from
 * the source the water has got, m), uOrigin (vec2: the source's middle, x z), uDir (vec2: the way the water runs out,
 * default (0, -1): out of B deck's gate), uSpread (half width at the source, widening per metre: vec2), uK (0..1
 * overall), uGloss (0..1: a film of standing water, rippled, catching every light), uTime.
 */
export function wetMaterial(name = 'lobby:wet') {
  const tex = textures();
  const u = {
    uReach: { value: 0 },
    uOrigin: { value: new THREE.Vector2() },
    uDir: { value: new THREE.Vector2(0, -1) },
    uSpread: { value: new THREE.Vector2(0.55, 0.6) },
    uK: { value: 0 },
    uGloss: { value: 0 },
    uTime: { value: 0 },
    uFoamTex: { value: tex.foam },
    uRipple: { value: tex.ripple },
  };
  const m = new THREE.MeshPhongMaterial({ color: 0x060403, specular: 0x8a6a4a, shininess: 55, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.name = name;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = `varying vec2 vWp;\n` + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n vWp = position.xz;`);
    shader.fragmentShader =
      `uniform float uReach;\nuniform vec2 uOrigin;\nuniform vec2 uDir;\nuniform vec2 uSpread;\nuniform float uK;\nuniform float uGloss;\nuniform float uTime;\nuniform sampler2D uFoamTex;\nuniform sampler2D uRipple;\nvarying vec2 vWp;\n` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
         vec2 d = vWp - uOrigin;
         float out_ = dot(d, uDir);
         float across = abs(d.x * uDir.y - d.y * uDir.x);
         float half_ = uSpread.x + uSpread.y * max(out_, 0.0);
         float n = texture2D(uFoamTex, vWp * 0.37).g - 0.5;
         float n2 = texture2D(uFoamTex, vWp * 1.1 + 0.3).r - 0.5;
         float side = 1.0 - smoothstep(half_ - 0.25, half_ + 0.1, across + n * 0.5);
         float along = smoothstep(-0.05, 0.1, out_) * (1.0 - smoothstep(uReach - 0.35, uReach + 0.05, out_ + n * 0.6 + n2 * 0.15));
         float wet = side * along * uK;
         diffuseColor.a = wet * (0.62 + 0.2 * n2 + 0.15 * uGloss);
         if (diffuseColor.a < 0.01) discard;`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
         if (uGloss > 0.0) {
           // a film of water on the carpet: slow rings and ripples moving away from the source
           vec2 r1 = texture2D(uRipple, vWp * 0.8 - uDir * uTime * 0.12).rg - 0.5;
           vec2 r2 = texture2D(uRipple, vWp * 1.9 + vec2(0.3, 0.7) - uDir * uTime * 0.25).rg - 0.5;
           vec2 rr = (r1 + r2 * 0.6) * 0.7 * uGloss;
           vec3 tX = normalize((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
           vec3 tZ = normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
           normal = normalize(normal + tX * rr.x + tZ * rr.y);
         }`,
        )
        .replace(
          '#include <specularmap_fragment>',
          `#include <specularmap_fragment>
         specularStrength *= 1.0 + 1.6 * uGloss;`,
        );
  };
  m.customProgramCacheKey = () => 'lobby-wet';
  m.userData.uniforms = u;
  return m;
}

export const IMPACTS = 3;

export function poolMaterial(name = 'lobby:pool', o = {}) {
  const tex = textures();
  const u = {
    uTime: { value: 0 },
    uImpact: { value: Array.from({ length: IMPACTS }, () => new THREE.Vector4(0, 0, 0.0001, 0)) },
    uScum: { value: o.scum ?? 0 },
    uShift: { value: new THREE.Vector3() },
    uFlowTex: { value: tex.flow },
    uFoamTex: { value: tex.foam },
    uRipple: { value: tex.ripple },
  };
  const m = new THREE.MeshPhongMaterial({
    color: 0xffffff,
    specular: 0xc0b8a8,
    shininess: 110,
    transparent: true,
    opacity: 1,
    depthWrite: o.depthWrite ?? true,
  });
  m.name = name;
  const alpha = (o.alpha ?? 0.94).toFixed(3);
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader =
      `uniform vec3 uShift;\nvarying vec3 vSet;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vSet = position + uShift;`,
      );
    shader.fragmentShader =
      `uniform float uTime;\nuniform vec4 uImpact[${IMPACTS}];\nuniform float uScum;\nuniform sampler2D uFlowTex;\nuniform sampler2D uFoamTex;\nuniform sampler2D uRipple;\nvarying vec3 vSet;\nfloat wFoam;\nfloat wTrans;\nvec2 wRing;\n` +
      shader.fragmentShader
        .replace('#include <lights_phong_pars_fragment>', PHONG_TRANSLUCENT)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           vec2 p = vSet.xz;
           float foamK = uScum * 0.35;
           wRing = vec2(0.0);
           for (int i = 0; i < ${IMPACTS}; i++) {
             vec4 im = uImpact[i];
             if (im.w <= 0.0) continue;
             vec2 d = p - im.xy;
             float r = length(d);
             float near = 1.0 - smoothstep(im.z * 0.25, im.z, r);
             foamK = max(foamK, im.w * near);
             // rings running out from where the water lands
             float ph = r * 15.0 - uTime * 7.5;
             float ring = sin(ph) * exp(-r / max(im.z * 1.6, 0.05)) * im.w;
             wRing += (r > 1e-4 ? d / r : vec2(0.0)) * ring * 0.45;
             foamK = max(foamK, smoothstep(0.55, 1.0, sin(ph * 0.5 + 1.0)) * exp(-r / max(im.z * 1.2, 0.05)) * im.w * 0.55);
           }
           // foam drifts outward and swirls
           float lace = texture2D(uFoamTex, p * 0.42 + vec2(uTime * 0.03, -uTime * 0.021)).r;
           float lace2 = texture2D(uFoamTex, p * 0.91 + vec2(-uTime * 0.05, uTime * 0.04)).r;
           float mott = texture2D(uFoamTex, p * 0.2).g;
           float fpat = mott * 0.6 + lace2 * 0.32 + lace * 0.18;
           wFoam = foamK > 0.002 ? smoothstep(1.0 - foamK * 0.7, 1.3 - foamK * 0.55, fpat + foamK * 0.3) : 0.0;
           vec3 deep = vec3(0.012, 0.026, 0.028) + vec3(0.02, 0.03, 0.03) * mott;
           vec3 white = vec3(0.84, 0.86, 0.83) * (0.8 + 0.2 * lace2);
           diffuseColor.rgb = mix(deep, white, wFoam);
           diffuseColor.a = mix(${alpha}, 0.98, wFoam);
           wTrans = 0.0;`,
        )
        .replace(
          '#include <specularmap_fragment>',
          `#include <specularmap_fragment>
           specularStrength *= 1.0 - wFoam * 0.85;`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
           vec2 r1 = texture2D(uRipple, vSet.xz * 0.55 + vec2(uTime * 0.05, uTime * 0.031)).rg - 0.5;
           vec2 r2 = texture2D(uRipple, vSet.xz * 1.3 + vec2(-uTime * 0.07, uTime * 0.06)).rg - 0.5;
           vec2 rr = (r1 + r2 * 0.7) * 0.9 + wRing;
           // a horizontal surface: x and z tangents in view space
           vec3 tX = normalize((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
           vec3 tZ = normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
           normal = normalize(normal + tX * rr.x + tZ * rr.y);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           totalEmissiveRadiance += wFoam * vec3(0.012, 0.014, 0.016);`,
        );
  };
  m.customProgramCacheKey = () => `lobby-pool-${alpha}`;
  m.userData.uniforms = u;
  return m;
}
