// Zombie_Apocalypse — touch controls for iPhone / iPad (and any touch-first device). Only ever switched on when
// mobile.js says this is a touch device (or ?touch=1): on desktop nothing here runs.
// Everything maps onto the game's own input — the keys Set, synthetic key presses, G.mouse, G.shoveReq, G.stick —
// so every bit of game logic stays exactly the same.
import { DEV } from './mobile.js';
import { icon } from './icons.js';

// icons the HUD set doesn't have (same 24×24 line style as icons.js)
const EX = {
  jump: '<path d="M12 20V7"/><path d="M6.5 12.5L12 7l5.5 5.5"/><path d="M5 3.5h14"/>',
  crouch: '<circle cx="12" cy="5" r="2.2"/><path d="M9 21l1.2-5.5L7 12l3.5-4h3l3 4.5-3.5 1.5L15 21"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12"/><path d="M11 11V4a1.5 1.5 0 0 1 3 0v7"/><path d="M14 11V5.5a1.5 1.5 0 0 1 3 0V14c0 4-2.6 7-6.5 7-2.6 0-4.1-1.2-5.4-3.2L3.4 14.6a1.5 1.5 0 0 1 2.5-1.6L8 15.5"/>',
  eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  shove: '<path d="M4 12h9"/><path d="M10 7l5 5-5 5"/><path d="M19 4v16"/>',
  reload: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4.5V11h-6.5"/>',
  lantern: '<path d="M9 3.5h6M12 3.5V6"/><path d="M8 6h8l1 3v8.5L16 21H8l-1-3.5V9z"/><path d="M12 10.5c1.4 1.3 1.6 3.1 0 4.5-1.6-1.4-1.4-3.2 0-4.5z"/>',
  view: '<path d="M3 8.5h3.5l2-2.5h7l2 2.5H21V19H3z"/><circle cx="12" cy="13" r="3.6"/>',
  gas: '<path d="M7 21h10"/><path d="M8.5 21l1.5-15h4l1.5 15"/><path d="M10 11h4"/>',
  brake: '<rect x="5" y="9" width="14" height="10" rx="1.5"/><path d="M8 9V6h8v3"/>',
  exit: '<path d="M14 4h5v16h-5"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h10"/>',
  hbrake: '<circle cx="12" cy="12" r="8"/><path d="M12 7v6"/><circle cx="12" cy="16.2" r=".6"/>',
  horn: '<path d="M4 10v4h3l6 4V6l-6 4z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/>',   // [fix100]
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',   // [fix100]
  radio: '<rect x="5" y="8" width="14" height="13" rx="2"/><path d="M8 8l8-5"/><circle cx="12" cy="14.5" r="2.6"/>',   // [fix100]
};
export const ic = n => EX[n] ? `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${EX[n]}</svg>` : icon(n);

// the tutorial and tips, said for thumbs
export const TOUCH_TUT = {
  look: { keys: ['Drag'], text: 'Drag your finger on the <b>right side</b> of the screen to turn the camera.' },
  walk: { keys: ['Stick'], text: 'Put your thumb down anywhere on the <b>left side</b> and slide it to walk. You go the way the camera faces.' },
  sprint: { keys: ['Push far'], text: 'Push the stick <b>all the way out</b> to run — or <b>double-tap</b> the left side to keep running. Running tires you out, and they hear it.' },
  crouch: { keys: ['Crouch'], text: 'Tap the <b>crouch</b> button: quiet, and harder to see. Tap it again to stand up.' },
  jump: { keys: ['Jump'], text: 'Tap <b>jump</b> (the arrow). Near a fence, a hedge or a ledge, it vaults or climbs over.' },
  view: { keys: ['View'], text: 'Tap the <b>camera</b> button at the top right to switch between first and third person.' },
  door: { keys: ['Use'], text: 'Walk up to a door and tap <b>Use</b> (the hand) — or the label in the middle of the screen. Close doors behind you later: they slow the dead down.' },
  search: { keys: ['Use'], text: 'Find a <b>cupboard, drawer or the fridge</b> and tap <b>Use</b> to search it. What you find goes into your backpack.' },
  bag: { keys: ['Bag'], text: 'Tap the <b>backpack</b> button on the right, just above the big attack button: you swing it round and open it.' },
  eat: { keys: ['Bag'], text: 'In the backpack, tap <b>Eat</b> or <b>Drink</b> on something. Food and water keep you going.' },
  phone: { keys: ['Phone'], text: 'Tap the <b>phone</b> button at the top right. Open <b>Messages</b> and text Mom or Ben.' },
  attack: { keys: ['Attack'], text: 'Tap the big <b>attack</b> button to swing at the air. The dot in the middle is your aim; <b>shove</b> pushes them off you.' },
};
export const TOUCH_TIPS = {
  zombie: { keys: ['Attack'], text: 'Put the dot on the <b>head</b> — only that puts them down for good. Or don\'t fight: run, and close doors behind you.' },
  grab: { keys: ['MASH'], text: 'Tap <b>MASH</b> as fast as you can to break free before it bites.' },
  night: { keys: ['Light'], text: 'Tap the <b>flashlight</b> button. It helps you see — and helps them see you.' },
  bleed: { keys: ['Heal'], text: 'You\'re bleeding. Tap the <b>HEAL</b> button — or open the backpack and use one.' },
  hungry: { keys: ['Bag'], text: 'Open your <b>backpack</b> (top right) and eat something before you get weak.' },
  weapon: { keys: ['Slots'], text: 'It\'s in your hand. Tap the <b>weapon slots</b> at the top right to switch — the rest ride on your backpack.' },
};
export function touchStep(S, tips = false) {
  if (!DEV.touch || !S) return S;
  const T = (tips ? TOUCH_TIPS : TOUCH_TUT)[S.id];
  return T ? { ...S, ...T } : S;
}
// in-game text that names keys, said for thumbs
const TW = { F: 'LIGHT', Q: 'HEAL', Tab: 'BAG', T: 'phone', C: 'CROUCH', V: 'view', L: 'LAMP', G: 'THROW', H: 'FIRE', R: 'RELOAD' };
export function touchWords(s) {
  if (!DEV.touch || !s || typeof s !== 'string') return s;
  return s
    .replace(/W \/ S drive · A \/ D steer · Space handbrake · E get out/g, 'GAS / BRAKE · stick steers · EXIT gets out')
    .replace(/W pedal · S brake · A \/ D steer · Shift sprint · Space jump · E get off/g, 'GAS pedals · stick steers · EXIT gets off')
    .replace(/press L to light it, E to set it down/g, 'the LAMP button lights it, USE sets it down')
    .replace(/\b([Pp])ress (<b>|<kbd>)?E(<\/b>|<\/kbd>)?(?![a-zA-Z])/g, (m, p, a = '', b = '') => (p === 'P' ? 'Tap ' : 'tap ') + a + 'USE' + b)
    .replace(/\bE( again)?:/g, 'USE$1:')   // [fix100]
    .replace(/<b>E<\/b>/g, '<b>USE</b>').replace(/— E\b/g, '— USE')
    .replace(/\bMash (<b>|<kbd>)?Space(<\/b>|<\/kbd>)?/gi, 'Tap MASH')
    .replace(/\b([Pp])ress (<b>|<kbd>)?(F|Q|Tab|T|C|V|L|G|H|R)(<\/b>|<\/kbd>)?(?![a-zA-Z0-9])/g, (m, p, a = '', k, b = '') => (p === 'P' ? 'Tap' : 'tap') + ' the ' + a + TW[k] + b + ' button')
    /* [design] key hints in brackets ("bandage it (Q)", "(E)", "(Space)") and bare "Space to …" become the touch button's name */
    .replace(/\s*\((?:press |key )?(F|Q|Tab|T|C|V|L|G|H|R|E|J|Space|Esc)\)/g, (m, k) => ` (tap ${k === 'E' ? 'USE' : k === 'Space' ? 'JUMP' : k === 'J' ? 'POP' : k === 'Esc' ? '✕' : TW[k]})`)
    .replace(/\b(Hold|hold) (<b>|<kbd>)?Space(<\/b>|<\/kbd>)?/g, (m, h, a = '', b = '') => h + ' ' + a + 'JUMP' + b)
    .replace(/\b(Space|SPACE) to\b/g, (m, w) => w === 'SPACE' ? 'TAP JUMP TO' : 'tap JUMP to');
}

