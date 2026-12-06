// [w9] Zombie_Apocalypse — SURVIVOR CAMPS AND TRADERS (one on every map, up once the outbreak has started).
//
//  - THE CAMP: a fenced yard in an open spot — corrugated-iron and timber fence, a swinging double gate, three canvas
//    tents, a campfire with a pot on a tripod and log seats, a climbable watch platform, a trader's stall under a
//    tarp, the leader's map table, crates, barrels and sandbags. Built into the map's outbreak layer (merged geometry,
//    real colliders): it isn't there on the calm morning and appears as the town falls apart.
//  - THE PEOPLE: a leader, a trader, a cook at the pot, somebody on a log by the fire and two guards (one up on the
//    platform with a hunting rifle, one at the gate with a shotgun). Real bodies with their own looks (looks.js).
//    The guards really shoot the dead that come near the gate. People can die, and the camp remembers them: a grave
//    with their name outside the back fence, and the leader talks about them.
//  - THE TRADER: stock changes every day (buy for zLux, sell your spare things, swap item for item).
//  - THE LEADER: small jobs, one at a time — fetch medicine, clear the dead outside the gate, bring back somebody who
//    got lost (they follow you home and join the camp).
//  - A HORDE: when the night herd comes (events.js) and you're near, a pack of them hits the gate. They bang on it; if
//    it breaks they get in. Brace it (USE at the gate; boards and nails help), shoot them, keep the people alive.
//  - The compass shows the camp once you've found it.
// Online the host owns the camp (it runs the dead): the state rides in NET.shared.camp, the others ask the host.
// Saved with the run in G.stats.camp (so ?nosave=1 never writes it). Activities: js/act/camp.js.
import * as THREE from 'three';
import { Soldier } from './soldier.js';
import * as LOOKS from './looks.js';
import { styleFemale } from './hair.js';
import { ITEMS } from './loot.js';
import { icon, ITEM_ICON } from './icons.js';
import { C } from './state.js';
import { makeWeaponMesh } from './weapons.js';
import { rayUnits, damage } from './combat.js';
import { Z, wake } from './zombies.js';
import { findPath } from './people.js';
import * as NETX from './net.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

let A = null;                         // the activities API (js/act/core.js): world, G, P, SND, scene, camera, toast ...
const ZA = () => window.ZA || {};
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const pick = a => a[Math.floor(Math.random() * a.length)];
const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const mob = () => !!C.mobile;
const zl = n => `<span class="zl"><b>Z</b>&#8201;${n}&#8201;<b>Lux</b></span>`;
function seeded(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hashStr = s => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

// ---------------------------------------------------------------- where each map's camp goes (centre, yaw = the way the gate faces)
// Picked from open, flat, empty ground away from the start and the ending (checked again while the map is built: if
// something else now stands there, the nearest free place round it is used).
const SITES = {
  maple: [{ x: -46, z: -43, yaw: Math.PI }, { x: -56, z: -42, yaw: -Math.PI / 2 }, { x: -54, z: -56, yaw: Math.PI }],
  desert: [{ x: -82, z: 30, yaw: Math.PI / 2 }, { x: -82, z: -44, yaw: 0 }],
  prison: [{ x: 56, z: 62, yaw: Math.PI }, { x: -32, z: -44, yaw: 0 }],
  jungle: [{ x: -66, z: 62, yaw: Math.PI / 2 }, { x: -64, z: 66, yaw: 0 }],
  stadium: [{ x: 96, z: 40, yaw: 0 }, { x: -96, z: -66, yaw: 0 }],
};
const HW = 10, HD = 9, GATE = 1.75;   // the yard: ±HW (local x) by ±HD (local z); the gate opening is ±GATE wide on the +z side
const CAMP_NAMES = { maple: 'Hollow Creek Camp', desert: 'Dry Wash Camp', prison: 'Blackwater Yard', jungle: 'Rio Verde Camp', stadium: 'Harbor Lot Camp' };

// who lives here (by map: the same people every time you play that map)
const NAMES = { f: ['Rosa', 'Ellie', 'Dee', 'Marisol', 'June', 'Priya', 'Nadia', 'Kate', 'Bea', 'Iris'], m: ['Hank', 'Marcus', 'Tommy', 'Carl', 'Walt', 'Luis', 'Omar', 'Pete', 'Gus', 'Ray'] };
const ROLE_DEF = {
  lead: { title: 'camp leader', body: 'coach' },
  trade: { title: 'trader', body: 'michelle' },
  cook: { title: 'cook', body: 'michelle' },
  sit: { title: 'survivor', body: 'human' },
  watch: { title: 'lookout', body: 'butler' },
  gate: { title: 'gate guard', body: 'human' },
  sit2: { title: 'survivor', body: 'michelle' },
};
// stations in the camp's own frame (+z = out through the gate). y: height above the camp floor. ly: the way they face
const STN = {
  lead: { x: 5.6, z: -6.05, ly: 0, kind: 'stand', cust: [5.6, -4.1] },
  trade: { x: -8.35, z: 1.2, ly: Math.PI / 2, kind: 'stand', cust: [-6.55, 1.2] },
  cook: { x: 0.62, z: -0.72, ly: Math.atan2(-0.62, 0.72), kind: 'kneel' },
  sit: { x: -1.85, z: 0.25, ly: Math.PI / 2, kind: 'sit', seat: 0.44 },
  sit2: { x: 1.85, z: 0.45, ly: -Math.PI / 2, kind: 'sit', seat: 0.44 },
  watch: { x: 6.8, z: 6.95, ly: 0, kind: 'guard', y: 4.0, gun: 'sniper', range: 30 },
  gate: { x: -2.75, z: 7.55, ly: 0.15, kind: 'guard', gun: 'shotgun', range: 13 },
};
const TOWER = { x: 6.8, z: 5.8 };
const LOGS = [{ x: -1.9, z: 0.25, ly: Math.PI / 2, len: 1.9, along: 'z' }, { x: 1.9, z: 0.45, ly: -Math.PI / 2, len: 1.9, along: 'z' }, { x: 0.1, z: 1.95, ly: Math.PI, len: 1.9, along: 'x' }];

// ---------------------------------------------------------------- the trader's catalogue: [id, base price, max stock]
const CAT = [['water', 9, 5], ['soda', 7, 4], ['beans', 11, 4], ['soup', 11, 4], ['bar', 7, 5], ['bread', 7, 3], ['apple', 4, 5], ['chips', 5, 4],
  ['bandage', 13, 4], ['pills', 18, 3], ['antibiotics', 36, 2], ['medkit', 48, 1], ['splint', 16, 2],
  ['ammo9', 26, 3, 8], ['shells', 30, 2, 5], ['rifleAmmo', 40, 2, 5], ['bolts', 30, 1, 4], ['arrows', 26, 1, 4],
  ['battery', 10, 4], ['molotov', 22, 2], ['firecracker', 14, 2], ['flares', 24, 1, 2], ['cloth', 5, 4], ['fuel', 14, 3], ['nails', 6, 4], ['boards', 9, 4], ['lockpick', 20, 1]];
const SELL = { water: 4, soda: 3, juice: 3, beans: 5, soup: 5, bar: 3, bread: 3, apple: 2, chips: 2, cereal: 5, dates: 3, bandage: 6, pills: 8, antibiotics: 16, medkit: 22, splint: 7,
  ammo9: 1, shells: 3, rifleAmmo: 4, bolts: 4, arrows: 3, battery: 4, bottle: 1, molotov: 9, firecracker: 6, flares: 6, cloth: 2, fuel: 6, nails: 2, boards: 4, lockpick: 8, pins: 1 };
const SWAPS = [[['bandage', 3], ['medkit', 1]], [['beans', 2], ['ammo9', 10]], [['water', 2], ['shells', 4]], [['cloth', 2], ['bandage', 1]], [['bottle', 2], ['molotov', 1]], [['chips', 3], ['water', 1]],
  [['pills', 2], ['antibiotics', 1]], [['battery', 2], ['flares', 1]], [['soda', 3], ['bar', 2]], [['boards', 2], ['nails', 3]], [['ammo9', 15], ['rifleAmmo', 5]], [['fuel', 2], ['molotov', 1]]];
const MEDS = [['medkit', 1], ['antibiotics', 1], ['bandage', 2], ['pills', 2], ['splint', 2]];

// ---------------------------------------------------------------- state: SH (shared, the host's) + L (this player's own)
const freshSH = () => ({ v: 0, day: 0, sold: {}, swp: {}, gate: { hp: 100, open: 0, broken: 0 }, dead: [], joined: [], job: null, horde: null, done: 0, hordeDay: 0 });
let SH = freshSH();
const L = { found: false, runId: -1, jobT: 40, hordeT: 0, tick: 0, pubT: 0, lastDay: -1 };
const online = () => !!(A && A.mp);
const NETM = NETX;   // net.js
const client = () => online() && NETM && NETM.isClient();
const host = () => !online() || (NETM && !NETM.isClient());
const myId = () => (online() && NETM ? NETM.localId : 0);
function publish() { SH.v++; if (online() && !client() && NETM) NETM.shared.camp = JSON.parse(JSON.stringify(SH)); keepSave(); }
function keepSave() {
  const G = A && A.G; if (!G || !G.stats || client()) { if (G && G.stats) (G.stats.camp ||= {}).found = L.found; return; }
  G.stats.camp = { found: L.found, day: SH.day, sold: SH.sold, swp: SH.swp, dead: SH.dead, joined: SH.joined, done: SH.done, gate: SH.gate.hp, broken: SH.gate.broken, hordeDay: SH.hordeDay };
}

// ---------------------------------------------------------------- the site (chosen while the map is built)
let SITE = null;     // { x, z, yaw, gy, c, s, name, chaos }
const VIS = { built: false, gate: null, figs: [], light: null, fireSnd: null, sizzle: null, graves: [], graveN: 0, markEl: null, lostFig: null, cookT: 0 };
const toW = (lx, lz) => [SITE.x + lx * SITE.c + lz * SITE.s, SITE.z - lx * SITE.s + lz * SITE.c];
const toL = (x, z) => { const dx = x - SITE.x, dz = z - SITE.z; return [dx * SITE.c - dz * SITE.s, dx * SITE.s + dz * SITE.c]; };
const inside = (x, z, pad = 0) => { if (!SITE) return false; const [lx, lz] = toL(x, z); return Math.abs(lx) < HW - pad && Math.abs(lz) < HD - pad; };
export const site = () => SITE;
export const shown = () => !!(SITE && SITE.chaos && SITE.chaos.shown);
export const isFound = () => L.found;

function chooseSite(K, map) {
  const W = K.W, list = SITES[map] || [];
  const bd = W.bounds || { x0: -120, z0: -120, x1: 120, z1: 120 };
  const boxes = (W.boxes || []).filter(b => !b.off && b.y1 > 0.25);
  // the whole yard, the stakes out front and the graves out back must be clear of anything solid and of houses
  const ok = (x, z, yaw) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    if (x - 16 < bd.x0 || x + 16 > bd.x1 || z - 16 < bd.z0 || z + 16 > bd.z1) return false;
    for (const b of boxes) { const dx = b.x - x, dz = b.z - z; if (dx * dx + dz * dz > 600) continue; const lx = dx * c - dz * s, lz = dx * s + dz * c, rr = Math.hypot(b.hx, b.hz); if (Math.abs(lx) < HW + 0.5 + rr && lz < HD + 2 + rr && lz > -HD - 3 - rr) return false; }
    for (const H of W.houses || []) if (H && Math.hypot(H.x - x, H.z - z) < 20) return false;
    return true;
  };
  for (const s0 of list) {
    if (ok(s0.x, s0.z, s0.yaw)) return s0;
    for (let r = 2; r <= 16; r += 2) for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, x = s0.x + Math.cos(a) * r, z = s0.z + Math.sin(a) * r; if (ok(x, z, s0.yaw)) return { ...s0, x, z }; }
  }
  if (list.length) console.warn('[camp] no clear ground at the picked spots: using the first anyway');
  return list[0] || null;   // (the hand-picked spot, even crowded: better a camp than none)
}

