// Zombie_Apocalypse — [w9] BASE BUILDING AND POWER (every map). js/act/base.js is the use-button side.
// GENERATORS: wheeled portable petrol generators stand by garages, sheds and houses. Aim at one, USE: start it (pull the
//   cord), stop it, pour in fuel (a litre of 'fuel' = 2 h, a gas can fills the 4 litre tank = 8 h), or pick it up and
//   carry it (both hands, js/carry.js) somewhere else. The tank gauge's needle and the panel show the run time left.
//   Running, it's LOUD (the dead hear it) and it powers the house it stands in or beside (a cable runs to the wall):
//   when a storm cuts the grid (events.js power cuts) that house's lights, fridge and TV still work, and gear nearby
//   (floodlights, the CB radio) runs off it.
// TRAPS (made in the bag: CRAFT tab, "TRAPS & BASE GEAR"): a bear trap (snaps on a leg and holds it), a spike strip
//   (nails through boards: they limp after), a tin-can tripwire (rattles when one walks through it: you hear where),
//   a noise-maker decoy (wind it up: a ringing alarm clock in a can that every dead thing around walks to) and a pit
//   with stakes (outside: covered over; the cover gives and one drops onto the stakes). The dead really set them off.
// GEAR: a motion-sensor floodlight (it lights up whatever moves in front of it at night), a CB radio base station
//   (scan the channels, call in a supply drop, talk to the others online), a solar panel (on a roof: charges by day,
//   powers its house and the gear near it), a water filter (catches rain and dew: clean water).
// Placing: a see-through copy follows you (green: fits, red: it says why), USE puts it down, Esc / ✕ cancels.
// ONLINE: the host runs it all (it runs the dead): clients ask ('bsq'), the host tells everyone the state ('bs') and
//   every trap that goes off ('bsT'); a joiner asks ('bsr'). Saved in the run (main.js runData 'base').
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as MP from './mp.js';
import { PROFILE } from './mobile.js';
import { ITEMS, LOOT_KINDS } from './loot.js';
import { ICON_P, ITEM_ICON, icon } from './icons.js';
import * as CARRY from './carry.js';
import * as TX from './tex.js';

let A = null;   // the activities API (act/base.js hands it over)
const LOW = !!PROFILE;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const ZA = () => window.ZA || {};
const NET = () => MP.NETMOD;
const online = () => { try { return !!MP.on(); } catch { return false; } };
const client = () => { try { return !!MP.isClient(); } catch { return false; } };
const myId = () => { try { return online() ? NET().localId : 0; } catch { return 0; } };
const inv = () => (A && A.G && A.G.inv) || {};
const have = (id, n = 1) => (inv()[id] || 0) >= n;
const take = (id, n = 1) => { const I = inv(); I[id] = Math.max(0, (I[id] || 0) - n); if (!I[id]) delete I[id]; };
const give = (id, n = 1) => { const f = ZA().addItem; if (f) f(id, n); else { const I = inv(); I[id] = (I[id] || 0) + n; } };
const snd = (name, pos, opt) => { try { return A.sound(name, pos, opt) || { stop() { } }; } catch { return { stop() { } }; } };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const Zs = () => (ZA().Z && ZA().Z.list) || [];

// ================================================================ the materials and the things (into loot.js / icons.js)
const NEW_ITEMS = {
  scrap: { name: 'Scrap metal', icon: '🔩', cat: 'tool' },
  wire: { name: 'Coil of wire', icon: '➰', cat: 'tool' },
  cans: { name: 'Empty tin cans', icon: '🥫', cat: 'tool' },
  parts: { name: 'Electronic parts', icon: '📟', cat: 'tool' },
  bTrap: { name: 'Bear trap', icon: '⚙', cat: 'tool' },
  bSpike: { name: 'Spike strip', icon: '📌', cat: 'tool' },
  bCans: { name: 'Tin-can tripwire', icon: '🥫', cat: 'tool' },
  bDecoy: { name: 'Noise-maker decoy', icon: '⏰', cat: 'tool' },
  bPit: { name: 'Stake pit kit', icon: '🪵', cat: 'tool' },
  bFlood: { name: 'Motion floodlight', icon: '💡', cat: 'tool' },
  bCB: { name: 'CB radio base station', icon: '📻', cat: 'tool' },
  bSolar: { name: 'Solar panel', icon: '☀', cat: 'tool' },
  bFilter: { name: 'Water filter', icon: '💧', cat: 'tool' },
};
for (const id in NEW_ITEMS) if (!ITEMS[id]) ITEMS[id] = NEW_ITEMS[id];
const LOOT_ADD = [
  ['garage', 'scrap', 3, 1, 2], ['shed', 'scrap', 3, 1, 2], ['car', 'scrap', 1.2, 1, 1], ['truck', 'scrap', 2, 1, 2], ['bin', 'scrap', 1.5, 1, 1], ['attic', 'scrap', 1, 1, 1],
  ['garage', 'wire', 2.5, 1, 1], ['shed', 'wire', 2.5, 1, 1], ['cabinet', 'wire', 1, 1, 1], ['attic', 'wire', 1.2, 1, 1], ['atticBox', 'wire', 1.2, 1, 1], ['truck', 'wire', 1, 1, 1],
  ['kitchen', 'cans', 2, 1, 2], ['pantry', 'cans', 2.5, 1, 3], ['bin', 'cans', 3, 1, 3], ['kitchen2', 'cans', 1.5, 1, 2],
  ['garage', 'parts', 2, 1, 1], ['car', 'parts', 1.2, 1, 1], ['police', 'parts', 2, 1, 2], ['cabinet', 'parts', 1, 1, 1], ['shelf', 'parts', 1.2, 1, 1], ['nightstand', 'parts', 0.8, 1, 1], ['atticBox', 'parts', 1, 1, 1],
];
for (const [k, id, w, a, b] of LOOT_ADD) { const T = LOOT_KINDS[k]; if (T && T.items && !T.items.some(x => x[0] === id)) T.items.push([id, w, a, b]); }
// line icons (icons.js style: 24×24, stroke)
const ICONS = {
  bscrap: '<path d="M4 15l4-7 5 2 3-5 4 3-2 6-6 1-3 5z"/><circle cx="12" cy="13" r="1.2"/>',
  bwire: '<ellipse cx="12" cy="12" rx="8" ry="4"/><ellipse cx="12" cy="12" rx="5" ry="2.4"/><path d="M20 12c1 3-2 6-5 7"/>',
  bcans: '<ellipse cx="8" cy="6" rx="3.5" ry="1.4"/><path d="M4.5 6v12c0 .8 1.6 1.4 3.5 1.4s3.5-.6 3.5-1.4V6"/><ellipse cx="16.5" cy="9" rx="3.2" ry="1.3"/><path d="M13.3 9v9.5c0 .7 1.4 1.3 3.2 1.3s3.2-.6 3.2-1.3V9"/>',
  bparts: '<rect x="5" y="5" width="14" height="14" rx="1.5"/><rect x="9" y="9" width="6" height="6"/><path d="M9 2.5V5M15 2.5V5M9 19v2.5M15 19v2.5M2.5 9H5M2.5 15H5M19 9h2.5M19 15h2.5"/>',
  btrap: '<path d="M3 14a9 6 0 0 1 18 0"/><path d="M3 14a9 6 0 0 0 18 0" stroke-dasharray="2 1.6"/><path d="M6 11l1 2M9.5 9.2l.5 2.2M14 9.2l-.5 2.2M18 11l-1 2"/><path d="M12 20v2"/>',
  bspike: '<rect x="2.5" y="14" width="19" height="5" rx="1"/><path d="M5 14l1-5 1 5M9.5 14l1-6 1 6M14 14l1-5 1 5M18.5 14l.8-4 .7 4"/>',
  btin: '<path d="M2 6.5h20"/><path d="M6 6.5v3M12 6.5v4M18 6.5v3"/><rect x="4" y="9.5" width="4" height="6" rx=".8"/><rect x="10" y="10.5" width="4" height="6" rx=".8"/><rect x="16" y="9.5" width="4" height="6" rx=".8"/><path d="M2 20h20" stroke-dasharray="2 1.5"/>',
  bdecoy: '<circle cx="12" cy="13" r="6.5"/><path d="M12 9.5V13l2.5 2"/><path d="M5 6.5l2.8-2.5M19 6.5l-2.8-2.5"/><path d="M8 20l-1.5 2M16 20l1.5 2"/>',
  bpit: '<path d="M2.5 14h4M17.5 14h4"/><path d="M6.5 14c0 5 11 5 11 0"/><path d="M9 18l1-6 1 6M12.5 18.5l1-7 1 7"/><path d="M7 11l10-3M7 8l10 3" opacity=".7"/>',
  bflood: '<rect x="8" y="3" width="10" height="7" rx="1"/><path d="M13 10v11M9 21h8"/><path d="M4 4.5l2 1M3.5 8H6M4 11.5l2-1"/>',
  bradio: '<rect x="3" y="9" width="18" height="10" rx="1.5"/><path d="M17 9l2-6.5"/><rect x="6" y="12" width="6" height="3" rx=".5"/><circle cx="16.5" cy="14" r="2"/>',
  bsolar: '<path d="M4 17l3-11h13l-3 11z"/><path d="M5.5 11.5h13M10 6l-2 11M15 6l-2 11"/><path d="M10.5 17v4M7 21h7"/>',
  bfilter: '<path d="M6 4h12l-1 7H7z"/><path d="M7 11h10l-1 8H8z"/><path d="M12 19v1.5"/><path d="M12 22.5v.01"/><path d="M8.5 7.5h7" stroke-dasharray="1.2 1.3"/>',
  bgen: '<rect x="3" y="7" width="15" height="11" rx="1.5"/><path d="M6.5 7V5h8v2"/><circle cx="18.5" cy="19" r="2"/><path d="M11 10l-2 3h3l-2 3"/>',
};
for (const k in ICONS) if (!ICON_P[k]) ICON_P[k] = ICONS[k];
Object.assign(ITEM_ICON, { scrap: 'bscrap', wire: 'bwire', cans: 'bcans', parts: 'bparts', bTrap: 'btrap', bSpike: 'bspike', bCans: 'btin', bDecoy: 'bdecoy', bPit: 'bpit', bFlood: 'bflood', bCB: 'bradio', bSolar: 'bsolar', bFilter: 'bfilter' });

// ================================================================ what there is
// hx, hz: half the footprint (local x, z); h: height; dist: how far ahead of you it goes when you place it;
// face: 'you' (its front turns to you) | 'away' (looks where you look) | 'across' (spans across your path)
const DEF = {
  gen: { name: 'Generator', ic: 'bgen', hx: 0.38, hz: 0.31, h: 0.66, solid: true, mat: 'metal' },
  trap: { item: 'bTrap', name: 'Bear trap', ic: 'btrap', hx: 0.24, hz: 0.24, h: 0.08, dist: 1.45, face: 'you', trap: true, r: 0.42 },
  spike: { item: 'bSpike', name: 'Spike strip', ic: 'bspike', hx: 0.86, hz: 0.19, h: 0.08, dist: 1.6, face: 'across', trap: true },
  cans: { item: 'bCans', name: 'Tin-can tripwire', ic: 'btin', hx: 1.28, hz: 0.1, h: 0.55, dist: 1.5, face: 'across', trap: true },
  decoy: { item: 'bDecoy', name: 'Noise-maker', ic: 'bdecoy', hx: 0.12, hz: 0.12, h: 0.5, dist: 1.2, face: 'you' },
  pit: { item: 'bPit', name: 'Stake pit', ic: 'bpit', hx: 0.72, hz: 0.72, h: 0.06, dist: 2.0, face: 'you', trap: true, outside: true, r: 0.62 },
  flood: { item: 'bFlood', name: 'Motion floodlight', ic: 'bflood', hx: 0.36, hz: 0.36, h: 2.2, dist: 1.05, face: 'away', solid: true, mat: 'metal' },
  cb: { item: 'bCB', name: 'CB radio', ic: 'bradio', hx: 0.2, hz: 0.15, h: 0.3, dist: 0.85, face: 'you', table: true },
  solar: { item: 'bSolar', name: 'Solar panel', ic: 'bsolar', hx: 0.52, hz: 0.82, h: 0.12, roof: true },
  filter: { item: 'bFilter', name: 'Water filter', ic: 'bfilter', hx: 0.22, hz: 0.22, h: 0.86, dist: 0.9, face: 'you', solid: true, mat: 'plastic' },
};
const KIND_OF = {}; for (const k in DEF) if (DEF[k].item) KIND_OF[DEF[k].item] = k;
const RECIPES = [
  { k: 'trap', need: [['scrap', 2], ['nails', 1]], t: 3, does: 'Steel jaws on a spring. Snaps shut on a leg and holds it there.' },
  { k: 'spike', need: [['boards', 1], ['nails', 3]], t: 2.2, does: 'Nails hammered through boards. Shreds their feet — they limp after.' },
  { k: 'cans', need: [['cans', 2], ['wire', 1]], t: 1.8, does: 'A wire at ankle height, cans on a line. Rattles when one walks through.' },
  { k: 'decoy', need: [['cans', 1], ['parts', 1]], t: 2, does: 'An alarm clock taped in a can. Wind it up: they all walk to it.' },
  { k: 'pit', need: [['boards', 2], ['cloth', 1]], t: 2.5, does: 'Sharpened stakes. Dig the pit outside and cover it over.' },
  { k: 'flood', need: [['parts', 1], ['wire', 1], ['battery', 1]], t: 2.4, does: 'LED floodlight + motion sensor. Lights up anything that moves at night.' },
  { k: 'cb', need: [['parts', 2], ['wire', 1], ['scrap', 1]], t: 3, does: 'Scan the channels, call in a supply drop, talk to the others. Needs power.' },
  { k: 'solar', need: [['parts', 2], ['scrap', 2], ['wire', 1]], t: 3.2, does: 'Goes on a roof. Charges by day; powers its house and your gear.' },
  { k: 'filter', need: [['bottle', 1], ['cloth', 2], ['scrap', 1]], t: 2, does: 'Two buckets, sand, charcoal, cloth. Catches rain and dew: clean water.' },
];
const TANK = 4, BURN = 0.5;                // litres; litres per game hour (a full tank: 8 hours)
const FILTER_CAP = 4;                       // litres (a bottle is one)
const HOUR = 40;                            // (main.js: real seconds per game hour)
const GEAR_R = 25;                          // a generator / panel powers the gear this close

// ================================================================ the shared state (the host's is the real one)
const blank = () => ({ v: 1, map: null, n: 0, it: {}, seeded: false, drop: 0 });
let ST = blank(), rev = 1, rev0 = 0;
const live = () => ST.map != null && A && A.world && ST.map === A.world.mapId;
const items = () => (live() ? Object.entries(ST.it) : []);
function ask(a, d = {}) {
  if (client()) { try { NET().event('bsq', { a, ...d }, { to: NET().hostId() }); } catch { } return; }
  hostDo(a, d, myId());
}
function giveTo(from, id, n) {
  if (!n || !id) return;
  if (from === myId()) { give(id, n); return; }
  try { NET().event('bsg', { id, n }, { to: from }); } catch { }
}
const r2 = v => Math.round(v * 100) / 100;
function hostDo(a, d, from) {
  const W = A.world; if (!W) return;
  if (ST.map !== W.mapId) { ST = { ...blank(), map: W.mapId }; }
  const it = d.id != null ? ST.it[d.id] : null, prev = JSON.stringify(ST);
  if (a === 'place') {
    const D = DEF[d.k]; if (!D || !isFinite(d.x) || !isFinite(d.z)) { if (D && D.item) giveTo(from, D.item, 1); return; }
    const id = 'b' + (++ST.n);
    ST.it[id] = { k: d.k, x: r2(d.x), z: r2(d.z), y: r2(+d.y || 0), yaw: +(+d.yaw || 0).toFixed(3), tl: +(+d.tl || 0).toFixed(3), h: d.h != null ? d.h : null, armed: !!D.trap, hp: d.k === 'spike' ? 8 : 0, ch: d.k === 'flood' || d.k === 'cb' ? 100 : d.k === 'solar' ? 40 : 0, w: 0, on: 0, fuel: 0, by: 0, auto: 1 };
  } else if (a === 'pick') {
    if (!it || it.by) return; delete ST.it[d.id]; HOLD.forEach((h, u) => { if (h.id === d.id) HOLD.delete(u); });
    const D = DEF[it.k]; if (D && D.item) giveTo(from, D.item, 1);
  } else if (a === 'arm') { if (!it) return; it.armed = true; if (it.k === 'spike') it.hp = 8; it.blood = 0; }
  else if (a === 'fuel') { if (!it) return; it.fuel = Math.min(TANK, (it.fuel || 0) + (+d.l || 0)); }
  else if (a === 'gen') { if (!it) return; it.on = d.on && it.fuel > 0.01 && !it.by ? 1 : 0; }
  else if (a === 'carry') { if (!it || it.by) return; it.by = from || -1; it.on = 0; }
  else if (a === 'put') { if (!it) return; it.by = 0; if (isFinite(d.x)) { it.x = r2(d.x); it.z = r2(d.z); it.y = r2(+d.y || 0); it.yaw = +(+d.yaw || 0).toFixed(3); } }
  else if (a === 'wind') { if (!it) return; it.on = d.on ? 30 : 0; }
  else if (a === 'bat') { if (!it) return; it.ch = Math.min(100, (it.ch || 0) + 50); }
  else if (a === 'auto') { if (!it) return; it.auto = d.on ? 1 : 0; }
  else if (a === 'fill') { if (!it) return; if ((it.w || 0) >= 1) { it.w -= 1; giveTo(from, 'water', 1); } else giveTo(from, 'bottle', 1); }
  else if (a === 'sip') { if (!it || (it.w || 0) < 0.4) return; it.w -= 0.4; if (from === myId()) drink(); else try { NET().event('bsg', { sip: 1 }, { to: from }); } catch { } }
  else if (a === 'drop') {
    const G = A.G, EV = window.ZA_EV; if (!G || !EV || !EV.startDrop || ST.drop === G.day || G.phase !== 'outbreak' || (EV.ST && EV.ST.d)) return;
    ST.drop = G.day; try { EV.startDrop(); } catch (e) { console.warn('[base] drop', e); }
  }
  if (JSON.stringify(ST) !== prev) publish();
}
function drink() { const G = A.G; if (!G) return; G.water = clamp((G.water || 0) + 20, 0, 100); try { A.SND.eat && A.SND.eat(); } catch { } A.toast('Filtered water. Tastes of charcoal — and clean.', 'good', 'water'); }
let pubT = 0;
function publish() { rev++; pubT = 0; if (online() && !client()) { try { NET().event('bs', ST); } catch { } } refreshUI(); }

