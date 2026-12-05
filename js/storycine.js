// Zombie_Apocalypse — [design] the story's cinematics: letterbox bars, chapter title cards, film-style place / time
// stamps (the noon outbreak, the rescue landing), character name cards (Gary, Dale), lore notes that look like real
// paper (handwriting, typewriter forms, crayon, blood, coffee rings, tape) and radio-style captions.
// Purely the look: it reads window.ZA and the HUD's own elements (#big, #caption, #note, #result) and never changes
// the story's logic. js/story.js imports it once; it does nothing outside a browser.
import { NOTES } from './story.js';

const D = typeof document !== 'undefined' ? document : null;

const CSS = `
/* ---- letterbox bars (under the HUD, over the 3D view; never take a touch) */
#zcBars { position: fixed; inset: 0; pointer-events: none; z-index: 2; }
#zcBars i { position: absolute; left: 0; right: 0; height: 0; background: #000; transition: height .9s cubic-bezier(.6,.05,.25,1); }
#zcBars i.t { top: 0; box-shadow: 0 1px 0 rgba(255,255,255,.03); } #zcBars i.b { bottom: 0; }
body.zcBars1 #zcBars i { height: 7vh; } body.zcBars2 #zcBars i { height: 11.5vh; }
html.touch body.zcBars1 #zcBars i { height: 4.5vh; } html.touch body.zcBars2 #zcBars i { height: 9vh; }
body.zcBars2 #big:not(:empty) { background: none !important; }
/* ---- place / time stamp and name cards: typed onto the film, bottom-left */
#zcStamp { position: fixed; left: max(5vw, calc(env(safe-area-inset-left, 0px) + 20px)); bottom: 29vh; z-index: 4; pointer-events: none; opacity: 0; transition: opacity .7s;
  font-family: 'Special Elite', 'Courier New', monospace; color: #ece6da; text-shadow: 0 1px 3px #000, 0 0 14px rgba(0,0,0,.8); }
#zcStamp.on { opacity: 1; }
#zcStamp .a { font-size: clamp(15px, 2.4vh, 22px); letter-spacing: .22em; text-transform: uppercase; white-space: pre; }
#zcStamp .b { font-size: clamp(11px, 1.6vh, 14px); letter-spacing: .3em; color: #c9b38a; text-transform: uppercase; margin-top: 6px; white-space: pre; }
#zcStamp .a::after { content: '▌'; display: inline-block; margin-left: 2px; color: #c62a1e; animation: zcBlink .8s steps(1) infinite; }
#zcStamp.done .a::after { display: none; }
#zcStamp.name { bottom: 29vh; }
#zcStamp.name .a { font-family: 'Bebas Neue', Oswald, sans-serif; font-size: clamp(26px, 5vh, 44px); letter-spacing: .12em; border-left: 3px solid #c62a1e; padding-left: 12px; }
#zcStamp.name .a::after { display: none; }
#zcStamp.name .b { padding-left: 15px; color: #d8d0c0; text-transform: none; letter-spacing: .06em; font-size: clamp(12px, 1.9vh, 16px); }
html.touch #zcStamp, html.touch #zcStamp.name { top: auto; bottom: calc(env(safe-area-inset-bottom, 0px) + 10vh); left: 50%; transform: translateX(-50%); text-align: center; max-width: 36vw; }
html.touch #zcStamp .a { font-size: 15px; letter-spacing: .14em; white-space: normal; } html.touch #zcStamp .b { font-size: 10px; letter-spacing: .16em; white-space: normal; }
html.touch #zcStamp.name .a { font-size: 26px; }
html.touch body #big.zc-chap { top: 46% !important; }
html.touch #zcStamp.name .a { border-left: 0; padding-left: 0; } html.touch #zcStamp.name .b { padding-left: 0; }
@keyframes zcBlink { 50% { opacity: 0; } }
/* ---- chapter cards: a typed kicker, the title tracking in out of a blur, a red rule drawn across */
#big .zc-k { font-family: 'Special Elite', 'Courier New', monospace; font-size: clamp(13px, 2.1vh, 18px); letter-spacing: .5em; color: #e8dcc0; text-transform: uppercase; margin-bottom: 6px; text-shadow: 0 1px 2px #000, 0 0 12px #000, 0 0 24px rgba(0,0,0,.8); }
#big .zc-k b { color: #ff5a40; font-weight: 400; }
#big.zc-chap .t { font-size: clamp(36px, 9vh, 92px) !important; letter-spacing: .1em !important; line-height: 1; }
#big.zc-chap .zc-r { height: 2px; width: min(340px, 60%); margin: 12px auto 10px; background: linear-gradient(90deg, rgba(198,42,30,0), #c62a1e 30%, #c62a1e 70%, rgba(198,42,30,0)); transform-origin: 50% 50%; }
#big.zc-chap .s:empty, #big.zc-chap .s.zc-e { display: none !important; }
#big.zc-chap .s::before, #big.zc-chap .s::after { display: none !important; }
#big.zc-go .zc-k { animation: zcFade .7s ease-out both; }
#big.zc-go .t { animation: zcTrack 1.5s cubic-bezier(.2,.7,.2,1) .15s both; }
#big.zc-go .zc-r { animation: zcRule 1.1s cubic-bezier(.6,.05,.25,1) .5s both; }
#big.zc-go .s { animation: zcFade .9s ease-out .9s both; }
@keyframes zcTrack { from { opacity: 0; letter-spacing: .55em; filter: blur(10px); } 60% { opacity: 1; } to { opacity: 1; filter: blur(0); } }
@keyframes zcRule { from { transform: scaleX(0); opacity: 0; } to { transform: scaleX(1); opacity: 1; } }
@keyframes zcFade { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
html.touch #big.zc-chap .t { font-size: clamp(28px, 11vh, 52px) !important; }
/* ---- radio captions: a crackling set, amber words, a signal meter */
#caption.zc-radio { color: #f0d9a8 !important; letter-spacing: .02em; }
#caption.zc-radio::before { content: ''; display: inline-block; width: 16px; height: 12px; margin-right: 10px; vertical-align: -1px;
  background: linear-gradient(#e0a24a, #e0a24a) 0 100%/3px 35% no-repeat, linear-gradient(#e0a24a, #e0a24a) 4px 100%/3px 60% no-repeat, linear-gradient(#e0a24a, #e0a24a) 8px 100%/3px 85% no-repeat, linear-gradient(rgba(224,162,74,.35), rgba(224,162,74,.35)) 12px 100%/3px 100% no-repeat;
  animation: zcSig 1.1s steps(2) infinite; }
#caption.zc-radio.show { animation: zcCrackle 3.2s linear infinite; }
#caption.zc-static { color: #9c968a !important; font-style: italic !important; letter-spacing: .3em; }
@keyframes zcSig { 50% { opacity: .55; } }
@keyframes zcCrackle { 0%, 100% { opacity: 1; } 7% { opacity: .82; } 8% { opacity: 1; } 51% { opacity: .9; } 52% { opacity: 1; } }
/* ---- lore notes: real paper */
#note .paper.zc { --zr: -1.2deg; transform: translate(-50%, -50%) rotate(var(--zr)) !important; isolation: isolate; }
#note.show .paper.zc { animation: zcPaper .55s cubic-bezier(.2,.8,.25,1.05) both; }
@keyframes zcPaper { from { opacity: 0; transform: translate(-50%, -38%) rotate(calc(var(--zr) * -3)) scale(.94); } to { opacity: 1; transform: translate(-50%, -50%) rotate(var(--zr)); } }
#note .paper.zc::before, #note .paper.zc::after { content: ''; position: absolute; pointer-events: none; z-index: -1; }
#note .paper.zc > * { position: relative; }
/* handwritten: a sheet off a ruled pad, red margin, a strip of tape, a coffee ring, the fold */
#note .paper.zc-hand { background-color: #ece5d2 !important; padding-left: 62px !important;
  background-image: linear-gradient(90deg, transparent 46px, rgba(200,60,60,.42) 46px 47px, transparent 47px 50px, rgba(200,60,60,.22) 50px 51px, transparent 51px),
    linear-gradient(180deg, transparent calc(50% - 1px), rgba(0,0,0,.07) 50%, rgba(255,255,255,.35) calc(50% + 1px), transparent calc(50% + 2px)),
    repeating-linear-gradient(transparent 0 calc(var(--zl, 29px) - 1px), rgba(70,100,150,.2) calc(var(--zl, 29px) - 1px) var(--zl, 29px)),
    radial-gradient(ellipse at 20% 15%, rgba(255,255,255,.5), rgba(255,255,255,0) 55%), radial-gradient(ellipse at 85% 95%, rgba(140,95,45,.28), rgba(0,0,0,0) 55%) !important;
  background-position: 0 0, 0 0, 0 var(--zo, 50px), 0 0, 0 0 !important; background-attachment: local !important; }
#note .paper.zc-hand #noteText { font-family: var(--zf, 'Bradley Hand'), 'Noteworthy', 'Segoe Print', 'Marker Felt', cursive; line-height: var(--zl, 29px); font-size: 19px; color: #1f2a44; }
#note .paper.zc-hand::before { top: 0; left: 50%; width: 118px; height: 24px; margin-left: -59px; transform: rotate(var(--zt, -3deg)); background: rgba(236,226,190,.62); box-shadow: 0 1px 2px rgba(0,0,0,.15); z-index: 2;
  -webkit-mask: linear-gradient(90deg, transparent 0 2px, #000 2px calc(100% - 2px), transparent 0) ; }
#note .paper.zc-hand::after, #note .paper.zc-typed::after { right: var(--zcx, 34px); bottom: var(--zcy, 40px); width: 96px; height: 96px; border-radius: 50%;
  background: radial-gradient(circle, transparent 0 41px, rgba(126,72,28,.3) 42px, rgba(126,72,28,.12) 44px, transparent 46px), radial-gradient(circle at 60% 40%, rgba(126,72,28,.07), transparent 60%); }
#note .paper.zc-nocoffee::after { display: none; }
/* typed: a carbon-copy form, typewriter ink, a rubber stamp */
#note .paper.zc-typed { background-color: #eeebe0 !important; color: #222 !important;
  background-image: linear-gradient(180deg, rgba(40,60,110,.1) 0 3px, transparent 3px), repeating-linear-gradient(transparent 0 25px, rgba(40,60,110,.07) 25px 26px), radial-gradient(ellipse at 70% 10%, rgba(255,255,255,.5), transparent 60%), radial-gradient(ellipse at 10% 95%, rgba(110,90,50,.2), transparent 55%) !important;
  background-attachment: local !important; }
#note .paper.zc-typed #noteText { font-family: 'Special Elite', 'Courier New', monospace; font-size: 15.5px; line-height: 26px; letter-spacing: .01em; color: #23211d; text-shadow: 0 0 .6px rgba(0,0,0,.6); }
#note .paper.zc-typed h3 { border-bottom: 3px double rgba(40,40,40,.45); padding-bottom: 8px; color: #333 !important; }
#note .paper .zc-stamp { position: absolute !important; right: 22px; top: 12px; padding: 4px 10px 2px; border: 3px solid rgba(178,32,26,.7); border-radius: 4px; color: rgba(178,32,26,.72); font: 400 22px/1 'Bebas Neue', Oswald, sans-serif; letter-spacing: .12em; transform: rotate(-9deg); mix-blend-mode: multiply; pointer-events: none;
  -webkit-mask: repeating-radial-gradient(circle at 30% 40%, #000 0 2px, rgba(0,0,0,.7) 2px 3px); }
/* printed: a government leaflet on cheap newsprint */
#note .paper.zc-print { background-color: #e4dfcf !important; color: #1b1b1b !important; text-align: center;
  background-image: radial-gradient(rgba(0,0,0,.06) 1px, transparent 1.2px), radial-gradient(ellipse at 50% 0, rgba(255,255,255,.45), transparent 60%), linear-gradient(180deg, transparent 96%, rgba(120,100,60,.2)) !important; background-size: 4px 4px, auto, auto !important; background-attachment: local !important; }
#note .paper.zc-print #noteText { font-family: Georgia, 'Times New Roman', serif; font-size: 16px; line-height: 1.45; }
#note .paper.zc-print #noteText b { display: block; font: 400 clamp(26px, 5vh, 40px)/1 'Bebas Neue', Oswald, sans-serif; letter-spacing: .08em; border-top: 4px solid #1b1b1b; border-bottom: 1px solid #1b1b1b; padding: 8px 0 4px; margin-bottom: 4px; }
#note .paper.zc-print #noteText i { display: block; text-align: left; font-family: var(--zf, 'Bradley Hand'), 'Noteworthy', cursive; font-style: normal; color: #2c3c70; font-size: 18px; transform: rotate(-2deg); margin-top: 6px; }
/* crayon: a child's drawing on thick paper */
#note .paper.zc-crayon { background-color: #f4f0e4 !important;
  background-image: radial-gradient(ellipse at 30% 30%, rgba(255,255,255,.6), transparent 60%), repeating-linear-gradient(115deg, rgba(0,0,0,.015) 0 2px, transparent 2px 5px) !important; }
#note .paper.zc-crayon #noteText { font-family: 'Chalkboard SE', 'Marker Felt', 'Comic Sans MS', cursive; font-size: 25px; line-height: 1.35; color: #2b4bb0; letter-spacing: .04em; text-shadow: .5px .5px 0 rgba(43,75,176,.35), -.4px 0 0 rgba(43,75,176,.25); }
#note .paper.zc-crayon #noteText i { display: block; font-family: Georgia, serif; font-size: 14px; color: #7d7466; font-style: italic; text-shadow: none; margin-bottom: 12px; letter-spacing: 0; }
#note .paper.zc-crayon #noteText span:nth-child(3n) { color: #c0392b; } #note .paper.zc-crayon #noteText span:nth-child(3n+1) { color: #2b4bb0; } #note .paper.zc-crayon #noteText span:nth-child(3n+2) { color: #3a7d3a; }
/* chalk / scratched: words on a dark surface, not paper */
#note .paper.zc-chalk { background-color: #2c2f2b !important; color: #e9e6dc !important; box-shadow: 0 20px 60px rgba(0,0,0,.8), inset 0 0 60px rgba(0,0,0,.55) !important;
  background-image: radial-gradient(ellipse at 30% 20%, rgba(255,255,255,.08), transparent 60%), repeating-linear-gradient(100deg, rgba(255,255,255,.025) 0 3px, transparent 3px 9px) !important; }
#note .paper.zc-chalk h3 { color: #c9b38a !important; }
#note .paper.zc-chalk #noteText { font-family: 'Chalkduster', 'Chalkboard SE', 'Marker Felt', cursive; font-size: 20px; line-height: 1.5; color: #ece8dc !important; text-shadow: 0 0 1px rgba(255,255,255,.5); letter-spacing: .02em; }
#note .paper.zc-chalk .close { color: #9a958a !important; background: none !important; }
html.touch #note .paper.zc-chalk #noteText { font-size: 16px; }
#note .paper.zc-hand { --zbg: #ece5d2; } #note .paper.zc-typed { --zbg: #eeebe0; } #note .paper.zc-print { --zbg: #e4dfcf; } #note .paper.zc-crayon { --zbg: #f4f0e4; } #note .paper.zc-chalk { --zbg: #2c2f2b; }
html.touch #note .paper.zc .close { background: linear-gradient(180deg, rgba(0,0,0,0), var(--zbg) 40%) !important; }
/* blood: a smear across a corner, a thumbprint */
#note .paper.zc-blood::after { display: block !important; left: 0; top: 0; right: 0; bottom: 0; width: auto; height: auto; border-radius: 0; z-index: 1; mix-blend-mode: multiply;
  background: radial-gradient(ellipse 60px 26px at calc(100% - 40px) 22%, rgba(110,10,6,.55), rgba(110,10,6,.2) 70%, transparent 72%),
    radial-gradient(ellipse 12px 70px at calc(100% - 70px) 30%, rgba(110,10,6,.35), transparent 70%),
    radial-gradient(circle at calc(100% - 92px) 44%, rgba(120,12,8,.5) 0 3px, transparent 4px),
    radial-gradient(circle at calc(100% - 60px) 52%, rgba(120,12,8,.45) 0 2px, transparent 3px),
    radial-gradient(ellipse 9px 12px at 30px calc(100% - 40px), rgba(110,10,6,.34), rgba(110,10,6,.12) 60%, transparent 75%),
    radial-gradient(ellipse 8px 11px at 46px calc(100% - 30px), rgba(110,10,6,.26), transparent 75%),
    radial-gradient(ellipse 120px 40px at 0 100%, rgba(100,8,4,.35), transparent 70%); }
#note .paper.zc-blood #noteText { color: #2a2030; }
#note .paper.zc-ink #noteText { color: #1d1d22; }
html.touch #note .paper.zc-hand { padding-left: 46px !important; background-image: linear-gradient(90deg, transparent 34px, rgba(200,60,60,.42) 34px 35px, transparent 35px),
    linear-gradient(180deg, transparent calc(50% - 1px), rgba(0,0,0,.07) 50%, rgba(255,255,255,.35) calc(50% + 1px), transparent calc(50% + 2px)),
    repeating-linear-gradient(transparent 0 calc(var(--zl, 24px) - 1px), rgba(70,100,150,.2) calc(var(--zl, 24px) - 1px) var(--zl, 24px)) !important; }
html.touch #note .paper.zc-hand { --zl: 24px; --zo: 38px; } html.touch #note .paper.zc-hand #noteText { font-size: 16px; }
html.touch #note .paper.zc-typed #noteText { font-size: 13.5px; line-height: 21px; }
html.touch #note .paper.zc-crayon #noteText { font-size: 20px; }
html.touch #note .paper .zc-stamp { font-size: 16px; top: 8px; right: 14px; }
/* ---- the end: the title comes up out of the dark, then the words, then the numbers */
#result.show .center-panel > h2 { animation: zcTrack 1.8s cubic-bezier(.2,.7,.2,1) .1s both; }
#result.show .center-panel > .sub:first-child { animation: zcFade 1s ease-out both; }
#result.show .center-panel > h2 + .sub { animation: zcFade 1.4s ease-out 1s both; font-family: 'Special Elite', 'Courier New', monospace !important; }
#result.show .center-panel > h2 ~ :not(.sub):not(.btns), #result.show .center-panel > h2 + .sub ~ .sub { animation: zcFade 1s ease-out 1.9s both; }
#result.show h2.lose { animation-name: zcTrack, zcPulse !important; animation-duration: 1.8s, 4s !important; animation-delay: .1s, 2s !important; animation-iteration-count: 1, infinite !important; }
@keyframes zcPulse { 50% { text-shadow: 0 0 60px rgba(198,42,30,.6); } }
body.zcBars2 #fade.on { transition-duration: 3s; }
body.cine #overlay { opacity: 0 !important; transition: opacity .4s; }
#note .paper.zc-crayon .zc-doodle { display: block; width: min(230px, 60%); height: auto; margin: 0 auto 6px; }
@media (prefers-reduced-motion: reduce) { #big.zc-go *, #note.show .paper.zc, #result.show .center-panel > * { animation: none !important; } }
`;

