// Zombie_Apocalypse — [content] THE SAFEHOUSE (every map).
// Walk into any building once the outbreak's begun, look at the floor, USE: "Make this your safehouse". You spray a
// mark on the wall by the door and hang a rag flag over it; the compass shows ⚑ and the distance from then on.
// Inside your safehouse the same USE (aim at the floor) opens the BUILD menu (big buttons, mouse or touch):
//   STASH       a wooden footlocker: put things in, take them out (kept in the run save)
//   BED         pallets, a mattress, a blanket: sleep through to 6 am, only with no dead close by (a fade; the day/night
//               clock runs on through the hours: the light, the hunger, the generator's fuel, the rain barrel)
//   GENERATOR   an open-frame petrol generator with a work light on a mast. Needs fuel (craft.js's 'fuel', 1 litre = 3
//               hours). Lights the place (world.addLight: pooled, never a new THREE light) and it's LOUD: the dead hear it
//   RAIN BARREL a blue drum under a tarp funnel, outside: fills while it rains; fill an empty bottle, or drink
//   WORKBENCH   repair your melee weapons (nails or cloth), and crafting next to it is twice as fast (craft.js asks
//               window.ZA_SAFE.craftK())
// You place a thing by walking it into position: a see-through copy follows you (green: fits, red: it says why), USE
// puts it down. Everything is a modelled object with a real collider.
// At night the dead sometimes come for the safehouse (more when the generator's running); boards nailed over its
// doors and windows (craft.js) keep the raid smaller and hold them off — if they get in with nobody home, they wreck
// some of the stash.
// ONLINE: one safehouse for the whole group, run by the host. Clients ask ('shq'), the host does it and tells everyone
// the new state ('sh'); things taken out of the stash come back to the one who asked ('shg'). A joiner asks ('shr').
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import ACT from './act/core.js';
import { ITEMS } from './loot.js';
import { MELEE } from './melee.js';
import { Z } from './zombies.js';
import * as MP from './mp.js';
import { PROFILE } from './mobile.js';
import * as TX from './tex.js';
import { icon, ITEM_ICON } from './icons.js';

const A = ACT.A;
const LOW = !!PROFILE;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const ZA = () => window.ZA || {};
const NET = () => MP.NETMOD;
const online = () => { try { return MP.on(); } catch { return false; } };
const client = () => { try { return MP.isClient(); } catch { return false; } };
const myId = () => { try { return online() ? NET().localId : 0; } catch { return 0; } };
const inv = () => (A.G && A.G.inv) || {};
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const snd = (name, pos, opt) => { try { return A.sound(name, pos, opt); } catch { return { stop() { } }; } };
const HOUR = 40;   // (main.js: real seconds per game hour)

// ================================================================ what you can build
const KINDS = ['stash', 'bed', 'gen', 'rain', 'bench'];
const DEF = {
  stash: { name: 'Stash box', em: '🧰', does: 'A wooden footlocker. Keep food, ammo and supplies safe here.', hx: 0.46, hz: 0.27, h: 0.52, dist: 1.0, inside: true, vault: true, use: [0, 0.5, 0.34] },
  bed: { name: 'Bed', em: '🛏', does: 'Pallets and a mattress. Sleep till morning — only with no dead nearby.', hx: 1.0, hz: 0.5, h: 0.42, dist: 1.25, inside: true, vault: true, use: [0.15, 0.42, 0.55] },
  gen: { name: 'Generator', em: '⚡', does: 'Petrol generator + work light. Needs fuel. LOUD — the dead hear it.', hx: 0.34, hz: 0.27, h: 0.58, dist: 1.05, inside: false, use: [0.1, 0.45, 0.33] },
  rain: { name: 'Rain barrel', em: '🛢', does: 'Catches rain (put it OUTSIDE). Fill empty bottles with water.', hx: 0.36, hz: 0.36, h: 1.15, dist: 1.15, outside: true, use: [0, 0.6, 0.4] },
  bench: { name: 'Workbench', em: '🔨', does: 'Repair your melee weapons. Crafting next to it is twice as fast.', hx: 0.76, hz: 0.33, h: 0.95, dist: 1.1, inside: false, use: [0, 0.9, 0.42] },
};
const FUEL_H = 3;          // game hours of power from a litre
const WATER_CAP = 8;       // bottles' worth in the barrel
const STORABLE = id => { const I = ITEMS[id]; return !!I && !I.one && ['food', 'drink', 'med', 'throw', 'tool', 'ammo', 'cash'].includes(I.cat); };

// ================================================================ the shared state (the host's is the real one)
const blank = () => ({ v: 1, map: null, h: null, hx: 0, hz: 0, name: '', objs: {}, stash: {}, fuel: 1, gen: false, water: 0, raid: null, by: '' });
let ST = blank(), rev = 1;
const claimed = () => ST.h != null && ST.map === (A.world && A.world.mapId);
function houseRec() {
  const W = A.world; if (!W || !claimed()) return null;
  return W.houses.find(H => H.id === ST.h && Math.abs(H.x - ST.hx) < 0.6 && Math.abs(H.z - ST.hz) < 0.6) || null;
}
const hName = H => { const n = (H && H.name) || 'building'; return /^(house|building) \d+$/i.test(n) ? 'this house' : n.replace(/^the /i, 'the '); };

// ---- the host does everything (single player: you're the host)
function ask(a, data = {}) {
  if (client()) { try { NET().event('shq', { a, ...data }, { to: NET().hostId() }); } catch { } return; }
  hostDo(a, data, myId());
}
function giveTo(from, id, n) {
  if (!n) return;
  if (from === myId()) { const f = ZA().addItem; if (f) f(id, n); else inv()[id] = (inv()[id] || 0) + n; return; }
  try { NET().event('shg', { id, n }, { to: from }); } catch { }
}
function hostDo(a, d, from) {
  const W = A.world; if (!W) return;
  const prev = JSON.stringify(ST);
  if (a === 'claim') {
    const H = W.houses.find(h => h.id === d.h); if (!H) return;
    const moving = claimed() && ST.h !== H.id;
    ST.map = W.mapId; ST.h = H.id; ST.hx = H.x; ST.hz = H.z; ST.name = hName(H); ST.by = d.by || '';
    if (moving) { ST.objs = {}; ST.gen = false; }
  } else if (a === 'abandon') {
    ST = blank();
  } else if (a === 'place') {
    if (!claimed() || !DEF[d.k] || !isFinite(d.x) || !isFinite(d.z)) return;
    ST.objs[d.k] = { x: +(+d.x).toFixed(2), z: +(+d.z).toFixed(2), yaw: +Math.atan2(Math.sin(+d.yaw || 0), Math.cos(+d.yaw || 0)).toFixed(3), fy: +(+d.fy || 0).toFixed(2) };
  } else if (a === 'pickup') {
    delete ST.objs[d.k]; if (d.k === 'gen') ST.gen = false;
  } else if (a === 'put') {
    if (!claimed() || !STORABLE(d.id) || !(d.n > 0)) { giveTo(from, d.id, d.n | 0); return; }
    ST.stash[d.id] = (ST.stash[d.id] || 0) + (d.n | 0);
  } else if (a === 'take') {
    const have = ST.stash[d.id] || 0, n = Math.min(have, d.n | 0); if (n <= 0) return;
    ST.stash[d.id] = have - n; if (!ST.stash[d.id]) delete ST.stash[d.id];
    giveTo(from, d.id, n);
  } else if (a === 'fuel') {
    ST.fuel = Math.min(FUEL_H * 4, (ST.fuel || 0) + FUEL_H * (d.n | 0));
  } else if (a === 'gen') {
    ST.gen = !!d.on && (ST.fuel || 0) > 0.01 && !!ST.objs.gen;
  } else if (a === 'fill') {   // (the asker already put an empty bottle in)
    if ((ST.water || 0) >= 1 && ST.objs.rain) { ST.water -= 1; giveTo(from, 'water', 1); } else giveTo(from, 'bottle', 1);
  } else if (a === 'sip') {
    if ((ST.water || 0) >= 0.5 && ST.objs.rain) { ST.water -= 0.5; if (from === myId()) drink(); else try { NET().event('shg', { sip: 1 }, { to: from }); } catch { } }
  }
  if (JSON.stringify(ST) !== prev) publish();
}
function drink() { const G = A.G; if (!G) return; G.water = clamp((G.water || 0) + 22, 0, 100); try { A.SND.eat && A.SND.eat(); } catch { } A.toast('Rainwater. Cold, tastes of tarp. Good.', 'good', 'water'); }
let lastPub = 0;
function publish() {
  rev++; lastPub = performance.now();
  if (online() && !client()) { try { NET().event('sh', ST); } catch { } }
  onState();
}
// ---- everyone: what changed (toasts), then the world catches up in frame()
let seen = { raid: null, h: null };
function onState() {
  const R = ST.raid, ph = R ? R.n + R.ph : null;
  if (ph !== seen.raid && R) {
    const P = A.P, H = houseRec(), far = !P || !H || Math.hypot(P.s.pos.x - H.x, P.s.pos.z - H.z) > 60;
    if (R.ph === 'come') { A.toast(far ? 'The dead are heading for your safehouse!' : 'Something\'s coming for the safehouse — hold the doors', 'bad', 'horde'); if (!far) A.think('Listen. They\'re outside. They know we\'re in here.', 3.2); }
    if (R.ph === 'over' && seen.raid && seen.raid.endsWith('come')) A.toast(R.lost ? `The raid's over. They wrecked ${R.lost} thing${R.lost > 1 ? 's' : ''} in the stash.` : R.inside ? 'The raid\'s over. They got in, but the stash is fine.' : 'The raid\'s over. The safehouse held.', R.lost ? 'warn' : 'good', 'horde');
    if (R.ph === 'in') A.toast('They\'re INSIDE the safehouse!', 'bad', 'horde');
  }
  seen.raid = ph;
  if (ST.h !== seen.h) { if (ST.h != null && online() && claimed()) A.toast(`New safehouse: ${ST.name}`, 'good', 'check'); seen.h = ST.h; }
  refreshUI();
}

// ---- the net (craft.js's pattern: raw 'event' messages)
let netOn = false, askedFor = null;
function netInit() {
  if (netOn) return; const N = NET(); if (!N || !N.on) return; netOn = true;
  N.on('event', m => {
    const d = m && m.d; if (!d || d.k !== 'ev') return;
    const t = d.type, data = d.data || {};
    if (t === 'sh') { if (client()) { ST = { ...blank(), ...data }; rev++; onState(); } }
    else if (t === 'shq') { if (MP.isHost()) hostDo(data.a, data, m.from); }
    else if (t === 'shg') { if (data.sip) drink(); else if (data.id) { const f = ZA().addItem; if (f) f(data.id, data.n | 0); } refreshUI(); }
    else if (t === 'shr') { if (MP.isHost()) { try { N.event('sh', ST, { to: m.from }); } catch { } } }
  });
}

// ---- saves (main.js runData / applyRun)
let pendingSave = null;
export function snap() { return claimed() ? JSON.parse(JSON.stringify(ST)) : null; }
export function restore(d) { pendingSave = d && d.h != null ? d : null; }

