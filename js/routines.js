// [life] routines.js — a real Saturday morning in Maple Hollow, and real people after noon.
//
// Before the outbreak some of the morning's walkers get a life of their own: somebody mows the front lawn behind a push
// mower, somebody waters the flower beds with a hose, a man walks his dog on a leash, a jogger in earbuds goes round
// the block, kids ride a bike / play catch / play hopscotch on the front path, two neighbours chat at a mailbox, a car
// gets unloaded (two bags of shopping, in through the front door), another gets washed with a sponge and a bucket, a
// burger grill smokes on a lawn, the bins go out to the kerb, people sit on their porches with a coffee or the paper,
// and a delivery driver leaves parcels at doors. Everybody going indoors on a calm day takes their shoes off at the door
// (and leaves them on the mat); going out again they put them back on. After noon the survivors do human things too:
// board up a window before they hole up, help a hurt person along, pray, cry, hug, argue, carry off what they looted,
// and the people hiding indoors wave for help from their front windows.
//
// people.js owns the townspeople and calls in here: think() (their mind while they have a routine), post() (props and
// hands, after the body is posed), tick() (the shared bits: the ice cream van, smoke, the window wavers). Everything a
// player sees is kept in u.rv (a few numbers) and the sites list, so a multiplayer client draws the same thing from the
// host's snapshot (NET.shared.rt) with the same post().
import * as THREE from 'three';
import { C } from './state.js';
import { tier } from './tex.js';
import { aimBone, addTurn, clamp, lerp, wrapPi, damp } from './soldier.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const r2 = x => Math.round(x * 100) / 100;

let A = null;          // what people.js hands us (its helpers)
let NETM = null;       // net.js (loaded lazily: no import cycle)
let DOGM = null;       // dog.js (DogModel, DOG_BREEDS, DOG_SFX)
let dead = false;      // a bug in here switches routines off instead of breaking the game
const R = { list: [], loose: [], sites: [], siteN: 0, world: null, ice: null, smoke: [], wavers: new Map(), sendT: 0, clientSites: new Map(), vignT: 0 };
export const RT = R;

// routine kinds (sent as numbers)
const K = { mow: 1, hose: 2, dog: 3, jog: 4, bike: 5, catch: 6, hop: 7, chat: 8, groc: 9, wash: 10, bbq: 11, porch: 12, paper: 13, deliv: 14, trash: 15,
  pray: 20, cry: 21, hug: 22, argue: 23, help: 24, hurt: 25, board: 26, loot: 27, wave: 28 };
const KN = Object.fromEntries(Object.entries(K).map(([a, b]) => [b, a]));

function fail(e) { if (!dead) { dead = true; console.error('[routines] off:', e); } }
const online = () => !!(NETM && NETM.isOnline && NETM.isOnline() && NETM.inGame && NETM.inGame());
const isClient = () => online() && NETM.isClient();

export function init(api) {
  A = api;
  import('./net.js').then(m => { NETM = m; }).catch(() => { });
  import('./dog.js').then(m => { DOGM = m; }).catch(() => { });
}

// ---------------------------------------------------------------- house frame helpers
// a house's local frame: its front faces +z (the street), front door at x = -3, porch to z = 7, the front path down
// x = -3, the driveway at x = 8.6, the lawn either side of the path, the mailbox at (-6.5, 12.6) by the kerb
function HL(h, lx, lz) { const c = Math.cos(h.yaw), s = Math.sin(h.yaw), f = h.flip || 1; return [h.x + lx * f * c + lz * s, h.z - lx * f * s + lz * c]; }
function HY(h, ly) { const [x0, z0] = HL(h, 0, 0), [x1, z1] = HL(h, Math.sin(ly), Math.cos(ly)); return Math.atan2(x1 - x0, z1 - z0); }
const W = () => A.X.world;
// nothing solid already standing there (a porch swing, a bench, a planter...) within r
function clearAt(x, z, r = 0.45) { const w = W(); if (!w || !w.boxes) return true; for (const b of w.boxes) { if (b.off || b.y1 < 0.15 || b.y0 > 1.6 || b.door) continue; const dx = x - b.x, dz = z - b.z; if (Math.abs(dx) > r + b.r || Math.abs(dz) > r + b.r) continue; const lx = Math.abs(dx * b.c - dz * b.s), lz = Math.abs(dx * b.s + dz * b.c); if (lx < b.hx + r && lz < b.hz + r) return false; } return true; }
const gY = (x, z) => { const w = W(); return w && w.groundY ? w.groundY(x, z) : 0; };
const walk = (x, z) => { const w = W(); return !!w && w.walkable(x, z); };

// ---------------------------------------------------------------- materials and props (made once, shared)
let M = null;
function mats() {
  if (M) return M;
  const S = o => new THREE.MeshStandardMaterial(o);
  const cvs = (w, h, f) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; f(cv.getContext('2d'), w, h); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const chalk = cvs(128, 512, (g, w, h) => {   // a hopscotch grid in chalk: 1, 2, 3-4, 5, 6-7, 8, HOME
    g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(250,245,235,0.9)'; g.lineWidth = 4; g.lineCap = 'round';
    const sq = 56, x0 = 36, rows = [[1], [2], [3, 4], [5], [6, 7], [8]];
    let y = h - 20;
    rows.forEach((r, i) => {
      const n = r.length, ww = sq * n, xs = w / 2 - ww / 2;
      for (let k = 0; k < n; k++) { g.save(); g.translate(xs + k * sq + (Math.random() - 0.5) * 2, y - sq); g.strokeRect(0, 0, sq, sq); g.restore(); }
      g.fillStyle = i % 2 ? 'rgba(255,170,200,0.9)' : 'rgba(170,215,255,0.9)'; g.font = 'bold 30px Comic Sans MS, Chalkboard, sans-serif'; g.textAlign = 'center';
      r.forEach((v, k) => g.fillText(String(v), xs + k * sq + sq / 2, y - sq / 2 + 11));
      y -= sq;
    });
    g.beginPath(); g.arc(w / 2, y - 6, 40, Math.PI, 0); g.stroke(); g.fillStyle = 'rgba(255,240,150,0.9)'; g.font = 'bold 20px Chalkboard, sans-serif'; g.fillText('HOME', w / 2, y - 14);
    for (let i = 0; i < 300; i++) { g.fillStyle = 'rgba(0,0,0,0.18)'; g.clearRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }   // chalk on rough concrete: broken lines
    void x0;
  });
  const cardboard = cvs(128, 128, (g, w, h) => {
    g.fillStyle = '#b48a58'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(80,55,25,${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 1); }
    g.fillStyle = 'rgba(215,190,140,0.85)'; g.fillRect(w / 2 - 9, 0, 18, h);   // packing tape over the top
    g.fillStyle = '#f2efe6'; g.fillRect(14, 70, 52, 34); g.fillStyle = '#222'; for (let y = 76; y < 100; y += 6) g.fillRect(18, y, 30 + Math.random() * 12, 2);   // the address label
    for (let x = 70; x < 112; x += 3) g.fillRect(x, 82, Math.random() < 0.5 ? 1 : 2, 18);   // a barcode
  });
  const ballTex = cvs(128, 64, (g, w, h) => {   // a baseball: white leather, red stitches
    g.fillStyle = '#f3efe4'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c0221c'; g.lineWidth = 2;
    for (const o of [0, 64]) { g.beginPath(); for (let x = 0; x <= 64; x += 2) { const y = 32 + Math.sin((x / 64) * Math.PI * 2) * 18; x ? g.lineTo(o + x, y) : g.moveTo(o + x, y); } g.stroke(); for (let x = 2; x < 64; x += 4) { const y = 32 + Math.sin((x / 64) * Math.PI * 2) * 18; g.beginPath(); g.moveTo(o + x - 2, y - 3); g.lineTo(o + x + 2, y + 3); g.stroke(); } }
  });
  const smokeTex = cvs(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 2, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(235,235,235,0.55)'); r.addColorStop(0.5, 'rgba(210,210,210,0.22)'); r.addColorStop(1, 'rgba(200,200,200,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  const sponge = cvs(32, 32, (g, w, h) => { g.fillStyle = '#f2d23a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 120; i++) { g.fillStyle = 'rgba(150,110,10,0.35)'; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, Math.random() * 1.4, 0, 7); g.fill(); } });
  M = {
    red: S({ color: 0xb21d1a, roughness: 0.45, metalness: 0.3 }), black: S({ color: 0x18181a, roughness: 0.6 }), steel: S({ color: 0xb8bcc2, roughness: 0.3, metalness: 0.85 }),
    rubber: S({ color: 0x141414, roughness: 0.9 }), grey: S({ color: 0x6d7176, roughness: 0.55, metalness: 0.4 }), bagCloth: S({ color: 0x2c3a2c, roughness: 0.95 }),
    hose: S({ color: 0x2f8a3a, roughness: 0.5 }), brass: S({ color: 0xc8a046, roughness: 0.35, metalness: 0.8 }), nozzle: S({ color: 0xe5c51a, roughness: 0.5 }),
    leash: new THREE.LineBasicMaterial({ color: 0x8a1c1c }), bud: S({ color: 0xf4f4f2, roughness: 0.3 }),
    frameB: S({ color: 0x2a62c8, roughness: 0.35, metalness: 0.5 }), frameP: S({ color: 0xd8478a, roughness: 0.35, metalness: 0.5 }), tire: S({ color: 0x1a1a1a, roughness: 0.85 }), spoke: S({ color: 0xd8dadc, roughness: 0.25, metalness: 0.9 }), seat: S({ color: 0x1c1c1e, roughness: 0.7 }),
    ball: S({ map: ballTex, roughness: 0.6 }), chalk: new THREE.MeshStandardMaterial({ map: chalk, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    stone: S({ color: 0x8a8378, roughness: 0.95, flatShading: true }),
    bucket: S({ color: 0x2b78c2, roughness: 0.4 }), water: S({ color: 0xd8e6ee, roughness: 0.15, metalness: 0.1 }), sponge: S({ map: sponge, roughness: 0.95 }), scrub: S({ color: 0x2f7a3a, roughness: 1 }),
    kettle: S({ color: 0x151515, roughness: 0.35, metalness: 0.4 }), coal: S({ color: 0x2a1208, emissive: 0xff5a10, emissiveIntensity: 1.4, roughness: 1 }), patty: S({ color: 0x5a3018, roughness: 0.85 }),
    smoke: new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0.5 }),
    wood: S({ color: 0x9a6b42, roughness: 0.8 }), woodW: S({ color: 0xece6da, roughness: 0.7 }), plank: S({ color: 0x8a6a48, roughness: 0.9 }),
    binG: S({ color: 0x2e5a34, roughness: 0.6 }), binY: S({ color: 0x6b6f72, roughness: 0.6 }),
    box: S({ map: cardboard, roughness: 0.9 }), cup: S({ color: 0xf1efe9, roughness: 0.35 }), coffee: S({ color: 0x2b1608, roughness: 0.15 }),
    news: null, sole: S({ color: 0xf2f0ea, roughness: 0.7 }), lace: S({ color: 0xffffff, roughness: 0.8 }),
    uni: S({ color: 0x5a3e22, roughness: 0.85 }), drop: new THREE.PointsMaterial({ color: 0xd8efff, size: 0.05, transparent: true, opacity: 0.9, depthWrite: false }),
    clip: new THREE.PointsMaterial({ color: 0x5fa03a, size: 0.03, transparent: true, opacity: 0.9, depthWrite: false }),
  };
  return M;
}
const shoeCols = [0x2a3a6a, 0x8a1c1c, 0x222222, 0xe8e4dc, 0x3a6a4a, 0xb08a50, 0x6a4a8a];
const G = {};
const geo = (k, f) => G[k] ||= f();
function mesh(g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, par = null) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = !C.mobile; if (par) par.add(o); return o; }
function tube(par, a, b, r, m) {   // a cylinder from point a to point b (local)
  const d = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length();
  const o = mesh(geo('cyl8', () => new THREE.CylinderGeometry(1, 1, 1, 8)), m, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 0, 0, 0, par);
  o.scale.set(r, L, r); o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); return o;
}
// the push mower: red deck on four wheels, black engine with its pull cord, the bag behind, the handle up to a bar
function mowerMesh() {
  const K2 = mats(), g = new THREE.Group();
  const deck = mesh(geo('mdeck', () => new THREE.CylinderGeometry(0.27, 0.29, 0.13, 20)), K2.red, 0, 0.17, 0, 0, 0, 0, g); deck.scale.set(1, 1, 1.1);
  mesh(geo('mskirt', () => new THREE.CylinderGeometry(0.295, 0.3, 0.05, 20)), K2.black, 0, 0.1, 0, 0, 0, 0, g).scale.set(1, 1, 1.1);
  mesh(geo('meng', () => new THREE.CylinderGeometry(0.12, 0.13, 0.17, 14)), K2.black, 0, 0.3, 0.02, 0, 0, 0, g);
  mesh(geo('mcap', () => new THREE.SphereGeometry(0.11, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2)), K2.grey, 0, 0.38, 0.02, 0, 0, 0, g);
  mesh(geo('mtank', () => new THREE.BoxGeometry(0.1, 0.06, 0.08)), K2.red, 0.08, 0.38, -0.04, 0, 0, 0, g);
  const wheelG = geo('mwheel', () => new THREE.CylinderGeometry(0.085, 0.085, 0.05, 14).rotateZ(Math.PI / 2)), hubG = geo('mhub', () => new THREE.CylinderGeometry(0.04, 0.04, 0.055, 10).rotateZ(Math.PI / 2));
  g.userData.wheels = [];
  for (const [x, z] of [[-0.28, 0.24], [0.28, 0.24], [-0.28, -0.26], [0.28, -0.26]]) { const w = mesh(wheelG, K2.rubber, x, 0.085, z, 0, 0, 0, g); mesh(hubG, K2.steel, 0, 0, 0, 0, 0, 0, w); g.userData.wheels.push(w); }
  // the grass bag hangs off the back under the handle
  const bag = mesh(geo('mbag', () => new THREE.BoxGeometry(0.36, 0.22, 0.34)), K2.bagCloth, 0, 0.27, -0.45, -0.15, 0, 0, g); void bag;
  // the handle: two bars up and back to the crossbar the hands hold, at about hip height
  for (const sd of [-1, 1]) tube(g, [sd * 0.2, 0.2, -0.24], [sd * 0.22, 0.92, -0.86], 0.013, K2.steel);
  tube(g, [-0.24, 0.93, -0.87], [0.24, 0.93, -0.87], 0.016, K2.black);
  tube(g, [-0.18, 0.9, -0.85], [0.18, 0.9, -0.8], 0.006, K2.steel);   // the safety bail
  g.userData.grip = [V(0.17, 0.93, -0.87), V(-0.17, 0.93, -0.87)];   // right hand, left hand (local)
  return g;
}
// a garden hose's nozzle (a pistol grip with the brass end)
function nozzleMesh() {
  const K2 = mats(), g = new THREE.Group();
  mesh(geo('nzb', () => new THREE.CylinderGeometry(0.018, 0.02, 0.13, 10)), K2.nozzle, 0, 0, 0.03, Math.PI / 2, 0, 0, g);
  mesh(geo('nzt', () => new THREE.CylinderGeometry(0.012, 0.016, 0.04, 10)), K2.brass, 0, 0, 0.11, Math.PI / 2, 0, 0, g);
  mesh(geo('nzh', () => new THREE.BoxGeometry(0.022, 0.09, 0.03)), K2.nozzle, 0, -0.05, -0.01, 0.25, 0, 0, g);
  return g;
}
function sprayPoints(n = 40) {
  const geo2 = new THREE.BufferGeometry(); const p = new Float32Array(n * 3); geo2.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const o = new THREE.Points(geo2, mats().drop); o.frustumCulled = false; o.userData.v = new Float32Array(n * 3); o.userData.age = new Float32Array(n).fill(9); o.userData.i = 0; return o;
}
function stepParticles(o, dt, emit, origin, vel, spread, g = 9.8, life = 0.7) {
  const p = o.geometry.attributes.position.array, v = o.userData.v, age = o.userData.age, n = age.length;
  for (let k = 0; k < emit; k++) { const i = o.userData.i = (o.userData.i + 1) % n; age[i] = 0; p[i * 3] = origin.x; p[i * 3 + 1] = origin.y; p[i * 3 + 2] = origin.z; v[i * 3] = vel.x + rnd(-spread, spread); v[i * 3 + 1] = vel.y + rnd(-spread, spread); v[i * 3 + 2] = vel.z + rnd(-spread, spread); }
  for (let i = 0; i < n; i++) {
    if (age[i] > life) { p[i * 3 + 1] = -50; continue; }
    age[i] += dt; v[i * 3 + 1] -= g * dt; p[i * 3] += v[i * 3] * dt; p[i * 3 + 1] += v[i * 3 + 1] * dt; p[i * 3 + 2] += v[i * 3 + 2] * dt;
    if (p[i * 3 + 1] < 0.02) { p[i * 3 + 1] = 0.02; v[i * 3] *= 0.3; v[i * 3 + 2] *= 0.3; v[i * 3 + 1] = 0; age[i] = Math.max(age[i], life - 0.08); }
  }
  o.geometry.attributes.position.needsUpdate = true;
}
// a kid's bike: 20-inch wheels, a coloured frame, saddle, bars with grips, a crank and pedals that turn
function bikeMesh(pink) {
  const K2 = mats(), g = new THREE.Group(), fm = pink ? K2.frameP : K2.frameB, R0 = 0.25;
  const tireG = geo('btire', () => new THREE.TorusGeometry(R0, 0.028, 8, 28).rotateY(Math.PI / 2));
  g.userData.wheels = [];
  for (const z of [0.42, -0.42]) {
    const w = new THREE.Group(); w.position.set(0, R0 + 0.028, z); g.add(w); g.userData.wheels.push(w);
    mesh(tireG, K2.tire, 0, 0, 0, 0, 0, 0, w);
    mesh(geo('brim', () => new THREE.TorusGeometry(R0 - 0.03, 0.008, 5, 28).rotateY(Math.PI / 2)), K2.spoke, 0, 0, 0, 0, 0, 0, w);
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI; const s = mesh(geo('bsp', () => new THREE.CylinderGeometry(0.0025, 0.0025, (R0 - 0.03) * 2, 4)), K2.spoke, 0, 0, 0, a, 0, 0, w); void s; }
    mesh(geo('bhub', () => new THREE.CylinderGeometry(0.02, 0.02, 0.07, 8).rotateZ(Math.PI / 2)), K2.spoke, 0, 0, 0, 0, 0, 0, w);
  }
  const y0 = R0 + 0.028, bb = [0, 0.24, 0.02], seatP = [0, 0.56, -0.16], head = [0, 0.6, 0.3];
  tube(g, bb, seatP, 0.017, fm); tube(g, bb, head, 0.019, fm); tube(g, [0, 0.52, -0.13], head, 0.016, fm);   // seat tube, down tube, top tube
  tube(g, [0, y0, -0.42], bb, 0.011, fm); tube(g, [0, y0, -0.42], [0, 0.5, -0.12], 0.011, fm);   // the back stays
  tube(g, head, [0, y0, 0.42], 0.014, fm); tube(g, head, [0, 0.7, 0.28], 0.016, K2.spoke);   // the fork, the stem
  tube(g, [-0.22, 0.7, 0.26], [0.22, 0.7, 0.26], 0.012, K2.spoke);
  for (const sd of [-1, 1]) mesh(geo('bgrip', () => new THREE.CylinderGeometry(0.017, 0.017, 0.09, 8).rotateZ(Math.PI / 2)), K2.rubber, sd * 0.2, 0.7, 0.26, 0, 0, 0, g);
  const seat = mesh(geo('bseat', () => new THREE.BoxGeometry(0.1, 0.035, 0.2)), K2.seat, 0, 0.59, -0.17, 0, 0, 0, g); seat.scale.set(1, 1, 1);
  const crank = new THREE.Group(); crank.position.set(0, 0.24, 0.02); g.add(crank); g.userData.crank = crank;
  mesh(geo('bring', () => new THREE.CylinderGeometry(0.07, 0.07, 0.01, 18).rotateZ(Math.PI / 2)), K2.spoke, 0.04, 0, 0, 0, 0, 0, crank);
  for (const sd of [-1, 1]) { const arm = mesh(geo('barm', () => new THREE.BoxGeometry(0.012, 0.13, 0.02).translate(0, -0.06, 0)), K2.steel, sd * 0.06, 0, 0, sd > 0 ? 0 : Math.PI, 0, 0, crank); mesh(geo('bped', () => new THREE.BoxGeometry(0.08, 0.015, 0.05)), K2.rubber, sd * 0.04, -0.12, 0, 0, 0, 0, arm); }
  g.userData.grip = [V(0.2, 0.7, 0.26), V(-0.2, 0.7, 0.26)]; g.userData.seat = V(0, 0.62, -0.17);
  return g;
}
function ballMesh() { return mesh(geo('ball', () => new THREE.SphereGeometry(0.037, 14, 10)), mats().ball); }
function hopMesh() { const o = mesh(geo('hop', () => new THREE.PlaneGeometry(0.95, 3.6).rotateX(-Math.PI / 2)), mats().chalk); o.castShadow = false; o.receiveShadow = true; o.renderOrder = 2; return o; }
function stoneMesh() { return mesh(geo('stone', () => new THREE.DodecahedronGeometry(0.03, 0).scale(1, 0.45, 1)), mats().stone); }
function bucketMesh() {
  const K2 = mats(), g = new THREE.Group();
  const b = mesh(geo('bk', () => new THREE.CylinderGeometry(0.15, 0.12, 0.3, 18, 1, true)), K2.bucket, 0, 0.15, 0, 0, 0, 0, g); b.material.side = THREE.DoubleSide;
  mesh(geo('bkb', () => new THREE.CircleGeometry(0.12, 18).rotateX(-Math.PI / 2)), K2.bucket, 0, 0.005, 0, 0, 0, 0, g);
  mesh(geo('bkw', () => new THREE.CircleGeometry(0.143, 18).rotateX(-Math.PI / 2)), K2.water, 0, 0.24, 0, 0, 0, 0, g);   // soapy water, white with foam
  mesh(geo('bkh', () => new THREE.TorusGeometry(0.15, 0.005, 5, 18, Math.PI)), K2.steel, 0, 0.3, 0, 0, 0, 0, g).rotation.set(0, Math.PI / 2, 0.3);
  return g;
}
function spongeMesh() { const K2 = mats(), g = new THREE.Group(); mesh(geo('sp', () => new THREE.BoxGeometry(0.1, 0.04, 0.065)), K2.sponge, 0, 0, 0, 0, 0, 0, g); mesh(geo('spb', () => new THREE.BoxGeometry(0.1, 0.012, 0.065)), K2.scrub, 0, -0.026, 0, 0, 0, 0, g); return g; }
// a kettle grill on three legs: coals glowing in the bowl, the grate, four patties, the lid hooked on the side
function grillMesh() {
  const K2 = mats(), g = new THREE.Group();
  mesh(geo('gbowl', () => new THREE.SphereGeometry(0.29, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), K2.kettle, 0, 0.72, 0, 0, 0, 0, g).material.side = THREE.DoubleSide;
  mesh(geo('gcoal', () => new THREE.CircleGeometry(0.22, 16).rotateX(-Math.PI / 2)), K2.coal, 0, 0.58, 0, 0, 0, 0, g);
  const gr = mesh(geo('ggrate', () => new THREE.TorusGeometry(0.28, 0.005, 4, 24).rotateX(Math.PI / 2)), K2.steel, 0, 0.71, 0, 0, 0, 0, g); void gr;
  for (let k = -3; k <= 3; k++) tube(g, [k * 0.075, 0.71, -Math.sqrt(0.078 - (k * 0.075) ** 2)], [k * 0.075, 0.71, Math.sqrt(0.078 - (k * 0.075) ** 2)], 0.003, K2.steel);
  g.userData.patties = [];
  for (const [x, z] of [[-0.1, -0.08], [0.1, -0.06], [-0.08, 0.11], [0.12, 0.1]]) g.userData.patties.push(mesh(geo('gpat', () => new THREE.CylinderGeometry(0.055, 0.055, 0.018, 12)), K2.patty, x, 0.725, z, 0, 0, 0, g));
  for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; tube(g, [Math.sin(a) * 0.2, 0.58, Math.cos(a) * 0.2], [Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3], 0.012, K2.steel); }
  const lid = mesh(geo('glid', () => new THREE.SphereGeometry(0.29, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2)), K2.kettle, 0.33, 0.5, 0, 0, 0, -1.5, g); lid.material.side = THREE.DoubleSide;
  mesh(geo('ghnd', () => new THREE.BoxGeometry(0.1, 0.02, 0.025)), K2.wood, 0.62, 0.5, 0, 0, 0, -1.5, g);
  return g;
}
// a wooden porch chair (slatted seat and back, flat arms)
function chairMesh() {
  const K2 = mats(), g = new THREE.Group(), m = K2.woodW;
  for (let k = 0; k < 4; k++) mesh(geo('cslat', () => new THREE.BoxGeometry(0.52, 0.025, 0.1)), m, 0, 0.44, -0.18 + k * 0.12, 0, 0, 0, g);
  for (let k = 0; k < 4; k++) mesh(geo('cback', () => new THREE.BoxGeometry(0.1, 0.62, 0.025)), m, -0.21 + k * 0.14, 0.76, -0.28, -0.18, 0, 0, g);
  mesh(geo('cbar', () => new THREE.BoxGeometry(0.56, 0.05, 0.03)), m, 0, 1.02, -0.33, -0.18, 0, 0, g);
  for (const sd of [-1, 1]) { mesh(geo('carm', () => new THREE.BoxGeometry(0.09, 0.025, 0.56)), m, sd * 0.3, 0.64, -0.02, 0, 0, 0, g); for (const z of [-0.24, 0.22]) mesh(geo('cleg', () => new THREE.BoxGeometry(0.05, 0.64, 0.05)), m, sd * 0.3, 0.32, z, 0, 0, 0, g); }
  return g;
}
function mugMesh() { const K2 = mats(), g = new THREE.Group(); const c = mesh(geo('mug', () => new THREE.CylinderGeometry(0.04, 0.035, 0.1, 14, 1, true)), K2.cup, 0, 0, 0, 0, 0, 0, g); c.material.side = THREE.DoubleSide; mesh(geo('mugb', () => new THREE.CircleGeometry(0.035, 14).rotateX(Math.PI / 2)), K2.cup, 0, -0.05, 0, 0, 0, 0, g); mesh(geo('mugc', () => new THREE.CircleGeometry(0.037, 14).rotateX(-Math.PI / 2)), K2.coffee, 0, 0.035, 0, 0, 0, 0, g); mesh(geo('mugh', () => new THREE.TorusGeometry(0.025, 0.007, 6, 12, Math.PI)), K2.cup, 0.04, 0, 0, 0, 0, -Math.PI / 2, g); return g; }
function newsMat() {
  const K2 = mats(); if (K2.news) return K2.news;
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 160; const g = cv.getContext('2d');
  g.fillStyle = '#e6e2d8'; g.fillRect(0, 0, 256, 160); g.fillStyle = '#1d1d1d';
  for (const o of [0, 128]) {
    g.font = 'bold 14px Georgia, serif'; g.textAlign = 'center'; g.fillText(o ? 'SPORTS' : 'The Hollow Gazette', o + 64, 18); g.fillRect(o + 6, 23, 116, 2);
    g.font = 'bold 11px Georgia, serif'; g.fillText(o ? 'HAWKS WIN 21-14' : 'COUNCIL OKs NEW PARK', o + 64, 38);
    g.fillStyle = '#8a8a86'; g.fillRect(o + 8, 46, 50, 34); g.fillStyle = '#1d1d1d';
    for (let y = 48; y < 152; y += 5) { g.fillStyle = `rgba(30,30,30,${0.35 + Math.random() * 0.25})`; g.fillRect(o + (y < 82 ? 64 : 8), y, y < 82 ? 56 : 112 - (Math.random() < 0.2 ? 30 : 0), 2); }
  }
  g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(126, 0, 4, 160);   // the fold
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (K2.news = new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, side: THREE.DoubleSide }));
}
function paperOpen() {   // the paper held open: two pages, a little V at the fold
  const g = new THREE.Group(), m = newsMat();
  const L = new THREE.PlaneGeometry(0.29, 0.36); const uv = L.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.5);
  const Rg = L.clone(); const uv2 = Rg.attributes.uv; for (let i = 0; i < uv2.count; i++) uv2.setX(i, 0.5 + uv.getX(i));
  const l = mesh(L, m, -0.14, 0, 0.02, 0, 0.18, 0, g), r = mesh(Rg, m, 0.14, 0, 0.02, 0, -0.18, 0, g); void l; void r;
  return g;
}
function paperRolled() { const g = new THREE.Group(); mesh(geo('prol', () => new THREE.CylinderGeometry(0.03, 0.03, 0.3, 10)), newsMat(), 0, 0, 0, 0, 0, Math.PI / 2, g); mesh(geo('pband', () => new THREE.TorusGeometry(0.031, 0.003, 4, 12).rotateY(Math.PI / 2)), mats().red, 0, 0, 0, 0, 0, 0, g); return g; }
function binMesh(col) {   // a wheelie bin: body, lid, the two wheels and the axle at the back bottom, the handle at the back top
  const K2 = mats(), g = new THREE.Group(), m = col ? K2.binG : K2.binY;
  mesh(geo('wbody', () => new THREE.BoxGeometry(0.56, 0.95, 0.66).translate(0, 0.52, 0)), m, 0, 0, 0, 0, 0, 0, g);
  mesh(geo('wlid', () => new THREE.BoxGeometry(0.6, 0.04, 0.72)), m, 0, 1.01, 0.02, 0, 0, 0, g);
  tube(g, [-0.26, 1.0, -0.36], [0.26, 1.0, -0.36], 0.018, m);
  for (const sd of [-1, 1]) mesh(geo('wwh', () => new THREE.CylinderGeometry(0.1, 0.1, 0.05, 14).rotateZ(Math.PI / 2)), K2.rubber, sd * 0.3, 0.1, -0.3, 0, 0, 0, g);
  g.userData.grip = [V(0.15, 1.0, -0.36), V(-0.15, 1.0, -0.36)];
  return g;
}
function boxMesh(s = 1) { const o = mesh(geo('pkg', () => new THREE.BoxGeometry(0.42, 0.3, 0.32)), mats().box); o.scale.setScalar(s); return o; }
function hammerMesh() { const K2 = mats(), g = new THREE.Group(); mesh(geo('hmh', () => new THREE.CylinderGeometry(0.013, 0.015, 0.3, 8)), K2.wood, 0, 0.1, 0, 0, 0, 0, g); mesh(geo('hmhd', () => new THREE.BoxGeometry(0.11, 0.03, 0.03)), K2.steel, 0.02, 0.25, 0, 0, 0, 0, g); return g; }
function plankMesh() { return mesh(geo('plank', () => new THREE.BoxGeometry(1.45, 0.14, 0.025)), mats().plank); }
// a pair of sneakers, side by side (the wardrobe's own shoe if it has one)
function shoePair(col) {
  const K2 = mats(), g = new THREE.Group(), up = new THREE.MeshStandardMaterial({ color: col, roughness: 0.75 });
  for (const sd of [-1, 1]) {
    const s = new THREE.Group(); s.position.set(sd * 0.075, 0, 0); s.rotation.y = sd * 0.08; g.add(s);
    mesh(geo('ssole', () => new THREE.BoxGeometry(0.09, 0.025, 0.27).translate(0, 0.0125, 0)), K2.sole, 0, 0, 0, 0, 0, 0, s);
    mesh(geo('supper', () => new THREE.SphereGeometry(0.05, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.9, 1.1, 2.6)), up, 0, 0.022, 0.0, 0, 0, 0, s);
    mesh(geo('sheel', () => new THREE.BoxGeometry(0.085, 0.07, 0.05)), up, 0, 0.055, -0.1, 0, 0, 0, s);
    mesh(geo('slace', () => new THREE.BoxGeometry(0.03, 0.006, 0.08)), K2.lace, 0, 0.074, 0.025, 0.2, 0, 0, s);
  }
  return g;
}
function earbud() { return mesh(geo('bud', () => new THREE.CapsuleGeometry(0.007, 0.012, 3, 6)), mats().bud); }

