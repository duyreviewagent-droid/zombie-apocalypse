// ============================================================================================================
// js/dog.js — YOUR DOG. [content]
//
// On every map there's a dog to find: shut in a chain-link kennel in somebody's yard (open the gate) or a stray that
// keeps its distance until you feed it. Once it's yours it follows you, and on your word (aim at it and press E / tap
// it: the activities chooser) it stays, sits, lies down, hushes, gets petted or bandaged. It growls when the dead are
// out there (an early warning), barks when they come close, bites one that gets near you (a stagger: the host's
// zombie takes the hit like any other), can be hurt and patched up, and now and then sniffs out a cupboard nobody has
// searched yet. I (or the paw button on a touch screen) whistles it back to you.
//
// The dog is built here from rounded pieces (a German shepherd, or a yellow / black / chocolate labrador): a body,
// a neck and head with a jaw and a tongue, ears, a three-piece tail and four legs that walk / trot / gallop with real
// footfalls (two-bone IK, the feet stay planted), and sit, lie down and fall on their side. Barks, growls, yelps,
// whines and sniffs are synthesised (Web Audio). Online: everyone has their own dog; each player's game sends where
// theirs is and what it's doing a few times a second, the others draw it.
//
// Hooks: main.js imports this file (that's all it needs: it runs on the activities' per-frame tick) and stores
// snap() / restore() with the run.
// ============================================================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import ACT from './act/core.js';
import { C } from './state.js';
import { damage } from './combat.js';
import * as NET from './net.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, k) => a + (b - a) * k;
const wrapPi = a => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
const dampK = (rate, dt) => 1 - Math.exp(-rate * dt);
const ZA = () => window.ZA || null;
const A = () => ACT.A;
const mobile = () => !!C.mobile;

// ---------------------------------------------------------------- breeds
const BREEDS = [
  { id: 'shepherd', name: 'German shepherd', ears: 'up', tan: [0.60, 0.38, 0.18], dark: [0.06, 0.05, 0.045], belly: [0.72, 0.52, 0.30], saddle: true, muzzle: 0.135, tailR: 0.05, collar: 0xa3241c },
  { id: 'labY', name: 'yellow labrador', ears: 'flop', tan: [0.86, 0.68, 0.43], dark: [0.80, 0.62, 0.38], belly: [0.92, 0.79, 0.58], saddle: false, muzzle: 0.12, tailR: 0.046, collar: 0x1d4f9c },
  { id: 'labB', name: 'black labrador', ears: 'flop', tan: [0.055, 0.05, 0.045], dark: [0.04, 0.036, 0.034], belly: [0.08, 0.07, 0.065], saddle: false, muzzle: 0.12, tailR: 0.046, collar: 0xc98a1a },
  { id: 'labC', name: 'chocolate labrador', ears: 'flop', tan: [0.30, 0.17, 0.09], dark: [0.24, 0.13, 0.07], belly: [0.36, 0.22, 0.13], saddle: false, muzzle: 0.12, tailR: 0.046, collar: 0x2f7a3a },
];
const NAMES = ['Rex', 'Max', 'Bella', 'Luna', 'Duke', 'Scout', 'Bear', 'Ranger', 'Daisy', 'Ziggy', 'Rocky', 'Maggie', 'Copper', 'Sadie', 'Buster', 'Shadow'];
const SHE = new Set(['Bella', 'Luna', 'Daisy', 'Maggie', 'Sadie']);

// ---------------------------------------------------------------- shared textures / materials (made once)
let TEX = null;
function textures() {
  if (TEX) return TEX;
  const cv = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
  // fur: fine streaks running one way (multiplied over the coat colours)
  const fur = cv(128, 128, (g, w, h) => {
    g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) { const x = Math.random() * w, y = Math.random() * h, l = 3 + Math.random() * 7, v = 150 + Math.random() * 105 | 0; g.strokeStyle = `rgba(${v},${v},${v},0.55)`; g.lineWidth = 0.7 + Math.random() * 0.8; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 1.5, y + l); g.stroke(); }
  });
  // chain-link: diamonds of galvanised wire on nothing
  const chain = cv(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = '#e8eaec'; g.lineWidth = 3.2; g.lineCap = 'round';
    g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w / 2, 0); g.lineTo(w, h / 2); g.lineTo(w / 2, h); g.closePath(); g.stroke();
    g.strokeStyle = 'rgba(90,90,90,0.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(1, h / 2 + 1); g.lineTo(w / 2, 1); g.stroke();
  });
  // siding planks (weathered red barn paint)
  const plank = cv(128, 128, (g, w, h) => {
    g.fillStyle = '#7d2a1f'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) { const k = Math.random() * 30 | 0; g.fillStyle = `rgb(${110 + k},${40 + k / 3 | 0},${30 + k / 4 | 0})`; g.fillRect(0, y + 1, w, 14); g.fillStyle = 'rgba(30,10,6,0.85)'; g.fillRect(0, y, w, 1.6); }
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '210,190,170' : '40,20,14'},${(Math.random() * 0.18).toFixed(2)})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 14, 1); }
    for (let i = 0; i < 20; i++) { g.fillStyle = 'rgba(200,180,160,0.25)'; g.fillRect(Math.random() * w, Math.random() * h, 3 + Math.random() * 10, 2 + Math.random() * 4); }   // paint flaking off
  });
  const shingle = cv(128, 128, (g, w, h) => {
    g.fillStyle = '#2c2b2a'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 6; c++) { const k = Math.random() * 26 | 0, x = c * 22 + (r % 2) * 11 - 11; g.fillStyle = `rgb(${46 + k},${44 + k},${42 + k})`; g.fillRect(x + 1, r * 16 + 1, 20, 14); g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(x, r * 16 + 14, 22, 2); }
  });
  const dirt = cv(64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32); gr.addColorStop(0, 'rgba(92,70,48,0.95)'); gr.addColorStop(0.7, 'rgba(92,70,48,0.7)'); gr.addColorStop(1, 'rgba(92,70,48,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(${Math.random() < 0.3 ? '200,170,90' : '50,38,26'},0.5)`; const a = Math.random() * 6.28, r = Math.random() * 26; g.fillRect(32 + Math.cos(a) * r, 32 + Math.sin(a) * r, 1 + Math.random() * 3, 1); }
  });
  dirt.wrapS = dirt.wrapT = THREE.ClampToEdgeWrapping;
  const sign = cv(128, 64, (g, w, h) => {
    g.fillStyle = '#f2efe6'; g.fillRect(0, 0, w, h); g.strokeStyle = '#b3201a'; g.lineWidth = 5; g.strokeRect(3, 3, w - 6, h - 6);
    g.fillStyle = '#b3201a'; g.font = 'bold 19px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('BEWARE', w / 2, 27); g.fillText('OF DOG', w / 2, 50);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(110,70,30,${(Math.random() * 0.25).toFixed(2)})`; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 6, 1 + Math.random() * 3); }
  });
  sign.wrapS = sign.wrapT = THREE.ClampToEdgeWrapping;
  const blob = cv(64, 64, (g, w, h) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  blob.colorSpace = THREE.NoColorSpace;
  TEX = { fur, chain, plank, shingle, dirt, sign, blob };
  return TEX;
}

// ---------------------------------------------------------------- geometry helpers
// every piece is painted with vertex colours (the coat pattern) and merged per rigid part, so a whole dog is ~25 draws
function paint(geo, fn) {
  const p = geo.attributes.position, col = new Float32Array(p.count * 3), c = [0, 0, 0];
  for (let i = 0; i < p.count; i++) { fn(p.getX(i), p.getY(i), p.getZ(i), c); col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2]; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
const mix3 = (a, b, k, o) => { o[0] = a[0] + (b[0] - a[0]) * k; o[1] = a[1] + (b[1] - a[1]) * k; o[2] = a[2] + (b[2] - a[2]) * k; return o; };
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function ell(rx, ry, rz, x = 0, y = 0, z = 0, seg = 14) { return new THREE.SphereGeometry(1, seg, Math.max(6, seg * 0.7 | 0)).scale(rx, ry, rz).translate(x, y, z); }
// a tapered limb pointing DOWN from its pivot: length L, radius r0 at the top, r1 at the bottom, a ball at each end
function limb(L, r0, r1, seg = 9) {
  const cyl = new THREE.CylinderGeometry(r1, r0, L, seg, 1, true).translate(0, -L / 2, 0);
  return merge([cyl, ell(r0, r0, r0, 0, 0, 0, seg), ell(r1, r1, r1, 0, -L, 0, seg)]);
}
function merge(list) {
  const out = list.map(g => { if (!g.index) return g; const n = g.toNonIndexed(); g.dispose(); return n; });
  for (const g of out) { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); }
  const hasC = out.some(g => g.attributes.color);
  if (hasC) for (const g of out) if (!g.attributes.color) paint(g, (x, y, z, c) => { c[0] = c[1] = c[2] = 1; });
  const m = mergeGeometries(out, false); for (const g of out) g.dispose(); return m;
}

// ---------------------------------------------------------------- THE DOG MODEL
// local frame: +z forward, +y up, the root on the ground under the middle of the body
const FRONT = { hip: [0.074, -0.05, 0.20], L1: 0.2, L2: 0.19, L3: 0.06, bend: -1 };   // the elbow folds back
const HIND = { hip: [0.074, -0.02, -0.24], L1: 0.19, L2: 0.2, L3: 0.13, bend: 1 };    // the stifle folds forward
const POSES = {   // the body for each pose: height, forward shift, pitch (nose up < 0), roll
  stand: { ty: 0.47, tz: 0, pitch: 0, roll: 0 },
  sit: { ty: 0.32, tz: -0.08, pitch: -0.6, roll: 0 },
  lie: { ty: 0.22, tz: -0.02, pitch: 0.02, roll: 0 },
  down: { ty: 0.16, tz: 0, pitch: 0.05, roll: 1.2 },
};
const GAITS = {   // phase offsets per foot [LF, RF, LH, RH], duty (share of the stride a foot is down), swing lift
  walk: { off: [0.25, 0.75, 0, 0.5], duty: 0.62, lift: 0.055 },
  trot: { off: [0, 0.5, 0.5, 0], duty: 0.46, lift: 0.08 },
  gallop: { off: [0.62, 0.5, 0, 0.12], duty: 0.33, lift: 0.11 },
};

