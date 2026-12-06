// ============================================================================================================
// js/outdoor.js — [w9] OUTDOOR SURVIVAL LIFE: the shared half (js/act/outdoor.js is the activities half).
//
//   · the new things in your pack: a FISHING ROD, a WATERING CAN, SEED PACKETS (carrot, tomato, potato, pumpkin),
//     the fish you catch (raw: cook them!), grilled fish, vegetables, roast vegetables, wild berries, mushrooms
//     (chanterelles are good; the white ones with a ring on the stem are not). Their icons, their 3D models (in your
//     hand when you eat them), where they turn up (seeds and the odd rod in sheds and garages), and the OUTDOORS
//     pocket in the backpack.
//   · the models everything is built from: the rod (blank, cork grip, reel, guides), the line, a red-and-white
//     float, every kind of fish, the watering can, the garden plants at each stage, a fish stringer on your belt.
//   · what you ATE: raw fish or the white mushrooms can give you food poisoning; a hot cooked meal heals you a little.
//   · ONLINE: friends see your rod, its line and float while you fish, the fish you hold up when you land one, and the
//     stringer of fish on your belt; a lit campfire, a planted / watered / harvested bed and a picked bush show for
//     them too (one small 'od' event: mp.js hooks.od).
// Saved state (garden beds, rain barrels, what you've picked or taken, the can's water) rides in the run save as
// G.stats.od (main.js saves G.stats with the run; ?nosave=1 saves nothing).
// ============================================================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ITEMS, LOOT_KINDS } from './loot.js';
import { ICON_P, ITEM_ICON } from './icons.js';
// (mp.js is loaded lazily: a static import here would join the zombies.js / mpmodes.js import cycle early)
let MP = null;
export function linkMP() { if (MP) return Promise.resolve(MP); return import('./mp.js').then(m => { MP = m; hookMP(); return m; }).catch(() => null); }

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ZA = () => window.ZA || {};
export const OD = { A: null };

