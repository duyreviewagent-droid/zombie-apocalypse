// mpmodes.js — [content] online game modes. The host picks one in the room panel (GAME MODE, net.js OPT_UI 'mode'):
//   story   — STORY CO-OP: the normal game (this file does nothing)
//   waves   — SURVIVAL WAVES: endless waves of the dead, each one bigger, faster and tougher; how long can you last?
//   lastone — LAST ONE STANDING: everybody against everybody (2 lives each), the dead roam too; the last one up wins
//   infect  — INFECTION: one player starts infected (fists only, tougher, hits hard); anyone who goes down turns.
//             Survive the clock and the survivors win; turn everybody and the infected win
//   race    — RACE TO RESCUE: a rescue truck waits somewhere on the map (a green smoke flare marks it); first one
//             there wins
//   radio   — HOLD THE RADIO: two teams (blue / red, picked for you) fight over a radio mast; the team that holds it
//             scores every second; first to RADIO_WIN wins. The dead are drawn to the mast's noise
//   escort  — ESCORT THE MEDIC: a paramedic (one of the townspeople, people.js) walks to a rescue truck; keep the dead
//             off him. He waits when nobody's near and patches you up when you stand by him
//   hunt    — SCAVENGER HUNT: 10 rare finds (a gold watch, a teddy bear, a ruby…) hidden round the map; walk over one
//             to grab it. Most finds when the clock runs out wins. The dead are out as usual
// Every mode: a HUD under the clock (wave / players left / timer / distance) and an end screen with the standings.
// The host's game is in charge (it runs the dead and decides the end); everything goes over net.js events
// ('mm' events; the host's 1 Hz 'st' packet carries the whole mode state, so a new host after a hand-off carries on).
// mplobby.js starts this (init) and it runs on its own animation frame: no hooks in main.js.
import * as THREE from 'three';
import * as NET from './net.js';
import { Z, wake } from './zombies.js';
import { C } from './state.js';
import * as PEOPLE from './people.js';   // [content] ESCORT: the medic is one of the townspeople (its public API + one hook in think())
import * as LOOKS from './looks.js';

export const MODES = {
  story: { name: 'STORY CO-OP', line: 'Play the story together' },
  waves: { name: 'SURVIVAL WAVES', line: 'Endless waves, each one harder — survive as long as you can' },
  lastone: { name: 'LAST ONE STANDING', line: 'Everybody against everybody (2 lives each) — and the dead roam too' },
  infect: { name: 'INFECTION', line: 'One player starts infected. Go down and you turn. The last human wins' },
  race: { name: 'RACE TO RESCUE', line: 'A rescue truck is waiting somewhere — first one there wins' },
  radio: { name: 'HOLD THE RADIO', line: 'Blue vs red: take the radio mast and hold it — the dead want it too' },
  escort: { name: 'ESCORT THE MEDIC', line: 'Walk the medic to the rescue truck — keep the dead off him' },
  hunt: { name: 'SCAVENGER HUNT', line: '10 rare finds hidden round town — grab the most before time runs out' },
};
// rules a mode needs (applied to the game's settings on every device, and shown on the host's buttons in the room)
const FORCE = {
  waves: { pvp: 0, zmul: 0.5 },
  lastone: { pvp: 1, ff: 1, lives: 1 },
  infect: { pvp: 1, ff: 1, lives: 0, zmul: 0.5 },
  race: { spawn: 'group' },
  radio: { pvp: 1, ff: 1, lives: 0 },
  escort: { pvp: 0, spawn: 'group' },
  hunt: { pvp: 0, spawn: 'group' },
};
const RADIO_R = 7, RADIO_WIN = 120, RADIO_CAP = 4;   // radio: the ring's radius, the points to win, seconds to take it
const HUNT_TIME = 300, HUNT_N = 10;                   // hunt: the clock, how many finds
const ESC_TIME = 720;                                 // escort: the medic has to make it in this long
const TEAM = [{ name: 'BLUE', col: '#4aa3ff', hex: 0x3a8cff }, { name: 'RED', col: '#ff5a48', hex: 0xff3a2a }];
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
  teams: {}, ts: [0, 0], own: -1, cap: [0, 0], contest: false, mast: null, mastObj: null, inZ: {},
  medI: -1, medHp: 1, medPos: null, medSt: '', medU: null, medObj: null, path: null, items: null, got: {}, itemObj: null, healT: 0,
};
function reset(id, key) {
  dropTruck(); clearInfMarks(); dropExtras();
  Object.assign(M, { on: true, id, key, t: 0, ready: false, ended: false, endInfo: null, stT: 0, scT: 0, chkT: 0, prevState: '', wave: 0, phase: 'wait', queue: 0, left: 0, next: 0, spawnT: 0, aimT: 0, waitT: 0, allDownT: 0,
    inf: new Set(), out: new Set(), order: [], pz: null, tl: INF_TIME, infBy: {}, td: {}, kills: {}, dist: {}, names: {}, veh: null, arrived: false, lastPvp: null, selfInf: false, selfOut: false, startN: 0, announced: false, bossW: 0, hostT: null, froze: false,
    teams: {}, ts: [0, 0], own: -1, cap: [0, 0], contest: false, mast: null, inZ: {}, medI: -1, medHp: 1, medPos: null, medSt: '', path: null, items: null, got: {}, healT: 0, zT: 0 });
  hud(true); endUI(false);
}
function stop() {
  M.on = false; dropTruck(); clearInfMarks(); dropExtras(); try { const Z = ZA(); if (Z && Z.P) Z.P.zIgnore = false; for (const u of NET.proxies()) u.zIgnore = false; } catch { }   /* [content] */ hud(false); endUI(false);
  if (vig) vig.style.opacity = '0';
}

