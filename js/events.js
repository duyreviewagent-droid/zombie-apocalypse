// [content] Zombie_Apocalypse — WORLD EVENTS and RADIO SIDE JOBS, on every map (data in js/story.js: SIDE, DROP_ZONES).
//
//  - SUPPLY DROP: a grey cargo plane drones in high over town and drops a crate under a parachute. A marker shows where
//    it'll land; on the ground it pops red smoke — and every dead thing for blocks hears it and comes. Search it (E).
//  - SURVIVOR IN TROUBLE: somebody's up on a car roof screaming for help with the dead round the car. Clear them, then
//    E helps them down. They thank you, pay you, and run for it.
//  - RADIO SIDE JOBS: a voice on the radio asks for help — bring the insulin, fix the generator, clear the dead off a
//    street. Each one pays zLux and gear. One at a time, in order; done ones stay done in your saved run.
//  - NIGHT HORDE: at 20:30 the radio warns a herd is moving through; at 22:00 it comes.
//  - [content] WEATHER EVENTS (visuals in weather.js, R.ext):
//    BLOOD MOON: about one night in four from night 2. Warned at dusk on the radio and the phone (an emergency alert);
//      from 20:30 the moon comes up red, the sky and fog go red, and the dead are faster, more of them, and see further.
//      Alive at dawn (06:00): a big zLux reward for everyone still standing.
//    FOG MORNINGS: about one morning in three from day 2, 04:00-10:30. You can't see 30 m; sound is muffled; the
//      dead walk out of it at you (and they can't see you far either).
//    SNOW (Maple, the WEATHER pick on the set-up screen / the lobby): it snows all run, roofs, roads, lawns and cars
//      go white, your breath shows, you leave footprints, and the cold slowly drains your health unless you're
//      indoors, in a car, by a fire or a lit lantern.
//    POWER CUTS: lightning in a thunderstorm can take the grid down: the streetlights flicker and die, the houses go
//      dark, for a minute or two.
//
// Online the host decides everything (it runs the dead): the state rides in NET.shared.ev to everybody, the others ask
// the host when they pick up / hand over / fix / rescue / open, and whoever did it gets the reward.
// main.js hooks (marked [content]): import, init (load), update (frame), objHTML (objectives), compassHTML (compass).
import * as THREE from 'three';
import { Soldier } from './soldier.js';
import * as LOOKS from './looks.js';
import { styleFemale } from './hair.js';
import { ITEMS } from './loot.js';
import { icon } from './icons.js';
import { C } from './state.js';
import * as ACT from './act/core.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';   // [design] the cargo plane, merged per material
import { SIDE, DROP_ZONES, SURVIVOR_NAMES } from './story.js';
import { DIFF as ZD } from './zombies.js';   // [content] the blood moon: faster dead
import * as LANTERN from './lantern.js';   // [content] snow: a lit lantern keeps you warm

let X = null;   // main.js: { scene, world, camera, G, Z, P(), SND, MP, fx, KINDS, TOUCH, MAP_ID(), toast, think, bigText, noise, later, addItem, wake }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const pick = a => a[Math.floor(Math.random() * a.length)];
const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const mob = () => !!C.mobile;
const snd = (name, pos, opt) => { try { return ACT.default.A.sound(name, pos, opt); } catch { return { stop() { } }; } };

// ---------------------------------------------------------------- the shared state (host / single player own it)
// d: the drop { id, x, z, a (heading), ph: fly|fall|down|open, loot, by } · s: the survivor { id, x, z, name, fem, ph:
// call|saved|lost, by } · q: the side job { i, ph: get|bring|go|fight|done, c (carrier id), n (dead left), by } · h: the
// horde { day, ph: warn|come|over }
const fresh = () => ({ v: 0, d: null, s: null, q: null, h: null, wx: null, bm: null, fg: null, po: null });   // [content] wx: the weather pick · bm: the blood moon { day, ph: no|warn|on|over } · fg: fog { day, on } · po: a power cut { id, ph: flick|out|back }
let ST = fresh(), runId = -1, nextId = 1;
const T = { drop: 0, surv: 0, quest: 0, tick: 0, dropT: 0, survT: 0, qT: 0, hordeT: 0 };
let QZ = [];   // host: the dead the CLEAR job woke ([u, its z-state])
const online = () => !!(X && X.MP && X.MP.on && X.MP.on());
const client = () => online() && X.MP.isClient();
const NET = () => X.MP.NETMOD;
const myId = () => (online() ? NET().localId : 0);
const nameOf = id => { if (!online()) return 'You'; const p = X.MP.players().find(q => q.id === id); return (p && p.name) || 'A friend'; };
const playing = () => { const G = X.G; return G && ['play', 'bag', 'note', 'phone'].includes(G.state) && G.phase === 'outbreak'; };
const mapId = () => (X && X.world && X.world.mapId) || (X && X.MAP_ID && X.MAP_ID()) || 'maple';
const quests = (W = null) => SIDE[(W && W.mapId) || mapId()] || [];
function publish() { ST.v++; if (online() && !client()) NET().shared.ev = JSON.parse(JSON.stringify(ST)); }

// saved with the run (G.stats rides in the checkpoint and is fresh on a new run): the side jobs already done
function saved() { const G = X.G; if (!G.stats) G.stats = {}; const e = G.stats.ev; if (!e || typeof e !== 'object' || !Array.isArray(e.done)) G.stats.ev = { done: [] }; return G.stats.ev; }

// ---------------------------------------------------------------- places on this map (resolved once per world)
let PL = null, plW = null;
function spotsOf(W) { return (W.mapInfo && W.mapInfo.spots) || (W.jungle && W.jungle.SPOTS) || {}; }
function gyAt(W, x, z) { try { return W.groundY ? (W.groundY(x, z, 0.6) || 0) : 0; } catch { return 0; } }
// open ground, a body's width clear all round
function clear(W, x, z, r = 0.8) { if (!W.walkable(x, z)) return false; for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; if (!W.walkable(x + Math.cos(a) * r, z + Math.sin(a) * r)) return false; } return true; }
function freeNear(W, x, z, r = 0.8, maxR = 7) {
  if (clear(W, x, z, r)) return { x, z };
  for (let R = 0.5; R <= maxR; R += 0.5) for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2 + R; const qx = x + Math.cos(a) * R, qz = z + Math.sin(a) * R; if (clear(W, qx, qz, r)) return { x: qx, z: qz }; }
  return W.walkable(x, z) ? { x, z } : null;
}
function houseBy(W, h) {
  if (Array.isArray(h)) return W.houses.find(q => Math.abs(q.x - h[0]) < 0.6 && Math.abs(q.z - h[1]) < 0.6) || null;
  return W.houses.find(q => q.name === h) || null;
}
// a place def → { x, z, y (floor), yaw (the way you face it), out: [ox, oz] }
function place(W, p) {
  if (!p) return null;
  const S = spotsOf(W), off = p.off || [0, 0];
  let x = null, z = null, yaw = 0, door = null;
  if (p.spot) { const s = S[p.spot]; if (s && s.x != null) { x = s.x; z = s.z; } }
  else if (p.at) { x = p.at[0]; z = p.at[1]; }
  else if (p.cont) { const c = W.containers.find(q => q.kind === p.cont && !q.dyn); if (c) { x = c.stand ? c.stand.x : c.x; z = c.stand ? c.stand.z : c.z; } }
  else if (p.porch || p.yard) {
    const h = houseBy(W, p.porch || p.yard), D = h && h.front;
    if (D) { const ox = Math.sin(h.yaw), oz = Math.cos(h.yaw); door = { x: D.x, z: D.z, ox, oz }; x = D.x + ox * (p.yard ? 3.2 : 2.6) + (p.yard ? oz * 3.4 : 0); z = D.z + oz * (p.yard ? 3.2 : 2.6) - (p.yard ? ox * 3.4 : 0); }
    else if (h) { x = h.x; z = h.z; }
  } else if (p.house) { const h = houseBy(W, p.house); if (h) { x = h.x; z = h.z; } }
  if (x == null) return null;
  x += off[0]; z += off[1];
  const f = freeNear(W, x, z, p.yard ? 1.2 : 0.55, 8) || freeNear(W, x, z, 0.55, 20); if (!f) return null;
  return { x: f.x, z: f.z, y: gyAt(W, f.x, f.z), door, label: p.label || '' };
}
function resolve(W) {
  if (PL && plW === W) return PL;
  plW = W; PL = { q: [], drops: [], cars: [] };
  for (const [i, Q] of quests(W).entries()) {
    const e = { i, Q, from: null, to: null, at: null };
    try {
      if (Q.kind === 'clear') e.at = place(W, Q.at);
      else { e.from = place(W, Q.from); e.to = place(W, Q.to); }
      if (Q.kind === 'fix' && e.to) {   // the machine faces out (away from the house): you kneel in front of it, on open ground
        const D = e.to.door, at = y => { const ux = e.to.x + Math.sin(y) * 1.15, uz = e.to.z + Math.cos(y) * 1.15; return clear(W, ux, uz, 0.35) ? { x: ux, z: uz } : null; };
        let yaw = D ? Math.atan2(D.ox, D.oz) : 0, use = at(yaw);
        for (let k = 1; k < 8 && !use; k++) { yaw = (D ? Math.atan2(D.ox, D.oz) : 0) + k / 8 * Math.PI * 2; use = at(yaw); }
        if (!use) { yaw = 0; use = { x: e.to.x, z: e.to.z + 1.15 }; }
        e.to.yaw = yaw; e.to.use = use;
      }
      if (Q.kind === 'fetch' && e.to) {   // the person waits a step off the use point (toward the door if there is one)
        const d = e.to.door; e.to.stand = d ? { x: d.x + d.ox * 1.25, z: d.z + d.oz * 1.25 } : { x: e.to.x + 0.9, z: e.to.z + 0.5 };
        if (!W.walkable(e.to.stand.x, e.to.stand.z)) e.to.stand = freeNear(W, e.to.stand.x, e.to.stand.z, 0.3, 2) || { x: e.to.x + 0.9, z: e.to.z };
      }
    } catch (er) { console.warn('[events] place', Q.id, er); }
    if ((Q.kind === 'clear' && e.at) || (Q.kind !== 'clear' && e.from && e.to)) PL.q.push(e);
  }
  for (const [x, z] of DROP_ZONES[W.mapId || mapId()] || []) { const f = freeNear(W, x, z, 1.4, 10); if (f) PL.drops.push(f); }
  const b = W.bounds || { x0: -110, x1: 110, z0: -110, z1: 110 };
  for (const c of W.cars || []) {
    const g = c.g; if (!g || !/sedan|suv|van/.test(c.kind || c.type || '')) continue;
    if (c.x < b.x0 + 4 || c.x > b.x1 - 4 || c.z < b.z0 + 4 || c.z > b.z1 - 4) continue;
    if (W.truck && Math.hypot(W.truck.x - c.x, W.truck.z - c.z) < 3) continue;
    PL.cars.push({ c, x: c.x, z: c.z, gy: gyAt(W, c.x, c.z) });
  }
  return PL;
}
const qOf = i => (PL ? PL.q.find(e => e.i === i) : null);

