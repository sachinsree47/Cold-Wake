// Ice: the iceberg (faceted body, turquoise underwater mass, waterline foam, growlers), single jagged chunks and a
// floating field of brash ice. Everything is deterministic for a given seed. See the contract in Seascape.js.
//
//   new Iceberg({ seed = 7, height = 26, radius = 34, sea?, clearOf? })
//     clearOf (radians, local, measured like waterlineRadius): the growlers keep to the far side from that heading
//     (the film's berg: no growler may lie in the path of the ship that grinds along its local -X side)
//     group                      origin at the waterline centre. The steep cliff under the summit faces local -X
//                                (toward a ship coming along +X) and LEANS BACK from it: above the water nothing on
//                                that side stands out beyond the berg's own waterline (FACE_LEAN, see leanBack), so
//                                a hull laid against the waterline there is never cut by the ice above it.
//                                A low shelf runs out to local -Z
//     height, radius             as built (metres above the water / waterline half-span)
//     body, skirt, growlers      the three meshes (berg, waterline skirt, InstancedMesh of growlers)
//     waterlineRadius(angle)     distance from the origin to the berg's waterline, in the group's local frame
//                                (angle measured from local +X toward +Z) - e.g. to aim the ship's collision point
//     update(dt, time?)          optional: foam and growlers ride the swell by themselves, following opts.sea or
//                                else the Seascape attached to the scene being rendered (wave clock and scale);
//                                passing a time pins the clock to it; with no sea anywhere, dt is counted
//     dispose()
//
//   new IceField({ seed = 3, count = 60, radius = 30, size = [0.25, 1.1], sea? })
//     brash ice: an InstancedMesh of small chunks scattered over a disc round the group origin, bobbing on the sea.
//     group, update(dt, time?), dispose()
//
//   createIceChunk(size = 1, seed = 1) -> THREE.Mesh   one jagged lump about `size` metres across, centred on its origin
//
//   finishIce(indexed, rng, { yMin, yMax, wetLine?, uvScale? }) -> non-indexed BufferGeometry   the berg's look
//     (facet colours by facing, wet foot, box-mapped strata) for other ice built elsewhere (the film's contact
//     flank, cinematic/IceContact.js); disposes `indexed`. Draw it with an Iceberg's `material` (flat shading).

import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from '../../config.js';
import { RNG, TAU, smoothstep } from '../../core/mathx.js';
import { iceTexture, foamTexture } from './paint.js';
import { WAVES, waveSample, wavePhases } from './waves.js';
import { OCEAN_HEIGHT_GLSL } from './Ocean.js';

const C_TOP = new THREE.Color(0xf4f9fc);
const C_ICE = new THREE.Color(PALETTE.ice);
const C_SHADOW = new THREE.Color(PALETTE.iceShadow);
const C_DEEP = new THREE.Color(0x335f80);
const C_WET = new THREE.Color(0x5f97a8);

function iceMaterial() {
  return new THREE.MeshLambertMaterial({
    name: 'Ice',
    map: iceTexture(),
    vertexColors: true,
    flatShading: true,
    emissive: new THREE.Color(0x0b1b29),
  });
}

/**
 * Turn an indexed position-only geometry into flat-shaded ice: one normal per facet, an albedo per facet chosen by
 * which way it faces (snow-dusted tops, blue walls, deep blue undersides, the odd vein of clear ice), darker and
 * greener at the wet foot, and box-mapped UVs so the painted strata run horizontally on every wall.
 */
