// Zombie_Apocalypse — phones and tablets: what we're running on, and how much the game asks of it.
// Desktop gets DEV.mobile === false and PROFILE === null: nothing here changes a thing there.
// Test hooks: ?touch=1 (force the touch controls + mobile profile on a desktop browser), ?touch=0 (force them off),
// ?lowpower=1 (the phone profile on any device), ?nogov=1 (no adaptive governor).
import { C } from './state.js';

const Q = new URLSearchParams(location.search);
const nav = navigator, ua = nav.userAgent || '';
const mtp = nav.maxTouchPoints || 0;
const coarse = (() => { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } })();
const iPadOS = /Macintosh/.test(ua) && mtp > 1;                 // iPadOS 13+ says it's a Mac
const iOS = /iPhone|iPad|iPod/.test(ua) || iPadOS;
const android = /Android/i.test(ua);
const forced = Q.has('touch') ? Q.get('touch') !== '0' : null;
const touch = forced != null ? forced : (iOS || android || (coarse && mtp > 0));
const sMin = Math.min(screen.width || innerWidth, screen.height || innerHeight);
const phone = touch && (/iPhone|iPod/.test(ua) || (android && /Mobile/.test(ua)) || sMin < 560);
const tablet = touch && !phone;
const mem = nav.deviceMemory || 0;                                 // (Safari doesn't tell)
const lowMem = (mem && mem <= 4) || (/iPhone/.test(ua) && Math.max(screen.width, screen.height) <= 700)   // SE / mini class
  || ((iPadOS || /iPad/.test(ua)) && Math.max(screen.width, screen.height) <= 1024);   // [fix100] older iPads (768x1024 class: 2-3 GB)
const lowPower = Q.has('lowpower') || (touch && (phone || lowMem));

export const DEV = { touch, iOS, iPadOS, android, phone, tablet, lowMem, lowPower, mobile: touch || iOS || Q.has('lowpower') };

// the quality profile. null on desktop (the desktop path in main.js stays exactly as it was).
export const PROFILE = !DEV.mobile ? null : {
  // render resolution (CSS px × this). Phones are 3× screens: 1.5 is plenty under the film grain.
  prStart: phone ? 1.25 : 1,   // [extra] phones start sharper
  prCap: Math.min(devicePixelRatio || 1, lowMem ? 1.25 : 1.5),   // [mob] 1.25 on small-memory devices, else 1.5 (the governor only climbs there when there's room)
  prMin: 1,   // [extra] never below 1x CSS px (0.85 was visibly soft)
  overlayDpr: Math.min(devicePixelRatio || 1, 2),                  // the 2D crosshair / bubbles canvas
  shadow: phone || lowMem ? 1024 : 1024,                            // sun shadow map (desktop: 2048-4096)
  shadowMin: 512,
  softShadows: false,                                               // PCF, not PCFSoft
  msaa: 0,
  bloom: false,                                                     // [mob] no bloom pass on phones or tablets (a full-screen blur chain; the grade carries the look)
  ao: false,
  zombieScale: phone ? 0.55 : 0.5,                                  // [mob] (tablets 0.65 -> 0.5) how many of them are about at once
  zCap: phone ? 20 : 22,                                            // [mob] ...and never more than this awake at once (main.js populate 'want')
  poolScale: phone ? 0.6 : 0.7,                                     // ...and how many bodies we build up front
  farMin: 160, farK: phone ? 1.8 : 2.0, farKMin: 1.8,   // [mob] draw distance follows the fog: far = farK / density (never under 1.8: the world's edge stays in the fog)
  sunBox: phone ? 24 : 28,                                          // [mob] the sun's shadow box: +-this many metres round you (texel-snapped in main.js)
  torchShadow: false,                                               // [mob] the flashlight never casts a shadow map here (decided once, before any shader compiles)
  texMax: phone || lowMem ? 512 : 1024,                             // biggest texture side we upload
  aniso: phone ? 2 : 4,
  texMaxDetail: phone ? 256 : (lowMem ? 512 : 1024),               // normal / roughness / bump maps: fine detail nobody sees on a phone
  texMaxChar: 512,                                                  // [fix100] characters' skins (skinned meshes) on phones and tablets
  shadowEvery: 2,                                                   // re-render the sun's shadow every Nth frame (governor raises it to 3)
};
if (PROFILE) { C.mobile = true; C.lowPower = lowPower; C.profile = PROFILE; }
C.touch = touch;

