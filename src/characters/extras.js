// Things a figure wears or drags along that are not its body: the kapok lifebelt on the chest, the contact shadow
// on the floor, and the "wet below this height" variant of the clothing materials.

import * as THREE from 'three';
import { paintStreaks, paintBlotches, hexCss } from '../core/textures.js';
import { RNG, lerp, smoothstep } from '../core/mathx.js';
import { grid, loft, merge, sampleTable } from './geo.js';
import { tileGrain } from './head.js';

// ------------------------------------------------------------------------------------------- lifebelt

/** The front cushions: how far round from the front they reach (radians) and how far they stand off the chest. */
export const BELT_FRONT = { az: 0.92, thick: 0.044 };
/** Height (chest joint frame) of the top edge of the cushions on a chest given by its rings. */
export const beltTop = (chest) => chest[Math.max(0, chest.length - 5)][0] - 0.012;
// A 1950s kapok lifejacket: two cushions on the chest, one across the back, a small one behind the neck, joined by
// webbing over the shoulders and a tape round the waist. Built on the surface of the figure's own chest rings.

const _c = [];

/** Point on the chest loft (chest joint frame) at loft angle a (PI = front) and height y, pushed out by `lift`. */
export function chestPoint(chest, sq, a, y, lift, out) {
  sampleTable(chest, y, _c);
  const [rx, rz, cx = 0, cz = 0] = _c;
  const ex = 2 / sq;
  const s = Math.sin(a);
  const c = Math.cos(a);
  const x = cx - rx * Math.sign(s) * Math.abs(s) ** ex;
  const z = cz - rz * Math.sign(c) * Math.abs(c) ** ex;
  // outward normal of the ring
  let nx = -(Math.sign(s) * Math.abs(s) ** (2 - ex)) / rx;
  let nz = -(Math.sign(c) * Math.abs(c) ** (2 - ex)) / rz;
  const l = Math.hypot(nx, nz) || 1;
  nx /= l;
  nz /= l;
  out[0] = x + nx * lift;
  out[1] = y;
  out[2] = z + nz * lift;
  return out;
}

/**
 * @param {number[][]} chest  the chest segment's rings [y, rx, rz, cx, cz], ascending y (chest joint frame)
 * @param {number} sq         the chest loft's squareness
 * @param {number} detail     2 hero, 1 crowd
 */
export function buildLifebelt(chest, sq, detail = 1) {
  chest = chest.map((r) => [r[0], r[1], r[2], r[3] || 0, r[4] || 0]);
  const parts = [];
  const hi = detail > 1;
  const y0 = chest[0][0] - 0.03; // the cushions hang a little below the ribs

  /** A pillow on the chest surface between loft angles a0..a1 and heights ya..yb; uv region [u0, u1]. */
  const cushion = (a0, a1, ya, yb, thick, u0, u1) => {
    const cols = hi ? 6 : 3;
    const rows = hi ? 6 : 3;
    const g = grid(
      rows + 1,
      cols,
      (i, j, P, UV) => {
        const u = j / cols;
        const v = i / rows;
        // flat-topped pillow: full thickness inside, falling to the cloth at the rim
        const k = (1 - Math.abs(2 * u - 1) ** 5) * (1 - Math.abs(2 * v - 1) ** 5);
        chestPoint(chest, sq, lerp(a0, a1, u), lerp(ya, yb, v), 0.004 + thick * k ** 0.45, P);
        UV[0] = lerp(u0, u1, u);
        UV[1] = v;
      },
      { wrap: false, outward: false },
    );
    parts.push(g);
  };
  const top = beltTop(chest); // about armpit height
  cushion(Math.PI - 0.92, Math.PI - 0.07, y0, top, 0.04, 0.02, 0.36); // his right, front
  cushion(Math.PI + 0.07, Math.PI + 0.92, y0, top, 0.04, 0.38, 0.72); // his left, front
  // the back cushion and the collar pillow are thin: long hair lies over them
  cushion(-0.8, 0.8, y0 + 0.02, top + 0.01, 0.02, 0.02, 0.72); // back
  // collar pillow behind the neck
  const neckY = chest[chest.length - 3][0];
  cushion(-0.75, 0.75, neckY - 0.03, neckY + 0.03, 0.018, 0.2, 0.54);
  // webbing over each shoulder, from the front cushions to the back one
  for (const s of [1, -1]) {
    const rows = hi ? 6 : 3;
    const g = grid(
      rows + 1,
      1,
      (i, j, P, UV) => {
        const v = i / rows;
        // up the front, over the shoulder (the angle swings round to the back), down the back
        const a = Math.PI + s * (0.5 + (j - 0.5) * 0.2) + s * smoothstep(0.3, 0.7, v) * (Math.PI - 1.0);
        const y = top - 0.01 + Math.sin(Math.PI * v) * (chest[chest.length - 3][0] - top + 0.012);
        chestPoint(chest, sq, a, y, 0.007, P);
        UV[0] = 0.78 + j * 0.2;
        UV[1] = v;
      },
      { wrap: false, outward: false },
    );
    parts.push(g);
  }
  // the tape round the waist
  const tape = loft(
    [y0 + 0.02, y0 + 0.045].map((y) => {
      sampleTable(chest, y, _c);
      return [y, _c[0] + 0.007, _c[1] + 0.007, _c[2] || 0, _c[3] || 0];
    }),
    { sides: hi ? 14 : 8, sq },
  );
  const tuv = tape.attributes.uv;
  for (let i = 0; i < tuv.count; i++) tuv.setXY(i, 0.78 + 0.2 * tuv.getY(i), tuv.getX(i) * 3);
  parts.push(tape);
  const g = merge(parts);
  // every part must face outward: compare each triangle with the direction away from the body's axis
  const pos = g.attributes.position;
  const idx = g.index.array;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    a.fromBufferAttribute(pos, idx[i]);
    b.fromBufferAttribute(pos, idx[i + 1]);
    c.fromBufferAttribute(pos, idx[i + 2]);
    n.crossVectors(b.sub(a), c.sub(a));
    if (n.x * a.x + n.z * a.z < 0) {
      const t = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = t;
    }
  }
  g.computeVertexNormals();
  return g;
}

