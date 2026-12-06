// mpmodes2.js — [w9] more online play. Started by mplobby.js (init) next to mpmodes.js; runs on its own animation frame
// plus one per-frame call after the game's render (mp.js update → post(), for the podium).
// NEW MODES (the host picks them in the room panel, GAME MODE):
//   vrace — VEHICLE RACE: every player gets a car on a start grid; 3 laps through the streets, gate to gate (inflatable
//           arches), a 3-2-1 countdown, live positions on the HUD. The dead shamble about in the road. R / RESET puts
//           your car back on the last gate. Host-run: the track, the cars, the dead, the finish order.
//   koth  — KING OF THE HILL: a glowing zone that drifts round the map. Stand in it ALONE to score (1 a second, first to
//           100, or the most after 6 minutes); two or more in it = contested. PvP is on; the dead are drawn to the zone.
// MODES THAT ALREADY EXISTED (mpmodes.js), made more like the request:
//   infect  — the infected now LOOK like the dead (NIGHTMARE's zombie skin, a little faster), and one bite (a melee hit
//             from an infected player) turns you on the spot.
//   lastone — friendly fire still on, but player hits do half damage, and the host sends hordes at the living every
//             ~40 s: the dead are the main threat.
// EXTRAS (every online game):
//   - hold Tab: the team scoreboard (kills / revives / damage / downs, mp.js's board); a quick tap still opens the bag
//   - spectating while you're down: FREE CAM (F or the FREE CAM button): fly round (WASD / Space / C, touch: the pad
//     + UP / DOWN), drag to look; ◀ ▶ still cycles friends (mp.js)
//   - TRADE: E next to a friend → the give panel → TRADE: both of you put items in, both press ACCEPT, they swap
//   - the end of every mode: a 3D podium (1st / 2nd / 3rd in their own characters, poses, confetti, applause) before
//     the standings card
import * as THREE from 'three';
import * as NET from './net.js';
import { Z, wake } from './zombies.js';
import { C } from './state.js';
import { Soldier, addTurn } from './soldier.js';
import { ITEMS } from './loot.js';
import { icon, ITEM_ICON } from './icons.js';
import * as MM from './mpmodes.js';
let findPath = null; import('./people.js').then(m => { findPath = m.findPath; }).catch(() => { });   // (the moving zone walks the town's paths; lazy: no import cycle)
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// ---------------------------------------------------------------- the modes in the room panel
Object.assign(MM.MODES, {
  vrace: { name: 'VEHICLE RACE', line: '3 laps through the streets in a car — the dead are in the road', ext: true },
  koth: { name: 'KING OF THE HILL', line: 'Hold the moving zone alone to score — first to 100 wins', ext: true },
});
MM.MODES.lastone.line = 'Friendly fire is on — but the dead are the real threat. 2 lives each';
MM.MODES.infect.line = 'One of you starts as a zombie. One bite and you turn. Last the clock to win';
const FORCE2 = { vrace: { pvp: 0, spawn: 'group', lives: 0, zmul: 0.5 }, koth: { pvp: 1, ff: 1, lives: 0 } };
const LAPS = 3, GATE_R = 7.5, KOTH_WIN = 100, KOTH_TIME = 360, KOTH_R = 7;

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ZA = () => window.ZA || {};
const r1 = v => Math.round(v * 10) / 10;
const clock = s => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const clockT = s => { s = Math.max(0, s); const m = Math.floor(s / 60), r = s - m * 60; return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1)}`; };
const ordinal = n => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const SV = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const IC = {
  flag: '<path d="M5 21V4M5 4.5h12l-2.5 4 2.5 4H5"/><path d="M8.5 4.5v8M12 4.5v8" opacity=".5"/>',
  reset: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4 3.5v4.3h4.3"/>',
  crown: '<path d="M3.5 19h17M4.5 16.5L3 7.5l5 4 4-6.5 4 6.5 5-4-1.5 9z"/>',
  cam: '<path d="M3 7.5h12.5v9H3z"/><path d="M15.5 10.5l5.5-3v9l-5.5-3"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  swap: '<path d="M4 8h14M14 4l4 4-4 4"/><path d="M20 16H6M10 12l-4 4 4 4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
};
const SND = (name, opt = {}) => { try { const A = window.ZA_ACT && window.ZA_ACT.A; if (A && A.sound) return A.sound(name, null, opt); } catch { } return null; };

let X = null, CHAT = null;
const S = { on: false, id: '', key: '', t: 0, ready: false, ended: false, stT: 0, chkT: 0, names: {}, hostT: null };
const nm = id => S.names[id] || (NET.players().find(p => p.id === id) || {}).name || 'Somebody';
const meP = () => X && X.getP && X.getP();
const DRV = () => ZA().DRIVE;
const MODESM = () => ZA().MODES && ZA().MODES.M;   // mpmodes.js's state (infection, last one standing)

// ---------------------------------------------------------------- start-up
export function init(ctx) {
  if (X) return;
  X = ctx.X; CHAT = ctx.CHAT;
  NET.on('event', onNet);
  css();
  let last = 0, err = 0;
  const loop = t => { requestAnimationFrame(loop); const dt = Math.min(0.1, last ? (t - last) / 1000 : 0.016); last = t; try { tick(dt); } catch (e) { if (err++ < 5) console.error('[mpmodes2]', e); } };
  requestAnimationFrame(loop);
  keysInit();
  if (window.ZA) window.ZA.MP2 = { S, R, K, FC, TR, POD, get LO() { return LO; }, tick, post, freeCam, podium, buildRoute, tradeOpen: tradeAsk, resetCar, modeNow: () => MM.modeNow() };
}

// ---------------------------------------------------------------- every frame (before the game's step)
function tick(dt) {
  if (!X) return;
  const G = X.G;
  if (NET.isOnline() && !NET.inGame()) lobbyRules2(dt);
  const inGame = NET.isOnline() && NET.inGame() && G && G.state !== 'title' && G.state !== 'loading';
  const id = MM.modeNow();
  extras(dt, inGame);
  infectTick(dt, inGame && id === 'infect');
  if (inGame && id === 'lastone') lastoneTick(dt);
  if (!inGame || !FORCE2[id]) { if (S.on) stop(); return; }
  fixOpts2();
  const s = NET.settings() || {}, key = `${s.room || ''}:${s.seed || 0}:${id}`;
  if (!S.on || S.key !== key) reset(id, key);
  const P = meP(); if (!P) return;
  if (!S.ready) { if (G.phase === 'outbreak' && (G.state === 'play' || G.state === 'dead')) { S.ready = true; announce(); } else { hudTick(dt); return; } }
  S.t += dt;
  for (const p of NET.players()) S.names[p.id] = p.name;
  if (FORCE2[id].pvp && (S.chkT -= dt) <= 0) { S.chkT = 1; for (const u of NET.proxies()) if (!C.units.includes(u)) C.units.push(u); }   /* (shots can hit them) */
  if (NET.isHost() && !S.ended) { if ((S.stT -= dt) <= 0) { S.stT = 1; hostSt(); } if (id === 'vrace') hostRace(dt, P); else hostKoth(dt, P); }
  if (id === 'vrace') raceLocal(dt, G, P); else kothLocal(dt, G, P);
  hudTick(dt);
}
function reset(id, key) {
  raceDrop(); kothDrop();
  Object.assign(S, { on: true, id, key, t: 0, ready: false, ended: false, stT: 0, chkT: 0, names: {}, hostT: null });
  Object.assign(R, R0()); Object.assign(K, K0());
  hud(true);
}
function stop() { S.on = false; raceDrop(); kothDrop(); hud(false); }
function announce() {
  const I = MM.info(S.id), sub = S.id === 'vrace' ? `${LAPS} laps · find your car on the start grid` : `Stand in the zone ALONE to score · first to ${KOTH_WIN}`;
  if (X.bigText) X.bigText(I.name, sub, 4);
  if (X.SND && X.SND.sting) X.SND.sting('spotted');
  if (CHAT && CHAT.system) CHAT.system(`${I.name}: ${I.line}${S.id === 'vrace' ? (X.touch ? ' · RESET puts your car back on the track' : ' · R puts your car back on the track') : ''}`);
}
function fixOpts2() {
  const f = FORCE2[MM.modeNow()]; if (!f) return;
  const fix = o => { if (o && typeof o === 'object') for (const k in f) if (o[k] !== f[k]) o[k] = f[k]; };
  const s = NET.settings(); if (s) fix(s.opts);
  try { const Q = ZA().MP && ZA().MP._opt && ZA().MP._opt.applyOpts(); if (Q && Q.s) fix(Q.s.opts); } catch { }
}
// the host in the room: one of these modes picked → the rules it needs, on the panel's buttons (everybody sees them)
let lobT = 0;
function lobbyRules2(dt) {
  if (!NET.isHost() || (lobT -= dt) > 0) return; lobT = 0.5;
  const f = FORCE2[MM.modeNow()]; if (!f) return;
  const o = NET.opts();
  for (const k in f) if (o[k] !== f[k]) { const b = document.querySelector(`#mp [data-a=opt][data-k=${k}][data-v="${f[k]}"]`); if (b) b.click(); }
}

// ---------------------------------------------------------------- the network ('mm2' events; the host's 1 Hz 'st')
function send(d, to) { try { NET.event('mm2', d, to != null ? { to } : {}); } catch { } }
function sendSticky(d) { try { NET.event('mm2', d, { sticky: true }); } catch { } }
function onNet(m) {
  const d = m && m.d; if (!d || d.k !== 'ev') return;
  const me = NET.localId, from = m.from, id = MM.modeNow();
  if (d.type === 'pvp' && d.data) {
    // LAST ONE STANDING: the others' hits do half (the dead are the threat)
    if (id === 'lastone') d.data.dmg = Math.round((d.data.dmg || 0) * 5) / 10;
    // INFECTION: a bite from one of the infected turns you
    const M = MODESM();
    if (id === 'infect' && M && M.on && !M.ended && M.inf.has(from) && !M.inf.has(me) && d.data.melee && X.G.state === 'play') { d.data.dmg = Math.min(d.data.dmg || 0, 8); bitten(from); }
    return;
  }
  if (d.type !== 'mm2' || !d.data) return;
  const e = d.data;
  switch (e.a) {
    case 'st': if (from === NET.hostId() && e.key === S.key) applySt(e); break;
    case 'rp': R.prog[from] = { p: +e.p || 0, f: e.f ? 1 : 0 }; break;
    case 'rf': if (NET.isHost() && S.id === 'vrace' && !S.ended) raceFinished(from, +e.t || 0); break;
    case 'msg': if (from === NET.hostId() && X.bigText) X.bigText(e.t, e.sub || '', 3.2); break;
    case 'end': if (from === NET.hostId() && e.key === S.key && !S.ended) { S.ended = true; MM.showEnd(e.info); } break;
    // TRADE
    case 'tq': tradeIn(from); break;
    case 'ta': if (TR.with === from && TR.st === 'ask') tradeStart(from); break;
    case 'tn': if (TR.with === from) { tradeClose(false); X.toast && X.toast(`${nm(from)} doesn't want to trade`, 'grey'); } break;
    case 'to': if (TR.with === from && TR.st === 'open') { TR.their = cleanOffer(e.o); TR.okMine = false; TR.okTheirs = null; tradeRender(); } break;
    case 'tk': if (TR.with === from && TR.st === 'open') { TR.okTheirs = e.h || null; tradeRender(); tradeCheck(); } break;
    case 'tx': if (TR.with === from) { const was = TR.st; tradeClose(false); if (was === 'open' || was === 'ask') X.toast && X.toast(`${nm(from)} closed the trade`, 'grey'); } if (TR.req && TR.req.id === from) reqHide(); break;
  }
}
function hostSt() {
  if (S.id === 'vrace') send({ a: 'st', key: S.key, t: Math.round(S.t), cps: R.cps, grid: R.grid, go: R.goAt ? r1((R.goAt - performance.now()) / 1000) : null, fin: R.fin });
  else send({ a: 'st', key: S.key, t: Math.round(S.t), z: K.zone ? [r1(K.zone.x), r1(K.zone.z), K.zone.st] : null, sc: K.sc, kg: K.king, tl: Math.ceil(KOTH_TIME - S.t) });
}
function applySt(e) {
  S.hostT = e.t;
  if (S.id === 'vrace') {
    if (Array.isArray(e.cps) && !R.cps) R.cps = e.cps;
    if (e.grid) R.grid = e.grid;
    if (e.go != null) { const at = performance.now() + e.go * 1000; if (!R.goAt || Math.abs(at - R.goAt) > 350) R.goAt = at; }
    if (Array.isArray(e.fin)) R.fin = e.fin;
  } else {
    if (e.z) { if (!K.zone) K.zone = { x: e.z[0], z: e.z[1], st: e.z[2] }; K.tgt = { x: e.z[0], z: e.z[1] }; K.zone.st = e.z[2]; }
    if (e.sc) K.sc = e.sc; K.king = e.kg ?? -1; K.tl = e.tl;
  }
}
function finish(info) { S.ended = true; hostSt(); sendSticky({ a: 'end', key: S.key, info }); MM.showEnd(info); }

