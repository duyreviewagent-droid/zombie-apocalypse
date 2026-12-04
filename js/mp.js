// mp.js — multiplayer glue: ties net.js (rooms + game sync over p2p.js), chat.js and voice.js into the game.
// main.js calls MP.init(ctx) once, then the small MP.* hooks marked "// MP:" in main.js. Every hook does nothing
// unless you're in an online game, so single player is unchanged.
//
// How a game goes: title → MULTIPLAYER → name → Create room (code ABCDE) or Join by code → the host picks map +
// difficulty → Start. Everyone loads the host's map (a page reload when it's a different map: the room code, your
// name and the game settings ride along in sessionStorage and you rejoin by yourself) and wakes up at the same spot
// as the dead come out. The host's game runs the dead and the clock; everyone else sees them as puppets and sends the
// host their hits. Down? A friend still standing gets you back up after a few seconds. Anyone who gets on the
// helicopter (or out any other way) is saved; when the host is done, the game passes to someone still playing.
import * as THREE from 'three';
import * as NET from './net.js';
import * as CHAT from './chat.js';
import * as VOICE from './voice.js';
import { Z, sleep, BOSSH } from './zombies.js';
import { WEAPONS } from './weapons.js';
import { C } from './state.js';
import * as MPL from './mplobby.js';   // [mplobby] the 3D pre-game lobby
import * as REV from './revive.js';    // [revive] down, not dead: friends / townspeople get you up (single player too)
import { ITEMS } from './loot.js';     // [content] give / trade
import { icon, ITEM_ICON } from './icons.js';   // [content]
import * as LANTERN from './lantern.js';   // [content] (giving away the lantern you carry puts its light out)

const SESS = 'za_mp_sess';
const BODIES = ['human', 'butler', 'coach', 'michelle'];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
let X = null, chatBtn = null, downT = -1;

export const on = () => NET.isOnline() && NET.inGame();         // in an online game right now
export const isClient = () => on() && NET.isClient();           // ...and somebody else's game runs the world
export const isHost = () => on() && NET.isHost();
export const NETMOD = NET;
export const hooks = {};   // [mpboss] bosses.js: hooks.quake(e) on a client
const opt = k => NET.optOf(k);   // [mplobby] the host's game rules (net.js)
const inLobby = () => MPL.active();

export function init(ctx) {
  X = ctx;
  NET.init(Object.assign(ctx, {
    speaking: id => VOICE.speaking(id), speakerIcon: VOICE.speakerIcon,
    // the lobby's mic button: ask first; then it's an open mic while you're in the lobby (mute with the same button)
    voice: { toggle: () => { if (!VOICE.micOn()) VOICE.askThenEnable(() => { VOICE.setMode('open'); VOICE.setMuted(false); }); else { VOICE.setMode('open'); VOICE.toggleMute(); } }, on: () => VOICE.micOn(), muted: () => VOICE.isMuted() },
    onStart: s => onStart(s),
    onEvent: e => onEvent(e),
    onHurt: (amt, pos, info) => X.hurtMe(amt, pos, info),
    onHostChange: (me, o) => { if (o && o.solo) { CHAT.system('You are playing alone now.'); } },
    onPlayerJoin: p => { CHAT.system(`${p.name} joined`); },
    onPlayerLeave: p => { CHAT.dropPlayer(p.id); CHAT.system(`${p.name} ${p.why === 'kicked' ? 'was removed' : p.why === 'lost' ? 'lost connection' : 'left'}`); },
    onLeft: (why, wasInGame) => { offline(); if (wasInGame && X.G.state !== 'title') X.toTitle(); if (why === 'kicked') NET.openLobby(); },
    onJoined: m => { VOICE.setPeers(m.players.map(p => p.id)); CHAT.system(`In room ${m.code} — Enter to chat${X.touch ? '' : ', hold B to talk'}`); },
  }));
  NET.on('chat', m => { if (opt('text')) CHAT.receive(m); });   // [mplobby] the host can switch text chat off
  NET.on('rtc', m => { if (opt('voice')) VOICE.receive(m.from, m.d); });   // ...and voice
  NET.on('peer+', m => { if (!m.rename) VOICE.peerJoined(m.id); });
  NET.on('peer-', m => VOICE.peerLeft(m.id));
  NET.on('host', m => CHAT.system(m.id === NET.localId ? 'You are the host now' : `${m.name} is the host now`));
  const proj = V();
  CHAT.initChat({
    send: text => NET.send({ t: 'chat', text }),
    myId: () => NET.localId,
    canOpen: () => NET.isOnline() && !!opt('text') && (['play', 'dead', 'bag', 'result'].includes(X.G.state) || (inLobby() && !NET.lobbyOpen())),   // [mplobby]
    onOpen: () => { X.keys.clear(); X.G.mouse.left = X.G.mouse.right = false; },
    distTo: id => { if (inLobby()) return MPL.dist(id); const r = remote(id), P = X.getP(); return r && P ? Math.hypot(r.s.pos.x - P.s.pos.x, r.s.pos.z - P.s.pos.z) : null; },
    project: id => { if (inLobby()) return MPL.project(id); const r = remote(id); if (!r) return null; proj.set(r.s.pos.x, (r.s.pivot ? r.s.pivot.position.y : 0) + 2.25, r.s.pos.z).project(X.camera); if (proj.z > 1) return null; return { x: (proj.x * 0.5 + 0.5) * innerWidth, y: (-proj.y * 0.5 + 0.5) * innerHeight }; },
    bottom: X.touch ? '52vh' : '214px',
  });
  VOICE.initVoice({
    send: (to, d) => NET.send({ t: 'rtc', to, d }),
    myId: () => NET.localId,
    audio: () => X.SND.raw && X.SND.raw(),
    // in the lobby (no bodies yet) everyone's voice is right by your ear; in the game it comes from their head
    headPos: id => { if (inLobby()) return MPL.headPos(id); if (!on()) { const c = X.camera.position; return { x: c.x, y: c.y, z: c.z }; } /* [mplobby] in the 3D lobby: from where they stand */ const r = remote(id); return r ? { x: r.s.pos.x, y: 1.6, z: r.s.pos.z } : null; },
    occluded: id => { if (inLobby()) return 0; const r = remote(id); if (!r || !X.world.los) return 0; return X.world.los(X.camera.position, V(r.s.pos.x, 1.5, r.s.pos.z)) ? 0 : 1; },
    nameOf: id => { const p = NET.players().find(q => q.id === id); return p && p.name; },
    canKey: () => !CHAT.isTyping() && !NET.lobbyOpen() && NET.isOnline() && !!opt('voice') && (['play', 'dead', 'bag', 'result', 'escaping'].includes(X.G.state) || inLobby()),
    onUI: open => { if (open) { X.keys.clear(); } },
    toast: t => X.toast(t, ''),
    askMic: (yes, no) => (window.ZA_PERM && window.ZA_PERM.mic === 'yes') ? yes() : X.ask('Use your microphone?', 'Your friends in this room will hear you when you hold B (on a touch screen: tap the mic button). People near you in the game hear you louder. Your browser will ask for permission too.', 'Turn it on', yes, 'Not now', no),
    touch: !!X.touch,
    bottom: X.touch ? 'calc(100dvh - 150px)' : '178px',   // touch: up under the top-right buttons, clear of the thumb buttons
  });
  CHAT.setVisible(false); VOICE.setVisible(false);
  if (X.touch) {   // a chat button for thumbs (Enter on a keyboard)
    chatBtn = document.createElement('button'); chatBtn.id = 'mpChatBtn'; chatBtn.textContent = 'CHAT';
    chatBtn.style.cssText = 'position:fixed;left:max(22px,env(safe-area-inset-left));bottom:calc(52vh - 38px);z-index:31;display:none;padding:8px 14px;background:rgba(14,13,12,.72);border:1px solid rgba(232,176,74,.55);color:#e8b04a;font:12px Oswald,sans-serif;letter-spacing:.25em;border-radius:3px;touch-action:manipulation';
    chatBtn.addEventListener('pointerdown', e => e.stopPropagation());
    chatBtn.onclick = e => { e.stopPropagation(); CHAT.open(); };
    document.body.appendChild(chatBtn);
    const st = document.createElement('style'); st.textContent = '#zcChat .hint { display: none !important; }'; document.head.appendChild(st);   // (no Enter key on a touch screen: the CHAT button)
  }
  addEventListener('pagehide', () => { if (NET.isOnline() && !reloading) NET.leave(); });
  if (window.ZA) window.ZA.MPL = MPL;   // (tests)
  MPL.init({ X: { ...X, get renderer() { return window.ZA && window.ZA.renderer; }, get KINDS() { return X.KINDS; } }, NET, CHAT, VOICE });   // [mplobby]
  REV.init({ G: X.G, getP: X.getP, people: () => (X.people ? X.people() : []).filter(u => u && u.active), toast: (t, k) => X.toast(t, k), endRun: h => X.endRun(h), respawn: (x, z) => X.respawn(x, z),   // [revive]
    friendsUp: () => on() && friendUp(), holdT: () => revT(), gaveUp: () => NET.event('gaveup', { name: myName() }),   /* [wave3] */ mp: () => on(), client: () => isClient(), name: u => { try { return (X.npcName && X.npcName(u)) || u.short || (u.name && u.name !== 'PARAMEDIC' ? u.name.split(' ')[0] : 'A survivor'); } catch { return 'A survivor'; } } });
  // [revive] holding USE on a touch screen (the button taps E: we watch the finger)
  addEventListener('pointerdown', e => { if (e.target.closest && e.target.closest('.tb[data-b=use]')) useHeld = true; }, true);
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { useHeld = false; }, true);
  tmKeys();   // [content] teamwork keys: Z ping, Y quick chat, K team scores
}
let useHeld = false;
let reloading = false;
const remote = id => { const p = NET.players().find(q => q.id === id); return p && p.unit ? p.unit : null; };
function offline() { VOICE.leave(); CHAT.clear(); CHAT.setVisible(false); VOICE.setVisible(false); hudOn = false; }

// the title-screen button
export function openLobby() { NET.openLobby(); }
export function lobbyOpen() { return NET.lobbyOpen(); }

// main.js, once the page has loaded: are we coming back from a reload into a room's game? -> its settings (start it)
export function resumeSettings() {
  let s = null; try { s = JSON.parse(sessionStorage.getItem(SESS) || 'null'); sessionStorage.removeItem(SESS); } catch { }
  if (!s || !s.code || !s.settings || Date.now() - (s.at || 0) > 120000) return null;
  if (s.settings.map && s.settings.map !== X.mapId()) return null;
  whoSaved = s.who || null;
  NET.resume(s);
  pendingOpts = { s: s.settings, t: 0 };   // [mplobby]
  teamReset();   // [content]
  return s.settings;
}

// the host pressed Start (or we joined a game in progress)
function onStart(settings) {
  if (settings.map && settings.map !== X.mapId()) {   // another map: reload with it, and come straight back into the room
    const sess = NET.session(); if (sess) { sess.at = Date.now(); sess.who = who(); try { sessionStorage.setItem(SESS, JSON.stringify(sess)); } catch { } }
    NET.prepareReload(); reloading = true;
    X.showLoading && X.showLoading(`Loading ${settings.mapName || 'the map'}…`);
    setTimeout(() => X.reloadTo(settings.map), 350);
    return;
  }
  VOICE.setMode(X.touch ? 'open' : 'ptt');   // in the game: hold B to talk (a phone/iPad: the mic button is on/off)
  teamReset();   // [content] a new game: scores from zero
  MPL.exit(); NET.setLobby3d(false);   // [mplobby]
  pendingOpts = { s: settings, t: 0 };   // [mplobby] the game rules go on once the game is set up (update())
  X.start(settings);
}
// which body / name you play as, and where you stand at the start (so you don't all stand in one spot)
let whoSaved = null;
export function who() {
  if (whoSaved) return whoSaved;
  const list = NET.players().map(p => p.id).sort((a, b) => a - b), i = Math.max(0, list.indexOf(NET.localId));
  const chars = X.characters ? X.characters() : [], c = chars.find(c => c.name === NET.myChar()) || chars[i % Math.max(1, chars.length)];
  return c ? { body: c.body, name: c.name, job: c.job, index: i } : { body: BODIES[i % BODIES.length], name: 'Sam Carter', job: 'survivor', index: i };
}