// ================================================================ the models (designed: pallets, straps, fins, a vise...)
const MATS = {};
const M = (k, f) => MATS[k] || (MATS[k] = f());
const std = o => new THREE.MeshStandardMaterial(o);
const mat = {
  wood: () => M('wood', () => std({ ...TX.relief(TX.plankTexture(), 0.8), color: 0xc8b49a, roughness: 0.86 })),
  dark: () => M('dark', () => std({ ...TX.relief(TX.plankTexture(), 0.8), color: 0x7a5c44, roughness: 0.8 })),
  olive: () => M('olive', () => std({ map: TX.paintedMetalTexture([74, 84, 54]), roughness: 0.62, metalness: 0.25 })),
  iron: () => M('iron', () => std({ color: 0x2e2f31, roughness: 0.5, metalness: 0.75 })),
  steel: () => M('steel', () => std({ color: 0x9a9ea2, roughness: 0.34, metalness: 0.85 })),
  brass: () => M('brass', () => std({ color: 0xb08a3a, roughness: 0.32, metalness: 0.85 })),
  red: () => M('red', () => std({ map: TX.paintedMetalTexture([176, 36, 26]), roughness: 0.45, metalness: 0.3 })),
  orange: () => M('orange', () => std({ map: TX.paintedMetalTexture([214, 120, 30]), roughness: 0.5, metalness: 0.3 })),
  engine: () => M('engine', () => std({ color: 0x3c3e40, roughness: 0.55, metalness: 0.6 })),
  rubber: () => M('rubber', () => std({ color: 0x141414, roughness: 0.92 })),
  ticking: () => M('ticking', () => std({ ...TX.relief(TX.fabricTexture([200, 194, 172], 21), 0.6), roughness: 0.95 })),
  wool: () => M('wool', () => std({ ...TX.relief(TX.fabricTexture([110, 46, 38], 23), 0.9), roughness: 1 })),
  pillow: () => M('pillow', () => std({ ...TX.relief(TX.fabricTexture([214, 210, 198], 25), 0.5), roughness: 0.95 })),
  drum: () => M('drum', () => std({ color: 0x1d5aa6, roughness: 0.42, metalness: 0.05 })),
  tarp: () => M('tarp', () => std({ map: TX.canvasClothTexture([52, 92, 150]), roughness: 0.9, side: THREE.DoubleSide })),
  stick: () => M('stick', () => std({ map: TX.plankTexture(), color: 0x6e5a42, roughness: 0.95 })),
  peg: () => M('peg', () => std({ color: 0x8a6a48, roughness: 0.9 })),
  glass: () => M('glass', () => std({ color: 0xbfd8e6, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.35 })),
  water: () => M('water', () => std({ color: 0x3a7ab0, roughness: 0.1, transparent: true, opacity: 0.8 })),
  yellow: () => M('yellow', () => std({ map: TX.paintedMetalTexture([222, 178, 34]), roughness: 0.45, metalness: 0.3 })),
  cable: () => M('cable', () => std({ color: 0x1a1a1a, roughness: 0.7 })),
  dim: () => M('dim', () => std({ color: 0x1e1712, roughness: 1 })),
  cloth: () => M('cloth', () => std({ map: TX.canvasClothTexture([150, 40, 32]), roughness: 0.95, side: THREE.DoubleSide })),
};
// parts are gathered per material and merged: a few draw calls per object (phones)
function kit() {
  const parts = new Map(), out = new THREE.Group();
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz)));
    if (!parts.has(m)) parts.set(m, []); parts.get(m).push(g);
  };
  const rod = (a, b, r, m, n = 8) => {   // a round bar from a to b
    const d = V().subVectors(b, a), L = d.length(), g = new THREE.CylinderGeometry(r, r, L, n).toNonIndexed();
    g.applyMatrix4(new THREE.Matrix4().compose(V().addVectors(a, b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1)));
    if (!parts.has(m)) parts.set(m, []); parts.get(m).push(g);
  };
  const done = (into = out) => { for (const [m, list] of parts) { const g = mergeGeometries(list, false); if (!g) continue; g.computeBoundingSphere(); const me = new THREE.Mesh(g, m); me.castShadow = !LOW; me.receiveShadow = true; into.add(me); } parts.clear(); return into; };
  return { add, rod, done, out };
}
const RB = {};
const rb = (w, h, d, r = 0.02, s = 2) => { const k = [w, h, d, r, s].join(); return RB[k] || (RB[k] = new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001))); };
const cy = (rt, rb2, h, n = 14, open = false) => new THREE.CylinderGeometry(rt, rb2, h, n, 1, open);