class DogModel {
  constructor(breed, scene) {
    const B = this.B = breed, T = textures(), lo = mobile(), seg = lo ? 10 : 16;
    this.root = new THREE.Group(); this.root.name = 'dog';
    const fur = this.fur = new THREE.MeshStandardMaterial({ vertexColors: true, map: T.fur, roughness: 0.92, metalness: 0 });
    if (!lo) { fur.bumpMap = T.fur; fur.bumpScale = 0.035; }
    const dark = new THREE.MeshStandardMaterial({ color: 0x0b0a0a, roughness: 0.25, metalness: 0.05 });
    const pink = new THREE.MeshStandardMaterial({ color: 0xc85a68, roughness: 0.45 });
    const coll = new THREE.MeshStandardMaterial({ color: B.collar, roughness: 0.6 });
    const metal = new THREE.MeshStandardMaterial({ color: 0xc9c3b0, roughness: 0.3, metalness: 0.8 });
    const shadow = !lo;
    const mk = (geo, mat, parent) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = false; parent.add(m); return m; };
    const tan = B.tan, dk = B.dark, bel = B.belly, o = [0, 0, 0];
    // the coat on the body: a black saddle over the back (shepherd), lighter underneath
    const coat = (x, y, z, c) => {
      const n = (hash3(x * 9, y * 9, z * 9) - 0.5) * 0.08;
      let k = sstep(0.0, 0.08, y + n - (z > 0.16 ? (z - 0.16) * 0.9 : 0) - (z < -0.26 ? (-0.26 - z) * 0.6 : 0));
      if (!B.saddle) k = 0.2 * sstep(0.05, 0.15, y);
      mix3(tan, dk, k, c);
      const u = sstep(-0.05, -0.14, y); mix3(c, bel, u * 0.8, c);
      const s = 0.93 + hash3(x * 31, y * 31, z * 31) * 0.1; c[0] *= s; c[1] *= s; c[2] *= s;
    };
    // ---- torso
    const torso = this.torso = new THREE.Group(); this.root.add(torso);
    const tg = merge([ell(0.13, 0.16, 0.24, 0, 0.0, 0.07, seg), ell(0.122, 0.165, 0.14, 0, -0.01, 0.19, seg), ell(0.108, 0.12, 0.17, 0, 0.03, -0.12, seg), ell(0.112, 0.128, 0.12, 0, 0.035, -0.24, seg),
      ell(0.05, 0.1, 0.08, 0.075, 0.03, 0.2, 8), ell(0.05, 0.1, 0.08, -0.075, 0.03, 0.2, 8),   /* shoulder blades */
      ell(0.06, 0.1, 0.09, 0.07, 0.0, -0.23, 8), ell(0.06, 0.1, 0.09, -0.07, 0.0, -0.23, 8)]);   /* haunches */
    paint(tg, coat); mk(tg, fur, torso);
    // ---- neck, collar, head
    const neck = this.neck = new THREE.Group(); neck.position.set(0, 0.06, 0.26); torso.add(neck);
    const ng = new THREE.CapsuleGeometry(0.082, 0.16, 4, seg).translate(0, 0.08, 0).scale(1, 1, 1.15).rotateX(0.78);
    paint(ng, (x, y, z, c) => { if (B.saddle) mix3(tan, dk, sstep(0.0, 0.07, z * -0.6 + y * 0.6 + 0.02), c); else coat(x, y + 0.05, z, c); mix3(c, bel, sstep(0.0, 0.08, z - y * 0.4) * 0.5, c); });
    mk(ng, fur, neck);
    const cg = new THREE.TorusGeometry(0.088, 0.013, 6, seg + 4).rotateX(0.78 - Math.PI / 2).translate(0, 0.036, 0.035);
    this.collar = mk(cg, coll, neck);   // (the chooser's glow goes on the collar: a glowing coat washes the colours out)
    const tag = new THREE.CylinderGeometry(0.016, 0.016, 0.004, 10).rotateX(Math.PI / 2 + 0.78).translate(0, -0.036, 0.108); mk(tag, metal, neck);
    const head = this.head = new THREE.Group(); head.position.set(0, 0.13, 0.125); neck.add(head);
    const ml = B.muzzle;
    const hg = merge([ell(0.074, 0.07, 0.092, 0, 0.022, -0.005, seg), ell(0.068, 0.054, 0.07, 0, -0.012, 0.035, seg),
      new THREE.CylinderGeometry(0.03, 0.05, ml, seg, 1).rotateX(Math.PI / 2).translate(0, -0.018, 0.05 + ml / 2),
      ell(0.03, 0.022, 0.03, 0, -0.005, 0.05 + ml - 0.01, 10),
      ell(0.035, 0.018, 0.05, 0.03, 0.045, 0.045, 8), ell(0.035, 0.018, 0.05, -0.03, 0.045, 0.045, 8)]);   /* brows */
    paint(hg, (x, y, z, c) => {
      if (B.saddle) { mix3(tan, dk, Math.max(sstep(0.08, 0.13, z) * 0.95, sstep(0.05, 0.09, y) * 0.55, sstep(0.0, 0.03, -z) * sstep(0.03, 0.07, y) * 0.6), c); }
      else { mix3(tan, dk, 0.15, c); if (z > 0.15) mix3(c, [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8], 0.5, c); }
      const s = 0.94 + hash3(x * 40, y * 40, z * 40) * 0.08; c[0] *= s; c[1] *= s; c[2] *= s;
    });
    mk(hg, fur, head);
    const dg = merge([ell(0.024, 0.018, 0.018, 0, 0.0, 0.05 + ml + 0.008, 10), ell(0.012, 0.012, 0.01, 0.04, 0.032, 0.072, 8), ell(0.012, 0.012, 0.01, -0.04, 0.032, 0.072, 8)]);
    mk(dg, dark, head);   // nose, eyes
    const jaw = this.jaw = new THREE.Group(); jaw.position.set(0, -0.045, 0.04); head.add(jaw);
    const jg = new THREE.CylinderGeometry(0.022, 0.036, ml + 0.02, seg, 1).rotateX(Math.PI / 2).scale(1, 0.6, 1).translate(0, -0.004, (ml + 0.02) / 2 + 0.005);
    paint(jg, (x, y, z, c) => { mix3(B.saddle ? dk : tan, dk, B.saddle ? 1 : 0.2, c); });
    mk(jg, fur, jaw);
    this.tongue = mk(ell(0.022, 0.006, 0.05, 0, 0.006, 0.08, 8), pink, jaw);
    // ears
    this.ears = [];
    for (const sd of [1, -1]) {
      const e = new THREE.Group(); head.add(e);
      let eg;
      if (B.ears === 'up') { e.position.set(sd * 0.042, 0.075, -0.025); eg = new THREE.ConeGeometry(0.042, 0.115, 8).scale(1, 1, 0.38).translate(0, 0.055, 0); e.rotation.z = -sd * 0.22; }
      else { e.position.set(sd * 0.066, 0.045, -0.01); eg = ell(0.013, 0.062, 0.045, 0, -0.045, 0.0, 10); e.rotation.z = sd * 0.18; }
      paint(eg, (x, y, z, c) => { mix3(B.saddle ? tan : tan, dk, B.saddle ? 0.85 : 0.3, c); });
      mk(eg, fur, e); e.userData.sd = sd; this.ears.push(e);
    }
    // ---- tail: three pieces, each one hanging from the last
    this.tail = [];
    { let par = torso, pos = [0, 0.075, -0.33]; const R = B.tailR, L = 0.13;
      for (let i = 0; i < 3; i++) {
        const g = new THREE.Group(); g.position.set(...pos); par.add(g);
        const r0 = R * (1 - i * 0.18), r1 = R * (1 - (i + 1) * 0.18 + (B.saddle && i === 2 ? 0.1 : 0));
        const tgm = new THREE.CylinderGeometry(r1, r0, L, 8, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -L / 2);
        const geo = merge([tgm, ell(r0, r0, r0, 0, 0, 0, 8), ...(i === 2 ? [ell(r1, r1, r1 * 1.6, 0, 0, -L, 8)] : [])]);
        paint(geo, (x, y, z, c) => { mix3(tan, dk, B.saddle ? clamp(0.6 + y * 8 + i * 0.15, 0, 1) : 0.2, c); });
        mk(geo, fur, g); this.tail.push(g); par = g; pos = [0, 0, -L];
      }
    }
    // ---- legs
    this.legs = [];
    const legCol = (front, seg2) => (x, y, z, c) => { mix3(tan, dk, B.saddle ? (front ? 0 : seg2 === 0 ? 0.35 * sstep(-0.02, 0.06, z) : 0) : 0.15, c); const s = 0.94 + hash3(x * 50, y * 50, z * 50) * 0.08; c[0] *= s; c[1] *= s; c[2] *= s; };
    for (const [i, D, sd] of [[0, FRONT, 1], [1, FRONT, -1], [2, HIND, 1], [3, HIND, -1]]) {
      const front = D === FRONT;
      const hip = new THREE.Group(); hip.position.set(sd * D.hip[0], D.hip[1], D.hip[2]); torso.add(hip);
      const up = new THREE.Group(); hip.add(up);
      const ug = front ? merge([limb(D.L1, 0.046, 0.034, 9), ell(0.05, 0.1, 0.06, 0, -0.07, 0.005, 9)]) : merge([limb(D.L1, 0.058, 0.036, 9), ell(0.062, 0.11, 0.085, 0, -0.06, -0.005, 9)]);
      paint(ug, legCol(front, 0)); mk(ug, fur, up);
      const mid = new THREE.Group(); mid.position.y = -D.L1; up.add(mid);
      const mg = limb(D.L2, front ? 0.03 : 0.034, front ? 0.024 : 0.024, 8); paint(mg, legCol(front, 1)); mk(mg, fur, mid);
      const dist = new THREE.Group(); dist.position.y = -D.L2; mid.add(dist);
      const dg2 = limb(D.L3, 0.023, 0.021, 7); paint(dg2, legCol(front, 2)); mk(dg2, fur, dist);
      const paw = new THREE.Group(); paw.position.y = -D.L3; dist.add(paw);
      const pg = merge([ell(0.03, 0.02, 0.042, 0, 0.0, 0.016, 9), ...[-1, 0, 1].map(t => ell(0.011, 0.012, 0.014, t * 0.016, -0.004, 0.05, 6))]);
      paint(pg, legCol(front, 2)); mk(pg, fur, paw);
      this.legs.push({ i, D, sd, front, hip, up, mid, dist, paw, ph: 0 });
    }
    // a soft contact shadow on the ground (phones: instead of a real shadow)
    const bm = new THREE.MeshBasicMaterial({ map: T.blob, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.0).rotateX(-Math.PI / 2), bm); this.blob.position.y = 0.012; this.blob.renderOrder = 1; this.root.add(this.blob);
    this.blob.visible = lo;
    // animation state
    this.w = { stand: 1, sit: 0, lie: 0, down: 0 };
    this.phase = 0; this.gw = { walk: 1, trot: 0, gallop: 0 }; this.mv = 0;
    this.look = { yaw: 0, pitch: 0 }; this.jawK = 0; this.bq = []; this.barkT = 0; this.wag = 0; this.wagT = 0; this.t = Math.random() * 10;
    this.sniffK = 0; this.growlK = 0; this.lungeK = 0; this.happy = 0.5; this.pantK = 0; this.restK = 0;
    scene.add(this.root);
  }
  dispose() { this.root.parent && this.root.parent.remove(this.root); this.root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); } }); }

  // a: { pose: 'stand'|'sit'|'lie'|'down', speed (m/s along its heading), turn (rad/s), lookAt: {x,y,z}|null,
  //      sniff 0..1, growl 0..1, lunge 0..1, happy 0..1, pant 0..1, rest 0..1 }
  animate(dt, a) {
    this.t += dt;
    const W = this.w, k = dampK(a.pose === 'down' ? 3 : 4.5, dt);
    for (const p of ['stand', 'sit', 'lie', 'down']) W[p] = lerp(W[p], a.pose === p ? 1 : 0, k);
    const sum = W.stand + W.sit + W.lie + W.down || 1;
    const v = Math.abs(a.speed || 0);
    this.mv = lerp(this.mv, clamp(v / 0.6, 0, 1) * (W.stand / sum), dampK(6, dt));
    // gait weights by speed: walk under ~1.7 m/s, trot to ~4.5, gallop above
    const gw = this.gw, tw = v < 1.6 ? 'walk' : v < 4.4 ? 'trot' : 'gallop', gk = dampK(5, dt);
    for (const g of ['walk', 'trot', 'gallop']) gw[g] = lerp(gw[g], g === tw ? 1 : 0, gk);
    const gs = gw.walk + gw.trot + gw.gallop || 1;
    const freq = (gw.walk * (0.85 + 0.38 * v) + gw.trot * (1.6 + 0.16 * v) + gw.gallop * (2.2 + 0.08 * v)) / gs;
    const duty = (gw.walk * GAITS.walk.duty + gw.trot * GAITS.trot.duty + gw.gallop * GAITS.gallop.duty) / gs;
    const lift = (gw.walk * GAITS.walk.lift + gw.trot * GAITS.trot.lift + gw.gallop * GAITS.gallop.lift) / gs;
    this.phase = (this.phase + freq * dt * (this.mv > 0.02 ? 1 : 0)) % 1;
    const stride = v * duty / Math.max(0.5, freq);   // how far a planted foot travels back: no sliding
    // the body
    const ps = POSES, b = { ty: 0, tz: 0, pitch: 0, roll: 0 };
    for (const p of ['stand', 'sit', 'lie', 'down']) { const wp = W[p] / sum; b.ty += ps[p].ty * wp; b.tz += ps[p].tz * wp; b.pitch += ps[p].pitch * wp; b.roll += ps[p].roll * wp; }
    const mvK = this.mv, ph2 = this.phase * Math.PI * 2;
    b.ty += mvK * ((gw.walk * 0.008 + gw.trot * 0.018) / gs * Math.cos(ph2 * 2) + gw.gallop / gs * 0.035 * Math.sin(ph2));
    b.pitch += mvK * gw.gallop / gs * 0.09 * Math.sin(ph2 + 0.6) + this.sniffK * 0.1 * W.stand / sum - this.lungeK * 0.05;
    b.tz += this.lungeK * 0.14 * W.stand / sum;
    b.ty += Math.sin(this.t * (this.pantK > 0.3 ? 9 : 1.6)) * (this.pantK > 0.3 ? 0.004 : 0.0025) * (1 - W.down / sum);   // breathing / panting
    b.ty -= this.growlK * 0.03 * W.stand / sum;
    b.roll += clamp(-(a.turn || 0) * v * 0.025, -0.12, 0.12) * W.stand / sum;   // leans into a turn
    const tor = this.torso; tor.position.set(0, b.ty, b.tz); tor.rotation.set(b.pitch, 0, b.roll);
    // the legs: where each paw wants to be (root space), then IK
    const cp = Math.cos(-b.pitch), sp = Math.sin(-b.pitch);
    const toLocal = (y, z, out) => { const yy = y - b.ty, zz = z - b.tz; out[0] = yy * cp - zz * sp; out[1] = yy * sp + zz * cp; return out; };
    const wS = W.stand / sum, wSi = W.sit / sum, wL = W.lie / sum, wD = W.down / sum;
    const pl = [0, 0], el = [0, 0];
    for (const L of this.legs) {
      const D = L.D, front = L.front;
      // paw in each pose (y, z) and the last segment's direction (paw - distal joint)
      let py = 0, pz = 0, sy = 0, sz = 0;
      // standing / moving
      { let z0 = front ? 0.2 : -0.225, y0 = 0, flex = 0;
        if (mvK > 0.001) {
          let fz = 0, fy = 0, ff = 0;
          for (const g of ['walk', 'trot', 'gallop']) { const wg = gw[g] / gs; if (wg < 0.01) continue;
            const G = GAITS[g], ph = (this.phase + G.off[L.i]) % 1;
            if (ph < duty) { fz += wg * stride * (0.5 - ph / duty); }
            else { const s = (ph - duty) / (1 - duty), e = s * s * (3 - 2 * s); fz += wg * stride * (-0.5 + e); fy += wg * lift * Math.sin(Math.PI * s); ff += wg * Math.sin(Math.PI * Math.min(1, s * 1.3)); }
          }
          z0 += fz * mvK; y0 += fy * mvK; flex = ff * mvK;
        }
        const sv = front ? [-0.055 + flex * 0.04, 0.016 - flex * 0.05] : [-0.12 + flex * 0.03, 0.04 - flex * 0.05];
        py += y0 * wS; pz += z0 * wS; sy += sv[0] * wS; sz += sv[1] * wS;
      }
      // sitting: front legs straight under the chest, hind paws tucked forward with the hocks flat
      if (wSi > 0.001) { if (front) { py += 0; pz += 0.13 * wSi; sy += -0.056 * wSi; sz += 0.012 * wSi; } else { pz += -0.06 * wSi; sy += -0.025 * wSi; sz += 0.127 * wSi; } }
      // lying (sphinx): forelegs out in front, hind legs folded to the side
      if (wL > 0.001) { if (front) { pz += 0.43 * wL; sy += -0.018 * wL; sz += 0.057 * wL; } else { pz += -0.04 * wL; sy += -0.02 * wL; sz += 0.128 * wL; } }
      if (wD > 0.001) { pz += (front ? 0.35 : -0.38) * wD; py += 0.0; sy += -0.02 * wD; sz += (front ? 0.05 : -0.05) * wD; }
      const sl = Math.hypot(sy, sz) || 1; sy = sy / sl * D.L3; sz = sz / sl * D.L3;
      // distal joint (wrist / hock) = paw - segment; to torso space
      toLocal(py, pz, pl); toLocal(py - sy, pz - sz, el);
      const hy = D.hip[1], hz = D.hip[2];
      let dy = el[0] - hy, dz = el[1] - hz, d = Math.hypot(dy, dz) || 1e-4;
      const maxD = (D.L1 + D.L2) * 0.999, minD = Math.abs(D.L1 - D.L2) + 0.02;
      if (d > maxD) { dy *= maxD / d; dz *= maxD / d; d = maxD; } else if (d < minD) { dy *= minD / d; dz *= minD / d; d = minD; }
      const uy = dy / d, uz = dz / d, ca = clamp((D.L1 * D.L1 + d * d - D.L2 * D.L2) / (2 * D.L1 * d), -1, 1), sa = Math.sqrt(1 - ca * ca) * D.bend;
      // the knee: rotate the hip→target direction by the hip angle (forward for the hind stifle, back for the elbow)
      const ny = uz, nz = -uy;   // ⟂ (points forward when the leg points down)
      const ky = hy + D.L1 * (uy * ca + ny * sa), kz = hz + D.L1 * (uz * ca + nz * sa);
      const ey = hy + dy, ez = hz + dz;
      const ang = (ay, az, by, bz) => Math.atan2(-(bz - az), -(by - ay));
      let t1 = ang(hy, hz, ky, kz), t2 = ang(ky, kz, ey, ez), t3 = ang(ey, ez, pl[0], pl[1]);
      // fallen on its side: the legs go limp, out sideways (blend the IK out)
      if (wD > 0.001) { const l1 = front ? 0.75 : -0.6, l2 = front ? 0.2 : 0.55, l3 = front ? 0.15 : -0.35; t1 = lerp(t1, l1, wD); t2 = lerp(t2, l1 + l2, wD); t3 = lerp(t3, l1 + l2 + l3, wD); }
      L.up.rotation.x = t1; L.mid.rotation.x = t2 - t1; L.dist.rotation.x = t3 - t2;
      L.paw.rotation.x = clamp(-b.pitch - t3, -1.6, 1.6) * (1 - wD) + 0.4 * wD;
      L.hip.rotation.z = !front ? L.sd * (0.5 * wL) : L.sd * 0.04 * wL;
    }
    // the head: keep it level, look at things; sniff (nose down), growl (head low), rest (chin on the paws)
    const look = this.look, la = a.lookAt;
    let wantY = 0, wantP = 0;
    if (la) { const R = this.root, dx = la.x - R.position.x, dz = la.z - R.position.z; wantY = clamp(wrapPi(Math.atan2(dx, dz) - R.rotation.y), -1.3, 1.3); const hd = Math.hypot(dx, dz) || 1; wantP = clamp(-Math.atan2((la.y ?? R.position.y + 1.2) - (R.position.y + b.ty + 0.25), hd), -0.6, 0.6); }
    look.yaw = lerp(look.yaw, wantY * (1 - wD), dampK(5, dt)); look.pitch = lerp(look.pitch, wantP, dampK(4, dt));
    const sn = this.sniffK, gr = this.growlK, rs = this.restK * wL / Math.max(0.01, wL);
    this.neck.rotation.set(sn * 0.95 + gr * 0.3 + rs * wL * 0.55 + mvK * gw.gallop / gs * 0.25 - wSi * 0.15 + wD * 0.6, look.yaw * 0.45, 0);
    const bob = mvK * (gw.walk * 0.04 * Math.sin(ph2 * 2) + gw.trot * 0.02 * Math.sin(ph2 * 2)) / gs;
    this.head.rotation.set(-(b.pitch + this.neck.rotation.x) + look.pitch + sn * 0.45 + gr * 0.25 + rs * wL * 0.35 + bob - this.barkT * 0.25 + wD * 0.5, look.yaw * 0.55, -b.roll * 0.4 * (1 - wD));
    // jaw: barks snap it open; panting holds it open with the tongue out
    for (let i = this.bq.length - 1; i >= 0; i--) if ((this.bq[i] -= dt) <= 0) { this.barkT = 1; this.bq.splice(i, 1); }
    this.barkT = Math.max(0, this.barkT - dt * 7);
    const pant = this.pantK = lerp(this.pantK, a.pant || 0, dampK(2, dt));
    const jawW = Math.max(this.barkT * 0.55, pant * (0.22 + Math.sin(this.t * 9) * 0.04), gr * 0.12 + (gr > 0.2 ? Math.sin(this.t * 31) * 0.015 : 0), this.lungeK * 0.6);
    this.jaw.rotation.x = lerp(this.jaw.rotation.x, jawW, dampK(25, dt));
    this.tongue.scale.set(1, 1, 1 + pant * 0.6); this.tongue.position.set(0, -pant * 0.01, pant * 0.035); this.tongue.visible = pant > 0.15 || this.barkT > 0.2;
    // ears: up and forward when alert, back when happy or hurt
    const alert = Math.max(gr, a.alert || 0);
    for (const e of this.ears) { const sd = e.userData.sd;
      if (this.B.ears === 'up') { e.rotation.x = lerp(e.rotation.x, -0.15 * alert + 0.45 * (a.happy || 0) * (1 - alert) + 0.7 * wD + mvK * gw.gallop / gs * 0.35, dampK(8, dt)); }
      else { e.rotation.x = lerp(e.rotation.x, -0.2 * alert + mvK * 0.15 * Math.sin(ph2 * 2 + sd), dampK(10, dt)); e.rotation.z = sd * (0.18 + alert * 0.15 + mvK * 0.1 * Math.sin(ph2 * 2)); }
    }
    // tail: high and wagging when happy, stiff when it growls, tucked when it's hurt or scared
    const hp = a.happy ?? 0.5;
    this.wagT += dt * (6 + hp * 8);
    const wagA = (a.wag != null ? a.wag : hp > 0.45 ? (hp - 0.4) * 1.1 : 0) * (1 - gr) * (1 - wD);
    const base = lerp(-1.05, -0.25, clamp(hp, 0, 1)) * (1 - gr) + gr * -0.15 + (a.scared ? -0.45 : 0) - wD * 0.2 - wL * 0.25 + mvK * gw.gallop / gs * 0.7;
    for (let i = 0; i < 3; i++) { const t = this.tail[i]; t.rotation.x = lerp(t.rotation.x, i === 0 ? base + wSi * 0.7 : (hp > 0.6 ? 0.12 : -0.16) * (1 - gr) + mvK * 0.05 * Math.sin(ph2 * 2 - i), dampK(6, dt)); t.rotation.y = Math.sin(this.wagT - i * 0.7) * wagA * (0.45 + i * 0.2); }
  }
}