// ================================================================================================ ITEMS
// crops: the seed packet, what grows, how long (game hours: 40 real seconds each), what a bed gives you
export const CROPS = {
  carrot: { name: 'Carrots', seed: 'seedCarrot', item: 'carrot', hours: 18, yield: [4, 6], col: 0xe07020 },
  tomato: { name: 'Tomatoes', seed: 'seedTomato', item: 'tomato', hours: 26, yield: [5, 8], col: 0xd8281c },
  potato: { name: 'Potatoes', seed: 'seedPotato', item: 'potato', hours: 22, yield: [4, 7], col: 0xb89058 },
  pumpkin: { name: 'Pumpkins', seed: 'seedPumpkin', item: 'pumpkin', hours: 34, yield: [1, 2], col: 0xe8781a },
};
// fish: weight in kg, how hard they fight, how many grilled portions, colours (back, belly, fins), body proportions
export const FISH = {
  bluegill: { name: 'Bluegill', kg: [0.1, 0.4], fight: 0.7, por: 1, back: 0x2e4a3a, belly: 0xe8b050, fin: 0x22302a, len: 0.2, h: 0.55, w: 0.4 },
  perch: { name: 'Yellow perch', kg: [0.15, 0.6], fight: 0.8, por: 1, back: 0x4a5a2a, belly: 0xe6d890, fin: 0xd06a20, len: 0.25, h: 0.36, w: 0.32, bars: 1 },
  bass: { name: 'Largemouth bass', kg: [0.6, 3.2], fight: 1.3, por: 2, back: 0x34462a, belly: 0xe8e4c8, fin: 0x3a4a30, len: 0.42, h: 0.34, w: 0.3 },
  catfish: { name: 'Channel catfish', kg: [0.8, 4.5], fight: 1.45, por: 3, back: 0x4a4e52, belly: 0xd8d8d0, fin: 0x3a3c40, len: 0.55, h: 0.22, w: 0.26, whisk: 1 },
  carp: { name: 'Common carp', kg: [1.2, 6.0], fight: 1.6, por: 3, back: 0x6a5a2a, belly: 0xe0c880, fin: 0x8a5a30, len: 0.55, h: 0.34, w: 0.3 },
  trout: { name: 'Rainbow trout', kg: [0.4, 2.0], fight: 1.2, por: 2, back: 0x3a5a4a, belly: 0xeae6e0, fin: 0x6a7a6a, len: 0.4, h: 0.26, w: 0.24, stripe: 0xd86a7a },
  tilapia: { name: 'Tilapia', kg: [0.3, 1.4], fight: 0.95, por: 1, back: 0x4a5a5a, belly: 0xd8dcd8, fin: 0x8a4a4a, len: 0.3, h: 0.46, w: 0.3 },
  pbass: { name: 'Peacock bass', kg: [0.8, 4.0], fight: 1.5, por: 2, back: 0x5a7a2a, belly: 0xf0c040, fin: 0xd04020, len: 0.48, h: 0.32, w: 0.28, bars: 1 },
  piranha: { name: 'Red-bellied piranha', kg: [0.2, 0.9], fight: 1.0, por: 1, back: 0x5a6068, belly: 0xd8301c, fin: 0x3a3a3a, len: 0.24, h: 0.62, w: 0.32 },
  mackerel: { name: 'Mackerel', kg: [0.3, 1.1], fight: 1.1, por: 1, back: 0x2a4a6a, belly: 0xeef0f2, fin: 0x2a3a4a, len: 0.34, h: 0.22, w: 0.22, bars: 1 },
  snapper: { name: 'Red snapper', kg: [0.8, 3.0], fight: 1.35, por: 2, back: 0xc8443a, belly: 0xf2c0b0, fin: 0xd05040, len: 0.45, h: 0.38, w: 0.28 },
};
// what's in each kind of water: [species | 'boot' | 'can', weight]
export const WATERS = {
  pond: [['bluegill', 6], ['perch', 4], ['bass', 3], ['catfish', 1.6], ['carp', 1.6], ['boot', 0.6], ['can', 0.6]],
  creek: [['trout', 5], ['bluegill', 3], ['perch', 3], ['bass', 1.2], ['boot', 0.5]],
  river: [['tilapia', 5], ['pbass', 3], ['piranha', 3], ['catfish', 2], ['boot', 0.5]],
  sea: [['mackerel', 6], ['snapper', 3], ['boot', 0.4]],
  oasis: [['tilapia', 6], ['carp', 3], ['catfish', 1.5], ['can', 0.8]],
  moat: [['carp', 4], ['catfish', 3], ['bluegill', 3], ['boot', 1], ['can', 1]],
};
const fishItem = sp => 'fish_' + sp;
export const RAW_FISH = Object.keys(FISH).map(fishItem);
export const VEG = ['carrot', 'tomato', 'potato', 'pumpkin'];
export const COOKABLE = [...RAW_FISH, 'carrot', 'potato', 'pumpkin', 'mushroom'];
export const SEEDS = Object.values(CROPS).map(c => c.seed);
export const FOODS = ['fishCooked', 'vegRoast', 'carrot', 'tomato', 'potato', 'pumpkin', 'berries', 'mushroom', 'mushroomBad', 'mango', ...RAW_FISH];
{
  const I = ITEMS;
  I.rod = { name: 'Fishing rod', icon: '🎣', cat: 'tool', w: 0.6 };
  I.wcan = { name: 'Watering can', icon: '🚿', cat: 'tool', w: 0.8 };
  I.seedCarrot = { name: 'Carrot seeds', icon: '🌱', cat: 'tool', w: 0.02 };
  I.seedTomato = { name: 'Tomato seeds', icon: '🌱', cat: 'tool', w: 0.02 };
  I.seedPotato = { name: 'Seed potatoes', icon: '🌱', cat: 'tool', w: 0.1 };
  I.seedPumpkin = { name: 'Pumpkin seeds', icon: '🌱', cat: 'tool', w: 0.02 };
  for (const sp in FISH) I[fishItem(sp)] = { name: FISH[sp].name + ' (raw)', icon: '🐟', cat: 'food', food: 5, water: 2, use: 'Eat raw', w: 0.4, raw: 1 };
  I.fishCooked = { name: 'Grilled fish', icon: '🐟', cat: 'food', food: 28, water: 3, use: 'Eat' };
  I.carrot = { name: 'Carrot', icon: '🥕', cat: 'food', food: 8, water: 5, use: 'Eat' };
  I.tomato = { name: 'Tomato', icon: '🍅', cat: 'food', food: 6, water: 10, use: 'Eat' };
  I.potato = { name: 'Potato', icon: '🥔', cat: 'food', food: 5, water: 1, use: 'Eat raw', raw: 1 };
  I.pumpkin = { name: 'Pumpkin', icon: '🎃', cat: 'food', food: 12, water: 4, use: 'Eat raw', w: 1.2 };
  I.vegRoast = { name: 'Roast vegetables', icon: '🍲', cat: 'food', food: 24, water: 4, stam: 10, use: 'Eat' };
  I.berries = { name: 'Wild blackberries', icon: '🫐', cat: 'food', food: 6, water: 5, stam: 6, use: 'Eat' };
  I.mushroom = { name: 'Chanterelles', icon: '🍄', cat: 'food', food: 5, water: 1, use: 'Eat' };
  I.mushroomBad = { name: 'White mushrooms', icon: '🍄', cat: 'food', food: 4, water: 1, use: 'Eat' };
  I.mango = { name: 'Mango', icon: '🥭', cat: 'food', food: 12, water: 8, use: 'Eat' };
  // icons (line drawings, 24×24, like the others)
  Object.assign(ICON_P, {
    fish: '<path d="M3 12c3-4.5 8.5-5.5 13-2.2L20.5 7v10L16 14.2C11.5 17.5 6 16.5 3 12z"/><circle cx="7.6" cy="11.2" r=".9"/><path d="M11 9.6c.7 1.5.7 3.3 0 4.8"/>',
    rod: '<path d="M4 20.5L19 3.5"/><path d="M19 3.5v10.5"/><circle cx="19" cy="15.6" r="1.6"/><circle cx="7.4" cy="16.6" r="2.1"/><path d="M5.4 18.4l-1.9 1.9"/>',
    wcan: '<path d="M5 9.5h9.5v9.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z"/><path d="M14.5 12.5l5.5-4.5"/><path d="M19 6.5l2 2.5"/><path d="M7.5 9.5a2.5 2.5 0 0 1 5 0"/>',
    seeds: '<path d="M6 3.5h12v17H6z"/><path d="M12 15.5v-4"/><path d="M12 12.5c-2.4 0-3.4-1.6-3.4-3.4 2 0 3.4 1.2 3.4 3.4zM12 11.5c.2-2.2 1.6-3.4 3.6-3.4 0 2-1.4 3.4-3.6 3.4z"/><path d="M8.5 18h7"/>',
    carrot: '<path d="M14.5 9.5L5 20l1.2-5.6L14.5 9.5z"/><path d="M5 20l9.5-10.5c1.2-1.2 3-1.2 4 0s1 2.8-.2 4L9 20.5z"/><path d="M16.5 8l1.5-4.5M18 9.5l3.5-1.5M17 8.5l3-3"/>',
    tomato: '<circle cx="12" cy="13.5" r="7"/><path d="M9 7.5l3 1.8 3-1.8M12 9.3V5.5"/>',
    potato: '<path d="M5 13c-1-4 3-8 8-8s7.5 3 6.5 7.5S15 20 10.5 19.5 6 17 5 13z"/><circle cx="10" cy="11" r=".5"/><circle cx="14.5" cy="13.5" r=".5"/><circle cx="11" cy="15.5" r=".5"/>',
    pumpkin: '<path d="M12 7.5c-5 0-8 2.6-8 6.5s3 6.5 8 6.5 8-2.6 8-6.5-3-6.5-8-6.5z"/><path d="M12 7.5c-2 2-2 11 0 13M12 7.5c2 2 2 11 0 13"/><path d="M12 7.5V4.5l2-1"/>',
    berries: '<circle cx="9" cy="14" r="3"/><circle cx="15" cy="14.5" r="3"/><circle cx="12" cy="18.5" r="2.8"/><path d="M12 11V6.5c2-.3 4 .3 5.5 2"/>',
    mushroom: '<path d="M3.5 12c0-4.7 3.8-8 8.5-8s8.5 3.3 8.5 8z"/><path d="M9.5 12v6.5a2.5 2.5 0 0 0 5 0V12"/><circle cx="9" cy="8.5" r=".6"/><circle cx="14.5" cy="7.5" r=".6"/>',
    stew: '<path d="M3.5 11.5h17a8.5 8.5 0 0 1-17 0z"/><path d="M8.5 8.5c0-1.5 1.5-1.5 1.5-3M13 8.5c0-1.5 1.5-1.5 1.5-3"/>',
  });
  Object.assign(ITEM_ICON, { rod: 'rod', wcan: 'wcan', seedCarrot: 'seeds', seedTomato: 'seeds', seedPotato: 'seeds', seedPumpkin: 'seeds', fishCooked: 'fish', carrot: 'carrot', tomato: 'tomato', potato: 'potato', pumpkin: 'pumpkin', vegRoast: 'stew', berries: 'berries', mushroom: 'mushroom', mushroomBad: 'mushroom', mango: 'apple' });
  for (const sp in FISH) ITEM_ICON[fishItem(sp)] = 'fish';
  // where they turn up: seed packets in sheds and garages (people grew things), the odd rod and watering can
  const add = (kind, rows) => { const T = LOOT_KINDS[kind]; if (T && Array.isArray(T.items)) for (const r of rows) T.items.push(r); };
  add('shed', [['seedCarrot', 2.6, 1, 2], ['seedTomato', 2.2, 1, 1], ['seedPotato', 1.8, 1, 1], ['seedPumpkin', 1.4, 1, 1], ['rod', 1.2, 1, 1], ['wcan', 1.4, 1, 1]]);
  add('garage', [['seedCarrot', 1, 1, 1], ['seedTomato', 0.8, 1, 1], ['rod', 1.2, 1, 1]]);
  add('market', [['seedTomato', 1, 1, 1], ['carrot', 2, 1, 3], ['tomato', 2, 1, 3]]);
}

