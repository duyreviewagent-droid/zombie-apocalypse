// js/act/pets.js — [w9] PETS AND FARM ANIMALS: the things you do with them (js/pets.js runs the animals).
//   · a house CAT (Maple homes): pet it (kneel, stroke its back: it purrs), pick it up (CARRY, both arms; put it down
//     or set it on a bed), feed it (then it's yours and follows you), "Follow me" / "Stay", name it
//   · the HENS' coop (Maple's backyard coop, the jungle village's): collect the eggs from the nest box; put fresh eggs in
//     any fridge and the kitchen's carton has them (fry them on the stove: js/act/kitchen.js)
//   · MILK the jungle village's cow or the desert's nanny goats into an empty bottle (kneel at the udder, both hands)
//   · the jungle PARROT: say hello / whistle / laugh — it says it back
//   · NAME any of them (a little box with a text field; Enter or Save)
// One button (E / USE / tap) through the chooser; each animal opens a small menu of big buttons (1-6 on a keyboard).
import ACT from './core.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PETS, install, act, SFX, saved as petSaved, parrotMimic, CAT_NAMES } from '../pets.js';
import { saved as kbSaved } from './kitchen.js';
import { ITEMS } from '../loot.js';
import { ICON_P, ITEM_ICON } from '../icons.js';

const ZA = () => window.ZA || {};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = a => a[Math.floor(Math.random() * a.length)];
const rnd = (a, b) => a + Math.random() * (b - a);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------------------------------------------------------------- the new things in your backpack
ITEMS.egg = { name: 'Fresh egg', icon: '🥚', cat: 'food', food: 6, water: 1, use: 'Eat raw' };
ITEMS.milk = { name: 'Bottle of fresh milk', icon: '🥛', cat: 'drink', water: 30, food: 10, use: 'Drink' };
ICON_P.egg = '<path d="M12 3.2c-3.4 0-6 5.3-6 9.6a6 6 0 0 0 12 0c0-4.3-2.6-9.6-6-9.6z"/><path d="M9.2 14.5a3 3 0 0 0 2.3 2.4" opacity=".6"/>';
ITEM_ICON.egg = 'egg'; ITEM_ICON.milk = 'bottle';

// ---------------------------------------------------------------- typing a name: keys go to the text box, not the game
// (core.js's mini-game swallows every key on window capture; this listener is added first — this file is imported
// before core.js starts listening — so a key typed in the name box reaches it)
let nameInput = null, nameSave = null;
addEventListener('keydown', e => {
  if (!nameInput || document.activeElement !== nameInput) return;
  if (e.key === 'Escape') return;                          // (core closes the box)
  if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); if (nameSave) nameSave(); return; }
  e.stopImmediatePropagation();                             // let the character type
}, true);
addEventListener('keyup', e => { if (nameInput && document.activeElement === nameInput && e.key !== 'Escape') e.stopImmediatePropagation(); }, true);

