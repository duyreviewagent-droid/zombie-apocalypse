// Zombie_Apocalypse — [content] CRAFTING and BARRICADES.
// CRAFT: a tab in the backpack. Rip cloth into bandages, make a Molotov (bottle + cloth + fuel), a splint (a board and
// a strip of cloth), a lockpick (bent bobby pins), hammer nails through your bat. The materials turn up in drawers,
// closets, sheds and garages (added to the loot tables below), and you get boards by breaking up chairs, tables and
// benches (aim at one, USE).
// BARRICADES: aim at a door or a window with boards and nails, USE: you hold a plank across it and hammer it home. Each
// plank is a real weathered pine board with nails in it; one or more make it solid (you, them, nothing gets through).
// The dead bang on them: a boarded door takes the blows on the boards before the door itself, a boarded window or
// doorway gets scratched and battered. Planks crack, sag, and come off one by one. Pry them off again (aim low, USE)
// and you get the good ones back. Online the host's dead do the damage; every change goes to everybody ('brc' events).
// Everything works by the one use button (E / USE / tap the thing) and by tapping in the bag.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import ACT from './act/core.js';
import { ITEMS, LOOT_KINDS } from './loot.js';
import { MELEE } from './melee.js';
import { Z } from './zombies.js';
import { C } from './state.js';
import * as MP from './mp.js';
import { PROFILE } from './mobile.js';
import { nailBat as nailBat0 } from './backpack.js';
const nailBat = (m, on) => nailBat0(m, on, LOW);

const A = ACT.A;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const LOW = !!PROFILE;   // phones and tablets: no plank shadows, fewer nails
const ZA = () => window.ZA || {};
const NET = () => MP.NETMOD;
const online = () => { try { return MP.on(); } catch { return false; } };
const client = () => { try { return MP.isClient(); } catch { return false; } };

// ================================================================ the materials (added to loot.js's tables at start-up)
const NEW_ITEMS = {
  cloth: { name: 'Cloth rags', icon: '🧻', cat: 'tool' },
  fuel: { name: 'Fuel (1 litre)', icon: '⛽', cat: 'tool' },
  nails: { name: 'Handful of nails', icon: '📌', cat: 'tool' },
  boards: { name: 'Wooden boards', icon: '🪵', cat: 'tool' },
  pins: { name: 'Bobby pins', icon: '📎', cat: 'tool' },
  splint: { name: 'Splint', icon: '🩼', cat: 'med', heal: 20 },
  lockpick: { name: 'Lockpick', icon: '🗝', cat: 'tool' },
};
for (const id in NEW_ITEMS) if (!ITEMS[id]) ITEMS[id] = NEW_ITEMS[id];
// [kind, item, weight, min, max]: where people kept these
const LOOT_ADD = [
  ['dresser', 'cloth', 3, 1, 2], ['closet', 'cloth', 2, 1, 2], ['medicine', 'cloth', 1.5, 1, 1], ['cabinet', 'cloth', 1, 1, 1], ['car', 'cloth', 1, 1, 1], ['corpse', 'cloth', 1.2, 1, 1], ['attic', 'cloth', 1.2, 1, 2], ['atticBox', 'cloth', 1.5, 1, 2], ['truck', 'cloth', 1, 1, 1],
  ['garage', 'fuel', 2.5, 1, 1], ['shed', 'fuel', 2, 1, 1], ['truck', 'fuel', 1.5, 1, 1], ['pump', 'fuel', 4, 1, 1], ['car', 'fuel', 0.4, 1, 1],
  ['shed', 'nails', 3, 1, 3], ['garage', 'nails', 3, 1, 3], ['attic', 'nails', 1.2, 1, 2], ['atticBox', 'nails', 1.5, 1, 2], ['kitchen2', 'nails', 1, 1, 1], ['truck', 'nails', 1, 1, 2], ['cabinet', 'nails', 0.6, 1, 1],
  ['shed', 'boards', 2.5, 1, 2], ['garage', 'boards', 2, 1, 2], ['attic', 'boards', 1.5, 1, 2], ['truck', 'boards', 0.8, 1, 1],
  ['dresser', 'pins', 2, 1, 2], ['nightstand', 'pins', 2, 1, 2], ['medicine', 'pins', 1, 1, 1],
];
for (const [k, id, w, a, b] of LOOT_ADD) { const T = LOOT_KINDS[k]; if (T && T.items && !T.items.some(x => x[0] === id)) T.items.push([id, w, a, b]); }

const inv = () => (A.G && A.G.inv) || {};
const have = (id, n = 1) => (inv()[id] || 0) >= n;
const take = (id, n = 1) => { const I = inv(); I[id] = Math.max(0, (I[id] || 0) - n); if (!I[id]) delete I[id]; };
const give = (id, n = 1) => { const f = ZA().addItem; if (f) f(id, n); else { const I = inv(); I[id] = (I[id] || 0) + n; } };
const snd = (name, pos, opt) => { try { return A.sound(name, pos, opt); } catch { return null; } };

