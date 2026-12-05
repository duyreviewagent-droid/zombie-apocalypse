// chat.js — the online text chat box (bottom-left). Self-contained: it injects its own DOM + CSS on initChat().
// Enter opens the input (game keys stop while typing — main.js checks isTyping()), Enter sends, Escape cancels.
// Messages are name-coloured with a timestamp; system lines (joined / left / host changed) are grey italics.
// The last 50 lines are kept and the log scrolls. When idle the box fades away; a new message wakes it for a while.
// When a nearby player talks, a speech bubble shows over their head: either the game draws it (ctx.onBubble)
// or chat.js draws its own DOM label at the screen point ctx.project(id) gives back.
//
// initChat(ctx) — ctx (everything optional except send):
//   send(text)            hand a line to the net module (its 'chat' message)
//   myId()                this player's id (so our own echo isn't bubbled twice)
//   canOpen()             true when Enter may open the chat (eg G.state is 'play' or 'dead')
//   onOpen(), onClose()   eg clear held keys / re-lock the mouse
//   distTo(id)            metres from us to that player (bubbles only within BUBBLE_R); null = not in world
//   project(id)           { x, y } CSS px of that player's head on screen, or null when off-screen / behind
//   onBubble(id, text)    if given, the game draws the bubble itself and chat.js draws none
//   colorOf(id)           a CSS colour for that player's name (else one is picked from the id)
//   bottom                CSS length for the box's bottom edge (default above the vitals panel)

const MAX = 50, IDLE = 9, BUBBLE_T = 6, BUBBLE_R = 28, MAXLEN = 200;
const PALETTE = ['#e8b04a', '#6fc3ff', '#9be07a', '#ff8a7a', '#d49cff', '#7fe0d0'];
let C = null, root, logEl, inp, hintEl, bubbleLayer;
let typing = false, idle = 99, lines = [], sentAt = [];
const bubbles = new Map(); // id -> { el, t }

