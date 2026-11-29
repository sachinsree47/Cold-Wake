// Materials for the cabin set. One material per painted texture, all vertex-coloured: GeoBatch tints and
// bakes occlusion into the vertex colours, so each material is a single draw call for the whole set.
//
// Two small shader injections (onBeforeCompile on stock Lambert / Phong materials):
//   * bake  (corridor materials): a per-pixel "painted light" from the two corridor lamps that only the corridor
//            receives, so the passage can be lit warmly without the lamps leaking through the cabin walls.
//   * bow   (door materials): pushes the leaf's vertices outward in a sine dome - the door bowing under a shoulder.

import * as THREE from 'three';
import { makeCanvasTexture } from '../../core/textures.js';
import * as P from './paint.js';

/** Painted textures (cached and shared by key). */
function textures() {
  const T = (key, w, h, fn, opts) => makeCanvasTexture(`cabin:${key}`, w, h, fn, opts);
  return {
    wood: T('wood', 256, 256, P.paintWood),
    wainscot: T('wainscot', 256, 512, P.paintWainscot),
    wallpaper: T('wallpaper', 256, 256, P.paintWallpaper),
    ceiling: T('ceiling', 256, 256, P.paintCeiling),
    hull: T('hull', 512, 512, P.paintHullPlate),
    carpet: T('carpet', 256, 256, P.paintCarpet),
    runner: T('runner', 256, 128, P.paintRunner),
    lino: T('lino', 256, 256, P.paintLino),
    corridorWall: T('corridorWall', 256, 512, P.paintCorridorWall),
    cloth: T('cloth', 128, 128, P.paintCloth),
    metal: T('metal', 128, 128, P.paintMetal),
    paint: T('paint', 128, 128, P.paintPaint),
    mirror: T('mirror', 128, 256, P.paintMirror, { wrap: 'clamp' }),
    door: T('door', P.DOOR_SHEET.w, P.DOOR_SHEET.h, P.paintDoorSheet, { wrap: 'clamp' }),
    atlas: T('atlas', P.ATLAS.size, P.ATLAS.size, P.paintAtlas, { wrap: 'clamp' }),
  };
}

// ------------------------------------------------------------------------------------------ injections

const BAKE_VERT_HEAD = 'varying vec3 vBakePos;\nvarying vec3 vBakeN;\n';
const BAKE_FRAG_HEAD = `
varying vec3 vBakePos;
varying vec3 vBakeN;
uniform vec4 uLampA;
uniform vec4 uLampB;
uniform vec3 uBakeTint;
uniform float uBakeAmb;
float cwLamp(vec4 L, vec3 n) {
  vec3 d = L.xyz - vBakePos;
  float dist = length(d);
  float ndl = 0.3 + 0.7 * max(dot(n, d / max(dist, 1e-3)), 0.0);
  return L.w * ndl / (1.0 + 2.5 * dist * dist) * smoothstep(5.5, 0.0, dist);
}
`;

/** Gives a corridor material the painted lamp light. `u` is the shared uniform block from makeBakeUniforms(). */
function addBake(mat, u) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = BAKE_VERT_HEAD + shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      '#include <worldpos_vertex>\n vBakePos = transformed; vBakeN = objectNormal;',
    );
    shader.fragmentShader = BAKE_FRAG_HEAD + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       vec3 bn = normalize(vBakeN);
       totalEmissiveRadiance += diffuseColor.rgb * uBakeTint * (uBakeAmb + cwLamp(uLampA, bn) + cwLamp(uLampB, bn));`,
    );
  };
  mat.customProgramCacheKey = () => 'cabin-bake';
  return mat;
}

export function makeBakeUniforms() {
  return {
    uLampA: { value: new THREE.Vector4(0, 0, 0, 0) },
    uLampB: { value: new THREE.Vector4(0, 0, 0, 0) },
    uBakeTint: { value: new THREE.Color(1.0, 0.8, 0.55) },
    uBakeAmb: { value: 0.05 },
  };
}

/** Door bow: the leaf (pivot-local x 0..width, y 0..height) bulges toward -Z by uBow metres at its centre. */
function addBow(mat, u, width, height) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = 'uniform float uBow;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       transformed.z -= uBow * sin(3.14159 * clamp(transformed.x / ${width.toFixed(3)}, 0.0, 1.0))
                             * sin(3.14159 * clamp(transformed.y / ${height.toFixed(3)}, 0.0, 1.0));`,
    );
  };
  mat.customProgramCacheKey = () => 'cabin-bow';
  return mat;
}