// ---------------------------------------------------------------- textures (small canvases: phones too)
let TEX = null;
function textures(K) {
  if (TEX) return TEX;
  const T = K.THREE, ctex = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t; };
  const noise = (g, w, h, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3); } };
  // corrugated iron: ribs, rust runs from the nail holes, old paint
  const iron = (base, rust) => ctex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { const gr = g.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, 'rgba(0,0,0,.28)'); gr.addColorStop(0.45, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(0,0,0,.28)'); g.fillStyle = gr; g.fillRect(x, 0, 16, h); }
    for (let i = 0; i < 26; i++) { const x = Math.random() * w, y = Math.random() * h * 0.6, L = 20 + Math.random() * 90; const gr = g.createLinearGradient(0, y, 0, y + L); gr.addColorStop(0, rust); gr.addColorStop(1, 'rgba(120,50,20,0)'); g.fillStyle = gr; g.fillRect(x, y, 3 + Math.random() * 6, L); }
    g.fillStyle = 'rgba(40,20,10,.5)'; for (let x = 8; x < w; x += 32) { g.fillRect(x, 10, 3, 3); g.fillRect(x, h - 14, 3, 3); }
    noise(g, w, h, 900, 0.08);
  });
  const canvas = col => ctex(256, 256, (g, w, h) => {
    g.fillStyle = col; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.03})`; g.fillRect(0, y, w, 1); }
    for (let x = 0; x < w; x += 2) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.03})`; g.fillRect(x, 0, 1, h); }
    g.strokeStyle = 'rgba(30,25,15,.35)'; g.lineWidth = 2; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(0, h * 0.5); g.lineTo(w, h * 0.5); g.stroke(); g.setLineDash([]);
    for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(40,30,15,${0.05 + Math.random() * 0.12})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 8 + Math.random() * 30, 5 + Math.random() * 18, Math.random() * 3, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(60,40,20,.25)'; g.fillRect(0, h - 26, w, 26);   // mud splashed up the hem
  });
  const sign = ctex(512, 128, (g, w, h) => {
    g.fillStyle = '#6b5236'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 32) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, y, w, 2); } noise(g, w, h, 600, 0.12);
    g.fillStyle = '#efe7d2'; g.font = 'bold 52px "Marker Felt", "Comic Sans MS", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SAFE CAMP', w / 2, 46);
    g.font = 'bold 26px "Marker Felt", Impact, sans-serif'; g.fillStyle = '#d8402a'; g.fillText('NO BITES · TRADE · WORK FOR FOOD', w / 2, 98);
  });
  const map = ctex(256, 256, (g, w, h) => {
    g.fillStyle = '#e8dfc4'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(90,70,40,.5)'; g.lineWidth = 1; for (let i = 0; i < w; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
    g.strokeStyle = '#7a6a50'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 140); g.bezierCurveTo(80, 120, 160, 170, 256, 130); g.moveTo(120, 0); g.lineTo(130, 256); g.stroke();
    g.fillStyle = '#c0281a'; for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(30 + Math.random() * 200, 30 + Math.random() * 200, 5, 0, 7); g.fill(); }
    g.strokeStyle = '#c0281a'; g.lineWidth = 3; g.beginPath(); g.arc(150, 110, 26, 0, 7); g.stroke(); g.font = 'bold 18px sans-serif'; g.fillStyle = '#2a2a2a'; g.fillText('CAMP', 128, 150);
  });
  TEX = { ironR: iron('#8a8476', 'rgba(150,70,25,.55)'), ironB: iron('#6e7a80', 'rgba(140,70,30,.5)'), tentG: canvas('#5f6a48'), tentT: canvas('#8a7a5a'), tentB: canvas('#3f5068'), tarp: canvas('#2f5f8a'), sign, map };
  return TEX;
}

