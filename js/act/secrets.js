// ============================================================================================================
// js/act/secrets.js — [armor] SECRETS: the hidden swords and the armour stashes, one or two of each to a map.
//
//   Maple     a katana behind the old picture frames in one attic, a longsword in another attic;
//             a stab vest on a police cruiser's back seat; a motorbike helmet and pads in a garage
//   Desert    a rusty cavalry sabre under a loose flagstone in the chapel's sacristy;
//             a plate carrier by the army ammo crate; a motorbike helmet at the workbench
//   Prison    a confiscated katana (evidence tag) behind the warden's safe; riot armour and a riot helmet by the
//             control-room gun locker
//   Jungle    a longsword wrapped in waxed cloth by the carved stone chest; a stab vest and pads at the ranger's locker
//   Stadium   a cavalry sabre at the back of the storeroom's parts shelves; a padded vest and a riot helmet by the
//             officials' (security) lockers
//
// Each is a real thing lying there (the very sword, in its wrapping; the vest, the helmet), glows when you aim at it,
// and E / USE picks it up: your hand goes to it, it goes into the pack (main.js addItem → melee / armor.js), a
// "SECRET FOUND" toast. Found ones stay found for the run (G.armor.found, saved with the run).
// The places are found from the map's own containers (by label), so they follow the map if it's moved about.
// [rand] Each run hides them somewhere else (2-4 places each), and not every one is there every run: see 'the list'.
// ============================================================================================================
import * as THREE from 'three';
import { makeMeleeMesh, MELEE } from '../melee.js';
import { armorModel, ARMOR_DEF } from '../armor.js';
import { ITEMS, LOOT } from '../loot.js';
import * as MP from '../mp.js';
import { ITEM_ICON } from '../icons.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const found = G => ((G && G.armor && G.armor.found) || {});
const nameOf = id => (ITEMS[id] ? ITEMS[id].name : id);
const MESHES = [];   // [{ id, obj, world }] — the things lying about on this map

// ---------------------------------------------------------------- where: next to a container found by its label
function byLabel(W, re, kind) { return W.containers.filter(c => (!kind || c.kind === kind) && re.test(c.label || '')); }
// a free spot beside container c (on its floor), preferring its sides; null when there's no room
function beside(A, c, r = 0.9, maxR = 2.2) {
  const fy = c.floorY || 0, yaw = c.yaw || 0, sx = Math.cos(yaw), sz = -Math.sin(yaw);
  for (const d of [0.95, -0.95, 1.3, -1.3]) { const x = c.x + sx * d, z = c.z + sz * d; if (A.spaceFree(x, z, r * 0.8, fy) && (!A.world.walkable || A.world.walkable(x, z))) return { x, z, floorY: fy }; }
  const f = A.findFree(c.x, c.z, r * 0.8, maxR, fy); return f ? { x: f.x, z: f.z, floorY: fy } : null;
}
// Maple attics: the trunk ('attic') and the suitcases ('atticCase') of the same house give the attic's own axes
function atticSpots(W) {
  const out = [];
  for (const t of W.containers.filter(c => c.kind === 'attic' && c.stand)) {
    const cs = W.containers.find(c => c.kind === 'atticCase' && c.house === t.house); if (!cs) continue;
    // trunk: local (-4.65, 1.05); its stand (-4.1, 1.05); the suitcases (-4.85, -1.35)
    const ux = V(t.stand.x - t.x, 0, t.stand.z - t.z).divideScalar(0.55);
    let uz = V(-ux.z, 0, ux.x); const toCase = V(cs.x - t.x, 0, cs.z - t.z); if (toCase.dot(uz) > 0) uz.negate();
    const at = (lx, lz) => V(t.x, 0, t.z).addScaledVector(ux, lx + 4.65).addScaledVector(uz, lz - 1.05);
    out.push({ t, ux, uz, at, floorY: t.floorY || 0, house: t.house });
  }
  return out;
}