// ================================================================ VEHICLE RACE
const R0 = () => ({ cps: null, grid: null, goAt: 0, goHost: null, waitT: 0, passed: 0, carI: -1, placed: false, inT: 0, fin: [], prog: {}, sendT: 0, resetT: 0, deadT: 0, zT: 0, firstFin: null, myFin: false, cnt: 99, gates: null, segL: null, lastPos: null, lineT: 0, failed: false });
const R = R0();
// ---- the host: the track (gate to gate through the open streets), a car each, the dead in the road, the finish
function hostRace(dt, P) {
  if (!R.cps) {
    if (R.failed) return;
    R.waitT += dt; if (R.waitT < 1.2) return;
    const ps = livingPos(P), cx = ps.reduce((a, p) => a + p.x, 0) / ps.length, cz = ps.reduce((a, p) => a + p.z, 0) / ps.length;
    const rt = buildRoute(cx, cz);
    if (!rt) { R.failed = true; const t = 'NO ROOM FOR A TRACK HERE', sub = 'Try the race on Maple Hollow or the desert'; send({ a: 'msg', t, sub }); if (X.bigText) X.bigText(t, sub, 4); finish({ mode: 'vrace', title: 'NO RACE', sub: 'This map has no streets for a track', win: null, team: true, rows: [] }); return; }
    R.cps = rt.cps; R.gridPts = rt.grid; R.grid = {};
    R.goHost = S.t + 12; R.goAt = performance.now() + 12000;
  }
  // a car for everybody (and anybody who joins late)
  for (const p of NET.players()) if (!R.grid[p.id]) assignCar(p.id);
  // the dead in the road: a few on every stretch, topped up
  if (R.goAt && performance.now() > R.goAt - 4000 && (R.zT -= dt) <= 0) { R.zT = 12; raceZombies(P); }
  // the end: everybody over the line, or 45 s after the winner (or the field gone)
  const list = NET.players();
  if (R.fin.length && (list.every(p => R.fin.some(f => f[0] === p.id)) || S.t - R.firstFin > 45)) endRace2();
}
function livingPos(P) { const a = []; if (P) a.push(P.s.pos); for (const u of NET.proxies()) if (!u.gone) a.push(u.s.pos); return a.length ? a : [V()]; }
function assignCar(id) {
  const D = DRV(); if (!D || !R.gridPts) return;
  const used = new Set(Object.values(R.grid).map(g => g[0]));
  for (const p of NET.players()) if (p.veh && p.veh[0] === 'c') used.add(p.veh[1]);
  const i = Object.keys(R.grid).length, g = R.gridPts[i % R.gridPts.length];
  const pref = ['sedan', 'suv', 'police', 'pickup', 'hatch', 'coupe'];
  let best = -1, bs = 1e9;
  D.cars.forEach((Vh, ci) => { if (used.has(ci) || Vh.truck || (Vh.C && (Vh.C.hidden || Vh.C.escape))) return; const s = Math.hypot(Vh.x - g[0], Vh.z - g[1]) + (pref.includes(Vh.type) ? 0 : 60) + (Vh.C && Vh.C.police ? 15 : 0); if (s < bs) { bs = s; best = ci; } });
  if (best < 0) return;
  R.grid[id] = [best, g[0], g[1], g[2]];
}
function raceZombies(P) {
  const cps = R.cps, n = cps.length, cap = C.mobile ? 10 : 18;
  const mine = Z.list.filter(u => u.active && u.alive && u.m2K === S.key).length; if (mine >= cap) return;
  const pl = livingPos(P); let made = 0;
  for (let i = 0; i < n && made + mine < cap; i++) {
    const a = cps[i], b = cps[(i + 1) % n];
    for (let k = 0; k < (C.mobile ? 1 : 2) && made + mine < cap; k++) {
      const f = rnd(0.25, 0.8), x = a[0] + (b[0] - a[0]) * f + rnd(-2.5, 2.5), z = a[1] + (b[1] - a[1]) * f + rnd(-2.5, 2.5);
      if (!X.world.walkable(x, z) || pl.some(q => Math.hypot(q.x - x, q.z - z) < 22)) continue;
      let u = Z.pool.find(q => !q.active && !q.dale); if (!u && X.makeZombie && Z.pool.length < (C.mobile ? 60 : 120)) u = X.makeZombie(); if (!u) return;
      wake(u, x, z, { yaw: rnd(0, 6.28), state: 'idle', runner: false, hp: rnd(60, 90) }); u.m2K = S.key; made++;
    }
  }
}
function raceFinished(id, t) {
  if (R.fin.some(f => f[0] === id)) return;
  R.fin.push([id, Math.round(t * 10) / 10]); if (R.firstFin == null) R.firstFin = S.t;
  const place = R.fin.length, msg = `${nm(id).toUpperCase()} FINISHES ${ordinal(place).toUpperCase()}`;
  send({ a: 'msg', t: msg, sub: place === 1 ? 'The others have 45 seconds' : clockT(t) }); if (id !== NET.localId && X.bigText) X.bigText(msg, place === 1 ? 'The others have 45 seconds' : clockT(t), 3);
  hostSt();
}
function endRace2() {
  const list = NET.players(), rows = [];
  R.fin.forEach(([id, t], i) => rows.push({ id, name: nm(id), place: i + 1, a: clockT(t) }));
  const rest = list.filter(p => !R.fin.some(f => f[0] === p.id)).sort((a, b) => progOf(b.id) - progOf(a.id));
  for (const p of rest) { const pr = progOf(p.id), lap = clamp(Math.floor((pr - 1) / R.cps.length) + 1, 0, LAPS); rows.push({ id: p.id, name: p.name, place: rows.length + 1, a: `DNF · lap ${lap}/${LAPS}` }); }
  const win = R.fin.length ? R.fin[0][0] : null;
  finish({ mode: 'vrace', title: win != null ? `${nm(win).toUpperCase()} WINS` : 'NOBODY FINISHED', win, sub: win != null ? `${LAPS} laps in ${clockT(R.fin[0][1])}` : 'The dead won this one', rows });
}
const progOf = id => id === NET.localId ? myProg() : (R.prog[id] ? R.prog[id].p : 0);
// ---- the track: a grid of open ground over the map, its links, the cheapest loop through three far points (the
// streets cost less), then a gate every ~40 m along it
const ROADS = {
  maple: (x, z) => (Math.abs(z) < 5 && Math.abs(x) < 96) || (Math.abs(x) < 5 && Math.abs(z) < 96),
  desert: (x) => Math.abs(x - 76) < 5, prison: (x, z) => Math.abs(x - 44) < 6 && z > 100, stadium: (x, z) => Math.abs(z - 62.4) < 5,
};
export function buildRoute(cx, cz) {
  const W = X.world, B = W.bounds || { x0: -100, x1: 100, z0: -100, z1: 100 }, STEP = 6;
  const road = ROADS[W.mapId || 'maple'] || (() => false);
  const ok = (x, z) => W.walkable(x, z) && !(W.houseAt && W.houseAt(x, z, 0)) && !(W.roofY && W.roofY(x, z) !== null) && !(W.groundY && Math.abs(W.groundY(x, z, 0)) > 1.4);
  const wide = (x, z) => ok(x, z) && W.walkable(x + 1.7, z) && W.walkable(x - 1.7, z) && W.walkable(x, z + 1.7) && W.walkable(x, z - 1.7);
  const x0 = B.x0 + 8, z0 = B.z0 + 8, nx = Math.floor((B.x1 - 8 - x0) / STEP) + 1, nz = Math.floor((B.z1 - 8 - z0) / STEP) + 1, N = nx * nz;
  const open = new Uint8Array(N), px = new Float32Array(N), pz = new Float32Array(N);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i, x = x0 + i * STEP, z = z0 + j * STEP; px[k] = x; pz[k] = z; open[k] = wide(x, z) ? 1 : 0; }
  const segOk = (a, b) => { const L = Math.hypot(px[b] - px[a], pz[b] - pz[a]), m = Math.ceil(L / 1.2); for (let q = 1; q < m; q++) { const x = px[a] + (px[b] - px[a]) * q / m, z = pz[a] + (pz[b] - pz[a]) * q / m; if (!W.walkable(x, z) || !W.walkable(x + 1.2, z) || !W.walkable(x - 1.2, z) || !W.walkable(x, z + 1.2) || !W.walkable(x, z - 1.2)) return false; } return true; };
  const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const adj = new Array(N);
  for (let k = 0; k < N; k++) {
    if (!open[k]) continue; const i = k % nx, j = (k / nx) | 0, l = [];
    for (const [di, dj] of NB) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= nz) continue; const q = b * nx + a; if (open[q] && segOk(k, q)) l.push(q); }
    adj[k] = l;
  }
  const cost = (a, b) => Math.hypot(px[b] - px[a], pz[b] - pz[a]) * (road(px[b], pz[b]) ? 1 : 2.4);
  const dij = (s) => {   // costs and parents from s (a small binary heap)
    const d = new Float32Array(N).fill(1e9), par = new Int32Array(N).fill(-1), hk = [], hd = [];
    const push = (k, v) => { let i = hk.length; hk.push(k); hd.push(v); while (i > 0) { const p = (i - 1) >> 1; if (hd[p] <= v) break; hk[i] = hk[p]; hd[i] = hd[p]; i = p; } hk[i] = k; hd[i] = v; };
    const pop = () => { const k = hk[0], lk = hk.pop(), lv = hd.pop(); if (hk.length) { let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = -1, mv = lv; if (l < hk.length && hd[l] < mv) { m = l; mv = hd[l]; } if (r < hk.length && hd[r] < mv) m = r; if (m < 0) break; hk[i] = hk[m]; hd[i] = hd[m]; i = m; } hk[i] = lk; hd[i] = lv; } return k; };
    d[s] = 0; push(s, 0);
    while (hk.length) { const k = pop(), dk = d[k]; for (const q of adj[k] || []) { const v = dk + cost(k, q); if (v < d[q]) { d[q] = v; par[q] = k; push(q, v); } } }
    return { d, par };
  };
  const pathOf = (D, g) => { const out = []; for (let k = g; k >= 0; k = D.par[k]) out.push(k); return out.reverse(); };
  // the start: the open node nearest the players (on a street if there is one near)
  let s = -1, sd = 1e9;
  for (let k = 0; k < N; k++) if (open[k] && adj[k] && adj[k].length >= 3) { const v = Math.hypot(px[k] - cx, pz[k] - cz) * (road(px[k], pz[k]) ? 0.6 : 1); if (v < sd) { sd = v; s = k; } }
  if (s < 0) return null;
  const D0 = dij(s), reach = []; for (let k = 0; k < N; k++) if (D0.d[k] < 1e8 && k !== s) reach.push(k);
  if (reach.length < 20) return null;
  let best = null;
  for (let at = 0; at < 14; at++) {
    const th = Math.random() * Math.PI * 2, tg = [];
    for (let q = 0; q < 3; q++) {   // three far points round the start, a third of a turn apart
      const a = th + q * 2.094, R0 = rnd(45, 85); let bk = -1, bv = 1e9;
      for (const k of reach) { const dx = px[k] - px[s], dz = pz[k] - pz[s], r = Math.hypot(dx, dz); if (r < 25) continue; let da = Math.atan2(dz, dx) - a; da = Math.atan2(Math.sin(da), Math.cos(da)); const v = Math.abs(r - R0) + Math.abs(da) * 40 - (road(px[k], pz[k]) ? 12 : 0); if (v < bv) { bv = v; bk = k; } }
      if (bk < 0) break; tg.push(bk);
    }
    if (tg.length < 3) continue;
    let path = [s], okP = true;
    let from = D0;
    for (let q = 0; q < 4 && okP; q++) { const g = q < 3 ? tg[q] : s; const D = q === 0 ? from : dij(path[path.length - 1]); if (D.d[g] > 1e8) { okP = false; break; } path = path.concat(pathOf(D, g).slice(1)); }
    if (!okP) continue;
    let L = 0; for (let i = 1; i < path.length; i++) L += Math.hypot(px[path[i]] - px[path[i - 1]], pz[path[i]] - pz[path[i - 1]]);
    const seen = new Map(); let over = 0; for (const k of path) { seen.set(k, (seen.get(k) || 0) + 1); if (seen.get(k) > 1) over++; }
    const onRoad = path.filter(k => road(px[k], pz[k])).length / path.length;
    const sc = Math.abs(L - 480) * 0.5 + over / path.length * 260 - onRoad * 120;
    if (L > 160 && (!best || sc < best.sc)) best = { path, L, sc };
  }
  if (!best) return null;
  // gates every ~40 m along the loop (each faces the way you drive through it)
  const pts = best.path.map(k => [px[k], pz[k]]), cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = cum[cum.length - 1], n = clamp(Math.round(L / 42), 5, 14), at = d => { d = ((d % L) + L) % L; let i = 1; while (i < cum.length - 1 && cum[i] < d) i++; const f = (d - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]; };
  const yawAt = d => { const a = at(d - 3), b = at(d + 3); return Math.atan2(b[0] - a[0], b[1] - a[1]); };
  const cps = []; for (let i = 0; i < n; i++) { const d = i * L / n, p = at(d); cps.push([r1(p[0]), r1(p[1]), Math.round(yawAt(d) * 100) / 100]); }
  // the start grid: on the way into the first gate, two by two
  const grid = [];
  const clearAhead = (x, z, y) => { const fx = Math.sin(y), fz = Math.cos(y), rx = Math.cos(y), rz = -Math.sin(y); for (let f = -2.5; f <= 10; f += 1.25) for (const l of [-1.1, 0, 1.1]) if (!W.walkable(x + fx * f + rx * l, z + fz * f + rz * l)) return false; return true; };
  for (let i = 0; i < 8; i++) {
    let got = null;
    for (let k = 0; k < 14 && !got; k++) {
      const d = -(9 + Math.floor(i / 2) * 7 + k * 3), p = at(d), y = yawAt(d), sd2 = (i % 2 ? 1 : -1) * 2.1;
      for (const off of [sd2, 0, -sd2]) { const x = p[0] + Math.cos(y) * off, z = p[1] - Math.sin(y) * off; if (clearAhead(x, z, y) && !grid.some(g => Math.hypot(g[0] - x, g[1] - z) < 4)) { got = [r1(x), r1(z), Math.round(y * 100) / 100]; break; } }
    }
    if (!got) { const p = at(-(9 + i * 5)); got = [r1(p[0]), r1(p[1]), Math.round(yawAt(-(9 + i * 5)) * 100) / 100]; }
    grid.push(got);
  }
  return { cps, grid, L };
}
// ---- every device: the gates, your car, the countdown, the gates you've been through
function myProg() {
  if (!R.cps) return 0;
  const n = R.cps.length, nxt = R.cps[R.passed % n], prv = R.cps[(R.passed + n - 1) % n], p = myPos();
  if (!p || R.passed === 0) return R.passed;
  const seg = Math.hypot(nxt[0] - prv[0], nxt[1] - prv[1]) || 1, d = Math.hypot(p.x - nxt[0], p.z - nxt[1]);
  return R.passed + clamp(1 - d / seg, 0, 0.99);
}
function myCar() { const D = DRV(); const g = R.grid && R.grid[NET.localId]; return D && g ? D.cars[g[0]] : null; }
function myPos() { const D = DRV(), P = meP(); if (D && D.active() && D.current()) { const c = D.current(); return { x: c.x, z: c.z }; } return P ? P.s.pos : null; }
function placeCar(Vh, x, z, yaw) {
  Vh.x = x; Vh.z = z; Vh.yaw = yaw; Vh.v = 0; Vh.vs = 0; Vh.steer = 0;
  Vh.g.position.set(x, Vh.y || 0, z); Vh.g.rotation.set(0, yaw, 0);
  if (Vh.C) { Vh.C.x = x; Vh.C.z = z; Vh.C.yaw = yaw; if (Vh.C.box) Vh.C.box.off = true; if (Vh.C.cab) Vh.C.cab.off = true; }
  Vh.moved = true; Vh.keys = true;
}
function raceLocal(dt, G, P) {
  const D = DRV();
  if (!R.cps) return;
  if (!R.gates) buildGates();
  const n = R.cps.length, me = NET.localId, now = performance.now();
  // the others' cars on the grid (until they drive them themselves)
  if (R.grid && (R.lineT -= dt) <= 0) { R.lineT = 1; for (const id in R.grid) { if (+id === me) continue; const p = NET.players().find(q => q.id === +id); if (p && p.veh) continue; const g = R.grid[id]; if (X.moveVehicle && now < R.goAt + 2000) try { X.moveVehicle(['c', g[0], g[1], g[2], g[3]]); } catch { } } }
  const g = R.grid && R.grid[me], car = myCar();
  if (g && car && !R.placed && G.state === 'play' && P.alive) {
    R.placed = true;
    if (D.active()) { try { D.exit(P, true); } catch { } }
    placeCar(car, g[1], g[2], g[3]);
    const sx = g[1] + Math.cos(g[3]) * 1.6, sz = g[2] - Math.sin(g[3]) * 1.6;
    if (X.teleport) X.teleport(X.world.walkable(sx, sz) ? sx : g[1], X.world.walkable(sx, sz) ? sz : g[2], g[3]);
    R.inT = 0.4;
  }
  // get in (once, at the start; afterwards E gets you back in as usual)
  if (R.inT > 0 && (R.inT -= dt) <= 0 && car && !D.active() && P.alive) { car.keys = true; try { D.enter(P, car); } catch (e) { console.warn('[mpmodes2] enter', e); } }
  // the countdown: the car waits on the line (revving), 3 - 2 - 1 - GO
  const left = R.goAt ? (R.goAt - now) / 1000 : 99;
  if (left > 0 && car && g && D.current() === car) { car.x = g[1]; car.z = g[2]; car.yaw = g[3]; car.v = 0; car.vs = 0; car.g.position.x = g[1]; car.g.position.z = g[2]; car.g.rotation.y = g[3]; }
  const c = left > 3.2 ? 99 : Math.ceil(Math.max(0, left));
  if (R.goAt && c !== R.cnt && left > -1.2) { R.cnt = c; if (c <= 3) countShow(c); }
  if (left > 0 || S.ended) { gatesTick(dt); return; }
  // through the gates (yours: the car, or you on foot)
  const p = myPos();
  if (p && !R.myFin && G.state === 'play') {
    const k = R.passed % n, cp = R.cps[k];
    if (Math.hypot(p.x - cp[0], p.z - cp[1]) < GATE_R) {
      R.passed++; R.last = k;
      const done = R.passed >= LAPS * n + 1;
      if (done) { R.myFin = true; const t = (now - R.goAt) / 1000; if (NET.isHost()) raceFinished(me, t); else send({ a: 'rf', t: Math.round(t * 10) / 10 }, NET.hostId()); SND('act/sd_horn_0', { gain: 0.8 }); SND('act/sd_hurray', { gain: 0.7, delay: 0.3 }); if (X.bigText) X.bigText('FINISHED!', `${clockT(t)} — ${ordinal((R.fin.length || 0) + 1)}`, 4); }
      else if (k === 0) { const lap = Math.floor((R.passed - 1) / n) + 1; if (lap > 1 || R.passed === 1) { if (X.bigText) X.bigText(lap === LAPS ? 'FINAL LAP' : `LAP ${lap}/${LAPS}`, lap === 1 ? 'Go go go!' : '', 1.8); } SND('act/sd_chime', { gain: 0.7 }); }
      else SND('act/sd_beep', { gain: 0.45, rate: 1.4 });
    }
  }
  if ((R.sendT -= dt) <= 0) { R.sendT = 0.3; send({ a: 'rp', p: Math.round(myProg() * 100) / 100, f: R.myFin ? 1 : 0 }); }
  // down: back up on the last gate after a few seconds (no waiting for a medic in a race)
  if (G.state === 'dead') { R.deadT += dt; if (R.deadT > 5) { R.deadT = 0; const at = lastGatePos(); try { if (X.respawn) X.respawn(at.x, at.z); const RV = ZA().MP && ZA().MP.REVIVE; if (RV && RV.revived) RV.revived(null); } catch (e) { console.warn(e); } R.inT = 0.6; if (car) placeCar(car, at.x, at.z, at.yaw); } }
  else R.deadT = 0;
  gatesTick(dt);
}
function lastGatePos() {
  const n = R.cps.length, k = R.passed ? (R.passed - 1) % n : 0, a = R.passed ? R.cps[k] : (R.grid && R.grid[NET.localId] ? R.grid[NET.localId].slice(1) : R.cps[0]);
  const yaw = a[2]; let x = a[0] + Math.sin(yaw) * 3, z = a[1] + Math.cos(yaw) * 3; if (!X.world.walkable(x, z)) { x = a[0]; z = a[1]; }
  return { x, z, yaw };
}
export function resetCar() {
  if (S.id !== 'vrace' || !S.on || !R.cps || S.ended) return false;
  const D = DRV(), P = meP(), car = myCar(), now = performance.now(); if (!car || !P || !P.alive) return false;
  if (now < R.goAt) return false;
  if (now - R.resetT < 4000) { X.toast && X.toast('Wait a moment before resetting again', 'grey'); return false; }
  R.resetT = now;
  const at = lastGatePos();
  placeCar(car, at.x, at.z, at.yaw); car.hp = Math.max(car.hp || 0, 70); car.engineDead = false;
  if (D.current() !== car) { if (D.active()) try { D.exit(P, true); } catch { } if (X.teleport) X.teleport(at.x + Math.cos(at.yaw) * 1.6, at.z - Math.sin(at.yaw) * 1.6, at.yaw); R.inT = 0.3; }
  if (X.toast) X.toast('Back on the track', 'grey');
  return true;
}
function raceDrop() {
  if (R.gates) { for (const g of R.gates) g.removeFromParent(); R.gates = null; }
  countShow(null);
}
// ---- the gates: inflatable arches (red / white, the start a black-and-white check), the next one glowing green
let GK = null;
function gateKit() {
  if (GK) return GK;
  const tex = (draw, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const stripes = tex((g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f2efe8' : '#c8261c'; g.fillRect(i * w / 8, 0, w / 8, h); } g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, h * 0.75, w, h * 0.25); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, h * 0.1, w, h * 0.12); }, 256, 32);
  stripes.wrapS = THREE.RepeatWrapping; stripes.repeat.set(3, 1);
  const check = tex((g, w, h) => { const s = 16; for (let y = 0; y < h / s; y++) for (let x = 0; x < w / s; x++) { g.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f0'; g.fillRect(x * s, y * s, s, s); } }, 256, 32);
  check.wrapS = THREE.RepeatWrapping; check.repeat.set(3, 1);
  const arch = new THREE.TorusGeometry(5.6, 0.42, 10, 30, Math.PI);
  const foot = new THREE.CylinderGeometry(0.62, 0.7, 0.5, 14); foot.translate(0, 0.25, 0);
  const banner = new THREE.PlaneGeometry(4.6, 0.95);
  const mk = map => new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0, emissive: 0x000000 });
  GK = { arch, foot, banner, stripes, check, mk, tex, footMat: new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.9 }) };
  return GK;
}
function bannerTex(label) {
  return gateKit().tex((g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1c1c1e'); gr.addColorStop(1, '#0c0c0d'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = '#e8b04a'; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6); g.font = `bold ${Math.round(h * 0.52)}px Oswald, 'Arial Narrow', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f4efe2'; g.fillText(label, w / 2, h / 2 + 2); }, 512, 104);
}
function buildGates() {
  const K0 = gateKit(), W = X.world; R.gates = [];
  R.cps.forEach((cp, i) => {
    const g = new THREE.Group(), start = i === 0;
    const m = K0.mk(start ? K0.check : K0.stripes);
    const a = new THREE.Mesh(K0.arch, m); a.castShadow = !C.mobile; g.add(a);
    for (const sx of [-5.6, 5.6]) { const f = new THREE.Mesh(K0.foot, K0.footMat); f.position.x = sx; g.add(f); }
    const bt = bannerTex(start ? 'START · FINISH' : `CHECKPOINT ${i}`), bm = new THREE.MeshStandardMaterial({ map: bt, roughness: 0.7, emissive: 0xffffff, emissiveMap: bt, emissiveIntensity: 0.25, side: THREE.DoubleSide });
    const b = new THREE.Mesh(K0.banner, bm); b.position.y = 4.55; g.add(b);
    g.position.set(cp[0], W.groundY ? W.groundY(cp[0], cp[1], 0) : 0, cp[1]); g.rotation.y = cp[2];
    g.userData = { mat: m, start, i }; g.visible = false;
    X.scene.add(g); R.gates.push(g);
  });
}
function gatesTick(dt) {
  if (!R.gates) return;
  const n = R.cps.length, k = R.passed % n, t = performance.now() / 1000;
  R.gates.forEach((g, i) => {
    const ahead = ((i - k) % n + n) % n, show = !R.myFin && (ahead <= 1 || i === 0);
    g.visible = show || (R.myFin && i === 0);
    const m = g.userData.mat;
    if (ahead === 0 && !R.myFin) { m.emissive.setRGB(0.05, 0.55 + 0.35 * Math.sin(t * 5), 0.12); }
    else m.emissive.setRGB(0, 0, 0);
  });
}
// ---- the countdown (big numbers in the middle, real beeps)
let cntEl = null;
function countShow(c) {
  if (c == null) { if (cntEl) cntEl.className = ''; return; }
  if (!cntEl) { cntEl = document.createElement('div'); cntEl.id = 'm2Count'; document.body.appendChild(cntEl); }
  cntEl.textContent = c > 0 ? String(c) : 'GO!';
  cntEl.className = ''; void cntEl.offsetWidth; cntEl.className = 'show' + (c > 0 ? '' : ' go');
  if (c > 0) SND('act/sd_beep', { gain: 0.8 }); else { SND('act/sd_beep_long', { gain: 0.9 }); if (X.SND && X.SND.sting) X.SND.sting('spotted'); }
  if (c === 0) setTimeout(() => { if (cntEl && cntEl.textContent === 'GO!') cntEl.className = ''; }, 1100);
}

// ================================================================ KING OF THE HILL
const K0 = () => ({ zone: null, tgt: null, pts: null, wi: 0, path: null, pi: 0, holdT: 0, sc: {}, king: -1, tl: KOTH_TIME, scT: 0, zT: 0, nT: 0, vis: null, lastKing: -1, warned: false, ring: 0 });
const K = K0();
function hostKoth(dt, P) {
  const W = X.world;
  if (!K.pts) {
    const RS = ZA().MP && ZA().MP._opt && ZA().MP._opt.randomSpot; if (!RS) return;
    const s = NET.settings() || {}, ps = livingPos(P), cx = ps.reduce((a, p) => a + p.x, 0) / ps.length, cz = ps.reduce((a, p) => a + p.z, 0) / ps.length;
    const pts = []; for (let i = 0; i < 16 && pts.length < 6; i++) { const sp = RS(((s.seed || 1) * 13 + 5) | 0, i); if (sp && Math.hypot(sp.x - cx, sp.z - cz) < 120) pts.push([sp.x, sp.z]); }
    if (pts.length < 2) { const a = livingPos(P)[0]; pts.length = 0; pts.push([a.x + 12, a.z], [a.x - 12, a.z + 12]); }
    pts.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cz) - Math.hypot(b[0] - cx, b[1] - cz));
    K.pts = pts; K.wi = 0; K.zone = { x: pts[0][0], z: pts[0][1], st: 'hold' }; K.holdT = 25; hostSt();
  }
  const Zn = K.zone; K.tl = Math.ceil(KOTH_TIME - S.t);
  // the zone: settles for a while, then drifts to the next spot along a walkable path
  if (Zn.st === 'hold') { K.holdT -= dt; if (K.holdT <= 0) { K.wi = (K.wi + 1) % K.pts.length; const T = K.pts[K.wi]; let path = null; try { const fp = findPath; path = fp ? fp(Zn.x, Zn.z, T[0], T[1], 40000) : null; } catch { } K.path = path && path.length ? path : [T]; K.pi = 0; Zn.st = 'move'; const t = 'THE ZONE IS MOVING', sub = 'Follow it!'; send({ a: 'msg', t, sub }); if (X.bigText) X.bigText(t, sub, 2.4); hostSt(); } }
  else { const T = K.path[K.pi], tx = T[0] ?? T.x, tz = T[1] ?? T.z, dx = tx - Zn.x, dz = tz - Zn.z, d = Math.hypot(dx, dz), sp = 1.7 * dt; if (d <= sp) { Zn.x = tx; Zn.z = tz; K.pi++; if (K.pi >= K.path.length) { Zn.st = 'hold'; K.holdT = rnd(22, 32); hostSt(); } } else { Zn.x += dx / d * sp; Zn.z += dz / d * sp; } }
  // who's in it: alone scores, two or more is contested
  if ((K.scT -= dt) <= 0) {
    K.scT = 1;
    const ins = [];
    const P0 = meP(); if (P0 && P0.alive && X.G.state === 'play' && Math.hypot(P0.s.pos.x - Zn.x, P0.s.pos.z - Zn.z) < KOTH_R) ins.push(NET.localId);
    for (const p of NET.players()) if (!p.me && p.unit && p.unit.alive && !p.unit.gone && p.pos && Math.hypot(p.pos.x - Zn.x, p.pos.z - Zn.z) < KOTH_R) ins.push(p.id);
    K.king = ins.length === 1 ? ins[0] : ins.length > 1 ? -2 : -1;
    if (ins.length === 1) { K.sc[ins[0]] = (K.sc[ins[0]] || 0) + 1; }
    if (K.king !== K.lastKing) { K.lastKing = K.king; hostSt(); }
    const top = Object.entries(K.sc).sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] >= KOTH_WIN) endKoth(); else if (S.t >= KOTH_TIME) endKoth();
    if (!K.warned && S.t >= KOTH_TIME - 60) { K.warned = true; const t = 'ONE MINUTE LEFT', sub = top ? `${nm(+top[0])} leads with ${top[1]}` : 'Nobody has scored yet'; send({ a: 'msg', t, sub }); if (X.bigText) X.bigText(t, sub, 3); }
  }
  // the zone hums: the dead in earshot drift towards it, and a few more crawl out round its edge now and then
  if ((K.nT -= dt) <= 0) { K.nT = 8; C.noises.push({ x: Zn.x, z: Zn.z, t: C.t, loud: 42 }); }
  if ((K.zT -= dt) <= 0) { K.zT = 22; kothZombies(P); }
}
function kothZombies(P) {
  const cap = C.mobile ? 8 : 14, have = Z.list.filter(u => u.active && u.alive && u.m2K === S.key).length; if (have >= cap) return;
  const W = X.world, pl = livingPos(P); let made = 0;
  for (let k = 0; k < 20 && made < (C.mobile ? 2 : 4) && have + made < cap; k++) {
    const a = Math.random() * 6.283, r = rnd(16, 26), x = K.zone.x + Math.cos(a) * r, z = K.zone.z + Math.sin(a) * r;
    if (!W.walkable(x, z) || (W.houseAt && W.houseAt(x, z, 0)) || pl.some(q => Math.hypot(q.x - x, q.z - z) < 12)) continue;
    let u = Z.pool.find(q => !q.active && !q.dale); if (!u && X.makeZombie && Z.pool.length < (C.mobile ? 60 : 120)) u = X.makeZombie(); if (!u) return;
    wake(u, x, z, { yaw: Math.atan2(K.zone.x - x, K.zone.z - z), state: 'investigate', runner: Math.random() < 0.25, hp: rnd(70, 100) });
    u.z.goal = V(K.zone.x + rnd(-3, 3), 0, K.zone.z + rnd(-3, 3)); u.z.t = 30; u.m2K = S.key; made++;
  }
}
function endKoth() {
  const list = NET.players(), rows = list.map(p => ({ id: p.id, name: p.name, s: K.sc[p.id] || 0 })).sort((a, b) => b.s - a.s);
  const win = rows.length && rows[0].s > 0 ? rows[0].id : null;
  finish({ mode: 'koth', title: win != null ? `${nm(win).toUpperCase()} IS KING` : 'NOBODY HELD THE HILL', win, sub: win != null ? `${rows[0].s} points after ${clock(S.t)}` : 'Not one point scored',
    rows: rows.map((r, i) => ({ id: r.id, name: r.name, place: i + 1, a: `${r.s} point${r.s === 1 ? '' : 's'}` })) });
}
function kothLocal(dt, G, P) {
  if (!K.zone) return;
  if (!NET.isHost() && K.tgt) { const k = 1 - Math.exp(-4 * dt); K.zone.x += (K.tgt.x - K.zone.x) * k; K.zone.z += (K.tgt.z - K.zone.z) * k; }
  zoneVis(dt);
  // a tick when you score, a buzz when it's contested
  const me = NET.localId, mine = K.sc[me] || 0;
  if (K.myLast != null && mine > K.myLast) SND('act/sd_beep', { gain: 0.25, rate: 1.7 });
  K.myLast = mine;
  if (K.king !== K.kSeen) { if (K.king === me) { X.toast && X.toast('You hold the zone — keep them out!', 'good'); } else if (K.king === -2 && K.kSeen === me) X.toast && X.toast('Contested — clear them out of the zone', 'bad'); K.kSeen = K.king; }
}
let ZV = null;
function zoneVis(dt) {
  const W = X.world;
  if (!ZV) {
    const tex = (draw, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const wallT = tex((g, w, h) => { const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, 'rgba(255,255,255,.75)'); gr.addColorStop(0.25, 'rgba(255,255,255,.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 24; i++) { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(i * w / 24, 0, w / 48, h); } }, 256, 64);
    wallT.wrapS = THREE.RepeatWrapping; wallT.repeat.set(4, 1);
    const ringT = tex((g, w, h) => { g.fillStyle = 'rgba(255,255,255,1)'; for (let i = 0; i < 32; i++) if (i % 2 === 0) g.fillRect(i * w / 32, 0, w / 32, h); }, 256, 8);
    ringT.wrapS = THREE.RepeatWrapping;
    const beamT = tex((g, w, h) => { const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, 16, 128);
    const mat = (map, op) => new THREE.MeshBasicMaterial({ map, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, color: 0xf0c860, fog: false });
    const g = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(KOTH_R, KOTH_R, 2.6, 48, 1, true), mat(wallT, 0.55)); wall.position.y = 1.3; g.add(wall);
    const ringG = new THREE.RingGeometry(KOTH_R - 0.35, KOTH_R, 64, 1); ringG.rotateX(-Math.PI / 2);
    { const uv = ringG.attributes.uv, pos = ringG.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, (Math.atan2(pos.getZ(i), pos.getX(i)) / (Math.PI * 2) + 0.5) * 6, 0.5); }
    const ring = new THREE.Mesh(ringG, mat(ringT, 0.9)); ring.position.y = 0.06; g.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(KOTH_R - 0.35, 48).rotateX(-Math.PI / 2), mat(beamT, 0.12)); disc.position.y = 0.05; g.add(disc);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.55, 70, 12, 1, true), mat(beamT, 0.3)); beam.position.y = 35; g.add(beam);
    // a crown turning slowly over the middle
    const crT = tex((c, w, h) => { c.fillStyle = '#f0c860'; c.strokeStyle = '#6b4a10'; c.lineWidth = 4; c.beginPath(); c.moveTo(10, 100); c.lineTo(4, 30); c.lineTo(36, 62); c.lineTo(64, 14); c.lineTo(92, 62); c.lineTo(124, 30); c.lineTo(118, 100); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#c8261c'; for (const x of [34, 64, 94]) { c.beginPath(); c.arc(x, 82, 7, 0, 6.3); c.fill(); } }, 128, 112);
    const crown = new THREE.Sprite(new THREE.SpriteMaterial({ map: crT, transparent: true, depthWrite: false, fog: false })); crown.scale.set(1.5, 1.3, 1); crown.position.y = 4.2; g.add(crown);
    g.traverse(o => { o.renderOrder = 3; });
    X.scene.add(g);
    ZV = { g, wall, ring, disc, beam, crown, mats: [wall.material, ring.material, disc.material, beam.material] };
  }
  const Zn = K.zone, me = NET.localId; ZV.g.visible = !S.ended;
  ZV.g.position.set(Zn.x, W.groundY ? W.groundY(Zn.x, Zn.z, 0) : 0, Zn.z);
  const col = K.king === me ? 0x5cff7a : K.king === -2 ? 0xff9a30 : K.king >= 0 ? 0xff4a3a : 0xf0c860;
  for (const m of ZV.mats) m.color.setHex(col);
  ZV.crown.material.color.setHex(K.king >= 0 && K.king !== me ? 0xff8070 : 0xffffff);
  const t = performance.now() / 1000;
  ZV.wall.material.map.offset.x = (t * 0.05) % 1; ZV.ring.material.map.offset.x = (-t * 0.12) % 1;
  ZV.crown.position.y = 4.2 + Math.sin(t * 1.6) * 0.25;
  { const P = meP(), d = P ? Math.hypot(P.s.pos.x - Zn.x, P.s.pos.z - Zn.z) : 99; ZV.beam.material.opacity = 0.3 * clamp((d - 4) / 18, 0.08, 1); }
  ZV.wall.material.opacity = Zn.st === 'move' ? 0.38 + 0.2 * Math.sin(t * 6) : 0.55;
}
function kothDrop() { if (ZV) { ZV.g.removeFromParent(); ZV = null; } }

// ---------------------------------------------------------------- the HUD (under the clock, like mpmodes.js's card)
let H = null, mark = null, hudT = 0, resetBtn = null;
function hud(on) {
  if (!on) { if (H) H.style.display = 'none'; if (mark) mark.style.display = 'none'; if (resetBtn) resetBtn.style.display = 'none'; return; }
  if (!H) {
    H = document.createElement('div'); H.id = 'm2Hud';
    H.innerHTML = `<small class="m2Mode"></small><div class="m2Row"><i class="m2Arrow">${'<svg viewBox="0 0 24 24"><path d="M12 2 L20 20 L12 15.5 L4 20 Z" fill="currentColor"/></svg>'}</i><b class="m2Big"></b></div><span class="m2Sub"></span><em class="m2Me"></em><div class="m2List"></div>`;
    document.body.appendChild(H);
    mark = document.createElement('div'); mark.id = 'm2Mark'; mark.innerHTML = `<svg viewBox="0 0 24 24"><path d="M12 22 L3 9 A9 9 0 1 1 21 9 Z" fill="currentColor" stroke="#0b0b0b" stroke-width="1.2"/></svg><b></b><span></span>`; document.body.appendChild(mark);
    resetBtn = document.createElement('button'); resetBtn.id = 'm2Reset'; resetBtn.innerHTML = `${SV(IC.reset)}<em>RESET</em>`; resetBtn.setAttribute('aria-label', 'Put your car back on the track'); resetBtn.style.display = 'none';
    resetBtn.addEventListener('pointerdown', e => e.stopPropagation()); resetBtn.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
    resetBtn.addEventListener('click', e => { e.stopPropagation(); resetCar(); });
    document.body.appendChild(resetBtn);
  }
  H.style.display = ''; H.classList.toggle('touch', !!X.touch);
}
function hudTick(dt) {
  if (!H || !S.on) return;
  markTick();
  if (resetBtn) resetBtn.style.display = X.touch && S.id === 'vrace' && R.cps && !S.ended && !R.myFin && X.G.state === 'play' ? '' : 'none';
  if ((hudT -= dt) > 0) return; hudT = 0.15;
  const me = NET.localId, I = MM.info(S.id);
  let big = '', sub = '', meT = '', cls = '', list = '', arrow = false;
  if (!S.ready) { big = I.name; sub = 'Getting ready…'; }
  else if (S.id === 'vrace') {
    if (!R.cps) { big = 'THE TRACK'; sub = R.failed ? 'No room for a track here' : 'Laying out the course…'; }
    else {
      const n = R.cps.length, left = R.goAt ? (R.goAt - performance.now()) / 1000 : 99;
      const order = raceOrder(), pos = order.indexOf(me) + 1;
      if (left > 0) { big = left > 3.2 ? 'GET IN YOUR CAR' : `${Math.ceil(left)}`; sub = `Race starts in ${Math.ceil(left)} s · ${LAPS} laps · ${n} gates`; }
      else if (R.myFin) { const f = R.fin.findIndex(q => q[0] === me); big = f >= 0 ? `${ordinal(f + 1).toUpperCase()} PLACE` : 'FINISHED'; sub = f >= 0 ? clockT(R.fin[f][1]) : 'Waiting for the others'; cls = 'good'; }
      else { const lap = R.passed === 0 ? 1 : Math.min(LAPS, Math.floor((R.passed - 1) / n) + 1); big = `${pos ? ordinal(pos).toUpperCase() : '—'} / ${order.length}`; sub = `LAP ${lap}/${LAPS} · GATE ${(R.passed % n) + 1}/${n}`; arrow = true; }
      meT = R.goAt && left <= 0 ? `${clockT((performance.now() - R.goAt) / 1000)}${X.touch ? '' : ' · R: reset car'}` : (X.touch ? '' : 'W / S drive · A / D steer · R reset car');
      list = order.slice(0, 5).map((id, i) => { const f = R.fin.findIndex(q => q[0] === id), pr = progOf(id), lap = f >= 0 ? 'FIN' : `L${clamp(Math.floor((Math.max(1, pr) - 1) / n) + 1, 1, LAPS)}`; return `<p class="${id === me ? 'me' : ''}"><i>${i + 1}</i><span>${esc(nm(id))}</span><s>${lap}</s></p>`; }).join('');
    }
  } else {
    const sc = K.sc[me] || 0, top = Object.entries(K.sc).sort((a, b) => b[1] - a[1])[0];
    if (!K.zone) { big = 'THE HILL'; sub = 'Finding the zone…'; }
    else {
      big = `${sc} / ${KOTH_WIN}`;
      sub = K.king === me ? 'YOU HOLD THE ZONE' : K.king === -2 ? 'CONTESTED' : K.king >= 0 ? `${nm(K.king)} holds it` : (K.zone.st === 'move' ? 'The zone is moving' : 'Nobody holds it — take it!');
      cls = K.king === me ? 'good' : K.king === -2 ? 'warn' : K.king >= 0 ? 'bad' : '';
      arrow = true;
    }
    meT = `${top ? (+top[0] === me ? 'YOU LEAD' : `${nm(+top[0])} leads ${top[1]}`) : 'Stand in the zone alone'} · ${clock(K.tl ?? Math.max(0, KOTH_TIME - S.t))}`;
    list = Object.entries(K.sc).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id, v], i) => `<p class="${+id === me ? 'me' : ''}"><i>${i + 1}</i><span>${esc(nm(+id))}</span><s>${v}</s></p>`).join('');
  }
  if (S.ended) { sub = 'GAME OVER'; arrow = false; }
  H.querySelector('.m2Mode').textContent = I.name; H.querySelector('.m2Big').textContent = big; H.querySelector('.m2Sub').textContent = sub; H.querySelector('.m2Me').textContent = meT;
  const L = H.querySelector('.m2List'); if (L.innerHTML !== list) L.innerHTML = list;
  H.className = (X.touch ? 'touch ' : '') + cls;
  { let top = X.touch ? 50 : 128; for (const id of X.touch ? ['zCount', 'rvDown'] : ['zCount', 'netPill', 'rvDown']) { const e = document.getElementById(id); if (!e) continue; const r = e.getBoundingClientRect(); if (r.height > 0 && r.width > 0 && r.top < innerHeight * 0.4 && r.right > innerWidth * 0.3 && r.left < innerWidth * 0.7) top = Math.max(top, r.bottom + 6); } const tp = top + 'px'; if (H.style.top !== tp) H.style.top = tp;
    const bg = document.getElementById('big'), bo = bg ? parseFloat(getComputedStyle(bg).opacity) || 0 : 0; H.style.opacity = bo > 0.05 ? '0' : ''; }
  const ar = H.querySelector('.m2Arrow'), T = target(); ar.style.display = arrow && T ? '' : 'none';
  if (arrow && T) { const P = meP(), p = myPos() || P.s.pos, f = V(); X.camera.getWorldDirection(f); const a = Math.atan2(T.x - p.x, T.z - p.z) - Math.atan2(f.x, f.z); ar.style.transform = `rotate(${(-a * 180 / Math.PI).toFixed(1)}deg)`; }
}
function raceOrder() {
  const ids = NET.players().map(p => p.id), fin = R.fin.map(f => f[0]);
  return [...fin.filter(id => ids.includes(id)), ...ids.filter(id => !fin.includes(id)).sort((a, b) => progOf(b) - progOf(a))];
}
function target() {
  if (!S.ready || S.ended) return null;
  if (S.id === 'vrace') { if (!R.cps || R.myFin) return null; const n = R.cps.length, cp = R.cps[R.passed % n]; return { x: cp[0], z: cp[1], y: 5.6, label: R.passed % n === 0 ? (R.passed ? 'LAP' : 'START') : `GATE ${R.passed % n}`, col: '#5cff7a' }; }
  if (K.zone) return { x: K.zone.x, z: K.zone.z, y: 5.2, label: 'ZONE', col: K.king === NET.localId ? '#5cff7a' : K.king === -2 ? '#ffa040' : K.king >= 0 ? '#ff5a48' : '#f0c860', near: KOTH_R };
  return null;
}
const pv = V();
function markTick() {
  const T = target(), P = meP();
  if (!T || !P || !['play', 'dead'].includes(X.G.state)) { mark.style.display = 'none'; return; }
  const p = myPos() || P.s.pos, d = Math.hypot(T.x - p.x, T.z - p.z);
  if (T.near && d < T.near) { mark.style.display = 'none'; return; }
  pv.set(T.x, (X.world.groundY ? X.world.groundY(T.x, T.z, 0) : 0) + T.y, T.z).project(X.camera);
  let x = (pv.x * 0.5 + 0.5) * innerWidth, y = (-pv.y * 0.5 + 0.5) * innerHeight; const behind = pv.z > 1;
  if (behind) { x = innerWidth - x; y = innerHeight - 40; }
  x = clamp(x, 40, innerWidth - 40); y = clamp(y, 70, innerHeight - 60);
  mark.style.display = ''; mark.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -100%)`; mark.style.color = T.col;
  mark.querySelector('b').textContent = T.label; mark.querySelector('span').textContent = `${Math.round(d)} m`;
}

// ================================================================ INFECTION: the infected wear the dead's skin; a bite turns you
let infOn = false, infBoost = false;
function infectTick(dt, on) {
  const M = MODESM(), P = meP();
  if (!on || !M || !M.on || !ZA().MODES || !MM.dressBody) { if (infOn) infOff(); return; }
  infOn = true;
  const me = NET.localId, PL = NET._dbg && NET._dbg.PL;
  if (PL) for (const [id, p] of PL) { const Rr = p.R; if (!Rr) continue; const z = M.inf.has(id) && !M.ended, k = z ? 'stalker' : null; if (Rr.s.nmK !== k) MM.dressBody(Rr.s, k); Rr.u.zIgnore = z; }
  if (P) {
    const z = M.inf.has(me) && !M.ended, k = z ? 'stalker' : null;
    if (P.s.nmK !== k) MM.dressBody(P.s, k);
    if (z) { P.s.vr = P.s.kind.vr * 1.12; P.s.vw = P.s.kind.vw * 1.05; infBoost = true; } else if (infBoost) { infBoost = false; P.s.vr = P.s.kind.vr; P.s.vw = P.s.kind.vw; }
  }
}
function infOff() {
  infOn = false;
  const P = meP(); if (P && P.s.nmK && MM.modeNow() !== 'nightmare') MM.dressBody(P.s, null);
  if (P && infBoost) { P.s.vr = P.s.kind.vr; P.s.vw = P.s.kind.vw; } infBoost = false;
  const PL = NET._dbg && NET._dbg.PL; if (PL && MM.modeNow() !== 'nightmare') for (const p of PL.values()) if (p.R && p.R.s.nmK) { MM.dressBody(p.R.s, null); p.R.u.zIgnore = false; }
}
function bitten(by) {
  const M = MODESM(), me = NET.localId, P = meP(); if (!M || M.inf.has(me)) return;
  M.selfInf = true;
  try { NET.event('mm', { a: 'inf', by }); } catch { }
  if (MM.gotInf) MM.gotInf(me, by); else { M.inf.add(me); M.order.push(me); }
  if (P) { C.hpCapBase = 130; P.maxHp = 130; P.hp = 130; try { if (P.s.acts && P.s.acts.Hit_Knockback) P.s.play('Hit_Knockback', { fade: 0.1, rate: 1.2 }); } catch { } }
  if (X.bigText) X.bigText('YOU WERE BITTEN', `${nm(by)} got you — now you're one of them. Bite the survivors!`, 4);
  if (X.SND && X.SND.sting) X.SND.sting('grab');
  try { X.SND.zombie && X.SND.zombie('attack', P ? P.s.pos : null); } catch { }
}

