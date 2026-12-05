// Zombie_Apocalypse — accessibility options (Set up your run → ACCESSIBILITY, and the pause menu):
//   · damage numbers   — how hard each of your hits landed, floating up off the body (gold = headshot, red = kill)
//   · zombie counter   — how many of the dead are on the map, how many close by, and whether any are chasing you
//   · health bars      — a small bar over any zombie you've hurt (and bosses)
//   · danger arrows    — arrows at the screen edge pointing to zombies close behind / beside you (for anyone who can't hear them)
//   · bigger text      — the HUD and subtitles one size up
// Everything is drawn on one 2D canvas over the game (no extra 3D cost), and nothing runs for options that are off.
import * as THREE from 'three';
import { icon } from './icons.js';   // [design] the counter's zombie icon (was an emoji)

let E = null, cv = null, g = null, badge = null, gameT = 0;   // gameT: seconds of game time (bars fade 8 s of PLAY after a hit, however slow the frames)
const nums = [];   // { x, y, z, v, t, col, big }
const hurtSeen = new Map();   // zombie → time it was last hurt (bars show for hurt ones)
const V = new THREE.Vector3();
const lastHp = new WeakMap();   // [fix100] module-level so it can be cleared when a pooled zombie is put away / woken again
const losC = new Map();   // [fix100] unit → { t, ok }: can the camera see it (bars only for ones you can see)
let hudR = [], arrowBlock = [], rT = 0;   // [fix100] HUD + touch-button rects (cached every 1 s): bars/numbers skip them, arrows avoid them
const ZIC = icon('zombie');   // [design]

// [design] the compass: markers never sit on top of each other (an iPhone SE has ~170 px of compass for the objective,
// the events, the safehouse, SCHOOL / POLICE / HOSPITAL and N/E/S/W). A MutationObserver runs it each time #compass is refilled
// (main.js every frame; maple.places.js adds its labels just after, which fires it again). Widths are estimated from the
// text (no layout read). Most important first: the objective, the safehouse, events, then the letters. A marker that
// would overlap slides aside if there's room, else shrinks to its icon + distance, else (letters, events) steps out.
const CDZ_W = { 0: 7.2, 1: 6.6 };   // px per character at 11 px Oswald 600 (letters / pills)
let cmpW = 0;
export function declutterCompass(el, cw) {
  if (!el || !el.children.length) return;
  const items = [];
  for (const s of el.children) {
    const left = parseFloat(s.style.left); if (!isFinite(left) || s.style.display === 'none') continue;
    const pl = s.classList.contains('mhpl'), m = pl || s.classList.contains('m'), pr = pl ? 1.5 : !m ? 0 : s.classList.contains('evm') ? 1 : s.classList.contains('shm') ? 2 : 3;   // (mhpl: SCHOOL / POLICE / HOSPITAL, maps/maple.places.js)
    items.push({ s, x: left, pr, m, txt: s.textContent });
  }
  if (items.length < 2) return;
  const W = cw || cmpW || (cmpW = el.clientWidth) || 360;
  const wOf = (t, m) => t.length * (m ? CDZ_W[1] : CDZ_W[0]) + (m ? 16 : 4);
  items.sort((a, b) => b.pr - a.pr || Math.abs(a.x - W / 2) - Math.abs(b.x - W / 2));
  const placed = [];
  const free = (x, w) => { for (const p of placed) if (Math.abs(x - p.x) < (w + p.w) / 2 + 3) return false; return x - w / 2 >= -2 && x + w / 2 <= W + 2; };
  const fit = (it, w) => { if (free(it.x, w)) return it.x; if (!it.m) return null; /* N/E/S/W never move: they'd lie */ for (let d = 6; d <= 54; d += 6) for (const x of [it.x + d, it.x - d]) if (free(x, w)) return x; return null; };
  for (const it of items) {
    let w = wOf(it.txt, it.m), x = fit(it, w);
    if (x == null && it.m) {   // icon + distance only ("▼ POLICE 95m" → "▼ 95m")
      const mm = /^(\S+)\s.*?(\d+m)$/.exec(it.txt.trim());
      if (mm) { const t = mm[1] + ' ' + mm[2]; const w2 = wOf(t, true), x2 = fit(it, w2); if (x2 != null || it.pr === 3) { it.s.textContent = t; it.s.classList.add('cdz'); w = w2; x = x2 != null ? x2 : it.x; } }
    }
    if (x == null) { if (it.pr === 3) x = it.x; else { it.s.style.display = 'none'; continue; } }
    if (x !== it.x) it.s.style.left = x.toFixed(1) + 'px';
    placed.push({ x, w });
  }
}

