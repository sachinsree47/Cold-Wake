// LightProbe - how much light reaches a point of the set, from the lights in its scene, so that particles (spray,
// mist, dust, which the particle shader does not light) can be given the colour they would have under the boy's
// torch or the red lamps instead of glowing in the dark. A rough estimate (no shadows): spot lights with their cone
// and falloff, point lights, the hemisphere fill. Lights are gathered from the scene the set is in, again every
// second (the level adds and moves its own); nothing is allocated per call.
//
//   new LightProbe(group)        group: the set's root (points are given in its frame)
//   refresh(dt)                  call once per frame (re-gathers the scene's lights every second)
//   at(x, y, z, out)             -> out (a THREE.Color): the light at that point, linear, about 0..2
//   colorAt(x, y, z, base, out, floor = 0.05)   out = base * light (base a THREE.Color), never darker than floor * base

import * as THREE from 'three';

const _p = new THREE.Vector3();
const _lp = new THREE.Vector3();
const _lt = new THREE.Vector3();
const _d = new THREE.Vector3();
const _c = new THREE.Color();
const lit = (v, floor) => Math.min(1.0, Math.max(floor, v * 0.5));

export class LightProbe {
  constructor(group) {
    this.group = group;
    this.lights = [];
    this._t = 1e9;
    this._collect = (o) => {
      if (o.isLight && !o.isAmbientLight) this.lights.push(o);
    };
  }

  refresh(dt) {
    this._t += dt > 0 ? dt : 0;
    if (this._t < 1) return;
    this._t = 0;
    this.lights.length = 0;
    let root = this.group;
    while (root.parent) root = root.parent;
    root.traverse(this._collect);
    root.updateMatrixWorld();
  }

  at(x, y, z, out) {
    out.setRGB(0, 0, 0);
    _p.set(x, y, z).applyMatrix4(this.group.matrixWorld);
    for (const l of this.lights) {
      const I = l.intensity;
      if (!(I > 0)) continue;
      if (l.isHemisphereLight) {
        out.r += l.color.r * I * 0.6;
        out.g += l.color.g * I * 0.6;
        out.b += l.color.b * I * 0.6;
        continue;
      }
      if (!l.isPointLight && !l.isSpotLight) continue;
      l.getWorldPosition(_lp);
      _d.subVectors(_p, _lp);
      const dist = Math.max(_d.length(), 0.05);
      let k = I / (dist * dist);
      if (l.distance > 0) {
        const f = Math.max(0, 1 - Math.pow(dist / l.distance, 4));
        k *= f * f;
      }
      if (l.isSpotLight) {
        l.target.getWorldPosition(_lt);
        _lt.sub(_lp).normalize();
        const cosA = _d.dot(_lt) / dist;
        const outer = Math.cos(l.angle);
        const inner = Math.cos(l.angle * (1 - l.penumbra));
        if (cosA <= outer) continue;
        const t = Math.min(1, (cosA - outer) / Math.max(1e-4, inner - outer));
        k *= t * t * (3 - 2 * t);
      }
      out.r += l.color.r * k;
      out.g += l.color.g * k;
      out.b += l.color.b * k;
    }
    return out;
  }

  colorAt(x, y, z, base, out, floor = 0.05) {
    this.at(x, y, z, _c);
    return out.setRGB(base.r * lit(_c.r, floor), base.g * lit(_c.g, floor), base.b * lit(_c.b, floor));
  }
}
