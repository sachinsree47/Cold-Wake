// The last lifeboat, built in BOAT-LOCAL metres: origin on the keel amidships, +X toward her bow (the ship's bow), +Y
// up, +Z outboard. Clinker-built (each strake laps over the one below it, so the side is a row of steps that catch
// the light), white outside, buff inside, a teak gunwale capping and a rubbing strake, grab lines looped along her
// side, thwarts, the stern sheets, a rudder and tiller, oars, her name and number on the bow. Full: a dozen people
// huddled under blankets in their lifebelts, an officer at the tiller with a lantern; one place left empty.

import * as THREE from 'three';
import { RNG } from '../../../core/mathx.js';
import { tubeGeo, sagLine } from './geo.js';
import { atlasRect } from '../paint.js';
import { paintVertexColours } from './deck.js';

export const HULL = {
  half: 4.3, // half length
  beam: 2.3,
  depth: 1.0, // keel to gunwale amidships
  sheer: 0.26, // the gunwale rises this much at the ends
  strakes: 7,
  thwartY: 0.6, // top of the thwarts above the keel
  thwarts: [-2.75, -1.5, 0, 1.4, 2.65],
  hookX: 3.6, // the lifting hooks (the falls' lower blocks) fore and aft
  hookY: 0.3,
};
/** The empty place: on the amidships thwart at its inboard end; the boy faces aft. */
export const SEAT = { x: 0, y: HULL.thwartY + 0.02, z: -0.6, ry: -Math.PI / 2 };

const N = 20; // stations along the hull

/** Half-breadth at the gunwale, fraction t in [-1, 1] of the half length. */
const hb = (t) => (HULL.beam / 2) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.3)), 0.55);
const keelY = (t) => 0.1 * Math.pow(Math.abs(t), 4);
const gunY = (t) => HULL.depth + HULL.sheer * t * t;
/** A point on the hull's skin: station t, height fraction s (0 keel .. 1 gunwale), side +-1. */
export function hullPoint(t, s, side, out = [0, 0, 0]) {
  const w = hb(t) * Math.pow(Math.sin((s * Math.PI) / 2), 0.62);
  out[0] = t * HULL.half;
  out[1] = keelY(t) + s * (gunY(t) - keelY(t));
  out[2] = side * w;
  return out;
}
/** Inner half width at height y above the keel amidships-ish (for placing people and thwarts). */
export function innerHalf(t, y) {
  const s = Math.min(1, Math.max(0, (y - keelY(t)) / (gunY(t) - keelY(t))));
  return hb(t) * Math.pow(Math.sin((s * Math.PI) / 2), 0.62) - 0.05;
}

