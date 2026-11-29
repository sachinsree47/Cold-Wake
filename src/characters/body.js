// Procedural body for Humanoid: outfits from a preset + seed, shaped low-poly segment meshes on the rig joints,
// and the canvas-painted textures that carry the detail (garments, shoes, hats). The head and face live in head.js,
// the hair in hair.js, the hands in hands.js, the lifebelt / contact shadow / wet cloth in extras.js.
//
// Sharing: geometries, textures and materials live in reference-counted caches keyed by what they depend on
// (body shape for geometry, outfit colours for textures), so a crowd of passengers costs little. Each figure holds
// a Lease and releases everything it took in dispose(); a resource is freed when its last user lets go
// (cacheStats() reports how many are alive, for the contract tests).
// The two hero variants have their own shape keys ('hero:m', 'hero:f'): nothing of one is ever reused for the other.
//
// Segment layout (rig space, reference 1.78 m figure facing +Z): every segment is a loft of elliptical rings along
// the bone, with rounded, overlapping ends so bent joints never open. Loft UVs: u runs around the segment with the
// FRONT (+Z) at u = 0.5 and his right side (-X) at u = 0.25; v runs along the bone. Textures of one garment are shared
// by several segments (the torso texture spans pelvis + abdomen + chest by bind-pose height), so seams line up.
// Because every garment texture is laid out by REST HEIGHT, the wet line (extras.js) needs no extra vertex data.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeCanvasTexture, paintStreaks, paintBlotches, hexCss } from '../core/textures.js';
import { RNG, lerp, smoothstep } from '../core/mathx.js';
import { J, JOINTS, PARENT, CHILD_RIG } from './rig.js';
import { TAU, loft, weldSeam, merge, widen, mirrorRings, sampleTable } from './geo.js';
import { buildHead, paintFace, paintNeck, tileGrain } from './head.js';
import { buildHair, buildLongHair, paintHair, paintHairAlpha } from './hair.js';
import { buildHandsGeometry, makeHandBones, paintHand } from './hands.js';
import { buildLifebelt, paintLifebelt, chestPoint, BELT_FRONT, beltTop } from './extras.js';

export const REF_HEIGHT = 1.78;

// --------------------------------------------------------------------------------------- shared caches

class SharedCache {
  constructor() {
    this.map = new Map();
  }
  acquire(key, make) {
    let e = this.map.get(key);
    if (!e) {
      e = { value: make(), refs: 0 };
      this.map.set(key, e);
    }
    e.refs++;
    return e.value;
  }
  release(key) {
    const e = this.map.get(key);
    if (!e || --e.refs > 0) return;
    e.value.dispose();
    this.map.delete(key);
  }
}

const GEOMETRY = new SharedCache();
const TEXTURES = new SharedCache();
const MATERIALS = new SharedCache();

/** Number of live entries in the shared caches (contract tests: dispose() must give everything back). */
export const cacheStats = () => ({ geometries: GEOMETRY.map.size, textures: TEXTURES.map.size, materials: MATERIALS.map.size });

/** Records what one figure took from the caches so dispose() can give it all back. */
export class Lease {
  constructor() {
    this.items = [];
  }
  geometry(key, make) {
    this.items.push([GEOMETRY, key]);
    return GEOMETRY.acquire(key, make);
  }
  texture(key, w, h, paint) {
    this.items.push([TEXTURES, key]);
    return TEXTURES.acquire(key, () => makeCanvasTexture(null, w, h, paint, { wrap: 'repeat', anisotropy: 4 }));
  }
  /** kind: 'lambert' | 'phong'. The material takes a lease on its texture through this lease. */
  material(key, kind, map, extra = {}) {
    this.items.push([MATERIALS, key]);
    return MATERIALS.acquire(key, () => {
      const opts = { map, ...extra };
      return kind === 'phong' ? new THREE.MeshPhongMaterial(opts) : new THREE.MeshLambertMaterial(opts);
    });
  }
  /** Any other shared material (the contact shadow's shader). */
  sharedMaterial(key, make) {
    this.items.push([MATERIALS, key]);
    return MATERIALS.acquire(key, make);
  }
  release() {
    for (const [cache, key] of this.items) cache.release(key);
    this.items.length = 0;
  }
}

// ------------------------------------------------------------------------------------------- geometry

// Torso texture spans this bind-pose height range (pelvis bottom .. chest top); the strip above 1.535 is the collar.
const TORSO_V = [0.84, 1.58];
const COLLAR_V = [1.542, 1.556, 1.576];

/** Passengers and crew: the original builds. */
function torsoRings(female) {
  const chest = female
    ? [[-0.05, 0.12, 0.086, 0, 0], [0, 0.128, 0.094, 0, 0.003], [0.05, 0.14, 0.118, 0, 0.018], [0.09, 0.146, 0.12, 0, 0.02], [0.13, 0.15, 0.1, 0, 0.008], [0.17, 0.153, 0.09, 0, 0], [0.198, 0.145, 0.082, 0, -0.005], [0.222, 0.115, 0.068, 0, -0.008], [0.242, 0.075, 0.055, 0, -0.008], [0.256, 0.048, 0.046, 0, -0.008]]
    : [[-0.05, 0.138, 0.094, 0, 0], [0, 0.152, 0.103, 0, 0.003], [0.06, 0.166, 0.112, 0, 0.008], [0.12, 0.176, 0.11, 0, 0.006], [0.17, 0.182, 0.1, 0, 0], [0.205, 0.175, 0.09, 0, -0.005], [0.228, 0.14, 0.076, 0, -0.008], [0.245, 0.09, 0.062, 0, -0.008], [0.26, 0.056, 0.052, 0, -0.008]];
  const abdomen = female
    ? [[-0.04, 0.15, 0.1], [0.04, 0.127, 0.087, 0, 0.002], [0.11, 0.122, 0.086, 0, 0.003], [0.19, 0.13, 0.09]]
    : [[-0.04, 0.152, 0.1], [0.04, 0.147, 0.099, 0, 0.003], [0.11, 0.146, 0.1, 0, 0.004], [0.19, 0.15, 0.1]];
  const pelvis = female
    ? [[-0.155, 0.02, 0.02, 0, 0.01], [-0.14, 0.12, 0.085, 0, 0.005], [-0.1, 0.172, 0.112], [-0.05, 0.176, 0.113], [0.02, 0.162, 0.102], [0.09, 0.138, 0.092], [0.15, 0.13, 0.09]]
    : [[-0.155, 0.02, 0.02, 0, 0.01], [-0.14, 0.11, 0.08, 0, 0.005], [-0.1, 0.156, 0.1], [-0.05, 0.166, 0.105], [0.02, 0.158, 0.1], [0.09, 0.15, 0.099], [0.15, 0.149, 0.1]];
  return { chest, abdomen, pelvis };
}

const LIMBS = {
  upper: [[0.03, 0.0006, 0.0006], [0.024, 0.03, 0.034], [0.004, 0.047, 0.05], [-0.05, 0.049, 0.047], [-0.14, 0.046, 0.044], [-0.24, 0.04, 0.038], [-0.29, 0.037, 0.035], [-0.32, 0.026, 0.026], [-0.335, 0.006, 0.006]],
  fore: [[0.04, 0.006, 0.006], [0.03, 0.032, 0.032], [0, 0.04, 0.037], [-0.06, 0.043, 0.039], [-0.17, 0.034, 0.029], [-0.24, 0.027, 0.022], [-0.262, 0.024, 0.02], [-0.272, 0.006, 0.006]],
  thigh: [[0.078, 0.01, 0.01], [0.062, 0.07, 0.07], [0.03, 0.088, 0.086], [-0.04, 0.088, 0.085, 0, 0.004], [-0.2, 0.072, 0.07, 0, 0.004], [-0.36, 0.056, 0.055], [-0.42, 0.05, 0.05], [-0.45, 0.034, 0.034], [-0.462, 0.006, 0.006]],
  shin: [[0.042, 0.008, 0.008], [0.03, 0.046, 0.046], [0, 0.052, 0.05], [-0.08, 0.054, 0.056, 0, -0.01], [-0.2, 0.045, 0.046, 0, -0.006], [-0.33, 0.035, 0.035], [-0.41, 0.032, 0.032], [-0.44, 0.028, 0.028], [-0.452, 0.006, 0.006]],
  trouserShin: [[0.042, 0.008, 0.008], [0.03, 0.05, 0.05], [0, 0.056, 0.054], [-0.08, 0.057, 0.058, 0, -0.008], [-0.2, 0.052, 0.052, 0, -0.004], [-0.33, 0.05, 0.05], [-0.41, 0.05, 0.05], [-0.44, 0.049, 0.049], [-0.452, 0.006, 0.006]],
  // neck joint frame; the head joint sits at (0, 0.12, 0.017)
  neck: [[-0.05, 0.062, 0.06], [-0.01, 0.058, 0.058, 0, 0.001], [0.03, 0.055, 0.056, 0, 0.004], [0.07, 0.054, 0.055, 0, 0.009], [0.105, 0.053, 0.054, 0, 0.013], [0.13, 0.03, 0.03, 0, 0.015]],
};
const NECK_V = [-0.05, 0.13];

