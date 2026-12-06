// Zombie_Apocalypse — [life] THE WARDROBE: shoes and clothes as real things.
//
// SHOES. Inside a house, at the front door (the shoe rack beside it), USE: "Take off your shoes". You kneel, pull
// each one off by the heel and put the pair on the rack (on the floor where a house has no rack). From then on you
// pad about in socks: your steps are soft and quiet (the dead hear them over a much shorter distance), but broken
// glass and nails cut your feet (you bleed), gravel outside slows you and your feet hurt. The pair stays where you
// left it: USE on it puts them back on, or picks them up — carried in your hand (look down at your feet, USE: put
// them on, into the pack, or set them down anywhere) or in the backpack (the CLOTHES pocket: Put them on).
// Work boots (closets, garages) are shoes too, but nothing gets through them.
// CLOTHES. Closets and dressers have a dark hoodie, a raincoat, a warm winter coat, a wool hat and work boots.
// Wear them from the pack (CLOTHES pocket). Each one does something:
//   dark hoodie   at night the dead see you from much closer          raincoat   you stay dry in the rain
//   winter coat   the snow's cold barely gets to you                   wool hat   a little warmer
//   work boots    glass and nails can't hurt you (a bit louder)
// Your clothes get wet in the rain (darker, glossy; soaked through in ~20 s without the raincoat), muddy on mud
// and wet ground, bloody when you're hurt or fighting up close. Rain slowly washes the blood out; changing your
// top puts on a clean one. All of it is kept in the run save (where your shoes are, too), and online everybody
// sees your feet (socks or shoes), your outfit and its state, the shoes in your hand and the pair on the rack.
//
// The pieces: js/act/wardrobe.js registers the USE spots and calls attach(A). main.js: snap()/restore() in the run
// save, bagHtml() in the bag, useItem() for the pack's buttons, stepOpt() for the footsteps. events.js reads
// C.coldK (the snow's cold), zombies.js C.pSight (how far they see you).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ITEMS, LOOT_KINDS } from './loot.js';
import { icon, ICON_P, ITEM_ICON } from './icons.js';
import { SHOES as SHOE_HEX } from './looks.js';
import { C } from './state.js';
import * as MP from './mp.js';
import { PROFILE } from './mobile.js';

let A = null;                       // act/core.js's API (attach)
const LOW = !!PROFILE || !!C.mobile;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ZA = () => window.ZA || {};
const NET = () => MP.NETMOD;
const online = () => { try { return MP.on(); } catch { return false; } };
const myId = () => { try { return NET().localId; } catch { return 0; } };
const snd = (name, pos, opt) => { try { return A.sound(name, pos, opt); } catch { return { stop() { } }; } };
const pick = a => a[Math.floor(Math.random() * a.length)];
const hexV = hex => new THREE.Vector3((hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255);

// ================================================================ the things (added to loot.js's tables at start-up)
const NEW_ITEMS = {
  shoes: { name: 'Your shoes', icon: '👟', cat: 'wear', use: 'Put them on' },
  boots: { name: 'Work boots', icon: '🥾', cat: 'wear', use: 'Put them on' },
  hoodie: { name: 'Dark hoodie', icon: '🧥', cat: 'wear', use: 'Wear it' },
  raincoat: { name: 'Raincoat', icon: '🧥', cat: 'wear', use: 'Wear it' },
  coat: { name: 'Winter coat', icon: '🧥', cat: 'wear', use: 'Wear it' },
  beanie: { name: 'Wool hat', icon: '🧢', cat: 'wear', use: 'Wear it' },
};
for (const id in NEW_ITEMS) if (!ITEMS[id]) ITEMS[id] = NEW_ITEMS[id];
const LOOT_ADD = [
  ['closet', 'hoodie', 1.8, 1, 1], ['closet', 'raincoat', 1.4, 1, 1], ['closet', 'coat', 1.4, 1, 1], ['closet', 'beanie', 1, 1, 1], ['closet', 'boots', 1.3, 1, 1],
  ['dresser', 'hoodie', 1.6, 1, 1], ['dresser', 'beanie', 1.6, 1, 1], ['dresser', 'raincoat', 0.6, 1, 1],
  ['garage', 'boots', 1.4, 1, 1], ['shed', 'boots', 1, 1, 1], ['shed', 'raincoat', 0.8, 1, 1], ['attic', 'coat', 0.8, 1, 1], ['atticBox', 'beanie', 0.8, 1, 1],
];
for (const [k, id, w, a, b] of LOOT_ADD) { const T = LOOT_KINDS[k]; if (T && T.items && !T.items.some(x => x[0] === id)) T.items.push([id, w, a, b]); }
// line icons (24×24, current colour) for the bag
Object.assign(ICON_P, {
  shoe: '<path d="M2.5 16.5V9.5l3.5-1 2.5 3 5-1 4.5 2.5c2 .5 3.5 1.6 3.5 3.5H2.5z"/><path d="M2.5 19h19M10 11.8l1 1.8M12.5 11.2l1 1.8"/>',
  boot: '<path d="M6 3h6v8.5l6 2.5c1.8.7 3 1.8 3 3.5H6z"/><path d="M6 19.5h15M12 8h-3M12 11h-3"/>',
  hoodie: '<path d="M9 3.5c0 2 1.3 3 3 3s3-1 3-3"/><path d="M8 4L4 7l-1 6 2.5.5V21h13v-7.5L21 13l-1-6-4-3"/><path d="M10 13.5h4M11 6.5v3M13 6.5v3"/>',
  coatW: '<path d="M8 3.5h8l4.5 3.5-1.5 7-2-.5V21H7v-7.5l-2 .5L3.5 7z"/><path d="M12 6v15M9 3.5c0 2 1.3 3 3 3s3-1 3-3M10 10h.01M10 14h.01"/>',
  raincoat: '<path d="M12 2.5c-2.5 0-4 1.6-4 4L4 9l-1 5 2.5.5V21h13v-6.5L21 14l-1-5-4-2.5c0-2.4-1.5-4-4-4z"/><path d="M12 9.5V21"/>',
  beanie: '<path d="M4.5 15.5c0-5 3.3-9 7.5-9s7.5 4 7.5 9"/><path d="M3.5 15.5h17v3.5h-17zM12 6.5V4.5"/><circle cx="12" cy="3.5" r="1"/>',
});
Object.assign(ITEM_ICON, { shoes: 'shoe', boots: 'boot', hoodie: 'hoodie', raincoat: 'raincoat', coat: 'coatW', beanie: 'beanie' });

const TOPS = {
  hoodie: { name: 'Dark hoodie', col: 0x232427, hood: 'down', rough: 0.95, does: 'harder to spot at night' },
  raincoat: { name: 'Raincoat', col: 0xd6ae1c, hood: 'rain', rough: 0.35, does: 'keeps you dry in the rain' },
  coat: { name: 'Winter coat', col: 0x283244, collar: true, rough: 0.9, does: 'keeps the snow\'s cold out' },
};
const HATS = { beanie: { name: 'Wool hat', col: 0x7a2c26, does: 'a little warmer' } };
const BOOT_HEX = 0x6b4a2c, SOCK_HEX = 0xa9a59c, MUD_V = hexV(0x4a3826), BLOOD_V = hexV(0x4c0c0a), FUR_HEX = 0xd4c8ae;

// ================================================================ the state (yours; others' come over the net)
const blank = () => ({ feet: 'shoes', kind: 'shoes', at: null, hand: false, top: null, hat: null, wet: 0, mud: 0, blood: 0, sock: 0 });
let ST = blank();
let pendingSave = null, runRef = null, worldRef = null;
let busy = false;           // a sequence is running (taking them off, putting them on ...)
let intent = null;          // what ward.self's use() should do next (the pack's buttons go through it)
const said = {};

// ================================================================ shoe models
// One shoe, built round its sole: origin under the middle of the sole, toe toward +z. Base size W0 × H0 × L0 (m);
// each body scales it to its own feet (bind-pose measured), so the pair on the rack is the size of your feet.
const W0 = 0.1, H0 = 0.105, L0 = 0.28;
function colorize(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
function prep(g) { const o = g.index ? g : g; if (o.attributes.uv) o.deleteAttribute('uv'); if (o.attributes.uv1) o.deleteAttribute('uv1'); return o; }
// the profile of a shoe's top along its length (z): high at the heel collar, low over the toes
function shapeUpper(g, heelH, toeH, collarZ) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i); const z = p.getZ(i), u = (z + L0 / 2) / L0;   // 0 heel .. 1 toe
    const top = lerp(heelH, toeH, smooth(0.35, 0.95, u)) * (1 - 0.25 * smooth(0.93, 1.02, u));
    if (y > 0) y = 0.02 + (y / 0.06) * (top - 0.02) * 1;   // (the box's top half)
    else y = Math.max(0.018, 0.02 + y * 0.3);
    x *= lerp(0.84, 1, smooth(0, 0.35, u)) * lerp(1, 0.86, smooth(0.8, 1, u));   // narrow heel, rounded toe
    p.setX(i, x); p.setY(i, y);
  }
  g.computeVertexNormals(); return g;
}
const SHOE_GEO = new Map();
function shoeGeo(style, hex) {
  const key = style + ':' + hex; if (SHOE_GEO.has(key)) return SHOE_GEO.get(key);
  const parts = [], seg = LOW ? 1 : 2, boot = style === 'boot', slip = style === 'slipper';
  // the sole: a rounded slab, narrow at the heel, a tread colour
  const sole = new RoundedBoxGeometry(W0 * 1.06, 0.03, L0, seg, 0.012); sole.translate(0, 0.015, 0);
  { const p = sole.attributes.position; for (let i = 0; i < p.count; i++) { const u = (p.getZ(i) + L0 / 2) / L0; p.setX(i, p.getX(i) * lerp(0.84, 1, smooth(0, 0.35, u)) * lerp(1, 0.84, smooth(0.82, 1, u))); } sole.computeVertexNormals(); }
  parts.push(colorize(prep(sole), boot ? 0x2a2420 : slip ? 0x8a8478 : 0xe9e5da));
  // the upper
  const up = shapeUpper(new RoundedBoxGeometry(W0, 0.12, L0 * 0.97, seg + 1, 0.03), boot ? 0.12 : slip ? 0.06 : 0.095, boot ? 0.07 : slip ? 0.045 : 0.05, -0.06);
  parts.push(colorize(prep(up), hex));
  if (boot) {   // the shaft round the ankle, a padded collar
    const sh = new THREE.CylinderGeometry(W0 * 0.46, W0 * 0.5, 0.09, LOW ? 8 : 12, 1); sh.scale(1, 1, 1.25); sh.translate(0, 0.155, -0.075);
    parts.push(colorize(prep(sh), hex));
    const cl = new THREE.TorusGeometry(W0 * 0.45, 0.011, 5, LOW ? 10 : 14); cl.rotateX(Math.PI / 2); cl.scale(1, 1, 1.25); cl.translate(0, 0.2, -0.075);
    parts.push(colorize(prep(cl), 0x3a2a1a));
  }
  // the opening at the heel (dark inside), the tongue and the laces
  const op = new THREE.CylinderGeometry(W0 * 0.34, W0 * 0.34, 0.006, LOW ? 8 : 12); op.scale(1, 1, 1.45); op.translate(0, boot ? 0.2 : slip ? 0.062 : 0.097, boot ? -0.075 : -0.07);
  parts.push(colorize(prep(op), 0x141210));
  if (!slip) for (let k = 0; k < 4; k++) {
    const u = 0.42 + k * 0.1, z = -L0 / 2 + u * L0, top = lerp(boot ? 0.12 : 0.095, boot ? 0.07 : 0.05, smooth(0.35, 0.95, u));
    const l = new THREE.BoxGeometry(W0 * 0.5, 0.006, 0.012); l.rotateX(-0.35); l.translate(0, top + 0.002, z);
    parts.push(colorize(prep(l), boot ? 0x2a1e14 : 0xf2efe6));
  }
  const g = mergeGeometries(parts.map(x => x.index ? x.toNonIndexed() : x)); g.computeBoundingSphere();
  SHOE_GEO.set(key, g); return g;
}
let shoeMat = null;
const shoeM = () => shoeMat || (shoeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 }));
function shoeMesh(style, hex) {
  const m = new THREE.Mesh(shoeGeo(style, hex), shoeM()); m.castShadow = !LOW; m.receiveShadow = true; m.name = 'WardShoe';
  return m;
}
// the pair: two meshes (left mirrored), a Group for when they're set down together
function makePair(style, hex, sc) {
  const g = new THREE.Group(); g.name = 'WardPair';
  const R = shoeMesh(style, hex), L = shoeMesh(style, hex);
  R.scale.copy(sc); L.scale.copy(sc); L.scale.x *= -1;
  g.add(R, L); g.userData.R = R; g.userData.L = L;
  g.userData.noGlow = R.userData.noGlow = L.userData.noGlow = true;   /* [integ] never the aim glow (act/core.js): the material clone on the shoes crashed WebKit */
  return g;
}

