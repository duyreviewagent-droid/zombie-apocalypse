// revive.js — [revive] going DOWN instead of dying (single player and online), and getting back up.
//  - You're down: a small alert, no game-over countdown. Online, a friend holds E (USE) next to you for 5 s (mp.js).
//  - Nobody came: after 100 s down, if a living townsperson is within ~30 m, 70% one walks over, kneels and gets you up;
//    if that failed (or nobody was near), at 150 s a townsperson near you always comes.
//  - Game over only when everyone is down and nobody can come (no townsperson near at 150 s): the alert says so.
//    Single player: a "Give up" button goes back to your last checkpoint (the result screen's Retry, or Try again).
//  - Every revive lowers your max health: 1st 80, 2nd 60, 3rd 40, then 20 (stays 20) — and you come back at FULL health
//    for that cap. An ambulance that patches you up raises the max by +30% and heals you to full.
//  - The cap lives on C.hpCapBase (state.js C) so armour (another module) can add C.hpArmor on top:
//    max HP = min(300, C.hpCapBase + C.hpArmor).
// Not down when: you TURNED (the infection), or you're on the helicopter / escaping.
import { C } from './state.js';
import { firstOf } from './people.js';

export const CAPS = [100, 80, 60, 40, 20];
const NPC_R = 30, T1 = 100, T2 = 150, KNEEL = 3, WALK = 1.7, MAXHP = 300;
let X = null;   // { G, getP, people(), toast, respawn(x, z), endRun, friendsUp(), allDown(), mp(), client(), name(u) }
const R = { down: false, t: 0, r1: false, r2: false, npc: null, revives: 0, runId: -1, el: null, over: false };

export function init(ctx) { X = ctx; if (C.hpCapBase == null) C.hpCapBase = 100; }
export const isDown = () => R.down;
export const revives = () => R.revives;
export const reviveCap = () => C.hpCapBase ?? 100;
export const capFor = n => CAPS[Math.min(Math.max(0, n), CAPS.length - 1)];
export function maxHp() { return Math.min(MAXHP, (C.hpCapBase ?? 100) + (C.hpArmor || 0)); }
function applyMax(full) { const P = X.getP(); if (!P) return; P.maxHp = maxHp(); if (full) P.hp = P.maxHp; else P.hp = Math.min(P.hp, P.maxHp); }
// main.js: an ambulance's paramedic patched you up — +30% max health (then main heals you to full)
export function ambulanceHeal() { const P = X.getP(); C.hpCapBase = Math.round((C.hpCapBase ?? 100) + 0.3 * (P ? P.maxHp : 100)); applyMax(true); X.toast(`Max health up to ${Math.round(maxHp())}`, 'good'); }

// you just died: go down instead? (true = down; main.js then doesn't end the run)
export function goDown(G) {
  if (G.deathCause === 'turned' && !X.mp()) return false;   // single player: the infection is the end
  if (G.boarded || G.heliCine || G.state === 'escaping') return false;
  R.down = true; R.t = 0; R.r1 = R.r2 = false; R.npc = null; R.over = false;
  ui(true); return true;
}
// you're back up (a friend, a townsperson, a timer): the new cap, full health
export function revived(who) {
  if (!R.down) return;
  R.down = false; R.revives++; C.hpCapBase = capFor(R.revives);
  if (R.npc && R.npc.u) release(R.npc.u);
  R.npc = null; ui(false);
  const P = X.getP(); if (X.G.state === 'dead' && P && X.respawn) X.respawn(P.s.pos.x, P.s.pos.z);   // (on your feet where you lay)
  applyMax(true);
  X.toast(`${who ? who + ' got you back up' : 'Back on your feet'} — max health ${Math.round(maxHp())}`, 'good');
}
export function cancel() { if (R.npc && R.npc.u) release(R.npc.u); R.down = false; R.npc = null; ui(false); }

// every frame
export function update(dt) {
  const G = X.G, P = X.getP();
  if (G.runId !== R.runId) {   // a new run (or a continue): full health again
    R.runId = G.runId; const was = P ? P.maxHp : 100; R.revives = 0; C.hpCapBase = 100;
    if (P) { const full = P.hp >= was - 0.01; P.maxHp = maxHp(); if (full) P.hp = P.maxHp; else P.hp = Math.min(P.hp, P.maxHp); }
    if (R.down) cancel();
  }
  if (!R.down) return;
  if (G.state !== 'dead' || (P && P.alive)) { cancel(); return; }
  R.t += dt;
  if (R.npc) { npcStep(dt); }
  else {
    if (!R.r1 && R.t >= T1) { R.r1 = true; const u = nearHuman(); if (u && Math.random() < 0.7) npcGo(u); }
    if (!R.r2 && !R.npc && R.t >= T2) {
      R.r2 = true; const u = nearHuman();
      if (u) npcGo(u);
      else if (!X.friendsUp()) { R.over = true; text('NOBODY CAME', 'Everyone is down and nobody is near enough to help.'); setTimeout(() => { if (R.down && X.G.state === 'dead') { cancel(); X.endRun('died'); } }, 3500); }
    }
  }
  uiTick();
}