// ================================================================ LAST ONE STANDING: the dead are the threat
const LO = { key: '', t: 0, hT: 30 };
function lastoneTick(dt) {
  const M = MODESM(); if (!M || !M.on || !M.ready || M.ended || !NET.isHost()) return;
  if (LO.key !== M.key) { LO.key = M.key; LO.hT = 25; }
  if ((LO.hT -= dt) > 0) return; LO.hT = rnd(34, 46);
  const P = meP(), alive = []; if (P && P.alive) alive.push(P); for (const u of NET.proxies()) if (u.alive && !u.gone) alive.push(u);
  if (!alive.length || !ZA().MODES.hordeAt) return;
  const T = alive[(Math.random() * alive.length) | 0], a = Math.random() * 6.283;
  ZA().MODES.hordeAt(T.s.pos.x + Math.cos(a) * 18, T.s.pos.z + Math.sin(a) * 18, P);
  const t = 'A HORDE IS COMING', sub = 'They heard the shooting — the dead come first'; send({ a: 'msg', t, sub }); if (X.bigText) X.bigText(t, sub, 2.6);
}

// ================================================================ EXTRAS (every online game)
function extras(dt, inGame) {
  tradeTick(dt, inGame);
  fcTick(dt, inGame);
  podTick(dt);
}
// ---- hold Tab: the scoreboard (a quick tap: the bag, as always)
const TAB = { t0: 0, timer: 0, held: false, pass: false };
function keysInit() {
  addEventListener('keydown', e => {
    if (!X || !e.isTrusted || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    const G = X.G, online = NET.isOnline() && NET.inGame() && G && ['play', 'dead'].includes(G.state);
    if (!online || (CHAT && CHAT.isTyping && CHAT.isTyping())) return;
    // the trade window has the keyboard while it's open
    if (TR.st === 'open' && e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); tradeCancel(); return; }
    if (e.code === 'Tab') {
      if (document.querySelector('#tmGive.show, #tmWheel.show') || TR.st === 'open') return;
      e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return;
      TAB.t0 = performance.now(); TAB.held = false; clearTimeout(TAB.timer);
      TAB.timer = setTimeout(() => { const sb = ZA().MP && ZA().MP.showBoard; if (sb) { sb(true); TAB.held = true; } }, 220);
      return;
    }
    if (e.code === 'KeyR' && S.on && S.id === 'vrace' && DRV() && DRV().active() && DRV().current() === myCar() && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); resetCar(); return; }
    if (e.code === 'KeyF' && G.state === 'dead' && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); fcToggle(); return; }
  }, true);
  addEventListener('keyup', e => {
    if (!X || !e.isTrusted || e.code !== 'Tab' || !TAB.t0) return;
    TAB.t0 = 0; clearTimeout(TAB.timer);
    const sb = ZA().MP && ZA().MP.showBoard;
    if (TAB.held) { TAB.held = false; if (sb) sb(false); e.preventDefault(); return; }
    // a quick tap: the bag, as before
    if (X.G.state === 'play') { const ev = new KeyboardEvent('keydown', { code: 'Tab', key: 'Tab', bubbles: true, cancelable: true }); dispatchEvent(ev); }
  }, true);
  addEventListener('blur', () => { if (TAB.held) { const sb = ZA().MP && ZA().MP.showBoard; if (sb) sb(false); } TAB.t0 = 0; TAB.held = false; clearTimeout(TAB.timer); });
}