// ---------------------------------------------------------------- the things themselves
const MAT = {};
function mats() {
  if (MAT.cloth) return MAT;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#6b5a3e'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '30,22,12' : '150,130,95'},${Math.random() * 0.12})`; g.fillRect(Math.random() * 128, Math.random() * 128, 2, 1); }
  for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(30,25,15,${0.12 + Math.random() * 0.15})`; g.beginPath(); g.arc(Math.random() * 128, Math.random() * 128, 4 + Math.random() * 14, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  MAT.cloth = new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, side: THREE.DoubleSide });   // oilcloth / waxed canvas
  MAT.twine = new THREE.MeshStandardMaterial({ color: 0xb8a070, roughness: 0.9 });
  MAT.stone = new THREE.MeshStandardMaterial({ color: 0x9a8f80, roughness: 0.95 });
  MAT.tag = new THREE.MeshStandardMaterial({ color: 0xe8d9a8, roughness: 0.8 });
  MAT.bag = new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.25, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
  return MAT;
}
// a sword, part wrapped (the hilt showing), laid or leant. lean: angle from upright (0 = lying flat on the floor)
function swordProp(id, wrap = 'cloth') {
  const g = new THREE.Group(), K = mats(), s = makeMeleeMesh(id), tip = s.userData.tip || 0.8;
  g.add(s);
  if (wrap === 'cloth') {   // a roll of oilcloth round the blade, tied with twine
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.026, tip * 0.78, 10, 1, true), K.cloth); w.position.y = 0.1 + tip * 0.39; w.scale.z = 0.55; g.add(w);
    for (const k of [0.25, 0.55, 0.8]) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.029, 0.003, 4, 12), K.twine); t.rotation.x = Math.PI / 2; t.position.y = 0.1 + tip * 0.78 * k; t.scale.y = 0.55; g.add(t); }
  } else if (wrap === 'bag') {   // a clear evidence bag with a brown tag
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.11, tip + 0.3, 0.05), K.bag); b.position.y = tip / 2 - 0.08; g.add(b);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.002), K.tag); t.position.set(0.03, -0.05, 0.03); g.add(t);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function armorProp(ids) {
  const g = new THREE.Group();
  ids.forEach((id, i) => {
    const m = armorModel(id), d = ARMOR_DEF[id];
    if (d.slot === 'torso') { m.rotation.x = -Math.PI / 2 + 0.08; m.position.set(0, 0.06, 0); m.scale.setScalar(0.95); }   // laid down flat
    else if (d.slot === 'head') { m.position.set(i ? 0.38 : 0, 0.13, i ? 0.05 : 0); m.rotation.y = 0.6; }
    else { m.position.set(i ? -0.36 : 0, 0.06, 0.1); m.rotation.set(Math.PI / 2, 0, 0.4); }
    g.add(m);
  });
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// ---------------------------------------------------------------- the list
// Each run (a seed kept in G.armor.seed, so a saved run keeps it) picks, for every entry: whether it's there at all
// (chance; at least one per map always is), which of its hiding places (spots: tried in a seeded order, the first
// that fits wins; never two in one place) and, with a pool, which sword / which armour it is.
// A spot: { cs: W => containers to hide it beside, r, maxR, label?, sub?, stone? } or { attic: true } or { fn(W, A) }.
const C = (re, kind, r = 0.9, maxR = 2.5, x = {}) => ({ cs: W => byLabel(W, re, kind), r, maxR, ...x });
const K = (kind, r = 0.9, maxR = 2.5, x = {}) => ({ cs: W => W.containers.filter(c => c.kind === kind && c.house != null), r, maxR, ...x });
const LIST = [
  { id: 'secret.maple.katana', map: 'maple', items: ['katana'], attic: true, chance: 0.85, label: 'Something long by the old picture frames', sub: 'wrapped in oilcloth',
    spots: [{ attic: true }, { attic: true }, K('closet', 0.8, 2.2, { label: 'Something long at the back of a closet' }), K('garage', 0.8, 2.5, { label: 'A long bundle behind the garage shelves' })] },
  { id: 'secret.maple.longsword', map: 'maple', items: ['longsword'], attic: true, chance: 0.85, label: 'A long bundle under the eaves', sub: 'against the gable wall',
    spots: [{ attic: true }, { attic: true }, K('shed', 0.8, 2.5, { label: 'A long bundle in the shed', sub: 'wrapped in oilcloth' }), K('closet', 0.8, 2.2, { label: 'A long bundle in a closet', sub: 'wrapped in oilcloth' })] },
  { id: 'secret.maple.vest', map: 'maple', items: ['vestStab'], label: 'Police stab vest', sub: 'dumped beside the cruiser', armor: true, chance: 0.75,
    spots: [C(/Police cruiser/i, null, 1.1, 3), C(/Ambulance/i, null, 1.1, 3, { sub: 'dumped by the ambulance' }), C(/Wrecked car/i, 'car', 1.1, 3, { sub: 'dumped by a wrecked car' })] },
  { id: 'secret.maple.moto', map: 'maple', items: ['helmetMoto', 'pads'], label: 'A motorbike helmet and pads', sub: 'on the garage floor', armor: true, chance: 0.75,
    pool: [['helmetMoto', 'pads'], ['helmetMoto'], ['pads', 'vestPadded']],
    spots: [K('garage'), K('shed', 0.9, 2.5, { sub: 'on the shed floor' }), C(/Station kiosk/i, 'garage', 0.9, 3, { sub: 'behind the gas station kiosk' })] },
  { id: 'secret.desert.sabre', map: 'desert', items: ['sabre'], label: 'A loose flagstone', sub: 'something under it', chance: 0.85, pool: [['sabre'], ['sabre'], ['katana']],
    spots: [C(/Sacristy/i, null, 0.8, 2.2, { stone: true }), C(/Closet under the stairs/i, null, 0.8, 2.5, { label: 'Something wrapped up under the stairs', sub: 'behind the old brooms' }),
      C(/Wooden chest/i, 'dresser', 0.8, 2.5, { label: 'A long bundle beside a chest', sub: 'wrapped in oilcloth' }), C(/Somebody's stash/i, null, 0.8, 2.5, { label: 'A long bundle by the stash', sub: 'wrapped in oilcloth' })] },
  { id: 'secret.desert.plate', map: 'desert', items: ['plateCarrier'], label: 'An army plate carrier', sub: 'by the ammo crate', armor: true, chance: 0.75,
    spots: [C(/Army ammo crate/i, null, 1.0, 3), C(/Pilot's locker/i, null, 1.0, 3, { sub: 'by the pilot\'s locker' }), C(/Truck bed/i, 'truck', 1.1, 3, { sub: 'dumped by the truck' })] },
  { id: 'secret.desert.moto', map: 'desert', items: ['helmetMoto'], label: 'A motorbike helmet', sub: 'under the workbench', armor: true, chance: 0.75, pool: [['helmetMoto'], ['helmetMoto', 'pads']],
    spots: [C(/^Workbench/i, 'garage'), C(/Tool crate/i, null, 0.9, 2.5, { sub: 'behind the tool crate' }), C(/Tool chest|Grove tools/i, 'shed', 0.9, 2.5, { sub: 'by the tool chest' })] },
  { id: 'secret.prison.katana', map: 'prison', items: ['katana'], label: 'An evidence bag behind the safe', sub: 'CONFISCATED — do not open', wrap: 'bag', chance: 0.85, pool: [['katana'], ['katana'], ['sabre']],
    spots: [C(/warden's safe/i, null, 0.75, 2.5), C(/Officers' station drawer/i, null, 0.75, 2.5, { label: 'An evidence bag under the officers\' desk' }), C(/Staff lockers/i, 'closet', 0.75, 2.5, { label: 'An evidence bag behind the staff lockers' })] },
  { id: 'secret.prison.riot', map: 'prison', items: ['armorRiot', 'helmetRiot'], label: 'Riot gear', sub: 'armour and a helmet, by the gun locker', armor: true, chance: 0.75,
    spots: [C(/Control gun locker/i, null, 0.9, 3), C(/Tower.*gun locker/i, 'police', 0.9, 3, { sub: 'armour and a helmet, by the tower locker' }), C(/Officers' station drawer/i, null, 0.9, 3, { sub: 'armour and a helmet, by the officers\' station' })] },
  { id: 'secret.jungle.longsword', map: 'jungle', items: ['longsword'], label: 'A long bundle in waxed cloth', sub: 'beside the carved chest', chance: 0.85, pool: [['longsword'], ['longsword'], ['katana']],
    spots: [{ fn: (W) => { const c = byLabel(W, /Carved stone chest/i)[0]; return c ? { x: c.x + 1.75, z: c.z + 0.2, floorY: c.floorY != null ? c.floorY : Math.max(0, c.y - 0.95) } : null; } },   // in the hilltop shrine, beside the altar
      C(/Expedition chest|Supply chest/i, 'closet', 0.8, 2.5, { sub: 'behind a supply chest' }), C(/Plane cargo hold/i, 'truck', 0.9, 3, { sub: 'by the wrecked plane' })] },
  { id: 'secret.jungle.ranger', map: 'jungle', items: ['vestStab', 'pads'], label: 'A ranger\'s vest and pads', sub: 'by the gun locker', armor: true, chance: 0.75,
    spots: [C(/Ranger/i, 'police', 0.9, 3), C(/Footlocker/i, 'closet', 0.9, 3, { sub: 'beside a footlocker' }), C(/Generator toolbox/i, 'garage', 0.9, 3, { sub: 'by the generator' })] },
  { id: 'secret.stadium.sabre', map: 'stadium', items: ['sabre'], label: 'Something long, wrapped up', sub: 'behind the storeroom shelves', chance: 0.85, pool: [['sabre'], ['sabre'], ['longsword']],
    spots: [C(/Parts shelves/i, null, 0.8, 2.5), C(/Groundsman/i, null, 0.8, 2.5, { sub: 'by the groundsman\'s bench' }), C(/Shipping container/i, null, 0.8, 3, { sub: 'by the shipping container' }), C(/Workshop bench/i, null, 0.8, 2.5, { sub: 'under the workshop bench' })] },
  { id: 'secret.stadium.security', map: 'stadium', items: ['vestPadded', 'helmetRiot'], label: 'Stewards\' gear', sub: 'a padded vest and a riot helmet', armor: true, chance: 0.75,
    spots: [C(/Officials/i, null, 0.9, 3), C(/Police equipment locker/i, null, 0.9, 3, { sub: 'by the police locker' }), C(/Reception/i, null, 0.9, 3, { sub: 'behind the reception desk' })] },
];

// online: a copy of each per extra player (copy k is there when the game started with k or more players)
const ALL = [...LIST, ...LIST.flatMap(d => [2, 3, 4].map(k => ({ ...d, id: d.id + '#' + k, copy: k })))];

// ---------------------------------------------------------------- this run's seed and plan
// online, everybody uses the host's start seed (net.js settings.seed) and its player count (settings.n), so the
// secrets (and the loot's run bias) are the same for everyone in the game
const hashS = str => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const rand01 = key => { let t = (hashS(key) + 0x6D2B79F5) >>> 0; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const mpOn = () => { try { return MP.on(); } catch { return false; } };
function seedOf(G) {
  if (!G) return 1;
  if (!G.armor || typeof G.armor !== 'object') G.armor = {};
  const st = mpOn() && MP.NETMOD.settings ? MP.NETMOD.settings() : null;
  if (st && st.seed != null && G.armor.mpSeed !== st.seed) {
    G.armor.mpSeed = st.seed; G.armor.seed = 1 + ((st.seed >>> 0) % 2147483646);
    G.armor.np = Math.max(1, Math.min(4, st.n || (MP.players ? MP.players().length : 1) || 1));
  }
  if (!G.armor.seed) G.armor.seed = 1 + Math.floor(Math.random() * 2147483646);
  return G.armor.seed;
}
const npOf = G => (mpOn() && G && G.armor && G.armor.np) || 1;   // players at the start of this online game (1 offline)
const sharedLoot = () => { try { return MP._opt.opt('loot') !== 'individual'; } catch { return true; } };
let PLAN = { W: null, seed: 0, by: new Map(), taken: new Set(), houses: new Set(), show: null };
function planOf(def) { return PLAN.by.get(def.id) || null; }
function planFor(W, A, def) {
  const seed = seedOf(A.G);
  const np = npOf(A.G);
  if (PLAN.W !== W || PLAN.seed !== seed || PLAN.np !== np) PLAN = { W, seed, np, by: new Map(), taken: new Set(), houses: new Set(), pts: [], show: null };
  if (PLAN.by.has(def.id)) return PLAN.by.get(def.id);
  const R = k => rand01(seed + ':' + def.id + ':' + k);
  if (!PLAN.show) {   // which of this map's entries are there this run (at least one)
    PLAN.show = new Set(); const mine = LIST.filter(d => d.map === def.map);
    for (const d of mine) if (rand01(seed + ':' + d.id + ':show') < (d.chance ?? 1)) PLAN.show.add(d.id);
    if (np > 1) for (const d of ALL) if (d.map === def.map && (d.copy || 1) <= np) PLAN.show.add(d.id);   /* online: all of them, and a copy each per extra player */
    if (!PLAN.show.size && mine.length) PLAN.show.add(mine.reduce((a, d) => rand01(seed + ':' + d.id + ':show') < rand01(seed + ':' + a.id + ':show') ? d : a).id);
  }
  let out = null;
  if (PLAN.show.has(def.id) || found(A.G)[def.id]) {
    const items = def.pool ? def.pool[Math.floor(R('pool') * def.pool.length)] : def.items;
    const order = def.spots.map((s, i) => ({ s, k: R('spot' + i) })).sort((a, b) => a.k - b.k).map(o => o.s);
    const far = q => q && PLAN.pts.every(o => Math.hypot(o.x - q.x, o.z - q.z) > 1.4);
    for (const s of [...order, ...order.map(o => ({ ...o, again: true }))]) {
      let p = null, c = null;
      try {
        if (s.again) {   // (a copy, every place already used: another free patch beside one of them)
          if (s.attic || s.fn) continue;
          const L = s.cs(W); if (!L.length) continue; c = L[Math.floor(R('a' + L.length) * L.length)];
          const fy = c.floorY || 0;
          for (let j = 0; j < 10 && !p; j++) { const a = R('ang' + j) * 6.283, d = 1.5 + j * 0.12, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
            if (A.spaceFree(x, z, s.r * 0.8, fy) && (!A.world.walkable || A.world.walkable(x, z)) && far({ x, z })) p = { x, z, floorY: fy }; }
        } else if (s.attic) {
          const L = atticSpots(W).filter(a => !PLAN.houses.has(a.house));
          if (L.length) { const a = L[Math.floor(R('attic') * L.length)]; const q = a.at(-5.62, 0.25); p = { x: q.x, z: q.z, floorY: a.floorY, y: 0.25, along: a.uz.clone(), house: a.house }; }
        } else if (s.fn) p = s.fn(W, A);
        else {
          const L = s.cs(W).filter(c2 => !PLAN.taken.has(c2));
          if (L.length) { c = L[Math.floor(R('c' + L.length) * L.length)]; p = beside(A, c, s.r, s.maxR); }
        }
      } catch (e) { console.warn('[secrets] ' + def.id, e); p = null; }
      if (!p || !far(p)) continue;
      if (c) PLAN.taken.add(c);
      PLAN.pts.push({ x: p.x, z: p.z });
      if (p.house != null) PLAN.houses.add(p.house); else if (c && c.house != null && s.attic) PLAN.houses.add(c.house);
      const named = items.map(nameOf).join(' + ');
      const label = s.label || (def.armor && items.join() !== def.items.join() ? (items.length > 1 ? named : 'A ' + named.toLowerCase()) : def.label);
      out = { p, items, label, sub: s.sub || (s.label ? 'wrapped in oilcloth' : def.sub), stone: !!(s.stone), rot: R('rot') * Math.PI * 2 };
      if (def.wrap === 'bag' && !s.sub) out.sub = def.sub;
      break;
    }
  }
  PLAN.by.set(def.id, out);
  return out;
}

// ---------------------------------------------------------------- the model for an entry at its place
function makeProp(def, pl) {
  const p = pl.p, g = new THREE.Group(), id = pl.items[0];
  g.position.set(p.x, p.floorY, p.z);
  if (def.armor) { g.add(armorProp(pl.items)); g.rotation.y = pl.rot; }
  else {
    const s = swordProp(id, def.wrap || 'cloth');
    if (p.along) { // laid on the boards along the gable wall, the hilt towards you
      g.rotation.y = Math.atan2(-p.along.z, p.along.x); s.rotation.set(0, 0, Math.PI / 2); s.position.set(0.4, 0.035, 0);
    } else { s.rotation.set(0, 0, Math.PI / 2); s.position.set(0.2, 0.035, 0); g.rotation.y = pl.rot; }
    g.add(s);
    if (pl.stone) { // the flagstone, lifted a little off the bundle
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.06, 0.42), mats().stone); st.position.set(0.18, 0.05, 0.08); st.rotation.set(0.06, 0.2, 0.08); st.castShadow = true; st.receiveShadow = true; g.add(st);
    }
  }
  return g;
}

export default function setup(A) {
  // keep the models in step with the run: hidden once found (a saved run too), back after a new run
  let seenSeed = null;
  A.tick(() => {
    const G = A.G, f = found(G);
    if (G && G.state === 'play') {   // a new run (or a loaded one): the secrets move
      const sd = seedOf(G), np = npOf(G), key = sd + ':' + np; LOOT.seed = sd; LOOT.np = np > 1 && sharedLoot() ? np : 1;
      if (key !== seenSeed) { seenSeed = key; A.refresh(); }
    }
    for (const m of MESHES) if (m.world === A.world) m.obj.visible = !f[m.id];
    return true;
  });
  // shared loot online: a friend found one, so it's gone for you too
  MP.hooks.secret = e => { const G = A.G; if (!G || !e || !e.id || !ALL.some(d => d.id === e.id) || (sharedLoot() === false)) return; G.armor ||= {}; G.armor.found ||= {}; G.armor.found[e.id] = 1; };
  for (const def of ALL) {
    A.registerSpot({
      id: def.id, map: def.map, radius: 2.0, ...(def.attic ? { los: false } : {}),   // (an attic is over several rooms: the room check would say no)
      where: (W, A2) => {
        // the models from another map go (a map change rebuilds the world)
        for (let i = MESHES.length - 1; i >= 0; i--) if (MESHES[i].world !== W || MESHES[i].id === def.id) { MESHES[i].obj.removeFromParent(); MESHES.splice(i, 1); }
        const pl = planFor(W, A2, def);
        if (!pl) return [];
        const p = pl.p, obj = makeProp(def, pl); A2.scene.add(obj); MESHES.push({ id: def.id, obj, world: W });
        obj.visible = !found(A2.G)[def.id];
        return [{ x: p.x, z: p.z, y: p.y ?? 0.35, floorY: p.floorY || 0, yaw: 0, obj }];
      },
      label: () => (planOf(def) || def).label, sub: () => (planOf(def) || def).sub,
      canUse: (G) => !found(G)[def.id],
      use: (c) => {
        const G = c.G; if (found(G)[def.id]) return;
        const at = c.pos(); c.face(at.x, at.z);
        const low = c.spot.y < 0.5;
        if (low) c.anim('PickUp_Table'); else c.hands(1, { x: at.x, y: at.y, z: at.z }, { inT: 0.45, hold: 0.25, out: 0.35, curl: 0.95 });
        c.later(() => {
          if (found(G)[def.id]) return;
          G.armor ||= {}; G.armor.found ||= {};
          const items = (planOf(def) || def).items;
          for (const id of items) { const r = c.addItem(id, 1); void r; }
          G.armor.found[def.id] = 1;
          try { if (mpOn() && sharedLoot()) MP.NETMOD.event('secret', { id: def.id }); } catch { }
          if (c.obj) c.obj.visible = false;
          const sword = !def.armor;
          c.sound(sword ? 'r/metal_hit' : 'r/rummage', at, sword ? { n: 5, gain: 0.22, rate: 1.7 } : { n: 29, gain: 0.4, rate: 1.1 });
          c.SND.pickup && c.SND.pickup(sword ? 'weapon' : 'item');
          const what = items.map(nameOf).join(' + ');
          c.toast(`SECRET FOUND — ${what}`, 'gold', ITEM_ICON[items[0]] || 'sword');
          if (sword) c.later(() => c.think(`${nameOf(items[0])}. ${MELEE[items[0]] && MELEE[items[0]].twoHand ? 'Two hands on this one.' : 'Light in the hand.'} Slot 2.`, 3), 1.2);
          try { const ACH = window.ZA && window.ZA.ACH; if (ACH && ACH.event) ACH.event('secretFound'); } catch { }   // (an achievement hook, for when achieve.js has one)
        }, 0.6);
      },
      reset: (inst) => { if (inst.obj) inst.obj.visible = true; },
    });
  }
}
export const _SECRETS = ALL;