// ================================================================ the line icons (24×24, current colour; the same look as icons.js)
const ICP = {
  cloth: '<path d="M4 6.5c2.5-1.6 4.5 1.4 7.5 0s5-1.4 8.5.4v11.6c-3.5-1.8-5.5-1.8-8.5-.4s-5-1.6-7.5 0z"/><path d="M7.5 9.5v7M11.5 9v7.3M15.5 8.6v7.6" stroke-dasharray="1.4 1.6"/>',
  fuel: '<path d="M5 8.5l3-3.5h8.5a1.5 1.5 0 0 1 1.5 1.5V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z"/><path d="M9.5 5V3h4v2"/><path d="M9 13.5l6-4M9 9.5l6 4"/>',
  nails: '<path d="M5 4.5h5M7.5 4.5V18l-.9 2.5"/><path d="M13 7h5M15.5 7v11.5l-.9 2.3"/><path d="M10.5 10.5h3.5M12.2 10.5v7"/>',
  boards: '<path d="M2.5 9.5l18-4 1 3.5-18 4z"/><path d="M2.5 15.5l18-2.2.5 3.6-18 2.2z"/><path d="M6.5 10.6v.01M17 8.3v.01M6.5 16.6v.01M17.5 15.3v.01"/>',
  pins: '<path d="M6 20V6.5a2.5 2.5 0 0 1 5 0V18"/><path d="M8.5 20V7"/><path d="M14 20V6.5a2.5 2.5 0 0 1 5 0V18"/><path d="M16.5 20V7"/>',
  splint: '<path d="M8 2.5h3v19H8zM13 2.5h3v19h-3z"/><path d="M6.5 7.5h11M6.5 16.5h11" stroke-width="2.4"/>',
  lockpick: '<path d="M3 12.5h11.5l1.5-2 1.2 1.6 1.3-1.8 1.5 2.2"/><path d="M3 12.5V16h3"/><circle cx="4.6" cy="9.4" r="1.6"/>',
  bandage: '<rect x="3" y="7.5" width="18" height="9" rx="4.5" transform="rotate(-30 12 12)"/><path d="M10.2 10.2l3.6 3.6M13.2 9.6l1.2 1.2M9.6 13.2l1.2 1.2"/>',
  molotov: '<path d="M9.5 9h5l1.5 3v8.5a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V12z"/><path d="M10.5 9V6h3v3"/><path d="M12 6c-1.6-1.2-.4-2.8.6-3.6.2 1.4 1.8 1.6 1.2 3.2"/><path d="M8 15h8"/>',
  nailbat: '<path d="M4 20.5l2-2 10.5-10.5a3.5 3.5 0 0 0-5-5L1 13.5"/><path d="M14.5 2.5l1.5-1.5M18.5 5.5l2.5-.5M20 9l2 1M16 11l1.6 1.6M11.5 6.5l-1.8-1.3" stroke-width="1.5"/>',
  hammer: '<path d="M4 20l9-9"/><path d="M10.5 6.5l4-4 6 6-2 2-2-2-2.5 2.5-3.5-3.5z"/>',
  chair: '<path d="M7 3v18M7 12h10v9M17 12V3"/><path d="M7 7h10"/>',
};
const ic = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICP[name] || ICP.boards}</svg>`;

// ================================================================ RECIPES
// out: the item you get (or 'nailbat': nails through the bat you carry); need: [[item, n] ...] ('bat': the bat itself)
const RECIPES = [
  { id: 'bandage', name: 'Bandage', out: 'bandage', icon: 'bandage', need: [['cloth', 2]], t: 1.3, sound: ['r/rummage', { n: 29, gain: 0.45 }], does: 'Rip the cleanest rags into strips and roll them up. Stops bleeding.' },
  { id: 'molotov', name: 'Molotov', out: 'molotov', icon: 'molotov', need: [['bottle', 1], ['cloth', 1], ['fuel', 1]], t: 1.8, sound: ['act/d_pour', { gain: 0.5 }], does: 'Fuel in the bottle, a rag stuffed in the neck. Throw it: H (or the flame button).' },
  { id: 'splint', name: 'Splint', out: 'splint', icon: 'splint', need: [['boards', 1], ['cloth', 1]], t: 1.5, sound: ['act/mp_board', { n: 2, gain: 0.35 }], does: 'A straight board and cloth strips. Patches you up (+20) and steadies your legs.' },
  { id: 'lockpick', name: 'Lockpick', out: 'lockpick', icon: 'lockpick', need: [['pins', 2]], t: 1.2, sound: ['r/keys', { n: 4, gain: 0.4 }], does: 'Two bobby pins bent into a pick and a tension wrench. Opens locked cars quietly.' },
  { id: 'nailbat', name: 'Nail bat', out: 'nailbat', icon: 'nailbat', need: [['bat', 1], ['nails', 2]], t: 2.2, sound: ['act/mp_board', { n: 2, gain: 0.5 }], does: 'Nails hammered through the head of your bat. Hits much harder.' },
];
const hasBat = () => { const G = A.G; return !!(G && G.melee && G.melee.bat != null); };
const nailed = () => hasBat() && (inv().batNails || 0) > 0;
function canMake(R) {
  if (R.out === 'nailbat' && nailed()) return false;
  return R.need.every(([id, n]) => id === 'bat' ? hasBat() : have(id, n));
}
let crafting = null;   // { R, t, dur } while your hands are busy with it (in the bag)
function craft(R, done) {
  if (crafting || !canMake(R)) return false;
  const P = A.P; if (!P || !P.alive) return false;
  crafting = { R, t: 0, dur: R.t * ((window.ZA_SAFE && window.ZA_SAFE.craftK) ? window.ZA_SAFE.craftK() : 1) };   // [content] twice as fast at the safehouse workbench (safehouse.js)
  const p = P.s.pos, at = { x: p.x, y: 1.0, z: p.z };
  snd(R.sound[0], at, { ...R.sound[1], ref: 1.5 });
  if (R.out === 'nailbat') { for (let i = 1; i < 4; i++) setTimeout(() => snd('act/mp_board', at, { n: 2, gain: 0.45, ref: 1.5 }), i * 480); }
  if (R.out === 'molotov') setTimeout(() => snd('r/rummage', at, { n: 29, gain: 0.35, ref: 1.5 }), 900);
  const tick = dt => {
    if (!crafting) return false;
    crafting.t += dt;
    if (crafting.t < crafting.dur) { if (done) done(crafting.t / crafting.dur); return true; }
    const ok = canMake(R);
    if (ok) {
      for (const [id, n] of R.need) if (id !== 'bat') take(id, n);
      if (R.out === 'nailbat') { inv().batNails = 1; applyNailBat(true); A.toast('Nail bat — it hits a lot harder', 'good'); }
      else { give(R.out, 1); A.toast(`Made a ${R.name.toLowerCase()}`, 'good'); }
      try { const S = ZA().STATS; if (S && S.event) S.event('craft', { id: R.id }); } catch { }
    }
    crafting = null; if (done) done(ok ? 'done' : 'fail');
    return false;
  };
  A.tick(dt => tick(Math.max(dt, 1 / 60) * (A.G && A.G.state === 'bag' && !online() ? 4 : 1)));   // (the world runs at a quarter speed while the bag is open)
  return true;
}

// ================================================================ the nail bat: your bat with nails through the head
const BAT0 = MELEE.bat ? { dmg: MELEE.bat.dmg, name: MELEE.bat.name, knock: MELEE.bat.knock, dur: MELEE.bat.dur } : null;
let nailOn = false;
function applyNailBat(on) {
  if (BAT0 && MELEE.bat) { MELEE.bat.dmg = on ? Math.round(BAT0.dmg * 1.5) : BAT0.dmg; MELEE.bat.name = on ? 'NAIL BAT' : BAT0.name; MELEE.bat.knock = on ? BAT0.knock + 0.1 : BAT0.knock; }
  if (ITEMS.bat) ITEMS.bat.name = on ? 'Nail bat' : 'Baseball bat';
  const MEL = ZA().MEL; if (MEL && MEL.meshes) nailBat(MEL.meshes.bat, on);
  const PACK = ZA().PACK; if (PACK) { PACK.nailBat = on; PACK.mountKey = null; }   /* (the strapped bat is rebuilt with its nails) */
  nailOn = on;
}

// ================================================================ BARRICADES
const PLANK_HP = 70, MAX_PLANKS = 4;
const BRC = new Map();          // key → barricade
let worldRef = null, runRef = null, TARGETS = null;
// every door and window you could board up on this map (built once per map)
function targets(W) {
  if (TARGETS && TARGETS.W === W) return TARGETS;
  const list = [], byKey = new Map();
  for (const D of W.doors || []) {
    if (!D || !isFinite(D.x) || D.glass) continue;
    const T = { kind: 'door', key: 'd' + D.id, D, x: D.x, z: D.z, yaw: D.yaw, hw: (D.w || 0.9) / 2, fy: (D.pivot && D.pivot.position.y) || D.y || 0, h: 2.05 };
    list.push(T); byKey.set(T.key, T);
  }
  for (const b of W.boxes || []) {
    if (!b.window || b.mat !== 'glass' || !(b.hx > 0.25 && b.hx < 1.7 && b.hz < 0.4)) continue;
    const top = b.y0 > 0.3; if (top && b.y0 > 1.6) continue;   // (the high ones: out of reach)
    const fy = top ? Math.max(0, b.y0 - 0.95) : 0;
    const T = { kind: 'win', key: 'w' + Math.round(b.x * 10) + ',' + Math.round(b.z * 10), b, x: b.x, z: b.z, yaw: b.yaw, hw: b.hx, fy, y0: top ? b.y0 : fy + 0.88, y1: top ? Math.min(b.y1, b.y0 + 1.3) : fy + 2.0, wallT: b.hz * 2 };
    if (!byKey.has(T.key)) { list.push(T); byKey.set(T.key, T); }
  }
  return (TARGETS = { W, list, byKey });
}
const nrm = T => ({ nx: Math.sin(T.yaw), nz: Math.cos(T.yaw), ax: Math.cos(T.yaw), az: -Math.sin(T.yaw) });
// how far the wall's face is from the opening's middle, on side sd (a ray at the wall beside the opening)
function faceOff(T, sd) {
  const W = A.world, { nx, nz, ax, az } = nrm(T);
  if (T.kind === 'win' && T.wallT) return T.wallT / 2;
  let best = null;
  if (W && W.ray) for (const e of [1, -1]) {
    const ox = T.x + ax * e * (T.hw + 0.16) + nx * sd * 0.8, oz = T.z + az * e * (T.hw + 0.16) + nz * sd * 0.8;
    const h = W.ray(V(ox, T.fy + 1.0, oz), V(-nx * sd, 0, -nz * sd), 1.0);
    if (h && h.t > 0.3 && h.t < 0.79) { const f = 0.8 - h.t; best = best == null ? f : Math.max(best, f); }
  }
  return clamp(best == null ? 0.1 : best, 0.05, 0.3);
}
// a little seeded random per barricade, so everybody online sees the same planks at the same angles
function srand(key, i) { let h = 2166136261; const s = key + ':' + i; for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
// where plank i goes: { y (above the floor), rot (in the wall's plane), len, dz (out from the wall) }
function slot(B, i) {
  const T = B.T, r = k => srand(B.T.key, i * 7 + k) - 0.5, span = T.hw * 2;
  if (T.kind === 'door') {
    const ys = [1.18, 0.55, 1.78, 1.0];
    if (i === 3) { const a = Math.atan2(1.15, span) * (r(0) > 0 ? 1 : -1); return { y: 1.12, x: 0, rot: a, len: span / Math.cos(a) + 0.12, dz: 0.024 }; }   // the brace, corner to corner over the others
    return { y: ys[i] + r(1) * 0.08, x: r(2) * 0.05, rot: r(3) * 0.1, len: span + 0.26 + r(4) * 0.1, dz: 0 };
  }
  const y0 = T.y0 - T.fy, y1 = T.y1 - T.fy, f = [0.62, 0.3, 0.9, 0.08][i];
  return { y: y0 + (y1 - y0) * f + r(1) * 0.05, x: r(2) * 0.05, rot: r(3) * 0.12, len: span + 0.3 + r(4) * 0.1, dz: i === 3 ? 0.004 : 0 };
}

// ---- the planks: weathered pine with a bit of grain, knots and grime; nail heads at each end
let PM = null;
function plankMats() {
  if (PM) return PM;
  const tex = (base, seed) => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 64; const g = c.getContext('2d');
    let s = seed; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    g.fillStyle = base; g.fillRect(0, 0, 512, 64);
    for (let i = 0; i < 46; i++) {   /* the grain: long wavy lines */
      const y = R() * 64, a = 0.06 + R() * 0.16, dark = R() < 0.6;
      g.strokeStyle = dark ? `rgba(70,45,22,${a})` : `rgba(235,205,160,${a * 0.7})`; g.lineWidth = 0.6 + R() * 1.6;
      g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x * 0.012 + i) * (1 + R() * 2.2)); g.stroke();
    }
    for (let k = 0; k < 2 + Math.floor(R() * 2); k++) {   /* knots */
      const x = 40 + R() * 430, y = 12 + R() * 40, rx = 5 + R() * 6, ry = 3 + R() * 3;
      for (let j = 4; j >= 0; j--) { g.fillStyle = `rgba(${60 + j * 12},${36 + j * 8},${16 + j * 5},${0.55 - j * 0.07})`; g.beginPath(); g.ellipse(x, y, rx + j * 3.2, ry + j * 1.6, 0, 0, 7); g.fill(); }
    }
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '40,30,20' : '160,155,145'},${0.03 + R() * 0.06})`; g.fillRect(R() * 512, R() * 64, 2 + R() * 18, 1 + R() * 2); }   /* grey weathering, dirt */
    const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, 'rgba(30,20,10,.35)'); gr.addColorStop(0.08, 'rgba(0,0,0,0)'); gr.addColorStop(0.92, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(30,20,10,.4)'); g.fillStyle = gr; g.fillRect(0, 0, 512, 64);
    for (let i = 0; i < 6; i++) { g.strokeStyle = 'rgba(40,25,12,.18)'; g.lineWidth = 1; const x = R() * 512; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 3, 64); g.stroke(); }   /* saw marks */
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  };
  PM = {
    wood: [['#a98557', 11], ['#9a7a52', 29], ['#b59466', 47]].map(([b, s]) => new THREE.MeshStandardMaterial({ map: tex(b, s), roughness: 0.86, metalness: 0 })),
    nail: new THREE.MeshStandardMaterial({ color: 0x5a5652, roughness: 0.45, metalness: 0.85 }),
  };
  return PM;
}
function plankMesh(len, i, key) {
  const M = plankMats(), g = new THREE.Group();
  const w = new THREE.Mesh(new RoundedBoxGeometry(len, 0.145, 0.024, 2, 0.006), M.wood[Math.floor(srand(key, i * 3) * 3)]);
  w.castShadow = !LOW; w.receiveShadow = true; g.add(w);
  const heads = [];
  for (const e of [-1, 1]) for (const yy of [-0.035, 0.035]) { const h = new THREE.CylinderGeometry(0.0055, 0.0055, 0.004, 8); h.rotateX(Math.PI / 2); h.translate(e * (len / 2 - 0.07) + rnd(-0.01, 0.01), yy + rnd(-0.008, 0.008), 0.013); heads.push(h); }
  const nm = new THREE.Mesh(mergeGeometries(heads), M.nail); for (const h of heads) h.dispose(); g.add(nm);
  g.userData.nails = nm;
  return g;
}
function disposePlank(p) { p.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); }); }

