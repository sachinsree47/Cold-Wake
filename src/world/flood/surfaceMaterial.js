// The flood surface shader. The mesh is a grid in ROOM-LOCAL x/z laid over the wet regions; the vertex shader maps
// each grid point through the room matrix to the world column above that floor point and sets its world Y to the
// low-frequency surface height (WaveField.heightAt, same formula). The fragment shader knows the tilted floor
// analytically (world floor Y = uFloor.x * x + uFloor.y * z + uFloor.z), so per pixel:
//   depth <= 0          dry floor above the shoreline: discarded
//   depth tiny          lapping foam line along the shore, faded in so it never z-fights the carpet
//   shallow -> deep     clear for the first centimetres, then murky blue-green, then near-opaque
//
// Look (front faces). Output is PREMULTIPLIED (blend One / OneMinusSrcAlpha) so reflections add light on top of
// clear water instead of needing opacity:
//   transmission   (1 - fresnel) * exp(-murk(path through the water)); scalar, the carpet shows through
//   body           in-scattered lamp light, cold blue-green, brighter in the lamp's pool
//   reflection     fresnel * (an analytic model of the cabin: ray -> box of walls / ceiling, wainscot below the dado
//                  rail, wallpaper above, the door and the wardrobe, the lamp-lit ceiling) + the two lamps as
//                  bright discs with a warm halo; the rippled normals break them into wobbling stretched streaks
//   contact lines  a thin bright meniscus and a ragged foam fringe where the water meets the walls, the furniture
//                  footprints (the layout's contactGLSL; in the cabin, the bed and the armchair only above their legs) and each wading
//                  body (WaveField bodies), which also gets a bow wave and a V wake
//   motion         two scrolling fine-ripple layers, slow broad swells, ring sources, boils, the surge crest
// Seen from below (back faces) it turns into a bright wobbling silvery ceiling with Snell's window overhead.

import * as THREE from 'three';
import { PALETTE } from '../../config.js';
import { RIPPLE_COUNT, BOIL_COUNT, BODY_COUNT, RING_SPEED, SURGE_WIDTH } from './WaveField.js';
import { rippleTexture, foamTexture } from './floodTextures.js';
import { cabinLayout } from './layout.js';

const f = (v) => v.toFixed(4);
const v2 = (x, y) => `vec2(${f(x)}, ${f(y)})`;
/** Linear-space GLSL literal of an sRGB hex colour, optionally scaled. */
const rgb = (hex, k = 1) => {
  const c = new THREE.Color(hex).multiplyScalar(k);
  return `vec3(${f(c.r)}, ${f(c.g)}, ${f(c.b)})`;
};

const DADO_Y = 0.96; // top of the wainscot (the cabin's dado rail)

