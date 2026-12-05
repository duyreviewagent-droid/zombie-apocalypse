// Zombie_Apocalypse — PROGRESS: your survivor's level, perks, unlockable looks and daily challenges. Kept across runs.
//  - XP for kills (+ headshots), the big ones, survivors saved, side jobs, every night you live through and every escape.
//    A "+25 XP" pops under the crosshair; a level up plays a fanfare. Levels 1-50, one perk point a level.
//  - PERKS: 12 of them in 3 trees (Survivor / Fighter / Scavenger), 4 ranks each. Read with m(kind) (main.js, mp.js hooks)
//    or applied here every frame (reload, stamina, hunger, the grab, regen, the dog) and on a blow (Thick Skin).
//  - LOOKS: hats / jackets (looks.js applyLook + outfit, via dress()/wear() from main.js newGame) and backpack colours.
//  - DAILY: 3 challenges a day (same 3 for everyone that day), paid in zLux (into your wallet now, or at your next run).
//  - PROFILE: a title-menu screen (and a pause button) in the INTERFACE v3 style. Multiplayer: "LV 12" on your name tag.
//  - saved in localStorage (its own key) — never with ?nosave=1 (then it all lives in memory only).
import { icon } from './icons.js';
import * as LOOKS from './looks.js';
import { rollLoot, ITEMS } from './loot.js';
import * as NET from './net.js';

const KEY = 'zombieapocalypse.progress.v1', MAX_LV = 50;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = v => (typeof v === 'number' && isFinite(v) ? v : 0);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------------------------------------------------------------- levels
export const need = L => 80 + 30 * (L - 1);   // XP from level L to L+1
const TOTAL = []; { let t = 0; for (let L = 1; L <= MAX_LV; L++) { TOTAL[L] = t; t += need(L); } }   // XP at which level L starts
export function levelOf(xp) { let L = 1; while (L < MAX_LV && xp >= TOTAL[L + 1]) L++; return L; }
const RANKS = [[1, 'Rookie'], [5, 'Scavenger'], [10, 'Survivor'], [15, 'Road Warrior'], [20, 'Veteran'], [25, 'Hunter'], [30, 'Warden'], [35, 'Elite'], [40, 'Apex'], [45, 'Last Light'], [50, 'Legend']];
const rankOf = L => RANKS.filter(r => L >= r[0]).pop()[1];
const lvCol = L => L >= 50 ? '#ffcf4a' : L >= 40 ? '#e0473a' : L >= 30 ? '#b24ad8' : L >= 20 ? '#4a9ad8' : L >= 10 ? '#7fbf5a' : '#c9bfa8';
const XP_FOR = { kill: 10, head: 5, mini: 40, boss: 120, theZombie: 400, saved: 40, job: 60, night: 100, win: 300 };
const D_MUL = { easy: 1, medium: 1.25, hard: 1.5, extreme: 2, apocalypse: 2.5, zombiex: 3 };

// ---------------------------------------------------------------- perks: 3 trees × 4, 4 ranks each
const TREES = {
  survivor: { name: 'SURVIVOR', col: '#7fbf5a', ic: 'heart' },
  fighter: { name: 'FIGHTER', col: '#e0473a', ic: 'fist' },
  scav: { name: 'SCAVENGER', col: '#e3a83c', ic: 'backpack' },
};
const PAW = '<circle cx="7" cy="9" r="1.9"/><circle cx="11" cy="5.6" r="1.9"/><circle cx="15.6" cy="6.4" r="1.9"/><circle cx="18.4" cy="10.6" r="1.9"/><path d="M12.2 11.6c-2.6 0-5.4 3.6-5.4 6 0 1.8 1.4 2.6 3 2.2 1-.3 1.6-.8 2.6-.8s1.7.5 2.7.8c1.6.4 3-.5 3-2.2 0-2.4-3.2-6-5.9-6z"/>';
const STEPS = '<path d="M7.5 3.5c-1.8 0-3 2.3-3 5 0 2 .8 3.3 2.6 3.5 1.6.2 2.6-1 2.6-3.1 0-3-.6-5.4-2.2-5.4z"/><path d="M5 14.5l4.4.5-.3 2.3a2.2 2.2 0 0 1-4.4-.5z"/><path d="M16.5 7.5c1.8 0 3 2.3 3 5 0 2-.8 3.3-2.6 3.5-1.6.2-2.6-1-2.6-3.1 0-3 .6-5.4 2.2-5.4z"/><path d="M19 18.5l-4.4.5.3 2.3a2.2 2.2 0 0 0 4.4-.5z"/>';
export const PERKS = [
  { id: 'light', t: 'survivor', name: 'Light Feet', path: STEPS, d: r => `Your footsteps carry ${r * 10}% less far. The dead hear you later.` },
  { id: 'skin', t: 'survivor', name: 'Thick Skin', ic: 'vest', d: r => `Shrug off ${r * 6}% of every bite, claw and blow.` },
  { id: 'stomach', t: 'survivor', name: 'Iron Stomach', ic: 'food', d: r => `Hunger and thirst build ${r * 8}% slower.` },
  { id: 'medic', t: 'survivor', name: 'Field Medic', ic: 'medkit', d: r => `Help friends up ${r * 8}% faster, and heal slowly (up to 40%) when nothing's hurt you for 8 s.` },
  { id: 'hands', t: 'fighter', name: 'Quick Hands', ic: 'ammo', d: r => `Reload ${r * 8}% faster.` },
  { id: 'brawler', t: 'fighter', name: 'Brawler', ic: 'fist', d: r => `Melee blows hit ${r * 6}% harder.` },
  { id: 'lungs', t: 'fighter', name: 'Marathon', ic: 'stamina', d: r => `Sprinting, swinging and jumping cost ${r * 8}% less stamina.` },
  { id: 'nerve', t: 'fighter', name: 'Steady Nerves', ic: 'zwalk', d: r => `Grabbed? You break free about ${r * 12}% sooner.` },
  { id: 'pockets', t: 'scav', name: 'Deep Pockets', ic: 'backpack', d: r => `Every new run starts with more packed: ${['', 'a bandage', 'a bandage and water', 'a bandage, water and an energy bar', 'a bandage, water, an energy bar and painkillers'][r]}.` },
  { id: 'luck', t: 'scav', name: 'Lucky Find', ic: 'box', d: r => `${r * 6}% chance a search turns up one extra thing.` },
  { id: 'greed', t: 'scav', name: 'Nose for zLux', ic: 'coin', d: r => `${r * 8}% chance of 3-10 extra zLux in a search.` },
  { id: 'dog', t: 'scav', name: 'Dog Whisperer', path: PAW, d: r => `Your dog heals ${r * 25}% faster and goes for the dead ${r * 15}% more often.` },
];
const PERK = Object.fromEntries(PERKS.map(p => [p.id, p]));
const RANKS_MAX = 4;
const KIT = ['bandage', 'water', 'bar', 'pills'];

// ---------------------------------------------------------------- cosmetics (looks.js: hat + hatCol index, a top colour; the backpack's cloth)
const HAT_COLS = ['#1e1e22', '#2c3e64', '#8a2a24', '#55603a', '#b8a888', '#6e6e6e', '#b4602a', '#2f6a78', '#d6d2c6'];   // = looks.js HATC
export const COS = {
  hat: [
    { id: 'none', name: 'No hat', lv: 1 },
    { id: 'capNavy', name: 'Navy Cap', lv: 2, hat: 'cap', c: 1 },
    { id: 'beanieGrey', name: 'Grey Beanie', lv: 4, hat: 'beanie', c: 5 },
    { id: 'capRed', name: 'Red Cap', lv: 6, hat: 'cap', c: 2 },
    { id: 'beanieOlive', name: 'Olive Beanie', lv: 9, hat: 'beanie', c: 3 },
    { id: 'ranch', name: 'Ranch Hat', lv: 12, hat: 'cowboy', c: 4 },
    { id: 'capBlaze', name: 'Blaze Cap', lv: 16, hat: 'cap', c: 6 },
    { id: 'beanieTeal', name: 'Teal Beanie', lv: 20, hat: 'beanie', c: 7 },
    { id: 'stetsonBlack', name: 'Black Stetson', lv: 26, hat: 'cowboy', c: 0 },
    { id: 'capNight', name: 'Night Cap', lv: 32, hat: 'cap', c: 0 },
    { id: 'stetsonCream', name: 'Cream Stetson', lv: 40, hat: 'cowboy', c: 8 },
    { id: 'beanieLegend', name: 'Legend Beanie', lv: 50, hat: 'beanie', c: 2 },
  ],
  jacket: [
    { id: 'own', name: 'Your own', lv: 1 },
    { id: 'olive', name: 'Field Olive', lv: 3, col: 0x4f5a3a },
    { id: 'navy', name: 'Navy Windbreaker', lv: 5, col: 0x23324f },
    { id: 'hunter', name: 'Red Hunter', lv: 8, col: 0x8a2a24 },
    { id: 'tan', name: 'Desert Tan', lv: 11, col: 0xb39a6a },
    { id: 'leather', name: 'Black Leather', lv: 14, col: 0x1c1b1e },
    { id: 'hivis', name: 'Hi-Vis Orange', lv: 18, col: 0xe0741e },
    { id: 'woodland', name: 'Woodland Green', lv: 24, col: 0x3d5a36 },
    { id: 'urban', name: 'Urban Grey', lv: 30, col: 0x6b6f78 },
    { id: 'arctic', name: 'Arctic White', lv: 36, col: 0xe4e2dc },
    { id: 'royal', name: 'Royal Purple', lv: 44, col: 0x5a1e5e },
    { id: 'gold', name: 'Gold Rush', lv: 50, col: 0xb88a2a },
  ],
  pack: [
    { id: 'olive', name: 'Standard Olive', lv: 1, col: 0x4a5340 },
    { id: 'black', name: 'Urban Black', lv: 7, col: 0x232427 },
    { id: 'tan', name: 'Desert Tan', lv: 10, col: 0xb49a6c },
    { id: 'navy', name: 'Navy', lv: 15, col: 0x26395f },
    { id: 'blaze', name: 'Blaze Orange', lv: 21, col: 0xd8661c },
    { id: 'blood', name: 'Blood Red', lv: 28, col: 0x7a1c1a },
    { id: 'teal', name: 'Storm Teal', lv: 34, col: 0x2f6a6a },
    { id: 'arctic', name: 'Arctic White', lv: 42, col: 0xd8d6cf },
    { id: 'gold', name: 'Gold', lv: 50, col: 0xc8a040 },
  ],
};
const COS_NAME = { hat: 'HATS', jacket: 'JACKETS', pack: 'BACKPACKS' };
const cosOf = (slot, id) => COS[slot].find(c => c.id === id) || COS[slot][0];

