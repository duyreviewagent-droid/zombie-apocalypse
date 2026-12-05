// human-WAR — the weapons: what they do, what they look like, and how a soldier holds, fires and reloads them.
// Every gun is modelled from parts (receiver, barrel, stock, magazine, sights...) with its origin at the pistol
// grip, +Z out of the muzzle, +Y up, +X to the gun's left. A soldier's Arms put the gun where it belongs
// (shouldered, low ready, sprinting, reloading, recoiling) and the two hands are solved onto its grips.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, smooth, damp } from './soldier.js';
import { C } from './state.js';
import { ITEMS, LOOT_KINDS } from './loot.js';   // [content]
import { ITEM_ICON, ICON_P } from './icons.js';   // [content]
import { DEV } from './mobile.js';   // [content]

export const WEAPONS = {
  pistol: { id: 'pistol', name: '9MM PISTOL', key: 3, hold: 'pistol', dmg: 34, rpm: 380, auto: false, mag: 15, reserve: 0, reload: 1.7, hip: 0.03, aim: 0.008, recoil: 0.055, range: 50, snd: 'pistol', ammo: 'ammo9', loud: 70 },
  shotgun: { id: 'shotgun', name: 'PUMP SHOTGUN', key: 4, hold: 'rifle', dmg: 16, pellets: 9, rpm: 70, auto: false, mag: 6, reserve: 0, reload: 0.6, shellReload: true, hip: 0.06, aim: 0.045, recoil: 0.1, range: 30, snd: 'shotgun', pump: 0.6, ammo: 'shells', loud: 95 },
  sniper: { id: 'sniper', name: 'HUNTING RIFLE', key: 5, hold: 'rifle', dmg: 120, rpm: 50, auto: false, mag: 5, reserve: 0, reload: 3.0, hip: 0.07, aim: 0.0008, recoil: 0.11, range: 300, snd: 'sniper', bolt: 0.9, scope: 4, ammo: 'rifleAmmo', loud: 110 },
  bottle: { id: 'bottle', name: 'GLASS BOTTLE', hold: 'throw', mag: 1, reserve: 0, throwable: true, item: 'bottle' },
  molotov: { id: 'molotov', name: 'MOLOTOV', hold: 'throw', dmg: 0, mag: 1, reserve: 0, throwable: true, item: 'molotov' },
  // [content] the quiet ones and the signal: a scoped hunting crossbow (bolts you can pull back out), a compound bow (hold
  // to draw, let go to loose), a 12-gauge flare pistol (a red flare that lights the street and pulls the dead to it),
  // and a string of firecrackers (thrown: pops for a few seconds, every zombie in earshot goes to look)
  crossbow: { id: 'crossbow', name: 'CROSSBOW', hold: 'rifle', dmg: 110, rpm: 60, auto: false, mag: 1, reserve: 0, reload: 2.3, hip: 0.03, aim: 0.0025, recoil: 0.035, range: 90, snd: 'crossbow', ammo: 'bolts', loud: 4, arrow: 'bolt', speed: 82, scope: 2.5, silent: true },
  bow: { id: 'bow', name: 'COMPOUND BOW', hold: 'bow', dmg: 90, rpm: 70, auto: false, mag: 1, reserve: 0, reload: 0.75, hip: 0.035, aim: 0.006, recoil: 0.02, range: 70, snd: 'bow', ammo: 'arrows', loud: 3, arrow: 'arrow', speed: 68, draw: 0.55, silent: true },
  flaregun: { id: 'flaregun', name: 'FLARE GUN', hold: 'pistol', dmg: 30, rpm: 60, auto: false, mag: 1, reserve: 0, reload: 1.6, hip: 0.03, aim: 0.012, recoil: 0.07, range: 60, snd: 'pistol', ammo: 'flares', loud: 55, flare: true },
  firecracker: { id: 'firecracker', name: 'FIRECRACKERS', hold: 'throw', mag: 1, reserve: 0, throwable: true, item: 'firecracker' },
};
export const SLOTS = ['pistol', 'shotgun', 'sniper', 'crossbow', 'bow', 'flaregun'];
export const SPECIALS = ['crossbow', 'bow', 'flaregun'];   // [content] slot 6 cycles through the ones you have
// [content] the new things in the pack, where they turn up, and what the stores ask for them
for (const [id, I] of Object.entries({
  crossbow: { name: 'Hunting crossbow', icon: '🏹', cat: 'gun' }, bow: { name: 'Compound bow', icon: '🏹', cat: 'gun' }, flaregun: { name: 'Flare gun', icon: '🔫', cat: 'gun' },
  bolts: { name: 'Crossbow bolts', icon: '➶', cat: 'ammo', use: 'Load' }, arrows: { name: 'Carbon arrows', icon: '➶', cat: 'ammo', use: 'Load' }, flares: { name: 'Red flares', icon: '🧨', cat: 'ammo', use: 'Load' },
  firecracker: { name: 'Firecrackers', icon: '🧨', cat: 'throw', use: DEV.touch ? 'Throw' : 'Throw (J)' },
})) if (!ITEMS[id]) ITEMS[id] = I;
Object.assign(ITEM_ICON, { crossbow: 'crossbow', bow: 'cbow', flaregun: 'flaregun', bolts: 'bolts', arrows: 'bolts', flares: 'flares', firecracker: 'firecracker' });
for (const [kind, add] of Object.entries({
  shed: [['crossbow', 0.5, 1, 1], ['bolts', 1.4, 2, 5], ['firecracker', 1.2, 1, 2]], garage: [['flaregun', 0.7, 1, 1], ['flares', 1.4, 1, 3], ['firecracker', 1.5, 1, 3], ['bolts', 0.6, 2, 4]],
  attic: [['bow', 0.6, 1, 1], ['arrows', 1.2, 3, 6], ['firecracker', 1, 1, 2]], atticBox: [['firecracker', 1.5, 1, 3], ['arrows', 0.6, 2, 4]], closet: [['crossbow', 0.25, 1, 1], ['bolts', 0.7, 2, 4], ['bow', 0.25, 1, 1]],
  police: [['flaregun', 0.7, 1, 1], ['flares', 1.6, 2, 3]], truck: [['flaregun', 0.6, 1, 1], ['flares', 1.4, 1, 3], ['crossbow', 0.3, 1, 1]], car: [['flares', 0.6, 1, 2]], store: [['firecracker', 1.4, 1, 3]],
  register: [['firecracker', 0.8, 1, 2]], cabinet: [['firecracker', 0.5, 1, 1]],
})) { const T = LOOT_KINDS[kind]; if (T) for (const it of add) if (!T.items.some(x => x[0] === it[0])) T.items.push(it); }
// [item, price, stock, how many per buy] — shop.js adds these to each map's store
export const SHOP_EXTRA = {
  maple: [['firecracker', 8, 4, 2], ['flares', 25, 2, 2], ['flaregun', 70, 1]],
  desert: [['firecracker', 8, 3, 2], ['arrows', 20, 2, 4], ['bow', 130, 1]],
  prison: [['firecracker', 9, 3, 2], ['bolts', 20, 2, 4]],
  jungle: [['bolts', 20, 2, 4], ['crossbow', 150, 1], ['arrows', 20, 2, 4], ['flares', 25, 2, 2], ['flaregun', 70, 1]],
  stadium: [['firecracker', 8, 4, 2], ['flares', 25, 2, 2], ['flaregun', 70, 1], ['bolts', 20, 1, 4], ['crossbow', 150, 1]],
};
// [content] line icons for the HUD, the pack and the slots (icons.js draws them like its own)
Object.assign(ICON_P, {
  crossbow: '<path d="M3 13.5h12.5l2 -1.2"/><path d="M5 13.5l-2 4h3.2l1.6-2.6"/><path d="M15.5 13.5c1.8-3.6 4-6 6.5-7.5M15.5 13.5c1.4 3.2 3.4 5.4 6 6.6"/><path d="M22 6l-4.6 7.5L22 20.1"/><path d="M9.5 11.5h4"/>',
  cbow: '<path d="M8 2.5c5.5 3 8 6.3 8 9.5s-2.5 6.5-8 9.5"/><path d="M8 2.5v19"/><path d="M3 12h17.5"/><path d="M20.5 12l-2.6-1.6v3.2z"/><path d="M3 12l-1-1.4M3 12l-1 1.4"/>',
  flaregun: '<path d="M3 8h13.5v4.5H11l-1 2.2H7.8L7 20H3.6l1.3-7.5H3z"/><path d="M16.5 8.6h2.2v3.3h-2.2"/><path d="M20.5 7.5l1.6-1.6M21 10.2h1.8M20.5 13l1.6 1.6"/>',
  bolts: '<path d="M4 20L17 7M7 21L20 8"/><path d="M17 7l1.4-3.6L21 6zM20 8l1.6-1.1"/><path d="M4 20v-3M4 20h3M7 21l-.2-3M7 21h3"/>',
  flares: '<rect x="6" y="9" width="7" height="12" rx="1"/><path d="M6 12.5h7"/><path d="M9.5 9V7"/><path d="M9.5 6c0-1.5 1-2.5 2-3.5.2 1.5 1.6 2 1.6 3.5a1.8 1.8 0 0 1-3.6 0z"/><path d="M16 9l3-2M16.5 12.5h3"/>',
  firecracker: '<rect x="4" y="10" width="4" height="11" rx="1"/><rect x="8.5" y="9" width="4" height="12" rx="1"/><rect x="13" y="11" width="4" height="10" rx="1"/><path d="M4 15h13"/><path d="M10.5 9c0-2 1.5-3.2 3.5-4.2"/><path d="M15.5 3.5l1.2-1.2M16.5 5.5h1.8M15 2.5V1"/>',
});

