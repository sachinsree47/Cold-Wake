// LitSpray - a lit particle system for the lobby's water (a copy of the staircase's water/Spray.js, kept in this set so
// the two sets share no file): camera-facing quads, CPU simulated, lit in the vertex
// shader by every point, spot and hemisphere light of the scene (three.js light uniforms), with a forward-scattering
// lobe so spray and mist glow where a light shines through them toward the eye (the boy's torch beam shows in the
// mist) and stay dull grey in the dark. Output is clamped under the bloom threshold: spray never turns into glowing
// blobs. Droplets are stretched along their screen-space velocity (motion streaks); mist puffs turn slowly.
//
//   new LitSpray({ capacity, texture, stretch = 0, albedo = 0.85, maxOut = 0.72, renderOrder = 9, name })
//   emit(x, y, z, vx, vy, vz, life, size0, size1, alpha, gravity = -9.8, drag = 0, spin = 0) -> boolean
//                       positional arguments only: nothing is allocated (false when full)
//   update(dt)          simulate and upload; count (live particles); mesh; material
//   clear(), dispose()  (dispose frees its geometry and material, not the texture: the owner frees that)

import * as THREE from 'three';

const VERT = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>
  #include <lights_pars_begin>
  attribute vec3 iPos;
  attribute vec3 iVel;
  attribute vec4 iData; // size, alpha, rotation, (unused)
  uniform float uStretch;
  uniform float uAlbedo;
  uniform float uMaxOut;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(iPos, 1.0);
    vec3 P = mvPosition.xyz;
    vec3 V = normalize(-P);
    // lighting: no surface normal (a droplet is a sphere, mist a cloud): half the irradiance plus a forward lobe
    vec3 irr = ambientLightColor;
    float fw;
    #if NUM_POINT_LIGHTS > 0
      for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
        IncidentLight L;
        getPointLightInfo(pointLights[i], P, L);
        fw = max(-dot(L.direction, V), 0.0);
        irr += L.color * (0.5 + 2.2 * fw * fw * fw * fw);
      }
    #endif
    #if NUM_SPOT_LIGHTS > 0
      for (int i = 0; i < NUM_SPOT_LIGHTS; i++) {
        IncidentLight L;
        getSpotLightInfo(spotLights[i], P, L);
        fw = max(-dot(L.direction, V), 0.0);
        irr += L.color * (0.5 + 2.2 * fw * fw * fw * fw);
      }
    #endif
    #if NUM_DIR_LIGHTS > 0
      for (int i = 0; i < NUM_DIR_LIGHTS; i++) irr += directionalLights[i].color * 0.5;
    #endif
    #if NUM_HEMI_LIGHTS > 0
      for (int i = 0; i < NUM_HEMI_LIGHTS; i++) irr += mix(hemisphereLights[i].groundColor, hemisphereLights[i].skyColor, 0.6);
    #endif
    vec3 col = min(vec3(uAlbedo) * irr * RECIPROCAL_PI, vec3(uMaxOut));
    // a NaN here (a degenerate light vector on some drivers) would blacken the whole frame through the bloom
    if (!(col.r >= 0.0 && col.g >= 0.0 && col.b >= 0.0 && col.r < 10.0 && col.g < 10.0 && col.b < 10.0)) col = vec3(0.15);
    vColor = vec4(col * vec3(0.97, 1.0, 0.99), clamp(iData.y, 0.0, 1.0));
    // the quad: stretched along the screen-space velocity (droplets) or turned (mist)
    vec2 corner = position.xy;
    vec2 off;
    if (uStretch > 0.0) {
      vec3 vv = (modelViewMatrix * vec4(iVel, 0.0)).xyz;
      float sp = length(vv.xy);
      vec2 ax = sp > 1e-4 ? vv.xy / sp : vec2(0.0, 1.0);
      vec2 px = vec2(-ax.y, ax.x);
      float len = iData.x + sp * uStretch;
      off = ax * corner.y * len + px * corner.x * iData.x;
    } else {
      float c = cos(iData.z);
      float s = sin(iData.z);
      vec2 q = corner * iData.x;
      off = vec2(q.x * c - q.y * s, q.x * s + q.y * c);
    }
    mvPosition.xy += off;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D map;
  varying vec2 vUv;
  varying vec4 vColor;
  #include <common>
  #include <fog_pars_fragment>
  void main() {
    float a = texture2D(map, vUv).a * vColor.a;
    if (!(a >= 0.004)) discard;
    gl_FragColor = vec4(vColor.rgb, a);
    #include <fog_fragment>
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class LitSpray {
  constructor({ capacity = 512, texture, stretch = 0, albedo = 0.85, maxOut = 0.72, renderOrder = 9, name = 'LitSpray' } = {}) {
    const n = (this.capacity = capacity);
    this.count = 0;
    this._pos = new Float32Array(n * 3);
    this._vel = new Float32Array(n * 3);
    this._age = new Float32Array(n);
    this._life = new Float32Array(n);
    this._size = new Float32Array(n * 2);
    this._alpha = new Float32Array(n);
    this._phys = new Float32Array(n * 3); // gravity, drag, spin
    this._rot = new Float32Array(n);
    this._seed = 1;

    const base = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.getAttribute('position'));
    geo.setAttribute('uv', base.getAttribute('uv'));
    this._iPos = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this._iVel = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this._iData = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    for (const a of [this._iPos, this._iVel, this._iData]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this._iPos);
    geo.setAttribute('iVel', this._iVel);
    geo.setAttribute('iData', this._iData);
    geo.instanceCount = 0;
    this.geometry = geo;

    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.lights,
        THREE.UniformsLib.fog,
        { map: { value: null }, uStretch: { value: stretch }, uAlbedo: { value: albedo }, uMaxOut: { value: maxOut } },
      ]),
      vertexShader: VERT,
      fragmentShader: FRAG,
      lights: true,
      fog: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.material.uniforms.map.value = texture;
    this.material.name = `${name}:material`;
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    this.mesh.visible = false;
  }

  emit(x, y, z, vx, vy, vz, life, size0, size1, alpha, gravity = -9.8, drag = 0, spin = 0) {
    if (this.count >= this.capacity) return false;
    const i = this.count++;
    const i3 = i * 3;
    this._pos[i3] = x;
    this._pos[i3 + 1] = y;
    this._pos[i3 + 2] = z;
    this._vel[i3] = vx;
    this._vel[i3 + 1] = vy;
    this._vel[i3 + 2] = vz;
    this._age[i] = 0;
    this._life[i] = life > 0.01 ? life : 0.01;
    this._size[i * 2] = size0;
    this._size[i * 2 + 1] = size1;
    this._alpha[i] = alpha;
    this._phys[i3] = gravity;
    this._phys[i3 + 1] = drag;
    this._phys[i3 + 2] = spin;
    // a cheap deterministic starting angle (no Math.random: seeded look)
    this._seed = (this._seed * 16807) % 2147483647;
    this._rot[i] = (this._seed / 2147483647) * 6.2832;
    return true;
  }

  _kill(i) {
    const last = --this.count;
    if (i === last) return;
    this._pos.copyWithin(i * 3, last * 3, last * 3 + 3);
    this._vel.copyWithin(i * 3, last * 3, last * 3 + 3);
    this._phys.copyWithin(i * 3, last * 3, last * 3 + 3);
    this._size.copyWithin(i * 2, last * 2, last * 2 + 2);
    this._age[i] = this._age[last];
    this._life[i] = this._life[last];
    this._alpha[i] = this._alpha[last];
    this._rot[i] = this._rot[last];
  }

  clear() {
    this.count = 0;
    this.geometry.instanceCount = 0;
    this.mesh.visible = false;
  }

  update(dt) {
    const pos = this._pos;
    const vel = this._vel;
    if (dt > 0) {
      for (let i = this.count - 1; i >= 0; i--) {
        this._age[i] += dt;
        if (this._age[i] >= this._life[i]) {
          this._kill(i);
          continue;
        }
        const i3 = i * 3;
        const drag = this._phys[i3 + 1];
        vel[i3 + 1] += this._phys[i3] * dt;
        if (drag > 0) {
          const k = Math.exp(-drag * dt);
          vel[i3] *= k;
          vel[i3 + 1] *= k;
          vel[i3 + 2] *= k;
        }
        pos[i3] += vel[i3] * dt;
        pos[i3 + 1] += vel[i3 + 1] * dt;
        pos[i3 + 2] += vel[i3 + 2] * dt;
        this._rot[i] += this._phys[i3 + 2] * dt;
      }
    }
    const iPos = this._iPos.array;
    const iVel = this._iVel.array;
    const iData = this._iData.array;
    const n = this.count;
    for (let i = 0; i < n; i++) {
      const t = this._age[i] / this._life[i];
      const i3 = i * 3;
      iPos[i3] = pos[i3];
      iPos[i3 + 1] = pos[i3 + 1];
      iPos[i3 + 2] = pos[i3 + 2];
      iVel[i3] = vel[i3];
      iVel[i3 + 1] = vel[i3 + 1];
      iVel[i3 + 2] = vel[i3 + 2];
      let a = this._alpha[i];
      if (t < 0.12) a *= t / 0.12;
      else if (t > 0.45) a *= (1 - t) / 0.55;
      const k = i * 4;
      iData[k] = this._size[i * 2] + (this._size[i * 2 + 1] - this._size[i * 2]) * t;
      iData[k + 1] = a;
      iData[k + 2] = this._rot[i];
      iData[k + 3] = 0;
    }
    this.geometry.instanceCount = n;
    if (n > 0) {
      this._iPos.needsUpdate = true;
      this._iVel.needsUpdate = true;
      this._iData.needsUpdate = true;
    }
    this.mesh.visible = n > 0;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
