// Zombie_Apocalypse — the first thing you see: may the game use your MICROPHONE (talking to friends in multiplayer) and
// show NOTIFICATIONS (achievements)? Yes or No for each. The game is already loading behind it the whole time.
// The answers are remembered (localStorage 'za_perm'); the game never turns either on without asking:
//   mic 'no'   → the first time you go to talk in multiplayer it asks again (voice.js / mp.js askMic)
//   notif 'no' → the first achievement you earn asks whether to show achievement pop-ups from now on
import { icon } from './icons.js';   // [design] line icons instead of emoji
const KEY = 'za_perm';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const write = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { } };
const P = read() || { mic: null, notif: null };
window.ZA_PERM = P;
export const perm = P;
export function setPerm(k, v) { P[k] = v; write(P); }

// a system notification too (where the browser allows it) — only if the player said yes
window.ZA_NOTIFY = (title, body) => {
  try { if (P.notif === 'yes' && 'Notification' in window && Notification.permission === 'granted' && document.hidden) new Notification(title, { body, icon: 'icon-192.png', silent: true }); } catch { }
};

const CSS = `#perm { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: max(16px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom)); color: #ece6da; font: 15px Oswald, Arial Narrow, sans-serif; overflow: auto;
  background: radial-gradient(ellipse at 50% 38%, rgba(70,14,10,.55), rgba(0,0,0,0) 60%), radial-gradient(ellipse at 50% 50%, rgba(8,6,6,.9), #030202 85%); animation: permIn .5s ease-out; }
@keyframes permIn { from { opacity: 0; } }
@keyframes permPanel { from { opacity: 0; transform: translateY(16px) scale(.985); } }
#perm .pb { position: relative; width: min(580px, 100%); box-sizing: border-box; padding: 26px 26px 20px; border-radius: 4px; animation: permPanel .5s cubic-bezier(.2,.8,.2,1);
  background: linear-gradient(#c62a1e, #c62a1e) 0 0 / 100% 3px no-repeat, linear-gradient(165deg, rgba(30,27,24,.98), rgba(11,10,9,.98));
  border: 1px solid rgba(255,255,255,.09); box-shadow: 0 40px 120px rgba(0,0,0,.8), 0 0 0 1px rgba(0,0,0,.6), inset 0 1px 0 rgba(255,255,255,.05); }
#perm .pb::after { content: ''; position: absolute; inset: 7px; pointer-events: none; opacity: .5;
  background: linear-gradient(#ece6da, #ece6da) left top / 12px 1px, linear-gradient(#ece6da, #ece6da) left top / 1px 12px, linear-gradient(#ece6da, #ece6da) right top / 12px 1px, linear-gradient(#ece6da, #ece6da) right top / 1px 12px,
    linear-gradient(#ece6da, #ece6da) left bottom / 12px 1px, linear-gradient(#ece6da, #ece6da) left bottom / 1px 12px, linear-gradient(#ece6da, #ece6da) right bottom / 12px 1px, linear-gradient(#ece6da, #ece6da) right bottom / 1px 12px; background-repeat: no-repeat; }
#perm .eye { font: 500 11px Oswald, sans-serif; letter-spacing: .45em; color: #c62a1e; text-transform: uppercase; display: flex; align-items: center; gap: 10px; }
#perm .eye::before { content: ''; width: 22px; height: 1px; background: currentColor; }
#perm h2 { margin: 4px 0 6px; font: 400 40px/1 'Bebas Neue', Oswald, sans-serif; letter-spacing: .08em; text-shadow: 0 2px 18px rgba(0,0,0,.6); }
#perm .sub { color: #a39d90; font: 13px/1.5 'Special Elite', 'Courier New', monospace; letter-spacing: .03em; margin-bottom: 16px; }
#perm .row { display: flex; gap: 14px; align-items: center; padding: 14px; margin-top: 8px; flex-wrap: wrap; background: linear-gradient(160deg, rgba(255,255,255,.045), rgba(255,255,255,.012)); border: 1px solid rgba(255,255,255,.08); border-radius: 3px; transition: border-color .2s, background .2s; }
#perm .row.done { border-color: rgba(255,255,255,.16); }
#perm .ic { width: 46px; height: 46px; flex: none; display: grid; place-items: center; border-radius: 50%; color: #e8c870; background: radial-gradient(circle at 50% 35%, rgba(232,200,112,.16), rgba(0,0,0,.35)); border: 1px solid rgba(232,200,112,.35); box-shadow: inset 0 0 12px rgba(0,0,0,.5); }
#perm .ic svg { width: 24px; height: 24px; }
#perm .tx { flex: 1 1 220px; min-width: 0; } #perm .tx b { display: block; font: 400 22px/1.05 'Bebas Neue', Oswald, sans-serif; letter-spacing: .12em; } #perm .tx small { display: block; color: #a39d90; font-size: 13px; line-height: 1.4; margin-top: 3px; }
#perm .yn { display: flex; flex: none; padding: 3px; gap: 3px; background: rgba(0,0,0,.45); border: 1px solid rgba(255,255,255,.08); border-radius: 4px; }
#perm button { font: 500 14px Oswald, sans-serif; letter-spacing: .2em; padding: 10px 18px; min-width: 74px; min-height: 44px; border-radius: 2px; cursor: pointer; border: 1px solid transparent; background: transparent; color: #a39d90; transition: background .18s, color .18s, border-color .18s, transform .1s, box-shadow .18s; touch-action: manipulation; }
#perm .yn button:hover { color: #ece6da; background: rgba(255,255,255,.06); }
#perm button:active { transform: scale(.96); }
#perm button:focus-visible { outline: 2px solid #e6c170; outline-offset: 2px; }
#perm button.on.yes { background: linear-gradient(180deg, #3d9a4a, #2a6e34); border-color: #57b864; color: #fff; box-shadow: 0 0 14px rgba(70,170,80,.35); }
#perm button.on.no { background: linear-gradient(180deg, #8a2a22, #5e1c17); border-color: #c62a1e; color: #fff; box-shadow: 0 0 14px rgba(198,42,30,.3); }
#perm .go { position: relative; overflow: hidden; display: block; width: 100%; margin-top: 16px; min-height: 50px; background: linear-gradient(180deg, #c62a1e, #8a1810); border-color: #e0402e; color: #fff; letter-spacing: .3em; font-size: 15px; box-shadow: 0 10px 30px rgba(198,42,30,.3), inset 0 1px 0 rgba(255,255,255,.2); }
#perm .go:not(:disabled):hover { filter: brightness(1.12); }
#perm .go::after { content: ''; position: absolute; top: 0; bottom: 0; left: -40%; width: 30%; background: linear-gradient(90deg, transparent, rgba(255,255,255,.22), transparent); transform: skewX(-20deg); animation: permSheen 2.8s ease-in-out infinite; }
@keyframes permSheen { 0%, 55% { left: -40%; } 100% { left: 130%; } }
#perm .go:disabled { cursor: default; background: rgba(255,255,255,.04); border-color: rgba(255,255,255,.1); color: #6e685e; box-shadow: none; }
#perm .go:disabled::after { display: none; }
#perm .note { color: #7d776c; font-size: 12px; margin-top: 12px; line-height: 1.4; text-align: center; }
@media (max-height: 520px) { #perm { place-items: start center; } #perm .pb { padding: 12px 16px 10px; } #perm h2 { font-size: 26px; margin: 0 0 2px; } #perm .eye { display: none; } #perm .sub { font-size: 12px; margin-bottom: 4px; } #perm .row { padding: 6px 10px; margin-top: 6px; flex-wrap: nowrap; } #perm .ic { width: 34px; height: 34px; } #perm .ic svg { width: 18px; height: 18px; } #perm .tx b { font-size: 18px; } #perm .tx small { font-size: 12px; } #perm button { min-height: 40px; padding: 8px 14px; min-width: 64px; } #perm .go { margin-top: 8px; min-height: 44px; position: sticky; bottom: 0; } #perm .note { display: none; } }
@media (prefers-reduced-motion: reduce) { #perm, #perm .pb { animation: none; } #perm .go::after { display: none; } }`;