// ---------------------------------------------------------------- building it (act/core.js onBuild: before the map is merged)
export function build(K, map) {
  const s0 = chooseSite(K, map); if (!s0) return;
  const W = K.W, T = K.THREE, MAT = K.MAT;
  const gy = (W.groundY ? W.groundY(s0.x, s0.z, 0) : 0) || 0;
  SITE = { x: s0.x, z: s0.z, yaw: s0.yaw, gy, c: Math.cos(s0.yaw), s: Math.sin(s0.yaw), name: CAMP_NAMES[map] || 'Survivor Camp', map };
  const X = textures(K), Y = SITE.yaw;
  const mat = (k, col, o = {}) => (MAT && MAT[k]) || new T.MeshStandardMaterial({ color: col, roughness: 0.85, ...o });
  const std = o => new T.MeshStandardMaterial({ roughness: 0.85, ...o });
  const M = {
    timber: mat('timber', 0x7a5a3a), timberD: mat('timberDark', 0x4a3a2a), plank: mat('plank', 0x8a6a42), dark: mat('darkMetal', 0x2a2c30), rust: mat('rust', 0x7a4a2a),
    ironR: std({ map: X.ironR, metalness: 0.45, roughness: 0.6 }), ironB: std({ map: X.ironB, metalness: 0.45, roughness: 0.6 }), sand: std({ color: 0x9a8a62, roughness: 1 }),
    tentG: std({ map: X.tentG, side: T.DoubleSide }), tentT: std({ map: X.tentT, side: T.DoubleSide }), tentB: std({ map: X.tentB, side: T.DoubleSide }), tarp: std({ map: X.tarp, side: T.DoubleSide, roughness: 0.7 }),
    rock: mat('rock', 0x6a6660), ash: std({ color: 0x1c1a18, roughness: 1 }), ember: std({ color: 0x3a1a08, emissive: 0xff5a10, emissiveIntensity: 1.4 }), pot: std({ color: 0x2a2a2a, metalness: 0.7, roughness: 0.45 }),
    barrelB: std({ color: 0x2a4a6a, metalness: 0.4, roughness: 0.55 }), barrelR: std({ color: 0x8a2a1a, metalness: 0.4, roughness: 0.55 }), sign: std({ map: X.sign, roughness: 0.8 }), map: std({ map: X.map, roughness: 0.9 }),
    crate: mat('crate', 0x7a5a32), rope: std({ color: 0xb8a070, roughness: 1 }), radio: std({ color: 0x3a3a32, roughness: 0.6, metalness: 0.3 }),
  };
  const G1 = new T.BoxGeometry(1, 1, 1), CY = new T.CylinderGeometry(0.5, 0.5, 1, 10), CY6 = new T.CylinderGeometry(0.5, 0.5, 1, 6), SPH = new T.IcosahedronGeometry(0.5, 0);
  // a local-frame mesh merged into the town: (geo, mat, lx, y, lz, local yaw, size x, y, z, rx, rz)
  const put = (geo, m, lx, y, lz, ly = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0, sh = true) => { const [x, z] = toW(lx, lz); K.xadd(geo, m, K.mat4(x, gy + y, z, Y + ly, sx, sy, sz, rx, rz), sh); };
  // a beam from a to b (local [x, y, z]), w x h thick
  const va = V(), vb = V(), ax = V(), ay = V(), az = V(), UP = V(0, 1, 0), XX = V(1, 0, 0);
  const beam = (a, b, w, h, m) => {
    const [ax0, az0] = toW(a[0], a[2]), [bx0, bz0] = toW(b[0], b[2]);
    va.set(ax0, gy + a[1], az0); vb.set(bx0, gy + b[1], bz0); az.subVectors(vb, va); const Lb = az.length(); az.divideScalar(Lb);
    ax.crossVectors(Math.abs(az.y) > 0.99 ? XX : UP, az).normalize(); ay.crossVectors(az, ax);
    const m4 = new T.Matrix4().makeBasis(ax.multiplyScalar(w), ay.multiplyScalar(h), az.multiplyScalar(Lb)); m4.setPosition(va.add(vb).multiplyScalar(0.5));
    K.xadd(G1, m, m4, true);
  };
  const solid = (lx, lz, hx, hz, y1, surf = 'wood', ly = 0, y0 = 0, extra = {}) => { const [x, z] = toW(lx, lz); return K.solid(x, z, hx, hz, Y + ly, gy + y1, surf, gy + y0, extra); };
  const decks0 = W.decks ? W.decks.length : 0;
  SITE.chaos = K.chaos(SITE.x, SITE.z, () => {
    if (K.paint) { K.paint(SITE.x, SITE.z, 9, 'dirt', 0.55); const [fx, fz] = toW(0, 0); K.paint(fx, fz, 3, 'dark', 0.5); const [gx, gz] = toW(0, HD + 2); K.paint(gx, gz, 3.5, 'mud', 0.5); }
    // ---- the fence: posts every ~2.5 m, corrugated sheets (two colours, a little crooked), rails, a plank cap ----
    const runs = [[[-HW, -HD], [HW, -HD]], [[HW, -HD], [HW, HD]], [[-HW, HD], [-HW, -HD]], [[-HW, HD], [-GATE - 0.1, HD]], [[GATE + 0.1, HD], [HW, HD]]];
    let k = 0;
    for (const [a, b] of runs) {
      const Lr = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(Lr / 2.5)), dx = (b[0] - a[0]) / Lr, dz = (b[1] - a[1]) / Lr, ly = Math.atan2(dz, dx) * -1;
      for (let i = 0; i <= n; i++) { const t = i / n, px = a[0] + (b[0] - a[0]) * t, pz = a[1] + (b[1] - a[1]) * t; put(G1, M.timberD, px, 1.2, pz, ly, 0.16, 2.4, 0.16); }
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, px = a[0] + (b[0] - a[0]) * t, pz = a[1] + (b[1] - a[1]) * t, seg = Lr / n;
        const out = 0.09, ox = -dz * out, oz = dx * out;   // the sheets on the outside face of the rails
        const crook = ((k * 37) % 7 - 3) * 0.012, hgt = 2.05 + ((k * 13) % 5) * 0.04; k++;
        put(G1, k % 3 === 0 ? M.plank : (k % 2 ? M.ironR : M.ironB), px + ox, 0.08 + hgt / 2, pz + oz, ly, seg + 0.06, hgt, 0.025, crook, 0);
        put(G1, M.timber, px, 0.55, pz, ly, seg, 0.09, 0.06); put(G1, M.timber, px, 1.75, pz, ly, seg, 0.09, 0.06);
      }
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      solid(mx, mz, Lr / 2 + 0.08, 0.14, 2.3, 'metal', ly);
    }
    // sharpened stakes leaning out in front of the fence (the dead walk onto them, not over)
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) { const px = sx * (GATE + 2.2 + i * 2.4); beam([px, 0, HD + 1.0], [px, 1.25, HD + 0.25], 0.08, 0.08, M.timber); beam([px - 0.5, 0, HD + 0.9], [px + 0.5, 0.95, HD + 0.3], 0.07, 0.07, M.timber); }
    // ---- the gate posts, a cross-beam and the sign ----
    for (const sx of [-1, 1]) { put(G1, M.timberD, sx * (GATE + 0.12), 1.45, HD, 0, 0.24, 2.9, 0.24); solid(sx * (GATE + 0.12), HD, 0.13, 0.13, 2.9, 'wood'); }
    put(G1, M.timberD, 0, 2.95, HD, 0, GATE * 2 + 0.6, 0.18, 0.2);
    { const [x, z] = toW(0, HD + 0.12); const sg = new T.Mesh(new T.PlaneGeometry(2.6, 0.65), M.sign); sg.position.set(x, gy + 3.35, z); sg.rotation.y = Y; sg.castShadow = true; K.level.add(sg); }
    put(G1, M.timberD, 0, 3.35, HD + 0.06, 0, 2.7, 0.72, 0.05);
    for (const sx of [-1, 1]) beam([sx * 1.2, 3.0, HD], [sx * 1.2, 3.7, HD], 0.02, 0.02, M.rope);
    // ---- the gate: two leaves that really swing (moved every frame; colliders follow) ----
    const leaves = [];
    for (const sx of [-1, 1]) {
      const g = new T.Group(); const [hx, hz] = toW(sx * GATE, HD); g.position.set(hx, gy, hz); g.rotation.y = Y; K.level.add(g);
      const inner = new T.Group(); g.add(inner);
      const pl = (m, x, y, z, w, h, d, rz = 0) => { const o = new T.Mesh(G1, m); o.position.set(x, y, z); o.scale.set(w, h, d); o.rotation.z = rz; o.castShadow = o.receiveShadow = true; inner.add(o); return o; };
      const Lg = GATE - 0.04, dir = -sx;   // the leaf runs from the hinge toward the middle
      for (let i = 0; i < 6; i++) pl(i % 2 ? M.plank : M.timber, dir * (0.14 + i * (Lg - 0.14) / 6 + (Lg - 0.14) / 12), 1.08, 0, (Lg - 0.14) / 6 - 0.015, 2.0, 0.045);
      pl(M.timberD, dir * Lg / 2, 0.3, 0.04, Lg, 0.12, 0.05); pl(M.timberD, dir * Lg / 2, 1.85, 0.04, Lg, 0.12, 0.05);
      pl(M.timberD, dir * Lg / 2, 1.08, 0.045, Math.hypot(Lg, 1.55), 0.1, 0.05, Math.atan2(1.55, Lg) * -dir);
      pl(M.dark, dir * 0.08, 0.5, 0.06, 0.18, 0.05, 0.02); pl(M.dark, dir * 0.08, 1.65, 0.06, 0.18, 0.05, 0.02);   // hinges
      if (sx > 0) pl(M.dark, dir * (Lg - 0.06), 1.1, 0.07, 0.2, 0.06, 0.05);   // the latch bar
      // [w9] one mesh per material per leaf (a handful of draw calls, not two dozen)
      { const by = new Map(); for (const o of [...inner.children]) { o.updateMatrix(); const gg = o.geometry.clone().applyMatrix4(o.matrix); (by.get(o.material) || by.set(o.material, []).get(o.material)).push(gg); inner.remove(o); }
        for (const [m, list] of by) { const mg = mergeGeometries(list, false); if (!mg) continue; const o = new T.Mesh(mg, m); o.castShadow = o.receiveShadow = true; inner.add(o); } }
      const [bx, bz] = toW(sx * (GATE / 2 + 0.02), HD); const box = K.solid(bx, bz, GATE / 2, 0.08, Y, gy + 2.1, 'wood', gy);
      leaves.push({ g, inner, sx, box, a: 0 });
    }
    VIS.gate = { leaves };
    // ---- tents (canvas A-frames on poles, guy ropes, a door flap), along the back ----
    const tent = (lx, lz, ly, w, d, h, m) => {
      const hw = w / 2, hd = d / 2, geo = new T.BufferGeometry();
      const p = [-hw, 0, -hd, 0, h, -hd, 0, h, hd, -hw, 0, -hd, 0, h, hd, -hw, 0, hd, hw, 0, -hd, hw, 0, hd, 0, h, hd, hw, 0, -hd, 0, h, hd, 0, h, -hd, -hw, 0, -hd, hw, 0, -hd, 0, h, -hd];
      const uv = [0, 0, 1, 0, 1, 2, 0, 0, 1, 2, 0, 2, 0, 0, 0, 2, 1, 2, 0, 0, 1, 2, 1, 0, 0, 0, 1, 0, 0.5, 0.8];
      geo.setAttribute('position', new T.Float32BufferAttribute(p, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals();
      put(geo, m, lx, 0, lz, ly);
      // the door end: two flaps, one tied back
      const fl = new T.BufferGeometry(); fl.setAttribute('position', new T.Float32BufferAttribute([-hw, 0, hd, 0, h, hd, -hw * 0.35, 0, hd + 0.35], 3)); fl.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 0.5, 1, 0.3, 0], 2)); fl.computeVertexNormals();
      put(fl, m, lx, 0, lz, ly);
      const [cx, cz] = [lx, lz], c = Math.cos(ly), s = Math.sin(ly), Lp = (a, b) => [cx + a * c + b * s, cz - a * s + b * c];
      for (const e of [-1, 1]) { const [px, pz] = Lp(0, e * (hd + 0.05)); put(CY, M.timberD, px, h / 2 + 0.05, pz, 0, 0.05, h + 0.1, 0.05); const [rx, rz] = Lp(0, e * (hd + 0.9)); beam([px, h, pz], [rx, 0, rz], 0.012, 0.012, M.rope); put(G1, M.timberD, rx, 0.08, rz, 0, 0.04, 0.2, 0.04); }
      for (const e of [-1, 1]) for (const f of [-0.5, 0.5]) { const [ax0, az0] = Lp(e * hw, f * d), [rx, rz] = Lp(e * (hw + 0.7), f * d); beam([ax0, 0.05, az0], [rx, 0, rz], 0.01, 0.01, M.rope); }
      const [sx0, sz0] = Lp(0, 0); K.solid(...toW(sx0, sz0), hw * 0.9, hd, Y + ly, gy + h * 0.8, 'dirt', gy);
    };
    tent(-6.2, -6.4, 0, 2.6, 3.0, 1.75, M.tentG); tent(-2.2, -6.6, 0.12, 2.4, 2.8, 1.65, M.tentT); tent(1.6, -6.5, -0.08, 2.4, 2.8, 1.65, M.tentB);
    // bedrolls and a lantern hook outside one tent, a washing line
    put(CY, M.tentB, -6.2, 0.06, -4.4, 0, 0.18, 0.7, 0.18, 0, Math.PI / 2); beam([-8.9, 1.8, -3.9], [-3.8, 1.75, -4.1], 0.01, 0.01, M.rope);
    for (const [px, c0] of [[-8.3, 0xb84a3a], [-7.4, 0xd8d2c0], [-6.6, 0x3a5a8a], [-5.0, 0x6a7a4a]]) put(G1, std({ color: c0, side: T.DoubleSide }), px, 1.45, -3.95 - (px + 8.9) * 0.04, 0.03, 0.55, 0.65, 0.01);
    for (const px of [-8.9, -3.8]) put(CY, M.timberD, px, 0.92, px < -5 ? -3.9 : -4.1, 0, 0.06, 1.85, 0.06);
    // ---- the campfire: a stone ring, ash, embers, logs in a tepee, a tripod and a pot; log benches ----
    for (let i = 0; i < 11; i++) { const a = i / 11 * Math.PI * 2; put(SPH, M.rock, Math.cos(a) * 0.62, 0.08, Math.sin(a) * 0.62, a * 1.7, 0.26 + (i % 3) * 0.04, 0.17, 0.2); }
    put(CY, M.ash, 0, 0.015, 0, 0, 1.05, 0.03, 1.05); put(CY6, M.ember, 0, 0.05, 0, 0.3, 0.55, 0.05, 0.5);
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; beam([Math.cos(a) * 0.42, 0.02, Math.sin(a) * 0.42], [Math.cos(a + 0.4) * 0.05, 0.5, Math.sin(a + 0.4) * 0.05], 0.07, 0.07, M.timberD); }
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.3; beam([Math.cos(a) * 0.75, 0, Math.sin(a) * 0.75], [0, 1.25, 0], 0.035, 0.035, M.dark); }
    beam([0, 1.24, 0], [0, 0.82, 0], 0.008, 0.008, M.dark);
    put(CY, M.pot, 0, 0.66, 0, 0, 0.36, 0.3, 0.36); put(CY, M.ash, 0, 0.8, 0, 0, 0.32, 0.01, 0.32);
    K.hazard && K.hazard(...toW(0, 0), 0.42, 'fire', 6);
    if (K.emitter) { const [fx, fz] = toW(0, 0); K.emitter({ x: fx, y: gy + 0.15, z: fz, kind: 'fire', rate: mob() ? 0.6 : 1, t: 0 }); K.emitter({ x: fx, y: gy + 1.0, z: fz, kind: 'smoke', rate: 0.35, t: 0 }); }
    solid(0, 0, 0.7, 0.7, 0.25, 'dirt', 0, 0, { vault: true });
    for (const Lg of LOGS) {
      const ly = Lg.along === 'z' ? 0 : Math.PI / 2;
      put(CY, M.timber, Lg.x, 0.21, Lg.z, ly, 0.36, Lg.len, 0.36, Math.PI / 2, 0);
      put(CY, M.timberD, Lg.x, 0.21, Lg.z + (Lg.along === 'z' ? Lg.len / 2 : 0), ly, 0.3, 0.02, 0.3, Math.PI / 2, 0);
      solid(Lg.x, Lg.z, Lg.along === 'z' ? 0.18 : Lg.len / 2, Lg.along === 'z' ? Lg.len / 2 : 0.18, 0.42, 'wood', 0, 0, { vault: true });
    }
    // ---- the watch platform (Maple's timber lookout: you can climb it) ----
    if (K.watchtower) { const [tx, tz] = toW(TOWER.x, TOWER.z); K.watchtower(tx, tz, Y + Math.PI, 1, false); }
    // ---- the trader's stall: a long table, a tarp on poles, crates and a scale ----
    put(G1, M.plank, -7.45, 0.86, 1.2, 0, 0.8, 0.05, 2.0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(G1, M.dark, -7.45 + sx * 0.34, 0.42, 1.2 + sz * 0.92, 0, 0.04, 0.84, 0.04);
    solid(-7.45, 1.2, 0.42, 1.02, 0.9, 'wood');
    for (const [px, pz] of [[-6.6, -0.4], [-6.6, 2.8], [-9.4, -0.4], [-9.4, 2.8]]) put(CY, M.timberD, px, 1.25, pz, 0, 0.08, px > -7 ? 2.5 : 2.1, 0.08);
    { const geo = new T.PlaneGeometry(3.0, 3.4); const [x, z] = toW(-8.0, 1.2); const m = new T.Mesh(geo, M.tarp); m.position.set(x, gy + 2.36, z); m.rotation.set(-Math.PI / 2, 0, 0); m.rotation.order = 'YXZ'; m.rotation.y = Y; m.rotation.x = -Math.PI / 2; m.rotateY(-0.14); m.castShadow = m.receiveShadow = true; K.level.add(m); }
    for (const [px, pz, n] of [[-9.0, -1.4, 3], [-9.1, 3.7, 2], [-6.9, 3.9, 1]]) { if (K.crateStack) K.crateStack(...toW(px, pz), Y + 0.2, n); else { put(G1, M.crate, px, 0.3, pz, 0.2, 0.6, 0.6, 0.6); solid(px, pz, 0.32, 0.32, 0.6, 'wood', 0.2); } }
    for (let i = 0; i < 6; i++) put(CY, [M.barrelR, M.pot, M.barrelB][i % 3], -7.6 + (i % 3) * 0.2, 0.95, 0.55 + Math.floor(i / 3) * 1.1 + (i % 3) * 0.12, 0, 0.09, 0.14, 0.09);   // tins and jars on the table
    put(G1, M.crate, -7.35, 0.98, 1.75, 0.3, 0.4, 0.2, 0.3); put(G1, M.dark, -7.45, 0.92, 1.05, 0, 0.22, 0.06, 0.22);
    // ---- the leader's table: a hand-drawn map pinned down, a radio, a lantern; a tarp lean-to ----
    put(G1, M.plank, 5.6, 0.86, -5.05, 0, 1.9, 0.05, 0.85); for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(G1, M.dark, 5.6 + sx * 0.88, 0.42, -5.05 + sz * 0.36, 0, 0.04, 0.84, 0.04);
    solid(5.6, -5.05, 0.98, 0.45, 0.9, 'wood');
    { const m = new T.Mesh(new T.PlaneGeometry(0.9, 0.62), M.map); const [x, z] = toW(5.45, -5.0); m.position.set(x, gy + 0.893, z); m.rotation.order = 'YXZ'; m.rotation.y = Y + 0.08; m.rotation.x = -Math.PI / 2; m.receiveShadow = true; K.level.add(m); }
    put(G1, M.radio, 6.25, 0.98, -5.15, -0.3, 0.32, 0.18, 0.16); put(CY, M.dark, 6.33, 1.2, -5.18, 0, 0.01, 0.3, 0.01);
    for (const px of [4.3, 6.9]) put(CY, M.timberD, px, 1.2, -6.9, 0, 0.08, 2.4, 0.08);
    { const m = new T.Mesh(new T.PlaneGeometry(3.0, 2.6), M.tarp); const [x, z] = toW(5.6, -5.75); m.position.set(x, gy + 2.42, z); m.rotation.order = 'YXZ'; m.rotation.y = Y; m.rotation.x = -Math.PI / 2 + 0.32; m.castShadow = m.receiveShadow = true; K.level.add(m); }
    // ---- barrels, sandbags at the gate, a water butt, a generator-less floodlight pole ----
    for (const [px, pz, m] of [[8.7, -7.6, M.barrelB], [8.0, -8.1, M.barrelR], [8.9, -6.7, M.barrelB], [-9.0, 6.4, M.barrelR]]) { put(CY, m, px, 0.45, pz, 0, 0.58, 0.9, 0.58); put(CY, M.dark, px, 0.3, pz, 0, 0.6, 0.04, 0.6); put(CY, M.dark, px, 0.62, pz, 0, 0.6, 0.04, 0.6); solid(px, pz, 0.3, 0.3, 0.9, 'metal'); }
    for (const sx of [-1, 1]) { for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - r; i++) put(SPH, M.sand, sx * (GATE + 0.9 + i * 0.52 + r * 0.26), 0.13 + r * 0.22, HD - 0.75, sx * 0.1, 0.52, 0.24, 0.34); solid(sx * (GATE + 1.65), HD - 0.75, 1.05, 0.2, 0.62, 'dirt', 0, 0, { vault: true }); }
    // a little woodpile and an axe in the block by the tents
    for (let i = 0; i < 7; i++) put(CY, M.timber, 3.9 + (i % 4) * 0.2, 0.1 + Math.floor(i / 4) * 0.18, -7.9, 0, 0.17, 0.9, 0.17, Math.PI / 2, 0);
    put(CY, M.timberD, 5.0, 0.25, -7.7, 0, 0.42, 0.5, 0.42); solid(4.3, -7.9, 0.55, 0.45, 0.4, 'wood', 0, 0, { vault: true });
  }, 'camp');
  // decks the platform added: only there with the camp (on the calm morning you can't climb thin air)
  const dk = W.decks ? W.decks.slice(decks0) : [];
  for (const d of dk) d.y0 = d.y;
  const it = SITE.chaos, prev = it.onShow;
  it.onShow = on => { if (prev) prev(on); for (const d of dk) d.y = on ? d.y0 : -99; };
  for (const d of dk) d.y = it.shown ? d.y0 : -99;
  VIS.built = true;
}