function buildStash() {
  const K = kit(), w = mat.wood(), ir = mat.iron(), br = mat.brass();
  K.add(rb(0.9, 0.4, 0.5, 0.015), w, 0, 0.2, 0);
  for (const x of [-0.28, 0.28]) K.add(rb(0.05, 0.408, 0.508, 0.006), ir, x, 0.2, 0);   // iron straps
  for (const x of [-0.43, 0.43]) for (const z of [-0.23, 0.23]) { K.add(rb(0.075, 0.075, 0.075, 0.01), ir, x, 0.036, z); K.add(rb(0.07, 0.06, 0.07, 0.01), ir, x, 0.37, z); }
  for (const x of [-0.455, 0.455]) { K.add(new THREE.TorusGeometry(0.06, 0.011, 6, 12, Math.PI), ir, x, 0.27, 0, 0, Math.PI / 2, Math.PI); K.add(rb(0.02, 0.05, 0.16, 0.005), ir, x, 0.3, 0); }
  K.add(rb(0.84, 0.004, 0.44, 0.001, 1), mat.dim(), 0, 0.401, 0);   // inside, in the dark
  K.add(rb(0.06, 0.07, 0.012, 0.004), ir, 0, 0.36, 0.256);   // the hasp's staple plate
  K.add(rb(0.05, 0.055, 0.024, 0.008), br, 0, 0.3, 0.27);   // padlock
  K.add(new THREE.TorusGeometry(0.017, 0.005, 6, 10, Math.PI), mat.steel(), 0, 0.327, 0.27);
  const g = K.done();
  // the lid: hinged at the back edge
  const lid = new THREE.Group(); lid.name = 'lid'; lid.position.set(0, 0.4, -0.25);
  const L = kit(); L.add(rb(0.92, 0.09, 0.52, 0.02), w, 0, 0.045, 0.25); for (const x of [-0.28, 0.28]) L.add(rb(0.052, 0.094, 0.524, 0.006), ir, x, 0.045, 0.25);
  L.add(rb(0.05, 0.085, 0.012, 0.004), ir, 0, -0.01, 0.512); L.add(rb(0.3, 0.02, 0.03, 0.008), mat.rubber(), 0, 0.1, 0.26);
  L.done(lid); g.add(lid);
  return g;
}
function buildBed() {
  const K = kit(), w = mat.wood();
  for (const px of [-0.5, 0.5]) {   // two pallets
    for (const sx of [-0.44, 0, 0.44]) K.add(rb(0.09, 0.09, 0.96, 0.01), mat.dark(), px + sx, 0.045, 0);
    for (let i = 0; i < 6; i++) K.add(rb(0.98, 0.022, 0.13, 0.006), w, px, 0.101, -0.41 + i * 0.164, 0, (i % 2 ? 0.01 : -0.008), 0);
  }
  K.add(rb(1.92, 0.17, 0.9, 0.06, 3), mat.ticking(), 0, 0.197, 0);
  K.add(rb(0.42, 0.11, 0.62, 0.05, 3), mat.pillow(), -0.7, 0.33, 0, 0, 0.05, -0.12);
  // the blanket, thrown over the foot end and hanging off the sides
  const bg = new THREE.BoxGeometry(1.22, 0.024, 1.12, 14, 1, 12), p = bg.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), over = Math.max(0, Math.abs(z) - 0.44);
    const n = Math.sin(x * 9.1 + z * 4.3) * 0.009 + Math.sin(x * 17 - z * 11) * 0.005;
    p.setXYZ(i, x + Math.sin(z * 6) * 0.01, p.getY(i) - over * 1.05 + n * (1 - over * 3), Math.sign(z) * (Math.min(Math.abs(z), 0.44) + over * 0.25));
  }
  bg.computeVertexNormals();
  K.add(bg, mat.wool(), 0.33, 0.295, 0);
  K.add(cy(0.035, 0.035, 0.94, 10), mat.wool(), -0.28, 0.3, 0, Math.PI / 2, 0, 0);   // the turned-down top edge
  return K.done();
}
function buildGen() {
  const K = kit(), fr = mat.rubber(), b = mat.iron();
  const X = 0.3, Zf = 0.22, Y0 = 0.05, Y1 = 0.5;
  for (const x of [-X, X]) for (const z of [-Zf, Zf]) { K.rod(V(x, Y0, z), V(x, Y1 - 0.03, z), 0.016, b); K.add(cy(0.03, 0.035, 0.04, 10), fr, x, 0.02, z); }
  for (const z of [-Zf, Zf]) { K.rod(V(-X, Y1, z), V(X, Y1, z), 0.016, b); K.rod(V(-X, Y0, z), V(X, Y0, z), 0.016, b); }
  for (const x of [-X, X]) { K.rod(V(x, Y1 - 0.03, -Zf), V(x, Y1 - 0.03, Zf), 0.016, b); K.rod(V(x, Y0, -Zf), V(x, Y0, Zf), 0.016, b); }
  for (const x of [-X, X]) for (const z of [-Zf, Zf]) K.add(new THREE.SphereGeometry(0.019, 8, 6), b, x, Y1 - 0.015, z);
  K.add(rb(0.5, 0.15, 0.36, 0.055, 3), mat.red(), 0.02, 0.46, 0);   // the tank
  K.add(cy(0.036, 0.036, 0.03, 14), fr, 0.14, 0.548, 0.04); K.add(cy(0.022, 0.022, 0.008, 12), mat.steel(), -0.08, 0.538, 0.05);
  K.add(rb(0.22, 0.24, 0.26, 0.03), mat.engine(), -0.12, 0.2, -0.01);   // the engine
  for (let i = 0; i < 6; i++) K.add(rb(0.2, 0.006, 0.27, 0.002, 1), mat.engine(), -0.12, 0.3 + i * 0.013, -0.01);   // cooling fins on the head
  K.add(cy(0.095, 0.095, 0.05, 18), mat.rubber(), -0.255, 0.2, 0.02, 0, 0, Math.PI / 2);   // recoil starter
  K.add(rb(0.02, 0.025, 0.09, 0.008), fr, -0.29, 0.29, 0.02);
  K.add(cy(0.11, 0.11, 0.2, 18), mat.orange(), 0.15, 0.2, -0.02, 0, 0, Math.PI / 2);   // the alternator
  K.add(cy(0.095, 0.095, 0.02, 18), b, 0.26, 0.2, -0.02, 0, 0, Math.PI / 2);
  for (let i = 0; i < 5; i++) K.add(rb(0.012, 0.012, 0.11, 0.003, 1), fr, 0.272, 0.15 + i * 0.025, -0.02);
  K.add(rb(0.26, 0.15, 0.02, 0.008), mat.steel(), 0.1, 0.24, 0.215);   // the panel: two sockets, a breaker, an hour meter
  for (const x of [0.04, 0.12]) K.add(rb(0.045, 0.055, 0.012, 0.006), fr, x, 0.24, 0.228);
  K.add(rb(0.02, 0.03, 0.02, 0.004), mat.red(), 0.19, 0.27, 0.228); K.add(rb(0.04, 0.025, 0.008, 0.004), mat.glass(), 0.19, 0.215, 0.228);
  K.add(cy(0.05, 0.05, 0.2, 14), mat.steel(), -0.1, 0.36, -0.17, 0, 0, Math.PI / 2); K.add(rb(0.22, 0.09, 0.012, 0.004), b, -0.1, 0.38, -0.225);   // muffler + its heat shield
  // the light mast clamped to the frame's back corner, a caged lamp on top tilted at the room
  K.rod(V(X, Y1, -Zf), V(X, 1.72, -Zf), 0.014, mat.steel()); K.add(rb(0.05, 0.06, 0.05, 0.01), b, X, Y1 - 0.02, -Zf); K.add(rb(0.04, 0.04, 0.04, 0.008), b, X, 1.15, -Zf);
  const g = K.done();
  const head = new THREE.Group(); head.name = 'head'; head.position.set(X, 1.75, -Zf); head.rotation.x = 0.5;
  const H = kit(); H.add(rb(0.22, 0.17, 0.09, 0.02), mat.yellow(), 0, 0, -0.02); for (const dx of [-0.07, 0, 0.07]) H.rod(V(dx, -0.085, 0.03), V(dx, 0.085, 0.03), 0.004, b, 5);
  H.add(rb(0.12, 0.02, 0.02, 0.006), b, 0, -0.1, -0.02); H.done(head);
  const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.13), std({ color: 0xfff2d0, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.2 })); lens.name = 'lens'; lens.position.set(0, 0, 0.026); head.add(lens);
  g.add(head);
  // the cable: out of the socket, along the frame and up the mast
  const curve = new THREE.CatmullRomCurve3([V(0.04, 0.24, 0.235), V(0.05, 0.12, 0.27), V(0.24, 0.07, 0.2), V(X + 0.03, 0.3, -Zf + 0.03), V(X + 0.025, 1.0, -Zf + 0.02), V(X + 0.02, 1.68, -Zf + 0.05)]);
  const cab = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.007, 5), mat.cable()); g.add(cab);
  return g;
}
function buildRain() {
  const K = kit();
  const prof = [[0, 0], [0.27, 0], [0.29, 0.02], [0.29, 0.27], [0.305, 0.29], [0.29, 0.31], [0.29, 0.57], [0.305, 0.59], [0.29, 0.61], [0.29, 0.86], [0.27, 0.88], [0.06, 0.885], [0, 0.885]].map(([r, y]) => new THREE.Vector2(r, y));
  K.add(new THREE.LatheGeometry(prof, LOW ? 16 : 24), mat.drum(), 0, 0, 0);
  K.add(cy(0.05, 0.05, 0.03, 12), mat.drum(), 0, 0.895, 0);   // the bung the funnel drains into
  // the spigot and a clear sight tube up the front (shows the water level)
  K.add(cy(0.018, 0.018, 0.08, 10), mat.brass(), 0, 0.09, 0.32, Math.PI / 2, 0, 0); K.add(rb(0.07, 0.012, 0.015, 0.004), mat.red(), 0, 0.115, 0.34);
  K.add(cy(0.012, 0.012, 0.72, 8, true), mat.glass(), 0.12, 0.47, 0.285);
  for (const y of [0.12, 0.83]) K.add(rb(0.03, 0.02, 0.03, 0.006), mat.steel(), 0.12, y, 0.29);
  // four sticks lashed to hold the tarp funnel
  const R = 0.56;
  for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; K.rod(V(Math.cos(a) * (R + 0.05), 0, Math.sin(a) * (R + 0.05)), V(Math.cos(a) * R, 1.24, Math.sin(a) * R), 0.017, mat.stick(), 6); }
  const fg = new THREE.ConeGeometry(R, 0.34, LOW ? 16 : 24, 3, true); fg.rotateX(Math.PI);
  { const p = fg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), rim = (y + 0.17) / 0.34; p.setY(i, y - Math.abs(Math.cos(2 * (a - Math.PI / 4))) * 0 - (1 - Math.abs(Math.cos(2 * (a - Math.PI / 4)))) * 0.07 * rim); } fg.computeVertexNormals(); }
  K.add(fg, mat.tarp(), 0, 1.07, 0);
  const g = K.done();
  const lvl = new THREE.Mesh(cy(0.009, 0.009, 0.7, 8), mat.water()); lvl.name = 'level'; lvl.position.set(0.12, 0.12, 0.285); lvl.geometry.translate(0, 0.35, 0); lvl.scale.y = 0.01; g.add(lvl);
  const surf = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), mat.water()); surf.name = 'pool'; surf.rotation.x = -Math.PI / 2; surf.position.set(0, 0.95, 0); surf.visible = false; g.add(surf);
  return g;
}
function buildBench() {
  const K = kit(), w = mat.wood(), d = mat.dark(), ir = mat.iron(), st = mat.steel();
  K.add(rb(1.52, 0.06, 0.64, 0.012), w, 0, 0.87, 0);
  for (const x of [-0.68, 0.68]) for (const z of [-0.25, 0.25]) K.add(rb(0.075, 0.84, 0.075, 0.01), d, x, 0.42, z);
  for (const z of [-0.27, 0.27]) K.add(rb(1.3, 0.09, 0.03, 0.008), d, 0, 0.79, z);
  K.add(rb(1.36, 0.03, 0.52, 0.008), w, 0, 0.18, 0);
  for (const x of [-0.71, 0.71]) K.add(rb(0.05, 0.66, 0.05, 0.008), d, x, 1.22, -0.29);
  K.add(rb(1.46, 0.6, 0.018, 0.004, 1), mat.peg(), 0, 1.22, -0.3);   // pegboard
  for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) if ((i + j) % 3) K.add(rb(0.012, 0.012, 0.004, 0.002, 1), mat.dim(), -0.6 + i * 0.15, 1.02 + j * 0.13, -0.289);
  // tools on the board: a hammer, a wrench, a handsaw
  K.add(cy(0.013, 0.015, 0.3, 8), d, -0.45, 1.2, -0.27); K.add(rb(0.11, 0.032, 0.03, 0.006), ir, -0.45, 1.36, -0.27);
  K.add(rb(0.026, 0.25, 0.008, 0.003), st, -0.22, 1.2, -0.282, 0, 0, 0.12); K.add(rb(0.06, 0.05, 0.008, 0.004), st, -0.235, 1.33, -0.282);
  { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.42, 0.02); s.lineTo(0.42, 0.09); s.lineTo(0, 0.12); s.closePath(); const sg = new THREE.ExtrudeGeometry(s, { depth: 0.002, bevelEnabled: false }); K.add(sg, st, 0.05, 1.1, -0.285); K.add(rb(0.1, 0.12, 0.022, 0.012), d, 0.05, 1.16, -0.28); }
  // a vise on the front corner
  K.add(rb(0.16, 0.06, 0.12, 0.012), ir, 0.56, 0.93, 0.25); K.add(rb(0.16, 0.08, 0.035, 0.008), ir, 0.56, 0.99, 0.2); K.add(rb(0.16, 0.08, 0.035, 0.008), ir, 0.56, 0.99, 0.32);
  K.add(cy(0.012, 0.012, 0.2, 8), st, 0.56, 0.97, 0.36, Math.PI / 2, 0, 0); K.add(cy(0.008, 0.008, 0.22, 8), st, 0.56, 0.97, 0.46, 0, 0, Math.PI / 2);
  // a coffee can of nails, a paint tin and a box underneath
  K.add(cy(0.055, 0.055, 0.13, 14), mat.steel(), -0.55, 0.965, 0.12); K.add(cy(0.05, 0.05, 0.004, 14), mat.dim(), -0.55, 1.03, 0.12);
  K.add(cy(0.08, 0.08, 0.11, 14), mat.red(), -0.4, 0.25, 0.05); K.add(rb(0.34, 0.16, 0.26, 0.01), mat.olive(), 0.35, 0.275, 0.02);
  K.add(rb(0.5, 0.03, 0.09, 0.006), w, -0.05, 0.915, 0.06, 0, 0.3, 0);   // an offcut of board
  return K.done();
}
const BUILD = { stash: buildStash, bed: buildBed, gen: buildGen, rain: buildRain, bench: buildBench };
const PROTO = {};
function model(k) {
  const p = PROTO[k] || (PROTO[k] = BUILD[k]());
  const g = p.clone(true);
  g.traverse(o => { if (o.name === 'lens') o.material = o.material.clone(); });
  return g;
}
// the see-through copy you walk into place
const GHOST_OK = std({ color: 0x9dffb0, transparent: true, opacity: 0.3, depthWrite: false, emissive: 0x2fa046, emissiveIntensity: 0.9, roughness: 0.4 });   // [design] a cleaner hologram: softer fill...
const GHOST_NO = std({ color: 0xff7a66, transparent: true, opacity: 0.3, depthWrite: false, emissive: 0x8a2418, emissiveIntensity: 0.9, roughness: 0.4 });
const GHOST_EDGE = new THREE.LineBasicMaterial({ color: 0xbfffc8, transparent: true, opacity: 0.85, depthWrite: false });   // [design] ...with bright outlines
function ghostOf(k) { const g = model(k); const add = []; g.traverse(o => { if (o.isMesh) { o.material = GHOST_OK; o.castShadow = false; o.receiveShadow = false; o.renderOrder = 5; if (o.geometry) add.push(o); } });
  for (const o of add) { try { const l = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 35), GHOST_EDGE); l.renderOrder = 6; l.userData.ghostEdge = true; o.add(l); } catch (e) { } }   // [design]
  return g; }

