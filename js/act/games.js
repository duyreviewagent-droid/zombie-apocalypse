// ============================================================================================================
// js/act/games.js — [act] THE MINI GAMES: 14 vending machines (zLux) + the arcade cabinet, 56 pool, 57 darts.
//
// Where they are (added here with A.onBuild, merged into the map like everything else):
//   Maple Hollow — a converted-garage DEN in a back yard (found free at build time): a 7-ft pool table under a
//                  billiard lamp, a cue rack, a dartboard cabinet with a chalk scoreboard, the DEAD ZONE arcade cabinet.
//   Arroyo Seco  — Café Oasis: a pool table in the middle of the room, a dartboard on the side wall.
//   Blackwater   — the dining hall's vending machine takes zLux (the keypad on its right).
//
// How they play (ONE button: E / USE — the chooser picks the table, the board or the cabinet you point at):
//   POOL   E at the table: you take a cue. The aim line turns round the cue ball (it slows on every ball) — or point
//          with the mouse — E locks the shot; you walk round, bend over the cloth, bridge hand down, and the power bar
//          swings: E strikes. Real 2D ball physics (cushions, pockets, spin-free rolling). Pot all 15. Walk away to stop
//          — the balls stay where they lie.
//   DARTS  E at the oche: the dart up by your eye, the close-up of the board up top with your aim wobbling (more when
//          you're tired or hurt). Tap / click the close-up to pick what you aim at; E throws. 3 rounds of 3 darts.
//   ARCADE DEAD ZONE: a little shoot-the-dead game on the cabinet's screen (keys / on-screen buttons / drag).
//   VEND   tap a slot, pay, the coil turns, the can drops. Sometimes it sticks: bump the machine (loud).
// Everything is local (multiplayer-safe); the noise is real (ctx.noise).
// Exports for the other builders: arcadeGame(host, opt), vendGame(host, opt), dartScore(u, v), PLACED.
// ============================================================================================================
import * as THREE from 'three';
import { addTurn, clamp, lerp, damp, dampAngle, smooth } from '../soldier.js';
import { ITEMS } from '../loot.js';
import { icon, ITEM_ICON } from '../icons.js';

let A = null;
const PI = Math.PI, TAU = PI * 2;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V3(0, 1, 0);
export const PLACED = {};   // map id → [{ kind: 'pool' | 'darts' | 'arcade', x, z, yaw, y0, ... }]
const placedOf = kind => (PLACED[A.map] || []).filter(r => r.kind === kind);
// a frame on the ground: local (x, z) → world, the kit's convention (local x → (cos y, −sin y), local z → (sin y, cos y))
const frame = (x, z, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw); return (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c]; };
const yawTo = (dx, dz) => Math.atan2(dx, dz);
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// ============================================================================================================ TEXTURES
const TXC = {};
function cvTex(key, w, h, draw, rep = null) {
  if (TXC[key]) return TXC[key];
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); seed = 11 + w + h; draw(g, w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  t.userData.cv = cv; TXC[key] = t; return t;
}
const specks = (g, w, h, n, cols, a = 0.08, sz = 1.4) => { for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; g.globalAlpha = a * (0.4 + rnd()); g.fillRect(rnd() * w, rnd() * h, sz * (0.5 + rnd()), sz * (0.5 + rnd())); } g.globalAlpha = 1; };
const feltTex = () => cvTex('felt', 256, 256, (g, w, h) => { g.fillStyle = '#1c6a3b'; g.fillRect(0, 0, w, h); specks(g, w, h, 9000, ['#2a8a4e', '#0f4a28', '#237a45'], 0.22, 1.2); }, [5, 3]);
const woodTex = () => cvTex('mahog', 512, 128, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#5e2715'); gr.addColorStop(0.5, '#6d311a'); gr.addColorStop(1, '#4e1f10'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 46; i++) { g.strokeStyle = rnd() < 0.5 ? 'rgba(30,8,2,.35)' : 'rgba(150,70,35,.18)'; g.lineWidth = 0.6 + rnd() * 1.6; g.beginPath(); const y = rnd() * h; g.moveTo(0, y); for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x / 60 + i) * 3 + (rnd() - 0.5) * 2); g.stroke(); }
  g.fillStyle = 'rgba(255,220,180,.06)'; g.fillRect(0, h * 0.18, w, h * 0.12);
});
const oakTex = () => cvTex('oak', 256, 256, (g, w, h) => {
  g.fillStyle = '#9a6a3a'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 40; i++) { g.strokeStyle = rnd() < 0.5 ? 'rgba(60,30,10,.28)' : 'rgba(200,150,90,.18)'; g.lineWidth = 0.8 + rnd() * 1.5; g.beginPath(); const x = rnd() * w; g.moveTo(x, 0); for (let y = 0; y <= h; y += 24) g.lineTo(x + Math.sin(y / 40 + i) * 4, y); g.stroke(); }
});
// the dartboard: 20 at the top, singles black / cream, doubles and trebles red / green, wire, the number ring
const SECT = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const BR = { bull: 0.00635, obull: 0.0159, t0: 0.099, t1: 0.107, d0: 0.162, d1: 0.170, face: 0.225 };
const boardTex = () => cvTex('board', 512, 512, (g, w) => {
  const c = w / 2, k = c / BR.face;
  g.fillStyle = '#141414'; g.beginPath(); g.arc(c, c, c, 0, TAU); g.fill();
  const ring = (r0, r1, a0, a1, col) => { g.fillStyle = col; g.beginPath(); g.arc(c, c, r1 * k, a0, a1); g.arc(c, c, r0 * k, a1, a0, true); g.closePath(); g.fill(); };
  for (let i = 0; i < 20; i++) {
    const a0 = -PI / 2 + (i - 0.5) * TAU / 20, a1 = a0 + TAU / 20, even = i % 2 === 0;
    ring(BR.obull, BR.d1, a0, a1, even ? '#1a1a1a' : '#efdcb4');
    ring(BR.t0, BR.t1, a0, a1, even ? '#c41c2c' : '#167a3e'); ring(BR.d0, BR.d1, a0, a1, even ? '#c41c2c' : '#167a3e');
  }
  specks(g, w, w, 5000, ['#000', '#fff'], 0.05, 1.5);   // (sisal fibres)
  g.strokeStyle = 'rgba(210,214,220,.85)'; g.lineWidth = 1.3;
  for (const r of [BR.obull, BR.t0, BR.t1, BR.d0, BR.d1]) { g.beginPath(); g.arc(c, c, r * k, 0, TAU); g.stroke(); }
  for (let i = 0; i < 20; i++) { const a = -PI / 2 + (i - 0.5) * TAU / 20; g.beginPath(); g.moveTo(c + Math.cos(a) * BR.obull * k, c + Math.sin(a) * BR.obull * k); g.lineTo(c + Math.cos(a) * BR.d1 * k, c + Math.sin(a) * BR.d1 * k); g.stroke(); }
  g.fillStyle = '#167a3e'; g.beginPath(); g.arc(c, c, BR.obull * k, 0, TAU); g.fill();
  g.fillStyle = '#c41c2c'; g.beginPath(); g.arc(c, c, BR.bull * k, 0, TAU); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(200,204,210,.9)'; g.lineWidth = 2.5; g.beginPath(); g.arc(c, c, 0.19 * k + 14, 0, TAU); g.stroke();
  g.fillStyle = '#f2f2ee'; g.font = 'bold 30px Oswald, Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 20; i++) { const a = -PI / 2 + i * TAU / 20, r = 0.1975 * k; g.save(); g.translate(c + Math.cos(a) * r, c + Math.sin(a) * r); g.rotate(a + PI / 2); if (a > 0 && a < PI) g.rotate(PI); g.fillText(String(SECT[i]), 0, 1); g.restore(); }
});
const chalkTex = () => cvTex('chalk', 128, 256, (g, w, h) => {
  g.fillStyle = '#1d2a22'; g.fillRect(0, 0, w, h); specks(g, w, h, 900, ['#cfd8cf'], 0.06, 2.5);
  g.strokeStyle = 'rgba(235,240,230,.75)'; g.lineWidth = 2; g.beginPath(); g.moveTo(w / 2, 34); g.lineTo(w / 2, h - 10); g.moveTo(8, 34); g.lineTo(w - 8, 34); g.stroke();
  g.fillStyle = 'rgba(240,244,236,.85)'; g.font = '17px "Comic Sans MS", Chalkboard, cursive'; g.textAlign = 'center'; g.fillText('HOME', w * 0.27, 24); g.fillText('AWAY', w * 0.73, 24);
  g.font = '15px "Comic Sans MS", Chalkboard, cursive'; let a = 301, b = 301; for (let i = 0; i < 6; i++) { a -= 20 + Math.floor(rnd() * 60); b -= 15 + Math.floor(rnd() * 60); g.fillText(a, w * 0.27, 56 + i * 26); g.fillText(b, w * 0.73, 56 + i * 26); }
});
// the pool balls: one 4×4 atlas, each cell an equirectangular wrap (number circles front and back, stripes round the middle)
const BALLC = ['#f5f1e6', '#f2be12', '#1c3f9e', '#c6221e', '#4c2a7c', '#e8661c', '#11703a', '#7c1c1c', '#121212'];
const ballAtlas = () => cvTex('balls', 1024, 512, (g) => {
  for (let n = 0; n < 16; n++) {
    const cx = (n % 4) * 256, cy = Math.floor(n / 4) * 128, col = BALLC[n <= 8 ? n : n - 8];
    g.save(); g.beginPath(); g.rect(cx, cy, 256, 128); g.clip();
    g.fillStyle = n === 0 ? BALLC[0] : n > 8 ? '#f5f1e6' : col; g.fillRect(cx, cy, 256, 128);
    if (n > 8) { g.fillStyle = col; g.fillRect(cx, cy + 34, 256, 60); }
    if (n > 0) for (const ux of [64, 192]) {
      g.fillStyle = '#f7f3ea'; g.beginPath(); g.arc(cx + ux, cy + 64, 19, 0, TAU); g.fill();
      g.fillStyle = '#111'; g.font = 'bold 22px Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), cx + ux, cy + 65);
      if (n === 6 || n === 9) { g.fillRect(cx + ux - 6, cy + 76, 12, 2); }
    }
    if (n === 0) { g.fillStyle = '#c42222'; g.beginPath(); g.arc(cx + 64, cy + 64, 4, 0, TAU); g.fill(); }
    g.restore();
  }
});
// the arcade cabinet's side art, marquee and screen (the screen redraws itself while you're near: attract mode)
const sideTex = () => cvTex('arcSide', 256, 512, (g, w, h) => {
  g.fillStyle = '#0d0d10'; g.fillRect(0, 0, w, h);
  const gr = g.createLinearGradient(0, h, w, 0); gr.addColorStop(0, '#2b0d3a'); gr.addColorStop(1, '#06231a'); g.fillStyle = gr; g.globalAlpha = 0.9; g.fillRect(0, 0, w, h); g.globalAlpha = 1;
  g.strokeStyle = '#7dff5a'; g.lineWidth = 6; g.shadowColor = '#7dff5a'; g.shadowBlur = 12;
  g.beginPath(); g.moveTo(20, h * 0.92); g.bezierCurveTo(w * 0.2, h * 0.6, w * 0.9, h * 0.75, w * 0.8, h * 0.35); g.stroke();
  g.strokeStyle = '#ff3b6b'; g.shadowColor = '#ff3b6b'; g.beginPath(); g.moveTo(10, h * 0.7); g.bezierCurveTo(w * 0.5, h * 0.55, w * 0.3, h * 0.3, w * 0.95, h * 0.12); g.stroke();
  // a zombie hand reaching up out of the ground
  g.shadowBlur = 0; g.fillStyle = '#5fbf4a';
  g.beginPath(); g.moveTo(w * 0.36, h); g.lineTo(w * 0.42, h * 0.74); g.lineTo(w * 0.36, h * 0.62); g.lineTo(w * 0.41, h * 0.6); g.lineTo(w * 0.46, h * 0.69); g.lineTo(w * 0.47, h * 0.55); g.lineTo(w * 0.51, h * 0.55); g.lineTo(w * 0.52, h * 0.68); g.lineTo(w * 0.56, h * 0.56); g.lineTo(w * 0.6, h * 0.58); g.lineTo(w * 0.58, h * 0.72); g.lineTo(w * 0.62, h * 0.65); g.lineTo(w * 0.65, h * 0.68); g.lineTo(w * 0.58, h * 0.8); g.lineTo(w * 0.6, h); g.closePath(); g.fill();
  g.save(); g.translate(w * 0.5, h * 0.22); g.rotate(-0.25); g.font = 'bold 54px Impact, "Bebas Neue", sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ffe14a'; g.strokeStyle = '#a01818'; g.lineWidth = 5; g.strokeText('DEAD', 0, 0); g.fillText('DEAD', 0, 0); g.strokeText('ZONE', 8, 50); g.fillText('ZONE', 8, 50); g.restore();
});
const marqTex = () => cvTex('arcMarq', 512, 128, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#2a0610'); gr.addColorStop(1, '#0b1a10'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.font = 'bold 84px Impact, "Bebas Neue", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = '#ff2a2a'; g.shadowBlur = 18; g.fillStyle = '#ffe14a'; g.fillText('DEAD ZONE', w / 2, h / 2 + 4); g.shadowBlur = 0;
  g.lineWidth = 3; g.strokeStyle = '#7a1010'; g.strokeText('DEAD ZONE', w / 2, h / 2 + 4);
  g.fillStyle = '#7dff5a'; for (const x of [26, w - 26]) { g.beginPath(); g.arc(x, h / 2, 10, 0, TAU); g.fill(); }
});
const screenTex = () => cvTex('arcScreen', 256, 192, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); });
const signTex = () => cvTex('denSign', 256, 96, (g, w, h) => {
  g.fillStyle = '#120d08'; g.fillRect(0, 0, w, h);
  g.font = 'bold 56px "Bebas Neue", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = '#ff4a8a'; g.shadowBlur = 16; g.fillStyle = '#ffd0e4'; g.fillText('GAME ROOM', w / 2, h / 2 + 3);
});
const posterTex = () => cvTex('denPoster', 192, 256, (g, w, h) => {
  g.fillStyle = '#0c2a4a'; g.fillRect(0, 0, w, h); g.fillStyle = '#f0c030'; g.fillRect(10, 10, w - 20, h - 20); g.fillStyle = '#0c2a4a'; g.fillRect(16, 16, w - 32, h - 32);
  g.fillStyle = '#f5f1e6'; g.font = 'bold 30px "Bebas Neue", Impact, sans-serif'; g.textAlign = 'center'; g.fillText('MAPLE HOLLOW', w / 2, 54); g.fillText('8-BALL LEAGUE', w / 2, 86);
  for (let i = 0; i < 3; i++) { g.fillStyle = BALLC[[1, 8, 3][i]]; g.beginPath(); g.arc(w / 2 + (i - 1) * 44, 150, 18, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(w / 2 + (i - 1) * 44, 150, 8, 0, TAU); g.fill(); }
  g.fillStyle = '#f0c030'; g.font = '18px Oswald, sans-serif'; g.fillText('THURSDAYS · 7PM', w / 2, 212);
});

// ============================================================================================================ MATERIALS
let MT = null;
function mats() {
  if (MT) return MT;
  const std = o => new THREE.MeshStandardMaterial({ roughness: 0.8, ...o });
  const ballMat = std({ map: ballAtlas(), roughness: 0.16 });
  // each instance reads its own cell of the atlas (aCell) — 16 balls, one draw call
  ballMat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCell;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = (vMapUv + aCell) * 0.25;\n#endif');
  };
  ballMat.customProgramCacheKey = () => 'act-pool-balls';
  const marq = marqTex();
  MT = {
    felt: std({ map: feltTex(), roughness: 0.97 }),
    wood: std({ map: woodTex(), roughness: 0.38 }),
    woodDark: std({ color: 0x2a120a, roughness: 0.5 }),
    oak: std({ map: oakTex(), roughness: 0.6 }),
    pocket: std({ color: 0x060606, roughness: 0.95 }),
    leather: std({ color: 0x2e1c10, roughness: 0.65 }),
    pearl: std({ color: 0xf4efe2, roughness: 0.25, emissive: 0x1a1812 }),
    chrome: std({ color: 0xd6dbe0, metalness: 0.9, roughness: 0.22 }),
    brass: std({ color: 0xc9a04a, metalness: 0.85, roughness: 0.3 }),
    board: std({ map: boardTex(), roughness: 0.9 }),
    rim: std({ color: 0x141414, roughness: 0.7, metalness: 0.2 }),
    chalk: std({ map: chalkTex(), roughness: 0.95 }),
    shade: std({ color: 0x114a2c, roughness: 0.35, metalness: 0.35 }),
    glow: new THREE.MeshBasicMaterial({ color: 0xfff0c8 }),
    cueTip: std({ color: 0x2f5fa8, roughness: 0.9 }),
    ball: ballMat,
    arcBody: std({ color: 0x111114, roughness: 0.45 }),
    arcSide: std({ map: sideTex(), roughness: 0.5 }),
    marquee: std({ map: marq, emissive: 0xffffff, emissiveMap: marq, emissiveIntensity: 0.95, roughness: 0.4 }),
    screen: new THREE.MeshBasicMaterial({ map: screenTex(), toneMapped: false }),
    bezel: std({ color: 0x040404, roughness: 0.25 }),
    panel: std({ color: 0x1b1b22, roughness: 0.35, metalness: 0.3 }),
    btnRed: std({ color: 0xd81e1e, roughness: 0.3, emissive: 0x3a0000 }),
    btnYel: std({ color: 0xf0c020, roughness: 0.3, emissive: 0x302000 }),
    coin: std({ color: 0x3a0000, emissive: 0xff3a20, emissiveIntensity: 0.9 }),
    sign: std({ map: signTex(), emissive: 0xffffff, emissiveMap: signTex(), emissiveIntensity: 0.9, roughness: 0.5 }),
    poster: std({ map: posterTex(), roughness: 0.7 }),
    aim: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }),
    aim2: new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }),
    dart: std({ vertexColors: true, roughness: 0.35, metalness: 0.5, side: THREE.DoubleSide }),
  };
  return MT;
}

