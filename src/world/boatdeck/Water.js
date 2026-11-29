// Water on the deck: the sea's edge climbing the deck from forward (wash), the stair door's leak and its burst, and the
// spray. The sea's own surface is the level's Seascape; this is only the edge, the run of thin water on the planks
// and the foam. Two thin film meshes (one ShaderMaterial each: foam is allowed to be its own light) and one particle
// system for every drop of spray.
//
//   wash: { setLine(x), line }   everything forward of deck-local x is awash. x >= BOW hides it.
//   door: { setLeak(k), rush(), leak, rushing }      driven by StairDoor
//   spray: ParticleSystem         (also used by the door's squirts and the rocket's launch)
//   setLight(color)               the light falling on the water (moon + lamps + the rocket's flash), set by BoatDeck

import * as THREE from 'three';
import { clamp } from '../../core/mathx.js';
import { ParticleSystem } from '../../core/particles.js';
import { spriteTexture } from '../../core/textures.js';
import { AFT, BOW, HZ, STAIR_DOOR, DAVIT, EMPTY_PAIRS, BOAT } from './layout.js';

const _col = new THREE.Color();
const _lit = new THREE.Color();

const VERT = /* glsl */ `
  uniform vec2 uOrigin;
  varying vec2 vRel;
  varying vec2 vAbs;
  #include <common>
  #include <fog_pars_vertex>
  void main() {
    vRel = position.xz;
    vAbs = position.xz + uOrigin;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = (mask) => /* glsl */ `
  uniform float uTime;
  uniform sampler2D uNoise;
  uniform sampler2D uFoam;
  uniform vec3 uLight;
  uniform float uA;
  uniform float uB;
  uniform float uC;
  uniform float uD;
  uniform float uBright;
  varying vec2 vRel;
  varying vec2 vAbs;
  #include <common>
  #include <fog_pars_fragment>
  float nz(vec2 p) { return texture2D(uNoise, p).r; }
  ${mask}
  void main() {
    float foamAmt = 0.0;
    vec2 flow = vec2(0.0);
    float w = waterMask(vRel, vAbs, foamAmt, flow);
    if (w < 0.004) discard;
    vec2 p = vAbs;
    // foam: two scrolling layers of lace; where they overlap it is white, elsewhere thin lines and holes
    // (fine lace, not blobs: a sheet of water on planks breaks into thin threads of foam)
    float f1 = texture2D(uFoam, p * 1.1 - flow * uTime * 0.5).a;
    float f2 = texture2D(uFoam, p * 2.6 + vec2(0.37, 0.11) - flow * uTime * 0.9).a;
    float lace = max(f1, f2) * 0.9 + f1 * f2;
    float foam = foamAmt * (smoothstep(0.2, 0.9, lace) * 0.9 + 0.05);
    float n = texture2D(uNoise, p * 0.18 + flow * uTime * 0.1).g;
    float n2 = texture2D(uNoise, p * 0.55 - flow * uTime * 0.3).b;
    // the water itself: dark and glossy, a cold sheen where the ripples catch the light
    float sheen = pow(clamp(n2 * 1.5 - 0.3, 0.0, 1.0), 3.0);
    // (the night is dark: a moonlit white wall is about 0.1 here, so foam stays well under it)
    // (a sheet of sea over the planks catches the sky: a cold grey sheen, never flat blue)
    vec3 water = vec3(0.004, 0.007, 0.01) + uLight * (0.014 + 0.16 * sheen);
    vec3 foamC = vec3(0.15, 0.17, 0.19) * uLight * uBright + 0.002;
    vec3 col = mix(water, foamC, foam);
    gl_FragColor = vec4(col, w * mix(0.5 + 0.2 * n, 0.88, foam));
    #ifdef USE_FOG
      #ifdef FOG_EXP2
        float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
      #else
        float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
      #endif
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
    #endif
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// the sea's edge: x relative to the line. uA: half-width (HZ). Tongues run aft (to -x) and fall back.
const WASH_MASK = /* glsl */ `
  float waterMask(vec2 r, vec2 a, out float foam, out vec2 flow) {
    float t = uTime;
    float z = r.y;
    // each run-up of the swell pushes tongues of water up the deck, some further than others, then draws back
    float sw = 0.5 + 0.5 * sin(t * 0.9 + z * 0.55 + 1.5 * sin(z * 0.37 - t * 0.21));
    float tongues = 0.5 + 0.5 * sin(z * 1.9 + t * 0.35 + 2.2 * sin(z * 0.63 - t * 0.47));
    float run = (0.3 + 1.9 * tongues * tongues) * (0.35 + 0.65 * sw);
    float front = -run;
    float w = smoothstep(front - 0.04, front + 0.3, r.x) * (1.0 - smoothstep(3.0, 4.8, r.x));
    // foam: a churned band where the sea meets the deck, a lace at the front of each tongue, white where it hits
    // the wall and the rail
    float edge = 1.0 - smoothstep(0.0, 0.55, r.x - front);
    float band = exp(-r.x * r.x * 1.4) * 0.6;
    float sides = smoothstep(uA - 0.45, uA, abs(z)) * 0.55;
    float streak = smoothstep(0.55, 0.8, nz(vec2(a.x * 0.12, z * 0.45 + t * 0.03))) * smoothstep(-0.2, 1.5, r.x) * 0.35;
    foam = clamp(edge + band + sides + streak, 0.0, 1.0);
    flow = vec2(-0.35 * (sw - 0.45), 0.06);
    return w;
  }
`;

// the stair door's water, absolute deck coordinates. uA = leak, uB = rush strength, uC = rush radius, uD = run.
const DOOR_MASK = /* glsl */ `
  float waterMask(vec2 r, vec2 a, out float foam, out vec2 flow) {
    vec2 d = a - vec2(${STAIR_DOOR.x.toFixed(2)}, ${(-HZ).toFixed(2)});
    // downhill: forward and to starboard; the stream bends toward the rail as it goes
    float s = d.y;                       // how far out from the door
    float cx = s * 0.55 + s * s * 0.09;  // the stream's centre line drifts forward
    float hw = 0.32 + 0.22 * s;
    float across = abs(d.x - cx);
    float leakLen = 0.4 + 5.2 * uA;
    float leakW = (1.0 - smoothstep(hw * 0.6, hw, across)) * (1.0 - smoothstep(leakLen * 0.7, leakLen, s)) * step(-0.05, s);
    leakW *= smoothstep(0.0, 0.08, uA);
    float runLen = 6.0;
    float runHalf = hw * 2.2;
    float runW = (1.0 - smoothstep(runHalf * 0.6, runHalf, across)) * (1.0 - smoothstep(runLen * 0.8, runLen, s)) * step(-0.05, s) * uD;
    // the rush: a fan of foaming water thrown out of the doorway, its front racing out to the rail
    float rr = length(d * vec2(0.8, 1.0));
    float rushW = (1.0 - smoothstep(uC - 0.6, uC, rr)) * step(-0.05, s) * uB;
    float rushFront = (1.0 - smoothstep(0.0, 1.2, uC - rr)) * step(rr, uC) * uB;
    float w = max(max(leakW * 0.9, runW), rushW);
    foam = clamp(leakW * (0.2 + 0.5 * (1.0 - smoothstep(0.0, 0.6, s))) + runW * 0.08 + rushW * (0.1 + 0.16 * nz(a * 0.2 + uTime * 0.1)) + rushFront * 0.75, 0.0, 1.0);
    flow = normalize(vec2(0.55 + 0.18 * s, 1.0)) * (0.5 + uB);
    return clamp(w, 0.0, 1.0);
  }
`;

function filmMaterial(mats, noise, foam, mask, name) {
  const m = new THREE.ShaderMaterial({
    name,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uNoise: { value: null },
        uFoam: { value: null },
        uLight: { value: new THREE.Color(0.5, 0.56, 0.68) },
        uOrigin: { value: new THREE.Vector2() },
        uA: { value: 0 },
        uB: { value: 0 },
        uC: { value: 0 },
        uD: { value: 0 },
        uBright: { value: 1 },
      },
    ]),
    vertexShader: VERT,
    fragmentShader: FRAG(mask),
    transparent: true,
    depthWrite: false,
    fog: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  m.uniforms.uNoise.value = noise;
  m.uniforms.uFoam.value = foam;
  mats.track(m);
  return m;
}