export function init(ctx) {
  if (X) return;
  X = ctx.X; CHAT = ctx.CHAT;
  NET.on('event', onNet);
  let last = 0, err = 0;
  const loop = t => { requestAnimationFrame(loop); const dt = Math.min(0.1, last ? (t - last) / 1000 : 0.016); last = t; try { tick(dt); } catch (e) { if (err++ < 3) console.error('[mpmodes]', e); } };
  requestAnimationFrame(loop);
  if (window.ZA) window.ZA.MODES = { M, tick, modeNow, MODES, showEnd, teamOf };   /* (tests) */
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
  if (id === 'radio') radioLocal(dt, P);
  if (id === 'escort') escortLocal(dt, P);
  if (id === 'hunt') huntLocal(dt, P);
  hudTick(dt);
}
function announce() {
  const I = info(M.id), sub = { waves: 'The first wave is coming', lastone: 'Last one standing wins · 2 lives each', infect: 'One of you is already infected…', race: 'Find the rescue truck — follow the green smoke', radio: `You're on the ${TEAM[teamOf(NET.localId)].name} team — take the radio mast`, escort: 'Stay with the medic — get him to the rescue truck', hunt: `${HUNT_N} rare finds are hidden round town — go!` }[M.id] || '';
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
    if (M.id === 'radio' && teamOf(from) === teamOf(me)) { d.type = 'mmNoPvp'; return; }   /* your own team can't hurt you */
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
    case 'mast': if (!M.mast && e.x != null) M.mast = { x: e.x, z: e.z }; break;
    case 'items': if (!M.items && Array.isArray(e.l)) M.items = e.l; break;
    case 'grab': if (NET.isHost() && M.id === 'hunt' && !M.ended) grant(e.i, from); break;
    case 'got': gotItem(e.i, e.id); break;
    case 'say': if (e.t) medSays(e.t); break;
    case 'own': if (from === NET.hostId()) ownNotice(e.o); break;
  }
}
function applySt(e) {
  if (e.key !== M.key) return;
  M.wave = e.w; M.phase = e.ph; M.left = e.l; M.next = e.nx; M.tl = e.tl; M.pz = e.pz; M.hostT = e.t;
  M.inf = new Set(e.inf || []); M.out = new Set(e.out || []); if (e.ord) M.order = e.ord;
  if (M.selfInf) M.inf.add(NET.localId); if (M.selfOut) M.out.add(NET.localId);
  if (e.veh && !M.veh) M.veh = e.veh;
  if (e.tm) M.teams = e.tm; if (e.tsc) M.ts = e.tsc; if (e.ow != null) M.own = e.ow; if (e.cp) M.cap = e.cp; M.contest = !!e.ct; if (e.iz) M.inZ = e.iz;
  if (e.ms && !M.mast) M.mast = e.ms;
  if (e.mi != null) M.medI = e.mi; if (e.mh != null) M.medHp = e.mh; if (e.mp) M.medPos = e.mp; if (e.mst) M.medSt = e.mst;
  if (e.it && !M.items) M.items = e.it; if (e.gt) for (const k in e.gt) if (M.got[k] == null) gotItem(+k, e.gt[k], true);
}
function hostSt() {
  send({ a: 'st', key: M.key, w: M.wave, ph: M.phase, l: M.left, nx: Math.ceil(M.next), tl: Math.ceil(M.tl), pz: M.pz, t: Math.round(M.t), inf: [...M.inf], out: [...M.out], ord: M.order, veh: M.veh,
    ...(M.id === 'radio' ? { tm: M.teams, tsc: M.ts.map(v => Math.floor(v)), ow: M.own, cp: M.cap.map(v => Math.round(v * 10) / 10), ct: M.contest ? 1 : 0, ms: M.mast, iz: roundMap(M.inZ) } : {}),
    ...(M.id === 'escort' ? { mi: M.medI, mh: Math.round(M.medHp * 100) / 100, mp: M.medPos, mst: M.medSt } : {}),
    ...(M.id === 'hunt' ? { it: M.items, gt: M.got } : {}) });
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
  else if (M.id === 'radio') hostRadio(dt, P, list);
  else if (M.id === 'escort') hostEscort(dt, P, list);
  else if (M.id === 'hunt') hostHunt(dt, P, list);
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
    mark = document.createElement('div'); mark.id = 'mmMark'; mark.innerHTML = `<svg viewBox="0 0 24 24"><path d="M12 22 L3 9 A9 9 0 1 1 21 9 Z" fill="#3fd06a" stroke="#0b2a12" stroke-width="1.2"/><path class="mmIc" d="M8 9.5 h8 M12 5.5 v8" stroke="#fff" stroke-width="2.4" fill="none"/></svg><b>RESCUE</b><span></span>`;
    document.body.appendChild(mark);
  }
  H.style.display = ''; H.classList.toggle('touch', !!(X && X.touch)); document.body.classList.toggle('mmTouch', !!(X && X.touch));
}
function hudTick(dt) {
  if (!H || !M.on) return;
  M.tgt = target(); markTick();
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
  } else if (M.id === 'radio') {
    const mt = teamOf(me), a = Math.floor(M.ts[0]), b = Math.floor(M.ts[1]);
    big = `BLUE ${a} · RED ${b}`;
    if (!M.mast) sub = 'Finding the radio mast…';
    else if (M.contest) { sub = 'MAST CONTESTED — clear them out'; cls = 'warn'; }
    else if (M.own >= 0) sub = `${TEAM[M.own].name} holds the mast${M.cap[1 - M.own] > 0.2 ? ` · ${TEAM[1 - M.own].name} taking it ${Math.round(M.cap[1 - M.own] / RADIO_CAP * 100)}%` : ''}`;
    else { const k = M.cap[0] >= M.cap[1] ? 0 : 1; sub = M.cap[k] > 0.2 ? `${TEAM[k].name} taking the mast ${Math.round(M.cap[k] / RADIO_CAP * 100)}%` : 'Nobody holds the mast — take it!'; }
    meT = `YOU: ${TEAM[mt].name} TEAM · first to ${RADIO_WIN}`; cls += ' t' + mt; arrow = !!M.tgt;
  } else if (M.id === 'escort') {
    const P = X.getP(), mp = medicPos();
    if (M.medI < 0 || !mp) { big = 'THE MEDIC'; sub = 'Finding the medic…'; }
    else {
      const dE = M.veh ? Math.round(Math.hypot(mp.x - M.veh.x, mp.z - M.veh.z)) : null, dM = Math.round(Math.hypot(P.s.pos.x - mp.x, P.s.pos.z - mp.z));
      big = dE != null ? `${dE} m TO GO` : 'THE MEDIC'; const hp = Math.round(M.medHp * 100);
      sub = `Medic ${hp}% · ${M.medSt === 'wait' ? 'waiting for you' : M.medSt === 'danger' ? 'UNDER ATTACK!' : 'walking'}${dM > 14 ? ` · he's ${dM} m away` : ''}`;
      if (M.medHp < 0.35 || M.medSt === 'danger') cls = 'bad';
    }
    meT = `${M.kills[me] || 0} kills · ${clock(Math.max(0, ESC_TIME - (M.hostT ?? M.t)))} left`; arrow = !!M.tgt;
  } else if (M.id === 'hunt') {
    const mine = huntCount(me), left = M.items ? M.items.length - Object.keys(M.got).length : HUNT_N;
    big = `${mine} FOUND`; sub = M.items ? `${left} left · ${clock(Math.max(0, HUNT_TIME - (M.hostT ?? M.t)))}` : 'Hiding the finds…';
    const ld = huntLeader(); meT = ld && ld.n > 0 ? (ld.id === me ? `YOU LEAD with ${ld.n}` : `${nm(ld.id)} leads with ${ld.n}`) : 'Walk over a find to grab it'; arrow = !!M.tgt;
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
  if (arrow) { const T = M.tgt || M.veh, P = X.getP(), cam = X.camera, f = V(); cam.getWorldDirection(f); const a = Math.atan2(T.x - P.s.pos.x, T.z - P.s.pos.z) - Math.atan2(f.x, f.z); ar.style.transform = `rotate(${(-a * 180 / Math.PI).toFixed(1)}deg)`; }
}
// [content] where the HUD's arrow and the on-screen marker point: { x, z, y, label, col }
function target() {
  if (M.ended || !M.ready) return null;
  const P = X.getP(); if (!P) return null;
  if (M.id === 'race') return M.veh ? { x: M.veh.x, z: M.veh.z, y: 4.2, label: 'RESCUE', col: '#3fd06a', near: 7 } : null;
  if (M.id === 'radio') return M.mast ? { x: M.mast.x, z: M.mast.z, y: 13.5, label: 'RADIO', col: M.own >= 0 ? TEAM[M.own].col : '#e8b04a', near: RADIO_R - 1 } : null;
  if (M.id === 'escort') {
    const mp = medicPos(); if (!mp) return null;
    if (Math.hypot(P.s.pos.x - mp.x, P.s.pos.z - mp.z) > 16 || !M.veh) return { x: mp.x, z: mp.z, y: 2.7, label: 'MEDIC', col: '#ff5a48', near: 5 };
    return { x: M.veh.x, z: M.veh.z, y: 4.2, label: 'RESCUE', col: '#3fd06a', near: 7 };
  }
  if (M.id === 'hunt') {
    if (!M.items) return null; let best = null, bd = 1e9;
    M.items.forEach((it, i) => { if (M.got[i] != null) return; const d = Math.hypot(P.s.pos.x - it[0], P.s.pos.z - it[1]); if (d < bd) { bd = d; best = it; } });
    return best ? { x: best[0], z: best[1], y: 1.6, label: 'FIND', col: '#f0c860', near: 3 } : null;
  }
  return null;
}
const pv = V();
let markK = '';
function markTick() {
  if (!mark) return;
  const T = M.tgt;
  if (!T || M.ended) { mark.style.display = 'none'; return; }
  const P = X.getP(), d = Math.hypot(P.s.pos.x - T.x, P.s.pos.z - T.z);
  if (markK !== T.label + T.col) { markK = T.label + T.col; mark.querySelector('b').textContent = T.label; mark.querySelector('path').setAttribute('fill', T.col); mark.style.color = T.col; mark.querySelector('.mmIc').style.display = T.label === 'RESCUE' || T.label === 'MEDIC' ? '' : 'none'; }
  pv.set(T.x, T.y, T.z).project(X.camera);
  if (pv.z > 1 || d < T.near) { mark.style.display = 'none'; return; }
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

// ================================================================ [content] HOLD THE RADIO / ESCORT THE MEDIC / SCAVENGER HUNT
const r1 = v => Math.round(v * 10) / 10;
function roundMap(o) { const r = {}; for (const k in o) r[k] = Math.round(o[k]); return r; }
// the teams: the host's pick (carried in 'st'); before that (and in the room) every other player by id, blue first
export function teamOf(id) {
  if (M.on && M.teams && M.teams[id] != null) return M.teams[id];
  const ids = NET.players().map(p => p.id).sort((a, b) => a - b), i = ids.indexOf(id);
  return i < 0 ? 0 : i % 2;
}
export const teamInfo = t => TEAM[t] || TEAM[0];
const posOf = (p, P) => (p.me ? (P ? P.s.pos : null) : p.pos);
// one of the mode's dead, somewhere out of sight round (tx, tz), sent at it
function spawnNear(tx, tz, P, o = {}) {
  let u = Z.pool.find(z => !z.active && !z.dale);
  if (!u && X.makeZombie && Z.pool.length < (C.mobile ? 60 : 120)) u = X.makeZombie();
  if (!u) return false;
  const W = X.world, L = livingUnits(P);
  for (let k = 0; k < 24; k++) {
    const a = Math.random() * Math.PI * 2, r = rnd(o.r0 || 24, o.r1 || 38), x = tx + Math.cos(a) * r, z = tz + Math.sin(a) * r;
    if (!W.walkable(x, z)) continue;
    if (W.houseAt && W.houseAt(x, z, 0)) continue;
    if (W.roofY && W.roofY(x, z) !== null) continue;
    if (W.groundY && Math.abs(W.groundY(x, z, 0)) > 1.5) continue;
    if (L.some(q => Math.hypot(q.s.pos.x - x, q.s.pos.z - z) < 18)) continue;
    wake(u, x, z, { yaw: Math.atan2(tx - x, tz - z), state: 'investigate', runner: Math.random() < (o.run ?? 0.2), hp: rnd(80, 110) });
    u.z.goal = V(tx + rnd(-2, 2), 0, tz + rnd(-2, 2)); u.z.t = 30; u.waveK = M.key;
    return true;
  }
  return false;
}
function aimDead(tx, tz) { for (const u of waveUnits()) { if (u.z.state === 'chase' || u.z.state === 'feed') continue; u.z.state = 'investigate'; u.z.goal = V(tx + rnd(-2.5, 2.5), 0, tz + rnd(-2.5, 2.5)); u.z.t = 30; } }
function dropExtras() {
  if (M.mastObj) { const O = M.mastObj; M.mastObj = null; O.g.removeFromParent(); O.light.intensity = 0; if (O.light.parent) O.light.removeFromParent(); for (const b of O.boxes) b.off = true; }
  undressMedic();
  if (M.itemObj) { for (const o of M.itemObj) o.g.removeFromParent(); M.itemObj = null; }
  for (const e of document.querySelectorAll('#netTags .ntag.mmTA, #netTags .ntag.mmTB')) e.classList.remove('mmTA', 'mmTB');
  huntPend.clear();
}

// ---------------------------------------------------------------- HOLD THE RADIO (host)
function hostRadio(dt, P, list) {
  // the teams: everyone at the start by id (blue, red, blue…); anyone who joins later goes to the smaller side
  const ids = list.map(p => p.id).sort((a, b) => a - b);
  if (!Object.keys(M.teams).length) { ids.forEach((id, i) => { M.teams[id] = i % 2; }); hostSt(); }
  for (const id of ids) if (M.teams[id] == null) { const n = [0, 0]; for (const j of ids) if (M.teams[j] != null) n[M.teams[j]]++; M.teams[id] = n[0] <= n[1] ? 0 : 1; hostSt(); }
  if (!M.mast) {
    M.waitT += dt; if (M.waitT < 1.5) return;
    const sp = pickMast(P, list); if (!sp) { M.waitT = 0; return; }
    M.mast = sp; sendSticky({ a: 'mast', ...sp }); hostSt(); return;
  }
  // who's in the ring
  const n = [0, 0];
  for (const p of list) { if (!p.alive) continue; const q = posOf(p, P); if (!q) continue; if (Math.hypot(q.x - M.mast.x, q.z - M.mast.z) < RADIO_R) { n[teamOf(p.id)]++; M.inZ[p.id] = (M.inZ[p.id] || 0) + dt; } }
  M.contest = n[0] > 0 && n[1] > 0;
  if (!M.contest) {
    for (const t of [0, 1]) if (n[t] > 0 && M.own !== t) {
      M.cap[t] += dt * (1 + 0.35 * (n[t] - 1)); M.cap[1 - t] = Math.max(0, M.cap[1 - t] - dt);
      if (M.cap[t] >= RADIO_CAP) { M.own = t; M.cap = [0, 0]; hostSt(); send({ a: 'own', o: t }); ownNotice(t); }
    }
    if (!n[0] && !n[1]) { M.cap[0] = Math.max(0, M.cap[0] - dt * 0.5); M.cap[1] = Math.max(0, M.cap[1] - dt * 0.5); }
    if (M.own >= 0) M.ts[M.own] += dt * (n[M.own] > 0 ? 2 : 1);   // points every second it's yours (double while you stand on it)
  }
  if (M.ts[0] >= RADIO_WIN || M.ts[1] >= RADIO_WIN) { endRadio(M.ts[0] >= M.ts[1] ? 0 : 1); return; }
  // the mast's hum draws the dead
  if ((M.zT -= dt) <= 0) { M.zT = C.mobile ? 7 : 5; if (waveUnits().length < (C.mobile ? 7 : 12)) spawnNear(M.mast.x, M.mast.z, P, { run: 0.25 }); }
  if ((M.aimT -= dt) <= 0) { M.aimT = 3; aimDead(M.mast.x, M.mast.z); }
}
function pickMast(P, list) {
  const R = MPm() && MPm()._opt && MPm()._opt.randomSpot; if (!R) return null;
  const s = NET.settings() || {}, W = X.world, ps = list.map(p => posOf(p, P)).filter(Boolean); if (!ps.length) ps.push(P.s.pos);
  let best = null, bs = 1e9;
  for (let i = 0; i < 12; i++) {
    const sp = R(((s.seed || 1) * 11 + 5) | 0, i); if (!sp) continue;
    let open = 0; for (let k = 0; k < 8; k++) for (const r of [3, 5.5]) if (W.walkable(sp.x + Math.sin(k * 0.785) * r, sp.z + Math.cos(k * 0.785) * r)) open++;
    if (open < 12) continue;
    const far = Math.max(...ps.map(p => Math.hypot(p.x - sp.x, p.z - sp.z)));
    if (far < bs) { bs = far; best = sp; }
  }
  return best ? { x: r1(best.x), z: r1(best.z) } : null;
}
function ownNotice(t) {
  const mine = teamOf(NET.localId) === t;
  if (X.bigText) X.bigText(`${TEAM[t].name} TEAM HAS THE RADIO`, mine ? 'Hold it — the points are rolling in' : 'Take it back!', 2.6);
  if (X.SND && X.SND.sting) X.SND.sting(mine ? 'objective' : 'spotted');
  if (CHAT && CHAT.system) CHAT.system(`${TEAM[t].name} team took the radio mast`);
}
function endRadio(w) {
  const list = NET.players();
  const rows = list.map(p => p.id).sort((a, b) => (teamOf(b) === w) - (teamOf(a) === w) || (M.inZ[b] || 0) - (M.inZ[a] || 0));
  finish({ mode: 'radio', title: `${TEAM[w].name} TEAM WINS`, win: list.filter(p => teamOf(p.id) === w).map(p => p.id),
    sub: `${TEAM[w].name} ${Math.floor(M.ts[w])} — ${TEAM[1 - w].name} ${Math.floor(M.ts[1 - w])} · ${clock(M.t)}`,
    rows: rows.map(id => ({ id, name: nm(id), a: `${TEAM[teamOf(id)].name} · ${Math.round(M.inZ[id] || 0)} s on the mast` })) });
}
// on every device: the mast, the ring, the team colours on the name tags
function radioLocal(dt, P) {
  if (M.mast && !M.mastObj) buildMast(M.mast);
  if (M.mastObj) mastTick(dt, P);
  const PL = NET._dbg && NET._dbg.PL; if (!PL) return;
  for (const [id, p] of PL) { const R = p.R; if (!R || !R.tag) continue; const t = teamOf(id), on = !M.ended; R.tag.classList.toggle('mmTA', on && t === 0); R.tag.classList.toggle('mmTB', on && t === 1); }
}
// the radio mast: a lattice tower (instanced braces) with dishes and whips, a blinking red beacon, the relay cabinet,
// a generator, a ring of sandbags, the team flag, and the capture ring on the ground
function buildMast(m) {
  const W = X.world, scene = X.scene; if (!W || !scene) return;
  const gy = W.groundY ? Math.max(0, W.groundY(m.x, m.z, 0) || 0) : 0;
  const g = new THREE.Group(); g.position.set(m.x, gy, m.z); scene.add(g);
  const std = o => new THREE.MeshStandardMaterial(o);
  const steel = std({ color: 0x8b9096, roughness: 0.45, metalness: 0.75 }), red = std({ color: 0xc0281e, roughness: 0.5, metalness: 0.5 }), dark = std({ color: 0x2a2d30, roughness: 0.7, metalness: 0.4 });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = !C.mobile; o.receiveShadow = true; g.add(o); return o; };
  // the pad
  const conc = canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#8d8a84'; c.fillRect(0, 0, w, h); for (let i = 0; i < 1400; i++) { c.fillStyle = ['#85827c', '#96938d', '#7c7973'][i % 3]; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); } c.strokeStyle = 'rgba(40,40,40,.35)'; c.lineWidth = 2; c.strokeRect(2, 2, w - 4, h - 4); });
  add(new THREE.BoxGeometry(3.4, 0.22, 3.4), std({ map: conc, roughness: 0.95 }), 0, 0.11, 0);
  // the tower: four legs tapering up, braced in X on every face (red and white bands near the top)
  const H = 12, b0 = 0.85, b1 = 0.22, lvl = C.mobile ? 4 : 6, at = (k, y) => { const w = b0 + (b1 - b0) * y / H; return V((k & 1 ? 1 : -1) * w, y, (k & 2 ? 1 : -1) * w); };
  const corners = [0, 1, 3, 2], cyl = new THREE.CylinderGeometry(1, 1, 1, 6), M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = V(0, 1, 0), segs = [];
  for (const k of corners) segs.push([at(k, 0.2), at(k, H), 0.06]);
  for (let i = 0; i < lvl; i++) { const y0 = 0.2 + i * (H - 0.2) / lvl, y1 = y0 + (H - 0.2) / lvl; for (let f = 0; f < 4; f++) { const a = corners[f], b = corners[(f + 1) % 4]; segs.push([at(a, y0), at(b, y1), 0.025], [at(b, y0), at(a, y1), 0.025], [at(a, y1), at(b, y1), 0.03]); } }
  const inst = new THREE.InstancedMesh(cyl, steel, segs.length); inst.castShadow = !C.mobile;
  segs.forEach(([a, b, r], i) => { const d = b.clone().sub(a), L = d.length(); q.setFromUnitVectors(up, d.normalize()); M4.compose(a.clone().add(b).multiplyScalar(0.5), q, V(r, L, r)); inst.setMatrixAt(i, M4); });
  g.add(inst);
  for (const [y, mat] of [[H - 2.4, red], [H - 1.2, std({ color: 0xeeeeea, roughness: 0.5 })], [H - 0.2, red]]) add(new THREE.BoxGeometry(0.62, 0.5, 0.62), mat, 0, y, 0);
  add(new THREE.CylinderGeometry(0.035, 0.05, 4.5, 6), steel, 0.12, H + 2.2, 0); add(new THREE.CylinderGeometry(0.025, 0.035, 3.2, 6), steel, -0.15, H + 1.6, 0.1);
  for (const [x, z, ry] of [[0.34, 0, Math.PI / 2], [-0.34, 0.05, -Math.PI / 2]]) { const d = add(new THREE.SphereGeometry(0.55, 16, 8, 0, Math.PI * 2, 0, 0.9), std({ color: 0xdedcd6, roughness: 0.6, side: THREE.DoubleSide }), x, H - 3.4, z, 0, ry, 0); d.rotation.x = Math.PI / 2; d.rotation.z = ry; add(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), dark, x * 1.6, H - 3.4, z, 0, 0, Math.PI / 2); }
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.16, 1.1, 0.06), std({ color: 0xc9c9c4, roughness: 0.5 }), s * 0.3, H - 5.2, s * 0.3, 0, s * 0.8, 0);
  const beacon = add(new THREE.SphereGeometry(0.13, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff2010 }), 0.12, H + 4.5, 0); beacon.castShadow = false;
  // the relay cabinet (vents, the warning sign), the generator, cables to the tower
  const cab = canvasTex(256, 256, (c, w, h) => { c.fillStyle = '#9aa39b'; c.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { c.fillStyle = ['#929b93', '#a2aba3'][i & 1]; c.fillRect(Math.random() * w, Math.random() * h, 2, 1); } c.fillStyle = '#5c635d'; for (let y = 30; y < 110; y += 10) c.fillRect(30, y, 196, 4); c.fillStyle = '#f2c230'; c.fillRect(70, 140, 116, 64); c.fillStyle = '#1a1a1a'; c.font = 'bold 22px sans-serif'; c.textAlign = 'center'; c.fillText('RADIO', 128, 168); c.font = 'bold 15px sans-serif'; c.fillText('RELAY 7 · HIGH VOLTAGE', 128, 192); c.strokeStyle = '#3f4540'; c.lineWidth = 3; c.strokeRect(10, 10, w - 20, h - 20); c.fillStyle = '#2a2d2a'; c.fillRect(212, 120, 10, 34); });
  const cx = 2.4, cz = 0.4;
  add(new THREE.BoxGeometry(1.2, 1.7, 0.75), [std({ color: 0x8f988f, roughness: 0.6, metalness: 0.4 }), std({ color: 0x8f988f, roughness: 0.6, metalness: 0.4 }), std({ color: 0x7d857d, roughness: 0.6 }), std({ color: 0x8f988f }), std({ map: cab, roughness: 0.55, metalness: 0.35 }), std({ color: 0x8f988f })], cx, 0.85, cz);
  add(new THREE.BoxGeometry(1.32, 0.08, 0.86), dark, cx, 1.74, cz);
  const gen = canvasTex(128, 64, (c, w, h) => { c.fillStyle = '#c8a020'; c.fillRect(0, 0, w, h); c.fillStyle = '#3a3420'; for (let x = 8; x < w - 8; x += 8) c.fillRect(x, 10, 4, h - 20); });
  add(new THREE.BoxGeometry(1.1, 0.75, 0.7), std({ map: gen, roughness: 0.6, metalness: 0.3 }), -2.3, 0.4, -0.6); add(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 8), dark, -2.65, 0.95, -0.75);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(1.2, 0.08, 0.08), dark, -2.3, 0.05, -0.6 + s * 0.3);
  add(new THREE.CylinderGeometry(0.025, 0.025, 1.8, 6), dark, 1.5, 0.05, 0.3, 0, 0, Math.PI / 2);
  // sandbags: a low, broken wall round the mast (two courses, the top one staggered)
  const bagM = std({ map: canvasTex(64, 64, (c, w, h) => { c.fillStyle = '#8f7f5a'; c.fillRect(0, 0, w, h); for (let i = 0; i < 500; i++) { c.fillStyle = i & 1 ? '#857552' : '#9a8a64'; c.fillRect(Math.random() * w, Math.random() * h, 2, 1); } c.strokeStyle = 'rgba(60,50,30,.45)'; c.lineWidth = 1; for (let x = 4; x < w; x += 5) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); } }), roughness: 1 });
  const bagG = new THREE.SphereGeometry(0.5, 10, 6), boxes = [], NB = C.mobile ? 26 : 34, RB = 4.6;
  for (let row = 0; row < 2; row++) for (let k = 0; k < NB; k++) { const a = (k + row * 0.5) / NB * Math.PI * 2; if (((a / (Math.PI * 2) * 8) % 2) < 0.38) continue;   /* (gaps to walk through) */ const b = add(bagG, bagM, Math.cos(a) * RB, 0.09 + row * 0.16, Math.sin(a) * RB, 0, -a, 0); b.scale.set(0.34, 0.2, 0.9); }
  // the team flag on a pole by the cabinet
  add(new THREE.CylinderGeometry(0.03, 0.03, 3.6, 6), steel, cx + 0.75, 1.8, cz - 0.45);
  const flagM = new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.9, side: THREE.DoubleSide });
  const fg = new THREE.PlaneGeometry(1.1, 0.7, 6, 1), flag = new THREE.Mesh(fg, flagM); flag.position.set(cx + 0.75 + 0.55, 3.25, cz - 0.45); g.add(flag);
  // the ring on the ground: where you have to stand
  const ringM = new THREE.MeshBasicMaterial({ color: 0xe8b04a, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(RADIO_R - 0.22, RADIO_R, 64), ringM); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; ring.renderOrder = 2; g.add(ring);
  const discM = new THREE.MeshBasicMaterial({ color: 0xe8b04a, transparent: true, opacity: 0.07, depthWrite: false, fog: false });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(RADIO_R - 0.22, 48), discM); disc.rotation.x = -Math.PI / 2; disc.position.y = 0.05; g.add(disc);
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 60, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xe8b04a, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
  col.position.y = 30; g.add(col);
  const light = new THREE.PointLight(0xff3020, 0, 18, 1.6); light.position.set(m.x, gy + H + 4.3, m.z); try { W.addLight(light); } catch { }
  try { boxes.push(W.solid(m.x, m.z, 0.95, 0.95, 0, H, 'metal')); boxes.push(W.solid(m.x + cx, m.z + cz, 0.62, 0.4, 0, 1.75, 'metal')); boxes.push(W.solid(m.x - 2.3, m.z - 0.6, 0.57, 0.37, 0, 0.8, 'metal')); for (const b of boxes) if (W.moveBox) W.moveBox(b, b.x, b.z, b.yaw); } catch { }
  M.mastObj = { g, beacon, light, boxes, flag, flagM, fg, ring, ringM, discM, col, t: 0, base: fg.attributes.position.array.slice() };
}
function mastTick(dt, P) {
  const O = M.mastObj; O.t += dt;
  const on = (O.t * 1.1) % 1 < 0.35; O.beacon.material.color.setHex(on ? 0xff2010 : 0x3a0806); O.light.intensity = on ? 4 : 0;
  const c = M.own >= 0 ? TEAM[M.own].hex : 0xe8b04a, pulse = M.contest ? 0.35 + 0.3 * Math.abs(Math.sin(O.t * 6)) : 0.55;
  O.ringM.color.setHex(M.contest ? 0xffa020 : c); O.ringM.opacity = pulse; O.discM.color.setHex(c); O.col.material.color.setHex(c);
  O.flagM.color.setHex(M.own >= 0 ? TEAM[M.own].hex : 0xe8e4da);
  const p = O.fg.attributes.position, b = O.base; for (let i = 0; i < p.count; i++) { const x = b[i * 3]; p.array[i * 3 + 2] = Math.sin(O.t * 5 + x * 5) * 0.08 * (x + 0.55); } p.needsUpdate = true;
}