// ---------------------------------------------------------------- a townsperson comes to help
function nearHuman() {
  const P = X.getP(); if (!P) return null;
  let best = null, bd = NPC_R;
  for (const u of X.people()) {
    if (!u || !u.alive || u.gone || !u.active || u.zu || u.hostile || u.st === 'ko' || u.st === 'down' || u.st === 'flee' || !u.s) continue;
    const d = Math.hypot(u.s.pos.x - P.s.pos.x, u.s.pos.z - P.s.pos.z); if (d < bd) { bd = d; best = u; }
  }
  return best;
}
function npcGo(u) {
  const P = X.getP();
  R.npc = { u, t: 0, kneel: 0, name: (() => { try { return firstOf(u) || X.name(u); } catch { return X.name(u); } })(), st0: u.st, eta: Math.hypot(u.s.pos.x - P.s.pos.x, u.s.pos.z - P.s.pos.z) / WALK };
  if (u.say) try { u.say(['Hey! Hang on — I\'m coming!', 'Oh no — stay with me!', 'I see you! Hold on!'][Math.floor(Math.random() * 3)], 2.5); } catch { }
  X.toast(`Someone's coming! ${R.npc.name} saw you`, 'good');
}
function npcStep(dt) {
  const N = R.npc, u = N.u, P = X.getP(); N.t += dt;
  if (!u.alive || u.gone) { R.npc = null; return; }   // (they didn't make it: the next roll may still come)
  if (X.client()) { if (N.t > N.eta + KNEEL) revived(N.name); return; }   // online the host moves the townspeople: we just wait for them
  const s = u.s, dx = P.s.pos.x - s.pos.x, dz = P.s.pos.z - s.pos.z, d = Math.hypot(dx, dz);
  u.st = 'helping'; u.path = null; u.t = 1;   // (people.js: no plans of their own while they help)
  if (d > 1.1 && !N.kneel) { const k = Math.min(d - 1.0, WALK * dt) / d; s.pos.x += dx * k; s.pos.z += dz * k; s.yaw = Math.atan2(dx, dz); s.pivot.rotation.y = s.yaw; if (N.t > N.eta + 8) { s.pos.x = P.s.pos.x - dx / d * 1.0; s.pos.z = P.s.pos.z - dz / d * 1.0; } return; }
  if (!N.kneel) { N.kneel = 0.001; s.yaw = Math.atan2(dx, dz); if (s.play && s.acts && s.acts.Fixing_Kneeling) s.play('Fixing_Kneeling', { loop: true, fade: 0.3 }); }
  N.kneel += dt;
  if (N.kneel >= KNEEL) revived(N.name);
}
function release(u) { if (u.s && u.s.act === 'Fixing_Kneeling') u.s.stopAct(0.3); if (u.st === 'helping') { u.st = 'idle'; u.t = 1; } }