// ---------------------------------------------------------------- materials and models (built once, reused)
const MATS = {};
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function grime(g, w, h, n = 900, a = 0.07) { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * a})`; const s = 1 + Math.random() * 3; g.fillRect(Math.random() * w, Math.random() * h, s, s); } }
function mats() {
  if (MATS.ok) return MATS; MATS.ok = true;
  const S = THREE.MeshStandardMaterial;
  MATS.crate = new S({ roughness: 0.78, metalness: 0.05, map: canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = '#4e5634'; g.fillRect(0, 0, w, h); grime(g, w, h, 1600, 0.08);
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 3; for (let x = 0; x < w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    g.fillStyle = 'rgba(232,226,200,.9)'; g.font = 'bold 34px "Courier New", monospace'; g.textAlign = 'center';
    g.fillText('U.S. RELIEF SUPPLIES', w / 2, 70); g.font = 'bold 22px "Courier New", monospace'; g.fillText('AIRDROP · DO NOT STACK', w / 2, 112);
    g.fillText('FOOD · WATER · MEDICAL', w / 2, 150); g.font = 'bold 18px "Courier New", monospace'; g.fillText('NSN 8970-01-412-' + (1000 + Math.floor(Math.random() * 8999)), w / 2, 200);
    g.strokeStyle = 'rgba(232,226,200,.8)'; g.lineWidth = 4; g.strokeRect(18, 18, w - 36, h - 36);
    g.fillStyle = '#c23a2a'; g.fillRect(w - 70, 26, 30, 30); g.fillStyle = '#eee'; g.fillRect(w - 61, 30, 12, 22); g.fillRect(w - 66, 35, 22, 12);
  }) });
  MATS.wood = new S({ roughness: 0.9, map: canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#9a7a4e'; g.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(60,40,20,${0.15 + Math.random() * 0.2})`; g.lineWidth = 1; const y = Math.random() * h; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + rnd(-4, 4), w * 0.6, y + rnd(-4, 4), w, y + rnd(-3, 3)); g.stroke(); } grime(g, w, h, 300, 0.08); }) });
  MATS.strap = new S({ color: 0x1c1d1a, roughness: 0.85 });
  MATS.steel = new S({ color: 0x6b6e70, roughness: 0.45, metalness: 0.75 });
  MATS.dark = new S({ color: 0x232527, roughness: 0.55, metalness: 0.5 });
  MATS.chute = new S({ side: THREE.DoubleSide, roughness: 0.9, map: canvasTex(512, 64, (g, w, h) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#e8e2d2' : '#c9572a'; g.fillRect(i * w / 16, 0, w / 16 + 1, h); } grime(g, w, h, 500, 0.05); }) });
  MATS.line = new THREE.LineBasicMaterial({ color: 0xd8d2c0, transparent: true, opacity: 0.8 });
  MATS.plane = new S({ color: 0x737a80, roughness: 0.55, metalness: 0.35, side: THREE.DoubleSide });   // [design] (double-sided: the lathed / lofted panels)
  MATS.planeD = new S({ color: 0x4d5358, roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide });
  MATS.glass = new S({ color: 0x10161c, roughness: 0.1, metalness: 0.8 });
  MATS.prop = new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
  MATS.navR = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff2010, emissiveIntensity: 2 });
  MATS.navG = new THREE.MeshStandardMaterial({ color: 0x003000, emissive: 0x20ff40, emissiveIntensity: 2 });
  MATS.navW = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xffffff, emissiveIntensity: 0 });
  MATS.cooler = new S({ roughness: 0.85, map: canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#2c5f9e'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 4) { g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(0, y, w, 2); } g.fillStyle = '#f2f2f2'; g.fillRect(w / 2 - 34, 22, 68, 64); g.fillStyle = '#c62828'; g.fillRect(w / 2 - 8, 30, 16, 48); g.fillRect(w / 2 - 24, 46, 48, 16); g.fillStyle = '#fff'; g.font = 'bold 18px Arial'; g.textAlign = 'center'; g.fillText('INSULIN · KEEP COLD', w / 2, 112); }) });
  MATS.coolerTrim = new S({ color: 0x1a2c44, roughness: 0.7 });
  MATS.medcase = new S({ color: 0xb3241f, roughness: 0.4, metalness: 0.1 });
  MATS.white = new S({ color: 0xf0eee8, roughness: 0.5 });
  MATS.toolbox = new S({ color: 0xb8231c, roughness: 0.35, metalness: 0.55 });
  MATS.genFrame = new S({ color: 0x1e1f21, roughness: 0.5, metalness: 0.6 });
  MATS.genTank = new S({ color: 0xd8a018, roughness: 0.35, metalness: 0.3 });
  MATS.genBlock = new S({ color: 0x3a3d40, roughness: 0.6, metalness: 0.7 });
  MATS.genPanel = new S({ roughness: 0.5, map: canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#2a2c2e'; g.fillRect(0, 0, w, h); g.fillStyle = '#d8d8d0'; g.font = 'bold 11px Arial'; g.fillText('POWERMAX 7500', 8, 14); for (let i = 0; i < 3; i++) { g.fillStyle = '#111'; g.beginPath(); g.arc(22 + i * 34, 40, 9, 0, 7); g.fill(); g.fillStyle = '#c8a040'; g.fillRect(17 + i * 34, 36, 10, 8); } }) });
  MATS.rubber = new S({ color: 0x141414, roughness: 0.95 });
  MATS.flare = new S({ color: 0xa01010, roughness: 0.5 });
  MATS.flareTip = new S({ color: 0xff5030, emissive: 0xff3010, emissiveIntensity: 3 });
  MATS.lamp = new S({ color: 0xfff4d0, emissive: 0xfff0c8, emissiveIntensity: 0 });
  return MATS;
}
const mesh = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = shadow && !mob(); m.receiveShadow = true; return m; };

// the crate on its pallet, strapped, with corner guards (1.2 x 0.9 m, 0.95 m tall)
function crateModel() {
  const M = mats(), g = new THREE.Group();
  for (const z of [-0.36, 0, 0.36]) g.add(mesh(new THREE.BoxGeometry(1.24, 0.09, 0.12), M.wood, 0, 0.045, z));
  for (let i = 0; i < 6; i++) g.add(mesh(new THREE.BoxGeometry(0.17, 0.03, 0.94), M.wood, -0.52 + i * 0.208, 0.105, 0));
  g.add(mesh(new RoundedBoxGeometry(1.18, 0.78, 0.88, 2, 0.035), M.crate, 0, 0.51, 0));
  for (const x of [-0.3, 0.3]) { g.add(mesh(new THREE.BoxGeometry(0.06, 0.012, 0.9), M.strap, x, 0.906, 0)); for (const s of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.06, 0.8, 0.012), M.strap, x, 0.51, s * 0.446)); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.07, 0.8, 0.07), M.steel, sx * 0.575, 0.51, sz * 0.425));
  const buckle = new THREE.BoxGeometry(0.08, 0.05, 0.02); for (const x of [-0.3, 0.3]) g.add(mesh(buckle, M.steel, x, 0.62, 0.452));
  return g;
}
// the parachute: a round canopy in orange and white gores, its lines down to a riser over the crate
function chuteModel() {
  const M = mats(), g = new THREE.Group();
  const can = mesh(new THREE.SphereGeometry(3.4, mob() ? 16 : 32, 7, 0, Math.PI * 2, 0, Math.PI * 0.42), M.chute, 0, 6.2, 0, 0, 0, 0, false);
  { const pa = can.geometry.attributes.position, gores = 16;   // [design] cloth, not a smooth dome: each gore bellies out between its lines, a few soft creases
    for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i), a = Math.atan2(z, x), rr = Math.hypot(x, z) / 3.4; const k = 1 + 0.045 * Math.abs(Math.sin(a * gores / 2)) * rr + 0.015 * Math.sin(a * 5 + y * 2.3) * rr; pa.setXYZ(i, x * k, y - 0.06 * rr * Math.abs(Math.cos(a * gores / 2)), z * k); }
    can.geometry.computeVertexNormals(); }
  can.scale.set(1, 0.62, 1); g.add(can); g.userData.can = can;
  const pts = [], n = mob() ? 8 : 12, rim = 3.4 * Math.sin(Math.PI * 0.42), rimY = 6.2 + 3.4 * Math.cos(Math.PI * 0.42) * 0.62;
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pts.push(Math.cos(a) * rim, rimY, Math.sin(a) * rim, 0, 1.9, 0); }
  for (const [x, z] of [[-0.55, -0.4], [0.55, -0.4], [0.55, 0.4], [-0.55, 0.4]]) pts.push(0, 1.9, 0, x, 0.93, z);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const lines = new THREE.LineSegments(lg, M.line); g.add(lines); g.userData.lines = lines;
  return g;
}
// a C-130-style transport: fuselage, high wing, four turboprops, upswept tail, nav lights (seen from ~150 m up)
// [design] shaped, not boxes: a lathed fuselage (rounded nose with the cockpit glazing, the tail cone sweeping up to
// the fin), tapered wings and tailplanes with a thin aerofoil, nacelles with spinners and four-bladed props blurring
// into discs, the gear sponsons and the belly in a darker grey; merged per material (a handful of draw calls)
function planeModel() {
  const M = mats(), g = new THREE.Group(), seg = mob() ? 12 : 20, parts = new Map();
  const put = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { geo.rotateX(rx); geo.rotateY(ry); geo.rotateZ(rz); geo.translate(x, y, z); if (geo.index) geo = geo.toNonIndexed(); for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k); if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2)); (parts.get(m) || parts.set(m, []).get(m)).push(geo); };
  // the fuselage: radius along its length (z → r), the tail cone rising (yOff) to meet the fin
  const prof = [[12.6, 0.05], [12.3, 0.9], [11.6, 1.55], [10.6, 1.9], [9.2, 2.05], [-8, 2.05], [-11, 1.85], [-14, 1.35], [-17, 0.8], [-19.4, 0.35]];
  const yOff = z => z < -8 ? (-8 - z) * 0.12 : 0;
  { const pos = [], idx = [], n = seg, R = prof.length;
    for (let i = 0; i < R; i++) for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2, [z, r] = prof[i]; pos.push(Math.cos(a) * r, Math.sin(a) * r * (z > 9 ? 0.92 : 1) + yOff(z), z); }
    for (let i = 0; i < R - 1; i++) for (let k = 0; k < n; k++) { const a = i * (n + 1) + k, b = a + n + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.setIndex(idx); fg.computeVertexNormals(); put(fg, M.plane); }
  // cockpit glazing: a band of dark panes round the top of the nose
  for (let k = -2; k <= 2; k++) { const a = Math.PI / 2 + k * 0.32; put(new THREE.BoxGeometry(0.62, 0.42, 0.06), M.glass, Math.cos(a) * 1.62, Math.sin(a) * 1.5 + 0.12, 11.15, -0.75, 0, a - Math.PI / 2); }
  // the belly (darker, the ramp seams) and the gear sponsons along the lower sides
  for (const sx of [-1, 1]) { const sp = new THREE.CapsuleGeometry(0.7, 6.4, 4, 10); sp.scale(1, 1, 0.75); put(sp, M.planeD, sx * 1.75, -1.05, 0.2, Math.PI / 2); }
  // wings: a tapered planform with a thin aerofoil, slightly drooped (anhedral at the tips)
  for (const sx of [-1, 1]) {
    put(remapWing(19.5, 4.4, 2.2, 0.5, 0.9, sx), M.plane, 0, 2.0, 1.5);
    put(remapWing(7.2, 3.2, 1.6, 0.35, 0.7, sx), M.plane, 0, 1.4, -17.6);   // tailplane
  }
  put(remapFin(7.0, 5.4, 2.4, 0.4), M.planeD, 0, 1.7, -16.2);   // the fin
  // nacelles, spinners, exhausts; the prop discs (their own meshes: they spin)
  g.userData.props = [];
  for (const x of [-12.2, -6.4, 6.4, 12.2]) {
    const nc = new THREE.CapsuleGeometry(0.62, 4.2, 4, 12); put(nc, M.planeD, x, 1.55, 2.4, Math.PI / 2);
    put(new THREE.ConeGeometry(0.42, 0.9, 12), M.dark, x, 1.55, 5.3, Math.PI / 2);
    put(new THREE.CylinderGeometry(0.16, 0.2, 0.6, 8), M.dark, x + (x > 0 ? 0.5 : -0.5), 1.1, 0.6, Math.PI / 2);
    const d = mesh(new THREE.CircleGeometry(2.1, 24), M.prop, x, 1.55, 4.95, 0, 0, 0, false); g.add(d); g.userData.props.push(d);
  }
  // round cabin windows and the crew door on each side
  for (const sx of [-1, 1]) { for (let i = 0; i < 4; i++) put(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 10), M.glass, sx * 2.03, 0.55, 7.2 - i * 1.5, 0, 0, Math.PI / 2); put(new THREE.BoxGeometry(0.05, 1.5, 0.75), M.planeD, sx * 2.04, 0.1, 9.0); }
  for (const [m, list] of parts) { const geo = mergeGeometries(list, false); if (!geo) continue; const o = new THREE.Mesh(geo, m); o.castShadow = false; o.receiveShadow = false; g.add(o); }
  const nl = new THREE.SphereGeometry(0.28, 8, 6);
  g.add(mesh(nl, M.navR, -19.7, 1.78, 0.9, 0, 0, 0, false)); g.add(mesh(nl, M.navG, 19.7, 1.78, 0.9, 0, 0, 0, false)); g.add(mesh(nl, M.navW, 0, 8.75, -19.0, 0, 0, 0, false));
  return g;
}
// [design] a tapered wing panel out along +x (sx -1: along -x): aerofoil section in y/z (chord along z, leading edge +z)
function remapWing(span, rootC, tipC, th, sweep, sx) {
  const n = 8, pos = [], idx = [], sec = [];
  for (let k = 0; k <= n; k++) { const t = k / n; sec.push([Math.cos(t * Math.PI) * 0.5 + 0.5, Math.sin(t * Math.PI) * (t < 0.3 ? 1 : 0.85)]); }   // around the section: 0 → leading edge
  const ring = (x, c, dz, dy) => { const out = []; for (const [u, v] of sec) out.push([x, dy + v * th * (c / rootC) * 0.5, dz + c * 0.6 - u * c]); for (let k = sec.length - 2; k > 0; k--) { const [u, v] = sec[k]; out.push([x, dy - v * th * (c / rootC) * 0.22, dz + c * 0.6 - u * c]); } return out; };
  const A = ring(0, rootC, 0, 0), B = ring(sx * span, tipC, -sweep, -span * 0.012), m = A.length;
  for (const p of A.concat(B)) pos.push(...p);
  for (let k = 0; k < m; k++) { const a = k, b = (k + 1) % m; if (sx > 0) idx.push(a, b, m + a, b, m + b, m + a); else idx.push(a, m + a, b, b, m + a, m + b); }
  for (let k = 1; k < m - 1; k++) { if (sx > 0) idx.push(m, m + k + 1, m + k); else idx.push(m, m + k, m + k + 1); }   // the tip
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals(); return geo;
}
// [design] the fin: a tapered, swept slab up from the tail cone
function remapFin(h, rootC, tipC, th) {
  const sh = new THREE.Shape(); sh.moveTo(rootC * 0.5, 0); sh.lineTo(-rootC * 0.5, 0); sh.lineTo(-rootC * 0.5 - 1.2, h); sh.lineTo(-rootC * 0.5 - 1.2 + tipC, h); sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: true, bevelThickness: th * 0.3, bevelSize: 0.12, bevelSegments: 1 }); geo.translate(0, 0, -th / 2); geo.rotateY(-Math.PI / 2); return geo;
}
function coolerModel() {
  const M = mats(), g = new THREE.Group();
  g.add(mesh(new RoundedBoxGeometry(0.42, 0.28, 0.26, 3, 0.045), M.cooler, 0, 0.14, 0));
  g.add(mesh(new RoundedBoxGeometry(0.44, 0.05, 0.28, 2, 0.02), M.coolerTrim, 0, 0.29, 0));
  const h = mesh(new THREE.TorusGeometry(0.09, 0.014, 6, 14, Math.PI), M.coolerTrim, 0, 0.31, 0); g.add(h);
  g.add(mesh(new THREE.BoxGeometry(0.4, 0.012, 0.03), M.coolerTrim, 0, 0.18, 0.131));
  return g;
}
function medcaseModel() {
  const M = mats(), g = new THREE.Group();
  g.add(mesh(new RoundedBoxGeometry(0.46, 0.3, 0.16, 3, 0.03), M.medcase, 0, 0.15, 0));
  g.add(mesh(new THREE.BoxGeometry(0.06, 0.18, 0.005), M.white, 0, 0.15, 0.082)); g.add(mesh(new THREE.BoxGeometry(0.18, 0.06, 0.005), M.white, 0, 0.15, 0.082));
  g.add(mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 12, Math.PI), M.dark, 0, 0.3, 0));
  for (const x of [-0.15, 0.15]) g.add(mesh(new THREE.BoxGeometry(0.04, 0.03, 0.02), M.steel, x, 0.27, 0.085));
  return g;
}
function toolboxModel() {
  const M = mats(), g = new THREE.Group();
  g.add(mesh(new RoundedBoxGeometry(0.52, 0.22, 0.24, 2, 0.015), M.toolbox, 0, 0.11, 0));
  const lid = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.52, 10, 1, false, 0, Math.PI), M.toolbox, 0, 0.22, 0, 0, 0, Math.PI / 2); g.add(lid);
  g.add(mesh(new THREE.BoxGeometry(0.3, 0.025, 0.03), M.dark, 0, 0.37, 0));
  for (const x of [-0.13, 0.13]) g.add(mesh(new THREE.BoxGeometry(0.025, 0.05, 0.025), M.dark, x, 0.35, 0));
  for (const x of [-0.18, 0.18]) g.add(mesh(new THREE.BoxGeometry(0.05, 0.05, 0.02), M.steel, x, 0.2, 0.125));
  return g;
}
// a portable generator on its tube frame: engine, yellow tank, muffler, control panel, wheels (faces +z)
function generatorModel() {
  const M = mats(), g = new THREE.Group();
  const tube = new THREE.CylinderGeometry(0.022, 0.022, 1, 8);
  const bar = (x0, y0, z0, x1, y1, z1) => { const a = V(x0, y0, z0), b = V(x1, y1, z1), m = mesh(tube, M.genFrame); m.position.copy(a).add(b).multiplyScalar(0.5); m.scale.y = a.distanceTo(b); m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); g.add(m); };
  for (const x of [-0.42, 0.42]) { bar(x, 0.12, -0.3, x, 0.12, 0.3); bar(x, 0.12, -0.3, x, 0.66, -0.3); bar(x, 0.12, 0.3, x, 0.66, 0.3); bar(x, 0.66, -0.3, x, 0.66, 0.3); }
  for (const z of [-0.3, 0.3]) bar(-0.42, 0.66, z, 0.42, 0.66, z);
  g.add(mesh(new RoundedBoxGeometry(0.46, 0.3, 0.42, 2, 0.04), M.genBlock, -0.1, 0.3, 0));
  g.add(mesh(new RoundedBoxGeometry(0.62, 0.2, 0.44, 3, 0.07), M.genTank, 0, 0.6, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 12), M.dark, 0.18, 0.72, 0.05));
  g.add(mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.36, 12), M.steel, 0.25, 0.3, -0.12, 0, 0, Math.PI / 2));
  g.add(mesh(new THREE.BoxGeometry(0.3, 0.17, 0.02), M.genPanel, 0.18, 0.33, 0.21));
  g.add(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 14), M.genFrame, -0.38, 0.32, 0.02, 0, 0, Math.PI / 2));
  for (const z of [-0.28, 0.28]) g.add(mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.07, 16), M.rubber, 0.46, 0.11, z, 0, 0, Math.PI / 2));
  // a work lamp on a pole beside it (lit once it runs)
  g.add(mesh(new THREE.CylinderGeometry(0.02, 0.025, 1.9, 8), M.genFrame, -0.62, 0.95, -0.2));
  const lamp = mesh(new THREE.BoxGeometry(0.22, 0.16, 0.08), M.lamp, -0.62, 1.92, -0.14, -0.4, 0, 0); g.add(lamp);
  g.userData.lampAt = V(-0.62, 1.9, -0.05);
  return g;
}
const MODELS = { cooler: coolerModel, medcase: medcaseModel, toolbox: toolboxModel };