// ---------------------------------------------------------------- ESCORT THE MEDIC (host)
const MED_TOP = 0xdce6ef, MED_BOT = 0x1b2744, MED_HP = 500;
const MED_LINES = { wait: ['Wait! Don\'t leave me out here!', 'Hey — stay with me!', 'I\'m not going on alone!'], danger: ['Get it off me!', 'Help! HELP!', 'Shoot it, shoot it!'], walk: ['The truck\'s this way. Keep up.', 'Stay close — I\'ll patch you up.', 'Nearly there. Keep your eyes open.', 'Watch the corners.'] };
const ppl = () => (X.people ? X.people() : []);
function hostEscort(dt, P, list) {
  if (M.medI < 0) {
    M.waitT += dt; if (M.waitT < 2) return; M.waitT = 0;
    const u = pickMedic(P); if (!u) { M.medTry = (M.medTry || 0) + 1; if (M.medTry > 6) endEscort(false, 'No medic could get to you'); return; }
    M.medI = ppl().indexOf(u); hostSt();
    medLine('I\'m a paramedic. There\'s a rescue truck waiting — get me there and I\'ll keep you patched up.');
  }
  const u = ppl()[M.medI]; if (!u) return;
  if (!u.mmEsc && u.alive && !M.ended) armMedic(u);   // (a new host after a hand-off takes him over)
  if (!M.veh) { M.waitT += dt; if (M.waitT < 1) return; const sp = pickExtraction(u); if (!sp) { M.waitT = 0; return; } M.veh = sp; M.path = null; sendSticky({ a: 'veh', ...sp }); hostSt(); }
  M.medHp = u.alive ? clamp(u.hp / (u.maxHp || MED_HP), 0, 1) : 0; M.medPos = { x: r1(u.s.pos.x), z: r1(u.s.pos.z) };
  if (!u.alive || u.st === 'down') { endEscort(false, 'The medic went down'); return; }
  if (M.t > ESC_TIME) { endEscort(false, 'Out of time — the truck had to go'); return; }
  const up = (P.alive ? 1 : 0) + NET.proxies().filter(v => v.alive && !v.gone).length;
  if (up === 0) { M.allDownT += dt; if (M.allDownT > 4) { endEscort(false, 'Everybody went down'); return; } } else M.allDownT = 0;
  if ((M.zT -= dt) <= 0) { M.zT = C.mobile ? 9 : 6.5; if (waveUnits().length < (C.mobile ? 7 : 12)) spawnNear(u.s.pos.x, u.s.pos.z, P, { run: 0.15, r0: 26, r1: 40 }); }
  if ((M.aimT -= dt) <= 0) { M.aimT = 3; aimDead(u.s.pos.x, u.s.pos.z); }
}
function pickMedic(P) {
  const L = ppl(), n = Math.min(L.length, 21), p = P.s.pos;   // (the first 21: every device has those, phones too)
  const ok = u => u && u.active && u.alive && !u.gone && !u.zu && !u.heli && !u.amb && !u.boarded && !u.downAt && u.st !== 'down' && u.role !== 'bro' && u.role !== 'dale' && !u.hostile;
  let best = null, bd = 1e9;
  for (let i = 0; i < n; i++) { const u = L[i]; if (!ok(u)) continue; const d = Math.hypot(u.s.pos.x - p.x, u.s.pos.z - p.z); if (d < bd) { bd = d; best = u; } }
  if (!best) { try { const e = PEOPLE.emerge(p.x, p.z); if (e && L.indexOf(e) >= 0 && L.indexOf(e) < 21) best = e; } catch { } }
  if (!best) return null;
  // he jogs up to you: placed just out of sight-line clutter, 3-5 m off, on open ground
  const W = X.world; let sx = null, sz = null;
  for (let k = 0; k < 16 && sx == null; k++) { const a = k * 0.4, r = 3.5 + (k & 1); const x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r; if (W.walkable(x, z) && !(W.houseAt && W.houseAt(x, z, 0))) { sx = x; sz = z; } }
  PEOPLE.becomeSurvivor(best, sx, sz);
  armMedic(best);
  return best;
}
function armMedic(u) {
  u.role = 'escort'; u.name = 'MEDIC'; u.short = 'the medic'; u.maxHp = MED_HP; u.hp = Math.max(u.hp, MED_HP); u.hostile = false; u.doomed = false; u.infectAt = 0;
  u.path = null; u.goal = null; u.enter = null; u.st = 'idle'; u.mmEsc = medicThink; M.path = null; M.medT = 0;
}
function pickExtraction(u) {
  const R = MPm() && MPm()._opt && MPm()._opt.randomSpot; if (!R) return null;
  const s = NET.settings() || {}, p = u.s.pos; let best = null, bd = -1;
  for (let i = 0; i < 14; i++) {
    const sp = R(((s.seed || 1) * 5 + 29) | 0, i); if (!sp) continue;
    const d = Math.hypot(p.x - sp.x, p.z - sp.z); if (d < 55 || d > 150) continue;
    if (d > bd && PEOPLE.findPath(p.x, p.z, sp.x, sp.z, 60000)) { bd = d; best = sp; }
  }
  if (!best) return null;
  let yaw = 0, open = -1; const W = X.world;
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; let n = 0; for (const r of [2, 3.5, 5]) for (const sd of [-1.4, 0, 1.4]) if (W.walkable(best.x + Math.sin(a) * r + Math.cos(a) * sd, best.z + Math.cos(a) * r - Math.sin(a) * sd)) n++; if (n > open) { open = n; yaw = a; } }
  return { x: r1(best.x), z: r1(best.z), yaw: Math.round(yaw * 100) / 100 };
}
// people.js think() hands the medic to us every step (host): the route to the truck at a walk; he waits for you,
// backs off from the dead, and says so
function medicThink(u, dt, P, cmd) {
  if (!M.on || M.id !== 'escort' || !NET.isHost() || ppl()[M.medI] !== u) { u.mmEsc = null; u.role = 'surv'; u.st = 'idle'; return null; }
  const S = u.s; u.hostile = false; u.infectAt = 0; u.enter = null; u.target = null; u.threat = null; u.doomed = false;
  if (u.hp > 0) u.hp = Math.min(u.maxHp, u.hp + 2 * dt);
  M.medT = (M.medT || 0) - dt;
  const E = M.veh;
  if (M.ended || !E) { const pl = X.getP(); if (pl) cmd.face = Math.atan2(pl.s.pos.x - S.pos.x, pl.s.pos.z - S.pos.z); M.medSt = 'wait'; return cmd; }
  if (Math.hypot(E.x - S.pos.x, E.z - S.pos.z) < 5) { endEscort(true); return cmd; }
  let zd = 1e9, zq = null; for (const q of Z.list) { if (!q.active || !q.alive) continue; const d = Math.hypot(q.s.pos.x - S.pos.x, q.s.pos.z - S.pos.z); if (d < zd) { zd = d; zq = q; } }
  let pd = 1e9, pp = null; for (const p of NET.players()) { if (!p.alive) continue; const q = posOf(p, X.getP()); if (!q) continue; const d = Math.hypot(q.x - S.pos.x, q.z - S.pos.z); if (d < pd) { pd = d; pp = q; } }
  if (zq && zd < 3.4) {   // one's on him: get away from it
    const a = Math.atan2(S.pos.x - zq.s.pos.x, S.pos.z - zq.s.pos.z); cmd.move = a; cmd.speed = S.vr * 0.75; cmd.urgent = true;
    if (M.medSt !== 'danger' || M.medT <= 0) medLine(MED_LINES.danger[(Math.random() * 3) | 0]); M.medSt = 'danger'; M.path = null; return cmd;
  }
  if (pd > 11) {   // nobody with him: he waits
    if (pp) cmd.face = Math.atan2(pp.x - S.pos.x, pp.z - S.pos.z);
    if (M.medSt !== 'wait' && M.medT <= 0) medLine(MED_LINES.wait[(Math.random() * 3) | 0]); M.medSt = 'wait'; return cmd;
  }
  if (!M.path || !M.path.length) { M.path = PEOPLE.findPath(S.pos.x, S.pos.z, E.x, E.z, 60000) || [[E.x, E.z]]; M.prog = { d: 1e9, t: 0 }; }
  while (M.path.length > 1 && Math.hypot(M.path[0][0] - S.pos.x, M.path[0][1] - S.pos.z) < 0.9) M.path.shift();
  const w = M.path[0], dx = w[0] - S.pos.x, dz = w[1] - S.pos.z, d = Math.hypot(dx, dz);
  cmd.move = Math.atan2(dx, dz); cmd.speed = (zq && zd < 10 ? S.vr * 0.6 : S.vw * 1.05) * clamp(d / 0.8, 0.5, 1);
  // stuck: a few seconds with no headway, a new route
  const pr = M.prog; if (d < pr.d - 0.3) { pr.d = d; pr.t = 0; } else if ((pr.t += dt) > 3) { M.path = null; }
  if (M.medSt !== 'walk' && M.medT <= 0 && Math.random() < 0.5) medLine(MED_LINES.walk[(Math.random() * 4) | 0]);
  M.medSt = 'walk';
  return cmd;
}
function medLine(t) { M.medT = 9; const u = ppl()[M.medI]; if (u && u.say) try { u.say(t, 3.2); } catch { } send({ a: 'say', t }); medSays(t, true); }
function medSays(t, own) {
  const P = X.getP(), mp = medicPos(); if (!P || !mp || Math.hypot(P.s.pos.x - mp.x, P.s.pos.z - mp.z) > 30) return;
  if (!own && X.toast) X.toast(`Medic: “${t}”`, 'grey');
  if (own && !NET.isHost()) return;
}
function medicPos() {
  if (M.medI < 0) return null;
  const u = ppl()[M.medI];
  if (u && u.active && !u.gone && (NET.isHost() || u.s.visible)) return u.s.pos;
  return M.medPos;
}
function endEscort(ok, why = '') {
  const list = NET.players();
  finish({ mode: 'escort', title: ok ? 'THE MEDIC MADE IT' : 'THE MEDIC DIDN\'T MAKE IT', team: true, win: ok ? list.map(p => p.id) : null,
    sub: ok ? `Got him to the rescue truck in ${clock(M.t)}` : why,
    rows: list.map(p => ({ id: p.id, name: p.name, a: `${M.kills[p.id] || 0} kills` })).sort((a, b) => parseInt(b.a) - parseInt(a.a)) });
}
// every device: the medic's uniform (navy and pale blue), his red bag and the cross over his head; standing by him heals
let medTex = null;
function dressMedic(u) {
  if (M.medU === u) return;
  undressMedic(); M.medU = u;
  try { LOOKS.outfit(u.s, MED_TOP, MED_BOT); } catch { }
  const g = new THREE.Group();
  const bagT = canvasTex(64, 64, (c, w, h) => { c.fillStyle = '#c4281e'; c.fillRect(0, 0, w, h); for (let i = 0; i < 300; i++) { c.fillStyle = i & 1 ? '#b8231a' : '#cc3024'; c.fillRect(Math.random() * w, Math.random() * h, 2, 1); } c.fillStyle = '#f4f2ec'; c.fillRect(26, 14, 12, 36); c.fillRect(14, 26, 36, 12); c.strokeStyle = '#7a140e'; c.lineWidth = 2; c.strokeRect(3, 3, w - 6, h - 6); });
  const bm = new THREE.MeshStandardMaterial({ map: bagT, roughness: 0.8 }), strap = new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.9 });
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.42, 0.16), [bm, bm, new THREE.MeshStandardMaterial({ color: 0xb8231a, roughness: 0.8 }), bm, bm, bm]); bag.position.set(0, 1.22, -0.2); g.add(bag);
  for (const s of [-1, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 0.02), strap); st.position.set(s * 0.12, 1.3, -0.1); st.rotation.x = 0.15; g.add(st); }
  if (!medTex) medTex = canvasTex(128, 128, (c) => { const gr = c.createRadialGradient(64, 64, 20, 64, 64, 62); gr.addColorStop(0, 'rgba(255,90,72,.55)'); gr.addColorStop(1, 'rgba(255,60,40,0)'); c.fillStyle = gr; c.fillRect(0, 0, 128, 128); c.fillStyle = '#f4f2ec'; c.beginPath(); c.arc(64, 64, 30, 0, 7); c.fill(); c.fillStyle = '#d42a1e'; c.fillRect(56, 44, 16, 40); c.fillRect(44, 56, 40, 16); });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: medTex, transparent: true, depthWrite: false })); sp.scale.set(0.5, 0.5, 1); sp.position.set(0, 2.45, 0); g.add(sp);
  const sc = u.s.root && u.s.root.scale ? u.s.root.scale.y || 1 : 1; bag.position.y *= sc;
  u.s.pivot.add(g); M.medObj = { g, sp };
}
function undressMedic() {
  const u = M.medU; if (!u) return; M.medU = null;
  try { LOOKS.outfit(u.s); } catch { }
  if (M.medObj) { M.medObj.g.removeFromParent(); M.medObj = null; }
  if (u.mmEsc) { u.mmEsc = null; u.role = 'surv'; u.st = 'idle'; u.name = u.name === 'MEDIC' ? 'SAM K.' : u.name; }
}
function escortLocal(dt, P) {
  if (M.veh && !M.truck) buildTruck(M.veh);
  if (M.truck) truckTick(dt);
  if (M.medI >= 0) { const u = ppl()[M.medI]; if (u) dressMedic(u); }
  if (M.medObj) { M.medObj.sp.position.y = 2.45 + Math.sin(M.t * 3) * 0.05; M.medObj.sp.visible = M.medHp > 0 && !M.ended; }
  const mp = medicPos();
  if (mp && P.alive && M.medHp > 0 && !M.ended && P.hp < P.maxHp && Math.hypot(P.s.pos.x - mp.x, P.s.pos.z - mp.z) < 3.2) {
    P.hp = Math.min(P.maxHp, P.hp + 4 * dt);
    if ((M.healT -= dt) <= 0) { M.healT = 25; if (X.toast) X.toast('The medic patches you up', 'good'); }
  }
}

