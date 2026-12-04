// ============================================================================================================
// js/squad.js — YOUR SQUAD. [content]
//
// The survivors you meet out there (and the ones you get down off a car roof: events.js) can be asked to come with you:
// up to three at once. Each has a name, their own look (looks.js), a weapon (a bat, a crowbar, a machete... or a pistol
// with what's left in the box), and a line of their own about who they were before.
//
// Orders, through the activities chooser (aim at one of them, E / tap) or the order bar (top left; U on a keyboard):
//   FOLLOW   - with you, a few steps behind, fighting what comes close
//   HOLD     - stay right there, and keep that spot clear
//   SEARCH   - the house you're at: they go in the front door, really open the cupboards and drawers (the same
//              rummage as anyone), then come back and hand you what they found
//   GUARD    - stand outside the safehouse door (js/safehouse.js if there is one, else your own house), facing out
//   HOME     - back to the safehouse / your house, inside, and wait there
// They fight with the real swings (melee.js) or the pistol (aimed with both hands, real shots: combat.js damage); when
// three or more come at them they fall back behind a car or a wall and shoot from there. They can be bitten (and turn,
// the same as anyone: people.js turn() -> zombies.js adoptZombie), and you can bandage them (a first aid kit, too; the
// antibiotics slow a bite down). They talk with the real recorded voices (people.js u.say: no TTS) and a text bubble.
//
// Online the host runs them (like every townsperson): NET.shared.sq tells everybody who's in the squad and what they're
// doing; a teammate's orders / bandages / "come with us" go to the host as events, and what a search finds goes to
// whoever sent them. Hooks: main.js imports this file; people.js calls PPL.squadAI / PPL.squadPost / PPL.squadSkip.
// ============================================================================================================
import * as THREE from 'three';
import ACT from './act/core.js';
import { C } from './state.js';
import { PPL, KIT, spawnSurvivor, firstOf } from './people.js';
import * as NET from './net.js';
import { ITEMS, rollLoot, searchInfo } from './loot.js';
import { MELEE } from './melee.js';
import { makeWeaponMesh, WEAPONS } from './weapons.js';
import { rayUnits, damage } from './combat.js';
import { Z } from './zombies.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const pick = a => a[Math.floor(Math.random() * a.length)];
const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const ZA = () => window.ZA || null;
const A = () => ACT.A;
const MAX = 3;
const online = () => { try { return !!(NET.isOnline() && NET.inGame()); } catch { return false; } };
const client = () => online() && NET.isClient();
const me = () => (online() ? NET.localId : 0);
const ppl = () => PPL.list;
const hashS = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const nm = u => firstOf(u);