const VERT = /* glsl */ `
  uniform mat4 uRoom;
  uniform mat4 uRoomInv;
  uniform float uLevel;
  uniform vec2 uSlosh;
  uniform vec4 uSurge;
  varying vec2 vLocal;
  varying vec3 vRoomPos;
  varying vec3 vWorld;
  varying float vSurf;
  #include <common>
  #include <fog_pars_vertex>
  void main() {
    vec2 p = position.xz;
    vec4 w = uRoom * vec4(p.x, 0.0, p.y, 1.0);
    float u = (length(p - uSurge.xy) - uSurge.z) * (1.0 / SURGE_WIDTH);
    w.y = uLevel + dot(uSlosh, p) + uSurge.w * exp(-u * u);
    vLocal = p;
    vWorld = w.xyz;
    vRoomPos = (uRoomInv * w).xyz;
    vSurf = w.y;
    vec4 mvPosition = viewMatrix * w;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

/** The fragment shader for a layout: only the code for the solids the water meets differs from room to room. */
const fragment = (contactGLSL) => /* glsl */ `
  uniform mat4 uRoomInv;
  uniform vec3 uFloor;
  uniform vec4 uAxes;
  uniform float uTime;
  uniform vec4 uRip[RIPPLE_COUNT];
  uniform vec4 uBoil[BOIL_COUNT];
  uniform vec4 uBody[BODY_COUNT];
  uniform vec4 uSurge;
  uniform vec3 uLightPos;
  uniform vec3 uLightLocal;
  uniform vec3 uLightColor;
  uniform vec3 uLamp2Pos;
  uniform vec3 uLamp2Color;
  uniform vec3 uPortPos;
  uniform vec3 uAmbient;
  uniform vec3 uShallow;
  uniform vec3 uDeep;
  uniform vec3 uFoamColor;
  uniform vec3 uUnder;
  uniform vec2 uLowDir;
  uniform float uScum;
  uniform float uDoorOpen;
  uniform sampler2D uRipple;
  uniform sampler2D uFoamTex;
  varying vec2 vLocal;
  varying vec3 vRoomPos;
  varying vec3 vWorld;
  varying float vSurf;
  #include <common>
  #include <fog_pars_fragment>

  float sdBox(vec2 p, vec2 c, vec2 h) {
    vec2 q = abs(p - c) - h;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  }

  // distance across the floor to the nearest solid the water touches here: walls, door, jambs, furniture
  float contactDist(vec2 p, float depth) {
    float d;
    if (p.y > -CABIN_HZ) {
      float toDoorWall = p.y + CABIN_HZ;
      float inDoor = step(DOOR_X0, p.x) * step(p.x, DOOR_X1) * uDoorOpen;
      d = min(CABIN_HX - abs(p.x), CABIN_HZ - p.y);
      d = min(d, mix(toDoorWall, 9.0, inDoor));
    } else if (p.y > -CABIN_HZ - WALL_T) {
      d = min(p.x - DOOR_X0, DOOR_X1 - p.x);
    } else {
      d = min(min(p.y - CORR_MINZ, p.x - CORR_MINX), CORR_MAXX - p.x);
      float inDoor = step(DOOR_X0, p.x) * step(p.x, DOOR_X1);
      d = min(d, mix(CORR_MAXZ - p.y, 9.0, inDoor));
    }
    d = min(d, min(length(p - vec2(DOOR_X0, -CABIN_HZ)), length(p - vec2(DOOR_X1, -CABIN_HZ))) + (1.0 - uDoorOpen) * 9.0);
    ${contactGLSL}
    // inside a footprint the water lies over the furniture (or is hidden by it): no contact line there
    return d < -0.004 ? 9.0 : d;
  }

  // light falling on a point of the cabin (room-local), for the reflected room
  vec3 roomLight(vec3 h) {
    vec3 d1 = uLightLocal - h;
    vec3 d2 = BEDSIDE_LOCAL - h;
    return uAmbient + NIGHT_FILL + uLightColor * (0.6 / (1.0 + 0.9 * dot(d1, d1))) + uLamp2Color * (0.9 / (1.0 + 4.0 * dot(d2, d2)));
  }

  // what a reflected ray from room-local P along R sees: an analytic, slightly blurred model of the cabin
  vec3 roomEnv(vec3 P, vec3 R) {
    if (R.y < 0.02) return WAINSCOT * uAmbient;
    vec3 inv = 1.0 / max(abs(R), vec3(1e-4));
    float tx = (CABIN_HX - P.x * sign(R.x)) * inv.x;
    float tz = (CABIN_HZ - P.z * sign(R.z)) * inv.z;
    float ty = (CABIN_H - P.y) * inv.y;
    float tw = min(tx, tz);
    float th = min(tw, ty);
    vec3 h = P + R * th;
    float blur = 0.03 + 0.05 * th;
    if (ty < tw) {
      // the ceiling, with the lamp's painted pool of light around the pendant
      vec2 r = h.xz - uLightLocal.xz;
      return CEILING * (roomLight(h) + uLightColor * 0.5 * exp(-dot(r, r) * 1.4));
    }
    vec3 a = mix(WAINSCOT, WALLPAPER, smoothstep(DADO_Y - blur, DADO_Y + blur, h.y));
    // the dado rail catches the light
    a += WALLPAPER * 0.5 * (1.0 - smoothstep(0.0, blur + 0.02, abs(h.y - DADO_Y)));
    float port = 0.0;
    if (tz < tx) {
      if (R.z < 0.0) {
        float door = min(min(h.x - DOOR_X0, DOOR_X1 - h.x), DOOR_H - h.y);
        a = mix(a, DOOR_WOOD, smoothstep(-blur, blur, door) * (1.0 - uDoorOpen));
      } else {
        port = 1.0 - smoothstep(-blur, blur, length(h.xy - PORT_XY) - PORT_R);
        a *= 1.0 - port;
      }
    } else if (R.x > 0.0) {
      float ward = min(min(h.z - WARD_Z0, WARD_Z1 - h.z), WARD_H - h.y);
      a = mix(a, DOOR_WOOD, smoothstep(-blur, blur, ward));
    }
    // the porthole is a faint disc of night outside, whatever the cabin lights do
    return a * roomLight(h) + PORT_GLOW * port;
  }

  // a lamp seen in the rippled mirror: a disc of its apparent size, a soft warm halo, and a column stretched
  // toward the viewer (tight in azimuth, loose in elevation) broken into wobbling bars
  vec3 lampGlint(vec3 R, vec3 pos, vec3 color, float size, float bars) {
    vec3 Lv = pos - vWorld;
    float ld2 = dot(Lv, Lv);
    vec3 Ld = Lv * inversesqrt(ld2);
    float th2 = 2.0 * (1.0 - dot(R, Ld));
    float r2 = size * size / ld2;
    float az2 = 2.0 * (1.0 - dot(normalize(R.xz + 1e-5), normalize(Ld.xz + 1e-5))) * (1.0 - Ld.y * Ld.y);
    float de = R.y - Ld.y;
    float column = exp(-az2 / (r2 * 2.5 + 0.0012)) * exp(-de * de * 5.0) * bars;
    return color * (exp(-th2 / r2) * 7.0 + exp(-th2 / (r2 * 40.0)) * 0.4 + column * 1.6);
  }

  void main() {
    vec2 p = vLocal;
    float depth = vSurf - (uFloor.x * p.x + uFloor.y * p.y + uFloor.z);
    if (depth <= 0.0) discard;
    float t = uTime;

    // fine ripples: two scrolling layers of a tiling slope map, calmer in the shallows
    vec2 g = (texture2D(uRipple, p * 0.52 + vec2(t * 0.023, t * 0.011)).rg - 0.5) * 0.11
           + (texture2D(uRipple, p * 1.31 + vec2(-t * 0.019, t * 0.031)).rg - 0.5) * 0.07;
    g *= 0.35 + 0.65 * smoothstep(0.0, 0.15, depth);
    // slow broad swells: the reflections wobble and drift as a whole, like a room of water rocking with the ship
    float s1 = dot(p, vec2(2.1, 1.2)) + t * 1.25;
    float s2 = dot(p, vec2(-1.3, 2.6)) - t * 0.95;
    g += vec2(2.1, 1.2) * (cos(s1) * 0.0075) + vec2(-1.3, 2.6) * (cos(s2) * 0.006);
    float foam = 0.0;

    // ring sources: a short wave packet travelling outward, a foam boil at the centre while it is young
    for (int i = 0; i < RIPPLE_COUNT; i++) {
      vec4 r = uRip[i];
      if (r.w <= 0.0) continue;
      vec2 d = p - r.xy;
      float dist = length(d) + 1e-4;
      float age = r.z;
      foam += r.w * exp(-dist * dist / (0.01 + age * 0.045)) * exp(-age * 3.0) * 0.9;
      float w = 0.05 + age * 0.06;
      float x = dist - age * RING_SPEED;
      if (abs(x) < 3.0 * w) {
        float env = r.w * exp(-age * 1.3) * exp(-x * x / (w * w));
        float ph = x * 44.0;
        g += (d / dist) * (env * cos(ph) * 0.8);
        foam += env * max(sin(ph), 0.0) * 0.8 * exp(-age * 1.4);
      }
    }

    // churning patches where jets and pours hit the surface
    for (int i = 0; i < BOIL_COUNT; i++) {
      vec4 b = uBoil[i];
      if (b.w <= 0.0) continue;
      vec2 d = p - b.xy;
      float q = dot(d, d) / (b.z * b.z);
      if (q > 4.0) continue;
      float e = exp(-q) * b.w;
      foam += e * 1.4;
      g += e * 0.22 * vec2(sin(t * 13.0 + d.x * 41.0 + d.y * 17.0), cos(t * 11.0 + d.y * 37.0 - d.x * 13.0));
    }

    // the surge ridge
    if (uSurge.w > 0.0) {
      vec2 d = p - uSurge.xy;
      float dist = length(d) + 1e-4;
      float u = (dist - uSurge.z) / SURGE_WIDTH;
      float e = uSurge.w * exp(-u * u);
      g += (d / dist) * (e * -2.0 * u / SURGE_WIDTH);
      vec2 fp = texture2D(uFoamTex, p * 0.37 + vec2(0.0, t * 0.05)).gb;
      foam += smoothstep(0.015, 0.07, e) * smoothstep(0.3, -0.6, u) * (0.45 + 0.9 * fp.x + 0.3 * fp.y);
    }

    vec2 drift = vec2(t * 0.007, -t * 0.005) + g * 0.35;
    vec4 ft = texture2D(uFoamTex, p * 0.9 + drift);
    vec4 ft2 = texture2D(uFoamTex, p * 0.31 - drift * 0.5);

    // contact with walls, furniture and wading bodies
    float cd = contactDist(p, depth);
    for (int i = 0; i < BODY_COUNT; i++) {
      vec4 b = uBody[i];
      if (b.w < 0.0) continue;
      vec2 d = p - b.xy;
      if (dot(d, d) > 6.0) continue;
      vec2 fw = vec2(sin(b.z), cos(b.z));
      float along = dot(d, fw);
      float lat = d.x * fw.y - d.y * fw.x;
      float sp = min(b.w, 2.5);
      // what meets the surface depends on how deep he stands: two legs, then the hips / chest, then the neck;
      // pushed forward a little by the bow wave when moving
      vec2 q = vec2(lat, along - 0.03 * sp);
      float e;
      if (depth < 0.8) e = min(length(q - vec2(0.1, 0.0)), length(q + vec2(0.1, 0.0))) - 0.08;
      else if (depth < 1.38) e = (length(q / vec2(0.18, 0.12)) - 1.0) * 0.12;
      else e = length(q) - 0.07;
      cd = min(cd, e);
      float back = -along;
      if (back > 0.0 && sp > 0.05) {
        // Kelvin-style V: two arms at about 19 degrees, with transverse ripples, fading behind the body
        float arm = abs(lat) - 0.12 - back * 0.36;
        float wv = exp(-arm * arm / (0.0015 + 0.004 * back)) * exp(-back * 0.8) * sp * 0.5;
        g += vec2(fw.y, -fw.x) * sign(lat) * (wv * 0.25 * cos(back * 34.0 - t * 7.0));
        foam += wv * (0.35 + 0.5 * ft.r);
        // churned trail straight behind
        float trail = exp(-lat * lat / (0.01 + 0.02 * back)) * exp(-back * 1.6) * sp * 0.35;
        foam += trail * ft.r;
        g += fw * (trail * 0.12 * sin(back * 26.0 - t * 9.0));
      }
      // bow: a lifted, foamy bulge in front of the body
      float bow = exp(-pow(max(e, 0.0) / 0.06, 2.0)) * smoothstep(-0.05, 0.08, along) * sp;
      foam += bow * 0.35;
    }

    // lapping shoreline: a ragged band measured as distance across the floor from the waterline (depth / floor
    // slope), whose width wanders along the shore and breathes with the lap
    float fromShore = depth / max(length(uFloor.xy), 0.004);
    float lap = 0.03 * sin(t * 1.7 + dot(p, vec2(2.1, 1.3))) + 0.018 * sin(t * 2.9 + p.x * 4.7 - p.y * 3.1);
    float band = 0.07 + 0.2 * ft2.g * ft2.g + lap;
    float shore = (1.0 - smoothstep(0.0, max(band, 0.02), fromShore)) * (1.0 - smoothstep(0.03, 0.06, depth));
    foam += shore * 0.85;

    // contact fringe: a ragged lapping band of foam against every solid, a hair-thin bright meniscus at the line
    float wet = smoothstep(0.015, 0.06, depth);
    float clap = 0.012 * sin(t * 2.3 + (p.x - p.y) * 7.0) + 0.008 * sin(t * 3.7 + (p.x + p.y) * 13.0);
    float fringe = (1.0 - smoothstep(0.0, max(0.016 + 0.045 * ft2.g * ft2.g + clap, 0.006), cd)) * wet;
    foam += fringe * smoothstep(0.25, 0.75, ft.r + 0.25);
    float meniscus = exp(-max(cd, 0.0) * 90.0) * wet;

    // scum and old foam collecting against the walls on the low side
    float low = clamp(dot(p, uLowDir) * 0.45 + 0.2, 0.0, 1.0);
    float wallDist = min(CABIN_HX - abs(p.x), CABIN_HZ - abs(p.y));
    float nearWall = 1.0 - smoothstep(0.05, 0.55, wallDist);
    float scum = uScum * low * nearWall * smoothstep(0.06, 0.2, depth);

    foam = clamp(foam, 0.0, 1.0);
    // thin foam is a soft milky film with a faint lace in it; thick foam closes up
    float lace = smoothstep(0.15, 0.95, ft.r * 0.7 + ft2.g * 0.3 + foam * 0.35);
    float foamVis = foam * (0.5 + 0.5 * lace) * smoothstep(0.0, 0.3, foam);
    float patches = smoothstep(0.5, 0.72, ft2.g + ft.b * 0.2);
    float scumVis = scum * patches * (0.45 + 0.55 * ft.r) * 0.6;

    vec3 n = normalize(vec3(-(g.x * uAxes.x + g.y * uAxes.z), 1.0, -(g.x * uAxes.y + g.y * uAxes.w)));
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 Lv = uLightPos - vWorld;
    float ld = length(Lv);
    vec3 L = Lv / ld;
    vec3 light = uLightColor / (1.0 + 0.3 * ld * ld);
    vec3 L2v = uLamp2Pos - vWorld;
    vec3 light2 = uLamp2Color / (1.0 + 2.5 * dot(L2v, L2v));
    // the water body scatters a less saturated version of the lamps (keeps it sea-coloured under a warm bulb)
    vec3 lamps = light + light2;
    vec3 lightSoft = mix(vec3(dot(lamps, vec3(0.3, 0.55, 0.15))), lamps, 0.3);
    vec3 col;
    float alpha;

    if (gl_FrontFacing) {
      float cosV = max(dot(n, V), 0.0);
      float fres = 0.03 + 0.97 * pow(1.0 - cosV, 4.0);
      // path through the water along the refracted ray: clear for a few centimetres, then quickly murky
      float cosT = sqrt(1.0 - (1.0 - cosV * cosV) * 0.565);
      float path = depth / cosT;
      float murk = 1.0 - exp(-pow(path, 1.2) * 2.8);
      vec3 body = mix(uShallow, uDeep, smoothstep(0.05, 1.1, path));
      // painted-water trick: slopes leaning toward the lamp brighten, so rings and wakes read from any angle
      vec2 toLamp = L.xz / max(length(L.xz), 1e-3);
      float lean = clamp(1.0 + 1.4 * dot(n.xz, toLamp), 0.6, 1.5);
      vec3 scatter = body * (uAmbient + lightSoft * (0.7 + 0.3 * L.y)) * lean;

      vec3 R = reflect(-V, n);
      vec3 Rl = mat3(uRoomInv) * R;
      // the light columns break up into bars along the ripple crests
      float hb = texture2D(uRipple, p * vec2(1.7, 2.3) + vec2(t * 0.031, -t * 0.043)).b;
      float bars = 0.25 + 1.5 * smoothstep(0.5, 0.85, hb + (g.x + g.y));
      vec3 glints = lampGlint(R, uLightPos, uLightColor, LAMP_SIZE, bars)
                  + lampGlint(R, uLamp2Pos, uLamp2Color, SHADE_SIZE, bars)
                  + lampGlint(R, uPortPos, PORT_LIGHT, PORT_R, bars);
      // the lamps are far brighter than the room, so their reflections stay visible even where fresnel is low
      // the room is seen through a faint cold film (stylised: keeps the mirror reading as sea water, not mud)
      col = scatter * murk * (1.0 - fres) + roomEnv(vRoomPos, Rl) * (fres * REFL_TINT) + glints * (fres + 0.1);
      alpha = 1.0 - (1.0 - murk) * (1.0 - fres);
      // the meniscus curls up against the solid and catches the lamps from every angle
      col += (lightSoft * 0.35 + uAmbient * 0.5) * meniscus;
      alpha = max(alpha, meniscus * 0.4);

      // foam is a white scatterer: it takes the lamps' own colour
      vec3 foamLight = mix(vec3(dot(lamps, vec3(0.3, 0.55, 0.15))), lamps, 0.75);
      vec3 foamLit = uFoamColor * (uAmbient * 1.2 + foamLight * (0.42 + 0.3 * max(dot(n, L), 0.0)));
      float fv = foamVis * 0.92;
      col = mix(col, foamLit * 0.62 * scumVis, scumVis);
      alpha = mix(alpha, 1.0, scumVis * 0.9);
      col = mix(col, foamLit * fv, fv);
      alpha = mix(alpha, 1.0, fv);
      float edge = smoothstep(0.0, 0.006, depth);
      col *= edge;
      alpha *= edge;
    } else {
      // from below: total internal reflection makes a bright silvery wobbling ceiling, with Snell's window
      // (looking almost straight up) letting the lit room through
      float cosV = max(dot(-n, V), 0.0);
      float window = smoothstep(0.6, 0.74, cosV);
      // bright wobbling bands: crossing ridges of two scrolling ripple height layers
      float h1 = texture2D(uRipple, p * 0.8 + vec2(t * 0.05, -t * 0.03)).b;
      float h2 = texture2D(uRipple, p * 1.4 + vec2(-t * 0.04, t * 0.06)).b;
      float bands = pow(1.0 - abs(h1 + h2 - 1.0), 6.0);
      float wob = 0.5 + 0.9 * bands + 1.6 * (g.x * 0.7 + g.y);
      vec3 neutral = mix(vec3(dot(lamps, vec3(0.3, 0.55, 0.15))), lamps, 0.3);
      vec3 lit = uAmbient * 2.0 + neutral * 0.8;
      vec3 silver = uUnder * lit * clamp(wob, 0.3, 1.9);
      vec3 through = uShallow * (uAmbient + lightSoft) * 4.0 + light * pow(max(dot(-n, -L), 0.0), 40.0) * 0.8;
      col = mix(silver, through, window);
      col = mix(col, uFoamColor * lit * 0.5, max(foamVis, scumVis) * 0.8);
      alpha = mix(0.95, 0.6, window);
      col *= alpha;
    }

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #ifdef USE_FOG
      #ifdef FOG_EXP2
        float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
      #else
        float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
      #endif
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * gl_FragColor.a, fogFactor);
    #endif
  }
