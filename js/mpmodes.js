// mpmodes.js — [content] online game modes. The host picks one in the room panel (GAME MODE, net.js OPT_UI 'mode'):
//   story   — STORY CO-OP: the normal game (this file does nothing)
//   waves   — SURVIVAL WAVES: endless waves of the dead, each one bigger, faster and tougher; how long can you last?
//   lastone — LAST ONE STANDING: everybody against everybody (2 lives each), the dead roam too; the last one up wins
//   infect  — INFECTION: one player starts infected (fists only, tougher, hits hard); anyone who goes down turns.
//             Survive the clock and the survivors win; turn everybody and the infected win
//   race    — RACE TO RESCUE: a rescue truck waits somewhere on the map (a green smoke flare marks it); first one
//             there wins
// Every mode: a HUD under the clock (wave / players left / timer / distance) and an end screen with the standings.
// The host's game is in charge (it runs the dead and decides the end); everything goes over net.js events
// ('mm' events; the host's 1 Hz 'st' packet carries the whole mode state, so a new host after a hand-off carries on).
// mplobby.js starts this (init) and it runs on its own animation frame: no hooks in main.js.
import * as THREE from 'three';
import * as NET from './net.js';
import { Z, wake } from './zombies.js';
import { C } from './state.js';

export const MODES = {
  story: { name: 'STORY CO-OP', line: 'Play the story together' },
  waves: { name: 'SURVIVAL WAVES', line: 'Endless waves, each one harder — survive as long as you can' },
  lastone: { name: 'LAST ONE STANDING', line: 'Everybody against everybody (2 lives each) — and the dead roam too' },
  infect: { name: 'INFECTION', line: 'One player starts infected. Go down and you turn. The last human wins' },
  race: { name: 'RACE TO RESCUE', line: 'A rescue truck is waiting somewhere — first one there wins' },
};
// rules a mode needs (applied to the game's settings on every device, and shown on the host's buttons in the room)
const FORCE = {
  waves: { pvp: 0, zmul: 0.5 },
  lastone: { pvp: 1, ff: 1, lives: 1 },
  infect: { pvp: 1, ff: 1, lives: 0, zmul: 0.5 },
  race: { spawn: 'group' },
};
const INF_TIME = 240;            // infection: the survivors have to last this long
const RACE_R = 5.5;              // race: this close to the truck = you made it
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ZA = () => window.ZA || {};
const MPm = () => ZA().MP;

let X = null, CHAT = null;
export const modeNow = () => { try { return NET.optOf('mode') || 'story'; } catch { return 'story'; } };
export const info = id => MODES[id] || MODES.story;

// ---------------------------------------------------------------- state
const M = {
  on: false, id: 'story', key: '', t: 0, ready: false, ended: false, endInfo: null, stT: 0, scT: 0, chkT: 0, prevState: '',
  wave: 0, phase: 'wait', queue: 0, left: 0, next: 0, spawnT: 0, aimT: 0, waitT: 0, allDownT: 0,
  inf: new Set(), out: new Set(), order: [], pz: null, tl: INF_TIME, infBy: {}, td: {}, kills: {}, dist: {}, names: {},
  veh: null, truck: null, arrived: false, lastPvp: null, selfInf: false, selfOut: false, startN: 0, announced: false,
};
function reset(id, key) {
  dropTruck(); clearInfMarks();
  Object.assign(M, { on: true, id, key, t: 0, ready: false, ended: false, endInfo: null, stT: 0, scT: 0, chkT: 0, prevState: '', wave: 0, phase: 'wait', queue: 0, left: 0, next: 0, spawnT: 0, aimT: 0, waitT: 0, allDownT: 0,
    inf: new Set(), out: new Set(), order: [], pz: null, tl: INF_TIME, infBy: {}, td: {}, kills: {}, dist: {}, names: {}, veh: null, arrived: false, lastPvp: null, selfInf: false, selfOut: false, startN: 0, announced: false, bossW: 0, hostT: null, froze: false });
  hud(true); endUI(false);
}
function stop() {
  M.on = false; dropTruck(); clearInfMarks(); try { const Z = ZA(); if (Z && Z.P) Z.P.zIgnore = false; for (const u of NET.proxies()) u.zIgnore = false; } catch { }   /* [content] */ hud(false); endUI(false);
  if (vig) vig.style.opacity = '0';
}

export function init(ctx) {
  if (X) return;
  X = ctx.X; CHAT = ctx.CHAT;
  NET.on('event', onNet);
  let last = 0, err = 0;
  const loop = t => { requestAnimationFrame(loop); const dt = Math.min(0.1, last ? (t - last) / 1000 : 0.016); last = t; try { tick(dt); } catch (e) { if (err++ < 3) console.error('[mpmodes]', e); } };
  requestAnimationFrame(loop);
  if (window.ZA) window.ZA.MODES = { M, tick, modeNow, MODES, showEnd };   /* (tests) */
}

// the mode's rules on the game's settings (every device, every frame: idempotent; late joiners and reloads too)
function fixOpts() {
  const f = FORCE[modeNow()]; if (!f) return;
  const fix = o => { if (o && typeof o === 'object') for (const k in f) if (o[k] !== f[k]) o[k] = f[k]; };
  const s = NET.settings(); if (s) fix(s.opts);
  try { const Q = MPm() && MPm()._opt && MPm()._opt.applyOpts(); if (Q && Q.s) fix(Q.s.opts); } catch { }
}
// the host in the room: picking a mode flips the rules it needs on the panel's buttons (so everybody sees them)
let lobbyMode = null;
function lobbyRules() {
  if (!NET.isHost() || NET.inGame()) { lobbyMode = null; return; }
  const m = modeNow(); if (m === lobbyMode) return;
  const prev = lobbyMode; lobbyMode = m; if (prev === null) return;
  const f = FORCE[m] || {}, o = NET.opts(), want = { ...f };
  if (FORCE[prev] && FORCE[prev].pvp === 1 && !('pvp' in f)) want.pvp = 0;   /* (leaving a PvP mode: back to one team) */
  if (FORCE[prev] && FORCE[prev].zmul && !('zmul' in f)) want.zmul = 1;
  for (const k in want) if (o[k] !== want[k]) { const b = document.querySelector(`#mp [data-a=opt][data-k=${k}][data-v="${want[k]}"]`); if (b) b.click(); }
}

// ---------------------------------------------------------------- every frame
function tick(dt) {
  if (!X) return;
  const G = X.G;
  if (NET.isOnline() && !NET.inGame()) lobbyRules();
  const inGame = NET.isOnline() && NET.inGame() && G && G.state !== 'title' && G.state !== 'loading';
  const id = modeNow();
  if (!inGame || id === 'story') { if (M.on) stop(); return; }
  fixOpts();
  const s = NET.settings() || {}, key = `${s.room || ''}:${s.seed || 0}:${id}`;
  if (!M.on || M.key !== key) reset(id, key);
  const P = X.getP(); if (!P) return;
  // the game is set up once the outbreak is on (online there's no quiet morning)
  if (!M.ready) { if (G.phase === 'outbreak' && (G.state === 'play' || G.state === 'dead')) { M.ready = true; M.startN = NET.players().length; announce(); } else { hudTick(dt); return; } }
  M.t += dt;
  for (const p of NET.players()) M.names[p.id] = p.name;
  if (FORCE[id] && FORCE[id].pvp && (M.chkT -= dt) <= 0) { M.chkT = 1; for (const u of NET.proxies()) if (!C.units.includes(u)) C.units.push(u); }   /* (shots can hit them) */
  mine(dt, G, P);
  if (NET.isHost() && !M.ended) host(dt, G, P);
  if (id === 'race') raceLocal(dt, P);
  if (id === 'infect') infLocal(dt, G, P);
  hudTick(dt);
}
function announce() {
  const I = info(M.id), sub = { waves: 'The first wave is coming', lastone: 'Last one standing wins · 2 lives each', infect: 'One of you is already infected…', race: 'Find the rescue truck — follow the green smoke' }[M.id] || '';
  if (X.bigText) X.bigText(I.name, sub, 4);
  if (X.SND && X.SND.sting) X.SND.sting(M.id === 'infect' ? 'night' : 'spotted');
  if (CHAT && CHAT.system) CHAT.system(`${I.name}: ${I.line}`);
}