export function finishIce(indexed, rng, { yMin, yMax, wetLine = false, uvScale = 0.08 }) {
  const geo = indexed.toNonIndexed();
  indexed.dispose();
  geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const uvs = new Float32Array(pos.count * 2);
  const face = new THREE.Color();
  const c = new THREE.Color();
  for (let f = 0; f < pos.count; f += 3) {
    const nx = nor.getX(f);
    const ny = nor.getY(f);
    const nz = nor.getZ(f);
    if (ny > 0.5) face.copy(C_ICE).lerp(C_TOP, smoothstep(0.5, 0.92, ny));
    else if (ny > -0.25) face.copy(C_SHADOW).lerp(C_ICE, smoothstep(-0.25, 0.5, ny));
    else face.copy(C_DEEP).lerp(C_SHADOW, smoothstep(-0.95, -0.25, ny));
    const r = rng.next();
    if (r < 0.16) face.lerp(C_SHADOW, 0.6);
    else if (r < 0.22) face.lerp(C_DEEP, 0.45);
    else if (r > 0.9) face.lerp(C_TOP, 0.55);
    face.multiplyScalar(0.9 + rng.next() * 0.14);
    const ax = Math.abs(nx);
    const ay = Math.abs(ny);
    const az = Math.abs(nz);
    for (let k = 0; k < 3; k++) {
      const i = f + k;
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      c.copy(face).multiplyScalar(0.8 + 0.2 * smoothstep(yMin, yMax, y));
      if (wetLine) c.lerp(C_WET, 0.55 * (1 - smoothstep(-0.2, 2.4, y)));
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
      let u;
      let v;
      if (ay > ax && ay > az) {
        u = x;
        v = z;
      } else {
        u = ax > az ? z : x;
        v = y * 1.1;
      }
      uvs[i * 2] = u * uvScale;
      uvs[i * 2 + 1] = v * uvScale;
    }
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** 0 outside [a, d], 1 inside [b, c], smooth in between. */
const bump = (v, a, b, c, d) => smoothstep(a, b, v) * (1 - smoothstep(c, d, v));

/**
 * One lump of the berg: rings of vertices stacked up a leaning axis (star-shaped round it), closed by a point
 * or a flat top. Columns keep a fixed radial offset so the walls are fluted top to bottom.
 */
function buildLump(rng, s) {
  const M = s.segments;
  const rot = rng.range(0, TAU);
  const angles = [];
  const flutes = [];
  for (let j = 0; j < M; j++) {
    angles.push(rot + ((j + rng.range(-0.3, 0.3)) / M) * TAU);
    flutes.push(1 + rng.range(-1, 1) * (s.flute ?? 0.2));
  }
  const pos = [];
  const centre = (f) => {
    const lean = Math.pow(Math.max(f, 0), 1.3) * s.radius;
    return [s.x + s.lean[0] * lean, s.z + s.lean[1] * lean];
  };
  const rings = s.profile.length;
  for (let k = 0; k < rings; k++) {
    const [f, scale] = s.profile[k];
    const [cx, cz] = centre(f);
    let y = f * s.height;
    // keep the rings that shape the waterline notch exactly where they are
    if (k > 0 && k < rings - 1 && Math.abs(y) > 2.5) y += rng.range(-0.03, 0.03) * s.height;
    for (let j = 0; j < M; j++) {
      // each ring twists a little so the facets do not line up into columns
      const a = angles[j] + rng.range(-0.22, 0.22) * (TAU / M);
      let r = s.radius * scale * flutes[j] * (1 + rng.range(-0.1, 0.1));
      if (s.bulge) {
        const b = s.bulge;
        r *= 1 + b.amount * Math.pow(Math.max(0, Math.cos(a - b.angle)), 3) * bump(f, b.from, b.peak, b.peak, b.to);
      }
      pos.push(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r);
    }
  }
  const last = rings - 1;
  const [tx, tz] = centre(s.capF);
  const jitter = s.cap === 'flat' ? 0 : s.radius * 0.12;
  pos.push(tx + rng.range(-jitter, jitter), s.capF * s.height, tz + rng.range(-jitter, jitter));
  const top = M * rings;
  const [bx, bz] = centre(0);
  pos.push(bx, s.profile[0][0] * s.height - 1.5, bz);
  const bottom = top + 1;

  const idx = [];
  const at = (k, j) => k * M + (j % M);
  for (let k = 0; k < last; k++) {
    for (let j = 0; j < M; j++) {
      const v00 = at(k, j);
      const v01 = at(k, j + 1);
      const v10 = at(k + 1, j);
      const v11 = at(k + 1, j + 1);
      if (rng.next() < 0.5) idx.push(v00, v10, v01, v01, v10, v11);
      else idx.push(v00, v10, v11, v00, v11, v01);
    }
  }
  for (let j = 0; j < M; j++) {
    idx.push(at(last, j), top, at(last, j + 1));
    idx.push(at(0, j), at(0, j + 1), bottom);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  return geo;
}

/** The berg's body: a tall leaning main peak, a lower spire, a rounded shoulder and a low flat shelf. */
function buildBody(rng, H, R) {
  const lumps = [
    {
      // the plinth: a massive cliff-sided block, flat-topped, that the peaks rise from
      x: 0.02 * R, z: 0.02 * R, radius: 0.66 * R, height: 0.3 * H, segments: 15, lean: [-0.08, 0.0], flute: 0.1,
      profile: [[-0.95, 0.8], [-0.22, 1.0], [0.06, 0.9], [0.3, 1.02], [0.62, 1.0], [0.9, 0.95]],
      cap: 'flat', capF: 1.0,
    },
    {
      // main peak: leans toward -X (the side a ship approaching along +X meets), so the summit sits off-centre over
      // a steep cliff (leanBack then pulls that cliff in behind the waterline: steep, never overhanging the ship)
      x: -0.16 * R, z: -0.06 * R, radius: 0.46 * R, height: H, segments: 12, lean: [-0.78, -0.2],
      profile: [[-0.3, 0.78], [-0.06, 1.0], [0.02, 0.9], [0.1, 1.0], [0.28, 0.97], [0.45, 0.88], [0.6, 0.68], [0.74, 0.46], [0.87, 0.25]],
      cap: 'peak', capF: 1.0,
      bulge: { angle: Math.PI - 0.1, amount: 0.3, from: 0.3, peak: 0.55, to: 0.75 },
    },
    {
      // second spire beside the summit: breaks the skyline with a saddle
      x: 0.14 * R, z: 0.2 * R, radius: 0.24 * R, height: 0.74 * H, segments: 9, lean: [-0.35, 0.3],
      profile: [[-0.3, 0.8], [-0.05, 1.0], [0.25, 1.0], [0.5, 0.82], [0.7, 0.58], [0.86, 0.3]],
      cap: 'peak', capF: 1.0,
    },
    {
      // sloping shoulder on the far side
      x: 0.46 * R, z: 0.14 * R, radius: 0.38 * R, height: 0.52 * H, segments: 8, lean: [0.25, 0.2], flute: 0.26,
      profile: [[-0.3, 0.8], [-0.06, 1.0], [0.04, 0.92], [0.16, 1.02], [0.4, 0.92], [0.62, 0.74], [0.8, 0.5], [0.93, 0.26]],
      cap: 'peak', capF: 1.0,
    },
    {
      // low, flat-topped shelf running out to port
      x: 0.16 * R, z: -0.56 * R, radius: 0.4 * R, height: 0.16 * H, segments: 10, lean: [-0.05, -0.2], flute: 0.1,
      profile: [[-1.4, 0.78], [-0.3, 1.0], [0.12, 0.92], [0.45, 1.02], [0.85, 0.98], [1.0, 0.86]],
      cap: 'flat', capF: 1.06,
    },
  ];
  const parts = lumps.map((s) => buildLump(rng, s));
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  leanBack(merged);
  return finishIce(merged, rng, { yMin: 0, yMax: H, wetLine: true, uvScale: 0.07 });
}

/** How far the ship-facing cliff leans back from the vertical: metres inward per metre of height (about 12 degrees). */
export const FACE_LEAN = 0.21;
const FACE_FROM = (70 * Math.PI) / 180; // the whole face within this angle of local -X leans back...
const FACE_TO = (112 * Math.PI) / 180; // ...easing out to the berg's own shape by here

/**
 * NO OVERHANG ON THE SIDE A SHIP COMES ALONG (local -X). Above the water every point of that half of the berg is
 * pulled in behind the berg's own waterline, further the higher it stands, so the cliff there leans BACK from the
 * ship's side, rugged, and the first ice a hull meets is the foot at the waterline. Before this the peak hung six
 * metres out over the water at deck height: a ship laid against the waterline had the ice wall cutting through
 * her plating and standing on her forecastle. The far side keeps its overhangs and its leaning summit.
 */
function leanBack(indexed) {
  const flat = indexed.toNonIndexed();
  const contour = waterlineContour(flat, 72);
  flat.dispose();
  const bins = contour.length;
  const radiusAt = (angle) => {
    const f = ((((angle / TAU) % 1) + 1) % 1) * bins;
    const i = Math.floor(f) % bins;
    const t = f - Math.floor(f);
    return contour[i] * (1 - t) + contour[(i + 1) % bins] * t;
  };
  const pos = indexed.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y <= 0.25) continue;
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-3) continue;
    const a = Math.atan2(z, x);
    const off = Math.abs(Math.atan2(Math.sin(a - Math.PI), Math.cos(a - Math.PI))); // angle away from local -X
    const w = 1 - smoothstep(FACE_FROM, FACE_TO, off);
    if (w <= 0) continue;
    // ledges and hollows down the face (the same for a given spot every time: no randomness here)
    const rugged = 0.5 + 0.5 * Math.sin(z * 0.37 + y * 0.9) * Math.sin(y * 0.53 + 1.7);
    const allowed = radiusAt(a) - smoothstep(0.25, 1.6, y) * (0.35 + FACE_LEAN * y + 1.2 * rugged);
    if (r <= allowed) continue;
    const k = (r + (Math.max(allowed, 0.5) - r) * w) / r;
    pos.setX(i, x * k);
    pos.setZ(i, z * k);
  }
  pos.needsUpdate = true;
}