// ---- one barricade
function getB(T, sd) {
  let B = BRC.get(T.key);
  if (!B) {
    const g = new THREE.Group(); g.name = 'barricade:' + T.key; A.scene.add(g);
    B = { T, key: T.key, sd: sd || 1, off: 0.1, n: 0, hp: [], planks: [], g, box: null, shake: 0, dHp: null, sent: 0, dirty: false, lastHit: 0 };
    BRC.set(T.key, B);
  }
  if (sd && B.n === 0) B.sd = sd;
  return B;
}
function place(B) {
  const T = B.T, { nx, nz } = nrm(T);
  B.off = faceOff(T, B.sd) + 0.026;
  B.g.position.set(T.x + nx * B.sd * B.off, T.fy, T.z + nz * B.sd * B.off);
  B.g.rotation.set(0, T.yaw, 0);
  B.g.scale.set(1, 1, B.sd);   /* (mirrored to whichever side it's on: planks face out) */
}
// make the meshes match B.n / B.hp (planks that are gone fall off)
function sync(B, fall = true) {
  place(B);
  while (B.planks.length > B.n) { const p = B.planks.pop(); if (fall) dropPlank(B, p); else { p.removeFromParent(); disposePlank(p); } }
  while (B.planks.length < B.n) { const i = B.planks.length, s = slot(B, i), p = plankMesh(s.len, i, B.key); p.userData.s = s; B.g.add(p); B.planks.push(p); }
  for (let i = 0; i < B.planks.length; i++) poseP(B, i);
  collider(B);
}
function poseP(B, i, jig = 0) {
  const p = B.planks[i], s = p.userData.s, k = 1 - clamp((B.hp[i] ?? PLANK_HP) / PLANK_HP, 0, 1);
  const sag = k > 0.5 ? (k - 0.5) * 0.22 * (srand(B.key, i * 5 + 2) > 0.5 ? 1 : -1) : 0;   // half broken: one end's nails are pulling out
  p.position.set(s.x, s.y + jig * 0.01, 0.012 + i * 0.002 + s.dz + k * 0.012 + Math.abs(jig) * 0.012);
  p.rotation.set(0, 0, s.rot + sag);
}
// the solid box across it (on while at least one plank is up): you, the dead and bullets don't get through
function collider(B) {
  const W = A.world; if (!W || !W.moveBox) return;
  const T = B.T, { nx, nz } = nrm(T), on = B.n > 0;
  const cx = T.x + nx * B.sd * (B.off + 0.03), cz = T.z + nz * B.sd * (B.off + 0.03);
  if (!B.box) {
    if (!on) return;
    B.box = { x: cx, z: cz, hx: T.hw + 0.08, hz: 0.055, yaw: T.yaw, c: Math.cos(T.yaw), s: Math.sin(T.yaw), y0: T.fy, y1: T.fy + 2.15, mat: 'wood', r: Math.hypot(T.hw + 0.08, 0.055), navSkip: true, barricade: B.key };
    W.boxes.push(B.box);
  }
  B.box.off = !on;
  try { W.moveBox(B.box, cx, cz, T.yaw); } catch (e) { console.error('[craft] box', e); }
}
// a plank comes off: it swings down off its last nail and drops, then lies there a while
const FALLING = [];
function dropPlank(B, p) {
  const wp = p.getWorldPosition(V()), wq = p.getWorldQuaternion(new THREE.Quaternion());
  p.removeFromParent(); A.scene.add(p); p.position.copy(wp); p.quaternion.copy(wq);
  const { nx, nz } = nrm(B.T), out = -B.sd;   /* (it falls toward whoever broke it in: the other side) */
  FALLING.push({ p, t: 0, vx: nx * out * rnd(0.4, 1.2), vz: nz * out * rnd(0.4, 1.2), vy: rnd(0.2, 1), spin: rnd(-4, 4), tilt: rnd(2, 4) * (Math.random() < 0.5 ? 1 : -1), floor: B.T.fy + 0.02, rest: 0 });
  snd('r/wood_break', wp, { n: 6, gain: 0.9, ref: 3 });
  const fx = ZA().fx; if (fx && fx.impact) try { fx.impact(wp, V(nx * out, 0.3, nz * out), 'wood', 1.2); } catch { }
}
function stepFalling(dt) {
  for (let i = FALLING.length - 1; i >= 0; i--) {
    const f = FALLING[i]; f.t += dt;
    if (f.p.position.y > f.floor + 0.012) {
      f.vy -= 9.8 * dt; f.p.position.x += f.vx * dt; f.p.position.y += f.vy * dt; f.p.position.z += f.vz * dt;
      f.p.rotateZ(f.spin * dt); f.p.rotateX(f.tilt * dt);
      if (f.p.position.y <= f.floor + 0.012) { f.p.position.y = f.floor + 0.012; const e = new THREE.Euler().setFromQuaternion(f.p.quaternion, 'YXZ'); f.p.rotation.set(-Math.PI / 2, e.y, 0); snd('act/mp_board', f.p.position, { n: 2, gain: 0.5, ref: 3 }); }
    } else if ((f.rest += dt) > 25) { f.p.removeFromParent(); disposePlank(f.p); FALLING.splice(i, 1); }
  }
}
function clearAll() {
  for (const B of BRC.values()) { for (const p of B.planks) disposePlank(p); B.g.removeFromParent(); if (B.box) { B.box.off = true; try { A.world && A.world.moveBox && A.world.moveBox(B.box, B.box.x, B.box.z, B.box.yaw); } catch { } const L = A.world && A.world.boxes; if (L) { const k = L.indexOf(B.box); if (k >= 0) L.splice(k, 1); } } }
  BRC.clear();
  for (const f of FALLING.splice(0)) { f.p.removeFromParent(); disposePlank(f.p); }
}

// ---- online: everybody's barricades are the same ones
function state(B) { return { k: B.key, n: B.n, hp: B.hp.map(h => Math.max(0, Math.round(h))), sd: B.sd }; }
function send(B) { if (!online()) return; B.sent = performance.now(); B.dirty = false; try { NET().event('brc', state(B)); } catch { } }
function apply(s) {
  const W = A.world; if (!W || !W.doors || !s || !s.k) return;
  const T = targets(W).byKey.get(s.k); if (!T) return;
  const B = getB(T, s.sd || 1), was = B.n;
  if (s.sd && B.sd !== s.sd) { B.sd = s.sd; }
  B.n = clamp(s.n | 0, 0, MAX_PLANKS); B.hp = (s.hp || []).slice(0, B.n).map(Number); while (B.hp.length < B.n) B.hp.push(PLANK_HP);
  sync(B, B.n < was);
  if (B.n > was) snd('act/mp_board', { x: T.x, y: T.fy + 1.2, z: T.z }, { n: 2, gain: 0.6, ref: 3 });
}
let netOn = false, askedFor = null;
function netInit() {
  if (netOn) return; const N = NET(); if (!N || !N.on) return; netOn = true;
  N.on('event', m => {
    const d = m && m.d; if (!d || d.k !== 'ev') return;
    if (d.type === 'brc') apply(d.data);
    else if (d.type === 'brcAll') { for (const s of (d.data && d.data.list) || []) apply(s); }
    else if (d.type === 'brcReq' && MP.isHost()) { const list = [...BRC.values()].filter(B => B.n > 0).map(state); try { N.event('brcAll', { list }, { to: m.from }); } catch { } }
  });
}

