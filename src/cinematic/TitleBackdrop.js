// =====================================================================================================
// TitleBackdrop - the living 3D picture behind the title screen (the Meridian steaming through the night).
//
// CONTRACT
//   new TitleBackdrop(game)
//   async build()
//   scene: THREE.Scene, camera: THREE.PerspectiveCamera
//   update(dt)
//   dispose()
//
// Composition: the title UI sets its lettering across the upper middle and a button below centre, so the camera
// sits low on the water on the side away from the moon and looks slightly up: the horizon falls below the middle
// of the frame and the ship, silhouetted on the moon's glitter road, sits low on the left, clear of the lettering.
// The ship stays at the origin (her smoke and wake simulate the way she is making); the camera drifts slowly.
// =====================================================================================================

import * as THREE from 'three';
import { Seascape } from '../world/seascape/Seascape.js';
import { ShipExterior } from '../world/ship/ShipExterior.js';

const DISTANCE = 500; // camera to ship
const HEADING = -0.42; // the ship's bow swung toward the camera, for a three-quarter view with lead room
const BEARING = -0.035; // radians (+ = to the left): the ship sits just right of the moon's bearing, on the glitter
const LOOK = -0.4; // the view turns this far right of the moon's bearing, so ship and glitter road sit to the left

export class TitleBackdrop {
  constructor(game) {
    this.game = game;
    this.scene = new THREE.Scene();
    this.camera = game.makeCamera(36, 0.5, 6000);
    this._t = 0;
    this._dir = new THREE.Vector3();
    this._target = new THREE.Vector3();
  }

  async build() {
    this.sea = new Seascape(this.game, { seed: 2 });
    this.sea.attach(this.scene);
    this.sea.setWaveScale(0.35);
    this.ship = new ShipExterior(this.game, { sea: this.sea, pointLights: false });
    this.ship.group.rotation.y = HEADING;
    this.scene.add(this.ship.group);
    this.ship.setSpeed(1);
    this.ship.prewarm(12);
    this.game.setBloom({ strength: 0.8, radius: 0.7, threshold: 0.7 });
    // the moon's bearing on the water, seen from the scene
    const m = this.sea.moonDir;
    this._moonYaw = Math.atan2(m.x, m.z);
  }

  update(dt) {
    this._t += dt;
    const t = this._t;
    const cam = this.camera;
    if (cam.aspect !== this.game.viewport.aspect) {
      cam.aspect = this.game.viewport.aspect;
      cam.updateProjectionMatrix();
    }
    // slow breathing drift: a little sway in bearing and height, as if the camera rode a boat
    const sway = Math.sin(t * 0.05) * 0.035;
    const yawToShip = this._moonYaw + BEARING + sway;
    const d = this._dir.set(Math.sin(yawToShip), 0, Math.cos(yawToShip));
    cam.position.set(-d.x * DISTANCE, 7 + Math.sin(t * 0.21) * 0.8 + Math.sin(t * 0.13) * 0.5, -d.z * DISTANCE);
    const yawLook = this._moonYaw + LOOK + sway * 0.6;
    this._target.set(
      cam.position.x + Math.sin(yawLook) * 100,
      cam.position.y + 9.5 + Math.sin(t * 0.17) * 0.3,
      cam.position.z + Math.cos(yawLook) * 100,
    );
    cam.up.set(Math.sin(t * 0.31) * 0.006, 1, 0);
    cam.lookAt(this._target);
    this.sea.update(dt, cam);
    this.ship.update(dt, t);
  }

  dispose() {
    this.ship.dispose();
    this.sea.dispose();
  }
}
