// ============================================================================================================
// js/act/items.js — [all] EVERY LITTLE THING: each can, bottle, jar, cereal box, DVD in a drawer, folded sweater,
// book, phone, pill bottle, bill in the till ... on every map is usable on its own.
//
//   aim at ONE thing → E / USE:
//     a real item (beans, soda, water, cereal, chips, pills, a bandage, batteries, a flashlight, an apple ...)
//       → your hand takes that very one off the shelf, up over your shoulder and into the backpack
//     a store's stock → before the outbreak you pay for it in zLux (at the price on the shop's board); after it, it's free
//     food that isn't a pack item (a jar of jam, a carton of milk) → you eat / drink some right there and put it back
//     a book or a paper → you pick it up, read a bit (a real page turn), put it back
//     a gadget (a phone, a handheld game, an alarm clock) → pick it up, switch it on (its screen lights), put it down
//     anything else (a DVD, a sweater, trash) → you pick it up, look at it, put it back where it was
//
// Things inside cupboards, drawers, fridges, closets and car trunks are only offered while that door / drawer / lid is
// open (opened by searching it, or by the fridge activity), and the Search action is untouched: a search still rummages
// through the same things and takes what it finds. Furniture on the other maps that has nothing on it (bedside tables,
// counters, pantry shelves, market stalls, pharmacy shelves, chests ...) gets a few real things put on top at build time
// (instanced, merged into the town like everything else, saved/reset with the world's own props).
//
// Performance: one spot per thing (found once when the map is ready), and per frame only the things in reach are
// looked at; of the things in one cupboard only the one nearest your aim is offered (no pick-list spam), with its own
// soft glow (no floating circles).
// ============================================================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from '../tex.js';
import { ITEMS } from '../loot.js';
import { ITEM_ICON } from '../icons.js';
import { propModel, zipSound, rustle } from '../backpack.js';
import { _shops as SHOPS } from '../shop.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ZA = () => window.ZA || {};
const pickOf = (a, k) => a[Math.abs(k | 0) % a.length];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

// what things cost at the store (the same board as js/shop.js)
const PRICE = { water: 8, soda: 6, juice: 6, chips: 5, bar: 6, beans: 10, soup: 10, cereal: 12, apple: 4, dates: 6, bread: 6, bandage: 12, pills: 18, antibiotics: 35, battery: 10, flashlight: 30, bottle: 3 };

// ---------------------------------------------------------------- what a thing IS (from its printed label)
// def: { name, act: 'take' | 'eat' | 'drink' | 'inspect' | 'read' | 'gadget' | 'cash', id?, snd, food, water, stam, line, g }
const CAN = [['Baked beans', 'beans'], ['Tomato soup', 'soup'], ['Sweet corn', 'beans'], ['Garden peas', 'beans'], ['Chicken noodle soup', 'soup'], ['Peaches in syrup', 'beans'], ['Tuna', 'beans'], ['Chili con carne', 'beans']];
const BOTTLE = [['Cola', 'soda'], ['Orange soda', 'soda'], ['Lemon-lime soda', 'soda'], ['Spring water', 'water'], ['Iced tea', 'soda'], ['Volt energy drink', 'soda']];
const BOX = [['Corn Flakes', 'cereal'], ['Oaty O\'s', 'cereal'], ['Maple Crunch', 'cereal'], ['Rice Pops', 'cereal'], ['Bran Flakes', 'cereal'], ['Choco Bites', 'cereal'], ['Pancake mix', null], ['Mac & cheese', null]];
const CHIPS = ['Potato chips', 'Salt & vinegar chips', 'Sour cream chips', 'BBQ ridges', 'Cheese puffs'];
const JAR_TX = [['Peanut butter', 'eat', 'a spoonful of peanut butter'], ['Dill pickles', 'eat', 'a pickle'], ['Strawberry jam', 'eat', 'a spoonful of jam'], ['Chunky salsa', 'eat', 'a scoop of salsa']];
// the house jars and cartons (canvas labels made in world.js): told apart by their colour
const JARS = [['#7a1018', 'Strawberry jam', 'a spoonful of jam'], ['#5a7a20', 'Pickles', 'a pickle'], ['#d8901c', 'Honey', 'a spoonful of honey'], ['#a8682a', 'Peanut butter', 'a spoonful of peanut butter'], ['#a82a14', 'Tomato sauce', null]];
const CARTONS = [['#f4f4f0', 'Milk', 'some milk'], ['#f8a020', 'Orange juice', 'some orange juice'], ['#c8e070', 'Apple juice', 'some apple juice'], ['#6a3a20', 'Chocolate milk', 'some chocolate milk']];
const DVDS = ['NIGHT RUN', 'HOME ALONE II', 'THE LAKE', 'SPACE COWBOYS', 'DINO PARK', 'LAST STAND', 'BIG CITY', 'MONSTER TRUCKS'];
const DVD_LINES = ['Seen it twice.', 'Never got round to watching this one.', 'Somebody\'s favourite, by the scratches.', 'Not exactly the moment for a movie night.', 'The case is empty. Of course it is.'];
const CLOTH_LINES = ['A folded sweater. Smells of fabric softener.', 'Clean T-shirts, folded neatly. Not my size.', 'A wool scarf. Somebody knitted this.', 'Jeans, folded in half. Nothing in the pockets.', 'A hoodie. Warm. I put it back.'];
const TRASH_LINES = ['Just trash.', 'An old receipt and a gum wrapper.', 'Empty. Somebody already looked.', 'Sticky. I wish I hadn\'t touched that.'];
const BOOKS = [
  ['an old paperback', '"It was a dark and stormy night..." Really? That\'s how it starts?'],
  ['a field guide to birds', 'The cardinal: bright red, sings all year round. I haven\'t heard a bird all day.'],
  ['a cookbook', 'Grandma\'s chili: beans, tomatoes, a whole lot of patience. Page is stained with sauce.'],
  ['a first-aid manual', 'Clean the wound, press firmly, bandage it. Pressure stops bleeding. Good to know.'],
  ['a school yearbook', 'Rows of smiling faces and "Have a great summer!" in ten different pens.'],
  ['a road atlas', 'Somebody circled the way out of town in red marker. Smart.'],
  ['a mystery novel', 'The butler did it. Someone wrote that on the first page. Rude.'],
  ['a comic book', 'The hero punches the monster into space. If only it were that easy.'],
  ['a diary', '"Dear diary, nothing ever happens in this town." I close it. Not mine to read.'],
  ['a survival handbook', 'Rule of threes: three minutes without air, three days without water, three weeks without food.'],
];
const GADGET = {
  phone: { name: 'phone', on: 'Turn on the phone', snd: 'act/sd_chime', line: ['No signal. 4% battery. A text: "where r u??"', 'No service. The last call was "Mom" — eleven missed.', 'Emergency calls only... and even that won\'t connect.'], scr: 0x7ab8ff },
  game: { name: 'handheld game', on: 'Switch on the handheld game', snd: 'act/sd_beep', line: ['Bleep-bloop. Level 3. I always die on level 3.', 'High score: 48,200. Not bad, whoever you are.', 'The batteries are nearly dead. One quick go.'], scr: 0x9cff7a },
  clock: { name: 'alarm clock', on: 'Set the alarm clock', snd: 'act/sd_beep_long', line: ['It beeps. Loud. I switch it off again, quick.', 'Still ticking. Batteries in the back.', 'Set for 6:45 AM. Nobody\'s getting up for work today.'], scr: 0xff3a2a },
};

let TEXMAP = null;
function texIndex() {
  if (TEXMAP) return TEXMAP;
  TEXMAP = new Map();
  const add = (k, n) => { for (let i = 0; i < n; i++) { try { const t = TX.productTexture(k, i); if (t) TEXMAP.set(t, [k, i]); } catch { } } };
  add('can', 8); add('box', 8); add('chips', 5); add('bottle', 6); add('jar', 4);
  return TEXMAP;
}
// a colour at a point of a canvas label (cached per texture)
const PIX = new WeakMap();
function pix(tex, x = 2, y = 2) {
  if (!tex || !tex.image) return null;
  const key = tex, have = PIX.get(key); if (have && have[x + ',' + y]) return have[x + ',' + y];
  let rgb = null;
  try { const im = tex.image; const g = im.getContext ? im.getContext('2d') : null; if (g) { const d = g.getImageData(Math.min(x, im.width - 1), Math.min(y, im.height - 1), 1, 1).data; rgb = [d[0], d[1], d[2]]; } } catch { }
  const o = have || {}; o[x + ',' + y] = rgb; PIX.set(key, o); return rgb;
}
const hexRGB = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
function nearest(rgb, list, lim = 40) { if (!rgb) return null; let b = null, bd = lim; for (const e of list) { const c = hexRGB(e[0]), d = Math.hypot(c[0] - rgb[0], c[1] - rgb[1], c[2] - rgb[2]); if (d < bd) { bd = d; b = e; } } return b; }
function hsl2rgb(h, s, l) { const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; }

