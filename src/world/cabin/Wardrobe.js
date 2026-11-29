// Wardrobe - the working part of the cabin's wardrobe: its aft door, swollen shut by the damp, and the lifebelt
// hanging behind it (chapter 1, beat 3). The carcase and the mirrored door are static (build/furniture.js).
// Plain springs, driven from update(dt); nothing here knows about the player or the level.
//
//   new Wardrobe(materialFor, parent)   materialFor(key) -> material (the cabin's room materials); parent: cabin.group
//   door: THREE.Group                   the leaf, pivoted on its hinge (aft edge); leaf: its meshes
//   lifebelt: THREE.Group               the lifebelt on its hook inside
//   handle / stand                      cabin-local: the knob { x, y, z } and where the hero stands to pull { x, z, ry }
//   openAmount: 0..1                    0 shut .. 1 swung wide (read-only; it follows the spring)
//   isOpen: boolean                     it has come free (open() was called)
//   hasLifebelt: boolean                the lifebelt still hangs inside
//   tug(strength = 1)                   a haul on the stuck door: it starts from the frame a little and springs back
//   open()                              it comes free: swings wide, knocks against the carcase and settles
//   setOpen(amount)                     put it at an opening at once, no motion (restoring a checkpoint)
//   takeLifebelt()                      the lifebelt leaves the hook (the hero wears it from now on)
//   reset()                             shut, lifebelt back on its hook
//   update(dt), dispose()

import * as THREE from 'three';
import { clamp } from '../../core/mathx.js';
import { GeoBatch } from './build/GeoBatch.js';
import { WARDROBE_DOOR, buildWardrobeLeaf, buildWardrobeLifebelt } from './build/furniture.js';

const STUCK_MAX = 0.085; // radians the swollen leaf can be dragged from its frame before it comes free
const STIFF = 90; // spring toward the target angle
const DAMP_STUCK = 14;
const DAMP_FREE = 3.4;

export class Wardrobe {
  constructor(materialFor, parent) {
    this.handle = WARDROBE_DOOR.handle;
    this.stand = WARDROBE_DOOR.stand;
    this.isOpen = false;
    this._angle = 0; // radians, + = swung out into the room
    this._vel = 0;
    this._target = 0;
    this._sway = 0; // the lifebelt swinging on its hook
    this._swayVel = 0;

    this.door = new THREE.Group();
    this.door.name = 'Cabin:wardrobeDoor';
    this.door.position.set(WARDROBE_DOOR.hinge.x, 0, WARDROBE_DOOR.hinge.z);
    const b = new GeoBatch();
    buildWardrobeLeaf(b);
    this.leaf = b.build(materialFor, this.door, 'wardrobeDoor');
    parent.add(this.door);

    this.lifebelt = new THREE.Group();
    this.lifebelt.name = 'Cabin:lifebelt';
    this.lifebelt.position.set(WARDROBE_DOOR.hook.x, WARDROBE_DOOR.hook.y, WARDROBE_DOOR.hook.z);
    const lb = new GeoBatch();
    buildWardrobeLifebelt(lb);
    this._beltMeshes = lb.build(materialFor, this.lifebelt, 'lifebelt');
    parent.add(this.lifebelt);
  }

  get openAmount() {
    return clamp(this._angle / WARDROBE_DOOR.maxOpen);
  }

  get hasLifebelt() {
    return this.lifebelt.visible;
  }

  tug(strength = 1) {
    if (this.isOpen) return;
    this._vel += 1.5 * clamp(strength, 0, 2);
    this._swayVel += 0.5 * strength;
  }

  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    this._target = WARDROBE_DOOR.maxOpen * 0.93;
    this._vel = Math.max(this._vel, 6.5);
    this._swayVel += 1.6;
  }

  setOpen(amount) {
    const k = clamp(amount);
    this.isOpen = k > 0.02;
    this._target = k * WARDROBE_DOOR.maxOpen * 0.93;
    this._angle = this._target;
    this._vel = 0;
    this._apply();
  }

  takeLifebelt() {
    this.lifebelt.visible = false;
  }

  reset() {
    this.lifebelt.visible = true;
    this._sway = 0;
    this._swayVel = 0;
    this.setOpen(0);
  }

  update(dt) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.05);
    this._vel += (STIFF * (this._target - this._angle) - (this.isOpen ? DAMP_FREE : DAMP_STUCK) * this._vel) * h;
    this._angle += this._vel * h;
    if (!this.isOpen) {
      // swollen in its frame: it gives a finger's width and no more
      if (this._angle > STUCK_MAX) {
        this._angle = STUCK_MAX;
        this._vel = -Math.abs(this._vel) * 0.35;
      } else if (this._angle < 0) {
        this._angle = 0;
        this._vel = Math.abs(this._vel) * 0.2;
      }
    } else if (this._angle > WARDROBE_DOOR.maxOpen) {
      // it swings back against the side of the wardrobe and bounces
      this._angle = WARDROBE_DOOR.maxOpen;
      this._vel = -Math.abs(this._vel) * 0.4;
    }
    this._swayVel += (-34 * this._sway - 1.6 * this._swayVel) * h;
    this._sway += this._swayVel * h;
    this._apply();
  }

  _apply() {
    this.door.rotation.y = -this._angle;
    this.lifebelt.rotation.x = this._sway * 0.12;
    this.lifebelt.rotation.z = this._sway * 0.05;
  }

  dispose() {
    for (const m of [...this.leaf, ...this._beltMeshes]) m.geometry.dispose();
    this.door.removeFromParent();
    this.lifebelt.removeFromParent();
  }
}