`;

/**
 * Build the surface material for a room (layout.js; default: the cabin). The shader is the same for every room;
 * the room's shape goes in as constants: its box of walls, its door and what lies beyond it (or none), the tall
 * piece and the porthole seen in the reflections (or none), its second lamp (or none), and the GLSL for its
 * furniture. Uniform values are updated in place by FloodWater every frame.
 */
export function createSurfaceMaterial(layout = cabinLayout()) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog]);
  Object.assign(uniforms, {
    uRoom: { value: new THREE.Matrix4() },
    uRoomInv: { value: new THREE.Matrix4() },
    uFloor: { value: new THREE.Vector3() },
    uAxes: { value: new THREE.Vector4(1, 0, 0, 1) },
    uLevel: { value: 0 },
    uSlosh: { value: new THREE.Vector2() },
    uSurge: { value: new THREE.Vector4() },
    uTime: { value: 0 },
    uRip: { value: [] },
    uBoil: { value: [] },
    uBody: { value: [] },
    uLightPos: { value: new THREE.Vector3() },
    uLightLocal: { value: new THREE.Vector3() },
    uLightColor: { value: new THREE.Color() },
    uLamp2Pos: { value: new THREE.Vector3() },
    uLamp2Color: { value: new THREE.Color() },
    uPortPos: { value: new THREE.Vector3() },
    uAmbient: { value: new THREE.Color() },
    // in-scatter albedo of the water body: cold blue-green, darker as the path through it grows
    uShallow: { value: new THREE.Color(0x225a5c) },
    uDeep: { value: new THREE.Color(0x0e353e) },
    uFoamColor: { value: new THREE.Color(0xe4eee6) },
    uUnder: { value: new THREE.Color(0xb8d6d2) },
    uLowDir: { value: new THREE.Vector2(0, 1) },
    uScum: { value: 1 },
    uDoorOpen: { value: 0 },
    uRipple: { value: rippleTexture() },
    uFoamTex: { value: foamTexture() },
  });
  const { box, door, beyond, wardrobe: ward, porthole, bedside } = layout;
  // A room without one of these gets constants that can never match a point of the room: a doorway a kilometre
  // off, a wardrobe of negative height, a porthole far away and a hair wide, a lamp under the floor.
  const FAR = 1000;
  return new THREE.ShaderMaterial({
    name: 'FloodSurface',
    uniforms,
    vertexShader: VERT,
    fragmentShader: fragment(layout.contactGLSL || ''),
    defines: {
      RIPPLE_COUNT,
      BOIL_COUNT,
      BODY_COUNT,
      RING_SPEED: f(RING_SPEED),
      SURGE_WIDTH: f(SURGE_WIDTH),
      CABIN_HX: f(box.halfX - 0.015), // the wainscot stands a little proud of the wall plane
      CABIN_HZ: f(box.halfZ - 0.015),
      CABIN_H: f(box.height),
      WALL_T: f(box.wall),
      DOOR_X0: f(door ? door.x0 : FAR),
      DOOR_X1: f(door ? door.x1 : FAR + 1),
      DOOR_H: f(door ? door.height : 0),
      CORR_MINX: f(beyond ? beyond.minX : -FAR),
      CORR_MAXX: f(beyond ? beyond.maxX : FAR),
      CORR_MINZ: f(beyond ? beyond.minZ : -FAR),
      CORR_MAXZ: f(beyond ? beyond.maxZ : FAR),
      WARD_Z0: f(ward ? ward.z0 : 0),
      WARD_Z1: f(ward ? ward.z1 : 0),
      WARD_H: f(ward ? ward.height : -10),
      PORT_XY: porthole ? v2(porthole.x, porthole.y) : v2(FAR, FAR),
      PORT_R: f(porthole ? porthole.radius + 0.04 : 0.0001),
      DADO_Y: f(DADO_Y),
      BEDSIDE_LOCAL: bedside ? `vec3(${f(bedside.x)}, ${f(bedside.y)}, ${f(bedside.z)})` : 'vec3(0.0, -50.0, 0.0)',
      LAMP_SIZE: f(0.15), // radius of the pendant's glowing bowl
      SHADE_SIZE: f(0.1), // radius of the nightstand lamp's silk shade
      WALLPAPER: rgb(PALETTE.wallpaper, 0.65),
      WAINSCOT: rgb(PALETTE.woodDark, 0.9),
      DOOR_WOOD: rgb(PALETTE.woodMid, 0.7),
      CEILING: rgb(0x8a7a64), // varnished plank ceiling
      PORT_GLOW: rgb(0x2a4a70, 0.6),
      PORT_LIGHT: 'vec3(0.025, 0.045, 0.085)', // moonlight through the porthole glass, seen in the water
      NIGHT_FILL: 'vec3(0.022, 0.034, 0.055)', // the cold fill that remains when the power is off
      REFL_TINT: 'vec3(0.62, 0.8, 0.86)',
    },
    transparent: true,
    // premultiplied: reflections and glints add on top of clear water
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    depthWrite: true,
    side: THREE.DoubleSide,
    fog: true,
    // pull the water a hair toward the camera so the shoreline wins against the carpet instead of flickering
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
}