// ============================================================================================================ GEOMETRY (shared)
let GC = null;
function geos() {
  if (GC) return GC;
  const leg = H => new THREE.LatheGeometry([[0, 0], [0.075, 0], [0.075, 0.05], [0.058, 0.08], [0.06, 0.16], [0.072, 0.26], [0.052, 0.36], [0.046, H - 0.08], [0.066, H - 0.05], [0.066, H], [0, H]].map(([r, y]) => new THREE.Vector2(r, y)), 14);
  // the arcade cabinet's side profile (z forward, y up), extruded 2 cm
  const sh = new THREE.Shape(); [[-0.37, 0], [0.3, 0], [0.3, 0.84], [0.42, 0.93], [0.42, 0.99], [0.2, 1.04], [0.1, 1.56], [0.22, 1.6], [0.22, 1.82], [-0.37, 1.82]].forEach(([z, y], i) => i ? sh.lineTo(z, y) : sh.moveTo(z, y));
  const side = new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: false });
  { const uv = side.attributes.uv, p = side.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + 0.37) / 0.79, p.getY(i) / 1.82); }
  side.rotateY(-PI / 2);   // (shape x = local z forward, extrusion along local −x: 0 .. −0.02)
  const sideR = side.clone(); { const uv = sideR.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); }   // (the right one's art reads the right way round too)
  // a dart: steel point, tungsten barrel, nylon shaft, two crossed flights — one mesh (vertex colours)
  const parts = [];
  const add = (g, col) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, c = new Float32Array(n * 3), cc = new THREE.Color(col); for (let i = 0; i < n; i++) c.set([cc.r, cc.g, cc.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); parts.push(g); };
  add(new THREE.ConeGeometry(0.0016, 0.032, 6).rotateX(PI / 2).translate(0, 0, -0.016), 0xd8dde2);   // (tip at z=0, pointing +z)
  add(new THREE.CylinderGeometry(0.0034, 0.0036, 0.048, 8).rotateX(PI / 2).translate(0, 0, -0.056), 0x9aa0a8);
  add(new THREE.CylinderGeometry(0.0022, 0.0022, 0.036, 6).rotateX(PI / 2).translate(0, 0, -0.098), 0x161616);
  for (const r of [0, PI / 2]) add(new THREE.PlaneGeometry(0.03, 0.036).rotateY(PI / 2).rotateZ(r).translate(0, 0, -0.118), 0xd02020);
  const dart = mergeGeos(parts);
  GC = { leg: leg(0.52), side, sideR, dart, ball: new THREE.SphereGeometry(PT.r, 22, 14), cue: new THREE.CylinderGeometry(0.0062, 0.0145, 1.45, 10, 1).translate(0, -0.725, 0),
    cueTip: new THREE.CylinderGeometry(0.0062, 0.0062, 0.012, 10).translate(0, -0.006, 0), ring: new THREE.RingGeometry(PT.r * 0.82, PT.r, 24).rotateX(-PI / 2),
    disc: new THREE.CircleGeometry(BR.face, 64), rimG: new THREE.CylinderGeometry(BR.face + 0.012, BR.face + 0.012, 0.04, 48, 1, true).rotateX(PI / 2), box: new THREE.BoxGeometry(1, 1, 1), plane: new THREE.PlaneGeometry(1, 1) };
  return GC;
}
function mergeGeos(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const out = new THREE.BufferGeometry(), keys = ['position', 'normal', 'uv', 'color'];
  for (const k of keys) { const sz = list[0].attributes[k].itemSize, a = new Float32Array(n * sz); let o = 0; for (const g of list) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(a, sz)); }
  out.computeBoundingSphere(); return out;
}

// ============================================================================================================ SOUND
// real recordings through A.sound (r/... clips), and for the machines (the arcade's chip, a vending motor) the
// little synthesized bleeps a real cabinet makes, on the game's own sound bus.
let NB = null;
function au() { const r = A && A.SND && A.SND.raw && A.SND.raw(); if (!r) return null; if (!NB) { const n = r.ctx.sampleRate; NB = r.ctx.createBuffer(1, n, n); const d = NB.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; } return r; }
function blip(f, dur, { type = 'square', gain = 0.06, to = null, delay = 0, pos = null } = {}) {
  const r = au(); if (!r) return; const t = r.ctx.currentTime + 0.005 + delay, g = gain * near(pos);
  if (g < 0.003) return;
  const o = r.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const e = r.ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.004); e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(e).connect(r.out); o.start(t); o.stop(t + dur + 0.02);
}
function hiss(f, q, dur, gain, { type = 'bandpass', delay = 0, pos = null } = {}) {
  const r = au(); if (!r) return; const t = r.ctx.currentTime + 0.005 + delay, g = gain * near(pos);
  if (g < 0.003) return;
  const s = r.ctx.createBufferSource(); s.buffer = NB; const fl = r.ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const e = r.ctx.createGain(); e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl).connect(e).connect(r.out); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}
// (distance falloff for the synthesized ones: the files go through a panner)
function near(pos) { if (!pos) return 1; const S = A.P && A.P.s; if (!S) return 1; const d = Math.hypot(S.pos.x - pos.x, S.pos.z - pos.z); return clamp(2.2 / Math.max(2.2, d), 0, 1); }
// two pool balls meeting: the bright 'tock' of phenolic resin
const ballClick = (pos, k) => { hiss(3600, 3.5, 0.03, 0.5 * k, { pos }); blip(2400 + Math.random() * 500, 0.035, { type: 'sine', gain: 0.22 * k, pos }); };
const railThud = (pos, k) => { blip(150, 0.08, { type: 'sine', gain: 0.35 * k, pos }); hiss(700, 0.8, 0.05, 0.18 * k, { pos }); };

// ============================================================================================================ HUD (the game's own little panel)
let HUD = null;
function hud() {
  if (HUD) return HUD;
  const st = document.createElement('style'); st.id = 'gmCss';
  st.textContent = `
#gmHud { position: fixed; left: 50%; top: calc(env(safe-area-inset-top) + 92px); transform: translateX(-50%); z-index: 8; display: none; flex-direction: column; align-items: center; gap: 4px; max-width: calc(100vw - 24px); padding: 8px 12px 9px; box-sizing: border-box; background: rgba(10,10,9,.66); border: 1px solid rgba(255,210,122,.42); border-radius: 8px; font-family: Oswald, system-ui, sans-serif; color: #f1e6cf; text-align: center; pointer-events: none; }
#gmHud.on { display: flex; }
#gmHud .t { font-family: 'Bebas Neue', Oswald, sans-serif; font-size: 22px; letter-spacing: .05em; color: #ffd27a; line-height: 1; overflow-wrap: anywhere; }
#gmHud .s { font-size: 13px; opacity: .85; line-height: 1.25; overflow-wrap: anywhere; max-width: 340px; }
#gmHud .bar { display: none; width: min(240px, 60vw); height: 12px; border-radius: 6px; background: rgba(255,255,255,.12); overflow: hidden; border: 1px solid rgba(255,255,255,.2); }
#gmHud .bar.on { display: block; } #gmHud .bar i { display: block; height: 100%; width: 0; background: linear-gradient(90deg, #7fe07a, #ffd24a 60%, #ff5a3a); }
#gmHud canvas { display: none; width: min(190px, 30vh); height: min(190px, 30vh); border-radius: 50%; pointer-events: auto; touch-action: none; cursor: crosshair; box-shadow: 0 4px 18px rgba(0,0,0,.6); }
#gmHud canvas.on { display: block; }
@media (max-height: 500px) { #gmHud { top: calc(env(safe-area-inset-top) + 50px); padding: 5px 9px 6px; } #gmHud .t { font-size: 18px; } #gmHud .s { font-size: 12px; } }
`;
  document.head.appendChild(st);
  const el = document.createElement('div'); el.id = 'gmHud';
  el.innerHTML = '<div class="t"></div><div class="s"></div><div class="bar"><i></i></div><canvas width="380" height="380"></canvas>';
  document.body.appendChild(el);
  HUD = { el, t: el.querySelector('.t'), s: el.querySelector('.s'), bar: el.querySelector('.bar'), fill: el.querySelector('.bar i'), cv: el.querySelector('canvas'), owner: null };
  return HUD;
}
function hudSet(owner, title, sub, power = null, board = false) {
  const H = hud(); H.owner = owner; H.el.classList.add('on');
  if (H._t !== title) { H.t.textContent = title; H._t = title; }
  if (H._s !== sub) { H.s.textContent = sub; H._s = sub; }
  H.bar.classList.toggle('on', power != null); if (power != null) H.fill.style.width = (clamp(power, 0, 1) * 100).toFixed(1) + '%';
  H.cv.classList.toggle('on', !!board);
}
function hudOff(owner) { if (!HUD || (owner && HUD.owner !== owner)) return; HUD.el.classList.remove('on'); HUD.owner = null; HUD.cv.onpointerdown = null; }