const CSS = `
body.touch, body.touch * { -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
html.touch, body.touch { touch-action: none; overscroll-behavior: none; -webkit-text-size-adjust: 100%; }
body.touch button, body.touch select, body.touch input, body.touch label, body.touch .mi, body.touch .dbtn, body.touch .slot { touch-action: manipulation; }
body.touch .center-panel, body.touch #bagBody, body.touch #phoneScreen, body.touch .pchat, body.touch #slotList, body.touch #whoList, body.touch .bagwrap { touch-action: pan-y; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; }
body.touch canvas#gl { cursor: default; }
body.touch #help, body.touch #title .hint .k { display: none !important; }
#tcZone { position: fixed; inset: 0; z-index: 4; touch-action: none; display: none; }
#tc { position: fixed; inset: 0; z-index: 7; pointer-events: none; display: none; font-family: 'Oswald', 'Arial Narrow', sans-serif; }
body.tcOn #tcZone, body.tcOn #tc { display: block; }
#tc .tb { position: absolute; pointer-events: auto; box-sizing: border-box; width: var(--s, 56px); height: var(--s, 56px); margin: calc(var(--s, 56px) / -2) 0 0 calc(var(--s, 56px) / -2);
  border-radius: 50%; background: rgba(10,10,9,.42); border: 1.5px solid rgba(236,230,218,.34); color: #ece6da; display: flex; align-items: center; justify-content: center;
  font-size: calc(var(--s, 56px) * .44); padding: 0; touch-action: none; transition: transform .08s, background .12s, opacity .2s; opacity: .92; }
#tc .tb .ic { width: 1em; height: 1em; }
#tc .tb.dn { transform: scale(.9); background: rgba(236,230,218,.32); }
#tc .tb.on { background: rgba(198,42,30,.55); border-color: rgba(255,140,120,.75); }
#tc .tb.hot { border-color: #ffd27a; box-shadow: 0 0 0 2px rgba(255,210,122,.35), 0 0 18px rgba(255,210,122,.35); color: #ffe3a8; }
#tc .tb.off { display: none; }
#tc .tb i { position: absolute; right: -3px; top: -3px; min-width: 18px; height: 18px; border-radius: 9px; background: #c62a1e; color: #fff; font: 600 11px/18px Oswald, sans-serif; font-style: normal; text-align: center; padding: 0 4px; box-sizing: border-box; }
#tc .tb em { position: absolute; left: 50%; bottom: 5px; transform: translateX(-50%); font: 500 10.5px Oswald, sans-serif; letter-spacing: .1em; line-height: 1; font-style: normal; color: rgba(236,230,218,.8); white-space: nowrap; text-shadow: 0 1px 2px #000; text-transform: uppercase; }
#tc .tb.big { --s: 84px; background: rgba(150,30,22,.42); border-color: rgba(255,150,130,.5); }
#tc .tb.big em { bottom: 9px; font-size: 11px; }
#tcR .tb:not(.big) .ic { transform: translateY(-5px) scale(.9); }
#tcT .tb em { display: none; }
#tcR { position: absolute; right: calc(env(safe-area-inset-right, 0px) + 18px + 42px); bottom: calc(env(safe-area-inset-bottom, 0px) + 14px + 42px); width: 0; height: 0; }
#tcT { position: absolute; right: calc(env(safe-area-inset-right, 0px) + 10px); top: calc(env(safe-area-inset-top, 0px) + 8px); display: flex; gap: 8px; }
#tcT .tb { position: relative; margin: 0; --s: 48px; }
body.tcTTight #tcT { gap: 5px; } body.tcTTight #tcT .tb { --s: 40px; } body.tcTTight #tcT #mpChatBtn { height: 40px !important; padding: 0 8px !important; }
#tcStick { position: absolute; width: 128px; height: 128px; margin: -64px 0 0 -64px; border-radius: 50%; border: 2px solid rgba(236,230,218,.28); background: radial-gradient(circle, rgba(10,10,9,.05), rgba(10,10,9,.28)); display: none; pointer-events: none; }
#tcStick.show { display: block; }
#tcStick.idle { opacity: .45; }
#tcStick.run { border-color: rgba(255,170,120,.75); }
#tcStick .k { position: absolute; left: 50%; top: 50%; width: 56px; height: 56px; margin: -28px 0 0 -28px; border-radius: 50%; background: rgba(236,230,218,.4); border: 1.5px solid rgba(255,255,255,.55); }
#tcStick .r { position: absolute; left: 50%; top: -18px; transform: translateX(-50%); font: 600 10px Oswald, sans-serif; letter-spacing: .25em; color: #ffb890; display: none; text-shadow: 0 1px 2px #000; }
#tcStick.run .r { display: block; }
#tcMash { position: absolute; left: 50%; bottom: calc(env(safe-area-inset-bottom, 0px) + 18%); transform: translateX(-50%); pointer-events: auto; width: 150px; height: 150px; border-radius: 50%; background: rgba(198,42,30,.65);
  border: 3px solid #ffb4a4; color: #fff; font: 400 40px 'Bebas Neue', Oswald, sans-serif; letter-spacing: .1em; display: none; align-items: center; justify-content: center; touch-action: none; animation: tcm .25s infinite alternate; }
@keyframes tcm { to { transform: translateX(-50%) scale(1.06); } }
#tcMash.show { display: flex; }
#tcMash.dn { background: rgba(255,90,70,.85); }
#tcRot { position: fixed; inset: 0; z-index: 70; background: #0b0b0a; color: #ece6da; display: none; flex-direction: column; align-items: center; justify-content: center; text-align: center; font: 500 18px Oswald, sans-serif; letter-spacing: .14em; padding: 24px; }
#tcRot b { font: 400 clamp(26px, 10vw, 44px) 'Bebas Neue', Oswald, sans-serif; letter-spacing: .1em; display: block; margin-bottom: 8px; white-space: nowrap; }
#tcRot small { display: block; max-width: 86vw; font: 300 clamp(13px, 4vw, 16px)/1.4 Oswald, sans-serif; letter-spacing: .08em; color: #9b9486; }
#tcRot .ph { width: 46px; height: 80px; border: 3px solid #ece6da; border-radius: 9px; margin: 0 auto 22px; animation: tcr 1.8s ease-in-out infinite; }
@keyframes tcr { 0%, 25% { transform: rotate(0); } 60%, 100% { transform: rotate(-90deg); } }
@media (orientation: portrait) { body.touch.phone.playing #tcRot, body.touch.phone.tvmode #tcRot { display: flex; } }
body.touch #prompt.tap { pointer-events: auto; z-index: 6; padding: 8px 14px; border-radius: 6px; background: rgba(10,10,9,.45); border: 1px solid rgba(255,210,122,.45); }
body.touch #slots { pointer-events: auto; z-index: 6; }
body.touch #slots .slot { cursor: pointer; }
body.touch #struggle .s kbd { display: none; }
/* the HUD, out of the way of the thumbs */
body.touch #weapon { display: none !important; }
/* (these boxes are CSS-zoomed by --ui, and WebKit zooms their offsets too: divide by it) */
body.touch #slots { right: calc((env(safe-area-inset-right, 0px) + 10px) / var(--ui)) !important; bottom: auto !important; top: calc((env(safe-area-inset-top, 0px) + 62px) / var(--ui)) !important; }
body.touch #vitals { left: calc((env(safe-area-inset-left, 0px) + 8px) / var(--ui)) !important; bottom: auto !important; top: calc((env(safe-area-inset-top, 0px) + 6px) / var(--ui)) !important; }
body.touch #obj { left: calc((env(safe-area-inset-left, 0px) + 8px) / var(--ui)) !important; top: calc((env(safe-area-inset-top, 0px) + 10px + var(--vitH, 80px)) / var(--ui)) !important; }
body.touch #toasts { right: auto !important; left: calc((env(safe-area-inset-left, 0px) + 10px) / .8) !important; top: calc((var(--objB, 50vh) + 8px) / .8) !important; align-items: flex-start !important; }
body.touch.tcBig #tut, body.touch.grabbed #tut { display: none !important; }
body.touch.tcDrive #tut { left: calc((env(safe-area-inset-left, 0px) + 8px) / var(--ui)) !important; transform: none; top: calc((var(--objB, 40vh) + 8px) / var(--ui)) !important; width: min(300px, 34vw) !important; }
body.touch #tut { top: calc((env(safe-area-inset-top, 0px) + 76px) / var(--ui)) !important; bottom: auto !important; left: 50% !important; transform: translateX(-50%); width: min(380px, 50vw) !important; }
body.touch.tcBag #tut { top: auto !important; bottom: calc((env(safe-area-inset-bottom, 0px) + 10px) / var(--ui)) !important; left: calc((env(safe-area-inset-left, 0px) + 8px) / var(--ui)) !important; transform: none; width: min(300px, 30vw) !important; }
body.touch #tut button { padding: 10px 6px !important; }
body.touch #caption { bottom: calc(env(safe-area-inset-bottom, 0px) + 10px) !important; left: calc((100vw - 380px - env(safe-area-inset-right, 0px)) / 2 + env(safe-area-inset-left, 0px) / 2) !important; max-width: calc(100vw - 400px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)) !important; min-width: 240px; z-index: 8; pointer-events: none; -webkit-line-clamp: 5 !important; }
body.touch #prompt { bottom: 31vh !important; }
body.touch.phone #prompt { left: auto !important; right: 40vw; bottom: auto !important; top: 64% !important; transform: translateY(-50%) !important; max-width: 40vw; white-space: normal !important; flex-wrap: wrap; z-index: 8; box-sizing: border-box; }
body.touch.phone #prompt .sm { flex-basis: 100%; margin-top: 2px; }
body.touch.phone { --ui: .66 !important; }
body.touch.phone #compass { top: calc((env(safe-area-inset-top, 0px) + 54px) / var(--ui)) !important; width: 260px !important; }
body.touch.phone #tut { width: min(420px, 50vw) !important; }
body.touch.tablet #tut { top: calc((env(safe-area-inset-top, 0px) + 136px) / var(--ui)) !important; }   /* [fix100] below #zCount */
body.touch.tcBag #tut, body.touch.tablet.tcBag #tut { display: none !important; }   /* [fix100] the open backpack wins over the tutorial card */
body.touch.phone #toasts .toast:nth-last-child(n+3) { display: none; }   /* [fix100] phones: two toasts at most, clear of the stick */
body.touch.phone.tcBig #slots { visibility: hidden !important; }   /* [fix100] */
#tc .tb.opening { transform: scale(.88); background: rgba(236,230,218,.4); }   /* [fix100] */
body.touch #tcT #mpChatBtn { position: relative !important; left: auto !important; bottom: auto !important; top: auto !important; pointer-events: auto; height: 48px; padding: 0 12px !important; }   /* [fix100] CHAT in the top-right row */
body.touch.phone #vitals { width: 230px !important; padding: 8px 10px !important; }
body.touch.phone #obj { width: min(300px, 40vw) !important; min-width: 150px !important; box-sizing: border-box; }
body.touch.phone #obj .ch { letter-spacing: .18em !important; flex-wrap: wrap; }
body.touch.phone #obj .o { font-size: 12px !important; line-height: 1.35 !important; }
body.touch.phone #caption { font-size: 14px !important; }
body.touch #toasts { zoom: .8; }
body.touch #toasts .toast { max-width: 38vw; }
body.touch.phone .center-panel { max-height: calc(100vh - 12px) !important; overflow-y: auto !important; }
body.touch.tablet { --ui: .9 !important; }
#bagClose { min-width: 96px; min-height: 44px; font-size: 16px !important; }
body.touch #intro .skip, body.touch #tv .skip, body.touch #note .close { font-size: 13px; }
#tcHow { margin: 0 0 14px; padding: 10px 14px; border-left: 2px solid #c62a1e; background: rgba(255,255,255,.04); font-size: 13px; line-height: 1.7; text-align: left; }
#tcHow b { color: #fff; }
/* [mob] the Use prompt on phones: its sub-line one line; the objective steps aside while it covers it */
body.touch.phone #prompt .sm { white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis; max-width: 100%; }
body.touch.phone #prompt .tx { max-width: 100%; }
body.tcPromptObj #obj { visibility: hidden !important; }
/* [mob] MASH: low in the middle, clear of the crosshair (GRABBED! sits above it, placed by placeMash) */
/* [push] every touch target at least 44 pt: the weapon slots (zoomed .8 on touch) get 56 px boxes = 45 pt */
body.touch #slots .slot, body.touch.mobSlotTight #slots .slot { min-width: 56px !important; min-height: 56px !important; justify-content: center; }
body.touch.phone #tut button { position: relative; } body.touch.phone #tut button::after { content: ''; position: absolute; left: -2px; right: -2px; top: -6px; bottom: -6px; }   /* [push] the compact card's buttons: 46 pt to a finger */
body.touch.phone #compass { top: calc((env(safe-area-inset-top, 0px) + 60px) / var(--ui)) !important; }   /* [push] under the top-right row */
/* [wave3] while the backpack, the shop, pause or any other sheet is up, the USE prompt and the chapter card stay out of it (they sat on top) */
body.touch.tcBag #prompt { visibility: hidden !important; pointer-events: none !important; }
body.touch:has(.screen.show) #prompt { visibility: hidden !important; pointer-events: none !important; }   /* [wave3] (own rule: a browser without :has still hides it while the bag is open) */
/* [wave3] the "which one?" chooser: always fully on screen (on an iPhone SE it ran off the top), two columns on a phone,
   scrolls if it still doesn't fit; the tutorial card steps aside while it's up */
body.touch #actPick { top: 50%; bottom: auto; transform: translate(-50%, -50%); max-height: calc(100vh - 16px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)); overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; -webkit-overflow-scrolling: touch; }
body.touch.phone #actPick { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; padding: 8px; width: min(640px, calc(100vw - 24px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px))); }
body.touch.phone #actPick .hd, body.touch.phone #actPick button.x { grid-column: 1 / -1; }
body.touch.phone #actPick button { font-size: 15px; line-height: 1.2; padding: 6px 8px; min-height: 48px; }
body.touch.phone #actPick button em { font-size: 11.5px; line-height: 1.25; }
body.touch:has(#actPick) #tut { visibility: hidden !important; }
/* [wave3] multiplayer room: the rule buttons (1 / 3 / 5, x1...) are finger-sized; no keyboard hint on Walk around */
body.touch #mp .mpob { min-height: 44px; min-width: 44px; }
body.touch #mp .mpwalk small { display: none; }
#tcMash { --ms: clamp(84px, 26vh, 150px); width: var(--ms); height: var(--ms); font-size: calc(var(--ms) * .27); bottom: calc(env(safe-area-inset-bottom, 0px) + max(10px, min(18vh, 50vh - var(--ms) - 52px))); }
`;