// ---------------------------------------------------------------- every frame (main.js frame(), every state)
let clientSweepT = 0, hudOn = false;
export function update(dt) {
  NET.update(dt); CHAT.update(dt); VOICE.update(dt);
  REV.update(dt);   // [revive]
  // [mplobby] the 3D lobby: on while you're in a room that hasn't started, from the title screen
  const lob = NET.isOnline() && !!NET.roomCode() && !NET.inGame() && X.G.state === 'title' && !reloading;
  if (lob && !MPL.active()) { NET.setLobby3d(true); MPL.enter(); if (MPL.active()) X.showScreen && !NET.lobbyOpen() && X.showScreen(null); }
  else if (!lob && MPL.active()) { MPL.exit(); NET.setLobby3d(false); if (X.G.state === 'title' && !NET.lobbyOpen() && !NET.inGame() && !reloading) X.showScreen('title'); }
  chatRules();
  if (pendingOpts) applyOpts(dt);
  if (!bossWrapped && on()) bossRules();   // [wave3] BOSSES / THE ZOMBIE off hold even if the rules' setup timed out
  if (on() && (zluxT -= dt) <= 0) { zluxT = 0.3; shareZlux(); }
  // the in-game chat box and mic button: only in an online game (the lobby has its own chat panel and mic button)
  const show = NET.isOnline() && !NET.lobbyOpen() && (X.G.state !== 'title' || MPL.active());   // [mplobby] + walking round the 3D lobby
  if (show !== hudOn) { hudOn = show; CHAT.setVisible(show && !!opt('text')); VOICE.setVisible(show && !!opt('voice')); }   // [mplobby] unless the host switched them off
  if (chatBtn) chatBtn.style.display = NET.isOnline() && on() && opt('text') && ['play', 'dead'].includes(X.G.state) && !CHAT.isTyping() ? '' : 'none';
  // a client never runs dead of its own: anything the story woke up here goes back to sleep (the host's come in as puppets)
  if (isClient() && (clientSweepT -= dt) <= 0) { clientSweepT = 0.25; for (const u of [...Z.list]) if (u.active && !u.netId && !u.puppet) sleep(u); }
  if (downT >= 0 && on() && opt('pvp')) stepDown(dt);
  if (on()) stepHelp(dt);
  teamStep(dt);   // [content] pings, quick chat, give / trade, spectate, team scores, friends' arrows
}

// ---------------------------------------------------------------- the host's dead and the other players
// zombieThink's target: you, or whichever living friend is closer
export function target(u, P) { return isHost() ? NET.targetFor(u, P) : P; }
// how far is the nearest player (you or a friend) from p
export function nearDist(p, P) {
  let d = P ? Math.hypot(P.s.pos.x - p.x, P.s.pos.z - p.z) : 1e9;
  if (on()) for (const u of NET.proxies()) if (u.alive) d = Math.min(d, Math.hypot(u.s.pos.x - p.x, u.s.pos.z - p.z));
  return d;
}
// where new dead come in: around a random living player (the host's game spawns for everyone)
export function spawnAround(P) {
  if (!isHost()) return P.s.pos;
  const l = [P, ...NET.proxies()].filter(u => u && u.alive && !u.gone);
  return (l[Math.floor(Math.random() * l.length)] || P).s.pos;
}
// main.js populate(): want = ... * (1 + 0.4 * (playerCount() - 1)) — [mplobby] the host's ZOMBIES ×0.5–×2 rides on the same
// factor: we hand back the "player count" that makes that bracket come out at (normal for this many players) × the pick
export function playerCount() {
  if (!on()) return 1;
  const n = Math.max(1, NET.players().length), k = (1 + 0.4 * (n - 1)) * (+opt('zmul') || 1);
  return 1 + (k - 1) / 0.4;
}
// the host's zombie clawed / grabbed a friend (it was chasing their proxy): tell them; true = handled
export function clawRemote(u, dmg, bite = false) {
  const T = u && u.z && u.z.tgt;
  if (!isHost() || !T || !T.remote) return false;
  if (u.s.pos.distanceTo(T.s.pos) < 2.2) NET.hurtPlayer(T, dmg, u, bite ? { bite: 1 } : { claw: 1 });
  return true;
}
// our own hits on the host's dead (C.events.hurt / kill in main.js, after the local damage)
export function hitLanded(v, dmg, by, info, killed) {
  if (!on() || !by || !by.isPlayer) return;
  if (!killed && v.zombie && dmg > 0) TM.st.dmg += Math.min(dmg, Math.max(1, v.maxHp || dmg));   // [content] team scores
  if (v.remote) {   // friendly fire: you hit a friend — it lands on their side (damage, maybe a knockdown)
    if (!NET.ffOn()) return;   // [mplobby] friendly fire off
    const d = info && info.dir;
    NET.event('pvp', { dmg: Math.round((killed ? Math.max(dmg, 40) : dmg) * 10) / 10, part: info && info.part || null, knock: info && info.knock || 0, melee: info && info.melee ? 1 : 0, blast: info && info.blast ? 1 : 0, dx: d ? Math.round(d.x * 100) / 100 : 0, dz: d ? Math.round(d.z * 100) / 100 : 0 }, { to: v.netId });
    return;
  }
  if (isClient() && v.zombie) NET.forwardHit(v, dmg, info, killed);
}
// friends you can hit with a swing (main.js meleeLand)
export const proxies = () => on() && NET.ffOn() ? NET.proxies().filter(u => u.alive && !u.gone && u.s.visible) : [];   // [mplobby] none with friendly fire off
// loud things a client does (gunshots, smashing): the host's dead should hear them
export function noise(p, loud) { if (isClient() && loud >= 14) NET.noise(p, loud); }
// a door you opened / closed
export function door(D, open) { if (isClient()) NET.door(D, open); }
// a shot: the others hear it where you are
export function shot(P, id) { if (on() && P) NET.event('shot', { x: Math.round(P.s.pos.x * 10) / 10, z: Math.round(P.s.pos.z * 10) / 10, w: id }); }

function onEvent(e) {
  const G = X.G;
  if (teamEvent(e)) return;   // [content]
  switch (e.k) {
    case 'stage': if (isClient() && e.stage > (e.prev ?? 0)) { G.stage = e.prev ?? 0; X.setStage(e.stage, 0.3); } break;
    case 'shot': { const W = WEAPONS[e.w]; if (W && X.SND.gun && e.x != null) X.SND.gun(W.snd, V(e.x, 1.4, e.z)); break; }
    case 'secret': if (hooks.secret) hooks.secret(e); break;   /* [rand] a friend found a hidden sword / armour (act/secrets.js) */
    case 'secretsKnown': { const n = (e.ids || []).length; if (n > 0 && opt('loot') !== 'individual') { const t = `Your friends already found ${n} secret stash${n === 1 ? '' : 'es'} — ${n === 1 ? 'it\'s' : 'they\'re'} empty now`; CHAT.system(t); X.toast(t, 'grey'); } break; }   /* [wave3] joined late: told what's already been found (net.js full sync) */
    case 'saved': CHAT.system(`${e.name || 'A friend'} made it out!`); X.toast(`${e.name || 'A friend'} made it out!`, 'good'); break;
    case 'down': CHAT.system(`${e.name || 'A friend'} is down!`); break;
    case 'gaveup': { const u = remote(e.from); if (u) u.out = true; if (rev && rev.id === e.from) { rev = null; X.kneel(false); } CHAT.system(`${e.name || nameOf(e.from)} gave up`); X.toast(`${e.name || nameOf(e.from)} gave up`, 'grey'); break; }   /* [wave3] Give up online: they're out, nobody can help them up */
    case 'pvp': if (!NET.ffOn()) break; lastHit = { by: e.from, t: performance.now() }; X.pvpHurt(e.dmg, remote(e.from), e); break;
    case 'revive': if (G.state === 'dead' && REV.isDown()) REV.revived(nameOf(e.from)); break;   // [revive]
    case 'pvpkill': { const t = e.who === NET.localId ? 'you' : (e.whoName || 'someone'), mine = e.killer === NET.localId, by = mine ? 'You' : nameOf(e.killer); if (mine) myTakedowns++; const line = `${by} took out ${t}${mine ? ` · ${myTakedowns} takedown${myTakedowns === 1 ? '' : 's'}` : ''}`; CHAT.system(line); X.toast(line, mine ? 'good' : 'grey'); break; }   // [mplobby] PvP
    case 'zlux': if (opt('loot') === 'shared' && e.n > 0 && X.G.inv) { X.G.inv.zlux = (X.G.inv.zlux || 0) + e.n; if (zluxLast != null) zluxLast += e.n; /* [wave3] (+= : zLux you earned since the last check still gets shared) */ X.toast(`+${e.n} zLux from ${nameOf(e.from)} (shared)`, 'good'); } break;   // [mplobby] shared zLux
    case 'heal': X.healMe(e.hp || 0, nameOf(e.from)); break;
    case 'give': for (const id of e.items || []) X.giveMe(id, nameOf(e.from)); break;
    case 'quake': if (isClient() && hooks.quake) hooks.quake(e); break;
    case 'zspec': if (isClient() && hooks.zspec) hooks.zspec(e); break;   /* [content] a screamer's shriek, a horde coming (bosses.js) */   // [mpboss] The Zombie's foot came down on the host (bosses.js)
    case 'lobbyClosed': if (G.state === 'title') X.showScreen('title'); break;
  }
}

// ---------------------------------------------------------------- going down, getting back up
// main.js playerDied(): true = you're DOWN, not dead (revive.js: a friend, a townsperson; no game-over countdown).
// [revive] single player too. Online: REVIVES EACH (the host's rule) is how many times you can be got up; PvP: nobody
// helps an enemy — you're back by yourself after a few seconds, somewhere else.
let lastHit = null, myTakedowns = 0;
export function died() {
  const G = X.G;
  if (!on()) return REV.goDown(G);
  NET.event('down', { name: myName() });
  TM.st.deaths++; statsSend(true);   // [content]
  if (opt('pvp') && lastHit && performance.now() - lastHit.t < 4000) { NET.event('pvpkill', { killer: lastHit.by, who: NET.localId, whoName: myName() }); onEvent({ k: 'pvpkill', killer: lastHit.by, who: NET.localId, whoName: myName() }); }
  lastHit = null;
  const lives = +opt('lives') || 0;
  if (lives && REV.revives() >= lives) { X.toast('No revives left — you\'re out', 'bad'); return false; }
  if (!REV.goDown(G)) return false;
  downT = opt('pvp') ? 0 : -1;   // PvP: back by yourself in PVP_BACK s
  return true;
}
const PVP_BACK = 8;
const myName = () => (NET.players().find(p => p.me) || {}).name || 'A friend';
const nameOf = id => (NET.players().find(p => p.id === id) || {}).name || 'A friend';
function friendUp() { return NET.proxies().some(u => u.alive && !u.gone); }
const outOf = u => !!(u && u.out && !u.alive);   // [wave3] they gave up (or left the game down)
function stepDown(dt) {   // [revive] PvP only: back up by yourself, somewhere else
  const G = X.G;
  if (G.state !== 'dead' || !REV.isDown()) { downT = -1; return; }
  downT += dt;
  if (downT >= PVP_BACK) { downT = -1; const sp = randomSpot(((performance.now() * 1000) | 0) ^ NET.localId, 0) || X.getP().s.pos; X.respawn(sp.x, sp.z); REV.revived(null); if (X.teleport) X.teleport(X.getP().s.pos.x, X.getP().s.pos.z, X.getP().s.yaw); }
}
// ---------------------------------------------------------------- helping each other (main.js context(): E)
let rev = null;   // you're helping someone up: { id, t }
const revT = () => +opt('revive') || 5;   // [revive] hold E this long (the host's rule; 5 s)
function nearFriend(px, pz, R, f) { let best = null, bd = R; for (const u of NET.proxies()) { if (u.gone || !f(u)) continue; const d = Math.hypot(u.s.pos.x - px, u.s.pos.z - pz); if (d < bd) { bd = d; best = u; } } return best; }
const atOf = (u, dy) => ({ x: u.s.pos.x, y: (u.s.gy ?? (u.s.pivot ? u.s.pivot.position.y : 0)) + dy, z: u.s.pos.z });   // [content] (the chooser's point: on the friend, so aiming at them picks them)
export function context(px, pz) {
  if (!on()) return null;
  if (ride) return { label: 'Get out', sub: `riding with ${nameOf(ride.id)}`, go: () => unride() };
  if (rev) return { label: `Helping ${nameOf(rev.id)} up… ${Math.round(rev.t / revT() * 100)}%`, sub: 'keep holding E — stay right next to them', go: () => { } };
  if (opt('pvp')) return null;   // [mplobby] PvP: no helping, bandaging, giving or riding with enemies
  const down = nearFriend(px, pz, 1.9, u => !u.alive && !outOf(u));   // [wave3] (not one who gave up)
  if (down) return { label: `Help ${down.name} up`, sub: `hold E for ${revT()} seconds next to them`, at: atOf(down, 0.4), key: 'mp.rev.' + down.netId, go: () => { rev = { id: down.netId, t: 0 }; X.kneel(true); } };
  const car = rideable(px, pz);
  if (car) return { label: `Get in with ${car.name}`, sub: `ride in their car · E to get out`, go: () => getIn(car) };
  const hurt = nearFriend(px, pz, 1.9, u => u.alive && u.hp < 85);
  if (hurt && X.have('bandage')) return { label: `Bandage ${hurt.name}`, sub: `${Math.round(hurt.hp)} health · uses one of your bandages`, at: atOf(hurt, 1.1), key: 'mp.heal.' + hurt.netId, go: () => { if (!X.take('bandage')) return; NET.event('heal', { hp: 30 }, { to: hurt.netId }); X.toast(`You patched ${hurt.name} up`, 'good'); X.reach(); } };
  const pal = nearFriend(px, pz, 1.9, u => u.alive);
  if (pal) return { label: `Give / trade with ${pal.name}`, sub: 'supplies, ammo, keys, zLux · or ask them for something', at: atOf(pal, 1.1), key: 'mp.give.' + pal.netId, go: () => giveOpen(pal) };   // [content] the give / trade panel
  return null;
}
function stepHelp(dt) {
  if (!rev) return;
  const P = X.getP(), u = NET.proxies().find(q => q.netId === rev.id);
  const held = (X.keys && X.keys.has('KeyE')) || useHeld;   // [revive] you have to HOLD E (or the USE button)
  if (!u || u.alive || !P || !P.alive || X.G.state !== 'play' || !held || Math.hypot(u.s.pos.x - P.s.pos.x, u.s.pos.z - P.s.pos.z) > 2.4) { rev = null; X.kneel(false); return; }
  rev.t += dt;
  if (rev.t >= revT()) { NET.event('revive', {}, { to: rev.id }); X.toast(`You got ${u.name} back up`, 'good'); rev = null; X.kneel(false); TM.st.revives++; statsSend(true); }   // [content] team scores
}