// ---- the mark: a rag flag on a stick over the door, and SAFE sprayed on the wall beside it
let sprayTex = null;
function sprayTexture() {
  if (sprayTex) return sprayTex;
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const spray = (draw, col, w) => { g.save(); g.strokeStyle = col; g.fillStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.shadowColor = col; g.shadowBlur = 6; draw(); g.restore(); };
  spray(() => { g.beginPath(); g.arc(128, 116, 92, 0.2, Math.PI * 2 - 0.05); g.stroke(); }, 'rgba(40,190,80,0.92)', 9);
  spray(() => { g.font = 'bold 66px Impact, "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SAFE', 128, 112); }, 'rgba(24,22,20,0.95)', 1);
  spray(() => { g.beginPath(); g.moveTo(86, 168); g.lineTo(116, 190); g.lineTo(172, 150); g.stroke(); }, 'rgba(40,190,80,0.92)', 10);
  for (let i = 0; i < 700; i++) { const a = Math.random() * 6.283, r = 92 + (Math.random() - 0.5) * 22; g.fillStyle = `rgba(40,190,80,${Math.random() * 0.35})`; g.fillRect(128 + Math.cos(a) * r, 116 + Math.sin(a) * r, 1.4, 1.4); }
  for (const [x, y, L] of [[60, 160, 40], [196, 150, 30], [96, 136, 26], [156, 138, 34], [130, 194, 22]]) { const gr = g.createLinearGradient(0, y, 0, y + L); gr.addColorStop(0, 'rgba(60,190,90,0.8)'); gr.addColorStop(1, 'rgba(60,190,90,0)'); g.fillStyle = gr; g.fillRect(x, y, 2.5, L); }
  sprayTex = new THREE.CanvasTexture(c); sprayTex.colorSpace = THREE.SRGBColorSpace; sprayTex.anisotropy = 4;
  return sprayTex;
}
function buildMark(H) {
  const W = A.world, g = new THREE.Group(); g.name = 'safehouseMark';
  let D = H.front && H.front.house === H ? H.front : null;
  if (!D) D = W.doors.find(d => d.house === H && !d.interior && !d.glass) || W.doors.find(d => d.house === H);
  let px, pz, ny, nx, nz, ax, az, fy = 0;
  if (D) {
    const n0x = Math.sin(D.yaw), n0z = Math.cos(D.yaw), sg = (D.x - H.x) * n0x + (D.z - H.z) * n0z >= 0 ? 1 : -1;
    nx = n0x * sg; nz = n0z * sg; ax = Math.cos(D.yaw); az = -Math.sin(D.yaw); fy = (D.pivot && D.pivot.position.y) || 0;
    px = D.x + ax * ((D.w || 0.95) / 2 + 0.75); pz = D.z + az * ((D.w || 0.95) / 2 + 0.75);
  } else { const q = (H.inside && H.inside[0]) || [H.x, H.z]; px = q[0] ?? q.x; pz = q[1] ?? q.z; nx = 0; nz = 1; ax = 1; az = 0; }
  // find the wall's outside face with a ray (so the paint sits on it, not in it)
  let face = null;
  if (D && W.ray) { const o = V(px + nx * 1.6, fy + 1.3, pz + nz * 1.6), dir = V(-nx, 0, -nz), h = W.ray(o, dir, 3); if (h && h.t > 0.2) face = { x: o.x + dir.x * (h.t - 0.012), z: o.z + dir.z * (h.t - 0.012) }; }
  if (face) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), std({ map: sprayTexture(), transparent: true, roughness: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.position.set(face.x, fy + 1.35, face.z); m.rotation.y = Math.atan2(nx, nz); m.renderOrder = 2; g.add(m);
    // the flag: a stick wedged out of the wall above the paint, a red rag on it
    const base = V(face.x - ax * 0.05, fy + 2.05, face.z - az * 0.05), tip = base.clone().add(V(nx * 0.7, 0.55, nz * 0.7));
    const K = kit(); K.rod(base, tip, 0.016, mat.stick(), 6); K.add(rb(0.08, 0.1, 0.03, 0.01), mat.iron(), base.x, base.y, base.z, 0, Math.atan2(nx, nz), 0); K.done(g);
    const fl = new THREE.PlaneGeometry(0.62, 0.42, 8, 5); fl.translate(0.31, -0.21, 0);
    const flag = new THREE.Mesh(fl, mat.cloth()); flag.position.copy(tip).add(V(-nx * 0.02, -0.02, -nz * 0.02)); flag.rotation.y = Math.atan2(nx, nz) - Math.PI / 2; flag.castShadow = !LOW;
    flag.userData.base = Float32Array.from(fl.attributes.position.array); flag.name = 'flag'; g.add(flag);
    g.userData.flag = flag;
  }
  g.userData.at = { x: face ? face.x : px, z: face ? face.z : pz };
  return g;
}

// ================================================================ the world side: meshes, colliders, light, sound
const VIS = {};            // kind → { g, box, key }
let MARK = null, markH = null, worldRef = null, runRef = null, light = null, genSnd = null, rev0 = 0;
function clearVis() {
  for (const k of Object.keys(VIS)) dropVis(k);
  if (MARK) { MARK.removeFromParent(); MARK = null; } markH = null;
  if (genSnd) { genSnd.stop(0.3); genSnd = null; }
  stopPlacing();
}
function dropVis(k) {
  const v = VIS[k]; if (!v) return; delete VIS[k];
  v.g.removeFromParent();
  const W = A.world; if (v.box && W) { v.box.off = true; try { W.moveBox(v.box, v.box.x, v.box.z, v.box.yaw); } catch { } const i = W.boxes.indexOf(v.box); if (i >= 0) W.boxes.splice(i, 1); }
}
function sync() {
  const W = A.world, scene = A.scene; if (!W || !scene) return;
  const H = houseRec();
  if (H !== markH) { if (MARK) MARK.removeFromParent(); MARK = null; markH = H; if (H) { try { MARK = buildMark(H); scene.add(MARK); } catch (e) { console.error('[safe] mark', e); } } }
  for (const k of KINDS) {
    const o = H ? ST.objs[k] : null, key = o ? [o.x, o.z, o.yaw, o.fy].join() : null;
    if ((VIS[k] && VIS[k].key) === key) continue;
    dropVis(k); if (!o) continue;
    const g = model(k); g.position.set(o.x, o.fy, o.z); g.rotation.y = o.yaw; scene.add(g);
    const D = DEF[k], box = { x: o.x, z: o.z, hx: D.hx, hz: D.hz, yaw: o.yaw, c: Math.cos(o.yaw), s: Math.sin(o.yaw), y0: o.fy, y1: o.fy + D.h, mat: k === 'rain' ? 'plastic' : k === 'gen' ? 'metal' : 'wood', r: Math.hypot(D.hx, D.hz), safehouse: k, ...(D.vault ? { vault: true } : {}) };
    W.boxes.push(box); try { W.moveBox(box, o.x, o.z, o.yaw); } catch (e) { console.error('[safe] box', e); }
    VIS[k] = { g, box, key, lid: g.getObjectByName('lid'), lens: g.getObjectByName('lens'), head: g.getObjectByName('head'), level: g.getObjectByName('level'), pool: g.getObjectByName('pool'), lidT: 0 };
  }
}
// local → world for an object
function wpt(o, lx, ly, lz) { const c = Math.cos(o.yaw), s = Math.sin(o.yaw); return { x: o.x + lx * c + lz * s, y: o.fy + ly, z: o.z - lx * s + lz * c }; }

// ================================================================ placing a thing: the ghost follows you, USE puts it down
let PL = null;   // { k, g, ok, why, x, z, yaw, fy }
function startPlacing(k) {
  stopPlacing();
  const g = ghostOf(k); A.scene.add(g);
  PL = { k, g, ok: false, why: '', x: 0, z: 0, yaw: 0, fy: 0, t: 0 };
  cancelBtn(true);
  A.think(A.touch ? `Walk the ${DEF[k].name.toLowerCase()} into place, then tap USE.` : `Walk the ${DEF[k].name.toLowerCase()} into place, turn to aim it — E puts it down. Esc cancels.`, 3.2);
}
function stopPlacing() { if (!PL) return; PL.g.removeFromParent(); PL.g.traverse(o => { if (o.userData.ghostEdge) o.geometry.dispose(); }); /* [design] */ PL = null; cancelBtn(false); }
let cbEl = null;
function cancelBtn(on) {
  if (on && !cbEl) {
    cbEl = document.createElement('button'); cbEl.id = 'shCancel'; cbEl.innerHTML = '✕ Cancel placing';
    const go = e => { e.preventDefault(); e.stopPropagation(); stopPlacing(); };
    cbEl.addEventListener('click', go); cbEl.addEventListener('touchstart', go, { passive: false });
    document.body.appendChild(cbEl);
  }
  if (!on && cbEl) { cbEl.remove(); cbEl = null; }
}
addEventListener('keydown', e => { if (PL && e.code === 'Escape') { stopPlacing(); e.stopImmediatePropagation(); e.preventDefault(); } }, true);
// does a w×d footprint at (x, z, yaw) on floor fy fit here? → '' or the reason
function obbOverlap(b, x, z, yaw, hx, hz) {
  const c = Math.cos(yaw), s = Math.sin(yaw), dx = b.x - x, dz = b.z - z, bc = b.c ?? Math.cos(b.yaw || 0), bs = b.s ?? Math.sin(b.yaw || 0);
  const Ax = [[c, -s], [s, c]], Bx = [[bc, -bs], [bs, bc]];
  for (const [ux, uz] of [...Ax, ...Bx]) {
    const ra = Math.abs(Ax[0][0] * ux + Ax[0][1] * uz) * hx + Math.abs(Ax[1][0] * ux + Ax[1][1] * uz) * hz;
    const rb2 = Math.abs(Bx[0][0] * ux + Bx[0][1] * uz) * b.hx + Math.abs(Bx[1][0] * ux + Bx[1][1] * uz) * b.hz;
    if (Math.abs(dx * ux + dz * uz) > ra + rb2) return false;
  }
  return true;
}
const eyeV = V(), tgV = V();
function fits(k, x, z, yaw, fy) {
  const W = A.world, D = DEF[k], H = houseRec(), S = A.P && A.P.s; if (!W || !H || !S) return 'No safehouse here';
  const at = W.houseAt(x, z, fy + 0.3);
  if (D.outside) {
    if (at) return 'It needs open sky — put it OUTSIDE';
    const c = Math.cos(H.yaw), s = Math.sin(H.yaw), lx = (x - H.x) * c - (z - H.z) * s, lz = (x - H.x) * s + (z - H.z) * c;
    if (Math.abs(lx) > H.hw + 7 || Math.abs(lz) > H.hd + 7) return 'Too far from the safehouse';
  } else if (D.inside) { if (at !== H) return 'It goes INSIDE your safehouse'; }
  else if (at !== H) { if (at) return 'Not in another building'; const c = Math.cos(H.yaw), s = Math.sin(H.yaw), lx = (x - H.x) * c - (z - H.z) * s, lz = (x - H.x) * s + (z - H.z) * c; if (Math.abs(lx) > H.hw + 5 || Math.abs(lz) > H.hd + 5) return 'Too far from the safehouse'; }
  // the floor: flat and at your level (no stairs, no sloping roof)
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const [px, pz] of [[0, 0], [D.hx, D.hz], [-D.hx, D.hz], [D.hx, -D.hz], [-D.hx, -D.hz]]) {
    const qx = x + px * c + pz * s, qz = z - px * s + pz * c;
    if (W.groundY) { const gy = W.groundY(qx, qz, fy + 0.4, true); if (!isFinite(gy) || Math.abs(gy - fy) > 0.18) return 'The floor isn\'t flat there'; }
  }
  // doors: never in a doorway or a door's swing
  for (const Dr of W.doors) {
    if (Math.abs(((Dr.pivot && Dr.pivot.position.y) || 0) - fy) > 1.5 || Math.hypot(Dr.x - x, Dr.z - z) > 4) continue;
    const dx = Dr.x - x, dz = Dr.z - z, lx = dx * c - dz * s, lz = dx * s + dz * c;   // (the door's middle, in the thing's own frame)
    if (Math.hypot(Math.max(0, Math.abs(lx) - D.hx), Math.max(0, Math.abs(lz) - D.hz)) < 0.55 + (Dr.w || 0.95) * 0.5) return 'Too close to a door';
  }
  // nothing solid in the way (walls, furniture, the others you placed)
  for (const b of W.boxes) {
    if (b.off || b.safehouse === k || b.y1 <= fy + 0.06 || b.y0 >= fy + D.h || Math.abs(b.x - x) > b.r + 1.2 || Math.abs(b.z - z) > b.r + 1.2) continue;
    if (b.door && W.doors.some(Dr => Dr.box === b && Dr.open)) continue;
    if (obbOverlap(b, x, z, yaw, D.hx + 0.02, D.hz + 0.02)) return b.safehouse ? 'Something\'s already there' : 'Something\'s in the way';
  }
  // and you can see the spot (not through a wall)
  if (W.los) { eyeV.set(S.pos.x, (S.gy || 0) + 1.3, S.pos.z); tgV.set(x, fy + 0.35, z); if (!W.los(eyeV, tgV)) return 'Something\'s in the way'; }
  return '';
}
function placingFrame(dt) {
  if (!PL) return;
  const P = A.P, S = P && P.s, G = A.G, H = houseRec();
  if (!S || !P.alive || !H || G.state === 'title' || G.state === 'dead') { stopPlacing(); return; }
  if (Math.hypot(S.pos.x - H.x, S.pos.z - H.z) > Math.max(H.hw, H.hd) + 12) { stopPlacing(); A.think('Never mind. Later.', 1.5); return; }
  const D = DEF[PL.k], fwd = G.camYaw ?? S.yaw, fx = Math.sin(fwd), fz = Math.cos(fwd);   // (G.camYaw: the way the camera looks)
  const yaw = fwd + Math.PI;   // the front (+z) of it faces you
  PL.x = S.pos.x + fx * (D.dist + 0.25); PL.z = S.pos.z + fz * (D.dist + 0.25); PL.fy = S.gy || 0; PL.yaw = yaw;
  if ((PL.t -= dt) <= 0) { PL.t = LOW ? 0.12 : 0.06; PL.why = fits(PL.k, PL.x, PL.z, PL.yaw, PL.fy); PL.ok = !PL.why; const m = PL.ok ? GHOST_OK : GHOST_NO; PL.g.traverse(o => { if (o.isMesh) o.material = m; }); GHOST_EDGE.color.setHex(PL.ok ? 0xbfffc8 : 0xffb0a0); }   // [design] the outline turns red too
  PL.g.position.set(PL.x, PL.fy + 0.01, PL.z); PL.g.rotation.y = PL.yaw;
}