// ---------------------------------------------------------------- SOUND (Web Audio, synthesised; no files)
let NOISE = null;
function au() { const z = ZA(); const r = z && z.SND && z.SND.raw && z.SND.raw(); if (!r || !r.ctx || r.ctx.state === 'closed') return null; if (!NOISE) { const ac = r.ctx, b = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; NOISE = b; } return r; }
function earDist(p) { const c = ZA() && ZA().camera; return c ? Math.hypot(p.x - c.position.x, p.z - c.position.z) : 0; }
function place(ac, out, p, ref = 2.5) {
  if (!p) return out;
  const pn = ac.createPanner(); pn.panningModel = mobile() ? 'equalpower' : 'HRTF'; pn.distanceModel = 'inverse'; pn.refDistance = ref; pn.rolloffFactor = 1.1; pn.maxDistance = 300;
  if (pn.positionX) { pn.positionX.value = p.x; pn.positionY.value = p.y ?? 0.5; pn.positionZ.value = p.z; } else pn.setPosition(p.x, p.y ?? 0.5, p.z);
  pn.connect(out); return pn;
}
function bp(ac, f, q, g = 1) { const n = ac.createBiquadFilter(); n.type = 'bandpass'; n.frequency.value = f; n.Q.value = q; if (g === 1) return [n, n]; const gg = ac.createGain(); gg.gain.value = g; n.connect(gg); return [n, gg]; }
let SHAPER = null;
function shaper(ac) { if (SHAPER && SHAPER.context === ac) return SHAPER; const s = ac.createWaveShaper(), c = new Float32Array(512); for (let i = 0; i < 512; i++) { const x = i / 256 - 1; c[i] = Math.tanh(x * 3) / Math.tanh(3); } s.curve = c; SHAPER = s; return s; }
// one 'woof': a raspy voice (saw through a shaper) shaped by the mouth (formants that open and close), breath noise,
// and the chest behind it. big: 1 for a shepherd, a touch higher for the labs
function woof(ac, dest, t, f0, g, open = 1) {
  const o = ac.createOscillator(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(f0 * 0.82, t); o.frequency.linearRampToValueAtTime(f0 * 1.28, t + 0.028); o.frequency.exponentialRampToValueAtTime(f0 * 0.66, t + 0.17);
  const pre = ac.createGain(); pre.gain.value = 1.6; const sh = ac.createWaveShaper(); sh.curve = shaper(ac).curve;
  const env = ac.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.linearRampToValueAtTime(g, t + 0.007); env.gain.setValueAtTime(g * 0.85, t + 0.05); env.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
  o.connect(pre).connect(sh);
  const fm = [[520 * open, 860 * open, 4.5, 1.0], [1250, 1650, 6, 0.6], [2700, 2900, 8, 0.25]];
  for (const [fa, fb, q, a] of fm) { const [n, out] = bp(ac, fa, q, a * 2.6); n.frequency.setValueAtTime(fa, t); n.frequency.linearRampToValueAtTime(fb, t + 0.035); n.frequency.linearRampToValueAtTime(fa * 0.9, t + 0.16); sh.connect(n); out.connect(env); }
  const nz = ac.createBufferSource(); nz.buffer = NOISE; const [nb, nbo] = bp(ac, 1300, 0.9, 0.5); const ne = ac.createGain(); ne.gain.setValueAtTime(0.0001, t); ne.gain.linearRampToValueAtTime(g * 0.9, t + 0.004); ne.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
  nz.connect(nb); nbo.connect(ne).connect(dest);
  const ch = ac.createOscillator(); ch.frequency.setValueAtTime(130, t); ch.frequency.exponentialRampToValueAtTime(70, t + 0.09); const ce = ac.createGain(); ce.gain.setValueAtTime(0.0001, t); ce.gain.linearRampToValueAtTime(g * 0.7, t + 0.006); ce.gain.exponentialRampToValueAtTime(0.0001, t + 0.1); ch.connect(ce).connect(dest);
  env.connect(dest);
  o.start(t); o.stop(t + 0.22); nz.start(t, Math.random() * 0.8); nz.stop(t + 0.1); ch.start(t); ch.stop(t + 0.12);
}
const SFX = {
  bark(p, n = 2, big = 1, gain = 1) {
    const r = au(); if (!r || earDist(p) > 120) return [0]; const ac = r.ctx, out = place(ac, r.out, p, 3.5), f0 = (big ? 205 : 245) * (0.94 + Math.random() * 0.12);
    const t0 = ac.currentTime + 0.01 + earDist(p) / 343; let t = t0; const at = [];
    for (let i = 0; i < n; i++) { at.push(t - ac.currentTime); woof(ac, out, t, f0 * (1 + (Math.random() - 0.5) * 0.08), 0.55 * gain, 0.95 + Math.random() * 0.15); t += 0.21 + Math.random() * 0.12 + (i % 3 === 2 ? 0.3 : 0); }
    return at;
  },
  growl(p, dur = 1.3, gain = 1) {
    const r = au(); if (!r || earDist(p) > 40) return; const ac = r.ctx, out = place(ac, r.out, p, 2), t = ac.currentTime + 0.02;
    const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(88 + Math.random() * 14, t); o.frequency.linearRampToValueAtTime(102, t + dur * 0.4); o.frequency.linearRampToValueAtTime(84, t + dur);
    const sh = ac.createWaveShaper(); sh.curve = shaper(ac).curve; const pre = ac.createGain(); pre.gain.value = 2;
    const am = ac.createGain(); am.gain.value = 0.55; const lfo = ac.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 24 + Math.random() * 8; const lg = ac.createGain(); lg.gain.value = 0.42; lfo.connect(lg).connect(am.gain);
    const env = ac.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.linearRampToValueAtTime(0.5 * gain, t + 0.18); env.gain.setValueAtTime(0.5 * gain, t + dur - 0.3); env.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(pre).connect(sh).connect(am);
    for (const [f, q, a] of [[330, 2.5, 1.2], [820, 3.5, 0.7], [1900, 5, 0.18]]) { const [n, oo] = bp(ac, f, q, a * 2); am.connect(n); oo.connect(env); }
    const nz = ac.createBufferSource(); nz.buffer = NOISE; nz.loop = true; const [nb, nbo] = bp(ac, 700, 1.2, 0.35); nz.connect(nb); nbo.connect(am);
    env.connect(out);
    o.start(t); lfo.start(t); nz.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05); nz.stop(t + dur + 0.05);
  },
  yelp(p, n = 2) {
    const r = au(); if (!r || earDist(p) > 60) return; const ac = r.ctx, out = place(ac, r.out, p, 3); let t = ac.currentTime + 0.01;
    for (let i = 0; i < n; i++) {
      const o = ac.createOscillator(); o.type = 'sawtooth'; const f = 780 + Math.random() * 160; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.3, t + 0.04); o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.2);
      const env = ac.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.linearRampToValueAtTime(0.35, t + 0.01); env.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      for (const [ff, q, a] of [[1150, 5, 1], [2400, 7, 0.5]]) { const [nn, oo] = bp(ac, ff, q, a * 2.4); o.connect(nn); oo.connect(env); }
      env.connect(out); o.start(t); o.stop(t + 0.25); t += 0.26 + Math.random() * 0.1;
    }
  },
  whine(p, dur = 0.8, gain = 1) {
    const r = au(); if (!r || earDist(p) > 25) return; const ac = r.ctx, out = place(ac, r.out, p, 1.5), t = ac.currentTime + 0.02;
    const o = ac.createOscillator(); o.type = 'triangle'; const f = 950 + Math.random() * 250; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.3, t + dur * 0.4); o.frequency.linearRampToValueAtTime(f * 1.05, t + dur);
    const vib = ac.createOscillator(); vib.frequency.value = 6.5; const vg = ac.createGain(); vg.gain.value = 22; vib.connect(vg).connect(o.frequency);
    const env = ac.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.linearRampToValueAtTime(0.09 * gain, t + 0.08); env.gain.setValueAtTime(0.09 * gain, t + dur * 0.7); env.gain.linearRampToValueAtTime(0.0001, t + dur);
    const [n, oo] = bp(ac, 1200, 1.5, 2); o.connect(n); oo.connect(env); env.connect(out);
    o.start(t); vib.start(t); o.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
  },
  sniff(p, n = 3) {
    const r = au(); if (!r || earDist(p) > 12) return; const ac = r.ctx, out = place(ac, r.out, p, 1); let t = ac.currentTime + 0.01;
    for (let i = 0; i < n; i++) { const s = ac.createBufferSource(); s.buffer = NOISE; const [nb, nbo] = bp(ac, 3200 + Math.random() * 800, 1.4, 1); const e = ac.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(0.22, t + 0.015); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.07); s.connect(nb); nbo.connect(e).connect(out); s.start(t, Math.random() * 0.8); s.stop(t + 0.09); t += 0.1 + Math.random() * 0.03; }
  },
  pant(p, dur = 1.6) {
    const r = au(); if (!r || earDist(p) > 10) return; const ac = r.ctx, out = place(ac, r.out, p, 1); let t = ac.currentTime + 0.01; const end = t + dur;
    while (t < end) { const s = ac.createBufferSource(); s.buffer = NOISE; const [nb, nbo] = bp(ac, 1500, 0.9, 1); const e = ac.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(0.06, t + 0.03); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.12); s.connect(nb); nbo.connect(e).connect(out); s.start(t, Math.random() * 0.8); s.stop(t + 0.14); t += 0.15; }
  },
  snap(p) {
    const r = au(); if (!r) return; const ac = r.ctx, out = place(ac, r.out, p, 2), t = ac.currentTime + 0.01;
    const s = ac.createBufferSource(); s.buffer = NOISE; const [nb, nbo] = bp(ac, 2600, 2.5, 2); const e = ac.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(0.5, t + 0.003); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.05); s.connect(nb); nbo.connect(e).connect(out); s.start(t); s.stop(t + 0.07);
    SFX.growl(p, 0.5, 1.2);
  },
  whistle() {   // you: two notes through your fingers
    const r = au(); if (!r) return; const ac = r.ctx, t = ac.currentTime + 0.01;
    for (const [a, b, d, s] of [[1750, 2350, 0.22, 0], [2350, 1900, 0.3, 0.27]]) {
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(a, t + s); o.frequency.exponentialRampToValueAtTime(b, t + s + d);
      const e = ac.createGain(); e.gain.setValueAtTime(0.0001, t + s); e.gain.linearRampToValueAtTime(0.11, t + s + 0.02); e.gain.setValueAtTime(0.1, t + s + d - 0.04); e.gain.linearRampToValueAtTime(0.0001, t + s + d);
      const nz = ac.createBufferSource(); nz.buffer = NOISE; const [nb, nbo] = bp(ac, (a + b) / 2, 6, 0.08); nz.connect(nb); nbo.connect(e);
      o.connect(e).connect(r.out); o.start(t + s); o.stop(t + s + d + 0.02); nz.start(t + s); nz.stop(t + s + d + 0.02);
    }
  },
};

