// =====================================================================================================
// IceShelf - Part 9, "The Flare": a flat shelf on the iceberg at dawn (numbers: ICESHELF in config.js).
//
// WORLD frame, sea level y = 0. A shelf of the berg, its seaward edge a wall of ice facing -X (ICESHELF.top high): along
// the boat, the paint and the climb a near face of real-scale ice (faceX), elsewhere the shelf's own coarser wall. The
// last lifeboat lies against it, her starboard side to the ice, riding the damped swell, the parrot in its cage on her
// stern sheets, her locker (a box on the bottom boards against the stern sheets: the flare pistol and two cartridges).
// Along the wall at the waterline beside her the Meridian's red bottom paint and black topside paint are scraped into
// the ice. Behind, the berg itself rising (the film's Iceberg). First light: no stars, no moon, warm low cloud.
//
// CONTRACT
//   new IceShelf(game)
//   group                          everything but the sea
//   sea: Seascape                  created and owned here
//   attach(scene)
//   getHeightAt(x, z)              the sea surface now      getSurfaceAt(x, z, out)
//   groundAt(x, z) -> y            the top of the ice there, or -Infinity off the ice (the sea)
//   wallX(z, y) -> x               the face of the wall at (z, y) (what a hand or a foot on it touches)
//   onShelf(x, z) -> bool          a walkable spot on the top
//   edge: { x, top, climbZ }       the wall Ward climbs
//   paint: { x, y, z, mesh }       the scraped paint (mesh: its decal, on the near face's own grid)
//   floater: Lifeboat              the boat (opensea/Boats.js) against the ice; floor: her bottom boards' top (her frame)
//   boatPoint(local, out)          a point of her frame in the world now;   boatHeading(yaw) a figure's heading in her
//   boat: { object, hull, pistol: FlarePistol, cartridges: [Cartridge], locker: { group, lid, setOpen(k), open, front,
//           edge: Vector3 (world, kept current: the lid's front edge middle), standLocal (her frame: where a figure
//           stands on her boards to lift it, facing aft) } }
//   parrot: Parrot | null          in its cage on her stern sheets
//   heli: Helicopter               (world: group, ladder.group in this group)
//   flare: Flare                   (one at a time; the level fires it)
//   foam (FoamField), spray (Spray)     the water effects (shared with the open sea set's code)
//   setRed(k)                      0 .. 1: the flare's red over sky, fog and the fill light (the level drives it)
//   setDawn(k)                     0 the grey before sunrise .. 1 the sun's rim on the horizon
//   sunDir: Vector3
//   update(dt, time, camera)       dispose()
// =====================================================================================================

import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ICESHELF } from '../../config.js';
import { clamp, fbm2, lerp, RNG } from '../../core/mathx.js';
import { Seascape, Iceberg, createIceChunk } from '../seascape/Seascape.js';
import { finishIce } from '../seascape/Iceberg.js';
import { FoamField } from '../opensea/FoamField.js';
import { Spray } from '../opensea/Spray.js';
import { Lifeboat, OarSet, sheer, boatHalf } from '../opensea/Boats.js';
import { OpenSeaMaterials } from '../opensea/materials.js';
import { LIFEBOAT } from '../opensea/layout.js';

const LIFEBOAT_L = LIFEBOAT.length;
import { Helicopter } from './Helicopter.js';
import { Parrot } from '../props/Parrot.js';
import { FlarePistol, Cartridge, Flare } from './props.js';

const S = ICESHELF;
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** The seaward edge's x at z: straight where Ward climbs, ragged elsewhere. */
function edgeX(z) {
  const rough = 1.4 * fbm2(z * 0.16, 1.7, 3, 5) + 0.5 * fbm2(z * 0.6, 3.3, 2, 9);
  return S.edgeX + rough * smooth(7.5, 10, Math.abs(z - S.climbZ)); // straight along the boat and the paint
}

/** Analytic top of the ice (before the grid). */
function topAt(x, z) {
  const e = edgeX(z);
  const sideZ = S.halfZ + 3 * fbm2(x * 0.08, 7.1, 2, 13);
  const inX = x - e;
  const inZ = sideZ - Math.abs(z);
  // (along the near face the slab stops half a metre back: the face, standing in front of it, is the edge there)
  const back0 = Math.abs(z - S.climbZ) <= FACE.half ? 0.5 : 0;
  if (inX < back0 || inZ < 0) return -4;
  let y = S.top;
  // the snow on it: low drifts, a lip at the edge
  y += 0.07 * fbm2(x * 0.35, z * 0.35, 3, 17) + 0.05 * smooth(0.5, 0, inX);
  // the side faces fall away steeply
  y -= (S.top + 4) * smooth(0.5, 0, inZ);
  // the back of the shelf rises into the berg
  const back = x - (S.edgeX + S.depth);
  if (back > 0) y += back * back * 0.05 + back * 0.4;
  return y;
}

/** The near face along the boat and the climb: z within climbZ +- half, y from y0 to the top, a 0.25 m grid. */
const FACE = { half: 14, y0: -2.5, step: 0.25 }; // the whole seaward edge the camera sees