// ================================================================================================ SAVE (G.stats.od)
export function save() {
  const G = OD.A && OD.A.G; if (!G) return { beds: {}, dug: [], barrels: {}, picked: {}, took: {}, can: 0 };
  G.stats ||= {};
  let s = G.stats.od; if (!s || typeof s !== 'object') s = G.stats.od = {};
  s.beds ||= {}; s.dug ||= []; s.barrels ||= {}; s.picked ||= {}; s.took ||= {}; if (typeof s.can !== 'number') s.can = 0;
  return s;
}
// game time in hours since the run began (the clock jumps when you sleep: plants grow overnight)
export function gameHours() { const G = OD.A && OD.A.G; return G ? (G.day - 1) * 24 + (G.hour || 0) : 0; }

// ================================================================================================ MATERIALS + MODELS
let MT = null;
export function mats() {
  if (MT) return MT;
  const S = (o) => new THREE.MeshStandardMaterial(o);
  MT = {
    blank: S({ color: 0x1a1d21, roughness: 0.3, metalness: 0.45 }),
    cork: S({ color: 0xb08a58, roughness: 0.95 }),
    reel: S({ color: 0xb9bdc2, roughness: 0.28, metalness: 0.85 }),
    reelDark: S({ color: 0x23262a, roughness: 0.45, metalness: 0.5 }),
    bobRed: S({ color: 0xe0281c, roughness: 0.35 }),
    bobWhite: S({ color: 0xf4f2ea, roughness: 0.35 }),
    line: new THREE.LineBasicMaterial({ color: 0xf0f0e6, transparent: true, opacity: 0.75 }),
    fish: S({ vertexColors: true, roughness: 0.38, metalness: 0.08, side: THREE.DoubleSide }),
    fishCooked: S({ vertexColors: true, roughness: 0.75, metalness: 0, color: 0x9a6a3a, side: THREE.DoubleSide }),
    can: S({ color: 0x5f7f5a, roughness: 0.45, metalness: 0.6 }),
    canDark: S({ color: 0x3c4a3a, roughness: 0.5, metalness: 0.6 }),
    rope: S({ color: 0x8a7650, roughness: 1 }),
    leaf: S({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }),
    fruit: S({ vertexColors: true, roughness: 0.42 }),
    fruitGreen: S({ vertexColors: true, roughness: 0.5, color: 0x8ab050 }),
    paper: S({ color: 0xe8dcc0, roughness: 0.9 }),
    stream: new THREE.MeshStandardMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.5, roughness: 0.05, depthWrite: false }),
    ring: new THREE.MeshBasicMaterial({ color: 0xe8f4f4, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }),
  };
  return MT;
}
const colorize = (g, col) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count, c = new Float32Array(n * 3), cc = new THREE.Color(col); for (let i = 0; i < n; i++) { c[i * 3] = cc.r; c[i * 3 + 1] = cc.g; c[i * 3 + 2] = cc.b; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
const merge = parts => { const g = mergeGeometries(parts.map(p => { p = p.index ? p.toNonIndexed() : p; if (p.attributes.uv) p.deleteAttribute('uv'); return p; })); return g; };

// the rod, its butt at the origin, the blank up +y (2.2 m); rod.userData.tip is the tip's local y
export function makeRod() {
  const m = mats(), g = new THREE.Group();
  const add = (geo, mat) => { const o = new THREE.Mesh(geo, mat); o.castShadow = true; g.add(o); return o; };
  add(new THREE.CylinderGeometry(0.0035, 0.0105, 1.9, 6).translate(0, 1.25, 0), m.blank);
  add(new THREE.CylinderGeometry(0.0165, 0.014, 0.34, 10).translate(0, 0.1, 0), m.cork);
  add(new THREE.CylinderGeometry(0.019, 0.019, 0.03, 10).translate(0, -0.08, 0), m.reelDark);   // the butt cap
  add(new THREE.CylinderGeometry(0.012, 0.016, 0.06, 8).translate(0, 0.3, 0), m.reelDark);     // the winding check
  // a spinning reel hung under the seat: the foot, the body, the spool, the bail, the crank
  const R = merge([
    new THREE.BoxGeometry(0.008, 0.05, 0.02).translate(0, 0.2, -0.022),
    new THREE.CylinderGeometry(0.022, 0.026, 0.05, 12).rotateX(Math.PI / 2).translate(0, 0.2, -0.055),
    new THREE.CylinderGeometry(0.03, 0.03, 0.03, 14).rotateX(Math.PI / 2).translate(0, 0.2, -0.095),
    new THREE.TorusGeometry(0.031, 0.0022, 4, 14, Math.PI).rotateY(Math.PI / 2).translate(0, 0.2, -0.1),
    new THREE.BoxGeometry(0.05, 0.006, 0.006).translate(0.035, 0.2, -0.06),
    new THREE.CylinderGeometry(0.006, 0.006, 0.02, 6).rotateZ(Math.PI / 2).translate(0.065, 0.2, -0.06),
  ]);
  add(R, m.reel);
  const guides = []; for (const y of [0.55, 0.95, 1.35, 1.75, 2.12]) { const r = 0.012 - y * 0.003; guides.push(new THREE.TorusGeometry(r, 0.0018, 4, 8).translate(0, y, -0.012 - r)); }
  add(merge(guides), m.reel);
  g.userData.tip = 2.19;
  return g;
}
// the float: red cap, white body, a little antenna
export function makeBobber() {
  const m = mats(), g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), m.bobRed));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 1.5, 1), m.bobWhite));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.06, 4).translate(0, 0.055, 0), m.bobRed));
  return g;
}
export function makeLine(n = 18) {
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
  const L = new THREE.Line(geo, mats().line); L.frustumCulled = false; L.visible = false; return L;
}
// sag a line from a to b (k: how much it droops)
export function lineTo(L, a, b, sag = 0.2) {
  const pa = L.geometry.attributes.position, n = pa.count;
  for (let i = 0; i < n; i++) { const k = i / (n - 1); pa.setXYZ(i, lerp(a.x, b.x, k), lerp(a.y, b.y, k) - Math.sin(k * Math.PI) * sag, lerp(a.z, b.z, k)); }
  pa.needsUpdate = true; L.visible = true;
}
// a fish, head up +y, its length 1 (scale it by the species' length); vertex colours: back, belly, fins
const FG = new Map();
export function fishGeo(sp) {
  if (FG.has(sp)) return FG.get(sp);
  const F = FISH[sp] || FISH.bluegill;
  const body = new THREE.SphereGeometry(0.5, 16, 10), p = body.attributes.position;
  const back = new THREE.Color(F.back), belly = new THREE.Color(F.belly), stripe = F.stripe ? new THREE.Color(F.stripe) : null, c = new THREE.Color();
  const cols = [];
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = (y + 0.5);   // 0 tail .. 1 head
    const taper = 0.32 + 0.68 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5) * (t > 0.85 ? 1 - (t - 0.85) * 1.6 : 1);
    x *= F.w * taper; z *= F.h * 2 * taper;
    p.setXYZ(i, x, y, z);
    const up = clamp(z / (F.h + 1e-3) * 0.9 + 0.5, 0, 1);
    c.copy(belly).lerp(back, Math.pow(up, 0.7));
    if (stripe && Math.abs(z) < F.h * 0.25) c.lerp(stripe, 0.55);
    if (F.bars && Math.sin(t * 34) > 0.55 && up > 0.45) c.multiplyScalar(0.62);
    cols.push(c.r, c.g, c.b);
  }
  body.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); body.computeVertexNormals();
  const fin = col => g => colorize(g, col);
  const tail = new THREE.BufferGeometry(); tail.setAttribute('position', new THREE.Float32BufferAttribute([0, -0.44, 0, 0, -0.72, F.h * 0.95, 0, -0.62, 0, 0, -0.44, 0, 0, -0.62, 0, 0, -0.72, -F.h * 0.95], 3)); tail.computeVertexNormals();
  const dors = new THREE.BufferGeometry(); dors.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.22, F.h * 0.9, 0, -0.18, F.h * 0.78, 0, -0.05, F.h * 1.35], 3)); dors.computeVertexNormals();
  const anal = new THREE.BufferGeometry(); anal.setAttribute('position', new THREE.Float32BufferAttribute([0, -0.1, -F.h * 0.7, 0, -0.3, -F.h * 0.5, 0, -0.26, -F.h * 0.95], 3)); anal.computeVertexNormals();
  const eye = new THREE.SphereGeometry(0.03, 6, 4);
  const parts = [colorize(body, 0xffffff), fin(F.fin)(tail), fin(F.fin)(dors), fin(F.fin)(anal), colorize(eye.clone().translate(F.w * 0.33, 0.36, F.h * 0.25), 0x101010), colorize(eye.clone().translate(-F.w * 0.33, 0.36, F.h * 0.25), 0x101010)];
  parts[0] = body.index ? (() => { const b = body.toNonIndexed(); b.deleteAttribute('uv'); return b; })() : body;
  if (F.whisk) for (const s of [-1, 1]) parts.push(colorize(new THREE.CylinderGeometry(0.004, 0.002, 0.22, 3).rotateZ(s * 0.9).translate(s * 0.08, 0.5, 0.02), 0x2a2a2a));
  const g = merge(parts); g.computeBoundingSphere();
  FG.set(sp, g); return g;
}
export function makeFish(sp, cooked = false) {
  const F = FISH[sp] || FISH.bluegill, m = new THREE.Mesh(fishGeo(sp), cooked ? mats().fishCooked : mats().fish);
  m.scale.setScalar(F.len); m.castShadow = true; return m;
}
// the watering can: a galvanised body, a long spout with a rose, a top handle (its spout points +z, base at y 0)
export function makeCan() {
  const m = mats(), g = new THREE.Group();
  const add = (geo, mat) => { const o = new THREE.Mesh(geo, mat); o.castShadow = true; g.add(o); return o; };
  add(new THREE.CylinderGeometry(0.11, 0.12, 0.24, 16).translate(0, 0.12, 0), m.can);
  add(new THREE.TorusGeometry(0.11, 0.008, 5, 18).rotateX(Math.PI / 2).translate(0, 0.24, 0), m.canDark);
  add(new THREE.CylinderGeometry(0.012, 0.02, 0.36, 8).rotateX(Math.PI / 2 - 0.65).translate(0, 0.2, 0.2), m.can);
  add(new THREE.CylinderGeometry(0.03, 0.014, 0.04, 10).rotateX(Math.PI / 2 - 0.65).translate(0, 0.32, 0.37), m.canDark);
  add(new THREE.TorusGeometry(0.09, 0.01, 5, 12, Math.PI).translate(0, 0.25, -0.02).rotateY(Math.PI / 2), m.canDark);
  g.userData.spout = V(0, 0.33, 0.38);
  return g;
}
// one plant of a crop at a growth stage (0 sprout .. 3 ripe): { leaf, fruit } geometries, base at y 0
const PG = new Map();
export function plantGeo(crop, stage) {
  const key = crop + stage; if (PG.has(key)) return PG.get(key);
  const L = [], Fr = [], gr = new THREE.Color(0x3f7a2a), gr2 = new THREE.Color(0x5a9a34), stem = 0x4a6a2a;
  const leaf = (x, y, z, s, yaw, tilt, col = gr) => L.push(colorize(new THREE.CircleGeometry(1, 5).scale(0.45 * s, s, 1).translate(0, s, 0).rotateX(-tilt).rotateY(yaw).translate(x, y, z), col));
  const blade = (x, z, h, yaw, tilt) => L.push(colorize(new THREE.PlaneGeometry(0.016, h).translate(0, h / 2, 0).rotateX(-tilt).rotateY(yaw).translate(x, 0, z), gr2));
  const k = [0.25, 0.55, 0.85, 1][stage];
  if (crop === 'carrot') {
    for (let i = 0; i < 9; i++) blade(0, 0, 0.32 * k, i * 2.4, 0.18 + (i % 3) * 0.14);
    for (let i = 0; i < 9; i++) leaf(0, 0.22 * k, 0, 0.045 * k, i * 2.4, 0.5 + (i % 2) * 0.3, gr2);
    if (stage >= 2) Fr.push(colorize(new THREE.ConeGeometry(0.022, 0.06, 8).rotateX(Math.PI).translate(0, 0.012, 0), 0xffffff));
  } else if (crop === 'tomato') {
    L.push(colorize(new THREE.CylinderGeometry(0.008, 0.012, 0.75 * k, 5).translate(0, 0.375 * k, 0), stem));
    if (stage >= 1) L.push(colorize(new THREE.CylinderGeometry(0.006, 0.006, 0.95, 4).translate(0.04, 0.42, 0), 0x8a6a40));   // the cane it's tied to
    const n = 4 + stage * 4; for (let i = 0; i < n; i++) { const y = (0.1 + (i / n) * 0.6) * k; leaf(Math.cos(i * 2.3) * 0.04, y, Math.sin(i * 2.3) * 0.04, 0.07 * (0.6 + k * 0.4), i * 2.3, 0.9, i % 2 ? gr : gr2); }
    if (stage >= 2) for (let i = 0; i < 6; i++) Fr.push(colorize(new THREE.SphereGeometry(0.03, 8, 6).translate(Math.cos(i * 1.9) * 0.08, (0.22 + (i % 3) * 0.14) * k, Math.sin(i * 1.9) * 0.08), 0xffffff));
  } else if (crop === 'potato') {
    const n = 5 + stage * 4; for (let i = 0; i < n; i++) { const a = i * 2.4, r = 0.03 + (i / n) * 0.12 * k; leaf(Math.cos(a) * r, 0.04 + (i % 3) * 0.08 * k, Math.sin(a) * r, 0.07 * (0.5 + k * 0.5), a, 1.0, i % 2 ? gr : gr2); }
    if (stage >= 2) for (let i = 0; i < 5; i++) Fr.push(colorize(new THREE.SphereGeometry(0.012, 5, 4).translate(Math.cos(i * 1.3) * 0.08, 0.3 * k, Math.sin(i * 1.3) * 0.08), 0xffffff));   // white flowers
  } else {   // pumpkin: big leaves on a sprawling vine, the fruit on the ground
    const n = 3 + stage * 3; for (let i = 0; i < n; i++) { const a = i * 2.1, r = 0.05 + (i / n) * 0.35 * k; leaf(Math.cos(a) * r, 0.05 + (i % 2) * 0.05, Math.sin(a) * r, 0.1 * (0.5 + k * 0.6), a, 1.25, i % 2 ? gr : gr2); }
    if (stage >= 2) { const s = stage === 3 ? 1 : 0.5; Fr.push(colorize(new THREE.SphereGeometry(0.2 * s, 16, 10).scale(1, 0.72, 1).translate(0.14, 0.13 * s, 0.05), 0xffffff)); Fr.push(colorize(new THREE.CylinderGeometry(0.014, 0.018, 0.07, 5).translate(0.14, 0.27 * s, 0.05), 0x5a4a2a)); }
  }
  const out = { leaf: L.length ? merge(L) : null, fruit: Fr.length ? merge(Fr) : null };
  if (out.leaf) out.leaf.computeVertexNormals();
  PG.set(key, out); return out;
}