// ============================================================================================================ BUILDING THE THINGS
// K.xadd in a local frame: X(geo, mat, lx, ly, lz, ry, sx, sy, sz, rx, rz)
function framer(K, x, y0, z, yaw) {
  const base = new THREE.Matrix4().compose(V3(x, y0, z), new THREE.Quaternion().setFromAxisAngle(UP, yaw), V3(1, 1, 1));
  return (geo, mat, lx, ly, lz, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0, sh = true) => K.xadd(geo, mat, base.clone().multiply(K.mat4(lx, ly, lz, ry, sx, sy, sz, rx, rz)), sh);
}
// ---- the pool table: a 7-ft bar table (play area 1.98 × 0.99 m, cloth 0.79 m up), mahogany rails, pearl diamonds,
// leather pockets, turned legs, a billiard lamp over it
const PT = { L: 1.98, W: 0.99, H: 0.79, r: 0.0286, cw: 0.05, rw: 0.11 };
PT.OX = PT.L / 2 + PT.cw + PT.rw; PT.OZ = PT.W / 2 + PT.cw + PT.rw;
const POCKETS = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => [sx * (PT.L / 2 + 0.016), sz * (PT.W / 2 + 0.016), 0.066, true]).concat([[0, -(PT.W / 2 + 0.03), 0.056, false], [0, PT.W / 2 + 0.03, 0.056, false]]);
function buildPool(K, p) {
  const M = mats(), G = geos(), X = framer(K, p.x, p.y0, p.z, p.yaw), B = K.GEO.ubox, C = K.GEO.ucyl, { L, W, H, cw, rw, OX, OZ } = PT;
  X(B, M.felt, 0, H - 0.02, 0, 0, L + 2 * cw, 0.04, W + 2 * cw);
  // cushions (felt over rubber), cut back at the pockets
  for (const sz of [-1, 1]) for (const [a, b] of [[-L / 2 + 0.07, -0.062], [0.062, L / 2 - 0.07]]) X(B, M.felt, (a + b) / 2, H + 0.02, sz * (W / 2 + cw / 2), 0, b - a, 0.04, cw);
  for (const sx of [-1, 1]) X(B, M.felt, sx * (L / 2 + cw / 2), H + 0.02, 0, 0, cw, 0.04, W - 0.14);
  // the rails, the apron, the legs
  for (const sz of [-1, 1]) X(B, M.wood, 0, H, sz * (W / 2 + cw + rw / 2), 0, 2 * OX, 0.09, rw);
  for (const sx of [-1, 1]) X(B, M.wood, sx * (L / 2 + cw + rw / 2), H, 0, 0, rw, 0.09, 2 * OZ - 2 * rw);
  X(B, M.wood, 0, H - 0.165, 0, 0, 2 * OX - 0.05, 0.24, 2 * OZ - 0.05);
  X(B, M.woodDark, 0, H - 0.29, 0, 0, 2 * OX - 0.12, 0.02, 2 * OZ - 0.12);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) X(G.leg, M.wood, sx * (OX - 0.2), 0, sz * (OZ - 0.17));
  // the ball return at the foot end
  X(B, M.woodDark, OX - 0.06, H - 0.24, 0, 0, 0.08, 0.06, 0.3);
  // pockets: leather cups through the rail, a black hole into the net
  for (const [px, pz, pr] of POCKETS) { X(C, M.leather, px, H - 0.04, pz, 0, 2 * pr + 0.034, 0.17, 2 * pr + 0.034); X(C, M.pocket, px, H - 0.03, pz, 0, 2 * pr, 0.157, 2 * pr); }
  // pearl diamonds on the rails
  for (const k of [-3, -2, -1, 1, 2, 3]) for (const sz of [-1, 1]) X(B, M.pearl, k * L / 8, H + 0.046, sz * (W / 2 + cw + rw / 2), 0, 0.022, 0.004, 0.012, 0, 0, false);
  for (const k of [-1, 0, 1]) for (const sx of [-1, 1]) X(B, M.pearl, sx * (L / 2 + cw + rw / 2), H + 0.046, k * W / 4, PI / 2, 0.022, 0.004, 0.012, 0, 0, false);
  // the billiard lamp: a long green shade on two chains, warm glass under it
  const ly = Math.min(H + 1.0, (p.ceil || 2.6) - 0.6);
  X(B, M.shade, 0, ly + 0.07, 0, 0, 1.2, 0.03, 0.34); for (const sz of [-1, 1]) X(B, M.shade, 0, ly + 0.02, sz * 0.175, 0, 1.2, 0.1, 0.02, sz * 0.35); for (const sx of [-1, 1]) X(B, M.shade, sx * 0.6, ly + 0.03, 0, 0, 0.02, 0.09, 0.34);
  X(B, M.brass, 0, ly + 0.095, 0, 0, 1.24, 0.02, 0.06);
  X(G.plane, M.glow, 0, ly - 0.005, 0, 0, 1.16, 0.3, 1, PI / 2, 0, false);
  for (const sx of [-1, 1]) X(B, M.chrome, sx * 0.42, (ly + 0.1 + (p.ceil || 2.6)) / 2, 0, 0, 0.012, (p.ceil || 2.6) - ly - 0.1, 0.012, 0, 0, false);
  const F = frame(p.x, p.z, p.yaw);
  K.light(p.x, p.y0 + ly - 0.05, p.z, 0xffe4b8, 2.4, 4.5);
  K.solid(p.x, p.z, OX, OZ, p.yaw, p.y0 + H + 0.045, 'wood', p.y0);
  // the balls (instanced) and the table's own group (aim line, the balls) at the table's origin
  const g = new THREE.Group(); g.position.set(p.x, p.y0, p.z); g.rotation.y = p.yaw; K.level.add(g);
  const bg = G.ball.clone(), cell = new Float32Array(32);
  const im = new THREE.InstancedMesh(bg, M.ball, 16); im.castShadow = true; im.receiveShadow = false; im.frustumCulled = false; g.add(im);
  const rec = { kind: 'pool', x: p.x, z: p.z, yaw: p.yaw, y0: p.y0, H, F, g, im, cell, ceil: p.ceil || 2.6, T: null, name: p.name || 'the pool table' };
  rec.T = newRack(rec); bg.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2)); drawBalls(rec, 0);
  if (K.W.furnRec) K.W.furnRec('pooltable', p.x, p.z, H, p.yaw, { floorY: p.y0, act: 'games' });
  return rec;
}
function buildCueRack(K, x, z, yaw, y0) {
  const M = mats(), G = geos(), X = framer(K, x, y0, z, yaw), B = K.GEO.ubox;
  X(B, M.wood, 0, 1.25, 0.02, 0, 0.56, 0.9, 0.03);
  X(B, M.wood, 0, 0.78, 0.07, 0, 0.56, 0.04, 0.1); X(B, M.wood, 0, 1.62, 0.06, 0, 0.56, 0.05, 0.08);
  for (let i = 0; i < 4; i++) { const lx = -0.2 + i * 0.13; X(G.cue, M.oak, lx, 0.78 + 1.45, 0.075, 0, 1, 1, 1, 0, (i - 1.5) * 0.012); X(G.cueTip, M.cueTip, lx, 0.78 + 1.45 + 0.012, 0.075); }
  // the triangle rack hanging on a peg, two cubes of blue chalk on the shelf
  for (let k = 0; k < 3; k++) { const a = k * TAU / 3; X(B, M.wood, 0.36 + Math.sin(a) * 0.07, 1.36 + Math.cos(a) * 0.07, 0.04, 0, 0.21, 0.025, 0.02, 0, -a + PI / 2); }
  for (const lx of [-0.1, 0.05]) X(B, M.cueTip, lx, 0.815, 0.08, 0.3, 0.022, 0.022, 0.022);
}
// ---- the dartboard: a cabinet on the wall (oak doors open, chalk scoreboards inside), the board itself, the oche
// p.yaw: the way the board FACES (out of the wall); p.x, p.z: the wall face
function buildDarts(K, p) {
  const M = mats(), G = geos(), X = framer(K, p.x, p.y0, p.z, p.yaw), B = K.GEO.ubox, cy = 1.73;
  X(B, M.oak, 0, cy, 0.04, 0, 0.66, 0.7, 0.08);
  X(B, M.woodDark, 0, cy, 0.081, 0, 0.62, 0.66, 0.004, 0, 0, false);
  for (const sx of [-1, 1]) { X(B, M.oak, sx * 0.51, cy, 0.012, 0, 0.36, 0.7, 0.024); X(G.plane, M.chalk, sx * 0.51, cy, 0.0245, 0, 0.32, 0.64, 1, 0, 0, false); }
  X(B, M.brass, 0, 0.004, 2.37, 0, 0.62, 0.008, 0.045, 0, 0, false);   // the oche: a brass strip at 2.37 m
  // the board: its own mesh (it glows when you point at it), a black ring round it
  const g = new THREE.Group(); const [gx, gz] = frame(p.x, p.z, p.yaw)(0, 0); g.position.set(gx, p.y0, gz); g.rotation.y = p.yaw; K.level.add(g);
  const face = new THREE.Mesh(G.disc, M.board); face.position.set(0, cy, 0.122); face.receiveShadow = true; g.add(face);
  const rim = new THREE.Mesh(G.rimG, M.rim); rim.position.set(0, cy, 0.102); g.add(rim);
  const back = new THREE.Mesh(new THREE.CircleGeometry(BR.face + 0.012, 32), M.rim); back.position.set(0, cy, 0.083); g.add(back);
  K.solid(...frame(p.x, p.z, p.yaw)(0, 0.06), 0.36, 0.07, p.yaw, p.y0 + cy + 0.36, 'wood', p.y0 + cy - 0.36);
  const F = frame(p.x, p.z, p.yaw), [bx, bz] = F(0, 0.122), [ox, oz] = F(0, 2.37 + 0.12);
  const rec = { kind: 'darts', x: bx, z: bz, yaw: p.yaw, y0: p.y0, cy, F, g, face, ox, oz, name: p.name || 'the dartboard' };
  if (K.W.furnRec) K.W.furnRec('dartboard', ox, oz, 0, p.yaw, { floorY: p.y0, act: 'games' });
  return rec;
}
// ---- the DEAD ZONE upright: side art, a lit marquee, the tube behind its bezel, a stick and two buttons, the coin door
// p.yaw: the way the screen faces (toward the player)
function buildArcade(K, p) {
  const M = mats(), G = geos(), X = framer(K, p.x, p.y0, p.z, p.yaw), B = K.GEO.ubox, C = K.GEO.ucyl;
  for (const sx of [-1, 1]) X(sx > 0 ? G.sideR : G.side, M.arcSide, sx * 0.33 + (sx > 0 ? 0.02 : 0), 0, 0);
  X(B, M.arcBody, 0, 0.42, 0.29, 0, 0.62, 0.84, 0.02);   // front
  X(B, M.arcBody, 0, 0.91, -0.07, 0, 0.62, 1.82, 0.02, 0, 0, true);
  X(B, M.arcBody, 0, 0.91, -0.36, 0, 0.62, 1.82, 0.02);   // back
  X(B, M.arcBody, 0, 1.81, -0.075, 0, 0.62, 0.02, 0.6);   // top
  X(B, M.panel, 0, 0.955, 0.33, 0, 0.62, 0.05, 0.2, 0, 0, true);   // control panel (tilted a touch)
  X(C, M.chrome, -0.14, 1.02, 0.33, 0, 0.012, 0.09, 0.012); X(K.GEO.sphere || new THREE.SphereGeometry(0.5, 12, 10), M.btnRed, -0.14, 1.075, 0.33, 0, 0.042, 0.042, 0.042);
  for (const [lx, m] of [[0.06, M.btnRed], [0.15, M.btnYel]]) X(C, m, lx, 0.985, 0.34, 0, 0.036, 0.02, 0.036);
  X(B, M.bezel, 0, 1.3, 0.15, 0, 0.6, 0.5, 0.02, -0.21);   // the bezel round the tube
  // coin door: two lit slots
  X(B, M.panel, 0, 0.58, 0.302, 0, 0.26, 0.3, 0.01); for (const lx of [-0.05, 0.05]) X(B, M.coin, lx, 0.62, 0.309, 0, 0.022, 0.05, 0.006, 0, 0, false);
  K.solid(p.x, p.z, 0.34, 0.38, p.yaw, p.y0 + 1.82, 'wood', p.y0);
  // the screen and the marquee move (light up, switch off): their own meshes
  const g = new THREE.Group(); g.position.set(p.x, p.y0, p.z); g.rotation.y = p.yaw; K.level.add(g);
  const scr = new THREE.Mesh(G.plane, M.screen); scr.scale.set(0.46, 0.36, 1); scr.position.set(0, 1.3, 0.162); scr.rotation.x = -0.21; g.add(scr);
  const mq = new THREE.Mesh(G.box, M.marquee); mq.scale.set(0.6, 0.16, 0.12); mq.position.set(0, 1.69, 0.16); g.add(mq);
  const F = frame(p.x, p.z, p.yaw), [sx2, sz2] = F(0, 0.18), [px, pz] = F(0, 0.72);
  const rec = { kind: 'arcade', x: sx2, z: sz2, yaw: p.yaw, y0: p.y0, F, g, scr, mq, px, pz, name: 'the DEAD ZONE arcade cabinet' };
  if (K.W.furnRec) K.W.furnRec('arcade', p.x, p.z, 1.3, p.yaw, { floorY: p.y0, act: 'games' });
  return rec;
}
// is the floor round (x, z) free of anything solid? (sampled every 10 cm over a box hx × hz, yaw)
function areaFree(W, x, z, hx, hz, yaw, y0 = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw), R = Math.hypot(hx, hz) + 1;
  const near = W.boxes.filter(b => Math.abs(b.x - x) < R + Math.hypot(b.hx, b.hz) && Math.abs(b.z - z) < R + Math.hypot(b.hx, b.hz) && (b.y1 ?? 3) > y0 + 0.12 && (b.y0 ?? 0) < y0 + 2.0);
  if (!near.length) return true;
  for (let lx = -hx; lx <= hx + 1e-6; lx += 0.1) for (let lz = -hz; lz <= hz + 1e-6; lz += 0.1) {
    const px = x + lx * c + lz * s, pz = z - lx * s + lz * c;
    for (const b of near) { const bc = Math.cos(b.yaw || 0), bs = Math.sin(b.yaw || 0), dx = px - b.x, dz = pz - b.z; if (Math.abs(dx * bc - dz * bs) <= b.hx && Math.abs(dx * bs + dz * bc) <= b.hz) return false; }
  }
  return true;
}
// ---- MAPLE: the den — a converted garage in a back yard (the first yard with room for it, your own first)
function buildDen(K) {
  const W = K.W, out = [];
  const houses = W.houses.filter(h => /^house /.test(h.name || '') && h.hw === 6 && h.hd === 5);
  const home = houses.find(h => h.x === -44 && h.z === 17);
  houses.sort((a, b) => (a === home ? -1 : b === home ? 1 : Math.hypot(a.x + 44, a.z - 17) - Math.hypot(b.x + 44, b.z - 17)));
  const DW = 5.2, DD = 4.6;
  for (const H of houses) for (const side of [1, -1]) {
    const Fh = frame(H.x, H.z, H.yaw), [cx, cz] = Fh(side * 8.45, -9.0);
    if (!areaFree(W, cx, cz, DW / 2 + 0.22, DD / 2 + 0.25, H.yaw)) continue;
    // the room: the house's own siding and shingles, a wood floor, one door to the yard, a window toward the house
    const s = side, dside = s > 0 ? 'w' : 'e', u2x = u => s * u;
    const R = K.room(cx, cz, DW, DD, H.yaw, { h: 2.6, t: 0.2, mat: H.sid || 'siding0', inMat: 'paint1', floor: 'floorWood', roof: 'gable', roofMat: H.roofM || 'shingle0', ridge: 1.0, lit: true,
      doors: [{ side: dside, at: s > 0 ? -1.15 : 1.15, w: 0.95, col: 0xe6e2d8 }], windows: [{ side: 'n', at: -s * 0.9, w: 1.1, sill: 1.0, top: 2.0 }, { side: 's', at: s * 0.2, w: 0.9, sill: 1.1, top: 1.9 }],
      name: 'the game room', home: false, inside: [[u2x(-1.2), 0.2], [u2x(0.3), 1.6]] });
    const F = frame(cx, cz, H.yaw), Y = H.yaw;
    // over the door outside: a little lit sign
    { const [gx, gz] = F(u2x(-DW / 2 - 0.11), 1.15); const X = framer(K, gx, 0, gz, Y - s * PI / 2); X(K.GEO.uplane, mats().sign, 0, 2.22, 0, 0, 0.9, 0.34, 1, 0, 0, false); }
    // the pool table along the room, the cue rack on the back wall, a league poster, the dartboard on the far wall,
    // the DEAD ZONE cabinet in the corner by the door
    const [tx, tz] = F(u2x(0.3), -0.2); out.push(buildPool(K, { x: tx, z: tz, yaw: Y, y0: 0, ceil: 2.6, name: 'the pool table' }));
    { const [rx, rz] = F(u2x(1.35), -DD / 2 + 0.1); buildCueRack(K, rx, rz, Y, 0); }
    { const [qx, qz] = F(u2x(-0.9), DD / 2 - 0.1); const X = framer(K, qx, 0, qz, Y + PI); X(K.GEO.uplane, mats().poster, 0, 1.55, 0.004, 0, 0.48, 0.64, 1, 0, 0, false); }
    { const [bx, bz] = F(u2x(DW / 2 - 0.1), 1.45); out.push(buildDarts(K, { x: bx, z: bz, yaw: Y - s * PI / 2, y0: 0 })); }
    { const [ax, az] = F(u2x(-1.75), -DD / 2 + 0.1 + 0.39); out.push(buildArcade(K, { x: ax, z: az, yaw: Y, y0: 0 })); }
    // keep the other builders' new things out of here (spaceFree looks at furniture records)
    for (const [u, v] of [[-1.6, 1.3], [-0.4, 1.2], [1.4, -1.6], [-1.6, -0.6], [1.6, 0.9]]) { const [fx, fz] = F(u2x(u), v); W.furnRec && W.furnRec('gameroom', fx, fz, 0, Y, { floorY: 0, act: 'games' }); }
    R.gameRoom = true;
    console.log('[act] games: the game room is behind', H.name, 'at', cx.toFixed(1), cz.toFixed(1));
    return out;
  }
  console.warn('[act] games: no back yard with room for the game room');
  return out;
}
// ---- ARROYO SECO: Café Oasis (the room at 19, −12; the counter along x 21.6; tables at x 17.5)
function buildCafe(K) {
  const out = [];
  if (!areaFree(K.W, 19.3, -12.0, PT.OZ, PT.OX, 0)) console.warn('[act] games: something already stands where the café pool table goes');
  out.push(buildPool(K, { x: 19.3, z: -12.0, yaw: PI / 2, y0: 0, ceil: 3.3, name: 'the café pool table' }));
  out.push(buildDarts(K, { x: 16.05, z: -16.3, yaw: 0, y0: 0, name: 'the café dartboard' }));
  return out;
}

