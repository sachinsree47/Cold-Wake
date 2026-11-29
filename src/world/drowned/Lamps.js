// Lamps - the passage's own light (Part 5).
//   * MAIN: frosted bowls under the deck head the whole length of the passage (the forward ones are under water and
//     dead: a bowl's glow is cut wherever the sea stands over it), three of them with a real light (the dry end): a
//     wide SpotLight aimed down (the bowl shades the deck head above it).
//     One group, dimmed together (setMain). A slight mains flutter.
//   * EMERGENCY: green lamps low on the wall, one in the first compartment and one each side in the second and third
//     (layout.js EMERGENCY): a caged green lens each and a shadowless green SpotLight thrown wide across the passage
//     (setEmergency).
//   * The light under the WIRELESS door on the deck above (warm, always on: the lobby round the lay-light since WP30),
//     and a very low fill.
// No light is ever hidden: off = intensity 0.
//
//   new Lamps(parent, atlasTexture, world)       world: the materials' shared uniforms (uLine)
//   setMain(k), main, setEmergency(k), emergency  0..1, NaN ignored, clamped
//   mainLights[], emergencyLights[], doorLight, fill, update(dt, time), dispose()

import * as THREE from 'three';
import { clamp, valueNoise2 } from '../../core/mathx.js';
import { H, HZ, RISE, TAN, BOWLS, EMERGENCY, WIRELESS_DOOR } from './layout.js';
import { datlasRect } from './paint.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const MAIN_C = new THREE.Color(1.0, 0.8, 0.55);
const MAIN_I = 4.2;
const EM_C = new THREE.Color(0.25, 1.0, 0.5);
const EM_I = 1.5;
const EM_RANGE = 3.8; // under water their light gets no further than this (they light what stands near them)
const DOOR_I = 0.9;