// The two heroes. One skeleton (the man's rig): the woman differs only in the shape of the meshes. Radii are final
// (cloth included). The upper-arm rings are centred INSIDE the shoulder joint, by more for the woman, which is what
// gives her the narrower shoulders on the same joints.
const HERO = {
  'hero:m': {
    pelvis: [[-0.134, 0.012, 0.03, 0, 0.01], [-0.122, 0.045, 0.062, 0, 0.006], [-0.105, 0.088, 0.086, 0, 0.001], [-0.085, 0.132, 0.099, 0, -0.003], [-0.06, 0.17, 0.106, 0, -0.003], [-0.02, 0.168, 0.107, 0, -0.002], [0.03, 0.162, 0.104], [0.085, 0.156, 0.101], [0.14, 0.153, 0.1]],
    abdomen: [[-0.045, 0.152, 0.1], [0.0, 0.152, 0.1, 0, 0.002], [0.045, 0.153, 0.101, 0, 0.004], [0.1, 0.155, 0.104, 0, 0.005], [0.15, 0.159, 0.107, 0, 0.005], [0.195, 0.16, 0.108, 0, 0.004]],
    chest: [[-0.055, 0.159, 0.108, 0, 0.004], [0.0, 0.162, 0.111, 0, 0.005], [0.05, 0.169, 0.116, 0, 0.009], [0.1, 0.176, 0.118, 0, 0.009], [0.145, 0.182, 0.11, 0, 0.004], [0.178, 0.19, 0.1, 0, -0.002], [0.198, 0.178, 0.09, 0, -0.006], [0.216, 0.146, 0.08, 0, -0.009], [0.236, 0.1, 0.071, 0, -0.01], [0.255, 0.074, 0.066, 0, -0.01]],
    upper: [[0.013, 0.0006, 0.0006, -0.012, -0.012], [0.009, 0.02, 0.023, -0.013, -0.012], [-0.003, 0.034, 0.038, -0.012, -0.012], [-0.018, 0.043, 0.046, -0.011, -0.011], [-0.036, 0.048, 0.05, -0.01, -0.009], [-0.05, 0.049, 0.051, -0.009, -0.007], [-0.11, 0.047, 0.048, -0.005, 0], [-0.19, 0.042, 0.042, -0.001, 0.001], [-0.26, 0.039, 0.039], [-0.3, 0.038, 0.038], [-0.328, 0.027, 0.027], [-0.342, 0.006, 0.006]],
    fore: [[0.04, 0.006, 0.006], [0.03, 0.034, 0.034], [0.0, 0.043, 0.042], [-0.028, 0.047, 0.045, 0, 0.001], [-0.043, 0.046, 0.044], [-0.052, 0.04, 0.038], [-0.11, 0.038, 0.035], [-0.18, 0.029, 0.031], [-0.235, 0.0235, 0.028], [-0.264, 0.021, 0.029], [-0.275, 0.01, 0.012]],
    thigh: [[0.085, 0.01, 0.01, -0.008, -0.004], [0.068, 0.064, 0.07, -0.008, -0.006], [0.03, 0.083, 0.092, -0.008, -0.008], [-0.03, 0.087, 0.094, -0.008, -0.003], [-0.12, 0.079, 0.083, -0.005, 0.003], [-0.22, 0.068, 0.072, -0.001, 0.003], [-0.32, 0.061, 0.064], [-0.405, 0.058, 0.06], [-0.44, 0.048, 0.05], [-0.458, 0.006, 0.006]],
    shin: [[0.045, 0.008, 0.008], [0.03, 0.044, 0.046], [0.0, 0.054, 0.057], [-0.07, 0.056, 0.06, 0, -0.006], [-0.18, 0.054, 0.057, 0, -0.004], [-0.3, 0.052, 0.054], [-0.365, 0.052, 0.054], [-0.38, 0.053, 0.055], [-0.386, 0.034, 0.036], [-0.425, 0.03, 0.032], [-0.452, 0.006, 0.006]],
    neck: 1.08,
    foot: null,
    hand: [1, 1],
    collar: { gap: 0.07, stand: [0.02, 0.017], leaf: [0.004, 0.004], lift: 0.004, ends: 0.85 },
  },
  'hero:f': {
    pelvis: [[-0.114, 0.012, 0.03, 0, 0.01], [-0.104, 0.045, 0.064, 0, 0.006], [-0.09, 0.09, 0.088, 0, 0.001], [-0.072, 0.14, 0.102, 0, -0.004], [-0.045, 0.176, 0.111, 0, -0.006], [-0.005, 0.172, 0.112, 0, -0.004], [0.04, 0.158, 0.104, 0, -0.002], [0.085, 0.14, 0.094], [0.13, 0.13, 0.088], [0.16, 0.128, 0.087]],
    abdomen: [[-0.045, 0.136, 0.092], [0.0, 0.13, 0.088, 0, 0.002], [0.035, 0.129, 0.087, 0, 0.003], [0.08, 0.132, 0.09, 0, 0.004], [0.13, 0.138, 0.096, 0, 0.006], [0.19, 0.142, 0.1, 0, 0.008]],
    chest: [[-0.055, 0.14, 0.098, 0, 0.006], [0.0, 0.143, 0.104, 0, 0.008], [0.045, 0.148, 0.116, 0, 0.016], [0.085, 0.152, 0.12, 0, 0.02], [0.125, 0.153, 0.106, 0, 0.011], [0.16, 0.158, 0.094, 0, 0.003], [0.18, 0.162, 0.088, 0, -0.002], [0.198, 0.15, 0.082, 0, -0.005], [0.214, 0.122, 0.074, 0, -0.008], [0.23, 0.088, 0.065, 0, -0.009], [0.246, 0.064, 0.057, 0, -0.01], [0.258, 0.052, 0.051, 0, -0.01]],
    upper: [[0.013, 0.0006, 0.0006, -0.03, -0.01], [0.009, 0.017, 0.02, -0.031, -0.01], [-0.003, 0.029, 0.033, -0.031, -0.01], [-0.018, 0.036, 0.039, -0.03, -0.009], [-0.036, 0.04, 0.042, -0.029, -0.008], [-0.05, 0.041, 0.043, -0.029, -0.006], [-0.11, 0.039, 0.04, -0.022, 0], [-0.19, 0.035, 0.035, -0.011], [-0.26, 0.032, 0.032, -0.003], [-0.3, 0.031, 0.031], [-0.328, 0.023, 0.023], [-0.342, 0.006, 0.006]],
    fore: [[0.04, 0.006, 0.006], [0.03, 0.029, 0.029], [0.0, 0.037, 0.036], [-0.028, 0.041, 0.039], [-0.043, 0.04, 0.038], [-0.052, 0.034, 0.032], [-0.11, 0.032, 0.03], [-0.18, 0.025, 0.027], [-0.235, 0.0205, 0.0245], [-0.264, 0.0185, 0.0255], [-0.275, 0.009, 0.011]],
    thigh: [[0.085, 0.01, 0.01, -0.005, -0.004], [0.068, 0.068, 0.07, -0.005, -0.006], [0.03, 0.088, 0.094, -0.005, -0.008], [-0.03, 0.093, 0.097, -0.005, -0.004], [-0.12, 0.086, 0.087, -0.003, 0.001], [-0.22, 0.078, 0.079, -0.001], [-0.32, 0.073, 0.074], [-0.405, 0.071, 0.072], [-0.44, 0.056, 0.056], [-0.458, 0.006, 0.006]],
    shin: [[0.045, 0.008, 0.008], [0.03, 0.056, 0.056], [0.0, 0.068, 0.069], [-0.1, 0.071, 0.072], [-0.22, 0.073, 0.074], [-0.33, 0.074, 0.075], [-0.358, 0.075, 0.076], [-0.364, 0.031, 0.033], [-0.425, 0.027, 0.029], [-0.452, 0.006, 0.006]],
    neck: 0.8,
    foot: [0.9, 0.95, 0.92],
    hand: [0.9, 0.9],
    collar: { gap: 0.42, stand: [0.006, 0.004], leaf: [0.021, 0.03], lift: 0.0035 },
  },
};

/**
 * Everything about the SHAPE of an outfit's body: final ring tables, side counts and the cache keys that tell two
 * different shapes apart.
 */
function shapeOf(o) {
  const sex = o.female ? 'f' : 'm';
  const h = HERO[o.key];
  if (h) {
    const k = o.key;
    return {
      keys: { torso: k, arm: k, leg: k, misc: k }, head: sex, detail: 2, pelvis: h.pelvis, abdomen: h.abdomen, chest: h.chest, torsoSides: 16,
      upperL: h.upper, upperR: mirrorRings(h.upper), fore: h.fore, armSides: 12, thighL: h.thigh, thighR: mirrorRings(h.thigh), shin: h.shin, legSides: 12, thighSides: 16,
      neck: widen(LIMBS.neck, h.neck), neckSides: 12, foot: h.foot, footSides: 10, hand: h.hand, collar: h.collar,
    };
  }
  const b = Math.round(o.build * 20) / 20;
  const bulky = o.top === 'overcoat' || o.top === 'coat' ? 0.012 : o.top === 'suit' || o.top === 'uniform' || o.top === 'jacket' ? 0.006 : 0.002;
  const tr = torsoRings(o.female);
  const armW = (o.female ? 0.88 : 1) * b ** 0.5;
  const sleevePad = o.sleeves === 'rolled' ? 0.004 : bulky + 0.004;
  const upper = widen(LIMBS.upper, armW, sleevePad);
  const foreRings = o.sleeves === 'rolled' ? LIMBS.fore.map((r, i) => (i >= 1 && i <= 3 ? [r[0], r[1] + 0.012 - i * 0.002, r[2] + 0.012 - i * 0.002] : r)) : widen(LIMBS.fore, 1, sleevePad);
  const legW = (o.female ? 0.92 : 1) * b ** 0.6;
  const trousers = o.legs === 'trousers';
  let thigh = widen(LIMBS.thigh, legW, trousers ? 0.008 : 0);
  let shin = widen(trousers && !o.socks ? LIMBS.trouserShin : LIMBS.shin, legW);
  let upperL = upper;
  let fore = widen(foreRings, armW);
  let trunk = { pelvis: widen(tr.pelvis, b, bulky), abdomen: widen(tr.abdomen, b, bulky), chest: widen(tr.chest, b, bulky) };
  if (o.child) {
    // a child: slim limbs, the legs shortened along the bone to the child's skeleton (CHILD_RIG.leg), a narrow
    // trunk with little shape to it (no waist, a flat chest), shoulders that slope
    const k = CHILD_RIG.leg / 0.425;
    const along = (rings, f) => rings.map((r) => [r[0] * f, ...r.slice(1)]);
    thigh = along(widen(LIMBS.thigh, 0.82, 0.008), k);
    shin = along(widen(LIMBS.shin, 0.8), k);
    upperL = widen(LIMBS.upper, 0.8, sleevePad);
    fore = widen(foreRings, 0.8);
    trunk = {
      pelvis: widen(tr.pelvis, 0.8, bulky),
      abdomen: widen(tr.abdomen, 0.82, bulky),
      chest: tr.chest.map((r, i) => [r[0], r[1] * (i >= tr.chest.length - 3 ? 0.84 : 0.8) + bulky, r[2] * 0.82 + bulky, r[3] || 0, r[4] || 0]),
    };
  }
  const ck = o.child ? ':child' : '';
  return {
    keys: { torso: `${sex}:${b}:${bulky}${ck}`, arm: `${sex}:${b}:${o.sleeves}:${sleevePad}${ck}`, leg: `${sex}:${b}:${trousers}:${!!o.socks}${ck}`, misc: sex + ck },
    // (a child: the softer jaw of the woman's head, and a bare shin in a sock below the shorts)
    head: o.child ? 'f' : sex, detail: 1, pelvis: trunk.pelvis, abdomen: trunk.abdomen, chest: trunk.chest, torsoSides: 12,
    upperL, upperR: upperL, fore, armSides: 8,
    thighL: thigh, thighR: thigh, shin, legSides: 8, thighSides: 8,
    neck: widen(LIMBS.neck, o.child ? 0.78 : o.female ? 0.86 : 0.96), neckSides: 8, foot: o.female ? [0.9, 0.95, 0.92] : o.child ? [0.9, 0.9, 0.86] : null, footSides: 8,
    hand: o.female ? [0.9, 0.9] : o.child ? [0.8, 0.84] : [1, 1], collar: null,
  };
}

const TORSO_SQ = { pelvis: 2.3, abdomen: 2.3, chest: 2.4 };
// bind heights of the three trunk joints (rig.js: the same on every rig)
const TRUNK_Y = { pelvis: 0.985, abdomen: 1.105, chest: 1.27 };
const _g = [];

/** Girth (metres round the trunk) of a shape at a bind height: lets a painter place things by real distance. */
function girthOf(S) {
  const norm = (rings) => rings.map((r) => [r[0], r[1], r[2]]);
  const parts = { pelvis: norm(S.pelvis), abdomen: norm(S.abdomen), chest: norm(S.chest) };
  return (m) => {
    const part = m >= 1.24 ? 'chest' : m >= 1.09 ? 'abdomen' : 'pelvis';
    sampleTable(parts[part], m - TRUNK_Y[part], _g);
    return TAU * Math.sqrt((_g[0] * _g[0] + _g[1] * _g[1]) / 2) * 1.035;
  };
}

/**
 * A shirt collar round the neck base, open at the front, part of the chest mesh. Two strips, each wound one way:
 * the STAND (a band standing up round the neck: the man's band collar) and the LEAF (cloth folded down from the top
 * of the stand to lie on the chest: the woman's flat collar). A strip narrower than 8 mm is left out.
 * spec: { gap: radians left open each side of the front, stand: [back, front] height, leaf: [back, front] width,
 * lift }. Chest joint frame; UVs go to the collar strip of the torso texture.
 */