/**
 * Where the body crosses y = 0: the largest distance from the origin in each of `bins` directions, sampled along
 * every waterline segment of every triangle. Gaps are filled from the neighbours.
 */
function waterlineContour(geo, bins) {
  const r = new Float32Array(bins);
  const pos = geo.attributes.position;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const hits = [];
  for (let f = 0; f < pos.count; f += 3) {
    for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(pos, f + k);
    hits.length = 0;
    for (let k = 0; k < 3; k++) {
      const u = p[k];
      const v = p[(k + 1) % 3];
      if (u.y < 0 !== v.y < 0) hits.push(new THREE.Vector3().lerpVectors(u, v, u.y / (u.y - v.y)));
    }
    if (hits.length < 2) continue;
    a.copy(hits[0]);
    b.copy(hits[1]);
    for (let s = 0; s <= 6; s++) {
      const x = a.x + ((b.x - a.x) * s) / 6;
      const z = a.z + ((b.z - a.z) * s) / 6;
      const bin = Math.floor(((Math.atan2(z, x) / TAU + 1) % 1) * bins) % bins;
      r[bin] = Math.max(r[bin], Math.hypot(x, z));
    }
  }
  for (let i = 0; i < bins; i++) {
    if (r[i] > 0) continue;
    let lo = 1;
    let hi = 1;
    while (r[(i - lo + bins) % bins] === 0 && lo < bins) lo++;
    while (r[(i + hi) % bins] === 0 && hi < bins) hi++;
    r[i] = (r[(i - lo + bins) % bins] * hi + r[(i + hi) % bins] * lo) / (lo + hi);
  }
  return r;
}

