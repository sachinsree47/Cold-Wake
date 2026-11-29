// The well of the aft stairs in the lobby's aft port corner (LOBBY.stairwell): the flight comes up from C deck toward
// the bow and its top nosing is the well's bow edge. From the lobby the top steps go down into the dark and on under
// the floor slab; the water (Lobby.stairwell.setWater) covers the rest. Built into the static batch, lobby-local.
//
//   buildStairwell(b, rng)   steps with a carpet runner and brass nosings, the well's walls with a handrail down the
//                            flight, the slab edges, the sloping soffit where the flight runs on under the floor, and
//                            the turned-baluster balustrade along the open (starboard) side, one baluster knocked out

import * as THREE from 'three';
import { TINT } from '../../cabin/build/room.js';
import { WELL } from '../layout.js';

const WALL_TINT = 0x8a7a64;
const pitch = WELL.riser / WELL.going;

/** A runner going down a riser (a '-x' quad): the pattern runs down it, its band across the flight. */
const riserUV = (zc, w) => ({ uv: [0.5, w], rot: true, off: [0, -(zc - w / 2) / w] });

function runnerQuad(b, x0, x1, y, z0, z1) {
  const w = z1 - z0;
  const zc = (z0 + z1) / 2;
  b.quad('runner', '+y', (x0 + x1) / 2, y, zc, x1 - x0, w, { uv: [0.5, w], off: [0, (zc + w / 2) / w] });
}