// ---- the net (craft.js's pattern: raw 'event' messages)
let netOn = false, askedFor = null;
function netInit() {
  if (netOn) return; const N = NET(); if (!N || !N.on) return; netOn = true;
  N.on('event', m => {
    const d = m && m.d; if (!d || d.k !== 'ev') return;
    const t = d.type, data = d.data || {};
    if (t === 'bs') { if (client()) { ST = { ...blank(), ...data }; rev++; refreshUI(); } }
    else if (t === 'bsq') { if (MP.isHost()) hostDo(data.a, data, m.from); }
    else if (t === 'bsg') { if (data.sip) drink(); else if (data.id) give(data.id, data.n | 0); refreshUI(); }
    else if (t === 'bsr') { if (MP.isHost()) { try { N.event('bs', ST, { to: m.from }); } catch { } } }
    else if (t === 'bsT') { if (client()) fired(data); }
    else if (t === 'bsCB') cbHeard(data);
  });
}

// ---- saves (main.js runData 'base' / applyRun → window.ZA_BASE)
let pendingSave = null;
export function snap() { if (!live()) return null; const d = JSON.parse(JSON.stringify(ST)); for (const k in d.it) { d.it[k].by = 0; } return d; }
export function restore(d) { pendingSave = d && d.it && d.map ? d : null; }

// ================================================================ the models (merged per material: a few draw calls each)
const MATS = {};
const M = (k, f) => MATS[k] || (MATS[k] = f());
const std = o => new THREE.MeshStandardMaterial(o);
const mat = {
  frame: () => M('frame', () => std({ color: 0x1c1d1f, roughness: 0.45, metalness: 0.6 })),
  yellow: () => M('yellow', () => std({ map: TX.paintedMetalTexture([226, 176, 28]), roughness: 0.4, metalness: 0.3 })),
  engine: () => M('engine', () => std({ color: 0x45484b, roughness: 0.5, metalness: 0.65 })),
  steel: () => M('steel', () => std({ map: TX.brushedSteelTexture(31), color: 0xc8ccd0, roughness: 0.32, metalness: 0.85 })),
  rust: () => M('rust', () => std({ map: TX.burntMetalTexture(), color: 0x8a6a52, roughness: 0.7, metalness: 0.6 })),
  dark: () => M('dark', () => std({ color: 0x2a2b2d, roughness: 0.55, metalness: 0.7 })),
  rubber: () => M('rubber', () => std({ color: 0x151515, roughness: 0.92 })),
  wood: () => M('wood', () => std({ ...TX.relief(TX.plankTexture(), 0.8), color: 0xbfa486, roughness: 0.86 })),
  stake: () => M('stake', () => std({ map: TX.plankTexture(), color: 0x9a7a58, roughness: 0.92 })),
  tip: () => M('tip', () => std({ color: 0xd9c49a, roughness: 0.85 })),
  blood: () => M('blood', () => std({ color: 0x4a0606, roughness: 0.35, metalness: 0.1 })),
  tin: () => M('tin', () => std({ map: TX.brushedSteelTexture(37, true), color: 0xd4d6d8, roughness: 0.3, metalness: 0.9 })),
  label: () => M('label', () => std({ map: TX.paintedMetalTexture([182, 40, 34]), roughness: 0.5, metalness: 0.2 })),
  wire: () => M('wire', () => std({ color: 0x8c8f93, roughness: 0.35, metalness: 0.9 })),
  cable: () => M('cable', () => std({ color: 0x161616, roughness: 0.7 })),
  orange: () => M('orange', () => std({ color: 0xe0661a, roughness: 0.55 })),
  white: () => M('white', () => std({ color: 0xe9e7e0, roughness: 0.55 })),
  cream: () => M('cream', () => std({ color: 0xf0e6c8, roughness: 0.5, emissive: 0x2a2416, emissiveIntensity: 0.4 })),
  plastic: () => M('plastic', () => std({ color: 0xeeeeea, roughness: 0.62 })),
  blue: () => M('blue', () => std({ color: 0x2a5fa8, roughness: 0.55 })),
  tape: () => M('tape', () => std({ color: 0x8e9193, roughness: 0.75, metalness: 0.2 })),
  brass: () => M('brass', () => std({ color: 0xb08a3a, roughness: 0.32, metalness: 0.85 })),
  alu: () => M('alu', () => std({ color: 0xb8bcc0, roughness: 0.35, metalness: 0.8 })),
  dirt: () => M('dirt', () => std({ color: 0x4a3a28, roughness: 1 })),
  leaves: () => M('leaves', () => std({ map: TX.leafLitterTexture(4), color: 0xb0a080, roughness: 1, side: THREE.DoubleSide })),
  twig: () => M('twig', () => std({ map: TX.barkTexture('oak'), color: 0x7a6a58, roughness: 0.95 })),
  brick: () => M('brick', () => std({ map: TX.concreteTexture(0.8), color: 0x9a8a7a, roughness: 0.95 })),
  cloth: () => M('cloth', () => std({ map: TX.canvasClothTexture([200, 194, 176]), roughness: 0.95 })),
  water: () => M('water', () => std({ color: 0x4a8ac0, roughness: 0.1, transparent: true, opacity: 0.75 })),
  glass: () => M('glass', () => std({ color: 0xcfe2ec, roughness: 0.1, transparent: true, opacity: 0.35 })),
  cell: () => M('cell', () => std({ map: cellTexture(), roughness: 0.22, metalness: 0.35 })),
  hole: () => M('hole', () => new THREE.MeshBasicMaterial({ map: holeTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })),
  splat: () => M('splat', () => new THREE.MeshBasicMaterial({ map: TX.bloodTexture(3), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, color: 0x9a9a9a })),
};
const glowMat = (c, e) => std({ color: c, emissive: e, emissiveIntensity: 0, roughness: 0.25 });
function cellTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 384; const g = c.getContext('2d');
  g.fillStyle = '#c9ccd0'; g.fillRect(0, 0, 256, 384);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 10; j++) {
    const x = 6 + i * 41.5, y = 6 + j * 37.5, gr = g.createLinearGradient(x, y, x + 38, y + 34);
    gr.addColorStop(0, '#1d2f5c'); gr.addColorStop(0.5, '#14244a'); gr.addColorStop(1, '#1a2b56'); g.fillStyle = gr; g.fillRect(x, y, 38, 34);
    g.strokeStyle = 'rgba(190,200,215,.55)'; g.lineWidth = 0.7; for (const f of [0.33, 0.66]) { g.beginPath(); g.moveTo(x + 38 * f, y); g.lineTo(x + 38 * f, y + 34); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(x, y, 38, 4);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function holeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 8, 64, 64, 63); gr.addColorStop(0, 'rgba(4,3,2,1)'); gr.addColorStop(0.62, 'rgba(14,10,6,.98)'); gr.addColorStop(0.8, 'rgba(60,44,28,.85)'); gr.addColorStop(1, 'rgba(70,52,34,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 200; i++) { const a = Math.random() * 6.28, r = 40 + Math.random() * 22; g.fillStyle = `rgba(${80 + Math.random() * 40},${60 + Math.random() * 30},40,${Math.random() * 0.5})`; g.fillRect(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function dialTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#f2eee2'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
  g.lineWidth = 6; for (const [a0, a1, col] of [[Math.PI * 1.15, Math.PI * 1.35, '#c8281e'], [Math.PI * 1.35, Math.PI * 1.85, '#2a2a2a']]) { g.strokeStyle = col; g.beginPath(); g.arc(64, 70, 46, a0, a1); g.stroke(); }
  g.fillStyle = '#c8281e'; g.font = 'bold 22px Helvetica, sans-serif'; g.textAlign = 'center'; g.fillText('E', 26, 64); g.fillStyle = '#1a1a1a'; g.fillText('F', 102, 64); g.font = 'bold 13px Helvetica'; g.fillText('FUEL', 64, 104);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function clockTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#fbf6e8'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill(); g.strokeStyle = '#222'; g.lineWidth = 3;
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; g.beginPath(); g.moveTo(64 + Math.sin(a) * 50, 64 - Math.cos(a) * 50); g.lineTo(64 + Math.sin(a) * 58, 64 - Math.cos(a) * 58); g.stroke(); }
  g.lineWidth = 5; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + 26, 64 - 18); g.stroke(); g.lineWidth = 3; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 - 8, 64 - 44); g.stroke();
  g.strokeStyle = '#c8281e'; g.lineWidth = 2; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + 40, 64 + 22); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let LCD = null;
function lcdTexture() {
  if (LCD) return LCD;
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; LCD = { c, t: new THREE.CanvasTexture(c), ch: -1 };
  LCD.t.colorSpace = THREE.SRGBColorSpace; drawLCD(19); return LCD;
}
function drawLCD(ch) {
  const L = LCD; if (!L || L.ch === ch) return; L.ch = ch; const g = L.c.getContext('2d');
  g.fillStyle = '#1a0503'; g.fillRect(0, 0, 128, 64); g.fillStyle = 'rgba(255,40,20,.12)'; g.font = 'bold 50px Courier New, monospace'; g.textAlign = 'center'; g.fillText('88', 64, 52);
  g.fillStyle = '#ff3a1e'; g.shadowColor = '#ff2010'; g.shadowBlur = 8; g.fillText(String(ch).padStart(2, '0'), 64, 52); g.shadowBlur = 0; L.t.needsUpdate = true;
}
function labelTex(lines, bg, fg) { try { return TX.labelTexture(lines, bg, fg, 256, 96, 'bold 30px Helvetica'); } catch { return null; } }

function kit() {
  const parts = new Map();
  const put = (g, m) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); if (!parts.has(m)) parts.set(m, []); parts.get(m).push(g); };
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz)));
    put(g, m);
  };
  const rod = (a, b, r, m, n = 8) => {
    const d = V().subVectors(b, a), L = d.length(), g = new THREE.CylinderGeometry(r, r, L, n).toNonIndexed();
    g.applyMatrix4(new THREE.Matrix4().compose(V().addVectors(a, b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1)));
    put(g, m);
  };
  const done = (into = new THREE.Group(), shadow = !LOW) => { for (const [m, list] of parts) { const g = mergeGeometries(list, false); if (!g) continue; g.computeBoundingSphere(); const me = new THREE.Mesh(g, m); me.castShadow = shadow; me.receiveShadow = true; into.add(me); } parts.clear(); return into; };
  return { add, rod, done };
}
const RB = {};
const rb = (w, h, d, r = 0.02, s = 2) => { const k = [w, h, d, r, s].join(); return RB[k] || (RB[k] = new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001))); };
const cy = (rt, rb2, h, n = 14, open = false) => new THREE.CylinderGeometry(rt, rb2, h, n, 1, open);
const sph = (r, n = 10) => new THREE.SphereGeometry(r, n, Math.max(6, n * 0.7 | 0));
const cone = (r, h, n = 8) => new THREE.ConeGeometry(r, h, n);

