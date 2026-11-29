// DeckRocket - the last distress rocket, fired from the socket at the rail (BOATDECK.rocket). It reuses the film's
// Rocket (cinematic/Rocket.js: the hissing climb on a trail of embers, the white star-burst that hangs and sinks),
// adds the launch (a spurt of sparks and smoke at the socket) and the light: a white PointLight at the burst that
// lights the deck and the faces on it for a few seconds, then fades. It sits at intensity 0 otherwise.
//
//   fire() -> seconds until the burst      fired      burstLight
//   ADDITIONS: flash (0..1, now), burstAt (set time), muzzle (Vector3)

import * as THREE from 'three';
import { smoothstep } from '../../core/mathx.js';
import { Rocket } from '../../cinematic/Rocket.js';

const PEAK = 4.2; // the burst light's intensity at its height (the moon is 2)
const RISE = 44;
const CLIMB = 1.75;
const HANG = 4.2;

export class DeckRocket {
  constructor(parent, muzzle, fx) {
    this.fx = fx;
    this.muzzle = new THREE.Vector3(...muzzle);
    this.rocket = new Rocket({ at: -1e6, from: this.muzzle, rise: RISE, climb: CLIMB, hang: HANG, stars: 72, seed: 58 });
    this.rocket._material.size = 1.5;
    // fired from the rail it is aimed up and out over the sea, so the stars burst clear of the ship
    this.rocket._lean.set(0.15, 1, 0.55).normalize();
    this.rocket.object.name = 'rocket:stars';
    parent.add(this.rocket.object);
    this.burstLight = new THREE.PointLight(0xeef0ff, 0, 0, 0);
    this.burstLight.name = 'rocket:burstLight';
    this.burstLight.castShadow = false;
    // where the burst will be: up and out over the sea
    this._burstPos = new THREE.Vector3();
    this.rocket._headAt(CLIMB, this._burstPos);
    this.burstLight.position.copy(this._burstPos);
    parent.add(this.burstLight);
    this.fired = false;
    this.flash = 0;
    this.burstAt = -1;
    this._t = 0;
  }

  /** Fire it now. Returns the seconds until the burst (0 while the last one is still bursting). */
  fire() {
    const r = this.rocket;
    if (this.fired && this._t < this.burstAt) return this.burstAt - this._t;
    if (this.fired && this._t < this.burstAt + HANG) return 0;
    this.fired = true;
    r.at = this._t;
    r.burstAt = r.at + CLIMB;
    this.burstAt = r.burstAt;
    // the launch: a spurt of sparks back out of the socket and a cloud of smoke
    const rng = this.fx.rng;
    for (let i = 0; i < 40; i++) {
      this.fx.sparks.emit({
        position: this.muzzle,
        velocity: [rng.range(-1.5, 1.5), rng.range(-0.5, 3), rng.range(-1.5, 1.5)],
        life: rng.range(0.2, 0.6),
        size: [0.06, 0.02],
        color: 0xffd8a0,
        alpha: 1,
        gravity: -6,
        rotation: 0,
      });
    }
    for (let i = 0; i < 8; i++) {
      this.fx.smoke.emit({
        position: [this.muzzle.x + rng.range(-0.1, 0.1), this.muzzle.y + rng.range(0, 0.3), this.muzzle.z + rng.range(-0.1, 0.1)],
        velocity: [rng.range(-0.3, 0.3), rng.range(0.3, 1.2), rng.range(-0.2, 0.4)],
        life: rng.range(2.5, 4),
        size: [0.3, 1.6],
        color: 0x6a6862,
        alpha: 0.28,
        drag: 0.6,
        windFactor: 1,
        rotation: rng.range(0, 6),
      });
    }
    return CLIMB;
  }

  update(dt) {
    this._t += dt;
    const t = this._t;
    const r = this.rocket;
    r.pose(t);
    // the climb leaves a thin trail of smoke
    if (this.fired && t < this.burstAt && dt > 0) {
      const p = r._headAt(t - r.at, new THREE.Vector3());
      const rng = this.fx.rng;
      if (rng.next() < dt * 40) this.fx.smoke.emit({ position: p, velocity: [0, 0.2, 0], life: 2.5, size: [0.3, 1.4], color: 0x6a6862, alpha: 0.22, drag: 0.5, windFactor: 1, rotation: rng.range(0, 6) });
    }
    // the light: a sharp rise, then the stars sink and burn out over a few seconds
    let f = 0;
    if (this.fired) {
      const s = t - this.burstAt;
      if (s >= 0 && s < HANG + 0.5) {
        f = Math.min(1, s / 0.08) * (0.35 + 0.65 * Math.exp(-s * 0.7)) * (1 - smoothstep(HANG - 1.6, HANG + 0.4, s));
        f *= 0.9 + 0.1 * Math.sin(s * 37) * Math.sin(s * 23);
        this.burstLight.position.copy(this._burstPos);
        this.burstLight.position.y -= 1.6 * s * s * 0.5 + 0.8 * s;
      } else if (s < 0) {
        // the climbing rocket throws a little light of its own
        f = 0.04;
        r._headAt(t - r.at, this.burstLight.position);
      }
    }
    this.flash = Math.max(0, f);
    this.burstLight.intensity = PEAK * this.flash;
  }

  dispose() {
    this.rocket.dispose();
    this.burstLight.removeFromParent();
    this.burstLight.dispose();
  }
}