function strakeGeo(k, side, lap) {
  const S = HULL.strakes;
  const pos = [];
  const uv = [];
  const idx = [];
  const p = [0, 0, 0];
  const rows = [k / S, (k + 1) / S];
  for (let i = 0; i <= N; i++) {
    const t = -1 + (2 * i) / N;
    for (let r = 0; r < 2; r++) {
      hullPoint(t, rows[r], side, p);
      // the lower edge of each strake stands proud of the one below it
      const out = r === 0 && k > 0 ? lap * Math.min(1, hb(t) * 3) : 0;
      pos.push(p[0], p[1] - (r === 0 ? 0.012 : 0), p[2] + side * out);
      uv.push(p[0] / 2, 1 - r);
    }
  }
  for (let i = 0; i < N; i++) {
    const a = i * 2;
    if (side > 0) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function innerGeo(side) {
  const pos = [];
  const uv = [];
  const idx = [];
  const p = [0, 0, 0];
  const R = 4;
  for (let i = 0; i <= N; i++) {
    const t = -1 + (2 * i) / N;
    for (let r = 0; r <= R; r++) {
      hullPoint(t, r / R, side, p);
      pos.push(p[0], p[1] + 0.02, p[2] - side * 0.025);
      uv.push(p[0] / 2, r / R);
    }
  }
  for (let i = 0; i < N; i++) {
    for (let r = 0; r < R; r++) {
      const a = i * (R + 1) + r;
      const c = a + R + 1;
      if (side > 0) idx.push(a, a + 1, c, a + 1, c + 1, c);
      else idx.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const sheerLine = (side, inset = 0, dy = 0, n = N) => {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = -1 + (2 * i) / n;
    const p = hullPoint(t, 1, side);
    out.push([p[0], p[1] + dy, p[2] - side * inset]);
  }
  return out;
};

/** Build the boat into batch `b` (boat-local). Returns { lantern: [x, y, z] } */
export function buildLifeboat(b, seed = 15) {
  const rng = new RNG(seed);
  // ---- the hull: strakes outside, the inside skin, keel, stem and sternpost
  for (const side of [-1, 1]) {
    for (let k = 0; k < HULL.strakes; k++) b.geo('boat', strakeGeo(k, side, 0.016), { tint: k === HULL.strakes - 1 ? 0xf2efe6 : 0xe8e4d8 });
    b.geo('boat', innerGeo(side), { tint: 0xa89a7c, grad: [0.45, 0.95] });
  }
  b.box('wood', -HULL.half * 0.92, -0.08, -0.05, HULL.half * 0.92, 0.04, 0.05, { uv: 1, tint: 0x5a3c22 });
  for (const dir of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 6; i++) {
      const s = i / 6;
      pts.push([dir * (HULL.half * 0.9 + Math.sin((s * Math.PI) / 2) * HULL.half * 0.1), keelY(dir) * s + s * (gunY(1) - keelY(1)) + (1 - s) * 0.0 - 0.02, 0]);
    }
    pts.push([dir * (HULL.half + 0.02), gunY(1) + 0.1, 0]);
    b.geo('wood', tubeGeo(pts, 0.05, 6, true), { tint: 0x6a4a2a });
  }
  // the bottom boards inside
  b.box('wood', -HULL.half * 0.7, 0.14, -0.42, HULL.half * 0.7, 0.17, 0.42, { uv: 1, tint: 0x5a4430, sx: 4 });

  // ---- the gunwale: a teak capping, a rubbing strake outside, the grab lines looped along both sides
  for (const side of [-1, 1]) {
    b.geo('wood', tubeGeo(sheerLine(side, 0.02, 0.0, 13), 0.04, 4), { tint: 0x8a5a34 });
    b.geo('wood', tubeGeo(sheerLine(side, -0.03, -0.12, 13), 0.032, 4), { tint: 0x4a3a2a });
    const eyes = [];
    for (let i = 0; i <= 12; i++) {
      const t = -0.82 + (1.64 * i) / 12;
      const p = hullPoint(t, 0.86, side);
      eyes.push([p[0], p[1], p[2] + side * 0.035]);
    }
    for (let i = 0; i < eyes.length - 1; i++) {
      b.geo('rope', tubeGeo(sagLine(eyes[i], eyes[i + 1], 0.16, 4), 0.011, 3), { tint: 0xc0b090 });
      b.box('paint', eyes[i][0] - 0.02, eyes[i][1] - 0.02, eyes[i][2] - 0.02, eyes[i][0] + 0.02, eyes[i][1] + 0.02, eyes[i][2] + 0.02, { tint: 0x6a6a64 });
    }
  }
  // her name and number on the bow, both sides
  for (const side of [-1, 1]) {
    const p = hullPoint(0.74, 0.7, side);
    const n = hullPoint(0.62, 0.7, side);
    void n;
    const ang = Math.atan2(hb(0.66) - hb(0.82), HULL.half * 0.16);
    const quad = (name, w, h, at) => {
      const g = new THREE.PlaneGeometry(w, h);
      const [u0, v0, u1, v1] = atlasRect(name, 2);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * (side > 0 ? uv.getX(i) : 1 - uv.getX(i)), v0 + (v1 - v0) * uv.getY(i));
      b.geo('atlas', g, { at, rot: [0, side > 0 ? -ang : Math.PI + ang, 0] });
    };
    quad('boatName', 0.7, 0.12, [p[0] - 0.2, p[1] + 0.04, p[2] + side * 0.03]);
    quad('boatNo', 0.16, 0.12, [p[0] + 0.32, p[1] + 0.04, p[2] + side * 0.024]);
  }

  // ---- thwarts, the stern sheets, knees, the rudder and tiller, oars, the lifting hooks
  for (const x of HULL.thwarts) {
    const t = x / HULL.half;
    const w = innerHalf(t, HULL.thwartY);
    b.box('wood', x - 0.12, HULL.thwartY - 0.045, -w, x + 0.12, HULL.thwartY, w, { uv: 1, tint: 0x9a6a3c });
    b.box('wood', x - 0.03, 0.17, -0.03, x + 0.03, HULL.thwartY - 0.045, 0.03, { tint: 0x6a4a2a });
  }
  {
    const x0 = -HULL.half * 0.86;
    const x1 = -3.3;
    for (const side of [-1, 1]) {
      const w = innerHalf(-0.85, HULL.thwartY);
      b.box('wood', x0, HULL.thwartY - 0.04, side > 0 ? w - 0.3 : -w, x1, HULL.thwartY, side > 0 ? w : -w + 0.3, { uv: 1, tint: 0x9a6a3c });
    }
    b.box('wood', x1 - 0.2, HULL.thwartY - 0.04, -innerHalf(-0.77, HULL.thwartY), x1, HULL.thwartY, innerHalf(-0.77, HULL.thwartY), { uv: 1, tint: 0x9a6a3c });
  }
  // rudder hung on the sternpost and the tiller over the stern sheets
  b.box('wood', -HULL.half - 0.28, 0.05, -0.025, -HULL.half - 0.02, 0.95, 0.025, { uv: 1, tint: 0x8a6038 });
  b.cyl('wood', 0.025, [-HULL.half - 0.12, 1.02, 0], [-HULL.half + 0.85, 0.98, 0.05], { seg: 6, tint: 0x9a7040 });
  // oars lying along the thwarts, a boathook
  for (const [z, x0, y] of [
    [-0.42, -2.3, 0.65],
    [-0.28, -2.6, 0.66],
    [0.36, -2.1, 0.65],
    [0.5, -2.5, 0.66],
  ]) {
    b.cyl('wood', 0.022, [x0, y, z], [x0 + 4.4, y + 0.03, z + rng.range(-0.04, 0.04)], { seg: 5, tint: 0xb08a5a });
    b.box('wood', x0 + 3.6, y - 0.008, z - 0.07, x0 + 4.4, y + 0.008, z + 0.07, { tint: 0xa07a4a });
  }
  for (const dir of [-1, 1]) {
    const x = dir * HULL.hookX;
    b.box('paint', x - 0.05, 0.14, -0.05, x + 0.05, HULL.hookY - 0.06, 0.05, { tint: 0x2a2c30 });
    b.geo('paint', new THREE.TorusGeometry(0.05, 0.014, 5, 10), { at: [x, HULL.hookY - 0.02, 0], rot: [0, Math.PI / 2, 0], tint: 0x3a3c40 });
  }

  // ---- the people
  const lantern = [-3.45, HULL.thwartY + 0.16, 0.42];
  people(b, rng, lantern);
  // the officer's lantern on the stern sheets: frame and a warm globe
  b.cyl('paint', 0.07, [lantern[0], HULL.thwartY, lantern[2]], [lantern[0], HULL.thwartY + 0.04, lantern[2]], { seg: 8, tint: 0x2a2a28 });
  b.geo('lantern', new THREE.CylinderGeometry(0.05, 0.055, 0.14, 8), { at: [lantern[0], HULL.thwartY + 0.11, lantern[2]] });
  b.lathe('paint', [[0.001, 0.0], [0.07, 0.0], [0.04, 0.05], [0.015, 0.08]], { at: [lantern[0], HULL.thwartY + 0.18, lantern[2]], seg: 8, tint: 0x2a2a28 });
  return { lantern };
}

// ------------------------------------------------------------------------------------------------ the people
const BLANKETS = [0x5a5650, 0x4a3a30, 0x2c3448, 0x6a2a24, 0x7a7262, 0x3c4a3a, 0x5a4a3a, 0x8a8070];
const COATS = [0x22242a, 0x3a3028, 0x4a4438, 0x2a3040, 0x5a4a40];
const BELT = [0xb0a280, 0xa89a7c, 0xb86a2c, 0xa85a26];
const SKIN = [0xc89a80, 0xb8866a, 0xd0a890, 0xa87860];
const HAIR = [0x2a1c12, 0x4a3420, 0x1a1410, 0x8a6a40, 0x6a6460];

/**
 * One seated, huddled figure, built in its own frame (facing +Z, origin where it sits on the thwart) and placed by
 * `m` (a Matrix4). A blanket round the shoulders open at the front over the lifebelt, a coat, arms gripping the
 * blanket closed, knees drawn up, the head bowed; a hat, a scarf or bare hair.
 */
function person(b, rng, m, o = {}) {
  const s = o.scale ?? rng.range(0.92, 1.04);
  const blanket = o.blanket ?? rng.pick(BLANKETS);
  const coat = o.coat ?? rng.pick(COATS);
  const skin = rng.pick(SKIN);
  const lean = o.lean ?? rng.range(0.2, 0.45);
  const turn = rng.range(-0.25, 0.25);
  const warm = o.warm ?? 1; // brightened by the lantern
  const tw = (c, k = warm) => new THREE.Color(c).multiplyScalar(k);
  const local = new THREE.Matrix4();
  const put = (key, g, at, rot = [0, 0, 0], sc = [1, 1, 1], tint, grad) => {
    local.compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...sc));
    const full = new THREE.Matrix4().multiplyMatrices(m, new THREE.Matrix4().makeScale(s, s, s)).multiply(new THREE.Matrix4().makeRotationY(turn)).multiply(local);
    b.geo(key, g, { matrix: full, tint, grad });
  };
  // the upper body leans forward from the hips: points in the trunk's frame
  const T =(x, y, z) => [x, y * Math.cos(lean) - z * Math.sin(lean), y * Math.sin(lean) + z * Math.cos(lean)];
  // thighs and knees (drawn up), shins down to the boards
  for (const sx of [-0.1, 0.1]) {
    put('cloth', new THREE.CapsuleGeometry(0.075, 0.3, 1, 5), [sx, 0.07, 0.2], [Math.PI / 2 - 0.25, 0, 0], [1, 1, 1], tw(coat));
  }
  // the shins, together, down to the bottom boards (mostly in the thwart's shadow)
  put('cloth', new THREE.BoxGeometry(0.27, 0.4, 0.12), [0, -0.18, 0.38], [0.15, 0, 0], [1, 1, 1], tw(coat, warm * 0.7));
  // the trunk and the lifebelt over it
  put('cloth', new THREE.SphereGeometry(0.19, 7, 5), T(0, 0.3, 0), [lean, 0, 0], [1, 1.45, 0.75], tw(coat));
  // the lifejacket's two padded blocks on the chest, showing where the blanket is held open, and its collar
  const belt = rng.pick(BELT);
  for (const sx of [-1, 1]) put('cloth', new THREE.SphereGeometry(0.1, 6, 4), T(sx * 0.075, 0.33, 0.13), [lean, 0, 0], [0.75, 1.25, 0.5], tw(belt, warm * 1.05));
  // the blanket over the shoulders and down the back to the thwart: open at the front
  const drape = new THREE.LatheGeometry(
    [
      [0.001, 0.62],
      [0.1, 0.6],
      [0.22, 0.54],
      [0.27, 0.42],
      [0.28, 0.22],
      [0.3, 0.02],
      [0.31, -0.02],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    8,
    Math.PI * 0.2,
    Math.PI * 1.6,
  );
  put('cloth', drape, T(0, 0, 0), [lean * 0.8, 0, 0], [1, 1, 0.82], tw(blanket), [0.55, 1.05]);
  // forearms gripping the blanket shut over the chest, the hands
  for (const sx of [-1, 1]) {
    put('cloth', new THREE.CapsuleGeometry(0.045, 0.2, 1, 5), T(sx * 0.08, 0.3, 0.2), [lean, sx * 1.25, Math.PI / 2], [1, 1, 1], tw(blanket, warm * 0.9));
    put('skin', new THREE.SphereGeometry(0.04, 5, 3), T(-sx * 0.04, 0.36, 0.24), [0, 0, 0], [1, 0.8, 1], tw(skin));
  }
  // the head, bowed, and what covers it
  const hy = 0.66;
  const bow = rng.range(0.2, 0.5);
  const head = T(0, hy, 0.05);
  put('skin', new THREE.SphereGeometry(0.095, 8, 6), head, [lean + bow, 0, 0], [0.92, 1.1, 1], tw(skin));
  const kind = o.hat ?? rng.pick(['cap', 'scarf', 'hair', 'hat', 'scarf', 'hair']);
  if (kind === 'cap' || kind === 'officer') {
    put('cloth', new THREE.CylinderGeometry(0.11, 0.1, 0.06, 10), [head[0], head[1] + 0.08, head[2]], [lean + bow, 0, 0], [1, 1, 1.1], tw(kind === 'officer' ? 0x1a1e2a : 0x3a3a3a));
    put('cloth', new THREE.BoxGeometry(0.16, 0.012, 0.08), [head[0], head[1] + 0.05, head[2] + 0.1], [lean + bow, 0, 0], [1, 1, 1], tw(0x101010));
    if (kind === 'officer') put('cloth', new THREE.CylinderGeometry(0.115, 0.115, 0.02, 10), [head[0], head[1] + 0.12, head[2]], [lean + bow, 0, 0], [1, 1, 1], tw(0xe8e4d8));
  } else if (kind === 'scarf') {
    put('cloth', new THREE.SphereGeometry(0.115, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.62), [head[0], head[1] + 0.005, head[2] - 0.01], [lean + bow - 0.35, 0, 0], [1, 1.12, 1.05], tw(rng.pick(BLANKETS), warm * 1.1));
  } else if (kind === 'hat') {
    put('cloth', new THREE.SphereGeometry(0.105, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.5), [head[0], head[1] + 0.03, head[2]], [lean + bow, 0, 0], [1, 0.9, 1], tw(rng.pick(COATS)));
    put('cloth', new THREE.CylinderGeometry(0.16, 0.16, 0.012, 12), [head[0], head[1] + 0.03, head[2]], [lean + bow, 0, 0], [1, 1, 1], tw(rng.pick(COATS)));
  } else {
    put('cloth', new THREE.SphereGeometry(0.1, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.55), [head[0], head[1] + 0.01, head[2] - 0.012], [lean + bow - 0.25, 0, 0], [1, 1.05, 1.05], tw(rng.pick(HAIR)));
  }
}

function people(b, rng, lantern) {
  const spots = [];
  // on the thwarts (the amidships one keeps its inboard place empty), facing aft
  for (const x of HULL.thwarts) {
    const w = innerHalf(x / HULL.half, HULL.thwartY);
    const zs = x === 0 ? [0.0, w - 0.32] : w > 0.75 ? [-w + 0.32, 0.02, w - 0.32] : [-w + 0.28, w - 0.28];
    for (const z of zs) spots.push({ x: x + 0.02, z, ry: -Math.PI / 2 + rng.range(-0.3, 0.3) });
  }
  // two more on the stern sheets, facing in
  spots.push({ x: -3.6, z: -0.5, ry: Math.PI * 0.1, hat: 'scarf' });
  // keep a dozen
  const keep = spots.slice(0, 12);
  const m = new THREE.Matrix4();
  for (const sp of keep) {
    const d = Math.hypot(sp.x - lantern[0], sp.z - lantern[2]);
    const warm = 1 + 0.5 * Math.max(0, 1 - d / 2.2);
    m.compose(new THREE.Vector3(sp.x, HULL.thwartY, sp.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, sp.ry, 0)), new THREE.Vector3(1, 1, 1));
    person(b, rng, m, { warm, hat: sp.hat });
  }
  // the officer at the tiller, in his greatcoat and cap, facing forward over them
  m.compose(new THREE.Vector3(-3.75, HULL.thwartY, 0.38), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2 - 0.4, 0)), new THREE.Vector3(1, 1, 1));
  person(b, rng, m, { hat: 'officer', coat: 0x1a1e2a, blanket: 0x1a1e2a, lean: 0.12, warm: 1.4, scale: 1.04 });
  void paintVertexColours;
  return keep.length + 1;
}