function show() {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const el = document.createElement('div'); el.id = 'perm';
  el.innerHTML = `<div class="pb"><div class="eye">Zombie_Apocalypse</div><h2>BEFORE YOU PLAY</h2><div class="sub">Two quick questions. The game is loading in the background while you answer.</div>
  <div class="row" data-k="mic"><div class="ic">${icon('mic')}</div><div class="tx"><b>MICROPHONE</b><small>So you can talk to your friends in multiplayer. It's only ever on while you talk.</small></div><div class="yn"><button class="yes">YES</button><button class="no">NO</button></div></div>
  <div class="row" data-k="notif"><div class="ic">${icon('bell')}</div><div class="tx"><b>NOTIFICATIONS</b><small>A pop-up when you unlock an achievement.</small></div><div class="yn"><button class="yes">YES</button><button class="no">NO</button></div></div>
  <button class="go" disabled>CONTINUE</button>
  <div class="note">If you say no, the game asks again when you need it. You can change these later in the pause menu.</div></div>`;
  document.body.appendChild(el);
  const ans = { mic: null, notif: null }, go = el.querySelector('.go');
  for (const row of el.querySelectorAll('.row')) for (const b of row.querySelectorAll('button')) b.onclick = () => {
    const k = row.dataset.k, yes = b.classList.contains('yes'); ans[k] = yes ? 'yes' : 'no';
    for (const x of row.querySelectorAll('button')) x.classList.toggle('on', x === b); row.classList.add('done');
    go.disabled = !(ans.mic && ans.notif);
  };
  go.onclick = async () => {
    go.disabled = true; go.textContent = 'ONE MOMENT…';
    // the browser's own permission prompts, straight away, while the player is right here (and only for "yes")
    if (ans.mic === 'yes') { try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach(t => t.stop()); } catch (e) { ans.micErr = String(e && e.name || e); } }
    if (ans.notif === 'yes' && 'Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch { } }
    setPerm('mic', ans.mic); setPerm('notif', ans.notif); if (ans.micErr) setPerm('micErr', ans.micErr);
    el.style.transition = 'opacity .35s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 380);
  };
}
// shown on the very first launch (and again if the answers were wiped); tests (?nosave / ?play / automation) skip it
const Q = new URLSearchParams(location.search);
if (Q.has('perm') || ((P.mic == null || P.notif == null) && !Q.has('nosave') && !Q.has('play') && !navigator.webdriver)) {   // (?perm: show it anyway, for testing)
  if (document.body) show(); else addEventListener('DOMContentLoaded', show);
}