export function initTouch(A) {
  if (!DEV.touch) return null;
  const { G, keys, save } = A;
  const $ = id => document.getElementById(id);
  document.documentElement.classList.add('touch');
  document.body.classList.add('touch', DEV.phone ? 'phone' : 'tablet');
  // let the page reach under the notch / home bar, and use env(safe-area-inset-*) to keep clear of them
  { const m = document.querySelector('meta[name=viewport]'); if (m && !/viewport-fit/.test(m.content)) m.content += ', viewport-fit=cover'; }
  { const st = document.createElement('style'); st.id = 'touchCSS'; st.textContent = CSS; document.head.appendChild(st); }

  // ---- synthetic keys, reference-counted (two things can hold W: the stick and the GAS pedal)
  const held = new Map();
  const fire = (type, code) => dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true, cancelable: true }));
  const press = code => { fire('keydown', code); fire('keyup', code); };
  function hold(code, src, on) {
    let s = held.get(code); if (!s) held.set(code, s = new Set());
    const was = s.size > 0; if (on) s.add(src); else s.delete(src);
    if (!was && s.size) fire('keydown', code); else if (was && !s.size) fire('keyup', code);
  }
  const buzz = ms => { try { if (save.haptics !== false && navigator.vibrate) navigator.vibrate(ms); } catch { } };   // [fix100] haptics (Android; iOS ignores it)
  function releaseAll() { for (const [code, s] of held) if (s.size) { s.clear(); fire('keyup', code); } G.mouse.left = G.mouse.right = false; if (A.rdrag) A.rdrag.on = false; stickEnd(); lookId = null; for (const b of Object.values(B)) b.el.classList.remove('dn'); bLook.clear(); LV.v = 0; LV.t = 0; }   // [push] (+ look trails / speed)

  // ---- DOM
  const zone = document.createElement('div'); zone.id = 'tcZone'; document.body.appendChild(zone);
  const root = document.createElement('div'); root.id = 'tc'; document.body.appendChild(root);
  root.innerHTML = `<div id="tcStick"><div class="r">RUN</div><div class="k"></div></div><div id="tcR"></div><div id="tcT"></div><div id="tcMash">MASH</div>`;
  const rot = document.createElement('div'); rot.id = 'tcRot'; rot.innerHTML = '<div class="ph"></div><b>TURN YOUR PHONE</b><small>Zombie_Apocalypse plays sideways</small>'; document.body.appendChild(rot);
  const stickEl = $('tcStick'), knob = stickEl.querySelector('.k'), R = $('tcR'), T = $('tcT'), mash = $('tcMash');
  { const h = Math.round(98 * (DEV.phone ? 1 : 1.18) / 2); R.style.right = `calc(env(safe-area-inset-right, 0px) + 18px + ${h}px)`; R.style.bottom = `calc(env(safe-area-inset-bottom, 0px) + 14px + ${h}px)`; }

  // buttons: id → { el, ...def }. Ring positions are polar around the attack button (angle in degrees, 180 = left).
  const B = {};
  const Q = { bag: null, pause: null };   // [mob] queued bag / pause taps
  const K = DEV.phone ? 1 : 1.18;
  function btn(id, parent, def) {
    const el = document.createElement('button'); el.className = 'tb' + (def.big ? ' big' : ''); el.dataset.b = id; el.setAttribute('aria-label', def.label || id);
    el.innerHTML = ic(def.icon) + (def.em != null ? `<em>${def.em}</em>` : '') + '<i style="display:none"></i>';
    if (def.s) el.style.setProperty('--s', Math.round(def.s * K) + 'px');
    if (def.at) { const [r, a] = def.at, rad = a * Math.PI / 180; el.style.left = Math.round(Math.cos(rad) * r * K) + 'px'; el.style.top = Math.round(-Math.sin(rad) * r * K) + 'px'; }
    parent.appendChild(el); B[id] = { el, ...def, badge: el.querySelector('i'), emEl: el.querySelector('em') };
    return B[id];
  }
  // on foot
  btn('attack', R, { big: true, icon: 'fist', em: '', s: 98, at: [0, 0], down: () => { if (G.grabbedBy) { press('Space'); return; } try { A.assist && A.assist(); } catch { } G.mouse.left = true; G.clickReq = true; }, up: () => { G.mouse.left = false; }, label: 'Attack' });
  btn('aim', R, { icon: 'eye', em: 'aim', s: 64, at: [132, 184], down: () => { G.mouse.right = true; if (A.rdrag) { A.rdrag.on = true; A.rdrag.d = 0; A.rdrag.t = performance.now(); } }, up: () => { G.mouse.right = false; if (A.rdrag) A.rdrag.on = false; }, label: 'Aim / zoom (hold)' });
  btn('bag', R, { icon: 'backpack', em: 'bag', s: 64, at: [134, 84], tap: () => { const n = performance.now(); if (n - (B.bag.tT || 0) < 120) return; B.bag.tT = n;   // [fix100] instant feedback [mob] (only a finger bounce is ignored)
    const opening = G.state === 'bag' || (G.packAnim && G.packAnim.dir > 0);   // [mob] a second tap while it swings round zips it back up
    if (opening) { Q.bag = null; B.bag.el.classList.remove('opening'); const Z = window.ZA; if (Z && Z.closeBag) Z.closeBag(); else press('Tab'); return; }   // [mob]
    releaseAll(); B.bag.el.classList.add('opening'); G.bagOpening = true; Q.bag = n; press('Tab'); }, label: 'Backpack' });   // [mob] bagOpening: set at once
  btn('use', R, { icon: 'hand', em: 'use', s: 64, at: [136, 153], tap: () => press('KeyE'), label: 'Use' });
  btn('jump', R, { icon: 'jump', em: 'jump', s: 64, at: [136, 118], down: () => hold('Space', 'jump', true), up: () => hold('Space', 'jump', false), label: 'Jump / climb' });
  btn('shove', R, { icon: 'shove', em: 'shove', s: 56, at: [212, 182], tap: () => { G.shoveReq = true; }, label: 'Shove' });
  btn('crouch', R, { icon: 'crouch', em: 'crouch', s: 56, at: [212, 160], tap: () => press('KeyC'), label: 'Crouch' });
  btn('reload', R, { icon: 'reload', em: 'reload', s: 56, at: [212, 138], tap: () => press('KeyR'), label: 'Reload' });
  btn('heal', R, { icon: 'cross', em: 'heal', s: 56, at: [212, 116], tap: () => press('KeyQ'), label: 'Bandage' });
  btn('bottle', R, { icon: 'bottle', em: 'throw', s: 52, at: [286, 177], tap: () => press('KeyG'), label: 'Throw a bottle' });
  btn('molotov', R, { icon: 'flame', em: 'fire', s: 52, at: [286, 163], tap: () => press('KeyH'), label: 'Throw a Molotov' });
  btn('cracker', R, { icon: 'firecracker', em: 'pop', s: 52, at: [286, 121], tap: () => press('KeyJ'), label: 'Throw firecrackers' });   // [content]
  btn('light', R, { icon: 'torch', em: 'light', s: 52, at: [286, 149], tap: () => press('KeyF'), label: 'Flashlight' });
  btn('lantern', R, { icon: 'lantern', em: 'lamp', s: 52, at: [286, 135], tap: () => press('KeyL'), label: 'Lantern' });
  // at the wheel / on the bike
  btn('gas', R, { big: true, icon: 'gas', em: 'gas', s: 84, at: [0, 0], down: () => hold('KeyW', 'gas', true), up: () => hold('KeyW', 'gas', false), label: 'Gas' });
  btn('brake', R, { icon: 'brake', em: 'brake', s: 64, at: [104, 180], down: () => hold('KeyS', 'brake', true), up: () => hold('KeyS', 'brake', false), label: 'Brake / reverse' });
  btn('hbrake', R, { icon: 'hbrake', em: 'drift', s: 52, at: [100, 112], down: () => hold('Space', 'hb', true), up: () => hold('Space', 'hb', false), label: 'Handbrake' });
  btn('exit', R, { icon: 'exit', em: 'exit', s: 52, at: [178, 150], tap: () => press('KeyE'), label: 'Get out' });
  btn('horn', R, { icon: 'horn', em: 'horn', s: 52, at: [178, 118], down: () => hold('KeyH', 'horn', true), up: () => hold('KeyH', 'horn', false), label: 'Horn (hold)' });   // [fix100]
  // [fix100] multiplayer voice: hold to talk / to use the radio (presses the voice keys set in voice settings)
  const vKey = k => { try { return JSON.parse(localStorage.getItem('zapoc.voice') || '{}')[k]; } catch { return null; } };
  btn('talk', R, { icon: 'mic', em: 'talk', s: 52, at: [212, 94], down: () => hold(vKey('pttKey') || 'KeyB', 'talk', true), up: () => hold(vKey('pttKey') || 'KeyB', 'talk', false), label: 'Talk (hold)' });
  btn('radio', R, { icon: 'radio', em: 'radio', s: 52, at: [212, 202], down: () => hold(vKey('radioKey') || 'KeyN', 'radio', true), up: () => hold(vKey('radioKey') || 'KeyN', 'radio', false), label: 'Radio (hold)' });
  // the top row
  btn('view', T, { icon: 'view', tap: () => press('KeyV'), label: 'First / third person' });
  btn('phone', T, { icon: 'phone', tap: () => press('KeyT'), label: 'Phone' });
  btn('pause', T, { icon: 'pause', tap: () => { releaseAll(); if (G.packAnim) { Q.pause = performance.now(); return; } press('Escape'); }, label: 'Pause' });   // [mob] a pause tap while the backpack swings waits for it

  // ---- looking: a quick swipe turns further than a slow drag of the same length
  const lookK = () => (DEV.phone ? 1.8 : 1.3);
  // [push] the look curve, by finger SPEED (px per ms, smoothed — the same on a 60 Hz and a 120 Hz screen): a slow drag is
  // fine aim (x0.7), a normal drag x1, a fast flick up to x1.9 so you can turn round with one swipe
  const LV = { v: 0, t: 0 };
  const lookGain = v => v <= 0.12 ? 0.7 : v <= 0.45 ? 0.7 + 0.3 * (v - 0.12) / 0.33 : 1 + 0.9 * Math.min(1, (v - 0.45) / 1.8) ** 1.3;   // [push]
  const lookBy = (dx, dy) => { const n = performance.now(), el = Math.max(4, Math.min(50, n - (LV.t || n - 16))); LV.t = n;   // [push]
    const v = Math.hypot(dx, dy) / el; LV.v = LV.v * 0.55 + v * 0.45; const k = lookK() * lookGain(LV.v); A.look(dx * k, dy * k); };   // [push]
  // ---- button touches (each finger tracked on its own: hold attack and drag to look at the same time)
  const owner = new Map();   // touch id → button id
  const bLook = new Map();   // touch id → last [x, y] (attack / aim also turn the camera when you slide off them)
  for (const [id, b] of Object.entries(B)) {
    const el = b.el;
    el.addEventListener('touchstart', e => {
      e.preventDefault(); e.stopPropagation();
      for (const t of e.changedTouches) { owner.set(t.identifier, id); if (id === 'attack' || id === 'aim') bLook.set(t.identifier, [t.clientX, t.clientY]); }
      if (el.classList.contains('dn')) return;
      el.classList.add('dn'); b.t0 = performance.now(); buzz(12);   // [fix100] haptics
      try { if (b.down) b.down(); else if (b.tap) b.tap(); } catch (err) { console.error(err); }
      A.tapSound && A.tapSound();
    }, { passive: false });
    const end = e => {
      e.preventDefault(); e.stopPropagation();
      let mine = false; for (const t of e.changedTouches) { bLook.delete(t.identifier); if (owner.get(t.identifier) === id) { owner.delete(t.identifier); mine = true; } }
      if (!mine) return;
      for (const v of owner.values()) if (v === id) return;   // another finger's still on it
      el.classList.remove('dn'); try { b.up && b.up(); } catch (err) { console.error(err); }
    };
    el.addEventListener('touchend', end, { passive: false }); el.addEventListener('touchcancel', end, { passive: false });
    if (id === 'attack' || id === 'aim') el.addEventListener('touchmove', e => {
      e.preventDefault();
      for (const t of e.changedTouches) { const p = bLook.get(t.identifier); if (!p) continue; const dx = t.clientX - p[0], dy = t.clientY - p[1]; p[0] = t.clientX; p[1] = t.clientY; if (lookId == null || lookId === t.identifier) lookBy(dx, dy); }
    }, { passive: false });
    // a mouse / pencil without touch events (and the tests): plain clicks still work
    el.addEventListener('mousedown', e => { if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return; e.preventDefault(); el.classList.add('dn'); if (b.down) b.down(); else if (b.tap) b.tap(); const up = () => { el.classList.remove('dn'); b.up && b.up(); removeEventListener('mouseup', up); }; addEventListener('mouseup', up); });
  }
  mash.addEventListener('touchstart', e => { e.preventDefault(); mash.classList.add('dn'); buzz(20); press('Space'); }, { passive: false });
  mash.addEventListener('touchend', e => { e.preventDefault(); mash.classList.remove('dn'); }, { passive: false });
  mash.addEventListener('mousedown', e => { e.preventDefault(); press('Space'); });

  // the weapon slots at the top right and the "Use" prompt in the middle are buttons too
  { const sl = new Map();   // touch id → { x0, y0, x, y, n, moved }
    $('slots').addEventListener('touchstart', e => { e.preventDefault(); for (const t of e.changedTouches) { const s = t.target.closest && t.target.closest('.slot'); sl.set(t.identifier, { x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY, n: s ? [...$('slots').children].indexOf(s) + 1 : 0, moved: false }); } }, { passive: false });
    $('slots').addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) { const q = sl.get(t.identifier); if (!q) continue; if (!q.moved && Math.hypot(t.clientX - q.x0, t.clientY - q.y0) >= 12) q.moved = true; if (q.moved && lookId == null) lookBy(t.clientX - q.x, t.clientY - q.y); q.x = t.clientX; q.y = t.clientY; } }, { passive: false });
    const se = e => { e.preventDefault(); for (const t of e.changedTouches) { const q = sl.get(t.identifier); sl.delete(t.identifier); if (q && !q.moved && q.n > 0 && e.type === 'touchend') press('Digit' + q.n); } };
    $('slots').addEventListener('touchend', se, { passive: false }); $('slots').addEventListener('touchcancel', se, { passive: false }); }
  { const bg = $('bag'); if (bg) bg.addEventListener('touchstart', e => { if (e.target === bg && G.state === 'bag') { e.preventDefault(); press('Tab'); } }, { passive: false }); }   // tap beside the backpack: zip it up
  $('prompt').addEventListener('touchstart', e => { if (!$('prompt').classList.contains('tap')) return; e.preventDefault();
    { let stk = false; for (const t of e.changedTouches) if (t.clientX < innerWidth * 0.42) { stk = true; if (ST.id == null && G.state === 'play') stickStart(t); } if (stk) return; }   // [mob] a thumb on the stick side moves, never uses
    // [act-i] the prompt sits over the 3D view: a tap on a usable thing behind it selects that thing (tap again to use), like a tap anywhere else
    const t = e.changedTouches && e.changedTouches[0], AC = window.ZA_ACT;
    if (t && AC && AC.tapHit && AC.tapHit(t.clientX, t.clientY)) { AC.tapSelect(t.clientX, t.clientY); return; }
    press('KeyE'); }, { passive: false });

  /* [wave3] the chooser scrolls when it doesn't fit: a finger that drags to scroll it must not pick the row it lets go on
     (act/core.js picks on touchend). A drag of 10 px or more swallows that touchend before it reaches the list */
  { const PK = new Map();
    document.addEventListener('touchstart', e => { for (const t of e.changedTouches) if (t.target && t.target.closest && t.target.closest('#actPick')) PK.set(t.identifier, { x: t.clientX, y: t.clientY, m: false }); }, { passive: true, capture: true });
    document.addEventListener('touchmove', e => { for (const t of e.changedTouches) { const q = PK.get(t.identifier); if (q && Math.hypot(t.clientX - q.x, t.clientY - q.y) >= 10) q.m = true; } }, { passive: true, capture: true });
    const pkEnd = e => { let moved = false; for (const t of e.changedTouches) { const q = PK.get(t.identifier); PK.delete(t.identifier); if (q && q.m) moved = true; } if (moved && e.type === 'touchend') e.stopPropagation(); };
    document.addEventListener('touchend', pkEnd, { capture: true }); document.addEventListener('touchcancel', pkEnd, { capture: true }); }

  // ---- the stick (left) and looking (right) on the open screen
  const ST = { id: null, ox: 0, oy: 0, x: 0, y: 0, m: 0, t0: 0, lastEnd: 0, lastTap: false, lock: false, idleAt: 0 };
  let lookId = null, lx = 0, ly = 0;
  const RAD = 56 * (DEV.phone ? 1 : 1.15);
  G.stick = null;
  function stickEnd() {
    if (ST.id != null) { const dur = performance.now() - ST.t0;   // [mob] (the reset below runs even with no thumb down)
      ST.lastTap = dur < 230 && ST.m < 0.3; ST.lastEnd = performance.now(); }   // [mob]
    ST.id = null; ST.m = 0; ST.x = ST.y = 0; ST.lx = ST.ly = 0; /* [details] */ ST.tm = 0; ST.runT = 0; ST.sprint = false; G.stick = null; if (G.input) G.input.steerX = 0; stickKeys(0, 0, 0);   // [fix100] [mob]
    stickEl.classList.add('idle'); knob.style.transform = '';
  }
  // [mob] start the stick with a touch (the open screen, or a thumb that lands on the "Use" prompt over the left side)
  function stickStart(t, adopt) {
    const now = performance.now();
    if (!adopt && ST.lastTap && now - ST.lastEnd < 320) { ST.lock = !ST.lock; A.toast && A.toast(ST.lock ? 'Running — double-tap the stick again to walk' : 'Walking', 'grey'); }
    ST.id = t.identifier; ST.ox = t.clientX; ST.oy = t.clientY; ST.t0 = now; ST.m = 0; ST.tm = 0; ST.runT = 0;
    stickEl.style.left = ST.ox + 'px'; stickEl.style.top = ST.oy + 'px'; stickEl.classList.add('show'); stickEl.classList.remove('idle'); knob.style.transform = '';
  }
  function stickKeys(x, y, m) {
    const driving = A.driving && A.driving();
    hold('KeyW', 'stick', driving && y > 0.4); hold('KeyS', 'stick', driving && y < -0.45);
    hold('KeyA', 'stick', driving && x < -0.3); hold('KeyD', 'stick', driving && x > 0.3);
    const sprint = ST.sprint = m > 0.2 && (ST.lock || m > (ST.sprint ? 0.85 : 0.93)) && y > -0.3;   // [push] hysteresis: no RUN flicker at the rim
    hold('ShiftLeft', 'stick', sprint);
    stickEl.classList.toggle('run', ST.lock);
  }
  function stickMove(cx, cy) {
    let dx = cx - ST.ox, dy = cy - ST.oy; const L = Math.hypot(dx, dy);
    // the origin follows a thumb that slides past the ring, so it never runs out of stick
    if (L > RAD * 1.35) { const k = (L - RAD * 1.35) / L; ST.ox += dx * k; ST.oy += dy * k; dx = cx - ST.ox; dy = cy - ST.oy; stickEl.style.left = ST.ox + 'px'; stickEl.style.top = ST.oy + 'px'; }
    // [push] a round dead zone with a little hysteresis (no flicker at its edge), then an ease-in curve (fine control near the middle)
    const L2 = Math.hypot(dx, dy), m = Math.min(1, L2 / RAD), dead = ST.tm > 0 ? 0.08 : 0.12;   // [push]
    const nx = L2 ? dx / L2 : 0, ny = L2 ? -dy / L2 : 0, lin = m < dead ? 0 : (m - dead) / (1 - dead), mm = 0.55 * lin + 0.45 * lin * lin;   // [push]
    ST.x = nx * mm; ST.y = ny * mm; ST.m = Math.min(1, L2 / RAD); ST.tm = mm;   // [push] tick() eases G.stick to it
    ST.lx = nx * lin; ST.ly = ny * lin;   /* [details] G.stick carries the plain (dead-zoned, uncurved) push: main.js puts its own walk-speed curve, smooth(0.12, 0.6, m), on it — feeding it the eased value curved it twice (a big dead zone, then a jump). The ease-in stays for the car's steering (steerX). */
    if (!mm) G.stick = null;   // [push] let go: stops at once
    G.input = G.input || {}; G.input.steerX = A.driving && A.driving() ? ST.x : 0;   // [fix100] analog steering for drive.js
    const kx = Math.min(L2, RAD) * nx, ky = -Math.min(L2, RAD) * ny; knob.style.transform = `translate(${kx}px, ${ky}px)`;
    stickKeys(nx * lin, ny * lin, ST.m);   // [push] (the car keys / RUN go by the plain push)
  }
  zone.addEventListener('touchstart', e => {
    e.preventDefault();
    if (G.state === 'phone') { press('KeyT'); return; }   // tap beside the phone: put it away
    if (G.state === 'bag') { press('Tab'); return; }      // ...or beside the backpack: zip it up
    for (const t of e.changedTouches) {
      const left = t.clientX < innerWidth * 0.42 && t.clientY > innerHeight * 0.22;
      if (left && ST.id == null) stickStart(t);   // [mob]
      else if (lookId == null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; LV.t = 0; LV.v = 0; }   // [push]
    }
  }, { passive: false });
  // [push] (only in plain play: never while the backpack swings round, a minigame is up or a menu is open)
  const canAdopt = () => { const AC = window.ZA_ACT; return G.state === 'play' && !G.packAnim && !G.bagOpening && !(AC && (AC.minigameOpen || AC.pick)) && (lastMode === 'foot' || lastMode === 'drive'); };
  zone.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === ST.id) stickMove(t.clientX, t.clientY);
      else if (t.identifier === lookId) { const dx = t.clientX - lx, dy = t.clientY - ly; lx = t.clientX; ly = t.clientY; lookBy(dx, dy); }
      else if (canAdopt()) {   // [push] a thumb that stayed down through the bag / phone / pause / a minigame picks up where it is
        if (t.clientX < innerWidth * 0.42 && ST.id == null) stickStart(t, true); else if (t.clientX >= innerWidth * 0.42 && lookId == null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; LV.t = 0; } }   // [push]
    }
  }, { passive: false });
  const zEnd = e => { e.preventDefault(); for (const t of e.changedTouches) { if (t.identifier === ST.id) stickEnd(); if (t.identifier === lookId) lookId = null; } };
  zone.addEventListener('touchend', zEnd, { passive: false }); zone.addEventListener('touchcancel', zEnd, { passive: false });
  { const pe = $('prompt'); pe.addEventListener('touchmove', e => { for (const t of e.changedTouches) if (t.identifier === ST.id) { e.preventDefault(); stickMove(t.clientX, t.clientY); } }, { passive: false });   // [mob] a stick thumb that landed on the prompt
    const pEnd = e => { for (const t of e.changedTouches) if (t.identifier === ST.id) { e.preventDefault(); stickEnd(); } }; pe.addEventListener('touchend', pEnd, { passive: false }); pe.addEventListener('touchcancel', pEnd, { passive: false }); }   // [mob]
  // [push] no stuck inputs: after every touch event, anything still held by a finger that is no longer on the glass (its touchend
  // went to an overlay, a hidden button, or got lost to a system gesture) lets go
  { let live = new Set();   // (the fingers on the glass as of the LATEST touch event: a sweep never acts on an older snapshot)
    const sweep = e => { live = new Set(); for (const t of e.touches || []) live.add(t.identifier);
      setTimeout(() => { try {
        for (const [tid, bid] of [...owner]) if (!live.has(tid)) { owner.delete(tid); bLook.delete(tid); if (![...owner.values()].includes(bid)) { const b = B[bid]; b.el.classList.remove('dn'); try { b.up && b.up(); } catch (err) { console.error(err); } } }
        if (ST.id != null && ST.id !== 'm' && !live.has(ST.id)) stickEnd();
        if (lookId != null && !live.has(lookId)) lookId = null;
        if (!live.size && mash.classList.contains('dn')) mash.classList.remove('dn');
      } catch (err) { console.error(err); } }, 0); };
    for (const k of ['touchstart', 'touchend', 'touchcancel']) document.addEventListener(k, sweep, { capture: true, passive: true }); }   // [push]
  // (mouse on the zone — a desktop browser with ?touch=1: drag on the right looks, on the left steers)
  zone.addEventListener('mousedown', e => {
    if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return;
    const left = e.clientX < innerWidth * 0.42; let px = e.clientX, py = e.clientY;
    if (left) { ST.id = 'm'; ST.ox = px; ST.oy = py; ST.t0 = performance.now(); stickEl.style.left = px + 'px'; stickEl.style.top = py + 'px'; stickEl.classList.add('show'); stickEl.classList.remove('idle'); }
    const mv = ev => { if (left) stickMove(ev.clientX, ev.clientY); else { A.look((ev.clientX - px) * lookK(), (ev.clientY - py) * lookK()); px = ev.clientX; py = ev.clientY; } };
    const up = () => { if (left) stickEnd(); removeEventListener('mousemove', mv); removeEventListener('mouseup', up); };
    addEventListener('mousemove', mv); addEventListener('mouseup', up);
  });

  // ---- no page scroll / pinch / double-tap zoom / long-press menus anywhere in the game
  document.addEventListener('gesturestart', e => e.preventDefault(), { passive: false });
  document.addEventListener('gesturechange', e => e.preventDefault(), { passive: false });
  document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
  document.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('selectstart', e => { if (!(e.target && e.target.closest && e.target.closest('input,textarea'))) e.preventDefault(); });
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 || !(e.target && e.target.closest && e.target.closest('.center-panel, #bagBody, #phoneScreen, .pchat, #slotList, #whoList, .bagwrap, #howto, #result, #note .paper, .pcall, .zst-screen, #who .setupGrid > div'))) e.preventDefault(); }, { passive: false });
  // [mob] double-tap zoom: the viewport (user-scalable=no) and touch-action already stop it; only a real double tap on the same
  // non-interactive spot is blocked here, so a quick second tap on Resume / the bag / the shop is never eaten
  { let lt = { t: 0, x: 0, y: 0, el: null }; document.addEventListener('touchend', e => { const t = e.changedTouches && e.changedTouches[0], el = e.target, now = performance.now(); if (!t) return;   // [mob]
    const ui = el && el.closest && el.closest('button,a,input,select,textarea,label,[role=button],[onclick],.screen,.center-panel,.mi,.dbtn,.slot,.m,#tc,#tut,#prompt,#slots,#phone,#bag,#pause,#shop,#who,#title,#result,#note,#tv,#intro');   // [mob]
    if (!ui && el === lt.el && now - lt.t < 320 && Math.hypot(t.clientX - lt.x, t.clientY - lt.y) < 24) e.preventDefault();   // [mob]
    lt = { t: now, x: t.clientX, y: t.clientY, el }; }, { passive: false }); }   // [mob]
  // [mob] every frame (step() doesn't run while paused): let go of everything the moment the game leaves 'play'
  // (bag, phone, pause, a minigame...), and run the queued bag / pause taps
  { let wS = G.state; const watch = () => { try { const s = G.state, n = performance.now();
      if (s !== wS) { if (wS === 'play') releaseAll(); wS = s; }
      { const AC = window.ZA_ACT, busy = s === 'play' && !!((G.packAnim && G.packAnim.dir > 0) || (AC && AC.minigameOpen)); if (busy && !watch.busy) releaseAll(); watch.busy = busy; }   // [push]
      const opening = !!(G.packAnim && G.packAnim.dir > 0);
      if (Q.bag != null && (s === 'bag' || !G.packAnim || n - Q.bag > 3000)) { Q.bag = null; G.bagOpening = false; B.bag.el.classList.remove('opening'); }
      if (!opening && s !== 'bag' && G.bagOpening && Q.bag == null) G.bagOpening = false;
      if (Q.pause != null) { if (n - Q.pause > 4000 || !['play', 'bag'].includes(s)) Q.pause = null;
        else if (s === 'bag') { const Z = window.ZA; if (Z && Z.closeBag) Z.closeBag(); else press('Tab'); }
        else if (!G.packAnim) { Q.pause = null; press('Escape'); } }
    } catch (err) { console.error(err); } requestAnimationFrame(watch); }; requestAnimationFrame(watch); }   // [mob]
  addEventListener('pagehide', releaseAll);   // [mob]
  addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
  addEventListener('orientationchange', () => { releaseAll(); setTimeout(() => dispatchEvent(new Event('resize')), 350); });

  // ---- words on the menus and screens
  const setText = (sel, html) => { const e = document.querySelector(sel); if (e) e.innerHTML = html; };
  setText('#title .hint', '<span style="white-space:nowrap">Left thumb: move</span><br><span style="white-space:nowrap">Right thumb: look</span><br><span style="white-space:nowrap">Buttons: attack, bag, jump, use</span><br><span style="white-space:nowrap">Top right: view, phone, pause</span>');
  setText('#intro .skip', 'TAP TO CONTINUE');
  setText('#tv .skip', 'TAP TO SKIP');
  setText('#note .close', 'TAP TO PUT IT DOWN');
  setText('#struggle .s', 'TAP <b>MASH</b> TO BREAK FREE');
  { const bc = $('bagClose'); if (bc) bc.innerHTML = 'Zip it up'; }
  setText('#pause .keys', 'Left side: move (push far to run, double-tap to keep running) · right side: drag to look<br>Attack · Aim (hold) · Use · Jump · Shove · Crouch · Reload · Heal · Throw · Light<br>Tap the weapon slots to switch · bag: right side, over attack · top right: view, phone, pause');
  { const l = $('vsens') && $('vsens').closest('label'); if (l && l.firstChild && l.firstChild.nodeType === 3) l.firstChild.textContent = 'Look speed '; }
  { const l = $('vinv') && $('vinv').closest('label'); if (l && l.firstChild && l.firstChild.nodeType === 3) l.firstChild.textContent = 'Invert look Y '; }
  { const h = document.querySelector('#howto .cols'); if (h && !$('tcHow')) { const d = document.createElement('div'); d.id = 'tcHow'; d.innerHTML = '<b>ON A TOUCH SCREEN</b><br>Left thumb anywhere on the left: <b>move</b> — push it all the way to <b>run</b>, double-tap to keep running.<br>Drag on the right: <b>look</b>. The dot in the middle is your aim.<br><b>Attack</b> (big button) · <b>Aim</b> hold (zoom without a gun) · <b>Use</b> (search, doors — or tap the label) · <b>Jump</b> · <b>Shove</b> · <b>Crouch</b> · <b>Reload</b> · <b>Heal</b> · <b>Throw</b> · <b>Light</b><br><b>Backpack</b>: right side, over the attack button. Top right: first/third person, <b>phone</b>, pause. Tap the weapon slots to switch weapons.<br>In a car: the stick steers, <b>GAS</b> / <b>BRAKE</b>, <b>EXIT</b>. Grabbed: hammer <b>MASH</b>.'; h.parentNode.insertBefore(d, h); } }

  // ---- what's on screen, every frame
  let uiT = 0, lastMode = '';
  const show = (id, on) => B[id].el.classList.toggle('off', !on);
  function tick(dt) {
    // the crosshair is the middle of the screen
    G.mouse.x = innerWidth / 2; G.mouse.y = innerHeight / 2; G.mouse.inside = true;
    const st = G.state, alive = A.alive();
    document.body.classList.toggle('tcBag', st === 'bag');
    { const bo = +($('big').style.opacity || 0) > 0.05; if (bo !== tick.big) { tick.big = bo; document.body.classList.toggle('tcBig', bo); } }
    const driving = A.driving && A.driving(), grabbed = !!G.grabbedBy, inv = G.inv || {};
    const mode = st === 'phone' ? 'phone' : st === 'dead' || (st === 'play' && !alive) ? 'dead' : st !== 'play' ? 'off' : grabbed ? 'grab' : driving ? 'drive' : 'foot';
    document.body.classList.toggle('tcOn', mode !== 'off');
    if (mode !== lastMode) { if (lastMode) releaseAll(); lastMode = mode; uiT = 0; document.body.classList.toggle('tcDrive', mode === 'drive'); }
    if (mode === 'off') { mash.classList.remove('show'); if ($('prompt').classList.contains('tap')) $('prompt').classList.remove('tap'); /* [wave3] no empty tappable prompt pill left over the backpack / shop / pause */ return; }
    // [mob] the stick pushed right out for a second counts as running (the tutorial's RUN step is ticked off on it)
    { const m = ST.id != null ? ST.m : G.stick ? G.stick.m : 0, Z = window.ZA, ps = Z && Z.P && Z.P.s, sp = ps ? ps.speed : 0;
      ST.runT = mode === 'foot' && (m >= 0.95 || (ST.lock && m > 0.2)) && sp > 1 ? (ST.runT || 0) + dt : 0;   // held right out (or the double-tap run lock) for 1 s
      ST.fastT = mode === 'foot' && G.stick && ps && sp > ps.vw * 1.15 ? (ST.fastT || 0) + dt : 0;   // ...or 3 s of moving fast however it's done
      if (ST.runT >= 1 || ST.fastT >= 3) { const TU = Z && Z.TUT, L = TU && (TU.list || null), S = TU && TU.on && L && L[TU.i];
        if (S && S.id === 'sprint' && !(TU.wait > 0)) { TU.done.add('sprint'); TU.sprint = Math.max(TU.sprint || 0, 0.71); TU.wait = 1.1; const te = $('tut'); te && te.classList.add('ok'); } } }
    // [push] the stick eases in (~150 ms to 95%) instead of snapping — no lurch when the thumb lands off-centre; letting go stops at once
    if (ST.id != null && ST.tm > 0) { const a = 1 - Math.exp(-Math.min(0.1, dt) / 0.05);   // (its own state: jungle.js wraps G.stick while you swim)
      ST.sx = (ST.sx || 0) + ((ST.lx ?? ST.x) - (ST.sx || 0)) * a; ST.sy = (ST.sy || 0) + ((ST.ly ?? ST.y) - (ST.sy || 0)) * a;   /* [details] the plain push, curved once (in main.js) */ G.stick = { x: ST.sx, y: ST.sy, m: Math.min(1, Math.hypot(ST.sx, ST.sy)) }; }   // [push]
    else ST.sx = ST.sy = 0;   // [push]
    uiT -= dt; if (uiT > 0) return; uiT = 0.1;
    mash.classList.toggle('show', grabbed);
    const foot = mode === 'foot';
    stickEl.style.visibility = foot || mode === 'drive' ? '' : 'hidden';
    for (const id of ['attack', 'aim', 'use', 'jump', 'shove', 'crouch']) show(id, foot);
    const gun = A.gun();
    show('reload', foot && !!gun);
    const band = (inv.bandage || 0) + (inv.medkit || 0);
    show('heal', foot && band > 0 && (G.bleed > 0 || A.hp() < 100));
    show('bottle', foot && (inv.bottle || 0) > 0); show('molotov', foot && (inv.molotov || 0) > 0); show('cracker', foot && (inv.firecracker || 0) > 0);   /* [content] */
    show('light', foot && (inv.flashlight || 0) > 0); show('lantern', foot && (inv.lantern || 0) > 0);
    for (const id of ['gas', 'brake', 'hbrake', 'exit', 'horn']) show(id, mode === 'drive');
    show('view', foot || mode === 'drive'); show('bag', foot); show('phone', (foot || mode === 'phone') && G.role !== 'inmate'); show('pause', mode !== 'phone');   // [fix100] no phone for an inmate
    { const cb = $('mpChatBtn'), mp = !!cb && cb.style.display !== 'none'; if (cb && cb.parentNode !== T) T.insertBefore(cb, T.firstChild); show('talk', mp && foot); show('radio', mp && foot); }   // [fix100] MP: CHAT in the top row, TALK / RADIO
    if (mode === 'grab' && !tick.grab) buzz([40, 30, 40]); tick.grab = mode === 'grab';   // [fix100] haptics on a grab
    { const hp = A.hp(); if (hp < (tick.hp ?? hp) - 3) buzz(30); if (hp < (tick.hp ?? hp) - 3 || hp > (tick.hp ?? 0)) tick.hp = hp; }   // [fix100] ...and on a hit
    for (const id of ['attack', 'aim', 'use', 'jump', 'shove', 'crouch', 'reload', 'heal', 'bottle', 'molotov', 'cracker', 'light', 'lantern', 'talk', 'radio']) if (mode === 'grab') show(id, false);
    // state on the buttons
    B.crouch.el.classList.toggle('on', !!G.crouch);
    B.light.el.classList.toggle('on', !!G.flashlight);
    B.lantern.el.classList.toggle('on', !!(A.lanternOn && A.lanternOn()));
    const badge = (b, n) => { b.badge.style.display = n > 0 ? '' : 'none'; b.badge.textContent = n; };
    badge(B.bottle, inv.bottle || 0); badge(B.molotov, inv.molotov || 0); badge(B.cracker, inv.firecracker || 0);   /* [content] */ badge(B.heal, band);
    // the attack button wears your weapon (and your ammo)
    const wi = A.weaponIcon(); if (B.attack.wi !== wi) { B.attack.wi = wi; B.attack.el.firstElementChild.outerHTML = icon(wi); }
    const am = A.ammo(); B.attack.emEl.textContent = am || '';
    B.aim.emEl.textContent = gun ? 'aim' : 'zoom';
    if (mode === 'drive') B.hbrake.emEl.textContent = A.bike && A.bike() ? 'jump' : 'drift';
    // what "Use" would do right now
    const c = G.ctx;
    B.use.el.classList.toggle('hot', !!c);
    $('prompt').classList.toggle('tap', !!c);
    // the stick ring rests where your thumb last was (or a sensible spot)
    if (ST.id == null) { if (!stickEl.classList.contains('show')) { stickEl.style.left = (Math.max(110, innerWidth * 0.14)) + 'px'; stickEl.style.top = (innerHeight - Math.max(100, innerHeight * 0.26)) + 'px'; stickEl.classList.add('show', 'idle'); } }
    if (ST.lock && ST.id == null && performance.now() - ST.lastEnd > 4000) { ST.lock = false; stickEl.classList.remove('run'); }
    // keep the objective box under the vitals
    const vh = $('vitals').getBoundingClientRect().height; if (vh && Math.abs((tick.vh || 0) - vh) > 2) { tick.vh = vh; document.body.style.setProperty('--vitH', Math.round(vh + 8) + 'px'); }
    // ...and the toasts (and the tips while driving) under the objective box
    { const ob = $('obj').getBoundingClientRect(), b = ob.height ? Math.round(ob.bottom) : 0; if (b && Math.abs((tick.ob || 0) - b) > 2) { tick.ob = b; document.body.style.setProperty('--objB', b + 'px'); } }
    fitRing(); fitTop();
    placePrompt();   // [mob] (supersedes the [fix100] "never under the tutorial card" nudge: placePrompt avoids the card too)
    if (grabbed) placeMash(); else if (tick.mashed !== false) { const sg = $('struggle'); if (sg) for (const k of ['top', 'left', 'bottom', 'transform']) sg.style.removeProperty(k); }   // [mob]
    tick.mashed = grabbed;   // [mob]
  }
  /* [content] the top-right row vs the clock: on an iPhone SE in multiplayer (CHAT + emotes + the dog's paw) the row ran over the
     clock. First the row's buttons shrink a step (48 → 40 px); if it still reaches the clock, the clock slides left into the gap
     beside the vitals */
  let topKey = '';
  function fitTop() {
    const ck = $('clock'); if (!ck) return;
    const kids = [...T.children].filter(e => e.offsetWidth && !e.classList.contains('off')).length, key = innerWidth + 'x' + innerHeight + ':' + kids;
    if (key === topKey) return; topKey = key;
    document.body.classList.remove('tcTTight'); ck.style.removeProperty('left');
    const clash = () => { const t = T.getBoundingClientRect(), c = ck.getBoundingClientRect(); return t.width && c.width && t.left < c.right + 6 ? [t, c] : null; };
    if (!clash()) return;
    document.body.classList.add('tcTTight');
    const k = clash(); if (!k) return;
    const v = $('vitals') && $('vitals').getBoundingClientRect(), vr = v && v.width ? v.right : 0, cw = k[1].width;
    const mid = Math.max(vr + 4 + cw / 2, Math.min(innerWidth / 2, k[0].left - 6 - cw / 2));
    const z = parseFloat(getComputedStyle(ck).zoom) || 1;   /* (phones zoom the HUD: left is in zoomed px) */
    ck.style.setProperty('left', Math.round(mid / z) + 'px', 'important');
  }
  // [mob] short phones (SE, mini, 13 in landscape) get a slightly smaller ring; set on every layout change (rotation)
  let curK = K;
  function applyK(k) {
    if (k === curK) return; curK = k;
    for (const b of Object.values(B)) { if (b.s) b.el.style.setProperty('--s', Math.round(b.s * k) + 'px');
      if (b.at) { const [r, a] = b.at, rad = a * Math.PI / 180; b.el.style.left = Math.round(Math.cos(rad) * r * k) + 'px'; b.el.style.top = Math.round(-Math.sin(rad) * r * k) + 'px'; } }
    const h = Math.round(98 * k / 2); R.style.right = `calc(env(safe-area-inset-right, 0px) + 18px + ${h}px)`; R.style.bottom = `calc(env(safe-area-inset-bottom, 0px) + 14px + ${h}px)`;
  }
  // [mob] offsets for the nudge search, nearest first (3 px steps out to 150 px)
  const OFFS = []; for (let x = -150; x <= 150; x += 3) for (let y = -150; y <= 150; y += 3) if (x * x + y * y <= 22500) OFFS.push([x, y]); OFFS.sort((p, q) => (p[0] * p[0] + p[1] * p[1]) - (q[0] * q[0] + q[1] * q[1]));
  // keep the ring's buttons clear of the weapon slots, the crosshair, the stick side and each other: each one takes the
  // nearest free spot to where it belongs [fix100] [mob]
  let ringKey = '';
  function fitRing() {
    const sr = $('slots').getBoundingClientRect(), vis = Object.keys(B).filter(id => B[id].at && !B[id].el.classList.contains('off'));
    const zvE = document.querySelector('#zvHud:not(.hidden) .mic'), zr = zvE && zvE.getBoundingClientRect();   /* [content] the multiplayer mic pill (voice.js) is in the way too */
    const key = innerWidth + 'x' + innerHeight + ':' + Math.round(sr.bottom) + ':' + Math.round(sr.left) + ':' + vis.join(',') + ':' + (zr && zr.width ? Math.round(zr.left) + ',' + Math.round(zr.top) : '');
    if (key === ringKey) return; ringKey = key;
    applyK(DEV.phone ? (innerHeight < 360 ? 0.84 : 1) : 1.18);   // [mob]
    const W = innerWidth, H = innerHeight, GAP = 6, placed = zr && zr.width ? [{ left: zr.left, right: zr.right, top: zr.top, bottom: zr.bottom }] : [], EXTRA = ['light', 'lantern', 'bottle', 'molotov', 'cracker', 'talk', 'radio', 'heal'];   /* [content] cracker */
    const cx = W / 2, cy = H / 2, CR = DEV.phone ? 50 : 64;   // the crosshair keeps a clear circle
    const LX = W * 0.42 + 4, TOP = sr.width && sr.bottom > 0 ? sr.bottom + 8 : 64;   // the stick side; under the slots (8 px gap) / the top row
    const hit = (r, q) => r.left < q.right + GAP && r.right > q.left - GAP && r.top < q.bottom + GAP && r.bottom > q.top - GAP;
    const hitC = r => Math.hypot(Math.max(r.left - cx, 0, cx - r.right), Math.max(r.top - cy, 0, cy - r.bottom)) < CR;
    const ok = r => r.left >= LX && r.right <= W - 4 && r.bottom <= H - 4 && r.top >= TOP && !hitC(r) && !placed.some(p => hit(r, p));
    const mv = (r, x, y) => ({ left: r.left + x, right: r.right + x, top: r.top + y, bottom: r.bottom + y });
    const mid = r => [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
    for (const id of vis.filter(i => !EXTRA.includes(i))) {
      const el = B[id].el; el.style.marginTop = ''; el.style.marginLeft = '';
      const r = el.getBoundingClientRect(); if (!r.width) continue;
      let best = null; for (const [x, y] of OFFS) { if (ok(mv(r, x, y))) { best = [x, y]; break; } }
      if (!best || id === 'attack' || id === 'gas') best = best && (id !== 'attack' && id !== 'gas') ? best : [0, 0];   // the big button stays in the corner
      if (best[0]) el.style.marginLeft = `calc(var(--s, 56px) / -2 + ${best[0]}px)`; if (best[1]) el.style.marginTop = `calc(var(--s, 56px) / -2 + ${best[1]}px)`;
      placed.push(mv(r, best[0], best[1]));
    }
    // the extras (heal, light, lantern, bottle, molotov, talk, radio): the free spot nearest the ring, favouring the right edge
    const rr = R.getBoundingClientRect(), pts = [];
    const TOPHUD = ['clock', 'compass', 'vitals', 'obj'].map(i => { const e = $(i), q = e && e.getBoundingClientRect(); return q && q.width && getComputedStyle(e).display !== 'none' ? q : null; }).filter(Boolean);   // [push]
    for (let x = W - 4; x > LX; x -= 8) for (let y = TOP; y < H - 4; y += 8) pts.push([x, y]);
    pts.sort((p, q) => (Math.hypot((p[0] - rr.left) * 0.7, p[1] - rr.top)) - (Math.hypot((q[0] - rr.left) * 0.7, q[1] - rr.top)));
    /* [content] with every extra showing on an iPhone SE there's no room for all of them: shrink the extras a step and try again; one that still won't fit hides rather than sit on the weapon slots */
    const exIds = vis.filter(i => EXTRA.includes(i)), base = placed.slice(), lpts = []; for (let x = Math.round(W * 0.31) + 40; x <= LX + 60; x += 6) for (let y = 62; y < H * 0.5; y += 6) lpts.push([x, y]);
    for (const sc of [1, 0.86, 0.74]) { placed.length = 0; placed.push(...base); let all = true;
    for (const id of exIds) {
      const el = B[id].el, sz = Math.round((B[id].s || 52) * curK * sc); el.style.marginTop = ''; el.style.marginLeft = ''; el.style.setProperty('--s', sz + 'px'); el.style.visibility = '';
      // no room (iPhone SE with everything): then beside the slots under the top row, then a smaller ring round the crosshair
      const okL = (r, l) => l === 0 ? ok(r) : r.left >= (l === 3 ? W * 0.31 : LX) && r.right <= W - 4 && r.bottom <= (l === 3 ? H * 0.5 : H - 4) && r.top >= 62   /* [content] l 3: the gap left of the slots, above the stick */ && !(sr.width && hit(r, { left: sr.left - 2, right: sr.right + 2, top: sr.top - 2, bottom: sr.bottom + 2 })) && !placed.some(p => hit(r, p))
        && Math.hypot(Math.max(r.left - cx, 0, cx - r.right), Math.max(r.top - cy, 0, cy - r.bottom)) >= (l === 1 ? CR : 30)   // [mob]
        && !TOPHUD.some(q => hit(r, q));   // [push] never over the clock / compass / vitals / objective
      let done = false;
      for (let l = 0; l < (sc < 0.8 ? 4 : 3) && !done; l++) for (const [px, py] of l === 3 ? lpts : l ? pts.concat(pts.map(([x, y]) => [x, y - (TOP - 62)])) : pts) {
        const r = { left: px - sz, right: px, top: py, bottom: py + sz };
        if (!okL(r, l)) continue;
        const [mx, my] = mid(r); el.style.left = Math.round(mx - rr.left) + 'px'; el.style.top = Math.round(my - rr.top) + 'px'; placed.push(r); done = true; break;
      }
      if (!done) { all = false; if (sc < 0.8) el.style.visibility = 'hidden'; }
    }
    if (all) break; }
  }
  // [mob] phones: the "Use" prompt goes where it covers nothing you need — centred just above the crosshair, else beside it,
  // above the stick, or under the crosshair — never over the stick; max 40vw, its sub-line one line. It may cover the
  // objective on a short screen (the objective hides while it shows).
  function placePrompt() {
    if (!DEV.phone) return;
    const pe = $('prompt'), on = pe.childElementCount > 0 && getComputedStyle(pe).display !== 'none';
    if (!on) { document.body.classList.remove('tcPromptObj'); return; }
    const W = innerWidth, H = innerHeight, z = parseFloat(getComputedStyle(pe).zoom) || 1;
    for (const [k, v] of Object.entries({ 'max-width': (W * 0.4) / z + 'px', right: 'auto', bottom: 'auto', transform: 'none' })) pe.style.setProperty(k, v, 'important');
    pe.style.setProperty('left', '0px', 'important'); pe.style.setProperty('top', '0px', 'important');   // (measure it unsqueezed)
    const pr = pe.getBoundingClientRect(), w = pr.width, h = pr.height; if (!w) return;
    const vis = e => { if (!e) return null; const r = e.getBoundingClientRect(); if (!r.width) return null; const cs = getComputedStyle(e); return cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0 ? null : r; };
    const sr = vis($('slots')), st = vis(stickEl), tu = vis($('tut')), short = H < 500, ob = (() => { const e = $('obj'), r = e && e.getBoundingClientRect(); return r && r.width && getComputedStyle(e).display !== 'none' ? r : null; })();   // (measured even while hidden for the prompt)
    const obst = [[sr, 4], [st, 20], [tu, 4], [vis($('vitals')), 3], [vis(T), 3], [vis($('zCount')), 1], [short ? null : ob, 2], [$('caption') && $('caption').classList.contains('show') ? vis($('caption')) : null, 3]];   /* [wave3] + the story caption (the prompt sat on its last line on an iPhone 13) */
    for (const b of Object.values(B)) if (!b.el.classList.contains('off') && b.el.parentNode !== T) obst.push([vis(b.el), 3]);
    const cx = W / 2, cy = H / 2;
    const cands = [[cx - w / 2, cy - 22 - h], [Math.min(cx - w / 2, (sr ? sr.left : W) - 8 - w), cy - 22 - h], [cx - w / 2, cy + 22]];
    if (st) cands.push([st.left + st.width / 2 - w / 2, st.top - 8 - h]);
    if (tu) cands.push([tu.right + 8, cy - 22 - h], [tu.right + 8, cy + 22]);   // (beside the tutorial card)
    let best = null, bp = 1e18;
    for (let [x, y] of cands) {
      x = Math.max(8, Math.min(W - 8 - w, x)); y = Math.max(8, Math.min(H - 8 - h, y));
      let pen = 0; for (const [q, k] of obst) { if (!q) continue; const ox = Math.min(x + w, q.right + 4) - Math.max(x, q.left - 4), oy = Math.min(y + h, q.bottom + 4) - Math.max(y, q.top - 4); if (ox > 0 && oy > 0) pen += ox * oy * k; }
      if (Math.hypot(Math.max(x - cx, 0, cx - x - w), Math.max(y - cy, 0, cy - y - h)) < 16) pen += 4000;   // not on the dot
      if (pen < bp) { bp = pen; best = [x, y]; } if (!pen) break;
    }
    pe.style.setProperty('left', best[0] / z + 'px', 'important'); pe.style.setProperty('top', best[1] / z + 'px', 'important');
    document.body.classList.toggle('tcPromptObj', !!(short && ob && best[0] < ob.right && best[0] + w > ob.left && best[1] < ob.bottom && best[1] + h > ob.top));
  }
  // [mob] grabbed: MASH low in the middle, clear of the crosshair, with GRABBED! and the hint just above it
  function placeMash() {
    const sg = $('struggle'); if (!sg || !mash.classList.contains('show')) return;
    const mr = mash.getBoundingClientRect(), z = parseFloat(getComputedStyle(sg).zoom) || 1; sg.style.setProperty('top', '0px', 'important'); sg.style.setProperty('bottom', 'auto', 'important');
    const gr = sg.getBoundingClientRect(); if (!gr.height || !mr.height) return;
    const cx = innerWidth / 2, cy = innerHeight / 2, top = Math.max(4, mr.top - 10 - gr.height);
    if (top + gr.height < cy - 26 || top > cy + 26) { sg.style.removeProperty('left'); sg.style.removeProperty('transform'); sg.style.setProperty('top', top / z + 'px', 'important'); return; }
    // (no room above it without covering the crosshair: GRABBED! goes beside it, where the hidden buttons were)
    sg.style.setProperty('left', Math.min(innerWidth - 8 - gr.width, mr.right + 14) / z + 'px', 'important'); sg.style.setProperty('transform', 'none', 'important');
    sg.style.setProperty('top', Math.max(4, (mr.top + mr.bottom) / 2 - gr.height / 2) / z + 'px', 'important');
  }
  // test hooks
  window.ZA_TOUCH = { B, fitRing: () => { ringKey = ''; fitRing(); }, stick: (x, y) => { G.stick = x || y ? { x, y, m: Math.min(1, Math.hypot(x, y)) } : null; stickKeys(x, y, Math.hypot(x, y)); }, look: (dx, dy) => A.look(dx, dy), tap: id => { const b = B[id]; if (b.down) { b.down(); setTimeout(() => b.up && b.up(), 80); } else b.tap(); }, hold: (id, on) => { const b = B[id]; on ? b.down() : b.up(); }, held, releaseAll };
  return { tick, releaseAll };
}