// ---------------------------------------------------------------- daily challenges (seeded by the date: everyone gets the same 3)
const DAILY = [
  { id: 'kills', ic: 'skull', goals: [20, 35, 50], txt: n => `Put down ${n} zombies` },
  { id: 'heads', ic: 'target', goals: [5, 10, 15], txt: n => `Land ${n} headshot kills` },
  { id: 'melee', ic: 'machete', goals: [8, 15], txt: n => `Put down ${n} zombies up close (melee)` },
  { id: 'search', ic: 'box', goals: [12, 20, 30], txt: n => `Search ${n} places` },
  { id: 'saved', ic: 'heart', goals: [1, 2], txt: n => `Save ${n} survivor${n > 1 ? 's' : ''}` },
  { id: 'job', ic: 'note', goals: [1, 2], txt: n => `Finish ${n} side job${n > 1 ? 's' : ''}` },
  { id: 'night', ic: 'moon', goals: [1], txt: () => 'Live through a night (to 6 AM)' },
  { id: 'drive', ic: 'keys', goals: [1000, 2000], txt: n => `Drive or ride ${n / 1000} km` },
  { id: 'win', ic: 'heli', goals: [1], txt: () => 'Escape (any map, any difficulty)' },
  { id: 'boss', ic: 'zbig', goals: [1], txt: () => 'Put down a big one (mini boss or bigger)' },
  { id: 'molotov', ic: 'flame', goals: [2, 4], txt: n => `Throw ${n} molotovs` },
  { id: 'items', ic: 'bag', goals: [25, 40], txt: n => `Find ${n} things` },
];
const DBY = Object.fromEntries(DAILY.map(d => [d.id, d]));
const MELEE = new Set(['fists', 'knife', 'bat', 'crowbar', 'machete', 'axe', 'katana', 'longsword', 'sabre']);
const dayKey = (t = new Date()) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
const hashS = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
function rollDaily(day) {
  let h = hashS('za-daily:' + day); const r = () => { h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return h / 4294967296; };
  const pool = DAILY.slice(), out = [];
  while (out.length < 3 && pool.length) {
    const d = pool.splice(Math.floor(r() * pool.length), 1)[0], gi = Math.floor(r() * d.goals.length), tier = d.goals.length > 1 ? gi / (d.goals.length - 1) : 0.6;
    out.push({ id: d.id, goal: d.goals[gi], n: 0, done: false, zlux: Math.round((50 + tier * 90) / 5) * 5 + out.length * 5, xp: Math.round((100 + tier * 150) / 10) * 10 });
  }
  return { day, list: out };
}

// ---------------------------------------------------------------- state
let X = {}, D = null, persist = true, dirtyT = -1, css = false, scr = null, tab = 'over', from = 'title';
let popTm = 0, lvWait = 0, runRef = null, runXP = 0, runLv0 = 1, runIdSeen = null, pop = null, popN = 0, popT = 0, popWhy = '', lvQ = [], lvOn = false;
let prev = null, quietT = 99, titleT = 0, netT = 0, sentSig = '', mpLv = new Map(), tagT = 0, packMat = null;
function blank() { return { v: 1, xp: 0, spent: {}, wear: { hat: 'none', jacket: 'own', pack: 'olive' }, bank: 0, daily: null, life: { nights: 0, jobs: 0, wins: 0, dailies: 0, saved: 0, kills: 0 } }; }
function fix(a) {
  const B = blank(); if (!a || typeof a !== 'object') return B;
  for (const k in B) if (a[k] == null || typeof a[k] !== typeof B[k]) a[k] = B[k];
  for (const k in B.wear) if (typeof a.wear[k] !== 'string') a.wear[k] = B.wear[k];
  for (const k in B.life) a.life[k] = num(a.life[k]);
  for (const k in a.spent) if (!PERK[k]) delete a.spent[k]; else a.spent[k] = clamp(num(a.spent[k]) | 0, 0, RANKS_MAX);
  a.xp = Math.max(0, num(a.xp)); a.bank = Math.max(0, num(a.bank));
  return a;
}
function load() { if (!persist) return null; try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }
function write(now) { if (!persist) return; if (!now) { if (dirtyT < 0) dirtyT = 0; return; } dirtyT = -1; try { localStorage.setItem(KEY, JSON.stringify(D)); } catch { } }

export const level = () => levelOf(D ? D.xp : 0);
export const rank = id => (D && D.spent[id]) | 0;
const spentN = () => Object.values(D.spent).reduce((s, v) => s + (v | 0), 0);
export const points = () => Math.max(0, level() - 1 - spentN());
const unlocked = c => level() >= c.lv;
// a perk's multiplier, for the hooks in main.js / mp.js
export function m(kind) {
  if (!D) return 1;
  switch (kind) {
    case 'quiet': return 1 - 0.1 * rank('light');
    case 'melee': return 1 + 0.06 * rank('brawler');
    case 'revive': return 1 - 0.08 * rank('medic');
  }
  return 1;
}

// ---------------------------------------------------------------- API
// ctx: { STATS, G, getP(), SND, showScreen(id), toast(text, cls, icon), addItem(id, n), persist, click() }
export function init(c = {}) {
  X = c; persist = c.persist !== false;
  D = fix(load());
  daily();
  if (c.STATS && c.STATS.onEvent) c.STATS.onEvent(onStat);
  if (c.STATS && c.STATS.onResults) c.STATS.onResults(resultsBlock);
  hookHurt();
  try { NET.on('event', onNet); } catch { }
  if (typeof document !== 'undefined') { injectCSS(); addPauseButton(); addTitleButton(); }
  if (typeof window !== 'undefined') { window.ZA_PROG = api; if (window.ZA) window.ZA.PROG = api; }
  return api;
}
const G = () => X.G || {};
const P = () => (X.getP ? X.getP() : null);
const playing = () => { const s = G().state; return s === 'play' || s === 'escaping' || s === 'bag' || s === 'phone' || s === 'note'; };

export function addXP(n, why = '') {
  if (!D || !(n > 0)) return;
  n = Math.round(n);
  const L0 = level();
  D.xp += n; runXP += n; write(false);
  showPop(n, why);
  const L1 = level();
  if (L1 > L0) { for (let L = L0 + 1; L <= L1; L++) levelUp(L); write(true); addTitleButton(); }
}
// ---------------------------------------------------------------- what earns XP (STATS hears every moment of the game)
function onStat(name, d, run) {
  if (!D) return;
  if (run !== runRef) { runRef = run; runXP = 0; runLv0 = level(); }
  d = d || {};
  switch (name) {
    case 'kill': {
      const info = d.info || {}, head = info.part === 'head' || d.head;
      D.life.kills++; addXP(XP_FOR.kill + (head ? XP_FOR.head : 0), head ? 'HEADSHOT' : 'PUT DOWN');
      dProg('kills'); if (head) dProg('heads');
      try { if (MELEE.has(X.STATS.weaponOf(info))) dProg('melee'); } catch { }
      return;
    }
    case 'miniBosses': dProg('boss'); return addXP(XP_FOR.mini, 'MINI BOSS');
    case 'bosses': dProg('boss'); return addXP(XP_FOR.boss, 'BOSS DOWN');
    case 'theZombie': dProg('boss'); return addXP(XP_FOR.theZombie, 'THE ZOMBIE');
    case 'saved': { const n = Math.max(1, num(d.n) || 1); D.life.saved += n; dProg('saved', n); return addXP(XP_FOR.saved * n, 'SURVIVOR SAVED'); }
    case 'search': dProg('search'); return searchPerks(d);
    case 'item': return dProg('items', Math.max(1, num(d.n) || 1));
    case 'molotov': return dProg('molotov');
    case 'end': {
      if (d.win && run) { const k = D_MUL[run.diff] || 1; D.life.wins++; dProg('win'); addXP(XP_FOR.win * k, 'ESCAPED'); }
      write(true); return;
    }
  }
}
function searchPerks(d) {
  const rl = rank('luck'), rg = rank('greed');
  if (rl && Math.random() < rl * 0.06) later(() => {
    try {
      const L = rollLoot(d.kind || 'cabinet').filter(([id]) => id !== 'zlux' && ITEMS[id] && ITEMS[id].cat !== 'armor');
      const pick = L.length ? L[Math.floor(Math.random() * L.length)][0] : ['bandage', 'water', 'beans', 'bar'][Math.floor(Math.random() * 4)];
      X.addItem && X.addItem(pick, 1); X.toast && X.toast(`Lucky find: ${ITEMS[pick] ? ITEMS[pick].name : pick}`, 'good', 'box');
    } catch { }
  }, 1.4);
  if (rg && Math.random() < rg * 0.08) later(() => { const n = 3 + Math.floor(Math.random() * 8); payZlux(n); X.toast && X.toast(`Nose for zLux: Z ${n} Lux tucked away in there`, 'good', 'coin'); }, 1.6);
}
const timers = [];
function later(fn, s) { timers.push({ t: s, fn }); }
function payZlux(n) { const g = G(); if (g.inv && g.inv.zlux != null) g.inv.zlux += n; else { D.bank += n; write(true); } }

// ---------------------------------------------------------------- daily challenges
function daily() {
  const k = dayKey();
  if (!D.daily || D.daily.day !== k || !Array.isArray(D.daily.list)) { D.daily = rollDaily(k); write(true); }
  return D.daily;
}
function dProg(id, n = 1) {
  const L = daily().list;
  for (const c of L) {
    if (c.id !== id || c.done) continue;
    c.n = Math.min(c.goal, c.n + n); write(false);
    if (c.n >= c.goal) {
      c.done = true; D.life.dailies++; write(true);
      const g = G(), inRun = g.inv && g.inv.zlux != null && playing();
      if (inRun) g.inv.zlux += c.zlux; else D.bank += c.zlux;
      X.toast && X.toast(`Daily challenge done: ${DBY[c.id].txt(c.goal)} · +Z ${c.zlux} Lux${inRun ? '' : ' (next run)'}`, 'good', 'check');
      addXP(c.xp, 'DAILY CHALLENGE');
      try { X.SND && X.SND.sting && X.SND.sting('found'); } catch { }
      if (scr && scr.classList.contains('show')) render();
    }
  }
}