// ============================================================================================================ POOL — the physics
function newRack(rec) {
  const r = PT.r, d = 2 * r + 0.0006, B = [];
  B.push({ n: 0, x: -PT.L / 4, z: 0 });
  const nums = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15].sort(() => Math.random() - 0.5); nums.splice(4, 0, 8);
  let k = 0; for (let row = 0; row < 5; row++) for (let j = 0; j <= row; j++) B.push({ n: nums[k++], x: PT.L / 4 + row * d * Math.sqrt(3) / 2, z: (j - row / 2) * d + (Math.random() - 0.5) * 0.0004 });
  for (const b of B) Object.assign(b, { vx: 0, vz: 0, in: false, drop: 1, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)), px: 0, pz: 0 });
  B.forEach((b, i) => { rec && rec.cell && rec.cell.set([b.n % 4, 3 - Math.floor(b.n / 4)], i * 2); });
  if (rec && rec.im) rec.im.geometry.attributes.aCell && (rec.im.geometry.attributes.aCell.needsUpdate = true);
  return { balls: B, shots: 0, potted: 0, ev: [], moving: false, done: false, first: null, inShot: [], best: rec && rec.T ? rec.T.best : null };
}
const qd = new THREE.Quaternion(), axV = V3(), mtx = new THREE.Matrix4(), pV = V3(), sV = V3();
function pot(T, b, px, pz) { b.in = true; b.drop = 0; b.px = px; b.pz = pz; b.vx = b.vz = 0; T.inShot.push(b.n); T.ev.push(['pocket', 1, b]); }
function simStep(T, dt) {
  const B = T.balls, r = PT.r, hx = PT.L / 2, hz = PT.W / 2;
  let vmax = 0; for (const b of B) if (!b.in) vmax = Math.max(vmax, Math.abs(b.vx) + Math.abs(b.vz));
  if (vmax < 1e-5) return false;
  const n = Math.min(30, Math.max(1, Math.ceil(vmax * dt / (r * 0.35)))), h = dt / n;
  for (let s = 0; s < n; s++) {
    for (const b of B) if (!b.in) { b.x += b.vx * h; b.z += b.vz * h; }
    for (let i = 0; i < B.length; i++) { const a = B[i]; if (a.in) continue;
      for (let j = i + 1; j < B.length; j++) { const b = B[j]; if (b.in) continue;
        const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz; if (d2 >= 4 * r * r || d2 < 1e-14) continue;
        const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, ov = (2 * r - d) / 2;
        a.x -= nx * ov; a.z -= nz * ov; b.x += nx * ov; b.z += nz * ov;
        const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
        if (rel > 0) { const J = rel * 0.975; a.vx -= J * nx; a.vz -= J * nz; b.vx += J * nx; b.vz += J * nz; T.ev.push(['click', rel, a]); if (T.first == null && (a.n === 0 || b.n === 0)) T.first = a.n === 0 ? b.n : a.n; }
      } }
    for (const b of B) { if (b.in) continue;
      for (const [px, pz, pr] of POCKETS) if ((b.x - px) ** 2 + (b.z - pz) ** 2 < pr * pr) { pot(T, b, px, pz); break; }
      if (b.in) continue;
      const ax = Math.abs(b.x), az = Math.abs(b.z), mouthC = az > hz - 0.07, mouthX = ax > hx - 0.07, mouthS = ax < 0.058;
      if (ax > hx - r && !mouthC) { const sg = Math.sign(b.x); b.x = sg * (hx - r); if (b.vx * sg > 0) { T.ev.push(['rail', Math.abs(b.vx), b]); b.vx *= -0.76; b.vz *= 0.94; } }
      if (az > hz - r && !mouthX && !mouthS) { const sg = Math.sign(b.z); b.z = sg * (hz - r); if (b.vz * sg > 0) { T.ev.push(['rail', Math.abs(b.vz), b]); b.vz *= -0.76; b.vx *= 0.94; } }
      // (through a pocket's mouth and past the jaws: it drops)
      if (ax > hx + 0.03 || az > hz + 0.035) { let best = POCKETS[0], bd = 9; for (const P of POCKETS) { const dd = Math.hypot(b.x - P[0], b.z - P[1]); if (dd < bd) { bd = dd; best = P; } } pot(T, b, best[0], best[1]); }
    }
  }
  // the cloth slows them (rolling resistance, a little more when fast); they roll as they go
  for (const b of B) { if (b.in) continue; const v = Math.hypot(b.vx, b.vz); if (v < 1e-9) continue;
    const nv = Math.max(0, v - (0.26 + 0.1 * v) * dt);
    axV.set(b.vz, 0, -b.vx).normalize(); qd.setFromAxisAngle(axV, v * dt / r); b.q.premultiply(qd);
    if (nv < 0.005) { b.vx = b.vz = 0; } else { b.vx *= nv / v; b.vz *= nv / v; } }
  return true;
}
function drawBalls(rec, dt) {
  const T = rec.T, im = rec.im;
  T.balls.forEach((b, i) => {
    if (b.in) { b.drop = Math.min(1, b.drop + dt / 0.35); if (b.drop >= 1) { mtx.makeScale(0, 0, 0); im.setMatrixAt(i, mtx); return; }
      const k = b.drop; pV.set(lerp(b.x, b.px, Math.min(1, k * 2)), PT.H + PT.r - k * 0.09, lerp(b.z, b.pz, Math.min(1, k * 2))); mtx.compose(pV, b.q, sV.set(1, 1, 1)); im.setMatrixAt(i, mtx); return; }
    pV.set(b.x, PT.H + PT.r, b.z); mtx.compose(pV, b.q, sV.set(1, 1, 1)); im.setMatrixAt(i, mtx);
  });
  im.instanceMatrix.needsUpdate = true;
}
// the cue ball back on the head spot (or the nearest clear spot along the line)
function respot(T) {
  const cb = T.balls.find(b => b.n === 0); cb.in = false; cb.drop = 1; cb.vx = cb.vz = 0;
  for (let k = 0; k < 60; k++) { const x = -PT.L / 4 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.03 * (k < 30 ? 1 : 0), z = k < 30 ? 0 : ((k % 2 ? 1 : -1) * Math.ceil((k - 30) / 2) * 0.03); if (Math.abs(x) < PT.L / 2 - PT.r && Math.abs(z) < PT.W / 2 - PT.r && T.balls.every(b => b === cb || b.in || Math.hypot(b.x - x, b.z - z) > 2.1 * PT.r)) { cb.x = x; cb.z = z; return; } }
  cb.x = -PT.L / 4; cb.z = 0.2;
}
// table-local ↔ world
function toWorld(rec, lx, ly, lz, out = V3()) { out.set(lx, ly, lz); return rec.g.localToWorld(out); }

