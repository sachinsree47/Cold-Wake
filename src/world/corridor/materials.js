// Materials for the chapter 2 corridor set. One material per painted texture, all vertex-coloured (GeoBatch tints
// and bakes occlusion into the vertex colours), so each is a single draw call for the whole static set.
//
// The emergency lamps light the passage mostly through PAINTED LIGHT, a small shader injection on stock Lambert /
// Phong materials (onBeforeCompile): every lit lamp adds a warm-red pool computed per pixel from its WORLD position
// (uLamps[i] = xyz + level), so moving set pieces (doors, the cart, the luggage) are lit the same way as the walls.
// It costs nothing per lamp on the CPU and needs no real lights; the few real lights (one shadow spot, two fills, a
// hemisphere) are in CorridorLights.js. A second injection, `bow`, bulges the knocking door's leaf when something
// heavy hits it from inside (same shape as chapter 1's door).
//
//   makeCorridorMaterials() -> { set, leaf, bake, bow, tex, glow(color), points(opts), track(m), dispose() }
//     set    key -> material for the static set and the props: lino runner corridorWall ceiling paint cloth carpet
//            wallpaper door atlas (the cabin's prop atlas) catlas (the corridor atlas) metal varnish steel
//     leaf   key -> the knocking door's leaf (door, catlas) with the bow
//     bake   the shared uniform block { uLamps (vec4[LAMP_SLOTS]), uBakeTint, uBakeAmb, uFall, uRange }

import * as THREE from 'three';
import { makeCanvasTexture } from '../../core/textures.js';
import * as CP from '../cabin/paint.js';
import { paintCorridorAtlas, paintSteel, CATLAS } from './paint.js';

/** How many painted lamps the shader takes (8 emergency lamps along the corridor + the stair landing + 1 spare). */
export const LAMP_SLOTS = 10;

function textures() {
  // the cabin's painters under the cabin's cache keys and sizes: the corridor shares its textures with chapter 1
  const T = (key, w, h, fn, opts) => makeCanvasTexture(`cabin:${key}`, w, h, fn, opts);
  return {
    wood: T('wood', 256, 256, CP.paintWood),
    wallpaper: T('wallpaper', 256, 256, CP.paintWallpaper),
    ceiling: T('ceiling', 256, 256, CP.paintCeiling),
    carpet: T('carpet', 256, 256, CP.paintCarpet),
    runner: T('runner', 256, 128, CP.paintRunner),
    lino: T('lino', 256, 256, CP.paintLino),
    corridorWall: T('corridorWall', 256, 512, CP.paintCorridorWall),
    cloth: T('cloth', 128, 128, CP.paintCloth),
    metal: T('metal', 128, 128, CP.paintMetal),
    paint: T('paint', 128, 128, CP.paintPaint),
    door: T('door', CP.DOOR_SHEET.w, CP.DOOR_SHEET.h, CP.paintDoorSheet, { wrap: 'clamp' }),
    atlas: T('atlas', CP.ATLAS.size, CP.ATLAS.size, CP.paintAtlas, { wrap: 'clamp' }),
    catlas: makeCanvasTexture('corridor:atlas', CATLAS.size, CATLAS.size, paintCorridorAtlas, { wrap: 'clamp' }),
    steel: makeCanvasTexture('corridor:steel', 512, 512, paintSteel),
  };
}

const BAKE_VERT_HEAD = 'varying vec3 vBakePos;\nvarying vec3 vBakeN;\n';
const BAKE_FRAG_HEAD = `
varying vec3 vBakePos;
varying vec3 vBakeN;
uniform vec4 uLamps[${LAMP_SLOTS}];
uniform vec3 uBakeTint;
uniform float uBakeAmb;
uniform float uFall;
uniform float uRange;
// cheap per lamp: one dot product decides; only the two or three lamps in range do the rest
float cwLamp(vec4 L, vec3 n) {
  vec3 d = L.xyz - vBakePos;
  float d2 = dot(d, d);
  float r2 = uRange * uRange;
  if (L.w <= 0.0 || d2 >= r2) return 0.0;
  float ndl = 0.22 + 0.78 * max(dot(n, d) * inversesqrt(max(d2, 1e-6)), 0.0);
  float fade = 1.0 - d2 / r2;
  return L.w * ndl / (1.0 + uFall * d2) * fade * fade;
}
`;