// ================================================================ the shoe rack (every family house: by the front door)
// a slatted two-tier wooden rack against the wall to the right of the front door, a couple of pairs on it
const isHome = H => H && !H.store && H.hw === 6 && H.hd === 5 && H.rooms && H.rooms.length > 0;
const HL = (H, lx, lz) => { const c = Math.cos(H.yaw), s = Math.sin(H.yaw), f = H.flip || 1; return [H.x + (lx * f) * c + lz * s, H.z - (lx * f) * s + lz * c]; };
const RACK = { lx: -2.3, lz: 4.72, hx: 0.24, hz: 0.13, top: 0.36, low: 0.1 }, FLOOR = 0.03;   // (a house's floor is 3 cm up)
function frontDoor(W, H) {
  const [fx, fz] = HL(H, -3, 5);
  let best = null, bd = 0.8; for (const D of W.doors || []) { const d = Math.hypot(D.x - fx, D.z - fz); if (d < bd) { bd = d; best = D; } }
  return best;
}
function hrand(seed) { let a = seed >>> 0 || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function buildRacks(K) {
  const W = K.W; if (!W || !W.houses) return;
  const T = K.THREE || THREE;
  const wood = K.MAT.darkWood || K.MAT.walnut || K.MAT.plank;
  const slat = new THREE.BoxGeometry(1, 1, 1);
  const pairs = [['sneaker', 0x2c3e64], ['sneaker', 0xe6e4de], ['boot', 0x6b4a2c], ['sneaker', 0x8a2a24], ['slipper', 0x6e6e6e], ['sneaker', 0x1a1a1a]];
  let n = 0;
  for (const H of W.houses) {
    if (!isHome(H) || !frontDoor(W, H)) continue;
    const r = hrand(H.id * 7919 + 13), [x, z] = HL(H, RACK.lx, RACK.lz), yaw = H.yaw;
    const c = Math.cos(yaw), s = Math.sin(yaw), at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];   // rack-local (x along the wall, z out from it)
    const box = (lx, y, lz, sx, sy, sz) => { const [bx, bz] = at(lx, lz); K.inst(slat, wood, K.mat4(bx, y, bz, yaw, sx, sy, sz), false); };
    for (const lx of [-RACK.hx + 0.02, RACK.hx - 0.02]) for (const lz of [-RACK.hz + 0.02, RACK.hz - 0.02]) box(lx, FLOOR + RACK.top / 2, lz, 0.03, RACK.top, 0.03);   // legs
    for (const y of [RACK.low, RACK.top - 0.012]) for (const lz of [-0.08, 0, 0.08]) box(0, FLOOR + y, lz, RACK.hx * 2, 0.016, 0.06);   // slatted shelves
    // a pair or two on the bottom shelf (the top one is left for you), toes to the wall
    const np = 1 + Math.floor(r() * 2.2);
    for (let k = 0; k < np; k++) {
      const [st, hex] = pairs[Math.floor(r() * pairs.length)], lx0 = -0.12 + k * 0.22;
      for (const o of [-0.05, 0.05]) { const [sx, sz] = at(lx0 + o, 0.01); K.inst(shoeGeo(st, hex), shoeM(), K.mat4(sx, FLOOR + RACK.low + 0.008, sz, yaw + (r() - 0.5) * 0.12, 0.92, 0.92, 0.92), false); }
    }
    K.solid(x, z, RACK.hx, RACK.hz, yaw, FLOOR + RACK.top + 0.02, 'wood', 0, { vault: true });
    n++;
  }
  W.wdRacks = n;
}