export class Lamps {
  constructor(parent, atlas, world) {
    this.main = 1;
    this.emergency = 1;
    this._t = 0;
    this.group = new THREE.Group();
    this.group.name = 'Lamps';
    parent.add(this.group);
    this.fill = new THREE.HemisphereLight(0x2a3a40, 0x0a0806, 0.22);
    this.fill.name = 'Drowned:fill';
    this.group.add(this.fill);

    // bowls: one merged mesh, unlit; cut under the sea
    const bowl = new THREE.SphereGeometry(0.16, 16, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.55, 1);
    const parts = BOWLS.map((b) => bowl.clone().translate(b.x, H - 0.1, 0));
    this._bowlGeo = mergeSimple(parts);
    bowl.dispose();
    for (const p of parts) p.dispose();
    this.bowlMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    this.bowlMaterial.name = 'drowned:bowls';
    this.bowlMaterial.onBeforeCompile = (s) => {
      s.uniforms.uLine = world.uLine;
      s.vertexShader = 'varying vec3 vBL;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vBL = position;');
      s.fragmentShader =
        'uniform float uLine;\nvarying vec3 vBL;\n' +
        s.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float under = step(${H - 0.16} , (vBL.x - uLine) * ${TAN.toFixed(5)});
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.025, 0.024), under);`,
        );
    };
    this.bowlMaterial.customProgramCacheKey = () => 'drowned-bowls';
    this.bowls = new THREE.Mesh(this._bowlGeo, this.bowlMaterial);
    this.bowls.name = 'Drowned:bowls';
    this.group.add(this.bowls);
    this.mainLights = BOWLS.filter((b) => b.lit).map((b, i) => {
      // the bowl shades it: the light goes down and out, not up into the deck head
      const L = new THREE.SpotLight(MAIN_C, MAIN_I, 9, 1.42, 0.85, 2);
      L.name = `Drowned:lamp${i}`;
      L.position.set(b.x, H - 0.16, 0);
      L.target.position.set(b.x, 0, 0);
      this.group.add(L, L.target);
      return L;
    });

    // emergency lenses: caged green quads, additive
    const r = datlasRect('lens');
    const pos = [];
    const uv = [];
    const idx = [];
    for (const e of EMERGENCY) {
      const base = pos.length / 3;
      const w = 0.16;
      const h = 0.16;
      let corners;
      if (e.side === 0) {
        const x = e.x - 0.135;
        corners = [
          [x, e.y - h / 2, e.z + w / 2],
          [x, e.y - h / 2, e.z - w / 2],
          [x, e.y + h / 2, e.z - w / 2],
          [x, e.y + h / 2, e.z + w / 2],
        ];
      } else {
        const z = e.z - e.side * 0.085;
        corners = [
          [e.x - w / 2, e.y - h / 2, z],
          [e.x + w / 2, e.y - h / 2, z],
          [e.x + w / 2, e.y + h / 2, z],
          [e.x - w / 2, e.y + h / 2, z],
        ];
      }
      for (const c of corners) pos.push(...c);
      uv.push(r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    lg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    lg.setIndex(idx);
    this.lensMaterial = new THREE.MeshBasicMaterial({ map: atlas, color: 0x000000, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.lensMaterial.name = 'drowned:lenses';
    this.lenses = new THREE.Mesh(lg, this.lensMaterial);
    this.lenses.name = 'Drowned:lenses';
    this.lenses.renderOrder = 5;
    this.group.add(this.lenses);
    this.emergencyLights = EMERGENCY.map((e, i) => {
      // a wide spot thrown across the passage and up a little from low on the wall: it lights what stands in the water
      // near it (from below, what floats there) and the far wall, not the whole deck head
      const L = new THREE.SpotLight(EM_C, EM_I, EM_RANGE, 0.95, 0.85, 2);
      L.name = `Drowned:emergency${i}`;
      if (e.side === 0) L.position.set(e.x - 0.25, e.y, e.z);
      else L.position.set(e.x, e.y, e.z - e.side * 0.25);
      L.target.position.set(e.x, 1.35, e.side === 0 ? e.z : -e.side * HZ);
      this.group.add(L, L.target);
      return L;
    });

    this.doorLight = new THREE.PointLight(0xffb870, DOOR_I, 3.6, 2);
    this.doorLight.name = 'Drowned:doorLight';
    this.doorLight.position.set(WIRELESS_DOOR.x - 0.15, RISE + 0.08, WIRELESS_DOOR.z); // on the lobby round the lay-light
    this.group.add(this.doorLight);
    this._apply();
  }

  setMain(k) {
    if (!finite(k)) return;
    this.main = clamp(k);
    this._apply();
  }

  setEmergency(k) {
    if (!finite(k)) return;
    this.emergency = clamp(k);
    this._apply();
  }

  _apply() {
    const flutter = 0.96 + 0.04 * valueNoise2(this._t * 7.0, 3.1, 17);
    const m = this.main * flutter;
    for (const L of this.mainLights) L.intensity = MAIN_I * m;
    this.bowlMaterial.color.setRGB(0.04 + 0.95 * m, 0.035 + 0.8 * m, 0.03 + 0.58 * m);
    for (const L of this.emergencyLights) L.intensity = EM_I * this.emergency;
    this.lensMaterial.color.setRGB(0.35 * this.emergency, 1.6 * this.emergency, 0.7 * this.emergency);
    this.fill.intensity = 0.06 + 0.16 * this.main;
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    this._t = finite(time) ? time : this._t + Math.min(dt, 0.1);
    this._apply();
  }

  dispose() {
    this.group.removeFromParent();
    this._bowlGeo.dispose();
    this.bowlMaterial.dispose();
    this.lenses.geometry.dispose();
    this.lensMaterial.dispose();
  }
}

/** Merge non-indexed-compatible geometries that share attributes (position, normal, uv). */
export function mergeSimple(geos) {
  const names = ['position', 'normal', 'uv'].filter((n) => geos.every((g) => g.attributes[n]));
  const out = new THREE.BufferGeometry();
  for (const n of names) {
    const size = geos[0].attributes[n].itemSize;
    const arr = [];
    for (const g of geos) arr.push(...g.attributes[n].array);
    out.setAttribute(n, new THREE.Float32BufferAttribute(arr, size));
  }
  const idx = [];
  let off = 0;
  for (const g of geos) {
    const count = g.attributes.position.count;
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
    else for (let i = 0; i < count; i++) idx.push(i + off);
    off += count;
  }
  out.setIndex(idx);
  return out;
}