// ---------------------------------------------------------------- THE KENNEL (a chain-link run with a doghouse)
// It's placed once per map by a seeded search round the map's start point (the same spot in everybody's game online),
// built from real meshes and given real colliders (the gate's collider switches off when it opens).
function seeded(str) { let h = 2166136261; for (const ch of String(str)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); let a = h >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const PEN = { hw: 1.5, hd: 1.2, h: 1.22, gate: 0.5 };   // half width (x), half depth (z), height, half the gate's width
function penFree(W, x, z, yaw) {
  const B = W.bounds; if (!B || x < B.x0 + 6 || x > B.x1 - 6 || z < B.z0 + 6 || z > B.z1 - 6) return 'bounds';
  const g0 = W.groundY(x, z, 0, true), c = Math.cos(yaw), s = Math.sin(yaw);
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const lx = i / 2 * (PEN.hw + 0.6), lz = j / 2 * (PEN.hd + 0.6) + (j === 2 ? 0.6 : 0), px = x + lx * c + lz * s, pz = z - lx * s + lz * c;
    if (!W.walkable(px, pz)) return 'walk';
    if (W.houseAt && W.houseAt(px, pz, 0.5)) return 'house';
    if (Math.abs(W.groundY(px, pz, 0, true) - g0) > 0.15) return 'slope';
  }
  if (!ACT.spaceFree(x, z, 3.0)) return 'space';
  for (const b of W.near(x, z, 4)) if (!b.off && !b.noWalk && b.y1 > 0.15 && b.y0 < g0 + 2.5) { const dx = x - b.x, dz = z - b.z, lx = Math.abs(dx * b.c - dz * b.s) - b.hx, lz = Math.abs(dx * b.s + dz * b.c) - b.hz; if (Math.hypot(Math.max(0, lx), Math.max(0, lz)) < 2.2) return 'box'; }
  return true;
}
function findKennel(W, start, mapId, dbg = null) {
  const R = seeded('dogpen:' + mapId);
  for (let n = 0; n < 420; n++) {
    const a = R() * Math.PI * 2, d = 16 + R() * (n < 200 ? 45 : 85), x = start.x + Math.sin(a) * d, z = start.z + Math.cos(a) * d;
    const yaw = Math.atan2(start.x - x, start.z - z);   // the gate faces the way you came from
    const r = penFree(W, x, z, yaw); if (dbg) dbg[r] = (dbg[r] || 0) + 1; if (r === true) return { x, z, yaw, y: W.groundY(x, z, 0, true) };
  }
  return null;
}
function buildKennel(W, scene, K) {
  const T = textures(), g = new THREE.Group(), lo = mobile(); g.position.set(K.x, K.y, K.z); g.rotation.y = K.yaw; scene.add(g);
  const metal = new THREE.MeshStandardMaterial({ color: 0x9aa0a3, roughness: 0.38, metalness: 0.85 });
  const chainT = T.chain.clone(); chainT.needsUpdate = true;
  const link = new THREE.MeshStandardMaterial({ color: 0xc7ccd0, map: chainT, alphaTest: 0.45, transparent: false, side: THREE.DoubleSide, roughness: 0.45, metalness: 0.7 });
  const wood = new THREE.MeshStandardMaterial({ map: T.plank, roughness: 0.85 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.7 });
  const roof = new THREE.MeshStandardMaterial({ map: T.shingle, roughness: 0.95 });
  const dirtM = new THREE.MeshStandardMaterial({ map: T.dirt, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xd0d4d6, roughness: 0.22, metalness: 0.95 });
  const waterM = new THREE.MeshStandardMaterial({ color: 0x1d2a2c, roughness: 0.05, metalness: 0.2 });
  const signM = new THREE.MeshStandardMaterial({ map: T.sign, roughness: 0.6 });
  const add = (geo, mat, sh = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = sh && !lo; m.receiveShadow = true; g.add(m); return m; };
  const { hw, hd, h, gate } = PEN;
  // frame: posts, top rail, a bottom rail; one merged mesh
  const tubes = [], tube = (x0, y0, z0, x1, y1, z1, r = 0.024) => { const a = V(x0, y0, z0), b = V(x1, y1, z1), L = a.distanceTo(b); const c = new THREE.CylinderGeometry(r, r, L, lo ? 6 : 10, 1, false); c.translate(0, L / 2, 0); const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); c.applyQuaternion(q); c.translate(a.x, a.y, a.z); tubes.push(c); };
  const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
  for (const [x, z] of corners) tube(x, 0, z, x, h + 0.03, z, 0.032);
  for (const x of [-gate, gate]) tube(x, 0, hd, x, h + 0.03, hd, 0.03);
  tube(0, 0, -hd, 0, h, -hd); tube(-hw, 0, 0, -hw, h, 0); tube(hw, 0, 0, hw, h, 0);
  for (const y of [h, 0.06]) { tube(-hw, y, -hd, hw, y, -hd); tube(-hw, y, -hd, -hw, y, hd); tube(hw, y, -hd, hw, y, hd); tube(-hw, y, hd, -gate, y, hd); tube(gate, y, hd, hw, y, hd); }
  add(mergeGeometries(tubes.map(t => t.index ? t.toNonIndexed() : t)), metal);
  // the mesh: one plane per side (UVs repeat every 6 cm diamonds)
  const panel = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), pg = new THREE.PlaneGeometry(L, h - 0.06); const uv = pg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L / 0.065, uv.getY(i) * (h - 0.06) / 0.065); pg.rotateY(Math.atan2(-(z1 - z0), x1 - x0)); pg.translate((x0 + x1) / 2, h / 2 + 0.03, (z0 + z1) / 2); return pg; };
  add(mergeGeometries([panel(-hw, -hd, hw, -hd), panel(-hw, -hd, -hw, hd), panel(hw, -hd, hw, hd), panel(-hw, hd, -gate, hd), panel(gate, hd, hw, hd)]), link, false);
  // worn dirt where the dog paces
  { const d = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2.3, hd * 2.3).rotateX(-Math.PI / 2), dirtM); d.position.y = 0.015; d.renderOrder = 1; g.add(d); }
  // the doghouse: siding walls, an arched door, a white trim, a shingled gable roof
  const dh = { x: -hw + 0.62, z: -hd + 0.55, w: 0.46, d: 0.5, wh: 0.66, ridge: 1.02 };
  { const parts = [], tp = [], bx = (cx, cy, cz, sx, sy, sz, arr = parts) => arr.push(new THREE.BoxGeometry(sx, sy, sz).translate(cx, cy, cz));
    bx(dh.x, 0.05, dh.z, dh.w * 2, 0.1, dh.d * 2, tp);   // floor / base
    bx(dh.x, dh.wh / 2 + 0.05, dh.z - dh.d + 0.02, dh.w * 2, dh.wh, 0.04);   // back
    for (const s of [-1, 1]) bx(dh.x + s * (dh.w - 0.02), dh.wh / 2 + 0.05, dh.z, 0.04, dh.wh, dh.d * 2);   // sides
    const fz = dh.z + dh.d - 0.02, door = 0.2;
    for (const s of [-1, 1]) bx(dh.x + s * (dh.w + door) / 2, dh.wh / 2 + 0.05, fz, dh.w - door, dh.wh, 0.04);   // front, either side of the door
    bx(dh.x, dh.wh - 0.04, fz, door * 2, 0.16, 0.04);   // over the door
    // gables (front and back): triangles
    const gab = new THREE.BufferGeometry(); { const w = dh.w, y0 = dh.wh + 0.05, y1 = dh.ridge; const P = [-w, y0, 0, w, y0, 0, 0, y1, 0]; gab.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); gab.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 0.6], 2)); gab.computeVertexNormals(); }
    const gf = gab.clone().translate(dh.x, 0, fz + 0.02), gb = gab.clone().rotateY(Math.PI).translate(dh.x, 0, dh.z - dh.d); parts.push(gf, gb);
    const wm = mergeGeometries(parts.map(p => p.index ? p.toNonIndexed() : p)); add(wm, wood);
    // trim round the door (an arch) and the corners
    const arch = new THREE.TorusGeometry(door, 0.022, 6, 16, Math.PI).translate(dh.x, dh.wh - 0.12, fz + 0.025);
    for (const s of [-1, 1]) bx(dh.x + s * door, (dh.wh - 0.12) / 2 + 0.05, fz + 0.025, 0.04, dh.wh - 0.12 - 0.05, 0.02, tp);
    for (const s of [-1, 1]) for (const t of [-1, 1]) bx(dh.x + s * (dh.w - 0.01), dh.wh / 2 + 0.05, dh.z + t * (dh.d - 0.01), 0.05, dh.wh, 0.05, tp);
    add(mergeGeometries([...tp.map(p => p.index ? p.toNonIndexed() : p), arch.toNonIndexed()]), trim);
    // a dark inside, so the door reads as a hole
    { const inner = new THREE.Mesh(new THREE.PlaneGeometry(door * 2 - 0.02, dh.wh - 0.1), new THREE.MeshBasicMaterial({ color: 0x0a0908 })); inner.position.set(dh.x, (dh.wh - 0.1) / 2 + 0.1, fz - 0.03); g.add(inner); }
    // roof: two slabs meeting at the ridge, overhanging
    const rp = [], run = dh.w + 0.08, rise = dh.ridge - dh.wh - 0.05, sl = Math.hypot(run, rise), ang = Math.atan2(rise, run);
    for (const s of [-1, 1]) { const b = new THREE.BoxGeometry(sl + 0.02, 0.035, dh.d * 2 + 0.16); b.rotateZ(-s * ang); b.translate(dh.x + s * run / 2, dh.wh + 0.05 + rise / 2 + 0.02, dh.z); rp.push(b.toNonIndexed()); }
    add(mergeGeometries(rp), roof);
  }
  // bowls: a steel food bowl and a water bowl
  { const lathe = new THREE.LatheGeometry([V(0, 0), V(0.085, 0), V(0.1, 0.01), V(0.11, 0.055), V(0.118, 0.06), V(0.105, 0.06), V(0.09, 0.012), V(0, 0.012)].map(v => new THREE.Vector2(v.x, v.y)), lo ? 12 : 20);
    for (const [x, z] of [[0.55, -0.35], [0.85, -0.05]]) { const b = add(lathe.clone(), steel, false); b.position.set(x, 0.005, z); }
    const w = add(new THREE.CircleGeometry(0.092, 16).rotateX(-Math.PI / 2), waterM, false); w.position.set(0.85, 0.05, -0.05);
    // kibble in the other bowl (a few lumps)
    const kib = []; for (let i = 0; i < (lo ? 10 : 22); i++) { const a = Math.random() * 6.28, r = Math.random() * 0.07; kib.push(new THREE.SphereGeometry(0.012, 5, 4).translate(0.55 + Math.cos(a) * r, 0.025 + Math.random() * 0.012, -0.35 + Math.sin(a) * r).toNonIndexed()); }
    add(mergeGeometries(kib), new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 0.9 }), false);
  }
  // the gate: its own frame + mesh, hinged on the left post, a latch on the right, and the sign
  const gateG = new THREE.Group(); gateG.position.set(-gate, 0, hd); g.add(gateG);
  { const gt = [], gw = gate * 2 - 0.04, gtube = (x0, y0, x1, y1) => { const a = V(x0, y0, 0), b = V(x1, y1, 0), L = a.distanceTo(b); const c = new THREE.CylinderGeometry(0.02, 0.02, L, lo ? 6 : 8); c.translate(0, L / 2, 0); c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize())); c.translate(a.x, a.y, 0); gt.push(c.toNonIndexed()); };
    gtube(0.03, 0.08, 0.03, h - 0.04); gtube(gw, 0.08, gw, h - 0.04); gtube(0.03, 0.08, gw, 0.08); gtube(0.03, h - 0.04, gw, h - 0.04); gtube(0.03, 0.1, gw, h - 0.06);
    const gm = new THREE.Mesh(mergeGeometries(gt), metal); gm.castShadow = !lo; gateG.add(gm);
    const pg = new THREE.PlaneGeometry(gw - 0.04, h - 0.14); const uv = pg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (gw - 0.04) / 0.065, uv.getY(i) * (h - 0.14) / 0.065); pg.translate(gw / 2 + 0.01, h / 2 + 0.02, 0);
    gateG.add(new THREE.Mesh(pg, link));
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.05), metal); latch.position.set(gw, h * 0.7, 0.03); gateG.add(latch);
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), signM); sg.position.set(gw / 2, h * 0.62, 0.025); gateG.add(sg);
    const sb = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), signM); sb.rotation.y = Math.PI; sb.position.set(gw / 2, h * 0.62, -0.025); gateG.add(sb);
  }
  for (const o of g.children) { o.matrixAutoUpdate = o === gateG; o.updateMatrix(); }
  g.updateMatrixWorld(true);
  // colliders: three sides, the bits of front either side of the gate, the doghouse, and the gate (switchable)
  const c = Math.cos(K.yaw), s = Math.sin(K.yaw), P = (lx, lz) => [K.x + lx * c + lz * s, K.z - lx * s + lz * c];
  const solids = [];
  const sol = (lx, lz, hx, hz, extra = {}) => { const [x, z] = P(lx, lz); const b = W.solid(x, z, hx, hz, K.yaw, K.y + h + 0.04, 'metal', K.y, { pass: true, ...extra }); W.moveBox(b, b.x, b.z, b.yaw); solids.push(b); return b; };
  sol(0, -hd, hw + 0.03, 0.05); sol(-hw, 0, 0.05, hd + 0.03); sol(hw, 0, 0.05, hd + 0.03);
  sol(-(hw + gate) / 2, hd, (hw - gate) / 2 + 0.03, 0.05); sol((hw + gate) / 2, hd, (hw - gate) / 2 + 0.03, 0.05);
  { const [x, z] = P(dh.x, dh.z); const b = W.solid(x, z, dh.w + 0.02, dh.d + 0.02, K.yaw, K.y + dh.ridge, 'wood', K.y); W.moveBox(b, b.x, b.z, b.yaw); solids.push(b); }
  const gateB = sol(0, hd, gate, 0.05);
  return { g, gateG, gateB, solids, dh, open: 0, want: 0, P,
    inside(px, pz) { const dx = px - K.x, dz = pz - K.z, lx = dx * c - dz * s, lz = dx * s + dz * c; return Math.abs(lx) < hw && Math.abs(lz) < hd; },
    // a free spot inside (away from the doghouse), in world space
    spot(R = Math.random) { for (let i = 0; i < 12; i++) { const lx = (R() * 2 - 1) * (hw - 0.35), lz = (R() * 2 - 1) * (hd - 0.35); if (Math.abs(lx - dh.x) < dh.w + 0.35 && Math.abs(lz - dh.z) < dh.d + 0.35) continue; const [x, z] = P(lx, lz); return { x, z }; } const [x, z] = P(0.6, 0.4); return { x, z }; },
    gatePos(out = 0.35) { const [x, z] = P(0, hd + out); return { x, z }; },
  };
}