// ---------------------------------------------------------------- what happens to you (every device)
function mine(dt, G, P) {
  const me = NET.localId, st = G.state;
  // you went down
  if (st === 'dead' && M.prevState !== 'dead' && M.prevState) {
    const by = M.lastPvp && performance.now() - M.lastPvp.t < 5000 ? M.lastPvp.by : null;
    send({ a: 'died', by }); gotDied(me, by);
    if (M.id === 'infect' && !M.inf.has(me) && !M.ended) { M.selfInf = true; send({ a: 'inf', by }); gotInf(me, by); }
  }
  // back up (infection: you come back as one of them, tougher)
  if (st === 'play' && M.prevState === 'dead' && M.id === 'infect' && M.inf.has(me)) { C.hpCapBase = 130; P.maxHp = 130; P.hp = 130; if (X.toast) X.toast('You\'re back — infected. Catch the survivors!', 'bad'); }
  // out for good (last one standing: no lives left -> the game's result screen)
  if (M.id === 'lastone' && st === 'result' && !M.out.has(me) && !M.ended) { M.selfOut = true; send({ a: 'out' }); gotOut(me); }
  M.prevState = st;
  // your score, for the end screen
  if ((M.scT -= dt) <= 0) { M.scT = 2; const d = M.veh ? Math.round(Math.hypot(P.s.pos.x - M.veh.x, P.s.pos.z - M.veh.z)) : null; M.kills[me] = (G.stats && G.stats.kills) || 0; M.dist[me] = d; send({ a: 'sc', k: M.kills[me], d }); }
}
function gotDied(id, by) { if (by != null && by !== id) M.td[by] = (M.td[by] || 0) + 1; }
function gotInf(id, by) {
  if (M.inf.has(id)) return; M.inf.add(id); M.order.push(id);
  if (by != null) M.infBy[by] = (M.infBy[by] || 0) + 1;
  const n = M.names[id] || 'Somebody', me = id === NET.localId;
  if (X.toast) X.toast(me ? 'You turned! Now catch the survivors' : `${n} turned!`, me ? 'bad' : 'grey');
  if (CHAT && CHAT.system) CHAT.system(me ? 'You are INFECTED' : `${n} is infected`);
}
function gotOut(id) {
  if (M.out.has(id)) return; M.out.add(id); M.order.push(id);
  const n = M.names[id] || 'Somebody', left = alivePlayers().length;
  if (CHAT && CHAT.system) CHAT.system(id === NET.localId ? `You're out · ${left} left` : `${n} is out · ${left} left`);
  if (id !== NET.localId && X.toast) X.toast(`${n} is out — ${left} left`, 'grey');
}
const alivePlayers = () => NET.players().filter(p => !M.out.has(p.id));
const humans = () => NET.players().filter(p => !M.inf.has(p.id));

// ---------------------------------------------------------------- the network
function send(d, to) { try { NET.event('mm', d, to != null ? { to } : {}); } catch { } }
function sendSticky(d) { try { NET.event('mm', d, { sticky: true }); } catch { } }
function onNet(m) {
  const d = m && m.d; if (!d || d.k !== 'ev') return;
  const me = NET.localId, from = m.from;
  if (d.type === 'pvp' && M.on && d.data) {   // a player's hit on you: remember who (takedowns, infections); infection: humans can't hurt humans
    if (M.id === 'infect') {
      const a = M.inf.has(from), b = M.inf.has(me);
      if (a === b) { d.type = 'mmNoPvp'; return; }   /* same side: the hit never lands (no hurt flash, no knock, no takedown credit) */
      else if (a) d.data.dmg = Math.max(18, (d.data.dmg || 0) * 1.6);   /* the infected hit hard */
    }
    M.lastPvp = { by: from, t: performance.now() };
    return;
  }
  if (d.type !== 'mm' || !d.data) return;
  const e = d.data;
  switch (e.a) {
    case 'st': if (from === NET.hostId()) applySt(e); break;
    case 'died': gotDied(from, e.by); break;
    case 'inf': gotInf(from, e.by); break;
    case 'out': gotOut(from); break;
    case 'sc': M.kills[from] = e.k || 0; M.dist[from] = e.d; break;
    case 'veh': if (!M.veh && e.x != null) M.veh = { x: e.x, z: e.z, yaw: e.yaw || 0 }; break;
    case 'arrive': if (NET.isHost() && M.id === 'race' && !M.ended) endRace(from); break;
    case 'end': if (!M.ended) showEnd(e.info); break;
  }
}
function applySt(e) {
  if (e.key !== M.key) return;
  M.wave = e.w; M.phase = e.ph; M.left = e.l; M.next = e.nx; M.tl = e.tl; M.pz = e.pz; M.hostT = e.t;
  M.inf = new Set(e.inf || []); M.out = new Set(e.out || []); if (e.ord) M.order = e.ord;
  if (M.selfInf) M.inf.add(NET.localId); if (M.selfOut) M.out.add(NET.localId);
  if (e.veh && !M.veh) M.veh = e.veh;
}
function hostSt() {
  send({ a: 'st', key: M.key, w: M.wave, ph: M.phase, l: M.left, nx: Math.ceil(M.next), tl: Math.ceil(M.tl), pz: M.pz, t: Math.round(M.t), inf: [...M.inf], out: [...M.out], ord: M.order, veh: M.veh });
}

// ---------------------------------------------------------------- the host runs the mode
function host(dt, G, P) {
  if ((M.stT -= dt) <= 0) { M.stT = 1; hostSt(); }
  const list = NET.players();
  if (M.id === 'waves') hostWaves(dt, G, P, list);
  else if (M.id === 'lastone') {
    const alive = alivePlayers();
    if (M.startN >= 2 && alive.length <= 1 && M.t > 3) endLastOne(alive[0] ? alive[0].id : null);
    else if (M.startN < 2 && alive.length === 0) endLastOne(null);
  } else if (M.id === 'infect') hostInfect(dt, list);
  else if (M.id === 'race') hostRace(dt, P, list);
}
function finish(inf) { M.ended = true; hostSt(); sendSticky({ a: 'end', info: inf }); showEnd(inf); }
const nm = id => M.names[id] || 'Somebody';