// ------------------------------------------------------------------------------------------ waterline skirt

const SKIRT_VERT = /* glsl */ `
  uniform float uWavePhase[${WAVES.length}];
  uniform float uWaveScale;
  uniform vec2 uPhaseOrigin;
  attribute float aRim;
  varying float vRim;
  varying vec2 vWorldXZ;
  #include <common>
  #include <fog_pars_vertex>
  ${OCEAN_HEIGHT_GLSL}

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    // ride the same displaced surface the ocean draws, a hair above it
    world.y = seaHeight(world.xz - uPhaseOrigin, distance(world.xz, cameraPosition.xz)) + 0.07;
    vRim = aRim;
    vWorldXZ = world.xz;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const SKIRT_FRAG = /* glsl */ `
  uniform sampler2D uFoam;
  uniform vec3 uGlowColor;
  uniform vec3 uFoamColor;
  uniform vec3 uSkirt; // x: foam band width, y: reach of the underwater mass, z: clock
  varying float vRim;
  varying vec2 vWorldXZ;
  #include <common>
  #include <fog_pars_fragment>

  void main() {
    float t = uSkirt.z;
    vec3 a = texture2D(uFoam, vWorldXZ * 0.085 + vec2(0.0041, 0.0027) * t).rgb;
    vec3 b = texture2D(uFoam, vWorldXZ * 0.23 + vec2(-0.0063, 0.0029) * t).rgb;
    float patchy = a.g;

    // foam: a ragged band clinging to the ice, its lace thinning outward, with lumps of slush
    float band = 1.0 - smoothstep(0.0, uSkirt.x * (0.45 + 1.1 * patchy), vRim);
    float lace = max(a.r, b.r * 0.85);
    float foam = clamp(band * (0.3 + 1.1 * lace) + band * band * b.b * 1.4, 0.0, 1.0);

    // the drowned foot of the berg: pale turquoise, fading as it shelves away into the dark
    float reach = uSkirt.y * (0.55 + 0.8 * patchy);
    float glow = 1.0 - smoothstep(-1.0, reach, vRim);
    glow *= glow * (0.75 + 0.5 * b.g);

    vec3 col = mix(uGlowColor, uFoamColor, foam);
    gl_FragColor = vec4(col, clamp(max(glow * 0.42, foam * 0.92), 0.0, 1.0));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

const SKIRT_RIMS = [-1.4, 0, 0.6, 1.5, 2.8, 4.6, 7, 10.5, 15, 21, 29];

function buildSkirt(contour) {
  const bins = contour.length;
  const pos = [];
  const rim = [];
  for (const d of SKIRT_RIMS) {
    for (let j = 0; j < bins; j++) {
      const a = (j / bins) * TAU;
      const r = contour[j] + d;
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      rim.push(d);
    }
  }
  const idx = [];
  for (let k = 0; k < SKIRT_RIMS.length - 1; k++) {
    for (let j = 0; j < bins; j++) {
      const v00 = k * bins + j;
      const v01 = k * bins + ((j + 1) % bins);
      const v10 = v00 + bins;
      const v11 = v01 + bins;
      idx.push(v00, v01, v10, v01, v11, v10);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aRim', new THREE.Float32BufferAttribute(rim, 1));
  geo.setIndex(idx);
  return geo;
}

// ------------------------------------------------------------------------------------------ chunks

const _v = new THREE.Vector3();

/** A jagged lump of unit size: a jittered icosphere sliced by a few cleavage planes, squashed a little. */
function chunkGeometry(seed, size = 1) {
  const rng = new RNG(seed * 92821 + 7);
  const ico = new THREE.IcosahedronGeometry(0.5, 1);
  ico.deleteAttribute('normal');
  ico.deleteAttribute('uv');
  const g = mergeVertices(ico);
  ico.dispose();
  const p = g.attributes.position;
  const planes = [];
  for (let i = 0; i < 4; i++) {
    const n = new THREE.Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize();
    planes.push({ n, d: rng.range(0.24, 0.4) });
  }
  const sx = rng.range(0.85, 1.15);
  const sy = rng.range(0.55, 0.85);
  const sz = rng.range(0.7, 1.0);
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i).multiplyScalar(1 + rng.range(-0.2, 0.2));
    for (const pl of planes) {
      const over = _v.dot(pl.n) - pl.d;
      if (over > 0) _v.addScaledVector(pl.n, -over);
    }
    p.setXYZ(i, _v.x * sx, _v.y * sy, _v.z * sz);
  }
  g.computeBoundingBox();
  const bb = g.boundingBox;
  const span = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z);
  bb.getCenter(_v);
  g.translate(-_v.x, -_v.y, -_v.z);
  g.scale(size / span, size / span, size / span);
  const half = (size * (bb.max.y - bb.min.y)) / span / 2;
  return finishIce(g, rng, { yMin: -half, yMax: half, uvScale: 0.6 / size });
}