const esc = s => String(s ?? '');
const hhmm = t => { const d = new Date(t || Date.now()); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
export function colorFor(id) { if (C && C.colorOf) { const c = C.colorOf(id); if (c) return c; } let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return PALETTE[h % PALETTE.length]; }

const CSS = `
#zcChat { position: fixed; left: 22px; bottom: var(--zc-bottom, 178px); z-index: 30; width: min(360px, calc(100vw - 44px)); font: 500 13px/1.35 Oswald, 'Helvetica Neue', Arial, sans-serif; color: #e9e4d8; pointer-events: none; display: flex; flex-direction: column; gap: 5px; transition: opacity .6s; }
#zcChat.hidden { display: none; }
#zcChat .log { box-sizing: border-box; max-height: min(210px, max(52px, calc(100vh - var(--zc-bottom, 178px) - 240px))); overflow-y: auto; overflow-x: hidden; padding: 6px 10px 7px; background: linear-gradient(90deg, rgba(10,9,8,.62), rgba(10,9,8,.38) 70%, rgba(10,9,8,0)); border-left: 2px solid rgba(232,176,74,.6); scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.25) transparent; transition: opacity .8s, background .3s; overflow-wrap: anywhere; }   /* [content] design pass: fades out to the right instead of a hard box */
#zcChat .log:empty { display: none; }
#zcChat .ln { padding: 1px 0; text-shadow: 0 1px 2px rgba(0,0,0,.9); }
#zcChat .ln .tm { color: #8d877b; font-size: 10px; margin-right: 6px; letter-spacing: .05em; font-variant-numeric: tabular-nums; }
#zcChat .ln .nm { font-weight: 700; margin-right: 5px; }
#zcChat .ln.sys { color: #a9a395; font-style: italic; font-weight: 400; }
#zcChat .row { display: none; align-items: center; gap: 8px; background: var(--grain, none), linear-gradient(180deg, rgba(24,22,19,.94), rgba(11,10,9,.92)); border: 1px solid rgba(232,176,74,.55); border-radius: 2px; padding: 5px 10px; box-shadow: 0 0 0 3px rgba(232,176,74,.12), 0 6px 18px rgba(0,0,0,.45); }
#zcChat .row span { font: 500 10px Oswald, sans-serif; letter-spacing: .22em; color: #1a1408; background: #e8b04a; padding: 3px 6px 2px; border-radius: 2px; text-transform: uppercase; flex: none; }
#zcChat input { flex: 1; min-width: 0; background: transparent; border: 0; outline: 0; color: #fff; font: inherit; font-size: 14px; padding: 3px 0; }
#zcChat .hint { align-self: flex-start; font-size: 9px; letter-spacing: .25em; text-transform: uppercase; color: rgba(233,228,216,.6); transition: opacity .8s; text-shadow: 0 1px 2px #000; padding: 2px 7px 1px; border: 1px solid rgba(233,228,216,.16); border-radius: 2px; background: rgba(10,9,8,.35); }
#zcChat.open { pointer-events: auto; }
#zcChat.open .row { display: flex; }
#zcChat.open .hint { display: none; }
#zcChat.open .log { background: rgba(8,8,7,.7); opacity: 1 !important; }
#zcChat.idle .log { opacity: 0; }
#zcChat.idle .hint { opacity: .55; }
#zcBubbles { position: fixed; inset: 0; pointer-events: none; z-index: 12; overflow: hidden; }
#zcBubbles .bb { position: absolute; transform: translate(-50%, -100%); max-width: min(240px, 60vw); padding: 6px 11px; background: linear-gradient(180deg, rgba(252,249,242,.96), rgba(236,230,216,.95)); color: #1b1a17; font: 500 13px/1.3 Oswald, Arial, sans-serif; border-radius: 8px; box-shadow: 0 4px 14px rgba(0,0,0,.5), inset 0 -2px 0 rgba(0,0,0,.08); white-space: pre-wrap; overflow-wrap: anywhere; transition: opacity .3s; }
#zcBubbles .bb::after { content: ''; position: absolute; left: 50%; bottom: -6px; margin-left: -6px; border: 6px solid transparent; border-bottom: 0; border-top-color: rgba(236,230,216,.95); }
#zcChat.tight:not(.open) .log { display: none; }
body.zcCovObj #obj { opacity: 0 !important; transition: opacity .25s; }
#zcChat .ln.qc { font-style: italic; letter-spacing: .03em; }
#zcChat .ln.qc .q { display: inline-block; padding: 0 6px; margin-left: 2px; border-radius: 2px; background: rgba(0,0,0,.35); border-left: 2px solid currentColor; font-weight: 600; text-transform: uppercase; letter-spacing: .08em; font-style: normal; font-size: 12px; }
#zcBubbles .bb.qc { background: linear-gradient(180deg, rgba(22,20,17,.94), rgba(10,9,8,.94)); color: #f2ecdf; border: 1px solid var(--qc, #e8b04a); border-left-width: 4px; border-radius: 4px; font: 600 15px/1.15 Oswald, Arial, sans-serif; letter-spacing: .09em; text-transform: uppercase; padding: 6px 11px 6px 9px; display: flex; align-items: center; gap: 7px; white-space: nowrap; box-shadow: 0 4px 14px rgba(0,0,0,.6), 0 0 12px color-mix(in srgb, var(--qc, #e8b04a) 35%, transparent); }
#zcBubbles .bb.qc::after { border-top-color: var(--qc, #e8b04a); }
#zcBubbles .bb.qc svg { width: 17px; height: 17px; flex: none; color: var(--qc, #e8b04a); }
#zcBubbles .bb.qc small { display: block; font: 500 9px/1 Oswald, Arial, sans-serif; letter-spacing: .22em; color: #a39c8e; margin-bottom: 2px; }
`;

export function initChat(ctx) {
  C = ctx || {};
  if (root) return api;
  const st = document.createElement('style'); st.id = 'zcChatCss'; st.textContent = CSS; document.head.appendChild(st);
  root = document.createElement('div'); root.id = 'zcChat'; root.className = 'idle';
  if (C.bottom) root.style.setProperty('--zc-bottom', C.bottom);
  root.innerHTML = `<div class="log"></div><div class="row"><span>Say</span><input maxlength="${MAXLEN}" autocomplete="off" spellcheck="false" placeholder="Type a message — Enter to send, Esc to cancel"></div><div class="hint">Enter to chat</div>`;
  document.body.appendChild(root);
  bubbleLayer = document.createElement('div'); bubbleLayer.id = 'zcBubbles'; document.body.appendChild(bubbleLayer);
  logEl = root.querySelector('.log'); inp = root.querySelector('input'); hintEl = root.querySelector('.hint');
  // keys typed into the box never reach the game's own key handler (which listens on window, bubbling)
  inp.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); const t = inp.value.trim(); if (t) submit(t); close(); }
    else if (e.code === 'Escape') { e.preventDefault(); close(); }
  });
  inp.addEventListener('keyup', e => e.stopPropagation());
  inp.addEventListener('blur', () => { if (typing && !inp.value.trim()) close(); });
  // Enter anywhere opens the chat (capture phase, so main.js never sees this Enter)
  addEventListener('keydown', e => {
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat && !root.classList.contains('hidden') && (!C.canOpen || C.canOpen())) { e.preventDefault(); e.stopImmediatePropagation(); open(); }
  }, true);
  return api;
}