// said "no" to notifications at the start: the first achievement asks once (per session) whether to show them after all
export function askNotif(yes, no) {
  if (document.getElementById('permAsk')) return;
  const el = document.createElement('div'); el.id = 'permAsk';
  el.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 120px);transform:translateX(-50%);z-index:58;width:min(420px,calc(100vw - 32px));background:#121010;border:1px solid rgba(255,255,255,.12);border-top:3px solid #d8c27a;border-radius:4px;padding:14px 16px;color:#ece6da;font:14px Oswald,sans-serif;box-sizing:border-box';
  el.innerHTML = '<div style="font:400 22px \'Bebas Neue\',Oswald,sans-serif;letter-spacing:.1em">🔔 YOU UNLOCKED AN ACHIEVEMENT</div><div style="color:#a39d90;margin:4px 0 10px;line-height:1.4">Show achievement pop-ups from now on?</div><div style="display:flex;gap:8px"><button data-a="y" style="flex:1;min-height:44px;font:500 14px Oswald;letter-spacing:.2em;background:#2f7a3a;border:1px solid #46a050;color:#fff;border-radius:3px">YES</button><button data-a="n" style="flex:1;min-height:44px;font:500 14px Oswald;letter-spacing:.2em;background:transparent;border:1px solid #4a463e;color:#ece6da;border-radius:3px">NO</button></div>';
  document.body.appendChild(el);
  el.querySelector('[data-a=y]').onclick = async () => { setPerm('notif', 'yes'); el.remove(); if ('Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch { } } yes && yes(); };
  el.querySelector('[data-a=n]').onclick = () => { el.remove(); no && no(); };
}
// the same two choices in the pause menu, any time
function addPauseToggles() {
  const pz = document.querySelector('#pause .center-panel'); if (!pz) return false;
  if (pz.querySelector('.permPause')) return true;
  const box = document.createElement('div'); box.className = 'permPause';
  box.innerHTML = '<label>Microphone (multiplayer talk) <input type="checkbox" data-p="mic"></label><label>Achievement notifications <input type="checkbox" data-p="notif"></label>';
  const keys = pz.querySelector('.keys'); if (keys) pz.insertBefore(box, keys); else pz.appendChild(box);
  for (const i of box.querySelectorAll('input')) { i.checked = P[i.dataset.p] === 'yes'; i.onchange = async () => { setPerm(i.dataset.p, i.checked ? 'yes' : 'no'); if (i.checked && i.dataset.p === 'notif' && 'Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch { } } }; }
  return true;
}
{ let n = 0; const t = setInterval(() => { if (addPauseToggles() || ++n > 240) clearInterval(t); }, 500); }
