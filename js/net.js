// net.js — playing Maple Hollow together online (up to 4 survivors in one room).
// HOST-AUTHORITATIVE: the host's browser runs the real game (the dead, the townspeople, the story, the clock, the
// doors, what's been searched). Everybody sends their own body 20 times a second; the host's message also carries a
// snapshot of the world (the dead, the neighbours near anybody, the time, shared things like the helicopter).
// Clients turn the host's zombies and townspeople into puppets (no AI of their own), shown 110 ms in the past and
// smoothly interpolated between snapshots, and send their hits on them to the host. Reliable things (doors, searched
// cupboards, kills, a player getting clawed, story beats) go as ordered events.
// There is no game server: p2p.js connects the players' browsers straight to each other (WebRTC, found through free
// public Nostr relays / WebTorrent trackers) and speaks the old server's protocol ('state' 20 Hz, reliable 'event's).
// Self-contained: init(ctx) fills in the #mp lobby screen, name tags and toasts (DOM + CSS); main.js wires the callbacks
// (through mp.js).
import * as THREE from 'three';
import { Soldier, clamp, lerp, damp, wrapPi } from './soldier.js';
import { makeWeaponMesh, WEAPONS } from './weapons.js';
import { Melee, MELEE } from './melee.js';
import { Z, wake, sleep, zombiePose } from './zombies.js';
import { refreshHitShapes, damage as rawDamage } from './combat.js';
import { C } from './state.js';
import { styleFemale } from './hair.js';
import { P2PSocket, supported } from './p2p.js';
import { worn as armWorn, state as armState, ARMOR_ORDER, ARMOR_DEF, armorModel } from './armor.js';   // [wave3] your armour, on your body on everyone's screen
import { Pack } from './backpack.js';   // [wave3] (only its body measure: a friend's vest is cut to their torso)
export { supported };

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const r2 = x => Math.round(x * 100) / 100, r1 = x => Math.round(x * 10) / 10;
const now = () => performance.now();
const DELAY = 110;          // ms: remote players are shown this far in the past (two 20 Hz snapshots, plus jitter)
const DELAYW = 220;         // ms: the host's world (zombies, townspeople) comes at 10 Hz: two of those, plus jitter
const MAXP = 4;
export const NAME_MAX = 30;
// no name typed: one of these, with 7 random digits (prefilled in the name box, and remembered like a typed one)
const NM_A = ['Brave', 'Quiet', 'Lucky', 'Swift', 'Rusty', 'Silver', 'Stormy', 'Clever', 'Bold', 'Night'], NM_B = ['Fox', 'Raven', 'Wolf', 'Ranger', 'Scout', 'Hunter', 'Falcon', 'Badger', 'Medic', 'Survivor'];   // [fix100] real-word names
export function defaultName() { const r = a => a[Math.floor(Math.random() * a.length)]; return r(NM_A) + r(NM_B) + (10 + Math.floor(Math.random() * 90)); }   // player names: up to 30 characters (p2p.js clips at the same length)
const DIFF_LIST = [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard'], ['extreme', 'Extreme'], ['apocalypse', 'Apocalypse'], ['zombiex', 'ZombieX']];
const HOLD = new Set(['Death_D', 'Hit_Knockback']), LOOP = new Set(['Fixing_Kneeling']);
// [mplobby] the host's game rules: picked in the room, synced to everyone (room meta 'opts'), carried in the start
// settings (settings.opts) — mp.js makes them happen in the game. Defaults = how online play always worked.
export const OPT_DEF = { mode: 'story', /* [content] mpmodes.js */ spawn: 'group', pvp: 0, ff: 1, revive: 5, lives: 0, zmul: 1, bosses: 1, giant: 1, tod: 'auto', weather: 'random', loot: 'shared', voice: 1, text: 1 };
export const OPT_UI = [
  ['mode', 'GAME MODE', [['story', 'Story co-op'], ['waves', 'Survival waves'], ['lastone', 'Last one standing'], ['infect', 'Infection'], ['race', 'Race to rescue'], ['radio', 'Hold the radio'], ['escort', 'Escort the medic'], ['hunt', 'Scavenger hunt'], ['nightmare', 'Nightmare'], ['vrace', 'Vehicle race'], ['koth', 'King of the hill']]],   /* [w9] + mpmodes2.js */   // [content] mpmodes.js runs the modes (+ radio / escort / hunt, + nightmare: play as the zombie)
  ['spawn', 'SPAWN', [['group', 'All together'], ['random', 'Random spread']]],
  ['pvp', 'PLAYERS ARE', [[0, 'One team'], [1, 'Enemies (PvP)']]],
  ['ff', 'FRIENDLY FIRE', [[1, 'On'], [0, 'Off']]],
  ['revive', 'HOLD E TO REVIVE', [[3, '3 s'], [5, '5 s'], [8, '8 s'], [10, '10 s']]],
  ['lives', 'REVIVES EACH', [[0, 'Endless'], [1, '1'], [3, '3'], [5, '5']]],
  ['zmul', 'ZOMBIES', [[0.5, '×0.5'], [0.75, '×0.75'], [1, '×1'], [1.5, '×1.5'], [2, '×2']]],
  ['bosses', 'BOSSES', [[1, 'On'], [0, 'Off']]],
  ['giant', 'THE ZOMBIE', [[1, 'On'], [0, 'Off']]],
  ['tod', 'START AT', [['auto', 'Map normal'], ['morning', 'Morning'], ['noon', 'Noon'], ['evening', 'Evening'], ['night', 'Night']]],
  ['weather', 'WEATHER', [['random', 'Random'], ['clear', 'Clear'], ['rain', 'Rain'], ['snow', 'Snow (Maple)']]],   /* [content] snow: events.js */
  ['loot', 'LOOT & zLux', [['shared', 'Shared'], ['individual', 'Each their own']]],
  ['voice', 'VOICE CHAT', [[1, 'On'], [0, 'Off']]],
  ['text', 'TEXT CHAT', [[1, 'On'], [0, 'Off']]],
];
const cleanOpts = o => { const r = { ...OPT_DEF }; if (o && typeof o === 'object') for (const [k, , l] of OPT_UI) if (l.some(([v]) => v === o[k])) r[k] = o[k]; return r; };
const NOSAVE = /[?&]nosave=1/.test(location.search);   // [fix100] nosave: never store the name
const store = { get(k) { try { return NOSAVE ? null : localStorage.getItem(k); } catch { return null; } }, set(k, v) { if (NOSAVE) return; try { localStorage.setItem(k, v); } catch { } } };

let X = null;                                   // the ctx main.js gave init()
let ws = null;
export let localId = 0;
// everything about the connection and the room
const S = { connected: false, want: false, retry: 0, retryT: null, code: '', roomName: '', pub: false, hostId: 0, meta: {}, started: false, settings: null,
  inGame: false, intent: null, err: '', rooms: [], view: 'home', diff: 'medium', map: 'maple', name: '', max: 4, opts: { ...OPT_DEF }, l3d: false };   // [mplobby] opts, l3d (the 3D lobby is on)
// this player's number in rooms: kept for the tab's life (sessionStorage), so a reload to load the host's map comes back as the same player
export function myNumId() {
  let v = 0; try { v = +sessionStorage.getItem('za_mp_id') || 0; } catch { }
  if (!v) { v = 1 + Math.floor(Math.random() * 999998); try { sessionStorage.setItem('za_mp_id', String(v)); } catch { } }
  return v;
}
const PL = new Map();                           // id -> { id, name, ready, body, R (puppet, once they send their body) }
export const shared = {};                       // host-owned bits everyone sees (helicopter: { x, y, z, yaw, phase, t } ...)
const cb = { onStart: null, onPlayerJoin: null, onPlayerLeave: null, onHurt: null, onEvent: null, onHostChange: null, onMsg: null, onLeft: null, onJoined: null };
const listeners = {};                           // raw server message type -> [fn] (chat, rtc: for the chat/voice modules)

// ---------------------------------------------------------------- public api
export function isOnline() { return !!S.code; }
export function isHost() { return !!S.code && S.hostId === localId; }
export function isClient() { return !!S.code && S.hostId !== localId; }
export function inGame() { return S.inGame; }
export function connected() { return S.connected; }
export function roomCode() { return S.code; }
export function hostId() { return S.hostId; }
// everyone in the room (you too): { id, name, ready, body, host, me, alive, hp, pos, veh, unit }
export function players() {
  return [...PL.values()].map(p => ({ id: p.id, name: p.name, ready: p.ready, body: p.body, char: p.char || null, host: p.id === S.hostId, me: p.id === localId,
    alive: p.id === localId ? !!(X && X.getP() && X.getP().alive) : !!(p.R && p.R.u.alive), hp: p.R ? p.R.u.hp : null, pos: p.R ? p.R.s.pos : null, veh: p.R ? p.R.veh : null, unit: p.R ? p.R.u : null }));
}
// remote players as game units (what a zombie can chase and claw): { s, team 0, hp, alive, remote, netId, name, sph, head }
export function proxies() { const a = []; for (const p of PL.values()) if (p.R) a.push(p.R.u); return a; }
// [content] is this friend's name tag on screen right now (in view, not behind a wall)? (mp.js: the off-screen arrows)
export function tagShown(id) { const p = PL.get(id); return !!(p && p.R && p.R.tag.style.display !== 'none' && p.R.s.visible); }
export function remoteOf(u) { return u && u.remote ? u : null; }
export function zombieByNetId(id) { return ZM.get(id) || Z.list.find(u => u.netId === id) || null; }
// raw messages: send(obj) to the server (t: 'chat' | 'rtc' | 'event' ...). on(type, fn) to hear server messages.
export function send(obj) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(obj)); return true; } return false; }
export function on(type, fn) { (listeners[type] ||= []).push(fn); }
// a game event for everybody else (or one player): arrives as onEvent({ k: type, ...data, from })
// sticky: the host remembers it and replays it to anyone who joins later (story beats, chaos items shown)
export function event(type, data = {}, opt = {}) {
  if (!S.code) return;
  const d = { k: 'ev', type, data };
  if (opt.sticky && isHost()) { sticky.push(d); if (sticky.length > 60) sticky.shift(); }
  if (type === 'secret' && data && data.id) secretsSeen.add(String(data.id));   // [wave3] (told to anyone who joins later)
  ev(d, opt.to);
}
const sticky = [];
const secretsSeen = new Set();   // [wave3] secret stashes found in this game (by anyone): a late joiner's full sync carries them
function ev(d, to) { send(to != null ? { t: 'event', d, to } : { t: 'event', d }); }

export function init(ctx) {
  X = ctx;
  for (const k in cb) if (ctx[k]) cb[k] = ctx[k];
  css(); dom();
  S.name = (store.get('za_name') || '').trim().slice(0, NAME_MAX) || defaultName();
  store.set('za_name', S.name);
  if (X.diffDefault) S.diff = X.diffDefault();
  if (X.mapDefault) S.map = X.mapDefault();
}
// after a page reload (to load the host's map): straight back into the room and the game
// sess: { code, name, hostId, wasHost, settings }
export function resume(sess) {
  if (!sess || !sess.code) return;
  // straight away we're in that room as far as the game goes (host or not, as before the reload); the connection follows
  localId = myNumId(); S.name = sess.name || S.name; S.code = sess.code; S.wasHost = !!sess.wasHost; S.hostId = sess.wasHost ? localId : (sess.hostId || 0);
  addPlayer(localId, myName(), true);
  S.started = true; S.settings = sess.settings || null; S.inGame = true; S.ready = false;
  if (S.settings) { S.diff = S.settings.diff || S.diff; S.map = S.settings.map || S.map; }
  S.intent = sess.wasHost ? { create: { code: sess.code } } : { join: sess.code, rejoin: true };
  S.resumeCode = sess.code;
  connect();
}
// what to carry over a page reload
export function session() { return S.code ? { code: S.code, name: myName(), hostId: S.hostId, wasHost: isHost(), settings: S.settings } : null; }
// tell the others this page is about to reload (they keep us for a minute)
export function prepareReload() { send({ t: 'reload' }); }
// the host is done (got out / died for good): give the world to someone still playing
export function handoff() {
  if (!isHost()) return false;
  const live = players().filter(p => !p.me && p.alive).map(p => p.id);
  const ids = live.length ? live : players().filter(p => !p.me).map(p => p.id);
  if (!ids.length) return false;
  send({ t: 'handoff', id: Math.min(...ids) }); return true;
}
export function settings() { return S.settings; }
// [mplobby] the game rules now: in a game the ones it started with, in the room the host's current picks
export function opts() { return S.inGame && S.settings && S.settings.opts ? cleanOpts(S.settings.opts) : S.opts; }
export const optOf = k => opts()[k] ?? OPT_DEF[k];
export const ffOn = () => !!(optOf('ff') || optOf('pvp'));
export function mapNow() { return S.map; }
export function allReady() { return [...PL.values()].every(q => q.ready && q.char); }
export function amReady() { return !!me().ready; }
export function myCharName() { return me().char || null; }
export function setCallbacks(o) { Object.assign(cb, o); }

// ---------------------------------------------------------------- connection
function connect() {
  S.want = true;
  if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
  clearTimeout(S.retryT);
  if (!supported()) { S.err = 'Online play needs the game\'s website (a secure https page with WebRTC).'; S.want = false; render(); return; }
  try { ws = new P2PSocket({ id: myNumId() }); } catch (e) { return lost(); }
  const me = ws;
  ws.onopen = () => { if (me !== ws) return; S.connected = true; S.retry = 0; send({ t: 'hello', name: myName() }); pill(); render(); };
  ws.onmessage = e => { if (me !== ws) return; let m; try { m = JSON.parse(e.data); } catch { return; } try { handle(m); } catch (er) { console.error('net', m.t, er); } };
  ws.onclose = () => { if (me !== ws) return; S.connected = false; lost(); };
  ws.onerror = () => { };
}
// the connection dropped: try again (1, 2, 4 ... 10 s) and get back into the same room
function lost() {
  S.connected = false; pill(); render();
  if (!S.want || !supported()) return;
  if (S.code) S.intent = { join: S.code, rejoin: true };
  const wait = Math.min(10000, 1000 * 2 ** S.retry++);
  clearTimeout(S.retryT); S.retryT = setTimeout(connect, wait);
  if (S.retry > 7 && S.code) {   // a minute and more: carry on alone
    toast('Lost the connection — playing on alone', 'bad'); goSolo();
  }
}
function goSolo() {
  const was = S.inGame; S.code = ''; S.hostId = localId; S.intent = null; S.started = false;
  for (const p of [...PL.values()]) if (p.id !== localId) dropPlayer(p.id, 'lost', true);
  releasePuppets();
  if (was && cb.onHostChange) cb.onHostChange(true, { solo: true });
  pill(); render();
}
export function leave() {
  inviteSheet(false);   /* [content] */
  send({ t: 'leave' });   // (also stops a join that's still looking for the room)
  S.code = ''; S.intent = null; S.started = false; S.inGame = false; S.ready = false; S.hostId = 0; sticky.length = 0;
  doorKey = []; searchedSet.clear(); for (const k in shared) delete shared[k];
  for (const p of [...PL.values()]) if (p.id !== localId) dropPlayer(p.id, 'left', true);
  PL.clear(); releasePuppets(); pill(); render();
}
// stop being online at all (close the socket)
export function disconnect() { leave(); S.want = false; clearTimeout(S.retryT); if (ws) { const w = ws; ws = null; try { w.close(); } catch { } } S.connected = false; pill(); }

// ---------------------------------------------------------------- server messages
function handle(m) {
  (listeners[m.t] || []).forEach(f => { try { f(m); } catch (e) { console.error(e); } });
  if (cb.onMsg && (m.t === 'chat' || m.t === 'rtc')) cb.onMsg(m);
  switch (m.t) {
    case 'welcome': {
      localId = m.id;
      const I = S.intent; S.intent = null;
      if (I && I.create) send({ t: 'create', name: `${myName()}'s game`, code: I.create.code, diff: S.diff, map: S.map, max: S.max, phase: S.inGame ? 'In game' : 'Lobby', opts: S.opts });
      else if (I && I.join) send({ t: 'join', code: I.join, rejoin: !!I.rejoin });
      else if (S.view === 'browse') send({ t: 'list' });
      break;
    }
    case 'rooms': S.rooms = m.rooms || []; render(); break;
    case 'joined': {
      const rejoin = S.inGame, wasHost = S.wasHost;
      S.code = m.code; S.wasHost = m.host === localId; S.roomName = m.name; S.pub = false; S.hostId = m.host; S.meta = m.meta || {}; S.pub = !!S.meta.open; S.err = '';
      if (S.meta.diff) S.diff = S.meta.diff;
      if (S.meta.map) S.map = S.meta.map;
      if (S.meta.max) S.max = S.meta.max;
      if (S.meta.opts) S.opts = cleanOpts(S.meta.opts);   // [mplobby]
      for (const p of [...PL.values()]) if (!m.players.some(q => q.id === p.id)) dropPlayer(p.id, 'lost', true);
      for (const q of m.players) addPlayer(q.id, q.name, true);
      if (!rejoin) me().ready = false;
      S.view = 'room'; render(); pill();
      sendHi();
      if (rejoin) {   // back after a drop / a reload: the host will send us the world again
        toast(S.resumeCode ? 'Back in the room' : 'Reconnected', 'good'); S.ready = false; S.resumeCode = '';
        if (m.host !== localId && wasHost) becomeClient();
        else if (m.host === localId && !wasHost) becomeHost();
      }
      if (cb.onJoined) try { cb.onJoined(m); } catch (e) { console.error(e); }
      if (S.inviteFor) { const n = S.inviteFor; S.inviteFor = ''; setTimeout(() => shareInvite(n), 300); }   // [content] INVITE on a recent teammate opened this room
      break;
    }
    case 'peer+': {
      const fresh = !PL.has(m.id);
      addPlayer(m.id, m.name);
      if (fresh && !m.rename) {
        sendHi(m.id);
        if (S.inGame) { toast(`${m.name} joined`, 'good'); try { frRemember([m.name]); } catch { } }
        if (cb.onPlayerJoin) cb.onPlayerJoin({ id: m.id, name: m.name });
        // the game's already going: the host brings them in (they ask for the whole world once their game is set up)
        if (isHost() && S.started) ev({ k: 'start', settings: S.settings, late: true }, m.id);
      }
      render(); break;
    }
    case 'peer-': dropPlayer(m.id, m.why); render(); break;
    case 'host': {
      const was = S.hostId; S.hostId = m.id; S.wasHost = m.id === localId;
      if (S.inGame && was !== m.id) toast(m.id === localId ? 'The host left — you are the host now' : `${m.name} is the host now`, 'grey');
      if (m.id === localId) becomeHost(); else if (was === localId) becomeClient();
      render(); break;
    }
    case 'meta': S.meta = { ...S.meta, ...m }; S.roomName = m.name; if (m.diff) S.diff = m.diff; if (m.map) S.map = m.map; if (m.max) S.max = m.max; if (m.opts) S.opts = cleanOpts(m.opts); render(); break;   // [mplobby] opts
    case 'left': break;
    case 'kicked': { const g = S.inGame; leave(); S.view = 'home'; S.err = m.why || 'Removed from the room.'; render(); if (cb.onLeft) cb.onLeft('kicked', g); break; }
    case 'state': if (m.d) onState(m.from, m.d); break;
    case 'event': if (m.d) onEvent(m.from, m.d); break;
    case 'error': {
      if (m.code === 'rate' && S.inGame) break;
      if ((m.code === 'noroom' || m.code === 'full' || m.code === 'closed') && S.inGame) { toast('Could not get back into the room — playing on alone', 'bad'); goSolo(); break; }
      if (m.code === 'noroom' && S.view === 'wait' && S.joinCode && !S.joinTry && !S.inGame) { S.joinTry = 1; S.waitText = `Still looking for room ${S.joinCode}…`; render(); send({ t: 'join', code: S.joinCode }); break; }   // [fix100] one retry
      S.err = m.msg || m.code; if (S.view === 'wait') S.view = m.code === 'noroom' || m.code === 'full' ? 'join' : 'home'; render(); break;
    }
  }
}
let hiT = 2.5;
function me() { return PL.get(localId) || addPlayer(localId, myName(), true); }
// a player's character (one of X.characters(), by name). Two players can't be the same person: if we both took it at
// once, the lower id keeps it and the other one picks again.
function setChar(q, c) {
  q.char = c || null;
  const m = me();
  if (q !== m && c && m.char === c && localId > q.id) { m.char = null; m.ready = false; ev({ k: 'char', c: null }); toast(`${q.name} took that character first — pick another`, 'bad'); }
  if (q.R && c && X.lookPuppet) try { X.lookPuppet(q.R.s, c, q.R.body); q.R.s.root.traverse(o => { if (o.userData) o.userData.armOff = null; }); q.R.armBits = -1; } catch { }   /* [wave3] the new look's hat goes back under the helmet */
}
export function myChar() { return me().char || null; }
function addPlayer(id, name, quiet) {
  let p = PL.get(id);
  if (!p) { p = { id, name, ready: false, body: 'human', R: null }; PL.set(id, p); }
  p.name = name || p.name;
  if (p.R) { p.R.u.name = p.name; p.R.tagName.textContent = p.name; p.R.tag.classList.toggle('long', p.name.length > 16); p.R.tagW = 0; }
  return p;
}
function dropPlayer(id, why, quiet) {
  const p = PL.get(id); if (!p || id === localId) return;
  if (p.R) killPuppet(p.R);
  PL.delete(id);
  if (!quiet && S.inGame) toast(`${p.name} ${why === 'lost' ? 'lost connection' : why === 'kicked' ? 'was removed' : 'left'}`, 'grey');
  if (!quiet && cb.onPlayerLeave) cb.onPlayerLeave({ id, name: p.name, why });
}
function sendHi(to) { const m = me(); ev({ k: 'hi', name: myName(), ready: m.ready, char: m.char || null, body: X.getBody ? X.getBody() : 'human' }, to); }