/** The near face's x at (z, y): in front of the shelf's coarse wall, bulging and fluted, rounding back into the top. */
function faceX(z, y) {
  const e = edgeX(z);
  // great bulges and bays, flutes running down it, a fine grain; a wave-cut notch at the waterline; calmer and standing
  // out a little where Ward climbs (his hands and feet go on it)
  const calm = smooth(0.6, 1.6, Math.abs(z - S.climbZ));
  const big = fbm2(z * 0.3, y * 0.22, 4, 71) - 0.5;
  const flutes = fbm2(z * 1.4, y * 0.1, 3, 73) - 0.5;
  const fine = fbm2(z * 1.5, y * 1.5, 2, 75) - 0.5; // (no finer than the 0.25 grid can carry: finer aliased into a tiled pattern)
  const notch = 0.22 * Math.exp(-(((y - 0.25) / 0.45) ** 2));
  let x = e - 0.14 + (0.7 * big + 0.32 * flutes + notch) * (0.35 + 0.65 * calm) + 0.05 * fine - 0.18 * (1 - calm);
  x = clamp(x, e - 0.6, e + 0.42);
  // the top edge rounds over and back on to the shelf (the slab begins half a metre in)
  const lip = smooth(S.top - 0.55, S.top, y);
  return x * (1 - lip * lip) + (e + 0.62) * lip * lip;
}

/**
 * Real ice, not tiles: one smooth surface (shared vertices, smooth normals) coloured per vertex from what it faces and
 * how high it is: snow-crusted white on the tops, glassy pale blue walls streaked down their flutes, deeper blue-green
 * in the bays, dark and wet at the waterline where the swell works. Disposes nothing (the geometry is kept indexed).
 */
function colorIce(geo) {
  geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  // (a vertex shared only by squashed triangles has no normal: give it one, or its NaN light blacks out the bloom)
  for (let i = 0; i < nor.count; i++) {
    const l = Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i));
    if (!(l > 1e-6)) nor.setXYZ(i, -1, 0, 0);
  }
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const SNOW = new THREE.Color(0xeef3f6);
  const WALL = new THREE.Color(0xa9cbdc);
  const DEEP = new THREE.Color(0x4f8ea6);
  const WET = new THREE.Color(0x2f5d6a);
  const CRUSH = new THREE.Color(0xdfe9ee);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = nor.getY(i);
    const streak = fbm2(z * 2.2 + x, y * 0.15, 3, 81); // runs down the wall
    const mott = fbm2(x * 0.6 + z * 0.2, z * 0.6 + y * 0.3, 3, 83);
    c.copy(WALL).lerp(DEEP, clamp(0.15 + 0.9 * (mott - 0.35) + 0.4 * (streak - 0.5), 0, 1));
    c.lerp(SNOW, smooth(0.45, 0.85, ny) * (0.85 + 0.15 * mott));
    c.lerp(WET, 0.75 * (1 - smooth(-0.3, 1.0, y)));
    c.multiplyScalar(0.9 + 0.18 * streak);
    // where the ship struck: the face round the scraped paint crushed white and gouged in long horizontal scores
    {
      const P = S.paint;
      const near = smooth(P.length / 2 + 3, P.length / 2, Math.abs(z - P.z)) * smooth(-0.6, 0.2, y) * smooth(3.0, 2.2, y) * (x < S.edgeX + 1.2 ? 1 : 0);
      if (near > 0) {
        const score = Math.pow(Math.abs(Math.sin(y * 9.0 + fbm2(z * 0.4, y, 2, 87) * 3.0)), 10);
        c.lerp(CRUSH, near * (0.45 + 0.4 * mott)).multiplyScalar(1 - near * 0.45 * score);
      }
    }
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}


/**
 * The berg itself, behind the shelf (replaces the film's low faceted berg here and hides the shelf's rising back): an
 * irregular towering mass, wider than it is deep, with sloping shoulders and pinnacles on top, fractured into facets
 * (the displacement is terraced: flat broken faces and steps between them), blue in its hollows and cracks, snow on
 * every upward face, undercut where the swell has worn it at the waterline. One indexed mesh, smooth-shaded except at
 * the breaks.
 */