// ---- the portable generator: a wheeled black frame, a yellow tank with a fuel gauge, the engine, the outlet panel
function buildGen() {
  const K = kit(), F = mat.frame(), X = 0.31, Zf = 0.23, Y0 = 0.08, Y1 = 0.52;
  for (const z of [-Zf, Zf]) { K.rod(V(-X, Y0, z), V(X, Y0, z), 0.017, F); K.rod(V(-X, Y1, z), V(X, Y1, z), 0.017, F); K.rod(V(-X, Y0, z), V(-X, Y1, z), 0.017, F); K.rod(V(X, Y0, z), V(X, Y1, z), 0.017, F); }
  for (const x of [-X, X]) { K.rod(V(x, Y0, -Zf), V(x, Y0, Zf), 0.017, F); K.rod(V(x, Y1, -Zf), V(x, Y1, Zf), 0.017, F); }
  for (const x of [-X, X]) for (const z of [-Zf, Zf]) for (const y of [Y0, Y1]) K.add(sph(0.021, 8), F, x, y, z);
  // the folding handle (the pulling end) and the wheels (the other end)
  for (const z of [-Zf, Zf]) { K.rod(V(-X, Y1, z), V(-X - 0.2, Y1 + 0.2, z * 0.92), 0.015, F); }
  K.rod(V(-X - 0.2, Y1 + 0.2, -Zf * 0.92), V(-X - 0.2, Y1 + 0.2, Zf * 0.92), 0.017, F);
  K.add(cy(0.022, 0.022, 0.3, 10), mat.rubber(), -X - 0.2, Y1 + 0.2, 0, Math.PI / 2, 0, 0);   // the grip
  for (const z of [-Zf - 0.06, Zf + 0.06]) {
    K.add(new THREE.TorusGeometry(0.095, 0.032, 8, 18), mat.rubber(), X - 0.02, 0.128, z);
    K.add(cy(0.07, 0.07, 0.05, 14), mat.yellow(), X - 0.02, 0.128, z, Math.PI / 2, 0, 0);
    K.add(cy(0.025, 0.025, 0.07, 10), mat.steel(), X - 0.02, 0.128, z, Math.PI / 2, 0, 0);
  }
  K.rod(V(X - 0.02, 0.128, -Zf - 0.06), V(X - 0.02, 0.128, Zf + 0.06), 0.012, mat.steel());
  for (const z of [-Zf, Zf]) K.add(rb(0.07, 0.07, 0.06, 0.015), mat.rubber(), -X + 0.03, 0.035, z);   // the feet
  K.add(rb(0.5, 0.16, 0.36, 0.06, 3), mat.yellow(), -0.01, 0.47, 0);   // the tank
  K.add(cy(0.04, 0.04, 0.035, 14), mat.rubber(), 0.13, 0.565, 0.06);   // filler cap
  K.add(cy(0.052, 0.052, 0.014, 18), mat.dark(), -0.1, 0.552, -0.06);   // the gauge's bezel
  K.add(rb(0.22, 0.24, 0.24, 0.03), mat.engine(), -0.12, 0.25, -0.01);   // engine
  for (let i = 0; i < 6; i++) K.add(rb(0.2, 0.006, 0.25, 0.002, 1), mat.engine(), -0.12, 0.32 + i * 0.012, -0.01);
  K.add(cy(0.095, 0.095, 0.05, 18), mat.rubber(), -0.255, 0.24, 0.02, 0, 0, Math.PI / 2);   // recoil starter
  K.add(rb(0.02, 0.025, 0.09, 0.008), mat.rubber(), -0.29, 0.33, 0.02);
  K.add(cy(0.11, 0.11, 0.2, 18), mat.dark(), 0.15, 0.24, -0.02, 0, 0, Math.PI / 2);   // alternator
  for (let i = 0; i < 5; i++) K.add(rb(0.012, 0.012, 0.13, 0.003, 1), mat.rubber(), 0.26, 0.18 + i * 0.028, -0.02);
  K.add(rb(0.3, 0.17, 0.02, 0.008), mat.steel(), 0.08, 0.27, 0.215);   // the panel
  for (const x of [0.01, 0.09]) { K.add(rb(0.055, 0.065, 0.014, 0.008), mat.rubber(), x, 0.26, 0.228); K.add(rb(0.008, 0.016, 0.004, 0.002, 1), mat.steel(), x - 0.012, 0.265, 0.236); K.add(rb(0.008, 0.016, 0.004, 0.002, 1), mat.steel(), x + 0.012, 0.265, 0.236); }
  K.add(rb(0.026, 0.034, 0.02, 0.004), mat.label(), 0.17, 0.3, 0.228);   // breaker
  K.add(rb(0.05, 0.026, 0.01, 0.004), mat.dark(), 0.17, 0.235, 0.228);   // hour meter
  K.add(cy(0.05, 0.05, 0.22, 14), mat.steel(), -0.08, 0.4, -0.19, 0, 0, Math.PI / 2); K.add(rb(0.24, 0.1, 0.012, 0.004), F, -0.08, 0.42, -0.245);   // muffler + heat shield
  K.add(cy(0.014, 0.014, 0.06, 8), mat.dark(), 0.05, 0.4, -0.215, Math.PI / 2, 0, 0);
  const g = K.done();
  const lbl = labelTex(['3500 W', 'PORTABLE GENERATOR'], '#1a1a1a', '#f0c030');
  if (lbl) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.075), std({ map: lbl, roughness: 0.5 })); l.position.set(-0.01, 0.47, 0.181); g.add(l); }
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.044, 20), std({ map: dialTexture(), roughness: 0.3 })); dial.rotation.x = -Math.PI / 2; dial.position.set(-0.1, 0.5605, -0.06); g.add(dial);
  const needle = new THREE.Group(); needle.name = 'needle'; needle.position.set(-0.1, 0.562, -0.054);
  const nm = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.002, 0.036).translate(0, 0, -0.016), std({ color: 0xc8281e, roughness: 0.4 })); needle.add(nm); g.add(needle);
  const led = new THREE.Mesh(sph(0.007, 8), glowMat(0x3a6a3a, 0x40ff60)); led.name = 'led'; led.position.set(0.17, 0.205, 0.226); g.add(led);
  return g;
}
// ---- a bear trap: a base plate with a pan, two toothed jaws on hinges, the springs, a chain to a stake
function jaw() {
  const K = kit(), st = mat.rust();
  K.add(new THREE.TorusGeometry(0.155, 0.009, 6, 24, Math.PI), st, 0, 0, 0);
  for (let i = 1; i < 12; i++) { const a = i / 12 * Math.PI; K.add(cone(0.009, 0.034, 5), mat.steel(), Math.cos(a) * 0.14, Math.sin(a) * 0.14, 0, 0, 0, a + Math.PI / 2); }
  return K.done(new THREE.Group());
}
function buildTrap() {
  const K = kit(), st = mat.rust();
  K.add(rb(0.44, 0.014, 0.05, 0.005), st, 0, 0.012, 0); K.add(rb(0.05, 0.014, 0.36, 0.005), st, 0, 0.012, 0);
  K.add(cy(0.05, 0.05, 0.01, 16), mat.steel(), 0, 0.026, 0);   // the pan
  for (const e of [-1, 1]) { K.add(rb(0.12, 0.012, 0.045, 0.005), st, e * 0.27, 0.02, 0); K.add(new THREE.TorusGeometry(0.028, 0.007, 6, 12), st, e * 0.2, 0.02, 0, 0, Math.PI / 2, 0); }   // the leaf springs, their eyes round the hinge
  for (let i = 0; i < 6; i++) K.add(new THREE.TorusGeometry(0.016, 0.0045, 5, 10), mat.dark(), 0.27 + i * 0.026, 0.008, 0.02 + i * 0.012, Math.PI / 2, 0, i % 2 ? Math.PI / 2 : 0);   // chain
  K.add(cy(0.014, 0.01, 0.12, 8), mat.dark(), 0.43, 0.04, 0.09); K.add(cy(0.022, 0.022, 0.012, 10), mat.dark(), 0.43, 0.1, 0.09);   // the stake (mostly in the ground)
  const g = K.done();
  const a = jaw(), b = jaw(); a.name = 'jawA'; b.name = 'jawB'; a.position.y = b.position.y = 0.02; g.add(a, b);
  const sp = new THREE.Mesh(new THREE.CircleGeometry(0.32, 18), mat.splat()); sp.rotation.x = -Math.PI / 2; sp.position.y = 0.006; sp.name = 'blood'; sp.visible = false; g.add(sp);
  return g;
}
// ---- a spike strip: two boards with rows of nails driven up through them
function buildSpike() {
  const K = kit(), w = mat.wood(), n = mat.wire();
  for (const z of [-0.085, 0.085]) K.add(rb(1.7, 0.035, 0.15, 0.008), w, 0, 0.018, z, 0, (z > 0 ? 0.01 : -0.008), 0);
  K.add(rb(0.06, 0.04, 0.34, 0.006), w, -0.7, 0.04, 0); K.add(rb(0.06, 0.04, 0.34, 0.006), w, 0.7, 0.04, 0);   // the cleats that hold them together
  const cols = LOW ? 12 : 20;
  for (let i = 0; i < cols; i++) for (const z of [-0.12, -0.05, 0.05, 0.12]) {
    const x = -0.78 + i * (1.56 / (cols - 1)) + (z > 0 ? 0.02 : 0), lean = (Math.sin(i * 7.3 + z * 40) * 0.12);
    K.add(cy(0.0035, 0.0035, 0.05, 5), n, x, 0.06, z, lean, 0, lean * 0.6); K.add(cone(0.0035, 0.012, 5), n, x + lean * 0.015, 0.091, z - lean * 0.03, lean, 0, lean * 0.6);
  }
  const g = K.done();
  const sp = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.5), mat.splat()); sp.rotation.x = -Math.PI / 2; sp.position.y = 0.04; sp.name = 'blood'; sp.visible = false; g.add(sp);
  return g;
}
// ---- the tin-can tripwire: two stakes, a wire at ankle height, a line of cans with pebbles in them
function can1() {
  const K = kit();
  K.add(cy(0.036, 0.036, 0.1, 12, true), mat.tin(), 0, -0.05, 0); K.add(cy(0.0365, 0.0365, 0.05, 12, true), mat.label(), 0, -0.055, 0);
  K.add(cy(0.036, 0.036, 0.003, 12), mat.tin(), 0, -0.1, 0); K.rod(V(0, 0, 0), V(0, 0.09, 0), 0.0016, mat.cable(), 4);
  return K.done(new THREE.Group(), false);
}
function buildCans() {
  const K = kit();
  for (const e of [-1.2, 1.2]) { K.add(cy(0.025, 0.02, 0.62, 7), mat.stake(), e, 0.24, 0); K.add(cone(0.02, 0.08, 7), mat.stake(), e, -0.1, 0, Math.PI, 0, 0); K.add(cy(0.028, 0.028, 0.03, 8), mat.cable(), e, 0.48, 0); }
  K.rod(V(-1.2, 0.14, 0), V(1.2, 0.14, 0), 0.0022, mat.wire(), 4);   // the trip wire
  K.rod(V(-1.2, 0.48, 0), V(0, 0.44, 0), 0.002, mat.cable(), 4); K.rod(V(0, 0.44, 0), V(1.2, 0.48, 0), 0.002, mat.cable(), 4);   // the line the cans hang from (sagging)
  for (const e of [-1.2, 1.2]) K.rod(V(e, 0.14, 0), V(e * 0.98, 0.46, 0), 0.0015, mat.wire(), 4);
  const g = K.done(); const cs = [];
  for (let i = 0; i < 5; i++) { const c = can1(); const x = -0.5 + i * 0.25; c.position.set(x, 0.445 + Math.abs(x) * 0.03 - 0.09, 0); c.userData.x = x; g.add(c); cs.push(c); }
  g.userData.cans = cs;
  return g;
}
// ---- the noise-maker: an alarm clock taped to a coffee can on a stake; a blinking light
function buildDecoy() {
  const K = kit();
  K.add(cy(0.018, 0.014, 0.3, 7), mat.stake(), 0, 0.1, 0); K.add(cone(0.014, 0.05, 7), mat.stake(), 0, -0.07, 0, Math.PI, 0, 0);
  K.add(cy(0.068, 0.068, 0.17, 16, true), mat.tin(), 0, 0.33, 0); K.add(cy(0.068, 0.068, 0.004, 16), mat.tin(), 0, 0.248, 0); K.add(cy(0.0685, 0.0685, 0.07, 16, true), mat.blue(), 0, 0.33, 0);
  K.add(cy(0.071, 0.071, 0.03, 16, true), mat.tape(), 0, 0.36, 0);   // duct tape round it
  K.add(cy(0.058, 0.058, 0.04, 18), mat.label(), 0, 0.46, 0.0, Math.PI / 2, 0, 0);   // the clock's case, its face toward +z
  for (const e of [-1, 1]) { K.add(sph(0.026, 10), mat.steel(), e * 0.035, 0.52, 0, 0, 0, 0, 1, 0.7, 1); K.rod(V(e * 0.04, 0.42, 0), V(e * 0.055, 0.395, 0.01), 0.004, mat.dark(), 4); }
  const g = K.done();
  const f = new THREE.Mesh(new THREE.CircleGeometry(0.05, 20), std({ map: clockTexture(), roughness: 0.3 })); f.position.set(0, 0.46, 0.021); g.add(f);
  const hm = new THREE.Group(); hm.name = 'hammer'; hm.position.set(0, 0.5, 0); const HK = kit(); HK.rod(V(0, 0, 0), V(0, 0.03, 0), 0.003, mat.dark(), 4); HK.add(sph(0.007, 6), mat.dark(), 0, 0.032, 0); HK.done(hm, false); g.add(hm);
  const led = new THREE.Mesh(sph(0.009, 8), glowMat(0x5a1a1a, 0xff2a10)); led.name = 'led'; led.position.set(0.045, 0.3, 0.06); g.add(led);
  return g;
}
// ---- the stake pit: a dark hole ringed with dug earth, stakes pointing up; a cover of sticks and leaves over it
function buildPit() {
  const K = kit();
  const ring = new THREE.TorusGeometry(0.7, 0.07, 6, 22); K.add(ring, mat.dirt(), 0, 0.0, 0, Math.PI / 2, 0, 0, 1, 1, 0.45);
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + 0.3, r = i % 3 === 0 ? 0 : 0.32 + (i % 2) * 0.12, h = 0.22 + (i % 3) * 0.06; K.add(cy(0.016, 0.02, h, 6), mat.stake(), Math.cos(a) * r, -h / 2 + 0.06, Math.sin(a) * r, Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12); K.add(cone(0.016, 0.07, 6), mat.tip(), Math.cos(a) * r + Math.cos(a) * 0.004, 0.095, Math.sin(a) * r + Math.sin(a) * 0.004, Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12); }
  const g = K.done();
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.75, 24), mat.hole()); hole.rotation.x = -Math.PI / 2; hole.position.y = 0.014; hole.renderOrder = 2; g.add(hole);
  for (const o of g.children) if (o.material === mat.stake() || o.material === mat.tip()) o.userData.stk = true;   /* (the stakes show once the cover's gone) */
  const cover = new THREE.Group(); cover.name = 'cover';
  const C = kit(); for (let i = 0; i < 6; i++) { const a = i * 0.52 + 0.2; C.rod(V(Math.cos(a) * 0.82, 0.03, Math.sin(a) * 0.82), V(-Math.cos(a) * 0.82, 0.035, -Math.sin(a) * 0.82), 0.012, mat.twig(), 5); }
  const mt = new THREE.CircleGeometry(0.78, 18); { const p = mt.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, -0.02 * (1 - (x * x + y * y) / 0.6) + Math.sin(x * 9 + y * 7) * 0.006); } mt.computeVertexNormals(); }
  C.add(mt, mat.leaves(), 0, 0.05, 0, -Math.PI / 2, 0, 0); C.done(cover, false); g.add(cover);
  const sp = new THREE.Mesh(new THREE.CircleGeometry(0.5, 16), mat.splat()); sp.rotation.x = -Math.PI / 2; sp.position.y = 0.018; sp.name = 'blood'; sp.visible = false; sp.renderOrder = 3; g.add(sp);
  return g;
}
// ---- the floodlight: a tripod and mast, an LED head with cooling fins and a motion sensor, a battery box at its foot
function buildFlood() {
  const K = kit(), F = mat.frame();
  for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283 + 0.5; K.rod(V(Math.cos(a) * 0.34, 0.01, Math.sin(a) * 0.34), V(0, 0.95, 0), 0.012, F, 6); K.add(rb(0.04, 0.02, 0.04, 0.006), mat.rubber(), Math.cos(a) * 0.34, 0.01, Math.sin(a) * 0.34); }
  K.rod(V(0, 0.9, 0), V(0, 2.0, 0), 0.017, mat.alu(), 8); K.add(cy(0.03, 0.03, 0.06, 10), F, 0, 0.95, 0); K.add(cy(0.026, 0.026, 0.05, 10), F, 0, 1.45, 0);
  K.add(rb(0.16, 0.022, 0.03, 0.006), F, 0, 2.0, 0);   // the yoke
  K.add(rb(0.26, 0.17, 0.13, 0.02), mat.dark(), 0.18, 0.09, -0.12);   // the battery box
  K.add(rb(0.12, 0.02, 0.03, 0.008), mat.rubber(), 0.18, 0.19, -0.12);
  const g = K.done();
  const cab = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0.12, 0.15, -0.06), V(0.06, 0.25, -0.03), V(0.025, 0.6, 0.0), V(0.022, 1.9, 0.0), V(0.0, 2.02, -0.05)]), 24, 0.006, 5), mat.cable()); g.add(cab);
  const head = new THREE.Group(); head.name = 'head'; head.position.set(0, 2.06, 0); head.rotation.x = 0.38;
  const H = kit(); H.add(rb(0.3, 0.22, 0.07, 0.015), mat.dark(), 0, 0, 0); for (let i = 0; i < 7; i++) H.add(rb(0.28, 0.004, 0.035, 0.001, 1), mat.dark(), 0, -0.09 + i * 0.03, -0.05);
  H.add(sph(0.03, 10), mat.white(), 0, -0.13, 0.03, 0, 0, 0, 1, 0.8, 1); H.add(rb(0.05, 0.03, 0.04, 0.008), mat.dark(), 0, -0.12, 0.01);   // PIR sensor
  H.done(head);
  const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.18), glowMat(0xe8eef4, 0xf4f8ff)); lens.name = 'lens'; lens.position.z = 0.036; head.add(lens);
  const pir = new THREE.Mesh(sph(0.008, 6), glowMat(0x4a1a1a, 0xff3020)); pir.name = 'pir'; pir.position.set(0.05, -0.12, 0.035); head.add(pir);
  g.add(head);
  return g;
}
// ---- the CB base station: a chassis with a faceplate, a red LED channel readout, an S-meter, a hand mic, a whip aerial
function buildCB() {
  const K = kit();
  K.add(rb(0.28, 0.075, 0.2, 0.01), mat.dark(), 0, 0.0425, 0); K.add(rb(0.285, 0.08, 0.012, 0.005), mat.steel(), 0, 0.0425, 0.104);
  for (const [x, r] of [[-0.105, 0.014], [-0.07, 0.012], [0.095, 0.016]]) { K.add(cy(r, r, 0.016, 14), mat.rubber(), x, 0.045, 0.118, Math.PI / 2, 0, 0); K.add(cy(r * 0.3, r * 0.3, 0.017, 6), mat.steel(), x, 0.045, 0.119, Math.PI / 2, 0, 0); }
  for (const x of [-0.13, 0.13]) K.add(rb(0.02, 0.015, 0.2, 0.004), mat.rubber(), x, 0.004, 0);
  K.add(rb(0.035, 0.05, 0.02, 0.006), mat.dark(), 0.15, 0.05, 0.06);   // the mic clip
  K.add(rb(0.06, 0.1, 0.035, 0.016), mat.dark(), 0.18, 0.06, 0.06); K.add(rb(0.02, 0.015, 0.01, 0.004), mat.rubber(), 0.165, 0.08, 0.078);   // the mic
  K.add(cy(0.04, 0.045, 0.012, 16), mat.dark(), -0.08, 0.087, -0.06); K.add(cy(0.008, 0.008, 0.05, 6), mat.steel(), -0.08, 0.115, -0.06);   // the aerial's magnet base and spring
  K.rod(V(-0.08, 0.13, -0.06), V(-0.08, 1.0, -0.06), 0.003, mat.steel(), 4); K.add(sph(0.006, 6), mat.steel(), -0.08, 1.0, -0.06);
  const g = K.done();
  const coil = []; for (let i = 0; i <= 60; i++) { const t = i / 60, a = t * Math.PI * 18; coil.push(V(0.14 - t * 0.04 + Math.cos(a) * 0.008, 0.03 + Math.sin(t * Math.PI) * 0.02 + Math.sin(a) * 0.008, 0.05 - t * 0.02)); }
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 120, 0.0025, 4), mat.cable()));
  const L = lcdTexture(); const disp = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.032), std({ map: L.t, emissive: 0xffffff, emissiveMap: L.t, emissiveIntensity: 0, roughness: 0.3 })); disp.name = 'disp'; disp.position.set(-0.02, 0.05, 0.111); g.add(disp);
  const sm = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.03), mat.cream()); sm.position.set(0.04, 0.05, 0.111); g.add(sm);
  const nd = new THREE.Mesh(new THREE.BoxGeometry(0.0015, 0.026, 0.001).translate(0, 0.012, 0), std({ color: 0x111111 })); nd.name = 'smeter'; nd.position.set(0.04, 0.037, 0.112); nd.rotation.z = 0.6; g.add(nd);
  const led = new THREE.Mesh(sph(0.004, 6), glowMat(0x3a3a1a, 0x60ff40)); led.name = 'led'; led.position.set(-0.125, 0.07, 0.112); g.add(led);
  return g;
}
// ---- the solar panel: blue cells in an aluminium frame on two rails
function buildSolar() {
  const K = kit();
  K.add(rb(1.0, 0.035, 1.6, 0.01), mat.alu(), 0, 0.07, 0);
  for (const x of [-0.32, 0.32]) K.add(rb(0.04, 0.05, 1.5, 0.006), mat.alu(), x, 0.025, 0);
  for (const x of [-0.32, 0.32]) for (const z of [-0.6, 0.6]) K.add(rb(0.07, 0.02, 0.05, 0.004), mat.dark(), x, 0.005, z);
  K.add(rb(0.12, 0.04, 0.09, 0.008), mat.dark(), 0, 0.035, 0.5);   // junction box
  const g = K.done();
  const top = new THREE.Mesh(new THREE.PlaneGeometry(0.97, 1.57), mat.cell()); top.rotation.x = -Math.PI / 2; top.position.y = 0.0885; g.add(top);
  return g;
}
// ---- the water filter: two stacked buckets on bricks, a funnel with a cloth over it, a spigot, a sight tube
function buildFilter() {
  const K = kit();
  for (const x of [-0.11, 0.11]) K.add(rb(0.1, 0.1, 0.2, 0.01), mat.brick(), x, 0.05, 0, 0, 0, 0, 1, 1, 1);
  const prof = [[0, 0], [0.13, 0], [0.135, 0.01], [0.155, 0.32], [0.163, 0.325], [0.16, 0.335], [0.145, 0.335], [0.125, 0.01], [0, 0.01]].map(([r, y]) => new THREE.Vector2(r, y));
  const b = new THREE.LatheGeometry(prof, LOW ? 14 : 22);
  K.add(b, mat.plastic(), 0, 0.1, 0); K.add(b, mat.blue(), 0, 0.43, 0, 0, 0, 0, 0.98, 1, 0.98);
  for (const y of [0.42, 0.76]) K.add(new THREE.TorusGeometry(0.15, 0.004, 4, 20), mat.wire(), 0, y, 0, Math.PI / 2, 0, 0);
  K.add(cy(0.16, 0.16, 0.012, 22), mat.blue(), 0, 0.772, 0);   // the lid
  K.add(new THREE.ConeGeometry(0.11, 0.1, 16, 1, true), mat.orange(), 0, 0.84, 0, Math.PI, 0, 0);   // funnel
  K.add(cy(0.12, 0.112, 0.006, 16), mat.cloth(), 0, 0.888, 0); K.add(new THREE.TorusGeometry(0.115, 0.004, 4, 18), mat.cable(), 0, 0.87, 0, Math.PI / 2, 0, 0);   // cloth over it, tied on
  K.add(cy(0.012, 0.012, 0.06, 8), mat.brass(), 0, 0.16, 0.16, Math.PI / 2, 0, 0); K.add(rb(0.05, 0.01, 0.012, 0.003), mat.label(), 0, 0.18, 0.185);
  K.add(cy(0.008, 0.008, 0.26, 6, true), mat.glass(), 0.09, 0.27, 0.12);
  const g = K.done();
  const lbl = labelTex(['CLEAN', 'WATER'], '#f4f1e6', '#1d4f8a'); if (lbl) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.05), std({ map: lbl, roughness: 0.6, transparent: true })); l.position.set(-0.03, 0.3, 0.147); l.rotation.y = -0.2; g.add(l); }
  const lv = new THREE.Mesh(cy(0.006, 0.006, 0.25, 6), mat.water()); lv.geometry.translate(0, 0.125, 0); lv.position.set(0.09, 0.145, 0.12); lv.name = 'level'; lv.scale.y = 0.01; g.add(lv);
  const dr = new THREE.Mesh(sph(0.006, 6), mat.water()); dr.name = 'drop'; dr.position.set(0, 0.14, 0.19); dr.visible = false; g.add(dr);
  return g;
}
const BUILD = { gen: buildGen, trap: buildTrap, spike: buildSpike, cans: buildCans, decoy: buildDecoy, pit: buildPit, flood: buildFlood, cb: buildCB, solar: buildSolar, filter: buildFilter };
const PROTO = {};
function model(k) {
  const p = PROTO[k] || (PROTO[k] = BUILD[k]());
  const g = p.clone(true);
  g.traverse(o => { if (o.isMesh && o.material && o.material.emissive && (o.name === 'led' || o.name === 'lens' || o.name === 'pir' || o.name === 'disp')) o.material = o.material.clone(); });
  // (the cans hang on their own: the clone keeps its own list)
  if (k === 'cans') g.userData.cans = g.children.filter(o => o.userData.x != null);
  g.userData.k = k;
  return g;
}
// the see-through copy you walk into place
const GHOST_OK = std({ color: 0x9dffb0, transparent: true, opacity: 0.32, depthWrite: false, emissive: 0x2fa046, emissiveIntensity: 0.9, roughness: 0.4 });
const GHOST_NO = std({ color: 0xff7a66, transparent: true, opacity: 0.32, depthWrite: false, emissive: 0x8a2418, emissiveIntensity: 0.9, roughness: 0.4 });
const GHOST_EDGE = new THREE.LineBasicMaterial({ color: 0xbfffc8, transparent: true, opacity: 0.85, depthWrite: false });
function ghostOf(k) {
  const g = model(k), add = [];
  g.traverse(o => { if (o.isMesh) { o.material = GHOST_OK; o.castShadow = false; o.receiveShadow = false; o.renderOrder = 5; if (o.geometry && o.geometry.attributes.position.count < 6000) add.push(o); } });
  for (const o of add) { try { const l = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 35), GHOST_EDGE); l.renderOrder = 6; l.userData.ghostEdge = true; o.add(l); } catch { } }
  // a ring on the ground: the footprint
  const D = DEF[k], ring = new THREE.Mesh(new THREE.RingGeometry(Math.max(D.hx, D.hz) + 0.05, Math.max(D.hx, D.hz) + 0.1, 32), GHOST_OK); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; ring.renderOrder = 5; g.add(ring);
  return g;
}