export function createIceChunk(size = 1, seed = 1) {
  const mesh = new THREE.Mesh(chunkGeometry(seed, size), iceMaterial());
  mesh.name = 'IceChunk';
  return mesh;
}

// ------------------------------------------------------------------------------------------ floating ice

const _up = new THREE.Vector3(0, 1, 0);
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _yaw = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _sample = { height: 0, dx: 0, dz: 0 };

/**
 * Pieces that bob on the swell. Each item: { x, z, size, yaw, draft } in the owner's local frame (draft = how much
 * of the piece sits below the surface, as a fraction of its size).
 */
class Floaters {
  constructor(owner, geometry, material, items) {
    this.owner = owner;
    this.items = items;
    this.mesh = new THREE.InstancedMesh(geometry, material, items.length);
    this.mesh.frustumCulled = false; // instances move every frame; the set is tiny
  }

  update(time, scale) {
    const e = this.owner.group.matrixWorld.elements;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      // owner rotation about Y only: local -> world offset
      const wx = e[12] + e[0] * it.x + e[8] * it.z;
      const wz = e[14] + e[2] * it.x + e[10] * it.z;
      waveSample(wx, wz, time, _sample);
      _n.set(-_sample.dx * scale * 0.7, 1, -_sample.dz * scale * 0.7).normalize();
      _q.setFromUnitVectors(_up, _n);
      _yaw.setFromAxisAngle(_up, it.yaw);
      _q.multiply(_yaw);
      _v.set(it.x, _sample.height * scale - e[13] - it.size * it.draft, it.z);
      _s.setScalar(it.size);
      this.mesh.setMatrixAt(i, _m.compose(_v, _q, _s));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.dispose();
  }
}