// ------------------------------------------------------------------------------------------ the set

/**
 * Builds every material the set uses. Returned object:
 *   room   key -> material for cabin batches (wood, wainscot, wallpaper, ceiling, hull, carpet, runner, cloth,
 *          metal, paint, atlas, mirror, glass, door)
 *   hall   key -> material for corridor batches (same keys, with the painted lamp light)
 *   ceil   key -> material for the cabin ceiling batch (painted glow of the pendant lamp)
 *   door   key -> material for the door leaf (door, atlas, metal, wood) with the bow
 *   bake, bow   the shared uniform blocks
 *   glow(color) -> new MeshBasicMaterial for a light fitting (tracked for dispose)
 *   dispose()
 */
export function makeMaterials(doorSize) {
  const tex = textures();
  const all = [];
  const track = (m) => (all.push(m), m);

  const lambert = (map, extra = {}) => track(new THREE.MeshLambertMaterial({ map, vertexColors: true, ...extra }));
  const phong = (map, extra = {}) =>
    track(new THREE.MeshPhongMaterial({ map, vertexColors: true, specular: 0x5a4a30, shininess: 48, ...extra }));

  const base = () => ({
    wood: lambert(tex.wood),
    wainscot: lambert(tex.wainscot),
    wallpaper: lambert(tex.wallpaper),
    ceiling: lambert(tex.ceiling),
    hull: lambert(tex.hull),
    carpet: lambert(tex.carpet),
    runner: lambert(tex.runner),
    lino: lambert(tex.lino),
    corridorWall: lambert(tex.corridorWall),
    cloth: lambert(tex.cloth),
    paint: lambert(tex.paint),
    atlas: lambert(tex.atlas, { alphaTest: 0.5 }),
    door: lambert(tex.door),
    metal: phong(tex.metal),
    varnish: phong(tex.wood, { specular: 0x2a1a10, shininess: 30 }),
    mirror: phong(tex.mirror, { specular: 0xffffff, shininess: 110 }),
  });

  const room = base();
  room.glass = track(
    new THREE.MeshPhongMaterial({
      color: 0x9fb4c4,
      specular: 0xffffff,
      shininess: 120,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  );
  room.glass.name = 'cabin:glass';

  const bake = makeBakeUniforms();
  const hall = base();
  for (const m of Object.values(hall)) addBake(m, bake);
  // the cabin ceiling gets the pendant's glow the same way (the real lamp is a downward spot)
  const ceilBake = makeBakeUniforms();
  ceilBake.uBakeAmb.value = 0;
  const ceil = base();
  for (const m of Object.values(ceil)) addBake(m, ceilBake);

  const bow = { uBow: { value: 0 } };
  const door = {
    door: addBow(lambert(tex.door), bow, doorSize.width, doorSize.height),
    atlas: addBow(lambert(tex.atlas, { alphaTest: 0.5 }), bow, doorSize.width, doorSize.height),
    metal: addBow(phong(tex.metal), bow, doorSize.width, doorSize.height),
    wood: addBow(lambert(tex.wood), bow, doorSize.width, doorSize.height),
  };

  return {
    room,
    hall,
    ceil,
    door,
    bake,
    ceilBake,
    bow,
    tex,
    glow(color) {
      return track(new THREE.MeshBasicMaterial({ color, vertexColors: false }));
    },
    track,
    dispose() {
      for (const m of all) m.dispose();
      for (const t of Object.values(tex)) t.dispose();
    },
  };
}