// ---------------------------------------------------------------- riding in a friend's car
let ride = null;   // { id: the driver }
function driverOf(u) { const p = NET.players().find(q => q.unit === u); return p && p.veh && p.veh[0] === 'c' ? p : null; }
function rideable(px, pz) {
  if (X.driving()) return null;
  for (const p of NET.players()) {
    if (p.me || !p.veh || p.veh[0] !== 'c' || !p.unit) continue;
    const V = X.vehicle(p.veh); if (!V) continue;
    if (Math.hypot(V.g.position.x - px, V.g.position.z - pz) > 3.2) continue;
    const seats = NET.players().filter(q => q.veh && q.veh[0] === 'r' && q.veh[1] === p.id).length;
    if (seats >= 3) continue;
    return { id: p.id, name: p.name };
  }
  return null;
}
function getIn(c) { ride = { id: c.id }; X.hideMe(true); X.toast(`You're riding with ${c.name} — E to get out`, 'good'); }
function unride() {
  const r = ride; ride = null; if (!r) return;
  const P = X.getP(), p = NET.players().find(q => q.id === r.id), V = p && p.veh && X.vehicle(p.veh);
  const o = V ? V.g.position : P.s.pos, yaw = V ? V.g.rotation.y : P.s.yaw;
  for (const [sx, sz] of [[1.9, 0], [-1.9, 0], [0, -3], [0, 3]]) { const x = o.x + Math.cos(yaw) * sx + Math.sin(yaw) * sz, z = o.z - Math.sin(yaw) * sx + Math.cos(yaw) * sz; if (X.world.walkable(x, z)) { P.s.place(x, z, yaw); break; } }
  X.hideMe(false);
}
// main.js step(), instead of playerStep while you're a passenger: you go where the car goes. true = riding
export function riding(dt) {
  if (!ride) return false;
  const G = X.G, P = X.getP();
  if (!on() || !P.alive) { ride = null; X.hideMe(false); return false; }
  const p = NET.players().find(q => q.id === ride.id), V = p && p.veh && p.veh[0] === 'c' && X.vehicle(p.veh);
  if (!V) { unride(); X.toast('Everybody out!', 'grey'); return false; }
  if (G.useReq) { G.useReq = false; unride(); return false; }
  P.s.vel.set(0, 0, 0); P.s.pos.set(V.g.position.x, P.s.pos.y, V.g.position.z); P.s.yaw = V.g.rotation.y;
  P.s.update(dt, { move: null, aimYaw: P.s.yaw, aimPitch: 0, combat: 0 });
  return true;
}
export const isRiding = () => !!ride;
export const rideState = () => ride ? ['r', ride.id] : null;

// main.js endRun(): you're out of this game (got away, or died with nobody left) — the host passes the world on
export function ended(how) {
  if (!on()) return;
  if (how === 'escaped') NET.event('saved', { name: who().name });
  statsSend(true);   // [content] your final line on everyone's team table
  if (NET.isHost()) NET.handoff();
}
// main.js toTitle(): leave the room
export function leaveGame() { teamReset(); /* [content] */ whoSaved = null; downT = -1; rev = null; pendingOpts = null; REV.cancel(); if (ride) { ride = null; X.hideMe(false); } if (NET.isOnline() || NET.inGame()) { NET.endGame(); offline(); } }
export const players = () => NET.players();
export const typing = () => !!TM.give || CHAT.isTyping() || VOICE.settingsOpen() || NET.lobbyOpen() || MPL.active();   // [mplobby] (the lobby has its own keys)
// [mplobby] main.js frame(): the 3D lobby draws itself instead of the game (true = done, skip step + render)
export function lobbyFrame(dt) { if (!MPL.active()) return false; MPL.frame(dt); return true; }
export const lobbyActive = () => MPL.active();
// [revive] main.js: an ambulance patched you up (+30% max health, then main heals you to full)
export function ambulanceHeal() { REV.ambulanceHeal(); }
export const reviveCap = () => REV.reviveCap();
export const REVIVE = REV;
export const _dbg = NET._dbg;