function buildCollar(chest, spec, tv) {
  const n = 17;
  const top = chest[chest.length - 1];
  const yb = top[0] - 0.003;
  const rx = top[1] + 0.003;
  const rz = top[2] + 0.003;
  const cz = top[4] || 0;
  const V = (m) => (m - tv.v0) / (tv.v1 - tv.v0);
  const vs = [COLLAR_V[0], COLLAR_V[1], (COLLAR_V[1] + COLLAR_V[2]) / 2, COLLAR_V[2]].map((m) => V(m + tv.bind));
  const p = [0, 0, 0];
  const q = [0, 0, 0];
  const rowsOf = [[], [], [], []]; // bottom of the stand, its top (the fold), the middle of the leaf, its edge
  const us = [];
  for (let i = 0; i < n; i++) {
    const phi = spec.gap + (i / (n - 1)) * (TAU - 2 * spec.gap); // 0 = front, + toward his left
    const front = smoothstep(0.45, 1, Math.abs(Math.cos(phi / 2)));
    const end = smoothstep(0, 0.16, Math.min(phi - spec.gap, TAU - spec.gap - phi)); // the two ends are rounded off
    const sn = Math.sin(phi);
    const cs = Math.cos(phi);
    const stand = lerp(spec.stand[0], spec.stand[1], front) * lerp(spec.ends ?? 0.55, 1, end);
    const leaf = lerp(spec.leaf[0], spec.leaf[1], front) * lerp(0.45, 1, end);
    rowsOf[0].push([rx * sn, yb, cz + rz * cs]);
    rowsOf[1].push([(rx + 0.003) * sn, yb + stand, cz + (rz + 0.003) * cs]);
    // the leaf lies on the body: walk down the chest surface from the neck until its width is used up
    const a = Math.PI + phi;
    let y = yb + 0.004;
    let len = 0;
    let mid = null;
    chestPoint(chest, TORSO_SQ.chest, a, y, spec.lift, q);
    p[0] = q[0];
    p[1] = q[1];
    p[2] = q[2];
    while (len < leaf && y > chest[1][0]) {
      y -= 0.002;
      chestPoint(chest, TORSO_SQ.chest, a, y, spec.lift, p);
      len += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      q[0] = p[0];
      q[1] = p[1];
      q[2] = p[2];
      if (!mid && len >= leaf * 0.5) mid = [p[0], p[1] + 0.0025, p[2]];
    }
    rowsOf[2].push(mid || [p[0], p[1], p[2]]);
    rowsOf[3].push([p[0], p[1], p[2]]);
    us.push(0.03 + 0.94 * (i / (n - 1)));
  }
  const pos = [];
  const uv = [];
  const index = [];
  /** One strip over the given rows; `up` = how much "up" counts as the visible side (0: outward only). */
  const strip = (rows, up) => {
    const base = pos.length / 3;
    for (const r of rows) {
      for (let i = 0; i < n; i++) {
        pos.push(...rowsOf[r][i]);
        uv.push(us[i], vs[r]);
      }
    }
    const first = index.length;
    for (let k = 0; k < rows.length - 1; k++) {
      for (let i = 0; i < n - 1; i++) {
        const a = base + k * n + i;
        const b = a + n;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    // one vote for the whole strip
    const A = new THREE.Vector3();
    const B = new THREE.Vector3();
    const C = new THREE.Vector3();
    const N = new THREE.Vector3();
    let vote = 0;
    for (let i = first; i < index.length; i += 3) {
      A.fromArray(pos, index[i] * 3);
      B.fromArray(pos, index[i + 1] * 3);
      C.fromArray(pos, index[i + 2] * 3);
      N.crossVectors(B.sub(A), C.sub(A)).normalize();
      const l = Math.hypot(A.x, A.z - cz) || 1;
      vote += (N.x * A.x + N.z * (A.z - cz)) / l + N.y * up;
    }
    if (vote < 0) {
      for (let i = first; i < index.length; i += 3) {
        const t = index[i + 1];
        index[i + 1] = index[i + 2];
        index[i + 2] = t;
      }
    }
  };
  if (Math.max(...spec.stand) >= 0.008) strip([0, 1], 0);
  if (Math.max(...spec.leaf) >= 0.008) strip([1, 2, 3], 1.5);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// Hat profiles (r, y) in the head frame, revolved and stretched front-to-back to fit the head.
const HATS = {
  bowler: { band: [0.62, 0.8], prof: [[0.001, 0.205], [0.045, 0.202], [0.075, 0.19], [0.092, 0.165], [0.098, 0.13], [0.1, 0.098], [0.102, 0.088], [0.135, 0.084], [0.148, 0.094], [0.146, 0.08], [0.1, 0.076], [0.093, 0.082]] },
  homburg: { band: [0.6, 0.78], prof: [[0.001, 0.2], [0.03, 0.196], [0.062, 0.21], [0.086, 0.2], [0.097, 0.16], [0.1, 0.1], [0.102, 0.09], [0.145, 0.086], [0.16, 0.1], [0.155, 0.08], [0.1, 0.077], [0.093, 0.082]] },
  flatcap: { band: [0.75, 0.95], prof: [[0.001, 0.17], [0.07, 0.168], [0.105, 0.155], [0.112, 0.13], [0.1, 0.1], [0.094, 0.09], [0.088, 0.094]], z: 0.02, zs: 1.28 },
  widebrim: { band: [0.42, 0.6], prof: [[0.001, 0.19], [0.07, 0.186], [0.094, 0.165], [0.1, 0.12], [0.104, 0.105], [0.22, 0.1], [0.245, 0.09], [0.22, 0.092], [0.1, 0.097]], tilt: -0.12 },
  peaked: { band: [0.58, 0.82], prof: [[0.001, 0.185], [0.11, 0.182], [0.122, 0.17], [0.108, 0.14], [0.1, 0.112], [0.099, 0.088], [0.093, 0.084]] },
  // Tom's school cap: sized to the child's skull (his hair is 0.154 wide, 0.196 deep in the head frame), the crown only
  // just over the hair, sitting on the head above the ears, a short peak in front only
  schoolcap: { band: [0.72, 0.95], prof: [[0.001, 0.166], [0.055, 0.165], [0.079, 0.156], [0.087, 0.137], [0.086, 0.113], [0.083, 0.096], [0.081, 0.089], [0.077, 0.092]], z: -0.006, zs: 1.22 },
};

function buildHat(kind, female) {
  const H = HATS[kind];
  const k = female ? 0.95 : 1;
  const pts = H.prof.map(([r, y]) => new THREE.Vector2(r, y));
  const crown = new THREE.LatheGeometry(pts, 14, Math.PI, TAU);
  const parts = [crown];
  // flat cap and peaked cap get a stiff peak in front; its UVs sit in the dark strip at the top of the texture
  if (kind === 'flatcap' || kind === 'peaked' || kind === 'schoolcap') {
    const P = {
      peaked: [[0.098, 0.09], [0.162, 0.066], [0.164, 0.06], [0.098, 0.084]],
      flatcap: [[0.1, 0.098], [0.158, 0.086], [0.158, 0.08], [0.1, 0.092]],
      schoolcap: [[0.082, 0.092], [0.12, 0.082], [0.12, 0.078], [0.082, 0.087]],
    }[kind];
    const peakPts = P.map(([r, y]) => new THREE.Vector2(r, y));
    const half = kind === 'schoolcap' ? 0.8 : 1.05;
    const peak = new THREE.LatheGeometry(peakPts, 8, -half, 2 * half);
    const uv = peak.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 0.97 + uv.getY(i) * 0.03);
    parts.push(peak);
  }
  const g = merge(parts);
  g.scale(k, 1, (H.zs ?? 1.2) * k);
  if (H.tilt) g.rotateX(H.tilt);
  g.translate(0, 0, (H.z ?? 0) - 0.006);
  g.computeVertexNormals();
  return g;
}

function buildFoot(shoe, sides) {
  const w = shoe ? 1.06 : 0.93;
  const rings = [[-0.072, 0.02, 0.02, 0, -0.052], [-0.064, 0.034, 0.036, 0, -0.039], [-0.035, 0.04, 0.052, 0, -0.023], [0.01, 0.043, 0.05, 0, -0.025], [0.06, 0.047, 0.036, 0, -0.039], [0.11, 0.049, 0.027, 0, -0.048], [0.155, 0.044, 0.02, 0, -0.055], [0.183, 0.033, 0.014, 0, -0.061], [0.198, 0.012, 0.007, 0, -0.068]];
  return loft(
    rings.map(([z, rx, rz, cx, cz]) => [z * (shoe ? 1.04 : 1), rx * w, rz * (shoe ? 1.05 : 1), cx, cz]),
    { sides, sq: 2.6, axis: 'z', v0: -0.075, v1: 0.2 },
  );
}

/**
 * A child's face from an adult head (positions and the jaw morph alike, head joint frame, the eyes at y ~ 0.012):
 * the lower face shorter, the cheeks fuller, the chin smaller and further back. The brow, the crown and the ears
 * (where the hair and the cap sit) are left as they are.
 */
function childHead(g) {
  const f = (a) => {
    for (let i = 0; i < a.count; i++) {
      let x = a.getX(i);
      let y = a.getY(i);
      let z = a.getZ(i);
      if (y < 0.01) {
        const t = Math.min(1, (0.01 - y) / 0.09);
        y = 0.01 - (0.01 - y) * 0.84;
        x *= 1 + 0.11 * Math.sin(Math.PI * Math.min(1, t * 1.15)) * (z > 0 ? 1 : 0.4);
        z *= 1 - 0.07 * t;
      }
      a.setXYZ(i, x, y, z);
    }
  };
  f(g.attributes.position);
  for (const m of g.morphAttributes.position || []) f(m);
  // (the normals are kept: buildHead blends them by hand and the change of shape is small)
  g.computeBoundingBox();
  return g;
}

/** Rig offsets used to map the arm / leg textures continuously across two segments. */
function limbV(rig) {
  const up = rig.len[J.armL];
  const lo = rig.len[J.thighL];
  // along-limb coordinate s: 0 at the upper joint; texture covers s in [-0.06, 0.64] (arms) / [-0.08, 0.88] (legs)
  return {
    upper: { v0: 0.06 - 0.7, v1: 0.06 },
    fore: { v0: up + 0.06 - 0.7, v1: up + 0.06 },
    thigh: { v0: 0.08 - 0.96, v1: 0.08 },
    shin: { v0: lo + 0.08 - 0.96, v1: lo + 0.08 },
  };
}

// ----------------------------------------------------------------------------------- deformable skirt
// Skirts and long coats are one ring mesh on the hips joint whose rings wrap around the legs every frame
// (convex hull of the skirt's rest ellipse and the leg cross-sections at that height), so a stride shows through.

export class SkirtMesh {
  constructor(rig, spec, material) {
    this.rig = rig;
    this.spec = spec;
    this.sides = 14;
    this.rows = 7;
    const n = this.rows * (this.sides + 1);
    this.geometry = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const uv = new Float32Array(n * 2);
    const index = [];
    for (let i = 0; i < this.rows; i++) {
      for (let j = 0; j <= this.sides; j++) {
        const k = i * (this.sides + 1) + j;
        uv[k * 2] = j / this.sides;
        uv[k * 2 + 1] = 1 - i / (this.rows - 1);
        if (i < this.rows - 1 && j < this.sides) {
          const d = k + this.sides + 1;
          index.push(k, d, k + 1, k + 1, d, d + 1);
        }
      }
    }
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geometry.setIndex(index);
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.name = 'skirt';
    this.legs = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  }

  /** Re-wrap around the legs of the pose (hips-local leg chain from the joint rotations). */
  update(pose) {
    const { rig, spec, sides, rows, pos } = this;
    const off = rig.offsets;
    const q = new THREE.Quaternion();
    for (let s = 0; s < 2; s++) {
      const t = s === 0 ? J.thighL : J.thighR;
      const hip = this.legs[s * 3].copy(off[t]);
      q.copy(pose.q[t]);
      const knee = this.legs[s * 3 + 1].copy(off[t + 1]).applyQuaternion(q).add(hip);
      q.multiply(pose.q[t + 1]);
      this.legs[s * 3 + 2].copy(off[t + 2]).applyQuaternion(q).add(knee);
    }
    const lt = off[J.shinL].length();
    const ls = off[J.footL].length();
    const P = new THREE.Vector3();
    for (let i = 0; i < rows; i++) {
      const f = i / (rows - 1);
      const y = spec.top + (spec.hem - spec.top) * f;
      const fe = f ** 0.8;
      const rx = spec.r0[0] + (spec.r1[0] - spec.r0[0]) * fe;
      const rz = spec.r0[1] + (spec.r1[1] - spec.r0[1]) * fe;
      // leg sample at the same fraction of the way down the leg as this ring is down the skirt
      const along = ((spec.top - y) / (spec.top - spec.hemLeg)) * (lt + ls);
      const legR = 0.085 - 0.04 * Math.min(1, along / (lt + ls)) + spec.ease;
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * TAU;
        const dx = -rx * Math.sin(a);
        const dz = -rz * Math.cos(a) + spec.cz;
        const len = Math.hypot(dx, dz - spec.cz) || 1;
        const ux = dx / len;
        const uz = (dz - spec.cz) / len;
        let r = len;
        for (let s = 0; s < 2; s++) {
          const hip = this.legs[s * 3];
          const knee = this.legs[s * 3 + 1];
          const ankle = this.legs[s * 3 + 2];
          if (along <= lt) P.lerpVectors(hip, knee, Math.max(0, along) / lt);
          else P.lerpVectors(knee, ankle, Math.min(1, (along - lt) / ls));
          r = Math.max(r, P.x * ux + (P.z - spec.cz) * uz + legR);
        }
        const k = (i * (sides + 1) + j) * 3;
        pos[k] = ux * r;
        pos[k + 1] = y;
        pos[k + 2] = spec.cz + uz * r;
      }
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.computeVertexNormals();
    weldSeam(this.geometry, rows, sides);
    this.geometry.computeBoundingBox();
    this.geometry.computeBoundingSphere();
  }

  dispose() {
    this.geometry.dispose();
  }
}

// -------------------------------------------------------------------------------------------- outfits

const SKINS = [0xe9c6aa, 0xdfb594, 0xd2a27e, 0xc28f6a, 0xa8754f, 0x86573a];
const HAIRS = [0x1c1612, 0x2e2118, 0x45301f, 0x5e4128, 0x7a5432, 0x8a4a2a, 0xa88a5a, 0x8c8a86];
const MEN_SUITS = [0x34363c, 0x2c3344, 0x4a3c30, 0x52503c, 0x5a5a58, 0x26262a, 0x3e3a44];
const MEN_COATS = [0x5a4a38, 0x2e3038, 0x403630, 0x6e5a42, 0x3a4038, 0x2a2c34];
const WOMEN_SKIRTS = [0x2c3448, 0x4a2a30, 0x34402e, 0x4e3e30, 0x44464c, 0x3a2e40, 0x5a4a3e];
const BLOUSES = [0xd8d0c0, 0xcfc8bc, 0xc8ccd0, 0xd6c8b4, 0xc4b4b0];
const HAT_FELT = [0x26262a, 0x3a3028, 0x4a4036, 0x2e3036, 0x5a4c3c];

/**
 * Outfit description for a preset + seed. Everything that changes how the figure looks is in here, so the same
 * preset + seed always builds the same person. `female` picks the hero variant (ignored by the other presets, whose
 * sex comes from the seed). `rig` names the skeleton: both heroes stand on the man's.
 */
export function makeOutfit(preset, seed, female = false) {
  if (preset === 'hero') {
    if (female) {
      return {
        key: 'hero:f', rig: 'm', female: true, build: 1, height: REF_HEIGHT, skin: 0xecc6ab, hair: 0x4a2817, hairStyle: 'long', facial: 'none',
        eyes: 0x4f7a66, lips: 0xb23f4c, top: 'blouse', cloth: 0xd8d2c4, cloth2: 0x2f3a4a, trousers: 0x2f3a4a, belt: 0x6a4630, waist: 1.115,
        openNeck: true, collar: true, sleeves: 'rolled', roll: 0.045, hem: 0.789, shoes: 'bare', hat: null, skirt: null, legs: 'trousers', hires: true, detail: 2,
      };
    }
    return {
      key: 'hero:m', rig: 'm', female: false, build: 1, height: REF_HEIGHT, skin: 0xddb192, hair: 0x33231a, hairStyle: 'short', facial: 'stubble',
      eyes: 0x4a7088, top: 'undershirt', cloth: 0xd2cab8, cloth2: 0x34363a, trousers: 0x34363a, braces: 0x4a2c22, waist: 1.04, collar: true,
      sleeves: 'rolled', roll: 0.045, hem: 0.809, shoes: 'bare', hat: null, skirt: null, legs: 'trousers', hires: true, detail: 2,
    };
  }
  if (preset === 'boy') {
    // Tom (docs/story.md): nine years old, in a school jacket, shorts and a cap. `child` gives the figure a child's
    // proportions: the child's skeleton (rig 'c', rig.js CHILD_RIG), slim limbs and trunk (shapeOf), a rounder face
    // (childHead) and a head a little larger on its joint (Humanoid): about six and a half heads tall.
    return {
      key: 'boy', rig: 'c', female: false, child: true, build: 0.84, height: CHILD_RIG.height, skin: 0xedc4a8, hair: 0x6e4a2a, hairStyle: 'short', facial: 'clean',
      eyes: 0x4a6a80, top: 'jacket', cloth: 0x66705c, cloth2: 0xd8d2c4, trousers: 0x45413c, tie: 0x8a2a2a, sleeves: 'jacket', hem: 0.47,
      socks: 0.6, sockColor: 0x7c766a, shoes: 'brown', hat: 'schoolcap', hatColor: 0x6e6250, skirt: null, legs: 'trousers', hires: true, detail: 1,
    };
  }
  const rng = new RNG((seed >>> 0) * 7919 + (preset === 'crew' ? 101 : 17));
  if (preset === 'crew') {
    const facial = rng.pick(['clean', 'moustache', 'beard', 'moustache']);
    return {
      key: `crew:${seed}`, rig: 'm', female: false, build: rng.range(0.98, 1.08), height: rng.range(1.72, 1.86), skin: rng.pick(SKINS.slice(0, 4)), hair: rng.pick(HAIRS.slice(0, 6)),
      hairStyle: 'short', facial, eyes: rng.pick([0x3e2a1e, 0x4e6a7a, 0x56603e]), top: 'uniform', cloth: 0x1b2438, cloth2: 0x1b2438,
      trousers: 0x1b2438, sleeves: 'braid', shoes: 'black', hat: 'peaked', hatColor: 0x1b2438, skirt: null, legs: 'trousers', hires: true, detail: 1,
    };
  }
  const isWoman = rng.chance(0.45);
  const skin = rng.pick(SKINS);
  const age = rng.next();
  const hair = age > 0.85 ? HAIRS[7] : rng.pick(HAIRS.slice(0, 7));
  const eyes = rng.pick([0x3e2a1e, 0x4e6a7a, 0x56603e, 0x2e2018]);
  if (isWoman) {
    const skirtColor = rng.pick(WOMEN_SKIRTS);
    const top = rng.pick(['blouse', 'jacket', 'jacket', 'coat']);
    const blouse = rng.pick(BLOUSES);
    return {
      key: `w:${seed}`, rig: 'f', female: true, build: rng.range(0.94, 1.07), height: rng.range(1.55, 1.72), skin, hair, hairStyle: 'up', facial: 'none', eyes,
      top, cloth: top === 'blouse' ? blouse : skirtColor, cloth2: blouse, trousers: 0x2a2624, sleeves: top === 'blouse' ? 'blouse' : 'jacket',
      shoes: 'black', hat: rng.chance(0.6) ? 'widebrim' : null, hatColor: rng.pick([0x3a2a2a, 0x2a2e3a, 0x4a3e32, 0x5a4a5a, 0x34382c]),
      hatTrim: rng.pick([0x8a7a9a, 0xb8a888, 0x7a2a2a, 0x3a4a5a]), skirt: { color: skirtColor, coat: top === 'coat' }, legs: 'stockings', hires: false, detail: 1,
    };
  }
  const top = rng.pick(['suit', 'suit', 'overcoat']);
  const suit = rng.pick(MEN_SUITS);
  const coat = rng.pick(MEN_COATS);
  return {
    key: `m:${seed}`, rig: 'm', female: false, build: rng.range(0.94, 1.12), height: rng.range(1.65, 1.9), skin, hair, hairStyle: 'short',
    facial: rng.pick(['clean', 'moustache', 'moustache', 'beard', 'clean']), eyes, top, cloth: top === 'overcoat' ? coat : suit, cloth2: suit,
    trousers: suit, waistcoat: rng.pick([suit, 0x5a4a3a, 0x3a3a3e, 0x6a5e48]), tie: rng.pick([0x2a1e1e, 0x3a2430, 0x1e2a3a, 0x4a3a20]),
    sleeves: 'jacket', shoes: rng.pick(['black', 'brown']), hat: rng.pick(['bowler', 'homburg', 'flatcap', 'bowler', 'homburg', null]), hatColor: rng.pick(HAT_FELT),
    skirt: top === 'overcoat' ? { color: coat, coat: true, short: true } : null, legs: 'trousers', hires: false, detail: 1,
  };
}

// ------------------------------------------------------------------------------------------- painters

const shade = (hex, f) => {
  const r = Math.min(255, Math.max(0, ((hex >> 16) & 255) * f));
  const g = Math.min(255, Math.max(0, ((hex >> 8) & 255) * f));
  const b = Math.min(255, Math.max(0, (hex & 255) * f));
  return `rgb(${r | 0},${g | 0},${b | 0})`;
};
const hash = (o) => JSON.stringify(o);

/** Speckle grain (a shared noise tile: no pixel readback, no per-speckle drawing, so painting many canvases stays fast). */
const grain = (ctx, w, h, seed, strength = 0.06) => tileGrain(ctx, w, h, seed, strength * 1.1);

function cloth(ctx, w, h, hex, seed, weave = 0.06) {
  ctx.fillStyle = hexCss(hex);
  ctx.fillRect(0, 0, w, h);
  grain(ctx, w, h, seed, weave * 0.7);
  paintStreaks(ctx, w, h, { seed: seed + 1, count: w * 1.2, color: '#000', alpha: 0.04, direction: 'y', minLen: 0.05, maxLen: 0.3 });
  paintStreaks(ctx, w, h, { seed: seed + 2, count: w, color: '#fff', alpha: 0.02, direction: 'x', minLen: 0.02, maxLen: 0.12 });
  paintBlotches(ctx, w, h, { seed: seed + 3, count: 8, color: '#000', alpha: 0.035, minR: 0.1, maxR: 0.3 });
}

function button(ctx, x, y, r, hex, rim = 0.5) {
  ctx.fillStyle = shade(hex, rim);
  ctx.beginPath();
  ctx.arc(x, y, r + 0.8, 0, TAU);
  ctx.fill();
  ctx.fillStyle = hexCss(hex);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.35, 0, TAU);
  ctx.fill();
}

function line(ctx, pts, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
}

function poly(ctx, pts, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

/** A painted fold: a soft dark valley with a light ridge on one side. w = width in pixels, bend = bow of the curve. */
function fold(ctx, x0, y0, x1, y1, w, a = 1, bend = 0) {
  const nx = -(y1 - y0);
  const ny = x1 - x0;
  const l = Math.hypot(nx, ny) || 1;
  const ox = (nx / l) * w * 0.6;
  const oy = (ny / l) * w * 0.6;
  const mx = (x0 + x1) / 2 + (nx / l) * bend;
  const my = (y0 + y1) / 2 + (ny / l) * bend;
  ctx.save();
  ctx.lineCap = 'round';
  for (const [k, al] of [[1, 0.09], [0.6, 0.11], [0.26, 0.15]]) {
    ctx.strokeStyle = `rgba(0,0,0,${al * a})`;
    ctx.lineWidth = w * k;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(mx, my, x1, y1);
    ctx.stroke();
  }
  ctx.strokeStyle = `rgba(255,255,255,${0.11 * a})`;
  ctx.lineWidth = w * 0.5;
  ctx.beginPath();
  ctx.moveTo(x0 + ox, y0 + oy);
  ctx.quadraticCurveTo(mx + ox, my + oy, x1 + ox, y1 + oy);
  ctx.stroke();
  ctx.restore();
}

/** Torso garment: u around the body (front centre at W/2), v by bind height TORSO_V. */
function paintTorso(o) {
  return (ctx, W, H) => {
    const Y = (m) => ((TORSO_V[1] - m) / (TORSO_V[1] - TORSO_V[0])) * H;
    const K = W / (TAU * 0.16);
    const px = W / 256;
    const hero = o.detail > 1;
    // pixels per metre round the body: a nominal girth, or (heroes, when the height m is given) the real one there
    const girth = hero ? girthOf(shapeOf(o)) : null;
    const kAt = (m) => (girth && m !== undefined ? W / girth(m) : K);
    const X = (dx, m) => W / 2 + dx * kAt(m); // front, dx metres toward his left
    const XB = (dx, m) => (dx < 0 ? W + dx * kAt(m) : dx * kAt(m)); // back centre at u = 0 / 1
    const P = (dx, m) => [X(dx, m), Y(m)];
    const PB = (dx, m) => [XB(dx, m), Y(m)];
    const waist = o.waist ?? (o.female ? 1.045 : 1.035);
    const lower = o.top === 'undershirt' ? o.trousers : o.female ? o.skirt?.color ?? o.trousers : o.trousers;
    // lower body cloth first (trousers / skirt top), then the upper garment over it
    cloth(ctx, W, H, lower, 11);
    const upperBottom = o.top === 'suit' ? 0.9 : o.top === 'overcoat' || o.top === 'uniform' ? 0.84 : o.top === 'jacket' ? 0.97 : waist;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, Y(upperBottom));
    ctx.clip();
    cloth(ctx, W, H, o.cloth, 21, o.top === 'undershirt' || o.top === 'blouse' ? 0.05 : 0.07);
    ctx.restore();
    // side seams and shading under the arms
    for (const u of [0.25, 0.75]) {
      const g = ctx.createLinearGradient(u * W - 24 * px, 0, u * W + 24 * px, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.5, 'rgba(0,0,0,0.16)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      for (let m = 1.5; m > 1.12; m -= 0.02) {
        ctx.globalAlpha = smoothstep(1.12, 1.3, m);
        ctx.fillRect(u * W - 24 * px, Y(m), 48 * px, Y(m - 0.02) - Y(m) + 0.5);
      }
      ctx.globalAlpha = 1;
      line(ctx, [[u * W, Y(1.42)], [u * W, H]], 'rgba(0,0,0,0.25)', px);
    }
    // collar shadow at the neck
    const cg = ctx.createLinearGradient(0, Y(1.53), 0, Y(1.46));
    cg.addColorStop(0, 'rgba(0,0,0,0.28)');
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cg;
    ctx.fillRect(0, Y(1.535), W, Y(1.46) - Y(1.535));

    if (o.top === 'undershirt') {
      // half-placket shirt: placket, bone buttons, a sweat-darkened neckline, creases into the waistband
      line(ctx, [[0, Y(1.505)], [W, Y(1.505)]], shade(o.cloth, 0.78), 5 * px);
      poly(ctx, [P(-0.014, 1.508), P(0.014, 1.508), P(0.014, 1.36), P(-0.014, 1.36)], shade(o.cloth, 0.93));
      line(ctx, [P(-0.014, 1.508), P(-0.014, 1.36), P(0.014, 1.36), P(0.014, 1.508)], shade(o.cloth, 0.7), 1.2 * px);
      for (const y of [1.48, 1.44, 1.4]) button(ctx, X(0), Y(y), 2.4 * px, 0xc8bea6);
      paintStreaks(ctx, W, H, { seed: 31, count: 40, color: shade(o.cloth, 0.6), alpha: 0.18, direction: 'y', minLen: 0.05, maxLen: 0.2, width: 2 * px });
      paintBlotches(ctx, W, Y(1.1), { seed: 33, count: 10, color: 'rgba(120,100,60,1)', alpha: 0.08, minR: 0.05, maxR: 0.15 });
      // blouse-in fold at the waistband
      for (let i = 0; i < 18; i++) line(ctx, [[(i / 18) * W, Y(waist + 0.005)], [(i / 18 + 0.02) * W, Y(waist + 0.05)]], shade(o.cloth, 0.75), 1.5 * px);
      if (hero) {
        // the shirt pulls from the armpits toward the buttons, bags over the waistband and creases across the back
        for (const s of [-1, 1]) {
          fold(ctx, X(s * 0.16), Y(1.4), X(s * 0.07), Y(1.25), 8 * px, 0.6, s * 6 * px);
          fold(ctx, X(s * 0.165), Y(1.31), X(s * 0.1), Y(1.14), 8 * px, 0.55, s * 8 * px);
          fold(ctx, X(s * 0.12), Y(1.2), X(s * 0.03), Y(1.1), 7 * px, 0.45, -s * 5 * px);
          fold(ctx, XB(s * 0.13), Y(1.42), XB(s * 0.05), Y(1.22), 9 * px, 0.55, -s * 6 * px);
          fold(ctx, XB(s * 0.15), Y(1.24), XB(s * 0.06), Y(1.1), 8 * px, 0.5, s * 5 * px);
        }
        const rf = new RNG(35);
        for (let i = 0; i < 22; i++) {
          const x = rf.next() * W;
          fold(ctx, x, Y(waist + rf.range(0.04, 0.075)), x + rf.range(-8, 8) * px, Y(waist + 0.004), 5 * px, 0.45);
        }
        // the cloth bags over the waistband: a shadow line under the overhang
        const bg = ctx.createLinearGradient(0, Y(waist + 0.03), 0, Y(waist));
        bg.addColorStop(0, 'rgba(0,0,0,0)');
        bg.addColorStop(1, 'rgba(0,0,0,0.3)');
        ctx.fillStyle = bg;
        ctx.fillRect(0, Y(waist + 0.03), W, Y(waist) - Y(waist + 0.03));
      }
    }
    if (o.top === 'blouse') {
      if (o.openNeck) {
        // open collar: the V of skin, buttons all the way down, soft gathers into the high waistband
        const vee = [P(-0.03, 1.535), P(-0.024, 1.5), P(-0.004, 1.425), P(0.004, 1.425), P(0.024, 1.5), P(0.03, 1.535)];
        poly(ctx, vee, hexCss(o.skin));
        const vg = ctx.createLinearGradient(0, Y(1.535), 0, Y(1.42));
        vg.addColorStop(0, 'rgba(90,45,35,0.16)');
        vg.addColorStop(1, 'rgba(90,45,35,0.04)');
        poly(ctx, vee, vg);
        for (const s of [-1, 1]) line(ctx, [P(s * 0.03, 1.535), P(s * 0.024, 1.5), P(s * 0.004, 1.425)], shade(o.cloth, 0.62), 2 * px);
        const pl = [1.425, 1.36, 1.3, 1.24, 1.18, waist];
        poly(ctx, [...pl.map((m) => P(-0.011, m)), ...pl.reverse().map((m) => P(0.011, m))], shade(o.cloth, 0.95));
        for (const s of [-1, 1]) line(ctx, pl.map((m) => P(s * 0.011, m)), shade(o.cloth, 0.72), 1.2 * px);
        for (let y = 1.405; y > waist + 0.02; y -= 0.052) button(ctx, X(0), Y(y), 2.2 * px, 0xe9e2d4);
        // the bust: light above, shadow beneath
        for (const s of [-1, 1]) {
          const g = ctx.createRadialGradient(X(s * 0.072, 1.355), Y(1.355), 0, X(s * 0.072, 1.355), Y(1.355), 30 * px);
          g.addColorStop(0, 'rgba(255,255,255,0.1)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, W, H);
          const sg = ctx.createRadialGradient(X(s * 0.072, 1.285), Y(1.285), 0, X(s * 0.072, 1.285), Y(1.285), 26 * px);
          sg.addColorStop(0, 'rgba(0,0,0,0.2)');
          sg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = sg;
          ctx.fillRect(0, 0, W, H);
          fold(ctx, X(s * 0.15), Y(1.41), X(s * 0.09), Y(1.33), 8 * px, 0.8, s * 5 * px);
          fold(ctx, X(s * 0.1), Y(1.27), X(s * 0.05), Y(waist + 0.01), 8 * px, 0.8, -s * 4 * px);
          fold(ctx, XB(s * 0.12), Y(1.42), XB(s * 0.05), Y(1.24), 9 * px, 0.7, -s * 5 * px);
        }
        const rf = new RNG(39);
        for (let i = 0; i < 34; i++) {
          const x = rf.next() * W;
          fold(ctx, x + rf.range(-6, 6) * px, Y(waist + rf.range(0.04, 0.1)), x, Y(waist + 0.002), 5 * px, 0.5);
        }
      } else {
        // high collar, pin-tucks, small pearl buttons
        line(ctx, [[0, Y(1.505)], [W, Y(1.505)]], shade(o.cloth, 0.85), 6 * px);
        for (let i = -3; i <= 3; i++) if (i) line(ctx, [[X(i * 0.011), Y(1.49)], [X(i * 0.012), Y(1.25)]], shade(o.cloth, 0.84), 1.2 * px);
        for (let y = 1.47; y > 1.1; y -= 0.045) button(ctx, X(0), Y(y), 1.8 * px, 0xeae4d8);
        button(ctx, X(0), Y(1.495), 3 * px, 0xc9a24a);
        // gathered fullness over the bust
        paintStreaks(ctx, W, Y(1.2), { seed: 37, count: 60, color: shade(o.cloth, 0.7), alpha: 0.2, direction: 'y', minLen: 0.1, maxLen: 0.3, width: 2 * px });
      }
    }
    if (o.top === 'suit' || o.top === 'uniform' || o.top === 'jacket' || o.top === 'overcoat') {
      const vBottom = o.top === 'uniform' ? 1.36 : o.top === 'overcoat' ? 1.34 : o.top === 'jacket' ? 1.4 : 1.26;
      const vw = o.top === 'jacket' ? 0.035 : 0.05;
      // shirt (and waistcoat) showing in the V
      poly(ctx, [[X(-vw), Y(1.52)], [X(vw), Y(1.52)], [X(0), Y(vBottom)]], hexCss(o.female ? o.cloth2 : 0xd6d0c4));
      if (o.top === 'suit') {
        poly(ctx, [[X(-0.045), Y(1.43)], [X(0.045), Y(1.43)], [X(0.04), Y(1.0)], [X(-0.04), Y(1.0)]], hexCss(o.waistcoat));
        poly(ctx, [[X(-0.02), Y(1.52)], [X(0.02), Y(1.52)], [X(0), Y(1.36)]], hexCss(0xd6d0c4));
        for (let y = 1.38; y > 1.02; y -= 0.05) button(ctx, X(0), Y(y), 1.6 * px, 0x1e1a16);
      }
      if (!o.female) {
        // tie
        poly(ctx, [[X(-0.008), Y(1.505)], [X(0.008), Y(1.505)], [X(0.013), Y(1.36)], [X(0), Y(1.33)], [X(-0.013), Y(1.36)]], hexCss(o.tie ?? 0x15151a));
      }
      // lapels
      const lap = shade(o.cloth, 0.8);
      for (const s of [-1, 1]) {
        poly(ctx, [[X(s * vw), Y(1.52)], [X(s * (vw + 0.045)), Y(1.47)], [X(s * (vw + 0.02)), Y(1.42)], [X(s * 0.006), Y(vBottom)]], lap);
        line(ctx, [[X(s * vw), Y(1.52)], [X(s * 0.004), Y(vBottom)]], shade(o.cloth, 0.55), 1.5 * px);
        line(ctx, [[X(s * (vw + 0.045)), Y(1.47)], [X(s * (vw + 0.02)), Y(1.42)], [X(s * 0.006), Y(vBottom)]], shade(o.cloth, 0.55), 1.2 * px);
      }
      // front opening down to the hem
      line(ctx, [[X(0.005), Y(vBottom)], [X(0.005), Y(upperBottom)]], shade(o.cloth, 0.5), 1.5 * px);
      if (o.top === 'uniform' || o.top === 'overcoat') {
        // double-breasted: two columns of buttons (brass on the uniform)
        const bh = o.top === 'uniform' ? 0xc9a24a : 0x1e1a16;
        for (const y of [1.3, 1.18, 1.06]) for (const s of [-1, 1]) button(ctx, X(s * 0.055), Y(y), (o.top === 'uniform' ? 3.2 : 3) * px, bh, 0.45);
      } else {
        for (const y of o.top === 'jacket' ? [1.36, 1.28, 1.2, 1.12] : [1.2, 1.12, 1.04]) button(ctx, X(0.012), Y(y), 2.4 * px, 0x1e1a16);
      }
      // pockets
      if (!o.female) {
        for (const s of [-1, 1]) line(ctx, [[X(s * 0.085), Y(1.0)], [X(s * 0.14), Y(1.0)]], shade(o.cloth, 0.5), 2 * px);
        line(ctx, [[X(0.075), Y(1.37)], [X(0.12), Y(1.37)]], shade(o.cloth, 0.5), 1.5 * px);
        if (o.top === 'suit') poly(ctx, [[X(0.08), Y(1.372)], [X(0.1), Y(1.392)], [X(0.115), Y(1.372)]], '#e2ddd2');
      }
      // hem and back vent
      line(ctx, [[0, Y(upperBottom) - px], [W, Y(upperBottom) - px]], shade(o.cloth, 0.55), 2 * px);
      line(ctx, [[XB(0), Y(1.0)], [XB(0), Y(upperBottom)]], shade(o.cloth, 0.55), 1.5 * px);
      if (o.top === 'jacket') line(ctx, [[0, Y(1.07)], [W, Y(1.07)]], shade(o.cloth, 0.6), 2 * px);
    }
    // waistband / belt line
    if (o.top === 'undershirt' || o.top === 'blouse') {
      const band = o.belt ? 0.034 : 0.02;
      ctx.fillStyle = shade(lower, 0.75);
      ctx.fillRect(0, Y(waist + 0.002), W, Y(waist - band) - Y(waist + 0.002));
      line(ctx, [[0, Y(waist - band)], [W, Y(waist - band)]], shade(lower, 0.5), 1.5 * px);
      if (o.belt) {
        // a narrow belt through the loops, buckle in front
        ctx.fillStyle = hexCss(o.belt);
        ctx.fillRect(0, Y(waist - 0.006), W, Y(waist - 0.026) - Y(waist - 0.006));
        line(ctx, [[0, Y(waist - 0.006)], [W, Y(waist - 0.006)]], shade(o.belt, 0.55), px);
        line(ctx, [[0, Y(waist - 0.026)], [W, Y(waist - 0.026)]], shade(o.belt, 0.55), px);
        ctx.fillStyle = '#b9a064';
        ctx.fillRect(X(-0.016, waist), Y(waist - 0.003), X(0.016, waist) - X(-0.016, waist), Y(waist - 0.029) - Y(waist - 0.003));
        ctx.fillStyle = hexCss(o.belt);
        ctx.fillRect(X(-0.01, waist), Y(waist - 0.009), X(0.01, waist) - X(-0.01, waist), Y(waist - 0.023) - Y(waist - 0.009));
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = shade(lower, 0.62);
          ctx.fillRect(((i + 0.5) / 6) * W, Y(waist + 0.002), 3 * px, Y(waist - band) - Y(waist + 0.002));
        }
      }
      if (!o.female) {
        // fly and side pockets
        line(ctx, [[X(0.01), Y(waist - 0.02)], [X(0.012), Y(0.89)]], shade(o.trousers, 0.55), 1.5 * px);
        for (const s of [-1, 1]) line(ctx, [[X(s * 0.11), Y(waist - 0.02)], [X(s * 0.14), Y(0.93)]], shade(o.trousers, 0.5), 1.5 * px);
        for (let i = 0; i < 6; i++) ctx.fillRect(((i + 0.5) / 6) * W, Y(waist + 0.004), 2 * px, 7 * px);
      }
      if (hero) {
        // trousers: pleats from the band, slanted pockets, the pull of the cloth round the seat and crotch
        for (const s of [-1, 1]) {
          fold(ctx, X(s * 0.062), Y(waist - band - 0.004), X(s * 0.07), Y(0.9), 7 * px, 1);
          if (o.female) {
            fold(ctx, X(s * 0.03), Y(waist - band - 0.004), X(s * 0.036), Y(0.95), 6 * px, 0.8);
            line(ctx, [[X(s * 0.115), Y(waist - band - 0.01)], [X(s * 0.15), Y(0.99)]], shade(o.trousers, 0.5), 1.5 * px);
          }
          fold(ctx, X(s * 0.015), Y(0.93), X(s * 0.12), Y(0.9), 8 * px, 0.9, s * 4 * px);
          fold(ctx, X(s * 0.02), Y(0.895), X(s * 0.1), Y(0.855), 8 * px, 0.8, s * 4 * px);
          fold(ctx, XB(s * 0.03), Y(0.99), XB(s * 0.13), Y(0.9), 9 * px, 0.7, -s * 6 * px);
        }
        if (o.female) line(ctx, [[W * 0.75, Y(waist - band)], [W * 0.75, Y(0.93)]], shade(o.trousers, 0.45), 1.5 * px);
      }
    }
    if (o.braces) {
      // braces: up the front over the shoulders and crossing in a Y at the back
      const bw = 6 * px;
      const bc = hexCss(o.braces);
      for (const s of [-1, 1]) {
        const run = [[0.07, waist], [0.073, 1.2], [0.076, 1.3], [0.08, 1.4], [0.084, 1.46], [0.086, 1.5], [0.086, 1.535]].map(([dx, m]) => P(s * dx, m));
        const shift = (d) => run.map(([x, y]) => [x + d, y]);
        if (hero) for (const d of [-1, 1]) line(ctx, shift(d * bw * 0.62), 'rgba(0,0,0,0.16)', 1.5 * px); // pressing into the shirt
        line(ctx, run, bc, bw);
        line(ctx, shift(-bw * 0.4), 'rgba(255,255,255,0.12)', px);
        const back = [];
        for (let i = 0; i <= 14; i++) back.push(PB(s * lerp(0.086, 0.004, (i / 14) ** 1.15), lerp(1.535, 1.25, i / 14)));
        line(ctx, back, bc, bw);
        ctx.fillStyle = shade(o.braces, 0.7);
        ctx.fillRect(X(s * 0.07, waist) - 5 * px, Y(waist + 0.002), 10 * px, 7 * px);
        button(ctx, X(s * 0.07, waist), Y(waist - 0.005), 1.6 * px, 0x9a8a6a);
      }
      line(ctx, [[XB(0), Y(1.25)], [XB(0), Y(waist)]], bc, bw * 1.1);
      line(ctx, [[W, Y(1.25)], [W, Y(waist)]], bc, bw * 1.1);
    }
    if (o.collar) {
      // the collar strip (its own geometry): top-stitched edge, shadow in the fold
      const c0 = Y(1.58);
      const c1 = Y(1.536);
      ctx.fillStyle = shade(o.cloth, 1.04);
      ctx.fillRect(0, c0, W, c1 - c0);
      const g = ctx.createLinearGradient(0, Y(COLLAR_V[1] + 0.006), 0, c1);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.34)');
      ctx.fillStyle = g;
      ctx.fillRect(0, Y(COLLAR_V[1] + 0.006), W, c1 - Y(COLLAR_V[1] + 0.006));
      line(ctx, [[0, Y(COLLAR_V[2] - 0.004)], [W, Y(COLLAR_V[2] - 0.004)]], shade(o.cloth, 0.7), px);
      line(ctx, [[0, Y(COLLAR_V[2])], [W, Y(COLLAR_V[2])]], shade(o.cloth, 0.8), 1.5 * px);
    }
    grain(ctx, W, H, 41, 0.03);
  };
}