// ---------------------------------------------------------------- notes: which paper
const MAPLE_PAPER = {   // Maple Hollow's notes (by title); other maps' notes are read by their words
  em: { hand: 'Noteworthy', ink: '#25306a' },
  dale1: { hand: 'Bradley Hand', ink: '#1d1d22', coffee: false },
  dale2: { hand: 'Bradley Hand', blood: true, ink: '#2a2030' },
  police: { paper: 'typed', stamp: 'UNIT 14' },
  ambulance: { paper: 'typed', stamp: 'MAPLE CO. EMS' },
  kid: { paper: 'crayon' },
  leaflet: { paper: 'print' },
  raj: { hand: 'Marker Felt', blood: true },
};
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
function paperFor(title, text) {
  for (const [id, n] of Object.entries(NOTES)) if (n.title === title && MAPLE_PAPER[id]) return MAPLE_PAPER[id];
  try { const ns = window.ZA && window.ZA.STORY && window.ZA.STORY.notes; if (ns) for (const n of Object.values(ns)) if (n && n.title === title && n.paper) return { paper: n.paper, stamp: n.stamp, blood: n.blood, hand: n.hand }; } catch (e) { }
  const T = title + ' ' + text;
  const o = {};
  if (/crayon|drawing|child|kid'?s/i.test(title)) o.paper = 'crayon';
  else if (/chalked|scratched|scrawled on|carved|rubbing|painted on/i.test(title)) o.paper = 'chalk';
  else if (/leaflet|notice|poster|flyer|order|bulletin|by order|programme|price list/i.test(title)) o.paper = 'print';
  else if (/\blog\b|report|record|manifest|memo|form|chart|file|transcript|roster|ledger|telex|fax|printout|schedule|minutes|requisition|incident|list|briefing|sheet|delivery note|survey/i.test(title) || /^\s*\d{3,4}\s?[—-]/m.test(text)) o.paper = 'typed';
  if (/blood|bitten|bite|body|pocket|dying|spreading|corpse|dead man|on a body/i.test(T) && o.paper !== 'print') o.blood = true;
  return o;
}
function dressNote() {
  const paper = D.querySelector('#note .paper'), tEl = D.getElementById('noteTitle'), xEl = D.getElementById('noteText');
  if (!paper || !tEl || !xEl) return;
  const title = tEl.textContent || '', text = xEl.textContent || '', o = paperFor(title, text), r = hash(title);
  const kind = o.paper || 'hand';
  paper.classList.remove('zc-hand', 'zc-typed', 'zc-print', 'zc-crayon', 'zc-blood', 'zc-nocoffee');
  paper.classList.add('zc', 'zc-' + kind); if (o.blood) paper.classList.add('zc-blood'); if (o.coffee === false || r < 0.25) paper.classList.add('zc-nocoffee');
  const hands = ['Bradley Hand', 'Noteworthy', 'Bradley Hand', 'Marker Felt'];
  paper.style.setProperty('--zr', ((r - 0.5) * 4).toFixed(2) + 'deg');
  paper.style.setProperty('--zt', ((hash(title + 't') - 0.5) * 9).toFixed(1) + 'deg');
  paper.style.setProperty('--zf', `'${o.hand || hands[Math.floor(hash(title + 'f') * hands.length)]}'`);
  paper.style.setProperty('--zcx', (20 + hash(title + 'x') * 60 | 0) + 'px'); paper.style.setProperty('--zcy', (24 + hash(title + 'y') * 80 | 0) + 'px');
  if (o.ink) xEl.style.color = o.ink; else xEl.style.color = '';
  // the words themselves: crayon lines each their own colour, [the picture] described in grey; the leaflet's headline
  if (!xEl.dataset.zcRaw || xEl.dataset.zcRaw !== text) {
    if (kind === 'crayon') xEl.innerHTML = (/\[[^\]]*(house|family|draw)/i.test(text) ? DOODLE : '') + text.split('\n').filter(l => l.trim()).map(l => /^\[.*\]$/.test(l.trim()) ? `<i>${esc(l)}</i>` : `<span>${esc(l)}</span>`).join('\n');
    else if (kind === 'print') { const L = text.split('\n'); let first = L.findIndex(l => l.trim()); xEl.innerHTML = L.map((l, i) => i === first ? `<b>${esc(l)}</b>` : /^\[.*\]$/.test(l.trim()) ? `<i>${esc(l.replace(/^\[|\]$/g, ''))}</i>` : esc(l)).join('\n'); }
    xEl.dataset.zcRaw = xEl.textContent;
  }
  let st = paper.querySelector('.zc-stamp'); if (st) st.remove();
  if (o.stamp && kind === 'typed') { st = D.createElement('div'); st.className = 'zc-stamp'; st.textContent = o.stamp; paper.appendChild(st); }
  paper.scrollTop = 0;
}

// ---------------------------------------------------------------- chapter cards
// a child's crayon drawing: the house, the stick family, one of them grey with red round its mouth
const DOODLE = `<svg class="zc-doodle" viewBox="0 0 240 120" fill="none" stroke-linecap="round" stroke-linejoin="round">
<path d="M18 112 C80 108 160 114 226 110" stroke="#3a8d3a" stroke-width="4"/>
<path d="M28 110 L30 58 L96 56 L98 110" stroke="#c0392b" stroke-width="3.5"/><path d="M22 60 L62 22 L104 58" stroke="#8a4b2a" stroke-width="4"/>
<path d="M54 110 L55 84 L72 84 L72 110" stroke="#2b4bb0" stroke-width="3"/><path d="M38 70 h12 v11 h-12z M78 68 h12 v11 h-12z" stroke="#e0a020" stroke-width="3"/>
<circle cx="208" cy="20" r="11" stroke="#f0b020" stroke-width="3.5"/><path d="M208 3v-0 M226 20h2 M222 7l2-2 M194 7l-2-2" stroke="#f0b020" stroke-width="3"/>
<g stroke="#2b4bb0" stroke-width="3"><circle cx="128" cy="62" r="7"/><path d="M128 69v22 M128 76l-9 7 M128 76l9 7 M128 91l-7 15 M128 91l7 15"/></g>
<g stroke="#c0392b" stroke-width="3"><circle cx="152" cy="68" r="6"/><path d="M152 74v18 M152 80l-8 6 M152 80l8 6 M152 92l-6 13 M152 92l6 13"/></g>
<g stroke="#3a8d3a" stroke-width="3"><circle cx="172" cy="76" r="5"/><path d="M172 81v14 M172 86l-6 5 M172 86l6 5 M172 95l-5 11 M172 95l5 11"/></g>
<g stroke="#7d7a74" stroke-width="3.5"><circle cx="198" cy="60" r="8" fill="rgba(125,122,116,.35)"/><path d="M198 68v24 M198 75l-12 3 M198 75l12 3 M198 92l-8 15 M198 92l8 15"/></g>
<path d="M193 63 q5 4 10 0" stroke="#d01010" stroke-width="3"/><path d="M190 60 q8 9 16 0" stroke="rgba(208,16,16,.5)" stroke-width="2"/>
</svg>`;
const WORD = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN'];
let bigBusy = false;
function dressBig(big) {
  if (bigBusy) return; const tEl = big.querySelector('.t'), sEl = big.querySelector('.s'); if (!tEl) return;
  if (big.querySelector('.zc-k')) return;   // ours already
  const t = tEl.textContent.trim(), s = sEl ? sEl.textContent.trim() : '', m = /^CHAPTER (\d+)$/i.exec(t);
  bigBusy = true;
  big.classList.remove('zc-chap', 'zc-go');
  if (m) {
    const parts = s.split(' · '), title = parts.shift() || '', rest = parts.join(' · ');
    big.innerHTML = `<div class="zc-k">Chapter <b>${WORD[+m[1] - 1] || m[1]}</b></div><div class="t">${esc(title)}</div><div class="zc-r"></div><div class="s${rest ? '' : ' zc-e'}">${esc(rest)}</div>`;
    big.classList.add('zc-chap'); chapAt = performance.now();
  }
  void big.offsetWidth; big.classList.add('zc-go');
  bigBusy = false;
}

// ---------------------------------------------------------------- captions: the radio
function dressCaption(c) {
  const t = (c.textContent || '').trim();
  c.classList.toggle('zc-static', /^\*static\*$/i.test(t));
  c.classList.toggle('zc-radio', !/^\*static\*$/i.test(t) && (/^["“]\.\.\./.test(t) || /^\*.*static.*\*/i.test(t) || /^(📻|RADIO|PA:|WALKIE)/i.test(t)));
}

// ---------------------------------------------------------------- stamps + name cards
let stampT = 0, typeTimer = 0;
function stamp(a, b, dur = 5, name = false) {
  const el = D.getElementById('zcStamp'); if (!el) return;
  clearInterval(typeTimer);
  el.className = name ? 'on name' : 'on'; el.innerHTML = `<div class="a"></div><div class="b"></div>`;
  const A = el.querySelector('.a'), B = el.querySelector('.b');
  if (name) { A.textContent = a; B.textContent = b; el.classList.add('done'); }
  else {   // typed out, a letter at a time
    let i = 0; typeTimer = setInterval(() => { i++; A.textContent = a.slice(0, i); if (i >= a.length) { clearInterval(typeTimer); B.textContent = b; el.classList.add('done'); } }, 55);
  }
  stampT = performance.now() + dur * 1000;
}
const hh = h => { const H = Math.floor(h) % 24, M = Math.floor((h % 1) * 60); return `${((H + 11) % 12) + 1}:${String(M).padStart(2, '0')} ${H < 12 ? 'AM' : 'PM'}`; };
const DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
function dayName(G, S) { const m = /^(sun|mon|tues|wednes|thurs|fri|satur)day/i.exec(String((S && S.subtitle) || '')); if (!m) return 'DAY ' + G.day; const i = DAYS.findIndex(d => d.startsWith(m[1].toUpperCase())); return DAYS[(i + (G.day || 1) - 1) % 7]; }

// ---------------------------------------------------------------- the per-tick watcher
let chapAt = -1e9, lastPhase = null, lastHeli = null, seen = {}, nudge = null, lastRun = null;
function tick() {
  const Z = window.ZA, body = D.body; if (!Z || !Z.G || !body) return;
  const G = Z.G, now = performance.now(), touch = D.documentElement.classList.contains('touch');
  if (G.runId !== lastRun) { lastRun = G.runId; seen = {}; lastPhase = G.phase; lastHeli = null; }
  let hs = null; try { hs = Z.HELI && Z.HELI.state ? Z.HELI.state() : null; } catch (e) { }
  const P = Z.P, pp = P && P.s ? P.s.pos : null;
  // the noon outbreak (and each map's): the place and the time, typed onto the film
  if (lastPhase === 'calm' && G.phase && G.phase !== 'calm' && G.state !== 'title') {
    const S = Z.STORY; stamp(String((S && S.title) || 'Maple Hollow'), `${dayName(G, S)} · ${hh(G.hour || 12)}`, 6.5);
  }
  lastPhase = G.phase;
  // the rescue coming in: where, and the one minute
  if (hs !== lastHeli) {
    if ((hs === 'descend' || hs === 'landing') && pp && G.state === 'play' && !touch) {   /* phones: the helicopter's own banner says it; no room for both */
      let lz = null; try { lz = Z.HELI.lzPos(); } catch (e) { }
      if (!lz || Math.hypot(lz.x - pp.x, lz.z - pp.z) < 120) { const E = Z.STORY && Z.STORY.ending; stamp(String((E && E.name) || 'The landing zone'), `${dayName(G, Z.STORY)} · ${hh(G.hour)} · it waits one minute`, 5.5); seen.heliAt = now; }
    }
    lastHeli = hs;
  }
  // story people: name cards the first time you're close and looking at them
  const cast = Z.PEOPLE && Z.PEOPLE.PPL && !Z.PEOPLE.PPL.mapCast ? Z.PEOPLE.PPL.cast : null;
  if (cast && pp && G.state === 'play' && Z.camera) {
    const look = (u, r) => { if (!u || !u.s) return false; const d = Math.hypot(u.s.pos.x - pp.x, u.s.pos.z - pp.z); if (d > r) return false; const v = Z.camera.getWorldDirection(u.s.pos.clone()); const dx = u.s.pos.x - Z.camera.position.x, dz = u.s.pos.z - Z.camera.position.z, l = Math.hypot(dx, dz) || 1; return (v.x * dx + v.z * dz) / (l * Math.hypot(v.x, v.z) || 1) > 0.8; };
    if (G.phase === 'calm') {
      if (!seen.gary && cast.gary && cast.gary.alive && look(cast.gary, 9)) { seen.gary = 1; stamp('GARY', 'first in line for a Quick Stop burger', 4.5, true); }
      else if (!seen.dale && cast.dale && cast.dale.alive && look(cast.dale, 8)) { seen.dale = 1; stamp('DALE MILLER', '68 Main · Linda\'s husband · washing the truck', 4.5, true); }
    }
    if (G.phase === 'news' && G.news && !G.news.tv && cast.gary && G.news.t > 26.4 && !seen.garyTurn) {   // Gary gets back up: the camera finds him
      seen.garyTurn = 1; const g = cast.gary.s.pos, d = Math.hypot(g.x - pp.x, g.z - pp.z);
      if (d < 45) { nudge = { yaw: Math.atan2(g.x - pp.x, g.z - pp.z), until: now + 1400 }; stamp('GARY', 'patient zero', 4, true); }
    }
    if (G.phase !== 'calm' && !seen.daleZ && Z.Z && Z.Z.list) { for (const u of Z.Z.list) if (u.dale && u.active && u.alive && look(u, 11)) { seen.daleZ = 1; stamp('DALE MILLER', 'He went in after Linda.', 4.5, true); break; } }
  }
  if (nudge) { if (now > nudge.until || G.state !== 'play') nudge = null; else { let d = nudge.yaw - G.camYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); G.camYaw += d * 0.16; } }
  if (stampT && now > stampT) { stampT = 0; const el = D.getElementById('zcStamp'); if (el) el.classList.remove('on'); }
  // the bars: 2 = a real cinematic (the lift-off, the end, the noon outbreak); 1 = a beat (a chapter card, the landing)
  let bars = 0;
  const big = D.getElementById('big'), chapOn = big && big.classList.contains('zc-chap') && body.classList.contains('bigOn') && now - chapAt < 4200;
  if (body.classList.contains('cine') || G.boarded || G.heliCine || G.state === 'result') bars = 2;
  else if (G.phase === 'news' && G.state === 'play') bars = touch ? 1 : 2;
  else if (chapOn || (seen.heliAt && now - seen.heliAt < 5500)) bars = 1;
  if (G.state === 'title' || G.state === 'note' || G.state === 'pause') bars = 0;
  body.classList.toggle('zcBars1', bars === 1); body.classList.toggle('zcBars2', bars === 2);
}

function boot() {
  if (D.getElementById('zcCss')) return;
  const st = D.createElement('style'); st.id = 'zcCss'; st.textContent = CSS; D.head.appendChild(st);
  const bars = D.createElement('div'); bars.id = 'zcBars'; bars.innerHTML = '<i class="t"></i><i class="b"></i>'; D.body.appendChild(bars);
  const sp = D.createElement('div'); sp.id = 'zcStamp'; D.body.appendChild(sp);
  const big = D.getElementById('big'); if (big) new MutationObserver(() => dressBig(big)).observe(big, { childList: true });
  const cap = D.getElementById('caption'); if (cap) new MutationObserver(() => dressCaption(cap)).observe(cap, { childList: true, characterData: true, subtree: true });
  const note = D.getElementById('note'), nt = D.getElementById('noteText');
  if (note) new MutationObserver(() => { if (note.classList.contains('show')) dressNote(); }).observe(note, { attributes: true, attributeFilter: ['class'] });
  if (nt) new MutationObserver(() => { if (note && note.classList.contains('show') && nt.dataset.zcRaw !== nt.textContent) dressNote(); }).observe(nt, { childList: true, characterData: true });
  setInterval(() => { try { tick(); } catch (e) { } }, 100);
}
if (D && typeof window !== 'undefined' && !window.__zaCine) {
  window.__zaCine = true;
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot, { once: true }); else setTimeout(boot, 0);   /* after story.js has finished loading (NOTES) */
}