function grid(x0, x1, z0, z1, nx, nz) {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz);
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  return g;
}

export class Water {
  constructor(parent, mats, noise, foam, rng) {
    this.group = new THREE.Group();
    this.group.name = 'water';
    parent.add(this.group);
    this.rng = rng;
    this._t = 0;
    this.light = new THREE.Color(0.5, 0.56, 0.68);

    // ---- the sea's edge
    this.washMat = filmMaterial(mats, noise, foam, WASH_MASK, 'boatdeck:wash');
    this.washMat.uniforms.uA.value = HZ;
    // the sea's edge is churned white: brighter foam than the run of water from the door
    this.washMat.uniforms.uBright.value = 4.2;
    this.washMesh = new THREE.Mesh(grid(-3.2, 5, -HZ, HZ, 12, 8), this.washMat);
    this.washMesh.name = 'water:wash';
    this.washMesh.position.y = 0.012;
    this.washMesh.renderOrder = 3;
    this.washMesh.frustumCulled = false;
    this.group.add(this.washMesh);
    // ---- the stair door's water
    this.doorMat = filmMaterial(mats, noise, foam, DOOR_MASK, 'boatdeck:doorWater');
    this.doorMesh = new THREE.Mesh(grid(STAIR_DOOR.x - 3.2, BOW, -HZ, HZ, 8, 6), this.doorMat);
    this.doorMesh.name = 'water:door';
    this.doorMesh.position.y = 0.01;
    this.doorMesh.renderOrder = 2;
    this.group.add(this.doorMesh);

    // ---- spray
    this.spray = new ParticleSystem({ capacity: 700, texture: spriteTexture('soft'), blending: 'normal', renderOrder: 12 });
    this.spray.mesh.name = 'water:spray';
    this.group.add(this.spray.mesh);

    const self = this;
    this.wash = {
      line: BOW,
      setLine(x) {
        if (typeof x !== 'number' || Number.isNaN(x)) return;
        this.line = clamp(x, AFT, BOW);
        self._syncWash();
      },
    };
    this.door = { leak: 0, rushing: 0, rushR: 0, run: 0 };
    // spray sources along the sea's edge: the wall, the stanchions, the davits
    this._posts = [];
    for (let x = AFT + 0.06; x <= BOW; x += 1.5) this._posts.push({ x, z: HZ + 0.03, r: 0.3 });
    for (const [a, c] of EMPTY_PAIRS) this._posts.push({ x: a, z: DAVIT.z, r: 0.6 }, { x: c, z: DAVIT.z, r: 0.6 });
    this._posts.push({ x: BOAT.aft, z: DAVIT.z, r: 0.6 }, { x: BOAT.fwd, z: DAVIT.z, r: 0.6 });
    this._acc = 0;
    this._syncWash();
  }

