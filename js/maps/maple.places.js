// Zombie_Apocalypse — [content] MAPLE HOLLOW'S BIG PLACES: the police station, the hospital and the high school.
// Three enterable landmark buildings on the open land behind the houses (NE, SW and SE blocks), built with the map
// kit K (merged boxes, instanced props, real colliders) and the shared designed-prop library (decor.js).
//   POLICE STATION (NE)  front desk + bullet-proof reception window, bullpen, booking, three cells (one still locked,
//                        somebody in it), a locker room and the ARMORY behind a card-locked steel door. The card is on
//                        a dead-but-walking officer (riot gear) somewhere inside. A cruiser in the lot out front.
//   HOSPITAL (SW)        reception + waiting room, the ER ward (beds, curtains, monitors, drips), a pharmacy full of
//                        meds, the trauma room off the ambulance bay (canopy, an ambulance), X-ray and supply rooms.
//                        Its patients are still in there.
//   HIGH SCHOOL (SE)     four classrooms (desks, chalkboards), a science room, the cafeteria (servery, kitchen,
//                        tables), a corridor of lockers to search, the teachers' lounge and a full-height gym.
// Hooked in from world.js buildMaple() (one line, [content]); everything else lives here. It also:
//   - adds the armory door to world.gates (main.js's keycard prompt + the backpack's "Use" on the card open it)
//   - names the three on the compass (an overlay on #compass) and in world.mapInfo.names / world.landmarks
//   - runs a little per-frame tick (wrapped round world.update): the dead inside, the cop's card, the re-lock on a new run
// Phones (C.mobile / world.low): fewer desks, chairs, lockers and zombies; the same rooms.
import * as THREE from 'three';
import { decor, frame, rng, P2, rgb } from './decor.js';
import { hospitalBed, officeChair, bunk, toiletSink } from './prison.kit.js';
import { ITEMS } from '../loot.js';
import { C } from '../state.js';

const S = P2;
const PI = Math.PI, HP = PI / 2;
export const PLACES = [];   // { id, name, short, x, z, hw, hd, yaw, spots: [[lx, lz, opts]] }
let BUILT = false;