// hold something in a hand bone (undo the bone's own scale), or attach at its current world placement
const sclV = V();
function inHand(u, o, hand, off, rot) {
  const hb = u.s.B[hand]; if (!hb) return o;
  hb.updateWorldMatrix(true, false); hb.getWorldScale(sclV);
  hb.add(o); o.scale.set(1 / sclV.x, 1 / sclV.y, 1 / sclV.z); o.position.set(off[0] / sclV.x, off[1] / sclV.y, off[2] / sclV.z); o.rotation.set(...rot);
  return o;
}
function drop(o) { if (o && o.parent) o.parent.remove(o); }
function toScene(o) { if (!o || !o.parent) return; const p = V(), q = new THREE.Quaternion(); o.getWorldPosition(p); o.getWorldQuaternion(q); o.parent.remove(o); A.X.scene.add(o); o.position.copy(p); o.quaternion.copy(q); o.scale.setScalar(1); }

// ---------------------------------------------------------------- sound: loops that follow the thing making them
const BUF = new Map();
function buf(name) {
  const r = A.X.SND.raw && A.X.SND.raw(); if (!r) return null;
  if (!BUF.has(name)) BUF.set(name, fetch('sounds/' + name + '.mp3').then(x => x.ok ? x.arrayBuffer() : null).then(b => b && new Promise((res, rej) => r.ctx.decodeAudioData(b, res, rej))).catch(() => null));
  return BUF.get(name);
}
function loopSnd(name, gain = 0.5, ref = 3, rate = 1) {
  const h = { on: true, src: null, pn: null, g: null, want: gain, pos: V(), set(x, y, z) { this.pos.set(x, y, z); if (this.pn) { const t = this.pn.context.currentTime; if (this.pn.positionX) { this.pn.positionX.setTargetAtTime(x, t, 0.05); this.pn.positionY.setTargetAtTime(y, t, 0.05); this.pn.positionZ.setTargetAtTime(z, t, 0.05); } else this.pn.setPosition(x, y, z); } },
    level(v) { this.want = v; if (this.g) this.g.gain.setTargetAtTime(v, this.g.context.currentTime, 0.15); },
    stop(f = 0.3) { this.on = false; if (this.src) { try { const t = this.g.context.currentTime; this.g.gain.setTargetAtTime(0, t, f / 3); this.src.stop(t + f + 0.1); } catch { } } } };
  const p = buf(name); if (!p) return h;
  p.then(b => {
    if (!b || !h.on) return; const r = A.X.SND.raw(); if (!r) return;
    const ctx = r.ctx, s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(h.want, ctx.currentTime, 0.2);
    const pn = ctx.createPanner(); pn.panningModel = 'equalpower'; pn.distanceModel = 'inverse'; pn.refDistance = ref; pn.rolloffFactor = 1.2; pn.maxDistance = 200;
    if (pn.positionX) { pn.positionX.value = h.pos.x; pn.positionY.value = h.pos.y; pn.positionZ.value = h.pos.z; } else pn.setPosition(h.pos.x, h.pos.y, h.pos.z);
    s.connect(g); g.connect(pn); pn.connect(r.out); s.start(ctx.currentTime + 0.01 + Math.random() * 0.2);
    h.src = s; h.g = g; h.pn = pn;
  });
  return h;
}
function oneShot(name, pos, { n = 0, gain = 0.6, ref = 2.5, rate = 1, delay = 0 } = {}) {
  const cam = A.X.camera; if (pos && cam && cam.position.distanceTo(pos) > 45) return;
  const file = n ? `${name}_${Math.floor(Math.random() * n)}` : name, p = buf(file); if (!p) return;
  p.then(b => {
    if (!b) return; const r = A.X.SND.raw(); if (!r) return;
    const ctx = r.ctx, s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
    const g = ctx.createGain(); g.gain.value = gain; let node = g;
    if (pos) { const pn = ctx.createPanner(); pn.panningModel = 'equalpower'; pn.distanceModel = 'inverse'; pn.refDistance = ref; pn.rolloffFactor = 1.1; if (pn.positionX) { pn.positionX.value = pos.x; pn.positionY.value = pos.y; pn.positionZ.value = pos.z; } else pn.setPosition(pos.x, pos.y, pos.z); g.connect(pn); node = pn; }
    s.connect(g); node.connect(r.out); s.start(ctx.currentTime + 0.01 + delay);
  });
}
// a loop that only plays while you're near enough to hear it (and stops when its owner's done)
function loopNear(o, key, name, pos, on, { gain = 0.5, ref = 3, rate = 1, near = 42 } = {}) {
  const cam = A.X.camera, d = cam ? cam.position.distanceTo(pos) : 0, want = on && d < near && !A.X.SND.paused;
  let h = o[key];
  if (want && !h) h = o[key] = loopSnd(name, gain, ref, rate);
  if (!want && h) { h.stop(); o[key] = null; return; }
  if (h) h.set(pos.x, pos.y, pos.z);
}

// ---------------------------------------------------------------- sites: things put down in the world (props + colliders)
// t: 'grill' 'chair' 'hop' 'bucket' 'pkg' 'shoes' 'board' 'paper' 'bin'
const SITE_T = ['grill', 'chair', 'hop', 'bucket', 'pkg', 'shoes', 'board', 'paper', 'bin'];
function buildSite(s) {
  let o = null, box = null;
  const w = W();
  if (s.t === 'grill') { o = grillMesh(); box = [0.33, 0.33, 0.95]; }
  else if (s.t === 'chair') { o = chairMesh(); box = [0.3, 0.3, 0.7]; }
  else if (s.t === 'hop') { o = hopMesh(); const st = stoneMesh(); st.position.set(0.04, 0.012, -0.95 + (s.a || 0) * 0.45); o.add(st); }
  else if (s.t === 'bucket') { o = bucketMesh(); box = [0.16, 0.16, 0.32]; }
  else if (s.t === 'pkg') { o = boxMesh(s.a || 1); o.position.y = 0.15 * (s.a || 1); box = [0.2, 0.17, 0.3]; }
  else if (s.t === 'shoes') o = shoePair(shoeCols[(s.a || 0) % shoeCols.length]);
  else if (s.t === 'board') { o = new THREE.Group(); for (let k = 0; k < (s.a || 3); k++) { const p = plankMesh(); p.position.set(0, 0.95 + k * 0.42, 0); p.rotation.z = (k % 2 ? 0.12 : -0.1); o.add(p); } }
  else if (s.t === 'paper') { o = paperRolled(); o.position.y = 0.03; }
  else if (s.t === 'bin') { o = binMesh(s.a !== 1); box = [0.3, 0.36, 1.05]; }
  if (!o) return s;
  const g = new THREE.Group(); g.add(o); g.position.set(s.x, (s.y ?? gY(s.x, s.z)) + (s.t === 'hop' ? 0.004 : 0), s.z); g.rotation.y = s.yaw || 0;
  A.X.scene.add(g); s.mesh = g;
  if (box && w && w.solid && w.moveBox) { const b = w.solid(s.x, s.z, box[0], box[1], s.yaw || 0, (s.y || 0) + box[2], 'wood', s.y || 0); w.moveBox(b, s.x, s.z, s.yaw || 0); s.box = b; }
  return s;
}
function addSite(t, x, z, yaw = 0, extra = {}) { const s = buildSite({ id: ++R.siteN, t, x, z, yaw, ...extra }); R.sites.push(s); return s; }
function killSite(s) {
  if (!s) return; drop(s.mesh); s.mesh = null;
  const w = W(); if (s.box && w && w.moveBox) { s.box.y0 = -60; s.box.y1 = -59.5; w.moveBox(s.box, s.box.x, s.box.z, s.box.yaw); s.box = null; }
  const k = R.sites.indexOf(s); if (k >= 0) R.sites.splice(k, 1);
}
function clearSites() { for (const s of R.sites.slice()) killSite(s); R.sites.length = 0; for (const s of R.clientSites.values()) killSite2(s); R.clientSites.clear(); }
function killSite2(s) { drop(s.mesh); s.mesh = null; }

// ---------------------------------------------------------------- the bone helpers (the same conventions as people.js)
const UP = V(0, 1, 0), bF = V(), bL = V(), q1 = V(), q2 = V(), q3 = V(), q4 = V(), q5 = V(), q6 = V();
function frame(S) { bF.set(Math.sin(S.yaw), 0, Math.cos(S.yaw)); bL.set(Math.cos(S.yaw), 0, -Math.sin(S.yaw)); }
function reach(S, side, p, f, s, curl, w) { if (w < 0.01) return; f.normalize(); s.addScaledVector(f, -s.dot(f)); if (s.lengthSq() < 1e-6) s.set(0, 1, 0); s.normalize(); S.reach(side, { p, f, s, curl, blend: true }, w); }
function bend(S, a0, a1, a2) { const B = S.B; if (a0) addTurn(B.Spine, bL, a0); if (a1) addTurn(B.Spine1, bL, a1); if (a2) addTurn(B.Spine2, bL, a2); }
const bp = (S, n, o) => S.B[n].getWorldPosition(o);
// two-bone leg IK: the foot to p (world), knee out to the front
const la = V(), lb = V(), lc = V(), ld = V(), le = V();
function legTo(S, side, p, w, knee = bF) {
  const P = side > 0 ? 'Right' : 'Left', B = S.B, th = B[P + 'UpLeg'], kn = B[P + 'Leg'], ft = B[P + 'Foot']; if (!th || !kn || !ft) return;
  th.getWorldPosition(la); kn.getWorldPosition(lb); ft.getWorldPosition(lc);
  const l1 = la.distanceTo(lb), l2 = lb.distanceTo(lc);
  ld.copy(p).sub(la); let d = ld.length(); if (d < 1e-4) return; ld.divideScalar(d); d = clamp(d, Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.999);
  const cA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sA = Math.sqrt(1 - cA * cA);
  le.copy(knee).addScaledVector(ld, -knee.dot(ld)); if (le.lengthSq() < 1e-6) le.copy(bF); le.normalize();
  const kp = q6.copy(la).addScaledVector(ld, l1 * cA).addScaledVector(le, l1 * sA);
  aimBone(th, kn, lb.copy(kp).sub(la), w, true);
  kn.getWorldPosition(lb); aimBone(kn, ft, lc.copy(p).sub(lb), w, true);
}
function hipsTo(S, p, w) { const Hp = S.B.Hips; if (!Hp) return; Hp.getWorldPosition(q1); q1.lerp(p, w); Hp.parent.worldToLocal(q1); Hp.position.copy(q1); }

