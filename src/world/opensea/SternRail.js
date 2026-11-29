// The close-up stern, for a camera three metres away: the planked poop aft of RAIL.from, the covering board, a
// taffrail of stanchions, three wires and a teak cap rail curving round the counter, the ensign staff and the ensign
// hanging limp, a lifebuoy in its rack, two pairs of mooring bitts with a coil of hawser, the stern lamp, and on the
// counter MERIDIAN and PORT HALDEN in raised gilt letters.
//
// Ship-local (a child of the ship's group, so it moves with her). See OpenSea.js for the contract (rail.top / deck).

import * as THREE from 'three';
import { deckY, halfBeam, hullSurface, hullXAt } from '../ship/hull.js';
import { STORY } from '../../config.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { clamp, TAU } from '../../core/mathx.js';
import { RAIL } from './layout.js';
import { taffrailLine } from './SinkingShip.js';
import { sweepGeometry, strokeText, surfaceFrame } from './geom.js';

const WHITE = 0xeeebe2;
const IRON = 0x1c1d1f;
const WIRE = 0x9a9890;
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();

/** Arc-length table of a path. */
function arcs(path) {
  const out = [0];
  for (let i = 1; i < path.length; i++) out.push(out[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y, path[i].z - path[i - 1].z));
  return out;
}

/** Point (and normal) on a path at arc length s. */
function along(path, table, s) {
  let i = 1;
  while (i < table.length - 1 && table[i] < s) i++;
  const t = clamp((s - table[i - 1]) / Math.max(1e-6, table[i] - table[i - 1]), 0, 1);
  const a = path[i - 1];
  const b = path[i];
  const nx = a.nx + (b.nx - a.nx) * t;
  const nz = a.nz + (b.nz - a.nz) * t;
  const l = Math.hypot(nx, nz) || 1;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, nx: nx / l, nz: nz / l };
}

