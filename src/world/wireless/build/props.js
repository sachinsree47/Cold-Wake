// The static furniture and fittings of the Part 6 wireless room, appended to GeoBatches in room-local metres:
//   buildDesk(b, rng)         the operating desk on the bow wall and everything on it (the key's fixed parts, the
//                             receiver's case and panel, logbook, pads, a snapped pencil, the mug smashed under the
//                             fallen hatch, the lamp's body (its shade: buildLampShade, it rocks),
//                             headphones on their hook) and on the wall above (clock, chart, call-sign plate, notice)
//   buildTransmitter(b)       the transmitter on the starboard wall: the cabinet, its ledge, the valve compartment
//                             behind its grille (sockets, anodes, glass), the spark gap under its cover, meters, knobs,
//                             the aerial terminal on its top
//   buildBatteries(b, rng)    the accumulator rack on the port wall, the switchboard with the voltmeter, the porthole
//   buildAftWall(b)           the cupboard with the boxed EMERGENCY set, the coat and cap on their hooks, the extinguisher
//   buildLocker(b)            the spare-parts locker in the pocket between the desk and the transmitter
//   buildDebris(b, rng)       the swivel chair on its side, papers on the floor, a fallen book; returns the chair's box
// Keys used: lino wall paint crackle wood metal atlas bakelite porcelain cloth glass.

import * as THREE from 'three';
import { watlasRect } from '../paint.js';
import { wallBox } from './shell.js';
import { H, PORT, STBD, AFT, BOW, DESK, KEY, RX, LAMP, CLOCK, CHART, CALL, TX, BATT, DOOR, CUPBOARD, EMERGENCY, COAT, EXTINGUISHER, LOCKER, CHAIR } from '../layout.js';

const R = (n) => watlasRect(n);
const BRASS = 0xc8a050;
const NICKEL = 0xb8b8b0;
const GREY = 0x7c827c; // the transmitter's crackle grey
const BLACK = 0x1c1b1a;
const MAHOGANY = 0x9a6a4c;

/** A paper-like quad on a horizontal surface, text upright for someone standing on the -X side facing the bow. */
function deskQuad(b, key, x, y, z, w, h, rect, spin = 0, o = {}) {
  b.quad(key, '+y', x, y, z, w, h, { rect, spin: -Math.PI / 2 + spin, ...o });
}

/** A round knob along an axis: a skirt and a cap, bakelite. axis 'x' | 'z', dir = +-1 (the way the face looks). */
function knob(b, at, r, depth, axis, dir) {
  const [x, y, z] = at;
  const tip = axis === 'x' ? [x + dir * depth, y, z] : [x, y, z + dir * depth];
  const mid = axis === 'x' ? [x + dir * depth * 0.35, y, z] : [x, y, z + dir * depth * 0.35];
  b.cyl('metal', r * 1.25, at, mid, { seg: 12, tint: 0x9a9890 });
  b.cyl('bakelite', r, mid, tip, { seg: 12, r1: r * 0.85, tint: 0x2a2724 });
  // the pointer line on the cap
  const p = axis === 'x' ? [tip[0] + dir * 0.001, y + r * 0.45, z] : [x, y + r * 0.45, tip[2] + dir * 0.001];
  b.quad('atlas', axis === 'x' ? (dir > 0 ? '+x' : '-x') : dir > 0 ? '+z' : '-z', p[0], p[1], p[2], r * 0.18, r * 0.8, { rect: R('white') });
}

// ------------------------------------------------------------------------------------------ the desk

