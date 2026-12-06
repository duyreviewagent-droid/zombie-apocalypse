// ============================================================================================================
// js/act/outdoor.js — [w9] OUTDOOR SURVIVAL LIFE: the activities (js/outdoor.js has the items, models, save, online).
//
//   FISHING   find a rod (one leans by every pond, more in sheds and garages), walk to the water's edge and USE:
//             the rod comes up, E / tap casts (back over the shoulder, a whip forward, the float sails out on its
//             line). Watch the float: little nibbles bob it — wait — when it's PULLED UNDER, STRIKE (E / tap) in time.
//             Then reel it in: HOLD (Space / E / the button / touch) and ease off when the fish runs or the line snaps.
//             Different water, different fish (pond: bluegill, perch, bass, catfish, carp; the jungle river: tilapia,
//             peacock bass, piranha; the sea: mackerel, snapper …). You hold up what you caught, it goes in your pack
//             and hangs on a stringer on your belt. Waters: the jungle river and beach (the dock keeps its own rod),
//             a new pond in Maple's back field, an irrigation pond in the desert grove, a drainage pond in the prison
//             yard, a koi pond on the stadium plaza.
//   GARDENING seed packets (sheds, garages, every garden's potting bench), plant them in a raised bed (every map has
//             a garden) or DIG A BED in your safehouse's yard (aim at open ground near it). Water them with the
//             watering can (fill it at a rain barrel or the pond); rain waters them too. They grow over in-game days
//             (sleeping skips ahead) — sprouts, leaves, flowers, fruit — then HARVEST: carrots, tomatoes, potatoes,
//             pumpkins.
//   FORAGING  blackberry brambles, fruit trees you SHAKE (the apples drop and roll; gather them up), mushroom patches
//             (golden chanterelles are good; the white ones with a ring on the stem make you sick). They grow back.
//   CAMPFIRES a stone fire pit at every garden: light it (a match, cupped hands, the kindling catches), crouch and
//             cook your fish and vegetables on a stick over it — grilled fish, roast vegetables — then eat them.
//   RAIN      rain barrels fill when it rains: fill the watering can, a bottle, or drink.
// Everything is a modelled thing with a collider; nothing costs anything on a phone until you're near it.
// ============================================================================================================
import * as O from '../outdoor.js';
import * as CAMP from '../camp.js';   // [w9] integration: cook on the camp's fire too
import { ITEMS } from '../loot.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const { OD, CROPS, FISH, WATERS } = O;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const ZA = () => window.ZA || {};
const mobile = () => !!((ZA().C && ZA().C.mobile) || (ZA().DEV && ZA().DEV.mobile));
const RX = z => -25 + 22 * Math.sin((z + 95) * 0.022);   // the jungle river's centre line (js/maps/jungle.js RIVER_X)

// ================================================================================================ WHERE THINGS ARE
// ponds { x, z, rx, rz, kind }, beds [x, z, yaw], bench [x, z, yaw] (potting bench: seeds, the watering can), barrels
// [x, z], fires [x, z, burn barrel?], rods [x, z, yaw] (a rod leaning ready), bushes [x, z], trees [x, z, kind],
// shrooms [x, z, bad]
const LAYOUT = {
  maple: {   // the back field behind Main Street's north houses (behind your house: over the back fence)
    ponds: [{ x: -41, z: 52, rx: 5.4, rz: 3.9, kind: 'pond', name: 'the field pond', rim: 'grass' }],
    beds: [[-49, 38.6, 0], [-45.6, 38.6, 0], [-42.2, 38.6, 0]], bench: [-38.4, 38.4, 0], barrels: [[-51.4, 38.8]],
    fires: [[-48.6, 57]], rods: [[-34.9, 50.4, -Math.PI / 2]], bushes: [[-50.5, 63], [-36.5, 62.5], [-31.8, 56]],
    trees: [[-52.5, 45.5, 'apple'], [-32.5, 42.5, 'apple']], shrooms: [[-53.6, 47.7, 0], [-31.2, 44.4, 1], [-50.2, 66.4, 0]],
  },
  desert: {   // the grove's irrigation pond, past the pump house
    ponds: [{ x: 25, z: 88, rx: 4.6, rz: 3.4, kind: 'oasis', name: 'the irrigation pond', rim: 'stone' }],
    beds: [[15.5, 92.5, 0], [15.5, 89.4, 0]], bench: [18.6, 95.6, 0], barrels: [[12.6, 92.6]],
    fires: [[29.6, 80.8]], rods: [[30.4, 88.4, Math.PI / 2]], bushes: [[20.5, 81.5]], trees: [[19.2, 84.4, 'apple']], shrooms: [],
  },
  prison: {   // a corner of the exercise yard: the inmates' vegetable garden and the drainage pond
    ponds: [{ x: 39.5, z: -18, rx: 3.6, rz: 2.7, kind: 'moat', name: 'the drainage pond', rim: 'stone' }],
    beds: [[44.2, -7.2, Math.PI / 2], [41, -7.2, Math.PI / 2]], bench: [46.8, -10.6, -Math.PI / 2], barrels: [[47.4, -6.2]],
    fires: [[45.4, -15.4, 1]], rods: [[43.8, -19.6, 0]], bushes: [[37.4, -8.6]], trees: [[36.6, -12.6, 'apple']], shrooms: [],
  },
  stadium: {   // the plaza by the south car park: a koi pond, planters, a burn barrel
    ponds: [{ x: -18.5, z: -98.5, rx: 3.6, rz: 2.6, kind: 'koi', name: 'the koi pond', rim: 'wall' }],
    beds: [[-12.8, -95.2, 0], [-24.2, -95.2, 0]], bench: [-12.6, -101.6, 0], barrels: [[-9.8, -98.4]],
    fires: [[-26.4, -100.6, 1]], rods: [[-14.6, -98.6, Math.PI / 2]], bushes: [[-27.4, -96.2]], trees: [], shrooms: [],
  },
  jungle: {   // the beach camp: a camp garden, the camp's fire (already burning), the river and the sea to fish
    ponds: [], beds: [[49.6, 101.2, 0.15], [49.2, 104.2, 0.15]], bench: [46.2, 102.4, Math.PI / 2], barrels: [],
    fires: [], jungleFire: [56, 93], rods: [[53.4, 101.6, 0]], bushes: [[62.4, 86.6], [46.8, 88.4]], trees: [[44.6, 96.8, 'mango']],
    shrooms: [[60.6, 84.4, 0], [42.4, 92.6, 1]],
  },
};
WATERS.koi = [['carp', 6], ['bluegill', 3], ['perch', 1], ['can', 0.5]];