// ================================================================================================ ITEM MODELS (backpack.js itemModel)
// (in your hand when you eat it; long axis +y, centred)
const vegMat = col => new THREE.MeshStandardMaterial({ color: col, roughness: 0.55 });
const IM = {
  rod: (add, g) => { const r = makeRod(); r.scale.setScalar(0.2); r.position.y = -0.2; g.add(r); return 0.015; },
  wcan: (add, g) => { const c = makeCan(); c.position.y = -0.12; g.add(c); return 0.05; },
  carrot: add => { add(new THREE.ConeGeometry(0.02, 0.16, 10).rotateX(Math.PI), vegMat(0xe07020)); add(new THREE.CylinderGeometry(0.004, 0.008, 0.06, 5).translate(0, 0.1, 0), vegMat(0x4a8a2a)); return 0.02; },
  tomato: add => { add(new THREE.SphereGeometry(0.04, 12, 8).scale(1, 0.85, 1), vegMat(0xd8281c)); add(new THREE.CylinderGeometry(0.014, 0.01, 0.01, 5).translate(0, 0.035, 0), vegMat(0x3a6a2a)); return 0.04; },
  potato: add => { add(new THREE.SphereGeometry(0.04, 9, 7).scale(0.85, 1.25, 0.75), vegMat(0xb89058)); return 0.035; },
  pumpkin: add => { add(new THREE.SphereGeometry(0.09, 14, 10).scale(1, 0.75, 1), vegMat(0xe8781a)); add(new THREE.CylinderGeometry(0.01, 0.014, 0.05, 5).translate(0, 0.075, 0), vegMat(0x5a4a2a)); return 0.08; },
  berries: add => { const m = vegMat(0x2a1430); for (let i = 0; i < 6; i++) add(new THREE.SphereGeometry(0.012, 6, 5), m).position.set(Math.cos(i * 2) * 0.015, (i % 3) * 0.01, Math.sin(i * 2) * 0.015); return 0.02; },
  mushroom: (add, g, bad) => { add(new THREE.CylinderGeometry(0.01, 0.012, 0.05, 6).translate(0, -0.02, 0), vegMat(bad ? 0xf0eee6 : 0xe8b040)); add(bad ? new THREE.SphereGeometry(0.032, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2) : new THREE.ConeGeometry(0.03, 0.03, 10, 1, true).rotateX(Math.PI).translate(0, 0.02, 0), vegMat(bad ? 0xf4f2ea : 0xe8a830)); return 0.012; },
  vegRoast: add => { add(new THREE.CylinderGeometry(0.004, 0.004, 0.24, 4), vegMat(0x7a5a3a)); for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.03, 0.03, 0.03), vegMat([0xa85a20, 0x9a7a40, 0x8a3a1a, 0xb87a2a][i])).position.y = -0.06 + i * 0.04; return 0.02; },
  fishCooked: (add, g) => { const f = makeFish('bass', true); f.scale.setScalar(0.3); g.add(f); return 0.02; },
  mango: add => { add(new THREE.SphereGeometry(0.045, 12, 8).scale(0.8, 1.25, 0.75), vegMat(0xe8a028)); add(new THREE.CylinderGeometry(0.003, 0.004, 0.02, 4).translate(0, 0.058, 0), vegMat(0x4a3a20)); return 0.035; },
};
for (const sp in FISH) IM[fishItem(sp)] = (add, g) => { const f = makeFish(sp); f.scale.setScalar(Math.min(0.32, FISH[sp].len)); g.add(f); return 0.02; };
for (const id of SEEDS) IM[id] = add => { add(new THREE.BoxGeometry(0.07, 0.11, 0.008), mats().paper); add(new THREE.PlaneGeometry(0.05, 0.05).translate(0, 0.01, 0.0045), vegMat(CROPS[Object.keys(CROPS).find(k => CROPS[k].seed === id)].col)); return 0.006; };
try { window.ZA_ITEM_MODEL = (id, add, g) => { if (id === 'mushroomBad') return IM.mushroom(add, g, true); const f = IM[id]; return f ? f(add, g) : null; }; } catch { }