// ---------------------------------------------------------------- the local dog (yours) and the others' (online)
let D = null;          // your dog: { m: DogModel, x, z, y, yaw, v, ... }
let KEN = null, kenTried = false, kenMap = null;
const REMOTE = new Map();
let runSeen = null, pendingRestore = null, lastWarnT = -99, tAI = 0, sendT = 0, barkN = 0, hadPlay = false;
const SPOT = { x: 99999, z: 99999, y: 0.45, floorY: 0 }, GATE = { x: 99999, z: 99999, y: 0.95, floorY: 0 };
const say = (t, cls = 'grey', ic = null) => { try { A().toast(t, cls, ic); } catch { } };
const pr = n => SHE.has(n) ? ['she', 'her', 'her'] : ['he', 'him', 'his'];
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const isTouch = () => { try { return !!A().touch; } catch { return false; } };
const online = () => { try { return !!(ZA() && ZA().G && NET.isOnline && NET.isOnline() && NET.inGame && NET.inGame()); } catch { return false; } };

function newDog(breedI, name) {
  const z = ZA(); const m = new DogModel(BREEDS[breedI], z.scene);
  return { m, breedI, name, x: 0, z: 0, y: 0, yaw: 0, v: 0, turn: 0, hp: 100, owned: false, mode: 'wild', how: 'pen', act: null, actT: 0, pose: 'stand', idleT: 0,
    lookAt: null, sniff: 0, growl: 0, lunge: 0, happy: 0.5, pant: 0, rest: 0, alert: 0, scared: false, hush: false, biteCD: 3, hurtCD: 0, barkCD: 0, growlCD: 0, sniffCD: 25 + Math.random() * 25,
    stuckT: 0, lastX: 0, lastZ: 0, goal: null, tgtZ: null, found: null, home: null, wanderT: 0, seenP: false, hidden: false, whineT: 5, regenT: 0, pantT: 0, gy: 0 };
}
function disposeDog() { if (D) { D.m.dispose(); D = null; } }

// a new run: a new dog (in the kennel, or a stray somewhere about)
function setupRun() {
  const z = ZA(), W = z.world, G = z.G;
  disposeDog();
  if (!W || !W.walkable) return;
  const R = Math.random, P = z.P;
  if (!KEN && !kenTried) {
    kenTried = true;
    try { const st = (z.MAPINFO && z.MAPINFO.start) || { x: P.s.pos.x, z: P.s.pos.z }; const K = findKennel(W, st, W.mapId || 'maple'); if (K) { KEN = buildKennel(W, z.scene, K); KEN.K = K; } } catch (e) { console.warn('[dog] kennel', e); KEN = null; }
  }
  if (KEN) { KEN.want = KEN.open = 0; KEN.gateB.off = false; KEN.gateG.rotation.y = 0; }
  const r = pendingRestore; pendingRestore = null;
  const breedI = r && r.br != null ? clamp(r.br | 0, 0, BREEDS.length - 1) : (R() < 0.5 ? 0 : 1 + Math.floor(R() * 3));
  const name = r && r.nm ? String(r.nm).slice(0, 16) : NAMES[Math.floor(R() * NAMES.length)];
  D = newDog(breedI, name);
  if (r && r.own) {   // continuing a saved run: it's already yours, at your side
    D.owned = true; D.mode = ['follow', 'stay', 'sit', 'lie'].includes(r.mode) ? (r.mode === 'stay' || r.mode === 'sit' || r.mode === 'lie' ? 'follow' : r.mode) : 'follow'; D.hp = clamp(Number.isFinite(+r.hp) && r.hp !== null && r.hp !== '' ? +r.hp : 100, 0, 100);   /* (a dog saved while down comes back down, not at full health) */ D.hush = !!r.hush; D.how = 'own';
    if (KEN) { KEN.want = KEN.open = 1; KEN.gateB.off = true; KEN.gateG.rotation.y = -1.9; }
    placeNear(P.s.pos.x, P.s.pos.z, P.s.gy || 0, 1.6); if (D.hp <= 0) D.mode = 'down';
    return;
  }
  if (KEN && R() < 0.6) {
    D.how = 'pen'; D.mode = 'wild';
    const s = KEN.spot(); D.x = s.x; D.z = s.z; D.y = KEN.K.y; D.yaw = R() * 6.28;
  } else {
    D.how = 'stray'; D.mode = 'wild'; D.happy = 0.3;
    const st = { x: P.s.pos.x, z: P.s.pos.z };
    for (let i = 0; i < 200; i++) { const a = R() * 6.28, d = 18 + R() * 30, x = st.x + Math.sin(a) * d, zz = st.z + Math.cos(a) * d;
      if (!W.walkable(x, zz) || (W.houseAt && W.houseAt(x, zz, 0.5)) || (KEN && KEN.inside(x, zz))) continue;
      const B = W.bounds; if (B && (x < B.x0 + 4 || x > B.x1 - 4 || zz < B.z0 + 4 || zz > B.z1 - 4)) continue;
      D.x = x; D.z = zz; D.y = W.groundY(x, zz, 0); break; }
    if (!D.x && !D.z) { D.x = st.x + 20; D.z = st.z; D.y = W.groundY(D.x, D.z, 0); }
    D.home = { x: D.x, z: D.z };
  }
  D.lastX = D.x; D.lastZ = D.z; D.gy = D.y;
  syncModel(0);
}
function placeNear(x, z, gy, r = 1.6) {
  const W = ZA().world;
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2 + Math.PI, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
    if (W.walkable(px, pz) && (!W.los || W.los(V(x, gy + 0.5, z), V(px, gy + 0.5, pz)))) { D.x = px; D.z = pz; D.y = D.gy = W.groundY(px, pz, gy + 0.3); D.yaw = Math.atan2(x - px, z - pz); D.lastX = px; D.lastZ = pz; return; } }
  D.x = x; D.z = z; D.y = D.gy = gy;
}

