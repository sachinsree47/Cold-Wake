// Ship / room attitude helpers (list and trim) and flood-depth maths shared by cabin, flood, player and level code.
//
// A "room root" is the Object3D that carries the cabin set. The level tilts it as the ship lists.
// The flood surface is WORLD-horizontal, so the water is deeper on the low side of the tilted floor.

import * as THREE from 'three';
import { DEG, lerp, clamp, piecewise } from './mathx.js';
import { FLOOD } from '../config.js';

/**
 * Apply list (heel to starboard, +Z side down) and trim (bow / +X end down) to a ship or room root.
 * Angles in radians, positive values = starboard down / bow down.
 */
export function applyAttitude(object, listRad, trimRad) {
  object.rotation.set(listRad, object.rotation.y, -trimRad, 'XYZ');
  object.updateMatrixWorld(true);
}

/** List / trim (radians) at `t` seconds into the level, from FLOOD.listDeg / trimDeg. */
export function attitudeAt(t) {
  const k = clamp(t / FLOOD.attitudeSeconds);
  return {
    list: lerp(FLOOD.listDeg.start, FLOOD.listDeg.end, k) * DEG,
    trim: lerp(FLOOD.trimDeg.start, FLOOD.trimDeg.end, k) * DEG,
  };
}

/** Flood surface height above the cabin floor centre at `t` seconds of gameplay (FLOOD.timeline). */
export function floodLevelAt(t) {
  return piecewise(FLOOD.timeline, t);
}

/** World-space Y of the cabin floor at room-local (x, z), for any room root transform. */
export function floorWorldY(roomRoot, x, z) {
  const e = roomRoot.matrixWorld.elements;
  return e[1] * x + e[9] * z + e[13];
}

/**
 * Water depth (>= 0) above the floor at room-local (x, z).
 * @param {THREE.Object3D} roomRoot the tilted room
 * @param {number} surfaceWorldY world Y of the flood surface
 */
export function waterDepthAt(roomRoot, surfaceWorldY, x, z) {
  return Math.max(0, surfaceWorldY - floorWorldY(roomRoot, x, z));
}

const _v = new THREE.Vector3();

/** Convert a room-local point to world space (allocates nothing if `target` is given). */
export function roomToWorld(roomRoot, x, y, z, target = new THREE.Vector3()) {
  return target.set(x, y, z).applyMatrix4(roomRoot.matrixWorld);
}

/** Convert a world-space point to room-local space. */
export function worldToRoom(roomRoot, worldPos, target = new THREE.Vector3()) {
  return roomRoot.worldToLocal(target.copy(worldPos));
}

/** Room-local Y of the flood surface directly above room-local (x, z). */
export function surfaceLocalYAt(roomRoot, surfaceWorldY, x, z) {
  // For the small tilt angles used here the vertical offset is the depth to within a fraction of a percent.
  _v.set(x, 0, z).applyMatrix4(roomRoot.matrixWorld);
  return surfaceWorldY - _v.y;
}