function buildBergMass() {
  const C = new THREE.Vector3(62, 0, 4);
  const RX = 34;
  const RY = 31;
  const RZ = 40;
  let g = new THREE.IcosahedronGeometry(1, 64);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-5);
  const pos = g.attributes.position;
  const d = new THREE.Vector3();
  const disp = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    const up = Math.max(0, d.y);
    // broad lumps (sloping shoulders), then broken into facets: terraced noise gives flat faces and steps
    const n1 = fbm2(d.x * 1.6 + d.y * 0.7 + 3, d.z * 1.6 - d.y * 0.9 + 1, 4, 41);
    const n2 = fbm2(d.x * 4.2 + 7, d.z * 4.2 + d.y * 3.1, 3, 43);
    const tf = n2 * 5 - Math.floor(n2 * 5);
    const terr = (Math.floor(n2 * 5) + smooth(0.55, 1, tf)) / 5; // flat faces, and the steps between them sloped, not knife edges
    // and sheared: great planar breaks (a few broad bands of the direction quantised), so the sides read as fractured
    // cliffs, not a blob
    const shear = Math.floor((d.x * 0.8 + d.z * 0.6 + 0.4 * n1) * 5) / 5;
    let r = 0.9 + 0.3 * n1 + 0.2 * terr + 0.06 * shear;
    // pinnacles and a ragged skyline on the top (ridged noise, only upward)
    const rid = 1 - Math.abs(2 * fbm2(d.x * 2.6 + 11, d.z * 2.6 + 5, 3, 47) - 1);
    r += up * up * (0.42 * Math.pow(rid, 3) + 0.12 * n2);
    // the side facing the shelf leans back (its front stays behind the shelf's edge, enclosing the shelf's rise)
    if (d.x < 0) r *= 1 - 0.06 * up;
    disp[i] = r;
    let x = C.x + d.x * RX * r;
    let y = d.y * RY * r;
    let z = C.z + d.z * RZ * r;
    // keep its foot off the near shelf: nothing comes nearer the edge than x 27
    if (x < 27) x = 27 + (x - 27) * 0.15;
    // the waterline notch where the swell has worn it (pulled in toward the middle)
    const notch = 1.6 * Math.exp(-(((y - 0.4) / 1.1) ** 2)) * (0.6 + 0.4 * n2);
    const hx = x - C.x;
    const hz = z - C.z;
    const hl = Math.hypot(hx, hz) || 1;
    x -= (hx / hl) * notch;
    z -= (hz / hl) * notch;
    // the bottom: flat, well under the sea
    if (y < -6) y = -6 - (y + 6) * 0.05;
    pos.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  const nor = g.attributes.normal;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const SNOW = new THREE.Color(0xf1f5f8);
  const WALL = new THREE.Color(0xb3d2e0);
  const BLUE = new THREE.Color(0x3f86a8);
  const DEEP = new THREE.Color(0x1f5f80);
  const WET = new THREE.Color(0x2b5a68);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = nor.getY(i);
    // hollows: where the surface sits in from its neighbours' trend (low displacement) the ice shows its blue
    const hollow = clamp((1.02 - disp[i]) * 4, 0, 1);
    const crack = Math.pow(1 - Math.abs(2 * fbm2(x * 0.09 + z * 0.05, y * 0.11, 3, 51) - 1), 6);
    const streak = fbm2(x * 0.3 + z * 0.3, y * 0.04, 3, 53);
    c.copy(WALL).lerp(BLUE, clamp(0.25 * hollow + 0.5 * (streak - 0.45), 0, 1));
    c.lerp(DEEP, clamp(crack * 0.85 + hollow * 0.35, 0, 1));
    c.lerp(SNOW, smooth(0.5, 0.88, ny) * (0.75 + 0.25 * streak));
    c.lerp(WET, 0.8 * (1 - smooth(-0.5, 2.2, y)));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  const mat = new THREE.MeshStandardMaterial({ name: 'iceshelf:berg', vertexColors: true, roughness: 0.72, metalness: 0, emissive: new THREE.Color(0x0b1c26), emissiveIntensity: 1 });
  const m = new THREE.Mesh(g, mat);
  m.name = 'iceshelf:bergMass';
  m.receiveShadow = true;
  return m;
}

/**
 * The shelf disguised as the berg's own foot (added geometry only: nothing the level reads changes): irregular ice
 * masses wrapped over the shelf's square ends and running into the berg and the sea, buttresses and hollows along the
 * seaward face away from the boat, the paint and the climb, broken blocks and an uneven overhanging rim on the parts of
 * the top edge nobody walks on. Coloured as the berg (snow up, blue in hollows, dark wet at the waterline). One mesh.
 */
function buildShelfFoot() {
  const parts = [];
  const blob = (cx, cy, cz, rx, ry, rz, seed, detail = 18) => {
    let g = new THREE.IcosahedronGeometry(1, detail);
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    g = mergeVertices(g, 1e-5);
    const p = g.attributes.position;
    const d = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      d.fromBufferAttribute(p, i).normalize();
      const n1 = fbm2(d.x * 1.8 + seed, d.z * 1.8 - d.y + seed * 0.3, 4, 61 + seed);
      const n2 = fbm2(d.x * 4.5 + seed, d.z * 4.5 + d.y * 3, 3, 67 + seed);
      const tf = n2 * 4 - Math.floor(n2 * 4);
      const r = 0.82 + 0.4 * n1 + 0.14 * ((Math.floor(n2 * 4) + smooth(0.55, 1, tf)) / 4);
      let y = cy + d.y * ry * r;
      if (y < -4) y = -4 - (y + 4) * 0.05;
      p.setXYZ(i, cx + d.x * rx * r, y, cz + d.z * rz * r);
    }
    g.computeVertexNormals();
    parts.push(g);
  };
  const T = S.top;
  // the two square ends: masses wrapped over them, from the sea up over the top and back into the berg
  for (const sz of [-1, 1]) {
    const z0 = sz * (S.halfZ + 2.2);
    blob(2.5, 0.8, z0, 4.2, 4.6, 4.0, sz > 0 ? 1 : 2);
    blob(9, 1.2, z0 + sz * 0.6, 6.5, 4.8, 4.4, sz > 0 ? 3 : 4);
    blob(18, 1.5, z0 + sz * 0.3, 7.5, 5.2, 4.8, sz > 0 ? 5 : 6);
    blob(27, 3.5, z0 - sz * 0.5, 7, 7.5, 5.5, sz > 0 ? 7 : 8);
    blob(1.0, -0.4, z0 - sz * 2.4, 2.4, 2.4, 2.6, sz > 0 ? 9 : 10, 14);
  }
  // buttresses and a broken overhanging rim along the seaward face where nobody is (z > 6 and z < -9)
  const away = [-14.2, -12.6, -11.0, -9.6, 6.6, 8.2, 9.9, 11.6, 13.4];
  away.forEach((z, k) => {
    const w = 0.9 + ((k * 37) % 5) * 0.12;
    blob(S.edgeX - 0.55, 1.2 + (k % 3) * 0.3, z, 1.0 + 0.2 * (k % 2), 2.6 + 0.4 * (k % 3), w, 20 + k, 12);
    blob(S.edgeX + 0.5, T + 0.12, z + 0.4, 1.1, 0.42 + 0.12 * (k % 2), 1.0 + 0.15 * (k % 3), 40 + k, 10);
  });
  // a few broken blocks lying on the top at the far ends of the edge
  for (const [x, z, r, k] of [[3.2, -13.0, 0.55, 0], [4.4, -11.8, 0.4, 1], [3.6, 12.4, 0.6, 2], [5.0, 13.6, 0.45, 3]]) blob(x, T + r * 0.4, z, r * 1.3, r, r * 1.1, 60 + k, 8);
  const g = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  // the berg's colouring
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const SNOW = new THREE.Color(0xf1f5f8);
  const WALL = new THREE.Color(0xb3d2e0);
  const BLUE = new THREE.Color(0x3f86a8);
  const DEEP = new THREE.Color(0x1f5f80);
  const WET = new THREE.Color(0x2b5a68);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = nor.getY(i);
    const crack = Math.pow(1 - Math.abs(2 * fbm2(x * 0.3 + z * 0.2, y * 0.4, 3, 71) - 1), 6);
    const streak = fbm2(x * 0.6 + z * 0.6, y * 0.1, 3, 73);
    c.copy(WALL).lerp(BLUE, clamp(0.55 * (streak - 0.4), 0, 1));
    c.lerp(DEEP, crack * 0.75);
    c.lerp(SNOW, smooth(0.5, 0.88, ny) * (0.75 + 0.25 * streak));
    c.lerp(WET, 0.8 * (1 - smooth(-0.5, 1.6, y)));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  const mat = new THREE.MeshStandardMaterial({ name: 'iceshelf:foot', vertexColors: true, roughness: 0.72, metalness: 0, emissive: new THREE.Color(0x0b1c26), emissiveIntensity: 1 });
  const m = new THREE.Mesh(g, mat);
  m.name = 'iceshelf:shelfFoot';
  m.receiveShadow = true;
  return m;
}