export function buildDesk(b, rng) {
  const { x0, x1, z0, z1, top, thick } = DESK;
  const wood = { uv: 0.5, tint: MAHOGANY };
  // top, with a green leather writing surface let into it
  b.box('wood', x0, top - thick, z0, x1, top, z1, { ...wood, sz: 4, grad: [0.75, 1] });
  b.box('cloth', x0 + 0.05, top, z0 + 0.06, x1 - 0.04, top + 0.002, z1 - 0.06, { uv: 0.3, tint: 0x2e4a30, skip: 'ny' });
  // the pedestal of drawers at the port end, the top drawer jerked half open by the lurch
  const pz0 = z0;
  const pz1 = z0 + DESK.pedW;
  b.box('wood', x0 + 0.02, 0, pz0, x1 - 0.02, top - thick, pz1, { ...wood, skip: 'ny', grad: [0.55, 0.95] });
  const fronts = [[0.04, 0.24], [0.26, 0.48], [0.5, 0.7]];
  fronts.forEach(([y0, y1], i) => {
    const out = i === 2 ? 0.14 : 0;
    b.box('wood', x0 + 0.005 - out, y0, pz0 + 0.02, x0 + 0.025 - out, y1, pz1 - 0.02, { ...wood, tint: 0xa87656 });
    b.box('metal', x0 - 0.008 - out, (y0 + y1) / 2 - 0.008, (pz0 + pz1) / 2 - 0.05, x0 + 0.005 - out, (y0 + y1) / 2 + 0.008, (pz0 + pz1) / 2 + 0.05, { uv: 0.2, tint: BRASS });
    if (out) {
      // the drawer's sides and the papers in it
      b.box('wood', x0 + 0.025 - out, y0 + 0.02, pz0 + 0.03, x0 + 0.025, y1 - 0.03, pz0 + 0.045, wood);
      b.box('wood', x0 + 0.025 - out, y0 + 0.02, pz1 - 0.045, x0 + 0.025, y1 - 0.03, pz1 - 0.03, wood);
      b.quad('atlas', '+y', x0 + 0.03 - out / 2, y1 - 0.05, (pz0 + pz1) / 2, out - 0.01, pz1 - pz0 - 0.1, { rect: R('paperB'), spin: 0.1 });
    }
  });
  // the starboard end panel, the modesty panel at the back, a foot rail
  b.box('wood', x0 + 0.02, 0, z1 - 0.035, x1 - 0.02, top - thick, z1, { ...wood, skip: 'ny', grad: [0.55, 0.95] });
  b.box('wood', x1 - 0.04, 0.08, pz1, x1 - 0.02, top - thick, z1 - 0.035, { ...wood, tint: 0x6a4630, grad: [0.4, 0.8] });
  b.cyl('metal', 0.011, [x0 + 0.18, 0.1, pz1], [x0 + 0.18, 0.1, z1 - 0.035], { seg: 6, tint: BRASS });

  // ---- the Morse key's fixed parts: a mahogany base on a brass plate, the trunnion posts, the contact, terminals
  const K = KEY;
  const kb = K.base;
  b.box('wood', kb.x0, top, kb.z0, kb.x1, top + kb.h, kb.z1, { uv: 0.25, tint: 0x8a4a2c, skip: 'ny' });
  b.box('metal', kb.x0 + 0.01, top + kb.h, kb.z0 + 0.01, kb.x1 - 0.01, top + kb.h + 0.002, kb.z1 - 0.01, { uv: 0.15, tint: BRASS, skip: 'ny' });
  const bt = top + kb.h + 0.002;
  for (const dz of [-0.017, 0.017]) {
    b.box('metal', K.pivotX - 0.007, bt, K.z + dz - 0.004, K.pivotX + 0.007, K.pivotY + 0.009, K.z + dz + 0.004, { uv: 0.1, tint: BRASS });
    b.cyl('metal', 0.004, [K.pivotX, K.pivotY, K.z + dz - 0.007], [K.pivotX, K.pivotY, K.z + dz + 0.007], { seg: 6, tint: NICKEL });
  }
  // the contact anvil under the lever, the back stop and spring screw
  b.cyl('metal', 0.006, [K.contactX, bt, K.z], [K.contactX, K.pivotY - 0.012, K.z], { seg: 8, tint: NICKEL });
  b.cyl('metal', 0.0045, [K.pivotX + 0.045, bt, K.z], [K.pivotX + 0.045, K.pivotY + 0.012, K.z], { seg: 6, tint: BRASS });
  // binding posts and the wire away to the back of the desk
  for (const dz of [-0.03, 0.03]) {
    b.cyl('metal', 0.006, [kb.x1 - 0.02, bt, K.z + dz], [kb.x1 - 0.02, bt + 0.014, K.z + dz], { seg: 8, tint: BRASS });
    b.cyl('bakelite', 0.0025, [kb.x1 - 0.02, bt + 0.01, K.z + dz], [x1 - 0.03, top + 0.004, K.z + dz * 2.5], { seg: 4, tint: dz < 0 ? 0x701810 : 0x101010 });
  }

  // ---- the receiver: black crackle case, its engraved panel, the scale window, knobs, the tuning meter's bezel
  const { y0: ry0, y1: ry1 } = RX;
  b.box('crackle', RX.x0 + 0.008, ry0, RX.z0, RX.x1, ry1, RX.z1, { uv: 0.35, tint: 0x2a2928, skip: 'ny', grad: [0.75, 1] });
  b.box('crackle', RX.x0, ry0, RX.z0 - 0.006, RX.x0 + 0.01, ry1 + 0.006, RX.z1 + 0.006, { uv: 0.35, tint: 0x222120 });
  const panelX = RX.x0 - 0.0005;
  const pw = RX.z1 - RX.z0;
  const ph = ry1 - ry0;
  const pzc = (RX.z0 + RX.z1) / 2;
  b.quad('atlas', '-x', panelX, (ry0 + ry1) / 2, pzc, pw, ph, { rect: R('rxPanel') });
  const pu = (u) => RX.z0 + pw * u; // panel u (0 = port edge) -> z
  const pv = (v) => ry1 - ph * v; // panel v (0 = top) -> y
  // the tuning scale (lit from behind: the glow is WirelessSet's) and its chrome bezel
  const sc = { z: pu(0.5), y: pv(0.325), w: pw * 0.56, h: ph * 0.27 };
  b.quad('atlas', '-x', panelX - 0.002, sc.y, sc.z, sc.w, sc.h, { rect: R('rxScale'), tint: 0x9a8a70 });
  b.box('metal', panelX - 0.008, sc.y + sc.h / 2, sc.z - sc.w / 2 - 0.006, panelX, sc.y + sc.h / 2 + 0.006, sc.z + sc.w / 2 + 0.006, { uv: 0.1, tint: NICKEL });
  b.box('metal', panelX - 0.008, sc.y - sc.h / 2 - 0.006, sc.z - sc.w / 2 - 0.006, panelX, sc.y - sc.h / 2, sc.z + sc.w / 2 + 0.006, { uv: 0.1, tint: NICKEL });
  b.box('metal', panelX - 0.008, sc.y - sc.h / 2, sc.z - sc.w / 2 - 0.006, panelX, sc.y + sc.h / 2, sc.z - sc.w / 2, { uv: 0.1, tint: NICKEL });
  b.box('metal', panelX - 0.008, sc.y - sc.h / 2, sc.z + sc.w / 2, panelX, sc.y + sc.h / 2, sc.z + sc.w / 2 + 0.006, { uv: 0.1, tint: NICKEL });
  b.quad('glass', '-x', panelX - 0.007, sc.y, sc.z, sc.w, sc.h, { tint: 0xffffff });
  // the tuning meter (face; its needle is WirelessSet's), its bezel
  const tm = { z: pu(0.12), y: pv(0.33), r: 0.05 };
  b.quad('atlas', '-x', panelX - 0.003, tm.y, tm.z, tm.r * 2, tm.r * 2, { rect: R('meterTune') });
  b.geo('bakelite', new THREE.TorusGeometry(tm.r, 0.006, 5, 20), { at: [panelX - 0.004, tm.y, tm.z], rot: [0, Math.PI / 2, 0], tint: 0x101010 });
  // knobs
  knob(b, [panelX, pv(0.77), pu(0.12)], 0.016, 0.022, 'x', -1);
  knob(b, [panelX, pv(0.77), pu(0.36)], 0.03, 0.03, 'x', -1);
  knob(b, [panelX, pv(0.77), pu(0.6)], 0.018, 0.024, 'x', -1);
  knob(b, [panelX, pv(0.77), pu(0.83)], 0.016, 0.022, 'x', -1);
  // the phones jack, the signal lamp's jewel and the pilot lamp's jewel (their glow is WirelessSet's)
  b.cyl('metal', 0.008, [panelX, pv(0.53), pu(0.36)], [panelX - 0.006, pv(0.53), pu(0.36)], { seg: 8, tint: NICKEL });
  b.geo('metal', new THREE.TorusGeometry(0.015, 0.004, 4, 12), { at: [panelX - 0.003, pv(0.33), pu(0.89)], rot: [0, Math.PI / 2, 0], tint: NICKEL });
  b.quad('atlas', '-x', panelX - 0.003, pv(0.33), pu(0.89), 0.026, 0.026, { rect: R('jewelGreen') });
  b.quad('atlas', '-x', panelX - 0.003, pv(0.12), pu(0.89), 0.016, 0.016, { rect: R('jewelRed') });
  // ventilation louvres on the case's top
  for (let i = 0; i < 6; i++) b.box('bakelite', RX.x0 + 0.06, ry1, pzc - 0.15 + i * 0.06, RX.x1 - 0.06, ry1 + 0.003, pzc - 0.13 + i * 0.06, { tint: 0x0c0c0c, skip: 'ny' });

  // ---- the headphones on their hook on the wall, the cord down to the jack
  {
    const hx = BOW - 0.03;
    const hy = 1.37;
    const hz = -0.02;
    b.cyl('metal', 0.005, [BOW, hy, hz], [hx - 0.02, hy + 0.012, hz], { seg: 6, tint: BRASS });
    b.geo('bakelite', new THREE.TorusGeometry(0.085, 0.009, 5, 18, Math.PI), { at: [hx - 0.02, hy - 0.075, hz], rot: [0, Math.PI / 2, 0], tint: 0x161412 });
    for (const s of [-1, 1]) {
      const ez = hz + s * 0.085;
      b.cyl('bakelite', 0.004, [hx - 0.02, hy - 0.075, ez], [hx - 0.02, hy - 0.11, ez], { seg: 4, tint: 0x2a2a2a });
      b.cyl('bakelite', 0.036, [hx - 0.035, hy - 0.14, ez], [hx - 0.005, hy - 0.14, ez], { seg: 14, tint: 0x141312 });
      b.cyl('cloth', 0.03, [hx - 0.045, hy - 0.14, ez], [hx - 0.035, hy - 0.14, ez], { seg: 12, tint: 0x3a2a20 });
    }
    // the cord: hangs from the cups, loops over the receiver and into the jack
    const cord = [[hx - 0.02, hy - 0.17, hz + 0.085], [hx - 0.025, 1.22, hz + 0.05], [RX.x1 - 0.03, RX.y1 + 0.006, -0.16], [RX.x1 - 0.01, RX.y1 - 0.05, -0.2]];
    for (let i = 0; i < cord.length - 1; i++) b.cyl('bakelite', 0.0035, cord[i], cord[i + 1], { seg: 4, tint: 0x3a2418 });
  }

  // ---- on the desk: the open logbook, the message pad and pencil, a loose sheet, the mug on its side
  {
    // the logbook (by the lamp, port end), its covers and page block
    const lx = x0 + 0.15;
    const lz = -1.06;
    const sp = 0.06;
    b.geo('wood', new THREE.BoxGeometry(0.23, 0.008, 0.37), { at: [lx, top + 0.006, lz], rot: [0, sp, 0], tint: 0x223322 });
    b.geo('cloth', new THREE.BoxGeometry(0.22, 0.012, 0.35), { at: [lx, top + 0.014, lz], rot: [0, sp, 0], tint: 0xece4cc });
    deskQuad(b, 'atlas', lx, top + 0.0205, lz, 0.35, 0.22, R('logbook'), sp, { tint: 0x8a8478 });
    // the radiogram pad with the position pencilled on it, between the key and the end of the desk
    const mx = x0 + 0.1;
    const mz = 0.36;
    b.geo('cloth', new THREE.BoxGeometry(0.155, 0.012, 0.125), { at: [mx, top + 0.006, mz], rot: [0, -0.08, 0], tint: 0xe8e0c8 });
    deskQuad(b, 'atlas', mx, top + 0.0125, mz, 0.12, 0.15, R('msgPad'), -0.08);
    // the pencil, snapped in two where the hatch came down on it
    b.cyl('paint', 0.0035, [mx - 0.05, top + 0.016, mz - 0.07], [mx + 0.01, top + 0.016, mz - 0.052], { seg: 6, tint: 0xd8b020 });
    b.cyl('paint', 0.0035, [mx + 0.02, top + 0.016, mz - 0.045], [mx + 0.08, top + 0.016, mz - 0.012], { seg: 6, tint: 0xd8b020 });
    b.cyl('wood', 0.0035, [mx + 0.08, top + 0.016, mz - 0.012], [mx + 0.094, top + 0.016, mz - 0.004], { seg: 6, r1: 0.0008, tint: 0xd8b088 });
    // loose sheets
    deskQuad(b, 'atlas', x0 + 0.13, top + 0.004, 0.55, 0.13, 0.16, R('paperB'), 0.35);
    deskQuad(b, 'atlas', x1 - 0.12, top + 0.005, 0.47, 0.13, 0.16, R('paperA'), -0.2);
    // the mug, smashed flat under the fallen hatch: curved shards of its wall, the base, the handle snapped off, and
    // the dark spill run out from it
    {
      const mx2 = x1 - 0.2;
      const mz2 = 0.6;
      const lat = (a0, a1, h) => new THREE.LatheGeometry([[0.04, 0], [0.042, h], [0.037, h], [0.035, 0.004]].map(([r, y]) => new THREE.Vector2(r, y)), 4, a0, a1 - a0);
      const shards = [
        [0.0, 1.1, 0.03, 0.035, 0.0, 1.45, 0.4],
        [1.6, 2.5, 0.024, -0.03, 0.04, -1.5, 2.2],
        [3.0, 3.9, 0.028, 0.06, -0.05, 1.52, -1.1],
        [4.3, 5.0, 0.02, -0.07, -0.04, -1.4, 0.9],
        [5.3, 6.1, 0.026, 0.02, 0.075, 1.5, 3.0],
      ];
      for (const [a0, a1, h, dx, dz, rx, ry] of shards) b.geo('porcelain', lat(a0, a1, h), { at: [mx2 + dx, top + 0.006, mz2 + dz], rot: [rx, ry, 0], tint: 0xe8e2d6 });
      b.geo('porcelain', new THREE.CylinderGeometry(0.035, 0.035, 0.006, 12), { at: [mx2, top + 0.004, mz2], tint: 0xdcd6ca });
      b.geo('porcelain', new THREE.TorusGeometry(0.024, 0.006, 5, 10, Math.PI * 1.1), { at: [mx2 - 0.09, top + 0.006, mz2 + 0.05], rot: [-Math.PI / 2, 0, 0.8], tint: 0xe8e2d6 });
      b.geo('atlas', new THREE.CircleGeometry(0.075, 10).scale(1.7, 1, 1).rotateX(-Math.PI / 2), { at: [mx2 - 0.03, top + 0.0035, mz2 - 0.04], rot: [0, 0.6, 0], rect: R('dark'), tint: 0x5a3a24 });
    }
  }

  // ---- the desk lamp's body: brass base, stem and arm, the shade (its bulb is WirelessSet's)
  {
    const { baseX, baseZ, shade } = LAMP;
    b.lathe('metal', [[0.085, 0], [0.085, 0.012], [0.07, 0.022], [0.025, 0.03], [0.016, 0.05]], { at: [baseX, top, baseZ], seg: 16, tint: BRASS });
    const knee = [baseX, top + 0.34, baseZ];
    b.cyl('metal', 0.008, [baseX, top + 0.04, baseZ], knee, { seg: 8, tint: BRASS });
    b.geo('metal', new THREE.SphereGeometry(0.013, 8, 6), { at: knee, tint: BRASS });
    const neck = [LAMP_PIVOT.x, LAMP_PIVOT.y, LAMP_PIVOT.z];
    b.cyl('metal', 0.007, knee, neck, { seg: 8, tint: BRASS });
    b.geo('metal', new THREE.SphereGeometry(0.011, 8, 6), { at: neck, tint: BRASS });
    // (the shade hangs from the neck on a loose swivel and rocks in the draught: buildLampShade, WirelessRoom)
    // the flex down the stem to the back of the desk
    b.cyl('bakelite', 0.003, [baseX + 0.06, top + 0.004, baseZ], [x1 - 0.02, top + 0.004, baseZ + 0.1], { seg: 4, tint: 0x3a2418 });
  }

  // ---- on the wall: the clock (stopped at 11:52), the chart, the call-sign plate, the silence notice
  {
    const c = CLOCK;
    b.cyl('metal', c.r + 0.012, [BOW, c.y, c.z], [BOW - 0.05, c.y, c.z], { seg: 24, tint: 0x8a6a30 });
    b.quad('atlas', '-x', BOW - 0.0505, c.y, c.z, c.r * 2, c.r * 2, { rect: R('clock') });
    b.geo('metal', new THREE.TorusGeometry(c.r - 0.004, 0.009, 6, 28), { at: [BOW - 0.052, c.y, c.z], rot: [0, Math.PI / 2, 0], tint: 0xd0a850 });
    b.geo('glass', new THREE.CircleGeometry(c.r - 0.008, 24), { at: [BOW - 0.056, c.y, c.z], rot: [0, -Math.PI / 2, 0], tint: 0xffffff });
    const ch = CHART;
    b.box('wood', BOW - 0.012, ch.y - ch.h / 2 - 0.012, ch.z - ch.w / 2 - 0.012, BOW, ch.y + ch.h / 2 + 0.012, ch.z + ch.w / 2 + 0.012, { uv: 0.4, tint: 0x5a3a24 });
    b.quad('atlas', '-x', BOW - 0.0125, ch.y, ch.z, ch.w, ch.h, { rect: R('chart'), spin: 0.025 });
    const cs = CALL;
    b.box('wood', BOW - 0.008, cs.y - cs.h / 2 - 0.008, cs.z - cs.w / 2 - 0.008, BOW, cs.y + cs.h / 2 + 0.008, cs.z + cs.w / 2 + 0.008, { uv: 0.3, tint: 0x4a2a18 });
    b.quad('atlas', '-x', BOW - 0.0085, cs.y, cs.z, cs.w, cs.h, { rect: R('callSign') });
    b.quad('atlas', '-x', BOW - 0.003, 1.42, 0.6, 0.12, 0.15, { rect: R('notice'), spin: -0.04 });
    // a spike of message forms on a nail
    b.cyl('metal', 0.002, [BOW, 1.25, 0.6], [BOW - 0.03, 1.252, 0.6], { seg: 4, tint: NICKEL });
    for (let i = 0; i < 3; i++) b.quad('atlas', '-x', BOW - 0.004 - i * 0.002, 1.18, 0.6 + (i - 1) * 0.008, 0.11, 0.14, { rect: R(i === 1 ? 'paperB' : 'paperA'), spin: (rng.next() - 0.5) * 0.25 });
  }
}

