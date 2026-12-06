// mplobby.js — [mplobby] the 3D pre-game lobby: once you're in a room (before the host presses Start) everybody stands
// in a small, closed-off, calm place for the room's map, as their own chosen character — and can walk, jump, wave,
// cheer and dance, see each other's name tags, talk (proximity voice: voice.js) and chat (chat.js bubbles).
//   maple   — a fenced backyard          desert  — a walled courtyard      prison — the yard behind the fence
//   jungle  — the beach camp             stadium — the dressing room and the players' tunnel
// The places are small sets of their own (their own THREE.Scene, drawn instead of the game while you're here): no map
// reload when the host switches map, nothing to stream on an iPhone, no zombies anywhere. Invisible walls (a bounding
// rectangle + boxes round the solid things) keep everybody in. The room panel (players, ready, characters, rules, chat)
// is an overlay you open / close (ROOM button, Tab). When the host presses Start, mp.js takes everyone into the game.
// mp.js owns this: init(ctx) once; enter() / exit() as you join / leave a room's lobby; frame(dt) every frame while on.
// Positions go out as 'state' messages ({ lb: [...] }, ~12 Hz) on the room's normal channel (net.js / p2p.js).
import * as THREE from 'three';
import { Soldier, clamp, lerp, damp, wrapPi, dampAngle } from './soldier.js';
import * as MODES from './mpmodes.js';
import * as MODES2 from './mpmodes2.js';   // [w9] vehicle race, king of the hill, trade, free cam, podium
import * as TX from './tex.js';   // [content] round 3: the game's own surfaces (grass, sand, rock, crates, canvas)   // [content] the online game modes (it runs itself once started here)

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const MAPS = ['maple', 'desert', 'prison', 'jungle', 'stadium'];
const R_BODY = 0.34;          // a body's radius against the walls
let X = null, NET = null, CHAT = null, VOICE = null;
const L = { on: false, mapId: '', T: null, cam: null, me: null, pl: new Map(), keys: new Set(), cy: 0, cp: -0.22, cd: 4.6, sendT: 0, syncT: 0,
  emote: 0, emT: 0, jumpReq: false, stick: null, look: null, drag: null, hud: null, tags: null, t: 0 };
const THEMES = new Map();     // map id -> built theme (kept: switching back is instant)
const chars = () => (X.characters ? X.characters() : []);

export function init(ctx) { X = ctx.X; NET = ctx.NET; CHAT = ctx.CHAT; VOICE = ctx.VOICE; NET.on('state', m => { if (L.on && m.d && m.d.lb) remoteIn(m.from, m.d.lb); if (L.on && m.d && m.d.lbb) ballIn(m.d.lbb); if (L.on && m.d && m.d.lbd) dartIn(m.d.lbd); if (L.on && m.d && m.d.lbr) shotIn(m.d.lbr, false); });   /* [content] + the hoop's balls, darts, the bottle range */
  try { MODES.init({ X, CHAT }); } catch (e) { console.error(e); } try { MODES2.init({ X, CHAT }); } catch (e) { console.error(e); } /* [w9] */ }
export const active = () => L.on;

// ---------------------------------------------------------------- in / out
export function enter() {
  if (L.on) return;
  if (!X.KINDS || !X.KINDS.human) return;   // (the rigs aren't loaded yet)
  L.on = true; L.t = 0;
  hud(true);
  setTheme(NET.mapNow() || 'maple', true);
  addEventListener('keydown', onKey, true); addEventListener('keyup', onKeyUp, true); addEventListener('blur', onBlur);
}
export function exit() {
  if (!L.on) return;
  L.on = false;
  removeEventListener('keydown', onKey, true); removeEventListener('keyup', onKeyUp, true); removeEventListener('blur', onBlur);
  L.keys.clear(); L.stick = L.look = L.drag = null;
  clearBalls(); BB.charging = false; clearGames();   /* [content] */
  for (const P of L.pl.values()) dropPuppet(P);
  L.pl.clear();
  if (L.me) { L.me.s.pivot.removeFromParent(); L.me.sh.removeFromParent(); L.me = null; }
  hud(false);
}

// ---------------------------------------------------------------- every frame (instead of the game's step + render)
const gY0 = () => 0;
export function frame(dt) {
  if (!L.on) return;
  L.t += dt;
  const want = NET.mapNow() || 'maple';
  if (want !== L.mapId) setTheme(want, false);
  const gy = Soldier.groundY; Soldier.groundY = gY0;   // the set is flat: no asking the real map's floor
  try {
    if ((L.syncT -= dt) <= 0) { L.syncT = 0.4; syncPlayers(); }
    stepMe(dt);
    for (const P of L.pl.values()) stepPuppet(P, dt);
    if (L.T.tick) L.T.tick(dt, L.t);
    aimTick(dt); hoopTick(dt); dartsTick(dt); rangeTick(dt);   /* [content] the hoop, darts, the bottle range */
    camera(dt);
    tags();
    ear();
    sendMe();
    hudTick(dt);
  } finally { Soldier.groundY = gy; }
  const R = X.renderer; if (!R) return;
  const w = R.domElement.clientWidth || innerWidth, h = R.domElement.clientHeight || innerHeight;
  if (Math.abs(L.cam.aspect - w / h) > 1e-3) { L.cam.aspect = w / h; L.cam.updateProjectionMatrix(); }
  const e0 = R.toneMappingExposure; R.toneMappingExposure = L.T.exposure || 1;
  if (L.T.sun && L.T.sun.castShadow && !R.shadowMap.autoUpdate) R.shadowMap.needsUpdate = true;   /* [content] round 3 (the game loop's shadow pacing isn't running here) */
  R.setRenderTarget(null); R.render(L.T.scene, L.cam);
  R.toneMappingExposure = e0;
}

// ---------------------------------------------------------------- the place
function setTheme(id, first) {
  if (!MAPS.includes(id)) id = 'maple';
  let T = THEMES.get(id);
  if (!T) { T = BUILD[id](); THEMES.set(id, T); }
  clearBalls(); BB.charging = false; clearGames();   /* [content] the hoop's balls (and darts, shards) stay in the last place */
  L.mapId = id; L.T = T;
  if (!L.cam) L.cam = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.08, 400);
  // everybody into the new place, at the spawn spots
  const idx = myIndex();
  if (!L.me) makeMe(); else { T.scene.add(L.me.s.pivot); T.scene.add(L.me.sh); }
  const sp = spot(idx); L.me.s.place(sp[0], sp[1], sp[2]); L.cy = sp[2]; L.cp = -0.2;
  for (const P of L.pl.values()) { T.scene.add(P.s.pivot); T.scene.add(P.sh); P.has = false; P.s.setVisible(false); P.sh.visible = false; }
  if (L.hud) { L.hud.querySelector('.lbT').textContent = T.title; L.hud.querySelector('.lbS').textContent = T.sub; }
  if (!first) X.toast && X.toast(`The lobby moved: ${T.title}`, 'grey');
}
function spot(i) { const S = L.T.spawns; return S[i % S.length]; }
function myIndex() { const ids = NET.players().map(p => p.id).sort((a, b) => a - b); return Math.max(0, ids.indexOf(NET.localId)); }

// collisions: inside the bounding rectangle, outside every solid box (circles against rectangles)
function collide(p, r = R_BODY) {
  const B = L.T.bounds; p.x = clamp(p.x, B.x0 + r, B.x1 - r); p.z = clamp(p.z, B.z0 + r, B.z1 - r);
  for (const b of L.T.boxes) {
    const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1), dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.z = cz + dz / d * r; continue; }
    const l = p.x - b.x0, rr = b.x1 - p.x, t = p.z - b.z0, bb = b.z1 - p.z, m = Math.min(l, rr, t, bb);
    if (m === l) p.x = b.x0 - r; else if (m === rr) p.x = b.x1 + r; else if (m === t) p.z = b.z0 - r; else p.z = b.z1 + r;
  }
  p.x = clamp(p.x, B.x0 + r, B.x1 - r); p.z = clamp(p.z, B.z0 + r, B.z1 - r);
}
export const _test = { L, collide, THEMES };

// ---------------------------------------------------------------- bodies
function charFor(name, idx) { const l = chars(); return l.find(c => c.name === name) || l[idx % Math.max(1, l.length)] || null; }
function body(c) {
  const kind = X.KINDS[c ? c.body : 'human'] || X.KINDS.human;
  const s = new Soldier(kind, L.T.scene, { clone: true });
  if (c && X.lookPuppet) try { X.lookPuppet(s, c.name, c.body); } catch { }
  s.update(1 / 60, {});
  return s;
}
let blobTex = null;
function blob() {
  if (!blobTex) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); blobTex = new THREE.CanvasTexture(c); }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.02; m.renderOrder = 1; L.T.scene.add(m); return m;
}
function makeMe() {
  const name = NET.myCharName(), c = charFor(name, myIndex());
  L.me = { s: body(c), char: name, cname: c && c.name, sh: blob() };
}
// your character changed in the room panel: a new body where the old one stood
function refreshMe() {
  const name = NET.myCharName(); if (name === L.me.char) return;
  const c = charFor(name, myIndex()); L.me.char = name;
  if (c && c.name === L.me.cname) return;
  const o = L.me.s, s = body(c); s.place(o.pos.x, o.pos.z, o.yaw); o.pivot.removeFromParent();
  L.me.s = s; L.me.cname = c && c.name; L.emote = 0;
}
function syncPlayers() {
  refreshMe();
  const list = NET.players(), ids = new Set();
  list.forEach((p, i) => {
    if (p.me) return; ids.add(p.id);
    const sorted = list.map(q => q.id).sort((a, b) => a - b), idx = sorted.indexOf(p.id);
    let P = L.pl.get(p.id);
    const c = charFor(p.char, idx);
    if (P && P.cname !== (c && c.name)) { const o = P.s; P.s = body(c); P.s.place(o.pos.x, o.pos.z, o.yaw); P.s.setVisible(P.has); o.pivot.removeFromParent(); P.cname = c && c.name; }
    if (!P) {
      P = { id: p.id, s: body(c), cname: c && c.name, sh: blob(), st: null, has: false, em: 0, emT: 0, tag: null };
      const sp = spot(idx); P.s.place(sp[0], sp[1], sp[2]); P.s.setVisible(false); P.sh.visible = false;
      P.tag = document.createElement('div'); P.tag.className = 'lbtag'; P.tag.innerHTML = `<b>${VOICE.speakerIcon || ''}<span></span></b><small></small><em>${LI('ready')}READY</em>`; L.tags.appendChild(P.tag);
      L.pl.set(p.id, P);
    }
    P.name = p.name; P.host = p.host; P.ready = p.ready; P.charName = p.char;
  });
  for (const [id, P] of L.pl) if (!ids.has(id)) { dropPuppet(P); L.pl.delete(id); }
}
function dropPuppet(P) { P.s.pivot.removeFromParent(); P.sh.removeFromParent(); if (P.tag) P.tag.remove(); if (CHAT.dropPlayer) CHAT.dropPlayer(P.id); }

// ---------------------------------------------------------------- you
const DANCE = 'Dance_Simple';
function ensureAct(s, n) {
  if (s.acts[n]) return true; const c = s.kind.clips && s.kind.clips[n]; if (!c) return false;
  const a = s.mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); s.acts[n] = { a, w: 0, target: 0, t: 0, dur: c.duration, opt: {} }; return true;
}
function inputDir() {
  const k = L.keys; let f = 0, r = 0;
  if (k.has('KeyW') || k.has('ArrowUp')) f += 1; if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
  if (k.has('KeyD') || k.has('ArrowRight')) r += 1; if (k.has('KeyA') || k.has('ArrowLeft')) r -= 1;
  let mag = Math.min(1, Math.hypot(f, r));
  if (L.stick && L.stick.m > 0.12) { f = L.stick.f; r = L.stick.r; mag = Math.min(1, L.stick.m); }
  if (mag < 0.05) return null;
  return { a: L.cy + Math.atan2(-r, f), m: mag };   // heading: forward is the camera's way, right is a - pi/2
}
export function emote(k) {   // 1 wave · 2 dance (toggle) · 3 cheer
  if (!L.on || !L.me) return;
  const s = L.me.s;
  if (k === 2) { if (L.emote === 2) { L.emote = 0; if (s.act === DANCE) s.stopAct(0.35); } else if (ensureAct(s, DANCE)) { L.emote = 2; s.play(DANCE, { loop: true, fade: 0.4 }); } return; }
  if (L.emote === 2 && s.act === DANCE) s.stopAct(0.3);
  L.emote = k; L.emT = 0;
}
function stepMe(dt) {
  const M = L.me, s = M.s, d = BB.charging || DT.charging ? null : inputDir();   /* [content] lining up a shot / a dart: you stand still */
  if (d && L.emote === 2) { L.emote = 0; if (s.act === DANCE) s.stopAct(0.3); }
  const walk = L.keys.has('ShiftLeft') || L.keys.has('ShiftRight');
  const vr = s.vr || 4, vw = s.vw || 1.5, sp = d ? (walk ? vw : lerp(vw, vr * 0.82, d.m)) : 0;
  const cmd = { move: d ? d.a : null, speed: sp, accel: 1, aimYaw: d ? d.a : AIM.on ? L.cy : BB.charging && L.T.hoop ? Math.atan2(L.T.hoop.x - s.pos.x, L.T.hoop.z - s.pos.z) : s.yaw, aimPitch: 0, combat: 0, jump: L.jumpReq && L.emote !== 2 && !BB.charging };
  L.jumpReq = false;
  s.update(dt, cmd);
  collide(s.pos);
  emoteArms(s, L.emote, L.emT, DT.flick / 0.35); if (L.emote === 1 || L.emote === 3 || L.emote === 4) { if (!(L.emote === 4 && BB.charging)) L.emT += dt; if (L.emT > emDur(L.emote)) L.emote = 0; }   /* [content] 4: a shot */
  M.sh.position.set(s.pos.x, 0.02, s.pos.z);
}
// the wave / the cheer: the real arm, reached up and waved (the soldier's own IK, as act/more.js does it)
const eA = V(), eF = V(), eS = V(), eP = V(), fw = V(), lf = V();
const emDur = em => em === 4 ? 0.9 : em === 6 ? 1e9 : 2.1;   /* [content] 6: a dart held up by the eye */
function emoteArms(s, em, t, fl = 0) {
  if (em !== 1 && em !== 3 && em !== 4 && em !== 6) return;
  const w = clamp(t / 0.25, 0, 1) * clamp((emDur(em) - t) / 0.4, 0, 1); if (w < 0.01) return;
  s.pivot.updateMatrixWorld(true);
  fw.set(Math.sin(s.yaw), 0, Math.cos(s.yaw)); lf.set(Math.cos(s.yaw), 0, -Math.sin(s.yaw));
  const arms = em === 1 || em === 6 ? [1] : [1, -1];
  const rel = em === 4 ? clamp((t - 0.3) / 0.25, 0, 1) : 0;   /* [content] the shot: ball held over the head, then the flick up and forward */
  for (const sd of arms) {
    const sh = s.B[sd > 0 ? 'RightArm' : 'LeftArm']; if (!sh || !s.reach) continue;
    sh.getWorldPosition(eA);
    if (em === 6) { const k = Math.sin(clamp(fl, 0, 1) * Math.PI); eP.copy(eA).addScaledVector(UP, 0.08 + k * 0.08).addScaledVector(lf, 0.13).addScaledVector(fw, 0.2 + k * 0.3); }   /* [content] the dart by the eye; the throw: the forearm flicks forward */
    else if (em === 1) eP.copy(eA).addScaledVector(UP, 0.44).addScaledVector(lf, -0.2 + Math.sin(t * 11) * 0.09).addScaledVector(fw, 0.1);
    else if (em === 4) eP.copy(eA).addScaledVector(UP, 0.36 + rel * 0.16).addScaledVector(lf, -sd * 0.11).addScaledVector(fw, 0.16 + rel * 0.26);
    else eP.copy(eA).addScaledVector(UP, 0.48 + Math.abs(Math.sin(t * 7)) * 0.1).addScaledVector(lf, -sd * 0.14).addScaledVector(fw, 0.06);
    eF.subVectors(eP, eA); eF.y *= 0.4; eF.normalize(); eS.crossVectors(eF, UP).normalize().multiplyScalar(sd);
    s.reach(sd, { p: eP, f: eF, s: eS, curl: em === 1 ? 0.05 : em === 4 ? 0.35 : em === 6 ? 0.7 : 1, blend: true }, w);
  }
}

// ---------------------------------------------------------------- the others
const now = () => performance.now();
function remoteIn(from, a) {
  const P = L.pl.get(from); if (!P) return;
  const [map, x, z, yaw, vx, vz, j, em, bm, bs, db, bh, bsh] = a;
  P.bb = bs ? [bm | 0, bs | 0] : null;   /* [content] their hoops score */
  P.db = db | 0; P.br = bsh ? [bh | 0, bsh | 0] : null;   /* [content] their best darts round, their bottles */
  if (MAPS[map] !== L.mapId) return;   // (still in the last place: wait for them)
  P.st = { x, z, yaw, vx, vz, j, em, t: now() };
}
function stepPuppet(P, dt) {
  const s = P.s, st = P.st;
  if (!st) return;
  if (!P.has) { P.has = true; s.place(st.x, st.z, st.yaw); s.setVisible(true); P.sh.visible = true; }
  const age = clamp((now() - st.t) / 1000, 0, 0.25);
  const tx = st.x + st.vx * age, tz = st.z + st.vz * age;
  if (Math.hypot(tx - s.pos.x, tz - s.pos.z) > 4) s.place(tx, tz, st.yaw);
  const nx = damp(s.pos.x, tx, 12, dt), nz = damp(s.pos.z, tz, 12, dt), yaw = dampAngle(s.yaw, st.yaw, 12, dt);
  const sp = Math.hypot(st.vx, st.vz);
  if (st.em === 2) { if (s.act !== DANCE && ensureAct(s, DANCE)) s.play(DANCE, { loop: true, fade: 0.4 }); }
  else if (s.act === DANCE) s.stopAct(0.3);
  const em = st.em === 5 ? 4 : st.em;   /* [content] 4: a shot, 5: lining one up (arms held up) */
  if ((em === 1 || em === 3 || em === 4) && P.em !== em) P.emT = 0;
  P.em = em; if (st.em === 5 || em === 6) P.emT = 0.3;
  s.vel.set(st.vx, 0, st.vz); s.pos.x = nx - st.vx * dt; s.pos.z = nz - st.vz * dt;
  s.update(dt, { move: sp > 0.12 ? Math.atan2(st.vx, st.vz) : null, speed: sp, accel: 60, aimYaw: yaw, aimPitch: 0, combat: 0, jump: !!st.j && s.jump.st === 'ground' });
  s.pos.x = nx; s.pos.z = nz; s.yaw = yaw; s.pivot.rotation.y = yaw;
  if (P.em === 1 || P.em === 3 || P.em === 4) { P.emT += dt; emoteArms(s, P.em, P.emT); }
  else if (P.em === 6) { P.flick = Math.max(0, (P.flick || 0) - dt); emoteArms(s, 6, 0.3, P.flick / 0.35); }   /* [content] darts */
  P.sh.position.set(s.pos.x, 0.02, s.pos.z);
}
function sendMe() {
  if (!NET.connected()) return;
  const t = now(); if (t - L.sendT < 80) return; L.sendT = t;
  const s = L.me.s, r2 = x => Math.round(x * 100) / 100;
  NET.send({ t: 'state', d: { ts: Math.round(t), lb: [MAPS.indexOf(L.mapId), r2(s.pos.x), r2(s.pos.z), r2(s.yaw), r2(s.vel.x), r2(s.vel.z), s.jump.st === 'prep' || s.jump.st === 'air' ? 1 : 0, BB.charging ? 5 : L.emote, BB.made, BB.shots, DT.best, BR.hits, BR.shots] } });   /* [content] + the hoops score, darts, bottles */
}

// ---------------------------------------------------------------- the camera (orbit behind you; drag to look)
const camT = V(), camP = V();
function camera(dt) {
  const s = L.me.s;
  if (AIM.on) {   /* [content] darts / the rifle: over your right shoulder, looking where you aim */
    const cp = L.cp = clamp(L.cp, -0.6, 0.45), f = V(Math.sin(L.cy) * Math.cos(cp), Math.sin(cp), Math.cos(L.cy) * Math.cos(cp));
    aimCam(L.cy, cp, camP);
    const C = L.T.camBox; camP.x = clamp(camP.x, C.x0, C.x1); camP.z = clamp(camP.z, C.z0, C.z1); camP.y = clamp(camP.y, 0.3, C.y1);
    L.cam.position.lerp(camP, 1 - Math.exp(-12 * dt)); camT.copy(L.cam.position).addScaledVector(f, 10); L.cam.lookAt(camT);
    return;
  }
  camT.set(s.pos.x, 1.45 + s.jump.y * 0.5, s.pos.z);
  const C = L.T.camBox, cp = clamp(L.cp, -0.95, 0.35);
  let d = L.cd;
  for (let i = 0; i < 12; i++) {   // pull in until the camera is inside the place's camera box
    camP.set(camT.x - Math.sin(L.cy) * Math.cos(cp) * d, camT.y - Math.sin(cp) * d, camT.z - Math.cos(L.cy) * Math.cos(cp) * d);
    if (camP.x > C.x0 && camP.x < C.x1 && camP.z > C.z0 && camP.z < C.z1 && camP.y < C.y1 && camP.y > 0.3 && !(L.T.camWalls && L.T.boxes.some(b => camP.x > b.x0 - 0.2 && camP.x < b.x1 + 0.2 && camP.z > b.z0 - 0.2 && camP.z < b.z1 + 0.2))) break;   // (indoors: not inside a wall either)
    d *= 0.82;
  }
  camP.x = clamp(camP.x, C.x0, C.x1); camP.z = clamp(camP.z, C.z0, C.z1); camP.y = clamp(camP.y, 0.3, C.y1);
  L.cam.position.lerp(camP, L.t < 0.2 ? 1 : 1 - Math.exp(-14 * dt));
  L.cam.lookAt(camT);
}
// voices come from where people stand (voice.js reads the AudioContext's listener when it doesn't own one)
function ear() {
  const a = X.SND && X.SND.raw && X.SND.raw(); const ctx = a && a.ctx; if (!ctx) return;
  const Lr = ctx.listener, p = L.cam.position, f = V(); L.cam.getWorldDirection(f);
  try { if (Lr.positionX) { Lr.positionX.value = p.x; Lr.positionY.value = p.y; Lr.positionZ.value = p.z; Lr.forwardX.value = f.x; Lr.forwardY.value = f.y; Lr.forwardZ.value = f.z; Lr.upX.value = 0; Lr.upY.value = 1; Lr.upZ.value = 0; } else { Lr.setPosition(p.x, p.y, p.z); Lr.setOrientation(f.x, f.y, f.z, 0, 1, 0); } } catch { }
}
// for mp.js (voice.js headPos, chat.js bubbles)
export function headPos(id) { const P = L.pl.get(id); if (!P || !P.has) return null; return { x: P.s.pos.x, y: 1.6, z: P.s.pos.z }; }
export function dist(id) { const P = L.pl.get(id); if (!P || !P.has || !L.me) return null; return Math.hypot(P.s.pos.x - L.me.s.pos.x, P.s.pos.z - L.me.s.pos.z); }
const prV = V();
export function project(id) { const P = L.pl.get(id); if (!P || !P.has) return null; prV.set(P.s.pos.x, 2.85, P.s.pos.z).project(L.cam); if (prV.z > 1) return null; return { x: (prV.x * 0.5 + 0.5) * innerWidth, y: (-prV.y * 0.5 + 0.5) * innerHeight }; }