// ================================================================================================ THE BACKPACK'S OUTDOORS POCKET
// main.js renderBag: + ZA_OD.bagHtml(tile, pocket, items)
const DESC = {
  rod: 'aim at water and press USE to cast', wcan: c => `${Math.round(c * 8)} of 8 litres · fill at a rain barrel or water`,
  seed: 'plant at a garden bed (USE)', raw: 'raw — cook it on a campfire',
};
export function bagHtml(tile, pocket, items) {
  const A = OD.A, G = A && A.G; if (!G || !G.inv) return '';
  const inv = G.inv, has = id => (inv[id] || 0) > 0;
  const tools = [];
  if (has('rod')) tools.push(tile('rod', inv.rod > 1 ? inv.rod : 0, DESC.rod, ''));
  if (has('wcan')) tools.push(tile('wcan', 0, DESC.wcan(save().can), ''));
  for (const id of SEEDS) if (has(id)) tools.push(tile(id, inv[id], DESC.seed, ''));
  const raw = [...RAW_FISH, 'potato'].filter(has).map(id => tile(id, inv[id], DESC.raw + (id === 'potato' ? ' (or eat it raw)' : ''), `<button data-use="${id}">${ITEMS[id].use}</button>`)).join('');
  const food = items(['fishCooked', 'vegRoast', 'carrot', 'tomato', 'pumpkin', 'berries', 'mango', 'mushroom', 'mushroomBad']);
  if (!tools.length && !raw && !food) return '';
  return pocket('outdoor', 'OUTDOORS', 'fishing · garden · forage', tools.join('') + raw + food, '');
}
try { window.ZA_OD = Object.assign(window.ZA_OD || {}, { bagHtml }); } catch { }