/** The swivel at the lamp's neck that the shade hangs from (room-local). */
export const LAMP_PIVOT = { x: LAMP.shade.x + 0.05, y: LAMP.shade.y + 0.06, z: LAMP.shade.z };

/**
 * The desk lamp's shade, built about LAMP_PIVOT (pivot-local metres): a cone opening down and toward the operator,
 * brass outside, cream enamel inside, its cap and the short swivel arm up to the neck.
 */
export function buildLampShade(b) {
  const P = LAMP_PIVOT;
  const s = [LAMP.shade.x - P.x, LAMP.shade.y - P.y, LAMP.shade.z - P.z];
  const tilt = new THREE.Euler(0, 0, 0.35);
  const outer = [[0.03, 0.06], [0.05, 0.045], [0.085, 0.005], [0.09, -0.005]];
  b.lathe('metal', outer, { at: s, rot: [tilt.x, 0, tilt.z], seg: 18, tint: 0xb89040 });
  b.lathe('metal', outer.map(([r, y]) => [r - 0.003, y - 0.002]), { at: s, rot: [tilt.x, 0, tilt.z], seg: 18, tint: 0xf0e4c8, flip: true });
  b.cyl('metal', 0.012, [s[0], s[1] + 0.04, s[2]], [s[0], s[1] + 0.075, s[2]], { seg: 8, tint: BRASS });
  b.cyl('metal', 0.006, [s[0], s[1] + 0.075, s[2]], [0, 0, 0], { seg: 6, tint: BRASS });
}