// ---------------------------------------------------------------- name tags
const hV = V();
function tags() {
  for (const P of L.pl.values()) {
    const e = P.tag; if (!e) continue;
    if (!P.has) { e.style.display = 'none'; continue; }
    const B = P.s.B; (B.Head || B.Neck).getWorldPosition(hV); hV.y += 0.42;
    const dd = L.cam.position.distanceTo(hV); hV.project(L.cam);
    if (hV.z > 1 || Math.abs(hV.x) > 1.2 || Math.abs(hV.y) > 1.2) { e.style.display = 'none'; continue; }
    e.style.display = '';
    const sc = clamp(7 / dd, 0.55, 1.1);
    e.style.transform = `translate(${((hV.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px, ${((-hV.y * 0.5 + 0.5) * innerHeight).toFixed(1)}px) translate(-50%, -100%) scale(${sc.toFixed(3)})`;
    const tm = MODES.modeNow() === 'radio' ? MODES.teamOf(P.id) : -1;   /* [content] HOLD THE RADIO: the team you'll be on */
    const k = `${P.name}|${P.host}|${P.ready}|${P.charName}|${P.bb ? P.bb.join('/') : ''}|${P.db}|${P.br ? P.br.join('/') : ''}|${tm}`;   /* [content] + hoops, darts, bottles */
    if (P.tagK !== k) { P.tagK = k; e.querySelector('span').textContent = P.name || 'Survivor'; e.querySelector('small').textContent = (tm >= 0 ? `${MODES.teamInfo(tm).name} TEAM · ` : '') + (P.host ? 'HOST · ' : '') + (P.charName ? P.charName.split(' ')[0] : 'choosing…') + (P.bb ? ` · HOOP ${P.bb[0]}/${P.bb[1]}` : '') + (P.db ? ` · DARTS ${P.db}` : '') + (P.br ? ` · BOTTLES ${P.br[0]}/${P.br[1]}` : ''); e.classList.toggle('rdy', !!P.ready); e.classList.toggle('tA', tm === 0); e.classList.toggle('tB', tm === 1); }
    e.classList.toggle('talk', !!(VOICE.speaking && VOICE.speaking(P.id)));
  }
}

// ---------------------------------------------------------------- input
const typingNow = () => { const a = document.activeElement; return (CHAT.isTyping && CHAT.isTyping()) || NET.lobbyOpen() || (VOICE.settingsOpen && VOICE.settingsOpen()) || (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')); };
function onKey(e) {
  if (!L.on || e.metaKey) return;
  if (NET.lobbyOpen() && (e.code === 'Tab' || e.code === 'Escape') && !(document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName))) { e.preventDefault(); e.stopImmediatePropagation(); NET.showPanel(false); return; }   // the panel: Tab / Esc back to walking
  if (typingNow()) return;
  if (e.code === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); NET.showPanel(true); L.keys.clear(); return; }
  if (e.code === 'Escape') { NET.showPanel(true); L.keys.clear(); return; }
  if (/^(Key[WASDEFC]|Arrow|Space|Shift)/.test(e.code)) e.preventDefault();
  if (e.repeat) return;
  L.keys.add(e.code);
  if (e.code === 'Space') L.jumpReq = true;
  if (e.code === 'KeyE' || e.code === 'Digit1') emote(1);
  if (e.code === 'KeyF' || e.code === 'Digit2') emote(2);
  if (e.code === 'KeyC' || e.code === 'Digit3') emote(3);
  if (e.code === 'KeyG') useStart();   /* [content] the hoop, darts, the rifle */
}
function onKeyUp(e) { L.keys.delete(e.code); if (e.code === 'KeyG') useEnd(); }
// [content] G / the button: whatever you're stood at (the oche, the rifle; else the hoop)
function useStart() {
  if (!L.on || !L.me) return;
  if (AIM.on) { if (AIM.on.kind === 'darts') { if (!DT.charging && L.me.s.jump.st === 'ground') { DT.charging = true; DT.t0 = now(); DT.c = 0; } } else fireRifle(); return; }
  shootStart();
}
function useEnd() { if (DT.charging) { throwDart(); return; } shootEnd(); }
function onBlur() { L.keys.clear(); L.stick = null; }

