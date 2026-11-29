// Materials for the Part 5 set. One material per painted texture, all vertex-coloured (GeoBatch tints and bakes the
// occlusion, the soot and the scorching into the vertex colours), so each is a single draw call for the whole static
// set. Every solid is a stock MeshLambertMaterial / MeshPhongMaterial that answers to ordinary scene lights (the fire's
// flickering lights, the two lamps, the level's torch); each carries the smoke-field injection (smokeField.js).
//
//   makeGalleyMaterials(smokeUniforms) -> { set, tex, track(m), dispose() }
//     set    key -> material:
//            lino     the linoleum floor          runner   the carpet runner on it     wainscot the mahogany dado
//            wall     cream panelling over it      ceiling  white boards                wood     mahogany trim
//            brass    brass, copper, nickel (tint) paint    painted metal and pipes (tint), crockery
//            steel    the bulkhead's painted plate tiles    the galley's tiled walls    iron     ranges, cast iron
//            atlas    signs, stencils, boards (alpha-tested)    decal   soot and scorch (soft, transparent)
//            char     the burnt wreckage: char texture, embers glowing in its cracks (emissiveIntensity is driven)
//            glass    glazing (transparent Phong)  glow     unlit additive (the light seen through the stair doors'
//                                                            glass and the transom, spills of lamplight)
//            hose     the canvas hose          red      the reel, the valve wheel, the bucket (red paint)

import * as THREE from 'three';
import { makeCanvasTexture } from '../../core/textures.js';
import * as CP from '../cabin/paint.js';
import * as GP from './paint.js';
import { injectSmoke } from './smokeField.js';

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
    wall: makeCanvasTexture('galley:wall', 256, 256, GP.paintPassageWall),
    steel: makeCanvasTexture('galley:bulkhead', 256, 256, GP.paintBulkhead),
    tiles: makeCanvasTexture('galley:tiles', 256, 256, GP.paintTiles),
    char: makeCanvasTexture('galley:char', 256, 256, GP.paintChar),
    embers: makeCanvasTexture('galley:embers', 256, 256, GP.paintEmbers),
    hose: makeCanvasTexture('galley:hose', 128, 32, GP.paintHose),
    atlas: makeCanvasTexture('galley:atlas', GP.GATLAS.size, GP.GATLAS.size, GP.paintGalleyAtlas, { wrap: 'clamp' }),
  };
}

export function makeGalleyMaterials(smokeU) {
  const tex = textures();
  const all = [];
  const track = (m, mode = 'mix') => {
    all.push(m);
    if (smokeU && mode) injectSmoke(m, smokeU, mode);
    return m;
  };
  const lambert = (map, extra = {}, mode) => track(new THREE.MeshLambertMaterial({ map, vertexColors: true, ...extra }), mode);
  const phong = (map, extra = {}, mode) => track(new THREE.MeshPhongMaterial({ map, vertexColors: true, specular: 0x3a2a18, shininess: 40, ...extra }), mode);

  const set = {
    lino: phong(tex.lino, { specular: 0x2a2018, shininess: 34 }),
    runner: lambert(tex.runner),
    wainscot: phong(tex.wainscot, { specular: 0x2a1a10, shininess: 28 }),
    wall: lambert(tex.wall),
    ceiling: lambert(tex.ceiling),
    wood: phong(tex.wood, { specular: 0x2a1a10, shininess: 32 }),
    brass: phong(tex.metal, { specular: 0xa08040, shininess: 64 }),
    paint: phong(tex.paint, { specular: 0x2a2a28, shininess: 30 }),
    steel: lambert(tex.steel),
    tiles: phong(tex.tiles, { specular: 0x6a6a60, shininess: 60 }),
    iron: phong(tex.metal, { specular: 0x30302c, shininess: 26 }),
    atlas: lambert(tex.atlas, { alphaTest: 0.5, side: THREE.DoubleSide }),
    decal: lambert(tex.atlas, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    char: lambert(tex.char, { emissive: 0xffffff, emissiveMap: tex.embers, emissiveIntensity: 1 }),
    glass: track(new THREE.MeshPhongMaterial({ color: 0x6a5a40, specular: 0xffffff, shininess: 110, transparent: true, opacity: 0.3, depthWrite: false })),
    glow: track(new THREE.MeshBasicMaterial({ map: tex.atlas, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 'add'),
    hose: lambert(tex.hose),
    red: phong(tex.paint, { specular: 0x5a3020, shininess: 46 }),
  };
  for (const [k, m] of Object.entries(set)) m.name = `galley:${k}`;

  return {
    set,
    tex,
    track,
    dispose() {
      for (const m of all) m.dispose();
      for (const t of Object.values(tex)) t.dispose();
    },
  };
}