export default function setup(A) {
  OD.A = A;
  O.linkMP();
  const { THREE } = A;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const UPV = V(0, 1, 0), v1 = V(), v2 = V(), v3 = V(), v4 = V();
  const M = O.mats();
  const W = () => A.world;
  const gy = (x, z) => { const w = W(); return w && w.terrainH ? w.terrainH(x, z) : 0; };
  const F = yaw => V(Math.sin(yaw), 0, Math.cos(yaw));
  const Rt = yaw => V(-Math.cos(yaw), 0, Math.sin(yaw));
  const inv = () => (A.G && A.G.inv) || {};
  const has = id => (inv()[id] || 0) > 0;
  const take = (id, n = 1) => { const I = inv(); I[id] = Math.max(0, (I[id] || 0) - n); O.syncInv(); };
  const give = (id, n = 1) => { const Z = ZA(); if (Z.addItem) Z.addItem(id, n); else inv()[id] = (inv()[id] || 0) + n; O.syncInv(); };
  const fx = () => ZA().fx;
  const L = () => LAYOUT[A.map] || null;
  const armed = c => !!(ZA().MEL && ZA().MEL.cur && ZA().MEL.cur !== 'fists') || !!(c.P && c.P.arms && c.P.arms.cur);
  const holster = (c, then) => { if (armed(c) && ZA().equipMelee) { try { ZA().equipMelee('fists'); } catch { } c.later(then, 0.9); } else then(); };
  const busy = () => { try { return !!(window.ZA_ACT && ZA_ACT.posed && ZA_ACT.posed()); } catch { return false; } };

  // shared build materials
  const BM = {
    wood: new THREE.MeshStandardMaterial({ color: 0x6e5a48, roughness: 0.92 }),
    woodDark: new THREE.MeshStandardMaterial({ color: 0x4a3c30, roughness: 0.94 }),
    stone: new THREE.MeshStandardMaterial({ color: 0x8a8680, roughness: 0.95 }),
    stoneDark: new THREE.MeshStandardMaterial({ color: 0x4a4744, roughness: 0.95 }),
    char: new THREE.MeshStandardMaterial({ color: 0x1e1a17, roughness: 1 }),
    ash: new THREE.MeshStandardMaterial({ color: 0x6a6662, roughness: 1 }),
    ember: new THREE.MeshStandardMaterial({ color: 0x2a1408, roughness: 1, emissive: 0xff4a10, emissiveIntensity: 0 }),
    reed: new THREE.MeshStandardMaterial({ color: 0x6a7a3a, roughness: 0.8, side: THREE.DoubleSide }),
    cattail: new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.9 }),
    lily: new THREE.MeshStandardMaterial({ color: 0x3f6a2a, roughness: 0.5, side: THREE.DoubleSide }),
    lilyFlower: new THREE.MeshStandardMaterial({ color: 0xf2e8f0, roughness: 0.6 }),
    barrel: new THREE.MeshStandardMaterial({ color: 0x2e4a32, roughness: 0.55 }),
    drum: new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: 0.6, metalness: 0.5 }),
    rust: new THREE.MeshStandardMaterial({ color: 0x6a3a22, roughness: 0.85, metalness: 0.3 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xb08a3a, roughness: 0.35, metalness: 0.85 }),
    barrelWater: new THREE.MeshStandardMaterial({ color: 0x24383a, roughness: 0.05, metalness: 0.2 }),
    leafTree: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }),
    apple: new THREE.MeshStandardMaterial({ color: 0xc0281c, roughness: 0.4 }),
    mango: new THREE.MeshStandardMaterial({ color: 0xe8a028, roughness: 0.45 }),
    bramble: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
    berry: new THREE.MeshStandardMaterial({ color: 0x1e0c22, roughness: 0.25 }),
    shroomGood: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
    flame: null, soilDry: null, soilWet: null, water: null,
  };
  // the soil: furrows and clods on a canvas (dry: pale brown; wet: dark)
  const soilTex = (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#5a4434'; g.fillRect(0, 0, 128, 64);
    for (let i = 0; i < 1400; i++) { const v = 40 + Math.random() * 90; g.fillStyle = `rgba(${v},${v * 0.78},${v * 0.6},${0.3 + Math.random() * 0.5})`; const r = 0.6 + Math.random() * 1.8; g.beginPath(); g.arc(Math.random() * 128, Math.random() * 64, r, 0, 7); g.fill(); }
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(200,190,170,0.5)'; g.fillRect(Math.random() * 128, Math.random() * 64, 1, 1); }
    for (let r = 0; r < 3; r++) { const y = 10 + r * 22; const gr = g.createLinearGradient(0, y - 6, 0, y + 6); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(30,18,8,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, y - 6, 128, 12); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  BM.soilDry = new THREE.MeshStandardMaterial({ map: soilTex, roughness: 0.98, color: 0xc8b8a0 });
  BM.soilWet = new THREE.MeshStandardMaterial({ map: soilTex, roughness: 0.5, color: 0x6a5446 });
  const flameTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 104, 2, 32, 90, 60); gr.addColorStop(0, 'rgba(255,250,210,1)'); gr.addColorStop(0.25, 'rgba(255,190,70,0.95)'); gr.addColorStop(0.6, 'rgba(240,90,20,0.6)'); gr.addColorStop(1, 'rgba(120,20,0,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(32, 2); g.bezierCurveTo(52, 50, 64, 80, 52, 112); g.quadraticCurveTo(32, 128, 12, 112); g.bezierCurveTo(0, 80, 12, 50, 32, 2); g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  BM.flame = new THREE.MeshBasicMaterial({ map: flameTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false });
  BM.water = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, metalness: 0.05, transparent: true, opacity: 0.97, envMapIntensity: 0.4 });
  const fruitM = {}; const fruitMat = (crop, ripe) => fruitM[crop + ripe] ||= new THREE.MeshStandardMaterial({ color: ripe ? (crop === 'potato' ? 0xf4f2ea : CROPS[crop].col) : (crop === 'potato' ? 0xf4f2ea : 0x7aa84a), roughness: 0.45 });
  const merge = parts => { const out = []; for (const p of parts) { const q = p.index ? p.toNonIndexed() : p; if (q.attributes.uv) q.deleteAttribute('uv'); if (!q.attributes.color) { const n = q.attributes.position.count, c = new Float32Array(n * 3).fill(1); q.setAttribute('color', new THREE.BufferAttribute(c, 3)); } out.push(q); } return O.mergeGeo ? O.mergeGeo(out) : mergeG(out); };
  const tint = (g, col) => { g = g.index ? g.toNonIndexed() : g; if (g.attributes.uv) g.deleteAttribute('uv'); const n = g.attributes.position.count, c = new Float32Array(n * 3), cc = new THREE.Color(col); for (let i = 0; i < n; i++) { c[i * 3] = cc.r; c[i * 3 + 1] = cc.g; c[i * 3 + 2] = cc.b; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
  function mergeG(list) { let n = 0; for (const g of list) n += g.attributes.position.count; const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3); let o = 0;
    for (const g of list) { if (!g.attributes.normal) g.computeVertexNormals(); P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); C.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
    const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('color', new THREE.BufferAttribute(C, 3)); out.computeBoundingSphere(); return out; }
  const jitter = (g0, a, seed = 1) => { g0.deleteAttribute('normal'); if (g0.attributes.uv) g0.deleteAttribute('uv'); const g = mergeVertices(g0); const p = g.attributes.position; let s = seed; const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280) - 0.5; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + r() * a, p.getY(i) + r() * a, p.getZ(i) + r() * a); g.computeVertexNormals(); return g; };

  const vary = (g, amt, seed = 1) => { const c = g.attributes.color, p = g.attributes.position; if (!c) return g;
    for (let i = 0; i < c.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + amt * (Math.sin(x * 5.1 + seed) * Math.sin(z * 4.3 - seed) * 0.5 + Math.sin(y * 6.7 + seed * 2) * 0.3) + (y > 0.6 ? 0.1 : y < 0.2 ? -0.12 : 0); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); } return g; };
  // live things on this map (rebuilt with the map)
  let LIVE = null;   // { ponds, beds, barrels, fires, rods, bushes, trees, shrooms, dug: [] }
  const live = () => (LIVE && LIVE.W === W() ? LIVE : null);
  const keyOf = (k, i) => A.map + ':' + k + i;

  // ============================================================================================ BUILDING (onBuild per map)
  for (const map of Object.keys(LAYOUT)) A.onBuild(map, K => { try { build(K, LAYOUT[map]); } catch (e) { console.error('[outdoor] build', e); } });
  function build(K, Lay) {
    const Wd = K.W, mat4 = K.mat4, lvl = K.level;
    LIVE = { W: Wd, ponds: [], beds: [], barrels: [], fires: [], rods: [], bushes: [], trees: [], shrooms: [], dug: [], benchCan: null };
    const solid = (x, z, hx, hz, yaw, y1, surf, extra = {}) => { try { K.solid(x, z, hx, hz, yaw, y1, surf, 0, extra); } catch (e) { console.warn('[outdoor] solid', e); } };
    const X = (geo, mat, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0, sh = true) => K.xadd(geo, mat, mat4(x, y, z, ry, sx, sy, sz, rx, rz), sh);
    const UB = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const dyn = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; lvl.add(o); return o; };

    // ---- PONDS: still water in a soft muddy bank, rocks round it, reeds and cattails, lily pads
    for (const P of Lay.ponds) {
      const y0 = gy(P.x, P.z) + 0.035;
      const g = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), pa = g.attributes.position, cols = [];
      const deep = new THREE.Color(0x07130f), shal = new THREE.Color(P.kind === 'koi' ? 0x2a4844 : P.kind === 'oasis' ? 0x34483a : 0x23352a), c = new THREE.Color();
      for (let i = 0; i < pa.count; i++) { const r = Math.hypot(pa.getX(i), pa.getZ(i)); c.copy(deep).lerp(shal, Math.pow(r, 2.2)); cols.push(c.r, c.g, c.b); }
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      const water = new THREE.Mesh(g, BM.water); water.scale.set(P.rx, 1, P.rz); water.position.set(P.x, y0, P.z); water.receiveShadow = true; water.renderOrder = 1; lvl.add(water);
      Wd.waters ||= []; Wd.waters.push({ x0: P.x - P.rx, z0: P.z - P.rz, x1: P.x + P.rx, z1: P.z + P.rz, y: y0, mesh: water, od: 1 });
      Wd.regions ||= []; Wd.regions.push({ x0: P.x - P.rx * 0.8, z0: P.z - P.rz * 0.8, x1: P.x + P.rx * 0.8, z1: P.z + P.rz * 0.8, kind: 'water', step: 'water' });
      // you don't walk on it: low boxes over the water (the edge stays a bank you stand on)
      solid(P.x, P.z, P.rx * 0.86, P.rz * 0.5, 0, 0.9, 'water');
      solid(P.x, P.z, P.rx * 0.55, P.rz * 0.84, 0, 0.9, 'water');
      solid(P.x, P.z, P.rx * 0.74, P.rz * 0.72, 0, 0.9, 'water');
      if (P.rim === 'wall') {   // the koi pond: a low rendered wall with a stone coping you can sit on
        const n = 28; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, a2 = (i + 1) / n * Math.PI * 2, x = P.x + Math.cos((a + a2) / 2) * (P.rx + 0.18), z = P.z + Math.sin((a + a2) / 2) * (P.rz + 0.18), L2 = Math.hypot(Math.cos(a2) * P.rx - Math.cos(a) * P.rx, Math.sin(a2) * P.rz - Math.sin(a) * P.rz) + 0.05, yaw = Math.atan2(Math.cos(a2) * P.rx - Math.cos(a) * P.rx, Math.sin(a2) * P.rz - Math.sin(a) * P.rz) + Math.PI / 2;
          X(UB, BM.stone, x, 0, z, yaw, L2, 0.42, 0.3); X(UB, BM.stoneDark, x, 0.42, z, yaw, L2 + 0.02, 0.05, 0.38); solid(x, z, L2 / 2, 0.17, yaw, 0.47, 'concrete', { vault: true }); }
        water.position.y = 0.3; LIVE.ponds.push({ ...P, y: 0.3 });
        Wd.waters[Wd.waters.length - 1].y = 0.3;
      } else {
        for (let a = 0; a < Math.PI * 2; a += 0.5) K.paint(P.x + Math.cos(a) * (P.rx + 0.35), P.z + Math.sin(a) * (P.rz + 0.35), 0.9, 'mud', P.rim === 'stone' ? 0.16 : 0.24);
        LIVE.ponds.push({ ...P, y: y0 });
      }
      // rocks round the edge, gaps left where you fish from
      let s = (P.x * 13 + P.z * 7) | 0; const R = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
      const nRock = P.rim === 'wall' ? 0 : P.rim === 'stone' ? 14 : 7;
      for (let i = 0; i < nRock; i++) { const a = (i / nRock) * Math.PI * 2 + R() * 0.2; if (P.rim !== 'stone' && Math.cos(a * 3) > 0.55) continue; const sz = P.rim === 'stone' ? 0.28 + R() * 0.18 : 0.3 + R() * 0.35;
        try { K.rock(P.x + Math.cos(a) * (P.rx + 0.12), P.z + Math.sin(a) * (P.rz + 0.12), sz, { flat: 0.55, solid: false }); } catch { } }
      // reeds and cattails in clumps at the margins; lily pads (and a few flowers) on the water
      if (P.kind !== 'koi') {
        const reeds = [], tails = [];
        for (let k = 0; k < 5; k++) { const a = R() * Math.PI * 2, cx = P.x + Math.cos(a) * (P.rx - 0.25), cz = P.z + Math.sin(a) * (P.rz - 0.25);
          for (let i = 0; i < 9; i++) { const h = 0.7 + R() * 0.7, ox = (R() - 0.5) * 0.7, oz = (R() - 0.5) * 0.7, lean = (R() - 0.5) * 0.3, yaw = R() * 6;
            reeds.push(new THREE.PlaneGeometry(0.03, h).translate(0, h / 2, 0).rotateZ(lean).rotateY(yaw).translate(cx + ox, y0 - 0.02, cz + oz));
            if (i % 3 === 0) tails.push(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 6).translate(0, h - 0.08, 0).rotateZ(lean).rotateY(yaw).translate(cx + ox, y0 - 0.02, cz + oz)); } }
        K.xadd(merge(reeds.map(g => tint(g, 0xffffff))), BM.reed, mat4(0, 0, 0), false); K.xadd(merge(tails.map(g => tint(g, 0xffffff))), BM.cattail, mat4(0, 0, 0), false);
      }
      { const pads = [], fl = []; for (let i = 0; i < (P.kind === 'koi' ? 4 : 9); i++) { const a = R() * Math.PI * 2, r = 0.3 + R() * 0.55, x = P.x + Math.cos(a) * P.rx * r, z = P.z + Math.sin(a) * P.rz * r, s2 = 0.12 + R() * 0.12;
          pads.push(new THREE.CircleGeometry(s2, 10, 0.3, Math.PI * 2 - 0.3).rotateX(-Math.PI / 2).rotateY(R() * 6).translate(x, LIVE.ponds[LIVE.ponds.length - 1].y + 0.006, z)); if (R() < 0.3) fl.push(new THREE.ConeGeometry(0.04, 0.05, 6).translate(x, LIVE.ponds[LIVE.ponds.length - 1].y + 0.03, z)); }
        K.xadd(merge(pads.map(g => tint(g, 0xffffff))), BM.lily, mat4(0, 0, 0), false); if (fl.length) K.xadd(merge(fl.map(g => tint(g, 0xffffff))), BM.lilyFlower, mat4(0, 0, 0), false); }
      // koi: a few slow orange shapes under the surface
      if (P.kind === 'koi') { const koi = []; for (let i = 0; i < 5; i++) { const f = O.makeFish('carp'); f.material = new THREE.MeshStandardMaterial({ color: i % 2 ? 0xe86a1a : 0xf2f0e8, roughness: 0.4 }); f.rotation.set(Math.PI / 2, 0, 0); f.scale.setScalar(0.32); lvl.add(f); koi.push({ m: f, a: i * 1.3, r: 0.4 + (i % 3) * 0.3, sp: 0.15 + i * 0.03 }); } LIVE.koi = { list: koi, P }; }
    }

    // ---- GARDEN BEDS: a cedar-board raised bed, soil, plants
    Lay.beds.forEach(([x, z, yaw], i) => {
      const y = gy(x, z), hx = 1.1, hz = 0.45, h = 0.3, fw = F(yaw), rt = Rt(yaw);
      for (const s of [-1, 1]) { X(new THREE.BoxGeometry(hx * 2 + 0.1, h, 0.05).translate(0, h / 2, 0), BM.wood, x + fw.x * s * hz, y, z + fw.z * s * hz, yaw); X(new THREE.BoxGeometry(0.05, h, hz * 2).translate(0, h / 2, 0), BM.wood, x - rt.x * s * hx, y, z - rt.z * s * hx, yaw); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) X(new THREE.BoxGeometry(0.07, h + 0.05, 0.07).translate(0, (h + 0.05) / 2, 0), BM.woodDark, x - rt.x * sx * hx + fw.x * sz * hz, y, z - rt.z * sx * hx + fw.z * sz * hz, yaw);
      solid(x, z, hx + 0.03, hz + 0.03, yaw, y + h + 0.02, 'wood', { vault: true });
      const soil = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2 - 0.04, hz * 2 - 0.04).rotateX(-Math.PI / 2), BM.soilDry); soil.receiveShadow = true;
      dyn(soil, x, y + h - 0.04, z, yaw);
      LIVE.beds.push({ key: keyOf('b', i), x, z, yaw, y: y + h - 0.04, hx, hz, soil, plants: null, stage: -1 });
    });
    // ---- the potting bench: seeds in its drawer (search it), the watering can on top
    if (Lay.bench) { const [x, z, yaw] = Lay.bench, y = gy(x, z), fw = F(yaw), rt = Rt(yaw);
      X(new THREE.BoxGeometry(1.3, 0.05, 0.55).translate(0, 0.86, 0), BM.wood, x, y, z, yaw); X(new THREE.BoxGeometry(1.25, 0.04, 0.5).translate(0, 0.3, 0), BM.woodDark, x, y, z, yaw);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) X(new THREE.BoxGeometry(0.06, 0.88, 0.06).translate(0, 0.44, 0), BM.woodDark, x + rt.x * sx * 0.6 + fw.x * sz * 0.22, y, z + rt.z * sx * 0.6 + fw.z * sz * 0.22, yaw);
      X(new THREE.BoxGeometry(1.3, 0.5, 0.04).translate(0, 1.12, 0), BM.wood, x - fw.x * 0.26, y, z - fw.z * 0.26, yaw);   // the back board
      for (let k = 0; k < 3; k++) X(new THREE.CylinderGeometry(0.07, 0.05, 0.1, 10).translate(0, 0.05, 0), BM.rust, x + rt.x * (-0.45 + k * 0.16), y + 0.885, z + rt.z * (-0.45 + k * 0.16), 0, 1, 1, 1, 0, 0, false);   // clay pots
      solid(x, z, 0.66, 0.3, yaw, y + 0.9, 'wood', { vault: true });
      try { K.container('shed', x + fw.x * 0.05, z + fw.z * 0.05, y + 0.5, 'Potting bench', yaw, null, { fixed: [['seedCarrot', 1], ['seedTomato', 1], ['seedPotato', 1], ['seedPumpkin', 1]] }); } catch (e) { console.warn('[outdoor] bench', e); }
      const can = O.makeCan(); dyn(can, x + rt.x * 0.38, y + 0.885, z + rt.z * 0.38, yaw + 0.4); LIVE.benchCan = { key: keyOf('can', 0), m: can, x: x + rt.x * 0.38, z: z + rt.z * 0.38, y: y + 0.9 };
    }
    // ---- RAIN BARRELS: a ribbed green butt on a block stand, open under a mesh grille, a brass tap
    Lay.barrels.forEach(([x, z], i) => {
      const y = gy(x, z) + 0.2;
      X(new THREE.BoxGeometry(0.5, 0.2, 0.5).translate(0, 0.1, 0), BM.stone, x, y - 0.2, z);
      const prof = [[0, 0], [0.3, 0], [0.33, 0.05], [0.34, 0.4], [0.33, 0.75], [0.35, 0.8], [0.35, 0.86], [0.32, 0.86], [0.31, 0.12], [0, 0.12]].map(([a, b]) => new THREE.Vector2(a, b));
      X(new THREE.LatheGeometry(prof, 20), BM.barrel, x, y, z);
      for (const ry of [0.25, 0.55]) X(new THREE.TorusGeometry(0.345, 0.012, 4, 20).rotateX(Math.PI / 2), BM.barrel, x, y + ry, z, 0, 1, 1, 1, 0, 0, false);
      X(new THREE.CylinderGeometry(0.018, 0.018, 0.07, 6).rotateX(Math.PI / 2), BM.brass, x, y + 0.12, z + 0.36, 0, 1, 1, 1, 0, 0, false);
      solid(x, z, 0.36, 0.36, 0, y + 0.86, 'metal', { vault: true });
      const wd = new THREE.Mesh(new THREE.CircleGeometry(0.31, 20).rotateX(-Math.PI / 2), BM.barrelWater); dyn(wd, x, y + 0.2, z);
      LIVE.barrels.push({ key: keyOf('r', i), x, z, y, h0: y + 0.13, h1: y + 0.8, disc: wd, cap: 160 });
    });
    // ---- FIRE PITS: a ring of stones, charred logs in a tepee, ash; flames that come up when it's lit (or a burn barrel)
    Lay.fires.forEach(([x, z, barrel], i) => {
      const y = gy(x, z), fl = new THREE.Group(); fl.visible = false;
      if (barrel) {
        X(new THREE.CylinderGeometry(0.29, 0.29, 0.88, 18, 1, true).translate(0, 0.44, 0), BM.rust, x, y, z); X(new THREE.CylinderGeometry(0.29, 0.29, 0.02, 18).translate(0, 0.02, 0), BM.char, x, y, z);
        for (let k = 0; k < 6; k++) X(new THREE.CircleGeometry(0.03, 6), BM.char, x + Math.sin(k) * 0.291, y + 0.2 + (k % 3) * 0.1, z + Math.cos(k) * 0.291, k, 1, 1, 1, 0, 0, false);
        solid(x, z, 0.3, 0.3, 0, y + 0.9, 'metal');
        fl.position.set(x, y + 0.78, z);
      } else {
        for (let k = 0; k < 11; k++) { const a = k / 11 * Math.PI * 2; X(jitter(new THREE.DodecahedronGeometry(0.13, 1), 0.035, k + 3), BM.stone, x + Math.cos(a) * 0.55, y + 0.06, z + Math.sin(a) * 0.55, a, 1, 0.75, 1.2); }
        X(new THREE.CircleGeometry(0.48, 16).rotateX(-Math.PI / 2), BM.ash, x, y + 0.02, z, 0, 1, 1, 1, 0, 0, false);
        for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; X(new THREE.CylinderGeometry(0.035, 0.045, 0.6, 6).translate(0, 0.3, 0), BM.char, x + Math.cos(a) * 0.2, y + 0.02, z + Math.sin(a) * 0.2, 0, 1, 1, 1, Math.sin(a) * 0.55, -Math.cos(a) * 0.55); }
        solid(x, z, 0.62, 0.62, 0, y + 0.22, 'concrete', { vault: true });
        // two log seats
        for (const a of [0.6, 2.9]) { const lx = x + Math.cos(a) * 1.75, lz = z + Math.sin(a) * 1.75; X(new THREE.CylinderGeometry(0.17, 0.17, 1.3, 10).rotateZ(Math.PI / 2), K.MAT.bark || BM.woodDark, lx, y + 0.17, lz, -a); solid(lx, lz, 0.65, 0.18, -a + Math.PI / 2, y + 0.34, 'wood', { vault: true }); }
        fl.position.set(x, y + 0.04, z);
      }
      const emb = new THREE.Mesh(new THREE.CircleGeometry(barrel ? 0.26 : 0.3, 14).rotateX(-Math.PI / 2), BM.ember.clone()); emb.position.y = 0.01; fl.add(emb);
      for (let k = 0; k < 3; k++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.75).translate(0, 0.36, 0), BM.flame); p.rotation.y = k * Math.PI / 3; fl.add(p); }
      lvl.add(fl);
      LIVE.fires.push({ key: keyOf('f', i), x, z, y: barrel ? y + 0.8 : y + 0.1, barrel: !!barrel, fl, emb, until: 0, lit: false });
    });
    // ---- a FISHING ROD leaning by each pond (yours for the taking)
    Lay.rods.forEach(([x, z, yaw0], i) => { const pd = Lay.ponds[0], yaw = pd ? Math.atan2(x - pd.x, z - pd.z) : yaw0, y = gy(x, z), r = O.makeRod(); r.position.set(x, y + 0.02, z); r.quaternion.setFromUnitVectors(UPV, V(Math.sin(yaw) * 0.32, 1, Math.cos(yaw) * 0.32).normalize()); lvl.add(r);
      X(new THREE.CylinderGeometry(0.045, 0.05, 1.1, 8).translate(0, 0.55, 0), K.MAT.bark || BM.woodDark, x + Math.sin(yaw) * 0.42, y, z + Math.cos(yaw) * 0.42);   // the post it leans on
      X(new THREE.CylinderGeometry(0.13, 0.11, 0.26, 12, 1, true).translate(0, 0.13, 0), BM.drum, x - Math.sin(yaw) * 0.1 + Math.cos(yaw) * 0.35, y, z - Math.cos(yaw) * 0.1 - Math.sin(yaw) * 0.35);   // the bait bucket
      solid(x + Math.sin(yaw) * 0.42, z + Math.cos(yaw) * 0.42, 0.06, 0.06, 0, y + 1.1, 'wood');
      LIVE.rods.push({ key: keyOf('rod', i), x, z, y: y + 0.9, m: r }); });
    // ---- BRAMBLES: a mound of blackberry canes, the ripe berries on it
    Lay.bushes.forEach(([x, z], i) => { const y = gy(x, z), parts = [], br = [];
      let s = i * 31 + 7; const R = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
      for (let k = 0; k < 6; k++) { const a = R() * 6.28, r = R() * 0.45, sz = 0.35 + R() * 0.25; parts.push(vary(tint(jitter(new THREE.IcosahedronGeometry(sz, 2), 0.1, k + i * 9).scale(1, 0.75, 1).translate(Math.cos(a) * r, sz * 0.75, Math.sin(a) * r), [0x3e5a2e, 0x4a6634, 0x34502a][k % 3]), 0.35, k)); }
      { const bm = new THREE.Mesh(merge(parts), BM.bramble); bm.castShadow = true; bm.receiveShadow = true; dyn(bm, x, y, z); LIVE.bushMeshes = (LIVE.bushMeshes || []).concat(bm); }
      for (let k = 0; k < 26; k++) { const a = R() * 6.28, h = 0.25 + R() * 0.65, r = (0.55 + R() * 0.2) * (1 - Math.max(0, h - 0.55) * 0.9); br.push(new THREE.SphereGeometry(0.022, 6, 5).translate(Math.cos(a) * r, h, Math.sin(a) * r)); }
      const berries = new THREE.Mesh(merge(br), BM.berry); dyn(berries, x, y, z);
      solid(x, z, 0.55, 0.55, 0, y + 0.9, 'dirt', { vault: true });
      LIVE.bushes.push({ key: keyOf('bush', i), x, z, y, m: berries }); });
    // ---- FRUIT TREES: a trunk and limbs, a round crown that shakes, apples (or mangoes) in it
    Lay.trees.forEach(([x, z, kind], i) => { const y = gy(x, z);
      X(new THREE.CylinderGeometry(0.1, 0.17, 2.5, 8).translate(0, 1.25, 0), K.MAT.bark || BM.woodDark, x, y, z);
      for (let k = 0; k < 3; k++) X(new THREE.CylinderGeometry(0.045, 0.075, 1.3, 6).translate(0, 0.65, 0), K.MAT.bark || BM.woodDark, x, y + 2.1, z, k * 2.1, 1, 1, 1, 0.7, 0);
      solid(x, z, 0.2, 0.2, 0, y + 3.2, 'wood');
      const crown = new THREE.Group(); crown.position.set(x, y + 2.35, z); lvl.add(crown);
      const leaves = []; let s = i * 17 + 3; const R = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
      const lc = kind === 'mango' ? [0x2a4a24, 0x34562a, 0x22401e] : [0x45602e, 0x506a34, 0x3a5228];
      for (let k = 0; k < 12; k++) { const a = R() * 6.28, r = 0.3 + R() * 1.05, sz = 0.5 + R() * 0.35; leaves.push(vary(tint(jitter(new THREE.IcosahedronGeometry(sz, 2), 0.13, k + i * 5).scale(1, 0.8, 1).translate(Math.cos(a) * r, 0.5 + R() * 0.8 - r * 0.15, Math.sin(a) * r), lc[k % 3]), 0.5, k + 9)); }
      const cm = new THREE.Mesh(merge(leaves), BM.leafTree); cm.castShadow = true; crown.add(cm);
      const N = 10, fruit = new THREE.InstancedMesh(new THREE.SphereGeometry(kind === 'mango' ? 0.06 : 0.045, 8, 6).scale(kind === 'mango' ? 0.8 : 1, kind === 'mango' ? 1.25 : 0.92, kind === 'mango' ? 0.8 : 1), kind === 'mango' ? BM.mango : BM.apple, N);
      fruit.castShadow = true; fruit.frustumCulled = false; lvl.add(fruit);
      const F2 = []; for (let k = 0; k < N; k++) { const a = k * 2.39, r = 0.9 + R() * 0.45, h = 0.15 + R() * 1.1; F2.push({ lx: Math.cos(a) * r, ly: h - 0.05, lz: Math.sin(a) * r, st: 'tree', p: V(), v: V() }); }
      LIVE.trees.push({ key: keyOf('tree', i), x, z, y, kind, crown, fruit, F: F2, shake: 0, item: kind === 'mango' ? 'mango' : 'apple' }); });
    // ---- MUSHROOM PATCHES: chanterelles (golden funnels) or the white ones (a cap, a ring, a bulb at the foot)
    Lay.shrooms.forEach(([x, z, bad], i) => { const y = gy(x, z), parts = []; let s = i * 13 + 5; const R = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
      for (let k = 0; k < 7; k++) { const a = R() * 6.28, r = R() * 0.35, ox = Math.cos(a) * r, oz = Math.sin(a) * r, sc = 0.7 + R() * 0.6;
        if (bad) { parts.push(tint(new THREE.CylinderGeometry(0.012 * sc, 0.016 * sc, 0.1 * sc, 6).translate(ox, 0.05 * sc, oz), 0xf2f0e8), tint(new THREE.SphereGeometry(0.04 * sc, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1).translate(ox, 0.095 * sc, oz), 0xf6f4ee), tint(new THREE.CylinderGeometry(0.02 * sc, 0.016 * sc, 0.008, 8).translate(ox, 0.07 * sc, oz), 0xe8e6de), tint(new THREE.SphereGeometry(0.02 * sc, 6, 4).translate(ox, 0.008, oz), 0xe8e4da)); }
        else { parts.push(tint(new THREE.CylinderGeometry(0.03 * sc, 0.01 * sc, 0.06 * sc, 8, 1, true).translate(ox, 0.06 * sc, oz), 0xe8a830), tint(new THREE.CylinderGeometry(0.009 * sc, 0.012 * sc, 0.04 * sc, 5).translate(ox, 0.02 * sc, oz), 0xe0b048)); } }
      const m = new THREE.Mesh(merge(parts), BM.shroomGood); m.castShadow = true; dyn(m, x, y, z);
      LIVE.shrooms.push({ key: keyOf('sh', i), x, z, y, bad: !!bad, m }); });
    if (Lay.jungleFire) LIVE.jfire = { key: keyOf('jf', 0), x: Lay.jungleFire[0], z: Lay.jungleFire[1], y: 0.3, lit: true, always: true };
    // no grass blades through the water, the soil or the fire
    { const prev = Wd.grassFn, ponds = LIVE.ponds, beds = LIVE.beds, fires = LIVE.fires;
      Wd.grassFn = (x, z) => {
        for (const P of ponds) if (Math.pow((x - P.x) / (P.rx + 0.35), 2) + Math.pow((z - P.z) / (P.rz + 0.35), 2) < 1) return 0;
        for (const B of beds) { const dx = x - B.x, dz = z - B.z, c = Math.cos(B.yaw), sn = Math.sin(B.yaw); if (Math.abs(dx * c - dz * sn) < B.hx + 0.1 && Math.abs(dx * sn + dz * c) < B.hz + 0.1) return 0; }
        for (const Fp of fires) if (Math.hypot(x - Fp.x, z - Fp.z) < 0.8) return 0;
        return prev ? prev(x, z) : null;
      }; }
    // what's been picked / taken / planted already this run (a reloaded save)
    LIVE.applied = false;
  }

  // ============================================================================================ SAVED STATE → THE WORLD
  function applySaved() {
    const Lv = live(); if (!Lv || Lv.applied || !A.G || A.G.state === 'title') return;
    Lv.applied = true;
    const s = O.save();
    for (const R of Lv.rods) if (s.took[R.key]) R.m.visible = false;
    if (Lv.benchCan && s.took[Lv.benchCan.key]) Lv.benchCan.m.visible = false;
    // dug beds by your safehouse
    for (let i = 0; i < s.dug.length; i++) { const d = s.dug[i]; if (d.m === A.map) makeDug(d, 'dug' + i); }
    for (const B of allBeds()) bedVisual(B, true);
    growTick(0, true);
  }
  const allBeds = () => { const Lv = live(); return Lv ? [...Lv.beds, ...Lv.dug] : []; };
  const bedState = B => { const s = O.save(); return s.beds[B.key] ||= { c: null, g: 0, w: 0, t: O.gameHours() }; };

  // a bed dug in the safehouse yard: a low mound of turned earth (no frame)
  function makeDug(d, key) {
    const Lv = live(); if (!Lv) return null;
    const y = gy(d.x, d.z) + 0.06;
    const g = new THREE.BoxGeometry(2.0, 0.12, 0.8, 8, 1, 3); { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, p.getY(i) - Math.pow(Math.abs(p.getZ(i)) / 0.4, 2) * 0.05 - Math.pow(Math.abs(p.getX(i)) / 1.0, 4) * 0.04); g.computeVertexNormals(); }
    const soil = new THREE.Mesh(g, BM.soilDry); soil.position.set(d.x, y - 0.06, d.z); soil.rotation.y = d.yaw; soil.receiveShadow = true; A.scene.add(soil);
    const B = { key: A.map + ':' + key, x: d.x, z: d.z, yaw: d.yaw, y: y, hx: 1.0, hz: 0.4, soil, plants: null, stage: -1, dug: true };
    Lv.dug.push(B); A.refresh(); return B;
  }

  // ============================================================================================ GROWING (every second)
  let growT = 0;
  function growTick(dt, force = false) {
    if (!force && (growT -= dt) > 0) return; growT = 1;
    const Lv = live(); if (!Lv || !A.G) return;
    const now = O.gameHours(), rain = (W().rain || 0), s = O.save();
    for (const B of allBeds()) {
      const st = bedState(B), dh = clamp(now - (st.t ?? now), 0, 72); st.t = now;
      if (rain > 0.12) st.w = 1; else st.w = clamp(st.w - dh / 24, 0, 1);
      if (st.c && st.g < 1) st.g = clamp(st.g + dh / CROPS[st.c].hours * (st.w > 0.12 ? 1 : 0.4), 0, 1);
      bedVisual(B);
    }
    for (const R of Lv.barrels) { const k = s.barrels[R.key] ??= 40, dh = clamp(now - (R.t ?? now), 0, 72); R.t = now; if (rain > 0.05) s.barrels[R.key] = Math.min(R.cap, k + rain * 34 * dh); barrelVisual(R); }
    for (const Bu of Lv.bushes) { const t = s.picked[Bu.key]; Bu.m.visible = !(t != null && now - t < 18); }
    for (const Sh of Lv.shrooms) { const t = s.picked[Sh.key]; Sh.m.visible = !(t != null && now - t < 22); }
    for (const Fp of Lv.fires) if (Fp.lit && now > Fp.until) setFire(Fp, false);
  }
  const stageOf = g => g < 0.12 ? 0 : g < 0.42 ? 1 : g < 1 ? 2 : 3;
  function bedVisual(B, force = false) {
    const st = bedState(B);
    const wet = st.w > 0.12; if (B.soil.material !== (wet ? BM.soilWet : BM.soilDry)) B.soil.material = wet ? BM.soilWet : BM.soilDry;
    const stage = st.c ? stageOf(st.g) : -1, key = st.c + ':' + stage;
    if (!force && B.vk === key) { if (B.plants && stage >= 0) growScale(B, st); return; }
    B.vk = key;
    if (B.plants) { for (const m of B.plants.meshes) m.removeFromParent(); B.plants = null; }
    if (!st.c) return;
    const pg = O.plantGeo(st.c, stage), n = st.c === 'pumpkin' ? 2 : 6, g = new THREE.Group(); g.position.set(B.x, B.y, B.z); g.rotation.y = B.yaw;
    const meshes = [];
    const spots = st.c === 'pumpkin' ? [[-0.5, 0], [0.5, 0]] : [[-0.7, -0.2], [0, -0.2], [0.7, -0.2], [-0.7, 0.2], [0, 0.2], [0.7, 0.2]];
    const lm = pg.leaf ? new THREE.InstancedMesh(pg.leaf, M.leaf, n) : null, fm = pg.fruit ? new THREE.InstancedMesh(pg.fruit, fruitMat(st.c, stage === 3), n) : null;
    for (const m of [lm, fm]) if (m) { m.castShadow = !mobile(); g.add(m); meshes.push(m); }
    A.scene.add(g); meshes.push(g);
    B.plants = { g, lm, fm, spots, n, meshes };
    growScale(B, st);
  }
  const mtx = new THREE.Matrix4(), qY = new THREE.Quaternion(), sV = V();
  function growScale(B, st) {
    const P = B.plants; if (!P) return;
    const stage = stageOf(st.g), within = stage === 0 ? st.g / 0.12 : stage === 1 ? (st.g - 0.12) / 0.3 : stage === 2 ? (st.g - 0.42) / 0.58 : 1;
    const k = 0.75 + 0.25 * clamp(within, 0, 1), sig = Math.round(k * 40);
    if (P.sig === sig) return; P.sig = sig;
    for (let i = 0; i < P.n; i++) { const [lx, lz] = P.spots[i]; qY.setFromAxisAngle(UPV, i * 2.1 + B.x); const s2 = k * (0.88 + ((i * 37) % 10) * 0.025); mtx.compose(sV.set(lx, 0, lz), qY, V(s2, s2, s2)); if (P.lm) P.lm.setMatrixAt(i, mtx); if (P.fm) P.fm.setMatrixAt(i, mtx); }
    if (P.lm) P.lm.instanceMatrix.needsUpdate = true; if (P.fm) P.fm.instanceMatrix.needsUpdate = true;
  }
  function barrelVisual(R) { const s = O.save(), k = clamp((s.barrels[R.key] ?? 40) / R.cap, 0, 1); R.disc.position.y = lerp(R.h0, R.h1, k); R.disc.visible = k > 0.02; }

  // ============================================================================================ FIRES
  let fireLight = null;
  function setFire(Fp, on, quiet = false) {
    Fp.lit = on; if (Fp.fl) Fp.fl.visible = on;
    if (on) Fp.until = O.gameHours() + 4;
    if (Fp.emb) Fp.emb.material.emissiveIntensity = on ? 1.6 : 0;
    if (!quiet) O.send('fire', { key: Fp.key, on: on ? 1 : 0 });
  }
  O.LISTEN.fire = e => { const Lv = live(); if (!Lv) return; const Fp = Lv.fires.find(f => f.key === e.key); if (Fp) setFire(Fp, !!e.on, true); };
  let fxT = 0;
  function fireTick(dt) {
    const Lv = live(); if (!Lv) return;
    const P = A.P; if (!P) return;
    let best = null, bd = 30;
    for (const Fp of Lv.fires) { if (!Fp.lit) continue; const d = Math.hypot(P.s.pos.x - Fp.x, P.s.pos.z - Fp.z); if (d < bd) { bd = d; best = Fp; }
      if (d < 45) { const t = performance.now() * 0.001; Fp.fl.children.forEach((c, k) => { if (k) c.scale.set(1 + Math.sin(t * 7 + k) * 0.08, 0.85 + Math.sin(t * 11 + k * 2) * 0.12 + Math.random() * 0.06, 1); }); Fp.emb.material.emissiveIntensity = 1.3 + Math.sin(t * 3) * 0.3; } }
    if (best && !fireLight) { fireLight = new THREE.PointLight(0xff8a3a, 0, 9, 2); A.world.addLight(fireLight); }
    if (fireLight) { if (best) { fireLight.position.set(best.x, best.y + 0.6, best.z); fireLight.intensity = 2.4 + Math.random() * 0.7; } else fireLight.intensity = 0; }
    if ((fxT -= dt) <= 0 && best && bd < 30) { fxT = mobile() ? 0.45 : 0.2; const f = fx(); if (f) { try { if (f.flames && (!mobile() || Math.random() < 0.5)) f.flames(v1.set(best.x, best.y + 0.15, best.z), 0.25, 1); if (f.smokePuff && Math.random() < 0.35) f.smokePuff(v1.set(best.x, best.y + 0.9, best.z), 1, 0.45, 0.6); } catch { } }
      if (A.SND && A.SND.fireLoop && bd < 25) try { A.SND.fireLoop(v1.set(best.x, best.y, best.z), 0.55); } catch { } }
  }

  // ============================================================================================ THE STRINGER (your catch on your belt)
  let myStr = null, strN = -1, strT = 0;
  function stringerTick(dt) {
    const P = A.P; if (!P || !P.s) return;
    const sps = []; for (const sp of Object.keys(FISH)) { const n = inv()['fish_' + sp] || 0; for (let i = 0; i < n && sps.length < 3; i++) sps.push(sp); }
    const total = O.RAW_FISH.reduce((s, id) => s + (inv()[id] || 0), 0);
    if (!myStr && sps.length) { myStr = O.makeStringer(); A.scene.add(myStr); }
    if (myStr) O.updateStringer(myStr, P.s, P.alive && A.G.state !== 'title' && !(ZA().DRIVE && ZA().DRIVE.active && ZA().DRIVE.active()) ? sps : [], dt);
    strT -= dt;
    if (total !== strN) { strN = total; strT = 8; O.send('str', { n: total }); }
    else if (strT <= 0) { strT = 8; if (total > 0) O.send('str', { n: total }); }
  }

  // ============================================================================================ FISHING
  // where you can fish from: round the ponds, along the jungle river's banks and the beach
  function inWater(x, z) {
    const Lv = live(); if (!Lv) return null;
    for (const P of Lv.ponds) if (Math.pow((x - P.x) / P.rx, 2) + Math.pow((z - P.z) / P.rz, 2) < 0.86) return { kind: P.kind, y: P.y };
    if (A.map === 'jungle') { if (z > -86 && z < 112 && Math.abs(x - RX(z)) < 4.6) return { kind: 'river', y: -0.55 }; if (z > 113 && Math.abs(x) < 130 && gy(x, z) < -0.5) return { kind: 'sea', y: -0.56 }; }
    return null;
  }
  function fishPoints() {
    const out = [], Lv = live(); if (!Lv) return out;
    const add = (x, z, yaw, kind) => {
      const fw = F(yaw); let maxD = 0; for (let d = 1.2; d < 16; d += 0.4) { if (inWater(x + fw.x * d, z + fw.z * d)) maxD = d; else if (maxD) break; }
      if (maxD < 1.6) return;
      if (A.world.walkable && !A.world.walkable(x, z)) return;
      out.push({ x, z, y: 1.0, yaw, floorY: gy(x, z), kind, maxD });
    };
    for (const P of Lv.ponds) { const n = Math.max(6, Math.round((P.rx + P.rz) * 1.2)); for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * Math.PI * 2, x = P.x + Math.cos(a) * (P.rx + (P.rim === 'wall' ? 0.75 : 0.65)), z = P.z + Math.sin(a) * (P.rz + (P.rim === 'wall' ? 0.75 : 0.65)); add(x, z, Math.atan2(P.x - x, P.z - z), P.kind); } }
    if (A.map === 'jungle') {
      const swimZ = [68, -28, 30, 84];
      for (let z = -78; z <= 116; z += 11) { if (swimZ.some(q => Math.abs(q - z) < 5)) continue; for (const sd of [-1, 1]) for (const d of [6.6, 7.0, 7.4, 7.9]) { const x = RX(z) + sd * d; if (gy(x, z) > -0.32 && (!A.world.walkable || A.world.walkable(x, z))) { add(x, z, sd > 0 ? -Math.PI / 2 : Math.PI / 2, 'river'); break; } } }
      for (let x = -110; x <= 110; x += 14) { if (Math.abs(x - 40) < 8 || Math.abs(x - RX(118)) < 10) continue; let best = null; for (let z = 106; z <= 121; z += 0.5) { if (gy(x, z) > -0.45 && (!A.world.walkable || A.world.walkable(x, z))) best = z; else if (best != null) break; } if (best != null) add(x, best, 0, 'sea'); }
    }
    return out;
  }
  const FS = { st: 'idle', t: 0, wait: 0, pitch: 0.95, bob: V(), from: V(), to: V(), nib: 0, sp: null, rod: null, line: null, bobM: null, ring: null, ringT: 9, held: null, heldT: 0, sendT: 0, early: 0 };
  const rodSt = () => ({ idle: 0, ready: 1, cast: 2, wait: 3, bite: 4, fight: 4, land: 1 }[FS.st] || 0);
  function ensureRod() {
    if (FS.rod) return;
    FS.rod = O.makeRod(); FS.line = O.makeLine(); FS.bobM = O.makeBobber(); FS.bobM.visible = false; FS.rod.visible = false;
    FS.ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 28).rotateX(-Math.PI / 2), M.ring.clone()); FS.ring.visible = false;
    A.scene.add(FS.rod, FS.line, FS.bobM, FS.ring);
  }
  function ripple(p, s = 1) { FS.ring.position.set(p.x, p.y + 0.01, p.z); FS.ringT = 0; FS.ringS = s; FS.ring.visible = true; }
  function hookFish(kind) { const tab = WATERS[kind] || WATERS.pond, tot = tab.reduce((s, r) => s + r[1], 0); let r = Math.random() * tot; for (const [id, w] of tab) { r -= w; if (r <= 0) return id; } return tab[0][0]; }
  function rodTick(c, dt) {
    const S = c.S; if (!FS.rod || !S) return;
    FS.t += dt;
    let want = 0.95;
    if (FS.st === 'cast') want = FS.t < 0.5 ? 2.15 : 0.45;
    else if (FS.st === 'wait') want = 0.45 + Math.sin(FS.t * 1.2) * 0.02 - FS.nib * 0.08;
    else if (FS.st === 'bite') want = 0.32 + Math.sin(FS.t * 28) * 0.05;
    else if (FS.st === 'fight') want = 1.05 + Math.sin(FS.t * 9) * 0.08;
    else if (FS.st === 'land') want = 1.25;
    FS.pitch = lerp(FS.pitch, want, Math.min(1, dt * (FS.st === 'cast' ? (FS.t < 0.5 ? 7 : 16) : 6)));
    const tip = v2; O.placeRod(FS.rod, S, FS.pitch, tip);
    // the float: flies out on the cast, rides the ripples, dips on a nibble, goes under on a bite
    const wy = FS.wy;
    if (FS.st === 'cast' && FS.t >= 0.5) { const k = clamp((FS.t - 0.5) / 0.85, 0, 1); FS.bob.lerpVectors(FS.from, FS.to, k); FS.bob.y = lerp(FS.from.y, wy, k) + Math.sin(k * Math.PI) * (1.2 + FS.to.distanceTo(FS.from) * 0.12); }
    else if (FS.st === 'wait') { FS.bob.copy(FS.to); FS.bob.y = wy + Math.sin(FS.t * 1.6) * 0.008 - FS.nib * 0.035; }
    else if (FS.st === 'bite') { FS.bob.copy(FS.to); FS.bob.x += Math.sin(FS.t * 9) * 0.05; FS.bob.y = wy - 0.09 - Math.sin(FS.t * 20) * 0.02; }
    else if (FS.st === 'fight') { FS.bob.lerp(v3.copy(tip).setY(wy), dt * 0.12); FS.bob.y = wy - 0.05; }
    else if (FS.st === 'ready' || FS.st === 'land') { FS.bob.lerp(v3.copy(tip).addScaledVector(UPV, -0.45), Math.min(1, dt * 6)); }
    const out = FS.st === 'wait' || FS.st === 'bite' || FS.st === 'fight' || (FS.st === 'cast' && FS.t >= 0.5);
    FS.bobM.visible = FS.st !== 'idle' && !(FS.st === 'cast' && FS.t < 0.5);
    FS.bobM.position.copy(FS.bob);
    const end = FS.st === 'cast' && FS.t < 0.5 ? v3.copy(tip).addScaledVector(UPV, -0.45) : FS.bob;
    O.lineTo(FS.line, tip, end, out ? Math.min(0.7, tip.distanceTo(end) * 0.06) * (FS.st === 'bite' || FS.st === 'fight' ? 0.12 : 1) : 0.02);
    if (FS.ring.visible) { FS.ringT += dt; const k = FS.ringT / 1.4; FS.ring.scale.setScalar(0.05 + k * 0.6 * (FS.ringS || 1)); FS.ring.material.opacity = 0.5 * (1 - k); if (k >= 1) FS.ring.visible = false; }
    // tell the others (a few times a second while the float moves; now and then when it sits)
    if ((FS.sendT -= dt) <= 0) { FS.sendT = FS.st === 'cast' || FS.st === 'bite' || FS.st === 'fight' ? 0.2 : 1; O.send('rod', { s: rodSt(), b: [+FS.bob.x.toFixed(2), +FS.bob.y.toFixed(2), +FS.bob.z.toFixed(2)], p: +FS.pitch.toFixed(2) }); }
  }
  function rodAway() { FS.st = 'idle'; if (FS.rod) { FS.rod.visible = false; FS.line.visible = false; FS.bobM.visible = false; FS.ring.visible = false; } O.send('rod', { s: 0 }); }

  A.registerSpot({
    id: 'od.fish', map: ['maple', 'desert', 'prison', 'stadium', 'jungle'], radius: 1.6,
    where: () => fishPoints(),
    label: c => ({ pond: 'Fish the pond', oasis: 'Fish the pond', moat: 'Fish the pond', koi: 'Fish the koi pond', river: 'Fish the river', sea: 'Cast into the sea' }[c.rec.kind] || 'Go fishing'),
    sub: c => { const h = c.G.hour || 12, prime = (h > 5 && h < 9) || (h > 17 && h < 21); return prime ? 'they\'re biting — dawn and dusk are best' : (c.world.rain || 0) > 0.2 ? 'rain on the water: the fish come up' : 'cast out, watch the float, strike when it goes under'; },
    canUse: (G, P, c) => has('rod') && !busy() ? true : false,
    use(c) {
      ensureRod();
      const I = c.spot, yaw = I.yaw, fw = F(yaw), rt = Rt(yaw);
      FS.kind = I.rec.kind; FS.maxD = I.rec.maxD; FS.wy = (inWater(I.x + fw.x * Math.min(1.6, I.rec.maxD), I.z + fw.z * Math.min(1.6, I.rec.maxD)) || { y: 0 }).y;
      const start = () => {
        FS.st = 'ready'; FS.t = 0; FS.nib = 0; FS.pitch = 1.3; FS.bob.copy(c.S.pos).setY(c.S.pos.y + 1);
        const cast = () => {
          if (FS.st !== 'ready') return;
          FS.st = 'cast'; FS.t = 0;
          const d = clamp(rnd(FS.maxD * 0.55, FS.maxD) , 1.5, 14), side = rnd(-0.25, 0.25);
          FS.to.set(I.x + fw.x * d + rt.x * side * d, FS.wy, I.z + fw.z * d + rt.z * side * d);
          if (!inWater(FS.to.x, FS.to.z)) FS.to.set(I.x + fw.x * d, FS.wy, I.z + fw.z * d);
          c.sound('act/j_reel', c.S.pos, { gain: 0.35, rate: 1.8, ref: 2 });
          c.later(() => { if (FS.st !== 'cast') return; O.placeRod(FS.rod, c.S, FS.pitch, FS.from); c.sound('act/j_ropeslide', c.S.pos, { gain: 0.25, rate: 2.2 }); }, 0.5);
          c.later(() => { if (FS.st !== 'cast') return; FS.st = 'wait'; FS.t = 0; FS.early = 0;
            const h = c.G.hour || 12, prime = (h > 5 && h < 9) || (h > 17 && h < 21), rain = (c.world.rain || 0) > 0.2;
            FS.wait = rnd(4, 11) * (prime ? 0.6 : 1) * (rain ? 0.75 : 1);
            c.sound('act/j_plop', FS.to, { n: 2, gain: 0.6, ref: 4 }); ripple(FS.to, 1.2); const f = fx(); if (f && f.splash) try { f.splash(v1.copy(FS.to), 0, 1.2, 0, 5, 0.6); } catch { } }, 1.35);
          c.noise(c.S.pos, 2);
        };
        const strike = () => {
          FS.st = 'fight'; FS.t = 0; c.sound('act/j_ropeslide', c.S.pos, { gain: 0.5, rate: 1.6 });
          const sp = FS.sp;
          c.later(() => c.minigame(host => reelGame(host, sp, c), { title: sp === 'boot' || sp === 'can' ? 'Something\'s on…' : 'Fish on! Reel it in' }).then(res => landed(res, sp)), 0.3);
        };
        const landed = (res, sp) => {
          if (!h.on) return;
          if (!res || !res.ok) { FS.st = 'ready'; FS.t = 0; c.think(res && res.snap ? 'The line snapped!' : 'It got away…', 2); c.sound('act/j_plop', FS.to, { n: 2, gain: 0.5 }); return; }
          FS.st = 'land'; FS.t = 0;
          if (sp === 'boot' || sp === 'can') { c.toast(sp === 'boot' ? 'An old rubber boot. Great.' : 'A rusty can. Back in the water? No — litter.', 'grey', 'fish'); c.later(() => { if (FS.st === 'land') FS.st = 'ready'; }, 1.5); return; }
          const Fd = FISH[sp], kg = rnd(Fd.kg[0], Fd.kg[1]);
          give('fish_' + sp, 1); syncCount();
          c.toast(`${Fd.name} — ${kg.toFixed(kg < 1 ? 2 : 1)} kg! Cook it on a campfire`, 'good', 'fish');
          if (kg > Fd.kg[1] * 0.8) c.think('Look at the size of it!', 2);
          O.send('catch', { sp, kg: +kg.toFixed(2) });
          // hold it up: the fish in your right hand, the rod in your left for a moment
          if (FS.held) FS.held.removeFromParent();
          FS.held = O.makeFish(sp); A.scene.add(FS.held); FS.heldT = 2.6;
          c.sound('act/j_slosh', c.S.pos, { gain: 0.35, rate: 1.4 });
          c.later(() => { if (FS.st === 'land') FS.st = 'ready'; }, 2.6);
        };
        const h = c.pose('stand', {
          at: { x: I.x, z: I.z, y: 1.0, yaw, floorY: I.floorY }, pivot: { x: I.x, z: I.z }, stand: { x: I.x - fw.x * 0.4, z: I.z - fw.z * 0.4 },
          prompt: () => FS.st === 'ready' ? { label: 'Cast', sub: c.touch ? 'tap to cast · move to put the rod away' : 'E to cast · walk off to put the rod away', go: cast }
            : FS.st === 'cast' ? { label: 'Casting…', sub: '', go: () => { } }
            : FS.st === 'wait' ? { label: FS.nib > 0.2 ? 'Nibble… wait for it' : 'Watch the float', sub: 'strike when it\'s pulled under', go: () => {
                if (FS.nib > 0.2 || FS.t > FS.wait * 0.5) { FS.st = 'ready'; FS.t = 0; c.think(FS.nib > 0.2 ? 'Too early — it let go.' : 'Reeled in. Nothing yet.', 1.6); c.sound('act/j_reel', c.S.pos, { gain: 0.5, ref: 2 }); return; }
                FS.st = 'ready'; FS.t = 0; c.sound('act/j_reel', c.S.pos, { gain: 0.5, ref: 2 }); } }
            : FS.st === 'bite' ? { label: 'STRIKE!', sub: 'now — it\'s on!', go: strike }
            : FS.st === 'fight' ? { label: 'Reeling…', sub: '', go: () => { } }
            : { label: 'Nice one!', sub: '', go: () => { } },
          update(dt, H) {
            if (H.phase === 'out') return;
            rodTick(c, dt);
            if (FS.held) { FS.heldT -= dt; c.S.B.RightHand.getWorldPosition(v1); FS.held.position.copy(v1); FS.held.position.y -= FS.held.scale.y * 0.5 + 0.03; FS.held.rotation.set(0, c.S.yaw + Math.PI / 2, Math.sin(FS.heldT * 7) * 0.25); if (FS.heldT <= 0) { FS.held.removeFromParent(); FS.held = null; } }
            if (FS.st === 'wait') {
              FS.nib = Math.max(0, FS.nib - dt * 2.5);
              if (FS.t > FS.wait * 0.35 && Math.random() < dt * 0.7) { FS.nib = 1; c.sound('act/j_plop', FS.to, { n: 2, gain: 0.12, ref: 3, rate: 1.5 }); ripple(FS.to, 0.5); }
              if (FS.t > FS.wait) { FS.st = 'bite'; FS.t = 0; FS.sp = hookFish(FS.kind); c.sound('act/j_plop', FS.to, { n: 2, gain: 0.85, ref: 4 }); ripple(FS.to, 1.6); const f = fx(); if (f && f.splash) try { f.splash(v1.copy(FS.to), 0, 1.6, 0, 7, 0.7); } catch { } if (navigator.vibrate && c.touch) try { navigator.vibrate(60); } catch { } }
            } else if (FS.st === 'bite' && FS.t > (c.touch ? 1.15 : 0.85)) { FS.st = 'wait'; FS.t = 0; FS.wait = rnd(3, 8); c.think('Missed it! Strike as soon as it goes under.', 2); }
          },
          onLeave() { if (FS.held) { FS.held.removeFromParent(); FS.held = null; } rodAway(); c.hands(1, null); c.hands(-1, null); },
        });
        if (!h) return;
        // both hands on the rod: the right round the grip at the reel seat, the left on the butt
        c.hands(1, out => { const P = c.S.pivot.position, y2 = c.S.yaw, f2 = F(y2), r2 = Rt(y2); const up = FS.st === 'cast' && FS.t < 0.5 ? 0.42 * Math.min(1, FS.t / 0.3) : FS.held ? 0.42 : FS.st === 'fight' ? 0.12 : 0; out.set(P.x, P.y, P.z).addScaledVector(f2, FS.held ? 0.42 : 0.34 - up * 0.3).addScaledVector(r2, FS.held ? 0.28 : 0.17).addScaledVector(UPV, 1.08 + up); return true; }, { inT: 0.4, hold: Infinity, curl: 1 });
        c.hands(-1, out => { out.copy(FS.rod.position).addScaledVector(V(0, 1, 0).applyQuaternion(FS.rod.quaternion), -0.02); return true; }, { inT: 0.55, hold: Infinity, curl: 1 });
        c.sound('r/rummage_' + ((Math.random() * 29) | 0), c.S.pos, { gain: 0.25 });
        FS.sendT = 0;
      };
      holster(c, start);
    },
  });
  function syncCount() { strN = -1; }
  // the reel-in: HOLD to reel (the button, Space / E, a finger anywhere on the water); let go when the fish RUNS (the
  // line goes red, the reel screams) or it snaps. Bring it to the bank.
  function reelGame(host, sp, c) {
    const Fd = FISH[sp] || { fight: 0.4, name: 'Something', back: 0x3a3a30, belly: 0x6a6a5a, len: 0.3 }, junk = !FISH[sp];
    const cv = host.canvas(320, 180), g = cv.getContext('2d');
    if (innerHeight < 520) cv.style.height = 'min(180px, 34vh, calc((100vw - 60px) * 0.5625))';
    const big = junk ? 0.35 : Fd.fight;
    let dist = 1, tens = 0.15, hold = false, run = 0, runT = 1.2 + Math.random(), red = 0, t = 0, over = false, snd = null, sx = 0.75, tx = 0.75, stam = 1;
    const btn = document.createElement('button'); btn.className = 'mgb'; btn.textContent = 'HOLD TO REEL'; btn.style.minWidth = '210px'; btn.style.minHeight = '60px'; btn.style.touchAction = 'none';
    const dn = e => { e.preventDefault(); hold = true; }, up = e => { if (e) e.preventDefault(); hold = false; };
    for (const el of [btn, cv]) { el.addEventListener('pointerdown', dn); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', up); el.addEventListener('touchstart', dn, { passive: false }); el.addEventListener('touchend', up, { passive: false }); el.addEventListener('touchcancel', up, { passive: false }); }
    cv.style.touchAction = 'none';
    host.el.appendChild(btn);
    host.onKey((code, down) => { if (code === 'Space' || code === 'KeyE' || code === 'Enter') hold = down; });
    host.foot(host.touch ? 'Hold to reel. When the fish runs, let go — or the line snaps.' : 'Hold Space / E (or the button) to reel. When the fish runs, let go — or the line snaps.');
    const finish = r => { if (over) return; over = true; if (snd) { snd.stop(0.15); snd = null; } setTimeout(() => host.close(r), 500); };
    const col = n => '#' + n.toString(16).padStart(6, '0');
    host.onTick(dt => {
      if (over) return; t += dt;
      runT -= dt; if (runT <= 0) { run = run > 0 ? 0 : (0.45 + Math.random() * 0.55) * big * (0.5 + stam * 0.5); runT = run ? 0.7 + Math.random() * 0.8 * big : 1.0 + Math.random() * 1.4; tx = clamp(Math.random(), 0.15, 0.85); if (run) c.sound('act/j_reel', null, { gain: 0.25, rate: 2.2 }); }
      sx = lerp(sx, tx, dt * (run ? 2.2 : 0.6));
      if (hold) { dist -= dt * (run ? 0.03 : 0.15) / Math.max(0.55, big * 0.75); tens += dt * (0.24 + run * 0.9); stam = Math.max(0, stam - dt * 0.05); if (!snd) snd = c.sound('act/j_reel', null, { loop: true, gain: 0.45 }); }
      else { dist += dt * run * 0.06; tens -= dt * 0.7; if (snd) { snd.stop(0.1); snd = null; } }
      tens = clamp(tens + run * dt * 0.1, 0, 1.05); dist = clamp(dist, 0, 1.08);
      if (tens > 0.86) red += dt; else red = Math.max(0, red - dt * 2);
      if (red > 0.85) finish({ ok: false, snap: true });
      else if (dist <= 0) finish({ ok: true });
      else if (dist >= 1.07 || t > 35) finish({ ok: false });
      // draw: under the surface — light from above, weed at the bottom, the line down to the fish
      const Wd = 320, Ht = 180;
      const wg = g.createLinearGradient(0, 0, 0, Ht); wg.addColorStop(0, '#3e6a62'); wg.addColorStop(0.6, '#1c3a36'); wg.addColorStop(1, '#0e1e1c'); g.fillStyle = wg; g.fillRect(0, 0, Wd, Ht);
      g.fillStyle = 'rgba(210,240,230,0.08)'; for (let i = 0; i < 5; i++) { const x0 = ((i * 83 + t * 12) % 380) - 40; g.beginPath(); g.moveTo(x0, 0); g.lineTo(x0 + 26, 0); g.lineTo(x0 + 60, Ht); g.lineTo(x0 + 30, Ht); g.fill(); }
      g.fillStyle = '#16301c'; for (let i = 0; i < 18; i++) { const x0 = i * 19 + 4, h2 = 18 + (i * 37) % 26; g.beginPath(); g.moveTo(x0, Ht); g.quadraticCurveTo(x0 + Math.sin(t * 1.5 + i) * 6, Ht - h2 * 0.6, x0 + Math.sin(t + i) * 4, Ht - h2); g.lineTo(x0 + 4, Ht); g.fill(); }
      const fxp = 20 + sx * 280, fy = 30 + dist * 110 + Math.sin(t * 3) * 3, dir = tx > sx ? 1 : -1, L2 = junk ? 22 : 18 + Fd.len * 40;
      // the line from the surface (top left: your rod) down to its mouth
      g.strokeStyle = tens > 0.86 ? '#ff6a4a' : 'rgba(240,240,230,0.85)'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(14, 0); g.quadraticCurveTo((14 + fxp) / 2, 10 + (1 - tens) * 40, fxp + dir * L2 * 0.5, fy); g.stroke();
      if (junk) { if (sp === 'can') { g.fillStyle = '#7a4a2a'; g.fillRect(fxp - 6, fy - 9, 12, 18); g.fillStyle = '#a8a49c'; g.fillRect(fxp - 6, fy - 9, 12, 2); } else { g.fillStyle = '#1e1c19'; g.beginPath(); g.moveTo(fxp - 8, fy - 14); g.lineTo(fxp + 2, fy - 14); g.lineTo(fxp + 3, fy + 2); g.lineTo(fxp + 14, fy + 4); g.lineTo(fxp + 14, fy + 10); g.lineTo(fxp - 9, fy + 10); g.closePath(); g.fill(); } }
      else { g.save(); g.translate(fxp, fy); g.scale(dir, 1); g.rotate(Math.sin(t * (run ? 14 : 5)) * 0.08);
        const bg = g.createLinearGradient(0, -10, 0, 10); bg.addColorStop(0, col(Fd.back)); bg.addColorStop(1, col(Fd.belly)); g.fillStyle = bg;
        g.beginPath(); g.ellipse(0, 0, L2 * 0.5, L2 * (Fd.h || 0.3) * 0.55, 0, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.moveTo(-L2 * 0.45, 0); g.lineTo(-L2 * 0.8, -L2 * 0.22 + Math.sin(t * 16) * 2); g.lineTo(-L2 * 0.8, L2 * 0.22 - Math.sin(t * 16) * 2); g.fillStyle = col(Fd.fin); g.fill();
        g.fillStyle = '#111'; g.beginPath(); g.arc(L2 * 0.3, -2, 1.8, 0, 7); g.fill(); g.restore(); }
      if (run) { g.strokeStyle = 'rgba(255,255,255,0.5)'; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(fxp - dir * (8 + i * 8), fy + Math.sin(t * 9 + i) * 4, 2 + i, 0, 7); g.stroke(); } }
      // the tension gauge and how far out it is
      g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(10, Ht - 30, Wd - 20, 22);
      const gw = Wd - 40; g.fillStyle = '#2f7a34'; g.fillRect(20, Ht - 22, gw * 0.6, 8); g.fillStyle = '#c9a22a'; g.fillRect(20 + gw * 0.6, Ht - 22, gw * 0.26, 8); g.fillStyle = '#b8281a'; g.fillRect(20 + gw * 0.86, Ht - 22, gw * 0.14, 8);
      g.fillStyle = '#fff'; g.fillRect(20 + gw * Math.min(1, tens) - 2, Ht - 26, 4, 16);
      g.font = '600 11px Oswald, system-ui, sans-serif'; g.fillStyle = '#f2ead6'; g.textAlign = 'left'; g.fillText(tens > 0.86 ? 'TOO TIGHT — LET GO!' : 'LINE TENSION', 20, 14 + 0); g.textAlign = 'right'; g.fillText(`${Math.max(0, dist * FS.maxD + 0.5).toFixed(0)} m`, Wd - 12, 14);
      btn.textContent = over ? '…' : run ? (hold ? 'IT\'S RUNNING — LET GO!' : 'LET IT RUN…') : 'HOLD TO REEL';
      btn.style.background = run && hold ? '#8a2a1a' : '';
    });
  }

  // ============================================================================================ PICKING THINGS UP (a rod, the can)
  A.registerSpot({
    id: 'od.rod', map: Object.keys(LAYOUT), radius: 1.4, los: false,
    where: () => { const Lv = live(); return Lv ? Lv.rods.map(R => ({ x: R.x, z: R.z, y: 0.9, yaw: 0, floorY: gy(R.x, R.z), R, obj: R.m.children[0] })) : []; },
    label: 'Take the fishing rod', sub: c => has('rod') ? 'a spare — you have one' : 'someone left it by the water: cast from the bank',
    canUse: (G, P, c) => c.rec.R && c.rec.R.m.visible,
    use(c) { const R = c.rec.R; c.face(R.x, R.z); c.anim('PickUp_Table', { up: true, rate: 1.3 }); c.later(() => { R.m.visible = false; O.save().took[R.key] = 1; give('rod', 1); c.toast('Fishing rod — walk up to the water and press USE to fish', 'good', 'rod'); c.sound('r/rummage_' + ((Math.random() * 29) | 0), c.at, { gain: 0.3 }); }, 0.45); },
  });
  A.registerSpot({
    id: 'od.can', map: Object.keys(LAYOUT), radius: 1.3,
    where: () => { const Lv = live(); const C = Lv && Lv.benchCan; return C ? [{ x: C.x, z: C.z, y: C.y - gy(C.x, C.z) + 0.15, yaw: 0, floorY: gy(C.x, C.z), C, obj: C.m.children[0] }] : []; },
    label: 'Take the watering can', sub: c => has('wcan') ? 'you have one' : 'half full — fill it up at the rain barrel or the pond',
    canUse: (G, P, c) => c.rec.C && c.rec.C.m.visible && !has('wcan'),
    use(c) { const C = c.rec.C; c.face(C.x, C.z); c.anim('PickUp_Table', { up: true, rate: 1.3 }); c.later(() => { C.m.visible = false; O.save().took[C.key] = 1; give('wcan', 1); const s = O.save(); s.can = Math.max(s.can, 0.5); c.toast('Watering can — water your beds (they grow faster)', 'good', 'wcan'); c.sound('act/j_slosh', c.at, { gain: 0.35 }); }, 0.45); },
  });

  // ============================================================================================ GARDEN BEDS
  const seedsHave = () => Object.keys(CROPS).filter(k => has(CROPS[k].seed));
  const bedLabel = c => {
    const st = bedState(c.rec.B), cr = st.c && CROPS[st.c];
    if (!st.c) return seedsHave().length ? (seedsHave().length > 1 ? 'Plant seeds' : `Plant ${CROPS[seedsHave()[0]].name.toLowerCase()}`) : 'An empty garden bed';
    if (st.g >= 1) return `Harvest the ${cr.name.toLowerCase()}`;
    if (st.w < 0.35 && has('wcan') && O.save().can > 0.05) return `Water the ${cr.name.toLowerCase()}`;
    return `${cr.name} — ${['seeds in', 'sprouting', 'growing', 'ripe'][stageOf(st.g)]} (${Math.round(st.g * 100)}%)`;
  };
  const bedSub = c => {
    const st = bedState(c.rec.B);
    if (!st.c) return seedsHave().length ? 'press USE to sow' : 'find seed packets — garden sheds, garages, the potting bench';
    if (st.g >= 1) return 'ripe and ready';
    const hrs = Math.ceil((1 - st.g) * CROPS[st.c].hours * (st.w > 0.12 ? 1 : 2.5));
    return (st.w > 0.12 ? 'watered' : has('wcan') ? (O.save().can > 0.05 ? 'dry — water it' : 'dry — your can is empty: fill it at a rain barrel') : 'dry — a watering can, or rain') + ` · ready in ~${hrs} h`;
  };
  A.registerSpot({
    id: 'od.bed', map: Object.keys(LAYOUT), radius: 1.9,
    where: () => allBeds().map(B => ({ x: B.x, z: B.z, y: B.y - gy(B.x, B.z) + 0.1, yaw: B.yaw, floorY: gy(B.x, B.z), B })),
    label: bedLabel, sub: bedSub,
    canUse: () => !busy(),
    use(c) {
      const B = c.rec.B, st = bedState(B), S = c.S;
      // stand at the long side nearest you, facing the bed
      const fw = F(B.yaw), side = ((S.pos.x - B.x) * fw.x + (S.pos.z - B.z) * fw.z) > 0 ? 1 : -1, rt = Rt(B.yaw);
      const along = clamp((S.pos.x - B.x) * rt.x + (S.pos.z - B.z) * rt.z, -B.hx * 0.6, B.hx * 0.6);
      const at = { x: B.x + fw.x * side * (B.hz + 0.55) + rt.x * along, z: B.z + fw.z * side * (B.hz + 0.55) + rt.z * along, y: 0.4, yaw: Math.atan2(-fw.x * side, -fw.z * side), floorY: gy(B.x, B.z) };
      const pt = k => V(B.x + rt.x * (along + k) , B.y + 0.02, B.z + rt.z * (along + k));
      if (!st.c) {
        const have = seedsHave(); if (!have.length) { c.think('I need seeds. Sheds and garages — people grew things.', 2.6); return; }
        const plant = crop => {
          const h = c.pose('crouch', { at, pivot: { x: at.x, z: at.z }, sub: 'move to stop' }); if (!h) return;
          [0.2, 1.0, 1.8].forEach((tt, k) => c.later(() => { if (!h.on) return; c.hands(1, pt(-0.4 + k * 0.4), { inT: 0.3, hold: 0.35, out: 0.25, curl: 0.6 }); c.sound('r/rummage_' + ((Math.random() * 29) | 0), pt(0), { gain: 0.25, rate: 0.8 }); const f = fx(); if (f && f.dust) try { f.dust(pt(-0.4 + k * 0.4), 3, [0.36, 0.28, 0.2], 0.2); } catch { } }, tt + 0.4));
          c.later(() => { if (!h.on) { c.think('Not planted.', 1.4); return; } take(CROPS[crop].seed); st.c = crop; st.g = 0; st.t = O.gameHours(); bedVisual(B, true); O.send('bed', { key: B.key, d: st }); c.toast(`Planted ${CROPS[crop].name.toLowerCase()} — water them, give them a day or so`, 'good', 'seeds'); c.later(() => h.on && h.leave('done'), 0.6); }, 3.0);
        };
        if (have.length === 1) { plant(have[0]); return; }
        c.minigame(host => { host.title('What do you plant?'); host.foot('Seeds you have'); const row = document.createElement('div'); row.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;justify-content:center;padding:6px 0';
          for (const k of have) row.appendChild(host.button(`${ITEMS[CROPS[k].seed].name}<br><small>${inv()[CROPS[k].seed]} pack${inv()[CROPS[k].seed] > 1 ? 's' : ''} · ~${CROPS[k].hours} h</small>`, () => host.close(k)));
          host.el.appendChild(row); host.onKey((code, down) => { if (!down) return; const n = +String(code).replace(/^Digit/, ''); if (n >= 1 && n <= have.length) host.close(have[n - 1]); }); }, { title: 'What do you plant?' }).then(k => { if (k) plant(k); });
        return;
      }
      if (st.g >= 1) {   // harvest: pull them up, into the pack
        const h = c.pose('crouch', { at, pivot: { x: at.x, z: at.z }, sub: 'move to stop' }); if (!h) return;
        const cr = CROPS[st.c];
        [0.3, 1.1, 1.9].forEach((tt, k) => c.later(() => { if (!h.on) return; c.hands(k % 2 ? -1 : 1, pt(-0.5 + k * 0.5), { inT: 0.3, hold: 0.3, out: 0.35, curl: 1 }); c.sound('r/rummage_' + ((Math.random() * 29) | 0), pt(0), { gain: 0.3, rate: 0.85 }); const f = fx(); if (f && f.dust) try { f.dust(pt(-0.5 + k * 0.5), 4, [0.36, 0.28, 0.2], 0.25); } catch { } }, tt + 0.4));
        c.later(() => { if (!h.on) return; const n = Math.round(rnd(cr.yield[0], cr.yield[1] + 0.49)); const crop = st.c; st.c = null; st.g = 0; bedVisual(B, true); give(cr.item, n); O.send('bed', { key: B.key, d: st });
          c.toast(`Harvested ${n} ${n === 1 ? ITEMS[cr.item].name.toLowerCase() : cr.name.toLowerCase()}!`, 'good', cr.item); if (crop === 'pumpkin') c.think('That\'s a proper pumpkin.', 2); c.later(() => h.on && h.leave('done'), 0.6); }, 2.8);
        return;
      }
      if (st.w < 0.35 && has('wcan') && O.save().can > 0.05) { water(c, B, at, pt); return; }
      c.think(st.w > 0.12 ? pick(['Coming along. Give it time.', 'Growing. Patience.', 'Not ready yet.']) : 'Bone dry. They need water.', 2);
    },
  });
  // watering: the can comes up in your right hand, tips, a stream runs out of the rose onto the soil
  let canM = null, streamM = null;
  function water(c, B, at, pt) {
    const h = c.pose('stand', { at, pivot: { x: at.x, z: at.z }, sub: 'move to stop' }); if (!h) return;
    if (!canM) { canM = O.makeCan(); streamM = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.03, 1, 8, 1, true).translate(0, -0.5, 0), M.stream); A.scene.add(canM, streamM); }
    canM.visible = true; streamM.visible = false;
    const s = O.save(), snd = { h: null }; let t = 0, poured = 0;
    c.hands(1, out => { const P = c.S.pivot.position, f2 = F(c.S.yaw), r2 = Rt(c.S.yaw); out.set(P.x, P.y, P.z).addScaledVector(f2, 0.42).addScaledVector(r2, 0.15).addScaledVector(UPV, 1.02 + Math.min(1, t / 0.6) * 0.14); return true; }, { inT: 0.4, hold: Infinity, curl: 1 });
    c.tick(dt => {
      if (!h.on || h.phase === 'out') { canM.visible = false; streamM.visible = false; if (snd.h) snd.h.stop(0.2); return false; }
      t += dt; const S = c.S, yaw = S.yaw, tilt = clamp((t - 0.6) / 0.5, 0, 1) * 0.85 * (t > 3.6 ? clamp((4.2 - t) / 0.6, 0, 1) : 1);
      S.B.RightHand.getWorldPosition(v1); canM.position.copy(v1).addScaledVector(UPV, -0.22); canM.rotation.set(tilt, yaw, 0, 'YXZ');
      const sp = v2.copy(canM.userData.spout).applyEuler(canM.rotation).add(canM.position);
      if (tilt > 0.5 && s.can > 0) { const len = Math.max(0.05, sp.y - B.y); streamM.position.copy(sp); streamM.scale.set(1, len, 1); streamM.visible = true; poured += dt; s.can = Math.max(0, s.can - dt * 0.09);
        if (!snd.h) snd.h = c.sound('act/d_pour', sp, { gain: 0.5, ref: 1.6, loop: true }); const f = fx(); if (f && f.splash && Math.random() < 0.5) try { f.splash(v3.set(sp.x, B.y + 0.03, sp.z), 0, 0.6, 0, 2, 0.4); } catch { } }
      else { streamM.visible = false; if (snd.h && tilt < 0.4) { snd.h.stop(0.2); snd.h = null; } }
      if (t > 4.3) { const st = bedState(B); if (poured > 0.4) { st.w = 1; bedVisual(B); O.send('bed', { key: B.key, d: st }); c.toast(s.can > 0.05 ? 'Watered' : 'Watered — the can\'s empty now', 'good', 'wcan'); } h.leave('done'); return false; }
      return true;
    });
    void at; void pt;
  }
  O.LISTEN.bed = e => { const Lv = live(); if (!Lv || !e.d || typeof e.d !== 'object') return; const B = allBeds().find(b => b.key === e.key); if (!B) return; const st = bedState(B); st.c = CROPS[e.d.c] ? e.d.c : null; st.g = clamp(+e.d.g || 0, 0, 1); st.w = clamp(+e.d.w || 0, 0, 1); st.t = O.gameHours(); bedVisual(B, true); };

  // ---- DIG A BED in your safehouse's yard (aim at open ground outside it, with seeds in your pack)
  const DIG = { ok: false, x: 0, z: 0, yaw: 0 };
  function safeHouse() { try { const S = window.ZA_SAFE && ZA_SAFE.ST; if (!S || S.h == null || S.map !== A.world.mapId) return null; return A.world.houses.find(H => H.id === S.h) || null; } catch { return null; } }
  function digTick() {
    DIG.ok = false; DIG.why = 'base';
    const P = A.P, H = safeHouse(); if (!P || !H || !seedsHave().length || busy()) return;
    const s = O.save(); if (s.dug.filter(d => d.m === A.map).length >= 3) return;
    const I = A.find.spots('od.dig')[0]; if (I) { I.x = 1e6; I.z = 1e6; }
    const S = P.s, yaw = S.yaw, x = S.pos.x + Math.sin(yaw) * 1.8, z = S.pos.z + Math.cos(yaw) * 1.8;
    DIG.why = 'far'; if (Math.hypot(x - H.x, z - H.z) > 22) return;
    DIG.why = 'house'; const Wd = A.world; if ((Wd.houseAt && (Wd.houseAt(x, z, 0.6) || Wd.houseAt(S.pos.x, S.pos.z, 0.5)))) return;
    DIG.why = 'walk'; for (const [dx, dz] of [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.5], [0, -0.5]]) { const c2 = Math.cos(yaw), s2 = Math.sin(yaw), qx = x + dx * c2 + dz * s2, qz = z - dx * s2 + dz * c2; if (Wd.walkable && !Wd.walkable(qx, qz)) return; }
    DIG.why = 'region'; for (const g of Wd.regions || []) if ((g.kind === 'paved' || g.kind === 'water') && x > g.x0 && x < g.x1 && z > g.z0 && z < g.z1) return;
    DIG.why = 'space'; const near = (o, r) => o && Math.hypot(o.x - x, o.z - z) < r;   /* (not A.spaceFree: spots that follow you, like the wardrobe's, would always be in the way) */
    if (Wd.doors.some(D => near(D, 2.0)) || Wd.containers.some(c => near(c, 1.5) && Math.abs((c.floorY || 0) - (S.gy || 0)) < 1.5) || (Wd.furn || []).some(f => near(f, 1.5) && Math.abs((f.floorY || 0) - (S.gy || 0)) < 1.5)) return;
    DIG.why = 'bed'; for (const B of allBeds()) if (Math.hypot(B.x - x, B.z - z) < 2.2) return;
    DIG.why = '';
    DIG.ok = true; DIG.x = x; DIG.z = z; DIG.yaw = yaw + Math.PI / 2;
    if (I) { I.x = x; I.z = z; I.floorY = gy(x, z); }
  }
  A.registerSpot({
    id: 'od.dig', map: '*', radius: 2.4, los: false,
    where: () => [{ x: 0, z: 0, y: 0.15, yaw: 0, floorY: 0 }],
    label: 'Dig a vegetable bed here', sub: 'your safehouse garden — then plant your seeds in it',
    canUse: () => DIG.ok,
    use(c) {
      const d = { m: A.map, x: DIG.x, z: DIG.z, yaw: DIG.yaw };
      const at = { x: d.x - Math.sin(c.S.yaw) * 0.9, z: d.z - Math.cos(c.S.yaw) * 0.9, y: 0.3, yaw: c.S.yaw, floorY: gy(d.x, d.z) };
      const h = c.pose('crouch', { at, pivot: { x: at.x, z: at.z }, sub: 'move to stop' }); if (!h) return;
      for (let k = 0; k < 4; k++) c.later(() => { if (!h.on) return; c.hands(k % 2 ? -1 : 1, V(d.x + (k - 1.5) * 0.3 * Math.cos(d.yaw), gy(d.x, d.z) + 0.05, d.z - (k - 1.5) * 0.3 * Math.sin(d.yaw)), { inT: 0.25, hold: 0.3, out: 0.25, curl: 0.8 }); c.sound('r/rummage_' + ((Math.random() * 29) | 0), d, { gain: 0.35, rate: 0.7 }); const f = fx(); if (f && f.dust) try { f.dust(V(d.x, gy(d.x, d.z) + 0.05, d.z), 6, [0.36, 0.28, 0.2], 0.35); } catch { } }, 0.4 + k * 0.7);
      c.later(() => { if (!h.on) { c.think('Not finished.', 1.4); return; } const s = O.save(); s.dug.push(d); const B = makeDug(d, 'dug' + (s.dug.length - 1)); if (B) bedVisual(B, true); c.toast('A vegetable bed — now plant your seeds in it', 'good', 'seeds'); c.later(() => h.on && h.leave('done'), 0.5); }, 3.4);
    },
  });

  // ============================================================================================ RAIN BARRELS
  // (Maple's / the desert's / the prison's / the stadium's new ones, and the jungle huts' old drums)
  const JBARRELS = [[-90.7, -49.3], [-88.4, -25.6], [-87.8, -24.9], [-13.6, -31.4], [-80.8, 63.8]];
  const barrelsAll = () => { const Lv = live(); if (!Lv) return []; if (A.map === 'jungle' && !Lv.jb) Lv.jb = JBARRELS.map(([x, z], i) => { const y = gy(x, z); return { key: keyOf('jr', i), x, z, y, h0: y + 0.1, h1: y + 0.8, disc: { position: V(), visible: true }, cap: 200, jungle: true }; }); return A.map === 'jungle' ? Lv.jb : Lv.barrels; };
  const litres = R => Math.round(O.save().barrels[R.key] ?? 40);
  A.registerSpot({
    id: 'od.barrel', map: Object.keys(LAYOUT), radius: 1.3,
    where: () => barrelsAll().map(R => ({ x: R.x, z: R.z, y: R.h1 - gy(R.x, R.z) + 0.1, yaw: 0, floorY: gy(R.x, R.z), R })),
    label: c => { const R = c.rec.R, l = litres(R), s = O.save(); if (l < 2) return 'Rain barrel — empty';
      if (has('wcan') && s.can < 0.95) return 'Fill the watering can'; if (c.G.water < 80) return 'Drink rainwater'; if (has('bottle')) return 'Fill a bottle'; return `Rain barrel — ${l} litres`; },
    sub: c => { const l = litres(c.rec.R); return l < 2 ? 'it fills up when it rains' : `${l} litres of rainwater${(c.world.rain || 0) > 0.1 ? ' — filling up' : ''}`; },
    canUse: () => !busy(),
    use(c) {
      const R = c.rec.R, s = O.save(), l = litres(R); if (l < 2) { c.think('Empty. It needs rain.', 1.8); return; }
      const S = c.S; let dx = S.pos.x - R.x, dz = S.pos.z - R.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      const at = { x: R.x + dx * 0.72, z: R.z + dz * 0.72, y: 0.9, yaw: Math.atan2(-dx, -dz), floorY: gy(R.x, R.z) };
      const surf = V(R.x, lerp(R.h0, R.h1, clamp(l / R.cap, 0, 1)), R.z);
      const what = has('wcan') && s.can < 0.95 ? 'can' : c.G.water < 80 ? 'drink' : has('bottle') ? 'bottle' : 'drink';
      const h = c.pose('lean', { at, pivot: { x: at.x, z: at.z }, bend: 0.42, sub: 'move to stop' }); if (!h) return;
      c.later(() => { if (!h.on) return; c.hands(0, surf, { inT: 0.4, hold: 1.0, out: 0.4, curl: what === 'drink' ? 0.4 : 1 }); c.sound('act/j_slosh', surf, { gain: 0.5 }); }, 0.3);
      c.later(() => {
        if (!h.on) return;
        if (what === 'can') { const need = (1 - s.can) * 8; s.barrels[R.key] = Math.max(0, l - need); s.can = 1; c.toast('Watering can full — 8 litres', 'good', 'wcan'); c.sound('act/d_pour', surf, { gain: 0.45 }); }
        else if (what === 'bottle') { take('bottle'); give('water', 1); s.barrels[R.key] = Math.max(0, l - 1); c.toast('Filled a bottle with rainwater', 'good', 'bottle'); c.sound('act/d_pour', surf, { gain: 0.45 }); }
        else { c.G.water = Math.min(100, c.G.water + 28); s.barrels[R.key] = Math.max(0, l - 1); c.toast('Cold rainwater. Better.', 'good', 'water'); try { c.SND.drink && c.SND.drink(); } catch { } }
        barrelVisual0(R); c.later(() => h.on && h.leave('done'), 0.9);
      }, 1.5);
    },
  });
  const barrelVisual0 = R => { if (!R.jungle) barrelVisual(R); };
  // the jungle drums fill from the rain too
  let jbT = 0;
  function jungleBarrels(dt) { if (A.map !== 'jungle' || (jbT -= dt) > 0) return; jbT = 1; const s = O.save(), now = O.gameHours(), rain = W().rain || 0; for (const R of barrelsAll()) { const dh = clamp(now - (R.t ?? now), 0, 72); R.t = now; s.barrels[R.key] ??= 60; if (rain > 0.05) s.barrels[R.key] = Math.min(R.cap, s.barrels[R.key] + rain * 34 * dh); } }

  // ============================================================================================ CAMPFIRES: light, cook
  const COOKQ = () => { const I = inv(), q = []; for (const id of O.RAW_FISH) if (I[id] > 0) q.push(id); if (I.pumpkin > 0) q.push('pumpkin'); const small = ['carrot', 'potato', 'mushroom'].filter(id => I[id] > 0); if (small.length) q.push(small[0]); return q; };
  const cookName = id => id.startsWith('fish_') ? FISH[id.slice(5)].name.toLowerCase() : id === 'pumpkin' ? 'pumpkin' : 'vegetables';
  let campFp = null;   /* [w9] integration: the survivor camp's fire cooks the same way (camp.js: the fire burns once the camp's shown) */
  const campFire = () => { try { const S = CAMP.site(); if (!S) return null; if (!campFp || campFp.S !== S) campFp = { S, key: 'campfire', x: S.x, z: S.z, y: (S.gy || 0) + 0.3, lit: true, always: true }; return campFp; } catch { return null; } };
  const firesAll = () => { const Lv = live(); if (!Lv) return []; const cf = campFire(); return [...Lv.fires, ...(Lv.jfire ? [Lv.jfire] : []), ...(cf ? [cf] : [])]; };
  A.registerSpot({
    id: 'od.fire', map: Object.keys(LAYOUT), radius: 2.0, los: false,
    where: () => firesAll().map(Fp => ({ x: Fp.x, z: Fp.z, y: Fp.barrel ? 0.95 : 0.4, yaw: 0, floorY: gy(Fp.x, Fp.z), Fp })),
    label: c => { const Fp = c.rec.Fp, q = COOKQ(); if (!Fp.lit) return Fp.barrel ? 'Light the burn barrel' : 'Light the campfire'; if (!q.length) return Fp.always ? 'Cook fish & vegetables' : 'Warm up by the fire'; const n = q.reduce((s, id) => s + (inv()[id] || 0), 0); return `Cook your ${cookName(q[0])}${n > 1 ? ` (+${n - 1} more)` : ''}`; },
    sub: c => { const Fp = c.rec.Fp; if (!Fp.lit) return 'dry kindling, a box of matches — the light carries at night'; return COOKQ().length ? 'on a stick over the flames: grilled fish, roast vegetables' : 'catch a fish, pick vegetables — cook them here'; },
    canUse: (G, P, c) => !busy() && !(c.rec.Fp.always && !COOKQ().length) && !(c.rec.Fp.S && !CAMP.shown()),   /* [w9] (the camp's fire: once the camp's there) */
    use(c) {
      const Fp = c.rec.Fp, S = c.S;
      let dx = S.pos.x - Fp.x, dz = S.pos.z - Fp.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      const R0 = Fp.barrel ? 0.75 : Fp.always ? 1.05 : 1.0;
      const firePt = V(Fp.x, Fp.y + (Fp.barrel ? 0.1 : 0.2), Fp.z), hold = V(Fp.x + dx * (R0 * 0.45), (Fp.barrel ? Fp.y + 0.3 : gy(Fp.x, Fp.z) + 0.55), Fp.z + dz * (R0 * 0.45));
      const at = { x: Fp.x + dx * R0, z: Fp.z + dz * R0, y: 0.4, yaw: Math.atan2(-dx, -dz), floorY: gy(Fp.x, Fp.z) };
      if (!Fp.lit) {
        const h = c.pose(Fp.barrel ? 'stand' : 'crouch', { at, pivot: { x: at.x, z: at.z }, sub: 'move to stop' }); if (!h) return;
        c.later(() => { if (!h.on) return; c.hands(1, out => out.copy(hold).addScaledVector(UPV, 0.08), { inT: 0.35, hold: 1.3, out: 0.4, curl: 0.9 }); c.hands(-1, out => out.copy(hold).add(V(-dz * 0.1, 0.06, dx * 0.1)), { inT: 0.4, hold: 1.1, out: 0.4, curl: 0.6 }); c.sound('act/j_match', hold, { n: 2, gain: 0.7, ref: 2 }); const f = fx(); if (f && f.sparks) try { f.sparks(hold, 4); } catch { } }, 0.5);
        c.later(() => { if (!h.on) return; c.hands(1, firePt, { inT: 0.3, hold: 0.7, out: 0.4, curl: 0.9 }); }, 1.9);
        c.later(() => { if (!h.on) { c.think('The match went out.', 1.5); return; } setFire(Fp, true); c.sound('act/j_fire', firePt, { gain: 0.8, ref: 3 }); try { c.SND.ignite && c.SND.ignite(firePt); } catch { } c.noise(firePt, 12);
          c.toast('The fire\'s going — cook on it (the dead can see the light)', 'good', 'flame'); c.later(() => h.on && h.leave('done'), 1.2); }, 2.7);
        return;
      }
      if (!COOKQ().length) {   // warm your hands
        c.pose('crouch', { at, pivot: { x: at.x, z: at.z }, sub: 'move to stand up', update(dt, h) { if (h.phase === 'on' && !h._hand) { h._hand = 1; c.hands(0, hold, { inT: 0.6, hold: Infinity, curl: 0.25 }); } } });
        c.buff('warm', 90, { label: 'Warm', icon: '🔥', stamina: 4, noWinded: true }); try { if (window.BODY && BODY.state && BODY.state.wet > 0) BODY.setWet(Math.max(0, BODY.state.wet - 0.5)); } catch { }
        return;
      }
      cook(c, Fp, at, firePt, hold);
    },
  });
  // cooking: a green stick, the fish (or chunks of vegetable) on it, held over the flames; it browns, it sizzles.
  // One after another while you stay; walk off to stop.
  let stick = null;
  function makeStick() { const g = new THREE.Group(); const st = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.01, 0.85, 5).translate(0, 0.425, 0), new THREE.MeshStandardMaterial({ color: 0x6a5232, roughness: 0.9 })); g.add(st); g.userData.on = null; return g; }
  function cook(c, Fp, at, firePt, hold) {
    if (!stick) { stick = makeStick(); A.scene.add(stick); }
    let cur = null, ct = 0, sz = null, done = 0;
    const next = () => { const q = COOKQ(); if (!q.length) return null; const id = q[0]; ct = 0;
      if (stick.userData.on) stick.userData.on.removeFromParent();
      let m; if (id.startsWith('fish_')) { m = O.makeFish(id.slice(5)); m.material = m.material.clone(); m.scale.setScalar(Math.min(0.38, FISH[id.slice(5)].len)); m.position.y = 0.62; }
      else { m = new THREE.Group(); const col = id === 'pumpkin' ? 0xe8781a : id === 'carrot' ? 0xe07020 : id === 'mushroom' ? 0xe8a830 : 0xc8a068; const mm = new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 }); for (let k = 0; k < 4; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.035), mm); b.position.y = 0.55 + k * 0.06; b.rotation.set(k, k * 2, 0); m.add(b); } m.userData.mm = mm; }
      stick.add(m); stick.userData.on = m; return id; };
    cur = next(); if (!cur) return;
    const h = c.pose('crouch', {
      at, pivot: { x: at.x, z: at.z }, sub: 'move to stop cooking',
      prompt: () => ({ label: cur ? `Cooking the ${cookName(cur)}…` : 'Stand up', sub: cur ? (c.touch ? 'move to stop' : 'walk off to stop') : '', go: () => c.leave() }),
      onLeave() { if (sz) { sz.stop(0.4); sz = null; } stick.visible = false; if (cur && ct > 0.5) c.think('Not cooked yet.', 1.4); },
    });
    if (!h) return;
    c.later(() => { if (h.on) c.hands(1, hold, { inT: 0.5, hold: Infinity, curl: 0.95 }); }, 0.3);
    c.buff('warm', 60, { label: 'Warm', icon: '🔥', stamina: 3, noWinded: true });
    c.tick(dt => {
      if (!h.on || h.phase === 'out') { stick.visible = false; return false; }
      if (h.phase !== 'on') return true;
      if (!sz) sz = c.sound('act/j_sizzle', firePt, { gain: 0.7, ref: 2, loop: true });
      ct += dt;
      c.S.B.RightHand.getWorldPosition(v1); stick.position.copy(v1); v2.set(firePt.x, firePt.y + 0.25, firePt.z).sub(v1).normalize(); stick.quaternion.setFromUnitVectors(UPV, v2); stick.visible = ct > 0.2;
      const m = stick.userData.on, k = clamp(ct / 5, 0, 1);
      if (m) { if (m.isMesh) m.material.color.setRGB(1 - k * 0.45, 1 - k * 0.6, 1 - k * 0.75); else if (m.userData.mm) m.userData.mm.color.multiplyScalar(1 - dt * 0.08); m.rotation.y += dt * 1.2; }
      if ((Fp.smT = (Fp.smT || 0) - dt) <= 0) { Fp.smT = 0.5; const f = fx(); if (f && f.smokePuff) try { f.smokePuff(v3.copy(v1).addScaledVector(v2, 0.6), 1, 0.25, 0.75); } catch { } }
      if (ct >= 5) {
        const I = inv(); if (!(I[cur] > 0)) { cur = next(); if (!cur) { c.later(() => h.on && h.leave('done'), 0.6); return false; } return true; }
        if (cur.startsWith('fish_')) { const sp = cur.slice(5); take(cur); give('fishCooked', FISH[sp].por); c.toast(`Grilled ${FISH[sp].name.toLowerCase()} — ${FISH[sp].por > 1 ? FISH[sp].por + ' portions' : 'hot and ready'}`, 'good', 'fish'); }
        else if (cur === 'pumpkin') { take('pumpkin'); give('vegRoast', 2); c.toast('Roast pumpkin — 2 portions', 'good', 'stew'); }
        else { const small = ['carrot', 'potato', 'mushroom'], have = small.filter(id => I[id] > 0); let n = 0; for (const id of have) while (I[id] > 0 && n < 2) { take(id); n++; } give('vegRoast', 1); c.toast('Roast vegetables', 'good', 'stew'); }
        done++; c.sound('r/rummage_' + ((Math.random() * 29) | 0), c.S.pos, { gain: 0.2 });
        cur = next(); if (!cur) { if (sz) { sz.stop(0.5); sz = null; } c.think(done > 1 ? 'That\'s dinner sorted.' : 'Smells amazing.', 2); c.later(() => h.on && h.leave('done'), 0.8); return false; }
      }
      return true;
    });
    c.noise(firePt, 5);
  }

  // ============================================================================================ FORAGING
  const picked = key => { const t = O.save().picked[key]; return t != null; };
  const markPicked = key => { O.save().picked[key] = O.gameHours(); O.send('pick', { key }); };
  O.LISTEN.pick = e => { if (typeof e.key === 'string') O.save().picked[e.key] = O.gameHours(); growTick(0, true); };
  A.registerSpot({
    id: 'od.bush', map: Object.keys(LAYOUT), radius: 1.6, los: false,
    where: () => { const Lv = live(); return Lv ? Lv.bushes.map(Bu => ({ x: Bu.x, z: Bu.z, y: 0.7, yaw: 0, floorY: Bu.y, Bu, obj: Bu.m })) : []; },
    label: c => c.rec.Bu.m.visible ? 'Pick blackberries' : 'Bramble — picked clean', sub: c => c.rec.Bu.m.visible ? 'ripe, dark and sweet (mind the thorns)' : 'more will ripen in a day or so',
    canUse: (G, P, c) => !busy() && (c.rec.Bu.m.visible ? true : 'Picked clean. More will ripen.'),
    use(c) {
      const Bu = c.rec.Bu, S = c.S; let dx = S.pos.x - Bu.x, dz = S.pos.z - Bu.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      const at = { x: Bu.x + dx * 0.95, z: Bu.z + dz * 0.95, y: 0.7, yaw: Math.atan2(-dx, -dz), floorY: Bu.y };
      const h = c.pose('stand', { at, pivot: { x: at.x, z: at.z }, sub: 'move to stop' }); if (!h) return;
      [0.3, 1.0, 1.7].forEach((tt, k) => c.later(() => { if (!h.on) return; c.hands(k % 2 ? -1 : 1, V(Bu.x + dx * 0.4 + (k - 1) * 0.2 * dz, Bu.y + 0.55 + k * 0.1, Bu.z + dz * 0.4 - (k - 1) * 0.2 * dx), { inT: 0.3, hold: 0.25, out: 0.3, curl: 0.9 }); c.sound('r/rummage_' + ((Math.random() * 29) | 0), Bu, { gain: 0.3, rate: 1.2 }); }, tt));
      c.later(() => { if (!h.on) return; Bu.m.visible = false; markPicked(Bu.key); const n = 3 + ((Math.random() * 3) | 0); give('berries', n); c.toast(`${n} handfuls of blackberries`, 'good', 'berries'); if (Math.random() < 0.2) c.think('Ow — thorns.', 1.4); c.later(() => h.on && h.leave('done'), 0.4); }, 2.4);
    },
  });
  A.registerSpot({
    id: 'od.tree', map: Object.keys(LAYOUT), radius: 1.7,
    where: () => { const Lv = live(); return Lv ? Lv.trees.map(T => ({ x: T.x, z: T.z, y: 1.3, yaw: 0, floorY: T.y, T })) : []; },
    label: c => { const T = c.rec.T, n = T.F.filter(f => f.st === 'ground').length; if (n) return `Gather the ${T.kind === 'mango' ? 'mangoes' : 'apples'} (${n})`; return T.F.some(f => f.st === 'tree') ? `Shake the ${T.kind === 'mango' ? 'mango' : 'apple'} tree` : `${T.kind === 'mango' ? 'Mango' : 'Apple'} tree — bare`; },
    sub: c => { const T = c.rec.T; if (T.F.some(f => f.st === 'ground')) return 'they\'re on the grass round the trunk'; return T.F.some(f => f.st === 'tree') ? 'grab the trunk and give it a good shake' : 'it\'ll fruit again in a day or so'; },
    canUse: (G, P, c) => { const T = c.rec.T; if (busy()) return false; if (T.F.some(f => f.st === 'ground') || T.F.some(f => f.st === 'tree')) return true; return 'Nothing left on it.'; },
    use(c) {
      const T = c.rec.T, S = c.S; let dx = S.pos.x - T.x, dz = S.pos.z - T.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      const ground = T.F.filter(f => f.st === 'ground');
      if (ground.length) {   // gather them
        const at = { x: T.x + dx * 0.75, z: T.z + dz * 0.75, y: 0.3, yaw: Math.atan2(-dx, -dz), floorY: T.y };
        const h = c.pose('crouch', { at, pivot: { x: at.x, z: at.z }, sub: 'move to stop' }); if (!h) return;
        let i = 0; const one = () => { if (!h.on) return; const f = T.F.find(q => q.st === 'ground'); if (!f) { c.later(() => h.on && h.leave('done'), 0.3); return; }
          c.hands(i % 2 ? -1 : 1, f.p, { inT: 0.3, hold: 0.15, out: 0.3, curl: 1 }); c.later(() => { if (!h.on) return; f.st = 'gone'; give(T.item, 1); c.sound('r/rummage_' + ((Math.random() * 29) | 0), f.p, { gain: 0.2, rate: 1.3 }); fruitDraw(T); i++; c.later(one, 0.15); }, 0.35); };
        c.later(one, 0.45);
        c.later(() => { const n = T.F.filter(f => f.st === 'gone').length; if (n) c.toast(`${n} ${T.kind === 'mango' ? 'mangoes' : 'apples'}`, 'good', T.kind === 'mango' ? 'apple' : 'apple'); }, 0.6 + ground.length * 0.55);
        return;
      }
      // shake it: both hands on the trunk, a push and pull; the crown thrashes, fruit drops and rolls
      const at = { x: T.x + dx * 0.55, z: T.z + dz * 0.55, y: 1.2, yaw: Math.atan2(-dx, -dz), floorY: T.y };
      const h = c.pose('stand', { at, pivot: { x: at.x, z: at.z }, sub: 'move to stop' }); if (!h) return;
      const grip = V(T.x + dx * 0.14, T.y + 1.25, T.z + dz * 0.14);
      c.hands(0, out => out.copy(grip).add(V(dx * Math.sin(performance.now() * 0.025) * 0.05, 0, dz * Math.sin(performance.now() * 0.025) * 0.05)), { inT: 0.35, hold: 1.8, out: 0.4, curl: 1 });
      c.later(() => { if (!h.on) return; T.shake = 1.6; c.sound('r/rummage_' + ((Math.random() * 29) | 0), V(T.x, T.y + 2.4, T.z), { gain: 0.6, rate: 0.6 }); c.noise(V(T.x, 0, T.z), 4);
        const onTree = T.F.filter(f => f.st === 'tree'), n = Math.min(onTree.length, 3 + ((Math.random() * 4) | 0));
        for (let k = 0; k < n; k++) { const f = onTree[k]; f.st = 'fall'; f.p.set(T.x + f.lx, T.y + 2.35 + f.ly, T.z + f.lz); f.v.set((Math.random() - 0.5) * 0.8, 0, (Math.random() - 0.5) * 0.8); f.d = k * 0.12; }
        markPicked(T.key);
        c.later(() => h.on && h.leave('done'), 1.6); }, 0.5);
    },
  });
  function fruitDraw(T) {
    const m = T.fruit; for (let i = 0; i < T.F.length; i++) { const f = T.F[i];
      if (f.st === 'tree') { T.crown.updateMatrixWorld(); v4.set(f.lx, f.ly, f.lz).applyMatrix4(T.crown.matrixWorld); mtx.compose(v4, qY.identity(), sV.set(1, 1, 1)); }
      else if (f.st === 'fall' || f.st === 'ground') mtx.compose(f.p, qY.setFromAxisAngle(UPV, i), sV.set(1, 1, 1));
      else mtx.makeScale(0, 0, 0);
      m.setMatrixAt(i, mtx); }
    m.instanceMatrix.needsUpdate = true;
  }
  function treeTick(dt) {
    const Lv = live(); if (!Lv) return; const s = O.save(), now = O.gameHours();
    for (const T of Lv.trees) {
      // after a reload: picked trees are bare (the fruit's gone) until they fruit again
      if (!T.init) { T.init = 1; if (s.picked[T.key] != null && now - s.picked[T.key] < 20) for (const f of T.F) f.st = 'gone'; fruitDraw(T); }
      let busyT = false;
      if (T.shake > 0) { T.shake -= dt; const k = Math.max(0, T.shake); T.crown.rotation.set(Math.sin(k * 26) * 0.06 * k, 0, Math.cos(k * 22) * 0.06 * k); busyT = true; }
      for (const f of T.F) if (f.st === 'fall') { busyT = true; if ((f.d -= dt) > 0) continue; f.v.y -= 9.8 * dt; f.p.addScaledVector(f.v, dt); const g0 = gy(f.p.x, f.p.z) + 0.04; if (f.p.y < g0) { f.p.y = g0; if (Math.abs(f.v.y) > 1.2) { f.v.y *= -0.3; f.v.x *= 0.6; f.v.z *= 0.6; c0(f); } else { f.st = 'ground'; } } }
      if (busyT || !T.drawn) { T.drawn = 1; fruitDraw(T); }
      // the tree fruits again: say so by redrawing
      if (s.picked[T.key] != null && now - s.picked[T.key] >= 20 && !T.F.some(f => f.st === 'fall')) { for (const f of T.F) if (f.st !== 'ground') f.st = 'tree'; delete s.picked[T.key]; fruitDraw(T); }
    }
  }
  const c0 = f => { try { A.sound('r/squish_' + ((Math.random() * 6) | 0), f.p, { gain: 0.15, rate: 1.6 }); } catch { } };
  A.registerSpot({
    id: 'od.shroom', map: Object.keys(LAYOUT), radius: 1.3,
    where: () => { const Lv = live(); return Lv ? Lv.shrooms.map(Sh => ({ x: Sh.x, z: Sh.z, y: 0.12, yaw: 0, floorY: Sh.y, Sh, obj: Sh.m })) : []; },
    label: c => c.rec.Sh.m.visible ? (c.rec.Sh.bad ? 'Pick the white mushrooms' : 'Pick the chanterelles') : 'Mushrooms — picked',
    sub: c => c.rec.Sh.bad ? 'pure white, a ring on the stem, a bulb at the foot… are those safe?' : 'golden, funnel-shaped, smell of apricots — good to eat',
    canUse: (G, P, c) => !busy() && c.rec.Sh.m.visible,
    use(c) {
      const Sh = c.rec.Sh, S = c.S; let dx = S.pos.x - Sh.x, dz = S.pos.z - Sh.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      const at = { x: Sh.x + dx * 0.7, z: Sh.z + dz * 0.7, y: 0.3, yaw: Math.atan2(-dx, -dz), floorY: Sh.y };
      const h = c.pose('crouch', { at, pivot: { x: at.x, z: at.z }, sub: 'move to stop' }); if (!h) return;
      c.later(() => { if (h.on) c.hands(1, V(Sh.x, Sh.y + 0.06, Sh.z), { inT: 0.35, hold: 0.4, out: 0.3, curl: 1 }); }, 0.4);
      c.later(() => { if (!h.on) return; Sh.m.visible = false; markPicked(Sh.key); const n = 2 + ((Math.random() * 3) | 0); give(Sh.bad ? 'mushroomBad' : 'mushroom', n); c.toast(Sh.bad ? `${n} white mushrooms… hm.` : `${n} chanterelles`, Sh.bad ? 'grey' : 'good', 'mushroom'); c.later(() => h.on && h.leave('done'), 0.4); }, 1.3);
    },
  });

  // ============================================================================================ EVERY FRAME
  let visT = 0;
  A.tick(dt => {
    const Lv = live(); if (!Lv) return true;
    applySaved();
    O.ateWatch();
    growTick(dt);
    fireTick(dt);
    treeTick(dt);
    jungleBarrels(dt);
    stringerTick(dt);
    O.remoteTick(dt);
    if ((visT -= dt) <= 0) { visT = 0.3; digTick();
      // far away: hide the moving bits (no draw calls for what you can't see)
      const P = A.P; if (P) { const px = P.s.pos.x, pz = P.s.pos.z, far = o => Math.hypot(o.x - px, o.z - pz) > (mobile() ? 55 : 80);
        const cp = A.camera.position; for (const T of Lv.trees) { const f = far(T), inside = Math.hypot(cp.x - T.x, cp.z - T.z) < 1.9 && cp.y > T.y + 1.9 && cp.y < T.y + 4.2; T.crown.visible = !f && !inside; T.fruit.visible = !f; }
        for (const B of allBeds()) if (B.plants) B.plants.g.visible = !far(B);
        for (const Fp of Lv.fires) if (Fp.fl) Fp.fl.visible = Fp.lit && !far(Fp);
        if (Lv.koi) for (const k of Lv.koi.list) k.m.visible = !far(Lv.koi.P);
      } }
    if (Lv.koi && Lv.koi.list[0].m.visible) { const t = performance.now() * 0.001, P = Lv.koi.P; for (const k of Lv.koi.list) { const a = k.a + t * k.sp; k.m.position.set(P.x + Math.cos(a) * P.rx * k.r, Lv.ponds[0].y - 0.12, P.z + Math.sin(a) * P.rz * k.r); k.m.rotation.set(Math.PI / 2, 0, -a); } }
    return true;
  });
  // a new run: back to how the map was built
  A.registerSpot({ id: 'od.reset', map: '*', where: () => [{ x: -1e6, z: -1e6, y: 0 }], canUse: () => false, use() { }, reset() { const Lv = live(); FS.st = 'idle'; if (!Lv) return; Lv.applied = false; for (const R of Lv.rods) R.m.visible = true; if (Lv.benchCan) Lv.benchCan.m.visible = true; for (const B of Lv.dug) { B.soil.removeFromParent(); if (B.plants) for (const m of B.plants.meshes) m.removeFromParent(); } Lv.dug.length = 0; for (const B of Lv.beds) { B.vk = null; } for (const Fp of Lv.fires) setFire(Fp, false, true); for (const T of Lv.trees) { T.init = 0; for (const f of T.F) f.st = 'tree'; } O.syncInv(); } });

  // for tests
  try { window.ZA_OD_REM = () => O._rem; } catch { }
  try { window.ZA_OD = Object.assign(window.ZA_OD || {}, { live, FS, DIG, fishPoints, inWater, allBeds, bedState, growTick, LAYOUT, setFire: (i, on) => { const Lv = live(); if (Lv && Lv.fires[i]) setFire(Lv.fires[i], on); } }); } catch { }
}