// ---------------------------------------------------------------- the people (our own bodies; made when you first come near)
let FIG_SEQ = 0;
function roster() {
  const map = SITE.map, r = seeded(hashStr('camp:' + map));
  const used = new Set(), name = fem => { const L0 = NAMES[fem ? 'f' : 'm']; let n; let k = 0; do { n = L0[Math.floor(r() * L0.length)]; } while (used.has(n) && k++ < 20); used.add(n); return n; };
  const roles = ['lead', 'trade', 'cook', 'watch', 'gate', 'sit'];
  return roles.map(role => { const body = ROLE_DEF[role].body, fem = body === 'michelle'; return { role, name: name(fem), fem, body }; });
}
function makeFig(R, look) {
  const KN = ZA().KINDS || (A.world && A.world.KINDS); if (!KN) return null;
  const kind = KN[R.body] || KN.human; if (!kind) return null;
  const s = new Soldier(kind, A.scene, { clone: true });
  try { LOOKS.applyLook(s, LOOKS.lookFor('camp:' + SITE.map + ':' + look, R.body)); if (R.body === 'michelle') styleFemale(s, hashStr(look) % 12); LOOKS.faceLod(s); } catch (e) { /* (a look is a nicety) */ }
  s.update(1 / 60, {}); s.setVisible(false);
  const u = { s, role: R.role, name: R.name, fem: R.fem, body: R.body, team: 3, kills: 0, deaths: 0, hp: 100, maxHp: 100, alive: true, camp: true, id: 7700 + (FIG_SEQ++), st: '', t: 0, gun: null, aimK: 0, aimP: V(), cool: rnd(1, 2), recoil: 0, tgt: null, sayT: rnd(4, 12), hitT: 0 };
  return u;
}
function stationOf(role) {
  const S0 = STN[role] || STN.sit;
  const [x, z] = toW(S0.x, S0.z);
  return { x, z, yaw: SITE.yaw + S0.ly, y: SITE.gy + (S0.y || 0), S0 };
}
// who should be standing where now: the roster less the dead, plus whoever you brought back
function wantedFigs() {
  const dead = new Set(SH.dead.map(d => d.n));
  const out = roster().filter(R => !dead.has(R.name));
  if (mob()) { const i = out.findIndex(R => R.role === 'sit'); if (i >= 0 && out.length > 5) out.splice(i, 1); }
  for (const J of SH.joined) {
    if (dead.has(J.n)) continue;
    const free = ['gate', 'watch', 'cook', 'sit', 'sit2', 'trade'].find(r => !out.some(R => R.role === r));
    if (free) out.push({ role: free, name: J.n, fem: J.f, body: J.f ? 'michelle' : 'human', joined: true });
  }
  return out;
}
function syncFigs() {
  const want = wantedFigs();
  for (const u of VIS.figs) { const w = want.find(R => R.name === u.name); if (w) { if (u.gone && u.alive) { u.gone = false; placeFig(u); } if (w.role !== u.role) { u.role = w.role; placeFig(u); } } else if (u.alive && !u.dying) { u.gone = true; } }
  for (const R of want) if (!VIS.figs.some(u => u.name === R.name)) { const u = makeFig(R, R.name); if (u) { VIS.figs.push(u); placeFig(u); } return; }   // (one a frame: no hitch)
}
function placeFig(u) {
  const st = stationOf(u.role); u.s.resetActs(); u.s.place(st.x, st.z, st.yaw, st.y); u.st = ''; u.home = st;
  if (st.S0.gun) { if (!u.gun || u.gunId !== st.S0.gun) { if (u.gun) u.gun.removeFromParent(); u.gun = makeWeaponMesh(st.S0.gun); u.gunId = st.S0.gun; A.scene.add(u.gun); u.gun.visible = false; } }
  else if (u.gun) { u.gun.removeFromParent(); u.gun = null; }
}

// ---- body work after the captured moves (copied from act/core.js's sit pose: hips onto the seat, thighs level, hands on knees)
const fw = V(), lf = V(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), UPV = V(0, 1, 0);
const bodyAxes = yaw => { fw.set(Math.sin(yaw), 0, Math.cos(yaw)); lf.set(Math.cos(yaw), 0, -Math.sin(yaw)); };
let aimBone = null, addTurn = null;
import('./soldier.js').then(m => { aimBone = m.aimBone; addTurn = m.addTurn; }).catch(() => { });
function sitApply(S, at, e, warm) {
  bodyAxes(at.yaw);
  const Hp = S.B.Hips; if (!Hp || !aimBone) return;
  v4.set(at.x - fw.x * 0.03, at.y + at.seat + 0.1, at.z - fw.z * 0.03);
  Hp.getWorldPosition(v1); v2.lerpVectors(v1, v4, e); Hp.parent.updateWorldMatrix(true, false); Hp.parent.worldToLocal(v2); Hp.position.copy(v2);
  for (const sd of [1, -1]) {
    const N = sd > 0 ? 'Right' : 'Left', th = S.B[N + 'UpLeg'], kn = S.B[N + 'Leg'], ft = S.B[N + 'Foot'];
    if (!th || !kn || !ft) continue;
    v3.copy(fw).addScaledVector(UPV, -0.08).addScaledVector(lf, -sd * 0.14); aimBone(th, kn, v3, e, true);
    v3.copy(UPV).multiplyScalar(-1).addScaledVector(fw, 0.18).addScaledVector(lf, -sd * 0.04); aimBone(kn, ft, v3, e, true);
  }
  if (addTurn) addTurn(S.B.Spine, lf, 0.12 * e);
  for (const sd of [1, -1]) {
    const kn = S.B[sd > 0 ? 'RightLeg' : 'LeftLeg']; if (!kn) continue;
    if (warm > 0.05) {   // hands out to the fire, palms toward it
      v4.set(at.x + fw.x * 0.55 + lf.x * sd * 0.13, at.y + at.seat + 0.42, at.z + fw.z * 0.55 + lf.z * sd * 0.13);
      S.reach(sd, { p: v4.clone(), f: fw.clone(), s: V(0, -1, 0), curl: 0.15, blend: true }, warm * e * 0.9);
    }
    kn.getWorldPosition(v4).addScaledVector(fw, -0.13).addScaledVector(UPV, 0.07).addScaledVector(lf, sd * 0.02);
    S.reach(sd, { p: v4.clone(), f: v2.copy(fw).addScaledVector(UPV, -0.35).addScaledVector(lf, sd * 0.15).normalize().clone(), s: lf.clone().multiplyScalar(-sd), curl: 0.35, blend: true }, (1 - warm) * e * 0.9);
  }
}
// a long gun: right hand on the grip, left hand forward under the barrel; held across the body until there's a target
const hF = V(), hS = V(), hP = V(), gX = V(), gU = V(), gM = new THREE.Matrix4();
function gunPose(u, dt) {
  const S = u.s, g = u.gun; if (!g) return;
  const show = S.visible && u.alive && !u.dying; g.visible = show; if (!show) return;
  u.recoil = Math.max(0, u.recoil - dt * 7);
  const k = clamp(u.aimK, 0, 1), yaw = S.yaw, py = (S.pos.y || 0) + 1.38;
  if (u.tgt && k > 0.05) hF.set(u.aimP.x - S.pos.x, u.aimP.y - py, u.aimP.z - S.pos.z).normalize();
  else hF.set(Math.sin(yaw + 0.7), -0.55, Math.cos(yaw + 0.7)).normalize();
  if (u.tgt && k < 1) { gX.set(Math.sin(yaw + 0.7), -0.55, Math.cos(yaw + 0.7)).normalize(); hF.lerp(gX, 1 - k).normalize(); }
  hF.y += u.recoil * 0.1; hF.normalize();
  hS.crossVectors(hF, UPV).normalize();
  hP.set(S.pos.x, py - 0.2 * (1 - k), S.pos.z).addScaledVector(hF, 0.2 + 0.1 * k).addScaledVector(hS, 0.1 - 0.06 * k).addScaledVector(hF, -u.recoil * 0.05);
  const sDown = V(0, -1, 0).addScaledVector(hF, -hF.y).normalize();
  S.reach(1, { p: hP.clone(), f: hF.clone(), s: sDown, curl: 0.9, trigger: true, blend: true }, 0.95);
  S.reach(-1, { p: hP.clone().addScaledVector(hF, 0.3).addScaledVector(hS, -0.03).addScaledVector(UPV, -0.04), f: hF.clone(), s: sDown.clone(), curl: 0.75, blend: true }, 0.9);
  gU.set(0, 1, 0); gX.crossVectors(gU, hF).normalize(); gU.crossVectors(hF, gX);
  gM.makeBasis(gX, gU, hF); g.quaternion.setFromRotationMatrix(gM);
  S.B.RightHand.getWorldPosition(g.position); g.position.addScaledVector(hF, 0.04); g.updateMatrix(); g.updateMatrixWorld(true);
}
const mzP = V(), sdir = V();
function muzzleOf(u, out) { const g = u.gun; if (g) { out.copy(g.userData.muzzle || V(0, 0.03, 0.75)).applyQuaternion(g.quaternion).add(g.position); return out; } return u.s.B.RightHand.getWorldPosition(out); }

// ---- the guards: pick the nearest of the dead near the gate (or inside), line it up, shoot (the host's guns hurt)
function guardThink(u, dt) {
  const st = u.home && u.home.S0; if (!st || !st.gun) return;
  u.cool -= dt;
  const [gx, gz] = toW(0, HD);
  if (host()) {
    u.scanT = (u.scanT || 0) - dt;
    if (u.scanT <= 0) {
      u.scanT = 0.35; let best = null, bd = 1e9;
      for (const z of Z.list) {
        if (!z.active || !z.alive || !z.s || z.gone) continue;
        const dG = Math.hypot(z.s.pos.x - gx, z.s.pos.z - gz), inn = inside(z.s.pos.x, z.s.pos.z);
        if (!inn && dG > st.range) continue;
        const d = z.s.pos.distanceTo(u.s.pos); if (d > st.range + 12) continue;
        const sc = d - (inn ? 30 : 0); if (sc < bd) { bd = sc; best = z; }
      }
      if (best !== u.tgt) { u.tgt = best; if (best) { u.cool = Math.max(u.cool, rnd(0.5, 0.9)); u.head = Math.random() < 0.55; if (Math.random() < 0.4) say(u, pick(LINES.spot), 2); } }
    }
  }
  const z = u.tgt;
  if (z && (!z.alive || !z.active)) { u.tgt = null; }
  if (!host()) { u.fxT = (u.fxT || 0) - dt; if (u.fxT <= 0) u.tgt = null; }
  if (u.tgt) {
    const t = u.tgt;
    if (t.head && t.head.lengthSq && t.head.lengthSq() > 0 && u.head) u.aimP.copy(t.head); else u.aimP.set(t.s.pos.x, (t.s.pos.y || 0) + 1.25 * (t.sizeK || 1), t.s.pos.z);
    u.aimK = Math.min(1, u.aimK + dt * 2.5);
    const want = Math.atan2(t.s.pos.x - u.s.pos.x, t.s.pos.z - u.s.pos.z); u.face = want;
    if (host() && u.cool <= 0 && u.aimK > 0.85 && Math.abs(wrapPi(want - u.s.yaw)) < 0.35) { u.cool = st.gun === 'sniper' ? rnd(2.6, 3.6) : rnd(1.2, 1.7); shoot(u, t); }
  } else { u.aimK = Math.max(0, u.aimK - dt * 1.5); u.face = null; }
}
function shoot(u, t) {
  const W = A.world, st = u.home.S0, sniper = st.gun === 'sniper';
  muzzleOf(u, mzP);
  sdir.subVectors(u.aimP, mzP); const Ld = sdir.length(); if (Ld < 0.3) return; sdir.divideScalar(Ld);
  const wh = W.ray(mzP, sdir, Ld + 0.3); if (wh && wh.t < Ld - 0.5) { u.cool = 0.5; return; }
  const first = rayUnits(mzP, sdir, Ld + 0.6, u); if (first && first.unit && !first.unit.zombie) { u.cool = 0.6; if (Math.random() < 0.3) say(u, 'Get out of my line!', 1.6); return; }
  const sp = sniper ? (Math.random() < 0.35 ? 0.03 : 0.006) : 0.03; sdir.x += rnd(-sp, sp); sdir.y += rnd(-sp, sp); sdir.z += rnd(-sp, sp); sdir.normalize();
  u.recoil = 1; shotFx(mzP, sdir, st.gun);
  if (online() && NETM) { try { NETM.event('campfx', { a: [mzP.x, mzP.y, mzP.z, sdir.x, sdir.y, sdir.z].map(v => Math.round(v * 100) / 100), g: st.gun, n: u.name }); } catch { } }
  C.noises.push({ x: mzP.x, z: mzP.z, t: C.t, team: 3, unit: u, loud: sniper ? 70 : 55 });
  const pellets = sniper ? 1 : 5;
  for (let i = 0; i < pellets; i++) {
    const d = sdir.clone(); if (!sniper) { d.x += rnd(-0.035, 0.035); d.y += rnd(-0.03, 0.03); d.z += rnd(-0.035, 0.035); d.normalize(); }
    const hit = rayUnits(mzP, d, sniper ? 120 : 40, u);
    if (hit && hit.unit && hit.unit.zombie && hit.unit.alive) {
      const v = hit.unit, part = hit.part || 'body', p = mzP.clone().addScaledVector(d, hit.t);
      try { ZA().fx.blood(p, d.clone(), part === 'head' ? 1 : 0.5); } catch { }
      damage(v, (sniper ? 95 : 20) * (part === 'head' ? 3 : part === 'legs' ? 0.7 : 1) * rnd(0.9, 1.1), u, { part, dir: d, weapon: st.gun, point: p });
    }
  }
}
function shotFx(p, d, gun) {
  const S = ZA().SND; try { S && S.gun && S.gun(gun, p.clone()); } catch { }
  try { ZA().fx && ZA().fx.muzzle(p.clone(), d.clone(), gun === 'sniper' ? 1 : 1.1, !mob()); } catch { }
}