export function buildStairwell(b, rng) {
  const { x0, x1, z0, z1, bottom, going } = WELL;
  const far = x0 - 1.6; // how far under the slab the flight is built
  const zc = (z0 + z1) / 2;
  const rw = 0.82; // runner width

  // ---- steps: solid blocks from the bottom of the well, runner on each tread and down each riser, brass nosings
  for (let i = 0; i < WELL.steps; i++) {
    const xb = x1 - i * going; // bow edge
    const xa = xb - going; // aft edge (the nosing)
    if (xb < far) break;
    const y = WELL.treadY(i);
    b.box('varnish', xa, bottom, z0, xb, y, z1, { uv: 0.5, tint: 0x8a6a58, skip: 'ny px', grad: [0.4, 1] });
    runnerQuad(b, xa + 0.01, xb, y + 0.002, zc - rw / 2, zc + rw / 2);
    // the riser above this tread is the aft face of the step above (for step 0, the slab edge, below)
    if (i > 0) b.quad('runner', '-x', xb - 0.002, y + WELL.riser / 2 - 0.004, zc, rw, WELL.riser - 0.012, riserUV(zc, rw));
    b.box('metal', xa - 0.012, y - 0.014, z0, xa + 0.03, y + 0.004, z1, { tint: TINT.brass });
  }

  // ---- the top: the floor slab's edge at the stairhead (the first riser), with its nosing
  b.box('varnish', x1, -WELL.riser, z0, x1 + 0.12, 0, z1, { uv: 0.5, tint: 0x8a6a58, skip: 'py' });
  b.quad('runner', '-x', x1 - 0.002, -WELL.riser / 2 - 0.004, zc, rw, WELL.riser - 0.012, riserUV(zc, rw));
  b.box('metal', x1 - 0.012, -0.014, z0, x1 + 0.03, 0.004, z1, { tint: TINT.brass });

  // ---- the well's walls (painted), the slab edges on the open side and the aft end, the soffit under the slab
  const wallSeg = (len, h) => [Math.max(1, Math.ceil(len / 0.8)), Math.max(1, Math.ceil(h / 0.6))];
  b.quad('paint', '+z', (far + x1) / 2, bottom / 2, z0, x1 - far, -bottom, { tint: WALL_TINT, seg: wallSeg(x1 - far, -bottom) });
  b.quad('paint', '-z', (far + x1) / 2, (bottom - WELL.slab) / 2, z1, x1 - far, -bottom - WELL.slab, { tint: WALL_TINT, seg: wallSeg(x1 - far, -bottom) });
  b.box('varnish', x0, -WELL.slab, z1 - 0.02, x1, 0, z1, { uv: 0.5, tint: 0x7a5444, skip: 'py' });
  b.quad('varnish', '+x', x0, -WELL.slab / 2, zc, z1 - z0, WELL.slab, { uv: 0.5, tint: 0x6a4a3a });
  b.box('varnish', x0 - 0.02, -0.06, z0, x0, 0, z1, { uv: 0.5, tint: 0x7a5444 });
  // the soffit: the underside of the lobby floor slab, sloping down with the flight as it runs on aft
  {
    const len = (x0 - far) / Math.cos(Math.atan(pitch));
    const g = new THREE.PlaneGeometry(len, z1 - z0, 2, 1);
    g.rotateX(Math.PI / 2); // facing down
    g.rotateZ(Math.atan(pitch)); // the aft end lower
    const yTop = -WELL.slab;
    b.geo('paint', g, { at: [(x0 + far) / 2, yTop - ((x0 - far) / 2) * pitch, zc], tint: 0x8a826e });
  }
  // the dark end of the run under the slab
  b.quad('paint', '+x', far + 0.001, bottom / 2, zc, z1 - z0, -bottom, { tint: 0x0a0806 });

  // ---- a handrail down the flight on the port wall of the well, on brass brackets
  {
    const z = z0 + 0.065;
    const yAt = (x) => 0.88 - (x1 - x) * pitch;
    // (it starts where it dips below the floor: above it there is no wall to carry it, only the ledge)
    const xs = x1 - 0.86 / pitch;
    const xe = far + 0.2;
    b.cyl('varnish', 0.026, [xs, yAt(xs), z], [xe, yAt(xe), z], { seg: 8, segL: 4, tint: 0xc09080, uv: [1, 8] });
    b.geo('varnish', new THREE.SphereGeometry(0.03, 8, 5), { at: [xs, yAt(xs), z], tint: 0xc09080 });
    for (let x = xs - 0.3; x > xe; x -= 1.0) {
      b.cyl('metal', 0.008, [x, yAt(x) - 0.03, z0], [x, yAt(x) - 0.03, z], { tint: TINT.brass, seg: 4 });
      b.box('metal', x - 0.03, yAt(x) - 0.06, z0, x + 0.03, yAt(x), z0 + 0.008, { tint: TINT.brass });
    }
  }

  // ---- the balustrade along the open side: newels, handrail, base rail, turned balusters (one knocked out)
  {
    const z = WELL.railZ;
    const H = WELL.railH;
    const newel = (x) => {
      b.box('varnish', x - 0.05, 0, z - 0.05, x + 0.05, H + 0.05, z + 0.05, { uv: 0.5, rot: true, skip: 'ny', tint: 0xd0a888 });
      b.box('varnish', x - 0.065, H + 0.05, z - 0.065, x + 0.065, H + 0.08, z + 0.065, { uv: 0.5, tint: 0xd0a888 });
      b.geo('varnish', new THREE.SphereGeometry(0.055, 10, 6), { at: [x, H + 0.13, z], tint: 0xd0a888 });
      b.box('varnish', x - 0.06, 0, z - 0.06, x + 0.06, 0.18, z + 0.06, { uv: 0.5, skip: 'ny', tint: 0xa07c64 });
    };
    const xa = x0 + 0.06;
    const xb = x1 - 0.02;
    newel(xa);
    newel(xb);
    b.box('varnish', xa, H - 0.035, z - 0.04, xb, H + 0.03, z + 0.04, { uv: 0.5, tint: 0xd0a888, sx: 3 });
    b.box('varnish', xa, 0, z - 0.035, xb, 0.07, z + 0.035, { uv: 0.5, tint: 0x9a7a62, skip: 'ny', sx: 3 });
    const profile = [[0.022, 0], [0.022, 0.06], [0.014, 0.1], [0.026, 0.22], [0.012, 0.4], [0.012, 0.62], [0.02, 0.72], [0.014, 0.82]].map(([r, y]) => [r, 0.07 + y * ((H - 0.105) / 0.82)]);
    let i = 0;
    for (let x = xa + 0.13; x < xb - 0.08; x += 0.13, i++) {
      if (i === 9) {
        // knocked out: lying on the floor at the foot of the balustrade
        b.lathe('varnish', profile, { seg: 6, at: [x + 0.12, 0.022, z + 0.24], rot: [0, 0.5, Math.PI / 2], tint: 0xd0a888 });
        continue;
      }
      const lean = i === 10 ? 0.12 : rng.range(-0.012, 0.012);
      b.lathe('varnish', profile, { seg: 6, at: [x, 0, z], rot: [0, 0, lean], tint: 0xd0a888 });
    }
  }
}
