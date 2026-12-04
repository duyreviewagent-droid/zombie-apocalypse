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
import * as MODES from './mpmodes.js';   // [content] the online game modes (it runs itself once started here)

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const MAPS = ['maple', 'desert', 'prison', 'jungle', 'stadium'];
const R_BODY = 0.34;          // a body's radius against the walls
let X = null, NET = null, CHAT = null, VOICE = null;
const L = { on: false, mapId: '', T: null, cam: null, me: null, pl: new Map(), keys: new Set(), cy: 0, cp: -0.22, cd: 4.6, sendT: 0, syncT: 0,
  emote: 0, emT: 0, jumpReq: false, stick: null, look: null, drag: null, hud: null, tags: null, t: 0 };
const THEMES = new Map();     // map id -> built theme (kept: switching back is instant)
const chars = () => (X.characters ? X.characters() : []);

export function init(ctx) { X = ctx.X; NET = ctx.NET; CHAT = ctx.CHAT; VOICE = ctx.VOICE; NET.on('state', m => { if (L.on && m.d && m.d.lb) remoteIn(m.from, m.d.lb); if (L.on && m.d && m.d.lbb) ballIn(m.d.lbb); });   /* [content] + the hoop's balls */
  try { MODES.init({ X, CHAT }); } catch (e) { console.error(e); } }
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
  clearBalls(); BB.charging = false;   /* [content] */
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
    hoopTick(dt);   /* [content] */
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
  R.setRenderTarget(null); R.render(L.T.scene, L.cam);
  R.toneMappingExposure = e0;
}

// ---------------------------------------------------------------- the place
function setTheme(id, first) {
  if (!MAPS.includes(id)) id = 'maple';
  let T = THEMES.get(id);
  if (!T) { T = BUILD[id](); THEMES.set(id, T); }
  clearBalls(); BB.charging = false;   /* [content] the hoop's balls stay in the last place */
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
      P.tag = document.createElement('div'); P.tag.className = 'lbtag'; P.tag.innerHTML = `<b>${VOICE.speakerIcon || ''}<span></span></b><small></small>`; L.tags.appendChild(P.tag);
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
  const M = L.me, s = M.s, d = BB.charging ? null : inputDir();   /* [content] lining up a shot: you stand still */
  if (d && L.emote === 2) { L.emote = 0; if (s.act === DANCE) s.stopAct(0.3); }
  const walk = L.keys.has('ShiftLeft') || L.keys.has('ShiftRight');
  const vr = s.vr || 4, vw = s.vw || 1.5, sp = d ? (walk ? vw : lerp(vw, vr * 0.82, d.m)) : 0;
  const cmd = { move: d ? d.a : null, speed: sp, accel: 1, aimYaw: d ? d.a : BB.charging && L.T.hoop ? Math.atan2(L.T.hoop.x - s.pos.x, L.T.hoop.z - s.pos.z) : s.yaw, aimPitch: 0, combat: 0, jump: L.jumpReq && L.emote !== 2 && !BB.charging };
  L.jumpReq = false;
  s.update(dt, cmd);
  collide(s.pos);
  emoteArms(s, L.emote, L.emT); if (L.emote === 1 || L.emote === 3 || L.emote === 4) { if (!(L.emote === 4 && BB.charging)) L.emT += dt; if (L.emT > emDur(L.emote)) L.emote = 0; }   /* [content] 4: a shot */
  M.sh.position.set(s.pos.x, 0.02, s.pos.z);
}
// the wave / the cheer: the real arm, reached up and waved (the soldier's own IK, as act/more.js does it)
const eA = V(), eF = V(), eS = V(), eP = V(), fw = V(), lf = V();
const emDur = em => em === 4 ? 0.9 : 2.1;   /* [content] */
function emoteArms(s, em, t) {
  if (em !== 1 && em !== 3 && em !== 4) return;
  const w = clamp(t / 0.25, 0, 1) * clamp((emDur(em) - t) / 0.4, 0, 1); if (w < 0.01) return;
  s.pivot.updateMatrixWorld(true);
  fw.set(Math.sin(s.yaw), 0, Math.cos(s.yaw)); lf.set(Math.cos(s.yaw), 0, -Math.sin(s.yaw));
  const arms = em === 1 ? [1] : [1, -1];
  const rel = em === 4 ? clamp((t - 0.3) / 0.25, 0, 1) : 0;   /* [content] the shot: ball held over the head, then the flick up and forward */
  for (const sd of arms) {
    const sh = s.B[sd > 0 ? 'RightArm' : 'LeftArm']; if (!sh || !s.reach) continue;
    sh.getWorldPosition(eA);
    if (em === 1) eP.copy(eA).addScaledVector(UP, 0.44).addScaledVector(lf, -0.2 + Math.sin(t * 11) * 0.09).addScaledVector(fw, 0.1);
    else if (em === 4) eP.copy(eA).addScaledVector(UP, 0.36 + rel * 0.16).addScaledVector(lf, -sd * 0.11).addScaledVector(fw, 0.16 + rel * 0.26);
    else eP.copy(eA).addScaledVector(UP, 0.48 + Math.abs(Math.sin(t * 7)) * 0.1).addScaledVector(lf, -sd * 0.14).addScaledVector(fw, 0.06);
    eF.subVectors(eP, eA); eF.y *= 0.4; eF.normalize(); eS.crossVectors(eF, UP).normalize().multiplyScalar(sd);
    s.reach(sd, { p: eP, f: eF, s: eS, curl: em === 1 ? 0.05 : em === 4 ? 0.35 : 1, blend: true }, w);
  }
}