export default function setup(A) {
  const { THREE } = A;
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  install(A);
  const say = (t, c = 'grey', ic = null) => A.toast(t, c, ic);
  const myId = () => PETS.myId();
  const nm = e => e.name || (e.kind === 'cat' ? 'the cat' : e.kind === 'hen' ? 'the hen' : 'the cow');
  const Nm = e => { const n = nm(e); return n[0].toUpperCase() + n.slice(1); };
  const isTouch = () => !!A.touch;

  // ================================================================ BUILD: the Maple coop, the jungle coop / cow pasture / parrot perch
  const L2W = (cx, cz, yaw, lx, lz) => { const c = Math.cos(yaw), s = Math.sin(yaw); return [cx + lx * c + lz * s, cz - lx * s + lz * c]; };
  function clearRect(W, cx, cz, hx, hz, yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const b of W.boxes) { if (b.off) continue; const dx = b.x - cx, dz = b.z - cz, lx = dx * c - dz * s, lz = dx * s + dz * c, m = Math.min(b.r || 0.3, 0.6); if (Math.abs(lx) < hx + m && Math.abs(lz) < hz + m) return false; }
    for (const D of W.doors) if (Math.hypot(D.x - cx, D.z - cz) < Math.max(hx, hz) + 1.4) return false;
    for (const C of W.containers) if ((C.floorY || 0) < 1 && Math.hypot(C.x - cx, C.z - cz) < Math.max(hx, hz) + 0.6) return false;
    for (const H of W.houses || []) { const hc = Math.cos(H.yaw), hs = Math.sin(H.yaw), dx = cx - H.x, dz = cz - H.z; if (Math.abs(dx * hc - dz * hs) < (H.hw || 6) + hx + 0.8 && Math.abs(dx * hs + dz * hc) < (H.hd || 5) + hz + 0.8) return false; }
    if (W.treeSpots && W.treeSpots.some(([tx, tz]) => Math.hypot(tx - cx, tz - cz) < Math.max(hx, hz) + 1.6)) return false;
    return true;
  }
  // a canvas texture of painted boards (made once)
  let TX = null;
  function tex() {
    if (TX) return TX;
    const cv = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
    const boards = cv(128, 128, (g, w, h) => { g.fillStyle = '#9a3426'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 16) { const k = Math.random() * 26 | 0; g.fillStyle = `rgb(${140 + k},${52 + k / 3 | 0},${38 + k / 4 | 0})`; g.fillRect(x + 1, 0, 14, h); g.fillStyle = 'rgba(40,12,8,.85)'; g.fillRect(x, 0, 1.6, h); }
      for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '225,205,185' : '40,20,14'},${(Math.random() * 0.18).toFixed(2)})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 2 + Math.random() * 12); } });
    const straw = cv(64, 64, (g, w, h) => { g.fillStyle = '#c9a65a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { g.strokeStyle = `rgba(${Math.random() < 0.5 ? '240,215,140' : '120,90,40'},0.8)`; g.lineWidth = 1; g.beginPath(); const x = Math.random() * w, y = Math.random() * h, a = Math.random() * 6.28; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8); g.stroke(); } });
    return TX = { boards, straw };
  }
  const nonIdx = g => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); if (!q.attributes.uv) q.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2)); return q; };
  const merge = list => mergeGeometries(list.map(nonIdx));
  // the coop: a red board hen house on four legs, a tin roof, a pop door and a ramp, a nest box on the side with a lid
  function buildCoop(K, cx, cz, yaw, y0) {
    const W = K.W, T = tex(), g = new THREE.Group(); g.position.set(cx, y0, cz); g.rotation.y = yaw; K.level.add(g);
    const lo = !!(ZA().C && ZA().C.mobile);
    const wood = new THREE.MeshStandardMaterial({ map: T.boards, roughness: 0.85 }), trim = new THREE.MeshStandardMaterial({ color: 0xeee7d8, roughness: 0.7 }), tin = new THREE.MeshStandardMaterial({ color: 0x8d9296, roughness: 0.45, metalness: 0.7 }),
      post = new THREE.MeshStandardMaterial({ color: 0x6e5236, roughness: 0.9 }), dark = new THREE.MeshBasicMaterial({ color: 0x0b0907 }), straw = new THREE.MeshStandardMaterial({ map: T.straw, roughness: 1 }), steel = new THREE.MeshStandardMaterial({ color: 0xbfc4c8, roughness: 0.3, metalness: 0.85 });
    const B = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => { const b = new THREE.BoxGeometry(w, h, d); if (rx || ry || rz) b.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))); return b.translate(x, y, z); };
    const add = (geo, mat, sh = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = sh && !lo; m.receiveShadow = true; g.add(m); return m; };
    const L0 = 0.45, Hh = 0.75, hw = 0.65, hd = 0.45, ridge = 0.42;
    // the house: walls (boards), gable ends
    const walls = [B(hw * 2, Hh, 0.03, 0, L0 + Hh / 2, -hd), B(0.03, Hh, hd * 2, -hw, L0 + Hh / 2, 0), B(0.03, Hh, hd * 2, hw, L0 + Hh / 2, 0),
      B(0.75, Hh, 0.03, 0.275, L0 + Hh / 2, hd), B(0.15, Hh, 0.03, -0.575, L0 + Hh / 2, hd), B(0.4, Hh - 0.32, 0.03, -0.3, L0 + 0.32 + (Hh - 0.32) / 2, hd), B(hw * 2, 0.03, hd * 2, 0, L0, 0)];
    for (const sx of [-1, 1]) { const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute(sx > 0 ? [hw, 0, -hd, hw, 0, hd, hw, ridge, 0] : [-hw, 0, hd, -hw, 0, -hd, -hw, ridge, 0], 3)); tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 0.6], 2)); tri.computeVertexNormals(); tri.translate(0, L0 + Hh, 0); walls.push(tri); }
    add(merge(walls), wood);
    // trim: corner boards, a frame round the pop door, the X on the door end
    add(merge([...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => B(0.05, Hh + 0.02, 0.05, sx * hw, L0 + Hh / 2, sz * hd)), B(0.04, 0.34, 0.035, -0.52, L0 + 0.16, hd + 0.01), B(0.04, 0.34, 0.035, -0.08, L0 + 0.16, hd + 0.01), B(0.48, 0.04, 0.035, -0.3, L0 + 0.33, hd + 0.01),
      B(0.04, 0.6, 0.02, 0.32, L0 + 0.37, hd + 0.02, 0, 0, 0.6), B(0.04, 0.6, 0.02, 0.32, L0 + 0.37, hd + 0.02, 0, 0, -0.6)]), trim);
    add(new THREE.PlaneGeometry(0.4, 0.3).translate(-0.3, L0 + 0.17, hd + 0.005), dark, false);   // the pop hole
    // the tin roof: two sheets meeting at the ridge, overhanging, a ridge cap
    { const run = hd + 0.12, sl = Math.hypot(run, ridge), ang = Math.atan2(ridge, run), rp = [];
      for (const s of [-1, 1]) rp.push(B(hw * 2 + 0.24, 0.02, sl, 0, L0 + Hh + ridge / 2 + 0.02, s * run / 2, s * ang, 0, 0));
      rp.push(B(hw * 2 + 0.26, 0.04, 0.08, 0, L0 + Hh + ridge + 0.02, 0)); add(merge(rp), tin); }
    // legs and the ramp (with cleats)
    add(merge([...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => B(0.07, L0, 0.07, sx * (hw - 0.05), L0 / 2, sz * (hd - 0.05))),
      B(0.3, 0.025, 0.9, -0.3, L0 / 2 - 0.01, hd + 0.38, Math.atan2(L0, 0.82), 0, 0), ...[0.2, 0.4, 0.6].map(k => B(0.28, 0.02, 0.02, -0.3, L0 - L0 * k + 0.012, hd + 0.04 + 0.82 * k, Math.atan2(L0, 0.82), 0, 0))]), post);
    // the nest box on the +x side: a box with an open front lip, straw inside, a hinged lid
    const nx = hw + 0.19;
    add(merge([B(0.36, 0.02, 0.62, nx, L0 + 0.1, 0), B(0.36, 0.36, 0.02, nx, L0 + 0.28, -0.3), B(0.36, 0.36, 0.02, nx, L0 + 0.28, 0.3), B(0.02, 0.36, 0.62, nx + 0.18, L0 + 0.28, 0), B(0.36, 0.1, 0.02, nx, L0 + 0.15, 0.3)]), wood);
    add(B(0.32, 0.04, 0.56, nx, L0 + 0.13, 0), straw, false);
    const lidP = new THREE.Group(); lidP.position.set(hw, L0 + 0.47, 0); g.add(lidP);
    const lid = new THREE.Mesh(B(0.42, 0.025, 0.68, 0.21, 0, 0, 0, 0, -0.18), tin); lid.castShadow = !lo; lidP.add(lid);
    // a galvanised feeder and a waterer out front
    { const fd = new THREE.LatheGeometry([[0, 0], [0.16, 0], [0.17, 0.03], [0.09, 0.05], [0.09, 0.32], [0.1, 0.34], [0, 0.36]].map(([r, y]) => new THREE.Vector2(r, y)), 14); add(fd.clone().translate(0.55, 0, 0.95), steel); add(fd.clone().scale(0.8, 0.8, 0.8).translate(-0.85, 0, 1.0), steel); }
    g.updateMatrixWorld(true); for (const o of g.children) { o.matrixAutoUpdate = o === lidP; o.updateMatrix(); }
    // solid: the house + its nest box (the ramp you can walk over)
    const [sx, sz] = L2W(cx, cz, yaw, 0.1, 0); K.solid(sx, sz, hw + 0.42, hd + 0.08, yaw, y0 + L0 + Hh + ridge, 'wood', y0);
    K.paint && K.paint(...L2W(cx, cz, yaw, 0, 1.8), 2.6, 'dirt', 0.6);
    const P = (lx, lz) => L2W(cx, cz, yaw, lx, lz);
    const [nwx, nwz] = P(nx, 0), [dx, dz] = P(-0.3, hd + 0.85), [yx, yz] = P(0, 2.4);
    const eggSlots = [[-0.18, 0.04], [-0.05, -0.06], [0.08, 0.05], [0.18, -0.04], [-0.1, 0.13], [0.04, -0.15]].map(([a, b], i) => { const [x, z] = P(nx + b * 0.6, a); return [x, y0 + L0 + 0.17, z, i * 0.7]; });
    return { key: 'coop:maple', hens: true, yaw, door: { x: dx, z: dz }, yard: { x: yx, z: yz }, nest: { x: nwx, y: y0 + L0 + 0.25, z: nwz, floorY: y0 }, eggs: 0, layT: 40, eggSlots, lid: lidP, lidA: 0, use: P(nx + 0.55, 0) };
  }
  // the parrot's perch: a T-stand on a heavy foot with a seed cup
  function buildPerch(K, x, z, y0, yaw) {
    const lo = !!(ZA().C && ZA().C.mobile), g = new THREE.Group(); g.position.set(x, y0, z); g.rotation.y = yaw; K.level.add(g);
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a6a46, roughness: 0.8 }), metal = new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.4, metalness: 0.8 });
    const parts = [new THREE.CylinderGeometry(0.025, 0.03, 1.35, 8).translate(0, 0.675, 0), new THREE.CylinderGeometry(0.018, 0.018, 0.6, 8).rotateZ(Math.PI / 2).translate(0, 1.36, 0), new THREE.CylinderGeometry(0.22, 0.26, 0.05, 16).translate(0, 0.025, 0)];
    const m = new THREE.Mesh(merge(parts), wood); m.castShadow = !lo; g.add(m);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.05, 12).translate(0.24, 1.41, 0), metal); g.add(cup);
    g.updateMatrixWorld(true); for (const o of g.children) { o.matrixAutoUpdate = false; o.updateMatrix(); }
    K.solid(x, z, 0.16, 0.16, 0, y0 + 1.4, 'wood', y0, { vault: false });
    const [bx, bz] = L2W(x, z, yaw, -0.12, 0);
    return { x, z, y0, bird: { x: bx, y: y0 + 1.38, z: bz, yaw: yaw + Math.PI / 2 } };
  }
  A.onBuild('*', (K, A2) => {
    PETS.coops = []; PETS.perch = null; PETS.cowHome = null;
    const W = K.W || A.world; if (!W) return;
    const m = W.mapId;
    try {
      if (m === 'maple') {
        // the backyard coop: in the nearest back yard to home with room for it (and the hens round it)
        const homes = (W.houses || []).filter(H => H.sid), HOME = homes.find(H => H.x === -44 && H.z === 17) || homes[0]; if (!HOME) return;
        const HL = (H, lx, lz) => { const c = Math.cos(H.yaw), s = Math.sin(H.yaw), f = H.flip || 1; return [H.x + lx * f * c + lz * s, H.z - lx * f * s + lz * c]; };
        const list = homes.slice().sort((a, b) => Math.hypot(a.x - HOME.x, a.z - HOME.z) - Math.hypot(b.x - HOME.x, b.z - HOME.z)).slice(0, 8);
        let done = false;
        for (const H of list) { for (const [lx, lz] of [[-4.2, -10.4], [3.8, -10.6], [-1.5, -10.8], [-7.2, -9.6], [6.6, -9.8]]) {
          const [x, z] = HL(H, lx, lz), yaw = H.yaw;   /* (the coop faces the house) */
          if (!clearRect(W, x, z, 1.3, 1.0, yaw)) continue; const [yx, yz] = L2W(x, z, yaw, 0, 2.4); if (!clearRect(W, yx, yz, 1.6, 1.0, yaw)) continue;
          PETS.coops.push(buildCoop(K, x, z, yaw, 0)); done = true; break; } if (done) break; }
      } else if (m === 'jungle') {
        // the village's own coop (built by maps/jungle.js): its nest box
        const kx = -96.2, kz = -53.75, has = W.boxes.some(b => Math.hypot(b.x - kx, b.z - kz) < 0.3);
        if (has) { const y = W.groundY(kx, kz, 0); PETS.coops.push({ key: 'coop:jungle', hens: false, yaw: 0, door: { x: kx + 0.15, z: kz + 1.2 }, yard: { x: kx + 1.2, z: kz + 0.75 }, nest: { x: kx, y: y + 0.85, z: kz + 0.5, floorY: y }, eggs: 0, layT: 40, eggSlots: null, lid: null, reach: 2.8 }); }
        // the cow's pasture and the parrot's perch: open ground by the village
        const free = (x0, z0, r, maxR) => { for (let R = 0; R <= maxR; R += 1) for (let k = 0; k < (R ? 10 : 1); k++) { const a = k / 10 * 6.28, x = x0 + Math.cos(a) * R, z = z0 + Math.sin(a) * R; if (clearRect(W, x, z, r, r, 0)) return { x, z }; } return null; };
        const ch = free(-84, -47, 2.2, 14); if (ch) PETS.cowHome = ch;
        const pp = free(-90.5, -45.5, 0.6, 8); if (pp) PETS.perch = buildPerch(K, pp.x, pp.z, W.groundY(pp.x, pp.z, 0), Math.PI * 0.25);
      }
    } catch (e) { console.error('[pets] build', e); }
  });

  // ================================================================ THE ANIMALS (a pool of chooser spots that follow them)
  const SLOTS = []; for (let i = 0; i < 6; i++) SLOTS.push({ x: 99999, z: 99999, y: 0.3, floorY: 0, e: null });
  let instRef = null, instMine = [];
  const myInst = () => { const L = ACT.instances; if (L !== instRef) { instRef = L; instMine = (L || []).filter(i => i.def.id === 'pets.animal'); } return instMine; };
  A.tick(() => {
    const Z = ZA(), P = Z.P, W = Z.world; if (!P || !W || !Z.G || Z.G.state === 'title') return true;
    const px = P.s.pos.x, pz = P.s.pos.z, gy = P.s.gy || 0, me = myId();
    const near = []; for (const e of PETS.ents.values()) { if (!e.m || e.inside || e.holder) continue; const d = Math.hypot(e.x - px, e.z - pz); if (d < 7) near.push([d, e]); }
    near.sort((a, b) => a[0] - b[0]);
    const I = myInst();
    I.forEach((ins, k) => { const e = near[k] && near[k][1]; ins.rec.e = e || null;
      if (!e) { ins.x = ins.z = 99999; ins.obj = null; return; }
      const fy = Math.abs(e.y - gy) < 1.2 ? gy : e.y, top = e.kind === 'cow' ? 1.15 : e.kind === 'hen' ? 0.3 : 0.22;
      const fx = e.kind === 'cow' ? Math.sin(e.yaw) * 0.2 : 0, fz = e.kind === 'cow' ? Math.cos(e.yaw) * 0.2 : 0;
      ins.x = e.x + fx; ins.z = e.z + fz; ins.floorY = fy; ins.y = e.y - fy + top;
      ins.obj = e.kind === 'cat' ? (e.m.collar || null) : e.kind === 'hen' ? e.m.bodyG : e.m.head; });
    return true;
  });
  const FOOD = ['milk', 'egg', 'soup', 'beans', 'bread', 'bar', 'cereal', 'chips'];
  const foodIn = G => FOOD.find(id => (G.inv[id] || 0) > 0);
  const fname = id => (ITEMS[id] ? ITEMS[id].name : id).toLowerCase();
  A.registerSpot({
    id: 'pets.animal', map: '*', radius: 2.4, where: () => SLOTS, bias: -0.015,
    label: c => { const e = c.rec.e; if (!e) return ''; if (e.kind === 'cat') return e.owner === myId() || e.name ? Nm(e) : 'The cat'; if (e.kind === 'hen') return e.name ? Nm(e) + ' the hen' : 'The hen'; return e.name ? Nm(e) + ' the cow' : 'The cow'; },
    sub: c => { const e = c.rec.e; if (!e) return ''; if (e.kind === 'cat') return (e.flags & 1 || e.growl > 0.5) ? 'it\'s hissing at something!' : e.owner === myId() ? 'pet · pick up · follow · name' : 'pet · pick up · feed · name'; if (e.kind === 'hen') return 'name her · eggs in the coop'; return 'milk · pet · name'; },
    canUse: (G, Pl, c) => { const e = c.rec.e; if (!e || !e.m || e.holder) return false; const d = Math.hypot(Pl.s.pos.x - e.x, Pl.s.pos.z - e.z); if (d > (e.kind === 'cow' ? 2.6 : 2.0)) return false; if (window.ZA_CARRY && window.ZA_CARRY.busy()) return false; return true; },
    use: c => { const e = c.rec.e; if (!e) return; c.face(e.x, e.z); menu(c, e); },
  });

  function menu(c, e) {
    const G = c.G, mine = e.owner === myId(), f = foodIn(G), cat = e.kind === 'cat', cow = e.kind === 'cow', hiss = (e.flags & 1) || e.growl > 0.5;
    const breed = cat ? (PETS.CAT_BREEDS[e.var] || {}).name || 'cat' : e.kind;
    c.minigame(host => {
      host.title(e.name ? Nm(e) : cat ? 'The cat' : cow ? 'The cow' : 'The hen');
      const info = document.createElement('div'); info.style.cssText = 'width:100%;text-align:center;font-size:15px;opacity:.85;overflow-wrap:anywhere';
      info.textContent = cat ? `A ${breed}${mine ? ' · yours · ' + (e.fol ? 'following you' : 'staying') : ''}${hiss ? ' · hissing — the dead are near!' : ''}` : cow ? (e.dry || (e.dryT || 0) > G.t ? 'Milked not long ago' : 'Swishing her tail at the flies') : 'Clucking and scratching about';
      host.el.appendChild(info);
      const grid = document.createElement('div'); grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;width:100%'; host.el.appendChild(grid);
      const keys = [];
      const btn = (label, fn, why = '') => { const b = host.button(label, () => { if (why) { A.toast(why, 'grey'); return; } host.close(label); fn(); }); if (why) b.style.opacity = '.45'; grid.appendChild(b); keys.push(() => { if (why) { A.toast(why, 'grey'); return; } host.close(label); fn(); }); };
      if (cat) {
        btn('Pet', () => doPet(c, e), hiss ? 'It\'s too spooked to be petted' : '');
        btn('Pick up', () => doPickup(c, e), hiss ? 'It\'d scratch you to pieces right now' : '');
        if (!mine) btn(f ? `Feed (${fname(f)})` : 'Feed (no food)', () => doFeed(c, e, f), f ? '' : 'You have nothing it would eat');
        else btn(e.fol ? 'Stay here' : 'Follow me', () => { act(e, e.fol ? 'stay' : 'follow'); say(e.fol ? `${Nm(e)} stays here` : `${Nm(e)} follows you`, 'grey', 'heart'); e.fol = !e.fol; });
      } else if (cow) {
        const dry = e.dry || (e.dryT || 0) > G.t;
        btn('Milk her', () => doMilk(c, e), dry ? 'She\'s been milked — give her a while' : (G.inv.bottle || 0) < 1 ? 'You need an empty bottle' : '');
        btn('Pet', () => doPet(c, e));
      }
      btn(e.name ? 'Rename' : 'Name', () => nameDialog(c, e));
      host.foot(isTouch() ? 'Tap a button.' : 'Press 1–4, or click.');
      host.onKey((code, down) => { if (!down) return; const n = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4 }[code]; if (n != null && keys[n]) keys[n](); });
    }, { title: e.name || e.kind });
  }

  // ---- pet it: kneel (or stand at the bed), stroke its back with your hand; it purrs
  function doPet(c, e) {
    const S = c.S, low = e.kind !== 'cow' && e.y - (S.gy || 0) < 0.35, t0 = performance.now();
    c.face(e.x, e.z);
    if (low) { try { c.anim('Fixing_Kneeling'); c.later(() => c.animStop(0.35), 2.6); } catch { } }
    c.hands(1, out => { const m = e.m; if (!m || !m.torso || e.holder) return false; const t = (performance.now() - t0) / 1000, u = 0.5 + 0.5 * Math.sin(t * 3.4);
      if (e.kind === 'cow') m.neck.localToWorld(out.set(0.06, 0.1, 0.05 + u * 0.06)); else m.torso.localToWorld(out.set(0, 0.17, 0.2 - u * 0.36)); return true; }, { inT: low ? 0.7 : 0.4, hold: 2.1, out: 0.4, curl: 0.12 });
    const p = { x: e.x, y: e.y + 0.3, z: e.z };
    for (const t of [0.8, 1.4, 2.0]) c.later(() => c.sound('act/j_stroke', V3(p.x, p.y, p.z), { n: 3, gain: 0.12, rate: 0.85, ref: 1.2 }), t);
    act(e, 'pet');
    if (e.kind === 'cow') c.later(() => SFX.moo({ x: e.x, y: e.y + 1.4, z: e.z }, 0.6), 1.2);
    else if (e.kind === 'hen') c.later(() => SFX.cluck({ x: e.x, y: e.y + 0.3, z: e.z }, 3), 0.6);
    c.later(() => {
      const lines = e.kind === 'cat' ? [`${Nm(e)} pushes ${'its'} head into your hand. Purring like a little engine.`, 'So soft. For a second the world is normal.', `${Nm(e)} rolls over. It's a trap — don't touch the belly.`, 'A slow blink. That means it trusts you.']
        : ['Warm, and she smells of hay.', 'She leans into it. Heavy.', 'A big wet nose snuffles your sleeve.'];
      c.think(pick(lines), 2.6);
      c.buff('calm', 45, { label: 'Calm', icon: e.kind === 'cat' ? '🐈' : '🐄', stamina: 1.2 });
    }, 2.2);
  }
  // ---- pick it up (CARRY: in both arms; put it down anywhere, or on a bed, or throw it — it lands on its feet)
  function doPickup(c, e) {
    const CY = window.ZA_CARRY; if (!CY || CY.busy()) { say('Your hands are full', 'grey'); return; }
    const m = e.m; if (!m) return;
    try { c.hands(0, null); c.hands(1, null); c.hands(-1, null); c.animStop(0.15); } catch { }   /* (petting's hand and kneel off first) */
    m.w.stand = 0; m.w.sit = 1; m.w.lie = 0; m.w.down = 0; m.animate(0.016, { pose: 'sit', speed: 0 });
    m.root.position.set(e.x, e.y, e.z); m.root.quaternion.setFromAxisAngle(V3(0, 1, 0), e.yaw); m.root.updateMatrixWorld(true);
    const ok = CY.pickup(m.root, { hands: 2, weight: 4, name: e.name || 'cat', id: 'pet:' + e.id,
      onDrop: info => { const how = info.how; act(e, 'drop', { x: Math.round(info.x * 100) / 100, y: Math.round(info.y * 100) / 100, z: Math.round(info.z * 100) / 100, how });
        if (how === 'throw') A.think(pick(['It twists in the air and lands on its feet. Of course it does.', 'It lands, glares at you, and stalks off.']), 2.4);
        else if (Math.random() < 0.5) SFX.meow({ x: info.x, y: info.y + 0.2, z: info.z }, 0.7, 1);
        return 'remove'; } });
    if (!ok) { say('You can\'t pick it up right now', 'grey'); return; }
    act(e, 'hold'); e.holder = myId();
    c.later(() => { SFX.meow({ x: e.x, y: e.y + 0.3, z: e.z }, 0.6, 1); A.think(pick([`${Nm(e)} goes limp in your arms, purring.`, 'Heavier than it looks. Warm, too.', `${Nm(e)} headbutts your chin.`]), 2.4); }, 0.7);
  }
  let pickupTip = false;
  // ---- feed it: it's yours (and follows you)
  function doFeed(c, e, f) {
    const G = c.G; if (!f || !(G.inv[f] > 0)) return;
    G.inv[f]--;
    try { c.anim('PickUp_Table'); } catch { try { c.anim('Interact', { up: true }); } catch { } }
    c.later(() => { try { c.SND.eat(); } catch { } }, 1.2);
    act(e, 'feed'); e.owner = myId(); e.fol = true;
    const n = e.name || (e.tag || pick(CAT_NAMES));
    c.later(() => { say(`It eats every bit of the ${fname(f)}, then winds round your legs. It's yours now — it follows you.${e.name ? '' : ' Give it a name?'}`, 'good', 'heart'); if (!e.name) c.later(() => nameDialog(c, e, n), 1.6); }, 1.4);
    try { const S = ZA().STATS; S && S.event && S.event('activity', { id: 'pets.adopt' }); } catch { }
  }
  // ---- milk the cow: kneel at her flank, both hands at the udder, squirt, squirt — the empty bottle fills
  function milkInto(c, udder, sideOf, done, gain = 1, out0 = 0.5) {
    const S = c.S, gy = S.gy || 0, ux = udder().x, uz = udder().z;
    const dx = S.pos.x - ux, dz = S.pos.z - uz, L = Math.hypot(dx, dz) || 1, side = sideOf();
    let pv = { x: ux + side.x * out0, z: uz + side.z * out0 }; const W = c.world;
    if ((W.walkable && !W.walkable(pv.x, pv.z)) || !W.los(V3(S.pos.x, gy + 1, S.pos.z), V3(pv.x, gy + 1, pv.z))) pv = { x: ux + dx / L * out0, z: uz + dz / L * out0 };
    let h = null; try { h = c.pose('crouch', { at: { x: ux, z: uz, y: 0.4, yaw: Math.atan2(ux - pv.x, uz - pv.z), floorY: gy }, pivot: pv, stand: pv, enter: 0.5, exit: 0.4, prompt: () => ({ label: 'Milking…', sub: '', go: () => { } }) }); } catch (e) { console.warn('[pets] pose', e); }
    const t0 = performance.now();
    for (const sd of [1, -1]) c.hands(sd, out => { const u = udder(); const t = (performance.now() - t0) / 1000, ph = Math.sin(t * 7 + (sd > 0 ? 0 : Math.PI)); out.set(u.x + side.z * 0.04 * sd + side.x * 0.05, u.y - 0.03 * ph, u.z - side.x * 0.04 * sd + side.z * 0.05); return true; }, { inT: 0.6, hold: 3.6, out: 0.4, curl: 0.85 });
    let n = 0; const sq = () => { if (n++ > 11) return; const u = udder(); SFX.squirt({ x: u.x, y: u.y - 0.2, z: u.z }, gain); c.later(sq, 0.3); }; c.later(sq, 0.8);
    c.later(() => { if (h && h.leave) try { h.leave(); } catch { } done(); }, 4.6);
  }
  function doMilk(c, e) {
    const G = c.G; if ((G.inv.bottle || 0) < 1) { say('You need an empty bottle', 'grey'); return; }
    act(e, 'milk'); e.dryT = G.t + 200;
    const udder = () => { const m = e.m; const o = V3(); if (m && m.torso) m.torso.localToWorld(o.set(0, -0.19, -0.16)); else o.set(e.x, e.y + 0.6, e.z); return o; };
    const sideOf = () => { const S = c.S, s = Math.sin(e.yaw), co = Math.cos(e.yaw), rx = co, rz = -s, k = (S.pos.x - e.x) * rx + (S.pos.z - e.z) * rz >= 0 ? 1 : -1; return { x: rx * k, z: rz * k }; };
    milkInto(c, udder, sideOf, () => { if ((G.inv.bottle || 0) < 1) return; G.inv.bottle--; c.addItem('milk', 1); say('A bottle of fresh, warm milk', 'good', 'bottle'); c.think(pick(['Still warm. Real milk — not powder from a can.', 'She didn\'t kick me once. Good girl.']), 2.6); }, 1, 1.05);
  }
  // ---- the desert's nanny goats (maps/desert.js W.critters): milk them too
  A.registerSpot({
    id: 'pets.goatMilk', map: 'desert', radius: 1.5, los: false,
    where: W => (W.critters || []).filter(cm => cm.kind === 'goat' && !cm.high && !cm.lie && cm.g && cm.g.scale.x > 0.9).map(cm => { const p = cm.at(0.3, 0.42, -0.2); return { x: p.x, z: p.z, y: p.y - cm.y0, yaw: 0, floorY: cm.y0, rec: { cm } }; }),
    label: 'Milk the goat', sub: c => (c.G.inv.bottle || 0) > 0 ? 'into your empty bottle' : 'you need an empty bottle',
    canUse: (G, P, c) => { const cm = c.rec.cm; if (c.state.busy) return false; if ((cm.milkT || 0) > G.t) return 'She\'s been milked. Later.'; return (G.inv.bottle || 0) > 0 ? true : 'You need an empty bottle'; },
    use(c) {
      const cm = c.rec.cm, G = c.G; c.state.busy = true; cm.milkT = G.t + 240; cm.pet = 6;
      const ud = cm.at(0, 0.27, -0.24), udder = () => V3(ud.x, ud.y, ud.z);
      const sideOf = () => { const S = c.S, s = Math.sin(cm.yaw), co = Math.cos(cm.yaw), k = (S.pos.x - cm.x) * co + (S.pos.z - cm.z) * -s >= 0 ? 1 : -1; return { x: co * k, z: -s * k }; };
      c.later(() => { try { c.sound('act/goat', V3(cm.muzzle.x, cm.muzzle.y, cm.muzzle.z), { n: 3, gain: 0.5, ref: 2 }); } catch { } }, 1.5);
      milkInto(c, udder, sideOf, () => { c.state.busy = false; if ((G.inv.bottle || 0) < 1) return; G.inv.bottle--; c.addItem('milk', 1); say('A bottle of goat\'s milk', 'good', 'bottle'); c.think(pick(['Goat\'s milk. Tangy. Still food.', 'She chewed my hair the whole time.']), 2.6); }, 0.8);
    },
    reset(I) { I.state.busy = false; },
  });

  // ================================================================ THE COOPS: collect the eggs
  A.registerSpot({
    id: 'pets.eggs', map: ['maple', 'jungle'], radius: 1.7, los: false,
    where: () => PETS.coops.map(Cp => ({ x: Cp.nest.x, z: Cp.nest.z, y: Cp.nest.y - Cp.nest.floorY, yaw: 0, floorY: Cp.nest.floorY, rec: { Cp } })),
    label: c => { const n = c.rec.Cp.eggs; return n > 0 ? `Collect the eggs (${n})` : 'The nest box'; },
    sub: c => c.rec.Cp.eggs > 0 ? 'fresh eggs: put them in a fridge, then fry them' : 'the hens lay by day',
    canUse: (G, P, c) => { const Cp = c.rec.Cp, d = Math.hypot(P.s.pos.x - Cp.nest.x, P.s.pos.z - Cp.nest.z); if (d > (Cp.reach || 1.6)) return false; return Cp.eggs > 0 ? true : 'No eggs yet — the hens lay by day'; },
    use(c) {
      const Cp = c.rec.Cp, n = Cp.eggs, p = Cp.nest; if (n < 1) return;
      c.face(p.x, p.z); Cp.lidOpen = 2.2;
      c.hands(1, { x: p.x, y: p.y - 0.02, z: p.z }, { inT: 0.45, hold: 0.9, out: 0.4, curl: 0.8 });
      c.sound('r/rummage', V3(p.x, p.y, p.z), { n: 29, gain: 0.15, rate: 1.4, ref: 1.2 });
      for (const e of PETS.ents.values()) if (e.kind === 'hen' && Math.hypot(e.x - p.x, e.z - p.z) < 4) { SFX.cluck({ x: e.x, y: e.y + 0.3, z: e.z }, 3); break; }
      c.later(() => { if (Cp.eggs < 1) return; const k = Cp.eggs; Cp.eggs = 0; act(null, 'eggs', { c: Cp.key }); c.addItem('egg', k); say(`${k} fresh egg${k > 1 ? 's' : ''}, still warm — put them in a fridge to fry them`, 'good', 'egg'); }, 0.8);
    },
  });
  // ---- fresh eggs into a fridge: the kitchen's carton has them (kitchen.js counts eggs used per house)
  const fridgeHouse = cc => cc.house || (A.world.houseAt ? A.world.houseAt(cc.x, cc.z, (cc.floorY || 0) + 0.5) : null);
  A.registerSpot({
    id: 'pets.fridge', map: '*', radius: 1.5, bias: -0.08,   /* (only there while you carry fresh eggs: wins over the fridge's search) */
    where: W => W.containers.filter(cc => cc.kind === 'fridge' && !/sample|drink|bar/i.test(cc.label || '')).map(cc => ({ x: cc.x, z: cc.z, y: 1.05, yaw: cc.stand ? cc.stand.yaw : cc.yaw || 0, floorY: cc.floorY ?? (cc.y > 2.4 ? cc.y - 1.2 : 0), c: cc, rec: { kind: 'fridge', H: fridgeHouse(cc) } })),
    label: c => `Put the fresh eggs in the fridge (${c.G.inv.egg || 0})`, sub: 'then take the carton out and fry them on the stove',
    canUse: G => (G.inv.egg || 0) > 0,
    use(c) {
      const G = c.G, n = G.inv.egg || 0, p = c.at, cc = c.c; if (n < 1) return;
      c.face(p.x, p.z); c.hands(1, { x: p.x, y: p.y, z: p.z }, { inT: 0.35, hold: 0.5, out: 0.35, curl: 0.85 });
      c.later(() => { try { if (cc && c.world.open(cc)) c.SND.opening && c.SND.opening('fridge', V3(cc.x, cc.y, cc.z)); } catch { } }, 0.2);
      c.later(() => { if ((G.inv.egg || 0) < 1) return; const k = G.inv.egg; G.inv.egg = 0; const s = kbSaved(); s.eggs ||= {}; const key = c.rec.H ? c.rec.H.id : 'x'; s.eggs[key] = Math.max(-12, (s.eggs[key] || 0) - k); s.fresh ||= {}; s.fresh[key] = Math.min(18, (s.fresh[key] || 0) + k);   /* [w9] integration: fresh from the coop — fryable past day 3 (kitchen.js) */
        say(`${k} fresh egg${k > 1 ? 's' : ''} in the carton. Take it out and fry them on the stove.`, 'good', 'egg'); }, 0.7);
    },
  });

  // ================================================================ THE PARROT: say something, it says it back
  let talkN = 0;
  A.registerSpot({
    id: 'pets.parrot', map: 'jungle', radius: 2.4, los: false,
    where: () => PETS.perch ? [{ x: PETS.perch.bird.x, z: PETS.perch.bird.z, y: PETS.perch.bird.y - PETS.perch.y0 + 0.15, yaw: 0, floorY: PETS.perch.y0 }] : [],
    label: () => ['Say hello to the parrot', 'Whistle at the parrot', 'Laugh at the parrot'][talkN % 3], sub: 'it repeats what it hears',
    canUse: (G, P, c) => { if (c.state.busy) return false; c.obj = PETS.PAR.m ? PETS.PAR.m.head : null; c.spot.obj = c.obj; return true; },
    use(c) {
      const k = ['hello', 'whistle', 'laugh'][talkN++ % 3], S = c.S, mouth = { x: S.pos.x, y: (S.gy || 0) + 1.6, z: S.pos.z }, fem = !!(c.P && (c.P.female || (c.P.s && c.P.s.female)));
      c.state.busy = true; c.face(PETS.perch.bird.x, PETS.perch.bird.z);
      try { c.anim('Interact', { up: true }); } catch { }
      if (k === 'hello') c.sound(fem ? 'r/v_hello_f' : 'r/v_hello_m', mouth, { n: fem ? 9 : 1, gain: 0.7, ref: 2 });
      else if (k === 'whistle') SFX.whistle(mouth, 0.8, 1);
      else c.sound(fem ? 'r/v_laugh_f' : 'r/v_laugh_m', mouth, { n: 5, gain: 0.6, ref: 2 });
      c.later(() => { parrotMimic(k, { f: fem }); }, k === 'whistle' ? 1.4 : 1.6);
      c.later(() => { c.state.busy = false; c.think(pick(['It said it right back. Creepy. Brilliant.', 'Clever bird. It\'ll repeat a gunshot too — careful.', 'It bobs its head, pleased with itself.']), 2.6); }, 3.2);
    },
    reset(I) { I.state.busy = false; },
  });

  // ================================================================ NAME IT (a text box; Enter or Save)
  function nameDialog(c, e, suggest = '') {
    A.minigame(host => {
      host.title(e.name ? `Rename ${e.name}` : `Name the ${e.kind}`);
      const wrap = document.createElement('div'); wrap.style.cssText = 'width:100%;display:flex;flex-direction:column;gap:10px;align-items:stretch';
      const inp = document.createElement('input'); inp.id = 'petNameIn'; inp.type = 'text'; inp.maxLength = 18; inp.autocomplete = 'off'; inp.setAttribute('autocapitalize', 'words'); inp.setAttribute('enterkeyhint', 'done'); inp.spellcheck = false;
      inp.placeholder = 'Type a name'; inp.value = e.name || suggest || '';
      inp.style.cssText = 'font:600 22px Oswald,system-ui,sans-serif;padding:10px 12px;border-radius:8px;border:2px solid rgba(255,210,122,.6);background:rgba(0,0,0,.45);color:#fff3d6;text-align:center;min-height:48px;width:100%;box-sizing:border-box;outline:none';
      wrap.appendChild(inp);
      const sug = document.createElement('div'); sug.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;justify-content:center';
      const pool = e.kind === 'cat' ? CAT_NAMES : e.kind === 'hen' ? ['Henrietta', 'Nugget', 'Penny', 'Clucky', 'Daisy', 'Goldie', 'Pecky', 'Butterscotch'] : ['Bessie', 'Daisy', 'Buttercup', 'Clover', 'Moo-Moo', 'Rosie', 'Bella', 'Hazel'];
      const opts = pool.slice().sort(() => Math.random() - 0.5).slice(0, 3);
      for (const n of opts) { const b = host.button(esc(n), () => { inp.value = n; }); b.style.cssText += ';flex:1 1 0;min-width:86px;min-height:44px'; sug.appendChild(b); }
      wrap.appendChild(sug);
      const save = () => { const v = inp.value.replace(/[<>]/g, '').trim().slice(0, 18); if (!v) { inp.focus(); return; } act(e, 'name', { nm: v }); e.name = v; host.close(v); say(`Say hello to ${v}!`, 'good', 'heart'); };
      const ok = host.button('Save', save); ok.style.cssText += ';min-height:48px;font-size:18px'; wrap.appendChild(ok);
      host.el.appendChild(wrap);
      nameInput = inp; nameSave = save;
      inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); save(); } });
      host.foot(isTouch() ? 'Tap the box to type, or pick a name.' : 'Type a name and press Enter.');
      if (!isTouch()) setTimeout(() => { try { inp.focus(); inp.select(); } catch { } }, 60);
    }, { title: 'Name' }).then(() => { nameInput = null; nameSave = null; });
  }
  PETS.nameDialog = nameDialog; PETS.menu = menu; PETS.doPickup = doPickup;
}
