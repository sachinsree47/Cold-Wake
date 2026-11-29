// The smoke as a FIELD: the part of the smoke that every surface of the set sees. A layer of smoke lies under the
// ceiling with a soft lower edge at the height of the clear air (`floor`), lower and thicker toward the fire, thin
// beyond the bulkhead (`beyond`). Every lit material of the set gets a small shader injection (injectSmoke) that
// integrates that density analytically along the ray from the camera to the fragment and mixes in the smoke's colour
// (dark brown, lit orange from below near the fires). The materials stay stock Lambert / Phong: they answer every
// scene light as before; only the smoke between the eye and the surface is added on top, so the walls and the ceiling
// go into the smoke with a soft edge exactly where the clear air ends, seen from anywhere (inside it too).
// Smoke.js adds the moving, billowing underside (a few noisy layers) and the puffs; they use the same field.
//
//   makeSmokeUniforms(noiseTexture) -> uniforms (shared by every injected material; Smoke.js drives them)
//   injectSmoke(material, uniforms, mode = 'mix')   mode 'mix' (lit surfaces) | 'add' (additive glows: dimmed only)
//                                                    | 'fire' (flames: dimmed partly, they glow through)
//   SMOKE_GLSL                                      the GLSL (uniform declarations and smokeTrans()) for ShaderMaterials
//   smokeDensityAt(u, x, y)                         the same field on the CPU (0..~1), for tests and the level

import * as THREE from 'three';
import { BH, GDOOR, STBD } from './layout.js';

export const SMOKE_LOWER = 0.15; // how much lower the smoke's edge lies at the bulkhead than aft
export const EDGE = { below: 0.1, above: 0.24 }; // the soft edge: from floor - below (none) to floor + above (full)

export function makeSmokeUniforms(noise) {
  return {
    uSmFloor: { value: 1.4 },
    uSmLower: { value: SMOKE_LOWER },
    uSmDensity: { value: 1 },
    uSmBeyond: { value: 0.4 },
    uSmTime: { value: 0 },
    uSmToLocal: { value: new THREE.Matrix4() },
    uSmNoise: { value: noise },
    uSmGlow: { value: new THREE.Vector3(1, 1, 0.5) }, // doorway fire, galley fire, the lamps
  };
}

const f3 = (v) => v.toFixed(3);

export const SMOKE_GLSL = /* glsl */ `
  uniform float uSmFloor;
  uniform float uSmLower;
  uniform float uSmDensity;
  uniform float uSmBeyond;
  uniform float uSmTime;
  uniform mat4 uSmToLocal;
  uniform sampler2D uSmNoise;
  uniform vec3 uSmGlow;
  float smFloorAt(float x) { return uSmFloor - uSmLower * smoothstep(5.5, 11.4, x) * step(x, ${f3(BH.x)}); }
  float smD(float x) { return x < ${f3(BH.x)} ? mix(0.7, 1.0, smoothstep(1.0, 11.0, x)) : uSmBeyond * 0.5; }
  float smF(float y, float a, float b) {
    if (y <= a) return 0.0;
    if (y >= b) return 0.5 * (b - a) + (y - b);
    float t = y - a;
    return t * t / (2.0 * (b - a));
  }
  // transmittance of the smoke from the camera to the world point Pw; the smoke's colour there in col
  float smokeTrans(vec3 Pw, out vec3 col) {
    vec3 P = (uSmToLocal * vec4(Pw, 1.0)).xyz;
    vec3 C = (uSmToLocal * vec4(cameraPosition, 1.0)).xyz;
    vec3 M = 0.5 * (P + C);
    float L = length(P - C);
    float fb = smFloorAt(M.x);
    float a = fb - ${f3(EDGE.below)};
    float b = fb + ${f3(EDGE.above)};
    float dy = P.y - C.y;
    float I = abs(dy) > 0.001 ? L * (smF(P.y, a, b) - smF(C.y, a, b)) / dy : L * clamp((C.y - a) / (b - a), 0.0, 1.0);
    float n = texture2D(uSmNoise, M.xz * vec2(0.11, 0.21) + vec2(uSmTime * 0.018, 0.0)).r;
    float D = (smD(C.x) + 4.0 * smD(M.x) + smD(P.x)) / 6.0;
    float tau = 4.8 * uSmDensity * D * max(I, 0.0) * (0.55 + 0.9 * n);
    // where along the ray the visible smoke is: its underside if the eye is below it, close to the eye if inside it
    float s = C.y < fb ? clamp((fb + 0.12 - C.y) / max(abs(dy), 0.001), 0.0, 1.0) : 0.12;
    vec3 Q = C + (P - C) * s;
    float under = 1.0 - smoothstep(fb, fb + 0.9, Q.y);
    float gd = uSmGlow.x * exp(-length(Q.xz - vec2(${f3(BH.x - 0.1)}, 0.0)) / 1.9);
    float gg = uSmGlow.y * exp(-length(Q.xz - vec2(${f3((GDOOR.x0 + GDOOR.x1) / 2)}, ${f3(STBD - 0.1)})) / 1.6);
    float gl = uSmGlow.z * (exp(-abs(Q.x - 2.6) / 1.1) + exp(-abs(Q.x - 15.9) / 1.1));
    col = vec3(0.026, 0.021, 0.018) + vec3(1.0, 0.36, 0.09) * (gd + gg) * (0.3 + 0.7 * under) * 0.3 + vec3(1.0, 0.72, 0.42) * gl * 0.035;
    return exp(-tau);
  }
`;

/**
 * Add the smoke to a stock material (Lambert / Phong / Basic). Keeps any onBeforeCompile it already has.
 * @param {THREE.Material} material
 * @param {object} uniforms   from makeSmokeUniforms (shared)
 * @param {'mix'|'add'|'fire'} mode
 */
export function injectSmoke(material, uniforms, mode = 'mix') {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prev === 'function') prev.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec3 vSmW;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
       #ifdef USE_INSTANCING
         vSmW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
       #else
         vSmW = (modelMatrix * vec4(transformed, 1.0)).xyz;
       #endif`,
    );
    const apply =
      mode === 'add'
        ? 'gl_FragColor.rgb *= smT;'
        : mode === 'fire'
          ? 'gl_FragColor.rgb *= mix(1.0, smT, 0.6);'
          : 'gl_FragColor.rgb = mix(smC, gl_FragColor.rgb, smT);';
    shader.fragmentShader = `varying vec3 vSmW;\n${SMOKE_GLSL}\n` + shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `#include <opaque_fragment>
       { vec3 smC; float smT = smokeTrans(vSmW, smC); ${apply} }`,
    );
  };
  const prevKey = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => `galley-smoke-${mode}-${prevKey ? prevKey() : ''}`;
  return material;
}

// ---- the same field on the CPU

const ramp = (y, a, b) => Math.max(0, Math.min(1, (y - a) / (b - a)));
const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Height of the smoke's lower edge (where the clear air ends) over x, for a given `floor`. */
export function smokeFloorAt(floor, x) {
  return floor - (x < BH.x ? SMOKE_LOWER * smooth(5.5, 11.4, x) : 0);
}

/** Smoke density (no noise) at (x, y) for the given state: 0 in clear air, up to ~1 at full under the ceiling. */
export function smokeDensityAt(state, x, y) {
  const fb = smokeFloorAt(state.floor, x);
  const D = x < BH.x ? 0.7 + 0.3 * smooth(1, 11, x) : state.beyond * 0.5;
  return state.density * D * ramp(y, fb - EDGE.below, fb + EDGE.above);
}