// ---- talking: a toast with their name, the real recorded voice clips, the mouth moving
const LINES = {
  spot: ['Walker at the gate!', 'One coming in!', 'Got one.', 'Eyes up — dead on the road!', 'I see it.'],
  lead: ['We hold this place together, or we don\'t hold it at all.', 'There\'s always work if you want to earn your keep.', 'Keep your voice down near the fence. They hear everything.'],
  trade: ['Got fresh stock this morning. Well — "fresh".', 'I buy, I sell, I swap. No credit.', 'Prices change every day. Supply and demand, friend.'],
  cook: ['Beans again. Don\'t make that face.', 'Grab a seat by the fire. You look frozen.', 'Somebody bring me salt. Anybody.'],
  sit: ['You get used to the noise at night. Sort of.', 'My feet haven\'t been dry in three days.', 'You came from town? How bad is it?'],
  watch: ['All quiet from up here. For now.', 'I can see the whole road from this platform.', 'Don\'t come up here unless you\'re watching.'],
  gate: ['I open the gate for the living. Nobody else.', 'Wipe your boots. Kidding. Mostly.', 'If they come, they come through here. Not past me.'],
};
function say(u, text, secs = 2.6) {
  u.s.talkT = Math.max(u.s.talkT || 0, Math.min(3, secs)); u.s.talkK = 1;
  if (!u.s.visible) return;
  const P = A.P; if (P && P.s && P.s.pos.distanceTo(u.s.pos) > 26) return;
  const now = performance.now(); if (now - (L.toastAt || 0) < 3500 && secs < 3) return;   /* (one line at a time: no wall of toasts in a fight) */
  L.toastAt = now;
  A.toast(`${u.name}: "${text}"`, 'grey', 'person');
}
function voice(u, kind) {
  const clip = { hey: u.fem ? ['r/v_hey_f', 4] : ['r/v_hey_m', 3], hello: u.fem ? ['r/v_hello_f', 9] : ['r/v_hello_m', 1], help: u.fem ? ['r/v_help_f', 3] : ['r/v_help_m', 3], hurt: u.fem ? ['r/v_hurt_f', 7] : ['r/v_hurt_m', 30], die: u.fem ? ['r/v_cry_f', 6] : ['r/v_die_m', 19] }[kind];
  if (clip) try { A.sound(clip[0], u.s.pos, { n: clip[1], gain: 1, ref: 5 }); } catch { }
}

// ---------------------------------------------------------------- each frame: the people
const tV = V();
function figStep(u, dt, P, near) {
  const S = u.s;
  if (u.gone) { if (S.visible) S.setVisible(false); if (u.gun) u.gun.visible = false; return; }
  if (u.dying) { u.dieT += dt; if (near) S.update(dt, {}); if (u.gun) u.gun.visible = false; if (u.dieT > 30 && !S.visible) u.gone = true; return; }
  if (!S.visible) S.setVisible(true);
  const st = u.home || stationOf(u.role), K0 = st.S0.kind;
  if (!near) return;
  const dP = P ? Math.hypot(P.s.pos.x - S.pos.x, P.s.pos.z - S.pos.z) : 99;
  // where they belong: back to it if something moved them
  if (Math.hypot(S.pos.x - st.x, S.pos.z - st.z) > 0.25 && K0 !== 'guard') S.place(st.x, st.z, st.yaw, st.y);
  if (K0 === 'kneel') { if (u.st !== 'kneel') { u.st = 'kneel'; S.play('Fixing_Kneeling', { loop: true, fade: 0.4 }); } }
  else if (u.st !== K0) { u.st = K0; S.resetActs(); }
  // look at you when you're close (not when aiming / busy)
  S.lookAt = dP < 7 && !u.tgt ? tV.set(P.s.pos.x, (P.s.gy || 0) + 1.6, P.s.pos.z) : null;
  const cmd = {};
  if (K0 === 'guard') {
    guardThink(u, dt);
    const want = u.face != null ? u.face : st.yaw + Math.sin(C.t * 0.25 + u.id) * 0.6;
    S.yaw = wrapPi(S.yaw + wrapPi(want - S.yaw) * Math.min(1, dt * (u.face != null ? 6 : 1.2)));
    if (Math.hypot(S.pos.x - st.x, S.pos.z - st.z) > 0.25) S.place(st.x, st.z, S.yaw, st.y);
  } else if (K0 === 'stand') {
    const want = dP < 5 ? Math.atan2(P.s.pos.x - S.pos.x, P.s.pos.z - S.pos.z) : st.yaw;
    if (Math.abs(wrapPi(want - st.yaw)) < 1.4) S.yaw = wrapPi(S.yaw + wrapPi(want - S.yaw) * Math.min(1, dt * 2));
    u.busyT = (u.busyT || rnd(4, 9)) - dt;
    if (u.busyT <= 0) { u.busyT = rnd(6, 12); S.playUp('Interact', { rate: 0.8, fade: 0.25, fadeAt: 1.6, fadeOut: 0.4 }); if (u.role === 'trade' && dP < 15) try { A.sound('r/rummage', S.pos, { n: 29, gain: 0.5, ref: 3 }); } catch { } }
  } else S.yaw = st.yaw;
  S.update(dt, cmd);
  if (u.s.pos.y !== st.y && K0 !== 'sit') { S.pos.y = st.y; }
  // after the captured moves: the seat, the spoon, the gun
  if (K0 === 'sit') { u.warm = clamp((u.warm || 0) + dt * (Math.sin(C.t * 0.11 + u.id) > 0.2 ? 0.6 : -0.6), 0, 1); sitApply(S, { x: st.x, z: st.z, y: st.y, yaw: st.yaw, seat: st.S0.seat }, 1, u.warm); }
  if (K0 === 'kneel') {   // stirring the pot in slow circles
    const [px, pz] = toW(0, 0), a = C.t * 1.6;
    S.reach(1, { p: V(px + Math.cos(a) * 0.09, SITE.gy + 0.86, pz + Math.sin(a) * 0.09), f: V(px - S.pos.x, -0.6, pz - S.pos.z).normalize(), s: V(0, -1, 0), curl: 0.9, blend: true }, 0.85);
  }
  if (K0 === 'guard') gunPose(u, dt); else if (u.gun) u.gun.visible = false;
  // a word now and then when you're close
  u.sayT -= dt; if (u.sayT <= 0) { u.sayT = rnd(18, 35); if (dP < 6 && !u.tgt) { say(u, pick(LINES[u.role] || LINES.sit)); } }
}
// a body on the floor: down they go, the camp hears it
function figDie(u, why) {
  if (u.dying || !u.alive) return;
  u.alive = false; u.dying = true; u.dieT = 0; u.tgt = null;
  try { u.s.resetActs(); u.s.play('Death_D', { hold: true, fade: 0.12 }); } catch { }
  voice(u, 'die');
  try { A.world.blood(u.s.pos.x, u.s.pos.z, 0.8, SITE.gy + 0.03); } catch { }
  if (host() && !SH.dead.some(d => d.n === u.name)) { SH.dead.push({ n: u.name, r: u.role, d: (A.G && A.G.day) || 1, why: why || 'the dead' }); publish(); }
  const P = A.P; if (P && P.s.pos.distanceTo(u.s.pos) < 60) A.toast(`${u.name} is dead.`, 'bad', 'skull');
}

// ---------------------------------------------------------------- the gate (shared: open, its strength, broken)
const GATE_MAX = 100;
function gateHost(dt, players) {
  const g = SH.gate, [gx, gz] = toW(0, HD);
  let deadNear = 0, bangers = [];
  for (const z of Z.list) { if (!z.active || !z.alive || !z.s) continue; const d = Math.hypot(z.s.pos.x - gx, z.s.pos.z - gz); if (d < 9) deadNear++; if (d < 2.4 && !inside(z.s.pos.x, z.s.pos.z, -0.4)) bangers.push(z); }
  // open for the living: somebody right at it (either side) and none of the dead close
  const want = !g.broken && deadNear === 0 && players.some(p => Math.hypot(p.x - gx, p.z - gz) < 4.2) && !(SH.horde && SH.horde.ph === 'on' && deadNear > 0) ? 1 : 0;
  if (want !== g.open && !g.broken) { g.open = want; publish(); }
  // the dead at a shut gate bang on it
  if (!g.open && !g.broken && bangers.length) {
    g.hp = Math.max(0, g.hp - dt * Math.min(5, bangers.length) * (SH.horde && SH.horde.ph === 'on' ? 1.2 : 0.8));
    L.bangT = (L.bangT || 0) - dt;
    if (L.bangT <= 0) { L.bangT = rnd(0.5, 1.1); const z = pick(bangers); try { z.s.playUp('Zombie_Scratch', { rate: 1.1, fade: 0.1, fadeAt: 1.2, fadeOut: 0.3 }); } catch { } VIS.shake = 1; gateSound('bang'); if (online() && NETM) try { NETM.event('campfx', { bang: 1 }); } catch { } }
    if (g.hp <= 0) { g.broken = 1; g.open = 0; publish(); A.toast('The camp gate is down — they\'re getting in!', 'bad', 'horde'); gateSound('break'); }
    L.gpub = (L.gpub || 0) - dt; if (L.gpub <= 0) { L.gpub = 1; publish(); }
  }
}
function gateSound(k) {
  if (!SITE) return; const [gx, gz] = toW(0, HD), p = V(gx, SITE.gy + 1.2, gz);
  try { if (k === 'bang') A.sound('r/door_bang', p, { n: 9, gain: 0.9, ref: 5 }); else if (k === 'break') { A.sound('r/door_bang', p, { n: 9, gain: 1.3, ref: 8 }); A.sound('r/metal_fall', p, { n: 5, gain: 1, ref: 6 }); } else if (k === 'open') A.sound('act/creak', p, { n: 2, gain: 0.7, ref: 4 }); else if (k === 'fix') A.sound('r/hit_heavy', p, { n: 10, gain: 0.8, ref: 4 }); } catch { }
}
function gateVis(dt) {
  const G0 = VIS.gate; if (!G0) return;
  const g = SH.gate, W = A.world, tgt = g.broken ? 1 : g.open ? 1 : 0;
  VIS.shake = Math.max(0, (VIS.shake || 0) - dt * 4);
  if (tgt !== VIS.gateWas) { if (VIS.gateWas != null && !g.broken) gateSound('open'); VIS.gateWas = tgt; }
  for (const Lf of G0.leaves) {
    const goal = g.broken ? (Lf.sx > 0 ? 0.25 : -0.15) : tgt * 1.6 * Lf.sx * -1 * -1;   // swing outward (away from the yard)
    const before = Lf.a; Lf.a += (goal - Lf.a) * Math.min(1, dt * (g.broken ? 6 : 2.2));
    Lf.g.rotation.y = SITE.yaw + Lf.a * -Lf.sx * -1;
    Lf.inner.rotation.x = g.broken ? Math.min(Math.PI / 2 - 0.05, (Lf.inner.rotation.x || 0) + dt * 3) : (VIS.shake ? Math.sin(C.t * 60) * 0.012 * VIS.shake : 0);
    Lf.inner.position.y = g.broken ? 0.05 : 0;
    if (Math.abs(before - Lf.a) > 1e-4 || Lf.wasBroken !== !!g.broken) {
      Lf.wasBroken = !!g.broken;
      const yaw = Lf.g.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw), half = GATE / 2 * -Lf.sx;
      const x = Lf.g.position.x + half * c, z = Lf.g.position.z - half * s;
      if (W.moveBox) W.moveBox(Lf.box, x, z, yaw);
      Lf.box.off = !!g.broken || !shown();
    }
  }
}

// ---------------------------------------------------------------- jobs (the leader gives one at a time)
const JOBS = {
  meds: { title: 'Medicine run', ask: 'Our cook\'s hand is cut bad and we\'re out of everything. Bring me a first aid kit, antibiotics, or two bandages.', pay: [40, [['ammo9', 8]]] },
  clear: { title: 'Clear the road', ask: 'There\'s a pack of them hanging round the road out front. Clear them off before they find the gate.', pay: [50, [['shells', 5]]] },
  lost: { title: 'Bring them home', ask: 'One of ours went out for water and never came back. Find them and bring them back alive.', pay: [60, [['bandage', 2]]] },
};
function jobHost(dt, players) {
  const j = SH.job;
  if (!j) { L.jobT -= dt; if (L.jobT <= 0) { L.jobT = 1e9; const ks = ['meds', 'clear', 'lost'], k = ks[SH.done % 3]; SH.job = { id: Date.now() % 1e6, k, ph: 'offer' }; publish(); } return; }
  if (j.ph === 'on' && j.k === 'clear') {
    if (!j.spawned) {
      const [gx, gz] = toW(0, HD + 30);
      if (players.some(p => Math.hypot(p.x - gx, p.z - gz) < (mob() ? 50 : 60))) {
        let list = spawnZ(gx, gz, mob() ? 4 : 6, { r0: 2, r1: 9 });
        if (list.length < 2) { const [hx, hz] = toW(0, HD + 18); list = list.concat(spawnZ(hx, hz, (mob() ? 4 : 6) - list.length, { r0: 2, r1: 10 })); }
        L.jobZ = list; j.spawned = 1; j.n = list.length; publish();
      }
    } else {
      const n = (L.jobZ || []).filter(([u, zz]) => u.active && u.alive && u.z === zz).length;
      if (n !== j.n) { j.n = n; if (n === 0) { j.ph = 'done'; reward(j, '*'); } publish(); }
    }
  }
  if (j.ph === 'on' && j.k === 'lost') lostHost(dt, j, players);
  if (j.ph === 'done' || j.ph === 'fail') { j.age = (j.age || 0) + dt; if (j.age > 6) { if (j.ph === 'done') SH.done++; SH.job = null; L.jobT = rnd(70, 120); publish(); } }
}
export function jobInfo() { const j = SH.job; return j ? { ...j, ...JOBS[j.k] } : null; }
function reward(j, to) {
  const J = JOBS[j.k], rw = { zlux: J.pay[0], items: J.pay[1] };
  if (to === '*') { giveReward(rw, J.title); if (online() && NETM) NETM.event('camprw', { rw, why: J.title }); }
  else if (to === myId()) giveReward(rw, J.title); else if (NETM) NETM.event('camprw', { rw, why: J.title }, { to });
}
function giveReward(rw, why) {
  const add = ZA().addItem; if (!add) return; const got = [];
  if (rw.zlux > 0) { add('zlux', rw.zlux); got.push(`Z ${rw.zlux} Lux`); }
  for (const [id, n] of rw.items || []) { if (!ITEMS[id]) continue; add(id, n); got.push(`${n > 1 ? n + ' × ' : ''}${ITEMS[id].name}`); }
  A.toast(`${why}: ${got.join(', ')}`, 'good', 'coin');
  try { A.SND.pickup && A.SND.pickup('item'); } catch { }
}
// wake some of the pool round (x, z)
function spawnZ(x, z, n, o = {}) {
  const W = A.world, cam = A.camera.position, out = [], wk = ZA().wake || wake;
  for (let i = 0; i < n; i++) {
    const u = Z.pool.find(q => !q.active && !q.dale && !q.remote); if (!u) break;
    let ok = false, px = 0, pz = 0;
    for (let k = 0; k < 14 && !ok; k++) { const a = Math.random() * 6.283, r = rnd(o.r0 ?? 4, o.r1 ?? 12); px = x + Math.cos(a) * r; pz = z + Math.sin(a) * r; ok = W.walkable(px, pz) && !inside(px, pz, -1) && (!o.hidden || Math.hypot(px - cam.x, pz - cam.z) > 40 || !W.los(cam, V(px, 1.5, pz))); }
    if (!ok) continue;
    try { wk(u, px, pz, { state: o.state || 'idle', runner: Math.random() < (o.run || 0) }); } catch (e) { continue; }
    if (o.goal && u.z) { u.z.goal = V(o.goal.x, 0, o.goal.z); u.z.state = 'investigate'; u.z.t = 60; }
    out.push([u, u.z]);
  }
  return out;
}

