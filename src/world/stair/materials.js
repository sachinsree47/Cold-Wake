// Materials for the Part 4 grand staircase set. One material per painted texture, all vertex-coloured (GeoBatch
// tints and bakes occlusion into the vertex colours), so each is a single draw call for the whole static set. All
// are stock Lambert / Phong materials: they answer every ordinary scene light (the chandeliers, the boy's torch).
//
//   makeStairMaterials() -> { set, tex, track(m), bulb(), dispose() }
//     set    key -> material:
//            wood     polished mahogany / oak (treads, rails, trim, furniture)       panel    the wall panelling
//            floor    the marble hall floor        runner   the stair carpet         ceiling  the coffered ceiling
//            brass    brass and gilt (nosings, mouldings, the bronze figure, frames: tint through vertex colour)
//            atlas    one-off detail (clock, paintings, boards, doors, swatches; alpha-tested)
//            iron     the balustrade ironwork and palm fronds (atlas, alpha-tested, both sides)
//            glass    the dome: leaded glass lit from behind by the night (emissive map; the vista's rocket flashes it)
//            frame    the chandeliers' gilt frames and crystal (shiny, shared by both chandeliers), fallen glass
//            lobby    the flooded lift lobby beyond the burst doors: UNLIT (MeshBasic), its red lamp baked in
//     bulb() a new Lambert material with an emissive colour for one chandelier's lamps (tracked for dispose)

import * as THREE from 'three';
import { makeCanvasTexture } from '../../core/textures.js';
import * as CP from '../cabin/paint.js';
import * as SP from './paint.js';

function textures() {
  return {
    // the cabin's painters under the cabin's cache keys and sizes (shared with chapter 1 and 2)
    wood: makeCanvasTexture('cabin:wood', 256, 256, CP.paintWood),
    metal: makeCanvasTexture('cabin:metal', 128, 128, CP.paintMetal),
    panel: makeCanvasTexture('stair:panel', 256, 512, SP.paintPanel),
    floor: makeCanvasTexture('stair:floor', 512, 512, SP.paintFloor),
    ceiling: makeCanvasTexture('stair:ceiling', 256, 256, SP.paintCeiling),
    runner: makeCanvasTexture('stair:runner', 256, 256, SP.paintRunner),
    dome: makeCanvasTexture('stair:dome', 512, 512, SP.paintDome),
    atlas: makeCanvasTexture('stair:atlas', SP.SATLAS.size, SP.SATLAS.size, SP.paintStairAtlas, { wrap: 'clamp' }),
  };
}

export function makeStairMaterials() {
  const tex = textures();
  const all = [];
  const track = (m) => (all.push(m), m);
  const lambert = (map, extra = {}) => track(new THREE.MeshLambertMaterial({ map, vertexColors: true, ...extra }));
  const phong = (map, extra = {}) => track(new THREE.MeshPhongMaterial({ map, vertexColors: true, specular: 0x3a2a18, shininess: 40, ...extra }));

  const set = {
    wood: phong(tex.wood, { specular: 0x40301c, shininess: 46 }),
    panel: phong(tex.panel, { specular: 0x2a1c10, shininess: 30 }),
    floor: phong(tex.floor, { specular: 0x6a6050, shininess: 70 }),
    runner: lambert(tex.runner),
    ceiling: lambert(tex.ceiling),
    brass: phong(tex.metal, { specular: 0xb08840, shininess: 60 }),
    atlas: lambert(tex.atlas, { alphaTest: 0.5 }),
    iron: lambert(tex.atlas, { alphaTest: 0.5, side: THREE.DoubleSide }),
    glass: lambert(tex.dome, { emissive: 0xffffff, emissiveMap: tex.dome, emissiveIntensity: 0.55, side: THREE.DoubleSide }),
    frame: phong(tex.metal, { specular: 0xffe0a0, shininess: 90 }),
    lobby: track(new THREE.MeshBasicMaterial({ map: tex.panel, vertexColors: true })),
  };
  for (const [k, m] of Object.entries(set)) m.name = `stair:${k}`;

  return {
    set,
    tex,
    track,
    /** One chandelier's lamps: white glass, glowing by its emissive colour (set per frame). */
    bulb() {
      const m = track(new THREE.MeshLambertMaterial({ color: 0xfff2d8, emissive: 0x000000 }));
      m.name = 'stair:bulb';
      return m;
    },
    dispose() {
      for (const m of all) m.dispose();
      for (const t of Object.values(tex)) t.dispose();
    },
  };
}