// ================================================================ the things in the world (from the state)
const VIS = new Map();   // id → { g, box, key, k, ... }
let worldRef = null, runRef = null;
function dropVis(id) {
  const v = VIS.get(id); if (!v) return; VIS.delete(id);
  if (!v.carried) v.g.removeFromParent();
  if (v.cable) { v.cable.removeFromParent(); v.cable.geometry.dispose(); }
  boxOff(v);
}
function boxOff(v) { const W = A.world; if (v.box && W) { v.box.off = true; try { W.moveBox(v.box, v.box.x, v.box.z, v.box.yaw); } catch { } const i = W.boxes.indexOf(v.box); if (i >= 0) W.boxes.splice(i, 1); } v.box = null; }
function boxOn(v, it) {
  const D = DEF[it.k], W = A.world; if (!D.solid || !W) return;
  const box = { x: it.x, z: it.z, hx: D.hx * (it.k === 'flood' ? 0.45 : 1), hz: D.hz * (it.k === 'flood' ? 0.45 : 1), yaw: it.yaw, c: Math.cos(it.yaw), s: Math.sin(it.yaw), y0: it.y, y1: it.y + D.h, mat: D.mat || 'wood', r: Math.hypot(D.hx, D.hz), baseItem: it.k };
  W.boxes.push(box); try { W.moveBox(box, it.x, it.z, it.yaw); } catch (e) { console.error('[base] box', e); }
  v.box = box;
}
function clearVis() { for (const id of [...VIS.keys()]) dropVis(id); stopPlacing(); for (const s of LOOPS.values()) s.stop(0.2); LOOPS.clear(); HOLD.clear(); }
function sync() {
  const scene = A.scene; if (!scene) return;
  const L = live() ? ST.it : {};
  for (const id of [...VIS.keys()]) if (!L[id]) { const v = VIS.get(id); if (v.carried && CARRY.held() && CARRY.held().mesh === v.g) continue; dropVis(id); }
  for (const id in L) {
    const it = L[id], key = [it.x, it.z, it.y, it.yaw, it.tl, it.by].join();
    let v = VIS.get(id);
    if (v && v.key === key) continue;
    if (!v) { const g = model(it.k); scene.add(g); v = { g, k: it.k, id, key: null, anim: 0, shake: 0, swing: 0 }; VIS.set(id, v); applyArmed(v, it, true); }
    v.key = key;
    if (v.carried) { if (it.by) continue; v.carried = false; if (v.g.parent !== scene) scene.attach(v.g); }
    boxOff(v);
    v.g.visible = !it.by;
    if (it.by) continue;
    v.g.position.set(it.x, it.y, it.z);
    if (it.k === 'solar') { v.g.rotation.set(it.tl || 0, it.yaw, 0, 'YXZ'); }
    else v.g.rotation.set(0, it.yaw, 0);
    boxOn(v, it);
    if (it.k === 'gen') genCable(v, it);
  }
}
// armed / sprung: the jaws open or shut, the cover over the pit, the cans hanging still
function applyArmed(v, it, snapNow) {
  v.armed = !!it.armed; v.anim = snapNow ? 1 : 0;
  const g = v.g;
  if (it.k === 'trap') { const a = g.getObjectByName('jawA'), b = g.getObjectByName('jawB'); if (snapNow) { a.rotation.x = it.armed ? Math.PI / 2 : 0.07; b.rotation.x = it.armed ? -Math.PI / 2 : -0.07; } }
  if (it.k === 'pit') { const c = g.getObjectByName('cover'); if (snapNow && c) { c.visible = !!it.armed; c.position.y = 0; c.rotation.set(0, 0, 0); c.scale.setScalar(1); } for (const o of g.children) if (o.userData.stk) o.visible = !it.armed; }
  const bl = g.getObjectByName('blood'); if (bl) bl.visible = !!it.blood;
}
// the cable from a generator to the house it powers (out of the socket, along the ground to the wall)
function genCable(v, it) {
  if (v.cable) { v.cable.removeFromParent(); v.cable.geometry.dispose(); v.cable = null; }
  const H = genHouse(it), W = A.world; if (!H || !W || W.houseAt(it.x, it.z, it.y + 0.4) === H) return;
  const c = Math.cos(H.yaw), s = Math.sin(H.yaw), dx = it.x - H.x, dz = it.z - H.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
  const qx = clamp(lx, -H.hw + 0.3, H.hw - 0.3), qz = clamp(lz, -H.hd + 0.3, H.hd - 0.3);
  let wx, wz; if (Math.abs(lx) - H.hw > Math.abs(lz) - H.hd) { wx = Math.sign(lx) * H.hw; wz = qz; } else { wx = qx; wz = Math.sign(lz) * H.hd; }
  const px = H.x + wx * c + wz * s, pz = H.z - wx * s + wz * c;
  const so = { x: it.x + Math.sin(it.yaw) * 0.24 + Math.cos(it.yaw) * 0.01, z: it.z + Math.cos(it.yaw) * 0.24 - Math.sin(it.yaw) * 0.01 };
  const pts = [V(so.x, it.y + 0.26, so.z), V(so.x + (px - so.x) * 0.08, it.y + 0.03, so.z + (pz - so.z) * 0.08)];
  const L = Math.hypot(px - so.x, pz - so.z), n = Math.max(2, Math.min(8, L / 1.2 | 0));
  for (let i = 1; i < n; i++) { const k = 0.08 + i / n * 0.84, wob = Math.sin(i * 2.1 + it.x) * 0.25; pts.push(V(so.x + (px - so.x) * k + (pz - so.z) / L * wob, it.y + 0.02, so.z + (pz - so.z) * k - (px - so.x) / L * wob)); }
  pts.push(V(px + (so.x - px) / L * 0.05, it.y + 0.02, pz + (so.z - pz) / L * 0.05), V(px, it.y + 0.32, pz));
  const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.min(80, n * 8 + 10), 0.008, 5), mat.orange());
  m.receiveShadow = true; A.scene.add(m); v.cable = m;
}

// ================================================================ power: generators, solar, the house you're in
function genHouse(it) {
  const W = A.world; if (!W || !W.houses) return null;
  const at = W.houseAt(it.x, it.z, it.y + 0.4); if (at) return at;
  let best = null, bd = 4.5;
  for (const H of W.houses) {
    if (!H || !(H.hw > 0)) continue;
    const c = Math.cos(H.yaw), s = Math.sin(H.yaw), dx = it.x - H.x, dz = it.z - H.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
    const d = Math.hypot(Math.max(0, Math.abs(lx) - H.hw), Math.max(0, Math.abs(lz) - H.hd)); if (d < bd) { bd = d; best = H; }
  }
  return best;
}
const genRunning = it => it.k === 'gen' && it.on && (it.fuel || 0) > 0.001 && !it.by;
function housePowered(H) {
  if (!H) return false;
  for (const [, it] of items()) {
    if (genRunning(it)) { const v = VIS.get(itId(it)); const GH = v && v.gh !== undefined ? v.gh : genHouse(it); if (GH === H) return true; }
    else if (it.k === 'solar' && (it.ch || 0) > 1 && it.h === H.id) return true;
  }
  return false;
}
const itId = it => { for (const id in ST.it) if (ST.it[id] === it) return id; return null; };
// power for a thing at (x, z): a running generator or a charged panel near enough
function powerAt(x, z) {
  for (const [, it] of items()) {
    if ((genRunning(it) || (it.k === 'solar' && (it.ch || 0) > 1)) && Math.hypot(it.x - x, it.z - z) < GEAR_R) return it.k;
  }
  return null;
}
// the world's power flag: in a power cut, the house you're in still has it if it's on a generator / a panel
let pwHere = false, pwWorld = null;
function hookPower(W) {
  if (pwWorld === W || !W) return; pwWorld = W;
  const d = Object.getOwnPropertyDescriptor(W, 'powerOn'); if (d && d.get) return;
  let raw = W.powerOn;
  try { Object.defineProperty(W, 'powerOn', { configurable: true, enumerable: true, get() { return raw === 0 && pwHere ? 1 : raw; }, set(v) { raw = v; } }); } catch (e) { console.warn('[base] power', e); }
}
let pwT = 0, pwX = 1e9, pwZ = 1e9;   // [w9] integration: the house you're in, looked up when you've moved (not every frame)
function powerFrame() {
  const W = A.world, P = A.P; if (!W || !P || !P.s) { pwHere = false; return; }
  const nowT = performance.now(); if (nowT - pwT < 250 && Math.abs(P.s.pos.x - pwX) + Math.abs(P.s.pos.z - pwZ) < 0.5) return; pwT = nowT; pwX = P.s.pos.x; pwZ = P.s.pos.z; pwHere = false;
  const H = W.houseAt && W.houseAt(P.s.pos.x, P.s.pos.z, (P.s.gy || 0) + 0.5);
  if (H) pwHere = housePowered(H);
}

// ================================================================ placing a thing: the ghost follows you, USE puts it down
let PL = null;   // { k, g, ok, why, x, z, y, yaw, tl, h }
export function startPlacing(k) {
  stopPlacing();
  const D = DEF[k]; if (!D || !A.scene) return false;
  const g = ghostOf(k); A.scene.add(g);
  PL = { k, g, ok: false, why: '', x: 0, z: 0, y: 0, yaw: 0, tl: 0, h: null, t: 0 };
  cancelBtn(true);
  A.think(D.roof ? (A.touch ? 'Walk up to a house: the panel goes on its roof. Tap USE.' : 'Walk up to a house: the panel goes on its roof. E puts it there, Esc cancels.') : A.touch ? `Walk the ${D.name.toLowerCase()} into place, then tap USE.` : `Walk the ${D.name.toLowerCase()} into place, turn to aim it — E puts it down. Esc cancels.`, 3.2);
  return true;
}
export function stopPlacing() { if (!PL) return; PL.g.removeFromParent(); PL.g.traverse(o => { if (o.userData.ghostEdge) o.geometry.dispose(); }); PL = null; cancelBtn(false); }
let cbEl = null;
function cancelBtn(on) {
  if (on && !cbEl) {
    cbEl = document.createElement('button'); cbEl.id = 'bsCancel'; cbEl.innerHTML = '✕ Cancel placing';
    const go = e => { e.preventDefault(); e.stopPropagation(); stopPlacing(); };
    cbEl.addEventListener('click', go); cbEl.addEventListener('touchstart', go, { passive: false });
    document.body.appendChild(cbEl); injectCSS();
  }
  if (!on && cbEl) { cbEl.remove(); cbEl = null; }
}
addEventListener('keydown', e => { if (PL && e.code === 'Escape') { stopPlacing(); e.stopImmediatePropagation(); e.preventDefault(); } }, true);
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
const eyeV = V(), tgV = V(), cdV = V();
// does it fit here? → '' or the reason (y: the floor or the table top it stands on)
function fits(k, x, z, yaw, y, onTable, noLos = false) {
  const W = A.world, D = DEF[k], S = A.P && A.P.s; if (!W || !S) return 'Not here';
  if (D.roof) return '';
  if (!onTable && W.walkable && !W.walkable(x, z) && !W.houseAt(x, z, y + 0.3)) return 'Can\'t put it there';
  if (D.outside) {
    if (W.houseAt(x, z, y + 0.3)) return 'Dig it OUTSIDE — not through a floor';
    const gk = W.groundKind ? W.groundKind(x, z) : 'grass'; if (/road|asphalt|concrete|tile|wood|deck|metal|stone|pave|side/i.test(String(gk))) return 'Can\'t dig here — find soft ground';
  }
  const c = Math.cos(yaw), s = Math.sin(yaw);
  if (!onTable) for (const [px, pz] of [[0, 0], [D.hx, D.hz], [-D.hx, D.hz], [D.hx, -D.hz], [-D.hx, -D.hz]]) {
    const qx = x + px * c + pz * s, qz = z - px * s + pz * c;
    if (W.groundY) { const gy = W.groundY(qx, qz, y + 0.4, true); if (!isFinite(gy) || Math.abs(gy - y) > (D.trap ? 0.12 : 0.18)) return 'The ground isn\'t flat there'; }
  }
  for (const Dr of W.doors || []) {
    if (Math.abs(((Dr.pivot && Dr.pivot.position.y) || 0) - y) > 1.5 || Math.hypot(Dr.x - x, Dr.z - z) > 4) continue;
    const dx = Dr.x - x, dz = Dr.z - z, lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (Math.hypot(Math.max(0, Math.abs(lx) - D.hx), Math.max(0, Math.abs(lz) - D.hz)) < 0.4 + (Dr.w || 0.95) * 0.5) return 'Too close to a door';
  }
  for (const b of W.boxes) {
    if (b.off || b.y1 <= y + 0.05 || b.y0 >= y + Math.max(D.h, 0.3) || Math.abs(b.x - x) > b.r + 2 || Math.abs(b.z - z) > b.r + 2) continue;
    if (b.door && (W.doors || []).some(Dr => Dr.box === b && Dr.open)) continue;
    if (obbOverlap(b, x, z, yaw, D.hx + 0.02, D.hz + 0.02)) return b.baseItem ? 'Something\'s already there' : 'Something\'s in the way';
  }
  for (const [, it] of items()) {
    if (it.by || DEF[it.k].roof || Math.abs(it.y - y) > 1) continue;
    const E = DEF[it.k]; if (obbOverlap({ x: it.x, z: it.z, yaw: it.yaw, hx: E.hx, hz: E.hz }, x, z, yaw, D.hx, D.hz)) return 'Something\'s already there';
  }
  if (W.los && !noLos) { eyeV.set(S.pos.x, (S.gy || 0) + 1.3, S.pos.z); tgV.set(x, y + 0.3, z); if (!W.los(eyeV, tgV)) return 'Something\'s in the way'; }
  return '';
}
// a table top in front of you (for the CB radio): the box under that point with a top at hand height
function tableAt(x, z, fy) {
  const W = A.world; let best = null;
  for (const b of W.boxes) {
    if (b.off || b.door || b.baseItem || b.y1 < fy + 0.4 || b.y1 > fy + 1.25 || b.y0 > fy + 0.2 || Math.abs(b.x - x) > b.r + 0.4 || Math.abs(b.z - z) > b.r + 0.4) continue;
    if (b.hx < 0.18 || b.hz < 0.14) continue;
    const c = b.c ?? Math.cos(b.yaw || 0), s = b.s ?? Math.sin(b.yaw || 0), dx = x - b.x, dz = z - b.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (Math.abs(lx) > b.hx - 0.12 || Math.abs(lz) > b.hz - 0.1) continue;
    if (!best || b.y1 > best.y1) best = b;
  }
  return best;
}
// the roof spot for a solar panel: the roof of the house next to you, on your side, the cells to the sky
function roofSpot(S) {
  const W = A.world; if (!W || !W.roofs) return null;
  let best = null, bd = 9;
  for (const R of W.roofs) {
    if (!R.H || !(R.RX > 1.2) || !(R.RZ > 1.4)) continue;
    const dx = S.pos.x - R.x, dz = S.pos.z - R.z, lx = dx * R.c - dz * R.s, lz = dx * R.s + dz * R.c;
    const d = Math.hypot(Math.max(0, Math.abs(lx) - R.RX), Math.max(0, Math.abs(lz) - R.RZ)); if (d >= bd) continue;
    bd = d; best = { R, lx, lz };
  }
  if (!best) return null;
  const { R } = best, sd = best.lz >= 0 ? 1 : -1;
  const qx = clamp(best.lx, -R.RX + 0.75, R.RX - 0.75), qz = sd * clamp(Math.abs(best.lz) * 0.5 + R.RZ * 0.35, 1.0, R.RZ - 0.95);
  const yaw = Math.atan2(R.s, R.c), wx = R.x + qx * R.c + qz * R.s, wz = R.z - qx * R.s + qz * R.c;
  const y = W.roofY(wx, wz); if (y == null) return null;
  const slope = Math.atan2(R.yR - R.yE, R.RZ);
  return { x: wx, z: wz, y: y + 0.01, yaw, tl: sd * slope, h: R.H.id, why: bd > 6 ? 'Get closer to the house' : '' };
}
function placingFrame(dt) {
  if (!PL) return;
  const P = A.P, S = P && P.s, G = A.G;
  if (!S || !P.alive || !G || G.state === 'title' || G.state === 'dead') { stopPlacing(); return; }
  const D = DEF[PL.k], fwd = G.camYaw ?? S.yaw, fx = Math.sin(fwd), fz = Math.cos(fwd);
  if ((PL.t -= dt) <= 0) {
    PL.t = LOW ? 0.12 : 0.06;
    if (D.roof) {
      const r = roofSpot(S);
      if (r) { Object.assign(PL, r); PL.why = r.why || ''; } else { PL.x = S.pos.x + fx * 1.5; PL.z = S.pos.z + fz * 1.5; PL.y = (S.gy || 0) + 0.02; PL.yaw = fwd; PL.tl = 0; PL.h = null; PL.why = 'It goes on a roof — walk up to a house'; }
      for (const [, it] of items()) if (it.k === 'solar' && Math.hypot(it.x - PL.x, it.z - PL.z) < 1.3) PL.why = 'There\'s a panel there already';
    } else {
      PL.yaw = D.face === 'away' || D.face === 'across' ? fwd : fwd + Math.PI;
      // where the middle of the view meets the ground (you aim where it goes), kept 1–3.5 m in front of you
      let dd = (D.dist || 1) + 0.6; const cam = A.camera, gy0 = S.gy || 0;
      if (cam) { cam.getWorldDirection(cdV); if (cdV.y < -0.04) { const t = (gy0 - cam.position.y) / cdV.y, hx = cam.position.x + cdV.x * t, hz = cam.position.z + cdV.z * t; const along = (hx - S.pos.x) * fx + (hz - S.pos.z) * fz; if (t > 0 && isFinite(along)) dd = along; } }
      dd = clamp(dd, Math.max(0.9, (D.dist || 1) - 0.2), D.table ? 1.3 : 3.5);
      PL.x = S.pos.x + fx * dd; PL.z = S.pos.z + fz * dd; PL.y = gy0;
      let onT = false;
      if (D.table) { const b = tableAt(PL.x, PL.z, PL.y); if (b) { PL.y = b.y1; onT = true; } }
      PL.why = fits(PL.k, PL.x, PL.z, PL.yaw, PL.y, onT);
    }
    PL.ok = !PL.why;
    const m = PL.ok ? GHOST_OK : GHOST_NO; PL.g.traverse(o => { if (o.isMesh) o.material = m; }); GHOST_EDGE.color.setHex(PL.ok ? 0xbfffc8 : 0xffb0a0);
  }
  PL.g.position.set(PL.x, PL.y + 0.01, PL.z);
  if (D.roof) PL.g.rotation.set(PL.tl, PL.yaw, 0, 'YXZ'); else PL.g.rotation.set(0, PL.yaw, 0);
}
export function placeNow(c) {
  if (!PL) return false;
  if (!PL.ok) { A.think(PL.why || 'Not there.', 2); return false; }
  const D = DEF[PL.k]; if (!have(D.item)) { A.think('You haven\'t got one any more.', 2); stopPlacing(); return false; }
  take(D.item);
  const at = { x: PL.x, y: PL.y + 0.2, z: PL.z }, k = PL.k, d = { k, x: PL.x, z: PL.z, y: PL.y, yaw: PL.yaw, tl: PL.tl, h: PL.h };
  stopPlacing();
  const done = () => { ask('place', d); snd(D.trap || k === 'decoy' ? 'act/mp_board' : 'r/metal_fall', at, { n: 2, gain: 0.4, ref: 2 }); if (D.trap) snd('act/mp_lid', at, { n: 2, gain: 0.35, rate: 1.3 }); A.toast(`${D.name} ${D.roof ? 'up on the roof' : D.trap ? 'set' : 'placed'}`, 'good', D.ic); };
  if (c && !D.roof && c.pose) {
    const low = D.trap || k === 'decoy' || (k === 'cb' && d.y < (A.P.s.gy || 0) + 0.3);
    try {
      const h = c.pose(low ? 'crouch' : 'stand', { at: { x: c.S.pos.x, z: c.S.pos.z, y: 0.5, yaw: Math.atan2(d.x - c.S.pos.x, d.z - c.S.pos.z), floorY: c.S.gy || 0 } });
      c.hands(0, V(d.x, d.y + (low ? 0.08 : DEF[k].h * 0.6), d.z), { inT: 0.45, hold: 0.7, out: 0.4, curl: 0.8 });
      if (k === 'pit') { for (let i = 0; i < 4; i++) c.later(() => snd('act/m_scrape', at, { n: 6, gain: 0.5, rate: 0.7 }), 0.3 + i * 0.55); c.later(() => { done(); if (h && h.on) h.leave('done'); }, 2.6); }
      else c.later(() => { done(); if (h && h.on) c.later(() => h.on && h.leave('done'), 0.35); }, 0.9);
      return true;
    } catch (e) { console.warn('[base] place pose', e); }
  }
  done(); return true;
}