// ---------------------------------------------------------------- commands (the chooser opens a little menu)
function command(cmd, quiet = false) {
  if (!D || !D.owned) return;
  const z = ZA(), [he] = pr(D.name);
  if (D.mode === 'down' && cmd !== 'heal') { say(`${D.name} is hurt — ${he} can't get up`, 'bad'); return; }
  D.act = null; D.tgtZ = null; D.found = null; D.idleT = 0;
  if (cmd === 'follow') { D.mode = 'follow'; if (!quiet) say(`${D.name}: heel`, 'grey'); D.happy = 0.8; }
  else if (cmd === 'stay') { D.mode = 'stay'; if (!quiet) say(`${D.name} stays put`, 'grey'); }
  else if (cmd === 'sit') { D.mode = 'sit'; if (!quiet) say(`${D.name} sits`, 'grey'); }
  else if (cmd === 'lie') { D.mode = 'lie'; if (!quiet) say(`${D.name} lies down`, 'grey'); }
  else if (cmd === 'hush') { D.hush = !D.hush; say(D.hush ? `${D.name} keeps quiet now (a low growl, no barking)` : `${D.name} barks again when they come`, 'grey'); }
  if (cmd !== 'hush' && Math.random() < 0.5 && !D.hush) { bark(D.m, pos3(), 1, D.breedI === 0, 0.6); barkN++; }
  const P = z.P; D.lookAt = { x: P.s.pos.x, y: (P.s.gy || 0) + 1.5, z: P.s.pos.z };
}
const pos3 = () => ({ x: D.x, y: D.y + 0.55, z: D.z });
function bark(m, p, n, big, g) { const at = SFX.bark(p, n, big, g) || [0]; for (const t of at) m.bq.push(t); }
function whistle() {
  const z = ZA(); if (!D || !D.owned || !z || z.G.state !== 'play') return;
  SFX.whistle(); try { z.P.s.playUp && z.P.s.playUp('Interact', { rate: 1.6, fade: 0.1, fadeAt: 0.5, fadeOut: 0.2 }); } catch { }
  if (D.mode === 'down') { say(`${D.name} whimpers — ${pr(D.name)[0]} needs a bandage`, 'bad'); SFX.whine(pos3(), 1); return; }
  command('follow', true); say(`You whistle — ${D.name} comes running`, 'grey');
  const P = z.P, d = Math.hypot(P.s.pos.x - D.x, P.s.pos.z - D.z);
  if (d > 45) teleportBehind(true);
}
const HEALS = [['medkit', 100], ['bandage', 50]];
function heal(ctx) {
  const G = ZA().G, have = HEALS.find(([id]) => (G.inv[id] || 0) > 0);
  if (!have) { say(`You need a bandage or a first aid kit for ${D.name}`, 'bad'); return; }
  const [id, amt] = G.inv.bandage > 0 && D.hp > 20 ? ['bandage', 50] : have;
  G.inv[id]--; try { ZA().SND.bandage(); } catch { }
  try { ctx && ctx.anim('Fixing_Kneeling'); ctx && ctx.later(() => ctx.animStop(0.3), 1.6); } catch { }
  const was = D.hp; D.hp = Math.min(100, D.hp + amt);
  if (D.mode === 'down') { D.mode = 'follow'; D.act = { k: 'getup', t: 1.4 }; }
  D.happy = 0.9; SFX.whine(pos3(), 0.6, 0.8);
  say(`You patch ${D.name} up (${Math.round(was)} → ${Math.round(D.hp)}%)`, 'good', 'bandage');
}
function pet(ctx) {
  const [, , his] = pr(D.name);
  try { ctx.anim('Fixing_Kneeling'); ctx.later(() => ctx.animStop(0.35), 1.7); } catch { }
  D.mode = D.mode === 'follow' ? 'follow' : D.mode; D.act = { k: 'pet', t: 2.2 }; D.happy = 1; D.hp = Math.min(100, D.hp + 4);
  SFX.whine(pos3(), 0.5, 0.7);
  try { ctx.buff('Good dog', 45, { label: 'Good dog', icon: 'heart', stamina: 1.5 }); } catch { }
  say(`You scratch ${D.name} behind ${his} ears`, 'good', 'heart');
}
function openMenu(ctx) {
  const G = ZA().G, n = D.name, [he] = pr(n);
  const st = D.mode === 'follow' ? 'following you' : D.mode === 'stay' ? 'staying put' : D.mode === 'sit' ? 'sitting' : D.mode === 'lie' ? 'lying down' : 'hurt';
  const hasHeal = HEALS.some(([id]) => (G.inv[id] || 0) > 0);
  ctx.minigame(host => {
    host.title(n);
    const info = document.createElement('div'); info.style.cssText = 'width:100%;display:flex;flex-direction:column;gap:6px;font-size:15px;text-align:center';
    info.innerHTML = `<div style="opacity:.8">${cap(BREEDS[D.breedI].name)} · ${st}${D.hush ? ' · quiet' : ''}</div><div style="height:8px;border-radius:4px;background:rgba(255,255,255,.12);overflow:hidden"><div style="height:100%;width:${Math.round(D.hp)}%;background:${D.hp > 50 ? '#8fe08a' : D.hp > 25 ? '#e8c04a' : '#e05a4a'}"></div></div><div style="font-size:12px;opacity:.7">Health ${Math.round(D.hp)}%</div>`;
    host.el.appendChild(info);
    const grid = document.createElement('div'); grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:8px;width:100%';
    host.el.appendChild(grid);
    const btn = (label, fn, on = false) => { const b = host.button(label, () => { host.close(label); fn(); }); if (on) b.style.background = 'rgba(255,210,122,.38)'; grid.appendChild(b); };
    btn('Follow me', () => command('follow'), D.mode === 'follow'); btn('Stay', () => command('stay'), D.mode === 'stay');
    btn('Sit', () => command('sit'), D.mode === 'sit'); btn('Lie down', () => command('lie'), D.mode === 'lie');
    btn('Pet', () => pet(ctx));
    btn(hasHeal ? (D.hp < 100 ? 'Bandage' : 'Bandage (fine)') : 'Bandage (none)', () => { if (D.hp >= 100) say(`${n} is fine — ${he} doesn't need it`, 'grey'); else heal(ctx); });
    btn(D.hush ? 'Let ' + (he === 'she' ? 'her' : 'him') + ' bark' : 'Quiet!', () => command('hush'));
    host.foot(isTouch() ? `Tap the paw button to call ${n} back to you.` : `I whistles ${n} back to you. Barking draws the dead — "Quiet!" keeps ${pr(n)[1]} to a growl.`);
    host.onKey((code, down) => { if (!down) return; const k = { Digit1: 'follow', Digit2: 'stay', Digit3: 'sit', Digit4: 'lie' }[code]; if (k) { host.close(k); command(k); } });
  }, { title: n });
}

// ---------------------------------------------------------------- the chooser: the dog, and the kennel gate
const FOOD = ['bread', 'beans', 'cereal', 'chips', 'bar', 'soup', 'apple', 'dates'];
const foodIn = G => FOOD.find(id => (G.inv[id] || 0) > 0);
ACT.registerSpot({ id: 'dog.dog', map: '*', radius: 3.8, where: () => [SPOT], bias: -0.02,
  label: ctx => !D ? 'Dog' : D.owned ? (D.mode === 'down' ? `Bandage ${D.name}` : D.name) : 'Feed the stray dog',
  sub: ctx => { if (!D) return ''; if (!D.owned) { const f = foodIn(ctx.G); return f ? `give it your ${(ITEMS_N[f] || f).toLowerCase()}` : ''; } if (D.mode === 'down') return 'badly hurt'; return 'follow · stay · sit · pet'; },
  canUse: (G, Pl, ctx) => {
    if (!D || D.hidden || !D.m.root.visible) return false;
    const d = Math.hypot(Pl.s.pos.x - D.x, Pl.s.pos.z - D.z);
    if (D.owned) { if (d > 2.6) return false; if (D.mode === 'down' && !HEALS.some(([id]) => (G.inv[id] || 0) > 0)) return `${D.name} needs a bandage or a first aid kit`; return true; }
    if (D.how !== 'stray') return false;
    return foodIn(G) ? true : 'It\'s starving — you need some food for it';
  },
  use: ctx => {
    if (!D) return;
    if (!D.owned) return feedStray(ctx);
    if (D.mode === 'down') return heal(ctx);
    ctx.face(D.x, D.z); openMenu(ctx);
  } });
ACT.registerSpot({ id: 'dog.gate', map: '*', radius: 1.7, where: () => [GATE], los: false,
  label: () => 'Open the kennel gate', sub: () => D && !D.owned && D.how === 'pen' ? `a dog is shut in here` : 'an empty dog run',
  canUse: (G, Pl) => !!(KEN && KEN.want < 0.5 && Math.abs((Pl.s.gy || 0) - KEN.K.y) < 1),
  use: ctx => openGate(ctx) });
const ITEMS_N = { bread: 'Flatbread', beans: 'Canned beans', cereal: 'Cereal', chips: 'Chips', bar: 'Energy bar', soup: 'Soup', apple: 'Apple', dates: 'Dates' };
function openGate(ctx) {
  if (!KEN) return;
  KEN.want = 1; KEN.gateB.off = true;
  try { ctx.anim('Interact', { up: true }); } catch { }
  try { ctx.sound('act/creak', { x: KEN.gatePos(0).x, y: 1, z: KEN.gatePos(0).z }, { n: 2, gain: 0.8 }); } catch { }
  try { ZA().SND.mech('switch', V(KEN.gatePos(0).x, 1, KEN.gatePos(0).z)); } catch { }
  if (D && !D.owned && D.how === 'pen') {
    const [he, him] = pr(D.name);
    D.act = { k: 'greet', t: 0 }; D.happy = 1; ownDog();
    ctx.later(() => { if (D) { bark(D.m, pos3(), 2, D.breedI === 0, 0.8); barkN++; } }, 0.6);
    say(`The tag on the collar says ${D.name.toUpperCase()}. ${cap(he)}'s yours now — ${isTouch() ? 'tap' : 'aim at ' + him + ' and press E for'} ${isTouch() ? him + ' for commands' : 'commands'}.`, 'good', 'heart');
  }
}
function feedStray(ctx) {
  const G = ctx.G, f = foodIn(G); if (!f) return;
  G.inv[f]--;
  try { ctx.anim('PickUp_Table'); } catch { try { ctx.anim('Interact', { up: true }); } catch { } }
  D.act = { k: 'eat', t: 0 }; D.happy = 0.9;
  const [he, him] = pr(D.name);
  ctx.later(() => { try { ZA().SND.eat(); } catch { } }, 1.2);
  ownDog();
  say(`You hold out the ${(ITEMS_N[f] || f).toLowerCase()}... it wolfs it down. There's a tag: ${D.name.toUpperCase()}. ${cap(he)} follows you now — ${isTouch() ? 'tap ' + him : 'aim at ' + him + ' and press E'} for commands.`, 'good', 'heart');
}
function ownDog() { D.owned = true; D.mode = 'follow'; D.how = 'own'; D.hp = Math.max(D.hp, 70); try { const S = ZA().STATS; S && S.event && S.event('activity', { id: 'dog.adopt' }); } catch { } updateTouchBtn(); }