// ================================================================ a body: measuring its feet and head (bind pose), dressing it
const VIS = new WeakMap();    // soldier → { lookU, base, fit, ... }
const GEO0 = new WeakMap();   // footwear mesh → its own geometry
const SOCKG = new WeakMap();  // footwear geometry → the sock version
const mBind = new THREE.Matrix4(), vB = V();
function bindPos(sk, bone, out = V()) { const i = sk.bones.indexOf(bone); if (i < 0) return null; mBind.copy(sk.boneInverses[i]).invert(); return out.setFromMatrixPosition(mBind); }
function sockGeo(g0, bm) {
  if (SOCKG.has(g0)) return SOCKG.get(g0);
  const g = g0.clone(), p = g.attributes.position, inv = bm.clone().invert();
  // per foot (bind world x sign): the middle and the toe
  const side = { 1: { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 }, '-1': { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 } };
  for (let i = 0; i < p.count; i++) { vB.fromBufferAttribute(p, i).applyMatrix4(bm); const S = side[vB.x >= 0 ? 1 : -1]; S.x0 = Math.min(S.x0, vB.x); S.x1 = Math.max(S.x1, vB.x); S.z0 = Math.min(S.z0, vB.z); S.z1 = Math.max(S.z1, vB.z); }
  for (let i = 0; i < p.count; i++) {
    vB.fromBufferAttribute(p, i).applyMatrix4(bm); const S = side[vB.x >= 0 ? 1 : -1], cx = (S.x0 + S.x1) / 2, cz = (S.z0 + S.z1) / 2;
    const k = smooth(0.0, 0.11, vB.y), toe = smooth(cz, S.z1, vB.z);
    vB.x = cx + (vB.x - cx) * lerp(0.78, 0.97, k);                                   // a foot, not a trainer: slimmer
    vB.z = cz + (vB.z - cz) * lerp(0.9, 1, k);                                       // and shorter
    if (vB.y < 0.1) vB.y = vB.y * lerp(0.82, 0.62, toe);                             // low over the toes (the sock's top stays under the hem)
    vB.applyMatrix4(inv); p.setXYZ(i, vB.x, vB.y, vB.z);
  }
  g.computeVertexNormals(); SOCKG.set(g0, g); return g;
}
function measure(s) {
  let fw = null, top = null, head = null, any = null;
  s.root.traverse(o => { if (!o.isSkinnedMesh) return; any ||= o; if (/Footwear/.test(o.name)) fw = o; else if (/Outfit_Top/.test(o.name)) top = o; else if (/Wolf3D_Head(?!wear)/.test(o.name)) head = o; });
  const sk = (fw || top || any || {}).skeleton; if (!sk) return null;
  const B = s.B, fit = {}, sc = {};
  for (const sd of ['Left', 'Right']) {
    const foot = B[sd + 'Foot'], toe = B[sd + 'ToeBase']; if (!foot) return null;
    let cx, cz, y0, w, h, l;
    if (fw) {   // the footwear mesh's own box on this side
      const g = GEO0.get(fw) || fw.geometry, p = g.attributes.position, bm = fw.bindMatrix; let x0 = 1e9, x1 = -1e9, ya = 1e9, yb = -1e9, z0 = 1e9, z1 = -1e9;
      for (let i = 0; i < p.count; i++) { vB.fromBufferAttribute(p, i).applyMatrix4(bm); if ((vB.x >= 0) !== (sd === 'Left')) continue; x0 = Math.min(x0, vB.x); x1 = Math.max(x1, vB.x); ya = Math.min(ya, vB.y); yb = Math.max(yb, vB.y); z0 = Math.min(z0, vB.z); z1 = Math.max(z1, vB.z); }
      cx = (x0 + x1) / 2; cz = (z0 + z1) / 2; y0 = ya; w = x1 - x0; h = yb - ya; l = z1 - z0;
    } else {    // Michelle: from her foot and toe bones
      const F = bindPos(sk, foot), T2 = toe ? bindPos(sk, toe) : null; if (!F) return null;
      const tz = T2 ? T2.z : F.z + 0.12; cx = F.x; y0 = 0; l = (tz + 0.075) - (F.z - 0.075); cz = (tz + 0.075 + F.z - 0.075) / 2; w = 0.092; h = Math.max(0.08, F.y + 0.01);
    }
    const S3 = V(w / W0, h / H0, l / L0);
    const i = sk.bones.indexOf(foot); if (i < 0) return null;
    fit[sd] = new THREE.Matrix4().multiplyMatrices(sk.boneInverses[i], new THREE.Matrix4().compose(V(cx, y0, cz), new THREE.Quaternion(), V(sd === 'Left' ? -S3.x : S3.x, S3.y, S3.z)));
    sc[sd] = S3;
  }
  // the head (a hat, a hood) and the neck (a hood down, a collar), in bind space
  const Hd = B.Head && bindPos(sk, B.Head), Nk = B.Neck && bindPos(sk, B.Neck), Sp = (B.Spine2 && bindPos(sk, B.Spine2)) || (B.Spine1 && bindPos(sk, B.Spine1));
  let hb = null;
  if (head && Hd) {
    const p = head.geometry.attributes.position, bm = head.bindMatrix; let x0 = 1e9, x1 = -1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < p.count; i++) { vB.fromBufferAttribute(p, i).applyMatrix4(bm); if (vB.y < Hd.y + 0.02) continue; x0 = Math.min(x0, vB.x); x1 = Math.max(x1, vB.x); y1 = Math.max(y1, vB.y); z0 = Math.min(z0, vB.z); z1 = Math.max(z1, vB.z); }
    if (y1 > Hd.y) hb = { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, top: y1, rx: (x1 - x0) / 2, rz: (z1 - z0) / 2 };
  }
  if (!hb && Hd) hb = { cx: Hd.x, cz: Hd.z + 0.02, top: Hd.y + 0.2, rx: 0.085, rz: 0.1 };
  return { sk, fw, fit, sc, Hd, Nk, Sp, hb };
}
// a rigid piece on a bone, placed in bind space (x, y, z, scale) — follows the body in every pose
function onBone(R, bone, mesh, M) {
  const i = R.sk.bones.indexOf(bone); if (i < 0) return null;
  const L = new THREE.Matrix4().multiplyMatrices(R.sk.boneInverses[i], M);
  L.decompose(mesh.position, mesh.quaternion, mesh.scale); mesh.userData.wdAcc = true;
  bone.add(mesh); return mesh;
}
const ACC_MAT = new Map();
function accMat(hex, rough = 0.9, side = THREE.FrontSide) { const k = hex + ':' + rough + ':' + side; if (!ACC_MAT.has(k)) ACC_MAT.set(k, new THREE.MeshStandardMaterial({ color: hex, roughness: rough, side })); return ACC_MAT.get(k); }
const ACC_GEO = {};
function accGeo(name) {
  if (ACC_GEO[name]) return ACC_GEO[name];
  let g;
  if (name === 'hoodDown') { g = new THREE.TorusGeometry(1, 0.42, LOW ? 6 : 8, LOW ? 12 : 18, Math.PI * 1.15); g.rotateZ(-Math.PI * 0.075); g.rotateX(-Math.PI / 2); g.scale(1, 0.9, 1.1); }   // a bunched roll round the back of the neck
  else if (name === 'hoodUp') { g = new THREE.SphereGeometry(1, LOW ? 14 : 20, LOW ? 9 : 12, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0, Math.PI * 0.66); }   // a shell over the head, open at the face
  else if (name === 'collar') { g = new THREE.TorusGeometry(1, 0.38, LOW ? 6 : 8, LOW ? 14 : 20); g.rotateX(Math.PI / 2); }   // a fur ring at the neck
  else if (name === 'beanie') { const a = new THREE.SphereGeometry(1, LOW ? 14 : 20, LOW ? 7 : 10, 0, Math.PI * 2, 0, Math.PI * 0.5); a.scale(1, 0.9, 1); const b = new THREE.CylinderGeometry(1.04, 1.06, 0.34, LOW ? 14 : 20, 1, true); b.translate(0, 0.04, 0); g = mergeGeometries([a.toNonIndexed(), b.toNonIndexed()].map(x => { x.deleteAttribute('uv'); return x; })); g.computeVertexNormals(); }   // a knit dome and a folded cuff
  return (ACC_GEO[name] = g);
}
function clearAcc(R) { for (const k of ['hood', 'collar', 'hat']) if (R.acc[k]) { R.acc[k].removeFromParent(); R.acc[k] = null; } R.accSig = ''; }
function dressAcc(s, R, look, local) {
  const raining = (A && A.world && A.world.rain || 0) > 0.15;
  const T = look.top && TOPS[look.top], sig = [look.top || '', look.hat || '', T && T.hood === 'rain' && raining ? 'up' : ''].join('|');
  if (sig === R.accSig) return;
  clearAcc(R); R.accSig = sig;
  const B = s.B, hb = R.m.hb, Nk = R.m.Nk, Sp = R.m.Sp, Hd = R.m.Hd;
  const M = (x, y, z, sx, sy, sz, rx = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), V(sx, sy, sz));
  if (T && T.hood && Nk && Sp) {
    const up = T.hood === 'rain' && raining && hb && Hd;
    const mesh = new THREE.Mesh(accGeo(up ? 'hoodUp' : 'hoodDown'), accMat(T.col, T.rough, up ? THREE.DoubleSide : THREE.FrontSide));
    mesh.castShadow = !LOW; mesh.name = 'WardHood';
    if (up) R.acc.hood = onBone(R.m, B.Head, mesh, M(hb.cx, hb.top - hb.rx * 1.3, hb.cz - 0.012, hb.rx * 1.34, hb.rx * 1.5, hb.rz * 1.3, -0.12));
    else R.acc.hood = onBone(R.m, B.Spine2 || B.Spine1, mesh, M(Nk.x, Nk.y - 0.035, Nk.z - 0.03, 0.085, 0.07, 0.085, 0.25));
  }
  if (T && T.collar && Nk && Sp) {
    const mesh = new THREE.Mesh(accGeo('collar'), accMat(FUR_HEX, 1)); mesh.castShadow = !LOW; mesh.name = 'WardCollar';
    R.acc.collar = onBone(R.m, B.Spine2 || B.Spine1, mesh, M(Nk.x, Nk.y - 0.05, Nk.z + 0.01, 0.092, 0.08, 0.086, 0.18));
  }
  const Hh = look.hat && HATS[look.hat];
  if (Hh && hb && !(T && T.hood === 'rain' && raining)) {
    const mesh = new THREE.Mesh(accGeo('beanie'), accMat(Hh.col, 1)); mesh.castShadow = !LOW; mesh.name = 'WardHat';
    R.acc.hat = onBone(R.m, B.Head, mesh, M(hb.cx, hb.top - hb.rx * 0.72, hb.cz - 0.01, hb.rx * 1.1, hb.rx * 0.95, hb.rz * 1.06, -0.1));
  }
  // the look's own cap / cowboy hat comes off under a hat or a raised hood
  const off = !!(R.acc.hat || (R.acc.hood && R.acc.hood.name === 'WardHood' && T && T.hood === 'rain' && raining));
  s.root.traverse(o => { if (o.isMesh && /LookHeadwear/.test(o.name)) { if (off && o.visible) { o.visible = false; o.userData.lkOff = true; o.userData.wdHid = true; } else if (!off && o.userData.wdHid) { o.userData.wdHid = false; o.userData.lkOff = false; o.visible = true; } } });
  if (local) R.fp = null;   // (first person: re-checked next frame)
}
function visOf(s) {
  let R = VIS.get(s);
  if (R && R.lookU === s.lookU && R.root === s.root) return R;
  if (R) { clearAcc(R); restoreFeet(s, R, false); }   // (a new look brought its own shoe material)
  const m = measure(s); if (!m) return null;
  R = { lookU: s.lookU, root: s.root, m, base: {}, mats: [], acc: {}, accSig: '', sig: '', feet: 'shoes', sockMat: null };
  for (const [w, U] of s.lookU || []) {   // what the look itself put on (the jacket cosmetic, a uniform): put back when you take ours off
    if (w === 'top' && U.lkA) R.base.top = U.lkA.value.clone(), R.base.topU = U;
    if (w === 'bot') { const u = U.lkB || U.lkA; R.base.bot = u.value.clone(); R.base.botU = U; }
    if (w === 'shoe' && U.lkA) R.base.shoe = U.lkA.value.clone(), R.base.shoeU = U;
    if (U.lkC && !R.base.shoe) R.base.shoe = U.lkC.value.clone(), R.base.shoeU = U, R.base.shoeC = true;
  }
  s.root.traverse(o => { if (o.isSkinnedMesh && /Outfit_(Top|Bottom)/.test(o.name) && o.material && 'roughness' in o.material) R.mats.push([o, /Top/.test(o.name) ? 'top' : 'bot', o.material.roughness]); });
  VIS.set(s, R); return R;
}
function restoreFeet(s, R, mat = true) {
  const fw = R.m && R.m.fw; if (fw && GEO0.has(fw) && fw.geometry !== GEO0.get(fw)) fw.geometry = GEO0.get(fw);
  if (mat && fw && R.fwMat && fw.material !== R.fwMat) fw.material = R.fwMat;
}
const tmpV = V(), tmpV2 = V();
// look: { feet: 'shoes'|'boots'|'socks', top, hat, wet, mud, blood, sock }
export function dress(s, look, local = false) {
  if (!s || !s.root || !s.lookU) return;
  const R = visOf(s); if (!R) return;
  const q = x => Math.round((x || 0) * 20);
  const sig = [look.feet, look.top || '', look.hat || '', q(look.wet), q(look.mud), q(look.blood), q(look.sock)].join('|');
  if (sig !== R.sig) {
    R.sig = sig;
    const wet = look.wet || 0, mud = look.mud || 0, blood = look.blood || 0, T = look.top && TOPS[look.top];
    // the top: ours, or the look's own; wet goes darker, then mud and blood
    if (R.base.topU && R.base.top) {
      const TU = R.base.topU, rainR = T && T.hood === 'rain' && TU.lkR;   /* [w9] integration: the raincoat goes on over the outfit (looks.js lkR: just the jacket yellow) */
      if (R.lastTop && !TU.lkA.value.equals(R.lastTop)) R.base.top = TU.lkA.value.clone();   /* [w9] the look's own colour changed since (a uniform, the jacket cosmetic): that's the base now */
      const c = T && !rainR ? hexV(T.col) : R.base.top.clone();
      c.multiplyScalar(1 - (T && !rainR ? (T.hood === 'rain' ? 0.08 : 0.32) : 0.32) * wet).lerp(MUD_V, mud * 0.18).lerp(BLOOD_V, blood * 0.5);
      TU.lkA.value.copy(c); R.lastTop = c.clone();
      if (TU.lkR) { if (rainR) { const y = hexV(T.col).multiplyScalar(1 - 0.08 * wet).lerp(MUD_V, mud * 0.18).lerp(BLOOD_V, blood * 0.5); TU.lkR.value.set(y.x, y.y, y.z, 1); } else TU.lkR.value.w = 0; }
      if (R.base.topU.lkF) { if (R.base.lkF0 == null) R.base.lkF0 = R.base.topU.lkF.value; R.base.topU.lkF.value = T ? (T.hood !== 'rain' ? 1 : 0) : R.base.lkF0; }   /* [w9] integration: lkF 0 under the raincoat even on a survivor's look (theirs is 1: the whole top went yellow, shirt and all) */   /* [integ] the raincoat: the shirt and the light trims under it keep their own colour (only the jacket goes yellow) */   // (a coat is one colour right through: no shirt and waistcoat dyed yellow)
    }
    if (R.base.botU && R.base.bot) { const u = R.base.botU.lkB || R.base.botU.lkA; if (R.lastBot && !u.value.equals(R.lastBot)) R.base.bot = u.value.clone(); /* [w9] */ u.value.copy(R.base.bot).multiplyScalar(1 - 0.3 * wet).lerp(MUD_V, mud * 0.62).lerp(BLOOD_V, blood * 0.22); R.lastBot = u.value.clone(); }
    for (const [o, w, r0] of R.mats) if (o.material && 'roughness' in o.material) o.material.roughness = clamp(w === 'top' && T ? T.rough * (1 - 0.3 * wet) : r0 * (1 - 0.42 * wet), 0.08, 1);
    // the feet
    const fw = R.m.fw;
    if (fw) {
      if (!GEO0.has(fw)) GEO0.set(fw, fw.geometry);
      if (look.feet === 'socks') {
        if (!R.fwMat || (fw.material !== R.sockMat && fw.material !== R.fwMat)) R.fwMat = fw.material;
        if (!R.sockMat) R.sockMat = new THREE.MeshStandardMaterial({ color: SOCK_HEX, roughness: 1, metalness: 0 });
        R.sockMat.color.setHex(SOCK_HEX).lerp(new THREE.Color(0x4a3e30), clamp(look.sock || 0, 0, 1) * 0.75).multiplyScalar(1 - 0.25 * wet);
        fw.geometry = sockGeo(GEO0.get(fw), fw.bindMatrix); fw.material = R.sockMat;
      } else {
        restoreFeet(s, R);
        if (R.base.shoeU && R.base.shoe) R.base.shoeU.lkA.value.copy(look.feet === 'boots' ? hexV(BOOT_HEX) : R.base.shoe).lerp(MUD_V, mud * 0.55);
      }
    } else if (R.base.shoeU && R.base.shoeC) {   // Michelle: her shoes are dyed in the shader
      R.base.shoeU.lkC.value.copy(look.feet === 'socks' ? hexV(SOCK_HEX).lerp(hexV(0x4a3e30), clamp(look.sock || 0, 0, 1) * 0.75) : look.feet === 'boots' ? hexV(BOOT_HEX) : R.base.shoe).lerp(MUD_V, mud * 0.5);
    }
    R.feet = look.feet;
  }
  dressAcc(s, R, look, local);
}
// the fitted transform of a shoe on a foot (bone-local), for putting one on / taking it off
function footFit(s, side) { const R = visOf(s); return R && R.m.fit[side]; }
function shoeScale(s) { const R = visOf(s); return R ? R.m.sc.Right.clone() : V(1, 1, 1); }
function shoeHex(s) { const L = s && s.lookL; return L && L.shoe >= 0 ? SHOE_HEX[L.shoe] : SHOE_HEX[0]; }