// ---------------------------------------------------------------- HUD (+ the touch stick and look drag)
// [content] design pass: the lobby's drawn icons (one stroke style, like the game's own)
const LIP = {
  menu: '<path d="M4 6.5h16M4 12h16M4 17.5h10"/><circle cx="19" cy="17.5" r="1.4" fill="currentColor" stroke="none"/>',
  link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4l-1.1 1.1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.1-1.1"/>',
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke-linejoin="round"/>',
  ready: '<circle cx="12" cy="12" r="9"/><path d="M7.5 12.3l3 3 6-6.3"/>',
  person: '<circle cx="12" cy="7.5" r="3.5"/><path d="M5 20.5c.6-4.2 3.3-6.5 7-6.5s6.4 2.3 7 6.5"/>',
  wave: '<path d="M8.5 13.5V6a1.4 1.4 0 0 1 2.8 0v5.5M11.3 11V4.4a1.4 1.4 0 0 1 2.8 0V11M14.1 11V5.6a1.4 1.4 0 0 1 2.8 0v7.6c0 4-2.6 7.3-6.4 7.3-2.6 0-4.3-1.4-5.6-3.6l-2.1-3.7a1.4 1.4 0 0 1 2.4-1.4l2 2.7"/><path d="M19.5 3.5c1.2 1 1.9 2.4 2 3.9M2.5 5.5c.4-1.3 1.2-2.4 2.3-3.1" opacity=".6"/>',
  dance: '<path d="M9 18V5.5l11-2.2v12.4"/><circle cx="6.6" cy="18" r="2.6"/><circle cx="17.6" cy="15.8" r="2.6"/><path d="M9 9.2l11-2.2" opacity=".6"/>',
  cheer: '<circle cx="12" cy="5" r="2.1"/><path d="M12 7.5v7M12 14.5l-3 6.5M12 14.5l3 6.5M12 9.5L7 4.5M12 9.5l5-5"/><path d="M4 2.5l1 1.2M20 2.5l-1 1.2M2.5 7h1.4M20.1 7h1.4" opacity=".7"/>',
  chat: '<path d="M4 5.5h16v10H10l-4.5 4v-4H4z"/><path d="M8 9.5h8M8 12.5h5" opacity=".7"/>',
  jump: '<path d="M12 19V5M6.5 10.5L12 5l5.5 5.5"/><path d="M5 21h14" opacity=".55"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.7 5.7c3.4 3.1 3.4 9.5 0 12.6M18.3 5.7c-3.4 3.1-3.4 9.5 0 12.6"/>',
  dart: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><path d="M12 12l8.5-8.5M17 3.5h3.5V7" />',
  fire: '<circle cx="12" cy="12" r="7"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/>',
  bottle: '<path d="M10 2.5h4M10.5 2.5v4.2L8.5 10v10.5a1 1 0 0 0 1 1h5a1 1 0 0 0 1-1V10l-2-3.3V2.5"/><path d="M8.5 13.5h7" opacity=".6"/>',
  mode: '<path d="M5 21V4M5 4.5h11.5l-2.3 3.7 2.3 3.8H5"/>',
};
const LI = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LIP[k] || ''}</svg>`;
function hud(on) {
  if (!on) { if (L.hud) { L.hud.remove(); L.hud = null; } if (L.tags) { L.tags.remove(); L.tags = null; } document.body.classList.remove('mplobby'); return; }
  css();
  document.body.classList.add('mplobby');
  const touch = !!X.touch, h = L.hud = document.createElement('div'); h.id = 'lbHud'; if (touch) h.classList.add('touch');
  const kb = k => touch ? '' : `<kbd>${k}</kbd>`, btn = (l, ic, t, k = '', cls = '') => `<button class="lbBtn lbE ${cls}" data-l="${l}">${LI(ic)}<em>${t}</em>${kb(k)}</button>`;   /* [content] design pass: drawn icons (no emoji), key chips on a keyboard */
  h.innerHTML = `<div class="lbTop"><div class="lbWhere"><small><i class="lbLive"></i>LOBBY · WAITING ROOM</small><b class="lbT"></b><span class="lbS"></span><div class="lbRoom"></div><i class="lbMode"></i></div>
    <div class="lbTopR"><button class="lbBtn lbRoomBtn" data-l="room">${LI('menu')}<span>ROOM MENU</span>${kb('Tab')}</button><button class="lbBtn lbInvBtn" data-l="invite" title="Send your friends a link straight into this room">${LI('link')}<span>INVITE</span></button></div></div>
    <div class="lbMid"><button class="lbBtn lbReady" data-l="ready"></button><button class="lbBtn lbStart go" data-l="start">${LI('play')}<span>START</span></button><div class="lbMsg"></div></div>
    <div class="lbEm">${touch ? btn('shoot', 'ball', 'SHOOT', '', 'lbShoot') : ''}${btn('wave', 'wave', 'WAVE', 'E')}${btn('dance', 'dance', 'DANCE', 'F')}${btn('cheer', 'cheer', 'CHEER', 'C')}${touch ? btn('chat', 'chat', 'CHAT') + btn('jump', 'jump', 'JUMP', '', 'lbJump') : ''}</div>
    ${touch ? '<div class="lbStick"><i></i></div>' : '<div class="lbHint"><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move</span><span><kbd>Space</kbd> jump</span><span><kbd>Shift</kbd> walk</span><span>drag to look</span><span><kbd>Enter</kbd> chat</span><span>hold <kbd>B</kbd> talk</span></div>'}
    <div class="lbMeter"><span><i class="lbMi"></i><b class="lbMt"></b></span><div class="lbMbar"><i></i><b></b></div><small></small>${touch ? '' : `<button class="lbBtn lbShoot" data-l="shoot">${LI('ball')}<em>SHOOT</em><kbd>hold G</kbd></button>`}</div><div class="lbPop"></div><div class="lbX"><i></i></div>`;   /* [content] the hoop: the shot meter, the "SWISH!" */
  document.body.appendChild(h);
  { const sb = h.querySelector('.lbShoot'), up2 = e => { e.preventDefault(); e.stopPropagation(); useEnd(); };   /* [content] hold SHOOT / THROW, let go in the green; tap FIRE */
    sb.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { sb.setPointerCapture(e.pointerId); } catch { } useStart(); });
    sb.addEventListener('pointerup', up2); sb.addEventListener('pointercancel', up2); sb.addEventListener('lostpointercapture', () => useEnd()); }
  L.tags = document.createElement('div'); L.tags.id = 'lbTags'; document.body.appendChild(L.tags);
  h.addEventListener('click', e => {
    const b = e.target.closest('[data-l]'); if (!b) return; e.stopPropagation();
    const a = b.dataset.l;
    if (a === 'room') NET.showPanel(true);
    else if (a === 'invite') NET.lobbyAct('invite');   /* [content] the invite link (share sheet / clipboard) */
    else if (a === 'wave') emote(1); else if (a === 'dance') emote(2); else if (a === 'cheer') emote(3);
    else if (a === 'jump') L.jumpReq = true;
    else if (a === 'chat') CHAT.open && CHAT.open();
    else if (a === 'ready') { if (!NET.myCharName()) NET.showPanel(true); NET.lobbyAct('ready'); }
    else if (a === 'start') NET.lobbyAct('start');
  });
  // pointers on the empty part of the screen: drag to look (mouse / a finger on the right); the stick (a finger on the left)
  h.addEventListener('pointerdown', e => {
    if (e.target.closest('.lbBtn')) return;
    if (touch && e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.45 && !L.stick) { L.stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, f: 0, r: 0, m: 0 }; stickUI(); }
    else if (!L.drag) L.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try { h.setPointerCapture(e.pointerId); } catch { }
    e.preventDefault();
  });
  h.addEventListener('pointermove', e => {
    if (L.stick && e.pointerId === L.stick.id) { const dx = e.clientX - L.stick.x0, dy = e.clientY - L.stick.y0, R = 55, m = Math.hypot(dx, dy); L.stick.r = dx / Math.max(R, m); L.stick.f = -dy / Math.max(R, m); L.stick.m = Math.min(1, m / R); stickUI(); }
    else if (L.drag && e.pointerId === L.drag.id) { const k = AIM.on ? (touch ? 0.0026 : 0.0022) : touch ? 0.006 : 0.005;   /* [content] aiming: finer */ L.cy -= (e.clientX - L.drag.x) * k; L.cp = clamp(L.cp - (e.clientY - L.drag.y) * k, -0.95, 0.35); L.drag.x = e.clientX; L.drag.y = e.clientY; }
  });
  const up = e => { if (L.stick && e.pointerId === L.stick.id) { L.stick = null; stickUI(); } if (L.drag && e.pointerId === L.drag.id) L.drag = null; };
  h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  h.addEventListener('wheel', e => { L.cd = clamp(L.cd + e.deltaY * 0.004, 2.2, 7.5); e.preventDefault(); }, { passive: false });
  h.addEventListener('contextmenu', e => e.preventDefault());
  if (L.T) { h.querySelector('.lbT').textContent = L.T.title; h.querySelector('.lbS').textContent = L.T.sub; }
}
function stickUI() {
  const st = L.hud && L.hud.querySelector('.lbStick'); if (!st) return;
  const S = L.stick; st.classList.toggle('on', !!S);
  if (S) { st.style.left = (S.x0 - 60) + 'px'; st.style.top = (S.y0 - 60) + 'px'; st.style.bottom = 'auto'; st.querySelector('i').style.transform = `translate(${(S.r * S.m * 44).toFixed(1)}px, ${(-S.f * S.m * 44).toFixed(1)}px)`; }
  else { st.style.left = ''; st.style.top = ''; st.style.bottom = ''; st.querySelector('i').style.transform = ''; }
}
let hudT = 0;
function hudTick(dt) {
  const h = L.hud; if (!h || (hudT -= dt) > 0) return; hudT = 0.25;
  h.classList.toggle('panel', NET.lobbyOpen());
  const list = NET.players(), n = list.length, rdy = list.filter(p => p.ready && p.char).length, host = NET.isHost(), mine = NET.myCharName(), meR = NET.amReady();
  { const rm = h.querySelector('.lbRoom'), mx = (NET.settings && NET.settings() && NET.settings().max) || (NET._dbg && NET._dbg.S && NET._dbg.S.max) || 4, k = `${NET.roomCode()}|${n}|${rdy}|${mx}`;   /* [content] design pass: the room line as chips (code, who's here as pips, ready count) */
    if (rm.dataset.k !== k) { rm.dataset.k = k; rm.innerHTML = `<span class="c code">ROOM <b>${NET.roomCode()}</b></span><span class="c"><i class="pips">${Array.from({ length: Math.max(n, mx) }, (_, i) => `<s class="${i < rdy ? 'r' : i < n ? 'on' : ''}"></s>`).join('')}</i>${n} HERE</span><span class="c ${rdy === n && n > 0 ? 'ok' : ''}">${rdy}/${n} READY</span>`; } }
  { const mi = MODES.info(MODES.modeNow()), me = h.querySelector('.lbMode'), t = `${mi.name}|${mi.line}`; if (me.dataset.k !== t) { me.dataset.k = t; me.innerHTML = `${LI('mode')}<b>${mi.name}</b><span>${mi.line}</span>`; } }   /* [content] the host's game mode */
  const rb = h.querySelector('.lbReady'), rk = !mine ? 'pick' : meR ? 'on' : 'off'; if (rb.dataset.k !== rk) { rb.dataset.k = rk; rb.innerHTML = rk === 'pick' ? `${LI('person')}<span>PICK YOUR CHARACTER</span>` : rk === 'on' ? `${LI('ready')}<span>READY</span>` : `${LI('ready')}<span>READY?</span>`; } rb.classList.toggle('on', !!meR); rb.classList.toggle('pick', !mine);
  const all = NET.allReady(), sb = h.querySelector('.lbStart'); sb.style.display = host && all ? '' : 'none';
  h.querySelector('.lbMsg').textContent = host ? (all ? 'Everyone is ready!' : 'Start when everyone is ready') : all ? 'Waiting for the host to start…' : 'Tick Ready when you\'ve picked who you are';
  if (h.classList.contains('touch')) fitMid(h);
}
/* [wave3] touch: the Ready / Start line sits in the real gap between the room card and ROOM MENU (the card is wider on
   some maps, e.g. THE DESERT TOWN, and a small landscape phone has little room: a centred box ran into the card or, under
   640 px wide, dropped onto the emote buttons). A gap too narrow for it (a phone held upright) leaves the CSS placement:
   just under the voice button */
function fitMid(h) {
  const m = h.querySelector('.lbMid'), c = h.querySelector('.lbWhere'), r = h.querySelector('.lbRoomBtn'); if (!m || !c || !r) return;
  const a = c.getBoundingClientRect(), b = r.getBoundingClientRect(), gap = Math.floor(b.left - a.right - 16);
  const k = gap >= 170 ? `${Math.round(a.right + 8)}|${gap}` : '';
  if (m.dataset.fit === k) return; m.dataset.fit = k;
  if (k) { m.style.left = Math.round(a.right + 8) + 'px'; m.style.width = gap + 'px'; m.style.maxWidth = 'none'; m.style.transform = 'none'; m.style.top = 'max(10px, env(safe-area-inset-top))'; }
  else { m.style.left = m.style.width = m.style.maxWidth = m.style.transform = m.style.top = ''; }
}
function css() {
  if (document.getElementById('lbCss')) return;
  const st = document.createElement('style'); st.id = 'lbCss';
  st.textContent = `
  /* [content] design pass — the lobby HUD in the INTERFACE v3 look: grained dark glass, Bebas titles, Oswald labels, drawn icons */
  #lbHud { position: fixed; inset: 0; z-index: 7; touch-action: none; user-select: none; -webkit-user-select: none; font-family: 'Oswald', sans-serif; color: #ece6d8;
    --lbGlass: var(--grain, none), linear-gradient(180deg, rgba(24,22,19,.84), rgba(11,10,9,.8)); --lbEdge: rgba(255,255,255,.09); }
  #lbHud svg { width: 18px; height: 18px; flex: none; }
  #lbHud kbd { font: 500 10px/1 'Oswald', sans-serif; letter-spacing: .06em; padding: 3px 5px 2px; border: 1px solid rgba(236,230,216,.28); border-bottom-width: 2px; border-radius: 3px; color: #d9d2c2; background: rgba(255,255,255,.04); text-transform: none; }
  #lbHud.panel .lbMid, #lbHud.panel .lbEm, #lbHud.panel .lbStick, #lbHud.panel .lbHint { visibility: hidden; }
  #lbHud .lbTop { position: absolute; top: max(12px, env(safe-area-inset-top)); left: max(14px, env(safe-area-inset-left)); right: max(14px, env(safe-area-inset-right)); display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; pointer-events: none; }
  #lbHud .lbWhere { position: relative; background: var(--lbGlass); border: 1px solid var(--lbEdge); border-left: 3px solid #c62a1e; padding: 8px 14px 9px 13px; max-width: min(430px, 46vw); box-shadow: 0 10px 30px rgba(0,0,0,.35); border-radius: 0 3px 3px 0; }
  #lbHud .lbWhere small { display: flex; align-items: center; gap: 7px; font: 500 9.5px 'Oswald', sans-serif; letter-spacing: .32em; color: #c62a1e; }
  #lbHud .lbLive { width: 7px; height: 7px; border-radius: 50%; background: #e0402e; box-shadow: 0 0 0 3px rgba(224,64,46,.2); animation: lbBeat 1.6s ease-in-out infinite; flex: none; }
  @keyframes lbBeat { 50% { opacity: .35; } }
  #lbHud .lbWhere b.lbT { display: block; font: 400 30px/1 'Bebas Neue', sans-serif; letter-spacing: .07em; color: #f2ecdf; margin-top: 3px; text-shadow: 0 2px 0 rgba(0,0,0,.4); }
  #lbHud .lbWhere .lbS { display: block; font: 400 13px/1.35 'Special Elite', 'Oswald', serif; color: #bdb5a5; letter-spacing: .01em; margin-top: 1px; }
  #lbHud .lbRoom { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 7px; }
  #lbHud .lbRoom .c { display: inline-flex; align-items: center; gap: 6px; font: 500 10.5px/1 'Oswald', sans-serif; letter-spacing: .14em; color: #bdb5a5; padding: 4px 7px 3px; background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.08); border-radius: 2px; white-space: nowrap; }
  #lbHud .lbRoom .c b { font: 400 15px/.8 'Bebas Neue', sans-serif; letter-spacing: .16em; color: #e8b04a; }
  #lbHud .lbRoom .c.code { border-color: rgba(232,176,74,.35); }
  #lbHud .lbRoom .c.ok { color: #bfe8b0; border-color: rgba(111,154,92,.6); background: rgba(111,154,92,.16); }
  #lbHud .lbRoom .pips { display: inline-flex; gap: 2px; } #lbHud .lbRoom .pips s { width: 5px; height: 10px; border-radius: 1px; background: rgba(255,255,255,.14); } #lbHud .lbRoom .pips s.on { background: #d8cfbd; } #lbHud .lbRoom .pips s.r { background: #8fd66e; }
  #lbHud .lbWhere i.lbMode { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 7px; margin-top: 7px; padding-top: 6px; border-top: 1px solid rgba(255,255,255,.07); font-style: normal; }
  #lbHud .lbMode svg { width: 13px; height: 13px; color: #e8b04a; align-self: center; }
  #lbHud .lbMode b { font: 400 16px/1 'Bebas Neue', sans-serif; letter-spacing: .12em; color: #f0c860; }
  #lbHud .lbMode span { flex-basis: 100%; font: 300 11.5px/1.35 'Oswald', sans-serif; color: #b8b0a0; letter-spacing: .03em; }
  #lbHud .lbBtn { pointer-events: auto; display: inline-flex; align-items: center; justify-content: center; gap: 8px; background: var(--lbGlass); border: 1px solid rgba(255,255,255,.16); color: #ece6d8; font: 500 13px 'Oswald', sans-serif; letter-spacing: .16em; padding: 8px 14px; border-radius: 3px; cursor: pointer; touch-action: manipulation; min-height: 40px; box-shadow: 0 6px 18px rgba(0,0,0,.3); transition: border-color .15s, background .15s, transform .1s; }
  #lbHud .lbBtn em { font-style: normal; }
  #lbHud .lbBtn:hover { border-color: #d8c27a; }
  #lbHud .lbBtn:active { transform: scale(.96); }
  #lbHud .lbBtn.on { border-color: #6f9a5c; color: #bfe8b0; background: var(--grain, none), linear-gradient(180deg, rgba(70,110,56,.55), rgba(30,52,24,.55)); }
  #lbHud .lbBtn.go { border-color: #e0503e; color: #fff; background: var(--grain, none), linear-gradient(180deg, #c62a1e, #8a1810); box-shadow: 0 6px 22px rgba(198,42,30,.35); }
  #lbHud .lbBtn.go svg { width: 14px; height: 14px; }
  #lbHud .lbReady { min-width: 150px; } #lbHud .lbReady.pick { border-color: rgba(232,176,74,.7); color: #f0c860; animation: lbNudge 2.4s ease-in-out infinite; }
  @keyframes lbNudge { 50% { box-shadow: 0 0 0 3px rgba(232,176,74,.18), 0 6px 18px rgba(0,0,0,.3); } }
  #lbHud .lbRoomBtn { border-color: rgba(232,176,74,.6); color: #e8b04a; }
  #lbHud .lbTopR { display: flex; flex-direction: column; align-items: stretch; gap: 6px; flex: none; }   /* [content] */
  #lbHud .lbInvBtn { font-size: 12px; padding: 6px 12px; min-height: 36px; color: #cfe8c0; border-color: rgba(111,154,92,.6); }
  #lbHud .lbInvBtn svg { width: 15px; height: 15px; }
  #lbHud .lbMid { position: absolute; left: 50%; transform: translateX(-50%); bottom: max(16px, env(safe-area-inset-bottom)); display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 8px; pointer-events: none; max-width: 46vw; }
  #lbHud .lbMsg { width: 100%; text-align: center; font: 400 12px 'Oswald', sans-serif; letter-spacing: .1em; color: #d6cfbe; text-shadow: 0 1px 3px #000; }
  #lbHud .lbEm { position: absolute; right: max(14px, env(safe-area-inset-right)); bottom: max(16px, env(safe-area-inset-bottom)); display: flex; gap: 6px; align-items: flex-end; pointer-events: none; }
  #lbHud:not(.touch) .lbE { flex-direction: column; gap: 5px; width: 74px; padding: 9px 4px 7px; font-size: 11px; letter-spacing: .18em; }
  #lbHud:not(.touch) .lbE svg { width: 22px; height: 22px; color: #e8b04a; }
  #lbHud .lbHint { position: absolute; left: 50%; transform: translateX(-50%); top: max(12px, env(safe-area-inset-top)); display: flex; gap: 14px; font: 400 11.5px 'Oswald', sans-serif; letter-spacing: .06em; color: #c9c2b2; background: rgba(12,11,10,.62); border: 1px solid rgba(255,255,255,.06); padding: 6px 14px; pointer-events: none; white-space: nowrap; border-radius: 3px; }
  #lbHud .lbHint span { display: inline-flex; align-items: center; gap: 3px; } #lbHud .lbHint kbd { margin-right: 2px; }
  @media (max-width: 1250px) { #lbHud .lbHint { top: auto; bottom: max(16px, env(safe-area-inset-bottom)); left: max(14px, env(safe-area-inset-left)); transform: none; flex-wrap: wrap; max-width: 330px; gap: 5px 12px; white-space: normal; } #lbHud:not(.touch) .lbMid { bottom: max(16px, env(safe-area-inset-bottom)); } }
  #lbHud .lbStick { position: absolute; left: max(30px, env(safe-area-inset-left)); bottom: max(30px, env(safe-area-inset-bottom)); width: 120px; height: 120px; border-radius: 50%; border: 2px solid rgba(236,230,218,.28); background: radial-gradient(circle, rgba(10,10,9,.05), rgba(10,10,9,.3)); pointer-events: none; opacity: .75; }
  #lbHud .lbStick::before { content: ''; position: absolute; inset: 10px; border-radius: 50%; border: 1px dashed rgba(236,230,218,.12); }
  #lbHud .lbStick.on { opacity: 1; }
  #lbHud .lbStick i { position: absolute; left: 35px; top: 35px; width: 50px; height: 50px; border-radius: 50%; background: radial-gradient(circle at 40% 35%, rgba(246,240,228,.7), rgba(200,192,176,.45)); box-shadow: 0 2px 8px rgba(0,0,0,.4); }
  /* touch: round buttons like the game's own (#tc .tb) — icon + a small label */
  #lbHud.touch .lbEm { gap: 8px; align-items: flex-end; flex-wrap: nowrap; }
  #lbHud.touch .lbE { position: relative; width: 54px; height: 54px; min-height: 0; padding: 0 0 9px; border-radius: 50%; flex-direction: column; gap: 0; background: rgba(10,10,9,.5); border: 1.5px solid rgba(236,230,218,.34); box-shadow: 0 4px 12px rgba(0,0,0,.3); }
  #lbHud.touch .lbE svg { width: 22px; height: 22px; }
  #lbHud.touch .lbE em { position: absolute; left: 50%; bottom: 6px; transform: translateX(-50%); font: 500 8.5px/1 'Oswald', sans-serif; letter-spacing: .1em; color: rgba(236,230,218,.85); white-space: nowrap; }
  #lbHud.touch .lbE:active { background: rgba(236,230,218,.3); }
  #lbHud.touch .lbJump { width: 76px; height: 76px; background: rgba(150,30,22,.45); border-color: rgba(255,150,130,.55); }
  #lbHud.touch .lbJump svg { width: 30px; height: 30px; }
  #lbHud.touch .lbMid { bottom: auto; top: max(84px, calc(env(safe-area-inset-top) + 70px)); }
  /* [wave3] touch: the Ready / Start buttons and their line go up in the top bar, between the room card and ROOM MENU, so
     the line never sits on the voice button (top right, ~105-150 px down) or the chat line (left, under it); a narrow
     screen puts them just below the voice button instead */
  #lbHud.touch .lbMid { top: max(10px, env(safe-area-inset-top)); max-width: min(46vw, calc(100vw - 440px)); gap: 4px 8px; }
  #lbHud.touch .lbMsg { width: auto; flex-basis: 100%; font-size: 11px; line-height: 1.3; padding: 1px 10px; background: none; text-shadow: 0 0 4px #000, 0 1px 2px #000; white-space: normal; text-wrap: balance; }   /* [wave3] (wraps instead of cutting the words off) */
  @media (max-width: 640px) { #lbHud.touch .lbMid { top: max(160px, calc(env(safe-area-inset-top) + 150px)); max-width: 80vw; } }
  @media (max-height: 520px) { #lbHud .lbWhere { padding: 6px 11px 7px 10px; } #lbHud .lbWhere b.lbT { font-size: 22px; } #lbHud .lbWhere .lbS { font-size: 11px; } #lbHud .lbRoom { margin-top: 5px; gap: 4px; } #lbHud .lbRoom .c { font-size: 9.5px; padding: 3px 6px 2px; } #lbHud .lbRoom .c b { font-size: 13px; } #lbHud i.lbMode { margin-top: 5px; padding-top: 4px; } #lbHud .lbMode b { font-size: 14px; } #lbHud .lbMode span { display: none; }
    #lbHud .lbBtn { padding: 6px 10px; font-size: 12px; min-height: 36px; letter-spacing: .12em; } #lbHud .lbInvBtn { min-height: 32px; } #lbHud.touch .lbE { width: 48px; height: 48px; } #lbHud.touch .lbE svg { width: 19px; height: 19px; } #lbHud.touch .lbJump { width: 66px; height: 66px; } #lbHud.touch .lbShoot { width: 66px !important; height: 66px !important; } }
  @media (max-width: 700px) and (max-height: 400px) { #lbHud.touch .lbEm { gap: 6px; } #lbHud.touch .lbE { width: 44px; height: 44px; padding-bottom: 8px; } #lbHud.touch .lbE em { font-size: 7.5px; bottom: 5px; } #lbHud.touch .lbJump { width: 60px; height: 60px; } }
  #lbTags { position: fixed; inset: 0; pointer-events: none; z-index: 6; overflow: hidden; }
  #lbTags .lbtag { position: absolute; left: 0; top: 0; text-align: center; transform-origin: 50% 100%; width: max-content; max-width: 220px; will-change: transform; display: flex; flex-direction: column; align-items: center; }
  #lbTags .lbtag b { display: inline-flex; align-items: center; gap: 4px; font: 400 22px/1 'Bebas Neue', 'Oswald', sans-serif; letter-spacing: .1em; color: #f2ecdf; text-shadow: 0 0 4px #000, 0 1px 2px #000; }
  #lbTags .lbtag b svg { width: 16px; height: 16px; display: none; color: #7fe08a; filter: drop-shadow(0 0 2px #000); }
  #lbTags .lbtag.talk b svg { display: inline-block; }
  #lbTags .lbtag small { display: block; font: 500 10.5px 'Oswald', sans-serif; letter-spacing: .14em; color: #d6cfbe; text-shadow: 0 0 3px #000, 0 1px 1px #000; margin-top: 1px; text-transform: uppercase; }
  #lbTags .lbtag em { display: none; align-items: center; gap: 3px; margin-top: 3px; font: 600 9.5px/1 'Oswald', sans-serif; font-style: normal; letter-spacing: .16em; color: #10200a; background: #8fd66e; padding: 3px 6px 2px 4px; border-radius: 2px; box-shadow: 0 1px 4px rgba(0,0,0,.5); }
  #lbTags .lbtag em svg { width: 11px; height: 11px; stroke-width: 2.6; }
  #lbTags .lbtag.rdy em { display: inline-flex; }
  #lbHud .lbShoot { display: none !important; border-color: rgba(232,140,60,.8); color: #ffc890; }
  #lbHud .lbShoot.show { display: inline-flex !important; }
  #lbHud .lbShoot.on { background: rgba(232,120,40,.45); }
  #lbHud.touch .lbShoot { width: 76px; height: 76px; background: rgba(170,80,20,.45); border-color: rgba(255,180,110,.7); color: #ffd6a8; }
  #lbHud.touch .lbShoot svg { width: 30px; height: 30px; }
  #lbHud .lbMeter { position: absolute; left: 50%; transform: translateX(-50%); bottom: 122px; width: 270px; display: none; text-align: center; pointer-events: none; text-shadow: 0 1px 3px #000; padding: 8px 12px 9px; background: var(--grain, none), linear-gradient(180deg, rgba(24,22,19,.78), rgba(11,10,9,.72)); border: 1px solid rgba(232,140,60,.28); border-top: 2px solid #e88a3c; border-radius: 3px; box-shadow: 0 8px 24px rgba(0,0,0,.35); }
  #lbHud.touch .lbMeter { bottom: calc(max(16px, env(safe-area-inset-bottom)) + 88px); width: min(230px, 40vw); left: auto; right: max(14px, env(safe-area-inset-right)); transform: none; padding: 6px 10px 7px; box-sizing: border-box; }   /* (over the round buttons on the right: clear of the stick and of you in the middle) */
  @media (max-height: 520px) { #lbHud.touch .lbMeter { bottom: calc(max(16px, env(safe-area-inset-bottom)) + 74px); } #lbHud .lbMeter > span { font-size: 17px; margin-bottom: 4px; } #lbHud .lbMeter small { font-size: 9px; margin-top: 4px; } }
  #lbHud .lbMeter.show { display: block; }
  #lbHud.hoop .lbHint { visibility: hidden; }
  #lbHud .lbMeter .lbShoot { margin-top: 8px; }
  #lbHud .lbMeter > span { display: flex; align-items: center; justify-content: center; gap: 7px; font: 400 21px/1 'Bebas Neue', sans-serif; letter-spacing: .12em; color: #ffd0a0; margin-bottom: 6px; }
  #lbHud .lbMeter .lbMi svg { width: 17px; height: 17px; color: #ff9a4a; display: block; } #lbHud .lbMeter .lbMt { font: inherit; }
  #lbHud .lbMeter small { display: block; font: 500 10px 'Oswald', sans-serif; letter-spacing: .14em; color: #c9c2b2; margin-top: 5px; }
  #lbHud .lbMbar { position: relative; height: 12px; background: rgba(0,0,0,.55); border: 1px solid rgba(255,255,255,.22); border-radius: 6px; overflow: hidden; box-shadow: inset 0 1px 3px rgba(0,0,0,.6); }
  #lbHud .lbMbar i { position: absolute; top: 0; bottom: 0; left: 62%; width: 16%; background: linear-gradient(180deg, rgba(150,240,120,.75), rgba(90,190,70,.6)); box-shadow: 0 0 8px rgba(120,220,100,.5); }
  #lbHud .lbMbar b { position: absolute; top: 0; bottom: 0; left: 0; width: 0; background: linear-gradient(90deg, #c8501a, #ffc060); opacity: .9; box-shadow: 2px 0 0 #fff; }
  #lbHud .lbPop { position: absolute; left: 0; top: 0; font: 400 38px 'Bebas Neue', sans-serif; letter-spacing: .12em; color: #ffd070; text-shadow: 0 0 14px rgba(255,160,40,.7), 0 2px 3px #000; pointer-events: none; opacity: 0; white-space: nowrap; }
  #lbHud .lbPop.go { animation: lbPop 1.3s ease-out forwards; }
  @keyframes lbPop { 0% { opacity: 0; margin-top: 10px; transform: scale(.8); } 15% { opacity: 1; margin-top: 0; transform: scale(1.08); } 25% { transform: scale(1); } 70% { opacity: 1; } 100% { opacity: 0; margin-top: -30px; } }
  body.mplobby #netPill { display: none !important; }
  #lbHud .lbMeter.nobar .lbMbar { display: none; }
  #lbHud .lbX { position: absolute; left: 0; top: 0; width: 34px; height: 34px; display: none; pointer-events: none; will-change: transform; }
  #lbHud .lbX::before, #lbHud .lbX::after { content: ''; position: absolute; background: rgba(255,255,255,.9); box-shadow: 0 0 2px #000; }
  #lbHud .lbX::before { left: 16px; top: 0; width: 2px; height: 34px; } #lbHud .lbX::after { top: 16px; left: 0; height: 2px; width: 34px; }
  #lbHud .lbX i { position: absolute; left: 13px; top: 13px; width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid #ffd070; box-sizing: border-box; }
  #lbHud .lbX.red i { border-color: #ff5a48; }
  #lbTags .lbtag.tA b { color: #6ab4ff; } #lbTags .lbtag.tB b { color: #ff7a6a; }
  `;
  document.head.appendChild(st);
}

// ================================================================ the five places
// helpers: every set is built of plain boxes / cylinders / blobs with flat colours and a few small canvas textures
// ================================================================ [content] round 3: the game's own materials and trees
const LOWQ = () => { try { return TX.isLow(); } catch { return false; } };
const shade = m => { m.castShadow = true; m.receiveShadow = true; return m; };
const WTINT = new Map();
function wmat(name, tint) {   // a material of the real world (X.world.MAT), optionally a tinted copy (cached)
  const M = X && X.world && X.world.MAT, m = M && M[name]; if (!m) return null; if (tint == null) return m;
  const k = name + '|' + tint; let c = WTINT.get(k); if (!c) { c = m.clone(); c.color = new THREE.Color(tint); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; WTINT.set(k, c); } return c;
}
let TG = null;   // shared tree geometry (like world.js GEO): trunk, flare, limb, a lumpy leaf shell and its dark core
function treeGeo() {
  if (TG) return TG;
  const clump = new THREE.IcosahedronGeometry(1, LOWQ() ? 1 : 2), p = clump.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 1 + 0.22 * Math.sin(x * 5.1 + y * 3.3) * Math.cos(z * 4.7 - x * 2.1) + 0.1 * Math.sin(y * 11 + z * 9); p.setXYZ(i, x * n, y * n, z * n); }
  clump.computeVertexNormals(); { const uv = clump.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 3); }
  const flare = new THREE.CylinderGeometry(0.2, 0.46, 0.55, 9, 2).translate(0, 0.27, 0);
  TG = { trunk: new THREE.CylinderGeometry(0.16, 0.28, 1, 10).translate(0, 0.5, 0), branch: new THREE.CylinderGeometry(0.035, 0.08, 1, 6).translate(0, 0.5, 0), flare, clump, core: new THREE.IcosahedronGeometry(0.72, 1) };
  for (const g of [TG.trunk, TG.branch, TG.flare]) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 3); }
  return TG;
}
function realTree(scene, x, z, s = 1, kind = 0) {
  const M = X && X.world && X.world.MAT; if (!M || !M.bark || !M.leaves) return false;
  const G = treeGeo(), r = rngOf((Math.round(x * 97) * 7919 + Math.round(z * 61) * 104729) | 0), h = (5.4 + kind * 1.4) * s, grp = new THREE.Group();
  const add = (geo, m, px, py, pz, ry, sx, sy, sz, rx = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(px, py, pz); o.rotation.set(rx, ry, rz, 'YXZ'); o.scale.set(sx, sy, sz); o.castShadow = true; o.receiveShadow = true; grp.add(o); return o; };
  add(G.trunk, M.bark, x, 0, z, r() * 6, 1.15 * s, h * 0.8, 1.15 * s); add(G.flare, M.bark, x, 0, z, r() * 6, s, s, s);
  const lm = kind ? (M.leaves2 || M.leaves) : M.leaves, core = M.leafCore || lm;
  for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28 + r(), yb = h * (0.45 + r() * 0.2); add(G.branch, M.bark, x, yb, z, a, 1.3 * s, (1.6 + r()) * s, 1.3 * s, 0.8 + r() * 0.4); }
  const cy = h * 0.82, rx = 2.3 * s, ry = 1.6 * s, n = LOWQ() ? 7 : 13;
  for (let i = 0; i < n; i++) {
    const u = r() * 6.28, v = Math.acos(2 * r() - 1), k = Math.cbrt(r()) * 0.75, sc = (0.95 + r() * 0.6) * s;
    const px = x + Math.sin(v) * Math.cos(u) * rx * k, py = Math.max(3.0 * s, cy + Math.cos(v) * ry * k * 0.9), pz = z + Math.sin(v) * Math.sin(u) * rx * k;
    add(G.clump, lm, px, py, pz, r() * 6, sc * 1.1, sc * 0.85, sc * 1.1).castShadow = true;
    if (i % 2 === 0) add(G.core, core, px, py, pz, 0, sc, sc * 0.8, sc).castShadow = false;
  }
  scene.add(grp); return true;
}
function rngOf(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// grass blades over the lawn (a fixed patch, like world.js's wrapping field but cut to the set): dense, swaying, shaded
// darker at the root; keep(x, z) says where none grow (the deck, the pool, the paths)
function lawn(scene, x0, z0, x1, z1, keep, count) {
  const n = count || (LOWQ() ? 3500 : 26000), segs = 3, bp = [], bi = [];
  for (let s = 0; s <= segs; s++) { const t = s / segs, w = 0.013 * (1 - t * 0.85); bp.push(-w, t, 0, w, t, 0); }
  for (let s = 0; s < segs; s++) { const a = s * 2; bi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); geo.setIndex(bi);
  const off = []; let tries = 0;
  while (off.length < n * 4 && tries++ < n * 3) { const x = x0 + Math.random() * (x1 - x0), z = z0 + Math.random() * (z1 - z0); if (keep && !keep(x, z)) continue; off.push(x, z, Math.random() * 6.283, Math.random()); }
  geo.setAttribute('blade', new THREE.InstancedBufferAttribute(new Float32Array(off), 4)); geo.instanceCount = off.length / 4;
  const uni = { time: { value: 0 } };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 1, metalness: 0 });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 blade; uniform float time; varying vec3 vGCol; varying float vT;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `
        float t = position.y; vT = t; float H = 0.08 + blade.w * 0.2;
        float c = cos(blade.z), s = sin(blade.z); vec3 p = vec3(position.x * c, 0.0, position.x * s);
        float gust = sin(blade.x * 0.3 + time * 1.3) * 0.5 + sin(blade.y * 0.25 + time * 0.9) * 0.5;
        vec2 bend = vec2(0.5, 0.3) * (0.25 + gust * 0.35) + vec2(cos(blade.z * 3.7), sin(blade.z * 3.7)) * (0.25 + blade.w * 0.35);
        p.xz += bend * t * t * H; p.y = t * H;
        vec3 transformed = vec3(blade.x + p.x, p.y, blade.y + p.z);
        vGCol = mix(vec3(0.24, 0.3, 0.11), vec3(0.44, 0.42, 0.18), fract(blade.z * 7.13));`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGCol; varying float vT;')
      .replace('#include <map_fragment>', 'diffuseColor.rgb *= vGCol * mix(0.32, 0.8, vT);');
  };
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; scene.add(mesh);
  return t => { uni.time.value = t; };
}
let GT = null; const groundTx = () => GT || (GT = TX.groundTextures());
function kit(o) {
  const scene = new THREE.Scene(), mats = new Map(), boxG = new THREE.BoxGeometry(1, 1, 1);
  scene.background = new THREE.Color(o.sky); if (o.fog) scene.fog = new THREE.Fog(o.sky, o.fog[0], o.fog[1]); try { if (X.scene && X.scene.environment) { scene.environment = X.scene.environment; scene.environmentIntensity = 0.6; } } catch { }
  const T = { scene, boxes: [], bounds: o.bounds, camBox: o.camBox, spawns: o.spawns, title: o.title, sub: o.sub, exposure: o.exposure || 1, tick: null };
  const mat = (col, x = {}) => { const k = col + '|' + (x.map ? x.map.uuid : '') + '|' + (x.em || '') + '|' + (x.op || '') + '|' + (x.side || ''); let m = mats.get(k); if (!m) { m = new THREE.MeshStandardMaterial({ color: col, map: x.map || null, emissive: x.em || 0, transparent: !!x.op, opacity: x.op || 1, alphaTest: x.at || 0, side: x.side ? THREE.DoubleSide : THREE.FrontSide, flatShading: !!x.flat, roughness: x.r ?? 0.88, metalness: 0, ...(x.nm ? { normalMap: x.nm } : {}) });   /* [content] round 3: lit like the game (PBR, the game's environment light) */ mats.set(k, m); } return m; };
  const solid = (x0, x1, z0, z1) => T.boxes.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) });
  // box(w, h, d, x, y(bottom), z, colour, { solid, ry, map, em })
  const box = (w, h, d, x, y, z, col, x2 = {}) => { const wm = x2.wm && wmat(x2.wm, x2.tint), plain = !wm && !x2.map && !x2.op && !x2.noDetail && w * h * d > 0.02, m = new THREE.Mesh(wm ? uvBox(w, h, d, 1 / ((X.world && X.world.TILE && X.world.TILE[x2.wm]) || 2)) : plain ? uvBox(w, h, d) : boxG, wm || mat(col, plain ? { ...x2, map: detailTex() } : x2)); shade(m);   /* [content] design pass: plain boxes get a weathered surface, tiled by their real size (never stretched) */ m.scale.set(w, h, d); m.position.set(x, y + h / 2, z); if (x2.ry) m.rotation.y = x2.ry; scene.add(m); if (x2.solid) { const q = Math.abs(Math.sin(x2.ry || 0)) > 0.7; solid(x - (q ? d : w) / 2 - (x2.pad || 0), x + (q ? d : w) / 2 + (x2.pad || 0), z - (q ? w : d) / 2 - (x2.pad || 0), z + (q ? w : d) / 2 + (x2.pad || 0)); } return m; };
  const cyl = (rt, rb, h, x, y, z, col, x2 = {}) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, x2.seg || 10, 1, !!x2.open), (x2.wm && wmat(x2.wm, x2.tint)) || mat(col, x2)); shade(m); m.position.set(x, y + h / 2, z); if (x2.rx) m.rotation.x = x2.rx; if (x2.rz) m.rotation.z = x2.rz; if (x2.ry) m.rotation.y = x2.ry; scene.add(m); if (x2.solid) { const r = Math.max(rt, rb); solid(x - r, x + r, z - r, z + r); } return m; };
  const blobM = (r, x, y, z, col, x2 = {}) => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, x2.det ?? 1), mat(col, { flat: true, ...x2 })); shade(m); m.position.set(x, y, z); if (x2.sy) m.scale.y = x2.sy; if (x2.sx) m.scale.x = x2.sx; scene.add(m); return m; };
  const ground = (size, col, map, rep, x2 = {}) => { const g = new THREE.PlaneGeometry(size, size); if (map) { map.wrapS = map.wrapT = THREE.RepeatWrapping; if (x2.shared) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rep, uv.getY(i) * rep); } else map.repeat.set(rep, rep); } const m = new THREE.Mesh(g, x2.m || mat(col, { map, r: 1, nm: x2.nm })); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; scene.add(m); return m; };
  const light = (sky, gnd, hi, sun, si, pos) => { scene.add(new THREE.HemisphereLight(sky, gnd, hi * 0.8)); if (sun) { const d = new THREE.DirectionalLight(sun, si); d.position.set(...pos).normalize().multiplyScalar(30); scene.add(d); scene.add(d.target);   /* [content] round 3: the sun casts real shadows over the set (one small map; it only redraws while you're here) */
      const B = o.bounds, cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2, R = Math.max(B.x1 - B.x0, B.z1 - B.z0) * 0.75 + 4; d.position.x += cx; d.position.z += cz; d.target.position.set(cx, 0, cz);
      d.castShadow = !LOWQ(); const S = d.shadow;   /* (phones: the blob shadows under people only — a shadow pass costs a third of the frame there) */ S.mapSize.set(LOWQ() ? 1024 : 2048, LOWQ() ? 1024 : 2048); Object.assign(S.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 70 }); S.camera.updateProjectionMatrix(); S.bias = -0.0004; S.normalBias = 0.03; S.radius = 3; T.sun = d; } };
  const tree = (x, z, h = 4, col = 0x3d6b2e) => { if (realTree(scene, x, z, h / 5.4)) { solid(x - 0.3, x + 0.3, z - 0.3, z + 0.3); return; } cyl(0.16, 0.24, h * 0.55, x, 0, z, 0x5a4030, { solid: true }); blobM(h * 0.32, x, h * 0.72, z, col); blobM(h * 0.24, x + h * 0.15, h * 0.62, z - h * 0.1, col); blobM(h * 0.22, x - h * 0.14, h * 0.85, z + h * 0.08, col); };   /* [content] round 3: the game's own trees (bark, leaf shells, wind) */
  const palm = (x, z, h = 5, lean = 0.15, solidIt = true) => {
    for (let i = 0; i < 5; i++) cyl(0.13, 0.17, h / 5 + 0.05, x + lean * i * h / 5, i * h / 5, z, 0xc8b098, { seg: 7, map: barkTex() });
    if (solidIt) solid(x - 0.25, x + 0.25, z - 0.25, z + 0.25);
    const tx = x + lean * h, ty = h;
    for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, m = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.4, 4), mat(0x3f7a2c, { flat: true })); m.position.set(tx + Math.cos(a) * 1.0, ty - 0.25, z + Math.sin(a) * 1.0); m.rotation.z = Math.PI / 2; m.rotation.y = -a; m.rotateZ(-0.35); m.scale.set(1, 1, 0.25); scene.add(m); }
    blobM(0.3, tx, ty, z, 0x5a4a2a);
  };
  return { T, scene, mat, box, cyl, blobM, ground, light, tree, palm, solid };
}
// [content] design pass: a shared weathering texture (soft blotches, grit, a few streaks) and unit boxes whose UVs run in
// metres (÷ 2), so a 20 m wall and a 1 m crate show the same grain
let DETAIL = null; const UVB = new Map();
function detailTex() {
  if (DETAIL) return DETAIL;
  DETAIL = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#f2f0ec'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { const x = Math.random() * w, y = Math.random() * h, r = 18 + Math.random() * 46, gr = g.createRadialGradient(x, y, 0, x, y, r), a = 0.05 + Math.random() * 0.08; gr.addColorStop(0, `rgba(90,80,70,${a})`); gr.addColorStop(1, 'rgba(90,80,70,0)'); g.fillStyle = gr; for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { g.save(); g.translate(ox, oy); g.fillRect(x - r, y - r, r * 2, r * 2); g.restore(); } }
    for (let i = 0; i < 2600; i++) { const v = Math.random(); g.fillStyle = v < 0.5 ? `rgba(70,62,54,${0.05 + Math.random() * 0.1})` : `rgba(255,255,255,${0.05 + Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); }
    for (let i = 0; i < 14; i++) { const x = Math.random() * w, y0 = Math.random() * h, L = 20 + Math.random() * 70; const gr = g.createLinearGradient(0, y0, 0, y0 + L); gr.addColorStop(0, 'rgba(60,52,44,.09)'); gr.addColorStop(1, 'rgba(60,52,44,0)'); g.fillStyle = gr; g.fillRect(x, y0, 1.5 + Math.random() * 2, L); }
  });
  DETAIL.wrapS = DETAIL.wrapT = THREE.RepeatWrapping;
  return DETAIL;
}
function uvBox(w, h, d, S = 0.5) {
  const k = `${w.toFixed(2)}|${h.toFixed(2)}|${d.toFixed(2)}|${S.toFixed(3)}`; let g = UVB.get(k); if (g) return g;
  g = new THREE.BoxGeometry(1, 1, 1); const uv = g.attributes.uv;
  // BoxGeometry faces in order: +x, -x, +y, -y, +z, -z (4 verts each): +-x span d × h, +-y w × d, +-z w × h
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * dims[f][0] * S, uv.getY(i) * dims[f][1] * S); }
  uv.needsUpdate = true; UVB.set(k, g); return g;
}
// [content] design pass: a few drawn surfaces for the sets (windows, doors, planks) instead of flat colour
const TXC = new Map(); const memo = (k, f) => TXC.get(k) || (TXC.set(k, f()), TXC.get(k));
function winTex(lit) {
  return memo('win' + lit, () => canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#f2eee4'; g.fillRect(0, 0, w, h);
    const gl = g.createLinearGradient(0, 0, w, h); if (lit) { gl.addColorStop(0, '#fff2c8'); gl.addColorStop(1, '#e8b860'); } else { gl.addColorStop(0, '#a9c4d8'); gl.addColorStop(0.55, '#6e8aa2'); gl.addColorStop(1, '#4a627a'); }
    g.fillStyle = gl; g.fillRect(12, 12, w - 24, h - 24);
    if (lit) { g.fillStyle = 'rgba(190,70,50,.55)'; g.fillRect(12, 12, 22, h - 24); g.fillRect(w - 34, 12, 22, h - 24); g.fillStyle = 'rgba(120,40,30,.35)'; for (let x = 14; x < 34; x += 5) g.fillRect(x, 12, 1.5, h - 24); for (let x = w - 32; x < w - 12; x += 5) g.fillRect(x, 12, 1.5, h - 24); }
    else { g.fillStyle = 'rgba(255,255,255,.22)'; g.beginPath(); g.moveTo(20, h - 20); g.lineTo(60, 20); g.lineTo(78, 20); g.lineTo(38, h - 20); g.fill(); }
    g.fillStyle = '#f2eee4'; g.fillRect(w / 2 - 3, 12, 6, h - 24); g.fillRect(12, h / 2 - 3, w - 24, 6);
    g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; g.strokeRect(12, 12, w - 24, h - 24);
  }));
}
function doorTex(col, plain = false) {
  return canvasTex(64, 128, (g, w, h) => {
    g.fillStyle = col; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(0,0,0,${0.04 + Math.random() * 0.06})`; g.fillRect(Math.random() * w, 0, 1, h); }
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2;
    if (plain) { for (let x = 8; x < w; x += 12) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 4; g.beginPath(); g.moveTo(4, 20); g.lineTo(w - 4, 20); g.moveTo(4, h - 20); g.lineTo(w - 4, h - 20); g.moveTo(6, h - 22); g.lineTo(w - 6, 22); g.stroke(); }
    else { for (const [y, hh] of [[10, 44], [64, 54]]) { g.strokeRect(10, y, w - 20, hh); g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(12, y + 2, w - 24, 4); } }
    g.fillStyle = '#d8b860'; g.beginPath(); g.arc(w - 12, h * 0.56, 3.2, 0, 7); g.fill();
  });
}
function barsTex() {
  return memo('bars', () => canvasTex(64, 64, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1c2024'); gr.addColorStop(1, '#2c3238'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,230,160,.12)'; g.fillRect(6, 30, 52, 28);
    g.fillStyle = '#8a9096'; for (let x = 6; x < w; x += 10) g.fillRect(x, 0, 3, h); g.fillRect(0, 4, w, 3); g.fillRect(0, h - 7, w, 3);
    g.fillStyle = 'rgba(255,255,255,.25)'; for (let x = 6; x < w; x += 10) g.fillRect(x, 0, 1, h);
  }));
}
function fabricTex() {
  return memo('fabric', () => { const t = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#f2efe8'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.05})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 1 + Math.random() * 2); }
    g.fillStyle = 'rgba(0,0,0,.22)'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 2, h);
    const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, 'rgba(0,0,0,.35)'); gr.addColorStop(0.25, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }); t.wrapS = THREE.RepeatWrapping; return t; });
}
function crateTex(col) {
  return memo('crate' + col, () => canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = col; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.08})`; g.fillRect(Math.random() * w, Math.random() * h, 8 + Math.random() * 14, 1); }
    g.fillStyle = 'rgba(0,0,0,.35)'; for (let y = 16; y < h; y += 16) g.fillRect(0, y - 1, w, 2);
    g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6); g.lineWidth = 5; g.beginPath(); g.moveTo(6, 6); g.lineTo(w - 6, h - 6); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 2; g.strokeRect(5, 5, w - 10, h - 10);
  }));
}
function stripeTex(a, b) { return memo('stripe' + a + b, () => canvasTex(64, 64, (g, w, h) => { for (let x = 0; x < w; x += 16) { g.fillStyle = (x / 16) % 2 ? b : a; g.fillRect(x, 0, 16, h); } g.fillStyle = 'rgba(0,0,0,.12)'; for (let i = 0; i < 300; i++) g.fillRect(Math.random() * w, Math.random() * h, 1, 1); })); }
function gateTex() {
  return memo('gate', () => canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#6a4026'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${0.05 + Math.random() * 0.06})`; g.fillRect(x, 0, 16, h); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, 0, 2, h); }
    g.fillStyle = '#2c2a28'; for (const y of [18, h - 28]) { g.fillRect(0, y, w, 9); g.fillStyle = '#8a8680'; for (let x = 8; x < w; x += 20) { g.beginPath(); g.arc(x, y + 4.5, 2, 0, 7); g.fill(); } g.fillStyle = '#2c2a28'; }
    g.fillStyle = '#1e1c1a'; g.fillRect(w / 2 - 1, 0, 2, h); g.beginPath(); g.arc(w / 2 + 10, h / 2, 6, 0, 7); g.lineWidth = 2.5; g.strokeStyle = '#2c2a28'; g.stroke();
  }));
}
function townTex() {
  const t = memo('town', () => canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#c79d6e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '80,50,20' : '255,240,210'},${0.05 + Math.random() * 0.08})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = '#3a2a1e'; g.fillRect(44, 34, 40, 54); g.fillStyle = '#7a4a2a'; g.fillRect(36, 34, 8, 54); g.fillRect(84, 34, 8, 54); g.fillStyle = '#a88058'; g.fillRect(40, 88, 48, 6);
  }));
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function barkTex() {
  return memo('bark', () => { const t = canvasTex(64, 128, (g, w, h) => {
    g.fillStyle = '#7a5a40'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(0,0,0,${0.12 + Math.random() * 0.2})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 10 + Math.random() * 30); }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,230,200,${0.05 + Math.random() * 0.08})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 8 + Math.random() * 20); }
  }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; });
}
function plankTex(col, flat = false) {
  const t = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = col; g.fillRect(0, 0, w, h);
    const n = 8, s2 = (flat ? h : w) / n;
    for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${0.04 + Math.random() * 0.07})`; if (flat) g.fillRect(0, i * s2, w, s2); else g.fillRect(i * s2, 0, s2, h); }
    for (let i = 0; i < 140; i++) { g.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.08})`; if (flat) g.fillRect(Math.random() * w, Math.random() * h, 6 + Math.random() * 20, 1); else g.fillRect(Math.random() * w, Math.random() * h, 1, 6 + Math.random() * 20); }
    g.fillStyle = 'rgba(0,0,0,.45)'; for (let i = 0; i <= n; i++) { if (flat) g.fillRect(0, i * s2 - 1, w, 2); else g.fillRect(i * s2 - 1, 0, 2, h); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function canvasTex(w, h, draw, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
const noiseTex = (base, spots, n = 900, s = 3) => canvasTex(128, 128, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { g.fillStyle = spots[i % spots.length]; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * s, 1 + Math.random() * s); } });