// ---- shrink textures before they're uploaded (GPU memory is what gets a tab killed on iOS)
const capped = new WeakSet();
function capOne(t, detail = false, char = false) {
  if (!t || capped.has(t) || !t.isTexture) return; capped.add(t);
  if (t.anisotropy > PROFILE.aniso) t.anisotropy = PROFILE.aniso;
  if (t.isRenderTargetTexture || t.isDataTexture || t.isCompressedTexture || t.isCubeTexture || t.isVideoTexture || t.isData3DTexture) return;
  const im = t.image; if (!im || !im.width || !im.height) return;
  const max = Math.min(detail ? Math.min(PROFILE.texMax, PROFILE.texMaxDetail) : PROFILE.texMax, char ? PROFILE.texMaxChar : 1e9), w = im.width, h = im.height;   // [fix100] char
  if (w <= max && h <= max) return;
  const isCanvas = typeof HTMLCanvasElement !== 'undefined' && im instanceof HTMLCanvasElement;
  const isImg = (typeof HTMLImageElement !== 'undefined' && im instanceof HTMLImageElement) || (typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap);
  // canvases that get redrawn later (TV screens, scoreboards) are clamp-wrapped: leave those alone; the painted
  // tiling materials repeat — and a clamp-wrapped canvas that's painted once can say so with userData.capOK
  if (!(isImg || (isCanvas && (t.wrapS === 1000 /* RepeatWrapping */ || (t.userData && t.userData.capOK))))) return;
  const k = max / Math.max(w, h), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  try { c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); } catch { return; }
  t.image = c; t.needsUpdate = true;
  capTextures.n = (capTextures.n || 0) + 1;
}
const TEX_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'bumpMap', 'alphaMap', 'displacementMap', 'specularMap', 'lightMap'];
export function capTextures(root) {
  if (!PROFILE || !root) return;
  // a texture that's anyone's colour map keeps the full size, even where it's also used as a bump / roughness map
  const DETAIL = new Set(['normalMap', 'roughnessMap', 'bumpMap', 'metalnessMap', 'aoMap']), colour = new Set(), list = [], other = new Set();   // [fix100] other: used by a non-character too
  root.traverse(o => {
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : null; if (!ms) return;
    for (const m of ms) {
      if (!m) continue;
      for (const k of TEX_KEYS) if (m[k]) { list.push([m[k], DETAIL.has(k), !!o.isSkinnedMesh]); if (!DETAIL.has(k)) colour.add(m[k]); if (!o.isSkinnedMesh) other.add(m[k]); }
      if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u && u.value && u.value.isTexture) { list.push([u.value, false]); colour.add(u.value); }
    }
  });
  for (const [t, d, ch] of list) capOne(t, d && !colour.has(t), ch && !other.has(t));
}