// ---------------------------------------------------------------- events
function onEvent(from, d) {
  const p = PL.get(from);
  switch (d.k) {
    case 'hi': { const had = PL.has(from), q = addPlayer(from, d.name), k0 = `${q.name}|${q.ready}|${q.char}|${q.body}`; q.ready = !!d.ready; q.body = d.body || q.body; if ((q.char || null) !== (d.char || null)) setChar(q, d.char); if (!had || k0 !== `${q.name}|${q.ready}|${q.char}|${q.body}`) render(); break; }   /* [content] (re-said every 2.5 s: only redraw on a change) */
    case 'ready': if (p) { p.ready = !!d.v; render(); } break;
    case 'char': if (p) { setChar(p, d.c); p.ready = false; render(); } break;
    case 'start': if (from === S.hostId) startGame(d.settings, !!d.late); break;
    case 'full': if (from === S.hostId) applyFull(d); break;
    case 'sync?': if (isHost()) ev(fullSync(), from); break;
    case 'hit': if (isHost()) hostHit(from, d); break;
    case 'zkill': { const u = zombieByNetId(d.id); emitEv({ k: 'zkill', u, by: d.by, mine: d.by === localId, part: d.part, from }); break; }
    case 'hurt': if (cb.onHurt) cb.onHurt(d.amt, V(d.x, 0, d.z), { ...d, zombie: zombieByNetId(d.zid) }); break;
    case 'door': {   // a client opened/closed a door: the host does it and tells everyone
      const D = X.world.doors[d.i]; if (!D) break;
      if (isHost()) { X.world.setDoor ? X.world.setDoor(D, d.want) : (D.want = d.want ? 1 : 0); }
      break;
    }
    case 'doors': if (from === S.hostId && !isHost() && S.ready) applyDoors(d.l); break;
    case 'search': if (S.ready && optOf('loot') !== 'individual') applySearch(d.keys, from, d.taken); break;   // [mplobby] each their own loot: what the others searched stays full for you
    case 'noise': if (isHost()) C.noises.push({ x: d.x, z: d.z, t: C.t, loud: d.loud }); break;
    case 'ev': if (d.type === 'secret' && d.data && d.data.id) secretsSeen.add(String(d.data.id)); emitEv({ k: d.type, ...(d.data || {}), from }); break;   // [wave3] remember found secrets
  }
}
function emitEv(e) { if (cb.onEvent) try { cb.onEvent(e); } catch (er) { console.error(er); } }

// ---------------------------------------------------------------- starting the game
function startGame(settings, late) {
  inviteSheet(false);   /* [content] */
  S.started = true; S.settings = settings;
  closeLobby();
  if (S.inGame) { S.ready = false; return; }   // (a rejoin: we're already playing; we ask for the world again)
  secretsSeen.clear();   // [wave3] a new game
  S.inGame = true;
  try { frRemember([...PL.values()].filter(q => q.id !== localId).map(q => q.name)); } catch { }   // [content] recent teammates
  if (!isHost()) becomeClient();
  if (cb.onStart) cb.onStart({ ...settings, late, host: isHost(), players: players() });
}
function hostStart() {
  if (!isHost()) return;
  if (S.inGame) { closeLobby(); return; }
  const settings = { diff: S.diff, map: S.map, max: S.max, seed: (Math.random() * 1e9) | 0, room: S.code, n: PL.size, opts: { ...S.opts } };   // [mplobby] + the game rules
  S.settings = settings;
  send({ t: 'meta', phase: 'In game' });
  ev({ k: 'start', settings });
  startGame(settings, false);
}
// main.js: you went back to the title / quit: leave the room
export function endGame() { S.inGame = false; leave(); }

// ---------------------------------------------------------------- your own body, out to everyone
let sendT = 0, seq = 0;
function myState() {
  const P = X.getP(); if (!P) return null;
  const s = P.s, a = s.act ? s.acts[s.act] : null, up = s.up ? s.ups[s.up] : null;
  const weap = X.getWeapon ? X.getWeapon() : (P.arms && P.arms.cur) || (X.getMel && X.getMel() ? X.getMel().cur : 'fists');
  const veh = X.getVehicle ? X.getVehicle() : null;
  return [r2(s.pos.x), r2(s.pivot.position.y), r2(s.pos.z), r2(s.yaw), r2(s.vel.x), r2(s.vel.z), r2(s.aimYaw), r2(s.aimPitch), r1(s.combatW), s.crouchW > 0.5 ? 1 : 0,
    a ? [s.act, r2(a.t), a.opt.rate || 1, (a.opt.hold ? 1 : 0) | (a.opt.loop ? 2 : 0)] : 0, up ? [s.up, r2(up.t), up.opt.rate || 1, up.opt.loop ? 2 : 0] : 0,
    weap || 0, Math.round(P.hp), P.alive ? 1 : 0, s.jump.st === 'prep' || s.jump.st === 'air' ? 1 : 0, P.body || 'human', veh || 0, s.visible ? 1 : 0, armBits()];   /* [wave3] [19] the armour you wear (bits of ARMOR_ORDER) */
}
function armBits() { try { if (!armState()) return 0; let b = 0; for (const id of armWorn()) { const i = ARMOR_ORDER.indexOf(id); if (i >= 0) b |= 1 << i; } return b; } catch { return 0; } }

// ---------------------------------------------------------------- the host's world, out to everyone
let nidN = 0;
const nid = u => u.netId ||= localId * 100000 + (++nidN);
function actPack(s) {
  const a = s.act ? s.acts[s.act] : null, up = s.up ? s.ups[s.up] : null;
  return [a ? [s.act, r2(a.t), a.opt.rate || 1, (a.opt.hold ? 1 : 0) | (a.opt.loop ? 2 : 0)] : 0, up ? [s.up, r2(up.t), up.opt.rate || 1, up.opt.loop ? 2 : 0] : 0];
}
function nearAny(x, z, r) {
  const P = X.getP(); if (P && Math.hypot(P.s.pos.x - x, P.s.pos.z - z) < r) return true;
  for (const p of PL.values()) if (p.R && Math.hypot(p.R.s.pos.x - x, p.R.s.pos.z - z) < r) return true;
  return false;
}
let shareJ = '', shareT = 0;
function worldSnap() {
  const G = X.G, W = X.world, w = { h: [r2(G.hour || 0), G.day || 1, G.phase || '', G.stage || 0, r2(G.rainTarget || 0), r2(W.rain || 0), G.phase === 'outbreak' ? r1(G.t - (G.obT || 0)) : -1], z: [], n: [] };   // + the weather (rain on the way, rain now) and how long since the outbreak (daylight fading, the town coming apart)
  for (const u of Z.list) {
    if (!u.active) continue;
    const s = u.s; if (!nearAny(s.pos.x, s.pos.z, 140)) continue;
    const f = (u.alive ? 1 : 0) | (u.big ? 2 : 0) | (u.runner ? 4 : 0) | (u.z && u.z.down > 0 ? 8 : 0) | (u.crawl ? 16 : 0) | (u.limp ? 32 : 0) | (u.z && u.z.state === 'chase' ? 64 : 0) | (u.turned ? 128 : 0);
    w.z.push([nid(u), r2(s.pos.x), r2(s.pos.z), r2(s.yaw), r2(s.vel.x), r2(s.vel.z), f, ...actPack(s), Z.pool.indexOf(u), u.variant || 0, r2(s.root.scale.x), Math.round(u.hp), u.bossT || u.specT || 0, ...(u.bossT ? [Math.round(u.maxHp)] : [])]);   // [13]: boss type (bosses.js) [content] or special type; [14] [mpboss] a boss's full hp (for the client's boss bar)
  }
  const ppl = X.people ? X.people() : [];
  for (let i = 0; i < ppl.length; i++) {
    const u = ppl[i]; if (!u.active || u.gone) continue;
    const s = u.s; if (!nearAny(s.pos.x, s.pos.z, 90)) continue;
    w.n.push([i, r2(s.pos.x), r2(s.pos.z), r2(s.yaw), r2(s.vel.x), r2(s.vel.z), (u.alive ? 1 : 0) | (s.dead ? 2 : 0), ...actPack(s)]);
  }
  const j = JSON.stringify(shared);
  if (j !== shareJ || now() - shareT > 1000) { w.sh = shared; shareJ = j; shareT = now(); }
  return w;
}
// doors and searched cupboards are watched on the host and sent reliably when they change
let doorKey = [], searchedSet = new Set(), watchT = 0;
const cKey = c => `${c.kind}:${Math.round(c.x * 10)},${Math.round(c.z * 10)}`;
function watchWorld() {
  const W = X.world, l = [];
  W.doors.forEach((D, i) => { const k = (D.want ? 1 : 0) | (D.broken ? 2 : 0); if (doorKey[i] !== k) { doorKey[i] = k; l.push([i, D.want ? 1 : 0, D.broken ? 1 : 0, D.brokeDir || 1]); } });
  if (l.length) ev({ k: 'doors', l });
  const keys = [];
  for (const c of W.containers) if (c.searched) { const k = cKey(c); if (!searchedSet.has(k)) { searchedSet.add(k); keys.push(k); } }
  if (keys.length) ev({ k: 'search', keys });
}
function fullSync() {
  const W = X.world;
  /* [wave3] + every secret stash already found (ours, the friends' — and the host's own run state, which survives a map reload) */
  const sec = new Set(secretsSeen); try { const f = X.G && X.G.armor && X.G.armor.found; if (f && typeof f === 'object') for (const id in f) if (f[id] && /^secret\./.test(id)) sec.add(id); } catch { }
  return { k: 'full', doors: W.doors.map((D, i) => [i, D.want ? 1 : 0, D.broken ? 1 : 0, 1]), searched: W.containers.filter(c => c.searched).map(cKey), sticky, shared, secrets: [...sec].slice(0, 200) };
}
function applyFull(d) {
  applyDoors(d.doors || []);
  if (optOf('loot') !== 'individual') applySearch(d.searched || [], S.hostId);   // [mplobby]
  Object.assign(shared, d.shared || {});
  for (const e of d.sticky || []) emitEv({ k: e.type, ...(e.data || {}), from: S.hostId, replay: true });
  /* [wave3] the secrets the others already found: gone for us too (shared loot), and mp.js says how many */
  const sec = Array.isArray(d.secrets) ? d.secrets.filter(id => typeof id === 'string').slice(0, 200) : [];
  for (const id of sec) { secretsSeen.add(id); emitEv({ k: 'secret', id, from: S.hostId, replay: true }); }
  emitEv({ k: 'secretsKnown', n: sec.length, ids: sec, from: S.hostId, replay: true });
}
function applyDoors(l) {
  const W = X.world;
  for (const [i, want, broken, dir] of l) {
    const D = W.doors[i]; if (!D) continue;
    if (broken && !D.broken) { if (W.breakDoor) W.breakDoor(D, dir || 1); else { D.broken = true; D.pivot.visible = false; if (D.box) D.box.off = true; } emitEv({ k: 'doorBreak', door: D }); }
    else if (!D.broken) { const was = D.want; D.want = want; if (was !== want) emitEv({ k: 'door', door: D, open: !!want }); }
  }
}
function applySearch(keys, from, taken) {
  const W = X.world, set = new Set(keys);
  for (const c of W.containers) if (set.has(cKey(c))) { const was = c.searched; c.searched = true; searchedSet.add(cKey(c)); if (!was || taken) emitEv({ k: 'search', c, from, taken }); }
}
// main.js: you opened/closed a door (call it from wherever you change D.want). Clients ask the host.
export function door(D, open) {
  if (!isClient()) return false;
  D.want = open ? 1 : 0;   // feels instant; the host's answer follows
  ev({ k: 'door', i: X.world.doors.indexOf(D), want: open ? 1 : 0 }, S.hostId);
  return true;
}
// main.js: you finished searching a container (taken: which props/items you took, anything JSON)
export function searched(c, taken = null) { if (!S.code) return; c.searched = true; searchedSet.add(cKey(c)); ev({ k: 'search', keys: [cKey(c)], taken }); }
// main.js (clients): a noise you made (gunshot, smashed window) so the host's dead hear it
export function noise(p, loud) { if (isClient()) ev({ k: 'noise', x: r1(p.x), z: r1(p.z), loud }, S.hostId); }

// ---------------------------------------------------------------- incoming snapshots
// each sender's clock is its own: keep the smallest (arrival - sent) seen as the offset (drifts slowly up)
const clocks = new Map();
function clockOf(id, ts) {
  const est = now() - ts; let c = clocks.get(id);
  if (!c) { c = { off: est }; clocks.set(id, c); }
  else if (est < c.off) c.off = est; else c.off += (est - c.off) * 0.004;
  return c;
}
const viewT = (id, dl = DELAY) => { const c = clocks.get(id); return c ? now() - c.off - dl : 0; };
function push(buf, t, a) { if (buf.length && t <= buf[buf.length - 1].t) return; buf.push({ t, a }); if (buf.length > 12) buf.shift(); }
// the state at time t: between the two snapshots either side of it (or carried on a little past the last)
// layout of a: [.., x(i), z, yaw, vx, vz] at the given offsets
function sample(buf, t, ix, iz, iy, ivx, ivz) {
  if (!buf.length) return null;
  let i = buf.length - 1;
  while (i > 0 && buf[i].t > t) i--;
  const A = buf[i], B = buf[i + 1];
  const o = O;
  if (!B || t < A.t) {   // past the newest: keep going the way they were going (up to a quarter second)
    const dt = clamp((t - A.t) / 1000, 0, 0.25);
    o.x = A.a[ix] + A.a[ivx] * dt; o.z = A.a[iz] + A.a[ivz] * dt; o.yaw = A.a[iy]; o.vx = A.a[ivx]; o.vz = A.a[ivz]; o.a = A.a; o.k = 0; o.A = o.B = null;
    return o;
  }
  const k = clamp((t - A.t) / Math.max(1, B.t - A.t), 0, 1);
  o.x = lerp(A.a[ix], B.a[ix], k); o.z = lerp(A.a[iz], B.a[iz], k);
  o.yaw = A.a[iy] + wrapPi(B.a[iy] - A.a[iy]) * k;
  o.vx = lerp(A.a[ivx], B.a[ivx], k); o.vz = lerp(A.a[ivz], B.a[ivz], k);
  o.a = k < 0.5 ? A.a : B.a; o.k = k; o.A = A.a; o.B = B.a;
  // a jump in position (teleport, respawn): don't slide across the map
  if (Math.hypot(B.a[ix] - A.a[ix], B.a[iz] - A.a[iz]) > 6) { o.x = B.a[ix]; o.z = B.a[iz]; }
  return o;
}
const O = {};
let lastSnapSeq = 0;
function onState(from, d) {
  if (!d.ts) return;
  clockOf(from, d.ts);
  if (d.p) playerSnap(from, d.ts, d.p);
  if (d.w && from === S.hostId && !isHost() && S.ready) worldIn(d.ts, d.w);
}

