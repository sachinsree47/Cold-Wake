// =====================================================================================================
// OpenSea - Part 8, "Cold Water": the open sea round the sinking S.S. Meridian, winter 1958.
//
// WORLD frame, mean sea level y = 0, the swim goes along +X (numbers: OPENSEA in config.js, derived ones in
// layout.js). The hero stands on the taffrail of the ship's lifted stern (rail top at OPENSEA.jump) and jumps; in the
// water the ship's lights go out and she slides under; the last lifeboat pulls away with a lantern in it; then
// 250 m of black swell under the moon toward a dark shape that blots out the stars - the iceberg - with three pieces
// of wreckage to rest on, breaking waves near the end, an empty lifeboat fetched up against the ice, and the sky
// beginning to turn grey.
//
// CONTRACT
//   new OpenSea(game, opts?)            opts.shadows (accepted for the house convention: nothing here casts shadows,
//                                       a moonlit 300 m set would need a shadow map nobody could see), opts.seed
//   group: THREE.Group                  world frame; everything of this set except the sea
//   sea: Seascape                       created and owned here (ocean, sky, moon, its two lights)
//   attach(scene)                       scene.add(group) and sea.attach(scene)
//   getHeightAt(x, z) -> y              the sea surface now: sea.getHeightAt plus any breaker passing over (x, z)
//   ship: { group, setSink(k), sink, setLights(k), stern: Object3D, wreck: { x, z } }
//         The film's ShipExterior (about 75k triangles) going down by the bow and listing to port, her stern toward
//         +X (bow toward -X, turned OPENSEA.ship.heading toward +Z). setSink 0 = as the part begins: the bow under to
//         the bridge, the top of her taffrail at OPENSEA.jump (`stern` is that point, on her port quarter where the
//         rail faces +X), every light burning .. 0.35 = steeper, the forward funnel going under .. 0.8 = standing
//         nearly on end, only the poop, the rudder and the screws out of the water .. 1 = gone: a boil of white
//         water, a dome of foam and bubbles and flotsam popping up over `wreck`. Poses at once (the level eases k).
//         Foam where the hull cuts the sea at every k, water streaming off her as she lifts, the screws dripping.
//         setLights 1 .. 0 (the level flickers and cuts them).
//   rail: { group, top: Object3D, deck: Object3D }
//         The close-up stern (a child of ship.group: it moves with her): planked poop, a taffrail of stanchions,
//         three wires and a teak cap round the counter, the ensign staff and ensign, a lifebuoy in its rack, two
//         pairs of mooring bitts, the stern lamp; outboard below it MERIDIAN / PORT HALDEN in raised gilt letters on
//         the counter; far below, the rudder and the screws (ship gear). The film ship's own stern fittings are cut
//         out of her merged meshes. `deck` = where the hero stands before climbing (on the planking, 0.6 m inboard
//         of the rail, local +Z facing out over it = world +X at sink 0); `top` = standing on the top rail
//         (OPENSEA.jump at sink 0).
//   wreckage: [{ kind, object: Object3D, x, z, radius, deck, breakUp(), broken, setLoad(k) }]
//         One per OPENSEA.wreckage entry: 'hatch' (a planked hatch cover with rope beckets, 2.0 x 1.0 m), 'door'
//         (a panelled mahogany cabin door, brass 47, floating flat, 2.0 x 0.8 m), 'table' (a round saloon table
//         1.62 m across, upside down, legs up, its cloth trailing in the water). Each rides the swell by itself
//         (object at getHeightAt, tilted to the slope, slopping and rocking) at its x, z, which the level may change
//         every frame. `deck` = height of its top above the water when loaded; setLoad 0..1 presses it lower and tips
//         it (hauling out onto it, then lying on it). breakUp(): it works apart under them over 1.5 s and the pieces
//         drift off; `broken` afterwards.
//   lifeboat: { object, x, z }          the EMPTY boat: white, clinker built, two oars adrift beside it, its painter
//                                       trailing; rides the swell; the level moves it (it is kept outside the ice).
//   lastBoat: { object, x, z, setLantern(k) }    the last boat, low in the water with eleven people (four rowing, a boy,
//                                       the coxswain), four oars working, a lantern on a pole in the stern; its heading
//                                       follows the way the level moves it
//   berg: { group, setReveal(k) }       the existing Iceberg at OPENSEA.berg: 0 = a black shape that blots out the stars
//                                       (no detail, no glow) .. 1 = grey-white ice in the first light, its waterline
//                                       foam showing
//   breakers: { spawn(x, z, strength = 1) -> id, list: [{ id, x, z, strength, age }], speed }
//         A wall of water 14 m across (z) that rears to 1.3 m * strength with a white crest, travels toward -X at
//         `speed` (5 m/s), curls over, collapses into a bore of white water and is gone after 9 s (life). It rises in
//         plain sight for 3.2 s before it breaks. Wreckage and boats ride over it (getHeightAt includes it).
//   splash(x, y, z, strength = 1)       a burst of spray and a ring of foam
//   wake(x, z, speed)                   the swimmer's own disturbance: call every frame with their position
//   setDawn(k)                          0 night .. 1 the sky turning grey: stars fade, the horizon and the fog pale,
//                                       the fill light comes up a little (still dark enough for a flare to matter)
//   update(dt, time, camera)            everything, the sea included (sea.update(dt, camera)); no-op for dt <= 0 / NaN
//   dispose()                           releases everything created here, the sea and the ship included
//   Every setter ignores NaN and clamps. No light is ever made invisible: intensities go to 0 instead.
//
// ADDITIONS
//   getSurfaceAt(x, z, out?) -> { height, dx, dz }   height and slope (breakers included in the height only)
//   ship.exterior: ShipExterior         (setFlicker, anchors, zoneLevels ...)
//   ship.lights: number                 the setLights value
//   lifeboat.gunwale: Object3D          the middle of the near (port) gunwale, for the end of the swim
//   lifeboat.heading, lastBoat.heading  radians about +Y (0 = bow toward +X); the level may set them
//   lastBoat.lantern: number            the setLantern value; lastBoat.light: PointLight
//   wreckage[i].free                    top above the water when nobody is on it; wreckage[i].load
//   dawn, reveal                        the setDawn / berg.setReveal values
//   foam (FoamField), spray (Spray)     the shared water effects
//
// FILES
//   layout.js       shared numbers: the sinking keyframes, rail, breaker, wreck and boat sizes
//   SinkingShip.js  posing the ship, her screws and rudder, cutting out the film stern, waterline foam, streams, boil
//   SternRail.js    the close-up stern          Wreckage.js   hatch, door, table      Boats.js   the two lifeboats
//   Breakers.js     breaking waves              FoamField.js  foam on the sea         Spray.js   spray and mist
//   parts.js        one-draw-call things made of loose parts (SkinnedMesh, a bone per part)
//   materials.js / paint.js   the set's own materials and canvas painters
// =====================================================================================================