// ------------------------------------------------------------------------------------------ the transmitter

export function buildTransmitter(b) {
  const T = TX;
  const crackle = { uv: 0.35, tint: GREY };
  const dark = { uv: 0.35, tint: 0x2c2e2c };
  const z0 = T.z0;
  const z1 = T.z1;
  // plinth and the lower body, full length, to the ledge
  b.box('paint', T.x0 + 0.02, 0, z0 + 0.03, T.x1 - 0.02, 0.06, z1, { uv: 0.3, tint: 0x1a1a18, skip: 'ny' });
  b.box('crackle', T.x0, 0.06, z0, T.x1, T.ledgeY - 0.025, z1, { ...crackle, grad: [0.7, 1], sx: 4 });
  // the ledge: a hardwood cap the full depth of the ledge, front edge on z0
  b.box('wood', T.tallX1, T.ledgeY - 0.025, z0, T.x1 + 0.015, T.ledgeY, T.faceZ + 0.01, { uv: 0.4, tint: 0x5a3422, sx: 3 });
  b.box('wood', T.tallX1, T.ledgeY - 0.04, z0, T.x1 + 0.015, T.ledgeY - 0.025, z0 + 0.02, { uv: 0.4, tint: 0x4a2a1a });
  // the tall section at the aft end, full depth, to the top
  b.box('crackle', T.x0, T.ledgeY - 0.025, z0, T.tallX1, T.h, z1, { ...crackle, grad: [0.85, 1] });
  // the set-back upper body over the ledge: hollow, so the valves show through the window
  const W = T.win;
  const fz = T.faceZ;
  b.box('crackle', T.tallX1, T.ledgeY, fz, T.x1, W.y0, fz + 0.02, crackle); // under the window
  b.box('crackle', T.tallX1, W.y1, fz, T.x1, T.h, fz + 0.02, crackle); // over it
  b.box('crackle', T.tallX1, W.y0, fz, W.x0, W.y1, fz + 0.02, crackle); // aft of it
  b.box('crackle', W.x1, W.y0, fz, T.x1, W.y1, fz + 0.02, crackle); // forward of it
  b.box('crackle', T.x1 - 0.02, T.ledgeY, fz, T.x1, T.h, z1, crackle); // the bow end
  b.box('crackle', T.tallX1, T.h - 0.02, fz, T.x1, T.h, z1, crackle); // the top
  // the valve compartment inside: dark, a shelf, the back
  b.box('crackle', T.tallX1, T.ledgeY, fz + 0.02, T.x1 - 0.02, T.ledgeY + 0.03, z1 - 0.005, dark);
  b.quad('crackle', '-z', (T.tallX1 + T.x1) / 2, (T.ledgeY + T.h) / 2, z1 - 0.006, T.x1 - T.tallX1, T.h - T.ledgeY, { ...dark, seg: [4, 3] });
  // top trims
  b.box('crackle', T.x0 - 0.012, T.h, z0 - 0.012, T.tallX1, T.h + 0.02, z1, { uv: 0.35, tint: 0x5c605c });
  b.box('crackle', T.tallX1, T.h, fz - 0.012, T.x1 + 0.012, T.h + 0.02, z1, { uv: 0.35, tint: 0x5c605c });

  // ---- the window: a chrome frame, the expanded-metal grille, the valves behind
  const wcx = (W.x0 + W.x1) / 2;
  const wcy = (W.y0 + W.y1) / 2;
  const fr = { uv: 0.1, tint: 0x9a9c98 };
  b.box('metal', W.x0 - 0.015, W.y0 - 0.015, fz - 0.012, W.x1 + 0.015, W.y0, fz, fr);
  b.box('metal', W.x0 - 0.015, W.y1, fz - 0.012, W.x1 + 0.015, W.y1 + 0.015, fz, fr);
  b.box('metal', W.x0 - 0.015, W.y0, fz - 0.012, W.x0, W.y1, fz, fr);
  b.box('metal', W.x1, W.y0, fz - 0.012, W.x1 + 0.015, W.y1, fz, fr);
  b.quad('atlas', '-z', wcx, wcy, fz - 0.004, W.x1 - W.x0, W.y1 - W.y0, { rect: R('grille') });
  for (const v of T.valves) {
    // socket, base, the glass envelope, the anode plates either side of the filament (open toward the room), top cap
    b.cyl('bakelite', 0.05, [v.x, T.ledgeY + 0.03, v.z], [v.x, v.y0, v.z], { seg: 12, tint: 0x1a1210 });
    b.cyl('metal', 0.035, [v.x, v.y0, v.z], [v.x, v.y0 + 0.03, v.z], { seg: 12, tint: 0x8a7a50 });
    b.lathe('glass', [[0.036, 0], [0.046, 0.04], [v.r, 0.12], [v.r, 0.25], [0.04, 0.33], [0.02, v.y1 - v.y0]], { at: [v.x, v.y0 + 0.03, v.z], seg: 14, tint: 0xe8d8c0 });
    for (const s of [-1, 1]) {
      b.box('metal', v.x + s * 0.02, v.y0 + 0.08, v.z - 0.012, v.x + s * 0.03, v.y1 - 0.11, v.z + 0.022, { uv: 0.2, tint: 0x3c3a36 });
    }
    b.box('metal', v.x - 0.03, v.y0 + 0.08, v.z + 0.022, v.x + 0.03, v.y1 - 0.11, v.z + 0.028, { uv: 0.2, tint: 0x34322e });
    b.cyl('metal', 0.003, [v.x, v.y0 + 0.05, v.z], [v.x, v.y0 + 0.085, v.z], { seg: 4, tint: 0x9a9a90 });
    b.cyl('metal', 0.012, [v.x, v.y1 + 0.03, v.z], [v.x, v.y1 + 0.05, v.z], { seg: 8, tint: BRASS });
    b.cyl('metal', 0.002, [v.x, v.y1 + 0.05, v.z], [v.x + 0.02, T.h - 0.04, z1 - 0.02], { seg: 3, tint: 0x8a6a30 });
  }

  // ---- the spark gap: a bakelite plate, two brass posts and rods ending in balls, a glass cover with brass ends
  {
    const g = T.gap;
    b.box('bakelite', g.x - 0.16, g.y - 0.07, fz - 0.014, g.x + 0.16, g.y + 0.07, fz, { tint: 0x1a1412 });
    for (const s of [-1, 1]) {
      const px = g.x + s * 0.12;
      b.cyl('metal', 0.008, [px, g.y, fz - 0.014], [px, g.y, g.z], { seg: 8, tint: BRASS });
      b.geo('metal', new THREE.SphereGeometry(0.011, 8, 6), { at: [px, g.y, g.z], tint: BRASS });
      b.cyl('metal', 0.006, [px, g.y, g.z], [g.x + s * g.half, g.y, g.z], { seg: 8, tint: BRASS });
      b.geo('metal', new THREE.SphereGeometry(g.ballR, 14, 10), { at: [g.x + s * g.half, g.y, g.z], tint: 0xd8b060 });
      // the cover's end rings
      b.geo('metal', new THREE.TorusGeometry(g.coverR, 0.006, 5, 18), { at: [g.x + s * g.coverL / 2, g.y, g.z], rot: [0, Math.PI / 2, 0], tint: BRASS });
      b.geo('glass', new THREE.CircleGeometry(g.coverR, 18), { at: [g.x + s * g.coverL / 2, g.y, g.z], rot: [0, (s * Math.PI) / 2, 0], tint: 0xffffff });
    }
    b.geo('glass', new THREE.CylinderGeometry(g.coverR, g.coverR, g.coverL, 18, 1, true), { at: [g.x, g.y, g.z], rot: [0, 0, Math.PI / 2], tint: 0xffffff });
    // the heavy leads from the gap into the cabinet, a scorch mark on the plate behind the balls
    b.quad('atlas', '-z', g.x, g.y + 0.01, fz - 0.0145, 0.12, 0.09, { rect: R('hole'), tint: 0x6a5a4a });
  }
  // the DANGER plate on the face forward of the gap, the maker's plate under the ledge
  b.quad('atlas', '-z', T.x1 - 0.19, T.gap.y, fz - 0.001, 0.19, 0.064, { rect: R('danger') });
  b.quad('atlas', '-z', 1.0, 0.9, z0 - 0.002, 0.48, 0.12, { rect: R('txPlate') });
  // louvres and access panels on the lower front
  for (const [x, w] of [[0.15, 0.5], [0.75, 0.4], [1.25, 0.4]]) { // prettier-ignore
    b.quad('atlas', '-z', x, 0.42, z0 - 0.002, w, 0.4, { rect: R('louvre'), tint: 0xb8bcb8 });
  }
  for (const x of [-0.17, 0.47]) b.box('metal', x - 0.008, 0.55, z0 - 0.02, x + 0.008, 0.7, z0, { uv: 0.1, tint: NICKEL });

  // ---- the tall section's face: labels, three meters, big knobs, the main switch, a pilot jewel
  b.quad('atlas', '-z', (T.x0 + T.tallX1) / 2, 1.705, z0 - 0.001, T.tallX1 - T.x0 - 0.06, 0.43, { rect: R('txPanel'), tint: 0xc8ccc8 });
  for (const m of T.meters) {
    b.quad('atlas', '-z', m.x, m.y, z0 - 0.004, m.r * 2, m.r * 2, { rect: R(m.face) });
    b.geo('bakelite', new THREE.TorusGeometry(m.r, 0.007, 5, 22), { at: [m.x, m.y, z0 - 0.005], tint: 0x101010 });
  }
  knob(b, [-0.12, 1.32, z0], 0.04, 0.045, 'z', -1);
  knob(b, [0.22, 1.32, z0], 0.04, 0.045, 'z', -1);
  // dial plates behind the big knobs
  for (const x of [-0.12, 0.22]) b.geo('metal', new THREE.CircleGeometry(0.07, 20), { at: [x, 1.32, z0 - 0.0015], rot: [0, Math.PI, 0], tint: 0xc8c4b8 });
  // the main switch: a black lever on a brass boss
  b.cyl('metal', 0.03, [0.05, 1.16, z0], [0.05, 1.16, z0 - 0.02], { seg: 12, tint: BRASS });
  b.cyl('bakelite', 0.012, [0.05, 1.16, z0 - 0.02], [0.11, 1.22, z0 - 0.05], { seg: 8, tint: 0x111111 });
  b.geo('bakelite', new THREE.SphereGeometry(0.02, 10, 8), { at: [0.115, 1.225, z0 - 0.052], tint: 0x111111 });
  b.geo('metal', new THREE.TorusGeometry(0.016, 0.004, 4, 12), { at: [0.36, 1.46, z0 - 0.003], rot: [0, Math.PI, 0], tint: NICKEL });
  b.quad('atlas', '-z', 0.36, 1.46, z0 - 0.004, 0.026, 0.026, { rect: R('jewelRed') });
  b.quad('atlas', '-z', -0.17, 1.46, z0 - 0.004, 0.026, 0.026, { rect: R('jewelAmber') });

  // ---- the aerial terminal on the top: a ribbed porcelain stand-off with a brass cap
  {
    const t = T.terminal;
    b.lathe('porcelain', [[0.045, 0], [0.045, 0.012], [0.03, 0.02], [0.04, 0.03], [0.026, 0.04], [0.036, 0.05], [0.022, 0.06], [0.018, 0.075]], { at: [t.x, T.h + 0.02, t.z], seg: 14, tint: 0xf0ece0 });
    b.cyl('metal', 0.012, [t.x, T.h + 0.095, t.z], [t.x, t.y + 0.012, t.z], { seg: 8, tint: BRASS });
    b.geo('metal', new THREE.TorusGeometry(0.014, 0.004, 4, 10), { at: [t.x, t.y, t.z], rot: [Math.PI / 2, 0, 0], tint: BRASS });
  }
}