// ---- SURVIVAL WAVES
function livingUnits(P) { const a = []; if (P && P.alive) a.push(P); for (const u of NET.proxies()) if (u.alive && !u.gone) a.push(u); return a; }
function waveUnits() { return Z.list.filter(u => u.waveK === M.key && u.active && u.alive); }
function hostWaves(dt, G, P, list) {
  const cap = C.mobile ? 12 : 24, alive = waveUnits();
  if (M.phase === 'wait') { M.waitT += dt; M.next = Math.max(0, 6 - M.waitT); if (M.waitT >= 6) startWave(1, list.length); }
  else if (M.phase === 'break') { M.next -= dt; if (M.next <= 0) startWave(M.wave + 1, list.length); }
  else if (M.phase === 'fight') {
    if ((M.spawnT -= dt) <= 0 && M.queue > 0 && alive.length < cap) { M.spawnT = C.mobile ? 0.7 : 0.45; if (spawnOne(P)) M.queue--; }
    M.left = M.queue + alive.length;
    if (M.left === 0 && M.t > 2) { M.phase = 'break'; M.next = 15; hostSt(); const t = `WAVE ${M.wave} CLEARED`; send({ a: 'msg', t }); msg(t, 'Next wave in 15 seconds — patch up, reload'); }
  }
  // the wave's dead always know roughly where you are
  if ((M.aimT -= dt) <= 0) {
    M.aimT = 2.5; const L = livingUnits(P);
    if (L.length) for (const u of alive) { if (u.z.state === 'chase' || u.z.state === 'feed') continue; let best = L[0], bd = 1e9; for (const q of L) { const d = q.s.pos.distanceTo(u.s.pos); if (d < bd) { bd = d; best = q; } } u.z.state = 'investigate'; u.z.goal = best.s.pos.clone().add(V(rnd(-3, 3), 0, rnd(-3, 3))); u.z.t = 30; }
  }
  // everybody down at once: it's over
  const up = (P.alive ? 1 : 0) + NET.proxies().filter(u => u.alive && !u.gone).length;
  if (up === 0 && M.wave > 0) { M.allDownT += dt; if (M.allDownT > 3) endWaves(list); } else M.allDownT = 0;
}
function startWave(w, nPl) {
  M.wave = w; M.phase = 'fight'; M.spawnT = 0;
  M.queue = Math.round((6 + 4 * (w - 1)) * (1 + 0.35 * (Math.max(1, nPl) - 1)));
  M.left = M.queue; hostSt();
  const t = `WAVE ${w}`, sub = `${M.queue} of them${w % 5 === 0 && NET.optOf('bosses') ? ' — and something big' : w > 2 ? ' — faster now' : ''}`;
  send({ a: 'msg', t, sub }); msg(t, sub);
}
function spawnOne(P) {
  let u = Z.pool.find(z => !z.active && !z.dale);
  if (!u && X.makeZombie && Z.pool.length < (C.mobile ? 60 : 120)) u = X.makeZombie();
  if (!u) return false;
  const L = livingUnits(P); if (!L.length) return false;
  const W = X.world, T = L[(Math.random() * L.length) | 0];
  for (let k = 0; k < 24; k++) {
    const a = Math.random() * Math.PI * 2, r = rnd(24, 40), x = T.s.pos.x + Math.cos(a) * r, z = T.s.pos.z + Math.sin(a) * r;
    if (!W.walkable(x, z)) continue;
    if (W.houseAt && W.houseAt(x, z, 0)) continue;
    if (W.roofY && W.roofY(x, z) !== null) continue;
    if (W.groundY && Math.abs(W.groundY(x, z, 0)) > 1.5) continue;
    if (livingUnits(P).some(q => Math.hypot(q.s.pos.x - x, q.s.pos.z - z) < 20)) continue;
    const w = M.wave, boss = w % 5 === 0 && M.bossW !== w && NET.optOf('bosses') ? 'mini' : null; if (boss) M.bossW = w;
    wake(u, x, z, { yaw: Math.atan2(T.s.pos.x - x, T.s.pos.z - z), state: 'investigate', runner: Math.random() < Math.min(0.85, 0.09 * (w - 1)), big: Math.random() < Math.min(0.25, 0.03 * w), hp: rnd(75, 110) * (1 + 0.12 * (w - 1)), boss, force: !!boss });
    u.z.goal = T.s.pos.clone().add(V(rnd(-3, 3), 0, rnd(-3, 3))); u.z.t = 30; u.waveK = M.key;
    return true;
  }
  return false;
}
function endWaves(list) {
  const done = Math.max(0, M.wave - 1);
  finish({ mode: 'waves', title: done === 1 ? 'YOU SURVIVED 1 WAVE' : `YOU SURVIVED ${done} WAVES`, sub: `Overrun on wave ${M.wave} after ${clock(M.t)}`, win: null, team: true,
    rows: list.map(p => ({ id: p.id, name: p.name, a: `${M.kills[p.id] || 0} kills` })).sort((a, b) => parseInt(b.a) - parseInt(a.a)) });
}
// ---- LAST ONE STANDING
function endLastOne(win) {
  const list = NET.players(), order = M.order.filter(id => id !== win);
  const rows = []; if (win != null) rows.push(win);
  for (let i = order.length - 1; i >= 0; i--) rows.push(order[i]);
  for (const p of list) if (!rows.includes(p.id)) rows.push(p.id);
  finish({ mode: 'lastone', title: win != null ? `${nm(win).toUpperCase()} WINS` : 'NOBODY LEFT STANDING', win, sub: `Last one standing after ${clock(M.t)}`,
    rows: rows.map((id, i) => ({ id, name: nm(id), place: i + 1, a: `${M.td[id] || 0} takedown${(M.td[id] || 0) === 1 ? '' : 's'}` })) });
}
// ---- INFECTION
function hostInfect(dt, list) {
  if (list.length === 0) return;
  // patient zero: a few seconds in (and again if every infected player left)
  if (!list.some(p => M.inf.has(p.id))) {
    M.waitT += dt; M.next = Math.max(0, 5 - M.waitT);
    if (M.waitT >= 5 && (M.pz == null || list.length >= 2)) {
      const first = M.pz == null, p = list[(Math.random() * list.length) | 0]; M.pz = p.id; M.inf.add(p.id); M.order.push(p.id); if (first) M.tl = INF_TIME;
      hostSt(); send({ a: 'pz', id: p.id }); pzNotice(p.id);
    }
    return;
  }
  M.tl -= dt;
  const H = list.filter(p => !M.inf.has(p.id));
  if (H.length === 0 && list.length >= 2) endInfect(false);
  else if (H.length === 0 && list.length < 2 && M.t > 20) endInfect(false);
  else if (M.tl <= 0) endInfect(true);
}
function pzNotice(id) {
  const me = id === NET.localId;
  if (me) { M.selfInf = true; if (X.bigText) X.bigText('YOU ARE INFECTED', 'Fists only — catch the survivors and turn them', 5); }
  else if (X.bigText) X.bigText(`${nm(id).toUpperCase()} IS INFECTED`, `Stay away from them for ${clock(INF_TIME)}`, 4);
  if (X.SND && X.SND.sting) X.SND.sting('grab');
}
function endInfect(survivorsWin) {
  // the last human wins: at the whistle every survivor; if they all turned, the last one to turn (when there was
  // somebody to outlast — one human against patient zero who turns just loses)
  const list = NET.players(), H = list.filter(p => !M.inf.has(p.id)), last = M.order[M.order.length - 1];
  const lastWins = !survivorsWin && last != null && last !== M.pz && M.order.length >= 3 && list.some(p => p.id === last);
  const win = survivorsWin ? H.map(p => p.id) : lastWins ? [last] : list.filter(p => M.inf.has(p.id) && p.id === M.pz).map(p => p.id);
  const title = survivorsWin ? (H.length === 1 ? `${H[0].name.toUpperCase()} SURVIVED` : 'THE SURVIVORS WIN') : lastWins ? `${nm(last).toUpperCase()} WINS` : 'THE INFECTED WIN';
  const rows = [...H.map(p => p.id), ...[...M.order].reverse().filter(id => list.some(p => p.id === id) && !H.some(p => p.id === id))];
  finish({ mode: 'infect', title, win,
    sub: survivorsWin ? `${H.length === 1 ? 'The last human' : `${H.length} humans`} held out for ${clock(INF_TIME)}` : lastWins ? `The last human — everybody else turned first` : 'Everybody turned',
    rows: rows.map(id => ({ id, name: nm(id), a: M.inf.has(id) ? (id === M.pz ? 'patient zero' : id === last && lastWins ? 'last human' : 'infected') + (M.infBy[id] ? ` · turned ${M.infBy[id]}` : '') : 'survivor' })) });
}
// ---- RACE TO RESCUE
function hostRace(dt, P, list) {
  if (!M.veh) {
    M.waitT += dt; if (M.waitT < 1.5) return;
    const spot = pickRaceSpot(P); if (!spot) { M.waitT = 0; return; }
    M.veh = spot; sendSticky({ a: 'veh', ...spot }); hostSt();
  }
}
function pickRaceSpot(P) {
  const R = MPm() && MPm()._opt && MPm()._opt.randomSpot; if (!R) return null;
  const s = NET.settings() || {}, ps = livingUnits(P).map(u => u.s.pos); if (!ps.length) ps.push(P.s.pos);
  let best = null, bd = -1;
  for (let i = 0; i < 10; i++) {
    const sp = R(((s.seed || 1) * 7 + 13) | 0, i); if (!sp) continue;
    const d = Math.min(...ps.map(p => Math.hypot(p.x - sp.x, p.z - sp.z)));
    if (d > bd && d < 260) { bd = d; best = sp; }
  }
  if (!best) return null;
  // face the way with the most open road
  let yaw = 0, open = -1; const W = X.world;
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; let n = 0; for (const r of [2, 3.5, 5]) for (const sd of [-1.4, 0, 1.4]) if (W.walkable(best.x + Math.sin(a) * r + Math.cos(a) * sd, best.z + Math.cos(a) * r - Math.sin(a) * sd)) n++; if (n > open) { open = n; yaw = a; } }
  return { x: Math.round(best.x * 10) / 10, z: Math.round(best.z * 10) / 10, yaw: Math.round(yaw * 100) / 100 };
}
function raceLocal(dt, P) {
  if (M.veh && !M.truck) buildTruck(M.veh);
  if (M.truck) truckTick(dt);
  if (!M.veh || M.ended || M.arrived || !P.alive) return;
  if (Math.hypot(P.s.pos.x - M.veh.x, P.s.pos.z - M.veh.z) < RACE_R) {
    M.arrived = true;
    if (NET.isHost()) endRace(NET.localId); else send({ a: 'arrive' }, NET.hostId());
    if (X.SND && X.SND.bell) X.SND.bell();
  }
}
function endRace(win) {
  const list = NET.players();
  const rows = [win, ...list.map(p => p.id).filter(id => id !== win).sort((a, b) => (M.dist[a] ?? 1e9) - (M.dist[b] ?? 1e9))];
  finish({ mode: 'race', title: `${nm(win).toUpperCase()} WINS`, win, sub: `Reached the rescue truck in ${clock(M.t)}`,
    rows: rows.map((id, i) => ({ id, name: nm(id), place: i + 1, a: id === win ? 'rescued' : M.dist[id] != null ? `${M.dist[id]} m away` : '—' })) });
}
// ---- INFECTION on your device: fists only, the green at the edges, the marks over the infected
function infLocal(dt, G, P) {
  const me = NET.localId, mineInf = M.inf.has(me);
  if (mineInf && P.alive && P.arms && P.arms.cur && ZA().equipMelee) ZA().equipMelee('fists', true);
  if (vig) vig.style.opacity = mineInf && !M.ended ? '1' : '0';
  P.zIgnore = mineInf && !M.ended;   /* [content] the dead leave the infected alone (zombies.js reads zIgnore) */
  infMarks();
}