  _emit(o) {
    if (o.rotation === undefined) o.rotation = this.rng.range(0, Math.PI * 2);
    // spray is not lit by the scene's lights: tint it by the light falling on the water
    o.color = _col.set(o.color ?? 0xffffff).multiply(_lit.copy(this.light).multiplyScalar(0.45));
    this.spray.emit(o);
  }

  setLight(c) {
    this.light.copy(c);
  }

  _syncWash() {
    const L = this.wash.line;
    const on = L < BOW - 0.01;
    this.washMesh.visible = on;
    this.washMesh.position.x = L;
    // keep the film on the deck: the grid's forward part is clipped by the forward end
    this.washMat.uniforms.uOrigin.value.set(L, 0);
  }

  setLeak(k) {
    this.door.leak = clamp(k);
  }

  /** The door bursts: the stairwell's water pours out across the deck. */
  rush() {
    this.door.rushing = 1;
    this.door.rushR = 0.2;
    this.door.run = Math.max(this.door.run, 0.0);
    this._rushT = 0;
    const x = STAIR_DOOR.x;
    for (let i = 0; i < 160; i++) {
      const r = this.rng;
      this._emit({
        position: [x + r.range(-0.45, 0.45), r.range(0.05, 1.6), -HZ + r.range(-0.1, 0.1)],
        velocity: [r.range(-0.6, 2.4), r.range(0.2, 2.6), r.range(2.5, 7.5)],
        life: r.range(0.6, 1.5),
        size: [r.range(0.15, 0.3), r.range(0.5, 1.1)],
        color: 0xc8d4dc,
        alpha: r.range(0.35, 0.7),
        gravity: -9,
        drag: 0.6,
      });
    }
  }

  /** Water squirting out round the stair door's edges (a buck, or its weeping): n drops. */
  squirt(n, strength = 1) {
    const r = this.rng;
    const x0 = STAIR_DOOR.x - STAIR_DOOR.w / 2;
    const x1 = STAIR_DOOR.x + STAIR_DOOR.w / 2;
    for (let i = 0; i < n; i++) {
      const edge = r.next();
      let p;
      if (edge < 0.35) p = [x1 + 0.01, r.range(0.2, STAIR_DOOR.h - 0.05), -HZ + 0.04];
      else if (edge < 0.55) p = [x0 - 0.01, r.range(0.2, STAIR_DOOR.h - 0.05), -HZ + 0.04];
      else if (edge < 0.75) p = [r.range(x0, x1), STAIR_DOOR.h - 0.01, -HZ + 0.04];
      else p = [r.range(x0, x1), 0.17, -HZ + 0.05];
      this._emit({
        position: p,
        velocity: [r.range(-0.5, 0.5) * strength, r.range(-0.2, 1.0) * strength, r.range(1.2, 3.4) * strength],
        life: r.range(0.25, 0.6),
        size: [r.range(0.015, 0.03), r.range(0.05, 0.1)],
        color: 0xb8c8d0,
        alpha: r.range(0.3, 0.6),
        gravity: -9,
        drag: 0.4,
      });
    }
  }