// ================================================================ the build menu + the panels (ctx.minigame: big buttons, touch-friendly)
let UI = null;   // { kind, render() }
function refreshUI() { if (UI && UI.render) { try { UI.render(); } catch (e) { console.error('[safe] ui', e); } } }
function panel(title, render, onClose) {
  injectCSS();
  return A.minigame(host => {
    host.title(title);
    const box = document.createElement('div'); box.className = 'shUI'; host.el.appendChild(box);
    UI = { host, box, render: () => render(host, box) };
    UI.render();
  }, { title }).then(r => { UI = null; if (onClose) onClose(r); return r; });
}
const btn = (label, data, cls = '') => `<button class="shb ${cls}" ${data}>${label}</button>`;
function bind(box, fn) {
  if (box._b) return; box._b = true;
  const go = e => { const b = e.target.closest('button[data-a]'); if (!b || b.disabled) return; e.preventDefault(); e.stopPropagation(); if (e.type === 'touchstart') box._t = performance.now(); else if (performance.now() - (box._t || 0) < 600) return; fn(b.dataset.a, b.dataset, b); };
  box.addEventListener('click', go); box.addEventListener('touchstart', go, { passive: false });
}
function openMenu() {
  let sure = false;
  panel('Your safehouse', (host, box) => {
    const H = houseRec(); if (!H) { host.close(null); return; }
    const rows = KINDS.map(k => { const D = DEF[k], on = !!ST.objs[k];
      return `<div class="shr"><span class="em">${({ stash: icon('box'), bed: icon('moon'), gen: icon('battery'), rain: icon('water'), bench: icon('gear') })[k] || D.em}</span><span class="tx"><b>${D.name}</b><small>${D.does}</small></span>${on ? btn('Move', `data-a="place" data-k="${k}"`) + btn('Pick up', `data-a="pickup" data-k="${k}"`, 'alt') : btn('Place', `data-a="place" data-k="${k}"`, 'go')}</div>`; }).join('');   // [design] line icons, not emoji
    const n = Object.values(ST.stash).reduce((a, b) => a + b, 0);
    box.innerHTML = `<div class="shs">${esc(ST.name)} · stash ${n} item${n === 1 ? '' : 's'}${ST.objs.gen ? ` · fuel ${fuelTxt()}` : ''}${ST.objs.rain ? ` · water ${Math.floor(ST.water || 0)}/${WATER_CAP}` : ''}</div>${rows}
      <div class="shf">${btn(sure ? 'Tap again: abandon it (the stash is lost)' : 'Abandon safehouse', 'data-a="abandon"', 'bad')}</div>`;
    bind(box, (a, d) => {
      if (a === 'place') { host.close('place'); setTimeout(() => startPlacing(d.k), 60); }
      else if (a === 'pickup') { ask('pickup', { k: d.k }); snd('act/mp_board', null, { n: 2, gain: 0.35 }); }
      else if (a === 'abandon') { if (!sure) { sure = true; UI.render(); return; } ask('abandon'); host.close(null); A.toast('You gave up the safehouse', 'grey'); }
    });
  });
}
const fuelTxt = () => { const f = Math.max(0, ST.fuel || 0); return f >= 1 ? `${Math.floor(f)} h ${String(Math.floor((f % 1) * 60)).padStart(2, '0')} m` : `${Math.round(f * 60)} min`; };
function itemRow(id, n, act) {
  const I = ITEMS[id] || { name: id };
  return `<button class="shi" data-a="${act}" data-id="${id}"><span class="ic">${icon(ITEM_ICON[id] || 'box')}</span><span class="nm">${esc(I.name)}</span><b>×${n}</b></button>`;
}
function openStash(c, I) {
  const v = VIS.stash;
  if (v) { v.open = true; v.lidT = 1; if (v.lid) v.lid.rotation.x = -1.85; }   // (single player: the world stops while the stash is open)
  snd('act/mp_lid', c.at, { n: 2, gain: 0.5 });
  const h = c.pose('crouch', { at: { x: I.x, z: I.z, y: 0.5, yaw: I.yaw, floorY: I.floorY } });
  void h;
  panel('Stash', (host, box) => {
    const mine = Object.entries(inv()).filter(([id, n]) => n > 0 && STORABLE(id)).sort((a, b) => (ITEMS[a[0]].cat > ITEMS[b[0]].cat ? 1 : -1));
    const st = Object.entries(ST.stash).filter(([id, n]) => n > 0 && ITEMS[id]);
    box.innerHTML = `<div class="shs">Tap a thing to move one · <b>All</b> moves the lot</div><div class="sh2">
      <div class="col"><div class="hd">Your bag</div>${mine.length ? mine.map(([id, n]) => itemRow(id, n, 'put')).join('') : '<div class="emp">nothing to store</div>'}${mine.length ? btn('All in', 'data-a="putall"', 'alt') : ''}</div>
      <div class="col"><div class="hd">Stash${online() ? ' (shared)' : ''}</div>${st.length ? st.map(([id, n]) => itemRow(id, n, 'take')).join('') : '<div class="emp">empty</div>'}</div></div>`;
    bind(box, (a, d) => {
      const tk = (id, n) => { const I2 = inv(); n = Math.min(n, I2[id] || 0); if (n <= 0) return 0; I2[id] -= n; if (!I2[id]) delete I2[id]; return n; };
      if (a === 'put') { const n = tk(d.id, 1); if (n) { ask('put', { id: d.id, n }); try { A.SND.pickup && A.SND.pickup('item'); } catch { } } }
      else if (a === 'take') { ask('take', { id: d.id, n: 1 }); try { A.SND.pickup && A.SND.pickup('item'); } catch { } }
      else if (a === 'putall') { for (const [id] of Object.entries(inv())) if (STORABLE(id)) { const n = tk(id, inv()[id] || 0); if (n) ask('put', { id, n }); } snd('r/rummage', null, { n: 29, gain: 0.35 }); }
      refreshUI();
    });
  }, () => { if (VIS.stash) VIS.stash.open = false; snd('act/mp_lid', c.at, { n: 2, gain: 0.45, rate: 0.9 }); setTimeout(() => c.leave('done'), 250); });
}
function openGen(c) {
  panel('Generator', (host, box) => {
    const f = inv().fuel || 0, on = ST.gen && ST.fuel > 0.01;
    box.innerHTML = `<div class="shs">${on ? '<b class="on">RUNNING</b> — the lights are on. It\'s loud: the dead can hear it.' : '<b>OFF</b>'} · fuel left: <b>${fuelTxt()}</b></div>
      <div class="shr">${on ? btn('Switch off', 'data-a="off"', 'alt') : btn('Pull-start it', 'data-a="on"', ST.fuel > 0.01 ? 'go' : '') + (ST.fuel > 0.01 ? '' : '<small class="why">no fuel in it</small>')}</div>
      <div class="shr">${btn(`Pour in a litre of fuel (you have ${f})`, 'data-a="fuel"', f > 0 ? 'go' : '')}<small class="why">${f > 0 ? '1 litre = 3 hours' : 'find fuel in garages, sheds and pumps'}</small></div>`;
    for (const b of box.querySelectorAll('button')) if (b.dataset.a === 'on' && !(ST.fuel > 0.01)) b.disabled = true; else if (b.dataset.a === 'fuel' && !(f > 0)) b.disabled = true;
    bind(box, a => {
      const o = ST.objs.gen; if (!o) return;
      const top = wpt(o, 0, 0.5, 0);
      if (a === 'fuel') { const I = inv(); if (!(I.fuel > 0)) return; I.fuel--; if (!I.fuel) delete I.fuel; ask('fuel', { n: 1 }); snd('act/d_pour', top, { gain: 0.5 }); }
      else if (a === 'on') { host.close('on'); pullStart(c); return; }
      else if (a === 'off') { ask('gen', { on: false }); try { A.SND.mech && A.SND.mech('switch', V(top.x, top.y, top.z)); } catch { } }
      setTimeout(refreshUI, 50);
    });
  });
}
function pullStart(c) {
  const o = ST.objs.gen; if (!o) return;
  const grip = wpt(o, -0.29, 0.29, 0.05), top = wpt(o, -0.05, 0.53, 0.1);
  const h = c.pose('stand', { at: { x: c.at.x, z: c.at.z, y: 0.6, yaw: o.yaw + Math.PI, floorY: o.fy } });
  if (!h) return;
  c.hands(-1, V(top.x, top.y, top.z), { inT: 0.35, hold: 3.2, out: 0.4, curl: 0.7 });
  const need = 1 + ((Math.random() * 2.2) | 0); let pull = 0;
  const yank = () => {
    if (!h.on) return; pull++; let t = 0; const gp = V(grip.x, grip.y, grip.z), dir = V(-Math.cos(o.yaw), 0, Math.sin(o.yaw));
    c.hands(1, out => { const k = t < 0.25 ? 0 : clamp((t - 0.25) / 0.18, 0, 1); out.copy(gp).addScaledVector(dir, 0.45 * k).add(V(0, 0.4 * k, 0)); return true; }, { inT: 0.25, hold: 0.45, out: 0.3, curl: 0.95 });
    c.tick(dt => (t += dt) < 1);
    c.later(() => c.sound('act/j_rope', gp, { n: 2, gain: 0.8, rate: 1.4 }), 0.25);
    if (pull < need) { c.later(() => { const s = c.sound('act/j_gen', gp, { gain: 0.55, rate: 0.7, ref: 3 }); c.later(() => s.stop(0.25), 0.45); }, 0.4); c.later(yank, 1.1); return; }
    c.later(() => { if (!h.on) return; ask('gen', { on: true }); c.noise(V(o.x, o.fy + 0.5, o.z), 28); c.toast('The generator\'s running — light, and noise', 'good', 'torch'); c.later(() => h.on && h.leave('done'), 0.7); }, 0.45);
  };
  c.later(yank, 0.45);
}
function openRain(c) {
  panel('Rain barrel', (host, box) => {
    const w = ST.water || 0, b = inv().bottle || 0;
    box.innerHTML = `<div class="shs">${w >= 1 ? `Water in it: <b>${Math.floor(w)}</b> bottle${Math.floor(w) === 1 ? '' : 's'}' worth` : 'Almost dry.'} It fills when it rains${A.world && A.world.rain > 0.15 ? ' — <b class="on">raining now</b>' : ''}.</div>
      <div class="shr">${btn(`Fill an empty bottle (you have ${b})`, 'data-a="fill"', w >= 1 && b > 0 ? 'go' : '')}</div>
      <div class="shr">${btn('Drink from the tap', 'data-a="sip"', w >= 0.5 ? '' : '')}</div>`;
    for (const el of box.querySelectorAll('button')) if ((el.dataset.a === 'fill' && !(w >= 1 && b > 0)) || (el.dataset.a === 'sip' && !(w >= 0.5))) el.disabled = true;
    bind(box, a => {
      const o = ST.objs.rain; if (!o) return; const tap = wpt(o, 0, 0.1, 0.36);
      if (a === 'fill') { const I = inv(); if (!(I.bottle > 0)) return; I.bottle--; if (!I.bottle) delete I.bottle; ask('fill'); snd('act/d_pour', tap, { gain: 0.45, rate: 1.2 }); }
      else if (a === 'sip') { ask('sip'); snd('act/mp_tap', tap, { gain: 0.4 }); }
      setTimeout(refreshUI, 50);
    });
  });
}
function openBench(c) {
  panel('Workbench', (host, box) => {
    const G = A.G, have = Object.keys(G.melee || {}).filter(id => MELEE[id] && isFinite(MELEE[id].dur));
    const mat2 = (inv().nails || 0) > 0 ? 'nails' : (inv().cloth || 0) > 0 ? 'cloth' : null;
    box.innerHTML = `<div class="shs">Repair costs <b>1 nails</b> or <b>1 cloth</b> (you have ${inv().nails || 0} nails, ${inv().cloth || 0} cloth). Crafting at the bench is <b class="on">twice as fast</b>.</div>
      ${have.length ? have.map(id => { const pc = Math.round(G.melee[id] / MELEE[id].dur * 100); return `<div class="shr"><span class="tx"><b>${esc(MELEE[id].name[0] + MELEE[id].name.slice(1).toLowerCase())}</b><small>condition ${pc}%</small><i class="bar"><i style="width:${pc}%"></i></i></span>${btn('Repair', `data-a="fix" data-id="${id}"`, pc < 100 && mat2 ? 'go' : '')}</div>`; }).join('') : '<div class="emp">You\'ve no melee weapons to fix.</div>'}
      <div class="shf">${btn('Open crafting (bag)', 'data-a="craft"', 'alt')}</div>`;
    for (const el of box.querySelectorAll('button[data-a="fix"]')) { const id = el.dataset.id; if (!mat2 || G.melee[id] >= MELEE[id].dur) el.disabled = true; }
    bind(box, (a, d) => {
      if (a === 'craft') { host.close('craft'); setTimeout(() => { try { ZA().openBag && ZA().openBag(); } catch { } }, 80); return; }
      if (a === 'fix') {
        const id = d.id, I = inv(), m = (I.nails || 0) > 0 ? 'nails' : (I.cloth || 0) > 0 ? 'cloth' : null; if (!m || G.melee[id] == null) return;
        I[m]--; if (!I[m]) delete I[m];
        G.melee[id] = Math.min(MELEE[id].dur, G.melee[id] + MELEE[id].dur * 0.5);
        const o = ST.objs.bench, at = o ? wpt(o, 0.5, 0.95, 0.2) : null;
        snd('act/mp_board', at, { n: 2, gain: 0.5, rate: 1.3 }); setTimeout(() => snd('act/mp_board', at, { n: 2, gain: 0.45, rate: 1.4 }), 350);
        A.toast(`${MELEE[id].name[0] + MELEE[id].name.slice(1).toLowerCase()} repaired with ${m === 'nails' ? 'nails and wire' : 'cloth wrapping'}`, 'good', 'check');
      }
      refreshUI();
    });
  });
}

// ================================================================ the bed: sleep through to the morning (single player)
function zNear(x, z, r) { let n = 0; for (const u of Z.list) if (u && u.active && u.alive && !u.gone && u.s && Math.hypot(u.s.pos.x - x, u.s.pos.z - z) < r) n++; return n; }
function sleepHours(G) {
  const h = G.hour; let hrs = h >= 18 ? 24 - h + 6 : h < 6 ? 6 - h : 0;
  const HL = ZA().HELI, nf = HL && HL.nextFlight && HL.nextFlight();
  if (nf && hrs > 0) { const dueIn = (nf.day - G.day) * 24 + nf.hour - h - 0.75; if (dueIn < hrs) hrs = dueIn > 0.5 ? dueIn : 0; }   // never sleep through the ride out
  return Math.max(0, hrs);
}
function bedCan(c) {
  const G = c.G; if (!G) return false;
  if (c.mp) return true;
  if (G.phase !== 'outbreak') return 'Not now';
  if (ST.raid && (ST.raid.ph === 'come' || ST.raid.ph === 'in')) return 'Sleep? They\'re outside!';
  if (zNear(c.at.x, c.at.z, 22)) return 'Not with the dead this close';
  if (G.hour >= 6 && G.hour < 18) return 'Not tired — sleep after 6 pm';
  if (sleepHours(G) < 0.5) return 'No time — the ride out is soon';
  return true;
}
function sleep(c, o) {
  const G = c.G, P = c.P, W = c.world;
  const head = Math.atan2(-Math.cos(o.yaw), Math.sin(o.yaw));   // the pillow end (local -x)
  const mid = wpt(o, 0.05, 0, 0);
  const h = c.pose('lie', { at: { x: mid.x, z: mid.z, y: 0.3, yaw: head, floorY: o.fy }, stand: { x: c.S.pos.x, z: c.S.pos.z } });
  if (!h) return;
  snd('act/mp_springs', V(mid.x, o.fy + 0.3, mid.z), { gain: 0.2, rate: 0.7 });
  if (c.mp) { c.think('Just resting my eyes... (online, the night goes on for everyone)', 3); c.buff('rest', 40, { label: 'Resting', icon: '💤', heal: 0.6, stamina: 6 }); return; }
  const fade = document.getElementById('fade');
  c.later(() => {
    if (!h.on) return;
    if (zNear(mid.x, mid.z, 22)) { c.think('Something\'s moving out there. I can\'t sleep.', 2.5); return; }
    const hrs = sleepHours(G); if (hrs < 0.5) { c.think('No time to sleep now.', 2); return; }
    c.sound('r/v_yawn', null, { n: 3, gain: 0.5 });
    if (fade) fade.classList.add('on');
    const sn = c.later(() => c.sound('act/snore', V(mid.x, o.fy + 0.4, mid.z), { gain: 0.35, ref: 1.5 }), 1.0); void sn;
    const end = (G.hour >= 18 ? G.hour - 24 : G.hour) + hrs, toSix = Math.abs(end - 6) < 0.01;
    let done = 0; const T = 2.6, target = hrs - (toSix ? 0.01 : 0);   // (stop just short of 6:00: main.js's own clock crosses it — "DAY n")
    // the clock runs on, fast, through the hours (the sky, the generator's fuel and the rain barrel follow it)
    c.tick(dt => {
      if (!h.on || !P.alive) { if (fade) fade.classList.remove('on'); return false; }
      const step = Math.min(target - done, hrs * dt / T);
      if (step > 0) { done += step; G.hour += step; if (G.hour >= 24) { G.hour -= 24; G.day++; } W.setTime && W.setTime(G.hour); }
      if (done < target - 1e-6) return true;
      G.food = Math.max(5, G.food - hrs * 1.6); G.water = Math.max(5, G.water - hrs * 2.4);
      P.hp = Math.min(P.maxHp || 100, P.hp + Math.min(50, hrs * 7)); G.stam = 100; G.winded = false; G.bleed = 0;
      c.later(() => { if (fade) fade.classList.remove('on'); }, 0.5);
      const hh = Math.floor(G.hour), mm = Math.floor((G.hour - hh) * 60);
      c.toast(toSix ? 'You slept through the night in your safehouse.' : `Slept till ${hh}:${String(mm).padStart(2, '0')} — the ride out's coming.`, 'good', 'moon');
      c.buff('rested', 150, { label: 'Well rested', icon: '😌', stamina: 3, noWinded: true });
      c.later(() => c.sound('r/v_yawn', null, { n: 3, gain: 0.45 }), 1.2);
      return false;
    });
  }, 1.3);
}