// ---------------------------------------------------------------- choosing the morning's routines (host / single player)
const LINES_BY = {
  mow: ['Last mow of the year, I swear.', 'Gotta get this done before the game.', 'Grass grows faster than my kids.'],
  hose: ['Hasn\'t rained in a week. Poor things.', 'The roses are finally coming back.', 'Mind your feet — it\'s wet here.'],
  dog: ['He pulls like a train. Easy, buddy!', 'Say hi! He loves everybody.', 'Two laps of the block or he eats the sofa.'],
  jog: ['Can\'t stop — personal best!', 'Morning! Five miles to go.', 'Whew. Nice day for it.'],
  kid: ['Watch this!', 'Wanna play?', 'My mom says I can stay out till lunch.', 'I\'m not allowed past the corner.'],
  chat: ['Did you see the Hendersons\' new fence?', 'Raj is doing two-dollar burgers today, apparently.', 'Lovely morning, isn\'t it?'],
  groc: ['Two more bags. I always buy too much.', 'Ice cream\'s melting, can\'t stop!', 'Morning! Hands full, sorry.'],
  wash: ['First sunny Saturday in weeks.', 'Missed a spot? Don\'t tell me.', 'Mind the bucket.'],
  bbq: ['Burgers in ten! You hungry?', 'Got my own grill. Don\'t need Raj\'s.', 'Secret\'s in the charcoal.'],
  porch: ['Just enjoying the quiet.', 'Best part of the weekend, right here.', 'Morning! Pull up a step.'],
  paper: ['Says here they\'re finally fixing the park.', 'Hawks won. About time.', 'Morning. Nothing in the news, as usual.'],
  deliv: ['Package for number twelve... no, fourteen.', 'Got a lot of drops today.', 'Sign here? Nah, I\'ll just leave it.'],
  trash: ['Collection\'s Monday, but I\'ll forget.', 'This thing weighs a ton.'],
};
const KID_SCALE = 0.66;
function budget() { const T = tier(); return T >= 2 ? 5 : T === 1 ? 8 : 17; }
// the morning's list: what to do, how many people it takes, what kind of house it needs
const PLAN_ALL = [['mow', 1], ['dog', 1], ['catch', 2], ['bbq', 1], ['trash', 1], ['bike', 1], ['wash', 1], ['groc', 1], ['hose', 1], ['paper', 1], ['hop', 1], ['jog', 1], ['deliv', 1], ['chat', 2], ['porch', 1]];   // (trash: the bin out, then a coffee on the porch)
const PLAN_PHONE = [['mow', 1], ['catch', 2], ['dog', 1], ['porch', 1]];
export function calm() {
  if (!A) return;
  try {
    endAll(true); clearSites(); R.list.length = 0; R.world = W(); R.iceT = (C.t || 0) + rnd(50, 110); stopIce(); R.wavers.clear();
    const w = W(); if (!w || w.mapId !== 'maple' || !w.houses) return;
    try { if (/[?&]noroutines=1/.test(location.search)) return; } catch { }   // (a test hook: the town without them)
    const PPL = A.PPL, G0 = A.X.G, home = G0.home, ben = A.benHouse ? A.benHouse() : null;
    const anchor = home ? [home.x, home.z] : [0, 0];
    const free = PPL.list.filter(u => u.active && u.alive && u.role === 'walker' && !u.extra);
    let n = Math.min(budget(), Math.max(0, free.length - 2));   // (two plain walkers stay: the TV crew is recast from them)
    const houses = w.houses.filter(h => !h.store && h.front && h !== home && h !== ben).sort((a, b) => Math.hypot(a.x - anchor[0], a.z - anchor[1]) - Math.hypot(b.x - anchor[0], b.z - anchor[1]));
    const used = new Set(), carOf = h => { const [dx, dz] = HL(h, 8.6, 4); return w.cars.find(c => !c.hidden && Math.hypot(c.x - dx, c.z - dz) < 4.2) || null; };
    const busy = h => { const [x, z] = HL(h, 1, 8.5); return PPL.list.some(v => v.active && !v.gone && v.role !== 'walker' && Math.hypot(v.s.pos.x - x, v.s.pos.z - z) < 7.5); };   // (the couple chatting on a lawn, the gardener, Dale)
    const takeHouse = (need) => { for (const h of houses) { if (used.has(h) || busy(h)) continue; if (need && !need(h)) continue; used.add(h); return h; } return null; };
    const takeU = (pred) => { const k = free.findIndex(u => !u.rt && (!pred || pred(u))); if (k < 0) return null; return free.splice(k, 1)[0]; };
    const plan = tier() >= 2 ? PLAN_PHONE : PLAN_ALL;
    for (const [kind, cnt] of plan) {
      if (n < cnt) continue;
      const ok = start(kind, { takeHouse, takeU, carOf, used });
      if (ok) n -= cnt;
    }
  } catch (e) { fail(e); }
}
function newRt(u, k, h, extra = {}) {
  u.rt = { k, h, ph: 'go', t: 0, ...extra }; u.rv = { k: K[k], sc: 1, n: [] }; u.rtP = u.rtP || {}; u.rtHands = false; u.lines = LINES_BY[k === 'catch' || k === 'hop' || k === 'bike' ? 'kid' : k] || null; u.st = 'stand';
  u.sub = { mow: 'mowing the lawn', hose: 'watering the garden', dog: 'out with the dog', jog: 'out for a run', bike: 'riding a bike', catch: 'playing catch', hop: 'playing hopscotch', chat: 'chatting', groc: 'unloading the shopping', wash: 'washing the car', bbq: 'at the grill', porch: 'on the porch', paper: 'reading the paper', deliv: 'delivery driver', trash: 'taking out the trash' }[k] || null;
  u.carryK = null; u.errand = null; u.path = null; u.line = null; R.list.push(u);
  return u.rt;
}
function kidify(u) { u.kid = true; u.rv.sc = KID_SCALE; u.s.root.scale.copy(u.scl).multiplyScalar(KID_SCALE); u.sizeK = (u.scl.x + u.scl.y) / 2 * KID_SCALE; u.paceK = 0; }
function place(u, x, z, yaw) { u.s.place(x, z, yaw); u.s.yaw = u.s.aimYaw = u.s.moveA = yaw; u.s.pivot.rotation.y = yaw; }
function start(kind, T) {
  const w = W();
  if (kind === 'mow') {
    const h = T.takeHouse(h => lawnRows(h).length >= 3); if (!h) return false;
    const u = T.takeU(); if (!u) return false;
    const rows = lawnRows(h), rt = newRt(u, 'mow', h, { rows, ri: 0, dir: 1 });
    place(u, rows[0][0][0], rows[0][0][1], Math.atan2(rows[0][1][0] - rows[0][0][0], rows[0][1][1] - rows[0][0][1])); rt.ph = 'mow'; u.rv.n = [1];
    return true;
  }
  if (kind === 'hose') {
    const h = T.takeHouse(h => walk(...HL(h, 2.4, 8.2))); if (!h) return false;
    const u = T.takeU(); if (!u) return false;
    const [x, z] = HL(h, 2.4, 8.2), [sx, sz] = HL(h, 5.85, 5.25);
    newRt(u, 'hose', h, { ph: 'spray', aims: [HL(h, 4.8, 5.9), HL(h, 1.2, 5.7), HL(h, -1.6, 6.9), HL(h, 3.3, 6.1)], ai: 0, at: [x, z] });
    place(u, x, z, HY(h, Math.PI)); u.rv.n = [1, r2(sx), r2(sz)];
    return true;
  }
  if (kind === 'dog') {
    const u = T.takeU(u => u.body !== 'michelle') || T.takeU(); if (!u) return false;
    const L = A.LINES[(u.i * 3) % A.LINES.length], a = rnd(L[2], L[3]), [x, z] = A.linePos(L, a);
    newRt(u, 'dog', null, { ph: 'walk', breed: u.i % 4, line: L, stopT: rnd(8, 16), dog: { x: x + 1, z, yaw: 0, sp: 0, pose: 0 } });
    place(u, x, z, L[0] === 'x' ? 0 : Math.PI / 2); u.rv.n = [u.i % 4, x + 1, z, 0, 0];
    return true;
  }
  if (kind === 'jog') {
    const u = T.takeU(u => u.pers && u.pers.age < 0.4) || T.takeU(); if (!u) return false;
    const L = A.LINES[(u.i * 5 + 2) % A.LINES.length], [x, z] = A.linePos(L, rnd(L[2], L[3]));
    newRt(u, 'jog', null, { ph: 'run' }); place(u, x, z, 0);
    return true;
  }
  if (kind === 'bike') {
    const h = T.takeHouse(h => bikeLane(h)); if (!h) return false;
    const u = T.takeU(); if (!u) return false;
    const lane = bikeLane(h); newRt(u, 'bike', h, { ph: 'ride', lane, dir: 1, pink: u.body === 'michelle' }); kidify(u);
    place(u, lane[0][0], lane[0][1], Math.atan2(lane[1][0] - lane[0][0], lane[1][1] - lane[0][1])); u.rv.n = [1, u.body === 'michelle' ? 1 : 0];
    return true;
  }
  if (kind === 'catch') {
    const h = T.takeHouse(h => walk(...HL(h, -0.6, 8.7)) && walk(...HL(h, 5.6, 8.7))); if (!h) return false;
    const a = T.takeU(), b = a && T.takeU(); if (!a || !b) { if (a) T.takeU; return false; }
    const pa = HL(h, -0.6, 8.7), pb = HL(h, 5.6, 8.7);
    const ra = newRt(a, 'catch', h, { ph: 'play', mate: b, home: pa, lead: true, ball: { st: 0, holder: a, p: V(), v: V(), t: 0 } }); kidify(a);
    const rb = newRt(b, 'catch', h, { ph: 'play', mate: a, home: pb, lead: false, ball: ra.ball }); kidify(b); void rb;
    place(a, pa[0], pa[1], Math.atan2(pb[0] - pa[0], pb[1] - pa[1])); place(b, pb[0], pb[1], Math.atan2(pa[0] - pb[0], pa[1] - pb[1]));
    ra.ball.t = C.t + rnd(1, 2.5); a.rv.n = [0, 0, 0, 0, 0, 0, 0, 0]; b.rv.n = [];
    return true;
  }
  if (kind === 'hop') {
    const h = T.takeHouse(h => walk(...HL(h, -3, 11.3))); if (!h) return false;
    const u = T.takeU(u => u.body === 'michelle') || T.takeU(); if (!u) return false;
    const [gx, gz] = HL(h, -3, 9.0), gyaw = HY(h, Math.PI), site = addSite('hop', gx, gz, gyaw, { a: 0 });   // the grid runs up the front path, "1" at the sidewalk end
    const [sx, sz] = HL(h, -3, 11.25);
    newRt(u, 'hop', h, { ph: 'wait', site, t: rnd(1, 3), dir: 1, g: [gx, gz, gyaw] }); kidify(u); place(u, sx, sz, gyaw); u.rv.n = [r2(gx), r2(gz), r2(gyaw)];
    return true;
  }
  if (kind === 'chat') {
    const h = T.takeHouse(h => walk(...HL(h, -7.4, 12.0)) && walk(...HL(h, -5.6, 12.15))); if (!h) return false;
    const a = T.takeU(), b = a && T.takeU(); if (!a || !b) return false;
    const pa = HL(h, -7.25, 12.15), pb = HL(h, -5.55, 12.2), mb = HL(h, -6.5, 12.62);
    newRt(a, 'chat', h, { ph: 'talk', mate: b, mb, lean: true, talkT: rnd(1, 3) }); newRt(b, 'chat', h, { ph: 'talk', mate: a, mb, lean: false, talkT: 99 });
    place(a, pa[0], pa[1], Math.atan2(pb[0] - pa[0], pb[1] - pa[1])); place(b, pb[0], pb[1], Math.atan2(pa[0] - pb[0], pa[1] - pb[1]));
    a.rv.n = [1, r2(mb[0]), r2(mb[1])]; b.rv.n = [0];
    return true;
  }
  if (kind === 'groc' || kind === 'wash') {
    const h = T.takeHouse(h => !!T.carOf(h)); if (!h) return false;
    const car = T.carOf(h), u = T.takeU(); if (!u) return false;
    if (kind === 'groc') {
      const tr = carPt(car, 0, -1); newRt(u, 'groc', h, { ph: 'tocar', car, trips: 2, trunk: tr });
      const [x, z] = HL(h, 6.2, 9.5); place(u, walk(x, z) ? x : tr[0], walk(x, z) ? z : tr[1], 0); u.rv.n = [0];
    } else {
      const sd = carSide(car), spots = [carPt(car, sd, 0.9), carPt(car, sd, -0.9)], bk = carPt(car, sd * 1.6, 0.0);
      const bsite = addSite('bucket', bk[0], bk[1], 0);
      newRt(u, 'wash', h, { ph: 'scrub', car, sd, spots, si: 0, bucket: bsite, dipT: rnd(6, 10) });
      place(u, spots[0][0], spots[0][1], 0); u.rv.n = [1, 0];
    }
    return true;
  }
  if (kind === 'bbq') {
    const h = T.takeHouse(h => walk(...HL(h, 3.0, 9.0)) && walk(...HL(h, 3.0, 8.0)) && clearAt(...HL(h, 3.0, 8.05), 0.4)); if (!h) return false;
    const u = T.takeU(u => u.body !== 'michelle') || T.takeU(); if (!u) return false;
    const [gx, gz] = HL(h, 3.0, 8.05), [px, pz] = HL(h, 3.0, 9.0), site = addSite('grill', gx, gz, HY(h, 0));
    newRt(u, 'bbq', h, { ph: 'cook', site, at: [px, pz], flipT: rnd(2, 5) }); place(u, px, pz, HY(h, Math.PI)); u.rv.n = [0];
    R.smoke.push({ site, sp: [], t: 0 });
    return true;
  }
  if (kind === 'porch' || kind === 'paper' || kind === 'trash') {
    const side = h => [kind === 'paper' ? -1.95 : -4.05, kind === 'paper' ? -4.05 : -1.95].find(cx => clearAt(...HL(h, cx, 5.75), 0.42) && walk(...HL(h, cx, 6.55)));
    const h = T.takeHouse(h => walk(...HL(h, -3, 7.6)) && side(h) != null); if (!h) return false;
    const u = T.takeU(); if (!u) return false;
    const cx = side(h), [chx, chz] = HL(h, cx, 5.75), chair = addSite('chair', chx, chz, HY(h, 0), { y: 0.12 });
    const fx = HL(h, cx, 6.55), seat = { rt: true, x: chx, z: chz, y: 0.12 + 0.44, face: HY(h, 0), at: fx };
    if (kind === 'trash') {   // the bin waits by the side of the house; out to the kerb, then a coffee on the porch
      const [bx, bz] = HL(h, 7.35, 1.2), bin = addSite('bin', bx, bz, HY(h, 0), { a: h.id % 2 });
      newRt(u, 'trash', h, { ph: 'tobin', bin, chair, seat, kerb: HL(h, 7.6, 11.4) });
      const w2 = A.doorway(h); place(u, w2.out[0], w2.out[1], w2.yawOut);
    } else if (kind === 'paper') {   // the morning paper's on the front path: out for it, back to the chair, read it
      const [px, pz] = HL(h, -2.25, 10.7), ps = addSite('paper', px, pz, rnd(0, 6.28));
      newRt(u, 'paper', h, { ph: 'topaper', ps, chair, seat });
      const w2 = A.doorway(h); place(u, w2.out[0], w2.out[1], w2.yawOut); u.rv.n = [0];
    } else { newRt(u, 'porch', h, { ph: 'sit', chair, seat }); place(u, fx[0], fx[1], seat.face); u.rv.n = [1]; }
    return true;
  }
  if (kind === 'deliv') {
    const route = T.used ? [...houseRoute()] : []; if (route.length < 2) return false;
    const u = T.takeU(u => u.body !== 'michelle') || T.takeU(); if (!u) return false;
    newRt(u, 'deliv', null, { ph: 'next', route, ri: 0, carry: true }); A.outfit(u, 0x5a3e22, 0x4a3420);
    const [x, z] = route[0].street; place(u, x + 6, z, 0); u.rv.n = [1]; u.rv.uni = 1;
    return true;
  }
  return false;
}
function houseRoute() {
  const w = W(), P = A.X.P(), home = A.X.G.home, out = [];
  const hs = w.houses.filter(h => !h.store && h.front && h !== home && Math.abs(h.z) > 10 && Math.abs(h.z) < 25).sort((a, b) => Math.hypot(a.x - (P ? P.s.pos.x : 0), a.z - (P ? P.s.pos.z : 0)) - Math.hypot(b.x - (P ? P.s.pos.x : 0), b.z - (P ? P.s.pos.z : 0)));
  for (const h of hs.slice(0, 6)) { const st = HL(h, -3, 12.0), dr = HL(h, -3, 7.3); if (walk(...st) && walk(...dr)) out.push({ h, street: st, door: dr }); if (out.length >= 3) break; }
  return out;
}
function lawnRows(h) {   // stripes across the open lawn between the front path and the driveway (each trimmed to walkable ground)
  const rows = [];
  for (let z = 7.45; z <= 10.3; z += 0.55) {
    let best = null, cur = null;
    for (let x = -1.4; x <= 6.5; x += 0.25) {
      const ok = walk(...HL(h, x, z)) && walk(...HL(h, x, z + 0.4)) && walk(...HL(h, x, z - 0.3));
      if (ok) { cur ? cur[1] = x : cur = [x, x]; if (!best || cur[1] - cur[0] > best[1] - best[0]) best = cur.slice(); } else cur = null;
    }
    if (best && best[1] - best[0] > 3.2) rows.push([HL(h, best[0] + 1.3, z), HL(h, best[1] - 1.3, z)]);
  }
  return rows;
}
function bikeLane(h) {   // the sidewalk in front of the house, as far as it's clear either way
  const pts = []; for (let x = -11; x <= 11; x += 1) { const p = HL(h, x, 12.0); if (!walk(...p)) return null; pts.push(p); }
  return [pts[1], pts[pts.length - 2]];
}
function carPt(car, side, fwd) {   // a point by a car: side (+right/-left, in half-widths past its side), fwd (-1 its back, +1 its front)
  const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), rx = Math.cos(car.yaw), rz = -Math.sin(car.yaw), pf = car.pf || { hx: 0.9, z0: -2.2, z1: 2.2 };
  const along = fwd < -0.99 ? pf.z0 - 0.55 : fwd > 0.99 ? pf.z1 + 0.55 : fwd * (pf.z1 - pf.z0) / 2 * 0.6 + (pf.z0 + pf.z1) / 2, out = side ? side * (pf.hx + 0.55) : 0;
  return [car.x + fx * along + rx * out, car.z + fz * along + rz * out];
}
function carSide(car) { const a = carPt(car, 1, 0), b = carPt(car, -1, 0); return walk(...a) ? 1 : walk(...b) ? -1 : 1; }

