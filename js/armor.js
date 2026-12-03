// Zombie_Apocalypse — ARMOUR you wear. A padded vest, a police stab vest, riot armour, a military plate carrier, a
// motorbike or riot helmet, sports pads (knees and elbows). Found in police cars and stations, the prison armory, the
// stadium's security room, garages, ambulances, the jungle ranger station (loot.js tables + js/act/secrets.js stashes).
//  - one piece per slot: torso, head, limbs. Each raises your MAX health: maxHp = min(300, base + the pieces' bonus),
//    where base is C.hpCapBase (lowered after revives by the revive rules; 100 before any) — read every frame
//  - it soaks part of every blow (C.events.playerHurt gives that much back) and wears down doing it; at 0 it's wrecked
//  - put on / taken off from the backpack (the ARMOUR pocket); putting one on or off keeps your health in proportion
//  - it's really on the body: the vest is cut to the torso the backpack measured (backpack.js F.prof), the pack sits
//    out over it; the helmet is fitted round the skull; the pads sit on the knees and elbows (bind-pose bone frames)
//  - state lives in G.armor { own: {id: condition}, on: {torso, head, limbs}, found: {secret spot ids} } (saved with
//    the run's G, cleared by a new run)
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { strapSound, rustle } from './backpack.js';
import { icon } from './icons.js';

const V3 = THREE.Vector3, Q4 = THREE.Quaternion;
export const HP_CAP = 300;
export const ARMOR_DEF = {
  vestPadded: { name: 'Padded vest', slot: 'torso', hp: 25, dur: 120, abs: 0.12, look: 'padded' },
  vestStab: { name: 'Police stab vest', slot: 'torso', hp: 60, dur: 200, abs: 0.2, look: 'stab' },
  armorRiot: { name: 'Riot armour', slot: 'torso', hp: 120, dur: 320, abs: 0.28, look: 'riot' },
  plateCarrier: { name: 'Plate carrier', slot: 'torso', hp: 160, dur: 420, abs: 0.32, look: 'plate' },
  helmetMoto: { name: 'Motorbike helmet', slot: 'head', hp: 30, dur: 140, abs: 0.07, look: 'moto' },
  helmetRiot: { name: 'Riot helmet', slot: 'head', hp: 40, dur: 180, abs: 0.09, look: 'riotH' },
  pads: { name: 'Sports pads', slot: 'limbs', hp: 15, dur: 100, abs: 0.05, look: 'pads' },
};
export const ARMOR_ORDER = ['plateCarrier', 'armorRiot', 'vestStab', 'vestPadded', 'helmetRiot', 'helmetMoto', 'pads'];
const SLOT_ORDER = ['torso', 'head', 'limbs'];

let D = null;   // main.js hands over { G, C, P(), PACK(), toast, think, fp(), SND }
export function init(deps) { D = deps; try { window.ZA_ARM = { add, wear, takeOff, absorb, maxHp, bonus, base, worn, state, _debug }; } catch { } }   // (tests)
const st = () => { const G = D.G; if (!G.armor || typeof G.armor !== 'object') G.armor = {}; const A = G.armor; A.own ||= {}; A.on ||= {}; A.found ||= {}; return A; };
export const state = () => (D ? st() : null);
export function base() { const b = D && D.C && D.C.hpCapBase; return typeof b === 'number' && isFinite(b) && b > 0 ? b : 100; }
export function bonus() { if (!D) return 0; const A = st(); let n = 0; for (const s of SLOT_ORDER) { const id = A.on[s]; if (id && ARMOR_DEF[id] && A.own[id] != null) n += ARMOR_DEF[id].hp; } return n; }
export const maxHp = () => Math.min(HP_CAP, base() + bonus());
export const worn = () => { const A = st(); return SLOT_ORDER.map(s => A.on[s]).filter(id => id && A.own[id] != null); };
// set P.maxHp; rescale: keep the health bar's fill (putting armour on or off), else just clamp (wear, revive caps)
function setMax(rescale) {
  const P = D.P(); if (!P) return;
  const nw = maxHp(), old = P.maxHp || 100;
  if (rescale && P.alive && old > 0 && nw !== old) P.hp = P.hp * nw / old;
  P.maxHp = nw; if (P.hp > nw) P.hp = nw;
}

// ---------------------------------------------------------------- finding, wearing, taking off
// a found piece: yours (a second of the same one replaces the worn-out one); on at once if that slot is free
export function add(id) {
  const d = ARMOR_DEF[id]; if (!d || !D) return null;
  const A = st(), had = A.own[id] != null;
  A.own[id] = d.dur;
  if (had) return 'repair';
  if (!A.on[d.slot]) { const go = () => { const B = st(); if (!B.on[d.slot] && B.own[id] != null) wear(id, true); }; if (D.later) D.later(go, 1.2); else go(); }   // (only if that slot's still free then)
  return 'new';
}
export function wear(id, auto = false) {
  const d = ARMOR_DEF[id], A = st(); if (!d || A.own[id] == null) return false;
  if (A.on[d.slot] === id) return false;
  A.on[d.slot] = id; setMax(true);
  try { strapSound(0.45); rustle(0.3, 0.3, 1400); } catch { }
  D.toast(`${auto ? 'Put on the' : 'Wearing the'} ${d.name.toLowerCase()} · max health ${maxHp()}`, 'good', ICON[id]);
  return true;
}
export function takeOff(slotOrId) {
  const A = st(), slot = ARMOR_DEF[slotOrId] ? ARMOR_DEF[slotOrId].slot : slotOrId, id = A.on[slot]; if (!id) return false;
  A.on[slot] = null; setMax(true);
  try { strapSound(0.35); rustle(0.25, 0.25, 1300); } catch { }
  D.toast(`Took off the ${ARMOR_DEF[id].name.toLowerCase()}`, 'grey', ICON[id]);
  return true;
}
export const ICON = { vestPadded: 'vest', vestStab: 'vest', armorRiot: 'armor', plateCarrier: 'armor', helmetMoto: 'helmet', helmetRiot: 'helmet', pads: 'pads' };