// ---------------------------------------------------------------- AI (your dog)
const zSeen = new WeakMap();
function nearestZombie(x, z, maxD) {
  const L = (ZA() && ZA().Z && ZA().Z.list) || []; let best = null, bd = maxD;
  for (const u of L) { if (!u || !u.alive || u.active === false || !u.s || !u.s.pos) continue; const d = Math.hypot(u.s.pos.x - x, u.s.pos.z - z); if (d < bd) { bd = d; best = u; } }
  return best ? { u: best, d: bd } : null;
}
function teleportBehind(force = false) {
  const z = ZA(), P = z.P, cam = z.camera, W = z.world, gy = P.s.gy || 0;
  const fx = Math.sin(P.s.yaw), fz = Math.cos(P.s.yaw);
  for (const r of [2.4, 3.2, 1.8, 4]) for (const off of [0, 0.6, -0.6, 1.2, -1.2, Math.PI]) {
    const a = Math.atan2(-fx, -fz) + off, x = P.s.pos.x + Math.sin(a) * r, zz = P.s.pos.z + Math.cos(a) * r;
    if (!W.walkable(x, zz) || (KEN && KEN.inside(x, zz) && KEN.want < 0.5)) continue;
    if (W.los && !W.los(V(P.s.pos.x, gy + 0.6, P.s.pos.z), V(x, gy + 0.6, zz))) continue;
    if (!force && cam) { const v = V(x, gy + 0.4, zz).project(cam); if (v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05) continue; }   // only where you aren't looking
    D.x = x; D.z = zz; D.y = D.gy = W.groundY(x, zz, gy + 0.3); D.lastX = x; D.lastZ = zz; D.stuckT = 0; return true;
  }
  return false;
}
function ai(dt) {
  const z = ZA(), G = z.G, P = z.P, W = z.world, px = P.s.pos.x, pz = P.s.pos.z, pgy = P.s.gy || 0;
  const dP = Math.hypot(px - D.x, pz - D.z), sameFloor = Math.abs(pgy - D.y) < 1.2;
  D.barkCD -= dt; D.growlCD -= dt; D.biteCD -= dt; D.hurtCD -= dt; D.sniffCD -= dt; D.whineT -= dt;
  let goal = null, speed = 0, pose = 'stand', look = null;
  D.alert = Math.max(0, D.alert - dt * 0.5); D.growl = Math.max(0, D.growl - dt * 0.7); D.sniff = Math.max(0, D.sniff - dt * 1.5); D.lunge = Math.max(0, D.lunge - dt * 3);
  D.pant = lerp(D.pant, Math.abs(D.v) > 3 ? 1 : D.pant > 0.5 && (D.pantT -= dt) > 0 ? 1 : 0, dampK(0.8, dt)); if (Math.abs(D.v) > 3) D.pantT = 6;
  // the dead
  const zn = nearestZombie(D.x, D.z, 26);
  if (zn && D.mode !== 'down' && D.how !== 'stray') {
    const u = zn.u, up = u.s.pos, zd = zn.d;
    D.alert = 1; look = { x: up.x, y: (up.y || 0) + 1.2, z: up.z };
    if (!zSeen.has(u)) { zSeen.set(u, true); if (zd > 9 && G.t - lastWarnT > 25 && D.owned) { lastWarnT = G.t; say(`${D.name} growls at something out there...`, 'warn'); } }
    if (zd > 12 || D.hush) { if (D.growlCD <= 0) { D.growlCD = 2.2 + Math.random() * 1.5; SFX.growl(pos3(), 1.2, D.hush ? 0.7 : 1); D.growl = 1; } D.growl = Math.max(D.growl, 0.7); }
    else if (D.barkCD <= 0) { D.barkCD = 1.4 + Math.random() * 1.6; bark(D.m, pos3(), 2 + (Math.random() * 3 | 0), D.breedI === 0); barkN++; A().noise(V(D.x, 0, D.z), 9); }
    // bite one that comes close to you (or to the dog), if it's healthy enough and it isn't a giant
    const near = Math.hypot(up.x - px, up.z - pz) < 6.5 || zd < 3.5;
    if (D.owned && (D.mode === 'follow' || zd < 1.8) && D.hp > 25 && near && D.biteCD <= 0 && !u.giant && !u.bossT && !(u.z && u.z.down > 0) && sameFloor && !D.act && (!W.los || W.los(V(D.x, D.y + 0.45, D.z), V(up.x, D.y + 0.45, up.z)))) D.act = { k: 'attack', u, t: 0 };   /* (only one it can get to: not through a wall or a fence) */
  }
  // what it's doing right now (an action overrides the mode)
  const act = D.act;
  if (act) {
    act.t += dt;
    if (act.k === 'attack') {
      const u = act.u, up = u && u.s && u.s.pos;
      if (!u || !u.alive || !up || act.t > 6 || (u.z && u.z.down > 0 && act.t > 0.3) || D.hp <= 25 || (!act.bit && D.stuckT > 1.2)) { D.act = null; D.biteCD = Math.max(D.biteCD, 2.5); }
      else {
        const d = Math.hypot(up.x - D.x, up.z - D.z); look = { x: up.x, y: (up.y || 0) + 0.8, z: up.z }; D.growl = Math.max(D.growl, 0.6);
        if (!act.bit) { goal = { x: up.x, z: up.z }; speed = 7.5; if (d < 1.05) { act.bit = true; act.bt = 0; D.lunge = 1; SFX.snap(pos3()); } }
        else {
          act.bt += dt; goal = null; speed = 0; D.lunge = Math.max(D.lunge, 1 - act.bt * 2);
          if (act.bt > 0.16 && !act.hit) { act.hit = true;
            const dir = V(up.x - D.x, 0, up.z - D.z).normalize();
            try { damage(u, 10 + Math.random() * 6, P, { knock: 0.85, dir, part: 'legs', melee: true, dog: true }); } catch (e) { console.warn('[dog] bite', e); }
            try { z.SND.impact(V(up.x, 0.5, up.z), 'flesh', 0.5); } catch { }
            D.biteCD = 5 + Math.random() * 3;
          }
          if (act.bt > 0.55) { D.act = D.mode === 'follow' ? { k: 'back', t: 0 } : null; }
        }
        // in close, the dead hit back
        if (d < 1.4 && D.hurtCD <= 0 && !(u.z && u.z.down > 0)) { D.hurtCD = 1.1; if (Math.random() < 0.32) hurtDog(9 + Math.random() * 9, up); }
      }
    } else if (act.k === 'back') { goal = { x: px, z: pz }; speed = 6; if (dP < 2.5 || act.t > 3) D.act = null; }
    else if (act.k === 'greet') { goal = dP > 1.4 ? { x: px, z: pz } : null; speed = 5; D.happy = 1; look = { x: px, y: pgy + 1.5, z: pz }; if ((dP < 1.6 && act.t > 0.8) || act.t > 6) D.act = null; }
    else if (act.k === 'eat') { goal = dP > 1.1 ? { x: px, z: pz } : null; speed = 2.5; if (dP < 1.3) { D.sniff = 1; if (!act.chew) { act.chew = true; act.ct = act.t; } } if (act.chew && act.t - act.ct > 2.2) { D.act = { k: 'greet', t: 0.5 }; SFX.whine(pos3(), 0.5, 0.6); } }
    else if (act.k === 'pet') { pose = 'sit'; look = { x: px, y: pgy + 1.2, z: pz }; D.happy = 1; if (act.t > 2.4) D.act = null; }
    else if (act.k === 'getup') { pose = act.t < 0.6 ? 'lie' : 'stand'; if (act.t > 1.4) D.act = null; }
    else if (act.k === 'sniff') {   // going to a cupboard it smelled, nose down, then sitting by it
      const c = act.c; if (!c || c.searched || act.t > 22) { D.act = null; }
      else { const d = Math.hypot(act.at.x - D.x, act.at.z - D.z);
        if (!act.there) { goal = act.at; speed = 2.6; D.sniff = Math.max(D.sniff, 0.6); if (d < 0.35) { act.there = true; act.tt = act.t; SFX.sniff(pos3(), 4); } if (act.t > 9) D.act = null; }
        else { look = { x: c.x, y: (c.floorY || 0) + (c.y || 0.6), z: c.z }; if (act.t - act.tt < 1.8) D.sniff = 1; else { pose = 'sit'; D.happy = 0.9; if (!act.told) { act.told = true; SFX.whine(pos3(), 0.7); say(`${D.name} found something — ${String(c.label || 'over here').toLowerCase()}`, 'good'); } }
          if (act.told && (dP < 1.6 || act.t - act.tt > 14)) D.act = null; } }
    }
  }
  // the mode
  if (!D.act) {
    if (!D.owned) {
      if (D.how === 'pen') {   // paces its run; comes to the gate when you're near
        const inPen = KEN && KEN.want < 0.5;
        if (dP < 12 && inPen) { const g = KEN.gatePos(-0.45); if (!D.seenP) { D.seenP = true; bark(D.m, pos3(), 3, D.breedI === 0, 0.9); barkN++; } goal = Math.hypot(g.x - D.x, g.z - D.z) > 0.3 ? g : null; speed = 2.4; look = { x: px, y: pgy + 1.4, z: pz }; D.happy = 0.85; if (!goal && Math.random() < dt * 0.2 && !D.hush) { SFX.whine(pos3(), 0.7); } }
        else { D.wanderT -= dt; if (D.wanderT <= 0 && KEN) { D.wanderT = 3 + Math.random() * 6; D.goal = Math.random() < 0.6 ? KEN.spot() : null; } goal = D.goal && Math.hypot(D.goal.x - D.x, D.goal.z - D.z) > 0.3 ? D.goal : null; speed = 1.1; if (!goal) { D.idleT += dt; pose = D.idleT > 8 ? 'lie' : D.idleT > 4 ? 'sit' : 'stand'; } else D.idleT = 0; }
      } else {   // a stray: keeps its distance unless you've got food on you
        const food = !!foodIn(G); D.scared = !food;
        if (dP < 14) { look = { x: px, y: pgy + 1.4, z: pz }; const keep = food ? 2.4 : 4.5;
          if (dP < keep - 0.6) { const ax = D.x - px, az = D.z - pz, L = Math.hypot(ax, az) || 1; goal = { x: D.x + ax / L * 2, z: D.z + az / L * 2 }; speed = food ? 1.2 : 3.2; }
          else if (food && dP > keep + 0.8) { goal = { x: px, z: pz }; speed = 1.1; D.happy = 0.55; }
          else { pose = food ? 'sit' : 'stand'; D.happy = food ? 0.6 : 0.3; if (food && D.whineT <= 0) { D.whineT = 4 + Math.random() * 4; SFX.whine(pos3(), 0.8); } }
          if (zn && zn.d < 10 && D.barkCD <= 0) { D.barkCD = 2.5; bark(D.m, pos3(), 2, D.breedI === 0); }
        } else { D.wanderT -= dt; if (D.wanderT <= 0) { D.wanderT = 4 + Math.random() * 8; const h = D.home || { x: D.x, z: D.z }, a = Math.random() * 6.28, r = Math.random() * 6; const gx = h.x + Math.sin(a) * r, gz = h.z + Math.cos(a) * r; D.goal = W.walkable(gx, gz) ? { x: gx, z: gz } : null; }
          goal = D.goal && Math.hypot(D.goal.x - D.x, D.goal.z - D.z) > 0.3 ? D.goal : null; speed = 1.0; if (!goal) D.sniff = Math.max(D.sniff, 0.5); }
      }
    } else if (D.mode === 'down') { pose = 'down'; if (D.whineT <= 0) { D.whineT = 4 + Math.random() * 3; SFX.whine(pos3(), 0.9, 0.9); } look = null; }
    else if (D.mode === 'follow') {
      // a spot a little behind you and to the side; it trots to catch up, runs when it's far
      const fx = Math.sin(P.s.yaw), fz = Math.cos(P.s.yaw), side = 0.9;
      const tx = px - fx * 1.3 + fz * side, tz = pz - fz * 1.3 - fx * side, dT = Math.hypot(tx - D.x, tz - D.z);
      if (dT > 0.6 && dP > 1.25) { goal = { x: tx, z: tz }; speed = clamp(dT * 1.3, 1.0, dP > 9 ? 8 : dP > 4 ? 5.5 : 3.2); D.idleT = 0; }
      else { D.idleT += dt; pose = D.idleT > 22 ? 'lie' : D.idleT > 5 ? 'sit' : 'stand'; if (!zn) look = D.idleT % 9 < 4 ? { x: px, y: pgy + 1.5, z: pz } : null; }
      /* not getting any closer (a fence it can't find a way round): it turns up behind you where you aren't looking */
      if (dP > 5) { if (dP < (D.bestD ?? 1e9) - 0.5) { D.bestD = dP; D.noProg = 0; } else D.noProg = (D.noProg || 0) + dt; } else { D.bestD = dP; D.noProg = 0; }
      if ((dP > 60 || (!sameFloor && dP > 8) || (dP > 14 && D.stuckT > 2) || D.noProg > 4) && (D.tpT = (D.tpT || 0) - dt) <= 0) { D.tpT = 0.5; if (teleportBehind(dP > 120 || D.noProg > 10)) { D.noProg = 0; D.bestD = 1e9; } }
      // now and then: a nose for loot nobody has touched
      if (D.sniffCD <= 0 && !zn && dP < 8) { D.sniffCD = 40 + Math.random() * 40; const c = sniffTarget(); if (c) { D.act = { k: 'sniff', c: c.c, at: c.at, t: 0 }; c.c.dogFound = true; SFX.sniff(pos3(), 3); } }
    } else {   // stay / sit / lie: right here
      pose = D.mode === 'sit' ? 'sit' : D.mode === 'lie' ? 'lie' : 'stand';
      if (!look && dP < 15 && D.idleT % 8 < 5) look = { x: px, y: pgy + 1.4, z: pz }; D.idleT += dt;
    }
    if (D.how === 'own' && D.happy > 0.6) D.happy = lerp(D.happy, 0.6, dampK(0.1, dt));
  }
  if (D.hp < 100 && D.mode !== 'down' && (D.regenT -= dt) <= 0) { D.regenT = 4; D.hp = Math.min(100, D.hp + 1); }
  D.rest = pose === 'lie' && D.idleT > 30 && !look ? 1 : 0;
  return { goal, speed, pose, look };
}
function hurtDog(dmg, from) {
  if (!D || D.mode === 'down') return;
  D.hp = Math.max(0, D.hp - dmg); SFX.yelp(pos3(), 2); D.scared = true;
  if (from) { const ax = D.x - from.x, az = D.z - from.z, L = Math.hypot(ax, az) || 1; D.kx = ax / L * 2.2; D.kz = az / L * 2.2; }
  if (D.hp <= 0) { D.mode = 'down'; D.act = null; D.hp = 0; say(`${D.name} is down! Bandage ${pr(D.name)[1]} (aim at ${pr(D.name)[1]} and use).`, 'bad'); }
  else if (D.hp < 35) { D.act = { k: 'back', t: 0 }; say(`${D.name} is hurt (${Math.round(D.hp)}%)`, 'warn'); }
}
function sniffTarget() {
  const W = ZA().world; let best = null, bd = 13;
  for (const c of W.containers) {
    if (c.searched || c.hidden || c.dogFound || c.kind === 'corpse' || c.kind === 'pump' || c.car) continue;
    const fy = c.floorY || 0; if (Math.abs(fy - D.y) > 0.8) continue;
    const d = Math.hypot(c.x - D.x, c.z - D.z); if (d > bd || d < 1.5) continue;
    const L = Math.hypot(D.x - c.x, D.z - c.z) || 1, at = { x: c.x + (D.x - c.x) / L * 0.75, z: c.z + (D.z - c.z) / L * 0.75 };
    if (!W.walkable(at.x, at.z)) continue;
    if (W.los && (!W.los(V(D.x, D.y + 0.45, D.z), V(at.x, fy + 0.45, at.z)) || !W.los(V(D.x, D.y + 0.25, D.z), V(at.x, fy + 0.25, at.z)))) continue;
    best = { c, at }; bd = d;
  }
  return best;
}

// finding the way round walls, fences and houses: the town's walking grid (people.js's A*), only when the straight line is blocked
let findPath = null;
import('./people.js').then(m => { findPath = m.findPath; }).catch(() => { });
const pvA = V(), pvB = V();
function route(goal) {
  const W = ZA().world, far = Math.hypot(goal.x - D.x, goal.z - D.z);
  if (!findPath || !W.NAV || !W.NAV.nx || far < 2 || !W.los || W.los(pvA.set(D.x, D.y + 0.45, D.z), pvB.set(goal.x, D.y + 0.45, goal.z))) { D.path = null; return goal; }
  const now = performance.now();
  if (!D.path || !D.pathGoal || Math.hypot(D.pathGoal.x - goal.x, D.pathGoal.z - goal.z) > 1.5 || now - D.pathAt > 1500) {
    D.path = findPath(D.x, D.z, goal.x, goal.z, mobile() ? 5000 : 9000); D.pathI = 0; D.pathAt = now; D.pathGoal = { x: goal.x, z: goal.z };
  }
  const P = D.path; if (!P || !P.length) return goal;
  while (D.pathI < P.length - 1 && Math.hypot(P[D.pathI][0] - D.x, P[D.pathI][1] - D.z) < 0.6) D.pathI++;
  const q = P[D.pathI]; return { x: q[0], z: q[1] };
}