// ---- FREE CAM while you're down (mp.js specCam calls freeCam first)
const FC = { on: false, pos: V(), pad: { x: 0, y: 0, id: null }, up: 0, el: null, base: null };
function fcToggle() {
  if (X.G.state !== 'dead' || !NET.isOnline()) return;
  FC.on = !FC.on;
  if (FC.on) { FC.pos.copy(X.camera.position); FC.base = meP() ? meP().s.pos.clone() : FC.pos.clone(); }
  if (X.toast) X.toast(FC.on ? (X.touch ? 'Free cam — the pad flies, drag to look' : 'Free cam — WASD fly, Space / C up and down, drag to look, F to stop') : 'Free cam off', 'grey');
  fcUI();
}
export function freeCam(camera, camPos, dt) {
  if (!FC.on) return false;
  const G = X.G, K = X.keys || new Set();
  const yaw = G.camYaw || 0, pt = clamp(G.camPitch || -0.2, -1.3, 1.2);
  const f = V(Math.sin(yaw) * Math.cos(pt), Math.sin(pt), Math.cos(yaw) * Math.cos(pt)), r = V(-Math.cos(yaw), 0, Math.sin(yaw));
  let mf = (K.has('KeyW') ? 1 : 0) - (K.has('KeyS') ? 1 : 0) - FC.pad.y, mr = (K.has('KeyD') ? 1 : 0) - (K.has('KeyA') ? 1 : 0) + FC.pad.x, mu = (K.has('Space') ? 1 : 0) - (K.has('KeyC') ? 1 : 0) + FC.up;
  const sp = (K.has('ShiftLeft') || K.has('ShiftRight') ? 18 : 8) * dt;
  FC.pos.addScaledVector(f, mf * sp).addScaledVector(r, mr * sp); FC.pos.y += mu * sp;
  // stay round the action: within 70 m of where you went down, above the ground, under 45 m
  const b = FC.base || FC.pos, dx = FC.pos.x - b.x, dz = FC.pos.z - b.z, d = Math.hypot(dx, dz); if (d > 70) { FC.pos.x = b.x + dx / d * 70; FC.pos.z = b.z + dz / d * 70; }
  const gy = X.world.groundY ? X.world.groundY(FC.pos.x, FC.pos.z, FC.pos.y) : 0; FC.pos.y = clamp(FC.pos.y, gy + 0.6, 45);
  camera.position.copy(FC.pos); camera.lookAt(FC.pos.x + f.x, FC.pos.y + f.y, FC.pos.z + f.z);
  if (camPos) camPos.copy(camera.position);
  return true;
}
function fcUI() {
  if (!FC.el) {
    const el = FC.el = document.createElement('div'); el.id = 'm2Fc';
    el.innerHTML = `<button class="fcT" data-f="t">${SV(IC.cam)}<span>FREE CAM</span><kbd>F</kbd></button><button class="fcU" data-f="u" aria-label="Fly up">${SV(IC.up)}</button><button class="fcU" data-f="d" aria-label="Fly down">${SV(IC.down)}</button>`;
    document.body.appendChild(el);
    el.addEventListener('pointerdown', e => e.stopPropagation()); el.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
    el.querySelector('.fcT').addEventListener('click', e => { e.stopPropagation(); fcToggle(); });
    for (const b of el.querySelectorAll('.fcU')) { const v = b.dataset.f === 'u' ? 1 : -1; b.addEventListener('pointerdown', e => { e.stopPropagation(); FC.up = v; b.classList.add('dn'); }); for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, () => { if (FC.up === v) FC.up = 0; b.classList.remove('dn'); }); }
    const pad = FC.pad.el = document.createElement('div'); pad.id = 'm2FcPad'; pad.innerHTML = '<i></i>'; document.body.appendChild(pad); const knob = pad.querySelector('i');
    pad.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
    const mv = e => { const r = pad.getBoundingClientRect(), R0 = r.width / 2, x = (e.clientX - r.left - R0) / R0, y = (e.clientY - r.top - R0) / R0, m = Math.min(1, Math.hypot(x, y)) / Math.max(1e-6, Math.hypot(x, y)); FC.pad.x = x * m; FC.pad.y = y * m; knob.style.transform = `translate(${(FC.pad.x * R0 * 0.6).toFixed(0)}px, ${(FC.pad.y * R0 * 0.6).toFixed(0)}px)`; };
    pad.addEventListener('pointerdown', e => { e.stopPropagation(); FC.pad.id = e.pointerId; try { pad.setPointerCapture(e.pointerId); } catch { } mv(e); });
    pad.addEventListener('pointermove', e => { if (FC.pad.id === e.pointerId) mv(e); });
    for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, e => { if (FC.pad.id !== e.pointerId) return; FC.pad.id = null; FC.pad.x = FC.pad.y = 0; knob.style.transform = ''; });
  }
  FC.el.classList.toggle('on', FC.on); FC.el.classList.toggle('touch', !!X.touch);
  FC.pad.el.classList.toggle('show', FC.on && !!X.touch && FC.el.classList.contains('show'));
}
let fcPlT = 0;
function fcTick(dt, inGame) {
  const dead = inGame && X.G.state === 'dead';
  if (!dead) { if (FC.on) { FC.on = false; FC.pad.x = FC.pad.y = 0; FC.up = 0; } if (FC.el) { FC.el.classList.remove('show'); FC.pad.el.classList.remove('show'); } return; }
  if (!FC.el) fcUI(); FC.el.classList.add('show'); fcUI();
  if ((fcPlT -= dt) <= 0) {   // above the spectate bar (mp.js) when it's up, else low in the middle
    fcPlT = 0.4; const sp = document.querySelector('#tmSpec.show'), rv = document.getElementById('rvDown');
    let b = X.touch ? 14 : 24; if (sp) { const r = sp.getBoundingClientRect(); if (r.height) b = Math.max(b, innerHeight - r.top + 8); }
    FC.el.style.bottom = `calc(${b}px + env(safe-area-inset-bottom))`;
    if (rv) { const r = rv.getBoundingClientRect(), me = FC.el.getBoundingClientRect(); if (r.height && me.top < r.bottom && me.bottom > r.top && me.left < r.right && me.right > r.left) FC.el.style.bottom = `${Math.max(b, innerHeight - r.top + 8)}px`; }
  }
}