export function isTyping() { return typing; }
export function open() {
  if (!root || typing) return;
  typing = true; root.classList.add('open'); root.classList.remove('idle'); idle = 0;
  inp.value = ''; setTimeout(() => inp.focus(), 0); logEl.scrollTop = logEl.scrollHeight;
  fitT = 0;   // [content] (room for the log while you type)
  C.onOpen && C.onOpen();
}
export function close() {
  if (!root || !typing) return;
  typing = false; root.classList.remove('open'); inp.value = ''; inp.blur(); idle = 0;
  C.onClose && C.onClose();
}
// show/hide the whole box (eg hide on the title screen / single-player)
export function setVisible(on) { if (!root) return; if (!on) close(); root.classList.toggle('hidden', !on); if (!on) clearBubbles(); }

function submit(text) {
  const now = performance.now(); sentAt = sentAt.filter(t => now - t < 5000);
  if (sentAt.length >= 5) { system('Slow down — wait a moment before sending more.'); return; }
  sentAt.push(now);
  text = text.slice(0, MAXLEN);
  C.send && C.send(text);
}

// a chat line arrived from the server: { t:'chat', from, name, text, ts } — pass the whole message.
// from = 0 is a system line. The server echoes our own lines back to us, so sending adds nothing locally.
export function receive(m) {
  if (!root || !m || !m.text) return;
  const text = esc(m.text).slice(0, MAXLEN), ts = typeof m.ts === 'number' ? m.ts : Date.now();
  if (m.from === 0 || m.from === '0' || m.sys) { add({ sys: true, text, t: ts }); return; }
  add({ name: esc(m.name || 'Player'), color: colorFor(m.from), text, t: ts });
  const me = C.myId ? C.myId() : null;
  if (m.from == null || m.from === me) return;
  const d = C.distTo ? C.distTo(m.from) : null;
  if (d == null || d > BUBBLE_R) return;
  if (C.onBubble) C.onBubble(m.from, text); else bubble(m.from, text);
}
// grey italic system line: 'Sam joined', 'Sam left', 'You are now the host'…
export function system(text) { if (root) add({ sys: true, text: esc(text), t: Date.now() }); }

function add(l) {
  lines.push(l); if (lines.length > MAX) { lines.shift(); logEl.firstChild && logEl.removeChild(logEl.firstChild); }
  const atBottom = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 30;
  const d = document.createElement('div'); d.className = 'ln' + (l.sys ? ' sys' : '');
  const tm = document.createElement('span'); tm.className = 'tm'; tm.textContent = hhmm(l.t); d.appendChild(tm);
  if (!l.sys) { const nm = document.createElement('span'); nm.className = 'nm'; nm.style.color = l.color; nm.textContent = l.name + ':'; d.appendChild(nm); }
  if (l.qc) { d.classList.add('qc'); const q = document.createElement('span'); q.className = 'q'; q.style.color = l.color; q.textContent = l.text; d.appendChild(q); }   /* [content] */
  else d.appendChild(document.createTextNode(l.text));
  logEl.appendChild(d);
  if (atBottom || !typing) logEl.scrollTop = logEl.scrollHeight;
  idle = 0; root.classList.remove('idle'); fitT = 0.3; fit();   /* [content] (fitted now: a new line never runs over the HUD for a moment) */
}
export function history() { return lines.slice(); }
export function clear() { lines = []; if (logEl) logEl.textContent = ''; clearBubbles(); close(); }

// ---------------------------------------------------------------- speech bubbles (own DOM version)
export function bubble(id, text, opt = null) {
  if (!bubbleLayer) return;
  let b = bubbles.get(id);
  if (!b) { b = { el: document.createElement('div'), t: 0 }; bubbleLayer.appendChild(b.el); bubbles.set(id, b); }
  b.el.className = 'bb' + (opt && opt.qc ? ' qc' : '');
  if (opt && opt.qc) {   /* [content] a quick-chat voice line: icon + who + the line, in their colour */
    b.el.style.setProperty('--qc', opt.color || '#e8b04a'); b.el.textContent = '';
    if (opt.svg) { const s = document.createElement('span'); s.innerHTML = opt.svg; b.el.appendChild(s.firstChild || s); }
    const w = document.createElement('span'); if (opt.who) { const sm = document.createElement('small'); sm.textContent = opt.who; w.appendChild(sm); } w.appendChild(document.createTextNode(text)); b.el.appendChild(w);
  } else b.el.textContent = text.length > 120 ? text.slice(0, 117) + '…' : text;
  b.t = opt && opt.t ? opt.t : BUBBLE_T; b.t0 = b.t; b.el.style.opacity = 0;
}
// [content] a quick-chat / ping line in the log: "Bob: NEED HELP!" (their colour, the line in a tag)
export function callout(m) {
  if (!root || !m || !m.text) return;
  const d = { name: esc(m.name || 'Player'), color: m.color || colorFor(m.from), text: esc(m.text), t: Date.now(), qc: true };
  add(d);
}
function clearBubbles() { for (const b of bubbles.values()) b.el.remove(); bubbles.clear(); }
export function dropPlayer(id) { const b = bubbles.get(id); if (b) { b.el.remove(); bubbles.delete(id); } }

