// Zombie_Apocalypse — the first thing you see: may the game use your MICROPHONE (talking to friends in multiplayer) and
// show NOTIFICATIONS (achievements)? Yes or No for each. The game is already loading behind it the whole time.
// The answers are remembered (localStorage 'za_perm'); the game never turns either on without asking:
//   mic 'no'   → the first time you go to talk in multiplayer it asks again (voice.js / mp.js askMic)
//   notif 'no' → the first achievement you earn asks whether to show achievement pop-ups from now on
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

const CSS = `#perm { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: max(16px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom)); background: rgba(6,4,4,.94); color: #ece6da; font: 15px Oswald, Arial Narrow, sans-serif; overflow: auto; }
#perm .pb { width: min(560px, 100%); background: #121010; border: 1px solid rgba(255,255,255,.1); border-top: 3px solid #a8221a; border-radius: 4px; padding: 22px 22px 18px; box-sizing: border-box; }
#perm h2 { margin: 0 0 4px; font: 400 34px 'Bebas Neue', Oswald, sans-serif; letter-spacing: .1em; }
#perm .sub { color: #a39d90; font-size: 13px; letter-spacing: .06em; margin-bottom: 14px; line-height: 1.45; }
#perm .row { display: flex; gap: 14px; align-items: center; padding: 14px 0; border-top: 1px solid rgba(255,255,255,.08); flex-wrap: wrap; }
#perm .ic { font-size: 30px; width: 40px; text-align: center; flex: none; }
#perm .tx { flex: 1 1 220px; min-width: 0; } #perm .tx b { display: block; font-size: 18px; letter-spacing: .12em; } #perm .tx small { display: block; color: #a39d90; font-size: 13px; line-height: 1.4; margin-top: 2px; }
#perm .yn { display: flex; gap: 8px; flex: none; } #perm button { font: 500 14px Oswald, sans-serif; letter-spacing: .2em; padding: 11px 18px; min-width: 74px; min-height: 44px; border-radius: 3px; cursor: pointer; border: 1px solid #4a463e; background: transparent; color: #ece6da; }
#perm button.on.yes { background: #2f7a3a; border-color: #46a050; } #perm button.on.no { background: #6a2a24; border-color: #a8221a; }
#perm .go { display: block; width: 100%; margin-top: 14px; background: #a8221a; border-color: #c62a1e; color: #fff; letter-spacing: .25em; }
#perm .go:disabled { opacity: .45; cursor: default; }
#perm .note { color: #7d776c; font-size: 12px; margin-top: 10px; line-height: 1.4; }
@media (max-height: 520px) { #perm { place-items: start center; } #perm .pb { padding: 12px 16px 10px; } #perm h2 { font-size: 24px; } #perm .sub { font-size: 12px; margin-bottom: 6px; } #perm .row { padding: 7px 0; flex-wrap: nowrap; } #perm .ic { font-size: 22px; width: 28px; } #perm .tx b { font-size: 15px; } #perm .tx small { font-size: 12px; } #perm button { min-height: 40px; padding: 8px 14px; min-width: 64px; } #perm .go { margin-top: 8px; position: sticky; bottom: 0; } #perm .note { display: none; } }`;

function show() {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const el = document.createElement('div'); el.id = 'perm';
  el.innerHTML = `<div class="pb"><h2>BEFORE YOU PLAY</h2><div class="sub">Two quick questions. The game is loading in the background while you answer.</div>
  <div class="row" data-k="mic"><div class="ic">🎤</div><div class="tx"><b>MICROPHONE</b><small>So you can talk to your friends in multiplayer. It's only ever on while you talk.</small></div><div class="yn"><button class="yes">YES</button><button class="no">NO</button></div></div>
  <div class="row" data-k="notif"><div class="ic">🔔</div><div class="tx"><b>NOTIFICATIONS</b><small>A pop-up when you unlock an achievement.</small></div><div class="yn"><button class="yes">YES</button><button class="no">NO</button></div></div>
  <button class="go" disabled>CONTINUE</button>
  <div class="note">If you say no, the game asks again when you need it. You can change these later in the pause menu.</div></div>`;
  document.body.appendChild(el);
  const ans = { mic: null, notif: null }, go = el.querySelector('.go');
  for (const row of el.querySelectorAll('.row')) for (const b of row.querySelectorAll('button')) b.onclick = () => {
    const k = row.dataset.k, yes = b.classList.contains('yes'); ans[k] = yes ? 'yes' : 'no';
    for (const x of row.querySelectorAll('button')) x.classList.toggle('on', x === b);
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