// ================================================================ the pair in the world (yours and everybody else's)
// a pair: { g: Group, style, hex } set down on the rack or the floor; or carried (follows the left hand)
let myPair = null;   // the Group (on the rack / floor / in your hand / mid-move)
const pairStyle = kind => kind === 'boots' ? 'boot' : 'sneaker';
const pairHex = (s, kind) => kind === 'boots' ? BOOT_HEX : shoeHex(s);
function slots(at) {
  // where each shoe goes: side by side, heels out (toes to the wall on a rack)
  const c = Math.cos(at.yaw), s = Math.sin(at.yaw), out = [];
  for (const o of [0.065, -0.065]) out.push({ p: V(at.x + o * c, at.fy, at.z - o * s), q: new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), at.yaw) });   // (toes along yaw: to the wall on a rack)
  return out;   // [right, left]
}
function placePair(g, at) {
  const [r, l] = slots(at);
  g.position.set(0, 0, 0); g.quaternion.identity(); g.updateMatrixWorld(true);
  const R = g.userData.R, L = g.userData.L;
  R.position.copy(r.p); R.quaternion.copy(r.q); L.position.copy(l.p); L.quaternion.copy(l.q);
}
const hv = V(), hq = new THREE.Quaternion(), hq2 = new THREE.Quaternion(), he = new THREE.Euler();
// carried: hanging from the fingers of the left hand, toes down, swinging a little as you walk
function carryPair(g, s, t) {
  const hand = s.B.LeftHand; if (!hand) return;
  hand.getWorldPosition(hv);
  const sway = Math.sin(t * 6.5) * 0.12 * Math.min(1, (s.speed || 0) / 2);
  he.set(Math.PI / 2 - 0.25 + sway, s.yaw, 0, 'YXZ'); hq.setFromEuler(he);
  const R = g.userData.R, L = g.userData.L, rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
  for (const [m, o] of [[R, -0.045], [L, 0.045]]) {
    m.position.set(hv.x + rx * o + Math.sin(s.yaw) * 0.02, hv.y - 0.05, hv.z + rz * o + Math.cos(s.yaw) * 0.02);
    m.quaternion.copy(hq); m.updateMatrix();
  }
  // the toes point down: the sole's origin is mid-length, so hang it by its heel
  for (const m of [R, L]) { hv.set(0, 0, L0 * 0.5 * Math.abs(m.scale.z)).applyQuaternion(m.quaternion); m.position.addScaledVector(hv, 1); }
}

// ================================================================ the activities (js/act/wardrobe.js calls these with a ctx)
const LBL = () => ST.kind === 'boots' ? 'boots' : 'shoes';
export function state() { return ST; }
export function isBusy() { return busy; }
export function feet() { return ST.feet; }
// where the shoes go at a door spot: the rack's top shelf, or the floor
export function doorSpot(W, H) {
  if (isHome(H) && frontDoor(W, H)) {
    const [x, z] = HL(H, RACK.lx, RACK.lz);
    return { x, z, y: RACK.top + 0.1, fy: FLOOR + RACK.top + 0.004, yaw: H.yaw, floorY: FLOOR, rack: true, H };   // yaw: the way you face it (toward the wall)
  }
  return null;
}
function seq(steps, finish) {
  const S = { t: 0, i: 0, done: false };
  S.finish = () => { if (S.done) return; S.done = true; try { finish(); } catch (e) { console.error('[ward]', e); } busy = false; };
  busy = true;
  A.tick(dt => {
    if (S.done) return false;
    S.t += dt;
    while (S.i < steps.length && S.t >= steps[S.i][0]) { try { steps[S.i][1](); } catch (e) { console.error('[ward] step', e); } S.i++; }
    if (S.i >= steps.length) { S.finish(); return false; }
    return true;
  });
  return S;
}
// a shoe flies (well, is set) from where it is to a world pose over d seconds
function tweenTo(m, p, q, d = 0.22) {
  const p0 = m.position.clone(), q0 = m.quaternion.clone(); let t = 0;
  A.tick(dt => { t += dt; const k = smooth(0, 1, t / d); m.position.lerpVectors(p0, p, k); m.quaternion.slerpQuaternions(q0, q, k); return t < d; });
}
// a shoe onto a foot: re-parented to the foot bone, eased into its fitted place
function toFoot(m, bone, fitM, d = 0.25) {
  bone.attach(m);
  const p = V(), q = new THREE.Quaternion(), sc = V(); fitM.decompose(p, q, sc);
  const p0 = m.position.clone(), q0 = m.quaternion.clone(), s0 = m.scale.clone(); let t = 0;
  A.tick(dt => { t += dt; const k = smooth(0, 1, t / d); m.position.lerpVectors(p0, p, k); m.quaternion.slerpQuaternions(q0, q, k); m.scale.lerpVectors(s0, sc, k); return t < d && m.parent === bone; });
}
const kneelAt = (at, back) => ({ x: at.x - Math.sin(at.yaw) * back, z: at.z - Math.cos(at.yaw) * back });   // where you kneel (and get up again)
const heelOf = (m, out) => { m.updateMatrixWorld(true); return out.set(0, 0.06, -0.06).applyMatrix4(m.matrixWorld); };
const footTgt = (s, side) => out => { const b = s.B[side + 'Foot']; if (!b) return false; b.getWorldPosition(out); out.y += 0.03; return true; };