function injectBake(shader, u) {
  Object.assign(shader.uniforms, u);
  shader.vertexShader = BAKE_VERT_HEAD + shader.vertexShader.replace(
    '#include <worldpos_vertex>',
    `#include <worldpos_vertex>
     #ifdef USE_INSTANCING
       vBakePos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
       vBakeN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
     #else
       vBakePos = (modelMatrix * vec4(transformed, 1.0)).xyz;
       vBakeN = normalize(mat3(modelMatrix) * objectNormal);
     #endif`,
  );
  shader.fragmentShader = BAKE_FRAG_HEAD + shader.fragmentShader.replace(
    '#include <emissivemap_fragment>',
    `#include <emissivemap_fragment>
     vec3 bn = normalize(vBakeN);
     float bakeAcc = uBakeAmb;
     for (int i = 0; i < ${LAMP_SLOTS}; i++) bakeAcc += cwLamp(uLamps[i], bn);
     totalEmissiveRadiance += diffuseColor.rgb * uBakeTint * bakeAcc;`,
  );
}

function addBake(mat, u) {
  mat.onBeforeCompile = (shader) => injectBake(shader, u);
  mat.customProgramCacheKey = () => 'corridor-bake';
  return mat;
}

/** Bake + bow: the leaf (pivot-local x 0..width, y 0..height) bulges toward -Z by uBow metres at its centre. */
function addBakeBow(mat, u, bow, width, height) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, bow);
    shader.vertexShader = 'uniform float uBow;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       transformed.z -= uBow * sin(3.14159 * clamp(transformed.x / ${width.toFixed(3)}, 0.0, 1.0))
                             * sin(3.14159 * clamp(transformed.y / ${height.toFixed(3)}, 0.0, 1.0));`,
    );
    injectBake(shader, u);
  };
  mat.customProgramCacheKey = () => 'corridor-bake-bow';
  return mat;
}

export function makeBakeUniforms() {
  return {
    uLamps: { value: Array.from({ length: LAMP_SLOTS }, () => new THREE.Vector4(0, -100, 0, 0)) },
    uBakeTint: { value: new THREE.Color(1.0, 0.3, 0.17) },
    uBakeAmb: { value: 0.012 },
    uFall: { value: 1.15 },
    uRange: { value: 6.5 },
  };
}

export function makeCorridorMaterials(doorSize) {
  const tex = textures();
  const all = [];
  const track = (m) => (all.push(m), m);
  const bake = makeBakeUniforms();
  const lambert = (map, extra = {}) => track(addBake(new THREE.MeshLambertMaterial({ map, vertexColors: true, ...extra }), bake));
  const phong = (map, extra = {}) =>
    track(addBake(new THREE.MeshPhongMaterial({ map, vertexColors: true, specular: 0x5a4a30, shininess: 48, ...extra }), bake));

  const set = {
    lino: lambert(tex.lino),
    runner: lambert(tex.runner),
    corridorWall: lambert(tex.corridorWall),
    ceiling: lambert(tex.ceiling),
    paint: lambert(tex.paint),
    cloth: lambert(tex.cloth),
    carpet: lambert(tex.carpet),
    wallpaper: lambert(tex.wallpaper),
    door: lambert(tex.door),
    atlas: lambert(tex.atlas, { alphaTest: 0.5 }),
    catlas: lambert(tex.catlas, { alphaTest: 0.5 }),
    metal: phong(tex.metal),
    varnish: phong(tex.wood, { specular: 0x2a1a10, shininess: 30 }),
    steel: phong(tex.steel, { specular: 0x3a3a38, shininess: 22 }),
  };
  for (const [k, m] of Object.entries(set)) m.name = `corridor:${k}`;

  const bow = { uBow: { value: 0 } };
  const w = doorSize.width;
  const h = doorSize.height;
  const leaf = {
    door: track(addBakeBow(new THREE.MeshLambertMaterial({ map: tex.door, vertexColors: true }), bake, bow, w, h)),
    catlas: track(addBakeBow(new THREE.MeshLambertMaterial({ map: tex.catlas, vertexColors: true, alphaTest: 0.5 }), bake, bow, w, h)),
  };

  return {
    set,
    leaf,
    bake,
    bow,
    tex,
    /** Unlit material for a light fitting (tracked for dispose). */
    glow(color = 0xffffff, extra = {}) {
      return track(new THREE.MeshBasicMaterial({ color, ...extra }));
    },
    track,
    dispose() {
      for (const m of all) m.dispose();
      for (const t of Object.values(tex)) t.dispose();
    },
  };
}