// ---------------------------------------------------------------- remote players (puppets)
function playerSnap(id, ts, a) {
  if (id === localId) return;
  const p = PL.get(id) || addPlayer(id, 'Survivor');
  if (!S.inGame || !X.KINDS) return;
  if (!p.R || p.R.body !== a[16]) { if (p.R) killPuppet(p.R); p.R = makePuppet(p, a[16]); }
  push(p.R.buf, ts, a);
}
function makePuppet(p, body) {
  const kind = X.KINDS[body] || X.KINDS.human;
  const s = new Soldier(kind, X.scene, { clone: true, onStep: X.onStep || null });
  if (X.lookPuppet && p.char) { try { X.lookPuppet(s, p.char, body); } catch { } } else if (body === 'michelle') try { styleFemale(s, 11); } catch { }
  s.update(1 / 60, {});
  const u = { s, team: 2, hp: 100, maxHp: 100, alive: true, remote: true, npc: false, z: { down: 0, state: 'idle' }, netId: p.id, name: p.name, kills: 0, deaths: 0, hurtT: 99, deadT: 0, head: V(), chest: V() };
  if (ffOn()) C.units.push(u);   // friendly fire: your shots and blasts can hit them (mp.js forwards the damage)   // [mplobby] only with friendly fire on (or PvP)
  const mel = X.SWINGS ? new Melee(s, X.scene, X.SWINGS) : null;
  if (mel) mel.hideAll();
  const tag = document.createElement('div'); tag.className = 'ntag';
  tag.innerHTML = `<b>${X.speakerIcon || ''}<span></span></b><i><s></s></i><u>DOWN · HELP THEM UP</u>`; netTags.appendChild(tag);
  const R = { p, u, s, body, buf: [], mel, guns: {}, weap: null, tag, tagName: tag.querySelector('b span'), tagHp: tag.querySelector('s'), losT: 0, seen: true, veh: null, lastYaw: null };
  R.tagName.textContent = p.name; tag.classList.toggle('long', p.name.length > 16);
  try { R.fr = restFrames(s, body); } catch (e) { R.fr = null; }   // [wave3] where armour sits on this body (its rest pose, now)
  R.armBits = 0; R.arm = [];
  return R;
}
function killPuppet(R) {
  R.s.setVisible(false); R.s.pivot.removeFromParent();
  if (R.mel) for (const k in R.mel.meshes) R.mel.meshes[k].removeFromParent();
  for (const k in R.guns) R.guns[k].removeFromParent();
  R.tag.remove(); R.u.alive = false; R.u.gone = true;
  { const k = C.units.indexOf(R.u); if (k >= 0) C.units.splice(k, 1); }
  R.p.R = null;
}
// put a puppet body where the snapshots say, letting the Soldier animate it as if it walked there itself
function drive(s, o, dt, cmd) {
  s.vel.set(o.vx, 0, o.vz);
  s.pos.x = o.x - o.vx * dt; s.pos.z = o.z - o.vz * dt;
  const sp = Math.hypot(o.vx, o.vz);
  cmd.move = sp > 0.12 ? Math.atan2(o.vx, o.vz) : null; cmd.speed = sp; cmd.accel = 60;
  const prev = s.yaw;
  s.yaw = o.yaw; s.turnRate = dt > 0 ? clamp(wrapPi(o.yaw - prev) / dt, -8, 8) : 0;
  s.update(dt, cmd);
  s.pos.x = o.x; s.pos.z = o.z; s.yaw = o.yaw; s.pivot.rotation.y = o.yaw;
}
function syncActs(s, act, up) {
  if (act) {
    const [n, t, rate, fl] = act;
    if (s.act !== n && s.acts[n]) s.play(n, { from: t, rate, hold: !!(fl & 1) || HOLD.has(n), loop: !!(fl & 2) || LOOP.has(n), fade: 0.15 });
  } else if (s.act && !s.dead) s.stopAct(0.25);
  if (up) {
    const [n, t, rate, fl] = up;
    if (s.up !== n && s.ups[n]) s.playUp(n, { from: t, rate, loop: !!(fl & 2), fade: 0.08 });
  } else if (s.up && s.ups[s.up] && s.ups[s.up].opt.loop) { s.ups[s.up].target = 0; s.up = null; }
}
function deadPose(s, dead, laid = false) {
  if (dead && !s.dead) { s.dead = true; s.resetActs(); const D = s.acts.Death_D; s.play('Death_D', laid && D ? { hold: true, from: D.dur - 0.05, fade: 0.35 } : { hold: true, fade: 0.12 }); }   /* [content] laid: put down after being carried (already flat, no fall) */
  else if (!dead && s.dead) { s.dead = false; s.resetActs(); }
}
// [content] mp.js: carried(id) → who has that friend over their shoulder (null: nobody) (their body is posed by post); post(p, R, a, dt) → gestures,
// carrying, leaning out of a car window, on a friend's puppet (after the body's own animation, before its gun and name tag)
export const pupHooks = { carried: null, post: null };
// [content] mpmodes.js: foe(id) → is that player on the other side (red name)? null: everybody in PvP
export const tagHook = { foe: null };
const isGunId = id => !!(id && WEAPONS[id] && !WEAPONS[id].throwable);
// [content] a restart (the room voted for it): forget what the old world already sent, so the new one goes out in full
export function restartSync() { doorKey = []; searchedSet.clear(); sticky.length = 0; secretsSeen.clear(); for (const k in shared) delete shared[k]; }
const eyeV = V(), headV = V(), projV = V();
function playersStep(dt) {
  const cam = X.camera, P = X.getP();
  for (const p of PL.values()) {
    const R = p.R; if (!R) continue;
    const o = sample(R.buf, viewT(p.id), 0, 2, 3, 4, 5); if (!o) continue;
    const a = o.a, s = R.s, u = R.u;
    // [x, y, z, yaw, vx, vz, aimYaw, aimPitch, combat, crouch, act, up, weap, hp, alive, jump, body, veh, visible]
    u.hp = a[13]; u.alive = !!a[14]; R.veh = a[17] || null;
    if ((a[19] | 0) !== R.armBits) dressPuppet(R, a[19] | 0);   /* [wave3] their armour changed */
    if (u.alive) u.out = false;   /* [wave3] gave up: the tag says so (mp.js sets u.out) */
    { const dl = u.out ? 'GAVE UP' : (pupHooks.carried && pupHooks.carried(p.id) != null) ? 'DOWN · BEING CARRIED' : 'DOWN · HELP THEM UP'; if (R.downLbl !== dl) { R.downLbl = dl; const e = R.tag.querySelector('u'); if (e) e.textContent = dl; } }
    const cby = pupHooks.carried ? pupHooks.carried(p.id) : null, carried = cby != null;   // [content] over a friend's shoulder: posed alive-limp, not lying
    if (carried) { if (s.dead) { s.dead = false; s.resetActs(); } R.carried = true; }
    else { deadPose(s, !u.alive, !!R.carried); R.carried = false; }
    // in a car (driving, or riding with someone): the car on our screen goes where theirs is; they're inside it
    // ['c' car | 'b' bike, index, x, z, yaw] — or ['r', driver id] for a passenger
    if (R.veh && (R.veh[0] === 'c' || R.veh[0] === 'b') && X.moveVehicle) {
      const va = o.A && o.A[17], vb = o.B && o.B[17];
      if (va && vb && va[0] === vb[0] && va[1] === vb[1]) X.moveVehicle([va[0], va[1], lerp(va[2], vb[2], o.k), lerp(va[3], vb[3], o.k), va[4] + wrapPi(vb[4] - va[4]) * o.k]);
      else X.moveVehicle(R.veh);
    }
    const lean = !!(R.veh && R.veh[0] === 'r' && isGunId(a[12]) && u.alive);   // [content] a passenger with a gun sits at the window: seen, and shooting out of it
    const show = lean || (!(R.veh && R.veh[0] !== 'b') && a[18] !== 0);
    s.setVisible(show);
    if (!show) { R.tag.style.display = 'none'; hideWeapons(R); continue; }
    syncActs(s, a[10], a[11]);
    const aimYaw = o.A ? o.A[6] + wrapPi(o.B[6] - o.A[6]) * o.k : a[6];
    drive(s, o, dt, { aimYaw, aimPitch: a[7], combat: a[8], crouch: !!a[9] && !lean, jump: !!a[15] && s.jump.st === 'ground' });
    if (pupHooks.post) try { pupHooks.post(p, R, a, dt, lean); } catch (e) { if (!R.postErr) { R.postErr = 1; console.error(e); } }   // [content]
    s.pivot.updateMatrixWorld(true);
    holdWeapon(R, a[12], dt);
    refreshHitShapes(u);
    // the name tag, over the head
    const B = s.B; (B.Head || B.Neck).getWorldPosition(headV); headV.y += 0.42;
    projV.copy(headV).project(cam);
    const dist = cam.position.distanceTo(headV);
    R.losT -= dt;
    if (R.losT <= 0 && P) { R.losT = 0.2; eyeV.copy(cam.position); R.seen = !X.world.los || X.world.los(eyeV, headV); }
    const on = projV.z < 1 && Math.abs(projV.x) < 1.2 && Math.abs(projV.y) < 1.2 && R.seen && dist < 80 && cby !== localId;   // [content] (not over the one on your own shoulder)
    R.tag.style.display = on ? '' : 'none';
    if (on) {
      const sc = clamp(9 / dist, 0.5, 1.15);
      if (!R.tagW) { R.tagW = R.tag.offsetWidth || 120; R.tagH = R.tag.offsetHeight || 40; }   // (measured once per name)
      const tw = R.tagW * sc / 2 + 6, th = R.tagH * sc + 6;   // [fix100] keep the whole tag on screen
      const tx = clamp((projV.x * 0.5 + 0.5) * innerWidth, tw, Math.max(tw, innerWidth - tw)), ty = clamp((-projV.y * 0.5 + 0.5) * innerHeight, th, innerHeight - 6);
      R.tag.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) translate(-50%, -100%) scale(${sc.toFixed(3)})`;
      /* [wave3] a friend close up: their tag under the top-centre HUD (clock, zombie counter, ROOM pill) goes faint, not on top of it */
      let under = false; for (const r of topHud) if (tx + tw - 6 > r.left && tx - tw + 6 < r.right && ty - th + 6 < r.bottom && ty > r.top) { under = true; break; }
      R.tag.style.opacity = (clamp((80 - dist) / 20, 0, 1) * (under ? 0.18 : 1)).toFixed(2);
      { const hp = Math.round(clamp(u.hp, 0, 100)); if (R.hpW !== hp) { R.hpW = hp; R.tagHp.style.width = hp + '%'; const k = hp > 60 ? '' : hp > 30 ? 'mid' : 'low'; if (R.hpK !== k) { R.hpK = k; R.tag.classList.toggle('hpMid', k === 'mid'); R.tag.classList.toggle('hpLow', k === 'low'); } } }   /* [content] design pass: the bar's colour says how hurt they are */
      R.tag.classList.toggle('down', !u.alive);
      { const fo = tagHook.foe ? !!tagHook.foe(p.id) : !!optOf('pvp'); if (R.foe !== fo) { R.foe = fo; R.tag.classList.toggle('foe', fo); } }   // [mplobby] PvP: enemies' names in red ([content] a mode with sides says who's an enemy)
      R.tag.classList.toggle('talk', !!(X.speaking && X.speaking(p.id)));
    }
  }
}
// ---------------------------------------------------------------- [wave3] a friend's armour, on their puppet
// armor.js fits YOUR pieces to your measured body (its own singleton); a friend's are its stock models (armorModel),
// stretched to their body: the vest to the torso the backpack's measure finds (cached per body + look), the helmet round
// the skull (Head → HeadTop_End), pads on the knees and elbows. Frames are taken at the puppet's rest moment (like
// backpack.js's Pack): a group on the bone that undoes the bone's turn, so its axes are the body's (x left, y up, z fwd)
const ARM_HAT = /Headwear|hat\b|beanie|cowboy|cap\b|hair|beard/i;
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _w1 = V(), _w2 = V(), _sc = V();
let measPack = null; const torsoFit = {};
function restFrames(s, body) {
  const B = s.B; if (!B || !B.Spine2) return null;
  s.pivot.updateMatrixWorld(true);
  const pq = s.pivot.getWorldQuaternion(new THREE.Quaternion()), pqi = pq.clone().invert();
  const fr = bone => { if (!bone) return null; bone.getWorldQuaternion(_q1); bone.getWorldScale(_sc); return { bone, q: _q1.clone().invert().multiply(pq), k: 1 / (_sc.x || 1) }; };
  const rel = (a, b) => (a && b ? b.getWorldPosition(_w2).sub(a.getWorldPosition(_w1)).applyQuaternion(pqi).clone() : null);
  const out = { torso: fr(B.Spine2), head: fr(B.Head), limbs: [] };
  if (out.head) { const top = rel(B.Head, B.HeadTop_End); out.head.top = top && top.y > 0.08 && top.y < 0.4 ? top : V(0, 0.19, 0.02); }
  for (const [b, c, knee] of [[B.LeftLeg, B.LeftFoot, 1], [B.RightLeg, B.RightFoot, 1], [B.LeftForeArm, B.LeftHand, 0], [B.RightForeArm, B.RightHand, 0]]) {
    const f = fr(b), ax = rel(b, c); if (!f || !ax || ax.lengthSq() < 1e-6) continue;
    f.ax = ax.normalize(); f.knee = !!knee; out.limbs.push(f);
  }
  // the torso: neck to hips (and its depth / width) from the skin, measured once per body + look
  const key = body + '|' + (s.root.userData.lookKey || s.root.uuid);
  if (!torsoFit[key]) {
    try { measPack ||= new Pack(X.scene); measPack.sol = null; measPack.fits = {}; measPack.wear(s, body); const F = measPack.F; measPack.detach(); torsoFit[key] = F; } catch (e) { torsoFit[key] = null; }
  }
  out.F = torsoFit[key];
  return out;
}
function frameOn(f) { const h = new THREE.Group(); h.quaternion.copy(f.q); h.scale.setScalar(f.k); f.bone.add(h); return h; }
function dressPuppet(R, bits) {
  R.armBits = bits;
  for (const o of R.arm) { o.removeFromParent(); o.traverse(m => { if (m.isMesh && m.geometry) m.geometry.dispose(); }); } R.arm = [];   /* [wave3] (each swap built new pieces: free their buffers; a shared one just re-uploads) */
  const s = R.s, fr = R.fr; if (!fr) return;
  const ids = ARMOR_ORDER.filter((id, i) => bits & (1 << i)), by = sl => ids.find(id => ARMOR_DEF[id] && ARMOR_DEF[id].slot === sl);
  const tId = by('torso'), hId = by('head'), lId = by('limbs');
  const mesh = g => g.traverse(o => { if (o.isMesh) { o.castShadow = !C.mobile; o.receiveShadow = false; } });
  if (tId && fr.torso) {   // the stock vest (neck .19 / hips -.33, chest .11 / back -.11 / sides .15) stretched to theirs
    const h = frameOn(fr.torso), w = armorModel(tId), g = w.children[0], F = fr.F;
    let sy = 1, sx = 1, sz = 1, zc = 0, hips = -0.33;
    if (F && F.prof && F.prof.length) {
      const rows = F.prof.filter(r => r.y >= F.hipsY && r.y <= F.top), n = Math.max(1, rows.length);
      const mf = rows.reduce((a, r) => a + r.f, 0) / n, mb = rows.reduce((a, r) => a + r.b, 0) / n, ms = rows.reduce((a, r) => a + r.s, 0) / n;
      const cl = v => Math.max(0.75, Math.min(1.4, v));
      sy = cl((F.top - F.hipsY) / 0.52); sx = cl(ms / 0.15) * 1.04; sz = cl((mf - mb) / 0.215) * 1.06; zc = (mf + mb) / 2; hips = F.hipsY;
    }
    if (g) g.position.set(0, 0, 0);
    w.scale.set(sx, sy, sz); w.position.set(0, hips + 0.33 * sy, zc);
    h.add(w); mesh(w); R.arm.push(h);
  }
  if (hId && fr.head) {   // the stock helmet is made round a skull centred 10 cm under its top
    const h = frameOn(fr.head), m = armorModel(hId), t = fr.head.top, k = Math.max(0.9, Math.min(1.12, t.y / 0.21));
    m.scale.setScalar(k); m.position.set(t.x, t.y - 0.1 * k, t.z);
    h.add(m); mesh(m); R.arm.push(h);
  }
  // their own hat / hair / beard goes under the helmet (an open-face riot helmet leaves the beard)
  const open = hId && ARMOR_DEF[hId].look === 'riotH';
  s.root.traverse(o => {
    if (!o.isMesh) return; const nm = o.name + ' ' + ((o.material && o.material.name) || ''); if (!ARM_HAT.test(nm)) return;
    const hide = !!hId && !(open && /beard/i.test(nm));
    if (hide && !o.userData.armOff) { o.userData.armOff = { v: o.visible, lk: !!o.userData.lkOff }; o.visible = false; o.userData.lkOff = true; }
    else if (!hide && o.userData.armOff) { const a = o.userData.armOff; o.userData.armOff = null; o.visible = a.v; o.userData.lkOff = a.lk; }
  });
  if (lId) {
    for (const f of fr.limbs) {
      const src = armorModel(lId), pad = src.children[0]; if (!pad) continue;
      const h = frameOn(f), Y = f.ax.clone().negate(), out = V(0, 0, f.knee ? 1 : -1);
      const Zv = out.addScaledVector(Y, -out.dot(Y)); if (Zv.lengthSq() < 1e-6) Zv.set(1, 0, 0); Zv.normalize();
      const Xv = V().crossVectors(Y, Zv);
      pad.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(Xv, Y, Zv));
      pad.position.copy(f.ax).multiplyScalar(f.knee ? 0.015 : 0.005);
      if (!f.knee) pad.scale.setScalar(0.78);
      h.add(pad); mesh(pad); R.arm.push(h);
    }
  }
}
function hideWeapons(R) { if (R.mel) R.mel.hideAll(); for (const k in R.guns) R.guns[k].visible = false; }
const gF = V(), gU = V(), gX = V(), gM = new THREE.Matrix4();
function holdWeapon(R, id, dt) {
  const s = R.s;
  if (!id || id === 'fists' || !R.u.alive) { hideWeapons(R); if (R.mel && R.u.alive) { R.mel.cur = 'fists'; R.mel.fist(); } return; }
  if (MELEE[id] && R.mel) {
    for (const k in R.guns) R.guns[k].visible = false;
    if (R.mel.cur !== id) R.mel.set(id);
    R.mel.pose(true); return;
  }
  if (WEAPONS[id] && !WEAPONS[id].throwable) {
    if (R.mel) R.mel.hideAll();
    let g = R.guns[id];
    if (!g) { g = R.guns[id] = makeWeaponMesh(id); X.scene.add(g); }
    for (const k in R.guns) R.guns[k].visible = k === id;
    // in the right hand, pointing where they aim (a simple hold: the real arms pose is the shooter's own business)
    const yaw = s.aimYaw, pit = s.aimPitch * (s.combatW > 0.5 ? 1 : 0.2) - (s.combatW > 0.5 ? 0 : 0.6);
    gF.set(Math.sin(yaw) * Math.cos(pit), Math.sin(pit), Math.cos(yaw) * Math.cos(pit));
    gU.set(0, 1, 0); gX.crossVectors(gU, gF).normalize(); gU.crossVectors(gF, gX);
    gM.makeBasis(gX, gU, gF); g.quaternion.setFromRotationMatrix(gM);
    s.B.RightHand.getWorldPosition(g.position);
    return;
  }
  hideWeapons(R);
}

// ---------------------------------------------------------------- the dead on a client (puppets of the host's)
const ZM = new Map();                // host's netId -> our zombie unit
function worldIn(ts, w) {
  const G = X.G;
  if (w.h) {
    const [hour, day, phase, stage, rainT, rain, obAge] = w.h, ph0 = G.phase, st0 = G.stage;
    G.hour = hour; G.day = day; G.stage = stage;
    // the host's weather: the same rain (and no rolls of our own: main.js weather() won't re-roll while wxT is huge)
    if (rainT != null) { G.rainTarget = rainT; G.wxT = 1e9; const W = X.world; if (Math.abs((W.rain || 0) - rain) > 0.15) W.rain = rain; }
    if (obAge != null && obAge >= 0 && G.phase === 'outbreak') G.obT = (G.t || 0) - obAge;
    if (phase && phase !== ph0) { G.phase = phase; emitEv({ k: 'phase', phase, prev: ph0 }); }
    if (stage !== st0) emitEv({ k: 'stage', stage, prev: st0 });
  }
  if (w.sh) { for (const k in shared) if (!(k in w.sh)) delete shared[k]; Object.assign(shared, w.sh); }
  const seen = new Set();
  for (const e of w.z) {
    const id = e[0]; seen.add(id);
    let u = ZM.get(id);
    if (u && !u.active) { ZM.delete(id); u.netId = null; u = null; }   // put to sleep under us (a new game, a reset)
    if (!u) { u = adopt(e); if (!u) continue; }
    push(u.nbuf, ts, e);
  }
  for (const [id, u] of ZM) if (!seen.has(id)) { ZM.delete(id); u.netId = null; u.puppet = false; u.nbuf = null; sleep(u); }
  NPC.list = w.n; NPC.ts = ts;
  for (const e of w.n) { const u = (X.people ? X.people() : [])[e[0]]; if (!u) continue; (u.nbuf ||= []); push(u.nbuf, ts, e); }
}
// a zombie we haven't got yet: the same body from the pool if it's free (the pools are made in the same order, so it
// looks the same), else any free one with the same look, else any free one at all
function adopt(e) {
  const [id, x, z, yaw, , , f, , , pi, variant, sc, hp, boss] = e;
  const free = u => u && !u.active && !u.netId;
  let u = !(f & 128) && free(Z.pool[pi]) ? Z.pool[pi] : Z.pool.find(q => free(q) && q.variant === variant) || Z.pool.find(free);
  if (!u && X.makeZombie) u = X.makeZombie();
  if (!u) return null;
  wake(u, x, z, { yaw, big: !!(f & 2), runner: !!(f & 4), hp, boss: boss || null, force: true });   // the host's boss type, or none (no rolls here)
  u.s.root.scale.setScalar(sc || 1); if (u.bossT) u.sizeK = (sc || 1) * 1.05;
  if (e[14]) u.maxHp = e[14];   // [mpboss]
  u.netId = id; u.puppet = true; u.nbuf = []; u.netKillT = 0; u.crawl = !!(f & 16); u.limp = !!(f & 32);
  if (!(f & 1)) { u.alive = false; u.s.dead = true; u.s.play('Death_D', { hold: true, snap: true, from: 3 }); u.deadT = 6; }
  ZM.set(id, u);
  return u;
}
// main.js, on a client, INSTEAD of zombiesStep(dt): move the dead the way the host says
export function zombiesStep(dt) {
  const cam = X.camera, P = X.getP(), F = X.focusPos ? X.focusPos() : P.s.pos, camF = V(); cam.getWorldDirection(camF);
  const t = viewT(S.hostId, DELAYW);
  let chasing = 0, closeN = 0;
  for (const u of ZM.values()) {
    const o = sample(u.nbuf, t, 1, 2, 3, 4, 5); if (!o) continue;
    const a = o.a, f = a[6], s = u.s, d = s.pos.distanceTo(F);
    u.hp = a[12]; if (a[14]) u.maxHp = a[14]; u.big = !!(f & 2); u.crawl = !!(f & 16); u.limp = !!(f & 32);
    if (!(f & 1) && u.alive) { u.alive = false; u.deadT = 0; s.dead = true; u.netKillT = 0; s.resetActs(); s.play('Death_D', { hold: true, fade: 0.1, rate: 1.1 }); }
    else if ((f & 1) && !u.alive && !(u.netKillT && now() - u.netKillT < 2500)) { u.alive = true; s.dead = false; u.netKillT = 0; s.resetActs(); }
    if (u.z) { u.z.down = f & 8 ? 1 : 0; u.z.state = f & 64 ? 'chase' : 'idle'; }
    const tx = s.pos.x - cam.position.x, tz = s.pos.z - cam.position.z, tl = Math.hypot(tx, tz) || 1;
    const show = d < 5 || ((tx * camF.x + tz * camF.z) / tl > -0.35 && d < 110);
    if (s.visible !== show) s.setVisible(show);
    // [corpse] one WE killed falls and lies here on its own (combat.js's fall): the host's snapshots still show it alive
    // and walking for a moment, and following them dragged the body along the floor and spun it round (and played the
    // living one's moves on it). One the host killed follows the host's fall as before.
    if (!u.alive) { u.deadT += dt; if (u.deadT < 6) { if (u.netKillT) s.update(dt, {}); else { syncActs(s, a[7], 0); drive(s, o, dt, {}); } } continue; }
    syncActs(s, a[7], a[8]);
    drive(s, o, dt, { aimYaw: o.yaw, combat: 0 });
    if (s.visible && d < 45) { s.pivot.updateMatrixWorld(true); zombiePose(u, nearestTo(s.pos), dt); }
    refreshHitShapes(u);
    if (f & 64) { chasing++; if (d < 10) closeN++; }
  }
  X.G.chasing = chasing; X.G.closeN = closeN;
}
// townspeople on a client: puppets too (main.js calls this INSTEAD of PEOPLE.peopleStep)
const NPC = { list: [], ts: 0 };
export function peopleStep(dt) {
  const list = X.people ? X.people() : [], t = viewT(S.hostId, DELAYW), here = new Set(NPC.list.map(e => e[0]));
  for (let i = 0; i < list.length; i++) {
    const u = list[i], s = u.s;
    if (!here.has(i)) { if (u.active && !u.dead) { s.setVisible(false); u.active = false; } continue; }
    const o = u.nbuf && sample(u.nbuf, t, 1, 2, 3, 4, 5); if (!o) continue;
    const a = o.a;
    u.active = true; u.gone = false; s.setVisible(true);
    u.alive = !!(a[6] & 1); deadPose(s, !!(a[6] & 2));
    syncActs(s, a[7], a[8]);
    drive(s, o, dt, { aimYaw: o.yaw, combat: 0 });
    refreshHitShapes(u);
  }
}
function nearestTo(p) {
  let best = X.getP(), bd = best ? best.s.pos.distanceTo(p) : 1e9;
  for (const q of PL.values()) if (q.R && q.R.u.alive) { const d = q.R.s.pos.distanceTo(p); if (d < bd) { bd = d; best = q.R.u; } }
  return best;
}

// ---------------------------------------------------------------- hits, hurts, targets
// main.js on a CLIENT: you hit a zombie/townsperson. Returns true when the host will deal with it (skip the local
// damage() call); false = handle it yourself as usual (single player, the host, or not a networked unit).
export function hit(v, dmg, info = {}) {
  if (!isClient() || !v) return false;
  if (v.remote) return true;                                       // no shooting your friends
  const d = info.dir ? [r2(info.dir.x), r2(info.dir.y || 0), r2(info.dir.z)] : null;
  const pack = { dmg: r1(dmg), part: info.part || null, dir: d, knock: info.knock || 0, fire: info.fire ? 1 : 0, blast: info.blast ? 1 : 0, w: info.weapon || null };
  if (v.zombie && v.netId) { ev({ k: 'hit', id: v.netId, ...pack }, S.hostId); return true; }
  const ppl = X.people ? X.people() : [], i = ppl.indexOf(v);
  if (i >= 0) { ev({ k: 'hit', ni: i, ...pack }, S.hostId); return true; }
  return false;
}
// main.js on a CLIENT, AFTER its own local damage() landed on one of the host's zombies (the hit shows at once here;
// the host applies the same damage for real). killed: our hit dropped it here.
export function forwardHit(v, dmg, info = {}, killed = false) {
  if (!isClient() || !v || !v.zombie || !v.netId || !v.puppet) return false;
  const d = info.dir ? [r2(info.dir.x), r2(info.dir.y || 0), r2(info.dir.z)] : null;
  if (killed) v.netKillT = now();
  ev({ k: 'hit', id: v.netId, dmg: killed ? Math.max(r1(dmg), 999) : r1(dmg), part: info.part || null, dir: d, knock: info.knock || 0, fire: info.fire ? 1 : 0, blast: info.blast ? 1 : 0, w: info.weapon || null }, S.hostId);
  return true;
}
function hostHit(from, d) {
  const R = PL.get(from) && PL.get(from).R, by = R ? R.u : null;
  const u = d.id != null ? Z.list.find(q => q.netId === d.id) : (X.people ? X.people() : [])[d.ni];
  if (!u || !u.alive) return;
  const info = { part: d.part || undefined, knock: d.knock || 0, remoteBy: from };
  if (d.dir) info.dir = V(d.dir[0], d.dir[1], d.dir[2]);
  if (d.fire) info.fire = true; if (d.blast) info.blast = true; if (d.w) info.weapon = d.w;
  (X.damage || rawDamage)(u, d.dmg, by, info);
  if (d.id != null && !u.alive) { ev({ k: 'zkill', id: d.id, by: from, part: d.part }); emitEv({ k: 'zkill', u, by: from, mine: false, part: d.part, from }); }
}
// main.js on the HOST: a zombie clawed / grabbed / bit a remote player (u.z.tgt was one of proxies())
export function hurtPlayer(target, amt, byUnit = null, info = {}) {
  if (!target || !target.remote) return false;
  const p = byUnit ? byUnit.s.pos : target.s.pos;
  ev({ k: 'hurt', amt: r1(amt), x: r1(p.x), z: r1(p.z), zid: byUnit && byUnit.netId ? byUnit.netId : (byUnit ? nid(byUnit) : null), ...info }, target.netId);
  return true;
}
// main.js on the HOST, in zombiesStep: who should this zombie go for? (you, or whichever remote player is closer)
// pass the result to zombieThink(u, dt, T, G) in place of P.
export function targetFor(u, P) {
  if (!isHost() || !PL.size) return P;
  const cur = u.z && u.z.tgt;
  let best = P && P.alive && !P.zIgnore ? P : null, bd = best ? u.s.pos.distanceTo(P.s.pos) : 1e9;   /* [content] zIgnore: an infected player */
  for (const q of PL.values()) {
    if (!q.R || !q.R.u.alive || q.R.veh || q.R.u.zIgnore) continue;
    const d = q.R.s.pos.distanceTo(u.s.pos) - (q.R.u === cur ? 3 : 0);   // a little stickiness: no flip-flopping
    if (d < bd - (best === P && cur === P ? 3 : 0)) { bd = d; best = q.R.u; }
  }
  return best || P;
}

// ---------------------------------------------------------------- host migration
function becomeHost() {
  S.wasHost = true;
  // the dead we were puppeting are ours to run now (from where the last snapshot left them)
  for (const u of ZM.values()) { u.puppet = false; u.nbuf = null; if (u.z) { u.z.state = u.z.state === 'chase' ? 'chase' : 'idle'; u.z.tgt = null; u.z.path = null; } }
  ZM.clear();
  const ppl = X.people ? X.people() : []; for (const u of ppl) u.nbuf = null;
  doorKey = X.world.doors.map(D => (D.want ? 1 : 0) | (D.broken ? 2 : 0));
  if (S.inGame && cb.onHostChange) cb.onHostChange(true, {});
}
function becomeClient() {
  S.wasHost = false;
  if (!S.inGame) return;
  // the host runs the dead now: put ours away; the host's snapshots bring theirs in
  for (const u of [...Z.list]) if (!u.netId || !ZM.has(u.netId)) { u.netId = null; sleep(u); }
  if (cb.onHostChange) cb.onHostChange(false, {});
}
function releasePuppets() {
  for (const u of ZM.values()) { u.puppet = false; u.nbuf = null; }
  ZM.clear();
}

// ---------------------------------------------------------------- every frame
let footT = 0;
export function update(dt) {
  if (!X) return;
  try { dirStep(dt); } catch (e) { console.warn(e); }   // [content] the public room list
  /* [content] the ready flow, made reliable: in the room (before Start) everyone re-says who they are, ready or not and
     which character, every 2.5 s — one lost 'ready' / 'char' message (a relay hiccup, a peer reconnecting) can no longer
     leave the host waiting forever on "all ready" */
  if (S.code && S.connected && !S.inGame && (hiT -= dt) <= 0) { hiT = 2.5; sendHi(); }
  const t = now();
  // the game is set up on our side (newGame done): from now on we send ourselves and take the host's world
  if (S.inGame && !S.ready && X.G.state === 'play' && X.getP()) { S.ready = true; if (isClient()) ev({ k: 'sync?' }, S.hostId); }
  if (S.code && S.connected && S.inGame && S.ready) {
    // you (and, if you're the host, the world) at 20 Hz; the server keeps only the newest per sender, so it's one message
    if (t - sendT >= 50) {
      sendT = t;
      const d = { ts: Math.round(t), p: myState() };
      if (isHost() && (seq & 1)) d.w = worldSnap();   // the world at 10 Hz (it's the big part)
      send({ t: 'state', d });
      if (++seq % 4 === 0 && isHost()) watchWorld();
    }
  }
  if (S.inGame) playersStep(dt);
  // the host's dead hear the remote players' footsteps
  if (isHost() && S.inGame && (footT -= dt) <= 0) {
    footT = 0.4;
    for (const q of PL.values()) { const R = q.R; if (!R || !R.u.alive || !R.s.visible) continue; const sp = R.s.speed; if (sp > 0.5) C.noises.push({ x: R.s.pos.x, z: R.s.pos.z, t: C.t, loud: R.s.crouchW > 0.5 ? 1.5 : sp > 3.2 ? 13 : 5 }); }
  }
  toastStep(dt);
}

// ---------------------------------------------------------------- lobby (the #mp screen in index.html, in the game's own menu style)
// room view: the code, the players (ready ticks, who's talking, the host's kick), the host's settings (map, difficulty,
// how many players), everybody's character (8 people from "Set up your run", one each) with their info card; the room
// chat on the right with a microphone button. Only #mpMain is rebuilt on changes: the chat (and what you're typing) stays.
let root, main, side, btns, chatLog, chatIn, micBtn, netTags, toastBox, pillEl;
const lobbyLines = [];
function myName() { if (!(S.name || '').trim()) { S.name = defaultName(); store.set('za_name', S.name); } return S.name.trim(); }
export function openLobby() {
  if (!root) return;
  if (S.code) S.view = 'room'; else if (S.view === 'room' || S.view === 'wait') S.view = 'home';
  if (!S.code) S.err = '';
  if (X.showScreen) X.showScreen('mp'); else root.classList.add('show');
  render();
  setTimeout(() => { const i = root.querySelector('#mpName'); if (i && !i.value && !matchMedia('(pointer:coarse)').matches) i.focus(); }, 60);
}
export function closeLobby() { if (!root) return; if (S.l3d) { root.classList.remove('show'); return; }   // [mplobby] the 3D lobby: just hide the panel
  if (lobbyOpen()) { if (X.showScreen) X.showScreen(X.G && X.G.state === 'title' ? 'title' : null); else root.classList.remove('show'); } }
export function lobbyOpen() { return !!root && root.classList.contains('show'); }
// [mplobby] mplobby.js: the room panel as an overlay over the 3D lobby (open / close it while you walk about)
export function setLobby3d(on) { on = !!on; if (S.l3d === on) return; S.l3d = on; if (root) root.classList.toggle('l3d', on); render(); }
export function showPanel(v) { if (!root) return; if (v) { root.classList.add('show'); render(); } else root.classList.remove('show'); }
export function lobbyAct(a) { if (root) act(a); }
function act(a, el) {
  const val = id => (root.querySelector(id) || {}).value || '';
  switch (a) {
    case 'create': {
      if (!nameOk()) break;
      S.err = ''; S.view = 'wait'; S.waitText = 'Opening a room…';
      if (S.connected) send({ t: 'create', name: `${myName()}'s game`, diff: S.diff, map: S.map, max: S.max, phase: 'Lobby', opts: S.opts }); else { S.intent = { create: {} }; connect(); }
      render(); break;
    }
    case 'joinview': if (!nameOk()) break; S.err = ''; S.view = 'join'; render(); setTimeout(() => root.querySelector('#mpCode')?.focus(), 40); break;
    case 'join': {
      const code = val('#mpCode').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
      S.joinCode = code; S.joinTry = 0;   // [fix100] kept for a retry / after a failed join
      if (code.length !== 5) { S.err = 'Room codes are 5 letters.'; render(); break; }
      S.err = ''; S.view = 'wait'; S.waitText = `Looking for room ${code}…`;
      if (S.connected) send({ t: 'join', code }); else { S.intent = { join: code }; connect(); }
      render(); break;
    }
    case 'back': leave(); S.view = 'home'; S.err = ''; render(); break;
    case 'close': if (S.code && !S.inGame) leave(); S.view = 'home'; closeLobby(); emitEv({ k: 'lobbyClosed' }); break;
    case 'map': if (isHost() && el && el.dataset.m) { S.map = el.dataset.m; send({ t: 'meta', map: S.map }); render(); } break;
    case 'diff': if (isHost() && el && el.dataset.d) { S.diff = el.dataset.d; send({ t: 'meta', diff: S.diff }); render(); } break;
    case 'max': if (isHost() && el && el.dataset.n) { const n = +el.dataset.n; if (n < PL.size) { S.err = `There are already ${PL.size} players in the room.`; render(); break; } S.max = n; S.err = ''; send({ t: 'meta', max: n }); render(); } break;
    case 'char': {
      const c = el && el.dataset.c, m = me(); S.peek = c;
      if (!c || S.inGame) { render(); break; }
      const taken = [...PL.values()].find(q => q !== m && q.char === c);
      if (taken) { S.err = `${taken.name} is already ${c.split(' ')[0]}.`; render(); break; }
      S.err = ''; m.char = c; m.ready = false; ev({ k: 'char', c }); render(); break;
    }
    case 'ready': {
      const m = me();
      if (!m.char) { const free = charList().find(c => ![...PL.values()].some(q => q !== m && q.char === c.name)); if (!free) { S.err = 'Pick your character first.'; render(); break; } m.char = free.name; ev({ k: 'char', c: free.name }); toast(`You're ${free.name} — tap a face to change`, 'grey'); }   /* [content] READY with nobody picked: take the first free survivor (never stuck) */
      S.err = ''; m.ready = !m.ready; ev({ k: 'ready', v: m.ready }); render(); break;
    }
    case 'start': {
      const list = [...PL.values()];
      if (!list.every(q => q.ready && q.char)) { S.err = 'Everyone has to pick a character and tick Ready first.'; render(); break; }
      hostStart(); break;
    }
    case 'kick': if (isHost()) send({ t: 'kick', id: +el.dataset.id }); break;
    case 'opt': {   // [mplobby] the host changes a game rule
      if (!isHost() || S.inGame || !el) break;
      const k = el.dataset.k, row = OPT_UI.find(r => r[0] === k); if (!row) break;
      const v = row[2].map(x => x[0]).find(x => String(x) === el.dataset.v); if (v === undefined) break;
      S.opts = cleanOpts({ ...S.opts, [k]: v }); send({ t: 'meta', opts: S.opts }); render(); break;
    }
    case 'walk': showPanel(false); break;   // [mplobby] back to walking round the 3D lobby
    case 'copy': copyText(S.code).then(ok => { toast(ok ? 'Room code copied' : `Room code: ${S.code}`, 'grey'); if (ok) { S.copied = Date.now(); render(); } }); break;
    case 'invite': inviteSheet(true); break;   // [content] the invite sheet (big code, the link, share / copy)
    case 'frinv': {   // [content] invite a recent teammate again: a room first if you're not in one
      const n = el && el.dataset.n; if (!n) break;
      if (S.code) shareInvite(n); else { S.inviteFor = n; act('create'); }
      break;
    }
    case 'frdel': if (el && el.dataset.n) frForget(el.dataset.n); break;
    case 'pubjoin': { const c = el && el.dataset.c; if (!c || !nameOk()) break; S.joinCode = c; S.joinTry = 0; S.err = ''; S.view = 'wait'; S.waitText = `Joining room ${c}…`; if (S.connected) send({ t: 'join', code: c }); else { S.intent = { join: c }; connect(); } render(); break; }
    case 'pub': if (isHost()) { S.pub = !S.pub; send({ t: 'meta', open: S.pub ? 1 : 0 }); DIR.sayT = 0; dirT = 0; if (!S.pub && DIR.send) try { DIR.send({ c: S.code, x: 1 }); } catch { } render(); toast(S.pub ? 'Your room is PUBLIC — anyone can find it in the list' : 'Your room is PRIVATE — only people with the code or link', 'grey'); } break;
    case 'mic': if (!optOf('voice')) break; if (X.voice) X.voice.toggle(); setTimeout(micUI, 50); break;   // [mplobby] voice can be off
    case 'say': { if (!optOf('text')) break; const t = (chatIn.value || '').trim(); if (t) { send({ t: 'chat', text: t.slice(0, 200) }); chatIn.value = ''; } break; }   // [mplobby] text chat can be off
  }
}
// ---------------------------------------------------------------- [content] invite links, public rooms, recent teammates
// INVITE LINK: the game's web page with ?join=CODE — opening it goes straight to the room (mp.js calls linkJoin()
// once the title is up). The Mac app's own pages aren't on the web: its links point at the public site.
const SITE = 'https://duyreviewagent-droid.github.io/zombie-apocalypse/';
const LINK_CODE = (() => { try { const q = new URLSearchParams(location.search).get('join') || (location.hash.match(/join=([A-Za-z]{5})/) || [])[1] || ''; const c = q.toUpperCase().replace(/[^A-Z]/g, ''); return c.length === 5 ? c : ''; } catch { return ''; } })();
let linkUsed = false;
export function inviteLink(code = S.code) {
  let base = SITE;
  try { if (/^https?:$/.test(location.protocol) && !/^(localhost|127\.|\[::1\])/.test(location.hostname)) base = location.origin + location.pathname; } catch { }
  return `${base}?join=${encodeURIComponent(code || '')}`;
}
export const pendingLink = () => (!linkUsed && LINK_CODE ? LINK_CODE : '');
// mp.js, on the title screen: open the room panel and join the room in the link (once)
export function linkJoin() {
  if (linkUsed || !LINK_CODE || S.code || !root || !supported()) return false;
  linkUsed = true;
  try { const q = new URLSearchParams(location.search); q.delete('join'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash.replace(/#?join=[A-Za-z]{5}/, '')); } catch { }
  openLobby(); nameOk();
  S.joinCode = LINK_CODE; S.joinTry = 0; S.err = ''; S.view = 'wait'; S.waitText = `Joining your friend's room ${LINK_CODE}…`;
  if (S.connected) send({ t: 'join', code: LINK_CODE }); else { S.intent = { join: LINK_CODE }; connect(); }
  render(); return true;
}
// [content] design pass: the INVITE sheet — the code big enough to read out across a room, the link, share / copy
let invEl = null;
function inviteSheet(show) {
  if (!show || !S.code) { if (invEl) invEl.classList.remove('show'); return; }
  if (!invEl) {
    invEl = document.createElement('div'); invEl.id = 'mpInv'; document.body.appendChild(invEl);
    invEl.addEventListener('pointerdown', e => e.stopPropagation());
    invEl.addEventListener('click', async e => {
      e.stopPropagation(); if (e.target === invEl) { inviteSheet(false); return; }
      const b = e.target.closest('[data-i]'); if (!b) return; const k = b.dataset.i;
      if (k === 'close') inviteSheet(false);
      else if (k === 'share') { try { await navigator.share({ title: 'Zombie_Apocalypse', text: `Come play Zombie_Apocalypse with me! Room ${S.code}`, url: inviteLink() }); } catch { } }
      else if (k === 'copy' || k === 'code') { const ok = await copyText(k === 'code' ? S.code : `Come play Zombie_Apocalypse with me! Room ${S.code}: ${inviteLink()}`); b.classList.toggle('done', ok); const t = b.querySelector('span'); if (t && ok) { const was = t.textContent; t.textContent = 'COPIED'; setTimeout(() => { t.textContent = was; b.classList.remove('done'); }, 1600); } if (!ok) toast(`Room code: ${S.code}`, 'grey'); else S.copied = Date.now(); }
    });
    addEventListener('keydown', e => { if (invEl.classList.contains('show') && e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); inviteSheet(false); } }, true);
  }
  const url = inviteLink(), canShare = !!navigator.share && matchMedia('(pointer:coarse)').matches;
  invEl.innerHTML = `<div class="ivBox"><div class="ivHd">${NI('join')}<div><small>INVITE FRIENDS</small><b>${PL.size}/${S.max} IN THE ROOM</b></div><button class="ivX" data-i="close" aria-label="Close">✕</button></div>
    <div class="ivCode" data-i="code" title="Copy the code">${S.code.split('').map(c => `<span>${esc(c)}</span>`).join('')}</div>
    <div class="ivUrl">${NI('globe')}<span>${esc(url.replace(/^https?:\/\//, ''))}</span></div>
    <div class="ivBtns">${canShare ? `<button class="ivB go" data-i="share">${NI('join')}<span>SHARE LINK</span></button>` : ''}<button class="ivB ${canShare ? '' : 'go'}" data-i="copy">${NI('check')}<span>COPY INVITE LINK</span></button><button class="ivB" data-i="code"><span>COPY CODE</span></button></div>
    <p>Friends open the link and land straight in this room — or they type the code on <b>MULTIPLAYER → JOIN ROOM</b>.</p></div>`;
  invEl.classList.add('show');
}
async function copyText(t) {
  try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(t); return true; } } catch { }
  try { const a = document.createElement('textarea'); a.value = t; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(a); a.select(); a.setSelectionRange(0, t.length); const ok = document.execCommand('copy'); a.remove(); return ok; } catch { return false; }
}
// share sheet on phones / iPads (it has Messages, WhatsApp...), the clipboard everywhere else
async function shareInvite(name = '') {
  if (!S.code) return;
  const url = inviteLink(), text = `${name ? name + ', c' : 'C'}ome play Zombie_Apocalypse with me! Room ${S.code}`;
  const coarse = matchMedia('(pointer:coarse)').matches;
  if (coarse && navigator.share) { try { await navigator.share({ title: 'Zombie_Apocalypse', text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  const ok = await copyText(`${text}: ${url}`);
  toast(ok ? (name ? `Invite for ${name} copied — paste it to them` : 'Invite link copied — paste it to your friends') : `Room code: ${S.code}`, ok ? 'good' : 'grey');
  S.copied = Date.now(); render();
}
// RECENT TEAMMATES: names of the people you played with (this device only; never with ?nosave=1)
const FR_KEY = 'za_friends', FR_MAX = 8;
const frLoad = () => { try { const a = JSON.parse(store.get(FR_KEY) || '[]'); return Array.isArray(a) ? a.filter(f => f && typeof f.n === 'string' && f.n.trim()).slice(0, FR_MAX) : []; } catch { return []; } };
let FR = frLoad();
export const friends = () => FR.slice();
function frSave() { store.set(FR_KEY, JSON.stringify(FR.slice(0, FR_MAX))); }
function frRemember(list) {
  const mine = myName().toLowerCase(), t = Date.now();
  for (const n of list) {
    const nm = String(n || '').trim().slice(0, NAME_MAX); if (!nm || nm.toLowerCase() === mine) continue;
    const i = FR.findIndex(f => f.n.toLowerCase() === nm.toLowerCase()), f = i >= 0 ? FR.splice(i, 1)[0] : { n: nm, k: 0 };
    f.n = nm; f.t = t; f.k = (f.k || 0) + 1; FR.unshift(f);
  }
  FR = FR.slice(0, FR_MAX); frSave();
}
function frForget(n) { FR = FR.filter(f => f.n !== n); frSave(); render(); }
const ago = t => { const m = Math.max(0, (Date.now() - (t || 0)) / 60000); return m < 2 ? 'just now' : m < 60 ? `${Math.round(m)} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
function friendsHTML(inRoom) {
  const here = new Set([...PL.values()].map(q => q.name.toLowerCase()));
  const list = FR.filter(f => !inRoom || !here.has(f.n.toLowerCase())).slice(0, inRoom ? 4 : 6); if (!list.length) return '';
  return `<div class="lbl">RECENT TEAMMATES <small>${inRoom ? 'send them the room again' : 'played together on this device'}</small></div><div class="mpfr">${list.map(f => `<div class="mpfri"><span class="mpfav">${esc(f.n.slice(0, 1).toUpperCase())}</span><span class="mpfn"><b>${esc(f.n)}</b><small>${f.k > 1 ? `${f.k} games · ` : ''}${ago(f.t)}</small></span><button class="mpfb" data-a="frinv" data-n="${esc(f.n)}">${inRoom ? 'INVITE AGAIN' : 'INVITE'}</button><button class="mpfx" data-a="frdel" data-n="${esc(f.n)}" aria-label="Forget ${esc(f.n)}" title="Forget">✕</button></div>`).join('')}</div>`;
}
// PUBLIC ROOMS: no server keeps a list, so rooms find each other in one shared meeting room on the same free relays
// (Trystero / Nostr): a host whose room is PUBLIC says "room ABCDE, 2/4, Maple Hollow, waves" every few seconds; anyone
// looking at the MULTIPLAYER screen hears it. Only that line is shared. Rooms are private unless the host opens them.
const DIR = { room: null, send: null, opening: null, list: new Map(), sayT: 0, want: false, err: '' };
function dirWanted() {
  if (!supported() || /[?&]nodir=1/.test(location.search)) return false;
  const looking = lobbyOpen() && !S.code && (S.view === 'home' || S.view === 'join');
  const hosting = !!S.code && isHost() && S.pub && PL.size < S.max;
  return looking || hosting;
}
async function dirOpen() {
  if (DIR.room || DIR.opening) return DIR.opening;
  DIR.opening = (async () => {
    try {
      const T = await import('./vendor/trystero/nostr.js');
      const R = T.joinRoom({ appId: 'zombie-apocalypse-game-v1', relayUrls: ['wss://nos.lol', 'wss://relay.primal.net', 'wss://relay.nostr.net', 'wss://relay.damus.io'] }, 'za-public-rooms-v1');
      const [say, hear] = R.makeAction('rm');
      hear(d => {
        if (!d || typeof d !== 'object' || !/^[A-Z]{5}$/.test(d.c || '')) return;
        if (d.x) { DIR.list.delete(d.c); render(); return; }
        DIR.list.set(d.c, { c: d.c, n: Math.max(1, Math.min(MAXP, +d.n || 1)), m: Math.max(2, Math.min(MAXP, +d.m || MAXP)), h: String(d.h || 'Room').slice(0, 40), map: String(d.map || '').slice(0, 20), mode: String(d.mode || '').slice(0, 20), g: !!d.g, t: Date.now() });
        if (lobbyOpen() && !S.code) renderSoon();
      });
      R.onPeerJoin(id => { if (DIR.room && S.code && isHost() && S.pub) try { say(dirLine(), id); } catch { } });
      DIR.room = R; DIR.send = say;
    } catch (e) { DIR.err = 'no list'; console.warn('room list', e); }
    DIR.opening = null;
  })();
  return DIR.opening;
}
function dirClose() { if (DIR.room) { try { if (S.code && isHost()) DIR.send({ c: S.code, x: 1 }); } catch { } const R = DIR.room; DIR.room = null; DIR.send = null; setTimeout(() => { try { R.leave(); } catch { } }, 300); } }
const dirLine = () => ({ c: S.code, n: PL.size, m: S.max, h: S.roomName || `${myName()}'s game`, map: S.map, mode: (S.opts && S.opts.mode) || 'story', g: S.inGame ? 1 : 0 });
let dirT = 0, rsT = 0;
function renderSoon() { if (rsT) return; rsT = setTimeout(() => { rsT = 0; if (lobbyOpen() && !S.code && S.view === 'home' && !(document.activeElement && document.activeElement.id === 'mpName')) render(); }, 400); }
function dirStep(dt) {
  if ((dirT -= dt) > 0) return; dirT = 1;
  const want = dirWanted();
  if (want && !DIR.room) dirOpen(); else if (!want && DIR.room) dirClose();
  if (!DIR.room) return;
  const now = Date.now(); let gone = false;
  for (const [c, r] of DIR.list) if (now - r.t > 14000 || c === S.code) { DIR.list.delete(c); gone = true; }
  if (gone && lobbyOpen() && !S.code) renderSoon();
  if (S.code && isHost() && S.pub && (DIR.sayT -= 1) <= 0) { DIR.sayT = 4; try { DIR.send(dirLine()); } catch { } }
}
// [content] design pass: drawn icons for the room panel (one stroke style), a colour for each map, an icon for each mode
const NIP = {
  plus: '<path d="M12 5v14M5 12h14"/>', door: '<path d="M5 21V4.5A1.5 1.5 0 0 1 6.5 3h8L19 6v15"/><path d="M3 21h18M14 12.5h.01" stroke-width="2.6"/>', create: '<path d="M12 4v16M4 12h16"/><circle cx="12" cy="12" r="9.5" opacity=".45"/>',
  join: '<path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14"/><path d="M4 12h11M11 8l4 4-4 4"/>', chat: '<path d="M4 5.5h16v10H10l-4.5 4v-4H4z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/>', lock: '<rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', person: '<circle cx="12" cy="7.5" r="3.5"/><path d="M5 20.5c.6-4.2 3.3-6.5 7-6.5s6.4 2.3 7 6.5"/>',
};
const NI = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${NIP[k] || ''}</svg>`;
const MAP_COL = { maple: '#d9823a', desert: '#e0b25a', prison: '#8fa3b5', jungle: '#6fb04e', stadium: '#5aa0e8' };
const MODE_IC = {
  story: '<path d="M4 5.5C6.5 4 9.5 4 12 5.5v14c-2.5-1.5-5.5-1.5-8 0z"/><path d="M20 5.5C17.5 4 14.5 4 12 5.5v14c2.5-1.5 5.5-1.5 8 0z"/>',
  waves: '<path d="M2.5 9c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 3-2"/><path d="M2.5 14c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 3-2"/><path d="M2.5 19c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 3-2" opacity=".5"/>',
  lastone: '<path d="M3.5 19h17M4.5 16.5L3 7.5l5 4 4-6.5 4 6.5 5-4-1.5 9z"/>',
  infect: '<circle cx="12" cy="12" r="2.2"/><path d="M12 9.8V3.5M12 14.2v6.3M9.9 13.2l-5.4 3.1M14.1 10.8l5.4-3.1M9.9 10.8L4.5 7.7M14.1 13.2l5.4 3.1"/><circle cx="12" cy="12" r="8.5" opacity=".45"/>',
  race: '<path d="M5 21V4M5 4.5h12l-2.5 4 2.5 4H5"/><path d="M8.5 4.5v8M12 4.5v8" opacity=".5"/>',
  radio: '<path d="M12 10v11M8.5 21h7"/><circle cx="12" cy="8" r="2"/><path d="M8 4a6 6 0 0 0 0 8M16 4a6 6 0 0 1 0 8M5.2 1.5a10 10 0 0 0 0 13M18.8 1.5a10 10 0 0 1 0 13" opacity=".7"/>',
  escort: '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M12 7.5v9M7.5 12h9"/>',
  hunt: '<path d="M6 3.5h12l3 5-9 12-9-12z"/><path d="M3 8.5h18M9 3.5l3 17M15 3.5l-3 17" opacity=".6"/>',
  nightmare: '<path d="M12 2.5c-4.7 0-8 3.3-8 7.8 0 2.6 1.2 4.4 3 5.5v3.7h10v-3.7c1.8-1.1 3-2.9 3-5.5 0-4.5-3.3-7.8-8-7.8z"/><circle cx="9" cy="11" r="1.7" fill="currentColor"/><circle cx="15" cy="11" r="1.7" fill="currentColor"/><path d="M10 19.5v-2.5M14 19.5v-2.5"/>',
};
Object.assign(MODE_IC, { vrace: '<path d="M4.5 15.5l1.6-5.2A2 2 0 0 1 8 9h8a2 2 0 0 1 1.9 1.3l1.6 5.2"/><path d="M3.5 15.5h17v3h-17z"/><circle cx="7.5" cy="19" r="1.6"/><circle cx="16.5" cy="19" r="1.6"/><path d="M15 3.5h5v3.5h-5zM15 3.5v7" opacity=".7"/>', koth: '<path d="M2.5 20.5l7-9 3.5 4 2.5-3 6 8z"/><path d="M8 8.5L7 3.5l2.5 2 2.5-3 2.5 3 2.5-2-1 5z"/>' });   /* [w9] */
const MI = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${MODE_IC[k] || MODE_IC.story}</svg>`;
const MODE_NAMES = { story: 'Story co-op', waves: 'Survival waves', lastone: 'Last one standing', infect: 'Infection', race: 'Race to rescue', radio: 'Hold the radio', escort: 'Escort the medic', hunt: 'Scavenger hunt', nightmare: 'Nightmare', vrace: 'Vehicle race', koth: 'King of the hill' };   /* [w9] */
function publicHTML() {
  const rows = [...DIR.list.values()].filter(r => r.n < r.m).sort((a, b) => b.n - a.n || b.t - a.t).slice(0, 5);
  const body = rows.length ? rows.map(r => `<button class="mppub" data-a="pubjoin" data-c="${r.c}"><span class="mppn"><b>${esc(r.h)}</b><small>${esc(mapName(r.map) || '')}${r.mode ? ' · ' + esc(MODE_NAMES[r.mode] || r.mode) : ''}${r.g ? ' · in game' : ''}</small></span><span class="mppc"><i>${'<s class="on"></s>'.repeat(r.n)}${'<s></s>'.repeat(Math.max(0, r.m - r.n))}</i>${r.n}/${r.m}</span><em>JOIN</em></button>`).join('')
    : `<div class="mppubE">${DIR.room ? '<i></i>Looking for open rooms… none right now. Make one and set it to PUBLIC!' : DIR.err ? 'The room list can\'t be reached right now — use a room code.' : '<i></i>Looking for open rooms…'}</div>`;
  return `<div class="lbl">PUBLIC ROOMS <small>open to anyone</small></div><div class="mppubs">${body}</div>`;
}
function nameOk() {
  const i = root.querySelector('#mpName'); if (i) { S.name = i.value.trim().slice(0, NAME_MAX); store.set('za_name', S.name); }
  if (!S.name.trim()) { S.name = defaultName(); store.set('za_name', S.name); if (i) i.value = S.name; }
  return true;
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const diffList = () => (X.diffs ? X.diffs() : DIFF_LIST.map(([id, name]) => ({ id, name, desc: '' })));
const mapList = () => (X.maps ? X.maps() : [{ id: 'maple', name: 'Maple Hollow', blurb: '' }]);
const charList = () => (X.characters ? X.characters() : []);
const diffName = id => (diffList().find(d => d.id === id) || { name: id }).name;
const mapName = id => (mapList().find(m => m.id === id) || { name: id }).name;
function render() {
  if (!root) return;
  const err = S.err ? `<div class="mperr">${esc(S.err)}</div>` : '';
  let h = '', b = '';
  root.classList.toggle('room', S.view === 'room');
  if (!supported()) {
    h = `<div class="eyebrow">play together</div><h2>MULTIPLAYER</h2>
      <div class="sub mptext">Online play needs the game's website (a secure https page with WebRTC). This window can't do it — open the website in Safari or Chrome to play with friends.</div>`;
    b = `<button class="m" data-a="close">Back</button>`;
  } else if (S.view === 'home') {
    h = `<div class="eyebrow">play together · up to ${MAXP} survivors</div><h2>MULTIPLAYER</h2>
      <div class="sub mptext">Make a room and send your friends the code — or type theirs.</div>
      <label class="mprow"><span>YOUR NAME</span><input id="mpName" maxlength="${NAME_MAX}" autocomplete="off" spellcheck="false" value="${esc(S.name)}" placeholder="type your name" data-in="name" data-enter="create"></label>
      <div class="mpgrid2">
        <button class="dbtn mpbig" data-a="create"><span class="mpbi">${NI('create')}</span><div class="top"><b>CREATE ROOM</b></div><small>You're the host: you pick the map, how bad it is and how many can play.</small></button>
        <button class="dbtn mpbig" data-a="joinview"><span class="mpbi">${NI('join')}</span><div class="top"><b>JOIN ROOM</b></div><small>Type the 5-letter code a friend gives you.</small></button>
      </div>
      ${err}${publicHTML()}${friendsHTML(false)}
      <div class="mpnote">Players connect straight to each other over the internet. Only your name, where you are, chat and (if you turn it on) your voice are shared.</div>`;
    b = `<button class="m" data-a="close">Back</button>`;
  } else if (S.view === 'join') {
    h = `<div class="eyebrow">multiplayer</div><h2>JOIN A ROOM</h2><div class="sub mptext">Type the 5-letter room code.</div>
      <input id="mpCode" class="mpcode" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCDE" data-enter="join" value="${esc(S.joinCode || '')}">${err}`;
    b = `<button class="m" data-a="back">Back</button><button class="m go" data-a="join">Join</button>`;
  } else if (S.view === 'wait') {
    h = `<div class="eyebrow">multiplayer</div><h2>CONNECTING</h2><div class="sub mpwait"><i></i><span>${esc(S.waitText || 'Connecting…')}</span></div>
      <div class="mpnote">This can take up to half a minute.</div>${err}`;
    b = `<button class="m" data-a="back">Cancel</button>`;
  } else if (S.view === 'room') {
    const host = isHost(), m = me(), list = [...PL.values()].sort((a, b) => (b.id === S.hostId) - (a.id === S.hostId) || a.id - b.id);
    const allReady = list.every(q => q.ready && q.char);
    const faceOf = n => { const c = n && charList().find(c => c.name === n); return c && c.face ? c.face : ''; };   /* [content] design pass: a face on each row, the ready state as a chip on the right */
    const rows = list.map(q => { const f = faceOf(q.char); return `<div class="mpplayer ${q.id === localId ? 'me' : ''} ${q.ready ? 'rdy' : ''}" data-id="${q.id}"><span class="mpav">${f ? `<img src="${f}" alt="">` : `<i>${esc(q.name.slice(0, 1).toUpperCase())}</i>`}<span class="mptalk" title="talking"></span></span><span class="mpwho"><b>${esc(q.name)}${q.id === S.hostId ? ' <em>HOST</em>' : ''}${q.id === localId ? ' <em class="you">YOU</em>' : ''}</b><small>${q.char ? esc(q.char) : 'choosing…'}</small></span><span class="mpst ${q.ready ? 'rdy' : ''}">${q.ready ? NI('check') + 'READY' : 'NOT READY'}</span>${host && q.id !== localId ? `<button class="mpkick" data-a="kick" data-id="${q.id}" title="Remove from the room" aria-label="Remove ${esc(q.name)}">✕</button>` : ''}</div>`; }).join('')
      + Array.from({ length: Math.max(0, S.max - list.length) }, () => `<div class="mpplayer empty"><span class="mpav">${NI('plus')}</span><span class="mpwho"><b>waiting for a friend…</b><small>send them the code or the link</small></span></div>`).join('');
    const chars = charList(), peek = chars.find(c => c.name === (S.peek || m.char)) || null;
    const charBtns = chars.map(c => { const by = list.find(q => q.char === c.name); const mine = by === m; return `<button class="mpchar ${mine ? 'on' : ''} ${by && !mine ? 'taken' : ''}" data-a="char" data-c="${esc(c.name)}" ${S.inGame ? 'disabled' : ''}>${c.face ? `<img src="${c.face}" alt="">` : '<i></i>'}<b>${esc(c.name.split(' ')[0])}</b><small>${by && !mine ? esc(by.name) : esc(c.job)}</small></button>`; }).join('');
    const maps = mapList().map(mm => `<button class="dbtn map ${S.map === mm.id ? 'on' : ''}" data-a="map" data-m="${esc(mm.id)}" style="--h1:${MAP_COL[mm.id] || '#c9a24a'}"><div class="top"><b>${esc(mm.name)}</b></div>${mm.blurb ? `<small>${esc(String(mm.blurb).split(/[.—]/)[0].slice(0, 60))}</small>` : ''}</button>`).join('');
    const diffs = diffList().map(d => `<button class="dbtn ${esc(d.id)} ${S.diff === d.id ? 'on' : ''}" data-a="diff" data-d="${esc(d.id)}"><div class="top"><b>${esc(d.name)}</b></div></button>`).join('');
    const maxes = [2, 3, 4].map(n => `<button class="dbtn ${S.max === n ? 'on' : ''}" data-a="max" data-n="${n}"><div class="top"><b>${n} PLAYERS</b></div></button>`).join('');
    h = `<div class="mphead"><div><div class="eyebrow">multiplayer · ${PL.size}/${S.max} survivors</div><h2>ROOM</h2></div>
        <div class="mpcodewrap"><div class="mpcodebox" data-a="copy" title="Copy the code"><span>ROOM CODE<small>${S.copied && Date.now() - S.copied < 2500 ? '✓ copied' : 'tap to copy'}</small></span><b>${esc(S.code)}</b></div>
        <div class="mpinv"><button class="m mpinvb" data-a="invite"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4l-1.1 1.1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.1-1.1"/></svg>INVITE FRIENDS</button>
        ${host ? `<button class="m mppubt ${S.pub ? 'on' : ''}" data-a="pub" title="Public rooms show in everyone's room list">${S.pub ? NI('globe') + 'PUBLIC' : NI('lock') + 'PRIVATE'}</button>` : `<span class="mppubt ro">${S.meta && S.meta.open ? NI('globe') + 'PUBLIC' : NI('lock') + 'PRIVATE'}</span>`}</div></div></div>
      <div class="mpplayers">${rows}</div>
      ${!S.inGame && PL.size < S.max ? friendsHTML(true) : ''}
      ${S.started && !S.inGame ? '<div class="sub mptext">This game has already started — you\'ll join it in progress.</div>' : ''}
      <div class="lbl">WHO ARE YOU? <small>one each</small></div><div class="mpchars">${charBtns}</div>
      ${peek && X.whoInfo ? `<div id="whoInfo" class="mpinfo">${X.whoInfo(peek)}</div>` : ''}
      ${host ? `<div class="lbl">MAP</div><div class="mpmaps">${maps}</div><div class="lbl">HOW BAD IS IT?</div><div class="mpdiffs">${diffs}</div><div class="lbl">HOW MANY PLAYERS?</div><div class="mpmax">${maxes}</div>`
        : `<div class="mppick"><span>MAP <b>${esc(mapName(S.map))}</b></span><span>DIFFICULTY <b>${esc(diffName(S.diff))}</b></span><span>PLAYERS <b>${S.max}</b></span></div><div class="sub mptext">The host picks the map and starts when everyone is ready.</div>`}
      ${optsHTML(host && !S.inGame)}
      ${err}`;
    b = `<button class="m" data-a="back">Leave</button>`
      + (S.l3d && !S.inGame ? `<button class="m mpwalk" data-a="walk">Walk around <small>Tab</small></button>` : '')   // [mplobby]
      + (S.inGame ? '' : `<button class="m ${m.ready ? 'on' : ''}" data-a="ready">${m.ready ? '✓ Ready' : 'Ready?'}</button>`)
      + (host ? `<button class="m go" data-a="start" ${allReady || S.inGame ? '' : 'disabled'}>${S.inGame ? 'Back to the game' : allReady ? 'Start' : 'Waiting…'}</button>` : '')
      + (S.inGame ? `<button class="m" data-a="close">Close</button>` : '');
  }
  main.innerHTML = h; btns.innerHTML = b;
  side.style.display = S.view === 'room' ? '' : 'none';
  { const tOn = !!optOf('text'), vOn = !!optOf('voice');   // [mplobby] the host can switch text / voice chat off
    if (chatIn) { chatIn.disabled = !tOn; chatIn.placeholder = tOn ? 'Say something…' : 'Text chat is off (host)'; }
    if (micBtn) { micBtn.disabled = !vOn; micBtn.style.opacity = vOn ? '' : '.45'; } }
  micUI(); pill();
}
// [mplobby] the game rules: buttons for the host, a read-only list for everyone else
function optsHTML(edit) {
  const o = opts();
  const rows = OPT_UI.map(([k, label, list]) => {
    const dis = k === 'ff' && o.pvp;   // PvP: friendly fire is always on
    if (!edit) { const cur = list.find(x => x[0] === (dis ? 1 : o[k])) || list[0]; return `<span class="mpro ${k === 'mode' ? 'mpromode' : ''}"><i>${label}</i><b>${k === 'mode' ? MI(cur[0]) : ''}${esc(cur[1])}</b></span>`; }
    if (k === 'mode') return `<div class="mpopt mpmodes"><i>${label}</i><div>${list.map(([v, t]) => `<button class="mpob mpmode ${o[k] === v ? 'on' : ''}" data-a="opt" data-k="${k}" data-v="${esc(String(v))}">${MI(v)}<span>${esc(t)}</span></button>`).join('')}</div></div>`;   /* [content] design pass: the modes as tiles with an icon */
    return `<div class="mpopt"><i>${label}</i><div>${list.map(([v, t]) => `<button class="mpob ${(dis ? v === 1 : o[k] === v) ? 'on' : ''}" data-a="opt" data-k="${k}" data-v="${esc(String(v))}" ${dis ? 'disabled' : ''}>${esc(t)}</button>`).join('')}</div></div>`;
  }).join('');
  return `<div class="lbl">GAME RULES ${edit ? '<small>everyone sees these</small>' : '<small>the host picks</small>'}</div><div class="${edit ? 'mpopts' : 'mpros'}">${rows}</div>`;
}
function lobbyChat(m) {
  if (!m || !m.text) return;
  if (m.from && !optOf('text')) return;   // [mplobby] text chat off
  lobbyLines.push(m); if (lobbyLines.length > 60) lobbyLines.shift();
  if (!chatLog) return;
  const d = document.createElement('div'); d.className = 'ln' + (m.from ? '' : ' sys');
  if (m.from) { const n = document.createElement('b'); n.textContent = (m.name || 'Player') + ': '; d.appendChild(n); }
  d.appendChild(document.createTextNode(m.text)); chatLog.appendChild(d);
  while (chatLog.children.length > 60) chatLog.firstChild.remove();
  chatLog.scrollTop = chatLog.scrollHeight;
}
function micUI() {
  if (!micBtn) return;
  const v = X.voice, on = v && v.on(), muted = v && v.muted(), off = !optOf('voice');   // [wave3] the host switched voice chat off
  micBtn.classList.toggle('on', !!on && !muted && !off); micBtn.disabled = off; micBtn.style.opacity = off ? '.45' : '';
  micBtn.querySelector('span').textContent = off ? 'Voice chat is off' : !on ? 'Turn on mic' : muted ? 'Mic off' : 'Mic on';   // [fix100]
}
let talkT = 0;
function lobbyTick(dt) {   // who's talking (a green dot by their name)
  if (!lobbyOpen() || S.view !== 'room' || (talkT -= dt) > 0) return; talkT = 0.15;
  for (const row of main.querySelectorAll('.mpplayer[data-id]')) { const id = +row.dataset.id; row.classList.toggle('talk', !!(X.speaking && X.speaking(id === localId ? 'me' : id))); }
  micUI();
}
function dom() {
  root = document.getElementById('mp');
  if (!root) { root = document.createElement('div'); root.className = 'screen'; root.id = 'mp'; root.innerHTML = '<div class="center-panel"><div id="mpBody"></div><div class="btns sticky" id="mpBtns"></div></div>'; document.body.appendChild(root); }
  const body = root.querySelector('#mpBody'); btns = root.querySelector('#mpBtns');
  body.innerHTML = `<div id="mpMain"></div><aside id="mpSide"><div class="lbl">ROOM CHAT</div><div class="mpchatlog"></div>
    <div class="mpsay"><input id="mpSay" maxlength="200" autocomplete="off" spellcheck="false" placeholder="Say something…" data-enter="say"><button class="m" data-a="say">Send</button></div>
    <button class="m mpmic" data-a="mic"><i></i><span>Turn on mic</span></button><div class="mpnote">Hold <b>B</b> to talk in the game (tap the mic button on a phone or iPad).</div></aside>`;
  main = body.querySelector('#mpMain'); side = body.querySelector('#mpSide'); chatLog = side.querySelector('.mpchatlog'); chatIn = side.querySelector('#mpSay'); micBtn = side.querySelector('.mpmic');
  for (const m of lobbyLines) lobbyChat(m);
  on('chat', m => lobbyChat(m));
  root.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) { e.stopPropagation(); act(b.dataset.a, b); } });
  root.addEventListener('mouseover', e => { const b = e.target.closest('[data-a=char]'); if (b && S.peek !== b.dataset.c && !matchMedia('(pointer:coarse)').matches) { S.peek = b.dataset.c; const c = charList().find(c => c.name === S.peek), box = root.querySelector('#whoInfo'); if (c && box && X.whoInfo) box.innerHTML = X.whoInfo(c); else render(); } });
  root.addEventListener('input', e => {
    if (e.target.dataset.in === 'name') { S.name = e.target.value.slice(0, NAME_MAX); store.set('za_name', S.name); clearTimeout(dom.t); dom.t = setTimeout(() => S.connected && send({ t: 'hello', name: myName() }), 500); }
    if (e.target.id === 'mpCode') e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
  });
  // typing in the lobby must not move you / open the bag (main.js listens on window)
  for (const ty of ['keydown', 'keyup', 'keypress']) root.addEventListener(ty, e => {
    e.stopPropagation();
    if (ty !== 'keydown') return;
    if (e.key === 'Enter' && e.target.dataset && e.target.dataset.enter) { e.preventDefault(); act(e.target.dataset.enter); }
    if (S.l3d && S.view === 'room' && (e.key === 'Escape' || (e.key === 'Tab' && !(e.target && e.target.tagName === 'INPUT')))) { e.preventDefault(); showPanel(false); return; }   // [mplobby] back to the 3D lobby (not out of the room)
    if (e.key === 'Escape') act(S.view === 'home' || (S.view === 'room' && S.inGame) ? 'close' : 'back');
  });
  netTags = document.createElement('div'); netTags.id = 'netTags'; document.body.appendChild(netTags);
  toastBox = document.createElement('div'); toastBox.id = 'netToast'; document.body.appendChild(toastBox);
  pillEl = document.createElement('div'); pillEl.id = 'netPill'; document.body.appendChild(pillEl);
  setInterval(pillPlace, 500);   // [wave3]
}
/* [wave3] the ROOM pill goes just under whatever sits top-centre (the clock, compass, zombie counter, boss bar):
   on an iPad the counter (placed under the compass) sat right on the fixed 92 px pill */
let topHud = [];   // [wave3] (rects of the top-centre HUD, for the name tags)
function pillPlace() {
  if (!document.body.classList.contains('playing')) { topHud = []; return; }
  if (PL.size > 1) topHud = ['clock', 'compass', 'zCount', 'bossBar', 'netPill'].map(k => { const e = document.getElementById(k); if (!e) return null; const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return null; const cs = getComputedStyle(e); return cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05 ? null : r; }).filter(Boolean);
  if (!pillEl || !pillEl.classList.contains('show')) return;
  const me = pillEl.getBoundingClientRect(); if (me.width < 2) return;
  let low = 0;
  for (const k of ['clock', 'compass', 'zCount', 'bossBar']) {
    const e = document.getElementById(k); if (!e) continue; const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.top > innerHeight * 0.4) continue;
    const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) continue;
    if (r.right > me.left - 4 && r.left < me.right + 4) low = Math.max(low, r.bottom);
  }
  const zm = parseFloat(getComputedStyle(pillEl).zoom) || 1, top = Math.max(92, Math.ceil((low + 6) / zm));
  if (pillEl._top !== top) { pillEl._top = top; pillEl.style.top = top + 'px'; }
}
function pill() {
  if (!pillEl) return;
  pillEl.className = S.code && S.inGame ? 'show' : '';
  pillEl.innerHTML = `ROOM <b>${esc(S.code)}</b> · ${PL.size}/${S.max}${isHost() ? ' · HOST' : ''}`;
}
const toasts = [];
export function toast(text, kind = 'grey') {
  if (X && X.toast && S.inGame) { try { X.toast(text, kind); return; } catch { } }
  if (!toastBox) return;
  const e = document.createElement('div'); e.className = 'nt ' + kind; e.textContent = text; toastBox.appendChild(e);
  toasts.push({ e, t: 3.5 }); requestAnimationFrame(() => e.classList.add('on'));
}
function toastStep(dt) {
  for (let i = toasts.length - 1; i >= 0; i--) { const T = toasts[i]; T.t -= dt; if (T.t < 0.4) T.e.classList.remove('on'); if (T.t <= 0) { T.e.remove(); toasts.splice(i, 1); } }
  pill(); lobbyTick(dt);
}
function css() {
  const st = document.createElement('style'); st.id = 'netCss';
  st.textContent = `
  #mp { z-index: 20; }
  #mp .center-panel { width: min(640px, 96vw); }
  #mp.room .center-panel { width: min(1120px, 96vw); }
  #mpBody { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0 22px; }
  #mp.room #mpBody { grid-template-columns: minmax(0, 1fr) 280px; }
  #mpMain { min-width: 0; }
  #mpSide { min-width: 0; display: flex; flex-direction: column; gap: 8px; border-left: 1px solid rgba(255,255,255,.08); padding-left: 18px; }
  #mp .mptext { text-transform: none !important; letter-spacing: .03em !important; line-height: 1.5; }
  #mp .mprow { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; font: 11px 'Oswald', sans-serif; letter-spacing: .3em; color: var(--muted, #9b9486); padding: 10px 0 14px; }
  #mp input { background: rgba(0,0,0,.35); color: var(--bone, #ece6d8); border: 1px solid var(--edge2, rgba(255,255,255,.14)); border-radius: 2px; font: 17px 'Oswald', sans-serif; padding: 9px 12px; flex: 1 1 200px; min-width: 0; outline: none; letter-spacing: .03em; box-sizing: border-box; }
  #mp input:focus { border-color: var(--red, #c62a1e); }
  #mp .mpgrid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
  #mp .dbtn { --h1: #c9a24a; text-align: left; width: 100%; min-width: 0; }
  #mp .dbtn .top b { white-space: normal !important; overflow-wrap: anywhere; line-height: 1.05 !important; }
  #mp .dbtn small { min-height: 0 !important; overflow-wrap: anywhere; }
  #mp .dbtn.mpbig .top b { font-size: 30px !important; }
  #mp .dbtn.on { border-color: var(--h1) !important; background: linear-gradient(160deg, rgba(216,194,122,.16), rgba(216,194,122,.03)) !important; box-shadow: inset 0 0 0 1px var(--h1); }
  #mp .mpnote { margin-top: 12px; font: 300 12px/1.5 'Oswald', sans-serif; color: var(--dim, #8a8478); letter-spacing: .03em; }
  #mp .mperr { margin-top: 12px; padding: 9px 12px; border-left: 2px solid var(--red, #c62a1e); background: rgba(198,42,30,.14); font: 14px/1.4 'Oswald', sans-serif; color: #f0b4ac; }
  #mp .mpcode { display: block; width: 100%; text-align: center; font: 60px 'Bebas Neue', sans-serif !important; letter-spacing: .4em !important; padding: 10px 0 4px .4em !important; margin: 8px 0 4px; text-transform: uppercase; }
  #mp .mpwait { display: flex; align-items: center; gap: 12px; text-transform: none; letter-spacing: .05em; font-size: 15px; margin: 18px 0 6px; }
  #mp .mpwait i { width: 16px; height: 16px; border: 2px solid rgba(255,255,255,.2); border-top-color: var(--red, #c62a1e); border-radius: 50%; animation: mpspin .8s linear infinite; flex: none; }
  @keyframes mpspin { to { transform: rotate(360deg); } }
  #mp .mphead { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 8px 16px; margin-bottom: 10px; }
  #mp .mpcodebox { padding: 6px 14px; border: 1px dashed rgba(198,42,30,.65); display: flex; align-items: center; gap: 14px; cursor: pointer; }
  #mp .mpcodebox span { font: 11px 'Oswald', sans-serif; letter-spacing: .3em; color: var(--muted, #9b9486); }
  #mp .mpcodebox small { display: block; letter-spacing: .06em; font-size: 12px; color: var(--dim, #8a8478); margin-top: 2px; }
  #mp .mpcodebox b { font: 400 46px 'Bebas Neue', sans-serif; letter-spacing: .25em; color: var(--bone, #ece6d8); line-height: 1; }
  /* [content] invite link, public / private, the public room list, recent teammates */
  #mp .mpcodewrap { display: flex; flex-direction: column; align-items: stretch; gap: 6px; }
  #mp .mpinv { display: flex; gap: 6px; }
  #mp .mpinv .m { flex: 1; min-height: 40px; padding: 6px 12px; font-size: 13px; letter-spacing: .14em; display: inline-flex; align-items: center; justify-content: center; gap: 7px; white-space: nowrap; }
  #mp .mpinv .m svg { width: 17px; height: 17px; flex: none; }
  #mp .mpinvb { border-color: rgba(232,176,74,.7) !important; color: #e8b04a !important; }
  #mp .mppubt { flex: 0 0 auto !important; }
  #mp .mppubt.on { border-color: #6f9a5c !important; color: #bfe8b0 !important; background: rgba(111,154,92,.22) !important; }
  #mp .mppubt.ro { display: inline-flex; align-items: center; padding: 0 10px; font: 11px 'Oswald', sans-serif; letter-spacing: .25em; color: var(--muted, #9b9486); border: 1px solid rgba(255,255,255,.14); }
  #mp .mppubs { display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px; }
  #mp .mppub { display: flex; align-items: center; gap: 12px; width: 100%; text-align: left; padding: 9px 12px; min-height: 50px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.14); border-left: 3px solid #6f9a5c; color: var(--bone, #ece6d8); cursor: pointer; font-family: 'Oswald', sans-serif; touch-action: manipulation; }
  #mp .mppub:hover { background: rgba(111,154,92,.14); border-color: rgba(111,154,92,.6); }
  #mp .mppn { flex: 1; min-width: 0; } #mp .mppn b { display: block; font-size: 16px; font-weight: 500; letter-spacing: .04em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } #mp .mppn small { display: block; font-size: 12px; color: var(--dim, #8a8478); letter-spacing: .05em; }
  #mp .mppc { display: flex; align-items: center; gap: 7px; font: 600 14px 'Oswald', sans-serif; color: #bfe8b0; }
  #mp .mppc i { display: flex; gap: 3px; } #mp .mppc s { width: 7px; height: 14px; border-radius: 2px; background: rgba(255,255,255,.16); } #mp .mppc s.on { background: #9be07a; }
  #mp .mppub em { font: normal 13px 'Oswald', sans-serif; letter-spacing: .2em; color: #e8b04a; }
  #mp .mppubE { font: 300 13px/1.4 'Oswald', sans-serif; color: var(--dim, #8a8478); padding: 8px 2px; display: flex; align-items: center; gap: 9px; }
  #mp .mppubE i { width: 12px; height: 12px; border: 2px solid rgba(232,176,74,.3); border-top-color: #e8b04a; border-radius: 50%; animation: mpSpin 1s linear infinite; flex: none; }
  @keyframes mpSpin { to { transform: rotate(360deg); } }
  #mp .mpfr { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 6px; margin-bottom: 8px; }
  #mp .mpfri { display: flex; align-items: center; gap: 9px; padding: 6px 6px 6px 8px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.12); min-height: 48px; }
  #mp .mpfav { width: 30px; height: 30px; border-radius: 50%; flex: none; display: grid; place-items: center; font: 400 20px 'Bebas Neue', sans-serif; color: #1a1712; background: radial-gradient(circle at 35% 30%, #f3d08a, #c08a2e); box-shadow: inset 0 -2px 4px rgba(0,0,0,.3); }
  #mp .mpfn { flex: 1; min-width: 0; } #mp .mpfn b { display: block; font: 500 14px 'Oswald', sans-serif; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } #mp .mpfn small { display: block; font: 300 11px 'Oswald', sans-serif; color: var(--dim, #8a8478); }
  #mp .mpfb { flex: none; min-height: 36px; padding: 0 10px; background: rgba(232,176,74,.14); border: 1px solid rgba(232,176,74,.6); color: #e8b04a; font: 12px 'Oswald', sans-serif; letter-spacing: .14em; cursor: pointer; touch-action: manipulation; }
  #mp .mpfx { flex: none; width: 30px; min-height: 36px; background: none; border: 0; color: var(--dim, #8a8478); cursor: pointer; font-size: 13px; }
  @media (max-width: 520px), (max-height: 520px) { #mp .mpinv .m { min-height: 36px; font-size: 12px; letter-spacing: .08em; padding: 4px 8px; } #mp .mpfr { grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); } }
  #mp .mpplayers { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 6px; margin-bottom: 6px; }
  #mp .mpplayer { display: flex; align-items: center; gap: 10px; padding: 8px 10px; background: rgba(255,255,255,.035); border-left: 2px solid rgba(255,255,255,.1); min-width: 0; }
  #mp .mpplayer.me { border-left-color: var(--red, #c62a1e); }
  #mp .mpplayer.empty { opacity: .4; } #mp .mpplayer.empty b { font-weight: 300; font-style: italic; font-size: 14px; }
  #mp .mpwho { flex: 1; min-width: 0; }
  #mp .mpwho b { display: block; font: 500 16px/1.25 'Oswald', sans-serif; letter-spacing: .03em; overflow-wrap: break-word; word-break: normal; }
  #mp .mpwho b em { font: normal 9px 'Oswald', sans-serif; letter-spacing: .2em; color: #c9a24a; margin-left: 4px; vertical-align: middle; }
  #mp .mpwho small { display: block; font: 300 12px 'Oswald', sans-serif; color: var(--muted, #9b9486); overflow-wrap: anywhere; }
  #mp .mpst { flex: none; font: 9px 'Oswald', sans-serif; letter-spacing: .14em; color: var(--dim, #8a8478); width: 62px; }
  #mp .mpst.rdy { color: #7fbf6a; }
  #mp .mptalk { flex: none; width: 9px; height: 9px; border-radius: 50%; background: rgba(255,255,255,.12); }
  #mp .mpplayer.talk .mptalk { background: #6fe07a; box-shadow: 0 0 8px #6fe07a; }
  #mp .mpkick { flex: none; background: none; border: 0; color: var(--dim, #8a8478); cursor: pointer; font-size: 15px; padding: 4px 6px; } #mp .mpkick:hover { color: var(--red, #c62a1e); }
  #mp .lbl { font: 10px 'Oswald', sans-serif; letter-spacing: .35em; color: var(--muted, #9b9486); margin: 12px 0 6px; } #mp .lbl small { letter-spacing: .1em; color: var(--dim, #8a8478); margin-left: 6px; }
  #mp .mpchars { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 6px; }
  #mp .mpchar { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 6px 4px 7px; background: rgba(255,255,255,.035); border: 1px solid rgba(255,255,255,.1); border-radius: 2px; color: var(--bone, #ece6d8); cursor: pointer; min-width: 0; font: inherit; }
  #mp .mpchar img, #mp .mpchar i { width: 52px; height: 64px; object-fit: cover; border-radius: 2px; background: rgba(255,255,255,.05); display: block; }
  #mp .mpchar b { font: 400 20px/1 'Bebas Neue', sans-serif; letter-spacing: .08em; }
  #mp .mpchar small { font: 300 10.5px/1.25 'Oswald', sans-serif; color: var(--muted, #9b9486); text-align: center; overflow-wrap: break-word; max-width: 100%; }
  #mp .mpchar.on { border-color: #d8c27a; box-shadow: inset 0 0 0 1px #d8c27a; background: rgba(216,194,122,.1); }
  #mp .mpchar.taken { opacity: .4; }
  #mp .mpinfo { margin-top: 8px; }
  #mp .mpmaps { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px; }
  #mp .mpdiffs, #mp .mpmax { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 6px; }
  #mp .mpmaps .dbtn .top b, #mp .mpdiffs .dbtn .top b, #mp .mpmax .dbtn .top b { font-size: 20px !important; }
  #mp .mpmaps .dbtn, #mp .mpdiffs .dbtn, #mp .mpmax .dbtn { padding: 8px 10px !important; }
  #mp .mppick { display: flex; flex-wrap: wrap; gap: 8px 28px; font: 11px 'Oswald', sans-serif; letter-spacing: .3em; color: var(--muted, #9b9486); margin: 12px 0 4px; }
  #mp .mppick b { display: block; font: 400 28px 'Bebas Neue', sans-serif; letter-spacing: .06em; color: var(--bone, #ece6d8); }
  #mp .mpchatlog { flex: 1; min-height: 160px; max-height: 46vh; overflow-y: auto; padding: 8px 10px; background: rgba(0,0,0,.3); border: 1px solid rgba(255,255,255,.08); font: 14px/1.4 'Oswald', sans-serif; overflow-wrap: break-word; }
  #mp .mpchatlog .ln { padding: 2px 0; } #mp .mpchatlog .ln b { color: #e8b04a; font-weight: 500; } #mp .mpchatlog .ln.sys { color: var(--muted, #9b9486); font-style: italic; }
  #mp .mpsay { display: flex; gap: 6px; } #mp .mpsay input { font-size: 15px; padding: 7px 9px; flex: 1 1 auto; }
  #mp .mpsay button.m { width: auto !important; margin: 0 !important; padding: 7px 12px !important; letter-spacing: .15em !important; flex: none; }
  #mp .mpmic { display: flex !important; align-items: center; justify-content: center; gap: 10px; margin: 0 !important; letter-spacing: .15em !important; }
  #mp .mpmic i { width: 10px; height: 10px; border-radius: 50%; background: #6e685e; flex: none; }
  #mp .mpmic.on { border-color: #6f9a5c !important; } #mp .mpmic.on i { background: #6fe07a; box-shadow: 0 0 8px #6fe07a; }
  #mp .btns.sticky { flex-wrap: wrap; }
  #mp .btns.sticky button.m { min-width: 0; white-space: normal; letter-spacing: .14em !important; }
  #mp .btns.sticky button.m.on { border-color: #6f9a5c !important; color: #bfe8b0 !important; background: rgba(111,154,92,.18) !important; }
  #mp .btns.sticky button.m[disabled] { opacity: .5; cursor: default; }
  @media (max-width: 1000px) { #mp.room #mpBody { grid-template-columns: minmax(0, 1fr) 230px; gap: 0 14px; } #mpSide { padding-left: 12px; } }
  @media (max-height: 560px) { #mp .mpplayer.empty { display: none; } #mp .mpchars { grid-template-columns: repeat(auto-fill, minmax(78px, 1fr)); } #mp .mpchar img, #mp .mpchar i { width: 34px; height: 42px; } #mp .mpchar small { display: none; } #mp .mpchatlog { min-height: 70px; max-height: 34vh; } #mp .mphead h2 { font-size: 30px !important; } #mp .mpinfo { display: none; } #mpSide .mpnote { display: none; } }
  @media (max-width: 640px) { #mp.room #mpBody { grid-template-columns: minmax(0, 1fr); } #mpSide { border-left: 0; padding-left: 0; border-top: 1px solid rgba(255,255,255,.08); padding-top: 8px; margin-top: 12px; } #mp .mpchatlog { min-height: 110px; max-height: 30vh; } }
  @media (max-width: 520px), (max-height: 520px) { #mp .mpcodebox b { font-size: 36px; } #mp .mpcode { font-size: 44px !important; } #mp .mpplayers { grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); } #mp .dbtn.mpbig .top b { font-size: 24px !important; } }
  #mp .mpopts { display: grid; gap: 5px; }   /* [mplobby] the game rules */
  #mp .mpopt { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
  #mp .mpopt > i, #mp .mpro i { font: normal 10px 'Oswald', sans-serif; letter-spacing: .22em; color: var(--muted, #9b9486); width: 128px; flex: none; }
  #mp .mpopt > div { display: flex; flex-wrap: wrap; gap: 4px; flex: 1; min-width: 0; }
  #mp .mpob { background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.12); color: var(--bone, #ece6d8); font: 13px 'Oswald', sans-serif; letter-spacing: .05em; padding: 6px 10px; min-height: 32px; border-radius: 2px; cursor: pointer; touch-action: manipulation; }
  #mp .mpob.on { border-color: #d8c27a; background: rgba(216,194,122,.16); box-shadow: inset 0 0 0 1px #d8c27a; }
  #mp .mpob[disabled] { opacity: .45; cursor: default; }
  #mp .mpros { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 4px 12px; }
  #mp .mpro { display: block; padding: 3px 0; } #mp .mpro i { display: block; width: auto; } #mp .mpro b { font: 400 19px 'Bebas Neue', sans-serif; letter-spacing: .06em; color: var(--bone, #ece6d8); }
  #mp.l3d { background: none; } #mp.l3d .center-panel { background: rgba(12,12,11,.84); }   /* [mplobby] the 3D lobby shows round the panel */
  #mp .mpwalk small { font-size: 10px; opacity: .6; margin-left: 4px; letter-spacing: .1em; }
  @media (max-width: 640px) { #mp .mpopt > i { width: 100%; } }
  #netTags .ntag.foe b { color: #ff7a5c; }
  #netTags { position: fixed; inset: 0; pointer-events: none; z-index: 8; overflow: hidden; }
  #netTags .ntag { position: absolute; left: 0; top: 0; transform-origin: 50% 100%; text-align: center; width: max-content; max-width: 210px; will-change: transform; }
  #netTags .ntag b { display: inline-flex; align-items: center; justify-content: center; gap: 4px; line-height: 1; overflow-wrap: break-word; font: 400 22px 'Bebas Neue', 'Oswald', sans-serif; letter-spacing: .1em; color: #ece6d8; text-shadow: 0 0 4px #000, 0 1px 2px #000; }
  #netTags .ntag b svg { width: 16px; height: 16px; display: none; color: #7fe08a; filter: drop-shadow(0 0 2px #000); }
  #netTags .ntag.talk b svg { display: inline-block; }
  #netTags .ntag b { max-width: min(210px, 60vw); flex-wrap: wrap; } #netTags .ntag b span { min-width: 0; overflow-wrap: anywhere; white-space: normal; }   /* [fix100] wrap, never cut */
  #netTags .ntag.long b { font-size: 16px; letter-spacing: .06em; }   /* long names (up to 30): smaller, never cut */
  #netTags .ntag i { position: relative; display: block; width: 64px; height: 6px; margin: 3px auto 0; background: rgba(8,8,7,.72); border: 1px solid rgba(0,0,0,.85); box-shadow: 0 0 0 1px rgba(255,255,255,.12), 0 1px 3px rgba(0,0,0,.6); border-radius: 1px; overflow: hidden; }
  #netTags .ntag i::after { content: ''; position: absolute; inset: 0; background: repeating-linear-gradient(90deg, transparent 0 calc(25% - 1px), rgba(0,0,0,.7) calc(25% - 1px) 25%); pointer-events: none; }   /* [content] design pass: four segments */
  #netTags .ntag s { display: block; height: 100%; background: linear-gradient(180deg, #a6e67c, #5fae3c); text-decoration: none; transition: width .25s, background .3s; box-shadow: inset 0 1px 0 rgba(255,255,255,.35); }
  #netTags .ntag.hpMid s { background: linear-gradient(180deg, #ffd46a, #d8922a); } #netTags .ntag.hpLow s { background: linear-gradient(180deg, #ff7a5c, #c62a1e); }
  #netTags .ntag b em.plv { --lc: #c9bfa8; display: inline-flex; align-items: center; height: 17px; font: 600 10.5px/1 'Oswald', sans-serif; font-style: normal; letter-spacing: .04em; color: #15120c; background: linear-gradient(180deg, color-mix(in srgb, var(--lc) 100%, #fff 25%), var(--lc)); padding: 1px 5px 0; border-radius: 2px; margin-right: 4px; text-shadow: none; box-shadow: 0 0 0 1px rgba(0,0,0,.75), 0 1px 3px rgba(0,0,0,.5); }   /* [content] the level chip (progress.js puts it in) */
  #netTags .ntag.down b { color: #ff6a4a; } #netTags .ntag.down i { display: none; }
  #netTags .ntag u { display: none; text-decoration: none; margin-top: 3px; font: 600 10.5px/1 'Oswald', sans-serif; letter-spacing: .18em; color: #fff; background: rgba(160,24,14,.85); padding: 3px 7px 2px; border-radius: 2px; box-shadow: 0 1px 4px rgba(0,0,0,.6); animation: ntDown 1.2s ease-in-out infinite; } #netTags .ntag.down u { display: table; margin: 3px auto 0; }
  @keyframes ntDown { 50% { background: rgba(110,16,10,.85); } }
  #netToast { position: fixed; top: 74px; left: 50%; transform: translateX(-50%); z-index: 61; display: flex; flex-direction: column; align-items: center; gap: 6px; pointer-events: none; }
  #netToast .nt { max-width: min(560px, 92vw); text-align: center; overflow-wrap: break-word; padding: 7px 16px; background: rgba(14,13,12,.86); border-left: 2px solid #6e685e; color: #ece6d8; font: 13px 'Oswald', sans-serif; letter-spacing: .08em; opacity: 0; transform: translateY(-6px); transition: all .3s; }
  #netToast .nt.on { opacity: 1; transform: none; } #netToast .nt.good { border-left-color: #6f9a5c; } #netToast .nt.bad { border-left-color: #c62a1e; }
  #netPill { position: fixed; top: 92px; left: 50%; transform: translateX(-50%); z-index: 9; display: none; padding: 3px 12px; background: rgba(14,13,12,.6); border: 1px solid rgba(255,255,255,.08); font: 11px 'Oswald', sans-serif; letter-spacing: .25em; color: #9b9486; pointer-events: none; }
  body.playing #netPill.show { display: block; } body.bigOn #netPill { display: none !important; }   /* [fix100] not over the big title */
  #netPill b { color: #ece6d8; font-weight: 500; }
  #mpInv { position: fixed; inset: 0; z-index: 62; display: none; align-items: center; justify-content: center; background: radial-gradient(ellipse at center, rgba(0,0,0,.5), rgba(0,0,0,.82)); padding: max(12px, env(safe-area-inset-top)) max(14px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(14px, env(safe-area-inset-left)); box-sizing: border-box; font-family: 'Oswald', sans-serif; color: #ece6d8; }
  #mpInv.show { display: flex; animation: mmFadeI .25s ease-out; } @keyframes mmFadeI { from { opacity: 0; } }
  #mpInv .ivBox { width: min(460px, 100%); max-height: 100%; overflow-y: auto; box-sizing: border-box; background: var(--grain, none), linear-gradient(180deg, rgba(26,23,20,.98), rgba(12,11,10,.98)); border: 1px solid rgba(111,154,92,.35); border-top: 3px solid #6f9a5c; border-radius: 3px; padding: 14px 18px 16px; box-shadow: 0 24px 60px rgba(0,0,0,.7); animation: ivRise .35s cubic-bezier(.2,.8,.2,1); }
  @keyframes ivRise { from { transform: translateY(12px); } }
  #mpInv .ivHd { display: flex; align-items: center; gap: 12px; } #mpInv .ivHd > svg { width: 30px; height: 30px; color: #8fd66e; } #mpInv .ivHd div { flex: 1; }
  #mpInv .ivHd small { display: block; font: 500 10px 'Oswald', sans-serif; letter-spacing: .32em; color: #8fd66e; } #mpInv .ivHd b { display: block; font: 400 26px/1.05 'Bebas Neue', sans-serif; letter-spacing: .1em; }
  #mpInv .ivX { width: 40px; height: 40px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.16); color: #bdb5a5; border-radius: 2px; cursor: pointer; font-size: 15px; touch-action: manipulation; }
  #mpInv .ivCode { display: flex; justify-content: center; gap: 8px; margin: 14px 0 10px; cursor: pointer; }
  #mpInv .ivCode span { width: 54px; height: 66px; display: grid; place-items: center; font: 400 52px/1 'Bebas Neue', sans-serif; color: #f2ecdf; background: linear-gradient(180deg, rgba(255,255,255,.07), rgba(255,255,255,.02)); border: 1px solid rgba(255,255,255,.14); border-bottom: 3px solid #e8b04a; border-radius: 3px; box-shadow: 0 6px 16px rgba(0,0,0,.4); padding-top: 4px; box-sizing: border-box; }
  #mpInv .ivUrl { display: flex; align-items: center; gap: 8px; padding: 8px 10px; background: rgba(0,0,0,.4); border: 1px solid rgba(255,255,255,.08); border-radius: 2px; font: 300 12.5px 'Oswald', sans-serif; color: #bdb5a5; letter-spacing: .02em; } #mpInv .ivUrl svg { width: 15px; height: 15px; color: #8d877b; } #mpInv .ivUrl span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #mpInv .ivBtns { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  #mpInv .ivB { flex: 1 1 140px; min-height: 46px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.18); color: #ece6d8; font: 500 13px 'Oswald', sans-serif; letter-spacing: .16em; border-radius: 2px; cursor: pointer; touch-action: manipulation; transition: background .15s, border-color .15s; }
  #mpInv .ivB svg { width: 17px; height: 17px; } #mpInv .ivB:hover { border-color: rgba(216,194,122,.6); }
  #mpInv .ivB.go { background: linear-gradient(180deg, #5f8f4a, #3c6230); border-color: #8fd66e; color: #fff; } #mpInv .ivB.done { background: rgba(111,154,92,.35); border-color: #8fd66e; color: #d8f2cc; }
  #mpInv p { margin: 12px 0 0; font: 300 12.5px/1.5 'Oswald', sans-serif; color: #9b9486; } #mpInv p b { font-weight: 500; color: #d6cfbe; }
  @media (max-height: 460px) { #mpInv .ivCode { margin: 8px 0 6px; } #mpInv .ivCode span { width: 42px; height: 50px; font-size: 40px; } #mpInv .ivBox { padding: 10px 14px 12px; } #mpInv p { display: none; } #mpInv .ivB { min-height: 40px; } }
  /* ============ [content] design pass: the room panel in the INTERFACE v3 look ============ */
  #mp svg { flex: none; }
  #mp .dbtn.mpbig { position: relative; display: flex; flex-direction: column; justify-content: flex-start; padding-right: 64px !important; min-height: 104px; }
  #mp .dbtn.mpbig .mpbi { position: absolute; right: 16px; top: 16px; width: 34px; height: 34px; color: var(--h1); opacity: .9; } #mp .dbtn.mpbig .mpbi svg { width: 100%; height: 100%; }
  #mp .dbtn.mpbig:hover .mpbi { opacity: 1; filter: drop-shadow(0 0 6px rgba(216,194,122,.45)); }
  #mp .mppub { border-radius: 2px; transition: background .15s, border-color .15s; } #mp .mppub em { padding: 6px 12px; border: 1px solid rgba(232,176,74,.55); border-radius: 2px; background: rgba(232,176,74,.08); }
  #mp .mppub:hover em { background: rgba(232,176,74,.22); }
  #mp .mpfri { border-radius: 2px; } #mp .mpfb { border-radius: 2px; }
  #mp .mpcode { background: rgba(0,0,0,.45) !important; border: 1px solid rgba(232,176,74,.35) !important; box-shadow: inset 0 2px 10px rgba(0,0,0,.6); caret-color: #e8b04a; color: #f2ecdf !important; }
  #mp .mpcode:focus { border-color: #e8b04a !important; box-shadow: inset 0 2px 10px rgba(0,0,0,.6), 0 0 0 3px rgba(232,176,74,.18); }
  #mp .mpcode::placeholder { color: rgba(236,230,216,.16); }
  /* the head: title on the left, code + invite on the right — never squeezed */
  #mp .mphead { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-end; gap: 10px 18px; }
  #mp .mphead > div:first-child { flex: 0 0 auto; } #mp .mphead .eyebrow { white-space: nowrap; }
  #mp .mpcodewrap { flex: 1 1 300px; max-width: 380px; }
  #mp .mpcodebox { justify-content: space-between; background: linear-gradient(180deg, rgba(198,42,30,.08), rgba(198,42,30,.02)); border-radius: 2px; transition: background .15s; }
  #mp .mpcodebox:hover { background: rgba(198,42,30,.14); }
  #mp .mpinv { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; }
  #mp .mpinv .m, #mp .mpinv .mppubt { width: auto !important; min-width: 0 !important; margin: 0 !important; display: inline-flex !important; align-items: center; justify-content: center; gap: 7px; white-space: nowrap; }
  #mp .mppubt { padding: 0 12px !important; min-height: 40px; font-size: 12px !important; letter-spacing: .16em !important; }
  #mp .mppubt svg, #mp .mppubt.ro svg { width: 15px; height: 15px; }
  #mp .mppubt.ro { gap: 6px; border-radius: 2px; }
  @media (max-width: 640px) { #mp .mpcodewrap { max-width: none; } }
  /* players: face, name, char, a ready chip on the right */
  #mp .mpplayer { gap: 11px; padding: 7px 10px 7px 8px; border-left-width: 3px; border-radius: 0 2px 2px 0; background: linear-gradient(90deg, rgba(255,255,255,.05), rgba(255,255,255,.02)); min-height: 52px; box-sizing: border-box; }
  #mp .mpplayer.rdy { border-left-color: #6f9a5c; } #mp .mpplayer.me { border-left-color: var(--red, #c62a1e); }
  #mp .mpav { position: relative; flex: none; width: 36px; height: 38px; border-radius: 2px; background: rgba(255,255,255,.06); display: grid; place-items: center; overflow: visible; box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); }
  #mp .mpav img { width: 100%; height: 100%; object-fit: cover; object-position: 50% 18%; border-radius: 2px; display: block; }
  #mp .mpav i { font: 400 22px 'Bebas Neue', sans-serif; font-style: normal; color: #d8cfbd; }
  #mp .mpav svg { width: 18px; height: 18px; color: var(--dim, #6e685e); }
  #mp .mpav .mptalk { position: absolute; right: -3px; bottom: -3px; width: 10px; height: 10px; border: 2px solid #171513; }
  #mp .mpwho b em.you { color: #ff8a70; }
  #mp .mpwho b { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 6px; } #mp .mpwho b em { margin-left: 0; white-space: nowrap; }
  @media (max-height: 560px) { #mp .mpst { padding: 3px 6px 2px; letter-spacing: .1em; font-size: 9px; } #mp .mpst:not(.rdy) { font-size: 0; padding: 0; width: 18px; height: 18px; border-radius: 50%; } #mp .mpst:not(.rdy)::before { content: ''; display: block; width: 6px; height: 6px; margin: 5px auto; border-radius: 50%; background: rgba(255,255,255,.25); } }
  #mp .mpst { width: auto; display: inline-flex; align-items: center; gap: 4px; padding: 4px 8px 3px; border: 1px solid rgba(255,255,255,.12); border-radius: 2px; font: 500 9.5px/1 'Oswald', sans-serif; letter-spacing: .16em; white-space: nowrap; }
  #mp .mpst.rdy { color: #bfe8b0; border-color: rgba(111,154,92,.7); background: rgba(111,154,92,.2); } #mp .mpst svg { width: 11px; height: 11px; stroke-width: 2.8; }
  #mp .mpplayer.empty { opacity: .55; background: none; border: 1px dashed rgba(255,255,255,.14); border-left: 3px dashed rgba(255,255,255,.14); }
  #mp .mpplayer.empty .mpav { background: none; box-shadow: inset 0 0 0 1px dashed rgba(255,255,255,.1); }
  #mp .mpplayer.empty b { font: 300 italic 14px 'Oswald', sans-serif !important; color: var(--muted, #9b9486); } #mp .mpplayer.empty small { font-size: 11px; color: var(--dim, #6e685e); }
  #mp .mpchar { transition: border-color .15s, background .15s, transform .12s; } #mp .mpchar:not(.taken):hover { border-color: rgba(216,194,122,.55); transform: translateY(-1px); }
  #mp .mpchar img { box-shadow: 0 2px 6px rgba(0,0,0,.45); }
  /* maps: each its own colour, with its one-line blurb */
  #mp .mpmaps .dbtn { display: flex; flex-direction: column; justify-content: flex-start; gap: 2px; border-left: 3px solid var(--h1) !important; background: linear-gradient(135deg, color-mix(in srgb, var(--h1) 14%, transparent), rgba(255,255,255,.015) 70%) !important; }
  #mp .mpmaps .dbtn small { font: 300 11px/1.3 'Oswald', sans-serif !important; color: var(--muted, #9b9486); letter-spacing: .02em !important; text-transform: none; white-space: normal; }
  #mp .mpmaps .dbtn.on { background: linear-gradient(135deg, color-mix(in srgb, var(--h1) 30%, transparent), color-mix(in srgb, var(--h1) 6%, transparent)) !important; box-shadow: inset 0 0 0 1px var(--h1); }
  #mp .mpmaps .dbtn.on .top b { color: #fff !important; }
  /* the game rules: grouped rows, chunkier buttons */
  #mp .mpopts { gap: 0; border: 1px solid rgba(255,255,255,.07); border-radius: 2px; background: rgba(0,0,0,.18); }
  #mp .mpopt { padding: 7px 10px; border-bottom: 1px solid rgba(255,255,255,.05); } #mp .mpopt:last-child { border-bottom: 0; } #mp .mpopt:nth-child(even) { background: rgba(255,255,255,.018); }
  #mp .mpob { min-height: 34px; padding: 6px 12px; transition: border-color .12s, background .12s; } #mp .mpob:not([disabled]):hover { border-color: rgba(216,194,122,.6); }
  #mp .mpob.on { color: #fff; }
  #mp .mpopt.mpmodes > div { display: grid; grid-template-columns: repeat(auto-fill, minmax(124px, 1fr)); gap: 5px; }
  #mp .mpob.mpmode { display: flex; align-items: center; gap: 8px; text-align: left; min-height: 42px; padding: 6px 9px; line-height: 1.1; }
  #mp .mpob.mpmode svg { width: 20px; height: 20px; color: #c9a24a; } #mp .mpob.mpmode.on svg { color: #f0c860; filter: drop-shadow(0 0 4px rgba(240,200,96,.5)); }
  #mp .mpob.mpmode[data-v=nightmare] svg { color: #e0503e; } #mp .mpob.mpmode[data-v=infect] svg { color: #8fe36a; }
  #mp .mpro b { display: inline-flex; align-items: center; gap: 6px; } #mp .mpro b svg { width: 17px; height: 17px; color: #e8b04a; }
  #mp .mpromode { grid-column: 1 / -1; }
  /* chat side */
  #mp .mpchatlog { border-radius: 2px; box-shadow: inset 0 2px 12px rgba(0,0,0,.5); }
  #mp .mpchatlog:empty { display: flex; align-items: center; justify-content: center; }
  #mp .mpchatlog:empty::before { content: 'No messages yet — say hi!'; font: 300 italic 13px 'Oswald', sans-serif; color: var(--dim, #6e685e); letter-spacing: .04em; }
  #mp .mpchatlog .ln b { font-weight: 600; }
  #mp .mpmic { min-height: 44px; } #mp .mpmic.on { background: rgba(111,154,92,.18) !important; color: #d8f2cc !important; }
  /* [content] round 3 (review): the cast as a big horizontal strip, the rules in two columns on a wide screen, the chat box only as tall as it needs */
  #mp .mpchars { display: flex; grid-template-columns: none; overflow-x: auto; overflow-y: hidden; gap: 8px; padding-bottom: 6px; scroll-snap-type: x proximity; -webkit-overflow-scrolling: touch; scrollbar-width: thin; }
  #mp .mpchar { flex: 0 0 112px; scroll-snap-align: start; padding: 8px 6px 9px; }
  #mp .mpchar img, #mp .mpchar i { width: 84px; height: 100px; object-position: 50% 15%; }
  #mp .mpchar b { font-size: 22px; } #mp .mpchar small { font-size: 11px; }
  #mp .mpopt > i, #mp .mpro i { font-size: 11.5px; letter-spacing: .16em; color: #b8b0a0; }
  @media (min-width: 1100px) { #mp .mpopts { grid-template-columns: 1fr 1fr; } #mp .mpopt { border-right: 1px solid rgba(255,255,255,.04); } #mp .mpopt.mpmodes { grid-column: 1 / -1; } #mp .mpopt > i { width: 112px; } }
  #mp .mpchatlog:empty { flex: 0 0 auto; min-height: 84px; }
  @media (max-height: 560px) { #mp .mpchar { flex-basis: 84px; } #mp .mpchar img, #mp .mpchar i { width: 58px; height: 70px; } }
  @media (max-height: 560px) { #mp .mpplayer { min-height: 44px; padding: 5px 8px 5px 6px; } #mp .mpav { width: 30px; height: 32px; } #mp .mpmaps .dbtn small { display: none; } #mp .dbtn.mpbig { min-height: 0; } #mp .dbtn.mpbig .mpbi { width: 26px; height: 26px; top: 12px; } }
  `;
  document.head.appendChild(st);
}

// ---------------------------------------------------------------- test hooks
export const _dbg = { S, PL, ZM, clocks, sample, viewT, get ws() { return ws; }, DIR, frRemember: l => { frRemember(l); render(); }, render: () => render() };   /* [content] (tests: the public list + recent teammates) */