// ---------------------------------------------------------------- messages, the HUD
function msg(t, sub = '') { if (X.bigText) X.bigText(t, sub, 3.5); if (X.SND && X.SND.sting) X.SND.sting(/CLEARED/.test(t) ? 'objective' : 'spotted'); }
const clock = s => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
// a host 'msg' (wave start / cleared) reaches clients as an 'mm' event too
NET.on('event', m => { const d = m && m.d; if (d && d.k === 'ev' && d.type === 'mm' && d.data && d.data.a === 'msg' && M.on && m.from === NET.hostId()) msg(d.data.t, d.data.sub || ''); if (d && d.k === 'ev' && d.type === 'mm' && d.data && d.data.a === 'pz' && M.on) { M.pz = d.data.id; gotInfQuiet(d.data.id); pzNotice(d.data.id); } });
function gotInfQuiet(id) { if (!M.inf.has(id)) { M.inf.add(id); M.order.push(id); } }

let H = null, vig = null, mark = null, hudT = 0;
function hud(on) {
  css();
  if (!on) { if (H) H.style.display = 'none'; if (mark) mark.style.display = 'none'; document.body.classList.remove('mmTouch'); return; }
  if (!H) {
    H = document.createElement('div'); H.id = 'mmHud';
    H.innerHTML = `<small class="mmMode"></small><div class="mmRow"><i class="mmArrow"><svg viewBox="0 0 24 24"><path d="M12 2 L20 20 L12 15.5 L4 20 Z" fill="currentColor"/></svg></i><b class="mmBig"></b></div><span class="mmSub"></span><em class="mmMe"></em>`;
    document.body.appendChild(H);
    vig = document.createElement('div'); vig.id = 'mmVig'; document.body.appendChild(vig);
    mark = document.createElement('div'); mark.id = 'mmMark'; mark.innerHTML = `<svg viewBox="0 0 24 24"><path d="M12 22 L3 9 A9 9 0 1 1 21 9 Z" fill="#3fd06a" stroke="#0b2a12" stroke-width="1.2"/><path d="M8 9.5 h8 M12 5.5 v8" stroke="#fff" stroke-width="2.4"/></svg><b>RESCUE</b><span></span>`;
    document.body.appendChild(mark);
  }
  H.style.display = ''; H.classList.toggle('touch', !!(X && X.touch)); document.body.classList.toggle('mmTouch', !!(X && X.touch));
}
function hudTick(dt) {
  if (!H || !M.on) return;
  if (M.id === 'race') markTick();
  if ((hudT -= dt) > 0) return; hudT = 0.2;
  const me = NET.localId, G = X.G, I = info(M.id);
  let big = '', sub = '', meT = '', arrow = false, cls = '';
  if (!M.ready) { big = I.name; sub = 'Getting ready…'; }
  else if (M.id === 'waves') {
    if (M.phase === 'wait' || M.wave === 0) { big = 'GET READY'; sub = `Wave 1 in ${Math.ceil(M.next || 0)}`; }
    else if (M.phase === 'break') { big = `WAVE ${M.wave} CLEARED`; sub = `Next wave in ${clock(M.next)}`; cls = 'good'; }
    else { big = `WAVE ${M.wave}`; sub = `${M.left} zombie${M.left === 1 ? '' : 's'} left`; }
    meT = `${M.kills[me] || 0} kills · ${clock(M.hostT ?? M.t)}`;
  } else if (M.id === 'lastone') {
    const n = alivePlayers().length; big = `${n} PLAYER${n === 1 ? '' : 'S'} LEFT`;
    const R = MPm() && MPm().REVIVE, used = R ? R.revives() : 0, lives = M.out.has(me) ? 0 : Math.max(0, 2 - used - (G.state === 'dead' ? 1 : 0));
    sub = M.out.has(me) ? 'You\'re out — watching' : `${'♥'.repeat(lives)}${'♡'.repeat(Math.max(0, 2 - lives))} lives · ${M.td[me] || 0} takedown${(M.td[me] || 0) === 1 ? '' : 's'}`;
    meT = clock(M.t); cls = M.out.has(me) ? 'bad' : '';
  } else if (M.id === 'infect') {
    const h = humans().length, inf = NET.players().length - h;
    if (!NET.players().some(p => M.inf.has(p.id))) { big = 'WHO IS IT?'; sub = `Patient zero in ${Math.ceil(M.next || 0)}…`; }
    else { big = clock(M.tl); sub = `${h} survivor${h === 1 ? '' : 's'} · ${inf} infected`; }
    const mi = M.inf.has(me); meT = mi ? 'YOU: INFECTED — fists only' : 'YOU: SURVIVOR — stay alive'; cls = mi ? 'inf' : '';
  } else if (M.id === 'race') {
    const P = X.getP();
    if (!M.veh) { big = 'RESCUE TRUCK'; sub = 'Waiting for the radio…'; }
    else { const d = Math.hypot(P.s.pos.x - M.veh.x, P.s.pos.z - M.veh.z); big = `${Math.round(d)} m`; sub = X.touch ? 'to the rescue truck' : 'to the rescue truck — first one there wins'; arrow = true; }
    meT = clock(M.t);
  }
  if (M.ended) { sub = 'GAME OVER'; arrow = false; }
  H.querySelector('.mmMode').textContent = I.name;
  H.querySelector('.mmBig').textContent = big; H.querySelector('.mmSub').textContent = sub; H.querySelector('.mmMe').textContent = meT;
  H.className = (X.touch ? 'touch ' : '') + cls;
  { /* under the clock's pills (zombie counter, room), and under the YOU'RE DOWN card, never on them; out of the way of a big title */
    let top = X.touch ? 50 : 128;
    for (const id of X.touch ? ['zCount', 'rvDown'] : ['zCount', 'netPill', 'rvDown']) {   /* (a phone: the mode card takes the room pill's place) */ const e = document.getElementById(id); if (!e) continue; const r = e.getBoundingClientRect(); if (!(r.height > 0 && r.width > 0 && r.top < innerHeight * 0.4 && r.right > innerWidth * 0.3 && r.left < innerWidth * 0.7)) continue; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) continue; top = Math.max(top, Math.round(r.bottom + 5)); }
    const tp = top + 'px'; if (H.style.top !== tp) H.style.top = tp;
    /* [content] a short phone (iPhone SE): the card ran over the weapon slots — it goes narrow in the gap between the vitals and the slots */
    if (X.touch) { H.classList.remove('mmNarrow'); H.style.removeProperty('left'); H.style.removeProperty('max-width');
      const s = document.getElementById('slots'), sr = s && s.getBoundingClientRect(), b = H.getBoundingClientRect();
      if (sr && sr.width && getComputedStyle(s).visibility !== 'hidden' && getComputedStyle(s).display !== 'none' && b.left < sr.right && b.right > sr.left && b.top < sr.bottom && b.bottom > sr.top) {
        const v = document.getElementById('vitals'), vr = v ? v.getBoundingClientRect().right : 0, w = sr.left - 6 - (vr + 6);
        if (w >= 80) { H.classList.add('mmNarrow'); H.style.left = Math.round(vr + 6) + 'px'; H.style.maxWidth = Math.round(w) + 'px'; const q = H.getBoundingClientRect(); if (q.right > sr.left - 4) H.style.left = Math.round(Math.max(vr + 1, sr.left - 4 - q.width)) + 'px'; } } }
    const bg = document.getElementById('big'), bo = bg ? parseFloat(getComputedStyle(bg).opacity) || 0 : 0;
    /* a USE / GIVE prompt under it (phones: it sits high): the card fades back so the prompt stays readable */
    const pr = document.getElementById('prompt'); let under = false;
    if (pr && pr.textContent.trim()) { const a = pr.getBoundingClientRect(), b = H.getBoundingClientRect(); under = a.height > 0 && getComputedStyle(pr).display !== 'none' && a.top < b.bottom + 4 && a.bottom > b.top && a.left < b.right && a.right > b.left; }
    H.style.opacity = bo > 0.05 ? '0' : under ? '0.18' : ''; }
  const ar = H.querySelector('.mmArrow'); ar.style.display = arrow ? '' : 'none';
  if (arrow) { const P = X.getP(), cam = X.camera, f = V(); cam.getWorldDirection(f); const a = Math.atan2(M.veh.x - P.s.pos.x, M.veh.z - P.s.pos.z) - Math.atan2(f.x, f.z); ar.style.transform = `rotate(${(-a * 180 / Math.PI).toFixed(1)}deg)`; }
}
const pv = V();
function markTick() {
  if (!mark) return;
  if (!M.veh || M.ended) { mark.style.display = 'none'; return; }
  const P = X.getP(), d = Math.hypot(P.s.pos.x - M.veh.x, P.s.pos.z - M.veh.z);
  pv.set(M.veh.x, 4.2, M.veh.z).project(X.camera);
  if (pv.z > 1 || d < 7) { mark.style.display = 'none'; return; }
  mark.style.display = '';
  const x = clamp((pv.x * 0.5 + 0.5) * innerWidth, 30, innerWidth - 30), y = clamp((-pv.y * 0.5 + 0.5) * innerHeight, 60, innerHeight - 40);
  mark.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
  mark.querySelector('span').textContent = `${Math.round(d)} m`;
}