// ---------------------------------------------------------------- ending a routine
export function end(u, scatter = false) {
  const rt = u.rt; if (!rt) return;
  u.rt = null; u.rtHands = false; u.lines = null; u.sub = null;
  const k = R.list.indexOf(u); if (k >= 0) R.list.splice(k, 1);
  const P = u.rtP || {};
  if (rt.k === 'mow' && P.mower) { toScene(P.mower); (R.left ||= []).push(P.mower); P.mower = null; if (P.snd) { const h = P.snd; P.snd = null; setTimeout(() => h.stop(1.2), 2500); } }   // let go of it: the mower sits there, still running a moment
  if (rt.k === 'catch' && P.ball) { toScene(P.ball); P.ball.position.y = gY(P.ball.position.x, P.ball.position.z) + 0.04; (R.left ||= []).push(P.ball); P.ball = null; }
  if (rt.k === 'bike' && P.bike) { const b = P.bike; P.bike = null; b.rotation.set(0, u.s.yaw, 1.45); b.position.y = gY(b.position.x, b.position.z) + 0.04; (R.left ||= []).push(b); }   // dropped on the sidewalk
  if (rt.k === 'dog' && P.dog) { const d = P.dog; P.dog = null; drop(P.leash); P.leash = null; const a = Math.atan2(d.root.position.x - u.s.pos.x, d.root.position.z - u.s.pos.z) + rnd(-0.6, 0.6); R.loose.push({ d, a, t: 0 }); if (DOGM) DOGM.DOG_SFX.bark(d.root.position.clone(), 3, 1, 1); }   // off the leash: it bolts
  if (rt.k === 'catch' || rt.k === 'hop' || rt.k === 'bike') u.kidH = rt.h;
  if (rt.k === 'groc' && (P.bagR || P.bagL)) { for (const b of [P.bagR, P.bagL]) if (b) { toScene(b); b.position.y = gY(b.position.x, b.position.z) + 0.12; (R.left ||= []).push(b); } P.bagR = P.bagL = null; }
  if (rt.k === 'deliv' && P.box) { toScene(P.box); P.box.position.y = gY(P.box.position.x, P.box.position.z) + 0.15; P.box.rotation.set(0, rnd(0, 6), 0); (R.left ||= []).push(P.box); P.box = null; }
  if (rt.k === 'trash' && P.bin) { toScene(P.bin); P.bin.rotation.x = 0; P.bin.position.y = gY(P.bin.position.x, P.bin.position.z); (R.left ||= []).push(P.bin); P.bin = null; }
  if (rt.k === 'porch' || rt.k === 'trash' || rt.k === 'paper') { if (u.sitting && u.sitting.rt) u.sitting = null; }
  cleanProps(u);
  if (u.kid) { u.kid = false; u.s.root.scale.copy(u.scl); u.sizeK = (u.scl.x + u.scl.y) / 2; }
  if (rt.k === 'deliv' && A.restoreOutfit) A.restoreOutfit(u);
  u.rv = null;
  if (scatter) { u.st = 'walk'; u.errand = null; u.path = null; u.t = rnd(0.5, 2); }
  if ((R.left || []).length > 12) { const o = R.left.shift(); drop(o); }
}
function cleanProps(u) {
  const P = u.rtP; if (!P) return;
  for (const k of Object.keys(P)) { const o = P[k]; if (!o) continue; if (o.stop) o.stop(); else if (o.dispose && o.root) o.dispose(); else drop(o); P[k] = null; }
}
function endAll(full) {
  for (const u of R.list.slice()) end(u, false);
  if (A && A.PPL) for (const u of A.PPL.list) { if (u.rtv) endV(u); if (u.kid) { u.kid = false; u.s.root.scale.copy(u.scl); } if (u.rtP) cleanProps(u); u.rv = null; }
  if (full) { for (const o of R.left || []) drop(o); R.left = []; for (const L of R.loose) L.d.dispose(); R.loose = []; R.smoke.forEach(s => s.sp.forEach(drop)); R.smoke = []; }
}
// people.js reset(): somebody's being recast — let go of everything of ours
export function release(u) {
  if (!A || !u) return;
  try {
    if (u.rt) end(u, false); if (u.rtv) endV(u);
    if (R.wavers.has(u)) unWave(u);
    if (u.kid || u.kidHome) { u.kid = false; u.kidHome = false; u.kidH = null; if (u.scl) u.s.root.scale.copy(u.scl); }
    if (u.rtP) cleanProps(u); u.rv = null; u.rtHands = false;
  } catch (e) { fail(e); }
}
export function clear() { try { endAll(true); clearSites(); stopIce(); } catch (e) { fail(e); } }

// noon: everybody drops what they're doing. Kids run home and stay in. The mower's left running on the lawn.
export function outbreak() {
  if (!A) return;
  try {
    stopIce();
    for (const u of R.list.slice()) {
      const kid = u.kid, rt = u.rt;
      if (rt && rt.k === 'catch' && rt.ball && rt.ball.mesh && !rt.lead && rt.mate && rt.mate.rt) { /* the lead kid drops the ball */ }
      end(u, false);
      if (kid && u.alive && !u.gone) {   // a child: straight home, door shut (never one of the ones that don't make it)
        u.kid = true; u.s.root.scale.copy(u.scl).multiplyScalar(KID_SCALE); u.rv = { k: 0, sc: KID_SCALE, n: [] };
        u.kidHome = true;
      }
    }
  } catch (e) { fail(e); }
}

// ---------------------------------------------------------------- one person's routine (host): their mind
// returns a cmd while they're at it; null hands them back to people.js (a zombie in sight, the outbreak, done)
export function think(u, dt, P, Wd, cmd, pd) {
  if (dead || !u.rt) return null;
  try {
    const rt = u.rt, S = u.s;
    if (A.PPL.phase !== 'calm' || !u.alive || u.hostile || u.distrust) { end(u, true); return null; }
    if (A.zNear(u, 8)) { end(u, true); return null; }   // (people.js makes them run)
    rt.t += dt;
    greet(u, pd);
    const f = THINK[rt.k]; if (!f) return cmd;
    return f(u, rt, dt, cmd, pd, S) || cmd;
  } catch (e) { fail(e); return null; }
}
function greet(u, pd) {
  u.greetT = (u.greetT || 0) - 1 / 60;
  if (pd < 3.4 && !(u.greetT > 0) && !u.bubble && A.X.G.state === 'play') {
    u.greetT = 45;
    if (Math.random() < 0.65) {
      const L = u.kid ? ['Hi!', 'Hey, mister!', 'Hi! Wanna play?'] : u.rt && u.rt.k === 'jog' ? ['Morning!'] : ['Morning!', 'Hi there!', 'Hey, neighbour.', 'Morning! Lovely day.'];
      u.say(pick(L), 2.2); A.gazeUnit(u, A.X.P(), 2.5, 1);
      if (u.h && !u.rtHands && !u.sitting && Math.random() < 0.5) A.setPose(u, 'wave', 1.1);
    }
  }
}
function walkTo(u, x, z, cmd, dt, speed) {
  if (!u.path || !u.path.length || u.pathTo !== x + ',' + z) { A.go(u, x, z, 9000); u.pathTo = x + ',' + z; }
  return A.follow(u, speed ?? u.s.vw * u.pace(), cmd, dt);
}
const near = (u, p, r = 0.5) => Math.hypot(p[0] - u.s.pos.x, p[1] - u.s.pos.z) < r;
const faceTo = (u, x, z) => Math.atan2(x - u.s.pos.x, z - u.s.pos.z);