// ---------------------------------------------------------------- a blow: how much the armour takes (main.js gives it back)
export function absorb(dmg, info = {}) {
  if (!D || !(dmg > 0) || !info || info.bleed || info.starve || info.thirst || info.infection || info.fire) return 0;
  const A = st(); let k = 0; const hit = [];
  for (const s of SLOT_ORDER) {
    const id = A.on[s]; if (!id || A.own[id] == null) continue;
    const d = ARMOR_DEF[id];
    let a = d.abs;
    if (info.fall) a = s === 'limbs' ? 0.25 : s === 'torso' ? 0.04 : 0;   // a hard landing: knee pads help
    else if (info.part === 'head') a = s === 'head' ? 0.35 : a * 0.3;      // a blow to the head: the helmet takes it
    if (a <= 0) continue;
    k += a; hit.push([id, a]);
  }
  if (!hit.length) return 0;
  k = Math.min(0.5, k);
  const got = dmg * k;
  for (const [id, a] of hit) {
    A.own[id] -= dmg * a * 1.6 + 0.4;   // it takes the blow for you, and wears
    if (A.own[id] <= 0) {
      const d = ARMOR_DEF[id]; delete A.own[id]; if (A.on[d.slot] === id) A.on[d.slot] = null;
      D.later ? D.later(() => setMax(false), 0) : setMax(false);
      D.toast(`Your ${d.name.toLowerCase()} is wrecked`, 'bad', ICON[id]);
      try { D.SND && D.SND.breakWeapon && D.SND.breakWeapon(); } catch { }
    }
  }
  return got;
}

// ---------------------------------------------------------------- the backpack's ARMOUR pocket
export function bagHtml(tile, pocket) {
  if (!D) return '';
  const A = st();
  const body = ARMOR_ORDER.filter(id => A.own[id] != null).map(id => {
    const d = ARMOR_DEF[id], on = A.on[d.slot] === id, c = Math.max(1, Math.round(A.own[id] / d.dur * 100));
    return tile(id, 0, `+${d.hp} max health · condition ${c}%`, `<button data-armor="${id}" class="${on ? 'held' : ''}">${on ? 'Take off' : 'Wear'}</button>`)
      .replace('<div class="d">', `<div class="d"><b class="armC" style="display:block;height:3px;margin:2px 0 3px;border-radius:2px;background:rgba(255,255,255,.15)"><i style="display:block;height:100%;width:${c}%;border-radius:2px;background:${c > 50 ? '#7fbf5a' : c > 20 ? '#e3a83c' : '#e0473a'}"></i></b>`);
  }).join('');
  return pocket('armor', 'ARMOUR', `worn: max health ${maxHp()} of ${HP_CAP}`, body, 'No armour. Police cars and stations, lockers, garages, ambulances.');
}
export function bindBag(root, rerender) {
  for (const b of root.querySelectorAll('[data-armor]')) b.onclick = () => { const id = b.dataset.armor, A = st(); if (A.on[ARMOR_DEF[id].slot] === id) takeOff(id); else wear(id); rerender(); };
}

// ---------------------------------------------------------------- every frame: max health, the HUD badge, the look
let hudEl = null, hudKey = '';
export function tick(dt) {
  if (!D) return;
  const P = D.P(); if (!P) return;
  if (D.C) D.C.hpArmor = bonus();   /* [armor] revive.js reads this so a revive fills you to cap + armour */
  setMax(false);
  // the HUD: a small shield by the health number while you wear something (+bonus)
  const b = bonus(), key = b + '|' + base();
  if (key !== hudKey) {
    hudKey = key;
    if (!hudEl) { const row = document.getElementById('vHp'); if (row) { hudEl = document.createElement('span'); hudEl.id = 'armN'; hudEl.style.cssText = 'display:inline-flex;align-items:center;gap:2px;margin-left:4px;font-size:.78em;color:#9fc6ff;white-space:nowrap'; row.appendChild(hudEl); } }
    if (hudEl) { hudEl.innerHTML = b ? `${icon('armor')}+${Math.max(0, Math.min(b, HP_CAP - base()))}` : ''; hudEl.style.display = b ? '' : 'none'; const sv = hudEl.querySelector('svg'); if (sv) { sv.style.width = sv.style.height = '1.05em'; } }
  }
  look(P);
}

