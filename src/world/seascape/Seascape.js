// =====================================================================================================
// Seascape - the night ocean, sky, moon, stars, sea fog and exterior lighting. Also the iceberg.
//
// What is built (files in this folder):
//   waves.js     the wave model: six directional trochoid-ish waves (104 m swell down to 5 m chop), evaluated
//                identically on the CPU (getHeightAt) and in GLSL
//   Ocean.js     one nested-grid water mesh (0.6 m cells under the camera, doubling per ring, flat apron to 8 km)
//                that is re-centred on the camera in whole grid steps; per-pixel analytic normals, painted ripple
//                layers, Fresnel sky reflection, a moon-glitter road and FogExp2 fading into the sky's horizon colour
//   Sky.js       a far-plane gradient dome (zenith -> fog-coloured horizon, moon halo, Milky Way, low cloud streaks,
//                a textured gibbous moon) plus ~4000 crisp point stars
//   Iceberg.js   the berg (merged faceted lumps with an off-centre peak, shoulder, shelf, overhang and a wave-cut
//                notch), its waterline skirt (turquoise underwater mass + foam/slush riding the swell), growlers,
//                and createIceChunk
//   paint.js     canvas painters: ripples, sky noise, moon, ice, foam
//
// World frame for exterior scenes: mean sea level is y = 0. The ship floats with its waterline at y = 0.
//
// CONTRACT
//   new Seascape(game, opts?)         opts: { seed = 1 }
//   group: THREE.Group                ocean surface, sky dome, stars, moon, horizon haze and the scene's lights
//   moonDir: THREE.Vector3            unit vector pointing from the scene toward the moon (for placing glints / shots)
//   attach(scene)                     scene.add(group) and set scene.fog + scene.background for the night sea
//   time: number                      the internal wave clock (seconds)
//   getHeightAt(x, z, time = this.time) -> number   wave height (world y) at world (x, z); must match what is rendered
//                                     closely enough to float objects on it
//   setFog({ density?, color? })      thicken / thin the sea fog (the iceberg looms out of a fog bank)
//   setWaveScale(k)                   0 = glassy .. 1 = normal swell
//   update(dt, camera)                advance the waves; keep the ocean patch and sky centred on the camera
//   dispose()
//
//   new Iceberg(opts?)                opts: { seed = 7, height = 26, radius = 34 }  (metres above the water / at the waterline)
//   group: THREE.Group                origin at the waterline centre; includes the pale underwater mass and waterline foam
//   height, radius: number
//   update(dt, time)
//   dispose()
//
//   createIceChunk(size = 1, seed = 1) -> THREE.Mesh    a single jagged lump of ice (debris that falls on the deck / floats)
//
// ADDITIONS
//   sea.moonLight: DirectionalLight   cool moonlight from moonDir (target at the world origin; castShadow is off)
//   sea.ambient: HemisphereLight      dark blue sky / near-black sea fill
//   sea.waveScale: number             current wave scale (read only; use setWaveScale)
//   sea.fogDensity: number, sea.fogColor: THREE.Color   current fog settings (read only; use setFog)
//   sea.getSurfaceAt(x, z, time = this.time, out = {}) -> { height, dx, dz }   height plus slope (dy/dx, dy/dz),
//                                     e.g. to tilt floating debris: normal = normalize(-dx, 1, -dz)
//   sea.maxWaveHeight: number         highest crest the current wave scale can reach (about 1 m at scale 1)
//   attach(scene) also sets scene.userData.seascape = this (removed again by dispose)
//   sea.ocean, sea.sky                the Ocean and Sky parts (materials / meshes for special cases)
//   Iceberg opts.sea: Seascape        optional. The berg's foam and growlers ride the swell by themselves: with no
//                                     time passed to update() they follow opts.sea, else the Seascape attached to
//                                     the scene they are rendered in (so update() is optional); update(dt, time)
//                                     with a time pins their clock to it
//   berg.body / skirt / growlers, berg.waterlineRadius(angle), new IceField(opts): see Iceberg.js
// =====================================================================================================

import * as THREE from 'three';
import { PALETTE } from '../../config.js';
import { clamp, smoothstep } from '../../core/mathx.js';
import { waveHeight, waveSample, wavePhases, MAX_WAVE_HEIGHT } from './waves.js';
import { Ocean, OCEAN_SNAP } from './Ocean.js';
import { Sky, createSkyUniforms } from './Sky.js';

export { Iceberg, IceField, createIceChunk } from './Iceberg.js';

const CLEAR_FOG_DENSITY = 0.0016;