const THINK = {
  mow(u, rt, dt, cmd) {   // up a stripe, turn round at the end (pull the mower back a step, swing it round), down the next
    const row = rt.rows[rt.ri], a = rt.dir > 0 ? row[0] : row[1], b = rt.dir > 0 ? row[1] : row[0];
    u.rtHands = true; u.rv.n[0] = 1;
    if (rt.ph === 'mow') {
      const d = Math.hypot(b[0] - u.s.pos.x, b[1] - u.s.pos.z);
      if (d < 0.35) { rt.ph = 'turn'; rt.t = 0; return cmd; }
      if (Math.hypot(a[0] - u.s.pos.x, a[1] - u.s.pos.z) > 0.8 && d > 0.8 && rt.t > 1 && Math.abs(wrapPi(faceTo(u, b[0], b[1]) - u.s.yaw)) > 0.5) { /* off line: steer back */ }
      cmd.move = faceTo(u, b[0], b[1]); cmd.speed = 0.75; cmd.face = cmd.move; cmd.urgent = true;
      return cmd;
    }
    if (rt.ph === 'turn') {   // a pause, then onto the next stripe
      cmd.face = u.s.yaw;
      if (rt.t > 0.9) {
        rt.ri++; if (rt.ri >= rt.rows.length) { rt.ri = 0; rt.rows.reverse(); rt.pauseN = (rt.pauseN || 0) + 1; }
        rt.dir = -rt.dir; const nr = rt.rows[rt.ri], st = rt.dir > 0 ? nr[0] : nr[1];
        rt.ph = 'shift'; rt.to = st; rt.t = 0;
      }
      return cmd;
    }
    if (rt.ph === 'shift') {
      if (near(u, rt.to, 0.3) || rt.t > 4) { rt.ph = 'mow'; rt.t = 0; if (rt.pauseN && Math.random() < 0.3) { rt.ph = 'rest'; rt.t = 0; } return cmd; }
      cmd.move = faceTo(u, rt.to[0], rt.to[1]); cmd.speed = 0.55; cmd.urgent = true;
      const nr = rt.rows[rt.ri], fa = rt.dir > 0 ? nr[1] : nr[0]; cmd.face = faceTo(u, fa[0], fa[1]);
      return cmd;
    }
    if (rt.ph === 'rest') {   // a breather: wipe the brow, look over the work
      if (rt.t < 0.1 && u.h) A.setPose(u, 'brow', 2.4);
      u.rtHands = rt.t > 2.6;
      if (rt.t > 3.2) { rt.ph = 'mow'; rt.t = 0; }
      return cmd;
    }
    return cmd;
  },
  hose(u, rt, dt, cmd) {   // standing on the lawn, the spray swept slowly over one bed, then the next
    u.rtHands = true;
    if (rt.ph === 'spray') {
      if (!near(u, rt.at, 0.6)) { walkTo(u, rt.at[0], rt.at[1], cmd, dt); u.rv.n[0] = 0; return cmd; }
      u.path = null; u.rv.n[0] = 1;
      const tgt = rt.aims[rt.ai]; rt.sweep = Math.sin(rt.t * 0.7) * 0.35;
      cmd.face = faceTo(u, tgt[0], tgt[1]) + rt.sweep * 0.4;
      if (rt.t > rnd(9, 14)) { rt.ai = (rt.ai + 1) % rt.aims.length; rt.t = 0; if (Math.random() < 0.3) { rt.ph = 'move'; rt.at2 = [rt.at[0] + rnd(-1.2, 1.2), rt.at[1] + rnd(-0.6, 0.6)]; } }
      return cmd;
    }
    if (rt.ph === 'move') { u.rv.n[0] = 0; if (!walk(...rt.at2) || walkTo(u, rt.at2[0], rt.at2[1], cmd, dt) || rt.t > 6) { if (walk(...rt.at2)) rt.at = rt.at2; rt.ph = 'spray'; rt.t = 0; u.path = null; } return cmd; }
    return cmd;
  },
  dog(u, rt, dt, cmd, pd) {   // round the block with the dog out in front on the leash; it stops to sniff, they wait
    const D = rt.dog, S = u.s; u.rtHands = false;
    if (rt.ph === 'walk') {
      rt.stopT -= dt;
      if (!u.path || !u.path.length) { const L = pick(A.LINES), [x, z] = A.linePos(L, rnd(L[2], L[3])); A.goWalk(u, x, z); }
      if (rt.stopT <= 0) { rt.ph = 'sniff'; rt.t = 0; rt.dur = rnd(3.5, 7); D.pose = Math.random() < 0.25 ? 1 : 2; if (pd < 25 && DOGM) DOGM.DOG_SFX.sniff(V(D.x, 0.4, D.z), 4); }
      else if (A.follow(u, S.vw * 0.8 * u.pace(), cmd, dt)) u.path = null;
      // the dog: out ahead, a little to the side, pulling towards where they're going
      const ax = S.pos.x + Math.sin(S.yaw) * 1.25 + Math.cos(S.yaw) * 0.35, az = S.pos.z + Math.cos(S.yaw) * 1.25 - Math.sin(S.yaw) * 0.35;
      dogToward(D, ax, az, dt, S.speed > 0.2 ? S.speed * 1.05 : 0);
      if (pd < 6 && C.t > (rt.barkT || 0) && Math.random() < dt * 0.25) { rt.barkT = C.t + rnd(12, 25); if (DOGM) DOGM.DOG_SFX.bark(V(D.x, 0.5, D.z), 2, 1, 0.8); if (!u.bubble) u.say(['He\'s friendly! Just loud.', 'Quiet, buddy. Sorry!', 'He wants to say hi.'], 2.4); }
    } else {   // the dog's nose down at the grass; they stand, leash slack, look at their phone or round about
      cmd.face = faceTo(u, D.x, D.z);
      dogToward(D, D.x, D.z, dt, 0);
      if (rt.t < 0.1 && u.h && Math.random() < 0.4) A.setPose(u, 'phoneL', rt.dur - 0.4);
      if (rt.t > rt.dur) { rt.ph = 'walk'; rt.stopT = rnd(9, 18); D.pose = 0; }
    }
    u.rv.n = [rt.breed, r2(D.x), r2(D.z), r2(D.yaw), D.pose, r2(D.sp)];
    return cmd;
  },
  jog(u, rt, dt, cmd) {   // a steady run round the blocks; a nod to people going past
    u.rtHands = false;
    if (!u.path || !u.path.length) { const L = pick(A.LINES), [x, z] = A.linePos(L, rnd(L[2], L[3])); A.go(u, x, z, 20000); }
    if (A.follow(u, u.s.vr * 0.58, cmd, dt)) u.path = null;
    cmd.urgent = true;
    return cmd;
  },
  bike(u, rt, dt, cmd) {   // along the sidewalk and back; at each end a foot down and the bike walked round
    const S = u.s, a = rt.dir > 0 ? rt.lane[0] : rt.lane[1], b = rt.dir > 0 ? rt.lane[1] : rt.lane[0];
    u.rtHands = true;
    if (rt.ph === 'ride') {
      u.rv.n[0] = 1;
      const want = faceTo(u, b[0], b[1]), d = Math.hypot(b[0] - S.pos.x, b[1] - S.pos.z);
      rt.v = damp(rt.v || 0, d < 2 ? 0.8 : 2.6, 1.2, dt);
      if (u.holdT > 0) rt.v = damp(rt.v, 0, 4, dt);
      S.yaw = S.aimYaw = S.moveA = wrapPi(S.yaw + clamp(wrapPi(want - S.yaw), -dt * 1.2, dt * 1.2));
      // (a car or a person on the sidewalk ahead: brake)
      let block = false; for (const v of C.npcs || []) { if (v === u || !v.s) continue; const dx = v.s.pos.x - S.pos.x, dz = v.s.pos.z - S.pos.z; if (Math.hypot(dx, dz) < 2.2 && dx * Math.sin(S.yaw) + dz * Math.cos(S.yaw) > 0.3) block = true; }
      const Pp = A.X.P(); if (Pp && Math.hypot(Pp.s.pos.x - S.pos.x, Pp.s.pos.z - S.pos.z) < 2.6) block = true;
      if (block) rt.v = damp(rt.v, 0, 5, dt);
      rt.dist = (rt.dist || 0) + rt.v * dt;
      if (walk(S.pos.x + Math.sin(S.yaw) * rt.v * dt * 4, S.pos.z + Math.cos(S.yaw) * rt.v * dt * 4)) { S.pos.x += Math.sin(S.yaw) * rt.v * dt; S.pos.z += Math.cos(S.yaw) * rt.v * dt; }
      cmd.face = S.yaw; S.pivot.rotation.y = S.yaw;
      if (d < 0.6) { rt.ph = 'turn'; rt.t = 0; rt.v = 0; rt.dir = -rt.dir; }
      return cmd;
    }
    if (rt.ph === 'turn') {   // stood astride it, walking it round
      u.rv.n[0] = 0;
      const want = faceTo(u, b[0], b[1]);
      S.yaw = S.aimYaw = wrapPi(S.yaw + clamp(wrapPi(want - S.yaw), -dt * 1.6, dt * 1.6)); cmd.face = S.yaw; S.pivot.rotation.y = S.yaw;
      if (rt.t > 2.2 && Math.abs(wrapPi(want - S.yaw)) < 0.1) { rt.ph = 'ride'; rt.t = 0; if (Math.random() < 0.3 && !u.bubble) u.say(['Watch this!', 'No hands! ...Almost.', 'Faster!'], 1.8); }
      return cmd;
    }
    return cmd;
  },
  catch(u, rt, dt, cmd, pd) {   // two kids on a lawn throwing a ball back and forth (and chasing it when it's dropped)
    const S = u.s, B = rt.ball, mate = rt.mate;
    if (!mate || !mate.rt || mate.rt.k !== 'catch') { end(u, true); return null; }
    u.rtHands = false;
    if (B.st === 2 && B.chaser === u) {   // dropped: run and get it
      const bp2 = [B.p.x, B.p.z];
      if (near(u, bp2, 0.55)) { if (!rt.bendT) { rt.bendT = C.t; if (u.h) A.setPose(u, 'reachdown', 1.1, { p: B.p.clone() }); } if (C.t - rt.bendT > 0.7) { B.st = 0; B.holder = u; B.chaser = null; rt.bendT = 0; B.t = C.t + 0.8; rt.back = true; } return cmd; }
      cmd.move = faceTo(u, bp2[0], bp2[1]); cmd.speed = S.vw * 1.25; cmd.urgent = true; return cmd;
    }
    if (rt.back) { if (near(u, rt.home, 0.4)) rt.back = false; else { cmd.move = faceTo(u, rt.home[0], rt.home[1]); cmd.speed = S.vw; return cmd; } }
    cmd.face = faceTo(u, mate.s.pos.x, mate.s.pos.z);
    if (!rt.lead) return cmd;
    // the lead kid runs the ball
    const thrower = B.holder;
    if (B.st === 0 && thrower && thrower.alive && C.t > B.t && !thrower.rt.back && !(mate.rt.back) && Math.abs(wrapPi(faceTo(thrower, (thrower === u ? mate : u).s.pos.x, (thrower === u ? mate : u).s.pos.z) - thrower.s.yaw)) < 0.3) {
      if (!B.wind) { B.wind = C.t; thrower.s.playUp('OverhandThrow', { rate: 0.95, fade: 0.12, fadeAt: 0.9, fadeOut: 0.3 }); }
      else if (C.t - B.wind > 0.42) {   // let go
        B.wind = 0; B.st = 1; const to = thrower === u ? mate : u; B.to = to; B.from = thrower;
        handPos(thrower, 1, B.p); const tp = q1.set(to.s.pos.x, (to.s.pos.y || 0) + 1.0 * KID_SCALE + 0.25, to.s.pos.z);
        const T2 = rnd(0.85, 1.1); B.v.set((tp.x - B.p.x) / T2, (tp.y - B.p.y) / T2 + 4.9 * T2, (tp.z - B.p.z) / T2);
        B.miss = Math.random() < 0.18; if (B.miss) { B.v.x += rnd(-1.4, 1.4); B.v.z += rnd(-1.4, 1.4); B.v.y += rnd(-0.6, 0.3); }
        B.fly = 0; B.flyT = T2; B.holder = null;
      }
    }
    if (B.st === 1) {
      B.fly += dt; B.v.y -= 9.8 * dt; B.p.addScaledVector(B.v, dt);
      const to = B.to, hp = handPos(to, 1, q2);
      if (!B.miss && B.fly > B.flyT * 0.55 && B.p.distanceTo(hp) < 0.45) { B.st = 0; B.holder = to; B.t = C.t + rnd(0.9, 2.2); if (pd < 30) A.X.SND.touch('cloth', B.p.clone()); if (Math.random() < 0.15 && !to.bubble) to.say(['Got it!', 'Nice one!', 'Too easy!'], 1.4); }
      else if (B.p.y < 0.04) {   // on the grass: a bounce or two, then it rolls to a stop
        B.p.y = 0.04; if (B.v.y < -1.5) { B.v.y *= -0.35; B.v.x *= 0.6; B.v.z *= 0.6; if (pd < 30) oneShot('act/mp_bounce', B.p.clone(), { n: 4, gain: 0.25 }); } else { B.st = 2; B.v.set(0, 0, 0); B.chaser = to; if (!to.bubble && Math.random() < 0.5) to.say(['Oops!', 'Butterfingers!', 'I got it, I got it!'], 1.6); if (!u.bubble && to !== u && Math.random() < 0.3) u.say('(laughs)', 1.3); }
        if (!walk(B.p.x, B.p.z)) { B.v.x *= -0.5; B.v.z *= -0.5; }
      }
      if (B.fly > 4) { B.st = 2; B.chaser = B.to; B.p.y = 0.04; }
    }
    // to the clients: the ball (held by whom, or where it is and how it's going)
    u.rv.n = [B.st, r2(B.p.x), r2(B.p.y), r2(B.p.z), r2(B.v.x), r2(B.v.y), r2(B.v.z), B.holder === u ? 0 : B.holder === mate ? 1 : 2, A.idx(mate)];
    return cmd;
  },
  hop(u, rt, dt, cmd) {   // up the grid and back: one foot, two feet, a turn at HOME, the stone picked up on the way back
    const S = u.s, [gx, gz, gy0] = rt.g, fx = Math.sin(gy0), fz = Math.cos(gy0);
    u.rtHands = false;
    const sx = gx - fx * 2.15, sz = gz - fz * 2.15, ex = gx + fx * 1.9, ez = gz + fz * 1.9;
    if (rt.ph === 'wait') { cmd.face = gy0 + (rt.dir < 0 ? Math.PI : 0); if (!near(u, rt.dir > 0 ? [sx, sz] : [ex, ez], 0.5)) { cmd.move = faceTo(u, ...(rt.dir > 0 ? [sx, sz] : [ex, ez])); cmd.speed = 0.8; } else if (rt.t > rt.wait) { rt.ph = 'hop'; rt.t = 0; rt.s0 = rt.dir > 0 ? 0 : 1; } rt.wait ||= rnd(1.5, 3.5); if (rt.t < 0.1 && rt.dir > 0) { if (u.h) A.setPose(u, 'reachdown', 0.9, { p: V(sx + fx * 0.3, 0.05, sz + fz * 0.3) }); } return cmd; }
    if (rt.ph === 'hop') {
      const L = 4.05, k = clamp(rt.t / 4.4, 0, 1), s = rt.dir > 0 ? k : 1 - k;
      S.pos.x = sx + fx * L * s; S.pos.z = sz + fz * L * s; cmd.face = gy0 + (rt.dir < 0 ? Math.PI : 0);
      S.yaw = S.aimYaw = cmd.face; S.pivot.rotation.y = S.yaw;
      if (Math.floor(rt.t / 0.55) !== rt.hopN) { rt.hopN = Math.floor(rt.t / 0.55); if (A.X.SND.step && rt.hopN > 0) A.X.SND.touch('hand', V(S.pos.x, 0.05, S.pos.z)); }
      if (k >= 1) { rt.ph = 'wait'; rt.t = 0; rt.wait = rnd(1.2, 3); rt.dir = -rt.dir; rt.hopN = -1; if (rt.dir > 0 && rt.site) { rt.site.a = ((rt.site.a || 0) + 1) % 8; } if (Math.random() < 0.3 && !u.bubble) u.say(['Again!', 'I did it!', 'Eight! That\'s the hardest one.'], 1.6); }
      return cmd;
    }
    return cmd;
  },
  chat(u, rt, dt, cmd) {   // at the mailbox: one leaning on it, the other with their hands in it; turns to talk
    const mate = rt.mate; if (!mate || !mate.rt) { end(u, true); return null; }
    cmd.face = faceTo(u, mate.s.pos.x, mate.s.pos.z); u.rtHands = rt.lean;
    A.gazeUnit(u, mate, 0.5, 0);
    if (rt.lean) {   // the lead runs the conversation
      rt.talkT -= dt;
      if (rt.talkT <= 0 && !u.bubble && !mate.bubble) {
        const who = rt.turn ? mate : u; rt.turn = !rt.turn;
        who.say(pick(CHAT_L), 3.6); rt.talkT = rnd(3.6, 6);
        const other = who === u ? mate : u; if (Math.random() < 0.35) A.later(() => other.alive && other.rt && A.setPose(other, Math.random() < 0.5 ? 'laugh' : 'nod', rnd(1, 1.6)), rnd(1, 2.5));
      }
      if (rt.t > 70 + (u.i % 30)) { end(mate, true); end(u, true); return null; }   // "Well, I'd better get on." Off they go
    }
    return cmd;
  },
  groc(u, rt, dt, cmd) {   // car to door with two bags, shoes off, in; out again for the rest
    const S = u.s, P = u.rtP;
    if (rt.ph === 'tocar') { u.rtHands = false; u.rv.n[0] = 0; if (walkTo(u, rt.trunk[0], rt.trunk[1], cmd, dt) || near(u, rt.trunk, 0.5)) { rt.ph = 'trunk'; rt.t = 0; u.path = null; } return cmd; }
    if (rt.ph === 'trunk') {
      cmd.face = faceTo(u, rt.car.x, rt.car.z);
      if (rt.t < 0.05) { S.playUp('Interact', { rate: 0.75, fade: 0.2, fadeAt: 1.6 }); }
      if (rt.t > 1.3 && !u.rv.n[0]) { u.rv.n[0] = 2; A.X.SND.touch('box', V(rt.trunk[0], 0.9, rt.trunk[1])); void P; }
      if (rt.t > 1.9) { rt.ph = 'todoor'; rt.t = 0; const w2 = A.doorway(rt.h); rt.w = w2; }
      return cmd;
    }
    if (rt.ph === 'todoor') {
      u.rtHands = true;
      if (!u.enter) { if (rt.h.front.broken || A.taken(rt.h, u)) { end(u, true); return null; } A.enterHouse(u, rt.h); u.enter.ph = 0; }
      const r = A.entering(u, dt, cmd, 0, S.vw * 0.9 * u.pace());
      if (r === true) { u.visitT = C.t + rnd(14, 24); rt.trips--; rt.ph = rt.trips > 0 ? 'tocar' : 'done'; u.rv.n[0] = 0; u.rtHands = false; if (rt.ph === 'done') { end(u, false); u.st = 'walk'; u.visitT = C.t + rnd(40, 90); } }
      else if (r === 'fail') { end(u, true); return null; }
      return cmd;
    }
    return cmd;
  },
  wash(u, rt, dt, cmd, pd) {   // round the car with the sponge in circles; back to the bucket every so often
    const S = u.s, car = rt.car;
    if (car.hidden || (car.box && car.box.off)) { end(u, true); return null; }
    u.rtHands = true;
    if (rt.ph === 'scrub') {
      const sp = rt.spots[rt.si];
      if (!near(u, sp, 0.45)) { cmd.move = faceTo(u, sp[0], sp[1]); cmd.speed = 0.7; u.rv.n[0] = 0; return cmd; }
      cmd.face = Math.atan2(-(Math.cos(car.yaw)) * rt.sd, Math.sin(car.yaw) * rt.sd);
      u.rv.n[0] = 1; u.rv.n[1] = 0;
      rt.dipT -= dt;
      if (rt.dipT <= 0) { rt.ph = 'dip'; rt.t = 0; }
      else if (rt.t > rnd(7, 11)) { rt.si = 1 - rt.si; rt.t = 0; }
      return cmd;
    }
    if (rt.ph === 'dip') {   // a crouch at the bucket, the sponge in and out, squeezed
      const b = rt.bucket, stand = [b.x - Math.cos(car.yaw) * rt.sd * 0.5, b.z + Math.sin(car.yaw) * rt.sd * 0.5];
      if (!near(u, stand, 0.45) && rt.t < 4) { cmd.move = faceTo(u, stand[0], stand[1]); cmd.speed = 0.7; u.rv.n[0] = 0; return cmd; }
      cmd.face = faceTo(u, b.x, b.z); u.rv.n[0] = 0; u.rv.n[1] = 1; cmd.crouch = rt.t > 0.2 && rt.t < 2.2;
      if (!rt.splash && rt.t > 1.0) { rt.splash = true; if (pd < 30) oneShot('act/j_slosh', V(b.x, 0.3, b.z), { gain: 0.45 }); }
      if (rt.t > 2.6) { rt.ph = 'scrub'; rt.t = 0; rt.dipT = rnd(8, 13); rt.splash = false; rt.si = 1 - rt.si; }
      return cmd;
    }
    return cmd;
  },
  bbq(u, rt, dt, cmd, pd) {   // turning burgers, a word over the shoulder now and then
    const S = u.s, s = rt.site; u.rtHands = true;
    if (!near(u, rt.at, 0.5)) { walkTo(u, rt.at[0], rt.at[1], cmd, dt); return cmd; }
    u.path = null; cmd.face = faceTo(u, s.x, s.z);
    rt.flipT -= dt;
    if (rt.flipT <= 0) { rt.flipT = rnd(3.5, 7); rt.flip = C.t; u.rv.n[0] = 1; S.playUp('Interact', { rate: 1.0, fade: 0.15, fadeAt: 0.8 }); if (pd < 25) oneShot('act/mp_fry', V(s.x, 0.8, s.z), { gain: 0.3 }); }
    if (C.t - (rt.flip || 0) > 1.0) u.rv.n[0] = 0;
    if (pd < 9 && !u.bubble && C.t > (rt.offerT || 0)) { rt.offerT = C.t + 40; u.say(['Burgers in ten! You hungry?', 'Want one? There\'s plenty.', 'Don\'t tell Raj I\'m competition.'], 2.6); }
    return cmd;
  },
  porch(u, rt, dt, cmd) { return sitLife(u, rt, dt, cmd, 1); },
  paper(u, rt, dt, cmd) {
    const S = u.s;
    if (rt.ph === 'topaper') { u.rv.n[0] = 0; const p = rt.ps; if (!p) { rt.ph = 'sit'; return cmd; } if (walkTo(u, p.x, p.z, cmd, dt) || near(u, [p.x, p.z], 0.55)) { u.path = null; rt.ph = 'pick'; rt.t = 0; if (u.h) A.setPose(u, 'reachdown', 1.2, { p: V(p.x, 0.04, p.z) }); } return cmd; }
    if (rt.ph === 'pick') { cmd.face = rt.ps ? faceTo(u, rt.ps.x, rt.ps.z) : S.yaw; if (rt.t > 0.75 && rt.ps) { killSite(rt.ps); rt.ps = null; u.rv.n[0] = 1; A.X.SND.touch('cloth', S.pos.clone()); } if (rt.t > 1.4) { rt.ph = 'sit'; rt.t = 0; } return cmd; }
    return sitLife(u, rt, dt, cmd, 2);
  },
  trash(u, rt, dt, cmd, pd) {   // the bin out to the kerb on its wheels, then indoors for a coffee, then the porch
    const S = u.s, b = rt.bin;
    if (rt.ph === 'tobin') { u.rtHands = false;
      const p0 = binHandleSpot(rt); if (walkTo(u, p0[0], p0[1], cmd, dt) || near(u, p0, 0.45)) { u.path = null; rt.ph = 'grab'; rt.t = 0; } return cmd; }
    if (rt.ph === 'grab') { cmd.face = faceTo(u, rt.kerb[0], rt.kerb[1]); if (rt.t > 0.6) { rt.ph = 'drag'; rt.t = 0; rt.tilt = 0; killSite(b); rt.bin = null; rt.binCol = b.a; u.rv.n = [r2(b.x), r2(b.z), r2(b.yaw), 0, b.a || 0]; rt.bp = V(b.x, 0, b.z); if (pd < 30) oneShot('act/mp_lid', V(b.x, 1, b.z), { n: 2, gain: 0.3 }); } return cmd; }
    if (rt.ph === 'drag') {
      u.rtHands = true; rt.tilt = Math.min(1, rt.tilt + dt * 1.5);
      const done = near(u, rt.kerb, 0.5) || rt.t > 25;
      if (!done) { cmd.move = faceTo(u, rt.kerb[0], rt.kerb[1]); cmd.speed = 0.85; cmd.urgent = true; }
      // the bin rolls along behind... in front, tipped back on its wheels
      const yaw = S.yaw, hx = S.pos.x + Math.sin(yaw) * 0.55, hz = S.pos.z + Math.cos(yaw) * 0.55;
      rt.bp.set(hx + Math.sin(yaw) * 0.35, 0, hz + Math.cos(yaw) * 0.35);
      u.rv.n = [r2(rt.bp.x), r2(rt.bp.z), r2(yaw), r2(rt.tilt), rt.binCol || 0];
      if (done) { rt.ph = 'park'; rt.t = 0; }
      return cmd;
    }
    if (rt.ph === 'park') {   // tipped back upright with a thump, handle to the street
      rt.tilt = Math.max(0, rt.tilt - dt * 2); u.rv.n[3] = r2(rt.tilt);
      if (rt.tilt <= 0 && !rt.parked) { rt.parked = true; u.rtHands = false; const s = addSite('bin', rt.bp.x, rt.bp.z, u.rv.n[2], { a: rt.binCol }); void s; u.rv.n = []; if (pd < 30) oneShot('r/metal_fall', V(rt.bp.x, 0.3, rt.bp.z), { n: 5, gain: 0.12, rate: 0.6 }); }
      if (rt.t > 1.2) { rt.ph = 'inside'; rt.t = 0; }
      return cmd;
    }
    if (rt.ph === 'inside') {   // in for a coffee (shoes off at the door)
      if (!u.enter) { if (rt.h.front.broken || A.taken(rt.h, u)) { rt.ph = 'sit'; return cmd; } A.enterHouse(u, rt.h); u.enter.ph = 0; }
      const r = A.entering(u, dt, cmd, 0, S.vw * u.pace());
      if (r === true) { u.visitT = C.t + rnd(10, 18); rt.ph = 'sit'; rt.t = 0; u.rv.n = [1]; u.rt.k = 'trash'; }
      else if (r === 'fail') rt.ph = 'sit';
      return cmd;
    }
    return sitLife(u, rt, dt, cmd, 1);
  },
  deliv(u, rt, dt, cmd, pd) {   // along the street, up each path with a box, down on the porch, the bell, away
    const S = u.s, stop = rt.route[rt.ri];
    if (!stop) { end(u, true); return null; }
    u.rtHands = rt.carry;
    if (rt.ph === 'next') { if (walkTo(u, stop.street[0], stop.street[1], cmd, dt) || near(u, stop.street, 0.6)) { rt.ph = 'up'; u.path = null; } return cmd; }
    if (rt.ph === 'up') { if (walkTo(u, stop.door[0], stop.door[1], cmd, dt, S.vw * 1.05) || near(u, stop.door, 0.5)) { rt.ph = 'drop'; rt.t = 0; u.path = null; } return cmd; }
    if (rt.ph === 'drop') {
      const D = stop.h.front; cmd.face = faceTo(u, D.x, D.z);
      if (rt.t < 0.05 && u.h) A.setPose(u, 'reachdown', 1.3, { p: V(S.pos.x + Math.sin(S.yaw) * 0.5, 0.15, S.pos.z + Math.cos(S.yaw) * 0.5) });
      if (rt.t > 0.9 && rt.carry) {
        rt.carry = false; u.rv.n[0] = 0;
        const [px, pz] = HL(stop.h, -2.25, 6.25); addSite('pkg', px, pz, HY(stop.h, rnd(-0.3, 0.3)), { y: 0.12, a: rnd(0.8, 1.15) }); A.X.SND.touch('box', V(px, 0.3, pz));
      }
      if (rt.t > 1.6 && !rt.rang) { rt.rang = true; S.playUp('Interact', { rate: 1.2, fade: 0.15, fadeAt: 0.7 }); if (pd < 40) oneShot('act/doorbell', V(D.x, 1.4, D.z), { n: 2, gain: 0.55 }); }
      if (rt.t > 3.2) { rt.ph = 'back'; rt.rang = false; u.path = null; }
      return cmd;
    }
    if (rt.ph === 'back') { if (walkTo(u, stop.street[0], stop.street[1], cmd, dt, S.vw * 1.05) || near(u, stop.street, 0.6)) { rt.ri++; rt.carry = rt.ri < rt.route.length; u.rv.n[0] = rt.carry ? 1 : 0; rt.ph = 'next'; u.path = null; if (rt.ri >= rt.route.length) { end(u, true); return null; } } return cmd; }
    return cmd;
  },
};
const CHAT_L = ['Did you see the Hendersons\' new fence? Eight feet!', 'Raj is doing two-dollar burgers again.', 'Our Jake made the team, did I tell you?', 'They say it\'ll rain Monday.', '(laughs) No, no — that was Carol!', 'Are you going to the game at two?', 'I keep meaning to fix that gutter.', 'Morning walk does me good, you know.', 'Ha! You\'re terrible.', 'Saw a truck outside the Quick Stop at six. No markings.'];
function binHandleSpot(rt) { const b = rt.bin, dx = rt.kerb[0] - b.x, dz = rt.kerb[1] - b.z, d = Math.hypot(dx, dz) || 1; const p = [b.x - dx / d * 0.95, b.z - dz / d * 0.95]; return walk(...p) ? p : [b.x + dx / d * 0.95, b.z + dz / d * 0.95]; }
// on the porch: out of the door (shoes back on), over to the chair, sit; a sip of coffee or the paper, a look up at
// people going past
function sitLife(u, rt, dt, cmd, mode) {
  const S = u.s, seat = rt.seat;
  if (rt.ph !== 'seated') {
    if (u.rv) u.rv.n[0] = 1;
    if (!near(u, seat.at, 0.35)) { walkTo(u, seat.at[0], seat.at[1], cmd, dt, S.vw * 0.85); return cmd; }
    u.path = null; cmd.face = seat.face;
    if (Math.abs(wrapPi(seat.face - S.yaw)) < 0.45) { u.sitting = seat; rt.ph = 'seated'; rt.t = 0; u.rv.n[0] = mode; u.rv.n[2] = 1; }
    return cmd;
  }
  if (u.sitting !== seat) u.sitting = seat;
  cmd.face = seat.face; u.rtHands = true;
  if (mode === 2 && C.t > (rt.pageT || 0)) { rt.pageT = C.t + rnd(7, 14); rt.page = C.t; const cam = A.X.camera; if (cam && cam.position.distanceTo(S.pos) < 14) oneShot('act/page', V(S.pos.x, 1, S.pos.z), { n: 3, gain: 0.35 }); }
  if (mode === 1 && C.t > (rt.sipT || 0)) { rt.sipT = C.t + rnd(6, 12); rt.sip = C.t; }
  u.rv.n[1] = r2(Math.max(0, 1.6 - (C.t - (mode === 2 ? rt.page || -9 : rt.sip || -9))));   // a page turning / a sip: how far through it (0 = not)
  return cmd;
}
function dogToward(D, x, z, dt, sp) {
  const dx = x - D.x, dz = z - D.z, d = Math.hypot(dx, dz);
  const v = d > 0.25 ? Math.min(Math.max(sp, d * 1.6), 3.2) : 0;
  if (d > 0.01 && v > 0) { D.x += dx / d * Math.min(d, v * dt); D.z += dz / d * Math.min(d, v * dt); D.yaw = wrapPi(D.yaw + clamp(wrapPi(Math.atan2(dx, dz) - D.yaw), -dt * 4, dt * 4)); }
  D.sp = damp(D.sp, v, 5, dt);
  if (!walk(D.x, D.z)) { D.x -= dx / (d || 1) * Math.min(d, v * dt); D.z -= dz / (d || 1) * Math.min(d, v * dt); }
}
const hv = V();
function handPos(u, side, out) { const hb = u.s.B[side > 0 ? 'RightHand' : 'LeftHand']; if (hb && u.s.visible) return hb.getWorldPosition(out); return out.set(u.s.pos.x, (u.s.pos.y || 0) + 1.0 * (u.kid ? KID_SCALE : 1), u.s.pos.z); }

// ---------------------------------------------------------------- shoes off at the door, on again going out
// people.js entering(): at the door on a calm day, before it opens. Returns true while still busy with the shoes.
export function shoesOff(u, E, dt, cmd) {
  if (dead || !E || A.PPL.phase !== 'calm' || u.st === 'flee' || u.st === 'home' || u.role === 'surv' || u.role === 'medic') return false;
  try {
    const D = E.D, S = u.s;
    if (E.shoe == null) { E.shoe = 0; if (u.h) A.setPose(u, 'reachdown', 1.5, { p: V(S.pos.x + Math.sin(S.yaw) * 0.12, 0.08, S.pos.z + Math.cos(S.yaw) * 0.12) }); }
    E.shoe += dt; cmd.face = Math.atan2(D.x - S.pos.x, D.z - S.pos.z) + 0.35;   // half turned, a hand on the frame, one shoe off with the other foot... then bend to set them straight
    cmd.crouch = E.shoe > 0.35 && E.shoe < 1.3;
    if (E.shoe > 0.9 && !E.shoeLeft) {
      E.shoeLeft = true;
      const ox = Math.sin(E.h.yaw), oz = Math.cos(E.h.yaw), sx = Math.cos(E.h.yaw), sz = -Math.sin(E.h.yaw);
      const n = R.sites.filter(s => s.t === 'shoes' && s.door === D.id).length;
      const side = n % 2 ? -1 : 1, x = D.x + ox * 0.62 + sx * (0.72 + 0.26 * Math.floor(n / 2)) * side, z = D.z + oz * 0.62 + sz * (0.72 + 0.26 * Math.floor(n / 2)) * side;
      addSite('shoes', x, z, E.h.yaw + Math.PI + rnd(-0.2, 0.2), { a: u.i, door: D.id, who: u.i, y: (D.y || 0) + 0.12 });
      A.X.SND.touch('cloth', V(x, 0.2, z));
    }
    return E.shoe < 1.7;
  } catch (e) { fail(e); return false; }
}
// people.js exiting(): stepping out on a calm day, their shoes are by the door: bend, put them on (true while busy)
export function shoesOn(u, E, dt, cmd) {
  if (dead || !E) return false;
  try {
    const D = E.D, s = R.sites.find(q => q.t === 'shoes' && q.door === D.id && q.who === u.i);
    if (!s && E.shoeOn == null) return false;
    if (E.shoeOn == null) { E.shoeOn = 0; if (u.h) A.setPose(u, 'reachdown', 1.3, { p: V(s.x, 0.1, s.z) }); }
    E.shoeOn += dt; cmd.face = s ? Math.atan2(s.x - u.s.pos.x, s.z - u.s.pos.z) : u.s.yaw; cmd.crouch = E.shoeOn > 0.3 && E.shoeOn < 1.4;
    if (E.shoeOn > 0.8 && s) { killSite(s); A.X.SND.touch('cloth', V(u.s.pos.x, 0.2, u.s.pos.z)); }
    return E.shoeOn < 1.6;
  } catch (e) { fail(e); return false; }
}
// where somebody stands to step out of their shoes: on the porch, a step short of the door
export function shoeSpot(E) { return E && E.D ? E.out : null; }