const BUILD = {
  // ---- MAPLE HOLLOW: the backyard behind the house, a wooden fence all round
  maple() {
    const K = kit({ sky: 0x9cc4e4, fog: [30, 90], bounds: { x0: -9, x1: 9, z0: -6.4, z1: 7 }, camBox: { x0: -11, x1: 11, z0: -6.1, z1: 10, y1: 6 }, title: 'MAPLE HOLLOW', sub: 'The backyard — Saturday afternoon', exposure: 1.05,
      spawns: [[-2, 1, Math.PI], [0, 1.4, Math.PI], [2, 1, Math.PI], [0, 3, Math.PI]] });
    const { box, cyl, blobM, ground, light, tree, T } = K;
    light(0xcfe6ff, 0x5a6b3a, 1.6, 0xfff0d8, 2.6, [8, 14, 10]);
    ground(120, 0xffffff, groundTx().grass, 120 / 3.2, { shared: true });   /* [content] round 3: the game's lawn texture + real blades */
    if (!LOWQ()) { const gl = lawn(K.scene, -9.2, -6.6, 9.2, 7.2, (x, z) => !(Math.abs(x) < 3.2 && z < -4.5) && Math.hypot(x + 4.8, z - 3.6) > 1.35 && !(x < -5.6 && z < -2.8) && !(Math.abs(x - 3.2) < 1.1 && Math.abs(z + 2.6) < 1.1)); const t0 = T.tick; T.tick = (dt, t) => { gl(t); if (t0) t0(dt, t); }; }
    // the house's back wall (siding), the back door, windows with the kitchen light on, the deck
    const siding = canvasTex(64, 64, (g) => { g.fillStyle = '#d9d2c0'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#b9b19c'; for (let y = 0; y < 64; y += 8) g.fillRect(0, y, 64, 1.5); });
    siding.wrapS = siding.wrapT = THREE.RepeatWrapping; siding.repeat.set(6, 3);
    box(20, 6.5, 1, 0, 0, -7.4, 0xffffff, { map: siding, wm: 'siding2' });
    box(21, 0.5, 2, 0, 6.5, -7.6, 0x5b4038, { wm: 'shingle0' }); box(20.4, 0.3, 0.12, 0, 6.2, -6.82, 0xf4f0e8, { wm: 'trim' });   // eaves (real shingles) and the fascia board
    box(1.2, 2.2, 0.12, 0, 0.35, -6.86, 0xffffff, { map: doorTex('#7a4a2e') }); box(1.44, 0.1, 0.16, 0, 2.55, -6.84, 0xf4f0e8);   /* [content] design pass: a panelled door, windows with frames, panes and curtains */
    for (const x of [-5.5, -3, 3, 5.5]) { box(1.4, 1.3, 0.1, x, 1.3, -6.86, 0xffffff, { map: winTex(true), em: 0x3a3018 }); box(1.6, 0.12, 0.2, x, 1.25, -6.8, 0xf4f0e8); box(1.56, 0.08, 0.14, x, 2.6, -6.84, 0xf4f0e8); }
    for (const x of [-4, 4]) { box(1.4, 1.2, 0.1, x, 3.9, -6.86, 0xffffff, { map: winTex(false) }); box(1.56, 0.1, 0.16, x, 3.85, -6.82, 0xf4f0e8); }
    { const dk = plankTex('#9a7354', true); dk.repeat.set(3, 1); box(6, 0.3, 2.2, 0, 0, -5.8, 0xffffff, { map: dk, wm: 'floorWood' }); }   // the deck (low: you just walk onto it)
    // the fence: posts, two rails, pickets (instanced)
    const pk = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 1.6, 0.04), wmat('fence') || K.mat(0xc9b08a), 260); pk.castShadow = pk.receiveShadow = true; let n = 0; const M4 = new THREE.Matrix4();
    const fence = (x0, z0, x1, z1) => { const L2 = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0) + Math.PI / 2;
      box(L2, 0.08, 0.06, (x0 + x1) / 2, 0.45, (z0 + z1) / 2, 0xa88c64, { ry, wm: 'fence' }); box(L2, 0.08, 0.06, (x0 + x1) / 2, 1.3, (z0 + z1) / 2, 0xa88c64, { ry, wm: 'fence' });
      for (let t = 0; t <= L2; t += 0.2) { if (n >= 260) break; M4.makeRotationY(ry).setPosition(x0 + (x1 - x0) * t / L2, 0.8, z0 + (z1 - z0) * t / L2); pk.setMatrixAt(n++, M4); }
      for (let t = 0; t <= L2 + 0.01; t += 2.4) box(0.14, 1.75, 0.14, x0 + (x1 - x0) * t / L2, 0, z0 + (z1 - z0) * t / L2, 0x8a6c4a, { wm: 'fence', tint: 0xb8a690 }); };
    fence(-9.3, -6.9, -9.3, 7.3); fence(9.3, -6.9, 9.3, 7.3); fence(-9.3, 7.3, 9.3, 7.3);
    pk.count = n; K.scene.add(pk);
    // a shed, the oak, the picnic table, the grill, a paddling pool, a swing
    { const sp = plankTex('#7d5a3c'); sp.repeat.set(2, 1); box(3, 2.4, 2.4, -7.2, 0, -4.2, 0xffffff, { solid: true, map: sp, wm: 'plank' }); } box(3.4, 0.25, 2.8, -7.2, 2.4, -4.2, 0x4a3a32, { wm: 'shingle1' }); box(0.9, 1.9, 0.06, -6.3, 0, -2.98, 0xffffff, { map: doorTex('#5a3e28', true) });
    tree(6.6, 4.8, 5.2, 0x3f6e2c);
    { const pt = plankTex('#a0744c', true); pt.repeat.set(1, 0.6); const x0 = 3.2, z0 = -2.6;   /* [content] design pass: a real picnic table — plank top and seats on legs, not three solid blocks */
      box(1.9, 0.06, 0.9, x0, 0.72, z0, 0xffffff, { map: pt }); for (const sz of [-1, 1]) box(1.9, 0.05, 0.3, x0, 0.42, z0 + sz * 0.75, 0xffffff, { map: pt });
      for (const sx of [-0.75, 0.75]) { for (const sz of [-1, 1]) { const l = box(0.07, 0.8, 0.07, x0 + sx, 0, z0 + sz * 0.42, 0x7a5636); l.rotation.x = sz * 0.32; l.position.z = z0 + sz * 0.3; } box(0.07, 0.06, 1.8, x0 + sx, 0.36, z0, 0x7a5636); }
      K.solid(x0 - 0.95, x0 + 0.95, z0 - 0.95, z0 + 0.95); }
    cyl(0.32, 0.25, 0.9, -3.6, 0, -4.4, 0x222222, { solid: true, wm: 'darkMetal' }); cyl(0.36, 0.36, 0.18, -3.6, 0.9, -4.4, 0x2b2b2b, { wm: 'darkMetal' });
    cyl(1.2, 1.2, 0.32, -4.8, 0, 3.6, 0x3a8ed0, { seg: 20 }); cyl(1.05, 1.05, 0.02, -4.8, 0.3, 3.6, 0x8fd4f4, { seg: 20 });
    for (const sx of [-1, 1]) { const m = cyl(0.05, 0.05, 2.5, 1 + sx * 1.3, 0, 5.6, 0x6a7a8a, { rz: sx * 0.18 }); m.position.y = 1.2; }
    box(2.9, 0.08, 0.08, 1, 2.35, 5.6, 0x6a7a8a); box(0.6, 0.05, 0.25, 1, 0.55, 5.6, 0x9a3a2a); K.solid(-0.4, 2.4, 5.5, 5.7);
    // the neighbours beyond the fence: houses, trees
    for (const [x, z, c, si] of [[-16, 2, 0xc9c0ae, 0], [16, -1, 0xb7c3c9, 4], [-6, 18, 0xd1c3a4, 1], [9, 18, 0xbfb3a0, 6]]) {   /* [content] round 3: real siding houses with shingle gable roofs, windows */
      box(8, 5, 7, x, 0, z, c, { wm: 'siding' + si }); box(8.6, 0.25, 7.6, x, 5, z, 0x5b4038, { wm: 'trim' });
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 5.6, 2.4, 4, 1).rotateY(Math.PI / 4), wmat('shingle' + (si % 3)) || K.mat(0x5b4038)); roof.scale.set(1.08, 1, 0.95); roof.position.set(x, 6.4, z); shade(roof); K.scene.add(roof);
      for (const dx of [-2.4, 2.4]) for (const fz of [z - 3.55, z + 3.55]) box(1.2, 1.1, 0.06, x + dx, 1.4, fz, 0xffffff, { map: winTex(false) }); }
    for (const [x, z] of [[-13, 11], [13, 9], [2, 14], [-14, -6], [14, -8]]) tree(x, z, 6, 0x456f32);
    T.hoop = hoop(K, { x: 7.6, z: 0.4, nx: -1, nz: 0, h: 3.05 });   /* [content] a hoop on the driveway side of the yard */
    T.darts = dartsAt(K, { x: -9.0, z: -0.6, nx: 1, nz: 0 }); T.range = rangeAt(K, { x: 4.0, z: 6.55, nx: 0, nz: -1 });   /* [content] darts by the fence, bottles at the back */
    return T;
  },
  // ---- the desert town: a walled courtyard (adobe walls, a fountain, palms, an awning)
  desert() {
    const K = kit({ sky: 0xd7c7a2, fog: [28, 110], bounds: { x0: -8, x1: 8, z0: -8, z1: 8 }, camBox: { x0: -7.7, x1: 7.7, z0: -7.7, z1: 7.7, y1: 6 }, title: 'THE DESERT TOWN', sub: 'A walled courtyard — the heat of the day', exposure: 0.95,
      spawns: [[-2, 4, Math.PI], [0, 4.6, Math.PI], [2, 4, Math.PI], [0, 6, Math.PI]] });
    const { box, cyl, blobM, ground, light, palm, T } = K;
    light(0xfff1d0, 0x9a7a52, 1.5, 0xffe2b0, 3.0, [10, 16, 6]);
    const tiles = canvasTex(128, 128, (g, w) => { g.fillStyle = '#c9a072'; g.fillRect(0, 0, w, w); g.strokeStyle = '#a57e55'; g.lineWidth = 2; for (let i = 0; i <= w; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, w); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } for (let i = 0; i < 400; i++) { g.fillStyle = Math.random() < 0.5 ? '#bb9466' : '#d4ad80'; g.fillRect(Math.random() * w, Math.random() * w, 2, 2); } });
    ground(200, 0xffffff, tiles, 60);
    const adobe = 0xd2a878, AW = { wm: 'concrete', tint: 0xe6c49a };   /* [content] round 3: rendered adobe (the game's plaster, tinted), capped */
    box(17, 3.6, 0.8, 0, 0, -8.4, adobe, AW); box(17, 3.6, 0.8, 0, 0, 8.4, adobe, AW); box(0.8, 3.6, 17, -8.4, 0, 0, adobe, AW); box(0.8, 3.6, 17, 8.4, 0, 0, adobe, AW);
    for (const [w, d, x, z] of [[17.4, 1, 0, -8.4], [17.4, 1, 0, 8.4], [1, 17.4, -8.4, 0], [1, 17.4, 8.4, 0]]) box(w, 0.18, d, x, 3.6, z, 0xb88a5a, { wm: 'concrete', tint: 0xc9a070 });
    for (const [x, z, ry] of [[0, -8.0, 0], [0, 8.0, 0]]) { box(2.2, 2.7, 0.1, x, 0, z, 0xffffff, { ry, map: gateTex() });   /* [content] design pass: plank gates with iron straps */ }   // the closed gates
    box(2.8, 0.4, 1, 0, 2.9, -8.4, 0xb88a5a); box(2.8, 0.4, 1, 0, 2.9, 8.4, 0xb88a5a);
    // the fountain
    cyl(1.6, 1.7, 0.6, 0, 0, 0, 0xc49a6a, { seg: 18, solid: true }); cyl(1.35, 1.35, 0.05, 0, 0.55, 0, 0x5ab0c8, { seg: 18, em: 0x0a2a33 }); cyl(0.2, 0.3, 1.4, 0, 0.6, 0, 0xc49a6a);
    cyl(0.55, 0.4, 0.2, 0, 1.9, 0, 0xc49a6a, { seg: 12 });
    // palms, pots, the awning, crates, a bench
    palm(-6.2, -6.2, 5.5, 0.12); palm(6.3, -6.0, 5, -0.12); palm(-6.0, 6.2, 4.6, 0.1);
    for (const [x, z] of [[-3, -7.4], [3, -7.4], [7.4, 3], [-7.4, -2], [7.4, -3]]) { const pot = shade(new THREE.Mesh(new THREE.LatheGeometry([[0.2, 0], [0.34, 0.1], [0.44, 0.38], [0.4, 0.66], [0.3, 0.8], [0.34, 0.86], [0.33, 0.9]].map(([a, b]) => new THREE.Vector2(a, b)), 18), K.mat(0xb0623a, { map: TX.concreteTexture(1), r: 0.9 }))); pot.position.set(x, 0, z); pot.scale.setScalar(1.05); K.scene.add(pot); K.solid(x - 0.45, x + 0.45, z - 0.45, z + 0.45); }   /* [content] round 3: turned terracotta pots, not faceted balls */
    for (const [x, z] of [[4.6, 6.0], [7.2, 6.0], [4.6, 7.7], [7.2, 7.7]]) cyl(0.05, 0.05, 2.4, x, 0, z, 0x5a4030);
    const aw = box(3.2, 0.06, 2.2, 5.9, 2.4, 6.85, 0xffffff, { map: stripeTex('#b33a2a', '#e8dcc0') }); aw.rotation.x = 0.12; aw.position.y = 2.35;
    box(1.6, 0.8, 1, 5.9, 0, 7.4, 0xffffff, { solid: true, map: plankTex('#8a6a48', true) });
    for (const [x, z] of [[-6.8, 3.2], [-6.0, 3.9]]) box(0.8, 0.8, 0.8, x, 0, z, 0xffffff, { solid: true, map: crateTex('#9a7a4e') }); box(0.7, 0.7, 0.7, -6.8, 0.8, 3.2, 0xffffff, { map: crateTex('#8a6a40') });
    box(2.4, 0.45, 0.6, 0, 0, -7.6, 0xffffff, { solid: true, map: plankTex('#9a7354', true) });
    // beyond the walls: the town (taller blocks, a tower), the haze
    for (const [x, z, w, h, d] of [[-14, -14, 8, 7, 7], [12, -15, 9, 9, 6], [-16, 10, 7, 6, 9], [15, 12, 8, 7, 8], [0, -18, 6, 10, 6]]) { const t = townTex().clone(); t.needsUpdate = true; t.repeat.set(Math.max(w, d) / 2.6, h / 3); box(w, h, d, x, 0, z, 0xffffff, { map: t }); box(w + 0.3, 0.35, d + 0.3, x, h, z, 0xb08458); }   /* [content] design pass: shuttered windows on the town beyond, a parapet */
    cyl(1.1, 1.3, 14, -9, 0, -18, 0xd8b488, { seg: 8 }); cyl(1.5, 1.1, 1.5, -9, 14, -18, 0xd8b488, { seg: 8 });
    T.tick = (dt, t) => { };
    T.hoop = hoop(K, { x: 6.6, z: 0, nx: -1, nz: 0, h: 3.05 });   /* [content] */
    T.darts = dartsAt(K, { x: -7.92, z: -4.4, nx: 1, nz: 0, wall: true }); T.range = rangeAt(K, { x: 4.7, z: -7.45, nx: 0, nz: 1 });   /* [content] */
    return T;
  },
  // ---- the prison: the exercise yard, a chain-link fence with razor wire, the cell block and a guard tower outside
  prison() {
    const K = kit({ sky: 0xaeb6bd, fog: [25, 90], bounds: { x0: -11, x1: 11, z0: -8, z1: 8 }, camBox: { x0: -10.7, x1: 10.7, z0: -7.7, z1: 7.7, y1: 6.5 }, title: 'THE PRISON', sub: 'The yard behind the fence — exercise hour', exposure: 1.0,
      spawns: [[-2, 3, Math.PI], [0, 3.5, Math.PI], [2, 3, Math.PI], [0, 5, Math.PI]] });
    const { box, cyl, ground, light, scene, mat, T } = K;
    light(0xdfe6ee, 0x55585a, 1.9, 0xf4f4f0, 1.6, [-6, 14, 8]);
    const yard = canvasTex(256, 256, (g, w) => { g.fillStyle = '#5c5e5f'; g.fillRect(0, 0, w, w); for (let i = 0; i < 2500; i++) { g.fillStyle = ['#525455', '#666869', '#595b5c'][i % 3]; g.fillRect(Math.random() * w, Math.random() * w, 2, 2); } });
    { const a = TX.asphaltTexture(); ground(140, 0xffffff, a, 140 / 6, { shared: true, nm: a.userData && a.userData.normal }); }   /* [content] round 3: the game's asphalt */
    // the court's painted lines
    const lines = canvasTex(256, 192, (g) => { g.clearRect(0, 0, 256, 192); g.strokeStyle = 'rgba(240,226,120,.85)'; g.lineWidth = 4; g.strokeRect(8, 8, 240, 176); g.beginPath(); g.moveTo(128, 8); g.lineTo(128, 184); g.stroke(); g.beginPath(); g.arc(128, 96, 26, 0, Math.PI * 2); g.stroke(); g.strokeRect(8, 66, 40, 60); g.strokeRect(208, 66, 40, 60); });
    const court = new THREE.Mesh(new THREE.PlaneGeometry(13, 9.5), new THREE.MeshLambertMaterial({ map: lines, transparent: true, depthWrite: false })); court.rotation.x = -Math.PI / 2; court.position.set(3, 0.01, -2.5); scene.add(court);
    // chain-link: a see-through texture on panels, posts, razor wire
    const link = canvasTex(64, 64, (g) => { g.clearRect(0, 0, 64, 64); g.strokeStyle = '#c4c8cc'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(0, 32); g.lineTo(32, 0); g.lineTo(64, 32); g.lineTo(32, 64); g.closePath(); g.stroke(); }, true);
    link.wrapS = link.wrapT = THREE.RepeatWrapping;
    const panel = (x0, z0, x1, z1) => { const L2 = Math.hypot(x1 - x0, z1 - z0), t = link.clone(); t.needsUpdate = true; t.repeat.set(L2 * 2.2, 4 * 2.2); const m = new THREE.Mesh(new THREE.PlaneGeometry(L2, 4), new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide })); m.position.set((x0 + x1) / 2, 2, (z0 + z1) / 2); m.rotation.y = Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2; scene.add(m);
      for (let s = 0; s <= L2 + 0.01; s += 3) cyl(0.05, 0.05, 4.2, x0 + (x1 - x0) * s / L2, 0, z0 + (z1 - z0) * s / L2, 0x8a9096, { seg: 6 });
      for (let s = 0.4; s < L2; s += 0.8) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.02, 4, 10), mat(0xb8bcc0)); w.position.set(x0 + (x1 - x0) * s / L2, 4.35, z0 + (z1 - z0) * s / L2); w.rotation.y = Math.atan2(x1 - x0, z1 - z0); scene.add(w); } };
    panel(-11.3, -8.3, 11.3, -8.3); panel(-11.3, 8.3, 11.3, 8.3); panel(-11.3, -8.3, -11.3, 8.3); panel(11.3, -8.3, 11.3, 8.3);
    // outside: the cell block (barred windows), a guard tower, floodlights
    box(34, 9, 6, 0, 0, -15, 0x8d8a82, { wm: 'concrete', tint: 0xb8b2a6 }); box(34.4, 0.5, 6.4, 0, 9, -15, 0x77746c, { wm: 'concrete' });   /* [content] round 3: poured concrete, a coping on top */
    for (let x = -14; x <= 14; x += 3.5) for (const y of [2, 5.5]) { box(1.2, 1.4, 0.1, x, y, -11.95, 0xffffff, { map: barsTex() }); box(1.4, 0.12, 0.2, x, y - 0.1, -11.92, 0x77746c); }   /* [content] design pass: barred windows with a sill */
    cyl(0.35, 0.35, 8, 15, 0, 11, 0x6f6c66, { seg: 6 }); box(3.4, 0.3, 3.4, 15, 8, 11, 0x5a5751); box(3.4, 1.1, 0.1, 15, 8.3, 9.35, 0x6f6c66); box(3.6, 1.6, 3.6, 15, 9.4, 11, 0x4a4844, { op: 0.9 }); box(4, 0.25, 4, 15, 11, 11, 0x3a3834);
    for (const [x, z] of [[-13, 10], [13, -10]]) { cyl(0.12, 0.15, 9, x, 0, z, 0x77797b, { seg: 6 }); box(1.4, 0.5, 0.4, x, 9, z, 0xf4f0d8, { em: 0x8a8670 }); }
    // inside: a basketball hoop, the weights, steel tables, a bleacher
    T.hoop = hoop(K, { x: 9.05, z: -2.5, nx: -1, nz: 0, h: 3.05, paint: false });   /* [content] the yard's hoop: a real one you can shoot at (was a plain post) */
    T.darts = dartsAt(K, { x: -10.7, z: -1.6, nx: 1, nz: 0 }); T.range = rangeAt(K, { x: -2.6, z: -7.45, nx: 0, nz: 1 });   /* [content] */
    box(1.6, 0.45, 0.45, -7.5, 0, -5.8, 0x3a3d40, { solid: true }); cyl(0.03, 0.03, 1.9, -7.5, 1.0, -5.8, 0x999999, { rz: Math.PI / 2 }); for (const sx of [-0.85, 0.85]) cyl(0.22, 0.22, 0.08, -7.5 + sx, 0.78, -5.8, 0x222222, { rz: Math.PI / 2, seg: 12 });
    for (const [x, z] of [[-7, 2.5], [-7, 5.8]]) { box(2, 0.06, 0.9, x, 0.72, z, 0x8a949c); cyl(0.07, 0.09, 0.72, x, 0, z, 0x6a7278, { seg: 8 }); box(1.2, 0.05, 0.5, x, 0.02, z, 0x6a7278); for (const sz of [-1, 1]) { box(2, 0.05, 0.25, x, 0.42, z + sz * 0.7, 0x7a848c); for (const sx of [-0.8, 0.8]) cyl(0.03, 0.03, 0.42, x + sx, 0, z + sz * 0.7, 0x6a7278, { seg: 6 }); } K.solid(x - 1, x + 1, z - 0.85, z + 0.85); }   /* [content] design pass: bolted steel tables on a post, benches on legs */
    for (let i = 0; i < 3; i++) box(5, 0.35, 0.7, 5, i * 0.38, 7.0 - i * 0.7, 0x9aa2a8, { solid: true });
    return T;
  },
  // ---- the jungle: the beach camp (tents, a campfire, the sea in front, the jungle behind, rocks either side)
  jungle() {
    const K = kit({ sky: 0xf2c48c, fog: [30, 120], bounds: { x0: -11, x1: 11, z0: -7, z1: 7.5 }, camBox: { x0: -12, x1: 12, z0: -6.7, z1: 12, y1: 6 }, title: 'RIO VERDE', sub: 'The beach camp — sunset on the sand', exposure: 1.0,
      spawns: [[-2, 3.5, Math.PI], [0, 4, Math.PI], [2, 3.5, Math.PI], [0, 5.5, Math.PI]] });
    const { box, cyl, blobM, ground, light, palm, scene, mat, T } = K;
    light(0xffd8b0, 0x8a6a4a, 1.7, 0xffb070, 2.4, [-12, 8, 14]);
    { const sd = TX.sandTexture(); ground(200, 0xffffff, sd, 200 / 4, { shared: true, nm: sd.userData && sd.userData.normal }); }   /* [content] round 3: the game's sand */
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(400, 200), new THREE.MeshLambertMaterial({ color: 0x2f7fa0, emissive: 0x0a2838 })); sea.rotation.x = -Math.PI / 2; sea.position.set(0, 0.05, 109); scene.add(sea);
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(400, 0.8), new THREE.MeshBasicMaterial({ color: 0xf4f0e4, transparent: true, opacity: 0.7 })); foam.rotation.x = -Math.PI / 2; foam.position.set(0, 0.06, 9.2); scene.add(foam);
    // the jungle wall behind, rocks at the sides
    { const M = wmat('leaves'), M2 = wmat('leaves2') || M, core = wmat('leafCore'), G = treeGeo();   /* [content] round 3: the jungle edge built from the game's leaf shells (not faceted balls), real trees behind */
      for (let x = -26; x <= 26; x += 2.2) { const z = -8.4 - Math.random() * 3, r = 1.6 + Math.random() * 1.2, y = 1.2 + Math.random() * 1.6;
        if (M) { for (const [m, k] of [[core, 0.8], [((x * 7 & 3) % 2) ? M2 : M, 1]]) { const o = new THREE.Mesh(k < 1 ? G.core : G.clump, m || M); o.position.set(x, y, z); o.scale.set(r * k, r * 1.3 * k, r * k); o.rotation.y = x; shade(o); scene.add(o); } }
        else blobM(r, x, y, z, 0x2f5a24, { sy: 1.3 }); }
      for (const x of [-20, -11, -4, 5, 13, 21]) realTree(scene, x, -13 - (x & 3), 1.3, 1); }
    for (const x of [-14, -8, -3, 2, 7, 12, 17]) palm(x, -9.4 - (x & 1), 6 + (x & 3) * 0.4, 0.12, false);
    { const rt = TX.rockTexture(); rt.wrapS = rt.wrapT = THREE.RepeatWrapping; for (const sx of [-1, 1]) for (let z = -7; z <= 8; z += 1.9) blobM(1.1 + ((z * 3) & 1) * 0.4, sx * (11.9 + ((z * 5) & 1) * 0.4), 0.6, z, 0xb0aaa0, { sy: 0.85, det: 2, flat: false, map: rt, nm: rt.userData && rt.userData.normal }); }   /* [content] round 3: real rock */
    // the camp: two tents, the fire with logs round it, crates, a canoe, a hammock between two palms
    const tent = (x, z, ry, col) => { const cl = TX.canvasClothTexture([(col >> 16) & 255, (col >> 8) & 255, col & 255].map(v => v * 0.8 | 0)); cl.wrapS = cl.wrapT = THREE.RepeatWrapping; cl.repeat.set(3, 2); const sh = new THREE.Shape(); sh.moveTo(-1.35, 0); sh.lineTo(0, 1.75); sh.lineTo(1.35, 0); sh.lineTo(1.05, 0); sh.lineTo(0, 1.38); sh.lineTo(-1.05, 0); sh.closePath(); const tg = new THREE.ExtrudeGeometry(sh, { depth: 2.6, bevelEnabled: false }).translate(0, -1.05, -1.3); const m = shade(new THREE.Mesh(tg, mat(0xffffff, { map: cl, r: 0.95, side: true })));   /* an A-frame ridge tent, open at the ends */
      { const fl = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.6).rotateX(-Math.PI / 2), mat(0x3a3428, { r: 1 })); fl.position.set(x, 0.02, z); fl.rotation.y = ry; scene.add(fl); }   /* [content] round 3: real canvas cloth */   /* [content] design pass: canvas with seams, not flat paint */ m.position.set(x, 1.05, z); m.rotation.y = ry; scene.add(m); K.solid(x - 1.3, x + 1.3, z - 1.3, z + 1.3); };
    tent(-6.5, -3.8, 0, 0xd06a2a); tent(-2.6, -4.6, 0.3, 0x3a7a9a);
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; cyl(0.07, 0.07, 1.0, 2 + Math.cos(a) * 0.3, 0.1, 0.4 + Math.sin(a) * 0.3, 0x5a3a22, { rz: Math.PI / 2, ry: a, seg: 6 }); }
    const flames = []; for (let k = 0; k < 3; k++) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.28 - k * 0.06, 0.9 - k * 0.15, 6), new THREE.MeshBasicMaterial({ color: [0xff8a20, 0xffb030, 0xffe070][k], transparent: true, opacity: 0.9 })); f.position.set(2 + (k - 1) * 0.1, 0.45, 0.4); scene.add(f); flames.push(f); }
    const fire = new THREE.PointLight(0xff9040, 6, 9, 1.6); fire.position.set(2, 1.0, 0.4); scene.add(fire); K.solid(1.4, 2.6, -0.2, 1.0);
    for (const [x, z, ry] of [[0.4, 0.5, 0.2], [3.6, 0.2, -0.2], [2.1, -1.3, 1.5]]) { cyl(0.22, 0.22, 1.6, x, 0.22, z, 0xffffff, { rz: Math.PI / 2, ry, seg: 8, map: barkTex() }); }
    for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2; blobM(0.13, 2 + Math.cos(a) * 0.62, 0.07, 0.4 + Math.sin(a) * 0.62, 0x6f6a62, { det: 0, sy: 0.6 }); }   /* [content] design pass: bark on the logs, a stone ring round the fire */
    K.solid(-0.1, 0.9, 0.0, 1.0); K.solid(3.1, 4.1, -0.3, 0.7); K.solid(1.6, 2.6, -1.8, -0.8);
    box(0.9, 0.7, 0.7, 7.2, 0, -4.2, 0xffffff, { solid: true, map: crateTex('#8a6a40') }); box(0.8, 0.6, 0.6, 8.1, 0, -4.4, 0xffffff, { solid: true, map: crateTex('#7a5a36') }); box(0.7, 0.5, 0.6, 7.5, 0.7, -4.2, 0xffffff, { map: crateTex('#9a7a4a') });
    const canoe = blobM(0.5, 7.8, 0.22, 4.8, 0xa04a2a, { sx: 4.5, sy: 0.45 }); canoe.rotation.y = 0.4; K.solid(6.2, 9.4, 4.1, 5.5);
    palm(-9.2, 1.0, 5, 0.1); palm(-9.0, 5.0, 5.2, 0.08);
    const ham = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 3.6, 10, 1, true, 0, Math.PI), mat(0xe0c070, { side: true })); ham.rotation.set(Math.PI / 2, 0, Math.PI); ham.position.set(-8.6, 1.0, 3.0); ham.scale.set(1, 1, 0.35); scene.add(ham);
    T.tick = (dt, t) => { const k = 0.85 + Math.sin(t * 17) * 0.08 + Math.sin(t * 7.3) * 0.07; fire.intensity = 6 * k; flames.forEach((f, i) => { f.scale.y = k * (1 + Math.sin(t * 11 + i) * 0.12); }); foam.position.z = 9.2 + Math.sin(t * 0.7) * 0.4; };
    T.hoop = hoop(K, { x: 9.6, z: 1.2, nx: -1, nz: 0, h: 3.05, sand: true });   /* [content] a beach hoop */
    T.darts = dartsAt(K, { x: 0.6, z: -6.6, nx: 0, nz: 1 }); T.range = rangeAt(K, { x: 5.2, z: -6.45, nx: 0, nz: 1 });   /* [content] */
    return T;
  },
  // ---- the stadium: the home dressing room (lockers, benches, the tactics board) and the tunnel out to the pitch
  stadium() {
    const K = kit({ sky: 0x1a1c20, fog: null, bounds: { x0: -7, x1: 7, z0: -5, z1: 12 }, camBox: { x0: -6.8, x1: 6.8, z0: -4.8, z1: 11.8, y1: 3.0 }, title: 'THE STADIUM', sub: 'The dressing room and the players\' tunnel', exposure: 1.0,
      spawns: [[-1.8, 1.8, Math.PI], [0, 2.4, Math.PI], [1.8, 1.8, Math.PI], [0, 3.6, Math.PI]] });
    const { box, cyl, ground, light, scene, mat, T, solid } = K; T.camWalls = true;
    light(0xf0f2f4, 0x50504c, 1.5, 0xffffff, 0.6, [2, 10, 4]);
    const lino = canvasTex(128, 128, (g, w) => { g.fillStyle = '#3a4a6a'; g.fillRect(0, 0, w, w); for (let i = 0; i < 700; i++) { g.fillStyle = ['#34445f', '#40507a', '#384868'][i % 3]; g.fillRect(Math.random() * w, Math.random() * w, 2, 2); } });
    ground(80, 0xffffff, lino, 16);
    // the walls (and the ceiling with its light panels)
    const wall = 0xd8d4cc;
    box(14.6, 3.4, 0.3, 0, 0, -5.3, wall); box(0.3, 3.4, 10.6, -7.3, 0, 0, wall); box(0.3, 3.4, 10.6, 7.3, 0, 0, wall);
    box(5.2, 3.4, 0.3, -4.7, 0, 5.15, wall); box(5.2, 3.4, 0.3, 4.7, 0, 5.15, wall);
    solid(-7.5, -2.0, 5.0, 12.5); solid(2.0, 7.5, 5.0, 12.5);   // the tunnel's sides
    box(14.6, 0.2, 10.6, 0, 3.4, 0, 0x9a9890);
    for (const x of [-4, 0, 4]) for (const z of [-2.5, 2]) { box(1.6, 0.04, 0.8, x, 3.36, z, 0xffffff, { em: 0xe8e8e0 }); }
    const pl = new THREE.PointLight(0xfff4e0, 8, 14, 1.4); pl.position.set(0, 3, 0); scene.add(pl);
    // the lockers (a texture of doors with numbers), along three walls
    const lk = canvasTex(256, 128, (g) => { g.fillStyle = '#b8282a'; g.fillRect(0, 0, 256, 128); for (let i = 0; i < 4; i++) { g.strokeStyle = '#7a1416'; g.lineWidth = 3; g.strokeRect(i * 64 + 2, 2, 60, 124); g.fillStyle = '#f2e6c8'; g.font = 'bold 18px sans-serif'; g.fillText(String(7 + i * 3), i * 64 + 22, 30); g.fillStyle = '#5a0c0e'; for (let k = 0; k < 4; k++) g.fillRect(i * 64 + 14, 48 + k * 6, 34, 2); } });
    lk.wrapS = THREE.RepeatWrapping; lk.repeat.set(3, 1);
    box(12, 2.3, 0.6, 0, 0, -4.8, 0xffffff, { map: lk, solid: true });
    const lk2 = lk.clone(); lk2.needsUpdate = true; lk2.repeat.set(2.5, 1);
    box(0.6, 2.3, 8.6, -6.8, 0, -0.3, 0xffffff, { map: lk2, solid: true }); box(0.6, 2.3, 8.6, 6.8, 0, -0.3, 0xffffff, { map: lk2, solid: true });
    // benches, the tactics board, the badge on the floor, kit bags, balls
    { const bp = plankTex('#9a7354', true), bp2 = plankTex('#9a7354'); bp.repeat.set(4, 0.4); bp2.repeat.set(0.4, 3);   /* [content] design pass: slatted benches on steel legs */
      const bench = (w, d, x, z, rot) => { box(w, 0.07, d, x, 0.4, z, 0xffffff, { map: rot ? bp2 : bp }); const L = Math.max(w, d), n = Math.max(2, Math.round(L / 1.6)); for (let i = 0; i < n; i++) { const t = -L / 2 + 0.25 + i * (L - 0.5) / (n - 1); box(rot ? d * 0.85 : 0.05, 0.4, rot ? 0.05 : d * 0.85, rot ? x : x + t, 0, rot ? z + t : z, 0x50545a); } K.solid(x - w / 2, x + w / 2, z - d / 2, z + d / 2); };
      bench(10, 0.5, 0, -3.6, false); for (const x of [-5.9, 5.9]) bench(0.5, 7, x, -0.3, true); bench(2.6, 0.6, 0, -0.9, false); }
    const tb = canvasTex(256, 160, (g) => { g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, 256, 160); g.strokeStyle = '#2a7a3a'; g.lineWidth = 3; g.strokeRect(10, 10, 236, 140); g.beginPath(); g.moveTo(128, 10); g.lineTo(128, 150); g.stroke(); g.beginPath(); g.arc(128, 80, 22, 0, 7); g.stroke(); g.fillStyle = '#c62a1e'; for (const [x, y] of [[60, 40], [60, 120], [90, 80], [160, 50], [170, 110], [200, 80]]) { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); } g.strokeStyle = '#1a3aa0'; g.beginPath(); g.moveTo(90, 80); g.quadraticCurveTo(130, 30, 160, 50); g.stroke(); });
    box(2.6, 1.6, 0.06, 0, 1.0, -4.46, 0xffffff, { map: tb });
    const badge = canvasTex(256, 256, (g) => { g.clearRect(0, 0, 256, 256); g.fillStyle = 'rgba(232,200,80,.9)'; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.fill(); g.fillStyle = '#b8282a'; g.beginPath(); g.arc(128, 128, 100, 0, 7); g.fill(); g.fillStyle = '#f2e6c8'; g.font = 'bold 64px sans-serif'; g.textAlign = 'center'; g.fillText('FC', 128, 150); });
    const bm = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshLambertMaterial({ map: badge, transparent: true, depthWrite: false })); bm.rotation.x = -Math.PI / 2; bm.position.set(0, 0.01, 1.6); scene.add(bm);
    for (const [x, z, c] of [[-4.6, -3.0, 0x1a3a7a], [4.2, -3.1, 0x1a3a7a], [5.2, 2.6, 0x1a1a1a]]) box(0.8, 0.4, 0.35, x, 0.45, z, c);
    for (const [x, z] of [[3.4, 3.2], [3.9, 3.6], [-3.6, 3.4]]) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 1), mat(0xf4f4f4, { flat: true })); b.position.set(x, 0.11, z); scene.add(b); }
    // the tunnel: concrete, a gate at the end, and the bright pitch beyond it
    box(0.3, 3.4, 7, -2.15, 0, 8.6, 0x9a9890, { wm: 'concrete' }); box(0.3, 3.4, 7, 2.15, 0, 8.6, 0x9a9890, { wm: 'concrete' }); box(4.6, 0.2, 7, 0, 3.0, 8.6, 0x7a7872, { wm: 'concrete', tint: 0x8a8880 });
    for (const z of [6.5, 9.0, 11.2]) box(0.8, 0.04, 0.4, 0, 2.97, z, 0xffffff, { em: 0xd8d8d0 });
    for (let x = -1.8; x <= 1.81; x += 0.3) cyl(0.025, 0.025, 2.8, x, 0, 12.2, 0x2a2c30, { seg: 5 }); box(4, 0.1, 0.1, 0, 2.8, 12.2, 0x2a2c30);
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(80, 60), new THREE.MeshBasicMaterial({ color: 0x4aa84a })); pitch.rotation.x = -Math.PI / 2; pitch.position.set(0, 0.01, 42); scene.add(pitch);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3), new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.35 })); glow.position.set(0, 1.5, 12.4); scene.add(glow);
    { const st = new THREE.Mesh(new THREE.BoxGeometry(60, 14, 2), new THREE.MeshBasicMaterial({ color: 0x3a4250 })); st.position.set(0, 7, 72); scene.add(st); }   // the far stand
    T.hoop = hoop(K, { x: -4.6, z: 4.45, nx: 0, nz: -1, h: 2.6, wall: true, ceil: 3.36 });   /* [content] a training hoop on the dressing-room wall (low ceiling) */
    T.darts = dartsAt(K, { x: 4.6, z: 4.9, nx: 0, nz: -1, wall: true }); T.range = rangeAt(K, { x: 0, z: 11.3, nx: 0, nz: -1 });   /* [content] darts on the wall, bottles down the tunnel */
    return T;
  },
};