// ---------------------------------------------------------------- who they were before
const TRAITS = [
  { k: 'Ex-cop', line: 'Twelve years on the force. Never fired my gun on duty. Till today.', gun: 'pistol' },
  { k: 'Nurse', line: 'I\'m a nurse. You get hurt, you come to me first. Okay?', mel: 'knife' },
  { k: 'Mechanic', line: 'Mechanic. I can fix anything with an engine. Can\'t fix this.', mel: 'crowbar' },
  { k: 'Little League coach', line: 'Coach. Got my bat and a real bad attitude.', mel: 'bat' },
  { k: 'Hunter', line: 'Deer season was supposed to start next week. Guess it started early.', gun: 'pistol' },
  { k: 'Line cook', line: 'Line cook. Got a machete and nothing left to lose.', mel: 'machete' },
  { k: 'College kid', line: 'Okay. Okay. I can do this. I can totally do this.', mel: 'bat' },
  { k: 'Army veteran', line: 'Alright. Stay low, stay quiet, check your corners.', gun: 'pistol' },
  { k: 'Teacher', line: 'Twenty-six kids in my class. I hope they all got out.', mel: 'crowbar' },
  { k: 'Security guard', line: 'Mall security. Yeah, laugh. I\'m the one with the gun.', gun: 'pistol' },
];
const LINES = {
  join: ['Okay — I\'m with you.', 'Alright. Lead the way.', 'Okay. Right behind you.', 'Alright, let\'s go.'],
  full: ['You\'ve got enough people already. I\'ll manage.', 'No room in your crew. Good luck.'],
  cold: ['Stay away from me. I saw what you did.', 'No. Not with you.'],
  follow: ['Okay, right behind you.', 'Got it. With you.', 'Alright, I\'m coming.'],
  hold: ['Alright, I\'ll hold here.', 'Okay. Not moving.', 'Got it. Holding.'],
  search: ['Okay, I\'ll check the house.', 'Alright. Back in a minute.', 'Got it. Cover me.'],
  guard: ['Got it. Nothing gets past this door.', 'Okay, I\'ve got the door.'],
  home: ['Alright, heading back.', 'Okay. See you at the house.'],
  leave: ['Okay. I\'ll find my own way. Good luck.', 'Alright. Be careful out there.'],
  spot: ['Behind you!', 'Look out!', 'They\'re coming!', 'Over there!'],
  many: ['Too many! Fall back!', 'Get out of here! Move!', 'Run!'],
  reload: ['Reloading!', 'Cover me — reloading!'],
  dry: ['I\'m out! I need 9mm!', 'Out of ammo!'],
  bit: ['AGH! It bit me! It BIT me!', 'No — no no no, it got my arm!', 'Oh God. Oh God, it bit me.'],
  thanks: ['Thanks. I owe you one.', 'Thank you. That\'s better.', 'Thanks — appreciate it.'],
  give: ['Here — this is what I found.', 'Okay, here. Take it.', 'Got some stuff. Here.'],
  none: ['Nothing in there. Sorry.', 'Picked clean. Nothing.'],
  locked: ['It\'s locked. Somebody\'s holed up in there.', 'Door\'s locked. Someone\'s inside.'],
  ask: ['Thank you... I owe you. Want me to come with you?', 'Thanks. Hey — you need another pair of hands?'],
};
const ORD = {
  follow: { label: 'Follow', long: 'Follow me', doing: 'following' },
  hold: { label: 'Hold', long: 'Hold here', doing: 'holding' },
  search: { label: 'Search', long: 'Search this house', doing: 'searching' },
  guard: { label: 'Guard', long: 'Guard the safehouse door', doing: 'on guard' },
  home: { label: 'Home', long: 'Go home', doing: 'at home' },
};
const ORDER_KEYS = Object.keys(ORD);
// little line icons for the bar (24 x 24, the HUD's style)
const SVG = {
  follow: '<circle cx="9" cy="5" r="2"/><path d="M7 21l1.5-6-2-2.5 1-4.5h3l2.5 3 3 1"/><path d="M10.5 13l2.5 2.5V21"/><path d="M17 6l3 3-3 3"/>',
  hold: '<path d="M6 21V4"/><path d="M6 4h11l-2.5 3.5L17 11H6"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="M14.6 14.6L20 20"/>',
  guard: '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/>',
  home: '<path d="M3.5 11.5L12 4l8.5 7.5"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>',
  heal: '<rect x="4" y="8" width="16" height="8" rx="2" transform="rotate(-35 12 12)"/><path d="M10.5 10.5l3 3M13.5 10.5l-3 3"/>',
  squad: '<circle cx="8" cy="8" r="2.6"/><circle cx="16.5" cy="9" r="2.2"/><path d="M3 19c.5-3.5 2.5-5.5 5-5.5s4.5 2 5 5.5"/><path d="M13.5 14.2c.9-.6 1.9-.9 3-.9 2.2 0 3.8 1.8 4.2 5"/>',
};
const ic = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG[k]}</svg>`;

// ---------------------------------------------------------------- state
const SQ = { list: [], runId: null, rescued: new Set(), sel: -1, open: false, openT: 0, sayN: 0, sayQ: [], view: null, seenSay: 0 };
const say = (u, L, dur = 2.6) => {
  if (!u || !u.say || !u.alive) return;
  const text = Array.isArray(L) ? pick(L) : L;
  u.say(text, dur);
  if (online() && !client()) { SQ.sayN++; SQ.sayQ.push([SQ.sayN, ppl().indexOf(u), text, dur]); if (SQ.sayQ.length > 6) SQ.sayQ.shift(); }
};
function traitOf(u) { return TRAITS[hashS((u.name || '') + ':' + u.i) % TRAITS.length]; }

// ---------------------------------------------------------------- leaders (you, or a teammate online)
function leaderOf(id) {
  const Z0 = ZA(); const P = Z0 && Z0.P;
  if (!online() || id == null || id === me()) return P;
  try { const p = NET.players().find(q => q.id === id); if (p && p.unit && p.unit.s) return p.unit; } catch { }
  return P;
}
function nameOfId(id) { if (!online()) return 'you'; try { const p = NET.players().find(q => q.id === id); return p ? (p.me ? 'you' : p.name || 'a friend') : 'you'; } catch { return 'you'; } }

// ---------------------------------------------------------------- houses: this one, home, the safehouse door
function W() { return ZA() && ZA().world; }
function houseNear(x, z, r = 22) {
  const w = W(); if (!w || !w.houses) return null;
  let h = w.houseAt ? w.houseAt(x, z) : null;
  if (h && h.front && !h.store) return h;
  let best = null, bd = r;
  for (const q of w.houses) { if (!q.front || q.store) continue; const d = Math.hypot(q.front.x - x, q.front.z - z); if (d < bd) { bd = d; best = q; } }
  return best;
}
// js/safehouse.js (if it's there: built by somebody else, so every bit of it is optional)
function safeAPI() { const z = ZA(); return window.ZA_SAFE || window.ZA_SAFEHOUSE || (z && (z.SAFE || z.SAFEHOUSE)) || null; }
function safeSpot() {
  const S = safeAPI(); if (!S) return null;
  try {
    const val = k => (typeof S[k] === 'function' ? S[k]() : S[k]);
    const st = S.ST, mine = st && st.h != null && (!st.map || st.map === (W() && W().mapId));
    const h = (mine && typeof S.houseRec === 'function' ? S.houseRec() : null) || val('house') || null, D = val('door') || (h && h.front) || null;
    if (!D && !h) return null;
    return { h: h && h.front ? h : null, D: D && isFinite(D.x) ? D : (h && h.front) || null };
  } catch { return null; }
}
function homeHouse(Q) {
  const s = safeSpot(); if (s && s.h) return s.h;
  const G = ZA() && ZA().G; if (G && G.home && G.home.front) return G.home;
  if (Q && Q.homeH) return Q.homeH;
  const L = leaderOf(Q && Q.by); return L ? houseNear(L.s.pos.x, L.s.pos.z, 80) : null;
}
// the spot outside a door, facing out: { x, z, yaw }
function doorOut(D, h) {
  const w = W(); if (!D) return null;
  if (h && h.front === D) { const k = KIT.doorway(h); return { x: k.out[0] + Math.sin(k.yawOut) * 0.5, z: k.out[1] + Math.cos(k.yawOut) * 0.5, yaw: k.yawOut, D }; }
  const yaw = D.yaw || 0;
  for (const sg of [1, -1]) { const ox = Math.sin(yaw) * sg, oz = Math.cos(yaw) * sg, x = D.x + ox * 1.8, z = D.z + oz * 1.8; if (w.walkable(x, z) && !(w.houseAt && w.houseAt(x, z))) return { x, z, yaw: Math.atan2(ox, oz), D }; }
  return { x: D.x + Math.sin(yaw) * 1.8, z: D.z + Math.cos(yaw) * 1.8, yaw, D };
}
function guardSpot(Q) {
  const s = safeSpot(); if (s && s.D) return doorOut(s.D, s.h);
  const h = homeHouse(Q); return h ? doorOut(h.front, h) : null;
}
// somewhere inside a house to wait: the middle of a room nobody's furniture is on
function insideSpot(h) {
  const w = W(), k = KIT.doorway(h);
  for (let r = 0; r < 5; r += 0.5) for (let a = 0; a < 6.28; a += 0.7) { const x = h.x + Math.cos(a) * r, z = h.z + Math.sin(a) * r; if (w.walkable(x, z) && w.houseAt && w.houseAt(x, z) === h) return { x, z }; }
  return { x: k.inn[0], z: k.inn[1] };
}

// ---------------------------------------------------------------- joining, orders, leaving (the host decides)
function canJoin(u) { return u && u.active && u.alive && !u.gone && !u.zu && u.role === 'surv' && !u.squad && !u.hostile && u.st !== 'ko' && u.st !== 'down' && !u.heli && !u.boarded; }
function join(u, by) {
  if (!canJoin(u)) return 'no';
  if (u.distrust) { say(u, LINES.cold); return 'cold'; }
  if (SQ.list.length >= MAX) { say(u, LINES.full); return 'full'; }
  const T = traitOf(u);
  u.squad = { order: 'follow', by, t: 0, st: '', trait: T.k, gun: T.gun || null, mag: 15, ammo: 15, cool: 0, aimK: 0, recoil: 0, bag: [], spotT: 0, bitSaid: !!u.infectAt, k: SQ.list.length };
  u.tag = false; u.st = 'idle'; u.path = null; u.enter = null; u.home = null; u.holdT = 0; u.loot = null; u.target = null;
  if (u.s.act) u.s.stopAct(0.2);
  if (!u.mel) { /* (becomeSurvivor made one: just in case) */ }
  if (!T.gun) { u.weapon = T.mel || 'bat'; u.fistsOnly = false; if (u.mel) u.mel.set(u.weapon); }
  else { u.weapon = null; if (u.mel) u.mel.hideAll(); }
  SQ.list.push(u);
  const first = !u.sqMet; u.sqMet = true;
  say(u, first ? T.line : pick(LINES.join), first ? 4.5 : 2.6);
  if (first) KIT.later(() => u.alive && u.squad && say(u, LINES.join), 4.8);
  tell(by, `${nm(u)} joined your squad — ${T.k}, ${T.gun ? 'a pistol' : (MELEE[u.weapon] && MELEE[u.weapon].name || u.weapon || 'fists').toString().toLowerCase()}`, 'good');
  publish(); return 'ok';
}
function leave(u, why = 'order') {
  const i = SQ.list.indexOf(u); if (i >= 0) SQ.list.splice(i, 1);
  if (!u.squad) return;
  const Q = u.squad; u.squad = null;
  if (Q.gunMesh) { Q.gunMesh.removeFromParent(); Q.gunMesh = null; }
  if (u.alive && !u.gone) { u.st = 'idle'; u.t = rnd(2, 4); u.path = null; u.target = null; if (why === 'order') say(u, LINES.leave); }
  SQ.list.forEach((v, k) => { v.squad.k = k; });
  publish();
}
function setOrder(u, order, by, at = null) {
  const Q = u && u.squad; if (!Q || !ORD[order]) return;
  const L = leaderOf(by);
  Q.order = order; Q.by = by; Q.st = ''; Q.t = 0; Q.cover = null; Q.ret = false; u.path = null; u.target = null;
  if (u.s.act) u.s.stopAct(0.2);
  if (order === 'hold') Q.at = at || { x: u.s.pos.x, z: u.s.pos.z };
  if (order === 'search') {
    const src = at || (L ? { x: L.s.pos.x, z: L.s.pos.z } : { x: u.s.pos.x, z: u.s.pos.z });
    Q.house = houseNear(src.x, src.z);
    if (!Q.house) { Q.order = 'follow'; say(u, ['There\'s no house here.', 'What house? There\'s nothing here.']); publish(); return; }
    Q.found = []; Q.done = new Set(); Q.st = 'door'; Q.until = C.t + 120;
  }
  if (order === 'guard') { Q.post = guardSpot(Q); if (!Q.post) { Q.order = 'hold'; Q.at = { x: u.s.pos.x, z: u.s.pos.z }; } }
  if (order === 'home') { Q.homeH = homeHouse(Q); if (Q.homeH) { Q.homeAt = insideSpot(Q.homeH); } else { Q.order = 'hold'; Q.at = { x: u.s.pos.x, z: u.s.pos.z }; } }
  say(u, LINES[Q.order] || LINES.follow);
  publish();
}
function orderAll(order, by, at, only = -1) {
  const L = only >= 0 ? [ppl()[only]].filter(u => u && u.squad) : [...SQ.list];
  L.forEach((u, k) => KIT.later(() => setOrder(u, order, by, at), k * 0.45));   // one after the other, not a chorus
}
function heal(u, by, item) {
  const Q = u && u.squad; if (!Q || !u.alive) return false;
  if (item === 'antibiotics') { if (u.infectAt) { u.infectAt += 120; u.sickSaid = false; } say(u, LINES.thanks); publish(); return true; }
  u.hp = Math.min(u.maxHp || 100, u.hp + (item === 'medkit' ? 70 : 32)); u.hpSeen = u.hp; u.bleed = 0;
  if (!u.s.act && !u.s.up) u.s.playUp('Interact', { rate: 0.8, fade: 0.2, fadeAt: 1.2 });
  KIT.later(() => say(u, u.infectAt ? ['Thanks. But it\'s a bite... a bandage won\'t fix a bite.', 'Thanks. It still burns, though.'] : LINES.thanks, 3), 0.9);
  publish(); return true;
}
function giveAmmo(u, n) { const Q = u && u.squad; if (!Q || !Q.gun) return; Q.ammo += n; if (Q.mag <= 0) Q.reloadT = 1.7; say(u, ['Okay, thanks. Loaded.', 'Thanks — that\'ll help.']); publish(); }
// a message on whoever asked's screen
function tell(id, text, kind = 'grey') {
  if (!online() || id == null || id === me()) { try { A().toast(text, kind, 'person'); } catch { } return; }
  try { NET.event('sqmsg', { text, kind }, { to: id }); } catch { }
}

// ---------------------------------------------------------------- online: asking the host, and what the host tells us
function ask(a, data = {}) {
  if (!client()) return hostDo(a, data, me());
  try { NET.event('sqq', { a, ...data }, { to: NET.hostId() }); } catch { }
}
function hostDo(a, d, from) {
  const u = d.i != null ? ppl()[d.i] : null;
  if (a === 'join') return join(u, from);
  if (a === 'order') return orderAll(d.o, from, d.x != null ? { x: d.x, z: d.z } : null, d.i != null ? d.i : -1);
  if (a === 'leave' && u && u.squad) return leave(u);
  if (a === 'heal' && u && u.squad) return heal(u, from, d.item);
  if (a === 'ammo' && u && u.squad) return giveAmmo(u, d.n | 0);
}
let netHooked = false;
function hookNet() {
  if (netHooked) return; netHooked = true;
  try {
    NET.on('event', m => {
      const d = m && m.d; if (!d || d.k !== 'ev' || !d.data) return;
      if (d.type === 'sqq' && online() && !client()) hostDo(d.data.a, d.data, m.from);
      else if (d.type === 'sqmsg' && online()) { try { A().toast(d.data.text, d.data.kind || 'grey', 'person'); } catch { } }
      else if (d.type === 'sqgive' && online()) receive(d.data.items || [], d.data.who || 'Your squad');
      else if (d.type === 'sqfx' && client()) shotFx(d.data);
    });
  } catch (e) { console.warn('[squad] net', e); }
}
// what everybody sees: [index, name, hp %, order, by, gun, trait, bitten, look]
let pubT = 0;
function publish() {
  if (!online() || client()) return;
  const r = [];
  const Pls = (() => { try { return NET.players().map(p => (p.me ? ZA().P && ZA().P.s.pos : p.pos)).filter(Boolean); } catch { return []; } })();
  for (const u of ppl()) if (canJoin(u) && Pls.some(p => Math.hypot(p.x - u.s.pos.x, p.z - u.s.pos.z) < 40)) r.push([ppl().indexOf(u), u.name || '']);
  NET.shared.sq = {
    m: SQ.list.map(u => { const Q = u.squad, T = Q.tgt; return [ppl().indexOf(u), u.name || '', Math.round(100 * u.hp / (u.maxHp || 100)), Q.order, Q.by, Q.gun ? 1 : 0, Q.trait, u.infectAt ? 1 : 0, u.lookKey || '', T ? Math.round(T.x * 10) / 10 : null, T ? Math.round(T.z * 10) / 10 : null, Q.ammo + Q.mag]; }),
    r, say: SQ.sayQ.slice(),
  };
}

// ---------------------------------------------------------------- the AI (people.js think() hands a squad member to us)
const tmpA = V(), tmpB = V();
function crowdOn(u, r = 5) { let n = 0, cx = 0, cz = 0; for (const z of Z.list) { if (!z.active || !z.alive) continue; const d = Math.hypot(z.s.pos.x - u.s.pos.x, z.s.pos.z - u.s.pos.z); if (d < r) { n++; cx += z.s.pos.x; cz += z.s.pos.z; } } return n ? { n, x: cx / n, z: cz / n } : { n: 0 }; }
function seeZ(u, z) { return W().los(tmpA.set(u.s.pos.x, (u.s.pos.y || 0) + 1.5, u.s.pos.z), tmpB.set(z.s.pos.x, (z.s.pos.y || 0) + 1.4, z.s.pos.z)); }
// the one to deal with: near them, near the anchor (you / the spot they hold), and one they can see
function threat(u, ax, az, R) {
  const gun = !!u.squad.gun && (u.squad.ammo + u.squad.mag) > 0, reach = gun ? 24 : 11;
  let best = null, bs = 1e9;
  for (const z of Z.list) {
    if (!z.active || !z.alive) continue;
    const d = Math.hypot(z.s.pos.x - u.s.pos.x, z.s.pos.z - u.s.pos.z); if (d > reach) continue;
    const da = Math.hypot(z.s.pos.x - ax, z.s.pos.z - az); if (da > R * (gun ? 1.6 : 1) + (z.z && z.z.state === 'chase' ? 4 : 0) && d > 4) continue;
    const s = d + da * 0.5 - (z.z && z.z.state === 'chase' ? 3 : 0);
    if (s < bs && (d < 2.5 || seeZ(u, z))) { bs = s; best = z; }
  }
  return best;
}
function walkTo(u, x, z, speed, cmd, dt) {
  const S = u.s, d = Math.hypot(x - S.pos.x, z - S.pos.z);
  if (d < 0.6) { u.path = null; return true; }
  const end = u.path && u.path.length ? u.path[u.path.length - 1] : null;
  if (!end || Math.hypot(end[0] - x, end[1] - z) > 1.2 || C.t > (u.squad.repath || 0)) { u.squad.repath = C.t + (d > 25 ? 3 : 1.5); KIT.go(u, x, z, 40000); }
  if (KIT.follow(u, speed, cmd, dt)) { u.path = null; return d < 1.2; }
  // a shut door the street people won't touch (a locked one: your house, the safehouse): they've got the key
  if ((u.stuckT || 0) > 0.6 && C.t > (u.squad.doorT || 0)) {
    u.squad.doorT = C.t + 0.5; const w = W();
    for (const D of w.doors) {
      if (D.broken || D.want > 0.5 || Math.hypot(D.x - S.pos.x, D.z - S.pos.z) > 1.6) continue;
      const h = w.houses.find(q => q.front === D); if (D.locked && h && KIT.taken(h, u)) continue;
      w.setDoor(D, true); try { ZA().SND.door('open', V(D.x, 1, D.z)); } catch { } KIT.handOn(u, D);
      if (!u.doorsOpen.some(o => o.D === D)) u.doorsOpen.push({ D, t: C.t, side: Math.sign((S.pos.x - D.x) * Math.sin(D.yaw) + (S.pos.z - D.z) * Math.cos(D.yaw)) || 1 });
      break;
    }
  }
  return false;
}
function anchor(u, L) {
  const Q = u.squad;
  if (Q.order === 'hold') return [Q.at.x, Q.at.z, 12];
  if (Q.order === 'guard' && Q.post) return [Q.post.x, Q.post.z, 14];
  if (Q.order === 'home' && Q.homeAt) return [Q.homeAt.x, Q.homeAt.z, 8];
  if (Q.order === 'search') return [u.s.pos.x, u.s.pos.z, 6];
  return L ? [L.s.pos.x, L.s.pos.z, 10] : [u.s.pos.x, u.s.pos.z, 10];
}
// fall back somewhere they can't all reach at once: behind a car, a wall, a fence (the dead lose sight of you), toward you
function coverFrom(u, cx, cz, L) {
  const w = W(), S = u.s; let best = null, bs = -1e9;
  const away = Math.atan2(S.pos.x - cx, S.pos.z - cz);
  for (let k = 0; k < 12; k++) {
    const a = away + (k - 5.5) * 0.32, r = rnd(5, 9), x = S.pos.x + Math.sin(a) * r, z = S.pos.z + Math.cos(a) * r;
    if (!w.walkable(x, z)) continue;
    const hid = !w.los(tmpA.set(cx, 1.3, cz), tmpB.set(x, 1.0, z));
    const s = (hid ? 6 : 0) + Math.hypot(x - cx, z - cz) * 0.6 - (L ? Math.hypot(x - L.s.pos.x, z - L.s.pos.z) * 0.15 : 0);
    if (s > bs) { bs = s; best = { x, z, hid }; }
  }
  return best;
}
function squadAI(u, dt, P, Wd, cmd) {
  const Q = u.squad, S = u.s; if (!Q) return null;
  if (!u.alive || u.st === 'down') return null;
  if (u.infectAt && !Q.bitSaid) { Q.bitSaid = true; say(u, LINES.bit, 3); tell(Q.by, `${nm(u)} was bitten`, 'bad'); publish(); }
  Q.t += dt; Q.cool -= dt; Q.spotT -= dt;
  const L = leaderOf(Q.by);
  const [ax, az, R] = anchor(u, L);
  Q.tgt = null;
  // ---- the dead: fight, or fall back to cover when there are too many
  const T = threat(u, ax, az, R);
  if (T) {
    const crowd = crowdOn(u, 5.5), d = Math.hypot(T.s.pos.x - S.pos.x, T.s.pos.z - S.pos.z);
    if (Q.spotT <= 0 && d > 4) { Q.spotT = 25; say(u, LINES.spot, 2); }
    if (crowd.n >= 3 && !(Q.cover && C.t < Q.cover.until)) { const c = coverFrom(u, crowd.x, crowd.z, L); if (c) { Q.cover = { ...c, until: C.t + 5 }; if (Q.spotT < 20) { Q.spotT = 25; say(u, LINES.many, 2); } } }
    if (Q.cover && C.t < Q.cover.until && Math.hypot(Q.cover.x - S.pos.x, Q.cover.z - S.pos.z) > 0.8 && d < 6) {
      walkTo(u, Q.cover.x, Q.cover.z, KIT.run(u), cmd, dt); cmd.urgent = true;
      if (Q.gun) aimAt(u, T, cmd, dt, false);
      return cmd;
    }
    if (Q.gun && (Q.ammo + Q.mag) > 0) return gunFight(u, T, d, cmd, dt);
    return meleeFight(u, T, d, cmd, dt);
  }
  Q.cover = null; Q.aimK = Math.max(0, Q.aimK - dt * 2);
  if (Q.gun && (Q.ammo + Q.mag) <= 0 && !Q.dry) { Q.dry = true; say(u, LINES.dry, 3); if (u.mel) { u.weapon = 'knife'; u.mel.set('knife'); } }
  if (Q.gun && Q.mag <= 0 && Q.ammo > 0 && !(Q.reloadT > 0)) Q.reloadT = 1.7;
  if (Q.reloadT > 0) { Q.reloadT -= dt; if (Q.reloadT <= 0) { const n = Math.min(15, Q.ammo); Q.mag += n; Q.ammo -= n; } }
  // ---- the order
  const o = Q.order;
  if (o === 'follow') return followStep(u, L, cmd, dt);
  if (o === 'hold') { if (walkTo(u, Q.at.x, Q.at.z, S.vw * 1.2, cmd, dt)) idleLook(u, cmd, L, null); return cmd; }
  if (o === 'guard') { const p = Q.post; if (walkTo(u, p.x, p.z, Math.hypot(p.x - S.pos.x, p.z - S.pos.z) > 12 ? KIT.run(u) : S.vw * 1.2, cmd, dt)) { cmd.face = p.yaw + Math.sin(C.t * 0.3 + u.i) * 0.5; Q.st = 'post'; } return cmd; }
  if (o === 'home') { const p = Q.homeAt; if (walkTo(u, p.x, p.z, Math.hypot(p.x - S.pos.x, p.z - S.pos.z) > 14 ? KIT.run(u) : S.vw * 1.1, cmd, dt)) { Q.st = 'in'; idleLook(u, cmd, null, Q.homeH && Q.homeH.front); } return cmd; }
  if (o === 'search') return searchStep(u, L, cmd, dt);
  return cmd;
}
function idleLook(u, cmd, L, D) {
  const S = u.s;
  if (L && Math.hypot(L.s.pos.x - S.pos.x, L.s.pos.z - S.pos.z) < 6) cmd.face = Math.atan2(L.s.pos.x - S.pos.x, L.s.pos.z - S.pos.z);
  else if (D) cmd.face = Math.atan2(D.x - S.pos.x, D.z - S.pos.z);
  else cmd.face = S.yaw + Math.sin(C.t * 0.25 + u.i * 2) * 0.02;
}
// a few steps behind you, off to one side; each to their own place in the line
function followStep(u, L, cmd, dt) {
  const S = u.s; if (!L) return cmd;
  const k = u.squad.k || 0, py = L.s.yaw, sd = [1.4, -1.4, 0][k % 3], bk = 2.4 + (k === 2 ? 1.3 : 0);
  let bx = L.s.pos.x - Math.sin(py) * bk + Math.cos(py) * sd, bz = L.s.pos.z - Math.cos(py) * bk - Math.sin(py) * sd;
  if (!W().walkable(bx, bz)) { bx = L.s.pos.x; bz = L.s.pos.z; }
  const dL = Math.hypot(L.s.pos.x - S.pos.x, L.s.pos.z - S.pos.z), dG = Math.hypot(bx - S.pos.x, bz - S.pos.z);
  // you drove off / they're way behind and nobody's looking: they catch up (the way the dog does)
  if (dL > 70 && !S.visible) { const w = W(); for (let a = 0; a < 6.28; a += 0.5) { const x = L.s.pos.x - Math.sin(py + a) * (6 + k), z = L.s.pos.z - Math.cos(py + a) * (6 + k); if (w.walkable(x, z)) { S.place(x, z, py); u.path = null; break; } } return cmd; }
  if (dG > 1.2 && (dL > 3.6 || u.path)) {
    const sp = dL > 12 ? KIT.run(u) : Math.max(S.vw, Math.min(S.vw * 1.7, (L.s.speed || S.vw) * 1.05));
    if (walkTo(u, bx, bz, sp, cmd, dt)) u.path = null;
    return cmd;
  }
  u.path = null;
  if (dL < 1.4) { cmd.move = Math.atan2(S.pos.x - L.s.pos.x, S.pos.z - L.s.pos.z); cmd.speed = S.vw * 0.6; }
  cmd.face = py + (k === 0 ? 0.5 : k === 1 ? -0.5 : Math.PI * 0.9) * (u.squad.gun ? 1 : 0.6);   // eyes out, covering your sides and your back
  return cmd;
}
function meleeFight(u, z, d, cmd, dt) {
  const S = u.s, Q = u.squad;
  if (!u.weapon) { u.weapon = 'fists'; if (u.mel) u.mel.set('fists'); }
  const face = Math.atan2(z.s.pos.x - S.pos.x, z.s.pos.z - S.pos.z), reach = (MELEE[u.weapon] || MELEE.fists).reach;
  cmd.face = face; cmd.urgent = true;
  if (d > reach * 0.9) { cmd.move = face; cmd.speed = S.vw * (d > 4 ? 2.2 : 1.6); }
  else if (d < 0.75) { cmd.move = face + Math.PI; cmd.speed = S.vw; }
  u.swingT = (u.swingT || 0) - dt;
  if (d < reach + 0.3 && u.swingT <= 0 && Math.abs(wrapPi(face - S.yaw)) < 0.5 && u.mel) { u.swingT = rnd(0.6, 1.0); u.mel.attack(100); ZA().SND.swing(0.5, S.pos); u.target = z; }
  Q.tgt = { x: z.s.pos.x, z: z.s.pos.z };
  return cmd;
}
// ---- the pistol: both hands up, a breath to line it up, a real shot (and a clear line: never through you)
function aimAt(u, z, cmd, dt, still = true) {
  const Q = u.squad, S = u.s; Q.aimP = Q.aimP || V();
  const head = z.head && z.head.lengthSq() > 0 && Q.head;
  if (head) Q.aimP.copy(z.head); else Q.aimP.set(z.s.pos.x, (z.s.pos.y || 0) + 1.25 * (z.sizeK || 1), z.s.pos.z);
  Q.tgt = { x: Q.aimP.x, z: Q.aimP.z, y: Q.aimP.y };
  if (still) cmd.face = Math.atan2(z.s.pos.x - S.pos.x, z.s.pos.z - S.pos.z);
  Q.aimK = Math.min(1, Q.aimK + dt * 3);
}
function gunFight(u, z, d, cmd, dt) {
  const S = u.s, Q = u.squad;
  if (u.weapon) { u.weapon = null; if (u.mel) u.mel.hideAll(); }
  if (Q.reloadT > 0) { Q.reloadT -= dt; if (Q.reloadT <= 0) { const n = Math.min(15, Q.ammo); Q.mag += n; Q.ammo -= n; } }
  else if (Q.mag <= 0 && Q.ammo > 0) { Q.reloadT = 1.7; if (Math.random() < 0.5) say(u, LINES.reload, 1.6); }
  if (d < 2.2) { cmd.move = Math.atan2(S.pos.x - z.s.pos.x, S.pos.z - z.s.pos.z); cmd.speed = S.vw * 1.5; }   // too close for a gun: step back
  if (Q.newT !== z) { Q.newT = z; Q.cool = Math.max(Q.cool, rnd(0.35, 0.6)); Q.head = Math.random() < 0.45; }   // a new one: a breath to line it up
  aimAt(u, z, cmd, dt);
  const faced = Math.abs(wrapPi(Math.atan2(z.s.pos.x - S.pos.x, z.s.pos.z - S.pos.z) - S.yaw)) < 0.3;
  if (Q.cool <= 0 && Q.mag > 0 && !(Q.reloadT > 0) && Q.aimK > 0.8 && faced) { Q.cool = rnd(0.45, 0.8) + (d > 14 ? 0.3 : 0); shoot(u, z); }
  return cmd;
}
const mz = V(), dir = V(), up = V(0, 1, 0);
function muzzleOf(u, out) { const Q = u.squad; const g = Q.gunMesh; if (g && g.visible) { out.copy(g.userData.muzzle || V(0, 0.03, 0.17)).applyQuaternion(g.quaternion).add(g.position); return out; } return u.s.B.RightHand.getWorldPosition(out); }
function shoot(u, z) {
  const Q = u.squad, w = W(), Z0 = ZA(), WP = WEAPONS.pistol;
  muzzleOf(u, mz);
  dir.subVectors(Q.aimP, mz); const L = dir.length(); if (L < 0.2) return; dir.divideScalar(L);
  // the line: nothing of ours in it (you, a teammate, another survivor), and no wall
  const wh = w.ray(mz, dir, L + 0.5); if (wh && wh.t < L - 0.4) { Q.cool = 0.3; Q.nW = (Q.nW || 0) + 1; return; }
  const first = rayUnits(mz, dir, L + 0.6, u);
  if (first && first.unit && !first.unit.zombie) { Q.cool = 0.4; Q.nF = (Q.nF || 0) + 1; if (Math.random() < 0.15) say(u, ['Move! I can\'t get a shot!', 'Get out of the way!'], 1.8); return; }
  // a little spread: they're good, not perfect
  const sp = 0.012 + (Q.head ? 0.006 : 0); dir.x += rnd(-sp, sp); dir.y += rnd(-sp, sp); dir.z += rnd(-sp, sp); dir.normalize();
  const hit = rayUnits(mz, dir, WP.range * 1.5, u);
  Q.mag--; Q.recoil = 1; Q.nS = (Q.nS || 0) + 1;
  try { Z0.SND.gun('pistol', mz.clone()); } catch { }
  try { Z0.fx.muzzle(mz.clone(), dir.clone(), 0.7, !C.mobile); } catch { }
  C.noises.push({ x: mz.x, z: mz.z, t: C.t, team: u.team, unit: u, loud: WP.loud });
  if (online() && !client()) { try { NET.event('sqfx', { a: [mz.x, mz.y, mz.z, dir.x, dir.y, dir.z].map(v => Math.round(v * 100) / 100) }); } catch { } }
  if (hit && hit.unit && hit.unit.zombie && hit.unit.alive) {
    const v = hit.unit, part = hit.part || 'body', p = mz.clone().addScaledVector(dir, hit.t);
    try { Z0.fx.blood(p, dir.clone(), part === 'head' ? 1 : 0.6); } catch { }
    damage(v, WP.dmg * (part === 'head' ? 3.2 : part === 'legs' ? 0.7 : 1) * rnd(0.9, 1.1), u, { part, dir: dir.clone(), weapon: 'pistol', point: p });
  } else if (!hit) { const h2 = w.ray(mz, dir, 60); if (h2) try { Z0.SND.impact(mz.clone().addScaledVector(dir, h2.t), h2.mat || 'concrete', 0.5); } catch { } }
}
function shotFx(d) {
  const a = d && d.a; if (!a) return; const Z0 = ZA();
  const p = V(a[0], a[1], a[2]), q = V(a[3], a[4], a[5]);
  try { Z0.SND.gun('pistol', p); Z0.fx.muzzle(p, q, 0.7, false); } catch { }
}

// ---- searching a house: in the front door, through the cupboards, back to you with what they found
const SKIP = new Set(['corpse', 'escape', 'radio', 'tv', 'airdrop', 'panel']);
function nextBox(u) {
  const Q = u.squad, h = Q.house, S = u.s; let best = null, bd = 1e9;
  for (const c of W().containers) {
    if (c.house !== h || c.searched || c.hidden || SKIP.has(c.kind) || c.fixed || c.note || c.mapNote || c.dyn || Q.done.has(c)) continue;
    const d = Math.hypot(c.x - S.pos.x, c.z - S.pos.z); if (d < bd) { bd = d; best = c; }
  }
  return best;
}
function searchStep(u, L, cmd, dt) {
  const Q = u.squad, S = u.s, h = Q.house, w = W();
  if (C.t > Q.until && Q.st !== 'back') { endBox(u); Q.st = 'back'; }
  if (Q.st === 'door') {
    const k = KIT.doorway(h);
    if (h.front.locked && KIT.taken(h, u)) { say(u, LINES.locked, 3); Q.st = 'back'; return cmd; }
    if (walkTo(u, k.out[0], k.out[1], Math.hypot(k.out[0] - S.pos.x, k.out[1] - S.pos.z) > 12 ? KIT.run(u) : S.vw * 1.3, cmd, dt)) {
      const D = h.front;
      if (D.want < 0.5 && !D.broken) { w.setDoor(D, true); try { ZA().SND.door('open', V(D.x, 1, D.z)); } catch { } KIT.handOn(u, D); u.doorsOpen.push({ D, t: C.t, side: 1 }); }
      Q.st = 'box'; Q.box = null;
    }
    return cmd;
  }
  if (Q.st === 'box') {
    if (!Q.box) { Q.box = nextBox(u); Q.boxT = 0; if (!Q.box || Q.done.size >= 5) { Q.st = 'back'; return cmd; } }
    const c = Q.box; Q.boxT += dt;
    const st = c.stand && w.walkable(c.stand.x, c.stand.z) ? c.stand : { x: c.x, z: c.z };
    if (Q.boxT > 14 || c.searched) { Q.done.add(c); Q.box = null; return cmd; }
    if (walkTo(u, st.x, st.z, S.vw * 1.2, cmd, dt) || Math.hypot(c.x - S.pos.x, c.z - S.pos.z) < 1.5) {
      const I = searchInfo(c); Q.st = 'rummage'; Q.sT = I.t * 1.2 + 0.5; Q.opened = false;
      S.yaw = c.stand && c.stand.yaw != null ? c.stand.yaw : Math.atan2(c.x - S.pos.x, c.z - S.pos.z);
      S.play(I.anim, { loop: true, fade: 0.25, rate: I.anim === 'Interact' ? 0.55 : 0.9, from: I.anim === 'Chest_Open' ? 0.2 : 0 });
      try { ZA().SND.rummage(c.kind, Q.sT, V(c.x, c.y, c.z), { events: false }); } catch { }
    }
    return cmd;
  }
  if (Q.st === 'rummage') {
    const c = Q.box; Q.sT -= dt; cmd.face = Math.atan2(c.x - S.pos.x, c.z - S.pos.z);
    if (!Q.opened && Q.sT < 2) { Q.opened = true; if (w.open(c)) try { ZA().SND.opening(c.car ? 'car' : c.kind === 'fridge' ? 'fridge' : c.parts && c.parts[0] && c.parts[0].kind === 'slide' ? 'slide' : 'door', V(c.x, c.y, c.z)); } catch { } if (c.parts && c.parts[0] && c.parts[0].knob) { u.handT = 0.001; u.handK = c.parts[0].knob; } }
    if (Q.sT <= 0) {
      S.stopAct(0.3); u.handT = 0;
      if (!c.searched) { c.searched = true; c.takenBy = u.name; const got = rollLoot(c.kind).filter(([id]) => ITEMS[id]); for (const [id, n] of got) { const f = Q.found.find(x => x[0] === id); if (f) f[1] += n; else Q.found.push([id, n]); } if (got.length && Math.random() < 0.5) say(u, [`${ITEMS[got[0][0]].name}. Good.`, 'Got something.', 'Ha. Look at this.'], 2); }
      Q.done.add(c); Q.box = null; Q.st = 'box';
    }
    return cmd;
  }
  if (Q.st === 'back') {
    if (!L) { Q.order = 'follow'; return cmd; }
    const dL = Math.hypot(L.s.pos.x - S.pos.x, L.s.pos.z - S.pos.z);
    if (dL < 2.4) {
      if (Q.found.length) { say(u, LINES.give, 2.4); S.playUp('Interact', { rate: 1, fade: 0.15, fadeAt: 0.9 }); handOver(Q.by, Q.found, nm(u)); }
      else say(u, LINES.none, 2.4);
      Q.found = []; Q.order = 'follow'; Q.st = ''; publish(); return cmd;
    }
    walkTo(u, L.s.pos.x, L.s.pos.z, dL > 10 ? KIT.run(u) : S.vw * 1.3, cmd, dt);
    return cmd;
  }
  return cmd;
}
function endBox(u) { const Q = u.squad; if (Q.st === 'rummage') { u.s.stopAct(0.3); u.handT = 0; } Q.box = null; }
function handOver(by, items, who) {
  if (!online() || by === me()) return receive(items, who);
  try { NET.event('sqgive', { items, who }, { to: by }); } catch { }
}
function receive(items, who) {
  const Z0 = ZA(); if (!Z0) return; const got = [];
  for (const [id, n] of items) { if (!ITEMS[id]) continue; Z0.addItem(id, n); got.push(`${n > 1 ? n + ' × ' : ''}${ITEMS[id].name}`); }
  if (!got.length) return;
  try { A().toast(`${who} found: ${got.join(', ')}`, 'good', 'bag'); Z0.SND.pickup && Z0.SND.pickup('item'); } catch { }
}

// ---- after the body's pose: the pistol in both hands (people.js PPL.squadPost; a client draws the host's the same)
const hF = V(), hS = V(), hP = V(), gX = V(), gU = V(), gM = new THREE.Matrix4();
function gunPose(u, dt, aimP, aimK) {
  const Q = u.squad || u.sqView, S = u.s; if (!Q) return;
  const show = S.visible && u.alive && !S.dead && !S.act;
  if (!Q.gunMesh) { Q.gunMesh = makeWeaponMesh('pistol'); ZA().scene.add(Q.gunMesh); }
  const g = Q.gunMesh; g.visible = show; if (!show) return;
  Q.recoil = Math.max(0, (Q.recoil || 0) - dt * 9);
  const k = clamp(aimK, 0, 1), yaw = S.yaw, py = (S.pos.y || 0) + 1.36 * (u.sizeK || 1);
  // where the gun points: at the target when aiming, down in front of them when not
  if (aimP && k > 0.05) { hF.set(aimP.x - S.pos.x, aimP.y - py, aimP.z - S.pos.z).normalize(); }
  else hF.set(Math.sin(yaw), -0.75, Math.cos(yaw)).normalize();
  if (aimP && k < 1) { gX.set(Math.sin(yaw), -0.75, Math.cos(yaw)).normalize(); hF.lerp(gX, 1 - k).normalize(); }
  hF.y += Q.recoil * 0.12; hF.normalize();
  hS.crossVectors(hF, up).normalize();   // to their right
  const reachK = 0.3 + 0.18 * k;
  hP.set(S.pos.x, py - 0.26 * (1 - k), S.pos.z).addScaledVector(hF, reachK).addScaledVector(hS, 0.06 * (1 - k)).addScaledVector(V(Math.sin(yaw), 0, Math.cos(yaw)), -Q.recoil * 0.04);
  S.reach(1, { p: hP.clone(), f: hF.clone(), s: V(0, -1, 0).addScaledVector(hF, -hF.y).normalize(), curl: 0.9, trigger: true, blend: true }, 0.95);
  if (k > 0.3) S.reach(-1, { p: hP.clone().addScaledVector(hS, -0.04).addScaledVector(up, -0.03), f: hF.clone(), s: V(0, -1, 0).addScaledVector(hF, -hF.y).normalize(), curl: 0.8, blend: true }, 0.85 * k);
  // the gun in the right hand, along the aim
  gU.set(0, 1, 0); gX.crossVectors(gU, hF).normalize(); gU.crossVectors(hF, gX);
  gM.makeBasis(gX, gU, hF); g.quaternion.setFromRotationMatrix(gM);
  S.B.RightHand.getWorldPosition(g.position); g.position.addScaledVector(hF, 0.035); g.updateMatrix(); g.updateMatrixWorld(true);
}
function squadPost(u, dt) {
  const Q = u.squad; if (!Q) return;
  if (Q.gun && (Q.ammo + Q.mag) > 0) gunPose(u, dt, Q.tgt && Q.aimP, Q.aimK);
  else if (Q.gunMesh) Q.gunMesh.visible = false;
}

// ---------------------------------------------------------------- the chooser: talk to a survivor, a squad member's orders
const SLOTS = Array.from({ length: 8 }, (_, i) => ({ x: 99999, z: 99999, y: 1.35, floorY: 0, slot: i, u: null, member: false, idx: -1 }));
let spInst = null, spCache = null;
function slotInst() { const L = ACT.instances; if (L !== spInst) { spInst = L; spCache = (L || []).filter(i => i.def.id === 'squad.p'); } return spCache || []; }
function viewList() {   // [{ u, idx, name, hp, order, gun, trait, bitten, member }]
  if (client()) return SQ.view || { m: [], r: [] };
  const m = SQ.list.map(u => ({ u, idx: ppl().indexOf(u), name: nm(u), hp: Math.round(100 * u.hp / (u.maxHp || 100)), order: u.squad.order, by: u.squad.by, gun: !!u.squad.gun, ammo: u.squad.ammo + u.squad.mag, trait: u.squad.trait, bitten: !!u.infectAt, member: true }));
  const r = []; for (const u of ppl()) if (canJoin(u)) r.push({ u, idx: ppl().indexOf(u), name: nm(u), member: false });
  return { m, r };
}
function updateSlots() {
  const Z0 = ZA(), P = Z0 && Z0.P; const I = slotInst();
  for (const s of SLOTS) { s.u = null; s.x = s.z = 99999; }
  if (P && P.alive) {
    const V0 = viewList(); let n = 0;
    for (const e of [...V0.m, ...V0.r]) {
      if (n >= SLOTS.length) break; const u = e.u; if (!u || !u.s || !u.active || u.gone || !u.alive) continue;
      if (Math.hypot(u.s.pos.x - P.s.pos.x, u.s.pos.z - P.s.pos.z) > 3) continue;
      const s = SLOTS[n++]; s.u = u; s.e = e; s.member = e.member; s.x = u.s.pos.x; s.z = u.s.pos.z; s.floorY = u.s.gy || u.s.pos.y || 0;
    }
  }
  for (const i of I) { const s = SLOTS[i.i]; if (!s) continue; i.x = s.x; i.z = s.z; i.floorY = s.floorY; i.rec = s; }
}
const HEALS = [['medkit', 'first aid kit'], ['bandage', 'bandage']];
const healIn = G => HEALS.find(([id]) => (G.inv[id] || 0) > 0);
ACT.registerSpot({ id: 'squad.p', map: '*', radius: 2.5, where: () => SLOTS, bias: -0.01,
  label: ctx => { const s = ctx.rec; if (!s || !s.u) return ''; const e = s.e; if (!s.member) return `Talk to ${e.name}`; if (e.hp < 85 && healIn(ctx.G)) return `Bandage ${e.name}`; return `Orders: ${e.name}`; },
  sub: ctx => { const s = ctx.rec; if (!s || !s.u) return ''; const e = s.e; if (!s.member) return `survivor · ask them to join (${viewList().m.length}/${MAX})`; return `${(ORD[e.order] || ORD.follow).doing} · ${e.hp}%${e.bitten ? ' · bitten' : ''}${e.gun ? ` · ${e.ammo} rounds` : ''}`; },
  canUse: (G, Pl, ctx) => { const s = ctx.rec; if (!s || !s.u || !s.u.alive) return false; if (Math.hypot(Pl.s.pos.x - s.u.s.pos.x, Pl.s.pos.z - s.u.s.pos.z) > 2.6) return false; return true; },
  use: ctx => {
    const s = ctx.rec; if (!s || !s.u) return; const e = s.e, u = s.u;
    ctx.face(u.s.pos.x, u.s.pos.z);
    if (!s.member) { ctx.anim('Interact', { up: true }); ask('join', { i: e.idx }); return; }
    const h = healIn(ctx.G);
    if (e.hp < 85 && h) return doHeal(e, h[0], ctx);
    openMenu(e.idx);
  } });
function doHeal(e, id, ctx = null) {
  const Z0 = ZA(), G = Z0.G; if (!(G.inv[id] > 0)) return;
  G.inv[id]--;
  try { (ctx ? ctx.anim : (c, o) => Z0.P.s.playUp(c, { fade: 0.15, fadeAt: 0.9 }))('Interact', { up: true }); } catch { }
  try { Z0.SND.pickup && Z0.SND.pickup('item'); } catch { }
  A().toast(`You ${id === 'antibiotics' ? 'give ' + e.name + ' the antibiotics' : 'patch up ' + e.name}`, 'good', id === 'medkit' ? 'medkit' : id === 'antibiotics' ? 'pills' : 'bandage');
  ask('heal', { i: e.idx, item: id });
}

// ---------------------------------------------------------------- the orders menu (E on one of them, a chip on the bar, U)
function openMenu(idx = -1) {
  const Z0 = ZA(); if (!Z0 || ACT.minigameOpen) return;
  const V0 = viewList(); if (!V0.m.length) { A().toast('No one in your squad yet — talk to a survivor', 'grey', 'person'); return; }
  const e = idx >= 0 ? V0.m.find(x => x.idx === idx) : null;
  const title = e ? e.name : 'Your squad';
  A().minigame(host => {
    host.title(title);
    const info = document.createElement('div'); info.className = 'sqInfo';
    info.innerHTML = (e ? [e] : V0.m).map(x => `<div class="sqRow"><b>${esc(x.name)}</b><span>${esc(x.trait || '')}${x.gun ? ` · pistol, ${x.ammo} rounds` : ''}</span><i style="--w:${x.hp}%;--c:${x.hp > 55 ? '#8fe08a' : x.hp > 25 ? '#e8c04a' : '#e05a4a'}"></i><em>${(ORD[x.order] || ORD.follow).doing}${x.bitten ? ' · <u>bitten</u>' : ''}</em></div>`).join('');
    host.el.appendChild(info);
    const grid = document.createElement('div'); grid.className = 'sqGrid'; host.el.appendChild(grid);
    const L = Z0.P, at = { x: L.s.pos.x, z: L.s.pos.z };
    const btn = (k, label, fn, dis = '') => { const b = host.button(`${SVG[k] ? ic(k) : ''}<span>${label}</span>`, () => { if (dis) { A().toast(dis, 'grey'); return; } host.close(label); fn(); }); if (dis) b.classList.add('off'); if (e && e.order === k) b.classList.add('on'); grid.appendChild(b); return b; };
    const hasHouse = !!houseNear(at.x, at.z);
    for (const k of ORDER_KEYS) btn(k, ORD[k].long, () => ask('order', { o: k, i: e ? e.idx : null, x: at.x, z: at.z }), k === 'search' && !hasHouse ? 'There\'s no house right here to search' : '');
    if (e) {
      const G = Z0.G, h = healIn(G);
      btn('heal', h ? `Bandage (${G.inv[h[0]]} ${h[1]}${G.inv[h[0]] > 1 ? 's' : ''})` : 'Bandage (none)', () => doHeal(e, h[0]), !h ? 'You don\'t have a bandage or a first aid kit' : e.hp >= 100 ? `${e.name} isn't hurt` : '');
      if (e.bitten) btn('heal', `Antibiotics (${G.inv.antibiotics || 0})`, () => doHeal(e, 'antibiotics'), (G.inv.antibiotics || 0) > 0 ? '' : 'No antibiotics');
      if (e.gun) btn('', `Give 15 × 9mm (${G.inv.ammo9 || 0})`, () => { G.inv.ammo9 -= 15; ask('ammo', { i: e.idx, n: 15 }); A().toast(`You give ${e.name} 15 rounds`, 'good', 'ammo'); }, (G.inv.ammo9 || 0) >= 15 ? '' : 'You need 15 rounds of 9mm');
      btn('', 'Leave the squad', () => ask('leave', { i: e.idx }));
    }
    host.foot(A().touch ? 'The squad bar (top left) gives the same orders.' : 'U opens this for the whole squad. 1–5: the orders.');
    host.onKey((code, down) => { if (!down) return; const n = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4 }[code]; if (n != null) { const k = ORDER_KEYS[n]; if (k === 'search' && !hasHouse) return; host.close(k); ask('order', { o: k, i: e ? e.idx : null, x: at.x, z: at.z }); } });
  }, { title });
}