// ============================================================================================================ POOL — playing
// one game at a time (yours): phases 'aim' → 'walk' → 'power' → 'shot' → 'aim' ...
let POOL = null;
const poolDir = a => [Math.cos(a), Math.sin(a)];
function poolStart(c) {
  const rec = c.rec, M = mats(), G = geos();
  if (POOL) poolStop('restart');
  if (rec.T.done || rec.T.balls.filter(b => b.n > 0 && !b.in).length === 0) { const best = rec.T.best; rec.T = newRack(rec); rec.T.best = best; rec.im.geometry.attributes.aCell.needsUpdate = true; c.sound('r/rummage', c.at, { n: 29, gain: 0.35, rate: 1.4 }); hiss(2500, 1, 0.5, 0.05); }
  if (rec.T.balls[0].in && !rec.T.moving) { respot(rec.T); drawBalls(rec, 0); }
  const S = c.S, cb = rec.T.balls.find(b => b.n === 0);
  // where you stand to start: where you are, out at the rail
  const l = rec.g.worldToLocal(V3(S.pos.x, 0, S.pos.z));
  const sc = Math.max(Math.abs(l.x) / (PT.OX + 0.32), Math.abs(l.z) / (PT.OZ + 0.32)); if (sc < 1) { l.x /= Math.max(0.05, sc); l.z /= Math.max(0.05, sc); }
  const sw = toWorld(rec, l.x, 0, l.z);
  const g = POOL = { c, rec, ph: 'aim', t: 0, a: Math.atan2(-l.z + cb.z, -l.x + cb.x), pow: 0, px: sw.x, pz: sw.z, yaw: 0, bend: 0, bendW: 0, piv: { x: sw.x, z: sw.z }, mouse: null, camT: 0, msg: '', msgT: 0, stroke: 0 };
  g.yaw = yawTo(toWorld(rec, cb.x, 0, cb.z).x - sw.x, toWorld(rec, cb.x, 0, cb.z).z - sw.z);
  if (c.G.mouse) g.mouse = { x: c.G.mouse.x, y: c.G.mouse.y, on: false };
  // the cue in your hands, the aim line on the cloth
  if (!rec.cue) {
    rec.cue = new THREE.Mesh(G.cue, M.oak); rec.cue.castShadow = true; const tip = new THREE.Mesh(G.cueTip, M.cueTip); rec.cue.add(tip); tip.position.y = 0.0;
    rec.cue.rotation.order = 'YXZ'; rec.g.add(rec.cue);
    rec.line = new THREE.Mesh(G.box, M.aim); rec.line.renderOrder = 3; rec.g.add(rec.line);
    rec.ghost = new THREE.Mesh(G.ring, M.aim2); rec.ghost.renderOrder = 3; rec.g.add(rec.ghost);
    rec.line2 = new THREE.Mesh(G.box, M.aim2); rec.line2.renderOrder = 3; rec.g.add(rec.line2);
  }
  rec.cue.visible = true;
  const h = c.pose('cue', { at: { x: rec.x, z: rec.z, y: PT.H + 0.1, yaw: g.yaw, floorY: rec.y0 }, pivot: g.piv, stand: g.piv, game: g, keepOnHit: false,
    prompt: () => poolPrompt(g), onLeave: why => poolStop(why) });
  if (!h) { POOL = null; return; }
  g.h = h;
  // hands: the right on the butt of the cue, the left a bridge on the cloth (or round the cue while you stand)
  c.hands(1, out => { if (POOL !== g) return false; out.copy(g.gripR); return true; }, { inT: 0.35, hold: Infinity, curl: 0.9 });
  c.hands(-1, out => { if (POOL !== g) return false; out.copy(g.gripL); return true; }, { inT: 0.45, hold: Infinity, curl: g.ph === 'power' ? 0.35 : 0.8 });
  g.gripR = V3(); g.gripL = V3(); poolVisual(g, 0);
  c.sound('r/rummage', c.at, { n: 29, gain: 0.25, rate: 1.6 });
  c.noise(c.at, 2);
}
function poolPrompt(g) {
  const T = g.rec.T, tch = g.c.touch;
  if (g.ph === 'aim') return { label: 'Lock the aim', sub: (g.mouse && g.mouse.on ? 'point with the mouse' : 'the line turns — it slows on every ball') + (tch ? ' · USE' : ' · E'), go: () => poolGo(g) };
  if (g.ph === 'walk') return { label: 'Lining up…', sub: 'bending over the cloth', go: () => { } };
  if (g.ph === 'power') return { label: 'Shoot!', sub: `power ${Math.round(g.pow * 100)}% — ${tch ? 'tap USE' : 'press E'} when it's right`, go: () => poolGo(g) };
  return { label: 'Rolling…', sub: T.inShot.length ? 'down she goes' : 'watch it roll', go: () => { } };
}
function poolGo(g) {
  if (g.ph === 'aim') {
    // walk round to stand behind the cue ball on the shot's line, out past the rail
    const T = g.rec.T, cb = T.balls.find(b => b.n === 0), [dx, dz] = poolDir(g.a);
    let k = 0.35; for (; k < 3.5; k += 0.05) { const x = cb.x - dx * k, z = cb.z - dz * k; if (Math.abs(x) > PT.OX + 0.28 || Math.abs(z) > PT.OZ + 0.28) break; }
    const sw = toWorld(g.rec, cb.x - dx * k, 0, cb.z - dz * k), cw = toWorld(g.rec, cb.x, 0, cb.z);
    g.px = sw.x; g.pz = sw.z; g.yaw = yawTo(cw.x - sw.x, cw.z - sw.z); g.reach = k;
    g.ph = 'walk'; g.t = 0; g.camT = 1.2; g.bend = 1;
    g.c.sound('r/rummage', g.c.at, { n: 29, gain: 0.15, rate: 2 });
  } else if (g.ph === 'power') {
    g.ph = 'stroke'; g.t = 0; g.shotPow = g.pow;
  }
}
function poolStop(why) {
  const g = POOL; if (!g) return; POOL = null;
  const rec = g.rec; if (rec.cue) { rec.cue.visible = false; rec.line.visible = rec.ghost.visible = rec.line2.visible = false; }
  hudOff('pool');
  try { g.c.hands(1, null); g.c.hands(-1, null); } catch { }
  if (why === 'move' || why === 'use') { const T = rec.T, left = T.balls.filter(b => b.n > 0 && !b.in).length; if (T.shots) g.c.toast(`You lean the cue on the wall. ${15 - left} of 15 down in ${T.shots} shot${T.shots === 1 ? '' : 's'}.`, 'grey'); }
}
// first thing the line would touch: a ball (the ghost-ball spot) or a cushion
function poolRay(T, a) {
  const cb = T.balls.find(b => b.n === 0), [dx, dz] = poolDir(a), r = PT.r;
  let best = 9, hit = null;
  for (const b of T.balls) { if (b === cb || b.in) continue;
    const ox = b.x - cb.x, oz = b.z - cb.z, t = ox * dx + oz * dz; if (t <= 0) continue;
    const d2 = ox * ox + oz * oz - t * t, R2 = 4 * r * r; if (d2 > R2) continue;
    const tt = t - Math.sqrt(R2 - d2); if (tt < best) { best = tt; hit = b; } }
  const tx = dx > 0 ? (PT.L / 2 - r - cb.x) / dx : dx < 0 ? (-PT.L / 2 + r - cb.x) / dx : 9, tz = dz > 0 ? (PT.W / 2 - r - cb.z) / dz : dz < 0 ? (-PT.W / 2 + r - cb.z) / dz : 9;
  const tw = Math.max(0, Math.min(tx, tz)); if (tw < best) { best = tw; hit = null; }
  return { t: best, hit, cb, dx, dz };
}
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(), hitV = V3();
function poolUpdate(dt) {
  const g = POOL; if (!g) return;
  const rec = g.rec, T = rec.T, c = g.c, G = c.G;
  if (!g.h.on) { poolStop('cut'); return; }
  g.t += dt;
  const cb = T.balls.find(b => b.n === 0);
  if (g.ph === 'aim') {
    g.bend = 0;
    // the mouse (desktop): the line points at the cloth under the cursor once you move it
    if (!c.touch && G.mouse && G.mouse.x != null && g.mouse) {
      if (Math.hypot(G.mouse.x - g.mouse.x, G.mouse.y - g.mouse.y) > 4) g.mouse.on = true;
      g.mouse.x = G.mouse.x; g.mouse.y = G.mouse.y;
      if (g.mouse.on) {
        ndc.set(G.mouse.x / innerWidth * 2 - 1, -(G.mouse.y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, c.camera);
        plane.set(UP, -(rec.y0 + PT.H)); if (ray.ray.intersectPlane(plane, hitV)) { const l = rec.g.worldToLocal(hitV); if (Math.hypot(l.x - cb.x, l.z - cb.z) > 0.03) g.a = Math.atan2(l.z - cb.z, l.x - cb.x); }
      }
    }
    if (!g.mouse || !g.mouse.on) {
      // it turns on its own, and slows right down while it points at a ball (so a kid can catch it)
      let md = 1; for (const b of T.balls) { if (b.n === 0 || b.in) continue; const d = Math.abs(Math.atan2(Math.sin(Math.atan2(b.z - cb.z, b.x - cb.x) - g.a), Math.cos(Math.atan2(b.z - cb.z, b.x - cb.x) - g.a))); md = Math.min(md, d); }
      g.a += dt * (0.14 + 0.62 * smooth(0.02, 0.16, md));
    }
    // stand facing the cue ball, the cue upright at your side
    const cw = toWorld(rec, cb.x, 0, cb.z); g.yaw = yawTo(cw.x - g.px, cw.z - g.pz);
  } else if (g.ph === 'walk') {
    if (Math.hypot(g.piv.x - g.px, g.piv.z - g.pz) < 0.02 && g.t > 0.6) { g.ph = 'power'; g.t = 0; }
  } else if (g.ph === 'power') {
    g.pow = 0.5 - 0.5 * Math.cos(g.t * TAU * 0.62);
  } else if (g.ph === 'stroke') {
    // the cue comes through: hit the ball at the end of it
    if (g.t > 0.1) {
      const v = 0.35 + g.shotPow * 4.3, [dx, dz] = poolDir(g.a);
      cb.vx = dx * v; cb.vz = dz * v; T.shots++; T.inShot = []; T.first = null; T.moving = true; g.ph = 'shot'; g.t = 0;
      const p = toWorld(rec, cb.x, PT.H, cb.z); ballClick(p, 0.4 + g.shotPow * 0.6); c.noise(p, 2 + g.shotPow * 4);
    }
  } else if (g.ph === 'shot') {
    g.bend = g.t < 0.6 ? 1 : 0.35;
    if (!T.moving && g.t > 0.4) poolJudge(g);
  }
  if (g.camT > 0) { g.camT -= dt; if (!G.mouse || !G.mouse.right) { G.camYaw = dampAngle(G.camYaw, g.yaw, 3.5, dt); G.camPitch = damp(G.camPitch, -0.42, 3, dt); } }
  poolVisual(g, dt);
  // the panel
  const left = T.balls.filter(b => b.n > 0 && !b.in).length;
  const title = `Pool · ${15 - left} of 15 down · ${T.shots} shot${T.shots === 1 ? '' : 's'}`;
  const sub = g.msgT > 0 ? g.msg : g.ph === 'aim' ? (c.touch ? 'Wait till the line points where you want, then tap USE' : (g.mouse && g.mouse.on ? 'Point at the cloth with the mouse, E to lock' : 'The line turns (or point with the mouse) — E to lock')) : g.ph === 'power' || g.ph === 'stroke' ? (c.touch ? 'Tap USE when the bar is right' : 'E when the bar is right') : g.ph === 'walk' ? 'Lining up the shot…' : 'Rolling…';
  g.msgT -= dt;
  hudSet('pool', title, sub, g.ph === 'power' || g.ph === 'stroke' ? (g.ph === 'stroke' ? g.shotPow : g.pow) : null);
}
function poolJudge(g) {
  const T = g.rec.T, c = g.c, got = T.inShot.filter(n => n > 0), scratch = T.inShot.includes(0);
  T.potted = T.balls.filter(b => b.n > 0 && b.in).length;
  let msg = '';
  if (scratch) { respot(T); msg = 'Scratch! The cue ball\'s back on the spot.'; c.sound('r/rummage', c.at, { n: 29, gain: 0.2, rate: 1.8 }); }
  else if (got.length) msg = got.length > 1 ? `${got.length} balls down — ${got.join(' and ')}!` : got[0] === 8 ? 'The 8-ball, right in!' : `The ${got[0]} ball — in!`;
  else if (T.first == null) msg = 'Missed everything.';
  else msg = ['Close.', 'Nothing dropped.', 'Rattled the jaws…', 'Leave it for next time.'][T.shots % 4];
  if (got.length && scratch) msg = `${got.length} down — but you scratched.`;
  g.msg = msg; g.msgT = 3;
  g.ph = 'aim'; g.t = 0; g.bend = 0;
  if (g.mouse) g.mouse.on = false;
  const left = T.balls.filter(b => b.n > 0 && !b.in).length;
  if (!left) {
    T.done = true; const best = T.best == null || T.shots < T.best; if (best) T.best = T.shots;
    c.toast(`Table cleared in ${T.shots} shots${best ? ' — your best!' : ''}`, 'good');
    c.buff('goodmood', 90, { label: 'Good mood', heal: 0.12, stamina: 1.5 });
    try { if (c.SND.sting) c.SND.sting('good'); } catch { }
    g.msg = 'Cleared! E at the table to rack them up again.'; g.msgT = 6;
    c.later(() => { if (POOL === g) c.leave('use'); }, 2.5);
  }
}
const tmpA = V3(), tmpB = V3(), tmpC = V3(), qA = new THREE.Quaternion(), eA = new THREE.Euler();
function poolVisual(g, dt) {
  const rec = g.rec, T = rec.T, cb = T.balls.find(b => b.n === 0), S = g.c.S;
  const aiming = g.ph === 'aim' || g.ph === 'walk' || g.ph === 'power';
  const R = poolRay(T, g.a);
  rec.line.visible = rec.ghost.visible = aiming && !cb.in;
  rec.line2.visible = aiming && !!R.hit;
  if (rec.line.visible) {
    const L = Math.max(0.001, R.t), y = PT.H + PT.r * 0.35;
    rec.line.position.set(cb.x + R.dx * L / 2, y, cb.z + R.dz * L / 2); rec.line.rotation.set(0, -Math.atan2(R.dz, R.dx), 0); rec.line.scale.set(L, 0.0015, 0.004);
    rec.ghost.position.set(cb.x + R.dx * L, PT.H + 0.002, cb.z + R.dz * L);
    if (R.hit) { const gx = cb.x + R.dx * L, gz = cb.z + R.dz * L, nx = R.hit.x - gx, nz = R.hit.z - gz, nl = Math.hypot(nx, nz) || 1; rec.line2.position.set(R.hit.x + nx / nl * 0.12, y, R.hit.z + nz / nl * 0.12); rec.line2.rotation.set(0, -Math.atan2(nz, nx), 0); rec.line2.scale.set(0.24, 0.0015, 0.004); }
  }
  // the cue: down on the line behind the cue ball (pulled back with the power), or upright at your side
  const cue = rec.cue;
  if (g.ph === 'power' || g.ph === 'stroke' || (g.ph === 'shot' && g.t < 0.5) || (g.ph === 'walk' && g.t > 0.25)) {
    const [dx, dz] = poolDir(g.a), el = 0.1;
    let pull = g.ph === 'power' ? 0.03 + g.pow * 0.2 : g.ph === 'stroke' ? lerp(0.03 + g.shotPow * 0.2, -0.01, smooth(0, 0.1, g.t)) : g.ph === 'shot' ? -0.03 : 0.12;
    if (g.ph === 'walk') pull = 0.12 + (1 - smooth(0.25, 0.8, g.t)) * 0.3;
    const tip = tmpA.set(cb.x - dx * (PT.r + pull), PT.H + PT.r + 0.004, cb.z - dz * (PT.r + pull));
    // the cue's +y (its tip) along the shot, tilted down to the ball
    const ax = tmpB.set(dx * Math.cos(el), -Math.sin(el), dz * Math.cos(el)).normalize();
    qA.setFromUnitVectors(UP, ax); cue.quaternion.copy(qA); cue.position.copy(tip);
    // hands: the bridge 22 cm behind the ball on the cloth, the grip 1.1 m back up the cue
    const br = tmpC.set(cb.x - dx * (PT.r + 0.22 + Math.max(0, g.reach - 1.0) * 0), PT.H + 0.03, cb.z - dz * (PT.r + 0.22));
    g.gripL.copy(rec.g.localToWorld(br.clone()));
    g.gripR.copy(rec.g.localToWorld(tip.clone().addScaledVector(ax, -1.12)));
  } else if (S && S.B && S.B.RightHand) {
    // upright at your right side, the butt on the floor
    const yaw = S.yaw, rx = -Math.cos(yaw), rz = Math.sin(yaw), fx = Math.sin(yaw), fz = Math.cos(yaw);
    const hw = tmpA.set(S.pos.x + rx * 0.26 + fx * 0.16, (S.gy || 0) + 1.02, S.pos.z + rz * 0.26 + fz * 0.16);
    g.gripR.copy(hw); g.gripL.set(hw.x - rx * 0.05, hw.y + 0.22, hw.z - rz * 0.05);
    const butt = tmpB.set(hw.x + fx * 0.06, (S.gy || 0) + 0.02, hw.z + fz * 0.06), top = tmpC.copy(hw).addScaledVector(tmpC.clone().subVectors(hw, butt).normalize(), 0.45);
    const lb = rec.g.worldToLocal(butt.clone()), lt = rec.g.worldToLocal(top.clone()), ax = lt.clone().sub(lb).normalize();
    qA.setFromUnitVectors(UP, ax); cue.quaternion.copy(qA); cue.position.copy(lb).addScaledVector(ax, 1.45);
  }
}
// every frame for every table: the balls roll (even after you walk off mid-shot), the sounds of it
let sndT = 0;
function tablesTick(dt) {
  sndT = Math.max(0, sndT - dt);
  for (const rec of placedOf('pool')) {
    const T = rec.T; let any = T.moving;
    if (T.moving) T.moving = simStep(T, Math.min(dt, 0.05));
    for (const b of T.balls) if (b.in && b.drop < 1) any = true;
    if (any) drawBalls(rec, dt);
    if (T.ev.length) {
      // the sounds (a handful a frame at most)
      let n = 0;
      for (const [k, v, b] of T.ev) { if (n > 4) break; const p = toWorld(rec, b.x, PT.H, b.z, V3());
        if (k === 'click' && v > 0.03) { ballClick(p, clamp(v / 2.5, 0.08, 1)); n++; }
        else if (k === 'rail' && v > 0.08) { railThud(p, clamp(v / 3, 0.06, 0.8)); n++; }
        else if (k === 'pocket') { A.sound('r/bodyfall', p, { n: 12, rate: 3.2, gain: 0.22, ref: 1.2 }); for (let i = 0; i < 3; i++) blip(1700 + i * 300, 0.03, { type: 'sine', gain: 0.07, delay: 0.12 + i * 0.07, pos: p }); n++; } }
      T.ev.length = 0;
    }
  }
  poolUpdate(dt);
}

// ============================================================================================================ DARTS
// the score for a hit at (u right, v up) metres from the bull
export function dartScore(u, v) {
  const r = Math.hypot(u, v); if (r > BR.d1) return { pts: 0, txt: r > BR.face ? 'Off the board' : 'Outside the double' };
  if (r <= BR.bull) return { pts: 50, txt: 'BULLSEYE!' }; if (r <= BR.obull) return { pts: 25, txt: 'Outer bull — 25' };
  let a = Math.atan2(u, v) * 180 / PI; if (a < 0) a += 360; const n = SECT[Math.floor(((a + 9) % 360) / 18)];
  if (r >= BR.t0 && r <= BR.t1) return { pts: n * 3, txt: `Treble ${n} — ${n * 3}` };
  if (r >= BR.d0) return { pts: n * 2, txt: `Double ${n} — ${n * 2}` };
  return { pts: n, txt: String(n) };
}
let DARTS = null;
function dartsStart(c) {
  const rec = c.rec, S = c.S;
  if (DARTS) dartsStop('restart');
  const yaw = rec.yaw + PI;   // (you face the board)
  const g = DARTS = { c, rec, round: 1, k: 0, total: 0, rounds: [0, 0, 0], aimU: 0, aimV: 0, t: Math.random() * 10, th: null, thT: 0, done: false, piv: { x: rec.ox, z: rec.oz }, msg: '', msgT: 0, last: [] };
  if (!rec.darts) { rec.darts = [0, 1, 2].map(() => { const m = new THREE.Mesh(geos().dart, mats().dart); m.visible = false; m.castShadow = false; c.scene.add(m); return m; }); }
  for (const d of rec.darts) { d.visible = false; d.userData.stuck = false; }
  g.pullT = 0;
  const h = c.pose('stand', { at: { x: rec.x, z: rec.z, y: rec.cy, yaw, floorY: rec.y0 }, pivot: g.piv, stand: g.piv, keepOnHit: false, prompt: () => dartsPrompt(g), onLeave: why => dartsStop(why) });
  if (!h) { DARTS = null; return; }
  g.h = h;
  c.G.camYaw = yaw; c.G.camPitch = 0.04;
  g.hand = V3();
  c.hands(1, out => { if (DARTS !== g) return false; out.copy(g.hand); return true; }, { inT: 0.35, hold: Infinity, curl: 0.55 });
  // tap / click the close-up to choose what you aim at
  const H = hud(); H.cv.onpointerdown = e => { e.preventDefault(); e.stopPropagation(); const b = H.cv.getBoundingClientRect(), k = BR.face / (b.width / 2) * 1.06; g.aimU = clamp((e.clientX - b.left - b.width / 2) * k, -0.2, 0.2); g.aimV = clamp(-(e.clientY - b.top - b.height / 2) * k, -0.2, 0.2); A.SND.phoneTap && A.SND.phoneTap(); };
  c.sound('r/keys', c.at, { n: 7, gain: 0.25, rate: 1.5 });
}
function dartsPrompt(g) {
  if (g.done) return { label: 'Play darts again', sub: `${g.total} points${g.rec.best != null ? ' · best ' + g.rec.best : ''} — walk off to stop`, go: () => dartsReset(g) };
  if (g.th || g.pullT > 0) return { label: g.pullT > 0 ? 'Pulling the darts…' : 'Throwing…', sub: g.msg || '', go: () => { } };
  return { label: `Throw dart ${g.k + 1} of 3`, sub: `Round ${g.round} of 3 · ${g.total} pts · ${g.c.touch ? 'tap the board up top to aim' : 'click the board up top to aim'}`, go: () => dartThrow(g) };
}
function dartsReset(g) {
  Object.assign(g, { round: 1, k: 0, total: 0, rounds: [0, 0, 0], done: false, th: null, msg: '', msgT: 0, last: [], pullT: 0 });
  for (const d of g.rec.darts) { d.visible = false; d.userData.stuck = false; }
  g.c.sound('r/keys', g.c.at, { n: 7, gain: 0.2, rate: 1.6 });
}
function dartsStop(why) {
  const g = DARTS; if (!g) return; DARTS = null; hudOff('darts');
  try { g.c.hands(1, null); } catch { }
}
// how much the aim wanders: tired, hurt, winded → more
function sway(g) { const G = g.c.G, P = g.c.P; return 0.03 + 0.035 * (1 - clamp((G.stam ?? 100) / 100, 0, 1)) + 0.04 * (1 - clamp((P.hp ?? 100) / (P.maxHp || 100), 0, 1)) + (G.winded ? 0.02 : 0); }
function aimPoint(g) {
  const s = sway(g), t = g.t;
  return [g.aimU + s * (0.8 * Math.sin(t * 1.31 + 0.4) + 0.35 * Math.sin(t * 2.93 + 1.7) + 0.18 * Math.sin(t * 5.1)), g.aimV + s * (0.8 * Math.sin(t * 1.67 + 2.1) + 0.3 * Math.sin(t * 3.27 + 0.3) + 0.18 * Math.cos(t * 4.7))];
}
const boardPt = (rec, u, v, out = V3()) => { const [x, z] = rec.F(u, 0.122); return out.set(x, rec.y0 + rec.cy + v, z); };
function dartThrow(g) {
  if (g.th || g.done || g.pullT > 0) return;
  const c = g.c, rec = g.rec;
  const [u0, v0] = aimPoint(g), sc = 0.006 + sway(g) * 0.12, gs = () => (Math.random() + Math.random() + Math.random() - 1.5) * sc;
  const u = u0 + gs(), v = v0 + gs() - 0.004;
  g.th = { u, v, t: 0, dart: rec.darts[g.k], from: null };
  c.sound('r/rummage', c.at, { n: 29, gain: 0.08, rate: 2.4 });
}
function dartsUpdate(dt) {
  const g = DARTS; if (!g) return;
  const c = g.c, rec = g.rec, S = c.S;
  if (!g.h.on) { dartsStop('cut'); return; }
  g.t += dt; g.msgT -= dt;
  // between rounds: you step up and pull the three darts out of the board
  if (g.pullT > 0) { g.pullT -= dt; if (g.pullT <= 0) { for (const d of rec.darts) { d.visible = false; d.userData.stuck = false; } c.sound('r/rummage', c.at, { n: 29, gain: 0.1, rate: 2.2 }); } }
  // the right hand: up by your eye with the dart; on a throw it cocks back by the ear, then snaps out at the board
  if (S && S.B && S.B.Head) {
    const yaw = S.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw);
    const hp = S.B.Head.getWorldPosition(tmpA);
    const pose = (f, r, u) => tmpB.set(hp.x + fx * f + rx * r, hp.y + u, hp.z + fz * f + rz * r);
    let f = 0.3, r = 0.14, up = -0.04;
    if (g.th) { const t = g.th.t; if (t < 0.14) { const k = smooth(0, 0.14, t); f = lerp(0.3, 0.1, k); up = lerp(-0.04, 0.0, k); } else if (t < 0.24) { const k = smooth(0.14, 0.24, t); f = lerp(0.1, 0.6, k); r = lerp(0.14, 0.06, k); up = lerp(0, -0.02, k); } else { f = lerp(0.6, 0.3, smooth(0.4, 0.8, t)); r = 0.08; up = -0.04; } }
    g.hand.copy(pose(f, r, up));
    // the next dart in your fingers
    const nd = !g.done && g.pullT <= 0 && rec.darts[g.k];
    if (nd && (!g.th || g.th.t < 0.2)) { nd.visible = true; nd.position.copy(g.hand).add(tmpC.set(fx * 0.04, 0.01, fz * 0.04)); const tgt = boardPt(rec, g.aimU, g.aimV, tmpC); nd.lookAt(tgt); }
  }
  if (g.th) {
    const th = g.th; th.t += dt;
    if (th.t >= 0.2 && !th.from) th.from = th.dart.position.clone();
    if (th.from && !th.hit) {
      const k = clamp((th.t - 0.2) / 0.2, 0, 1), to = boardPt(rec, th.u, th.v, tmpA), out = Math.hypot(th.u, th.v) > BR.face;
      const p = tmpB.lerpVectors(th.from, to, k); p.y += Math.sin(k * PI) * 0.06;
      th.dart.position.copy(p); th.dart.lookAt(k < 1 ? tmpC.lerpVectors(th.from, to, Math.min(1, k + 0.1)).setY(p.y - 0.01 + (1 - k) * 0.02) : to.clone().addScaledVector(tmpC.set(-Math.sin(rec.yaw), 0, -Math.cos(rec.yaw)), 1));
      if (k >= 1 && !th.hit) {
        th.hit = true;
        const sc = dartScore(th.u, th.v);
        // in the board: a thud of steel into sisal; off it: a clack off the cabinet and down it goes
        th.dart.userData.stuck = !out;
        if (!out) { c.sound('r/hit_punch', to, { n: 24, rate: 2.1, gain: 0.32, ref: 1.5 }); hiss(1400, 1.2, 0.04, 0.12, { pos: to }); th.dart.position.addScaledVector(tmpC.set(-Math.sin(rec.yaw), 0, -Math.cos(rec.yaw)), 0.012); th.dart.rotateX((Math.random() - 0.5) * 0.25); th.dart.rotateY((Math.random() - 0.5) * 0.25); }
        else { railThud(to, 0.5); th.fall = 0; }
        g.total += sc.pts; g.rounds[g.round - 1] += sc.pts; g.msg = sc.txt; g.msgT = 1.6; g.last.push(sc.pts);
        if (sc.pts === 50) c.toast('BULLSEYE!', 'good');
        c.noise(to, 2);
      }
    }
    if (th.hit) {
      if (th.fall != null) { th.fall += dt; th.dart.position.y = Math.max(rec.y0 + 0.02, th.dart.position.y - th.fall * th.fall * 9 - dt * 0.5); }
      if (th.t > 0.85) {
        g.th = null; g.k++;
        if (g.k >= 3) { const rp = g.rounds[g.round - 1]; g.msg = `Round ${g.round}: ${rp}${rp >= 100 ? ' — TON!' : ''}`; g.msgT = 2.2; g.k = 0; g.round++;
          if (rp === 180) c.toast('ONE HUNDRED AND EIGHTY!', 'good');
          if (g.round > 3) dartsDone(g); else g.pullT = 1.6; }
      }
    }
  }
  // the panel: the board close up, your aim wobbling on it, the darts in it
  const H = hud(), [au, av] = aimPoint(g);
  hudSet('darts', g.done ? `Darts · ${g.total} points` : `Darts · round ${Math.min(3, g.round)} · ${g.total} pts`, g.msgT > 0 ? g.msg : g.done ? (g.rec.best === g.total ? 'Your best yet!' : `Best: ${g.rec.best}`) : (c.touch ? 'Tap the board to aim · USE throws' : 'Click the board to aim · E throws'), null, true);
  const x = H.cv.getContext('2d'), W = H.cv.width, C = W / 2, k = C / (BR.face * 1.06);
  x.clearRect(0, 0, W, W); x.save(); x.beginPath(); x.arc(C, C, C, 0, TAU); x.clip(); x.fillStyle = '#7a5a36'; x.fillRect(0, 0, W, W);
  x.drawImage(TXC.board.userData.cv, C - BR.face * k, C - BR.face * k, BR.face * 2 * k, BR.face * 2 * k);
  for (let i = 0; i < 3; i++) { const d = rec.darts[i]; if (!d.visible || !d.userData.stuck) continue;
    const l = d.position.clone(); const [ox, oz] = rec.F(0, 0); const du = (l.x - ox) * Math.cos(rec.yaw) - (l.z - oz) * Math.sin(rec.yaw), dv = l.y - rec.y0 - rec.cy;
    if (Math.hypot(du, dv) > BR.face * 1.05 || Math.abs((l.x - ox) * Math.sin(rec.yaw) + (l.z - oz) * Math.cos(rec.yaw)) > 0.3) continue;
    x.fillStyle = '#c8ccd2'; x.beginPath(); x.arc(C + du * k, C - dv * k, 4, 0, TAU); x.fill(); x.fillStyle = '#d02020'; x.fillRect(C + du * k - 2, C - dv * k - 15, 4, 11); }
  if (!g.done && !g.th) {
    x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 1; x.beginPath(); x.arc(C + g.aimU * k, C - g.aimV * k, 6, 0, TAU); x.stroke();
    const px = C + au * k, py = C - av * k; x.strokeStyle = '#ffe14a'; x.lineWidth = 2.5; x.beginPath(); x.arc(px, py, 10, 0, TAU); x.moveTo(px - 16, py); x.lineTo(px - 5, py); x.moveTo(px + 5, py); x.lineTo(px + 16, py); x.moveTo(px, py - 16); x.lineTo(px, py - 5); x.moveTo(px, py + 5); x.lineTo(px, py + 16); x.stroke();
  }
  x.restore();
}
function dartsDone(g) {
  g.done = true; const c = g.c, best = g.rec.best == null || g.total > g.rec.best; if (best) g.rec.best = g.total;
  c.toast(`Darts: ${g.total} points${best ? ' — your best!' : ''}`, g.total >= 150 ? 'good' : 'grey');
  if (g.total >= 120) c.buff('goodmood', 90, { label: 'Good mood', heal: 0.12, stamina: 1.5 });
}