// ---------------------------------------------------------------- every frame
export function tick(dt) {
  if (!D || !(dt >= 0)) return;
  dt = Math.min(dt, 0.1);
  if (dirtyT >= 0 && (dirtyT += dt) > 4) write(true);
  for (let i = timers.length - 1; i >= 0; i--) if ((timers[i].t -= dt) <= 0) { const f = timers[i].fn; timers.splice(i, 1); try { f(); } catch (e) { console.warn(e); } }
  const g = G(), Pl = P();
  if (g.state === 'title') { if ((titleT -= dt) <= 0) { titleT = 2; addTitleButton(); } prev = null; return; }
  if (!g.inv || !playing() || !Pl) { prev = null; netStep(dt); return; }
  // a new run (or a loaded one) starts: the bank, the kit, the backpack's colour
  if (g.runId !== runIdSeen && g.state === 'play') { runIdSeen = g.runId; runStart(); }
  if (!Pl.alive) { prev = null; netStep(dt); return; }
  const S = g.stats || (g.stats = {});
  // side jobs done (events.js keeps them in G.stats.ev.done) and nights lived through (to 6 AM): counted once each, even over a reload
  const jobs = S.ev && Array.isArray(S.ev.done) ? S.ev.done.length : 0;
  if (S.pgJobs == null) S.pgJobs = jobs;
  if (jobs > S.pgJobs) { const n = jobs - S.pgJobs; S.pgJobs = jobs; D.life.jobs += n; dProg('job', n); addXP(XP_FOR.job * n, 'SIDE JOB DONE'); }
  const nights = g.day > 1 ? (g.day - 1) - (g.hour < 6 ? 1 : 0) : 0;
  if (S.pgNights == null) S.pgNights = nights;
  if (nights > S.pgNights) { S.pgNights = nights; D.life.nights++; dProg('night'); addXP(XP_FOR.night, `SURVIVED NIGHT ${nights}`); }
  // driving (daily): STATS measures it
  try { const r = X.STATS.run(); if (r && r.dist) { const dm = num(r.dist.drive) + num(r.dist.cycle); if (S.pgDrive == null || dm < S.pgDrive) S.pgDrive = dm; if (dm - S.pgDrive >= 50) { dProg('drive', dm - S.pgDrive); S.pgDrive = dm; } } } catch { }
  perkTick(dt, g, Pl);
  netStep(dt);
}
function runStart() {
  const g = G();
  if (D.bank > 0 && g.inv) { const n = Math.round(D.bank); g.inv.zlux = (g.inv.zlux || 0) + n; D.bank = 0; write(true); later(() => X.toast && X.toast(`Daily rewards: Z ${n} Lux added to your wallet`, 'good', 'coin'), 2.5); }
  let cont = false; try { const r = X.STATS.run(); cont = !!(r && r.continued); } catch { }
  const rp = rank('pockets');
  if (rp && !cont && X.addItem) { later(() => { for (let i = 0; i < rp; i++) X.addItem(KIT[i], 1); X.toast && X.toast('Deep Pockets: a few extras packed for the road', 'good', 'backpack'); }, 3); }
  packColour();
  prev = null; quietT = 99;
}
function perkTick(dt, g, Pl) {
  const cur = { stam: num(g.stam), food: num(g.food), water: num(g.water), hp: num(Pl.hp), struggle: num(g.struggle) };
  if (prev) {
    const rl = rank('lungs'), rs = rank('stomach'), rn = rank('nerve');
    if (rl && cur.stam < prev.stam) g.stam = Math.min(100, g.stam + (prev.stam - cur.stam) * 0.08 * rl);
    if (rs) {
      if (cur.food < prev.food && prev.food - cur.food < 3) g.food = Math.min(100, g.food + (prev.food - cur.food) * 0.08 * rs);
      if (cur.water < prev.water && prev.water - cur.water < 3) g.water = Math.min(100, g.water + (prev.water - cur.water) * 0.08 * rs);
    }
    if (rn && g.grabbedBy && cur.struggle > 0 && cur.struggle < 0.97) g.struggle = Math.min(0.97, g.struggle + dt * 0.03 * rn + Math.max(0, cur.struggle - prev.struggle) * 0.12 * rn);
    if (cur.hp < prev.hp - 0.01) quietT = 0;
  }
  quietT += dt;
  const rm = rank('medic'), mx = Pl.maxHp || 100;
  if (rm && quietT > 8 && Pl.hp < mx * 0.4) Pl.hp = Math.min(mx * 0.4, Pl.hp + dt * 0.08 * rm);
  const rh = rank('hands'), A = Pl.arms;
  if (rh && A && A.reloadT >= 0 && A.reloadDur > 0) A.reloadT += dt * 0.08 * rh / Math.max(0.2, 1 - 0.08 * rh);
  const rd = rank('dog');
  if (rd) { try { const Dg = window.ZA && window.ZA.DOG ? window.ZA.DOG.dog : DOGREF(); if (Dg && Dg.owned) { if (Dg.biteCD > 0) Dg.biteCD -= dt * 0.15 * rd; if (Dg.hp < 100 && Dg.mode !== 'down') Dg.hp = Math.min(100, Dg.hp + dt * 0.25 * 0.25 * rd); } } catch { } }
  prev = { stam: num(g.stam), food: num(g.food), water: num(g.water), hp: num(Pl.hp), struggle: num(g.struggle) };
}
let dogMod = null; import('./dog.js').then(m => { dogMod = m; }).catch(() => { });
const DOGREF = () => (dogMod && dogMod.DOG ? dogMod.DOG.dog : null);
// Thick Skin: part of a blow from a body comes back (after the armour's share; never for bleeding, hunger, fire...)
function hookHurt() {
  const C = typeof window !== 'undefined' && window.ZA && window.ZA.C; if (!C || !C.events || C.events.__prog) return;
  C.events.__prog = true;
  const ph = C.events.playerHurt;
  C.events.playerHurt = function (dmg, info) {
    const r = ph ? ph.apply(this, arguments) : undefined;
    try {
      const i = info || {}, rs = rank('skin'), Pl = P();
      if (rs && Pl && Pl.alive && Pl.hp > 0 && dmg > 0 && !(i.bleed || i.starve || i.thirst || i.infection || i.fire || i.fall)) Pl.hp = Math.min(Pl.maxHp || 100, Pl.hp + dmg * 0.06 * rs);
      quietT = 0;
    } catch { }
    return r;
  };
}

// ---------------------------------------------------------------- looks (main.js newGame: applyLook(P.s, PROG.dress(L)), then PROG.wear(P.s))
export function dress(L) {
  if (!D || !L) return L;
  const h = cosOf('hat', D.wear.hat);
  return h.hat && unlocked(h) ? { ...L, hat: h.hat, hatCol: h.c } : L;
}
export function wear(s) {
  if (!D || !s) return;
  const j = cosOf('jacket', D.wear.jacket);
  try { if (j.col != null && unlocked(j)) LOOKS.outfit(s, j.col, null); } catch { }
  packColour();
}
const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
function packColour() {
  try {
    const PK = window.ZA && window.ZA.PACK; if (!PK || !PK.P || !PK.P.root) return;
    if (!packMat) {   // the pack's cloth: its own copy (not the shared one other bags use), coloured by multiplying the olive weave
      PK.P.root.traverse(o => { if (!packMat && o.isMesh && o.material && o.material.map && o.material.bumpScale === 0.6 && o.material.roughness > 0.8) packMat = { src: o.material, m: o.material.clone() }; });
      if (!packMat) return;
      PK.P.root.traverse(o => { if (o.isMesh && o.material === packMat.src) o.material = packMat.m; });
    }
    const c = cosOf('pack', D.wear.pack), col = unlocked(c) ? c.col : COS.pack[0].col, base = COS.pack[0].col;
    const ch = h => [h >> 16 & 255, h >> 8 & 255, h & 255];
    const [r0, g0, b0] = ch(base), [r1, g1, b1] = ch(col);
    packMat.m.color.setRGB(lin(r1) / lin(r0), lin(g1) / lin(g0), lin(b1) / lin(b0));
  } catch (e) { console.warn(e); }
}

// ---------------------------------------------------------------- multiplayer: your level (and your look) on your name tag
function mySig() {
  const g = G(), uni = g.role === 'inmate' || g.role === 'guard', h = cosOf('hat', D.wear.hat), j = cosOf('jacket', D.wear.jacket);
  return { lv: level(), h: !uni && h.hat && unlocked(h) ? h.hat : '', hc: h.c | 0, j: !uni && j.col != null && unlocked(j) ? j.col : -1 };
}
function netStep(dt) {
  let on = false; try { on = NET.isOnline() && NET.inGame(); } catch { }
  if (!on) return;
  netT -= dt; tagT -= dt;
  if (netT <= 0) {
    const s = mySig(), k = JSON.stringify(s);
    if (k !== sentSig || netT < -6) { netT = 1.5; sentSig = k; try { NET.event('plv', s); } catch { } } else netT = 1.5;
  }
  if (tagT <= 0) { tagT = 0.5; tags(); }
}
function onNet(m) {
  const d = m && m.d; if (!d || d.k !== 'ev' || d.type !== 'plv' || !d.data) return;
  const v = d.data, lv = clamp(num(v.lv) | 0, 1, MAX_LV);
  mpLv.set(m.from, { lv, h: ['cap', 'beanie', 'cowboy'].includes(v.h) ? v.h : '', hc: clamp(num(v.hc) | 0, 0, 8), j: num(v.j) >= 0 ? num(v.j) | 0 : -1 });
  tagT = 0;
}
function tags() {
  const PL = NET._dbg && NET._dbg.PL; if (!PL) return;
  for (const p of PL.values()) {
    const R = p.R, info = mpLv.get(p.id); if (!R || !R.tag || !info) continue;
    const b = R.tag.querySelector('b'); if (!b) continue;
    let e = b.querySelector('.plv');
    if (!e) { e = document.createElement('em'); e.className = 'plv'; b.insertBefore(e, b.querySelector('span')); }
    if (e.dataset.lv !== String(info.lv)) { e.dataset.lv = String(info.lv); e.textContent = 'LV ' + info.lv; e.style.setProperty('--lc', lvCol(info.lv)); R.tagW = 0; }
    // their hat and jacket on their body (as net.js re-looks a puppet when its character changes)
    const sig = `${p.char}|${R.body}|${info.h}|${info.hc}|${info.j}`;
    if (R.__pgSig !== sig && p.char && R.s) {
      R.__pgSig = sig;
      if (info.h || info.j >= 0) try {
        const L = LOOKS.lookFor('who:' + p.char, R.body);
        LOOKS.applyLook(R.s, info.h ? { ...L, hat: info.h, hatCol: info.hc } : L);
        if (info.j >= 0) LOOKS.outfit(R.s, info.j, null);
        R.s.root.traverse(o => { if (o.userData) o.userData.armOff = null; }); R.armBits = -1;
      } catch (er) { console.warn(er); }
    }
  }
}