// ------------------------------------------------------------------------------------------ the accumulators

export function buildBatteries(b, rng) {
  const B = BATT;
  const teak = { uv: 0.4, tint: 0x6a4a30 };
  // the rack: posts, shelves with a lead-lined tray, a front batten against the roll, a top board
  const posts = [B.x0, B.x0 + 0.7, B.x1 - 0.7, B.x1 - 0.04];
  for (const x of posts) {
    b.box('wood', x, 0, B.z1 - 0.045, x + 0.04, B.h, B.z1, { ...teak, skip: 'ny' });
    b.box('wood', x, 0, B.z0 + 0.01, x + 0.04, B.h, B.z0 + 0.05, { ...teak, skip: 'ny' });
  }
  for (const y of B.shelves) {
    b.box('wood', B.x0, y - 0.03, B.z0 + 0.01, B.x1, y, B.z1, { ...teak, sx: 3 });
    b.box('metal', B.x0 + 0.02, y, B.z0 + 0.03, B.x1 - 0.02, y + 0.006, B.z1 - 0.02, { uv: 0.3, tint: 0x5a5e60, skip: 'ny' });
    b.box('wood', B.x0, y + 0.07, B.z1 - 0.025, B.x1, y + 0.11, B.z1, { ...teak, tint: 0x7a5a3a });
  }
  b.box('wood', B.x0 - 0.01, B.h - 0.03, B.z0 + 0.01, B.x1 + 0.01, B.h, B.z1 + 0.01, { ...teak, sx: 3 });
  // the jars: glass, lead plates, the acid's surface, terminals, the straps joining them in series
  const jw = 0.135;
  const n = Math.floor((B.x1 - B.x0 - 0.06) / (jw + 0.022));
  const gapX = (B.x1 - B.x0 - n * jw) / (n + 1);
  const jz0 = B.z0 + 0.06;
  const jz1 = B.z1 - 0.04;
  B.shelves.forEach((sy, row) => {
    const jy0 = sy + 0.006;
    const jy1 = jy0 + 0.33;
    let prev = null;
    for (let i = 0; i < n; i++) {
      const jx0 = B.x0 + gapX + i * (jw + gapX);
      const jx1 = jx0 + jw;
      const jx = (jx0 + jx1) / 2;
      const jzc = (jz0 + jz1) / 2;
      b.box('glass', jx0, jy0, jz0, jx1, jy1, jz1, { tint: 0xd0e0d8, skip: 'ny' });
      // lead plates seen through the glass (alternate brown positives and grey negatives)
      for (let k = 0; k < 5; k++) {
        const px = jx0 + 0.018 + k * ((jw - 0.036) / 4);
        b.box('metal', px - 0.004, jy0 + 0.03, jz0 + 0.02, px + 0.004, jy1 - 0.06, jz1 - 0.02, { uv: 0.2, tint: k % 2 ? 0x5a3a2a : 0x5a5c5e, skip: 'ny' });
      }
      const lvl = jy1 - 0.055 - (rng.next() < 0.15 ? 0.04 : 0);
      b.quad('paint', '+y', jx, lvl, jzc, jw - 0.006, jz1 - jz0 - 0.006, { tint: 0x7a8a5a });
      b.box('bakelite', jx0 + 0.005, jy1 - 0.012, jz0 + 0.005, jx1 - 0.005, jy1, jz1 - 0.005, { tint: 0x141210 });
      const tA = [jx0 + 0.03, jy1, jzc];
      const tB = [jx1 - 0.03, jy1, jzc];
      for (const t of [tA, tB]) {
        b.cyl('metal', 0.009, t, [t[0], t[1] + 0.025, t[2]], { seg: 6, tint: 0x6a6a68 });
        if (rng.next() < 0.35) b.geo('paint', new THREE.SphereGeometry(0.012, 5, 4), { at: [t[0], t[1] + 0.02, t[2]], scale: [1, 0.6, 1], tint: 0xe8ecd8 });
      }
      if (prev) b.box('metal', prev[0] - 0.006, jy1 + 0.018, jzc - 0.01, tA[0] + 0.006, jy1 + 0.026, jzc + 0.01, { uv: 0.2, tint: 0x6a6a68 });
      prev = tB;
      // a little label on the front of the jar
      b.quad('atlas', '+z', jx, jy1 - 0.035, jz1 + 0.0015, 0.05, 0.022, { rect: R('cream') });
    }
    // heavy cables from the row's ends up the posts to the switchboard
    const xs = B.x0 + gapX + 0.03;
    const xe = B.x0 + gapX + (n - 1) * (jw + gapX) + jw - 0.03;
    const cyTop = jy1 + 0.03;
    b.cyl('bakelite', 0.012, [xs, cyTop, (jz0 + jz1) / 2], [B.board.x0 + 0.06, cyTop + 0.04, B.z0 + 0.03], { seg: 6, tint: 0x6a1410 });
    b.cyl('bakelite', 0.012, [B.board.x0 + 0.06, cyTop + 0.04, B.z0 + 0.03], [B.board.x0 + 0.06 + row * 0.03, B.board.y0, B.z0 + 0.03], { seg: 6, tint: 0x6a1410 });
    b.cyl('bakelite', 0.012, [xe, cyTop, (jz0 + jz1) / 2], [B.board.x1 - 0.06, cyTop + 0.04, B.z0 + 0.03], { seg: 6, tint: 0x111111 });
    b.cyl('bakelite', 0.012, [B.board.x1 - 0.06, cyTop + 0.04, B.z0 + 0.03], [B.board.x1 - 0.06 - row * 0.03, B.board.y0, B.z0 + 0.03], { seg: 6, tint: 0x111111 });
  });

  // ---- the switchboard: slate on the wall, two knife switches, fuses, the big voltmeter
  const sb = B.board;
  b.box('paint', sb.x0, sb.y0, PORT, sb.x1, sb.y1, PORT + 0.025, { uv: 0.3, tint: 0x2a2d30 });
  for (const [x, y] of [[sb.x0 + 0.02, sb.y0 + 0.02], [sb.x1 - 0.02, sb.y0 + 0.02], [sb.x0 + 0.02, sb.y1 - 0.02], [sb.x1 - 0.02, sb.y1 - 0.02]]) { // prettier-ignore
    b.cyl('metal', 0.007, [x, y, PORT + 0.025], [x, y, PORT + 0.03], { seg: 6, tint: NICKEL });
  }
  for (const x of [sb.x0 + 0.1, sb.x1 - 0.1]) {
    const y = sb.y0 + 0.16;
    b.box('porcelain', x - 0.03, y - 0.06, PORT + 0.025, x + 0.03, y + 0.06, PORT + 0.04, { tint: 0xe8e4d8 });
    b.box('metal', x - 0.016, y - 0.04, PORT + 0.04, x - 0.01, y + 0.05, PORT + 0.1, { uv: 0.1, tint: 0xb87040 });
    b.box('metal', x + 0.01, y - 0.04, PORT + 0.04, x + 0.016, y + 0.05, PORT + 0.1, { uv: 0.1, tint: 0xb87040 });
    b.cyl('bakelite', 0.01, [x - 0.02, y + 0.05, PORT + 0.1], [x + 0.02, y + 0.05, PORT + 0.1], { seg: 8, tint: 0x111111 });
    b.cyl('bakelite', 0.009, [x, y + 0.05, PORT + 0.1], [x, y + 0.09, PORT + 0.11], { seg: 8, tint: 0x111111 });
    // fuses under each switch
    b.box('porcelain', x - 0.025, sb.y0 + 0.03, PORT + 0.025, x + 0.025, sb.y0 + 0.07, PORT + 0.045, { tint: 0xe0dcd0 });
  }
  const v = B.volt;
  b.cyl('metal', v.r + 0.012, [v.x, v.y, PORT + 0.025], [v.x, v.y, PORT + 0.075], { seg: 28, tint: 0xb08a40 });
  b.quad('atlas', '+z', v.x, v.y, PORT + 0.0755, v.r * 2, v.r * 2, { rect: R('volt') });
  b.geo('metal', new THREE.TorusGeometry(v.r - 0.002, 0.008, 6, 30), { at: [v.x, v.y, PORT + 0.078], tint: 0xd0a850 });
  b.geo('glass', new THREE.CircleGeometry(v.r - 0.006, 28), { at: [v.x, v.y, PORT + 0.085], tint: 0xffffff });

  // ---- the porthole above: a brass rim, its dogs, the night outside
  const p = B.port;
  b.cyl('metal', p.rim, [p.x, p.y, PORT], [p.x, p.y, PORT + 0.012], { seg: 24, tint: 0xa88440 });
  b.geo('metal', new THREE.TorusGeometry(p.r + 0.012, 0.016, 6, 26), { at: [p.x, p.y, PORT + 0.02], tint: 0xc8a050 });
  b.quad('atlas', '+z', p.x, p.y, PORT + 0.013, p.r * 2 + 0.01, p.r * 2 + 0.01, { rect: R('porthole') });
  for (const a of [0.5, 2.6, 4.7]) {
    const x = p.x + Math.cos(a) * (p.rim - 0.015);
    const y = p.y + Math.sin(a) * (p.rim - 0.015);
    b.box('metal', x - 0.012, y - 0.012, PORT + 0.012, x + 0.012, y + 0.012, PORT + 0.04, { uv: 0.1, tint: BRASS });
  }
}