// ============================================================================================================ ARCADE — DEAD ZONE
// a little shoot-the-dead game for any ctx.minigame host. opt: { hi, credit: () => bool (pay for another go) }.
// Resolves (through host.close) with { score, hi }.
const SPR = {
  z0: ['....GGGG....', '..GGGGGGGG..', '.GGRGGGGRGG.', '.GGGGGGGGGG.', '..GG.GG.GG..', '...GGGGGG...', '..G.G..G.G..', '.G........G.'],
  z1: ['....GGGG....', '..GGGGGGGG..', '.GGRGGGGRGG.', '.GGGGGGGGGG.', '..GG.GG.GG..', '...GGGGGG...', '...G.GG.G...', '..G......G..'],
  pl: ['......W......', '.....WWW.....', '.....WWW.....', '.BBBBBBBBBBB.', 'BBBBBBBBBBBBB', 'BBBBBBBBBBBBB', 'BBBBBBBBBBBBB'],
  bat: ['..R..R..', '.RRRRRR.', 'RRWRRWRR', 'RRRRRRRR', '.R.RR.R.'],
};
const SPC = { G: '#7ddf64', R: '#ff3b3b', W: '#e8f4ff', B: '#4ab0ff', D: '#2a6a2a' };
function sprite(x, name, px, py, s = 2, tint = null) { const rows = SPR[name]; for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) { const ch = rows[j][i]; if (ch === '.') continue; x.fillStyle = tint || SPC[ch]; x.fillRect(px + i * s, py + j * s, s, s); } }
export function arcadeGame(host, opt = {}) {
  const W = 320, H = 240, cv = host.canvas(W, H), x = cv.getContext('2d'); cv.style.background = '#000'; cv.style.borderRadius = '6px'; cv.style.imageRendering = 'pixelated';
  let st = null, hi = opt.hi || 0, keys = { l: false, r: false, f: false }, touchX = null, over = false, cool = 0;
  const reset = () => {
    st = { px: W / 2, lives: 3, score: 0, wave: 0, shots: [], spit: [], boom: [], bat: null, batT: 8, t: 0, dead: 0, bunk: [] };
    for (let b = 0; b < 3; b++) for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) if (!(j === 2 && (i === 2 || i === 3))) st.bunk.push({ x: 52 + b * 96 + i * 4 * 1.5, y: 188 + j * 6, hp: 3 });
    nextWave(); over = false;
  };
  const nextWave = () => { st.wave++; st.zs = []; const rows = Math.min(5, 2 + st.wave), cols = 7; for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) st.zs.push({ x: 30 + i * 30, y: 28 + j * 20 + Math.min(40, (st.wave - 1) * 6), alive: true, row: j }); st.dir = 1; st.step = 0; st.stepT = 0; st.frame = 0; st.note = 0; };
  reset();
  // controls: keys, or ◀ FIRE ▶ (hold), or drag on the screen
  const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:10px;justify-content:center;flex-wrap:wrap;width:100%';
  const hold = (label, k, cls = '') => { const b = document.createElement('button'); b.className = 'mgb ' + cls; b.innerHTML = label; b.style.touchAction = 'none'; b.style.flex = '1 1 80px'; b.style.maxWidth = '140px';
    const on = e => { e.preventDefault(); e.stopPropagation(); keys[k] = true; if (k === 'f') { if (over) again(); else if (cool <= 0) { fire(); cool = 0.32; } } }, off = e => { e.preventDefault(); keys[k] = false; };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off); row.appendChild(b); return b; };
  hold('&#9664;', 'l'); hold('FIRE', 'f'); hold('&#9654;', 'r');
  row.querySelectorAll('.mgb').forEach(b => { b.style.minWidth = '64px'; });
  host.el.appendChild(row);
  cv.addEventListener('pointerdown', e => { e.preventDefault(); touchX = (e.clientX - cv.getBoundingClientRect().left) / cv.getBoundingClientRect().width * W; keys.f = true; if (over) again(); });
  cv.addEventListener('pointermove', e => { if (touchX == null) return; touchX = (e.clientX - cv.getBoundingClientRect().left) / cv.getBoundingClientRect().width * W; });
  const up = () => { touchX = null; keys.f = false; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', up);
  host.onKey((code, down) => { if (code === 'ArrowLeft' || code === 'KeyA') keys.l = down; else if (code === 'ArrowRight' || code === 'KeyD') keys.r = down; else if (['Space', 'ArrowUp', 'KeyW', 'KeyE', 'Enter'].includes(code)) { keys.f = down; if (down && over) again(); } });
  host.foot(host.touch ? 'Hold ◀ ▶ to move, FIRE to shoot — or drag on the screen' : '← → (A D) move · Space fire · Esc to walk away');
  const again = () => { if (!over || st.overT < 1) return; if (opt.credit && !opt.credit()) return; reset(); };
  const fire = () => { if (st.shots.length >= 2 || st.dead > 0) return; st.shots.push({ x: st.px, y: 206 }); blip(1200, 0.09, { to: 300, gain: 0.05 }); };
  host.onTick(dt => {
    st.t += dt;
    if (!over) {
      if (st.dead > 0) { st.dead -= dt; if (st.dead <= 0) { if (st.lives <= 0) { over = true; st.overT = 0; hi = Math.max(hi, st.score); blip(400, 0.9, { type: 'sawtooth', to: 60, gain: 0.06 }); } } }
      else {
        const sp = 150 * dt; if (touchX != null) st.px += clamp(touchX - st.px, -sp, sp); if (keys.l) st.px -= sp; if (keys.r) st.px += sp; st.px = clamp(st.px, 14, W - 14);
        cool -= dt; if (keys.f && cool <= 0) { fire(); cool = 0.32; }
      }
      // the horde marches: faster as it thins
      const alive = st.zs.filter(z => z.alive);
      st.stepT -= dt;
      if (st.stepT <= 0) {
        st.stepT = Math.max(0.06, 0.6 * alive.length / 21 - st.wave * 0.03); st.frame ^= 1;
        let minX = 1e9, maxX = -1e9; for (const z of alive) { minX = Math.min(minX, z.x); maxX = Math.max(maxX, z.x); }
        if ((st.dir > 0 && maxX + 30 > W - 6) || (st.dir < 0 && minX < 6)) { st.dir *= -1; for (const z of alive) z.y += 8; } else for (const z of alive) z.x += st.dir * 6;
        blip([98, 87, 78, 73][st.note++ % 4], 0.09, { type: 'triangle', gain: 0.09 });
        if (alive.some(z => z.y > 176)) { st.lives = 0; st.dead = 1.2; boomAt(st.px, 212); }
      }
      // they spit
      if (alive.length && Math.random() < dt * (0.9 + st.wave * 0.25)) { const cols = {}; for (const z of alive) if (!cols[z.x] || cols[z.x].y < z.y) cols[z.x] = z; const ks = Object.values(cols), z = ks[Math.floor(Math.random() * ks.length)]; st.spit.push({ x: z.x + 12, y: z.y + 16 }); }
      // the bat across the top
      st.batT -= dt; if (st.batT <= 0 && !st.bat) { st.bat = { x: -20, d: 1 }; if (Math.random() < 0.5) { st.bat.x = W + 20; st.bat.d = -1; } st.batT = 12 + Math.random() * 10; }
      if (st.bat) { st.bat.x += st.bat.d * 60 * dt; if (Math.floor(st.t * 8) % 2) blip(st.bat.d > 0 ? 1400 : 1100, 0.04, { type: 'sine', gain: 0.015 }); if (st.bat.x < -30 || st.bat.x > W + 30) st.bat = null; }
      for (const s of st.shots) { s.y -= 300 * dt;
        for (const z of alive) if (z.alive && s.x > z.x && s.x < z.x + 24 && s.y > z.y && s.y < z.y + 16) { z.alive = false; s.y = -99; st.score += [30, 20, 20, 10, 10][z.row] || 10; boomAt(z.x + 12, z.y + 8); hiss(900, 0.7, 0.12, 0.08); }
        if (st.bat && Math.abs(s.x - st.bat.x - 8) < 10 && s.y < 22 && s.y > 6) { st.score += 100; boomAt(st.bat.x + 8, 14); st.bat = null; s.y = -99; blip(600, 0.4, { to: 2000, gain: 0.05 }); }
        for (const b of st.bunk) if (b.hp > 0 && s.x > b.x && s.x < b.x + 6 && s.y > b.y && s.y < b.y + 6) { b.hp--; s.y = -99; } }
      st.shots = st.shots.filter(s => s.y > 0);
      for (const s of st.spit) { s.y += (90 + st.wave * 10) * dt;
        for (const b of st.bunk) if (b.hp > 0 && s.x > b.x && s.x < b.x + 6 && s.y > b.y && s.y < b.y + 6) { b.hp--; s.y = 999; }
        if (st.dead <= 0 && s.y > 204 && s.y < 218 && Math.abs(s.x - st.px) < 13) { s.y = 999; st.lives--; st.dead = 1.3; boomAt(st.px, 210); hiss(300, 0.5, 0.6, 0.14, { type: 'lowpass' }); blip(200, 0.5, { type: 'sawtooth', to: 50, gain: 0.06 }); } }
      st.spit = st.spit.filter(s => s.y < H);
      if (!alive.length) { nextWave(); blip(523, 0.1, { gain: 0.05 }); blip(659, 0.1, { gain: 0.05, delay: 0.1 }); blip(784, 0.2, { gain: 0.05, delay: 0.2 }); }
    } else st.overT += dt;
    for (const b of st.boom) b.t += dt; st.boom = st.boom.filter(b => b.t < 0.4);
    draw();
  });
  function boomAt(px, py) { st.boom.push({ x: px, y: py, t: 0 }); }
  function draw() {
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#123'; for (let i = 0; i < 40; i++) x.fillRect((i * 73) % W, (i * 41 + Math.floor(st.t * 6)) % 180, 1, 1);
    x.font = '10px "Courier New", monospace'; x.textBaseline = 'top'; x.fillStyle = '#e8f4ff'; x.fillText('SCORE ' + String(st.score).padStart(5, '0'), 6, 4); x.fillText('HI ' + String(Math.max(hi, st.score)).padStart(5, '0'), W / 2 - 26, 4); x.fillText('WAVE ' + st.wave, W - 54, 4);
    for (const z of st.zs) if (z.alive) sprite(x, st.frame ? 'z1' : 'z0', z.x, z.y, 2, z.row === 0 ? '#c8ff6a' : null);
    if (st.bat) sprite(x, 'bat', st.bat.x, 10, 2);
    for (const b of st.bunk) if (b.hp > 0) { x.fillStyle = ['#000', '#6a5a30', '#9a8040', '#c8a860'][b.hp]; x.fillRect(b.x, b.y, 6, 6); }
    x.fillStyle = '#fff'; for (const s of st.shots) x.fillRect(s.x - 1, s.y, 2, 6);
    x.fillStyle = '#9aff4a'; for (const s of st.spit) { x.fillRect(s.x - 1, s.y, 3, 3); x.fillRect(s.x + (Math.floor(s.y / 4) % 2 ? 1 : -2), s.y + 3, 2, 3); }
    if (st.dead <= 0 || Math.floor(st.t * 10) % 2) if (!over) sprite(x, 'pl', st.px - 13, 206, 2, st.dead > 0 ? '#ff4a4a' : null);
    for (const b of st.boom) { x.strokeStyle = `rgba(255,${180 - b.t * 300},60,${1 - b.t * 2.4})`; x.lineWidth = 2; x.beginPath(); x.arc(b.x, b.y, 4 + b.t * 30, 0, TAU); x.stroke(); }
    x.fillStyle = '#4a4'; x.fillRect(0, 222, W, 1);
    for (let i = 0; i < st.lives; i++) sprite(x, 'pl', 6 + i * 22, 226, 1);
    if (over) { x.fillStyle = 'rgba(0,0,0,.6)'; x.fillRect(40, 80, W - 80, 80); x.fillStyle = '#ff4a4a'; x.font = 'bold 22px "Courier New", monospace'; x.textAlign = 'center'; x.fillText('GAME OVER', W / 2, 90); x.font = '11px "Courier New", monospace'; x.fillStyle = '#e8f4ff'; x.fillText(`SCORE ${st.score}   HI ${hi}`, W / 2, 118); if (Math.floor(st.t * 2) % 2) x.fillText(host.touch ? 'TAP FIRE TO PLAY AGAIN' : 'FIRE TO PLAY AGAIN', W / 2, 138); x.textAlign = 'left'; }
  }
  const btn = host.button('Done', () => host.close({ score: Math.max(st.score, 0), hi: Math.max(hi, st.score), over })); btn.style.flex = '0 1 90px'; btn.style.minWidth = '72px'; row.appendChild(btn);   // (in the same row: it all fits a landscape phone)
  return { get score() { return st.score; }, get over() { return over; }, reset };
}
// the attract screen on the cabinets (while you're near)
let scrT = 0, scrF = 0;
function screensTick(dt) {
  const list = placedOf('arcade'); if (!list.length) return;
  const S = A.P && A.P.s; if (!S) return;
  const near = list.some(r => Math.hypot(r.x - S.pos.x, r.z - S.pos.z) < 14); const pw = (A.world.powerOn ?? 1) > 0;
  const M = mats();
  if (!pw) { if (M.screen.color.getHex() !== 0x050505) { M.screen.color.setHex(0x050505); M.marquee.emissiveIntensity = 0; } return; }
  if (M.screen.color.getHex() !== 0xffffff) { M.screen.color.setHex(0xffffff); M.marquee.emissiveIntensity = 0.95; }
  if (!near || (scrT -= dt) > 0) return; scrT = 0.12; scrF++;
  const t = TXC.arcScreen, x = t.userData.cv.getContext('2d'), w = 256, h = 192;
  x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
  const ph = Math.floor(scrF / 60) % 2;
  if (ph === 0) {
    x.fillStyle = '#ffe14a'; x.font = 'bold 34px Impact, sans-serif'; x.textAlign = 'center'; x.fillText('DEAD ZONE', w / 2, 52);
    for (let i = 0; i < 5; i++) sprite(x, scrF % 4 < 2 ? 'z0' : 'z1', 24 + i * 44 + Math.sin(scrF / 8) * 8, 76, 2);
    x.fillStyle = '#e8f4ff'; x.font = '13px "Courier New", monospace'; if (scrF % 8 < 5) x.fillText('INSERT COIN', w / 2, 140);
    x.fillStyle = '#7dff5a'; x.fillText('HI ' + String(Math.max(0, ...list.map(r => r.hi || 0), 1500)).padStart(5, '0'), w / 2, 166);
  } else {
    x.fillStyle = '#e8f4ff'; x.font = '12px "Courier New", monospace'; x.textAlign = 'center'; x.fillText('- SCORE TABLE -', w / 2, 30);
    [['z0', '#c8ff6a', '30'], ['z1', null, '20'], ['z0', null, '10'], ['bat', null, '???']].forEach(([s, c2, p], i) => { sprite(x, s, 70, 48 + i * 30, 2, c2); x.textAlign = 'left'; x.fillStyle = '#e8f4ff'; x.fillText('= ' + p + ' PTS', 110, 54 + i * 30); });
    sprite(x, 'pl', w / 2 - 13 + Math.sin(scrF / 10) * 60, 172, 2);
  }
  t.needsUpdate = true;
}
function arcadeStart(c) {
  const rec = c.rec, out = c.G.phase === 'outbreak';
  const piv = { x: rec.px, z: rec.pz };
  c.pose('stand', { at: { x: rec.x, z: rec.z, y: 1.3, yaw: rec.yaw + PI, floorY: rec.y0 }, pivot: piv, stand: piv,
    prompt: () => ({ label: 'Play DEAD ZONE again', sub: (out ? 'free play — the coin door\'s hanging open' : 'Z 1 Lux a game') + ' · walk off to stop', go: () => arcadePlay(c, rec) }) });
  const [jx, jz] = rec.F(-0.14, 0.33), [bx, bz] = rec.F(0.1, 0.34);
  c.hands(-1, { x: jx, y: rec.y0 + 1.07, z: jz }, { inT: 0.45, hold: Infinity, curl: 0.95 });
  c.hands(1, { x: bx, y: rec.y0 + 1.0, z: bz }, { inT: 0.5, hold: Infinity, curl: 0.4 });
  c.later(() => arcadePlay(c, rec), 0.55);
}
function arcadePay(c) {
  if (c.G.phase === 'outbreak') return true;
  const G = c.G; if ((G.inv.zlux || 0) < 1) { c.think('Out of zLux. Not even for one game.', 2.5); return false; }
  G.inv.zlux -= 1; blip(2600, 0.06, { type: 'sine', gain: 0.05 }); blip(3300, 0.08, { type: 'sine', gain: 0.04, delay: 0.09 }); c.sound('r/keys', c.at, { n: 7, gain: 0.25, rate: 1.7 }); return true;
}
function arcadePlay(c, rec) {
  if (!c.posed()) return;
  if (!arcadePay(c)) return;
  c.noise(c.at, c.G.phase === 'outbreak' ? 7 : 3);
  c.minigame(host => arcadeGame(host, { hi: rec.hi || 0, credit: () => arcadePay(c) }), { title: 'DEAD ZONE' }).then(res => {
    if (!res) return;
    const nb = res.score > (rec.hi || 0); rec.hi = Math.max(rec.hi || 0, res.hi || 0);
    if (res.score > 0) c.toast(`DEAD ZONE: ${res.score}${nb ? ' — new high score!' : ''}`, nb ? 'good' : 'grey');
    if (res.score >= 1000) c.buff('goodmood', 90, { label: 'Good mood', heal: 0.12, stamina: 1.5 });
  });
}