import * as THREE from 'three';
import { OPENSEA } from '../../config.js';
import { clamp, fbm2, lerp, RNG, TAU } from '../../core/mathx.js';
import { Seascape, Iceberg } from '../seascape/Seascape.js';
import { finishIce } from '../seascape/Iceberg.js';

const smoothstepJS = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
import { FoamField } from './FoamField.js';
import { Spray } from './Spray.js';
import { SinkingShip } from './SinkingShip.js';
import { SternRail } from './SternRail.js';
import { Wreck } from './Wreckage.js';
import { Lifeboat, LastBoat, OarSet } from './Boats.js';
import { Breakers } from './Breakers.js';
import { OpenSeaMaterials } from './materials.js';

export class OpenSea {
  constructor(game, opts = {}) {
    this.game = game;
    this.shadows = !!(opts.shadows ?? false);
    const seed = opts.seed ?? 8;
    this.rng = new RNG(seed * 131 + 7);
    this.group = new THREE.Group();
    this.group.name = 'OpenSea';
    this.sea = new Seascape(game, { seed: 1 });
    this.mats = new OpenSeaMaterials();

    this.foam = new FoamField(this.sea, { capacity: 440 });
    this.spray = new Spray({ seed: seed + 3 });
    this.group.add(this.foam.mesh, this.spray.drops.mesh, this.spray.mists.mesh, this.spray.streams.mesh);

    // ---- the ship
    const ship = new SinkingShip(game, { sea: this.sea, foam: this.foam, spray: this.spray, seed: seed + 11 });
    this._ship = ship;
    this.group.add(ship.group, ship.flotsam);
    this.ship = {
      group: ship.group,
      exterior: ship.exterior,
      stern: ship.stern,
      wreck: ship.wreck,
      get sink() {
        return ship.sink;
      },
      get lights() {
        return ship.lights;
      },
      setSink: (k) => ship.setSink(k),
      setLights: (k) => {
        ship.setLights(k);
      },
    };

    // ---- the close-up stern
    this._rail = new SternRail(ship, this.mats);
    this.rail = { group: this._rail.group, top: this._rail.top, deck: this._rail.deck };

    // ---- the berg
    const B = OPENSEA.berg;
    this._berg = new Iceberg({ seed: 7, height: B.height, radius: B.radius, sea: this.sea });
    this._berg.group.position.set(B.x, 0, B.z);
    this.group.add(this._berg.group);
    this._clearSwimLane();
    this._nearFace = this._buildNearFace();
    this._bergBase = {
      emissive: this._berg.material.emissive.clone(),
      glow: this._berg.skirtUniforms.uGlowColor.value.clone(),
      foam: this._berg.skirtUniforms.uFoamColor.value.clone(),
    };
    this.reveal = 0;
    this.berg = { group: this._berg.group, setReveal: (k) => this._setReveal(k) };

    // ---- wreckage
    this.wreckage = OPENSEA.wreckage.map((w, i) => {
      const piece = new Wreck(w.kind, this.mats, seed * 17 + i * 5);
      piece.x = w.x;
      piece.z = w.z;
      piece.onBreak = (x, y, z) => this.splash(x, y, z, 0.35);
      this.group.add(piece.object);
      return piece;
    });

    // ---- boats
    this.oars = new OarSet(this.mats, 6);
    this.group.add(this.oars.mesh);
    this._lifeboat = new Lifeboat(this.mats, this.oars, 0, seed + 23);
    this._lifeboat.x = OPENSEA.lifeboat.x;
    this._lifeboat.z = OPENSEA.lifeboat.z;
    this._lifeboat.heading = Math.PI / 2 + 0.25; // lying across the swim, broadside to the ice
    this.lifeboat = this._lifeboat;
    this._lastBoat = new LastBoat(this.mats, this.oars, 2, seed + 29);
    this._lastBoat.x = OPENSEA.lastBoat.x;
    this._lastBoat.z = OPENSEA.lastBoat.z;
    this._lastBoat.heading = Math.atan2(-OPENSEA.lastBoat.z, OPENSEA.lastBoat.x); // bow away from the ship
    this.lastBoat = this._lastBoat;
    this.group.add(this._lifeboat.object, this._lifeboat.rope.mesh, this._lastBoat.object);

    // ---- breakers
    this._breakers = new Breakers(this.sea, this.foam, this.spray);
    this.group.add(this._breakers.group);
    this.breakers = this._breakers;

    // ---- dawn: remember the night
    const su = this.sea.skyUniforms;
    this._night = {
      zenith: su.uZenith.value.clone(),
      glow: su.uGlowColor.value.clone(),
      fog: this.sea.fogColor.clone(),
      fogDensity: this.sea.fogDensity,
      stars: this.sea.sky.starHaze.z,
      milky: this.sea.sky.domeMaterial.uniforms.uMilkyColor.value.clone(),
      moon: this.sea.moonLight.intensity,
      fill: this.sea.ambient.intensity,
      sky: this.sea.ambient.color.clone(),
      ground: this.sea.ambient.groundColor.clone(),
      deep: this.sea.ocean.uniforms.uDeep.value.clone(),
    };
    this.dawn = 0;
    this._wakeAcc = 0;
    this._wakeRing = 0;
    this._wakeLast = null;

    this.setDawn(0);
    this._setReveal(0);
    this.ship.setSink(0);
    this.ship.setLights(1);
    this._place(0);
  }