// TAKE THEM OFF (at a door spot: ctx.spot is the rack / floor place)
export function takeOff(ctx, at) {
  if (busy || ST.feet === 'socks') return;
  const s = ctx.S, kind = ST.feet === 'boots' ? 'boots' : 'shoes', fitR = footFit(s, 'Right'), fitL = footFit(s, 'Left');
  if (!fitR || !fitL) { ST.feet = 'socks'; ST.kind = kind; ST.at = { ...at, map: A.map }; ctx.toast('Shoes off', 'grey'); return; }
  const pair = makePair(pairStyle(kind), pairHex(s, kind), shoeScale(s)), R = pair.userData.R, Lm = pair.userData.L;
  const [slR, slL] = slots(at);
  ctx.face(at.x, at.z);
  const done = { r: false, l: false };
  const S = seq([
    [0, () => {
      // the pair goes on the feet exactly where the shoes are, then the feet turn to socks: nothing jumps
      ctx.scene.add(pair); s.B.RightFoot.add(R); s.B.LeftFoot.add(Lm);
      for (const [m, f] of [[R, fitR], [Lm, fitL]]) f.decompose(m.position, m.quaternion, m.scale);
      ST.feet = 'socks'; ST.kind = kind; dressMe(true);
    }],
    [0.5, () => ctx.hands(1, out => heelOf(R, out), { inT: 0.32, hold: 0.4, out: 0.3, curl: 0.9 })],
    [0.85, () => { s.B.RightHand.attach(R); ctx.sound('r/rummage', ctx.at, { n: 29, gain: 0.12, ref: 1.2, rate: 1.3 }); ctx.hands(1, { x: slR.p.x, y: slR.p.y + 0.07, z: slR.p.z }, { inT: 0.42, hold: 0.22, out: 0.35, curl: 0.9 }); }],
    [1.5, () => { pair.attach(R); tweenTo(R, slR.p, slR.q); done.r = true; ctx.SND.touch && ctx.SND.touch('hand', slR.p.clone()); }],
    [1.6, () => ctx.hands(-1, out => heelOf(Lm, out), { inT: 0.32, hold: 0.4, out: 0.3, curl: 0.9 })],
    [1.95, () => { s.B.LeftHand.attach(Lm); ctx.sound('r/rummage', ctx.at, { n: 29, gain: 0.12, ref: 1.2, rate: 1.3 }); ctx.hands(-1, { x: slL.p.x, y: slL.p.y + 0.07, z: slL.p.z }, { inT: 0.42, hold: 0.22, out: 0.35, curl: 0.9 }); }],
    [2.6, () => { pair.attach(Lm); tweenTo(Lm, slL.p, slL.q); done.l = true; ctx.SND.touch && ctx.SND.touch('hand', slL.p.clone()); }],
    [3.0, () => { if (ctx.posed() === 'crouch') ctx.leave('code'); }],
  ], () => {
    // (also when you get up half way: the pair ends up on the rack all the same)
    for (const [m, sl, d] of [[R, slR, done.r], [Lm, slL, done.l]]) if (!d) { pair.attach(m); m.position.copy(sl.p); m.quaternion.copy(sl.q); }
    if (myPair && myPair !== pair) myPair.removeFromParent();
    myPair = pair; ST.at = { x: at.x, z: at.z, fy: at.fy, fl: ctx.spot.floorY, yaw: at.yaw, rack: !!at.rack, map: A.map }; ST.hand = false;
    dressMe(true); sendSoon();
    if (!said.off) { said.off = true; ctx.think(pick(['Shoes off. Quieter... but I\'ll have to watch where I step.', 'Socks only. Nice and quiet. Mind the glass.']), 3.5); }
  });
  ctx.pose('crouch', { at: { x: at.x, z: at.z, y: 0.3, yaw: ctx.spot.yaw, floorY: ctx.spot.floorY }, back: at.rack ? 0.62 : 0.55, stand: kneelAt({ x: at.x, z: at.z, yaw: ctx.spot.yaw }, at.rack ? 0.62 : 0.55), keepOnHit: false, leaveLabel: 'Stand up', sub: `taking your ${kind} off`, onLeave: () => S.finish() });
}
// PUT THEM ON (from the rack / floor: fromHand false; from your hand: true)
export function putOn(ctx, fromHand = false) {
  if (busy || ST.feet !== 'socks' || !myPair) return;
  const s = ctx.S, kind = ST.kind, fitR = footFit(s, 'Right'), fitL = footFit(s, 'Left'), pair = myPair, R = pair.userData.R, Lm = pair.userData.L;
  if (fromHand) ST.hand = 'busy';
  const at = fromHand ? { x: s.pos.x + Math.sin(s.yaw) * 0.5, z: s.pos.z + Math.cos(s.yaw) * 0.5, yaw: s.yaw, floorY: s.gy || 0 } : { x: ST.at.x, z: ST.at.z, yaw: ctx.spot.yaw, floorY: ctx.spot.floorY };
  if (!fromHand) ctx.face(at.x, at.z);
  const S = seq([
    [0, () => { if (fromHand) { s.B.LeftHand.attach(R); s.B.LeftHand.attach(Lm); } }],
    [0.45, () => { if (!fromHand) ctx.hands(1, out => heelOf(R, out), { inT: 0.35, hold: 0.3, out: 0.3, curl: 0.9 }); else ctx.hands(1, out => heelOf(R, out), { inT: 0.3, hold: 0.25, out: 0.3, curl: 0.9 }); }],
    [0.8, () => { s.B.RightHand.attach(R); ctx.sound('r/rummage', ctx.pos(0), { n: 29, gain: 0.12, ref: 1.2, rate: 1.3 }); ctx.hands(1, footTgt(s, 'Right'), { inT: 0.4, hold: 0.35, out: 0.3, curl: 0.9 }); }],
    [1.3, () => { toFoot(R, s.B.RightFoot, fitR); ctx.SND.touch && ctx.SND.touch('hand', null); }],
    [1.55, () => { if (!fromHand) ctx.hands(-1, out => heelOf(Lm, out), { inT: 0.35, hold: 0.3, out: 0.3, curl: 0.9 }); }],
    [1.9, () => { s.B.LeftHand.attach(Lm); ctx.hands(-1, footTgt(s, 'Left'), { inT: 0.4, hold: 0.35, out: 0.3, curl: 0.9 }); }],
    [2.4, () => { toFoot(Lm, s.B.LeftFoot, fitL); ctx.sound('r/rummage', ctx.pos(0), { n: 29, gain: 0.1, ref: 1.2, rate: 1.4 }); }],
    [2.8, () => { if (ctx.posed() === 'crouch') ctx.leave('code'); }],
  ], () => {
    pair.removeFromParent(); R.removeFromParent(); Lm.removeFromParent();
    if (myPair === pair) myPair = null;
    ST.feet = kind === 'boots' ? 'boots' : 'shoes'; ST.at = null; ST.hand = false; ST.sock = Math.min(ST.sock, 0.3);
    dressMe(true); sendSoon();
    ctx.toast(kind === 'boots' ? 'Boots on' : 'Shoes on', 'grey', kind === 'boots' ? 'boot' : 'shoe');
  });
  ctx.pose('crouch', { at: { x: at.x, z: at.z, y: 0.3, yaw: at.yaw, floorY: at.floorY }, back: fromHand ? 0.5 : 0.6, stand: kneelAt(at, fromHand ? 0.5 : 0.6), leaveLabel: 'Stand up', sub: `putting your ${kind} on`, onLeave: () => S.finish() });
}
// PICK THEM UP (from the rack / floor into your left hand)
export function pickUp(ctx) {
  if (busy || !myPair || ST.hand) return;
  const s = ctx.S, pair = myPair, R = pair.userData.R, Lm = pair.userData.L, mid = V();
  ctx.face(ST.at.x, ST.at.z);
  const S = seq([
    [0.45, () => ctx.hands(-1, out => { R.getWorldPosition(out); Lm.getWorldPosition(mid); out.add(mid).multiplyScalar(0.5); out.y += 0.07; return true; }, { inT: 0.35, hold: 0.25, out: 0.4, curl: 0.95 })],
    [0.85, () => { ST.hand = true; ST.at = null; sendSoon(); ctx.sound('r/rummage', ctx.pos(0), { n: 29, gain: 0.12, ref: 1.2, rate: 1.3 }); }],
    [1.2, () => { if (ctx.posed() === 'crouch') ctx.leave('code'); }],
  ], () => { ST.hand = true; ST.at = null; sendSoon(); if (!said.carry) { said.carry = true; ctx.toast(A.touch ? 'Carrying your shoes — look at your feet + USE to put them on' : 'Carrying your shoes — look down at your feet, E: put them on / pack them / set them down', 'grey', 'shoe'); } });
  ctx.pose('crouch', { at: { x: ST.at.x, z: ST.at.z, y: 0.3, yaw: ctx.spot.yaw, floorY: ctx.spot.floorY }, back: 0.6, stand: kneelAt({ x: ST.at.x, z: ST.at.z, yaw: ctx.spot.yaw }, 0.6), leaveLabel: 'Stand up', sub: 'picking them up', onLeave: () => S.finish() });
}
// SET THEM DOWN (from your hand, in front of you)
export function setDown(ctx) {
  if (busy || !myPair || ST.hand !== true) return;
  const s = ctx.S, fy = s.gy || 0, yaw = s.yaw, x = s.pos.x + Math.sin(yaw) * 0.55, z = s.pos.z + Math.cos(yaw) * 0.55;
  const at = { x, z, fy: fy + 0.002, yaw, rack: false };
  const pair = myPair, [slR, slL] = slots(at);
  const S = seq([
    [0, () => { ST.hand = 'busy'; s.B.LeftHand.attach(pair.userData.R); s.B.LeftHand.attach(pair.userData.L); }],
    [0.3, () => ctx.hands(-1, { x, y: fy + 0.12, z }, { inT: 0.4, hold: 0.25, out: 0.35, curl: 0.95 })],
    [0.8, () => { for (const [m, sl] of [[pair.userData.R, slR], [pair.userData.L, slL]]) { pair.attach(m); tweenTo(m, sl.p, sl.q, 0.18); } ctx.SND.touch && ctx.SND.touch('hand', V(x, fy, z)); }],
    [1.2, () => { if (ctx.posed() === 'crouch') ctx.leave('code'); }],
  ], () => {
    for (const [m, sl] of [[pair.userData.R, slR], [pair.userData.L, slL]]) if (m.parent !== pair) { pair.attach(m); m.position.copy(sl.p); m.quaternion.copy(sl.q); }
    ST.hand = false; ST.at = { ...at, fl: fy, map: A.map }; sendSoon();
  });
  ctx.pose('crouch', { at: { x, z, y: 0.2, yaw, floorY: fy }, back: 0.55, stand: kneelAt({ x, z, yaw }, 0.55), leaveLabel: 'Stand up', sub: 'setting them down', onLeave: () => S.finish() });
}
// INTO THE PACK (from your hand)
export function toPack(ctx) {
  if (busy || !myPair || ST.hand !== true) return;
  const s = ctx.S, kind = ST.kind, pair = myPair;
  seq([
    [0, () => { ctx.anim('Interact', { up: true }); }],
    [0.55, () => { ctx.sound('r/rummage', null, { n: 29, gain: 0.3, rate: 1.1 }); }],
  ], () => {
    pair.removeFromParent(); pair.userData.R.removeFromParent(); pair.userData.L.removeFromParent();
    if (myPair === pair) myPair = null; ST.hand = false; ST.at = null;
    const G = A.G; G.inv[kind] = (G.inv[kind] || 0) + 1; sendSoon();
    ctx.toast(`${kind === 'boots' ? 'Boots' : 'Shoes'} in the pack (CLOTHES pocket)`, 'grey', kind === 'boots' ? 'boot' : 'shoe');
  });
}
// OUT OF THE PACK, into your hand, then on (the pack's "Put them on")
export function fromPack(ctx, kind) {
  if (busy) return;
  const G = A.G, s = ctx.S;
  if (!(G.inv[kind] > 0)) return;
  if (ST.feet !== 'socks') {   // already wearing a pair: swap (the other pair goes in the pack)
    const was = ST.feet === 'boots' ? 'boots' : 'shoes'; if (was === kind) return;
    G.inv[was] = (G.inv[was] || 0) + 1; ST.feet = 'socks'; ST.kind = was;
  }
  G.inv[kind]--; if (!G.inv[kind]) delete G.inv[kind];
  if (myPair && ST.at) { otherPairs.push({ g: myPair, map: A.map }); ctx.think('I\'ll leave the other pair where it is.', 2.5); }   // (the pair on the rack stays there, just as it is)
  else if (myPair) myPair.removeFromParent();
  myPair = makePair(pairStyle(kind), pairHex(s, kind), shoeScale(s)); ctx.scene.add(myPair);
  ST.kind = kind; ST.hand = true; ST.at = null; carryPair(myPair, s, 0);
  ctx.anim('Interact', { up: true }); ctx.sound('r/rummage', null, { n: 29, gain: 0.3, rate: 1.1 });
  A.tick((() => { let t = 0; return dt => { t += dt; if (t < 0.7) return true; putOn(ctx, true); return false; }; })());
}
const otherPairs = [];   // a pair you left somewhere when you put another pair on (just scenery from then on)
// the menu for the shoes in your hand
export function handMenu(ctx) {
  if (busy) return;
  ctx.minigame(h => {
    h.title(`Your ${LBL()}`);
    const box = document.createElement('div'); box.style.cssText = 'display:flex;flex-direction:column;gap:10px;width:100%;align-items:stretch';
    const add = (t, r) => { const b = h.button(t, () => h.close(r)); b.style.width = '100%'; box.appendChild(b); };
    add(`Put them on`, 'on'); add('Put them in the pack', 'pack'); add('Set them down here', 'down');
    h.el.appendChild(box); h.foot('Socks are quiet. Glass and gravel are not kind to them.');
  }, { title: `Your ${LBL()}` }).then(r => {
    if (r === 'on') putOn(ctx, true); else if (r === 'pack') toPack(ctx); else if (r === 'down') setDown(ctx);
  });
}
// the menu for your pair on the rack / the floor
export function pairMenu(ctx) {
  if (busy) return;
  ctx.minigame(h => {
    h.title(`Your ${LBL()}`);
    const box = document.createElement('div'); box.style.cssText = 'display:flex;flex-direction:column;gap:10px;width:100%;align-items:stretch';
    const add = (t, r) => { const b = h.button(t, () => h.close(r)); b.style.width = '100%'; box.appendChild(b); };
    add('Put them on', 'on'); add('Pick them up', 'pick');
    h.el.appendChild(box); h.foot('Carried in your hand, they go on anywhere — or into the pack.');
  }, { title: `Your ${LBL()}` }).then(r => { if (r === 'on') putOn(ctx, false); else if (r === 'pick') pickUp(ctx); });
}
export function setIntent(v) { intent = v; }
export function takeIntent() { const v = intent; intent = null; return v; }

