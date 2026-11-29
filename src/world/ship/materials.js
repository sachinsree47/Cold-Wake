// Materials of the ship exterior, all sharing one "electric zone" uniform so that setLights / setFlicker dim every
// window, porthole and lamp together while letting the forward, midships and aft circuits stutter independently.
//
// The zone level is blended from the ship-local x of each fragment, so one merged mesh spanning the whole length still
// browns out section by section without extra draw calls. Ship meshes are kept at identity inside ShipExterior.group,
// which makes object space == ship space.

import * as THREE from 'three';
import { SHIP } from '../../config.js';
import { LAYOUT } from './hull.js';
import {
  hullTexture, hullGlowTexture, whiteTexture, grimeTexture, deckTexture, woodTexture, funnelTexture, windowTexture, bowNameTexture,
  sternNameTexture,
} from './paint.js';
import { spriteTexture } from '../../core/textures.js';

const ZONE_GLSL = /* glsl */ `
  uniform vec3 uShipZone;
  float shipZoneLevel(float x) {
    float wF = smoothstep(${(LAYOUT.zoneFwd - 2).toFixed(1)}, ${(LAYOUT.zoneFwd + 2).toFixed(1)}, x);
    float wA = 1.0 - smoothstep(${(LAYOUT.zoneAft - 2).toFixed(1)}, ${(LAYOUT.zoneAft + 2).toFixed(1)}, x);
    return dot(vec3(wF, max(0.0, 1.0 - wF - wA), wA), uShipZone);
  }
`;

const f1 = (v) => v.toFixed(2);

// The promenade galleries are lit by a row of ceiling lamps every two bays. Real lights are too precious for that, so
// the 'lit' materials add the three nearest lamps of the row analytically (warm, soft falloff, half-Lambert) to every
// fragment inside the gallery volumes, scaled by the circuit level so blackouts and brown-outs reach them too.
const LAMP_GLSL = /* glsl */ `
  uniform vec3 uLampColor;
  vec3 shipGalleryLight(vec3 p, vec3 n) {
    float az = abs(p.z);
    if (az < ${f1(LAYOUT.galleryWallZ - 0.2)} || az > ${f1(LAYOUT.boatEdgeZ + 0.2)} || p.y < ${f1(SHIP.deckY.promenade - 0.1)} ||
        p.y > ${f1(LAYOUT.galleryCeilY + 0.05)} || p.x > ${f1(LAYOUT.galleryFwd + 0.1)} || p.x < ${f1(LAYOUT.galleryAft - 0.1)}) return vec3(0.0);
    float first = ${f1(LAYOUT.galleryFwd - LAYOUT.bay)};
    float cell = ${f1(LAYOUT.bay * 2)};
    float lx = first - cell * floor((first - p.x) / cell + 0.5);
    float acc = 0.0;
    for (int i = -1; i <= 1; i++) {
      vec3 d = vec3(lx + float(i) * cell, ${f1(LAYOUT.galleryCeilY - 0.32)}, sign(p.z) * ${f1(LAYOUT.galleryLampZ)}) - p;
      float d2 = dot(d, d);
      float ndl = dot(n, d * inversesqrt(max(d2, 1e-4))) * 0.6 + 0.4;
      acc += max(ndl, 0.0) / (1.0 + 0.85 * d2);
    }
    return uLampColor * acc * max(shipZoneLevel(p.x), 0.0);
  }
`;

const vertHook = (withNormal) => /* glsl */ `
  #include <project_vertex>
  {
    vec4 shipP = vec4(transformed, 1.0);
    vec3 shipN = ${withNormal ? 'objectNormal' : 'vec3(0.0, 1.0, 0.0)'};
    #ifdef USE_INSTANCING
      shipP = instanceMatrix * shipP;
      shipN = mat3(instanceMatrix) * shipN;
    #endif
    vShipPos = shipP.xyz;
    vShipN = shipN * inversesqrt(max(dot(shipN, shipN), 1e-8));
  }
`;

