// Skylight - the opening in the wireless room's deck head (Part 6) that the hatch came down from, seen from inside: a
// steel trunk up through the deck to the coaming (bolted angle round its foot on the deck head), the iron ladder on its
// forward side from the floor to the roof, the night through it (a patch of sky, shown while the roof itself is not),
// and the wet lino under it (the rain and spray that blow in are Draught's).
//
//   new Skylight(mats, parent, fx, collision, opts)    opts.onCrash(): called by crash() (the aerial's lead-in tears out)
//   buildSkylightStatic(b) (also Skylight.addStatic)   the ladder and the wet patch, into the room's static batch
//   anchor           Object3D at the middle of the opening, at the deck head
//   rungs            { x, z, bottom, top, spacing, halfW, count }   (layout RUNGS; the climber faces the bow, aft of x)
//   crash() -> s     the aerial's spreader and a tangle of wire come down through the opening and hang into the
//                    room: sparks, plaster from round the opening, the trunk bent in on its starboard side. Returns
//                    the seconds until it hangs still (1.4). Idempotent. crashed: true from then on
//   setSkyVisible(on)   the patch of sky above the opening (the roof hides it while it shows the real night)
//   trunk, sky, wreck   meshes / group;  collider: the 'wreck' boxes (disabled until crash)
//   update(dt, time), dispose()

import * as THREE from 'three';
import { RNG, clamp } from '../../core/mathx.js';
import { makeCanvasTexture } from '../../core/textures.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { tubeGeo } from '../boatdeck/build/geo.js';
import { watlasRect } from './paint.js';
import { H, SKY, RUNGS, ROOF_Y } from './layout.js';

const BAND = 1.75;
const SETTLE = 1.4;