// red smoke from a flare: soft sprites that rise, drift and spread (cheap: 8 on a phone, 14 on a computer)
let smokeTex = null;
function makeSmoke() {
  if (!smokeTex) smokeTex = canvasTex(64, 64, (g, w, h) => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 31); r.addColorStop(0, 'rgba(255,255,255,0.9)'); r.addColorStop(0.5, 'rgba(255,255,255,0.35)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); });
  const n = mob() ? 8 : 14, L = [], grp = new THREE.Group();
  for (let i = 0; i < n; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: 0xd8432e, transparent: true, depthWrite: false, opacity: 0 })); grp.add(s); L.push({ s, t: i / n * 7 }); }
  return { grp, L };
}
function smokeStep(S, dt, on) {
  for (const p of S.L) {
    p.t += dt; if (p.t > 7) { if (!on) { p.s.visible = false; continue; } p.t -= 7; }
    const k = p.t / 7; p.s.visible = true;
    p.s.position.set(0.9 * k * k * 6 + Math.sin(p.t * 1.3 + p.s.id) * 0.3, 0.2 + k * 9, Math.cos(p.t + p.s.id) * 0.4 * k * 3);
    const sc = 0.6 + k * 5.2; p.s.scale.set(sc, sc, 1);
    p.s.material.opacity = (on ? 1 : 0.6) * Math.min(1, k * 6) * (1 - k) * 0.55;
  }
}

// ---------------------------------------------------------------- people (our own: a survivor, a person waiting)
const ACTORS = {};
function actor(role, fem, name) {
  const key = role + (fem ? 'F' : 'M');
  for (const k in ACTORS) if (k !== key && k.startsWith(role) && ACTORS[k].st !== 'off') hideActor(ACTORS[k]);   /* (one per role) */
  let a = ACTORS[key];
  const body = fem ? 'michelle' : (role === 'contact' ? 'coach' : 'human');
  if (!a) {
    const K = X.KINDS && (X.KINDS[body] || X.KINDS.human); if (!K) return null;
    const s = new Soldier(K, X.scene, { clone: true });
    s.update(1 / 60, {}); s.setVisible(false);
    a = ACTORS[key] = { s, body, role, look: null, st: 'off', t: 0 };
  }
  if (a.look !== name) { a.look = name; try { LOOKS.applyLook(a.s, LOOKS.lookFor('ev:' + mapId() + ':' + name, a.body)); if (a.body === 'michelle') styleFemale(a.s, (name.length * 7) % 12); } catch (e) { /* (looks are a nicety) */ } }
  return a;
}
function face(s, yaw) { s.yaw = s.aimYaw = s.moveA = yaw; s.pivot.rotation.y = yaw; }
function hideActor(a) { if (a) { a.st = 'off'; a.s.resetActs(); a.s.setVisible(false); } }
function voice(kind, pos, fem) {
  const clip = { help: fem ? ['r/v_help_f', 3] : ['r/v_help_m', 3], thanks: fem ? ['r/v_thanks_f', 7] : ['r/v_ok_m', 3], hey: fem ? ['r/v_hey_f', 4] : ['r/v_hey_m', 3], scream: fem ? ['r/v_scream_f', 8] : ['r/v_help_m', 3] }[kind];
  if (clip) snd(clip[0], pos, { n: clip[1], gain: 1, ref: 6 });
}

// ---------------------------------------------------------------- local visuals (every player draws the same from ST)
const VIS = { drop: null, plane: null, crate: null, chute: null, smoke: null, box: null, cont: null, flareL: null, prop: null, propQ: -1, mach: {}, machBox: {}, genLoop: {}, workL: null, snd: null };
let markEls = [];