export class Seascape {
  constructor(game, opts = {}) {
    this.game = game;
    this.seed = opts.seed ?? 1;
    this.time = 0;
    this.waveScale = 1;
    this.group = new THREE.Group();
    this.group.name = 'Seascape';
    // high over the port quarter of a ship heading +X: the glitter road runs toward the camera from there
    this.moonDir = new THREE.Vector3(-0.45, 0.42, -0.79).normalize();

    this._sample = { height: 0, dx: 0, dz: 0 };
    this.fogDensity = CLEAR_FOG_DENSITY;
    this.fogColor = new THREE.Color(PALETTE.fogSea);
    this._scene = null;

    this.skyUniforms = createSkyUniforms(this.moonDir);
    this.skyUniforms.uHorizon.value = this.fogColor; // the horizon band IS the fog colour, so the seam dissolves
    this.sky = new Sky({ seed: this.seed, moonDir: this.moonDir, uniforms: this.skyUniforms });
    this.ocean = new Ocean({ skyUniforms: this.skyUniforms });
    this.group.add(this.sky.dome, this.sky.stars, this.ocean.mesh);

    this.moonLight = new THREE.DirectionalLight(0xb8cbef, 2.0);
    this.moonLight.name = 'MoonLight';
    this.moonLight.position.copy(this.moonDir).multiplyScalar(500);
    this.ambient = new THREE.HemisphereLight(0x3a5684, 0x0b1622, 1.6);
    this.ambient.name = 'NightFill';
    this.group.add(this.moonLight, this.ambient);

    this._applyFog();
    this._placeOcean(0, 0);
  }

  attach(scene) {
    scene.add(this.group);
    scene.fog = new THREE.FogExp2(this.fogColor.getHex(), this.fogDensity);
    scene.background = this.fogColor.clone();
    // lets ice in this scene find the sea it floats on, even when nobody hands it over
    scene.userData.seascape = this;
    this._scene = scene;
  }

  getHeightAt(x, z, time = this.time) {
    return waveHeight(x, z, time) * this.waveScale;
  }

  get maxWaveHeight() {
    return MAX_WAVE_HEIGHT * this.waveScale;
  }

  getSurfaceAt(x, z, time = this.time, out = {}) {
    const s = waveSample(x, z, time, this._sample);
    out.height = s.height * this.waveScale;
    out.dx = s.dx * this.waveScale;
    out.dz = s.dz * this.waveScale;
    return out;
  }

  setFog({ density, color } = {}) {
    if (density !== undefined) this.fogDensity = Math.max(0, density);
    if (color !== undefined) this.fogColor.set(color);
    this._applyFog();
  }

  setWaveScale(k) {
    this.waveScale = Math.max(0, k);
    this.ocean.uniforms.uWaveScale.value = this.waveScale;
    // even a glassy sea keeps a breath of ripple so the moon still breaks into glitter
    this.ocean.uniforms.uRippleAmount.value = 0.3 + 0.7 * clamp(this.waveScale, 0, 1.3);
  }

  update(dt, camera) {
    this.time += dt;
    const ox = camera ? Math.round(camera.position.x / OCEAN_SNAP) * OCEAN_SNAP : this.ocean.mesh.position.x;
    const oz = camera ? Math.round(camera.position.z / OCEAN_SNAP) * OCEAN_SNAP : this.ocean.mesh.position.z;
    this._placeOcean(ox, oz);
    const vp = this.game?.viewport;
    this.sky.update(this.time, vp ? vp.height * vp.pixelRatio : 720);
  }

  dispose() {
    this.ocean.dispose();
    this.sky.dispose();
    this.moonLight.dispose();
    this.ambient.dispose();
    this.group.removeFromParent();
    if (this._scene) {
      if (this._scene.fog && this._scene.fog.isFogExp2) this._scene.fog = null;
      if (this._scene.userData.seascape === this) delete this._scene.userData.seascape;
      this._scene = null;
    }
  }

  _placeOcean(ox, oz) {
    this.ocean.mesh.position.set(ox, 0, oz);
    wavePhases(ox, oz, this.time, this.ocean.wavePhase);
    this.ocean.setRipples(ox, oz, this.time);
  }

  _applyFog() {
    const fog = this._scene?.fog;
    if (fog) {
      fog.color.copy(this.fogColor);
      if (fog.isFogExp2) fog.density = this.fogDensity;
    }
    if (this._scene?.background?.isColor) this._scene.background.copy(this.fogColor);
    // a fog bank swallows the stars, dims the moon and spreads its halo
    const haze = smoothstep(CLEAR_FOG_DENSITY, 0.006, this.fogDensity);
    this.sky.starHaze.z = 1 - 0.92 * haze;
    this.sky.moon.z = 1 - 0.7 * haze;
    this.skyUniforms.uSkyParams.value.set(7 - 4 * haze, 1 - 0.3 * haze, 1 - 0.35 * haze);
  }
}