/** Canvas of the lifebelt: u 0 .. 0.74 the quilted cushions, u 0.76 .. 1 the webbing. */
export function paintLifebelt() {
  return (ctx, W, H) => {
    const px = W / 256;
    const canvasCol = 0xcfc6ac;
    ctx.fillStyle = hexCss(canvasCol);
    ctx.fillRect(0, 0, W, H);
    paintStreaks(ctx, W, H, { seed: 301, count: W * 2, color: '#000', alpha: 0.05, direction: 'y', minLen: 0.05, maxLen: 0.3 });
    paintStreaks(ctx, W, H, { seed: 303, count: W * 2, color: '#fff', alpha: 0.05, direction: 'x', minLen: 0.03, maxLen: 0.2 });
    paintBlotches(ctx, W, H, { seed: 305, count: 14, color: 'rgba(90,70,40,1)', alpha: 0.1, minR: 0.05, maxR: 0.2 });
    // quilting: vertical channels with a seam across the middle; every channel is rounded
    const chan = 9;
    for (let i = 0; i < chan; i++) {
      const x0 = (i / chan) * W * 0.74;
      const w = (W * 0.74) / chan;
      const g = ctx.createLinearGradient(x0, 0, x0 + w, 0);
      g.addColorStop(0, 'rgba(60,45,25,0.42)');
      g.addColorStop(0.2, 'rgba(60,45,25,0)');
      g.addColorStop(0.5, 'rgba(255,250,235,0.16)');
      g.addColorStop(0.8, 'rgba(60,45,25,0)');
      g.addColorStop(1, 'rgba(60,45,25,0.42)');
      ctx.fillStyle = g;
      ctx.fillRect(x0, 0, w, H);
    }
    for (const y of [0.5]) {
      const g = ctx.createLinearGradient(0, H * (y - 0.05), 0, H * (y + 0.05));
      g.addColorStop(0, 'rgba(60,45,25,0)');
      g.addColorStop(0.5, 'rgba(60,45,25,0.5)');
      g.addColorStop(1, 'rgba(60,45,25,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, H * (y - 0.05), W * 0.74, H * 0.1);
    }
    // stitches
    ctx.strokeStyle = 'rgba(70,55,35,0.6)';
    ctx.lineWidth = px;
    ctx.setLineDash([3 * px, 3 * px]);
    for (let i = 1; i < chan; i++) {
      ctx.beginPath();
      ctx.moveTo((i / chan) * W * 0.74, 0);
      ctx.lineTo((i / chan) * W * 0.74, H);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // rim shading top and bottom
    for (const [a, b] of [[0, 0.1], [1, 0.9]]) {
      const g = ctx.createLinearGradient(0, a * H, 0, b * H);
      g.addColorStop(0, 'rgba(50,38,20,0.5)');
      g.addColorStop(1, 'rgba(50,38,20,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, Math.min(a, b) * H, W * 0.74, 0.1 * H);
    }
    // webbing
    ctx.fillStyle = '#8c8266';
    ctx.fillRect(W * 0.76, 0, W * 0.24, H);
    ctx.strokeStyle = 'rgba(40,34,22,0.5)';
    ctx.lineWidth = px;
    for (let x = 0.78; x < 1; x += 0.03) {
      ctx.beginPath();
      ctx.moveTo(x * W, 0);
      ctx.lineTo(x * W, H);
      ctx.stroke();
    }
    const rng = new RNG(307);
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `rgba(0,0,0,${rng.range(0.03, 0.12)})`;
      ctx.fillRect(W * rng.range(0.76, 1), rng.next() * H, 2 * px, px);
    }
    tileGrain(ctx, W, H, 309, 0.05);
  };
}

// ------------------------------------------------------------------------------------- contact shadow
// One unit quad on the floor and one material for every figure. A figure's shadow has no uniforms of its own: its
// strength is carried by the mesh's scale (local Y is unused on a flat quad), read back in the vertex shader as the
// ratio of the Y to the X axis length of the model matrix. Fog fades it like everything else on the floor.

export const SHADOW = { width: 0.55, depth: 0.4, opacity: 0.45, lift: 0.012, renderOrder: 1 };

export function makeShadowGeometry() {
  const g = new THREE.PlaneGeometry(1, 1);
  g.rotateX(-Math.PI / 2);
  return g;
}

export function makeShadowMaterial() {
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uOpacity: { value: SHADOW.opacity } }]),
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vK;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv - 0.5;
        vK = length(modelMatrix[1].xyz) / max(length(modelMatrix[0].xyz), 1e-6);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vK;
      #include <fog_pars_fragment>
      void main() {
        float r = clamp(length(vUv) * 2.0, 0.0, 1.0);
        float a = pow(1.0 - r * r, 1.6) * uOpacity * vK;
        #ifdef USE_FOG
          #ifdef FOG_EXP2
            a *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
          #else
            a *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
          #endif
        #endif
        gl_FragColor = vec4(0.0, 0.0, 0.0, a);
      }`,
    transparent: true,
    depthWrite: false,
    fog: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  m.name = 'humanoid-contact-shadow';
  return m;
}

// --------------------------------------------------------------------------------------------- wet cloth
// A per-figure copy of a clothing material that draws everything below a REST-POSE height darker and glossier. The
// height of a fragment in the rest pose comes from its texture v (every garment texture is laid out by rest
// height), so the tide line stays on the cloth however the figure moves afterwards.

/**
 * @param {THREE.Material} src   the shared material (its map is reused)
 * @param {number} a             rest height (rig units) at v = 0
 * @param {number} b             rest height gained per unit of v
 * @param {[number, number]} cloth  v range that is cloth (outside it the texture is skin: gloss only)
 */
export function makeWetMaterial(src, a, b, cloth = [-1, 2]) {
  const m = new THREE.MeshPhongMaterial({ map: src.map, side: src.side, specular: 0x000000, shininess: 40 });
  m.name = 'humanoid-wet';
  // x, y: rest height = x + y * v;  z: wet below this height (rig units);  w: unused
  const uWet = { value: new THREE.Vector4(a, b, -10, 0) };
  const uCloth = { value: new THREE.Vector2(cloth[0], cloth[1]) };
  m.userData.uWet = uWet;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWet = uWet;
    shader.uniforms.uWetCloth = uCloth;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uWet;\nuniform vec2 uWetCloth;')
      .replace(
        '#include <map_fragment>',
        /* glsl */ `#include <map_fragment>
        float wetK = 0.0;
        float wetCloth = 1.0;
        #ifdef USE_MAP
          float wetH = uWet.x + uWet.y * vMapUv.y + 0.012 * sin(vMapUv.x * 37.0) + 0.006 * sin(vMapUv.x * 113.0);
          wetK = 1.0 - smoothstep(uWet.z - 0.015, uWet.z + 0.015, wetH);
          wetCloth = step(uWetCloth.x, vMapUv.y) * step(vMapUv.y, uWetCloth.y);
        #endif
        diffuseColor.rgb *= mix(1.0, mix(0.9, 0.56, wetCloth), wetK);`,
      )
      .replace(
        '#include <lights_phong_fragment>',
        /* glsl */ `#include <lights_phong_fragment>
        material.specularColor = mix(specular, vec3(0.085), wetK);
        material.specularShininess = mix(shininess, 34.0, wetK);`,
      );
  };
  m.customProgramCacheKey = () => 'humanoid-wet';
  return m;
}