// ================================================================ clothes: the pack's buttons
let fadeEl = null;
function fade(mid, done) {
  if (!fadeEl) { fadeEl = document.createElement('div'); fadeEl.id = 'wdFade'; fadeEl.style.cssText = 'position:fixed;inset:0;z-index:55;background:#050403;opacity:0;pointer-events:none;transition:opacity .35s ease'; document.body.appendChild(fadeEl); }
  requestAnimationFrame(() => { fadeEl.style.opacity = '0.88'; });
  setTimeout(() => { try { mid(); } catch (e) { console.error(e); } setTimeout(() => { fadeEl.style.opacity = '0'; setTimeout(() => done && done(), 380); }, 260); }, 400);
}
function changeInto(id) {
  const G = A.G, P = A.P; if (!G || !P || !P.alive || busy) return false;
  busy = true;
  try { ZA().closeBag && ZA().closeBag(); } catch { }
  setTimeout(() => {
    try { P.s.play('Idle_ShakeOff', { fade: 0.25 }); } catch { }
    snd('r/rummage', null, { n: 29, gain: 0.35, rate: 0.9 });
    fade(() => {
      if (TOPS[id]) { if (ST.top) G.inv[ST.top] = (G.inv[ST.top] || 0) + 1; ST.top = id; ST.blood = Math.min(ST.blood, 0.15); ST.wet = Math.min(ST.wet, 0.2); }
      else if (HATS[id]) { if (ST.hat) G.inv[ST.hat] = (G.inv[ST.hat] || 0) + 1; ST.hat = id; }
      G.inv[id]--; if (!G.inv[id]) delete G.inv[id];
      snd('r/rummage', null, { n: 29, gain: 0.3, rate: 1.05 });
      dressMe(true); sendSoon();
    }, () => {
      busy = false;
      const T = TOPS[id] || HATS[id]; A.toast(`${T.name} on — ${T.does}`, 'good', ITEM_ICON[id]);
    });
  }, 450);
  return true;
}
function takeOffWear(slot) {
  const G = A.G; if (!G || busy) return;
  const id = ST[slot]; if (!id) return;
  busy = true;
  try { ZA().closeBag && ZA().closeBag(); } catch { }
  setTimeout(() => {
    snd('r/rummage', null, { n: 29, gain: 0.3, rate: 1 });
    fade(() => { ST[slot] = null; G.inv[id] = (G.inv[id] || 0) + 1; dressMe(true); sendSoon(); }, () => { busy = false; A.toast(`${(TOPS[id] || HATS[id]).name} in the pack`, 'grey', ITEM_ICON[id]); });
  }, 450);
}
// main.js useItem(): the CLOTHES pocket's "Put them on" / "Wear it"
export function useItem(id) {
  if (!NEW_ITEMS[id] || !A) return false;
  const G = A.G; if (!(G.inv[id] > 0)) return false;
  if (busy) { A.toast('One thing at a time', 'grey'); return true; }
  if (id === 'shoes' || id === 'boots') {
    try { ZA().closeBag && ZA().closeBag(); } catch { }
    setTimeout(() => { intent = { do: 'fromPack', kind: id }; try { window.ZA_ACT.use('ward.self'); } catch (e) { console.error(e); } }, 500);
    return true;
  }
  return changeInto(id);
}
// main.js renderBag(): the CLOTHES pocket
export function bagHtml(tile, pocket) {
  if (!A || !A.G) return '';
  const G = A.G, worn = [];
  const wtile = (ic, name, d, act, btn) => `<div class="it"><div class="ib">${icon(ic)}</div><div class="nm">${name}</div><div class="d">${d}</div>${act ? `<button data-wd="${act}">${btn}</button>` : ''}</div>`;
  if (ST.top) worn.push(wtile(ITEM_ICON[ST.top], TOPS[ST.top].name, 'wearing · ' + TOPS[ST.top].does + condition(), 'off:top', 'Take off'));
  if (ST.hat) worn.push(wtile(ITEM_ICON[ST.hat], HATS[ST.hat].name, 'wearing · ' + HATS[ST.hat].does, 'off:hat', 'Take off'));
  worn.push(wtile(ST.feet === 'boots' || (ST.feet === 'socks' && ST.kind === 'boots') ? 'boot' : 'shoe', ST.feet === 'socks' ? 'Socks' : ST.feet === 'boots' ? 'Work boots' : 'Your shoes',
    ST.feet === 'socks' ? (ST.hand === true ? `quiet · your ${LBL()} are in your hand` : ST.at ? `quiet · your ${LBL()} are where you left them` : 'quiet · mind the glass') : ST.feet === 'boots' ? 'on · nothing gets through them' : 'on', '', ''));
  const spare = ['shoes', 'boots', 'hoodie', 'raincoat', 'coat', 'beanie'].filter(id => G.inv[id] > 0).map(id => tile(id, G.inv[id], TOPS[id] ? TOPS[id].does : HATS[id] ? HATS[id].does : id === 'boots' ? 'glass can\'t get through' : '', `<button data-use="${id}">${ITEMS[id].use}</button>`)).join('');
  return pocket('wear', 'CLOTHES', 'what you wear', worn.join('') + spare, '');
}
function condition() { const a = []; if (ST.wet > 0.5) a.push('wet'); if (ST.mud > 0.4) a.push('muddy'); if (ST.blood > 0.35) a.push('bloody'); return a.length ? ' · ' + a.join(', ') : ''; }
if (typeof document !== 'undefined') document.addEventListener('click', e => {
  const b = e.target && e.target.closest && e.target.closest('[data-wd]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const [a, slot] = String(b.dataset.wd).split(':'); if (a === 'off') takeOffWear(slot);
}, true);

// ================================================================ effects
// main.js onStep(): what your feet sound like (socks: soft and muffled; boots: heavier)
const HARD_IN = { wood: 1, tile: 1, concrete: 1, metal: 1, carpet: 1 };
const SOCKED = new WeakMap();   // remote bodies in socks / boots
export function stepOpt(s, surface) {
  const P = A && A.P, mine = P && s === P.s, f = mine ? ST.feet : SOCKED.get(s);
  if (f === 'socks') return { heavy: 0.42, surface: HARD_IN[surface] ? 'carpet' : surface };
  if (f === 'boots') return { heavy: 1.12 };
  return null;
}
// main.js onStep(): how far the dead hear your steps
export function noiseK() { return ST.feet === 'socks' ? 0.45 : ST.feet === 'boots' ? 1.12 : 1; }

// glass and nails: patches on floors and pavements (after the outbreak: the town's been smashed up)
let HZ = [], hzMesh = [], hzWorld = null;
function buildHazards(W) {
  for (const m of hzMesh) { m.removeFromParent(); m.geometry.dispose(); }
  hzMesh = []; HZ = [];
  if (!W || !W.houses) return;
  const r = hrand(String(W.mapId || 'x').split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7));
  const free = (x, z) => (!W.walkable || W.walkable(x, z)) && (!A.spaceFree || A.spaceFree(x, z, 0.7));
  // inside: a smashed window's glass on the floor, a broken glass on the kitchen tiles
  for (const H of W.houses) {
    if (H.store || !H.rooms || !H.rooms.length || r() > 0.42) continue;
    const rm = H.rooms[Math.floor(r() * H.rooms.length)], c = Math.cos(H.yaw), s = Math.sin(H.yaw), f = H.flip || 1;
    for (let k = 0; k < 6; k++) {
      const lx = lerp(rm[0] + 0.6, rm[2] - 0.6, r()), lz = lerp(rm[1] + 0.6, rm[3] - 0.6, r());
      const x = H.x + (lx * f) * c + lz * s, z = H.z - (lx * f) * s + lz * c;
      if (!free(x, z) || (W.houseAt && W.houseAt(x, z, 0.5) !== H)) continue;
      const fy = W.groundY ? W.groundY(x, z, 0.3) : 0; if (fy > 0.6) continue;
      HZ.push({ x, z, fy, r: 0.55, kind: r() < 0.82 ? 'glass' : 'nails', H }); break;
    }
  }
  // outside: round the outbreak's wrecks and messes
  for (const it of W.chaos || []) {
    if (r() > 0.4) continue;
    for (let k = 0; k < 5; k++) {
      const a = r() * 6.28, d = 1.2 + r() * 2.2, x = it.x + Math.cos(a) * d, z = it.z + Math.sin(a) * d;
      if (!free(x, z) || (W.houseAt && W.houseAt(x, z, 0.5))) continue;
      const fy = W.groundY ? W.groundY(x, z, 0.3) : 0;
      HZ.push({ x, z, fy, r: 0.6, kind: r() < 0.6 ? 'glass' : 'nails', chaos: it }); break;
    }
  }
  // the pieces: one instanced mesh each for glass shards, splinters and nails
  const nG = LOW ? 7 : 12, nW = LOW ? 3 : 5, nN = LOW ? 4 : 7;
  const shard = new THREE.BufferGeometry(); shard.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.5, 0.45, 0, -0.35, -0.4, 0, -0.42, 0, 0.06, -0.05, 0.45, 0, -0.35, 0, 0, 0.5, 0, 0.06, -0.05, 0, 0, 0.5, -0.4, 0, -0.42, 0, 0.06, -0.05, -0.4, 0, -0.42, 0.45, 0, -0.35], 3)); shard.computeVertexNormals();
  const glass = new THREE.InstancedMesh(shard, new THREE.MeshStandardMaterial({ color: 0xbcd4d8, roughness: 0.04, metalness: 0.55, transparent: true, opacity: 0.72, side: THREE.DoubleSide }), HZ.length * nG || 1);
  const splint = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x6a5038, roughness: 0.9 }), HZ.length * nW || 1);
  const nail = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 5), new THREE.MeshStandardMaterial({ color: 0x8a8a86, roughness: 0.4, metalness: 0.8 }), HZ.length * nN || 1);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = V(), sc = V();
  let ig = 0, iw = 0, iN = 0;
  for (const h of HZ) {
    if (h.kind === 'glass') for (let k = 0; k < nG; k++) { const a = r() * 6.28, d = Math.sqrt(r()) * h.r; p.set(h.x + Math.cos(a) * d, h.fy + 0.004, h.z + Math.sin(a) * d); e.set((r() - 0.5) * 0.3, r() * 6.28, (r() - 0.5) * 0.3); q.setFromEuler(e); const z = 0.03 + r() * 0.07; sc.set(z * (0.6 + r() * 0.8), 1, z); glass.setMatrixAt(ig++, M.compose(p, q, sc)); }
    else {
      for (let k = 0; k < nW; k++) { const a = r() * 6.28, d = Math.sqrt(r()) * h.r; p.set(h.x + Math.cos(a) * d, h.fy + 0.012, h.z + Math.sin(a) * d); e.set(0, r() * 6.28, (r() - 0.5) * 0.2); q.setFromEuler(e); sc.set(0.18 + r() * 0.25, 0.018, 0.04 + r() * 0.04); splint.setMatrixAt(iw++, M.compose(p, q, sc)); }
      for (let k = 0; k < nN; k++) { const a = r() * 6.28, d = Math.sqrt(r()) * h.r; p.set(h.x + Math.cos(a) * d, h.fy + 0.006, h.z + Math.sin(a) * d); e.set(Math.PI / 2, r() * 6.28, 0, 'YXZ'); q.setFromEuler(e); sc.set(0.006, 0.07, 0.006); nail.setMatrixAt(iN++, M.compose(p, q, sc)); }
    }
  }
  for (const [m, n] of [[glass, ig], [splint, iw], [nail, iN]]) { m.count = n; m.castShadow = false; m.receiveShadow = true; m.frustumCulled = false; m.name = 'WardHazards'; m.instanceMatrix.needsUpdate = true; m.visible = false; if (n) { A.scene.add(m); hzMesh.push(m); } else m.geometry.dispose(); }
}
let hzT = 0, ouchT = 0, gravT = 0, crunchT = 0;
function hazardsFrame(dt, P, G, W) {
  const show = G.phase === 'outbreak';
  for (const m of hzMesh) m.visible = show;
  if (!show || !P || !P.alive) return;
  const S = P.s; if ((S.speed || 0) < 0.4 || (S.jump && S.jump.st !== 'ground')) return;
  ouchT -= dt; crunchT -= dt;
  for (const h of HZ) {
    if (Math.abs(h.x - S.pos.x) > h.r || Math.abs(h.z - S.pos.z) > h.r) continue;
    if (Math.hypot(h.x - S.pos.x, h.z - S.pos.z) > h.r || Math.abs((S.gy || 0) - h.fy) > 0.5) continue;
    if (h.chaos && !h.chaos.shown) continue;
    const pos = V(S.pos.x, h.fy + 0.05, S.pos.z);
    if (crunchT <= 0) { crunchT = 0.45; if (h.kind === 'glass') snd('r/glass', pos, { n: 7, gain: ST.feet === 'socks' ? 0.12 : 0.28, rate: 1.5, ref: 2 }); else snd('r/crunch', pos, { n: 7, gain: 0.2, rate: 1.4, ref: 2 }); if (ST.feet !== 'socks') A.noise(pos, ST.feet === 'boots' ? 7 : 5); }
    const hurt = ST.feet === 'socks' || (ST.feet === 'shoes' && h.kind === 'nails' && Math.random() < 0.35);
    if (hurt && ouchT <= 0) {
      ouchT = 1.1;
      const d = ST.feet === 'socks' ? (h.kind === 'glass' ? 6 : 4) : 2;
      try { ZA().damage(P, d, null, { glass: true }); } catch { P.hp = Math.max(1, P.hp - d); }
      if (ST.feet === 'socks') { if (G.bleed <= 0) A.toast(A.touch ? 'Glass in your foot — you\'re bleeding (TAP HEAL)' : 'Glass in your foot — you\'re bleeding (Q to bandage)', 'bad', 'blood'); G.bleed = Math.max(G.bleed || 0, 1); try { W.blood && W.blood(S.pos.x, S.pos.z, 0.1, (S.gy || 0) + 0.03); } catch { } ST.sock = Math.min(1, ST.sock + 0.2); ST.blood = Math.min(1, ST.blood + 0.02); }
      A.think(ST.feet === 'socks' ? pick(['Ow! Glass! Right through my sock.', 'Argh — my foot! I should\'ve kept my shoes on.', 'Ow, ow... I\'m bleeding. Stupid, stupid.']) : 'Ow — a nail, right through the sole!', 3);
      snd('r/p_hurt', null, { n: 5, gain: 0.55 });
    }
    break;
  }
}
// rain, mud, blood, the cold, the gravel, the dark: every frame
let lastHp = null, lastKills = null, outGrav = 0;
function effectsFrame(dt, P, G, W) {
  const S = P.s, outside = !(G.inside || (G.insideK || 0) > 0.5);
  let driving = false; try { driving = !!(ZA().DRIVE && ZA().DRIVE.active()); } catch { }
  const rain = W.rain || 0, T = ST.top && TOPS[ST.top];
  const BD = window.BODY;   /* [integ] body.js: a fire dries what it dries (we own the wet from here on) */
  if (BD && BD.state && typeof BD.state.wet === 'number' && BD.state.wet < ST.wet - 0.002) ST.wet = BD.state.wet;
  // wet: soaked through in ~20 s of hard rain (the raincoat keeps you dry), dry in a few minutes
  if (outside && !driving && rain > 0.05) ST.wet = Math.min(1, ST.wet + dt * 0.05 * rain * (T && T.hood === 'rain' ? 0.06 : 1));
  else ST.wet = Math.max(0, ST.wet - dt * (outside ? 0.004 : 0.006));
  // mud: walking on mud, or wet ground in the rain
  const moving = (S.speed || 0) > 0.5 && !driving;
  let surf = 'wood';
  if (moving && outside) { try { surf = W.groundKind(S.pos.x, S.pos.z, S.gy || 0); } catch { } }
  if (moving && outside) {
    const mk = surf === 'mud' ? 0.03 : (surf === 'dirt' || surf === 'grass' || surf === 'sand') && rain > 0.2 ? 0.008 * rain : 0;
    ST.mud = Math.min(1, ST.mud + dt * mk * (S.speed > 3 ? 1.5 : 1));
    if (ST.feet === 'socks') ST.sock = Math.min(1, ST.sock + dt * (surf === 'mud' ? 0.06 : 0.012));
  }
  if (rain > 0.3 && outside) ST.blood = Math.max(0, ST.blood - dt * 0.006 * rain);
  // blood: hurt (not the slow drains), and killing up close with a blade or a bat
  if (lastHp != null && P.hp < lastHp - 1.5) ST.blood = Math.min(1, ST.blood + (lastHp - P.hp) * 0.008);
  lastHp = P.hp;
  const k = G.stats && G.stats.kills;
  if (lastKills != null && k > lastKills) { const W8 = G.weapon; if (W8 && !(ZA().P && ZA().P.arms && ZA().P.arms.cur)) ST.blood = Math.min(1, ST.blood + 0.05 * (k - lastKills)); }
  lastKills = k;
  // the snow's cold (events.js): the coat keeps it out, a hat helps, wet clothes and socks in the snow make it worse
  C.coldK = (T && T.collar ? 0.18 : 1) * (ST.hat ? 0.8 : 1) * (1 + ST.wet * 0.7) * (ST.feet === 'socks' && outside ? 1.5 : 1);
  // how far they see you (zombies.js): a dark hoodie at night, a yellow raincoat glows
  const night = W.night || 0;
  C.pSight = ST.top === 'hoodie' ? lerp(1, 0.62, night) : ST.top === 'raincoat' ? lerp(1, 1.12, night) : 1;
  // socks outside: gravel hurts and slows you
  if (ST.feet === 'socks' && outside && moving && !driving) {
    if (surf === 'gravel' || surf === 'rock' || surf === 'metal') { A.buff('sorefeet', 1.2, { label: 'Sore feet', speed: 0.7 }); gravT += dt; if (gravT > 1.2 && !said.grav) { said.grav = true; A.think(pick(['Ow, ow, ow — gravel. My feet hurt.', 'These stones are killing my feet. I need my shoes.']), 3); } }
    else if (surf !== 'grass' && surf !== 'carpet' && surf !== 'sand') { A.buff('sorefeet', 1.2, { label: 'Feet hurt', speed: 0.9 }); }
    outGrav += dt; if (outGrav > 6 && !said.out) { said.out = true; A.toast('Outside in your socks — your feet hurt, and you\'re slower', 'warn', 'shoe'); }
  }
  /* [integ] body.js: what you wear keeps you warm (t-shirt 0, raincoat .25, hoodie .4, winter coat .8, + the wool hat); your clothes' wet is its wet */
  if (BD) { try { BD.setInsulation(Math.min(1, (ST.top === 'coat' ? 0.8 : ST.top === 'hoodie' ? 0.4 : ST.top === 'raincoat' ? 0.25 : 0) + (ST.hat ? 0.1 : 0))); BD.setWet(ST.wet); } catch { } }
  // a word now and then
  if (ST.wet > 0.85 && !(T && T.hood === 'rain') && G.t > (said.wetT || 0)) { said.wetT = G.t + 240; A.think(pick(['Soaked to the skin.', 'Wet through. A raincoat would be nice.']), 2.8); }
  if (T && T.hood === 'rain' && rain > 0.4 && outside && !said.rainOk) { said.rainOk = true; A.think('Glad I\'ve got the raincoat.', 2.5); }
}
// you: dress the body as the state says (cheap: dress() does nothing unless something changed)
function dressMe(force = false) {
  const P = A && A.P; if (!P || !P.s) return;
  const R = VIS.get(P.s); if (force && R) R.sig = '';
  dress(P.s, ST, true);
  const R2 = VIS.get(P.s); if (!R2) return;
  // first person: nothing round your head or neck in front of the lens
  const G = A.G, fp = !!(G && G.fpHidden);
  if (R2.fp !== fp) { R2.fp = fp; for (const k of ['hood', 'collar', 'hat']) if (R2.acc[k]) R2.acc[k].visible = !fp; }
}