function matsOf(it) {
  if (it.ref && it.ref.L) { const m = it.ref.L.mat || (it.ref.L.im && it.ref.L.im.material); return { mats: Array.isArray(m) ? m : [m], geo: it.ref.L.geo || (it.ref.L.im && it.ref.L.im.geometry) }; }
  let mesh = it.mesh; if (mesh && !mesh.isMesh) mesh.traverse(o => { if (o.isMesh && (!mesh || !mesh.isMesh)) mesh = o; });
  if (!mesh || !mesh.isMesh) return { mats: [], geo: null };
  return { mats: Array.isArray(mesh.material) ? mesh.material : [mesh.material], geo: mesh.geometry };
}
const mapNow = () => { try { const Z = window.ZA; return (Z && Z.world && Z.world.mapId) || (Z && Z.G && Z.G.map) || ''; } catch { return ''; } };
const shopKind = c => !!c && (c.kind === 'store' || (c.kind === 'pharmacy' && !/nurse|infirm|clinic|hospital|drawer|staff|cabinet|fridge|chemical|sample/i.test(c.label || '') && !/prison|jungle/.test(mapNow())) ||   /* [all-i] a nurses' drawer is not a shop */ ((c.kind === 'cooler' || c.kind === 'pantry' || c.kind === 'shelf') && /stall|seller|crate|market|stock|kiosk|shop|store|commissary|supply/i.test(c.label || '')));
const trashKind = c => !!c && (c.kind === 'bin');
const toolKind = c => !!c && (c.kind === 'shed' || c.kind === 'garage');
const carKind = c => !!c && (c.kind === 'car' || c.kind === 'truck' || c.kind === 'police' || c.kind === 'ambulance' || !!c.car);

function identify(it, c, seed) {
  if (it.zaDef) return it.zaDef;
  const W = ZA().world, M = (W && W.MAT) || {}, T = texIndex(), { mats, geo } = matsOf(it);
  const k = it.kind;
  // the till's bills
  if (c && c.kind === 'register') return { name: 'cash from the till', act: 'cash', snd: 'cloth' };
  if (trashKind(c)) {
    if (k === 'bottle') return { name: 'empty bottle', act: 'take', id: 'bottle', snd: 'bottle', note: 'something to throw' };
    return { name: k === 'can' ? 'empty can' : k === 'carton' ? 'crushed carton' : 'piece of trash', act: 'inspect', snd: k === 'can' ? 'can' : 'box', line: pickOf(TRASH_LINES, seed) };
  }
  for (const m of mats) {
    if (!m) continue;
    if (m.map && T.has(m.map)) {
      const [tk, i] = T.get(m.map);
      if (tk === 'can') { const [n, id] = CAN[i]; return toolKind(c) ? { name: 'can of paint', act: 'inspect', snd: 'can', line: 'Half a can of white paint. Not much use.' } : { name: n, act: 'take', id, snd: 'can' }; }
      if (tk === 'bottle') { const [n, id] = BOTTLE[i]; return { name: n, act: 'take', id, snd: 'bottle' }; }
      if (tk === 'chips') return { name: CHIPS[i], act: 'take', id: 'chips', snd: 'box' };
      if (tk === 'box') { const [n, id] = BOX[i]; return id ? { name: n, act: 'take', id, snd: 'box' } : { name: n, act: 'inspect', snd: 'box', line: `${n}. You'd need a stove and a pan for that.` }; }
      if (tk === 'jar') { const [n, a, bite] = JAR_TX[i]; return a === 'eat' ? { name: n, act: 'eat', snd: 'jar', bite, food: 6, water: n === 'Dill pickles' ? 3 : -1, uses: 3 } : { name: n, act: 'inspect', snd: 'jar' }; }
    }
  }
  // the world's own canvas-labelled things
  const m0 = mats[0], arr = mats.length > 1;
  if (m0 && m0.color && !m0.map && m0.transparent && Math.abs(m0.color.getHex() - 0xa8641c) < 0x080808) return { name: 'pill bottle', act: 'take', id: 'pills', snd: 'bottle' };
  if (M.books && mats.includes(M.books)) { const B = pickOf(BOOKS, seed); return { name: 'book', act: 'read', snd: 'box', title: B[0], line: B[1] }; }
  if (M.trashBag && mats.includes(M.trashBag)) return { name: 'bag of trash', act: 'inspect', snd: 'cloth', line: pickOf(TRASH_LINES, seed) };
  for (let f = 0; f < 5; f++) if (M['fabric' + f] && mats.includes(M['fabric' + f])) return { name: 'folded clothes', act: 'inspect', snd: 'cloth', line: pickOf(CLOTH_LINES, seed + f) };
  if (k === 'jar' && m0 && m0.map) { const J = nearest(pix(m0.map), JARS, 60); if (J) return J[2] ? { name: J[1].toLowerCase(), act: 'eat', snd: 'jar', bite: J[2], food: J[1] === 'Honey' ? 5 : 6, stam: J[1] === 'Honey' ? 12 : 0, water: J[1] === 'Pickles' ? 3 : -1, uses: 3 } : { name: 'jar of ' + J[1].toLowerCase(), act: 'inspect', snd: 'jar', line: 'Tomato sauce. Not on its own, thanks.' }; }
  if (k === 'carton' && m0 && m0.map) { const C2 = nearest(pix(m0.map), CARTONS, 60) || CARTONS[0]; return { name: C2[1].toLowerCase(), act: 'drink', snd: 'box', bite: C2[2], water: 16, food: 5, uses: 3 }; }
  // a medicine pack (ASPIRIN / BANDAGES / COLD & FLU / IBUPROFEN) or a DVD case: a printed face on a box
  if (arr && geo && geo.parameters && Math.abs((geo.parameters.width || 0) - 0.14) < 0.005 && Math.abs((geo.parameters.height || 0) - 0.09) < 0.005) {
    const lab = mats.find(m => m && m.map); const bg = lab && pix(lab.map, 4, 4), mid = lab && pix(lab.map, 128, 64);
    const blue = mid && Math.hypot(mid[0] - 0x1a, mid[1] - 0x5a, mid[2] - 0xa0) < 80 && bg && bg[0] > 200;
    return blue ? { name: 'box of bandages', act: 'take', id: 'bandage', snd: 'box' } : { name: 'pack of painkillers', act: 'take', id: 'pills', snd: 'box' };
  }
  if (arr && mats.length === 6 && mats[4] && mats[4].map && mats[0] && mats[0].color && mats[0].color.getHex() <= 0x202020 && (!mats[0].map || (geo && geo.parameters && Math.abs((geo.parameters.width || 0) - 0.1) < 0.01 && Math.abs((geo.parameters.height || 0) - 0.05) < 0.01))) {
    const p = pix(mats[4].map, 4, 60); let best = 0, bd = 1e9;
    if (p) for (let i = 0; i < 8; i++) { const h = (i * 47) % 360, q = hsl2rgb(h, 0.45, 0.22), d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (d < bd) { bd = d; best = i; } }
    else best = seed % 8;
    return { name: 'DVD', act: 'inspect', snd: 'box', title: DVDS[best], line: `"${DVDS[best]}" on DVD. ${pickOf(DVD_LINES, seed)}` };
  }
  // by kind, and where it is
  if (k === 'misc') return { name: 'DVD', act: 'inspect', snd: 'box', title: DVDS[seed % 8], line: `"${DVDS[seed % 8]}" on DVD. ${pickOf(DVD_LINES, seed)}` };
  if (k === 'cloth') return carKind(c) ? { name: 'gym bag', act: 'inspect', snd: 'cloth', line: pickOf(['A gym bag: sneakers and a damp towel.', 'A rolled-up blanket. For a picnic, once.', 'A jacket. Nothing in the pockets but a parking stub.'], seed) } : { name: 'folded clothes', act: 'inspect', snd: 'cloth', line: pickOf(CLOTH_LINES, seed) };
  if (k === 'bottle') return toolKind(c) ? { name: 'empty bottle', act: 'take', id: 'bottle', snd: 'bottle', note: 'something to throw' } : { name: 'bottle of water', act: 'take', id: 'water', snd: 'bottle' };
  if (k === 'can') return toolKind(c) || carKind(c) ? { name: carKind(c) ? 'can of motor oil' : 'can of paint', act: 'inspect', snd: 'can', line: carKind(c) ? 'Motor oil. Not for drinking.' : 'Half a can of paint. Not much use.' } : { name: 'can of beans', act: 'take', id: 'beans', snd: 'can' };
  if (k === 'jar') return { name: 'jar of pickles', act: 'eat', snd: 'jar', bite: 'a pickle', food: 4, water: 3, uses: 3 };
  if (k === 'carton') return { name: 'carton of juice', act: 'drink', snd: 'box', bite: 'some juice', water: 16, food: 5, uses: 3 };
  if (k === 'box') {
    if (c && (c.kind === 'medicine' || c.kind === 'pharmacy')) return { name: 'box of bandages', act: 'take', id: 'bandage', snd: 'box' };
    if (carKind(c)) return { name: 'cardboard box', act: 'inspect', snd: 'box', line: pickOf(['Jumper cables and a tire iron.', 'Old paperwork. Insurance, receipts.', 'A box of kids\' toys. I put it back gently.'], seed) };
    if (toolKind(c)) return { name: 'box of screws', act: 'inspect', snd: 'box', line: 'Screws, nails, a broken tape measure.' };
    return { name: 'box of cereal', act: 'take', id: 'cereal', snd: 'box' };
  }
  return { name: 'thing', act: 'inspect', snd: 'misc', line: 'Nothing useful.' };
}