// ---------------------------------------------------------------- the others
const now = () => performance.now();
function remoteIn(from, a) {
  const P = L.pl.get(from); if (!P) return;
  const [map, x, z, yaw, vx, vz, j, em, bm, bs] = a;
  P.bb = bs ? [bm | 0, bs | 0] : null;   /* [content] their hoops score */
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
  P.em = em; if (st.em === 5) P.emT = 0.3;
  s.vel.set(st.vx, 0, st.vz); s.pos.x = nx - st.vx * dt; s.pos.z = nz - st.vz * dt;
  s.update(dt, { move: sp > 0.12 ? Math.atan2(st.vx, st.vz) : null, speed: sp, accel: 60, aimYaw: yaw, aimPitch: 0, combat: 0, jump: !!st.j && s.jump.st === 'ground' });
  s.pos.x = nx; s.pos.z = nz; s.yaw = yaw; s.pivot.rotation.y = yaw;
  if (P.em === 1 || P.em === 3 || P.em === 4) { P.emT += dt; emoteArms(s, P.em, P.emT); }
  P.sh.position.set(s.pos.x, 0.02, s.pos.z);
}
function sendMe() {
  if (!NET.connected()) return;
  const t = now(); if (t - L.sendT < 80) return; L.sendT = t;
  const s = L.me.s, r2 = x => Math.round(x * 100) / 100;
  NET.send({ t: 'state', d: { ts: Math.round(t), lb: [MAPS.indexOf(L.mapId), r2(s.pos.x), r2(s.pos.z), r2(s.yaw), r2(s.vel.x), r2(s.vel.z), s.jump.st === 'prep' || s.jump.st === 'air' ? 1 : 0, BB.charging ? 5 : L.emote, BB.made, BB.shots] } });   /* [content] + the hoops score */
}

// ---------------------------------------------------------------- the camera (orbit behind you; drag to look)
const camT = V(), camP = V();
function camera(dt) {
  const s = L.me.s;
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
export function project(id) { const P = L.pl.get(id); if (!P || !P.has) return null; prV.set(P.s.pos.x, 2.3, P.s.pos.z).project(L.cam); if (prV.z > 1) return null; return { x: (prV.x * 0.5 + 0.5) * innerWidth, y: (-prV.y * 0.5 + 0.5) * innerHeight }; }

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
    const k = `${P.name}|${P.host}|${P.ready}|${P.charName}|${P.bb ? P.bb.join('/') : ''}`;   /* [content] + hoops */
    if (P.tagK !== k) { P.tagK = k; e.querySelector('span').textContent = P.name || 'Survivor'; e.querySelector('small').textContent = (P.host ? 'HOST · ' : '') + (P.charName ? P.charName.split(' ')[0] : 'choosing…') + (P.ready ? ' · ✓ READY' : '') + (P.bb ? ` · 🏀 ${P.bb[0]}/${P.bb[1]}` : ''); e.classList.toggle('rdy', !!P.ready); }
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
  if (e.code === 'KeyG') shootStart();   /* [content] the hoop */
}
function onKeyUp(e) { L.keys.delete(e.code); if (e.code === 'KeyG') shootEnd(); }
function onBlur() { L.keys.clear(); L.stick = null; }