  attach(scene) {
    scene.add(this.group);
    this.sea.attach(scene);
    this._applyDawn();
  }

  // ---------------------------------------------------------------------------------------------- the sea surface

  /** Height of the breakers alone at (x, z). */
  _breakerLift(x, z) {
    return this._breakers.heightAt(x, z);
  }

  getHeightAt(x, z) {
    return this.sea.getHeightAt(x, z) + this._breakerLift(x, z);
  }

  getSurfaceAt(x, z, out = {}) {
    this.sea.getSurfaceAt(x, z, undefined, out);
    out.height += this._breakerLift(x, z);
    return out;
  }

  // ---------------------------------------------------------------------------------------------- effects

  splash(x, y, z, strength = 1) {
    const s = Number.isFinite(strength) ? clamp(strength, 0, 3) : 1;
    if (!(Number.isFinite(x) && Number.isFinite(z)) || s <= 0) return;
    const h = this.getHeightAt(x, z);
    const yy = Number.isFinite(y) ? Math.min(y, h + 0.5) : h;
    this.spray.burst(x, Math.max(yy, h - 0.1), z, s);
    // a burst of torn white where it went in, breaking up as it spreads
    this.foam.add({ x, z, kind: 'patch', length: 0.8 + 1.4 * s, grow: 1.8, life: 1.8 + 1.2 * s, fadeIn: 0.02, alpha: 0.85, angle: this.rng.range(0, TAU) });
    this.foam.add({ x, z, kind: 'ring', length: 1.4 + 1.8 * s, ring: 0.3, ringTo: 0.95, grow: 2.0, life: 1.6 + s, alpha: 0.6 });
  }