// ---------------------------------------------------------------- after noon: survivors being human
const V_LINES = {
  pray: ['(prays) Please... please let my family be safe.', '(whispers) Our Father, who art in heaven...', '(prays) Not like this. Please.'],
  cry: ['(sobs) I can\'t... I can\'t do this...', '(cries) They were right there. Right THERE.', '(sobs) Why is this happening?'],
  hug: [['You\'re alive! Oh thank God.', 'I thought I\'d lost you.'], ['Thank God. Thank God you\'re okay.', 'Don\'t let go. Don\'t you let go.']],
  argue: [['We need to leave. NOW!', 'And go WHERE?! The roads are blocked!'], ['You left them out there!', 'There was nothing I could DO!'], ['Keep your voice down! They hear us!', 'Don\'t tell me what to do!']],
  help: ['Lean on me. Come on, we\'re getting you inside.', 'I got you. One step at a time.', 'Hold on. Don\'t look at it. Just walk.'],
  hurt: ['(groans) My leg... I can\'t...', 'Don\'t leave me. Please.', '(gasps) It hurts...'],
  board: ['Nail it shut. Every window.', 'This\'ll hold. It has to hold.', 'Come on, come on...'],
  loot: ['Don\'t look at me like that. Everyone\'s doing it.', 'They won\'t need it now.', 'Food, water, batteries. Go.'],
  wave: ['HELP! Up here! Please!', 'Hey! HEY! We\'re in here!', 'Please! We have kids in here!', 'Over here! Help us!'],
};
// a survivor at a loose end, nothing coming: maybe something only a person would do (true: started)
export function survStart(u, pd) {
  if (dead || !A || u.rtv || u.kid || A.PPL.phase === 'calm') return false;
  try {
    const S = u.s, zclose = A.nearestZombie(u, 22); if (zclose) return false;
    if (C.t < (u.vignT || 0)) return false;
    u.vignT = C.t + rnd(25, 50);
    const others = (C.npcs || []).filter(v => v !== u && v.alive && !v.gone && !v.rtv && !v.kid && !v.zu && v.st !== 'down' && Math.hypot(v.s.pos.x - S.pos.x, v.s.pos.z - S.pos.z) < 18);
    // somebody hurt nearby: help them in
    const hurt = others.find(v => v.hp < 62 && v.role !== 'medic' && v.role !== 'bro' && v.role !== 'market' && !v.amb && !v.heli && !v.boarded && v.st !== 'ko' && !v.hostile);
    if (hurt) { const h = nearestHouse(hurt.s.pos.x, hurt.s.pos.z, u); if (h) { startV(u, 'help', { mate: hurt, h }); startV(hurt, 'hurt', { mate: u, h }); u.say(pick(V_LINES.help), 3); return true; } }
    const mate = others.find(v => v.role === 'surv' && !v.tag && (v.st === 'idle' || v.st === 'loot') && Math.hypot(v.s.pos.x - S.pos.x, v.s.pos.z - S.pos.z) < 14);
    const r = Math.random();
    if (mate && r < 0.5) { const k = (u.bonds || []).includes(mate) || r < 0.22 ? 'hug' : 'argue'; const L = pick(V_LINES[k]); startV(u, k, { mate, lines: L, lead: true }); startV(mate, k, { mate: u, lines: L, lead: false }); return true; }
    if (u.st === 'holeup' || (u.found || 0) >= 3 && r < 0.6) { const h = nearestHouse(S.pos.x, S.pos.z, u, true); if (h) { startV(u, 'board', { h }); return true; } }
    if (r < 0.7) { startV(u, Math.random() < 0.5 ? 'pray' : 'cry', {}); return true; }
    return false;
  } catch (e) { fail(e); return false; }
}
// a looted box carried off (people.js: when a survivor's search finds something good)
export function looted(u) { if (dead || u.rtv || u.kid) return; try { if (Math.random() < 0.45) { startV(u, 'loot', {}); if (Math.random() < 0.5) u.say(pick(V_LINES.loot), 2.6); } } catch (e) { fail(e); } }
function nearestHouse(x, z, u, unboarded = false) {
  const w = W(); let best = null, bd = 1e9;
  for (const h of w.houses || []) { if (h.store || !h.front || h.front.broken || h === A.X.G.home || A.taken(h, u) || (unboarded && h.boarded)) continue; const d = Math.hypot(h.x - x, h.z - z); if (d < bd && d < 60) { bd = d; best = h; } }
  return best;
}
function startV(u, k, data) {
  if (u.s.act) u.s.stopAct(0.3);
  u.rtv = { k, t: 0, ph: 'go', ...data }; u.rv = { k: K[k], sc: u.kid ? KID_SCALE : 1, n: [] }; u.rtP = u.rtP || {}; u.path = null; u.plan = null; u.enter = null;
  if (u.role === 'surv' && u.tag) { u.tag = false; }
  if (!R.list.includes(u)) R.list.push(u);
}
function endV(u, st = null) {
  const V2 = u.rtv; if (!V2) return; u.rtv = null; u.rtHands = false;
  if (u.sitting && u.sitting.rt) u.sitting = null;
  if (V2.k === 'pray' && u.s.act === 'Fixing_Kneeling') u.s.stopAct(0.5);
  if (V2.k === 'loot' && u.rtP && u.rtP.box) { toScene(u.rtP.box); u.rtP.box.position.y = gY(u.rtP.box.position.x, u.rtP.box.position.z) + 0.15; (R.left ||= []).push(u.rtP.box); u.rtP.box = null; }
  cleanProps(u); u.rv = null; u.limp = V2.k === 'hurt' ? u.limp : u.limp;
  const k = R.list.indexOf(u); if (k >= 0 && !u.rt) R.list.splice(k, 1);
  if (st) { u.st = st; u.t = rnd(1, 3); }
}
// their mind while it lasts (people.js think(), before anything else) — null hands them back
export function vthink(u, dt, P, Wd, cmd, pd) {
  if (dead || !u.rtv) return null;
  try {
    const v = u.rtv, S = u.s; v.t += dt;
    const back = u.role === 'surv' ? 'idle' : 'panic';
    if (!u.alive || u.hostile) { endV(u); return null; }
    const zn = A.nearestZombie(u, v.k === 'board' ? 8 : 11);
    if (zn && v.k !== 'hurt' && v.k !== 'help') { const m = v.mate; endV(u, back); if (m && m.rtv) endV(m, m.role === 'surv' ? 'idle' : 'panic'); return null; }
    const f = VTHINK[v.k]; if (!f) { endV(u, back); return null; }
    return f(u, v, dt, cmd, pd, S, back) || cmd;
  } catch (e) { fail(e); try { endV(u); } catch { } return null; }
}
const VTHINK = {
  pray(u, v, dt, cmd, pd, S, back) {   // down on their knees, hands together, head bowed, a whisper
    if (v.t < 0.05) { S.play('Fixing_Kneeling', { loop: true, fade: 0.6, rate: 0.6 }); u.rtHands = true; }
    if (v.t > 1.2 && !v.said) { v.said = true; u.say(pick(V_LINES.pray), 4); A.vox(u, 'murmur', { gain: 0.35, dur: 3 }); }
    if (v.t > rnd(12, 16)) { S.stopAct(0.6); endV(u, back); }
    return cmd;
  },
  cry(u, v, dt, cmd, pd, S, back) {   // sat on the ground, knees up, face in their hands
    if (!v.seat) { v.seat = { rt: true, x: S.pos.x, z: S.pos.z, y: gY(S.pos.x, S.pos.z) + 0.08, face: S.yaw, at: [S.pos.x, S.pos.z] }; u.sitting = v.seat; }
    cmd.face = v.seat.face;
    if (v.t > 0.8 && u.h && (!u.h.pz || u.h.pz.k !== 'face')) A.setPose(u, 'face', 4, { sob: true });
    if (C.t > (v.sobT || 0) && v.t > 1) { v.sobT = C.t + rnd(3.5, 6); if (!u.bubble) u.say(pick(V_LINES.cry), 3); else A.vox(u, 'cry', { pri: 0 }); }
    if (v.t > rnd(14, 18)) { u.sitting = null; endV(u, back); }
    return cmd;
  },
  hug(u, v, dt, cmd, pd, S, back) {   // towards each other, and hold on
    const m = v.mate; if (!m || !m.rtv || m.rtv.k !== 'hug') { endV(u, back); return null; }
    const d = Math.hypot(m.s.pos.x - S.pos.x, m.s.pos.z - S.pos.z);
    cmd.face = faceTo(u, m.s.pos.x, m.s.pos.z);
    if (v.ph === 'go') { if (d > 0.78 && m.rtv.ph === 'go' || d > 1.2) { cmd.move = cmd.face; cmd.speed = d > 3 ? S.vw * 1.4 : S.vw * 0.8; } else { v.ph = 'hold'; v.t = 0; if (v.lead) { u.say(v.lines[0], 2.6); A.later(() => m.alive && m.rtv && m.say(v.lines[1], 2.6), 2.8); } } return cmd; }
    u.rtHands = true; u.rv.n = [A.idx(m), 1];
    if (d > 0.62) { cmd.move = cmd.face; cmd.speed = 0.3; }
    if (v.t > 6.5) { endV(u, back); if (m.rtv) endV(m, m.role === 'surv' ? 'idle' : 'panic'); bondUp(u, m); }
    return cmd;
  },
  argue(u, v, dt, cmd, pd, S, back) {   // face to face, voices up, hands going
    const m = v.mate; if (!m || !m.rtv || m.rtv.k !== 'argue') { endV(u, back); return null; }
    const d = Math.hypot(m.s.pos.x - S.pos.x, m.s.pos.z - S.pos.z);
    cmd.face = faceTo(u, m.s.pos.x, m.s.pos.z);
    if (d > 1.6) { cmd.move = cmd.face; cmd.speed = S.vw; return cmd; }
    if (d < 1.1) { cmd.move = cmd.face + Math.PI; cmd.speed = 0.4; }
    if (v.lead && C.t > (v.lineT || 0)) {
      v.lineT = C.t + rnd(2.8, 3.8); v.n = (v.n || 0) + 1; const who = v.n % 2 ? u : m, L = v.lines[(v.n + 1) % 2];
      if (v.n > 5) { endV(u, back); if (m.rtv) endV(m, m.role === 'surv' ? 'idle' : 'panic'); if (Math.random() < 0.6) u.say(pick(['Fine. FINE. Do what you want.', 'Forget it.', 'You\'re going to get us killed.']), 2.4); return null; }
      who.say(v.n > 2 ? pick(['Don\'t you DARE!', 'Hey! Listen to me!', 'No! NO!', 'You don\'t get to decide!']) : L, 2.6);
      if (!who.s.up) who.s.playUp(Math.random() < 0.5 ? 'Interact' : 'Push', { rate: 1.3, fade: 0.12, fadeAt: 0.7, fadeOut: 0.3 });
      if (who.h) A.setPose(who, 'point', 1.2, { at: (who === u ? m : u).s.pos.clone() });
    }
    return cmd;
  },
  help(u, v, dt, cmd, pd, S, back) {   // to the hurt one, an arm round them, slowly to a house; they go in, the helper carries on
    const m = v.mate; if (!m || !m.alive || !m.rtv || m.rtv.k !== 'hurt' || !v.h) { endV(u, back); if (m && m.rtv) endV(m, 'panic'); return null; }
    const d = Math.hypot(m.s.pos.x - S.pos.x, m.s.pos.z - S.pos.z);
    if (v.ph === 'go') { if (d > 0.75) { cmd.move = faceTo(u, m.s.pos.x, m.s.pos.z); cmd.speed = S.vw * 1.6; cmd.urgent = true; return cmd; } v.ph = 'walk'; v.t = 0; const w2 = A.doorway(v.h); v.door = w2; u.path = null; }
    if (v.ph === 'walk') {
      u.rtHands = true; u.rv.n = [A.idx(m), 1];
      const at = v.door.out; if (!u.path || !u.path.length) A.go(u, at[0], at[1], 9000);
      const done = A.follow(u, S.vw * 0.5, cmd, dt) || near(u, at, 0.8); cmd.urgent = true;
      if (done || v.t > 60) {   // at the door: the hurt one goes in, the door shuts
        u.path = null; endV(u, back); if (m.rtv) { m.rtv.ph = 'in'; m.rtv.t = 0; }
        if (Math.random() < 0.6) u.say(pick(['Lock it behind you. Don\'t open it for anyone.', 'Stay here. I\'ll be back. I promise.']), 3);
      }
      return cmd;
    }
    return cmd;
  },
  hurt(u, v, dt, cmd, pd, S) {   // limping along beside the one helping, an arm over their shoulders
    const m = v.mate;
    if (v.ph === 'in') {
      if (!u.enter) { if (v.h.front.broken || A.taken(v.h, u)) { endV(u, 'panic'); return null; } A.enterHouse(u, v.h); u.enter.ph = 0; }
      const r = A.entering(u, dt, cmd, pd, S.vw * 0.5); if (r === true || r === 'fail') endV(u, r === true ? null : 'panic');
      return cmd;
    }
    if (!m || !m.alive || !m.rtv || m.rtv.k !== 'help') { endV(u, 'panic'); return null; }
    if (m.rtv.ph === 'go') { cmd.face = faceTo(u, m.s.pos.x, m.s.pos.z); if (C.t > (v.groanT || 0)) { v.groanT = C.t + rnd(4, 7); A.vox(u, 'pant', { dur: 1.4, gain: 0.8 }); } if (v.t < 0.1) u.say(pick(V_LINES.hurt), 2.4); return cmd; }
    u.rtHands = true; u.rv.n = [A.idx(m), 0];
    // beside them, on their left, matching their walk
    const ms = m.s, tx = ms.pos.x - Math.cos(ms.yaw) * -0.42, tz = ms.pos.z + Math.sin(ms.yaw) * -0.42;
    const ex = tx - S.pos.x, ez = tz - S.pos.z, e = Math.hypot(ex, ez);
    cmd.move = e > 0.05 ? Math.atan2(ex, ez) : ms.yaw; cmd.speed = Math.min(S.vw, e * 3 + ms.speed * 0.95); cmd.face = ms.yaw; cmd.urgent = true;
    u.limp = 1;
    return cmd;
  },
  board(u, v, dt, cmd, pd, S, back) {   // a plank over the front window, three nails each, three planks; then in, door locked
    const h = v.h;
    if (!h) { endV(u, back); return null; }
    if (!v.spot) { v.spot = [5.65, 5.95, 6.3, 6.7].map(z => HL(h, -0.6, z)).find(p => walk(...p)) || A.doorway(h).out; v.face = HY(h, Math.PI); v.win = HL(h, -0.6, 5.13); v.n = 0; }
    if (v.ph === 'go') { u.rv.n = [0]; if ((!u.path || !u.path.length) && !v.pathed) { v.pathed = true; A.go(u, v.spot[0], v.spot[1], 30000); } const fin = A.follow(u, S.vw * 1.2, cmd, dt); if (fin && !near(u, v.spot, 2.5)) { endV(u, back); return null; } if (fin || near(u, v.spot, 0.5)) { u.s.pos.x = lerp(u.s.pos.x, v.spot[0], 0.5); u.s.pos.z = lerp(u.s.pos.z, v.spot[1], 0.5); v.ph = 'nail'; v.t = 0; u.path = null; if (!u.bubble) u.say(pick(V_LINES.board), 2.6); } if (v.t > 40) { endV(u, back); } return cmd; }
    if (v.ph === 'nail') {
      cmd.face = v.face; u.rtHands = true; u.rv.n = [1, v.n];
      if (C.t > (v.hitT || 0)) { v.hitT = C.t + 0.42; v.hits = (v.hits || 0) + 1; u.s.playUp('Sword_Regular_A', { rate: 1.6, fade: 0.08, fadeAt: 0.3, fadeOut: 0.12 }); if (pd < 40) { oneShot('r/metal_hit', V(v.win[0], 1.3, v.win[1]), { n: 5, gain: 0.3, rate: 1.4, delay: 0.18 }); A.X.noise(S.pos, 14); } }
      if (v.hits >= 4) { v.hits = 0; v.n++; if (!v.site) v.site = addSite('board', v.win[0], v.win[1], v.face + Math.PI, { a: 0, y: 0 }); killSite(v.site); v.site = addSite('board', v.win[0], v.win[1], v.face + Math.PI, { a: v.n, y: 0 }); }
      if (v.n >= 3) { h.boarded = true; endV(u, null); u.st = 'holeup'; u.home = h; u.enter = null; A.enterHouse(u, h); return null; }
      return cmd;
    }
    return cmd;
  },
  loot(u, v, dt, cmd, pd, S, back) {   // off with a box in both arms (then put down somewhere, and on with it)
    u.rtHands = true; u.rv.n = [1];
    if (!u.path || !u.path.length) { const a = rnd(0, 6.28), r = rnd(10, 20), x = S.pos.x + Math.sin(a) * r, z = S.pos.z + Math.cos(a) * r; if (walk(x, z)) A.go(u, x, z, 9000); }
    if (A.follow(u, S.vw * 1.1, cmd, dt)) u.path = null;
    if (v.t > rnd(14, 20)) { if (u.h) A.setPose(u, 'reachdown', 1.0); endV(u, back); }
    return cmd;
  },
};
function bondUp(a, b) { (a.bonds ||= []).includes(b) || a.bonds.push(b); (b.bonds ||= []).includes(a) || b.bonds.push(a); }