// ================================================================ [content] the lobby hoop: shoot baskets while you wait
// Every lobby has a hoop (the yard's, the beach's, a training hoop on the dressing-room wall). Walk up in front of it and
// hold G (touch: hold 🏀 SHOOT): the meter runs back and forth; let go in the green and it drops. Everybody sees every
// ball fly (one 'state' message per shot: { lbb }), and your score (made / shots) is on your name tag.
const BB = { charging: false, t0: 0, c: 0, made: 0, shots: 0, streak: 0, balls: [], seen: new Set(), seq: 0 };
const BALL_R = 0.12, RIM_R = 0.23, GRAV = 9.8, BALL_MAX = 6;
let ballTex = null, ballGeo = null, ballMat = null;
function hoop(K, o) {
  const { scene, solid } = K, n = V(o.nx, 0, o.nz).normalize(), ry = Math.atan2(n.x, n.z), h = o.h;
  const C = V(o.x, h, o.z), B = C.clone().addScaledVector(n, -0.42);   // the rim's centre, the backboard's face
  const g = new THREE.Group(); g.position.set(B.x, 0, B.z); g.rotation.y = ry; scene.add(g);
  const M = (col, x = {}) => new THREE.MeshStandardMaterial({ color: col, roughness: x.r ?? 0.6, metalness: x.m ?? 0.2, map: x.map || null, transparent: !!x.t, alphaTest: x.a || 0, side: x.side || THREE.FrontSide });
  const add = (geo, mat, x, y, z, rx = 0, ryy = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ryy, rz); g.add(m); return m; };
  // the backboard: tempered glass look (white face, the orange frame and the shooter's square), a steel frame round it
  const face = canvasTex(256, 160, (c, w, hh) => { c.fillStyle = '#f4f6f8'; c.fillRect(0, 0, w, hh); c.strokeStyle = '#d2501e'; c.lineWidth = 9; c.strokeRect(5, 5, w - 10, hh - 10); c.lineWidth = 7; c.strokeRect(w / 2 - 38, hh - 74, 76, 56); c.fillStyle = 'rgba(0,0,0,.05)'; for (let i = 0; i < 30; i++) c.fillRect(Math.random() * w, Math.random() * hh, 30, 1); });
  const bw = o.wall ? 1.2 : 1.5, bh = o.wall ? 0.8 : 0.95;
  add(new THREE.BoxGeometry(bw, bh, 0.035), [M(0xdde2e6), M(0xdde2e6), M(0xdde2e6), M(0xdde2e6), M(0xffffff, { map: face, r: 0.25 }), M(0xb8bec4)], 0, h - 0.15 + bh / 2, 0);
  add(new THREE.BoxGeometry(bw + 0.06, 0.05, 0.06), M(0x3a3f44, { m: 0.7, r: 0.4 }), 0, h - 0.17, -0.02);
  add(new THREE.BoxGeometry(bw + 0.06, 0.05, 0.06), M(0x3a3f44, { m: 0.7, r: 0.4 }), 0, h - 0.13 + bh, -0.02);
  // the rim and its bracket, the net (a see-through knotted mesh)
  const rimM = M(0xd2481a, { m: 0.6, r: 0.35 });
  add(new THREE.TorusGeometry(RIM_R, 0.011, 6, 28), rimM, 0, h, 0.42, Math.PI / 2);
  add(new THREE.BoxGeometry(0.14, 0.03, 0.2), rimM, 0, h - 0.01, 0.1); add(new THREE.BoxGeometry(0.16, 0.12, 0.02), rimM, 0, h - 0.05, 0.03);
  const netT = canvasTex(64, 64, (c) => { c.clearRect(0, 0, 64, 64); c.strokeStyle = '#f4f4f0'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 0); c.lineTo(64, 64); c.moveTo(64, 0); c.lineTo(0, 64); c.stroke(); });
  netT.wrapS = netT.wrapT = THREE.RepeatWrapping; netT.repeat.set(6, 2);
  const net = add(new THREE.CylinderGeometry(RIM_R, 0.13, 0.4, 14, 2, true), M(0xffffff, { map: netT, t: true, a: 0.35, side: THREE.DoubleSide, r: 1, m: 0 }), 0, h - 0.2, 0.42);
  // the post (padded at the bottom) and the arm out to the board, or wall brackets
  if (!o.wall) {
    const post = M(0x2c3136, { m: 0.6, r: 0.45 });
    add(new THREE.CylinderGeometry(0.075, 0.085, h + 0.55, 12), post, 0, (h + 0.55) / 2, -0.85);
    add(new THREE.BoxGeometry(0.08, 0.08, 0.9), post, 0, h + 0.38, -0.42); add(new THREE.BoxGeometry(0.08, 0.08, 1.0), post, 0, h + 0.05, -0.45, 0.45);
    add(new THREE.BoxGeometry(0.34, 1.2, 0.34), M(0x1f4f9a, { r: 0.9, m: 0 }), 0, 0.6, -0.85);
    add(new THREE.BoxGeometry(0.6, 0.06, 0.6), M(0x55595c, { r: 0.8 }), 0, 0.03, -0.85);
    const P2 = B.clone().addScaledVector(n, -0.85); solid(P2.x - 0.2, P2.x + 0.2, P2.z - 0.2, P2.z + 0.2);
  } else { const br = M(0x3a3f44, { m: 0.7, r: 0.4 }); for (const sx of [-0.4, 0.4]) add(new THREE.BoxGeometry(0.05, 0.05, 0.4), br, sx, h + 0.3, -0.2); }
  // the painted key and the free-throw line on the ground
  if (o.paint !== false) {
    const key = canvasTex(256, 256, (c, w) => { c.clearRect(0, 0, w, w); c.strokeStyle = o.sand ? 'rgba(250,250,245,.7)' : 'rgba(250,250,245,.85)'; c.lineWidth = 5; c.strokeRect(78, 4, 100, 150); c.beginPath(); c.arc(128, 154, 50, 0, Math.PI); c.stroke(); c.beginPath(); c.arc(128, 20, 118, 0.15, Math.PI - 0.15); c.stroke(); });
    const k = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2), new THREE.MeshLambertMaterial({ map: key, transparent: true, depthWrite: false })); k.rotation.x = -Math.PI / 2; k.rotation.z = ry; k.renderOrder = 1;
    const kc = B.clone().addScaledVector(n, 2.6 - 0.1); k.position.set(kc.x, 0.012, kc.z); scene.add(k);
  }
  // a rack of balls by the post
  const rk = B.clone().addScaledVector(n, 0.1).add(V(n.z, 0, -n.x).multiplyScalar(o.wall ? 1.1 : 1.3));
  const rack = new THREE.Group(); rack.position.set(rk.x, 0, rk.z); rack.rotation.y = ry; scene.add(rack);
  const rm = M(0x2c3136, { m: 0.7, r: 0.4 }); solid(rk.x - 0.3, rk.x + 0.3, rk.z - 0.3, rk.z + 0.3);
  for (const sx of [-0.2, 0.2]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.42, 0.03), rm); l.position.set(sx, 0.21, 0); rack.add(l); }
  { const t = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.03, 0.26), rm); t.position.y = 0.42; rack.add(t); }
  for (let i = 0; i < 2; i++) { const b = new THREE.Mesh(ballGeometry(), ballMaterial()); b.position.set(-0.1 + i * 0.2, 0.42 + BALL_R + 0.01, 0); b.rotation.set(i, i * 2, 0); rack.add(b); }
  return { x: C.x, z: C.z, h, nx: n.x, nz: n.z, bx: B.x, bz: B.z, bw, bh, ceil: o.ceil || 0, net, netY: h - 0.2, pole: o.wall ? null : B.clone().addScaledVector(n, -0.85) };
}
function ballGeometry() { return ballGeo || (ballGeo = new THREE.SphereGeometry(BALL_R, 22, 14)); }
function ballMaterial() {
  if (ballMat) return ballMat;
  ballTex = canvasTex(256, 128, (c, w, h) => { c.fillStyle = '#d0601e'; c.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { c.fillStyle = ['#c4581a', '#d86a26', '#b85216'][i % 3]; c.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
    c.strokeStyle = '#1a120c'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w, h / 2); for (const x of [0, w / 4, w / 2, 3 * w / 4]) { c.moveTo(x, 0); c.lineTo(x, h); } c.stroke();
    c.beginPath(); for (const x0 of [w / 8, 5 * w / 8]) { for (let y = 0; y <= h; y += 2) { const x = x0 + Math.sin(y / h * Math.PI) * w / 10 * (x0 < w / 2 ? 1 : -1); y ? c.lineTo(x, y) : c.moveTo(x, y); } } c.stroke(); });
  return (ballMat = new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.75, metalness: 0 }));
}
function hoopFront() { const H = L.T && L.T.hoop; if (!H || !L.me) return null; const p = L.me.s.pos, dx = p.x - H.x, dz = p.z - H.z, d = Math.hypot(dx, dz), f = dx * H.nx + dz * H.nz; return d < 8.5 && f > 0.55 ? d : null; }
function shootStart() {
  if (!L.on || !L.me || BB.charging || hoopFront() == null || L.me.s.jump.st !== 'ground') return;
  if (L.emote === 2 && L.me.s.act === DANCE) L.me.s.stopAct(0.3);
  BB.charging = true; BB.t0 = now(); BB.c = 0; L.emote = 4; L.emT = 0.3;
}
function shootEnd() {
  if (!BB.charging) return; BB.charging = false;
  const H = L.T.hoop, s = L.me.s, c = BB.c; L.emT = 0.3;
  if (!H) return;
  const y0 = 2.15 * (s.root ? s.root.scale.y || 1 : 1), dx = H.x - s.pos.x, dz = H.z - s.pos.z, D = Math.hypot(dx, dz); if (D < 0.4) return;
  const ux = dx / D, uz = dz / D, x0 = s.pos.x + ux * 0.3, z0 = s.pos.z + uz * 0.3, Dd = D - 0.3, Hh = H.h - y0;
  /* a real shooter's arc (50-60 degrees, aimed a hand past the middle of the rim so it drops in steep); under a low
     ceiling the arc comes down until it clears it */
  const Da = Dd + 0.05, vOf = t => { const den = 2 * Math.cos(t) ** 2 * (Da * Math.tan(t) - Hh); return den > 0.05 ? Math.sqrt(GRAV * Da * Da / den) : 1e9; };
  let th = clamp(1.06 - Dd * 0.02 + Math.max(0, 2.2 - Dd) * 0.14, 0.9, 1.25);   /* (close in: higher) */
  if (H.ceil) while (th > 0.6 && y0 + (vOf(th) * Math.sin(th)) ** 2 / (2 * GRAV) > H.ceil - 0.2) th -= 0.02;
  const v = vOf(th) * (1 + (c - 0.7) * 0.12);
  const err = (Math.random() * 2 - 1) * (0.006 + Dd * 0.0016), ca = Math.cos(err), sa = Math.sin(err), hx = ux * ca - uz * sa, hz = ux * sa + uz * ca;
  const b = [MAPS.indexOf(L.mapId), Math.round(x0 * 100) / 100, Math.round(y0 * 100) / 100, Math.round(z0 * 100) / 100, Math.round(hx * v * Math.cos(th) * 1000) / 1000, Math.round(v * Math.sin(th) * 1000) / 1000, Math.round(hz * v * Math.cos(th) * 1000) / 1000, (NET.localId * 1000 + (++BB.seq % 1000))];
  BB.shots++;
  addBall(b, true);
  if (NET.connected()) { const msg = { t: 'state', d: { ts: Math.round(now()), lbb: b } }; NET.send(msg); setTimeout(() => { if (L.on) NET.send(msg); }, 90); }   // (sent twice: a lost packet doesn't lose the ball)
  if (X.SND && X.SND.swing) try { X.SND.swing(0.15, V(x0, y0, z0)); } catch { }
}
function ballIn(b) { if (!Array.isArray(b) || b.length < 8 || MAPS[b[0]] !== L.mapId) return; addBall(b, false); }
function addBall(b, mine) {
  if (BB.seen.has(b[7])) return; BB.seen.add(b[7]); if (BB.seen.size > 200) BB.seen = new Set([...BB.seen].slice(-100));
  if (BB.balls.length >= BALL_MAX) dropBall(BB.balls[0]);
  const m = new THREE.Mesh(ballGeometry(), ballMaterial()); m.position.set(b[1], b[2], b[3]); L.T.scene.add(m);
  BB.balls.push({ m, p: V(b[1], b[2], b[3]), v: V(b[4], b[5], b[6]), t: 0, mine, made: false, rimT: 0, bT: 0, touched: false });
}
function dropBall(o) { if (o.mine && !o.made) BB.streak = 0; o.m.removeFromParent(); const i = BB.balls.indexOf(o); if (i >= 0) BB.balls.splice(i, 1); }
function clearBalls() { const st = BB.streak; for (const o of [...BB.balls]) dropBall(o); BB.streak = st; }
const bq = V(), bn = V();
function meterText(mt, ic, tx) { const i = mt.querySelector('.lbMi'), b = mt.querySelector('.lbMt'); if (i.dataset.k !== ic) { i.dataset.k = ic; i.innerHTML = LI(ic); } if (b.textContent !== tx) b.textContent = tx; }   /* [content] design pass */
function hoopTick(dt) {
  const H = L.T && L.T.hoop, hud = L.hud;
  // the meter, the button
  if (hud) {
    const d = hoopFront(), mt = hud.querySelector('.lbMeter'), sb = hud.querySelector('.lbShoot');
    if (BB.charging) { const t = (now() - BB.t0) / 1000 / 1.05; BB.c = 1 - Math.abs((t % 2) - 1); }
    if (DT.charging) { const t = (now() - DT.t0) / 1000 / 0.95; DT.c = 1 - Math.abs((t % 2) - 1); }
    const S = AIM.on, show = d != null || BB.charging || !!S;
    if (sb) { sb.classList.toggle('show', show); sb.classList.toggle('on', BB.charging || DT.charging); const lb = S ? (S.kind === 'darts' ? `${LI('dart')}<em>THROW</em>${X.touch ? '' : '<kbd>hold G</kbd>'}` : `${LI('fire')}<em>FIRE</em>${X.touch ? '' : '<kbd>G</kbd>'}`) : `${LI('ball')}<em>SHOOT</em>${X.touch ? '' : '<kbd>hold G</kbd>'}`; if (sb.dataset.lb !== lb) { sb.dataset.lb = lb; sb.innerHTML = lb; } }
    if (mt) mt.classList.toggle('nobar', !!S && S.kind === 'range');
    if (mt && S) {   /* [content] darts / the bottle range */
      mt.classList.add('show'); hud.classList.add('hoop');
      mt.querySelector('.lbMbar b').style.width = (S.kind === 'darts' && DT.charging ? DT.c * 100 : 0).toFixed(1) + '%';
      const rs = DT.round.reduce((a, b) => a + b, 0);
      const tx = S.kind === 'darts' ? `ROUND ${rs}${DT.round.length ? ` (${DT.round.length}/3)` : ''} · BEST ${DT.best}` : `${BR.hits} HIT · ${BR.shots} SHOTS`; meterText(mt, S.kind === 'darts' ? 'dart' : 'bottle', tx);
      const hint = S.kind === 'darts' ? (DT.charging ? 'LET GO IN THE GREEN' : `DRAG TO AIM · ${X.touch ? 'HOLD THROW' : 'HOLD G'}, LET GO IN THE GREEN`) : `DRAG TO AIM · ${X.touch ? 'TAP FIRE' : 'G TO FIRE'}`; const sm = mt.querySelector('small'); if (sm.textContent !== hint) sm.textContent = hint;
    } else if (mt) {
      mt.classList.toggle('show', show); hud.classList.toggle('hoop', show);
      if (show) {
        mt.querySelector('.lbMbar b').style.width = (BB.charging ? BB.c * 100 : 0).toFixed(1) + '%';
        const tx = `${BB.made} / ${BB.shots}${BB.streak >= 2 ? ` · ${BB.streak} IN A ROW` : ''}`; meterText(mt, 'ball', tx);
        const hint = BB.charging ? 'LET GO IN THE GREEN' : X.touch ? 'HOLD SHOOT · LET GO IN THE GREEN' : 'HOLD G · LET GO IN THE GREEN'; const sm = mt.querySelector('small'); if (sm.textContent !== hint) sm.textContent = hint;
      }
    }
  }
  if (!H) return;
  if (H.netK > 0) { H.netK = Math.max(0, H.netK - dt * 2.2); const k = Math.sin(H.netK * Math.PI) * 0.35; H.net.scale.set(1 - k * 0.3, 1 + k, 1 - k * 0.3); H.net.position.y = H.netY - k * 0.07; }
  const steps = 4, h = Math.min(dt, 0.05) / steps, B = L.T.bounds;
  for (const o of [...BB.balls]) {
    o.t += dt;
    for (let k = 0; k < steps; k++) {
      const py = o.p.y;
      o.v.y -= GRAV * h; o.p.addScaledVector(o.v, h);
      // the floor, the ceiling (indoors), the walls of the place
      if (o.p.y < BALL_R) { o.p.y = BALL_R; if (o.v.y < -1.2 && o.bT <= 0) { o.bT = 0.08; try { X.SND.mech('bounce', o.p.clone()); } catch { } } o.v.y = Math.abs(o.v.y) < 0.6 ? 0 : -o.v.y * 0.62; o.v.x *= 0.985; o.v.z *= 0.985; }
      if (H.ceil && o.p.y > H.ceil - BALL_R) { o.p.y = H.ceil - BALL_R; o.v.y = -Math.abs(o.v.y) * 0.5; }
      if (o.p.x < B.x0 + BALL_R) { o.p.x = B.x0 + BALL_R; o.v.x = Math.abs(o.v.x) * 0.6; } if (o.p.x > B.x1 - BALL_R) { o.p.x = B.x1 - BALL_R; o.v.x = -Math.abs(o.v.x) * 0.6; }
      if (o.p.z < B.z0 + BALL_R) { o.p.z = B.z0 + BALL_R; o.v.z = Math.abs(o.v.z) * 0.6; } if (o.p.z > B.z1 - BALL_R) { o.p.z = B.z1 - BALL_R; o.v.z = -Math.abs(o.v.z) * 0.6; }
      if (o.p.y < 1.4) for (const b of L.T.boxes) { const cx = clamp(o.p.x, b.x0, b.x1), cz = clamp(o.p.z, b.z0, b.z1), ddx = o.p.x - cx, ddz = o.p.z - cz, d2 = ddx * ddx + ddz * ddz; if (d2 >= BALL_R * BALL_R || d2 < 1e-8) continue; const d = Math.sqrt(d2), nx = ddx / d, nz = ddz / d; o.p.x = cx + nx * BALL_R; o.p.z = cz + nz * BALL_R; const vn = o.v.x * nx + o.v.z * nz; if (vn < 0) { o.v.x -= 1.6 * vn * nx; o.v.z -= 1.6 * vn * nz; } }
      // the backboard (its face, inside its edges)
      const fx = o.p.x - H.bx, fz = o.p.z - H.bz, fd = fx * H.nx + fz * H.nz, lat = fx * H.nz - fz * H.nx;
      if (fd < BALL_R && fd > -0.12 && Math.abs(lat) < H.bw / 2 && o.p.y > H.h - 0.15 && o.p.y < H.h - 0.15 + H.bh) { const vn = o.v.x * H.nx + o.v.z * H.nz; o.p.x += H.nx * (BALL_R - fd); o.p.z += H.nz * (BALL_R - fd); if (vn < 0) { o.v.x -= 1.62 * vn * H.nx; o.v.z -= 1.62 * vn * H.nz; o.touched = true; if (o.rimT <= 0) { o.rimT = 0.1; try { X.SND.mech('bounce', o.p.clone()); } catch { } } } }
      // the rim: the nearest point of its ring
      bq.set(o.p.x - H.x, 0, o.p.z - H.z); const hl = bq.length() || 1e-6;
      bn.set(o.p.x - (H.x + bq.x / hl * RIM_R), o.p.y - H.h, o.p.z - (H.z + bq.z / hl * RIM_R)); const rd = bn.length();
      if (rd < BALL_R + 0.011 && rd > 1e-6) { bn.multiplyScalar(1 / rd); o.p.addScaledVector(bn, BALL_R + 0.011 - rd); const vn = o.v.dot(bn); if (vn < 0) { o.v.addScaledVector(bn, -1.5 * vn); o.v.multiplyScalar(0.92); o.touched = true; if (o.rimT <= 0) { o.rimT = 0.12; try { X.SND.plateDing(o.p.clone(), 0.35); } catch { } } } }
      // through the hoop, going down
      if (!o.made && py > H.h && o.p.y <= H.h && o.v.y < 0 && hl < RIM_R - BALL_R * 0.3) made(o, H);
      // the pole
      if (H.pole && o.p.y < H.h + 0.5) { const px = o.p.x - H.pole.x, pz = o.p.z - H.pole.z, pd = Math.hypot(px, pz); if (pd < BALL_R + 0.08 && pd > 1e-6) { const nx = px / pd, nz = pz / pd; o.p.x = H.pole.x + nx * (BALL_R + 0.08); o.p.z = H.pole.z + nz * (BALL_R + 0.08); const vn = o.v.x * nx + o.v.z * nz; if (vn < 0) { o.v.x -= 1.5 * vn * nx; o.v.z -= 1.5 * vn * nz; } } }
    }
    o.rimT -= dt; o.bT -= dt;
    // rolling: spin it the way it goes
    const sp = Math.hypot(o.v.x, o.v.z); if (sp > 0.02) { bq.set(o.v.z, 0, -o.v.x).normalize(); o.m.rotateOnWorldAxis(bq, sp * dt / BALL_R); }
    if (o.p.y <= BALL_R + 0.001) { o.v.x *= Math.max(0, 1 - 1.2 * dt); o.v.z *= Math.max(0, 1 - 1.2 * dt); }
    o.m.position.copy(o.p);
    if (o.t > 7) dropBall(o);
    else if (o.t > 6.2) o.m.scale.setScalar(Math.max(0.01, (7 - o.t) / 0.8));
  }
}
function made(o, H) {
  o.made = true; H.netK = 1;
  const swish = !o.touched;
  if (o.mine) { BB.made++; BB.streak++; try { X.SND.bell(); } catch { } }
  pop(swish ? 'SWISH!' : o.mine && BB.streak >= 3 ? `ON FIRE! ×${BB.streak}` : '+2', H);
}
function pop(text, H) {
  const e = L.hud && L.hud.querySelector('.lbPop'); if (!e) return;
  const p = V(H.x, H.h + 0.6, H.z).project(L.cam); if (p.z > 1) return;
  e.textContent = text; e.style.left = ((p.x * 0.5 + 0.5) * innerWidth).toFixed(0) + 'px'; e.style.top = ((-p.y * 0.5 + 0.5) * innerHeight).toFixed(0) + 'px'; e.style.transform = 'translate(-50%, -100%)';
  e.classList.remove('go'); void e.offsetWidth; e.classList.add('go');
}
Object.assign(_test, { BB, shootStart, shootEnd, hoopFront });   /* [content] (tests) */