// ---------------------------------------------------------------- SCAVENGER HUNT
// the ten finds, each a small model of its own
const FINDS = [
  { name: 'Gold Pocket Watch', short: 'Watch' }, { name: 'Vintage Camera', short: 'Camera' }, { name: 'Lucky Teddy Bear', short: 'Teddy' },
  { name: 'Giant Ruby', short: 'Ruby' }, { name: 'Gold Bar', short: 'Gold bar' }, { name: 'Championship Trophy', short: 'Trophy' },
  { name: 'Pocket Game Console', short: 'Console' }, { name: 'Platinum Record', short: 'Record' }, { name: 'Signed Baseball', short: 'Baseball' }, { name: 'Brass Compass', short: 'Compass' },
];
const huntPend = new Map();   // item -> when we asked the host for it
function hostHunt(dt, P, list) {
  if (!M.items) { M.waitT += dt; if (M.waitT < 1.5) return; const l = pickItems(P); if (!l) { M.waitT = 0; return; } M.items = l; sendSticky({ a: 'items', l }); hostSt(); return; }
  const left = M.items.length - Object.keys(M.got).length;
  if (left === 0 || M.t >= HUNT_TIME) endHunt();
}
function pickItems(P) {
  const R = MPm() && MPm()._opt && MPm()._opt.randomSpot; if (!R) return null;
  const s = NET.settings() || {}, W = X.world, p = P.s.pos, cand = [];
  for (let i = 0; i < 40; i++) { const sp = R(((s.seed || 1) * 13 + 3) | 0, i); if (sp && !cand.some(c => c.x === sp.x && c.z === sp.z)) cand.push(sp); }
  const pick = [];
  for (const [lo, hi, gap] of [[18, 150, 24], [10, 220, 14], [6, 400, 6]]) for (const c of cand) { if (pick.length >= HUNT_N) break; const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < lo || d > hi || pick.includes(c) || pick.some(q => Math.hypot(q.x - c.x, q.z - c.z) < gap)) continue; pick.push(c); }
  if (pick.length < 4) return null;
  const kinds = FINDS.map((_, i) => i).sort(() => Math.random() - 0.5);
  // tuck each one in by something (a wall, a car, a fence): hidden, not out in the middle of the road
  return pick.map((c, i) => {
    let x = c.x, z = c.z, bd = 9;
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, sx = Math.sin(a), sz = Math.cos(a); for (let r = 0.6; r < 4.5; r += 0.4) if (!W.walkable(c.x + sx * r, c.z + sz * r)) { const rr = r - 0.75; if (rr > 0.2 && rr < bd && W.walkable(c.x + sx * rr, c.z + sz * rr)) { bd = rr; x = c.x + sx * rr; z = c.z + sz * rr; } break; } }
    return [r1(x), r1(z), kinds[i % kinds.length], Math.round(Math.random() * 628) / 100];
  });
}
function grant(i, id) {
  if (!M.items || !M.items[i] || M.got[i] != null) return;
  gotItem(i, id); send({ a: 'got', i, id }); hostSt();
}
function gotItem(i, id, quiet = false) {
  if (!M.items || !M.items[i] || M.got[i] != null) return;
  M.got[i] = id; huntPend.delete(i);
  const O = M.itemObj && M.itemObj[i]; if (O) O.g.visible = false;
  const f = FINDS[M.items[i][2]] || FINDS[0], me = id === NET.localId, n = huntCount(id);
  if (quiet) return;
  if (me) { if (X.bigText) X.bigText(f.name.toUpperCase(), `Find ${n} of ${M.items.length}`, 2.2); try { X.SND.pickup('item'); X.SND.bell(); } catch { } }
  else if (X.toast) X.toast(`${nm(id)} found the ${f.name} (${n})`, 'grey');
  if (CHAT && CHAT.system) CHAT.system(`${me ? 'You' : nm(id)} found the ${f.name}`);
}
const huntCount = id => Object.values(M.got).filter(v => v === id).length;
function huntLeader() { let best = null; for (const p of NET.players()) { const n = huntCount(p.id); if (!best || n > best.n) best = { id: p.id, n }; } return best; }
function endHunt() {
  const list = NET.players(), cnt = id => huntCount(id), top = Math.max(0, ...list.map(p => cnt(p.id)));
  const win = top > 0 ? list.filter(p => cnt(p.id) === top).map(p => p.id) : [];
  const rows = list.map(p => p.id).sort((a, b) => cnt(b) - cnt(a));
  const what = id => Object.keys(M.got).filter(k => M.got[k] === id).map(k => FINDS[M.items[k][2]].short);
  let place = 0, last = -1;
  finish({ mode: 'hunt', title: !win.length ? 'NOBODY FOUND A THING' : win.length > 1 ? 'IT\'S A TIE' : `${nm(win[0]).toUpperCase()} WINS`, win,
    sub: `${Object.keys(M.got).length} of ${M.items.length} found in ${clock(Math.min(M.t, HUNT_TIME))}`,
    rows: rows.map((id, i) => { if (cnt(id) !== last) { place = i + 1; last = cnt(id); } const w = what(id); return { id, name: nm(id), place, a: `${cnt(id)} find${cnt(id) === 1 ? '' : 's'}${w.length ? ' · ' + w.slice(0, 3).join(', ') + (w.length > 3 ? '…' : '') : ''}` }; }) });
}
function huntLocal(dt, P) {
  if (M.items && !M.itemObj) buildItems();
  if (!M.itemObj) return;
  const t = M.t;
  for (let i = 0; i < M.itemObj.length; i++) { const O = M.itemObj[i]; if (!O.g.visible) continue; O.m.rotation.y = O.yaw + t * 1.1; O.m.position.y = O.y0 + Math.sin(t * 2.2 + i) * 0.06; O.glint.material.opacity = 0.55 + 0.45 * Math.sin(t * 5 + i * 1.7); O.glint.material.rotation = t * 0.8; const d = Math.hypot(P.s.pos.x - O.g.position.x, P.s.pos.z - O.g.position.z); O.beam.material.opacity = 0.1 * clamp((d - 4) / 12, 0, 1); }   /* (close up the shaft of light fades: you see the thing itself) */
  if (!P.alive || M.ended || G0().state !== 'play') return;
  const now = performance.now();
  M.items.forEach((it, i) => {
    if (M.got[i] != null) return; const pt = huntPend.get(i); if (pt && now - pt < 2500) return;
    if (Math.hypot(P.s.pos.x - it[0], P.s.pos.z - it[1]) > 1.5) return;
    huntPend.set(i, now);
    if (NET.isHost()) grant(i, NET.localId); else send({ a: 'grab', i }, NET.hostId());
  });
}
const G0 = () => X.G || {};
function buildItems() {
  const W = X.world, scene = X.scene; if (!W || !scene) return;
  M.itemObj = M.items.map((it, i) => {
    const g = new THREE.Group(), gy = W.groundY ? Math.max(0, W.groundY(it[0], it[1], 0) || 0) : 0; g.position.set(it[0], gy, it[1]); scene.add(g);
    const m = findModel(it[2]); m.position.y = 0.5; g.add(m);
    // a faint gold shaft of light (seen from the street), a little plinth of light on the ground, a twinkle
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.45, 7, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd060, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false })); beam.position.y = 3.5; g.add(beam);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(0.75, 24), new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, depthWrite: false, opacity: 0.8 })); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.04; g.add(pool);
    const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); glint.scale.set(0.45, 0.45, 1); glint.position.y = 0.95; g.add(glint);
    if (M.got[i] != null) g.visible = false;
    return { g, m, glint, beam, y0: 0.5, yaw: it[3] || 0 };
  });
}
let glowT = null, starT = null;
const glowTex = () => glowT || (glowT = canvasTex(64, 64, (c) => { const gr = c.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(255,220,120,.7)'); gr.addColorStop(1, 'rgba(255,200,80,0)'); c.fillStyle = gr; c.fillRect(0, 0, 64, 64); }));
const starTex = () => starT || (starT = canvasTex(64, 64, (c) => { c.fillStyle = 'rgba(255,240,190,1)'; c.beginPath(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, r = k & 1 ? 5 : 30; c.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } c.fill(); const gr = c.createRadialGradient(32, 32, 1, 32, 32, 14); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,230,150,0)'); c.fillStyle = gr; c.fillRect(0, 0, 64, 64); }));
// the models (about 25-40 cm: you see them from a few metres, the beam from the street)
function findModel(k) {
  const g = new THREE.Group(), std = o => new THREE.MeshStandardMaterial(o);
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.scale.set(sx, sy, sz); o.castShadow = !C.mobile; g.add(o); return o; };
  const gold = std({ color: 0xe8b030, roughness: 0.25, metalness: 1 }), chrome = std({ color: 0xc8ccd0, roughness: 0.2, metalness: 1 }), black = std({ color: 0x151515, roughness: 0.6 });
  if (k === 0) {   // a gold pocket watch: the case, the face (numerals, hands), the crown and a chain
    const face = canvasTex(128, 128, (c) => { c.fillStyle = '#f6f0e0'; c.beginPath(); c.arc(64, 64, 62, 0, 7); c.fill(); c.fillStyle = '#1a1a1a'; c.font = 'bold 15px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; for (let h = 1; h <= 12; h++) { const a = h / 12 * Math.PI * 2; c.fillText(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'][h - 1], 64 + Math.sin(a) * 46, 64 - Math.cos(a) * 46); } c.strokeStyle = '#1a1a1a'; c.lineWidth = 4; c.beginPath(); c.moveTo(64, 64); c.lineTo(64, 30); c.moveTo(64, 64); c.lineTo(88, 72); c.stroke(); });
    add(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 28), gold, 0, 0.13, 0, Math.PI / 2);
    add(new THREE.CircleGeometry(0.115, 28), std({ map: face, roughness: 0.3 }), 0, 0.13, 0.026);
    add(new THREE.CylinderGeometry(0.025, 0.025, 0.04, 10), gold, 0, 0.28, 0); add(new THREE.TorusGeometry(0.03, 0.008, 6, 14), gold, 0, 0.32, 0);
    for (let i = 0; i < 6; i++) add(new THREE.TorusGeometry(0.018, 0.005, 5, 10), gold, 0.03 + i * 0.03, 0.33 - i * 0.03, 0, 0, i & 1 ? Math.PI / 2 : 0);
  } else if (k === 1) {   // a vintage camera: leather body, chrome top, the lens, the flash, the strap
    const leather = canvasTex(64, 64, (c, w, h) => { c.fillStyle = '#1e1c1a'; c.fillRect(0, 0, w, h); for (let i = 0; i < 600; i++) { c.fillStyle = i & 1 ? '#2a2724' : '#151412'; c.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); } });
    add(new THREE.BoxGeometry(0.34, 0.2, 0.12), std({ map: leather, roughness: 0.85 }), 0, 0.16, 0);
    add(new THREE.BoxGeometry(0.34, 0.05, 0.12), chrome, 0, 0.285, 0); add(new THREE.BoxGeometry(0.1, 0.06, 0.08), chrome, 0, 0.33, 0);
    add(new THREE.CylinderGeometry(0.07, 0.075, 0.1, 22), black, 0, 0.16, 0.11, Math.PI / 2); add(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 22), chrome, 0, 0.16, 0.16, Math.PI / 2);
    add(new THREE.CircleGeometry(0.055, 22), std({ color: 0x2a3a5a, roughness: 0.05, metalness: 0.9 }), 0, 0.16, 0.171);
    add(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 10), chrome, 0.12, 0.32, 0.02); add(new THREE.BoxGeometry(0.06, 0.04, 0.02), std({ color: 0xf0f0ea, emissive: 0x333330 }), -0.11, 0.24, 0.065);
    add(new THREE.TorusGeometry(0.16, 0.008, 5, 20, Math.PI), std({ color: 0x5a3a22, roughness: 0.9 }), 0, 0.31, 0);
  } else if (k === 2) {   // a teddy bear: fuzzy brown, a paler snout and tummy, button eyes, a red bow
    const fur = std({ map: canvasTex(64, 64, (c, w, h) => { c.fillStyle = '#8a5a32'; c.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { c.fillStyle = ['#7a4e2a', '#9a683c', '#83552f'][i % 3]; c.fillRect(Math.random() * w, Math.random() * h, 1, 2); } }), roughness: 1 }), pale = std({ color: 0xd8b48a, roughness: 1 });
    const sph = new THREE.SphereGeometry(1, 16, 12);
    add(sph, fur, 0, 0.13, 0, 0, 0, 0, 0.12, 0.14, 0.1); add(sph, pale, 0, 0.12, 0.07, 0, 0, 0, 0.07, 0.08, 0.04);
    add(sph, fur, 0, 0.32, 0, 0, 0, 0, 0.1, 0.095, 0.09); add(sph, pale, 0, 0.3, 0.075, 0, 0, 0, 0.045, 0.035, 0.035); add(sph, black, 0, 0.315, 0.105, 0, 0, 0, 0.014, 0.01, 0.01);
    for (const s of [-1, 1]) { add(sph, fur, s * 0.075, 0.41, 0, 0, 0, 0, 0.035, 0.035, 0.02); add(sph, black, s * 0.035, 0.345, 0.08, 0, 0, 0, 0.012, 0.012, 0.008); add(sph, fur, s * 0.13, 0.17, 0.02, 0, 0, s * 0.6, 0.04, 0.08, 0.04); add(sph, fur, s * 0.07, 0.03, 0.05, 0.9, 0, 0, 0.045, 0.07, 0.045); }
    add(new THREE.TorusGeometry(0.035, 0.012, 6, 12), std({ color: 0xc0201a, roughness: 0.6 }), 0, 0.235, 0.075);
  } else if (k === 3) {   // a giant ruby on a velvet cushion
    add(new THREE.BoxGeometry(0.3, 0.07, 0.3), std({ color: 0x3a1050, roughness: 1 }), 0, 0.035, 0);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(new THREE.SphereGeometry(0.02, 8, 6), gold, x * 0.15, 0.06, z * 0.15);
    add(new THREE.OctahedronGeometry(0.11, 0), std({ color: 0xd0102a, roughness: 0.05, metalness: 0.3, emissive: 0x3a0008, transparent: true, opacity: 0.92, flatShading: true }), 0, 0.2, 0, 0, 0, 0, 1, 1.25, 1);
  } else if (k === 4) {   // a gold bar (stamped)
    const stamp = canvasTex(128, 64, (c, w, h) => { c.fillStyle = '#e8b030'; c.fillRect(0, 0, w, h); c.strokeStyle = '#a8781a'; c.lineWidth = 3; c.strokeRect(6, 6, w - 12, h - 12); c.fillStyle = '#8a6010'; c.font = 'bold 15px sans-serif'; c.textAlign = 'center'; c.fillText('FINE GOLD', 64, 28); c.fillText('999.9 · 1 KG', 64, 48); });
    const top = std({ map: stamp, roughness: 0.25, metalness: 1 });
    const geo = new THREE.CylinderGeometry(0.1, 0.13, 0.08, 4, 1); geo.rotateY(Math.PI / 4);
    const bar = add(geo, gold, 0, 0.05, 0, 0, 0, 0, 1.6, 1, 0.75); add(new THREE.PlaneGeometry(0.2, 0.09), top, 0, 0.0905, 0, -Math.PI / 2); void bar;
    const b2 = add(geo, gold, 0.03, 0.13, 0.01, 0, 0.35, 0, 1.6, 1, 0.75); void b2;
  } else if (k === 5) {   // a championship trophy: the cup, two handles, the stem, a marble base with a plate
    const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(0.03 + Math.sin(t * Math.PI * 0.55) * 0.1, 0.2 + t * 0.16)); }
    add(new THREE.LatheGeometry(pts, 24), std({ color: 0xe8b030, roughness: 0.2, metalness: 1, side: THREE.DoubleSide }));
    add(new THREE.CylinderGeometry(0.02, 0.03, 0.1, 12), gold, 0, 0.16, 0); add(new THREE.CylinderGeometry(0.05, 0.06, 0.02, 16), gold, 0, 0.11, 0);
    for (const s of [-1, 1]) add(new THREE.TorusGeometry(0.05, 0.01, 6, 14, Math.PI * 1.2), gold, s * 0.12, 0.3, 0, 0, 0, s > 0 ? -0.6 : Math.PI + 0.6);
    add(new THREE.BoxGeometry(0.16, 0.1, 0.16), std({ color: 0x1a1a1c, roughness: 0.3, metalness: 0.2 }), 0, 0.05, 0); add(new THREE.BoxGeometry(0.1, 0.04, 0.005), gold, 0, 0.05, 0.081);
  } else if (k === 6) {   // a pocket game console: the screen on, the d-pad, A/B
    const scr = canvasTex(64, 64, (c, w, h) => { c.fillStyle = '#9bbc0f'; c.fillRect(0, 0, w, h); c.fillStyle = '#306230'; c.fillRect(8, 40, 48, 6); c.fillRect(20, 26, 8, 14); c.fillRect(40, 20, 6, 6); c.fillStyle = '#0f380f'; c.font = 'bold 9px monospace'; c.fillText('SCORE 990', 6, 12); });
    add(new THREE.BoxGeometry(0.18, 0.28, 0.04), std({ color: 0xc9c6bc, roughness: 0.6 }), 0, 0.16, 0);
    add(new THREE.PlaneGeometry(0.12, 0.1), std({ map: scr, emissive: 0x3a4a08, emissiveMap: scr, roughness: 0.3 }), 0, 0.22, 0.021);
    add(new THREE.BoxGeometry(0.05, 0.016, 0.01), black, -0.045, 0.1, 0.022); add(new THREE.BoxGeometry(0.016, 0.05, 0.01), black, -0.045, 0.1, 0.022);
    for (const [x, y] of [[0.035, 0.09], [0.06, 0.11]]) add(new THREE.CylinderGeometry(0.012, 0.012, 0.01, 12), std({ color: 0x8a1a4a, roughness: 0.4 }), x, y, 0.022, Math.PI / 2);
  } else if (k === 7) {   // a platinum record in its frame
    const rec = canvasTex(128, 128, (c) => { c.fillStyle = '#d8dcdf'; c.beginPath(); c.arc(64, 64, 63, 0, 7); c.fill(); c.strokeStyle = 'rgba(90,95,100,.35)'; for (let r = 22; r < 62; r += 2.2) { c.beginPath(); c.arc(64, 64, r, 0, 7); c.stroke(); } c.fillStyle = '#b8202a'; c.beginPath(); c.arc(64, 64, 19, 0, 7); c.fill(); c.fillStyle = '#111'; c.beginPath(); c.arc(64, 64, 2.5, 0, 7); c.fill(); });
    add(new THREE.BoxGeometry(0.36, 0.42, 0.03), std({ color: 0x14110e, roughness: 0.5 }), 0, 0.21, 0);
    add(new THREE.PlaneGeometry(0.31, 0.37), std({ color: 0x1c2a3a, roughness: 0.9 }), 0, 0.21, 0.016);
    add(new THREE.CircleGeometry(0.12, 32), std({ map: rec, roughness: 0.15, metalness: 0.9 }), 0, 0.24, 0.018);
    add(new THREE.PlaneGeometry(0.16, 0.035), std({ color: 0xd8c890, roughness: 0.4, metalness: 0.6 }), 0, 0.075, 0.018);
  } else if (k === 8) {   // a signed baseball on a little stand
    const ball = canvasTex(128, 64, (c, w, h) => { c.fillStyle = '#f2eee2'; c.fillRect(0, 0, w, h); c.strokeStyle = '#c4201a'; c.lineWidth = 2; for (const x0 of [w * 0.25, w * 0.75]) { c.beginPath(); for (let y = 0; y <= h; y += 2) { const x = x0 + Math.sin(y / h * Math.PI * 2) * 12; y ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); for (let y = 3; y < h; y += 5) { const x = x0 + Math.sin(y / h * Math.PI * 2) * 12; c.beginPath(); c.moveTo(x - 4, y); c.lineTo(x + 4, y + 2); c.stroke(); } } c.strokeStyle = '#1a2a6a'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(40, 34); c.bezierCurveTo(50, 22, 56, 44, 66, 30); c.bezierCurveTo(72, 24, 76, 40, 86, 32); c.stroke(); });
    add(new THREE.SphereGeometry(0.075, 22, 14), std({ map: ball, roughness: 0.7 }), 0, 0.15, 0);
    add(new THREE.CylinderGeometry(0.045, 0.06, 0.07, 16), std({ color: 0x5a3a22, roughness: 0.5 }), 0, 0.035, 0);
  } else {   // a brass compass: the case, the glass, the face, the needle, the lid open behind it
    const face = canvasTex(128, 128, (c) => { c.fillStyle = '#efe6cc'; c.beginPath(); c.arc(64, 64, 62, 0, 7); c.fill(); c.fillStyle = '#2a2418'; c.font = 'bold 18px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; [['N', 0], ['E', 1], ['S', 2], ['W', 3]].forEach(([t, k]) => { const a = k * Math.PI / 2; c.fillText(t, 64 + Math.sin(a) * 44, 64 - Math.cos(a) * 44); }); c.strokeStyle = '#6a5a3a'; for (let k = 0; k < 32; k++) { const a = k / 32 * Math.PI * 2; c.beginPath(); c.moveTo(64 + Math.sin(a) * 54, 64 - Math.cos(a) * 54); c.lineTo(64 + Math.sin(a) * 60, 64 - Math.cos(a) * 60); c.stroke(); } c.fillStyle = '#c4201a'; c.beginPath(); c.moveTo(64, 22); c.lineTo(70, 64); c.lineTo(58, 64); c.fill(); c.fillStyle = '#2a2a30'; c.beginPath(); c.moveTo(64, 106); c.lineTo(70, 64); c.lineTo(58, 64); c.fill(); });
    const brass = std({ color: 0xb88a3a, roughness: 0.3, metalness: 1 });
    add(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 28), brass, 0, 0.04, 0);
    add(new THREE.CircleGeometry(0.105, 28), std({ map: face, roughness: 0.4 }), 0, 0.061, 0, -Math.PI / 2);
    add(new THREE.CylinderGeometry(0.105, 0.105, 0.005, 28), std({ color: 0xd8eef8, transparent: true, opacity: 0.25, roughness: 0.02, metalness: 0.2 }), 0, 0.066, 0);
    add(new THREE.CylinderGeometry(0.12, 0.12, 0.015, 28), brass, 0, 0.13, -0.11, -1.2);
    add(new THREE.TorusGeometry(0.02, 0.006, 6, 12), brass, 0, 0.045, 0.13);
  }
  g.scale.setScalar(1.35);
  return g;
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
  #netTags .ntag.mmTA b { color: #6ab4ff !important; } #netTags .ntag.mmTB b { color: #ff7a6a !important; }
  #netTags .ntag.mmTA b::after, #netTags .ntag.mmTB b::after { display: block; width: 100%; font: 10px 'Oswald', sans-serif; letter-spacing: .25em; }
  #netTags .ntag.mmTA b::after { content: 'BLUE TEAM'; color: #6ab4ff; } #netTags .ntag.mmTB b::after { content: 'RED TEAM'; color: #ff7a6a; }
  #mmHud.t0 { border-top-color: #3a8cff; } #mmHud.t1 { border-top-color: #ff3a2a; } #mmHud.t0 em { color: #8cc4ff; } #mmHud.t1 em { color: #ff9a8a; }
  #mmHud.warn b { color: #ffc060; }
  #mmMark { color: #dfffe4; }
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