  wake(x, z, speed = 0) {
    if (!(Number.isFinite(x) && Number.isFinite(z))) return;
    const v = Number.isFinite(speed) ? clamp(speed, 0, 6) : 0;
    this._wakeIn = { x, z, v };
  }

  _updateWake(dt) {
    const w = this._wakeIn;
    this._wakeIn = null;
    if (!w) return;
    const last = this._wakeLast;
    const moved = last ? Math.hypot(w.x - last.x, w.z - last.z) : 0;
    this._wakeLast = { x: w.x, z: w.z };
    const r = this.rng;
    const heading = last && moved > 1e-4 ? Math.atan2(w.z - last.z, w.x - last.x) : 0;
    // only where the body breaks the surface: small torn scraps at the shoulders and where the arms come over, short
    // lived, a thin broken trail behind when moving (no rings, no sheets)
    this._wakeAcc += dt * (0.8 + 4 * w.v) + moved * 0.8;
    while (this._wakeAcc >= 1) {
      this._wakeAcc -= 1;
      const side = r.range(-0.35, 0.35);
      this.foam.add({
        x: w.x - Math.cos(heading) * r.range(0.1, 0.6) - Math.sin(heading) * side,
        z: w.z - Math.sin(heading) * r.range(0.1, 0.6) + Math.cos(heading) * side,
        kind: 'patch',
        length: 0.35 + 0.25 * w.v,
        width: 0.22 + 0.15 * w.v,
        angle: heading,
        grow: 1.5,
        life: 0.9 + 0.7 * w.v,
        fadeIn: 0.02,
        alpha: 0.45 + 0.3 * Math.min(1, w.v),
      });
    }
    if (w.v > 0.4 && r.next() < dt * 6 * w.v) {
      const h = this.sea.getHeightAt(w.x, w.z);
      this.spray.drop([w.x + r.range(-0.3, 0.3), h + 0.1, w.z + r.range(-0.3, 0.3)], [r.range(-0.5, 0.5), r.range(0.8, 1.8), r.range(-0.5, 0.5)], 0.035, 0.45, 0.5);
    }
  }