// ================================================================ [mplobby] the host's game rules, in the game
let pendingOpts = null, zluxLast = null, zluxT = 0, chatOn = true, voiceOn = true;
const HOURS = { morning: 7, noon: 12, evening: 18.5, night: 22 };
// once the game is set up (state play, the outbreak on): spawn, time of day, weather, zombies, bosses, loot
function applyOpts(dt) {
  const G = X.G, P = X.getP(), Q = pendingOpts; Q.t += dt;
  if (!on() || !P || G.state !== 'play' || (G.phase !== 'outbreak' && Q.t < 4)) { if (Q.t > 30) pendingOpts = null; return; }
  const s = Q.s || {}, o = (s.opts) || {}, late = !!s.late;
  const w = who();
  // spawn: random spread = each player somewhere of their own on the map; together = next to each other (startMP) —
  // and somebody joining a game in progress lands next to a friend
  if ((o.spawn === 'random' || o.pvp) && !Q.placed) { const sp = randomSpot(s.seed || 1, w.index); if (sp) place(sp.x, sp.z); Q.placed = true; }
  else if (late && o.spawn !== 'random' && !Q.placed) {
    const f = NET.proxies().find(u => u.alive && !u.gone && u.s.visible);
    if (!f && Q.t < 10) return;   // (wait a little for the others' bodies)
    if (f) { for (const [dx, dz] of [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) if (X.world.walkable(f.s.pos.x + dx, f.s.pos.z + dz)) { place(f.s.pos.x + dx, f.s.pos.z + dz); break; } }
    Q.placed = true;
  }
  if (isHost() && !late) {
    if (o.tod && HOURS[o.tod] != null) { G.hour = HOURS[o.tod]; if (X.world.setTime) X.world.setTime(G.hour); }
    if (o.weather === 'clear') { G.rainTarget = 0; X.world.rain = 0; G.wxT = 1e9; }
    else if (o.weather === 'rain') { G.rainTarget = 0.85; X.world.rain = 0.55; G.wxT = 1e9; }
    // ZOMBIES above x1: the host's pool needs more bodies (a few a frame; a phone or iPad makes fewer)
    if ((+o.zmul || 1) > 1 && X.makeZombie) { let n = Math.min(X.touch ? 10 : 30, Math.round(Z.pool.length * ((+o.zmul) - 1))); const add = () => { if (n-- <= 0 || !on()) return; X.makeZombie(); setTimeout(add, 120); }; setTimeout(add, 500); }
  }
  bossRules();
  zluxLast = G.inv ? (G.inv.zlux || 0) : 0;
  pendingOpts = null;
}
function place(x, z) { const P = X.getP(), yaw = P.s.yaw; if (X.teleport) X.teleport(x, z, yaw); else P.s.place(x, z, yaw); }
// a spot out in the open somewhere on the map, the same for everybody with the same seed; each player index gets its
// own, well apart from the earlier ones
function rngOf(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function randomSpot(seed, index) {
  const W = X.world, B = W.bounds || { x0: -100, x1: 100, z0: -100, z1: 100 }, rnd = rngOf(seed * 31 + 7), got = [];
  for (let t = 0; t < 1500 && got.length <= index; t++) {
    const x = B.x0 + 14 + rnd() * (B.x1 - B.x0 - 28), z = B.z0 + 14 + rnd() * (B.z1 - B.z0 - 28);
    if (!W.walkable(x, z)) continue;
    if (W.roofY && W.roofY(x, z) !== null) continue;   // out in the open, not on / in a building
    if (W.houseAt && W.houseAt(x, z, 0)) continue;
    if (W.groundY && Math.abs(W.groundY(x, z, 0)) > 2) continue;
    const gap = t < 900 ? 45 : 20;
    if (got.some(p => Math.hypot(p.x - x, p.z - z) < gap)) continue;
    got.push({ x, z });
  }
  return got[index] || got[got.length - 1] || null;
}
// BOSSES off: no specials roll at all. THE ZOMBIE off: the one that would come with a mini boss never does.
let bossWrapped = false;
function bossRules() {
  if (bossWrapped) return; bossWrapped = true;
  const allow = BOSSH.allow, rolled = BOSSH.rolled;
  BOSSH.allow = u => (allow ? allow(u) : true) && !(on() && !opt('bosses'));
  BOSSH.rolled = (u, r) => { if (rolled) rolled(u, r); if (on() && !opt('giant') && window.ZA && window.ZA.BOSS && window.ZA.BOSS.clearPending) window.ZA.BOSS.clearPending(); };
}
// shared zLux: whatever you pick up / earn, your friends get too (spending is your own)
function shareZlux() {
  const G = X.G; if (!G.inv || pendingOpts) return;
  const z = G.inv.zlux || 0;
  if (zluxLast == null) { zluxLast = z; return; }
  if (z > zluxLast && G.state !== 'title') TM.st.zlux += z - zluxLast;   // [content] what you earned yourself (shares and gifts move zluxLast first)
  if (z > zluxLast && opt('loot') === 'shared' && G.state !== 'title') NET.event('zlux', { n: Math.round(z - zluxLast) });
  zluxLast = z;
}
// text / voice chat on or off (the host's rule): applied in the room and in the game
function chatRules() {
  const t = !!opt('text'), v = !!opt('voice');
  if (t !== chatOn) { chatOn = t; hudOn = null; if (!t) { CHAT.close && CHAT.close(); CHAT.setVisible(false); } }
  if (v !== voiceOn) { voiceOn = v; hudOn = null; if (!v) { VOICE.leave(true); VOICE.setVisible(false); } else VOICE.setPeers(NET.players().filter(p => !p.me).map(p => p.id)); }
  if (!t && CHAT.isTyping && CHAT.isTyping()) CHAT.close && CHAT.close();
}
export const _opt = { randomSpot, opt, applyOpts: () => pendingOpts };

// ================================================================ [content] TEAMWORK (online co-op only; nothing here runs in single player)
// 1 PING: Z / middle click (touch: PING) marks what you point at for the whole team: a zombie ("Zombie!", the marker
//   rides on it), a cupboard / car / body to search ("Loot here") or a spot ("Go here"). A 3D pin that shows through
//   walls, a light beam and a ring on the ground, and a label with who and how far (on the screen edge when off-screen).
// 2 QUICK CHAT: Y (touch: TEAM) opens a wheel: Need help · Follow me · Wait · Thanks · Over here · Run! (1-6, click,
//   tap, or hold Y, point and let go). Your character says it (real recorded voices), a voice-line bubble over your
//   head and a line in the chat. Need help / Over here also put a marker on you.
// 3 GIVE / TRADE: E next to a friend → a panel: give any supplies, ammo, keys or zLux; ask them for food / water / ammo / meds.
// 4 SPECTATE: down and waiting for help → the camera follows a friend (◀ ▶ / arrow keys to switch, drag to look round).
// 5 TEAM SCORES: K (or TEAM in the wheel) during the game; on the result screen at the end, with the MVP.
// 6 FRIENDS ON SCREEN: name tag + health bar over their heads (net.js), and when they're off-screen or behind a wall an
//   arrow / marker with their name and distance (red and pulsing when they're down).
const TM = { st: null, peers: new Map(), sendT: 0, sentJ: '', pings: [], pingT: [], wheel: null, give: null, board: null, spec: null, ui: null, arrows: new Map(), resEl: null, hintDone: false, seq: 0 };
const tmZero = () => ({ kills: 0, dmg: 0, revives: 0, deaths: 0, zlux: 0 });
TM.st = tmZero();
function teamReset() {
  TM.st = tmZero(); TM.peers.clear(); TM.sentJ = ''; TM.resEl = null; TM.hintDone = false;
  for (const p of TM.pings.slice()) pingDrop(p);
  wheelClose(); giveClose(); boardShow(false); specStop();
  for (const a of TM.arrows.values()) a.el.remove(); TM.arrows.clear();
}
const TSVG = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const TI = {
  help: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v9M7.5 12h9"/>',
  follow: '<path d="M4 12h13M12 6l6 6-6 6"/><path d="M4 7v10" opacity=".5"/>',
  wait: '<path d="M8 12V6a1.5 1.5 0 0 1 3 0v5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v8.5c0 3.8-2.5 6.5-6 6.5-2.6 0-4.2-1.3-5.5-3.5l-2-3.6a1.5 1.5 0 0 1 2.6-1.5L8 14.5"/>',
  thanks: '<path d="M7 11v9H3.5v-9zM7 11l4-7c1.6 0 2.6 1.1 2.2 2.7L12.6 10H18a2 2 0 0 1 2 2.3l-1.2 6A2.5 2.5 0 0 1 16.3 20H7"/>',
  here: '<path d="M12 21.5s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10.5" r="2.4"/>',
  run: '<circle cx="15" cy="4.5" r="2"/><path d="M7.5 21.5l3.2-6.2 3.3 2.4v4.8M5 11.5l3.3-3.3h4.4l3 4 3.3 1M10.7 15.3l1.8-5.5"/>',
  ping: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.2"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4"/>',
  zombie: '<circle cx="10.5" cy="4.6" r="2.4"/><path d="M10.8 7.2l.6 7.3M11 9l6.2.6M11.2 11l5.6 1.6M11.4 14.5L8.5 21.5M11.4 14.5l3.4 3 .3 4"/>',
  loot: '<path d="M4 9.5h16v10.5H4zM3 6.5h18v3H3zM12 6.5v13.5M9.5 13h5"/>',
  go: '<path d="M5 21V4M5 4.5h11.5l-2.3 3.7 2.3 3.8H5"/>',
  team: '<circle cx="8" cy="8" r="3"/><circle cx="16.5" cy="9" r="2.5"/><path d="M2.5 20c.5-4 2.7-6 5.5-6s5 2 5.5 6M13.6 14.6c.9-.7 1.9-1 3-1 2.4 0 4.2 1.8 4.6 5.4"/>',
  give: '<rect x="3.5" y="9.5" width="17" height="11" rx="1"/><path d="M2.5 6.5h19v3h-19zM12 6.5v14M12 6.5C10.5 3 6 3 7 6.5M12 6.5c1.5-3.5 6-3.5 5 0"/>',
  crown: '<path d="M3.5 19h17M4.5 16.5L3 7.5l5 4 4-6.5 4 6.5 5-4-1.5 9z"/>',
  eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  down: '<path d="M12 3v14M6 11l6 6 6-6M5 21h14"/>',
};
const QC = [
  { id: 'help', text: 'Need help!', v: ['help', 'hey'], col: '#ff6a5a', mark: 'help' },
  { id: 'follow', text: 'Follow me!', v: ['come', 'hey'], col: '#7fd0ff' },
  { id: 'wait', text: 'Wait!', v: ['hey', 'no'], col: '#f0c060' },
  { id: 'thanks', text: 'Thanks!', v: ['thanks', 'ok'], col: '#9be07a' },
  { id: 'here', text: 'Over here!', v: ['look', 'hey'], col: '#d49cff', mark: 'here' },
  { id: 'run', text: 'Run!', v: ['run', 'scream'], col: '#ff8a3a' },
];
const PK = {
  zombie: { label: 'Zombie!', col: 0xff3426, css: '#ff4a3a', icon: 'zombie', life: 10 },
  boss: { label: 'Big one!', col: 0xff1a6a, css: '#ff3c80', icon: 'zombie', life: 14 },
  loot: { label: 'Loot here', col: 0xffbd2e, css: '#ffc94a', icon: 'loot', life: 20 },
  go: { label: 'Go here', col: 0x3aa8ff, css: '#5cc0ff', icon: 'go', life: 18 },
  help: { label: 'Needs help!', col: 0xff5a48, css: '#ff6a5a', icon: 'help', life: 8 },
  here: { label: 'Over here', col: 0xc37bff, css: '#d49cff', icon: 'here', life: 8 },
};
const FEM = /^(Nina|Tasha|Maya|Jade)\b/;
function femaleOf(id) { const p = NET.players().find(q => q.id === id); if (!p) return false; return p.body === 'michelle' || FEM.test(p.char || '') || (p.me && FEM.test(who().name || '')); }
const tmName = id => id === NET.localId ? 'You' : nameOf(id);
const tmCol = id => CHAT.colorFor(id);
const canAct = () => on() && ['play', 'dead'].includes(X.G.state) && !CHAT.isTyping() && !VOICE.settingsOpen();

// ---------------------------------------------------------------- the DOM (one layer for labels / arrows, the wheel, the give panel, the board, the spectate bar, touch buttons)
const TCSS = `
#tmLayer { position: fixed; inset: 0; pointer-events: none; z-index: 13; overflow: hidden; font-family: Oswald, 'Helvetica Neue', Arial, sans-serif; }
#tmLayer .tml { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 6px; padding: 4px 9px 4px 6px; background: rgba(10,9,8,.72); border: 1px solid var(--c); border-radius: 3px; color: #f3eee2; white-space: nowrap; will-change: transform; box-shadow: 0 2px 10px rgba(0,0,0,.5); }
#tmLayer .tml svg { width: 18px; height: 18px; color: var(--c); flex: none; }
#tmLayer .tml b { font: 600 14px/1 Oswald, Arial, sans-serif; letter-spacing: .1em; text-transform: uppercase; color: var(--c); }
#tmLayer .tml small { display: block; font: 500 10px/1.1 Oswald, Arial, sans-serif; letter-spacing: .12em; color: #bdb5a5; margin-top: 2px; }
#tmLayer .tml .ar { position: absolute; width: 0; height: 0; border: 8px solid transparent; border-left: 12px solid var(--c); left: 50%; top: 50%; margin: -8px 0 0 -6px; display: none; filter: drop-shadow(0 0 3px rgba(0,0,0,.8)); }
#tmLayer .tml.edge .ar { display: block; }
#tmLayer .tma { position: absolute; left: 0; top: 0; text-align: center; will-change: transform; color: var(--c); }
#tmLayer .tma .dm { width: 14px; height: 14px; margin: 0 auto 3px; border: 2px solid var(--c); background: rgba(10,9,8,.6); transform: rotate(45deg); box-shadow: 0 0 6px rgba(0,0,0,.8); }
#tmLayer .tma b { display: block; font: 400 15px/1 'Bebas Neue', Oswald, sans-serif; letter-spacing: .12em; text-shadow: 0 0 4px #000, 0 1px 2px #000; }
#tmLayer .tma small { display: block; font: 500 10px/1.2 Oswald, sans-serif; letter-spacing: .14em; color: #d8d1c2; text-shadow: 0 0 3px #000; }
#tmLayer .tma .ar { position: absolute; left: 50%; top: 7px; width: 0; height: 0; border: 9px solid transparent; border-left: 14px solid var(--c); margin: -9px 0 0 -7px; display: none; filter: drop-shadow(0 0 3px rgba(0,0,0,.9)); }
#tmLayer .tma.edge .ar { display: block; } #tmLayer .tma.edge .dm { visibility: hidden; }
#tmLayer .tma.down { --c: #ff4a3a !important; animation: tmPulse 1s ease-in-out infinite; }
@keyframes tmPulse { 50% { opacity: .45; } }
#tmWheel { position: fixed; inset: 0; z-index: 41; display: none; align-items: center; justify-content: center; background: radial-gradient(circle at center, rgba(0,0,0,.45) 0, rgba(0,0,0,.15) 55%, transparent 75%); font-family: Oswald, Arial, sans-serif; -webkit-user-select: none; user-select: none; }
#tmWheel.show { display: flex; }
#tmWheel .wh { position: relative; width: var(--W); height: var(--W); border-radius: 50%; background: radial-gradient(circle, rgba(14,13,12,.2) 0 27%, rgba(14,13,12,.82) 28% 70%, rgba(14,13,12,.0) 71%); box-shadow: 0 0 0 1px rgba(232,176,74,.25) inset; }
#tmWheel .op { position: absolute; left: 50%; top: 50%; width: var(--B); height: var(--B); margin: calc(var(--B) / -2) 0 0 calc(var(--B) / -2); border-radius: 50%; border: 1px solid rgba(255,255,255,.14); background: rgba(24,22,19,.92); color: #efe9dc; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; cursor: pointer; touch-action: manipulation; font: 600 12px/1 Oswald, Arial, sans-serif; letter-spacing: .1em; text-transform: uppercase; transition: background .12s, transform .12s, border-color .12s; padding: 0; }
#tmWheel .op svg { width: 24px; height: 24px; color: var(--c); }
#tmWheel .op i { position: absolute; top: 6px; right: 12px; font: 500 9px Oswald; color: #8d877b; font-style: normal; }
#tmWheel .op:hover, #tmWheel .op.hi { background: rgba(60,52,40,.96); border-color: var(--c); transform: scale(1.08); }
#tmWheel .mid { position: absolute; left: 50%; top: 50%; width: var(--M); height: var(--M); margin: calc(var(--M) / -2) 0 0 calc(var(--M) / -2); border-radius: 50%; border: 2px solid #5cc0ff; background: rgba(12,26,38,.92); color: #cfeaff; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; cursor: pointer; touch-action: manipulation; font: 600 13px Oswald; letter-spacing: .16em; padding: 0; }
#tmWheel .mid svg { width: 26px; height: 26px; }
#tmWheel .mid:hover { background: rgba(20,46,66,.96); }
#tmWheel .ft { position: absolute; left: 50%; top: calc(100% + 10px); transform: translateX(-50%); display: flex; gap: 10px; }
@media (orientation: landscape) and (max-height: 520px) { #tmWheel.touch .hint { display: none; } }   /* [content] (it sat on the clock) */
@media (orientation: landscape) and (max-height: 520px) { #tmWheel.touch .ft { left: calc(100% + 14px); top: 50%; transform: translateY(-50%); flex-direction: column; } }   /* [content] a phone on its side: Team / ✕ beside the wheel (below it they'd fall off the screen) */
#tmWheel .ft button, #tmGive .x, #tmBoard .x, #tmSpec button, #tmGive .gb, #tmGive .ask { min-height: 44px; min-width: 44px; padding: 0 16px; background: rgba(14,13,12,.88); border: 1px solid rgba(232,176,74,.55); color: #e8b04a; font: 500 13px Oswald, Arial, sans-serif; letter-spacing: .18em; text-transform: uppercase; border-radius: 3px; cursor: pointer; touch-action: manipulation; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
#tmWheel .ft svg, #tmSpec svg { width: 17px; height: 17px; }
#tmWheel .hint { position: absolute; left: 50%; bottom: calc(100% + 8px); transform: translateX(-50%); white-space: nowrap; font: 500 11px Oswald; letter-spacing: .22em; color: #bdb5a5; text-transform: uppercase; text-shadow: 0 1px 3px #000; }
#tmGive, #tmBoard { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 42; width: min(560px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); display: none; flex-direction: column; background: linear-gradient(180deg, rgba(22,20,18,.97), rgba(12,11,10,.97)); border: 1px solid rgba(232,176,74,.4); border-top: 3px solid #e8b04a; box-shadow: 0 18px 50px rgba(0,0,0,.7); color: #ece6d8; font-family: Oswald, Arial, sans-serif; border-radius: 3px; }
#tmGive.show, #tmBoard.show { display: flex; }
#tmGive .hd, #tmBoard .hd { display: flex; align-items: center; gap: 10px; padding: 10px 12px 8px 14px; border-bottom: 1px solid rgba(255,255,255,.08); }
#tmGive .hd h3, #tmBoard .hd h3 { margin: 0; flex: 1; font: 400 24px/1 'Bebas Neue', Oswald, sans-serif; letter-spacing: .12em; }
#tmGive .hd h3 small, #tmBoard .hd h3 small { display: block; font: 500 10px Oswald; letter-spacing: .25em; color: #9b9486; margin-top: 3px; }
#tmGive .hd svg, #tmBoard .hd svg { width: 26px; height: 26px; color: #e8b04a; flex: none; }
#tmGive .bd { overflow-y: auto; padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 10px; -webkit-overflow-scrolling: touch; }
#tmGive .sec { font: 500 10px Oswald; letter-spacing: .28em; color: #9b9486; text-transform: uppercase; }
#tmGive .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 248px), 1fr)); gap: 7px; }
#tmGive .tgi { display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 8px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.08); border-radius: 3px; min-width: 0; }
#tmGive .tgi svg { width: 24px; height: 24px; color: #d8cfbd; flex: none; }
#tmGive .tgi span { flex: 1 1 auto; min-width: 64px; font-size: 13px; line-height: 1.15; overflow-wrap: break-word; }
#tmGive .tgi .gb { flex: none; }
#tmGive .tgi span small { display: block; color: #9b9486; font-size: 11px; letter-spacing: .08em; }
#tmGive .gb { padding: 0 10px; min-width: 52px; font-size: 12px; letter-spacing: .12em; }
#tmGive .gb:active, #tmGive .ask:active, #tmWheel .ft button:active { background: rgba(232,176,74,.25); }
#tmGive .row { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; }
#tmGive .zl { display: flex; align-items: center; gap: 8px; font-size: 15px; color: #f0d27a; margin-right: 6px; }
#tmGive .zl svg { width: 22px; height: 22px; }
#tmGive .ask { color: #cfeaff; border-color: rgba(92,192,255,.5); font-size: 12px; padding: 0 12px; }
#tmGive .none { color: #9b9486; font-size: 13px; }
#tmBoard { width: min(680px, calc(100vw - 24px)); }
#tmBoard table, .tmRes table { width: 100%; border-collapse: collapse; font: 500 14px Oswald, Arial, sans-serif; }
#tmBoard th, .tmRes th { font: 500 10px Oswald; letter-spacing: .2em; color: #9b9486; text-align: right; padding: 6px 8px; text-transform: uppercase; border-bottom: 1px solid rgba(255,255,255,.1); }
#tmBoard th:first-child, .tmRes th:first-child { text-align: left; }
#tmBoard td, .tmRes td { text-align: right; padding: 7px 8px; border-bottom: 1px solid rgba(255,255,255,.05); font-variant-numeric: tabular-nums; }
#tmBoard td:first-child, .tmRes td:first-child { text-align: left; font-weight: 600; letter-spacing: .06em; max-width: 34vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#tmBoard tr.mvp td, .tmRes tr.mvp td { background: rgba(232,176,74,.1); }
#tmBoard .cr, .tmRes .cr { display: inline-flex; vertical-align: -3px; margin-left: 6px; color: #e8b04a; } #tmBoard .cr svg, .tmRes .cr svg { width: 17px; height: 17px; }
#tmBoard .bd { padding: 6px 10px 12px; overflow: auto; }
#tmBoard .ms, .tmRes .ms { margin-top: 8px; font: 500 11px Oswald; letter-spacing: .2em; color: #e8b04a; text-transform: uppercase; text-align: center; }
.tmRes { margin: 10px auto 4px; max-width: 620px; width: 100%; background: rgba(0,0,0,.3); border: 1px solid rgba(232,176,74,.3); border-left: 3px solid #e8b04a; padding: 6px 8px 8px; overflow-x: auto; }
.tmRes h4 { margin: 2px 0 4px; font: 400 18px 'Bebas Neue', Oswald, sans-serif; letter-spacing: .18em; color: #e8b04a; text-align: left; }
#tmSpec { position: fixed; left: 50%; bottom: max(18px, calc(env(safe-area-inset-bottom) + 10px)); transform: translateX(-50%); z-index: 40; display: none; align-items: center; gap: 8px; background: rgba(14,13,12,.84); border: 1px solid rgba(92,192,255,.45); border-top: 2px solid #5cc0ff; padding: 6px 8px; font-family: Oswald, Arial, sans-serif; color: #ece6d8; border-radius: 3px; max-width: calc(100vw - 24px); }
#tmSpec.show { display: flex; }
#tmSpec .who { text-align: center; min-width: 120px; padding: 0 6px; } #tmSpec .who small { display: block; font: 500 9px Oswald; letter-spacing: .28em; color: #8fc9ee; } #tmSpec .who b { font: 400 20px/1.1 'Bebas Neue', Oswald, sans-serif; letter-spacing: .12em; } #tmSpec .who i { display: block; font: 500 10px Oswald; letter-spacing: .14em; color: #9b9486; font-style: normal; }
#tmSpec button { color: #cfeaff; border-color: rgba(92,192,255,.5); padding: 0 12px; }
#tmBtns { position: fixed; z-index: 31; display: none; gap: 8px; left: calc(max(22px, env(safe-area-inset-left)) + 84px); bottom: calc(52vh - 38px); }
#tmBtns.show { display: flex; }
#tmBtns button { padding: 6px 11px; min-height: 34px; background: rgba(14,13,12,.72); border: 1px solid rgba(232,176,74,.55); color: #e8b04a; font: 12px Oswald, sans-serif; letter-spacing: .2em; border-radius: 3px; touch-action: manipulation; display: inline-flex; align-items: center; gap: 5px; }
#tmBtns button svg { width: 16px; height: 16px; }
body.phone #tmBtns button { padding: 4px 9px; min-height: 30px; font-size: 11px; letter-spacing: .16em; }
body.phone #tmGive .tgi { padding: 4px 4px 4px 7px; }
#tmBtns.dn { left: max(22px, env(safe-area-inset-left)) !important; bottom: max(18px, calc(env(safe-area-inset-bottom) + 10px)); }   /* [content] down: clear of the YOU'RE DOWN card, beside the spectate bar */
@media (max-height: 520px) { #tmGive .hd, #tmBoard .hd { padding: 6px 10px 5px 12px; } #tmGive .hd h3, #tmBoard .hd h3 { font-size: 20px; } #tmGive .bd { gap: 7px; padding: 8px 10px 10px; } #tmGive .gb, #tmGive .ask, #tmGive .x, #tmBoard .x { min-height: 40px; } #tmBoard td { padding: 5px 8px; } }
#tmBtns button.pg { color: #8fd2ff; border-color: rgba(92,192,255,.6); }
`;
function tmDom() {
  if (TM.ui) return TM.ui;
  const st = document.createElement('style'); st.id = 'tmCss'; st.textContent = TCSS; document.head.appendChild(st);
  const layer = document.createElement('div'); layer.id = 'tmLayer'; document.body.appendChild(layer);
  // the quick-chat wheel: six lines round a PING button
  const wheel = document.createElement('div'); wheel.id = 'tmWheel'; if (X.touch) wheel.classList.add('touch');
  const W = X.touch ? 'min(300px, 72vh)' : '330px', B = X.touch ? 'min(80px, 19vh)' : '88px', M = X.touch ? 'min(84px, 20vh)' : '86px';
  wheel.innerHTML = `<div class="wh" style="--W:${W};--B:${B};--M:${M}"><div class="hint">${X.touch ? 'Tap one' : '1–6 · click · Y / Esc to close'}</div>${QC.map((q, i) => { const a = -Math.PI / 2 + i * Math.PI / 3; return `<button class="op" data-i="${i}" style="--c:${q.col};transform-origin:center;left:calc(50% + ${Math.cos(a).toFixed(3)} * var(--W) * .36);top:calc(50% + ${Math.sin(a).toFixed(3)} * var(--W) * .36)">${TSVG(TI[q.id])}${q.text}${X.touch ? '' : `<i>${i + 1}</i>`}</button>`; }).join('')}<button class="mid" data-a="ping">${TSVG(TI.ping)}PING</button><div class="ft"><button data-a="board">${TSVG(TI.team)}Team</button><button data-a="close">✕</button></div></div>`;
  document.body.appendChild(wheel);
  wheel.addEventListener('pointerdown', e => e.stopPropagation());
  wheel.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
  wheel.addEventListener('click', e => {
    e.stopPropagation();
    const b = e.target.closest('button'); if (!b) { wheelClose(); return; }   // a tap outside the wheel closes it
    if (b.dataset.i != null) { quick(+b.dataset.i); wheelClose(); }
    else if (b.dataset.a === 'ping') { wheelClose(); ping(true); }
    else if (b.dataset.a === 'board') { wheelClose(); boardShow(true); }
    else wheelClose();
  });
  for (const b of wheel.querySelectorAll('.op')) { b.addEventListener('pointerenter', () => { TM.hover = +b.dataset.i; }); b.addEventListener('pointerleave', () => { if (TM.hover === +b.dataset.i) TM.hover = null; }); }
  // give / trade
  const give = document.createElement('div'); give.id = 'tmGive'; document.body.appendChild(give);
  give.addEventListener('pointerdown', e => e.stopPropagation());
  give.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('button'); if (!b) return; if (b.classList.contains('x')) giveClose(); else if (b.dataset.g) giveItem(b.dataset.g, +b.dataset.n); else if (b.dataset.z) giveZlux(b.dataset.z); else if (b.dataset.ask) askFor(b.dataset.ask); });
  // the team board
  const board = document.createElement('div'); board.id = 'tmBoard'; document.body.appendChild(board);
  board.addEventListener('pointerdown', e => e.stopPropagation());
  board.addEventListener('click', e => { e.stopPropagation(); if (e.target.closest('.x')) boardShow(false); });
  // spectating bar
  const spec = document.createElement('div'); spec.id = 'tmSpec'; document.body.appendChild(spec);
  spec.innerHTML = `<button data-d="-1" aria-label="Previous friend">◀</button><div class="who"><small>WATCHING</small><b></b><i></i></div><button data-d="1" aria-label="Next friend">▶</button><button data-d="0">${TSVG(TI.eye)}Me</button>`;
  spec.addEventListener('pointerdown', e => e.stopPropagation());
  spec.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('button'); if (!b) return; const d = +b.dataset.d; if (d) specNext(d); else { specStop(); TM.specOff = true; } });
  // touch: TEAM (the wheel) and PING, next to the CHAT button
  const btns = document.createElement('div'); btns.id = 'tmBtns';
  btns.innerHTML = `<button data-a="team" aria-label="Team: quick chat, ping, scores">${TSVG(TI.team)}TEAM</button><button class="pg" data-a="ping" aria-label="Ping what you aim at">${TSVG(TI.ping)}PING</button>`;
  btns.addEventListener('pointerdown', e => e.stopPropagation());
  btns.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
  btns.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 'ping') ping(true); else if (TM.wheel) wheelClose(); else wheelOpen(); });
  document.body.appendChild(btns);
  TM.ui = { layer, wheel, give, board, spec, btns, who: spec.querySelector('.who b'), whoI: spec.querySelector('.who i') };
  return TM.ui;
}
function tmKeys() {
  // capture phase: these keys never reach main.js while one of our panels is open
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || !on()) return;
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    const st = X.G.state;
    if (e.code === 'Escape' && (TM.wheel || TM.give || TM.board)) { e.preventDefault(); e.stopImmediatePropagation(); wheelClose(); giveClose(); boardShow(false); return; }
    if (TM.give) { if (e.code === 'KeyE' || e.code === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); giveClose(); } return; }
    if (!canAct() || MPL.active()) return;
    if (TM.wheel) {
      const n = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Digit6: 5, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3, Numpad5: 4, Numpad6: 5 }[e.code];
      if (n != null) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) { quick(n); wheelClose(); } return; }
      if (e.code === 'KeyY') { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) wheelClose(); return; }
      if (e.code === 'KeyZ') { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) { wheelClose(); ping(); } return; }
      return;
    }
    if (e.code === 'KeyY' && !e.repeat) { e.preventDefault(); wheelOpen(true); return; }
    if (e.code === 'KeyZ' && !e.repeat) { e.preventDefault(); ping(); return; }
    if (e.code === 'KeyK' && !e.repeat) { e.preventDefault(); boardShow(!TM.board); return; }
    if (st === 'dead' && TM.spec && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) { e.preventDefault(); specNext(e.code === 'ArrowLeft' ? -1 : 1); return; }
    if (st === 'dead' && e.code === 'ArrowDown') { if (TM.spec) { specStop(); TM.specOff = true; } else { TM.specOff = false; specStart(); } }
  }, true);
  // hold Y, point at a line, let go: it's said
  addEventListener('keyup', e => { if (e.code !== 'KeyY' || !TM.wheel || !TM.wheel.held) return; const held = performance.now() - TM.wheel.t0; if (held > 320 && TM.hover != null) { quick(TM.hover); wheelClose(); } });
  // the middle mouse button pings too
  addEventListener('mousedown', e => { if (e.button !== 1 || !canAct() || MPL.active()) return; if (e.target && e.target.closest && e.target.closest('#tmWheel,#tmGive,#tmBoard,#tmSpec')) return; e.preventDefault(); ping(); }, true);
}