/** The night seen up a shaft: a deep blue-black, a few stars, a torn edge of cloud lit by the moon. */
function paintNightPatch(ctx, w, h) {
  const g = ctx.createRadialGradient(w * 0.55, h * 0.45, 0, w * 0.5, h * 0.5, w * 0.7);
  g.addColorStop(0, '#0b1422');
  g.addColorStop(1, '#03060c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const r = new RNG(77);
  for (let i = 0; i < 60; i++) {
    const b = r.range(0.25, 1) ** 2;
    ctx.fillStyle = `rgba(${200 + 55 * b},${210 + 45 * b},255,${0.35 + 0.65 * b})`;
    const s = b > 0.7 ? 2 : 1;
    ctx.fillRect(Math.floor(r.range(0, w)), Math.floor(r.range(0, h)), s, s);
  }
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = `rgba(90,104,124,${r.range(0.04, 0.1)})`;
    ctx.beginPath();
    ctx.ellipse(r.range(0, w * 0.6), r.range(h * 0.55, h), r.range(20, 60), r.range(6, 16), r.range(-0.3, 0.3), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A wire hanging in a loop between two points down to `low` (room y). */
function loop(a, b, low, n = 12) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const y = a[1] + (b[1] - a[1]) * s;
    const sag = Math.sin(Math.PI * s) ** 0.8;
    pts.push([a[0] + (b[0] - a[0]) * s, y - (y - low) * sag, a[2] + (b[2] - a[2]) * s + Math.sin(s * 9) * 0.02]);
  }
  return pts;
}

export class Skylight {
  constructor(mats, parent, fx, collision, opts = {}) {
    this.fx = fx;
    this.onCrash = opts.onCrash || null;
    this.crashed = false;
    this._crash = null;
    this._rng = new RNG(6317);
    this.rungs = { x: RUNGS.x, z: RUNGS.z, bottom: RUNGS.bottom, top: RUNGS.top, spacing: RUNGS.spacing, halfW: RUNGS.halfW, count: RUNGS.count };
    this.group = new THREE.Group();
    this.group.name = 'Skylight';
    parent.add(this.group);

    // ---- the trunk: four plates up from a lip under the deck head to the coaming's top, and the angle round its foot
    const tb = new GeoBatch();
    const S = SKY;
    const y0 = H - 0.07;
    const y1 = ROOF_Y + S.coam;
    const STEEL = 0x8e948a;
    const sides = [
      ['+x', S.x0, S.z, S.size], // the after plate, facing forward into the opening
      ['-x', S.x1, S.z, S.size],
      ['+z', S.x, S.z0, S.size],
      ['-z', S.x, S.z1, S.size],
    ];
    for (const [f, x, z, w] of sides) tb.quad('paint', f, x, (y0 + y1) / 2, z, w, y1 - y0, { uv: 0.5, tint: STEEL, seg: [4, 4] });
    // the lip's underside and the bolted angle on the deck head round it
    const L = 0.05;
    tb.box('paint', S.x0 - L, y0 - 0.004, S.z0 - L, S.x1 + L, y0, S.z0, { uv: 0.4, tint: 0x7a8076 });
    tb.box('paint', S.x0 - L, y0 - 0.004, S.z1, S.x1 + L, y0, S.z1 + L, { uv: 0.4, tint: 0x7a8076 });
    tb.box('paint', S.x0 - L, y0 - 0.004, S.z0, S.x0, y0, S.z1, { uv: 0.4, tint: 0x7a8076 });
    tb.box('paint', S.x1, y0 - 0.004, S.z0, S.x1 + L, y0, S.z1, { uv: 0.4, tint: 0x7a8076 });
    for (const [x0, z0, x1, z1] of [[S.x0 - 0.09, S.z0 - 0.09, S.x1 + 0.09, S.z0 - 0.05], [S.x0 - 0.09, S.z1 + 0.05, S.x1 + 0.09, S.z1 + 0.09], [S.x0 - 0.09, S.z0 - 0.05, S.x0 - 0.05, S.z1 + 0.05], [S.x1 + 0.05, S.z0 - 0.05, S.x1 + 0.09, S.z1 + 0.05]]) { // prettier-ignore
      tb.box('paint', x0, H - 0.012, z0, x1, H, z1, { uv: 0.4, tint: 0xb8b4a2, skip: 'py' });
    }
    // rivet heads round the angle
    for (let i = 0; i < 6; i++) {
      const u = -S.half - 0.07 + ((i + 0.5) / 6) * (S.size + 0.14);
      for (const [x, z] of [[S.x + u, S.z0 - 0.07], [S.x + u, S.z1 + 0.07], [S.x0 - 0.07, S.z + u], [S.x1 + 0.07, S.z + u]]) { // prettier-ignore
        tb.geo('paint', new THREE.SphereGeometry(0.007, 5, 3, 0, Math.PI * 2, 0, Math.PI / 2), { at: [x, H - 0.012, z], rot: [Math.PI, 0, 0], tint: 0xa8a492 });
      }
    }
    // darker up the shaft (it is wet, and the night is up there)
    tb.shade((x, y) => (y > H ? 0.5 - 0.3 * clamp((y - H) / (y1 - H)) : 1));
    this.trunk = tb.build((k) => mats.set[k], this.group, 'skylight')[0];
    this.trunk.receiveShadow = true;
    const tp = this.trunk.geometry.attributes.position;
    this._trunk0 = new Float32Array(tp.array);

    // ---- the sky above the opening (seen only up the shaft)
    this.skyTex = makeCanvasTexture('wireless:nightPatch', 256, 256, paintNightPatch);
    this.skyMat = new THREE.MeshBasicMaterial({ map: this.skyTex, fog: false });
    this.skyMat.name = 'wireless:nightPatch';
    this.sky = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6).rotateX(Math.PI / 2), this.skyMat);
    this.sky.name = 'Skylight:sky';
    this.sky.position.set(S.x, y1 + 0.8, S.z);
    this.group.add(this.sky);

    // ---- the wreck that comes down through it (hidden until crash)
    this.wreck = new THREE.Group();
    this.wreck.name = 'Skylight:wreck';
    this.wreck.visible = false;
    this.wreck.position.set(S.x, ROOF_Y, S.z); // a pivot at the opening's middle
    this.group.add(this.wreck);
    const wb = new GeoBatch();
    const o = [S.x, ROOF_Y, S.z];
    const rel = (p) => [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
    // the broken end of the spreader, jammed through the opening against its starboard edge, splintered
    const A = [-0.85, 3.05, 0.5];
    const B = [-0.31, 1.27, 0.93];
    wb.cyl('paint', 0.048, rel(A), rel(B), { seg: 8, tint: 0x4a4e4a, segL: 4 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const d = [B[0] + Math.cos(a) * 0.03 + 0.02, B[1] - 0.05 - (i % 2) * 0.04, B[2] + Math.sin(a) * 0.03 + 0.02];
      wb.cyl('paint', 0.012, rel([B[0] + Math.cos(a) * 0.03, B[1] + 0.02, B[2] + Math.sin(a) * 0.03]), rel(d), { seg: 4, r1: 0.002, tint: 0x5a5e58 });
    }
    // the band and the eye on it the aerial's wires were shackled to
    wb.cyl('paint', 0.056, rel([-0.69, 2.53, 0.62]), rel([-0.67, 2.46, 0.64]), { seg: 8, tint: 0x2a2c2a });
    // the tangle: loops of aerial wire hanging from the edges of the opening, the lead-in's end dangling with its
    // porcelain egg, a few strands caught on the spar
    const wires = [
      loop([S.x0 + 0.08, ROOF_Y + 0.05, S.z1 - 0.06], [S.x1 - 0.12, ROOF_Y, S.z1 - 0.02], 1.42),
      loop([S.x0 + 0.04, ROOF_Y + 0.02, S.z + 0.12], [S.x0 + 0.3, ROOF_Y + 0.04, S.z1 - 0.02], 1.62, 10),
      loop([S.x - 0.1, ROOF_Y + 0.1, S.z1 - 0.1], [-0.42, 1.55, 0.86], 1.22, 10),
      loop([S.x1 - 0.06, ROOF_Y, S.z + 0.2], [S.x1 - 0.2, ROOF_Y, S.z1 - 0.05], 1.78, 8),
    ];
    for (const w of wires) wb.geo('bakelite', tubeGeo(w.map(rel), 0.0065, 5), { tint: 0x1a1a1a });
    const lead = [[S.x + 0.05, ROOF_Y + 0.12, S.z + 0.2], [S.x - 0.02, 1.9, S.z + 0.26], [S.x - 0.05, 1.42, S.z + 0.3]];
    wb.geo('bakelite', tubeGeo(lead.map(rel), 0.008, 5), { tint: 0x141414 });
    const egg = [[0.001, 0], [0.018, 0.012], [0.024, 0.04], [0.018, 0.07], [0.001, 0.08]];
    wb.lathe('paint', egg, { at: rel([S.x - 0.05, 1.34, S.z + 0.3]), seg: 8, tint: 0xf0ece0 });
    this.wreckMeshes = wb.build((k) => mats.set[k], this.wreck, 'skylightWreck');
    for (const m of this.wreckMeshes) m.castShadow = true;
    this._wreckEnd = new THREE.Vector3(...B);
    this._leadEnd = new THREE.Vector3(S.x - 0.05, 1.34, S.z + 0.3);

    // ---- its boxes (off until it comes down): the spar's end, the tangle (player-only, over head height)
    this.collider = [
      collision.addBox({ min: [-0.62, 0, 0.74], max: [-0.18, BAND, 1.14], tag: 'wreck', enabled: false }),
      collision.addBox({ min: [S.x0, 0.9, 0.52], max: [S.x1, BAND, S.z1 + 0.1], tag: 'wreck', enabled: false, blocksCamera: false }),
    ];

    this.anchor = new THREE.Object3D();
    this.anchor.name = 'anchor:skylight';
    this.anchor.position.set(S.x, H, S.z);
    parent.add(this.anchor);
    this._em = { position: [0, 0, 0], velocity: [0, 0, 0], life: 1, size: [0.03, 0.006], color: 0xe8f0ff, colorEnd: 0xff7020, alpha: 1, fadeIn: 0, fadeOut: 0.5, gravity: -9.8, drag: 0.5, rotation: 0, spin: 0 };
    this._dust = { position: [0, 0, 0], velocity: [0, 0, 0], life: 1, size: [0.1, 0.5], color: 0x9a9488, colorEnd: 0x6a665e, alpha: 0.35, fadeIn: 0.1, fadeOut: 0.6, gravity: -0.2, drag: 1.6, rotation: 0, spin: 0 };
  }

  /** See buildSkylightStatic. */
  static addStatic(b) {
    buildSkylightStatic(b);
  }

  setSkyVisible(on) {
    this.sky.visible = !!on;
  }

  crash() {
    if (this._crash) return Math.max(0, SETTLE - this._crash.t);
    if (this.crashed) return 0;
    this.crashed = true;
    this._crash = { t: 0, hit: false };
    this.wreck.visible = true;
    this.wreck.position.y = ROOF_Y + 1.6;
    for (const c of this.collider) c.enabled = true;
    if (this.onCrash) this.onCrash();
    return SETTLE;
  }

  _spark(x, y, z, speed, n) {
    const r = this._rng;
    const e = this._em;
    for (let i = 0; i < n; i++) {
      e.position[0] = x + r.range(-0.04, 0.04);
      e.position[1] = y;
      e.position[2] = z + r.range(-0.04, 0.04);
      e.velocity[0] = r.range(-1, 1) * speed;
      e.velocity[1] = r.range(-0.6, 1.0) * speed;
      e.velocity[2] = r.range(-1, 1) * speed;
      e.life = r.range(0.35, 0.9);
      e.size[0] = r.range(0.02, 0.045);
      e.rotation = r.range(0, 6.28);
      this.fx.sparks.emit(e);
    }
  }

  _plaster(n) {
    const r = this._rng;
    const e = this._dust;
    for (let i = 0; i < n; i++) {
      const flake = r.chance(0.45);
      const a = r.range(0, Math.PI * 2);
      e.position[0] = SKY.x + Math.cos(a) * (SKY.half + r.range(0, 0.25));
      e.position[1] = H - 0.03;
      e.position[2] = SKY.z + Math.sin(a) * (SKY.half + r.range(0, 0.25));
      e.velocity[0] = r.range(-0.35, 0.35);
      e.velocity[1] = flake ? -r.range(0.4, 1.4) : -r.range(0.1, 0.5);
      e.velocity[2] = r.range(-0.35, 0.35);
      e.life = flake ? r.range(0.7, 1.3) : r.range(1.6, 3.0);
      e.size[0] = flake ? 0.025 : r.range(0.08, 0.16);
      e.size[1] = flake ? 0.02 : r.range(0.4, 0.7);
      e.alpha = flake ? 0.9 : 0.35;
      e.gravity = flake ? -9.8 : -0.2;
      e.drag = flake ? 0.4 : 1.6;
      e.rotation = r.range(0, 6.28);
      e.spin = flake ? r.range(-6, 6) : r.range(-0.5, 0.5);
      this.fx.smoke.emit(e);
    }
  }

  /** Bend the trunk in on its starboard side by k (0..1): the spar came down on that edge. */
  _bend(k) {
    const p = this.trunk.geometry.attributes.position;
    const a = p.array;
    const o = this._trunk0;
    for (let i = 0; i < a.length; i += 3) {
      const x = o[i];
      const y = o[i + 1];
      const z = o[i + 2];
      const w = clamp((z - SKY.z) / SKY.half) * clamp((y - (H - 0.2)) / (ROOF_Y + SKY.coam - H + 0.2)) * (1 - 0.7 * Math.abs(x - SKY.x - 0.1) / (SKY.half + 0.1));
      a[i] = x;
      a[i + 1] = y - 0.07 * w * k;
      a[i + 2] = z - 0.06 * w * k;
    }
    p.needsUpdate = true;
  }

  update(dt) {
    if (!(dt > 0) || !this._crash) return;
    const c = this._crash;
    c.t += Math.min(dt, 0.1);
    const t = c.t;
    const r = this._rng;
    // it comes down through the opening in a quarter of a second, jerks to a stop, swings
    const fall = Math.min(1, t / 0.24);
    this.wreck.position.y = ROOF_Y + 1.6 * (1 - fall * fall);
    if (!c.hit && fall >= 1) {
      c.hit = true;
      this._spark(this._wreckEnd.x, this._wreckEnd.y, this._wreckEnd.z, 2.4, 40);
      this._spark(SKY.x, H - 0.05, SKY.z1, 2.8, 36);
      this._plaster(34);
      this._bend(1);
    }
    if (c.hit) {
      const s = t - 0.24;
      const sw = Math.exp(-s * 2.6);
      this.wreck.rotation.set(Math.sin(s * 6.3) * 0.05 * sw, 0, Math.sin(s * 5.1 + 0.6) * 0.035 * sw);
      if (s < 1.0 && r.chance(dt * 16)) this._spark(this._leadEnd.x, this._leadEnd.y, this._leadEnd.z, 1.2, 3);
      if (s < 1.2 && r.chance(dt * 8)) this._plaster(2);
    }
    if (t >= SETTLE) {
      this.wreck.rotation.set(0, 0, 0);
      this.wreck.position.y = ROOF_Y;
      this._crash = null;
    }
  }

  dispose() {
    this.trunk.geometry.dispose();
    this.sky.geometry.dispose();
    this.skyMat.dispose();
    this.skyTex.dispose();
    for (const m of this.wreckMeshes) m.geometry.dispose();
    this.anchor.removeFromParent();
    this.group.removeFromParent();
  }
}

/** The ladder (two stringers, the rungs, brackets to the trunk) and the wet patch under the opening. */
export function buildSkylightStatic(b) {
  {
    const R = RUNGS;
    const IRON = 0x3c403c;
    const xs = R.x;
    for (const s of [-1, 1]) {
      const z = R.z + s * R.halfW;
      b.box('paint', xs - 0.03, 0, z - 0.006, xs + 0.03, R.stringerTop - 0.02, z + 0.006, { uv: 0.4, tint: IRON, grad: [0.6, 1] });
      // the foot bolted to the floor, brackets to the trunk's forward plate
      b.box('paint', xs - 0.05, 0, z - 0.03, xs + 0.05, 0.008, z + 0.03, { uv: 0.2, tint: 0x2c2e2c, skip: 'ny' });
      for (const y of [H - 0.1, R.stringerTop - 0.12]) b.box('paint', xs + 0.03, y - 0.015, z - 0.006, SKY.x1, y + 0.015, z + 0.006, { uv: 0.2, tint: IRON });
      // a knee to the floor
      b.box('paint', xs - 0.006, 0, z - 0.006, xs + 0.14, 0.012, z + 0.006, { uv: 0.2, tint: IRON });
    }
    for (let i = 0; i < R.count; i++) {
      const y = R.bottom + i * R.spacing;
      b.cyl('metal', 0.011, [xs, y, R.z - R.halfW], [xs, y, R.z + R.halfW], { seg: 6, tint: 0x8a8a80 });
    }
    // the wet patch on the lino under the opening (and a little to leeward)
    b.geo('atlas', new THREE.CircleGeometry(0.55, 14).scale(1.25, 1, 1).rotateX(-Math.PI / 2), { at: [SKY.x - 0.12, 0.0016, SKY.z + 0.05], rot: [0, 0.3, 0], rect: watlasRect('dark'), tint: 0xb4babc });
  }
}