// ---- the lost survivor: hiding out there, follows whoever says "come with me", joins the camp
const LOST_NAMES = { f: ['Maya', 'Lena', 'Cora', 'Ana'], m: ['Danny', 'Eli', 'Sam', 'Theo'] };
function lostHost(dt, j, players) {
  if (!j.x) {   // somewhere out there: open ground, 55-110 m from the camp
    const W = A.world;
    for (let k = 0; k < 60; k++) { const a = Math.random() * 6.283, r = rnd(55, 110), x = SITE.x + Math.cos(a) * r, z = SITE.z + Math.sin(a) * r; if (W.walkable(x, z) && !(W.houseAt && W.houseAt(x, z, 0.5)) && (!W.bounds || (x > W.bounds.x0 + 6 && x < W.bounds.x1 - 6 && z > W.bounds.z0 + 6 && z < W.bounds.z1 - 6))) { j.x = +x.toFixed(1); j.z = +z.toFixed(1); break; } }
    if (!j.x) { j.ph = 'fail'; publish(); return; }
    const fem = Math.random() < 0.5; j.f = fem ? 1 : 0; j.nm = pick(LOST_NAMES[fem ? 'f' : 'm']); j.lp = 'wait'; j.px = j.x; j.pz = j.z; j.hp = 100;
    L.lostZ = spawnZ(j.x, j.z, mob() ? 2 : 3, { r0: 6, r1: 12, state: 'idle', hidden: true });
    publish(); return;
  }
  // follow: toward whoever asked (host moves them; position rides in the shared state)
  const u = VIS.lostFig; if (!u) return;
  if (j.lp === 'follow') {
    const who = j.by === myId() ? A.P : (NETM && NETM.proxies ? NETM.proxies().find(p => p.netId === j.by) : null);
    const tp = who && who.s ? who.s.pos : null;
    if (tp) {
      // you're inside the fence and they aren't: in through the gate (the front, then straight through)
      const S = u.s, uin = inside(S.pos.x, S.pos.z, -0.3), tin = inside(tp.x, tp.z, 0.3);
      if (!uin && tin) { const [ax, az] = toW(0, HD + 2.4), [bx, bz] = toW(0, HD - 2.6); if (u.thru || Math.hypot(S.pos.x - ax, S.pos.z - az) < 1.8) { u.thru = true; lostWalk(u, dt, bx, bz, 0.5, true); } else lostWalk(u, dt, ax, az, 1.2); }
      else { u.thru = false; lostWalk(u, dt, tp.x, tp.z, 2.2); }
      // stuck behind something for a while: they find their own way round (and turn up behind you)
      const pr = u.prog || (u.prog = { x: S.pos.x, z: S.pos.z, t: 0 });
      if (Math.hypot(S.pos.x - pr.x, S.pos.z - pr.z) > 0.8) { pr.x = S.pos.x; pr.z = S.pos.z; pr.t = 0; } else if (u.cmd && u.cmd.move != null) { pr.t += dt; if (pr.t > 4) { pr.t = 0; catchUp(u, tp.x, tp.z); } }
    }
    if (inside(u.s.pos.x, u.s.pos.z, 1.2)) { j.lp = 'home'; j.ph = 'done'; SH.joined.push({ n: j.nm, f: j.f }); reward(j, j.by); publish(); say(u, 'We made it. Thank you — I mean it.'); }
  }
  // the dead get them if you leave them
  if (j.lp !== 'home') for (const z of Z.list) { if (!z.active || !z.alive || !z.s) continue; if (z.s.pos.distanceTo(u.s.pos) < 1.1) { u.hitT = (u.hitT || 0) - dt; if (u.hitT <= 0) { u.hitT = rnd(1.4, 2.1); try { z.s.playUp('Zombie_Scratch', { rate: 1.1, fade: 0.1, fadeAt: 1.2, fadeOut: 0.3 }); } catch { } j.hp -= rnd(22, 34); voice(u, 'hurt'); if (j.hp <= 0) { j.lp = 'dead'; j.ph = 'fail'; SH.dead.push({ n: j.nm, r: 'lost', d: (A.G && A.G.day) || 1, why: 'out on the road' }); publish(); A.toast(`${j.nm} didn't make it.`, 'bad', 'skull'); } } } else if (z.s.pos.distanceTo(u.s.pos) < 14 && z.z && z.z.state !== 'chase') { z.z.goal = u.s.pos.clone(); z.z.state = 'investigate'; z.z.t = 4; } }
  L.lpub = (L.lpub || 0) - dt; if (L.lpub <= 0) { L.lpub = 0.3; const nx = +u.s.pos.x.toFixed(1), nz = +u.s.pos.z.toFixed(1); if (nx !== j.px || nz !== j.pz) { j.px = nx; j.pz = nz; publish(); } }
}
function catchUp(u, tx, tz) {
  const S = u.s, cam = A.camera.position, L0 = Math.hypot(tx - cam.x, tz - cam.z) || 1, ox = tx - (tx - cam.x) / L0 * 5, oz = tz - (tz - cam.z) / L0 * 5;
  if (A.world.walkable(ox, oz) && inside(ox, oz) === inside(tx, tz)) { S.place(ox, oz, Math.atan2(tx - ox, tz - oz)); u.path = null; u.thru = false; return true; }
  return false;
}
function lostWalk(u, dt, tx, tz, stop, direct = false) {
  const S = u.s, W = A.world, d = Math.hypot(tx - S.pos.x, tz - S.pos.z);
  if (d < stop) { u.path = null; u.cmd = null; return false; }
  u.pathT = (u.pathT || 0) - dt;
  if (direct) u.path = null;
  else if (!u.path || u.pathT <= 0) { u.pathT = 0.8; try { u.path = findPath(S.pos.x, S.pos.z, tx, tz, 20000); } catch { u.path = null; } }
  let gx = tx, gz = tz;
  if (u.path && u.path.length) { while (u.path.length > 1 && Math.hypot(u.path[0][0] - S.pos.x, u.path[0][1] - S.pos.z) < 0.7) u.path.shift(); gx = u.path[0][0]; gz = u.path[0][1]; }
  const dir = Math.atan2(gx - S.pos.x, gz - S.pos.z);
  if (d > 32 && !direct && catchUp(u, tx, tz)) return true;   // (left far behind: they catch up out of your sight, behind you, the way the squad does)
  u.cmd = { move: dir, speed: d > 6 ? (S.vr || 4) * 0.9 : (S.vw || 1.4) * 1.2 };
  return true;
}
function lostVis(dt, P) {
  const j = SH.job, live = j && j.k === 'lost' && j.x && j.lp && j.lp !== 'home' && j.lp !== 'dead' && (j.ph === 'on');
  let u = VIS.lostFig;
  if (!live) { if (u && u.s.visible) { if (j && j.lp === 'dead') { if (!u.dying) { u.dying = true; try { u.s.resetActs(); u.s.play('Death_D', { hold: true, fade: 0.12 }); } catch { } voice(u, 'die'); } u.s.update(dt, {}); return; } u.s.setVisible(false); } if (u && j && j.lp === 'home') { u.s.setVisible(false); } return; }
  if (!u || u.name !== j.nm) {
    if (u) { u.s.setVisible(false); }
    const bk = j.f ? 'f' : 'm', B = (VIS.lostBodies ||= {});   /* (one body each for a woman and a man, re-dressed: nothing piles up) */
    if (!B[bk]) B[bk] = makeFig({ role: 'sit', name: j.nm, fem: !!j.f, body: j.f ? 'michelle' : 'human' }, 'lost:' + j.nm);
    u = VIS.lostFig = B[bk]; if (!u) return;
    if (u.name !== j.nm) { try { LOOKS.applyLook(u.s, LOOKS.lookFor('camp:' + SITE.map + ':lost:' + j.nm, u.body)); if (u.body === 'michelle') styleFemale(u.s, hashStr(j.nm) % 12); } catch (e) { } u.name = j.nm; }
    u.s.resetActs(); u.s.place(j.px, j.pz, rnd(-3, 3)); u.s.setVisible(true); u.lp = ''; u.path = null; u.cmd = null; u.thru = false; u.prog = null;
  }
  u.dying = false;
  const S = u.s, W = A.world;
  if (!S.visible) S.setVisible(true);
  const dP = P ? P.s.pos.distanceTo(S.pos) : 99;
  if (j.lp === 'wait') {
    if (u.lp !== 'wait') { u.lp = 'wait'; S.resetActs(); S.play('Crouch_Idle', { loop: true, fade: 0.4 }); }
    S.lookAt = dP < 12 ? tV.set(P.s.pos.x, (P.s.gy || 0) + 1.6, P.s.pos.z) : null;
    if (dP < 25) { u.waveT = (u.waveT || 0) - dt; if (u.waveT <= 0) { u.waveT = rnd(5, 8); S.playUp('Interact', { rate: 1.2, fade: 0.2, fadeAt: 1.2, fadeOut: 0.3 }); voice(u, 'help'); if (dP < 14) say(u, pick(['Over here! Please!', 'Are you from the camp?', 'Don\'t leave me out here!'])); } }
    if (Math.hypot(S.pos.x - j.px, S.pos.z - j.pz) > 0.5) S.place(j.px, j.pz, S.yaw);
    S.update(dt, {});
  } else if (j.lp === 'follow') {
    if (u.lp !== 'follow') { u.lp = 'follow'; S.resetActs(); }
    if (!host()) { const d = Math.hypot(j.px - S.pos.x, j.pz - S.pos.z); u.cmd = d > 0.25 ? { move: Math.atan2(j.px - S.pos.x, j.pz - S.pos.z), speed: Math.min(4, d * 3) } : {}; if (d > 8) S.place(j.px, j.pz, S.yaw); }
    const cmd = u.cmd || {};
    S.update(dt, cmd);
    if (W.collide) W.collide(S.pos, 0.3);
    const gy = W.groundY ? W.groundY(S.pos.x, S.pos.z, S.pos.y || 0) : 0; if (S.setGround) S.setGround(gy || 0);
  }
}