// ---------------------------------------------------------------- the alert (small, top middle) + Give up
function ui(on) {
  if (!on) { if (R.el) R.el.style.display = 'none'; return; }
  if (!R.el) {
    const st = document.createElement('style'); st.textContent = `
    #rvDown { position: fixed; left: 50%; top: max(70px, calc(env(safe-area-inset-top) + 60px)); transform: translateX(-50%); z-index: 40; min-width: 260px; max-width: min(460px, 92vw); box-sizing: border-box; background: var(--grain, none), linear-gradient(180deg, rgba(40,12,9,.92), rgba(14,8,7,.9)); border: 1px solid rgba(198,42,30,.5); border-top: 3px solid #c62a1e; border-radius: 3px; padding: 9px 16px 10px; font-family: 'Oswald', sans-serif; color: #ece6d8; text-align: center; pointer-events: auto; box-shadow: 0 10px 34px rgba(0,0,0,.55), 0 0 30px rgba(198,42,30,.18); animation: rvIn .35s cubic-bezier(.2,.8,.2,1); }
    @keyframes rvIn { from { opacity: 0; transform: translate(-50%, -8px); } }
    #rvDown b { display: flex; align-items: center; justify-content: center; gap: 9px; font: 400 26px/1.05 'Bebas Neue', sans-serif; letter-spacing: .14em; color: #ff8a6a; text-shadow: 0 0 14px rgba(255,90,60,.35); }
    #rvDown b::before { content: ''; width: 10px; height: 10px; border-radius: 50%; background: #ff5a40; box-shadow: 0 0 0 4px rgba(255,90,64,.22); animation: rvBeat 1s ease-in-out infinite; flex: none; }
    @keyframes rvBeat { 0%, 100% { transform: scale(1); } 15% { transform: scale(1.35); } 30% { transform: scale(1); } 45% { transform: scale(1.2); } }
    #rvDown span { display: block; font: 13px/1.4 'Oswald', sans-serif; letter-spacing: .03em; color: #e0d8c8; margin-top: 3px; }
    #rvDown small { display: inline-block; font: 500 11px 'Oswald', sans-serif; letter-spacing: .2em; color: #d8b0a6; margin-top: 6px; padding: 2px 8px 1px; background: rgba(0,0,0,.35); border-radius: 2px; text-transform: uppercase; font-variant-numeric: tabular-nums; }
    #rvDown button { display: block; margin: 8px auto 0; min-height: 36px; background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.22); color: #ece6d8; font: 500 12px 'Oswald', sans-serif; letter-spacing: .2em; padding: 6px 18px; cursor: pointer; border-radius: 2px; touch-action: manipulation; transition: border-color .15s, background .15s; }
    #rvDown button:hover { border-color: #ff8a6a; background: rgba(198,42,30,.25); }
    #rvDown.good { border-color: rgba(111,154,92,.6); border-top-color: #6f9a5c; background: var(--grain, none), linear-gradient(180deg, rgba(18,34,14,.92), rgba(8,14,7,.9)); box-shadow: 0 10px 34px rgba(0,0,0,.55), 0 0 30px rgba(111,154,92,.18); } #rvDown.good b { color: #bfe8b0; text-shadow: 0 0 14px rgba(150,230,120,.3); } #rvDown.good b::before { background: #8fd66e; box-shadow: 0 0 0 4px rgba(143,214,110,.22); }
    @media (max-height: 520px) { #rvDown { top: max(56px, calc(env(safe-area-inset-top) + 48px)); padding: 6px 12px 7px; } #rvDown b { font-size: 21px; } #rvDown span { font-size: 12px; } #rvDown button { min-height: 32px; margin-top: 5px; } }`;
    document.head.appendChild(st);
    R.el = document.createElement('div'); R.el.id = 'rvDown'; R.el.innerHTML = '<b></b><span></span><small></small><button type="button">GIVE UP</button>';
    R.el.querySelector('button').onclick = e => { e.stopPropagation(); giveUp(); };
    R.el.addEventListener('pointerdown', e => e.stopPropagation());
    document.body.appendChild(R.el);
  }
  R.el.style.display = ''; uiTick(true);
}
function text(b, s, sm = '', good = false) { if (!R.el) return; const q = R.el.children; if (q[0].textContent !== b) q[0].textContent = b; if (q[1].textContent !== s) q[1].textContent = s; if (q[2].textContent !== sm) q[2].textContent = sm; R.el.classList.toggle('good', good); }
let tickT = 0;
function uiTick(force) {
  if (!R.el || R.over) return; if (!force && (tickT -= 1 / 60) > 0) return; tickT = 0.2;
  const mm = Math.floor(R.t / 60), ss = String(Math.floor(R.t % 60)).padStart(2, '0'), tm = `down ${mm}:${ss}`;
  if (R.npc) return text('SOMEONE\'S COMING!', `${R.npc.name} is coming to help you up`, tm, true);
  { const cb = X.carrier && X.carrier(); if (cb) return text('YOU\'RE BEING CARRIED', `${cb} has you over their shoulder — they'll get you up somewhere safe`, tm, true); }   /* [content] */
  const mp = X.mp(), up = X.friendsUp();
  if (mp && up) return text('YOU\'RE DOWN', `A friend can help you up (they hold E / USE next to you for ${X.holdT ? X.holdT() : 5} s) or carry you somewhere safe (a tap)`, tm);   /* [content] */
  if (mp && !up) return text('YOU\'RE DOWN', 'Everyone is down! Only a townsperson nearby can help now — if nobody comes, it\'s game over', tm);
  text('YOU\'RE DOWN', R.t < T1 ? 'Stay still… maybe somebody nearby will find you' : 'Hoping somebody nearby comes…', tm);
}
function giveUp() {
  if (!R.down) return;
  cancel();
  if (X.mp() && X.gaveUp) try { X.gaveUp(); } catch { }   /* [wave3] online: the others stop trying to help you up */
  X.endRun('died');
  if (!X.mp()) setTimeout(() => { const b = document.getElementById('rCkpt'); if (b) b.click(); }, 60);   // back to the last checkpoint (if there is one)
}
export const _test = { R, nearHuman, npcGo, setT: t => { R.t = t; } };