// ---------------------------------------------------------------- materials
let M = null;
function mats() {
  if (M) return M;
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  // walnut grain for wooden furniture
  g.fillStyle = '#5a3218'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(${30 + Math.random() * 40},${14 + Math.random() * 16},6,${0.25 + Math.random() * 0.35})`; g.lineWidth = 0.6 + Math.random() * 2; g.beginPath(); let y = Math.random() * 256; g.moveTo(0, y); for (let x = 0; x <= 256; x += 16) { y += (Math.random() - 0.5) * 4; g.lineTo(x, y); } g.stroke(); }
  const wood = new THREE.CanvasTexture(c); wood.colorSpace = THREE.SRGBColorSpace; wood.wrapS = wood.wrapT = THREE.RepeatWrapping;
  const c2 = document.createElement('canvas'); c2.width = c2.height = 128; const g2 = c2.getContext('2d');
  g2.fillStyle = '#808080'; g2.fillRect(0, 0, 128, 128);
  const d = g2.getImageData(0, 0, 128, 128); for (let i = 0; i < d.data.length; i += 4) { const n = 128 + (Math.random() - 0.5) * 70; d.data[i] = d.data[i + 1] = d.data[i + 2] = n; } g2.putImageData(d, 0, 0);
  const grain = new THREE.CanvasTexture(c2); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.repeat.set(4, 4);
  // [realism] oiled walnut for the hunting rifle and the shotgun: flowing figure, dark streaks and open pores
  // (UVs of the stock profiles are in metres, so one tile covers 0.5 m of stock)
  const cw = document.createElement('canvas'); cw.width = 512; cw.height = 256; const gw = cw.getContext('2d');
  const wg = gw.createLinearGradient(0, 0, 0, 256); wg.addColorStop(0, '#4a2712'); wg.addColorStop(0.5, '#6a3a1a'); wg.addColorStop(1, '#4d2a14'); gw.fillStyle = wg; gw.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 120; i++) { const y0 = Math.random() * 256, amp = 3 + Math.random() * 10, f = 0.004 + Math.random() * 0.01, ph = Math.random() * 6.28; gw.strokeStyle = Math.random() < 0.7 ? `rgba(${28 + Math.random() * 30},${12 + Math.random() * 12},4,${0.18 + Math.random() * 0.35})` : `rgba(150,90,45,${0.1 + Math.random() * 0.15})`; gw.lineWidth = 0.6 + Math.random() * 2.4; gw.beginPath(); for (let x = 0; x <= 512; x += 8) { const y = y0 + Math.sin(x * f + ph) * amp + Math.sin(x * f * 3.1 + ph) * amp * 0.25; x ? gw.lineTo(x, y) : gw.moveTo(x, y); } gw.stroke(); }
  for (let i = 0; i < 900; i++) { gw.fillStyle = `rgba(20,8,2,${0.2 + Math.random() * 0.3})`; gw.fillRect(Math.random() * 512, Math.random() * 256, 1 + Math.random() * 3, 1); }
  for (let i = 0; i < 18; i++) { gw.fillStyle = `rgba(200,170,130,${0.05 + Math.random() * 0.07})`; gw.beginPath(); gw.ellipse(Math.random() * 512, Math.random() * 256, 10 + Math.random() * 40, 2 + Math.random() * 5, 0, 0, 7); gw.fill(); }   // handling wear
  const walnut = new THREE.CanvasTexture(cw); walnut.colorSpace = THREE.SRGBColorSpace; walnut.wrapS = walnut.wrapT = THREE.RepeatWrapping; walnut.repeat.set(2, 3); walnut.anisotropy = 4;
  // [realism] worn gun metal: fine brushed lines, scuffs where hands and holsters rub, a few bright nicks (colour map)
  const cm = document.createElement('canvas'); cm.width = cm.height = 256; const gm = cm.getContext('2d');
  gm.fillStyle = '#d8d8d8'; gm.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) { const y = Math.random() * 256; gm.strokeStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '90,90,90'},${0.05 + Math.random() * 0.08})`; gm.lineWidth = 0.5 + Math.random(); gm.beginPath(); gm.moveTo(Math.random() * 60, y); gm.lineTo(256 - Math.random() * 60, y + (Math.random() - 0.5) * 3); gm.stroke(); }
  for (let i = 0; i < 40; i++) { gm.fillStyle = `rgba(60,55,50,${0.08 + Math.random() * 0.14})`; gm.beginPath(); gm.arc(Math.random() * 256, Math.random() * 256, 4 + Math.random() * 18, 0, 7); gm.fill(); }
  for (let i = 0; i < 50; i++) { gm.strokeStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.35})`; gm.lineWidth = 0.6; gm.beginPath(); const x = Math.random() * 256, y = Math.random() * 256; gm.moveTo(x, y); gm.lineTo(x + (Math.random() - 0.5) * 14, y + (Math.random() - 0.5) * 6); gm.stroke(); }
  const wear = new THREE.CanvasTexture(cm); wear.colorSpace = THREE.SRGBColorSpace; wear.wrapS = wear.wrapT = THREE.RepeatWrapping;
  M = {
    steel: new THREE.MeshStandardMaterial({ color: 0x23252a, roughness: 0.38, metalness: 0.85, roughnessMap: grain }),
    blued: new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.3, metalness: 0.9 }),
    poly: new THREE.MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.72, metalness: 0.05, roughnessMap: grain }),
    tan: new THREE.MeshStandardMaterial({ color: 0x7a6a4c, roughness: 0.75, metalness: 0.02, roughnessMap: grain }),
    olive: new THREE.MeshStandardMaterial({ color: 0x3b4230, roughness: 0.6, metalness: 0.15 }),
    wood: new THREE.MeshStandardMaterial({ map: wood, roughness: 0.55, metalness: 0 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x0a1820, roughness: 0.05, metalness: 0.6, emissive: 0x0a2030, emissiveIntensity: 0.4 }),
    red: new THREE.MeshBasicMaterial({ color: 0xff2a1a }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc8a050, roughness: 0.3, metalness: 1 }),
    green: new THREE.MeshStandardMaterial({ color: 0x3e4a2e, roughness: 0.55, metalness: 0.2 }),
    warhead: new THREE.MeshStandardMaterial({ color: 0x4d5536, roughness: 0.45, metalness: 0.5 }),
    pin: new THREE.MeshStandardMaterial({ color: 0xb9bcc2, roughness: 0.25, metalness: 1 }),
    // [realism] the hunting rifle, the shotgun and the pistol
    walnut: new THREE.MeshStandardMaterial({ map: walnut, roughness: 0.42, metalness: 0, roughnessMap: grain }),
    gunmetal: new THREE.MeshStandardMaterial({ color: 0x666b73, map: wear, roughness: 0.34, metalness: 0.88, roughnessMap: grain }),
    bluedW: new THREE.MeshStandardMaterial({ color: 0x3e434b, map: wear, roughness: 0.34, metalness: 0.72 }),
    matte: new THREE.MeshStandardMaterial({ color: 0x1f2124, roughness: 0.5, metalness: 0.35, roughnessMap: grain }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1b1715, roughness: 0.95, metalness: 0 }),
    hole: new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.9, metalness: 0.2 }),
    frame: new THREE.MeshStandardMaterial({ color: 0x37393d, roughness: 0.62, metalness: 0.04, roughnessMap: grain }),   // [design] reads as polymer, not a black hole
    lens: new THREE.MeshStandardMaterial({ color: 0x0c1a26, roughness: 0.02, metalness: 0.9, emissive: 0x0b2236, emissiveIntensity: 0.35 }),
  };
  return M;
}
const box = (w, h, d, m, x, y, z, r = 0.004) => { const o = new THREE.Mesh(r > 0 ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)) : new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };
const cyl = (r1, r2, l, m, x, y, z, seg = 14) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, l, seg).rotateX(Math.PI / 2), m); o.position.set(x, y, z); return o; };
// [realism] a part cut from a side profile (z forward, y up, in metres), `w` thick across the gun, edges rounded off
const prof = (pts, w, m, bev = 0.005, holes = null) => {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  if (holes) for (const h of holes) s.holes.push(new THREE.Path(h.map(([z, y]) => new THREE.Vector2(z, y))));
  const geo = new THREE.ExtrudeGeometry(s, { depth: w - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev * 0.9, bevelSegments: 2, curveSegments: 4 });
  geo.rotateY(-Math.PI / 2).translate(w / 2 - bev, 0, 0);
  return new THREE.Mesh(geo, m);
};
// a trigger guard: a bent strip hanging under the gun, its ends at z0 and z1
const guard = (z0, z1, y, m, depth = 0.016) => { const r = (z1 - z0) / 2, o = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0028, 5, 12, Math.PI).scale(1, depth / r, 1).rotateZ(Math.PI).rotateY(Math.PI / 2), m); o.position.set(0, y, (z0 + z1) / 2); return o; };
// the parts that never move are welded into one mesh per material (a hunting rifle: ~30 parts → 7 draw calls)
export function weld(g, keep = []) {
  const by = new Map();
  for (const o of [...g.children]) {
    if (!o.isMesh || keep.includes(o) || o.userData.pump || o.children.length || o.material.transparent) continue;
    o.updateMatrix();
    let geo = o.geometry.clone().applyMatrix4(o.matrix); if (geo.index) geo = geo.toNonIndexed();
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') geo.deleteAttribute(k);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    geo.morphAttributes = {};
    if (!by.has(o.material)) by.set(o.material, []);
    by.get(o.material).push(geo); g.remove(o);
  }
  for (const [m, list] of by) { const geo = mergeGeometries(list); if (geo) g.add(new THREE.Mesh(geo, m)); else console.warn('weld failed'); }
}
// a 12-gauge shell for the loading hand: red ribbed plastic hull, brass head (lying along the gun's barrel)
function makeShell(scene) {
  const K = mats(), g = new THREE.Group();
  const hullM = K.hull || (K.hull = new THREE.MeshStandardMaterial({ color: 0x9c1c16, roughness: 0.5, metalness: 0.05, roughnessMap: K.steel.roughnessMap }));
  g.add(cyl(0.0093, 0.0093, 0.052, hullM, 0, 0, 0.004, 10));
  g.add(cyl(0.0099, 0.0099, 0.016, K.brass, 0, 0, -0.026, 10));
  g.add(cyl(0.0108, 0.0108, 0.002, K.brass, 0, 0, -0.034, 10));
  g.visible = false; scene.add(g); return g;
}

// ---------------------------------------------------------------- [content] the new arsenal's models
// a canvas camo (bark browns and leaf greens in soft blotches) for the crossbow's stock and the bow's riser
function camoTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#5b5440'; g.fillRect(0, 0, 256, 256);
  const cols = ['#3d3a2a', '#6e6648', '#2c2f22', '#7a7356', '#4a4a33', '#3b3326'];
  for (let i = 0; i < 90; i++) { g.fillStyle = cols[i % cols.length]; g.globalAlpha = 0.55 + Math.random() * 0.4; g.beginPath(); const x = Math.random() * 256, y = Math.random() * 256, r = 6 + Math.random() * 22; g.ellipse(x, y, r, r * (0.3 + Math.random() * 0.5), Math.random() * 3, 0, 7); g.fill(); }
  g.globalAlpha = 1; g.strokeStyle = 'rgba(20,18,12,0.5)';
  for (let i = 0; i < 40; i++) { g.lineWidth = 0.6 + Math.random() * 1.4; g.beginPath(); let x = Math.random() * 256, y = Math.random() * 256; g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (Math.random() - 0.5) * 30; y += Math.random() * 20; g.lineTo(x, y); } g.stroke(); }   // twigs
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); return t;
}
function arsMats(K) {
  if (K.camo) return K;
  K.camo = new THREE.MeshStandardMaterial({ map: camoTex(), roughness: 0.68, metalness: 0.05, roughnessMap: K.steel.roughnessMap });
  K.carbon = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.32, metalness: 0.4 });
  K.vaneA = new THREE.MeshStandardMaterial({ color: 0xe8561c, roughness: 0.45, metalness: 0 });
  K.vaneB = new THREE.MeshStandardMaterial({ color: 0xe9ece4, roughness: 0.5, metalness: 0 });
  K.nock = new THREE.MeshStandardMaterial({ color: 0x8cff3a, roughness: 0.3, emissive: 0x3c8a10, emissiveIntensity: 0.6 });
  K.cord = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.85, metalness: 0 });
  K.flareO = new THREE.MeshStandardMaterial({ color: 0xe0581c, roughness: 0.26, metalness: 0.02, roughnessMap: K.steel.roughnessMap });
  K.paperR = new THREE.MeshStandardMaterial({ color: 0xb3181a, roughness: 0.82 });
  K.paperG = new THREE.MeshStandardMaterial({ color: 0xd6a83c, roughness: 0.6, metalness: 0.3 });
  K.fuseM = new THREE.MeshStandardMaterial({ color: 0x3c6a2a, roughness: 0.9 });
  K.fiber = [0x5aff3c, 0xffe23a, 0xff3a2a].map(c => new THREE.MeshBasicMaterial({ color: c }));
  return K;
}
// a bolt (0.42 m) or a carbon arrow (0.74 m): origin at the nock, +Z to the point. Broadhead, three vanes, a lit nock
const ARROW_SRC = {};
function buildArrow(kind) {
  const K = arsMats(mats()), g = new THREE.Group(), bolt = kind === 'bolt', L = bolt ? 0.42 : 0.74, r = bolt ? 0.0046 : 0.0040;
  g.add(cyl(r, r, L - 0.045, K.carbon, 0, 0, 0.012 + (L - 0.045) / 2, 8));
  g.add(cyl(r * 1.15, r * 1.15, 0.014, K.nock, 0, 0, 0.006, 8));                       // the lit nock
  g.add(cyl(r * 1.25, r * 1.05, 0.02, K.gunmetal, 0, 0, L - 0.04, 8));                   // ferrule
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.04, 3).rotateX(Math.PI / 2), K.pin); head.position.z = L - 0.012; g.add(head);   // 3-blade broadhead
  const vp = bolt ? [[0.012, 0], [0.07, 0], [0.064, 0.011], [0.03, 0.013]] : [[0.02, 0], [0.1, 0], [0.094, 0.012], [0.045, 0.015]];
  for (let i = 0; i < 3; i++) { const v = prof(vp, 0.0009, i === 0 ? K.vaneA : K.vaneB, 0.0002); v.geometry.translate(0, r, 0).rotateZ(i * Math.PI * 2 / 3); g.add(v); }
  weld(g); g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  g.userData.len = L; return g;
}
export function makeArrowMesh(kind) { const src = ARROW_SRC[kind] || (ARROW_SRC[kind] = buildArrow(kind)); const m = src.clone(true); m.userData = { ...src.userData }; return m; }
// a bow string / crossbow string segment (a unit-length cylinder, stretched between two points every frame)
const strGeo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
function strand(K, r = 0.0016) { const m = new THREE.Mesh(strGeo, K.cord); m.scale.set(r, 1, r); m.castShadow = false; m.userData.r = r; return m; }
const sA = new THREE.Vector3(), sD = new THREE.Vector3(), sY = new THREE.Vector3(0, 1, 0);
function setStrand(m, a, b) { sD.subVectors(b, a); const l = sD.length() || 1e-4; m.position.copy(a).addScaledVector(sD, 0.5); m.quaternion.setFromUnitVectors(sY, sD.divideScalar(l)); m.scale.set(m.userData.r, l, m.userData.r); }
function buildArsenal(id, K0, g, d, add) {
  const K = arsMats(K0);
  if (id === 'crossbow') {
    // a scoped hunting crossbow: a camo thumbhole stock, a machined flight rail, a riser with two swept-back limbs and
    // their cam wheels, the foot stirrup, the cocking latch; the string snaps forward when it fires
    add(prof([[-0.37, -0.085], [-0.37, 0.055], [-0.24, 0.06], [-0.11, 0.064], [-0.04, 0.05], [0.09, 0.05], [0.09, 0.02], [0.02, 0.014], [0.012, 0.0], [0.002, -0.036], [-0.012, -0.07], [-0.024, -0.08], [-0.05, -0.08], [-0.058, -0.064], [-0.066, -0.042], [-0.085, -0.03], [-0.2, -0.06]], 0.038, K.camo, 0.007,
      [[[-0.15, 0.03], [-0.08, 0.026], [-0.07, -0.004], [-0.1, -0.018], [-0.15, -0.012]]]));   // thumbhole stock
    add(box(0.044, 0.15, 0.018, K.rubber, 0, -0.012, -0.375, 0.005));                    // butt pad
    add(box(0.036, 0.03, 0.56, K.matte, 0, 0.058, 0.33, 0.005));                         // the flight rail
    add(box(0.008, 0.0025, 0.52, K.hole, 0, 0.0735, 0.34, 0));                          // its groove
    add(box(0.044, 0.05, 0.13, K.gunmetal, 0, 0.05, 0.075, 0.006));                     // trigger box and latch
    add(box(0.012, 0.012, 0.03, K.matte, 0, 0.082, 0.1, 0.002));                         // the latch claw
    add(guard(0.012, 0.062, -0.002, K.matte, 0.02)); add(box(0.004, 0.022, 0.006, K.gunmetal, 0, -0.006, 0.04, 0.0015));   // guard, trigger
    add(box(0.036, 0.04, 0.17, K.camo, 0, 0.028, 0.3, 0.012));                          // fore-end
    for (let i = 0; i < 4; i++) add(box(0.037, 0.006, 0.01, K.rubber, 0, 0.012, 0.25 + i * 0.03, 0.002));   // finger grooves
    add(box(0.08, 0.055, 0.05, K.matte, 0, 0.06, 0.6, 0.01));                          // riser
    for (const s of [-1, 1]) {
      const limb = add(box(0.32, 0.013, 0.048, K.carbon, s * 0.152, 0.062, 0.575, 0.004)); limb.rotation.y = s * 0.32;
      const cam = add(new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.016, 18), K.gunmetal)); cam.position.set(s * 0.3, 0.062, 0.498);
      const ax = add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 8), K.pin)); ax.position.copy(cam.position);
    }
    { const st = add(new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.0055, 6, 16, Math.PI).rotateX(Math.PI / 2), K.matte)); st.position.set(0, 0.045, 0.6); }   // foot stirrup
    const SY = 0.122;   // the scope
    add(cyl(0.0127, 0.0127, 0.19, K.matte, 0, SY, 0.1, 16));
    add(cyl(0.021, 0.0127, 0.05, K.matte, 0, SY, 0.22, 16)); add(cyl(0.021, 0.021, 0.025, K.matte, 0, SY, 0.255, 16));
    add(cyl(0.0145, 0.017, 0.04, K.matte, 0, SY, -0.01, 14)); add(cyl(0.017, 0.017, 0.022, K.rubber, 0, SY, -0.04, 14));
    { const t = add(new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.016, 12), K.matte)); t.position.set(0, SY + 0.019, 0.1); }
    for (const z of [0.04, 0.16]) { add(cyl(0.015, 0.015, 0.012, K.gunmetal, 0, SY, z, 14)); add(box(0.014, SY - 0.075, 0.012, K.gunmetal, 0, (SY + 0.075) / 2 - 0.004, z, 0.002)); }
    { const l = add(new THREE.Mesh(new THREE.CircleGeometry(0.019, 16), K.lens)); l.position.set(0, SY, 0.2685); const l2 = add(new THREE.Mesh(new THREE.CircleGeometry(0.0145, 14), K.lens)); l2.position.set(0, SY, -0.0515); l2.rotation.y = Math.PI; }
    d.strA = add(strand(K)); d.strB = add(strand(K));
    d.bowStr = { a: new THREE.Vector3(0.3, 0.062, 0.478), b: new THREE.Vector3(-0.3, 0.062, 0.478), y: 0.074, rest: 0.47, full: 0.098 };
    d.arrowMesh = add(makeArrowMesh('bolt')); d.arrowMesh.position.set(0, 0.078, 0.098);
    d.muzzle.set(0, 0.078, 0.56); d.eject = null; d.stock = 0.37;
    d.grips.L = new THREE.Vector3(0, 0.01, 0.3);
    d.quiver = 'hip';
  } else if (id === 'bow') {
    // a compound bow: a machined camo riser (deflexed, with cut-outs), split limbs, the cams, the cables and their guard,
    // a three-pin sight, a whisker-biscuit rest and a front stabiliser. Held upright in the left hand, drawn with the right
    const RX = -0.026;   // the riser sits to the right of the arrow
    add(prof([[0.0, -0.33], [0.03, -0.25], [0.052, -0.12], [0.036, -0.05], [0.04, 0.06], [0.062, 0.12], [0.052, 0.25], [0.004, 0.33], [-0.03, 0.33], [-0.004, 0.22], [-0.004, 0.1], [-0.034, 0.055], [-0.042, 0.0], [-0.032, -0.06], [-0.004, -0.1], [-0.022, -0.25], [-0.036, -0.33]], 0.028, K.camo, 0.005,
      [[[0.012, 0.14], [0.04, 0.13], [0.03, 0.21]], [[0.012, -0.14], [0.04, -0.13], [0.026, -0.22]]]).translateX(RX));
    add(box(0.036, 0.1, 0.05, K.rubber, RX, -0.005, -0.012, 0.014));                    // the grip
    for (const e of [-1, 1]) {
      add(box(0.04, 0.04, 0.05, K.matte, RX, e * 0.31, -0.012, 0.008));                  // limb pocket
      for (const sx of [-0.011, 0.011]) { const l = add(box(0.01, 0.2, 0.034, K.carbon, RX + sx, e * 0.387, -0.075, 0.004)); l.rotation.x = -e * 0.7; }
      const cam = add(new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.012, 22).rotateZ(Math.PI / 2), K.gunmetal)); cam.position.set(RX, e * 0.47, -0.15);
      const mod = add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.014, 14).rotateZ(Math.PI / 2), K.matte)); mod.position.set(RX, e * 0.47 + e * 0.012, -0.14);
      const ax = add(new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.03, 8).rotateZ(Math.PI / 2), K.pin)); ax.position.set(RX, e * 0.47, -0.15);
    }
    for (const x of [0.004, 0.012]) { const c = add(strand(K, 0.0013)); setStrand(c, new THREE.Vector3(RX + x, 0.45, -0.125), new THREE.Vector3(RX + x, -0.45, -0.125)); }   // the cables
    add(cyl(0.004, 0.004, 0.12, K.carbon, RX + 0.005, -0.11, -0.07, 8));               // cable guard
    // the sight: a bracket off the riser, the round guard, three glowing fibre pins
    add(box(0.05, 0.012, 0.02, K.matte, RX + 0.025, 0.1, 0.045, 0.003));
    { const ring = add(new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.004, 6, 20), K.matte)); ring.position.set(0, 0.1, 0.06); }
    for (let i = 0; i < 3; i++) { const p = add(new THREE.Mesh(new THREE.SphereGeometry(0.0022, 6, 4), K.fiber[i])); p.position.set(0.006, 0.108 - i * 0.008, 0.06); add(box(0.016, 0.0015, 0.0015, K.matte, 0.014, 0.108 - i * 0.008, 0.06, 0)); }
    { const rest = add(new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0035, 6, 14), K.rubber)); rest.position.set(0, 0.03, 0.005); }   // whisker-biscuit rest
    add(cyl(0.009, 0.009, 0.26, K.carbon, RX, -0.07, 0.15, 10)); add(cyl(0.018, 0.018, 0.045, K.rubber, RX, -0.07, 0.29, 14));   // stabiliser + damper
    d.strA = add(strand(K)); d.strB = add(strand(K));
    d.bowStr = { a: new THREE.Vector3(RX, 0.47, -0.188), b: new THREE.Vector3(RX, -0.47, -0.188), y: 0.03, rest: -0.19, full: -0.71 };
    d.arrowMesh = add(makeArrowMesh('arrow')); d.arrowMesh.position.set(0, 0.03, -0.19);
    d.muzzle.set(0, 0.03, 0.06); d.eject = null; d.stock = 0;
    d.grips.L = new THREE.Vector3(RX, -0.005, -0.012);
  } else if (id === 'flaregun') {
    // a 12-gauge flare pistol: blaze-orange moulded frame with a big gloved-hand trigger guard, a wide barrel that tips
    // down on its hinge to load, a black hammer and latch
    add(prof([[0.07, 0.042], [0.07, 0.028], [0.06, 0.0], [0.03, -0.014], [0.02, -0.006], [0.004, -0.074], [-0.002, -0.092], [-0.05, -0.092], [-0.048, -0.064], [-0.032, -0.006], [-0.046, 0.026], [-0.04, 0.044], [-0.012, 0.05]], 0.03, K.flareO, 0.004,
      [[[0.024, 0.016], [0.058, 0.016], [0.054, -0.004], [0.04, -0.01], [0.024, -0.008]]]));
    for (let i = 0; i < 6; i++) add(box(0.031, 0.003, 0.004, K.frame, 0, -0.03 - i * 0.01, -0.028 + i * 0.0015, 0.001)).rotation.x = -0.25;   // grip texture
    add(box(0.006, 0.022, 0.007, K.frame, 0, 0.002, 0.038, 0.002)).rotation.x = -0.2;   // trigger
    { const h = add(box(0.01, 0.022, 0.014, K.frame, 0, 0.058, -0.036, 0.003)); h.rotation.x = 0.45; }   // hammer
    add(box(0.012, 0.008, 0.02, K.frame, 0, 0.058, 0.0, 0.002));                       // barrel latch
    const br = add(new THREE.Group()); br.position.set(0, 0.03, 0.066); d.breakMesh = br;   // the barrel, on its hinge
    br.add(cyl(0.017, 0.017, 0.15, K.flareO, 0, 0.025, 0.07, 18));
    br.add(cyl(0.0195, 0.0195, 0.014, K.flareO, 0, 0.025, 0.142, 18));
    br.add(cyl(0.0125, 0.0125, 0.004, K.hole, 0, 0.025, 0.1495, 14));
    br.add(cyl(0.0195, 0.0195, 0.012, K.frame, 0, 0.025, -0.004, 18));                 // breech ring
    br.add(box(0.006, 0.006, 0.01, K.frame, 0, 0.044, 0.13, 0.002));                   // front sight
    br.add(box(0.012, 0.012, 0.022, K.gunmetal, 0, 0.0, 0.0, 0.003));                  // hinge knuckle
    { // [design] the moulding you'd see: two reinforcing rings on the barrel, a steel hinge pin, inset grip panels, screws
      // and the maker's moulded lettering on each side
      for (const z of [0.03, 0.1]) br.add(cyl(0.0182, 0.0182, 0.006, K.flareO, 0, 0.025, z, 18));
      { const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.036, 10).rotateZ(Math.PI / 2), K.pin); pin.position.set(0, 0.03, 0.066); g.add(pin); }
      const pd = K.flareD || (K.flareD = new THREE.MeshStandardMaterial({ color: 0xa83a0c, roughness: 0.72, metalness: 0.02, roughnessMap: K.steel.roughnessMap }));
      for (const sx of [-1, 1]) { const gp = add(box(0.002, 0.058, 0.034, pd, sx * 0.0152, -0.044, -0.02, 0.0008)); gp.rotation.x = 0.24;
        for (const [y, z] of [[-0.026, -0.012], [-0.064, -0.028]]) { const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.002, 8).rotateZ(Math.PI / 2), K.pin); sc.position.set(sx * 0.0165, y, z); g.add(sc); }
        const lt = K.flareTxt || (K.flareTxt = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const q = c.getContext('2d'); q.font = 'bold 30px Helvetica'; q.fillStyle = 'rgba(90,24,4,0.85)'; q.fillText('ORION  12 GA', 8, 30); q.font = '16px Helvetica'; q.fillText('SIGNAL ONLY \u00b7 NOT A FIREARM', 8, 54); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }); })());
        const lp = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.0125), lt); lp.rotation.y = sx * Math.PI / 2; if (sx > 0) lp.scale.x = -1; lp.position.set(sx * 0.0157, 0.03, 0.03); g.add(lp); } }
    d.muzzle.set(0, 0.055, 0.218); d.eject = null; d.stock = 0;
    d.grips.L = new THREE.Vector3(0.022, -0.022, -0.005);
  } else if (id === 'firecracker') {
    // a brick of red paper firecrackers bound with a gold band, the green fuse twisted out of the top (centre at y = 0)
    for (const [x, z] of [[0, 0], [0.019, 0], [-0.019, 0], [0.0095, 0.016], [-0.0095, 0.016], [0.0095, -0.016], [-0.0095, -0.016]]) { const t = add(new THREE.Mesh(new THREE.CylinderGeometry(0.0092, 0.0092, 0.078, 10), K.paperR)); t.position.set(x, 0, z); }
    { const b = add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.026, 16), K.paperG)); b.position.y = -0.004; }
    for (const y of [0.039, -0.039]) { const cp = add(new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.002, 14), K.paperR)); cp.position.y = y; }
    const cv = new THREE.CatmullRomCurve3([[0, 0.035, 0], [0.002, 0.055, 0.003], [0.012, 0.07, 0.006], [0.024, 0.074, 0.002]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    add(new THREE.Mesh(new THREE.TubeGeometry(cv, 10, 0.0022, 5, false), K.fuseM));
    d.fuse = new THREE.Object3D(); d.fuse.position.set(0.024, 0.074, 0.002); g.add(d.fuse);
    d.ring = new THREE.Object3D(); d.spoon = new THREE.Object3D(); g.add(d.ring, d.spoon);
  }
}

// ---------------------------------------------------------------- models
function buildModel(id) {
  const K = mats(), g = new THREE.Group(), d = { muzzle: new THREE.Vector3(), eject: new THREE.Vector3(), stock: 0.3, grips: {} };
  const add = (...o) => { for (const x of o) g.add(x); return o[0]; };
  if (id === 'rifle' || id === 'lmg') {
    const lmg = id === 'lmg';
    add(box(0.04, 0.06, 0.3, K.steel, 0, 0.055, 0.05));                          // upper receiver
    add(box(0.036, 0.045, 0.22, K.steel, 0, 0.02, 0.0));                         // lower receiver
    add(box(0.026, 0.1, 0.035, K.poly, 0, -0.035, -0.012)).rotation.x = 0.28;    // pistol grip
    add(box(0.008, 0.03, 0.05, K.steel, 0, 0.0, 0.03));                          // trigger guard
    add(box(0.05, 0.055, lmg ? 0.32 : 0.26, K.poly, 0, 0.055, lmg ? 0.36 : 0.33)); // handguard
    for (let i = 0; i < 6; i++) add(box(0.052, 0.006, 0.012, K.blued, 0, 0.084, 0.22 + i * 0.04, 0));   // top rail teeth
    add(cyl(0.009, 0.009, lmg ? 0.3 : 0.22, K.blued, 0, 0.058, lmg ? 0.6 : 0.55));
    add(cyl(0.013, 0.012, 0.05, K.blued, 0, 0.058, lmg ? 0.77 : 0.68));            // flash hider
    add(box(0.03, 0.05, 0.22, K.poly, 0, 0.04, -0.2)).rotation.x = -0.05;        // stock
    add(box(0.034, 0.09, 0.03, K.poly, 0, 0.025, -0.31));                        // butt pad
    add(cyl(0.012, 0.012, 0.12, K.blued, 0, 0.065, -0.1));                       // buffer tube
    if (!lmg) {
      const mag = add(box(0.024, 0.13, 0.06, K.steel, 0, -0.06, 0.1)); mag.rotation.x = 0.18; d.magMesh = mag; d.magLocal = new THREE.Vector3(0, -0.08, 0.1);
      add(box(0.026, 0.035, 0.06, K.poly, 0, 0.1, 0.06));                         // red dot base
      add(cyl(0.017, 0.017, 0.05, K.poly, 0, 0.12, 0.06, 16));
      const dot = add(new THREE.Mesh(new THREE.CircleGeometry(0.003, 8), K.red)); dot.position.set(0, 0.12, 0.034); dot.rotation.y = Math.PI;
      add(box(0.02, 0.03, 0.012, K.blued, 0, 0.1, 0.48, 0.002));                 // front sight
    } else {
      const mag = add(box(0.08, 0.1, 0.11, K.olive, -0.03, -0.035, 0.12, 0.012)); d.magMesh = mag; d.magLocal = new THREE.Vector3(-0.03, -0.05, 0.12);
      add(box(0.03, 0.03, 0.1, K.blued, 0, 0.1, 0.07));                           // feed cover
      add(box(0.02, 0.06, 0.012, K.steel, 0, 0.11, 0.25, 0.003));                 // carry handle
      for (const s of [-1, 1]) { const leg = add(box(0.008, 0.008, 0.2, K.steel, s * 0.012, 0.03, 0.62, 0)); leg.rotation.x = 0.1; }   // folded bipod
    }
    d.muzzle.set(0, 0.058, lmg ? 0.8 : 0.71); d.eject.set(-0.025, 0.06, 0.06); d.stock = 0.32;
    d.grips.L = new THREE.Vector3(0, 0.02, lmg ? 0.33 : 0.3);
    d.chargeLocal = new THREE.Vector3(0, 0.085, -0.06);
  } else if (id === 'ak') {
    add(box(0.042, 0.065, 0.3, K.steel, 0, 0.04, 0.04));
    add(box(0.03, 0.1, 0.04, K.wood, 0, -0.035, -0.01)).rotation.x = 0.3;
    add(box(0.008, 0.03, 0.05, K.steel, 0, -0.01, 0.03));
    add(box(0.05, 0.05, 0.2, K.wood, 0, 0.04, 0.3));                            // lower handguard
    add(box(0.04, 0.03, 0.16, K.wood, 0, 0.085, 0.28));                         // upper handguard
    add(cyl(0.009, 0.009, 0.3, K.blued, 0, 0.05, 0.52));
    add(cyl(0.012, 0.012, 0.04, K.blued, 0, 0.05, 0.68));
    add(box(0.008, 0.035, 0.01, K.steel, 0, 0.085, 0.64, 0.002));
    add(box(0.035, 0.06, 0.26, K.wood, 0, 0.0, -0.2)).rotation.x = 0.14;        // wooden stock
    add(box(0.038, 0.11, 0.025, K.poly, 0, -0.03, -0.33));
    const mag = add(box(0.026, 0.15, 0.06, K.steel, 0, -0.07, 0.11)); mag.rotation.x = 0.42; d.magMesh = mag; d.magLocal = new THREE.Vector3(0, -0.09, 0.13);
    add(box(0.02, 0.012, 0.06, K.steel, 0, 0.08, 0.12, 0.002));                 // rear sight
    d.muzzle.set(0, 0.05, 0.71); d.eject.set(-0.025, 0.05, 0.06); d.stock = 0.33;
    d.grips.L = new THREE.Vector3(0, 0.01, 0.3);
    d.chargeLocal = new THREE.Vector3(-0.03, 0.06, 0.12);
  } else if (id === 'shotgun') {
    // [realism] a pump-action 12-gauge (an old 870-style farm gun): blued receiver with its ejection port, a long barrel
    // with a vent rib and a brass bead, the magazine tube and its cap, an oiled walnut stock and a grooved walnut pump
    add(box(0.038, 0.064, 0.2, K.bluedW, 0, 0.045, 0.065, 0.006));                 // receiver
    add(box(0.002, 0.022, 0.055, K.hole, -0.0195, 0.056, 0.07, 0));               // ejection port (right side)
    add(box(0.026, 0.004, 0.06, K.hole, 0, 0.0125, 0.1, 0));                       // loading port (underneath)
    add(box(0.03, 0.02, 0.1, K.gunmetal, 0, 0.008, 0.03, 0.004));                 // trigger plate
    add(guard(0.012, 0.062, 0.0, K.gunmetal, 0.018)); add(box(0.004, 0.02, 0.006, K.gunmetal, 0, -0.004, 0.04, 0.0015));   // guard, trigger
    add(cyl(0.0115, 0.0115, 0.55, K.bluedW, 0, 0.068, 0.44, 16));                  // barrel
    add(cyl(0.0085, 0.0085, 0.004, K.hole, 0, 0.068, 0.7155, 12));                 // the bore
    add(box(0.007, 0.004, 0.52, K.bluedW, 0, 0.0815, 0.43, 0.001));                // vent rib
    for (let i = 0; i < 13; i++) add(box(0.004, 0.003, 0.006, K.bluedW, 0, 0.0785, 0.19 + i * 0.04, 0));
    add(cyl(0.0105, 0.0105, 0.44, K.bluedW, 0, 0.031, 0.385, 14));                 // magazine tube
    add(cyl(0.0125, 0.0115, 0.035, K.gunmetal, 0, 0.031, 0.62, 14));               // magazine cap
    add(box(0.016, 0.05, 0.016, K.bluedW, 0, 0.05, 0.585, 0.004));                 // barrel ring
    const pump = add(box(0.05, 0.046, 0.17, K.walnut, 0, 0.032, 0.34, 0.016)); d.pumpMesh = pump; d.pumpZ = 0.34;
    for (let i = 0; i < 7; i++) add(box(0.0515, 0.0475, 0.0035, K.matte, 0, 0.032, 0.28 + i * 0.02, 0.003)).userData.pump = true;   // its grooves
    add(prof([[-0.352, -0.082], [-0.352, 0.064], [-0.2, 0.069], [-0.035, 0.076], [-0.035, 0.022], [0.002, 0.016], [0.012, 0.0], [0.002, -0.036], [-0.014, -0.068], [-0.026, -0.078], [-0.05, -0.078], [-0.06, -0.064], [-0.068, -0.042], [-0.085, -0.032], [-0.2, -0.054]], 0.04, K.walnut, 0.007));
    add(box(0.044, 0.15, 0.018, K.rubber, 0, -0.008, -0.36, 0.005));              // recoil pad
    add(new THREE.Mesh(new THREE.SphereGeometry(0.0035, 8, 6), K.brass)).position.set(0, 0.086, 0.69);
    d.muzzle.set(0, 0.068, 0.72); d.eject.set(-0.025, 0.056, 0.07); d.stock = 0.33;
    d.grips.L = new THREE.Vector3(0, 0.01, 0.34);
    d.portLocal = new THREE.Vector3(0, 0.0, 0.1);
  } else if (id === 'sniper') {
    // [realism] a scoped bolt-action deer rifle: round blued receiver, a long tapered barrel, a walnut stock with a
    // pistol grip and a rubber pad, a 1-inch scope in rings, sling studs
    add(prof([[-0.37, -0.088], [-0.37, 0.06], [-0.2, 0.068], [-0.095, 0.058], [-0.055, 0.037], [0.17, 0.037], [0.5, 0.034], [0.555, 0.03], [0.572, 0.016], [0.56, 0.002], [0.3, -0.012], [0.14, -0.018], [0.05, -0.022], [0.022, -0.026], [0.006, -0.05], [-0.012, -0.076], [-0.026, -0.094], [-0.062, -0.096], [-0.072, -0.076], [-0.074, -0.056], [-0.09, -0.046], [-0.2, -0.07]], 0.044, K.walnut, 0.008));
    add(box(0.05, 0.158, 0.02, K.rubber, 0, -0.014, -0.378, 0.006));             // recoil pad
    add(box(0.046, 0.006, 0.05, K.matte, 0, -0.093, -0.046, 0.002)).rotation.x = 0.35;   // grip cap
    add(cyl(0.016, 0.016, 0.21, K.bluedW, 0, 0.055, 0.065, 16));                   // receiver
    add(box(0.002, 0.014, 0.06, K.hole, -0.0162, 0.06, 0.04, 0));                  // ejection port
    add(cyl(0.012, 0.014, 0.035, K.gunmetal, 0, 0.055, -0.058, 14));               // bolt shroud
    add(cyl(0.0095, 0.0128, 0.83, K.bluedW, 0, 0.055, 0.585, 16));                 // barrel, tapering to the muzzle
    add(cyl(0.006, 0.006, 0.004, K.hole, 0, 0.055, 1.0005, 10));                   // the bore
    add(box(0.032, 0.006, 0.09, K.gunmetal, 0, -0.023, 0.1, 0.002));              // floorplate
    add(guard(0.02, 0.07, -0.02, K.gunmetal, 0.02)); add(box(0.004, 0.02, 0.006, K.gunmetal, 0, -0.024, 0.045, 0.0015));
    // the scope: tube, objective bell, eyepiece, turrets, rings and bases, glass both ends
    const SY = 0.115;
    add(cyl(0.0127, 0.0127, 0.22, K.matte, 0, SY, 0.06, 16));
    add(cyl(0.024, 0.0127, 0.06, K.matte, 0, SY, 0.2, 18)); add(cyl(0.024, 0.024, 0.03, K.matte, 0, SY, 0.245, 18));
    add(cyl(0.0145, 0.019, 0.05, K.matte, 0, SY, -0.075, 16)); add(cyl(0.019, 0.019, 0.03, K.rubber, 0, SY, -0.112, 16));
    add(cyl(0.017, 0.017, 0.03, K.matte, 0, SY, 0.06, 16));
    { const t = add(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.018, 12), K.matte)); t.position.set(0, SY + 0.02, 0.06); }
    { const t = add(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.018, 12).rotateZ(Math.PI / 2), K.matte)); t.position.set(-0.02, SY, 0.06); }
    for (const z of [-0.01, 0.13]) { add(cyl(0.0152, 0.0152, 0.012, K.gunmetal, 0, SY, z, 16)); add(box(0.014, SY - 0.07, 0.012, K.gunmetal, 0, (SY + 0.07) / 2 - 0.006, z, 0.002)); }
    const lens = add(new THREE.Mesh(new THREE.CircleGeometry(0.0225, 18), K.lens)); lens.position.set(0, SY, 0.2605);
    const lensR = add(new THREE.Mesh(new THREE.CircleGeometry(0.017, 16), K.lens)); lensR.position.set(0, SY, -0.1275); lensR.rotation.y = Math.PI;
    for (const [z, y] of [[0.44, -0.012], [-0.25, -0.083]]) { const s = add(new THREE.Mesh(new THREE.TorusGeometry(0.007, 0.0018, 5, 10), K.gunmetal)); s.position.set(0, y - 0.008, z); s.rotation.y = Math.PI / 2; }
    const bolt = add(new THREE.Group()); bolt.position.set(-0.03, 0.06, -0.02); d.boltMesh = bolt;
    bolt.add(cyl(0.0035, 0.0035, 0.05, K.gunmetal, 0, 0, 0).rotateY(Math.PI / 2)); bolt.children[0].position.x = -0.02;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 10, 8), K.bluedW); knob.position.set(-0.045, -0.01, 0); bolt.add(knob);
    const mag = add(box(0.026, 0.03, 0.07, K.bluedW, 0, -0.008, 0.1)); d.magMesh = mag; d.magLocal = new THREE.Vector3(0, -0.04, 0.1);
    d.muzzle.set(0, 0.055, 1.0); d.eject.set(-0.025, 0.06, 0.04); d.stock = 0.37;
    d.grips.L = new THREE.Vector3(0, 0.0, 0.3);
    d.boltLocal = new THREE.Vector3(-0.075, 0.05, -0.02);
    d.chargeLocal = d.boltLocal.clone();   // after a fresh magazine the hand works the bolt to chamber a round
  } else if (id === 'pistol') {
    // [realism] a 9 mm service pistol: a polymer frame cut from its real side profile (grip, trigger guard, dust cover,
    // beavertail), a worn steel slide with cocking serrations, an ejection port, a barrel hood and three-dot sights
    d.slideMesh = add(box(0.026, 0.03, 0.188, K.gunmetal, 0, 0.055, 0.06, 0.005)); d.slideZ = 0.06;   // slide (cycles on each shot, locks back empty)
    for (let i = 0; i < 7; i++) d.slideMesh.add(box(0.0275, 0.022, 0.0025, K.matte, 0, -0.002, -0.08 + i * 0.006, 0));   // rear serrations ride with it
    d.slideMesh.add(box(0.0015, 0.012, 0.036, K.hole, -0.0128, 0.006, 0.02, 0));          // ejection port
    d.slideMesh.add(box(0.012, 0.004, 0.034, K.gunmetal, 0, 0.0142, 0.02, 0.0015));       // barrel hood in the port
    d.slideMesh.add(box(0.006, 0.007, 0.006, K.matte, 0, 0.018, 0.082, 0.001)); d.slideMesh.add(box(0.017, 0.007, 0.007, K.matte, 0, 0.018, -0.083, 0.001));
    for (const [x, z] of [[0, 0.0785], [-0.0055, -0.0871], [0.0055, -0.0871]]) { const dt = new THREE.Mesh(new THREE.CircleGeometry(0.0013, 6), K.pin); dt.position.set(x, 0.0195, z); dt.rotation.y = Math.PI; d.slideMesh.add(dt); }
    add(prof([[0.152, 0.042], [0.152, 0.026], [0.07, 0.022], [0.064, 0.0], [0.05, -0.012], [0.022, -0.012], [0.02, -0.004], [0.002, -0.07], [-0.002, -0.083], [-0.044, -0.083], [-0.044, -0.06], [-0.028, -0.004], [-0.04, 0.024], [-0.036, 0.034], [-0.032, 0.042]], 0.0245, K.frame, 0.003,
      [[[0.028, 0.013], [0.058, 0.013], [0.056, -0.002], [0.046, -0.007], [0.028, -0.007]]]));
    add(box(0.005, 0.02, 0.006, K.frame, 0, 0.004, 0.04, 0.0015)).rotation.x = -0.2;   // trigger
    for (let i = 0; i < 4; i++) add(box(0.0255, 0.002, 0.003, K.matte, 0, 0.026, 0.1 + i * 0.012, 0));   // accessory rail
    add(cyl(0.0058, 0.0058, 0.004, K.hole, 0, 0.055, 0.1545, 10));               // the muzzle
    const mag = add(box(0.024, 0.012, 0.036, K.matte, 0, -0.088, -0.022, 0.003)); d.magMesh = mag; d.magLocal = new THREE.Vector3(0, -0.08, -0.015);
    { // [design] the frame / slide split, stippled grip panels, the slide stop and take-down levers, a crisp muzzle crown
      const st = K.stip || (K.stip = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const q = c.getContext('2d'); q.fillStyle = '#808080'; q.fillRect(0, 0, 64, 64); for (let i = 0; i < 700; i++) { q.fillStyle = Math.random() < 0.5 ? '#3a3a3a' : '#d0d0d0'; q.fillRect(Math.random() * 64, Math.random() * 64, 1.5, 1.5); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); return new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.85, metalness: 0.02, bumpMap: t, bumpScale: 2.2 }); })());
      for (const sx of [-1, 1]) { const gp = add(box(0.002, 0.05, 0.034, st, sx * 0.0128, -0.04, -0.022, 0.0008)); gp.rotation.x = 0.28; }
      add(box(0.0262, 0.0016, 0.15, K.hole, 0, 0.0396, 0.072, 0));                          // the parting line under the slide
      add(box(0.003, 0.005, 0.02, K.matte, -0.0135, 0.034, 0.03, 0.001));                     // slide stop
      add(box(0.003, 0.006, 0.006, K.matte, -0.0135, 0.03, 0.066, 0.001));                    // take-down lever
      add(cyl(0.0074, 0.0074, 0.003, K.gunmetal, 0, 0.055, 0.153, 14)); }
    d.muzzle.set(0, 0.055, 0.16); d.eject.set(-0.016, 0.065, 0.06); d.stock = 0;
    d.grips.L = new THREE.Vector3(0.022, -0.022, -0.005);
    d.chargeLocal = new THREE.Vector3(0, 0.06, -0.02);
  } else if (id === 'rpg') {
    add(cyl(0.024, 0.024, 0.95, K.green, 0, 0.1, -0.08, 16));                    // launch tube
    add(cyl(0.034, 0.03, 0.22, K.wood, 0, 0.1, -0.02, 16));                      // heat shield
    add(cyl(0.034, 0.024, 0.2, K.steel, 0, 0.1, -0.58, 16));                     // venturi
    add(box(0.028, 0.1, 0.04, K.poly, 0, 0.03, 0.0)).rotation.x = 0.25;          // trigger grip
    add(box(0.025, 0.09, 0.035, K.poly, 0, 0.04, 0.25)).rotation.x = 0.2;        // front grip
    add(box(0.022, 0.05, 0.06, K.poly, 0.035, 0.14, 0.12));                      // optic
    const rk = add(new THREE.Group()); rk.position.set(0, 0.1, 0.4); d.rocketMesh = rk;
    rk.add(cyl(0.02, 0.02, 0.1, K.warhead, 0, 0, 0.0)); rk.add(cyl(0.043, 0.02, 0.06, K.warhead, 0, 0, 0.08)); rk.add(cyl(0.043, 0.043, 0.07, K.warhead, 0, 0, 0.145));
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.043, 0.16, 16).rotateX(Math.PI / 2), K.warhead); cone.position.z = 0.26; rk.add(cone);
    d.muzzle.set(0, 0.1, 0.4); d.back = new THREE.Vector3(0, 0.1, -0.7); d.stock = 0.2;
    d.grips.L = new THREE.Vector3(0, 0.03, 0.25); d.frontGrip = true;
  } else if (id === 'bottle' || id === 'molotov') {
    // a real glass bottle: lathe-turned body with a rounded heel, sloping shoulder and lipped neck (centre stays at y=0)
    const prof = [[0, 0], [0.03, 0], [0.034, 0.004], [0.036, 0.014], [0.036, 0.15], [0.03, 0.175], [0.018, 0.2], [0.014, 0.225], [0.013, 0.252], [0.0155, 0.256], [0.0155, 0.264], [0.011, 0.265], [0.011, 0.25]]
      .map(([x, y]) => new THREE.Vector2(x, y - 0.11));
    const glassM = new THREE.MeshPhysicalMaterial({ color: id === 'molotov' ? 0x9a7a4a : 0x2f6a34, roughness: 0.05, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
    add(new THREE.Mesh(new THREE.LatheGeometry(prof, 16), glassM));
    if (id === 'molotov') {
      // the fuel inside, about 60% full, and a stuffed, twisted rag hanging out of the neck
      const fuel = add(new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.029, 0], [0.033, 0.004], [0.0335, 0.013], [0.0335, 0.095], [0, 0.095]].map(([x, y]) => new THREE.Vector2(x, y - 0.108)), 16),
        new THREE.MeshStandardMaterial({ color: 0xb07a20, roughness: 0.15, transparent: true, opacity: 0.7, depthWrite: false })));
      fuel.renderOrder = -1; d.fuel = fuel;
      const curve = new THREE.CatmullRomCurve3([[0, -0.07, 0], [0, 0, 0], [0.004, 0.025, 0.002], [0.02, 0.04, 0.006], [0.036, 0.02, 0.01], [0.042, -0.015, 0.008]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
      const rag = add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.009, 8, false), new THREE.MeshStandardMaterial({ color: 0xd8c8a8, roughness: 1, side: THREE.DoubleSide })));
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), rag.material); knot.scale.set(1, 0.8, 1); knot.position.set(0.003, 0.02, 0.001); rag.add(knot); rag.position.y = 0.15;
      d.rag = rag;
    }
    d.ring = new THREE.Object3D(); d.spoon = new THREE.Object3D(); g.add(d.ring, d.spoon);   // (grenade code expects them)
  } else if (id === 'grenade') {
    const body = add(new THREE.Mesh(new THREE.SphereGeometry(0.033, 16, 12), K.green)); body.scale.set(1, 1.15, 1);
    add(cyl(0.012, 0.012, 0.02, K.steel, 0, 0.042, 0).rotateX(Math.PI / 2)); g.children[1].position.set(0, 0.042, 0);
    const spoon = add(box(0.012, 0.06, 0.006, K.steel, 0.0, 0.025, 0.03, 0.002)); spoon.rotation.x = -0.15;
    const ring = add(new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0022, 6, 14), K.pin)); ring.position.set(-0.02, 0.05, 0); ring.rotation.y = Math.PI / 2;
    d.ring = ring; d.spoon = spoon;
  }
  else if (id === 'crossbow' || id === 'bow' || id === 'flaregun' || id === 'firecracker') buildArsenal(id, K, g, d, add);   // [content]
  if (d.slideMesh) weld(d.slideMesh, []);
  if (d.breakMesh) weld(d.breakMesh, []);   // [content]
  if (id !== 'bottle' && id !== 'molotov') weld(g, [d.magMesh, d.pumpMesh, d.boltMesh, d.slideMesh, d.rocketMesh, d.ring, d.spoon, d.arrowMesh, d.strA, d.strB, d.breakMesh, d.fuse].filter(Boolean));   // [realism] fewer draw calls
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  return { g, d };
}
const CACHE = {};
export function makeWeaponMesh(id) {
  if (!CACHE[id]) { CACHE[id] = buildModel(id); const s0 = CACHE[id]; try { s0.g.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(s0.g); s0.d.sightY = Math.max(0.02, bb.max.y - (WEAPONS[id] && WEAPONS[id].scope ? 0.018 : 0.006)); } catch (e) { s0.d.sightY = 0.05; } }   // [design] the sight line, for aiming in first person
  const src = CACHE[id];
  const g = src.g.clone(true);
  const d = { ...src.d };
  // re-find the moving parts in the clone (same child order)
  const find = m => m ? g.children[src.g.children.indexOf(m)] : null;
  d.magMesh = find(src.d.magMesh); d.pumpMesh = find(src.d.pumpMesh); d.boltMesh = find(src.d.boltMesh); d.rocketMesh = find(src.d.rocketMesh); d.ring = find(src.d.ring); d.spoon = find(src.d.spoon); d.rag = find(src.d.rag); d.slideMesh = find(src.d.slideMesh); d.fuel = find(src.d.fuel);
  d.arrowMesh = find(src.d.arrowMesh); d.strA = find(src.d.strA); d.strB = find(src.d.strB); d.breakMesh = find(src.d.breakMesh); d.fuse = find(src.d.fuse);   // [content]
  d.pumpParts = g.children.filter(c => c.userData.pump);
  if (d.magMesh) d.magHome = d.magMesh.position.clone();
  g.userData = d;
  return g;
}

// ---------------------------------------------------------------- holding, firing, reloading
const F = new THREE.Vector3(), U = new THREE.Vector3(), R = new THREE.Vector3(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), tmp3 = new THREE.Vector3();
const mB = new THREE.Matrix4(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), pA = new THREE.Vector3(), pB = new THREE.Vector3();
function basis(yaw, pitch, roll, q) {
  F.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  U.set(-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch));
  const X = tmp3.crossVectors(U, F);   // gun's left
  if (roll) { X.applyAxisAngle(F, roll); U.applyAxisAngle(F, roll); }
  mB.makeBasis(X, U, F); q.setFromRotationMatrix(mB);
  R.copy(X).negate();
}
const lv = new THREE.Vector3();
// [design] first person: how much the player's own view is "through the eyes" (0 third person .. 1 first person), from
// where the camera is now (no main.js flag needed: it glides between the two), and the eye the camera sits at
const pC = new THREE.Vector3(), pD = new THREE.Vector3(), pE = new THREE.Vector3();
export function fpWeight(sol) {
  const cam = C.camera, Wd = C.world, P = C.player;
  if (!cam || !Wd || !Wd.firstPerson || !P || P.s !== sol || !sol.B || !sol.B.Head) return 0;
  const d = cam.position.distanceTo(sol.B.Head.getWorldPosition(pE));
  return 1 - smooth(0.32, 0.7, d);
}
export function fpEye(sol, out) {
  const y = sol.aimYaw ?? sol.yaw;
  return sol.B.Head.getWorldPosition(out).add(pE.set(Math.sin(y) * 0.11, 0.07, Math.cos(y) * 0.11));
}
const toW = (g, v, out) => out.copy(v).applyQuaternion(g.quaternion).add(g.position);
const dirW = (g, x, y, z, out) => out.set(x, y, z).applyQuaternion(g.quaternion);
const CHAR = new THREE.Color(0x2a1d12);
// timing of the moving parts, matched to the clicks audio.js mech() plays: the pump ('pump': slide back 0–0.08 s,
// forward 0.16–0.23 s after its sound starts) and the bolt ('bolt' fired at 0.15 s: lift, draw back to 0.35 s,
// drive home and lock by 0.47 s)
const PUMP = { back: 0.07 }, BOLT = { back: 0.33 };
const pumpTravel = t => smooth(-0.02, 0.085, t) * (1 - smooth(0.15, 0.235, t));
const boltTravel = t => smooth(0.18, 0.34, t) * (1 - smooth(0.37, 0.46, t));
const boltLiftK = t => smooth(0.13, 0.19, t) * (1 - smooth(0.44, 0.49, t));

export class Arms {
  constructor(sol, scene, loadout, opts = {}) {
    this.sol = sol; this.scene = scene;
    this.guns = {}; this.ammo = {};
    this.infinite = !!opts.infinite;
    for (const id of loadout) this.give(id);
    this.cur = loadout.find(i => i !== 'grenade') || loadout[0];
    this.recoil = 0; this.recoilV = 0; this.kickYaw = 0;
    this.cool = 0; this.reloadT = -1; this.reloadDur = 0; this.cycleT = -1; this.switchT = 0;
    this.throwT = -1; this.cookT = 0; this.trigger = false; this.prevTrigger = false; this.burst = 0;
    { const ev0 = opts.onEvent || (() => {}); this.events = (t, d) => { if (C.ars && C.ars.sfx(t, this, d)) return; ev0(t, d); }; }   // [content] the bow's and crossbow's own sounds
    this.throwId = 'bottle'; this.throwMeshes = {};
    for (const t of ['bottle', 'molotov', 'firecracker']) { const m = makeWeaponMesh(t); m.visible = false; scene.add(m); this.throwMeshes[t] = m; }
    const rag = this.throwMeshes.molotov.userData.rag; if (rag) { rag.material = rag.material.clone(); rag.traverse(o => { if (o.isMesh) o.material = rag.material; }); this.ragCol = rag.material.color.clone(); }
    this.drops = [];   // spent magazines falling out of the gun
    this.grenadeMesh = this.throwMeshes.bottle;
    this.countThrow = opts.countThrow || (() => 1);
    this.aimW = 0; this.sprintW = 0;
    this.relW = 0; this.slideT = -1; this.heat = 0;
    this.busy = { 1: false, '-1': false };   // main.js sets busy[-1] while the left hand eats, opens a door, picks up
    this.show();
  }
  give(id) {
    const W = WEAPONS[id];
    if (W.throwable) return;
    if (!this.ammo[id]) this.ammo[id] = { mag: W.mag, res: W.reserve };
    if (W.throwable) return;
    if (!this.guns[id]) {
      if (this.stash && this.stash[id]) { this.guns[id] = this.stash[id]; delete this.stash[id]; }
      else { const g = makeWeaponMesh(id); g.visible = false; this.scene.add(g); this.guns[id] = g; }
    }
  }
  take(id) { if (!this.guns[id]) return; this.stash ||= {}; this.guns[id].visible = false; this.stash[id] = this.guns[id]; delete this.guns[id]; }
  refill() { for (const id in this.ammo) { const W = WEAPONS[id]; this.ammo[id].mag = W.mag; this.ammo[id].res = W.reserve; } }
  get W() { return this.cur ? WEAPONS[this.cur] : null; }
  get gun() { return this.guns[this.cur]; }
  show() { for (const id in this.guns) this.guns[id].visible = id === this.cur && this.sol.visible && !this.dropped; }
  refillMag(id, n) { const a = this.ammo[id]; if (a) a.mag = Math.min(WEAPONS[id].mag, n); }
  hideAll() { for (const id in this.guns) this.guns[id].visible = false; for (const t in this.throwMeshes) this.throwMeshes[t].visible = false; }
  select(id) {
    if (!this.guns[id] || id === this.cur || this.throwT >= 0) return false;
    this.cur = id; this.reloadT = -1; this.cycleT = -1; this.switchT = 0.45; this.cool = 0.35; this.show();
    this.events('switch', { id });
    return true;
  }
  canFire() { return !!this.cur && this.cool <= 0 && this.reloadT < 0 && this.cycleT < 0 && this.switchT <= 0 && this.throwT < 0 && !this.sol.dead && !this.sol.act && (!this.W || this.W.hold === 'pistol' || !this.busy[-1]); }
  startReload() {
    const W = this.W, a = this.ammo[this.cur];
    if (!a || this.reloadT >= 0 || this.throwT >= 0 || a.mag >= W.mag + (W.id === 'pistol' && a.mag > 0 ? 1 : 0) || (a.mag >= W.mag && W.id !== 'pistol') || (a.res <= 0 && !this.infinite) || W.throwable) return false;
    this.relEmpty = a.mag === 0;   // empty: slide release / bolt work at the end; tactical: quicker, keeps the chambered round
    this.reloadT = 0; this.reloadDur = W.shellReload ? W.reload * Math.min(W.mag - a.mag, a.res || W.mag) + 0.5 : W.reload * (this.relEmpty || W.id === 'rpg' ? 1 : 0.82);
    this.relEvents = {}; this.events('reloadStart', { id: this.cur });
    return true;
  }
  // grenade: throwing animation, the grenade released at the right frame
  startThrow(id = 'bottle') {
    if (this.throwT >= 0 || this.sol.dead || this.sol.act || this.countThrow(id) <= 0) return false;
    for (const t in this.throwMeshes) this.throwMeshes[t].visible = false;
    this.throwId = id; this.grenadeMesh = this.throwMeshes[id];
    this.reloadT = -1; this.throwT = 0; this.thrown = false; this.pinned = false;
    this.sol.playUp('OverhandThrow', { rate: 1.15, fade: 0.1 });
    // a bottle is just thrown; a Molotov's rag is lit first (a lighter's strike, then the rag catches)
    if (id === 'molotov') { this.events('light', {}); const rag = this.grenadeMesh.userData.rag; if (rag && this.ragCol) rag.material.color.copy(this.ragCol); }
    if (id === 'firecracker') this.events('light', {});   // [content] a lighter to the fuse
    return true;
  }
  update(dt, st) {
    // st: { trigger, aim, sprint }
    this.cool -= dt; this.switchT -= dt; this._dt = dt;   // [content]
    this.aimW = damp(this.aimW, st.aim ? 1 : 0, 12, dt);
    this.sprintW = damp(this.sprintW, st.sprint ? 1 : 0, 6, dt);
    { const Wc = this.W, heavy = Wc && (Wc.id === 'shotgun' || Wc.bolt);   // heavy guns rise further and settle slower
      this.recoilV += (-this.recoil * (heavy ? 110 : 170) - this.recoilV * (Wc && Wc.id === 'pistol' ? 22 : 18)) * dt; this.recoil += this.recoilV * dt; }
    this.heat = damp(this.heat || 0, 0, 4, dt);
    if (this.slideT >= 0) { this.slideT += dt; if (this.slideT > 0.09) this.slideT = -1; }
    this.relW = damp(this.relW || 0, this.reloadT >= 0 ? 1 : 0, 10, dt);
    this.kickYaw = damp(this.kickYaw, 0, 8, dt);
    if (this.drops.length) this.updateDrops(dt);
    const W = this.W, a = this.ammo[this.cur];
    if (!W) { this.updateThrow(dt); this.prevTrigger = st.trigger; return false; }
    // reload
    if (this.reloadT >= 0) {
      this.reloadT += dt;
      const k = this.reloadT / this.reloadDur;
      if (W.shellReload) {
        const per = W.reload, n = Math.floor((this.reloadT - 0.2) / per);
        if (this.reloadT > 0.2 && n >= (this.relN || 0) && a.mag < W.mag && (a.res > 0 || this.infinite)) { this.relN = n + 1; a.mag++; if (!this.infinite) a.res--; this.events('shell', {}); }
        if (st.trigger && !this.prevTrigger && a.mag > 0 && this.reloadT > 0.3) {   /* [fix100] only a new press stops loading shells */ this.reloadT = -1; this.relN = 0; this.cycleT = 0; this.pumpOff = 0; this.spent = false; this.events('pump', {}); }
        else if (a.mag >= W.mag || (a.res <= 0 && !this.infinite) || this.reloadT >= this.reloadDur) { this.reloadT = -1; this.relN = 0; this.cycleT = 0; this.pumpOff = 0; this.spent = false; this.events('pump', {}); }
      } else {
        const ev = (t, n) => { if (k >= t && !this.relEvents[n]) { this.relEvents[n] = true; this.events(n, { id: this.cur }); } };
        if (k >= 0.18 && !this.relEvents.magOut && this.relEmpty) this.dropMag();   // an empty one is dumped; a part-used one goes back in the pouch
        if (W.arrow || W.flare) { if (W.id === 'crossbow') ev(0.36, 'charge'); if (W.flare) { ev(0.18, 'flareOpen'); ev(0.84, 'flareShut'); } ev(0.66, 'nock'); }   // [content]
        else { ev(0.18, 'magOut'); ev(0.62, 'magIn'); if (W.id !== 'rpg' && this.relEmpty) ev(0.84, 'charge'); }
        if (k >= 1) {
          const wasEmpty = a.mag === 0;
          const cap = W.mag + (!wasEmpty && !W.bolt && !W.shellReload && W.id !== 'rpg' ? 1 : 0);   // 15+1 with one in the chamber
          const need = Math.max(0, cap - a.mag), take = this.infinite ? need : Math.min(need, a.res);
          a.mag += take; if (!this.infinite) a.res -= take; this.reloadT = -1;
          if (W.bolt && wasEmpty) { this.cycleT = 0; this.boltEv = false; this.spent = false; this.cool = W.bolt; }   // work the bolt to chamber one
        }
      }
    }
    // bolt / pump between shots
    if (this.cycleT >= 0) {
      this.cycleT += dt;
      const dur = W.bolt || W.pump || 0.5;
      if (W.bolt && !this.boltEv && this.cycleT > 0.15) { this.boltEv = true; this.events('bolt', {}); }
      // the spent case flies out when the bolt or the pump reaches the back of its stroke (in step with the clicks)
      if (this.spent && this.cycleT >= (W.bolt ? BOLT.back : this.pumpOff + PUMP.back)) { this.spent = false; this.eject(W.bolt ? 'rifle' : 'hull'); }
      if (this.cycleT >= dur) { this.cycleT = -1; this.boltEv = false; }
    }
    this.updateThrow(dt);
    // trigger
    return this.trigger2(st, W, a);
  }
  updateThrow(dt) {
    if (this.throwT >= 0) {
      this.throwT += dt * 1.15;
      const rel = this.sol.kind.release;
      if (!this.pinned && this.throwT > 0.15) { this.pinned = true; }
      if (!this.thrown && this.throwT >= rel) {
        this.thrown = true;
        const p = this.sol.B.RightHand.getWorldPosition(new THREE.Vector3());
        if (WEAPONS[this.throwId] && WEAPONS[this.throwId].item === 'firecracker' && C.ars) C.ars.throwIt(this, this.throwId, p);   // [content] combat.js lights and throws it
        else this.events('throw', { pos: p, id: this.throwId });
      }
      if (this.throwT > this.sol.kind.clips.OverhandThrow.duration * 0.92) this.throwT = -1;
    }
  }
  trigger2(st, W, a) {
    if (W.draw) return this.drawTrigger(st, W, a);   // [content] the bow: hold to draw, let go to loose
    let fired = false;
    if (st.trigger && !W.throwable) {
      const fresh = !this.prevTrigger;
      if (a.mag <= 0) {
        if (fresh && this.canFire()) { this.events('dry', {}); this.cool = 0.25; }
        if (this.canFire() && (a.res > 0 || this.infinite)) this.startReload();
      } else if (this.canFire() && (W.auto || fresh)) {
        a.mag--; this.cool = 60 / W.rpm; fired = true;
        const kick = W.recoil * (st.aim ? 0.7 : 1) * (st.crouch ? 0.8 : 1);
        this.recoilV += kick * 60; this.kickYaw += (Math.random() * 0.7 - 0.2) * kick * 0.6;   // climbs up and a little right
        this.heat = (this.heat || 0) + W.recoil * 0.12;   // fast follow-ups bloom the cone (combat.js spreadOf)
        if (W.id === 'pistol') this.slideT = 0;
        if (W.bolt || W.pump) { this.cycleT = 0; this.boltEv = false; }
        if (W.pump) { this.events('pumpLater', {}); this.pumpOff = 0.2; }   // the pump sound is played 0.2 s after the shot
        this.spent = !!(W.bolt || W.pump);
        this.events('fire', { id: this.cur, kick });
      }
    }
    if (!fired && a && a.mag <= 0 && !W.throwable && this.cool <= 0 && this.reloadT < 0 && this.cycleT < 0 && this.throwT < 0 && (a.res > 0 || this.infinite) && !this.sol.dead) this.startReload();   // empty: reload by itself
    this.prevTrigger = st.trigger;
    if (!st.trigger) this.burst = 0; else if (fired) this.burst++;
    return fired;
  }
  // [content] the bow: holding the trigger draws the string back (W.draw seconds to full draw), letting go looses the
  // arrow at that much power (under a third of a draw just lets it back down). A reload nocks the next arrow.
  drawTrigger(st, W, a) {
    let fired = false; const dt = this._dt || 0.016;
    const can = this.canFire() && a.mag > 0;
    if (st.trigger && can) { if (!(this.drawT > 0)) this.events('draw', {}); this.drawT = Math.min(1, (this.drawT || 0) + dt / W.draw); }
    else if (this.drawT > 0) {
      if (!st.trigger && can && this.drawT > 0.3) {
        a.mag--; this.drawPower = this.drawT; this.cool = 60 / W.rpm; fired = true;
        this.recoilV += W.recoil * 50; this.kickYaw += (Math.random() - 0.5) * 0.004; this.twang = 0;
        this.events('fire', { id: this.cur, kick: W.recoil });
      } else this.events('letdown', {});
      this.drawT = 0;
    }
    if (!fired && a.mag <= 0 && this.cool <= 0 && this.reloadT < 0 && this.throwT < 0 && (a.res > 0 || this.infinite) && !this.sol.dead) this.startReload();
    if (st.trigger && !this.prevTrigger && a.mag <= 0 && a.res <= 0 && !this.infinite && this.canFire()) { this.events('dry', {}); this.cool = 0.25; }
    this.prevTrigger = st.trigger;
    return fired;
  }
  // [content] where a bow / crossbow string's nock is now (gun space z), and the strands drawn to it
  stringPose(d, W, relK) {
    const S = d.bowStr, a = this.ammo[this.cur], loaded = a && a.mag > 0;
    let z;
    if (W.draw) { this.drawVis = (this.drawVis || 0) + ((this.drawT || 0) - (this.drawVis || 0)) * Math.min(1, (this._dt || 0.016) * 18); z = lerp(S.rest, S.full, smooth(0, 1, this.drawVis)); }
    else { const k = relK >= 0 ? smooth(0.12, 0.4, relK) : loaded ? 1 : 0; z = lerp(S.rest, S.full, k); }
    if (this.twang != null) { this.twang += this._dt || 0.016; if (this.twang < 0.35) z += Math.sin(this.twang * 90) * 0.012 * (1 - this.twang / 0.35); else this.twang = null; }   // the string hums after the shot
    const n = sA.set(0, S.y, z);
    setStrand(d.strA, S.a, n); setStrand(d.strB, S.b, n);
    if (d.arrowMesh) { d.arrowMesh.visible = (loaded && !(relK >= 0 && relK < 0.62)) || relK > 0.62; d.arrowMesh.position.set(0, S.y + (W.draw ? 0 : 0.004), z); }
    return z;
  }
  // where the bullets come from, and which way the barrel points
  holster() { this.cur = null; this.reloadT = -1; this.cycleT = -1; for (const id in this.guns) this.guns[id].visible = false; }
  muzzle(out) { const g = this.gun; return g ? toW(g, g.userData.muzzle, out) : this.sol.B.Head.getWorldPosition(out); }
  // ---- put the gun in the hands ----
  pose(dt, st) {
    const sol = this.sol, B = sol.B, W = this.W, g = this.gun;
    if (sol.dead || this.dropped) { this.grenadeMesh.visible = false; return; }
    const throwing = this.throwT >= 0;
    // the grenade in the throwing hand
    if (throwing && !this.thrown) {
      const h = B.RightHand.getWorldPosition(tmp), m = B.RightHandMiddle1.getWorldPosition(tmp2);
      this.grenadeMesh.position.copy(h).lerp(m, 0.7); this.grenadeMesh.quaternion.copy(B.RightHand.getWorldQuaternion(qc));
      this.grenadeMesh.visible = sol.visible;
      this.grenadeMesh.userData.ring.visible = this.throwT < 0.2;
      // the Molotov's rag catches a moment after the lighter strikes, and burns in your hand until you let go
      const rag = this.grenadeMesh.userData.rag;
      if (this.throwId === 'molotov' && rag && this.throwT > 0.22 && C.fx && sol.visible) {
        this.grenadeMesh.updateMatrixWorld(true);
        const rp = rag.getWorldPosition(tmp3); rp.y += 0.04;
        C.fx.torch(rp, 1); if (C.fx.holdLight) C.fx.holdLight(this, rp, 1.6, 4.5, 0xff8a33);
        if (this.ragCol) rag.material.color.copy(this.ragCol).lerp(CHAR, clamp((this.throwT - 0.22) * 2.5, 0, 0.85));
      }
      const fz = this.grenadeMesh.userData.fuse;   // [content] the firecrackers' fuse fizzing in your hand
      if (this.throwId === 'firecracker' && fz && this.throwT > 0.2 && C.fx && sol.visible && Math.random() < 0.6) { this.grenadeMesh.updateMatrixWorld(true); C.fx.sparks(fz.getWorldPosition(tmp3), 2); }
    } else this.grenadeMesh.visible = false;
    if (!g || !W || W.throwable) return;
    g.visible = sol.visible;
    if (W.hold === 'bow') return this.poseBow(dt, st, sol, B, W, g);   // [content]
    const aimed = sol.combatW;                       // 0 relaxed ... 1 shouldered
    const sprint = this.sprintW * (1 - aimed);
    const sh = B.RightArm.getWorldPosition(pA), lsh = B.LeftArm.getWorldPosition(pB);
    // aimed pose
    const recoil = this.recoil;
    const relK = this.reloadT >= 0 ? this.reloadT / this.reloadDur : -1;
    // eased in and out (no snap on start, finish, interrupt or weapon switch)
    const relW = this.relW || 0;
    const rel = W.shellReload ? relW : relK >= 0 ? smooth(0, 0.1, relK) * (1 - smooth(0.9, 1, relK)) * Math.max(relW, 0.6) : 0;
    const cyc = this.cycleT >= 0 ? Math.sin(clamp(this.cycleT / (W.bolt || W.pump || 0.5), 0, 1) * Math.PI) : 0;
    let yawA = sol.aimYaw + this.kickYaw, pitA = sol.aimPitch + recoil * 1.6 - rel * 0.35, roll = rel * 0.55 + cyc * (W.bolt ? 0.25 : 0.1);
    let posA = lv;
    basis(yawA, pitA, roll, qa);
    if (W.hold === 'pistol') {
      posA.copy(sh).lerp(lsh, 0.5).addScaledVector(F, 0.4 - recoil * 0.6 - rel * 0.12).addScaledVector(U, -0.035 - rel * 0.1).addScaledVector(R, 0.03);
    } else if (W.hold === 'shoulder') {
      posA.copy(sh).addScaledVector(F, 0.22 - recoil * 0.4).addScaledVector(U, -0.075).addScaledVector(R, 0.02);
    } else {
      const ads = this.aimW;
      posA.copy(sh).addScaledVector(F, g.userData.stock - recoil * 0.9 - rel * 0.1).addScaledVector(U, lerp(-0.03, -0.05, ads) - rel * 0.06 - (W.heavy ? 0.02 : 0)).addScaledVector(R, lerp(-0.035, -0.07, ads) - rel * 0.04);
    }
    const aPos = tmp.copy(posA);
    // [design] first person: the gun is held where your eyes can see it (low right at the ready, the sights on your eye
    // when you aim), not at chest height below the bottom of the screen
    { const fw = fpWeight(sol);
      if (fw > 0.001 && W.hold !== 'shoulder') {
        const eye = fpEye(sol, pC), ads = this.aimW, sy = g.userData.sightY || 0.05, pis = W.hold === 'pistol';
        const x = lerp(pis ? 0.09 : 0.135, 0, ads) - rel * 0.03, y = lerp(pis ? -0.155 : -0.19, -sy - 0.006, ads) + rel * (pis ? 0.13 : 0.1), z = lerp(pis ? 0.36 : W.scope ? 0.3 : 0.27, pis ? 0.34 : 0.22, ads) - recoil * (pis ? 0.5 : 0.75) - rel * 0.05;   /* a reload: brought up and in, tipped to look into the well (the tip itself comes from the aim basis) */
        pD.copy(eye).addScaledVector(R, x).addScaledVector(U, y).addScaledVector(F, z);
        aPos.lerp(pD, fw);
      } }
    // relaxed / sprinting pose (gun down and across the body)
    const bodyYaw = sol.yaw + sol.twist;
    let yawR = bodyYaw - lerp(0.55, 0.9, sprint), pitR = lerp(-0.6, -0.35, sprint), rollR = lerp(0.2, 0.6, sprint);
    if (W.hold === 'pistol') { yawR = bodyYaw - 0.2; pitR = -1.0; rollR = 0; }
    if (W.hold === 'shoulder') { yawR = bodyYaw - 0.1; pitR = lerp(-0.25, 0.25, sprint); rollR = 0; }
    pitR += rel * (W.hold === 'pistol' ? 0.75 : 0.4); rollR += rel * 0.5;   // reloading at the hip: bring it up to look into the mag well
    basis(yawR, pitR, rollR, qb);
    const fr = tmp2.set(Math.sin(bodyYaw), 0, Math.cos(bodyYaw)), rr = pB.set(-Math.cos(bodyYaw), 0, Math.sin(bodyYaw));
    const chest = B.Spine2.getWorldPosition(new THREE.Vector3());
    const rPos = chest.addScaledVector(fr, W.hold === 'pistol' ? 0.3 : 0.24).addScaledVector(rr, W.hold === 'pistol' ? 0.02 : W.hold === 'shoulder' ? 0.12 : 0.1 - sprint * 0.08).add(new THREE.Vector3(0, W.hold === 'pistol' ? -0.3 : W.hold === 'shoulder' ? -0.1 : -0.12 - sprint * 0.05, 0));
    if (W.hold === 'shoulder') rPos.copy(sh).addScaledVector(fr, 0.16).add(new THREE.Vector3(0, -0.11 - sprint * 0.08, 0));
    rPos.addScaledVector(fr, -rel * 0.05).y += rel * 0.12;
    // switching: the new gun comes up from low
    const up = 1 - clamp(this.switchT / 0.45, 0, 1);
    const k = aimed * smooth(0, 1, up) * (throwing ? 0 : 1);
    g.position.lerpVectors(rPos, aPos, k);
    if (throwing) g.position.y -= 0.06;
    g.quaternion.slerpQuaternions(qb, qa, k);
    g.updateMatrixWorld(true);
    // moving parts: magazine, pump, bolt, rocket
    const d = g.userData;
    let magInHand = false;
    if (d.magMesh && relK >= 0 && !W.shellReload) {
      // empty: the old one fell out, the new one comes from the pouch; tactical: the old one rides the hand to the pouch and the new one back
      if (relK > 0.18 && relK < 0.62) { const inH = this.relEmpty ? relK > 0.36 : true; d.magMesh.visible = inH; magInHand = inH; } else d.magMesh.visible = true;
      if (!magInHand) d.magMesh.position.copy(d.magHome);
    } else if (d.magMesh) { d.magMesh.visible = true; d.magMesh.position.copy(d.magHome); }
    const pumpK = this.cycleT >= 0 && W.pump ? pumpTravel(this.cycleT - (this.pumpOff || 0)) : 0;
    if (d.pumpMesh) { const back = pumpK * 0.09; d.pumpMesh.position.z = d.pumpZ - back; d.pumpParts.forEach((p, i) => p.position.z = 0.28 + i * 0.02 - back); }
    const boltK = this.cycleT >= 0 && W.bolt ? boltTravel(this.cycleT) : 0, boltLift = this.cycleT >= 0 && W.bolt ? boltLiftK(this.cycleT) : 0;
    if (d.boltMesh) { d.boltMesh.position.z = -0.02 - boltK * 0.08; d.boltMesh.rotation.z = -boltLift * 1.1; }
    if (d.slideMesh) {   // the slide cycles back and forward on each shot, and locks back on an empty magazine until the new one is in
      const sk = this.slideT >= 0 ? Math.sin(Math.min(1, this.slideT / 0.09) * Math.PI) : 0;
      const am = this.ammo.pistol, lock = am && am.mag === 0 && !(relK > 0.84) ? 1 : 0;
      d.slideMesh.position.z = d.slideZ - 0.035 * Math.max(sk, lock);
    }
    if (d.rocketMesh) d.rocketMesh.visible = this.ammo[this.cur].mag > 0 || (relK > 0.62);
    if (d.strA) this.stringPose(d, W, relK);   // [content] the crossbow's string: cocked, or forward after a shot
    if (d.breakMesh) d.breakMesh.rotation.x = relK >= 0 ? smooth(0.06, 0.22, relK) * (1 - smooth(0.8, 0.94, relK)) * 0.8 : 0;   // [content] the flare gun tips open to load
    // ---- hands ----
    const T = this.targets || (this.targets = { R: { p: new THREE.Vector3(), f: new THREE.Vector3(), s: new THREE.Vector3(), trigger: true, blend: true }, L: { p: new THREE.Vector3(), f: new THREE.Vector3(), s: new THREE.Vector3(), blend: true } });
    // right hand on the pistol grip (or on the bolt while cycling a bolt-action)
    toW(g, new THREE.Vector3(0, -0.005, 0), T.R.p);
    dirW(g, 0, -0.45, 0.85, T.R.f); dirW(g, 0, 0.9, 0.3, T.R.s);
    if (W.bolt && this.cycleT >= 0) {
      // the hand goes to the knob, lifts it, draws it back, drives it home, then back to the grip
      const bp = toW(g, new THREE.Vector3(-0.075, 0.05 + boltLift * 0.015, -0.02 - boltK * 0.08), new THREE.Vector3());
      T.R.p.lerp(bp, smooth(0.0, 0.14, this.cycleT) * (1 - smooth(0.52, 0.75, this.cycleT)));
    }
    // left hand: fore grip, or busy reloading
    const L = T.L;
    if (W.hold === 'pistol') { toW(g, d.grips.L, L.p); dirW(g, -0.6, -0.3, 0.6, L.f); dirW(g, 0, 0.7, 0.5, L.s); }
    else if (d.frontGrip) { toW(g, d.grips.L, L.p); dirW(g, 0, -0.4, 0.8, L.f); dirW(g, 0, 0.95, 0.2, L.s); }
    else { toW(g, d.grips.L, L.p); dirW(g, -0.75, 0.35, 0.35, L.f); dirW(g, 0, -0.2, 0.9, L.s); }
    if (relK >= 0) this.reloadHand(relK, L, g, W, B);
    // [design] first person the gun sits closer to the eye than to the shoulders: where the fore-end is out of the left
    // arm's reach, the hand slides back along the gun to the nearest place it can hold (under the receiver)
    else { const fw = fpWeight(sol); if (fw > 0.01) { const ls = B.LeftArm.getWorldPosition(pE), reachL = (this._armL || (this._armL = B.LeftArm.getWorldPosition(pC).distanceTo(B.LeftForeArm.getWorldPosition(pD)) + B.LeftForeArm.getWorldPosition(pC).distanceTo(B.LeftHand.getWorldPosition(pD)))) * 0.98;
      if (L.p.distanceTo(ls) > reachL) { let k = 0; for (; k <= 10; k++) { pD.lerpVectors(L.p, T.R.p, k / 10 * 0.8); if (pD.distanceTo(ls) <= reachL) break; } L.p.lerp(pD, fw); } } }
    if (W.pump && this.cycleT >= 0) L.p.addScaledVector(dirW(g, 0, 0, 1, tmp3), -pumpK * 0.09);
    if (magInHand && d.magMesh) {   // the fresh magazine travels in the left hand
      const local = g.worldToLocal(L.p.clone().addScaledVector(L.f, 0.03));
      d.magMesh.position.copy(local);
    }
    // a shotgun shell: in the fingers on its way from the pouch to the loading port
    const shellOn = W.shellReload && this.reloadT > 0.2 && ((this.reloadT - 0.2) % W.reload) / W.reload > 0.45 && this.sol.visible;
    if (shellOn || this.shellMesh) {
      const sm = this.shellMesh || (this.shellMesh = makeShell(this.scene));
      sm.visible = shellOn;
      if (shellOn) { sm.position.copy(L.p).addScaledVector(L.f, 0.035); sm.quaternion.copy(g.quaternion); }
    }
    const wR = throwing ? 0 : 1, wL = 1;
    sol.reach(1, T.R, wR * (1 - sol.upW * (throwing ? 1 : 0.6)));
    if (!this.busy[-1]) sol.reach(-1, T.L, wL * (throwing ? 0.9 : 1 - sol.upW * 0.6));
  }
  // [content] the compound bow: upright in the left hand at arm's length (lowered at your side when relaxed), the right
  // hand on the string — drawn back to the corner of the mouth as you hold the trigger; a reload fetches an arrow from the
  // quiver on your hip and nocks it
  poseBow(dt, st, sol, B, W, g) {
    const d = g.userData, a = this.ammo[this.cur];
    const relK = this.reloadT >= 0 ? this.reloadT / this.reloadDur : -1;
    const drawK = smooth(0, 0.25, this.drawT || 0);
    const aimed = Math.max(sol.combatW, drawK);
    const lsh = B.LeftArm.getWorldPosition(pB), sh = B.RightArm.getWorldPosition(pA);
    const recoil = this.recoil;
    basis(sol.aimYaw + this.kickYaw, sol.aimPitch + recoil * 0.8, -0.14, qa);
    const aPos = tmp.copy(lsh).addScaledVector(F, 0.6 - recoil * 0.3).addScaledVector(U, -0.025).addScaledVector(R, 0.07);
    const bodyYaw = sol.yaw + sol.twist, fr = tmp2.set(Math.sin(bodyYaw), 0, Math.cos(bodyYaw)), lf = new THREE.Vector3(Math.cos(bodyYaw), 0, -Math.sin(bodyYaw));
    basis(bodyYaw + 0.12, -1.1 + this.sprintW * 0.25, 0.25, qb);
    const rPos = lsh.clone().addScaledVector(fr, 0.16 + this.sprintW * 0.05).addScaledVector(lf, 0.06); rPos.y -= 0.5;
    const up = 1 - clamp(this.switchT / 0.45, 0, 1), k = aimed * smooth(0, 1, up) * (this.throwT >= 0 ? 0 : 1);
    g.position.lerpVectors(rPos, aPos, k); g.quaternion.slerpQuaternions(qb, qa, k); g.updateMatrixWorld(true);
    const nz = this.stringPose(d, W, relK);
    const T = this.bowT || (this.bowT = { R: { p: new THREE.Vector3(), f: new THREE.Vector3(), s: new THREE.Vector3(), blend: true }, L: { p: new THREE.Vector3(), f: new THREE.Vector3(), s: new THREE.Vector3(), blend: true } });
    toW(g, d.grips.L, T.L.p); dirW(g, -0.8, -0.15, 0.55, T.L.f); dirW(g, 0, 1, 0.05, T.L.s);
    // the right hand: on the string (aimed), off to the quiver and back (reloading), free (relaxed)
    toW(g, new THREE.Vector3(0.012, d.bowStr.y - 0.012, nz - 0.02), T.R.p); dirW(g, 0.3, -0.1, 1, T.R.f); dirW(g, 0, 1, 0, T.R.s);
    let wR = k;
    if (relK >= 0) {
      const yaw = bodyYaw, quiver = B.Hips.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(-Math.cos(yaw) * 0.22 - Math.sin(yaw) * 0.05, 0.12, Math.sin(yaw) * 0.22 - Math.cos(yaw) * 0.05));
      const nock = T.R.p.clone();
      T.R.p.copy(relK < 0.3 ? sh.clone().lerp(quiver, smooth(0, 0.3, relK)) : relK < 0.45 ? quiver : quiver.lerp(nock, smooth(0.45, 0.75, relK)));
      if (relK > 0.3 && relK < 0.62 && d.arrowMesh) { d.arrowMesh.visible = true; const loc = g.worldToLocal(T.R.p.clone()); d.arrowMesh.position.set(loc.x, loc.y, loc.z - 0.02); }
      wR = Math.max(wR, smooth(0, 0.15, relK) * (1 - smooth(0.9, 1, relK)));
    }
    if (wR > 0.01) sol.reach(1, T.R, wR * (1 - sol.upW * 0.6));
    if (!this.busy[-1]) sol.reach(-1, T.L, 1 - sol.upW * 0.6);
    if (sol.curlFingers) { sol.curlFingers(-1, 1, 1); if (wR > 0.3) sol.curlFingers(1, 0.75, 1); }
  }
  reloadHand(k, L, g, W, B) {
    const d = g.userData;
    const pouch = B.Spine2.getWorldPosition(new THREE.Vector3());
    const yaw = this.sol.yaw + this.sol.twist;
    pouch.add(new THREE.Vector3(Math.sin(yaw) * 0.2, -0.2, Math.cos(yaw) * 0.2));
    const magP = d.magLocal ? toW(g, d.magLocal, new THREE.Vector3()) : L.p.clone();
    const grip = L.p.clone();
    let p;
    if (W.shellReload) {   // shells: pouch → loading port, over and over
      const per = W.reload, t = ((this.reloadT - 0.2) % per) / per;
      const port = toW(g, d.portLocal, new THREE.Vector3());
      p = this.reloadT < 0.2 ? grip.lerp(port, this.reloadT / 0.2) : t < 0.5 ? port.clone().lerp(pouch, smooth(0, 0.5, t)) : pouch.clone().lerp(port, smooth(0.5, 1, t));
    } else if (W.arrow && d.bowStr) {   // [content] crossbow: pull the string back to the latch, a bolt from the hip quiver, onto the rail
      const S = d.bowStr, str = toW(g, new THREE.Vector3(0.05, S.y, lerp(S.rest, S.full, smooth(0.12, 0.4, k))), new THREE.Vector3()), rail = toW(g, new THREE.Vector3(0.02, S.y + 0.02, 0.3), new THREE.Vector3());
      p = k < 0.12 ? grip.clone().lerp(str, smooth(0, 0.12, k)) : k < 0.4 ? str : k < 0.52 ? str.clone().lerp(pouch, smooth(0.4, 0.52, k)) : k < 0.62 ? pouch.clone() : k < 0.74 ? pouch.clone().lerp(rail, smooth(0.62, 0.74, k)) : k < 0.86 ? rail : rail.clone().lerp(grip, smooth(0.86, 1, k));
    } else if (W.id === 'rpg') {   // a rocket from the pack, into the muzzle
      const back = B.Spine2.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(-Math.sin(yaw) * 0.25, 0.1, -Math.cos(yaw) * 0.25));
      const mz = toW(g, d.muzzle, new THREE.Vector3());
      p = k < 0.15 ? grip.clone().lerp(back, smooth(0, 0.15, k)) : k < 0.45 ? back.clone() : k < 0.65 ? back.clone().lerp(mz, smooth(0.45, 0.65, k)) : k < 0.8 ? mz : mz.clone().lerp(grip, smooth(0.8, 1, k));
    } else {
      const charge = d.chargeLocal && this.relEmpty ? toW(g, d.chargeLocal, new THREE.Vector3()) : grip;
      const keys = [[0, grip], [0.12, magP], [0.22, magP], [0.36, pouch], [0.46, pouch], [0.58, magP], [0.66, magP], [0.78, charge], [0.86, charge], [0.97, grip]];
      let i = 0; while (i < keys.length - 2 && keys[i + 1][0] <= k) i++;
      const a = keys[i], b = keys[i + 1];
      p = a[1].clone().lerp(b[1], smooth(a[0], b[0], k));
    }
    L.p.copy(p);
  }
  // a spent case out of the ejection port, to the right and up
  eject(kind) {
    const g = this.gun; if (!g || !C.fx || !this.sol.visible) return;
    const ep = toW(g, g.userData.eject, new THREE.Vector3()), rd = dirW(g, -1, 0.5, -0.15, new THREE.Vector3());
    C.fx.shell(ep, rd, kind);
  }
  // reloading: the empty magazine drops out of the well and clatters on the ground
  dropMag() {
    const g = this.gun, d = g && g.userData; if (!d || !d.magMesh || !this.sol.visible || this.W.shellReload) return;
    g.updateMatrixWorld(true);
    const m = d.magMesh.clone(true); d.magMesh.getWorldPosition(m.position); d.magMesh.getWorldQuaternion(m.quaternion);
    this.scene.add(m);
    const yaw = this.sol.yaw;
    this.drops.push({ m, v: new THREE.Vector3(Math.sin(yaw) * 0.3, -0.4, Math.cos(yaw) * 0.3), w: new THREE.Vector3((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 5), t: 0, rest: false });
    if (this.drops.length > 6) { const o = this.drops.shift(); this.scene.remove(o.m); }
  }
  updateDrops(dt) {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const D = this.drops[i]; D.t += dt;
      if (!D.rest) {
        D.v.y -= 9.8 * dt; D.m.position.addScaledVector(D.v, dt);
        D.m.rotation.x += D.w.x * dt; D.m.rotation.y += D.w.y * dt; D.m.rotation.z += D.w.z * dt;
        const gy = (C.world && C.world.groundY ? C.world.groundY(D.m.position.x, D.m.position.z) : 0) + 0.015;
        if (D.m.position.y < gy) {
          D.m.position.y = gy; D.v.y *= -0.25; D.v.x *= 0.4; D.v.z *= 0.4; D.w.multiplyScalar(0.3);
          if (!D.hit) { D.hit = true; C.SND && C.SND.mech('bounce', D.m.position.clone()); }
          if (Math.abs(D.v.y) < 0.5) { D.rest = true; D.m.rotation.set(Math.PI / 2, Math.random() * 6.28, 0); }
        }
      }
      if (D.t > 40) { this.scene.remove(D.m); this.drops.splice(i, 1); }
    }
  }
  // throw the gun down (when its owner dies)
  drop() {
    const g = this.gun; if (!g || this.dropped) return null;
    this.dropped = true;
    return g;
  }
  pickUp() { this.dropped = false; this.show(); }
}