// ================================================================ [content] two more lobby games: DARTS and the BOTTLE RANGE
// Darts: a real board (20 segments, doubles, trebles, the bull) in a pub cabinet with a chalk board, an oche on the
// floor. Stand on the oche and the camera goes over your shoulder: drag to aim (your hand sways a little), hold G
// (touch: hold 🎯 THROW) and let go in the green — too soft drops it low, too hard sends it high. Three darts a round.
// Bottle range: six bottles on a plank across two barrels, a bullet-scarred backboard, an air rifle on a sandbag
// rest. Stand behind the rifle, drag to aim, G / FIRE to shoot. Every throw / shot goes to everyone ({ lbd } / { lbr },
// sent twice), so everybody sees the darts land and the bottles burst. Both have real colliders.
const DART_R = 0.2255, OCHE = 2.37, AIMZ = 1.15;
const SEG = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const DT = { charging: false, t0: 0, c: 0, round: [], best: 0, total: 0, darts: [], flick: 0, seen: new Set(), seq: 0 };
const BR = { hits: 0, shots: 0, cd: 0, shards: [], holes: [], seen: new Set(), seq: 0, resetT: 0, flash: 0, recoil: 0 };
const AIM = { on: null, swT: 0, su: 0, sv: 0, u: 0, v: 0, ok: false };
const latOf = S => V(S.nz, 0, -S.nx);   // the thrower's right, along the board / the bottle row
// where you stand to play it
function standAt(S) { return S.kind === 'darts' ? V(S.x + S.nx * (OCHE + 0.25), 0, S.z + S.nz * (OCHE + 0.25)) : V(S.x + S.nx * 4.6, 0, S.z + S.nz * 4.6); }
function stationNow() {
  if (!L.T || !L.me) return null; const p = L.me.s.pos;
  for (const S of [L.T.darts, L.T.range]) { if (!S) continue; const q = standAt(S); if (Math.hypot(p.x - q.x, p.z - q.z) < AIMZ) return S; }
  return null;
}
// ---- the dartboard
let boardTex = null;
function dartBoardTex() {
  if (boardTex) return boardTex;
  boardTex = canvasTex(512, 512, (c, w) => {
    const cx = w / 2, R = w / 2 - 2, k = R / 0.26;   // the canvas is the number ring (0.26 m); the board 0.2255
    c.fillStyle = '#111'; c.beginPath(); c.arc(cx, cx, R, 0, 7); c.fill();
    const ring = (r0, r1, colA, colB) => { for (let i = 0; i < 20; i++) { const a0 = -Math.PI / 2 + (i - 0.5) * Math.PI / 10, a1 = a0 + Math.PI / 10; c.fillStyle = i % 2 ? colB : colA; c.beginPath(); c.arc(cx, cx, r1 * k, a0, a1); c.arc(cx, cx, r0 * k, a1, a0, true); c.closePath(); c.fill(); } };
    ring(0, 0.170, '#141414', '#efe3c4'); ring(0.162, 0.170, '#c4231c', '#1f8a3c'); ring(0.099, 0.107, '#c4231c', '#1f8a3c');
    c.fillStyle = '#1f8a3c'; c.beginPath(); c.arc(cx, cx, 0.0159 * k, 0, 7); c.fill(); c.fillStyle = '#c4231c'; c.beginPath(); c.arc(cx, cx, 0.00635 * k, 0, 7); c.fill();
    c.strokeStyle = '#c8ccd0'; c.lineWidth = 1.5;   // the wire
    for (const r of [0.170, 0.162, 0.107, 0.099, 0.0159]) { c.beginPath(); c.arc(cx, cx, r * k, 0, 7); c.stroke(); }
    for (let i = 0; i < 20; i++) { const a = -Math.PI / 2 + (i - 0.5) * Math.PI / 10; c.beginPath(); c.moveTo(cx + Math.cos(a) * 0.0159 * k, cx + Math.sin(a) * 0.0159 * k); c.lineTo(cx + Math.cos(a) * 0.170 * k, cx + Math.sin(a) * 0.170 * k); c.stroke(); }
    c.fillStyle = '#f2f2ee'; c.font = 'bold 26px Oswald, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 0; i < 20; i++) { const a = -Math.PI / 2 + i * Math.PI / 10; c.fillText(String(SEG[i]), cx + Math.cos(a) * 0.2 * k, cx + Math.sin(a) * 0.2 * k); }
    c.fillStyle = 'rgba(0,0,0,.08)'; for (let i = 0; i < 400; i++) c.fillRect(Math.random() * w, Math.random() * w, 1, 1);   // old pin holes
  });
  return boardTex;
}
function dartScore(u, v) {
  const r = Math.hypot(u, v); if (r > 0.170) return { n: 0, t: r > DART_R ? 'MISS' : 'OUT' };
  if (r < 0.00635) return { n: 50, t: 'BULLSEYE!' }; if (r < 0.0159) return { n: 25, t: 'BULL 25' };
  let a = Math.atan2(u, v); if (a < 0) a += Math.PI * 2;
  const s = SEG[Math.floor(((a + Math.PI / 20) % (Math.PI * 2)) / (Math.PI / 10))];
  if (r >= 0.162) return { n: s * 2, t: `D${s}` }; if (r >= 0.099 && r < 0.107) return { n: s * 3, t: `T${s}` };
  return { n: s, t: String(s) };
}
function dartsAt(K, o) {
  const { scene, solid } = K, n = V(o.nx, 0, o.nz).normalize(), ry = Math.atan2(n.x, n.z), cy = 1.73;
  const g = new THREE.Group(); g.position.set(o.x, 0, o.z); g.rotation.y = ry; scene.add(g);
  const M = (col, x = {}) => new THREE.MeshStandardMaterial({ color: col, roughness: x.r ?? 0.6, metalness: x.m ?? 0.1, map: x.map || null, side: x.side || THREE.FrontSide });
  const add = (geo, mat, x, y, z, rx = 0, ryy = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ryy, rz); g.add(m); return m; };
  const wood = canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#5a3418'; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 2) { c.fillStyle = `rgba(${30 + Math.random() * 30},${15 + Math.random() * 15},5,.35)`; c.fillRect(0, y, w, 1); } });
  const mW = M(0xffffff, { map: wood, r: 0.55 });
  // the cabinet: a back, a top, sides, two doors open wide (one with the chalk board)
  add(new THREE.BoxGeometry(0.74, 0.8, 0.04), mW, 0, cy, -0.09);
  add(new THREE.BoxGeometry(0.74, 0.04, 0.12), mW, 0, cy + 0.4, -0.04); add(new THREE.BoxGeometry(0.74, 0.04, 0.12), mW, 0, cy - 0.4, -0.04);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.04, 0.8, 0.12), mW, s * 0.37, cy, -0.04);
  const chalk = canvasTex(128, 256, (c, w, h) => { c.fillStyle = '#1e2a22'; c.fillRect(0, 0, w, h); c.strokeStyle = '#5a3418'; c.lineWidth = 10; c.strokeRect(0, 0, w, h); c.fillStyle = 'rgba(240,240,230,.85)'; c.font = 'bold 22px Oswald, sans-serif'; c.textAlign = 'center'; c.fillText('DARTS', 64, 34); c.font = '18px Oswald, sans-serif'; c.fillText('501', 40, 70); c.fillText('501', 92, 70); c.fillRect(64, 52, 1.5, 180); const sc = [441, 381, 300, 260, 180, 121]; sc.forEach((v, i) => { c.fillText(String(v), 40, 96 + i * 24); c.fillText(String(v - 40 - i * 7), 92, 96 + i * 24); }); c.fillStyle = 'rgba(240,240,230,.08)'; for (let i = 0; i < 60; i++) c.fillRect(Math.random() * w, Math.random() * h, 12, 2); });
  for (const s of [-1, 1]) { const d = new THREE.Group(); d.position.set(s * 0.37, cy, 0.02); d.rotation.y = -s * 0.45; g.add(d); const p = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.8, 0.03), [mW, mW, mW, mW, s > 0 ? M(0xffffff, { map: chalk, r: 0.95 }) : mW, mW]); p.position.x = s * 0.185; d.add(p); }
  // the board: sisal face, black rim, the number ring
  add(new THREE.CylinderGeometry(0.26, 0.26, 0.035, 40), M(0x151515, { r: 0.8 }), 0, cy, -0.05, Math.PI / 2);
  add(new THREE.CircleGeometry(0.26, 64), M(0xffffff, { map: dartBoardTex(), r: 0.9 }), 0, cy, -0.031);
  // a lamp over it
  add(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6), M(0x222222, { m: 0.6 }), 0, cy + 0.55, 0.08, Math.PI / 2 - 0.5);
  add(new THREE.ConeGeometry(0.11, 0.12, 16, 1, true), M(0x1e3a28, { side: THREE.DoubleSide, m: 0.4 }), 0, cy + 0.55, 0.2, Math.PI);
  add(new THREE.SphereGeometry(0.04, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff2c8 }), 0, cy + 0.5, 0.2);
  // standing free: two legs and a foot (no wall behind it)
  if (!o.wall) { for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.07, cy + 0.4, 0.07), mW, s * 0.3, (cy + 0.4) / 2, -0.14); add(new THREE.BoxGeometry(0.8, 0.06, 0.5), mW, 0, 0.03, -0.14); }
  // the oche: a brass strip on the floor, 2.37 m out
  const oc = V(o.x, 0, o.z).addScaledVector(n, OCHE), lat = V(n.z, 0, -n.x);
  const och = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.012, 0.05), new THREE.MeshStandardMaterial({ color: 0xc8a050, roughness: 0.3, metalness: 0.9 })); och.position.set(oc.x, 0.006, oc.z); och.rotation.y = ry; scene.add(och);
  const P2 = V(o.x, 0, o.z).addScaledVector(n, -0.08); solid(P2.x - Math.abs(lat.x) * 0.42 - Math.abs(n.x) * 0.2, P2.x + Math.abs(lat.x) * 0.42 + Math.abs(n.x) * 0.2, P2.z - Math.abs(lat.z) * 0.42 - Math.abs(n.z) * 0.2, P2.z + Math.abs(lat.z) * 0.42 + Math.abs(n.z) * 0.2);
  return { kind: 'darts', x: o.x, z: o.z, nx: n.x, nz: n.z, cy, ox: o.x - n.x * 0.031, oz: o.z - n.z * 0.031 };
}
// ---- a dart: a steel point, a tungsten barrel, a shaft, two crossed flights (in the thrower's colour)
let dartGeo = null;
const FLIGHT = [0xd8301e, 0x2a6ad8, 0x2aa84a, 0xe8b020, 0x9a3ad8, 0xe86a20];
function dartMesh(col) {
  if (!dartGeo) dartGeo = { pt: new THREE.ConeGeometry(0.0035, 0.035, 6), br: new THREE.CylinderGeometry(0.0065, 0.0055, 0.05, 10), sh: new THREE.CylinderGeometry(0.003, 0.003, 0.04, 6), fl: new THREE.PlaneGeometry(0.035, 0.04),
    mPt: new THREE.MeshStandardMaterial({ color: 0xd8dce0, metalness: 1, roughness: 0.25 }), mBr: new THREE.MeshStandardMaterial({ color: 0x6a6e72, metalness: 1, roughness: 0.35 }), mSh: new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.5 }) };
  const G = dartGeo, d = new THREE.Group(), fm = new THREE.MeshStandardMaterial({ color: col, roughness: 0.6, side: THREE.DoubleSide });
  const a = (geo, m, z, rx = Math.PI / 2, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.z = z; o.rotation.x = rx; o.rotation.z = rz; d.add(o); return o; };
  a(G.pt, G.mPt, 0.0175, -Math.PI / 2); a(G.br, G.mBr, -0.025); a(G.sh, G.mSh, -0.07);
  for (const r of [0, Math.PI / 2]) { const f = new THREE.Mesh(G.fl, fm); f.position.z = -0.095; f.rotation.set(0, Math.PI / 2, r); d.add(f); }
  return d;   // +z: the point
}
function dartColor(id) { return FLIGHT[((id | 0) % FLIGHT.length + FLIGHT.length) % FLIGHT.length]; }
function throwDart() {
  if (!DT.charging) return; DT.charging = false;
  const S = L.T.darts; if (!S || AIM.on !== S) return;
  const c = DT.c, err = () => (Math.random() * 2 - 1);
  let u = AIM.u + AIM.su + err() * 0.008, v = AIM.v + AIM.sv + err() * 0.008 + (c - 0.7) * 0.42;
  if (!AIM.ok) { u = AIM.u; v = -9; }
  const short = c < 0.2 || !AIM.ok;
  const d = [MAPS.indexOf(L.mapId), Math.round(u * 1000) / 1000, Math.round(v * 1000) / 1000, NET.localId * 1000 + (++DT.seq % 1000), short ? 1 : 0, NET.localId | 0];
  DT.flick = 0.35; addDart(d, true);
  if (NET.connected()) { const m = { t: 'state', d: { ts: Math.round(now()), lbd: d } }; NET.send(m); setTimeout(() => { if (L.on) NET.send(m); }, 90); }
  if (X.SND && X.SND.swing) try { X.SND.swing(0.08, L.me.s.pos.clone()); } catch { }
}
function dartIn(d) { if (!Array.isArray(d) || d.length < 6 || MAPS[d[0]] !== L.mapId) return; addDart(d, false); }
const hv = V();
function handPos(s, out) { const b = s.B && (s.B.RightHand || s.B.RightArm); if (b) { s.pivot.updateMatrixWorld(true); b.getWorldPosition(out); } else out.set(s.pos.x, 1.6, s.pos.z); return out; }
function addDart(d, mine) {
  if (DT.seen.has(d[3])) return; DT.seen.add(d[3]); if (DT.seen.size > 200) DT.seen = new Set([...DT.seen].slice(-100));
  const S = L.T.darts; if (!S) return;
  const who = mine ? L.me : L.pl.get(d[5]); if (!mine && who) who.flick = 0.35;
  const m = dartMesh(dartColor(d[5])); L.T.scene.add(m);
  const n = V(S.nx, 0, S.nz), lat = latOf(S), to = V(S.ox, S.cy, S.oz).addScaledVector(lat, d[1]).add(V(0, d[2], 0));
  const from = who ? handPos(who.s, V()) : V(S.x + S.nx * OCHE, 1.7, S.z + S.nz * OCHE);
  if (d[4] || Math.hypot(d[1], d[2]) > 0.3) to.copy(V(S.x, 0, S.z).addScaledVector(n, 0.25 + Math.random() * 0.3).addScaledVector(lat, d[1] * 0.6)).setY(0.01);   // short / way off: on the floor under it
  DT.darts.push({ m, from, to, t: 0, T: Math.max(0.18, from.distanceTo(to) / 11), mine, d, stuck: false, life: 0, n });
  while (DT.darts.length > 12) { const o = DT.darts.shift(); o.m.removeFromParent(); }
}
function dartsTick(dt) {
  for (const o of [...DT.darts]) {
    if (!o.stuck) {
      o.t += dt; const k = Math.min(1, o.t / o.T);
      const p = V().lerpVectors(o.from, o.to, k); p.y += Math.sin(k * Math.PI) * 0.12 * o.T * 4;
      const q = V().lerpVectors(o.from, o.to, Math.min(1, k + 0.05)); q.y += Math.sin(Math.min(1, k + 0.05) * Math.PI) * 0.12 * o.T * 4;
      o.m.position.copy(p); if (q.distanceToSquared(p) > 1e-8) o.m.lookAt(q);
      if (k >= 1) {
        o.stuck = true; o.m.position.copy(o.to);
        if (o.d[4] || Math.hypot(o.d[1], o.d[2]) > 0.3) { o.m.rotation.set(Math.PI / 2 - 0.2, Math.random() * 6, 0); o.m.position.y = 0.012; }
        else { const t = o.to.clone().sub(o.n); o.m.lookAt(t); o.m.rotateX((Math.random() - 0.5) * 0.25); o.m.rotateY((Math.random() - 0.5) * 0.25); o.m.position.addScaledVector(o.n, 0.03); }
        try { X.SND.paperHit(o.to.clone()); } catch { }
        if (o.mine) scoreDart(o);
      }
    } else { o.life += dt; if (o.life > (o.mine ? 6 : 5)) { o.m.removeFromParent(); DT.darts.splice(DT.darts.indexOf(o), 1); } }
  }
}
function scoreDart(o) {
  const sc = o.d[4] ? { n: 0, t: 'MISS' } : dartScore(o.d[1], o.d[2]), S = L.T.darts;
  DT.round.push(sc.n); DT.total += sc.n;
  const sum = DT.round.reduce((a, b) => a + b, 0);
  if (DT.round.length >= 3) {
    DT.best = Math.max(DT.best, sum); const big = sum === 180 ? 'ONE HUNDRED AND EIGHTY!' : sum >= 100 ? `TON ${sum - 100 ? '+' + (sum - 100) : ''}!` : `${sum}`;
    popAt(`${sc.t} · ROUND ${big}`, V(S.x, S.cy + 0.45, S.z)); if (sum >= 60) try { X.SND.bell(); } catch { }
    DT.round = [];
  } else popAt(sc.t, V(S.x, S.cy + 0.45, S.z));
}
// ---- the bottle range
const BOT_N = 6, BOT_GAP = 0.36, TABLE_Y = 0.92;
let botGeo = null;
function bottleGeo() {
  if (botGeo) return botGeo;
  const p = [[0, 0], [0.034, 0], [0.037, 0.01], [0.037, 0.17], [0.03, 0.2], [0.014, 0.235], [0.013, 0.29], [0.016, 0.295], [0.016, 0.305], [0, 0.305]].map(([r, y]) => new THREE.Vector2(r, y));
  return (botGeo = new THREE.LatheGeometry(p, 16));
}
const GLASS = [0x2a7a3a, 0x7a4a1e, 0x9ac8b0, 0x2a5a2a, 0x8a5a24, 0x3a8a6a];
function rangeAt(K, o) {
  const { scene, solid } = K, n = V(o.nx, 0, o.nz).normalize(), ry = Math.atan2(n.x, n.z), lat = V(n.z, 0, -n.x);
  const g = new THREE.Group(); g.position.set(o.x, 0, o.z); g.rotation.y = ry; scene.add(g);
  const M = (col, x = {}) => new THREE.MeshStandardMaterial({ color: col, roughness: x.r ?? 0.7, metalness: x.m ?? 0.05, map: x.map || null, transparent: !!x.t, opacity: x.op ?? 1, side: x.side || THREE.FrontSide });
  const add = (geo, mat, x, y, z, rx = 0, ryy = 0, rz = 0, par = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ryy, rz); par.add(m); return m; };
  const plank = canvasTex(128, 32, (c, w, h) => { c.fillStyle = '#8a6a44'; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 2) { c.fillStyle = `rgba(60,40,20,${0.1 + Math.random() * 0.25})`; c.fillRect(0, y, w, 1); } c.fillStyle = '#3a2a1a'; c.fillRect(8, 14, 3, 3); c.fillRect(w - 11, 14, 3, 3); });
  // two barrels (staves, two steel hoops), a plank across them
  const stave = canvasTex(64, 64, (c, w, h) => { c.fillStyle = '#6a4626'; c.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 8) { c.fillStyle = 'rgba(30,18,8,.6)'; c.fillRect(x, 0, 1.5, h); } });
  const barrelG = new THREE.LatheGeometry([[0, 0], [0.26, 0], [0.29, 0.2], [0.3, 0.43], [0.29, 0.66], [0.26, 0.86], [0, 0.86]].map(([r, y]) => new THREE.Vector2(r, y)), 18);
  for (const s of [-1, 1]) { add(barrelG, M(0xffffff, { map: stave }), s * 0.85, 0, 0); for (const y of [0.15, 0.71]) add(new THREE.TorusGeometry(0.296, 0.012, 4, 24), M(0x3a3c3e, { m: 0.7, r: 0.5 }), s * 0.85, y, 0, Math.PI / 2); }
  add(new THREE.BoxGeometry(2.5, 0.06, 0.34), M(0xffffff, { map: plank }), 0, TABLE_Y - 0.03, 0);
  // the backboard: rough planks, scarred, a hand-painted sign
  const back = canvasTex(256, 160, (c, w, h) => { c.fillStyle = '#6a5034'; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 20) { c.fillStyle = `rgba(30,20,10,.5)`; c.fillRect(0, y, w, 2); for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(${90 + Math.random() * 40},${60 + Math.random() * 30},30,.3)`; c.fillRect(Math.random() * w, y + 2 + Math.random() * 16, 10 + Math.random() * 20, 1); } } c.fillStyle = 'rgba(20,14,8,.85)'; for (let i = 0; i < 26; i++) { c.beginPath(); c.arc(Math.random() * w, 20 + Math.random() * (h - 30), 1.5 + Math.random() * 1.5, 0, 7); c.fill(); } c.fillStyle = '#e8d8a8'; c.font = 'bold 22px Oswald, sans-serif'; c.textAlign = 'center'; c.fillText('BOTTLE RANGE', w / 2, 26); c.fillStyle = '#c4231c'; c.fillText('★', 30, 26); c.fillText('★', w - 30, 26); });
  add(new THREE.BoxGeometry(2.7, 1.5, 0.06), [M(0x5a4028), M(0x5a4028), M(0x5a4028), M(0x5a4028), M(0xffffff, { map: back, r: 0.95 }), M(0x5a4028)], 0, 0.95, -0.42);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.09, 1.75, 0.09), M(0x4a3420), s * 1.3, 0.875, -0.48);
  // the bottles
  const bottles = [];
  for (let i = 0; i < BOT_N; i++) {
    const u = (i - (BOT_N - 1) / 2) * BOT_GAP, mat = new THREE.MeshStandardMaterial({ color: GLASS[i], roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.78 });
    const b = new THREE.Group(); b.position.set(u, TABLE_Y, 0); g.add(b);
    add(bottleGeo(), mat, 0, 0, 0, 0, 0, 0, b);
    const lab = add(new THREE.CylinderGeometry(0.0375, 0.0375, 0.07, 16, 1, true), M([0xe8dcb8, 0xd8b84a, 0xf0f0ea, 0xc8a070, 0xe8e0c8, 0xb8d0a0][i], { r: 0.9 }), 0, 0.1, 0, 0, 0, 0, b); void lab;
    add(new THREE.CylinderGeometry(0.017, 0.017, 0.012, 10), M(0xc0a040, { m: 0.8, r: 0.3 }), 0, 0.31, 0, 0, 0, 0, b);
    bottles.push({ g: b, mat, u, broken: false });
  }
  // the rest: a little bench with a sandbag and the air rifle on it, 4 m back
  const rest = new THREE.Group(); const rp = V(o.x, 0, o.z).addScaledVector(n, 4.0); rest.position.set(rp.x, 0, rp.z); rest.rotation.y = ry; scene.add(rest);
  for (const [x, z] of [[-0.28, -0.18], [0.28, -0.18], [-0.28, 0.18], [0.28, 0.18]]) add(new THREE.BoxGeometry(0.05, 0.92, 0.05), M(0x4a3420), x, 0.46, z, 0, 0, 0, rest);
  add(new THREE.BoxGeometry(0.66, 0.05, 0.46), M(0xffffff, { map: plank }), 0, 0.92, 0, 0, 0, 0, rest);
  const bag = add(new THREE.SphereGeometry(0.2, 12, 8), M(0x8a7a52, { r: 1 }), 0, 0.99, -0.08, 0, 0, 0, rest); bag.scale.set(1.1, 0.35, 0.6);
  const rifle = new THREE.Group(); rifle.position.set(0, 1.05, -0.05); rest.add(rifle);
  const stock = canvasTex(64, 16, (c, w, h) => { c.fillStyle = '#7a4a24'; c.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 3) { c.fillStyle = `rgba(40,20,8,${Math.random() * 0.35})`; c.fillRect(x, 0, 1, h); } });
  const mWood = M(0xffffff, { map: stock, r: 0.45 }), mSteel = M(0x2a2c30, { m: 0.8, r: 0.35 });
  add(new THREE.BoxGeometry(0.05, 0.09, 0.42), mWood, 0, -0.02, 0.18, 0, 0, 0, rifle);   // the stock (back toward you)
  add(new THREE.BoxGeometry(0.045, 0.05, 0.3), mWood, 0, 0, -0.12, 0, 0, 0, rifle);
  add(new THREE.CylinderGeometry(0.011, 0.011, 0.62, 10), mSteel, 0, 0.03, -0.3, Math.PI / 2, 0, 0, rifle);
  add(new THREE.CylinderGeometry(0.018, 0.018, 0.2, 12), mSteel, 0, 0.08, -0.02, Math.PI / 2, 0, 0, rifle);   // the scope
  for (const z of [-0.12, 0.08]) add(new THREE.CylinderGeometry(0.024, 0.024, 0.03, 12), mSteel, 0, 0.08, z, Math.PI / 2, 0, 0, rifle);
  add(new THREE.TorusGeometry(0.03, 0.005, 4, 10, Math.PI), mSteel, 0, -0.05, 0.04, 0, Math.PI / 2, 0, rifle);
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); flash.scale.set(0.12, 0.12, 1); flash.position.set(0, 0.03, -0.63); rifle.add(flash);
  // the colliders: the table + backboard, the rest
  const tc = V(o.x, 0, o.z).addScaledVector(n, -0.15), hw = 1.38, hd = 0.4;
  solid(tc.x - Math.abs(lat.x) * hw - Math.abs(n.x) * hd, tc.x + Math.abs(lat.x) * hw + Math.abs(n.x) * hd, tc.z - Math.abs(lat.z) * hw - Math.abs(n.z) * hd, tc.z + Math.abs(lat.z) * hw + Math.abs(n.z) * hd);
  solid(rp.x - Math.abs(lat.x) * 0.34 - Math.abs(n.x) * 0.24, rp.x + Math.abs(lat.x) * 0.34 + Math.abs(n.x) * 0.24, rp.z - Math.abs(lat.z) * 0.34 - Math.abs(n.z) * 0.24, rp.z + Math.abs(lat.z) * 0.34 + Math.abs(n.z) * 0.24);
  return { kind: 'range', x: o.x, z: o.z, nx: n.x, nz: n.z, cy: TABLE_Y + 0.15, ox: o.x, oz: o.z, bottles, rifle, flash, rest, g, ry };
}
let flashT = null;
const flashTex = () => flashT || (flashT = canvasTex(64, 64, (c) => { const gr = c.createRadialGradient(32, 32, 1, 32, 32, 30); gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(0.3, 'rgba(255,200,90,.8)'); gr.addColorStop(1, 'rgba(255,140,40,0)'); c.fillStyle = gr; c.fillRect(0, 0, 64, 64); }));
function fireRifle() {
  const S = L.T.range; if (!S || AIM.on !== S || BR.cd > 0) return;
  BR.cd = 0.55; BR.shots++;
  const u = AIM.u + AIM.su + (Math.random() * 2 - 1) * 0.005, v = AIM.v + AIM.sv + (Math.random() * 2 - 1) * 0.005;
  let hit = -1; if (AIM.ok) S.bottles.forEach((b, i) => { if (!b.broken && hit < 0 && Math.abs(u - b.u) < 0.04 && v > -0.16 && v < 0.16) hit = i; });
  if (hit >= 0) BR.hits++;
  const r = [MAPS.indexOf(L.mapId), hit, Math.round(u * 1000) / 1000, Math.round(v * 1000) / 1000, NET.localId * 1000 + (++BR.seq % 1000)];
  shotIn(r, true);
  if (NET.connected()) { const m = { t: 'state', d: { ts: Math.round(now()), lbr: r } }; NET.send(m); setTimeout(() => { if (L.on) NET.send(m); }, 90); }
}
function shotIn(r, mine) {
  if (!Array.isArray(r) || r.length < 5 || MAPS[r[0]] !== L.mapId) return;
  if (BR.seen.has(r[4])) return; BR.seen.add(r[4]); if (BR.seen.size > 200) BR.seen = new Set([...BR.seen].slice(-100));
  const S = L.T.range; if (!S) return;
  const lat = latOf(S), at = V(S.ox, S.cy, S.oz).addScaledVector(lat, r[2]).add(V(0, r[3], 0));
  if (!mine) aimRifle(S, at);
  S.flash.material.opacity = 1; BR.flash = 0.07; BR.recoil = 1;
  try { X.SND.popClack(S.rest.position.clone().setY(1.05), true); } catch { }
  setTimeout(() => { try { if (L.on) X.SND.mech('bolt', S.rest.position.clone().setY(1.05)); } catch { } }, 220);
  const b = S.bottles[r[1]];
  if (b && !b.broken) { b.broken = true; b.g.visible = false; shatter(S, b); if (mine) popAt(BR.hits % 6 === 0 ? 'CLEAN SWEEP!' : 'SMASH!', V(S.x, S.cy + 0.6, S.z)); }
  else { const n = V(S.nx, 0, S.nz), p = V(S.ox, 0, S.oz).addScaledVector(n, -0.385).addScaledVector(lat, r[2]).setY(S.cy + r[3]); if (Math.abs(r[2]) < 1.3 && p.y > 0.25 && p.y < 1.65) hole(S, p); }
}
let holeMat = null;
function hole(S, p) {
  if (!holeMat) holeMat = new THREE.MeshBasicMaterial({ map: canvasTex(32, 32, (c) => { const gr = c.createRadialGradient(16, 16, 1, 16, 16, 15); gr.addColorStop(0, 'rgba(10,6,2,1)'); gr.addColorStop(0.35, 'rgba(30,18,8,.9)'); gr.addColorStop(1, 'rgba(60,40,20,0)'); c.fillStyle = gr; c.fillRect(0, 0, 32, 32); }), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.035, 0.035), holeMat); m.position.copy(p); m.rotation.y = S.ry; L.T.scene.add(m); BR.holes.push(m);
  while (BR.holes.length > 24) BR.holes.shift().removeFromParent();
  try { X.SND.paperHit(p.clone()); } catch { }
}
const shardGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.03, 0.005, 0, 0.012, 0.04, 0.004], 3));
function shatter(S, b) {
  const p = new THREE.Vector3(); b.g.getWorldPosition(p);
  try { X.SND.glass(p.clone().setY(p.y + 0.15), 0.6); } catch { }
  const n = V(S.nx, 0, S.nz), N = X.touch ? 9 : 14;
  for (let i = 0; i < N; i++) {
    const m = new THREE.Mesh(shardGeo, new THREE.MeshStandardMaterial({ color: b.mat.color, roughness: 0.1, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    m.position.set(p.x, p.y + 0.05 + Math.random() * 0.22, p.z); L.T.scene.add(m);
    BR.shards.push({ m, v: V((Math.random() - 0.5) * 2.4, 1 + Math.random() * 2.2, (Math.random() - 0.5) * 2.4).addScaledVector(n, -1.2 - Math.random()), w: V(Math.random() * 20, Math.random() * 20, Math.random() * 20), t: 0 });
  }
}
function aimRifle(S, at) { const r = S.rifle, w = V(); S.rest.updateMatrixWorld(true); r.getWorldPosition(w); const yaw = Math.atan2(at.x - w.x, at.z - w.z) - S.ry, pit = Math.atan2(at.y - w.y, Math.hypot(at.x - w.x, at.z - w.z)); r.rotation.set(pit, wrapPi(yaw + Math.PI), 0, 'YXZ'); }
function rangeTick(dt) {
  const S = L.T && L.T.range; if (!S) return;
  BR.cd -= dt;
  if (BR.flash > 0) { BR.flash -= dt; if (BR.flash <= 0) S.flash.material.opacity = 0; }
  if (BR.recoil > 0) { BR.recoil = Math.max(0, BR.recoil - dt * 6); S.rifle.position.z = -0.05 + BR.recoil * 0.04; }
  for (const o of [...BR.shards]) {
    o.t += dt; o.v.y -= 9.8 * dt; o.m.position.addScaledVector(o.v, dt);
    if (o.m.position.y < 0.01) { o.m.position.y = 0.01; o.v.set(o.v.x * 0.3, 0, o.v.z * 0.3); o.w.multiplyScalar(0.2); }
    else if (o.v.y < 0 && o.m.position.y < TABLE_Y + 0.01 && o.m.position.y > TABLE_Y - 0.05 && Math.abs(o.m.position.x - S.x) + Math.abs(o.m.position.z - S.z) < 1.3) { o.v.y = Math.abs(o.v.y) * 0.2; }
    o.m.rotation.x += o.w.x * dt; o.m.rotation.y += o.w.y * dt; o.m.rotation.z += o.w.z * dt;
    if (o.t > 3) { o.m.material.opacity = Math.max(0, 0.85 * (4 - o.t)); if (o.t > 4) { o.m.removeFromParent(); o.m.material.dispose(); BR.shards.splice(BR.shards.indexOf(o), 1); } }
  }
  // all six down: they're set up again
  if (S.bottles.every(b => b.broken)) { BR.resetT += dt; if (BR.resetT > 2.5) { BR.resetT = 0; for (const b of S.bottles) { b.broken = false; b.g.visible = true; b.g.scale.setScalar(0.01); } } } else BR.resetT = 0;
  for (const b of S.bottles) if (b.g.scale.x < 1) b.g.scale.setScalar(Math.min(1, b.g.scale.x + dt * 3));
}
// ---- aiming (both): over the shoulder, the crosshair where you point (plus a little sway), the station's meter
const aimRay = new THREE.Raycaster();
function aimTick(dt) {
  const S = stationNow(), hud = L.hud;
  if (S !== AIM.on) {
    if (AIM.on && !S) { DT.charging = false; if (L.emote === 6) L.emote = 0; }
    AIM.on = S;
    if (S) {   // face it: the camera turns to the board / the bottles
      faceAim(S, 0, 0);
      if (L.emote === 2 && L.me.s.act === DANCE) L.me.s.stopAct(0.3);
      L.emote = S.kind === 'darts' ? 6 : 0; L.emT = 0.3;
    }
  }
  if (S && S.kind === 'darts' && L.emote !== 6 && !DT.charging && L.emote === 0) { L.emote = 6; L.emT = 0.3; }
  AIM.swT += dt; const t = AIM.swT, still = DT.charging ? 0.6 : 1;
  AIM.su = (Math.sin(t * 1.3) * 0.009 + Math.sin(t * 3.7 + 1) * 0.004) * still; AIM.sv = (Math.cos(t * 1.1) * 0.008 + Math.sin(t * 2.9) * 0.004) * still;
  DT.flick = Math.max(0, DT.flick - dt);
  const xh = hud && hud.querySelector('.lbX');
  { const fov = S ? (S.kind === 'range' ? 34 : 44) : 58; if (Math.abs(L.cam.fov - fov) > 0.05) { L.cam.fov += (fov - L.cam.fov) * Math.min(1, dt * 8); L.cam.updateProjectionMatrix(); } }   // aiming: a touch of zoom (a scope on the rifle)
  if (!S) { if (xh) xh.style.display = 'none'; return; }
  // where the middle of the screen points, on the board's / the bottles' plane
  L.cam.updateMatrixWorld(); aimRay.setFromCamera({ x: 0, y: 0 }, L.cam);
  const n = V(S.nx, 0, S.nz), O = V(S.ox, S.cy, S.oz), dn = aimRay.ray.direction.dot(n);
  AIM.ok = false;
  if (dn < -1e-3) { const k = O.clone().sub(aimRay.ray.origin).dot(n) / dn; if (k > 0) { const hp = aimRay.ray.origin.clone().addScaledVector(aimRay.ray.direction, k); AIM.u = hp.clone().sub(O).dot(latOf(S)); AIM.v = hp.y - O.y; AIM.ok = Math.abs(AIM.u) < 1.6 && Math.abs(AIM.v) < 1.2; } }
  if (S.kind === 'range' && AIM.ok) aimRifle(S, O.clone().addScaledVector(latOf(S), AIM.u + AIM.su).add(V(0, AIM.v + AIM.sv, 0)));
  if (xh) {
    xh.style.display = 'block';
    const p = O.clone().addScaledVector(latOf(S), AIM.u + AIM.su).add(V(0, AIM.v + AIM.sv, 0)).project(L.cam);
    xh.style.transform = `translate(${((p.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px, ${((-p.y * 0.5 + 0.5) * innerHeight).toFixed(1)}px) translate(-50%, -50%)`;
    xh.classList.toggle('red', S.kind === 'range');
  }
}
// turn the over-the-shoulder camera so the middle of the screen is on (u, v) of the station's plane
function aimCam(cy, cp, out) { const s = L.me.s, sc = s.root ? s.root.scale.y || 1 : 1; return out.set(s.pos.x, 1.62 * sc, s.pos.z).addScaledVector(V(-Math.cos(cy), 0, Math.sin(cy)), 0.4).addScaledVector(V(Math.sin(cy) * Math.cos(cp), Math.sin(cp), Math.cos(cy) * Math.cos(cp)), -0.7); }
function faceAim(S, u, v) {
  const lat = latOf(S), t = V(S.ox, S.cy + v, S.oz).addScaledVector(lat, u), c = V();
  for (let i = 0; i < 4; i++) { aimCam(L.cy, L.cp, c); L.cy = Math.atan2(t.x - c.x, t.z - c.z); L.cp = Math.atan2(t.y - c.y, Math.hypot(t.x - c.x, t.z - c.z)); }
}
function popAt(text, p) {
  const e = L.hud && L.hud.querySelector('.lbPop'); if (!e) return;
  const q = p.clone().project(L.cam); if (q.z > 1) return;
  e.textContent = text; e.style.left = ((q.x * 0.5 + 0.5) * innerWidth).toFixed(0) + 'px'; e.style.top = ((-q.y * 0.5 + 0.5) * innerHeight).toFixed(0) + 'px'; e.style.transform = 'translate(-50%, -100%)';
  e.classList.remove('go'); void e.offsetWidth; e.classList.add('go');
}
function clearGames() {
  for (const o of DT.darts) o.m.removeFromParent(); DT.darts = []; DT.charging = false;
  for (const o of BR.shards) o.m.removeFromParent(); BR.shards = [];
  for (const h of BR.holes) h.removeFromParent(); BR.holes = [];
  AIM.on = null;
}
Object.assign(_test, { DT, BR, AIM, stationNow, standAt, throwDart, fireRifle, dartScore, faceAim });