// ---- the governor [mob]: watches the frame times and trades sharpness / shadows / glow for smoothness.
// One 1-second window at a time: bad = under ~40 fps or a 95th-percentile frame over 40 ms; good = over ~55 fps with
// a p95 under 25 ms. Three bad windows -> one step down. It never toggles a light's castShadow nor adds / removes a
// light (either recompiles every lit shader: 15-60 s freezes on an iPad) — shadows only get smaller / rarer.
// Back up: only the pixel ratio, +0.15 at a time, only with real headroom, never mid-fight, never past a ratio that
// already failed this session unless the frames have been good for a long while since.
export function makeGovernor({ renderer, resize, world, getBloom }) {
  const P = PROFILE;
  let frame = 0, win = [], work = [], winT = 0, bad = 0, good = 0, cool = 0, goodRun = 0, failN = 0, smallJob = null, fastT = 0;
  const S = { level: 0, fps: 60, p95: 16, events: [], prFail: 99 };
  if (P.farKT == null) P.farKT = P.farK;
  const sun = () => world && world.sun;
  const say = r => { S.level++; S.events.push('-' + r); return true; };
  function setMap(L, sz) { if (!L || L.shadow.mapSize.x <= sz) return false; L.shadow.mapSize.set(sz, sz); if (L.shadow.map) { L.shadow.map.dispose(); L.shadow.map = null; } return true; }
  const DOWN = {
    pr: () => { const pr = renderer.getPixelRatio(); if (pr - 0.15 < P.prMin - 1e-3) return null; S.prFail = Math.min(S.prFail, pr); failN++; goodRun = 0; renderer.setPixelRatio(Math.max(P.prMin, pr - 0.15)); resize(); return 'pixel ratio ' + renderer.getPixelRatio().toFixed(2); },
    every2: () => { if (P.shadowEvery < 2) { P.shadowEvery = 2; return 'shadows every 2nd frame'; } return null; },
    bloom: () => { const b = getBloom(); if (b && b.enabled) { b.enabled = false; return 'bloom off'; } return null; },
    box: () => { const s = sun(), c = s && s.shadow.camera; if (c && c.right > 18.5) { const k = Math.max(18, c.right * 0.8); Object.assign(c, { left: -k, right: k, top: k, bottom: -k }); c.updateProjectionMatrix(); return 'shadow box ' + Math.round(k); } return null; },
    far: () => { if (P.farKT > P.farKMin + 1e-3) { P.farKT = Math.max(P.farKMin, P.farKT - 0.2); return 'draw distance ' + P.farKT.toFixed(1); } return null; },
    map: () => setMap(sun(), P.shadowMin) ? 'shadow map ' + P.shadowMin : null,
    every3: () => { if (P.shadowEvery < 3) { P.shadowEvery = 3; return 'shadows every 3rd frame'; } return null; },
    small: () => { const s = sun(), root = s && s.parent; if (!root || S.smallOff) return null; S.smallOff = true; smallJob = { st: [root], n: 0 }; return 'small shadows off'; },
    torch: () => { const t = C.torch; return t && t.castShadow && setMap(t, 256) ? 'torch shadow 256' : null; },   // (a smaller map, never castShadow = false)
  };
  const HI = ['pr', 'every2', 'bloom', 'box', 'far', 'map', 'every3', 'small', 'torch'], LO = ['every2', 'bloom', 'box', 'far', 'map', 'every3', 'small', 'torch', 'pr'];
  function stepDown() { for (const k of renderer.getPixelRatio() > 1.15 ? HI : LO) { const r = DOWN[k](); if (r) return say(r); } return false; }
  // the small-shadow cut, a few hundred objects a frame (one traverse of a whole town is a hitch of its own)
  function smallStep() {
    const J = smallJob; let k = 0;
    while (J.st.length && k++ < 400) {
      const o = J.st.pop(); for (const c of o.children) J.st.push(c);
      if (!o.isMesh || !o.castShadow || o.isSkinnedMesh || o.userData.shadowProxy || !o.geometry) continue;
      const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); const r = g.boundingSphere ? g.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() : 9;
      if (r < (o.isInstancedMesh ? 0.6 : 1.2)) { o.castShadow = false; J.n++; }
    }
    if (!J.st.length) { S.events.push('=small shadows off (' + J.n + ')'); smallJob = null; }
  }
  // busy: a fight, a chase, a drive, a boss, a cinematic, the tutorial — no resolution changes then (each is a hitch)
  const busy = () => {
    const G = C.G || {}, Z = window.ZA, t = document.getElementById('tut'), bb = document.getElementById('bossBar');
    return !!((t && t.classList.contains('show')) || G.heliCine || (G.chasing || 0) > 0 || (G.closeN || 0) > 0 || (G.t - (G.lastShot ?? -99)) < 6
      || (Z && Z.DRIVE && Z.DRIVE.active && Z.DRIVE.active()) || (bb && bb.classList.contains('on')));
  };
  function stepUp() {
    const pr = renderer.getPixelRatio(), to = Math.min(P.prCap, +(pr + 0.15).toFixed(2));
    if (to <= pr + 0.01) return;
    if (failN > 0 || S.upN >= 2) return;   // [steady] once it has had to step down, it stays put (going back up and down again = the picture jumping while you walk); at most 2 climbs a session
    if (to > S.prFail - 0.01 && goodRun < 45 * (1 + failN)) return;   // that ratio failed before: only after a long good spell (longer each time)
    S.upN = (S.upN || 0) + 1; renderer.setPixelRatio(to); resize(); S.events.push('+pixel ratio ' + to.toFixed(2));
  }
  const cam0 = { x: 0, y: 0, z: 0, q: null };
  S.tick = (dt, active) => {
    frame++;
    // [mob] the camera moving fast: the sun's shadow at least every 2nd frame (every 3rd shows as a lagging shadow)
    const cam = C.camera;
    if (cam) { const p = cam.position, q = cam.quaternion, d = Math.hypot(p.x - cam0.x, p.y - cam0.y, p.z - cam0.z), dq = cam0.q ? 2 * Math.acos(Math.min(1, Math.abs(q.dot(cam0.q)))) : 0;
      if (dt > 0 && (d / dt > 5 || dq / dt > 1.4)) fastT = 0.5; else fastT -= dt; cam0.x = p.x; cam0.y = p.y; cam0.z = p.z; cam0.q = (cam0.q || q.clone()).copy(q); }
    const every = fastT > 0 ? Math.min(P.shadowEvery, 2) : P.shadowEvery;
    if (renderer.shadowMap.autoUpdate !== (every <= 1)) renderer.shadowMap.autoUpdate = every <= 1;
    if (every > 1 && frame % every === 0) renderer.shadowMap.needsUpdate = true;
    // [mob] draw distance: eased to its new value over a couple of seconds (main.js follows MOB.farK)
    if (P.farK !== P.farKT) P.farK = P.farK > P.farKT ? Math.max(P.farKT, P.farK - dt * 0.15) : Math.min(P.farKT, P.farK + dt * 0.15);
    if (smallJob) smallStep();
    if (!active || Q.has('nogov')) { win.length = work.length = 0; winT = 0; return; }
    win.push(Math.min(dt, 0.25) * 1000); winT += dt;
    try { const tl = document.timeline && document.timeline.currentTime; if (tl != null) work.push(performance.now() - tl); } catch { }   // this frame's own work (script + submit) since the frame began
    if (winT < 1) return;
    const n = win.length, mean = win.reduce((a, b) => a + b, 0) / n, srt = win.slice().sort((a, b) => a - b), p95 = srt[Math.min(n - 1, Math.floor(n * 0.95))];
    const wk = work.length ? work.slice().sort((a, b) => a - b)[work.length >> 1] : 0;
    const fps = 1000 / mean; S.fps = fps; S.p95 = p95; S.work = wk; win.length = work.length = 0; winT = 0;
    if (cool > 0) { cool--; return; }
    if (fps < 40 || p95 > 40) { bad += fps < 25 ? 1.5 : 1; good = 0; goodRun = 0; if (bad >= 3) { bad = 0; if (stepDown()) cool = 2; } }
    else if (fps > 55 && p95 < 25) { good++; goodRun++; bad = Math.max(0, bad - 1);
      // headroom: every frame on time (p95 under ~18.5 ms) and this frame's own work under 70% of the 60 Hz budget
      if (good >= 8 && fps > 57 && p95 < 18.5 && wk < 11.7 && !busy()) { good = 0; stepUp(); } }
    else { bad = Math.max(0, bad - 0.5); good = 0; }
  };
  return S;
}