// ---- TRADE: an offer / accept window between two friends
const TR = { st: '', with: null, mine: {}, their: {}, okMine: false, okTheirs: null, el: null, req: null, reqEl: null, t: 0, done: false };
const TRADE_CATS = ['food', 'drink', 'med', 'ammo', 'throw', 'tool', 'quest'];
const cleanOffer = o => { const r = {}; if (o && typeof o === 'object') for (const k in o) if (ITEMS[k] && TRADE_CATS.includes(ITEMS[k].cat)) r[k] = clamp(o[k] | 0, 0, 999); for (const k in r) if (!r[k]) delete r[k]; return r; };
const offerKey = o => Object.keys(o).sort().map(k => `${k}:${o[k]}`).join(',');
const iconOf = id => icon(ITEM_ICON[id] || 'box');
function nearFriend(id, R0 = 3.6) { const P = meP(); const u = NET.proxies().find(q => q.netId === id); return u && P && u.alive && !u.gone && Math.hypot(u.s.pos.x - P.s.pos.x, u.s.pos.z - P.s.pos.z) <= R0 ? u : null; }
function giveTargetId() {   // the friend the give panel (mp.js) is open for: the nearest one in reach
  const P = meP(); let best = null, bd = 3.8; if (!P) return null;
  for (const u of NET.proxies()) { if (!u.alive || u.gone) continue; const d = Math.hypot(u.s.pos.x - P.s.pos.x, u.s.pos.z - P.s.pos.z); if (d < bd) { bd = d; best = u; } }
  return best ? best.netId : null;
}
function tradeTick(dt, inGame) {
  // the TRADE button in mp.js's give panel
  const gp = document.querySelector('#tmGive.show .hd');
  if (gp && !gp.querySelector('.m2tb') && !NET.optOf('pvp')) {
    const b = document.createElement('button'); b.className = 'm2tb'; b.innerHTML = `${SV(IC.swap)}<span>TRADE</span>`; b.setAttribute('aria-label', 'Trade items with this friend');
    b.addEventListener('click', e => { e.stopPropagation(); const id = giveTargetId(); if (id == null) return; const x = document.querySelector('#tmGive .x'); if (x) x.click(); tradeAsk(id); });
    const x = gp.querySelector('.x'); gp.insertBefore(b, x || null);
  }
  if (!inGame) { if (TR.st) tradeClose(false); if (TR.req) reqHide(); return; }
  if (TR.req && (TR.req.t -= dt) <= 0) { send({ a: 'tn' }, TR.req.id); reqHide(); }
  if (TR.st === 'ask' && (TR.t -= dt) <= 0) { tradeClose(false); X.toast && X.toast('No answer — trade cancelled', 'grey'); }
  if (TR.st && (TR.st === 'open' || TR.st === 'ask')) {
    const P = meP();
    if (!P || !P.alive || X.G.state !== 'play' || !nearFriend(TR.with, 4.2)) { const w = TR.with; send({ a: 'tx' }, w); tradeClose(false); X.toast && X.toast('Too far apart — trade cancelled', 'grey'); }
  }
}
export function tradeAsk(id) {
  if (TR.st) return false;
  if (NET.optOf('pvp')) { X.toast && X.toast('No trading with enemies', 'grey'); return false; }
  if (!nearFriend(id)) { X.toast && X.toast('Get closer to trade', 'grey'); return false; }
  TR.st = 'ask'; TR.with = id; TR.t = 20; TR.mine = {}; TR.their = {}; TR.okMine = false; TR.okTheirs = null;
  send({ a: 'tq' }, id); tradeRender(); X.toast && X.toast(`Asking ${nm(id)} to trade…`, 'grey');
  return true;
}
function tradeIn(from) {
  if (TR.st || TR.req || NET.optOf('pvp')) { send({ a: 'tn' }, from); return; }
  TR.req = { id: from, t: 18 };
  if (!TR.reqEl) {
    TR.reqEl = document.createElement('div'); TR.reqEl.id = 'm2TrReq'; document.body.appendChild(TR.reqEl);
    TR.reqEl.addEventListener('pointerdown', e => e.stopPropagation());
    TR.reqEl.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('button'); if (!b || !TR.req) return; const id = TR.req.id; reqHide(); if (b.dataset.r === 'y') { if (!nearFriend(id, 4.2)) { X.toast && X.toast('Too far away to trade', 'grey'); send({ a: 'tn' }, id); return; } send({ a: 'ta' }, id); tradeStart(id); } else send({ a: 'tn' }, id); });
  }
  TR.reqEl.innerHTML = `<div class="hd">${SV(IC.swap)}<b>${esc(nm(from))} wants to trade</b></div><div class="bt"><button data-r="n">NO</button><button class="go" data-r="y">TRADE</button></div>`;
  TR.reqEl.classList.add('show');
  try { X.SND.ui && X.SND.ui('open'); } catch { }
}
function reqHide() { TR.req = null; if (TR.reqEl) TR.reqEl.classList.remove('show'); }
function tradeStart(id) {
  TR.st = 'open'; TR.with = id; TR.mine = {}; TR.their = {}; TR.okMine = false; TR.okTheirs = null; TR.done = false;
  if (X.keys) X.keys.clear(); if (X.G.mouse) X.G.mouse.left = X.G.mouse.right = false;
  tradeRender(); try { X.SND.ui && X.SND.ui('open'); } catch { }
}
function tradeCancel() { if (!TR.st) return; send({ a: 'tx' }, TR.with); tradeClose(false); }
function tradeClose() { TR.st = ''; TR.with = null; TR.mine = {}; TR.their = {}; TR.okMine = false; TR.okTheirs = null; if (TR.el) TR.el.classList.remove('show'); }
function tradeSendOffer() { TR.okMine = false; TR.okTheirs = null; send({ a: 'to', o: TR.mine }, TR.with); tradeRender(); }
function tradeAdd(id, n) {
  const have = (X.G.inv && X.G.inv[id]) || 0, cur = TR.mine[id] || 0, v = clamp(cur + n, 0, have);
  if (v === cur) return; if (v) TR.mine[id] = v; else delete TR.mine[id];
  try { X.SND.ui && X.SND.ui('click'); } catch { }
  tradeSendOffer();
}
function tradeAccept() {
  if (!Object.keys(TR.mine).length && !Object.keys(TR.their).length) { X.toast && X.toast('Put something in first', 'grey'); return; }
  TR.okMine = !TR.okMine;
  send({ a: 'tk', h: TR.okMine ? `${offerKey(TR.mine)}|${offerKey(TR.their)}` : null }, TR.with);
  tradeRender(); tradeCheck();
}
// both said yes to the same two offers: each side hands over its own and takes the other's
function tradeCheck() {
  if (!TR.okMine || !TR.okTheirs || TR.done) return;
  if (TR.okTheirs !== `${offerKey(TR.their)}|${offerKey(TR.mine)}`) return;
  TR.done = true;
  const inv = X.G.inv || {}, add = ZA().addItem;
  for (const k in TR.mine) for (let i = 0; i < TR.mine[k]; i++) { if (X.take ? !X.take(k) : !(inv[k] > 0 && (inv[k]--, true))) break; }
  for (const k in TR.their) { if (add) add(k, TR.their[k]); else if (X.giveMe) for (let i = 0; i < TR.their[k]; i++) X.giveMe(k, nm(TR.with)); }
  const got = Object.keys(TR.their).map(k => `${TR.their[k] > 1 ? TR.their[k] + ' × ' : ''}${ITEMS[k].name}`).join(', ') || 'nothing';
  if (X.toast) X.toast(`Trade done with ${nm(TR.with)} — you got ${got}`, 'good');
  if (CHAT && CHAT.system) CHAT.system(`You traded with ${nm(TR.with)}: you got ${got}`);
  try { X.SND.ui && X.SND.ui('buy'); X.reach && X.reach(); } catch { }
  setTimeout(() => tradeClose(), 900); tradeRender();
}
function tradeRender() {
  if (!TR.el) {
    TR.el = document.createElement('div'); TR.el.id = 'm2Trade'; document.body.appendChild(TR.el);
    TR.el.addEventListener('pointerdown', e => e.stopPropagation()); TR.el.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
    TR.el.addEventListener('click', e => {
      e.stopPropagation(); const b = e.target.closest('button'); if (!b) return;
      if (b.classList.contains('x')) tradeCancel(); else if (b.dataset.add) tradeAdd(b.dataset.add, +b.dataset.n || 1); else if (b.dataset.rem) tradeAdd(b.dataset.rem, -(+b.dataset.n || 1)); else if (b.dataset.ok) tradeAccept();
    });
  }
  if (!TR.st) { TR.el.classList.remove('show'); return; }
  const who = esc(nm(TR.with));
  if (TR.st === 'ask') { TR.el.innerHTML = `<div class="hd">${SV(IC.swap)}<h3>Trade<small>WAITING FOR ${who.toUpperCase()}…</small></h3><button class="x" aria-label="Cancel">✕</button></div>`; TR.el.classList.add('show'); return; }
  const inv = X.G.inv || {}, keep = (TR.el.querySelector('.pk') || {}).scrollTop || 0;
  const items = Object.keys(inv).filter(k => inv[k] > 0 && ITEMS[k] && TRADE_CATS.includes(ITEMS[k].cat)).sort((a, b) => TRADE_CATS.indexOf(ITEMS[a].cat) - TRADE_CATS.indexOf(ITEMS[b].cat));
  const stp = k => ITEMS[k].cat === 'ammo' ? Math.min(10, inv[k]) : 1;
  const off = (o, mine) => { const ks = Object.keys(o); return ks.length ? ks.map(k => `<div class="ti">${iconOf(k)}<span>${esc(ITEMS[k] ? ITEMS[k].name : k)}</span><b>×${o[k]}</b>${mine ? `<button data-rem="${k}" data-n="${stp(k)}" aria-label="Take back">−</button>` : ''}</div>`).join('') : `<div class="none">${mine ? 'Tap your things below to offer them' : 'Nothing yet'}</div>`; };
  const pack = items.map(k => { const left = inv[k] - (TR.mine[k] || 0); return `<button class="pi" data-add="${k}" data-n="${stp(k)}" ${left > 0 ? '' : 'disabled'}>${iconOf(k)}<span>${esc(ITEMS[k].name)}</span><small>${left}</small></button>`; }).join('') || '<div class="none">Nothing in your pack to trade</div>';
  const theirOk = !!TR.okTheirs && TR.okTheirs === `${offerKey(TR.their)}|${offerKey(TR.mine)}`;
  TR.el.innerHTML = `<div class="hd">${SV(IC.swap)}<h3>Trade<small>WITH ${who.toUpperCase()} · STAY CLOSE</small></h3><button class="x" aria-label="Cancel">✕</button></div>
  <div class="cols"><div class="col ${TR.okMine ? 'ok' : ''}"><div class="sec">You give ${TR.okMine ? `<em>${SV(IC.check)}READY</em>` : ''}</div>${off(TR.mine, true)}</div>
  <div class="col ${theirOk ? 'ok' : ''}"><div class="sec">${who} gives ${theirOk ? `<em>${SV(IC.check)}READY</em>` : ''}</div>${off(TR.their, false)}</div></div>
  <div class="sec pkh">Your pack</div><div class="pk">${pack}</div>
  <div class="ft">${TR.done ? '<b class="dn">TRADE DONE</b>' : `<span>${TR.okMine ? (theirOk ? 'Swapping…' : `Waiting for ${who}`) : 'Both press ACCEPT to swap'}</span><button class="ok ${TR.okMine ? 'on' : ''}" data-ok="1">${TR.okMine ? 'UNDO' : 'ACCEPT'}</button>`}</div>`;
  if (keep) { const pk = TR.el.querySelector('.pk'); if (pk) pk.scrollTop = keep; }
  TR.el.classList.add('show');
}