// [design] blood on the screen: a splatter round the edges (drawn once, then only its opacity changes: a GPU layer, no per-frame
// drawing) that flashes in when you're hit and stays faintly while your health is low
let bloodEl = null, bloodA = 0;
function makeBlood() {
  const c = document.createElement('canvas'); c.width = 640; c.height = 360; const x = c.getContext('2d');
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const edgePt = () => { const s = rnd() * 4 | 0, t = rnd(); return s === 0 ? [t * 640, rnd() * 40] : s === 1 ? [t * 640, 360 - rnd() * 30] : s === 2 ? [rnd() * 60, t * 360] : [640 - rnd() * 60, t * 360]; };
  const vg = x.createRadialGradient(320, 180, 120, 320, 180, 400); vg.addColorStop(0, 'rgba(90,0,0,0)'); vg.addColorStop(1, 'rgba(90,0,0,.55)'); x.fillStyle = vg; x.fillRect(0, 0, 640, 360);
  // splats: clusters of small overlapping blobs (irregular edges, not round dots), only in a band round the edge, thicker in the corners
  const splat = (px, py, R, a) => { const n = 7 + (rnd() * 9 | 0); for (let k = 0; k < n; k++) { const an = rnd() * 7, d = R * rnd() * 0.75, r = R * (0.25 + rnd() * 0.4);
      const g = x.createRadialGradient(px + Math.cos(an) * d, py + Math.sin(an) * d, 0, px + Math.cos(an) * d, py + Math.sin(an) * d, r); g.addColorStop(0, `rgba(105,4,3,${a})`); g.addColorStop(0.75, `rgba(80,2,2,${a * 0.85})`); g.addColorStop(1, 'rgba(60,0,0,0)');
      x.fillStyle = g; x.beginPath(); x.arc(px + Math.cos(an) * d, py + Math.sin(an) * d, r, 0, 7); x.fill(); }
    for (let k = 0, m = 3 + (rnd() * 6 | 0); k < m; k++) { const an = rnd() * 7, d = R * (1.1 + rnd() * 1.2); x.fillStyle = `rgba(95,3,2,${a * 0.9})`; x.beginPath(); x.ellipse(px + Math.cos(an) * d, py + Math.sin(an) * d, 0.8 + rnd() * 2.2, 0.6 + rnd() * 1.4, an, 0, 7); x.fill(); }   // flecks
  };
  const corners = [[0, 0], [640, 0], [0, 360], [640, 360]];
  for (const [cx, cy] of corners) for (let k = 0; k < 4; k++) splat(cx + (cx ? -1 : 1) * rnd() * 70, cy + (cy ? -1 : 1) * rnd() * 50, 22 + rnd() * 26, 0.55 + rnd() * 0.3);
  for (let i = 0; i < 14; i++) { const [px, py] = edgePt(); splat(px, py, 8 + rnd() * 14, 0.4 + rnd() * 0.35); }
  for (let i = 0; i < 7; i++) { const px = 20 + rnd() * 600, L = 18 + rnd() * 55, w = 1.2 + rnd() * 2.4, a = 0.55 + rnd() * 0.3;   // drips down from the top edge
    const g = x.createLinearGradient(0, 0, 0, L); g.addColorStop(0, `rgba(100,3,2,${a})`); g.addColorStop(1, `rgba(90,2,2,${a * 0.8})`); x.fillStyle = g; x.fillRect(px - w / 2, 0, w, L); x.beginPath(); x.arc(px, L, w * 0.95, 0, 7); x.fill(); }
  bloodEl = document.createElement('div'); bloodEl.id = 'accBlood';
  bloodEl.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:2;opacity:0;background:url(${c.toDataURL('image/png')}) center / 100% 100% no-repeat;will-change:opacity;transition:opacity .18s linear`;
  document.body.appendChild(bloodEl);
}
function bloodTick(G, P, play) {
  const tgt = !play || !P ? 0 : Math.max(0, Math.min(0.78, (G.hurtFlash || 0) * 0.8 + Math.max(0, 0.4 - P.hp / (P.maxHp || 100)) * 1.4));
  if (Math.abs(tgt - bloodA) < 0.015 && !(tgt === 0 && bloodA > 0)) return;
  bloodA = tgt; if (!bloodEl) { if (tgt <= 0) return; makeBlood(); }
  bloodEl.style.opacity = bloodA.toFixed(3);
}

// [design] at most two messages at once (desktop + tablet; phones already show one at a time, main.js mobToast): the rest wait
// their turn instead of stacking four deep. A toast that arrives while two are up is taken out and comes back as a copy later.
function toastQueue() {
  const tb = document.getElementById('toasts'); if (!tb || !window.MutationObserver) return;
  const Q = []; let mine = false;
  const live = () => { let n = 0; for (const t of tb.children) if (!t.classList.contains('out')) n++; return n; };
  const pump = () => { while (Q.length && live() < 2) { const c = Q.shift(); mine = true; tb.appendChild(c); mine = false; setTimeout(() => c.classList.add('out'), 3000); setTimeout(() => c.remove(), 3800); } };
  new MutationObserver(recs => {
    if (mine || document.body.classList.contains('phone')) return;
    for (const r of recs) for (const n of r.addedNodes) { if (n.nodeType !== 1 || n._tq || !n.parentNode) continue;
      if (live() > 2 || Q.length) { const c = n.cloneNode(true); c._tq = true; n.remove(); Q.push(c); if (Q.length > 5) Q.shift(); } }
    pump();
  }).observe(tb, { childList: true });
  setInterval(pump, 500);
}

export const OPTS = [
  ['dmgNums', 'Damage numbers', 'how hard each hit lands, floating off the body'],
  ['zCount', 'Zombie counter', 'how many are on the map, near you, and chasing you'],
  ['zBars', 'Zombie health bars', 'a small bar over any zombie you\'ve hurt'],
  ['danger', 'Danger arrows', 'arrows at the screen edge point at zombies close behind you'],
  ['bigText', 'Bigger text', 'the HUD and subtitles one size up'],
];
const on = k => !!(E && E.save.acc && E.save.acc[k]);

export function init(env) {
  E = env; E.save.acc = E.save.acc || { zCount: true };
  cv = document.createElement('canvas'); cv.id = 'accCv';
  cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:6';
  document.body.appendChild(cv); g = cv.getContext('2d');
  badge = document.createElement('div'); badge.id = 'zCount'; badge.className = 'hud';
  document.body.appendChild(badge);
  // [design] hold ? (or F1) to see the key list again; it fades after your first runs (main.js fadeHelp)
  { const hk = (e, on) => { if (e.code !== 'Slash' && e.code !== 'F1') return; if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; if (e.code === 'F1') e.preventDefault(); document.body.classList.toggle('helpOn', on); };
    addEventListener('keydown', e => hk(e, true)); addEventListener('keyup', e => hk(e, false)); addEventListener('blur', () => document.body.classList.remove('helpOn')); }
  toastQueue();
  { const cmp = document.getElementById('compass');   // [design] the compass declutter (see declutterCompass)
    if (cmp && window.MutationObserver) { new MutationObserver(() => { try { declutterCompass(cmp); } catch (e) { } }).observe(cmp, { childList: true });
      const rw = () => { cmpW = 0; }; addEventListener('resize', rw); addEventListener('orientationchange', rw); } }
  const st = document.createElement('style');
  st.textContent = `#zCount { position: fixed; left: 50%; transform: translateX(-50%); top: calc(env(safe-area-inset-top, 0px) + 96px); z-index: 7; display: none; gap: 10px; align-items: center; padding: 5px 12px; border-radius: 3px; background: rgba(10,10,9,.62); border: 1px solid rgba(255,255,255,.12); color: #ece6da; font: 500 13px Oswald, sans-serif; letter-spacing: .12em; white-space: nowrap; pointer-events: none; }
body.phone #zCount { font-size: 12px; padding: 3px 9px; gap: 6px; letter-spacing: .08em; } #zCount.mobMini { gap: 5px; } /* [mob] */
#zCount b { color: #ff8a70; font-weight: 600; } #zCount .ch { color: #ff4a3a; }
body.playing.accZ #zCount { display: flex; }
#zCount.accOff, body.bagopen #zCount, body.tcBag #zCount, body.paused #zCount, body:has(.screen.show) #zCount { display: none !important; } /* [fix100] */
#pause .accPause { text-align: left; margin: 10px 0 6px; } #pause .accPause .opt { margin: 0 0 6px !important; padding: 8px 12px !important; text-transform: none !important; letter-spacing: .04em !important; color: var(--bone, #ece6da) !important; font: 500 14px Oswald, sans-serif; border: 1px solid var(--edge, rgba(255,255,255,.1)); } #pause .accPause .opt small { text-transform: none !important; letter-spacing: 0 !important; } #pause .accPause .accHead { margin: 6px 0 6px; font-size: 11px; letter-spacing: .28em; color: #d8c27a; } /* [fix100] like #who */
body.accBig #vitals, body.accBig #weapon { zoom: calc(var(--ui, 1) * 1.12) !important; } body.accBig #slots { zoom: calc(var(--ui, 1) * 1.1) !important; } html.touch body.accBig #slots { zoom: .9 !important; } body.accBig #zCount { font-size: 15px; } body.accBig.accBig #tutTitle { font-size: 120% !important; } body.accBig.accBig #tutText { font-size: 115% !important; } body.accBig #tc .tb em { font-size: 12.5px !important; } /* [fix100] bigger text */
body.accBig #caption { font-size: 22px !important; } body.accBig #objList, body.accBig .toast, body.accBig #prompt { font-size: 115% !important; } body.accBig #clock .d, body.accBig #obj .ch { font-size: 14px !important; }
#who .accHead { margin: 14px 0 4px; font-size: 11px; letter-spacing: .28em; color: #d8c27a; }
#who .accHead, #pause .accPause .accHead { display: flex; align-items: center; gap: 10px; padding-top: 12px; border-top: 1px solid rgba(255,255,255,.08); } #who .accHead::after, #pause .accPause .accHead::after { content: ''; flex: 1; height: 1px; background: linear-gradient(90deg, rgba(216,194,122,.35), transparent); } /* [push] one section look */
#pause .accPause .opt { align-items: center; gap: 12px; border-radius: 2px; background: rgba(255,255,255,.035); } #pause .accPause .opt span { min-width: 0; } #pause .accPause .opt small { display: block; margin-top: 2px; font: 400 12px/1.3 'Special Elite', monospace; color: var(--muted, #9b9486); } /* [push] */
@media (max-height: 960px) { html:not(.touch) #pause .accPause { display: grid; grid-template-columns: 1fr 1fr; column-gap: 8px; } html:not(.touch) #pause .accPause .accHead { grid-column: 1 / -1; } } /* [push] two-wide like the settings above */
@media (max-height: 540px) { html.touch #pause .accPause { display: grid; grid-template-columns: 1fr 1fr; column-gap: 8px; } html.touch #pause .accPause .accHead { grid-column: 1 / -1; } } /* [push] */`;
  document.head.appendChild(st);
  // every hit YOU land fires C.events.hitmarker (after the hp comes off, before hurt/kill): the damage is what came off
  const prevHurt = E.C.events.hurt;
  E.C.events.hurt = (v, dmg, by, info) => {
    prevHurt && prevHurt(v, dmg, by, info); if (v && v.zombie) hurtSeen.set(v, gameT);
    // [fix100] combat.damage fires hitmarker, then hurt with the REAL damage: correct the number we just spawned
    const n = nums[nums.length - 1]; if (n && n.who === v && n.t === 0 && !n.real && by && by.isPlayer && dmg > 0) { n.v = Math.max(1, Math.round(dmg)); n.real = true; }
  };
  const prevHit = E.C.events.hitmarker;
  E.C.events.hitmarker = (v, killed, head, realDmg) => {
    prevHit && prevHit(v, killed, head, realDmg);
    if (!v || !v.s) return;
    const before = lastHp.has(v) && lastHp.get(v) > v.hp ? lastHp.get(v) : (v.maxHp || 100), dmg = Math.max(1, Math.round(typeof realDmg === 'number' ? realDmg : before - v.hp));   // [fix100] real dmg if passed
    if (killed) lastHp.delete(v); else lastHp.set(v, v.hp);   // [fix100]
    if (v.zombie) hurtSeen.set(v, gameT);
    if (!on('dmgNums')) return;
    const p = v.s.pos, h = (v.sizeK || 1) * 1.75;
    nums.push({ x: p.x + (Math.random() - 0.5) * 0.4, y: (v.s.gy || 0) + h * (head ? 1 : 0.75), z: p.z + (Math.random() - 0.5) * 0.4, v: dmg, t: 0,
      col: killed ? '#ff4a3a' : head ? '#ffd24a' : '#ffffff', head: !!head, kill: !!killed, who: v, real: typeof realDmg === 'number', los: seen(v) });   // [fix100] los
    if (nums.length > 40) nums.shift();
  };
  addOptions();
  sync();
}
function sync() {
  document.body.classList.toggle('accZ', on('zCount'));
  document.body.classList.toggle('accBig', on('bigText'));
}
// the options: a section on "Set up your run", and the same toggles in the pause menu
function addOptions() {
  const mk = (where, cls) => {
    if (!where || where.querySelector('.' + cls)) return;
    const box = document.createElement('div'); box.className = cls;
    box.innerHTML = '<div class="accHead lbl">ACCESSIBILITY</div>' + OPTS.map(([k, t, d]) => `<label class="opt"><span>${t}<small>${d}</small></span><input type="checkbox" data-acc="${k}"></label>`).join('');
    where.appendChild(box);
    for (const i of box.querySelectorAll('input')) { i.checked = on(i.dataset.acc); i.onchange = () => { E.save.acc[i.dataset.acc] = i.checked; E.writeSave && E.writeSave(); sync(); for (const j of document.querySelectorAll(`input[data-acc="${i.dataset.acc}"]`)) j.checked = i.checked; }; }
  };
  mk(document.querySelector('#who .opts'), 'accWho');
  const pz = document.querySelector('#pause .center-panel'), keys = pz && pz.querySelector('.keys');
  if (pz && !pz.querySelector('.accPause')) { const holder = document.createElement('div'); if (keys) pz.insertBefore(holder, keys); else pz.appendChild(holder); mk(holder, 'accPause'); }
}

// [fix100] can the camera see this body (cached 0.25 s per unit)
function seen(u) {
  const W0 = E.C.world; if (!W0 || !W0.los || !u || !u.s) return true;
  const c = losC.get(u); if (c && gameT - c.t < 0.25) return c.ok;
  const p = u.s.pos, ok = !!W0.los(E.camera.position.clone(), new THREE.Vector3(p.x, (u.s.gy || 0) + (u.sizeK || 1) * 1.5, p.z));
  losC.set(u, { t: gameT, ok }); return ok;
}
// [fix100] HUD / touch rects, every 1 s; and the counter goes under the compass (and under the boss bar when one is up)
function cacheRects() {
  const vis = el => { if (!el) return null; const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return null; const cs = getComputedStyle(el); return cs.visibility === 'hidden' || +cs.opacity < 0.05 ? null : r; };
  const id = k => vis(document.getElementById(k));
  const touch = [...document.querySelectorAll('#tc .tb')].map(vis).filter(Boolean), tut = id('tut'), vit = id('vitals');
  hudR = ['vitals', 'weapon', 'slots', 'compass', 'zCount', 'obj', 'clock', 'tut', 'caption', 'prompt', 'bossBar', 'help'].map(id).filter(Boolean).concat(touch);
  arrowBlock = touch.concat([tut, vit].filter(Boolean));
  if (badge && !document.body.classList.contains('phone')) {   // [mob] phones: lanes() places it
    const cp = id('compass'), bb = document.getElementById('bossBar');
    let top = cp ? cp.bottom + 6 : 60;
    if ((document.body.classList.contains('bossOn') || (bb && bb.classList.contains('on'))) && bb) { const r = bb.getBoundingClientRect(); if (r.height > 1) top = Math.max(top, r.bottom + 6); else top += 48; }
    const zm = parseFloat(getComputedStyle(badge).zoom) || 1;
    badge.style.top = (top / zm).toFixed(1) + 'px';
  }
}
// [mob] phones: the top-centre lanes — clock (+compass), then the caption, then #zCount, then the boss bar — each placed
// below the one above from measured rects, centred in the free gap between the left panels and the right-hand buttons / slots.
// Also keeps the weapon slots a few px above the JUMP / BAG ring (touch). Runs 5x a second; writes only when a value changes.
const mobSet = (el, k, v) => { if (!el || el['_mob' + k] === v) return; el['_mob' + k] = v; if (v == null) el.style.removeProperty(k); else el.style.setProperty(k, v, 'important'); };
function mobRect(el) { if (!el) return null; const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return null; const cs = getComputedStyle(el); return cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05 ? null : r; }
function mobGap(y0, y1, W) {   // free [L, R] across the band y0..y1
  let L = 8, R = W - 8; const cx = W / 2;
  const els = [...document.querySelectorAll('#vitals, #obj, #slots, #tcT .tb, #tc .tb, #mpChatBtn')];
  for (const el of els) { const r = mobRect(el); if (!r || r.bottom < y0 || r.top > y1) continue; if (r.right <= cx + 40) L = Math.max(L, r.right + 6); else if (r.left >= cx - 40) R = Math.min(R, r.left - 6); }
  return [L, R];
}
function mobPlace(el, top, L, R, maxW) {   // fixed, centred in [L, R]; zoom-aware (WebKit zooms offsets too)
  const cx = innerWidth / 2, cw = Math.min(cx - L, R - cx) * 2, zm = parseFloat(getComputedStyle(el).zoom) || 1;
  let w = Math.max(120, Math.min(maxW, R - L)); const ew = Math.min(w, el.getBoundingClientRect().width || w);
  const centred = cw >= ew * 0.7, mid = centred ? cx : (L + R) / 2; if (centred) w = Math.max(120, Math.min(w, cw));   // screen centre (a bit narrower if need be), else the middle of the free gap
  mobSet(el, 'top', (top / zm).toFixed(1) + 'px'); mobSet(el, 'bottom', 'auto'); mobSet(el, 'left', (mid / zm).toFixed(1) + 'px'); mobSet(el, 'max-width', (w / zm).toFixed(1) + 'px');
}
function mobUnplace(el) { if (el) for (const k of ['top', 'bottom', 'left', 'max-width', 'width']) mobSet(el, k, null); }
function lanes() {
  const B = document.body; if (!B.classList.contains('touch')) return;
  const W = innerWidth, H = innerHeight, phone = B.classList.contains('phone');
  // weapon slots (phone + tablet): 7 px above the highest right-hand ring button under them, never up into the top row
  const sl = document.getElementById('slots'), sr = mobRect(sl);
  if (sl && sr) {
    let lim = H; for (const b of document.querySelectorAll('#tcR .tb')) { const r = mobRect(b); if (r && r.right > sr.left && r.left < sr.right && r.top > sr.top - 4) lim = Math.min(lim, r.top); }
    let topRow = 0; for (const b of document.querySelectorAll('#tcT .tb, #tcT #mpChatBtn')) { const r = mobRect(b); if (r) topRow = Math.max(topRow, r.bottom); }
    const want = Math.max(topRow + 4, Math.min(sr.top, lim - 7 - sr.height));
    if (Math.abs(want - sr.top) > 1) { const zm = parseFloat(getComputedStyle(sl).zoom) || 1, cur = parseFloat(getComputedStyle(sl).top) || 0; mobSet(sl, 'top', (cur + (want - sr.top) / zm).toFixed(1) + 'px'); }
    B.classList.toggle('mobSlotTight', sr.height + topRow + 4 + 7 > lim);   // [mob] no room even up top: index.html shrinks the labels
  }
  if (!phone) {   // [mob] tablets: only the boss bar moves — under the compass / caption (cacheRects then puts #zCount under it)
    const bb = document.getElementById('bossBar');
    if (bb && bb.classList.contains('on')) { let yy = 0; for (const k of ['compass', 'caption']) { const e = document.getElementById(k), r = (k !== 'caption' || e.classList.contains('show')) && mobRect(e); if (r && r.left < W / 2 + 80 && r.right > W / 2 - 80) yy = Math.max(yy, r.bottom); } const [L, R] = mobGap(yy, yy + 50, W); mobPlace(bb, yy + 6, L, R, Math.min(560, W * 0.5)); }
    return;
  }
  const clk = mobRect(document.getElementById('clock')), cpE = document.getElementById('compass'), cp = cpE && cpE.getBoundingClientRect().height > 2 && getComputedStyle(cpE).display !== 'none' ? cpE.getBoundingClientRect() : null;   // [design] (the compass's place counts even while a caption has faded it: the counter mustn't jump onto it when it comes back)
  let y = Math.max(clk ? clk.bottom : 44, cp ? cp.bottom : 0) + 4;
  // caption, then the counter — unless the tutorial card sits in the lane: then the counter stays up top, the card under it (touch.js), the caption under the card
  const cap = document.getElementById('caption'), capOn = cap && cap.classList.contains('show') && cap.textContent.trim();
  const tr = mobRect(document.getElementById('tut')), tutIn = !!(tr && tr.top < y + 60 && tr.left < W / 2 + 100 && tr.right > W / 2 - 100);
  const zc = () => { if (!badge) return; const r0 = mobRect(badge); if (!r0) return; const [L, R] = mobGap(y, y + r0.height, W); mobPlace(badge, y, L, R, W); badge.classList.toggle('mobMini', R - L < 300 || H < 400); const r = badge.getBoundingClientRect(); y = r.bottom + 5; };
  zc();   // [design] the counter always sits right under the clock / compass (it used to drop under the caption, mid-screen)
  if (tutIn) { if (tr.bottom + 24 < H * 0.72) y = Math.max(y, tr.bottom + 4); }
  /* [wave3] while touch.js's free-spot placer has moved the caption (its lane spot was covered), leave it there: the two
     used to take turns writing it and the caption jumped top <-> bottom a few times each time it appeared */
  let capOwned = false; try { const d = window.ZA_CAPDBG && window.ZA_CAPDBG(); capOwned = !!(d && d.capMine && cap && (capOn || +getComputedStyle(cap).opacity > 0.05));   /* (and while it fades out) */ } catch { }
  if (cap && !capOwned) { const [L, R] = mobGap(y, y + 70, W); mobPlace(cap, y, L, R, Math.min(W * 0.62, 640)); mobSet(cap, 'min-width', '0px'); }
  if (capOn) { const r = cap.getBoundingClientRect(); if (r.height > 2) y = r.bottom + 4; }
  // boss bar
  const bb = document.getElementById('bossBar');
  if (bb && bb.classList.contains('on')) { { const pr = mobRect(document.getElementById('prompt')); if (pr && pr.top < y + 40 && pr.bottom > y - 4 && pr.left < W / 2 + 120 && pr.right > W / 2 - 120) y = pr.bottom + 5; }   // [mob] the USE prompt (touch.js places it) when it's up there
    const [L, R] = mobGap(y, y + 40, W); mobPlace(bb, y, L, R, W * 0.44); mobSet(bb, 'width', (Math.max(120, Math.min(W * 0.44, R - L)) / (parseFloat(getComputedStyle(bb).zoom) || 1)).toFixed(1) + 'px'); }
}
let laneT = 0;
const hitsHud = (x, y, pad = 0) => { for (const r of hudR) if (x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad) return true; return false; };

let cT = 0, cbT = 0;
export function update(dt) {
  if (!E) return;
  const W = innerWidth, H = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const P = E.P(), G = E.G, cam = E.camera, play = G.state === 'play' && P && P.s;
  try { bloodTick(G, P && P.s ? P : null, play && P.alive !== false); } catch (e) { }   // [design]
  if (!play) { nums.length = 0; if (badge) badge.classList.add('accOff'); document.body.classList.remove('accCombat'); return; }
  gameT += dt;
  if ((laneT -= dt) <= 0) { laneT = 0.2; try { lanes(); } catch (e) { } }   // [mob]
  if ((rT -= dt) <= 0) { rT = 1; cacheRects(); for (const u of E.Z.list) if (!u.active || !u.alive) { lastHp.delete(u); hurtSeen.delete(u); losC.delete(u); } }   // [fix100] cleared on wake
  const zs = E.Z.list.filter(u => u.alive && u.active);
  if (badge) badge.classList.toggle('accOff', G.phase === 'calm' || !zs.length);   // [fix100]
  if ((cbT -= dt) <= 0) { cbT = 0.5; let ch = 0; for (const u of zs) if (u.z && u.z.state === 'chase' && u.z.tgt === P && u.s.pos.distanceTo(P.s.pos) < 14) { ch = 1; break; } document.body.classList.toggle('accCombat', !!ch); }   // [design] in a fight: tip cards wait (hud.css)
  // the counter
  if (on('zCount') && (cT -= dt) <= 0) {
    cT = 0.3; let near = 0, chase = 0;
    for (const u of zs) { const d = u.s.pos.distanceTo(P.s.pos); if (d < 25) near++; if (u.z && u.z.state === 'chase' && u.z.tgt === P) chase++; }
    if (badge.classList.contains('mobMini')) badge.innerHTML = `${ZIC}<span><b>${zs.length}</b></span><span>· <b>${near}</b> NEAR</span>${chase ? `<span class="ch">· ${chase} CHASING</span>` : ''}`; else   // [mob] small phones: icon + numbers
    badge.innerHTML = `${ZIC}<span><b>${zs.length}</b> ON THE MAP</span><span>· <b>${near}</b> NEAR YOU</span>${chase ? `<span class="ch">· ${chase} CHASING YOU</span>` : ''}`;
  }
  const toScreen = (x, y, z) => { V.set(x, y, z).project(cam); return V.z < 1 && V.z > -1 ? [(V.x + 1) / 2 * W, (1 - V.y) / 2 * H] : null; };
  // health bars over the hurt ones (and bosses), close enough to matter
  if (on('zBars')) {
    for (const u of zs) {
      const d = u.s.pos.distanceTo(P.s.pos); if (d > 30) continue;
      const hurt = hurtSeen.get(u); if (!(u.bossT || (hurt != null && gameT - hurt < 8 && u.hp < u.maxHp))) continue;
      const sp = toScreen(u.s.pos.x, (u.s.gy || 0) + (u.sizeK || 1) * 1.95 + 0.15, u.s.pos.z); if (!sp || hitsHud(sp[0], sp[1], 30) || !seen(u)) continue;   // [fix100]
      const w = Math.max(28, 60 - d * 1.2), f = Math.max(0, Math.min(1, u.hp / (u.maxHp || 100)));
      g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(sp[0] - w / 2 - 1.5, sp[1] - 1.5, w + 3, 7);   /* [design] a framed bar: dark case, faint empty track, the fill, a highlight line on top */
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(sp[0] - w / 2, sp[1], w, 4);
      g.fillStyle = f > 0.5 ? '#d2b24a' : f > 0.25 ? '#e0802c' : '#e23a2a'; g.fillRect(sp[0] - w / 2, sp[1], w * f, 4);
      g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(sp[0] - w / 2, sp[1], w * f, 1);
    }
  }
  // damage numbers: float up and fade
  if (nums.length) {
    g.textAlign = 'center'; g.lineJoin = 'round';
    for (let i = nums.length - 1; i >= 0; i--) {
      const n = nums[i]; n.t += dt; if (n.t > 1.2) { nums.splice(i, 1); continue; }
      if (!n.kill && n.who && !n.who.alive) { n.kill = true; n.col = '#ff4a3a'; }
      const sp = toScreen(n.x, n.y + n.t * 0.9, n.z); if (!sp || !n.los || hitsHud(sp[0], sp[1], 14)) continue;   // [fix100]
      const a = n.t < 0.15 ? n.t / 0.15 : 1 - Math.max(0, n.t - 0.7) / 0.5, sz = (n.head || n.kill ? 24 : 18) * (1 + Math.max(0, 0.25 - n.t) * 1.6) * (on('bigText') ? 1.25 : 1);   // [fix100] x1.25
      g.globalAlpha = Math.max(0, a); g.font = `700 ${sz}px Oswald, sans-serif`;
      const txt = n.v + (n.head ? '!' : '') + (n.tag ??= (n.who && n.who.zTag ? n.who.zTag(n) : ''));   /* [content] ARMOR / a special's name (zombies.js) */
      g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 4; g.strokeText(txt, sp[0], sp[1]); g.fillStyle = n.col; g.fillText(txt, sp[0], sp[1]);
    }
    g.globalAlpha = 1;
  }
  // danger arrows: zombies within 12 m that you can't see (behind / off screen), pointing from the screen edge
  if (on('danger')) {
    const fwd = new THREE.Vector3(); cam.getWorldDirection(fwd); const yawC = Math.atan2(fwd.x, fwd.z);
    for (const u of zs) {
      const dx = u.s.pos.x - P.s.pos.x, dz = u.s.pos.z - P.s.pos.z, d = Math.hypot(dx, dz); if (d > 12) continue;
      const sp = toScreen(u.s.pos.x, (u.s.gy || 0) + 1.2, u.s.pos.z);
      if (sp && sp[0] > 0 && sp[0] < W && sp[1] > 0 && sp[1] < H) continue;   // you can see it
      let a = Math.atan2(dx, dz) - yawC; a = Math.atan2(Math.sin(a), Math.cos(a));   // 0 = ahead, ±π = behind
      const R = Math.min(W, H) * 0.42, k = 1 - d / 12, sz = 14 + k * 14;
      // [fix100] clamp into a safe rect, then slide in toward the middle until clear of touch buttons, #tut and #vitals
      let cx = Math.max(sz + 10, Math.min(W - sz - 10, W / 2 + Math.sin(-a) * R * (W / Math.min(W, H)) * 0.9)), cy = Math.max(sz + 10, Math.min(H - sz - 10, H / 2 - Math.cos(a) * R));
      for (let s = 0; s < 14; s++) { let hit = false; for (const r of arrowBlock) if (cx > r.left - sz && cx < r.right + sz && cy > r.top - sz && cy < r.bottom + sz) { hit = true; break; } if (!hit) break; cx += (W / 2 - cx) * 0.12; cy += (H / 2 - cy) * 0.12; }
      g.save(); g.translate(cx, cy); g.rotate(-a); g.globalAlpha = 0.45 + k * 0.5;
      g.fillStyle = '#ff3a2a'; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, -sz); g.lineTo(sz * 0.7, sz * 0.5); g.lineTo(0, sz * 0.15); g.lineTo(-sz * 0.7, sz * 0.5); g.closePath(); g.stroke(); g.fill();
      g.restore();
    }
    g.globalAlpha = 1;
  }
}