// ================================================================ the activities (the one-button chooser)
// one roaming spot on the floor ahead of you: claim a building / open the build menu / put the thing down
let MODE = null;   // 'claim' | 'build' | 'place'
const SPOT_MENU = A.registerSpot({
  id: 'safe.menu', radius: 1.7, los: false, bias: 0.08,
  where: () => [{ x: 1e5, z: 1e5, y: 0.25, yaw: 0, floorY: 0 }],
  canUse: () => (MODE === 'place' ? (PL && PL.ok ? true : (PL && PL.why) || false) : MODE ? true : false),
  label: () => MODE === 'place' ? `Put the ${DEF[PL.k].name.toLowerCase()} here` : MODE === 'build' ? 'Safehouse: build & manage' : claimed() ? 'Move your safehouse here' : 'Make this your safehouse',
  sub: () => MODE === 'place' ? (A.touch ? 'or tap ✕ to cancel' : 'turn to aim it · Esc cancels') : MODE === 'build' ? 'stash · bed · generator · rain barrel · workbench' : claimed() ? `the stash comes with you (from ${ST.name})` : 'spray-mark it · then build a stash, a bed, a generator...',
  use(c) {
    if (MODE === 'place' && PL) {
      if (!PL.ok) { c.think(PL.why, 2); return; }
      const k = PL.k; ask('place', { k, x: PL.x, z: PL.z, yaw: PL.yaw, fy: PL.fy });
      snd(k === 'stash' ? 'act/mp_lid' : k === 'gen' ? 'r/metal_fall' : 'act/mp_board', V(PL.x, PL.fy + 0.3, PL.z), { n: 2, gain: 0.45 });
      c.toast(`${DEF[k].name} placed`, 'good', 'check'); stopPlacing(); return;
    }
    if (MODE === 'build') { openMenu(); return; }
    if (MODE === 'claim') {
      const W = c.world, S = c.S, H = W.houseAt(S.pos.x, S.pos.z, (S.gy || 0) + 0.5); if (!H) return;
      c.anim('Interact', { up: true });
      c.sound('act/mp_spray', c.at, { gain: 0.5, rate: 1.2 }); c.later(() => c.sound('act/mp_spray', c.at, { gain: 0.45, rate: 1.1 }), 0.7);
      let by = ''; try { by = online() ? (MP.players().find(p => p.id === myId()) || {}).name || '' : ''; } catch { }
      ask('claim', { h: H.id, by });
      c.later(() => c.toast(`${hName(H)[0].toUpperCase() + hName(H).slice(1)} is your safehouse now — ⚑ on the compass`, 'good', 'check'), 0.9);
      c.later(() => c.think('Mine now. Aim at the floor and USE again to build in here.', 3.2), 2.2);
    }
  },
});
void SPOT_MENU;
// the things you placed (one spot each, its point on the thing's front)
A.registerSpot({
  id: 'safe.obj', radius: 1.55, los: false,
  where: () => KINDS.map(k => ({ x: 1e5, z: 1e5, y: 0.5, yaw: 0, floorY: 0, k })),
  canUse(G, P, c) {
    const k = c.rec.k, o = ST.objs[k]; if (!o || !VIS[k] || PL || !claimed()) return false;
    const W = c.world, S = c.S; if (W.houseAt(S.pos.x, S.pos.z, (S.gy || 0) + 0.5) !== W.houseAt(o.x, o.z, o.fy + 0.3)) return false;
    if (k === 'bed') return bedCan(c);
    if (k === 'rain' && G.phase === 'title') return false;
    return true;
  },
  label: c => ({ stash: 'Open the stash', bed: 'Sleep till morning', gen: ST.gen ? 'Generator (running)' : 'Generator', rain: 'Rain barrel', bench: 'Workbench' })[c.rec.k],
  sub: c => { const k = c.rec.k; if (k === 'stash') { const n = Object.values(ST.stash).reduce((a, b) => a + b, 0); return n ? `${n} thing${n > 1 ? 's' : ''} inside${online() ? ' · shared' : ''}` : 'empty'; }
    if (k === 'bed') return c.mp ? 'rest a while' : 'skip to 6 am — only with no dead nearby'; if (k === 'gen') return `fuel ${fuelTxt()}${ST.gen ? ' · switch off / refuel' : ' · start it / refuel'}`;
    if (k === 'rain') return `${Math.floor(ST.water || 0)} of ${WATER_CAP} bottles${A.world && A.world.rain > 0.15 ? ' · filling' : ''}`; return 'repair weapons · crafting here is 2× faster'; },
  use(c) {
    const k = c.rec.k, o = ST.objs[k]; if (!o) return;
    c.face(o.x, o.z);
    if (k === 'stash') openStash(c, c.spot);
    else if (k === 'bed') sleep(c, o);
    else if (k === 'gen') openGen(c);
    else if (k === 'rain') openRain(c);
    else if (k === 'bench') openBench(c);
  },
});
const cdV = V();
function spotsFrame() {
  const P = A.P, S = P && P.s, G = A.G, W = A.world;
  MODE = null;
  if (S && P.alive && G.state === 'play' && W && W.houseAt) {
    if (PL) MODE = 'place';
    else {
      const H = W.houseAt(S.pos.x, S.pos.z, (S.gy || 0) + 0.5), mine = H && H === houseRec();
      const tut = ZA().TUT && ZA().TUT.on;
      if (mine) MODE = 'build';
      else if (H && !tut && G.phase === 'outbreak' && Math.max(H.hw, H.hd) > 1.4) MODE = 'claim';
    }
  }
  for (const I of ACT.find.spots('safe.menu')) {
    if (!MODE || !S) { I.x = I.z = 1e5; continue; }
    if (MODE === 'place') { I.x = PL.x; I.z = PL.z; I.y = 0.4; I.floorY = PL.fy; }
    else {   // where the middle of the view meets the floor (look down at the floor: it's what you aim at), else just ahead
      const fwd = G.camYaw ?? S.yaw, fy = S.gy || 0, cam = A.camera; let x = S.pos.x + Math.sin(fwd) * 0.9, z = S.pos.z + Math.cos(fwd) * 0.9;
      if (cam) { cam.getWorldDirection(cdV); if (cdV.y < -0.05) { const t = (fy + 0.2 - cam.position.y) / cdV.y, hx = cam.position.x + cdV.x * t, hz = cam.position.z + cdV.z * t, d = Math.hypot(hx - S.pos.x, hz - S.pos.z); if (t > 0 && d > 0.35 && d < 1.5) { x = hx; z = hz; } } }
      I.x = x; I.z = z; I.y = 0.2; I.floorY = fy;
    }
  }
  for (const I of ACT.find.spots('safe.obj')) {
    const k = I.rec.k, o = claimed() && ST.objs[k], v = VIS[k];
    if (!o || !v) { I.x = I.z = 1e5; I.obj = null; continue; }
    const u = DEF[k].use, p = wpt(o, u[0], u[1], u[2]); I.x = p.x; I.z = p.z; I.y = u[1]; I.floorY = o.fy; I.yaw = o.yaw; I.obj = v.g.children[0] || null;
  }
}