// ================================================================ THE PODIUM (the end of every mode)
const POD = { on: false, t: 0, dur: 9, key: '', scene: null, cam: null, figs: [], el: null, conf: null, info: null, lights: null };
export function podium(inf) {
  try {
    if (!inf || !Array.isArray(inf.rows) || !inf.rows.length) return;
    const k = `${inf.mode}|${inf.title}|${NET.settings() && NET.settings().seed}`; if (POD.key === k) return; POD.key = k;
    const R0 = ZA().renderer || (X && X.renderer); if (!R0 || !X.KINDS) return;
    podBuild();
    for (const f of POD.figs) f.s.pivot.removeFromParent(); POD.figs = [];
    const pl = NET.players(), top = inf.rows.filter(r => pl.some(p => p.id === r.id)).slice(0, 3);
    if (!top.length) return;
    const chars = X.characters ? X.characters() : [];
    const SPOT = [[0, 1.12, 0], [-1.75, 0.78, 0.25], [1.75, 0.52, 0.3]], POSE = ['Dance_Simple', null, null];
    top.forEach((r, i) => {
      const p = pl.find(q => q.id === r.id), c = chars.find(q => q.name === p.char) || chars[i % Math.max(1, chars.length)];
      const kind = X.KINDS[(c && c.body) || p.body || 'human'] || X.KINDS.human;
      const s = new Soldier(kind, POD.scene, { clone: true });
      if (c && X.lookPuppet) try { X.lookPuppet(s, c.name, c.body); } catch { }
      const [x, y, z] = SPOT[i]; s.place(x, z, i === 0 ? 0 : -Math.sign(x) * 0.25);
      s.update(1 / 60, {});
      const clip = POSE[i]; if (clip && ensureAct(s, clip)) s.play(clip, { loop: true, fade: 0.2 });   /* 2nd and 3rd: standing tall, arms up (posed on the rig below) */
      POD.figs.push({ s, y, id: r.id, name: r.name, a: r.a, i });
    });
    POD.on = true; POD.t = 0; POD.info = inf;
    podUI(true);
    const won = Array.isArray(inf.win) ? inf.win.includes(NET.localId) : inf.win === NET.localId;
    SND('act/m_applause', { gain: 0.6 }); if (won) SND('act/sd_hurray', { gain: 0.7, delay: 0.5 });
  } catch (e) { console.warn('[mpmodes2] podium', e); POD.on = false; podUI(false); }
}
function ensureAct(s, n) {
  if (s.acts[n]) return true; const c = s.kind.clips && s.kind.clips[n]; if (!c) return false;
  const a = s.mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); s.acts[n] = { a, w: 0, target: 0, t: 0, dur: c.duration, opt: {} }; return true;
}
function podBuild() {
  if (POD.scene) return;
  const sc = new THREE.Scene(), tex = (draw, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  // the night: a burning town on the skyline, smoke, a few stars
  sc.background = tex((g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#05070d'); gr.addColorStop(0.55, '#141626'); gr.addColorStop(0.78, '#4a2414'); gr.addColorStop(1, '#120a08'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.5})`; g.fillRect(Math.random() * w, Math.random() * h * 0.45, 1.2, 1.2); }
    let x = 0; while (x < w) { const bw = 18 + Math.random() * 46, bh = 30 + Math.random() * 120; g.fillStyle = '#07070a'; g.fillRect(x, h * 0.82 - bh, bw, bh + h); for (let yy = h * 0.82 - bh + 6; yy < h * 0.82 - 6; yy += 9) for (let xx = x + 4; xx < x + bw - 5; xx += 8) if (Math.random() < 0.12) { g.fillStyle = Math.random() < 0.5 ? 'rgba(255,170,80,.8)' : 'rgba(255,220,150,.55)'; g.fillRect(xx, yy, 3, 4); } x += bw + 2; }
    for (let i = 0; i < 4; i++) { const cx = Math.random() * w, rg = g.createRadialGradient(cx, h * 0.8, 4, cx, h * 0.8, 120); rg.addColorStop(0, 'rgba(255,120,40,.55)'); rg.addColorStop(1, 'rgba(255,80,20,0)'); g.fillStyle = rg; g.fillRect(cx - 130, h * 0.5, 260, h * 0.4); }
  }, 1024, 512);
  sc.fog = new THREE.Fog(0x0c0c12, 14, 40);
  // the stage: wet asphalt, three concrete blocks with gold / silver / bronze fronts
  const floor = new THREE.Mesh(new THREE.CircleGeometry(16, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.35, metalness: 0.1 })); sc.add(floor);
  const conc = new THREE.MeshStandardMaterial({ color: 0x3a3a3e, roughness: 0.85 });
  const H0 = [1.12, 0.78, 0.52], XS = [0, -1.75, 1.75], CO = ['#f0c860', '#d6dde4', '#d08a52'];
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(new RoundedBoxGeometry(1.7, H0[i], 1.5, 3, 0.05), conc); b.position.set(XS[i], H0[i] / 2, i ? 0.25 : 0); sc.add(b);
    const plate = tex((g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, CO[i]); gr.addColorStop(1, '#2a2016'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, h - 10, w, 10); g.font = `400 ${Math.round(h * 0.78)}px 'Bebas Neue', Oswald, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#16120c'; g.fillText(String(i + 1), w / 2, h / 2 + 6); }, 256, 160);
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(1.2, Math.min(0.75, H0[i] * 0.8)), new THREE.MeshStandardMaterial({ map: plate, roughness: 0.3, metalness: 0.6, emissive: 0xffffff, emissiveMap: plate, emissiveIntensity: 0.15 }));
    pm.position.set(XS[i], H0[i] / 2, (i ? 0.25 : 0) + 0.752); sc.add(pm);
  }
  // spotlights in a haze: soft cones
  const coneT = tex((g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,.11)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, 8, 64);
  for (const [x, c] of [[-3.2, 0xffe0a0], [3.2, 0xa0c8ff], [0, 0xfff0d0]]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 1.25, 9, 20, 1, true), new THREE.MeshBasicMaterial({ map: coneT, color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false })); m.position.set(x * 0.6, 4.5, -1.6); m.rotation.z = -x * 0.08; sc.add(m); }
  sc.add(new THREE.HemisphereLight(0x8a96c0, 0x2a1a10, 0.9));
  const key = new THREE.DirectionalLight(0xfff0dc, 2.2); key.position.set(2, 6, 7); sc.add(key);
  const rimL = new THREE.SpotLight(0xffb060, 30, 20, 0.6, 0.6, 1.2); rimL.position.set(-5, 6, -3); rimL.target.position.set(0, 1, 0); sc.add(rimL, rimL.target);
  const rimR = new THREE.SpotLight(0x80b0ff, 30, 20, 0.6, 0.6, 1.2); rimR.position.set(5, 6, -3); rimR.target.position.set(0, 1, 0); sc.add(rimR, rimR.target);
  // confetti: one instanced mesh, falling and tumbling
  const n = C.mobile ? 140 : 320, cg = new THREE.PlaneGeometry(0.05, 0.08), cm = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false });
  const conf = new THREE.InstancedMesh(cg, cm, n), cols = [0xf0c860, 0xe04a3a, 0x4aa3ff, 0x5cd06a, 0xffffff, 0xff9a30], col = new THREE.Color();
  const P = []; for (let i = 0; i < n; i++) { P.push({ x: rnd(-4, 4), y: rnd(0, 8), z: rnd(-2, 3), vy: rnd(0.6, 1.3), r: rnd(0, 6), vr: rnd(2, 6), sw: rnd(0, 6) }); conf.setColorAt(i, col.setHex(cols[i % cols.length])); }
  sc.add(conf); POD.conf = { m: conf, P, d: new THREE.Object3D() };
  POD.scene = sc; POD.cam = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 80);
}
function podTick(dt) {
  if (!POD.on) return;
  POD.t += dt;
  // the result card waits underneath until the podium's done (or skipped)
  const card = document.getElementById('mmEnd'); if (card) card.classList.toggle('m2pod', POD.t < POD.dur);
  if (POD.t >= POD.dur || !card || !card.classList.contains('show')) { podEnd(); return; }
}
function podEnd() {
  POD.on = false; podUI(false);
  const card = document.getElementById('mmEnd'); if (card) card.classList.remove('m2pod');
  for (const f of POD.figs) f.s.pivot.removeFromParent(); POD.figs = [];
}
// 2nd: a fist pumped over the head; 3rd: both arms up in a V, swaying (on top of the standing idle)
const _fw = V();
function podPose(f, t) {
  const B = f.s.B; if (!B || f.i === 0) return;
  const y = f.s.yaw || 0; _fw.set(Math.sin(y), 0, Math.cos(y));
  if (f.i === 1) { const k = 0.5 + 0.5 * Math.sin(t * 5.5); addTurn(B.RightArm, _fw, -(2.55 + 0.25 * k)); addTurn(B.RightForeArm, _fw, -(0.5 + 0.7 * k)); addTurn(B.LeftArm, _fw, 0.25); }
  else { const k = Math.sin(t * 2.2); addTurn(B.RightArm, _fw, -2.45 - 0.12 * k); addTurn(B.LeftArm, _fw, 2.45 - 0.12 * k); addTurn(B.Spine, _fw, 0.06 * k); }
}
// main.js frame(): after the game's render (mp.js update → post): the podium drawn over it
const _hv = V();
export function post(dt) {
  if (!POD.on || !POD.scene) return;
  const Rn = ZA().renderer; if (!Rn) return;
  const t = POD.t, gy = Soldier.groundY;
  Soldier.groundY = (x) => { for (const f of POD.figs) if (Math.abs(x - f.s.pos.x) < 0.5) return f.y; return 0; };
  try { for (const f of POD.figs) { f.s.update(Math.min(dt, 0.05), {}); podPose(f, t); } } finally { Soldier.groundY = gy; }
  // confetti
  const Cf = POD.conf; for (let i = 0; i < Cf.P.length; i++) { const q = Cf.P[i]; q.y -= q.vy * dt; q.r += q.vr * dt; if (q.y < 0) { q.y = rnd(6, 8); q.x = rnd(-4, 4); } Cf.d.position.set(q.x + Math.sin(t * 1.3 + q.sw) * 0.3, q.y, q.z); Cf.d.rotation.set(q.r, q.r * 0.7, q.sw); Cf.d.updateMatrix(); Cf.m.setMatrixAt(i, Cf.d.matrix); }
  Cf.m.instanceMatrix.needsUpdate = true;
  // the camera: a slow push in, drifting round
  const w = Rn.domElement.clientWidth || innerWidth, h = Rn.domElement.clientHeight || innerHeight, cam = POD.cam;
  if (Math.abs(cam.aspect - w / h) > 1e-3) { cam.aspect = w / h; cam.updateProjectionMatrix(); }
  const e = 1 - Math.pow(1 - Math.min(1, t / 3.5), 3), narrow = w / h < 1.2 ? 1.6 : 1;
  const dist = (10 - 2.8 * e) * narrow, ang = Math.sin(t * 0.25) * 0.22;
  cam.position.set(Math.sin(ang) * dist, 1.5 + 0.9 * (1 - e) + 0.4, Math.cos(ang) * dist); cam.lookAt(0, 1.9, 0);
  const e0 = Rn.toneMappingExposure; Rn.toneMappingExposure = 1.05;
  Rn.setRenderTarget(null); Rn.setScissorTest(false); Rn.setViewport(0, 0, w, h); Rn.render(POD.scene, cam);
  Rn.toneMappingExposure = e0;
  // the name cards over their heads
  if (POD.el) for (const f of POD.figs) {
    const el = POD.el.querySelector(`[data-i="${f.i}"]`); if (!el) continue;
    _hv.set(f.s.pos.x, f.y + 2.15, f.s.pos.z).project(cam);
    const ttl = POD.el.querySelector('.ttl'), tb = ttl ? ttl.getBoundingClientRect().bottom : 0, eh = el.offsetHeight || 50;
    el.style.transform = `translate(${((_hv.x * 0.5 + 0.5) * innerWidth).toFixed(0)}px, ${Math.max(tb + 6 + eh, (-_hv.y * 0.5 + 0.5) * innerHeight).toFixed(0)}px) translate(-50%, -100%)`;
    el.style.opacity = t > 0.8 + f.i * 0.25 ? '1' : '0';
  }
}
function podUI(on) {
  if (!POD.el) {
    POD.el = document.createElement('div'); POD.el.id = 'm2Pod'; document.body.appendChild(POD.el);
    POD.el.addEventListener('pointerdown', e => e.stopPropagation());
    POD.el.addEventListener('click', e => { e.stopPropagation(); if (e.target.closest('[data-p=go]')) { POD.t = POD.dur; podEnd(); } });
  }
  document.body.classList.toggle('m2podOn', !!on);
  if (!on) { POD.el.classList.remove('show'); return; }
  const inf = POD.info, I = MM.info(inf.mode), M = ['1ST', '2ND', '3RD'];
  POD.el.innerHTML = `<div class="ttl"><small>${esc(I.name)}</small><h2>${esc(inf.title)}</h2></div>${POD.figs.map(f => `<div class="tag m${f.i}" data-i="${f.i}"><i>${M[f.i]}</i><b>${esc(f.name)}${f.id === NET.localId ? ' <small>YOU</small>' : ''}</b><span>${esc(f.a || '')}</span></div>`).join('')}<button class="go" data-p="go">CONTINUE${X.touch ? '' : ' <kbd>Enter</kbd>'}</button>`;
  POD.el.classList.add('show');
}
addEventListener('keydown', e => { if (POD.on && (e.code === 'Enter' || e.code === 'Space' || e.code === 'Escape')) { e.preventDefault(); e.stopImmediatePropagation(); POD.t = POD.dur; podEnd(); } }, true);

// ---------------------------------------------------------------- the look
function css() {
  if (document.getElementById('m2Css')) return;
  const st = document.createElement('style'); st.id = 'm2Css';
  st.textContent = `
  #m2Hud { position: fixed; left: 50%; transform: translateX(-50%); top: 128px; z-index: 9; pointer-events: none; text-align: center; font-family: 'Oswald', sans-serif; color: #ece6d8; padding: 5px 18px 7px; min-width: 200px; max-width: 46vw; text-shadow: 0 1px 2px #000; border-radius: 0 0 3px 3px;
    background: var(--grain, none), linear-gradient(180deg, rgba(20,18,16,.84), rgba(12,11,10,.6)); border-top: 2px solid #e8b04a; border-left: 1px solid rgba(255,255,255,.06); border-right: 1px solid rgba(255,255,255,.06); box-shadow: 0 8px 22px rgba(0,0,0,.35); transition: opacity .25s; }
  #m2Hud small { display: block; font-size: 10px; letter-spacing: .34em; color: #e8b04a; }
  #m2Hud .m2Row { display: flex; align-items: center; justify-content: center; gap: 8px; }
  #m2Hud b { display: block; font: 400 30px/1.02 'Bebas Neue', 'Oswald', sans-serif; letter-spacing: .08em; text-shadow: 0 2px 0 rgba(0,0,0,.45); }
  #m2Hud span { display: block; font-size: 12px; letter-spacing: .08em; color: #d6cfbe; }
  #m2Hud em { display: block; font-style: normal; font-size: 10.5px; letter-spacing: .14em; color: #9b9486; margin-top: 1px; font-variant-numeric: tabular-nums; }
  #m2Hud .m2Arrow { width: 26px; height: 26px; color: #5cff7a; filter: drop-shadow(0 0 3px rgba(0,0,0,.8)); display: inline-block; } #m2Hud .m2Arrow svg { width: 100%; height: 100%; }
  #m2Hud .m2List { display: grid; gap: 1px; margin-top: 4px; } #m2Hud .m2List:empty { display: none; }
  #m2Hud .m2List p { margin: 0; display: grid; grid-template-columns: 18px 1fr auto; gap: 6px; align-items: center; font-size: 11px; letter-spacing: .06em; color: #cfc8b8; text-align: left; background: rgba(255,255,255,.04); padding: 1px 6px; }
  #m2Hud .m2List p i { font-style: normal; color: #e8b04a; font-weight: 500; } #m2Hud .m2List p s { text-decoration: none; color: #9b9486; font-variant-numeric: tabular-nums; }
  #m2Hud .m2List p.me { background: rgba(232,176,74,.16); color: #fff; } #m2Hud .m2List p span { display: inline; font-size: 11px; color: inherit; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #m2Hud.good b { color: #a8e890; } #m2Hud.bad b { color: #ff7a5c; } #m2Hud.warn b { color: #ffc060; }
  #m2Hud.touch { padding: 2px 12px 4px; min-width: 150px; max-width: 44vw; } #m2Hud.touch small { display: none; } #m2Hud.touch b { font-size: 19px; } #m2Hud.touch span { font-size: 10.5px; } #m2Hud.touch em { font-size: 9px; }
  #m2Hud.touch .m2List p { font-size: 9.5px; padding: 0 5px; } #m2Hud.touch .m2List p span { font-size: 9.5px; } #m2Hud.touch .m2Arrow { width: 20px; height: 20px; }
  @media (max-height: 420px) { #m2Hud.touch .m2List p:nth-child(n+4) { display: none; } }
  #m2Mark { position: fixed; left: 0; top: 0; z-index: 6; pointer-events: none; display: none; text-align: center; font-family: 'Oswald', sans-serif; color: #5cff7a; text-shadow: 0 1px 2px #000; will-change: transform; }
  #m2Mark svg { display: block; margin: 0 auto; width: 26px; height: 26px; filter: drop-shadow(0 0 4px currentColor); }
  #m2Mark b { display: block; font: 400 15px 'Bebas Neue', sans-serif; letter-spacing: .18em; color: #f4efe2; } #m2Mark span { font-size: 11px; letter-spacing: .1em; color: #e6e0d2; }
  #m2Count { position: fixed; left: 50%; top: 56%; transform: translate(-50%, -50%) scale(.6); z-index: 30; pointer-events: none; opacity: 0; font: 400 min(34vh, 200px)/1 'Bebas Neue', 'Oswald', sans-serif; color: #f4efe2; letter-spacing: .04em; text-shadow: 0 6px 0 rgba(0,0,0,.35), 0 0 40px rgba(0,0,0,.5); }
  #m2Count.show { animation: m2Cnt .95s cubic-bezier(.2,.8,.2,1) forwards; } #m2Count.go { color: #6cff86; text-shadow: 0 6px 0 rgba(0,0,0,.35), 0 0 50px rgba(80,255,120,.5); }
  @keyframes m2Cnt { 0% { opacity: 0; transform: translate(-50%, -50%) scale(1.6); } 18% { opacity: 1; transform: translate(-50%, -50%) scale(1); } 75% { opacity: 1; } 100% { opacity: 0; transform: translate(-50%, -50%) scale(.9); } }
  #m2Reset { position: fixed; left: max(22px, env(safe-area-inset-left)); bottom: calc(52vh + 22px); z-index: 31; width: 52px; height: 52px; border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0; background: rgba(10,10,9,.5); border: 1.5px solid rgba(232,176,74,.7); color: #f0c860; touch-action: manipulation; box-shadow: 0 4px 14px rgba(0,0,0,.45); padding: 0; }
  #m2Reset svg { width: 20px; height: 20px; } #m2Reset em { font: 500 8.5px Oswald, sans-serif; letter-spacing: .1em; font-style: normal; color: #ece6d8; } #m2Reset:active { transform: scale(.93); }
  #m2Fc { position: fixed; left: 50%; transform: translateX(-50%); bottom: 24px; z-index: 34; display: none; align-items: center; gap: 8px; font-family: Oswald, sans-serif; }
  #m2Fc.show { display: flex; }
  #m2Fc button { min-height: 44px; min-width: 44px; display: flex; align-items: center; justify-content: center; gap: 7px; padding: 0 14px; background: rgba(14,13,12,.86); border: 1px solid rgba(232,176,74,.55); color: #e8b04a; font: 500 13px Oswald, sans-serif; letter-spacing: .16em; border-radius: 3px; cursor: pointer; touch-action: manipulation; box-shadow: 0 6px 18px rgba(0,0,0,.4); }
  #m2Fc button svg { width: 20px; height: 20px; } #m2Fc kbd { font: 500 10px Oswald; border: 1px solid rgba(232,176,74,.5); padding: 0 5px; border-radius: 2px; } #m2Fc.touch kbd { display: none; }
  #m2Fc.on .fcT { background: rgba(232,176,74,.22); color: #fff; border-color: #f0c860; }
  #m2Fc .fcU { display: none; } #m2Fc.on.touch .fcU { display: flex; padding: 0; width: 48px; }
  #m2FcPad { display: none; position: fixed; z-index: 34; left: max(24px, env(safe-area-inset-left)); bottom: calc(max(24px, env(safe-area-inset-bottom)) + 64px); width: 124px; height: 124px; border-radius: 50%; background: radial-gradient(circle, rgba(255,255,255,.08), rgba(0,0,0,.35)); border: 1.5px solid rgba(232,176,74,.5); touch-action: none; }
  #m2FcPad.show { display: block; }
  #m2FcPad i { position: absolute; left: 50%; top: 50%; width: 48px; height: 48px; margin: -24px 0 0 -24px; border-radius: 50%; background: rgba(232,176,74,.55); box-shadow: 0 2px 10px rgba(0,0,0,.5); }
  #m2Fc .fcU.dn { background: rgba(232,176,74,.3); }
  #tmGive .hd .m2tb { min-height: 40px; display: flex; align-items: center; gap: 6px; padding: 0 12px; background: linear-gradient(180deg, rgba(232,176,74,.28), rgba(232,176,74,.12)); border: 1px solid rgba(232,176,74,.75); color: #f6e2b0; font: 500 12.5px Oswald, sans-serif; letter-spacing: .16em; border-radius: 3px; cursor: pointer; touch-action: manipulation; }
  #tmGive .hd .m2tb svg { width: 18px; height: 18px; color: #f0c860; }
  #m2TrReq { position: fixed; left: 50%; top: 18%; transform: translate(-50%, -10px); z-index: 44; opacity: 0; pointer-events: none; transition: opacity .2s, transform .2s; font-family: Oswald, sans-serif; color: #ece6d8; background: linear-gradient(180deg, rgba(26,23,20,.96), rgba(12,11,10,.96)); border-top: 3px solid #e8b04a; border-radius: 3px; box-shadow: 0 14px 40px rgba(0,0,0,.55); padding: 10px 12px; width: min(380px, calc(100vw - 24px)); box-sizing: border-box; }
  #m2TrReq.show { opacity: 1; pointer-events: auto; transform: translate(-50%, 0); }
  #m2TrReq .hd { display: flex; align-items: center; gap: 10px; } #m2TrReq .hd svg { width: 26px; height: 26px; color: #e8b04a; flex: none; } #m2TrReq .hd b { font: 400 22px 'Bebas Neue', Oswald, sans-serif; letter-spacing: .08em; overflow-wrap: anywhere; }
  #m2TrReq .bt { display: flex; gap: 8px; justify-content: flex-end; margin-top: 8px; }
  #m2TrReq button, #m2Trade button.ok, #m2Pod .go { min-height: 44px; min-width: 88px; padding: 0 16px; background: rgba(14,13,12,.88); border: 1px solid rgba(255,255,255,.25); color: #ece6d8; font: 500 13px Oswald, sans-serif; letter-spacing: .18em; border-radius: 3px; cursor: pointer; touch-action: manipulation; }
  #m2TrReq button.go, #m2Trade button.ok { background: linear-gradient(180deg, #3d8a3a, #245a22); border-color: #6cc060; color: #fff; }
  #m2Trade button.ok.on { background: rgba(14,13,12,.88); border-color: rgba(255,255,255,.3); color: #ece6d8; }
  #m2Trade { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 43; width: min(620px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); display: none; flex-direction: column; font-family: Oswald, sans-serif; color: #ece6d8; background: var(--grain, none), linear-gradient(180deg, rgba(26,23,20,.97), rgba(12,11,10,.97)); border: 1px solid rgba(255,255,255,.08); border-top: 3px solid #e8b04a; border-radius: 3px; box-shadow: 0 20px 60px rgba(0,0,0,.6); box-sizing: border-box; }
  #m2Trade.show { display: flex; }
  #m2Trade .hd { display: flex; align-items: center; gap: 10px; padding: 10px 12px 8px 14px; border-bottom: 1px solid rgba(255,255,255,.08); } #m2Trade .hd svg { width: 26px; height: 26px; color: #e8b04a; flex: none; }
  #m2Trade .hd h3 { margin: 0; flex: 1; font: 400 24px/1 'Bebas Neue', Oswald, sans-serif; letter-spacing: .12em; } #m2Trade .hd h3 small { display: block; font: 500 10px Oswald; letter-spacing: .25em; color: #9b9486; margin-top: 3px; }
  #m2Trade .x { min-height: 44px; min-width: 44px; background: rgba(14,13,12,.88); border: 1px solid rgba(232,176,74,.55); color: #e8b04a; border-radius: 3px; cursor: pointer; font-size: 16px; }
  #m2Trade .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 10px 12px 4px; }
  #m2Trade .col { background: rgba(255,255,255,.03); border: 1px solid rgba(255,255,255,.08); border-radius: 3px; padding: 6px; min-height: 64px; display: flex; flex-direction: column; gap: 4px; transition: border-color .2s, background .2s; }
  #m2Trade .col.ok { border-color: #6cc060; background: rgba(108,192,96,.1); }
  #m2Trade .sec { font: 500 10px Oswald; letter-spacing: .26em; color: #9b9486; text-transform: uppercase; display: flex; align-items: center; gap: 6px; } #m2Trade .sec em { font-style: normal; color: #8fe36a; display: inline-flex; align-items: center; gap: 3px; } #m2Trade .sec em svg { width: 13px; height: 13px; }
  #m2Trade .pkh { padding: 6px 12px 0; }
  #m2Trade .ti { display: flex; align-items: center; gap: 6px; font-size: 13px; min-height: 34px; } #m2Trade .ti svg { width: 22px; height: 22px; color: #d8cfbd; flex: none; } #m2Trade .ti span { flex: 1; min-width: 0; overflow-wrap: anywhere; } #m2Trade .ti b { font-weight: 500; color: #f0c860; }
  #m2Trade .ti button { min-width: 36px; min-height: 34px; background: rgba(14,13,12,.88); border: 1px solid rgba(255,255,255,.2); color: #ece6d8; border-radius: 3px; font-size: 18px; cursor: pointer; }
  #m2Trade .none { font-size: 12px; color: #8a8476; padding: 4px 2px; }
  #m2Trade .pk { overflow-y: auto; padding: 6px 12px; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 150px), 1fr)); gap: 6px; -webkit-overflow-scrolling: touch; min-height: 60px; }
  #m2Trade .pi { display: flex; align-items: center; gap: 7px; min-height: 44px; padding: 4px 8px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.1); color: #ece6d8; border-radius: 3px; cursor: pointer; text-align: left; font: 13px Oswald, sans-serif; touch-action: manipulation; }
  #m2Trade .pi:hover:not(:disabled) { border-color: rgba(232,176,74,.7); } #m2Trade .pi:disabled { opacity: .35; cursor: default; }
  #m2Trade .pi svg { width: 22px; height: 22px; color: #d8cfbd; flex: none; } #m2Trade .pi span { flex: 1; min-width: 0; overflow-wrap: anywhere; } #m2Trade .pi small { color: #9b9486; font-size: 11px; }
  #m2Trade .ft { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 12px 12px; border-top: 1px solid rgba(255,255,255,.08); } #m2Trade .ft span { font-size: 12px; color: #bdb5a5; letter-spacing: .05em; } #m2Trade .ft .dn { font: 400 22px 'Bebas Neue', sans-serif; letter-spacing: .14em; color: #8fe36a; margin: 0 auto; }
  @media (max-height: 460px) { #m2Trade .cols { padding: 6px 10px 2px; } #m2Trade .hd { padding: 6px 10px 5px; } #m2Trade .hd h3 { font-size: 20px; } #m2Trade .col { min-height: 44px; } }
  body.m2podOn #big { opacity: 0 !important; } body.m2podOn #m2Hud, body.m2podOn #mmHud, body.m2podOn #m2Mark, body.m2podOn #mmMark, body.m2podOn #netPill, body.m2podOn #zcChat, body.m2podOn #netTags, body.m2podOn #tmLayer { visibility: hidden !important; }
  #mmEnd.m2pod { background: transparent !important; pointer-events: none; } #mmEnd.m2pod .mmCard { display: none; }
  #m2Pod { position: fixed; inset: 0; z-index: 61; display: none; pointer-events: none; font-family: Oswald, sans-serif; color: #f2ead6; }
  #m2Pod.show { display: block; animation: m2PodIn .5s ease-out; } @keyframes m2PodIn { from { opacity: 0; } }
  #m2Pod .ttl { position: absolute; left: 50%; top: max(14px, env(safe-area-inset-top)); transform: translateX(-50%); text-align: center; width: min(92vw, 720px); text-shadow: 0 2px 12px rgba(0,0,0,.8); }
  #m2Pod .ttl small { display: block; font-size: 11px; letter-spacing: .36em; color: #e8b04a; } #m2Pod .ttl h2 { margin: 2px 0 0; font: 400 clamp(30px, 7vh, 54px)/1 'Bebas Neue', sans-serif; letter-spacing: .06em; color: #f6e6b8; overflow-wrap: anywhere; }
  #m2Pod .tag { position: absolute; left: 0; top: 0; text-align: center; opacity: 0; transition: opacity .4s; will-change: transform; padding: 4px 10px 5px; background: linear-gradient(180deg, rgba(20,18,16,.86), rgba(12,11,10,.72)); border-top: 2px solid #e8b04a; border-radius: 2px; box-shadow: 0 6px 18px rgba(0,0,0,.5); max-width: 34vw; }
  #m2Pod .tag i { display: block; font: 400 18px/1 'Bebas Neue', sans-serif; letter-spacing: .2em; font-style: normal; color: #f0c860; } #m2Pod .tag.m1 { border-top-color: #c9d2da; } #m2Pod .tag.m1 i { color: #dfe6ec; } #m2Pod .tag.m2 { border-top-color: #c47c48; } #m2Pod .tag.m2 i { color: #e2a070; }
  #m2Pod .tag b { display: block; font-weight: 500; font-size: 14px; letter-spacing: .05em; overflow-wrap: anywhere; } #m2Pod .tag b small { font-size: 9px; color: #e8b04a; letter-spacing: .2em; } #m2Pod .tag span { display: block; font-size: 11px; color: #c9c2b2; letter-spacing: .05em; }
  #m2Pod .go { position: absolute; left: 50%; bottom: max(18px, env(safe-area-inset-bottom)); transform: translateX(-50%); pointer-events: auto; background: linear-gradient(180deg, #c62a1e, #8a1810); border-color: #e0503e; color: #fff; display: flex; align-items: center; gap: 8px; }
  #m2Pod .go kbd { font: 500 10px Oswald; border: 1px solid rgba(255,255,255,.5); padding: 0 5px; border-radius: 2px; }
  @media (max-height: 460px) { #m2Pod .tag b { font-size: 12px; } #m2Pod .tag i { font-size: 15px; } #m2Pod .tag span { display: none; } }
  `;
  document.head.appendChild(st);
}