// ================================================================================================ WHAT YOU ATE
// Raw fish and the white mushrooms can make you sick (a few minutes of food poisoning: slower, thirsty, a little
// hurt — never deadly); a hot meal (grilled fish, roast vegetables) heals you a little and puts stamina back.
// (Seen without touching main.js: the item left the pack while your hands are busy eating.)
let lastInv = null;
export function ateWatch() {
  const A = OD.A, G = A && A.G, inv = G && G.inv; if (!inv) return;
  if (!lastInv) { lastInv = {}; for (const id of FOODS) lastInv[id] = inv[id] || 0; return; }
  let busy = false; try { busy = !!(ZA().HANDS && ZA().HANDS.busy()); } catch { }
  for (const id of FOODS) { const n = inv[id] || 0, was = lastInv[id]; lastInv[id] = n; if (n < was && busy && A.G.state !== 'title') ate(id); }
}
export function syncInv() { const inv = OD.A && OD.A.G && OD.A.G.inv; if (!inv) return; lastInv = {}; for (const id of FOODS) lastInv[id] = inv[id] || 0; }
function ate(id) {
  const A = OD.A;
  const later = (fn, s) => { try { ZA().later ? ZA().later(fn, s) : setTimeout(fn, s * 1000); } catch { } };
  if (id === 'fishCooked' || id === 'vegRoast') later(() => A.buff('hotmeal', 50, { label: 'Hot meal', icon: '🍲', heal: 0.35, stamina: 3 }), 1.1);
  const bad = id === 'mushroomBad' ? (Math.random() < 0.8 ? 1 : 0) : ITEMS[id] && ITEMS[id].raw && id !== 'potato' ? (Math.random() < 0.45 ? 0.6 : 0) : 0;
  if (!bad) return;
  later(() => {
    const P = A.P; if (!P || !P.alive) return;
    A.think(id === 'mushroomBad' ? 'Oh no. Those mushrooms… my stomach.' : 'Ugh. That raw fish was a bad idea.', 3);
    let t = 0, retch = 2;
    A.buff('sick', 50 + bad * 40, {
      label: 'Food poisoning', icon: '🤢', speed: 0.86, noTimer: false,
      tick(dt) {
        const G2 = A.G, P2 = A.P; if (!P2 || !P2.alive) return;
        t += dt; G2.water = Math.max(4, G2.water - dt * 0.18 * bad); G2.food = Math.max(4, G2.food - dt * 0.06 * bad);
        if (P2.hp > 25) P2.hp -= dt * 0.12 * bad;
        if ((retch -= dt) <= 0) { retch = 9 + Math.random() * 8; try { A.sound('r/v_cough_m_' + ((Math.random() * 4) | 0), P2.s.pos, { gain: 0.5 }); } catch { } if (Math.random() < 0.4) A.think(['I feel awful.', 'Need water…', 'Never eating that again.'][(Math.random() * 3) | 0], 2); }
      },
      onEnd() { A.think('Feeling better.', 2); },
    });
  }, 6 + Math.random() * 6);
}