// ================================================================ the dead and the traps (the host's dead)
const HOLD = new Map();   // zombie unit → { id, t, x, z, jt } (held by a bear trap / down in a pit)
const COOL = new WeakMap();
let trapT = 0;
function zOK(u) { return u && u.alive && !u.gone && !u.remote && u.s && u.z && (u.active !== false); }
function trapsFrame(dt) {
  // the held ones: kept where the trap has them, pulling at it
  for (const [u, h] of HOLD) {
    if (!u.alive || u.gone || !u.s) { HOLD.delete(u); continue; }
    h.t -= dt; const S = u.s;
    S.pos.x += (h.x - S.pos.x) * Math.min(1, dt * 12); S.pos.z += (h.z - S.pos.z) * Math.min(1, dt * 12);
    if (S.vel) S.vel.set(0, 0, 0);
    u.z.stunT = Math.max(u.z.stunT || 0, 0.15);
    if ((h.jt -= dt) <= 0 && h.pit !== true) { h.jt = rnd(0.9, 1.6); try { if (!S.act && u.z.down <= 0) S.playUp(Math.random() < 0.5 ? 'Hit_Chest' : 'Zombie_Scratch', { rate: rnd(0.9, 1.3), fade: 0.1, fadeAt: 0.6, fadeOut: 0.25 }); } catch { } const v = VIS.get(h.id); if (v) v.shake = 0.35; if (Math.random() < 0.4) snd('act/mp_chain', V(h.x, 0.1, h.z), { n: 4, gain: 0.5, ref: 2 }); }
    if (h.t <= 0) { HOLD.delete(u); if (h.pit !== true) { snd('act/mp_chain', V(h.x, 0.1, h.z), { n: 4, gain: 0.7 }); } }
  }
  if ((trapT -= dt) > 0) return; trapT = LOW ? 0.12 : 0.08;
  const L = items(); if (!L.length) return;
  const list = Zs(); if (!list.length) return;
  try { trapsCheck(L, list); } finally { for (const u of list) if (u && u.s) { let q = PREV.get(u); if (!q) PREV.set(u, q = { x: 0, z: 0 }); q.x = u.s.pos.x; q.z = u.s.pos.z; } }
}
const PREV = new WeakMap();
// an open (sprung) pit: a body over it lies down in the hole (soldier.js's ground height, for the dead, wrapped once)
const OPEN = [];
let gyWrapped = false;
function pitFrame() {
  OPEN.length = 0; for (const [, it] of items()) if (it.k === 'pit' && !it.armed) OPEN.push(it);
  if (gyWrapped || !OPEN.length) return;
  const u = Zs().find(q => q && q.s); const SC = u && u.s.constructor; if (!SC || !SC.groundY) return;
  gyWrapped = true; if (SC.groundY._base) return;
  const g0 = SC.groundY;
  const f = function (x, z, feet, zomb) { const g = g0.call(this, x, z, feet, zomb); if (!zomb || !OPEN.length) return g; for (const q of OPEN) { const d = Math.hypot(x - q.x, z - q.z); if (d < 0.6 && Math.abs(g - q.y) < 0.3) return g - 0.2 * (1 - d / 0.6); } return g; };
  f._base = true; for (const k of Object.keys(g0)) if (k[0] === '_' && k !== '_base') f[k] = g0[k]; SC.groundY = f;
}
function trapsCheck(L, list) {
  for (const [id, it] of L) {
    const D = DEF[it.k]; if (!D.trap || !it.armed || it.by) continue;
    const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
    for (const u of list) {
      if (!zOK(u) || HOLD.has(u)) continue;
      const p = u.s.pos, dx = p.x - it.x, dz = p.z - it.z; if (Math.abs(dx) > 2 || Math.abs(dz) > 2) continue;
      if (Math.abs((u.s.gy || 0) - it.y) > 0.6) continue;
      if (u.z.down > 0 && it.k !== 'spike') continue;
      // where it was a moment ago → where it is: the feet went over it somewhere along that line
      const q = PREV.get(u) || p, ox = q.x - it.x, oz = q.z - it.z;
      let hit = false;
      for (let k = 0; k <= 3 && !hit; k++) {
        const f = k / 3, ex = ox + (dx - ox) * f, ez = oz + (dz - oz) * f, lx = ex * c - ez * s, lz = ex * s + ez * c;
        if (it.k === 'trap') hit = Math.hypot(lx, lz) < 0.4;
        else if (it.k === 'pit') hit = Math.hypot(lx, lz) < 0.62;
        else if (it.k === 'spike') hit = Math.abs(lx) < D.hx + 0.05 && Math.abs(lz) < D.hz + 0.14;
        else if (it.k === 'cans') hit = Math.abs(lx) < 1.18 && Math.abs(lz) < 0.22;
      }
      if (!hit) continue;
      const cd = COOL.get(u) || 0; if (it.k === 'spike' && performance.now() < cd) continue;
      trigger(id, it, u);
      if (it.k !== 'spike') break;
    }
  }
}
function trigger(id, it, u) {
  const S = u.s, dmgF = ZA().damage, dir = V(Math.sin(S.yaw), 0, Math.cos(S.yaw));
  const hurt = (n, info) => { try { if (dmgF) dmgF(u, n, null, info); } catch (e) { console.warn('[base] damage', e); } };
  let zi = -1; try { zi = Zs().indexOf(u); } catch { }
  if (it.k === 'trap') {
    it.armed = false; it.blood = 1;
    HOLD.set(u, { id, t: u.big || u.bossT ? 3 : rnd(8, 12), x: it.x, z: it.z, jt: 0.6 });
    hurt(u.big ? 30 : rnd(30, 42), { part: 'legs', knock: 0, dir });
  } else if (it.k === 'pit') {
    it.armed = false; it.blood = 1;
    S.pos.x = it.x; S.pos.z = it.z;
    const big = u.big || u.bossT || u.giant;
    hurt(big ? 90 : 400, { part: 'legs', knock: 1, dir });
    if (u.alive) { HOLD.set(u, { id, t: rnd(5, 7), x: it.x, z: it.z, jt: 99, pit: true }); try { (ZA().knockDown || (() => { }))(u, dir); } catch { } }
  } else if (it.k === 'spike') {
    COOL.set(u, performance.now() + 1400);
    it.hp = Math.max(0, (it.hp || 8) - 1); it.blood = 1; if (it.hp <= 0) it.armed = false;
    hurt(rnd(14, 22), { part: 'legs', knock: 0.35, dir });
    u.limp = true;
  } else if (it.k === 'cans') {
    it.armed = false;
    A.noise(V(it.x, 0.3, it.z), 30);
  }
  try { const ST2 = ZA().STATS; if (ST2 && ST2.event) ST2.event('trap', { k: it.k }); } catch { }
  const ev = { id, k: it.k, zi, x: it.x, z: it.z, hp: it.hp };
  fired(ev);
  if (online()) try { NET().event('bsT', ev); } catch { }
  publish();
}
// everyone: a trap went off (the jaws, the cans, the cover, the sound, the blood)
function fired(e) {
  const v = VIS.get(e.id), y = (v && v.g.position.y) || 0, at = V(e.x, y + 0.15, e.z), fx = ZA().fx;
  if (v) { v.armed = false; v.anim = 0; v.shake = 0.4; const bl = v.g.getObjectByName('blood'); if (bl && e.k !== 'cans') bl.visible = true; }
  if (e.k === 'trap') {
    snd('act/mp_lid', at, { n: 2, gain: 1, rate: 0.75, ref: 4 }); snd('r/hit_bone', at, { n: 4, gain: 0.8, ref: 3, delay: 0.04 }); snd('r/z_yell', at, { n: 4, gain: 0.7, ref: 4, delay: 0.15 });
    if (fx && fx.blood) try { fx.blood(V(e.x, y + 0.2, e.z), V(0, 1, 0), 0.8); } catch { }
    near(at, 35, 'Snap! The bear trap\'s got one.');
  } else if (e.k === 'pit') {
    snd('r/wood_break', at, { n: 6, gain: 0.8, ref: 4 }); snd('r/squish', at, { n: 4, gain: 0.8, ref: 3, delay: 0.35 }); snd('r/bodyfall', at, { n: 5, gain: 0.7, ref: 3, delay: 0.3 });
    if (fx && fx.dust) try { fx.dust(V(e.x, y + 0.1, e.z), LOW ? 4 : 8, [0.36, 0.3, 0.22], 0.9); } catch { }
    if (fx && fx.blood) try { fx.blood(V(e.x, y + 0.3, e.z), V(0, 1, 0), 1); } catch { }
    near(at, 35, 'One went down into the stake pit.');
  } else if (e.k === 'spike') {
    snd('r/squish', at, { n: 4, gain: 0.6, ref: 2 }); snd('r/hit_bone', at, { n: 4, gain: 0.35, ref: 2 });
    if (fx && fx.blood) try { fx.blood(V(e.x, y + 0.1, e.z), V(0, 1, 0), 0.5); } catch { }
  } else if (e.k === 'cans') {
    for (let i = 0; i < 5; i++) snd('act/mp_rim', at, { n: 2, gain: 0.9 - i * 0.12, rate: rnd(1.3, 1.8), ref: 6, delay: i * 0.11 });
    snd('act/mp_chain', at, { n: 4, gain: 0.7, rate: 1.4, ref: 5 });
    if (v) v.swing = 1;
    const P = A.P; if (P && P.s && Math.hypot(P.s.pos.x - e.x, P.s.pos.z - e.z) < 80) { const a = Math.atan2(e.x - P.s.pos.x, e.z - P.s.pos.z), rel = Math.atan2(Math.sin(a - (A.G.camYaw ?? 0)), Math.cos(a - (A.G.camYaw ?? 0))); A.toast(`Tin cans rattling — something hit the tripwire (${Math.abs(rel) < 0.6 ? 'ahead' : Math.abs(rel) > 2.5 ? 'behind you' : rel > 0 ? 'to your left' : 'to your right'})`, 'warn', 'btin'); }
  }
}
function near(at, r, t) { const P = A.P; if (P && P.alive && Math.hypot(P.s.pos.x - at.x, P.s.pos.z - at.z) < r) A.think(t, 2.2); }

// ================================================================ the host's clock: fuel, charge, water, the decoy
let lastAbs = null, noiseT = 0, decT = 0;
function hostFrame(dt) {
  const G = A.G, W = A.world; if (!G || !W || client() || !live()) { lastAbs = null; return; }
  const abs = (G.day || 1) * 24 + (G.hour || 0), dh = lastAbs == null ? 0 : clamp(abs - lastAbs, 0, 12); lastAbs = abs;
  let dirty = false;
  const dark = (W.daylight ?? 1) < 0.5;
  noiseT -= dt; const loud = noiseT <= 0; if (loud) noiseT = 5;
  for (const [id, it] of items()) {
    if (it.k === 'gen' && genRunning(it)) {
      const f0 = it.fuel; it.fuel = Math.max(0, it.fuel - dh * BURN);
      if (it.fuel <= 0.001) { it.on = 0; it.fuel = 0; dirty = true; const P = A.P; if (P && Math.hypot(P.s.pos.x - it.x, P.s.pos.z - it.z) < 40) A.toast('The generator coughed and died — out of fuel', 'warn', 'gas'); }
      if (Math.floor(f0 * 8) !== Math.floor(it.fuel * 8)) dirty = true;
      if (loud) A.noise(V(it.x, it.y + 0.5, it.z), 26);
    } else if (it.k === 'solar') {
      const sun = clamp(((W.daylight ?? 1) - 0.35) / 0.5, 0, 1) * (1 - clamp(W.rain || 0, 0, 1) * 0.6);
      const ch0 = it.ch; it.ch = clamp((it.ch || 0) + dh * sun * 18 - dh * (dark ? 4 : 0) * (W.powerOn === 0 ? 1 : 0.25), 0, 100);
      if (Math.floor(ch0 / 5) !== Math.floor(it.ch / 5)) dirty = true;
    } else if (it.k === 'filter') {
      const w0 = it.w || 0; it.w = Math.min(FILTER_CAP, w0 + dh * ((W.rain || 0) * 1.6 + (dark ? 0.12 : 0.04)));
      if (Math.floor(w0 * 4) !== Math.floor(it.w * 4)) dirty = true;
    } else if (it.k === 'decoy' && it.on > 0) {
      it.on = Math.max(0, it.on - dt); if (it.on <= 0) dirty = true;
      if ((decT -= dt) <= 0) { decT = 1.4; A.noise(V(it.x, 0.4, it.z), 42); lure(it); }
    } else if ((it.k === 'flood' || it.k === 'cb') && !powerAt(it.x, it.z)) {
      const v = VIS.get(id); if (it.k === 'flood' && v && v.lit > 0) { const c0 = it.ch; it.ch = Math.max(0, (it.ch || 0) - dt * 0.35); if (Math.floor(c0 / 5) !== Math.floor(it.ch / 5)) dirty = true; }
    }
  }
  if ((pubT += dt) > 10) dirty = true;
  if (dirty) publish();
}
// the decoy: the dead that can hear it turn and walk to it (the noise system does most; this nudges the stragglers)
function lure(it) {
  for (const u of Zs()) {
    if (!zOK(u) || HOLD.has(u)) continue; const Zb = u.z; if (Zb.state === 'chase') continue;
    const d = Math.hypot(u.s.pos.x - it.x, u.s.pos.z - it.z); if (d > 45 || d < 0.8) continue;
    Zb.state = 'investigate'; Zb.goal = V(it.x + rnd(-0.6, 0.6), 0, it.z + rnd(-0.6, 0.6)); Zb.t = Math.max(Zb.t || 0, 12);
  }
}

