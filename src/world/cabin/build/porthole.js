// What is seen through the porthole: a shader disc just outside the glass that paints the night sea.
// uSea is the outside sea surface in cabin-local Y. Well below the porthole the view is the distant horizon
// (black sky, dark water with a moon path); as the surface climbs it becomes a slapping waterline against the
// hull; once above the glass it is murky green-black water with rising bubbles.

import * as THREE from 'three';
import { CABIN } from '../../../config.js';
import { makeCanvasTexture } from '../../../core/textures.js';
import { paintPortholeDamage } from '../paint.js';

const PH = CABIN.porthole;

const VERT = /* glsl */ `
  varying vec3 vPos;
  #include <common>
  void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  uniform float uSea;
  uniform float uTime;
  uniform vec3 uCenter;
  uniform float uRadius;
  varying vec3 vPos;
  float h11(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec2 p = vPos.xy - uCenter.xy;
    float r = length(p) / uRadius;
    float y = vPos.y;
    float horizon = uCenter.y - 0.04;
    // 0 = distant view, 1 = the surface is right outside the glass
    float nearW = smoothstep(horizon - 0.25, horizon + 0.02, uSea);
    float wave = (sin(vPos.x * 26.0 + uTime * 2.1) * 0.009 + sin(vPos.x * 11.0 - uTime * 1.3) * 0.014) * nearW;
    float line = mix(horizon, max(uSea, horizon), nearW) + wave;
    float above = step(line, y);

    // sky: near black with a cold moonlit haze over the horizon and a few stars
    vec3 sky = mix(vec3(0.004, 0.007, 0.016), vec3(0.03, 0.05, 0.09), exp(-max(y - line, 0.0) * 9.0));
    vec2 sc = floor(vPos.xy * 90.0);
    float star = step(0.985, h21(sc)) * smoothstep(0.5, 0.0, length(fract(vPos.xy * 90.0) - 0.5) * 2.0);
    sky += vec3(0.5, 0.55, 0.65) * star * (0.6 + 0.4 * sin(uTime * 3.0 + sc.x));

    // distant sea: dark with a broken moon path
    float depthBelow = max(line - y, 0.0);
    vec3 sea = vec3(0.006, 0.018, 0.03) + vec3(0.02, 0.035, 0.05) * exp(-depthBelow * 14.0);
    // broken sparkles of moonlight, sparser and smaller toward the horizon
    vec2 gc = vec2(vPos.x * 55.0 + uTime * 0.25, y * 150.0 + sin(vPos.x * 9.0 + uTime) * 0.6);
    vec2 gi = floor(gc);
    vec2 gf = fract(gc);
    float gh = h21(gi);
    float glint = step(0.8, gh) * smoothstep(0.45, 0.05, abs(gf.y - 0.5)) * smoothstep(0.5, 0.15, abs(gf.x - 0.5))
                * (0.4 + 0.6 * sin(uTime * 3.0 + gh * 40.0));
    float path = smoothstep(0.2, 0.0, abs(vPos.x - uCenter.x - 0.05));
    sea += vec3(0.22, 0.27, 0.34) * max(glint, 0.0) * exp(-depthBelow * 7.0) * (0.25 + path);

    // underwater: murky green-black, lighter toward the surface, with rising bubbles
    vec3 under = mix(vec3(0.004, 0.02, 0.018), vec3(0.03, 0.085, 0.075), exp(-depthBelow * 3.5));
    under *= 0.85 + 0.15 * sin(vPos.x * 40.0 + uTime * 1.7 + sin(y * 30.0 + uTime));
    float bub = 0.0;
    for (int i = 0; i < 9; i++) {
      float fi = float(i);
      float spd = 0.05 + 0.07 * h11(fi + 3.1);
      float bx = (h11(fi + 0.7) * 1.6 - 0.8) * uRadius + sin(uTime * 2.0 + fi * 1.7) * 0.012;
      float by = mod(uTime * spd + h11(fi + 9.2), 1.0) * 2.6 * uRadius - 1.3 * uRadius;
      float sz = 0.006 + 0.011 * h11(fi + 5.5);
      float d = length(p - vec2(bx, by));
      bub += smoothstep(sz, sz * 0.7, d) * (0.4 + 0.6 * smoothstep(sz * 0.2, sz * 0.75, d));
    }
    under += vec3(0.12, 0.2, 0.2) * bub * step(y, line);

    vec3 water = mix(sea, under, nearW);
    vec3 col = mix(water, sky, above);
    // foam where the surface slaps the glass
    col += vec3(0.16, 0.2, 0.22) * smoothstep(0.012, 0.0, abs(y - line)) * mix(0.2, 1.0, nearW);
    // thick glass darkens toward the rim
    col *= mix(1.0, 0.45, smoothstep(0.55, 1.0, r));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

/** A disc over the pane showing one half of the damage sheet (paintPortholeDamage): u0..u1 of the texture. */
function damageDisc(material, radius, z, u0, u1) {
  const geo = new THREE.CircleGeometry(radius, 28);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * (u1 - u0));
  geo.rotateY(Math.PI);
  geo.translate(PH.x, PH.y, z);
  const mesh = new THREE.Mesh(geo, material);
  mesh.renderOrder = 3;
  mesh.visible = false;
  return mesh;
}

/**
 * Glass and outside-view meshes. Returns
 *   { meshes, setSea(y), sea, update(time), dispose(),
 *     setCrack(k)      0 = sound glass .. 1 = crazed all over (the cracks spread from one point as k rises)
 *     setBroken(bool)  the pane has blown in: the glass is gone and a rim of shards stands in the frame
 *     crack, broken    current values }
 */
export function makePorthole(glassMaterial) {
  const uniforms = {
    uSea: { value: -3 },
    uTime: { value: 0 },
    uCenter: { value: new THREE.Vector3(PH.x, PH.y, PH.z) },
    uRadius: { value: PH.radius },
  };
  const viewMat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, fog: false });
  viewMat.name = 'cabin:porthole-view';
  const viewGeo = new THREE.CircleGeometry(PH.radius + 0.01, 28);
  viewGeo.rotateY(Math.PI);
  viewGeo.translate(PH.x, PH.y, PH.z + 0.14);
  const view = new THREE.Mesh(viewGeo, viewMat);
  view.name = 'porthole:view';
  const glassGeo = new THREE.CircleGeometry(PH.radius, 28);
  glassGeo.rotateY(Math.PI);
  glassGeo.translate(PH.x, PH.y, PH.z + 0.02);
  const glass = new THREE.Mesh(glassGeo, glassMaterial);
  glass.name = 'porthole:glass';
  glass.renderOrder = 2;
  // damage: cracks drawn over the pane, then the shards left in the frame (one small sheet, two halves)
  const damageTex = makeCanvasTexture('cabin:portholeDamage', 512, 256, paintPortholeDamage, { wrap: 'clamp' });
  const crackMat = new THREE.MeshBasicMaterial({ map: damageTex, transparent: true, opacity: 0, depthWrite: false, fog: false });
  crackMat.name = 'cabin:porthole-crack';
  const shardMat = new THREE.MeshBasicMaterial({ map: damageTex, transparent: true, opacity: 0.9, depthWrite: false });
  shardMat.name = 'cabin:porthole-shards';
  const cracks = damageDisc(crackMat, PH.radius, PH.z + 0.012, 0, 0.5);
  cracks.name = 'porthole:cracks';
  const shards = damageDisc(shardMat, PH.radius, PH.z + 0.016, 0.5, 1);
  shards.name = 'porthole:shards';
  let crack = 0;
  let broken = false;
  return {
    meshes: [view, glass, cracks, shards],
    setCrack(k) {
      crack = Math.min(1, Math.max(0, k));
      crackMat.opacity = Math.min(1, crack * 1.5); // they show faintly at first and whiten as the pane gives
      cracks.visible = crack > 0 && !broken;
    },
    setBroken(on) {
      broken = !!on;
      glass.visible = !broken;
      shards.visible = broken;
      cracks.visible = crack > 0 && !broken;
    },
    get crack() {
      return crack;
    },
    get broken() {
      return broken;
    },
    /** Outside sea level in cabin-local Y; null = the ship's normal waterline far below. */
    setSea(y) {
      uniforms.uSea.value = y === null || y === undefined ? PH.y - 4.6 : y;
    },
    get sea() {
      return uniforms.uSea.value;
    },
    update(time) {
      uniforms.uTime.value = time;
    },
    dispose() {
      viewGeo.dispose();
      glassGeo.dispose();
      viewMat.dispose();
      cracks.geometry.dispose();
      shards.geometry.dispose();
      crackMat.dispose();
      shardMat.dispose();
      damageTex.dispose();
    },
  };
}