// ---------------------------------------------------------------- the "+25 XP" pop and the level-up fanfare
function showPop(n, why) {
  if (typeof document === 'undefined' || !playing()) return;
  if (!pop) { pop = document.createElement('div'); pop.id = 'pgPop'; pop.innerHTML = '<b></b><small></small><i><s></s></i>'; document.body.appendChild(pop); }
  popN = popT > 0 ? popN + n : n; popWhy = why; popT = 1;
  clearTimeout(popTm); popTm = setTimeout(() => { popT = 0; popN = 0; if (pop) pop.classList.remove('on'); }, 1600);   /* (wall-clock: never left frozen over the pause menu) */
  const L = level(), into = D.xp - TOTAL[L], k = L >= MAX_LV ? 1 : into / need(L);
  pop.querySelector('b').textContent = `+${popN} XP`;
  pop.querySelector('small').textContent = why ? `${why} · LV ${L}` : `LV ${L}`;
  pop.querySelector('s').style.width = (k * 100).toFixed(1) + '%';
  pop.classList.remove('bump'); void pop.offsetWidth; pop.classList.add('on', 'bump');
}
function levelUp(L) { lvQ.push(L); if (!lvOn) Promise.resolve().then(() => { if (!lvOn) nextLv(); }); }   // (a big jump: all its levels in one banner)
function nextLv() {
  if (!lvQ.length) { lvOn = false; return; }
  if (document.querySelector('.zach-toast') && (lvWait = (lvWait || 0) + 1) < 12) { lvOn = true; setTimeout(nextLv, 600); return; }   /* (an achievement toast on screen: wait for it) */
  lvWait = 0;
  const L = Math.max(...lvQ), L0 = Math.min(...lvQ), nl = lvQ.length; lvQ.length = 0;   // several at once: one banner for all of them
  lvOn = true;
  const unl = []; for (const s in COS) for (const c of COS[s]) if (c.lv >= L0 && c.lv <= L) unl.push(c.name);
  const el = document.createElement('div'); el.className = 'pgLv'; el.style.setProperty('--lc', lvCol(L));
  el.innerHTML = `${emblem(L, 'pgLvE')}<div class="pgLvT"><div class="pgEye">Level up</div><b>LEVEL ${L}</b><small>${L < MAX_LV ? (nl > 1 ? `+${nl} perk points` : '+1 perk point') : 'Max level — a legend'}${rankOf(L) !== rankOf(L0 - 1) ? ` · new rank: <em>${esc(rankOf(L))}</em>` : ''}${unl.length ? `<br>Unlocked: ${unl.slice(0, 4).map(esc).join(', ')}${unl.length > 4 ? ` +${unl.length - 4} more` : ''}` : ''}</small><small class="pgLvH">Spend points in PROFILE (title screen or pause menu)</small></div>`;
  document.body.appendChild(el);
  try { if (X.SND && X.SND.sting) X.SND.sting(L % 5 === 0 ? 'win' : 'objective'); } catch { }
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => { el.classList.remove('in'); el.classList.add('out'); }, 3800);
  setTimeout(() => { el.remove(); nextLv(); }, 4300);
}
// the level emblem: a hex medal with the number in it
function emblem(L, cls = '') {
  const c = lvCol(L);
  return `<svg class="pgEm ${cls}" viewBox="0 0 64 64" aria-hidden="true"><path d="M32 3.5l24.7 14.2v28.6L32 60.5 7.3 46.3V17.7z" fill="rgba(12,10,9,.92)" stroke="${c}" stroke-width="2.6" stroke-linejoin="round"/><path d="M32 9.5l19.5 11.2v22.6L32 54.5 12.5 43.3V20.7z" fill="${c}" fill-opacity=".16" stroke="${c}" stroke-opacity=".45" stroke-width="1.2" stroke-linejoin="round"/><text x="32" y="${L >= 10 ? 41.5 : 42}" text-anchor="middle" font-family="Bebas Neue, Oswald, Impact, sans-serif" font-size="${L >= 10 ? 26 : 28}" fill="#f3ede2" letter-spacing="1">${L}</text></svg>`;
}
function hexBadge(inner, col, locked = false) {
  const c = locked ? '#5d5850' : col;
  return `<svg class="pgBd" viewBox="0 0 64 64" aria-hidden="true"><path d="M32 3.5l24.7 14.2v28.6L32 60.5 7.3 46.3V17.7z" fill="${locked ? 'rgba(30,28,26,.85)' : 'rgba(12,10,9,.92)'}" stroke="${c}" stroke-width="2.6" stroke-linejoin="round"/><path d="M32 9.5l19.5 11.2v22.6L32 54.5 12.5 43.3V20.7z" fill="${c}" fill-opacity="${locked ? 0.06 : 0.16}" stroke="${c}" stroke-opacity=".45" stroke-width="1.2" stroke-linejoin="round"/><g transform="translate(15.2 15.2) scale(1.4)" fill="none" stroke="${locked ? '#77726a' : '#f3ede2'}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${inner}</g></svg>`;
}
const perkInner = p => p.path || (icon(p.ic).match(/<svg[^>]*>([\s\S]*)<\/svg>/) || [, ''])[1];

// ---------------------------------------------------------------- cosmetic drawings (SVG, in their own colours)
const hex = n => '#' + (n >>> 0).toString(16).padStart(6, '0');
function shade(h, k) { const n = parseInt(h.slice(1), 16), f = x => clamp(Math.round(x * k), 0, 255); return `rgb(${f(n >> 16 & 255)},${f(n >> 8 & 255)},${f(n & 255)})`; }
function art(slot, c) {
  const id = 'g' + slot + c.id;
  if (slot === 'hat') {
    if (!c.hat) return `<svg viewBox="0 0 80 60" class="pgArt"><circle cx="40" cy="34" r="17" fill="none" stroke="#6e685e" stroke-width="2.2" stroke-dasharray="4 4"/><path d="M28 22l24 24" stroke="#6e685e" stroke-width="2.2"/></svg>`;
    const b = HAT_COLS[c.c], d = shade(b, 0.62), l = shade(b, 1.35);
    const g = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${l}"/><stop offset="1" stop-color="${d}"/></linearGradient></defs>`;
    if (c.hat === 'cap') return `<svg viewBox="0 0 80 60" class="pgArt">${g}<path d="M17 38c0-14 10-24 23-24s22 9 22 24z" fill="url(#${id})"/><path d="M40 14v24M28 17c3 6 4 14 4 21M52 17c-3 6-4 14-4 21" stroke="${d}" stroke-width="1.2" fill="none"/><circle cx="40" cy="14" r="2.2" fill="${d}"/><path d="M14 38h52c6 0 9 2 9 4s-4 3-10 3H18c-3 0-5-1-5-3.4 0-2 1.4-3.6 1-3.6z" fill="${d}"/></svg>`;
    if (c.hat === 'beanie') return `<svg viewBox="0 0 80 60" class="pgArt">${g}<path d="M19 40c0-16 9-27 21-27s21 11 21 27z" fill="url(#${id})"/><path d="M27 20v20M33 15v25M40 13v27M47 15v25M53 20v20" stroke="${d}" stroke-width="1.1" opacity=".6"/><rect x="16" y="38" width="48" height="10" rx="3" fill="${shade(b, 0.85)}"/><path d="M20 43h40" stroke="${d}" stroke-width="1" opacity=".5"/><circle cx="40" cy="11" r="5" fill="${l}"/></svg>`;
    return `<svg viewBox="0 0 80 60" class="pgArt">${g}<path d="M6 40c8 6 20 8 34 8s26-2 34-8c-4-1-10 1-14 1H20c-4 0-10-2-14-1z" fill="${d}"/><path d="M24 41c-1-12 2-24 8-26 3-1 5 3 8 3s5-4 8-3c6 2 9 14 8 26z" fill="url(#${id})"/><path d="M24 36h32" stroke="${shade(b, 0.4)}" stroke-width="3"/></svg>`;
  }
  if (slot === 'jacket') {
    if (c.col == null) return `<svg viewBox="0 0 80 60" class="pgArt"><path d="M28 8l-14 6-8 20 9 3 4-9v28h42V28l4 9 9-3-8-20-14-6c-2 5-6 7-12 7s-10-2-12-7z" fill="none" stroke="#6e685e" stroke-width="2" stroke-dasharray="4 3"/></svg>`;
    const b = hex(c.col), d = shade(b, 0.6), l = shade(b, 1.3);
    return `<svg viewBox="0 0 80 60" class="pgArt"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${l}"/><stop offset="1" stop-color="${d}"/></linearGradient></defs><path d="M28 8l-14 6-8 20 9 3 4-9v28h42V28l4 9 9-3-8-20-14-6c-2 5-6 7-12 7s-10-2-12-7z" fill="url(#${id})"/><path d="M28 8l6 10 6-3 6 3 6-10" fill="${d}"/><path d="M40 15v41" stroke="${shade(b, 0.38)}" stroke-width="1.6"/><path d="M25 40h8M47 40h8" stroke="${d}" stroke-width="2" stroke-linecap="round"/><path d="M19 52h42" stroke="${d}" stroke-width="3"/></svg>`;
  }
  const b = hex(c.col), d = shade(b, 0.6), l = shade(b, 1.35);
  return `<svg viewBox="0 0 80 60" class="pgArt"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${l}"/><stop offset="1" stop-color="${d}"/></linearGradient></defs><path d="M30 10c0-4 4-6 10-6s10 2 10 6" fill="none" stroke="#1c1d1e" stroke-width="3"/><rect x="20" y="9" width="40" height="47" rx="10" fill="url(#${id})"/><path d="M21 22c6-4 32-4 38 0v-3c-4-7-34-7-38 0z" fill="${d}"/><rect x="27" y="33" width="26" height="17" rx="5" fill="${shade(b, 0.8)}" stroke="${d}" stroke-width="1.2"/><path d="M28 37h24" stroke="#121314" stroke-width="1.4"/><circle cx="50" cy="37" r="1.6" fill="#9a9da2"/><path d="M20 26h-3M60 26h3" stroke="#1c1d1e" stroke-width="3"/></svg>`;
}

