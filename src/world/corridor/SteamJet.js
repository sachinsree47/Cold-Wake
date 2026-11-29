// SteamJet - the burst steam riser's jet (brief 8.2 beat 6c): a particle jet from the split in the port-wall pipe
// straight across the corridor to the far wall, billowing as it hits; a faint wisp while it is off. The level runs
// the pulses (1.6 s on, 1.4 s off) and the sound; this only shows them and says where it hurts.
//
//   setOn(bool)   on: boolean   origin: { x, y, z }   zone: { min: {x,y,z}, max: {x,y,z} }  (corridor-local)
//   intensity     0..1, eased toward `on` in update() (the jet builds and dies over about a tenth of a second)
//   mesh          the ParticleSystem's mesh (child of the corridor group)
//   update(dt), dispose()

import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { RNG, clamp } from '../../core/mathx.js';
import { HZ, STEAM } from './layout.js';

export class SteamJet {
  constructor(parent) {
    this.on = false;
    this.intensity = 0;
    this._acc = 0;
    this._rng = new RNG(9009);
    const dir = -STEAM.side; // across the corridor, away from the wall it comes out of
    this._dir = dir;
    this.origin = { x: STEAM.x, y: STEAM.y, z: STEAM.z + dir * 0.04 };
    this.zone = {
      min: { x: STEAM.x - 0.4, y: 0.25, z: -HZ },
      max: { x: STEAM.x + 0.4, y: 2.05, z: HZ },
    };
    this.ps = new ParticleSystem({ capacity: 420, texture: spriteTexture('smoke'), blending: 'normal', renderOrder: 12 });
    this.mesh = this.ps.mesh;
    this.mesh.name = 'SteamJet';
    parent.add(this.mesh);
  }

  setOn(on) {
    const v = !!on;
    if (v && !this.on) this._puff(18);
    this.on = v;
  }

  _emit(strong) {
    const r = this._rng;
    const o = this.origin;
    const d = this._dir;
    const speed = strong ? r.range(5.5, 8) : r.range(0.25, 0.6);
    this.ps.emit({
      position: [o.x + r.range(-0.02, 0.02), o.y + r.range(-0.03, 0.03), o.z],
      velocity: [r.range(-0.5, 0.5) * (strong ? 1 : 0.3), r.range(-0.3, 0.45), d * speed],
      life: strong ? r.range(0.32, 0.62) : r.range(0.6, 1.2),
      size: strong ? [r.range(0.04, 0.08), r.range(0.45, 0.8)] : [0.03, r.range(0.12, 0.25)],
      color: 0xd2a89c,
      colorEnd: 0x8a6a64,
      alpha: strong ? r.range(0.32, 0.5) : 0.18,
      fadeIn: 0.06,
      fadeOut: 0.55,
      gravity: strong ? 0.6 : 0.35,
      drag: strong ? 1.7 : 0.8,
      spin: r.range(-2, 2),
      rotation: r.range(0, 6.28),
    });
  }

  /** The billow where the jet meets the far wall. */
  _wall() {
    const r = this._rng;
    const d = this._dir;
    this.ps.emit({
      position: [STEAM.x + r.range(-0.1, 0.1), STEAM.y + r.range(-0.15, 0.15), d * (HZ - 0.12)],
      velocity: [r.range(-1.2, 1.2), r.range(-0.6, 1.0), -d * r.range(0.1, 0.5)],
      life: r.range(0.5, 1.0),
      size: [r.range(0.2, 0.35), r.range(0.7, 1.1)],
      color: 0xc49a90,
      colorEnd: 0x7a5c58,
      alpha: 0.26,
      fadeIn: 0.15,
      fadeOut: 0.6,
      gravity: 0.5,
      drag: 1.4,
      spin: r.range(-1, 1),
      rotation: r.range(0, 6.28),
    });
  }

  _puff(n) {
    for (let i = 0; i < n; i++) this._emit(true);
  }

  update(dt) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this.intensity = clamp(this.intensity + (this.on ? 1 : -1) * h * 9);
    const strong = this.intensity > 0.05;
    const rate = strong ? 170 * this.intensity : 7;
    this._acc += rate * h;
    let n = Math.min(64, Math.floor(this._acc));
    this._acc -= n;
    while (n-- > 0) {
      this._emit(strong);
      if (strong && this._rng.chance(0.3)) this._wall();
    }
    this.ps.update(h);
    this.mesh.visible = this.ps.count > 0;
  }

  dispose() {
    this.ps.dispose();
  }
}