  // ---------------------------------------------------------------------------------------------- berg and dawn

  /** Growlers (house-sized lumps calved off the berg) are moved out of the swim's approach and the boat's berth. */
  _clearSwimLane() {
    const g = this._berg.growlers;
    for (const it of g.items) {
      const a = Math.atan2(it.z, it.x);
      const r = Math.hypot(it.x, it.z);
      // the approach is local -X (toward the swimmer): keep a 70-degree cone either side of it clear
      const off = Math.atan2(Math.sin(a - Math.PI), Math.cos(a - Math.PI));
      if (Math.abs(off) < 1.25) {
        const na = Math.PI + Math.sign(off || 1) * (1.3 + Math.abs(off) * 0.4);
        it.x = Math.cos(na) * r;
        it.z = Math.sin(na) * r;
      }
    }
    this._berg.update(0);
  }

  /**
   * THE FACE OF THE ICE THE SWIM ENDS AT (second pass, 29 Nov 2026). The film's berg is a few hundred big facets: fine
   * at a distance, a paper model close to. On the side the swimmer comes from (berg-local -X) a cliff of real-scale
   * ice stands just in front of it: a curved wall about 70 m across and 20 m high, of 0.5 m facets, its surface
   * fractal (bulges, flutes running down it, ledges, a wave-cut notch at the foot), leaning back like the berg's own
   * face (FACE_LEAN) and kept INSIDE the berg's waterline everywhere, so nothing floating against the ice passes into
   * it. It is coloured by the berg's own finishIce and drawn with the berg's material, so the reveal lights it too.
   */
  _buildNearFace() {
    const berg = this._berg;
    const rng = new RNG(4477);
    const NA = 120; // around
    const NY = 46; // up
    const a0 = Math.PI - 1.05;
    const a1 = Math.PI + 1.05;
    const yLo = -4;
    const top = 21;
    const pos = [];
    for (let j = 0; j <= NY; j++) {
      const v = j / NY;
      const y = yLo + (top - yLo) * v;
      for (let i = 0; i <= NA; i++) {
        const u = i / NA;
        const a = a0 + (a1 - a0) * u;
        const wr = berg.waterlineRadius(a);
        const s = u * (a1 - a0) * wr; // metres along the face
        // the wall: in from the waterline (a notch at the foot, the face leaning back above it), roughened inward only
        // At and under the water the wall stays inside the waterline (a wave-cut notch at the foot); from 1.5 m up it
        // stands out over it a little (as real ice overhangs its notch), which keeps it in front of the berg's own
        // big facets, which lean back above the water
        const notch = 0.9 * Math.exp(-(((y - 0.6) / 1.0) ** 2));
        // (above 7 m the face leans back, so the light falls on it differently going up and it never reads as a box)
        const out = 1.5 * smoothstepJS(1.5, 6, y) - (y < 0 ? 0.05 * -y : 0) - 0.22 * Math.max(0, y - 7);
        const flutes = 0.6 * fbm2(s * 0.45, y * 0.05, 3, 11); // vertical grooves
        const bays = 3.2 * fbm2(s * 0.035, y * 0.03, 3, 71); // great bays and buttresses along the face
        const lumps = 1.1 * fbm2(s * 0.09, y * 0.09, 4, 23) + bays - 1.6;
        const grain = 0.18 * fbm2(s * 1.3, y * 1.3, 2, 37);
        const ledge = 0.5 * smoothstepJS(0.62, 0.7, fbm2(s * 0.05, y * 0.22, 2, 51)); // a step back now and then
        // the top edge: ragged, and pulled well back into the berg, so it never shows as a cut edge
        // (and it falls away toward both ends, so the face is a foot of the berg, not a block stood in front of it)
        const edge = 5 + (top - 8 - 5 * fbm2(s * 0.07, 3.1, 3, 61)) * Math.pow(Math.sin(Math.PI * u), 0.8);
        const over = Math.max(0, y - edge);
        // (the ends of the wall turn in to the berg too)
        const ends = 8 * (smoothstepJS(0.15, 0, u) + smoothstepJS(0.85, 1, u));
        let r = wr + out - (0.2 + notch + flutes + lumps + grain + ledge + over * 1.8 + ends);
        if (y < 1.6) r = Math.min(r, wr - 0.2); // (never out over the waterline where things float)
        pos.push(Math.cos(a) * r, Math.min(y, edge + over * 0.25), Math.sin(a) * r);
      }
    }
    const idx = [];
    const W = NA + 1;
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NA; i++) {
        const p00 = j * W + i;
        const p10 = p00 + 1;
        const p01 = p00 + W;
        const p11 = p01 + 1;
        // facing out of the berg (toward -X locally): wind so the normals point away from its centre
        if (rng.next() < 0.5) idx.push(p00, p01, p10, p10, p01, p11);
        else idx.push(p00, p11, p10, p00, p01, p11);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const geo = finishIce(g, rng, { yMin: 0, yMax: top, wetLine: true, uvScale: 0.045 });
    // finishIce jitters every facet's colour: right for the berg's big facets, a pixel speckle on these small ones.
    // Halve the jitter: each facet's colour halfway to a slowly varying tone of the face.
    {
      const col = geo.attributes.color;
      const p = geo.attributes.position;
      let mr = 0;
      let mg = 0;
      let mb = 0;
      for (let i = 0; i < col.count; i++) {
        mr += col.getX(i);
        mg += col.getY(i);
        mb += col.getZ(i);
      }
      mr /= col.count;
      mg /= col.count;
      mb /= col.count;
      for (let f = 0; f < col.count; f += 3) {
        const k = 0.75 + 0.45 * fbm2(p.getX(f) * 0.06 + p.getZ(f) * 0.06, p.getY(f) * 0.08, 3, 83);
        for (let q = 0; q < 3; q++) {
          const i = f + q;
          col.setXYZ(i, lerp(col.getX(i), mr * k, 0.8), lerp(col.getY(i), mg * k, 0.8), lerp(col.getZ(i), mb * k, 0.8));
        }
      }
      col.needsUpdate = true;
    }
    const mesh = new THREE.Mesh(geo, berg.material);
    mesh.name = 'opensea:iceFace';
    berg.group.add(mesh);
    return mesh;
  }