/**
 * Wave clock of the floating ice. update(dt, time) pins it to `time`; update(dt) follows the sea (opts.sea, else the
 * Seascape attached to the scene being rendered) or, with no sea anywhere, counts dt itself. The surface state is
 * applied in update() and again just before every render, so ice nobody updates still rides the right swell.
 */
function advanceClock(obj, dt, time) {
  obj.pinned = Number.isFinite(time);
  obj.time = obj.pinned ? time : obj.time + dt;
}

function resolveClock(obj, scene) {
  const sea = obj.sea ?? scene?.userData?.seascape ?? null;
  return { time: obj.pinned || !sea ? obj.time : sea.time, scale: sea ? sea.waveScale : 1 };
}

export class Iceberg {
  constructor(opts = {}) {
    this.seed = opts.seed ?? 7;
    this.height = opts.height ?? 26;
    this.radius = opts.radius ?? 34;
    this.sea = opts.sea ?? null;
    this.time = 0;
    this.pinned = false;
    this.group = new THREE.Group();
    this.group.name = 'Iceberg';
    const rng = new RNG(this.seed * 7841 + 3);

    this.material = iceMaterial();
    this.body = new THREE.Mesh(buildBody(rng, this.height, this.radius), this.material);
    this.body.name = 'IcebergBody';
    this.contour = waterlineContour(this.body.geometry, 72);

    this._phases = new Float32Array(WAVES.length);
    this.skirtUniforms = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uWavePhase: { value: this._phases },
      uWaveScale: { value: 1 },
      uPhaseOrigin: { value: new THREE.Vector2() },
      uFoam: { value: foamTexture() },
      uGlowColor: { value: new THREE.Color(0x1f6b70) },
      uFoamColor: { value: new THREE.Color(0xa9c4d4) },
      uSkirt: { value: new THREE.Vector3(3.6, 0.5 * this.radius, 0) },
    };
    this.skirtMaterial = new THREE.ShaderMaterial({
      name: 'IcebergSkirt',
      uniforms: this.skirtUniforms,
      vertexShader: SKIRT_VERT,
      fragmentShader: SKIRT_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -8,
    });
    this.skirt = new THREE.Mesh(buildSkirt(this.contour), this.skirtMaterial);
    this.skirt.name = 'IcebergSkirt';
    this.skirt.frustumCulled = false; // displaced on the GPU
    this.skirt.renderOrder = 2;
    this.skirt.onBeforeRender = (renderer, scene) => this._apply(scene);

