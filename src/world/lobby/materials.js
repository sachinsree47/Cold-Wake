// Materials for the Part 3 lift lobby set. One material per painted texture, all vertex-coloured (GeoBatch tints and
// bakes occlusion into the vertex colours), so each is a single draw call for the whole static set.
//
// Unlike the corridor, NOTHING here paints light per pixel: the room is lit by ordinary scene lights only (the
// level's moving, shadow-casting torch, the set's dim emergency lamp and a very low hemisphere fill), so every lit
// material is a stock MeshLambertMaterial / MeshPhongMaterial and answers to any light the level adds.
//
//   makeLobbyMaterials() -> { set, glass, water, glow, globe, tex, track(m), dispose() }
//     set     key -> material: carpet runner wainscot wallpaper ceiling paint cloth metal varnish steel latlas
//     glass   the glazed panels of the exit doors (transparent Phong)     glassCase  the fire-axe case's front
//     rung / rust / rope   plain materials for instanced primitives (the ladder's sound and rotten rungs, the ropes)
//     water   the shaft and stairwell water (dark Phong, a strong highlight for the torch and the red lamp)
//     glow    unlit, additive: the staircase hall's glow beyond the glass and its spill (lobby atlas)
//     globe   unlit: the emergency lamp's globe (its colour follows the lamp)

import * as THREE from 'three';
import { makeCanvasTexture } from '../../core/textures.js';
import * as CP from '../cabin/paint.js';
import { paintSteel } from '../corridor/paint.js';
import { paintLobbyAtlas, paintRust, LATLAS } from './paint.js';

function textures() {
  // the cabin's and the corridor's painters under their own cache keys and sizes: shared with chapters 1 and 2
  const T = (key, w, h, fn, opts) => makeCanvasTexture(`cabin:${key}`, w, h, fn, opts);
  return {
    wood: T('wood', 256, 256, CP.paintWood),
    wainscot: T('wainscot', 256, 512, CP.paintWainscot),
    wallpaper: T('wallpaper', 256, 256, CP.paintWallpaper),
    ceiling: T('ceiling', 256, 256, CP.paintCeiling),
    carpet: T('carpet', 256, 256, CP.paintCarpet),
    runner: T('runner', 256, 128, CP.paintRunner),
    cloth: T('cloth', 128, 128, CP.paintCloth),
    metal: T('metal', 128, 128, CP.paintMetal),
    paint: T('paint', 128, 128, CP.paintPaint),
    steel: makeCanvasTexture('corridor:steel', 512, 512, paintSteel),
    latlas: makeCanvasTexture('lobby:atlas', LATLAS.size, LATLAS.size, paintLobbyAtlas, { wrap: 'clamp' }),
    rust: makeCanvasTexture('lobby:rust', 128, 128, paintRust),
  };
}

export function makeLobbyMaterials() {
  const tex = textures();
  tex.rust.center.set(0.5, 0.5);
  tex.rust.rotation = Math.PI / 2; // painted with x along the rung; a rung's uv runs v along it
  const all = [];
  const track = (m) => (all.push(m), m);
  const lambert = (map, extra = {}) => track(new THREE.MeshLambertMaterial({ map, vertexColors: true, ...extra }));
  const phong = (map, extra = {}) => track(new THREE.MeshPhongMaterial({ map, vertexColors: true, specular: 0x5a4a30, shininess: 48, ...extra }));

  const set = {
    carpet: lambert(tex.carpet),
    runner: lambert(tex.runner),
    wainscot: phong(tex.wainscot, { specular: 0x2a1a10, shininess: 26 }),
    wallpaper: lambert(tex.wallpaper),
    ceiling: lambert(tex.ceiling),
    paint: lambert(tex.paint),
    cloth: lambert(tex.cloth),
    metal: phong(tex.metal, { specular: 0x8a7040, shininess: 60 }),
    varnish: phong(tex.wood, { specular: 0x2a1a10, shininess: 30 }),
    steel: lambert(tex.steel),
    latlas: lambert(tex.latlas, { alphaTest: 0.5, side: THREE.DoubleSide }),
  };
  for (const [k, m] of Object.entries(set)) m.name = `lobby:${k}`;

  // plain (not vertex-coloured) materials for instanced primitives: the ladder's rungs, the rotten ones, the ropes
  const rung = track(new THREE.MeshPhongMaterial({ map: tex.metal, color: 0x7a7a74, specular: 0x6a6a60, shininess: 50 }));
  rung.name = 'lobby:rung';
  const rust = track(new THREE.MeshLambertMaterial({ map: tex.rust, color: 0xc8b8a8 }));
  rust.name = 'lobby:rust';
  // a rotten rung looks like sound dark steel in the dark (the red lamps, the fill) and shows its rust only in a
  // real light: below a threshold of light falling on it, it is drawn as plain steel
  rust.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_fragment>', 'vec4 rMap = texture2D( map, vMapUv );')
      .replace(
        '#include <opaque_fragment>',
        `vec3 rIrr = outgoingLight / max(diffuseColor.rgb, vec3(0.05));
         float rK = smoothstep(0.35, 1.2, dot(rIrr, vec3(0.3, 0.59, 0.11)));
         outgoingLight = mix(outgoingLight * 0.42, outgoingLight * rMap.rgb * 1.25, rK);
         #include <opaque_fragment>`,
      );
  };  rust.customProgramCacheKey = () => 'lobby-rust';
  const rope = track(new THREE.MeshPhongMaterial({ color: 0x5a5a54, specular: 0x9a9a90, shininess: 40 }));
  rope.name = 'lobby:rope';
  const glassCase = track(new THREE.MeshPhongMaterial({ color: 0x9aa6a2, specular: 0xffffff, shininess: 140, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
  glassCase.name = 'lobby:caseGlass';

  const glass = track(
    new THREE.MeshPhongMaterial({ color: 0x8a7a5a, specular: 0xffffff, shininess: 110, transparent: true, opacity: 0.28, depthWrite: false }),
  );
  glass.name = 'lobby:glass';
  const water = track(
    new THREE.MeshPhongMaterial({ color: 0x0e2224, emissive: 0x120504, specular: 0xc09080, shininess: 70, transparent: true, opacity: 0.9 }),
  );
  water.name = 'lobby:water';
  const glow = track(
    new THREE.MeshBasicMaterial({ map: tex.latlas, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  );
  glow.name = 'lobby:glow';
  const globe = track(new THREE.MeshBasicMaterial({ color: 0x000000 }));
  globe.name = 'lobby:lampGlobe';

  return {
    set,
    glass,
    glassCase,
    rung,
    rust,
    rope,
    water,
    glow,
    globe,
    tex,
    track,
    dispose() {
      for (const m of all) m.dispose();
      for (const t of Object.values(tex)) t.dispose();
    },
  };
}