  _setReveal(k) {
    if (!Number.isFinite(k)) return;
    this.reveal = clamp(k, 0, 1);
    const r = this.reveal;
    const m = this._berg.material;
    // a black shape against the stars .. ice in the first grey light
    const lit = r * r * (3 - 2 * r);
    // (to a grey-white in the first light, not the film's glowing blue: the first light is weak)
    m.color.setRGB(lerp(0.006, 0.8, lit), lerp(0.008, 0.82, lit), lerp(0.011, 0.84, lit));
    m.emissive.copy(this._bergBase.emissive).multiplyScalar(0.45 * lit);
    const u = this._berg.skirtUniforms;
    u.uGlowColor.value.copy(this._bergBase.glow).multiplyScalar(lerp(0.04, 1, lit));
    u.uFoamColor.value.copy(this._bergBase.foam).multiplyScalar(lerp(0.05, 1, lit));
  }

  setDawn(k) {
    if (!Number.isFinite(k)) return;
    this.dawn = clamp(k, 0, 1);
    this._applyDawn();
  }

  _applyDawn() {
    const d = this.dawn;
    const n = this._night;
    const sea = this.sea;
    const su = sea.skyUniforms;
    const e = d * d * (3 - 2 * d);
    // grey seeps into the sky from the horizon up; the stars go first near the horizon
    sea.setFog({ color: n.fog.clone().lerp(new THREE.Color(0x4b5762), e), density: lerp(n.fogDensity, n.fogDensity * 1.25, e) });
    su.uZenith.value.copy(n.zenith).lerp(new THREE.Color(0x1d2733), e);
    su.uGlowColor.value.copy(n.glow).lerp(new THREE.Color(0x3a4450), e * 0.6);
    sea.sky.starHaze.z = n.stars * (1 - 0.93 * e);
    sea.sky.starHaze.y = 0.16 + 0.35 * e;
    sea.sky.domeMaterial.uniforms.uMilkyColor.value.copy(n.milky).multiplyScalar(1 - e);
    sea.moonLight.intensity = n.moon * (1 - 0.25 * e);
    sea.ambient.intensity = n.fill * (1 + 0.55 * e);
    sea.ambient.color.copy(n.sky).lerp(new THREE.Color(0x6c7884), e);
    sea.ambient.groundColor.copy(n.ground).lerp(new THREE.Color(0x1a2128), e);
    sea.ocean.uniforms.uDeep.value.copy(n.deep).lerp(new THREE.Color(0x1b252e), e * 0.7);
    this.foam.light = 1 + 0.35 * e;
  }

