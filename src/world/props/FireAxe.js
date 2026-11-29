// FireAxe - a fireman's axe, about 0.9 m long: a red-painted head with a bright ground edge and a pick at the back, on
// an ash haft with a swell at its foot. A prop with its own materials (stock Phong: it answers to scene lights).
//
//   new FireAxe(opts?)     opts.shadows (default true)
//   group: THREE.Group     origin = where the right fist holds it, a third of the way up the haft; the haft runs along
//                          +Y with the head at the +Y end; the blade faces +Z, the pick -Z; the head is flat in X
//   head: {x, y, z}        group-local: the middle of the head (y), where it strikes: the edge's middle (z)
//   length                 metres from the foot of the haft to the top of the head
//   dispose()              every geometry and material it made

import * as THREE from 'three';
import { GeoBatch } from '../cabin/build/GeoBatch.js';

const FOOT = -0.3; // the haft's foot, below the fist
const TOP = 0.6; // the top of the head
const HEAD_Y = 0.52; // the middle of the head

/** The head's side profile in the (z, y) plane, the blade toward +z, as a closed shape. */
function headShape(edgeZ) {
  const s = new THREE.Shape();
  const y = HEAD_Y;
  s.moveTo(-0.025, y + 0.05); // the top of the eye, at the back
  // the pick: a straight-backed spike tapering behind
  s.quadraticCurveTo(-0.07, y + 0.04, -0.118, y - 0.004);
  s.quadraticCurveTo(-0.07, y - 0.03, -0.025, y - 0.05);
  // under the eye, then the blade's beard sweeping down to the edge's heel
  s.lineTo(0.03, y - 0.05);
  s.quadraticCurveTo(0.075, y - 0.052, edgeZ - 0.008, y - 0.1);
  // the edge: a long, gentle convex curve
  s.quadraticCurveTo(edgeZ + 0.02, y - 0.012, edgeZ - 0.004, y + 0.072);
  // the blade's top, nearly straight back to the eye
  s.lineTo(0.03, y + 0.052);
  s.lineTo(-0.025, y + 0.05);
  return s;
}
export class FireAxe {
  constructor(opts = {}) {
    this.group = new THREE.Group();
    this.group.name = 'FireAxe';
    this.length = TOP - FOOT;
    this.head = { x: 0, y: HEAD_Y, z: 0.165 };
    const red = new THREE.MeshPhongMaterial({ color: 0xffffff, vertexColors: true, specular: 0x6a3a30, shininess: 70 });
    red.name = 'axe:paint';
    const steel = new THREE.MeshPhongMaterial({ color: 0xffffff, vertexColors: true, specular: 0xffffff, shininess: 120 });
    steel.name = 'axe:steel';
    const ash = new THREE.MeshPhongMaterial({ color: 0xffffff, vertexColors: true, specular: 0x3a2a18, shininess: 30 });
    ash.name = 'axe:ash';
    this._mats = [red, steel, ash];
    const mat = { red, steel, ash };
    const b = new GeoBatch();
    // ---- the haft: oval in section, a little swell at the foot, darker where hands have held it
    const haft = (y0, y1, r0, r1, tint) => {
      const g = new THREE.CylinderGeometry(r1, r0, y1 - y0, 10, 1);
      b.geo('ash', g, { at: [0, (y0 + y1) / 2, 0], scale: [0.8, 1, 1], tint });
    };
    haft(FOOT, FOOT + 0.05, 0.024, 0.021, 0xb8905c);
    haft(FOOT + 0.05, 0.1, 0.017, 0.016, 0xd8b07a);
    haft(0.1, HEAD_Y - 0.04, 0.016, 0.017, 0xe0ba84);
    b.geo('ash', new THREE.SphereGeometry(0.024, 10, 6), { at: [0, FOOT, 0], scale: [0.8, 0.5, 1], tint: 0xb08858 });
    // ---- the head: painted red, the ground edge bright steel, the eye wedge on top
    const edgeZ = 0.15;
    const ex = { depth: 0.026, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1, curveSegments: 8 };
    const hg = new THREE.ExtrudeGeometry(headShape(edgeZ), ex);
    hg.translate(0, 0, -0.013);
    hg.rotateY(-Math.PI / 2); // the shape's x (our z) ... into the head's plane: z forward, flat in X
    b.geo('red', hg, { tint: 0xc0180e });
    // the edge: a bright strip just beyond the paint, a little thinner
    const e = new THREE.Shape();
    e.moveTo(edgeZ - 0.016, HEAD_Y - 0.094);
    e.quadraticCurveTo(edgeZ + 0.006, HEAD_Y - 0.012, edgeZ - 0.014, HEAD_Y + 0.07);
    e.lineTo(edgeZ - 0.002, HEAD_Y + 0.074);
    e.quadraticCurveTo(edgeZ + 0.024, HEAD_Y - 0.012, edgeZ - 0.006, HEAD_Y - 0.102);
    e.lineTo(edgeZ - 0.016, HEAD_Y - 0.094);    const eg = new THREE.ExtrudeGeometry(e, { depth: 0.012, bevelEnabled: false, curveSegments: 6 });
    eg.translate(0, 0, -0.006);
    eg.rotateY(-Math.PI / 2);
    b.geo('steel', eg, { tint: 0xe8ecec });
    // the pick's tip ground bright too, and the top of the eye
    b.geo('steel', new THREE.ConeGeometry(0.009, 0.034, 6), { at: [0, HEAD_Y - 0.004, -0.108], rot: [-Math.PI / 2 - 0.25, 0, 0], tint: 0xd8dcdc });
    b.box('ash', -0.012, HEAD_Y + 0.05, -0.018, 0.012, HEAD_Y + 0.062, 0.022, { tint: 0xc8a070 });
    b.box('steel', -0.004, HEAD_Y + 0.062, -0.006, 0.004, HEAD_Y + 0.066, 0.01, { tint: 0x8a8a84 });
    const meshes = b.build((k) => mat[k], this.group, 'FireAxe');
    for (const m of meshes) {
      m.castShadow = opts.shadows !== false;
      m.receiveShadow = true;
    }
    this._meshes = meshes;
  }

  dispose() {
    for (const m of this._meshes) m.geometry.dispose();
    for (const m of this._mats) m.dispose();
    this.group.removeFromParent();
  }
}