// ------------------------------------------------------------------------------------------ the aft wall

export function buildAftWall(b) {
  // the low steel cupboard to starboard of the door, its doors and handle
  const C = CUPBOARD;
  const steel = { uv: 0.4, tint: 0x6a7466 };
  b.box('paint', C.x0, 0.04, C.z0, C.x1, C.h, C.z1, { ...steel, skip: 'ny', grad: [0.6, 1] });
  b.box('paint', C.x0, 0, C.z0 + 0.02, C.x1 - 0.03, 0.04, C.z1 - 0.02, { uv: 0.3, tint: 0x1a1a18, skip: 'ny' });
  const mz = (C.z0 + C.z1) / 2;
  b.box('paint', C.x1 - 0.002, 0.08, C.z0 + 0.02, C.x1 + 0.006, C.h - 0.04, mz - 0.004, { ...steel, tint: 0x768070 });
  b.box('paint', C.x1 - 0.002, 0.08, mz + 0.004, C.x1 + 0.006, C.h - 0.04, C.z1 - 0.02, { ...steel, tint: 0x768070 });
  for (const s of [-1, 1]) b.box('metal', C.x1 + 0.006, C.h - 0.25, mz + s * 0.03 - 0.006, C.x1 + 0.022, C.h - 0.13, mz + s * 0.03 + 0.006, { uv: 0.1, tint: NICKEL });
  b.box('wood', C.x0, C.h, C.z0 - 0.01, C.x1 + 0.015, C.h + 0.02, C.z1 + 0.01, { uv: 0.4, tint: 0x5a3a24 });
  // the boxed EMERGENCY set on it: a steel case, the stencilled front, a carrying handle, a key and phones on its top
  const E = EMERGENCY;
  const ey0 = C.h + 0.02;
  const ex0 = E.x - E.d / 2;
  const ex1 = E.x + E.d / 2;
  b.box('crackle', ex0, ey0, E.z - E.w / 2, ex1, ey0 + E.h, E.z + E.w / 2, { uv: 0.3, tint: 0x6c706a, grad: [0.7, 1] });
  b.quad('atlas', '+x', ex1 + 0.0015, ey0 + E.h / 2, E.z, E.w - 0.02, E.h - 0.03, { rect: R('emergency') });
  b.box('metal', ex1 - 0.01, ey0 + E.h - 0.012, E.z - E.w / 2 - 0.005, ex1 + 0.004, ey0 + E.h + 0.004, E.z + E.w / 2 + 0.005, { uv: 0.1, tint: 0x8a8a84 });
  for (const s of [-1, 1]) b.cyl('metal', 0.006, [E.x - 0.02, ey0 + E.h, E.z + s * 0.12], [E.x - 0.02, ey0 + E.h + 0.05, E.z + s * 0.12], { seg: 6, tint: NICKEL });
  b.cyl('bakelite', 0.009, [E.x - 0.02, ey0 + E.h + 0.05, E.z - 0.12], [E.x - 0.02, ey0 + E.h + 0.05, E.z + 0.12], { seg: 8, tint: 0x111111 });
  b.box('wood', E.x + 0.01, ey0 + E.h, E.z + 0.04, E.x + 0.1, ey0 + E.h + 0.01, E.z + 0.12, { uv: 0.2, tint: 0x8a4a2c, skip: 'ny' });
  b.cyl('metal', 0.003, [E.x + 0.03, ey0 + E.h + 0.02, E.z + 0.08], [E.x + 0.09, ey0 + E.h + 0.012, E.z + 0.08], { seg: 4, tint: BRASS });
  b.cyl('bakelite', 0.009, [E.x + 0.025, ey0 + E.h + 0.012, E.z + 0.08], [E.x + 0.025, ey0 + E.h + 0.026, E.z + 0.08], { seg: 8, tint: 0x111111 });
  // a stencilled tag on the wall over it
  b.quad('atlas', '+x', AFT + 0.003, ey0 + E.h + 0.32, E.z, 0.24, 0.06, { rect: R('emergency'), tint: 0xffffff });

  // ---- the coat on its hook to port of the door, the cap on the next hook
  {
    const z = COAT.z;
    const y = COAT.y;
    b.cyl('metal', 0.006, [AFT, y + 0.03, z], [AFT + 0.06, y + 0.06, z], { seg: 6, tint: BRASS });
    b.cyl('metal', 0.006, [AFT, y + 0.03, z + 0.34], [AFT + 0.06, y + 0.06, z + 0.34], { seg: 6, tint: BRASS });
    // the body: a flattened cone hanging from the hook, wider at the hem, the collar turned up
    const navy = 0x1c2230;
    b.geo('cloth', new THREE.CylinderGeometry(0.12, 0.24, 0.95, 10, 4, true), { at: [AFT + 0.075, y - 0.5, z], scale: [0.32, 1, 1], tint: navy });
    b.geo('cloth', new THREE.CircleGeometry(0.24, 10).rotateX(Math.PI / 2), { at: [AFT + 0.075, y - 0.975, z], scale: [0.32, 1, 1], tint: 0x141822 });
    b.geo('cloth', new THREE.CylinderGeometry(0.07, 0.12, 0.08, 10, 1, true), { at: [AFT + 0.075, y + 0.0, z], scale: [0.4, 1, 1], tint: 0x161a26 });
    for (const s of [-1, 1]) b.geo('cloth', new THREE.CylinderGeometry(0.05, 0.065, 0.62, 7, 2, true), { at: [AFT + 0.09, y - 0.38, z + s * 0.17], rot: [s * 0.08, 0, 0], scale: [0.6, 1, 1], tint: 0x181e2a });
    // brass buttons down the front
    for (let i = 0; i < 4; i++) b.geo('metal', new THREE.SphereGeometry(0.009, 6, 4), { at: [AFT + 0.118 + i * 0.008, y - 0.2 - i * 0.14, z - 0.04], tint: BRASS });
    // the cap: crown, band, peak, badge
    const cz = z + 0.34;
    const cy = y - 0.02;
    const capM = new THREE.Matrix4().compose(new THREE.Vector3(AFT + 0.075, cy, cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -1.25)), new THREE.Vector3(1, 1, 1));
    b.geo('cloth', new THREE.CylinderGeometry(0.115, 0.095, 0.05, 14), { matrix: capM.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.035, 0)), tint: 0x1a2030 });
    b.geo('cloth', new THREE.CylinderGeometry(0.095, 0.095, 0.04, 14, 1, true), { matrix: capM, tint: 0x0e0e10 });
    b.geo('bakelite', new THREE.CylinderGeometry(0.1, 0.1, 0.006, 12, 1, false, -0.9, 1.8), { matrix: capM.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.02, 0.03)), tint: 0x080808 });
    b.geo('metal', new THREE.SphereGeometry(0.016, 6, 4), { matrix: capM.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(0, 0.03, 0.098), new THREE.Quaternion(), new THREE.Vector3(1, 0.8, 0.3))), tint: 0xd8b050 });
  }

  // ---- the fire extinguisher in its bracket by the port corner
  {
    const z = EXTINGUISHER.z;
    const y0 = 0.32;
    const x = AFT + 0.1;
    b.lathe('paint', [[0.001, 0], [0.07, 0.005], [0.085, 0.03], [0.085, 0.52], [0.07, 0.58], [0.03, 0.61], [0.025, 0.63]], { at: [x, y0, z], seg: 14, tint: 0xa8201a });
    b.cyl('metal', 0.035, [x, y0 + 0.63, z], [x, y0 + 0.67, z], { seg: 10, tint: BRASS });
    b.cyl('metal', 0.012, [x, y0 + 0.67, z], [x + 0.02, y0 + 0.7, z], { seg: 6, tint: BRASS });
    b.cyl('bakelite', 0.01, [x + 0.03, y0 + 0.64, z], [x + 0.09, y0 + 0.3, z + 0.04], { seg: 6, tint: 0x111111 });
    b.cyl('metal', 0.007, [x + 0.09, y0 + 0.3, z + 0.04], [x + 0.095, y0 + 0.24, z + 0.04], { seg: 6, r1: 0.004, tint: BRASS });
    b.box('metal', AFT, y0 + 0.2, z - 0.03, AFT + 0.02, y0 + 0.5, z + 0.03, { uv: 0.1, tint: 0x3a3a38 });
    b.geo('metal', new THREE.TorusGeometry(0.088, 0.008, 4, 16, Math.PI), { at: [x, y0 + 0.35, z], rot: [Math.PI / 2, 0, Math.PI / 2], tint: 0x3a3a38 });
    // its label band
    b.cyl('paint', 0.0865, [x, y0 + 0.3, z], [x, y0 + 0.38, z], { seg: 14, open: true, tint: 0xe8dcc0 });
  }
}