/**
 * Patch a built-in material to follow the electric circuits:
 *   'emissive'  Lambert / Phong emissive scaled by the zone level (portholes, lamp glass)
 *   'basic'     Basic material colour fades to `off` as its circuit dies (windows)
 *   'lit'       Lambert / Phong surfaces that also receive the promenade lamp row (see LAMP_GLSL)
 */
function zoned(material, uniforms, mode = 'emissive', off = new THREE.Color(0x0b1016)) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uShipZone = uniforms.uShipZone;
    shader.uniforms.uLampColor = uniforms.uLampColor;
    shader.uniforms.uZoneOff = { value: off };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vShipPos;\nvarying vec3 vShipN;')
      .replace('#include <project_vertex>', vertHook(mode !== 'basic'));
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>\nvarying vec3 vShipPos;\nvarying vec3 vShipN;\nuniform vec3 uZoneOff;\n${ZONE_GLSL}\n${mode === 'lit' ? LAMP_GLSL : ''}`,
    );
    if (mode === 'basic') {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n  diffuseColor.rgb = mix(uZoneOff, diffuseColor.rgb, clamp(shipZoneLevel(vShipPos.x), 0.0, 1.0));',
      );
    } else if (mode === 'lit') {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * shipGalleryLight(vShipPos, vShipN);',
      );
    } else {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= shipZoneLevel(vShipPos.x);',
      );
    }
  };
  material.customProgramCacheKey = () => `ship-zone-${mode}`;
  return material;
}

// Cached textures are shared, so no material changes tex.repeat: every builder bakes a metric scale into its UVs
// (white 4 m, grime 2 m, deck 4 m, wood 1 m per texture tile; see geo.js and structure.js).
export class ShipMaterials {
  constructor() {
    /** x = forward circuit, y = midships, z = aft; 0 dark .. 1 normal (values above 1 overdrive briefly). */
    this.zone = new THREE.Vector3(1, 1, 1);
    this.uniforms = { uShipZone: { value: this.zone }, uLampColor: { value: new THREE.Color().setRGB(1.15, 0.68, 0.32) } };
    const u = this.uniforms;

    this.hull = zoned(
      new THREE.MeshLambertMaterial({ map: hullTexture(), emissiveMap: hullGlowTexture(), emissive: 0xffffff, emissiveIntensity: 1.5 }),
      u,
    );
    this.white = zoned(new THREE.MeshLambertMaterial({ map: whiteTexture(), vertexColors: true }), u, 'lit');
    this.paint = zoned(new THREE.MeshLambertMaterial({ map: grimeTexture(), vertexColors: true }), u, 'lit');
    this.metal = zoned(new THREE.MeshPhongMaterial({ map: grimeTexture(), vertexColors: true, shininess: 36, specular: 0x403a2e }), u, 'lit');
    this.deck = zoned(new THREE.MeshLambertMaterial({ map: deckTexture() }), u, 'lit');
    this.wood = zoned(new THREE.MeshPhongMaterial({ map: woodTexture(), vertexColors: true, shininess: 40, specular: 0x3a2a1a }), u, 'lit');
    this.funnel = new THREE.MeshLambertMaterial({ map: funnelTexture() });
    // lamp glass, skylights: unlit warm surfaces that glow with their circuit
    this.lamp = zoned(new THREE.MeshLambertMaterial({ color: 0x302820, emissive: 0xffc070, emissiveIntensity: 1.6 }), u);
    this.window = zoned(
      new THREE.MeshBasicMaterial({ map: windowTexture(), alphaTest: 0.5, side: THREE.FrontSide }),
      u,
      'basic',
    );
    // gilt lettering laid just off the plating
    const decal = (map) => new THREE.MeshLambertMaterial({ map, alphaTest: 0.45, polygonOffset: true, polygonOffsetFactor: -1 });
    this.nameBow = decal(bowNameTexture());
    this.nameStern = decal(sternNameTexture());
    this.list = [
      this.hull, this.white, this.paint, this.metal, this.deck, this.wood, this.funnel, this.lamp, this.window, this.nameBow, this.nameStern,
    ];
  }

  /** Material for a Batch key. */
  get(key) {
    const m = this[key];
    if (!m || !m.isMaterial) throw new Error(`[ship] unknown material "${key}"`);
    return m;
  }

  /** Release the materials and the GPU copies of their (cached) ship textures; a later ship re-uploads them. */
  dispose() {
    const textures = new Set();
    for (const m of this.list) {
      if (m.map) textures.add(m.map);
      if (m.emissiveMap) textures.add(m.emissiveMap);
      m.dispose();
    }
    for (const t of textures) t.dispose();
  }
}

// ------------------------------------------------------------------------------------------------ glow sprites

const SPRITE_VERT = /* glsl */ `
  attribute vec3 iPos;
  attribute vec3 iColor;
  attribute vec2 iSize;           // world size, minimum size in pixels
  uniform float uPxToClip;        // 2 / viewport height
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vShipX;
  #include <common>
  #include <fog_pars_vertex>
  void main() {
    vUv = uv;
    vColor = iColor;
    vShipX = iPos.x;
    vec4 mvPosition = modelViewMatrix * vec4(iPos, 1.0);
    // never shrink below a few pixels so distant lamps still read as points of light
    float minWorld = iSize.y * uPxToClip * max(-mvPosition.z, 0.1) / projectionMatrix[1][1];
    float s = max(iSize.x, minWorld);
    mvPosition.xy += position.xy * s;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const SPRITE_FRAG = /* glsl */ `
  uniform sampler2D map;
  uniform float uGain;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vShipX;
  #include <common>
  #include <fog_pars_fragment>
  ${ZONE_GLSL}
  void main() {
    float a = texture2D(map, vUv).a;
    vec3 c = vColor * a * uGain * max(shipZoneLevel(vShipX), 0.0);
    #ifdef USE_FOG
      #ifdef FOG_EXP2
        float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
      #else
        float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
      #endif
      c *= 1.0 - fogFactor * 0.85;
    #endif
    if (max(c.r, max(c.g, c.b)) < 0.002) discard;
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }
`;

/**
 * Static additive billboards for lamp glows and navigation lights, one draw call for the whole ship.
 * add(x, y, z, colorHex, size, minPx, gain) in ship space; build() creates `mesh`.
 */
export class GlowSprites {
  constructor(uniforms) {
    this.uniforms = uniforms;
    this.items = [];
    this.mesh = null;
  }

  add(x, y, z, color, size = 0.6, minPx = 2, gain = 1) {
    const c = new THREE.Color(color).multiplyScalar(gain);
    this.items.push([x, y, z, c.r, c.g, c.b, size, minPx]);
  }

  build() {
    const n = this.items.length;
    const base = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.getAttribute('position'));
    geo.setAttribute('uv', base.getAttribute('uv'));
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const size = new Float32Array(n * 2);
    this.items.forEach((it, i) => {
      pos.set(it.slice(0, 3), i * 3);
      col.set(it.slice(3, 6), i * 3);
      size.set(it.slice(6, 8), i * 2);
    });
    geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(pos, 3));
    geo.setAttribute('iColor', new THREE.InstancedBufferAttribute(col, 3));
    geo.setAttribute('iSize', new THREE.InstancedBufferAttribute(size, 2));
    geo.instanceCount = n;
    this.gain = { value: 1 };
    this.pxToClip = { value: 2 / 1080 };
    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null } }]),
      vertexShader: SPRITE_VERT,
      fragmentShader: SPRITE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: true,
    });
    this.material.uniforms.map.value = spriteTexture('flare');
    this.material.uniforms.uShipZone = this.uniforms.uShipZone;
    this.material.uniforms.uGain = this.gain;
    this.material.uniforms.uPxToClip = this.pxToClip;
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = 'ship:glows';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    base.dispose();
    return this.mesh;
  }

  /** Keep the minimum pixel size right for the current viewport. */
  setViewportHeight(h) {
    if (this.pxToClip) this.pxToClip.value = 2 / Math.max(1, h);
  }

  dispose() {
    if (!this.mesh) return;
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.removeFromParent();
  }
}
