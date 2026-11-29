// A ShaderMaterial for the set's effects (flames, the smoke's billows, the water jet) with the scene's fog and the
// smoke field wired in. The fragment shader writes `gl_FragColor` as usual and then calls fxFinish() (fog: additive
// effects fade out, normal ones fade toward the fog colour; tone mapping and the output colour space as every
// stock material does).
//
//   makeFxMaterial({ name, vertexShader, fragmentShader, uniforms, smoke, additive, side, depthWrite, renderOrder })
//     vertexShader must set `vec4 mvPosition` (for the fog) and `vSmW` (world position) before its end.

import * as THREE from 'three';
import { SMOKE_GLSL } from './smokeField.js';

export const FX_VERT_HEAD = /* glsl */ `
  varying vec3 vSmW;
  #include <common>
  #include <fog_pars_vertex>
`;
export const FX_VERT_TAIL = /* glsl */ `
  #include <fog_vertex>
`;

export function makeFxMaterial(o) {
  const additive = !!o.additive;
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { fogDim: { value: additive ? 1 : 0 } }]);
  Object.assign(uniforms, o.uniforms || {});
  if (o.smoke) Object.assign(uniforms, o.smoke);
  const frag = /* glsl */ `
    uniform float fogDim;
    varying vec3 vSmW;
    #include <common>
    #include <fog_pars_fragment>
    ${o.smoke ? SMOKE_GLSL : ''}
    void fxFinish() {
      #ifdef USE_FOG
        #ifdef FOG_EXP2
          float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
        #else
          float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
        #endif
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor * (1.0 - fogDim));
        gl_FragColor.rgb *= 1.0 - fogFactor * fogDim;
      #endif
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
    ${o.fragmentShader}
  `;
  const m = new THREE.ShaderMaterial({
    name: o.name,
    uniforms,
    vertexShader: FX_VERT_HEAD + o.vertexShader,
    fragmentShader: frag,
    transparent: true,
    depthWrite: o.depthWrite ?? false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: o.side ?? THREE.DoubleSide,
    fog: true,
  });
  return m;
}
