// Valve - the red hand-wheel valve on the fire main beside the hose recess (Part 5). The body and the riser are static
// set geometry (build/props.js); this is the wheel on its spindle, facing the passage.
//
//   new Valve(parent, mats, { drops })   drops: a ParticleSystem for the dribble at the gland (Fire's spray)
//   setOpen(k)            0 shut .. 1 open (NaN ignored, clamped); open: exactly the k last set. As it opens the pipe
//                         shudders (water hammer) and the gland dribbles
//   turn(angle)           the wheel's angle in radians (absolute; NaN ignored); angle: number
//   wheel {x, y, z}       the wheel's centre (passage-local)
//   group (the wheel's pivot), update(dt, time), dispose()

import * as THREE from 'three';
import { RNG, clamp, valueNoise2 } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { VALVE, RISER } from './layout.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

export class Valve {
  constructor(parent, mats, opts = {}) {
    this.open = 0;
    this.angle = 0;
    this.wheel = { x: VALVE.x, y: VALVE.y, z: VALVE.z };
    this._drops = opts.drops || null;
    this._shudder = 0;
    this._acc = 0;
    this._t = 0;
    this._rng = new RNG(8181);
    this.group = new THREE.Group();
    this.group.name = 'Valve';
    this.group.position.set(VALVE.x, VALVE.y, VALVE.z);
    parent.add(this.group);
    const b = new GeoBatch();
    const r = VALVE.r;
    b.geo('red', new THREE.TorusGeometry(r, 0.012, 6, 24), { tint: 0xc0281a });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      b.cyl('red', 0.006, [0, 0, -0.012], [Math.cos(a) * (r - 0.006), Math.sin(a) * (r - 0.006), 0], { seg: 5, tint: 0xb02418 });
    }
    b.cyl('red', 0.022, [0, 0, -0.03], [0, 0, 0.012], { seg: 10, tint: 0x9a1c12 });
    b.cyl('red', 0.009, [0, 0, 0.012], [0, 0, 0.03], { seg: 6, tint: 0x8a7a50 });
    // a knob on the rim to grip
    b.cyl('red', 0.009, [r, 0, 0], [r, 0, 0.05], { seg: 6, tint: 0x8a1a10 });
    this._meshes = b.build((k) => mats.set[k], this.group, 'valveWheel');
    this._home = this.group.position.clone();
  }

  setOpen(k) {
    if (!finite(k)) return;
    const k2 = clamp(k);
    this._shudder = Math.min(1.5, this._shudder + Math.abs(k2 - this.open) * 3);
    this.open = k2;
  }

  turn(angle) {
    if (!finite(angle)) return;
    this.angle = angle;
    this.group.rotation.z = -angle; // clockwise seen from the passage opens it
  }

  update(dt, time) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.1);
    this._t = finite(time) ? time : this._t + h;
    const k = this.open;
    const amp = 0.0035 * (this._shudder + k * (1 - k) * 2.5);
    this._shudder = Math.max(0, this._shudder - h * 1.2);
    const t = this._t;
    this.group.position.set(
      this._home.x + amp * (valueNoise2(t * 31, 1, 3) - 0.5),
      this._home.y + amp * (valueNoise2(t * 29, 2, 5) - 0.5),
      this._home.z + amp * 0.5 * (valueNoise2(t * 37, 3, 7) - 0.5),
    );
    // the gland weeps: a dribble while it is open, more while it is half open and working
    const d = this._drops;
    if (d) {
      this._acc += (k > 0.01 ? 2 + 10 * k * (1 - k) * 4 + this._shudder * 6 : 0) * h;
      const r = this._rng;
      while (this._acc >= 1) {
        this._acc -= 1;
        d.emit({
          position: [RISER.x + r.range(-0.03, 0.03), VALVE.y - 0.03, VALVE.z - 0.06 + r.range(-0.01, 0.01)],
          velocity: [r.range(-0.05, 0.05), -r.range(0.05, 0.3), r.range(0.0, 0.1)],
          life: r.range(0.4, 0.7),
          size: [0.012, 0.02],
          color: 0xd8e0e4,
          alpha: 0.75,
          fadeIn: 0.05,
          fadeOut: 0.3,
          gravity: -9,
          drag: 0.2,
        });
      }
    }
  }

  dispose() {
    for (const m of this._meshes) m.geometry.dispose();
    this.group.removeFromParent();
  }
}
