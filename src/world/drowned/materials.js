// Materials for the Part 5 set. One material per painted texture, vertex-coloured (GeoBatch tints and bakes the
// occlusion into the vertex colours), so each is a single draw call for the whole static set. Every solid is a stock
// MeshLambertMaterial / MeshPhongMaterial that answers to ordinary scene lights (the passage lamps, the green emergency
// lamps, the cable's sparks, the level's torch).
//
// THE WET: each solid carries a small injection (injectWet) that darkens it and makes it glossy where the sea stands
// against it or has just been: under the surface (seaAt in layout.js), a lapping
// wet line a few centimetres above it, and on the floor a wet film a little way back from the edge, so the edge of the
// water creeps up a linoleum that is already dark with it.
//
//   makeDrownedMaterials() -> { set, tex, world, track(m), dispose() }
//     set    key -> material:
//            lino     linoleum floor           runner   the carpet runner        wainscot mahogany dado
//            wall     cream panels             ceiling  white deck head boards   wood     mahogany, teak (tint)
//            brass    brass, nickel (tint)     steel    painted bulkhead plate   paint    painted metal, pipes (tint)
//            chrome   stainless and tin        tiles    galley tiles (tint)      cloth    fabric (tint)
//            atlas    signs, plates, labels (alpha-tested)                       glass    glazing (transparent)
//            glow     unlit additive from the atlas (the lay-light, light under the door, the room through the door)
//     world  uniforms shared by every injection: uLine (the waterline), uTime

import * as THREE from 'three';
import { makeCanvasTexture } from '../../core/textures.js';
import * as CP from '../cabin/paint.js';
import * as GP from '../galley/paint.js';
import { DATLAS, paintDrownedAtlas } from './paint.js';
import { TAN } from './layout.js';
import { DROWNED } from '../../config.js';

const f = (v) => v.toFixed(5);

/** The wet: darker and glossier under the sea, at the lapping line, and on the floor just behind the edge. */
export function injectWet(m, world, opts = {}) {
  const floor = opts.floor ? 1 : 0;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    if (prev) prev(shader, r);
    shader.uniforms.uLine = world.uLine;
    shader.uniforms.uTime = world.uTime;
    shader.vertexShader = 'varying vec3 vDLoc;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vDLoc = position;');
    shader.fragmentShader =
      'uniform float uLine;\nuniform float uTime;\nvarying vec3 vDLoc;\nfloat dWet;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
          {
            float lvl = (vDLoc.x - uLine) * ${f(TAN)};
            float lap = 0.035 + 0.025 * sin(vDLoc.x * 3.1 + vDLoc.z * 2.0 + uTime * 1.7) * sin(vDLoc.x * 1.3 - uTime * 0.9);
            dWet = 1.0 - smoothstep(lvl + lap, lvl + lap + 0.07, vDLoc.y);
            ${floor ? `// the film on the floor behind the edge, broken into tongues
            float tongue = sin(vDLoc.z * 5.3 + 1.7) * 0.18 + sin(vDLoc.z * 13.0 + vDLoc.x * 2.0) * 0.07;
            float film = smoothstep(uLine - 0.95, uLine - 0.1, vDLoc.x + tongue);
            dWet = max(dWet, film * step(vDLoc.y, 0.02));` : ''}
            diffuseColor.rgb *= mix(1.0, ${opts.dark ?? 0.5}, dWet);
          }`,
        )
        .replace('#include <specularmap_fragment>', '#include <specularmap_fragment>\n specularStrength *= 1.0 + dWet * 2.5;');
  };
  const key = `drowned-wet-${floor}-${opts.dark ?? 0.5}`;
  const prevKey = m.customProgramCacheKey?.bind(m);
  m.customProgramCacheKey = () => key + (prevKey ? prevKey() : '');
  return m;
}

function textures() {
  const C = (key, w, h, fn, opts) => makeCanvasTexture(`cabin:${key}`, w, h, fn, opts);
  return {
    wood: C('wood', 256, 256, CP.paintWood),
    wainscot: C('wainscot', 256, 512, CP.paintWainscot),
    ceiling: C('ceiling', 256, 256, CP.paintCeiling),
    lino: C('lino', 256, 256, CP.paintLino),
    runner: C('runner', 256, 128, CP.paintRunner),
    metal: C('metal', 128, 128, CP.paintMetal),
    paint: C('paint', 128, 128, CP.paintPaint),
    cloth: C('cloth', 128, 128, CP.paintCloth),
    wall: makeCanvasTexture('galley:wall', 256, 256, GP.paintPassageWall),
    steel: makeCanvasTexture('galley:bulkhead', 256, 256, GP.paintBulkhead),
    tiles: makeCanvasTexture('galley:tiles', 256, 256, GP.paintTiles),
    atlas: makeCanvasTexture('drowned:atlas', DATLAS.w, DATLAS.h, paintDrownedAtlas, { wrap: 'clamp' }),
  };
}

export function makeDrownedMaterials() {
  const tex = textures();
  const world = { uLine: { value: DROWNED.waterline }, uTime: { value: 0 } };
  const all = [];
  const track = (m) => {
    all.push(m);
    return m;
  };
  const lambert = (map, extra = {}) => track(new THREE.MeshLambertMaterial({ map, vertexColors: true, ...extra }));
  const phong = (map, extra = {}) => track(new THREE.MeshPhongMaterial({ map, vertexColors: true, specular: 0x3a2a18, shininess: 40, ...extra }));

  const set = {
    lino: injectWet(phong(tex.lino, { specular: 0x2a2018, shininess: 60 }), world, { floor: true, dark: 0.42 }),
    runner: injectWet(lambert(tex.runner), world, { floor: true, dark: 0.45 }),
    wainscot: injectWet(phong(tex.wainscot, { specular: 0x3a2414, shininess: 46 }), world),
    wall: injectWet(lambert(tex.wall), world, { dark: 0.55 }),
    ceiling: lambert(tex.ceiling),
    wood: injectWet(phong(tex.wood, { specular: 0x3a2414, shininess: 40 }), world),
    brass: phong(tex.metal, { specular: 0xb09050, shininess: 70 }),
    steel: injectWet(lambert(tex.steel), world, { dark: 0.6 }),
    paint: injectWet(phong(tex.paint, { specular: 0x2a2a28, shininess: 30 }), world, { dark: 0.6 }),
    chrome: phong(tex.metal, { specular: 0x9a9a98, shininess: 90 }),
    tiles: injectWet(phong(tex.tiles, { specular: 0x6a6a60, shininess: 60 }), world, { dark: 0.6 }),
    cloth: lambert(tex.cloth),
    atlas: lambert(tex.atlas, { alphaTest: 0.5, side: THREE.DoubleSide }),
    glass: track(new THREE.MeshPhongMaterial({ color: 0x8aa0a0, specular: 0xffffff, shininess: 120, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })),
    glow: track(new THREE.MeshBasicMaterial({ map: tex.atlas, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })),
  };
  set.glass.forceSinglePass = true;
  for (const [k, m] of Object.entries(set)) m.name = `drowned:${k}`;

  return {
    set,
    tex,
    world,
    track,
    dispose() {
      for (const m of all) m.dispose();
      for (const t of Object.values(tex)) t.dispose();
    },
  };
}