// ================================================================ online: your look to everybody, theirs on their bodies
const REM = new Map();   // id → { d, pair, at, lookU }
let sentSig = '', sendT = 0, netOn = false, beatN = 0;
const sendSoon = () => { sendT = 0; };
function mySig() {
  const q = x => Math.round((x || 0) * 10) / 10;
  return { f: ST.feet, k: ST.kind, t: ST.top || '', h: ST.hat || '', w: q(ST.wet), m: q(ST.mud), b: q(ST.blood), s: q(ST.sock), hd: ST.hand === true ? 1 : 0, at: ST.at ? [ST.at.map, +ST.at.x.toFixed(2), +ST.at.z.toFixed(2), +ST.at.fy.toFixed(3), +ST.at.yaw.toFixed(2)] : null };
}
function netInit() {
  if (netOn) return; const N = NET(); if (!N || !N.on) return; netOn = true;
  N.on('event', m => {
    const d = m && m.d; if (!d || d.k !== 'ev' || !d.data) return;
    if (d.type === 'wdr') { const v = d.data, r = REM.get(m.from) || {}; r.d = { feet: ['shoes', 'boots', 'socks'].includes(v.f) ? v.f : 'shoes', kind: v.k === 'boots' ? 'boots' : 'shoes', top: TOPS[v.t] ? v.t : null, hat: HATS[v.h] ? v.h : null, wet: clamp(+v.w || 0, 0, 1), mud: clamp(+v.m || 0, 0, 1), blood: clamp(+v.b || 0, 0, 1), sock: clamp(+v.s || 0, 0, 1), hand: !!v.hd, at: Array.isArray(v.at) ? v.at : null }; r.dirty = true; REM.set(m.from, r); }
    else if (d.type === 'wdq') { sentSig = ''; sendT = 0; }
  });
}
function netFrame(dt, t) {
  let on = false; try { on = online() && NET().inGame(); } catch { }
  if (!on) { for (const [, r] of REM) if (r.pair) r.pair.removeFromParent(); REM.clear(); return; }
  netInit();
  sendT -= dt;
  if (sendT <= 0) { const s = mySig(), k = JSON.stringify(s); sendT = 0.6; beatN++; if (k !== sentSig || beatN > 8) { sentSig = k; beatN = 0; try { NET().event('wdr', s); } catch { } } }   // (changed, or every ~5 s for anyone who joined since)
  const PL = NET()._dbg && NET()._dbg.PL; if (!PL) return;
  for (const [id, r] of REM) {
    const p = PL.get(id); const s = p && p.R && p.R.s;
    if (!s) { if (r.pair) { r.pair.removeFromParent(); r.pair = null; } if (!p) REM.delete(id); continue; }
    const d = r.d; if (!d) continue;
    dress(s, d, false); SOCKED.set(s, d.feet === 'socks' ? 'socks' : d.feet === 'boots' ? 'boots' : null);
    // their shoes: in their hand, or where they left them (on this map)
    const want = d.feet === 'socks' && (d.hand || (d.at && d.at[0] === (A.map))) ? (d.kind + (d.hand ? ':h' : ':' + d.at.join(','))) : '';
    if (want !== r.want) {
      r.want = want; if (r.pair) { r.pair.removeFromParent(); r.pair = null; }
      if (want) { r.pair = makePair(pairStyle(d.kind), pairHex(s, d.kind), shoeScale(s)); A.scene.add(r.pair); if (!d.hand) placePair(r.pair, { x: d.at[1], z: d.at[2], fy: d.at[3], yaw: d.at[4] }); }
    }
    if (r.pair && d.hand) carryPair(r.pair, s, t);
  }
}