;(() => { const st = document.createElement('style'); st.textContent = 'body.touch.phone #obj .ch, body.touch.phone .st, body.touch.phone #clock .d { font-size: 13px !important; } body.touch.phone #tut .th, body.touch.phone #tut button { font-size: 13px !important; } body.touch.phone #tut button { min-height: 40px; }'; document.head.appendChild(st); })();

;(() => {   // phones: the tutorial box sits between the objective and the buttons, never over a button
  const st = document.createElement('style');
  st.textContent = 'body.touch.phone #tut .tb, body.touch.phone #tut p { font-size: 12.5px !important; line-height: 1.3 !important; }';
  document.head.appendChild(st);
})();
;(() => {   // phones: fit the tutorial box into the free gap between the objective (left), the clock (top) and the buttons (right)
  const fit = () => {
    const tut = document.getElementById('tut'); if (!tut || !document.body.classList.contains('phone') || !document.body.classList.contains('touch')) return;
    if (document.body.classList.contains('tcBag')) { document.body.classList.remove('tutCover'); return; }   // [fix100] hidden by CSS while the backpack is open
    if (!tut.getBoundingClientRect().width || getComputedStyle(tut).display === 'none' || +getComputedStyle(tut).opacity === 0) { document.body.classList.remove('tutCover'); return; }
    const R = id => { const e = document.getElementById(id); const r = e && e.getBoundingClientRect(); return r && r.width && getComputedStyle(e).display !== 'none' ? r : null; };
    document.body.classList.remove('tutCover');
    const obj = R('obj'), vit = R('vitals');
    let left = 8; for (const r of [obj, vit]) if (r) left = Math.max(left, r.right + 8);
    let right = innerWidth - 8; let top = 44;
    for (const b of document.querySelectorAll('#tc .tb, #slots .slot')) { if (getComputedStyle(b).display === 'none') continue; const r = b.getBoundingClientRect(); if (!r.width) continue; if (r.top < innerHeight * 0.62) right = Math.min(right, r.left - 8); }
    if (right - left < 240) {   // small phone: no room beside the objective — the tutorial takes the objective's place while it's up
      document.body.classList.add('tutCover'); left = 8; if (vit) top = Math.max(top, vit.bottom + 6);
    } else { const clk = R('clock'); if (clk && clk.right > left && clk.left < right) top = Math.max(top, clk.bottom + 4); }
    const w = Math.min(300, right - left);   // [fix100] about 300 wide, clear of the zombie counter
    { const zc = R('zCount'); if (zc && zc.right > left && zc.left < left + w) top = Math.max(top, zc.bottom + 6); }
    let maxH = innerHeight - top - 12;
    for (const b of document.querySelectorAll('#tc .tb')) { if (getComputedStyle(b).display === 'none') continue; const r = b.getBoundingClientRect(); if (r.width && r.left < left + w && r.right > left) maxH = Math.min(maxH, r.top - top - 8); }
    // [mob] the idle stick ring no longer caps the height (the box lets touches through; capping it hid the text and
    // 'skip this step'); the box is compact instead (no key chips, two-line text) and keeps clear of the activity buffs if it can
    { const bf = R('actBuffs'); if (bf && bf.left < left + w && bf.right > left && bf.top > top && bf.top - top - 8 >= 128) maxH = Math.min(maxH, bf.top - top - 8); }   // [mob]
    maxH = Math.max(128, Math.min(maxH, 176));   // [mob]
    for (const [k, v] of Object.entries({ left: left + 'px', width: w + 'px', top: top + 'px', 'max-height': maxH + 'px', right: 'auto', transform: 'none', bottom: 'auto', zoom: '1' })) tut.style.setProperty(k, v, 'important');
  };
  setInterval(fit, 400); addEventListener('resize', fit);
  const st = document.createElement('style'); st.textContent = 'body.touch.phone #tut { overflow: auto !important; } body.tutCover #obj { visibility: hidden !important; } body.touch.phone #tut { pointer-events: none !important; } body.touch.phone #tut button, body.touch.phone #tut a { pointer-events: auto !important; } body.touch.phone #tut .th { font-size: 11px !important; letter-spacing: .14em !important; } body.touch.phone #tutTitle { font-size: 21px !important; line-height: 1.1 !important; } body.touch.phone #tutText { font-size: 12.5px !important; line-height: 1.3 !important; }'
    + ' body.touch.phone #tutKeys { display: none !important; } body.touch.phone #tut .tb { padding: 4px 12px 2px !important; gap: 0 !important; }'   // [mob] compact: no key chips,
    + ' body.touch.phone #tutText { display: -webkit-box !important; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden !important; margin: 2px 0 0 !important; font-size: 12px !important; }'   // [mob] two lines of text,
    + ' body.touch.phone #tut .th { padding-top: 6px !important; } body.touch.phone #tut .tf { padding-top: 0 !important; padding-bottom: 0 !important; } body.touch.phone #tutTitle { font-size: 18px !important; }'   // [mob] and the title / next always show
    + ' body.touch.phone #tut button { min-height: 34px !important; padding: 6px 6px !important; }'   // [mob]
    + ' body.touch.phone #tut .tf .dots { flex: 1 1 auto; min-width: 0; overflow: hidden; } body.touch.phone #tutNext { flex: none; white-space: nowrap; margin-left: 6px; }';   // [mob] 'skip this step' stays inside the box
  document.head.appendChild(st);
})();
;(() => {   // [details] captions and toasts on any touch screen (SE, 13, iPad): each takes the nearest free spot, never over the
  // weapon slots, a button (LAMP, FIRE, ...), the vitals or the tutorial card; the clock / objective / stick ring only as a last resort
  if (typeof document === 'undefined') return;
  const $ = id => document.getElementById(id), B = document.body;
  const on = () => B.classList.contains('touch') && B.classList.contains('tcOn');
  const shown = e => { if (!e) return null; const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return null; const cs = getComputedStyle(e); return cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05 ? null : r; };
  const box = r => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
  const HARD = '#tc .tb, #slots, #vitals, #tut.show, #zCount, #bossBar, #mpChatBtn, #actBuffs, #tcMash.show, #big, #zcStamp.on';   // [design] (+ the chapter card and the place stamp: captions and messages keep out of their lane)
  const SOFT = [['clock', 2.5, 'tcCovClk'], ['compass', 1.5, 'tcCovCmp'], ['obj', 1.5, 'tcCovObj'], ['tcStick', 12, ''], ['prompt', 20, '']];   // id, cost per sqrt(px²) covered, class that hides it
  function obstacles(extra) {
    const hard = []; for (const e of document.querySelectorAll(HARD)) { const r = shown(e); if (r) hard.push(box(r)); }
    if (extra) hard.push(extra);
    { const cx = innerWidth / 2, cy = innerHeight / 2, k = innerHeight < 500 ? 26 : 40; hard.push({ l: cx - k, t: cy - k, r: cx + k, b: cy + k }); }   // the crosshair stays clear
    const soft = []; for (const [id, w, cls] of SOFT) { const e = $(id); if (!e) continue; const r = e.getBoundingClientRect(); if (r.width > 2 && getComputedStyle(e).display !== 'none' && (cls || shown(e))) soft.push([box(r), w, cls]); }
    return { hard, soft };
  }
  const ovA = (a, q, g) => Math.max(0, Math.min(a.r, q.r + g) - Math.max(a.l, q.l - g)) * Math.max(0, Math.min(a.b, q.b + g) - Math.max(a.t, q.t - g));
  // sizes: [[w, h], ...] on-screen px; anchor: where it would like to be (left, top); returns { l, t, w, h, cov: [classes] }
  function search(sizes, ax, ay, O) {
    const vr = $('vitals') && $('vitals').getBoundingClientRect(), sl = Math.max(6, vr && vr.width ? vr.left - 2 : 6),   /* (the vitals sit inside the safe area) */ W = innerWidth, H = innerHeight, G = 5;
    let best = null;
    sizes.forEach(([w, h], si) => {
      if (w > W - 12 || h > H - 8) return;
      for (let y = 4; y + h <= H - 4; y += 6) for (let x = sl; x + w <= W - 6; x += 6) {
        const a = { l: x, t: y, r: x + w, b: y + h };
        let c = (Math.abs(x + w / 2 - ax) + Math.abs(y - ay)) * 0.5 + si * 25; if (best && c >= best.c) continue;
        let bad = false; for (const q of O.hard) if (ovA(a, q, G) > 0) { bad = true; break; } if (bad) continue;
        for (const [q, k] of O.soft) { const o = ovA(a, q, 3); if (o) c += k * Math.sqrt(o); } if (best && c >= best.c) continue;
        best = { l: x, t: y, w, h, c };
      }
    });
    if (best) best.cov = O.soft.filter(([q, , cls]) => cls && ovA({ l: best.l, t: best.t, r: best.l + best.w, b: best.t + best.h }, q, 0) > 0).map(s => s[2]);
    return best;
  }
  const setI = (el, o) => { for (const [k, v] of Object.entries(o)) el.style.setProperty(k, v, 'important'); };
  const clrI = (el, ks) => { for (const k of ks) el.style.removeProperty(k); };
  const cov = { cap: [], toast: [] };
  const applyCov = () => { const all = new Set([...cov.cap, ...cov.toast]); for (const [, , cls] of SOFT) if (cls) B.classList.toggle(cls, all.has(cls)); };
  const keyOf = () => { let k = innerWidth + 'x' + innerHeight; for (const e of document.querySelectorAll('#tc .tb, #slots, #vitals, #tut.show, #big, #zcStamp.on')) { const r = shown(e); if (r) k += ';' + (r.left | 0) + ',' + (r.top | 0) + ',' + (r.height | 0); } return k; };   // [design] (+ title card / stamp)   // (not the counter / boss bar: lanes() stacks those under the caption)
  const okOf = (r, O) => !O.hard.some(q => ovA(box(r), q, 3) > 0) && !O.soft.some(([q, , cls]) => cls && ovA(box(r), q, 0) > 0);
  let capKey = '', capRect = null, capMine = null, toastKey = '';
  const CK = ['top', 'bottom', 'left', 'right', 'width', 'max-width', 'min-width', 'transform'];
  // back to where the stylesheet / access.js lanes() put it (lanes() caches what it wrote in el._mob<prop>)
  const capRestore = c => { for (const k of CK) { const v = c['_mob' + k]; if (v != null) c.style.setProperty(k, v, 'important'); else c.style.removeProperty(k); } capMine = null; };
  const capApply = (c, m) => setI(c, { left: m.l + 'px', top: m.t + 'px', width: m.w + 'px', 'max-width': m.w + 'px', 'min-width': '0px', transform: 'none', bottom: 'auto', right: 'auto' });
  function placeCaption(force) {
    const c = $('caption'); if (!c) return;
    const live = on() && c.classList.contains('show') && c.textContent.trim();
    if (!live) { if (capKey) { capKey = ''; capRect = null; cov.cap = []; applyCov(); } return; }   /* (it fades out where it is) */
    const O = obstacles(null), key = keyOf() + '|' + c.textContent;
    if (key === capKey && !force) {   // nothing changed — unless lanes() wrote over our spot: put it back
      if (capMine && capRect) { const r = c.getBoundingClientRect(); if (Math.abs(r.left - capRect.l) > 2 || Math.abs(r.top - capRect.t) > 2) capApply(c, capMine); }
      return; }
    capKey = key; capRestore(c);
    const zm = parseFloat(getComputedStyle(c).zoom) || 1, d = c.getBoundingClientRect();   // the default spot: kept when it's free
    if (okOf(d, O)) { capRect = box(d); cov.cap = []; applyCov(); return; }
    const W = innerWidth, sizes = [];
    for (const w of [Math.min(560, W * 0.6), W * 0.46, 340, 290, 250, 220, 190, 160]) { const ww = Math.round(Math.min(w, W - 16)); if (ww < 140 || sizes.some(s => s[0] === ww)) continue;
      setI(c, { width: (ww / zm) + 'px', 'max-width': (ww / zm) + 'px', 'min-width': '0px', left: '0px', transform: 'none' }); const r = c.getBoundingClientRect(); sizes.push([Math.ceil(r.width), Math.ceil(r.height)]); }
    const p = search(sizes, W / 2, d.top, O);
    if (!p) { capRestore(c); capRect = box(c.getBoundingClientRect()); cov.cap = []; applyCov(); return; }
    capMine = { l: +(p.l / zm).toFixed(1), t: +(p.t / zm).toFixed(1), w: +(p.w / zm).toFixed(1) }; capApply(c, capMine);
    capRect = { l: p.l, t: p.t, r: p.l + p.w, b: p.t + p.h }; cov.cap = p.cov; applyCov();
  }
  function placeToasts(fresh) {
    const tb = $('toasts'); if (!tb) return;
    const kids = [...tb.children].filter(k => !k.classList.contains('out') && getComputedStyle(k).display !== 'none');
    if (!on() || !kids.length) { if (toastKey) { toastKey = ''; cov.toast = []; applyCov(); } return; }
    const O = obstacles(capRect), key = keyOf() + '|' + kids.length + '|' + kids[kids.length - 1].textContent + '|' + (capRect ? (capRect.l | 0) + ',' + (capRect.t | 0) : '');
    if (key === toastKey && !fresh) return; toastKey = key;
    const zm = parseFloat(getComputedStyle(tb).zoom) || 1, d = tb.getBoundingClientRect();
    if (d.height && okOf(d, O)) { cov.toast = []; applyCov(); return; }   // main.js / the stylesheet put it somewhere free: leave it
    const mw0 = kids.map(k => k.style.getPropertyValue('max-width')), sizes = [], W = innerWidth;
    for (const w of [W * 0.36, 220, 180, 150, 125]) { const ww = Math.round(Math.min(w, W - 16)); if (sizes.some(s => s[0] >= ww - 4 && s[2] === ww)) continue;
      for (const k of kids) k.style.setProperty('max-width', (ww / zm).toFixed(1) + 'px', 'important');
      const r = tb.getBoundingClientRect(); sizes.push([Math.ceil(r.width), Math.ceil(r.height), ww]); }
    const p = search(sizes.map(s => [s[0], s[1]]), d.left + d.width / 2, d.top, O);
    if (!p) { kids.forEach((k, i) => mw0[i] ? k.style.setProperty('max-width', mw0[i], 'important') : k.style.removeProperty('max-width')); return; }
    const ww = sizes.find(s => s[0] === p.w && s[1] === p.h)[2]; for (const k of kids) k.style.setProperty('max-width', (ww / zm).toFixed(1) + 'px', 'important');
    setI(tb, { left: (p.l / zm).toFixed(1) + 'px', top: (p.t / zm).toFixed(1) + 'px', right: 'auto', bottom: 'auto' });
    cov.toast = p.cov; applyCov();
  }
  window.ZA_CAPDBG = () => ({ capMine, capRect, capKey: capKey.slice(0, 40), cov });   // test hook
  const run = (fc, ft) => { try { placeCaption(fc); placeToasts(ft); } catch (e) { /* layout only: never break the game */ } };
  const start = () => {
    const c = $('caption'), tb = $('toasts'); if (!c || !tb) return setTimeout(start, 500);
    new MutationObserver(() => run(false, false)).observe(c, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    new MutationObserver(() => run(false, true)).observe(tb, { childList: true });
    setInterval(() => run(false, false), 200); addEventListener('resize', () => setTimeout(() => run(true, true), 120));
  };
  start();
  const st = document.createElement('style');
  st.textContent = 'body.tcCovClk #clock, body.tcCovCmp #compass, body.tcCovObj #obj { opacity: 0 !important; transition: opacity .2s; }';   /* [details] what a caption / toast had to cover steps back while it's up */
  document.head.appendChild(st);
})();