// [content] small screens: the log grows up from its bottom edge and must stop short of the objectives list (top-left).
// With no room left (a phone on its side) the two take turns, never on top of each other: while new lines are up (or you
// type) the objectives step back, like they do for a caption; once the log goes quiet it hides and they come back.
let fitT = 0;
function fit() {
  if (!logEl) return;
  const B = document.body;
  if (root.classList.contains('hidden')) { B.classList.remove('zcCovObj'); return; }
  let lim = null, limHud = null, hudTight = false;
  if (logEl.firstChild) {
    const rr = root.getBoundingClientRect(), lr = logEl.getBoundingClientRect(), bot = lr.height ? lr.bottom : rr.top + 2;   // (hidden: where its bottom edge would be)
    // [content] the objectives (they step back for a talkative log) — and the squad chip and a game mode's score card, which
    // never get covered (the iPhone SE: the log ran over SQUAD and HOLD THE RADIO's score)
    for (const id of ['obj', 'sqBar', 'mmHud', '#lbHud .lbWhere']) {   /* [content] design pass: + the lobby's room card (the log ran under it on a phone) */
      const e = id[0] === '#' ? document.querySelector(id) : document.getElementById(id); if (!e) continue;
      const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
      if (!(r.height > 4 && r.width > 4 && cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05)) continue;
      if (!(r.left < rr.right && rr.left < r.right && r.top < bot)) continue;   /* [content] design pass: a card reaching below the log's bottom edge counts too (it left no room at all: they overlapped) */
      const l = Math.floor(bot - r.bottom - 6);
      if (id === 'obj') { if (lim == null || l < lim) lim = l; }
      else { if (l < 30) hudTight = true; else if (limHud == null || l < limHud) limHud = l; }
    }
  }
  const open = root.classList.contains('open'), awake = open || !root.classList.contains('idle');
  const tight = lim != null && lim < 30;
  const cap = []; if (lim != null && !tight) cap.push(lim); if (limHud != null) cap.push(limHud);   // (the objectives stepping back never lets the log run over the HUD)
  const mh = hudTight && !open ? '' : cap.length ? Math.max(open ? 64 : 0, Math.min(210, ...cap)) + 'px' : '';
  if (logEl.style.maxHeight !== mh) { logEl.style.maxHeight = mh; logEl.scrollTop = logEl.scrollHeight; }
  root.classList.toggle('tight', (tight && !awake) || (hudTight && !open));
  B.classList.toggle('zcCovObj', tight && awake);
}
// call every frame (dt in seconds): fades the idle box and moves the bubbles with their speakers
export function update(dt) {
  if (!root) return;
  if ((fitT -= dt) <= 0) { fitT = 0.3; fit(); }
  if (!typing) { idle += dt; if (idle > IDLE && !root.classList.contains('idle')) { root.classList.add('idle'); fitT = 0.8; } }   /* [content] (refit once the log has faded) */
  for (const [id, b] of bubbles) {
    b.t -= dt;
    const p = b.t > 0 && C.project ? C.project(id) : null;
    if (b.t <= 0) { b.el.remove(); bubbles.delete(id); continue; }
    if (!p) { b.el.style.opacity = 0; continue; }
    const W = innerWidth, H = innerHeight, x = Math.max(70, Math.min(W - 70, p.x)), y = Math.max(40, Math.min(H - 10, p.y - 18));
    b.el.style.left = x + 'px'; b.el.style.top = y + 'px';
    b.el.style.opacity = Math.min(1, b.t * 2, ((b.t0 || BUBBLE_T) - b.t) * 6);
  }
}

const api = { initChat, isTyping, open, close, setVisible, receive, system, history, clear, bubble, callout, dropPlayer, update, colorFor, fit };
export default api;
