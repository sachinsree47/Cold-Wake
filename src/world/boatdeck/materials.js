// Materials for the Part 7 set. One material per painted texture, vertex-coloured (GeoBatch tints and bakes the
// occlusion and the weathering into the vertex colours), so each is one draw call for the whole static set. Every
// solid is a stock MeshLambertMaterial / MeshPhongMaterial that answers to the scene's lights: the Seascape's moon
// and fill, the three deck lamps, the rocket's burst and the lantern.
//
//   makeDeckMaterials() -> { set, tex, dispose() }
//     set   deck      wet teak planking (Phong, a specular map for the wet)     plate   white riveted plating
//           hull      the dark hull plating                                     paint   painted steel (vertex tint)
//           wood      varnished teak                                            rope    hemp
//           atlas     lettering, signs, the ensign (alpha-tested)              funnel  the funnel's casing
//           lit       glass with light behind it (windows, portholes, skylight, live lamp glass): emissive, its
//                     intensity is the dynamos' (DeckLights drives it)
//           glass     dark glass that only reflects                            boat    the lifeboat's clinker strakes
//           cloth     blankets, coats, caps (vertex tint)                      skin    faces and hands (vertex tint)
//           lantern   the lanterns' flame glass (emissive, driven by its owner)

import * as THREE from 'three';
import * as P from './paint.js';

export function makeDeckMaterials() {
  const tex = {
    teak: P.teakTexture(),
    wet: P.wetTexture(),
    plate: P.plateTexture(),
    hull: P.hullTexture(),
    wood: P.woodTexture(),
    grime: P.grimeTexture(),
    funnel: P.funnelTexture(),
    clinker: P.clinkerTexture(),
    cloth: P.clothTexture(),
    rope: P.ropeTexture(),
    atlas: P.atlasTexture(),
  };
  const all = [];
  const track = (m) => (all.push(m), m);
  const lambert = (map, extra = {}) => track(new THREE.MeshLambertMaterial({ map, vertexColors: true, ...extra }));
  const phong = (map, extra = {}) => track(new THREE.MeshPhongMaterial({ map, vertexColors: true, specular: 0x30302c, shininess: 30, ...extra }));

  const set = {
    // wet teak: a strong, fairly tight highlight so the moon draws a sheen along the planks
    deck: phong(tex.teak, { specularMap: tex.wet, specular: 0x8a96a8, shininess: 70 }),
    plate: phong(tex.plate, { specular: 0x3a3c40, shininess: 34 }),
    hull: phong(tex.hull, { specular: 0x506070, shininess: 40 }),
    paint: phong(tex.grime, { specular: 0x40444a, shininess: 44 }),
    wood: phong(tex.wood, { specular: 0x4a3a2a, shininess: 48 }),
    rope: lambert(tex.rope),
    atlas: lambert(tex.atlas, { alphaTest: 0.5, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    funnel: phong(tex.funnel, { specular: 0x302020, shininess: 20 }),
    lit: track(new THREE.MeshLambertMaterial({ color: 0x1c140c, map: tex.atlas, emissive: 0xffffff, emissiveMap: tex.atlas, emissiveIntensity: 1.2, vertexColors: true })),
    glass: track(new THREE.MeshPhongMaterial({ color: 0x0c1218, specular: 0x9aaabb, shininess: 110, vertexColors: true })),
    boat: phong(tex.clinker, { specular: 0x505458, shininess: 36 }),
    cloth: lambert(tex.cloth),
    skin: track(new THREE.MeshLambertMaterial({ vertexColors: true })),
    lantern: track(new THREE.MeshLambertMaterial({ color: 0x302010, emissive: 0xffb050, emissiveIntensity: 2.2, vertexColors: true })),
  };
  for (const [k, m] of Object.entries(set)) m.name = `boatdeck:${k}`;

  return {
    set,
    tex,
    track,
    all,
    dispose() {
      for (const m of all) m.dispose();
      for (const t of Object.values(tex)) t.dispose();
    },
  };
}