// moving: turn toward the goal, accelerate, slide along walls (world.collide), climb stairs (groundY)
function move(dt, goal, speed) {
  const W = ZA().world;
  let want = 0;
  if (goal) { const fin = goal; goal = route(goal); if (goal !== fin) { const r = Math.hypot(fin.x - D.x, fin.z - D.z); speed = Math.min(speed, Math.max(1.2, r * 1.3)); } }
  if (goal) { const dx = goal.x - D.x, dz = goal.z - D.z, d = Math.hypot(dx, dz); if (d > 0.05) { const ty = Math.atan2(dx, dz), dy = wrapPi(ty - D.yaw), tr = clamp(dy, -7 * dt, 7 * dt); D.turn = tr / Math.max(dt, 1e-4); D.yaw = wrapPi(D.yaw + tr); want = Math.min(speed, d * 2.5) * Math.max(0, Math.cos(dy)) ** 0.7; } }
  else D.turn = lerp(D.turn, 0, dampK(6, dt));
  D.v = lerp(D.v, want, dampK(want > D.v ? 3.2 : 6, dt));
  if (D.kx || D.kz) { D.x += D.kx * dt; D.z += D.kz * dt; D.kx *= Math.exp(-6 * dt); D.kz *= Math.exp(-6 * dt); if (Math.abs(D.kx) + Math.abs(D.kz) < 0.05) D.kx = D.kz = 0; }
  const ox = D.x, oz = D.z;
  D.x += Math.sin(D.yaw) * D.v * dt; D.z += Math.cos(D.yaw) * D.v * dt;
  const p = { x: D.x, z: D.z, gy: D.y }; W.collide(p, 0.24); D.x = p.x; D.z = p.z;
  // keep clear of you
  const P = ZA().P, ax = D.x - P.s.pos.x, az = D.z - P.s.pos.z, ad = Math.hypot(ax, az); if (ad < 0.62 && ad > 1e-3) { D.x = P.s.pos.x + ax / ad * 0.62; D.z = P.s.pos.z + az / ad * 0.62; }
  if (W.keepSide) { const sf = { x: ox, z: oz, set: true }; W.keepSide(sf, p); if (p.x !== D.x || p.z !== D.z) { D.x = ox; D.z = oz; } }
  D.y = W.groundY(D.x, D.z, D.y + 0.35); D.gy = D.y;
  // stuck?
  const prog = Math.hypot(D.x - D.lastX, D.z - D.lastZ); D.lastX = D.x; D.lastZ = D.z;
  if (goal && want > 0.8 && prog < want * dt * 0.25) D.stuckT += dt; else D.stuckT = Math.max(0, D.stuckT - dt * 2);
  if (D.stuckT > 0.8 && goal) { D.yaw = wrapPi(D.yaw + (Math.random() < 0.5 ? 1 : -1) * 1.2 * dt * 10); }
  return prog / Math.max(dt, 1e-4);
}
function syncModel(dt, a = null) {
  const R = D.m.root; R.position.set(D.x, D.y, D.z); R.rotation.y = D.yaw;
  if (a) D.m.animate(dt, a);
  SPOT.x = D.x; SPOT.z = D.z; SPOT.floorY = D.y;
  for (const I of spots('dog.dog')) { I.x = D.x; I.z = D.z; I.floorY = D.y; I.obj = D.m.collar; }
}
let spInst = null, spCache = {};
function spots(id) { const L = ACT.instances; if (L !== spInst) { spInst = L; spCache = {}; } return spCache[id] ||= (L || []).filter(i => i.def.id === id); }

// ---------------------------------------------------------------- online: send yours, draw theirs
const POSE_CODE = { stand: 0, sit: 1, lie: 2, down: 3 }, CODE_POSE = ['stand', 'sit', 'lie', 'down'];
let netHooked = false, lastPose = 'stand';
function hookNet() {
  if (netHooked) return; netHooked = true;
  try { NET.on('event', m => { const d = m && m.d; if (!d || d.k !== 'ev' || d.type !== 'dog' || !d.data || m.from == null || m.from === NET.localId) return; recvDog(m.from, d.data); }); } catch (e) { console.warn('[dog] net', e); }
}
function sendDog(dt) {
  if (!online() || !D || !D.owned) return;
  sendT -= dt; if (sendT > 0) return; sendT = 0.2;
  const r = v => Math.round(v * 100) / 100;
  try { NET.event('dog', { x: r(D.x), z: r(D.z), y: r(D.y), yw: r(D.yaw), v: r(D.v), p: POSE_CODE[lastPose] || 0, bk: barkN % 1000, g: D.growl > 0.4 ? 1 : 0, s: D.sniff > 0.4 ? 1 : 0, h: D.happy > 0.7 ? 1 : 0, br: D.breedI, nm: D.name, hp: Math.round(D.hp), hide: D.hidden ? 1 : 0 }); } catch { }
}
function recvDog(from, d) {
  const z = ZA(); if (!z || !z.scene) return;
  let R = REMOTE.get(from);
  if (!R || R.br !== d.br) { if (R) R.m.dispose(); R = { m: new DogModel(BREEDS[clamp(d.br | 0, 0, BREEDS.length - 1)], z.scene), br: d.br, x: d.x, z: d.z, y: d.y || 0, yaw: d.yw || 0, v: 0, bk: d.bk }; REMOTE.set(from, R); }
  R.tx = +d.x; R.tz = +d.z; R.ty = +d.y || 0; R.tyaw = +d.yw || 0; R.tv = +d.v || 0; R.pose = CODE_POSE[d.p | 0] || 'stand'; R.g = d.g; R.s = d.s; R.h = d.h; R.seen = performance.now(); R.hide = !!d.hide; R.nm = d.nm;
  if (Math.hypot(R.tx - R.x, R.tz - R.z) > 12) { R.x = R.tx; R.z = R.tz; R.y = R.ty; }
  if (d.bk !== R.bk) { R.bk = d.bk; bark(R.m, { x: R.x, y: R.y + 0.55, z: R.z }, 2, (d.br | 0) === 0, 0.9); }
}
function updateRemote(dt) {
  const now = performance.now();
  for (const [id, R] of REMOTE) {
    if (now - R.seen > 5000 || !online()) { R.m.dispose(); REMOTE.delete(id); continue; }
    const k = dampK(8, dt); R.x = lerp(R.x, R.tx, k); R.z = lerp(R.z, R.tz, k); R.y = lerp(R.y, R.ty, k);
    const dy = wrapPi(R.tyaw - R.yaw); R.yaw = wrapPi(R.yaw + dy * dampK(8, dt));
    R.v = lerp(R.v, R.tv, dampK(6, dt));
    const root = R.m.root; root.visible = !R.hide; root.position.set(R.x, R.y, R.z); root.rotation.y = R.yaw;
    const far = earDist(R) > 60; if (far && (R.skip = !R.skip)) continue;
    R.m.sniffK = lerp(R.m.sniffK, R.s ? 1 : 0, dampK(4, dt)); R.m.growlK = lerp(R.m.growlK, R.g ? 1 : 0, dampK(4, dt));
    R.m.animate(far ? dt * 2 : dt, { pose: R.pose, speed: R.v, turn: dy / Math.max(dt, 1e-3) * 0.2, lookAt: null, happy: R.h ? 0.9 : 0.55, pant: R.v > 3 ? 1 : 0, alert: R.g ? 1 : 0 });
  }
}

// ---------------------------------------------------------------- the touch paw button + the I key
let pawBtn = null;
function updateTouchBtn() {
  if (!isTouch()) return;
  const show = !!(D && D.owned && ZA() && ZA().G.state === 'play');
  if (!pawBtn && show) {
    pawBtn = document.createElement('button'); pawBtn.id = 'dogCall'; pawBtn.setAttribute('aria-label', 'Call your dog');
    pawBtn.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><ellipse cx="12" cy="16" rx="4.6" ry="3.8"/><ellipse cx="6" cy="10.5" rx="1.9" ry="2.4"/><ellipse cx="9.6" cy="6.8" rx="1.9" ry="2.5"/><ellipse cx="14.4" cy="6.8" rx="1.9" ry="2.5"/><ellipse cx="18" cy="10.5" rx="1.9" ry="2.4"/></svg>';
    let fired = 0;
    const go = e => { e.preventDefault(); e.stopPropagation(); const t = performance.now(); if (t - fired < 400) return; fired = t; whistle(); };
    /* the touch screen's top-right button row (next to the emotes / camera / pause), so it never sits on the objective text */
    const T = document.getElementById('tcT');
    if (T) { pawBtn.className = 'tb'; pawBtn.style.color = '#e8b04a'; T.insertBefore(pawBtn, T.firstChild); }
    else { pawBtn.style.cssText = 'position:fixed;right:max(14px,env(safe-area-inset-right));top:calc(env(safe-area-inset-top) + 64px);z-index:31;width:46px;height:46px;border-radius:50%;display:grid;place-items:center;background:rgba(14,13,12,.66);border:1px solid rgba(232,176,74,.55);color:#e8b04a;padding:0;touch-action:manipulation'; document.body.appendChild(pawBtn); }
    pawBtn.addEventListener('touchstart', go, { passive: false }); pawBtn.addEventListener('click', go);
    pawBtn.addEventListener('pointerdown', e => e.stopPropagation());
  }
  if (pawBtn) pawBtn.style.display = show ? (pawBtn.className ? '' : 'grid') : 'none';
}
addEventListener('keydown', e => {
  if (e.code !== 'KeyI' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  const z = ZA(); if (!z || z.G.state !== 'play' || (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) return;
  if (D && D.owned) whistle();
});

// ---------------------------------------------------------------- every frame (the activities' tick)
function frame(dt) {
  const z = ZA(); if (!z || !z.G || !z.P || !z.world || !z.world.walkable) return true;
  const G = z.G;
  if (G.state === 'title') { if (D) D.m.root.visible = false; updateTouchBtn(); return true; }
  if (runSeen !== G.runId && (G.state === 'play' || G.state === 'intro' || G.state === 'news')) { runSeen = G.runId; try { setupRun(); } catch (e) { console.error('[dog] setup', e); } hookNet(); }
  if (!D) return true;
  dt = Math.min(dt, 0.1);
  // the gate swinging
  if (KEN && Math.abs(KEN.open - KEN.want) > 0.001) { KEN.open = lerp(KEN.open, KEN.want, dampK(4, dt)); KEN.gateG.rotation.y = -1.9 * KEN.open; KEN.gateG.updateMatrix(); }
  if (KEN) { const gp = KEN.gatePos(0.45); GATE.x = gp.x; GATE.z = gp.z; GATE.floorY = KEN.K.y; for (const I of spots('dog.gate')) { I.x = gp.x; I.z = gp.z; I.floorY = KEN.K.y; I.obj = KEN.gateG; } }
  else for (const I of spots('dog.gate')) { I.x = 99999; I.z = 99999; }
  const live = G.state === 'play' || G.state === 'dead' || G.state === 'bag' || G.state === 'note' || G.state === 'phone' || (G.state === 'minigame' && online());
  // in a car: the dog rides along (out of sight), and hops out with you
  const DR = z.DRIVE, driving = !!(DR && DR.active && DR.active());
  if (driving && D.owned && D.mode === 'follow') { D.hidden = true; D.m.root.visible = false; D.v = 0; D.x = z.P.s.pos.x; D.z = z.P.s.pos.z; syncModel(0); sendDog(dt); updateRemote(dt); return true; }
  if (D.hidden) { D.hidden = false; D.m.root.visible = true; placeNear(z.P.s.pos.x, z.P.s.pos.z, z.P.s.gy || 0, 1.8); }
  D.m.root.visible = true;
  if (live && G.state !== 'dead') {
    const out = ai(dt); lastPose = out.pose;
    if (out.goal && out.pose !== 'stand') out.pose = 'stand';
    const v = move(dt, out.goal, out.speed);
    D.m.sniffK = lerp(D.m.sniffK, D.sniff, dampK(5, dt)); D.m.growlK = lerp(D.m.growlK, D.growl, dampK(5, dt)); D.m.lungeK = lerp(D.m.lungeK, D.lunge, dampK(18, dt)); D.m.restK = lerp(D.m.restK, D.rest, dampK(1, dt));
    lastPose = out.pose;
    const ed = earDist(D), far = ed > 45 && mobile(); D.skip = far ? !D.skip : false;
    D.m.root.visible = ed < (mobile() ? 90 : 140);
    if (!D.skip && D.m.root.visible) syncModel(far ? dt * 2 : dt, { pose: out.pose, speed: Math.min(D.v, v * 1.15 + 0.05), turn: D.turn, lookAt: out.look, happy: D.happy, pant: D.pant, alert: D.alert, scared: D.scared && D.hp < 40 });
    else syncModel(0);
  } else syncModel(0);
  sendDog(dt); updateRemote(dt); updateTouchBtn();
  return true;
}
ACT.A.tick(dt => { try { frame(dt); } catch (e) { if (!frame.err) { frame.err = 1; console.error('[dog]', e); } } return true; });

// ---------------------------------------------------------------- save / load with the run (main.js runData / applyRun)
export function snap() { return D && D.owned ? { own: 1, br: D.breedI, nm: D.name, hp: Math.round(D.hp), mode: D.mode, hush: D.hush ? 1 : 0 } : null; }
export function restore(d) { pendingRestore = d && d.own ? d : null; runSeen = null; }
// tests / other modules
export const DOG = { get dog() { return D; }, get kennel() { return KEN; }, remote: REMOTE, command, whistle, hurt: (n) => hurtDog(n, null), SFX, BREEDS, snap, restore,
  penDebug: () => { const z = ZA(), d = {}; const r = findKennel(z.world, z.MAPINFO.start, z.world.mapId || 'maple', d); return { r, d }; },
  own: () => { if (D && !D.owned) { ownDog(); D.act = { k: 'greet', t: 0 }; if (KEN) { KEN.want = 1; KEN.gateB.off = true; } } }, setup: () => { runSeen = null; } };
try { window.ZA_DOG = DOG; } catch { }