function dropVis(dt) {
  const d = ST.d, W = X.world, P = X.P();
  if (!d) { if (VIS.drop) endDrop(); return; }
  if (!VIS.drop || VIS.drop.id !== d.id) { if (VIS.drop) endDrop(); VIS.drop = { id: d.id, t: 0, ph: null, fallT: 0, y: 0, landed: false, gy: gyAt(W, d.x, d.z) }; }
  const D = VIS.drop; D.t += dt;
  if (!VIS.plane) { VIS.plane = planeModel(); X.scene.add(VIS.plane); }
  const dir = V(Math.sin(d.a), 0, Math.cos(d.a)), ALT = 130, SPD = 72;
  // the plane: from 1100 m out, over the drop point at about 15 s, away again
  const along = -1100 + D.t * SPD, pl = VIS.plane;
  pl.visible = along < 1300; pl.position.set(d.x + dir.x * along, ALT, d.z + dir.z * along); pl.rotation.y = d.a;
  for (const p of pl.userData.props) p.rotation.z += dt * 40;
  mats().navW.emissiveIntensity = (D.t % 1.3) < 0.08 ? 6 : 0;
  planeSound(pl.visible ? pl.position : null, dt);
  if (d.ph === 'fly' && along < -20) return;
  // the crate: drops out of the ramp, the chute opens, it floats down (~6 m/s)
  if (!VIS.crate) { VIS.crate = crateModel(); VIS.chute = chuteModel(); VIS.crate.add(VIS.chute); X.scene.add(VIS.crate); VIS.smoke = makeSmoke(); X.scene.add(VIS.smoke.grp); VIS.smoke.grp.visible = false; }
  const cr = VIS.crate, ch = VIS.chute;
  const down = d.ph === 'down' || d.ph === 'open';
  if (!down && !D.landed) {
    D.fallT += dt; const k = D.fallT;
    const y = k < 1.6 ? ALT - 6 - 4.9 * k * k : Math.max(D.gy, ALT - 6 - 12.5 - (k - 1.6) * 6.2);
    cr.visible = true; cr.position.set(d.x, y, d.z); cr.rotation.set(Math.sin(k * 1.1) * 0.06, d.a, Math.cos(k * 0.9) * 0.06);
    const op = clamp((k - 1.4) / 0.6, 0.05, 1); ch.scale.set(op, op, op); ch.visible = true;
    ch.userData.can.rotation.y += dt * 0.25;
    if (y <= D.gy + 0.01 && !client()) land();
  } else if (!D.landed) { D.landed = true; landLocal(); }
  if (D.landed) {
    cr.position.set(d.x, D.gy, d.z); cr.rotation.set(0, d.a, 0);
    // the canopy settles over to one side and lies there
    D.lk = Math.min(1, (D.lk || 0) + dt * 0.4); const e = D.lk * D.lk * (3 - 2 * D.lk);
    const can = ch.userData.can; ch.userData.lines.visible = e < 0.6;
    can.position.set(e * 3.6, 6.2 - e * 6.05, 0); can.scale.set(1, 0.62 - e * 0.56, 1); can.rotation.z = -e * 0.15;
    const on = d.ph === 'down' && D.t < 400;
    VIS.smoke.grp.visible = true; VIS.smoke.grp.position.set(d.x + Math.cos(d.a) * 1.4, D.gy, d.z - Math.sin(d.a) * 1.4);
    smokeStep(VIS.smoke, dt, on);
    if (VIS.flareL) { VIS.flareL.position.set(VIS.smoke.grp.position.x, D.gy + 0.4, VIS.smoke.grp.position.z); VIS.flareL.intensity = on ? 2.6 + Math.random() * 1.4 : 0; }
    // the crate can be searched once it's down (a container); opened by somebody else: emptied for you too
    if (VIS.cont) {
      if (d.ph === 'open' && !VIS.cont.searched) { VIS.cont.searched = true; VIS.cont.label = 'Supply crate (emptied)'; }
      if (VIS.cont.searched && !D.told) { D.told = true; if (d.ph !== 'open') { VIS.cont.mine = true; ask('crate', { id: d.id }); } }
    }
    // gone after a while, once nobody's near it
    if (P && d.ph === 'open' && Math.hypot(P.s.pos.x - d.x, P.s.pos.z - d.z) > 70 && D.t > 120 && !client()) { ST.d = null; publish(); }
  }
}
function land() { const d = ST.d; if (!d || d.ph === 'down' || d.ph === 'open') return; d.ph = 'down'; publish(); hostLanded(d); }
function landLocal() {
  const d = ST.d, W = X.world, D = VIS.drop;
  snd('r/metal_fall', V(d.x, D.gy + 0.5, d.z), { n: 5, gain: 1.2, ref: 8 });
  try { X.fx && X.fx.dust && X.fx.dust(V(d.x, D.gy + 0.1, d.z), mob() ? 8 : 16, undefined, 1.3); } catch { }
  // a crate you can't walk through, and can search
  const yaw = d.a;
  if (!VIS.box) { VIS.box = W.solid(d.x, d.z, 0.62, 0.47, yaw, D.gy + 0.92, 'wood', D.gy); }
  else { VIS.box.y0 = D.gy; VIS.box.y1 = D.gy + 0.92; VIS.box.hx = 0.62; VIS.box.hz = 0.47; }
  if (W.moveBox) W.moveBox(VIS.box, d.x, d.z, yaw);
  VIS.cont = W.container('airdrop', d.x, d.z, 0.85, 'Supply crate', yaw, null, { dyn: true, fixed: d.loot, floorY: D.gy, evDrop: d.id });
  if (d.ph === 'open') { VIS.cont.searched = true; VIS.cont.label = 'Supply crate (emptied)'; }
  VIS.crate.visible = true; VIS.chute.visible = true; VIS.chute.scale.set(1, 1, 1);
}
function endDrop() {
  const W = X.world;
  if (VIS.crate) VIS.crate.visible = false;
  if (VIS.smoke) VIS.smoke.grp.visible = false;
  if (VIS.flareL) VIS.flareL.intensity = 0;
  if (VIS.plane) VIS.plane.visible = false;
  planeSound(null, 0);
  if (VIS.cont) { const i = W.containers.indexOf(VIS.cont); if (i >= 0) W.containers.splice(i, 1); VIS.cont = null; }
  if (VIS.box) { VIS.box.y0 = -60; VIS.box.y1 = -59.5; if (W.moveBox) W.moveBox(VIS.box, VIS.box.x, VIS.box.z, VIS.box.yaw); }
  if (VIS.chute) { const c = VIS.chute.userData.can; c.position.set(0, 0, 0); c.scale.set(1, 0.62, 1); c.rotation.set(0, 0, 0); VIS.chute.userData.lines.visible = true; }
  VIS.drop = null;
}
// the four turboprops: a low drone, louder overhead, panned to where it is
function planeSound(pos, dt) {
  const R = X.SND && X.SND.raw && X.SND.raw();
  if (!pos || !R) { if (VIS.snd) { const s = VIS.snd; VIS.snd = null; try { const t = s.ctx.currentTime; s.g.gain.setTargetAtTime(0, t, 0.4); setTimeout(() => { try { s.o.forEach(o => o.stop()); } catch { } }, 2500); } catch { } } return; }
  if (!VIS.snd) {
    const { ctx, out } = R, g = ctx.createGain(), lp = ctx.createBiquadFilter(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    lp.type = 'lowpass'; lp.frequency.value = 420; g.gain.value = 0;
    const o = [[58, 'sawtooth'], [60.5, 'sawtooth'], [117, 'square'], [233, 'triangle']].map(([f, t]) => { const q = ctx.createOscillator(); q.type = t; q.frequency.value = f; q.connect(lp); q.start(); return q; });
    lp.connect(g); if (pan) { g.connect(pan); pan.connect(out); } else g.connect(out);
    VIS.snd = { ctx, g, lp, pan, o, base: o.map(q => q.frequency.value) };
  }
  const S = VIS.snd, cam = X.camera.position, d = cam.distanceTo(pos), t = S.ctx.currentTime;
  S.g.gain.setTargetAtTime(clamp(0.5 / (1 + d / 180), 0, 0.32) * (X.G.state === 'pause' ? 0 : 1), t, 0.2);
  S.lp.frequency.setTargetAtTime(260 + 900 / (1 + d / 120), t, 0.3);
  if (S.pan) { const a = Math.atan2(pos.x - cam.x, pos.z - cam.z) - (X.G.camYaw || 0); S.pan.pan.setTargetAtTime(clamp(-Math.sin(a) * 0.8, -0.8, 0.8), t, 0.2); }
}

// the survivor on a car roof
function survVis(dt) {
  const s = ST.s, P = X.P();
  if (!s) { for (const k in ACTORS) if (ACTORS[k].role === 'surv' && ACTORS[k].st !== 'off') hideActor(ACTORS[k]); return; }
  const a = actor('surv', s.fem, s.name); if (!a || !P) return;
  const car = carAt(s.x, s.z);
  const cx = car ? car.c.g.position.x : s.x, cz = car ? car.c.g.position.z : s.z, roof = car ? roofY(car) : 1.5;
  const S2 = a.s, d = Math.hypot(P.s.pos.x - cx, P.s.pos.z - cz);
  if (a.id !== s.id) { a.id = s.id; a.st = 'new'; }
  if (s.ph === 'call') {
    if (a.st !== 'call') { a.st = 'call'; S2.resetActs(); S2.place(cx, cz, Math.atan2(P.s.pos.x - cx, P.s.pos.z - cz), roof); S2.setVisible(true); S2.playUp('Interact', { loop: true, rate: 0.85, fade: 0.2 }); a.t = 1; }
    S2.pos.x = cx; S2.pos.z = cz; S2.setGround(roof);
    face(S2, S2.yaw + wrapPi(Math.atan2(P.s.pos.x - cx, P.s.pos.z - cz) - S2.yaw) * Math.min(1, dt * 2));
    a.t -= dt; if (a.t <= 0) { a.t = rnd(3.5, 6); if (d < 140) voice(Math.random() < 0.3 ? 'scream' : 'help', V(cx, roof + 1.6, cz), s.fem); if (Math.random() < 0.35) { S2.play('Idle_ShakeOff', { fade: 0.2 }); a.shake = 1.6; } }
    if (a.shake > 0) { a.shake -= dt; if (a.shake <= 0) S2.stopAct(0.3); }
  } else if (s.ph === 'saved') {
    if (a.st === 'call' || a.st === 'new') {   // down off the roof beside you, a thank-you, then away
      a.st = 'hop'; a.t = 0; S2.setVisible(true); S2.resetActs();
      const ax = P.s.pos.x - cx, az = P.s.pos.z - cz, L = Math.hypot(ax, az) || 1;
      a.from = { x: cx, z: cz, y: roof }; a.to = { x: cx + ax / L * 1.7, z: cz + az / L * 1.7, y: gyAt(X.world, cx + ax / L * 1.7, cz + az / L * 1.7) };
      face(S2, Math.atan2(ax, az));
    }
    a.t += dt;
    if (a.st === 'hop') { const k = clamp(a.t / 0.55, 0, 1); S2.pos.x = a.from.x + (a.to.x - a.from.x) * k; S2.pos.z = a.from.z + (a.to.z - a.from.z) * k; S2.setGround(a.from.y + (a.to.y - a.from.y) * k + Math.sin(k * Math.PI) * 0.35); if (k >= 1) { a.st = 'thank'; a.t = 0; S2.play('Idle_ShakeOff', { fade: 0.12 }); snd('r/bodyfall', V(S2.pos.x, a.to.y, S2.pos.z), { n: 3, gain: 0.35 }); } }
    else if (a.st === 'thank') { if (a.t > 1.1 && !a.said) { a.said = true; S2.stopAct(0.3); S2.playUp('Interact', { fade: 0.2 }); voice('thanks', V(S2.pos.x, a.to.y + 1.6, S2.pos.z), s.fem); } face(S2, S2.yaw + wrapPi(Math.atan2(P.s.pos.x - S2.pos.x, P.s.pos.z - S2.pos.z) - S2.yaw) * Math.min(1, dt * 4)); if (a.t > 2.6) { a.st = 'run'; a.t = 0; a.said = false; S2.stopAct(0.2); a.dir = Math.atan2(S2.pos.x - P.s.pos.x, S2.pos.z - P.s.pos.z) + rnd(-0.6, 0.6); } }
    else if (a.st === 'run') { S2.update(dt, { move: a.dir, speed: S2.vr || 4.2 }); const W = X.world; if (W.collide) { const bx = S2.pos.x, bz = S2.pos.z; W.collide(S2.pos, 0.3); if (Math.hypot(S2.pos.x - bx, S2.pos.z - bz) > 0.001) a.dir += 0.8; } S2.setGround(gyAt(W, S2.pos.x, S2.pos.z)); if (a.t > 7) hideActor(a); return; }
  } else { if (a.st !== 'off') hideActor(a); return; }
  if (S2.visible && d < 120) S2.update(dt, {});
}
function carAt(x, z) { if (!PL) return null; let b = null, bd = 1.5; for (const k of PL.cars) { const d = Math.hypot(k.x - x, k.z - z); if (d < bd) { bd = d; b = k; } } return b; }
function roofY(k) { if (k.roof == null) { const u = k.c.g.userData || {}; k.roof = k.gy + (u.H > 0.8 && u.H < 3 ? u.H : 1.45) * (k.c.g.scale.y || 1) - 0.02; } return k.roof; }

// the side job's things: the item to pick up, the machine, the person waiting
function questVis(dt) {
  const q = ST.q, e = q ? qOf(q.i) : null, W = X.world, P = X.P();
  // the item (lying where you pick it up) — only while nobody has it
  const want = e && e.Q.kind !== 'clear' && q.ph === 'get' ? q.i : -1;
  if (VIS.propQ !== want) {
    if (VIS.prop) { VIS.prop.removeFromParent(); VIS.prop = null; }
    VIS.propQ = want;
    if (want >= 0) { const mk = MODELS[e.Q.model] || coolerModel; VIS.prop = mk(); VIS.prop.position.set(e.from.x, e.from.y + 0.01, e.from.z); VIS.prop.rotation.y = Math.random() * 6.28; X.scene.add(VIS.prop); }
  }
  // the machine (a FIX job): there from the moment the job comes in, running once it's fixed
  for (const E2 of PL ? PL.q : []) {
    if (E2.Q.kind !== 'fix') continue;
    const id = E2.Q.id, done = saved().done.includes(id) || (q && q.i === E2.i && q.ph === 'done'), active = q && q.i === E2.i;
    if (!(done || active)) continue;
    if (!VIS.mach[id]) {
      const g = generatorModel(); g.position.set(E2.to.x, E2.to.y, E2.to.z); g.rotation.y = E2.to.yaw || 0; X.scene.add(g); VIS.mach[id] = g; g.updateMatrixWorld(true); g.userData.lampW = g.localToWorld(g.userData.lampAt.clone());
      const b = W.solid(E2.to.x, E2.to.z, 0.5, 0.36, E2.to.yaw || 0, E2.to.y + 0.75, 'metal', E2.to.y); if (W.moveBox) W.moveBox(b, b.x, b.z, b.yaw); VIS.machBox[id] = b;
    }
    const g = VIS.mach[id], run = done;
    if (run) {
      g.position.y = E2.to.y + Math.abs(Math.sin(performance.now() * 0.09)) * 0.003;
      mats().lamp.emissiveIntensity = 2.2;
      const near = P && Math.hypot(P.s.pos.x - E2.to.x, P.s.pos.z - E2.to.z) < 45;
      if (near && !VIS.genLoop[id]) VIS.genLoop[id] = snd('act/j_gen', V(E2.to.x, E2.to.y + 0.5, E2.to.z), { loop: true, gain: 0.8, ref: 4 });
      else if (!near && VIS.genLoop[id]) { VIS.genLoop[id].stop(0.5); VIS.genLoop[id] = null; }
      if (VIS.workL && near) { VIS.workL.position.copy(g.userData.lampW); VIS.workL.intensity = X.world.daylight != null && X.world.daylight > 0.6 ? 0.8 : 6; }
    }
  }
  // the person waiting for the thing (a FETCH job): waits, thanks you, then goes back inside
  const ct = Object.values(ACTORS).find(a => a.role === 'contact' && a.st !== 'off');
  if (e && e.Q.kind === 'fetch' && P) {
    const a = actor('contact', !!e.Q.fem, e.Q.who); if (!a) return;
    const S2 = a.s, st = e.to.stand, d = Math.hypot(P.s.pos.x - S2.pos.x, P.s.pos.z - S2.pos.z);
    if (a.qid !== q.id) { a.qid = q.id; a.hey = false; a.st = 'wait'; a.t = 0; S2.resetActs(); S2.place(st.x, st.z, Math.atan2(e.to.x - st.x, e.to.z - st.z), gyAt(W, st.x, st.z)); S2.setVisible(true); }
    if (q.ph === 'done' && a.st === 'wait') { a.st = 'thank'; a.t = 0; S2.playUp('Interact', { fade: 0.2 }); voice('thanks', V(S2.pos.x, (S2.pos.gy || 0) + 1.6, S2.pos.z), !!e.Q.fem); }
    if (a.st === 'wait' && d < 14 && !a.hey && q.ph === 'bring' && q.c === myId()) { a.hey = true; S2.playUp('Interact', { fade: 0.2 }); voice('hey', V(S2.pos.x, (S2.pos.gy || 0) + 1.6, S2.pos.z), !!e.Q.fem); }
    contactStep(a, dt, d, e);
  } else if (ct && ct.st !== 'off') { if (ct.st === 'thank' || ct.st === 'home') contactStep(ct, dt, 0, null); else hideActor(ct); }
}
function contactStep(a, dt, d, e) {
  const S2 = a.s, P = X.P(), W = X.world;
  if (a.st === 'off') return;
  if (a.st === 'thank') { a.t += dt; if (a.t > 3.2) { a.st = 'home'; a.t = 0; S2.stopAct(0.3); const D = e && e.to.door; a.goal = D ? { x: D.x + D.ox * 0.2, z: D.z + D.oz * 0.2 } : { x: S2.pos.x + Math.sin(S2.yaw + Math.PI) * 9, z: S2.pos.z + Math.cos(S2.yaw + Math.PI) * 9 };
    a.door = D ? W.doors.reduce((b, q) => (Math.hypot(q.x - D.x, q.z - D.z) < (b ? Math.hypot(b.x - D.x, b.z - D.z) : 1.5) ? q : b), null) : null;
    if (a.door && W.setDoor && !a.door.broken) { W.setDoor(a.door, true); try { X.SND.door('open', V(a.door.x, 1, a.door.z)); } catch { } } } }
  if (a.st === 'home') {
    a.t += dt; const dx = a.goal.x - S2.pos.x, dz = a.goal.z - S2.pos.z;
    if (Math.hypot(dx, dz) < 0.35 || a.t > 9) { hideActor(a); const Dr = a.door; a.door = null; if (Dr && W.setDoor) setTimeout(() => { try { W.setDoor(Dr, false); X.SND.door('close', V(Dr.x, 1, Dr.z)); } catch { } }, 500); return; }
    S2.update(dt, { move: Math.atan2(dx, dz), speed: S2.vw || 1.4 }); return;
  }
  if (P) face(S2, S2.yaw + wrapPi(Math.atan2(P.s.pos.x - S2.pos.x, P.s.pos.z - S2.pos.z) - S2.yaw) * Math.min(1, dt * (d < 8 ? 3 : 0.5)));
  if (d < 90) S2.update(dt, {});
}

// ---------------------------------------------------------------- the host: when things happen
function hostTick(dt) {
  const G = X.G, P = X.P(), W = X.world; if (!P || !PL) return;
  const pos = allPos();
  // supply drop: the first a few minutes in, then every 6-8 minutes (one at a time)
  if (!ST.d) { T.dropT -= dt; if (T.dropT <= 0) { T.dropT = startDrop(pos) ? rnd(360, 480) : rnd(25, 40); } }   /* (no good place right now: try again soon) */
  // a survivor in trouble every 5-7 minutes
  if (!ST.s) { T.survT -= dt; if (T.survT <= 0) { T.survT = startSurv(pos) ? rnd(300, 420) : rnd(25, 40); } }
  else if (ST.s.ph === 'call') { ST.s.age = (ST.s.age || 0) + dt; if (Math.floor(ST.s.age) % 4 === 0 && ST.s.lastN !== Math.floor(ST.s.age)) { ST.s.lastN = Math.floor(ST.s.age); X.noise(V(ST.s.x, 0, ST.s.z), 28); } if (ST.s.age > 240) { ST.s.ph = 'lost'; ST.s.age = 0; publish(); } }
  else { ST.s.age = (ST.s.age || 0) + dt; if (ST.s.age > 15) { ST.s = null; publish(); } }
  // the drop: zombies keep coming to the smoke for a while
  if (ST.d && ST.d.ph === 'down') { ST.d.age = (ST.d.age || 0) + dt; T.dropNoise = (T.dropNoise || 0) - dt; if (T.dropNoise <= 0 && ST.d.age < 60) { T.dropNoise = 3; X.noise(V(ST.d.x, 0, ST.d.z), 70); } if (ST.d.age > 600 && nearest(pos, ST.d.x, ST.d.z) > 70) { ST.d = null; publish(); } }   /* (never opened: gone after 10 min, so new drops still come) */
  if (ST.d && ST.d.ph === 'fly') { ST.d.ft = (ST.d.ft || 0) + dt; if (ST.d.ft > 15.3) { ST.d.ph = 'fall'; publish(); } }
  // the side jobs: one at a time, in order
  const q = ST.q;
  if (!q) { T.qT -= dt; if (T.qT <= 0) { const sv = saved(), e = PL.q.find(E2 => !sv.done.includes(E2.Q.id)); if (e) { ST.q = { i: e.i, ph: e.Q.kind === 'clear' ? 'go' : 'get', c: null, n: 0, id: nextId++ }; publish(); } else T.qT = 1e9; } }
  else if (q.ph === 'go') { const e = qOf(q.i); if (e && pos.some(p => Math.hypot(p.x - e.at.x, p.z - e.at.z) < (mob() ? 38 : 48))) { QZ = spawnZ(e.at.x, e.at.z, Math.round((e.Q.n || 7) * (mob() ? 0.7 : 1)), { r0: 3, r1: 12, state: 'idle', hidden: false }); q.ph = 'fight'; q.n = QZ.length; publish(); if (!QZ.length) { q.ph = 'done'; q.by = '*'; publish(); rewardAll(e); } } }
  else if (q.ph === 'fight') { const n = QZ.filter(([u, z]) => u.active && u.alive && u.z === z).length; if (n !== q.n) { q.n = n; if (n === 0) { q.ph = 'done'; q.by = '*'; rewardAll(qOf(q.i)); } publish(); } }
  else if (q.ph === 'done') { q.age = (q.age || 0) + dt; if (q.age > 8) { const sv = saved(), e = qOf(q.i); if (e && !sv.done.includes(e.Q.id)) sv.done.push(e.Q.id); ST.q = null; T.qT = rnd(70, 110); publish(); } }
  // the night horde: warned at 20:30, here at 22:00
  const h = ST.h, hr = G.hour;
  if ((!h || h.day !== G.day) && hr >= 20.5 && hr < 21.9) { ST.h = { day: G.day, ph: 'warn' }; publish(); }
  else if (h && h.day === G.day && h.ph === 'warn' && hr >= 22) { h.ph = 'come'; h.t = 0; publish(); hordeCome(pos); }
  else if (h && h.ph === 'come') { h.t = (h.t || 0) + dt; if (h.t > 150) { h.ph = 'over'; publish(); } }
  wxHost(dt, pos);   // [content]
}
function allPos() {
  const out = []; const P = X.P(); if (P && P.alive) out.push({ x: P.s.pos.x, z: P.s.pos.z });
  if (online()) for (const u of NET().proxies ? NET().proxies() : []) if (u && u.s && u.alive !== false) out.push({ x: u.s.pos.x, z: u.s.pos.z });
  return out.length ? out : [{ x: 0, z: 0 }];
}
const nearest = (pos, x, z) => Math.min(...pos.map(p => Math.hypot(p.x - x, p.z - z)));
function startDrop(pos) {
  if (!PL.drops.length) return false;
  const W = X.world, ok = PL.drops.filter(p => clear(W, p.x, p.z, 1.4)), c = ok.filter(p => { const d = nearest(pos, p.x, p.z); return d > 30 && d < 140; });
  if (!ok.length) return false;
  const p = pick(c.length ? c : ok);
  const loot = [pick([['medkit', 1], ['antibiotics', 1], ['bandage', 3]]), pick([['water', 3], ['beans', 2], ['soup', 2]]), pick([['ammo9', 15], ['shells', 8], ['rifleAmmo', 6], ['ammo9', 10]])];
  if (Math.random() < 0.35) loot.push(pick([['vestStab', 1], ['helmetRiot', 1], ['pistol', 1], ['shotgun', 1], ['molotov', 2]]));
  if (Math.random() < 0.6) loot.push(['zlux', 20 + Math.floor(Math.random() * 40)]);
  ST.d = { id: nextId++, x: +p.x.toFixed(2), z: +p.z.toFixed(2), a: +(Math.random() * 6.283).toFixed(3), ph: 'fly', loot: loot.filter(([id]) => ITEMS[id]), ft: 0 };
  publish(); return true;
}
function hostLanded(d) {
  X.noise(V(d.x, 0, d.z), 80);
  spawnZ(d.x, d.z, mob() ? 3 : 5, { r0: 22, r1: 38, state: 'investigate', hidden: true, goal: d, run: 0.25 });
}
function startSurv(pos) {
  const c = PL.cars.filter(k => { const d = nearest(pos, k.x, k.z), g = k.c.g.position; return d > 28 && d < 160 && Math.hypot(g.x - k.x, g.z - k.z) < 1; });
  if (!c.length) return false;
  const k = pick(c), fem = Math.random() < 0.55;
  ST.s = { id: nextId++, x: +k.x.toFixed(2), z: +k.z.toFixed(2), name: pick(fem ? SURVIVOR_NAMES.f : SURVIVOR_NAMES.m), fem, ph: 'call', age: 0 };
  publish();
  spawnZ(k.x, k.z, mob() ? 3 : 5, { r0: 3, r1: 9, state: 'investigate', hidden: false, goal: k });
  return true;
}
function hordeCome(pos) {
  const P = X.P(); if (!P) return;
  const a = Math.random() * 6.283, n = (mob() ? 7 : 12) + (online() ? Math.min(3, pos.length - 1) * 2 : 0);
  for (const p of pos.slice(0, 4)) spawnZ(p.x + Math.cos(a) * 46, p.z + Math.sin(a) * 46, Math.ceil(n / Math.min(4, pos.length)), { r0: 0, r1: 14, state: 'investigate', hidden: true, goal: p, run: 0.15 });
}
// wake some of the pool at (x, z) ± r, heading for goal; returns [[u, its z-state]] (a body reused later is a new one)
function spawnZ(x, z, n, o = {}) {
  const W = X.world, cam = X.camera.position, out = [];
  for (let i = 0; i < n; i++) {
    const u = X.Z.pool.find(q => !q.active && !q.dale && !q.remote); if (!u) break;
    let ok = false, px = 0, pz = 0;
    for (let k = 0; k < 12 && !ok; k++) { const a = Math.random() * 6.283, r = rnd(o.r0 ?? 6, o.r1 ?? 14); px = x + Math.cos(a) * r; pz = z + Math.sin(a) * r; ok = W.walkable(px, pz) && (!o.hidden || Math.hypot(px - cam.x, pz - cam.z) > 45 || !W.los(cam, V(px, 1.5, pz))); }
    if (!ok) continue;
    try { X.wake(u, px, pz, { state: o.state || 'investigate', runner: Math.random() < (o.run || 0) }); } catch (e) { console.warn('[events] wake', e); continue; }
    if (o.goal && u.z) { u.z.goal = V(o.goal.x, 0, o.goal.z); u.z.t = 40; }
    out.push([u, u.z]);
  }
  return out;
}

// ---------------------------------------------------------------- doing things: asked of the host
function ask(a, data = {}) { if (!client()) return hostDo(a, data, myId()); NET().event('evq', { a, ...data }, { to: NET().hostId() }); }
function hostDo(a, data, from) {
  const q = ST.q, e = q ? qOf(q.i) : null;
  if (a === 'pick' && q && q.ph === 'get' && e) { q.ph = 'bring'; q.c = from; publish(); return; }
  if (a === 'give' && q && q.ph === 'bring' && q.c === from && e) { q.ph = 'done'; q.by = nameOf(from); q.age = 0; publish(); rewardTo(from, e.Q.reward, e.Q.title); return; }
  if (a === 'rescue' && ST.s && ST.s.ph === 'call' && ST.s.id === data.id) { if (deadNear(ST.s.x, ST.s.z, 9)) return; ST.s.ph = 'saved'; ST.s.by = nameOf(from); ST.s.age = 0; publish(); rewardTo(from, { zlux: 25 + Math.floor(Math.random() * 30), items: [pick([['bandage', 1], ['ammo9', 8], ['water', 1], ['pills', 1], ['bar', 2]])] }, 'Saved ' + ST.s.name); return; }
  if (a === 'crate' && ST.d && ST.d.id === data.id && ST.d.ph === 'down') { ST.d.ph = 'open'; ST.d.by = nameOf(from); publish(); }
}
function rewardTo(id, rw, why) { if (id === myId()) giveReward(rw, why); else NET().event('evrw', { rw, why }, { to: id }); }
function rewardAll(e) { if (!e) return; giveReward(e.Q.reward, e.Q.title); if (online()) NET().event('evrw', { rw: e.Q.reward, why: e.Q.title }); }
function giveReward(rw, why) {
  if (!rw) return;
  const got = [];
  if (rw.zlux > 0) { X.addItem('zlux', rw.zlux); got.push(`Z ${rw.zlux} Lux`); }
  else if (rw.zshow > 0) got.push(`Z ${rw.zshow} Lux (shared)`);   // [content]
  for (const [id, n] of rw.items || []) { if (!ITEMS[id]) continue; X.addItem(id, n); got.push(`${n > 1 ? n + ' × ' : ''}${ITEMS[id].name}`); }
  X.toast(`${why ? why + ': ' : ''}${got.join(', ')}`, 'good', 'coin');
  try { X.SND.pickup && X.SND.pickup('item'); } catch { }
  try { X.STATS && X.STATS.event && X.STATS.event('item', { n: got.length }); } catch { }
}
function deadNear(x, z, r) { let n = 0; for (const u of X.Z.list) if (u.active && u.alive && !u.gone && u.s && Math.hypot(u.s.pos.x - x, u.s.pos.z - z) < r) n++; return n; }

// ---------------------------------------------------------------- E: the one-button chooser (js/act/core.js)
// every place a job or a survivor might be is a spot; canUse says whether it's live right now
ACT.registerSpot({
  id: 'ev.pick', map: '*', radius: 1.5, bias: -0.1,
  where: W => resolve(W).q.filter(e => e.Q.kind !== 'clear').map(e => ({ x: e.from.x, z: e.from.z, y: 0.25, floorY: e.from.y, yaw: 0, qi: e.i })),
  label: ctx => { const e = qOf(ctx.rec.qi); return e ? 'Pick up ' + e.Q.item : 'Pick it up'; },
  sub: ctx => { const e = qOf(ctx.rec.qi); return e ? `for ${e.Q.who} · side job` : ''; },
  canUse: (G, P, ctx) => !!(ST.q && ST.q.i === ctx.rec.qi && ST.q.ph === 'get'),
  use: ctx => {
    const e = qOf(ctx.rec.qi); if (!e) return;
    ctx.face(e.from.x, e.from.z); const dur = ctx.anim('PickUp_Table') || 1.2;
    ctx.later(() => { if (VIS.prop) VIS.prop.visible = false; ctx.SND.pickup && ctx.SND.pickup('item'); ask('pick', { id: ST.q && ST.q.id }); }, Math.min(0.6, dur * 0.45));
  },
});
ACT.registerSpot({
  id: 'ev.give', map: '*', radius: 1.7, los: false, bias: -0.1,
  where: W => resolve(W).q.filter(e => e.Q.kind !== 'clear').map(e => e.Q.kind === 'fix' ? { x: e.to.use.x, z: e.to.use.z, y: 0.45, floorY: e.to.y, yaw: (e.to.yaw || 0) + Math.PI, qi: e.i } : { x: e.to.x, z: e.to.z, y: 1.2, floorY: e.to.y, yaw: 0, qi: e.i }),
  label: ctx => { const e = qOf(ctx.rec.qi); return !e ? 'Hand it over' : e.Q.kind === 'fix' ? 'Fix ' + e.Q.machineName : `Give ${e.Q.who.split(' ')[0]} ${e.Q.item}`; },
  sub: ctx => { const e = qOf(ctx.rec.qi); return e ? `side job · ${e.Q.who}` : ''; },
  canUse: (G, P, ctx) => { const q = ST.q; if (!q || q.i !== ctx.rec.qi) return false; if (q.ph === 'get') { const e = qOf(q.i); return e && e.Q.kind === 'fix' ? `It needs parts — ${e.Q.item} is at ${e.from.label || 'the marker'}` : false; } return q.ph === 'bring' && q.c === myId(); },
  use: ctx => {
    const e = qOf(ctx.rec.qi); if (!e) return;
    if (e.Q.kind === 'fix') {
      let done = false;
      ctx.face(e.to.x, e.to.z);
      ctx.pose('crouch', { at: { x: e.to.use.x, z: e.to.use.z, y: 0, yaw: Math.atan2(e.to.x - e.to.use.x, e.to.z - e.to.use.z), floorY: e.to.y }, onLeave: () => { if (!done) ctx.toast('Stopped fixing it', 'grey'); done = true; } });
      ctx.toast(`Fixing ${e.Q.machineName}…`, 'grey', 'crowbar'); ctx.think('Old plug out... new one in... prime the fuel line...', 3.5);
      for (let i = 0; i < 4; i++) ctx.later(() => { if (!done) ctx.SND.mech && ctx.SND.mech(i % 2 ? 'switch' : 'bolt', V(e.to.x, e.to.y + 0.4, e.to.z)); }, 0.6 + i * 0.9);
      ctx.later(() => { if (done) return; done = true; ctx.leave(); ctx.sound('act/j_gen', V(e.to.x, e.to.y + 0.5, e.to.z), { gain: 0.9, ref: 4 }); ctx.noise(V(e.to.x, 0, e.to.z), 22); ask('give', { id: ST.q && ST.q.id }); }, 4.2);
    } else {
      ctx.face(e.to.stand.x, e.to.stand.z); ctx.anim('Interact', { up: true });
      ctx.later(() => ask('give', { id: ST.q && ST.q.id }), 0.5);
    }
  },
});
ACT.registerSpot({
  id: 'ev.surv', map: '*', radius: 3.6, los: false, bias: -0.2,
  where: W => resolve(W).cars.map(k => ({ x: k.x, z: k.z, y: 1.0, floorY: k.gy + 0.7, yaw: 0, car: k })),   /* (floorY halfway up: usable from the road AND from up on the roof beside them) */
  label: () => ST.s ? `Help ${ST.s.name} down` : 'Help them down',
  sub: () => 'survivor on the car roof',
  canUse: (G, P, ctx) => { const s = ST.s; if (!s || s.ph !== 'call' || Math.hypot(s.x - ctx.rec.x, s.z - ctx.rec.z) > 0.5) return false; const n = deadNear(s.x, s.z, 9); return n ? `Clear the dead round the car first (${n} left)` : true; },
  use: ctx => { const s = ST.s; if (!s) return; ctx.face(s.x, s.z); ctx.anim('Interact', { up: true }); ask('rescue', { id: s.id }); },
});

// ---------------------------------------------------------------- [content] WEATHER EVENTS: blood moon, fog, snow, power cuts
const WX_KEY = 'za_wx_pick', WX_OK = ['random', 'clear', 'rain', 'snow'];
const smooth01 = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const WXS = { fog: 0, blood: 0, snow: 0, cover: 0, bmFast: false, cold: 0, coldSaid: 0, warmSaid: true, fogSaid: -1, breathT: 0, flkT: 0, out: null, lastBF: 0, poCD: 0, prints: null, pi: 0, last: new Map(), side: new Map() };
function wxPick() {
  let w = 'random';
  if (online()) { try { w = NET().optOf('weather') || 'random'; } catch { } }
  else { try { const q = new URLSearchParams(location.search).get('wx'); w = q || localStorage.getItem(WX_KEY) || 'random'; } catch { } }
  if (!WX_OK.includes(w)) w = 'random';
  if (w === 'snow' && mapId() !== 'maple') w = 'random';   // (snow is Maple's: the other maps' ground isn't made for it)
  return w;
}
const ext = () => { const R = X.scene && X.scene.userData.weather; return R && R.ext; };
const bmOn = () => !!(ST.bm && ST.bm.ph === 'on');
// the host / single player: roll the fog, the blood moon, the waves, the power cuts
function wxHost(dt, pos) {
  const G = X.G, hr = G.hour, W = X.world, map = mapId();
  // fog: rolled at 3 a.m. for the morning (none in the desert's dry air or on the picked-clear runs)
  if ((!ST.fg || ST.fg.day !== G.day) && hr >= 2.5 && hr < 5) { ST.fg = { day: G.day, on: G.day >= 2 && map !== 'desert' && ST.wx !== 'clear' && Math.random() < 0.33 }; publish(); }
  // the blood moon: rolled at dusk, warned straight away, up at 20:30, over at dawn
  const bm = ST.bm;
  if ((!bm || (bm.day !== G.day && bm.ph !== 'on')) && hr >= 17 && hr < 20.4 && G.day >= 2) { ST.bm = { day: G.day, ph: Math.random() < 0.25 ? 'warn' : 'no' }; publish(); }
  else if (bm && bm.ph === 'warn' && bm.day === G.day && hr >= 20.5) { bm.ph = 'on'; T.bmW = rnd(25, 40); publish(); }
  else if (bm && bm.ph === 'on' && G.day > bm.day && hr >= 6 && hr < 12) { bm.ph = 'over'; publish(); bmReward(); }
  // ...and while it's up, more of them keep coming out of the dark at everybody
  if (bmOn()) { T.bmW = (T.bmW ?? 30) - dt; if (T.bmW <= 0) { T.bmW = rnd(45, 70); const a = Math.random() * 6.283; for (const p of pos.slice(0, 4)) spawnZ(p.x + Math.cos(a) * 40, p.z + Math.sin(a) * 40, mob() ? 2 : 3, { r0: 0, r1: 12, state: 'investigate', hidden: true, goal: p, run: 0.45 }); } }
  // the fog: now and then one walks out of it at you (close: that's all you can see)
  if (WXS.fog > 0.6) { T.fgZ = (T.fgZ ?? 12) - dt; if (T.fgZ <= 0) { T.fgZ = rnd(16, 28); const p = pick(pos); spawnZ(p.x, p.z, Math.random() < 0.5 ? 1 : 2, { r0: 19, r1: 26, state: 'investigate', hidden: false, goal: p, run: 0.08 }); } }
  else T.fgZ = rnd(6, 12);
  // a power cut: flicker, dark for a minute or two, flicker back
  const po = ST.po;
  if (po) {
    po.t = (po.t || 0) + dt;
    if (po.ph === 'flick' && po.t > 2.2) { po.ph = 'out'; po.t = 0; publish(); }
    else if (po.ph === 'out' && po.t > po.len) { po.ph = 'back'; po.t = 0; publish(); }
    else if (po.ph === 'back' && po.t > 1.8) { ST.po = null; publish(); }
  }
}
function bmReward() {
  const G = X.G, rw = { zlux: 200 + Math.min(4, Math.max(0, G.day - 3)) * 25, items: [pick([['medkit', 1], ['antibiotics', 1]]), pick([['ammo9', 20], ['shells', 10], ['rifleAmmo', 10]])] }, why = 'Survived the blood moon';
  // (shared zLux online: mp.js passes whatever one of us earns on to the rest, so the purse is paid once, by the host)
  const shared = online() && NET().optOf('loot') !== 'individual', P = X.P();
  if (P && P.alive) giveReward(rw, why); else if (shared) X.addItem('zlux', rw.zlux);
  if (online()) NET().event('evrw', { rw: shared ? { zlux: 0, zshow: rw.zlux, items: rw.items } : rw, why, alive: 1 });
}
// lightning: the host may take the grid down (any bolt in heavy rain, a cooldown between)
function boltWatch() {
  const G = X.G, bf = G.boltFlash || 0;
  if (bf > WXS.lastBF + 0.1 && !client() && playing() && !ST.po && (X.world.rain || 0) > 0.6 && G.t > WXS.poCD && Math.random() < 0.4) {
    ST.po = { id: nextId++, ph: 'flick', t: 0, len: rnd(50, 110) }; WXS.poCD = G.t + 150; publish();
  }
  WXS.lastBF = bf;
}
// the grid (everybody): street lamps and the houses' lights
function power(dt) {
  const W = X.world, po = ST.po;
  if (!po) { if (WXS.out) { for (const L of WXS.out.lamps) if (L.broken === true && L._poOff) { L.broken = false; L._poOff = false; } W.powerOn = WXS.out.pw; WXS.out = null; } return; }
  if (!WXS.out) WXS.out = { lamps: (W.lamps || []).filter(L => !L.broken), pw: W.powerOn };
  let on = 0;
  if (po.ph !== 'out') { WXS.flkT -= dt; if (WXS.flkT <= 0) { WXS.flkT = rnd(0.05, 0.22); WXS.flkOn = !WXS.flkOn; } on = WXS.flkOn ? 1 : 0; }
  for (const L of WXS.out.lamps) { L.broken = !on; L._poOff = !on; }
  W.powerOn = on ? WXS.out.pw : 0;
}
function sparksAtLamp() {
  const P = X.P(), W = X.world; if (!P) return;
  let best = null, bd = 60;
  for (const L of (WXS.out ? WXS.out.lamps : W.lamps) || []) { const d = Math.hypot(L.x - P.s.pos.x, L.z - P.s.pos.z); if (d < bd) { bd = d; best = L; } }
  if (!best) return;
  const p = V(best.x, best.y, best.z);
  try { X.fx.sparks && X.fx.sparks(p, 24); X.later(() => X.fx.sparks && X.fx.sparks(p, 10), 0.35); } catch { }
  try { X.SND.zap && X.SND.zap(p); X.SND.mech && X.SND.mech('switch', p); } catch { }
}
// can you get warm here? indoors, in a car, by a fire / burning barrel / grill, carrying or beside a lit lantern
function warmHere(P) {
  const G = X.G, W = X.world, p = P.s.pos;
  if (G.inside || (G.insideK || 0) > 0.5) return true;
  try { if (window.ZA && ZA.DRIVE && ZA.DRIVE.active()) return true; } catch { }
  for (const h of W.hazards || []) if (!h.off && h.kind === 'fire' && (h.x - p.x) ** 2 + (h.z - p.z) ** 2 < 42) return true;
  for (const e of W.emitters || []) if (!e.off && (e.pool || e.grill || e.kind === 'fire') && (e.x - p.x) ** 2 + (e.z - p.z) ** 2 < 30) return true;
  try { if (LANTERN.carrying()) return true; for (const L of LANTERN.lanterns) if (L.on && (L.x - p.x) ** 2 + (L.z - p.z) ** 2 < 12) return true; } catch { }
  return false;
}
// footprints in the snow: one instanced draw of flat prints, a ring of the newest (you and your friends)
function printTex() {
  return canvasTex(32, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const grd = (x, y, r) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(255,255,255,0.95)'); q.addColorStop(0.7, 'rgba(255,255,255,0.6)'); q.addColorStop(1, 'rgba(255,255,255,0)'); return q; };
    g.fillStyle = grd(16, 20, 15); g.beginPath(); g.ellipse(16, 20, 11, 17, 0, 0, 6.283); g.fill();   // the sole
    g.fillStyle = grd(16, 50, 11); g.beginPath(); g.ellipse(16, 50, 9, 11, 0, 0, 6.283); g.fill();   // the heel
    g.globalCompositeOperation = 'destination-out'; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2;
    for (let y = 8; y < 36; y += 5) { g.beginPath(); g.moveTo(8, y); g.lineTo(24, y); g.stroke(); }   // the tread
  });
}
function prints() {
  if (WXS.prints) return WXS.prints;
  const N = mob() ? 40 : 70, m = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: printTex(), transparent: true, depthWrite: false, color: 0x8a96aa, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), N);
  const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < N; i++) m.setMatrixAt(i, z);
  m.frustumCulled = false; m.renderOrder = 2; m.name = 'snowPrints'; m.visible = false; X.scene.add(m);
  return (WXS.prints = m);
}
const pM = new THREE.Matrix4(), pQ = new THREE.Quaternion(), pP = V(), pS = V(1, 1, 1), pY = V(0, 1, 0);
function stepPrints(walkers) {
  const m = prints(), W = X.world; let dirty = false;
  for (const [id, s, inside] of walkers) {
    const p = s.pos, l = WXS.last.get(id);
    if (!l) { WXS.last.set(id, { x: p.x, z: p.z }); continue; }
    const dx = p.x - l.x, dz = p.z - l.z, d = Math.hypot(dx, dz);
    if (d > 4) { l.x = p.x; l.z = p.z; continue; }   // (a teleport, a car ride: no trail across town)
    if (d < 0.62) continue;
    l.x = p.x; l.z = p.z;
    if (inside || (p.y || 0) > gyAt(W, p.x, p.z) + 0.35) continue;   // (indoors, up on a roof / a car: no print on the lawn below)
    const side = WXS.side.get(id) ? 1 : -1; WXS.side.set(id, !WXS.side.get(id));
    const yaw = Math.atan2(dx, dz), ox = Math.cos(yaw) * 0.1 * side, oz = -Math.sin(yaw) * 0.1 * side;
    pP.set(p.x + ox, gyAt(W, p.x, p.z) + 0.02, p.z + oz); pQ.setFromAxisAngle(pY, yaw);
    m.setMatrixAt(WXS.pi, pM.compose(pP, pQ, pS)); WXS.pi = (WXS.pi + 1) % m.count; dirty = true;
  }
  if (dirty) m.instanceMatrix.needsUpdate = true;
}
// every frame, everybody: the weather picked, the looks (R.ext), the dead's senses, the cold, breath, prints, the grid
function wxLocal(dt) {
  const G = X.G, W = X.world, E = ext(), live = G.state !== 'title' && !!G.phase;
  if (!client() && live && ST.wx == null) { ST.wx = wxPick(); publish(); if (ST.wx === 'snow') { W.rain = 0; G.rainTarget = 0; } }
  // the pick holds the rain where it was asked to be (the host's rain rides to everybody: net.js)
  if (!client() && live && G.state !== 'pause') {
    if (ST.wx === 'clear' || ST.wx === 'snow') { G.rainTarget = 0; G.wxT = 1e9; if (ST.wx === 'snow') W.rain = Math.min(W.rain || 0, 0.01); }
    else if (ST.wx === 'rain' && (G.rainTarget || 0) < 0.6) { G.rainTarget = 0.6 + Math.random() * 0.4; G.wxT = Math.min(G.wxT ?? 120, 120); }
  }
  boltWatch();
  const hr = G.hour ?? 12, k = Math.min(1, dt * 0.25);
  // fog: in over the early hours, burned off by mid-morning
  const fg = ST.fg, fgT = live && fg && fg.on && (fg.force || (fg.day === G.day && hr < 12)) ? (fg.force ? 1 : smooth01(3.8, 5.2, hr) * (1 - smooth01(9.2, 10.6, hr))) : 0;
  WXS.fog += (fgT - WXS.fog) * Math.min(1, dt * 0.12);
  if (WXS.fog < 0.002 && fgT === 0) WXS.fog = 0;
  // the blood moon
  const bT = live && bmOn() ? 1 : 0; WXS.blood += (bT - WXS.blood) * Math.min(1, dt * 0.2); if (WXS.blood < 0.002 && !bT) WXS.blood = 0;
  // snow: heavier and lighter by the hour (the same everywhere: it follows the shared clock), always lying
  const snowing = live && ST.wx === 'snow';
  const sT = snowing ? clamp(0.55 + 0.45 * Math.sin(hr * 1.1 + (G.day || 1) * 2.3), 0.2, 1) : 0;
  WXS.snow = snowing && WXS.cover === 0 ? sT : WXS.snow + (sT - WXS.snow) * k; WXS.cover = snowing ? 1 : 0;
  if (E) { E.fog = WXS.fog; E.blood = WXS.blood; E.snow = WXS.snow; E.cover = WXS.cover; }
  // the dead: further sight under the blood moon, much less in fog (and a little in falling snow); more of them about
  C.zSight = (1 + 0.6 * WXS.blood) * (1 - 0.55 * WXS.fog) * (1 - 0.15 * WXS.snow);
  C.zCount = 1 + (bmOn() ? 0.6 : 0) + 0.1 * WXS.fog;
  if (bmOn() !== WXS.bmFast && !client()) {   // faster: new ones (DIFF) and the ones already up
    WXS.bmFast = bmOn(); const sp = WXS.bmFast ? 1.3 : 1 / 1.3, rn = WXS.bmFast ? 1.15 : 1 / 1.15;
    ZD.cur.speed *= sp; ZD.cur.run *= rn;
    for (const u of X.Z.list) { if (!u.active || !u.alive || u.remote) continue; if (WXS.bmFast) { u.walkSpeed *= sp; u.runSpeed *= rn; u._bmz = u.z; } else if (u._bmz && u._bmz === u.z) { u.walkSpeed *= sp; u.runSpeed *= rn; u._bmz = null; } }
  }
  try { if (X.SND.AIR) X.SND.AIR.fog = WXS.fog; } catch { }
  if (live && G.phase === 'outbreak' && WXS.fog > 0.5 && WXS.fogSaid !== G.day) { WXS.fogSaid = G.day; X.think('Fog. I can\'t see thirty feet... and I can\'t hear them coming, either.', 4); X.toast('Thick fog — the dead can walk right up on you', 'warn', 'zombie'); }
  power(dt);
  // ---- you: the cold, your breath, your footprints
  const P = X.P(), play = live && ['play', 'bag', 'note', 'phone'].includes(G.state);
  if (!P || !P.alive || !play) return;
  const outside = !(G.inside || (G.insideK || 0) > 0.5);
  if (snowing) {
    const warm = warmHere(P);
    WXS.cold = clamp(WXS.cold + (warm ? -dt / 18 : dt * (C.coldK ?? 1) / (G.phase === 'outbreak' ? 80 : 160)), 0, 1);   /* [content] C.coldK: your clothes (wardrobe.js) */
    if (WXS.cold > 0.6 && G.state === 'play' && P.hp > 20) { P.hp = Math.max(20, P.hp - dt * (WXS.cold - 0.4)); G.hurtFlash = Math.max(G.hurtFlash || 0, 0.06); }
    if (WXS.cold > 0.62 && G.t > WXS.coldSaid) { WXS.coldSaid = G.t + 75; WXS.warmSaid = false; X.think(pick(['I can\'t feel my fingers. I need to get inside, or find a fire.', 'Freezing... I have to warm up somewhere.', 'This cold is going to kill me before they do.']), 4); X.toast('You\'re freezing — get indoors, in a car, or by a fire or lantern', 'warn', 'flame'); }
    if (warm && WXS.cold < 0.15 && !WXS.warmSaid) { WXS.warmSaid = true; X.toast('Warmed up', 'good', 'flame'); }
    const ps = prints(); ps.visible = true; ps.material.color.setRGB(0.5, 0.56, 0.68).multiplyScalar(0.25 + 0.75 * Math.min(1, W.daylight ?? 1));
    let driving = false; try { driving = !!(window.ZA && ZA.DRIVE && ZA.DRIVE.active()); } catch { }
    const walkers = [['me', P.s, !outside || driving]];
    if (online()) for (const u of NET().proxies ? NET().proxies() : []) if (u && u.s && u.alive !== false && u.s.visible) walkers.push([u.netId ?? u.id ?? u, u.s, !!W.houseAt && !!W.houseAt(u.s.pos.x, u.s.pos.z)]);
    try { stepPrints(walkers); } catch (e) { if (!wxLocal.err) { wxLocal.err = true; console.warn('[events] prints', e); } }
  } else { WXS.cold = Math.max(0, WXS.cold - dt / 10); if (WXS.prints) WXS.prints.visible = false; }
  // breath: a white puff every few seconds outdoors in the cold (snow, a fog morning), quicker when you're running
  if ((snowing || WXS.fog > 0.3) && outside && X.fx && X.fx.dust) {
    WXS.breathT -= dt * (P.s.speed > 3 ? 2 : 1);
    if (WXS.breathT <= 0) {
      WXS.breathT = rnd(2.4, 3.4);
      const puff = s => { const y = s.yaw ?? 0, sc = s.root ? s.root.scale.y : 1; X.fx.dust(V(s.pos.x + Math.sin(y) * 0.24, s.pos.y + 1.6 * sc, s.pos.z + Math.cos(y) * 0.24), mob() ? 1 : 2, [0.88, 0.9, 0.94], 0.3); };
      puff(P.s);
      if (online()) for (const u of NET().proxies ? NET().proxies() : []) if (u && u.s && u.s.visible && u.s.pos.distanceToSquared(P.s.pos) < 400) puff(u.s);
    }
  }
}
// the phone: an emergency alert banner (any map where you have one)
function phoneAlert(title, text) {
  try {
    if (X.G.role === 'inmate') return;
    let el = document.getElementById('evAlert');
    if (!el) { el = document.createElement('div'); el.id = 'evAlert'; el.onclick = () => el.classList.remove('on'); document.body.appendChild(el); }
    el.innerHTML = `<div class="ah"><span class="ai">⚠️</span><b>Emergency Alert</b><small>now</small></div><div class="at">${esc(title)}</div><div class="ab">${esc(text)}</div>`;
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    clearTimeout(phoneAlert.t); phoneAlert.t = setTimeout(() => el.classList.remove('on'), 8000);
    X.SND.phoneBuzz && X.SND.phoneBuzz();
  } catch (e) { console.warn('[events] alert', e); }
}
// the set-up screen: WEATHER (Random / Clear / Rain / Snow on Maple)
function injectWxPick() {
  try {
    const opts = document.querySelector('#who .opts'); if (!opts || document.getElementById('oWx')) return;
    const maple = mapId() === 'maple';
    const lab = document.createElement('label'); lab.className = 'opt';
    lab.innerHTML = `<span>Weather<small>${maple ? 'snow: it\'s freezing out — warm up indoors or by a fire' : 'rain brings thunderstorms and power cuts'}</small></span><select id="oWx"><option value="random">Random</option><option value="clear">Clear</option><option value="rain">Rain</option>${maple ? '<option value="snow">Snow</option>' : ''}</select>`;
    const view = document.getElementById('oView'), after = view && view.closest('label');
    opts.insertBefore(lab, after ? after.nextSibling : null);
    const sel = lab.querySelector('select');
    let v = 'random'; try { v = localStorage.getItem(WX_KEY) || 'random'; } catch { }
    sel.value = [...sel.options].some(o => o.value === v) ? v : 'random';
    sel.onchange = sel.oninput = () => { try { localStorage.setItem(WX_KEY, sel.value); } catch { } };
  } catch (e) { console.warn('[events] wx pick', e); }
}
function wxReset() {
  const E = ext(); if (E) { E.fog = E.blood = E.snow = E.cover = 0; }
  WXS.fog = WXS.blood = WXS.snow = WXS.cover = WXS.cold = 0; WXS.fogSaid = -1; WXS.coldSaid = 0; WXS.warmSaid = true;
  WXS.bmFast = false;   // (newGame already put DIFF back)
  if (WXS.out && X.world) { for (const L of WXS.out.lamps) if (L._poOff) { L.broken = false; L._poOff = false; } X.world.powerOn = WXS.out.pw; WXS.out = null; }
  C.zSight = 1; C.zCount = 1; try { if (X.SND.AIR) X.SND.AIR.fog = 0; } catch { }
  if (WXS.prints) { const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < WXS.prints.count; i++) WXS.prints.setMatrixAt(i, z); WXS.prints.instanceMatrix.needsUpdate = true; WXS.prints.visible = false; }
  WXS.last.clear(); WXS.pi = 0;
}