// ---------------------------------------------------------------- the PROFILE screen (a .screen, so showScreen() hides it like the others)
function ensureScreen() {
  if (scr) return scr;
  scr = document.createElement('div'); scr.className = 'screen pg-screen'; scr.id = 'prog';
  scr.innerHTML = `<div class="pg-panel" role="dialog" aria-label="Profile">
    <header><div class="pg-hd"><div class="pg-eye">Your survivor · kept across runs</div><h2>PROFILE</h2></div><div class="pg-sum"></div></header>
    <nav class="pg-tabs"><button data-t="over">Overview</button><button data-t="perks">Perks</button><button data-t="looks">Looks</button><button data-t="daily">Daily</button></nav>
    <div class="pg-body"></div>
    <footer><span class="pg-note"></span><button class="pg-btn" data-a="back">Back</button></footer></div>`;
  document.body.appendChild(scr);
  scr.querySelector('[data-a=back]').onclick = () => { click(); close(); };
  scr.querySelector('.pg-tabs').onclick = e => { const b = e.target.closest('button[data-t]'); if (!b) return; click(); tab = b.dataset.t; render(); scr.querySelector('.pg-body').scrollTop = 0; };
  scr.querySelector('.pg-body').addEventListener('click', onBody);
  addEventListener('keydown', e => { if (e.code === 'Escape' && scr.classList.contains('show')) { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, true);
  return scr;
}
const click = () => { try { X.click && X.click(); } catch { } };
function onBody(e) {
  const b = e.target.closest('[data-do]'); if (!b || b.disabled) return;
  const a = b.dataset.do;
  if (a === 'perk') { const p = PERK[b.dataset.id]; if (p && points() > 0 && rank(p.id) < RANKS_MAX) { D.spent[p.id] = rank(p.id) + 1; write(true); try { X.SND && X.SND.sting && X.SND.sting('found'); } catch { } } }
  else if (a === 'reset') { if (spentN() && confirmReset(b)) { D.spent = {}; write(true); click(); } else return; }
  else if (a === 'wear') { const c = cosOf(b.dataset.slot, b.dataset.id); if (!unlocked(c)) return; D.wear[b.dataset.slot] = c.id; write(true); click(); if (b.dataset.slot === 'pack') packColour(); }
  else if (a === 'tab') { tab = b.dataset.t; click(); }
  render();
}
let resetArm = 0;
function confirmReset(b) { const t = performance.now(); if (t - resetArm < 3000) { resetArm = 0; return true; } resetArm = t; b.textContent = 'Tap again to refund all'; setTimeout(() => { if (b.isConnected) b.textContent = 'Refund all points'; }, 3000); return false; }
function render() {
  const s = ensureScreen(), L = level(), into = D.xp - TOTAL[L], nd = need(L), k = L >= MAX_LV ? 1 : into / nd, pts = points();
  s.querySelector('.pg-panel').style.setProperty('--lc', lvCol(L));
  s.querySelector('.pg-sum').innerHTML = `${emblem(L, 'pgSumE')}<div><b>${esc(rankOf(L))}</b><div class="pg-bar"><i style="width:${(k * 100).toFixed(1)}%"></i></div><small>${L >= MAX_LV ? `${D.xp.toLocaleString()} XP · max level` : `${into.toLocaleString()} / ${nd.toLocaleString()} XP to level ${L + 1}`}</small></div>`;
  for (const b of s.querySelectorAll('.pg-tabs button')) { b.classList.toggle('on', b.dataset.t === tab); if (b.dataset.t === 'perks') b.innerHTML = `Perks${pts ? `<span class="pg-dot">${pts}</span>` : ''}`; if (b.dataset.t === 'daily') { const left = daily().list.filter(c => !c.done).length; b.innerHTML = `Daily${left ? `<span class="pg-dot dim">${left}</span>` : ''}`; } }
  const body = s.querySelector('.pg-body');
  s.querySelector('.pg-note').textContent = tab === 'looks' && G().state === 'pause' ? 'Hats and jackets go on at your next run' : tab === 'perks' ? (pts ? `${pts} point${pts > 1 ? 's' : ''} to spend` : 'Level up to earn points') : '';
  body.innerHTML = tab === 'perks' ? perksHTML() : tab === 'looks' ? looksHTML() : tab === 'daily' ? dailyHTML() : overHTML();
}
function overHTML() {
  const L = level(), Lf = D.life, nextC = []; for (const sl in COS) { const c = COS[sl].find(x => x.lv > L); if (c) nextC.push([sl, c]); }
  nextC.sort((a, b) => a[1].lv - b[1].lv);
  const stat = (ic, v, t) => `<div class="pg-st">${icon(ic)}<b>${typeof v === 'number' ? v.toLocaleString() : v}</b><small>${t}</small></div>`;
  const dl = daily().list, dDone = dl.filter(c => c.done).length;
  return `<section class="pg-over">
    <div class="pg-card pg-hero">${emblem(L, 'pgHeroE')}<div><div class="pg-eye2">Level ${L} of ${MAX_LV}</div><h3>${esc(rankOf(L))}</h3><p>${D.xp.toLocaleString()} XP earned · ${points()} perk point${points() === 1 ? '' : 's'} to spend</p>
      <div class="pg-acts"><button class="pg-btn pri" data-do="tab" data-t="perks">${icon('fist')} Perks</button><button class="pg-btn" data-do="tab" data-t="looks">${icon('person')} Looks</button><button class="pg-btn" data-do="tab" data-t="daily">${icon('target')} Daily ${dDone}/3</button></div></div></div>
    <div class="pg-stats">${stat('skull', Lf.kills, 'put down')}${stat('heart', Lf.saved, 'survivors saved')}${stat('moon', Lf.nights, 'nights lived')}${stat('note', Lf.jobs, 'side jobs')}${stat('heli', Lf.wins, 'escapes')}${stat('check', Lf.dailies, 'dailies done')}</div>
    <div class="pg-two">
      <div class="pg-card"><h4>How you earn XP</h4><ul class="pg-xp">
        <li><span>Put a zombie down</span><b>+${XP_FOR.kill}</b></li><li><span>…with a headshot</span><b>+${XP_FOR.head}</b></li><li><span>Save a survivor</span><b>+${XP_FOR.saved}</b></li>
        <li><span>Finish a side job</span><b>+${XP_FOR.job}</b></li><li><span>Live through a night</span><b>+${XP_FOR.night}</b></li><li><span>Mini boss / boss</span><b>+${XP_FOR.mini} / +${XP_FOR.boss}</b></li>
        <li><span>Escape (× difficulty, up to ×3)</span><b>+${XP_FOR.win}</b></li><li><span>Daily challenge</span><b>+100–250</b></li></ul></div>
      <div class="pg-card"><h4>Coming up</h4>${nextC.length ? `<div class="pg-next">${nextC.slice(0, 3).map(([sl, c]) => `<div class="pg-ni">${art(sl, c)}<div><b>${esc(c.name)}</b><small>${COS_NAME[sl].toLowerCase().replace(/s$/, '')} · level ${c.lv}</small></div></div>`).join('')}</div>` : '<p class="pg-dim">Everything unlocked. Legend.</p>'}</div>
    </div></section>`;
}
function perksHTML() {
  const pts = points();
  return `<div class="pg-ptop"><div class="pg-pts${pts ? ' has' : ''}"><b>${pts}</b><span>perk point${pts === 1 ? '' : 's'}<br><small>1 every level · ${spentN()} spent</small></span></div><button class="pg-btn sm" data-do="reset"${spentN() ? '' : ' disabled'}>Refund all points</button></div>
  <div class="pg-trees">${Object.entries(TREES).map(([t, T]) => {
    const L = PERKS.filter(p => p.t === t), got = L.reduce((s, p) => s + rank(p.id), 0);
    return `<section class="pg-tree" style="--tc:${T.col}"><h3>${hexBadge(perkInner({ ic: T.ic }), T.col)}<span>${T.name}</span><em>${got} / ${L.length * RANKS_MAX}</em></h3>${L.map(p => {
      const r = rank(p.id), max = r >= RANKS_MAX, can = pts > 0 && !max;
      return `<div class="pg-perk${r ? ' got' : ''}">${hexBadge(perkInner(p), T.col, !r)}<div class="pg-pt"><b>${esc(p.name)}</b><small>${esc(p.d(Math.max(1, r)))}</small>${!max && r ? `<small class="pg-nx">Next: ${esc(p.d(r + 1))}</small>` : ''}<div class="pg-pips">${[1, 2, 3, 4].map(i => `<i class="${i <= r ? 'on' : ''}"></i>`).join('')}<span>${max ? 'MAXED' : `rank ${r} / ${RANKS_MAX}`}</span></div></div><button class="pg-plus" data-do="perk" data-id="${p.id}"${can ? '' : ' disabled'} aria-label="Add a point to ${esc(p.name)}">${max ? icon('check') : '+'}</button></div>`;
    }).join('')}</section>`;
  }).join('')}</div>`;
}
function looksHTML() {
  const L = level();
  return Object.keys(COS).map(sl => `<section class="pg-look"><h3><span>${COS_NAME[sl]}</span><em>${COS[sl].filter(unlocked).length} / ${COS[sl].length} unlocked</em>${sl === 'hat' ? '<small>hats show on the men\'s bodies</small>' : ''}</h3><div class="pg-lgrid">${COS[sl].map(c => {
    const u = L >= c.lv, on = (D.wear[sl] || COS[sl][0].id) === c.id;
    return `<button class="pg-li${on ? ' on' : ''}${u ? '' : ' lock'}" data-do="wear" data-slot="${sl}" data-id="${c.id}"${u ? '' : ' disabled'}>${art(sl, c)}<b>${esc(c.name)}</b><small>${on ? icon('check') + ' wearing' : u ? 'tap to wear' : 'level ' + c.lv}</small></button>`;
  }).join('')}</div></section>`).join('');
}
function dailyHTML() {
  const d = daily(), t = new Date(), mid = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1), ms = mid - t, hh = Math.floor(ms / 3600000), mm = Math.floor(ms / 60000) % 60;
  return `<div class="pg-dtop"><div><div class="pg-eye2">${t.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</div><h3>Today's challenges</h3><p class="pg-dim">Any map, any difficulty, online too. Done ones pay zLux into your wallet (or at your next run).</p></div><div class="pg-reset">${icon('clock')}<b>${hh}h ${String(mm).padStart(2, '0')}m</b><small>until new ones</small></div></div>
  <div class="pg-dlist">${d.list.map(c => { const T = DBY[c.id], k = c.n / c.goal; return `<div class="pg-dc${c.done ? ' done' : ''}">${hexBadge(perkInner({ ic: T.ic }), c.done ? '#7fbf5a' : '#e3a83c', false)}<div class="pg-dt"><b>${esc(T.txt(c.goal))}</b><div class="pg-pb"><i style="width:${(k * 100).toFixed(1)}%"></i></div><small>${c.done ? icon('check') + ' Done — paid' : `${c.id === 'drive' ? (c.n / 1000).toFixed(1) + ' / ' + (c.goal / 1000) + ' km' : Math.floor(c.n) + ' / ' + c.goal}`}</small></div><div class="pg-rw"><b>Z ${c.zlux}</b><small>Lux</small><em>+${c.xp} XP</em></div></div>`; }).join('')}</div>
  ${D.bank > 0 ? `<p class="pg-bank">${icon('wallet')} Z ${Math.round(D.bank)} Lux waiting for your next run</p>` : ''}`;
}
export function open(t) {
  const s = ensureScreen(); from = G().state === 'pause' ? 'pause' : 'title'; if (t) tab = t;
  if (X.showScreen) X.showScreen('prog'); s.classList.add('show');
  render(); s.querySelector('.pg-body').scrollTop = 0;
}
export function close() {
  if (!scr) return; scr.classList.remove('show');
  if (X.showScreen) X.showScreen(from === 'pause' && G().state === 'pause' ? 'pause' : from === 'pause' ? null : 'title');
  addTitleButton();
}
export const isOpen = () => !!(scr && scr.classList.contains('show'));
let titleSig = '';
// the PROFILE button on the title screen: a player card in its top-right corner (the menu column is full on a laptop / phone)
export function addTitleButton() {
  const T = typeof document !== 'undefined' && document.getElementById('title'); if (!T || !D) return null;
  let b = T.querySelector('#btnProg');
  if (!b) { b = document.createElement('button'); b.id = 'btnProg'; b.className = 'pgCard'; b.setAttribute('aria-label', 'Profile: level, perks, looks and daily challenges'); b.onclick = () => { click(); open(); }; T.appendChild(b); }
  const L = level(), pts = points(), left = daily().list.filter(c => !c.done).length, into = D.xp - TOTAL[L], k = L >= MAX_LV ? 1 : into / need(L), sig = `${L}|${pts}|${left}|${D.xp}`;
  if (sig !== titleSig || !b.innerHTML) {
    titleSig = sig; b.style.setProperty('--lc', lvCol(L));
    b.innerHTML = `${emblem(L, 'pgCardE')}<span class="pgCardT"><small>PROFILE</small><b>${esc(rankOf(L))}</b><i><s style="width:${(k * 100).toFixed(1)}%"></s></i><span class="pgCardC">${pts ? `<em class="hot">${pts} perk pt${pts > 1 ? 's' : ''}</em>` : ''}<em>${left ? `${left} daily left` : 'dailies done'}</em></span></span>`;
  }
  return b;
}
function addPauseButton() {
  const box = document.querySelector('#pause .pbtns'); if (!box || box.querySelector('#progPause')) return;
  const b = document.createElement('button'); b.className = 'm'; b.id = 'progPause'; b.textContent = 'Profile';
  b.onclick = () => { click(); open(); };
  box.prepend(b);
}
// the result screen: what this run earned
function resultsBlock(run) {
  if (!D || run !== runRef || runXP <= 0) return '';
  const L = level();
  return `<div class="pg-res" style="--lc:${lvCol(L)}">${emblem(L, 'pgResE')}<div><b>+${runXP.toLocaleString()} XP</b><small>${L > runLv0 ? `Level up! ${runLv0} → ${L}` : `Level ${L}`} · ${esc(rankOf(L))}</small></div></div>`;
}
// tests: forget everything (memory; written only when saving is on)
export function reset() { D = blank(); daily(); write(true); runXP = 0; if (scr && scr.classList.contains('show')) render(); addTitleButton(); }

function injectCSS() {
  if (css) return; css = true;
  const s = document.createElement('style'); s.id = 'pg-css';
  s.textContent = `
#pgPop { position: fixed; z-index: 23; left: 50%; top: calc(50% + 54px); transform: translate(-50%, 8px); pointer-events: none; text-align: center; opacity: 0; transition: opacity .25s, transform .25s; font-family: 'Oswald', 'Arial Narrow', sans-serif; color: #ece6d8; }
#pgPop.on { opacity: 1; transform: translate(-50%, 0); }
#pgPop b { display: block; font: 400 26px/1 'Bebas Neue', 'Oswald', Impact, sans-serif; letter-spacing: .08em; color: #ffd27a; text-shadow: 0 0 10px rgba(255,170,60,.45), 0 2px 3px #000; }
#pgPop.bump b { animation: pgBump .28s cubic-bezier(.2,.9,.3,1.4); }
@keyframes pgBump { from { transform: scale(1.35); } to { transform: none; } }
#pgPop small { display: block; font-size: 10px; letter-spacing: .26em; color: #d9d0bd; text-shadow: 0 1px 3px #000; margin-top: 2px; }
#pgPop i { display: block; width: 92px; height: 3px; margin: 4px auto 0; background: rgba(0,0,0,.55); border-radius: 2px; overflow: hidden; } #pgPop s { display: block; height: 100%; background: linear-gradient(90deg, #c98a2a, #ffd27a); text-decoration: none; transition: width .35s; }
@media (max-height: 500px) { #pgPop { top: calc(50% + 40px); } #pgPop b { font-size: 21px; } #pgPop small { font-size: 9px; } }
.pgLv { --lc: #ffd27a; position: fixed; z-index: 24; left: 50%; top: calc(env(safe-area-inset-top, 0px) + 70px); transform: translate(-50%, -30px); opacity: 0; display: flex; align-items: center; gap: 14px; padding: 12px 22px 12px 12px; max-width: calc(100vw - 32px); box-sizing: border-box; pointer-events: none;
  background: linear-gradient(100deg, #0e0c0b, #1a1614); border: 1px solid rgba(255,255,255,.1); border-bottom: 3px solid var(--lc); border-radius: 3px; box-shadow: 0 16px 50px rgba(0,0,0,.65), 0 0 40px color-mix(in srgb, var(--lc) 30%, transparent); color: #ece6d8; font-family: 'Oswald', 'Arial Narrow', sans-serif; transition: transform .5s cubic-bezier(.2,.9,.25,1.2), opacity .35s; }
.pg-screen.show ~ .pgLv, #prog.show ~ .pgLv { opacity: 0 !important; }
.pgLv.in { transform: translate(-50%, 0); opacity: 1; } .pgLv.out { transform: translate(-50%, -16px); opacity: 0; transition: transform .4s ease-in, opacity .4s; }
.pgLvE { width: 66px; height: 66px; flex: none; filter: drop-shadow(0 0 12px color-mix(in srgb, var(--lc) 60%, transparent)); animation: pgSpin .9s cubic-bezier(.2,.9,.3,1.2); }
@keyframes pgSpin { from { transform: rotateY(180deg) scale(.6); } to { transform: none; } }
.pgEye { font-size: 10px; letter-spacing: .32em; text-transform: uppercase; color: var(--lc); font-weight: 600; }
.pgLvT b { display: block; font: 400 34px/1 'Bebas Neue', 'Oswald', Impact, sans-serif; letter-spacing: .08em; margin: 2px 0; }
.pgLvT small { display: block; font-size: 12px; color: #c9c1b1; line-height: 1.35; } .pgLvT em { font-style: normal; color: var(--lc); } .pgLvT .pgLvH { color: #8a8478; font-size: 10.5px; letter-spacing: .08em; margin-top: 2px; }
@media (max-height: 500px) { .pgLv { top: calc(env(safe-area-inset-top, 0px) + 46px); padding: 7px 14px 7px 8px; gap: 10px; } .pgLvE { width: 46px; height: 46px; } .pgLvT b { font-size: 24px; } .pgLvT small { font-size: 10.5px; } .pgLvT .pgLvH { display: none; } }
#netTags .ntag b .plv { --lc: #c9bfa8; font: 600 11px/1 'Oswald', sans-serif; font-style: normal; letter-spacing: .06em; color: #111; background: var(--lc); padding: 3px 4px 2px; border-radius: 2px; margin-right: 3px; text-shadow: none; box-shadow: 0 0 0 1px rgba(0,0,0,.6); }
#netTags .ntag.long b .plv { font-size: 9.5px; }
#btnProg.pgCard { --lc: #c9bfa8; position: absolute; z-index: 3; top: calc(env(safe-area-inset-top, 0px) + 22px); right: calc(env(safe-area-inset-right, 0px) + 26px); display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 8px 16px 8px 8px; box-sizing: border-box; max-width: calc(100vw - 32px);
  background: linear-gradient(100deg, rgba(14,12,11,.88), rgba(26,22,20,.72)); border: 1px solid rgba(255,255,255,.1); border-left: 3px solid var(--lc); border-radius: 3px; color: #ece6d8; font-family: 'Oswald', 'Arial Narrow', sans-serif; text-align: left; cursor: pointer; touch-action: manipulation; box-shadow: 0 10px 30px rgba(0,0,0,.45); transition: border-color .15s, transform .15s, background .15s; -webkit-backdrop-filter: blur(4px); backdrop-filter: blur(4px); }
#btnProg.pgCard:hover { border-color: rgba(198,42,30,.6); border-left-color: var(--lc); transform: translateY(-1px); } #btnProg.pgCard:active { transform: scale(.98); }
.pgCardE { width: 52px; height: 52px; flex: none; filter: drop-shadow(0 0 8px color-mix(in srgb, var(--lc) 45%, transparent)); }
.pgCardT { display: flex; flex-direction: column; min-width: 0; } .pgCardT small { font-size: 10px; letter-spacing: .36em; color: #c62a1e; font-weight: 600; } .pgCardT b { font: 400 24px/1.05 'Bebas Neue', 'Oswald', Impact, sans-serif; letter-spacing: .08em; color: var(--lc); white-space: nowrap; }
.pgCardT i { display: block; width: 150px; height: 4px; margin: 3px 0 4px; background: rgba(255,255,255,.1); border-radius: 2px; overflow: hidden; } .pgCardT s { display: block; height: 100%; background: var(--lc); text-decoration: none; }
.pgCardC { display: flex; gap: 6px; flex-wrap: wrap; } .pgCardC em { font-style: normal; font-size: 10px; letter-spacing: .14em; text-transform: uppercase; color: #9b9486; white-space: nowrap; } .pgCardC em.hot { color: #111; background: #ffd27a; padding: 1px 5px; border-radius: 2px; letter-spacing: .08em; font-weight: 600; }
@media (max-height: 560px) { #btnProg.pgCard { top: calc(env(safe-area-inset-top, 0px) + 10px); right: calc(env(safe-area-inset-right, 0px) + 12px); padding: 5px 12px 5px 6px; gap: 8px; } .pgCardE { width: 40px; height: 40px; } .pgCardT b { font-size: 19px; } .pgCardT i { width: 110px; margin: 2px 0 3px; } }
@media (max-width: 520px) { .pgCardT i, .pgCardC { display: none; } .pgCardT b { font-size: 18px; } }
#btnProg .pg-tlv { --lc: #c9bfa8; font: 600 11px/1 'Oswald', sans-serif; font-style: normal; letter-spacing: .08em; color: #111; background: var(--lc); padding: 3px 5px 2px; border-radius: 2px; vertical-align: 4px; margin-left: 6px; }
.pg-screen { position: fixed; inset: 0; z-index: 9; background: radial-gradient(ellipse at 50% 30%, rgba(30,10,8,.6), rgba(0,0,0,.88)); display: flex !important; align-items: center; justify-content: center;
  padding: max(8px, env(safe-area-inset-top, 0px)) max(8px, env(safe-area-inset-right, 0px)) max(8px, env(safe-area-inset-bottom, 0px)) max(8px, env(safe-area-inset-left, 0px)); box-sizing: border-box; }
.pg-screen:not(.show) { display: none !important; }
.pg-panel { --lc: #c9bfa8; position: relative; width: min(1060px, 100%); height: 100%; max-height: 100%; display: flex; flex-direction: column; box-sizing: border-box; color: #ece6d8; font-family: 'Oswald', 'Arial Narrow', sans-serif;
  background: linear-gradient(165deg, rgba(26,24,22,.97), rgba(10,9,8,.98)); border: 1px solid rgba(255,255,255,.08); border-top-color: rgba(255,255,255,.14); border-radius: 3px; box-shadow: 0 30px 90px rgba(0,0,0,.75); }
@media (min-height: 760px) { .pg-panel { height: min(92vh, 900px); } }
.pg-panel::before { content: ''; position: absolute; left: -1px; top: 26px; width: 3px; height: 46px; background: #c62a1e; box-shadow: 0 0 16px rgba(198,42,30,.6); }
.pg-panel header { display: flex; align-items: center; justify-content: space-between; gap: 10px 18px; flex-wrap: wrap; padding: 18px 26px 12px; flex: none; }
.pg-eye { font-size: 12px; letter-spacing: .4em; text-transform: uppercase; color: #c62a1e; margin-bottom: 4px; }
.pg-panel h2 { margin: 0; font-family: 'Bebas Neue', 'Oswald', Impact, sans-serif; font-weight: 400; font-size: 46px; letter-spacing: .08em; line-height: .95; }
.pg-sum { display: flex; align-items: center; gap: 12px; min-width: 220px; } .pgSumE { width: 54px; height: 54px; flex: none; filter: drop-shadow(0 0 8px color-mix(in srgb, var(--lc) 45%, transparent)); }
.pg-sum b { font-size: 17px; letter-spacing: .14em; text-transform: uppercase; color: var(--lc); font-weight: 600; } .pg-sum small { display: block; font-size: 11.5px; color: #9b9486; letter-spacing: .06em; margin-top: 4px; font-variant-numeric: tabular-nums; }
.pg-bar { width: 200px; max-width: 46vw; height: 6px; background: rgba(255,255,255,.08); border-radius: 3px; overflow: hidden; margin-top: 5px; } .pg-bar i { display: block; height: 100%; background: linear-gradient(90deg, color-mix(in srgb, var(--lc) 55%, #000), var(--lc)); }
.pg-tabs { display: flex; gap: 4px; padding: 0 26px; border-bottom: 1px solid rgba(255,255,255,.08); flex: none; overflow-x: auto; scrollbar-width: none; }
.pg-tabs button { position: relative; min-height: 44px; padding: 10px 18px 9px; background: none; border: 0; border-bottom: 2px solid transparent; color: #9b9486; font: 500 13px 'Oswald', sans-serif; letter-spacing: .26em; text-transform: uppercase; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 7px; }
.pg-tabs button:hover { color: #ece6d8; } .pg-tabs button.on { color: #fff; border-bottom-color: #c62a1e; }
.pg-dot { display: inline-grid; place-items: center; min-width: 18px; height: 18px; padding: 0 4px; box-sizing: border-box; border-radius: 9px; background: #c62a1e; color: #fff; font-size: 11px; letter-spacing: 0; } .pg-dot.dim { background: #e3a83c; color: #111; }
.pg-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; padding: 14px 26px 20px; scrollbar-width: thin; scrollbar-color: rgba(198,42,30,.6) transparent; }
.pg-card { background: rgba(255,255,255,.03); border: 1px solid rgba(255,255,255,.07); border-radius: 2px; padding: 14px 16px; min-width: 0; }
.pg-card h4 { margin: 0 0 10px; font-weight: 500; font-size: 13px; letter-spacing: .3em; text-transform: uppercase; color: #c62a1e; }
.pg-hero { display: flex; align-items: center; gap: 20px; background: linear-gradient(100deg, color-mix(in srgb, var(--lc) 13%, transparent), rgba(255,255,255,.02)); border-color: color-mix(in srgb, var(--lc) 35%, transparent); }
.pgHeroE { width: 112px; height: 112px; flex: none; filter: drop-shadow(0 0 14px color-mix(in srgb, var(--lc) 45%, transparent)); }
.pg-eye2 { font-size: 11px; letter-spacing: .32em; text-transform: uppercase; color: #9b9486; }
.pg-hero h3, .pg-dtop h3 { margin: 2px 0 4px; font: 400 38px/1 'Bebas Neue', 'Oswald', Impact, sans-serif; letter-spacing: .08em; color: var(--lc); } .pg-dtop h3 { color: #ece6d8; }
.pg-hero p { margin: 0 0 12px; color: #b5ae9f; font-size: 14px; letter-spacing: .04em; }
.pg-acts { display: flex; flex-wrap: wrap; gap: 8px; }
.pg-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; margin: 10px 0; }
.pg-st { display: grid; grid-template-columns: auto 1fr; grid-template-rows: auto auto; column-gap: 10px; align-items: center; padding: 10px 12px; background: rgba(255,255,255,.03); border: 1px solid rgba(255,255,255,.07); border-radius: 2px; }
.pg-st .ic { grid-row: 1 / 3; width: 22px; height: 22px; color: #c62a1e; } .pg-st b { font: 400 26px/1 'Bebas Neue', 'Oswald', sans-serif; letter-spacing: .04em; font-variant-numeric: tabular-nums; } .pg-st small { font-size: 10.5px; letter-spacing: .16em; text-transform: uppercase; color: #9b9486; }
.pg-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)); gap: 10px; }
.pg-xp { list-style: none; margin: 0; padding: 0; } .pg-xp li { display: flex; justify-content: space-between; gap: 10px; padding: 6px 0; border-bottom: 1px dashed rgba(255,255,255,.07); font-size: 14px; color: #cfc8b9; } .pg-xp li:last-child { border: 0; } .pg-xp b { color: #ffd27a; font-weight: 500; white-space: nowrap; }
.pg-next { display: flex; flex-direction: column; gap: 8px; } .pg-ni { display: flex; align-items: center; gap: 12px; } .pg-ni .pgArt { width: 64px; height: 48px; flex: none; background: rgba(0,0,0,.3); border-radius: 2px; padding: 3px; box-sizing: border-box; }
.pg-ni b { display: block; font-size: 15px; font-weight: 500; letter-spacing: .04em; } .pg-ni small { color: #9b9486; font-size: 12px; letter-spacing: .06em; } .pg-dim { color: #8a8478; font-size: 13px; margin: 0; }
.pg-ptop { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
.pg-pts { display: flex; align-items: center; gap: 12px; } .pg-pts b { font: 400 44px/1 'Bebas Neue', 'Oswald', sans-serif; color: #6e685e; } .pg-pts.has b { color: #ffd27a; text-shadow: 0 0 14px rgba(255,190,80,.45); }
.pg-pts span { font-size: 14px; letter-spacing: .2em; text-transform: uppercase; line-height: 1.2; } .pg-pts small { font-size: 11px; letter-spacing: .1em; color: #8a8478; text-transform: none; }
.pg-trees { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 14px; }
.pg-tree h3, .pg-look h3 { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; margin: 0 0 10px; padding-bottom: 7px; border-bottom: 1px solid color-mix(in srgb, var(--tc, #c62a1e) 40%, transparent); font-weight: 500; font-size: 17px; letter-spacing: .24em; color: var(--tc, #ece6d8); }
.pg-tree h3 .pgBd { width: 34px; height: 34px; flex: none; } .pg-tree h3 em, .pg-look h3 em { font-style: normal; font-size: 12.5px; letter-spacing: .12em; color: #9b9486; margin-left: auto; } .pg-look h3 small { flex-basis: 100%; font-size: 11px; letter-spacing: .12em; color: #8a8478; text-transform: uppercase; }
.pg-perk { display: flex; gap: 10px; align-items: center; padding: 9px 10px 9px 8px; margin-bottom: 7px; background: rgba(255,255,255,.03); border: 1px solid rgba(255,255,255,.07); border-radius: 2px; }
.pg-perk.got { background: linear-gradient(100deg, color-mix(in srgb, var(--tc) 13%, transparent), rgba(255,255,255,.03)); border-color: color-mix(in srgb, var(--tc) 42%, transparent); }
.pg-perk .pgBd { width: 46px; height: 46px; flex: none; } .pg-pt { flex: 1; min-width: 0; } .pg-pt b { display: block; font-size: 15.5px; font-weight: 600; letter-spacing: .04em; }
.pg-pt small { display: block; font-size: 12.5px; color: #b5ae9f; line-height: 1.35; margin-top: 2px; } .pg-pt .pg-nx { color: #8a8478; font-size: 11.5px; }
.pg-pips { display: flex; align-items: center; gap: 4px; margin-top: 6px; } .pg-pips i { width: 16px; height: 5px; background: rgba(255,255,255,.1); border-radius: 1px; } .pg-pips i.on { background: var(--tc); box-shadow: 0 0 6px color-mix(in srgb, var(--tc) 60%, transparent); }
.pg-pips span { margin-left: 6px; font-size: 10.5px; letter-spacing: .14em; color: #8a8478; text-transform: uppercase; }
.pg-plus { flex: none; width: 46px; height: 46px; border-radius: 3px; border: 1px solid color-mix(in srgb, var(--tc) 60%, transparent); background: color-mix(in srgb, var(--tc) 22%, #0e0c0b); color: #fff; font: 400 28px/1 'Bebas Neue', 'Oswald', sans-serif; cursor: pointer; display: grid; place-items: center; touch-action: manipulation; }
.pg-plus:hover:not(:disabled) { background: color-mix(in srgb, var(--tc) 40%, #0e0c0b); } .pg-plus:active:not(:disabled) { transform: scale(.94); }
.pg-plus:disabled { opacity: .35; cursor: default; border-color: rgba(255,255,255,.12); background: rgba(255,255,255,.03); } .pg-plus .ic { width: 20px; height: 20px; color: var(--tc); } .pg-perk.got .pg-plus:disabled:has(.ic) { opacity: .9; }
.pg-look { margin-bottom: 16px; }
.pg-lgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 8px; }
.pg-li { position: relative; display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 10px 8px 9px; min-height: 44px; background: rgba(255,255,255,.03); border: 1px solid rgba(255,255,255,.08); border-radius: 2px; color: #ece6d8; font: inherit; cursor: pointer; touch-action: manipulation; transition: border-color .15s, transform .15s, background .15s; }
.pg-li:hover:not(:disabled) { border-color: rgba(198,42,30,.6); transform: translateY(-1px); } .pg-li .pgArt { width: 80px; height: 60px; }
.pg-li b { font-size: 13.5px; font-weight: 500; letter-spacing: .04em; text-align: center; line-height: 1.15; } .pg-li small { font-size: 10.5px; letter-spacing: .14em; text-transform: uppercase; color: #8a8478; display: inline-flex; align-items: center; gap: 4px; }
.pg-li.on { border-color: #c62a1e; background: linear-gradient(180deg, rgba(198,42,30,.2), rgba(198,42,30,.04)); box-shadow: inset 0 0 0 1px rgba(198,42,30,.4); } .pg-li.on small { color: #ff8a70; } .pg-li .ic { width: 12px; height: 12px; }
.pg-li.lock { cursor: default; } .pg-li.lock .pgArt { filter: saturate(.85) brightness(.9); opacity: .42; } .pg-li.lock b { color: #a39d90; }   /* [design] locked looks keep their real colour, dimmed (was all the same grey) */
.pg-li.lock::after { content: ''; position: absolute; top: 7px; right: 7px; width: 12px; height: 10px; border: 2px solid #6e685e; border-radius: 2px; box-sizing: border-box; }
.pg-li.lock::before { content: ''; position: absolute; top: 2px; right: 9px; width: 8px; height: 7px; border: 2px solid #6e685e; border-bottom: 0; border-radius: 5px 5px 0 0; box-sizing: border-box; }
.pg-dtop { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; } .pg-dtop p { margin: 0; max-width: 560px; }
.pg-reset { display: grid; grid-template-columns: auto auto; column-gap: 8px; align-items: center; } .pg-reset .ic { grid-row: 1 / 3; width: 22px; height: 22px; color: #e3a83c; } .pg-reset b { font: 400 24px/1 'Bebas Neue', 'Oswald', sans-serif; letter-spacing: .06em; } .pg-reset small { font-size: 10.5px; letter-spacing: .16em; text-transform: uppercase; color: #8a8478; }
.pg-dlist { display: flex; flex-direction: column; gap: 8px; }
.pg-dc { display: flex; align-items: center; gap: 12px; padding: 12px 14px 12px 10px; background: rgba(255,255,255,.03); border: 1px solid rgba(255,255,255,.07); border-left: 3px solid #e3a83c; border-radius: 2px; }
.pg-dc.done { border-left-color: #7fbf5a; background: linear-gradient(100deg, rgba(127,191,90,.12), rgba(255,255,255,.02)); } .pg-dc .pgBd { width: 50px; height: 50px; flex: none; }
.pg-dt { flex: 1; min-width: 0; } .pg-dt b { display: block; font-size: 16px; font-weight: 500; letter-spacing: .03em; } .pg-dt small { display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; color: #9b9486; letter-spacing: .1em; margin-top: 4px; font-variant-numeric: tabular-nums; } .pg-dt .ic { width: 12px; height: 12px; color: #7fbf5a; }
.pg-pb { height: 5px; background: rgba(255,255,255,.08); border-radius: 3px; overflow: hidden; margin-top: 7px; } .pg-pb i { display: block; height: 100%; background: linear-gradient(90deg, #a8701c, #e3a83c); } .pg-dc.done .pg-pb i { background: #7fbf5a; }
.pg-rw { flex: none; text-align: right; min-width: 70px; } .pg-rw b { font: 400 24px/1 'Bebas Neue', 'Oswald', sans-serif; color: #ffd27a; letter-spacing: .04em; } .pg-rw small { font-size: 10px; letter-spacing: .2em; color: #9b9486; margin-left: 3px; } .pg-rw em { display: block; font-style: normal; font-size: 11px; letter-spacing: .1em; color: #b5ae9f; margin-top: 3px; }
.pg-bank { display: flex; align-items: center; gap: 8px; margin: 12px 0 0; color: #ffd27a; font-size: 14px; letter-spacing: .06em; } .pg-bank .ic { width: 18px; height: 18px; }
.pg-panel footer { flex: none; padding: 10px 26px 14px; border-top: 1px solid rgba(255,255,255,.08); display: flex; align-items: center; justify-content: space-between; gap: 10px; background: rgba(10,9,8,.96); }
.pg-note { font-size: 12px; letter-spacing: .14em; text-transform: uppercase; color: #8a8478; }
.pg-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; box-sizing: border-box; border: 1px solid rgba(255,255,255,.14); border-radius: 2px; background: linear-gradient(180deg, rgba(255,255,255,.05), rgba(255,255,255,.01)); color: #ece6d8; font: inherit; font-weight: 500; font-size: 13px; letter-spacing: .26em; text-transform: uppercase; padding: 10px 26px; cursor: pointer; touch-action: manipulation; }
.pg-btn .ic { width: 16px; height: 16px; } .pg-btn:hover:not(:disabled) { border-color: #c62a1e; color: #fff; background: linear-gradient(90deg, rgba(198,42,30,.32), rgba(198,42,30,.08)); }
.pg-btn.pri { border-color: rgba(198,42,30,.7); background: linear-gradient(90deg, rgba(198,42,30,.4), rgba(198,42,30,.12)); } .pg-btn.sm { padding: 8px 16px; font-size: 11.5px; letter-spacing: .18em; } .pg-btn:disabled { opacity: .4; cursor: default; }
.pg-res { --lc: #c9bfa8; display: inline-flex; align-items: center; gap: 10px; margin: 10px auto 2px; padding: 6px 16px 6px 8px; border: 1px solid color-mix(in srgb, var(--lc) 50%, transparent); background: color-mix(in srgb, var(--lc) 10%, #0e0c0b); border-radius: 2px; text-align: left; }
.pgResE { width: 40px; height: 40px; flex: none; } .pg-res b { display: block; font: 400 22px/1 'Bebas Neue', 'Oswald', sans-serif; letter-spacing: .06em; color: #ffd27a; } .pg-res small { font-size: 12px; letter-spacing: .08em; color: #c9c1b1; }
@media (max-width: 640px), (max-height: 500px) {
  .pg-panel header { padding: 10px 14px 8px; } .pg-panel h2 { font-size: 30px; } .pg-eye { font-size: 10px; } .pg-tabs { padding: 0 8px; } .pg-tabs button { padding: 8px 12px 7px; letter-spacing: .16em; font-size: 12px; }
  .pg-body { padding: 10px 12px 14px; } .pg-panel footer { padding: 6px 12px 8px; } .pg-btn { padding: 8px 18px; letter-spacing: .18em; } .pgHeroE { width: 80px; height: 80px; } .pg-hero { gap: 12px; } .pg-hero h3 { font-size: 30px; }
  .pg-sum { min-width: 0; } .pgSumE { width: 40px; height: 40px; } .pg-bar { width: 140px; } }
@media (max-height: 500px) {
  .pg-panel header { padding: 5px 14px 4px; flex-wrap: nowrap; } .pg-eye { display: none; } .pg-panel h2 { font-size: 24px; } .pg-panel::before { top: 8px; height: 26px; } .pg-sum small { display: none; } .pg-sum b { font-size: 13px; }
  .pg-tabs button { min-height: 38px; padding: 6px 12px 5px; } .pg-panel footer { padding: 4px 12px 5px; } .pg-btn { min-height: 38px; padding: 6px 16px; } .pg-hero p { margin-bottom: 8px; } .pg-stats { grid-template-columns: repeat(6, minmax(0, 1fr)); } .pg-st { padding: 6px 8px; column-gap: 6px; } .pg-st b { font-size: 20px; } .pg-st small { font-size: 9px; letter-spacing: .08em; } .pg-st .ic { width: 16px; height: 16px; }
  .pg-perk { padding: 6px 8px 6px 6px; margin-bottom: 5px; } .pg-perk .pgBd { width: 38px; height: 38px; } .pg-pt small { font-size: 11.5px; } .pg-pt .pg-nx { display: none; } .pg-plus { width: 44px; height: 44px; } .pg-li .pgArt { width: 64px; height: 48px; } .pg-lgrid { grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 6px; } }
@media (max-width: 420px) { .pg-sum > div { display: none; } .pg-hero { flex-direction: column; text-align: center; } .pg-acts { justify-content: center; } .pg-lgrid { grid-template-columns: repeat(3, minmax(0, 1fr)); } .pg-li .pgArt { width: 100%; max-width: 72px; height: auto; } .pg-rw { min-width: 56px; } .pg-dc .pgBd { width: 40px; height: 40px; } }
/* [design] the PROFILE panel wears the same corner brackets + grain as every menu; the XP pop never floats over a menu */
.pg-panel { background: var(--corners, none), var(--grain, none), radial-gradient(120% 50% at 50% 0%, rgba(198,42,30,.07), rgba(0,0,0,0) 60%), linear-gradient(165deg, rgba(29,26,24,.97), rgba(10,9,8,.98)) !important; box-shadow: 0 40px 120px rgba(0,0,0,.78), 0 0 0 1px rgba(0,0,0,.6), inset 0 1px 0 rgba(255,255,255,.05) !important; }
.pg-panel h2 { text-shadow: 0 2px 22px rgba(0,0,0,.65); }
.pg-btn, .pg-tabs button, .pg-plus, .pg-li { transition: background .18s, border-color .18s, color .18s, transform .1s, filter .18s; }
.pg-btn:active, .pg-plus:not(:disabled):active, .pg-li:not(:disabled):active { transform: scale(.97); filter: brightness(1.2); }
.pg-btn:focus-visible, .pg-tabs button:focus-visible, .pg-plus:focus-visible, .pg-li:focus-visible { outline: 2px solid #e6c170; outline-offset: 2px; }
body:has(:is(#result, #pause, #shop, #prog, #stats, #title).show) #pgPop { opacity: 0 !important; }
/* [design] perk trees read as trees: a link runs badge to badge down each column, lit where you've put points */
.pg-perk { position: relative; }
.pg-perk + .pg-perk::before { content: ''; position: absolute; left: 30px; top: -9px; width: 2px; height: 11px; background: color-mix(in srgb, var(--tc) 30%, rgba(255,255,255,.08)); }
.pg-perk.got + .pg-perk.got::before { background: var(--tc); box-shadow: 0 0 8px var(--tc); }
.pg-tree h3 + .pg-perk::before { content: ''; position: absolute; left: 30px; top: -11px; width: 2px; height: 11px; background: color-mix(in srgb, var(--tc) 45%, transparent); }
.pg-perk.got .pgBd { filter: drop-shadow(0 0 6px color-mix(in srgb, var(--tc) 55%, transparent)); }
.pg-pips i { transition: background .2s, box-shadow .2s; }
/* [design] the Daily tab: the panel shrinks to its content (was 60% empty) */
.pg-panel:has(.pg-dlist) { height: auto !important; }
.pg-li small { color: #a39d90; } .pg-pt small { color: #b9b0a3; }
/* [design] daily bars: deeper track, a lit striped fill, a glow at the tip */
.pg-pb { height: 7px !important; background: rgba(0,0,0,.45) !important; box-shadow: inset 0 1px 2px rgba(0,0,0,.6), 0 1px 0 rgba(255,255,255,.04); }
.pg-pb i { position: relative; min-width: 3px; background-image: repeating-linear-gradient(-45deg, rgba(255,255,255,.14) 0 6px, rgba(255,255,255,0) 6px 12px), linear-gradient(90deg, #a8701c, #f0b84a) !important; box-shadow: 0 0 10px rgba(240,184,74,.45); }
.pg-dc.done .pg-pb i { background-image: linear-gradient(90deg, #4f8a36, #8fd06a) !important; box-shadow: 0 0 10px rgba(143,208,106,.45); }
.pg-dc { transition: border-color .2s, background .2s; } .pg-dc:hover { background: rgba(255,255,255,.045); }
`;
  document.head.appendChild(s);
}

const api = { init, tick, addXP, level, points, rank, m, dress, wear, open, close, isOpen, addTitleButton, reset, levelOf, need, PERKS, COS, state: () => D, daily: () => daily(), _dProg: dProg };
export default api;