  // ---------------------------------------------------------------------------------------------- per frame

  _place(dt) {
    const time = this.sea.time;
    for (const w of this.wreckage) w.update(dt, this);
    this._keepOffIce(this._lifeboat, 4.2);
    this._lifeboat.update(dt, this, time);
    this._lastBoat.update(dt, this, this._clock ?? time);
    this.oars.update();
  }

  /** Keep a floating thing (x, z, half length) outside the berg's waterline: nothing passes through the ice. */
  _keepOffIce(o, half) {
    const bp = this._berg.group.position;
    const dx = o.x - bp.x;
    const dz = o.z - bp.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-6) return;
    const a = Math.atan2(dz, dx);
    // the boat lies across the radius: its ends reach further round the waterline than its middle
    const ends = Math.max(this._berg.waterlineRadius(a - half / d), this._berg.waterlineRadius(a + half / d));
    const need = Math.max(this._berg.waterlineRadius(a), ends) + (o.beam ?? 1.2) * 0.5 + 0.35;
    if (d < need) {
      o.x = bp.x + (dx / d) * need;
      o.z = bp.z + (dz / d) * need;
    }
  }

  update(dt, time, camera) {
    if (!(dt > 0)) return;
    this._clock = Number.isFinite(time) ? time : (this._clock ?? 0) + dt;
    this.sea.update(dt, camera);
    this._ship.update(dt, this._clock);
    this._rail.update(dt, this._clock);
    this._berg.update(dt);
    this._breakers.update(dt);
    this._place(dt);
    this._updateWake(dt);
    this.spray.update(dt);
    this.foam.update(dt);
  }

  dispose() {
    this._breakers.dispose();
    for (const w of this.wreckage) w.dispose();
    this._lifeboat.dispose();
    this._lastBoat.dispose();
    this.oars.dispose();
    this._rail.dispose();
    this._ship.dispose();
    // the berg leaves its (cached) ice and foam textures behind: free their GPU copies too
    this._nearFace.geometry.dispose();
    const iceMap = this._berg.material.map;
    const foamMap = this._berg.skirtUniforms.uFoam.value;
    this._berg.dispose();
    iceMap?.dispose();
    foamMap?.dispose();
    this.foam.dispose();
    this.spray.dispose();
    this.mats.dispose();
    this.sea.dispose();
    this.group.removeFromParent();
  }
}