// ---------------------------------------------------------------- a horde at the gate (with the night herd, when you're near)
function hordeHost(dt, players) {
  const G = A.G, ev = window.ZA_EV && window.ZA_EV.ST, h = SH.horde;
  const near = players.some(p => Math.hypot(p.x - SITE.x, p.z - SITE.z) < 140);
  if (!h && ev && ev.h && ev.h.ph === 'come' && ev.h.day === G.day && SH.hordeDay !== G.day && near && shown()) startHorde();
  if (h && h.ph === 'on') {
    const n = (L.hordeZ || []).filter(([u, zz]) => u.active && u.alive && u.z === zz).length;
    // the ones that got in go for the people
    for (const [u, zz] of L.hordeZ || []) if (u.active && u.alive && u.z === zz && inside(u.s.pos.x, u.s.pos.z, -1)) { const f = VIS.figs.find(q => q.alive && !q.gone && q.role !== 'watch'); if (f && zz.state !== 'chase') { zz.goal = f.s.pos.clone(); zz.state = 'investigate'; zz.t = 3; } }
    else if (u.active && u.alive && u.z === zz && SH.gate && !SH.gate.broken && zz.state !== 'chase') { const [gx, gz] = toW(0, HD + 0.9); zz.goal = V(gx, 0, gz); zz.state = 'investigate'; zz.t = 5; }
    if (n !== h.n) { h.n = n; publish(); }
    h.t = (h.t || 0) + dt;
    if (n === 0 || h.t > 420) { h.ph = 'over'; publish(); if (n === 0) { const rw = { zlux: 45 + SH.gate.hp / 2 | 0, items: [['rifleAmmo', 4]] }; giveReward(rw, 'You held the camp'); if (online() && NETM) NETM.event('camprw', { rw, why: 'You held the camp' }); } }
  }
}
export function startHorde() {
  if (!SITE || !host()) return;
  const G = A.G, [gx, gz] = toW(0, HD + 40);
  SH.hordeDay = G.day;
  L.hordeZ = spawnZ(gx, gz, mob() ? 8 : 14, { r0: 0, r1: 12, state: 'investigate', hidden: true, goal: { x: toW(0, HD + 1)[0], z: toW(0, HD + 1)[1] }, run: 0.3 });
  SH.horde = { ph: 'on', n: L.hordeZ.length, t: 0 }; SH.gate.open = 0; publish();
  A.toast(`A horde is coming for ${SITE.name}! Hold the gate!`, 'bad', 'horde');
  const f = VIS.figs.find(q => q.role === 'watch' && q.alive); if (f) { say(f, 'HORDE! On the road — dozens of them! Close the gate!', 3); voice(f, 'help'); }
}
// the dead inside the fence go for the people (the host decides who gets hurt)
function fenceHost(dt) {
  for (const z of Z.list) {
    if (!z.active || !z.alive || !z.s || !inside(z.s.pos.x, z.s.pos.z, -0.5)) continue;
    for (const u of VIS.figs) {
      if (!u.alive || u.gone || u.dying || u.role === 'watch') continue;
      const d = z.s.pos.distanceTo(u.s.pos);
      if (d < 7 && z.z && z.z.state !== 'chase') { z.z.goal = u.s.pos.clone(); z.z.state = 'investigate'; z.z.t = 2; }
      if (d < 1.15) {
        u.hitT = (u.hitT || 0) - dt;
        if (u.hitT <= 0) {
          u.hitT = rnd(1.3, 2.0); try { z.s.playUp('Zombie_Scratch', { rate: 1.1, fade: 0.1, fadeAt: 1.2, fadeOut: 0.3 }); } catch { }
          u.hp -= rnd(24, 36); voice(u, 'hurt'); try { ZA().fx.blood(V(u.s.pos.x, (u.s.pos.y || 0) + 1.3, u.s.pos.z), V(0, 0, 1), 0.6); } catch { }
          if (u.hp <= 0) figDie(u, 'the dead'); else if (online() && NETM) try { NETM.event('campfx', { hurt: u.name }); } catch { }
        }
      }
    }
  }
}

// ---------------------------------------------------------------- the dead remembered: a grave for each, outside the back fence
function graves() {
  if (!SITE || VIS.graveN === SH.dead.length) return;
  const T = THREE;
  for (const o of VIS.graves) o.removeFromParent(); VIS.graves = [];
  const wood = new T.MeshStandardMaterial({ color: 0x6a5238, roughness: 0.9 }), dirt = new T.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1 });
  SH.dead.forEach((d, i) => {
    const g = new T.Group(), lx = -7 + (i % 8) * 2, lz = -HD - 2.2 - Math.floor(i / 8) * 2.2, [x, z] = toW(lx, lz), gy = (A.world.groundY ? A.world.groundY(x, z, 0) : SITE.gy) || 0;
    g.position.set(x, gy, z); g.rotation.y = SITE.yaw + Math.PI;
    const m = (geo, mt, px, py, pz, sx, sy, sz) => { const o = new T.Mesh(geo, mt); o.position.set(px, py, pz); o.scale.set(sx, sy, sz); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    const B = new T.BoxGeometry(1, 1, 1);
    m(new T.SphereGeometry(0.5, 10, 6), dirt, 0, 0, 0.7, 0.9, 0.36, 1.9);
    m(B, wood, 0, 0.55, 0, 0.09, 1.1, 0.06); m(B, wood, 0, 0.82, 0, 0.6, 0.08, 0.06);
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x2 = c.getContext('2d');
    x2.fillStyle = '#c8b898'; x2.fillRect(0, 0, 256, 64); x2.fillStyle = '#2a2018'; x2.font = 'bold 30px "Marker Felt", sans-serif'; x2.textAlign = 'center'; x2.textBaseline = 'middle'; x2.fillText(d.n.toUpperCase(), 128, 24); x2.font = '18px "Marker Felt", sans-serif'; x2.fillText('DAY ' + d.d, 128, 50);
    const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace;
    const pl = new T.Mesh(new T.PlaneGeometry(0.5, 0.125), new T.MeshStandardMaterial({ map: tx, roughness: 0.9 })); pl.position.set(0, 0.62, 0.035); g.add(pl);
    const back = pl.clone(); back.rotation.y = Math.PI; back.position.z = -0.035; g.add(back);
    A.scene.add(g); VIS.graves.push(g);
  });
  VIS.graveN = SH.dead.length;
}

// ---------------------------------------------------------------- the fire's light and sound (pooled light: world.addLight)
function fireVis(dt, dP) {
  const [fx, fz] = toW(0, 0);
  if (!VIS.light && dP < 70 && A.world.addLight) { try { VIS.light = new THREE.PointLight(0xff8a3a, 0, 14, 1.7); A.world.addLight(VIS.light); VIS.light.position.set(fx, SITE.gy + 0.9, fz); } catch { VIS.light = null; } }
  const h = (A.G && A.G.hour) ?? 12, night = h < 6.5 || h > 18.5 ? 1 : h < 8 || h > 17 ? 0.5 : 0.12;
  if (VIS.light) VIS.light.intensity = dP < 70 && shown() ? (2.2 + Math.sin(C.t * 13) * 0.25 + Math.sin(C.t * 7.3) * 0.35) * night * 1.4 : 0;
  // the crackle and the pot (only near)
  const want = dP < 22 && shown();
  if (want && !VIS.fireSnd) { VIS.fireSnd = A.sound('r/fire_0', V(fx, SITE.gy + 0.5, fz), { loop: true, gain: 0.55, ref: 2.5 }); VIS.sizzle = VIS.figs.some(u => u.role === 'cook' && u.alive) ? A.sound('act/j_sizzle', V(fx, SITE.gy + 0.8, fz), { loop: true, gain: 0.18, ref: 1.5 }) : null; }
  else if (!want && VIS.fireSnd) { try { VIS.fireSnd.stop(0.6); VIS.sizzle && VIS.sizzle.stop(0.6); } catch { } VIS.fireSnd = VIS.sizzle = null; }
}

// ---------------------------------------------------------------- the ground inside cleared (ferns / weeds / bushes drawn as
// instances, no colliders: the town's instanced ground cover inside the yard is scaled away once, after the map's built)
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), mI = new THREE.Matrix4(), pI = V();
function clearInside() {
  if (L.cleared || !SITE || !A.scene) return; L.cleared = true;
  const mine = SITE.chaos && SITE.chaos.g;
  A.scene.traverse(o => {
    if (!o.isInstancedMesh || !o.count) return;
    for (let p0 = o; p0; p0 = p0.parent) if (p0 === mine) return;
    if (!o.boundingSphere && o.computeBoundingSphere) o.computeBoundingSphere();
    const bs = o.boundingSphere; if (bs && Math.hypot(bs.center.x + o.matrixWorld.elements[12] - SITE.x, bs.center.z + o.matrixWorld.elements[14] - SITE.z) > bs.radius + 16) return;
    let n = 0;
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, mI); pI.setFromMatrixPosition(mI); if (o.parent) pI.applyMatrix4(o.matrixWorld);
      if (Math.abs(pI.y - SITE.gy) > 2.5 || !inside(pI.x, pI.z, -0.6)) continue;
      o.setMatrixAt(i, ZERO); n++;
    }
    if (n) { o.instanceMatrix.needsUpdate = true; if (o.computeBoundingSphere) o.computeBoundingSphere(); }
  });
}

// ---------------------------------------------------------------- start-up / a new run / every frame
export function init(api) {
  A = api;
  injectCSS();
}
let netWired = false;
function wireNet() {
  if (netWired || !NETM || !NETM.on) return; netWired = true;
  NETM.on('event', m => {
    const d = m && m.d; if (!d || d.k !== 'ev' || !d.data) return;
    if (d.type === 'campq' && online() && !client()) hostDo(d.data.a, d.data, m.from);
    else if (d.type === 'camprw' && online()) giveReward(d.data.rw, d.data.why);
    else if (d.type === 'campfx' && client()) {
      const x = d.data; L.fxN = (L.fxN || 0) + 1;
      if (x.a) { const p = V(x.a[0], x.a[1], x.a[2]), q = V(x.a[3], x.a[4], x.a[5]); shotFx(p, q, x.g); const u = VIS.figs.find(f => f.name === x.n); if (u) { u.recoil = 1; u.aimK = 1; u.tgt = u.tgt || { s: { pos: p.clone().addScaledVector(q, 10) }, alive: true, active: true }; u.aimP.copy(p).addScaledVector(q, 10); u.face = Math.atan2(q.x, q.z); u.fxT = 2; } }
      if (x.bang) { VIS.shake = 1; gateSound('bang'); }
      if (x.hurt) { const u = VIS.figs.find(f => f.name === x.hurt); if (u) voice(u, 'hurt'); }
    }
  });
}
// a player asks the host for something (or does it, when they are the host / alone)
export function ask(a, data = {}) { if (!client()) return hostDo(a, data, myId()); try { NETM.event('campq', { a, ...data }, { to: NETM.hostId() }); } catch { } }
function hostDo(a, data, from) {
  const j = SH.job;
  if (a === 'accept' && j && j.ph === 'offer') { j.ph = 'on'; j.by = from; publish(); return; }
  if (a === 'meds' && j && j.k === 'meds' && j.ph === 'on') { j.ph = 'done'; publish(); reward(j, from); return; }
  if (a === 'follow' && j && j.k === 'lost' && j.ph === 'on' && j.lp === 'wait') { j.lp = 'follow'; j.by = from; publish(); return; }
  if (a === 'buy' && data.id) { SH.sold[data.id] = (SH.sold[data.id] || 0) + 1; publish(); return; }
  if (a === 'swap' && data.i != null) { SH.swp[data.i] = (SH.swp[data.i] || 0) + 1; publish(); return; }
  if (a === 'brace') { if (SH.gate.broken) { SH.gate.broken = 0; SH.gate.hp = Math.min(GATE_MAX, data.big ? 60 : 30); } else SH.gate.hp = Math.min(GATE_MAX, SH.gate.hp + (data.big ? 45 : 20)); publish(); return; }
}
function newRun() {
  const G = A.G, sv = G && G.stats && G.stats.camp;
  SH = freshSH(); L.found = false; L.jobT = rnd(35, 60); L.jobZ = null; L.hordeZ = null; L.lostZ = null; L.lastDay = -1;
  if (sv) { L.found = !!sv.found; SH.day = sv.day || 0; SH.sold = sv.sold || {}; SH.swp = sv.swp || {}; SH.dead = sv.dead || []; SH.joined = sv.joined || []; SH.done = sv.done || 0; SH.gate.hp = sv.gate ?? 100; SH.gate.broken = sv.broken || 0; SH.hordeDay = sv.hordeDay || 0; }
  for (const u of VIS.figs) { u.s.setVisible(false); if (u.gun) u.gun.visible = false; u.alive = true; u.hp = 100; u.dying = false; u.gone = false; u.tgt = null; u.aimK = 0; try { u.s.resetActs(); } catch { } placeFig(u); }   /* (the same bodies come back: nothing rebuilt) */
  VIS.graveN = -1;
  if (VIS.lostFig) { VIS.lostFig.s.setVisible(false); }
  if (VIS.markEl) VIS.markEl.style.display = 'none';
}
function allPos() {
  const out = []; const P = A.P; if (P && P.alive) out.push({ x: P.s.pos.x, z: P.s.pos.z });
  if (online() && NETM && NETM.proxies) for (const u of NETM.proxies()) if (u && u.s && u.alive !== false) out.push({ x: u.s.pos.x, z: u.s.pos.z });
  return out;
}
export function update(dt) {
  if (!A || !SITE || !VIS.built) return true;
  const G = A.G; if (!G) return true;
  if (!L.cleared && G.state === 'play') clearInside();
  if (G.runId !== L.runId) { L.runId = G.runId; newRun(); }
  wireNet();
  // the shared state from the host
  if (online() && NETM) {
    const sh = NETM.shared && NETM.shared.camp;
    if (client()) { if (sh && typeof sh === 'object' && sh.v !== SH.v) SH = JSON.parse(JSON.stringify(sh)); }
    else if (sh && sh.v > SH.v) SH = JSON.parse(JSON.stringify(sh));
  }
  const P = A.P, play = G.state === 'play' || G.state === 'bag' || (online() && G.state !== 'title');
  const out = G.phase === 'outbreak' && shown();
  if (!out || !P) { for (const u of VIS.figs) if (u.s.visible) { u.s.setVisible(false); if (u.gun) u.gun.visible = false; } if (VIS.light) VIS.light.intensity = 0; if (VIS.fireSnd) { VIS.fireSnd.stop(0.3); VIS.sizzle && VIS.sizzle.stop(0.3); VIS.fireSnd = VIS.sizzle = null; } marker(null); return true; }
  const dP = Math.hypot(P.s.pos.x - SITE.x, P.s.pos.z - SITE.z);
  // a new day: new stock, the gate patched up overnight, the bodies buried
  if (host() && G.day !== SH.day) { SH.day = G.day; SH.sold = {}; SH.swp = {}; if (SH.gate.broken || SH.gate.hp < GATE_MAX) { SH.gate.broken = 0; SH.gate.hp = GATE_MAX; } if (SH.horde && SH.horde.ph !== 'on') SH.horde = null; publish(); }
  // found it
  if (!L.found && dP < 30) { L.found = true; keepSave(); A.toast(`You found ${SITE.name} — survivors, a trader, work. It's on your compass now.`, 'good', 'people'); try { A.SND.sting && A.SND.sting('objective'); } catch { } const f = VIS.figs.find(u => u.role === 'gate' && u.alive); if (f) { say(f, 'Hey! You — you bit? No? Then come on in.', 3); voice(f, 'hey'); } }
  const live = play && G.state !== 'pause' && G.state !== 'result';
  if (live && host()) {
    L.tick += dt;
    if (L.tick >= 0.1) { const t = L.tick; L.tick = 0; const pl = allPos(); if (VIS.lostFig && SH.job && SH.job.lp === 'follow') pl.push({ x: VIS.lostFig.s.pos.x, z: VIS.lostFig.s.pos.z }); try { gateHost(t, pl); jobHost(t, pl); hordeHost(t, pl); if (dP < 160) fenceHost(t); } catch (e) { if (!L.err) { L.err = true; console.error('[camp] host', e); } } }
  }
  // the people: made when you're near; drawn when you're nearer; nothing at all when you're far
  const near = dP < (mob() ? 48 : 95);   /* [w9] integration: phones: 7 skinned people at 50-70 m were ~60 draw calls for a few pixels */
  if (dP < 140) syncFigs();
  for (const u of VIS.figs) {
    if (!near) { if (u.s.visible) { u.s.setVisible(false); if (u.gun) u.gun.visible = false; } continue; }
    try { if (live) figStep(u, dt, P, true); } catch (e) { if (!L.ferr) { L.ferr = true; console.error('[camp] fig', e); } }
  }
  // a client: whoever the host says died, dies here too
  if (client()) for (const u of VIS.figs) if (u.alive && SH.dead.some(d => d.n === u.name)) figDie(u);
  if (live) { try { gateVis(dt); lostVis(dt, P); fireVis(dt, dP); graves(); } catch (e) { if (!L.verr) { L.verr = true; console.error('[camp] vis', e); } } }
  marker(P);
  return true;
}