// ================================================================ the host's clock: fuel, rain, noise, raids
let lastAbs = null, noiseT = 0, pubT = 0, raidT = 0;
const RAIDERS = [];
function boardsOn(H) {
  let n = 0; const L = (window.ZA_CRAFT && window.ZA_CRAFT.BRC) ? [...window.ZA_CRAFT.BRC.values()] : [];
  const c = Math.cos(H.yaw), s = Math.sin(H.yaw);
  for (const B of L) { if (!(B.n > 0) || !B.T) continue; const dx = B.T.x - H.x, dz = B.T.z - H.z, lx = dx * c - dz * s, lz = dx * s + dz * c; if (Math.abs(lx) < H.hw + 0.6 && Math.abs(lz) < H.hd + 0.6) n += Math.min(3, B.n); }
  return n;
}
function spawnRaid(H, n) {
  const W = A.world, cam = A.camera.position, wake = ZA().wake, out = [];
  if (!wake) return out;
  const a0 = Math.random() * 6.283;
  for (let i = 0; i < n; i++) {
    const u = Z.pool.find(q => !q.active && !q.dale && !q.remote); if (!u) break;
    let ok = false, px = 0, pz = 0;
    for (let k = 0; k < 14 && !ok; k++) { const a = a0 + rnd(-0.9, 0.9), r = rnd(34, 48); px = H.x + Math.cos(a) * r; pz = H.z + Math.sin(a) * r; ok = W.walkable(px, pz) && !W.houseAt(px, pz) && (Math.hypot(px - cam.x, pz - cam.z) > 40 || !W.los(cam, V(px, 1.5, pz))); }
    if (!ok) continue;
    try { wake(u, px, pz, { state: 'investigate', runner: Math.random() < 0.2 }); } catch (e) { console.warn('[safe] wake', e); continue; }
    if (u.z) { u.z.goal = V(H.x, 0, H.z); u.z.t = 60; }
    out.push([u, u.z]);
  }
  return out;
}
function hostFrame(dt) {
  const G = A.G, W = A.world; if (!G || !W || client() || !claimed()) { lastAbs = null; return; }
  const H = houseRec(); if (!H) return;
  const abs = (G.day || 1) * 24 + (G.hour || 0), dh = lastAbs == null ? 0 : clamp(abs - lastAbs, 0, 12); lastAbs = abs;
  let dirty = false;
  // the generator burns fuel
  if (ST.gen && ST.objs.gen) { ST.fuel = Math.max(0, (ST.fuel || 0) - dh); if (ST.fuel <= 0) { ST.gen = false; dirty = true; A.toast('The generator coughed and died — out of fuel', 'warn', 'gas'); } if ((pubT += dt) > 15) { pubT = 0; dirty = true; }
    if ((noiseT -= dt) <= 0) { noiseT = 5; const o = ST.objs.gen; A.noise(V(o.x, o.fy + 0.6, o.z), 24); } }
  // the barrel fills in the rain
  if (ST.objs.rain && (W.rain || 0) > 0.12 && (ST.water || 0) < WATER_CAP) { const w0 = Math.floor(ST.water || 0); ST.water = Math.min(WATER_CAP, (ST.water || 0) + dh * W.rain * 2.5); if (Math.floor(ST.water) !== w0) dirty = true; }
  // the raids: some nights, between 22:00 and 03:00
  if (G.phase === 'outbreak') {
    const h = G.hour, night = h >= 21 ? G.day : h < 5 ? G.day - 1 : null, rel = (h - 21 + 24) % 24;
    let R = ST.raid;
    if (night != null && (!R || R.n !== night)) { R = ST.raid = { n: night, at: rnd(1, 6), ph: 'wait', lost: 0, inside: false, left: 0 }; dirty = true; }
    if (R && night === R.n && R.ph === 'wait' && rel >= R.at && rel < 8) {
      const chance = 0.45 + (ST.gen ? 0.35 : 0) + Math.min(0.15, (G.day - 1) * 0.05);
      if (Math.random() < chance || window.__safeRaidNow) {
        window.__safeRaidNow = false;
        const boards = boardsOn(H), base = (LOW ? 4 : 6) + (ST.gen ? 2 : 0) + Math.min(3, (G.day || 1) - 1);
        const n = Math.max(2, base - Math.floor(boards / 2));
        RAIDERS.length = 0; RAIDERS.push(...spawnRaid(H, n));
        R.ph = RAIDERS.length ? 'come' : 'none'; R.left = RAIDERS.length; R.boards = boards; raidT = 0;
      } else R.ph = 'none';
      dirty = true;
    }
    if (R && (R.ph === 'come' || R.ph === 'in')) {
      raidT += dt;
      let left = 0, inside = 0;
      for (const [u, z] of RAIDERS) { if (!u.active || !u.alive || u.gone || u.z !== z) continue; left++;
        const p = u.s.pos; if (W.houseAt(p.x, p.z, (u.s.gy || 0) + 0.5) === H) inside++;
        else if (z && z.state === 'investigate' && (raidT % 10) < dt) { z.goal = V(H.x + rnd(-1, 1), 0, H.z + rnd(-1, 1)); z.t = 40; } }
      if (left !== R.left) { R.left = left; dirty = true; }
      if (inside && R.ph === 'come') { R.ph = 'in'; R.inside = true; R.inT = 0; dirty = true; }
      if (R.ph === 'in') {
        if (!inside) { R.ph = 'come'; dirty = true; }
        else if (!anyoneHome(H)) { R.inT = (R.inT || 0) + dt; if (R.inT > 18 && R.lost < 4) { R.inT = 0; if (wreck()) { R.lost++; dirty = true; } } }
      }
      if (!left || rel >= 8.5) { R.ph = 'over'; dirty = true; }
    }
  }
  if (dirty) publish();
}
function anyoneHome(H) {
  const P = A.P; if (P && P.alive && Math.hypot(P.s.pos.x - H.x, P.s.pos.z - H.z) < Math.max(H.hw, H.hd) + 8) return true;
  try { for (const u of NET().proxies ? NET().proxies() : []) if (u && u.alive && !u.gone && Math.hypot(u.s.pos.x - H.x, u.s.pos.z - H.z) < Math.max(H.hw, H.hd) + 8) return true; } catch { }
  return false;
}
function wreck() {   // the dead tear into the stash: food and drink first
  const ids = Object.keys(ST.stash).filter(id => ST.stash[id] > 0); if (!ids.length) return false;
  const pref = ids.filter(id => ['food', 'drink'].includes((ITEMS[id] || {}).cat)), id = (pref.length ? pref : ids)[Math.floor(Math.random() * (pref.length || ids.length))];
  ST.stash[id] -= 1; if (!ST.stash[id]) delete ST.stash[id];
  return true;
}