// ---- the dead against the boards (the host's dead online; everyone's in single player)
const BANG = { dmg: () => rnd(8, 14) };
function hitPlanks(B, dmg, u) {
  if (B.n <= 0) return;
  let i = 0; for (let k = 1; k < B.n; k++) if (B.hp[k] < B.hp[i]) i = k;   // the weakest one gives first
  B.hp[i] -= dmg; B.shake = 0.3; B.lastHit = performance.now(); B.dirty = true;
  const T = B.T, at = { x: T.x, y: T.fy + 1.2, z: T.z };
  if (B.hp[i] <= 0) { B.hp.splice(i, 1); const p = B.planks.splice(i, 1)[0]; B.n--; if (p) dropPlank(B, p); for (let k = 0; k < B.planks.length; k++) poseP(B, k); collider(B); send(B); if (B.n === 0) maybeThink('They tore the boards off!'); }
  else { snd('act/mp_board', at, { n: 2, gain: 0.8, ref: 3, rate: 0.8 }); if (Math.random() < 0.35) snd('act/creak', at, { n: 2, gain: 0.35, ref: 2 }); poseP(B, i); }
  void u;
}
function maybeThink(t) { const P = A.P; if (!P || !P.alive) return; let near = false; for (const B of BRC.values()) if (Math.hypot(B.T.x - P.s.pos.x, B.T.z - P.s.pos.z) < 14) near = true; if (near) A.think(t, 2.5); }
// a boarded DOOR: the zombies' own door-banging (zombies.js) takes D.hp; the boards take it instead while they last
function guardDoors() {
  for (const B of BRC.values()) {
    if (B.T.kind !== 'door') continue;
    const D = B.T.D;
    if (B.n > 0 && !D.broken) {
      if (B.dHp == null) B.dHp = Math.max(D.hp, 40);
      if (D.hp < B.dHp - 250) B.dHp = Math.max(D.hp, 40);   /* (a big drop at once is the dresser being dragged away (more.js), not a blow) */
      else if (D.hp < B.dHp - 0.01) { const dmg = B.dHp - D.hp; D.hp = B.dHp; hitPlanks(B, dmg, null); }
      D.hp = Math.max(D.hp, B.dHp);
    } else B.dHp = null;
  }
}
// a boarded WINDOW (or a boarded-up doorway with the door gone): the dead that come at it claw and beat at the boards
const zp = V();
function zombiesAtBoards(dt) {
  const list = Z.list; if (!list || !list.length) return;
  for (const u of list) {
    if (!u || !u.alive || u.gone || u.remote || !u.s || !u.z) continue;
    const S = u.s, Zb = u.z, H = u._brc;
    if (H) {   // a blow on its way
      H.t += dt;
      if (H.t >= H.at) { u._brc = null; const B = BRC.get(H.k); if (B && B.n > 0 && S.up === 'Zombie_Scratch' && near(B, S.pos) < 0.7) { hitPlanks(B, BANG.dmg() * (u.runner ? 1.4 : 1) * (u.big ? 2.2 * (u.bigK || 1) : 1) * (u.dmgK || 1), u); try { const SND = A.SND; if (SND && SND.door) SND.door('bang', V(B.T.x, B.T.fy + 1.2, B.T.z)); } catch { } A.noise(V(B.T.x, 0, B.T.z), 14); } }
      continue;
    }
    if (Zb.down > 0 || Zb.grab || Zb.swing || Zb.doorHit || S.up) continue;
    if (Zb.state !== 'chase' && Zb.state !== 'investigate') continue;
    for (const B of BRC.values()) {
      if (B.n <= 0 || (B.T.kind === 'door' && !B.T.D.broken)) continue;
      const d = near(B, S.pos); if (d > 0.62) continue;
      // is what it's after on the far side of the boards?
      const goal = Zb.state === 'chase' ? Zb.lastSeen : Zb.goal; if (!goal) continue;
      const { nx, nz } = nrm(B.T), sa = (S.pos.x - B.T.x) * nx + (S.pos.z - B.T.z) * nz, sg = (goal.x - B.T.x) * nx + (goal.z - B.T.z) * nz;
      if (Math.sign(sa) === Math.sign(sg) && Math.abs(sg) > 0.3) continue;
      const rate = rnd(0.9, 1.2);
      S.yaw = Math.atan2(B.T.x - S.pos.x, B.T.z - S.pos.z);
      S.playUp('Zombie_Scratch', { rate, fade: 0.1, fadeAt: 1.2 });
      u._brc = { k: B.key, t: 0, at: ((Z.swings && Z.swings.Zombie_Scratch && Z.swings.Zombie_Scratch.hit) || 0.57) / rate + 1 / 60 };
      break;
    }
  }
}
// how far a point is from the boards (the solid box)
function near(B, p) {
  const T = B.T, { nx, nz } = nrm(T), cx = T.x + nx * B.sd * (B.off + 0.03), cz = T.z + nz * B.sd * (B.off + 0.03);
  const dx = p.x - cx, dz = p.z - cz, c = Math.cos(T.yaw), s = Math.sin(T.yaw), lx = dx * c - dz * s, lz = dx * s + dz * c;
  const ex = Math.max(0, Math.abs(lx) - (T.hw + 0.08)), ez = Math.max(0, Math.abs(lz) - 0.055); return Math.hypot(ex, ez);
}

// ---- the doors themselves: a boarded door won't open
let doorWrapped = null;
function wrapDoors(W) {
  if (doorWrapped === W || !W || !W.setDoor) return; doorWrapped = W;
  const set0 = W.setDoor;
  W.setDoor = (D, open) => {
    const B = D && BRC.get('d' + D.id);
    if (open && B && B.n > 0) { if (A.P && A.P.alive && Math.hypot(D.x - A.P.s.pos.x, D.z - A.P.s.pos.z) < 2.5) { A.think(B.sd && sideOf(B, A.P.s.pos) === B.sd ? 'It\'s boarded shut. Pry the boards off first (aim low).' : 'Won\'t budge. It\'s boarded up from the other side.', 2.6); snd('act/mp_board', { x: D.x, y: 1.1, z: D.z }, { n: 2, gain: 0.4 }); } return; }
    return set0(D, open);
  };
  // zombies breaking a boarded door down: the boards go first
  const brk0 = C.events.doorBreak;
  if (brk0 && !brk0._craft) {
    const f = (D, u) => { const B = D && BRC.get('d' + D.id); if (B && B.n > 0 && !client()) { const dmg = B.dHp != null ? B.dHp - D.hp : 12; D.hp = B.dHp ?? 40; hitPlanks(B, dmg, u); return; } return brk0(D, u); };
    f._craft = true; C.events.doorBreak = f;
  }
}
const sideOf = (B, p) => { const { nx, nz } = nrm(B.T); return (p.x - B.T.x) * nx + (p.z - B.T.z) * nz >= 0 ? 1 : -1; };

// ---- a boarded WINDOW: no opening or smashing it (the boards are in the way), and no vaulting through it
const boardedWin = b => { const B = b && BRC.get('w' + Math.round(b.x * 10) + ',' + Math.round(b.z * 10)); return !!(B && B.n > 0); };
let winWrapped = null, winTries = 0;
function wrapWindows(W) {
  if (winWrapped === W) return;
  let defs = 0;
  for (const id of ['more.window', 'more.winopen']) {
    const I = (ACT.find && ACT.find.spots ? ACT.find.spots(id) : []) [0]; const d = I && I.def; if (!d) continue; defs++;
    if (d._craft) continue;
    const cu = d.canUse; d._craft = true;
    d.canUse = function (G, P, c) { if (c && c.rec && boardedWin(c.rec.b) && !c.rec.b._moOpen) return false; return cu ? cu.call(this, G, P, c) : true; };
  }
  if (W.vaultAhead && !W.vaultAhead._craft) {
    const va0 = W.vaultAhead;
    const f = (x, z, yaw) => { const r = va0(x, z, yaw); if (r && crossesBoards(x, z, r.x, r.z)) return null; return r; };
    f._craft = true; W.vaultAhead = f;
  }
  if (defs >= 2 || ++winTries > 900) { winWrapped = W; winTries = 0; }   /* (the spots exist once the map is built: keep looking a while) */
}
// does the line from a to b go through a boarded-up opening?
function crossesBoards(ax, az, bx, bz) {
  for (const B of BRC.values()) {
    if (B.n <= 0) continue;
    const T = B.T, { nx, nz } = nrm(T), sa = (ax - T.x) * nx + (az - T.z) * nz, sb = (bx - T.x) * nx + (bz - T.z) * nz;
    if (Math.sign(sa) === Math.sign(sb)) continue;
    const k = sa / (sa - sb), px = ax + (bx - ax) * k, pz = az + (bz - az) * k;
    if (Math.abs((px - T.x) * Math.cos(T.yaw) - (pz - T.z) * Math.sin(T.yaw)) < T.hw + 0.35) return true;
  }
  return false;
}
// ---- saves: the boards you put up come back when you continue the run (main.js runData / applyRun)
let pendingSave = null;
export function snap() { return [...BRC.values()].filter(B => B.n > 0).map(state); }
export function restore(d) { pendingSave = Array.isArray(d) && d.length ? d : null; }
function restoreNow(W, list) { targets(W); for (const s of list) apply(s); }