// ---------------------------------------------------------------- props and hands (host and clients): from u.rv
// called after the body's been posed (people.js body(), or the client's puppet step)
export function post(u, dt, dCam) {
  if (dead || !u.rv) return;
  try {
    const S = u.s, rv = u.rv, P = u.rtP ||= {}, kind = KN[rv.k];
    if (!S.visible) { hideProps(P); if (kind === 'dog' && P.dog) P.dog.root.visible = false; return; }
    if (rv.sc && rv.sc !== 1 && Math.abs(S.root.scale.y - u.scl.y * rv.sc) > 0.01) S.root.scale.copy(u.scl).multiplyScalar(rv.sc);
    const close = dCam < (tier() >= 2 ? 24 : 36);   // the hands only near enough to see them
    frame(S);
    const f = POST[kind]; if (f) f(u, rv, P, S, dt, close, dCam);
  } catch (e) { fail(e); }
}
function hideProps(P) { for (const k in P) { const o = P[k]; if (o && o.isObject3D && o.parent) o.visible = false; } }
const show = o => { if (o) o.visible = true; return o; };
// both hands on a bar: right grip, left grip (world), palms down, fingers round it
function twoHands(S, gR, gL, w, down = 0.6) {
  q2.copy(bF).multiplyScalar(0.45).addScaledVector(UP, -down); q3.copy(bL);
  reach(S, 1, gR, q2.clone(), q3.clone(), 0.9, w);
  q2.copy(bF).multiplyScalar(0.45).addScaledVector(UP, -down); q3.copy(bL).multiplyScalar(-1);
  reach(S, -1, gL, q2.clone(), q3.clone(), 0.9, w);
}
const gw = V(), gw2 = V();
const POST = {
  mow(u, rv, P, S, dt, close, dCam) {
    const m = show(P.mower ||= (() => { const o = mowerMesh(); A.X.scene.add(o); return o; })());
    // the mower runs ahead of them at arm's length, on the ground, turned the way they're facing
    const yaw = S.yaw, tx = S.pos.x + Math.sin(yaw) * 1.18, tz = S.pos.z + Math.cos(yaw) * 1.18;
    const mv = Math.hypot(tx - m.position.x, tz - m.position.z);
    m.position.set(tx, gY(tx, tz) + (rv.n[0] ? Math.sin(C.t * 55) * 0.002 : 0), tz); m.rotation.set(0, yaw + (rv.n[0] ? Math.sin(C.t * 41) * 0.004 : 0), 0);
    for (const w of m.userData.wheels) w.rotation.x += mv / 0.085 * (Math.cos(0) );
    if (close) { m.updateMatrixWorld(true); twoHands(S, gw.copy(m.userData.grip[0]).applyMatrix4(m.matrixWorld), gw2.copy(m.userData.grip[1]).applyMatrix4(m.matrixWorld), 1, 0.5); bend(S, 0.04, 0.05, 0); }
    loopNear(P, 'snd', 'act/mp_mower', m.position, !!rv.n[0], { gain: 0.42, ref: 3.5 });
    // cut grass spat out of the side chute
    if (dCam < 30 && rv.n[0] && S.speed > 0.2) { const cp = P.clip ||= (() => { const o = sprayPoints(30); o.material = mats().clip; A.X.scene.add(o); return o; })(); show(cp); q4.set(tx + Math.cos(yaw) * 0.3, 0.12, tz - Math.sin(yaw) * 0.3); q5.set(Math.cos(yaw) * 1.2, 0.8, -Math.sin(yaw) * 1.2); stepParticles(cp, dt, Math.random() < 0.6 ? 1 : 0, q4, q5, 0.35, 6, 0.5); }
    else if (P.clip) P.clip.visible = false;
  },
  hose(u, rv, P, S, dt, close, dCam) {
    const nz = show(P.nozzle ||= inHand(u, nozzleMesh(), 'RightHand', [0, 0.07, 0.03], [0, 0, 0]));
    // the hose: from the tap on the wall, along the ground, up to the hand
    const hp = S.B.RightHand.getWorldPosition(gw), sp = [rv.n[1], rv.n[2]];
    const hose = P.hose ||= (() => { const o = new THREE.Mesh(new THREE.BufferGeometry(), mats().hose); o.castShadow = false; A.X.scene.add(o); o.userData.t = 0; return o; })(); show(hose);
    hose.userData.t -= dt;
    if (hose.userData.t <= 0 && dCam < 40) {
      hose.userData.t = dCam < 15 ? 0.05 : 0.25;
      const fx = S.pos.x - Math.sin(S.yaw) * 0.3, fz = S.pos.z - Math.cos(S.yaw) * 0.3, mx = (sp[0] + fx) / 2 + Math.cos(S.yaw) * 0.6, mz = (sp[1] + fz) / 2 - Math.sin(S.yaw) * 0.6;
      const pts = [V(sp[0], 0.5, sp[1]), V(sp[0], 0.04, sp[1]), V(mx, 0.025, mz), V(fx, 0.03, fz), V(hp.x - Math.sin(S.yaw) * 0.1, hp.y * 0.45, hp.z - Math.cos(S.yaw) * 0.1), hp.clone()];
      hose.geometry.dispose(); hose.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.012, 5, false);
    }
    if (close) {   // right hand out in front, low, pointing the nozzle at the bed; the left hand holding the hose behind it
      const hp2 = q4.copy(bp(S, 'RightShoulder', q4)).addScaledVector(bF, 0.42).addScaledVector(UP, -0.38).addScaledVector(bL, -0.08);
      reach(S, 1, hp2, q2.copy(bF).addScaledVector(UP, -0.35), q3.copy(UP), 0.85, 1);
      const lp = q5.copy(bp(S, 'LeftShoulder', q5)).addScaledVector(bF, 0.25).addScaledVector(UP, -0.5).addScaledVector(bL, -0.05);
      reach(S, -1, lp, q2.copy(bF).addScaledVector(UP, -0.6), q3.copy(UP).multiplyScalar(-1).addScaledVector(bL, 0.3), 0.9, 0.85);
    }
    nz.updateMatrixWorld(true); const tip = q4.set(0, 0, 0.14).applyMatrix4(nz.matrixWorld), dir = q5.set(0, 0, 1).transformDirection(nz.matrixWorld);
    if (rv.n[0] && dCam < 35) { const sp2 = P.spray ||= (() => { const o = sprayPoints(tier() >= 2 ? 40 : 90); A.X.scene.add(o); return o; })(); show(sp2); q6.copy(dir).multiplyScalar(4.2); q6.y += 0.9; stepParticles(sp2, dt, tier() >= 2 ? 2 : 3, tip, q6, 0.14, 9.8, 0.9); }
    else if (P.spray) P.spray.visible = false;
    loopNear(P, 'snd', 'act/mp_spray', tip, !!rv.n[0], { gain: 0.16, ref: 2, near: 25 });
  },
  dog(u, rv, P, S, dt, close, dCam) {
    if (!DOGM) return;
    const [br, x, z, yaw, pose, sp] = rv.n;
    const dg = P.dog ||= (() => { const d = new DOGM.DogModel(DOGM.DOG_BREEDS[(br | 0) % DOGM.DOG_BREEDS.length], A.X.scene); d.dispose0 = d.dispose; return d; })();
    dg.root.visible = true;
    if (isClient()) { const D = P.dogS ||= { x, z, yaw }; D.x = damp(D.x, x, 8, dt); D.z = damp(D.z, z, 8, dt); D.yaw += wrapPi(yaw - D.yaw) * Math.min(1, dt * 8); dg.root.position.set(D.x, gY(D.x, D.z), D.z); dg.root.rotation.y = D.yaw; }
    else { dg.root.position.set(x, gY(x, z), z); dg.root.rotation.y = yaw; }
    if (dCam < 70) dg.animate(dt, { pose: pose === 1 ? 'sit' : 'stand', speed: sp || 0, turn: 0, lookAt: null, sniff: pose === 2 ? 1 : 0, happy: 0.8, pant: 0.4 });
    // the leash: from the left hand to the collar, slack when they're close, taut when it pulls
    const hp = (u.s.B.LeftHand || S.pivot).getWorldPosition(gw), cp = gw2.set(dg.root.position.x + Math.sin(dg.root.rotation.y) * 0.32, dg.root.position.y + 0.5, dg.root.position.z + Math.cos(dg.root.rotation.y) * 0.32);
    const L = P.leash ||= (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(10 * 3), 3)); const o = new THREE.Line(g, mats().leash); o.frustumCulled = false; A.X.scene.add(o); return o; })(); show(L);
    const arr = L.geometry.attributes.position.array, span = hp.distanceTo(cp), sag = Math.max(0, 1.75 - span) * 0.35;
    for (let i = 0; i < 10; i++) { const t = i / 9; arr[i * 3] = lerp(hp.x, cp.x, t); arr[i * 3 + 1] = lerp(hp.y, cp.y, t) - Math.sin(t * Math.PI) * sag; arr[i * 3 + 2] = lerp(hp.z, cp.z, t); }
    L.geometry.attributes.position.needsUpdate = true;
    if (close && !(u.h && u.h.pz && u.h.pz.k === 'phoneL' && u.h.pz.w > 0.1)) {   // the leash hand out a little towards the dog
      const want = q4.copy(bp(S, 'LeftShoulder', q4)).addScaledVector(UP, -0.5).addScaledVector(bF, 0.22).addScaledVector(bL, 0.06); q5.copy(cp).sub(want).normalize();
      want.addScaledVector(q5, Math.min(0.12, Math.max(0, span - 1.4) * 0.3));
      reach(S, -1, want, q2.copy(q5).addScaledVector(UP, -0.6), q3.copy(bF), 1, 0.55);
    }
  },
  jog(u, rv, P, S, dt, close) {
    if (!P.budR && S.B.Head) {   // two white earbuds, fitted where this head's ears are
      S.pivot.updateMatrixWorld(true); const hp = bp(S, 'Head', q4), sc = (u.sizeK || 1);
      for (const sd of [1, -1]) { const b = earbud(); b.position.copy(hp).addScaledVector(bL, sd * 0.078 * sc).addScaledVector(UP, 0.045 * sc).addScaledVector(bF, -0.005); b.rotation.set(0, 0, sd * 0.4); A.X.scene.add(b); S.B.Head.attach(b); P[sd > 0 ? 'budL' : 'budR'] = b; }
    }
    show(P.budL); show(P.budR);
    if (close && S.speed > 1.2) bend(S, 0.03, 0.03, 0);
  },
  bike(u, rv, P, S, dt, close, dCam) {
    const bk = show(P.bike ||= (() => { const o = bikeMesh(!!rv.n[1]); A.X.scene.add(o); return o; })());
    const riding = !!rv.n[0], sc = rv.sc || 1, yaw = S.yaw;
    bk.position.set(S.pos.x + Math.sin(yaw) * 0.08, gY(S.pos.x, S.pos.z), S.pos.z + Math.cos(yaw) * 0.08); bk.rotation.set(0, yaw, riding ? 0 : 0.08);
    const v = Math.hypot(S.pos.x - (P.lx ?? S.pos.x), S.pos.z - (P.lz ?? S.pos.z)) / Math.max(dt, 1e-3); P.lx = S.pos.x; P.lz = S.pos.z;
    const spd = Math.min(v, 4);
    for (const w of bk.userData.wheels) w.rotation.x += spd * dt / 0.28;
    if (riding) bk.userData.crank.rotation.x += spd * dt / 0.28 * 0.55;
    if (!close) return;
    bk.updateMatrixWorld(true);
    if (riding) {
      const seat = gw.copy(bk.userData.seat).applyMatrix4(bk.matrixWorld); seat.y += 0.06 * sc / KID_SCALE * 0.66 + 0.02;
      hipsTo(S, seat, 1); bend(S, 0.12, 0.08, 0);
      const cr = bk.userData.crank; cr.updateMatrixWorld(true);
      for (const sd of [1, -1]) { const a = cr.rotation.x + (sd > 0 ? 0 : Math.PI); const pp = q4.set(sd * 0.1, -Math.cos(a) * 0.12, -Math.sin(a) * 0.12 * -1); pp.set(sd * 0.1, 0.24 - Math.cos(a) * 0.12, 0.02 + Math.sin(a) * 0.12).applyMatrix4(bk.matrixWorld); pp.y += 0.03; legTo(S, sd, pp, 1, q5.copy(bF).addScaledVector(UP, 0.4)); }
    } else {   // stood astride it: one foot each side
      for (const sd of [1, -1]) { const pp = q4.set(S.pos.x - bL.x * sd * 0.2, gY(S.pos.x, S.pos.z) + 0.07, S.pos.z - bL.z * sd * 0.2); legTo(S, sd, pp, 0.6); }
    }
    const g = bk.userData.grip; twoHands(S, gw.copy(g[0]).applyMatrix4(bk.matrixWorld), gw2.copy(g[1]).applyMatrix4(bk.matrixWorld), 1, 0.4);
  },
  catch(u, rv, P, S, dt, close, dCam) {
    const n = rv.n; if (!n || n.length < 8) return;   // (the lead kid carries the ball's state)
    const mate = A.PPL.list[n[8]];
    const ball = show(P.ball ||= (() => { const o = ballMesh(); A.X.scene.add(o); return o; })());
    const st = n[0], holder = n[7] === 0 ? u : n[7] === 1 ? mate : null;
    if (st === 0 && holder) { handPos(holder, 1, gw); ball.position.copy(gw).addScaledVector(UP, 0.02); }
    else if (st === 1) {
      if (isClient()) { const B2 = P.bs ||= { p: V(n[1], n[2], n[3]), v: V(n[4], n[5], n[6]) }; if (B2.p.distanceTo(q4.set(n[1], n[2], n[3])) > 0.6) { B2.p.set(n[1], n[2], n[3]); B2.v.set(n[4], n[5], n[6]); } B2.v.y -= 9.8 * dt; B2.p.addScaledVector(B2.v, dt); ball.position.copy(B2.p); }
      else ball.position.set(n[1], n[2], n[3]);
      ball.rotation.x += dt * 12;
    } else { ball.position.set(n[1], Math.max(0.04, n[2]), n[3]); P.bs = null; }
    // hands: the catcher's out in front at chest height while it's coming; the holder's with the ball
    for (const k of [u, mate]) {
      if (!k || !k.s || !k.s.visible || !close) continue;
      frame(k.s);
      if (st === 1 && k !== (n[7] === 0 ? u : mate)) { const cp = q4.copy(bp(k.s, 'Spine2', q4)).addScaledVector(bF, 0.35).addScaledVector(UP, 0.05); reach(k.s, 1, cp.clone().addScaledVector(bL, -0.06), q2.copy(bF).addScaledVector(UP, 0.6), q3.copy(bL), 0.3, 0.8); reach(k.s, -1, cp.clone().addScaledVector(bL, 0.06), q2.copy(bF).addScaledVector(UP, 0.6), q3.copy(bL).multiplyScalar(-1), 0.3, 0.8); }
    }
    frame(S);
  },
  hop(u, rv, P, S, dt, close) {
    if (!close) return;
    const [gx, gz, gyaw] = rv.n, fx = Math.sin(gyaw), fz = Math.cos(gyaw), s = (S.pos.x - (gx - fx * 2.15)) * fx + (S.pos.z - (gz - fz * 2.15)) * fz;
    if (s < 0.1 || s > 3.95) return;
    // squares: 1 single, 2 single, 3-4 double, 5 single, 6-7 double, 8 single (0.45 apart from s = 0.25)
    const k = clamp(Math.floor((s - 0.1) / 0.45), 0, 7), ph = ((s - 0.1) / 0.45) % 1, dbl = k === 2 || k === 4;
    const hop = Math.sin(ph * Math.PI) * 0.13 * (rv.sc || 1);
    const hp = bp(S, 'Hips', q4).addScaledVector(UP, hop - 0.03 * (rv.sc || 1)); hipsTo(S, hp, 1);
    if (!dbl) { const up2 = q5.copy(bF).multiplyScalar(-0.6).addScaledVector(UP, -0.8); aimBone(S.B.LeftLeg, S.B.LeftFoot, up2, 0.9, true); aimBone(S.B.LeftUpLeg, S.B.LeftLeg, q6.copy(UP).multiplyScalar(-1).addScaledVector(bF, 0.35), 0.8, true); }
    const arms = Math.sin(ph * Math.PI) * 0.5; for (const sd of [1, -1]) { const p = q6.copy(bp(S, sd > 0 ? 'RightShoulder' : 'LeftShoulder', q6)).addScaledVector(UP, -0.22 + arms * 0.1).addScaledVector(bL, -sd * 0.22); reach(S, sd, p, q2.copy(bL).multiplyScalar(-sd).addScaledVector(UP, -0.3), q3.copy(bF), 0.4, 0.7); }
  },
  chat(u, rv, P, S, dt, close) {
    if (!close || !rv.n[0]) return;
    const mb = q4.set(rv.n[1], 1.22, rv.n[2]);   // an elbow on the mailbox: the near hand flat on its top
    const sd = ((mb.x - S.pos.x) * bL.x + (mb.z - S.pos.z) * bL.z) > 0 ? -1 : 1;
    reach(S, sd, mb, q2.copy(bF).addScaledVector(bL, -sd * 0.3), q3.copy(UP).multiplyScalar(-1).addScaledVector(bL, sd * 0.2), 0.3, 0.9);
  },
  groc(u, rv, P, S, dt, close) {
    const on = rv.n[0] >= 2;
    if (on && !P.bagR) { P.bagR = inHand(u, A.carryMesh('groceries'), 'RightHand', [0, 0.06, 0.0], [0, 0, 0]); P.bagL = inHand(u, A.carryMesh('groceries'), 'LeftHand', [0, 0.06, 0.0], [0, 0, 0]); }
    if (!on && P.bagR) { drop(P.bagR); drop(P.bagL); P.bagR = P.bagL = null; }
    if (on) {   // the bags hang plumb from the fists, arms a little out from the sides
      for (const [k, sd] of [['bagR', 1], ['bagL', -1]]) { const b = P[k]; if (!b) continue; b.visible = true; const par = b.parent; par.updateWorldMatrix(true, false); par.getWorldQuaternion(qq); b.quaternion.copy(qq.invert()); b.rotateY(S.yaw + 0.35 * sd); }
      if (close) for (const sd of [1, -1]) { const p = q4.copy(bp(S, sd > 0 ? 'RightShoulder' : 'LeftShoulder', q4)).addScaledVector(UP, -0.56).addScaledVector(bL, -sd * 0.12).addScaledVector(bF, 0.02); reach(S, sd, p, q2.copy(UP).multiplyScalar(-1).addScaledVector(bF, 0.2), q3.copy(bF), 1, 0.85); }
    }
  },
  wash(u, rv, P, S, dt, close) {
    const sp = show(P.sponge ||= inHand(u, spongeMesh(), 'RightHand', [0, 0.08, 0.04], [0, 0, 0]));
    void sp;
    if (!close) return;
    if (rv.n[0]) {   // circles on the car's side, at door height
      const a = C.t * 4.2, c = q4.copy(S.pos).addScaledVector(bF, 0.5).addScaledVector(bL, -0.05); c.y = (S.pos.y || 0) + 0.95 + Math.sin(a) * 0.11; c.addScaledVector(bL, Math.cos(a) * 0.15);
      reach(S, 1, c, q2.copy(bF).addScaledVector(UP, 0.4), q3.copy(UP), 0.6, 1);
      const l = q5.copy(S.pos).addScaledVector(bF, 0.48).addScaledVector(bL, 0.32); l.y = (S.pos.y || 0) + 1.15; reach(S, -1, l, q2.copy(bF).addScaledVector(UP, 0.6), q3.copy(UP), 0.1, 0.7);   // the other hand flat on the roof
      bend(S, 0.05, 0.04, 0);
    } else if (rv.n[1]) { const d = q4.copy(S.pos).addScaledVector(bF, 0.45); d.y = 0.3; reach(S, 1, d, q2.copy(UP).multiplyScalar(-1).addScaledVector(bF, 0.3), q3.copy(bF), 0.6, 0.9); }
  },
  bbq(u, rv, P, S, dt, close) {
    const spat = show(P.spat ||= inHand(u, A.spatulaMesh(), 'RightHand', [0, 0.07, 0.02], [1.3, 0, 0]));
    void spat;
    if (!close) return;
    const fl = rv.n[0] ? Math.sin(C.t * 9) * 0.06 : 0;   // the spatula under a patty, over, down
    const g = q4.copy(S.pos).addScaledVector(bF, 0.55).addScaledVector(bL, -0.05); g.y = (S.pos.y || 0) + 0.86 + Math.max(0, fl);
    reach(S, 1, g, q2.copy(bF).addScaledVector(UP, -0.3), q3.copy(bL), 0.85, 0.9);
    const l = q5.copy(bp(S, 'LeftShoulder', q5)).addScaledVector(UP, -0.35).addScaledVector(bF, 0.25); reach(S, -1, l, q2.copy(bF).addScaledVector(UP, -0.4), q3.copy(UP), 0.4, 0.4);   // a beer in the other... a hand on the hip
  },
  porch(u, rv, P, S, dt, close) { sitProps(u, rv, P, S, close, 1); },
  paper(u, rv, P, S, dt, close) { sitProps(u, rv, P, S, close, rv.n[0] === 2 ? 2 : rv.n[0] === 1 ? 3 : 0); },
  trash(u, rv, P, S, dt, close) {
    if (rv.n.length >= 4) {   // dragging the bin
      const bin = show(P.bin ||= (() => { const o = binMesh(rv.n[4] !== 1); A.X.scene.add(o); return o; })());
      const [x, z, yaw, tilt] = rv.n; bin.position.set(x, gY(x, z), z); bin.rotation.set(0, yaw, 0); bin.rotateOnAxis(UP, 0); bin.rotateX(-tilt * 0.55);
      if (close && tilt > 0.05) { bin.updateMatrixWorld(true); twoHands(S, gw.copy(bin.userData.grip[0]).applyMatrix4(bin.matrixWorld), gw2.copy(bin.userData.grip[1]).applyMatrix4(bin.matrixWorld), 1, 0.3); }
      loopNear(P, 'snd', 'act/mp_skate', bin.position, S.speed > 0.2, { gain: 0.25, rate: 0.55, ref: 2, near: 25 });
    } else { if (P.bin) { drop(P.bin); P.bin = null; } if (P.snd) { P.snd.stop(); P.snd = null; } sitProps(u, rv, P, S, close, rv.n[0] ? 1 : 0); }
  },
  deliv(u, rv, P, S, dt, close) {
    if (rv.uni && !P.uni) { P.uni = true; if (A.outfit) A.outfit(u, 0x5a3e22, 0x4a3420); }
    const on = !!rv.n[0];
    const bx = P.box ||= (() => { const o = boxMesh(1); A.X.scene.add(o); return o; })(); bx.visible = on;
    if (!on) return;
    const c = q4.copy(bp(S, 'Spine1', q4)).addScaledVector(bF, 0.3); c.y -= 0.12; bx.position.copy(c); bx.rotation.set(0, S.yaw, 0);
    if (close) { reach(S, 1, q5.copy(c).addScaledVector(bL, -0.2).addScaledVector(UP, -0.08), q2.copy(bF).addScaledVector(bL, 0.5), q3.copy(UP), 0.4, 1); reach(S, -1, q6.copy(c).addScaledVector(bL, 0.2).addScaledVector(UP, -0.08), q2.copy(bF).addScaledVector(bL, -0.5), q3.copy(UP), 0.4, 1); }
  },
  pray(u, rv, P, S, dt, close) {
    if (!close) return;
    const c = q4.copy(bp(S, 'Spine2', q4)).addScaledVector(bF, 0.24).addScaledVector(UP, 0.08);
    reach(S, 1, c.clone().addScaledVector(bL, -0.015), q2.copy(UP).addScaledVector(bF, 0.25), q3.copy(bF).multiplyScalar(-1), 0.15, 1);
    reach(S, -1, c.clone().addScaledVector(bL, 0.015), q2.copy(UP).addScaledVector(bF, 0.25), q3.copy(bF).multiplyScalar(-1), 0.15, 1);
    addTurn(S.B.Head, bL, 0.35);
  },
  cry(u, rv, P, S, dt, close) {   // (the host: people.js's sitting and 'face' pose; a client draws it here)
    if (!close || !isClient()) return;
    clientSit(S, q4.copy(S.pos).setY(gY(S.pos.x, S.pos.z) + 0.1), 0.42);
    for (const sd of [1, -1]) { const f = q5.copy(bp(S, 'Head', q5)).addScaledVector(bF, 0.1).addScaledVector(bL, -sd * 0.04).addScaledVector(UP, -0.02); reach(S, sd, f, q2.copy(UP).addScaledVector(bF, -0.3), q3.copy(bL).multiplyScalar(sd), 0.3, 0.9); }
    addTurn(S.B.Head, bL, 0.3);
  },
  hug(u, rv, P, S, dt, close) {
    const m = A.PPL.list[rv.n[0]]; if (!close || !m || !m.s) return;
    const mS = m.s, mf = q6.set(Math.sin(mS.yaw), 0, Math.cos(mS.yaw)), ml = V(Math.cos(mS.yaw), 0, -Math.sin(mS.yaw));
    const back = q4.copy(bp(mS, 'Spine2', q4)).addScaledVector(mf, -0.12);
    for (const sd of [1, -1]) { const p = back.clone().addScaledVector(ml, sd * 0.12 * (u.i % 2 ? 1 : -1)).addScaledVector(UP, (u.i % 2 ? 0.1 : -0.06)); reach(S, sd, p, q2.copy(bL).multiplyScalar(sd).addScaledVector(bF, 0.4), q3.copy(UP), 0.6, 0.95); }
    addTurn(S.B.Head, UP, 0.35 * (u.i % 2 ? 1 : -1));
  },
  argue() { },
  help(u, rv, P, S, dt, close) {   // an arm round their waist
    const m = A.PPL.list[rv.n[0]]; if (!close || !m || !m.s) return;
    const w = q4.copy(bp(m.s, 'Spine', q4)).addScaledVector(V(Math.sin(m.s.yaw), 0, Math.cos(m.s.yaw)), -0.12);
    reach(S, -1, w, q2.copy(bL).addScaledVector(bF, 0.3), q3.copy(UP), 0.6, 0.9);
  },
  hurt(u, rv, P, S, dt, close) {   // an arm over their shoulders, the other hand to the wound
    const m = A.PPL.list[rv.n[0]]; if (!close || !m || !m.s) return;
    const sh = q4.copy(bp(m.s, 'RightShoulder', q4)).addScaledVector(UP, 0.06);
    reach(S, 1, sh, q2.copy(bL).multiplyScalar(-1).addScaledVector(UP, -0.4), q3.copy(bF), 0.7, 0.95);
    const wnd = q5.copy(bp(S, 'Spine', q5)).addScaledVector(bF, 0.16).addScaledVector(bL, 0.1); reach(S, -1, wnd, q2.copy(bL).multiplyScalar(-1).addScaledVector(UP, -0.3), q3.copy(UP), 0.5, 0.8);
    bend(S, 0.1, 0.08, 0);
  },
  board(u, rv, P, S, dt, close) {
    const hm = show(P.hammer ||= inHand(u, hammerMesh(), 'RightHand', [0, 0.05, 0.03], [1.5, 0, 0]));
    void hm;
    if (close && rv.n[0]) { const l = q4.copy(S.pos).addScaledVector(bF, 0.42).addScaledVector(bL, 0.25); l.y = (S.pos.y || 0) + 1.25; reach(S, -1, l, q2.copy(UP).addScaledVector(bL, 0.3), q3.copy(bL), 0.2, 0.9); }   // the other hand holding the plank up
  },
  loot(u, rv, P, S, dt, close) { POST.deliv(u, rv, P, S, dt, close); },
  wave(u, rv, P, S, dt, close) {   // at the window: both hands up, waving
    if (!close) return;
    const k = Math.sin(C.t * 7 + u.i) * 0.12;
    for (const sd of [1, -1]) { const p = q4.copy(bp(S, sd > 0 ? 'RightShoulder' : 'LeftShoulder', q4)).addScaledVector(UP, 0.45).addScaledVector(bL, -sd * (0.16 + k * sd)).addScaledVector(bF, 0.12); reach(S, sd, p, q2.copy(UP).addScaledVector(bL, -k * 3 * sd), q3.copy(bL).multiplyScalar(sd), 0.05, 1); }
  },
};
const qq = new THREE.Quaternion();
// sat on the porch chair: a mug in the left hand (to the mouth for a sip), or the paper open in both hands
// a client's copy of sitting down (the host's comes from people.js sitPose): hips onto the seat, knees out, feet down
function clientSit(S, seat, feet = 0.08) {
  hipsTo(S, seat, 1); bend(S, 0.05, 0.05, 0);
  for (const sd of [1, -1]) { const ft = q6.copy(seat).addScaledVector(bF, feet + 0.22).addScaledVector(bL, -sd * 0.14); ft.y = gY(ft.x, ft.z) + 0.08; legTo(S, sd, ft.clone(), 1, q5.copy(bF).addScaledVector(UP, 0.6)); }
}
function sitProps(u, rv, P, S, close, mode) {
  if (close && isClient() && rv.n[2]) { const st = q4.copy(S.pos).addScaledVector(bF, -0.78); st.y = (S.pos.y || 0) + 0.12 + 0.44 + 0.1 - 0.12; clientSit(S, st.clone(), 0.5); frame(S); }
  const mug = mode === 1, paper = mode === 2, rolled = mode === 3;
  if (mug && !P.mug) P.mug = inHand(u, mugMesh(), 'LeftHand', [0, 0.07, 0.04], [0, 0, 0]);
  if (P.mug) { P.mug.visible = mug; if (mug) { const par = P.mug.parent; par.updateWorldMatrix(true, false); par.getWorldQuaternion(qq); P.mug.quaternion.copy(qq.invert()); } }
  if (rolled && !P.roll) P.roll = inHand(u, paperRolled(), 'RightHand', [0, 0.07, 0.02], [0, 0, 0]);
  if (P.roll) P.roll.visible = rolled;
  if (paper && !P.paper) { P.paper = paperOpen(); A.X.scene.add(P.paper); }
  if (P.paper) P.paper.visible = paper;
  if (!close) return;
  if (mug) {
    const sip = clamp(rv.n[1] || 0, 0, 1.6), k = sip > 0 ? Math.sin(clamp((1.6 - sip) / 1.6, 0, 1) * Math.PI) : 0;
    const rest = q4.copy(bp(S, 'LeftUpLeg', q4)).addScaledVector(bF, 0.3).addScaledVector(UP, 0.1);
    const mouth = q5.copy(bp(S, 'Head', q5)).addScaledVector(bF, 0.13).addScaledVector(UP, -0.05).addScaledVector(bL, 0.02);
    rest.lerp(mouth, k);
    reach(S, -1, rest, q2.copy(bL).multiplyScalar(-1).addScaledVector(UP, 0.2), q3.copy(UP).addScaledVector(bF, -0.2 * k), 0.95, 0.9);
    if (k > 0.3) addTurn(S.B.Head, bL, -0.15 * k);
  }
  if (paper) {   // the paper up in front of the chest, both hands at its outer edges; a page turning now and then
    const c = q4.copy(bp(S, 'Spine2', q4)).addScaledVector(bF, 0.38).addScaledVector(UP, 0.02);
    P.paper.position.copy(c); P.paper.rotation.set(-0.35, S.yaw, 0, 'YXZ');
    const turnK = clamp(rv.n[1] || 0, 0, 1.6) > 0 ? Math.sin(clamp((1.6 - rv.n[1]) / 1.2, 0, 1) * Math.PI) : 0;
    P.paper.children[1].rotation.y = -0.18 - turnK * 2.2;
    for (const sd of [1, -1]) { const e = q5.copy(c).addScaledVector(bL, -sd * 0.27).addScaledVector(UP, -0.05); reach(S, sd, e, q2.copy(UP).addScaledVector(bF, 0.25), q3.copy(bF).multiplyScalar(-1), 0.5, 0.95); }
    addTurn(S.B.Head, bL, 0.18);
  }
}