// ---------------------------------------------------------------- the order bar
let bar = null, barSig = '';
function css() {
  if (document.getElementById('sqCss')) return;
  const st = document.createElement('style'); st.id = 'sqCss';
  st.textContent = `
#sqBar { position: fixed; left: calc(env(safe-area-inset-left) + 10px); top: calc(env(safe-area-inset-top) + 96px); z-index: 31; display: flex; flex-direction: column; gap: 5px; font-family: Oswald, system-ui, sans-serif; color: #f1e6cf; pointer-events: none; max-width: min(300px, 46vw); }
#sqBar.hide { display: none; }
#sqBar .pips { display: none; } #sqBar .pips i { display: block; width: 16px; height: 4px; border-radius: 2px; background: linear-gradient(90deg, var(--c) var(--w), rgba(255,255,255,.18) var(--w)); }
#sqBar .row { display: flex; gap: 5px; flex-wrap: wrap; pointer-events: auto; }
#sqBar button { font: inherit; color: inherit; cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
#sqBar .hd { display: flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 10px 0 7px; border-radius: 18px; background: rgba(14,13,12,.66); border: 1px solid rgba(232,176,74,.55); color: #e8b04a; font-size: 13px; letter-spacing: .06em; text-transform: uppercase; }
#sqBar .hd svg, #sqBar .od svg { width: 20px; height: 20px; flex: none; }
#sqBar .hd kbd { font: 600 11px Oswald, sans-serif; padding: 1px 5px; border-radius: 3px; background: rgba(232,176,74,.2); color: #ffd27a; }
#sqBar .ch { position: relative; display: flex; flex-direction: column; align-items: flex-start; min-width: 78px; min-height: 40px; padding: 3px 9px 7px; border-radius: 6px; background: rgba(14,13,12,.66); border: 1px solid rgba(255,255,255,.16); text-align: left; overflow: hidden; }
#sqBar .ch.sel { border-color: #ffd27a; background: rgba(60,44,14,.78); }
#sqBar .ch b { font-size: 14px; font-weight: 600; line-height: 18px; white-space: nowrap; }
#sqBar .ch em { font-style: normal; font-size: 11px; opacity: .75; line-height: 13px; white-space: nowrap; }
#sqBar .ch em.bad { color: #ff8a7a; opacity: 1; }
#sqBar .ch i { position: absolute; left: 0; bottom: 0; height: 3px; width: var(--w); background: var(--c); }
#sqBar .od { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; min-width: 48px; min-height: 48px; padding: 3px 4px; border-radius: 8px; background: rgba(14,13,12,.72); border: 1px solid rgba(255,210,122,.42); font-size: 11px; color: #fff3d6; }
#sqBar .od.on { background: rgba(255,210,122,.3); border-color: #ffd27a; }
#sqBar .od.off { opacity: .4; }
#sqBar .od:active { background: rgba(255,210,122,.45); }
body.actMG #sqBar, body.bagOpen #sqBar { visibility: hidden; }
.sqInfo { width: 100%; display: flex; flex-direction: column; gap: 6px; }
.sqRow { position: relative; display: grid; grid-template-columns: auto 1fr; gap: 0 10px; padding: 6px 9px 9px; border-radius: 6px; background: rgba(255,255,255,.05); overflow: hidden; }
.sqRow b { font-size: 17px; color: #ffd27a; } .sqRow span { font-size: 13px; opacity: .8; align-self: center; overflow-wrap: anywhere; }
.sqRow em { grid-column: 1 / -1; font-style: normal; font-size: 12px; opacity: .7; } .sqRow em u { color: #ff8a7a; text-decoration: none; }
.sqRow i { position: absolute; left: 0; bottom: 0; height: 4px; width: var(--w); background: var(--c); }
.sqGrid { width: 100%; display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
.sqGrid .mgb { display: flex; align-items: center; justify-content: flex-start; gap: 8px; font-size: 16px; text-align: left; }
.sqGrid .mgb svg { width: 22px; height: 22px; flex: none; }
.sqGrid .mgb.on { background: rgba(255,210,122,.38); }
.sqGrid .mgb.off { opacity: .45; }
@media (max-height: 500px) { #sqBar { top: calc(env(safe-area-inset-top) + 6px); left: max(186px, calc(env(safe-area-inset-left) + 178px)); max-width: 230px; } #sqBar .hd .w { display: none; } #sqBar .row.ords { max-width: 160px; gap: 4px; } #sqBar .hd { min-height: 34px; } #sqBar .ch { min-height: 34px; padding: 2px 8px 6px; } #sqBar .od { min-width: 44px; min-height: 44px; } #sqBar .ch, #sqBar .row.ords { display: none; } #sqBar .hd { min-height: 40px; } #sqBar .pips { display: flex; flex-direction: column; gap: 2px; } body:has(#caption.show) #sqBar { opacity: .2; pointer-events: none; } #sqBar { transition: opacity .3s; } }   /* phones: beside the stats, clear of the objective */
`;
  document.head.appendChild(st);
}
function tap(el, fn) { const go = e => { e.preventDefault(); e.stopPropagation(); fn(e); }; el.addEventListener('click', go); el.addEventListener('touchstart', go, { passive: false }); }
const phoneBar = () => { try { return matchMedia('(max-height: 500px)').matches; } catch { return false; } };
/* [content] phones: the chip's spot beside the vitals can be taken (online the clock slides left there to make room for CHAT):
   then it moves to the first free spot — under the vitals / objective, under the clock — checked twice a second */