/** Arm texture (upper arm + forearm), v along the arm: s = -0.06 at the top .. 0.64 at the bottom. */
function paintArm(o, rig) {
  return (ctx, W, H) => {
    const S = (s) => ((s + 0.06) / 0.7) * H;
    const wrist = rig.len[J.armL] + rig.len[J.foreL];
    const elbow = rig.len[J.armL];
    const px = W / 64;
    ctx.fillStyle = hexCss(o.skin);
    ctx.fillRect(0, 0, W, H);
    grain(ctx, W, H, 5, 0.03);
    const sleeveEnd = o.sleeves === 'rolled' ? elbow + (o.roll ?? 0.035) : wrist - 0.005;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, S(sleeveEnd));
    ctx.clip();
    cloth(ctx, W, H, o.cloth, 51, 0.06);
    // inner seam (not up into the cap of the shoulder, where every column of the texture meets) and the crease
    // inside the elbow
    line(ctx, [[W * 0.25, S(0.03)], [W * 0.25, H]], 'rgba(0,0,0,0.25)', px);
    for (let i = 0; i < 4; i++) line(ctx, [[W * 0.4, S(elbow - 0.04 + i * 0.02)], [W * 0.6, S(elbow - 0.03 + i * 0.02)]], 'rgba(0,0,0,0.18)', 1.5 * px);
    if (o.detail > 1) {
      // sleeve folds: the cloth bunches above the roll and hangs in long folds from the shoulder
      const rf = new RNG(53);
      for (let i = 0; i < 9; i++) {
        const u = rf.next();
        const s = elbow - rf.range(0.02, 0.13);
        fold(ctx, u * W, S(s), (u + rf.range(0.18, 0.34)) * W, S(s + rf.range(-0.012, 0.022)), 3.2 * px, 0.9, rf.range(-2, 2) * px);
      }
      for (let i = 0; i < 4; i++) {
        const u = (i + 0.4) / 4;
        fold(ctx, u * W, S(0.02), (u + 0.05) * W, S(0.16), 3.5 * px, 0.6, 1.5 * px);
      }
      // shoulder seam
      line(ctx, [[0, S(0.012)], [W, S(0.012)]], 'rgba(0,0,0,0.14)', px);
    }
    ctx.restore();
    if (o.sleeves === 'rolled') {
      // the rolled cuff: a band of folded cloth with highlights
      ctx.fillStyle = shade(o.cloth, 0.92);
      ctx.fillRect(0, S(elbow - 0.01), W, S(sleeveEnd) - S(elbow - 0.01));
      for (const s of [elbow - 0.005, elbow + 0.015, elbow + 0.03]) line(ctx, [[0, S(s)], [W, S(s)]], shade(o.cloth, 0.62), 1.5 * px);
      line(ctx, [[0, S(sleeveEnd)], [W, S(sleeveEnd)]], 'rgba(40,24,16,0.5)', 1.5 * px);
      paintStreaks(ctx, W, H, { seed: 57, count: 30, color: 'rgba(60,40,30,1)', alpha: 0.12, direction: 'y', minLen: 0.02, maxLen: 0.06 });
      if (!o.female) {
        // forearm hair
        ctx.globalAlpha = 0.15;
        for (let i = 0; i < 30; i++) line(ctx, [[((i * 37) % 64) * px, S(sleeveEnd + 0.02 + ((i * 13) % 20) / 100)], [((i * 37) % 64) * px + 2 * px, S(sleeveEnd + 0.03 + ((i * 13) % 20) / 100)]], '#3a2418', px);
        ctx.globalAlpha = 1;
      }
      if (o.detail > 1) {
        // forearm: the tendon at the wrist, the muscle catching the light
        const g = ctx.createLinearGradient(W * 0.4, 0, W * 0.75, 0);
        g.addColorStop(0, 'rgba(255,236,220,0)');
        g.addColorStop(0.5, 'rgba(255,236,220,0.12)');
        g.addColorStop(1, 'rgba(255,236,220,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, S(sleeveEnd + 0.01), W, S(wrist) - S(sleeveEnd + 0.01));
        line(ctx, [[W * 0.5, S(wrist - 0.09)], [W * 0.5, S(wrist)]], 'rgba(110,56,44,0.16)', 1.5 * px);
      }
    } else {
      // cuff: shirt cuff peeking out, sleeve buttons (gold braid rings on the uniform)
      const cuff = o.sleeves === 'blouse' ? shade(o.cloth, 0.9) : '#d4cec2';
      ctx.fillStyle = cuff;
      ctx.fillRect(0, S(wrist - 0.025), W, S(wrist + 0.01) - S(wrist - 0.025));
      if (o.sleeves !== 'blouse') {
        ctx.fillStyle = hexCss(o.cloth);
        ctx.fillRect(0, S(wrist - 0.06), W, S(wrist - 0.025) - S(wrist - 0.06));
        line(ctx, [[0, S(wrist - 0.06)], [W, S(wrist - 0.06)]], shade(o.cloth, 0.6), px);
      }
      if (o.sleeves === 'braid') for (const s of [wrist - 0.05, wrist - 0.038]) line(ctx, [[0, S(s)], [W, S(s)]], '#c9a24a', 2 * px);
      if (o.sleeves === 'jacket') for (let i = 0; i < 3; i++) button(ctx, W * (0.8 + i * 0.05), S(wrist - 0.045), 1.3 * px, 0x1e1a16);
    }
  };
}