function iceMaterial() {
  return new THREE.MeshStandardMaterial({ name: 'iceshelf:ice', vertexColors: true, roughness: 0.32, metalness: 0.0, emissive: new THREE.Color(0x0a1820), emissiveIntensity: 1 });
}

function paintTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 1024, 256);
  const rng = new RNG(58);
  // the red bottom paint, ground on in long smears along the ridge, thick in the middle, torn at the ends
  for (let i = 0; i < 520; i++) {
    const x = rng.next() * 1024;
    const y = 70 + rng.next() * 150;
    const len = 30 + rng.next() * 260;
    const mid = 1 - Math.abs(x / 1024 - 0.5) * 1.6;
    const a = Math.max(0, mid) * (0.12 + rng.next() * 0.3);
    g.strokeStyle = `rgba(${130 + rng.next() * 50 | 0},${20 + rng.next() * 25 | 0},${14 + rng.next() * 12 | 0},${a})`;
    g.lineWidth = 1 + rng.next() * 7;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + len, y + (rng.next() - 0.5) * 8);
    g.stroke();
  }
  // a band of black topside paint above it, thinner, with the white line of the boot-top between
  for (let i = 0; i < 160; i++) {
    const x = 120 + rng.next() * 760;
    const y = 30 + rng.next() * 34;
    g.strokeStyle = `rgba(18,18,20,${0.15 + rng.next() * 0.4})`;
    g.lineWidth = 1 + rng.next() * 4;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 20 + rng.next() * 160, y + (rng.next() - 0.5) * 5);
    g.stroke();
  }
  for (let i = 0; i < 60; i++) {
    const x = 200 + rng.next() * 600;
    g.strokeStyle = `rgba(225,220,205,${0.2 + rng.next() * 0.3})`;
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x, 66);
    g.lineTo(x + 30 + rng.next() * 90, 67 + (rng.next() - 0.5) * 3);
    g.stroke();
  }
  // gouges through it: the steel cutting the ice, white scratches
  for (let i = 0; i < 90; i++) {
    const x = rng.next() * 1024;
    const y = 40 + rng.next() * 190;
    g.strokeStyle = `rgba(235,245,250,${0.25 + rng.next() * 0.4})`;
    g.lineWidth = 0.6 + rng.next() * 1.6;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 40 + rng.next() * 220, y + (rng.next() - 0.5) * 6);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class IceShelf {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'IceShelf';
    this.sea = new Seascape(game, { seed: 1 });
    this.sea.setWaveScale(0.3); // among the ice the swell is damped
    this.foam = new FoamField(this.sea, { capacity: 320 });
    this.spray = new Spray({ seed: 9 });
    this.group.add(this.foam.mesh, this.spray.drops.mesh, this.spray.mists.mesh, this.spray.streams.mesh);
    this._rng = new RNG(909);
    this.edge = { x: S.edgeX, top: S.top, climbZ: S.climbZ };

    // ---- the berg behind
    const B = S.berg;
    this.berg = new Iceberg({ seed: 7, height: B.height, radius: B.radius, sea: this.sea });
    this.berg.group.position.set(B.x, 0, B.z);
    this.berg.group.rotation.y = Math.PI; // its steep face toward the shelf
    this.group.add(this.berg.group);
    this.berg.material.color.setRGB(0.86, 0.88, 0.9);
    // (the film's berg is kept for its ice material, which the loose lumps share; what stands behind the shelf is the
    // towering mass built here)
    this.berg.group.visible = false;
    this.bergMass = buildBergMass();
    this.group.add(this.bergMass);
    this.shelfFoot = buildShelfFoot();
    this.group.add(this.shelfFoot);

    // ---- the shelf: a grid, fine near the edge
    this._buildShelf();
    this._buildPaint();
    this._buildBoats();

    // ---- the light: dawn
    this.sunDir = new THREE.Vector3(0.62, 0.1, -0.78).normalize();
    this.sun = new THREE.DirectionalLight(0xffc49a, 1.6);
    this.sun.name = 'iceshelf:sun';
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -24;
    sc.right = 24;
    sc.top = 24;
    sc.bottom = -24;
    sc.near = 1;
    sc.far = 200;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.sun.target.position.set(12, S.top, 0);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 90);
    this.group.add(this.sun, this.sun.target);
    // (the sky light, fog and glow are the seascape's: dawn colours put on them in setDawn)
    this.sea.moonDir.copy(this.sunDir);
    this.sea.moonLight.intensity = 0; // the moon has set
    this.sea.sky.moon.z = 0;
    this.sea.sky.starHaze.z = 0;
    this._dawn = { fog: new THREE.Color(), zenith: new THREE.Color(), glow: new THREE.Color(), sky: new THREE.Color(), ground: new THREE.Color() };
    this.red = 0;
    this.dawn = 0;

    // ---- the helicopter, the flare
    this.heli = new Helicopter();
    this.heli.group.position.set(-900, 60, 300);
    this.group.add(this.heli.group, this.heli.ladder.group);
    this.flare = new Flare();
    this.group.add(this.flare.group);
    this.setDawn(0.3);
  }

  attach(scene) {
    scene.add(this.group);
    this.sea.attach(scene);
    this._applyLight();
  }

  // --------------------------------------------------------------------------------------------- building

  _buildShelf() {
    const xs = [];
    for (let x = -2; x < 4; x += 0.12) xs.push(x);
    for (let x = 4; x < 50; x += 0.5) xs.push(x);
    const zs = [];
    for (let z = -S.halfZ - 6; z <= S.halfZ + 6; z += 0.3) zs.push(z);
    this._xs = xs;
    this._zs = zs;
    const NX = xs.length;
    const NZ = zs.length;
    const H = new Float32Array(NX * NZ);
    const pos = [];
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) {
        const y = topAt(xs[i], zs[j]);
        H[j * NX + i] = y;
        // the walls fluted a little (vertices of steep cells pushed in and out along x)
        const steep = y < S.top - 0.4 && y > -3.5 && Math.abs(zs[j] - S.climbZ) > 8 ? 0.12 * fbm2(zs[j] * 1.4, y * 0.8, 2, 3) : 0;
        pos.push(xs[i] + steep, y, zs[j]);
      }
    }
    this._H = H;
    const idx = [];
    for (let j = 0; j < NZ - 1; j++) {
      for (let i = 0; i < NX - 1; i++) {
        const a = j * NX + i;
        const b = a + 1;
        const c = a + NX;
        const d = c + 1;
        // keep only cells that touch the ice (not open sea at -4 all round)
        if (H[a] < -3.9 && H[b] < -3.9 && H[c] < -3.9 && H[d] < -3.9) continue;
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const geo = colorIce(g);
    this.iceMat = iceMaterial();
    this.shelf = new THREE.Mesh(geo, this.iceMat);
    this.shelf.name = 'iceshelf:shelf';
    this.shelf.receiveShadow = true;
    this.shelf.castShadow = false; // (a heightfield shadowing itself under a low sun is all acne)
    this.group.add(this.shelf);
    // the ice broken off where she struck: big crushed blocks at the foot aft of the scraped paint
    for (const [z, sz, k] of [[-8.6, 1.5, 0], [-7.4, 1.1, 1], [-9.6, 0.9, 2], [-10.4, 1.3, 3]]) {
      const m = createIceChunk(sz, 300 + k);
      m.material = this.berg.material;
      m.position.set(edgeX(z) - 0.8 - 0.3 * k, -0.05, z);
      m.rotation.set(0.3 * k, k * 1.3, 0.2);
      m.castShadow = true;
      this.group.add(m);
      (this._crushed ||= []).push(m);
    }
    // loose ice: lumps along the foot of the edge and round the boat's bow, never in the climb
    this._chunks = [];
    const rng = new RNG(5);
    for (let k = 0; k < 16; k++) {
      const z = -S.halfZ + rng.next() * 2 * S.halfZ;
      if (Math.abs(z - S.climbZ) < 4) continue;
      const m = createIceChunk(0.5 + rng.next() * 0.9, 100 + k);
      m.material = this.berg.material;
      m.position.set(edgeX(z) - 0.9 - rng.next(), -0.1, z);
      m.castShadow = true;
      this.group.add(m);
      this._chunks.push(m);
    }
  }

  /** Height of the ice mesh at (x, z) (the grid, interpolated). -Infinity in the sea. */
  groundAt(x, z) {
    const xs = this._xs;
    const zs = this._zs;
    if (x < xs[0] || x > xs[xs.length - 1] || z < zs[0] || z > zs[zs.length - 1]) return -Infinity;
    let i = 0;
    let lo = 0;
    let hi = xs.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (xs[m] <= x) lo = m;
      else hi = m;
    }
    i = lo;
    const fx = (x - xs[i]) / (xs[i + 1] - xs[i]);
    const j = clamp(Math.floor((z - zs[0]) / 0.3), 0, zs.length - 2);
    const fz = (z - zs[j]) / (zs[j + 1] - zs[j]);
    const NX = xs.length;
    const H = this._H;
    const h00 = H[j * NX + i];
    const h10 = H[j * NX + i + 1];
    const h01 = H[(j + 1) * NX + i];
    const h11 = H[(j + 1) * NX + i + 1];
    const y = lerp(lerp(h00, h10, fx), lerp(h01, h11, fx), fz);
    return y < -3.5 ? -Infinity : y;
  }

  onShelf(x, z) {
    const y = this.groundAt(x, z);
    if (!(y > S.top - 0.25 && y < S.top + 0.3)) return false;
    return x >= S.edgeX + 0.1;
  }

  /**
   * The x of the face of the wall at (z, y). Along the boat, the paint and the climb that is the near face's own surface
   * (faceX: real-scale ice, bulging and fluted, in front of the shelf's coarse wall); elsewhere the shelf mesh's.
   */
  wallX(z, y) {
    if (Math.abs(z - S.climbZ) <= FACE.half && y >= FACE.y0 && y <= S.top) return faceX(z, y);
    let lo = edgeX(z) - 0.8;
    let hi = edgeX(z) + 0.8;
    for (let i = 0; i < 24; i++) {
      const m = 0.5 * (lo + hi);
      if (this.groundAt(m, z) >= y) hi = m;
      else lo = m;
    }
    return 0.5 * (lo + hi);
  }

  _buildPaint() {
    const P = S.paint;
    const map = paintTexture();
    const mat = new THREE.MeshStandardMaterial({ name: 'iceshelf:paint', map, transparent: true, roughness: 0.55, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false, side: THREE.DoubleSide });
    // the near face first: real-scale ice where the boat lies, the paint and the climb
    {
      const st = FACE.step;
      const nz = Math.round((2 * FACE.half) / st);
      const ny = Math.round((S.top - FACE.y0) / st);
      const fp = [];
      for (let j = 0; j <= ny; j++) {
        const y = FACE.y0 + j * st;
        for (let i = 0; i <= nz; i++) {
          const z = S.climbZ - FACE.half + i * st;
          fp.push(faceX(z, y), y, z);
        }
      }
      const fi = [];
      const W = nz + 1;
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nz; i++) {
          const a = j * W + i;
          fi.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); // facing -X
        }
      }
      const fg = new THREE.BufferGeometry();
      fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
      fg.setIndex(fi);
      const geo = colorIce(fg);
      this.face = new THREE.Mesh(geo, this.iceMat);
      this.face.name = 'iceshelf:nearFace';
      this.face.receiveShadow = true;
      this.group.add(this.face);
    }
    // the paint on it, along the waterline where her side ground along the ice: on the face's own grid, 2.5 cm out
    const st = FACE.step;
    const z0 = S.climbZ - FACE.half + Math.round((P.z - P.length / 2 - (S.climbZ - FACE.half)) / st) * st;
    const NX = Math.round(P.length / st);
    const j0 = Math.round((P.y0 - FACE.y0) / st);
    const NV = Math.round((P.y1 - P.y0) / st);
    const pos = [];
    const uv = [];
    for (let v = 0; v <= NV; v++) {
      const y = FACE.y0 + (j0 + v) * st;
      for (let i = 0; i <= NX; i++) {
        const z = z0 + i * st;
        pos.push(faceX(z, y) - 0.025, y, z);
        uv.push(1 - i / NX, v / NV);
      }
    }
    const idx = [];
    for (let v = 0; v < NV; v++) {
      for (let i = 0; i < NX; i++) {
        const a = v * (NX + 1) + i;
        idx.push(a, a + 1, a + NX + 1, a + 1, a + NX + 2, a + NX + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'iceshelf:paintDecal';
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.paint = { x: this.wallX(P.z, (P.y0 + P.y1) / 2), y: (P.y0 + P.y1) / 2, z: P.z, mesh };
  }

  _buildBoats() {
    this.mats = new OpenSeaMaterials();
    this.oars = new OarSet(this.mats, 2);
    this.group.add(this.oars.mesh);
    // the last boat, fetched up against the ice: her starboard side to the wall, held there by the swell
    const B = S.boat;
    const boat = new Lifeboat(this.mats, this.oars, 0, 31);
    boat.object.name = 'iceshelf:boat';
    boat.x = B.x;
    boat.z = B.z;
    boat.heading = B.heading;
    boat.mesh.castShadow = true;
    boat.mesh.receiveShadow = true;
    this.group.add(boat.object, boat.rope.mesh);
    this.floater = boat;
    this.dryMask = this._buildDryMask(boat);
    this.floor = 0.19 - boat.draft; // the top of her bottom boards, in her frame
    // the locker: a box on the bottom boards against the stern sheets, its lid hinged at its aft edge
    const locker = new THREE.Group();
    locker.name = 'iceshelf:locker';
    const X0 = -2.75;
    const X1 = -2.3;
    const W = X1 - X0; // along the boat
    const D = 0.6; // across
    const Ht = 0.66; // its lid 0.78 over the bottom boards
    locker.position.set(X1, this.floor + 0.12 + Ht, 0); // the middle of the lid's front (forward) edge
    boat.object.add(locker);
    const wood = new THREE.MeshStandardMaterial({ name: 'iceshelf:lockerWood', color: 0x7a5a3a, roughness: 0.8 });
    const dark = new THREE.MeshStandardMaterial({ name: 'iceshelf:lockerIn', color: 0x241a12, roughness: 0.9 });
    this._lockerMats = [wood, dark];
    const box = (w, h, d, x, y, z, m = wood) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      o.position.set(x, y, z);
      o.castShadow = true;
      o.receiveShadow = true;
      locker.add(o);
      return o;
    };
    box(W, 0.02, D, -W / 2, -Ht, 0, dark);
    box(0.02, Ht, D, 0, -Ht / 2, 0); // the front
    box(0.02, Ht, D, -W, -Ht / 2, 0); // the back
    box(W, Ht, 0.02, -W / 2, -Ht / 2, -D / 2);
    box(W, Ht, 0.02, -W / 2, -Ht / 2, D / 2);
    box(W, 0.12, D * 0.9, -W / 2, -Ht - 0.06, 0, dark); // its feet on the boards
    const hinge = new THREE.Group();
    hinge.position.set(-W, 0, 0); // the aft edge
    locker.add(hinge);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(W + 0.03, 0.025, D + 0.03), wood);
    lid.position.set(W / 2, 0.0125, 0);
    lid.castShadow = true;
    hinge.add(lid);
    const brass = new THREE.MeshStandardMaterial({ color: 0xa88440, metalness: 0.8, roughness: 0.35 });
    this._lockerMats.push(brass);
    const hasp = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.045, 0.06), brass);
    hasp.position.set(W + 0.006, -0.008, 0);
    hinge.add(hasp);
    const front = new THREE.Object3D();
    front.position.set(W, 0.02, 0);
    hinge.add(front);
    // inside: the pistol and two cartridges
    const pistol = new FlarePistol();
    pistol.group.position.set(-0.2, -Ht + 0.04, -0.08);
    pistol.group.rotation.set(-Math.PI / 2, 0, 1.2);
    locker.add(pistol.group);
    const cartridges = [new Cartridge(), new Cartridge()];
    cartridges.forEach((c, i) => {
      c.group.position.set(-0.22, -Ht + 0.03, 0.12 + 0.05 * i);
      c.group.rotation.set(0, Math.PI / 2, 0);
      locker.add(c.group);
    });
    const L = {
      group: locker,
      lid: hinge,
      open: 0,
      front,
      edge: new THREE.Vector3(),
      // where a figure stands to lift it (her frame: on the boards, facing aft), 0.5 m short of the front edge
      standLocal: new THREE.Vector3(X1 + 0.46, this.floor, 0),
      setOpen: (k) => {
        if (!Number.isFinite(k)) return;
        L.open = clamp(k, 0, 1);
        hinge.rotation.z = 1.95 * L.open; // the front edge up and over aft
        hinge.updateMatrixWorld(true);
        front.getWorldPosition(L.edge);
      },
    };
    this.boat = { object: boat.object, hull: boat, locker: L, pistol, cartridges };
    // the parrot, in its cage, on the stern sheets
    this.parrot = null;
    try {
      this.parrot = new Parrot({ seed: 77 });
    } catch {
      this.parrot = null;
    }
    if (this.parrot && this.parrot.group) {
      this.parrot.group.position.set(-2.7, 0.55 - boat.draft + 0.45, 0.25);
      this.parrot.group.rotation.y = Math.PI / 2;
      boat.object.add(this.parrot.group);
    }
  }

  /**
   * The sea is one plane: inside an open boat floating at her draft it would show over her bottom boards. A cap the
   * shape of her inside at a little over the waterline writes depth only, after everything solid is drawn and before
   * the sea (the ocean is drawn last of the solid things here: renderOrder 1), so the sea never shows inside her while
   * her boards, her people and the things in her (drawn before it) do.
   */
  _buildDryMask(boat) {
    const pts = [];
    const N = 24;
    const y = 0.06; // her frame (the waterline is 0)
    const h = y + boat.draft; // height over the keel
    for (let i = 0; i <= N; i++) {
      const x = -LIFEBOAT_L / 2 + (LIFEBOAT_L * i) / N;
      pts.push(new THREE.Vector2(x * 0.995, Math.max(0, boatHalf(x, h) - 0.03)));
    }
    for (let i = N; i >= 0; i--) {
      const x = -LIFEBOAT_L / 2 + (LIFEBOAT_L * i) / N;
      pts.push(new THREE.Vector2(x * 0.995, -Math.max(0, boatHalf(x, h) - 0.03)));
    }
    const geo = new THREE.ShapeGeometry(new THREE.Shape(pts));
    geo.rotateX(Math.PI / 2); // (x, y) of the shape -> (x, z) of her frame
    const mask = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }));
    mask.name = 'iceshelf:dryMask';
    mask.position.y = y;
    mask.renderOrder = 0.5;
    boat.object.add(mask);
    this.sea.ocean.mesh.renderOrder = 1;
    return mask;
  }

  /** A point in the boat's frame, in the world now. */
  boatPoint(local, out = new THREE.Vector3()) {
    return out.copy(local).applyMatrix4(this.floater.object.matrixWorld);
  }

  /** The figure heading (radians about +Y, 0 = +Z) that faces along the boat's local direction `yaw` (0 = her bow). */
  boatHeading(yaw = 0) {
    return this.floater.heading + Math.PI / 2 + yaw;
  }


  // --------------------------------------------------------------------------------------------- the sea

  getHeightAt(x, z) {
    return this.sea.getHeightAt(x, z);
  }

  getSurfaceAt(x, z, out = {}) {
    return this.sea.getSurfaceAt(x, z, undefined, out);
  }

  // --------------------------------------------------------------------------------------------- light

  setDawn(k) {
    if (!Number.isFinite(k)) return;
    this.dawn = clamp(k, 0, 1);
    this._applyLight();
  }

  setRed(k) {
    if (!Number.isFinite(k)) return;
    this.red = clamp(k, 0, 1);
    this._applyLight();
  }

  _applyLight() {
    const d = this.dawn;
    const r = this.red;
    const D = this._dawn;
    const sea = this.sea;
    const su = sea.skyUniforms;
    const RED = new THREE.Color(0xc0281c);
    D.fog.setRGB(lerp(0.42, 0.62, d), lerp(0.46, 0.56, d), lerp(0.53, 0.56, d)).lerp(RED.clone().multiplyScalar(0.7), r * 0.55);
    sea.setFog({ color: D.fog, density: 0.0021 });
    // (setFog puts the night's stars and moon back: first light has neither)
    sea.sky.starHaze.z = 0;
    sea.sky.moon.z = 0;
    su.uZenith.value.setRGB(lerp(0.16, 0.24, d), lerp(0.22, 0.3, d), lerp(0.32, 0.42, d)).lerp(new THREE.Color(0x4a0e0a), r * 0.6);
    su.uGlowColor.value.setRGB(lerp(0.45, 0.95, d), lerp(0.3, 0.52, d), lerp(0.25, 0.3, d)).lerp(RED, r * 0.5);
    su.uSkyParams.value.set(5, 1.2 + 0.8 * d, 0.6);
    sea.ambient.intensity = 1.25 + 0.4 * d + 0.8 * r;
    sea.ambient.color.setRGB(lerp(0.55, 0.72, d), lerp(0.62, 0.66, d), lerp(0.74, 0.7, d)).lerp(new THREE.Color(0xff3a26), r * 0.75);
    sea.ambient.groundColor.setRGB(0.16, 0.2, 0.24).lerp(new THREE.Color(0x3a0806), r * 0.7);
    sea.ocean.uniforms.uDeep.value.setRGB(0.07, 0.11, 0.14).lerp(new THREE.Color(0x2a0705), r * 0.5);
    if (this.sun) {
      this.sun.intensity = lerp(0.35, 1.7, d) * (1 - 0.6 * r);
      this.sun.color.setRGB(1, lerp(0.7, 0.8, d), lerp(0.55, 0.62, d));
    }
    this.foam.light = 1.4;
  }

  // --------------------------------------------------------------------------------------------- per frame

  update(dt, time, camera) {
    if (!(dt > 0)) return;
    this.sea.update(dt, camera);
    this.berg.update(dt);
    this.floater.update(dt, this);
    // (she sits at her own draft: the dry mask inside her keeps the sea plane out of her, see _buildDryMask)
    this.floater.object.updateMatrixWorld(true);
    this.boat.locker.front.getWorldPosition(this.boat.locker.edge);
    this.parrot?.update(dt, time);
    this.oars.update();
    this.heli.update(dt);
    this.flare.update(dt, camera);
    // the swell working at the foot of the edge: torn foam where it meets the ice
    this._foamT = (this._foamT || 0) - dt;
    if (this._foamT <= 0) {
      this._foamT = 0.12;
      const z = -S.halfZ + this._rng.next() * 2 * S.halfZ;
      this.foam.add({ x: edgeX(z) - 0.25 - this._rng.next() * 0.8, z, kind: 'patch', length: 1.2 + this._rng.next() * 1.8, width: 0.5, grow: 1.4, life: 3.5, fadeIn: 0.3, alpha: 0.7, angle: Math.PI / 2 });
    }
    this.spray.update(dt);
    this.foam.update(dt);
  }

  dispose() {
    this.heli.dispose();
    this.flare.dispose();
    this.boat.pistol.dispose();
    for (const c of this.boat.cartridges) c.dispose();
    this.boat.locker.group.traverse((o) => o.isMesh && o.geometry.dispose());
    for (const m of this._lockerMats) m.dispose();
    this.parrot?.dispose();
    this.floater.dispose();
    this.oars.dispose();
    this.mats.dispose();
    for (const c of this._chunks) c.geometry.dispose();
    for (const c of this._crushed || []) c.geometry.dispose();
    this.shelf.geometry.dispose();
    this.bergMass.geometry.dispose();
    this.bergMass.material.dispose();
    this.shelfFoot.geometry.dispose();
    this.shelfFoot.material.dispose();
    this.face.geometry.dispose();
    this.iceMat.dispose();
    this.dryMask.geometry.dispose();
    this.dryMask.material.dispose();
    this.paint.mesh.geometry.dispose();
    this.paint.mesh.material.map?.dispose();
    this.paint.mesh.material.dispose();
    this.sun.shadow.map?.dispose();
    const iceMap = this.berg.material.map;
    const foamMap = this.berg.skirtUniforms.uFoam.value;
    this.berg.dispose();
    iceMap?.dispose();
    foamMap?.dispose();
    this.foam.dispose();
    this.spray.dispose();
    this.sea.dispose();
    this.group.removeFromParent();
  }
}
