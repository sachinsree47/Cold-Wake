// Materials of the open-sea set: stock lit materials (wet surfaces a little glossy, so the moon finds them), plus
// the additive glow of the lamps. Textures come from paint.js (cached by key: dispose() frees their GPU copies).

import * as THREE from 'three';
import { spriteTexture } from '../../core/textures.js';
import { planksTexture, teakTexture, grimeTexture, flagTexture, atlasTexture } from './paint.js';

export class OpenSeaMaterials {
  constructor() {
    /** the poop's planking: world-mapped, 4 m along the strakes per tile */
    this.deck = new THREE.MeshStandardMaterial({ name: 'opensea:deck', map: planksTexture(), roughness: 0.62, metalness: 0 });
    /** varnished teak (cap rail, ensign staff, bitts' chocks), vertex-tinted */
    this.teak = new THREE.MeshStandardMaterial({ name: 'opensea:teak', map: teakTexture(), vertexColors: true, roughness: 0.42, metalness: 0 });
    /** paintwork: white stanchions, red and white lifebuoy, black iron, all tinted through vertex colours */
    this.paint = new THREE.MeshStandardMaterial({ name: 'opensea:paint', map: grimeTexture(), vertexColors: true, roughness: 0.55, metalness: 0.05 });
    /** the raised gilt letters on the counter */
    this.gilt = new THREE.MeshStandardMaterial({ name: 'opensea:gilt', color: 0xc8a04e, roughness: 0.34, metalness: 0.75, emissive: 0x140e04 });
    /** the ensign */
    this.flag = new THREE.MeshStandardMaterial({ name: 'opensea:ensign', map: flagTexture(), roughness: 0.85, side: THREE.DoubleSide });
    /** wreckage, boats, people: one atlas, vertex-tinted, wet */
    this.atlas = new THREE.MeshStandardMaterial({ name: 'opensea:atlas', map: atlasTexture(), vertexColors: true, roughness: 0.58, metalness: 0, side: THREE.DoubleSide });
    /** lamp glows (stern lamp, the lantern): additive sprites */
    this.glow = new THREE.SpriteMaterial({ name: 'opensea:glow', map: spriteTexture('flare'), color: 0xffd9a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: true });
    this.list = [this.deck, this.teak, this.paint, this.gilt, this.flag, this.atlas, this.glow];
  }

  dispose() {
    const tex = new Set();
    for (const m of this.list) {
      if (m.map) tex.add(m.map);
      m.dispose();
    }
    for (const t of tex) if (!t.name?.startsWith('sprite:')) t.dispose();
  }
}