// ---------------------------------------------------------------- what everybody's told when the state changes
let prevJ = { d: null, s: null, q: null, h: null, bm: null, po: null };
function radio(who, line) { snd('act/j_static', null, { gain: 0.35 }); snd('r/v_radio', null, { n: 13, gain: 0.5, delay: 0.35 }); X.think(`*radio* ${who}: "${line}"`, 6, true); }
function react() {
  const P = X.P(), d = ST.d, s = ST.s, q = ST.q, h = ST.h, pd = (x, z) => P ? Math.round(Math.hypot(P.s.pos.x - x, P.s.pos.z - z)) : 0;
  const was = prevJ;
  if (d && (!was.d || was.d.id !== d.id)) { X.toast('Supply plane inbound — watch the sky', 'good', 'box'); X.think('A plane? They\'re dropping supplies!', 3); }
  if (d && was.d && was.d.id === d.id && was.d.ph !== d.ph) {
    if (d.ph === 'fall') X.toast('Crate away — parachute open', '', 'box');
    if (d.ph === 'down') X.toast(`Crate down · ${pd(d.x, d.z)} m · the dead heard it too`, 'warn', 'box');
    if (d.ph === 'open' && d.by && online() && !(VIS.cont && VIS.cont.mine)) X.toast(`${d.by} emptied the supply crate`, 'grey', 'box');
  }
  if (s && (!was.s || was.s.id !== s.id)) { X.toast(`${s.name} is screaming for help · ${pd(s.x, s.z)} m`, 'warn', 'person'); X.think('Somebody\'s screaming. On top of a car — they\'re trapped.', 3); }
  if (s && was.s && was.s.id === s.id && was.s.ph !== s.ph) {
    if (s.ph === 'saved') X.toast(`${online() && s.by !== nameOf(myId()) ? s.by : 'You'} got ${s.name} down safe`, 'good', 'person');
    if (s.ph === 'lost') X.toast(`${s.name} stopped screaming…`, 'bad', 'person');
  }
  if (q && (!was.q || was.q.id !== q.id)) { const e = qOf(q.i); if (e) { radio(e.Q.who, e.Q.radio); X.toast(`New side job: ${e.Q.title}`, 'good', 'target'); } }
  if (q && was.q && was.q.id === q.id && was.q.ph !== q.ph) {
    const e = qOf(q.i);
    if (e && q.ph === 'bring') X.toast(q.c === myId() ? `Got ${e.Q.item}` : `${nameOf(q.c)} has ${e.Q.item}`, 'good', e.Q.kind === 'fix' ? 'crowbar' : 'medkit');
    if (e && q.ph === 'fight') X.toast(`${q.n} of them at ${e.at.label || 'the spot'}`, 'warn', 'zombie');
    if (e && q.ph === 'done') { const sv = saved(); if (!sv.done.includes(e.Q.id)) sv.done.push(e.Q.id); radio(e.Q.who, e.Q.thanks); X.toast(`Side job done: ${e.Q.title}`, 'good', 'check'); }
  }
  if (h && (!was.h || was.h.day !== h.day || was.h.ph !== h.ph)) {
    if (h.ph === 'warn') { X.bigText && X.bigText('HORDE TONIGHT', 'A BIG HERD IS COMING INTO TOWN AT 22:00 · GET INSIDE', 4.5); radio('Emergency broadcast', '...a large group of infected is moving through the area after dark. Stay indoors. Lock your doors. Do not go outside...'); X.toast('Horde at 22:00 — get inside', 'warn', 'horde'); }
    if (h.ph === 'come') { X.toast('The horde is here — hide or hold your ground', 'bad', 'horde'); X.think('Listen... that\'s hundreds of feet.', 3); }
    if (h.ph === 'over' && was.h && was.h.ph === 'come') X.toast('The horde\'s passed. For now.', 'grey', 'horde');
  }
  // [content] the blood moon, the power
  const bm = ST.bm, wb = was.bm, po = ST.po, wp = was.po;
  if (bm && (!wb || wb.day !== bm.day || wb.ph !== bm.ph)) {
    if (bm.ph === 'warn') {
      radio('Emergency broadcast', '...a total lunar eclipse tonight. The moon will rise RED. Reports say the infected are driven wild by it — faster, more of them, hunting by its light. Stay inside until dawn...');
      phoneAlert('BLOOD MOON TONIGHT', 'Eclipse from 20:30. The infected become faster and more numerous. Shelter in place until 06:00. Survive until dawn.');
      X.toast('Blood moon tonight — survive until dawn for a big zLux reward', 'warn', 'moon');
    }
    if (bm.ph === 'on') { X.bigText && X.bigText('BLOOD MOON', 'they\'re faster · there are more of them · they see further · survive until dawn', 5); try { X.SND.sting && X.SND.sting('night'); } catch { } X.later(() => X.think('The moon... it\'s red. Something\'s wrong with them tonight.', 4), 1.5); }
    if (bm.ph === 'over' && wb && wb.ph === 'on') { X.bigText && X.bigText('DAWN', 'the blood moon has set', 3.5); }
  }
  if (po && (!wp || wp.id !== po.id || wp.ph !== po.ph)) {
    if (po.ph === 'flick' && (!wp || wp.id !== po.id)) X.later(sparksAtLamp, 0.3);
    if (po.ph === 'out') { X.toast('Lightning took out the power — the streetlights are dead', 'warn', 'torch'); if (X.world.night > 0.4) X.think('Power\'s gone. Pitch black out there.', 3); }
  }
  if (!po && wp && wp.ph === 'back') X.toast('The power\'s back on', 'grey', 'torch');
  prevJ = JSON.parse(JSON.stringify({ d, s, q, h, bm, po }));
}