// ============================================================================================================ VENDING
// tap a slot (or 1–6), pay, the coil turns and it drops in the tray. ~1 in 9 it sticks: bump the machine (loud).
const VSLOT = [['soda', 6], ['soda', 6], ['water', 8], ['juice', 6], ['chips', 5], ['bar', 6]];
export function vendGame(host, opt = {}) {
  const G = opt.G, st = opt.state; st.stock ||= VSLOT.map(() => 2 + Math.floor(Math.random() * 3));
  const css = `display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;width:100%;padding:10px;box-sizing:border-box;border-radius:8px;background:linear-gradient(#20262e,#101418);border:2px solid #4a5a6a;box-shadow:inset 0 0 30px rgba(120,200,255,.15)`;
  const wrap = document.createElement('div'); wrap.style.cssText = 'display:flex;flex-direction:column;gap:8px;width:100%;align-items:stretch';
  const sty = document.createElement('style'); sty.textContent = '#actGame .vslot svg, #actGame .vtray svg { width: 100%; height: 100%; display: block; } #actGame .vslot:disabled { cursor: default; }'; wrap.appendChild(sty);
  const glass = document.createElement('div'); glass.style.cssText = css;
  const info = document.createElement('div'); info.style.cssText = 'font-size:14px;text-align:center;min-height:20px;color:#cfe8ff';
  const tray = document.createElement('div'); tray.className = 'vtray'; tray.style.cssText = 'height:40px;border-radius:6px;background:#0a0c0e;border:1px solid #333;display:flex;align-items:center;justify-content:center;gap:8px;color:#8a9;font-size:13px;overflow:hidden';
  tray.textContent = 'PUSH';
  wrap.append(info, glass, tray); host.el.appendChild(wrap);
  let busy = false, bought = [];
  const wallet = () => { info.innerHTML = `Z ${G.inv.zlux || 0} Lux in your wallet · tap a slot`; };
  const render = () => {
    glass.innerHTML = VSLOT.map(([id, p], i) => { const I = ITEMS[id] || {}, left = st.stock[i];
      return `<button class="vslot" data-i="${i}" ${left <= 0 || busy ? 'disabled' : ''} style="min-height:54px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:6px 4px;border-radius:6px;border:1px solid rgba(160,200,255,.35);background:rgba(255,255,255,${left > 0 ? '.07' : '.02'});color:#eef6ff;font:600 13px Oswald,system-ui,sans-serif;cursor:pointer;touch-action:manipulation;opacity:${left > 0 ? 1 : 0.45}">
        <span style="width:26px;height:26px;display:block">${icon(ITEM_ICON[id] || 'box')}</span><span style="overflow-wrap:anywhere">${esc(I.name || id)}</span><span style="font-size:11px;opacity:.8">${'AB'[Math.floor(i / 3)]}${i % 3 + 1} · Z ${p}${left > 0 ? '' : ' · empty'}</span></button>`; }).join('');
    for (const b of glass.querySelectorAll('button')) b.addEventListener('click', e => { e.preventDefault(); buy(+b.dataset.i); });
  };
  const drop = (i, id) => {
    const I = ITEMS[id] || {}; st.stock[i]--; bought.push(id);
    A.sound('r/metal_fall', opt.pos, { n: 5, gain: 0.45, rate: 1.35, ref: 2 });
    tray.innerHTML = `<span style="width:22px;height:22px;display:block;color:#eef6ff">${icon(ITEM_ICON[id] || 'box')}</span><span style="color:#eef6ff">${esc(I.name || id)} — yours</span>`;
    try { opt.addItem(id, 1); } catch { }
    busy = false; render(); wallet();
  };
  const buy = i => {
    if (busy) return; const [id, p] = VSLOT[i]; if (st.stock[i] <= 0) return;
    if ((G.inv.zlux || 0) < p) { info.innerHTML = `<b style="color:#ff8a7a">Need Z ${p} Lux</b> — you have Z ${G.inv.zlux || 0}`; A.SND.phoneErr && A.SND.phoneErr(); return; }
    G.inv.zlux -= p; busy = true; render();
    info.textContent = `${'AB'[Math.floor(i / 3)]}${i % 3 + 1} · ${(ITEMS[id] || {}).name || id}…`;
    // coins in, the motor, the coil turning
    for (let k = 0; k < Math.min(4, Math.ceil(p / 2)); k++) blip(2400 + k * 180, 0.05, { type: 'sine', gain: 0.05, delay: k * 0.09 });
    blip(95, 1.1, { type: 'sawtooth', gain: 0.05, delay: 0.35 }); hiss(400, 0.7, 1.1, 0.05, { delay: 0.35 });
    const stuck = Math.random() < 0.11;
    setTimeout(() => {
      if (!busy) return;
      if (!stuck) { drop(i, id); return; }
      info.innerHTML = '<b style="color:#ffd27a">It\'s stuck on the coil!</b>';
      const b = host.button('Bump the machine', () => { opt.bump && opt.bump(); bumps++; if (Math.random() < 0.5 || bumps >= 3) { b.remove(); drop(i, id); } else info.innerHTML = '<b style="color:#ffd27a">Still hanging there…</b>'; });
      let bumps = 0; host.el.appendChild(b);
    }, 1500);
  };
  host.onKey((code, down) => { if (!down) return; const n = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Digit6: 5 }[code]; if (n != null) buy(n); if (code === 'KeyE' || code === 'Enter') host.close({ bought }); });
  host.foot(host.touch ? 'Tap a slot to buy' : '1–6 or click a slot · E / Esc when you\'re done');
  wallet(); render();
  const done = host.button('Done', () => host.close({ bought })); host.el.appendChild(done);
}
function vendStart(c) {
  const at = c.at, out = (c.world.powerOn ?? 1) === 0;
  c.face(c.spot.rec.cx ?? at.x, c.spot.rec.cz ?? at.z);
  if (out) {
    // dark: rock it till something drops (once)
    c.anim('Push'); c.later(() => { c.sound('r/metal_hit', at, { n: 5, gain: 0.7 }); c.noise(at, 14); }, 0.35);
    c.later(() => { if (!c.state.rocked) { c.state.rocked = true; const id = ['soda', 'chips', 'bar'][Math.floor(Math.random() * 3)]; c.sound('r/metal_fall', at, { n: 5, gain: 0.5, rate: 1.3 }); c.addItem(id, 1); c.toast(`Something dropped — ${(ITEMS[id] || {}).name || id}`, 'good'); } else c.think('Nothing else is coming loose.', 2); }, 0.9);
    return;
  }
  const piv = (() => { const S = c.S; return { x: S.pos.x, z: S.pos.z }; })();
  c.pose('stand', { at: { yaw: Math.atan2(at.x - piv.x, at.z - piv.z) }, pivot: piv, stand: piv });
  c.hands(1, { x: at.x, y: at.y, z: at.z }, { inT: 0.35, hold: Infinity, curl: 0.3 });
  c.later(() => c.minigame(host => vendGame(host, { G: c.G, state: c.state, pos: at, addItem: (id, n) => c.addItem(id, n),
    bump: () => { c.sound('r/metal_hit', at, { n: 5, gain: 0.8 }); c.noise(at, 10); try { A.SND.hush && A.SND.hush(1); } catch { } } }), { title: 'zLux vending' }).then(res => {
    c.hands(1, null);
    if (res && res.bought && res.bought.length) {
      // down to the tray for it
      c.leave('use'); c.later(() => { c.anim('PickUp_Table'); c.later(() => A.SND.pickup && A.SND.pickup('item'), 0.6); }, 0.35);
      c.toast(`From the machine: ${res.bought.map(id => (ITEMS[id] || {}).name || id).join(', ')}`, 'good');
    } else c.leave('use');
  }), 0.35);
}

