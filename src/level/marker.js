// Where on the screen an objective marker belongs, for ui.setMarker(pos, { label }).
//
//   markerPosition(camera, worldPoint, viewport, out?) -> { x, y, onScreen }
//     x, y       CSS pixels. For a target in view this is its projected position. For a target outside the view,
//                or behind the camera, it lies well OUTSIDE the screen in the direction of the target, so the HUD
//                clamps it to the edge and turns its arrow that way (the marker never just disappears).
//     onScreen   true when the target itself is in view
//   The camera's matrices must be current (the level calls this after it has placed the camera for the frame).

import * as THREE from 'three';

const _v = new THREE.Vector3();
const _c = new THREE.Vector3();

export function markerPosition(camera, world, viewport, out = { x: 0, y: 0, onScreen: false }) {
  const w = viewport.width;
  const h = viewport.height;
  _c.copy(world).applyMatrix4(camera.matrixWorldInverse); // camera space: -Z is ahead
  _v.copy(world).project(camera);
  const behind = _c.z > -0.05;
  let nx = _v.x;
  let ny = _v.y;
  if (behind || !Number.isFinite(nx) || !Number.isFinite(ny)) {
    // behind the lens the projection flips: point along where the target really is, to the side or below
    nx = _c.x;
    ny = _c.y;
    const len = Math.hypot(nx, ny);
    if (len < 1e-4) {
      nx = 0;
      ny = -1; // dead astern: turn around (arrow at the bottom)
    } else {
      nx /= len;
      ny /= len;
    }
    nx *= 4;
    ny *= 4;
  }
  out.onScreen = !behind && Math.abs(nx) <= 0.97 && Math.abs(ny) <= 0.97;
  if (!out.onScreen && !behind) {
    // in front but out of frame: keep the direction, push it clearly past the edge
    const m = Math.max(Math.abs(nx), Math.abs(ny)) || 1;
    if (m < 1.6) {
      nx *= 1.6 / m;
      ny *= 1.6 / m;
    }
  }
  out.x = ((nx + 1) / 2) * w;
  out.y = ((1 - ny) / 2) * h;
  return out;
}
