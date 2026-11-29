// StartDoor - the teak door in the deckhouse wall at BOATDECK.startDoor where the hero and the boy come out on deck.
// Hinged on its aft jamb, opening outward; shut once they are out. The 'startDoor' collider always blocks (nobody
// goes back inside).
//
//   setOpen(k), open    0 shut .. 1 open flat against the wall; poses at once

import * as THREE from 'three';
import { clamp } from '../../core/mathx.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { START_DOOR, WALL } from './layout.js';
import { atlasRect } from './paint.js';

export class StartDoor {
  constructor(parent, mats) {
    const W = START_DOOR.w;
    const H = START_DOOR.h;
    this.pivot = new THREE.Group();
    this.pivot.name = 'startDoor:hinge';
    this.pivot.position.set(START_DOOR.x - W / 2, 0, WALL + 0.045);
    parent.add(this.pivot);
    const b = new GeoBatch();
    const T = 0.045;
    // a panelled teak door with a glazed upper half
    b.box('wood', 0.005, 0.01, -T, W - 0.005, H - 0.005, 0, { uv: 1, tint: 0x8a5a34, grad: [0.75, 1] });
    for (const [x0, y0, x1, y1] of [
      [0.1, 0.12, W - 0.1, 0.55],
      [0.1, 0.65, W - 0.1, 1.05],
    ])
      b.box('wood', x0, y0, 0, x1, y1, 0.012, { uv: 1, tint: 0x7a4c2a });
    b.quad('glass', '+z', W / 2, 1.5, 0.006, W - 0.24, 0.62, { tint: 0x182028 });
    b.box('wood', W / 2 - 0.015, 1.19, 0, W / 2 + 0.015, 1.81, 0.02, { tint: 0x6a4024 });
    b.lathe('paint', [[0.001, 0], [0.03, 0.0], [0.03, 0.03], [0.001, 0.05]], { at: [W - 0.1, 1.0, 0.01], rot: [Math.PI / 2, 0, 0], seg: 8, tint: 0xb08a48 });
    b.quad('atlas', '+z', W / 2, 0.85, 0.015, 0.5, 0.1, { rect: atlasRect('plaque', 2) });
    b.build((k) => mats.set[k], this.pivot, 'startDoor');
    this.open = 0;
    this._pose();
  }

  setOpen(k) {
    if (typeof k !== 'number' || Number.isNaN(k)) return;
    this.open = clamp(k);
    this._pose();
  }

  _pose() {
    this.pivot.rotation.y = -this.open * Math.PI * 0.97;
  }

  dispose() {
    this.pivot.removeFromParent();
  }
}