// ---- every frame (the activities' clock: act/core.js runs it in single player and online, alive or not)
function frame(dt) {
  const W = A.world, G = A.G; if (!W || !G) return true;
  netInit();
  if (W !== worldRef) { clearAll(); worldRef = W; TARGETS = null; askedFor = null; }
  if (G.runId !== runRef) { runRef = G.runId; clearAll(); }
  wrapDoors(W); wrapWindows(W);
  if (pendingSave && G.state === 'play') { const d = pendingSave; pendingSave = null; try { restoreNow(W, d); } catch (e) { console.error('[craft] restore', e); } }
  // the nail bat: on while you've got it (a bat that broke takes its nails with it)
  if (inv().batNails && !hasBat()) delete inv().batNails;
  const nb = nailed(); if (nb !== nailOn) applyNailBat(nb);
  else if (nb) { const MEL = ZA().MEL; if (MEL && MEL.meshes && MEL.meshes.bat && !MEL.meshes.bat.getObjectByName('craftNails')) nailBat(MEL.meshes.bat, true); }
  // a friend just joined, or you did: ask the host what's boarded up
  if (client() && askedFor !== W && G.state !== 'title' && G.state !== 'loading') { askedFor = W; try { NET().event('brcReq', {}, { to: NET().hostId() }); } catch { } }
  stepFalling(dt);
  if (!BRC.size) return true;
  if (!client()) { guardDoors(); zombiesAtBoards(dt); }
  const now = performance.now();
  for (const B of BRC.values()) {
    if (B.shake > 0) { B.shake = Math.max(0, B.shake - dt); const j = Math.sin(now * 0.09) * B.shake * 3; for (let i = 0; i < B.planks.length; i++) poseP(B, i, j * (i % 2 ? 1 : -1)); if (B.shake === 0) for (let i = 0; i < B.planks.length; i++) poseP(B, i); }
    if (B.dirty && now - B.sent > 900) send(B);   // the host tells everyone how the boards are holding (twice a second at most)
  }
  return true;
}
A.tick(frame);

// ================================================================ the activities (the one-button chooser)
// board it up / nail another plank: aim at the middle of the door or the lower half of the window
// (a window has open / smash / look out / curtains in the middle: the boards' points sit off to the sides, 1.25 m up)
const winSide = (T, e) => { const { ax, az } = nrm(T), o = Math.min(0.62 * T.hw, 0.5) * e; return { x: T.x + ax * o, z: T.z + az * o }; };
const W2 = W => targets(W).list.map(T => T.kind === 'door' ? { x: T.x, z: T.z, y: 1.55, yaw: T.yaw, floorY: T.fy, T } : { ...winSide(T, 1), y: clamp((T.y0 + T.y1) / 2 - T.fy - 0.2, 0.6, 1.4), yaw: T.yaw, floorY: T.fy, T });
// (the chooser's own line-of-sight test can't see a point in the doorway from inside the room: our own, from your eyes to
// a point just on your side of the opening)
const eyeV = V(), tgV = V();
function reach(c) {
  const T = c.rec.T, S = c.S, W = A.world, { nx, nz } = nrm(T), sd = sideOf({ T }, S.pos);
  if (Math.abs((S.pos.x - T.x) * Math.cos(T.yaw) - (S.pos.z - T.z) * Math.sin(T.yaw)) > T.hw + 0.7) return false;   // (in front of it, not off along the wall)
  if (!W || !W.los) return true;
  eyeV.set(S.pos.x, (S.gy || 0) + 1.4, S.pos.z); tgV.set(T.x + nx * sd * 0.35, T.fy + 1.2, T.z + nz * sd * 0.35);
  return W.los(eyeV, tgV);
}
function canBoard(G, P, c) {
  const T = c.rec.T, B = BRC.get(T.key);
  if (T.kind === 'win') { const at = B && B.n > 0 ? { x: T.x, z: T.z } : winSide(T, 1); c.spot.x = at.x; c.spot.z = at.z; }   /* (boarded: open / smash are gone, so "nail another" sits in the middle where you look; pry is low off to the side) */
  if (!reach(c)) return false;
  if (T.kind === 'win' && T.b._moOpen) return false;
  const n = B ? B.n : 0;
  if (n >= MAX_PLANKS) return false;
  if (n > 0 && sideOf(B, c.S.pos) !== B.sd) return false;   // (it's boarded from the other side)
  if (!have('boards')) return false;
  if (!have('nails')) return 'Needs nails — sheds, garages, toolboxes';
  if (T.kind === 'door' && T.D.locked) return false;
  return true;
}
A.registerSpot({
  id: 'craft.board', map: '*', radius: 1.6, bias: 0.02, los: false,
  where: W => W2(W),
  label: c => { const B = BRC.get(c.rec.T.key), n = B ? B.n : 0; return n ? `Nail another board (${n}/${MAX_PLANKS})` : c.rec.T.kind === 'door' ? 'Board up the door' : 'Board up the window'; },
  sub: c => `${inv().boards || 0} boards · ${inv().nails || 0} nails`,
  canUse: canBoard,
  use(c) { nailOne(c); },
});
// pry them off: aim low on the boards
A.registerSpot({
  id: 'craft.pry', map: '*', radius: 1.6, los: false, bias: 0.04,   /* (it undoes your work: it never wins a near tie) */
  where: W => targets(W).list.map(T => T.kind === 'door' ? { x: T.x, z: T.z, y: 0.3, yaw: T.yaw, floorY: T.fy, T } : { ...winSide(T, -1), y: clamp(T.y0 - T.fy + 0.08, 0.5, 1.4), yaw: T.yaw, floorY: T.fy, T }),
  label: c => { const B = BRC.get(c.rec.T.key); return `Pry the boards off (${B ? B.n : 0})`; },
  sub: c => { const MEL = ZA().MEL; return MEL && MEL.cur === 'crowbar' ? 'the crowbar makes short work of it' : 'with your hands — a crowbar is quicker'; },
  canUse(G, P, c) { const B = BRC.get(c.rec.T.key); return !!(B && B.n > 0 && sideOf(B, c.S.pos) === B.sd && reach(c)); },
  use(c) { pryOff(c); },
});
let busy = false;
function nailOne(c) {
  if (busy) return;
  const T = c.rec.T, S = c.S;
  if (T.kind === 'door' && (T.D.want > 0.5 || T.D.open > 0.12) && !T.D.broken) {   // shut it first
    try { A.world.setDoor(T.D, false); MP.door(T.D, false); A.SND.door && A.SND.door('close', V(T.D.x, 1, T.D.z)); } catch { }
  }
  const sd = sideOf({ T }, S.pos), B = getB(T, sd); if (B.n === 0) B.sd = sd; place(B);
  const i = B.n, s = slot(B, i), { nx, nz, ax, az } = nrm(T);
  // the plank goes up in your hands first, then gets nailed
  const prev = plankMesh(s.len, i, B.key); prev.userData.s = s; B.g.add(prev);
  const pose = (k, jig = 0) => { prev.position.set(s.x, s.y + (1 - k) * -0.12, 0.05 * (1 - k) + 0.012 + i * 0.002 + s.dz + jig); prev.rotation.set(0, 0, s.rot * k + (1 - k) * 0.1); };
  pose(0);
  const along = clamp((S.pos.x - T.x) * ax + (S.pos.z - T.z) * az, -T.hw + 0.15, T.hw - 0.15);
  const px = T.x + ax * along + nx * sd * B.off, pz = T.z + az * along + nz * sd * B.off;
  const low = s.y < 0.85, py = T.fy + s.y;
  const wp = (u, out) => { out.set(px + ax * u, py, pz + az * u); return out; };
  busy = true;
  let t = 0, strikes = 0, done = false;
  const DUR = 2.4, HITS = [0.75, 1.2, 1.6, 2.0];
  const finish = ok => {
    if (done) return; done = true; busy = false;
    prev.removeFromParent(); disposePlank(prev);
    if (!ok) { if (B.n === 0) sync(B, false); return; }
    if (!have('boards') || !have('nails')) return;
    take('boards'); take('nails');
    B.n++; B.hp.push(PLANK_HP); if (T.kind === 'door') B.dHp = Math.max(T.D.hp, 40);
    sync(B, false); send(B);
    c.toast(B.n === 1 ? `Boarded up — ${MAX_PLANKS - 1} more planks make it stronger` : `${B.n} planks up`, 'good');
    try { const STATS = ZA().STATS; if (STATS && STATS.event) STATS.event('barricade', { n: B.n }); } catch { }
  };
  c.pose(low ? 'crouch' : 'stand', {
    at: { x: px, z: pz, y: s.y, yaw: Math.atan2(-nx * sd, -nz * sd), floorY: T.fy }, pivot: { x: S.pos.x, z: S.pos.z }, stand: { x: S.pos.x, z: S.pos.z },
    leaveLabel: 'Stop', keepOnHit: false,
    update(dt, h) {
      if (done) return;
      t += dt; pose(clamp(t / 0.6, 0, 1));
      if (strikes < HITS.length && t >= HITS[strikes]) {
        strikes++;
        c.anim('Punch_Jab', { up: true, rate: 1.5, fade: 0.08 });
        const at = wp(strikes % 2 ? -s.len / 2 + 0.1 : s.len / 2 - 0.1, V());
        c.later(() => { if (done) return; snd('act/mp_board', at, { n: 2, gain: 0.75, ref: 2.5 }); snd('act/knock', at, { gain: 0.25, rate: 1.6, ref: 2 }); pose(1, 0.006); c.noise(at, 9); }, 0.16);
      }
      if (t >= DUR) { finish(true); h.leave('code'); }
    },
    onLeave() { if (!done) finish(t >= DUR); },
  });
  c.hands(-1, out => wp(along < 0 ? 0.25 : -0.25, out), { inT: 0.35, hold: DUR, out: 0.3, curl: 0.7 });
  void ax;
}
function pryOff(c) {
  if (busy) return;
  const T = c.rec.T, S = c.S, B = BRC.get(T.key); if (!B || !B.n) return;
  const { nx, nz } = nrm(T), sd = B.sd, MEL = ZA().MEL, bar = MEL && MEL.cur === 'crowbar';
  const per = bar ? 0.7 : 1.3, DUR = 0.5 + per * B.n;
  busy = true;
  let t = 0, k = 0, done = false;
  const finish = () => { done = true; busy = false; };
  c.pose('stand', {
    at: { x: T.x + nx * sd * B.off, z: T.z + nz * sd * B.off, y: 1.1, yaw: Math.atan2(-nx * sd, -nz * sd), floorY: T.fy }, pivot: { x: S.pos.x, z: S.pos.z }, stand: { x: S.pos.x, z: S.pos.z },
    leaveLabel: 'Stop',
    update(dt, h) {
      if (done) return;
      t += dt; B.shake = 0.12;
      if (B.n > 0 && t >= 0.5 + per * (k + 1)) {   // one more off: the good ones go back in your bag
        k++;
        const i = B.n - 1, good = (B.hp[i] ?? 0) >= PLANK_HP * 0.5;
        const p = B.planks.pop(); B.hp.pop(); B.n--;
        if (p) { p.removeFromParent(); disposePlank(p); }
        snd('act/creak', V(T.x, T.fy + 1.1, T.z), { n: 2, gain: 0.6, ref: 2 }); snd('r/wood_break', V(T.x, T.fy + 1.1, T.z), { n: 6, gain: 0.35, ref: 2 });
        if (good) give('boards', 1);
        c.anim('Push', { up: true, rate: 1.2 });
        collider(B); send(B);
        if (!B.n) { c.toast('Boards off', 'grey'); finish(); h.leave('code'); }
      }
      if (t > DUR + 0.5) { finish(); h.leave('code'); }
    },
    onLeave() { finish(); },
  });
  c.hands(0, { x: T.x + nx * sd * (B.off + 0.05), y: T.fy + 1.15, z: T.z + nz * sd * (B.off + 0.05) }, { inT: 0.3, hold: DUR, out: 0.3, curl: 1 });
}