// ================================================================================================ ONLINE
// One small event, 'od' (mp.js hooks.od):
//   { w: 'rod', s: 0 off | 1 ready | 2 casting | 3 float out | 4 bite / fighting, b: [x,y,z] float, p: rod pitch }
//   { w: 'catch', sp, kg }       you landed one: you hold it up (they see it in your hand for a few seconds)
//   { w: 'str', n }              how many raw fish hang on your stringer
//   { w: 'fire', key, on }       a campfire lit / out     { w: 'bed', key, d }  a garden bed changed
//   { w: 'pick', key }           a bush / tree / mushroom patch picked
export const mpOn = () => { try { return !!MP && MP.on(); } catch { return false; } };
export function send(k, d = {}) { if (!mpOn()) return; try { MP.NETMOD.event('od', { ...d, w: k, map: OD.A && OD.A.map }); } catch { } }
export const LISTEN = { fire: null, bed: null, pick: null };
const REM = new Map();   // from → { rod, st }
function remOf(from) { let R = REM.get(from); if (!R) REM.set(from, R = { from, s: 0, b: V(), p: 0.9, t: 0, rod: null, line: null, bob: null, held: null, heldT: 0, str: null, n: 0 }); R.t = performance.now(); return R; }
function hookMP() {
  MP.hooks.od = e => {
    if (!e || e.from == null) return;
    const A = OD.A; if (!A) return;
    if (e.map && e.map !== A.map) return;
    if (e.w === 'rod') { const R = remOf(e.from); R.s = e.s | 0; if (Array.isArray(e.b) && e.b.length === 3 && e.b.every(Number.isFinite)) R.b.set(e.b[0], e.b[1], e.b[2]); if (Number.isFinite(e.p)) R.p = e.p; }
    else if (e.w === 'catch' && FISH[e.sp]) { const R = remOf(e.from); R.heldSp = e.sp; R.heldT = 3.2; if (R.held) { R.held.removeFromParent(); R.held = null; }
      const nm = nameOf(e.from); try { A.toast(`${nm} caught a ${FISH[e.sp].name.toLowerCase()}${e.kg ? ' — ' + (+e.kg).toFixed(1) + ' kg' : ''}!`, 'grey', 'fish'); } catch { } }
    else if (e.w === 'str') { const R = remOf(e.from); R.n = clamp(e.n | 0, 0, 9); }
    else if (e.w === 'fire' && LISTEN.fire) LISTEN.fire(e);
    else if (e.w === 'bed' && LISTEN.bed) LISTEN.bed(e);
    else if (e.w === 'pick' && LISTEN.pick) LISTEN.pick(e);
  };
}
let pl = [], plT = 0;
function unitOf(id) { const now = performance.now(); if (now - plT > 1000) { plT = now; try { pl = MP ? MP.NETMOD.players() : []; } catch { pl = []; } } const p = pl.find(q => q.id === id); return p && p.unit && p.unit.s ? p.unit : null; }
function nameOf(id) { try { const p = MP.NETMOD.players().find(q => q.id === id); return (p && p.name) || 'A friend'; } catch { return 'A friend'; } }