// ================================================================ the save (main.js runData / applyRun)
/* [integ] body.js clean() (a shower): the mud and the blood come off your clothes too (and the socks) */
export function washed() { if (!ST || (ST.mud < 0.01 && ST.blood < 0.01 && ST.sock < 0.01)) return; ST.mud = 0; ST.blood = 0; ST.sock = 0; try { dressMe(true); sendSoon(); } catch { } }
export function snap() { const o = JSON.parse(JSON.stringify(ST)); if (o.hand === 'busy') o.hand = true; return o; }
export function restore(d) { pendingSave = d && d.feet ? d : null; }
function applySaved(d) {
  ST = { ...blank(), ...d }; if (ST.hand === 'busy') ST.hand = true;
  if (myPair) { myPair.removeFromParent(); myPair = null; }
  const P = A.P;
  if (ST.feet === 'socks' && P) {
    if (ST.at && ST.at.map === A.map) { myPair = makePair(pairStyle(ST.kind), pairHex(P.s, ST.kind), shoeScale(P.s)); A.scene.add(myPair); placePair(myPair, ST.at); }
    else if (ST.hand) { myPair = makePair(pairStyle(ST.kind), pairHex(P.s, ST.kind), shoeScale(P.s)); A.scene.add(myPair); }
    else if (ST.at) { const G = A.G; G.inv[ST.kind] = (G.inv[ST.kind] || 0) + 1; ST.at = null; }   // (another map's rack: they're in your pack)
  }
  dressMe(true); sendSoon();
}

// ================================================================ the spots that move (js/act/wardrobe.js: your pair, the shoes in your hand)
function syncSpots(P) {
  const away = I => { I.x = 1e5; I.z = 1e5; I.obj = null; };
  const onPair = ST.feet === 'socks' && myPair && ST.at && !ST.hand && !busy;
  for (const I of A.find.spots('ward.shoes')) {
    if (!onPair) { away(I); continue; }
    const fl = ST.at.fl ?? (ST.at.rack ? FLOOR : ST.at.fy);
    I.x = ST.at.x; I.z = ST.at.z; I.floorY = fl; I.y = ST.at.fy - fl + 0.08; I.yaw = ST.at.yaw; I.obj = null;
  }
  for (const I of A.find.spots('ward.self')) {
    if (!P || !P.s) { away(I); continue; }
    const S = P.s; I.x = S.pos.x + Math.sin(S.yaw) * 0.3; I.z = S.pos.z + Math.cos(S.yaw) * 0.3; I.floorY = S.gy || 0; I.y = 0.2; I.yaw = S.yaw; I.obj = null;
  }
}
export const canShoes = () => ST.feet === 'socks' && !!myPair && !!ST.at && !ST.hand && !busy;
export const canHand = () => ST.hand === true && !!myPair && !busy;

// ================================================================ every frame
let lookRef = null, t0 = 0;
function frame(dt) {
  const W = A.world, G = A.G, P = A.P; if (!W || !G) return true;
  t0 += dt;
  if (W !== worldRef) { worldRef = W; if (myPair) { myPair.removeFromParent(); myPair = null; } for (const o of otherPairs) o.g.removeFromParent(); otherPairs.length = 0; hzWorld = null; }
  if (G.runId !== runRef) {
    runRef = G.runId;
    if (!pendingSave) { ST = blank(); if (myPair) { myPair.removeFromParent(); myPair = null; } for (const o of otherPairs) o.g.removeFromParent(); otherPairs.length = 0; for (const k in said) delete said[k]; lastHp = null; lastKills = null; outGrav = 0; busy = false; }
    sendSoon();
  }
  if (pendingSave && G.state === 'play' && P && P.s) { const d = pendingSave; pendingSave = null; try { applySaved(d); } catch (e) { console.error('[ward] restore', e); } }
  if (hzWorld !== W && W.mapInfo && G.state === 'play') { hzWorld = W; try { buildHazards(W); } catch (e) { console.error('[ward] hazards', e); } }
  if (P && P.s && P.s.lookU) {
    if (P.s.lookU !== lookRef) { lookRef = P.s.lookU; const R = VIS.get(P.s); if (R) R.sig = ''; }
    dressMe(false);
    if (myPair && ST.hand === true) carryPair(myPair, P.s, t0);
  }
  try { syncSpots(P); } catch (e) { console.error('[ward] spots', e); }
  if (P && P.alive && ['play', 'bag', 'note', 'phone'].includes(G.state)) {
    try { effectsFrame(dt, P, G, W); } catch (e) { console.error('[ward] fx', e); }
    try { hazardsFrame(dt, P, G, W); } catch (e) { console.error('[ward] hazards', e); }
  }
  try { netFrame(dt, t0); } catch (e) { console.error('[ward] net', e); }
  return true;
}

// ================================================================ start-up (js/act/wardrobe.js)
export function attach(api) {
  if (A) return; A = api;
  A.onBuild('*', K => { try { buildRacks(K); } catch (e) { console.error('[ward] racks', e); } });
  A.tick(frame);
  try { window.ZA_WARD = _test; } catch { }
}
// tests (window.ZA_WARD)
export const _test = { washed, get ST() { return ST; }, set ST(v) { ST = v; }, get pair() { return myPair; }, get HZ() { return HZ; }, get busy() { return busy; }, dress, measure, VIS, REM, applySaved, mySig, useItem, stepOpt, noiseK, changeInto, takeOffWear, buildHazards };