// ---------------------------------------------------------------- the things put on bare furniture (other maps, bedside tables)
let KIT = null;
function kit(K) {
  if (KIT) return KIT;
  const std = o => new THREE.MeshStandardMaterial(o);
  const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const lid = std({ color: 0xc8c8c4, roughness: 0.3, metalness: 0.9 });
  const k = {};
  k.canG = new THREE.CylinderGeometry(0.037, 0.037, 0.115, 16).translate(0, 0.0575, 0);
  k.can = [0, 1, 3, 4].map(i => [std({ map: TX.productTexture('can', i), roughness: 0.4, metalness: 0.25 }), lid, lid]);
  k.canI = [0, 1, 3, 4];
  { const body = new THREE.CylinderGeometry(0.034, 0.034, 0.2, 16).translate(0, 0.1, 0), neck = new THREE.CylinderGeometry(0.014, 0.03, 0.05, 12).translate(0, 0.225, 0), cp = new THREE.CylinderGeometry(0.016, 0.016, 0.02, 10).translate(0, 0.26, 0);
    const strip = g => { g = g.index ? g.toNonIndexed() : g; for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a); return g; };
    k.bottleG = mergeGeometries([strip(body), strip(neck), strip(cp)], true); }
  k.bottleI = [3, 0, 1];
  k.bottle = k.bottleI.map(i => { const bb = TX.BOTTLE_BRANDS[i]; return [std({ map: TX.productTexture('bottle', i), roughness: 0.3 }), std({ color: new THREE.Color(bb.liquid).lerp(new THREE.Color(0xd8e4ea), (1 - bb.opacity) * 0.8), roughness: 0.08, transparent: true, opacity: 0.85 }), std({ color: bb.cap, roughness: 0.4 })]; });
  k.boxG = new THREE.BoxGeometry(0.19, 0.28, 0.065).translate(0, 0.14, 0);
  k.boxI = [0, 1, 3];
  k.box = k.boxI.map(i => { const lab = std({ map: TX.productTexture('box', i), roughness: 0.7 }), side = std({ color: [0xf0c020, 0xe8d8a0, 0x8a3a10, 0x2a7ad0][i], roughness: 0.7 }); return [side, side, side, side, lab, lab]; });
  k.chipsG = new THREE.BoxGeometry(0.17, 0.24, 0.06).translate(0, 0.12, 0);
  k.chips = [0, 3].map(i => { const lab = std({ map: TX.productTexture('chips', i), roughness: 0.3, metalness: 0.3 }); return [lab, lab, lab, lab, lab, lab]; });
  k.chipsI = [0, 3];
  k.jarG = new THREE.CylinderGeometry(0.045, 0.045, 0.14, 16).translate(0, 0.07, 0);
  k.jarI = [0, 1, 2];
  k.jar = k.jarI.map(i => [std({ map: TX.productTexture('jar', i), roughness: 0.25 }), std({ color: 0xb8b8b4, roughness: 0.35, metalness: 0.8 }), std({ color: 0xb8b8b4, roughness: 0.35, metalness: 0.8 })]);
  k.cartonG = new THREE.BoxGeometry(0.07, 0.2, 0.07).translate(0, 0.1, 0);
  k.carton = [['MILK', '#f4f4f0', '#1a4aa0'], ['ORANGE', '#f8a020', '#ffffff']].map(([n, bg, fg]) => { const s = std({ roughness: 0.6, map: cv(64, 160, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.font = '900 15px Oswald, Arial Narrow, sans-serif'; g.textAlign = 'center'; g.fillText(n, w / 2, h * 0.25); g.font = '600 12px Arial'; g.fillText('1 L', w / 2, h * 0.88); }) }), t = std({ color: 0xf0eee8, roughness: 0.7 }); return [s, s, t, t, s, s]; });
  k.cartonDef = [{ name: 'milk', act: 'drink', snd: 'box', bite: 'some milk', water: 16, food: 6, uses: 3 }, { name: 'orange juice', act: 'drink', snd: 'box', bite: 'some orange juice', water: 18, food: 4, uses: 3 }];
  k.appleG = new THREE.SphereGeometry(0.04, 14, 10).scale(1, 0.9, 1).translate(0, 0.036, 0);
  k.apple = [std({ color: 0xb0201a, roughness: 0.45 }), std({ color: 0x8ab83a, roughness: 0.5 })];
  k.breadG = new THREE.CylinderGeometry(0.11, 0.11, 0.025, 18).translate(0, 0.0125, 0);
  k.bread = std({ color: 0xd8a868, roughness: 0.9 });
  k.datesG = new THREE.BoxGeometry(0.14, 0.05, 0.1).translate(0, 0.025, 0);
  k.dates = std({ color: 0x6a3a1a, roughness: 0.9 });
  { const body = new THREE.CylinderGeometry(0.028, 0.028, 0.085, 12).translate(0, 0.0425, 0), cp = new THREE.CylinderGeometry(0.03, 0.03, 0.018, 12).translate(0, 0.094, 0);
    k.pillG = mergeGeometries([body.toNonIndexed(), cp.toNonIndexed()], true); }
  k.pill = [std({ color: 0xa8641c, roughness: 0.2, transparent: true, opacity: 0.9 }), std({ color: 0xf4f4f0, roughness: 0.5 })];
  k.medG = new THREE.BoxGeometry(0.14, 0.09, 0.05).translate(0, 0.045, 0);
  k.med = [['ASPIRIN', '#f4f4f0', '#c01818'], ['BANDAGES', '#f4f4f0', '#1a5aa0']].map(([n, bg, fg]) => { const l = std({ roughness: 0.6, map: cv(256, 128, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.fillRect(0, 0, w, 18); g.font = 'bold 40px Helvetica, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, w / 2, h * 0.58); }) }), s = std({ color: fg, roughness: 0.6 }); return [s, s, s, s, l, l]; });
  k.bookG = new THREE.BoxGeometry(0.16, 0.035, 0.23).translate(0, 0.0175, 0);
  const pages = std({ color: 0xf0e8d4, roughness: 0.95 });
  k.book = [0x7a1a18, 0x1a3a6a, 0x2a5a2a, 0x3a2a1a].map(col => { const cov = std({ color: col, roughness: 0.75 }); return [pages, cov, cov, cov, pages, pages]; });
  k.phoneG = new THREE.BoxGeometry(0.072, 0.009, 0.145).translate(0, 0.0045, 0);
  { const blk = std({ color: 0x18191c, roughness: 0.4, metalness: 0.3 }), glass = std({ color: 0x0c1218, roughness: 0.08, metalness: 0.2 }); k.phone = [blk, blk, glass, blk, blk, blk]; }
  k.gameG = new THREE.BoxGeometry(0.09, 0.022, 0.15).translate(0, 0.011, 0);
  { const shell = std({ color: 0xb8b4ac, roughness: 0.55 }), face = std({ roughness: 0.5, map: cv(64, 108, (g, w, h) => { g.fillStyle = '#c8c4bc'; g.fillRect(0, 0, w, h); g.fillStyle = '#3a3a44'; g.fillRect(8, 8, w - 16, 46); g.fillStyle = '#6a7a3a'; g.fillRect(14, 13, w - 28, 36); g.fillStyle = '#2a2a2a'; g.fillRect(12, 70, 14, 4); g.fillRect(17, 65, 4, 14); g.fillStyle = '#8a1a3a'; g.beginPath(); g.arc(44, 70, 4, 0, 7); g.fill(); g.beginPath(); g.arc(52, 64, 4, 0, 7); g.fill(); }) }); k.game = [shell, shell, face, shell, shell, shell]; }
  k.clockG = new THREE.BoxGeometry(0.13, 0.07, 0.06).translate(0, 0.035, 0);
  { const blk = std({ color: 0x141414, roughness: 0.5 }), face = std({ roughness: 0.3, map: cv(128, 64, (g, w, h) => { g.fillStyle = '#0a0a0a'; g.fillRect(0, 0, w, h); g.fillStyle = '#5a0a08'; g.font = 'bold 38px "Courier New", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('12:00', w / 2, h / 2 + 2); }) }); k.clock = [blk, blk, blk, blk, face, blk]; }
  k.torchG = new THREE.CylinderGeometry(0.02, 0.026, 0.2, 12).rotateZ(Math.PI / 2).translate(0, 0.026, 0);
  k.torch = std({ color: 0x1a1a1a, roughness: 0.35, metalness: 0.6 });
  k.battG = new THREE.BoxGeometry(0.06, 0.09, 0.02).translate(0, 0.045, 0);
  k.batt = std({ roughness: 0.5, map: cv(64, 96, (g, w, h) => { g.fillStyle = '#1a1a1a'; g.fillRect(0, 0, w, h); g.fillStyle = '#d8a020'; g.fillRect(0, h * 0.55, w, h * 0.45); g.fillStyle = '#fff'; g.font = 'bold 13px Arial'; g.textAlign = 'center'; g.fillText('AA ×4', w / 2, h * 0.3); }) });
  k.barG = new THREE.BoxGeometry(0.12, 0.016, 0.04).translate(0, 0.008, 0);
  k.bar = std({ color: 0xe86a1a, roughness: 0.4, metalness: 0.3 });
  k.clothG = (K.GEO && K.GEO.folded) || new THREE.BoxGeometry(0.3, 0.06, 0.25).translate(0, 0.03, 0);
  k.cloth = [0, 1, 2, 3, 4].map(f => (K.MAT && K.MAT['fabric' + f]) || std({ color: [0x8a3a3a, 0x3a5a8a, 0x5a6a3a, 0x8a7a5a, 0x4a4a4a][f], roughness: 0.95 }));
  KIT = k; return k;
}
// what goes on top of each kind of bare furniture: [what, ...] (picked with the map's seeded random)
const RECIPE = {
  nightstand: [['book', 'phone', 'clock', 'game', 'pill', 'bar', 'torch', 'book'], 2],
  kitchen: [['can', 'jar', 'bottle', 'box', 'carton', 'can'], 3],
  kitchen2: [['can', 'jar', 'bottle', 'carton'], 2],
  pantry: [['can', 'can', 'jar', 'box', 'chips', 'can'], 3],
  store: [['can', 'bottle', 'chips', 'box', 'can', 'bottle'], 4],
  cooler: [['bottle', 'bottle', 'bottle'], 3],
  pharmacy: [['pill', 'med', 'med', 'pill'], 3],
  shelf: [['book', 'book', 'jar', 'batt'], 2],
  dresser: [['cloth', 'book', 'cloth'], 2],
  garage: [['batt', 'torch', 'batt'], 2],   // [all-i] tool crates and garages on every map: no food or soda (sheds hold paint and empty bottles, like Maple's)
};
function place(K, W, c, what, x, y, z, yaw, r) {
  const k = kit(K), m = K.mat4(x, y, z, yaw);
  let ref = null, def = null, kind = 'misc';
  const g = (geo, mat) => K.inst(geo, mat, m, false);
  const store = shopKind(c), desertish = W.mapId === 'desert';
  switch (what) {
    case 'can': { const j = Math.floor(r() * 4); ref = g(k.canG, k.can[j]); const [n, id] = CAN[k.canI[j]]; def = { name: n, act: 'take', id, snd: 'can' }; kind = 'can'; break; }
    case 'bottle': { const j = c.kind === 'cooler' || r() < 0.5 ? 0 : 1 + Math.floor(r() * 2); ref = g(k.bottleG, k.bottle[j]); const [n, id] = BOTTLE[k.bottleI[j]]; def = { name: n, act: 'take', id, snd: 'bottle' }; kind = 'bottle'; break; }
    case 'box': { if (desertish && !store) { ref = g(k.breadG, k.bread); def = { name: 'flatbread', act: 'take', id: 'bread', snd: 'cloth' }; kind = 'cloth'; break; } const j = Math.floor(r() * 3); ref = g(k.boxG, k.box[j]); const [n, id] = BOX[k.boxI[j]]; def = { name: n, act: 'take', id, snd: 'box' }; kind = 'box'; break; }
    case 'chips': { if (desertish) { ref = g(k.datesG, k.dates); def = { name: 'bag of dates', act: 'take', id: 'dates', snd: 'box' }; kind = 'box'; break; } const j = Math.floor(r() * 2); ref = g(k.chipsG, k.chips[j]); def = { name: CHIPS[k.chipsI[j]], act: 'take', id: 'chips', snd: 'box' }; kind = 'box'; break; }
    case 'jar': { const j = Math.floor(r() * 3); ref = g(k.jarG, k.jar[j]); const [n, , bite] = JAR_TX[k.jarI[j]]; def = { name: n.toLowerCase(), act: 'eat', snd: 'jar', bite, food: 6, water: n === 'Dill pickles' ? 3 : -1, uses: 3 }; kind = 'jar'; break; }
    case 'carton': { const j = Math.floor(r() * 2); ref = g(k.cartonG, k.carton[j]); def = { ...k.cartonDef[j] }; kind = 'carton'; break; }
    case 'apple': { ref = g(k.appleG, k.apple[r() < 0.75 ? 0 : 1]); def = { name: 'apple', act: 'take', id: 'apple', snd: 'cloth' }; kind = 'cloth'; break; }
    case 'pill': { ref = g(k.pillG, k.pill); def = { name: 'pill bottle', act: 'take', id: 'pills', snd: 'bottle' }; kind = 'bottle'; break; }
    case 'med': { const j = r() < 0.5 ? 0 : 1; ref = g(k.medG, k.med[j]); def = j ? { name: 'box of bandages', act: 'take', id: 'bandage', snd: 'box' } : { name: 'pack of aspirin', act: 'take', id: 'pills', snd: 'box' }; kind = 'box'; break; }
    case 'book': { ref = g(k.bookG, k.book[Math.floor(r() * 4)]); const B = BOOKS[Math.floor(r() * BOOKS.length)]; def = { name: 'book', act: 'read', snd: 'box', title: B[0], line: B[1] }; kind = 'box'; break; }
    case 'phone': ref = g(k.phoneG, k.phone); def = { name: 'phone', act: 'gadget', gadget: 'phone', snd: 'misc' }; break;
    case 'game': ref = g(k.gameG, k.game); def = { name: 'handheld game', act: 'gadget', gadget: 'game', snd: 'misc' }; break;
    case 'clock': ref = g(k.clockG, k.clock); def = { name: 'alarm clock', act: 'gadget', gadget: 'clock', snd: 'misc' }; break;
    case 'torch': ref = g(k.torchG, k.torch); def = { name: 'flashlight', act: 'take', id: 'flashlight', snd: 'misc' }; break;
    case 'batt': ref = g(k.battG, k.batt); def = { name: 'pack of batteries', act: 'take', id: 'battery', snd: 'box' }; kind = 'box'; break;
    case 'bar': ref = g(k.barG, k.bar); def = { name: 'energy bar', act: 'take', id: 'bar', snd: 'box' }; kind = 'box'; break;
    case 'cloth': ref = g(k.clothG, k.cloth[Math.floor(r() * 5)]); def = { name: 'folded clothes', act: 'inspect', snd: 'cloth', line: CLOTH_LINES[Math.floor(r() * CLOTH_LINES.length)] }; kind = 'cloth'; break;
  }
  if (!ref) return null;
  // the same record the world's own props use (world.js propItem): searched, taken, saved and reset like them
  const it = { ref, kind, taken: false, tipped: false, moved: 0, p: V(), q: new THREE.Quaternion(), s: V(1, 1, 1), zaDef: def };
  ref.L.ms[ref.i].decompose(it.p, it.q, it.s); it.base = [it.p.clone(), it.q.clone(), it.s.clone()];
  W.props.push(it); (c.items ||= []).push(it);
  return it;
}
// the top of the piece of furniture a container stands for: the smallest solid under its point that stands on its floor
function topOf(W, c, fl) {
  let best = null, ba = 1e9; const hi = c.kind === 'store' || c.kind === 'shelf' || c.kind === 'garage' || c.kind === 'pharmacy' ? 1.72 : 1.32;
  for (const b of W.boxes) {
    if (b.off || b.brk || Math.abs(b.x - c.x) > (b.r || 3) + 0.05 || Math.abs(b.z - c.z) > (b.r || 3) + 0.05) continue;
    if (b.y0 > fl + 0.35 || b.y1 < fl + 0.28 || b.y1 > fl + hi) continue;
    const dx = c.x - b.x, dz = c.z - b.z, lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
    if (Math.abs(lx) > b.hx + 0.02 || Math.abs(lz) > b.hz + 0.02) continue;
    const a = b.hx * b.hz; if (a < ba && b.hx > 0.1 && b.hz > 0.1 && b.hx < 2.6 && b.hz < 2.6) { ba = a; best = b; }
  }
  return best;
}
function populate(K, A) {
  const W = K.W || A.world; if (!W || !W.containers || !W.props) return;
  const r = TX.rng(9173 + (W.mapId || 'x').length * 131);
  let n = 0;
  for (const c of W.containers) {
    const R = RECIPE[c.kind]; if (!R || c.hidden || c.dyn || (c.parts && c.parts.length) || (c.items && c.items.length) || c.unit || c.car) continue;
    if (c.kind === 'pantry' && /jars|amphora|basket/i.test(c.label || '')) continue;
    const fl = c.floorY != null ? c.floorY : c.y > 2.4 ? c.y - 1.2 : 0;
    const b = topOf(W, c, fl); if (!b) continue;
    let list = R[0], cnt = R[1];
    if (c.kind === 'store' && /fruit|melon|veg/i.test(c.label || '')) { list = ['apple', 'apple', 'apple']; cnt = 4; }
    if (c.kind === 'cooler' && !/water|drink|soda|cold/i.test(c.label || '') && c.house) { list = ['bottle', 'carton', 'can']; }
    const hx = Math.max(0, b.hx - 0.09), hz = Math.max(0, b.hz - 0.09), used = [];
    for (let k = 0; k < cnt; k++) {
      let u = 0, v = 0, ok = false;
      for (let tries = 0; tries < 10 && !ok; tries++) {
        u = (r() * 2 - 1) * hx; v = (r() * 2 - 1) * hz;
        if (Math.hypot(u, v) < Math.min(0.12, Math.min(hx, hz) * 0.6) && (hx > 0.15 || hz > 0.15)) continue;   // (off the middle: a lamp or a lantern often stands there)
        ok = used.every(([a, bb]) => Math.hypot(a - u, bb - v) > 0.15);
      }
      if (!ok) continue; used.push([u, v]);
      const x = b.x + u * b.c + v * b.s, z = b.z - u * b.s + v * b.c;
      if (place(K, W, c, pickOf(list, Math.floor(r() * 997)), x, b.y1 + 0.001, z, (b.yaw || 0) + (r() - 0.5) * 0.6 + (r() < 0.5 ? Math.PI : 0), r)) n++;
    }
  }
  W.zaPlaced = n;
}

// ---------------------------------------------------------------- the glow: a soft warm shell on the one thing you aim at
let proxy = null, proxyBase = null, shell = null, glowT = 0;
const pM = new THREE.Matrix4(), pM2 = new THREE.Matrix4(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
function glowHandle(I) {
  if (I.zaGlow) return I.zaGlow;
  const h = new THREE.Object3D();
  // (core.js glows what it's given by swapping an emissive copy into each mesh's material: we hand it a stand-in, and
  // draw our own soft shell round the very thing while core.js says it's the one)
  h.traverse = fn => { if (aimShell(I)) { fn(proxy); glowT = performance.now(); glowTick(); } };
  I.zaGlow = h; return h;
}
function aimShell(I) {
  const A = AP; if (!A || !A.scene) return false;
  if (!proxy) {
    proxyBase = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0, depthWrite: false });
    proxy = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), proxyBase); proxy.visible = false;   // (never drawn)
    shell = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xfff2d8, emissive: 0xfff2d8, emissiveIntensity: 0.22, transparent: true, opacity: 0.16, depthWrite: false, roughness: 1 })   /* [all-i] a soft glow, not a yellow block */);
    shell.matrixAutoUpdate = false; shell.renderOrder = 5; shell.frustumCulled = false; shell.visible = false; A.scene.add(shell);
  }
  const it = I.rec.it, { geo } = matsOf(it); if (!geo) return false;
  shell.geometry = geo;
  if (it.mesh) { let mesh = it.mesh; if (!mesh.isMesh) mesh.traverse(o => { if (o.isMesh && !mesh.isMesh) mesh = o; }); mesh.updateWorldMatrix(true, false); pM.copy(mesh.matrixWorld); }
  else pM.compose(it.p, it.q, it.s);
  if (!geo.boundingBox) geo.computeBoundingBox();
  const c = geo.boundingBox.getCenter(V());
  pM2.makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeScale(1.06, 1.06, 1.06)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
  shell.matrix.copy(pM).multiply(pM2); shell.matrixWorldNeedsUpdate = true; shell.updateMatrixWorld(true);
  shell.userData.I = I; proxy.userData.I = I;
  return true;
}
function glowTick() {
  if (!shell) return;
  const I = shell.userData.I, it = I && I.rec.it;
  const on = !!it && (proxy.material !== proxyBase || performance.now() - glowT < 220) && !it.taken && !it.zaHid && AP.G && AP.G.state === 'play';
  shell.visible = on;
  if (on) shell.material.opacity = 0.15 + Math.sin(performance.now() / 300) * 0.03;
}

// ---------------------------------------------------------------- which thing you're aiming at (one per cupboard / shelf)
let AP = null, FRAME = 0, TAP = null;
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), tV = V(), eyeV = V(), toV = V();
function aimRay() {
  const A = AP, G = A.G, cam = A.camera;
  if (TAP && performance.now() - TAP.t < 500) ndc.set(TAP.x / innerWidth * 2 - 1, -(TAP.y / innerHeight) * 2 + 1);
  else if (G.scoped || A.touch || !G.mouse || G.mouse.x == null) ndc.set(0, 0);
  else ndc.set(G.mouse.x / innerWidth * 2 - 1, -(G.mouse.y / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, cam); return ray.ray;
}
function visibleChain(o) { for (let k = 0; o && k < 8; k++, o = o.parent) if (!o.visible) return false; return true; }
function itemAt(it, out) { const W = AP.world; return W.itemPos ? W.itemPos(it, out) : out.copy(it.p); }
// can this one be used at all right now (not taken, not shut in, not hidden)?
function avail(I) {
  const it = I.rec.it, c = I.rec.c;
  if (it.taken || it.res || it.zaHid) return false;
  if (c && (c.hidden || (c.parts && c.parts.length && (c.openK || 0) < 0.55))) return false;
  if (it.mesh) { if (!visibleChain(it.mesh)) return false; }
  else if (it.ref && it.ref.L && it.ref.L.im && !visibleChain(it.ref.L.im)) return false;
  return true;
}
function refresh(I) {
  const it = I.rec.it; if (!it.mesh && I.zaFixed) return;
  itemAt(it, tV); I.x = tV.x; I.z = tV.z; I.y = tV.y - I.floorY + 0.03; if (!it.mesh) I.zaFixed = true;
}
function reachOf(I) { const c = I.rec.c; return c && (c.parts && c.parts.length || carKind(c) || /pantry|medicine|pharmacy|store|shelf|cooler|fridge|garage|shed/.test(c.kind || '')) ? 1.8 : 1.3; }
function winner(g) {
  if (g.f === FRAME) return g.win;
  g.f = FRAME; g.win = null;
  const A = AP, Pl = A.P; if (!Pl || !Pl.s) return null;
  const S = Pl.s, r = aimRay(), API = window.ZA_ACT;
  let best = null, ba = 1e9, pin = false;
  // [all-i] the one under the aim (within ~11°), and only if you can reach it: never its neighbour instead. Things in a
  // trunk, truck bed, pantry or cabinet are reached from in front of it (up to 1.8 m from where you stand)
  for (const I of g.list) {
    const d = Math.hypot(I.x - S.pos.x, I.z - S.pos.z);
    if (d > 2.4 || Math.abs((S.gy || 0) - I.floorY) > 1.4 || !avail(I)) continue;
    refresh(I);
    if (API && API.pinned && API.pinned(I) && d <= reachOf(I)) { best = I; pin = true; ba = 0; break; }
    tV.set(I.x, I.floorY + I.y, I.z).sub(r.origin); const L = tV.length() || 1; const a = Math.acos(clamp(tV.dot(r.direction) / L, -1, 1));
    if (a < ba) { ba = a; best = I; }
  }
  if (best && !pin && (ba > 0.2 || Math.hypot(best.x - S.pos.x, best.z - S.pos.z) > reachOf(best))) best = null;
  g.ang = best ? ba : 9;
  if (best) {   // never through a wall: the line from your eyes to it (or to the front of its cupboard)
    const c = best.rec.c, W = A.world, fy = best.floorY;
    eyeV.set(S.pos.x, (S.gy || 0) + 1.15, S.pos.z);
    const front = !!c && !c.hidden, px = front ? c.x : best.x, pz = front ? c.z : best.z;   // [all-i] (to the cupboard / shelf / trunk it's in: a book's own point is inside the bookcase's box)
    const dx = S.pos.x - px, dz = S.pos.z - pz, L = Math.hypot(dx, dz) || 1, k = Math.min(0.25, L * 0.5);
    toV.set(px + dx / L * k, Math.max(fy + best.y, fy + 0.45), pz + dz / L * k);
    if (W.los && !W.los(eyeV, toV)) best = null;
  }
  g.win = best; return best;
}

// ---------------------------------------------------------------- the hand (the same hands that pick things up when you search)
const hv = V(), hv2 = V();
const fwdOf = (S, out) => out.set(Math.sin(S.yaw), 0, Math.cos(S.yaw));
const rightOf = (S, out) => out.set(-Math.cos(S.yaw), 0, Math.sin(S.yaw));
function freeHand() { const Z = ZA(), P = Z.P, MEL = Z.MEL; return P && ((P.arms && P.arms.cur) || (MEL && MEL.cur && MEL.cur !== 'fists')) ? -1 : 1; }
function overTop(side, out) { const S = ZA().P.s; S.B[side > 0 ? 'RightArm' : 'LeftArm'].getWorldPosition(out); out.y += 0.22; out.addScaledVector(fwdOf(S, hv2), -0.05); out.addScaledVector(rightOf(S, hv2), -side * 0.06); return out; }
function intoPack(out) { const PACK = ZA().PACK; if (PACK && PACK.anchor) PACK.anchor('mouth', out); else overTop(1, out); out.y += 0.06; return out; }
function mouthPt(out, fwd = 0) { const S = ZA().P.s; S.B.Head.getWorldPosition(out); out.addScaledVector(fwdOf(S, hv2), 0.11 + fwd); out.y -= 0.075; return out; }
function chestPt(side, out) { const S = ZA().P.s; S.B.Spine2.getWorldPosition(out); out.addScaledVector(fwdOf(S, hv2), 0.3).addScaledVector(rightOf(S, hv2), side * 0.1); out.y -= 0.06; return out; }
function lookPt(side, out) { const S = ZA().P.s; S.B.Head.getWorldPosition(out); out.addScaledVector(fwdOf(S, hv2), 0.34).addScaledVector(rightOf(S, hv2), side * 0.04); out.y -= 0.2; return out; }
function propFrom(it, model) {
  const q = it.mesh ? it.mesh.getWorldQuaternion(new THREE.Quaternion()) : it.q.clone();
  const p = it.mesh ? it.mesh.getWorldPosition(V()) : it.p.clone();
  if (model && model.children[0]) p.add(model.children[0].position.clone().negate().applyQuaternion(q));
  return { p, q };
}
// the shelf copy disappears the moment the hand closes on it (the one in your hand is that very one) — and comes back
// when you put it down
function hideProp(it) {
  if (it.zaHid) return; it.zaHid = true;
  if (it.mesh) { it.zaSc = it.mesh.scale.clone(); it.mesh.scale.setScalar(0.0001); return; }
  const im = it.ref && it.ref.L && it.ref.L.im; if (im) { im.setMatrixAt(it.ref.i, ZERO); im.instanceMatrix.needsUpdate = true; }
}
function showProp(it) {
  if (!it.zaHid) return; it.zaHid = false;
  if (it.taken) return;
  if (it.mesh) { if (it.zaSc) it.mesh.scale.copy(it.zaSc); return; }
  const im = it.ref && it.ref.L && it.ref.L.im; if (im) { pM.compose(it.p, it.q, it.s); im.setMatrixAt(it.ref.i, pM); im.instanceMatrix.needsUpdate = true; }
}
function handsBusy() { const H = ZA().HANDS; return !H || H.busy(); }
function snd(kind, p, how) { const S = ZA().SND; if (S && S.touch) S.touch(kind, p, how); }

// take it: off the shelf, over your shoulder, into the pack
function takeJob(ctx, I, def, after) {
  const Z = ZA(), H = Z.HANDS, G = ctx.G, it = I.rec.it, side = freeHand();
  const grabP = V(), lift = V(); let grabbed = false;
  const at = out => grabbed ? out.copy(grabP) : itemAt(it, out);
  const liftP = out => out.copy(grabP).add(lift);
  const low = I.y < 0.6;
  if (low) { ctx.anim('PickUp_Table', { fade: 0.15, rate: 1.3 }); G.pickAct = true; }
  const grab = now => {
    itemAt(it, grabP); grabbed = true;
    lift.set(ctx.S.pos.x - grabP.x, 0, ctx.S.pos.z - grabP.z); if (lift.lengthSq() > 1e-6) lift.normalize(); lift.multiplyScalar(0.14); lift.y = 0.16;
    if (low && G.pickAct) { G.pickAct = false; ctx.S.stopAct(0.55); }
    let model = null; if (!now) { try { model = propModel(it); } catch { } }
    const from = model && propFrom(it, model);
    hideProp(it); it.taken = true;
    snd(def.snd || it.kind, grabP.clone(), 'take');
    if (model) H.hold(side, model, { from });
    after && after();
  };
  const stow = now => {
    H.drop(side, now);
    const PACK = Z.PACK; if (PACK && PACK.pulse) PACK.pulse(0.7);
    if (!now) { try { rustle(0.28, 0.32); zipSound(0.16, true, 0.25); } catch { } }
    if (Z.SND && Z.SND.pickup) Z.SND.pickup('item');
  };
  H.play({ side, keys: [{ t: 0.36, at, curl: 0.15 }, { t: 0.46, at, curl: 0.95 }, { t: 0.74, at: liftP, curl: 0.95 }, { t: 1.06, at: out => overTop(side, out), curl: 0.95 }, { t: 1.26, at: intoPack, curl: 0.95 }],
    ev: [[0.44, grab], [1.2, stow]], outT: 0.35 });
}
// pick it up, do something with it in your hands, and put it back exactly where it was
function handleJob(ctx, I, def, { mid, endT, toMouth = false, eat = false, onMid, onBack }) {
  const Z = ZA(), H = Z.HANDS, it = I.rec.it, side = freeHand();
  const home = V(); itemAt(it, home);
  const at = out => out.copy(home);
  const low = I.y < 0.6;
  if (low) ctx.anim('PickUp_Table', { fade: 0.15, rate: 1.3 });
  const keys = [{ t: 0.36, at, curl: 0.15 }, { t: 0.46, at, curl: 0.95 }];
  if (toMouth) {
    keys.push({ t: 0.76, at: out => chestPt(side, out), curl: 0.95 }, { t: 1.02, at: out => mouthPt(out) });
    if (eat) for (let i = 0; i < 3; i++) keys.push({ t: 1.16 + i * 0.33, at: out => mouthPt(out, 0.05) }, { t: 1.3 + i * 0.33, at: out => mouthPt(out) });
    else keys.push({ t: endT - 0.05, at: out => mouthPt(out, -0.01) });
    keys.push({ t: endT + 0.3, at: out => chestPt(side, out) });
  } else keys.push({ t: 0.9, at: out => lookPt(side, out), curl: 0.95 }, { t: endT, at: out => lookPt(side, out).add(hv.set(0, 0.02, 0)) });
  keys.push({ t: endT + 0.62, at, curl: 0.95 }, { t: endT + 0.78, at, curl: 0.15 });
  let held = false;
  H.play({ side, keys, outT: 0.35, ev: [
    [0.44, now => { if (low && ctx.S) ctx.S.stopAct(0.5); let model = null; if (!now) { try { model = propModel(it); } catch { } } const from = model && propFrom(it, model); hideProp(it); snd(def.snd || it.kind, home.clone(), 'shift'); if (model) { H.hold(side, model, { from }); held = true; } }],
    [mid, now => { onMid && onMid(now); }],
    [endT + 0.64, now => { if (held) H.drop(side, true); held = false; showProp(it); if (!now) snd(def.snd || it.kind, home.clone(), 'shift'); onBack && onBack(now); }]] });
}

// ---------------------------------------------------------------- the gadgets' screens (lit while they're on)
const SCREENS = new Set();
function screenOn(I, def, on) {
  const it = I.rec.it, G2 = GADGET[def.gadget];
  if (I.zaScr) { I.zaScr.removeFromParent(); I.zaScr.geometry.dispose(); I.zaScr.material.dispose(); SCREENS.delete(I.zaScr); I.zaScr = null; }
  if (!on) return;
  const { geo } = matsOf(it); if (!geo) return; if (!geo.boundingBox) geo.computeBoundingBox();
  const bb = geo.boundingBox, sz = bb.getSize(V()), c = bb.getCenter(V());
  const clock = def.gadget === 'clock';
  const g = clock ? new THREE.PlaneGeometry(sz.x * 0.8, sz.y * 0.6) : new THREE.PlaneGeometry(sz.x * 0.78, sz.z * (def.gadget === 'game' ? 0.38 : 0.82)).rotateX(-Math.PI / 2);
  const m = new THREE.MeshBasicMaterial({ color: G2.scr, transparent: true, opacity: 0.92, toneMapped: false });
  const s = new THREE.Mesh(g, m); s.matrixAutoUpdate = false;
  pM.compose(it.p, it.q, it.s); pM2.makeTranslation(c.x, clock ? c.y : bb.max.y + 0.0015, clock ? bb.max.z + 0.0015 : (def.gadget === 'game' ? bb.min.z + sz.z * 0.32 : c.z));
  s.matrix.copy(pM).multiply(pM2); AP.scene.add(s); s.updateMatrixWorld(true);
  I.zaScr = s; SCREENS.add(s);
}

// ---------------------------------------------------------------- labels
function storeMode(I) { const c = I.rec.c; if (!shopKind(c) && !I.rec.shopLoose) return null; return AP.G.phase === 'calm' ? 'buy' : 'free'; }
function theName(d) { const n = d.name; return /^(the|a|an|some) /i.test(n) ? n : 'the ' + n; }
function labelOf(ctx) {
  const I = ctx.spot, d = I.rec.def, st = ctx.state;
  if (d.act === 'take') { const sm = storeMode(I); if (sm === 'buy' && PRICE[d.id]) return 'Buy ' + theName(d).replace(/^the /, 'the '); return 'Take ' + theName(d); }
  if (d.act === 'eat') return (st.used || 0) >= (d.uses || 3) ? 'Look at the empty ' + d.name.replace(/^jar of /, '') + ' jar' : 'Eat ' + d.bite;
  if (d.act === 'drink') return (st.used || 0) >= (d.uses || 3) ? 'Look at the empty carton' : 'Drink ' + d.bite;
  if (d.act === 'read') return 'Read the ' + (d.title ? d.title.replace(/^(a|an) /, '') : 'book');
  if (d.act === 'gadget') return st.on ? 'Turn off the ' + GADGET[d.gadget].name : GADGET[d.gadget].on;
  if (d.act === 'cash') return 'Take the cash';
  return 'Look at ' + theName(d) + (d.title && d.name === 'DVD' ? '' : '');
}
function subOf(ctx) {
  const I = ctx.spot, d = I.rec.def, G = ctx.G;
  if (d.act === 'take') {
    const sm = storeMode(I), I2 = ITEMS[d.id];
    if (sm === 'buy' && PRICE[d.id]) return `Z ${PRICE[d.id]} Lux · you have Z ${G.inv.zlux || 0} Lux`;
    if (sm === 'free') return 'nobody to pay any more';
    return (I2 ? I2.name.toLowerCase() : d.id) + ' → backpack' + (d.note ? ' · ' + d.note : '');
  }
  if (d.act === 'eat' || d.act === 'drink') return (ctx.state.used || 0) >= (d.uses || 3) ? 'nothing left' : 'right here, then put it back';
  if (d.act === 'read') return d.title ? d.title : 'a book';
  if (d.act === 'gadget') return 'pick it up and press the button';
  if (d.act === 'cash') return G.phase === 'calm' ? 'not yours' : 'nobody needs it now';
  if (d.title && d.name === 'DVD') return '"' + d.title + '"';
  return 'pick it up, have a look';
}

function tapAim(x, y) {
  TAP = { x, y, t: performance.now() }; FRAME++;
  let r = null; try { const Z = ZA(); if (Z.context) r = Z.context(); } catch { }
  FRAME++; return r;
}
// ---------------------------------------------------------------- setup
export default function setup(A) {
  AP = A;
  A.onBuild('*', (K, A2) => { try { populate(K, A2); } catch (e) { console.error('[items] populate', e); } });
  A.tick(() => { FRAME++; glowTick(); });
  // a tap on one thing in an open cupboard picks THAT thing (core.js only sees the one we offered last frame: offer the
  // tapped one now, before it looks)
  try {
    const T0 = new Map();
    document.addEventListener('touchstart', e => { for (const t of e.changedTouches) T0.set(t.identifier, { x: t.clientX, y: t.clientY, t: performance.now() }); }, { passive: true, capture: true });
    document.addEventListener('touchend', e => {
      for (const t of e.changedTouches) {
        const s = T0.get(t.identifier); T0.delete(t.identifier); if (!s) continue;
        if (performance.now() - s.t > 320 || Math.hypot(t.clientX - s.x, t.clientY - s.y) > 14) continue;
        const tg = t.target; if (!tg || !(tg.id === 'tcZone' || tg.id === 'prompt' || (tg.closest && tg.closest('#prompt')))) continue;
        if (!A.G || A.G.state !== 'play') continue;
        tapAim(t.clientX, t.clientY);
      }
    }, { passive: true, capture: true });
  } catch { }

  A.registerSpot({
    id: 'items.thing', map: '*', radius: 1.8, los: false, bias: ctx => (ctx.spot.rec && ctx.spot.rec.g && ctx.spot.rec.g.ang < 0.08) ? -0.13 : -0.03,   /* [all-i] the thing right under the aim wins outright (no pick list with its cupboard, lamp or tap) */
    where: (W) => {
      const out = [], inC = new Map(), groups = new Map(), shop = (() => { const Z = ZA(); return null; })();
      void shop;
      for (const c of W.containers) for (const it of c.items || []) if (!inC.has(it)) inC.set(it, c);
      const p = V();
      W.props.forEach((it, idx) => {
        const c = inC.get(it) || null;
        let def; try { def = identify(it, c, idx * 7 + 3); } catch (e) { def = { name: 'thing', act: 'inspect', snd: 'misc', line: 'Nothing useful.' }; }
        W.itemPos ? W.itemPos(it, p) : p.copy(it.p);
        const fl = c ? (c.floorY != null ? c.floorY : c.y > 2.4 ? c.y - 1.2 : (p.y > 2.3 ? Math.floor(p.y / 3) * 3 : 0)) : (p.y > 2.3 ? Math.max(0, p.y - 1.1) : 0);
        const gk = c ? 'c' + c.id : 'l' + Math.round(p.x / 0.8) + ',' + Math.round(p.z / 0.8) + ',' + Math.round(p.y);
        let g = groups.get(gk); if (!g) { g = { list: [], f: -1, win: null }; groups.set(gk, g); }
        const rec = { it, c, def, g, kind: 'item', shopLoose: false };
        out.push({ x: p.x, z: p.z, y: Math.max(0.05, p.y - fl + 0.03), yaw: 0, floorY: fl, rec, c });
      });
      // the store's own printed goods (js/shop.js: the commissary shelf, the kiosk): buy them (or, after it all, take them)
      try { shopGoods(out, groups); } catch (e) { console.error('[items] shop goods', e); }
      // (the group lists hold the live instances: filled once core.js has made them, on the first look)
      PENDING = { out, groups };
      return out;
    },
    label: ctx => labelOf(ctx),
    sub: ctx => subOf(ctx),
    canUse(G, P, ctx) {
      const I = ctx.spot;
      if (!I.rec || !I.rec.it) return false;
      if (PENDING) bindGroups();
      if (G.search) return false;
      const w = winner(I.rec.g); if (w !== I) return false;
      I.obj = glowHandle(I);
      const d = I.rec.def;
      if (d.act === 'cash' && G.phase === 'calm') return 'That\'s not my money.';
      if ((d.act === 'eat') && G.food > 96 && (ctx.state.used || 0) < (d.uses || 3)) return 'I\'m not hungry.';
      if ((d.act === 'drink') && G.water > 96 && (ctx.state.used || 0) < (d.uses || 3)) return 'I\'m not thirsty.';
      return true;
    },
    use(ctx) {
      const I = ctx.spot, d = I.rec.def, it = I.rec.it, G = ctx.G, Z = ZA();
      if (!avail(I)) return;
      if (handsBusy()) { ctx.think('My hands are full.', 1.5); return; }
      itemAt(it, tV); ctx.face(tV.x, tV.z);
      const pos = tV.clone();
      if (d.act === 'take' || d.act === 'cash') {
        let paid = 0;
        if (d.act === 'take') {
          const I2 = ITEMS[d.id];
          if (I2 && I2.one && G.inv[d.id] > 0 && d.id !== 'flashlight') { ctx.think('I already have one.', 2); return; }
          const sm = storeMode(I);
          if (sm === 'buy' && PRICE[d.id]) { const have = G.inv.zlux || 0; if (have < PRICE[d.id]) { ctx.think(`It's Z ${PRICE[d.id]} Lux. I've only got ${have}.`, 2.5); return; } paid = PRICE[d.id]; }
        }
        takeJob(ctx, I, d, () => {
          if (d.act === 'cash') { const n = 5 + Math.floor(Math.random() * 4) * 5; Z.addItem && Z.addItem('zlux', n); ctx.toast(`zLux cash  +${n}`, 'good', ITEM_ICON.zlux); return; }
          if (paid) G.inv.zlux = Math.max(0, (G.inv.zlux || 0) - paid);
          const r = Z.addItem ? Z.addItem(d.id, 1) : ctx.addItem(d.id, 1), I2 = ITEMS[d.id] || { name: d.id };
          if (G.stats) G.stats.items = (G.stats.items || 0) + 1;
          const nm = cap(d.name), same = I2.name && I2.name.toLowerCase() === d.name.toLowerCase();
          ctx.toast(paid ? `Bought ${nm} — Z ${paid} Lux` : `${nm}${same ? '' : '  (' + I2.name.toLowerCase() + ')'}${r === 'item' && I2.one ? ' — kept the batteries' : ''}`, 'good', ITEM_ICON[d.id]);
        });
        ctx.noise(pos, 2);
        return;
      }
      if (d.act === 'eat' || d.act === 'drink') {
        const st = ctx.state, empty = (st.used || 0) >= (d.uses || 3), eat = d.act === 'eat';
        if (empty) { handleJob(ctx, I, d, { mid: 0.9, endT: 1.6, onMid: now => { if (!now) ctx.think(eat ? 'Scraped clean. Nothing left.' : 'Empty. Somebody beat me to it.', 2); } }); return; }
        const endT = eat ? 2.05 : 2.3;
        handleJob(ctx, I, d, { mid: 1.0, endT, toMouth: true, eat, onMid: now => {
          st.used = (st.used || 0) + 1;
          if (d.food) G.food = clamp(G.food + d.food, 0, 100); if (d.water) G.water = clamp(G.water + d.water, 0, 100); if (d.stam) G.stam = clamp((G.stam || 0) + d.stam, 0, 100);
          if (now) return;
          if (eat) Z.SND && Z.SND.eat && Z.SND.eat(); else Z.SND && Z.SND.drink && Z.SND.drink();
          ctx.toast(cap(eat ? 'ate ' + d.bite.replace(/^a spoonful/, 'a spoonful') : 'drank ' + d.bite), 'grey', eat ? 'food' : 'water');
        } });
        return;
      }
      if (d.act === 'read') {
        handleJob(ctx, I, d, { mid: 0.86, endT: 2.6, onMid: now => { if (now) return; ctx.sound('act/page', pos, { n: 3, gain: 0.6, ref: 1.5 }); ctx.later(() => ctx.sound('act/page', pos, { n: 3, gain: 0.5, ref: 1.5 }), 0.9); ctx.think(d.line || 'Nothing much in it.', 3.4); } });
        return;
      }
      if (d.act === 'gadget') {
        const G2 = GADGET[d.gadget], st = ctx.state, turnOn = !st.on;
        handleJob(ctx, I, d, { mid: 0.95, endT: 2.0, onMid: now => {
          st.on = turnOn;
          if (now) return;
          if (Z.SND && Z.SND.mech) Z.SND.mech('switch', pos);
          if (turnOn) { ctx.sound(G2.snd, pos, { gain: 0.45, ref: 1.5 }); ctx.think(pickOf(G2.line, I.i + (st.n = (st.n || 0) + 1)), 3); ctx.noise(pos, d.gadget === 'clock' ? 6 : 2); }
          else ctx.think('Off again. Save the battery.', 1.6);
          const H = Z.HANDS, hd = H && H.held && (H.held[1] || H.held[-1]);
          if (hd && turnOn) { const { geo } = matsOf(it); if (geo) { if (!geo.boundingBox) geo.computeBoundingBox(); const s = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.002, 0.07), new THREE.MeshBasicMaterial({ color: G2.scr, toneMapped: false })); s.position.y = 0.006; hd.mesh.add(s); } }
        }, onBack: () => screenOn(I, d, !!st.on) });
        return;
      }
      // anything else: a look, then back where it was
      handleJob(ctx, I, d, { mid: 0.9, endT: 1.9, onMid: now => { if (!now) ctx.think(d.line || cap(theName(d)) + '.', 2.6); } });
    },
    reset(I) { if (I.zaScr) screenOn(I, I.rec.def, false); const it = I.rec && I.rec.it; if (!it) return; if (it.shopGood) { it.taken = false; showProp(it); if (it.mesh && it.base) it.mesh.scale.copy(it.base[2]); } it.zaHid = false; },
  });
}
const GOODS = [['#c8201a', 'can of cola', 'soda', 'can'], ['#1a5ac8', 'bottle of Aqua water', 'water', 'bottle'], ['#e8b020', 'bag of chips', 'chips', 'box'], ['#2a7a3a', 'can of soup', 'soup', 'can'], ['#e8e4d8', 'can of beans', 'beans', 'can'], ['#e86a1a', 'energy bar', 'bar', 'box']];
function shopGoods(out, groups) {
  for (const S of SHOPS || []) {
    if (!S.g) continue;
    S.g.updateMatrixWorld(true);
    const list = []; S.g.traverse(o => { if (o.isMesh && o.geometry && o.geometry.type === 'BoxGeometry' && o.material && !Array.isArray(o.material) && o.material.map && o.geometry.parameters && (o.geometry.parameters.width || 1) < 0.2 && (o.geometry.parameters.height || 1) < 0.25) list.push(o); });
    const g = { list: [], f: -1, win: null }; groups.set('shop' + S.map + S.x, g);
    for (const o of list) {
      const G2 = nearest(pix(o.material.map, 2, 30), GOODS, 70); if (!G2) continue;
      const p = o.getWorldPosition(V()), fl = S.gy || 0;
      const it = { mesh: o, kind: G2[3], taken: false, tipped: false, moved: 0, shopGood: true, base: [o.position.clone(), o.quaternion.clone(), o.scale.clone()] };
      const def = { name: G2[1], act: 'take', id: G2[2], snd: G2[3] };
      out.push({ x: p.x, z: p.z, y: Math.max(0.05, p.y - fl), yaw: 0, floorY: fl, rec: { it, c: null, def, g, kind: 'item', shopLoose: true } });
    }
  }
}
// core.js makes the live instances from where()'s list: link each group to its instances once
let PENDING = null;
function bindGroups() {
  const P = PENDING; PENDING = null; if (!P) return;
  const API = window.ZA_ACT; const all = API ? API.instances : [];
  for (const g of P.groups.values()) g.list.length = 0;
  for (const I of all) if (I.def.id === 'items.thing' && I.rec && I.rec.g) I.rec.g.list.push(I);
}
// (tests) window.ZA_ITEMS.stats(): how many usable things of each kind, by what you do with them
try {
  window.ZA_ITEMS = {
    stats() {
      const API = window.ZA_ACT, out = { total: 0, act: {}, name: {}, placed: (AP && AP.world && AP.world.zaPlaced) || 0 };
      for (const I of API.instances) { if (I.def.id !== 'items.thing') continue; const d = I.rec.def; out.total++; out.act[d.act] = (out.act[d.act] || 0) + 1; out.name[d.name] = (out.name[d.name] || 0) + 1; }
      return out;
    },
    find(fn) { return window.ZA_ACT.instances.filter(I => I.def.id === 'items.thing' && fn(I.rec.def, I)); },
    avail: I => avail(I),
    get proxy() { return shell; },
    tapAim: (x, y) => { const r = tapAim(x, y); return r && r.label; },
  };
} catch { }