let fitT = 0;
function fitPhone() {
  if (!phoneBar()) { if (bar.style.top) { bar.style.removeProperty('top'); bar.style.removeProperty('left'); } return; }
  const n = performance.now(); if (n - fitT < 500) return; fitT = n;
  const R = s => { const e = document.getElementById(s); if (!e) return null; const q = e.getBoundingClientRect(), cs = getComputedStyle(e); return q.width > 2 && q.height > 2 && cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.1 ? q : null; };
  const others = ['clock', 'vitals', 'obj', 'slots', 'zCount', 'tcT', 'compass', 'mmHud'].map(R).filter(Boolean);
  const hit = q => q.top < 0 || q.bottom > innerHeight * 0.5 || others.some(o => q.left < o.right - 2 && q.right > o.left + 2 && q.top < o.bottom - 2 && q.bottom > o.top + 2);
  const prev = [bar.style.left, bar.style.top]; bar.style.removeProperty('top'); bar.style.removeProperty('left');
  const b = bar.getBoundingClientRect(); if (!b.width || !hit(b)) return;
  const w = b.width, h = b.height, v = R('vitals'), ob = R('obj'), ck = R('clock'), z = parseFloat(getComputedStyle(bar).zoom) || 1, cands = [];
  if (v) cands.push([v.left, Math.max(v.bottom, ob ? ob.bottom : 0) + 6]);
  if (ck) cands.push([ck.left, ck.bottom + 4]);
  if (v && ck) cands.push([v.right + 6, ck.bottom + 4]);
  for (const [x, y] of cands) if (!hit({ left: x, right: x + w, top: y, bottom: y + h })) { bar.style.left = Math.round(x / z) + 'px'; bar.style.top = Math.round(y / z) + 'px'; return; }
  if (prev[0]) { bar.style.left = prev[0]; bar.style.top = prev[1]; }
}
function drawBar() {
  const Z0 = ZA(); if (!Z0 || !Z0.G) return;
  const G = Z0.G, V0 = viewList();
  const show = V0.m.length > 0 && (G.state === 'play' || G.state === 'dead') && G.phase !== 'title' && !(Z0.P && !Z0.P.alive);
  if (!bar) { css(); bar = document.createElement('div'); bar.id = 'sqBar'; document.body.appendChild(bar); }
  bar.classList.toggle('hide', !show);
  if (!show) { SQ.open = false; return; }
  try { fitPhone(); } catch { }
  if (SQ.open && C.t > SQ.openT) SQ.open = false;
  if (SQ.sel >= 0 && !V0.m.some(e => e.idx === SQ.sel)) SQ.sel = -1;
  const near = Z0.P ? !!houseNear(Z0.P.s.pos.x, Z0.P.s.pos.z) : false;
  const sig = JSON.stringify([V0.m.map(e => [e.idx, e.name, e.hp, e.order, e.bitten, e.ammo]), SQ.open, SQ.sel, near, !!A().touch]);
  if (sig === barSig) return; barSig = sig;
  const selE = V0.m.find(e => e.idx === SQ.sel), cur = selE ? selE.order : (V0.m.every(e => e.order === V0.m[0].order) ? V0.m[0].order : '');
  bar.innerHTML = `<div class="row"><button class="hd" data-a="tog">${ic('squad')}<span><span class="w">Squad </span>${V0.m.length}/${MAX}</span><span class="pips">${V0.m.map(e => `<i style="--w:${e.hp}%;--c:${e.bitten ? '#e05a4a' : e.hp > 55 ? '#8fe08a' : e.hp > 25 ? '#e8c04a' : '#e05a4a'}"></i>`).join('')}</span>${A().touch ? '' : '<kbd>U</kbd>'}</button>${V0.m.map(e => `<button class="ch${e.idx === SQ.sel ? ' sel' : ''}" data-i="${e.idx}"><b>${esc(e.name)}</b><em class="${e.bitten || e.hp < 30 ? 'bad' : ''}">${e.bitten ? 'bitten' : (ORD[e.order] || ORD.follow).doing}</em><i style="--w:${e.hp}%;--c:${e.hp > 55 ? '#8fe08a' : e.hp > 25 ? '#e8c04a' : '#e05a4a'}"></i></button>`).join('')}</div>` +
    (SQ.open ? `<div class="row ords">${ORDER_KEYS.map(k => `<button class="od${k === cur ? ' on' : ''}${k === 'search' && !near ? ' off' : ''}" data-o="${k}" aria-label="${ORD[k].long}">${ic(k)}<span>${ORD[k].label}</span></button>`).join('')}</div>` : '');
  tap(bar.querySelector('[data-a=tog]'), () => { if (phoneBar()) { SQ.open = false; SQ.sel = -1; openMenu(-1); return; }   /* [content] phones: no room up there; the big squad menu has every order */ if (SQ.open && SQ.sel < 0) SQ.open = false; else { SQ.open = true; SQ.sel = -1; SQ.openT = C.t + 8; } barSig = ''; drawBar(); });
  bar.querySelectorAll('[data-i]').forEach(el => tap(el, () => { const i = +el.dataset.i; if (SQ.open && SQ.sel === i) { SQ.open = false; openMenu(i); } else { SQ.sel = i; SQ.open = true; SQ.openT = C.t + 8; } barSig = ''; drawBar(); }));
  bar.querySelectorAll('[data-o]').forEach(el => tap(el, () => {
    const k = el.dataset.o, P = ZA().P; if (!P) return;
    if (k === 'search' && !houseNear(P.s.pos.x, P.s.pos.z)) { A().toast('There\'s no house right here to search', 'grey'); return; }
    ask('order', { o: k, i: SQ.sel >= 0 ? SQ.sel : null, x: P.s.pos.x, z: P.s.pos.z });
    try { P.s.playUp('Interact', { rate: 1.3, fade: 0.12, fadeAt: 0.6 }); } catch { }
    SQ.open = false; SQ.sel = -1; barSig = ''; drawBar();
  }));
}
addEventListener('keydown', e => {
  if (e.code !== 'KeyU' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target; if (t && /INPUT|TEXTAREA/.test(t.tagName)) return;
  const Z0 = ZA(); if (!Z0 || !Z0.G || Z0.G.state !== 'play' || !Z0.P || !Z0.P.alive) return;
  e.preventDefault(); openMenu(-1);
});

// ---------------------------------------------------------------- survivors you rescued off a car roof (events.js)
function rescueHook() {
  const EV = window.ZA_EV; if (!EV || !EV.ACTORS) return;
  const s = EV.ST && EV.ST.s;
  for (const k in EV.ACTORS) {
    const a = EV.ACTORS[k]; if (a.role !== 'surv' || a.st !== 'run' || !s || a.id !== s.id || SQ.rescued.has(s.id)) continue;
    SQ.rescued.add(s.id);
    const x = a.s.pos.x, z = a.s.pos.z;
    if (!client()) {
      const map = (W() && W().mapId) || (ZA() && ZA().MAP_ID) || 'maple';
      const u = spawnSurvivor(x, z, String(s.name || 'Sam').toUpperCase(), !!s.fem, 'ev:' + map + ':' + s.name);
      if (!u) continue;   // nobody to be them: they run off, the way they always did
      u.s.place(x, z, a.s.yaw); u.st = 'idle'; u.t = 30; u.sqMet = false;
      KIT.later(() => u.alive && !u.squad && say(u, LINES.ask, 3.5), 0.2);
    }
    a.st = 'off'; try { a.s.resetActs(); a.s.setVisible(false); } catch { }
  }
}

// ---------------------------------------------------------------- the frame
function newRun() {
  for (const u of SQ.list) { if (u.squad && u.squad.gunMesh) u.squad.gunMesh.removeFromParent(); u.squad = null; }
  for (const u of ppl()) { if (u.squad) u.squad = null; if (u.sqView && u.sqView.gunMesh) u.sqView.gunMesh.removeFromParent(); u.sqView = null; }
  SQ.list.length = 0; SQ.rescued.clear(); SQ.sel = -1; SQ.open = false; SQ.view = null; SQ.sayQ = []; barSig = '';
}
// a client: the host's squad, drawn on our puppets
function clientView(dt) {
  const sh = NET.shared.sq; const L = ppl();
  const m = [], r = [];
  if (sh && Array.isArray(sh.m)) for (const a of sh.m) { const u = L[a[0]]; if (!u) continue; m.push({ u, idx: a[0], name: firstOfName(a[1], u), hp: a[2], order: a[3], by: a[4], gun: !!a[5], trait: a[6], bitten: !!a[7], look: a[8], tx: a[9], tz: a[10], ammo: a[11] || 0, member: true }); }
  if (sh && Array.isArray(sh.r)) for (const a of sh.r) { const u = L[a[0]]; if (u) r.push({ u, idx: a[0], name: firstOfName(a[1], u), member: false }); }
  SQ.view = { m, r };
  const inSq = new Set(m.map(e => e.u));
  for (const u of L) {
    if (!inSq.has(u)) { if (u.sqView) { if (u.sqView.gunMesh) u.sqView.gunMesh.visible = false; } continue; }
  }
  for (const e of m) {
    const u = e.u; u.sqView ||= {};
    if (e.look && u.lookKey !== e.look) { try { KIT.dress(u, e.look); } catch { } }
    if (e.gun && e.ammo > 0 && u.active) { const aim = e.tx != null ? V(e.tx, (u.s.pos.y || 0) + 1.3, e.tz) : null; u.sqView.k = clamp((u.sqView.k || 0) + (aim ? dt * 3 : -dt * 2), 0, 1); gunPose(u, dt, aim, u.sqView.k); }
    else if (u.sqView.gunMesh) u.sqView.gunMesh.visible = false;
  }
  // what they said, on our screen too (with their own voice)
  if (sh && Array.isArray(sh.say)) for (const q of sh.say) { if (q[0] <= SQ.seenSay) continue; SQ.seenSay = q[0]; const u = L[q[1]]; if (u && u.say && u.active) u.say(q[2], q[3]); }
  for (const e of m) { const u = e.u; if (u.bubble) { u.bubble.t -= dt; if (u.bubble.t <= 0) u.bubble = null; } }
}
function firstOfName(n, u) { if (!n) return firstOf(u); return n[0] + n.slice(1).toLowerCase().replace(/ .*/, ''); }
function frame(dt) {
  const Z0 = ZA(); if (!Z0 || !Z0.G || !Z0.world) return true;
  const G = Z0.G;
  if (SQ.runId !== G.runId) { SQ.runId = G.runId; newRun(); }
  hookNet();
  if (G.state === 'title') { drawBar(); return true; }
  try { rescueHook(); } catch (e) { if (!frame.e1) { frame.e1 = 1; console.error('[squad] rescue', e); } }
  if (client()) clientView(dt);
  else {
    // the ones who are gone: down, turned, flown out
    for (const u of [...SQ.list]) {
      if (u.zu || !u.active) { tell(u.squad.by, `${nm(u)} is gone`, 'bad'); leave(u, 'dead'); continue; }
      if (!u.alive || u.st === 'down') { if (!u.squad.downSaid) { u.squad.downSaid = true; tell(u.squad.by, `${nm(u)} is down!`, 'bad'); } if (u.squad.gunMesh) u.squad.gunMesh.visible = false; continue; }
      if (u.boarded) leave(u, 'heli');
    }
    if (online()) { pubT -= dt; if (pubT <= 0) { pubT = 0.25; publish(); } }
  }
  updateSlots(); drawBar();
  return true;
}
PPL.squadAI = (u, dt, P, Wd, cmd, pd) => { try { return squadAI(u, dt, P, Wd, cmd, pd); } catch (e) { if (!PPL.sqErr) { PPL.sqErr = 1; console.error('[squad] ai', e); } return null; } };
PPL.squadPost = (u, dt) => { try { squadPost(u, dt); } catch (e) { if (!PPL.sqErr2) { PPL.sqErr2 = 1; console.error('[squad] post', e); } } };
PPL.squadSkip = u => { if (client()) { const V0 = SQ.view; return !!V0 && (V0.m.some(e => e.u === u) || V0.r.some(e => e.u === u)); } return !!u.squad || (u.role === 'surv' && u.alive); };
ACT.A.tick(dt => { try { frame(dt); } catch (e) { if (!frame.err) { frame.err = 1; console.error('[squad]', e); } } return true; });

export const SQUAD = { SQ, join: (u, by = me()) => join(u, by), order: (o, i = -1, by = me()) => orderAll(o, by, null, i), leave, heal, openMenu, ask, view: viewList, LINES, TRAITS, safeSpot, homeHouse, houseNear };
try { window.ZA_SQUAD = SQUAD; } catch { }