// ================================================================ every frame (everybody): the moving parts, the lights, the sounds
const LOOPS = new Map();   // id → looping sound
let FL = [], flWorld = null, smokeT = 0;
function floodLights() {
  const W = A.world; if (flWorld === W && FL.length) return FL;
  flWorld = W; FL = [];
  if (!W || !W.addLight) return FL;
  for (let i = 0; i < (LOW ? 1 : 2); i++) { const l = new THREE.PointLight(0xf2f6ff, 0, 20, 1.3); l.position.set(0, -50, 0); W.addLight(l); FL.push(l); }
  return FL;
}
const tmpV = V(), tmpQ = new THREE.Quaternion();
function visFrame(dt) {
  const P = A.P, W = A.world, G = A.G; if (!P || !P.s || !W) return;
  const t = performance.now() * 0.001, px = P.s.pos.x, pz = P.s.pos.z;
  const dark = (W.daylight ?? 1) < 0.45 || (W.powerOn === 0 && (W.daylight ?? 1) < 0.6);
  const lit = [];
  for (const [id, v] of VIS) {
    const it = ST.it[id]; if (!it) continue;
    const d = Math.hypot(it.x - px, it.z - pz);
    if (v.armed !== !!it.armed) { v.armed = !!it.armed; v.anim = 0; if (it.armed) { const bl = v.g.getObjectByName('blood'); if (bl) bl.visible = false; } }
    if (!v.carried) { const hide = !!it.by || d > (LOW ? 40 : 90); if (v.g.visible === hide) v.g.visible = !hide; }   /* [w9] integration: far gear isn't drawn (a generator is a dozen draw calls) */
    if (d > 90 && it.k !== 'gen') continue;
    // ---- traps: the motion
    if (it.k === 'trap' && v.anim < 1) {
      v.anim = Math.min(1, v.anim + dt * (it.armed ? 1.6 : 14)); const k = it.armed ? ease(v.anim) : v.anim;
      const a = v.g.getObjectByName('jawA'), b = v.g.getObjectByName('jawB');
      if (it.armed) { a.rotation.x = 0.07 + (Math.PI / 2 - 0.07) * k; b.rotation.x = -a.rotation.x; } else { a.rotation.x = Math.PI / 2 - (Math.PI / 2 - 0.07) * k + (k >= 1 ? 0 : 0); b.rotation.x = -a.rotation.x; }
    }
    if (v.shake > 0) { v.shake = Math.max(0, v.shake - dt); const j = Math.sin(t * 70) * v.shake * 0.05; v.g.position.x = it.x + j; v.g.position.z = it.z + j * 0.6; if (!v.shake) { v.g.position.x = it.x; v.g.position.z = it.z; } }
    if (it.k === 'pit') {
      const c = v.g.getObjectByName('cover');
      if (c) { if (!it.armed) { if (v.anim < 1) { v.anim = Math.min(1, v.anim + dt * 1.8); const k = v.anim; c.visible = true; c.position.y = -0.9 * k * k; c.rotation.x = 0.5 * k; c.rotation.z = -0.3 * k; c.scale.setScalar(1 - 0.45 * k); if (k >= 1) c.visible = false; } }
        else if (v.anim < 1) { v.anim = 1; c.visible = true; c.position.y = 0; c.rotation.set(0, 0, 0); c.scale.setScalar(1); } }
      for (const o of v.g.children) if (o.userData.stk) o.visible = !it.armed || (c && c.visible && c.position.y < -0.05);
    }
    if (it.k === 'cans' && v.g.userData.cans) {
      if (v.swing > 0) v.swing = Math.max(0, v.swing - dt * 0.35);
      const cs = v.g.userData.cans; for (let i = 0; i < cs.length; i++) { const w = v.swing * v.swing; cs[i].rotation.z = Math.sin(t * (9 + i * 1.7) + i) * 0.7 * w; cs[i].rotation.x = Math.cos(t * (7 + i * 1.3) + i * 2) * 0.4 * w; }
    }
    if (it.k === 'spike' && it.hp <= 0 && !v.broke) { v.broke = true; v.g.children.forEach((o, i) => { if (o.isMesh && i === 0) o.rotation.z = 0.05; }); }
    // ---- the generator: shakes, roars, smokes; the gauge's needle
    if (it.k === 'gen') {
      const run = genRunning(it), nd = v.g.getObjectByName('needle'), led = v.g.getObjectByName('led');
      if (nd) nd.rotation.y = 1.1 - clamp((it.fuel || 0) / TANK, 0, 1) * 2.2;
      if (led) led.material.emissiveIntensity = run ? 2.2 : 0;
      if (!it.by) { v.g.position.set(it.x + (run ? Math.sin(t * 91) * 0.003 : 0), it.y + (run ? Math.abs(Math.sin(t * 67)) * 0.0025 : 0), it.z + (run ? Math.cos(t * 83) * 0.0025 : 0)); }
      const want = run && d < 60;
      if (want && !LOOPS.has(id)) LOOPS.set(id, snd('act/j_gen', V(it.x, it.y + 0.4, it.z), { loop: true, gain: 0.9, ref: 3, vary: 0 }));
      if (!want && LOOPS.has(id)) { LOOPS.get(id).stop(0.6); LOOPS.delete(id); }
      if (run && d < 30 && (smokeT -= dt) <= 0) { smokeT = LOW ? 0.5 : 0.25; const fx = ZA().fx; if (fx && fx.dust) { const ex = it.x - Math.sin(it.yaw) * 0.27 + Math.cos(it.yaw) * 0.05, ez = it.z - Math.cos(it.yaw) * 0.27 - Math.sin(it.yaw) * 0.05; try { fx.dust(V(ex, it.y + 0.35, ez), 1, [0.22, 0.22, 0.24], 0.35); } catch { } } }
      if (v.ghK !== rev) { v.ghK = rev; v.gh = it.by ? null : genHouse(it); }
    }
    // ---- the decoy: the ringing, the hammer, the light
    if (it.k === 'decoy') {
      const on = it.on > 0, hm = v.g.getObjectByName('hammer'), led = v.g.getObjectByName('led');
      if (hm) hm.rotation.z = on ? Math.sin(t * 60) * 0.5 : 0;
      if (led) led.material.emissiveIntensity = on ? (Math.sin(t * 9) > 0 ? 3 : 0) : 0;
      if (on && d < 70) { if (!v.ringT || t > v.ringT) { v.ringT = t + 0.55; snd('act/sd_beep', V(it.x, 0.45, it.z), { gain: 0.8, rate: 1.6, ref: 6 }); snd('act/mp_rim', V(it.x, 0.45, it.z), { n: 2, gain: 0.35, rate: 2.2, ref: 5, delay: 0.12 }); } }
      if (on && !client()) it.on = Math.max(0, it.on);   // (the host counts it down)
      else if (on && client()) it.on = Math.max(0, it.on - dt);
    }
    // ---- the floodlight: something moving in front of it at night (and power, or its battery)
    if (it.k === 'flood') {
      const pw = powerAt(it.x, it.z) || (it.ch > 0.5 ? 'bat' : null);
      let mv = false;
      if (dark && pw && it.auto && d < 70) {
        const fx = Math.sin(it.yaw), fz = Math.cos(it.yaw);
        const see = (q, moving) => { const dx = q.x - it.x, dz = q.z - it.z, L = Math.hypot(dx, dz); if (L > 13 || L < 0.3) return false; if ((dx * fx + dz * fz) / L < 0.25) return false; return moving; };
        if (see(P.s.pos, P.s.vel ? Math.hypot(P.s.vel.x, P.s.vel.z) > 0.4 : true)) mv = true;
        if (!mv) for (const u of Zs()) { if (u && u.alive && !u.gone && u.s && see(u.s.pos, true)) { mv = true; break; } }
        if (!mv) { try { for (const q of NET().proxies ? NET().proxies() : []) if (q && q.alive && q.s && see(q.s.pos, true)) { mv = true; break; } } catch { } }
      }
      if (mv) { if (!(v.lit > 0)) { try { A.SND.mech && A.SND.mech('switch', V(it.x, 2, it.z)); } catch { } } v.lit = 20; }
      else if (v.lit > 0) v.lit = Math.max(0, v.lit - dt);
      if (!dark || !pw || !it.auto) v.lit = 0;
      const lens = v.g.getObjectByName('lens'), pir = v.g.getObjectByName('pir');
      if (lens) lens.material.emissiveIntensity = v.lit > 0 ? 3.2 : 0;
      if (pir) pir.material.emissiveIntensity = pw && it.auto ? (Math.sin(t * 2.2) > 0.85 ? 2 : 0.2) : 0;
      if (v.lit > 0) lit.push([d, v, it]);
    }
    // ---- the CB radio's lights, the filter's level
    if (it.k === 'cb') {
      const pw = powerAt(it.x, it.z) || (it.ch > 0.5 ? 'bat' : null), disp = v.g.getObjectByName('disp'), led = v.g.getObjectByName('led'), sm = v.g.getObjectByName('smeter');
      if (disp) disp.material.emissiveIntensity = pw ? 1.6 : 0; if (led) led.material.emissiveIntensity = pw ? 1.5 : 0;
      if (sm) sm.rotation.z = pw ? 0.6 - (CBUI && CBUI.id === id ? 0.4 + Math.sin(t * 13) * 0.25 + Math.sin(t * 5.3) * 0.15 : 0.05) : 0.6;
    }
    if (it.k === 'filter') {
      const lv = v.g.getObjectByName('level'); if (lv) lv.scale.y = Math.max(0.01, clamp((it.w || 0) / FILTER_CAP, 0, 1));
      const dr = v.g.getObjectByName('drop'); if (dr) { const on = (it.w || 0) > 0.05 && d < 25 && ((W.rain || 0) > 0.1 || v.pour > 0); dr.visible = on; if (on) { const k = (t * 1.6) % 1; dr.position.y = 0.14 - k * 0.12; } if (v.pour > 0) v.pour -= dt; }
    }
  }
  // the pooled floodlights: the nearest lit ones
  const FLs = lit.length || FL.length ? floodLights() : FL;
  lit.sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < FLs.length; i++) {
    const L = FLs[i], e = lit[i];
    if (!e) { L.intensity = 0; continue; }
    const [, v] = e, head = v.g.getObjectByName('head');
    if (head) { head.getWorldPosition(tmpV); head.getWorldQuaternion(tmpQ); const f = V(0, -0.35, 1).applyQuaternion(tmpQ); L.position.set(tmpV.x + f.x * 1.2, tmpV.y + f.y * 1.2, tmpV.z + f.z * 1.2); }
    L.intensity = 16;
  }
  void G;
}

// ================================================================ the generators on the map (the host puts a few by garages and houses)
function seed() {
  const W = A.world, G = A.G; if (!W || !G) return;
  ST.seeded = true;
  const home = G.home || null, P = A.P, from = home ? { x: home.x, z: home.z } : P ? { x: P.s.pos.x, z: P.s.pos.z } : { x: 0, z: 0 };
  const cands = [];
  for (const c of W.containers || []) if (c && /garage|shed/.test(c.kind || '') && !/potting/i.test(c.label || '') && isFinite(c.x)) cands.push({ x: c.x, z: c.z, y: c.floorY || 0 });
  for (const H of W.houses || []) if (H && H.hw > 2 && isFinite(H.x)) { const c = Math.cos(H.yaw), s = Math.sin(H.yaw), lx = H.hw + 1.1, lz = -H.hd * 0.4; cands.push({ x: H.x + lx * c + lz * s, z: H.z - lx * s + lz * c, y: 0, house: true }); }
  cands.sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z));
  const want = LOW ? 3 : 4, put = [];
  const odL = (() => { try { const L = window.ZA_OD && ZA_OD.LAYOUT && ZA_OD.LAYOUT[W.mapId]; return L ? [...(L.ponds || []), ...(L.beds || []), ...(L.barrels || []), ...(L.fires || []), ...(L.bench ? [L.bench] : [])].map(q => Array.isArray(q) ? q : [q.x, q.z]) : []; } catch { return []; } })();   /* [w9] integration: not in the garden / by the pond */
  for (const c of cands) {
    if (put.length >= want) break;
    if (odL.some(q => Math.hypot(q[0] - c.x, q[1] - c.z) < 6)) continue;   /* [w9] */
    if (put.some(p => Math.hypot(p.x - c.x, p.z - c.z) < 25)) continue;
    let f = null; try { f = ACTfree(c.x, c.z); } catch { }
    if (!f) continue;
    const y = W.groundY ? W.groundY(f.x, f.z, c.y + 0.3, true) : 0;
    if (!isFinite(y) || Math.abs(y - c.y) > 0.5 || (W.houseAt && W.houseAt(f.x, f.z, y + 0.4))) continue;   /* (outdoors: by the garage / the shed / the house wall) */
    if (fits('gen', f.x, f.z, 0, y, false, true)) continue;
    put.push({ x: f.x, z: f.z, y });
  }
  for (const p of put) { const id = 'b' + (++ST.n); ST.it[id] = { k: 'gen', x: r2(p.x), z: r2(p.z), y: r2(p.y), yaw: +(Math.random() * 6.28 - 3.14).toFixed(3), tl: 0, h: null, armed: false, hp: 0, ch: 0, w: 0, on: 0, fuel: +(rnd(0.6, 2.2)).toFixed(2), by: 0, auto: 1 }; }
}
function ACTfree(x, z) { return A.findFree ? A.findFree(x, z, 1.0, 4) : { x, z }; }

// ================================================================ the use button (act/base.js registers the spots)
const SLOTS = 14;
const pickV = V();
export function spotsFrame(spotsPlace, spotsObj) {
  const P = A.P, S = P && P.s, G = A.G;
  for (const I of spotsPlace) { if (PL && S) { I.x = PL.x; I.z = PL.z; I.y = DEF[PL.k].roof ? 0.4 : 0.35; I.floorY = DEF[PL.k].roof ? (S.gy || 0) + 1 : PL.y; } else { I.x = I.z = 1e5; } }
  if (!S || !G || PL) { for (const I of spotsObj) { I.x = I.z = 1e5; I.rec.id = null; I.obj = null; } return; }
  const near = items().filter(([, it]) => !it.by && Math.hypot(it.x - S.pos.x, it.z - S.pos.z) < (DEF[it.k].roof ? 9 : 4)).sort((a, b) => Math.hypot(a[1].x - S.pos.x, a[1].z - S.pos.z) - Math.hypot(b[1].x - S.pos.x, b[1].z - S.pos.z));
  spotsObj.forEach((I, i) => {
    const e = near[i]; if (!e) { I.x = I.z = 1e5; I.rec.id = null; I.rec.actBias = 0; I.obj = null; return; }
    const [id, it] = e, D = DEF[it.k], v = VIS.get(id); I.rec.id = id;
    I.rec.actBias = it.k === 'pit' && !it.armed ? -0.1 : 0;   /* (a body down in the pit: covering it over still wins the aim) */
    if (D.roof) {   // the panel: from the ground, at the wall under it
      const H = (A.world.houses || []).find(h => h.id === it.h);
      let x = it.x, z = it.z;
      if (H) { const c = Math.cos(H.yaw), s = Math.sin(H.yaw), dx = it.x - H.x, dz = it.z - H.z, lx = dx * c - dz * s, lz = dx * s + dz * c; const L = Math.abs(lz) > Math.abs(lx) * (H.hd / Math.max(0.1, H.hw)) ? [lx, Math.sign(lz) * (H.hd + 0.6)] : [Math.sign(lx) * (H.hw + 0.6), lz]; x = H.x + L[0] * c + L[1] * s; z = H.z - L[0] * s + L[1] * c; }
      I.x = x; I.z = z; I.y = 1.5; I.floorY = S.gy || 0; I.obj = null; return;
    }
    const fwd = D.face === 'away' || D.face === 'across' ? 0 : 0.12;
    pickV.set(Math.sin(it.yaw) * fwd, 0, Math.cos(it.yaw) * fwd);
    I.x = it.x + pickV.x; I.z = it.z + pickV.z; I.yaw = it.yaw + (D.face === 'away' ? 0 : Math.PI); I.floorY = it.y;
    I.y = it.k === 'gen' ? 0.45 : it.k === 'flood' ? 1.2 : it.k === 'cans' ? 0.4 : it.k === 'decoy' ? 0.4 : it.k === 'filter' ? 0.6 : it.k === 'cb' ? 0.08 : 0.08;
    I.obj = v ? v.g.children.find(o => o.isMesh) || null : null;
  });
}
const fuelTxt = f => { const h = Math.max(0, f || 0) / BURN; return h >= 1 ? `${Math.floor(h)} h ${String(Math.floor((h % 1) * 60)).padStart(2, '0')} m` : `${Math.round(h * 60)} min`; };
const itemOf = c => { const id = c.rec && c.rec.id; return id ? [id, ST.it[id]] : [null, null]; };
export const spot = {
  canUse(G, P, c) {
    const [id, it] = itemOf(c); if (!it || it.by || PL) return false;
    if (CARRY.busy && CARRY.busy()) return false;
    if (it.k === 'trap' && !it.armed) { for (const h of HOLD.values()) if (h.id === id) return 'Not with one stuck in it!'; }
    return true;
  },
  label(c) {
    const [, it] = itemOf(c); if (!it) return '';
    const D = DEF[it.k];
    switch (it.k) {
      case 'gen': return genRunning(it) ? 'Generator (running)' : 'Generator';
      case 'trap': return it.armed ? 'Pick up the bear trap' : 'Reset the bear trap';
      case 'spike': return 'Pick up the spike strip';
      case 'cans': return it.armed ? 'Take down the tripwire' : 'Re-hang the tin cans';
      case 'pit': return it.armed ? 'Stake pit (covered)' : 'Cover the stake pit again';
      case 'decoy': return it.on > 0 ? 'Noise-maker (ringing)' : 'Noise-maker';
      default: return D.name;
    }
  },
  sub(c) {
    const [, it] = itemOf(c); if (!it) return '';
    switch (it.k) {
      case 'gen': return `fuel ${fuelTxt(it.fuel)} left${genRunning(it) ? ' · LOUD' : ''} · start / stop / refuel / carry`;
      case 'trap': return it.armed ? 'it\'s set — careful with your fingers' : 'pry the jaws open and set the pan';
      case 'spike': return `${it.hp || 0} of 8 nails' worth left`;
      case 'cans': return it.armed ? 'you get it back' : 'set it again';
      case 'pit': return it.armed ? 'fill it in (you get the stakes back)' : 'sticks and leaves over the hole';
      case 'decoy': return it.on > 0 ? `${Math.ceil(it.on)} s left · switch off / pick up` : 'wind it up — the dead walk to it';
      case 'flood': return `${powerAt(it.x, it.z) ? 'on mains from your ' + (powerAt(it.x, it.z) === 'gen' ? 'generator' : 'solar panel') : 'battery ' + Math.round(it.ch || 0) + '%'} · ${it.auto ? 'motion sensor on' : 'off'}`;
      case 'cb': return `${powerAt(it.x, it.z) ? 'powered' : 'battery ' + Math.round(it.ch || 0) + '%'} · scan · call a supply drop`;
      case 'solar': return `charge ${Math.round(it.ch || 0)}% · powers the house and gear near it`;
      case 'filter': return `${(it.w || 0).toFixed(1)} of ${FILTER_CAP} litres clean water`;
    }
    return '';
  },
  use(c) {
    const [id, it] = itemOf(c); if (!it) return;
    if (it.k !== 'solar') c.face(it.x, it.z);
    switch (it.k) {
      case 'gen': return openGen(c, id);
      case 'trap': return it.armed ? pickUp(c, id, it) : reset(c, id, it);
      case 'spike': return pickUp(c, id, it);
      case 'cans': return it.armed ? pickUp(c, id, it) : reset(c, id, it);
      case 'pit': return it.armed ? pickUp(c, id, it) : reset(c, id, it);
      case 'decoy': return openDecoy(c, id);
      case 'flood': return openFlood(c, id);
      case 'cb': return openCB(c, id);
      case 'solar': return openSolar(c, id);
      case 'filter': return openFilter(c, id);
    }
  },
};
// kneel by it and work at it with both hands, then do(); returns the pose handle
function kneel(c, it, secs, fn, sounds) {
  const S = c.S, at = { x: S.pos.x, z: S.pos.z, y: 0.5, yaw: Math.atan2(it.x - S.pos.x, it.z - S.pos.z), floorY: S.gy || 0 };
  let h = null; try { h = c.pose('crouch', { at }); } catch { }
  const tp = V(it.x, it.y + 0.08, it.z);
  try { c.hands(0, tp, { inT: 0.4, hold: secs, out: 0.4, curl: 0.85 }); } catch { }
  if (sounds) sounds();
  c.later(() => { if (h && h.on === false) return; fn(); if (h && h.on) c.later(() => h.on && h.leave('done'), 0.3); }, secs);
  return h;
}
function pickUp(c, id, it) {
  const D = DEF[it.k], at = V(it.x, it.y + 0.15, it.z);
  kneel(c, it, it.k === 'pit' ? 2.2 : 1.1, () => { ask('pick', { id }); A.toast(`${D.name} — back in your bag`, 'grey', D.ic); }, () => {
    if (it.k === 'pit') for (let i = 0; i < 3; i++) c.later(() => snd('act/m_scrape', at, { n: 6, gain: 0.45, rate: 0.7 }), 0.2 + i * 0.6);
    else if (it.k === 'cans') { snd('act/mp_rim', at, { n: 2, gain: 0.4, rate: 1.6 }); c.later(() => snd('act/mp_rim', at, { n: 2, gain: 0.35, rate: 1.8 }), 0.4); }
    else snd('act/mp_chain', at, { n: 4, gain: 0.45 });
  });
}
function reset(c, id, it) {
  const at = V(it.x, it.y + 0.1, it.z);
  kneel(c, it, it.k === 'pit' ? 2.4 : 1.6, () => { ask('arm', { id }); A.toast(it.k === 'trap' ? 'Bear trap set' : it.k === 'pit' ? 'The pit\'s covered over again' : 'Tin cans back up', 'good', DEF[it.k].ic); }, () => {
    if (it.k === 'trap') { snd('act/mp_creak', at, { gain: 0.45, rate: 1.6 }); c.later(() => snd('act/mp_lid', at, { n: 2, gain: 0.45, rate: 1.4 }), 1.3); }
    else if (it.k === 'pit') for (let i = 0; i < 3; i++) c.later(() => snd('r/rummage', at, { n: 29, gain: 0.4 }), 0.2 + i * 0.7);
    else { snd('act/mp_rim', at, { n: 2, gain: 0.35, rate: 1.7 }); c.later(() => snd('act/mp_rim', at, { n: 2, gain: 0.35, rate: 1.9 }), 0.6); }
  });
}