// ---- WebGL context loss (iOS drops it when memory runs short or the tab sits in the background)
export function guardContext(canvas, { onLost, onRestored, onGiveUp, waitMs = 5000 }) {
  let box = null, timer = 0;
  const show = (t, s) => {
    if (!box) { box = document.createElement('div'); box.id = 'glLost'; box.style.cssText = 'position:fixed;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(0,0,0,.82);color:#ece6da;font:600 22px Oswald,Arial Narrow,sans-serif;letter-spacing:.2em;text-align:center;padding:20px'; document.body.appendChild(box); }
    box.innerHTML = `<div>${t}</div><div style="font-size:13px;letter-spacing:.12em;opacity:.7;margin-top:10px;font-weight:400">${s}</div>`; box.style.display = 'flex';
  };
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();   // ...so the browser may give it back
    show('RECOVERING…', 'the graphics reset — your run is safe');
    try { onLost && onLost(); } catch (err) { console.error(err); }
    clearTimeout(timer); timer = setTimeout(() => { show('RELOADING…', 'picking up where you left off'); try { onGiveUp && onGiveUp(); } catch (err) { console.error(err); location.reload(); } }, waitMs);
  }, false);
  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(timer);
    try { onRestored && onRestored(); } catch (err) { console.error(err); }
    if (box) box.style.display = 'none';
  }, false);
}