// ============================================================================================================ SET-UP
export default function setup(api) {
  A = api;
  // ---- the things, while the map builds
  A.onBuild('maple', K => { PLACED.maple = []; try { PLACED.maple.push(...buildDen(K)); } catch (e) { console.error('[act] games den', e); } });
  A.onBuild('desert', K => { PLACED.desert = []; try { PLACED.desert.push(...buildCafe(K)); } catch (e) { console.error('[act] games café', e); } });

  // ---- the pose for pool: you walk round the table between shots and bend over the cloth
  const lfV = V3();
  A.registerPose('cue', {
    enter: 0.55, exit: 0.45,
    apply(S, e, Z, dt) {
      const g = Z.opt.game; if (!g) return;
      const dx = g.px - Z.piv.x, dz = g.pz - Z.piv.z, d = Math.hypot(dx, dz), mv = Math.min(d, 1.4 * dt);
      if (d > 1e-4 && Z.t > 0.3) { Z.piv.x += dx / d * mv; Z.piv.z += dz / d * mv; }
      Z.yaw = dampAngle(Z.yaw, g.yaw, 6, dt);
      g.bendW = damp(g.bendW || 0, g.bend, 4, dt);
      lfV.set(Math.cos(Z.yaw), 0, -Math.sin(Z.yaw));
      const b = g.bendW * e;
      addTurn(S.B.Spine, lfV, 0.5 * b); addTurn(S.B.Spine1, lfV, 0.32 * b); addTurn(S.B.Spine2, lfV, 0.18 * b); addTurn(S.B.Neck, lfV, -0.5 * b); addTurn(S.B.Head, lfV, -0.25 * b);
      for (const N of ['Left', 'Right']) addTurn(S.B[N + 'Leg'], lfV, -0.1 * b);
    },
  });

  // ---- 56 · POOL
  A.registerSpot({
    id: 'games.pool', map: ['maple', 'desert'], radius: 2.3,
    where: () => placedOf('pool').map(r => ({ x: r.x, z: r.z, y: PT.H + 0.14, yaw: r.yaw, floorY: r.y0, rec: r })),
    label: c => c.rec.T.done || c.rec.T.balls.every(b => b.n === 0 || b.in) ? 'Rack up and play pool' : c.rec.T.shots ? 'Play pool (carry on)' : 'Play pool',
    sub: c => { const T = c.rec.T, left = T.balls.filter(b => b.n > 0 && !b.in).length; return T.shots && !T.done ? `${15 - left} of 15 down · ${T.shots} shots` : T.best != null ? `best: cleared in ${T.best} shots` : 'pot all fifteen'; },
    canUse: (G, P, c) => c.rec.T.moving ? 'Let the balls stop first.' : true,
    use: c => poolStart(c),
  });
  // ---- 57 · DARTS
  A.registerSpot({
    id: 'games.darts', map: ['maple', 'desert'], radius: 2.9,
    where: () => placedOf('darts').map(r => ({ x: r.x, z: r.z, y: r.cy, yaw: r.yaw + PI, floorY: r.y0, rec: r, obj: r.face })),
    label: 'Play darts',
    sub: c => c.rec.best != null ? `3 rounds of 3 · best ${c.rec.best}` : '3 rounds of 3 darts',
    use: c => dartsStart(c),
  });
  // ---- 14 · ARCADE
  A.registerSpot({
    id: 'games.arcade', map: '*', radius: 1.5,
    where: () => placedOf('arcade').map(r => ({ x: r.x, z: r.z, y: 1.3, yaw: r.yaw + PI, floorY: r.y0, rec: r, obj: r.mq })),
    label: 'Play DEAD ZONE',
    sub: c => (c.G.phase === 'outbreak' ? 'free play' : 'Z 1 Lux a game') + (c.rec.hi ? ` · high score ${c.rec.hi}` : ''),
    canUse: (G, P, c) => (c.world.powerOn ?? 1) === 0 ? 'Dead screen. No power.' : G.phase !== 'outbreak' && (G.inv.zlux || 0) < 1 ? 'INSERT COIN — you\'re out of zLux.' : true,
    use: c => arcadeStart(c),
  });
  // ---- 14 · VENDING: the machines that aren't the store's own (the prison dining hall's) — the keypad on the right
  A.registerSpot({
    id: 'games.vend', map: '*', radius: 1.3,
    where: W => W.containers.filter(c => /vending|snack machine/i.test(c.label || ''))   /* [act-i] the blue snack machine too */.map(c => { const yaw = c.yaw || 0, rx = Math.cos(yaw), rz = -Math.sin(yaw); return { x: c.x + rx * 0.28, z: c.z + rz * 0.28, y: 1.2, yaw: yaw + PI, floorY: c.floorY || 0, rec: { cx: c.x, cz: c.z, c } }; }),
    label: c => (c.world.powerOn ?? 1) === 0 ? 'Rock the dead vending machine' : 'Buy from the vending machine',
    sub: c => (c.world.powerOn ?? 1) === 0 ? 'loud — something might drop' : `takes zLux · you have Z ${c.G.inv.zlux || 0}`,
    use: c => vendStart(c),
  });

  // ---- every frame: the tables roll, the darts fly, the screens glow; tidy up when a game ends
  A.tick(dt => {
    try {
      if (!A.world || !PLACED[A.map]) return true;
      tablesTick(dt); dartsUpdate(dt); screensTick(dt);
      if (HUD && HUD.owner && A.G && A.G.state !== 'play') HUD.el.style.visibility = 'hidden'; else if (HUD) HUD.el.style.visibility = '';
    } catch (e) { console.error('[act] games tick', e); }
    return true;
  });
}