// ================================================================ the look
const M = {};
function cv(w, h, f, rep = [1, 1]) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); t.anisotropy = 4; return t; }
function weave(g, w, h, k = 0.07) { for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const on = ((x >> 1) + (y >> 1)) & 1, v = (Math.random() - 0.5) * 0.06 + (on ? k : -k); g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`; g.fillRect(x, y, 2, 2); } }
function grime(g, w, h, n = 30) { for (let i = 0; i < n; i++) { const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1); gr.addColorStop(0, `rgba(60,50,40,${0.1 + Math.random() * 0.12})`); gr.addColorStop(1, 'rgba(60,50,40,0)'); g.save(); g.translate(Math.random() * w, Math.random() * h); g.scale(6 + Math.random() * 24, 4 + Math.random() * 12); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore(); } }
function mats() {
  if (M.done) return M; M.done = true;
  const S = (o) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o });
  // quilted nylon: diamond stitching, each diamond puffed (lighter middle, darker seams)
  const quilt = cv(256, 256, (g, w, h) => { g.fillStyle = '#3d4632'; g.fillRect(0, 0, w, h); weave(g, w, h, 0.05);
    for (let y = 0; y < h; y += 64) for (let x = 0; x < w; x += 64) { const gr = g.createRadialGradient(x + 32, y + 32, 4, x + 32, y + 32, 40); gr.addColorStop(0, 'rgba(255,255,255,0.1)'); gr.addColorStop(1, 'rgba(0,0,0,0.22)'); g.fillStyle = gr; g.beginPath(); g.moveTo(x + 32, y); g.lineTo(x + 64, y + 32); g.lineTo(x + 32, y + 64); g.lineTo(x, y + 32); g.fill(); }
    g.strokeStyle = 'rgba(15,18,12,0.7)'; g.lineWidth = 2; g.setLineDash([5, 3]);
    for (let k = -h; k < w + h; k += 64) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + h, h); g.stroke(); g.beginPath(); g.moveTo(k + h, 0); g.lineTo(k, h); g.stroke(); }
    grime(g, w, h, 25); }, [3, 3]);
  M.quilt = S({ map: quilt, bumpMap: quilt, bumpScale: 1.2, roughness: 0.82 });
  const cord = (base) => cv(128, 128, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); weave(g, w, h, 0.08); grime(g, w, h, 18); }, [5, 5]);
  const black = cord('#1d1f22'); M.cordura = S({ map: black, bumpMap: black, bumpScale: 0.5, roughness: 0.88 });
  // coyote-brown plate carrier with MOLLE webbing rows (the slots woven into the texture)
  const molle = cv(256, 256, (g, w, h) => { g.fillStyle = '#7d6a4c'; g.fillRect(0, 0, w, h); weave(g, w, h, 0.06);
    for (let y = 12; y < h; y += 42) { g.fillStyle = 'rgba(70,58,40,0.95)'; g.fillRect(0, y, w, 18); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, y + 17, w, 2); g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, y, w, 1); for (let x = 0; x < w; x += 32) { g.fillStyle = 'rgba(25,20,12,0.85)'; g.fillRect(x + 14, y, 3, 18); } }
    grime(g, w, h, 30); }, [2, 1.5]);
  M.molle = S({ map: molle, bumpMap: molle, bumpScale: 0.8, roughness: 0.86 });
  const tan = cord('#806c4e'); M.tan = S({ map: tan, bumpMap: tan, bumpScale: 0.5, roughness: 0.88 });
  M.webbing = S({ color: 0x2a2620, roughness: 0.85 });
  // riot: hard matte black shells over padding
  const shell = cv(128, 128, (g, w, h) => { g.fillStyle = '#18191b'; g.fillRect(0, 0, w, h); for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 1); } for (let i = 0; i < 14; i++) { g.strokeStyle = `rgba(200,200,200,${0.06 + Math.random() * 0.08})`; g.lineWidth = 0.6; g.beginPath(); const x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 8); g.stroke(); } }, [2, 2]);
  M.shell = S({ map: shell, roughness: 0.48, metalness: 0.05 });
  M.foam = S({ color: 0x2c2e31, roughness: 0.95 });
  M.velcro = S({ color: 0x55595e, roughness: 0.95 });
  M.buckle = S({ color: 0x141414, roughness: 0.45 });
  M.zip = S({ color: 0x0f0f10, roughness: 0.4, metalness: 0.4 });
  // the POLICE panel (white on black, both sides of a stab vest)
  const patch = cv(256, 64, (g, w, h) => { g.fillStyle = '#121314'; g.fillRect(0, 0, w, h); g.fillStyle = '#eeeeea'; g.font = 'bold 46px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('POLICE', w / 2, h / 2 + 2); grime(g, w, h, 6); });
  M.patch = new THREE.MeshStandardMaterial({ map: patch, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 });
  // helmets: a glossy red full-face shell with a smoked visor; a matte black riot helmet with a clear face shield
  M.moto = new THREE.MeshPhysicalMaterial({ color: 0x9e1a16, roughness: 0.28, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.08 });
  M.motoTrim = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.6 });
  M.smoke = new THREE.MeshPhysicalMaterial({ color: 0x0c0e12, roughness: 0.04, metalness: 0.6, transparent: true, opacity: 0.9, clearcoat: 1 });
  M.riotH = new THREE.MeshStandardMaterial({ color: 0x1c1d20, map: shell, roughness: 0.55, metalness: 0.05 });
  M.clear = new THREE.MeshPhysicalMaterial({ color: 0xcfe3f0, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, clearcoat: 1 });
  M.padCap = new THREE.MeshStandardMaterial({ color: 0x202224, map: shell, roughness: 0.42 });
  M.padFoam = new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.95 });
  M.strap = new THREE.MeshStandardMaterial({ color: 0x18191a, roughness: 0.9 });
  return M;
}
const spow = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);

// a thick curved panel: f(u, v, outer, inner) gives a point on each face; the edges are closed
function slab(nu, nv, f, us = 1, vs = 1) {
  const O = [], I = [], o = new V3(), i = new V3();
  for (let b = 0; b <= nv; b++) for (let a = 0; a <= nu; a++) { f(a / nu, b / nv, o, i); O.push(o.clone()); I.push(i.clone()); }
  const W = nu + 1, pos = [], uv = [], idx = [];
  const face = (Pt) => { const s = pos.length / 3; Pt.forEach((p, k) => { pos.push(p.x, p.y, p.z); uv.push((k % W) / nu * us, Math.floor(k / W) / nv * vs); }); for (let b = 0; b < nv; b++) for (let a = 0; a < nu; a++) { const q = s + b * W + a; idx.push(q, q + 1, q + W, q + 1, q + W + 1, q + W); } };
  face(O); face(I);
  const edge = ks => { const s = pos.length / 3; ks.forEach((k, n) => { pos.push(O[k].x, O[k].y, O[k].z, I[k].x, I[k].y, I[k].z); uv.push(n / ks.length * us, 0, n / ks.length * us, 0.04); }); for (let n = 0; n < ks.length - 1; n++) { const q = s + n * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } };
  const row = b => [...Array(W).keys()].map(a => b * W + a), col = a => [...Array(nv + 1).keys()].map(b => b * W + a);
  edge(row(0)); edge(row(nv)); edge(col(0)); edge(col(nu));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- the vest, cut to the measured torso
// body frame (the backpack's holder on Spine2): x to the body's left, y up, z forward
function torsoProfile(F) {
  const P = F && F.prof && F.prof.length ? F.prof : null;
  return y => {
    if (!P) return { f: 0.11, b: -0.12, s: 0.16 };
    if (y <= P[0].y) return P[0]; if (y >= P[P.length - 1].y) return P[P.length - 1];
    let i = 0; while (i < P.length - 2 && P[i + 1].y < y) i++;
    const A = P[i], B = P[i + 1], k = (y - A.y) / (B.y - A.y);
    // a vest doesn't follow every dip: smooth it with the neighbours
    const C = P[Math.min(P.length - 1, i + 2)], Z = P[Math.max(0, i - 1)];
    const L = (key) => (A[key] + (B[key] - A[key]) * k) * 0.6 + ((Z[key] + C[key]) / 2) * 0.4;
    return { f: Math.max(L('f'), A.f, B.f) , b: Math.min(L('b'), A.b, B.b), s: Math.max(L('s'), Math.min(A.s, B.s)) };
  };
}
// a point on the vest at height y, angle th (0 → the body's left side, π/2 → the front), m out from the skin
function ringPt(prof, y, th, m, out, p = 0.62) {
  const r = prof(y), zc = (r.f + r.b) / 2, h = (r.f - r.b) / 2 + m, a = r.s + m;
  return out.set(a * spow(Math.cos(th), p), y, zc + h * spow(Math.sin(th), p));
}
function buildTorso(look, F) {
  const K = mats(), g = new THREE.Group(), prof = torsoProfile(F);
  const add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  const top = F.top, yLo = Math.max(F.hipsY != null ? F.hipsY + 0.06 : F.bottom, top - 0.52), yArm = top - 0.12;
  const T = { padded: { m0: 0.004, m1: 0.022, mat: K.quilt }, stab: { m0: 0.006, m1: 0.026, mat: K.cordura }, riot: { m0: 0.008, m1: 0.03, mat: K.foam }, plate: { m0: 0.008, m1: 0.024, mat: K.molle } }[look];
  // the body of it, round the ribs (a gap at the front on a zipped padded vest)
  const ring = (y0, y1, a0, a1, m0, m1, mat, us = 4, vs = 2) => add(slab(28, 8, (u, v, o, i) => { const y = y0 + (y1 - y0) * v, th = a0 + (a1 - a0) * u; ringPt(prof, y, th, m1, o); ringPt(prof, y, th, m0, i); }, us, vs), mat);
  const TAU = Math.PI * 2, FR = Math.PI / 2, BK = -Math.PI / 2;
  ring(yLo, yArm, -Math.PI / 2 + 0.001, Math.PI * 1.5 - 0.001, T.m0, T.m1, T.mat);
  // over the chest and the shoulder blades, up to the collar
  const wF = look === 'riot' ? 0.95 : 0.78;
  ring(yArm - 0.01, top - 0.015, FR - wF, FR + wF, T.m0, T.m1, T.mat, 2, 1);
  ring(yArm - 0.01, top - 0.005, BK - wF, BK + wF, T.m0, T.m1, T.mat, 2, 1);
  // shoulder straps: front panel → over the top of each shoulder → back panel
  for (const s of [1, -1]) {
    const sy = (F.sh && F.sh[s] != null ? F.sh[s] : top) + 0.012, x0 = s * 0.085;
    const fz = prof(top - 0.02).f + T.m1 - 0.004, bz = prof(top - 0.02).b - T.m1 + 0.004;
    const curve = new THREE.CatmullRomCurve3([new V3(x0, top - 0.03, fz), new V3(x0 + s * 0.012, sy, fz * 0.45), new V3(x0 + s * 0.016, sy + 0.012, (fz + bz) / 2), new V3(x0 + s * 0.012, sy, bz * 0.45), new V3(x0, top - 0.02, bz)]);
    const wS = look === 'plate' ? 0.055 : look === 'riot' ? 0.075 : 0.05, th = look === 'padded' ? 0.014 : 0.012;
    add(slab(3, 16, (u, v, o, i) => { const c = curve.getPoint(v), t = curve.getTangent(v), n = new V3(1, 0, 0).cross(t).normalize(); o.copy(c).addScaledVector(new V3(1, 0, 0), (u - 0.5) * wS); i.copy(o); o.addScaledVector(n, th * 0.5); i.addScaledVector(n, -th * 0.5); }, 1, 3), T.mat);
  }
  const ON = (y, th, m) => ringPt(prof, y, th, m, new V3());
  const yMid = (yLo + yArm) / 2;
  if (look === 'padded') {
    // the zip down the front, a collar band
    const z0 = ON(yLo, FR, T.m1), z1 = ON(top - 0.02, FR, T.m1);
    add(new THREE.BoxGeometry(0.008, z1.y - z0.y, 0.004), K.zip, 0, (z0.y + z1.y) / 2, Math.max(z0.z, z1.z) + 0.002);
    ring(top - 0.04, top - 0.005, FR - 1.4, FR + 1.4, T.m1 - 0.004, T.m1 + 0.006, K.quilt, 2, 0.3);
  } else if (look === 'stab') {
    // POLICE on the chest and on the back; the side straps with their velcro tabs
    const pf = ON(top - 0.07, FR, T.m1 + 0.0015), pb = ON(top - 0.06, BK, T.m1 + 0.0015);
    const p1 = add(new THREE.PlaneGeometry(0.17, 0.042), K.patch, 0, pf.y, pf.z);
    const p2 = add(new THREE.PlaneGeometry(0.22, 0.055), K.patch, 0, pb.y, pb.z); p2.rotation.y = Math.PI;
    p1.castShadow = p2.castShadow = false;
    for (const s of [1, -1]) for (const y of [yLo + 0.06, yMid]) { const p = ON(y, s > 0 ? 0 : Math.PI, T.m1 + 0.004); add(new RoundedBoxGeometry(0.012, 0.05, 0.12, 2, 0.004), K.velcro, p.x, p.y, p.z); }
  } else if (look === 'riot') {
    // hard plates over the padding: a chest plate, three overlapping belly plates, shoulder caps, a back plate
    const shellRing = (y0, y1, a0, a1, m) => ring(y0, y1, a0, a1, m, m + 0.012, K.shell, 1, 1);
    shellRing(yArm - 0.05, top - 0.03, FR - 0.85, FR + 0.85, T.m1 + 0.002);
    for (let k = 0; k < 3; k++) { const y1 = yArm - 0.06 - k * 0.075; shellRing(y1 - 0.08, y1, FR - 0.7, FR + 0.7, T.m1 + 0.004 + k * 0.003); }
    shellRing(yLo + 0.04, top - 0.03, BK - 0.8, BK + 0.8, T.m1 + 0.002);
    for (const s of [1, -1]) {
      const sy = (F.sh && F.sh[s] != null ? F.sh[s] : top), hw = F.halfW || 0.17;
      const cap = add(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), K.shell, s * (hw - 0.01), sy - 0.035, (prof(top - 0.05).f + prof(top - 0.05).b) / 2);
      cap.scale.set(0.085, 0.07, 0.1); cap.rotation.z = -s * 0.75;
      const cap2 = add(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, Math.PI * 0.2, Math.PI * 0.25), K.shell, s * (hw + 0.01), sy - 0.085, (prof(top - 0.05).f + prof(top - 0.05).b) / 2);
      cap2.scale.set(0.09, 0.08, 0.105); cap2.rotation.z = -s * 0.95;
    }
    ring(top - 0.035, top + 0.01, FR - 1.25, FR + 1.25, T.m1 - 0.006, T.m1 + 0.008, K.foam, 2, 0.3);   // the collar
  } else if (look === 'plate') {
    // the plate bags (front and back, the plates' shape), three rifle-mag pouches, a radio pouch, the cummerbund straps
    const yP0 = yArm - 0.2, yP1 = top - 0.025;
    ring(yP0, yP1, FR - 0.72, FR + 0.72, T.m1, T.m1 + 0.024, K.molle, 2, 2);
    ring(yP0 - 0.02, yP1, BK - 0.75, BK + 0.75, T.m1, T.m1 + 0.024, K.molle, 2, 2);
    const fz = ON(yP0 + 0.06, FR, T.m1 + 0.024);
    for (const x of [-0.065, 0, 0.065]) { add(new RoundedBoxGeometry(0.058, 0.115, 0.035, 2, 0.008), K.tan, x, yP0 + 0.035, fz.z + 0.012); add(new RoundedBoxGeometry(0.06, 0.035, 0.04, 2, 0.008), K.tan, x, yP0 + 0.085, fz.z + 0.013); add(new THREE.BoxGeometry(0.02, 0.028, 0.004), K.buckle, x, yP0 + 0.07, fz.z + 0.034); }
    { const p = ON(yP1 - 0.06, FR + 0.55, T.m1 + 0.024); add(new RoundedBoxGeometry(0.05, 0.1, 0.032, 2, 0.008), K.tan, p.x, p.y, p.z + 0.008); add(new THREE.CylinderGeometry(0.004, 0.004, 0.12, 6), K.buckle, p.x + 0.012, p.y + 0.1, p.z + 0.008); }   // radio and its antenna
    for (const s of [1, -1]) for (const y of [yLo + 0.05, yLo + 0.12]) { const p = ON(y, s > 0 ? 0.25 : Math.PI - 0.25, T.m1 + 0.003); add(new THREE.BoxGeometry(0.03, 0.022, 0.09), K.webbing, p.x, p.y, p.z); }
    { const p = ON(yP1 - 0.01, BK, T.m1 + 0.024); add(new RoundedBoxGeometry(0.1, 0.035, 0.03, 2, 0.008), K.webbing, p.x, p.y + 0.005, p.z - 0.004); }   // the drag handle
  }
  g.userData.front = T.m1 + (look === 'plate' ? 0.03 : look === 'riot' ? 0.016 : 0.004);
  g.userData.back = T.m1 + (look === 'plate' ? 0.024 : look === 'riot' ? 0.014 : 0);
  return g;
}

// ---------------------------------------------------------------- the helmet, round the measured skull
// h: { c (centre of the skull), rx, rz, top, chin } in the head holder's frame (body axes)
function helmetGeo(R, a0, a1, phi0 = 0, phiL = Math.PI * 2, segW = 30, segH = 18) {
  const g = new THREE.SphereGeometry(1, segW, segH, phi0, phiL, a0, a1 - a0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setXYZ(i, p.getX(i) * R.x, y * (y > 0 ? R.yt : R.yb), p.getZ(i) * R.z); }
  g.computeVertexNormals(); return g;
}
function buildHelmet(look, h) {
  const K = mats(), g = new THREE.Group();
  const add = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; g.add(o); return o; };
  g.position.copy(h.c);
  const t = 0.024, R = { x: h.rx + t, z: h.rz + t, yt: h.top - h.c.y + t, yb: h.c.y - h.chin + 0.015 };
  if (look === 'moto') {
    // full face: the shell down past the chin, a smoked visor across the eyes, a dark chin vent and the neck roll
    add(helmetGeo(R, 0, Math.PI * 0.86), K.moto);
    add(helmetGeo({ x: R.x * 0.985, z: R.z * 0.985, yt: R.yt * 0.985, yb: R.yb * 0.985 }, Math.PI * 0.86, Math.PI * 0.95), K.motoTrim);
    add(helmetGeo({ x: R.x * 1.012, z: R.z * 1.012, yt: R.yt * 1.012, yb: R.yb * 1.012 }, Math.PI * 0.4, Math.PI * 0.6, Math.PI / 2 - 0.95, 1.9, 24, 6), K.smoke);
    const v = add(new RoundedBoxGeometry(0.05, 0.016, 0.012, 2, 0.005), K.motoTrim); v.position.set(0, -R.yb * 0.68, R.z * 0.93); v.rotation.x = 0.5;
    for (const s of [1, -1]) { const b = add(new THREE.CylinderGeometry(0.011, 0.011, 0.006, 12), K.motoTrim); b.rotation.z = Math.PI / 2; b.position.set(s * R.x * 0.995, -R.yb * 0.06, R.z * 0.42); }   // visor pivots
  } else {
    // riot: an open-face shell, a padded neck guard at the back, a clear face shield on side pivots
    add(helmetGeo(R, 0, Math.PI * 0.55), K.riotH);
    add(helmetGeo({ x: R.x * 1.01, z: R.z * 1.01, yt: R.yt, yb: R.yb * 1.15 }, Math.PI * 0.5, Math.PI * 0.8, -Math.PI / 2 - 1.25, 2.5, 20, 6), K.foam);
    add(helmetGeo({ x: R.x * 1.13, z: R.z * 1.16, yt: R.yt * 1.06, yb: R.yb * 1.1 }, Math.PI * 0.33, Math.PI * 0.74, Math.PI / 2 - 1.2, 2.4, 24, 8), K.clear);
    const rim = add(new THREE.TorusGeometry(1, 0.012, 4, 24, 2.4), K.riotH); rim.scale.set(R.x * 1.13, R.z * 1.16, 1); rim.rotation.set(Math.PI / 2, 0, Math.PI / 2 - 1.2 + Math.PI); rim.position.y = R.yt * 1.06 * Math.cos(Math.PI * 0.33);
    for (const s of [1, -1]) { const b = add(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 12), K.riotH); b.rotation.z = Math.PI / 2; b.position.set(s * R.x * 1.06, R.yt * 0.12, 0.0); }
  }
  return g;
}
// ---------------------------------------------------------------- a pad (canonical: the limb along +y, the cap facing +z)
function buildPad(r, knee) {
  const K = mats(), g = new THREE.Group(), L = knee ? 0.12 : 0.09;
  const add = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; g.add(o); return o; };
  const cap = add(new THREE.SphereGeometry(1, 16, 10, Math.PI / 2 - 1.15, 2.3, Math.PI * 0.28, Math.PI * 0.44), K.padCap); cap.scale.set(r + 0.018, L, r + 0.02);
  const foam = add(new THREE.SphereGeometry(1, 16, 10, Math.PI / 2 - 1.5, 3.0, Math.PI * 0.24, Math.PI * 0.52), K.padFoam); foam.scale.set(r + 0.009, L * 1.05, r + 0.01);
  for (const y of [-L * 0.55, L * 0.55]) { const s = add(new THREE.TorusGeometry(r + 0.006, 0.007, 4, 22), K.strap); s.rotation.x = Math.PI / 2; s.position.y = y; s.scale.set(1, 1, 0.9); }
  return g;
}
// what a piece looks like on its own (in your hand, on a shelf): a stock torso / head / knee
export function armorModel(id) {
  const d = ARMOR_DEF[id]; if (!d) return new THREE.Group();
  if (d.slot === 'torso') { const F = STOCK_F(); const g = buildTorso(d.look, F); const w = new THREE.Group(); g.position.y = -(F.top + F.hipsY) / 2; w.add(g); w.scale.setScalar(0.9); return w; }
  if (d.slot === 'head') return buildHelmet(d.look, { c: new V3(0, 0, 0), rx: 0.08, rz: 0.1, top: 0.1, chin: -0.12 });
  const g = new THREE.Group(); for (const x of [-0.06, 0.06]) { const p = buildPad(0.055, true); p.position.x = x; g.add(p); } return g;
}
function STOCK_F() {
  const prof = []; for (let y = -0.3; y <= 0.2; y += 0.03) prof.push({ y, f: 0.1 + 0.02 * Math.max(0, 1 - Math.abs(y - 0.05) / 0.15), b: -0.11, s: 0.15 });
  return { top: 0.19, bottom: -0.25, hipsY: -0.33, halfW: 0.18, back: -0.11, sh: { 1: 0.21, '-1': 0.21 }, prof };
}

// ---------------------------------------------------------------- putting it on the body
// a frame on a bone whose axes are the body's (x left, y up, z forward) in the bind pose, in metres
const _m = new THREE.Matrix4(), _q = new Q4(), _p = new V3(), _s = new V3(), _v = new V3();
function skinOf(sol, bone) { let out = null; sol.root.traverse(o => { if (!out && o.isSkinnedMesh && o.skeleton && o.skeleton.bones.includes(bone)) out = o; }); return out; }
function flipOf(sol) {
  if (LOOK.flipSol === sol) return LOOK.flip;
  LOOK.flipSol = sol; LOOK.flip = false;
  const hips = sol.B.Hips || sol.B.Spine; if (!hips) return false;
  const { h } = bindFrame(sol, hips); const q = h.getWorldQuaternion(new Q4()); h.removeFromParent();
  const fw = new V3(0, 0, 1).applyQuaternion(sol.pivot.getWorldQuaternion(new Q4()));
  LOOK.flip = new V3(0, 0, 1).applyQuaternion(q).dot(fw) < 0;
  return LOOK.flip;
}
function bindFrame(sol, bone, childBone) {
  const mesh = skinOf(sol, bone), h = new THREE.Group();
  sol.pivot.updateMatrixWorld(true);
  const pq = sol.pivot.getWorldQuaternion(new Q4());
  let axis = null;
  if (mesh) {
    const sk = mesh.skeleton, bi = sk.bones.indexOf(bone);
    const mb = _m.copy(mesh.bindMatrixInverse).multiply(new THREE.Matrix4().copy(sk.boneInverses[bi]).invert());
    mb.decompose(_p, _q, _s);
    const pB = _p.clone(), qB = _q.clone();
    const mq = mesh.getWorldQuaternion(new Q4());
    h.quaternion.copy(qB.invert().multiply(mq.clone().invert()).multiply(pq));
    if (childBone) { const ci = sk.bones.indexOf(childBone); if (ci >= 0) { const mc = new THREE.Matrix4().copy(mesh.bindMatrixInverse).multiply(new THREE.Matrix4().copy(sk.boneInverses[ci]).invert()); const pC = new V3().setFromMatrixPosition(mc); axis = pC.sub(pB).applyQuaternion(mq).applyQuaternion(pq.clone().invert()).normalize(); } }
  } else { const bq = bone.getWorldQuaternion(new Q4()); h.quaternion.copy(bq.invert().multiply(pq)); }
  // some rigs are bound facing −z: the hips (which turn with the body) tell, once per body (LOOK.flip)
  if (flipOf(sol)) { h.quaternion.multiply(new Q4().setFromAxisAngle(new V3(0, 1, 0), Math.PI)); if (axis) { axis.x = -axis.x; axis.z = -axis.z; } }
  bone.getWorldScale(_s); h.scale.set(1 / (_s.x || 1), 1 / (_s.y || 1), 1 / (_s.z || 1));
  bone.add(h); h.updateMatrixWorld(true);
  return { h, axis, mesh };
}
// skin points (current pose) mostly moved by these bones, in the frame's coordinates
const HAT = /Headwear|hat\b|beanie|cowboy|cap\b|hair|beard/i;   // what a helmet goes over (hidden under it)
function skinPts(sol, frame, test, skip = null) {
  const pts = [];
  sol.root.traverse(o => {
    if (!o.isSkinnedMesh || !o.skeleton || (skip && skip.test(o.name + ' ' + ((o.material && o.material.name) || '')))) return;
    o.skeleton.update();
    const bones = o.skeleton.bones, ok = bones.map(b => test(b));
    if (!ok.some(Boolean)) return;
    const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight; if (!si || !sw) return;
    const n = o.geometry.attributes.position.count, step = n > 15000 ? 3 : 1;
    for (let i = 0; i < n; i += step) {
      let bw = -1, bi = 0; for (let j = 0; j < 4; j++) { const w = sw.getComponent(i, j); if (w > bw) { bw = w; bi = si.getComponent(i, j); } }
      if (!ok[bi]) continue;
      o.getVertexPosition(i, _v); _v.applyMatrix4(o.matrixWorld); frame.worldToLocal(_v); pts.push(_v.x, _v.y, _v.z);
    }
  });
  return pts;
}
const pct = (arr, q) => { if (!arr.length) return 0; const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(q * a.length))]; };
function fitHead(sol) {
  const B = sol.B, bone = B.Head; if (!bone) return null;
  const { h } = bindFrame(sol, bone);
  const pts = skinPts(sol, h, b => /Head$|HeadTop_End$/.test(b.name), HAT);
  if (pts.length < 30) return { h, c: new V3(0, 0.1, 0.02), rx: 0.08, rz: 0.1, top: 0.19, chin: -0.02 };
  const ys = []; for (let i = 1; i < pts.length; i += 3) ys.push(pts[i]);
  const top = pct(ys, 0.995), chin = pct(ys, 0.02);
  // the cranium: the top 9 cm (the hair's bulk counts, a ponytail or a beard doesn't)
  const xs = [], zs = []; for (let i = 0; i < pts.length; i += 3) if (pts[i + 1] > top - 0.09) { xs.push(pts[i]); zs.push(pts[i + 2]); }
  const x0 = pct(xs, 0.02), x1 = pct(xs, 0.98), z0 = pct(zs, 0.02), z1 = pct(zs, 0.98);
  const rx = Math.max(0.07, (x1 - x0) / 2 * 1.04), rz = Math.max(0.085, (z1 - z0) / 2 * 1.04);
  const c = new V3((x0 + x1) / 2, top - Math.max(rx, rz) * 0.95, (z0 + z1) / 2);
  return { h, c, rx, rz, top, chin: Math.min(chin, c.y - 0.1) };
}
function fitLimb(sol, bone, child, parent, out) {
  if (!bone) return null;
  const { h, axis } = bindFrame(sol, bone, child);
  const ax = axis || new V3(0, -1, 0);
  const pts = skinPts(sol, h, b => b === bone || b === parent);
  const rs = []; for (let i = 0; i < pts.length; i += 3) { _v.set(pts[i], pts[i + 1], pts[i + 2]); const al = _v.dot(ax); if (Math.abs(al) > 0.05) continue; rs.push(_v.addScaledVector(ax, -al).length()); }
  const r = Math.min(0.08, Math.max(0.035, pct(rs, 0.8) || 0.05));
  // canonical pad (limb +y, cap +z) → this frame: y along the limb (pointing away from the body), z out of the joint
  const Y = ax.clone().negate(), Z = out.clone().addScaledVector(Y, -out.dot(Y)).normalize(), X = new V3().crossVectors(Y, Z);
  const q = new Q4().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
  return { h, r, q, ax };
}

// the meshes on the body now
const LOOK = { sol: null, body: null, key: '', torso: null, head: null, limbs: [], headFit: null, limbFit: null };
function clearLook() {
  if (LOOK.torso) LOOK.torso.removeFromParent(); LOOK.torso = null;
  if (LOOK.head) LOOK.head.removeFromParent(); LOOK.head = null;
  for (const l of LOOK.limbs) l.removeFromParent(); LOOK.limbs = [];
}
function look(P) {
  const PACK = D.PACK && D.PACK(), sol = P.s; if (!sol || !sol.B) return;
  const A = st(), on = SLOT_ORDER.map(s => (A.on[s] && A.own[A.on[s]] != null ? A.on[s] : ''));
  const body = PACK ? PACK.body : P.body;
  if (LOOK.sol !== sol || LOOK.body !== body) {   // a new body: fit everything again
    clearLook(); for (const f of [LOOK.headFit, ...(LOOK.limbFit || []).map(x => x && x.fit)]) if (f && f.h) f.h.removeFromParent();
    LOOK.sol = sol; LOOK.body = body; LOOK.key = ''; LOOK.headFit = null; LOOK.limbFit = null;
  }
  const key = on.join('|') + '|' + (PACK && PACK.F ? 1 : 0);
  if (key !== LOOK.key) {
    LOOK.key = key; clearLook();
    const [tId, hId, lId] = on;
    if (tId && PACK && PACK.F) { LOOK.torso = buildTorso(ARMOR_DEF[tId].look, PACK.F); PACK.holder.add(LOOK.torso); }
    if (PACK && PACK.setArmorFit) PACK.setArmorFit(LOOK.torso ? LOOK.torso.userData.front : 0, LOOK.torso ? LOOK.torso.userData.back : 0);
    if (hId) { const f = LOOK.headFit ||= fitHead(sol); if (f) { LOOK.head = buildHelmet(ARMOR_DEF[hId].look, f); f.h.add(LOOK.head); } }
    // a cap, a hat, the hair: under the helmet (looks.js's lkOff keeps them hidden through first-person switches too)
    const open = hId && ARMOR_DEF[hId].look === 'riotH';   // (an open-face helmet leaves the beard)
    sol.root.traverse(o => { const nm = o.name + ' ' + ((o.material && o.material.name) || ''); if (!o.isMesh || !HAT.test(nm)) return;
      if (hId && open && /beard/i.test(nm)) { if (o.userData.armOff) { o.userData.armOff = false; o.userData.lkOff = false; o.visible = !(D.G && D.G.fpHidden); } return; }
      if (hId && !o.userData.lkOff) { o.userData.lkOff = true; o.userData.armOff = true; o.visible = false; }
      else if (!hId && o.userData.armOff) { o.userData.armOff = false; o.userData.lkOff = false; o.visible = !(D.G && D.G.fpHidden); } });
    if (lId) {
      const B = sol.B;
      LOOK.limbFit ||= [
        [B.LeftLeg, B.LeftFoot, B.LeftUpLeg, new V3(0, 0, 1), true], [B.RightLeg, B.RightFoot, B.RightUpLeg, new V3(0, 0, 1), true],
        [B.LeftForeArm, B.LeftHand, B.LeftArm, new V3(0, 0, -1), false], [B.RightForeArm, B.RightHand, B.RightArm, new V3(0, 0, -1), false],
      ].map(([b, c, p, out, knee]) => ({ fit: fitLimb(sol, b, c, p, out), knee }));
      for (const { fit, knee } of LOOK.limbFit) {
        if (!fit) continue;
        const pad = buildPad(fit.r, knee); pad.quaternion.copy(fit.q); pad.position.copy(fit.ax).multiplyScalar(knee ? 0.015 : 0.005);
        fit.h.add(pad); LOOK.limbs.push(pad);
      }
    }
  }
  // first person: the helmet would fill the camera (the head's hidden too)
  if (LOOK.head) LOOK.head.visible = !(D.fp && D.fp());
}
export function _debug() { return { LOOK, maxHp: maxHp(), base: base(), bonus: bonus(), state: D && st() }; }
export default { init, add, wear, takeOff, absorb, tick, bagHtml, bindBag, maxHp, bonus, base, worn, state, ARMOR_DEF, ARMOR_ORDER, HP_CAP, _debug };