  update(dt, t) {
    this._t = t;
    for (const m of [this.washMat, this.doorMat]) {
      m.uniforms.uTime.value = t;
      m.uniforms.uLight.value.copy(this.light);
    }
    // the door: the rush spreads and dies into a running stream
    const d = this.door;
    if (d.rushing > 0) {
      this._rushT += dt;
      d.rushR = Math.min(9, d.rushR + dt * (7.5 * Math.exp(-this._rushT * 0.6) + 0.3));
      d.rushing = Math.max(0, 1 - Math.max(0, this._rushT - 2.2) / 3.5);
      d.run = Math.min(1, this._rushT / 2.5);
      // the pour from the doorway goes on while it rushes
      if (d.rushing > 0.05) {
        const r = this.rng;
        const n = Math.round(dt * 90 * d.rushing);
        for (let i = 0; i < n; i++) {
          this._emit({
            position: [STAIR_DOOR.x + r.range(-0.45, 0.45), r.range(0.05, 0.9 * d.rushing + 0.1), -HZ + 0.05],
            velocity: [r.range(-0.3, 1.8), r.range(0.2, 1.5), r.range(1.5, 5)],
            life: r.range(0.5, 1.1),
            size: [r.range(0.15, 0.3), r.range(0.4, 0.8)],
            color: 0xc0ccd4,
            alpha: r.range(0.25, 0.55) * d.rushing,
            gravity: -9,
            drag: 0.5,
          });
        }
      }
    }
    this.doorMat.uniforms.uA.value = d.leak;
    this.doorMat.uniforms.uB.value = d.rushing;
    this.doorMat.uniforms.uC.value = d.rushR;
    this.doorMat.uniforms.uD.value = d.run;
    this.doorMesh.visible = d.leak > 0.001 || d.rushing > 0 || d.run > 0;
    // weeping round the frame while it leaks
    if (d.leak > 0.05 && dt > 0) {
      this._acc += dt * 26 * d.leak;
      const n = Math.floor(this._acc);
      this._acc -= n;
      if (n > 0) this.squirt(n, 0.4 + 0.4 * d.leak);
    }
    // spray where the sea's edge meets the wall, the stanchions and the davits
    const L = this.wash.line;
    if (L < BOW - 0.01 && dt > 0) {
      const r = this.rng;
      const swell = 0.6 + 0.4 * Math.sin(t * 0.9);
      const wantWall = dt * 22 * swell;
      for (let i = 0; i < Math.round(wantWall + r.next() - 0.5); i++) {
        this._emit({
          position: [L + r.range(-0.6, 0.4), 0.05, -HZ + 0.06],
          velocity: [r.range(-1.2, 0.2), r.range(1.2, 3.4), r.range(0.1, 0.8)],
          life: r.range(0.5, 1.0),
          size: [r.range(0.1, 0.2), r.range(0.4, 0.8)],
          color: 0xd0dae0,
          alpha: r.range(0.2, 0.45),
          gravity: -9,
          drag: 0.6,
        });
      }
      for (const p of this._posts) {
        if (p.x < L - 1.2 || p.x > L + 0.5) continue;
        if (r.next() > dt * 9 * swell) continue;
        for (let i = 0; i < 3; i++) {
          this._emit({
            position: [p.x + r.range(-0.1, 0.1), 0.06, p.z + r.range(-0.1, 0.05)],
            velocity: [r.range(-1.0, 0.2), r.range(0.8, 2.6), r.range(-0.4, 0.4)],
            life: r.range(0.4, 0.9),
            size: [r.range(0.08, 0.16), r.range(0.3, 0.6)],
            color: 0xd0dae0,
            alpha: r.range(0.2, 0.45),
            gravity: -9,
            drag: 0.6,
          });
        }
      }
    }
    this.spray.update(dt);
  }

  dispose() {
    this.spray.dispose();
    this.group.removeFromParent();
    this.washMesh.geometry.dispose();
    this.doorMesh.geometry.dispose();
  }
}