    // growlers: a few house-sized lumps calved off and drifting close by
    // (opts.clearOf: a local heading the growlers keep away from - the side a ship passes close along - so none can
    // stand in her way: they drift round the other side of the berg, within 100 degrees of the opposite heading)
    const items = [];
    for (let i = 0; i < 7; i++) {
      let a = rng.range(0, TAU);
      if (Number.isFinite(opts.clearOf)) a = opts.clearOf + Math.PI + (a / TAU - 0.5) * (200 * Math.PI) / 180;
      const d = this.waterlineRadius(a) + rng.range(5, 34);
      items.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, size: rng.range(1.4, 4.2), yaw: rng.range(0, TAU), draft: 0.3 });
    }
    this._growlerGeo = chunkGeometry(this.seed + 101);
    this.growlers = new Floaters(this, this._growlerGeo, this.material, items);
    this.growlers.mesh.name = 'Growlers';

    this.group.add(this.body, this.skirt, this.growlers.mesh);
    this.update(0, 0);
  }

  waterlineRadius(angle) {
    const bins = this.contour.length;
    const f = (((angle / TAU) % 1) + 1) % 1 * bins;
    const i = Math.floor(f) % bins;
    const t = f - Math.floor(f);
    return this.contour[i] * (1 - t) + this.contour[(i + 1) % bins] * t;
  }

  update(dt, time) {
    advanceClock(this, dt, time);
    this.group.updateWorldMatrix(true, false);
    this._apply(null);
  }

  _apply(scene) {
    const { time, scale } = resolveClock(this, scene);
    const e = this.group.matrixWorld.elements;
    wavePhases(e[12], e[14], time, this._phases);
    this.skirtUniforms.uPhaseOrigin.value.set(e[12], e[14]);
    this.skirtUniforms.uWaveScale.value = scale;
    this.skirtUniforms.uSkirt.value.z = time % 2000;
    this.growlers.update(time, scale);
  }

  dispose() {
    this.body.geometry.dispose();
    this.skirt.geometry.dispose();
    this._growlerGeo.dispose();
    this.growlers.dispose();
    this.material.dispose();
    this.skirtMaterial.dispose();
    this.group.removeFromParent();
  }
}

export class IceField {
  constructor(opts = {}) {
    this.seed = opts.seed ?? 3;
    this.sea = opts.sea ?? null;
    this.time = 0;
    this.pinned = false;
    const count = opts.count ?? 60;
    const radius = opts.radius ?? 30;
    const [minSize, maxSize] = opts.size ?? [0.25, 1.1];
    this.group = new THREE.Group();
    this.group.name = 'IceField';
    const rng = new RNG(this.seed * 4513 + 9);
    const items = [];
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, TAU);
      const d = Math.sqrt(rng.next()) * radius;
      const size = minSize + (maxSize - minSize) * Math.pow(rng.next(), 2);
      items.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, size, yaw: rng.range(0, TAU), draft: 0.35 });
    }
    this.material = iceMaterial();
    this._geo = chunkGeometry(this.seed + 17);
    this.floaters = new Floaters(this, this._geo, this.material, items);
    this.floaters.mesh.name = 'BrashIce';
    this.floaters.mesh.onBeforeRender = (renderer, scene) => this._apply(scene);
    this.group.add(this.floaters.mesh);
    this.update(0, 0);
  }

  update(dt, time) {
    advanceClock(this, dt, time);
    this.group.updateWorldMatrix(true, false);
    this._apply(null);
  }

  _apply(scene) {
    const { time, scale } = resolveClock(this, scene);
    this.floaters.update(time, scale);
  }

  dispose() {
    this._geo.dispose();
    this.floaters.dispose();
    this.material.dispose();
    this.group.removeFromParent();
  }
}