// ------------------------------------------------------------------------------------------ the corner locker

export function buildLocker(b) {
  const L = LOCKER;
  const steel = { uv: 0.4, tint: 0x6e766c };
  b.box('paint', L.x0, 0.05, L.z0, L.x1, L.h, L.z1, { ...steel, skip: 'ny', grad: [0.6, 1] });
  b.box('paint', L.x0 + 0.02, 0, L.z0 + 0.02, L.x1, 0.05, L.z1, { uv: 0.3, tint: 0x1a1a18, skip: 'ny' });
  const mz = (L.z0 + L.z1) / 2;
  b.box('paint', L.x0 - 0.008, 0.1, L.z0 + 0.02, L.x0, L.h - 0.05, mz - 0.004, { ...steel, tint: 0x7a8278 });
  b.box('paint', L.x0 - 0.008, 0.1, mz + 0.004, L.x0, L.h - 0.05, L.z1 - 0.02, { ...steel, tint: 0x7a8278 });
  for (const s of [-1, 1]) b.box('metal', L.x0 - 0.024, 0.62, mz + s * 0.035 - 0.006, L.x0 - 0.008, 0.78, mz + s * 0.035 + 0.006, { uv: 0.1, tint: NICKEL });
  // vent slots and a card holder
  for (let i = 0; i < 5; i++) b.box('paint', L.x0 - 0.009, L.h - 0.2 + i * 0.025, L.z0 + 0.1, L.x0 - 0.008, L.h - 0.19 + i * 0.025, mz - 0.1, { tint: 0x101010 });
  b.quad('atlas', '-x', L.x0 - 0.0095, L.h - 0.32, mz + 0.2, 0.08, 0.035, { rect: R('cream') });
  // on its top: two cartons of spare valves (one burst open) and a spare valve lying loose
  b.box('cloth', L.x0 + 0.08, L.h, L.z0 + 0.12, L.x0 + 0.34, L.h + 0.16, L.z0 + 0.36, { uv: 0.3, tint: 0xa88a5a, skip: 'ny' });
  b.box('cloth', L.x0 + 0.12, L.h, L.z0 + 0.42, L.x0 + 0.38, L.h + 0.12, L.z0 + 0.62, { uv: 0.3, tint: 0x9a7c4c, skip: 'ny' });
  b.quad('atlas', '-x', L.x0 + 0.079, L.h + 0.08, L.z0 + 0.24, 0.18, 0.06, { rect: R('cream') });
  b.lathe('glass', [[0.03, 0], [0.038, 0.08], [0.036, 0.16], [0.015, 0.2]], { at: [L.x0 + 0.24, L.h + 0.03, L.z1 - 0.2], rot: [0, 0, Math.PI / 2 - 0.1], seg: 10, tint: 0xe0d8c8 });
  b.cyl('bakelite', 0.032, [L.x0 + 0.24, L.h + 0.03, L.z1 - 0.2], [L.x0 + 0.28, L.h + 0.034, L.z1 - 0.2], { seg: 10, tint: 0x1a1210 });
}