// ---------------------------------------------------------------- the end screen
let endEl = null;
export function showEnd(inf) {
  if (!inf) return;
  M.ended = true; M.endInfo = inf; css();
  const me = NET.localId, won = Array.isArray(inf.win) ? inf.win.includes(me) : inf.win === me;
  const G = X.G; if (G && G.state === 'play') { M.froze = true; G.state = 'result'; if (X.keys) X.keys.clear(); if (G.mouse) G.mouse.left = G.mouse.right = false; }
  if (X.SND && X.SND.sting) X.SND.sting(won || inf.team ? 'objective' : 'death');
  if (!endEl) { endEl = document.createElement('div'); endEl.id = 'mmEnd'; document.body.appendChild(endEl); endEl.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; e.stopPropagation(); if (b.dataset.m === 'leave') { endUI(false); if (X.toTitle) X.toTitle(); } else { endUI(false); if (M.froze && X.G.state === 'result' && X.getP() && X.getP().alive) X.G.state = 'play'; M.froze = false; } }); endEl.addEventListener('pointerdown', e => e.stopPropagation()); }
  const I = info(inf.mode), you = won ? (inf.mode === 'infect' ? 'YOU WIN' : 'YOU WIN!') : inf.team ? '' : 'BETTER LUCK NEXT TIME';
  const rows = (inf.rows || []).map((r, i) => `<div class="mmRowE ${r.id === me ? 'me' : ''} ${(Array.isArray(inf.win) ? inf.win.includes(r.id) : inf.win === r.id) ? 'win' : ''}"><i>${r.place ? ordinal(r.place) : i + 1}</i><b>${esc(r.name)}${r.id === me ? ' <small>YOU</small>' : ''}</b><span>${esc(r.a || '')}</span></div>`).join('');
  endEl.innerHTML = `<div class="mmCard ${won ? 'won' : ''}"><small>${I.name} · GAME OVER</small><h2>${esc(inf.title)}</h2>${you ? `<div class="mmYou">${you}</div>` : ''}<p>${esc(inf.sub || '')}</p><div class="mmRows">${rows}</div><div class="mmBtns"><button class="mmB" data-m="stay">KEEP PLAYING</button><button class="mmB go" data-m="leave">LEAVE THE ROOM</button></div></div>`;
  endUI(true);
}
function endUI(on) { if (endEl) endEl.classList.toggle('show', !!on); }
const ordinal = n => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------------------------------------------------------------- the infected: a mark over their heads, a green name
let infTex = null;
const infMk = new Map();   // player id -> sprite
function infTexture() {
  if (infTex) return infTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 10, 64, 64, 62); gr.addColorStop(0, 'rgba(120,255,90,.55)'); gr.addColorStop(1, 'rgba(60,200,40,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#0e1a0b'; g.beginPath(); g.arc(64, 64, 34, 0, 7); g.fill();
  g.fillStyle = '#7df05a';   // the biohazard sign: three crescents and a ring
  for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + k * Math.PI * 2 / 3, cx = 64 + Math.cos(a) * 13, cy = 64 + Math.sin(a) * 13; g.beginPath(); g.arc(cx, cy, 13, 0, 7); g.fill(); }
  g.fillStyle = '#0e1a0b'; for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + k * Math.PI * 2 / 3, cx = 64 + Math.cos(a) * 18, cy = 64 + Math.sin(a) * 18; g.beginPath(); g.arc(cx, cy, 9, 0, 7); g.fill(); }
  g.beginPath(); g.arc(64, 64, 6, 0, 7); g.fill(); g.strokeStyle = '#7df05a'; g.lineWidth = 3; g.beginPath(); g.arc(64, 64, 16, 0, 7); g.stroke();
  g.strokeStyle = '#7df05a'; g.lineWidth = 3; g.beginPath(); g.arc(64, 64, 33, 0, 7); g.stroke();
  infTex = new THREE.CanvasTexture(c); infTex.colorSpace = THREE.SRGBColorSpace; return infTex;
}
function infMarks() {
  const PL = NET._dbg && NET._dbg.PL; if (!PL) return;
  for (const [id, p] of PL) {
    const R = p.R, want = !!R && M.inf.has(id) && !M.ended;
    let sp = infMk.get(id);
    if (want && (!sp || sp.parent !== R.s.pivot)) { if (sp) sp.removeFromParent(); sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: infTexture(), transparent: true, depthWrite: false })); sp.scale.set(0.55, 0.55, 1); sp.position.set(0, 2.55, 0); R.s.pivot.add(sp); infMk.set(id, sp); }
    if (sp) sp.visible = want && R.u.alive;
    if (R && R.tag) R.tag.classList.toggle('mmInf', want);
    if (R && R.u) R.u.zIgnore = want;   /* [content] */
  }
  for (const [id, sp] of infMk) if (!PL.has(id)) { sp.removeFromParent(); infMk.delete(id); }
}
function clearInfMarks() {
  for (const sp of infMk.values()) sp.removeFromParent(); infMk.clear();
  for (const e of document.querySelectorAll('#netTags .ntag.mmInf')) e.classList.remove('mmInf');
}