// ---- the panels (ctx.minigame: big buttons, touch-friendly)
let UI = null, CBUI = null;
function refreshUI() { if (UI && UI.render) { try { UI.render(); } catch (e) { console.error('[base] ui', e); } } }
function panel(title, render, onClose) {
  injectCSS();
  return A.minigame(host => {
    host.title(title);
    const box = document.createElement('div'); box.className = 'bsUI'; host.el.appendChild(box);
    UI = { host, box, render: () => render(host, box) };
    UI.render();
  }, { title }).then(r => { UI = null; if (onClose) onClose(r); return r; });
}
const btn = (label, a, cls = '', dis = false, extra = '') => `<button class="bsb ${cls}" data-a="${a}" ${extra}${dis ? ' disabled' : ''}>${label}</button>`;
function bind(box, fn) {
  if (box._b) return; box._b = true;
  const go = e => { const b = e.target.closest('button[data-a]'); if (!b || b.disabled) return; e.preventDefault(); e.stopPropagation(); if (e.type === 'touchstart') box._t = performance.now(); else if (performance.now() - (box._t || 0) < 600) return; fn(b.dataset.a, b.dataset, b); };
  box.addEventListener('click', go); box.addEventListener('touchstart', go, { passive: false });
}
const gauge = (k, cls = '') => `<i class="bsg ${cls}"><i style="width:${Math.round(clamp(k, 0, 1) * 100)}%"></i></i>`;
function openGen(c, id) {
  panel('Portable generator', (host, box) => {
    const it = ST.it[id]; if (!it) { host.close(null); return; }
    const run = genRunning(it), f = inv().fuel || 0, gc = inv().gascan || 0, H = genHouse(it), full = it.fuel >= TANK - 0.05;
    box.innerHTML = `<div class="bss">${run ? '<b class="on">RUNNING</b> — loud: the dead can hear it' : '<b>OFF</b>'}</div>
      <div class="bsr"><span class="tx"><b>Run time left: ${fuelTxt(it.fuel)}</b><small>tank ${(it.fuel || 0).toFixed(1)} of ${TANK} litres · burns ${BURN} L an hour</small>${gauge((it.fuel || 0) / TANK, it.fuel < 0.6 ? 'low' : '')}</span></div>
      <div class="bss">${H ? (run ? 'Powering ' + (A.world.houseAt(it.x, it.z, it.y + 0.4) ? 'this building' : 'the house next to it') + ': lights, fridge, TV — even in a power cut.' : 'Plugged into the house next to it. Start it to power it.') : 'Nothing to plug into here. Put it in or beside a house.'}</div>
      <div class="bsr">${run ? btn('Switch off', 'off', 'alt') : btn('Pull-start it', 'on', 'go', !(it.fuel > 0.01))}${btn('Pick it up & carry', 'carry', 'alt')}</div>
      <div class="bsr">${btn(`Pour in a litre of fuel (have ${f})`, 'fuel', 'go', !(f > 0) || full)}${btn(`Empty a gas can in (have ${gc})`, 'can', 'go', !(gc > 0) || full)}</div>
      <div class="bsf">find fuel in garages, sheds and at pumps · siphon a gas can out of a parked car</div>`;
    bind(box, a => {
      const it2 = ST.it[id]; if (!it2) return; const top = V(it2.x, it2.y + 0.56, it2.z);
      if (a === 'fuel') { if (!have('fuel')) return; take('fuel'); ask('fuel', { id, l: 1 }); snd('act/d_pour', top, { gain: 0.5 }); }
      else if (a === 'can') { if (!have('gascan')) return; take('gascan'); ask('fuel', { id, l: TANK }); snd('act/d_pour', top, { gain: 0.55 }); snd('act/j_slosh', top, { gain: 0.35, delay: 0.3 }); }
      else if (a === 'off') { ask('gen', { id, on: false }); try { A.SND.mech && A.SND.mech('switch', top); } catch { } snd('act/j_gen', top, { gain: 0.4, rate: 0.6 }); }
      else if (a === 'on') { host.close('on'); setTimeout(() => pullStart(c, id), 80); return; }
      else if (a === 'carry') { host.close('carry'); setTimeout(() => carryGen(id), 80); return; }
      setTimeout(refreshUI, 60);
    });
  });
}
function pullStart(c, id) {
  const it = ST.it[id]; if (!it) return;
  const cyaw = Math.cos(it.yaw), syaw = Math.sin(it.yaw), wp = (lx, ly, lz) => V(it.x + lx * cyaw + lz * syaw, it.y + ly, it.z - lx * syaw + lz * cyaw);
  const grip = wp(-0.29, 0.33, 0.02), top = wp(0.0, 0.56, 0.05);
  let h = null; try { h = c.pose('stand', { at: { x: c.S.pos.x, z: c.S.pos.z, y: 0.6, yaw: Math.atan2(it.x - c.S.pos.x, it.z - c.S.pos.z), floorY: c.S.gy || 0 } }); } catch { }
  if (!h) return;
  try { c.hands(-1, top, { inT: 0.35, hold: 3.4, out: 0.4, curl: 0.7 }); } catch { }
  const need = 1 + ((Math.random() * 2.2) | 0); let pull = 0;
  const yank = () => {
    if (!h.on) return; pull++; let t = 0; const dir = V(grip.x - it.x, 0, grip.z - it.z).normalize();
    try { c.hands(1, out => { const k = t < 0.25 ? 0 : clamp((t - 0.25) / 0.18, 0, 1); out.copy(grip).addScaledVector(dir, 0.45 * k).add(V(0, 0.4 * k, 0)); return true; }, { inT: 0.25, hold: 0.45, out: 0.3, curl: 0.95 }); } catch { }
    c.tick(dt => (t += dt) < 1);
    c.later(() => c.sound('act/j_rope', grip, { n: 2, gain: 0.8, rate: 1.4 }), 0.25);
    if (pull < need) { c.later(() => { const s = c.sound('act/j_gen', grip, { gain: 0.55, rate: 0.7, ref: 3 }); c.later(() => s && s.stop && s.stop(0.25), 0.45); }, 0.4); c.later(yank, 1.1); return; }
    c.later(() => { if (!h.on) return; ask('gen', { id, on: true }); c.noise(V(it.x, it.y + 0.5, it.z), 28); c.toast('The generator\'s running — power, and noise', 'good', 'bgen'); c.later(() => h.on && h.leave('done'), 0.7); }, 0.45);
  };
  c.later(yank, 0.45);
}
// carry it (both hands, carry.js): put it down wherever the ghost says it fits
function carryGen(id) {
  const it = ST.it[id], v = VIS.get(id); if (!it || !v || it.by) return;
  if (CARRY.busy()) { A.think('My hands are full.', 1.5); return; }
  boxOff(v); if (v.cable) { v.cable.removeFromParent(); v.cable.geometry.dispose(); v.cable = null; }
  v.g.position.set(it.x, it.y, it.z); v.g.rotation.set(0, it.yaw, 0);
  if (LOOPS.has(id)) { LOOPS.get(id).stop(0.4); LOOPS.delete(id); }
  const ok = CARRY.pickup(v.g, { hands: 2, weight: 26, name: 'generator', id: 'bgen:' + id, onDrop: info => { v.carried = false; const yy = info.y; ask('put', { id, x: info.x, y: yy, z: info.z, yaw: info.yaw }); v.key = null; rev++; return 'remove'; } });
  if (!ok) { sync(); return; }
  v.carried = true; ask('carry', { id });
  if (!client()) ST.it[id].by = myId() || -1;
  A.toast('Carrying the generator — USE to put it down', 'grey', 'bgen');
}
function openDecoy(c, id) {
  panel('Noise-maker decoy', (host, box) => {
    const it = ST.it[id]; if (!it) { host.close(null); return; }
    const on = it.on > 0;
    box.innerHTML = `<div class="bss">${on ? `<b class="on">RINGING</b> — ${Math.ceil(it.on)} s left. Everything that hears it comes to it.` : 'An alarm clock taped in a coffee can. Wind it and get clear: it rings for 30 seconds.'}</div>
      <div class="bsr">${on ? btn('Switch it off', 'off', 'alt') : btn('Wind it up', 'wind', 'go')}${btn('Pick it up', 'pick', 'alt')}</div>
      <div class="bsf">tip: put it past your traps — the dead walk straight through them to get to it</div>`;
    bind(box, a => {
      const it2 = ST.it[id]; if (!it2) return;
      if (a === 'wind') { host.close('wind'); setTimeout(() => kneel(c, it2, 1.4, () => { ask('wind', { id, on: true }); A.toast('Wound up — get clear!', 'warn', 'bdecoy'); }, () => { for (let i = 0; i < 4; i++) c.later(() => snd('r/keys', V(it2.x, 0.4, it2.z), { n: 4, gain: 0.35, rate: 1.8 }), 0.2 + i * 0.25); }), 80); return; }
      if (a === 'off') { ask('wind', { id, on: false }); try { A.SND.mech && A.SND.mech('switch', V(it2.x, 0.4, it2.z)); } catch { } }
      if (a === 'pick') { host.close('pick'); setTimeout(() => pickUp(c, id, it2), 80); return; }
      setTimeout(refreshUI, 60);
    });
  });
}
function openFlood(c, id) {
  panel('Motion floodlight', (host, box) => {
    const it = ST.it[id]; if (!it) { host.close(null); return; }
    const pw = powerAt(it.x, it.z), b = inv().battery || 0;
    box.innerHTML = `<div class="bss">At night anything that moves within 13 m in front of it turns it on for 20 seconds.</div>
      <div class="bsr"><span class="tx"><b>${pw ? `On power from your ${pw === 'gen' ? 'generator' : 'solar panel'}` : `Battery ${Math.round(it.ch || 0)}%`}</b><small>${pw ? 'the battery isn\'t used' : 'a generator or a solar panel within 25 m runs it for free'}</small>${pw ? '' : gauge((it.ch || 0) / 100, it.ch < 20 ? 'low' : '')}</span></div>
      <div class="bsr">${btn(it.auto ? 'Motion sensor: ON' : 'Motion sensor: OFF', 'auto', it.auto ? 'go' : 'alt')}${btn(`Put in batteries (have ${b})`, 'bat', 'go', !(b > 0) || it.ch > 95)}${btn('Pick it up', 'pick', 'alt')}</div>`;
    bind(box, a => {
      const it2 = ST.it[id]; if (!it2) return;
      if (a === 'auto') { ask('auto', { id, on: !it2.auto }); try { A.SND.mech && A.SND.mech('switch', V(it2.x, 1.2, it2.z)); } catch { } }
      if (a === 'bat') { if (!have('battery')) return; take('battery'); ask('bat', { id }); try { A.SND.battery && A.SND.battery(); } catch { } }
      if (a === 'pick') { host.close('pick'); setTimeout(() => pickUp(c, id, it2), 80); return; }
      setTimeout(refreshUI, 60);
    });
  });
}
function openSolar(c, id) {
  panel('Solar panel', (host, box) => {
    const it = ST.it[id]; if (!it) { host.close(null); return; }
    const W = A.world, sun = (W.daylight ?? 1) > 0.4;
    box.innerHTML = `<div class="bss">${sun ? '<b class="on">CHARGING</b> in the daylight' : 'No sun — running on what it stored'}</div>
      <div class="bsr"><span class="tx"><b>Battery bank ${Math.round(it.ch || 0)}%</b><small>keeps its house lit (fridge, TV too) in a power cut, and runs your floodlights and CB radio within 25 m</small>${gauge((it.ch || 0) / 100, it.ch < 20 ? 'low' : '')}</span></div>
      <div class="bsr">${btn('Take it down off the roof', 'pick', 'alt')}</div>`;
    bind(box, a => { if (a === 'pick') { ask('pick', { id }); snd('r/metal_fall', null, { n: 2, gain: 0.35 }); A.toast('Solar panel — back in your bag', 'grey', 'bsolar'); host.close('pick'); } });
  });
}
function openFilter(c, id) {
  panel('Water filter', (host, box) => {
    const it = ST.it[id]; if (!it) { host.close(null); return; }
    const w = it.w || 0, b = inv().bottle || 0;
    box.innerHTML = `<div class="bss">Rain and dew run through sand, charcoal and cloth into the bottom bucket.${A.world && A.world.rain > 0.15 ? ' <b class="on">Filling — it\'s raining.</b>' : ''}</div>
      <div class="bsr"><span class="tx"><b>${w.toFixed(1)} of ${FILTER_CAP} litres clean</b>${gauge(w / FILTER_CAP)}</span></div>
      <div class="bsr">${btn(`Fill an empty bottle (have ${b})`, 'fill', 'go', !(w >= 1 && b > 0))}${btn('Drink from the tap', 'sip', '', !(w >= 0.4))}${btn('Pick it up', 'pick', 'alt')}</div>`;
    bind(box, a => {
      const it2 = ST.it[id]; if (!it2) return; const v = VIS.get(id), tap = V(it2.x, it2.y + 0.16, it2.z);
      if (a === 'fill') { if (!have('bottle')) return; take('bottle'); ask('fill', { id }); snd('act/d_pour', tap, { gain: 0.4, rate: 1.3 }); if (v) v.pour = 2; }
      if (a === 'sip') { ask('sip', { id }); snd('act/mp_tap', tap, { gain: 0.4 }); if (v) v.pour = 1.2; }
      if (a === 'pick') { host.close('pick'); setTimeout(() => pickUp(c, id, it2), 80); return; }
      setTimeout(refreshUI, 60);
    });
  });
}
// ---- the CB radio: scan, listen, call in a drop, talk to the others online
const CHATTER = [
  'Anybody out there? We\'re holed up at the church. Over.',
  'Don\'t go near the highway. Hundreds of \'em. Hundreds.',
  'If you can hear this — stay off the main roads after dark.',
  '…keep the noise down, they hear everything. Out.',
  'Mom, if you\'re listening, I\'m okay. I\'m okay.',
  'Rescue flights are still running. Get to open ground.',
  'Gas station on the east side still has fuel in the tanks.',
  'They come to light. Cover your windows.',
];
const CALLS = ['Need help at my base!', 'All clear here.', 'Supplies at my place — come get them.', 'Horde coming — get inside!'];
function cbHeard(d) {
  if (!d || !d.msg) return;
  const P = A.P; if (!P) return;
  const mine = items().some(([, it]) => it.k === 'cb' && (powerAt(it.x, it.z) || it.ch > 0.5));
  if (!mine && d.from !== myId()) return;
  A.toast(`📻 CB ch ${d.ch}: ${esc(d.name || 'someone')}: ${esc(d.msg)}`, 'grey', 'bradio');
}
function openCB(c, id) {
  let ch = 19, log = [], stat = null, lastCh = -1;
  const it0 = ST.it[id]; const at = it0 ? V(it0.x, it0.y + 0.1, it0.z) : null;
  CBUI = { id };
  const say = (who, t) => { log.unshift(`<div class="cbl"><b>${esc(who)}</b> ${esc(t)}</div>`); log = log.slice(0, 5); };
  panel('CB radio — base station', (host, box) => {
    const it = ST.it[id]; if (!it) { host.close(null); return; }
    const pw = powerAt(it.x, it.z) || (it.ch > 0.5 ? 'bat' : null), G = A.G, EV = window.ZA_EV, busy = !!(EV && EV.ST && EV.ST.d), early = !G || G.phase !== 'outbreak', dropOK = ST.drop !== (G && G.day) && !busy && !early;
    drawLCD(ch);
    if (pw && !stat) stat = snd('act/j_static', at, { loop: true, gain: 0.18, ref: 2 });
    if (!pw && stat) { stat.stop(0.2); stat = null; }
    if (pw && lastCh !== ch) { lastCh = ch; if (Math.random() < (ch === 19 || ch === 9 ? 0.9 : 0.35)) { snd('r/v_radio', at, { n: 13, gain: 0.4 }); say(ch === 9 ? 'EMERGENCY' : ch === 19 ? 'TRUCKER' : 'VOICE', ch === 9 ? spotter() : ch === 19 ? 'Breaker one-nine. Supply pilot\'s flying today — call it in if you need a drop.' : CHATTER[(ch * 7 + (G ? G.day : 0)) % CHATTER.length]); } }
    box.innerHTML = `<div class="cbf"><div class="lcd">${pw ? String(ch).padStart(2, '0') : '--'}</div><div class="cbk">${btn('◀', 'dn', 'alt', !pw)}${btn('▶', 'up', 'alt', !pw)}</div><div class="cbs">${pw ? (pw === 'bat' ? `battery ${Math.round(it.ch || 0)}%` : `on ${pw === 'gen' ? 'generator' : 'solar'} power`) : '<b class="no">NO POWER</b>'}</div></div>
      ${pw ? '' : `<div class="bss">Run a generator or a solar panel within 25 m — or put batteries in.</div>`}
      <div class="cblog">${log.join('') || '<div class="cbl dim">static…</div>'}</div>
      <div class="bsr">${btn(early ? 'Ch 19: nobody\'s flying yet' : busy ? 'Ch 19: a crate\'s already coming' : dropOK ? 'Ch 19: call in a supply drop' : 'Supply drop already called today', 'drop', 'go', !pw || !dropOK || ch !== 19)}${btn('Ch 9: emergency channel', 'nine', 'alt', !pw)}</div>
      ${online() ? `<div class="bsr">${CALLS.map((t, i) => btn(t, 'call', 'alt', !pw, `data-i="${i}"`)).join('')}</div>` : ''}
      <div class="bsr">${btn(`Put in batteries (have ${inv().battery || 0})`, 'bat', '', !have('battery') || it.ch > 95)}${btn('Pick it up', 'pick', 'alt')}</div>`;
    bind(box, (a, d) => {
      const it2 = ST.it[id]; if (!it2) return;
      if (a === 'up' || a === 'dn') { ch = ((ch - 1 + (a === 'up' ? 1 : -1) + 40) % 40) + 1; try { A.SND.mech && A.SND.mech('switch', at); } catch { } }
      if (a === 'nine') { ch = 9; }
      if (a === 'drop') { ask('drop'); say('YOU', 'Mayday, mayday — requesting a supply drop at my position. Over.'); snd('r/v_radio', at, { n: 13, gain: 0.45, delay: 1.2 }); setTimeout(() => { say('PILOT', 'Copy that. Dropping a crate near you — watch for the flare.'); refreshUI(); }, 1500); if (!client()) ST.drop = G.day; drainCB(id); }
      if (a === 'call') { const msg = CALLS[+d.i] || CALLS[0]; let name = 'Survivor'; try { name = (MP.players().find(p => p.id === myId()) || {}).name || name; } catch { } say('YOU', msg); try { NET().event('bsCB', { ch, msg, name, from: myId() }); } catch { } drainCB(id); }
      if (a === 'bat') { if (!have('battery')) return; take('battery'); ask('bat', { id }); try { A.SND.battery && A.SND.battery(); } catch { } }
      if (a === 'pick') { host.close('pick'); setTimeout(() => pickUp(c, id, it2), 80); return; }
      refreshUI();
    });
  }, () => { CBUI = null; if (stat) stat.stop(0.3); });
}
function drainCB(id) { const it = ST.it[id]; if (it && !powerAt(it.x, it.z) && !client()) { it.ch = Math.max(0, (it.ch || 0) - 8); publish(); } }
function spotter() {
  const P = A.P; if (!P) return 'Nothing moving.';
  let n = 0; for (const u of Zs()) if (u && u.alive && !u.gone && u.s && Math.hypot(u.s.pos.x - P.s.pos.x, u.s.pos.z - P.s.pos.z) < 70) n++;
  return n ? `Spotter here. I count ${n} of them within a few blocks of you. Stay sharp.` : 'Spotter here. Your area looks clear right now.';
}

