// Materials for the Part 6 set, the wireless room. One material per painted texture, all vertex-coloured (GeoBatch
// tints and bakes occlusion into the vertex colours), so each is a single draw call for the whole static set.
//
// NOTHING here paints light per pixel: every solid surface is a stock MeshLambertMaterial / MeshPhongMaterial and
// answers to the level's torch and the set's own lights (desk lamp, valve glow, arc flash, a low fill). Only what
// gives light is unlit: the valves' filaments, the lamp's bulb, the lit scale and pilot lamps, the signal lamp, the
// violet flicker in the valve window and the arc (MeshBasicMaterial, most of them additive), and the particles.
//
//   makeWirelessMaterials() -> { set, glass, glow, tex, track(m), dispose() }
//     set     key -> material: lino wall paint crackle wood metal atlas bakelite porcelain cloth
//     glass   battery jars, valve envelopes, the spark gap's cover, the clock and meter glasses (transparent Phong)
//     glow    key -> unlit material: valves lamp panel signal window arc  (their colour is driven by WirelessSet)

import * as THREE from 'three';
import { makeCanvasTexture, spriteTexture } from '../../core/textures.js';
import * as CP from '../cabin/paint.js';
import { paintWirelessAtlas, paintCrackle, WATLAS } from './paint.js';

function textures() {
  // the cabin's painters under their own cache keys and sizes: shared with chapters 1 and 2
  const T = (key, w, h, fn, opts) => makeCanvasTexture(`cabin:${key}`, w, h, fn, opts);
  return {
    wood: T('wood', 256, 256, CP.paintWood),
    lino: T('lino', 256, 256, CP.paintLino),
    wall: T('corridorWall', 256, 512, CP.paintCorridorWall),
    cloth: T('cloth', 128, 128, CP.paintCloth),
    metal: T('metal', 128, 128, CP.paintMetal),
    paint: T('paint', 128, 128, CP.paintPaint),
    crackle: makeCanvasTexture('wireless:crackle', 128, 128, paintCrackle),
    atlas: makeCanvasTexture('wireless:atlas', WATLAS.size, WATLAS.size, paintWirelessAtlas, { wrap: 'clamp' }),
    spark: spriteTexture('spark'),
  };
}

export function makeWirelessMaterials() {
  const tex = textures();
  const all = [];
  const track = (m) => (all.push(m), m);
  const lambert = (map, extra = {}) => track(new THREE.MeshLambertMaterial({ map, vertexColors: true, ...extra }));
  const phong = (map, extra = {}) => track(new THREE.MeshPhongMaterial({ map, vertexColors: true, specular: 0x5a4a30, shininess: 48, ...extra }));

  const set = {
    lino: phong(tex.lino, { specular: 0x2a2018, shininess: 30 }),
    wall: lambert(tex.wall),
    paint: lambert(tex.paint),
    crackle: phong(tex.crackle, { specular: 0x3a3a3a, shininess: 22 }),
    wood: phong(tex.wood, { specular: 0x3a2414, shininess: 40 }),
    metal: phong(tex.metal, { specular: 0x9a8050, shininess: 70 }),
    atlas: lambert(tex.atlas, { alphaTest: 0.5, side: THREE.DoubleSide }),
    bakelite: phong(null, { specular: 0x6a6a6a, shininess: 80 }),
    porcelain: phong(null, { specular: 0xffffff, shininess: 110 }),
    cloth: lambert(tex.cloth, { side: THREE.DoubleSide }),
  };
  for (const [k, m] of Object.entries(set)) m.name = `wireless:${k}`;

  const glass = track(
    new THREE.MeshPhongMaterial({ color: 0x9aa8a4, specular: 0xffffff, shininess: 120, transparent: true, opacity: 0.22, depthWrite: false, vertexColors: true }),
  );
  glass.name = 'wireless:glass';

  const basic = (o) => track(new THREE.MeshBasicMaterial({ toneMapped: true, ...o }));
  const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
  const glow = {
    valves: basic({ vertexColors: true, color: 0x000000, ...add }), // filaments and the haze round them (colour = brightness)
    lamp: basic({ vertexColors: true, color: 0x000000 }), // the desk lamp's bulb
    panel: basic({ map: tex.atlas, vertexColors: true, color: 0x000000, ...add }), // lit scale, pilot lamps (atlas)
    signal: basic({ map: tex.atlas, vertexColors: true, color: 0x000000, ...add }), // the receiver's signal lamp
    window: basic({ map: tex.spark, vertexColors: true, color: 0x000000, ...add, fog: false }), // violet flicker
    arc: basic({ map: tex.spark, vertexColors: true, color: 0xffffff, ...add, fog: false, side: THREE.DoubleSide }),
  };
  for (const [k, m] of Object.entries(glow)) m.name = `wireless:glow:${k}`;

  return {
    set,
    glass,
    glow,
    tex,
    track,
    dispose() {
      for (const m of all) m.dispose();
      for (const t of Object.values(tex)) t.dispose();
    },
  };
}