// ---------------------------------------------------------------- the rescue truck (race): a 6x6 army truck with a canvas back, red crosses,
// amber beacons, its headlights on, and a green smoke flare + a faint light column so you can find it from across town
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function buildTruck(v) {
  const W = X.world, scene = X.scene; if (!W || !scene) return;
  const g = new THREE.Group(); g.position.set(v.x, W.groundY ? Math.max(0, W.groundY(v.x, v.z, 0) || 0) : 0, v.z); g.rotation.y = v.yaw;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const olive = canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#4b5232'; c.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { c.fillStyle = ['#454c2e', '#525a37', '#3f4529', '#5a5a3c'][i & 3]; c.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 2); } c.fillStyle = 'rgba(70,50,30,.35)'; for (let i = 0; i < 18; i++) c.fillRect(Math.random() * w, h - Math.random() * 30, 6 + Math.random() * 20, 2 + Math.random() * 8); });
  const canvasT = canvasTex(256, 128, (c, w, h) => { c.fillStyle = '#6b6a4a'; c.fillRect(0, 0, w, h); for (let i = 0; i < 1600; i++) { c.fillStyle = ['#64633f', '#727152', '#5d5c3e'][i % 3]; c.fillRect(Math.random() * w, Math.random() * h, 2, 1); } c.strokeStyle = 'rgba(40,38,25,.5)'; c.lineWidth = 2; for (let x = 0; x < w; x += 64) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); } });
  const mOl = std({ map: olive, roughness: 0.75, metalness: 0.25 }), mDark = std({ color: 0x1d1f1a, roughness: 0.85, metalness: 0.3 }), mTyre = std({ color: 0x141414, roughness: 0.95 }), mHub = std({ color: 0x3a3d33, roughness: 0.6, metalness: 0.5 });
  const mGlass = std({ color: 0x1b2833, roughness: 0.15, metalness: 0.6, emissive: 0x0a1218 }), mCanv = std({ map: canvasT, roughness: 1, side: THREE.DoubleSide }), mChrome = std({ color: 0xb8bcc0, roughness: 0.3, metalness: 0.9 });
  const mHead = new THREE.MeshBasicMaterial({ color: 0xfff6d8 }), mTail = new THREE.MeshBasicMaterial({ color: 0xc81e14 });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = !C.mobile; m.receiveShadow = true; g.add(m); return m; };
  const box = (w, h, d, mat, x, y, z, rx = 0) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx);
  // the chassis, the cab, the bonnet, the grille, the bumper, the lights
  box(1.5, 0.28, 6.9, mDark, 0, 0.78, -0.2);
  box(2.4, 1.45, 1.85, mOl, 0, 1.78, 2.3); box(2.46, 0.12, 1.95, mDark, 0, 2.55, 2.3);
  box(2.2, 0.62, 0.05, mGlass, 0, 2.05, 3.24, -0.12); for (const s of [-1, 1]) box(0.04, 0.55, 1.0, mGlass, s * 1.215, 2.05, 2.45);
  box(2.3, 0.9, 1.35, mOl, 0, 1.38, 3.9); box(2.3, 0.08, 1.35, mOl, 0, 1.86, 3.9);
  const grille = canvasTex(128, 64, (c, w, h) => { c.fillStyle = '#16180f'; c.fillRect(0, 0, w, h); c.fillStyle = '#3b402a'; for (let x = 6; x < w - 4; x += 10) c.fillRect(x, 6, 5, h - 12); });
  box(1.5, 0.7, 0.04, std({ map: grille, roughness: 0.7, metalness: 0.4 }), 0, 1.36, 4.59);
  box(2.55, 0.28, 0.3, mDark, 0, 0.82, 4.72);
  for (const s of [-1, 1]) { const h = add(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 14), mHead, s * 0.92, 1.42, 4.6, Math.PI / 2); h.castShadow = false; box(0.34, 0.34, 0.06, mDark, s * 0.92, 1.42, 4.56); }
  for (const s of [-1, 1]) { box(0.06, 0.32, 0.22, mDark, s * 1.32, 2.2, 3.1); box(0.04, 0.26, 0.18, mChrome, s * 1.35, 2.2, 3.1); }   // mirrors
  add(new THREE.CylinderGeometry(0.07, 0.07, 1.5, 8), mDark, 1.05, 2.4, 1.3);   // the exhaust stack
  // the bed with its canvas tilt (hoops underneath), the tailgate, the tail lights
  box(2.45, 0.22, 4.3, mOl, 0, 1.12, -0.95); for (const s of [-1, 1]) box(0.08, 0.55, 4.3, mOl, s * 1.2, 1.5, -0.95); box(2.45, 0.55, 0.08, mOl, 0, 1.5, -3.08);
  { const cover = add(new THREE.CylinderGeometry(1.24, 1.24, 4.3, 16, 1, true, Math.PI / 2, Math.PI), mCanv, 0, 1.78, -0.95, Math.PI / 2, 0, 0); cover.scale.set(1, 1, 0.85); }
  for (const s of [-1, 1]) box(0.04, 0.95, 4.3, mCanv, s * 1.24, 1.73, -0.95);
  for (const z of [-3.05, -1.65, -0.25, 1.15]) { const t = add(new THREE.TorusGeometry(1.25, 0.035, 4, 16, Math.PI), mDark, 0, 1.78, z, 0, 0, 0); t.scale.set(1, 0.85, 1); }
  const cross = canvasTex(256, 128, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#f2efe6'; c.fillRect(70, 10, 116, 82); c.fillStyle = '#c3161c'; c.fillRect(116, 18, 24, 66); c.fillRect(86, 39, 84, 24); c.fillStyle = '#f2efe6'; c.font = 'bold 26px Oswald, sans-serif'; c.textAlign = 'center'; c.fillText('RESCUE', 128, 122); });
  { const mc = new THREE.MeshStandardMaterial({ map: cross, transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const s of [-1, 1]) { const m = add(new THREE.PlaneGeometry(1.6, 0.8), mc, s * 1.28, 1.78, -0.95, 0, s * Math.PI / 2, 0); m.castShadow = false; }
    for (const s of [-1, 1]) { const m = add(new THREE.PlaneGeometry(0.8, 0.4), mc, s * 1.205, 1.55, 2.05, 0, s * Math.PI / 2, 0); m.castShadow = false; } }
  for (const s of [-1, 1]) { const t = box(0.18, 0.1, 0.04, mTail, s * 1.0, 1.0, -3.13); t.castShadow = false; }
  // six wheels, mud guards, the steps up to the cab
  const tyreG = new THREE.CylinderGeometry(0.55, 0.55, 0.42, 20), hubG = new THREE.CylinderGeometry(0.28, 0.28, 0.44, 10), nutG = new THREE.CylinderGeometry(0.1, 0.1, 0.46, 6);
  for (const z of [3.65, -0.35, -1.85]) for (const s of [-1, 1]) { add(tyreG, mTyre, s * 1.08, 0.55, z, 0, 0, Math.PI / 2); add(hubG, mHub, s * 1.09, 0.55, z, 0, 0, Math.PI / 2); add(nutG, mDark, s * 1.1, 0.55, z, 0, 0, Math.PI / 2); }
  for (const s of [-1, 1]) { box(0.5, 0.06, 1.3, mDark, s * 1.08, 1.18, 3.65); box(0.5, 0.06, 2.8, mDark, s * 1.08, 1.0, -1.1); box(0.42, 0.05, 0.3, mDark, s * 1.28, 0.75, 2.6); }
  // the beacons (flash amber), the smoke flare on the ground beside it and the light column
  const mBeac = new THREE.MeshBasicMaterial({ color: 0xffa020 }), beacons = [];
  for (const s of [-1, 1]) { beacons.push(add(new THREE.CylinderGeometry(0.1, 0.12, 0.18, 12), mBeac, s * 0.85, 2.7, 2.3)); }
  const col = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.6, 70, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0x5cff7a, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
  col.position.set(-3.2, 35, -1); g.add(col);
  const puffTex = canvasTex(64, 64, (c) => { const gr = c.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(150,255,160,.9)'); gr.addColorStop(0.6, 'rgba(90,200,110,.45)'); gr.addColorStop(1, 'rgba(60,160,80,0)'); c.fillStyle = gr; c.fillRect(0, 0, 64, 64); });
  const puffs = []; const N = C.mobile ? 7 : 14;
  for (let i = 0; i < N; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0.8 })); sp.userData.t = i / N; g.add(sp); puffs.push(sp); }
  add(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 8), new THREE.MeshBasicMaterial({ color: 0xff3020 }), -3.2, 0.15, -1);   // the flare itself
  scene.add(g);
  const light = new THREE.PointLight(0xffa030, 0, 14, 1.6); light.position.set(v.x, 3, v.z);
  try { W.addLight(light); } catch { }
  let box2 = null; try { box2 = W.solid(v.x, v.z, 1.3, 3.95, v.yaw, 3.0, 'metal'); if (W.moveBox) W.moveBox(box2, v.x, v.z, v.yaw); } catch { }
  M.truck = { g, beacons, puffs, light, box: box2, col, t: 0 };
}
function truckTick(dt) {
  const T = M.truck; T.t += dt;
  const on = (T.t * 2.2) % 1 < 0.5;
  T.beacons[0].material.color.setHex(on ? 0xffb030 : 0x4a2a08); T.beacons[1].material.color.setHex(on ? 0x4a2a08 : 0xffb030);
  T.light.intensity = on ? 5 : 2.5;
  for (const sp of T.puffs) { const k = (sp.userData.t + T.t * 0.11) % 1; sp.position.set(-3.2 + Math.sin(k * 9 + sp.userData.t * 20) * k * 1.6 + k * 2.5, 0.4 + k * 12, -1 + Math.cos(k * 7) * k * 1.2); const s = 0.8 + k * 5; sp.scale.set(s, s, 1); sp.material.opacity = 0.75 * (1 - k) * Math.min(1, k * 8); }
}
function dropTruck() {
  const T = M.truck; if (!T) return; M.truck = null;
  T.g.removeFromParent(); T.light.intensity = 0; if (T.light.parent) T.light.removeFromParent();
  if (T.box) T.box.off = true;
}