// ---------------------------------------------------------------- 1 PING
let PM = null;
function pingKit() {
  if (PM) return PM;
  const head = new THREE.SphereGeometry(0.21, 16, 10), tip = new THREE.ConeGeometry(0.175, 0.46, 16, 1, true), core = new THREE.SphereGeometry(0.085, 10, 6);
  tip.rotateX(Math.PI); tip.translate(0, -0.27, 0);
  const ring = new THREE.RingGeometry(0.42, 0.55, 40); ring.rotateX(-Math.PI / 2);
  const halo = new THREE.RingGeometry(0.62, 0.7, 40); halo.rotateX(-Math.PI / 2);
  const tick = new THREE.RingGeometry(0.16, 0.24, 4, 1); tick.rotateX(-Math.PI / 2); tick.rotateY(Math.PI / 4);
  const beam = new THREE.CylinderGeometry(0.025, 0.06, 1, 8, 1, true); beam.translate(0, 0.5, 0);
  PM = { head, tip, core, ring, halo, tick, beam, mats: {} };
  return PM;
}
function pingMats(kind) {
  const K = pingKit(); if (K.mats[kind]) return K.mats[kind];
  const c = new THREE.Color(PK[kind].col), basic = o => new THREE.MeshBasicMaterial({ color: c, transparent: true, depthWrite: false, fog: false, toneMapped: false, ...o });
  return K.mats[kind] = {
    pin: basic({ opacity: 0.96, depthTest: false }),                 // shows through walls, like a real waypoint
    core: new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false, transparent: true, opacity: 0.95, fog: false, toneMapped: false }),
    ring: basic({ opacity: 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    tick: basic({ opacity: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    beam: basic({ opacity: 0.32, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  };
}
function pingMesh(kind) {
  const K = pingKit(), M = pingMats(kind), g = new THREE.Group();
  const pin = new THREE.Group(); g.add(pin);
  for (const [geo, m] of [[K.head, M.pin], [K.tip, M.pin], [K.core, M.core]]) { const o = new THREE.Mesh(geo, m); o.renderOrder = 990; o.frustumCulled = false; pin.add(o); }
  const ring = new THREE.Mesh(K.ring, M.ring); ring.position.y = 0.04; ring.renderOrder = 5; g.add(ring);
  const tick = new THREE.Mesh(K.tick, M.tick); tick.position.y = 0.045; g.add(tick);
  const halo = new THREE.Mesh(K.halo, M.ring.clone()); halo.position.y = 0.05; halo.material.blending = THREE.AdditiveBlending; g.add(halo);
  const beam = new THREE.Mesh(K.beam, M.beam); g.add(beam);
  for (const o of [ring, tick, halo, beam]) { o.castShadow = o.receiveShadow = false; o.renderOrder = o.renderOrder || 6; }
  g.userData = { pin, halo, beam, ring };
  return g;
}
const _o = V(), _d = V(), _p = V(), _q = V();
const _rc = new THREE.Raycaster(), _ndc = new THREE.Vector2();
// what are you pointing at? the cursor (touch: the middle of the screen) → { kind, x, y, z, zid, c }
function aimTarget() {
  const G = X.G, cam = X.camera, P = X.getP(), W = X.world;
  const mx = G.mouse && G.mouse.x != null && !X.touch ? G.mouse.x : innerWidth / 2, my = G.mouse && G.mouse.y != null && !X.touch ? G.mouse.y : innerHeight / 2;
  _ndc.set(mx / innerWidth * 2 - 1, -(my / innerHeight) * 2 + 1); _rc.setFromCamera(_ndc, cam);
  const o = _o.copy(_rc.ray.origin), d = _d.copy(_rc.ray.direction);
  const MAXT = 90;
  let tw = MAXT; const wh = W.ray ? W.ray(o, d, MAXT, true) : null; if (wh && wh.t < tw) tw = wh.t;
  // the ground (and floors) along the ray
  let tg = null, prevT = 0;
  for (let t = 0.5; t <= tw + 0.01; t += 0.5) {
    const x = o.x + d.x * t, z = o.z + d.z * t, y = o.y + d.y * t, gy = W.groundY ? W.groundY(x, z, (P && P.s.gy) || 0) : 0;
    if (y <= gy + 0.02) { let a = prevT, b = t; for (let k = 0; k < 6; k++) { const m = (a + b) / 2, yy = o.y + d.y * m, gg = W.groundY ? W.groundY(o.x + d.x * m, o.z + d.z * m, (P && P.s.gy) || 0) : 0; if (yy <= gg + 0.02) b = m; else a = m; } tg = b; break; }
    prevT = t;
  }
  const tEnd = Math.min(tw, tg ?? tw);
  // a zombie near the line (the one the crosshair is on wins)
  let best = null, bs = 1e9;
  const au = G.aimUnit && G.aimUnit.zombie && G.aimUnit.alive ? G.aimUnit : null;
  if (au) best = au;
  else for (const u of Z.list) {
    if (!u.active || !u.alive || !u.s.visible) continue;
    _p.set(u.s.pos.x, (u.s.pos.y || 0) + 1.1, u.s.pos.z);
    const t = _q.copy(_p).sub(o).dot(d); if (t < 1 || t > Math.min(80, tEnd + 2)) continue;
    const off = _q.copy(o).addScaledVector(d, t).distanceTo(_p), lim = 0.9 + t * 0.035;
    if (off > lim) continue; const sc = off / lim + t * 0.004; if (sc < bs) { bs = sc; best = u; }
  }
  if (best) return { kind: best.bossT || best.big ? 'boss' : 'zombie', x: best.s.pos.x, y: best.s.gy ?? (best.s.pos.y || 0), z: best.s.pos.z, zid: best.netId || null, u: best };
  // something to search (cupboards, cars, bodies) near where the ray stops
  let cb = null, cd = 1e9;
  for (const c of W.containers || []) {
    if (c.x == null || c.searched || c.hidden) continue; const cy = (c.y != null ? c.y : 0.8);
    _p.set(c.x, cy, c.z); const t = _q.copy(_p).sub(o).dot(d); if (t < 0.5 || t > Math.min(40, tEnd + 1.2)) continue;
    const off = _q.copy(o).addScaledVector(d, t).distanceTo(_p); if (off > 0.75 + t * 0.02) continue;
    if (off + t * 0.01 < cd) { cd = off + t * 0.01; cb = c; }
  }
  if (cb) return { kind: 'loot', x: cb.x, y: cb.floorY ?? (W.groundY ? W.groundY(cb.x, cb.z, Math.max(0, (cb.y ?? 0.8) - 0.9)) : 0), z: cb.z, c: cb };
  // a spot: where the line meets the ground, or the foot of the wall it hits
  const t = Math.min(tEnd, MAXT - 1), x = o.x + d.x * t, z = o.z + d.z * t;
  let y = W.groundY ? W.groundY(x, z, (P && P.s.gy) || 0) : 0;
  if (tg == null && wh) { const back = Math.max(0, t - 0.4); const x2 = o.x + d.x * back, z2 = o.z + d.z * back; return { kind: 'go', x: x2, y: W.groundY ? W.groundY(x2, z2, Math.max(0, o.y + d.y * back - 1)) : 0, z: z2 }; }
  return { kind: 'go', x, y, z };
}
const r2 = x => Math.round(x * 100) / 100;
function ping(fromBtn) {
  if (!canAct() || MPL.active()) return;
  const n = performance.now(); TM.pingT = TM.pingT.filter(t => n - t < 4000);
  if (TM.pingT.length >= 5 || n - (TM.pingT[TM.pingT.length - 1] || 0) < 350) { X.toast('Slow down with the pings', 'grey'); return; }
  const a = aimTarget(); if (!a) return;
  TM.pingT.push(n);
  const id = NET.localId * 1000 + (++TM.seq % 1000);
  const d = { pid: id, kd: a.kind, x: r2(a.x), y: r2(a.y), z: r2(a.z), zid: a.zid || 0 };
  NET.event('ping', d);
  pingAdd({ ...d, from: NET.localId }, a.u || null);
  try { const P = X.getP(); if (P && P.alive && P.s.playUp && !fromBtn) P.s.playUp('Interact', { rate: 1.5, fade: 0.08, fadeAt: 0.5 }); } catch { }
}
function pingAdd(e, unit = null) {
  const kind = PK[e.kd] ? e.kd : 'go', K = PK[kind];
  if (!TM.ui) tmDom();
  // one live ping per player per kind (a new "Go here" moves your old one); never more than 10 in all
  for (const p of TM.pings.slice()) if (p.from === e.from && (p.kind === kind || (p.follow && p.follow === e.followId))) pingDrop(p);
  while (TM.pings.length >= 10) pingDrop(TM.pings[0]);
  const g = pingMesh(kind); g.position.set(e.x, e.y || 0, e.z); X.scene.add(g);
  const el = document.createElement('div'); el.className = 'tml'; el.style.setProperty('--c', K.css);
  el.innerHTML = `${TSVG(TI[K.icon])}<span><b>${K.label}</b><small></small></span><i class="ar"></i>`; TM.ui.layer.appendChild(el);
  const p = { id: e.pid, from: e.from, kind, g, el, sm: el.querySelector('small'), ar: el.querySelector('.ar'), t: 0, life: K.life, unit: unit || (e.zid ? NET.zombieByNetId(e.zid) : null), follow: e.followId || null, w: 0, h: 0, lastTxt: '' };
  TM.pings.push(p);
  const mine = e.from === NET.localId;
  if (!mine) { try { X.SND.phoneTap && X.SND.phoneTap(); setTimeout(() => X.SND.phoneTap && X.SND.phoneTap(), 90); } catch { } }
  else { try { X.SND.phoneTap && X.SND.phoneTap(); } catch { } }
  if (!e.followId) CHAT.callout({ from: e.from, name: tmName(e.from), color: tmCol(e.from), text: K.label + (kind === 'loot' ? '' : '') });
  return p;
}
function pingDrop(p) {
  const i = TM.pings.indexOf(p); if (i >= 0) TM.pings.splice(i, 1);
  p.g.removeFromParent(); p.g.userData.halo.material.dispose(); p.el.remove();
}
const _cl = V(), _cq = new THREE.Quaternion();
// where a world point lands on screen; off-screen / behind you → pinned to the screen edge with the way to turn
function placeOnScreen(el, ar, pos, wpx, hpx, margin = 14) {
  const cam = X.camera, W = innerWidth, H = innerHeight;
  _cl.copy(pos).project(cam);
  const inFront = _cl.z < 1 && _cl.z > -1;
  let sx = (_cl.x * 0.5 + 0.5) * W, sy = (-_cl.y * 0.5 + 0.5) * H;
  const onScr = inFront && sx > margin && sx < W - margin && sy > margin + 30 && sy < H - margin;
  if (onScr) { el.classList.remove('edge'); el.style.transform = `translate(${(sx - wpx / 2).toFixed(1)}px, ${(sy - hpx).toFixed(1)}px)`; return true; }
  // the direction in the camera's own frame (x right, y up): robust behind the camera too
  _cq.copy(cam.quaternion).invert(); _q.copy(pos).sub(cam.position).applyQuaternion(_cq);
  let vx = _q.x, vy = -_q.y; if (Math.hypot(vx, vy) < 1e-3) { vx = 0; vy = 1; }
  // the edge box keeps clear of the top HUD (clock, chapter) and the bottom bars
  const x0 = margin + wpx / 2, x1 = W - margin - wpx / 2, y0 = Math.min(H / 2 - 10, 78 + hpx / 2), y1 = Math.max(H / 2 + 10, H - 64 - hpx / 2), cx = W / 2, cy = (y0 + y1) / 2;
  const s = Math.min((vx > 0 ? x1 - cx : cx - x0) / Math.max(1e-3, Math.abs(vx)), (vy > 0 ? y1 - cy : cy - y0) / Math.max(1e-3, Math.abs(vy)));
  const ex = cx + vx * s, ey = cy + vy * s, ang = Math.atan2(vy, vx);
  el.classList.add('edge'); el.style.transform = `translate(${(ex - wpx / 2).toFixed(1)}px, ${(ey - hpx / 2).toFixed(1)}px)`;
  if (ar) ar.style.transform = `translate(${(Math.cos(ang) * (wpx / 2 + 10)).toFixed(1)}px, ${(Math.sin(ang) * (hpx / 2 + 10)).toFixed(1)}px) rotate(${ang.toFixed(3)}rad)`;
  return false;
}
function pingsStep(dt) {
  if (!TM.pings.length) return;
  const cam = X.camera;
  for (const p of TM.pings.slice()) {
    p.t += dt;
    const u = p.unit;
    if (u) { if (!u.active || !u.alive) { if (p.t < p.life - 1.2) p.t = p.life - 1.2; } else p.g.position.set(u.s.pos.x, u.s.gy ?? (u.s.pos.y || 0), u.s.pos.z); }
    if (p.follow != null) { const f = p.follow === NET.localId ? X.getP() : remote(p.follow); if (f && f.s) p.g.position.set(f.s.pos.x, f.s.gy ?? (f.s.pivot ? f.s.pivot.position.y : 0), f.s.pos.z); }
    if (p.t >= p.life) { pingDrop(p); continue; }
    const D = p.g.userData, k = p.t, fade = Math.min(1, k * 4, (p.life - k) / 1.2);
    const tall = u ? (u.big ? 3.6 : 2.5) : p.kind === 'loot' ? 1.9 : 2.3;
    D.pin.position.y = tall + Math.sin(k * 3) * 0.08; D.pin.rotation.y = k * 1.4;
    const dist = cam.position.distanceTo(p.g.position);
    D.pin.scale.setScalar(Math.max(1, dist / 14));   // stays readable far away
    D.beam.scale.set(1, tall - 0.2, 1); D.beam.visible = dist > 3;
    const ph = (k * 0.9) % 1; D.halo.scale.setScalar(1 + ph * 1.8); D.halo.material.opacity = 0.7 * (1 - ph) * fade;
    const near = Math.min(1, Math.max(0, (dist - 1.5) / 3.5));   // [content] right in front of the lens (spectating, standing on it): faint, so it never blots out the view
    D.pin.children[0].material.opacity = 0.96 * fade * (0.12 + 0.88 * near); D.pin.children[2].material.opacity = 0.95 * fade * (0.12 + 0.88 * near);
    D.ring.material.opacity = 0.85 * fade;
    // the label: over the pin, or on the screen edge
    _p.copy(p.g.position); _p.y += tall + 0.45 * D.pin.scale.x;
    if (!p.w) { p.w = p.el.offsetWidth || 110; p.h = p.el.offsetHeight || 34; }
    const txt = `${tmName(p.from)} · ${Math.round(Math.hypot(p.g.position.x - X.getP().s.pos.x, p.g.position.z - X.getP().s.pos.z))} m`;
    if (txt !== p.lastTxt) { p.lastTxt = txt; p.sm.textContent = txt; p.w = 0; }
    const onS = placeOnScreen(p.el, p.ar, _p, p.w || 110, p.h || 34, 18);
    p.el.style.opacity = (onS || dist > (u ? 0 : 3) ? fade : 0).toFixed(2);   // (right under your feet and out of view: no edge label; a marked zombie always shows) [content]
  }
}

// ---------------------------------------------------------------- 2 QUICK CHAT
function wheelOpen(held = false) {
  if (!canAct() || MPL.active()) return;
  const ui = tmDom(); giveClose(); boardShow(false);
  TM.wheel = { t0: performance.now(), held }; TM.hover = null;
  ui.wheel.classList.add('show');
  if (X.keys) X.keys.clear(); X.G.mouse.left = X.G.mouse.right = false;
}
function wheelClose() { if (!TM.wheel) return; TM.wheel = null; TM.hover = null; if (TM.ui) TM.ui.wheel.classList.remove('show'); }
let qcLast = 0;
function quick(i) {
  const q = QC[i]; if (!q || !on()) return;
  const n = performance.now(); if (n - qcLast < 900) return; qcLast = n;
  NET.event('qc', { i });
  sayQuick(NET.localId, i);
}
function sayQuick(from, i) {
  const q = QC[i]; if (!q) return;
  const u = from === NET.localId ? X.getP() : remote(from);
  const col = tmCol(from);
  CHAT.callout({ from, name: tmName(from), color: col, text: q.text });
  // the voice: a real recording from that person's mouth (their own pitch), where they stand
  if (u && u.s) {
    const pos = V(u.s.pos.x, (u.s.pos.y || 0) + 1.6, u.s.pos.z), fem = femaleOf(from);
    try { for (const k of q.v) { if (X.SND.canVoice && !X.SND.canVoice(k, fem)) continue; if (X.SND.voice(k, from === NET.localId ? null : pos, { female: fem, max: 120, pri: 1, gain: 1.1, dur: 2.2 })) break; } } catch { }
  }
  // the bubble over their head (yours shows too, so you see what you said)
  if (from !== NET.localId) CHAT.bubble(from, q.text, { qc: true, color: q.col, svg: TSVG(TI[q.id]), who: nameOf(from), t: 4.5 });
  else X.toast(`You: ${q.text}`, 'grey');
  if (q.mark && u && u.s) pingAdd({ pid: from * 1000 + 999, from, kd: q.mark, x: u.s.pos.x, y: u.s.gy ?? (u.s.pivot ? u.s.pivot.position.y : 0), z: u.s.pos.z, followId: from });
}

// ---------------------------------------------------------------- 3 GIVE / TRADE
const GIVE_CATS = ['food', 'drink', 'med', 'ammo', 'throw', 'tool', 'quest'];
const iconOf = id => icon(ITEM_ICON[id] || 'box');
function giveOpen(u) {
  if (!u || !on()) return;
  const ui = tmDom(); wheelClose(); boardShow(false);
  TM.give = { id: u.netId }; giveRender();
  ui.give.classList.add('show');
  if (X.keys) X.keys.clear(); X.G.mouse.left = X.G.mouse.right = false;
}
function giveClose() { if (!TM.give) return; TM.give = null; if (TM.ui) TM.ui.give.classList.remove('show'); }
function giveRender() {
  if (!TM.give || !TM.ui) return;
  const keep = (TM.ui.give.querySelector('.bd') || {}).scrollTop || 0;
  const G = X.G, inv = G.inv || {}, nm = nameOf(TM.give.id), z = Math.floor(inv.zlux || 0);
  const items = Object.keys(inv).filter(k => inv[k] > 0 && ITEMS[k] && GIVE_CATS.includes(ITEMS[k].cat)).sort((a, b) => GIVE_CATS.indexOf(ITEMS[a].cat) - GIVE_CATS.indexOf(ITEMS[b].cat));
  const tiles = items.map(k => { const n = inv[k], ammo = ITEMS[k].cat === 'ammo', step = ammo ? Math.min(n, 10) : 1; return `<div class="tgi">${iconOf(k)}<span>${esc(ITEMS[k].name)}<small>you have ${n}</small></span><button class="gb" data-g="${k}" data-n="${step}">+${step}</button>${n > step ? `<button class="gb" data-g="${k}" data-n="${n}">All</button>` : ''}</div>`; }).join('');
  const zb = [10, 50, 100].filter(v => v <= z).map(v => `<button class="gb" data-z="${v}">${v}</button>`).join('') + (z > 0 ? `<button class="gb" data-z="all">All</button>` : '');
  TM.ui.give.innerHTML = `<div class="hd">${TSVG(TI.give)}<h3>Give / trade<small>WITH ${esc(nm.toUpperCase())} · STAY CLOSE</small></h3><button class="x" aria-label="Close">✕</button></div>
  <div class="bd"><div class="sec">Supplies</div>${tiles ? `<div class="grid">${tiles}</div>` : '<div class="none">Nothing in your pack to give.</div>'}
  <div class="sec">zLux</div><div class="row"><span class="zl">${icon('coin')}${z}</span>${zb || '<span class="none">No zLux on you</span>'}</div>
  <div class="sec">Ask ${esc(nm)} for</div><div class="row">${[['food', 'Food'], ['water', 'Water'], ['ammo', 'Ammo'], ['meds', 'Meds'], ['zlux', 'zLux']].map(([k, t]) => `<button class="ask" data-ask="${k}">${t}</button>`).join('')}</div></div>`;   /* [content] (supplies first: on a phone they're what you see without scrolling) */
  if (keep) { const bd = TM.ui.give.querySelector('.bd'); if (bd) bd.scrollTop = keep; }   /* [content] (a give doesn't jump the list back to the top) */
}
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function giveTarget() { const u = TM.give && NET.proxies().find(q => q.netId === TM.give.id); return u && u.alive && !u.gone ? u : null; }
function giveItem(id, n) {
  const u = giveTarget(); if (!u) { giveClose(); return; }
  let k = 0; for (let i = 0; i < n; i++) { if (!X.take(id)) break; k++; }
  if (!k) return;
  if (id === 'lantern' && !(X.G.inv.lantern > 0) && LANTERN.carrying()) LANTERN.carry(false);   /* [content] (no glowing lantern left in your hand) */
  if (id === 'flashlight' && !(X.G.inv.flashlight > 0)) X.G.flashlight = false;
  NET.event('gift', { id, n: k }, { to: u.netId });
  X.toast(`You gave ${u.name} ${k > 1 ? k + ' × ' : ''}${ITEMS[id].name}`, 'good'); X.reach && X.reach();
  try { X.SND.mech && X.SND.mech('switch'); } catch { }
  giveRender();
}
function giveZlux(v) {
  const u = giveTarget(); if (!u) { giveClose(); return; }
  const inv = X.G.inv, have = Math.floor(inv.zlux || 0), n = v === 'all' ? have : Math.min(have, +v || 0); if (n <= 0) return;
  inv.zlux = have - n; if (zluxLast != null) zluxLast = Math.max(0, zluxLast - n);
  NET.event('gift', { id: 'zlux', n }, { to: u.netId });
  X.toast(`You gave ${u.name} ${n} zLux`, 'good'); X.reach && X.reach();
  giveRender();
}
function askFor(what) {
  const u = giveTarget(); if (!u) { giveClose(); return; }
  const n = performance.now(); if (n - (TM.askT || 0) < 1500) return; TM.askT = n;
  NET.event('ask', { w: what }, { to: u.netId });
  X.toast(`You asked ${u.name} for ${what === 'meds' ? 'meds' : what}`, 'grey');
}
function giftIn(e) {
  const nm = nameOf(e.from), n = Math.max(1, Math.min(999, e.n | 0));
  if (e.id === 'zlux') { const inv = X.G.inv; if (!inv) return; inv.zlux = (inv.zlux || 0) + n; if (zluxLast != null) zluxLast += n; X.toast(`${nm} gave you ${n} zLux`, 'good'); }
  else if (ITEMS[e.id] && GIVE_CATS.includes(ITEMS[e.id].cat)) { const add = window.ZA && window.ZA.addItem; if (add) add(e.id, n); else for (let i = 0; i < n; i++) X.giveMe(e.id, nm); X.toast(`${nm} gave you ${n > 1 ? n + ' × ' : ''}${ITEMS[e.id].name}`, 'good'); }
  else return;
  CHAT.system(`${nm} gave you ${e.id === 'zlux' ? n + ' zLux' : (n > 1 ? n + ' × ' : '') + ITEMS[e.id].name}`);
  try { X.SND.phoneTap && X.SND.phoneTap(); } catch { }
  if (TM.give) giveRender();
}

// ---------------------------------------------------------------- 4 SPECTATE (down, waiting for a friend)
function specList() { return NET.players().filter(p => !p.me && p.unit && p.unit.alive && !p.unit.gone); }
function specStart() {
  const L = specList(); if (!L.length) return false;
  const ui = tmDom(); TM.spec = { id: L[0].id, cam: null, look: null }; ui.spec.classList.add('show'); specLabel(); return true;
}
function specStop() { if (!TM.spec) return; TM.spec = null; if (TM.ui) TM.ui.spec.classList.remove('show'); }
function specNext(d) {
  const L = specList(); if (!L.length) { specStop(); return; }
  if (!TM.spec) { specStart(); return; }
  const i = L.findIndex(p => p.id === TM.spec.id); TM.spec.id = L[((i < 0 ? 0 : i + d) % L.length + L.length) % L.length].id; TM.spec.cam = null; specLabel();
}
function specLabel() { if (!TM.spec || !TM.ui) return; const p = NET.players().find(q => q.id === TM.spec.id); TM.ui.who.textContent = p ? p.name : '—'; TM.ui.who.style.color = tmCol(TM.spec.id); TM.ui.whoI.textContent = p && p.hp != null ? `${Math.round(p.hp)} HP${X.touch ? '' : ' · ← → switch · ↓ you'}` : ''; }
function specStep(dt) {
  const G = X.G, down = on() && G.state === 'dead' && REV.isDown();
  if (!down) { if (TM.spec) specStop(); TM.downT = 0; TM.specOff = false; return; }
  TM.downT = (TM.downT || 0) + dt;
  if (!TM.spec && !TM.specOff && TM.downT > 2.5) specStart();
  if (TM.spec) { const L = specList(); if (!L.some(p => p.id === TM.spec.id)) { if (L.length) specNext(1); else specStop(); } }
  if (TM.spec && (TM.specLblT = (TM.specLblT || 0) - dt) <= 0) { TM.specLblT = 0.25; specLabel(); }
}
const _sh = V(), _sd = V(), _sc = V();
// main.js updateCamera(), after the camera is placed: while you watch a friend, the camera is behind them instead.
// You can still look round (drag / right-drag turns G.camYaw / camPitch as usual). true = the camera is ours this frame.
export function specCam(camera, camPos, dt) {
  if (!TM.spec) return false;
  const p = NET.players().find(q => q.id === TM.spec.id), u = p && p.unit; if (!u || !u.s) return false;
  const G = X.G, s = u.s;
  let hx = s.pos.x, hz = s.pos.z, hy = (s.pivot ? s.pivot.position.y : 0) + 1.55;
  if (p.veh && (p.veh[0] === 'c' || p.veh[0] === 'b') && X.vehicle) { const Vh = X.vehicle(p.veh); if (Vh) { hx = Vh.g.position.x; hz = Vh.g.position.z; hy = Vh.g.position.y + 1.8; } }
  if (p.veh && p.veh[0] === 'r' && X.vehicle) { const dr = NET.players().find(q => q.id === p.veh[1]); const Vh = dr && dr.veh && X.vehicle(dr.veh); if (Vh) { hx = Vh.g.position.x; hz = Vh.g.position.z; hy = Vh.g.position.y + 1.8; } }
  _sh.set(hx, hy, hz);
  const yaw = G.camYaw, pt = Math.max(-0.9, Math.min(0.5, G.camPitch || -0.2));
  _sd.set(Math.sin(yaw) * Math.cos(pt), Math.sin(pt), Math.cos(yaw) * Math.cos(pt));
  let dist = p.veh && p.veh[0] !== 'b' ? 7 : 4.2;
  _q.copy(_sd).negate();
  const hit = X.world.ray ? X.world.ray(_sh, _q, dist + 0.3, true) : null; if (hit && hit.t < dist + 0.3) dist = Math.max(0.8, hit.t - 0.3);
  _sc.copy(_sh).addScaledVector(_sd, -dist); _sc.y += 0.35;
  if (!TM.spec.cam) TM.spec.cam = _sc.clone(); else TM.spec.cam.lerp(_sc, 1 - Math.exp(-10 * dt));
  camera.position.copy(TM.spec.cam); camera.lookAt(_sh.x + _sd.x * 6, _sh.y + _sd.y * 6 + 0.1, _sh.z + _sd.z * 6);
  if (camPos) camPos.copy(camera.position);
  return true;
}
export const spectating = () => !!TM.spec;

// ---------------------------------------------------------------- 5 TEAM SCORES
function myStats() { const G = X.G; return { k: (G.stats && G.stats.kills) || 0, d: Math.round(TM.st.dmg), r: TM.st.revives, x: TM.st.deaths, z: Math.round(TM.st.zlux) }; }
// (on the wire as kl/dm/rv/dn/zl: an event's own type rides in 'k')
const wire = s => ({ kl: s.k, dm: s.d, rv: s.r, dn: s.x, zl: s.z });
function statsSend(force) {
  const s = myStats(), j = JSON.stringify(s);
  if (!force && j === TM.sentJ) return; TM.sentJ = j;
  NET.event('tst', wire(s));
}
function statsIn(e) { const p = NET.players().find(q => q.id === e.from); TM.peers.set(e.from, { name: (p && p.name) || (TM.peers.get(e.from) || {}).name || 'A friend', k: e.kl | 0, d: e.dm | 0, r: e.rv | 0, x: e.dn | 0, z: e.zl | 0 }); if (TM.board) boardRender(); }
const scoreOf = s => s.k * 10 + s.r * 60 + s.d * 0.08 + s.z * 0.15 - s.x * 25;
function teamRows() {
  const rows = [{ id: NET.localId, name: myName() + ' (you)', ...myStats() }];
  for (const [id, s] of TM.peers) { const p = NET.players().find(q => q.id === id); rows.push({ id, ...s, name: p ? p.name : s.name }); }
  rows.sort((a, b) => scoreOf(b) - scoreOf(a));
  return rows;
}
function boardTable() {
  const rows = teamRows(), mvp = rows.length > 1 && scoreOf(rows[0]) > 0 ? rows[0] : null;
  const tr = rows.map(r => `<tr class="${r === mvp ? 'mvp' : ''}"><td style="color:${tmCol(r.id)}">${esc(r.name)}${r === mvp ? `<span class="cr" title="MVP">${TSVG(TI.crown)}</span>` : ''}</td><td>${r.k}</td><td>${r.r}</td><td>${r.d}</td><td>${r.x}</td><td>${r.z}</td></tr>`).join('');
  return `<table><thead><tr><th>Survivor</th><th>Kills</th><th>Revives</th><th>Damage</th><th>Downs</th><th>zLux</th></tr></thead><tbody>${tr}</tbody></table>${mvp ? `<div class="ms">MVP · ${esc(mvp.name.replace(' (you)', ''))}${mvp.id === NET.localId ? ' — that\'s you!' : ''}</div>` : ''}`;
}
function boardRender() { if (!TM.ui || !TM.board) return; TM.ui.board.innerHTML = `<div class="hd">${TSVG(TI.team)}<h3>Team<small>${NET.roomCode() ? 'ROOM ' + esc(NET.roomCode()) + ' · ' : ''}${X.touch ? 'TAP ✕ TO CLOSE' : 'K OR ESC TO CLOSE'}</small></h3><button class="x" aria-label="Close">✕</button></div><div class="bd">${boardTable()}</div>`; }
function boardShow(v) {
  if (v) { if (!on()) return; const ui = tmDom(); wheelClose(); giveClose(); TM.board = true; statsSend(true); boardRender(); ui.board.classList.add('show'); }
  else { if (!TM.board) return; TM.board = false; if (TM.ui) TM.ui.board.classList.remove('show'); }
}
// the result screen (main.js endRun builds #resultPanel): the team's table goes in above the buttons, and keeps
// filling in while the others play on
function resultBoard(dt) {
  if (!on() || X.G.state !== 'result') { TM.resEl = null; return; }
  const panel = document.getElementById('resultPanel'); if (!panel) return;
  if (!TM.resEl || !panel.contains(TM.resEl)) {
    TM.resEl = document.createElement('div'); TM.resEl.className = 'tmRes';
    const b = panel.querySelector('.btns'); if (b) panel.insertBefore(TM.resEl, b); else panel.appendChild(TM.resEl);
    TM.resT = 0; statsSend(true);
  }
  if ((TM.resT -= dt) <= 0) { TM.resT = 1; const h = `<h4>The team</h4>${boardTable()}`; if (TM.resEl.innerHTML !== h) TM.resEl.innerHTML = h; }
}

// ---------------------------------------------------------------- 6 FRIENDS OFF-SCREEN / BEHIND WALLS
function arrowsStep() {
  const G = X.G, P = X.getP(), show = on() && ['play', 'dead', 'bag'].includes(G.state) && P;
  const seen = new Set();
  if (show) for (const p of NET.players()) {
    if (p.me || !p.unit || p.unit.gone) continue;
    const u = p.unit, s = u.s; if (!s) continue;
    if (TM.spec && TM.spec.id === p.id) continue;
    const inCar = p.veh && p.veh[0] !== 'b';
    if (NET.tagShown(p.id) && !inCar) continue;   // the name tag is on screen: that's enough
    seen.add(p.id);
    let a = TM.arrows.get(p.id);
    if (!a) { a = { el: document.createElement('div'), w: 0, h: 0, txt: '' }; a.el.className = 'tma'; a.el.innerHTML = '<i class="ar"></i><div class="dm"></div><b></b><small></small>'; a.b = a.el.querySelector('b'); a.sm = a.el.querySelector('small'); a.ar = a.el.querySelector('.ar'); tmDom().layer.appendChild(a.el); TM.arrows.set(p.id, a); }
    a.el.style.setProperty('--c', tmCol(p.id));
    let hx = s.pos.x, hz = s.pos.z;
    if (inCar && X.vehicle) { const vv = p.veh[0] === 'r' ? (NET.players().find(q => q.id === p.veh[1]) || {}).veh : p.veh, Vh = vv && X.vehicle(vv); if (Vh) { hx = Vh.g.position.x; hz = Vh.g.position.z; } }
    _p.set(hx, (s.pivot ? s.pivot.position.y : 0) + 2.1, hz);
    const dm = Math.round(Math.hypot(hx - P.s.pos.x, hz - P.s.pos.z)), down = !u.alive && !u.out;
    const txt = `${p.name}|${down ? 'DOWN · ' : ''}${dm} m`;
    if (txt !== a.txt) { a.txt = txt; a.b.textContent = p.name; a.sm.textContent = `${down ? 'DOWN · ' : ''}${dm} m`; a.w = 0; }
    a.el.classList.toggle('down', down);
    if (!a.w) { a.w = a.el.offsetWidth || 70; a.h = a.el.offsetHeight || 40; }
    a.el.style.display = '';
    placeOnScreen(a.el, a.ar, _p, a.w, a.h, 22);
  }
  for (const [id, a] of TM.arrows) if (!seen.has(id)) { if (!NET.players().some(q => q.id === id)) { a.el.remove(); TM.arrows.delete(id); } else a.el.style.display = 'none'; }
}

// ---------------------------------------------------------------- the frame + the events
// small phones: the TEAM / PING pair sits under the chat log; when that lands on the move stick's resting ring, it goes
// just to the right of the ring instead (a thumb reaching for the stick never opens the wheel by mistake)
function btnsPlace(b) {
  if (!b.classList.contains('show')) return;
  const st = document.getElementById('tcStick'); if (!st || !st.classList.contains('show') || !st.classList.contains('idle')) return;
  const s = st.getBoundingClientRect(); if (!s.width) return;
  b.style.left = ''; const r = b.getBoundingClientRect();
  const hit = r.left < s.right + 6 && s.left - 6 < r.right && r.top < s.bottom + 6 && s.top - 6 < r.bottom;
  const want = hit ? Math.round(s.right + 10) + 'px' : '';
  b.style.left = want;
}
function teamStep(dt) {
  if (!on()) { if (TM.ui && (TM.pings.length || TM.wheel || TM.give || TM.board || TM.spec || TM.arrows.size)) teamReset(); if (TM.ui) TM.ui.btns.classList.remove('show'); return; }
  const ui = tmDom(), G = X.G;
  ui.btns.classList.toggle('show', !!X.touch && ['play', 'dead'].includes(G.state) && !CHAT.isTyping() && !MPL.active());
  ui.btns.classList.toggle('dn', G.state === 'dead');   // [content]
  if (X.touch && (TM.btnT = (TM.btnT || 0) - dt) <= 0) { TM.btnT = 0.5; btnsPlace(ui.btns); }   // [content] TEAM / PING clear of the move stick's resting ring
  if (!TM.hintDone && G.state === 'play') { TM.hintDone = true; CHAT.system(X.touch ? 'TEAM: quick chat + scores · PING: mark it · USE by a friend: give' : 'Z (or middle click) ping · Y quick chat · K team scores · E next to a friend: give / trade'); }
  if (TM.wheel && !canAct()) wheelClose();
  if (TM.board && !['play', 'dead', 'bag'].includes(G.state)) boardShow(false);
  if (TM.give) { const u = giveTarget(), P = X.getP(); if (!u || !P || !P.alive || G.state !== 'play' || Math.hypot(u.s.pos.x - P.s.pos.x, u.s.pos.z - P.s.pos.z) > 3.6) { giveClose(); if (u && P && P.alive) X.toast('Too far away to hand things over', 'grey'); } }
  pingsStep(dt); specStep(dt); arrowsStep(); resultBoard(dt);
  if ((TM.sendT -= dt) <= 0) { TM.sendT = 2; statsSend(false); if ((TM.fullT = (TM.fullT || 0) + 1) % 5 === 0) statsSend(true); }
}
function teamEvent(e) {
  switch (e.k) {
    case 'ping': if (['play', 'dead', 'bag', 'result'].includes(X.G.state)) pingAdd(e); return true;
    case 'qc': if (['play', 'dead', 'bag', 'result'].includes(X.G.state)) sayQuick(e.from, e.i | 0); return true;
    case 'gift': giftIn(e); return true;
    case 'ask': { const w = { food: 'food', water: 'water', ammo: 'ammo', meds: 'meds', zlux: 'zLux' }[e.w] || 'supplies', nm = nameOf(e.from); CHAT.callout({ from: e.from, name: nm, color: tmCol(e.from), text: `Can you spare ${w}?` }); X.toast(`${nm} is asking you for ${w} — ${X.touch ? 'USE' : 'E'} next to them to give`, 'grey'); try { X.SND.phoneTap && X.SND.phoneTap(); } catch { } return true; }
    case 'tst': statsIn(e); return true;
  }
  return false;
}
export const _team = { TM, ping, quick, giveOpen, aimTarget, specStart, boardShow, wheelOpen, wheelClose, get X() { return X; } };   // [content] (tests)