// ---------------------------------------------------------------- HUD: objectives, the compass, the marker over things
function targets() {
  const out = [], q = ST.q, e = q ? qOf(q.i) : null;
  if (ST.d && ST.d.ph !== 'open') out.push({ x: ST.d.x, z: ST.d.z, y: (VIS.drop && VIS.drop.gy || 0) + 1.6, label: 'SUPPLY DROP', ic: 'box', cls: 'drop' });
  if (ST.s && ST.s.ph === 'call') { const k = carAt(ST.s.x, ST.s.z); out.push({ x: ST.s.x, z: ST.s.z, y: (k ? roofY(k) : 1.5) + 2.2, label: 'HELP ' + String(ST.s.name).toUpperCase(), ic: 'person', cls: 'surv' }); }
  if (e) {
    let p = null;
    if (e.Q.kind === 'clear') p = q.ph !== 'done' ? e.at : null;
    else if (q.ph === 'get') p = e.from;
    else if (q.ph === 'bring' && q.c === myId()) p = e.Q.kind === 'fix' ? e.to : (e.to.stand ? { ...e.to, x: e.to.stand.x, z: e.to.stand.z } : e.to);
    if (p) out.push({ x: p.x, z: p.z, y: (p.y || 0) + 1.4, label: e.Q.title, ic: 'target', cls: 'job' });
  }
  return out;
}
export function objHTML() {
  if (!X || !X.G || X.G.phase !== 'outbreak') return '';
  let o = '';
  const P = X.P(), dist = (x, z) => P ? Math.round(Math.hypot(P.s.pos.x - x, P.s.pos.z - z)) + ' m' : '';
  const q = ST.q, e = q ? qOf(q.i) : null;
  if (e && q.ph !== 'done') {
    const what = e.Q.kind === 'clear' ? (q.ph === 'fight' ? `Put down the dead at <b>${esc(e.at.label)}</b> <small>${q.n} left</small>` : `Clear the dead at <b>${esc(e.at.label)}</b>`)
      : q.ph === 'get' ? `Get ${esc(e.Q.item)} from <b>${esc(e.from.label)}</b>`
      : q.c === myId() ? (e.Q.kind === 'fix' ? `Fix <b>${esc(e.Q.machineName)}</b> at ${esc(e.to.label)}` : `Bring it to <b>${esc(e.to.label)}</b>`)
      : `${esc(nameOf(q.c))} has ${esc(e.Q.item)}`;
    o += `<div class="o side">${icon('note')}<span><small>SIDE JOB · ${esc(e.Q.title)}</small><br>${what}</span></div>`;
  }
  if (ST.d && ST.d.ph !== 'open') o += `<div class="o side">${icon('box')}<span>${ST.d.ph === 'down' ? 'Supply crate on the ground' : 'Supply drop incoming'} · ${dist(ST.d.x, ST.d.z)}</span></div>`;
  if (ST.s && ST.s.ph === 'call') o += `<div class="o side">${icon('person')}<span>${esc(ST.s.name)} needs help · ${dist(ST.s.x, ST.s.z)}</span></div>`;
  if (ST.h && ST.h.day === X.G.day && ST.h.ph === 'warn') o += `<div class="dl hot">${icon('horde')}HORDE AT 22:00</div>`;
  else if (ST.h && ST.h.ph === 'come') o += `<div class="dl hot">${icon('horde')}THE HORDE IS HERE</div>`;
  if (ST.bm && ST.bm.ph === 'warn' && ST.bm.day === X.G.day) o += `<div class="dl hot evbm">${icon('moon')}BLOOD MOON TONIGHT</div>`;   // [content]
  else if (bmOn()) o += `<div class="dl hot evbm">${icon('moon')}BLOOD MOON · SURVIVE TILL DAWN</div>`;
  if (ST.po && ST.po.ph === 'out') o += `<div class="dl">${icon('torch')}POWER OUT</div>`;
  if (WXS.cold > 0.6) o += `<div class="dl hot evcold">${icon('flame')}FREEZING · GET WARM</div>`;
  return o;
}
export function compassHTML(pos, camYaw, cw = 360) {
  if (!X || !X.G || X.G.phase !== 'outbreak' || !pos) return '';
  let h = ''; const hw = cw / 2;
  for (const t of targets()) {
    const a = Math.atan2(t.x - pos.x, t.z - pos.z), rel = wrapPi(a - camYaw), d = Math.hypot(t.x - pos.x, t.z - pos.z);
    if (Math.abs(rel) < 1.4) h += `<span class="m evm ${t.cls}" style="left:${clamp(hw - rel / 1.4 * hw, Math.max(60, cw * 0.25), Math.min(cw - 60, cw * 0.75))}px;white-space:nowrap">◆ ${d.toFixed(0)}m</span>`;
  }
  return h;
}
// a marker floating over each target in the 3D view (GTA-style): icon, name, distance
const pv = V();
function markers() {
  const G = X.G, show = G.state === 'play' && G.phase === 'outbreak', T2 = show ? targets() : [], P = X.P();
  while (markEls.length < T2.length) { const el = document.createElement('div'); el.className = 'evMark'; document.body.appendChild(el); markEls.push(el); }
  markEls.forEach((el, i) => {
    const t = T2[i]; if (!t || !P) { el.style.display = 'none'; return; }
    pv.set(t.x, t.y, t.z).project(X.camera);
    const d = Math.hypot(P.s.pos.x - t.x, P.s.pos.z - t.z);
    if (pv.z > 1 || Math.abs(pv.x) > 1.05 || Math.abs(pv.y) > 1.05 || d < 2.5) { el.style.display = 'none'; return; }
    el.style.display = ''; el.className = 'evMark ' + t.cls;
    const k = `${t.ic}|${t.label}|${Math.round(d)}`;
    if (el._k !== k) { el._k = k; el.innerHTML = `${icon(t.ic)}<b>${esc(t.label)}</b><span>${Math.round(d)} m</span>`; }
    el.style.transform = `translate(${((pv.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - pv.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%, -100%)`;
    el.style.opacity = String(clamp(1.2 - d / 260, 0.55, 1));
  });
}
function injectCSS() {
  if (document.getElementById('evCSS')) return;
  const s = document.createElement('style'); s.id = 'evCSS'; s.textContent = `
  .evMark { position: fixed; left: 0; top: 0; z-index: 6; pointer-events: none; display: flex; flex-direction: column; align-items: center; gap: 1px; font-family: 'Oswald', sans-serif; letter-spacing: .08em; color: #fff; text-shadow: 0 1px 3px rgba(0,0,0,.9); will-change: transform; }
  .evMark .ic { width: 22px; height: 22px; padding: 4px; border-radius: 50%; background: rgba(20,18,14,.55); border: 2px solid currentColor; box-sizing: content-box; }
  .evMark b { font-size: 11px; font-weight: 700; white-space: nowrap; } .evMark span { font-size: 10px; opacity: .85; }
  .evMark.drop { color: #ff8a5c; } .evMark.surv { color: #ff5a5a; } .evMark.job { color: #ffd27a; }
  .evMark::after { content: ''; width: 0; height: 0; border: 6px solid transparent; border-top-color: currentColor; margin-top: 1px; }
  html.touch .evMark .ic { width: 16px; height: 16px; padding: 3px; } html.touch .evMark b { font-size: 9px; } html.touch .evMark span { font-size: 9px; }
  #evAlert { position: fixed; top: 10px; left: 50%; z-index: 40; width: min(380px, calc(100vw - 32px)); box-sizing: border-box; transform: translate(-50%, -140%); transition: transform .45s cubic-bezier(.2,.9,.3,1.2); padding: 10px 14px 12px; border-radius: 16px; background: rgba(245,245,247,.94); color: #111; font-family: -apple-system, 'Helvetica Neue', sans-serif; box-shadow: 0 8px 30px rgba(0,0,0,.45); pointer-events: auto; cursor: pointer; }
  #evAlert.on { transform: translate(-50%, 0); }
  #evAlert .ah { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #555; } #evAlert .ah b { color: #111; letter-spacing: .02em; } #evAlert .ah small { margin-left: auto; }
  #evAlert .at { font-weight: 800; font-size: 15px; margin-top: 4px; color: #b3120c; } #evAlert .ab { font-size: 13px; line-height: 1.35; margin-top: 2px; }
  .dl.evbm { color: #ff4a3a !important; text-shadow: 0 0 8px rgba(255,40,20,.6); } .dl.evcold { color: #a8d8ff !important; }
  #compass span.m.evm.drop { color: #ff8a5c !important; } #compass span.m.evm.surv { color: #ff6a6a !important; } #compass span.m.evm.job { color: #ffe9a8 !important; }
  `;
  document.head.appendChild(s);
}

