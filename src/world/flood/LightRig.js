// LightRig - the lamps the flood is lit by (the surface uses its own shaders, so it does not read scene lights).
//
// key      described by the level in ROOM-LOCAL coordinates with FloodWater.setLight({ position, color, intensity,
//          ambient }): the ceiling lamp by default, dimmed with the electric light, swapped for the red emergency
//          lamp later. intensity 1 = the cabin's normal ceiling lamp.
// bedside  the room's second, fixed lamp if its layout has one (the cabin's silk-shaded lamp on the nightstand, a
//          warm glow on the same circuit; the corridor has none and this stays dark). setLight({ bedside })
//          sets its power 0..1; left unset (null) it follows the key's intensity while the key keeps its default
//          warm colour, and goes dark once the key is switched to another colour (the emergency lamp means the
//          mains are off).
// Each frame the rig turns that into world- and room-space shader uniforms and into `tint`, the colour that unlit
// effects (droplets, foam, mist, bubbles) are multiplied by so they dim and redden with the room.

import * as THREE from 'three';
import { PALETTE } from '../../config.js';

const BASE_AMBIENT = 0.22; // share of the key light that reaches the water indirectly
const FLOOR_AMBIENT = new THREE.Color(0.012, 0.02, 0.024); // never pitch black
const WATER_WHITE = new THREE.Color(0.72, 0.88, 0.86); // spray and foam lean cool whatever the lamp
const BEDSIDE_COLOR = new THREE.Color(0xffb468);
const BEDSIDE_GAIN = 0.55; // the shaded table lamp next to the ceiling lamp
/** Where a layout with no second lamp parks it: far under the floor, and it is never lit. */
const NO_LAMP = new THREE.Vector3(0, -50, 0);

export class LightRig {
  /** layout: the room (layout.js): its `lamp` is the key's first position, its `bedside` the second lamp or null. */
  constructor(layout = null) {
    const a = layout?.lamp || { x: 0, y: 2.3, z: 0 };
    this.localPosition = new THREE.Vector3(a.x, a.y, a.z);
    const b = layout?.bedside || null;
    this.hasBedside = !!b;
    this.bedsideLocal = b ? new THREE.Vector3(b.x, b.y, b.z) : NO_LAMP.clone();
    this.color = new THREE.Color(PALETTE.lampWarm);
    this.intensity = 1;
    this.ambient = BASE_AMBIENT;
    this.bedside = null;
    this._defaultColor = true;

    /** Uniform values (linear colour premultiplied by intensity). */
    this.worldPosition = new THREE.Vector3();
    this.radiance = new THREE.Color();
    this.ambientColor = new THREE.Color();
    this.bedsideWorld = new THREE.Vector3();
    this.bedsideRadiance = new THREE.Color();
    /** Colour for unlit particles and streams. */
    this.tint = new THREE.Color();
  }

  /** Missing fields keep their previous value; bedside: null returns it to following the key. */
  set({ position, color, intensity, ambient, bedside } = {}) {
    if (position) this.localPosition.copy(position);
    if (color !== undefined && color !== null) {
      this.color.set(color);
      this._defaultColor = this.color.getHex() === PALETTE.lampWarm;
    }
    if (Number.isFinite(intensity)) this.intensity = Math.max(0, intensity);
    if (Number.isFinite(ambient)) this.ambient = Math.max(0, ambient);
    if (bedside === null || Number.isFinite(bedside)) this.bedside = bedside === null ? null : Math.max(0, bedside);
  }

  update(roomMatrix) {
    this.worldPosition.copy(this.localPosition).applyMatrix4(roomMatrix);
    this.bedsideWorld.copy(this.bedsideLocal).applyMatrix4(roomMatrix);
    // soft-compress large values so a three.js candela figure passed by mistake cannot white out the water
    const i = this.intensity <= 1.5 ? this.intensity : 1.5 + Math.log2(this.intensity / 1.5) * 0.5;
    this.radiance.copy(this.color).multiplyScalar(i * 1.6);
    const b = !this.hasBedside ? 0 : (this.bedside ?? (this._defaultColor ? Math.min(1.2, i) : 0));
    this.bedsideRadiance.copy(BEDSIDE_COLOR).multiplyScalar(b * BEDSIDE_GAIN);
    this.ambientColor.copy(this.color).multiplyScalar(i * this.ambient).add(FLOOR_AMBIENT);
    this.tint.copy(this.color).lerp(WATER_WHITE, 0.4).multiplyScalar(0.25 + 0.75 * Math.min(1.2, i)).add(FLOOR_AMBIENT);
  }
}