// boards from furniture: break up a chair, a table, a bench (once each)
// (the spot sits low on the thing — the legs — so aiming at the seat still sits you down)
const WOOD_KINDS = ['chair', 'table', 'bench'];
A.registerSpot({
  id: 'craft.wood', map: '*', radius: 1.35, bias: 0.06, los: false,
  where: W => (W.furn || []).filter(r => WOOD_KINDS.includes(r.kind)).map(r => ({ x: r.x, z: r.z, y: 0.18, yaw: r.yaw || 0, floorY: r.floorY || 0, rec: r })),
  label: c => `Break up the ${c.rec.kind} for boards`,
  sub: () => 'noisy · boards and a few old nails',
  canUse(G, P, c) {
    if (c.state.taken || (G.inv.boards || 0) >= 12) return false;
    const W = A.world, S = c.S; if (!W || !W.los) return true;
    eyeV.set(S.pos.x, (S.gy || 0) + 1.4, S.pos.z); tgV.set(c.rec.x, (c.rec.floorY || 0) + 0.95, c.rec.z);
    return W.los(eyeV, tgV);
  },
  use(c) { breakUp(c); },
});
function breakUp(c) {
  if (busy) return;
  const r = c.rec, S = c.S, MEL = ZA().MEL, tool = MEL && ['axe', 'crowbar', 'bat', 'machete'].includes(MEL.cur);
  busy = true;
  let t = 0, hits = 0, done = false;
  const DUR = tool ? 2.2 : 3.2, at = V(r.x, (r.floorY || 0) + 0.45, r.z);
  const finish = ok => {
    if (done) return; done = true; busy = false;
    if (!ok) return;
    c.state.taken = true;
    const n = r.kind === 'table' ? 3 : 2, nails = Math.random() < 0.6 ? 1 : 0;
    give('boards', n); if (nails) give('nails', nails);
    c.toast(`+${n} wooden boards${nails ? ' · +1 nails' : ''}`, 'good');
    debris(r);
  };
  c.pose('crouch', {
    at: { x: r.x, z: r.z, y: 0.45, yaw: Math.atan2(r.x - S.pos.x, r.z - S.pos.z), floorY: r.floorY || 0 }, pivot: { x: S.pos.x, z: S.pos.z }, stand: { x: S.pos.x, z: S.pos.z },
    leaveLabel: 'Stop',
    update(dt, h) {
      if (done) return; t += dt;
      const every = DUR / 3;
      if (t > 0.45 + hits * every && hits < 3) {
        hits++;
        c.anim(hits % 2 ? 'Punch_Cross' : 'Punch_Jab', { up: true, rate: 1.2, fade: 0.1 });
        c.later(() => { if (done) return; snd('r/wood_break', at, { n: 6, gain: 0.7, ref: 3 }); c.noise(at, 12); const fx = ZA().fx; if (fx && fx.impact) try { fx.impact(at.clone(), V(0, 1, 0), 'wood', 0.8); } catch { } }, 0.2);
      }
      if (t >= DUR) { finish(true); h.leave('code'); }
    },
    onLeave() { finish(t >= DUR); },
  });
}
// splinters and a broken-off leg on the floor where you broke it up
const DEBRIS = [];
function debris(r) {
  const M = plankMats(), g = new THREE.Group(), fy = (r.floorY || 0) + 0.012;
  for (let i = 0; i < 6; i++) {
    const L = rnd(0.08, 0.32), m = new THREE.Mesh(new THREE.BoxGeometry(L, 0.018, rnd(0.02, 0.05)), M.wood[i % 3]);
    const a = rnd(0, 6.28), d = rnd(0.25, 0.6);
    m.position.set(r.x + Math.sin(a) * d, fy + 0.009, r.z + Math.cos(a) * d); m.rotation.y = rnd(0, 6.28); m.receiveShadow = true; g.add(m);
  }
  A.scene.add(g); DEBRIS.push(g);
  while (DEBRIS.length > 12) { const o = DEBRIS.shift(); o.removeFromParent(); o.traverse(q => q.geometry && q.geometry.dispose()); }
}