export class SternRail {
  constructor(ship, mats) {
    this.ship = ship;
    this.mats = mats;
    this.group = new THREE.Group();
    this.group.name = 'opensea:rail';
    ship.group.add(this.group);
    const b = new GeoBatch();
    const line = taffrailLine(48);
    this.line = line;
    const plank = RAIL.deckThick;

    // ---- the planking: across the poop from plating to plating, strakes fore and aft
    {
      const rows = [];
      const N = 14;
      const P = [];
      const UV = [];
      const I = [];
      const xs = [];
      const tip = line[(line.length - 1) / 2].x;
      for (let i = 0; i <= 40; i++) {
        const u = i / 40;
        xs.push(tip - 0.02 + (RAIL.from - tip + 0.02) * u * u);
      }
      for (const x of xs) {
        const y = deckY(x) + plank;
        const h = Math.max(0.001, halfBeam(x, deckY(x)) - 0.02);
        const row = [];
        for (let j = 0; j <= N; j++) {
          const z = -h + (2 * h * j) / N;
          row.push(P.length / 3);
          P.push(x, y, z);
          UV.push(x / 4, z / 1.12);
        }
        rows.push(row);
      }
      for (let i = 0; i < rows.length - 1; i++) {
        for (let j = 0; j < N; j++) I.push(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i][j], rows[i + 1][j + 1], rows[i + 1][j]);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
      g.setIndex(I);
      g.computeVertexNormals();
      // face up
      const n = g.attributes.normal;
      if (n.getY(0) < 0) {
        for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]];
        g.setIndex(I);
        g.computeVertexNormals();
      }
      this.deckMesh = new THREE.Mesh(g, mats.deck);
      this.deckMesh.name = 'opensea:rail:deck';
      void rows;
    }

    // ---- the covering board along the plating's top edge, and the taffrail's teak cap
    const edge = taffrailLine(48).map((p) => {
      const h = halfBeam(p.x, deckY(p.x));
      const s = Math.sign(p.z) || 0;
      return { ...p, z: s * h, y: deckY(p.x) };
    });
    b.geo('teak', sweepGeometry(edge, [[-0.26, plank - 0.005], [0.035, plank - 0.005], [0.035, plank + 0.03], [-0.26, plank + 0.03]], { tile: 1 }), { tint: 0x9a8a78 });
    const capY = plank + RAIL.height;
    const cap = line.map((p) => ({ ...p, y: p.y + capY - 0.068 }));
    b.geo('teak', sweepGeometry(cap, [[-0.058, 0], [0.058, 0], [0.06, 0.032], [0.046, 0.058], [0.02, 0.068], [-0.02, 0.068], [-0.046, 0.058], [-0.06, 0.032]], { tile: 1 }));

    // ---- stanchions and wires
    const table = arcs(line);
    const total = table[table.length - 1];
    const n = Math.round(total / 1.2);
    const posts = [];
    for (let i = 0; i <= n; i++) posts.push(along(line, table, (total * i) / n));
    for (const p of posts) {
      const y0 = p.y + plank + 0.03;
      b.cyl('paint', 0.024, [p.x, y0, p.z], [p.x, p.y + capY - 0.06, p.z], { seg: 7, open: true, tint: WHITE });
      b.cyl('paint', 0.05, [p.x, y0 - 0.03, p.z], [p.x, y0 + 0.05, p.z], { seg: 7, r1: 0.07, tint: WHITE });
    }
    for (const h of [0.32, 0.58, 0.82]) {
      for (let i = 0; i < posts.length - 1; i++) {
        const a = posts[i];
        const c = posts[i + 1];
        b.cyl('paint', 0.0075, [a.x, a.y + plank + h, a.z], [c.x, c.y + plank + h, c.z], { seg: 4, tint: WIRE });
      }
    }

    // ---- the jump point and where the hero stands before climbing
    const jp = ship.railPoint;
    this.top = new THREE.Object3D();
    this.top.name = 'opensea:rail:top';
    this.top.position.copy(ship.stern.position);
    this.top.rotation.y = Math.atan2(jp.nx, jp.nz);
    this.deck = new THREE.Object3D();
    this.deck.name = 'opensea:rail:deck';
    const dx = jp.x - jp.nx * 0.6;
    const dz = jp.z - jp.nz * 0.6;
    this.deck.position.set(dx, deckY(dx) + plank, dz);
    this.deck.rotation.y = this.top.rotation.y;
    this.group.add(this.top, this.deck);

    // ---- the ensign staff on the centreline, raked aft, and the stern lamp below it
    const tipPt = line[(line.length - 1) / 2];
    const sx = tipPt.x + 0.32;
    const sy = deckY(sx) + plank;
    this.staffTop = new THREE.Vector3(sx - 1.2, sy + 4.6, 0);
    b.cyl('teak', 0.032, [sx, sy, 0], [this.staffTop.x, this.staffTop.y, 0], { seg: 8, r1: 0.055, segL: 3 });
    b.geo('paint', new THREE.SphereGeometry(0.075, 10, 8), { at: [this.staffTop.x - 0.01, this.staffTop.y + 0.06, 0], tint: 0xd4aa50 });
    // the socket on the taffrail
    b.cyl('paint', 0.075, [sx - 0.25, sy + capY - 0.25, 0], [sx - 0.33, sy + capY + 0.05, 0], { seg: 8, tint: IRON });
    b.box('paint', sx - 0.02, sy, -0.12, sx + 0.12, sy + 0.12, 0.12, { tint: IRON });
    // halyard
    b.cyl('paint', 0.006, [this.staffTop.x + 0.05, this.staffTop.y, 0.04], [sx - 0.12, sy + 1.2, 0.05], { seg: 3, tint: 0xb8ae96 });
    // stern lamp: a brass housing on the cap rail a little to starboard of the staff, its glass facing aft
    const lp = along(line, arcs(line), arcs(line)[(line.length - 1) / 2] - 0.75);
    const lx = lp.x;
    const lz = lp.z;
    const ly = lp.y + capY;
    b.box('paint', lx - 0.11, ly, lz - 0.11, lx + 0.11, ly + 0.05, lz + 0.11, { tint: 0xb08a40 });
    b.cyl('paint', 0.085, [lx, ly + 0.05, lz], [lx, ly + 0.29, lz], { seg: 10, tint: 0x2a2620 });
    b.cyl('paint', 0.11, [lx, ly + 0.29, lz], [lx, ly + 0.35, lz], { seg: 10, r1: 0.06, tint: 0xb08a40 });
    this.lampPos = new THREE.Vector3(lx + lp.nx * 0.07, ly + 0.17, lz + lp.nz * 0.07);
    this.glowMat = mats.glow.clone();
    this.glowMat.color.set(0xfff0d8);
    this.glow = new THREE.Sprite(this.glowMat);
    this.glow.name = 'opensea:rail:lamp';
    this.glow.position.copy(this.lampPos);
    this.glow.scale.setScalar(0.9);
    this.group.add(this.glow);

    // ---- lifebuoy in a rack on the port quarter, a little forward of the jump point
    {
      const tbl = table;
      const sJump = (() => {
        let best = 0;
        let bd = Infinity;
        for (let i = 0; i < line.length; i++) {
          const d = Math.hypot(line[i].x - jp.x, line[i].z - jp.z);
          if (d < bd) {
            bd = d;
            best = tbl[i];
          }
        }
        return best;
      })();
      const p = along(line, tbl, Math.min(total - 0.6, sJump + 2.3));
      const c = new THREE.Vector3(p.x - p.nx * 0.13, p.y + plank + 0.6, p.z - p.nz * 0.13);
      const m = surfaceFrame(c, new THREE.Vector3(-p.nx, 0, -p.nz));
      // red and white quarters
      for (let i = 0; i < 4; i++) {
        const q = new THREE.TorusGeometry(0.33, 0.075, 8, 7, Math.PI / 2);
        q.rotateZ(Math.PI / 4 + (i * Math.PI) / 2);
        q.applyMatrix4(m);
        b.geo('paint', q, { tint: i % 2 ? 0xe8e4d8 : 0xa32b20 });
      }
      // grab line: four beckets of rope round it
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + Math.PI / 4;
        const rg = new THREE.TorusGeometry(0.09, 0.012, 4, 8);
        rg.translate(0.33, 0, 0).rotateZ(a);
        rg.applyMatrix4(m);
        b.geo('paint', rg, { tint: 0xc8b890 });
      }
      // the rack: two hooks off the stanchion line
      for (const side of [-1, 1]) {
        const hx = p.x + side * p.nz * 0.22;
        const hz = p.z - side * p.nx * 0.22;
        b.cyl('paint', 0.014, [hx, p.y + plank + 0.95, hz], [hx - p.nx * 0.12, p.y + plank + 0.95, hz - p.nz * 0.12], { seg: 4, tint: WHITE });
      }
      this.buoyCenter = c;
    }

    // ---- mooring bitts on both quarters, a coil of hawser by the port pair
    for (const side of [1, -1]) {
      const x = -93.2;
      const h = halfBeam(x, deckY(x));
      const z = side * (h - 0.75);
      const y = deckY(x) + plank;
      b.box('paint', x - 0.55, y, z - 0.2, x + 0.55, y + 0.045, z + 0.2, { tint: IRON });
      for (const ox of [-0.3, 0.3]) {
        b.lathe('paint', [[0.15, 0], [0.15, 0.04], [0.125, 0.08], [0.125, 0.38], [0.16, 0.42], [0.16, 0.47], [0.001, 0.48]], { seg: 12, at: [x + ox, y + 0.04, z], tint: IRON });
      }
      if (side < 0) {
        for (let i = 0; i < 4; i++) {
          const r = 0.34 - i * 0.025;
          b.geo('paint', new THREE.TorusGeometry(r, 0.034, 5, 18), { rot: [Math.PI / 2, 0, i * 0.7], at: [x + 1.25, y + 0.034 + i * 0.062, z + 0.1], tint: 0x8c7a58 });
        }
        // the hawser's end over the bitts
        b.cyl('paint', 0.034, [x + 1.0, y + 0.25, z + 0.05], [x + 0.32, y + 0.36, z], { seg: 5, tint: 0x8c7a58 });
        b.geo('paint', new THREE.TorusGeometry(0.2, 0.034, 5, 14).scale(1.6, 1, 1), { rot: [Math.PI / 2, 0, 0], at: [x, y + 0.33, z], tint: 0x8c7a58 });
      }
    }

    // ---- raised gilt letters round the counter: the name, and the port of registry beneath it
    const letters = [];
    const placeText = (text, yc, height) => {
      // lay the text out by arc length round the counter at height yc
      const zs = [];
      const pts = [];
      for (let z = -6; z <= 6.001; z += 0.1) {
        if (halfBeam(-80, yc) < Math.abs(z)) continue;
        const x = hullXAt(Math.abs(z), yc, true);
        zs.push(z);
        pts.push([x, z]);
      }
      const tb = [0];
      for (let i = 1; i < pts.length; i++) tb.push(tb[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const mid = tb[tb.length - 1] / 2;
      const at = (s) => {
        let i = 1;
        while (i < tb.length - 1 && tb[i] < s) i++;
        const t = (s - tb[i - 1]) / Math.max(1e-6, tb[i] - tb[i - 1]);
        return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t;
      };
      let s = mid - strokeText(text, height).width / 2;
      for (const ch of text) {
        const one = strokeText(ch, height);
        if (ch !== ' ') {
          const z = at(s + one.width / 2);
          const x = hullXAt(Math.abs(z), yc, true);
          const p = new THREE.Vector3();
          const nrm = new THREE.Vector3();
          hullSurface(x, yc, z < 0 ? -1 : 1, p, nrm);
          if (Math.abs(z) < 0.05) nrm.set(-1, 0, 0);
          nrm.y = 0;
          nrm.normalize();
          one.geometry.applyMatrix4(surfaceFrame(p.addScaledVector(nrm, 0.004), nrm));
          letters.push(one.geometry);
        } else one.geometry.dispose();
        s += one.width + 0.22 * height;
      }
    };
    placeText(STORY.shipShortName.toUpperCase(), 9.85, 0.62);
    placeText(STORY.departure.toUpperCase(), 8.85, 0.36);
    for (const g of letters) b.geo('gilt', g, {});

    // ---- build
    const meshes = b.build((k) => mats[k], this.group, 'opensea:rail');
    this.group.add(this.deckMesh);
    this.meshes = [this.deckMesh, ...meshes];

    // ---- the ensign, hanging limp off the staff (CPU cloth: it hangs by gravity whatever her trim)
    const FW = 7;
    const FH = 5;
    this.flagW = FW;
    this.flagH = FH;
    const fg = new THREE.PlaneGeometry(1, 1, FW, FH);
    this.flagMesh = new THREE.Mesh(fg, mats.flag);
    this.flagMesh.name = 'opensea:rail:ensign';
    this.flagMesh.frustumCulled = false;
    this.group.add(this.flagMesh);
    this._flagT = 0;
    this._updateFlag(0);
  }

  _updateFlag(dt) {
    this._flagT += dt;
    const g = this.flagMesh.geometry;
    const pos = g.attributes.position;
    // gravity in ship-local
    this.ship.group.updateMatrixWorld();
    _q.copy(this.ship.group.quaternion).invert();
    const down = _v.set(0, -1, 0).applyQuaternion(_q);
    const top = this.staffTop;
    const dir = new THREE.Vector3(top.x - (top.x + 1.2), top.y - (top.y - 4.6), 0).normalize(); // up the staff
    const fly = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 0, 1)).normalize().multiplyScalar(-1);
    const t = this._flagT;
    const hoist = 0.95;
    const len = 1.5;
    for (let j = 0; j <= this.flagH; j++) {
      const v = j / this.flagH; // 0 top of the hoist .. 1 bottom
      for (let i = 0; i <= this.flagW; i++) {
        const u = i / this.flagW; // 0 at the staff .. 1 at the fly
        const k = j * (this.flagW + 1) + i;
        // hoist edge along the staff, the fly hanging down by gravity, a slow stir in the cold air
        const along = -v * hoist;
        const hang = u * len;
        const stir = Math.sin(t * 1.3 + u * 3.1 + v * 1.7) * 0.07 * u + Math.sin(t * 0.7 + u * 5) * 0.03 * u;
        const out = Math.min(0.18, u * 0.25);
        pos.setXYZ(
          k,
          top.x - 0.04 + dir.x * (along - 0.08) + down.x * hang * 0.92 + fly.x * out,
          top.y + dir.y * (along - 0.08) + down.y * hang * 0.92 + fly.y * out,
          dir.z * along + down.z * hang * 0.92 + stir + 0.06,
        );
      }
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
  }

  update(dt, time) {
    void time;
    const z = this.ship.exterior.zoneLevels.z;
    const lit = clamp(z, 0, 1.2);
    this.glowMat.opacity = 0.85 * lit;
    this.glow.scale.setScalar(0.12 + 0.34 * lit);
    this._updateFlag(dt);
  }

  dispose() {
    for (const m of this.meshes) {
      m.geometry.dispose();
      m.removeFromParent();
    }
    this.flagMesh.geometry.dispose();
    this.flagMesh.removeFromParent();
    this.glowMat.dispose();
    this.group.removeFromParent();
  }
}
