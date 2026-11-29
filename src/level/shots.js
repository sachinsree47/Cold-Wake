// Composed camera shots for the level's cutscenes. A shot is authored in cabin-local coordinates and eased from
// `from` to `to` over [start, end); the THREE camera keeps world up, so the listing room reads as tilted.
//   shot: { start, end, from: { pos: [x, y, z], look: [x, y, z] }, to: { ... } }

import * as THREE from 'three';
import { ease, lerp } from '../core/mathx.js';
import { roomToWorld } from '../core/attitude.js';

const _p = new THREE.Vector3();
const _l = new THREE.Vector3();

/** The shot of `shots` playing at time t (the last one once they are over). */
export function shotAt(shots, t) {
  for (const s of shots) if (t < s.end) return s;
  return shots[shots.length - 1];
}

/**
 * Place `camera` for `shot` at time t. minWorldY keeps the lens above the water; shake (CameraShake) is applied last.
 */
export function placeShot(camera, room, shot, t, minWorldY, shake) {
  const k = ease.inOutSine(Math.min(1, Math.max(0, (t - shot.start) / (shot.end - shot.start))));
  const a = shot.from;
  const b = shot.to;
  roomToWorld(room, lerp(a.pos[0], b.pos[0], k), lerp(a.pos[1], b.pos[1], k), lerp(a.pos[2], b.pos[2], k), _p);
  roomToWorld(room, lerp(a.look[0], b.look[0], k), lerp(a.look[1], b.look[1], k), lerp(a.look[2], b.look[2], k), _l);
  _p.y = Math.max(_p.y, minWorldY);
  camera.position.copy(_p);
  camera.up.set(0, 1, 0);
  camera.lookAt(_l);
  shake?.apply(camera);
  camera.updateMatrixWorld();
}