// ---- lockpick: a locked car, quietly (instead of an elbow through the window)
function lockedCarNear(px, pz) {
  const D = ZA().DRIVE; if (!D || !D.cars) return null;
  let best = null, bd = 2.6;
  for (const Vh of D.cars) { if (!Vh || Vh.keys || Vh.truck || !Vh.g) continue; const d = Math.hypot(Vh.x - px, Vh.z - pz); if (d < bd + (Vh.hz || 2)) { const dd = d - (Vh.hz || 2); if (dd < bd) { bd = dd; best = Vh; } } }
  return best;
}
// the lockpick goes in through main.js's context list as an activity on the car's driver door
A.registerSpot({
  id: 'craft.pick', map: '*', radius: 400, los: false, bias: 0.05,
  where: () => [{ x: 0, z: 0, y: 1.0, yaw: 0, floorY: 0, dyn: true }],
  label: () => 'Pick the lock (lockpick)', sub: () => 'quiet — no smashed window',
  canUse(G, P, c) {
    if (!have('lockpick') || !P || !P.alive) return false;
    const Vh = lockedCarNear(c.S.pos.x, c.S.pos.z); if (!Vh) return false;
    const D = ZA().DRIVE, cf = (Vh.spec && Vh.spec.cab && Vh.spec.cab.front) || 0.5;
    let p = null; try { p = D.carToWorld ? D.carToWorld(Vh, (Vh.hx || 0.9) + 0.05, cf - 0.45) : null; } catch { p = null; }
    if (!p || !isFinite(p.x)) return false;
    const px = p.x, pz = p.z; if (Math.hypot(px - c.S.pos.x, pz - c.S.pos.z) > 1.8) return false;
    c.spot.x = px; c.spot.z = pz; c.spot.floorY = Vh.y || 0; c.spot.y = 0.98; c.at.x = px; c.at.z = pz; c.at.y = (Vh.y || 0) + 0.98; c.rec.car = Vh;
    return true;
  },
  use(c) { pickLock(c, c.rec.car); },
});
async function pickLock(c, Vh) {
  if (!Vh || busy) return;
  c.face(c.at.x, c.at.z); c.anim('Interact', { up: true });
  const ok = await c.minigame(host => lockGame(host), { title: 'Pick the lock' });
  if (ok === 'open') { Vh.keys = true; c.sound('r/keys', c.at, { n: 4, gain: 0.5 }); try { A.SND.mech && A.SND.mech('switch', V(c.at.x, 1, c.at.z)); } catch { } c.toast('Unlocked — hotwired quietly. E to drive', 'good'); }
  else if (ok === 'snap') { take('lockpick'); c.toast('The pick snapped', 'bad'); }
}
// five pins: the bar sweeps up and down; tap SET when it's in the pin's sweet spot. Too early or late: it might snap
function lockGame(host) {
  const N = 5, cv = host.canvas(320, 170), g = cv.getContext('2d');
  let pin = 0, ph = 0, strikes = 0;
  const sweet = Array.from({ length: N }, () => 0.35 + Math.random() * 0.4), set = [];
  host.foot(host.touch ? 'Tap SET as the pin lines up with the gold line' : 'Space / SET as the pin lines up with the gold line');
  const pos = () => 0.5 + 0.48 * Math.sin(ph);
  const tryIt = () => {
    const d = Math.abs(pos() - sweet[pin]);
    if (d < 0.1) { set.push(pin); pin++; snd('r/keys', null, { n: 4, gain: 0.25, rate: 1.4 }); if (pin >= N) host.close('open'); }
    else { strikes++; snd('r/metal_hit', null, { n: 3, gain: 0.25, rate: 1.6 }); if (strikes >= 4 && Math.random() < 0.5) host.close('snap'); else if (pin > 0 && d > 0.25) pin--; }
  };
  host.el.appendChild(host.button('SET', tryIt));
  host.onKey((code, down) => { if (down && (code === 'Space' || code === 'KeyE' || code === 'Enter')) tryIt(); });
  host.onTick(dt => {
    ph += dt * (2.0 + pin * 0.35);   /* (slow enough to time with a thumb on a phone) */
    g.clearRect(0, 0, 320, 170); g.fillStyle = '#1b1712'; g.fillRect(0, 0, 320, 170);
    g.fillStyle = '#b8954a'; g.fillRect(20, 120, 280, 26);   /* the plug */
    for (let i = 0; i < N; i++) {
      const x = 46 + i * 56, done = i < pin, cur = i === pin;
      g.fillStyle = '#3a3128'; g.fillRect(x - 12, 14, 24, 106);
      const y = done ? sweet[i] : cur ? pos() : 0.95;
      g.fillStyle = done ? '#8fd07a' : cur ? '#e8e0cc' : '#8a7f6e'; g.fillRect(x - 8, 14 + (1 - y) * 96, 16, 106 - (1 - y) * 96);
      if (cur) { g.fillStyle = '#ffd27a'; g.fillRect(x - 15, 14 + (1 - sweet[i]) * 96 - 1, 30, 3); }
    }
    g.fillStyle = '#ffd27a'; g.font = '14px Oswald, sans-serif'; g.fillText(`pin ${Math.min(pin + 1, N)} / ${N}${strikes ? '  ·  slips ' + strikes : ''}`, 20, 164);
  });
}