// ------------------------------------------------------------------------------------------ the debris

/** The swivel chair on its side, papers on the floor, a fallen book. Returns the chair's floor box {min, max}. */
export function buildDebris(b, rng) {
  // ---- the chair, built upright in its own frame (seat facing +z) and then laid on its right side
  const lay = new THREE.Matrix4().compose(
    new THREE.Vector3(CHAIR.x, 0.23, CHAIR.z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, CHAIR.ry, Math.PI / 2, 'YXZ')),
    new THREE.Vector3(1, 1, 1),
  );
  const M = (x, y, z, rx = 0, ry = 0, rz = 0) => lay.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
  const iron = 0x2a2a28;
  // four cast legs on casters, the column
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const lx = Math.cos(a) * 0.29;
    const lz = Math.sin(a) * 0.29;
    const g = new THREE.CylinderGeometry(0.014, 0.02, 0.3, 6);
    const dir = new THREE.Vector3(lx, -0.08, lz).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    b.geo('metal', g, { matrix: lay.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(lx / 2, 0.1, lz / 2), q, new THREE.Vector3(1, 1, 1))), tint: iron });
    b.geo('bakelite', new THREE.SphereGeometry(0.024, 8, 6), { matrix: M(lx, 0.035, lz), tint: 0x111111 });
  }
  b.geo('metal', new THREE.CylinderGeometry(0.035, 0.05, 0.08, 10), { matrix: M(0, 0.13, 0), tint: iron });
  b.geo('metal', new THREE.CylinderGeometry(0.022, 0.022, 0.28, 8), { matrix: M(0, 0.3, 0), tint: 0x8a8a84 });
  // the seat: a wooden pan with a leather cushion
  b.geo('wood', new THREE.BoxGeometry(0.44, 0.04, 0.42), { matrix: M(0, 0.46, 0), tint: 0x7a4a30 });
  b.geo('cloth', new THREE.BoxGeometry(0.4, 0.045, 0.38), { matrix: M(0, 0.502, 0.005), tint: 0x5a1c16 });
  // the back: two bent irons and a curved backrest
  for (const s of [-1, 1]) {
    b.geo('metal', new THREE.BoxGeometry(0.02, 0.36, 0.012), { matrix: M(s * 0.15, 0.62, -0.215, -0.12), tint: iron });
  }
  b.geo('wood', new THREE.CylinderGeometry(0.42, 0.42, 0.2, 12, 1, true, -0.5, 1.0), { matrix: M(0, 0.74, 0.18, 0, Math.PI, 0), tint: 0x7a4a30, flip: false });
  b.geo('wood', new THREE.CylinderGeometry(0.415, 0.415, 0.2, 12, 1, true, -0.5, 1.0), { matrix: M(0, 0.74, 0.18, 0, Math.PI, 0), tint: 0x6a3e28, flip: true });
  // its floor box: the laid-down frame's corners
  const box = new THREE.Box3();
  for (const x of [-0.32, 0.32]) for (const y of [0, 0.86]) for (const z of [-0.3, 0.32]) box.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(lay));
  const chairBox = { min: [box.min.x, 0, box.min.z], max: [box.max.x, Math.min(box.max.y, 0.6), box.max.z] };

  // ---- papers on the floor: thrown off the desk, slid toward the low (bow / starboard) side
  const sheets = [
    [1.25, 0.32, 'paperA', 0.4],
    [1.05, 0.62, 'msgPad', -0.7],
    [1.42, -0.62, 'paperB', 1.2],
    [0.62, 0.05, 'paperA', 2.4],
    [0.4, 0.82, 'paperB', -0.3],
    [-0.5, 0.95, 'paperA', 0.9],
    [1.5, 0.78, 'paperB', 2.0],
    [-1.0, -0.4, 'paperB', -1.4],
  ];
  sheets.forEach(([x, z, n, spin], i) => {
    b.quad('atlas', '+y', x, 0.002 + i * 0.0006, z, 0.17, 0.215, { rect: R(n), spin: spin + (rng.next() - 0.5) * 0.2 });
  });
  // ---- the fallen book by the accumulators, lying open-backed at an angle
  {
    const bm = new THREE.Matrix4().compose(new THREE.Vector3(-0.95, 0.018, -1.12), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.7, 0)), new THREE.Vector3(1, 1, 1));
    b.geo('wood', new THREE.BoxGeometry(0.17, 0.035, 0.24), { matrix: bm, tint: 0x2a3a2a });
    b.geo('cloth', new THREE.BoxGeometry(0.165, 0.028, 0.232), { matrix: bm.clone().multiply(new THREE.Matrix4().makeTranslation(0.004, 0, 0)), tint: 0xe8e0c8 });
    const top = bm.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(0, 0.0181, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, -Math.PI / 2)), new THREE.Vector3(1, 1, 1)));
    b.geo('atlas', new THREE.PlaneGeometry(0.235, 0.165), { matrix: top, rect: R('bookCover') });
  }
  return chairBox;
}