// ================================================================ THE BAG: "TRAPS & BASE GEAR" in the CRAFT tab (main.js renderBag hook)
let crafting = null, rerender = null;
const nameOf = id => id === 'battery' ? 'battery' : ((ITEMS[id] && ITEMS[id].name) || id).replace('Handful of nails', 'nails').replace('Wooden boards', 'boards').replace('Empty tin cans', 'tin cans').replace('Coil of wire', 'wire').replace('Electronic parts', 'parts').replace('Cloth rags', 'cloth').replace('Empty bottle', 'bottle').replace('Scrap metal', 'scrap').toLowerCase();
const canMake = R => R.need.every(([id, n]) => have(id, n));
export function bagHtml() {
  if (!A) return '';
  const I = inv(), tk = A.touch;
  const rec = RECIPES.map(R => {
    const D = DEF[R.k], can = canMake(R), own = I[D.item] || 0;
    const chips = R.need.map(([id, n]) => `<span class="cc ${have(id, n) ? 'ok' : 'no'}">${icon(ITEM_ICON[id] || 'box')}${n > 1 ? n + '× ' : ''}${nameOf(id)}</span>`).join('');
    const miss = R.need.find(([id, n]) => !have(id, n));
    return `<div class="rcp ${can ? 'can' : ''}" data-br="${R.k}"><div class="rh"><b class="ri">${icon(D.ic)}</b><span><i>${D.name}${own ? ` <small>· have ${own}</small>` : ''}</i><small>${R.does}</small></span></div><div class="rn">${chips}</div><div class="bar"><u></u></div>`
      + `<div class="bsbtn"><button data-bcraft="${R.k}" ${can && !crafting ? '' : 'disabled'}${!can ? ' class="need"' : ''}>${crafting && crafting.R === R ? 'Making…' : can ? 'Craft' : 'Need ' + (miss[1] > 1 ? miss[1] + '× ' : '') + nameOf(miss[0])}</button>${own ? `<button class="place" data-bplace="${R.k}">Place</button>` : ''}</div></div>`;
  }).join('');
  const mats = ['scrap', 'wire', 'cans', 'parts'].map(id => `<div class="it"><div class="ib">${icon(ITEM_ICON[id])}${I[id] ? `<em>${I[id]}</em>` : ''}</div><div class="nm">${ITEMS[id].name}</div><div class="d">${I[id] ? '' : 'none yet'}</div></div>`).join('');
  return `<section class="pocket craft bsPocket"><h4><span>TRAPS & BASE GEAR</span><small>build, then place it</small></h4><div class="craftList">${rec}</div>`
    + `<h5 class="craftSub">PARTS</h5><div class="craftMats bagGrid">${mats}</div>`
    + `<div class="craftHow"><div class="how">${icon('bgen')}<span><b>Generators</b><small>Portable generators stand by garages, sheds and houses. ${tk ? 'Tap USE' : 'E'} on one: fuel it, start it, carry it to your base. In a power cut it keeps the house it's plugged into lit.</small></span></div>`
    + `<div class="how">${icon('btrap')}<span><b>Traps</b><small>Place them where the dead walk — or lure them over with the noise-maker. Reset a sprung one: ${tk ? 'tap USE' : 'E'} on it.</small></span></div></div></section>`;
}
export function bindBag(body, renderBag) {
  rerender = renderBag; injectCSS();
  if (!body) return;
  for (const b of body.querySelectorAll('[data-bcraft]')) b.onclick = () => {
    const R = RECIPES.find(r => r.k === b.dataset.bcraft); if (!R || crafting || !canMake(R)) return;
    const card = b.closest('.rcp'), bar = card && card.querySelector('.bar u');
    const K = (window.ZA_SAFE && window.ZA_SAFE.craftK) ? window.ZA_SAFE.craftK() : 1;
    crafting = { R, t: 0, dur: R.t * K };
    const P = A.P, at = P ? { x: P.s.pos.x, y: 1, z: P.s.pos.z } : null;
    snd(R.k === 'cans' || R.k === 'decoy' ? 'act/mp_rim' : R.k === 'spike' || R.k === 'pit' ? 'act/mp_board' : 'r/rummage', at, { n: R.k === 'cans' || R.k === 'decoy' || R.k === 'spike' || R.k === 'pit' ? 2 : 29, gain: 0.45, ref: 1.5 });
    if (R.k === 'spike' || R.k === 'trap') for (let i = 1; i < 4; i++) setTimeout(() => snd('act/mp_board', at, { n: 2, gain: 0.4, ref: 1.5 }), i * 520);
    b.disabled = true; b.textContent = 'Making…'; card && card.classList.add('going'); for (const o of body.querySelectorAll('[data-bcraft]')) o.disabled = true;
    A.tick(dt => {
      if (!crafting) return false;
      crafting.t += Math.max(dt, 1 / 60) * (A.G && A.G.state === 'bag' && !online() ? 4 : 1);
      if (bar) bar.style.width = Math.round(clamp(crafting.t / crafting.dur, 0, 1) * 100) + '%';
      if (crafting.t < crafting.dur) return true;
      const ok = canMake(R); if (ok) { for (const [id, n] of R.need) take(id, n); give(DEF[R.k].item, 1); A.toast(`Made a ${DEF[R.k].name.toLowerCase()} — Place it from here`, 'good', DEF[R.k].ic); try { const S2 = ZA().STATS; if (S2 && S2.event) S2.event('craft', { id: R.k }); } catch { } }
      crafting = null; if (rerender && A.G && A.G.state === 'bag') rerender();
      return false;
    });
  };
  for (const b of body.querySelectorAll('[data-bplace]')) b.onclick = () => {
    const k = b.dataset.bplace; if (!have(DEF[k].item)) return;
    try { ZA().closeBag && ZA().closeBag(); } catch { }
    setTimeout(() => startPlacing(k), 120);
  };
}

// ================================================================ styles
function injectCSS() {
  if (document.getElementById('bsCss')) return;
  const s = document.createElement('style'); s.id = 'bsCss';
  s.textContent = `
#actGame .bsUI { width: 100%; display: flex; flex-direction: column; gap: 8px; font-family: Oswald, system-ui, sans-serif; }
#actGame .bss { font-size: 14px; opacity: .88; text-align: center; overflow-wrap: anywhere; } #actGame .bsUI .on { color: #8fe08a; } #actGame .bsUI .no { color: #ff8a70; }
#actGame .bsr { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; padding: 8px 10px; border-radius: 8px; background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.08); }
#actGame .bsr .tx { flex: 1 1 200px; min-width: 0; display: flex; flex-direction: column; gap: 4px; } #actGame .bsr .tx small { font-size: 12px; opacity: .72; }
#actGame .bsb { min-height: 46px; min-width: 88px; padding: 6px 14px; border-radius: 8px; border: 1px solid rgba(255,210,122,.45); background: rgba(255,210,122,.1); color: #fff3d6; font: 600 15px Oswald, system-ui, sans-serif; cursor: pointer; touch-action: manipulation; }
#actGame .bsb.go { background: rgba(120,220,120,.2); border-color: rgba(140,230,140,.6); } #actGame .bsb.alt { background: rgba(255,255,255,.06); border-color: rgba(255,255,255,.25); }
#actGame .bsb:disabled { opacity: .35; cursor: default; }
#actGame .bsf { font-size: 12px; opacity: .6; text-align: center; overflow-wrap: anywhere; }
#actGame .bsg { display: block; height: 10px; border-radius: 5px; background: rgba(0,0,0,.45); box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); overflow: hidden; }
#actGame .bsg i { display: block; height: 100%; background: linear-gradient(90deg, #6bc25a, #b8e06a); transition: width .3s; } #actGame .bsg.low i { background: linear-gradient(90deg, #d0402a, #e8a040); }
#actGame .cbf { display: flex; align-items: center; justify-content: center; gap: 12px; flex-wrap: wrap; padding: 10px; border-radius: 10px; background: linear-gradient(180deg, #3a3d40, #232527); border: 1px solid rgba(255,255,255,.15); }
#actGame .cbf .lcd { min-width: 84px; padding: 2px 10px; border-radius: 6px; background: #1a0503; color: #ff3a1e; font: 700 40px 'Courier New', monospace; text-align: center; text-shadow: 0 0 10px #ff2010; letter-spacing: .08em; }
#actGame .cbf .cbk { display: flex; gap: 6px; } #actGame .cbf .cbs { font-size: 13px; opacity: .8; }
#actGame .cblog { min-height: 70px; max-height: 140px; overflow: auto; padding: 8px 10px; border-radius: 8px; background: rgba(0,0,0,.35); font: 13px 'Special Elite', monospace; color: #d8e8c8; display: flex; flex-direction: column; gap: 5px; }
#actGame .cbl b { color: #ffd27a; font-family: Oswald, sans-serif; font-weight: 500; margin-right: 6px; letter-spacing: .08em; } #actGame .cbl.dim { opacity: .45; }
#bsCancel { position: fixed; left: 50%; top: calc(env(safe-area-inset-top) + 150px); transform: translateX(-50%); z-index: 60; min-height: 44px; padding: 8px 18px; border-radius: 22px; border: 1px solid rgba(255,140,120,.6); background: rgba(20,12,10,.8); color: #ffd9cf; font: 600 15px Oswald, system-ui, sans-serif; cursor: pointer; touch-action: manipulation; }
@media (max-height: 500px) { #bsCancel { top: calc(env(safe-area-inset-top) + 62px); left: auto; right: calc(env(safe-area-inset-right) + 96px); transform: none; padding: 6px 14px; font-size: 14px; min-height: 44px; } }
.pocket.craft.bsPocket .bsbtn { display: flex; gap: 8px; margin-top: auto; } .pocket.craft.bsPocket .bsbtn button { flex: 1; }
.pocket.craft.bsPocket .bsbtn button.place { background: linear-gradient(180deg, #5cae5a, #3a7a38); color: #0e1a0c; border-color: rgba(180,240,170,.7); font-family: 'Bebas Neue', Oswald, sans-serif; font-size: 20px; letter-spacing: .18em; }
.pocket.craft.bsPocket .ri .ic, .pocket.craft.bsPocket .cc .ic { color: inherit; }
.pocket.craft.bsPocket .cc .ic { width: 15px; height: 15px; }
html.touch .pocket.craft.bsPocket .rcp button { min-height: 44px; }
`;
  document.head.appendChild(s);
}

// ================================================================ every frame (act/core.js runs it: single player and online)
export function frame(dt) {
  const W = A.world, G = A.G; if (!W || !G) return true;
  netInit(); hookPower(W);
  if (W !== worldRef) { clearVis(); worldRef = W; askedFor = null; lastAbs = null; FL = []; flWorld = null; }
  if (G.runId !== runRef) { runRef = G.runId; if (!pendingSave) { clearVis(); ST = blank(); rev++; } }
  if (pendingSave && G.state === 'play') { const d = pendingSave; pendingSave = null; if (d.map === W.mapId) { clearVis(); ST = { ...blank(), ...d }; for (const k in ST.it) ST.it[k].by = 0; rev++; } }
  if (client() && askedFor !== W && G.state !== 'title' && G.state !== 'loading') { askedFor = W; try { NET().event('bsr', {}, { to: NET().hostId() }); } catch { } }
  if (!client() && G.state === 'play' && W.mapInfo && (ST.map !== W.mapId || !ST.seeded)) { if (ST.map !== W.mapId) ST = { ...blank(), map: W.mapId }; try { seed(); } catch (e) { console.error('[base] seed', e); ST.seeded = true; } publish(); }
  if (rev !== rev0) { rev0 = rev; try { sync(); } catch (e) { console.error('[base] sync', e); } }
  placingFrame(dt);
  if (G.state === 'play' || G.state === 'bag') { if (!client()) { try { trapsFrame(dt); } catch (e) { console.error('[base] traps', e); } } hostFrame(dt); }
  powerFrame();
  pitFrame();
  try { visFrame(dt); } catch (e) { console.error('[base] vis', e); }
  return true;
}

export function init(api) {
  A = api;
  try { window.ZA_BASE = _test; } catch { }
}
// ================================================================ for tests and main.js (window.ZA_BASE)
export const _test = {
  get ST() { return ST; }, set ST(v) { ST = v; rev++; }, DEF, RECIPES, VIS, HOLD, ask, hostDo, fits, startPlacing, stopPlacing, placeNow, get PL() { return PL; },
  snap, restore, bagHtml, bindBag, housePowered, powerAt, get pwHere() { return pwHere; }, genHouse, trigger, fired, roofSpot, SLOTS, carryGen, sync: () => { rev++; },
};