// ================================================================ THE CRAFT TAB (main.js renderBag: CRAFT.bagHtml + CRAFT.bindBag)
let tabOn = false;
try { tabOn = sessionStorage.getItem('za_craftTab') === '1'; } catch { }
const MATS = ['cloth', 'fuel', 'nails', 'boards', 'pins', 'bottle'];
const MAT_ICON = { cloth: 'cloth', fuel: 'fuel', nails: 'nails', boards: 'boards', pins: 'pins', bottle: 'bottle' };
const nameOf = id => id === 'bat' ? 'Baseball bat' : (ITEMS[id] && ITEMS[id].name) || id;
function tileHtml(icn, name, n, d, btn) { return `<div class="it"><div class="ib">${icn}${n ? `<em>${n}</em>` : ''}</div><div class="nm">${name}</div><div class="d">${d || '&nbsp;'}</div>${btn || ''}</div>`; }
const BOTTLE_IC = '<path d="M10 2.5h4V6l2 3v11.5a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9l2-3z"/><path d="M8 13h8"/>';
ICP.bottle = BOTTLE_IC;
// [design] "Need 2× nails" on a recipe you can't make yet (the first thing missing)
function needOf(R) { for (const [id, n] of R.need) { const ok = id === 'bat' ? hasBat() : have(id, n); if (!ok) { const nm = nameOf(id).replace('Handful of nails', 'nails').replace('Wooden boards', 'boards').replace('Baseball bat', 'a bat'); return 'Need ' + (n > 1 ? n + '× ' : '') + nm.toLowerCase(); } } return 'Craft'; }
export function bagHtml() {
  const I = inv();
  const mats = MATS.map(id => tileHtml(ic(MAT_ICON[id]), nameOf(id), I[id] || 0, (I[id] || 0) ? '' : 'none yet', '')).join('');
  const rec = RECIPES.map(R => {
    const can = canMake(R), doneNB = R.out === 'nailbat' && nailed();
    const chips = R.need.map(([id, n]) => { const ok = id === 'bat' ? hasBat() : have(id, n); return `<span class="cc ${ok ? 'ok' : 'no'}">${ic(id === 'bat' ? 'nailbat' : MAT_ICON[id] || 'boards')}${n > 1 ? n + '× ' : ''}${nameOf(id).replace('Handful of nails', 'nails').replace('Wooden boards', 'board')}</span>`; }).join('');
    const own = R.out !== 'nailbat' ? (I[R.out] || 0) : 0;
    return `<div class="rcp ${can ? 'can' : ''}" data-r="${R.id}"><div class="rh"><b class="ri">${ic(R.icon)}</b><span><i>${R.name}${own ? ` <small>· have ${own}</small>` : ''}</i><small>${R.does}</small></span></div><div class="rn">${chips}</div><div class="bar"><u></u></div><button data-craft="${R.id}" ${can && !crafting ? '' : 'disabled'}${!can && !doneNB ? ' class="need"' : ''}>${doneNB ? 'Done ✓' : crafting && crafting.R === R ? 'Making…' : can ? 'Craft' : needOf(R)}</button></div>`;   // [design] a recipe you can't make says what's missing
  }).join('');
  const how = (icn, t, d) => `<div class="how">${ic(icn)}<span><b>${t}</b><small>${d}</small></span></div>`;
  const tk = A.touch;
  const tips = how('hammer', 'Board up doors and windows', `Boards + nails: aim at a door or window and ${tk ? 'tap USE' : 'press E'}. Up to 4 planks — the dead have to break every one. Pry them off: aim low on the boards.`)
    + how('chair', 'Need boards?', `Break up a chair, table or bench: aim at it, ${tk ? 'tap USE' : 'E'}. Sheds, garages and attics have some too.`)
    + ((I.lockpick || 0) ? how('lockpick', 'Lockpick', 'Walk up to a locked car\'s door: Pick the lock.') : '');
  const use = (I.splint || 0) ? tileHtml(ic('splint'), 'Splint', I.splint, 'health +20 · steadier legs', `<button data-splint="1">Splint it</button>`) : '';
  return `<section class="pocket craft"><h4><span>CRAFT</span><small>make what you need</small></h4>`
    + `<div class="craftList">${rec}</div><h5 class="craftSub">MATERIALS</h5><div class="craftMats bagGrid">${mats}${use}</div><div class="craftHow">${tips}</div></section>`;
}
let rerender = null;
export function bindBag(body, renderBag) {
  rerender = renderBag;
  injectCss();
  const wrap = body && body.parentElement; if (!wrap) return;
  let tabs = wrap.querySelector('.craftTabs');
  if (!tabs) {
    tabs = document.createElement('div'); tabs.className = 'craftTabs';
    tabs.innerHTML = `<button data-tab="bag"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 7V5.5a4 4 0 0 1 8 0V7"/><rect x="4.5" y="7" width="15" height="14" rx="3"/><path d="M8.5 13h7v4h-7z"/></svg>BACKPACK</button><button data-tab="craft">${ic('hammer')}CRAFT</button>`;
    wrap.insertBefore(tabs, body);
    for (const b of tabs.querySelectorAll('button')) {
      const go = e => { e.preventDefault(); tabOn = b.dataset.tab === 'craft'; try { sessionStorage.setItem('za_craftTab', tabOn ? '1' : '0'); } catch { } show(body, tabs); try { A.SND && A.SND.ui && A.SND.ui(); } catch { } };
      b.addEventListener('click', go);
    }
  }
  show(body, tabs);
  for (const b of body.querySelectorAll('[data-craft]')) b.onclick = () => {
    const R = RECIPES.find(r => r.id === b.dataset.craft); if (!R) return;
    const card = b.closest('.rcp'), bar = card && card.querySelector('.bar u');
    if (craft(R, k => { if (typeof k === 'number') { if (bar) bar.style.width = Math.round(k * 100) + '%'; } else if (rerender && A.G && A.G.state === 'bag') rerender(); })) { b.disabled = true; b.textContent = 'Making…'; card && card.classList.add('going'); for (const o of body.querySelectorAll('[data-craft]')) o.disabled = true; }
  };
  for (const b of body.querySelectorAll('[data-splint]')) b.onclick = () => { useSplint(); if (rerender) rerender(); };
}
function show(body, tabs) {
  body.classList.toggle('craftOn', tabOn);
  for (const b of tabs.querySelectorAll('button')) b.classList.toggle('on', (b.dataset.tab === 'craft') === tabOn);
}
function useSplint() {
  if (!have('splint')) return;
  const G = A.G, P = A.P; if (!G || !P || !P.alive) return;
  take('splint'); G.healQ = (G.healQ || 0) + 20;
  A.buff('splint', 120, { label: 'Splinted', icon: '🩼', stamina: 1.5, speed: 1.06 });
  snd('r/rummage', { x: P.s.pos.x, y: 1, z: P.s.pos.z }, { n: 29, gain: 0.4 });
  A.toast('Splinted up — steadier on your feet', 'good');
}
function injectCss() {
  if (document.getElementById('craftCss')) return;
  const st = document.createElement('style'); st.id = 'craftCss';
  st.textContent = `
#bag .craftTabs { display: flex; gap: 8px; padding: 0 22px 10px; }
#bag .craftTabs button { flex: 1; max-width: 240px; min-height: 44px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; border-radius: 10px; border: 1px solid rgba(0,0,0,.45); background: rgba(0,0,0,.28); color: #d8cfb8; font: 400 18px 'Bebas Neue', Oswald, sans-serif; letter-spacing: .18em; cursor: pointer; touch-action: manipulation; }
#bag .craftTabs button .ic { width: 20px; height: 20px; }
#bag .craftTabs button.on { background: linear-gradient(180deg, #e0a23a, #b8761e); color: #1a1208; border-color: rgba(255,220,150,.6); box-shadow: 0 2px 10px rgba(224,162,58,.35); }
#bagBody.craftOn > .pocket:not(.craft) { display: none; }
#bagBody:not(.craftOn) > .pocket.craft { display: none; }
.pocket.craft { grid-column: 1 / -1; }
.pocket.craft .it .ib { color: #e8c48a !important; }
.pocket.craft .it .ib .ic { width: 30px; height: 30px; }
.pocket.craft .craftList { position: relative; display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 10px; }
.pocket.craft .craftSub { position: relative; margin: 14px 0 8px 4px; font: 400 15px 'Bebas Neue', Oswald, sans-serif; letter-spacing: .2em; color: rgba(239,226,196,.7); }
.pocket.craft .rcp { position: relative; display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: 10px; background: linear-gradient(180deg, rgba(255,255,255,.06), rgba(255,255,255,.02)); border: 1px solid rgba(0,0,0,.35); box-shadow: 0 3px 8px rgba(0,0,0,.4); opacity: .72; }
.pocket.craft .rcp.can { opacity: 1; border-color: rgba(224,162,58,.5); }
.pocket.craft .rh { display: flex; gap: 10px; align-items: flex-start; }
.pocket.craft .ri { flex: none; width: 46px; height: 46px; display: grid; place-items: center; border-radius: 8px; background: rgba(0,0,0,.35); color: #f0c070; }
.pocket.craft .ri .ic { width: 30px; height: 30px; }
.pocket.craft .rh span { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.pocket.craft .rh i { font-style: normal; font-family: 'Oswald', sans-serif; font-size: 16px; color: #f2e8d0; }
.pocket.craft .rh i small { font-size: 11px; color: rgba(239,226,196,.6); }
.pocket.craft .rh > span > small { font-family: 'Special Elite', monospace; font-size: 11.5px; line-height: 1.35; color: rgba(239,226,196,.62); overflow-wrap: anywhere; }
.pocket.craft .rn { display: flex; flex-wrap: wrap; gap: 5px; }
.pocket.craft .cc { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px 3px 5px; border-radius: 20px; font: 12px 'Oswald', sans-serif; background: rgba(0,0,0,.3); }
.pocket.craft .cc .ic { width: 15px; height: 15px; }
.pocket.craft .cc.ok { color: #a8e090; box-shadow: inset 0 0 0 1px rgba(140,210,120,.4); }
.pocket.craft .cc.no { color: #ff9a86; box-shadow: inset 0 0 0 1px rgba(255,120,100,.35); }
.pocket.craft .bar { height: 4px; border-radius: 3px; background: rgba(0,0,0,.4); overflow: hidden; visibility: hidden; }
.pocket.craft .rcp.going .bar { visibility: visible; }
.pocket.craft .bar u { display: block; height: 100%; width: 0; background: linear-gradient(90deg, #d2661e, #e8a040); }
.pocket.craft .rcp button { min-height: 44px; border-radius: 8px; border: 1px solid rgba(224,162,58,.55); background: rgba(224,162,58,.18); color: #fff0d0; font: 600 16px 'Oswald', sans-serif; letter-spacing: .06em; cursor: pointer; touch-action: manipulation; }
.pocket.craft .rcp button:disabled { opacity: .45; cursor: default; }
.pocket.craft .craftHow { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 8px; margin-top: 12px; }
.pocket.craft .how { position: relative; display: flex; gap: 10px; align-items: flex-start; padding: 8px 10px; border-radius: 8px; background: rgba(0,0,0,.22); color: #e8c48a; }
.pocket.craft .how .ic { flex: none; width: 24px; height: 24px; margin-top: 2px; }
.pocket.craft .how span { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.pocket.craft .how b { font: 400 14px 'Oswald', sans-serif; color: #f2e8d0; }
.pocket.craft .how small { font: 11.5px/1.35 'Special Elite', monospace; color: rgba(239,226,196,.62); overflow-wrap: anywhere; }
html.touch #bag .craftTabs { padding: 0 8px 6px; }
html.touch .pocket.craft .craftList, html.touch .pocket.craft .craftHow { grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 8px; }
/* [design] the recipe cards: ready ones glow warm with a gold edge and a solid gold Craft button; the rest sit back, greyed */
.pocket.craft .rcp { overflow: hidden; background: linear-gradient(180deg, rgba(255,255,255,.055), rgba(0,0,0,.12)); border-color: rgba(0,0,0,.4); box-shadow: inset 0 1px 0 rgba(255,255,255,.06), 0 3px 10px rgba(0,0,0,.4); opacity: .62; filter: saturate(.55); transition: opacity .2s, filter .2s; }
.pocket.craft .rcp.can { opacity: 1; filter: none; background: linear-gradient(180deg, rgba(224,162,58,.13), rgba(224,162,58,.03) 60%, rgba(0,0,0,.1)); border-color: rgba(224,162,58,.55); }
.pocket.craft .rcp.can::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: linear-gradient(180deg, #ffd27a, #c8862a); }
.pocket.craft .rcp.can .ri { background: radial-gradient(circle at 50% 35%, rgba(224,162,58,.28), rgba(0,0,0,.35)); box-shadow: inset 0 0 0 1px rgba(255,210,122,.35); color: #ffd27a; }
.pocket.craft .ri { box-shadow: inset 0 0 0 1px rgba(255,255,255,.06); }
.pocket.craft .rcp button { margin-top: auto; }
.pocket.craft .rcp.can button:not(:disabled) { background: linear-gradient(180deg, #e8ae48, #b8761e); color: #1a1208; border-color: rgba(255,226,160,.7); font-family: 'Bebas Neue', Oswald, sans-serif; font-weight: 400; font-size: 20px; letter-spacing: .2em; box-shadow: inset 0 1px 0 rgba(255,255,255,.35), 0 2px 8px rgba(224,162,58,.3); }
.pocket.craft .rcp.can button:not(:disabled):active { filter: brightness(1.15); transform: translateY(1px); }
.pocket.craft .rcp button:disabled { background: rgba(0,0,0,.18); border-style: dashed; border-color: rgba(255,255,255,.14); color: rgba(239,226,196,.55); }
.pocket.craft .rcp button.need:disabled { opacity: 1; color: #ff9a86; border-color: rgba(255,120,100,.4); font-family: 'Oswald', sans-serif; font-weight: 500; font-size: 14px; letter-spacing: .06em; }
.pocket.craft .rcp:not(.can) { opacity: .85; }
.pocket.craft .rcp.going { border-color: rgba(255,210,122,.8); }
.pocket.craft .rcp.going .bar { height: 5px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.4); }
.pocket.craft .bar u { box-shadow: 0 0 8px rgba(232,160,64,.6); }
.pocket.craft .how { border: 1px solid rgba(0,0,0,.25); box-shadow: inset 0 1px 0 rgba(255,255,255,.04); }
@media (max-height: 540px) { html.touch .pocket.craft .rcp { gap: 6px; padding: 8px; } html.touch .pocket.craft .rcp button { min-height: 40px; } html.touch .pocket.craft .ri { width: 40px; height: 40px; } }
`;
  document.head.appendChild(st);
}

// ================================================================ for tests (window.ZA_CRAFT)
export const _test = { BRC, RECIPES, targets: () => A.world && targets(A.world), craft: id => craft(RECIPES.find(r => r.id === id)), apply, state, hitPlanks, nailed, get busy() { return busy; } };
try { window.ZA_CRAFT = _test; } catch { }