// ---------------------------------------------------------------- start-up, a new run, the frame
export function init(ctx) {
  X = ctx;
  injectCSS();
  try {
    VIS.flareL = new THREE.PointLight(0xff3a20, 0, 10, 1.8); X.world.addLight(VIS.flareL);
    VIS.workL = new THREE.PointLight(0xfff0d0, 0, 12, 1.6); X.world.addLight(VIS.workL);
  } catch (e) { console.warn('[events] lights', e); }
  try {
    const N = X.MP.NETMOD;
    N.on('event', m => {
      const d = m && m.d; if (!d || d.k !== 'ev' || !d.data) return;
      if (d.type === 'evq' && online() && !client()) hostDo(d.data.a, d.data, m.from);
      else if (d.type === 'evrw' && online()) { if (d.data.alive && !(X.P() && X.P().alive)) return; giveReward(d.data.rw, d.data.why); }   // [content] alive: the blood moon's reward is for the ones still standing
    });
  } catch (e) { console.warn('[events] net', e); }
  try { for (const [r, f] of [['surv', true], ['surv', false], ['contact', true], ['contact', false]]) actor(r, f, 'x'); } catch (e) { console.warn('[events] people', e); }   /* (built while loading: no hitch later) */
  try { window.ZA_EV = { get ST() { return ST; }, get PL() { return PL; }, VIS, T, ACTORS, startDrop: () => { ST.d = null; T.dropT = 0; }, startSurv: () => { ST.s = null; T.survT = 0; }, startQuest: () => { ST.q = null; T.qT = 0; }, hostDo, land, ask, targets,
    get WXS() { return WXS; }, blood: () => { ST.bm = { day: X.G.day, ph: 'on' }; publish(); }, dawn: () => { if (ST.bm) { ST.bm.ph = 'over'; publish(); bmReward(); } }, fog: (on = true) => { ST.fg = { day: X.G.day, on, force: on }; publish(); }, outage: () => { ST.po = { id: nextId++, ph: 'flick', t: 0, len: 60 }; publish(); }, setWx: w => { ST.wx = w; publish(); } }; } catch { }   // [content] test hooks
  injectWxPick();   // [content]
}
function newRun() {
  const W = X.world;
  endDrop(); for (const k in ACTORS) hideActor(ACTORS[k]);
  for (const id in VIS.genLoop) { if (VIS.genLoop[id]) VIS.genLoop[id].stop(0.2); } VIS.genLoop = {};
  for (const id in VIS.mach) { VIS.mach[id].removeFromParent(); const b = VIS.machBox[id]; if (b) { b.y0 = -60; b.y1 = -59.5; if (W.moveBox) W.moveBox(b, b.x, b.z, b.yaw); } } VIS.mach = {}; VIS.machBox = {};
  if (VIS.prop) { VIS.prop.removeFromParent(); VIS.prop = null; } VIS.propQ = -1;
  if (VIS.workL) VIS.workL.intensity = 0; if (MATS.lamp) MATS.lamp.emissiveIntensity = 0;
  ST = fresh(); prevJ = { d: null, s: null, q: null, h: null, bm: null, po: null }; QZ = [];
  wxReset();   // [content]
  T.dropT = rnd(150, 210); T.survT = rnd(220, 300); T.qT = rnd(60, 80); T.dropNoise = 0;
}
export function update(dt) {
  if (!X || !X.G || !X.world) return;
  const G = X.G;
  if (G.runId !== runId) { runId = G.runId; newRun(); }
  if (!G.phase || G.state === 'title') { const E = ext(); if (E) E.fog = E.blood = E.snow = E.cover = 0; markers(); return; }   // [content] (no weather events on the title screen)
  resolve(X.world);
  if (client()) { const sh = NET().shared.ev; if (sh && typeof sh === 'object' && sh.v !== ST.v) ST = JSON.parse(JSON.stringify(sh)); }
  else if (online()) { const sh = NET().shared.ev; if (sh && sh.v > ST.v) ST = JSON.parse(JSON.stringify(sh)); }   /* (we just became the host: carry on from where the last one was) */
  const live = G.state !== 'pause' && G.state !== 'result';
  if (live && !client() && playing()) { T.tick += dt; if (T.tick >= 0.25) { hostTick(T.tick); T.tick = 0; } }
  if (ST.v !== react.v) { react.v = ST.v; try { react(); } catch (e) { console.error('[events] react', e); } }
  try { wxLocal(dt); } catch (e) { if (!update.wxErr) { update.wxErr = true; console.error('[events] weather', e); } }   // [content]
  if (live) { try { dropVis(dt); survVis(dt); questVis(dt); } catch (e) { if (!update.err) { update.err = true; console.error('[events] vis', e); } } }
  else planeSound(null, 0);
  markers();
}