/** Leg texture (thigh + shin), v along the leg: s = -0.08 .. 0.88. */
function paintLeg(o, rig) {
  return (ctx, W, H) => {
    const S = (s) => ((s + 0.08) / 0.96) * H;
    const px = W / 64;
    const knee = rig.len[J.thighL];
    const ankle = rig.len[J.thighL] + rig.len[J.shinL];
    if (o.legs === 'stockings') {
      ctx.fillStyle = '#2a2624';
      ctx.fillRect(0, 0, W, H);
      grain(ctx, W, H, 61, 0.04);
      return;
    }
    cloth(ctx, W, H, o.trousers, 63, 0.07);
    // pressed front crease and side seams
    line(ctx, [[W * 0.5, S(0.05)], [W * 0.5, H]], shade(o.trousers, 1.25), 1.2 * px);
    line(ctx, [[W * 0.5 + px, S(0.05)], [W * 0.5 + px, H]], shade(o.trousers, 0.7), px);
    for (const u of [0.0, 1.0]) line(ctx, [[u * W, 0], [u * W, H]], shade(o.trousers, 0.55), 2 * px);
    line(ctx, [[W * 0.25, S(0)], [W * 0.25, H]], shade(o.trousers, 0.7), px);
    line(ctx, [[W * 0.75, S(0)], [W * 0.75, H]], shade(o.trousers, 0.7), px);
    if (o.hem) {
      // hero: folds at the hip and the knee, a turned-up hem and the bare ankle below it
      const rf = new RNG(67);
      for (let i = 0; i < 5; i++) {
        const u = rf.range(0.3, 0.6);
        fold(ctx, u * W, S(knee + rf.range(-0.05, 0.05)), (u + rf.range(0.14, 0.26)) * W, S(knee + rf.range(-0.05, 0.05)), 3.4 * px, 0.9, rf.range(-2, 2) * px);
      }
      for (let i = 0; i < 4; i++) {
        const u = rf.range(0.0, 0.25);
        fold(ctx, u * W, S(knee + rf.range(-0.03, 0.04)), (u + 0.16) * W, S(knee + rf.range(-0.02, 0.05)), 3 * px, 0.7);
      }
      fold(ctx, W * 0.42, S(0.03), W * 0.62, S(0.12), 4 * px, 0.9, 2 * px);
      fold(ctx, W * 0.36, S(0.1), W * 0.56, S(0.2), 4 * px, 0.7, 2 * px);
      fold(ctx, W * 0.8, S(0.06), W * 0.95, S(0.22), 4 * px, 0.6);
      for (let i = 0; i < 3; i++) fold(ctx, W * rf.range(0.2, 0.7), S(o.hem - 0.1 + i * 0.03), W * rf.range(0.3, 0.9), S(o.hem - 0.09 + i * 0.03), 3 * px, 0.7);
      const turn = o.hem - 0.035;
      ctx.fillStyle = shade(o.trousers, 0.82);
      ctx.fillRect(0, S(turn), W, S(o.hem) - S(turn));
      line(ctx, [[0, S(turn)], [W, S(turn)]], shade(o.trousers, 0.45), 1.5 * px);
      line(ctx, [[0, S(turn) + 1.5 * px], [W, S(turn) + 1.5 * px]], shade(o.trousers, 1.35), px);
      // the dark inside of the trouser leg, then skin
      ctx.fillStyle = shade(o.trousers, 0.35);
      ctx.fillRect(0, S(o.hem), W, S(o.hem + 0.008) - S(o.hem));
      ctx.fillStyle = hexCss(o.skin);
      ctx.fillRect(0, S(o.hem + 0.008), W, H - S(o.hem + 0.008));
      const sg = ctx.createLinearGradient(0, S(o.hem + 0.008), 0, S(o.hem + 0.04));
      sg.addColorStop(0, 'rgba(50,26,18,0.55)');
      sg.addColorStop(1, 'rgba(50,26,18,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(0, S(o.hem + 0.008), W, S(o.hem + 0.04) - S(o.hem + 0.008));
      // ankle bones and the tendon at the back
      for (const u of [0.25, 0.75]) {
        const g = ctx.createRadialGradient(u * W, S(ankle - 0.012), 0, u * W, S(ankle - 0.012), 5 * px);
        g.addColorStop(0, 'rgba(255,232,214,0.3)');
        g.addColorStop(1, 'rgba(255,232,214,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, S(o.hem + 0.008), W, H);
      }
      line(ctx, [[0, S(o.hem + 0.01)], [0, H]], 'rgba(110,56,44,0.3)', 3 * px);
      line(ctx, [[W, S(o.hem + 0.01)], [W, H]], 'rgba(110,56,44,0.3)', 3 * px);
      if (o.socks) {
        // a boy in shorts: ribbed wool socks from below the knee down into the shoe, the top turned over
        const wool = o.sockColor ?? 0x565a66;
        ctx.fillStyle = hexCss(wool);
        ctx.fillRect(0, S(o.socks), W, H - S(o.socks));
        for (let i = 0; i < 16; i++) line(ctx, [[(i + 0.5) * (W / 16), S(o.socks + 0.035)], [(i + 0.5) * (W / 16), H]], 'rgba(0,0,0,0.2)', px);
        ctx.fillStyle = shade(wool, 1.3);
        ctx.fillRect(0, S(o.socks), W, S(o.socks + 0.035) - S(o.socks));
        line(ctx, [[0, S(o.socks + 0.035)], [W, S(o.socks + 0.035)]], shade(wool, 0.5), 1.5 * px);
        line(ctx, [[0, S(o.socks)], [W, S(o.socks)]], 'rgba(50,26,18,0.5)', px);
      }
      return;
    }
    // the break over the instep
    for (let i = 0; i < 3; i++) line(ctx, [[W * 0.3, S(ankle - 0.08 + i * 0.025)], [W * 0.7, S(ankle - 0.07 + i * 0.025)]], shade(o.trousers, 0.65), 1.5 * px);
    if (o.shoes === 'bare') {
      // rolled, wet and dirty hems
      ctx.fillStyle = shade(o.trousers, 0.7);
      ctx.fillRect(0, S(ankle - 0.04), W, H);
      line(ctx, [[0, S(ankle - 0.04)], [W, S(ankle - 0.04)]], shade(o.trousers, 1.3), 1.5 * px);
    } else {
      line(ctx, [[0, S(ankle - 0.045)], [W, S(ankle - 0.045)]], shade(o.trousers, 0.55), 1.5 * px);
    }
  };
}

function paintFoot(o) {
  return (ctx, W, H) => {
    const px = W / 64;
    // u: 0 sole .. 0.5 top of the foot; v: heel (0) .. toe (1), canvas y flipped
    const V = (v) => (1 - v) * H;
    if (o.shoes === 'bare') {
      ctx.fillStyle = hexCss(o.skin);
      ctx.fillRect(0, 0, W, H);
      grain(ctx, W, H, 71, 0.03);
      // sole: darker, dirty
      const g = ctx.createLinearGradient(0, 0, W, 0);
      g.addColorStop(0, 'rgba(60,40,30,0.45)');
      g.addColorStop(0.18, 'rgba(60,40,30,0)');
      g.addColorStop(0.82, 'rgba(60,40,30,0)');
      g.addColorStop(1, 'rgba(60,40,30,0.45)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      // toes: separations and nails across the top of the front
      for (let i = -2; i <= 2; i++) {
        const x = W * (0.5 + i * 0.07);
        line(ctx, [[x + W * 0.035, V(0.84)], [x + W * 0.035, V(1)]], 'rgba(90,50,35,0.55)', 1.2 * px);
        ctx.fillStyle = 'rgba(240,215,200,0.8)';
        ctx.fillRect(x - 2 * px, V(0.97), 4 * px, 3 * px);
      }
      // tendons, ankle bone shadow
      for (let i = -2; i <= 2; i++) line(ctx, [[W * (0.5 + i * 0.06), V(0.35)], [W * (0.5 + i * 0.07), V(0.8)]], 'rgba(120,70,50,0.18)', px);
      ctx.fillStyle = 'rgba(100,60,40,0.2)';
      ctx.beginPath();
      ctx.arc(W * 0.25, V(0.25), 5 * px, 0, TAU);
      ctx.arc(W * 0.75, V(0.25), 5 * px, 0, TAU);
      ctx.fill();
      return;
    }
    const leather = o.shoes === 'brown' ? 0x4a2e1c : 0x18161a;
    ctx.fillStyle = hexCss(leather);
    ctx.fillRect(0, 0, W, H);
    grain(ctx, W, H, 73, 0.05);
    // sole welt
    ctx.fillStyle = '#100c0a';
    ctx.fillRect(0, 0, W * 0.12, H);
    ctx.fillRect(W * 0.88, 0, W * 0.12, H);
    line(ctx, [[W * 0.12, 0], [W * 0.12, H]], 'rgba(200,180,150,0.25)', px);
    line(ctx, [[W * 0.88, 0], [W * 0.88, H]], 'rgba(200,180,150,0.25)', px);
    // laces and toe-cap stitching
    for (let v = 0.3; v < 0.6; v += 0.06) line(ctx, [[W * 0.44, V(v)], [W * 0.56, V(v + 0.03)]], '#3a3430', 1.5 * px);
    line(ctx, [[W * 0.3, V(0.8)], [W * 0.5, V(0.76)], [W * 0.7, V(0.8)]], shade(leather, 2.2), px);
    // polish highlight
    const g = ctx.createRadialGradient(W * 0.5, V(0.88), 0, W * 0.5, V(0.88), W * 0.25);
    g.addColorStop(0, 'rgba(255,255,255,0.25)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  };
}

function paintHat(o) {
  return (ctx, W, H) => {
    const kind = HATS[o.hat];
    const felt = o.hatColor;
    ctx.fillStyle = hexCss(felt);
    ctx.fillRect(0, 0, W, H);
    grain(ctx, W, H, 111, 0.05);
    paintBlotches(ctx, W, H, { seed: 113, count: 10, color: '#fff', alpha: 0.05 });
    // lathe v = profile index (0 crown centre .. 1 under the brim); canvas y = (1 - v) * H
    const [b0, b1] = kind.band;
    const band = o.hat === 'peaked' ? 0x101014 : o.hat === 'widebrim' ? o.hatTrim : 0x141214;
    ctx.fillStyle = hexCss(band);
    ctx.fillRect(0, (1 - b1) * H, W, (b1 - b0) * H);
    if (o.hat === 'peaked') {
      // gilt badge at the front (u = 0.5) and the black peak strip
      ctx.fillStyle = '#c9a24a';
      ctx.fillRect(W * 0.47, (1 - b1) * H, W * 0.06, (b1 - b0) * H);
      ctx.fillStyle = '#0c0c10';
      ctx.fillRect(0, 0, W, H * 0.04);
    }
    if (o.hat === 'flatcap' || o.hat === 'schoolcap') {
      ctx.fillStyle = shade(felt, 0.8);
      ctx.fillRect(0, 0, W, H * 0.04);
      paintStreaks(ctx, W, H, { seed: 117, count: 120, color: '#000', alpha: 0.1, direction: 'x' });
    }
    if (o.hat === 'widebrim') {
      // a ribbon bow at the side
      ctx.fillStyle = shade(o.hatTrim, 0.7);
      ctx.beginPath();
      ctx.ellipse(W * 0.25, (1 - (b0 + b1) / 2) * H, W * 0.05, (b1 - b0) * H * 0.9, 0, 0, TAU);
      ctx.fill();
    }
  };
}

function paintSkirt(o) {
  return (ctx, W, H) => {
    const px = W / 128;
    cloth(ctx, W, H, o.skirt.color, 121, 0.06);
    // soft vertical folds
    for (let i = 0; i < 16; i++) {
      const x = (i / 16) * W;
      const g = ctx.createLinearGradient(x, 0, x + W / 16, 0);
      g.addColorStop(0, 'rgba(0,0,0,0.12)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.05)');
      g.addColorStop(1, 'rgba(0,0,0,0.12)');
      ctx.fillStyle = g;
      ctx.fillRect(x, H * 0.15, W / 16, H);
    }
    // hem and (for coats) the front opening with buttons
    ctx.fillStyle = shade(o.skirt.color, 0.6);
    ctx.fillRect(0, H - 6 * px, W, 6 * px);
    if (o.skirt.coat) {
      line(ctx, [[W * 0.5 + 2 * px, 0], [W * 0.5 + 2 * px, H]], shade(o.skirt.color, 0.45), 2 * px);
      if (!o.female) for (const s of [-1, 1]) line(ctx, [[W * (0.5 + s * 0.12), H * 0.12], [W * (0.5 + s * 0.16), H * 0.12]], shade(o.skirt.color, 0.45), 2 * px);
      else for (let y = 0.08; y < 0.5; y += 0.1) button(ctx, W * 0.52, H * y, 2.5 * px, 0x1e1a16);
    } else {
      ctx.fillStyle = shade(o.skirt.color, 0.75);
      ctx.fillRect(0, 0, W, 5 * px);
    }
  };
}

// --------------------------------------------------------------------------------------------- assembly

/**
 * Build the segment meshes on a joint hierarchy.
 * @returns {{
 *   root: THREE.Object3D, joints: THREE.Object3D[], shape: object,
 *   head: THREE.Mesh, faceMaterial: THREE.Material, faceMap: (eyesClosed: boolean, mouth: 0 | 1 | 2, expr?: string | null) => THREE.Texture,
 *   hair: THREE.Mesh, hairMaterial: THREE.Material,
 *   hairBones: THREE.Object3D[] | null,   long hair only: `hair` is then a SkinnedMesh in rig space that is NOT in
 *                                         the hierarchy yet. Add it to the figure and bind it to these bones.
 *   hands: { mesh: THREE.SkinnedMesh, bones: THREE.Object3D[], hands: object[] },   add mesh to the figure, then bind
 *   skirt: SkirtMesh | null,
 *   wet: { material: THREE.Material, a: number, b: number, cloth: [number, number] }[],   see makeWetMaterial
 *   makeLifebelt: () => THREE.Mesh    builds the lifebelt on the chest joint (hidden); call at most once
 * }}
 */
export function buildBody(outfit, rig, lease) {
  const o = outfit;
  const S = shapeOf(o);
  const joints = JOINTS.map((name, k) => {
    const j = new THREE.Object3D();
    j.name = name;
    j.position.copy(rig.offsets[k]);
    return j;
  });
  for (let k = 1; k < joints.length; k++) joints[PARENT[k]].add(joints[k]);
  const root = joints[0];
  root.position.set(0, rig.hipsY, 0);

  // texture keys depend on how the clothes look, not on who wears them
  const look = { ...o };
  delete look.key;
  delete look.height;
  delete look.build;
  const tex = (part, w, h, paint, dep = look) => lease.texture(`${part}:${hash(dep)}`, w, h, paint);
  const mat = (part, map, kind = 'lambert', extra = {}) => lease.material(`${part}:${map.uuid}`, kind, map, extra);
  const add = (j, geo, material, name) => {
    const m = new THREE.Mesh(geo, material);
    m.name = name;
    joints[j].add(m);
    return m;
  };
  const R = o.hires ? 2 : 1;
  const D = S.detail;
  const rigKey = rig.key || (rig.female ? 'f' : 'm');
  const wet = [];

  // torso (a child's hips sit lower: the torso texture is laid out relative to the hips, as on an adult)
  const torsoMat = mat('torso', tex('torso', 256 * R, 256 * R, paintTorso(o)));
  const shift = rig.hipsY - 0.985;
  const bindY = (j) => {
    let y = -shift;
    for (let k = j; k >= 0; k = PARENT[k]) y += k === 0 ? rig.hipsY : rig.offsets[k].y;
    return y;
  };
  const tv = (j) => ({ v0: TORSO_V[0] - bindY(j), v1: TORSO_V[1] - bindY(j), bind: -bindY(j) });
  const torso = (part, rings, j) => loft(rings, { sides: S.torsoSides, sq: TORSO_SQ[part], v0: tv(j).v0, v1: tv(j).v1 });
  add(J.hips, lease.geometry(`pelvis:${S.keys.torso}`, () => torso('pelvis', S.pelvis, J.hips)), torsoMat, 'pelvis');
  add(J.spine, lease.geometry(`abdomen:${S.keys.torso}`, () => torso('abdomen', S.abdomen, J.spine)), torsoMat, 'abdomen');
  add(
    J.chest,
    lease.geometry(`chest:${S.keys.torso}`, () => {
      const g = torso('chest', S.chest, J.chest);
      return S.collar ? merge([g, buildCollar(S.chest, S.collar, tv(J.chest))]) : g;
    }),
    torsoMat,
    'chest',
  );
  wet.push({ material: torsoMat, a: TORSO_V[0] + shift, b: TORSO_V[1] - TORSO_V[0], cloth: [-1, 2] });

  // head, neck, hair, hat
  const faceDep = [o.skin, o.hair, o.facial, o.female, o.eyes, o.hairStyle, o.lips, R];
  const faceMaps = new Map();
  // expr: null or a name in head.js FACE_EXPRESSIONS (brows, lids and mouth painted for it; cached per variant)
  const faceMap = (closed, mouth, expr = null) => {
    const k = expr ? `${(closed ? 3 : 0) + mouth}${expr}` : (closed ? 3 : 0) + mouth;
    let t = faceMaps.get(k);
    if (!t) faceMaps.set(k, (t = tex(`face${k}`, 512 * R, 256 * R, paintFace(o, !!closed, mouth, expr), faceDep)));
    return t;
  };
  const faceMaterial = new THREE.MeshLambertMaterial({ map: faceMap(false, 0) });
  faceMap(true, 0);
  const head = add(J.head, lease.geometry(`head:${S.head}:${D}${o.child ? ':child' : ''}`, () => (o.child ? childHead(buildHead(S.head, D)) : buildHead(S.head, D))), faceMaterial, 'head');
  const neckMat = mat('neck', tex('neck', 64 * D, 64 * D, paintNeck(o), [o.skin, o.hair, o.facial, o.top, o.cloth, o.cloth2, o.tie, o.female, o.openNeck, D]));
  add(J.neck, lease.geometry(`neck:${S.keys.misc}`, () => loft(S.neck, { sides: S.neckSides, v0: NECK_V[0], v1: NECK_V[1] })), neckMat, 'neck');
  const long = o.hairStyle === 'long' && !o.hat;
  const HR = 128 * R * (long ? 2 : 1);
  const hairMap = tex('hair', HR, HR, paintHair(o), [o.hair, o.hairStyle, HR]);
  const hairAlpha = tex('hairAlpha', HR, HR, paintHairAlpha(o), [o.hairStyle, HR]);
  const hairMaterial = lease.material(`hair:${hairMap.uuid}:${hairAlpha.uuid}`, 'phong', hairMap, { alphaMap: hairAlpha, alphaTest: 0.5, side: THREE.DoubleSide, shadowSide: THREE.BackSide, shininess: 22, specular: 0x302a24 });
  let hair;
  let hairBones = null;
  if (long) {
    // long hair lies on the shoulders and the back: one skinned mesh between head, neck and chest (rig space)
    const bind = (j) => {
      const p = new THREE.Vector3();
      for (let k = j; k >= 0; k = PARENT[k]) k === 0 ? (p.y += rig.hipsY) : p.add(rig.offsets[k]);
      return p.toArray();
    };
    const sh = bind(J.armL);
    const guide = {
      head: bind(J.head), chest: bind(J.chest), chestTop: bind(J.chest)[1] + S.chest[S.chest.length - 1][0], neckR: S.neck[2][1],
      rings: S.chest.map((r) => [r[0], r[1], r[2], r[3] || 0, r[4] || 0]), sq: TORSO_SQ.chest,
      shoulders: [1, -1].map((s) => [s * (sh[0] + S.upperL[3][3]), sh[1] - 0.008, sh[2], S.upperL[4][1] + 0.004]),
      belt: { top: bind(J.chest)[1] + beltTop(S.chest), az: BELT_FRONT.az, thick: BELT_FRONT.thick },
    };
    hair = new THREE.SkinnedMesh(lease.geometry(`hair:long:${S.head}:${D}:${S.keys.torso}:${rigKey}`, () => buildLongHair(S.head, D, guide)), hairMaterial);
    hair.name = 'hair';
    hairBones = [joints[J.head], joints[J.neck], joints[J.chest]];
  } else {
    hair = add(J.head, lease.geometry(`hair:${o.hairStyle}:${S.head}:${D}:${!!o.hat}`, () => buildHair(o.hairStyle, S.head, D, !!o.hat)), hairMaterial, 'hair');
  }
  if (o.hat) {
    const hatMat = mat('hat', tex('hat', 128, 64, paintHat(o), [o.hat, o.hatColor, o.hatTrim]), 'lambert', { side: THREE.DoubleSide });
    add(J.head, lease.geometry(`hat:${o.hat}:${S.head}`, () => buildHat(o.hat, o.female)), hatMat, 'hat');
  }

  // arms
  const lv = limbV(rig);
  const armMat = mat('arm', tex('arm', 64 * D, 128 * D, paintArm(o, rig), [o.skin, o.cloth, o.sleeves, o.roll, o.female, rig.len[J.armL], D]));
  const sleeveEnd = o.sleeves === 'rolled' ? rig.len[J.armL] + (o.roll ?? 0.035) : 10;
  wet.push({ material: armMat, a: rig.shoulderY - 0.64, b: 0.7, cloth: [(0.64 - sleeveEnd) / 0.7, 2] });
  const upperL = lease.geometry(`upper:L:${S.keys.arm}:${rigKey}`, () => loft(S.upperL, { sides: S.armSides, ...lv.upper }));
  const upperR = S.upperR === S.upperL ? upperL : lease.geometry(`upper:R:${S.keys.arm}:${rigKey}`, () => loft(S.upperR, { sides: S.armSides, ...lv.upper }));
  const fore = lease.geometry(`fore:${S.keys.arm}:${rigKey}`, () => loft(S.fore, { sides: S.armSides, ...lv.fore }));
  for (const s of [1, -1]) {
    const L = s > 0;
    add(L ? J.armL : J.armR, L ? upperL : upperR, armMat, L ? 'upperArmL' : 'upperArmR');
    add(L ? J.foreL : J.foreR, fore, armMat, L ? 'forearmL' : 'forearmR');
  }

  // hands: one skinned mesh for both, on finger bones under the two hand joints
  const handMat = mat('hand', tex('hand', 64 * D, 64 * D, paintHand(o), [o.skin, D]));
  const handGeo = lease.geometry(`hands:${rigKey}:${D}:${S.hand}`, () => buildHandsGeometry(rig, D, S.hand[0], S.hand[1]));
  const handRig = makeHandBones(joints, D, S.hand[0], S.hand[1]);
  const handMesh = new THREE.SkinnedMesh(handGeo, handMat);
  handMesh.name = 'hands';
  handMesh.castShadow = true;
  handMesh.receiveShadow = true;

  // legs
  const legMat = mat('leg', tex('leg', 64 * D, 128 * D, paintLeg(o, rig), [o.trousers, o.legs, o.shoes, o.hem, o.hem ? o.skin : 0, o.socks ?? 0, o.sockColor ?? 0, rig.len[J.thighL], D]));
  const hipY = rig.hipsY + rig.offsets[J.thighL].y;
  wet.push({ material: legMat, a: hipY - 0.88, b: 0.96, cloth: [o.hem ? (0.88 - o.hem) / 0.96 : -1, 2] });
  const footMat = mat('foot', tex('foot', 64 * D, 64 * D, paintFoot(o), [o.shoes, o.shoes === 'bare' ? o.skin : 0, D]), o.shoes === 'bare' ? 'lambert' : 'phong', o.shoes === 'bare' ? {} : { shininess: 40, specular: 0x3a3a3a });
  const thighL = lease.geometry(`thigh:L:${S.keys.leg}`, () => loft(S.thighL, { sides: S.thighSides, ...lv.thigh }));
  const thighR = S.thighR === S.thighL ? thighL : lease.geometry(`thigh:R:${S.keys.leg}`, () => loft(S.thighR, { sides: S.thighSides, ...lv.thigh }));
  const shin = lease.geometry(`shin:${S.keys.leg}`, () => loft(S.shin, { sides: S.legSides, ...lv.shin }));
  const foot = lease.geometry(`foot:${o.shoes !== 'bare'}:${S.keys.misc}`, () => {
    const g = buildFoot(o.shoes !== 'bare', S.footSides);
    if (S.foot) g.scale(S.foot[0], S.foot[1], S.foot[2]);
    return g;
  });
  for (const s of [1, -1]) {
    const L = s > 0;
    add(L ? J.thighL : J.thighR, L ? thighL : thighR, legMat, L ? 'thighL' : 'thighR');
    add(L ? J.shinL : J.shinR, shin, legMat, L ? 'shinL' : 'shinR');
    add(L ? J.footL : J.footR, foot, footMat, L ? 'footL' : 'footR');
  }

  // skirt / coat tails
  let skirt = null;
  if (o.skirt) {
    const b = Math.round(o.build * 20) / 20;
    const skirtMat = mat('skirt', tex('skirt', 128, 128, paintSkirt(o), [o.skirt, o.female]));
    const spec = o.female
      ? { top: 0.065, hem: -0.86, hemLeg: -0.88, r0: [0.135 * b, 0.096 * b], r1: [0.2, 0.17], cz: 0.0, ease: 0.012 }
      : { top: -0.02, hem: -0.5, hemLeg: -0.88, r0: [0.18 * b, 0.12 * b], r1: [0.2, 0.15], cz: -0.005, ease: 0.02 };
    skirt = new SkirtMesh(rig, spec, skirtMat);
    joints[J.hips].add(skirt.mesh);
    wet.push({ material: skirtMat, a: rig.hipsY + spec.hem, b: spec.top - spec.hem, cloth: [-1, 2] });
  }

  root.traverse((m) => {
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  hair.castShadow = true;
  hair.receiveShadow = true;
  // The face takes no cast shadows: at shadow-map resolution the nose, the brow and the hair throw dark blobs on it.
  // It is still lit and shaded like everything else, and it still casts.
  head.receiveShadow = false;

  const makeLifebelt = () => {
    const map = tex('lifebelt', 256, 128, paintLifebelt(), ['lifebelt']);
    const m = add(J.chest, lease.geometry(`lifebelt:${S.keys.torso}:${D}`, () => buildLifebelt(S.chest, TORSO_SQ.chest, D)), mat('lifebelt', map), 'lifebelt');
    m.castShadow = true;
    m.receiveShadow = true;
    m.visible = false;
    return m;
  };

  return { root, joints, shape: S, head, faceMaterial, faceMap, hair, hairMaterial, hairBones, hands: { mesh: handMesh, ...handRig }, skirt, wet, makeLifebelt };
}

// ------------------------------------------------------------------------------------- crowd draw calls

const _bindM = new THREE.Matrix4();

/**
 * Fewer draw calls for crowd figures: every set of segment meshes that share one material (pelvis + abdomen + chest,
 * the four arm segments, the four leg segments, both feet) becomes ONE rigidly skinned mesh on the figure's own
 * joints (each vertex follows exactly one joint with weight 1, so the look and the motion are unchanged).
 * About 20 meshes per figure become about 10. Single meshes (head with its per-figure face material, neck, hair, hat,
 * lifebelt), the hands (already one skinned mesh) and the skirt stay as they are. The joints keep driving
 * everything, so getBonePosition and the clips are untouched.
 * Call once, right after the body is built and added under `figure`, while the joints are in their bind pose.
 * @param {THREE.Object3D} figure   the parent of `root` (the scaled figure group); the skinned meshes go here
 * @returns {{ skeleton: THREE.Skeleton, meshes: THREE.SkinnedMesh[] }}  dispose: meshes' geometries + skeleton
 */
export function mergeRigid(figure, root, joints) {
  figure.updateWorldMatrix(true, true);
  const toFigure = new THREE.Matrix4().copy(figure.matrixWorld).invert();
  const groups = new Map();
  root.traverse((m) => {
    if (!m.isMesh || m.isSkinnedMesh) return;
    const j = joints.indexOf(m.parent);
    if (j < 0) return;
    let list = groups.get(m.material);
    if (!list) groups.set(m.material, (list = []));
    list.push({ mesh: m, joint: j });
  });
  const skeleton = new THREE.Skeleton(joints);
  const meshes = [];
  for (const [material, parts] of groups) {
    if (parts.length < 2) continue;
    const geos = parts.map(({ mesh, joint }) => {
      const g = mesh.geometry.clone(); // the original is shared through the cache: never modify it
      g.applyMatrix4(_bindM.multiplyMatrices(toFigure, mesh.matrixWorld));
      const n = g.attributes.position.count;
      const index = new Uint16Array(n * 4);
      const weight = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        index[i * 4] = joint;
        weight[i * 4] = 1;
      }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
      return g;
    });
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue; // incompatible attribute sets: keep the separate meshes
    const sm = new THREE.SkinnedMesh(merged, material);
    sm.name = parts.map((p) => p.mesh.name).join('+');
    sm.castShadow = parts[0].mesh.castShadow;
    sm.receiveShadow = parts[0].mesh.receiveShadow;
    figure.add(sm);
    sm.bind(skeleton);
    // culling sphere from the bind pose, padded for reaching arms and strides (it is never recomputed)
    sm.computeBoundingSphere();
    sm.boundingSphere.radius += 0.35;
    for (const p of parts) p.mesh.removeFromParent();
    meshes.push(sm);
  }
  return { skeleton, meshes };
}
