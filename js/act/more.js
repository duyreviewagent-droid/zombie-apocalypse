// js/act/more.js — [act] MORE: 45 dance emotes · 46 guitar · 49 binoculars · 50 smash windows · 51 hiding spots ·
// 52 barricade doors · 53 spray paint tags · 54 phone camera → Photos · 60 wave / cheer / call out (and people react).
// (The rest of 45–60 — skateboard, trampolines, jukebox, pool, darts, the lap timer, swimming — live with the map builders.)
//
// The emote menu: X on a keyboard, the 😀 button in the top row on a touch screen, or "Emotes" in the pause menu.
// The phone's Camera app (T → Camera) opens the camera and the Photos gallery: main.js renderPhone() calls window.ZA_CAM.
// Everything here is local (single player and online): nothing moves other players or makes shared zombies.
import { addTurn, clamp, lerp, wrapPi } from '../soldier.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeDrivable, setDoor } from '../vehicles.js';   // [all] the cars' passenger doors
import { ITEMS } from '../loot.js';   // [all] trade / glovebox names

export default function setup(A) {
  const { THREE } = A;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const UP = V(0, 1, 0);
  const ZA = () => window.ZA || {};
  const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
  const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  const NOSAVE = /[?&]nosave=1/.test(location.search);
  const fem = S => !!(S && (S.isFemale || (S.kind && S.kind.root && S.kind.root.userData && S.kind.root.userData.female)));
  const fw = V(), lf = V();
  const axes = yaw => { fw.set(Math.sin(yaw), 0, Math.cos(yaw)); lf.set(Math.cos(yaw), 0, -Math.sin(yaw)); };   // lf: the body's LEFT
  const bp = (S, n, out) => (S.B[n] ? S.B[n].getWorldPosition(out) : out.copy(S.pos));
  const tA = V(), tF = V(), tS = V();
  // a hand to a point on the real rig (the same soldier IK core's ctx.hands uses), for the procedural dances
  function reachTo(S, side, p, w, curl = 0.6) {
    const sh = S.B[side > 0 ? 'RightArm' : 'LeftArm']; if (!sh || !S.reach) return;
    sh.getWorldPosition(tA); tF.subVectors(p, tA); tF.y *= 0.4; tF.normalize(); tS.crossVectors(tF, UP).normalize().multiplyScalar(side);
    S.reach(side, { p, f: tF, s: tS, curl, blend: true }, w);
  }
  // a captured move the player's body wasn't given at start-up (the loading screen's Dance_Simple, the zombie idle)
  function ensureAct(S, name) {
    if (!S || S.acts[name] || !S.kind || !S.kind.clips[name]) return !!(S && S.acts[name]);
    const a = S.mixer.clipAction(S.kind.clips[name]); a.play(); a.setEffectiveWeight(0);
    S.acts[name] = { a, w: 0, target: 0, t: 0, dur: S.kind.clips[name].duration, opt: {} };
    return true;
  }
  // the player's own real recorded voice (sounds/r/v_*: Michelle's or the men's)
  const VN = { hey_f: 4, hey_m: 3, hello_f: 9, hello_m: 1, laugh_f: 5, laugh_m: 5, look_f: 2, look_m: 3 };
  const voice = (S, k, pos, opt = {}) => { const key = k + '_' + (fem(S) ? 'f' : 'm'); return A.sound('r/v_' + key, pos, { n: VN[key] || 1, ...opt }); };
  const at3 = (S, dy = 1.5) => V(S.pos.x, (S.gy || 0) + dy, S.pos.z);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------------------------------------------------------------- the hub: things started from a menu, not a spot
  // (an emote, the camera): one hidden spot far away; ZA_ACT.use('more.run') hands its ctx to whatever is pending
  let PENDING = null;
  A.registerSpot({ id: 'more.run', map: '*', where: () => [{ x: 9e4, z: 9e4, y: 0 }], radius: 0.01, los: false, label: '', canUse: () => false,
    use(c) { const f = PENDING; PENDING = null; if (f) f(c); },
    reset() { resetAll(); } });
  function run(fn) {
    const api = window.ZA_ACT, G = A.G, P = A.P;
    if (!api || !P || !P.alive || !G || G.state !== 'play' || G.grabbedBy) return false;
    if (ZA().DRIVE && ZA().DRIVE.active && ZA().DRIVE.active()) return false;
    PENDING = fn; api.use('more.run'); PENDING = null; return true;
  }
  // "the dead don't see you" while hidden / zombie-dancing (zombies.js reads C.ignoreP)
  const IGN = new Set();
  function ignore(key, on) { const C = ZA().C; if (on) IGN.add(key); else IGN.delete(key); if (C) C.ignoreP = IGN.size > 0; }
  const chasers = () => { const Z = ZA().Z, P = A.P; return Z ? Z.list.filter(u => u.alive && u.z && u.z.state === 'chase' && u.z.tgt === P) : []; };

  // ---------------------------------------------------------------- styles
  {
    const st = document.createElement('style'); st.id = 'moCss';
    st.textContent = `
#moView { position: fixed; inset: 0; z-index: 6; pointer-events: auto; touch-action: none; user-select: none; -webkit-user-select: none; font-family: Oswald, system-ui, sans-serif; color: #f1e6cf; }
#moView .tip { position: absolute; left: 50%; top: max(12px, env(safe-area-inset-top)); transform: translateX(-50%); padding: 4px 12px; border-radius: 14px; background: rgba(0,0,0,.45); font-size: 13px; letter-spacing: .06em; white-space: nowrap; max-width: 92vw; overflow: hidden; text-overflow: ellipsis; pointer-events: none; }
#moView .x { position: absolute; right: max(12px, env(safe-area-inset-right)); top: max(10px, env(safe-area-inset-top)); width: 48px; height: 48px; border-radius: 50%; border: 1px solid rgba(255,255,255,.35); background: rgba(0,0,0,.4); color: #fff; font-size: 22px; cursor: pointer; }
#moView.bino .mask { position: absolute; inset: 0; background: #000; pointer-events: none;
  -webkit-mask-image: radial-gradient(circle at calc(50% - 15vmin) 50%, transparent 0 30vmin, #000 33vmin), radial-gradient(circle at calc(50% + 15vmin) 50%, transparent 0 30vmin, #000 33vmin);
  -webkit-mask-composite: source-in; mask-image: radial-gradient(circle at calc(50% - 15vmin) 50%, transparent 0 30vmin, #000 33vmin), radial-gradient(circle at calc(50% + 15vmin) 50%, transparent 0 30vmin, #000 33vmin); mask-composite: intersect; }
#moView.bino::after { content: ''; position: absolute; inset: 0; pointer-events: none; background: radial-gradient(ellipse at 50% 50%, transparent 40%, rgba(0,20,10,.25) 70%); }
#moView.bino .ret { position: absolute; left: 50%; top: 50%; width: 22vmin; height: 22vmin; transform: translate(-50%,-50%); pointer-events: none; opacity: .55;
  background: linear-gradient(rgba(220,255,220,.7), rgba(220,255,220,.7)) center/1px 100% no-repeat, linear-gradient(90deg, rgba(220,255,220,.7), rgba(220,255,220,.7)) center/100% 1px no-repeat; }
#moView.bino .hud { position: absolute; left: 50%; bottom: max(14px, env(safe-area-inset-bottom)); transform: translateX(-50%); display: flex; gap: 16px; align-items: center; font-size: 18px; z-index: 1; letter-spacing: .08em; text-shadow: 0 1px 3px #000; pointer-events: none; white-space: nowrap; }
#moView.bino .hud b { color: #ff7a5c; font-weight: 600; }
#moView .zm { position: absolute; width: 0; height: 0; pointer-events: none; }
#moView .zm::before { content: ''; position: absolute; left: -9px; top: -24px; border: 9px solid transparent; border-top: 12px solid #ff5a3c; filter: drop-shadow(0 0 3px #000); }
#moView .zm.p::before { border-top-color: #7cff8a; }
#moView.hide { background: radial-gradient(ellipse at 50% 55%, transparent 0 30%, rgba(0,0,0,.55) 60%, rgba(0,0,0,.92) 100%); }
#moView.hide .slats { position: absolute; inset: 0; pointer-events: none; background: repeating-linear-gradient(180deg, rgba(14,10,6,.96) 0 15px, rgba(14,10,6,.5) 19px, transparent 22px 37px, rgba(14,10,6,.55) 41px, rgba(14,10,6,.96) 44px 48px); }
#moView.hide.locker .slats { background: linear-gradient(90deg, #15181a 0 18%, transparent 18% 82%, #15181a 82%), repeating-linear-gradient(180deg, #15181a 0 14px, transparent 14px 26px); }
#moView.hide.bed .slats { background: linear-gradient(180deg, #0c0907 0 34%, rgba(12,9,7,.85) 37%, transparent 41%), repeating-linear-gradient(90deg, transparent 0 9px, rgba(80,60,44,.35) 9px 10px) top/100% 38% no-repeat; }
#moView.hide .st { position: absolute; left: 50%; bottom: max(16px, env(safe-area-inset-bottom)); transform: translateX(-50%); font-size: 14px; letter-spacing: .1em; text-transform: uppercase; text-shadow: 0 1px 3px #000; white-space: nowrap; pointer-events: none; }
#moView.hide .st b { color: #ff7a5c; }
#moView.cam { box-shadow: inset 0 0 0 max(10px, 2vmin) rgba(0,0,0,.85); }
#moView.cam .grid { position: absolute; inset: 9% 6%; pointer-events: none; border: 1px solid rgba(255,255,255,.18);
  background: linear-gradient(90deg, transparent 33.1%, rgba(255,255,255,.22) 33.3%, transparent 33.6%, transparent 66.4%, rgba(255,255,255,.22) 66.6%, transparent 66.9%), linear-gradient(transparent 33.1%, rgba(255,255,255,.22) 33.3%, transparent 33.6%, transparent 66.4%, rgba(255,255,255,.22) 66.6%, transparent 66.9%); }
#moView.cam .bar { position: absolute; left: 0; right: 0; bottom: 0; height: max(96px, 16vh); padding-bottom: env(safe-area-inset-bottom); display: flex; align-items: center; justify-content: space-around; background: linear-gradient(transparent, rgba(0,0,0,.65)); }
#moView.cam .shut { width: 70px; height: 70px; border-radius: 50%; border: 4px solid #fff; background: rgba(255,255,255,.92); box-shadow: 0 0 0 3px rgba(0,0,0,.35); cursor: pointer; }
#moView.cam .shut:active { transform: scale(.92); }
#moView.cam .flip, #moView.cam .thumb { width: 52px; height: 52px; border-radius: 50%; border: 2px solid rgba(255,255,255,.7); background: rgba(0,0,0,.35) center/cover no-repeat; color: #fff; font-size: 22px; cursor: pointer; }
#moView.cam .thumb { border-radius: 10px; }
#moView.cam .mode { position: absolute; left: 50%; top: max(12px, env(safe-area-inset-top)); transform: translateX(-50%); font: 600 13px -apple-system, Helvetica, sans-serif; letter-spacing: .14em; color: #ffd60a; text-shadow: 0 1px 2px #000; pointer-events: none; }
#moView.cam .hint { position: absolute; left: 50%; bottom: calc(max(96px, 16vh) + 6px); transform: translateX(-50%); font-size: 12px; opacity: .8; white-space: nowrap; text-shadow: 0 1px 2px #000; pointer-events: none; }
#moView .flash { position: absolute; inset: 0; background: #fff; opacity: 0; pointer-events: none; transition: opacity .35s; }
#moView .flash.on { opacity: .9; transition: none; }
body.moFull #tc, body.moFull #prompt, body.moFull #toasts, body.moFull #obj, body.moFull #help, body.moFull #vitals, body.moFull #slots, body.moFull #weapon, body.moFull #clock, body.moFull #compass, body.moFull #actBuffs, body.moFull #big { visibility: hidden !important; }   /* [act-i] the whole HUD goes while you look through a lens */
#moEmote { position: fixed; left: 50%; bottom: max(16vh, calc(env(safe-area-inset-bottom) + 110px)); transform: translateX(-50%); z-index: 61; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; padding: 10px; width: min(440px, calc(100vw - 24px)); box-sizing: border-box; background: rgba(12,11,9,.88); border: 1px solid rgba(255,210,122,.5); border-radius: 10px; font-family: Oswald, system-ui, sans-serif; color: #f1e6cf; box-shadow: 0 8px 30px rgba(0,0,0,.5); }
#moEmote .hd { grid-column: 1 / -1; display: flex; justify-content: space-between; align-items: center; font-size: 13px; letter-spacing: .08em; text-transform: uppercase; color: #ffd27a; padding: 0 2px 2px; }
#moEmote .hd button { width: 40px; height: 36px; border-radius: 6px; border: 1px solid rgba(255,255,255,.2); background: rgba(255,255,255,.06); color: inherit; font-size: 16px; }
#moEmote .e { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-height: 64px; padding: 6px 2px; border-radius: 8px; border: 1px solid rgba(255,255,255,.12); background: rgba(255,255,255,.06); color: inherit; font: inherit; cursor: pointer; touch-action: manipulation; }
#moEmote .e:hover, #moEmote .e:active { background: rgba(255,210,122,.18); }
#moEmote .e i { font-style: normal; font-size: 26px; line-height: 1; }
#moEmote .e span { font-size: 12px; line-height: 1.1; text-align: center; overflow-wrap: anywhere; }
#moEmote .e b { position: absolute; left: 5px; top: 4px; font-size: 10px; opacity: .55; font-weight: 400; }
body.touch #moEmote .e b { display: none; }
.tb.moEm { font-size: 22px; line-height: 1; }
.tb.moEm span { pointer-events: none; }
#actGame .moRow { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; max-width: 100%; }
#actGame .moRow .mgb { min-width: 44px; min-height: 44px; padding: 4px 8px; font-size: 18px; }
#actGame .moRow .mgb.on { background: rgba(255,210,122,.45); border-color: #ffd27a; }
#actGame .moRow .sw { width: 44px; height: 44px; min-width: 44px; border-radius: 50%; border: 3px solid rgba(255,255,255,.25); padding: 0; }
#actGame .moRow .sw.on { border-color: #fff; box-shadow: 0 0 0 2px #ffd27a; }
.mocam { padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; overflow-y: auto; min-height: 0; flex: 1; }
.mocam .row { display: flex; gap: 8px; }
.mocam .row button { flex: 1; min-height: 46px; border-radius: 12px; border: 0; background: #2c2c2e; color: #fff; font: 600 15px -apple-system, Helvetica, sans-serif; cursor: pointer; }
.mocam .row button.go { background: #ffd60a; color: #1c1c1e; }
.mocam .gal { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3px; }
.mocam .gal button { aspect-ratio: 1; border: 0; padding: 0; border-radius: 4px; background: #222 center/cover no-repeat; cursor: pointer; }
.mocam small { opacity: .6; text-align: center; padding: 18px 0; }
.mocam .big { width: 100%; border-radius: 8px; display: block; }
.mocam .cap { font-size: 12px; opacity: .7; text-align: center; }
`;
    document.head.appendChild(st);
  }

  // ================================================================ THE VIEW: binoculars, the phone camera, a peek from a hiding place
  // main.js puts the camera where it wants every frame; just before the scene is drawn (scene.onBeforeRender) this puts it
  // at your eyes / your phone instead, with its own field of view. Main's next frame takes it back by itself.
  let VIEW = null, viewEl = null, hooked = null;
  function hookRender() {
    const sc = A.scene; if (!sc || hooked === sc) return; hooked = sc;
    const prev = sc.onBeforeRender;
    sc.onBeforeRender = function (r, s, cam, rt) {
      if (typeof prev === 'function') { try { prev.call(this, r, s, cam, rt); } catch { } }
      if (!VIEW || cam !== A.camera) return;
      try {
        cam.position.copy(VIEW.pos); cam.up.set(0, 1, 0); cam.lookAt(VIEW.look);
        if (Math.abs(cam.fov - VIEW.fov) > 0.01) { cam.fov = VIEW.fov; cam.updateProjectionMatrix(); }
        cam.updateMatrixWorld(true);
        if (VIEW.hide) { const P = A.P; if (P && P.s) { P.s.setVisible(false); if (P.arms && P.arms.guns) for (const id in P.arms.guns) P.arms.guns[id].visible = false; } }
      } catch (e) { console.error('[act] more view', e); }
    };
  }
  const vDir = V();
  const dirOf = (yaw, pitch, out = vDir) => out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  function viewOpen(v) {
    hookRender(); viewClose(true);
    VIEW = { yaw: 0, pitch: 0, fov: 50, pos: V(), look: V(), sens: 1, minP: -0.9, maxP: 0.8, ...v };
    const el = viewEl = document.createElement('div'); el.id = 'moView'; el.className = v.cls || ''; el.innerHTML = v.html || '';
    document.body.appendChild(el); document.body.classList.toggle('moFull', /cam|bino|look/.test(v.cls || ''));
    // drag (mouse or finger) to look; a quick tap / click is the view's own action (the shutter, the zoom)
    let d = null;
    el.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; d = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), id: e.pointerId }; try { el.setPointerCapture(e.pointerId); } catch { } e.preventDefault(); });
    el.addEventListener('pointermove', e => { if (!d || e.pointerId !== d.id || !VIEW) return; const k = 0.0042 * ((window.ZA && ZA().save && ZA().save.sens) || 1) * (VIEW.fov / 55) * (e.pointerType === 'touch' ? 1.7 : 1) * VIEW.sens; VIEW.yaw -= (e.clientX - d.x) * k; VIEW.pitch = clamp(VIEW.pitch - (e.clientY - d.y) * k, VIEW.minP, VIEW.maxP); d.x = e.clientX; d.y = e.clientY; });
    const up = e => { if (!d || e.pointerId !== d.id) return; const tap = performance.now() - d.t < 350 && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 10; d = null; if (tap && VIEW && VIEW.onTap) VIEW.onTap(e); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', () => { d = null; });
    el.addEventListener('wheel', e => { if (VIEW && VIEW.onWheel) { VIEW.onWheel(e.deltaY); e.preventDefault(); } }, { passive: false });
    el.addEventListener('contextmenu', e => e.preventDefault());
    const x = el.querySelector('.x'); if (x) { const go = e => { e.preventDefault(); e.stopPropagation(); if (VIEW && VIEW.exit) VIEW.exit(); }; x.addEventListener('click', go); x.addEventListener('touchend', go, { passive: false }); }
    return VIEW;
  }
  function viewClose() { VIEW = null; document.body.classList.remove('moFull'); if (viewEl) { viewEl.remove(); viewEl = null; } }
  // every frame: arrow keys look, and the view follows the head
  A.tick(dt => {
    if (VIEW) {
      const G = A.G, P = A.P;
      if (!P || !P.alive || !G || !['play', 'minigame'].includes(G.state)) { const x = VIEW.exit; viewClose(); if (x) x(); return true; }
      const K = ZA().keys; if (K && K.has) { const k = (VIEW.fov / 55) * 1.6 * dt; if (K.has('ArrowLeft')) VIEW.yaw += k; if (K.has('ArrowRight')) VIEW.yaw -= k; if (K.has('ArrowUp')) VIEW.pitch = Math.min(VIEW.maxP, VIEW.pitch + k * 0.7); if (K.has('ArrowDown')) VIEW.pitch = Math.max(VIEW.minP, VIEW.pitch - k * 0.7); }
      if (VIEW.update) { try { VIEW.update(dt, VIEW); } catch (e) { console.error('[act] more view', e); } }
    }
    return true;
  });

  // ---------------------------------------------------------------- keys: X = emotes; Esc / X / E inside the views
  addEventListener('keydown', e => {
    const G = A.G; if (!G) return;
    if (VIEW) {
      if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (VIEW.exit) VIEW.exit(); return; }
      if (VIEW.keys && VIEW.keys[e.code] && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); VIEW.keys[e.code](); return; }
    }
    if (MENU) {
      const n = /^(Digit|Numpad)([1-8])$/.exec(e.code);
      if (n) { e.preventDefault(); e.stopImmediatePropagation(); pickEmote(+n[2] - 1); return; }
      if (e.code === 'Escape' || e.code === 'KeyX') { e.preventDefault(); e.stopImmediatePropagation(); closeMenu(); return; }
    }
    if (e.code === 'KeyX' && !e.repeat && G.state === 'play' && !(e.target && /INPUT|TEXTAREA/.test(e.target.tagName))) { e.preventDefault(); openMenu(); }
  }, true);

  // ================================================================ THE EMOTE MENU (45 dances, 60 wave / cheer / call, the camera)
  const EMOTES = [
    { k: 'wave', i: '👋', n: 'Wave' }, { k: 'cheer', i: '🙌', n: 'Cheer' }, { k: 'call', i: '📣', n: 'Call out' }, { k: 'camera', i: '📷', n: 'Camera' },
    { k: 'groove', i: '🕺', n: 'Groove' }, { k: 'zombie', i: '🧟', n: 'Zombie shuffle' }, { k: 'robot', i: '🤖', n: 'Robot' }, { k: 'disco', i: '🪩', n: 'Disco' },
  ];
  let MENU = null;
  function openMenu() {
    const G = A.G, P = A.P; if (MENU) { closeMenu(); return; }
    if (!G || G.state !== 'play' || !P || !P.alive) return;
    const el = document.createElement('div'); el.id = 'moEmote';
    el.innerHTML = `<div class="hd"><span>Emotes</span><button data-x="1" aria-label="Close">✕</button></div>` + EMOTES.map((m, i) => `<button class="e" data-i="${i}"><b>${i + 1}</b><i>${m.i}</i><span>${m.n}</span></button>`).join('');
    document.body.appendChild(el);
    const go = e => { const t = e.target.closest('[data-i],[data-x]'); if (!t) return; e.preventDefault(); e.stopPropagation(); if (t.dataset.x) closeMenu(); else pickEmote(+t.dataset.i); };
    el.addEventListener('click', go); el.addEventListener('touchend', go, { passive: false });
    MENU = { el, t: 0, x: P.s.pos.x, z: P.s.pos.z };
    if (A.SND && A.SND.phoneTap) A.SND.phoneTap();
  }
  function closeMenu() { if (MENU) { MENU.el.remove(); MENU = null; } }
  A.tick(dt => { if (MENU) { const G = A.G, P = A.P; MENU.t += dt; if (!G || G.state !== 'play' || !P || !P.alive || MENU.t > 12 || Math.hypot(P.s.pos.x - MENU.x, P.s.pos.z - MENU.z) > 1.5) closeMenu(); } return true; });
  function pickEmote(i) {
    const m = EMOTES[i]; closeMenu(); if (!m) return;
    if (window.ZA_ACT && window.ZA_ACT.holding()) window.ZA_ACT.leave('use');
    setTimeout(() => {
      if (m.k === 'camera') { if (A.G && A.G.role === 'inmate') { A.think('No phone. They took it off me at intake.', 2.5); return; } startCamera(false); }
      else if (['wave', 'cheer', 'call'].includes(m.k)) gesture(m.k);
      else startDance(m.k);
    }, window.ZA_ACT && window.ZA_ACT.holding() ? 520 : 0);
  }
  // the touch screen's top row gets a 😀 button; the pause menu gets "Emotes"
  let tcBtn = null, pzBtn = null;
  A.tick(() => {
    if (!tcBtn) { const T = document.getElementById('tcT'); if (T) { tcBtn = document.createElement('button'); tcBtn.className = 'tb moEm'; tcBtn.dataset.mo = 'emote'; tcBtn.setAttribute('aria-label', 'Emotes: dance, wave'); tcBtn.innerHTML = '<span>😀</span>';
      const go = e => { e.preventDefault(); e.stopPropagation(); openMenu(); }; tcBtn.addEventListener('touchstart', go, { passive: false }); tcBtn.addEventListener('click', go); T.insertBefore(tcBtn, T.firstChild); } }
    if (!pzBtn) { const pb = document.querySelector('#pause .pbtns'); if (pb) { pzBtn = document.createElement('button'); pzBtn.className = 'm'; pzBtn.id = 'moEmotes'; pzBtn.textContent = 'Emotes · dance, wave'; pzBtn.addEventListener('click', () => { const r = document.getElementById('resume'); if (r) r.click(); setTimeout(openMenu, 80); }); pb.insertBefore(pzBtn, pb.firstChild); } }
    return !(tcBtn && pzBtn) || true;
  });

  // ================================================================ 60 · WAVE / CHEER / CALL OUT — and people answer
  const tV = V(), tW = V();
  function gesture(kind) {
    run(c => {
      const S = c.S, G = c.G, t0 = G.t, me = at3(S, 1.6);
      if (kind === 'wave') {
        c.hands(1, out => { axes(S.yaw); bp(S, 'RightArm', out); out.addScaledVector(UP, 0.44).addScaledVector(lf, -0.2 + Math.sin((G.t - t0) * 11) * 0.09).addScaledVector(fw, 0.1); return true; }, { inT: 0.25, hold: 1.4, out: 0.4, curl: 0.05 });
        c.later(() => voice(S, Math.random() < 0.5 ? 'hello' : 'hey', at3(S), { gain: 0.75, ref: 3 }), 0.15);
        c.noise(me, 4);
      } else if (kind === 'cheer') {
        for (const sd of [1, -1]) c.hands(sd, out => { axes(S.yaw); bp(S, sd > 0 ? 'RightArm' : 'LeftArm', out); out.addScaledVector(UP, 0.48 + Math.abs(Math.sin((G.t - t0) * 7)) * 0.1).addScaledVector(lf, -sd * 0.14).addScaledVector(fw, 0.06); return true; }, { inT: 0.2, hold: 1.5, out: 0.4, curl: 1 });
        c.later(() => voice(S, 'laugh', at3(S), { gain: 0.8, ref: 3 }), 0.1);
        c.noise(me, 10);
      } else {
        c.hands(-1, out => { axes(S.yaw); bp(S, 'Head', out); out.addScaledVector(fw, 0.11).addScaledVector(UP, -0.05).addScaledVector(lf, 0.03); return true; }, { inT: 0.25, hold: 1.5, out: 0.35, curl: 0.45 });
        c.hands(1, out => { axes(S.yaw); bp(S, 'RightArm', out); out.addScaledVector(UP, 0.46).addScaledVector(lf, -0.24 + Math.sin((G.t - t0) * 9) * 0.12).addScaledVector(fw, 0.12); return true; }, { inT: 0.25, hold: 1.5, out: 0.35, curl: 0.05 });
        c.later(() => voice(S, 'hey', at3(S), { gain: 1, ref: 6 }), 0.2);
        c.later(() => voice(S, Math.random() < 0.5 ? 'hey' : 'look', at3(S), { gain: 0.95, ref: 6 }), 1.15);
        c.noise(me, G.phase === 'outbreak' ? 32 : 20);
        if (G.phase === 'outbreak') c.later(() => c.think(pick(['Loud. Every one of them for a block heard that.', 'If anybody\'s alive out there, they heard me. So did the dead.']), 3), 1.8);
      }
      reactPeople(c, kind);
      if (window.ZA && ZA().STATS && ZA().STATS.event) try { ZA().STATS.event('emote', { id: kind }); } catch { }
    });
  }
  function npcPose(u, k, dur) { const H = u.h; if (!H) return; if (H.pz && H.pz.k === k) { H.pz.dur = Math.max(H.pz.dur, H.pz.t + dur); return; } H.pz = { k, t: 0, dur, w: H.pz ? H.pz.w * 0.5 : 0, data: null }; }
  function npcLook(u, S, dur) { const H = u.h, C = ZA().C; if (H) { H.gaze = { p: V(S.pos.x, (S.gy || 0) + 1.6, S.pos.z), until: (C ? C.t : 0) + dur, pri: 3, unit: null }; } if (u.s) { u.s.lookAt = V(S.pos.x, (S.gy || 0) + 1.6, S.pos.z); u.lookT = dur; } }
  function seenPeople(S, range) {
    const C = ZA().C, W = A.world, out = []; if (!C || !C.npcs) return out;
    tV.set(S.pos.x, (S.gy || 0) + 1.6, S.pos.z);
    for (const u of C.npcs) {
      if (!u.alive || u.gone || !u.active || !u.s || u.st === 'ko' || u.hostile) continue;
      const d = u.s.pos.distanceTo(S.pos); if (d > range || d < 0.5) continue;
      tW.set(u.s.pos.x, (u.s.gy || u.s.pos.y || 0) + 1.5, u.s.pos.z);
      if (W.los && !W.los(tV, tW)) continue;
      out.push({ u, d });
    }
    return out.sort((a, b) => a.d - b.d);
  }
  function reactPeople(c, kind) {
    const S = c.S, G = c.G, calm = G.phase !== 'outbreak';
    const list = seenPeople(S, kind === 'call' ? 45 : kind === 'cheer' ? 25 : 30).slice(0, kind === 'wave' ? 3 : 5);
    list.forEach(({ u, d }, i) => c.later(() => {
      if (!u.alive || u.gone || typeof u.say !== 'function') return;
      npcLook(u, S, 3.5);
      if (u.distrust && u.role !== 'bro') { if (i === 0) u.say(pick(['Stay away from me.', 'Don\'t come any closer.']), 2.4); return; }
      const name = A.G.pname || 'Sam';
      if (calm) {
        if (kind === 'wave') { npcPose(u, 'wave', 1.5); if (i === 0 || Math.random() < 0.5) u.say(pick(['Hey!', 'Hi there!', `Hey, ${name}!`, 'Morning!', 'Hello!']), 2); }
        else if (kind === 'cheer') { npcPose(u, Math.random() < 0.5 ? 'laugh' : 'wave', 1.8); if (i < 2) u.say(pick(['Woo!', 'Yeah!', 'Ha! What are we celebrating?', 'Go on then!']), 2.2); }
        else { npcPose(u, 'wave', 1.6); if (i < 2) u.say(pick(['Over here!', 'Yeah?', `What is it, ${name}?`, 'I hear you!']), 2.4); }
      } else {
        if (u.role === 'surv' && kind === 'call' && d > 3) {   // a survivor who hears you comes over (and sticks with you, like talking to them)
          u.say(pick(['Coming! Hold on!', 'I\'m coming to you!', 'Wait for me!']), 2.4); npcPose(u, 'wave', 1.2);
          u.tag = true; u.st = 'tag'; u.t = rnd(2, 4); u.path = null; u.enter = null; u.home = null;
        } else if (kind === 'wave' && u.role === 'surv') { npcPose(u, 'wave', 1.2); if (i === 0) u.say(pick(['Hey — you okay?', 'You\'re alive!']), 2.2); }
        else if (i === 0) { npcPose(u, 'recoil', 1.2); u.say(pick(['Shh! Keep it down!', 'Are you crazy?! They\'ll hear you!', 'Quiet!']), 2.4); }
      }
    }, 0.5 + i * 0.35 + d * 0.02));
  }

  // ================================================================ 45 · DANCE (groove · zombie shuffle · robot · disco)
  const ROBOT = [   // the robot: a pose on every beat, snapped (hand {f forward, u up, s out to its own side} from the shoulder)
    { R: [0.32, 0.02, 0.22], L: [0.06, -0.45, 0.1], tw: 0.28, hd: 0.35 }, { R: [0.06, -0.45, 0.1], L: [0.32, 0.02, 0.22], tw: -0.28, hd: -0.35 },
    { R: [0.36, 0.14, 0.04], L: [0.36, 0.14, 0.04], tw: 0, hd: 0 }, { R: [0.02, 0.36, 0.3], L: [0.04, -0.2, 0.36], tw: 0.12, hd: 0.45 },
    { R: [0.3, -0.1, -0.12], L: [0.3, 0.16, 0.26], tw: -0.15, hd: -0.2 },
  ];
  const dV = V(), dV2 = V(), dSh = V();
  function handAt(S, sd, f, u, s, out) { bp(S, sd > 0 ? 'RightArm' : 'LeftArm', dSh); return out.copy(dSh).addScaledVector(fw, f).addScaledVector(UP, u).addScaledVector(lf, sd > 0 ? -s : s); }
  A.registerPose('mo_dance', {
    enter: 0.45, exit: 0.4,
    start(Z) { const S = Z.S, st = Z.opt.style; if (st === 'groove' && ensureAct(S, 'Dance_Simple')) S.play('Dance_Simple', { loop: true, fade: 0.4 }); },
    end(Z) { if (Z.S.act === 'Dance_Simple') Z.S.stopAct(0.35); },
    apply(S, e, Z) {
      const t = Z.t, st = Z.opt.style, beat = t * 2.0; axes(Z.yaw);   // ~120 bpm
      if (st === 'groove') { addTurn(S.B.Neck, lf, Math.sin(beat * Math.PI * 2) * 0.08 * e); return; }
      if (st === 'zombie') {
        // the classic: arms out straight in front, a stoop, the head lolling, a slow shuffle from foot to foot
        const sw = Math.sin(t * 2.4), sh = Math.sin(t * 4.8);
        addTurn(S.B.Hips, UP, sw * 0.16 * e); addTurn(S.B.Hips, fw, sw * 0.05 * e);
        addTurn(S.B.Spine, lf, 0.14 * e); addTurn(S.B.Spine1, fw, -sw * 0.08 * e);
        addTurn(S.B.Neck, fw, (-sw * 0.28 + 0.12) * e); addTurn(S.B.Neck, lf, (0.16 + sh * 0.04) * e);
        for (const sd of [1, -1]) reachTo(S, sd, handAt(S, sd, 0.62, -0.07 + Math.sin(t * 2.4 + sd * 1.3) * 0.05, 0.05, dV), e * 0.95, 0.55);
        return;
      }
      if (st === 'robot') {
        const n = Math.floor(beat), k = ease((beat - n) / 0.22), a = ROBOT[(n + ROBOT.length - 1) % ROBOT.length], b = ROBOT[n % ROBOT.length];
        const L3 = (p, q) => [lerp(p[0], q[0], k), lerp(p[1], q[1], k), lerp(p[2], q[2], k)];
        const R = L3(a.R, b.R), Lh = L3(a.L, b.L);
        addTurn(S.B.Spine1, UP, lerp(a.tw, b.tw, k) * e); addTurn(S.B.Neck, UP, lerp(a.hd, b.hd, k) * 0.7 * e);
        addTurn(S.B.Spine, lf, -0.06 * Math.abs(Math.sin(beat * Math.PI)) * e);   // a little dip on every beat
        reachTo(S, 1, handAt(S, 1, R[0], R[1], R[2], dV), e * 0.95, 0.15); reachTo(S, -1, handAt(S, -1, Lh[0], Lh[1], Lh[2], dV2), e * 0.95, 0.15);
        return;
      }
      // disco: point up to the right, then down across to the left; the other hand on the hip; hips swinging
      const ph = beat / 2, n = Math.floor(ph), k = ease((ph - n) / 0.3), up = n % 2 === 0;
      const a = up ? [0.25, -0.42, -0.12] : [0.12, 0.56, 0.32], b = up ? [0.12, 0.56, 0.32] : [0.25, -0.42, -0.12];
      reachTo(S, 1, handAt(S, 1, lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k), dV), e * 0.95, 0.9);
      bp(S, 'Hips', dV2).addScaledVector(lf, 0.19).addScaledVector(fw, 0.04).addScaledVector(UP, 0.04); reachTo(S, -1, dV2, e * 0.85, 0.5);
      addTurn(S.B.Spine, fw, Math.sin(beat * Math.PI) * 0.1 * e); addTurn(S.B.Neck, lf, (up ? lerp(0.15, -0.3, k) : lerp(-0.3, 0.15, k)) * e);
      addTurn(S.B.Neck, UP, (up ? lerp(0.2, -0.35, k) : lerp(-0.35, 0.2, k)) * e);
    },
  });
  const DANCE_NAME = { groove: 'Groove', zombie: 'Zombie shuffle', robot: 'The robot', disco: 'Disco' };
  function startDance(style) {
    run(c => {
      const S = c.S, G = c.G, C = c.C, here = { x: S.pos.x, z: S.pos.z }, pos = at3(S, 1.0);
      const chasedAtStart = chasers().some(u => C.t - u.z.seen < 3);
      let mus = null, moanT = 1.5, reacted = false, mood = false, t = 0;
      c.pose('mo_dance', {
        at: { x: S.pos.x, z: S.pos.z, y: 1, yaw: S.yaw, floorY: S.gy || 0 }, pivot: here, stand: here, style, enter: 0.45,
        prompt: () => ({ label: 'Stop dancing', sub: DANCE_NAME[style] + (style === 'zombie' && !chasedAtStart && G.phase === 'outbreak' ? ' · the dead take you for one of them' : c.touch ? ' · or move the stick' : ' · or just walk off'), go: () => c.leave('use') }),
        update(dt) {
          t += dt;
          if (style === 'zombie') { if ((moanT -= dt) <= 0) { moanT = rnd(2.5, 4.5); c.sound('r/z_moan', at3(S, 1.6), { n: 16, gain: 0.35, ref: 2, rate: fem(S) ? 1.15 : 0.95 }); } if (!chasedAtStart) ignore('dance', true); }
          if (!reacted && t > 1.6) { reacted = true; danceReact(c, style); }
          if (!mood && t > 8) { mood = true; c.buff('mo_mood', 60, { label: 'Good mood', stamina: 3 }); c.toast('Good mood — stamina comes back faster', 'good'); }
        },
        onLeave() { if (mus) mus.stop(0.6); ignore('dance', false); },
      });
      if (style !== 'zombie') { mus = c.sound('act/m_disco', pos, { loop: true, gain: 0.5, ref: 3, vary: 0 }); c.noise(pos, 8); c.later(() => c.think(pick(['Music on the phone. One song.', 'Nobody\'s watching. Probably.', 'Okay. One dance.']), 2.5), 0.6); }
      if (window.ZA && ZA().STATS && ZA().STATS.event) try { ZA().STATS.event('emote', { id: 'dance_' + style }); } catch { }
    });
  }
  function danceReact(c, style) {
    const S = c.S, calm = c.G.phase !== 'outbreak';
    seenPeople(S, 16).slice(0, 4).forEach(({ u }, i) => c.later(() => {
      if (!u.alive || u.gone || typeof u.say !== 'function') return;
      npcLook(u, S, 4); npcPose(u, calm ? (Math.random() < 0.6 ? 'laugh' : 'wave') : 'recoil', 2);
      if (i < 2) u.say(calm ? (style === 'zombie' ? pick(['Ha! Very scary.', 'Is that a zombie?', 'You look like Gary after his night shift!']) : pick(['Ha! Go on then!', 'Look at those moves!', 'Woo!', 'Nice moves!'])) : (style === 'zombie' ? pick(['Don\'t DO that!', 'That is NOT funny.']) : pick(['Are you serious right now?!', 'This is not the time!'])), 2.4);
    }, 0.3 + i * 0.6));
  }

  // ================================================================ 46 · GUITAR (an acoustic leaning on a wall; E to strum)
  const GUIT = { geo: null, mats: null };
  function guitarKit() {
    if (GUIT.geo) return GUIT;
    // the body: a figure-eight cut from two circles and a waist, 12 cm deep (origin at the body's middle; neck up +y, top +z)
    const s = new THREE.Shape(), pts = [], N = 28, L = 0.5;
    const hw = y => Math.max(Math.sqrt(Math.max(0, 0.19 * 0.19 - (y - 0.17) ** 2)), Math.sqrt(Math.max(0, 0.145 * 0.145 - (y - 0.38) ** 2)), (y > 0.02 && y < 0.48) ? 0.118 : 0);
    for (let i = 0; i <= N; i++) { const y = i / N * L; pts.push([Math.max(0.004, hw(y)), y]); }
    s.moveTo(0, 0); for (const [x, y] of pts) s.lineTo(x, y); for (let i = pts.length - 1; i >= 0; i--) s.lineTo(-pts[i][0], pts[i][1]); s.lineTo(0, 0);
    const body = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 6 });
    { const p = body.attributes.position, uv = body.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + 0.2) / 0.4, p.getY(i) / L); }
    body.translate(0, -0.24, -0.05); body.computeVertexNormals();
    const neck = new THREE.BoxGeometry(0.048, 0.44, 0.026).translate(0, 0.26 + 0.22, 0.02);
    const head = new THREE.BoxGeometry(0.074, 0.16, 0.02).rotateX(-0.22).translate(0, 0.26 + 0.44 + 0.075, 0.006);
    // the top: honey spruce with grain, a dark rosette round the sound hole, the bridge, the pickguard, six strings
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 320; const g = cv.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 256, 0); gr.addColorStop(0, '#9a5a22'); gr.addColorStop(0.18, '#d99a52'); gr.addColorStop(0.5, '#e8b46c'); gr.addColorStop(0.82, '#d99a52'); gr.addColorStop(1, '#9a5a22');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 320);
    for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(120,70,25,${0.05 + Math.random() * 0.1})`; g.lineWidth = 0.6 + Math.random() * 1.4; const x = Math.random() * 256; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 3, 100, x - 3, 220, x + 2, 320); g.stroke(); }
    const yv = v => 320 - v / L * 320, xv = x => (x + 0.2) / 0.4 * 256;
    g.fillStyle = '#3a1e0c'; g.beginPath(); g.ellipse(xv(0.085), yv(0.31), 26, 34, 0.5, 0, Math.PI * 2); g.fill();   // pickguard
    g.strokeStyle = '#2b170a'; g.lineWidth = 7; g.beginPath(); g.arc(128, yv(0.31), 34, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#f3dcae'; g.lineWidth = 2; g.beginPath(); g.arc(128, yv(0.31), 39, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#120a05'; g.beginPath(); g.arc(128, yv(0.31), 27, 0, Math.PI * 2); g.fill();   // the sound hole
    g.fillStyle = '#2a1407'; g.fillRect(128 - 40, yv(0.11) - 7, 80, 14); g.fillStyle = '#efe6d2'; g.fillRect(128 - 30, yv(0.11) - 6, 60, 3);   // bridge + saddle
    g.strokeStyle = 'rgba(235,235,225,.85)'; g.lineWidth = 1; for (let k = 0; k < 6; k++) { const x = 128 - 12.5 + k * 5; g.beginPath(); g.moveTo(x, yv(0.11)); g.lineTo(x + (x - 128) * -0.2, 0); g.stroke(); }
    g.strokeStyle = '#1a0d05'; g.lineWidth = 5; g.strokeRect(2, 2, 252, 316);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const cv2 = document.createElement('canvas'); cv2.width = 32; cv2.height = 256; const g2 = cv2.getContext('2d');
    g2.fillStyle = '#2a170c'; g2.fillRect(0, 0, 32, 256);
    for (let k = 0; k < 18; k++) { const y = 256 - 256 * (1 - Math.pow(2, -k / 12)) * 1.9; g2.fillStyle = '#c9c4b8'; g2.fillRect(0, y, 32, 2); }
    g2.fillStyle = '#e8e2d0'; for (const y of [256 * 0.62, 256 * 0.46, 256 * 0.34]) { g2.beginPath(); g2.arc(16, y, 2.4, 0, 7); g2.fill(); }
    g2.strokeStyle = 'rgba(230,230,220,.8)'; for (let k = 0; k < 6; k++) { g2.beginPath(); g2.moveTo(4 + k * 4.8, 0); g2.lineTo(4 + k * 4.8, 256); g2.stroke(); }
    const tex2 = new THREE.CanvasTexture(cv2); tex2.colorSpace = THREE.SRGBColorSpace;
    GUIT.geo = { body, neck, head };
    GUIT.mats = { body: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0 }), neck: new THREE.MeshStandardMaterial({ map: tex2, roughness: 0.55 }), head: new THREE.MeshStandardMaterial({ color: 0x2a170c, roughness: 0.45 }) };
    return GUIT;
  }
  const GT = { w: null, list: [], ims: [], held: null };
  const hp = (H, lx, lz) => { const c = Math.cos(H.yaw || 0), s = Math.sin(H.yaw || 0), fl = H.flip || 1; return { x: H.x + lx * fl * c + lz * s, z: H.z - lx * fl * s + lz * c }; };
  function wallNear(W, x, z, y, maxD = 2.2) {   // the nearest wall round (x, z): { t, dir (into the wall) }
    let best = null; const o = V(), d = V();
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; d.set(Math.sin(a), 0, Math.cos(a)); o.set(x, y, z); const h = W.ray && W.ray(o, d, maxD, true); if (h && h.box && (!best || h.t < best.t)) best = { t: h.t, dir: d.clone() }; }
    return best;
  }
  // nothing solid (furniture) on this spot of floor
  function clearAt(W, x, z, pad = 0.14) {
    for (const b of (W.near ? W.near(x, z, 0.6) : [])) {
      if (b.off || b.y0 > 1.0 || b.y1 < 0.25) continue;
      const dx = x - b.x, dz = z - b.z, lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
      if (Math.abs(lx) < b.hx + pad && Math.abs(lz) < b.hz + pad) return false;
    }
    return true;
  }
  // a free bit of floor against an inside wall of house h: >= 1.2 m from everything usable, nothing solid on it, room in front
  function wallSpot(W, h) {
    const c = Math.cos(h.yaw || 0), sn = Math.sin(h.yaw || 0), fl = h.flip || 1, ex = (h.hw || 5) - 0.4, ez = (h.hd || 5) - 0.4;
    for (let lz = ez; lz >= -ez; lz -= 0.4) for (let lx = -ex; lx <= ex; lx += 0.4) {
      const x = h.x + lx * fl * c + lz * sn, z = h.z - lx * fl * sn + lz * c;
      if (W.houseAt(x, z, 0.5) !== h || !A.spaceFree(x, z, 1.1) || !clearAt(W, x, z)) continue;
      const wl = wallNear(W, x, z, 0.8, 0.6); if (!wl || wl.t < 0.22) continue;
      const gx = x + wl.dir.x * (wl.t - 0.31), gz = z + wl.dir.z * (wl.t - 0.31), n = wl.dir.clone().negate();
      if (!clearAt(W, gx, gz) || (W.walkable && !W.walkable(gx + n.x * 0.6, gz + n.z * 0.6)) || !A.spaceFree(gx, gz, 1.1)) continue;
      if ((W.boxes || []).some(b => b.window && Math.hypot(b.x - gx, b.z - gz) < b.hx + 0.3)) continue;   // (not in front of a window)
      return { x: gx, z: gz, n, floorY: 0, house: h };
    }
    return null;
  }
  function guitarSpots(W) {
    if (GT.w === W) return GT.list.map(g => g.spot);
    GT.w = W; GT.list = []; for (const m of GT.ims) m.removeFromParent(); GT.ims = [];
    const places = [];   // { x, z (where it stands), n: into the room, floorY }
    const H = (W.houses || []).filter(h => W.houseAt && W.houseAt(h.x, h.z, 0.5) === h);
    const homes = A.map === 'maple' ? H.filter(h => h.rooms && h.bed && h.bath && ((h.id | 0) % 3) === 1) : H.slice(0, 12);
    for (const h of homes) {
      if (A.map !== 'maple' && places.length >= 3) break;
      const p = wallSpot(W, h); if (p) places.push(p);
    }
    if (!places.length) return [];
    const K = guitarKit(), n = places.length;
    const ims = ['body', 'neck', 'head'].map(k => { const m = new THREE.InstancedMesh(K.geo[k], K.mats[k], n); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; A.scene.add(m); return m; });
    GT.ims = ims;
    const M = new THREE.Matrix4(), yA = V(), zA = V(), xA = V(), c = V();
    places.forEach((p, i) => {
      // it leans back against the wall, top facing into the room
      yA.copy(UP).multiplyScalar(0.966).addScaledVector(p.n, -0.259).normalize();
      zA.copy(p.n).addScaledVector(yA, -p.n.dot(yA)).normalize(); xA.crossVectors(yA, zA);
      c.set(p.x, p.floorY + 0.25, p.z).addScaledVector(yA, 0.0).addScaledVector(p.n, 0.03);
      M.makeBasis(xA, yA, zA).setPosition(c);
      for (const m of ims) m.setMatrixAt(i, M);
      const g = { i, M: M.clone(), n: p.n.clone(), spot: { x: p.x, z: p.z, y: 0.55, yaw: Math.atan2(-p.n.x, -p.n.z), floorY: p.floorY, gi: i } };
      GT.list.push(g);
    });
    for (const m of ims) m.instanceMatrix.needsUpdate = true;
    return GT.list.map(g => g.spot);
  }
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  function guitarShown(i, on) { const g = GT.list[i]; if (!g) return; for (const m of GT.ims) { m.setMatrixAt(i, on ? g.M : ZERO); m.instanceMatrix.needsUpdate = true; } }
  function heldGuitar() {
    if (GT.held && GT.held.parent) return GT.held;
    const K = guitarKit(), grp = new THREE.Group(); grp.matrixAutoUpdate = false;
    for (const k of ['body', 'neck', 'head']) { const m = new THREE.Mesh(K.geo[k], K.mats[k]); m.castShadow = true; grp.add(m); }
    A.scene.add(grp); GT.held = grp; return grp;
  }
  const CHORDS = [{ n: 'G', r: 1 }, { n: 'Em', r: 0.841 }, { n: 'C', r: 1.335 }, { n: 'D', r: 1.498 }];
  A.registerPose('mo_guitar', { enter: 0.45, exit: 0.4, apply(S, e, Z) { axes(Z.yaw); const b = Z.opt.beat ? Z.opt.beat() : 0; addTurn(S.B.Spine, lf, 0.08 * e); addTurn(S.B.Neck, lf, (0.2 + b * 0.08) * e); addTurn(S.B.Neck, UP, 0.25 * e); } });
  A.registerSpot({
    id: 'more.guitar', map: '*', radius: 1.4,
    where: W => guitarSpots(W),
    label: 'Play the guitar', sub: c => c.G.phase === 'outbreak' ? 'they\'ll hear it — and so will anyone alive' : 'an old acoustic, still in tune',
    canUse: (G, P, c) => !c.state.playing,
    use(c) {
      const S = c.S, G = c.G, gi = c.rec.gi, g = GT.list[gi]; if (!g) return;
      const st = c.state; st.playing = true; let k = 0, n = 0, strumT = 9, tuneT = 0, beat = 0, done = false;
      const grp = heldGuitar(); grp.visible = true;
      const gc = V(), gx = V(), gy = V(), gz = V(), hipP = V(), neckP = V(), strumP = V(); let stamp = -1;
      const place = () => {
        if (stamp === G.t) return; stamp = G.t;
        axes(S.yaw); bp(S, 'Hips', hipP);
        gy.copy(lf).multiplyScalar(0.9).addScaledVector(UP, 0.42).addScaledVector(fw, 0.1).normalize();
        gz.copy(fw).addScaledVector(gy, -fw.dot(gy)).normalize(); gx.crossVectors(gy, gz);
        gc.copy(hipP).addScaledVector(fw, 0.2).addScaledVector(UP, 0.12).addScaledVector(gy, -0.04);
        grp.matrix.makeBasis(gx, gy, gz).setPosition(gc); grp.matrixWorldNeedsUpdate = true;
        neckP.copy(gc).addScaledVector(gy, 0.52).addScaledVector(gz, -0.02).addScaledVector(gx, -0.03);
        const sk = strumT < 0.16 ? strumT / 0.16 : strumT < 0.5 ? 1 - (strumT - 0.16) / 0.34 : 0, tk = tuneT > 0 ? Math.sin(G.t * 26) * 0.5 + 0.5 : sk;
        strumP.copy(gc).addScaledVector(gy, 0.06).addScaledVector(gz, 0.08).addScaledVector(gx, 0.07 - tk * 0.13);
      };
      const strum = () => {
        const ch = CHORDS[k % 4]; k++; n++; strumT = 0;
        c.sound('act/m_strum', gc.clone(), { rate: ch.r, gain: 0.85, ref: 3, vary: 0.01 });
        c.noise(gc, G.phase === 'outbreak' ? 10 : 5);
        if (n === 4) guitarReact(c, 'listen');
        if (n === 6) { c.buff('mo_music', 50, { label: 'Calmer', stamina: 4 }); c.toast('Playing calms you down — stamina comes back faster', 'good'); }
        if (n === 10) guitarReact(c, 'clap');
      };
      c.pose('mo_guitar', {
        at: { x: S.pos.x, z: S.pos.z, y: 1, yaw: Math.atan2(g.n.x, g.n.z), floorY: S.gy || 0 }, pivot: { x: S.pos.x, z: S.pos.z }, stand: { x: S.pos.x, z: S.pos.z },
        beat: () => beat,
        prompt: () => ({ label: `Strum — ${CHORDS[k % 4].n}`, sub: c.touch ? 'tap USE to strum · move to put it down' : 'E to strum · walk off to put it down', go: strum }),
        update(dt) { strumT += dt; if (tuneT > 0) tuneT -= dt; beat = Math.max(0, 1 - strumT * 3) + (tuneT > 0 ? Math.abs(Math.sin(G.t * 5)) : 0); place(); },
        onLeave() {
          if (done) return; done = true; c.hands(1, null); c.hands(-1, null);
          c.later(() => { grp.visible = false; guitarShown(gi, true); st.playing = false; }, 0.35);
        },
      });
      guitarShown(gi, false); place();
      c.hands(-1, out => { place(); out.copy(neckP); return true; }, { inT: 0.45, hold: Infinity, out: 0.3, curl: 0.9 });
      c.hands(1, out => { place(); out.copy(strumP); return true; }, { inT: 0.45, hold: Infinity, out: 0.3, curl: 0.55 });
      // you pick it up and play a little tune first
      c.later(() => { if (!st.playing || done) return; tuneT = 3.6; c.sound('act/m_gtune', gc.clone(), { gain: 0.8, ref: 3, vary: 0 }); c.noise(gc, G.phase === 'outbreak' ? 10 : 5); }, 0.55);
    },
    reset(I) { I.state.playing = false; },
  });
  function guitarReact(c, kind) {
    const S = c.S, calm = c.G.phase !== 'outbreak', L = seenPeople(S, 14).slice(0, 4);
    L.forEach(({ u }, i) => c.later(() => {
      if (!u.alive || u.gone || typeof u.say !== 'function') return;
      npcLook(u, S, 5);
      if (kind === 'listen') { if (i === 0) u.say(calm ? pick(['Hey, that\'s not bad!', 'Play another one!', 'I love this song.']) : pick(['Seriously? Now?', '...Actually, keep playing. Quietly.']), 2.6); }
      else { npcPose(u, calm ? 'laugh' : 'wave', 2); if (i === 0) u.say(calm ? pick(['Bravo!', 'Encore!', 'You should play the block party!']) : 'Okay, rock star. Let\'s go.', 2.4); }
    }, 0.4 + i * 0.5));
    if (kind === 'clap' && calm && L.length >= 1) c.later(() => c.sound('act/m_applause', at3(S, 1.3), { gain: 0.3 + Math.min(0.35, L.length * 0.08), ref: 4 }), 0.6);
  }

  // ================================================================ 49 · BINOCULARS (prison towers, the bell tower, the water tower, the press box, Maple's roofs)
  const BINO = { geo: null, mat: null, w: null, im: null, list: [] };
  function binoKit() {
    if (BINO.geo) return BINO;
    const parts = [];
    for (const sx of [-0.036, 0.036]) {
      parts.push(new THREE.CylinderGeometry(0.03, 0.033, 0.12, 14).rotateX(Math.PI / 2).translate(sx, 0, 0.01));
      parts.push(new THREE.CylinderGeometry(0.02, 0.022, 0.035, 12).rotateX(Math.PI / 2).translate(sx * 0.78, 0, -0.065));
    }
    parts.push(new THREE.BoxGeometry(0.05, 0.022, 0.05).translate(0, 0.008, -0.03));
    parts.push(new THREE.CylinderGeometry(0.008, 0.008, 0.07, 8).rotateZ(Math.PI / 2).translate(0, 0.022, -0.035));
    BINO.geo = mergeGeometries(parts.map(p => p.toNonIndexed ? p.toNonIndexed() : p).map(p => { for (const k of Object.keys(p.attributes)) if (!['position', 'normal', 'uv'].includes(k)) p.deleteAttribute(k); return p; }));
    BINO.mat = new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: 0.55, metalness: 0.25 });
    return BINO;
  }
  function binoPlaces(W) {
    const m = A.map, out = [];
    const add = (x, z, floorY, y, yaw) => out.push({ x, z, floorY, y, yaw });
    if (m === 'prison') {
      const frame = (x, z, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw); return (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c]; };
      for (const [tx, tz, sx, sz] of [[-94, -94, -1, -1], [0, -94.5, 0, -1], [94, -94, 1, -1], [94, 94, 1, 1], [-94, 94, -1, 1]]) {
        const yaw = Math.atan2(-sx, -sz), P = frame(tx, tz, yaw), [x, z] = P(2.56, -0.9);
        add(x, z, 8.6, 1.12, yaw + Math.PI / 2);   // [act-i] on the side window's sill: ≥1.2 m from the log book, the searchlight and the smashable window
      }
    } else if (m === 'desert') {
      add(5, -31 + 2.32, 16, 1.03, 0);       // the belfry: on the north arch's sill
      add(44 + 1.4, -48 - 3.3, 12, 1.1, Math.PI);   // the water tower: on the railing
    } else if (m === 'stadium') {
      const sp = W.mapInfo && W.mapInfo.spots && W.mapInfo.spots.pressBox;
      if (sp && isFinite(sp.x)) { const d = Math.hypot(sp.x, sp.z) || 1, ux = -sp.x / d, uz = -sp.z / d; add(sp.x + ux * 1.2, sp.z + uz * 1.2, sp.y || 0, 0.95, Math.atan2(ux, uz)); }
    } else if (m === 'maple') {
      const pads = (W.decks || []).filter(d => Math.abs(d.y - 2.74) < 0.01 && d.hx < 0.4 && d.hz < 0.4);
      pads.forEach((d, i) => {
        if (i % 2) return;
        let H = null, bd = 1e9; for (const h of W.houses || []) { const dd = Math.hypot(h.x - d.x, h.z - d.z); if (dd < bd) { bd = dd; H = h; } }
        const yaw = H ? Math.atan2(d.x - H.x, d.z - H.z) : 0;
        add(d.x, d.z, 2.74, 0.06, yaw);
        if (H) {   // [act-i] the first view: on the front half, down to the street; on the back half, along the row of back yards toward town (not the fence behind)
          const hy = H.yaw || 0, front = (d.x - H.x) * Math.sin(hy) + (d.z - H.z) * Math.cos(hy) > 0.5, along = Math.atan2(H.x > 0 ? -1 : 1, 0);
          out[out.length - 1].look = front ? hy : along + 0.35 * Math.sign(Math.sin(yaw - along) || 1);
        }
      });
    }
    if (m === 'prison') for (const p of out) p.look = Math.atan2(-p.x, -p.z);   // [act-i] the first view: toward the yard, not the back fence
    return out;
  }
  function binoSpots(W) {
    if (BINO.w === W) return BINO.list;
    BINO.w = W; if (BINO.im) BINO.im.removeFromParent(); BINO.im = null;
    const L = binoPlaces(W); BINO.list = L;
    if (!L.length) return L;
    const K = binoKit(), im = new THREE.InstancedMesh(K.geo, K.mat, L.length), M = new THREE.Matrix4(), q = new THREE.Quaternion();
    L.forEach((p, i) => { q.setFromEuler(new THREE.Euler(0, p.yaw + 0.4, 0)); M.compose(V(p.x, p.floorY + p.y + 0.034, p.z), q, V(1, 1, 1)); im.setMatrixAt(i, M); p.i = i; });
    im.castShadow = true; im.frustumCulled = false; A.scene.add(im); BINO.im = im;
    return L;
  }
  const ZOOMS = [5, 9, 14];
  A.registerPose('mo_bino', { enter: 0.4, exit: 0.35, apply(S, e, Z) { axes(Z.yaw); addTurn(S.B.Neck, lf, -0.05 * e); } });
  A.registerSpot({
    id: 'more.bino', map: ['prison', 'desert', 'stadium', 'maple'], radius: 1.5,
    where: W => binoSpots(W),
    label: 'Look through the binoculars', sub: c => c.G.phase === 'outbreak' ? 'see where they are before they see you' : ({ prison: 'see the whole yard from up here', stadium: 'see the whole pitch from up here', desert: 'see the whole village from up here' })[c.map] || 'see the whole town from up here',
    use(c) {
      const S = c.S, G = c.G; let zi = 0, done = false, scanT = 0;
      const head = V(), eye = V(), at = V(), marks = [];
      const leave = () => c.leave('use');
      c.pose('mo_bino', {
        at: { x: S.pos.x, z: S.pos.z, y: 1.5, yaw: c.spot.yaw, floorY: S.gy || 0 }, pivot: { x: S.pos.x, z: S.pos.z }, stand: { x: S.pos.x, z: S.pos.z },
        prompt: () => ({ label: `Zoom ×${ZOOMS[(zi + 1) % ZOOMS.length]}`, sub: c.touch ? 'drag to look · ✕ or move to stop' : 'drag / arrows to look · wheel zooms · Esc to stop', go: () => { zi = (zi + 1) % ZOOMS.length; c.SND.mech && c.SND.mech('switch', at3(S)); } }),
        onLeave() { if (done) return; done = true; viewClose(); c.hands(1, null); c.hands(-1, null); },
      });
      for (const sd of [1, -1]) c.hands(sd, out => { axes(S.yaw); bp(S, 'Head', out); out.addScaledVector(fw, 0.12).addScaledVector(UP, -0.015).addScaledVector(lf, -sd * 0.035); return true; }, { inT: 0.35, hold: Infinity, out: 0.3, curl: 0.85 });
      c.later(() => {
        if (done) return;
        const v = viewOpen({ cls: 'bino', html: `<div class="mask"></div><div class="ret"></div><div class="hud"><span class="zz">×5</span><span class="cnt"></span><span style="opacity:.6;font-size:13px">${c.touch ? 'drag to look · tap to zoom' : 'drag / arrows · E or wheel zooms · Esc'}</span></div><button class="x" aria-label="Stop">✕</button>`, yaw: c.spot.rec && c.spot.rec.look != null ? c.spot.rec.look : c.spot.yaw, pitch: -clamp((S.gy || 0) / 55, 0.05, 0.28), hide: true, minP: -0.8, maxP: 0.5,
          exit: leave, keys: { KeyE: () => { zi = (zi + 1) % ZOOMS.length; } }, onTap: () => { zi = (zi + 1) % ZOOMS.length; c.SND.mech && c.SND.mech('switch', at3(S)); },   // [act-i] touch: the USE button is hidden here, a tap zooms
          onWheel: dy => { zi = clamp(zi + (dy > 0 ? -1 : 1), 0, ZOOMS.length - 1); },
          update(dt, v) {
            v.fov = lerp(v.fov, 55 / ZOOMS[zi], 1 - Math.exp(-8 * dt));
            bp(S, 'Head', head); dirOf(v.yaw, v.pitch); eye.copy(head).addScaledVector(vDir, 0.14); v.pos.copy(eye); v.look.copy(eye).addScaledVector(vDir, 10);
            if ((scanT -= dt) <= 0) { scanT = 0.15; binoMarks(v, marks); }
          } });
        v.fov = 55 / ZOOMS[0];
        c.later(() => { if (!done && G.phase === 'outbreak') c.think(pick(['Okay. Where are you all...', 'Count them. Then find a way round.']), 2.5); }, 0.8);
      }, 0.35);
    },
  });
  const mP = V(), mE = V();
  function binoMarks(v, marks) {
    if (!viewEl) return;
    const cam = A.camera, Z = ZA().Z, C = ZA().C, W = A.world;
    const pr = new THREE.PerspectiveCamera(v.fov, innerWidth / innerHeight, 0.1, 400); pr.position.copy(v.pos); pr.lookAt(v.look); pr.updateMatrixWorld(true);
    let nz = 0, used = 0;
    const put = (p, cls) => {
      mP.copy(p).project(pr); if (mP.z > 1 || Math.abs(mP.x) > 0.95 || Math.abs(mP.y) > 0.95) return false;
      if (W.los && !W.los(mE.copy(v.pos), p)) return false;
      let el = marks[used]; if (!el) { el = document.createElement('div'); el.className = 'zm'; viewEl.appendChild(el); marks.push(el); }
      el.className = 'zm ' + cls; el.style.display = ''; el.style.left = ((mP.x + 1) / 2 * innerWidth) + 'px'; el.style.top = ((1 - mP.y) / 2 * innerHeight) + 'px'; used++; return true;
    };
    if (Z) for (const u of Z.list) { if (used >= 24) break; if (!u.alive || !u.s || u.s.pos.distanceTo(v.pos) > 260) continue; if (put(V(u.s.pos.x, (u.s.pos.y || 0) + 1.9, u.s.pos.z), '')) nz++; }
    if (C && C.npcs) for (const u of C.npcs) { if (used >= 30) break; if (!u.alive || u.gone || !u.active || !u.s || u.s.pos.distanceTo(v.pos) > 260) continue; put(V(u.s.pos.x, (u.s.pos.y || 0) + 1.95, u.s.pos.z), 'p'); }
    for (let i = used; i < marks.length; i++) marks[i].style.display = 'none';
    const zz = viewEl.querySelector('.zz'), cn = viewEl.querySelector('.cnt');
    if (zz) zz.textContent = '×' + Math.round(55 / v.fov);
    if (cn) cn.innerHTML = nz ? `<b>${nz}</b> dead in sight` : (A.G.phase === 'outbreak' ? 'none in sight' : '');
    void cam;
  }

  // ================================================================ 50 · SMASH WINDOWS (every pane of glass: loud — and then you can climb through)
  const BROKEN = [];   // { b, saved: [{ attr, idx, vals }], meshes: [], y1, vault, off }
  let GLASS = null;
  function glassMeshes() {
    const W = A.world; if (GLASS && GLASS.w === W) return GLASS.list;
    const M = (W.kit && W.kit.MAT) || {}, mats = new Set(['glass', 'glassLit', 'frosted', 'shopGlass'].map(k => M[k]).filter(Boolean)), list = [];
    A.scene.traverse(o => { if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.geometry && o.geometry.attributes.position && (mats.has(o.material) || (o.material && /glass/i.test(o.material.name || '')))) list.push(o); });
    GLASS = { w: W, list }; return list;
  }
  let SHARD = null;
  function shardKit() {
    if (SHARD) return SHARD;
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d');
    // what's left in the frame: jagged teeth of glass round all four edges, a few cracks running off them
    const teeth = (x0, y0, x1, y1, nx, ny) => { const n = 7 + Math.floor(Math.random() * 5); for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, d = 20 + Math.random() * 70, m = (a + b) / 2 + (Math.random() - 0.5) / n;
      g.beginPath(); g.moveTo(lerp(x0, x1, a), lerp(y0, y1, a)); g.lineTo(lerp(x0, x1, m) + nx * d, lerp(y0, y1, m) + ny * d); g.lineTo(lerp(x0, x1, b), lerp(y0, y1, b)); g.closePath();
      g.fillStyle = `rgba(205,228,236,${0.32 + Math.random() * 0.2})`; g.fill(); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1.2; g.stroke(); } };
    teeth(0, 0, 256, 0, 0, 1); teeth(256, 256, 0, 256, 0, -1); teeth(0, 256, 0, 0, 1, 0); teeth(256, 0, 256, 256, -1, 0);
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 0.8; for (let i = 0; i < 10; i++) { let x = Math.random() < 0.5 ? (Math.random() < 0.5 ? 4 : 252) : Math.random() * 256, y = Math.random() * 256; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (Math.random() - 0.5) * 50; y += (Math.random() - 0.5) * 50; g.lineTo(x, y); } g.stroke(); }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const cv2 = document.createElement('canvas'); cv2.width = cv2.height = 128; const g2 = cv2.getContext('2d');
    for (let i = 0; i < 140; i++) { const x = 64 + (Math.random() - 0.5) * 120 * Math.random() * 1.6, y = 64 + (Math.random() - 0.5) * 120 * Math.random() * 1.6, s = 1 + Math.random() * 5;
      g2.fillStyle = `rgba(${215 + Math.random() * 40},${235 + Math.random() * 20},255,${0.4 + Math.random() * 0.5})`; g2.beginPath(); g2.moveTo(x, y); g2.lineTo(x + s, y + s * 0.4); g2.lineTo(x + s * 0.2, y + s); g2.closePath(); g2.fill(); }
    const tex2 = new THREE.CanvasTexture(cv2); tex2.colorSpace = THREE.SRGBColorSpace;
    SHARD = { pane: new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.06, metalness: 0, envMapIntensity: 1.4 }),
      floor: new THREE.MeshStandardMaterial({ map: tex2, transparent: true, depthWrite: false, roughness: 0.05, metalness: 0.1, envMapIntensity: 1.6, polygonOffset: true, polygonOffsetFactor: -2 }),
      plane: new THREE.PlaneGeometry(1, 1) };
    return SHARD;
  }
  function paneOf(b) {   // the glass of this window: [{ attr, idx[], vals[] }] and its real extent (sill, top, width)
    const out = [], c = Math.cos(b.yaw), s = Math.sin(b.yaw); let y0 = 1e9, y1 = -1e9, a0 = 1e9, a1 = -1e9; const v = V();
    for (const m of glassMeshes()) {
      m.updateMatrixWorld(); const p = m.geometry.attributes.position, id = m.matrixWorld.equals(IDM);
      const idx = [];
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i); if (!id) v.applyMatrix4(m.matrixWorld);
        const dx = v.x - b.x, dz = v.z - b.z; if (Math.abs(dx) > b.r + 0.2 || Math.abs(dz) > b.r + 0.2) continue;
        const lx = dx * c - dz * s, lz = dx * s + dz * c;
        if (Math.abs(lx) > b.hx + 0.03 || Math.abs(lz) > b.hz + 0.03 || v.y < b.y0 - 0.05 || v.y > b.y1 + 0.05) continue;
        idx.push(i); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); a0 = Math.min(a0, lx); a1 = Math.max(a1, lx);
      }
      if (idx.length) out.push({ m, attr: p, idx, vals: idx.map(i => [p.getX(i), p.getY(i), p.getZ(i)]) });
    }
    return { parts: out, y0: y0 < 1e8 ? y0 : (b.y0 > 0.3 ? b.y0 : 0.9), y1: y1 > -1e8 ? y1 : (b.y0 > 0.3 ? b.y1 : 2.1), a0: a0 < 1e8 ? a0 : -b.hx, a1: a1 > -1e8 ? a1 : b.hx };
  }
  const IDM = new THREE.Matrix4();
  function breakWindow(b, c) {
    if (b._moBroken) return; b._moBroken = true;
    const W = A.world, pane = paneOf(b), rec = { b, parts: pane.parts, meshes: [], y1: b.y1, vault: b.vault, off: b.off };
    for (const P of pane.parts) { for (const i of P.idx) P.attr.setXYZ(i, b.x, -60, b.z); P.attr.needsUpdate = true; }
    const K = shardKit(), cx = (pane.a0 + pane.a1) / 2, w = pane.a1 - pane.a0, h = pane.y1 - pane.y0, cs = Math.cos(b.yaw), sn = Math.sin(b.yaw);
    const px = b.x + cx * cs, pz = b.z - cx * sn, mid = V(px, (pane.y0 + pane.y1) / 2, pz);
    { const m = new THREE.Mesh(K.plane, K.pane); m.position.copy(mid); m.rotation.y = b.yaw; m.scale.set(w, h, 1); m.renderOrder = 3; A.scene.add(m); rec.meshes.push(m); }
    const fy = b.y0 > 0.3 ? Math.max(0, b.y0 - 0.95) : 0;
    for (const sd of [1, -1]) { const m = new THREE.Mesh(K.plane, K.floor); m.rotation.set(-Math.PI / 2, 0, b.yaw); m.position.set(px + sn * sd * 0.45, fy + 0.012, pz + cs * sd * 0.45); m.scale.set(w * 1.2, 0.8, 1); m.renderOrder = 1; A.scene.add(m); rec.meshes.push(m); }
    // the frame's empty now: the bottom of the old wall is the sill you climb over (Space), the dead can't
    if (b.y0 < 0.3) { b.y1 = Math.max(0.5, pane.y0); b.vault = true; } else b.off = true;
    try { W.moveBox && W.moveBox(b, b.x, b.z, b.yaw); } catch (e) { console.error('[act] window', e); }
    BROKEN.push(rec);
    const SND = c.SND; if (SND && SND.glass) SND.glass(mid, 1.3); c.sound('r/glass', mid, { n: 7, gain: 0.9, ref: 4 });
    const fx = ZA().fx; if (fx && fx.glass) for (let k = 0; k < 3; k++) fx.glass(V(px + (Math.random() - 0.5) * w * 0.6, pane.y0 + Math.random() * h * 0.8, pz));
    c.noise(mid, 30); const C = ZA().C; if (C) C.shake = Math.max(C.shake || 0, 0.12);
    if (c.G.phase !== 'outbreak') seenPeople(c.S, 22).slice(0, 2).forEach(({ u }, i) => c.later(() => { if (u.alive && !u.gone && u.say) { npcLook(u, c.S, 4); npcPose(u, 'recoil', 1.4); u.say(pick(['Hey!! What the hell?!', 'Are you out of your mind?!', 'I\'m calling the cops!']), 2.6); } }, 0.5 + i * 0.4));
  }
  function restoreWindows() {
    for (const r of BROKEN.splice(0)) {
      for (const P of r.parts) { P.idx.forEach((i, k) => P.attr.setXYZ(i, ...P.vals[k])); P.attr.needsUpdate = true; }
      for (const m of r.meshes) m.removeFromParent();
      const b = r.b; b.y1 = r.y1; b.vault = r.vault; b.off = r.off; b._moBroken = false; try { A.world.moveBox && A.world.moveBox(b, b.x, b.z, b.yaw); } catch { }
    }
  }
  const eV = V(), pV = V();
  A.registerSpot({
    id: 'more.window', map: '*', radius: 1.55, los: false, bias: 0.03,   // [all-i] smashing only when you clearly aim at the middle of the glass (no pick list with open / look out)
    where: W => (W.boxes || []).filter(b => winOK(b)).map(b => {
      const top = b.y0 > 0.3, fy = top ? Math.max(0, b.y0 - 0.95) : 0, cy = top ? (b.y0 + b.y1) / 2 : 1.5;
      return { x: b.x, z: b.z, y: cy - fy, yaw: b.yaw, floorY: fy, b };
    }),
    label: 'Smash the window', sub: c => c.G.phase === 'outbreak' ? 'LOUD — then climb through (Space)' : 'loud — the whole street will hear',
    canUse(G, P, c) {
      const b = c.rec.b; if (b._moBroken || b._moOpen) return false;   // [all] (an open window: close it first)
      const S = c.S, nx = Math.sin(b.yaw), nz = Math.cos(b.yaw), sd = (S.pos.x - b.x) * nx + (S.pos.z - b.z) * nz > 0 ? 1 : -1;
      if (Math.abs((S.pos.x - b.x) * Math.cos(b.yaw) - (S.pos.z - b.z) * Math.sin(b.yaw)) > b.hx + 0.6) return false;   // (in front of it, not off along the wall)
      eV.set(S.pos.x, (S.gy || 0) + 1.45, S.pos.z); pV.set(b.x + nx * sd * 0.3, c.at.y, b.z + nz * sd * 0.3);
      return !A.world.los || A.world.los(eV, pV);
    },
    use(c) {
      const b = c.rec.b, S = c.S; c.face(b.x, b.z);
      const armed = !!(ZA().MEL && ZA().MEL.cur) || !!(c.P.arms && c.P.arms.cur);
      c.anim('Punch_Cross', { up: true, rate: 1.05, fade: 0.1 });
      c.hands(1, { x: b.x, y: c.at.y, z: b.z }, { inT: 0.22, hold: 0.06, out: 0.3, curl: 1 });
      c.later(() => { breakWindow(b, c); if (!armed && Math.random() < 0.5) c.later(() => c.think(pick(['Sleeve round my fist first. Still stings.', 'Ow. Okay. That works.']), 2.4), 0.7); }, 0.24);
      void S;
    },
  });

  // ================================================================ 51 · HIDE (closets, wardrobes, lockers, under the bed) — the dead lose you
  A.registerPose('mo_hide', { enter: 0.35, exit: 0.35, apply() { } });
  function hidePlaces(W) {
    const out = [];
    for (const c of W.containers || []) {
      if (c.kind !== 'closet' && c.kind !== 'dresser') continue;
      const lb = String(c.label || ''); if (!/closet|wardrobe|locker/i.test(lb) || /foot/i.test(lb)) continue;
      const kind = /locker/i.test(lb) ? 'locker' : /wardrobe/i.test(lb) ? 'wardrobe' : 'closet';
      let d = null, ctr = null;
      if (c.stand) { d = V(c.x - c.stand.x, 0, c.z - c.stand.z); if (d.lengthSq() < 1e-4) d = null; else d.normalize(); if (d) ctr = V(c.x + d.x * 0.6, 0, c.z + d.z * 0.6); }
      if (!d) {   // which side opens: the side you can stand at
        for (let k = 0; k < 4 && !d; k++) { const a = (c.yaw || 0) + k * Math.PI / 2, ox = Math.sin(a), oz = Math.cos(a); if (!W.walkable || W.walkable(c.x + ox * 0.75, c.z + oz * 0.75)) d = V(-ox, 0, -oz); }
        if (!d) continue; ctr = V(c.x, 0, c.z);
      }
      const fy = c.floorY || 0, face = V(ctr.x - d.x * 0.3, 0, ctr.z - d.z * 0.3);
      out.push({ x: face.x, z: face.z, y: 1.72, yaw: Math.atan2(d.x, d.z), floorY: fy, kind, ctr, d, c });
    }
    for (const r of (W.furn || []).filter(f => f.kind === 'bed')) {
      const w = r.w || 1.6, s = V(Math.cos(r.yaw), 0, -Math.sin(r.yaw));
      for (const sd of [1, -1]) { const ok = [0.5, 0.75, 1.0].some(e => { const ex = r.x + s.x * sd * (w / 2 + e), ez = r.z + s.z * sd * (w / 2 + e); return !W.walkable || W.walkable(ex, ez); }); if (ok) { out.push({ x: r.x + s.x * sd * (w / 2 - 0.05), z: r.z + s.z * sd * (w / 2 - 0.05), y: 0.22, yaw: Math.atan2(-s.x * sd, -s.z * sd), floorY: r.floorY || 0, kind: 'bed', ctr: V(r.x, 0, r.z), d: V(-s.x * sd, 0, -s.z * sd), rec2: r }); break; } }
    }
    return out;
  }
  const HIDE_NAME = { closet: 'the closet', wardrobe: 'the wardrobe', locker: 'a locker', bed: 'under the bed' };
  A.registerSpot({
    id: 'more.hide', map: '*', radius: 1.5,
    where: W => hidePlaces(W),
    label: c => c.rec.kind === 'bed' ? 'Hide under the bed' : 'Hide in ' + HIDE_NAME[c.rec.kind],
    sub: c => c.G.phase === 'outbreak' ? 'if they didn\'t see you go in, they lose you' : 'a good hiding place',
    canUse: (G, P, c) => !(c.rec.c && c.rec.c.hidden),
    use(c) { hideIn(c); },
  });
  function hideIn(c) {
    const S = c.S, G = c.G, C = c.C, r = c.rec, d = r.d, out = V(-d.x, 0, -d.z), fy = r.floorY;
    const bed = r.kind === 'bed', door = V(r.x, fy, r.z);
    const stand = { x: r.x + out.x * 0.62, z: r.z + out.z * 0.62 };
    let done = false, t = 0, statT = 0;
    // seen going in? the ones right on you, or that had eyes on you a moment ago and are close, know where you are
    const ch = chasers(), knew = ch.filter(u => C.t - u.z.seen < 0.8 && u.s.pos.distanceTo(S.pos) < 7);
    for (const u of ch) if (!knew.includes(u)) { const a = Math.random() * Math.PI * 2, L = rnd(4, 8); u.z.lastSeen.set(S.pos.x + Math.sin(a) * L, 0, S.pos.z + Math.cos(a) * L); u.z.seen = C.t - 6; }
    for (const u of knew) { u.z.lastSeen.set(r.x, 0, r.z); }
    c.pose('mo_hide', {
      // (you're out of sight inside it; the body itself waits on the open floor at its door — never inside a solid box)
      at: { x: r.x, z: r.z, y: 1, yaw: Math.atan2(out.x, out.z), floorY: fy }, pivot: { x: r.x + out.x * 0.3, z: r.z + out.z * 0.3 }, stand, enter: 0.35,
      prompt: () => ({ label: bed ? 'Crawl out' : 'Come out', sub: knew.length ? 'it saw you go in…' : (c.touch ? 'or move the stick' : 'or just walk out'), go: () => c.leave('use') }),
      update(dt) { t += dt; if ((statT -= dt) <= 0) { statT = 0.3; hideStatus(); } },
      onLeave() { if (done) return; done = true; ignore('hide', false); viewClose(); if (!bed) c.sound('r/door_open', door, { n: 3, gain: 0.35, ref: 2 }); else c.sound('r/rummage', door, { n: 29, gain: 0.3 }); },
    });
    ignore('hide', true);
    if (!bed) c.later(() => c.sound('r/door_close', door, { n: 6, gain: 0.3, ref: 2, rate: 1.2 }), 0.3); else c.sound('r/rummage', door, { n: 29, gain: 0.35 });
    c.noise(door, 2);
    const cls = 'hide ' + (bed ? 'bed' : r.kind === 'locker' ? 'locker' : 'closet');
    c.later(() => {
      if (done) return;
      const v = viewOpen({ cls, html: '<div class="slats"></div><div class="st"></div><button class="x" aria-label="Come out">✕</button>', yaw: Math.atan2(out.x, out.z), pitch: bed ? 0.02 : -0.08, hide: true, minP: bed ? -0.15 : -0.6, maxP: bed ? 0.2 : 0.35, fov: bed ? 70 : 64, sens: 0.8,
        exit: () => c.leave('use'),
        update(dt, v) {
          const base = Math.atan2(out.x, out.z); v.yaw = base + clamp(wrapPi(v.yaw - base), -1.0, 1.0);
          v.pos.set(r.x + out.x * 0.05, fy + (bed ? 0.17 : 1.6), r.z + out.z * 0.05); v.look.copy(v.pos).addScaledVector(dirOf(v.yaw, v.pitch), 5);
        } });
      void v; hideStatus();
    }, 0.32);
    if (knew.length) c.later(() => c.think('It saw me get in. Oh no. Oh no.', 2.5), 0.8);
    else if (G.phase === 'outbreak') c.later(() => c.think(pick(['Don\'t breathe. Don\'t move.', 'Quiet. Quiet...', 'Wait for them to go.']), 2.4), 1);
    function hideStatus() {
      if (!viewEl) return; const el = viewEl.querySelector('.st'); if (!el) return;
      const Z = ZA().Z; let n = 0; if (Z) for (const u of Z.list) if (u.alive && u.s && u.s.pos.distanceTo(S.pos) < 9) n++;
      el.innerHTML = G.phase !== 'outbreak' ? 'Hidden' : n ? `Hidden · <b>${n}</b> close by` : 'Hidden · nothing close';
    }
  }

  // ================================================================ 52 · BARRICADE A DOOR (a heavy dresser shoved against it)
  let DR = null;
  function dresserKit() {
    if (DR) return DR;
    const K = A.world && A.world.kit, M = (K && K.MAT) || {};
    const wood = M.walnut || new THREE.MeshStandardMaterial({ color: 0x6a4428, roughness: 0.6 }), dark = M.darkWood || M.cabinet || wood;
    const body = mergeGeometries([new THREE.BoxGeometry(1.0, 1.02, 0.44).translate(0, 0.51 + 0.06, 0), new THREE.BoxGeometry(1.05, 0.035, 0.48).translate(0, 1.1, 0),
      ...[-0.44, 0.44].map(x => new THREE.BoxGeometry(0.06, 0.06, 0.4).translate(x, 0.03, 0))].map(g => g.toNonIndexed()));
    const fronts = mergeGeometries([0.24, 0.57, 0.9].map(y => new THREE.BoxGeometry(0.92, 0.29, 0.025).translate(0, y, 0.228).toNonIndexed()));
    const knobs = mergeGeometries([0.24, 0.57, 0.9].flatMap(y => [-0.25, 0.25].map(x => new THREE.SphereGeometry(0.022, 10, 8).translate(x, y, 0.255).toNonIndexed())));
    for (const g of [body, fronts, knobs]) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    DR = { body, fronts, knobs, wood, dark, brass: new THREE.MeshStandardMaterial({ color: 0xb08a3e, roughness: 0.35, metalness: 0.8 }) };
    return DR;
  }
  function makeDresser() { const K = dresserKit(), g = new THREE.Group(); for (const [geo, m] of [[K.body, K.wood], [K.fronts, K.dark], [K.knobs, K.brass]]) { const ms = new THREE.Mesh(geo, m); ms.castShadow = true; ms.receiveShadow = true; g.add(ms); } A.scene.add(g); return g; }
  const BARS = [];   // { D, g, box, hp, st }
  A.registerPose('mo_push', { enter: 0.3, exit: 0.35,
    start(Z) { Z.S.play('Push', { loop: true, rate: 0.85, fade: 0.25 }); }, end(Z) { if (Z.S.act === 'Push') Z.S.stopAct(0.3); },
    apply(S, e, Z) { const f = Z.opt.follow && Z.opt.follow(); if (f) { S.pos.x = f.x; S.pos.z = f.z; } } });
  A.registerSpot({
    id: 'more.barricade', map: '*', radius: 1.5, los: false,
    where: W => (W.doors || []).filter(D => D.house && !D.interior).map(D => {
      let n = null; for (const sd of [1, -1]) { const nx = Math.sin(D.yaw) * sd, nz = Math.cos(D.yaw) * sd; if (W.houseAt && W.houseAt(D.x + nx * 0.8, D.z + nz * 0.8, 0.5) === D.house && W.houseAt(D.x - nx * 0.8, D.z - nz * 0.8, 0.5) !== D.house) { n = V(nx, 0, nz); break; } }
      if (!n) return null;
      const fy = D.pivot ? D.pivot.position.y : 0;
      return { x: D.x + n.x * 0.5, z: D.z + n.z * 0.5, y: 0.7, yaw: Math.atan2(-n.x, -n.z), floorY: fy, D, n };
    }).filter(Boolean),
    label: c => c.state.bar ? 'Drag the dresser away' : 'Barricade the door',
    sub: c => c.state.bar ? 'clear the way out' : 'shove a dresser against it — they\'ll need ages to break in',
    canUse(G, P, c) {
      const D = c.rec.D, S = c.S, W = A.world; if (D.broken || c.state.busy) return false;
      if (W.houseAt && W.houseAt(S.pos.x, S.pos.z, (S.gy || 0) + 0.5) !== D.house) return false;
      if (!c.state.bar && (D.want > 0.5 || (D.open || 0) > 0.08)) return 'Close the door first.';
      return true;
    },
    use(c) { if (c.state.bar) unbar(c); else bar(c); },
    reset(I) { if (I.state.bar) { const B = I.state.bar; B.g.removeFromParent(); if (B.box) { B.box.off = true; try { A.world.moveBox(B.box, B.box.x, B.box.z, B.box.yaw); } catch { } } const i = BARS.indexOf(B); if (i >= 0) BARS.splice(i, 1); } },
  });
  function slide(c, B, from, to, onDone) {
    const S = c.S, D = B.D, n = c.rec.n, yaw = Math.atan2(n.x, n.z), dur = 1.9; let t = 0, sT = 0, fin = false;
    const pos = V(), follow = { x: S.pos.x, z: S.pos.z }, x0 = S.pos.x, z0 = S.pos.z;
    const place = k => { pos.lerpVectors(from, to, ease(k)); B.g.position.copy(pos); B.g.rotation.y = yaw + Math.sin(k * Math.PI * 3) * 0.03 * (1 - k); };
    const finish = () => { if (fin) return; fin = true; place(1); onDone(); };
    place(0);
    c.pose('mo_push', {
      at: { x: S.pos.x, z: S.pos.z, y: 1, yaw: B.out ? Math.atan2(-n.x, -n.z) : Math.atan2(-n.x, -n.z), floorY: S.gy || 0 }, pivot: { x: S.pos.x, z: S.pos.z }, stand: follow,
      follow: () => follow,
      prompt: () => ({ label: 'Pushing…', sub: 'heavy', go: () => { } }),
      update(dt, h) {
        t += dt; const k = clamp(t / dur, 0, 1); place(k);
        const f0 = ease(t / 0.4); follow.x = lerp(x0, pos.x + n.x * 0.62, f0); follow.z = lerp(z0, pos.z + n.z * 0.62, f0);
        if ((sT -= dt) <= 0) { sT = 0.62; c.sound('act/m_scrape', pos, { n: 6, gain: 0.85, ref: 2.5 }); c.noise(pos, 7); }
        if (k >= 1 && !fin) { finish(); c.later(() => c.leave('use'), 0.15); }
      },
      onLeave() { finish(); },
    });
    void D;
  }
  function bar(c) {
    const D = c.rec.D, n = c.rec.n, st = c.state, side = V(n.z, 0, -n.x);
    const B = { D, g: makeDresser(), box: null, hp: 420, st };
    st.busy = true;
    const to = V(D.x + n.x * 0.29, c.rec.floorY, D.z + n.z * 0.29), from = to.clone().addScaledVector(n, 1.0).addScaledVector(side, 0.45);
    c.face(D.x, D.z);
    slide(c, B, from, to, () => {
      st.busy = false; if (st.bar) return; st.bar = B; BARS.push(B);
      const W = A.world; B.box = W.solid(to.x, to.z, 0.52, 0.24, Math.atan2(n.x, n.z), c.rec.floorY + 1.12, 'wood', c.rec.floorY);
      try { W.moveBox(B.box, B.box.x, B.box.z, B.box.yaw); } catch (e) { console.error('[act] barricade', e); }
      D.hp += B.hp; c.sound('r/bodyfall_3', to, { gain: 0.5, rate: 0.75, ref: 2 }); c.noise(to, 9);
      c.toast('Door barricaded — it\'ll hold a lot longer', 'good');
    });
  }
  function unbar(c) {
    const B = c.state.bar, D = B.D, n = c.rec.n, st = c.state, side = V(n.z, 0, -n.x); if (!B) return;
    st.busy = true; B.out = true;
    if (B.box) { B.box.off = true; try { A.world.moveBox(B.box, B.box.x, B.box.z, B.box.yaw); } catch { } }
    const from = B.g.position.clone(), to = from.clone().addScaledVector(n, 0.55).addScaledVector(side, 0.95);
    slide(c, B, from, to, () => { st.busy = false; st.bar = null; const i = BARS.indexOf(B); if (i >= 0) BARS.splice(i, 1); D.hp = Math.max(20, Math.min(D.maxHp || 140, D.hp - B.hp)); c.later(() => B.g.removeFromParent(), 20); });
  }
  // a barricaded door won't open; a door the dead break down throws the dresser over
  let barT = 0;
  A.tick(dt => {
    if (!BARS.length) return true;
    for (const B of [...BARS]) {
      const D = B.D;
      if (D.broken) {
        BARS.splice(BARS.indexOf(B), 1); B.st.bar = null;
        if (B.box) { B.box.off = true; try { A.world.moveBox(B.box, B.box.x, B.box.z, B.box.yaw); } catch { } }
        B.g.rotation.x = -1.35; B.g.position.y += 0.05; A.sound('r/wood_break', B.g.position, { n: 6, gain: 0.9 });
        continue;
      }
      if (D.want > 0.5 && !(B.st.busy)) { A.world.setDoor(D, false); if ((barT -= dt) <= 0) { barT = 3; A.think('It won\'t open — the dresser\'s against it.', 2.2); } }
    }
    if (barT > 0) barT -= dt;
    return true;
  });

  // ================================================================ 53 · SPRAY PAINT (a tag on an outside wall: pick it, then spray it)
  function sprayPlaces(W) {
    const out = [], o = V(), d = V(), H = W.houses || [];
    for (const h of H) {
      if (out.length > 60) break;
      for (const sd of [1, -1]) {
        const a = (h.yaw || 0) + Math.PI / 2 * sd; d.set(Math.sin(a), 0, Math.cos(a));   // its side walls
        o.set(h.x, 1.45, h.z); const hin = W.ray(o, d, 25, true); if (!hin) continue;
        o.set(h.x + d.x * (hin.t + 1.4), 1.45, h.z + d.z * (hin.t + 1.4)); d.negate();
        const hit = W.ray(o, d, 1.5, true); d.negate(); if (!hit || !hit.box || hit.t < 0.2) continue;
        const sx = o.x - d.x * hit.t, sz = o.z - d.z * hit.t;   // the outer face of the wall
        const ex = sx + d.x * 0.85, ez = sz + d.z * 0.85;       // where you stand
        if (W.walkable && !W.walkable(ex, ez)) continue;
        if (W.houseAt && W.houseAt(ex, ez, 0.5)) continue;
        if ((W.doors || []).some(D => Math.hypot(D.x - sx, D.z - sz) < 1.7)) continue;
        if ((W.boxes || []).some(b => b.window && Math.hypot(b.x - sx, b.z - sz) < b.hx + 0.75)) continue;
        if (!A.spaceFree(sx + d.x * 0.3, sz + d.z * 0.3, 0.9)) continue;
        out.push({ x: sx + d.x * 0.06, z: sz + d.z * 0.06, y: 1.45, yaw: Math.atan2(-d.x, -d.z), floorY: 0, n: d.clone(), wx: sx, wz: sz });
        break;
      }
    }
    return out;
  }
  const SPRAY_COLORS = ['#e0242c', '#141414', '#f4f1ea', '#ffd21f', '#4cd137', '#2f8cff', '#ff5ec4'];
  const STENCILS = [['smile', '😀'], ['heart', '❤'], ['star', '★'], ['skull', '☠'], ['arrow', '➜'], ['za', 'ZA'], ['name', 'Aa'], ['draw', '✎']];
  function drawTag(g, kind, col, Sz, strokes, name) {
    g.save(); g.clearRect(0, 0, Sz, Sz);
    g.strokeStyle = col; g.fillStyle = col; g.lineCap = 'round'; g.lineJoin = 'round'; g.shadowColor = col; g.shadowBlur = Sz * 0.03;
    const c = Sz / 2, L = w => { g.lineWidth = Sz * w; };
    if (kind === 'smile') { L(0.05); g.beginPath(); g.arc(c, c, Sz * 0.36, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(c - Sz * 0.13, c - Sz * 0.08, Sz * 0.04, 0, 7); g.arc(c + Sz * 0.13, c - Sz * 0.08, Sz * 0.04, 0, 7); g.fill(); g.beginPath(); g.arc(c, c + Sz * 0.02, Sz * 0.2, 0.2, Math.PI - 0.2); g.stroke(); }
    else if (kind === 'heart') { L(0.05); g.beginPath(); g.moveTo(c, Sz * 0.8); g.bezierCurveTo(Sz * 0.05, Sz * 0.5, Sz * 0.2, Sz * 0.1, c, Sz * 0.32); g.bezierCurveTo(Sz * 0.8, Sz * 0.1, Sz * 0.95, Sz * 0.5, c, Sz * 0.8); g.globalAlpha = 0.85; g.fill(); g.globalAlpha = 1; g.stroke(); }
    else if (kind === 'star') { L(0.045); g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? Sz * 0.16 : Sz * 0.4; g.lineTo(c + Math.cos(a) * r, c + 0.03 * Sz + Math.sin(a) * r); } g.closePath(); g.stroke(); }
    else if (kind === 'skull') { L(0.04); g.beginPath(); g.arc(c, c - Sz * 0.06, Sz * 0.28, Math.PI * 0.85, Math.PI * 2.15); g.lineTo(c + Sz * 0.16, c + Sz * 0.3); g.lineTo(c - Sz * 0.16, c + Sz * 0.3); g.closePath(); g.stroke(); g.beginPath(); g.arc(c - Sz * 0.11, c - Sz * 0.04, Sz * 0.07, 0, 7); g.arc(c + Sz * 0.11, c - Sz * 0.04, Sz * 0.07, 0, 7); g.fill(); for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(c + i * Sz * 0.07, c + Sz * 0.18); g.lineTo(c + i * Sz * 0.07, c + Sz * 0.3); g.stroke(); } }
    else if (kind === 'arrow') { L(0.07); g.beginPath(); g.moveTo(Sz * 0.12, c); g.lineTo(Sz * 0.82, c); g.moveTo(Sz * 0.6, c - Sz * 0.2); g.lineTo(Sz * 0.84, c); g.lineTo(Sz * 0.6, c + Sz * 0.2); g.stroke(); }
    else if (kind === 'za' || kind === 'name') { const t = kind === 'za' ? 'ZA' : String(name || 'SAM').toUpperCase().slice(0, 8); g.font = `900 ${Math.round(Sz * (t.length > 4 ? 0.9 / t.length * 1.6 : 0.42))}px Impact, 'Arial Black', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.save(); g.translate(c, c); g.rotate(-0.12); g.lineWidth = Sz * 0.018; g.fillText(t, 0, 0); g.globalAlpha = 0.9; g.strokeStyle = 'rgba(0,0,0,.6)'; g.shadowBlur = 0; g.strokeText(t, 0, 0); g.restore(); }
    else if (kind === 'draw') { L(0.045); for (const s of strokes || []) { g.beginPath(); s.forEach(([x, y], i) => i ? g.lineTo(x * Sz, y * Sz) : g.moveTo(x * Sz, y * Sz)); if (s.length === 1) g.lineTo(s[0][0] * Sz + 0.5, s[0][1] * Sz); g.stroke(); } }
    // overspray: a mist of fine drops round the edges of the paint
    g.shadowBlur = 0; const img = g.getImageData(0, 0, Sz, Sz).data; g.globalAlpha = 0.55;
    for (let i = 0; i < Sz * 5; i++) { const x = Math.random() * Sz | 0, y = Math.random() * Sz | 0; if (img[(y * Sz + x) * 4 + 3] > 40) { g.beginPath(); g.arc(x + (Math.random() - 0.5) * Sz * 0.05, y + (Math.random() - 0.5) * Sz * 0.05, Math.random() * Sz * 0.005 + 0.4, 0, 7); g.fill(); } }
    g.globalAlpha = 1;
    if (kind !== 'draw' && Math.random() < 0.7) { L(0.008); const x = c + (Math.random() - 0.5) * Sz * 0.3; g.beginPath(); g.moveTo(x, Sz * 0.78); g.lineTo(x, Sz * (0.86 + Math.random() * 0.1)); g.stroke(); }   // a drip
    g.restore();
  }
  A.registerSpot({
    id: 'more.spray', map: '*', radius: 1.7, los: false,
    where: W => sprayPlaces(W),
    label: c => c.state.decal ? 'Spray over your tag' : 'Spray-paint a tag', sub: 'your mark on the wall — pick one or draw your own',
    canUse(G, P, c) { const S = c.S; eV.set(S.pos.x, (S.gy || 0) + 1.45, S.pos.z); pV.set(c.rec.wx + c.rec.n.x * 0.3, 1.45, c.rec.wz + c.rec.n.z * 0.3); return !A.world.los || A.world.los(eV, pV); },
    async use(c) {
      const r = c.rec; let kind = 'smile', col = SPRAY_COLORS[0]; const strokes = []; const name = c.G.pname || (c.G.who && c.G.who.name) || 'SAM';
      c.face(r.wx, r.wz);
      const res = await c.minigame(h => {
        h.title('Spray paint');
        const cv = h.canvas(260, 190), g = cv.getContext('2d'), tag = document.createElement('canvas'); tag.width = tag.height = 256; const tg = tag.getContext('2d');
        const paint = () => { const w = 260, hh = 190; g.fillStyle = '#8d8579'; g.fillRect(0, 0, w, hh); g.fillStyle = 'rgba(0,0,0,.07)'; for (let y = 0; y < hh; y += 16) for (let x = (y / 16 % 2) * 20; x < w; x += 40) g.fillRect(x, y, 38, 14); drawTag(tg, kind, col, 256, strokes, name); g.drawImage(tag, (w - 180) / 2, (hh - 180) / 2, 180, 180); if (kind === 'draw' && !strokes.length) { g.fillStyle = 'rgba(255,255,255,.8)'; g.font = '15px Oswald, sans-serif'; g.textAlign = 'center'; g.fillText('draw here with your finger / mouse', w / 2, hh / 2); } };
        const row1 = document.createElement('div'); row1.className = 'moRow'; const row2 = document.createElement('div'); row2.className = 'moRow'; const row3 = document.createElement('div'); row3.className = 'moRow';
        const sel = (row, el) => { for (const b of row.children) b.classList.toggle('on', b === el); };
        for (const [k, ic] of STENCILS) { const b = h.button(ic, () => { kind = k; sel(row1, b); paint(); }); if (k === kind) b.classList.add('on'); b.title = k; row1.appendChild(b); }
        for (const cl of SPRAY_COLORS) { const b = h.button('', () => { col = cl; sel(row2, b); paint(); }, 'sw'); b.style.background = cl; if (cl === col) b.classList.add('on'); row2.appendChild(b); }
        row3.appendChild(h.button('Clear', () => { strokes.length = 0; paint(); })); row3.appendChild(h.button('Spray it!', () => h.close({ kind, col, strokes: strokes.map(s => s.slice()) }), 'go'));
        h.el.appendChild(row1); h.el.appendChild(row2); h.el.appendChild(row3);
        // freehand on the preview (only the middle 180 px square is the wall you paint)
        let cur = null; const pt = e => { const R = cv.getBoundingClientRect(), x = (e.clientX - R.left) / R.width * 260, y = (e.clientY - R.top) / R.height * 190; return [clamp((x - 40) / 180, 0, 1), clamp((y - 5) / 180, 0, 1)]; };
        cv.addEventListener('pointerdown', e => { if (kind !== 'draw') { kind = 'draw'; sel(row1, row1.lastChild); } cur = [pt(e)]; strokes.push(cur); try { cv.setPointerCapture(e.pointerId); } catch { } paint(); e.preventDefault(); });
        cv.addEventListener('pointermove', e => { if (!cur) return; cur.push(pt(e)); paint(); });
        cv.addEventListener('pointerup', () => { cur = null; });
        h.foot(c.touch ? 'Pick a picture and a colour — or tap ✎ and draw.' : 'Pick a picture and a colour — or pick ✎ and draw with the mouse.');
        paint();
      }, { title: 'Spray paint' });
      if (!res) return;
      sprayWall(c, res, name);
    },
    reset(I) { if (I.state.decal) { I.state.decal.removeFromParent(); I.state.decal.material.map.dispose(); I.state.decal.material.dispose(); } },
  });
  function sprayWall(c, res, name) {
    const r = c.rec, S = c.S, st = c.state, n = r.n, side = V(n.z, 0, -n.x);
    const art = document.createElement('canvas'); art.width = art.height = 256; drawTag(art.getContext('2d'), res.kind, res.col, 256, res.strokes, name);
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d');
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -3 });
    if (st.decal) { st.decal.removeFromParent(); st.decal.material.map.dispose(); st.decal.material.dispose(); }
    const m = new THREE.Mesh(shardKit().plane, mat); m.scale.set(1.05, 1.05, 1); m.position.set(r.wx + n.x * 0.014, r.floorY + 1.45, r.wz + n.z * 0.014); m.rotation.y = Math.atan2(n.x, n.z); m.renderOrder = 2; A.scene.add(m); st.decal = m;
    const dur = 2.3; let t = 0, hT = 0, lastK = -1; const hand = V(), wall = V(r.wx + n.x * 0.2, r.floorY + 1.45, r.wz + n.z * 0.2);
    c.pose('stand', {
      at: { x: S.pos.x, z: S.pos.z, y: 1.45, yaw: Math.atan2(-n.x, -n.z), floorY: S.gy || 0 }, pivot: { x: S.pos.x, z: S.pos.z }, stand: { x: S.pos.x, z: S.pos.z },
      prompt: () => ({ label: 'Spraying…', sub: c.touch ? 'move to stop' : 'walk off to stop', go: () => { } }),
      update(dt) {
        t += dt; const k = clamp(t / dur, 0, 1);
        // the paint goes on in sweeps, left to right, as the can passes over it
        if (k - lastK > 0.04 || k >= 1) { lastK = k; g.clearRect(0, 0, 256, 256); g.save(); g.beginPath(); g.rect(0, 0, 256 * Math.min(1, k * 1.08), 256); g.clip(); g.drawImage(art, 0, 0); g.restore(); tex.needsUpdate = true; }
        if ((hT -= dt) <= 0 && k < 1) { hT = 0.7; c.sound('act/m_hiss', wall, { n: 3, gain: 0.7, ref: 1.6 }); c.noise(wall, 3); }
        if (k >= 1 && t > dur + 0.3) c.leave('use');
      },
      onLeave() { g.clearRect(0, 0, 256, 256); g.drawImage(art, 0, 0); tex.needsUpdate = true; c.hands(1, null); },
    });
    c.hands(1, out => { const k = clamp(t / dur, 0, 1); out.copy(wall).addScaledVector(side, (k - 0.5) * 0.8).addScaledVector(UP, Math.sin(k * Math.PI * 7) * 0.22); hand.copy(out); return true; }, { inT: 0.3, hold: Infinity, out: 0.35, curl: 0.95 });
    c.later(() => c.think(pick(['There. Somebody was here.', 'Nice.', 'If anybody finds this — I was here.']), 2.4), dur + 0.5);
  }

  // ================================================================ 54 · THE PHONE CAMERA → Photos (and selfies)
  const PHOTOS = [];
  try { if (!NOSAVE) { const s = JSON.parse(localStorage.getItem('zapoc.photos') || '[]'); if (Array.isArray(s)) PHOTOS.push(...s.slice(0, 24)); } } catch { }
  const savePhotos = () => { if (NOSAVE) return; for (let n = PHOTOS.length; n >= 0; n--) { try { localStorage.setItem('zapoc.photos', JSON.stringify(PHOTOS.slice(0, n))); return; } catch { } } };
  let galSel = -1;
  const MAPN = { maple: 'Maple Hollow', desert: 'Arroyo Seco', prison: 'the prison', jungle: 'Rio Verde', stadium: 'the stadium' };
  window.ZA_CAM = {
    html() {
      if (galSel >= 0 && PHOTOS[galSel]) { const p = PHOTOS[galSel]; return `<div class="mocam"><img class="big" src="${p.url}" alt="photo"><div class="cap">${esc(p.cap || '')}</div><div class="row"><button data-mo="back">‹ Photos</button><button data-mo="del">🗑 Delete</button></div></div>`; }
      return `<div class="mocam"><div class="row"><button class="go" data-mo="open">📷 Camera</button><button data-mo="selfie">🤳 Selfie</button></div>`
        + (PHOTOS.length ? `<div class="gal">${PHOTOS.map((p, i) => `<button data-ph="${i}" style="background-image:url('${p.url}')" aria-label="photo ${i + 1}"></button>`).join('')}</div>` : '<small>No photos yet. Open the camera and take one!</small>') + '</div>';
    },
    wire(el, api) {
      const on = (sel, fn) => { for (const b of el.querySelectorAll(sel)) b.onclick = e => { e.preventDefault(); fn(b); }; };
      on('[data-mo=open]', () => { api.close(); setTimeout(() => startCamera(false), 60); });
      on('[data-mo=selfie]', () => { api.close(); setTimeout(() => startCamera(true), 60); });
      on('[data-ph]', b => { galSel = +b.dataset.ph; api.render(); });
      on('[data-mo=back]', () => { galSel = -1; api.render(); });
      on('[data-mo=del]', () => { if (galSel >= 0) { PHOTOS.splice(galSel, 1); savePhotos(); } galSel = -1; api.render(); });
    },
    get photos() { return PHOTOS; },
  };
  let PHONE = null;
  function phoneMesh() {
    if (PHONE && PHONE.parent) return PHONE;
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.148, 0.008), new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.3, metalness: 0.6 }));
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.066, 0.14), new THREE.MeshStandardMaterial({ color: 0x0a0c10, emissive: 0x3a5a8a, emissiveIntensity: 0.6, roughness: 0.1 })); scr.position.z = -0.0042; scr.rotation.y = Math.PI;
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.004, 12).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.1, metalness: 0.8 })); lens.position.set(0.022, 0.058, 0.0055);
    g.add(body, scr, lens); A.scene.add(g); PHONE = g; return g;
  }
  A.registerPose('mo_phone', { enter: 0.35, exit: 0.3, apply(S, e, Z) { axes(Z.yaw); if (Z.opt.selfie && Z.opt.selfie()) { addTurn(S.B.Neck, lf, -0.08 * e); addTurn(S.B.Neck, fw, -0.08 * e); } } });
  function startCamera(selfie0) {
    run(c => {
      const S = c.S, G = c.G; let selfie = !!selfie0, done = false, zoom = 1;
      const head = V(), ph = V(), tgt = V(), pq = new THREE.Quaternion(), m4 = new THREE.Matrix4(), xA = V(), yA = V(), zA = V();
      const pm = phoneMesh(); pm.visible = true;
      const bodyYaw = S.yaw;
      const leave = () => c.leave('use');
      const phonePos = out => {   // where the phone is: up in front of your face, or out at arm's length for a selfie
        axes(bodyYaw); bp(S, 'Head', head);
        if (selfie) out.copy(head).addScaledVector(fw, 0.52).addScaledVector(UP, 0.08).addScaledVector(lf, -0.16);
        else out.copy(head).addScaledVector(fw, 0.3).addScaledVector(UP, -0.06);
        return out;
      };
      c.pose('mo_phone', {
        at: { x: S.pos.x, z: S.pos.z, y: 1.5, yaw: bodyYaw, floorY: S.gy || 0 }, pivot: { x: S.pos.x, z: S.pos.z }, stand: { x: S.pos.x, z: S.pos.z }, selfie: () => selfie,
        prompt: () => ({ label: 'Take a photo', sub: c.touch ? 'tap the white button · ✕ when done' : 'E / click to take it · X selfie · Esc when done', go: snap }),
        update() {
          phonePos(ph);
          // the phone faces the way it shoots: its back (the lens) toward the view, the screen toward you
          bp(S, 'Head', head); zA.subVectors(selfie ? head : ph.clone().addScaledVector(dirOf(VIEW ? VIEW.yaw : bodyYaw, VIEW ? VIEW.pitch : 0), 1), ph).normalize();
          xA.crossVectors(UP, zA).normalize(); yA.crossVectors(zA, xA); m4.makeBasis(xA, yA, zA); pq.setFromRotationMatrix(m4);
          pm.position.copy(ph); pm.quaternion.copy(pq);
        },
        onLeave() { if (done) return; done = true; viewClose(); pm.visible = false; c.hands(1, null); c.hands(-1, null); },
      });
      const grip = sd => out => { phonePos(out); axes(bodyYaw); out.addScaledVector(lf, selfie ? (sd > 0 ? 0 : 0.2) : -sd * 0.045).addScaledVector(UP, -0.05); return true; };
      c.hands(1, grip(1), { inT: 0.3, hold: Infinity, out: 0.3, curl: 0.75 });
      c.hands(-1, grip(-1), { inT: 0.3, hold: Infinity, out: 0.3, curl: 0.75 });
      if (selfie) c.hands(-1, null);
      function setSelfie(on) {
        selfie = on; if (selfie) c.hands(-1, null); else c.hands(-1, grip(-1), { inT: 0.3, hold: Infinity, out: 0.3, curl: 0.75 });
        if (VIEW) { VIEW.yaw = selfie ? bodyYaw + Math.PI : bodyYaw; VIEW.pitch = selfie ? -0.12 : 0; VIEW.hide = !selfie; VIEW.minP = selfie ? -0.5 : -0.9; }
        if (viewEl) { const m = viewEl.querySelector('.mode'); if (m) m.textContent = selfie ? 'SELFIE' : 'PHOTO'; }
        c.SND.phoneTap && c.SND.phoneTap();
      }
      function snap() {
        if (!VIEW || done) return;
        const url = capture(); if (!url) { c.toast('The camera won\'t focus. Try again.', 'warn'); return; }
        const cap = photoCaption(VIEW, selfie);
        PHOTOS.unshift({ url, t: Date.now(), cap }); if (PHOTOS.length > 24) PHOTOS.length = 24; savePhotos();
        c.sound('act/m_shutter', at3(S, 1.5), { n: 3, gain: 0.8, ref: 2, vary: 0 });
        if (viewEl) { const f = viewEl.querySelector('.flash'); if (f) { f.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on'))); } const th = viewEl.querySelector('.thumb'); if (th) th.style.backgroundImage = `url('${url}')`; }
        c.toast('Saved to Photos' + (cap ? ' — ' + cap : ''), 'good'); c.noise(at3(S), 1.5);
        if (window.ZA && ZA().STATS && ZA().STATS.event) try { ZA().STATS.event('photo', { selfie }); } catch { }
      }
      c.later(() => {
        if (done) return;
        const html = `<div class="grid"></div><div class="mode">${selfie ? 'SELFIE' : 'PHOTO'}</div><div class="flash"></div><div class="hint">${c.touch ? 'drag to aim · tap anywhere or the button to shoot' : 'drag / arrows to aim · click or E to shoot · X selfie · Esc done'}</div><div class="bar"><button class="thumb" aria-label="Photos"></button><button class="shut" aria-label="Take photo"></button><button class="flip" aria-label="Selfie">⟲</button></div><button class="x" aria-label="Done">✕</button>`;
        viewOpen({ cls: 'cam', html, yaw: selfie ? bodyYaw + Math.PI : bodyYaw, pitch: selfie ? -0.12 : 0, hide: !selfie, fov: 52, minP: -0.9, maxP: 0.8,
          exit: leave, onTap: snap, keys: { KeyE: snap, KeyX: () => setSelfie(!selfie) },
          onWheel: dy => { zoom = clamp(zoom * (dy > 0 ? 0.9 : 1.1), 1, 3); },
          update(dt, v) {
            if (selfie) {   // orbit round your face, at arm's length
              const base = bodyYaw + Math.PI; v.yaw = base + clamp(wrapPi(v.yaw - base), -0.75, 0.75); v.pitch = clamp(v.pitch, -0.5, 0.35);
              bp(S, 'Head', head); const back = dirOf(v.yaw, v.pitch).clone().negate(); v.pos.copy(head).addScaledVector(back, 0.55).addScaledVector(UP, 0.04); v.look.copy(head).addScaledVector(UP, -0.03); v.fov = 64;
            } else { phonePos(ph); v.pos.copy(ph); v.look.copy(ph).addScaledVector(dirOf(v.yaw, v.pitch), 10); v.fov = 52 / zoom; }
          } });
        const el = viewEl; if (!el) return;
        const tap = (sel, fn) => { const b = el.querySelector(sel); if (!b) return; const go = e => { e.preventDefault(); e.stopPropagation(); fn(); }; b.addEventListener('click', go); b.addEventListener('touchend', go, { passive: false }); };
        tap('.shut', snap); tap('.flip', () => setSelfie(!selfie)); tap('.thumb', () => { leave(); setTimeout(() => { galSel = PHOTOS.length ? 0 : -1; const ev = new KeyboardEvent('keydown', { code: 'KeyT', key: 't', bubbles: true }); dispatchEvent(ev); }, 450); });
        if (PHOTOS[0]) { const th = el.querySelector('.thumb'); if (th) th.style.backgroundImage = `url('${PHOTOS[0].url}')`; }
      }, 0.3);
      c.SND.phoneTap && c.SND.phoneTap();
    });
  }
  const capCv = document.createElement('canvas');
  function capture() {
    const Z = ZA(), r = Z.renderer; if (!r || !Z.render) return null;
    try {
      Z.render();   // a fresh frame through this view, then copy it before the browser clears it
      const src = r.domElement, w = 480, h = Math.max(1, Math.round(w * src.height / Math.max(1, src.width)));
      capCv.width = w; capCv.height = h; const g = capCv.getContext('2d'); g.drawImage(src, 0, 0, w, h);
      return capCv.toDataURL('image/jpeg', 0.8);
    } catch (e) { console.error('[act] photo', e); return null; }
  }
  function photoCaption(v, selfie) {
    const pr = new THREE.PerspectiveCamera(v.fov, innerWidth / innerHeight, 0.1, 300); pr.position.copy(v.pos); pr.lookAt(v.look); pr.updateMatrixWorld(true);
    const inShot = (p, far) => { mP.copy(p).project(pr); return mP.z < 1 && Math.abs(mP.x) < 0.9 && Math.abs(mP.y) < 0.9 && p.distanceTo(v.pos) < far && (!A.world.los || A.world.los(mE.copy(v.pos), p)); };
    let z = 0, ppl = 0; const Zs = ZA().Z, C = ZA().C;
    if (Zs) for (const u of Zs.list) if (u.alive && u.s && inShot(V(u.s.pos.x, (u.s.pos.y || 0) + 1.3, u.s.pos.z), 60)) z++;
    if (C && C.npcs) for (const u of C.npcs) if (u.alive && !u.gone && u.active && u.s && inShot(V(u.s.pos.x, (u.s.pos.y || 0) + 1.4, u.s.pos.z), 40)) ppl++;
    const where = MAPN[A.map] || '';
    if (selfie) return z ? `selfie with ${z === 1 ? 'one of the dead' : z + ' of the dead'} behind you!` : ppl ? `selfie with ${ppl === 1 ? 'a friend' : ppl + ' friends'}` : `selfie · ${where}`;
    return z ? `${z === 1 ? 'one of the dead' : z + ' of the dead'} · ${where}` : ppl ? `${ppl === 1 ? 'a neighbour' : ppl + ' people'} · ${where}` : where;
  }


  // ================================================================ [all] EVERYTHING RESPONDS — on every map, every one of a kind the same:
  // every person (talk · wave · ask for help · trade), every body (cover it with a sheet; its pockets are main.js's
  // search), every window (open · close · look out · smash), every curtain (draw · open), every light switch on a wall
  // (Maple's switch plates → common.js's 'switch' kind), every car (passenger door, horn, headlights, radio, glovebox).
  // Things that move or come and go (people, bodies, cars) get a few SLOTS: spots that sit on the nearest ones —
  // reassigned 4× a second from short lists (the people, the bodies, the cars), never a scan of the scene.
  const HIDE_AT = 9e4;
  const SLOTS = [];   // { id, n, find(S) → targets nearest first, place(I, t) → false to drop it }
  function slotSpot(def, n, find, place) {
    A.registerSpot({ los: false, ...def, where: () => Array.from({ length: n }, () => ({ x: HIDE_AT, z: HIDE_AT, y: 1, t: null })) });
    SLOTS.push({ id: def.id, n, find, place, insts: null });
  }
  const hideSlot = I => { I.rec.t = null; I.x = I.z = HIDE_AT; I.obj = null; };
  let slotT = 0;
  A.tick(dt => {
    const P = A.P, G = A.G; if (!P || !P.s || !A.world || !SLOTS.length) return true;
    const S = P.s, re = (slotT -= dt) <= 0; if (re) slotT = 0.25;
    for (const L of SLOTS) {
      if (re) {
        L.insts = A.find.spots(L.id);
        let tg = []; if (G.state === 'play' && P.alive) { try { tg = L.find(S) || []; } catch (e) { console.error('[act] slot ' + L.id, e); } }
        // [all-i] a slot keeps the same person / car while it's still in range (re-sorting by distance swapped them: aiming at Tess, the list said Megan)
        const left = tg.slice(); L.insts.forEach(I => { const j = I.rec.t ? left.indexOf(I.rec.t) : -1; if (j >= 0) left.splice(j, 1); else hideSlot(I); });
        L.insts.forEach(I => { if (!I.rec.t && left.length) I.rec.t = left.shift(); });
      }
      if (L.insts) for (const I of L.insts) if (I.rec.t) { let ok = true; try { ok = L.place(I, I.rec.t); } catch (e) { console.error('[act] slot ' + L.id, e); ok = false; } if (ok === false) hideSlot(I); }
    }
    if (re) sheetCheck();
    return true;
  });
  const nearest = (list, S, R, n, xz) => { const out = []; for (const t of list) { const p = xz(t); if (!p) continue; const d = Math.hypot(p.x - S.pos.x, p.z - S.pos.z); if (d < R) out.push([d, t]); } return out.sort((a, b) => a[0] - b[0]).slice(0, n).map(a => a[1]); };
  const driving = () => { const D = ZA().DRIVE; return !!(D && D.active && D.active()); };

  // ---------------------------------------------------------------- PEOPLE: talk · wave · ask for help · trade
  const npcOK = u => u && u.alive && !u.gone && u.active && u.s && u.st !== 'ko' && !u.hostile && !u.heli && !u.boarded;
  const sclOf = u => (typeof u.scl === 'number' && isFinite(u.scl) ? u.scl : u.scl && isFinite(u.scl.y) ? u.scl.y : 1);
  const npcName = u => { const PE = ZA().PEOPLE; try { if (PE && PE.firstOf) return PE.firstOf(u); } catch { } return u.name ? String(u.name).split(' ')[0] : 'them'; };
  const GIVES = [['bandage', 1], ['pills', 1], ['water', 1], ['bar', 1], ['battery', 2], ['ammo9', 6], ['soda', 1], ['apple', 2], ['beans', 1]];
  const WANTS = ['beans', 'soup', 'chips', 'bar', 'water', 'soda', 'juice', 'cereal', 'apple', 'bread', 'dates', 'bandage', 'battery', 'pills'];
  const itemName = id => (ITEMS[id] ? ITEMS[id].name : id);
  const itemIcon = id => (ITEMS[id] ? ITEMS[id].icon : '');
  slotSpot({
    id: 'more.npc', map: '*', radius: 2.0, bias: -0.02,   // ("Talk to …" is on the head; this is on the body, at the hands)
    label: c => 'Wave, ask or trade — ' + npcName(c.rec.t),
    sub: () => 'talk · wave · ask for help · trade',
    canUse: (G, P, c) => !!c.rec.t && npcOK(c.rec.t) && !driving() && G.state === 'play',
    use(c) { npcMenu(c, c.rec.t); },
  }, 4,
  S => { const C = ZA().C; return C && C.npcs ? nearest(C.npcs.filter(npcOK), S, 4.5, 4, u => u.s.pos) : []; },
  (I, u) => { if (!npcOK(u)) return false; I.x = u.s.pos.x; I.z = u.s.pos.z; I.floorY = u.s.gy || 0; I.y = 0.88 * sclOf(u); I.obj = null; });

  function npcMenu(c, u) {
    const nm = npcName(u), S = c.S, G = c.G;
    c.face(u.s.pos.x, u.s.pos.z); npcLook(u, S, 8);
    const traded = u._moTraded, offer = tradeOffer(u, G);
    const OPTS = [{ k: 'talk', i: '💬', n: 'Talk' }, { k: 'wave', i: '👋', n: 'Wave' }, { k: 'help', i: '🆘', n: 'Ask for help' }, { k: 'trade', i: '🤝', n: 'Trade' }];
    c.minigame(h => {
      h.title(nm);
      const menu = () => {
        h.el.innerHTML = ''; const row = document.createElement('div'); row.className = 'moRow moNpc';
        OPTS.forEach((o, i) => row.appendChild(h.button(`${c.touch ? '' : '<small>' + (i + 1) + '</small> '}${o.i} ${o.n}`, () => pickO(o.k))));
        h.el.appendChild(row); h.foot(c.touch ? 'Tap one' : '1 – 4, or Esc');
      };
      const pickO = k => {
        if (k !== 'trade') { h.close(k); return; }
        h.el.innerHTML = ''; const p = document.createElement('div'); p.className = 'moTrade';
        if (traded) p.innerHTML = `<p>“We already traded. Good luck out there.”</p>`;
        else if (u.distrust) p.innerHTML = `<p>“I'm not trading with you.”</p>`;
        else if (!offer) p.innerHTML = `<p>“You've got nothing I need. Food, water, bandages — come back with some.”</p>`;
        else p.innerHTML = `<p>“I'll give you <b>${itemIcon(offer.give[0])} ${offer.give[1] > 1 ? offer.give[1] + ' × ' : ''}${esc(itemName(offer.give[0]))}</b> for your <b>${itemIcon(offer.want)} ${esc(itemName(offer.want))}</b>.”</p>`;
        h.el.appendChild(p);
        const row = document.createElement('div'); row.className = 'moRow';
        if (offer && !traded && !u.distrust) row.appendChild(h.button('🤝 Deal', () => h.close('deal')));
        row.appendChild(h.button(offer && !traded && !u.distrust ? 'No thanks' : 'OK', () => h.close(offer && !traded && !u.distrust ? 'nodeal' : null)));
        h.el.appendChild(row); h.foot(c.touch ? '' : 'Enter: deal · Esc: no');
        tradeKeys = true;
      };
      let tradeKeys = false;
      h.onKey((code, down) => { if (!down) return; const m = /^(Digit|Numpad)([1-4])$/.exec(code); if (m && !tradeKeys) pickO(OPTS[+m[2] - 1].k); else if (tradeKeys && (code === 'Enter' || code === 'KeyE') && offer && !traded && !u.distrust) h.close('deal'); });
      menu();
    }, { title: nm }).then(r => {
      if (!r || !npcOK(u)) return;
      c.face(u.s.pos.x, u.s.pos.z); npcLook(u, S, 4);
      if (r === 'talk') { const t = ZA().talkTo; if (t) t(u); return; }
      if (r === 'wave') return npcWave(c, u);
      if (r === 'help') return npcHelp(c, u);
      if (r === 'deal') return npcTrade(c, u, offer);
      if (r === 'nodeal') { u.say && u.say(pick(['Suit yourself.', 'Your loss.', 'Fair enough.']), 2); npcPose(u, 'nod', 1); }
    });
  }
  function tradeOffer(u, G) {
    if (u._moTraded) return null;
    const have = WANTS.filter(id => (G.inv[id] || 0) > 0); if (!have.length) return null;
    const o = u._moOffer;
    if (o && have.includes(o.want)) return o;
    const want = have[(u.i * 5 + have.length) % have.length];
    const gives = GIVES.filter(g => g[0] !== want), give = gives[(u.i * 3 + 1) % gives.length];
    return (u._moOffer = { want, give });
  }
  const chest = (u, out = V()) => out.set(u.s.pos.x, (u.s.gy || 0) + 1.15 * sclOf(u), u.s.pos.z);
  function npcWave(c, u) {
    const S = c.S, G = c.G, t0 = G.t, calm = G.phase !== 'outbreak', nm = A.G.pname || '';
    c.hands(1, out => { axes(S.yaw); bp(S, 'RightArm', out); out.addScaledVector(UP, 0.44).addScaledVector(lf, -0.2 + Math.sin((G.t - t0) * 11) * 0.09).addScaledVector(fw, 0.1); return true; }, { inT: 0.25, hold: 1.3, out: 0.4, curl: 0.05 });
    c.later(() => voice(S, Math.random() < 0.5 ? 'hello' : 'hey', at3(S), { gain: 0.7, ref: 3 }), 0.15);
    c.noise(at3(S), 4);
    c.later(() => {
      if (!npcOK(u)) return; npcLook(u, S, 3);
      if (u.distrust) { npcPose(u, 'recoil', 1); u.say && u.say(pick(['Stay away from me.', 'Don\'t.']), 2.2); return; }
      npcPose(u, 'wave', 1.6);
      u.say && u.say(calm ? pick(['Hey!', 'Hi there!', nm ? `Hey, ${nm}!` : 'Hey you!', 'Hello!', 'Morning!']) : u.role === 'surv' ? pick(['Hey — you okay?', 'You\'re alive!', 'Hi. Stay quiet.']) : pick(['Shh! Hi. Quiet!', 'Not now!']), 2);
    }, 0.55);
  }
  const HELP_TIPS = {
    '*': ['Hide in a closet if they come. They lose you if they don\'t see you go in.', 'Shove a dresser against the door. Buys you minutes.', 'Kitchens and pantries — that\'s where the food is.', 'Bathroom cabinets. Bandages, pills.', 'Don\'t run if you don\'t have to. They hear everything.', 'Glovebox of a car — people leave all sorts in there.'],
    maple: ['The store on the corner has water and cans.', 'Dale\'s got that old truck. If anyone can get out, it\'s Dale.', 'The attics — pull the ladder down. Nobody looks up there.'],
    desert: ['The well still has water. Fill up before noon.', 'The café radio — someone keeps calling on it.'],
    prison: ['Keycards. Every door in this place wants a keycard.', 'The infirmary\'s got the good meds. If you can get in.', 'Stay off the yard at count.'],
    jungle: ['The lab has a radio. If it still works, we call for a ride.', 'Boil the river water. Or don\'t, and find out.'],
    stadium: ['The floodlights. If they\'re on, the helicopter can land.', 'The groundsman keeps his keys in the red cabinet.'],
  };
  function npcHelp(c, u) {
    const S = c.S, G = c.G, P = c.P, calm = G.phase !== 'outbreak';
    // palms up, both hands out a little: asking
    for (const sd of [1, -1]) c.hands(sd, out => { axes(S.yaw); bp(S, sd > 0 ? 'RightArm' : 'LeftArm', out); out.addScaledVector(fw, 0.34).addScaledVector(UP, -0.26).addScaledVector(lf, sd * 0.02); return true; }, { inT: 0.3, hold: 1.1, out: 0.4, curl: 0.1 });
    c.later(() => voice(S, 'hey', at3(S), { gain: 0.5, ref: 2.5 }), 0.1);
    c.later(() => {
      if (!npcOK(u) || !u.say) return; npcLook(u, S, 4);
      if (u.distrust) { npcPose(u, 'recoil', 1.2); u.say(pick(['Help YOU? After what you did?', 'Get away from me.']), 2.6); return; }
      const hurt = P.hp < (P.maxHp || 100) * 0.7;
      if (hurt && !u._moHealed) {   // patch you up: they hand you a bandage
        u._moHealed = true; npcPose(u, 'reachdown', 1.4); u.say(pick(['You\'re bleeding. Here — take this.', 'Hold still. Here, a bandage.']), 2.6);
        c.later(() => { c.hands(1, out => chest(u, out), { inT: 0.35, hold: 0.25, out: 0.35, curl: 0.9 }); c.later(() => { c.addItem('bandage', 1); c.toast('🩹 Bandage — from ' + npcName(u), 'good'); c.sound('r/rummage', c.pos(), { n: 29, gain: 0.25 }); }, 0.4); }, 0.6);
        return;
      }
      if (!calm && u.role === 'surv' && !u.tag) {   // a survivor sticks with you
        npcPose(u, 'nod', 1.2); u.say(pick(['Okay. I\'ll stick with you.', 'Alright — lead the way.', 'Together, then. Go.']), 2.6);
        u.tag = true; u.st = 'tag'; u.t = rnd(2, 4); u.path = null; u.enter = null; u.home = null; return;
      }
      if (!calm && u.role !== 'surv') { npcPose(u, 'recoil', 1.2); u.say(pick(['I can barely help myself!', 'Run! Just run!', 'Find somewhere to hide!']), 2.4); return; }
      if (!u._moGift && Math.random() < 0.5) {
        u._moGift = true; const g = pick([['water', 1], ['bar', 1], ['apple', 1]]); npcPose(u, 'reachdown', 1.2); u.say(pick(['Here, take this. You look like you need it.', 'Take it — I\'ve got more at home.']), 2.6);
        c.later(() => { c.hands(1, out => chest(u, out), { inT: 0.35, hold: 0.25, out: 0.35, curl: 0.9 }); c.later(() => { c.addItem(g[0], g[1]); c.toast(itemIcon(g[0]) + ' ' + itemName(g[0]) + ' — from ' + npcName(u), 'good'); }, 0.4); }, 0.6);
        return;
      }
      npcPose(u, 'nod', 1.2); u.say(pick([...(HELP_TIPS[c.map] || []), ...HELP_TIPS['*']]), 3.6);
    }, 0.7);
  }
  function npcTrade(c, u, o) {
    const G = c.G; if (!o || (G.inv[o.want] || 0) < 1) { c.think('I don\'t have it any more.', 2); return; }
    // hand it over: your hand to theirs, theirs back
    const toMe = V(); c.hands(1, out => chest(u, out).addScaledVector(toMe.set(c.S.pos.x - u.s.pos.x, 0, c.S.pos.z - u.s.pos.z).normalize(), 0.22), { inT: 0.35, hold: 0.3, out: 0.35, curl: 0.9 });
    npcPose(u, 'reachdown', 1.2);
    c.later(() => {
      if ((G.inv[o.want] || 0) < 1) return;
      G.inv[o.want]--; if (G.inv[o.want] <= 0) delete G.inv[o.want];
      c.addItem(o.give[0], o.give[1]); u._moTraded = true;
      c.sound('r/rummage', c.pos(), { n: 29, gain: 0.3 });
      c.toast(`Traded ${itemIcon(o.want)} ${itemName(o.want)} → ${itemIcon(o.give[0])} ${o.give[1] > 1 ? o.give[1] + ' × ' : ''}${itemName(o.give[0])}`, 'good');
      if (u.say) u.say(pick(['Deal. Pleasure doing business.', 'Thanks. Stay safe.', 'Good trade.']), 2.2);
      npcPose(u, 'nod', 1);
    }, 0.45);
  }

  // ---------------------------------------------------------------- BODIES: cover them with a sheet (their pockets: main.js "Search")
  const SHEETS = [];   // { c, m }
  let SHEETMAT = null;
  function sheetMat() {
    if (SHEETMAT) return SHEETMAT;
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
    g.fillStyle = '#e9e7e1'; g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 2) { g.fillStyle = `rgba(0,0,0,${0.025 + Math.random() * 0.03})`; g.fillRect(0, y, 128, 1); }
    for (let x = 0; x < 128; x += 2) { g.fillStyle = `rgba(255,255,255,${0.04 + Math.random() * 0.04})`; g.fillRect(x, 0, 1, 128); }
    for (let k = 0; k < 6; k++) { g.fillStyle = `rgba(120,20,14,${0.08 + Math.random() * 0.12})`; g.beginPath(); g.ellipse(Math.random() * 128, Math.random() * 128, 3 + Math.random() * 9, 2 + Math.random() * 6, Math.random() * 3, 0, 7); g.fill(); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 3);
    return (SHEETMAT = new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, side: THREE.DoubleSide }));
  }
  // a sheet draped over a body lying along +z: tented over the chest and the feet, the edges down on the ground in folds
  function sheetGeo(L) {
    const W2 = 1.15, g = new THREE.PlaneGeometry(W2, L, 14, 24).rotateX(-Math.PI / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), u = Math.abs(x) / (W2 / 2), v = z / L + 0.5;   // v: 0 feet → 1 head
      const prof = 0.17 + 0.07 * Math.exp(-(((v - 0.62) / 0.16) ** 2)) + 0.05 * Math.exp(-(((v - 0.06) / 0.05) ** 2)) - 0.04 * Math.exp(-(((v - 0.86) / 0.05) ** 2));
      const across = Math.max(0, 1 - u * u * 1.35);
      p.setY(i, 0.015 + prof * Math.pow(across, 0.7) * Math.min(1, v * 9, (1 - v) * 9 + 0.4) + Math.sin(z * 9 + x * 4) * 0.006 * u);
    }
    g.computeVertexNormals(); return g;
  }
  const corpseOK = c => c && c.kind === 'corpse' && !c.hidden && !(c.unit && c.unit.alive);
  function bodyAxis(c) {   // { x, z, yaw (head direction), L, legs: {x, z} }
    const u = c.unit;
    if (u && u.s && u.s.B && u.s.B.Head && (u.s.B.LeftFoot || u.s.B.LeftLeg)) {
      const h = V(), f = V(), f2 = V(); u.s.B.Head.getWorldPosition(h); (u.s.B.LeftFoot || u.s.B.LeftLeg).getWorldPosition(f); (u.s.B.RightFoot || u.s.B.RightLeg || u.s.B.LeftFoot).getWorldPosition(f2); f.add(f2).multiplyScalar(0.5);
      const dx = h.x - f.x, dz = h.z - f.z, L = Math.max(1.4, Math.hypot(dx, dz) + 0.55), yaw = Math.atan2(dx, dz);
      const cx = (h.x + f.x) / 2, cz = (h.z + f.z) / 2;
      const hd = Math.hypot(h.x - c.x, h.z - c.z), cov = hd > 0.6 ? { x: c.x + (h.x - c.x) * 0.75, z: c.z + (h.z - c.z) * 0.75 } : { x: c.x - Math.sin(yaw) * 0.7, z: c.z - Math.cos(yaw) * 0.7 };
      return { x: cx, z: cz, yaw, L, legs: cov };   /* (over the chest, away from the hips where main.js's "Search" (the pockets) is) */
    }
    const yaw = c.yaw || 0; return { x: c.x, z: c.z, yaw, L: 1.95, legs: { x: c.x + Math.sin(yaw) * 0.7, z: c.z + Math.cos(yaw) * 0.7 } };
  }
  const corpseList = () => (A.world ? A.world.containers.filter(corpseOK) : []);
  slotSpot({
    id: 'more.sheet', map: '*', radius: 2.2,
    label: c => c.rec.t && c.rec.t._moSheet ? 'Pull the sheet back' : 'Cover the body with a sheet',
    sub: c => c.rec.t && c.rec.t._moSheet ? '' : 'rest in peace',
    canUse: (G, P, c) => !!c.rec.t && corpseOK(c.rec.t) && !driving(),
    use(c) { coverBody(c, c.rec.t); },
  }, 3,
  S => nearest(corpseList(), S, 3.5, 3, c => c),
  (I, c) => { if (!corpseOK(c)) return false; const now = performance.now(); if (!c._moAx || (c.unit && now - (c._moAxT || 0) > 1500)) { c._moAx = bodyAxis(c); c._moAxT = now; } const a = c._moAx; I.x = a.legs.x; I.z = a.legs.z; I.floorY = c.floorY != null ? c.floorY : (A.world.groundY ? A.world.groundY(c.x, c.z, 0, true) : 0); I.y = 0.2; I.yaw = a.yaw; });
  function coverBody(c, body) {
    const S = c.S, a = body._moAx || bodyAxis(body), fy = c.spot.floorY;
    const side = V(Math.cos(a.yaw), 0, -Math.sin(a.yaw)); const sd = (S.pos.x - a.x) * side.x + (S.pos.z - a.z) * side.z > 0 ? 1 : -1;
    const kx = a.x + side.x * sd * 0.75, kz = a.z + side.z * sd * 0.75;   // kneel beside it
    const kyaw = Math.atan2(a.x - kx, a.z - kz);
    c.pose('crouch', { at: { x: a.x, z: a.z, y: 0.3, yaw: kyaw, floorY: fy }, pivot: { x: kx, z: kz }, stand: { x: kx + side.x * sd * 0.15, z: kz + side.z * sd * 0.15 } });
    c.sound('r/rummage', V(a.x, fy + 0.3, a.z), { n: 29, gain: 0.35 });
    const mid = V(a.x, fy + 0.35, a.z);
    if (body._moSheet) {   // pull it back: both hands to the near edge, the sheet slides off and is folded away
      const m = body._moSheet.m; let t = 0;
      c.hands(0, mid, { inT: 0.45, hold: 0.5, out: 0.4, curl: 0.9 });
      c.tick(dt => { t += dt; const k = clamp((t - 0.45) / 0.6, 0, 1); m.scale.set(1 - k * 0.8, 1 - k * 0.5, 1 - k * 0.85); m.position.y = fy + k * 0.25; if (k >= 1) { removeSheet(body); return false; } return true; });
      c.later(() => c.leave('use'), 1.5);
      return;
    }
    // shake it out over the body: it spreads from your hands, then settles
    const m = new THREE.Mesh(sheetGeo(a.L), sheetMat()); m.castShadow = true; m.receiveShadow = true;
    m.position.set(a.x, fy + 0.3, a.z); m.rotation.y = a.yaw; m.scale.set(0.15, 1.4, 0.2); A.scene.add(m);
    const rec = { c: body, m }; body._moSheet = rec; SHEETS.push(rec);
    c.hands(0, out => out.set(m.position.x, m.position.y + 0.25 * m.scale.y, m.position.z), { inT: 0.4, hold: 0.8, out: 0.45, curl: 0.95 });
    let t = 0;
    c.tick(dt => { if (!body._moSheet || body._moSheet.m !== m) return false; t += dt; const k = ease((t - 0.35) / 0.9); m.scale.set(0.15 + 0.85 * k, 1.4 - 0.4 * k, 0.2 + 0.8 * k); m.position.y = fy + 0.3 * (1 - k) + 0.005; return k < 1; });
    c.later(() => c.sound('r/rummage', mid, { n: 29, gain: 0.3, rate: 0.8 }), 0.7);
    c.later(() => { c.leave('use'); if (c.G.phase === 'outbreak' && !body.unit) c.think(pick(['Rest now.', 'I\'m sorry.', 'Nobody should be left like that.']), 2.4); else if (body.unit && body.unit.dale) c.think('Goodbye, Dale.', 2.4); }, 1.7);
  }
  function removeSheet(body) { const r = body._moSheet; if (!r) return; r.m.removeFromParent(); r.m.geometry.dispose(); body._moSheet = null; const i = SHEETS.indexOf(r); if (i >= 0) SHEETS.splice(i, 1); }
  function sheetCheck() {   // a body taken away (or one that got back up): its sheet goes too
    if (!SHEETS.length) return; const W = A.world;
    for (const r of [...SHEETS]) if (!W || !W.containers.includes(r.c) || !corpseOK(r.c)) removeSheet(r.c);
  }

  // ---------------------------------------------------------------- WINDOWS: open (the bottom sash slides up) · close · look out
  // (the same windows as "Smash the window": every pane of glass in a wall, on every map)
  // [all-i] a window too high to reach from any floor (a clerestory pane up by the ceiling) is never offered
  function winHigh(b) {
    if (b._moHigh != null) return b._moHigh;
    if (!(b.y0 > 1.6)) return (b._moHigh = false);
    const W = A.world, nx = Math.sin(b.yaw), nz = Math.cos(b.yaw); let fy = -1;
    try { if (W && W.groundY) for (const sd of [1, -1]) { const g = W.groundY(b.x + nx * sd * 0.6, b.z + nz * sd * 0.6, b.y0); if (g <= b.y0 + 0.01 && g > fy) fy = g; } else return (b._moHigh = false); } catch { return (b._moHigh = false); }
    return (b._moHigh = fy >= -0.5 && b.y0 - fy > 1.75);
  }
  const winOK = b => b.window && b.mat === 'glass' && b.hx > 0.2 && b.hx < 3.2 && b.hz < 0.4 && !winHigh(b);
  const OPENW = [];
  function winInside(W, b) {   // which side of it is indoors: +1 / -1 along its normal (0: both or neither)
    if (b._moIn != null) return b._moIn;
    const nx = Math.sin(b.yaw), nz = Math.cos(b.yaw), H = W.houseAt;
    if (!H) return (b._moIn = 0);
    const a = !!H(b.x + nx * 0.6, b.z + nz * 0.6, (b.y0 > 0.3 ? Math.max(0, b.y0 - 0.95) : 0) + 0.5), bb = !!H(b.x - nx * 0.6, b.z - nz * 0.6, (b.y0 > 0.3 ? Math.max(0, b.y0 - 0.95) : 0) + 0.5);
    return (b._moIn = a === bb ? 0 : a ? 1 : -1);
  }
  const winSide = (b, S) => ((S.pos.x - b.x) * Math.sin(b.yaw) + (S.pos.z - b.z) * Math.cos(b.yaw) > 0 ? 1 : -1);
  const winFront = (b, S) => Math.abs((S.pos.x - b.x) * Math.cos(b.yaw) - (S.pos.z - b.z) * Math.sin(b.yaw)) < b.hx + 0.6;
  function winPts(b) {   // the sill and the top of the glass (above its floor), roughly, without touching the mesh
    if (b._moQ) return b._moQ;   // (as built: opening or smashing it changes its box)
    const top = b.y0 > 0.3, fy = top ? Math.max(0, b.y0 - 0.95) : 0;
    const y0 = top ? b.y0 : 0.9, y1 = top ? b.y1 : Math.min(2.1, b.y1);
    return (b._moQ = { fy, y0: y0 - fy, y1: y1 - fy });
  }
  A.registerSpot({
    id: 'more.winopen', map: '*', radius: 1.55, los: false,
    where: W => (W.boxes || []).filter(winOK).map(b => { const q = winPts(b); return { x: b.x, z: b.z, y: q.y0 + 0.13, yaw: b.yaw, floorY: q.fy, b }; }),
    label: c => c.rec.b._moOpen ? 'Close the window' : 'Open the window',
    sub: c => c.rec.b._moOpen ? '' : (c.G.phase === 'outbreak' ? 'quietly — then climb through (Space)' : 'let some air in'),
    canUse(G, P, c) {
      const b = c.rec.b, S = c.S; if (b._moBroken || !winFront(b, S) || driving()) return false;
      const ins = winInside(A.world, b); if (ins && winSide(b, S) !== ins && !b._moOpen) return false;   // (you open a sash from indoors)
      eV.set(S.pos.x, (S.gy || 0) + 1.3, S.pos.z); const sd = winSide(b, S); pV.set(b.x + Math.sin(b.yaw) * sd * 0.3, c.at.y, b.z + Math.cos(b.yaw) * sd * 0.3);
      return !A.world.los || A.world.los(eV, pV);
    },
    use(c) { toggleWindow(c, c.rec.b); },
  });
  const wv = V(), IM = new THREE.Matrix4();
  function toggleWindow(c, b) {
    const open = !b._moOpen, sd = winSide(b, c.S);
    const pane = b._moPane || (b._moPane = paneOf(b));
    const mid = (pane.y0 + pane.y1) / 2 + 0.01, rail = V(b.x + Math.sin(b.yaw) * sd * 0.06, open ? pane.y0 + 0.08 : mid + 0.06, b.z + Math.cos(b.yaw) * sd * 0.06);
    c.face(b.x, b.z);
    let t = 0;
    // both hands on the bottom rail; push it up (or pull it down)
    for (const s2 of [1, -1]) c.hands(s2, out => { const k = clamp((t - 0.3) / 0.45, 0, 1), y = open ? lerp(pane.y0 + 0.08, mid + 0.06, ease(k)) : lerp(mid + 0.06, pane.y0 + 0.08, ease(k)); const ax = Math.cos(b.yaw), az = -Math.sin(b.yaw); out.set(rail.x + ax * s2 * 0.22, (y), rail.z + az * s2 * 0.22); return true; }, { inT: 0.3, hold: 0.5, out: 0.35, curl: 0.85 });
    const parts = pane.parts.map(P => { const mw = P.m.matrixWorld, id = mw.equals(IDM); if (!id) IM.copy(mw).invert(); return { P, id, mw, low: P.idx.map((i, k) => { wv.set(...P.vals[k]); if (!id) wv.applyMatrix4(mw); return wv.y < mid - 0.02; }) }; });
    c.tick(dt => {
      t += dt; const k = ease(clamp((t - 0.3) / 0.45, 0, 1)), f = open ? k : 1 - k;
      for (const Q of parts) { const P = Q.P; P.idx.forEach((i, j) => { if (!Q.low[j]) return; wv.set(...P.vals[j]); if (!Q.id) wv.applyMatrix4(Q.mw); wv.y = lerp(wv.y, mid, f); if (!Q.id) wv.applyMatrix4(IM.copy(Q.mw).invert()); P.attr.setXYZ(i, wv.x, wv.y, wv.z); }); P.attr.needsUpdate = true; }
      return t < 0.8;
    });
    c.later(() => c.sound('act/m_scrape', rail, { n: 6, gain: 0.22, rate: 1.5, ref: 2 }), 0.3);
    if (!open) c.later(() => c.sound('r/door_close', rail, { n: 6, gain: 0.15, rate: 1.6, ref: 2 }), 0.72);
    c.noise(rail, 3);
    if (open) {
      b._moOpen = { y1: b.y1, vault: b.vault, off: b.off }; OPENW.push(b);
      c.later(() => { if (!b._moOpen) return; if (b.y0 < 0.3) { b.y1 = Math.max(0.5, pane.y0); b.vault = true; } else b.off = true; try { A.world.moveBox && A.world.moveBox(b, b.x, b.z, b.yaw); } catch { } }, 0.75);
    } else {
      const o = b._moOpen; b._moOpen = null; const i = OPENW.indexOf(b); if (i >= 0) OPENW.splice(i, 1);
      b.y1 = o.y1; b.vault = o.vault; b.off = o.off; try { A.world.moveBox && A.world.moveBox(b, b.x, b.z, b.yaw); } catch { }
    }
  }
  function closeWindowsNow() {
    for (const b of OPENW.splice(0)) {
      const pane = b._moPane; if (pane) for (const P of pane.parts) { P.idx.forEach((i, k) => P.attr.setXYZ(i, ...P.vals[k])); P.attr.needsUpdate = true; }
      const o = b._moOpen; b._moOpen = null; if (o) { b.y1 = o.y1; b.vault = o.vault; b.off = o.off; try { A.world.moveBox && A.world.moveBox(b, b.x, b.z, b.yaw); } catch { } }
    }
  }
  // look out of it (or in through it): the view from right at the glass; drag / arrows to look, ✕ / Esc / E to step back
  A.registerSpot({
    id: 'more.lookout', map: '*', radius: 1.45, los: false, bias: -0.01,
    where: W => (W.boxes || []).filter(winOK).map(b => { const q = winPts(b); return { x: b.x, z: b.z, y: Math.max(q.y0 + 0.5, q.y1 - 0.2), yaw: b.yaw, floorY: q.fy, b }; }),
    label: c => { const ins = winInside(A.world, c.rec.b); return ins && winSide(c.rec.b, c.S) !== ins ? 'Peek in through the window' : 'Look out of the window'; },
    sub: c => c.G.phase === 'outbreak' ? 'see what\'s out there' : '',
    canUse(G, P, c) {
      const b = c.rec.b, S = c.S; if (!winFront(b, S) || driving()) return false;
      const q = winPts(b); if (q.y0 > 1.65 || q.y1 < 1.2) return false;   // (too high to see out of)
      eV.set(S.pos.x, (S.gy || 0) + 1.5, S.pos.z); const sd = winSide(b, S); pV.set(b.x + Math.sin(b.yaw) * sd * 0.3, c.at.y, b.z + Math.cos(b.yaw) * sd * 0.3);
      return !A.world.los || A.world.los(eV, pV);
    },
    use(c) { lookOut(c, c.rec.b); },
  });
  function lookOut(c, b) {
    const S = c.S, sd = winSide(b, S), nx = Math.sin(b.yaw) * sd, nz = Math.cos(b.yaw) * sd, fy = c.spot.floorY;
    const ox = b.x + nx * 0.42, oz = b.z + nz * 0.42, base = Math.atan2(-nx, -nz);   // stand at the glass, looking through it
    let done = false, scanT = 0;
    c.pose('stand', {
      at: { x: b.x, z: b.z, y: c.spot.y, yaw: base, floorY: fy }, pivot: { x: ox, z: oz }, stand: { x: b.x + nx * 0.7, z: b.z + nz * 0.7 },
      prompt: () => ({ label: 'Step back from the window', sub: '', go: () => c.leave('use') }),
      onLeave() { if (done) return; done = true; viewClose(); },
    });
    c.hands(-1, { x: b.x + nx * 0.08 + Math.cos(b.yaw) * 0.3, y: fy + c.spot.y - 0.05, z: b.z + nz * 0.08 - Math.sin(b.yaw) * 0.3 }, { inT: 0.4, hold: Infinity, curl: 0.2 });
    c.later(() => {
      if (done) return;
      viewOpen({ cls: 'look', html: '<div class="tip">Looking out</div><button class="x" aria-label="Step back">✕</button>', yaw: base, pitch: -0.05, hide: true, minP: -0.6, maxP: 0.5, fov: 62, sens: 0.85,
        exit: () => c.leave('use'), keys: { KeyE: () => c.leave('use') },
        update(dt, v) {
          v.yaw = base + clamp(wrapPi(v.yaw - base), -1.05, 1.05);
          v.pos.set(b.x + nx * 0.16, fy + Math.min(c.spot.y + 0.02, 1.62), b.z + nz * 0.16); v.look.copy(v.pos).addScaledVector(dirOf(v.yaw, v.pitch), 5);
          if ((scanT -= dt) <= 0 && viewEl) {
            scanT = 0.3; const Z = ZA().Z, Cc = ZA().C; let nzb = 0, np = 0;
            const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
            if (Z) for (const u of Z.list) { if (!u.alive || !u.s) continue; const dx = u.s.pos.x - v.pos.x, dz = u.s.pos.z - v.pos.z, d = Math.hypot(dx, dz); if (d < 45 && (dx * fx + dz * fz) / (d || 1) > 0.55) nzb++; }
            if (Cc && Cc.npcs) for (const u of Cc.npcs) { if (!npcOK(u)) continue; const dx = u.s.pos.x - v.pos.x, dz = u.s.pos.z - v.pos.z, d = Math.hypot(dx, dz); if (d < 45 && (dx * fx + dz * fz) / (d || 1) > 0.55) np++; }
            const el = viewEl.querySelector('.tip'); if (el) el.textContent = nzb ? `${nzb} of the dead out there` : np ? `${np === 1 ? 'someone' : np + ' people'} out there` : (A.G.phase === 'outbreak' ? 'nothing moving' : 'all quiet');
          }
        } });
    }, 0.35);
  }

  // ---------------------------------------------------------------- CURTAINS: draw them (two pleated panels across) · open them again
  // Every curtained window in a Maple house. The gathered panels are merged into the town; drawing them hides those
  // (their vertices, like a smashed pane) and two full panels in the same cloth slide across from the sides.
  let CURT = null;
  function curtainsAll(W) {   // every curtained window → its two gathered panels { parts: [{ m, attr, idx }], side, lz, y0, y1, mat } (once per map)
    if (CURT && CURT.w === W) return CURT.map;
    const cols = new Set([0xd8ccb0, 0x8a9a84, 0x7a8aa4, 0xa86a50, 0xb0a490]), meshes = [];
    A.scene.traverse(o => { const m = o.material; if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && m && !Array.isArray(m) && m.side === THREE.DoubleSide && Math.abs(m.roughness - 0.92) < 1e-3 && m.color && cols.has(m.color.getHex()) && m.map) meshes.push(o); });
    const CELL = 4, KK = (ix, iz) => (ix + 30000) * 65536 + (iz + 30000), wh = new Map();
    for (const b of (W.boxes || []).filter(winOK)) {
      b._mc = Math.cos(b.yaw); b._ms = Math.sin(b.yaw); const r = b.hx + 0.4;
      for (let ix = Math.floor((b.x - r) / CELL); ix <= Math.floor((b.x + r) / CELL); ix++) for (let iz = Math.floor((b.z - r) / CELL); iz <= Math.floor((b.z + r) / CELL); iz++) { const k = KK(ix, iz); let L = wh.get(k); if (!L) wh.set(k, L = []); L.push(b); }
    }
    const acc = new Map(), v = V();
    for (const m of meshes) {
      m.updateMatrixWorld(); const p = m.geometry.attributes.position, id = m.matrixWorld.equals(IDM);
      for (let i = 0; i < p.count; i++) {
        if (id) v.set(p.getX(i), p.getY(i), p.getZ(i)); else v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
        if (v.y < 0.4 || v.y > 3.2) continue;
        const L = wh.get(KK(Math.floor(v.x / CELL), Math.floor(v.z / CELL))); if (!L) continue;
        for (const b of L) {
          const dx = v.x - b.x, dz = v.z - b.z, lx = dx * b._mc - dz * b._ms, lz = dx * b._ms + dz * b._mc;
          if (Math.abs(lx) > b.hx + 0.2 || Math.abs(lz) < 0.06 || Math.abs(lz) > 0.32) continue;
          let a = acc.get(b); if (!a) acc.set(b, a = { by: new Map(), y0: 1e9, y1: -1e9, zs: 0, n: 0, mat: m.material });
          let P = a.by.get(m); if (!P) a.by.set(m, P = { m, attr: p, idx: [], vals: null });
          P.idx.push(i); a.y0 = Math.min(a.y0, v.y); a.y1 = Math.max(a.y1, v.y); a.zs += lz; a.n++; break;
        }
      }
    }
    const map = new Map();
    for (const [b, a] of acc) if (a.n >= 40) map.set(b, { parts: [...a.by.values()], side: a.zs > 0 ? 1 : -1, lz: a.zs / a.n, y0: a.y0, y1: a.y1, mat: a.mat });
    CURT = { w: W, map }; return map;
  }
  const curtainOf = (W, b) => curtainsAll(W).get(b) || null;
  const curHide = (P, b) => { if (!P.vals) { P.vals = new Float32Array(P.idx.length * 3); P.idx.forEach((i, j) => { P.vals[j * 3] = P.attr.getX(i); P.vals[j * 3 + 1] = P.attr.getY(i); P.vals[j * 3 + 2] = P.attr.getZ(i); }); } for (const i of P.idx) P.attr.setXYZ(i, b.x, -60, b.z); P.attr.needsUpdate = true; };
  const curShow = P => { if (!P.vals) return; P.idx.forEach((i, j) => P.attr.setXYZ(i, P.vals[j * 3], P.vals[j * 3 + 1], P.vals[j * 3 + 2])); P.attr.needsUpdate = true; };
  const PLEAT = new Map();
  function pleatGeo(w, h) {   // a flat-hung pleated panel, x 0..1 (scaled to its width), y 0..1 (its drop)
    const k = Math.max(3, Math.round(w * 10)), key = k + ':' + Math.round(h * 20); if (PLEAT.has(key)) return PLEAT.get(key);
    const g = new THREE.PlaneGeometry(1, 1, k * 4, 6).translate(0.5, 0.5, 0), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, Math.sin(x * Math.PI * 2 * k) * 0.032 + Math.sin(y * 6 + x * 9) * 0.004); }
    g.computeVertexNormals(); PLEAT.set(key, g); return g;
  }
  const CURTS = [];   // windows whose curtains are drawn
  A.registerSpot({
    id: 'more.curtain', map: 'maple', radius: 1.6, los: false,
    where: W => (W.boxes || []).filter(winOK).map(b => {
      const cu = curtainOf(W, b); if (!cu) return null;
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw), lx = b.hx - 0.02, lz = cu.lz;   // at the right-hand panel
      return { x: b.x + lx * c + lz * s, z: b.z - lx * s + lz * c, y: (cu.y0 + cu.y1) / 2 + 0.15, yaw: b.yaw + (cu.side > 0 ? Math.PI : 0), floorY: 0, b, cu };
    }).filter(Boolean),
    label: c => c.rec.b._moDrawn ? 'Open the curtains' : 'Close the curtains',
    sub: c => c.rec.b._moDrawn ? 'let the light in' : (c.G.phase === 'outbreak' ? 'so nothing outside sees in' : ''),
    canUse(G, P, c) { const b = c.rec.b, S = c.S; if (driving() || !winFront(b, S)) return false; return winSide(b, S) === c.rec.cu.side; },
    use(c) { toggleCurtains(c, c.rec.b, c.rec.cu); },
  });
  function toggleCurtains(c, b, cu) {
    const draw = !b._moDrawn, cs = Math.cos(b.yaw), sn = Math.sin(b.yaw), h = cu.y1 - cu.y0, half = b.hx + 0.12, gath = 0.34;
    const wp = (lx, y) => V(b.x + lx * cs + cu.lz * sn, y, b.z - lx * sn + cu.lz * cs);
    c.face(b.x, b.z);
    let st = b._moDrawn;
    if (draw) {
      for (const P of cu.parts) curHide(P, b);
      st = { panels: [] };
      for (const sd of [-1, 1]) {   // each panel's outer edge stays at the side; its leading edge travels to the middle
        const w = half + 0.04, m = new THREE.Mesh(pleatGeo(w, h), cu.mat); m.castShadow = true;
        const o = wp(sd * half, cu.y0); m.position.copy(o); m.rotation.y = b.yaw + (sd > 0 ? Math.PI : 0); m.scale.set(gath, h, 1); A.scene.add(m);
        st.panels.push({ m, sd, w });
      }
      b._moDrawn = st; CURTS.push(b);
    }
    let t = 0;
    const lead = sd => { const P = st.panels.find(q => q.sd === sd); return wp(sd * (half - P.m.scale.x), cu.y0 + h * 0.55); };
    c.hands(1, out => out.copy(lead(1)), { inT: 0.3, hold: 0.75, out: 0.35, curl: 0.9 });
    c.hands(-1, out => out.copy(lead(-1)), { inT: 0.3, hold: 0.75, out: 0.35, curl: 0.9 });
    c.tick(dt => {
      t += dt; const k = ease(clamp((t - 0.3) / 0.65, 0, 1)), f = draw ? k : 1 - k;
      for (const P of st.panels) P.m.scale.x = lerp(gath, P.w, f);
      if (t < 0.95) return true;
      if (!draw) { for (const P of st.panels) P.m.removeFromParent(); for (const P of cu.parts) curShow(P); }
      return false;
    });
    c.later(() => c.sound('r/rummage', wp(0, cu.y0 + h * 0.6), { n: 29, gain: 0.22, rate: 1.25 }), 0.3);
    if (!draw) { b._moDrawn = null; const i = CURTS.indexOf(b); if (i >= 0) CURTS.splice(i, 1); }
  }
  function openCurtainsNow() {
    for (const b of CURTS.splice(0)) { const st = b._moDrawn, cu = curtainOf(A.world, b); b._moDrawn = null; if (st) for (const P of st.panels) P.m.removeFromParent(); if (cu) for (const P of cu.parts) curShow(P); }
  }

  // ---------------------------------------------------------------- LIGHT SWITCHES: every plate on a Maple house wall works
  // (world.js draws a switch plate by the latch side of each doorway; here each room's ceiling light gets the nearest
  // plate that faces into that room, recorded as furniture 'switch' — common.js's "Lights on / off" does the rest)
  const PLATES = [[-2.25, 4.895, Math.PI], [-1.85, 0.505, 0], [-1.85, 0.295, Math.PI], [0.895, 2.65, -Math.PI / 2], [4.35, 0.505, 0], [4.35, 0.295, Math.PI]];
  const CEIL = [[-2.5, 2.7], [3.5, 2.6], [-2.0, -2.3], [4.2, -2.3]];
  A.onBuild('maple', (K, A2) => {   // [all]
    const W = A2.world || (K && K.world); if (!W || !W.furnRec || !W.houses) return;
    const homes = new Set((W.furn || []).filter(f => f.kind === 'toilet' && f.house).map(f => f.house));
    const has = new Set((W.furn || []).filter(f => f.kind === 'switch' && f.house).map(f => f.house));
    for (const H of W.houses) {
      if (!homes.has(H) || has.has(H)) continue;
      const c = Math.cos(H.yaw), s = Math.sin(H.yaw), fl = H.flip || 1;
      const P = (lx, lz) => [H.x + lx * fl * c + lz * s, H.z - lx * fl * s + lz * c];
      const best = CEIL.map(() => null);
      for (const [px, pz, fy] of PLATES) {
        const nx = Math.sin(fy), nz = Math.cos(fy); let bi = -1, bd = 1e9;
        CEIL.forEach(([lx, lz], i) => { const dx = lx - px, dz = lz - pz; if (dx * nx + dz * nz < 0.3) return; const d = Math.hypot(dx, dz); if (d < bd) { bd = d; bi = i; } });
        if (bi >= 0 && (!best[bi] || bd < best[bi].d)) best[bi] = { d: bd, px, pz, fy };
      }
      best.forEach((q, i) => {
        if (!q) return;
        const [wx, wz] = P(q.px, q.pz), lnx = Math.sin(q.fy) * fl, lnz = Math.cos(q.fy), wnx = lnx * c + lnz * s, wnz = -lnx * s + lnz * c;
        const [lx, lz] = P(CEIL[i][0], CEIL[i][1]);
        W.furnRec('switch', wx + wnx * 0.02, wz + wnz * 0.02, 1.2, Math.atan2(-wnx, -wnz), { house: H, lightAt: [lx, 2.5, lz], pow: 5, dist: 8, col: 0xfff0d8 });
      });
    }
  });

  // ---------------------------------------------------------------- CARS: the passenger door, and from it the horn, the headlights, the radio, the glovebox
  // (the driver's door is drive.js's: get in and drive, or smash and hotwire. Locked cars stay locked on this side too.)
  const carList = () => { const D = ZA().DRIVE; const L = D && (typeof D.cars === 'function' ? D.cars() : D.cars); return Array.isArray(L) ? L : []; };
  const carOK = V2 => V2 && V2.kind === 'car' && V2.C && !V2.C.hidden && !V2.C.wreck && !V2.C.burnt && V2.spec && !(driving() && ZA().DRIVE.current && ZA().DRIVE.current() === V2);
  const carName = V2 => V2.truck ? 'Dale\'s pickup' : V2.C.police ? 'the police cruiser' : V2.type === 'suv' ? 'the SUV' : V2.type === 'pickup' ? 'the pickup' : V2.type === 'van' ? 'the van' : 'the car';
  function cw(V2, lx, lz, out = { x: 0, z: 0 }) { const c = Math.cos(V2.yaw), s = Math.sin(V2.yaw); out.x = V2.x + lx * c + lz * s; out.z = V2.z - lx * s + lz * c; return out; }
  const carLive = V2 => V2.live || (V2.live = makeDrivable(V2.g, V2.type));
  const pDoor = V2 => V2.live && V2.live.doors && V2.live.doors[1];
  const doorOpen = V2 => { const D = pDoor(V2); return !!(D && D.open > 0.5); };
  const carsNear = (S, R) => nearest(carList().filter(carOK), S, R, 2, V2 => V2);
  slotSpot({
    id: 'more.cardoor', map: '*', radius: 1.6, bias: c => (c.rec.t && doorOpen(c.rec.t) ? 0.04 : 0),
    label: c => (doorOpen(c.rec.t) ? 'Shut the passenger door' : 'Open the passenger door') + ' — ' + carName(c.rec.t),
    sub: c => doorOpen(c.rec.t) ? '' : 'horn · headlights · radio · glovebox',
    canUse: (G, P, c) => { const V2 = c.rec.t; if (!carOK(V2) || driving()) return false; if (!V2.keys && !doorOpen(V2)) return 'Locked. (The driver\'s door: smash the window and hotwire it.)'; return true; },
    use(c) { carDoor(c, c.rec.t); },
  }, 2,
  S => carsNear(S, 4.5),
  (I, V2) => {
    if (!carOK(V2)) return false; const D = pDoor(V2), open = D && D.open > 0.05;
    if (open) {   // the top of the open door's window frame, halfway along it (out to the side, clear of the dashboard)
      D.hinge.getWorldPosition(swp); const a = 1.13 * D.open, c2 = Math.cos(V2.yaw), s2 = Math.sin(V2.yaw), ox = -Math.sin(a) * 0.5, oz = -Math.cos(a) * 0.5;
      I.x = swp.x + ox * c2 + oz * s2; I.z = swp.z - ox * s2 + oz * c2; I.y = 1.3;
    } else { const p = cw(V2, -(V2.hx + 0.03), V2.spec.cab.front - 0.15); I.x = p.x; I.z = p.z; I.y = 0.98; }
    I.floorY = V2.y || 0; I.yaw = V2.yaw - Math.PI / 2; });
  function carDoor(c, V2) {
    const L = carLive(V2), D = L.doors && L.doors[1]; if (!D) { c.think('This door won\'t budge.', 2); return; }
    const open = D.open < 0.5, a0 = D.open, a1 = open ? 1 : 0, h = c.spot;
    c.face(h.x, h.z);
    c.hands(1, out => { const p = cw(V2, -(V2.hx + 0.05 + 0.6 * D.open), V2.spec.cab.front - 0.15 - 0.65 + 0.65 * Math.cos(D.open * 1.13)); out.set(p.x, (V2.y || 0) + 0.98, p.z); return true; }, { inT: 0.3, hold: 0.55, out: 0.35, curl: 0.95 });
    if (open) c.later(() => { c.SND.mech && c.SND.mech('switch', c.pos()); }, 0.28);
    let t = 0;
    c.tick(dt => { t += dt; const k = ease(clamp((t - 0.32) / 0.5, 0, 1)); setDoor(D, lerp(a0, a1, k)); return k < 1; });
    if (!open) c.later(() => { c.sound('r/door_close_2', c.pos(), { gain: 0.55, ref: 3 }); c.noise(c.pos(), 8); }, 0.78);
  }
  // inside, reached through the open passenger door: the wheel (horn), the light switch, the radio, the glovebox
  const DASH = {
    horn: { lx: 0.37, dy: 0.0, dz: 0, n: 'Honk the horn' },
    lights: { lx: 0.72, dy: -0.06, dz: 0.08, n: 'Headlights' },
    radio: { lx: 0.0, dy: -0.08, dz: 0.12, n: 'Car radio' },
    glove: { lx: -0.45, dy: -0.18, dz: 0.18, n: 'Search the glovebox' },
  };
  const swp = V();
  function dashPt(V2, k, out = V()) {
    const L = V2.live, d = DASH[k];
    let wx, wz, wy, lzW = V2.spec.cab.front + 0.62;
    if (L && L.steerWheel) { L.steerWheel.getWorldPosition(swp); const c = Math.cos(V2.yaw), s = Math.sin(V2.yaw), dx = swp.x - V2.x, dz = swp.z - V2.z; lzW = dx * s + dz * c; wy = swp.y; } else wy = (V2.y || 0) + V2.spec.cab.f + 0.55;
    const p = cw(V2, d.lx, lzW + d.dz); wx = p.x; wz = p.z;
    return out.set(wx, wy + d.dy, wz);
  }
  // one reach-in spot on the dashboard (the four things sit in a line as seen from the door: a little menu picks)
  const DASHK = [['horn', '📯'], ['lights', '💡'], ['radio', '📻'], ['glove', '🧤']];
  const dashName = (V2, k) => { const m = V2._mo || {}; return k === 'horn' ? 'Honk the horn' : k === 'lights' ? (m.lights ? 'Headlights off' : 'Headlights on') : k === 'radio' ? (m.radio ? 'Radio off' : 'Radio on') : (m.glove ? 'Glovebox (empty)' : 'Search the glovebox'); };
  slotSpot({
    id: 'more.cardash', map: '*', radius: 3.0, bias: -0.07,   // [all-i] the dash, not the open door it's reached through, when you aim in
    label: () => 'Reach in — horn · lights · radio · glovebox',
    sub: c => carName(c.rec.t),
    canUse: (G, P, c) => { const V2 = c.rec.t; if (!carOK(V2) || driving() || !doorOpen(V2)) return false; const S = c.S, c2 = Math.cos(V2.yaw), s2 = Math.sin(V2.yaw), lx = (S.pos.x - V2.x) * c2 - (S.pos.z - V2.z) * s2; return lx < -V2.hx + 0.1 && lx > -V2.hx - 1.35; /* (at the open passenger door) */ },
    use(c) {
      const V2 = c.rec.t; c.face(c.spot.x, c.spot.z);
      c.minigame(h => {
        const row = document.createElement('div'); row.className = 'moRow moNpc';
        DASHK.forEach(([k, ic], i) => row.appendChild(h.button(`${c.touch ? '' : '<small>' + (i + 1) + '</small> '}${ic} ${dashName(V2, k)}`, () => h.close(k))));
        h.el.appendChild(row); h.foot(c.touch ? 'Tap one' : '1 – 4, or Esc');
        h.onKey((code, down) => { const m = /^(Digit|Numpad)([1-4])$/.exec(code); if (down && m) h.close(DASHK[+m[2] - 1][0]); });
      }, { title: 'Inside ' + carName(V2) }).then(k => { if (k && carOK(V2) && doorOpen(V2)) carUse(c, V2, k); });
    },
  }, 2,
  S => carsNear(S, 3.2).filter(doorOpen),
  (I, V2) => { if (!carOK(V2) || !doorOpen(V2)) return false; const p = dashPt(V2, 'radio'); I.x = p.x; I.z = p.z; I.floorY = V2.y || 0; I.y = p.y - (V2.y || 0); I.yaw = V2.yaw - Math.PI / 2; });
  const LITCARS = new Set();
  function carUse(c, V2, k) {
    const m = V2._mo || (V2._mo = {}), p = dashPt(V2, k), S = c.S;
    if (k === 'glove' && m.glove) { c.think('Already went through it: napkins and an old map.', 2.4); return; }
    c.face(p.x, p.z);
    c.pose('lean', { bend: 0.42, at: { x: p.x, z: p.z, y: p.y - (V2.y || 0), yaw: Math.atan2(p.x - S.pos.x, p.z - S.pos.z), floorY: V2.y || 0 }, pivot: { x: S.pos.x, z: S.pos.z }, stand: { x: S.pos.x, z: S.pos.z }, hands: 'free' });
    const back = d => c.later(() => c.leave('use'), d);
    if (k === 'horn') {
      c.hands(1, p, { inT: 0.35, hold: 0.75, out: 0.35, curl: 0.3 });
      c.later(() => { c.sound('act/sd_horn', p, { n: 2, gain: 1, ref: 10 }); c.noise(p, 60); c.later(() => c.sound('act/sd_horn', p, { n: 2, gain: 0.9, ref: 10, rate: 1.02 }), 0.45); }, 0.35);
      if (c.G.phase !== 'outbreak') seenPeople(S, 25).slice(0, 2).forEach(({ u }, i) => c.later(() => { if (npcOK(u) && u.say) { npcLook(u, S, 3); npcPose(u, 'recoil', 1); u.say(pick(['Hey! Knock it off!', 'What?!', 'Easy on the horn!']), 2.2); } }, 1 + i * 0.4));
      else c.later(() => c.think(pick(['That was LOUD. Here they come.', 'Every one of them heard that.']), 2.6), 1.3);
      back(1.3);
    } else if (k === 'lights') {
      c.hands(1, p, { inT: 0.35, hold: 0.25, out: 0.35, curl: 0.6 });
      c.later(() => { carLights(V2, !m.lights); c.SND.mech && c.SND.mech('switch', p); if (m.lights && c.G.phase === 'outbreak' && A.world.daylight < 0.5) c.noise(p, 10); }, 0.35);
      back(0.85);
    } else if (k === 'radio') {
      c.hands(1, p, { inT: 0.35, hold: 0.25, out: 0.35, curl: 0.55 });
      c.later(() => {
        c.SND.mech && c.SND.mech('switch', p);
        if (m.radio) { m.radio.stop(0.3); m.radio = null; return; }
        const pp = V(V2.x, (V2.y || 0) + 1, V2.z);
        m.radio = c.sound('act/d_juke', pp, { n: 4, gain: 0.5, ref: 4, loop: true }); m.radioAt = { x: V2.x, z: V2.z };
        c.noise(pp, 14); c.toast('📻 ' + pick(['KHBR 98.1 — oldies', 'Gold 101 — the classics', 'WMHX — easy listening']), 'grey');
      }, 0.35);
      back(0.85);
    } else {
      c.anim('Interact', { up: true });
      c.hands(1, p, { inT: 0.35, hold: 1.1, out: 0.35, curl: 0.8 });
      c.later(() => c.sound('r/rummage', p, { n: 29, gain: 0.35 }), 0.4);
      c.later(() => {
        m.glove = true;
        const roll = Math.random(), it = V2.C.police ? pick([['ammo9', 8], ['bandage', 1], ['flashlight', 1]]) : roll < 0.25 ? null : pick([['bandage', 1], ['pills', 1], ['battery', 2], ['bar', 1], ['ammo9', 5], ['water', 1], ['flashlight', 1]]);
        if (!it) { c.toast('Napkins, a parking ticket and an old map', 'grey'); return; }
        c.addItem(it[0], it[1]); c.toast(`${itemIcon(it[0])} ${it[1] > 1 ? it[1] + ' × ' : ''}${itemName(it[0])} — from the glovebox`, 'good');
      }, 1.1);
      back(1.6);
    }
  }
  function carLights(V2, on) {
    const m = V2._mo || (V2._mo = {}), L = carLive(V2);
    m.lights = on; if (L.head) L.head.emissiveIntensity = on ? 2.6 : 0;
    if (on) {
      if (!m.L) { m.L = new THREE.PointLight(0xfff2dc, 0, 16, 1.4); A.world.addLight(m.L); }
      const p = cw(V2, 0, V2.spec.L / 2 + 2.6); m.L.position.set(p.x, (V2.y || 0) + 0.9, p.z); m.L.intensity = 7; LITCARS.add(V2);
    } else { if (m.L) m.L.intensity = 0; LITCARS.delete(V2); }
  }
  // a car you've lit or put the radio on in and then drove off in: drive.js owns its lamps; the radio stays where it was
  A.tick(() => {
    for (const V2 of LITCARS) { if (V2.moved && driving() && ZA().DRIVE.current && ZA().DRIVE.current() === V2) { V2._mo.lights = false; if (V2._mo.L) V2._mo.L.intensity = 0; LITCARS.delete(V2); } }
    return true;
  });

  // ---------------------------------------------------------------- a new run: windows shut, curtains open, sheets gone, cars quiet, people forget
  function resetAllX() {
    closeWindowsNow(); openCurtainsNow();
    for (const r of [...SHEETS]) removeSheet(r.c);
    for (const V2 of carList()) { const m = V2._mo; if (!m) continue; if (m.radio) m.radio.stop(0.1); if (m.L) m.L.intensity = 0; if (V2.live && V2.live.head) V2.live.head.emissiveIntensity = 0; V2._mo = { L: m.L }; }
    LITCARS.clear();
    const C = ZA().C; if (C && C.npcs) for (const u of C.npcs) { u._moTraded = u._moOffer = u._moHealed = u._moGift = undefined; }
  }

  try { window.ZA_MORE = { viewOpen, viewClose, wallSpot, clearAt, wallNear, guitarSpots, GT, BINO, BROKEN, BARS, PHOTOS, get VIEW() { return VIEW; } }; } catch { }   // (tests)
  // ---------------------------------------------------------------- a new run: everything back as it was
  function resetAll() {
    viewClose(); closeMenu(); IGN.clear(); const C = ZA().C; if (C) C.ignoreP = false;
    restoreWindows(); resetAllX();   // [all]
    for (const B of BARS.splice(0)) { B.g.removeFromParent(); if (B.box) { B.box.off = true; try { A.world.moveBox(B.box, B.box.x, B.box.z, B.box.yaw); } catch { } } if (B.D && B.D.hp > (B.D.maxHp || 140)) B.D.hp = B.D.maxHp || 140; }
    for (let i = 0; i < GT.list.length; i++) guitarShown(i, true); if (GT.held) GT.held.visible = false; if (PHONE) PHONE.visible = false;
  }
}