// ---------------------------------------------------------------- HUD (+ the touch stick and look drag)
function hud(on) {
  if (!on) { if (L.hud) { L.hud.remove(); L.hud = null; } if (L.tags) { L.tags.remove(); L.tags = null; } document.body.classList.remove('mplobby'); return; }
  css();
  document.body.classList.add('mplobby');
  const touch = !!X.touch, h = L.hud = document.createElement('div'); h.id = 'lbHud'; if (touch) h.classList.add('touch');
  h.innerHTML = `<div class="lbTop"><div class="lbWhere"><small>LOBBY</small><b class="lbT"></b><span class="lbS"></span><em class="lbRoom"></em><i class="lbMode"></i></div>
    <button class="lbBtn lbRoomBtn" data-l="room">ROOM MENU${touch ? '' : ' <i>Tab</i>'}</button></div>
    <div class="lbMid"><button class="lbBtn lbReady" data-l="ready"></button><button class="lbBtn lbStart go" data-l="start">START</button><div class="lbMsg"></div></div>
    <div class="lbEm">${touch ? '<button class="lbBtn lbShoot" data-l="shoot">🏀 SHOOT</button>' : ''}<button class="lbBtn" data-l="wave">👋 WAVE${touch ? '' : ' <i>E</i>'}</button><button class="lbBtn" data-l="dance">💃 DANCE${touch ? '' : ' <i>F</i>'}</button><button class="lbBtn" data-l="cheer">🙌 CHEER${touch ? '' : ' <i>C</i>'}</button>${touch ? '<button class="lbBtn" data-l="chat">💬 CHAT</button><button class="lbBtn lbJump" data-l="jump">JUMP</button>' : ''}</div>
    ${touch ? '<div class="lbStick"><i></i></div>' : '<div class="lbHint">WASD move · Space jump · Shift walk · drag to look · Enter chat · hold B to talk</div>'}
    <div class="lbMeter"><span></span><div class="lbMbar"><i></i><b></b></div><small></small>${touch ? '' : '<button class="lbBtn lbShoot" data-l="shoot">🏀 SHOOT <i>hold G</i></button>'}</div><div class="lbPop"></div>`;   /* [content] the hoop: the shot meter, the "SWISH!" */
  document.body.appendChild(h);
  { const sb = h.querySelector('.lbShoot'), up2 = e => { e.preventDefault(); e.stopPropagation(); shootEnd(); };   /* [content] hold SHOOT, let go in the green */
    sb.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { sb.setPointerCapture(e.pointerId); } catch { } shootStart(); });
    sb.addEventListener('pointerup', up2); sb.addEventListener('pointercancel', up2); sb.addEventListener('lostpointercapture', () => shootEnd()); }
  L.tags = document.createElement('div'); L.tags.id = 'lbTags'; document.body.appendChild(L.tags);
  h.addEventListener('click', e => {
    const b = e.target.closest('[data-l]'); if (!b) return; e.stopPropagation();
    const a = b.dataset.l;
    if (a === 'room') NET.showPanel(true);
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
    else if (L.drag && e.pointerId === L.drag.id) { const k = touch ? 0.006 : 0.005; L.cy -= (e.clientX - L.drag.x) * k; L.cp = clamp(L.cp - (e.clientY - L.drag.y) * k, -0.95, 0.35); L.drag.x = e.clientX; L.drag.y = e.clientY; }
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
  h.querySelector('.lbRoom').textContent = `Room ${NET.roomCode()} · ${n} here · ${rdy}/${n} ready`;
  { const mi = MODES.info(MODES.modeNow()), me = h.querySelector('.lbMode'), t = `MODE: ${mi.name} — ${mi.line}`; if (me.textContent !== t) me.textContent = t; }   /* [content] the host's game mode */
  const rb = h.querySelector('.lbReady'); rb.textContent = !mine ? 'PICK YOUR CHARACTER' : meR ? '✓ READY' : 'READY?'; rb.classList.toggle('on', !!meR);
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
  #lbHud { position: fixed; inset: 0; z-index: 7; touch-action: none; user-select: none; -webkit-user-select: none; font-family: 'Oswald', sans-serif; color: #ece6d8; }
  #lbHud.panel .lbMid, #lbHud.panel .lbEm, #lbHud.panel .lbStick, #lbHud.panel .lbHint { visibility: hidden; }
  #lbHud .lbTop { position: absolute; top: max(12px, env(safe-area-inset-top)); left: max(14px, env(safe-area-inset-left)); right: max(14px, env(safe-area-inset-right)); display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; pointer-events: none; }
  #lbHud .lbWhere { background: rgba(12,12,11,.62); border-left: 3px solid #a8221a; padding: 6px 12px 7px; max-width: 60vw; }
  #lbHud .lbWhere small { display: block; font-size: 10px; letter-spacing: .35em; color: #9b9486; }
  #lbHud .lbWhere b { display: block; font: 400 26px/1.05 'Bebas Neue', sans-serif; letter-spacing: .08em; }
  #lbHud .lbWhere span, #lbHud .lbWhere em { display: block; font: 300 12px/1.35 'Oswald', sans-serif; color: #c9c2b2; font-style: normal; letter-spacing: .04em; }
  #lbHud .lbWhere em { color: #e8b04a; }
  #lbHud .lbBtn { pointer-events: auto; background: rgba(14,13,12,.74); border: 1px solid rgba(255,255,255,.22); color: #ece6d8; font: 14px 'Oswald', sans-serif; letter-spacing: .16em; padding: 9px 14px; border-radius: 3px; cursor: pointer; touch-action: manipulation; min-height: 40px; }
  #lbHud .lbBtn i { font-style: normal; font-size: 10px; opacity: .6; margin-left: 4px; letter-spacing: .1em; }
  #lbHud .lbBtn:hover { border-color: #d8c27a; }
  #lbHud .lbBtn.on { border-color: #6f9a5c; color: #bfe8b0; background: rgba(111,154,92,.25); }
  #lbHud .lbBtn.go { border-color: #c62a1e; background: rgba(198,42,30,.55); }
  #lbHud .lbRoomBtn { border-color: rgba(232,176,74,.7); color: #e8b04a; }
  #lbHud .lbMid { position: absolute; left: 50%; transform: translateX(-50%); bottom: max(16px, env(safe-area-inset-bottom)); display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 8px; pointer-events: none; max-width: 46vw; }
  #lbHud .lbMsg { width: 100%; text-align: center; font: 12px 'Oswald', sans-serif; letter-spacing: .1em; color: #c9c2b2; text-shadow: 0 1px 3px #000; }
  #lbHud .lbEm { position: absolute; right: max(14px, env(safe-area-inset-right)); bottom: max(16px, env(safe-area-inset-bottom)); display: flex; flex-direction: column; gap: 6px; align-items: flex-end; pointer-events: none; }
  #lbHud .lbHint { position: absolute; left: 50%; transform: translateX(-50%); top: max(12px, env(safe-area-inset-top)); font: 12px 'Oswald', sans-serif; letter-spacing: .08em; color: #c9c2b2; background: rgba(12,12,11,.5); padding: 4px 12px; pointer-events: none; white-space: nowrap; }
  @media (max-width: 1050px) { #lbHud .lbHint { top: auto; bottom: 120px; } }
  #lbHud .lbStick { position: absolute; left: max(30px, env(safe-area-inset-left)); bottom: max(30px, env(safe-area-inset-bottom)); width: 120px; height: 120px; border-radius: 50%; border: 2px solid rgba(255,255,255,.25); background: rgba(0,0,0,.18); pointer-events: none; opacity: .7; }
  #lbHud .lbStick.on { opacity: 1; }
  #lbHud .lbStick i { position: absolute; left: 35px; top: 35px; width: 50px; height: 50px; border-radius: 50%; background: rgba(236,230,216,.55); }
  #lbHud.touch .lbEm { flex-direction: row; flex-wrap: wrap; justify-content: flex-end; max-width: 46vw; }
  #lbHud.touch .lbJump { min-width: 84px; min-height: 64px; font-size: 16px; }
  #lbHud.touch .lbMid { bottom: auto; top: max(84px, calc(env(safe-area-inset-top) + 70px)); }
  /* [wave3] touch: the Ready / Start buttons and their line go up in the top bar, between the room card and ROOM MENU, so
     the line never sits on the voice button (top right, ~105-150 px down) or the chat line (left, under it); a narrow
     screen puts them just below the voice button instead */
  #lbHud.touch .lbMid { top: max(10px, env(safe-area-inset-top)); max-width: min(46vw, calc(100vw - 440px)); gap: 4px 8px; }
  #lbHud.touch .lbMsg { width: auto; flex-basis: 100%; font-size: 11px; line-height: 1.3; padding: 2px 10px; background: rgba(12,12,11,.55); border-radius: 2px; white-space: normal; text-wrap: balance; }   /* [wave3] (wraps instead of cutting the words off) */
  @media (max-width: 640px) { #lbHud.touch .lbMid { top: max(160px, calc(env(safe-area-inset-top) + 150px)); max-width: 80vw; } }
  @media (max-height: 520px) { #lbHud .lbWhere b { font-size: 20px; } #lbHud .lbBtn { padding: 6px 10px; font-size: 12px; min-height: 34px; } }
  #lbTags { position: fixed; inset: 0; pointer-events: none; z-index: 6; overflow: hidden; }
  #lbTags .lbtag { position: absolute; left: 0; top: 0; text-align: center; transform-origin: 50% 100%; width: max-content; max-width: 220px; will-change: transform; }
  #lbTags .lbtag b { display: inline-flex; align-items: center; gap: 4px; font: 400 22px 'Bebas Neue', 'Oswald', sans-serif; letter-spacing: .1em; color: #ece6d8; text-shadow: 0 0 4px #000, 0 1px 2px #000; }
  #lbTags .lbtag b svg { width: 16px; height: 16px; display: none; color: #7fe08a; }
  #lbTags .lbtag.talk b svg { display: inline-block; }
  #lbTags .lbtag small { display: block; font: 11px 'Oswald', sans-serif; letter-spacing: .14em; color: #c9c2b2; text-shadow: 0 0 3px #000; }
  #lbTags .lbtag.rdy small { color: #9fe08a; }
  #lbHud .lbWhere i.lbMode { display: block; font: 400 11px/1.35 'Oswald', sans-serif; font-style: normal; color: #f0c860; letter-spacing: .08em; margin-top: 2px; max-width: 36em; }   /* [content] */
  #lbHud .lbShoot { display: none; border-color: rgba(232,140,60,.8); color: #ffc890; }
  #lbHud .lbShoot.show { display: inline-block; }
  #lbHud .lbShoot.on { background: rgba(232,120,40,.45); }
  #lbHud.touch .lbShoot { min-width: 96px; min-height: 64px; font-size: 16px; }
  #lbHud .lbMeter { position: absolute; left: 50%; transform: translateX(-50%); bottom: 122px; width: 250px; display: none; text-align: center; pointer-events: none; text-shadow: 0 1px 3px #000; }
  #lbHud.touch .lbMeter { bottom: max(22px, env(safe-area-inset-bottom)); width: min(220px, 27vw); left: 38%; }   /* (clear of the stick and the emote buttons) */
  #lbHud .lbMeter.show { display: block; }
  #lbHud.hoop .lbHint { visibility: hidden; }
  #lbHud .lbMeter .lbShoot { margin-top: 6px; }
  #lbHud .lbMeter span { display: block; font: 400 20px 'Bebas Neue', sans-serif; letter-spacing: .14em; color: #ffc890; }
  #lbHud .lbMeter small { display: block; font: 10.5px 'Oswald', sans-serif; letter-spacing: .14em; color: #c9c2b2; margin-top: 3px; }
  #lbHud .lbMbar { position: relative; height: 12px; background: rgba(12,12,11,.7); border: 1px solid rgba(255,255,255,.3); border-radius: 6px; overflow: hidden; }
  #lbHud .lbMbar i { position: absolute; top: 0; bottom: 0; left: 62%; width: 16%; background: rgba(120,220,100,.55); }
  #lbHud .lbMbar b { position: absolute; top: 0; bottom: 0; left: 0; width: 0; background: linear-gradient(90deg, #e86a20, #ffc060); opacity: .85; }
  #lbHud .lbPop { position: absolute; left: 0; top: 0; font: 400 34px 'Bebas Neue', sans-serif; letter-spacing: .12em; color: #ffd070; text-shadow: 0 0 10px rgba(255,160,40,.6), 0 2px 3px #000; pointer-events: none; opacity: 0; white-space: nowrap; }
  #lbHud .lbPop.go { animation: lbPop 1.3s ease-out forwards; }
  @keyframes lbPop { 0% { opacity: 0; margin-top: 10px; } 15% { opacity: 1; margin-top: 0; } 70% { opacity: 1; } 100% { opacity: 0; margin-top: -30px; } }
  body.mplobby #netPill { display: none !important; }
  `;
  document.head.appendChild(st);
}

// ================================================================ the five places
// helpers: every set is built of plain boxes / cylinders / blobs with flat colours and a few small canvas textures
function kit(o) {
  const scene = new THREE.Scene(), mats = new Map(), boxG = new THREE.BoxGeometry(1, 1, 1);
  scene.background = new THREE.Color(o.sky); if (o.fog) scene.fog = new THREE.Fog(o.sky, o.fog[0], o.fog[1]);
  const T = { scene, boxes: [], bounds: o.bounds, camBox: o.camBox, spawns: o.spawns, title: o.title, sub: o.sub, exposure: o.exposure || 1, tick: null };
  const mat = (col, x = {}) => { const k = col + '|' + (x.map ? x.map.uuid : '') + '|' + (x.em || '') + '|' + (x.op || '') + '|' + (x.side || ''); let m = mats.get(k); if (!m) { m = new THREE.MeshLambertMaterial({ color: col, map: x.map || null, emissive: x.em || 0, transparent: !!x.op, opacity: x.op || 1, alphaTest: x.at || 0, side: x.side ? THREE.DoubleSide : THREE.FrontSide, flatShading: !!x.flat }); mats.set(k, m); } return m; };
  const solid = (x0, x1, z0, z1) => T.boxes.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) });
  // box(w, h, d, x, y(bottom), z, colour, { solid, ry, map, em })
  const box = (w, h, d, x, y, z, col, x2 = {}) => { const m = new THREE.Mesh(boxG, mat(col, x2)); m.scale.set(w, h, d); m.position.set(x, y + h / 2, z); if (x2.ry) m.rotation.y = x2.ry; scene.add(m); if (x2.solid) { const q = Math.abs(Math.sin(x2.ry || 0)) > 0.7; solid(x - (q ? d : w) / 2 - (x2.pad || 0), x + (q ? d : w) / 2 + (x2.pad || 0), z - (q ? w : d) / 2 - (x2.pad || 0), z + (q ? w : d) / 2 + (x2.pad || 0)); } return m; };
  const cyl = (rt, rb, h, x, y, z, col, x2 = {}) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, x2.seg || 10, 1, !!x2.open), mat(col, x2)); m.position.set(x, y + h / 2, z); if (x2.rx) m.rotation.x = x2.rx; if (x2.rz) m.rotation.z = x2.rz; if (x2.ry) m.rotation.y = x2.ry; scene.add(m); if (x2.solid) { const r = Math.max(rt, rb); solid(x - r, x + r, z - r, z + r); } return m; };
  const blobM = (r, x, y, z, col, x2 = {}) => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, x2.det ?? 1), mat(col, { flat: true, ...x2 })); m.position.set(x, y, z); if (x2.sy) m.scale.y = x2.sy; if (x2.sx) m.scale.x = x2.sx; scene.add(m); return m; };
  const ground = (size, col, map, rep) => { if (map) { map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(rep, rep); } const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat(col, { map })); m.rotation.x = -Math.PI / 2; scene.add(m); return m; };
  const light = (sky, gnd, hi, sun, si, pos) => { scene.add(new THREE.HemisphereLight(sky, gnd, hi)); if (sun) { const d = new THREE.DirectionalLight(sun, si); d.position.set(...pos); scene.add(d); } };
  const tree = (x, z, h = 4, col = 0x3d6b2e) => { cyl(0.16, 0.24, h * 0.55, x, 0, z, 0x5a4030, { solid: true }); blobM(h * 0.32, x, h * 0.72, z, col); blobM(h * 0.24, x + h * 0.15, h * 0.62, z - h * 0.1, col); blobM(h * 0.22, x - h * 0.14, h * 0.85, z + h * 0.08, col); };
  const palm = (x, z, h = 5, lean = 0.15, solidIt = true) => {
    for (let i = 0; i < 5; i++) cyl(0.13, 0.17, h / 5 + 0.05, x + lean * i * h / 5, i * h / 5, z, 0x8a6a48, { seg: 7 });
    if (solidIt) solid(x - 0.25, x + 0.25, z - 0.25, z + 0.25);
    const tx = x + lean * h, ty = h;
    for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, m = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.4, 4), mat(0x3f7a2c, { flat: true })); m.position.set(tx + Math.cos(a) * 1.0, ty - 0.25, z + Math.sin(a) * 1.0); m.rotation.z = Math.PI / 2; m.rotation.y = -a; m.rotateZ(-0.35); m.scale.set(1, 1, 0.25); scene.add(m); }
    blobM(0.3, tx, ty, z, 0x5a4a2a);
  };
  return { T, scene, mat, box, cyl, blobM, ground, light, tree, palm, solid };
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
    ground(120, 0x6c9a4a, noiseTex('#6c9a4a', ['#5f8c40', '#7aa858', '#577f3a']), 40);
    // the house's back wall (siding), the back door, windows with the kitchen light on, the deck
    const siding = canvasTex(64, 64, (g) => { g.fillStyle = '#d9d2c0'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#b9b19c'; for (let y = 0; y < 64; y += 8) g.fillRect(0, y, 64, 1.5); });
    siding.wrapS = siding.wrapT = THREE.RepeatWrapping; siding.repeat.set(6, 3);
    box(20, 6.5, 1, 0, 0, -7.4, 0xffffff, { map: siding });
    box(21, 0.5, 2, 0, 6.5, -7.6, 0x5b4038);   // eaves
    box(1.2, 2.2, 0.12, 0, 0.35, -6.86, 0x7a4a2e);
    for (const x of [-5.5, -3, 3, 5.5]) { box(1.4, 1.3, 0.1, x, 1.3, -6.86, 0xfff1c4, { em: 0x6a5a30 }); box(1.6, 0.12, 0.2, x, 1.25, -6.8, 0xf4f0e8); }
    for (const x of [-4, 4]) box(1.4, 1.2, 0.1, x, 3.9, -6.86, 0x9ab4c8);
    box(6, 0.3, 2.2, 0, 0, -5.8, 0x9a7354);   // the deck (low: you just walk onto it)
    // the fence: posts, two rails, pickets (instanced)
    const pk = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 1.6, 0.04), K.mat(0xc9b08a), 260); let n = 0; const M4 = new THREE.Matrix4();
    const fence = (x0, z0, x1, z1) => { const L2 = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0) + Math.PI / 2;
      box(L2, 0.08, 0.06, (x0 + x1) / 2, 0.45, (z0 + z1) / 2, 0xa88c64, { ry }); box(L2, 0.08, 0.06, (x0 + x1) / 2, 1.3, (z0 + z1) / 2, 0xa88c64, { ry });
      for (let t = 0; t <= L2; t += 0.2) { if (n >= 260) break; M4.makeRotationY(ry).setPosition(x0 + (x1 - x0) * t / L2, 0.8, z0 + (z1 - z0) * t / L2); pk.setMatrixAt(n++, M4); }
      for (let t = 0; t <= L2 + 0.01; t += 2.4) box(0.14, 1.75, 0.14, x0 + (x1 - x0) * t / L2, 0, z0 + (z1 - z0) * t / L2, 0x8a6c4a); };
    fence(-9.3, -6.9, -9.3, 7.3); fence(9.3, -6.9, 9.3, 7.3); fence(-9.3, 7.3, 9.3, 7.3);
    pk.count = n; K.scene.add(pk);
    // a shed, the oak, the picnic table, the grill, a paddling pool, a swing
    box(3, 2.4, 2.4, -7.2, 0, -4.2, 0x7d5a3c, { solid: true }); box(3.4, 0.25, 2.8, -7.2, 2.4, -4.2, 0x4a3a32); box(0.9, 1.9, 0.06, -6.3, 0, -2.98, 0x5a3e28);
    tree(6.6, 4.8, 5.2, 0x3f6e2c);
    box(1.9, 0.75, 0.9, 3.2, 0, -2.6, 0xa0744c, { solid: true }); box(1.9, 0.45, 0.28, 3.2, 0, -1.85, 0x8a6240); box(1.9, 0.45, 0.28, 3.2, 0, -3.35, 0x8a6240);
    cyl(0.32, 0.25, 0.9, -3.6, 0, -4.4, 0x222222, { solid: true }); cyl(0.36, 0.36, 0.18, -3.6, 0.9, -4.4, 0x2b2b2b);
    cyl(1.2, 1.2, 0.32, -4.8, 0, 3.6, 0x3a8ed0, { seg: 20 }); cyl(1.05, 1.05, 0.02, -4.8, 0.3, 3.6, 0x8fd4f4, { seg: 20 });
    for (const sx of [-1, 1]) { const m = cyl(0.05, 0.05, 2.5, 1 + sx * 1.3, 0, 5.6, 0x6a7a8a, { rz: sx * 0.18 }); m.position.y = 1.2; }
    box(2.9, 0.08, 0.08, 1, 2.35, 5.6, 0x6a7a8a); box(0.6, 0.05, 0.25, 1, 0.55, 5.6, 0x9a3a2a); K.solid(-0.4, 2.4, 5.5, 5.7);
    // the neighbours beyond the fence: houses, trees
    for (const [x, z, c] of [[-16, 2, 0xc9c0ae], [16, -1, 0xb7c3c9], [-6, 18, 0xd1c3a4], [9, 18, 0xbfb3a0]]) { box(8, 5, 7, x, 0, z, c); box(8.6, 0.4, 7.6, x, 5, z, 0x5b4038); }
    for (const [x, z] of [[-13, 11], [13, 9], [2, 14], [-14, -6], [14, -8]]) tree(x, z, 6, 0x456f32);
    T.hoop = hoop(K, { x: 7.6, z: 0.4, nx: -1, nz: 0, h: 3.05 });   /* [content] a hoop on the driveway side of the yard */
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
    const adobe = 0xd2a878;
    box(17, 3.6, 0.8, 0, 0, -8.4, adobe); box(17, 3.6, 0.8, 0, 0, 8.4, adobe); box(0.8, 3.6, 17, -8.4, 0, 0, adobe); box(0.8, 3.6, 17, 8.4, 0, 0, adobe);
    for (const [x, z, ry] of [[0, -8.0, 0], [0, 8.0, 0]]) { box(2.2, 2.7, 0.1, x, 0, z, 0x6a4026, { ry }); }   // the closed gates
    box(2.8, 0.4, 1, 0, 2.9, -8.4, 0xb88a5a); box(2.8, 0.4, 1, 0, 2.9, 8.4, 0xb88a5a);
    // the fountain
    cyl(1.6, 1.7, 0.6, 0, 0, 0, 0xc49a6a, { seg: 18, solid: true }); cyl(1.35, 1.35, 0.05, 0, 0.55, 0, 0x5ab0c8, { seg: 18, em: 0x0a2a33 }); cyl(0.2, 0.3, 1.4, 0, 0.6, 0, 0xc49a6a);
    cyl(0.55, 0.4, 0.2, 0, 1.9, 0, 0xc49a6a, { seg: 12 });
    // palms, pots, the awning, crates, a bench
    palm(-6.2, -6.2, 5.5, 0.12); palm(6.3, -6.0, 5, -0.12); palm(-6.0, 6.2, 4.6, 0.1);
    for (const [x, z] of [[-3, -7.4], [3, -7.4], [7.4, 3], [-7.4, -2], [7.4, -3]]) { blobM(0.42, x, 0.42, z, 0xa45a32, { sy: 1.15 }); K.solid(x - 0.45, x + 0.45, z - 0.45, z + 0.45); }
    for (const [x, z] of [[4.6, 6.0], [7.2, 6.0], [4.6, 7.7], [7.2, 7.7]]) cyl(0.05, 0.05, 2.4, x, 0, z, 0x5a4030);
    const aw = box(3.2, 0.06, 2.2, 5.9, 2.4, 6.85, 0xb33a2a); aw.rotation.x = 0.12; aw.position.y = 2.35;
    box(1.6, 0.8, 1, 5.9, 0, 7.4, 0x8a6a48, { solid: true });
    for (const [x, z] of [[-6.8, 3.2], [-6.0, 3.9]]) box(0.8, 0.8, 0.8, x, 0, z, 0x9a7a4e, { solid: true }); box(0.7, 0.7, 0.7, -6.8, 0.8, 3.2, 0x8a6a40);
    box(2.4, 0.45, 0.6, 0, 0, -7.6, 0x9a7354, { solid: true });
    // beyond the walls: the town (taller blocks, a tower), the haze
    for (const [x, z, w, h, d] of [[-14, -14, 8, 7, 7], [12, -15, 9, 9, 6], [-16, 10, 7, 6, 9], [15, 12, 8, 7, 8], [0, -18, 6, 10, 6]]) box(w, h, d, x, 0, z, 0xc79d6e);
    cyl(1.1, 1.3, 14, -9, 0, -18, 0xd8b488, { seg: 8 }); cyl(1.5, 1.1, 1.5, -9, 14, -18, 0xd8b488, { seg: 8 });
    T.tick = (dt, t) => { };
    T.hoop = hoop(K, { x: 6.6, z: 0, nx: -1, nz: 0, h: 3.05 });   /* [content] */
    return T;
  },
  // ---- the prison: the exercise yard, a chain-link fence with razor wire, the cell block and a guard tower outside
  prison() {
    const K = kit({ sky: 0xaeb6bd, fog: [25, 90], bounds: { x0: -11, x1: 11, z0: -8, z1: 8 }, camBox: { x0: -10.7, x1: 10.7, z0: -7.7, z1: 7.7, y1: 6.5 }, title: 'THE PRISON', sub: 'The yard behind the fence — exercise hour', exposure: 1.0,
      spawns: [[-2, 3, Math.PI], [0, 3.5, Math.PI], [2, 3, Math.PI], [0, 5, Math.PI]] });
    const { box, cyl, ground, light, scene, mat, T } = K;
    light(0xdfe6ee, 0x55585a, 1.9, 0xf4f4f0, 1.6, [-6, 14, 8]);
    const yard = canvasTex(256, 256, (g, w) => { g.fillStyle = '#5c5e5f'; g.fillRect(0, 0, w, w); for (let i = 0; i < 2500; i++) { g.fillStyle = ['#525455', '#666869', '#595b5c'][i % 3]; g.fillRect(Math.random() * w, Math.random() * w, 2, 2); } });
    ground(140, 0xffffff, yard, 30);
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
    box(34, 9, 6, 0, 0, -15, 0x8d8a82);
    for (let x = -14; x <= 14; x += 3.5) for (const y of [2, 5.5]) box(1.2, 1.4, 0.1, x, y, -11.95, 0x2a2e33);
    cyl(0.35, 0.35, 8, 15, 0, 11, 0x6f6c66, { seg: 6 }); box(3.4, 0.3, 3.4, 15, 8, 11, 0x5a5751); box(3.4, 1.1, 0.1, 15, 8.3, 9.35, 0x6f6c66); box(3.6, 1.6, 3.6, 15, 9.4, 11, 0x4a4844, { op: 0.9 }); box(4, 0.25, 4, 15, 11, 11, 0x3a3834);
    for (const [x, z] of [[-13, 10], [13, -10]]) { cyl(0.12, 0.15, 9, x, 0, z, 0x77797b, { seg: 6 }); box(1.4, 0.5, 0.4, x, 9, z, 0xf4f0d8, { em: 0x8a8670 }); }
    // inside: a basketball hoop, the weights, steel tables, a bleacher
    T.hoop = hoop(K, { x: 9.05, z: -2.5, nx: -1, nz: 0, h: 3.05, paint: false });   /* [content] the yard's hoop: a real one you can shoot at (was a plain post) */
    box(1.6, 0.45, 0.45, -7.5, 0, -5.8, 0x3a3d40, { solid: true }); cyl(0.03, 0.03, 1.9, -7.5, 1.0, -5.8, 0x999999, { rz: Math.PI / 2 }); for (const sx of [-0.85, 0.85]) cyl(0.22, 0.22, 0.08, -7.5 + sx, 0.78, -5.8, 0x222222, { rz: Math.PI / 2, seg: 12 });
    for (const [x, z] of [[-7, 2.5], [-7, 5.8]]) { box(2, 0.75, 0.9, x, 0, z, 0x8a949c, { solid: true }); box(2, 0.42, 0.25, x, 0, z + 0.7, 0x7a848c, { solid: true }); box(2, 0.42, 0.25, x, 0, z - 0.7, 0x7a848c, { solid: true }); }
    for (let i = 0; i < 3; i++) box(5, 0.35, 0.7, 5, i * 0.38, 7.0 - i * 0.7, 0x9aa2a8, { solid: true });
    return T;
  },
  // ---- the jungle: the beach camp (tents, a campfire, the sea in front, the jungle behind, rocks either side)
  jungle() {
    const K = kit({ sky: 0xf2c48c, fog: [30, 120], bounds: { x0: -11, x1: 11, z0: -7, z1: 7.5 }, camBox: { x0: -12, x1: 12, z0: -6.7, z1: 12, y1: 6 }, title: 'RIO VERDE', sub: 'The beach camp — sunset on the sand', exposure: 1.0,
      spawns: [[-2, 3.5, Math.PI], [0, 4, Math.PI], [2, 3.5, Math.PI], [0, 5.5, Math.PI]] });
    const { box, cyl, blobM, ground, light, palm, scene, mat, T } = K;
    light(0xffd8b0, 0x8a6a4a, 1.7, 0xffb070, 2.4, [-12, 8, 14]);
    ground(200, 0xffffff, noiseTex('#d8c08e', ['#cbb07c', '#e2cc9c', '#c4a876']), 60);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(400, 200), new THREE.MeshLambertMaterial({ color: 0x2f7fa0, emissive: 0x0a2838 })); sea.rotation.x = -Math.PI / 2; sea.position.set(0, 0.05, 109); scene.add(sea);
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(400, 0.8), new THREE.MeshBasicMaterial({ color: 0xf4f0e4, transparent: true, opacity: 0.7 })); foam.rotation.x = -Math.PI / 2; foam.position.set(0, 0.06, 9.2); scene.add(foam);
    // the jungle wall behind, rocks at the sides
    for (let x = -26; x <= 26; x += 2.2) { const z = -8.4 - Math.random() * 3; blobM(1.6 + Math.random() * 1.2, x, 1.2 + Math.random() * 1.6, z, [0x2f5a24, 0x3a6a2a, 0x27501e][(x * 7 & 3) % 3], { sy: 1.3 }); }
    for (const x of [-14, -8, -3, 2, 7, 12, 17]) palm(x, -9.4 - (x & 1), 6 + (x & 3) * 0.4, 0.12, false);
    for (const sx of [-1, 1]) for (let z = -7; z <= 8; z += 1.9) blobM(1.1 + ((z * 3) & 1) * 0.4, sx * (11.9 + ((z * 5) & 1) * 0.4), 0.6, z, 0x7a746a, { sy: 0.85 });
    // the camp: two tents, the fire with logs round it, crates, a canoe, a hammock between two palms
    const tent = (x, z, ry, col) => { const m = new THREE.Mesh(new THREE.ConeGeometry(1.7, 2.1, 4), mat(col, { flat: true })); m.position.set(x, 1.05, z); m.rotation.y = ry + Math.PI / 4; scene.add(m); K.solid(x - 1.2, x + 1.2, z - 1.2, z + 1.2); };
    tent(-6.5, -3.8, 0, 0xd06a2a); tent(-2.6, -4.6, 0.3, 0x3a7a9a);
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; cyl(0.07, 0.07, 1.0, 2 + Math.cos(a) * 0.3, 0.1, 0.4 + Math.sin(a) * 0.3, 0x5a3a22, { rz: Math.PI / 2, ry: a, seg: 6 }); }
    const flames = []; for (let k = 0; k < 3; k++) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.28 - k * 0.06, 0.9 - k * 0.15, 6), new THREE.MeshBasicMaterial({ color: [0xff8a20, 0xffb030, 0xffe070][k], transparent: true, opacity: 0.9 })); f.position.set(2 + (k - 1) * 0.1, 0.45, 0.4); scene.add(f); flames.push(f); }
    const fire = new THREE.PointLight(0xff9040, 6, 9, 1.6); fire.position.set(2, 1.0, 0.4); scene.add(fire); K.solid(1.4, 2.6, -0.2, 1.0);
    for (const [x, z, ry] of [[0.4, 0.5, 0.2], [3.6, 0.2, -0.2], [2.1, -1.3, 1.5]]) { cyl(0.22, 0.22, 1.6, x, 0.22, z, 0x6a4a30, { rz: Math.PI / 2, ry, seg: 8 }); }
    K.solid(-0.1, 0.9, 0.0, 1.0); K.solid(3.1, 4.1, -0.3, 0.7); K.solid(1.6, 2.6, -1.8, -0.8);
    box(0.9, 0.7, 0.7, 7.2, 0, -4.2, 0x8a6a40, { solid: true }); box(0.8, 0.6, 0.6, 8.1, 0, -4.4, 0x7a5a36, { solid: true }); box(0.7, 0.5, 0.6, 7.5, 0.7, -4.2, 0x9a7a4a);
    const canoe = blobM(0.5, 7.8, 0.22, 4.8, 0xa04a2a, { sx: 4.5, sy: 0.45 }); canoe.rotation.y = 0.4; K.solid(6.2, 9.4, 4.1, 5.5);
    palm(-9.2, 1.0, 5, 0.1); palm(-9.0, 5.0, 5.2, 0.08);
    const ham = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 3.6, 10, 1, true, 0, Math.PI), mat(0xe0c070, { side: true })); ham.rotation.set(Math.PI / 2, 0, Math.PI); ham.position.set(-8.6, 1.0, 3.0); ham.scale.set(1, 1, 0.35); scene.add(ham);
    T.tick = (dt, t) => { const k = 0.85 + Math.sin(t * 17) * 0.08 + Math.sin(t * 7.3) * 0.07; fire.intensity = 6 * k; flames.forEach((f, i) => { f.scale.y = k * (1 + Math.sin(t * 11 + i) * 0.12); }); foam.position.z = 9.2 + Math.sin(t * 0.7) * 0.4; };
    T.hoop = hoop(K, { x: 9.6, z: 1.2, nx: -1, nz: 0, h: 3.05, sand: true });   /* [content] a beach hoop */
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
    for (const z of [-3.6]) box(10, 0.45, 0.5, 0, 0, z, 0x9a7354, { solid: true });
    for (const x of [-5.9, 5.9]) box(0.5, 0.45, 7, x, 0, -0.3, 0x9a7354, { solid: true });
    box(2.6, 0.45, 0.6, 0, 0, -0.9, 0x9a7354, { solid: true });
    const tb = canvasTex(256, 160, (g) => { g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, 256, 160); g.strokeStyle = '#2a7a3a'; g.lineWidth = 3; g.strokeRect(10, 10, 236, 140); g.beginPath(); g.moveTo(128, 10); g.lineTo(128, 150); g.stroke(); g.beginPath(); g.arc(128, 80, 22, 0, 7); g.stroke(); g.fillStyle = '#c62a1e'; for (const [x, y] of [[60, 40], [60, 120], [90, 80], [160, 50], [170, 110], [200, 80]]) { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); } g.strokeStyle = '#1a3aa0'; g.beginPath(); g.moveTo(90, 80); g.quadraticCurveTo(130, 30, 160, 50); g.stroke(); });
    box(2.6, 1.6, 0.06, 0, 1.0, -4.46, 0xffffff, { map: tb });
    const badge = canvasTex(256, 256, (g) => { g.clearRect(0, 0, 256, 256); g.fillStyle = 'rgba(232,200,80,.9)'; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.fill(); g.fillStyle = '#b8282a'; g.beginPath(); g.arc(128, 128, 100, 0, 7); g.fill(); g.fillStyle = '#f2e6c8'; g.font = 'bold 64px sans-serif'; g.textAlign = 'center'; g.fillText('FC', 128, 150); });
    const bm = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshLambertMaterial({ map: badge, transparent: true, depthWrite: false })); bm.rotation.x = -Math.PI / 2; bm.position.set(0, 0.01, 1.6); scene.add(bm);
    for (const [x, z, c] of [[-4.6, -3.0, 0x1a3a7a], [4.2, -3.1, 0x1a3a7a], [5.2, 2.6, 0x1a1a1a]]) box(0.8, 0.4, 0.35, x, 0.45, z, c);
    for (const [x, z] of [[3.4, 3.2], [3.9, 3.6], [-3.6, 3.4]]) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 1), mat(0xf4f4f4, { flat: true })); b.position.set(x, 0.11, z); scene.add(b); }
    // the tunnel: concrete, a gate at the end, and the bright pitch beyond it
    box(0.3, 3.4, 7, -2.15, 0, 8.6, 0x9a9890); box(0.3, 3.4, 7, 2.15, 0, 8.6, 0x9a9890); box(4.6, 0.2, 7, 0, 3.0, 8.6, 0x7a7872);
    for (const z of [6.5, 9.0, 11.2]) box(0.8, 0.04, 0.4, 0, 2.97, z, 0xffffff, { em: 0xd8d8d0 });
    for (let x = -1.8; x <= 1.81; x += 0.3) cyl(0.025, 0.025, 2.8, x, 0, 12.2, 0x2a2c30, { seg: 5 }); box(4, 0.1, 0.1, 0, 2.8, 12.2, 0x2a2c30);
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(80, 60), new THREE.MeshBasicMaterial({ color: 0x4aa84a })); pitch.rotation.x = -Math.PI / 2; pitch.position.set(0, 0.01, 42); scene.add(pitch);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3), new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.35 })); glow.position.set(0, 1.5, 12.4); scene.add(glow);
    { const st = new THREE.Mesh(new THREE.BoxGeometry(60, 14, 2), new THREE.MeshBasicMaterial({ color: 0x3a4250 })); st.position.set(0, 7, 72); scene.add(st); }   // the far stand
    T.hoop = hoop(K, { x: -4.6, z: 4.45, nx: 0, nz: -1, h: 2.6, wall: true, ceil: 3.36 });   /* [content] a training hoop on the dressing-room wall (low ceiling) */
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
function hoopTick(dt) {
  const H = L.T && L.T.hoop, hud = L.hud;
  // the meter, the button
  if (hud) {
    const d = hoopFront(), mt = hud.querySelector('.lbMeter'), sb = hud.querySelector('.lbShoot');
    if (BB.charging) { const t = (now() - BB.t0) / 1000 / 1.05; BB.c = 1 - Math.abs((t % 2) - 1); }
    const show = d != null || BB.charging;
    if (sb) { sb.classList.toggle('show', show); sb.classList.toggle('on', BB.charging); }
    if (mt) {
      mt.classList.toggle('show', show); hud.classList.toggle('hoop', show);
      if (show) {
        mt.querySelector('b').style.width = (BB.charging ? BB.c * 100 : 0).toFixed(1) + '%';
        const tx = `🏀 ${BB.made} / ${BB.shots}${BB.streak >= 2 ? ` · ${BB.streak} IN A ROW` : ''}`; const sp = mt.querySelector('span'); if (sp.textContent !== tx) sp.textContent = tx;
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