// ================================================================ every frame (act/core.js runs it: single player and online)
const lp = V();
function frame(dt) {
  const W = A.world, G = A.G; if (!W || !G) return true;
  netInit();
  if (W !== worldRef) { clearVis(); worldRef = W; askedFor = null; lastAbs = null; if (light) light = null; }
  if (G.runId !== runRef) { runRef = G.runId; if (!pendingSave) { ST = blank(); rev++; RAIDERS.length = 0; } }
  if (pendingSave && G.state === 'play') { const d = pendingSave; pendingSave = null; if (d.map === W.mapId) { ST = { ...blank(), ...d }; ST.raid = null; rev++; onState(); } }
  if (client() && askedFor !== W && G.state !== 'title' && G.state !== 'loading') { askedFor = W; try { NET().event('shr', {}, { to: NET().hostId() }); } catch { } }
  if (rev !== rev0) { rev0 = rev; try { sync(); } catch (e) { console.error('[safe] sync', e); } }
  placingFrame(dt);
  spotsFrame();
  if (G.state === 'play' || G.state === 'bag') hostFrame(dt);
  // the generator: shakes, roars, lights the place after dark
  const gv = VIS.gen, run = !!(gv && ST.gen && ST.fuel > 0);
  if (run && !genSnd) { const o = ST.objs.gen; genSnd = snd('act/j_gen', V(o.x, o.fy + 0.4, o.z), { loop: true, gain: 0.85, ref: 3, vary: 0 }); }
  if (!run && genSnd) { genSnd.stop(0.8); genSnd = null; }
  if (gv) {
    const o = ST.objs.gen, t = performance.now() * 0.001;
    gv.g.position.set(o.x + (run ? Math.sin(t * 91) * 0.0025 : 0), o.fy + (run ? Math.abs(Math.sin(t * 67)) * 0.002 : 0), o.z + (run ? Math.cos(t * 83) * 0.002 : 0));
    const dark = W.daylight == null ? (G.hour >= 19 || G.hour < 6.5) : W.daylight < 0.6 || !!W.houseAt(o.x, o.z, o.fy + 0.3);
    const on = run && dark;
    if (!light && W.addLight) { light = new THREE.PointLight(0xffe0b0, 0, LOW ? 11 : 14, 1.5); W.addLight(light); }
    if (light) { if (gv.head) { gv.head.getWorldPosition(lp); light.position.set(lp.x + Math.sin(o.yaw) * 0.35, lp.y - 0.15, lp.z + Math.cos(o.yaw) * 0.35); } light.intensity = on ? 6.5 + Math.sin(t * 50) * 0.2 : 0; }
    if (gv.lens) gv.lens.material.emissiveIntensity = run ? 2.4 : 0;
  } else if (light) light.intensity = 0;
  // the stash lid
  const sv = VIS.stash; if (sv && sv.lid) { sv.lidT = clamp(sv.lidT + (sv.open ? dt : -dt) * 2.4, 0, 1); const e = sv.lidT * sv.lidT * (3 - 2 * sv.lidT); sv.lid.rotation.x = -1.85 * e; }
  // the rain barrel's sight tube and the puddle in the funnel
  const rv = VIS.rain; if (rv && rv.level) { const k = clamp((ST.water || 0) / WATER_CAP, 0, 1); rv.level.scale.y = Math.max(0.01, k); if (rv.pool) rv.pool.visible = (W.rain || 0) > 0.12; }
  // the flag in the wind (only when you could see it)
  const fl = MARK && MARK.userData.flag, P = A.P;
  if (fl && P && Math.hypot(fl.position.x - P.s.pos.x, fl.position.z - P.s.pos.z) < 70) {
    const p = fl.geometry.attributes.position, b = fl.userData.base, t = performance.now() * 0.001;
    for (let i = 0; i < p.count; i++) { const x = b[i * 3]; p.setZ(i, b[i * 3 + 2] + Math.sin(t * 4.2 + x * 9) * 0.05 * x + Math.sin(t * 2.3 + b[i * 3 + 1] * 7) * 0.015 * x); p.setY(i, b[i * 3 + 1] - x * x * 0.25); }
    p.needsUpdate = true; if (!LOW) fl.geometry.computeVertexNormals();
  }
  return true;
}
A.tick(frame);

// ================================================================ the HUD: ⚑ on the compass, the raid in the objectives
export function compassHTML(pos, camYaw, cw = 360) {
  const H = claimed() && houseRec(); if (!H || !pos) return '';
  const at = (MARK && MARK.userData.at) || H, d = Math.hypot(at.x - pos.x, at.z - pos.z); if (d < 5) return '';
  const a = Math.atan2(at.x - pos.x, at.z - pos.z), rel = Math.atan2(Math.sin(a - camYaw), Math.cos(a - camYaw)), hw = cw / 2;
  if (Math.abs(rel) >= 1.4) return '';
  return `<span class="m shm" style="left:${clamp(hw - rel / 1.4 * hw, Math.max(60, cw * 0.22), Math.min(cw - 60, cw * 0.78))}px;white-space:nowrap;color:#8fe08a">⚑ ${d.toFixed(0)}m</span>`;
}
export function objHTML() {
  const R = ST.raid; if (!claimed() || !R) return '';
  if (R.ph === 'in') return `<div class="dl hot">${icon('horde')}THEY'RE IN THE SAFEHOUSE${R.left ? ' · ' + R.left + ' LEFT' : ''}</div>`;
  if (R.ph === 'come') return `<div class="dl hot">${icon('horde')}SAFEHOUSE RAID${R.left ? ' · ' + R.left + ' COMING' : ''}${R.boards ? ' · ' + R.boards + ' BOARDS UP' : ''}</div>`;
  return '';
}
// craft.js: crafting next to the workbench takes half the time
export function craftK() {
  const o = claimed() && ST.objs.bench, P = A.P; if (!o || !P) return 1;
  return Math.hypot(P.s.pos.x - o.x, P.s.pos.z - o.z) < 2.6 && Math.abs((P.s.gy || 0) - o.fy) < 1 ? 0.5 : 1;
}

// ================================================================ styles
function injectCSS() {
  if (document.getElementById('shCss')) return;
  const s = document.createElement('style'); s.id = 'shCss';   /* [design] the line icons (were emoji) are styled in css/hud.css */
  s.textContent = `
#actGame .shUI { width: 100%; display: flex; flex-direction: column; gap: 8px; font-family: Oswald, system-ui, sans-serif; }
#actGame .shs { font-size: 14px; opacity: .85; text-align: center; overflow-wrap: anywhere; } #actGame .shs .on, #actGame .shUI .on { color: #8fe08a; }
#actGame .shr { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 8px 10px; border-radius: 8px; background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.08); }
#actGame .shr .em { font-size: 26px; flex: none; width: 34px; text-align: center; }
#actGame .shr .tx { flex: 1 1 160px; min-width: 0; display: flex; flex-direction: column; gap: 2px; } #actGame .shr .tx small, #actGame .why { font-size: 12px; opacity: .7; }
#actGame .shb { min-height: 46px; min-width: 88px; padding: 6px 14px; border-radius: 8px; border: 1px solid rgba(255,210,122,.45); background: rgba(255,210,122,.1); color: #fff3d6; font: 600 16px Oswald, system-ui, sans-serif; cursor: pointer; touch-action: manipulation; }
#actGame .shb.go { background: rgba(120,220,120,.2); border-color: rgba(140,230,140,.6); } #actGame .shb.alt { background: rgba(255,255,255,.06); border-color: rgba(255,255,255,.25); }
#actGame .shb.bad { background: rgba(220,70,50,.15); border-color: rgba(230,90,70,.5); } #actGame .shb:disabled { opacity: .35; cursor: default; }
#actGame .shf { display: flex; justify-content: center; gap: 8px; flex-wrap: wrap; padding-top: 4px; }
#actGame .sh2 { display: flex; gap: 10px; flex-wrap: wrap; } #actGame .sh2 .col { flex: 1 1 200px; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
#actGame .sh2 .hd { font-size: 12px; letter-spacing: .18em; text-transform: uppercase; color: #ffd27a; }
#actGame .shi { display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 4px 10px; border-radius: 7px; border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.05); color: inherit; font: 15px Oswald, system-ui, sans-serif; cursor: pointer; text-align: left; touch-action: manipulation; }
#actGame .shi:active { background: rgba(255,210,122,.25); } #actGame .shi .ic { width: 22px; height: 22px; flex: none; display: grid; place-items: center; } #actGame .shi .ic svg { width: 20px; height: 20px; }
#actGame .shi .nm { flex: 1; min-width: 0; overflow-wrap: anywhere; } #actGame .emp { opacity: .55; font-size: 13px; padding: 6px; }
#actGame .bar { display: block; height: 4px; border-radius: 2px; background: rgba(255,255,255,.12); overflow: hidden; } #actGame .bar i { display: block; height: 100%; background: #8fe08a; }
#shCancel { position: fixed; left: 50%; top: calc(env(safe-area-inset-top) + 150px); transform: translateX(-50%); z-index: 60; min-height: 44px; padding: 8px 18px; border-radius: 22px; border: 1px solid rgba(255,140,120,.6); background: rgba(20,12,10,.8); color: #ffd9cf; font: 600 15px Oswald, system-ui, sans-serif; cursor: pointer; touch-action: manipulation; }
@media (max-height: 500px) { #shCancel { top: calc(50% + 38px); left: calc(50% - 44px); padding: 6px 14px; font-size: 14px; } }   /* [content] phones: clear of the crouch / jump buttons and the hotbar */
`;
  document.head.appendChild(s);
}

// ================================================================ for tests (window.ZA_SAFE)
export const _test = { get ST() { return ST; }, set ST(v) { ST = v; rev++; }, ask, hostDo, fits, startPlacing, stopPlacing, get PL() { return PL; }, get MODE() { return MODE; }, VIS, openMenu, craftK, boardsOn, houseRec, RAIDERS, sleepHours, raidNow: () => { window.__safeRaidNow = true; if (ST.raid) ST.raid.ph = 'wait', ST.raid.at = 0; } };
_test.craftK = craftK;
try { window.ZA_SAFE = _test; } catch { }