// ---------------------------------------------------------------- styles
function css() {
  if (document.getElementById('mmCss')) return;
  const st = document.createElement('style'); st.id = 'mmCss';
  st.textContent = `
  #mmHud { position: fixed; left: 50%; transform: translateX(-50%); top: 128px; z-index: 9; pointer-events: none; text-align: center; font-family: 'Oswald', sans-serif; color: #ece6d8;
    background: linear-gradient(180deg, rgba(12,12,11,.72), rgba(12,12,11,.5)); border-top: 2px solid #a8221a; padding: 5px 18px 7px; min-width: 190px; max-width: 46vw; text-shadow: 0 1px 2px #000; border-radius: 0 0 3px 3px; }
  #mmHud small { display: block; font-size: 10px; letter-spacing: .34em; color: #e8b04a; }
  #mmHud .mmRow { display: flex; align-items: center; justify-content: center; gap: 8px; }
  #mmHud b { display: block; font: 400 30px/1.02 'Bebas Neue', 'Oswald', sans-serif; letter-spacing: .08em; }
  #mmHud span { display: block; font-size: 12px; letter-spacing: .08em; color: #d6cfbe; }
  #mmHud em { display: block; font-style: normal; font-size: 10.5px; letter-spacing: .16em; color: #9b9486; margin-top: 1px; }
  #mmHud .mmArrow { width: 26px; height: 26px; color: #5cff7a; filter: drop-shadow(0 0 3px rgba(0,0,0,.8)); display: inline-block; }
  #mmHud .mmArrow svg { width: 100%; height: 100%; }
  #mmHud.good b { color: #a8e890; } #mmHud.bad b { color: #ff7a5c; }
  #mmHud.inf { border-top-color: #5cd04a; } #mmHud.inf em { color: #8fe36a; }
  #mmHud.touch { padding: 2px 12px 4px; min-width: 150px; max-width: 44vw; }
  #mmHud.touch { display: flex; flex-wrap: wrap; justify-content: center; align-items: baseline; column-gap: 8px; }
  body.mmTouch #netPill { display: none !important; }
  #mmHud.touch small { display: none; } #mmHud.touch b { font-size: 19px; } #mmHud.touch span { font-size: 10.5px; } #mmHud.touch em { font-size: 9px; flex-basis: 100%; }
  #mmHud .mmRow { transition: none; } #mmHud { transition: opacity .25s; }
  #mmHud.mmNarrow { transform: none; min-width: 0; padding: 2px 6px 3px; } #mmHud.mmNarrow em { display: none; } #mmHud.mmNarrow b { font-size: 17px; } #mmHud.mmNarrow span { font-size: 9.5px; letter-spacing: .03em; } #mmHud.mmNarrow .mmArrow { width: 20px; height: 20px; }
  #mmVig { position: fixed; inset: 0; pointer-events: none; z-index: 5; opacity: 0; transition: opacity .6s; box-shadow: inset 0 0 160px 30px rgba(60,190,50,.42); }
  #mmMark { position: fixed; left: 0; top: 0; z-index: 6; pointer-events: none; display: none; text-align: center; font-family: 'Oswald', sans-serif; color: #dfffe4; text-shadow: 0 1px 2px #000; will-change: transform; }
  #mmMark svg { display: block; margin: 0 auto; width: 26px; height: 26px; filter: drop-shadow(0 0 4px rgba(60,255,110,.7)); }
  #mmMark b { display: block; font: 400 15px 'Bebas Neue', sans-serif; letter-spacing: .18em; } #mmMark span { font-size: 11px; letter-spacing: .1em; }
  #netTags .ntag.mmInf b { color: #8fe36a !important; }
  #netTags .ntag.mmInf b::after { content: 'INFECTED'; display: block; width: 100%; font: 10px 'Oswald', sans-serif; letter-spacing: .25em; color: #8fe36a; }
  #mmEnd { position: fixed; inset: 0; z-index: 60; display: none; align-items: center; justify-content: center; background: radial-gradient(ellipse at center, rgba(10,8,8,.55), rgba(0,0,0,.86)); font-family: 'Oswald', sans-serif; color: #ece6d8; padding: max(12px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); box-sizing: border-box; }
  #mmEnd.show { display: flex; }
  #mmEnd .mmCard { width: min(520px, 100%); max-height: 100%; overflow-y: auto; background: rgba(16,15,14,.94); border-top: 3px solid #a8221a; padding: 18px 22px 16px; box-shadow: 0 20px 60px rgba(0,0,0,.6); text-align: center; box-sizing: border-box; -webkit-overflow-scrolling: touch; }
  #mmEnd .mmCard.won { border-top-color: #e8b04a; }
  #mmEnd small { display: block; font-size: 11px; letter-spacing: .34em; color: #9b9486; }
  #mmEnd h2 { margin: 4px 0 0; font: 400 46px/1 'Bebas Neue', sans-serif; letter-spacing: .06em; color: #f2ead6; overflow-wrap: anywhere; }
  #mmEnd .mmCard.won h2 { color: #f0c860; text-shadow: 0 0 18px rgba(240,200,96,.35); }
  #mmEnd .mmYou { font: 400 20px 'Bebas Neue', sans-serif; letter-spacing: .3em; color: #c9c2b2; margin-top: 2px; }
  #mmEnd .mmCard.won .mmYou { color: #e8b04a; }
  #mmEnd p { margin: 6px 0 12px; font-size: 13px; color: #c9c2b2; letter-spacing: .04em; }
  #mmEnd .mmRows { display: grid; gap: 4px; text-align: left; margin-bottom: 14px; }
  #mmEnd .mmRowE { display: grid; grid-template-columns: 44px 1fr auto; align-items: center; gap: 8px; background: rgba(255,255,255,.04); padding: 6px 10px; border-left: 2px solid transparent; }
  #mmEnd .mmRowE i { font: 400 20px 'Bebas Neue', sans-serif; color: #9b9486; font-style: normal; letter-spacing: .05em; }
  #mmEnd .mmRowE b { font-weight: 400; font-size: 15px; letter-spacing: .05em; overflow-wrap: anywhere; } #mmEnd .mmRowE b small { display: inline; font-size: 9px; color: #e8b04a; letter-spacing: .2em; margin-left: 6px; }
  #mmEnd .mmRowE span { font-size: 12px; color: #c9c2b2; letter-spacing: .06em; text-align: right; }
  #mmEnd .mmRowE.win { border-left-color: #e8b04a; background: rgba(232,176,74,.1); } #mmEnd .mmRowE.win i { color: #e8b04a; }
  #mmEnd .mmRowE.me b { color: #fff; }
  #mmEnd .mmBtns { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
  #mmEnd .mmB { background: rgba(14,13,12,.8); border: 1px solid rgba(255,255,255,.25); color: #ece6d8; font: 14px 'Oswald', sans-serif; letter-spacing: .18em; padding: 11px 18px; min-height: 44px; border-radius: 3px; cursor: pointer; touch-action: manipulation; }
  #mmEnd .mmB:hover { border-color: #d8c27a; } #mmEnd .mmB.go { border-color: #c62a1e; background: rgba(198,42,30,.6); }
  @media (max-height: 460px) { #mmEnd h2 { font-size: 34px; } #mmEnd .mmCard { padding: 12px 16px; } #mmEnd p { margin: 4px 0 8px; } #mmEnd .mmRowE { padding: 4px 10px; } }
  `;
  document.head.appendChild(st);
}