// ---------------------------------------------------------------- the compass, the objectives, a marker over a job's target
export function compassHTML(pos, camYaw, cw = 360) {
  if (!SITE || !L.found || !pos || !A || !A.G || A.G.phase !== 'outbreak') return '';
  let h = ''; const hw = cw / 2;
  const add = (x, z, label, cls) => { const a = Math.atan2(x - pos.x, z - pos.z), rel = wrapPi(a - camYaw), d = Math.hypot(x - pos.x, z - pos.z); if (d < 12 || Math.abs(rel) >= 1.4) return; h += `<span class="m evm ${cls}" style="left:${clamp(hw - rel / 1.4 * hw, Math.max(60, cw * 0.22), Math.min(cw - 60, cw * 0.78))}px;white-space:nowrap">${label} ${d.toFixed(0)}m</span>`; };
  add(SITE.x, SITE.z, '⛺ CAMP', 'camp');
  const t = jobTarget(); if (t) add(t.x, t.z, '◆', 'job');
  return h;
}
function jobTarget() {
  const j = SH.job; if (!j || j.ph !== 'on') return null;
  if (j.k === 'clear') { const [x, z] = toW(0, HD + 30); return { x, z, y: SITE.gy + 1.5, label: 'CLEAR THE ROAD' }; }
  if (j.k === 'lost' && j.x) { if (j.lp === 'wait') return { x: j.px, z: j.pz, y: 1.8, label: 'FIND ' + String(j.nm).toUpperCase() }; if (j.lp === 'follow') return { x: SITE.x, z: SITE.z, y: SITE.gy + 2, label: 'BACK TO CAMP' }; }
  if (j.k === 'meds') { const P = A.P; if (P && hasMeds()) return { x: stationOf('lead').x, z: stationOf('lead').z, y: SITE.gy + 2.2, label: 'THE LEADER' }; }
  return null;
}
export function objHTML() {
  if (!SITE || !L.found || !A || !A.G || A.G.phase !== 'outbreak') return '';
  let o = '';
  const j = SH.job;
  if (j && j.ph === 'on') {
    const J = JOBS[j.k];
    const what = j.k === 'meds' ? (hasMeds() ? 'Take the medicine to the camp leader' : 'Find a first aid kit, antibiotics or 2 bandages')
      : j.k === 'clear' ? (j.spawned ? `Clear the road outside the camp gate <small>${j.n} left</small>` : 'Go out the camp gate and down the road')
      : j.lp === 'wait' ? `Find <b>${esc(j.nm)}</b> and bring them back` : `Get <b>${esc(j.nm)}</b> back inside the camp`;
    o += `<div class="o side">${icon('note')}<span><small>CAMP JOB · ${esc(J.title)}</small><br>${what}</span></div>`;
  } else if (j && j.ph === 'offer') o += `<div class="o side">${icon('people')}<span>The camp leader has work for you</span></div>`;
  if (SH.horde && SH.horde.ph === 'on') o += `<div class="dl hot">${icon('horde')}CAMP UNDER ATTACK · GATE ${SH.gate.broken ? 'DOWN' : Math.round(SH.gate.hp) + '%'}</div>`;
  return o;
}
const mv = V();
function marker(P) {
  if (!VIS.markEl) { VIS.markEl = document.createElement('div'); VIS.markEl.className = 'evMark job'; VIS.markEl.style.display = 'none'; document.body.appendChild(VIS.markEl); }
  const el = VIS.markEl, t = P && A.G.state === 'play' ? jobTarget() : null;
  if (!t) { el.style.display = 'none'; return; }
  mv.set(t.x, t.y, t.z).project(A.camera);
  const d = Math.hypot(P.s.pos.x - t.x, P.s.pos.z - t.z);
  if (mv.z > 1 || Math.abs(mv.x) > 1.05 || Math.abs(mv.y) > 1.05 || d < 3) { el.style.display = 'none'; return; }
  el.style.display = '';
  const k = t.label + '|' + Math.round(d); if (el._k !== k) { el._k = k; el.innerHTML = `${icon('target')}<b>${esc(t.label)}</b><span>${Math.round(d)} m</span>`; }
  el.style.transform = `translate(${((mv.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - mv.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%, -100%)`;
}

// ---------------------------------------------------------------- what the activities need (js/act/camp.js)
export function figs() { return VIS.figs; }
export function figOf(role) { return VIS.figs.find(u => u.role === role && u.alive && !u.gone && !u.dying) || null; }
export function lostFig() { const j = SH.job; return j && j.k === 'lost' && j.ph === 'on' && j.lp === 'wait' && VIS.lostFig && VIS.lostFig.s.visible ? VIS.lostFig : null; }
export function custOf(role) { const S0 = STN[role]; if (!S0 || !S0.cust) return null; const [x, z] = toW(S0.cust[0], S0.cust[1]); return { x, z }; }
export function seats() { return LOGS.map((Lg, i) => { const [x, z] = toW(Lg.x, Lg.z + (Lg.along === 'z' ? 0.55 : 0)), [x2, z2] = toW(Lg.x + (Lg.along === 'x' ? 0.55 : 0), Lg.z); return i === 2 ? { x: x2, z: z2, yaw: SITE.yaw + Lg.ly, y: 0.44, floorY: SITE.gy } : { x, z, yaw: SITE.yaw + Lg.ly, y: 0.44, floorY: SITE.gy }; }); }
export function gatePoint() { const [x, z] = toW(0, HD - 1.1); return { x, z, y: 1.1, floorY: SITE.gy, yaw: SITE.yaw }; }
export const gate = () => SH.gate;
export const horde = () => SH.horde;
export const dead = () => SH.dead;
export const campName = () => SITE ? SITE.name : '';
export function hasMeds() { const inv = A.G.inv || {}; return MEDS.some(([id, n]) => (inv[id] || 0) >= n); }
export function giveMeds() {
  const G = A.G, inv = G.inv; const m = MEDS.find(([id, n]) => (inv[id] || 0) >= n); if (!m) return false;
  inv[m[0]] -= m[1]; if (!inv[m[0]]) delete inv[m[0]];
  A.toast(`Handed over: ${m[1] > 1 ? m[1] + ' × ' : ''}${ITEMS[m[0]].name}`, 'grey', ITEM_ICON[m[0]] || 'medkit');
  ask('meds'); return true;
}
export function leaderTalk() {
  const d = SH.dead; if (!d.length) return pick(LINES.lead);
  const last = d[d.length - 1];
  return pick([`We lost ${last.n} on day ${last.d}. I keep looking at the fire like they'll walk back in.`, `${d.length === 1 ? last.n + '\'s' : d.length + ' of ours are'} buried out back. We don't forget them.`, `Since ${last.n}... nobody sleeps much.`]);
}
export function sayAs(u, text) { if (u) { say(u, text, 3); voice(u, 'hello'); } }
export function brace(big) {
  ask('brace', { big: !!big }); gateSound('fix');
}
// ---- the trader's day: stock seeded by map and day (everyone online sees the same shelf), less what's been sold
export function stock() {
  const day = (A.G && A.G.day) || 1, r = seeded(hashStr('trade:' + (SITE ? SITE.map : 'x') + ':' + day));
  const pool = CAT.filter(c => ITEMS[c[0]]), out = [], n = mob() ? 8 : 9;
  const sh = [...pool]; for (let i = sh.length - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [sh[i], sh[k]] = [sh[k], sh[i]]; }
  for (const c of sh.slice(0, n)) { const left = Math.max(1, Math.round(c[2] * (0.5 + r() * 0.7))), price = Math.max(2, Math.round(c[1] * (0.8 + r() * 0.45))); out.push({ id: c[0], price, max: left, left: Math.max(0, left - (SH.sold[c[0]] || 0)), n: c[3] || 1 }); }
  return out;
}
export function swaps() {
  const day = (A.G && A.G.day) || 1, r = seeded(hashStr('swap:' + (SITE ? SITE.map : 'x') + ':' + day)), out = [];
  const ok = SWAPS.map((s, i) => [s, i]).filter(([s]) => ITEMS[s[0][0]] && ITEMS[s[1][0]]);
  for (let k = 0; k < 3 && ok.length; k++) { const [s, i] = ok.splice(Math.floor(r() * ok.length), 1)[0]; out.push({ i, give: s[0], get: s[1], left: Math.max(0, 2 - (SH.swp[i] || 0)) }); }
  return out;
}
export const sellPrice = id => SELL[id] || 0;
export function noteBuy(id) { ask('buy', { id }); }
export function noteSwap(i) { ask('swap', { i }); }
export function acceptJob() { ask('accept'); }
export function followMe() { ask('follow'); }

function injectCSS() {
  if (document.getElementById('campCSS')) return;
  const s = document.createElement('style'); s.id = 'campCSS'; s.textContent = `
  #compass span.m.evm.camp { color: #9fe0a8 !important; }
  #actGame.cpUI .box { width: min(720px, 100%); }
  #actGame.cpUI .bd > * { align-self: stretch; }
  #actGame.cpUI .ft { opacity: 1; display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
  #actGame.cpUI .mgb.go { background: linear-gradient(180deg, rgba(232,200,96,.38), rgba(232,200,96,.16)); border-color: #e8c860; }
  .cpTabs { display: flex; gap: 6px; flex-wrap: wrap; margin: 2px 0 10px; }
  .cpTabs button { flex: 1 1 0; min-width: 84px; min-height: 44px; padding: 8px 10px; background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.18); color: #e8e2d4; font: 600 13px Oswald, sans-serif; letter-spacing: .12em; text-transform: uppercase; border-radius: 3px; cursor: pointer; }
  .cpTabs button.on { background: linear-gradient(180deg, rgba(232,200,96,.3), rgba(232,200,96,.12)); border-color: #c9a24a; color: #fff; }
  .cpWal { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 0 0 10px; font: 15px Oswald, sans-serif; color: #f0e6c8; } .cpWal .ic { width: 20px; height: 20px; color: #e8c860; }
  .cpNote { color: #b9b0a3; font: 13px/1.4 Oswald, sans-serif; margin: 0 0 8px; overflow-wrap: anywhere; }
  .cpSwap { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .cpSwap .ic { width: 22px; height: 22px; color: #f0d27a; } .cpSwap .arr { color: #c9a24a; font-size: 18px; }
  .cpGrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
  .cpGrid .zsIt button { min-height: 44px; }
  .cpJob { padding: 10px 12px; border: 1px solid rgba(232,200,96,.35); background: rgba(232,200,96,.07); border-radius: 3px; font: 14px/1.45 Oswald, sans-serif; color: #efe8d8; overflow-wrap: anywhere; }
  .cpJob b { color: #f0d27a; } .cpJob small { display: block; color: #a9a094; letter-spacing: .14em; margin-bottom: 4px; }
  .cpDead { margin-top: 10px; font: 13px Oswald, sans-serif; color: #a9a094; } .cpDead b { color: #e8d8c0; }
  `;
  document.head.appendChild(s);
}
export const _test = { get SH() { return SH; }, set SH(v) { SH = v; }, L, VIS, get SITE() { return SITE; }, startHorde, stock, swaps, publish, hostDo, toW, inside, newRun };