// ================================================================ materials (tiling, world-UV) + the atlas
function ctexR(K, w, h, fn) { const t = K.ctex(w, h, fn); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
function mats(K) {
  const M = K.MAT, T = K.TILE, std = K.std, add = (k, m, t = 1) => { if (!M[k]) { M[k] = m; T[k] = t; } return M[k]; };
  // vinyl composition tile (school): 30 cm squares, off-white with chips, a muted accent tile on a regular grid, wax sheen  [design] (no random blue scatter)
  add('mhVCT', std({ map: ctexR(K, 256, 256, (g, w, h) => { const r = rng(21), n = 8, s = w / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = r(), c = (i % 4 === 0 && j % 4 === 0) ? [168, 150, 128] : k < 0.1 ? [214, 210, 198] : [228, 222, 208]; g.fillStyle = rgb(c, 0.96 + r() * 0.06); g.fillRect(i * s, j * s, s, s); S.speck(g, i * s, j * s, s, s, 60, [rgb(c, 0.8, 0.6), rgb(c, 1.12, 0.6)], r, 1.6); g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(i * s, j * s, s, 1); g.fillRect(i * s, j * s, 1, s); } }), roughness: 0.32 }), 2.4);
  // hospital sheet vinyl: pale blue-grey, fine speckle, a welded seam every 2 m
  add('mhVinyl', std({ map: ctexR(K, 256, 256, (g, w, h) => { const r = rng(22); g.fillStyle = '#c4ccd0'; g.fillRect(0, 0, w, h); S.speck(g, 0, 0, w, h, 5000, ['rgba(90,104,112,0.35)', 'rgba(240,244,246,0.5)', 'rgba(150,160,168,0.4)'], r, 1.4); g.fillStyle = 'rgba(80,90,96,0.35)'; g.fillRect(0, 0, w, 1.5); }), roughness: 0.28 }), 2);
  // terrazzo (police lobby): chips of stone in a grey matrix, brass divider strips
  add('mhTerrazzo', std({ map: ctexR(K, 256, 256, (g, w, h) => { const r = rng(23); g.fillStyle = '#9c9890'; g.fillRect(0, 0, w, h); S.speck(g, 0, 0, w, h, 2600, ['#d8d4cc', '#5a5650', '#b8a890', '#ece8e0', '#7a6a58'], r, 3.2); g.fillStyle = 'rgba(176,140,70,0.7)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h); }), roughness: 0.22 }), 1.6);
  // gym floor: narrow maple strips, lacquered
  add('mhGym', std({ map: ctexR(K, 256, 256, (g, w, h) => { const r = rng(24), n = 16, s = h / n; for (let j = 0; j < n; j++) { let x = -r() * 120; while (x < w) { const L = 60 + r() * 110; g.fillStyle = rgb([206, 164, 112], 0.9 + r() * 0.16); g.fillRect(x, j * s, L, s); g.fillStyle = 'rgba(80,50,20,0.25)'; g.fillRect(x, j * s, 1, s); x += L; } g.fillStyle = 'rgba(70,44,20,0.3)'; g.fillRect(0, j * s, w, 1); } for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(120,80,40,${0.05 + r() * 0.06})`; g.fillRect(r() * w, r() * h, 6 + r() * 30, 1); } }), roughness: 0.25 }), 2.2);
  // painted concrete block (interiors): 40 × 20 cm blocks, glossy paint over the bond
  const block = (base, seed) => ctexR(K, 256, 256, (g, w, h) => { const r = rng(seed); g.fillStyle = rgb(base, 0.86); g.fillRect(0, 0, w, h); const bw = w / 3, bh = h / 6; for (let j = 0; j < 6; j++) for (let i = -1; i < 4; i++) { const x = i * bw + (j % 2 ? bw / 2 : 0); g.fillStyle = rgb(base, 0.97 + r() * 0.05); g.fillRect(x + 2, j * bh + 2, bw - 4, bh - 4); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x + 2, j * bh + 2, bw - 4, 2); } S.speck(g, 0, 0, w, h, 900, [rgb(base, 0.88, 0.4), rgb(base, 1.08, 0.4)], r, 1.2); });
  // [design] painted block for the big rooms, one texture = 4.8 m of wall (world-UV from the floor up): warm off-white
  // 40 x 20 cm block with soft, shallow joints, a dark rubber cove base at the floor, a painted stripe at 1.05-1.2 m,
  // a faint grime band low down (it read as glossy bathroom tile). The pattern repeats above 4.8 m only in the gym.
  const room = (base, stripe, seed) => ctexR(K, 1024, 1024, (g, w, h) => { const r = rng(seed), px = h / 4.8, yy = m => h - m * px;   // (canvas y from the top: the floor is at the bottom edge)
    g.fillStyle = rgb(base, 0.9); g.fillRect(0, 0, w, h); const bw = w / 12, bh = h / 24;
    for (let j = 0; j < 24; j++) for (let i = -1; i < 13; i++) { const x = i * bw + (j % 2 ? bw / 2 : 0), y = j * bh; g.fillStyle = rgb(base, 0.985 + r() * 0.03); g.fillRect(x + 2, y + 2, bw - 3, bh - 3); g.fillStyle = 'rgba(0,0,0,0.035)'; g.fillRect(x + 2, y + bh - 3, bw - 3, 1.5); }
    S.speck(g, 0, 0, w, h, 9000, [rgb(base, 0.9, 0.35), rgb(base, 1.05, 0.35)], r, 1.4);
    { const gr = g.createLinearGradient(0, yy(0.9), 0, yy(0)); gr.addColorStop(0, 'rgba(90,80,64,0)'); gr.addColorStop(1, 'rgba(90,80,64,0.12)'); g.fillStyle = gr; g.fillRect(0, yy(0.9), w, 0.9 * px); }
    g.fillStyle = rgb(stripe); g.fillRect(0, yy(1.2), w, 0.15 * px); g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(0, yy(1.2), w, 2);
    g.fillStyle = '#3a3a3c'; g.fillRect(0, yy(0.11), w, 0.11 * px); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(0, yy(0.11), w, 2); });
  add('mhCinder', std({ map: room([226, 218, 198], [128, 36, 34], 25), roughness: 0.62 }), 4.8);
  add('mhCinderB', std({ map: room([214, 222, 224], [52, 104, 150], 26), roughness: 0.6 }), 4.8);
  add('mhCinderG', std({ map: block([206, 214, 196], 27), roughness: 0.5 }), 1.2);
  // tan face brick (police), white render with panel joints (hospital)
  // [design] real brick size: 1.6 m of wall = 8 bricks across (20 cm) × 24 courses (6.7 cm), each brick its own shade
  // of buff with a few dark-fired headers, recessed mortar (shadowed under each course), a little grime low down
  add('mhBrickTan', std({ map: ctexR(K, 512, 512, (g, w, h) => { const r = rng(28); g.fillStyle = '#8c8478'; g.fillRect(0, 0, w, h); S.speck(g, 0, 0, w, h, 2500, ['rgba(60,56,50,0.35)', 'rgba(200,196,186,0.3)'], r, 1.2); const nx = 8, ny = 24, bw = w / nx, bh = h / ny; for (let j = 0; j < ny; j++) for (let i = -1; i <= nx; i++) { const x = i * bw + (j % 2 ? bw / 2 : 0), y = j * bh, k = r(), c = k < 0.08 ? [150, 118, 86] : k < 0.2 ? [210, 182, 140] : [192, 164, 124]; g.fillStyle = rgb(c, 0.86 + r() * 0.2); g.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3.5); g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(x + 1.5, y + bh - 3.5, bw - 3, 1.5); g.fillStyle = 'rgba(255,248,230,0.12)'; g.fillRect(x + 1.5, y + 1.5, bw - 3, 1); S.speck(g, x + 2, y + 2, bw - 4, bh - 5, 10, ['rgba(90,60,40,0.35)', 'rgba(255,240,220,0.3)'], r, 1.2); } }), roughness: 0.86 }), 1.6);
  // [design] the trims that make the civic buildings read as architecture: buff precast (piers, lintels, bands), a dark
  // granite water table, and the galvanised grey of the rooftop units
  add('mhPrecast', std({ map: ctexR(K, 256, 256, (g, w, h) => { const r = rng(32); g.fillStyle = '#cfc8b8'; g.fillRect(0, 0, w, h); S.speck(g, 0, 0, w, h, 5000, ['rgba(120,112,98,0.3)', 'rgba(250,246,236,0.35)', 'rgba(160,150,130,0.3)'], r, 1.4); g.fillStyle = 'rgba(90,84,74,0.4)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h); const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(70,64,54,0.12)'); gr.addColorStop(0.3, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }), roughness: 0.82 }), 1.2);
  add('mhBase', std({ map: ctexR(K, 256, 256, (g, w, h) => { const r = rng(33); g.fillStyle = '#4c4a48'; g.fillRect(0, 0, w, h); S.speck(g, 0, 0, w, h, 6000, ['#2a2826', '#6a6864', '#8a8680', '#3a3836'], r, 1.6); g.fillStyle = 'rgba(20,20,20,0.6)'; g.fillRect(0, 0, 2, h); }), roughness: 0.55 }), 1.2);
  add('mhBand', std({ color: 0x5a6e80, roughness: 0.6 }));
  add('mhHvac', std({ map: ctexR(K, 128, 128, (g, w, h) => { const r = rng(34); g.fillStyle = '#a8adb0'; g.fillRect(0, 0, w, h); for (let y = 6; y < h; y += 8) { g.fillStyle = 'rgba(40,44,48,0.45)'; g.fillRect(0, y, w, 2); g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(0, y + 2, w, 1); } S.speck(g, 0, 0, w, h, 300, ['rgba(120,90,60,0.25)', 'rgba(255,255,255,0.2)'], r, 1.5); g.fillStyle = 'rgba(30,30,30,0.5)'; g.fillRect(0, 0, 2, h); }), roughness: 0.5, metalness: 0.45 }), 1.0);
  add('mhRender', std({ map: ctexR(K, 256, 256, (g, w, h) => { const r = rng(29); g.fillStyle = '#e4e2dc'; g.fillRect(0, 0, w, h); S.speck(g, 0, 0, w, h, 4000, ['rgba(150,148,140,0.25)', 'rgba(255,255,255,0.4)'], r, 1.3); g.fillStyle = 'rgba(110,110,104,0.45)'; g.fillRect(0, h - 2, w, 2); g.fillRect(w - 2, 0, 2, h); const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(90,86,70,0.12)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }), roughness: 0.8 }), 3);
  add('mhPanel', new THREE.MeshStandardMaterial({ color: 0xf4f6f8, emissive: 0xf2f6ff, emissiveIntensity: 1.1, roughness: 0.6 }));
  add('mhBars', std({ color: 0x3c4246, roughness: 0.42, metalness: 0.65 }));
  add('mhNavy', std({ color: 0x1c2434, roughness: 0.9 }));
  add('mhBlueP', std({ color: 0x2a5a9a, roughness: 0.45 }));
  add('mhOrangeP', std({ color: 0xd8742a, roughness: 0.45 }));
  add('mhGreenP', std({ color: 0x3f7a52, roughness: 0.5 }));
  add('mhLam', std({ color: 0xd8ccb0, roughness: 0.45 }));
  add('mhRedCross', std({ color: 0xc81e1e, emissive: 0xc81e1e, emissiveIntensity: 0.35, roughness: 0.5 }));
  add('mhCurtain', std({ map: ctexR(K, 128, 256, (g, w, h) => { g.fillStyle = '#a8c8c0'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x++) { g.fillStyle = `rgba(0,0,0,${0.06 + 0.08 * Math.abs(Math.sin(x * 0.2))})`; g.fillRect(x, 0, 1, h); } g.fillStyle = 'rgba(255,255,255,0.35)'; for (let y = 0; y < h; y += 32) for (let x = (y / 32 % 2) * 16; x < w; x += 32) g.fillRect(x, y, 6, 6); }), roughness: 0.95, side: THREE.DoubleSide }), 1);
  add('mhMat', std({ color: 0x2a4a8a, roughness: 0.8 }));
  // pharmacy shelving (world-UV: 1 m square = two shelves of boxed and bottled meds, price strips on the edges)
  add('mhMeds', std({ map: ctexR(K, 256, 256, (g, w, h) => { const r = rng(31); g.fillStyle = '#d8dad6'; g.fillRect(0, 0, w, h); for (let j = 0; j < 2; j++) { const y1 = (j + 1) * h / 2 - 10; let x = 0; g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, j * h / 2, w, 18); while (x < w) { const bw = 12 + r() * 26, bh = 36 + r() * 60; if (r() < 0.1) { x += bw; continue; } const c = [[236, 240, 244], [206, 58, 48], [52, 104, 196], [242, 198, 58], [80, 166, 104], [252, 252, 250], [160, 86, 156], [240, 150, 60]][(r() * 8) | 0]; if (r() < 0.25) { g.fillStyle = rgb([200, 120, 40], 0.9 + r() * 0.2); g.fillRect(x + 2, y1 - bh * 0.7, bw - 4, bh * 0.7); g.fillStyle = '#f4f4f0'; g.fillRect(x + 2, y1 - bh * 0.78, bw - 4, bh * 0.1); g.fillRect(x + 3, y1 - bh * 0.5, bw - 6, bh * 0.25); } else { g.fillStyle = rgb(c, 0.92 + r() * 0.1); g.fillRect(x, y1 - bh, bw - 1, bh); g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(x + 2, y1 - bh * 0.62, bw - 5, bh * 0.2); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x + bw - 3, y1 - bh, 2, bh); } x += bw; } g.fillStyle = '#b8bcc0'; g.fillRect(0, y1, w, 10); g.fillStyle = '#f4f4f0'; for (let k = 0; k < 8; k++) g.fillRect(k * 32 + 4, y1 + 2, 18, 6); } }), roughness: 0.55 }), 1.0);
  add('mhNet', new THREE.MeshBasicMaterial({ color: 0xf0f0ec, wireframe: true }));
  add('mhCourt', new THREE.MeshStandardMaterial({ map: K.ctex(1024, 512, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(30,60,150,0.95)'; g.lineWidth = 6; g.strokeRect(20, 20, w - 40, h - 40); g.beginPath(); g.moveTo(w / 2, 20); g.lineTo(w / 2, h - 20); g.stroke(); g.beginPath(); g.arc(w / 2, h / 2, 70, 0, 7); g.stroke(); g.fillStyle = 'rgba(160,30,30,0.85)'; for (const sd of [0, 1]) { const x0 = sd ? w - 20 - 190 : 20; g.fillRect(x0, h / 2 - 60, 190, 120); g.beginPath(); g.arc(sd ? w - 210 : 210, h / 2, 60, 0, 7); g.stroke(); g.beginPath(); g.arc(sd ? w - 20 : 20, h / 2, 230, sd ? HP : -HP, sd ? PI * 1.5 : HP); g.stroke(); } g.fillStyle = 'rgba(150,30,30,0.9)'; g.beginPath(); g.arc(w / 2, h / 2, 70, 0, 7); g.fill(); g.fillStyle = 'rgba(250,240,220,0.95)'; g.font = 'bold 54px Helvetica'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('HAWKS', w / 2, h / 2); }), transparent: true, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }));
  // the stand-ins the shared prison furniture (hospital beds, bunks, steel toilets) paints with, if this map has none
  add('pSteel', std({ color: 0xb4b8bc, roughness: 0.3, metalness: 0.7 }));
  add('pSheet', std({ color: 0xeceee8, roughness: 0.9 }));
  add('pWool', std({ color: 0x8a96a6, roughness: 0.95 }));
  add('pCinderB', std({ color: 0xc8d4dc, roughness: 0.6 }));
  add('pMat', std({ color: 0x2c4a7a, roughness: 0.6 }));
  add('pBars', M.mhBars);
  add('pIron', std({ color: 0x2a2c2e, roughness: 0.5, metalness: 0.6 }));
  add('pRubber', std({ color: 0x1c1c1c, roughness: 0.9 }));
  return M;
}

// a sign: canvas lettering on a plane (one material per sign: there are a handful)
function signMat(K, draw, w = 1024, h = 256, glow = 0) {
  const t = K.ctex(w, h, draw); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, ...(glow ? { emissive: 0xffffff, emissiveMap: t, emissiveIntensity: glow } : {}) });
}
const label = (g, s, x, y, size, col, font = 'bold', fam = 'Helvetica, Arial, sans-serif', maxW = 0) => S.text(g, s, x, y, size, col, 'center', font, fam, maxW);

const CELLS = [
  ['steel', (g, w, h, r) => S.brushed(g, 0, 0, w, h, r), { rough: 0.32, metal: 0.75 }],
  ['white', (g, w, h, r) => { g.fillStyle = '#e8e6e0'; g.fillRect(0, 0, w, h); S.speck(g, 0, 0, w, h, 300, ['rgba(0,0,0,0.03)', 'rgba(255,255,255,0.1)'], r); }, { rough: 0.3 }],
  // chalkboards: slate green in an aluminium frame, chalk ghosts, today's lesson, the tray
  ['chalk', (g, w, h, r) => chalk(g, w, h, r, ['x² + 5x + 6 = 0', '(x + 2)(x + 3) = 0', 'x = −2, x = −3', 'HW: p.214 #1–19 odd'])],
  ['chalk2', (g, w, h, r) => chalk(g, w, h, r, ['The Causes of WW1', '1. Militarism', '2. Alliances', '3. Imperialism', '4. Nationalism'])],
  // a cork notice board: memos, a duty roster, a WANTED sheet, flyers, push pins
  ['notice', (g, w, h, r) => { g.fillStyle = '#5a4030'; g.fillRect(0, 0, w, h); g.fillStyle = '#b48a5a'; g.fillRect(6, 6, w - 12, h - 12); S.speck(g, 6, 6, w - 12, h - 12, 1400, ['rgba(90,60,30,0.4)', 'rgba(220,180,120,0.4)'], r, 1.6);
    const sheets = [['#f2efe6', 'WANTED'], ['#f4e27a', 'ROSTER'], ['#f2efe6', ''], ['#e8a0a0', 'MISSING'], ['#bde0f4', 'BOLO'], ['#f2efe6', '']];
    sheets.forEach(([c, t], i) => { const x = 14 + (i % 3) * (w - 28) / 3 + r() * 6, y = 14 + Math.floor(i / 3) * (h - 28) / 2 + r() * 8, sw = (w - 28) / 3 - 10, sh = (h - 28) / 2 - 14; g.save(); g.translate(x + sw / 2, y + sh / 2); g.rotate((r() - 0.5) * 0.12); S.paper(g, -sw / 2, -sh / 2, sw, sh, r, c, 6); if (t) label(g, t, 0, -sh * 0.36, sh * 0.13, '#8a1a14'); if (t === 'WANTED' || t === 'MISSING') { g.fillStyle = '#7a7470'; g.fillRect(-sw * 0.22, -sh * 0.22, sw * 0.44, sh * 0.36); } g.fillStyle = ['#d02020', '#2040d0', '#20a040'][i % 3]; g.beginPath(); g.arc(0, -sh / 2 + 5, 4, 0, 7); g.fill(); g.restore(); }); }, { rough: 0.9 }],
  // school lockers: a two-door bank, royal blue, louvres, number plates, latch handles (stretched 1 : 3 on the box)
  ['locker', (g, w, h, r) => { for (const x0 of [0, w / 2]) lockerDoor(g, x0, 0, w / 2, h, r); g.fillStyle = '#0c1424'; g.fillRect(w / 2 - 1, 0, 2, h); }, { rough: 0.42, metal: 0.35 }],
  ['lockerDoor', (g, w, h, r) => lockerDoor(g, 0, 0, w, h, r), { rough: 0.42, metal: 0.35 }],
  ['lockerIn', (g, w, h, r) => { g.fillStyle = '#1c2230'; g.fillRect(0, 0, w, h); g.fillStyle = '#2a3448'; g.fillRect(4, h * 0.18, w - 8, h * 0.02); for (let i = 0; i < 4; i++) { g.fillStyle = ['#c84a2a', '#2a6ac8', '#e8c040', '#3a3a3a'][i]; g.fillRect(8 + i * w * 0.2, h * 0.08, w * 0.16, h * 0.1); } g.fillStyle = '#5a4a3a'; g.fillRect(w * 0.2, h * 0.32, w * 0.6, h * 0.36); g.fillStyle = '#e8e4d8'; g.fillRect(w * 0.25, h * 0.36, w * 0.3, h * 0.12); g.fillStyle = '#2a2a2a'; g.fillRect(w * 0.15, h * 0.82, w * 0.7, h * 0.14); }, { rough: 0.8 }],
  // a gun cabinet: steel frame, glass doors, rifles stood in the rack, a padlocked hasp
  ['gunCab', (g, w, h, r) => { g.fillStyle = '#2a2e30'; g.fillRect(0, 0, w, h); g.fillStyle = '#121416'; g.fillRect(8, 8, w - 16, h - 16); for (let i = 0; i < 5; i++) { const x = 20 + i * (w - 40) / 5 + 6; g.fillStyle = '#1a1a1a'; g.fillRect(x, h * 0.12, 9, h * 0.74); g.fillStyle = '#5a3a22'; g.fillRect(x - 2, h * 0.6, 13, h * 0.26); g.fillStyle = '#3a3a3a'; g.fillRect(x + 8, h * 0.35, 5, h * 0.1); } g.fillStyle = '#5a5e60'; g.fillRect(8, h * 0.86, w - 16, 6); S.glass(g, 10, 10, w / 2 - 12, h - 20, [40, 50, 56], 0.35); S.glass(g, w / 2 + 2, 10, w / 2 - 12, h - 20, [40, 50, 56], 0.35); g.fillStyle = '#c8ccd0'; g.fillRect(w / 2 - 4, h * 0.48, 8, 18); }, { rough: 0.3, metal: 0.5 }],
  // a patient monitor: ECG, SpO2, pressure traces on black (glows)
  ['monitor', (g, w, h, r) => { g.fillStyle = '#d8dad6'; g.fillRect(0, 0, w, h); g.fillStyle = '#050807'; g.fillRect(10, 10, w - 20, h - 40); const tr = (y, col, k) => { g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); for (let x = 14; x < w * 0.7; x += 2) { const t = x / w * 22 * k, v = k === 1 ? ((t % 5) < 0.4 ? -18 * Math.sin((t % 5) / 0.4 * PI) : Math.sin(t) * 1.5) : Math.sin(t) * 7; g.lineTo(x, y + v); } g.stroke(); }; tr(h * 0.25, '#30f060', 1); tr(h * 0.45, '#f0e040', 0.7); tr(h * 0.62, '#40c0ff', 0.5); label(g, '72', w * 0.84, h * 0.24, h * 0.14, '#30f060'); label(g, '97', w * 0.84, h * 0.44, h * 0.12, '#f0e040'); label(g, '118/76', w * 0.84, h * 0.62, h * 0.07, '#40c0ff'); g.fillStyle = '#3a3c3a'; for (let i = 0; i < 5; i++) g.fillRect(16 + i * (w - 32) / 5, h - 24, (w - 32) / 5 - 6, 12); }, { rough: 0.2, glow: 0.9 }],
  // an X-ray lightbox with two films clipped up (chest, hand)
  ['xray', (g, w, h, r) => { g.fillStyle = '#d8dce0'; g.fillRect(0, 0, w, h); g.fillStyle = '#eef4fa'; g.fillRect(8, 8, w - 16, h - 16); for (const [x0, kind] of [[14, 0], [w / 2 + 4, 1]]) { const fw = w / 2 - 18, fh = h - 28; g.fillStyle = '#0c1014'; g.fillRect(x0, 14, fw, fh); g.strokeStyle = 'rgba(220,230,240,0.85)'; g.fillStyle = 'rgba(220,230,240,0.55)'; g.lineWidth = 3; if (!kind) { g.fillRect(x0 + fw * 0.46, 24, fw * 0.08, fh * 0.8); for (let k = 0; k < 7; k++) { g.beginPath(); g.ellipse(x0 + fw / 2, 34 + k * fh * 0.1, fw * 0.36, fh * 0.05, 0, PI * 0.05, PI * 0.95); g.stroke(); } } else { g.fillRect(x0 + fw * 0.3, fh * 0.6, fw * 0.4, fh * 0.3); for (let k = 0; k < 5; k++) g.fillRect(x0 + fw * (0.2 + k * 0.14), fh * (0.18 + (k === 0 ? 0.25 : 0)), fw * 0.06, fh * 0.42); } } }, { rough: 0.3, glow: 0.85 }],
  // pharmacy shelving: rows of boxed and bottled meds with price-strip labels
  ['meds', (g, w, h, r) => { g.fillStyle = '#e8e8e4'; g.fillRect(0, 0, w, h); const rows = 5, rh = h / rows; for (let j = 0; j < rows; j++) { let x = 4; while (x < w - 6) { const bw = 10 + r() * 20, bh = rh * (0.45 + r() * 0.4), c = [[230, 236, 240], [200, 60, 50], [60, 110, 200], [240, 200, 60], [90, 170, 110], [250, 250, 250], [170, 90, 160]][(r() * 7) | 0]; if (r() < 0.12) { x += bw; continue; } g.fillStyle = rgb(c); g.fillRect(x, (j + 1) * rh - 8 - bh, bw - 2, bh); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x + bw - 4, (j + 1) * rh - 8 - bh, 2, bh); g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(x + 2, (j + 1) * rh - 8 - bh * 0.6, bw - 6, bh * 0.18); x += bw; } g.fillStyle = '#b8bcc0'; g.fillRect(0, (j + 1) * rh - 8, w, 8); g.fillStyle = '#f4f4f0'; g.fillRect(0, (j + 1) * rh - 6, w, 4); } }, { rough: 0.6 }],
  // the trophy case: glass, glass shelves, gold cups, a pennant
  ['trophy', (g, w, h, r) => { g.fillStyle = '#4a3020'; g.fillRect(0, 0, w, h); g.fillStyle = '#20242a'; g.fillRect(8, 8, w - 16, h - 16); for (let j = 0; j < 3; j++) { const y = 8 + (j + 1) * (h - 16) / 3; g.fillStyle = 'rgba(200,220,230,0.5)'; g.fillRect(8, y - 4, w - 16, 3); for (let i = 0; i < 4; i++) { const x = 22 + i * (w - 40) / 4, s = 0.6 + r() * 0.5, cup = (h - 16) / 3 * 0.7 * s; g.fillStyle = r() < 0.7 ? '#d8b040' : '#b8bcc0'; g.fillRect(x, y - 8 - cup * 0.3, 18, cup * 0.3); g.beginPath(); g.ellipse(x + 9, y - 8 - cup * 0.55, 12, cup * 0.28, 0, 0, 7); g.fill(); g.fillStyle = '#3a2a1a'; g.fillRect(x - 3, y - 10, 24, 6); } } g.fillStyle = '#b02020'; g.beginPath(); g.moveTo(w * 0.55, 14); g.lineTo(w - 14, 26); g.lineTo(w * 0.55, 38); g.fill(); label(g, 'STATE', w * 0.68, 26, 10, '#fff'); S.glass(g, 8, 8, w - 16, h - 16, [60, 80, 90], 0.18); }, { rough: 0.25 }],
  // the cafeteria menu (a lit board)
  ['menu', (g, w, h, r) => { g.fillStyle = '#1a2a1c'; g.fillRect(0, 0, w, h); label(g, "TODAY'S LUNCH", w / 2, h * 0.12, h * 0.09, '#f4e27a'); ['Chicken nuggets', 'Mashed potatoes', 'Green beans', 'Fruit cup', 'Milk  (choc / white)'].forEach((s, i) => { S.text(g, s, w * 0.08, h * (0.3 + i * 0.13), h * 0.065, '#e8f0e0', 'left'); S.text(g, '$' + (1 + (i % 3) * 0.5).toFixed(2), w * 0.92, h * (0.3 + i * 0.13), h * 0.065, '#9ad89a', 'right'); }); }, { rough: 0.5, glow: 0.55 }],
  // the town map in the bullpen: streets, the two main roads, pins and a red circle round the Quick Stop
  ['map', (g, w, h, r) => { g.fillStyle = '#e8e2cc'; g.fillRect(0, 0, w, h); g.fillStyle = '#c8d8b8'; for (let i = 0; i < 9; i++) g.fillRect(r() * w, r() * h, 20 + r() * 40, 20 + r() * 40); g.fillStyle = '#ffffff'; g.fillRect(0, h / 2 - 6, w, 12); g.fillRect(w / 2 - 6, 0, 12, h); g.fillStyle = '#d8d0b8'; for (let i = 1; i < 8; i++) { g.fillRect(i * w / 8, 0, 3, h); g.fillRect(0, i * h / 8, w, 3); } g.strokeStyle = '#c01818'; g.lineWidth = 4; g.beginPath(); g.arc(w * 0.62, h * 0.44, 18, 0, 7); g.stroke(); for (let i = 0; i < 14; i++) { g.fillStyle = ['#d02020', '#2040d0', '#f0c020'][i % 3]; g.beginPath(); g.arc(r() * w, r() * h, 4, 0, 7); g.fill(); } label(g, 'MAPLE HOLLOW', w / 2, h * 0.08, h * 0.07, '#333'); }, { rough: 0.85 }],
  // a HAWKS banner for the gym
  ['gym', (g, w, h, r) => { g.fillStyle = '#7a1a1a'; g.fillRect(0, 0, w, h); g.fillStyle = '#f0c030'; g.fillRect(0, h * 0.82, w, h * 0.06); g.fillStyle = '#f0c030'; g.beginPath(); g.moveTo(w * 0.5, h * 0.12); g.lineTo(w * 0.78, h * 0.36); g.lineTo(w * 0.6, h * 0.34); g.lineTo(w * 0.5, h * 0.48); g.lineTo(w * 0.4, h * 0.34); g.lineTo(w * 0.22, h * 0.36); g.closePath(); g.fill(); label(g, 'HAWKS', w / 2, h * 0.62, h * 0.16, '#fff', 'bold', 'Impact, Helvetica, sans-serif'); label(g, 'STATE CHAMPIONS', w / 2, h * 0.75, h * 0.06, '#f0c030'); }, { rough: 0.9 }],
  // the scoreboard (lit digits)
  ['score', (g, w, h, r) => { g.fillStyle = '#101214'; g.fillRect(0, 0, w, h); label(g, 'HOME', w * 0.22, h * 0.18, h * 0.1, '#fff'); label(g, 'GUEST', w * 0.78, h * 0.18, h * 0.1, '#fff'); label(g, '48', w * 0.22, h * 0.45, h * 0.26, '#ff3a20', 'bold', 'Courier New, monospace'); label(g, '52', w * 0.78, h * 0.45, h * 0.26, '#ff3a20', 'bold', 'Courier New, monospace'); label(g, '0:00', w / 2, h * 0.4, h * 0.18, '#f0d040', 'bold', 'Courier New, monospace'); label(g, 'PERIOD 4', w / 2, h * 0.78, h * 0.08, '#f0d040'); label(g, 'MAPLE HOLLOW HAWKS', w / 2, h * 0.92, h * 0.07, '#c8c8c8'); }, { rough: 0.3, glow: 0.8 }],
  // the booking room's height chart (mugshot wall)
  ['height', (g, w, h, r) => { g.fillStyle = '#dedad0'; g.fillRect(0, 0, w, h); for (let i = 0; i <= 14; i++) { const y = h - i * h / 14; g.fillStyle = i % 2 ? '#8a8680' : '#2a2a2a'; g.fillRect(0, y - 1, w, i % 2 ? 1 : 3); if (!(i % 2)) S.text(g, `${4 + (i >> 2)}'${(i % 4) * 3}"`, 6, y - 10, 12, '#2a2a2a', 'left'); } }, { rough: 0.7 }],
  // a wall TV on the news
  ['screen', (g, w, h, r) => { g.fillStyle = '#0a0b0c'; g.fillRect(0, 0, w, h); const gr = g.createLinearGradient(0, 8, 0, h - 8); gr.addColorStop(0, '#2a3a58'); gr.addColorStop(1, '#101a2a'); g.fillStyle = gr; g.fillRect(8, 8, w - 16, h - 16); g.fillStyle = '#c81a1a'; g.fillRect(8, h * 0.72, w - 16, h * 0.14); label(g, 'EMERGENCY BROADCAST', w / 2, h * 0.79, h * 0.08, '#fff', 'bold', undefined, w * 0.86); label(g, 'STAY INDOORS', w / 2, h * 0.4, h * 0.13, '#f4f0e0'); }, { rough: 0.15, glow: 0.85 }],
];
function chalk(g, w, h, r, lines) {
  g.fillStyle = '#b8bcc0'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#2c3a32'; g.fillRect(6, 6, w - 12, h - 18);
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(220,230,220,${0.03 + r() * 0.04})`; g.fillRect(6 + r() * (w - 30), 6 + r() * (h - 30), 20 + r() * 60, 6 + r() * 14); }   // old smudges
  lines.forEach((s, i) => S.text(g, s, 16, 24 + i * (h - 40) / lines.length, (h - 40) / lines.length * 0.55, 'rgba(236,240,232,0.88)', 'left', 'normal', 'Chalkboard SE, Comic Sans MS, cursive', w - 30));
  g.fillStyle = '#8a8e90'; g.fillRect(0, h - 12, w, 12); g.fillStyle = '#f0f0e8'; g.fillRect(w * 0.6, h - 14, 14, 4); g.fillStyle = '#e0c860'; g.fillRect(w * 0.7, h - 14, 10, 4);
}
function lockerDoor(g, x0, y0, w, h, r) {
  g.fillStyle = '#2a4e9a'; g.fillRect(x0, y0, w, h); S.bevel(g, x0 + 2, y0 + 2, w - 4, h - 4, 2, 0.3);
  for (const yy of [0.05, 0.86]) for (let k = 0; k < 4; k++) { g.fillStyle = '#0e1a34'; g.fillRect(x0 + w * 0.22, y0 + h * (yy + k * 0.022), w * 0.56, h * 0.008); }
  g.fillStyle = '#d8d8d0'; g.fillRect(x0 + w * 0.3, y0 + h * 0.2, w * 0.4, h * 0.03); S.text(g, String(200 + ((r() * 300) | 0)), x0 + w / 2, y0 + h * 0.216, h * 0.022, '#222');
  g.fillStyle = '#1a1e22'; g.fillRect(x0 + w * 0.62, y0 + h * 0.46, w * 0.14, h * 0.08); g.fillStyle = '#c8ccd0'; g.fillRect(x0 + w * 0.65, y0 + h * 0.47, w * 0.08, h * 0.06);
  for (let k = 0; k < 3; k++) { g.fillStyle = `rgba(20,20,40,${0.12 + r() * 0.15})`; g.fillRect(x0 + r() * w, y0 + h * (0.3 + r() * 0.5), 2 + r() * 8, 1 + r() * 3); }
  if (r() < 0.35) { g.fillStyle = ['#f4e27a', '#f4a0c0', '#a0e0f4'][(r() * 3) | 0]; g.fillRect(x0 + w * 0.25, y0 + h * 0.3, w * 0.5, h * 0.05); }   // a sticker / a note
}

// ================================================================ shared geometry (instanced repeats)
let GEO = null;
function geos() {
  if (GEO) return GEO;
  const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const cyl = (r, h, x, y, z, n = 8) => new THREE.CylinderGeometry(r, r, h, n).translate(x, y, z);
  const merge = list => { const parts = list.map(g => { const q = g.index ? g.toNonIndexed() : g; for (const n of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(n)) q.deleteAttribute(n); return q; }); let n = 0; for (const q of parts) n += q.attributes.position.count; const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); let o = 0; for (const q of parts) { pos.set(q.attributes.position.array, o * 3); nor.set(q.attributes.normal.array, o * 3); if (q.attributes.uv) uv.set(q.attributes.uv.array, o * 2); o += q.attributes.position.count; } const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); m.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); m.computeBoundingSphere(); return m; };
  GEO = { merge };
  // student desk-chair combo, facing local −z (desk top in front of the seat): top, book rack, steel frame, plastic seat + back
  GEO.deskTop = box(0.62, 0.025, 0.46, 0, 0.74, -0.22);
  GEO.deskFrame = merge([cyl(0.014, 0.74, -0.27, 0.37, -0.4), cyl(0.014, 0.74, 0.27, 0.37, -0.4), cyl(0.014, 0.46, -0.24, 0.23, 0.18), cyl(0.014, 0.46, 0.24, 0.23, 0.18), box(0.03, 0.03, 0.62, -0.27, 0.05, -0.1), box(0.03, 0.03, 0.62, 0.27, 0.05, -0.1), box(0.5, 0.02, 0.34, 0, 0.6, -0.22), box(0.025, 0.025, 0.5, 0.28, 0.73, -0.05)]);
  GEO.deskSeat = merge([box(0.42, 0.03, 0.4, 0, 0.46, 0.18), box(0.42, 0.3, 0.025, 0, 0.72, 0.39)]);
  // a waiting-room seat: shell on a steel beam (beam drawn per row)
  GEO.seat = merge([box(0.48, 0.04, 0.44, 0, 0.45, 0), box(0.48, 0.42, 0.03, 0, 0.7, 0.21)]);
  GEO.pipe = new THREE.CylinderGeometry(1, 1, 1, 10).translate(0, 0.5, 0);
  GEO.ball = new THREE.SphereGeometry(1, 12, 8);
  GEO.disc = new THREE.CylinderGeometry(1, 1, 1, 18);
  GEO.ubox = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  GEO.plane = new THREE.PlaneGeometry(1, 1);
  GEO.net = new THREE.CylinderGeometry(0.22, 0.15, 0.42, 12, 3, true).translate(0, -0.21, 0);
  return GEO;
}
// a box whose six faces show atlas cells (for the hinged locker doors, which are their own meshes)
function atlasBox(A, w, h, d, faces) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, F = ['px', 'nx', 'top', 'bot', 'pz', 'nz'];
  F.forEach((f, fi) => { const r = A.uv[faces[f] || faces.side || 'steel'] || A.uv.steel; for (let k = 0; k < 4; k++) { const i = fi * 4 + k; uv.setXY(i, r[0] + uv.getX(i) * (r[2] - r[0]), r[1] + uv.getY(i) * (r[3] - r[1])); } });
  return g;
}

// ================================================================ the building helper (a local frame)
function B(K, D, A, x, z, yaw) {
  const P = frame(x, z, yaw), M = K.MAT, G = geos();
  const o = {
    x, z, yaw, P, K, D, A,
    // an axis-aligned (in local) box between two corners
    box(x0, y0, z0, x1, y1, z1, mat) { const [cx, cz] = P((x0 + x1) / 2, (z0 + z1) / 2); K.box(cx, y0, cz, Math.abs(x1 - x0) / 2, y1, Math.abs(z1 - z0) / 2, yaw, mat); },
    sol(x0, z0, x1, z1, y1, surf = 'wood', y0 = 0, ex = {}) { const [cx, cz] = P((x0 + x1) / 2, (z0 + z1) / 2); return K.solid(cx, cz, Math.abs(x1 - x0) / 2, Math.abs(z1 - z0) / 2, yaw, y1, surf, y0, ex); },
    blk(x0, y0, z0, x1, y1, z1, mat, surf = 'wood', ex = {}) { o.box(x0, y0, z0, x1, y1, z1, mat); return o.sol(x0, z0, x1, z1, y1, surf, y0, ex); },
    // a partition from (x0, z0) to (x1, z1) — axis-aligned in local; openings by local coordinate p along it
    wall(x0, z0, x1, z1, h, mat, ops = [], ex = {}) {
      const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), a0 = alongX ? x0 : z0, a1 = alongX ? x1 : z1, mid = (a0 + a1) / 2, sg = Math.sign(a1 - a0) || 1;
      const [ax, az] = P(x0, z0), [bx, bz] = P(x1, z1);
      return K.wall(ax, az, bx, bz, { h, t: ex.t || 0.2, mat, inMat: ex.inMat || mat, capMat: mat, surf: 'concrete', openings: ops.map(p => ({ ...p, at: (p.p - mid) * sg })) });
    },
    X(geo, mat, lx, y, lz, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0, sh = true) { const [wx, wz] = P(lx, lz); K.xadd(geo, typeof mat === 'string' ? M[mat] : mat, K.mat4(wx, y, wz, yaw + ry, sx, sy, sz, rx, rz), sh); },
    I(geo, mat, lx, y, lz, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0, sh = true) { const [wx, wz] = P(lx, lz); K.inst(geo, typeof mat === 'string' ? M[mat] : mat, K.mat4(wx, y, wz, yaw + ry, sx, sy, sz, rx, rz), sh); },
    beam(a, b, w, h, mat) { const [ax, az] = P(a[0], a[2]), [bx, bz] = P(b[0], b[2]); K.wbeam([ax, a[1], az], [bx, b[1], bz], w, h, typeof mat === 'string' ? M[mat] : mat); },
    // a designed box (atlas faces) / a wall-hung board, at a local point facing local yaw ly
    abox(Aa, faces, lx, y0, lz, hx, y1, hz, ly = 0) { const [wx, wz] = P(lx, lz); return D.abox(Aa, faces, wx, y0, wz, hx, y1, hz, yaw + ly); },
    board(Aa, cell, lx, yc, lz, ly, w, h, fm = 'black') { const [wx, wz] = P(lx, lz); D.board(Aa, cell, wx, yc, wz, yaw + ly, w, h, fm); },
    face(Aa, cell, lx, yc, lz, ly, w, h) { const [wx, wz] = P(lx, lz); D.face(Aa, cell, wx, yc, wz, yaw + ly, w, h); },
    cont(kind, lx, lz, y, lab, ly, H, extra = {}) { const [wx, wz] = P(lx, lz); return K.container(kind, wx, wz, y, lab, yaw + ly, H, extra); },
    furn(kind, lx, lz, y, ly, extra = {}) { const [wx, wz] = P(lx, lz); return K.W.furnRec(kind, wx, wz, y, yaw + ly, extra); },
    pt(lx, lz) { const [wx, wz] = P(lx, lz); return { x: wx, z: wz }; },
    // a ceiling light panel (emissive; the room's real light comes from a pooled point light)
    panel(lx, lz, h, rot = false) { o.box(lx - (rot ? 0.3 : 0.6), h - 0.05, lz - (rot ? 0.6 : 0.3), lx + (rot ? 0.3 : 0.6), h - 0.01, lz + (rot ? 0.6 : 0.3), f => f === 'bot' ? 'mhPanel' : 'white'); },
    light(lx, y, lz, col = 0xf2f4ff, I = 5, dist = 12) { const L = new THREE.PointLight(col, I, dist, 1.7), [wx, wz] = P(lx, lz); L.position.set(wx, y, wz); K.W.addLight(L); return L; },
  };
  return o;
}

// a simple office desk (top, side panel, a drawer pedestal, monitor, keyboard, papers, mug) + an office chair; the
// sitter's side is local +z of the desk (facing local −z)
function officeDesk(b, lx, lz, ly, o = {}) {
  const P = frame(lx, lz, ly), Lw = (px, pz) => P(px, pz), M = b.K.MAT, G = geos();
  const bx = (x0, y0, z0, x1, y1, z1, m) => { const [cx, cz] = Lw((x0 + x1) / 2, (z0 + z1) / 2), [wx, wz] = b.P(cx, cz); b.K.box(wx, y0, wz, Math.abs(x1 - x0) / 2, y1, Math.abs(z1 - z0) / 2, b.yaw + ly, m); };
  const at = (px, pz) => { const [cx, cz] = Lw(px, pz); return [cx, cz]; };
  bx(-0.75, 0.72, -0.38, 0.75, 0.75, 0.38, o.top || 'walnut');
  bx(-0.74, 0, -0.36, -0.7, 0.72, 0.36, o.top || 'walnut'); bx(-0.7, 0.3, -0.37, 0.4, 0.72, -0.35, o.top || 'walnut');
  { const [px, pz] = at(0.5, 0); b.abox(b.D.A, { pz: 'drawers3', side: 'white', top: 'white' }, px, 0.02, pz, 0.22, 0.72, 0.35, ly); }
  bx(-0.23, 0.75, -0.26, 0.23, 1.1, -0.23, 'black'); bx(-0.21, 0.79, -0.229, 0.21, 1.08, -0.226, 'screen'); bx(-0.08, 0.75, -0.3, 0.08, 0.77, -0.18, 'black');
  bx(-0.22, 0.75, 0.02, 0.22, 0.77, 0.16, 'black'); bx(0.3, 0.75, 0.05, 0.34, 0.765, 0.13, 'black');
  bx(-0.6, 0.75, -0.1, -0.36, 0.79, 0.2, 'white'); bx(-0.58, 0.79, -0.06, -0.38, 0.8, 0.16, 'paperSheet' in M ? 'paperSheet' : 'white');
  { const [px, pz] = at(0.55, -0.15); b.X(G.pipe, M.white, px, 0.75, pz, 0, 0.04, 0.1, 0.04, 0, 0, false); }
  { const [px, pz] = at(0, 0.72), [wx, wz] = b.P(px, pz); officeChair(b.K, wx, wz, b.yaw + ly); b.furn('chair', px, pz, 0.47, ly + PI, { name: 'the desk chair' }); }
  { const [cx, cz] = at(0, 0); const [wx, wz] = b.P(cx, cz); b.K.solid(wx, wz, 0.75, 0.38, b.yaw + ly, 0.76, 'wood', 0, { vault: true }); }
  { const [cx, cz] = at(0, 0.72); const [wx, wz] = b.P(cx, cz); b.K.solid(wx, wz, 0.24, 0.24, b.yaw + ly, 1.0, 'wood', 0); }
  return at;
}

// ================================================================ POLICE STATION
function police(K, D, A, LOW) {
  const X0 = 70, Z0 = -68, YAW = 0, W = 30, Dp = 20, h = 3.4, b = B(K, D, A, X0, Z0, YAW), M = K.MAT, G = geos();
  const RO = { h, t: 0.3, mat: 'mhBrickTan', inMat: 'mhCinder', floor: 'mhTerrazzo', ceilMat: 'ceilTile', name: 'Maple Hollow Police Dept.', home: false, lit: true, frameMat: 'darkMetal', sillMat: 'concrete',
    doors: [{ side: 'n', at: 0, w: 1.8, glassDoor: true }, { side: 's', at: 0, w: 1.0, col: 0x4a5560, hp: 700 }, { side: 's', at: -7.5, w: 1.0, col: 0x4a5560, hp: 700 }],
    windows: [{ side: 'n', at: 3.3, w: 1.6, sill: 0.9, top: 2.3 }, { side: 'n', at: -3.3, w: 1.6, sill: 0.9, top: 2.3 }, { side: 'n', at: 7.5, w: 1.4, sill: 0.95, top: 2.2 }, { side: 'n', at: -9.5, w: 2.0, sill: 1.95, top: 2.6, glassMat: 'frosted' }, { side: 'n', at: -12.8, w: 1.6, sill: 1.95, top: 2.6, glassMat: 'frosted' },
      { side: 'w', at: 6.6, w: 0.6, sill: 1.95, top: 2.45, glassMat: 'frosted' }, { side: 'w', at: 0, w: 0.6, sill: 1.95, top: 2.45, glassMat: 'frosted' }, { side: 'w', at: -6.6, w: 0.6, sill: 1.95, top: 2.45, glassMat: 'frosted' },
      { side: 'e', at: 7.5, w: 1.6, sill: 1.6, top: 2.4, glassMat: 'frosted' }, { side: 's', at: 3, w: 1.4, sill: 1.0, top: 2.1 }] }, H = RO.H = K.room(X0, Z0, W, Dp, YAW, RO);   // [design] (RO: the outside is dressed from the same openings)
  const P0 = { id: 'police', name: 'Police Station', short: 'POLICE', x: X0, z: Z0, hw: W / 2, hd: Dp / 2, yaw: YAW, H }; PLACES.push(P0);
  const ih = h, wm = 'mhCinder';
  // ---- partitions ----
  b.wall(-4.9, 5, 4.9, 5, ih, wm, [{ p: -1.5, w: 3.0, sill: 1.05, top: 2.2, glass: true, frameMat: 'darkMetal' }, { p: 3.4, w: 0.95, door: true, dir: 1, col: 0x5a6470, interior: true }]);
  b.wall(-5, -9.85, -5, 9.85, ih, wm, [{ p: 1.0, w: 0.95, door: true, dir: -1, col: 0x5a6470, interior: true }]);
  b.wall(5, -9.85, 5, 9.85, ih, wm, [{ p: 2.5, w: 0.95, door: true, dir: 1, col: 0x6a7480, interior: true }, { p: -6.5, w: 1.0 }]);
  b.wall(-4.9, -3, 4.9, -3, ih, wm, [{ p: 0, w: 1.4 }]);
  b.wall(5.1, 0, 14.85, 0, ih, wm);
  // ---- lobby: the counter under the reception window, benches, the flags, a notice board, a water cooler ----
  b.blk(-3.0, 0, 5.1, 0.0, 1.05, 5.55, 'walnut', 'wood', { vault: true }); b.box(-3.05, 1.05, 5.08, 0.05, 1.09, 5.62, 'counterG');
  b.box(-2.9, 2.2, 5.0, -0.1, 2.25, 5.25, 'darkMetal'); b.face(D.A, 'notice', -1.5, 2.55, 5.12, 0, 0.9, 0.5);   // [the window's speaking grille + a sign above]
  for (const sx of [-1, 1]) { const lx = sx * 3.6; b.blk(lx - 1.0, 0, 8.9, lx + 1.0, 0.47, 9.35, 'darkWood', 'wood', { vault: true }); b.box(lx - 1.0, 0.47, 9.6, lx + 1.0, 0.95, 9.75, 'darkWood'); for (const o of [-0.8, 0.8]) b.box(lx + o - 0.03, 0, 9.0, lx + o + 0.03, 0.42, 9.3, 'darkMetal'); for (const o of [-0.5, 0.5]) b.furn('bench', lx + o, 9.15, 0.47, PI); }
  b.board(A, 'notice', 4.88, 1.55, 7.0, -HP, 1.4, 0.9, 'darkWood');
  { b.X(G.pipe, M.chrome, -4.4, 0, 6.0, 0, 0.012, 2.4, 0.012); b.box(-4.4, 1.6, 6.0, -4.39, 2.3, 6.55, 'mhNavy'); b.X(G.ball, M.brass, -4.4, 2.43, 6.0, 0, 0.04, 0.04, 0.04); }   // a flag on its pole in the corner
  { b.blk(4.3, 0, 5.4, 4.7, 1.0, 5.8, 'white', 'metal'); b.X(G.pipe, M.glass, 4.5, 1.0, 5.6, 0, 0.14, 0.42, 0.14); }   // the water cooler
  b.panel(-2.5, 7.5, ih); b.panel(2.5, 7.5, ih);
  // ---- bullpen: four desks, the sergeant's, the town map, filing cabinets, the coffee corner ----
  const desks = LOW ? [[-2.5, 2.4], [2.5, 2.4], [-2.5, -1.0]] : [[-2.5, 2.4], [2.5, 2.4], [-2.5, -1.0], [2.5, -1.0]];
  desks.forEach(([dx, dz], i) => { const at = officeDesk(b, dx, dz, PI), [qx, qz] = at(0.5, 0); b.cont(i === 0 ? 'nightstand' : 'cabinet', qx, qz, 0.6, i === 0 ? "Sgt. Alvarez's desk" : 'Desk drawers', 0, H); });
  b.board(A, 'map', -2.5, 1.7, -2.88, 0, 2.2, 1.2, 'darkMetal'); b.board(A, 'notice', 2.3, 1.6, -2.88, 0, 1.6, 1.0, 'darkWood');
  for (const z of [-2.2, -1.6]) D.filing(...b.P(4.55, z), b.yaw - HP);
  b.cont('cabinet', 4.5, -1.9, 0.9, 'Filing cabinets', -HP, H);
  b.blk(-4.85, 0, -2.8, -4.25, 0.9, -1.6, 'cabinetSage', 'wood', { vault: true }); b.box(-4.87, 0.9, -2.82, -4.22, 0.94, -1.58, 'counterG'); { const [cx, cz] = b.P(-4.55, -2.2); D.coffee(cx, 0.94, cz, b.yaw + HP); }
  for (const [px, pz] of [[-2.5, 1.0], [2.5, 1.0], [0, -1.5]]) b.panel(px, pz, ih);
  // ---- booking (west hall): the booking desk, the height chart, the cuff bench ----
  { const at = officeDesk(b, -6.4, -6.8, 0), [qx, qz] = at(0.5, 0); b.cont('dresser', qx, qz, 0.6, 'Booking desk', PI, H); }
  b.face(A, 'height', -5.12, 1.25, -1.5, -HP, 1.2, 2.1);
  b.blk(-5.55, 0, 3.5, -5.12, 0.47, 7.5, 'darkWood', 'wood', { vault: true }); b.beam([-5.2, 0.75, 3.6], [-5.2, 0.75, 7.4], 0.04, 0.04, M.chrome);
  for (const z of [4.2, 5.5, 6.8]) b.furn('bench', -5.35, z, 0.47, HP);
  b.panel(-7.5, -5, ih, true); b.panel(-7.5, 3, ih, true);
  // ---- the cells: bars along x = −10, two dividers, a bunk and a steel toilet in each ----
  b.wall(-14.85, -3.3, -10.05, -3.3, ih, 'mhCinderG'); b.wall(-14.85, 3.3, -10.05, 3.3, ih, 'mhCinderG');
  const cells = [{ z0: -9.85, z1: -3.4, door: -5.2, locked: true }, { z0: -3.2, z1: 3.2, door: 1.6 }, { z0: 3.4, z1: 9.85, door: 8.0 }];
  const BAR = 0.13;
  for (const c of cells) {
    const d0 = c.door - 0.45, d1 = c.door + 0.45;
    const run = (a0, a1) => { for (let zz = a0 + BAR / 2; zz < a1; zz += BAR) b.I(G.pipe, M.mhBars, -10, 0, zz, 0, 0.016, ih - 0.02, 0.016); if (a1 - a0 > 0.05) { b.sol(-10.06, a0, -9.94, a1, ih, 'metal', 0, { window: true }); for (const y of [0.12, 1.1]) b.box(-10.04, y, a0, -9.96, y + 0.05, a1, 'mhBars'); } };
    run(c.z0, d0); run(d1, c.z1);
    b.box(-10.04, 2.25, c.z0, -9.96, 2.32, c.z1, 'mhBars');
    // the sliding door: closed across the gap (locked), or slid back over the bars beside it
    const off = c.locked ? 0 : -0.95, dx = c.locked ? -10 : -9.9;
    for (let zz = d0 + BAR / 2 + off; zz < d1 + off; zz += BAR) b.I(G.pipe, M.mhBars, dx, 0.05, zz, 0, 0.016, 2.2, 0.016);
    for (const y of [0.08, 1.1, 2.18]) b.box(dx - 0.03, y, d0 + off, dx + 0.03, y + 0.06, d1 + off, 'mhBars');
    b.box(dx - 0.06, 0.95, d1 + off - 0.12, dx + 0.06, 1.25, d1 + off, 'darkMetal');   // the lock box
    if (c.locked) b.sol(-10.06, d0, -9.94, d1, 2.3, 'metal', 0, { window: true });
    const cz = (c.z0 + c.z1) / 2, [bwx, bwz] = b.P(-14.4, cz - 0.6);
    bunk(K, bwx, 0, bwz, b.yaw + HP, false, c.locked ? 2 : 0); b.sol(-14.85, cz - 0.6 - 1.0, -13.95, cz - 0.6 + 1.0, 0.62, 'metal', 0, { vault: true });
    b.furn('chair', -13.75, cz - 0.6, 0.53, -HP, { name: 'the edge of the bunk' });
    { const [tx, tz] = b.P(-14.72, c.z1 - 0.7); toiletSink(K, tx, 0, tz, b.yaw + HP); }
    b.panel(-12.4, cz, ih, true);
  }
  // ---- locker room: lockers round two walls, benches, the sinks and mirror ----
  const nL = LOW ? 8 : 12;
  { const [lx, lz] = b.P(10, 9.6); D.lockers(lx, lz, b.yaw + PI, nL / 2 | 0, { bench: false }); }
  { const [lx, lz] = b.P(14.6, 3.6); D.lockers(lx, lz, b.yaw - HP, 3); }
  for (const bx of [8.2, 11.8]) { b.blk(bx - 1.2, 0.42, 6.3, bx + 1.2, 0.47, 6.62, 'walnut', 'wood', { vault: true }); for (const o of [-1, 1]) b.box(bx + o - 0.03, 0, 6.35, bx + o + 0.03, 0.42, 6.57, 'darkMetal'); for (const o of [-0.6, 0.6]) b.furn('bench', bx + o, 6.46, 0.47, 0); }
  [['closet', 8.6, "Officer Hendricks' locker"], ['closet', 10.0, "Officer Park's locker"], ['closet', 11.4, 'Locker']].slice(0, LOW ? 2 : 3).forEach(([k, lx, lab]) => b.cont(k, lx, 9.25, 1.1, lab, PI, H));
  b.cont('closet', 14.2, 3.0, 1.1, 'Locker (OFC. KOWALSKI)', -HP, H);
  D.kitchenRun(...b.P(10.6, 0.45), b.yaw, [{ k: 'cab', w: 0.8 }, { k: 'sink', w: 0.8 }, { k: 'sink', w: 0.8 }, { k: 'cab', w: 0.8 }], { top: 'dzLaminate', props: false });
  b.box(9.1, 1.5, 0.11, 12.1, 2.2, 0.13, 'mirror');
  b.panel(8.5, 4.5, ih); b.panel(12, 4.5, ih);
  // ---- the break room (back hall): a table, chairs, the fridge, a kitchenette ----
  D.kitchenRun(...b.P(-2.9, -9.5), b.yaw, [{ k: 'cab', w: 0.6 }, { k: 'sink', w: 0.8 }, { k: 'drawers3', w: 0.6 }], { top: 'dzLaminate' });
  { const [fx, fz] = b.P(-4.5, -9.45); D.fridge(fx, fz, b.yaw); } b.cont('fridge', -4.5, -9.0, 1.0, 'Break-room fridge', 0, H);
  b.cont('kitchen2', -2.9, -9.3, 0.9, 'Kitchenette cupboard', 0, H);
  b.blk(1.4, 0.72, -7.4, 3.2, 0.76, -6.4, 'mhLam', 'wood', { vault: true }); b.X(G.pipe, M.chrome, 2.3, 0, -6.9, 0, 0.04, 0.72, 0.04);
  for (const [cx, cz, cy] of [[1.6, -7.8, 0], [3.0, -7.8, 0], [1.6, -6.0, PI], [3.0, -6.0, PI]]) { b.box(cx - 0.2, 0.44, cz - 0.2, cx + 0.2, 0.47, cz + 0.2, 'bluePaint'); b.box(cx - 0.2, 0.47, cz + (cy ? 0.17 : -0.2), cx + 0.2, 0.9, cz + (cy ? 0.2 : -0.17), 'bluePaint'); for (const [ox, oz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) b.X(G.pipe, M.darkMetal, cx + ox, 0, cz + oz, 0, 0.012, 0.44, 0.012, 0, 0, false); b.furn('chair', cx, cz, 0.47, cy ? PI : 0); }
  { const [vx, vz] = b.P(4.4, -8.8); D.drinksFridge && D.drinksFridge(vx, vz, b.yaw - HP); }
  b.panel(0, -6.5, ih);
  // ---- THE ARMORY (behind the card-locked door): gun cabinets, ammo crates, the vest rack, the cleaning bench ----
  for (const z of [-8.2, -5.6, -3.0]) { b.abox(A, { pz: 'gunCab', side: 'steel', top: 'steel' }, 14.55, 0, z, 0.6, 2.05, 0.25, -HP); b.sol(14.3, z - 0.6, 14.8, z + 0.6, 2.05, 'metal'); }
  b.abox(A, { pz: 'gunCab', side: 'steel', top: 'steel' }, 9.0, 0, -9.55, 0.6, 2.05, 0.25, 0); b.sol(8.4, -9.8, 9.6, -9.3, 2.05, 'metal');
  { // the ammo crates, stacked
    const cr = M.arsCrate || M.plank; [[6.4, -9.2, 0, 0], [6.4, -9.2, 0.42, 0.2], [7.3, -9.25, 0, -0.1]].forEach(([cx, cz, y, ry]) => b.X(G.ubox, cr, cx, y, cz, ry, 0.8, 0.42, 0.5)); b.sol(5.95, -9.55, 7.75, -8.9, 0.84, 'wood', 0, { vault: true });
  }
  { // the vest rack: a rail on the wall, four vests hanging, two helmets on the shelf above
    b.box(6.2, 1.85, -0.25, 12.4, 1.88, -0.2, 'chrome'); b.box(6.2, 2.15, -0.45, 12.4, 2.18, -0.12, 'darkMetal');
    for (let i = 0; i < (LOW ? 3 : 5); i++) { const vx = 6.8 + i * 1.2; b.box(vx - 0.3, 1.1, -0.32, vx + 0.3, 1.8, -0.22, 'mhNavy'); b.box(vx - 0.18, 1.5, -0.33, vx + 0.18, 1.62, -0.325, 'white'); }
    for (const hx of [7.5, 9.4]) b.X(G.ball, M.black, hx, 2.28, -0.3, 0, 0.16, 0.11, 0.18);
    b.sol(6.2, -0.5, 12.4, -0.12, 2.2, 'cloth');
  }
  { // the cleaning bench (steel), a rifle broken down on a mat
    b.blk(8.6, 0.86, -5.2, 11.4, 0.9, -4.2, 'dzSteel' in M ? 'dzSteel' : 'metal', 'metal', { vault: true }); for (const [ox, oz] of [[8.7, -5.1], [11.3, -5.1], [8.7, -4.3], [11.3, -4.3]]) b.X(G.pipe, M.darkMetal, ox, 0, oz, 0, 0.025, 0.86, 0.025);
    b.box(9.2, 0.9, -4.95, 10.8, 0.905, -4.45, 'rubber'); b.box(9.4, 0.905, -4.75, 10.6, 0.94, -4.68, 'black'); b.box(9.4, 0.905, -4.72, 9.8, 0.95, -4.62, 'darkWood');
  }
  b.cont('police', 14.0, -5.6, 1.2, 'Rifle cabinet', -HP, H, { fixed: [['sniper', 1], ['rifleAmmo', 15]] });
  b.cont('police', 6.9, -8.8, 0.7, 'Ammo crates', 0, H, { fixed: [['rifleAmmo', 30], ['ammo9', 24]] });
  b.cont('police', 9.2, -0.7, 1.3, 'Vest rack', PI, H, { fixed: [['vestStab', 1], ['helmetRiot', 1]] });
  b.cont('police', 9.0, -9.1, 1.2, 'Riot gear cabinet', 0, H, { fixed: [['armorRiot', 1], ['shells', 8]] });
  b.panel(10, -3, ih); b.panel(10, -7, ih);
  // the armory door: steel, card reader beside it on the hall side; a gate record (main.js prompts, the card opens it)
  const gate = steelGate(K, b, 5, -6.5, 1.0, 2.1, 'keycardBlue', 'the armory door');
  P0.gate = gate;
  { const am = signMat(K, (g, w, h) => { g.fillStyle = '#c8a020'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.fillRect(8, 8, w - 16, h - 16); label(g, 'ARMORY', w / 2, h * 0.38, 70, '#f0c020'); label(g, 'AUTHORIZED PERSONNEL ONLY · CARD ACCESS', w / 2, h * 0.74, 30, '#f4f0e0', 'bold', undefined, w * 0.9); }, 512, 160); b.X(geos().plane, am, 4.88, 2.45, -6.5, -HP, 0.9, 0.28, 1, 0, 0, false); }
  // ---- lights (pooled: only the nearest few are real) ----
  b.light(0, 2.9, 1.5, 0xf4f6ff, 5, 13); b.light(-10, 2.9, 0, 0xe8f0ff, 4, 13); b.light(10, 2.9, 5, 0xf4f6ff, 4, 11); b.light(10, 2.9, -5, 0xffe8c8, 4, 11);
  // ---- outside: the canopy, the sign, the blue lamps, the flagpole, the lot, the cruiser ----
  b.box(-2.6, 2.55, 10.15, 2.6, 2.72, 12.6, f => f === 'bot' ? 'ceilTile' : f === 'top' ? 'concrete' : 'darkMetal');
  for (const sx of [-2.4, 2.4]) { b.X(G.pipe, M.darkMetal, sx, 0, 12.4, 0, 0.07, 2.55, 0.07); b.sol(sx - 0.08, 12.32, sx + 0.08, 12.48, 2.55, 'metal'); }
  { const sm = signMat(K, (g, w, h) => { g.fillStyle = '#1a2440'; g.fillRect(0, 0, w, h); g.fillStyle = '#d8b84a'; g.fillRect(0, 10, w, 6); g.fillRect(0, h - 16, w, 6); label(g, 'MAPLE HOLLOW', w / 2, h * 0.34, 64, '#e8e4d8', 'bold', 'Georgia, serif'); label(g, 'POLICE DEPARTMENT', w / 2, h * 0.68, 70, '#d8b84a', 'bold', 'Georgia, serif'); });
    b.box(-3.7, 2.78, 10.15, 3.7, 3.38, 10.2, 'darkMetal'); b.X(G.plane, sm, 0, 3.08, 10.21, 0, 7.3, 0.56, 1, 0, 0, false); }
  { const blue = new THREE.MeshStandardMaterial({ color: 0x1030a0, emissive: 0x2050ff, emissiveIntensity: 1.4, roughness: 0.3 }); for (const sx of [-1.6, 1.6]) { b.X(G.ubox, blue, sx, 2.2, 10.25, 0, 0.22, 0.28, 0.12, 0, 0, false); b.X(G.ubox, M.black, sx, 2.15, 10.22, 0, 0.26, 0.05, 0.14, 0, 0, false); } }
  for (const [fx, fz] of [[7.5, 13.5]]) { b.X(G.pipe, M.alu || M.chrome, fx, 0, fz, 0, 0.05, 8, 0.05); b.X(G.ball, M.brass, fx, 8.0, fz, 0, 0.08, 0.08, 0.08); const fm = flagMat(K); b.X(G.plane, fm, fx + 0.85, 7.25, fz, 0, 1.7, 1.0, 1, 0, 0, false); b.X(G.plane, fm, fx + 0.85, 7.25, fz - 0.01, PI, 1.7, 1.0, 1, 0, 0, false); b.sol(fx - 0.1, fz - 0.1, fx + 0.1, fz + 0.1, 3, 'metal'); }
  lot(K, b, -15, 13, 15, 28, 9);
  dress(K, X0, Z0, YAW, W, Dp, h, RO, { pier: 'mhPrecast', cornice: 'mhPrecast', keep: { n: [[-3.95, 3.95]] }, every: 5, units: [[-8, -4, 2.4, 1.4], [6, -5.5, 1.6, 1.2]], vents: [[-11.5, 6, 0.08, 0.9], [1.5, -7, 0.06, 0.7], [11, 3, 0.1, 0.6]], hatch: [9, 5.5] });   // [design]
  b.box(-1.0, 0, 10.15, 1.0, 0.02, 13, 'concrete');
  for (const sx of [-4.5, -3, 3, 4.5]) { b.X(G.pipe, M.yellowPaint, sx, 0, 12.9, 0, 0.11, 0.9, 0.11); b.sol(sx - 0.12, 12.78, sx + 0.12, 13.02, 0.9, 'metal', 0, { vault: true }); }
  const saved = K.W.police; const pc = b.pt(-6.5, 17.5); K.policeCar(pc.x, pc.z, b.yaw + PI); K.W.police = saved;
  { const c2 = b.pt(6.5, 17.5); K.car(c2.x, c2.z, b.yaw + PI + 0.04, 7, 'sedan'); }
  for (const [tx, tz] of [[-6, 11.1], [-10.5, 11.1], [-13.8, 11.1], [10.5, 11.1], [13.8, 11.1]]) K.bush(...Object.values(b.pt(tx, tz)), 0.9);
  { const l = b.pt(-15.5, 21); K.streetLamp(l.x, l.z, b.yaw - HP); const l2 = b.pt(15.5, 21); K.streetLamp(l2.x, l2.z, b.yaw + HP); }
  { const t = b.pt(16.5, -6); K.trashBin(t.x, t.z, b.yaw - HP); }
  // the aftermath: papers, blood, a toppled chair, a barricade of desks by the window, the back door forced
  K.chaos(X0, Z0, () => { for (const [bx2, bz2, s] of [[1.5, 0.8, 0.8], [-8, 2, 0.6], [11, 5.5, 0.7], [0, 7.5, 0.5]]) { const p = b.pt(bx2, bz2); K.blood(p.x, p.z, s, 0.036); } const r = rng(77); for (let i = 0; i < (LOW ? 14 : 30); i++) { const p = b.pt(-4 + r() * 8, -2.5 + r() * 11); K.inst(K.GEO.paper, M.paperSheet, K.mat4(p.x, 0.035, p.z, r() * 6, 1, 1, 1, (r() - 0.5) * 0.1, (r() - 0.5) * 0.1), false); } }, 'pdMess');
  P0.spots = [['cop', 10.5, 4.5, { spec: 'riot', cop: true }], ['cell', -12.3, -6.6, {}], ['z', 1.0, 0.5, {}], ...(LOW ? [] : [['z', -7.5, 4.0, {}], ['z', 0.5, 7.0, { lying: true }]])];
  P0.cellDoor = cells[0];
  return P0;
}
// a steel door that a keycard opens: drawn as its own hinged mesh; a gate record in world.gates
function steelGate(K, b, lx, lz, w, hgt, needs, name) {
  const M = K.MAT, [hx, hz] = b.P(lx, lz - w / 2), yawW = b.yaw - HP;   // the leaf runs along local +z from its hinge
  const pivot = new THREE.Group(); pivot.position.set(hx, 0, hz); pivot.rotation.y = yawW; K.level.add(pivot);
  const leafM = new THREE.MeshStandardMaterial({ color: 0x5a6068, roughness: 0.45, metalness: 0.55 });
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(w - 0.02, hgt, 0.06), leafM); leaf.position.set(w / 2, hgt / 2, 0); leaf.castShadow = true; leaf.receiveShadow = true; pivot.add(leaf);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.072), M.chrome); plate.position.set(w - 0.22, 1.05, 0); pivot.add(plate);
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.4, 0.07), M.glass); win.position.set(w / 2, 1.55, 0); pivot.add(win);
  b.box(lx - 0.13, hgt, lz - w / 2 - 0.05, lx + 0.13, hgt + 0.08, lz + w / 2 + 0.05, 'darkMetal');
  for (const s of [-1, 1]) b.box(lx - 0.13, 0, lz + s * (w / 2 + 0.025) - 0.025, lx + 0.13, hgt + 0.05, lz + s * (w / 2 + 0.025) + 0.025, 'darkMetal');
  const reader = b.pt(lx - 0.16, lz + w / 2 + 0.25);   // on the hall side (local −x of the wall)
  b.box(lx - 0.14, 1.15, lz + w / 2 + 0.14, lx - 0.1, 1.38, lz + w / 2 + 0.34, f => f === 'nx' ? 'black' : 'darkMetal');
  const led = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff2010, emissiveIntensity: 1.6 });
  const ledM = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.03), led); { const p = b.pt(lx - 0.145, lz + w / 2 + 0.24); ledM.position.set(p.x, 1.33, p.z); } K.level.add(ledM);
  const [cx, cz] = b.P(lx, lz), box = K.solid(cx, cz, 0.07, w / 2, b.yaw, hgt, 'metal', 0, { off: true });
  const Gt = { name, needs, x: cx, z: cz, yaw: b.yaw, w, box, group: pivot, open: true, reader: { x: reader.x, z: reader.z }, led };
  Gt.place = () => { pivot.rotation.y = yawW + (Gt.open ? -1.75 : 0); box.off = Gt.open; led.emissive.setHex(Gt.open ? 0x20ff40 : 0xff2010); };
  Gt.place();
  return Gt;
}
let FLAG = null;
function flagMat(K) {
  return FLAG || (FLAG = signMat(K, (g, w, h) => { for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#f4f2ec' : '#b22234'; g.fillRect(0, i * h / 13, w, h / 13 + 1); } g.fillStyle = '#3c3b6e'; g.fillRect(0, 0, w * 0.4, h * 7 / 13); g.fillStyle = '#f4f2ec'; for (let j = 0; j < 5; j++) for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(14 + i * w * 0.4 / 6.2, 12 + j * h * 7 / 13 / 5.2, 3, 0, 7); g.fill(); } }, 256, 160));
}
// [design] the outside of a flat-roofed civic building, so it isn't a plain box: a dark stone water-table at the foot of
// every wall, piers (pilasters) at the corners and every few metres between the openings, a lintel over each window
// (or one continuous band at head height), a metal coping on the parapet, downspouts, and on the roof the HVAC units,
// vent stacks and a hatch (in the roof's own group: they hide with it when you're inside). All of it merges into the
// town's chunks (shared materials: no new draw calls beyond the roof group's few). keep: { side: [[a0, a1], ...] }
// spans (wall coordinate 'at') left bare for canopies and signs; skip: sides not to dress (a wall shared with another).
function dress(K, x, z, yaw, w, d, h, RO, o = {}) {
  const P = frame(x, z, yaw), hw = w / 2, hd = d / 2, t = RO.t || 0.3, LOW = !!(C.mobile || K.W.low);
  const L = { s: w, n: w, e: d, w: d };
  const at = (k, a, off) => k === 's' ? [a, -hd - off] : k === 'n' ? [-a, hd + off] : k === 'e' ? [hw + off, a] : [-hw - off, -a];
  const bx = (k, a0, a1, off0, off1, y0, y1, mat) => { const [p0x, p0z] = at(k, a0, off0), [p1x, p1z] = at(k, a1, off1); const [cx, cz] = P((p0x + p1x) / 2, (p0z + p1z) / 2); K.box(cx, y0, cz, Math.abs(p1x - p0x) / 2, y1, Math.abs(p1z - p0z) / 2, yaw, mat); };
  const ops = k => [...(RO.doors || []).filter(p => p.side === k).map(p => ({ w: 0.95, ...p, door: true })), ...(RO.windows || []).filter(p => p.side === k).map(p => ({ w: 1.2, sill: 0.9, top: 2.1, ...p }))];
  const pw = o.pier ? 0.46 : 0, pd = 0.07, yTop = h + 0.66, f0 = t / 2;
  for (const k of ['s', 'e', 'n', 'w']) {
    if ((o.skip || []).includes(k)) continue;
    const Lk = L[k], E = Lk / 2 + t / 2, O = ops(k), keep = (o.keep && o.keep[k]) || [];
    const hits = (a0, a1, pad = 0.1) => O.some(p => a1 > p.at - p.w / 2 - pad && a0 < p.at + p.w / 2 + pad) || keep.some(([k0, k1]) => a1 > k0 && a0 < k1);
    // the water table: cut round the doors (and any window low enough to reach it)
    { let a = -E - 0.05; const cuts = O.filter(p => p.door || (p.sill ?? 0.9) < 0.5).map(p => [p.at - p.w / 2 - 0.02, p.at + p.w / 2 + 0.02]).sort((p, q) => p[0] - q[0]);
      for (const [c0, c1] of [...cuts, [E + 0.05, E + 0.05]]) { if (c0 - a > 0.05) bx(k, a, c0, f0 - 0.01, f0 + 0.05, 0, 0.48, o.base || 'mhBase'); a = Math.max(a, c1); }
      a = -E - 0.05; for (const [c0, c1] of [...cuts, [E + 0.05, E + 0.05]]) { if (c0 - a > 0.05) bx(k, a, c0, f0 - 0.01, f0 + 0.065, 0.48, 0.53, o.base || 'mhBase'); a = Math.max(a, c1); } }   // (its drip edge)
    // the coping on the parapet (and the cornice band under it, a shadow line)
    bx(k, -E - 0.08, E + 0.08, -0.03, f0 + pd + 0.05, h + 0.62, h + 0.69, o.coping || 'darkMetal');
    if (o.cornice) bx(k, -E - 0.04, E + 0.04, f0 - 0.01, f0 + 0.05, h - 0.02, h + 0.2, o.cornice);
    // piers: both corners, then evenly between the openings
    if (pw) {
      for (const sg of [-1, 1]) bx(k, sg > 0 ? E - pw : -E - pd, sg > 0 ? E + pd : -E + pw, f0 - 0.01, f0 + pd, 0.48, yTop - 0.02, o.pier);
      const n = Math.max(1, Math.round(Lk / (o.every || 5)));
      for (let i = 1; i < n; i++) { const a = -Lk / 2 + i * Lk / n; if (hits(a - pw / 2, a + pw / 2, 0.14)) continue; bx(k, a - pw / 2, a + pw / 2, f0 - 0.01, f0 + pd, 0.48, yTop - 0.02, o.pier); }
    }
    // a lintel over every window (precast, a touch wider than the opening), or one band at head height
    for (const p of O) {
      if (p.door && !p.glassDoor) continue;
      const top = p.top ?? 2.12, y1 = top + 0.24; if (o.band || y1 > h + 0.15) continue;
      bx(k, p.at - p.w / 2 - 0.16, p.at + p.w / 2 + 0.16, f0 - 0.01, f0 + 0.045, top + 0.05, y1, o.lintel || 'mhPrecast');
    }
    if (o.band) { let a = -E; const cuts = keep.map(q => [q[0], q[1]]).sort((p, q) => p[0] - q[0]); for (const [c0, c1] of [...cuts, [E, E]]) { if (c0 - a > 0.05) bx(k, a, c0, f0 - 0.01, f0 + 0.04, o.band[0], o.band[1], o.bandMat || 'mhPrecast'); a = Math.max(a, c1); } }
    // downspouts on the back and sides, off the corners (a scupper box at the top, a kick-out at the foot)
    if (k !== (o.front || 'n')) for (const sg of [-1, 1]) {
      const a = sg * (Lk / 2 - 1.1); if (hits(a - 0.2, a + 0.2, 0.05)) continue;
      bx(k, a - 0.05, a + 0.05, f0 + 0.01, f0 + 0.11, 0.1, h + 0.5, o.pipe || 'darkMetal');
      bx(k, a - 0.14, a + 0.14, f0, f0 + 0.2, h + 0.36, h + 0.6, o.pipe || 'darkMetal');
      bx(k, a - 0.06, a + 0.06, f0 + 0.01, f0 + 0.32, 0.05, 0.15, o.pipe || 'darkMetal');
    }
  }
  // the roof: HVAC units on curbs, vent stacks, a hatch — inside the roof's group (hidden from inside like the roof)
  if (RO.H && RO.H.roof && !LOW) K.sub(() => {
    const y0 = h + 0.22, G = geos(), M = K.MAT;
    for (const [lx, lz, sx, sz] of o.units || []) {
      const [cx, cz] = P(lx, lz);
      K.box(cx, y0, cz, sx / 2 + 0.08, y0 + 0.16, sz / 2 + 0.08, yaw, 'concrete');
      K.box(cx, y0 + 0.16, cz, sx / 2, y0 + 1.15, sz / 2, yaw, f => f === 'top' ? 'darkMetal' : f === 'bot' ? null : 'mhHvac');
      for (const fx of sx > 1.6 ? [-sx / 4, sx / 4] : [0]) { const [fx2, fz2] = P(lx + fx, lz); K.xadd(G.disc, M.black, K.mat4(fx2, y0 + 1.16, fz2, 0, Math.min(0.42, sz * 0.34), 0.02, Math.min(0.42, sz * 0.34)), false); K.xadd(G.disc, M.darkMetal, K.mat4(fx2, y0 + 1.18, fz2, 0, 0.08, 0.04, 0.08), false); }
      K.solid(cx, cz, sx / 2 + 0.08, sz / 2 + 0.08, yaw, y0 + 1.15, 'metal', y0);
      const [dx, dz] = P(lx + sx / 2 + 0.25, lz); K.box(dx, y0, dz, 0.22, y0 + 0.5, 0.22, yaw, 'mhHvac');   // the duct down through the roof
    }
    for (const [lx, lz, r2, hh] of o.vents || []) { const [vx, vz] = P(lx, lz); K.xadd(G.pipe, M.darkMetal, K.mat4(vx, y0, vz, 0, r2, hh, r2)); K.xadd(G.disc, M.darkMetal, K.mat4(vx, y0 + hh + 0.06, vz, 0, r2 * 1.8, 0.04, r2 * 1.8), false); }
    if (o.hatch) { const [hx2, hz2] = P(o.hatch[0], o.hatch[1]); K.box(hx2, y0, hz2, 0.5, y0 + 0.4, 0.5, yaw, f => f === 'top' ? 'mhHvac' : 'darkMetal'); }
  }, RO.H.roof);
}
// a parking lot in local (x0..x1, z0..z1): asphalt, kerbs, stall lines every 2.7 m (nStalls along x from the middle)
function lot(K, b, x0, z0, x1, z1, n = 8) {
  const a = b.P(x0, z0), c = b.P(x1, z1);
  K.slab(Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[0], c[0]), Math.max(a[1], c[1]), 'drive', 'concrete');
  const zm = (z0 + z1) / 2;
  for (let i = -n / 2; i <= n / 2; i++) { const sx = i * 2.7; if (sx < x0 + 0.5 || sx > x1 - 0.5) continue; for (const zz of [z0 + 2.5, z1 - 2.5]) b.box(sx - 0.05, 0.005, zz - 2.3, sx + 0.05, 0.016, zz + 2.3, 'roadWhite'); }
  b.box(x0, 0, z1 - 0.12, x1, 0.14, z1, 'curb');
  return zm;
}

// ================================================================ HOSPITAL
function hospital(K, D, A, LOW) {
  const X0 = -70, Z0 = 70, YAW = PI, W = 36, Dp = 22, h = 3.4, b = B(K, D, A, X0, Z0, YAW), M = K.MAT, G = geos();
  const RO = { h, t: 0.3, mat: 'mhRender', inMat: 'mhCinderB', floor: 'mhVinyl', ceilMat: 'ceilTile', name: 'Maple Hollow General Hospital', home: false, lit: true, frameMat: 'alu', sillMat: 'concrete',
    doors: [{ side: 'n', at: 0, w: 2.2, glassDoor: true }, { side: 'e', at: -4, w: 2.4, glassDoor: true }, { side: 's', at: -13, w: 1.0, col: 0xd8dcd8 }],
    windows: [{ side: 'n', at: 4.2, w: 2.6, sill: 0.6, top: 2.6 }, { side: 'n', at: -4.2, w: 2.6, sill: 0.6, top: 2.6 }, { side: 'n', at: 13, w: 1.8, sill: 1.2, top: 2.4, glassMat: 'frosted' },
      { side: 'w', at: -6, w: 1.6, sill: 1.2, top: 2.4, glassMat: 'frosted' }, { side: 'w', at: 0, w: 1.6, sill: 1.2, top: 2.4, glassMat: 'frosted' }, { side: 'w', at: 6, w: 1.6, sill: 1.2, top: 2.4, glassMat: 'frosted' },
      { side: 's', at: -6.5, w: 1.4, sill: 1.0, top: 2.2 }, { side: 's', at: 4, w: 1.4, sill: 1.0, top: 2.2 }, { side: 's', at: 13, w: 1.4, sill: 1.2, top: 2.2, glassMat: 'frosted' }] }, H = RO.H = K.room(X0, Z0, W, Dp, YAW, RO);   // [design] (RO: the outside is dressed from the same openings)
  const P0 = { id: 'hospital', name: 'Hospital', short: 'HOSPITAL', x: X0, z: Z0, hw: W / 2, hd: Dp / 2, yaw: YAW, H }; PLACES.push(P0);
  const ih = h, wm = 'mhCinderB';
  // ---- partitions ----
  b.wall(-8, -10.85, -8, 10.85, ih, wm, [{ p: 7, w: 1.8 }, { p: 1.5, w: 1.6 }]);
  b.wall(8, -10.85, 8, 10.85, ih, wm, [{ p: 8.2, w: 1.6, sill: 1.0, top: 2.0, glass: true, frameMat: 'alu' }, { p: 4.4, w: 0.95, door: true, dir: -1, col: 0xd8dcd8, interior: true }, { p: 1.5, w: 1.8 }]);
  b.wall(-7.9, 3, 7.9, 3, ih, wm, [{ p: 5, w: 1.6 }, { p: -5, w: 1.6 }]);
  b.wall(-7.9, 0, 7.9, 0, ih, wm, [{ p: -4, w: 0.95, door: true, dir: 1, col: 0xd8dcd8, interior: true }, { p: 4, w: 0.95, door: true, dir: -1, col: 0xd8dcd8, interior: true }]);
  b.wall(0, -10.85, 0, -0.1, ih, wm);
  b.wall(8.1, 3, 17.85, 3, ih, wm);
  // a wall guard rail along the corridor walls (hospital bumper rails)
  for (const [zz, gaps] of [[0.13, [[-4.5, -3.5], [3.5, 4.5]]], [2.87, [[-5.85, -4.15], [4.15, 5.85]]]]) { let a = -7.9; for (const [g0, g1] of [...gaps, [7.9, 7.9]]) { if (g0 - a > 0.1) b.box(a, 0.85, zz - 0.03, g0, 0.95, zz + 0.03, 'mhLam'); a = g1; } }
  // ---- reception + waiting ----
  b.blk(-3.2, 0, 4.8, 3.2, 1.1, 5.4, 'walnut', 'wood', { vault: true }); b.box(-3.3, 1.1, 4.75, 3.3, 1.15, 5.65, 'counterG'); b.box(-3.2, 0.72, 4.2, 3.2, 0.76, 4.8, 'counterG');
  for (const sx of [-1.6, 1.6]) { officeChair(K, ...b.P(sx, 3.8), b.yaw + PI); b.furn('chair', sx, 3.8, 0.47, 0); }
  { b.X(G.ubox, M.black, -1.6, 0.76, 4.55, PI, 0.44, 0.34, 0.04); b.X(G.ubox, M.screen, -1.6, 0.8, 4.53, PI, 0.4, 0.28, 0.01, 0, 0, false); b.X(G.ubox, M.black, 1.6, 0.76, 4.55, PI, 0.44, 0.34, 0.04); }
  b.cont('pharmacy', 0, 4.4, 0.9, 'Reception drawers', PI, H);
  b.board(A, 'screen', 0, 2.45, 3.12, 0, 1.3, 0.75);
  { const sm = signMat(K, (g, w, h) => { g.fillStyle = '#1a4a8a'; g.fillRect(0, 0, w, h); label(g, 'RECEPTION · CHECK-IN', w / 2, h / 2, 90, '#fff'); }, 1024, 160); b.X(G.plane, sm, 0, 1.82, 3.12, 0, 2.6, 0.4, 1, 0, 0, false); }
  { const er = signMat(K, (g, w, h) => { g.fillStyle = '#c81e1e'; g.fillRect(0, 0, w, h); label(g, '◀  EMERGENCY ROOM', w / 2, h / 2, 64, '#fff', 'bold', undefined, w * 0.92); }, 512, 128, 0.4); b.X(G.plane, er, -7.88, 2.55, 7, HP, 1.6, 0.4, 1, 0, 0, false); }
  { const ph = signMat(K, (g, w, h) => { g.fillStyle = '#2a7a4a'; g.fillRect(0, 0, w, h); label(g, 'PHARMACY  ▶', w / 2, h / 2, 70, '#fff', 'bold', undefined, w * 0.92); }, 512, 128, 0.4); b.X(G.plane, ph, 7.88, 2.4, 8.2, -HP, 1.4, 0.35, 1, 0, 0, false); }
  // the rows of linked seats facing the desk
  const seatRow = (x0, z, n, face) => { b.box(x0 - 0.1, 0.36, z - 0.04, x0 + n * 0.55 - 0.45, 0.42, z + 0.04, 'darkMetal'); for (const e of [x0, x0 + n * 0.55 - 0.55]) b.X(G.pipe, M.darkMetal, e, 0, z, 0, 0.03, 0.38, 0.03);
    for (let i = 0; i < n; i++) { const sx = x0 + i * 0.55; b.I(G.seat, M.mhBlueP, sx, 0, z, face); b.furn('chair', sx, z, 0.47, face + PI); }
    const [ax, az] = b.P(x0 + (n - 1) * 0.275, z); K.solid(ax, az, n * 0.275, 0.25, b.yaw, 0.95, 'metal', 0, { vault: true }); };
  for (const sx of [-1, 1]) for (const z of LOW ? [7.6] : [7.4, 9.2]) seatRow(sx > 0 ? 2.0 : -6.4, z, LOW ? 6 : 8, 0);
  { const [vx, vz] = b.P(-7.4, 9.8); D.drinksFridge && D.drinksFridge(vx, vz, b.yaw + HP); } b.cont('cooler', -7.2, 9.8, 1.0, 'Vending machine', HP, H);
  for (const [px, pz] of [[-7.3, 4.0], [7.3, 10.3]]) { const p = b.pt(px, pz); K.flowerPot(p.x, p.z); }
  b.panel(-4, 7, ih); b.panel(4, 7, ih); b.panel(0, 1.5, ih); b.panel(-5, 1.5, ih); b.panel(5, 1.5, ih);
  // a gurney and a wheelchair left in the corridor
  { b.box(-2.6, 0.72, 0.9, -0.6, 0.82, 1.6, 'pSheet'); b.box(-2.6, 0.66, 0.85, -0.6, 0.72, 1.65, 'pSteel'); for (const lx of [-2.5, -0.7]) for (const lz of [0.9, 1.6]) { b.X(G.pipe, M.chrome, lx, 0.08, lz, 0, 0.015, 0.6, 0.015); b.X(G.ball, M.black, lx, 0.06, lz, 0, 0.06, 0.06, 0.06); } b.sol(-2.6, 0.85, -0.6, 1.65, 0.85, 'metal', 0, { vault: true }); }
  { b.box(1.5, 0.45, 2.15, 2.0, 0.5, 2.65, 'black'); b.box(1.5, 0.5, 2.6, 2.0, 0.95, 2.65, 'black'); for (const s of [1.48, 2.02]) b.X(G.disc, M.darkMetal, s, 0.3, 2.4, 0, 0.3, 0.02, 0.3, 0, HP); b.sol(1.45, 2.1, 2.05, 2.7, 0.95, 'metal', 0, { vault: true }); }
  // ---- the ER ward: beds along both walls, curtains, monitors, the nurses' station, a crash cart ----
  const west = LOW ? [-8.5, -4.5, -0.5, 4.5] : [-8.6, -5.3, -2.0, 1.3, 4.6, 8.4], east = LOW ? [-8.5] : [-8.6, -5.0];
  const bedAt = (lx, lz, headDir, i) => {
    const [wx, wz] = b.P(lx, lz); hospitalBed(K, wx, wz, b.yaw + (headDir < 0 ? PI : 0), i % 3 === 1);
    b.furn('bed', lx, lz, 0.72, headDir < 0 ? -HP : HP, { w: 0.9, l: 2.0, name: 'the hospital bed' });
    const mx = lx + headDir * 0.9, mz = lz + 0.75;
    b.X(G.pipe, M.chrome, mx, 0, mz, 0, 0.02, 1.35, 0.02); b.abox(A, { pz: 'monitor', side: 'white', top: 'white' }, mx, 1.35, mz, 0.2, 1.68, 0.06, -headDir * HP);
    b.box(lx - 1.05, 3.1, lz + 0.97, lx + 1.05, 3.14, lz + 1.0, 'chrome');
    if (i % 2 === 0) b.box(lx - 1.0, 0.35, lz + 0.98, lx + 0.3, 3.1, lz + 0.99, 'mhCurtain');
  };
  west.forEach((z, i) => bedAt(-16.8, z, -1, i)); east.forEach((z, i) => bedAt(-9.2, z, 1, i + 1));
  west.forEach((z, i) => { if (i % 2) return; const px = -17.55, pz = z - 0.8; b.abox(D.A, { pz: 'drawers3', side: 'white', top: 'white' }, px, 0, pz, 0.22, 0.75, 0.2, HP); b.sol(px - 0.2, pz - 0.22, px + 0.2, pz + 0.22, 0.75, 'wood', 0, { vault: true }); b.cont('medicine', px + 0.3, pz, 0.8, 'Bedside cabinet', HP, H); });
  b.blk(-12.4, 0, 6.8, -10.4, 1.05, 7.5, 'walnut', 'wood', { vault: true }); b.box(-12.45, 1.05, 6.75, -10.35, 1.1, 7.55, 'counterG'); b.cont('pharmacy', -11.4, 7.1, 1.0, "Nurses' station", PI, H);
  { b.abox(D.A, { pz: 'drawers3', side: 'white', top: 'white' }, -12.2, 0, 3.2, 0.32, 0.95, 0.25, HP); b.box(-12.55, 0.95, 2.9, -11.85, 0.99, 3.5, 'redPaint'); b.sol(-12.5, 2.95, -11.9, 3.45, 0.99, 'metal', 0, { vault: true }); b.cont('medicine', -12.0, 3.2, 0.9, 'Crash cart', HP, H, { fixed: [['medkit', 1]] }); }
  D.medCabinet(...b.P(-17.6, 10.0), b.yaw + HP, { w: 1.0 });
  for (const z of [-6, 0, 6]) b.panel(-12.8, z, ih);
  // ---- exam / X-ray room and the supply room ----
  b.blk(-6.2, 0.72, -7.6, -3.8, 0.85, -6.8, 'pSteel', 'metal', { vault: true }); b.box(-6.15, 0.85, -7.55, -3.85, 0.95, -6.85, 'pMat'); b.box(-6.0, 0.95, -7.5, -4.0, 0.955, -6.9, 'white');
  b.abox(A, { pz: 'xray', side: 'white', top: 'white' }, -4.0, 1.3, -10.75, 0.75, 1.95, 0.05, 0);
  D.kitchenRun(...b.P(-2.0, -0.45), b.yaw + PI, [{ k: 'cab', w: 0.8 }, { k: 'sink', w: 0.8 }, { k: 'drawers3', w: 0.6 }], { top: 'dzLaminate', props: false });
  b.cont('medicine', -2.0, -0.9, 0.9, 'Exam room cupboard', PI, H);
  for (const lx of LOW ? [2.5] : [2.0, 5.5]) rack(b, lx - 0.35, -7.6, lx + 0.35, -4.4, 1.9, ['px', 'nx']);
  b.cont('medicine', 3.0, -6, 1.0, 'Supply shelves', HP, H); b.cont('pharmacy', 6.2, -9.8, 1.0, 'Supply room cabinet', 0, H);
  D.medCabinet(...b.P(6.2, -10.5), b.yaw, { w: 1.0 });
  b.panel(-4, -5.5, ih); b.panel(4, -5.5, ih);
  // ---- the pharmacy: shelving aisles of meds, the pick-up counter at the window ----
  for (const lx of LOW ? [12.5] : [11.4, 14.4]) rack(b, lx - 0.3, 4.2, lx + 0.3, 9.8, 1.95, ['px', 'nx']);
  rack(b, 17.25, 3.8, 17.84, 10.2, 2.1, ['px', 'nx']);
  rack(b, 10.5, 10.27, 16.5, 10.84, 2.1, ['pz', 'nz']);
  b.blk(8.2, 0, 7.2, 9.0, 1.0, 9.2, 'walnut', 'wood', { vault: true }); b.box(8.15, 1.0, 7.15, 9.05, 1.04, 9.25, 'counterG');
  b.cont('pharmacy', 12.0, 5.6, 1.1, 'Pharmacy shelves', HP, H); b.cont('pharmacy', 17.0, 7.0, 1.2, 'Pharmacy wall shelves', -HP, H);
  b.cont('pharmacy', 13.5, 10.0, 1.0, 'Prescription bins', PI, H, { fixed: [['antibiotics', 2]] });
  if (!LOW) b.cont('pharmacy', 15.0, 8.5, 1.1, 'Pharmacy shelves', HP, H);
  b.panel(13, 5, ih); b.panel(13, 9, ih);
  // ---- the trauma room off the ambulance bay ----
  for (const lz of LOW ? [-6] : [-7.5, -2.5]) {
    b.blk(11.0, 0.7, lz - 0.45, 13.2, 0.82, lz + 0.45, 'pSheet', 'metal', { vault: true }); b.box(11.0, 0.5, lz - 0.45, 13.2, 0.7, lz + 0.45, 'pSteel');
    b.X(G.pipe, M.chrome, 12.1, 2.4, lz, 0, 0.02, 0.98, 0.02); b.X(G.disc, M.white, 12.1, 2.35, lz, 0, 0.4, 0.08, 0.4); b.X(G.disc, M.mhPanel, 12.1, 2.30, lz, 0, 0.32, 0.01, 0.32, 0, 0, false);
    b.X(G.pipe, M.chrome, 10.7, 0, lz + 0.6, 0, 0.02, 1.35, 0.02); b.abox(A, { pz: 'monitor', side: 'white', top: 'white' }, 10.7, 1.35, lz + 0.6, 0.2, 1.68, 0.06, HP);
    b.furn('bed', 12.1, lz, 0.82, HP, { w: 0.85, l: 2.1, name: 'the trauma table' });
  }
  for (const z of [-10.4, -9.2]) D.medCabinet(...b.P(9.0 + (z + 10.4) * 1.6, -10.5), b.yaw, { w: 1.0 });
  b.cont('medicine', 9.5, -10.0, 1.0, 'Trauma supplies', 0, H, { fixed: [['bandage', 3]] });
  b.cont('medicine', 15.5, 2.4, 0.9, 'Trauma cart', PI, H); b.abox(D.A, { pz: 'drawers3', side: 'white', top: 'white' }, 15.5, 0, 2.55, 0.32, 0.95, 0.25, PI); b.sol(15.18, 2.3, 15.82, 2.8, 0.95, 'metal', 0, { vault: true });
  b.panel(12, -5, ih); b.panel(15, -5, ih);
  b.light(0, 2.9, 6, 0xf6f8ff, 5, 14); b.light(-12.8, 2.9, -1, 0xeaf4ff, 5, 15); b.light(13, 2.9, 7, 0xf4fff4, 4, 10); b.light(13, 2.9, -5, 0xf6f8ff, 4, 11);
  // ---- outside: the canopy and the sign, the ambulance bay, the lot ----
  b.box(-3.2, 2.7, 11.15, 3.2, 2.88, 14.2, f => f === 'bot' ? 'ceilTile' : f === 'top' ? 'concrete' : 'alu');
  for (const sx of [-3.0, 3.0]) { b.X(G.pipe, M.alu || M.chrome, sx, 0, 14.0, 0, 0.08, 2.7, 0.08); b.sol(sx - 0.09, 13.91, sx + 0.09, 14.09, 2.7, 'metal'); }
  { const sm = signMat(K, (g, w, h) => { g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, w, h); g.fillStyle = '#c81e1e'; const c = h / 2, s = h * 0.3; g.fillRect(40, c - s * 0.33, s * 2, s * 0.66); g.fillRect(40 + s * 0.67, c - s, s * 0.66, s * 2); label(g, 'MAPLE HOLLOW GENERAL', w * 0.56, h * 0.36, 62, '#1a3a6a', 'bold', 'Helvetica, Arial, sans-serif', w * 0.78); label(g, 'HOSPITAL', w * 0.56, h * 0.72, 66, '#1a3a6a'); }, 1024, 256, 0.25);
    b.box(-4.6, 2.92, 11.15, 4.6, 3.58, 11.2, 'alu'); b.X(G.plane, sm, 0, 3.25, 11.21, 0, 9.0, 0.62, 1, 0, 0, false); }
  { // the ambulance bay: a canopy on four posts, EMERGENCY over it, hatching on the ground, the ambulance backed in
    b.box(18.15, 3.6, -9, 27, 3.82, 1.2, f => f === 'bot' ? 'ceilTile' : f === 'top' ? 'concrete' : 'alu');
    for (const [px, pz] of [[26.6, -8.6], [26.6, 0.8]]) { b.X(G.pipe, M.redPaint, px, 0, pz, 0, 0.12, 3.6, 0.12); b.sol(px - 0.14, pz - 0.14, px + 0.14, pz + 0.14, 3.6, 'metal'); }
    const em = signMat(K, (g, w, h) => { g.fillStyle = '#c81e1e'; g.fillRect(0, 0, w, h); label(g, 'EMERGENCY', w / 2, h / 2, 120, '#fff'); }, 1024, 192, 0.9);
    b.box(26.9, 3.82, -6.1, 27.0, 4.62, -1.7, 'alu'); b.X(G.plane, em, 27.01, 4.22, -3.9, HP, 4.3, 0.76, 1, 0, 0, false);
    b.X(G.plane, em, 18.17, 3.2, -4, HP, 2.6, 0.42, 1, 0, 0, false);
    for (let i = 0; i < 6; i++) b.box(19.5 + i * 1.2, 0.005, -7.5, 19.75 + i * 1.2, 0.016, -0.5, 'yellowPaint');
    const am = b.pt(23.6, -4); K.ambulance(am.x, am.z, b.yaw + HP);
    K.slab(...rect(b, 18.2, -10, 34, 2), 'drive', 'concrete');
  }
  lot(K, b, -14, 15, 14, 30, 9);
  dress(K, X0, Z0, YAW, W, Dp, h, RO, { pier: 'mhBand', band: [2.74, 3.02], bandMat: 'mhBand', keep: { n: [[-4.9, 4.9]], e: [[-9.5, 1.6]] }, every: 4.5, units: [[-10, -3, 2.6, 1.5], [-4, -6, 2.6, 1.5], [10, 4, 1.8, 1.2]], vents: [[3, 7, 0.1, 1.1], [14, -7, 0.07, 0.8], [-15, 6, 0.08, 0.7]], hatch: [6, -8] });   // [design]
  b.box(-1.4, 0, 11.15, 1.4, 0.02, 15, 'concrete');
  for (const [px, pz] of [[-6.5, 12.0], [-10, 12.0], [-13.5, 12.0], [6.5, 12.0], [10, 12.0], [13.5, 12.0]]) K.bush(...Object.values(b.pt(px, pz)), 1.0);
  { const l = b.pt(-15, 22); K.streetLamp(l.x, l.z, b.yaw - HP); const l2 = b.pt(15, 22); K.streetLamp(l2.x, l2.z, b.yaw + HP); }
  { const c = b.pt(-6, 19); K.car(c.x, c.z, b.yaw + 0.05, 2, 'suv'); const c2 = b.pt(8.5, 24.5); K.car(c2.x, c2.z, b.yaw + PI - 0.03, 4, 'sedan'); }
  K.chaos(X0, Z0, () => { for (const [bx2, bz2, s] of [[-13, -2, 0.9], [-12, 4, 0.6], [12, -5, 1.0], [0, 6, 0.6], [3, 1.4, 0.5], [21, -4, 0.8]]) { const p = b.pt(bx2, bz2); K.blood(p.x, p.z, s, 0.036); } }, 'hospMess');
  P0.spots = [['z', -13, -6.5, {}], ['z', -12.5, 0, {}], ['z', -15.4, 2.9, { lying: true }], ['z', -3.5, 7.8, {}], ['z', 12.4, -4.6, {}],
    ...(LOW ? [] : [['z', -13.2, 5.2, {}], ['z', 3.0, 1.5, {}], ['z', 12.5, 6.6, {}], ['z', -15.4, -3.6, { lying: true }], ['z', 4.6, -7.5, {}]])];
  return P0;
}
// a pharmacy rack: steel ends and top, meds on the long faces (world-UV tiling, so the boxes keep their size)
function rack(b, x0, z0, x1, z1, h, long) { b.box(x0, 0.06, z0, x1, h, z1, f => long.includes(f) ? 'mhMeds' : f === 'bot' ? null : 'pSteel'); b.box(x0 + 0.02, 0, z0 + 0.02, x1 - 0.02, 0.06, z1 - 0.02, 'black'); b.sol(x0, z0, x1, z1, h, 'metal'); }
const rect = (b, x0, z0, x1, z1) => { const a = b.P(x0, z0), c = b.P(x1, z1); return [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[0], c[0]), Math.max(a[1], c[1])]; };

// ================================================================ HIGH SCHOOL (+ the gym)
function school(K, D, A, LOW) {
  const X0 = 68, Z0 = 72, YAW = PI, W = 42, Dp = 24, h = 3.6, b = B(K, D, A, X0, Z0, YAW), M = K.MAT, G = geos();
  const winN = [-18.6, -14.7, -10.4, -6.3, 6.3, 10.4, 14.7, 18.6].map(lx => ({ side: 'n', at: -lx, w: 2.6, sill: 0.9, top: 2.75 }));
  const RO = { h, t: 0.3, mat: 'brick', inMat: 'mhCinder', floor: 'mhVCT', ceilMat: 'ceilTile', name: 'Maple Hollow High School', home: false, lit: true, frameMat: 'alu', sillMat: 'concrete',
    doors: [{ side: 'n', at: 0, w: 2.4, glassDoor: true }, { side: 'w', at: 0, w: 1.2, glassDoor: true }, { side: 'e', at: 0, w: 1.2, glassDoor: true }, { side: 's', at: 10.25, w: 2.0, door: false }],
    windows: [...winN, { side: 'n', at: 2.7, w: 1.3, sill: 0.9, top: 2.75 }, { side: 'n', at: -2.7, w: 1.3, sill: 0.9, top: 2.75 }, { side: 's', at: -16, w: 3.0, sill: 0.9, top: 2.7 }, { side: 's', at: -9, w: 3.0, sill: 0.9, top: 2.7 }] }, H = RO.H = K.room(X0, Z0, W, Dp, YAW, RO);   // [design] (RO: the outside is dressed from the same openings)
  const P0 = { id: 'school', name: 'High School', short: 'SCHOOL', x: X0, z: Z0, hw: W / 2, hd: Dp / 2, yaw: YAW, H }; PLACES.push(P0);
  const ih = h, wm = 'mhCinder';
  // ---- the corridor walls (classroom doors), the room dividers ----
  const cls = [[-20.85, -12.5, 'chalk'], [-12.5, -4, 'chalk2'], [4, 12.5, 'chalk'], [12.5, 20.85, 'chalk2']];
  const cDoor = [-15.0, -6.2, 6.2, 15.0];
  b.wall(-20.85, 1.5, 20.85, 1.5, ih, wm, [...cDoor.map((p, i) => ({ p, w: 0.95, door: true, dir: i % 2 ? 1 : -1, col: 0x8a6a48, interior: true })), { p: 0, w: 3.2 }]);
  b.wall(-20.85, -1.5, 20.85, -1.5, ih, wm, [{ p: -15, w: 2.0 }, { p: -7.5, w: 2.0 }, { p: 2.0, w: 0.95, door: true, dir: 1, col: 0x8a6a48, interior: true }, { p: 10.25, w: 3.3 }, { p: 16.4, w: 0.95, door: true, dir: -1, col: 0x8a6a48, interior: true }]);
  for (const x of [-12.5, -4, 4, 12.5]) b.wall(x, 1.6, x, 11.85, ih, wm);
  b.wall(-4, -11.85, -4, -1.6, ih, wm); b.wall(8.5, -11.85, 8.5, -1.6, ih, wm); b.wall(12, -11.85, 12, -1.6, ih, wm);
  // ---- the classrooms: chalkboard on the west wall, rows of desks facing it, the teacher's desk, a flag, a clock ----
  const cols = LOW ? 3 : 4, rows = LOW ? 3 : 5;
  cls.forEach(([x0, x1, ch], ci) => {
    const wx = x0 + 0.12;   // the board's wall face
    b.board(A, ch, wx + 0.04, 1.55, 6.8, HP, 3.6, 1.2, 'alu');
    b.box(wx, 0.9, 5.0, wx + 0.1, 0.93, 8.6, 'alu');   // the chalk tray
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const dx = x0 + 3.3 + c * 1.3, dz = 3.0 + r * 1.65 + (LOW ? 0.6 : 0);
      if (dx > x1 - 0.9) continue;
      b.I(G.deskTop, M.mhLam, dx, 0, dz, -HP); b.I(G.deskFrame, M.darkMetal, dx, 0, dz, -HP); b.I(G.deskSeat, ci % 2 ? M.mhOrangeP : M.mhBlueP, dx, 0, dz, -HP);
      b.sol(dx - 0.45, dz - 0.32, dx + 0.32, dz + 0.32, 0.76, 'wood', 0, { vault: true });
      b.furn('chair', dx + 0.18, dz, 0.47, -HP, { name: 'the desk' });
    }
    officeDesk(b, x0 + 1.4, 9.6, HP, { top: 'oak' }); b.cont('dresser', x0 + 1.4, 9.1, 0.6, "Teacher's desk", HP, H);
    b.abox(D.A, { pz: 'cabWood2', side: 'white', top: 'white' }, x1 - 0.45, 0, 10.6, 0.5, 1.9, 0.3, -HP); b.sol(x1 - 0.75, 10.1, x1 - 0.15, 11.1, 1.9, 'wood');
    if (ci < 2 || !LOW) b.cont('cabinet', x1 - 0.6, 10.6, 1.1, 'Supply cupboard', -HP, H);
    // a bookshelf on the back wall, a clock and a flag over the board, posters
    b.box(x1 - 0.44, 0, 3.0, x1 - 0.14, 1.4, 5.4, 'darkWood'); for (let s = 0; s < 3; s++) b.box(x1 - 0.42, 0.15 + s * 0.45, 3.05, x1 - 0.15, 0.45 + s * 0.45, 5.35, 'books'); b.sol(x1 - 0.46, 3.0, x1 - 0.12, 5.4, 1.4, 'wood');
    b.X(G.disc, M.clockFace || M.white, wx + 0.03, 2.75, 4.2, 0, 0.17, 0.03, 0.17, 0, HP, false);
    b.X(G.plane, flagMat(K), wx + 0.03, 2.65, 9.2, HP, 0.7, 0.42, 1, 0, 0, false);
    for (const [pz, art] of [[2.6, 'art0'], [10.6, 'art2']]) b.box(x1 - 0.13, 1.4, pz - 0.35, x1 - 0.11, 2.2, pz + 0.35, art in M ? art : 'white');
    b.panel((x0 + x1) / 2 - 1.5, 4.5, ih, true); b.panel((x0 + x1) / 2 + 1.5, 4.5, ih, true); b.panel((x0 + x1) / 2 - 1.5, 9, ih, true); b.panel((x0 + x1) / 2 + 1.5, 9, ih, true);
  });
  // ---- the lobby: trophy cases, the front office counter, a bench, the school crest on the floor ----
  for (const sx of [-1, 1]) { b.abox(A, { pz: 'trophy', side: 'darkWood' in M ? 'steel' : 'steel', top: 'steel' }, sx * 3.62, 0.5, 6.5, 1.4, 2.4, 0.22, -sx * HP); b.box(sx * 3.4, 0, 5.1, sx * 3.85, 0.5, 7.9, 'darkWood'); b.sol(sx * 3.4, 5.1, sx * 3.88, 7.9, 2.4, 'glass'); }
  for (const sx of [-1, 1]) { const bx = sx * 2.6; b.blk(bx - 0.9, 0.42, 11.2, bx + 0.9, 0.47, 11.6, 'darkWood', 'wood', { vault: true }); for (const o of [-0.7, 0.7]) b.box(bx + o - 0.04, 0, 11.25, bx + o + 0.04, 0.42, 11.55, 'darkMetal'); for (const o of [-0.45, 0.45]) b.furn('bench', bx + o, 11.4, 0.47, PI); }
  { const cm = signMat(K, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(122,26,26,0.92)'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.46, 0, 7); g.fill(); g.strokeStyle = 'rgba(240,192,48,0.95)'; g.lineWidth = 14; g.stroke(); label(g, 'MHHS', w / 2, h * 0.44, 120, '#f0c030'); label(g, 'HAWKS', w / 2, h * 0.64, 64, '#fff'); }, 512, 512); cm.transparent = true; cm.depthWrite = false; cm.polygonOffset = true; cm.polygonOffsetFactor = -2; b.X(G.plane, cm, 0, 0.034, 6.0, 0, 3.0, 3.0, 1, -HP, 0, false); }
  b.panel(-1.5, 6, ih); b.panel(1.5, 6, ih); b.panel(0, 3, ih);
  // ---- the corridor: lockers down both walls (some you can open and search), notice boards ----
  const runs = [[-20.6, -15.5, 1], [-14.5, -6.7, 1], [-5.7, -1.7, 1], [1.7, 5.7, 1], [6.7, 14.5, 1], [15.5, 20.6, 1], [-20.6, -16.1, -1], [-13.9, -8.6, -1], [-6.4, 1.4, -1], [2.6, 8.4, -1], [12.2, 15.8, -1], [17.0, 20.6, -1]];
  let searchN = 0; const SEARCH_MAX = LOW ? 6 : 12, r = rng(91);
  for (const [a0, a1, sd] of runs) {
    const z = sd * (1.5 - 0.1 - 0.23), ly = sd > 0 ? PI : 0;   // the lockers stand against the wall, fronts facing into the corridor
    const n = Math.floor((a1 - a0) / 0.6); if (n < 1) continue;
    const x0 = (a0 + a1) / 2 - n * 0.3;
    for (let i = 0; i < n; i++) {
      const ux = x0 + 0.3 + i * 0.6;
      const searchable = searchN < SEARCH_MAX && (i % 3 === 1) && r() < 0.8;
      if (!searchable) { b.abox(A, { pz: 'locker', side: 'steel', top: 'steel' }, ux, 0.08, z, 0.299, 1.85, 0.22, ly); continue; }
      searchN++;
      // half the unit is a hinged door that swings open when searched (its own mesh); the other half is drawn shut
      b.abox(A, { pz: 'lockerIn', side: 'steel', top: 'steel' }, ux - 0.15, 0.08, z, 0.149, 1.85, 0.22, ly);
      b.abox(A, { pz: 'lockerDoor', side: 'steel', top: 'steel' }, ux + 0.15, 0.08, z, 0.149, 1.85, 0.22, ly);
      // the leaf: hinged on the unit's outer edge, swinging out into the corridor
      const zf = z - sd * 0.232, [hx, hz] = b.P(ux - 0.3, zf), piv = new THREE.Group();
      piv.position.set(hx, 0.08, hz); piv.rotation.y = b.yaw; K.level.add(piv);
      const leaf = new THREE.Mesh(atlasBox(A, 0.29, 1.76, 0.02, { pz: 'lockerDoor', nz: 'lockerDoor', side: 'steel' }), A.mat);
      leaf.position.set(0.15, 0.885, 0); leaf.castShadow = false; leaf.receiveShadow = true; piv.add(leaf);
      const [cx, cz] = b.P(ux - 0.15, z - sd * 0.3);
      K.container(r() < 0.5 ? 'cabinet' : 'dresser', cx, cz, 1.1, 'Locker ' + (200 + ((r() * 300) | 0)), b.yaw + ly, H, { parts: [{ o: piv, a: sd > 0 ? 1.9 : -1.9, axis: 'y' }] });
    }
    { const [px, pz] = b.P((a0 + a1) / 2, z); K.box(px, 0, pz, (a1 - a0) / 2, 0.08, 0.2, b.yaw, 'dzPlinth' in M ? 'dzPlinth' : 'black'); }
    b.sol(a0, z - 0.23, a1, z + 0.23, 1.85, 'metal');
  }
  for (const [px, sd] of [[-10.3, 1], [10.3, -1]]) b.board(A, 'notice', px, 2.45, sd * 1.38, sd > 0 ? PI : 0, 1.6, 0.6, 'darkWood');
  for (let x = -18; x <= 18; x += 4) b.panel(x, 0, ih);
  // ---- the cafeteria: the servery, the kitchen behind it, the tables, the menu ----
  { const [sx, sz] = b.P(-16.3, -6.6); D.servery(sx, sz, b.yaw + HP, { w: 6.0 }); }
  { const [tx, tz] = b.P(-15.2, -9.8); D.trays(tx, 0.92, tz, b.yaw, 10); }
  D.kitchenRun(...b.P(-20.5, -6.4), b.yaw + HP, [{ k: 'cab', w: 0.8 }, { k: 'hob', w: 0.9 }, { k: 'oven', w: 0.9 }, { k: 'sink', w: 0.9 }, { k: 'drawers3', w: 0.6 }, { k: 'cab', w: 0.8 }], { steel: true, top: 'dzSteel' });
  { const [hx, hz] = b.P(-20.45, -6.6); D.hood && D.hood(hx, 2.1, hz, b.yaw + HP, 1.8); }
  { const [fx, fz] = b.P(-18.5, -11.4); D.fridge(fx, fz, b.yaw, { steel: true }); }
  { const [px, pz] = b.P(-18.6, -3.0); D.prepTable(px, pz, b.yaw + PI, { w: 1.6 }); }
  b.cont('fridge', -18.5, -10.9, 1.1, 'Kitchen fridge', 0, H); b.cont('pantry', -20.2, -8.2, 0.9, 'Kitchen cupboards', HP, H); b.cont('store', -16.0, -6.6, 1.0, 'Lunch counter', HP, H);
  if (!LOW) b.cont('pantry', -20.2, -4.2, 0.9, 'Dry stores', HP, H);
  b.abox(A, { pz: 'menu', side: 'steel', top: 'steel' }, -12, 1.8, -11.75, 1.2, 2.7, 0.04, 0);
  const tabs = LOW ? [[-12.4, -8.6], [-12.4, -4.4], [-7.6, -8.6], [-7.6, -4.4]] : [[-12.4, -9.6], [-12.4, -6.6], [-12.4, -3.6], [-7.6, -9.6], [-7.6, -6.6], [-7.6, -3.6]];
  for (const [tx, tz] of tabs) {
    b.box(tx - 1.6, 0.72, tz - 0.4, tx + 1.6, 0.76, tz + 0.4, 'mhLam'); b.box(tx - 1.55, 0.7, tz - 0.36, tx + 1.55, 0.72, tz + 0.36, 'metal');
    for (const sd of [-1, 1]) { b.box(tx - 1.5, 0.44, tz + sd * 0.72 - 0.15, tx + 1.5, 0.47, tz + sd * 0.72 + 0.15, 'mhBlueP'); for (const o of [-1.3, 0, 1.3]) b.furn('bench', tx + o, tz + sd * 0.72, 0.47, sd > 0 ? PI : 0); }
    for (const o of [-1.2, 1.2]) { for (const q of [-0.22, 0.22]) b.X(G.pipe, M.metal, tx + o, 0, tz + q, 0, 0.022, 0.72, 0.022); b.box(tx + o - 0.025, 0.02, tz - 0.8, tx + o + 0.025, 0.06, tz + 0.8, 'metal'); b.box(tx + o - 0.02, 0.4, tz - 0.8, tx + o + 0.02, 0.44, tz + 0.8, 'metal'); }
    b.sol(tx - 1.6, tz - 0.9, tx + 1.6, tz + 0.9, 0.76, 'metal', 0, { vault: true });
    if (r() < 0.6) { const [qx, qz] = b.P(tx + (r() - 0.5) * 2, tz + (r() - 0.5) * 0.3); D.trays(qx, 0.76, qz, b.yaw + r(), 1, true); }
  }
  for (const [px, pz] of [[-5, -11.2], [-11, -2.1]]) { const p = b.pt(px, pz); K.trashBin(p.x, p.z, b.yaw); }
  { const [vx, vz] = b.P(-4.5, -9.2); D.drinksFridge && D.drinksFridge(vx, vz, b.yaw - HP); } b.cont('cooler', -4.6, -9.2, 1.0, 'Drinks machine', -HP, H);
  for (const [px, pz] of [[-13, -9], [-8, -9], [-13, -4.5], [-8, -4.5], [-18, -6.6]]) b.panel(px, pz, ih);
  // [design] the walls dressed: the HAWKS banner over the tables, a notice board by the menu, a second one by the door
  b.board(A, 'gym', -4.16, 2.15, -5.4, -HP, 2.4, 1.5, 'alu'); b.board(A, 'notice', -8.4, 1.6, -11.82, 0, 1.4, 0.9, 'alu'); if (!LOW) b.board(A, 'notice', -11.2, 1.6, -1.68, PI, 1.2, 0.8, 'alu');
  // ---- the science room ----
  b.board(A, 'chalk', -3.84, 1.55, -6.6, HP, 3.4, 1.2, 'alu');
  for (const [lx, lz] of (LOW ? [[0, -9], [3.5, -5]] : [[0, -9.2], [4, -9.2], [0, -5.4], [4, -5.4]])) {
    D.kitchenRun(...b.P(lx, lz), b.yaw - HP, [{ k: 'cab', w: 0.9 }, { k: 'sink', w: 0.8 }, { k: 'drawers3', w: 0.6 }], { top: 'dzGranite', d: 0.75, splash: null, props: false });
    for (const o of [-0.7, 0.2, 0.8]) { b.X(G.pipe, M.darkMetal, lx + 0.75, 0, lz + o, 0, 0.02, 0.62, 0.02); b.X(G.disc, M.black, lx + 0.75, 0.62, lz + o, 0, 0.17, 0.04, 0.17); b.furn('chair', lx + 0.75, lz + o, 0.66, -HP, { name: 'the lab stool' }); }
  }
  b.cont('kitchen2', 7.6, -10.9, 1.0, 'Chemical store', -HP, H); b.abox(D.A, { pz: 'steelDoor', side: 'steel', top: 'steel' }, 7.9, 0, -10.9, 0.5, 1.95, 0.3, -HP); b.sol(7.6, -11.4, 8.2, -10.4, 1.95, 'metal');
  for (const [px, pz] of [[0, -9], [4, -9], [0, -4], [4, -4]]) b.panel(px, pz, ih, true);
  // ---- the teachers' lounge (and the nurse's first-aid cabinet) ----
  b.blk(13.0, 0, -11.0, 17.2, 0.42, -10.1, 'fabric1' in M ? 'fabric1' : 'fabric0', 'cloth', { vault: true }); b.box(13.0, 0.42, -11.0, 17.2, 0.95, -10.75, 'fabric1' in M ? 'fabric1' : 'fabric0');
  for (const o of [13.8, 15.1, 16.4]) b.furn('chair', o, -10.5, 0.42, 0, { name: 'the sofa' });
  b.blk(14.0, 0.4, -8.6, 16.2, 0.44, -7.8, 'oak', 'wood', { vault: true });
  D.kitchenRun(...b.P(20.5, -6), b.yaw - HP, [{ k: 'cab', w: 0.8 }, { k: 'sink', w: 0.8 }, { k: 'drawers3', w: 0.6 }, { k: 'cab', w: 0.8 }], { top: 'dzLaminate' });
  { const [cx, cz] = b.P(20.55, -5.0); D.coffee(cx, 0.9, cz, b.yaw - HP); const [mx, mz] = b.P(20.55, -7.0); if (D.microwave) D.microwave(mx, 0.9, mz, b.yaw - HP); }
  b.cont('kitchen2', 20.2, -6, 0.9, 'Lounge cupboards', -HP, H); D.medCabinet(...b.P(12.32, -6.5), b.yaw + HP, { w: 1.0 }); b.cont('medicine', 12.6, -6.5, 1.2, "Nurse's first-aid cabinet", HP, H);
  b.board(A, 'notice', 19.2, 1.6, -1.62, PI, 1.6, 0.9, 'darkWood');
  b.panel(15, -5, ih); b.panel(18, -9, ih);
  b.light(0, 3.1, 0, 0xf6f4ec, 5, 16); b.light(-10, 3.1, -6.5, 0xfff2d8, 5, 13); b.light(-12, 3.1, 7, 0xf6f4ec, 4, 12); b.light(12, 3.1, 7, 0xf6f4ec, 4, 12);
  // ---- THE GYM (its own building behind, through the passage) ----
  const gx = 10.25, gz = -20.3, gw = 22, gd = 16, gh = 6.5, [GX, GZ] = b.P(gx, gz);
  const RG = { h: gh, t: 0.3, mat: 'brick', inMat: 'mhCinderG', floor: 'mhGym', ceilMat: 'ceiling', name: 'Hawks Gymnasium', home: false, lit: true, frameMat: 'alu', step: 'wood',
    doors: [{ side: 'n', at: 0, w: 1.6, col: 0x8a2a20, interior: true }, { side: 's', at: -8.5, w: 1.2, col: 0x8a2a20 }, { side: 'e', at: -4, w: 1.2, col: 0x8a2a20 }],
    windows: [{ side: 'n', at: 2.6, w: 1.6, sill: 4.6, top: 6.0 }, { side: 'n', at: -2.6, w: 1.6, sill: 4.6, top: 6.0 }, ...[-3, 3, 7].map(a => ({ side: 's', at: a, w: 2.4, sill: 4.6, top: 6.0 })), { side: 'w', at: 3, w: 2.4, sill: 4.6, top: 6.0 }, { side: 'w', at: -3, w: 2.4, sill: 4.6, top: 6.0 }, { side: 'e', at: 4, w: 2.4, sill: 4.6, top: 6.0 }] }, HG = RG.H = K.room(GX, GZ, gw, gd, YAW, RG);   // [design]
  b.box(gx - 1.1, 0, -12.46, gx + 1.1, 0.03, -11.84, 'mhVCT');   // the threshold between the two buildings
  const g = B(K, D, A, GX, GZ, YAW), r2 = rng(33);
  { const [cx, cz] = g.P(0, 0.4); K.xadd(G.plane, M.mhCourt, K.mat4(cx, 0.033, cz, g.yaw, 19.5, 9.75, 1, -HP, 0), false); }
  // hoops at both ends: a backboard on a steel frame from the wall, the rim, a net (a cone of white)
  for (const sd of [-1, 1]) {
    const bx = sd * 9.6;
    g.beam([sd * 10.85, 3.6, 0.4], [sd * 9.8, 3.4, 0.4], 0.08, 0.08, M.darkMetal); g.beam([sd * 10.85, 5.2, 0.4], [sd * 9.8, 3.6, 0.4], 0.06, 0.06, M.darkMetal);
    g.box(bx - 0.03 * sd, 2.9, -0.5, bx + 0.03 * sd, 3.95, 1.3, 'glass'); g.box(bx - 0.035 * sd, 3.05, 0.15, bx + 0.035 * sd, 3.5, 0.65, f => f === 'px' || f === 'nx' ? 'white' : 'white');
    g.X(G.disc, M.orange, bx - sd * 0.3, 3.05, 0.4, 0, 0.23, 0.02, 0.23); g.X(G.net, M.mhNet, bx - sd * 0.3, 2.82, 0.4, 0, 1, 1, 1, 0, 0, false);
    g.box(sd * 10.83 - 0.08, 0.2, -2.0, sd * 10.83 + 0.08, 2.2, 2.8, 'mhMat');   // wall pads
  }
  // the bleachers along the south wall: four tiers you can climb (decks), seats on each
  const tiers = LOW ? 3 : 4;
  for (let i = 0; i < tiers; i++) { const y = 0.42 * (i + 1), z0 = -7.85 + (tiers - 1 - i) * 0.8; const [dx, dz] = g.P(1.5, z0 + 0.4); K.deck(dx, dz, 7.5, 0.4, g.yaw, y, { solid: true, climb: true, mat: 'oak' in M ? 'oak' : 'plank', side: 'walnut' in M ? 'walnut' : 'darkWood', surf: 'wood' }); for (let k = -3; k <= 3; k++) g.furn('bench', 1.5 + k * 2.1, z0 + 0.4, y, 0); }
  for (const ex of [-6.0, 9.0]) g.beam([ex, 0.42 + 0.9, -7.85 + tiers * 0.8 - 0.4], [ex, 0.42 * tiers + 0.9, -7.6], 0.04, 0.04, M.chrome);   // the end rails
  // the scoreboard and the banners on the north wall, the clock
  g.abox(A, { pz: 'score', side: 'black' in M ? 'steel' : 'steel', top: 'steel' }, 0, 4.2, 7.75, 1.6, 5.7, 0.08, PI);
  for (const bx of LOW ? [-6, 6] : [-7.5, -4.5, 4.5, 7.5]) g.face(A, 'gym', bx, 4.9, 7.82, PI, 1.6, 2.0);
  // the stacked mats, the ball cart, the climbing rope, the stage equipment cage
  g.blk(-10.5, 0, 4.6, -8.5, 0.5, 6.6, 'mhMat', 'cloth', { vault: true }); g.box(-10.4, 0.5, 4.7, -8.6, 0.62, 6.5, 'mhMat');
  { g.box(-7.6, 0.3, 6.4, -6.8, 0.33, 7.0, 'chrome'); for (const [ox, oz] of [[-7.55, 6.45], [-6.85, 6.45], [-7.55, 6.95], [-6.85, 6.95]]) g.X(G.pipe, M.chrome, ox, 0.05, oz, 0, 0.012, 0.85, 0.012);
    for (let i = 0; i < 6; i++) g.I(G.ball, M.orange, -7.4 + (i % 3) * 0.24, 0.5 + Math.floor(i / 3) * 0.24, 6.55 + (i % 2) * 0.25, r2() * 6, 0.12, 0.12, 0.12); g.sol(-7.65, 6.35, -6.75, 7.05, 1.0, 'metal', 0, { vault: true }); }
  g.X(G.pipe, M.plank || M.darkWood, 5.5, 0.8, 4.5, 0, 0.025, gh - 0.85, 0.025);
  for (let i = 0; i < 4; i++) g.X(G.disc, M.mhPanel, -7.5 + i * 5, gh - 0.3, 0.4, 0, 0.35, 0.1, 0.35, 0, 0, false);
  g.light(-4, 5.6, 0.4, 0xfff6e8, 6, 18); g.light(5, 5.6, 0.4, 0xfff6e8, 6, 18);
  // ---- outside: the sign, the canopy, the flagpole, the bike rack, the lot ----
  b.box(-3.6, 2.9, 12.15, 3.6, 3.08, 15.0, f => f === 'bot' ? 'ceilTile' : f === 'top' ? 'concrete' : 'alu');
  for (const sx of [-3.4, 3.4]) { b.X(G.pipe, M.alu || M.chrome, sx, 0, 14.8, 0, 0.1, 2.9, 0.1); b.sol(sx - 0.11, 14.69, sx + 0.11, 14.91, 2.9, 'metal'); }
  { const sm = signMat(K, (g2, w, h2) => { g2.fillStyle = '#7a1a1a'; g2.fillRect(0, 0, w, h2); g2.fillStyle = '#f0c030'; g2.fillRect(0, 8, w, 5); g2.fillRect(0, h2 - 13, w, 5); label(g2, 'MAPLE HOLLOW HIGH SCHOOL', w / 2, h2 * 0.4, 66, '#f4f0e0', 'bold', 'Georgia, serif', w * 0.94); label(g2, 'HOME OF THE HAWKS · EST. 1958', w / 2, h2 * 0.74, 40, '#f0c030', 'bold', 'Georgia, serif'); }, 1024, 200);
    b.box(-5.2, 3.12, 12.15, 5.2, 3.9, 12.2, 'alu'); b.X(G.plane, sm, 0, 3.51, 12.21, 0, 10.2, 0.76, 1, 0, 0, false); }
  { const fx = -8, fz = 16; b.X(G.pipe, M.alu || M.chrome, fx, 0, fz, 0, 0.05, 8, 0.05); b.X(G.ball, M.brass, fx, 8.0, fz, 0, 0.08, 0.08, 0.08); const fm = flagMat(K); b.X(G.plane, fm, fx + 0.85, 7.25, fz, 0, 1.7, 1.0, 1, 0, 0, false); b.X(G.plane, fm, fx + 0.85, 7.25, fz - 0.01, PI, 1.7, 1.0, 1, 0, 0, false); b.sol(fx - 0.1, fz - 0.1, fx + 0.1, fz + 0.1, 3, 'metal'); }
  { for (let i = 0; i < 6; i++) b.X(G.pipe, M.chrome, 7 + i * 0.6, 0.0, 14.5, 0, 0.02, 0.8, 0.02); b.box(6.9, 0.78, 14.47, 10.1, 0.82, 14.53, 'chrome'); b.sol(6.9, 14.4, 10.1, 14.6, 0.82, 'metal', 0, { vault: true }); }
  b.box(-1.6, 0, 12.15, 1.6, 0.02, 18, 'concrete');
  lot(K, b, -20, 18, 20, 32, 13);
  dress(K, X0, Z0, YAW, W, Dp, h, RO, { pier: 'mhPrecast', cornice: 'mhPrecast', keep: { n: [[-5.5, 5.5]], s: [[-1.2, 21.6]] }, every: 4.2, units: [[-14, 6, 2.4, 1.4], [0, 7, 2.4, 1.4], [14, 6, 2.4, 1.4]], vents: [[-8, -6, 0.08, 0.9], [8, -6, 0.08, 0.9], [18, -9, 0.1, 0.7]], hatch: [-18, -8] });   // [design]
  dress(K, GX, GZ, YAW, gw, gd, gh, RG, { pier: 'mhPrecast', cornice: 'mhPrecast', skip: ['n'], front: 'none', every: 3.7, units: [[-5, 0, 3.0, 1.8], [5, 0, 3.0, 1.8]], vents: [[0, -5, 0.12, 1.0]] });
  for (const [px, pz] of [[-14, 13], [14, 13], [-6, 13], [6, 13]]) K.bush(...Object.values(b.pt(px, pz)), 1.0);
  { const l = b.pt(-21, 25); K.streetLamp(l.x, l.z, b.yaw - HP); const l2 = b.pt(21, 25); K.streetLamp(l2.x, l2.z, b.yaw + HP); }
  { const c = b.pt(-9, 22.5); K.car(c.x, c.z, b.yaw + PI + 0.03, 1, 'sedan'); const c2 = b.pt(12, 27.5); K.car(c2.x, c2.z, b.yaw - 0.04, 5, 'pickup'); }
  K.chaos(X0, Z0, () => { for (const [bx2, bz2, s] of [[-10, -6, 0.9], [-3, 0, 0.6], [10, -20, 1.0], [12, 0.2, 0.5], [-15, 6, 0.6]]) { const p = b.pt(bx2, bz2); K.blood(p.x, p.z, s, 0.036); } const rr = rng(78); for (let i = 0; i < (LOW ? 12 : 26); i++) { const p = b.pt(-20 + rr() * 40, -1.2 + rr() * 2.4); K.inst(K.GEO.paper, M.paperSheet, K.mat4(p.x, 0.035, p.z, rr() * 6, 1, 1, 1, (rr() - 0.5) * 0.1, (rr() - 0.5) * 0.1), false); } }, 'schoolMess');
  P0.gym = { x: GX, z: GZ, H: HG };
  P0.spots = [['z', -9.5, 0.2, {}], ['z', -10, -6.8, {}], ['z', gx + 3, -18, {}], ...(LOW ? [] : [['z', 11.9, 7.0, {}], ['z', -14.6, -5.0, { lying: true }], ['z', 15.5, 0, {}]])];
  return P0;
}

// ================================================================ build (called from world.js buildMaple, before finish)
export function buildPlaces(K) {
  if (BUILT) return; BUILT = true; PLACES.length = 0;
  if (typeof location !== 'undefined' && /[?&]noplaces\b/.test(location.search)) return;   // (tests: the town without them)
  const W = K.W, LOW = !!(C.mobile || W.low);
  mats(K);
  const D = decor(K), A = D.atlas('maplePlaces', CELLS);
  W.gates = W.gates || [];
  const pd = police(K, D, A, LOW); hospital(K, D, A, LOW); school(K, D, A, LOW);
  W.gates.push(pd.gate);
  if (!W.lockGates) W.lockGates = () => { for (const g of W.gates) { g.open = false; g.place(); } };
  if (!W.openGate) W.openGate = g => { g.open = true; g.place(); };
  if (!W.gateNear) { const gN = (g, x, z, r) => Math.hypot(g.reader.x - x, g.reader.z - z) < r || Math.hypot(g.x - x, g.z - z) < r; W.gateNear = (x, z, r = 1.6) => W.gates.find(g => !g.open && gN(g, x, z, r)) || W.gates.find(g => gN(g, x, z, r)) || null; }
  // zombies don't come out of the ground inside a building: drop any spawn point in (or right by) one
  const inside = (p, m) => PLACES.some(Q => { const c = Math.cos(Q.yaw), s = Math.sin(Q.yaw), dx = p.x - Q.x, dz = p.z - Q.z, lx = dx * c - dz * s, lz = dx * s + dz * c; return Math.abs(lx) < Q.hw + m && Math.abs(lz) < Q.hd + m + (Q.id === 'school' ? 18 : 0); });
  for (let i = W.spawns.length - 1; i >= 0; i--) if (inside(W.spawns[i], 4)) W.spawns.splice(i, 1);
  // the card's name on this map (the prison's blue card is another page: one map per page)
  if (ITEMS.keycardBlue) ITEMS.keycardBlue.name = 'Police keycard (Armory)';
  W.landmarks = PLACES.map(Q => ({ id: Q.id, name: Q.name, short: Q.short, x: Q.x, z: Q.z }));
  // [content] the police helicopter's pad: the middle of the station's front lot (clear of its cars, lamps and the walk to the door), nose to the street; the hospital's lot as the fallback (aircraft.js takes the first clear one)
  W.helipads = [{ x: 70, z: -43, yaw: 0 }, { x: -70, z: 41, yaw: PI }];
  hookUpdate(W);
  try { window.ZA_PLACES = { PLACES, T }; } catch { }
}

// ================================================================ the tick: the dead inside, the cop's card, the compass
const T = { run: -1, z: {}, cop: null, card: false, hint: {}, t: 0, ZM: null, MP: null, cmp: null, cmpHTML: '', cmpT: 0, named: false };
function hookUpdate(W) {
  const u0 = W.update; if (!u0 || u0._places) return;
  const f = function (dt, ...rest) { const r = u0.call(this, dt, ...rest); try { tick(W, dt || 0); } catch (e) { if (!T.err) { T.err = true; console.error('[places]', e); } } return r; };
  f._places = true; W.update = f;
  import('../zombies.js').then(m => { T.ZM = m; }).catch(() => { });
  import('../mp.js').then(m => { T.MP = m; }).catch(() => { });
}
const local = (Q, x, z) => { const c = Math.cos(Q.yaw), s = Math.sin(Q.yaw), dx = x - Q.x, dz = z - Q.z; return [dx * c - dz * s, dx * s + dz * c]; };
function tick(W, dt) {
  const Z = window.ZA; if (!Z || !Z.G || !PLACES.length) return;
  const G = Z.G, P = Z.P; if (!P || !P.s) return;
  if (!T.named && W.mapInfo) { T.named = true; W.mapInfo.names = Object.assign(W.mapInfo.names || {}, { police: 'the police station', hospital: 'the hospital', school: 'the high school' }); W.mapInfo.landmarks = W.landmarks; }
  compass(Z, P);
  if (G.state !== 'play') return;
  // a new run: lock the armory again, forget who was inside, put the cop back
  if (T.run !== G.runId) { T.run = G.runId; T.z = {}; T.cop = null; T.card = false; T.hint = {}; const pd = PLACES[0]; if (pd.gate) { pd.gate.open = false; pd.gate.place(); } }
  T.t += dt; if (T.t < 0.25) return; T.t = 0;
  const px = P.s.pos.x, pz = P.s.pos.z, MP = T.MP, client = MP && MP.isClient && MP.isClient();
  const out = G.phase !== 'outbreak';
  // the cop's card: on his body once he's down; if the body's cleared away unsearched, he'll be back
  const pd = PLACES[0];
  if (T.cop && T.cop.u) {
    const u = T.cop.u;
    if (!u.active && !T.card) { u.mhCop = false; T.cop = null; }
    else if (!u.alive && u.corpse && !u.corpse.mhCard) { u.corpse.mhCard = true; u.corpse.fixed = [['keycardBlue', 1]]; u.corpse.label = 'Officer Kowalski (a keycard on his belt)'; T.cop.body = u.corpse; T.card = true; }
  }
  if (T.card && T.cop && T.cop.body && !(G.inv && G.inv.keycardBlue) && pd.gate && !pd.gate.open && !W.containers.includes(T.cop.body)) { T.card = false; T.cop = null; }
  if (client && pd.gate && !T.clientCard) {   // online, the host runs the dead: a spare card in the sergeant's desk for us
    T.clientCard = true; const c = W.containers.find(cc => cc.label === "Sgt. Alvarez's desk"); if (c) c.fixed = [['keycardBlue', 1], ...(c.fixed || []).filter(a => a[0] !== 'keycardBlue')];
  }
  for (const Q of PLACES) {
    const d = Math.hypot(px - Q.x, pz - Q.z), [lx, lz] = local(Q, px, pz), inQ = Math.abs(lx) < Q.hw && Math.abs(lz) < Q.hd;
    if (inQ && !T.hint[Q.id]) { T.hint[Q.id] = true; hint(Q); }
    if (out || client || !T.ZM || d > (Q.id === 'hospital' ? 55 : 48)) continue;
    const st = T.z[Q.id] || (T.z[Q.id] = { units: [], dead: 0, last: -99 });
    st.units = st.units.filter(u => { if (u.alive && u.active) return true; if (!u.alive && u.active && !u._mhCounted) { u._mhCounted = true; st.dead++; } return false; });
    const needCop = Q.id === 'police' && !T.card && !(T.cop && T.cop.u && T.cop.u.active) && !(G.inv && G.inv.keycardBlue) && !(pd.gate && pd.gate.open);
    let wantZ = Q.spots.filter(s => s[0] !== 'cop').length - st.dead - st.units.length, wantC = needCop;
    if ((wantZ <= 0 && !wantC) || Z.C.t - st.last < 1) continue;
    st.last = Z.C.t;
    // wake the ones still missing, at their spots (never right next to the player)
    for (const [kind, sx, sz, o] of Q.spots) {
      if (kind === 'cop' ? !wantC : wantZ <= 0) continue;
      const [wx, wz] = frame(Q.x, Q.z, Q.yaw)(sx, sz);
      if (Math.hypot(wx - px, wz - pz) < 7) continue;
      if (st.units.some(u => Math.hypot(u.s.pos.x - wx, u.s.pos.z - wz) < 1.5)) continue;
      const u = Z.Z.pool.find(q => !q.active && !q.dale); if (!u) break;
      T.ZM.wake(u, wx, wz, { indoor: true, state: 'idle', boss: null, spec: o.spec || null, lying: !!o.lying, yaw: Math.random() * 6.28 });
      u._mhCounted = false;
      if (kind === 'cop') { T.cop = { u }; u.mhCop = true; wantC = false; } else { st.units.push(u); wantZ--; }
    }
  }
}
function hint(Q) {
  const A = window.ZA_ACT && window.ZA_ACT.A; if (!A || !A.think) return;
  const G = window.ZA.G, card = G.inv && G.inv.keycardBlue;
  const say = { police: G.phase === 'outbreak' ? (card ? 'The armory. Use the card on the steel door at the back.' : "The armory's in the back, card-locked. One of the officers must have a card on him.") : 'Maple Hollow PD. Quiet for a Saturday.',
    hospital: G.phase === 'outbreak' ? 'The pharmacy should still have meds. Careful — the patients...' : 'Maple Hollow General. Quiet, for a Saturday.',
    school: G.phase === 'outbreak' ? 'The school. Lockers, the cafeteria kitchen... there could be food here.' : 'Maple Hollow High. Nobody here on a Saturday.' }[Q.id];
  if (say) A.think(say, 3.5);
}
// the compass: the three names (and how far), when within 140 m and not inside
function compass(Z, P) {
  const el = document.getElementById('compass'); if (!el) return;
  if (!T.cmp) {
    T.cmp = new MutationObserver(() => { if (T.cmpHTML && !el.querySelector('.mhpl')) el.insertAdjacentHTML('beforeend', T.cmpHTML); });
    T.cmp.observe(el, { childList: true });
  }
  T.cmpT -= 1; if (T.cmpT > 0) return; T.cmpT = 6;
  const G = Z.G, cw = el.clientWidth || 360, hw = cw / 2; let h = '';
  if (G.state === 'play') for (const Q of PLACES) {
    const dx = Q.x - P.s.pos.x, dz = Q.z - P.s.pos.z, d = Math.hypot(dx, dz), [lx, lz] = local(Q, P.s.pos.x, P.s.pos.z);
    if (d > 140 || (Math.abs(lx) < Q.hw + 2 && Math.abs(lz) < Q.hd + 2)) continue;
    const a = Math.atan2(dx, dz), rel = Math.atan2(Math.sin(a - G.camYaw), Math.cos(a - G.camYaw)); if (Math.abs(rel) >= 1.4) continue;
    h += `<span class="mhpl" style="left:${Math.max(48, Math.min(cw - 48, hw - rel / 1.4 * hw)).toFixed(0)}px;white-space:nowrap;top:3px;font-size:10px;color:#9fc6e8;opacity:.9">${Q.short} ${d.toFixed(0)}m</span>`;
  }
  T.cmpHTML = h;
  const old = el.querySelectorAll('.mhpl'); old.forEach(n => n.remove()); if (h) el.insertAdjacentHTML('beforeend', h);
}