// ---------------------------------------------------------------- shared bits: smoke, the ice cream van, the window wavers, the net
export function tick(dt) {
  if (dead || !A) return;
  try {
    const cam = A.X.camera, client = isClient();
    smokeStep(dt, cam);
    iceStep(dt, cam);
    looseDogs(dt);
    if (!client) { wavers(dt); netOut(dt); }
  } catch (e) { fail(e); }
}
function smokeStep(dt, cam) {
  for (const S2 of R.smoke) {
    const s = S2.site; if (!s || !s.mesh) continue;
    const d = cam.position.distanceTo(s.mesh.position); const on = d < 70;
    S2.t -= dt;
    if (on && S2.t <= 0 && S2.sp.length < (tier() >= 2 ? 5 : 9)) { S2.t = rnd(0.35, 0.6); const sp = new THREE.Sprite(mats().smoke.clone()); sp.position.set(s.x + rnd(-0.08, 0.08), 0.85, s.z + rnd(-0.08, 0.08)); sp.scale.setScalar(0.25); sp.userData.age = 0; A.X.scene.add(sp); S2.sp.push(sp); }
    for (let i = S2.sp.length - 1; i >= 0; i--) {
      const sp = S2.sp[i], a = sp.userData.age += dt;
      sp.position.y += dt * (0.45 + a * 0.05); sp.position.x += dt * 0.22; sp.position.z += dt * 0.08 * Math.sin(a * 2 + i);
      sp.scale.setScalar(0.25 + a * 0.32); sp.material.opacity = Math.max(0, 0.42 * (1 - a / 4.5)); sp.material.rotation += dt * 0.3;
      if (a > 4.5 || !on) { drop(sp); sp.material.dispose(); S2.sp.splice(i, 1); }
    }
    // the sizzle (the cook's own loop)
    loopNear(S2, 'snd', 'act/mp_sizzle', V(s.x, 0.8, s.z), on && A.PPL.phase === 'calm', { gain: 0.22, ref: 2, near: 22 });
  }
}
// the ice cream van: heard, not seen — somewhere a few streets away, coming and going, playing its tune
const TUNE = [[67, 0.25], [64, 0.25], [64, 0.5], [67, 0.25], [69, 0.25], [67, 0.25], [64, 0.25], [62, 0.5], [62, 0.25], [64, 0.25], [65, 0.25], [64, 0.25], [62, 0.25], [60, 0.75]];
function iceStep(dt, cam) {
  const w = W(); if (!w || w.mapId !== 'maple' || A.X.G.phase !== 'calm' || A.X.G.state !== 'play') { stopIce(); return; }
  if (!R.ice) { if ((C.t || 0) < (R.iceT || 0)) return; R.ice = { t: 0, a: rnd(0, 6.28), dur: rnd(40, 60), next: 0, n: 0 }; }
  const I = R.ice; I.t += dt; I.a += dt * 0.035;
  const r = A.X.SND.raw && A.X.SND.raw(); if (!r) return;
  // where it is: on a ring of streets ~70 m out from you
  const P = A.X.P(), px = P ? P.s.pos.x : 0, pz = P ? P.s.pos.z : 0, x = clamp(px + Math.cos(I.a) * 70, -98, 98), z = clamp(pz + Math.sin(I.a) * 70, -98, 98);
  if (I.t > I.dur) { stopIce(); R.iceT = C.t + rnd(160, 260); return; }
  if (C.t < I.next) return;
  const ctx = r.ctx, t0 = ctx.currentTime + 0.05, fade = Math.min(1, I.t / 6, (I.dur - I.t) / 6);
  const pn = ctx.createPanner(); pn.panningModel = 'equalpower'; pn.distanceModel = 'inverse'; pn.refDistance = 12; pn.rolloffFactor = 1; if (pn.positionX) { pn.positionX.value = x; pn.positionY.value = 2; pn.positionZ.value = z; } else pn.setPosition(x, 2, z);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; pn.connect(r.out); lp.connect(pn);
  let t = t0;
  for (const [m, d] of TUNE) {   // a music box: a bright sine with a quick decay, a little out of tune like the real ones
    const f = 440 * Math.pow(2, (m - 69) / 12) * 2 * (1 + (Math.random() - 0.5) * 0.004);
    for (const [k, g] of [[1, 0.09], [2, 0.03], [3.01, 0.012]]) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * k; const e = ctx.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(g * fade, t + 0.008); e.gain.exponentialRampToValueAtTime(0.0001, t + d * 1.6 + 0.1); o.connect(e); e.connect(lp); o.start(t); o.stop(t + d * 1.6 + 0.15); }
    t += d * 0.62;
  }
  I.next = C.t + (t - t0) + rnd(1.5, 3); I.n++;
  // the kids hear it
  if (I.n === 1) for (const u of R.list) if (u.kid && u.alive && !u.bubble && Math.random() < 0.7) { const uu = u; A.later(() => uu.alive && uu.rt && uu.say(pick(['ICE CREAM TRUCK!', 'Mom! The ice cream truck!', 'Can we get ice cream? Pleeease?']), 2.4), rnd(0.5, 2)); }
}
function stopIce() { R.ice = null; }
function looseDogs(dt) {   // a dog let go of in the panic: off at a gallop, barking, gone round a corner
  for (let i = R.loose.length - 1; i >= 0; i--) {
    const L = R.loose[i], d = L.d, p = d.root.position; L.t += dt;
    const nx = p.x + Math.sin(L.a) * 5 * dt, nz = p.z + Math.cos(L.a) * 5 * dt;
    if (walk(nx, nz)) { p.x = nx; p.z = nz; } else L.a += rnd(1, 2.5);
    p.y = gY(p.x, p.z); d.root.rotation.y += wrapPi(L.a - d.root.rotation.y) * Math.min(1, dt * 6);
    d.animate(dt, { pose: 'stand', speed: 5, turn: 0, happy: 0, pant: 1 });
    if (L.t > 2 && Math.random() < dt * 0.4 && DOGM) DOGM.DOG_SFX.bark(p.clone(), 2, 1, 0.8);
    if (L.t > 14) { d.dispose(); R.loose.splice(i, 1); }
  }
}
// people hiding indoors near you after noon: at the front window, waving for help
function wavers(dt) {
  const G0 = A.X.G, w = W(); if (!w || A.PPL.phase === 'calm' || G0.state !== 'play') { for (const u of R.wavers.keys()) unWave(u); return; }
  R.waveT = (R.waveT || 0) - dt;
  const P = A.X.P(); if (!P) return;
  if (R.waveT <= 0) {
    R.waveT = 1.0;
    for (const [u, Wv] of R.wavers) { const d = Math.hypot(P.s.pos.x - Wv.x, P.s.pos.z - Wv.z); if (!u.gone || !u.inHouse || !u.alive || d > 34 || A.nearestZombie(u, 4)) unWave(u); }
    if (R.wavers.size < (tier() >= 2 ? 1 : 2)) for (const h of w.houses) {
      const u = h.occupied; if (!u || !u.gone || u.inHouse !== h || !u.alive || u.zu || R.wavers.has(u) || h.store || u.kid && Math.random() < 0.5) continue;
      const [fx, fz] = HL(h, 3.4, 12); const d = Math.hypot(P.s.pos.x - fx, P.s.pos.z - fz); if (d > 26) continue;
      const [x, z] = HL(h, 3.4, 4.62), yaw = HY(h, 0);
      R.wavers.set(u, { x, z, yaw, h, t: 0 }); u.rv = { k: K.wave, sc: u.kid ? KID_SCALE : 1, n: [r2(x), r2(z), r2(yaw)] }; u.rtP ||= {};
      u.s.place(x, z, yaw); u.s.setVisible(true);
      break;
    }
  }
  for (const [u, Wv] of R.wavers) {
    Wv.t += dt; const S = u.s; S.yaw = S.aimYaw = Wv.yaw; S.pivot.rotation.y = Wv.yaw; S.update(dt, { face: Wv.yaw });
    S.pos.x = Wv.x; S.pos.z = Wv.z;
    if (!S.visible) S.setVisible(true);
    post(u, dt, A.X.camera.position.distanceTo(S.pos));
    if (C.t > (Wv.sayT || 0)) { Wv.sayT = C.t + rnd(5, 9); u.say(pick(V_LINES.wave), 2.6); }
  }
}
function unWave(u) { R.wavers.delete(u); if (u.gone) { u.s.setVisible(false); } u.rv = null; cleanProps(u); }
export const waving = () => [...R.wavers.keys()];

// host: what the clients need to draw it all
function netOut(dt) {
  if (!online() || !NETM.isHost()) return;
  R.sendT -= dt; if (R.sendT > 0) return; R.sendT = 0.1;
  const p = {}, ppl = A.PPL.list;
  for (let i = 0; i < ppl.length; i++) { const u = ppl[i]; if (!u.rv || !u.active) continue; p[i] = [u.rv.k, r2(u.rv.sc || 1), u.rv.uni ? 1 : 0, ...u.rv.n.map(v => typeof v === 'number' ? r2(v) : 0)]; }
  const sites = R.sites.map(s => [s.id, SITE_T.indexOf(s.t), r2(s.x), r2(s.z), r2(s.yaw || 0), r2(s.y || 0), r2(s.a || 0)]);
  const wav = [...R.wavers.entries()].map(([u, Wv]) => [ppl.indexOf(u), r2(Wv.x), r2(Wv.z), r2(Wv.yaw)]);
  NETM.shared.rt = { p, s: sites, w: wav, ice: R.ice ? 1 : 0 };
}
// a client: draw the host's routines on our puppets (main.js, after NET.peopleStep)
export function client(dt) {
  if (dead || !A || !NETM) return;
  try {
    const D = NETM.shared && NETM.shared.rt; const ppl = A.PPL.list, cam = A.X.camera;
    smokeStep(dt, cam); iceStep(dt, cam);
    if (!D) { for (const u of ppl) if (u.rv) { cleanProps(u); u.rv = null; } return; }
    // sites
    const seen = new Set();
    for (const e of D.s || []) {
      const [id, ti, x, z, yaw, y, a] = e; seen.add(id); const have = R.clientSites.get(id);
      if (have && have.a === a) continue; if (have) killSite2(have);
      const s = { id, t: SITE_T[ti], x, z, yaw, y, a }; buildSiteVisual(s); R.clientSites.set(id, s);
      if (s.t === 'grill' && !R.smoke.some(q => q.site.id === id)) R.smoke.push({ site: s, sp: [], t: 0 });
    }
    for (const [id, s] of R.clientSites) if (!seen.has(id)) { killSite2(s); R.clientSites.delete(id); R.smoke = R.smoke.filter(q => q.site !== s); }
    // people
    for (let i = 0; i < ppl.length; i++) {
      const u = ppl[i], e = D.p && D.p[i];
      if (!e) { if (u.rv) { cleanProps(u); if (u.rtP && u.rtP.dog) { u.rtP.dog.dispose(); u.rtP.dog = null; } u.rv = null; if (u.s.root.scale.y !== u.scl.y) u.s.root.scale.copy(u.scl); } continue; }
      const k = e[0]; if (u.rv && u.rv.k !== k) cleanProps(u);
      u.rv = { k, sc: e[1], uni: e[2], n: e.slice(3) };
      if (k === K.wave) { u.s.place(e[3], e[4], e[5]); u.s.yaw = e[5]; u.s.pivot.rotation.y = e[5]; u.s.setVisible(true); u.s.update(dt, { face: e[5] }); }
      if (u.s.visible) post(u, dt, cam.position.distanceTo(u.s.pos));
    }
  } catch (e) { fail(e); }
}
function buildSiteVisual(s) {   // (a client: the look, no colliders — the host's world has those)
  const keep = W(); const solid = keep && keep.solid; if (keep) keep.solid = null;
  try { buildSite(s); } finally { if (keep) keep.solid = solid; }
}
// debugging / tests
export function _dbg() { return { list: R.list.map(u => [A.PPL.list.indexOf(u), u.rt ? u.rt.k : u.rtv ? u.rtv.k : null, u.rt ? u.rt.ph : u.rtv ? u.rtv.ph : null, r2(u.s.pos.x), r2(u.s.pos.z)]), sites: R.sites.map(s => [s.t, r2(s.x), r2(s.z)]), wavers: R.wavers.size, ice: !!R.ice, dead }; }
export function _start(kind) { const w = W(); if (!w) return false; const free = A.PPL.list.filter(u => u.active && u.alive && u.role === 'walker' && !u.rt); const used = new Set(R.list.map(u => u.rt && u.rt.h).filter(Boolean)); const houses = w.houses.filter(h => !h.store && h.front && h !== A.X.G.home); return start(kind, { takeHouse: need => { for (const h of houses) { if (used.has(h) || (need && !need(h))) continue; used.add(h); return h; } return null; }, takeU: pred => { const k = free.findIndex(u => !pred || pred(u)); return k < 0 ? null : free.splice(k, 1)[0]; }, carOf: h => { const [dx, dz] = HL(h, 8.6, 4); return w.cars.find(c => !c.hidden && Math.hypot(c.x - dx, c.z - dz) < 4.2) || null; }, used }); }
export function _vign(u, k, mate) { if (k === 'hug' || k === 'argue') { const L = pick(V_LINES[k]); startV(u, k, { mate, lines: L, lead: true }); startV(mate, k, { mate: u, lines: L, lead: false }); } else if (k === 'help') { const h = nearestHouse(mate.s.pos.x, mate.s.pos.z, u); startV(u, 'help', { mate, h }); startV(mate, 'hurt', { mate: u, h }); } else if (k === 'board') startV(u, 'board', { h: nearestHouse(u.s.pos.x, u.s.pos.z, u, true) }); else startV(u, k, {}); }