// the rod's direction for a body facing yaw, raised to pitch (0 level, π/2 straight up, more: back over the shoulder)
const vA = V(), vB = V(), vC = V(), vD = V(), qA = new THREE.Quaternion();
export function rodDir(yaw, pitch, out) { const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw); return out.set(fx * Math.cos(pitch) + rx * 0.1, Math.sin(pitch), fz * Math.cos(pitch) + rz * 0.1).normalize(); }
export function placeRod(rod, S, pitch, tipOut = null) {
  S.B.RightHand.getWorldPosition(vA); rodDir(S.yaw, pitch, vB);
  rod.position.copy(vA).addScaledVector(vB, -0.1); rod.quaternion.setFromUnitVectors(UP, vB); rod.visible = true;
  if (tipOut) tipOut.copy(rod.position).addScaledVector(vB, rod.userData.tip || 2.19);
  return vB;
}
// a stringer on the left hip: a cord with up to 3 fish hanging, swaying as you walk
export function makeStringer() {
  const g = new THREE.Group(), m = mats();
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.3, 4).translate(0, -0.15, 0), m.rope); g.add(cord);
  g.userData.fish = [];
  return g;
}
export function updateStringer(g, S, sps, dt) {
  if (!S || !S.B || !S.B.Hips) { g.visible = false; return; }
  const want = sps.slice(0, 3).join(',');
  if (g.userData.key !== want) {
    for (const f of g.userData.fish) f.removeFromParent(); g.userData.fish = [];
    sps.slice(0, 3).forEach((sp, i) => { const f = makeFish(sp); f.scale.setScalar(Math.min(0.36, FISH[sp].len * 0.85)); f.rotation.set(0, i * 1.3, 0); f.position.set((i - 1) * 0.03, -0.3 - Math.min(0.36, FISH[sp].len * 0.85) * 0.5, (i % 2) * 0.02); g.add(f); g.userData.fish.push(f); });
    g.userData.key = want;
  }
  g.visible = sps.length > 0;
  if (!g.visible) return;
  S.B.Hips.getWorldPosition(vC);
  const yaw = S.yaw, rx = -Math.cos(yaw), rz = Math.sin(yaw);
  g.position.set(vC.x - rx * 0.19 - Math.sin(yaw) * 0.02, vC.y - 0.02, vC.z - rz * 0.19 - Math.cos(yaw) * 0.02);
  const sp = (S.speed || 0);
  g.userData.ph = (g.userData.ph || 0) + dt * (2 + sp * 2.4);
  g.rotation.set(Math.sin(g.userData.ph) * 0.12 * Math.min(1, 0.2 + sp * 0.3), yaw, Math.cos(g.userData.ph * 0.8) * 0.1 * Math.min(1, 0.2 + sp * 0.3));
}

// every frame: the other players' rods, floats, catches and stringers
export function remoteTick(dt) {
  const A = OD.A; if (!A || !REM.size) return;
  const now = performance.now(), P = A.P;
  for (const [from, R] of REM) {
    const u = unitOf(from), stale = now - R.t > 15000;
    if (!u || stale || !mpOn()) { remKill(R); if (stale || !mpOn()) REM.delete(from); continue; }
    const S = u.s, far = !P || Math.hypot(P.s.pos.x - S.pos.x, P.s.pos.z - S.pos.z) > 60;
    // the rod in their hands
    if (R.s && !far) {
      if (!R.rod) { R.rod = makeRod(); R.line = makeLine(); R.bob = makeBobber(); A.scene.add(R.rod, R.line, R.bob); }
      const pitch = R.s === 2 ? R.p : R.s >= 3 ? 0.45 + (R.s === 4 ? Math.sin(now * 0.03) * 0.06 : 0) : 0.95;
      placeRod(R.rod, S, pitch, vD);
      if (R.s >= 3) { R.bob.visible = true; R.bob.position.copy(R.b); R.bob.position.y += Math.sin(now * 0.004) * 0.012; lineTo(R.line, vD, R.bob.position, Math.min(0.6, vD.distanceTo(R.b) * 0.05) * (R.s === 4 ? 0.15 : 1)); }
      else { R.bob.visible = false; vC.copy(vD); vC.y -= 0.4; lineTo(R.line, vD, vC, 0); }
    } else if (R.rod) { R.rod.visible = R.line.visible = R.bob.visible = false; }
    // the fish they just landed, held up in the right hand
    if (R.heldT > 0 && !far) {
      R.heldT -= dt;
      if (!R.held) { R.held = makeFish(R.heldSp); A.scene.add(R.held); }
      S.B.RightHand.getWorldPosition(vA); R.held.position.copy(vA); R.held.position.y -= FISH[R.heldSp].len * 0.5 + 0.03; R.held.rotation.set(0, S.yaw + Math.PI / 2, Math.sin(now * 0.008) * 0.25);
      if (R.heldT <= 0) { R.held.removeFromParent(); R.held = null; }
    }
    // their stringer
    if (R.n > 0 && !far) {
      if (!R.str) { R.str = makeStringer(); A.scene.add(R.str); }
      const sps = []; const pool = ['bluegill', 'bass', 'perch']; for (let i = 0; i < Math.min(3, R.n); i++) sps.push(pool[i]);
      updateStringer(R.str, S, sps, dt);
    } else if (R.str) R.str.visible = false;
  }
}
function remKill(R) { for (const k of ['rod', 'line', 'bob', 'held', 'str']) if (R[k]) { R[k].removeFromParent(); R[k] = null; } }
export const _rem = REM;
