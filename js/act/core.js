// ============================================================================================================
// js/act/core.js — ACTIVITIES: the shared system every "thing you can do" plugs into, and THE ONE-BUTTON CHOOSER.
//
// There is one use button (E / the USE button / tapping the prompt). Everything usable near you — doors, cupboards,
// people, cars, the shop, and every activity registered here — is a CANDIDATE { label, sub, go, at, key, bias }.
// choose() picks the one you POINT AT: the thing nearest the line from the camera through the cursor (desktop), the
// middle of the screen (touch), or the thing you TAPPED in the 3D view (touch). It gets a glow, its name goes in the
// prompt, and when two are really on top of each other E opens a little pick list (1 / 2 / 3, or tap) instead of
// guessing.
//
// Builders: don't edit this file — write your activities in your own module (common.js, maple.js, desert.js,
// prison.js, jungle.js, stadium.js, games.js, more.js). Each exports default function (A) { ... } and is called once
// at start-up with the API object A. See README.md in this folder.
// ============================================================================================================
import * as THREE from 'three';
import { aimBone, addTurn, clamp, lerp, smooth, wrapPi, dampAngle } from '../soldier.js';
import common from './common.js';
import maple from './maple.js';
import desert from './desert.js';
import prison from './prison.js';
import jungle from './jungle.js';
import stadium from './stadium.js';
import games from './games.js';
import more from './more.js';

const BUILDERS = [['common', common], ['maple', maple], ['desert', desert], ['prison', prison], ['jungle', jungle], ['stadium', stadium], ['games', games], ['more', more]];
import items from './items.js'; BUILDERS.push(['items', items]);   // [all] every single thing on a shelf / in a drawer (js/act/items.js)
import secrets from './secrets.js'; BUILDERS.push(['secrets', secrets]);   // [armor] the hidden swords and armour stashes (js/act/secrets.js)
import carry from './carry.js'; BUILDERS.push(['carry', carry]);   // [content] pick up, carry, put down, throw things (js/act/carry.js + js/carry.js)
import wardrobe from './wardrobe.js'; BUILDERS.push(['wardrobe', wardrobe]);   // [content] shoes off at the door, clothes (js/act/wardrobe.js)
import homelife from './homelife.js'; BUILDERS.push(['homelife', homelife]);   // [content] locks, fans, the bed, the armchair, games, the phone charger... (js/act/homelife.js)
import kitchen from './kitchen.js'; BUILDERS.push(['kitchen', kitchen]);   // [content] [life-kb] the burner, eggs, the table, the sink, toaster, trash (js/act/kitchen.js)
import bathroom from './bathroom.js'; BUILDERS.push(['bathroom', bathroom]);   // [content] [life-kb] wash your face, the toilet, steam, towel, hair dryer (js/act/bathroom.js)
import base from './base.js'; BUILDERS.push(['base', base]);   // [w9] generators, traps, floodlights, CB radio, solar, water filter (js/act/base.js + js/base.js)
import pets from './pets.js'; BUILDERS.push(['pets', pets]);   // [w9] house cats, hens + eggs, the cow / goats to milk, songbirds, the parrot (js/act/pets.js + js/pets.js)
import camp from './camp.js'; BUILDERS.push(['camp', camp]);   // [w9] survivor camps + traders: jobs, trade, the gate, the fire (js/act/camp.js + js/camp.js)
import outdoor from './outdoor.js'; BUILDERS.push(['outdoor', outdoor]);   // [w9] [content] fishing, gardening, foraging, campfire cooking, rain barrels (js/act/outdoor.js + js/outdoor.js)
import rides from './rides.js'; BUILDERS.push(['rides', rides]);   // [w9] skateboard, kick scooter, shopping cart, horse, armored truck, ride-on mower (js/act/rides.js + js/rides.js)
let E = null;            // the game: { scene, world, camera, G, C, Z, P(), SND, MP, toast, think, noise, later, ... }
const SPOTS = [];        // registered definitions
const BUILDS = [];       // [{ map, fn }] — run while the map is built (before it's merged and gridded)
const POSES = {};        // full-body poses by name
let INST = null, instWorld = null, dirty = true;   // live spot instances for this map
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const P = () => E && E.P();
const mapId = () => (E && E.world && E.world.mapId) || 'maple';
const online = () => !!(E && E.MP && E.MP.on && E.MP.on());

// ---------------------------------------------------------------- registering
// registerSpot({ id, map: 'maple' | ['maple','desert'] | '*', where, radius, label, sub, canUse, use, ... }) — see README
export function registerSpot(def) {
  if (!def || !def.id || typeof def.use !== 'function') { console.warn('[act] registerSpot needs { id, use }', def); return null; }
  def.map = def.map || '*'; def.radius = def.radius || 1.4;
  SPOTS.push(def); dirty = true; return def;
}
// registerKind('chair' | ['chair','sofa'], def) — one spot on EVERY object of that kind: the furniture records
// (world.furn: sofa chair toilet bed lamp sink basin shower stove microwave table bench) and containers of that kind
// (world.containers: fridge tv radio bench shelf ...). def.where (optional) can add more of your own.
export function registerKind(kinds, def) {
  const ks = Array.isArray(kinds) ? kinds : [kinds], extra = def.where;
  return registerSpot({ ...def, kinds: ks, where: (W, A) => [...findFurn(ks), ...findContainers(ks).map(c => ({ x: c.x, z: c.z, y: Math.min(1.2, Math.max(0.4, c.y || 0.8)), yaw: c.yaw || 0, floorY: c.floorY || 0, obj: null, c })), ...(typeof extra === 'function' ? extra(W, A) || [] : extra ? [].concat(extra) : [])] });
}
// onBuild(map | '*', fn(K, A)) — add your own things to the map while it's built: K is the map kit (world.kit — K.box,
// K.solid, K.inst, K.container, K.light ...: merged into the town like everything else, collision included)
export function onBuild(map, fn) { BUILDS.push({ map: map || '*', fn }); }
// registerPose('name', { eye, enter, exit, apply(S, e, Z, dt), start(Z), end(Z) }) — a full-body pose (see the built-ins)
export function registerPose(name, def) { POSES[name] = def; }

// ---------------------------------------------------------------- finders
function findFurn(kinds) { const W = E && E.world; return W && W.furn ? W.furn.filter(r => kinds.includes(r.kind)).map(r => ({ ...r, rec: r })) : []; }
function findContainers(kinds) { const W = E && E.world; return W ? W.containers.filter(c => kinds.includes(c.kind)) : []; }
// is (x, z) at least r metres from every usable thing (doors, containers, furniture, other spots)? (spread new things out)
export function spaceFree(x, z, r = 1.2, y = null) {
  const W = E && E.world; if (!W) return true;
  const far = (o, rr = r) => !o || Math.hypot(o.x - x, o.z - z) >= rr;
  for (const D of W.doors) if (!far(D, r + 0.4)) return false;   // (never in a doorway)
  for (const c of W.containers) if (!far(c) && (y == null || Math.abs((c.floorY || 0) - y) < 1.5)) return false;
  for (const f of W.furn || []) if (!far(f) && (y == null || Math.abs((f.floorY || 0) - y) < 1.5)) return false;
  for (const i of INST || []) if (!far(i)) return false;
  return true;
}
// the nearest free place round (x, z): tries rings out to maxR. Returns { x, z } or null
export function findFree(x, z, r = 1.2, maxR = 4, y = null) {
  const W = E && E.world;
  const ok = (qx, qz) => spaceFree(qx, qz, r, y) && (!W || !W.walkable || W.walkable(qx, qz));
  if (ok(x, z)) return { x, z };
  for (let R = 0.4; R <= maxR; R += 0.4) for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; const qx = x + Math.cos(a) * R, qz = z + Math.sin(a) * R; if (ok(qx, qz)) return { x: qx, z: qz }; }
  return null;
}
const SPC = { L: null, m: new Map() };   // [w9] find.spots cache
export const find = {
  furn: k => findFurn(Array.isArray(k) ? k : [k]),
  containers: k => findContainers(Array.isArray(k) ? k : [k]),
  doors: (f = null) => (E && E.world ? E.world.doors.filter(D => !f || f(D)) : []),
  houses: () => (E && E.world ? E.world.houses : []),
  benches: () => findFurn(['bench']),
  spots: id => { const L = INST || []; if (L !== SPC.L) { SPC.L = L; SPC.m.clear(); } let r = SPC.m.get(id || ''); if (!r) { r = L.filter(i => !id || i.def.id === id); SPC.m.set(id || '', r); } return r; },   /* [w9] integration: cached per instance list (several ticks ask every frame) */
};

// ---------------------------------------------------------------- the API every builder gets
const A = { THREE, registerSpot, registerKind, onBuild, registerPose, find, spaceFree, findFree, V, clamp, lerp, ease, wrapPi,
  get map() { return mapId(); }, get world() { return E && E.world; }, get G() { return E && E.G; }, get P() { return P(); }, get SND() { return E && E.SND; },
  get scene() { return E && E.scene; }, get camera() { return E && E.camera; }, get mp() { return online(); }, get touch() { return !!(E && E.TOUCH); },
  sound: (name, pos, opt) => playFile(name, pos, opt), toast: (...a) => E && E.toast(...a), think: (...a) => E && E.think(...a),
  refresh: () => { dirty = true; },   /* re-ask every spot where it is (secrets.js: a new run's seed) */
  noise: (p, r) => E && E.noise(p, r), buff: (n, s, eff) => buff(n, s, eff), minigame: (fn, opt) => minigame(fn, opt), tick: fn => TICKS.add(fn),
};

// ---------------------------------------------------------------- start-up (main.js load(), before the map is built)
export function init(env) {
  E = env;
  if (env.world) (env.world.onFinish ||= []).push(K => { const m = mapId(); for (const b of BUILDS) if (b.map === '*' || b.map === m || (Array.isArray(b.map) && b.map.includes(m))) { try { b.fn(K, A); } catch (e) { console.error('[act] onBuild', e); } } });
  for (const [n, f] of BUILDERS) { try { if (typeof f === 'function') f(A); } catch (e) { console.error('[act] ' + n + '.js', e); } }
  injectCSS(); listen();
  try { window.ZA_ACT = API; } catch { }
}

function instances() {
  const W = E && E.world;
  if (!W || !W.mapInfo) return [];
  if (INST && instWorld === W && !dirty) return INST;
  INST = []; instWorld = W; dirty = false;
  const m = mapId();
  for (const def of SPOTS) {
    if (!(def.map === '*' || def.map === m || (Array.isArray(def.map) && def.map.includes(m)))) continue;
    let list = [];
    try { list = typeof def.where === 'function' ? def.where(W, A) || [] : def.where ? [].concat(def.where) : []; } catch (e) { console.error('[act] where ' + def.id, e); }
    list.forEach((p, i) => { if (p && isFinite(p.x) && isFinite(p.z)) INST.push({ def, i, x: p.x, z: p.z, y: p.y ?? 0.9, yaw: p.yaw ?? 0, floorY: p.floorY ?? 0, obj: p.obj || null, rec: p.rec || p, c: p.c || null, state: {}, id: def.id + ':' + i }); });
  }
  return INST;
}

// ---------------------------------------------------------------- candidates from the activities
const eyeV = V(), toV = V();
function losTo(x, y, z, fy) {
  const S = P().s; eyeV.set(S.pos.x, (S.gy || 0) + 1.15, S.pos.z);
  const dx = S.pos.x - x, dz = S.pos.z - z, L = Math.hypot(dx, dz) || 1, k = Math.min(0.25, L * 0.5);
  toV.set(x + dx / L * k, Math.max(y, fy + 0.45), z + dz / L * k);
  return E.world.los(eyeV, toV);
}
// the same house and the same room (never through a window from the garden, nor through a wall from the next room)
function roomOf(H, x, z) {
  if (!H || !H.rooms || !H.rooms.length) return -1;
  const c = Math.cos(H.yaw), s = Math.sin(H.yaw), fl = H.flip || 1, dx = x - H.x, dz = z - H.z, lx = (dx * c - dz * s) * fl, lz = dx * s + dz * c;
  for (let i = 0; i < H.rooms.length; i++) { const r = H.rooms[i]; if (lx >= r[0] - 0.05 && lx <= r[2] + 0.05 && lz >= r[1] - 0.05 && lz <= r[3] + 0.05) return i; }
  return -1;
}
function sameSpace(px, pz, py, x, z, y) {
  const W = E.world; if (!W.houseAt) return true;
  const a = W.houseAt(px, pz, py + 0.5), b = W.houseAt(x, z, y + 0.3);
  if (a !== b) { const L = Math.hypot(x - px, z - pz) || 1; return W.houseAt(px + (x - px) / L * 0.4, pz + (z - pz) / L * 0.4, py + 0.5) === b; }   // (in the doorway)
  if (!a) return true;
  const rb = roomOf(a, x, z), ra = roomOf(a, px, pz); if (ra < 0 || rb < 0 || ra === rb) return true;
  const L = Math.hypot(x - px, z - pz) || 1; return roomOf(a, px + (x - px) / L * 0.4, pz + (z - pz) / L * 0.4) === rb;
}
function ctxText(v, ctx) { return typeof v === 'function' ? v(ctx) : v; }
// main.js contextCands(): adds the activities in reach to the candidate list
const driving = () => { const D = (E && E.DRIVE) || (window.ZA && window.ZA.DRIVE); return !!(D && D.active && D.active()); };   // [mob] (E has no DRIVE: window.ZA's)
export function contextAt(px, pz, yaw, out = []) {
  if (!E || PZ || driving()) return out;   // [mob] at the wheel: no activity spots (USE / EXIT only gets you out)
  const Pl = P(); if (!Pl || !Pl.alive) return out;
  const gy = Pl.s.gy || 0;
  for (const I of instances()) {
    const R = I.def.radius; if (Math.abs(I.x - px) > R || Math.abs(I.z - pz) > R) continue;
    const d = Math.hypot(I.x - px, I.z - pz); if (d > R) continue;
    if (Math.abs(gy - I.floorY) > 1.4) continue;
    if (I.c && I.c.hidden) continue;
    const ctx = makeCtx(I);
    let ok = true; if (I.def.canUse) { try { ok = I.def.canUse(E.G, Pl, ctx); } catch (e) { console.error('[act] canUse ' + I.def.id, e); ok = false; } }
    if (ok === false || ok == null) continue;
    if (I.def.los !== false && (!sameSpace(px, pz, gy, I.x, I.z, I.floorY) || !losTo(I.x, I.floorY + I.y, I.z, I.floorY))) continue;
    const label = ctxText(I.def.label, ctx) || I.def.id, sub = typeof ok === 'string' ? ok : ctxText(I.def.sub, ctx) || '';
    out.push({ label, sub, at: { x: I.x, y: I.floorY + I.y, z: I.z }, key: I, bias: ((typeof I.def.bias === 'function' ? I.def.bias(ctx) : I.def.bias) || 0) + ((I.rec && I.rec.actBias) || 0) /* [mob] a record's own bias */, obj: I.obj,   /* [act-i] bias can be ctx => radians */
      go: typeof ok === 'string' ? () => E.think(ok, 2.5) : () => runUse(I) });
  }
  return out;
}
function runUse(I) {
  const ctx = makeCtx(I);
  try { I.def.use(ctx); } catch (e) { console.error('[act] use ' + I.def.id, e); }
  try { if (E.STATS && E.STATS.event) E.STATS.event('activity', { id: I.def.id }); } catch { }
}

// ---------------------------------------------------------------- THE CHOOSER
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), cV = V();
let lastKey = null, lastCands = [], pinnedKey = null, pinnedT = 0, chooseFrame = -1, frameN = 0, curBest = null, chooseT = 0;
const AMBIG = 0.175, AMBIG_GAP = 0.04;   // [all-i] both within ~10° of the aim and within ~2.3° of each other (by score: a bias that wins the tie also stops the question): ask
function aimRay(sx = null, sy = null) {
  const G = E.G, cam = E.camera;
  if (sx != null) ndc.set(sx / innerWidth * 2 - 1, -(sy / innerHeight) * 2 + 1);
  else if (G.scoped || E.TOUCH || !G.mouse || G.mouse.x == null) ndc.set(0, 0);
  else ndc.set(G.mouse.x / innerWidth * 2 - 1, -(G.mouse.y / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, cam); return ray.ray;
}
function angleTo(r, at) { cV.set(at.x, at.y, at.z).sub(r.origin); const L = cV.length() || 1; return Math.acos(clamp(cV.dot(r.direction) / L, -1, 1)); }
export function pinned(key) { return pinnedKey === key && performance.now() < pinnedT; }
// cands → the one thing E does now (or null). main.js context() calls this every frame (the prompt) and on E.
export function choose(cands) {
  if (!E) return cands[0] || null;
  chooseFrame = frameN; chooseT = performance.now();
  if (PZ) { curBest = null; return posedPrompt(); }
  if (PICK) { curBest = null; return null; }   // (the pick list is the prompt now)
  if (driving()) { lastCands = []; curBest = null; return null; }   // [mob] driving: nothing to choose (no tap-select either)
  lastCands = cands;
  if (!cands.length) { curBest = null; return null; }
  const r = aimRay(), S = P().s, now = performance.now();
  for (const c of cands) c.ang = angleTo(r, c.at);
  // [act-i] a tapped pick lets go as soon as you clearly aim at something else (> ~8° closer to the aim)
  if (pinnedKey && now < pinnedT) { const pc = cands.find(c => c.key === pinnedKey); if (pc && cands.some(c => c !== pc && c.ang < pc.ang - 0.14 && c.ang < AMBIG)) pinnedKey = null; }
  for (const c of cands) {
    const d = Math.hypot(c.at.x - S.pos.x, c.at.z - S.pos.z);
    c.score = c.ang + d * 0.05 + (c.bias || 0) - (c.key === lastKey ? 0.03 : 0) - (pinnedKey === c.key && now < pinnedT ? 10 : 0);
  }
  cands.sort((a, b) => a.score - b.score);
  const best = cands[0];
  lastKey = best.key; curBest = best;
  const near = cands.filter(c => c.ang < AMBIG && c.ang - best.ang < AMBIG_GAP && c.score - best.score < AMBIG_GAP && !(pinnedKey === c.key && now < pinnedT));   // [all-i]
  const ambiguous = !(pinnedKey === best.key && now < pinnedT) && best.ang < AMBIG && near.length > 1;
  if (!ambiguous) return best;
  const list = near.slice(0, 4);
  return { ...best, sub: (best.sub ? best.sub + ' · ' : '') + (E.TOUCH ? `${list.length} things here — tap USE to choose` : `${list.length} things here — E to choose`), go: () => openPick(list) };
}

// ---------------------------------------------------------------- the outline: a soft ring on what E would use
let marker = null, glowObj = null, glowMats = null;
function makeMarker() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
  const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64); rg.addColorStop(0, 'rgba(255,232,170,0.55)'); rg.addColorStop(0.35, 'rgba(255,214,130,0.18)'); rg.addColorStop(1, 'rgba(255,200,110,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(255,236,190,0.95)'; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 40, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(40,24,0,0.35)'; g.lineWidth = 2; g.beginPath(); g.arc(64, 64, 45, 0, Math.PI * 2); g.stroke();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
  m.renderOrder = 999; m.scale.setScalar(0.26); m.visible = false; m.frustumCulled = false;
  E.scene.add(m); return m;
}
function glowOn(obj) {
  if (glowObj === obj) return; glowOff(); if (!obj || (obj.userData && obj.userData.noGlow)) return;   /* [integ] noGlow: the wardrobe's shoes (a cloned material there crashed WebKit) */
  const mats = []; let n = 0;
  obj.traverse(o => { if (!o.isMesh || n > 40 || !o.material || Array.isArray(o.material) || !('emissive' in o.material) || o.userData.noGlow || o.isSkinnedMesh || (o.parent && o.parent.isBone)) return; n++;
    const m = o.material.clone(); m.emissive = (m.emissive ? m.emissive.clone() : new THREE.Color()).lerp(new THREE.Color(0xfff2d8), 0.22); m.emissiveIntensity = Math.max(0.18, m.emissiveIntensity || 0);
    mats.push([o, o.material]); o.material = m; });
  glowObj = obj; glowMats = mats;
}
function glowOff() { if (glowMats) for (const [o, m] of glowMats) { const g = o.material; o.material = m; if (g && g !== m) g.dispose(); } glowObj = null; glowMats = null; }
function updateMarker() {
  if (!marker) marker = makeMarker();
  const G = E.G, show = curBest && (chooseFrame >= frameN - 1 || performance.now() - chooseT < 250) &&   /* [all-i] (choose() runs on the 0.1 s HUD tick: no strobing) */ G.state === 'play' && !PZ && !G.search && !(E.save && E.save.noOutline);
  if (PICK && G.state === 'play') { marker.visible = false; const c = PICK.list[PICK.hi]; glowOn((c && c.obj) || null); return; }   // [all-i] the pick list: the row you're on glows on the object (no yellow circles)
  if (!show) { marker.visible = false; glowOff(); return; }
  const at = curBest.at; marker.visible = false; marker.position.set(at.x, at.y, at.z);   // [act] no floating circle (the user disliked it): the object glows softly and its name shows in the prompt
  const d = E.camera.position.distanceTo(marker.position);
  marker.scale.setScalar(clamp(d * 0.075, 0.14, 0.42) * (1 + Math.sin(performance.now() / 260) * 0.06));
  glowOn(curBest.obj || null);
}

// ---------------------------------------------------------------- the pick list (two things on top of each other)
let PICK = null;
function openPick(list) {
  closePick();
  const S = P().s, el = document.createElement('div'); el.id = 'actPick';
  el.innerHTML = `<div class="hd">${E.TOUCH ? 'Tap the one you mean' : 'Which one? Press a number'}</div>` + list.map((c, i) => `<button data-i="${i}"><b>${i + 1}</b><span>${c.label}${c.sub ? `<em>${c.sub}</em>` : ''}</span></button>`).join('') + `<button data-i="-1" class="x"><b>${E.TOUCH ? '✕' : 'Esc'}</b><span>Never mind</span></button>`;   // [design] no Esc key on a touch screen
  document.body.appendChild(el);
  const badges = [];   // [all-i] no numbered yellow circles on the objects (the user disliked them): the hovered row glows its object softly instead
  const pickI = i => { const L = PICK && PICK.list; closePick(); if (i >= 0 && L && L[i]) { lastKey = L[i].key; pinnedKey = L[i].key; pinnedT = performance.now() + 2500; L[i].go(); } };
  const onTap = e => { const t = e.target.closest && e.target.closest('[data-i]'); if (!t) return; e.preventDefault(); e.stopPropagation(); pickI(+t.dataset.i); };
  el.addEventListener('click', onTap); el.addEventListener('touchend', onTap, { passive: false });
  const onHov = e => { const t = e.target.closest && e.target.closest('[data-i]'); if (t && PICK && +t.dataset.i >= 0) PICK.hi = +t.dataset.i; };
  el.addEventListener('mouseover', onHov); el.addEventListener('touchstart', onHov, { passive: true });
  PICK = { list, el, badges, t: 0, x: S.pos.x, z: S.pos.z, pickI, hi: 0 };
}
function closePick() { if (!PICK) return; PICK.el.remove(); for (const b of PICK.badges) b.remove(); PICK = null; }
const pV = V();
function updatePick(dt) {
  if (!PICK) return;
  const S = P() && P().s; PICK.t += dt;
  if (!S || E.G.state !== 'play' || PICK.t > 10 || Math.hypot(S.pos.x - PICK.x, S.pos.z - PICK.z) > 0.9 || E.G.grabbedBy) { closePick(); return; }
  // [all-i] (no badges to place any more)
}

// ---------------------------------------------------------------- input: the pick list's keys, the mini game's keys, tap-to-select
function listen() {
  addEventListener('keydown', e => {
    if (MG) { if (e.code === 'Escape') { MG.close(null); } else for (const f of MG.keys) { try { f(e.code, true, e); } catch (err) { console.error(err); } } e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (!PICK) return;
    const n = { Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Numpad1: 1, Numpad2: 2, Numpad3: 3, Numpad4: 4 }[e.code];
    if (n) { PICK.pickI(n - 1); e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (e.code === 'Escape') { closePick(); e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (e.code === 'KeyE' && !e.repeat) { PICK.pickI(0); e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  addEventListener('keyup', e => { if (!MG) return; for (const f of MG.keys) { try { f(e.code, false, e); } catch (err) { console.error(err); } } e.stopImmediatePropagation(); }, true);
  // touch: a quick tap (no drag) on the 3D view picks the usable thing under your finger; tap it again to use it
  const T0 = new Map();
  document.addEventListener('touchstart', e => { for (const t of e.changedTouches) if (t.target && t.target.id === 'tcZone') T0.set(t.identifier, { x: t.clientX, y: t.clientY, t: performance.now() }); }, { passive: true, capture: true });
  document.addEventListener('touchend', e => {
    for (const t of e.changedTouches) {
      const s = T0.get(t.identifier); T0.delete(t.identifier); if (!s) continue;
      if (performance.now() - s.t > 320 || Math.hypot(t.clientX - s.x, t.clientY - s.y) > 14) continue;
      // [act-i] (also on the move stick's side: a quick tap without a drag never moved you; it only selects if something usable is under it)
      tapSelect(t.clientX, t.clientY);
    }
  }, { passive: true, capture: true });
}
// (also ZA_ACT.tap(x, y) for tests and for a mouse on a touch build)
export function tapHit(x, y) {   // [act-i] the usable thing under a screen point (or null): touch.js asks before the prompt takes a tap
  if (!E || E.G.state !== 'play' || PZ || PICK || !lastCands.length) return null;
  const r = aimRay(x, y); let best = null, ba = 0.2;
  for (const c of lastCands) { const a = angleTo(r, c.at); if (a < ba) { ba = a; best = c; } }
  return best;
}
export function tapSelect(x, y) {
  const best = tapHit(x, y);
  if (!best) return null;
  if (pinnedKey === best.key && performance.now() < pinnedT) { pinnedKey = null; best.go(); return best; }   // tapped it again: use it
  pinnedKey = best.key; pinnedT = performance.now() + 4000; lastKey = best.key;
  return best;
}

// ---------------------------------------------------------------- POSES (sit, lie, crouch, lean, hang, stand)
let PZ = null;   // the pose you're in: { name, def, opt, w, t, phase, ... }
const fw = V(), lf = V(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), qT = new THREE.Quaternion(), eT = new THREE.Euler();
const bodyAxes = yaw => { fw.set(Math.sin(yaw), 0, Math.cos(yaw)); lf.set(Math.cos(yaw), 0, -Math.sin(yaw)); };
function hipsTo(S, target, e) {
  const Hp = S.B.Hips; if (!Hp) return;
  Hp.getWorldPosition(v1); v2.lerpVectors(v1, target, e);
  Hp.parent.updateWorldMatrix(true, false); Hp.parent.worldToLocal(v2); Hp.position.copy(v2);
}
function seatedLegs(S, e, spread = 0.12, knee = 0.12) {
  const B = S.B;
  for (const sd of [1, -1]) {
    const N = sd > 0 ? 'Right' : 'Left', th = B[N + 'UpLeg'], kn = B[N + 'Leg'], ft = B[N + 'Foot'], toe = B[N + 'ToeBase'];
    if (!th || !kn || !ft) continue;
    v3.copy(fw).addScaledVector(UP, -0.08).addScaledVector(lf, -sd * spread); aimBone(th, kn, v3, e, true);
    v3.copy(UP).multiplyScalar(-1).addScaledVector(fw, knee).addScaledVector(lf, -sd * 0.04); aimBone(kn, ft, v3, e, true);
    if (toe) aimBone(ft, toe, v3.copy(fw).addScaledVector(UP, -0.18), e, true);
  }
}
function handsOnThighs(S, e, curl = 0.35) {
  const B = S.B;
  for (const sd of [1, -1]) {
    if (HANDS.has(sd)) continue;
    const kn = B[sd > 0 ? 'RightLeg' : 'LeftLeg']; if (!kn) continue;
    kn.getWorldPosition(v4).addScaledVector(fw, -0.13).addScaledVector(UP, 0.07).addScaledVector(lf, sd * 0.02);
    const f = v2.copy(fw).addScaledVector(UP, -0.35).addScaledVector(lf, sd * 0.15).normalize(), s = v3.copy(lf).multiplyScalar(-sd);
    S.reach(sd, { p: v4, f, s, curl, blend: true }, e * 0.9);
  }
}
registerPose('sit', {
  enter: 0.75, exit: 0.5,
  // Z.at: { x, z, y: seat top above floorY, yaw (the way you face), floorY }
  pivot(Z) { bodyAxes(Z.at.yaw); return { x: Z.at.x + fw.x * 0.22, z: Z.at.z + fw.z * 0.22 }; },
  apply(S, e, Z) {
    bodyAxes(Z.yaw);
    v4.set(Z.at.x - fw.x * 0.03, Z.at.floorY + Z.at.y + 0.1, Z.at.z - fw.z * 0.03);
    hipsTo(S, v4, e);
    seatedLegs(S, e, Z.opt.spread ?? 0.12);
    addTurn(S.B.Spine, lf, (Z.opt.slump ?? 0.06) * e);
    if (Z.opt.hands !== 'free') handsOnThighs(S, e);
  },
});
registerPose('lie', {
  enter: 1.1, exit: 0.8,
  // Z.at: { x, z (the middle of the bed), y: top of the mattress, yaw: the way your HEAD lies, floorY }
  pivot(Z) { return { x: Z.at.x, z: Z.at.z }; },
  start(Z) { const S = Z.S; S.B.Hips.getWorldPosition(v1); Z.hip0 = { x: v1.x - S.pos.x, y: v1.y - (S.gy || 0), z: v1.z - S.pos.z }; },
  apply(S, e, Z) {
    const h = Z.at.yaw; bodyAxes(h);
    const tilt = -Math.PI / 2 * ease(e * 1.15), bodyYaw = lerpAngle(Z.yaw0, h + Math.PI, ease(Math.min(1, e * 2)));   // (turn your back to the bed, then lie back)
    eT.set(tilt, bodyYaw, 0, 'YXZ'); S.pivot.quaternion.setFromEuler(eT);
    // the hips go from where they stood to the middle of the bed, a hand-width toward the foot, on the mattress
    const hx = lerp(Z.sx + Z.hip0.x, Z.at.x - fw.x * 0.15, e), hz = lerp(Z.sz + Z.hip0.z, Z.at.z - fw.z * 0.15, e), hy = lerp(Z.at.floorY + Z.hip0.y, Z.at.floorY + Z.at.y + 0.07, e);   // [act-i] down on the mattress (the pack's off)
    v1.set(0, Z.hip0.y, 0).applyQuaternion(S.pivot.quaternion);
    S.pivot.position.set(hx - v1.x, hy - v1.y, hz - v1.z);
    S.pivot.updateMatrixWorld(true);
    // the head up on the pillow a little, the knees soft
    v2.set(Math.cos(bodyYaw), 0, -Math.sin(bodyYaw)); addTurn(S.B.Neck, v2, 0.25 * e);
    for (const N of ['Left', 'Right']) { addTurn(S.B[N + 'UpLeg'], v2, (N === 'Left' ? 0.16 : 0.08) * e); addTurn(S.B[N + 'Leg'], v2, -(N === 'Left' ? 0.34 : 0.18) * e); }   // [act-i] knees soft, the feet down on the bed
  },
});
registerPose('crouch', {   // down on a knee to use something low (a cupboard under the sink, a mailbox flap, a campfire)
  enter: 0.45, exit: 0.4, eye: 0.6,
  start(Z) { Z.S.play('Fixing_Kneeling', { loop: true, fade: 0.3 }); },
  end(Z) { Z.S.stopAct(0.3); },
  apply() { },
});
registerPose('lean', {   // leaning in over a counter / a sink / a table, both hands free for ctx.hands()
  enter: 0.45, exit: 0.4,
  apply(S, e, Z) { bodyAxes(Z.yaw); addTurn(S.B.Spine, lf, (Z.opt.bend ?? 0.32) * e); addTurn(S.B.Spine1, lf, (Z.opt.bend ?? 0.32) * 0.4 * e); addTurn(S.B.Neck, lf, -0.12 * e); },
});
registerPose('hang', {   // hands up on a bar (pull-ups, monkey bars, a ledge): Z.opt.bar = [leftPoint, rightPoint]; handle.lift 0..1 pulls you up
  enter: 0.5, exit: 0.45,
  apply(S, e, Z) {
    bodyAxes(Z.yaw);
    const lift = (Z.lift || 0) * (Z.opt.liftH ?? 0.45);
    S.pivot.position.y = (Z.at.floorY || 0) + lift * e + (Z.opt.hangY ?? 0.05) * e; S.pivot.updateMatrixWorld(true);
    const bar = Z.opt.bar; if (!bar) return;
    for (const sd of [1, -1]) { const p = bar[sd > 0 ? 1 : 0]; v4.set(p.x, p.y, p.z); S.reach(sd, { p: v4, f: v2.copy(UP).addScaledVector(fw, 0.2).normalize(), s: v3.copy(lf).multiplyScalar(-sd), curl: 1, blend: true }, e); }
  },
});
registerPose('stand', { enter: 0.35, exit: 0.25, apply() { } });   // just stay put, facing it (an arcade cabinet, the piano, a grill)
function lerpAngle(a, b, k) { return a + wrapPi(b - a) * k; }

// enter a pose. opt: { at: { x, z, y, yaw, floorY }, stand: { x, z } (where you get up to), prompt: () => ({label, sub, go})
// (what E does meanwhile; default "Get up"), onLeave(why), update(dt, handle), keepOnHit, eye (camera drop) ...}
function startPose(name, opt = {}, inst = null) {
  const def = POSES[name]; if (!def) { console.warn('[act] no pose ' + name); return null; }
  const Pl = P(), S = Pl.s;
  if (PZ) endPose(true);
  closePick();
  const at = { x: S.pos.x, z: S.pos.z, y: 0.9, yaw: S.yaw, floorY: S.gy || 0, ...(inst ? { x: inst.x, z: inst.z, y: inst.y, yaw: inst.yaw, floorY: inst.floorY } : {}), ...(opt.at || {}) };
  bodyAxes(at.yaw);
  const piv = opt.pivot || (def.pivot ? def.pivot({ at, opt }) : { x: at.x - fw.x * (opt.back ?? 0.45), z: at.z - fw.z * (opt.back ?? 0.45) });
  const stand = opt.stand || { x: S.pos.x, z: S.pos.z };
  const Z = PZ = { name, def, opt, inst, at, piv, stand, S, w: 0, t: 0, phase: 'in', sx: S.pos.x, sz: S.pos.z, yaw0: S.yaw, yaw: at.yaw, hp: Pl.hp, lift: 0 };
  Z.yaw = name === 'lie' ? at.yaw + Math.PI : at.yaw;
  if (E.G.search) E.G.search = null;
  S.vel.set(0, 0, 0);
  if (def.start) def.start(Z);
  const handle = Z.handle = { get w() { return Z.w; }, get phase() { return Z.phase; }, set lift(v) { Z.lift = v; }, get lift() { return Z.lift; }, opt, leave: why => leave(why || 'code'), get on() { return PZ === Z; } };
  return handle;
}
export function leave(why = 'move') {
  if (!PZ || PZ.phase === 'out') return;
  PZ.phase = 'out'; PZ.why = why; PZ.wOut = PZ.w;
  if (PZ.opt.onLeave) { try { PZ.opt.onLeave(why); } catch (e) { console.error(e); } }
}
function endPose(snap = false) {
  const Z = PZ; if (!Z) return;
  PZ = null;
  const S = Z.S;
  if (Z.def.end) Z.def.end(Z);
  if (Z.phase !== 'out' && Z.opt.onLeave) { try { Z.opt.onLeave('cut'); } catch (e) { console.error(e); } }
  S.pivot.rotation.set(0, S.yaw, 0);
  if (snap || Z.phase === 'out') { S.pos.x = Z.stand.x; S.pos.z = Z.stand.z; }
  HANDS.clear();
}
export const holding = () => !!PZ;
export const posed = () => PZ ? PZ.name : null;
// how far the camera drops while posed (main.js: no eye-height measuring meanwhile)
export function eyeDrop() { return PZ ? Math.max(0.01, PZ.w) : 0; }
// main.js updateCamera(): the camera pivot follows your head down onto the seat / the bed
export function cam(tgt) {
  if (!PZ || !PZ.S.B.Head) return;
  const e = ease(PZ.w); PZ.S.B.Head.getWorldPosition(v1);
  tgt.x = lerp(tgt.x, v1.x, e); tgt.z = lerp(tgt.z, v1.z, e); tgt.y = lerp(tgt.y, v1.y + 0.02, e);
}
function posedPrompt() {
  const Z = PZ; if (Z.phase === 'out') return null;
  const p = Z.opt.prompt ? Z.opt.prompt(Z.handle) : null;
  if (p) return { at: { x: Z.at.x, y: Z.at.floorY + Z.at.y, z: Z.at.z }, key: 'posed', ...p };
  const lbl = { sit: 'Get up', lie: 'Get up', crouch: 'Stand up', hang: 'Let go', lean: 'Step back', stand: 'Step away' }[Z.name] || 'Get up';
  return { label: Z.opt.leaveLabel || lbl, sub: Z.opt.sub || (E.TOUCH ? 'or just move' : 'or just walk off'), at: { x: Z.at.x, y: Z.at.floorY + Z.at.y, z: Z.at.z }, key: 'posed', go: () => leave('use') };
}
function updatePose(dt) {
  const Z = PZ; if (!Z) return;
  const G = E.G, Pl = P(), S = Z.S;
  if (!Pl || Pl.s !== S || !Pl.alive || G.grabbedBy || !['play', 'bag', 'phone', 'note', 'minigame', 'shop'].includes(G.state) || driving()) { endPose(true); return; }   // [mob] (E.DRIVE never existed: window.ZA's)
  if (Pl.hp < Z.hp - 0.5 && !Z.opt.keepOnHit) leave('hurt');
  Z.hp = Pl.hp; Z.t += dt;
  const enter = Z.opt.enter ?? Z.def.enter ?? 0.6, exit = Z.opt.exit ?? Z.def.exit ?? 0.45;
  if (Z.phase === 'in') { Z.w = Math.min(1, Z.w + dt / enter); if (Z.w >= 1) Z.phase = 'on'; }
  else if (Z.phase === 'out') { Z.w = Math.max(0, Z.w - dt / exit); if (Z.w <= 0) { endPose(false); return; } }
  if (Z.opt.update) { try { Z.opt.update(dt, Z.handle); } catch (e) { console.error(e); } }
  // where you are: slid from where you stood to the pose's spot (and back to where you get up to)
  const k = ease(Z.phase === 'out' ? Z.w : Math.min(1, Z.t / Math.max(0.2, enter * 0.55)));
  const ox = Z.phase === 'out' ? Z.stand.x : Z.sx, oz = Z.phase === 'out' ? Z.stand.z : Z.sz;
  S.pos.x = lerp(ox, Z.piv.x, k); S.pos.z = lerp(oz, Z.piv.z, k);
  const y = lerpAngle(Z.yaw0, Z.yaw, ease(Math.min(1, Z.t / Math.max(0.2, enter * 0.5))));
  if (Z.name !== 'lie') { S.yaw = S.aimYaw = S.moveA = y; S.pivot.rotation.set(0, y, 0); }
  S.vel.set(0, 0, 0); S.speed = 0;
  S.pivot.updateMatrixWorld(true);
  try { Z.def.apply(S, ease(Z.w), Z, dt); } catch (e) { console.error('[act] pose ' + Z.name, e); }
}

// ---------------------------------------------------------------- HANDS: a hand to a point (a switch, a lever, a handle)
// ctx.hands(side, target, { inT, hold, out, curl }) — side 1 right, -1 left, 0 both (±0.18 m apart); target: a Vector3 /
// {x,y,z} / fn(out) → true. hold: seconds (Infinity: until the pose ends or hands(side, null)).
const HANDS = {
  list: [],
  has(sd) { return this.list.some(h => h.side === sd); },
  clear() { this.list.length = 0; },
  add(side, target, o = {}) {
    if (side === 0) { this.add(1, target, { ...o, off: 0.09 }); this.add(-1, target, { ...o, off: -0.09 }); return; }
    this.list = this.list.filter(h => h.side !== side);
    if (target == null) return;
    const get = typeof target === 'function' ? target : out => { out.set(target.x, target.y, target.z); return true; };
    this.list.push({ side, get, inT: o.inT ?? 0.3, hold: o.hold ?? 0.5, out: o.out ?? 0.3, curl: o.curl ?? 0.85, off: o.off || 0, t: 0, p: V(), f: V(), s: V() });
  },
  update(dt) {
    const Pl = P(); if (!Pl || !Pl.alive) { this.clear(); return; }
    const S = Pl.s;
    this.list = this.list.filter(R => {
      R.t += dt; const end = R.inT + R.hold + R.out; if (R.t >= end) return false;
      if (!R.get(R.p)) return false;
      bodyAxes(S.yaw); R.p.addScaledVector(lf, -R.off);
      const k = R.t < R.inT ? smooth(0, R.inT, R.t) : R.t < R.inT + R.hold ? 1 : 1 - smooth(R.inT + R.hold, end, R.t);
      const sh = S.B[R.side > 0 ? 'RightArm' : 'LeftArm'].getWorldPosition(v1);
      R.f.subVectors(R.p, sh); R.f.y *= 0.4; R.f.normalize();
      R.s.crossVectors(R.f, UP).normalize().multiplyScalar(R.side);
      S.reach(R.side, { p: R.p, f: R.f, s: R.s, curl: R.curl, blend: true }, k * 0.95);
      return true;
    });
  },
};

// ---------------------------------------------------------------- sound files (real recordings in web/sounds/...)
// ctx.sound('act/flush', pos, { n: 2 }) plays sounds/act/flush_0.mp3 or flush_1.mp3 (n variants; without n the exact
// file sounds/act/flush.mp3). Paths are under web/sounds/. opt: { gain, rate, loop, ref (metres at full volume), delay }.
// Returns { stop(fade) }. Music/synth/the game's own sounds: ctx.SND.* (js/audio.js) as usual.
const BUF = new Map();
function loadBuf(url) {
  if (BUF.has(url)) return BUF.get(url);
  const r = E.SND.raw && E.SND.raw(); if (!r) return Promise.resolve(null);
  const pr = fetch(url).then(x => { if (!x.ok) throw new Error(url + ' ' + x.status); return x.arrayBuffer(); }).then(b => new Promise((res, rej) => r.ctx.decodeAudioData(b, res, rej))).catch(e => { console.warn('[act] sound', e && e.message); BUF.delete(url); return null; });
  BUF.set(url, pr); return pr;
}
function playFile(name, pos = null, opt = {}) {
  const h = { src: null, g: null, stopped: false, stop(f = 0.25) { this.stopped = true; if (!this.src) return; try { const t = this.g.context.currentTime; this.g.gain.setTargetAtTime(0, t, Math.max(0.01, f / 3)); this.src.stop(t + f + 0.05); } catch { } } };
  if (!E || !E.SND.raw || !E.SND.raw()) return h;
  const file = opt.n ? `${name}_${Math.floor(Math.random() * opt.n)}` : name;
  const url = 'sounds/' + file + (/\.(mp3|ogg|wav|m4a)$/.test(file) ? '' : '.mp3');
  loadBuf(url).then(buf => {
    if (!buf || h.stopped) return;
    const { ctx, out } = E.SND.raw();
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = !!opt.loop; s.playbackRate.value = (opt.rate || 1) * (1 + (Math.random() - 0.5) * (opt.vary ?? 0.06));
    const g = ctx.createGain(); g.gain.value = opt.gain ?? 1;
    let node = g;
    if (pos) { const pn = ctx.createPanner(); pn.panningModel = 'equalpower'; pn.distanceModel = 'inverse'; pn.refDistance = opt.ref || 2.5; pn.rolloffFactor = 1.1; pn.maxDistance = 200;
      if (pn.positionX) { pn.positionX.value = pos.x; pn.positionY.value = pos.y || 1; pn.positionZ.value = pos.z; } else pn.setPosition(pos.x, pos.y || 1, pos.z); g.connect(pn); node = pn; }
    s.connect(g); node.connect(out); s.start(ctx.currentTime + (opt.delay || 0) + 0.01);
    h.src = s; h.g = g;
  });
  return h;
}

// ---------------------------------------------------------------- BUFFS: timed boosts shown in the HUD
// ctx.buff('pumped', 90, { label: 'Pumped', icon: '💪'?, stamina: 6 /s, heal: 0.5 hp/s, strength: 1.25, speed: 1.1, noWinded: true, tick(dt) })
const BUFFS = new Map();
function buff(name, secs, eff = {}) { const b = BUFFS.get(name); if (b) { b.t = Math.max(b.t, secs); b.dur = Math.max(b.dur, secs); b.eff = { ...b.eff, ...eff }; } else BUFFS.set(name, { name, t: secs, dur: secs, eff }); renderBuffs(true); }
export function mul(kind) { let m = 1; for (const b of BUFFS.values()) if (b.eff[kind] != null) m *= b.eff[kind]; return m; }
let buffEl = null, buffT = 0;
function updateBuffs(dt) {
  if (!BUFFS.size) { if (buffEl && buffEl.innerHTML) buffEl.innerHTML = ''; return; }
  const G = E.G, Pl = P();
  for (const b of [...BUFFS.values()]) {
    b.t -= dt; if (b.t <= 0) { BUFFS.delete(b.name); if (b.eff.onEnd) try { b.eff.onEnd(); } catch { } continue; }
    if (!Pl || !Pl.alive) continue;
    if (b.eff.stamina) G.stam = Math.min(100, (G.stam || 0) + b.eff.stamina * dt);
    if (b.eff.noWinded) G.winded = false;
    if (b.eff.heal) Pl.hp = Math.min(Pl.maxHp || 100, Pl.hp + b.eff.heal * dt);
    if (b.eff.tick) try { b.eff.tick(dt); } catch (e) { console.error(e); }
  }
  if ((buffT -= dt) <= 0) { buffT = 0.25; renderBuffs(); }
}
function renderBuffs(force = false) {
  if (!buffEl) { buffEl = document.createElement('div'); buffEl.id = 'actBuffs'; document.body.appendChild(buffEl); }
  const show = E.G.state === 'play' || E.G.state === 'bag';
  const bc = document.body.classList, phone = bc.contains('touch') && bc.contains('phone');   // [mob]
  if (phone) {   // [mob] phones: a compact icon + timer row just under the clock (the left column is the objective's and the stick's), hidden under the tutorial box
    const tut = document.getElementById('tut'), hide = !show || !BUFFS.size || !!(tut && tut.classList.contains('show'));
    const h2 = hide ? '' : [...BUFFS.values()].map(b => `<div class="bf"><span class="nm">${b.eff.icon || '✦'}</span><span class="t">${b.dur <= 1.2 || b.dur >= 600 || b.eff.noTimer ? 'on' : Math.ceil(b.t) + 's'}</span><i style="width:${Math.max(0, b.t / b.dur * 100).toFixed(1)}%"></i></div>`).join('');
    buffEl.classList.add('ph');
    const now = performance.now();
    if (h2 && (force || !(buffEl._pt > now - 500))) { buffEl._pt = now; let y = 0; for (const id of ['clock']) { const e = document.getElementById(id), r = e && e.getBoundingClientRect(); if (r && r.height && r.bottom < innerHeight * 0.4) y = Math.max(y, Math.round(r.bottom + 3)); } buffEl.style.top = (y || 52) + 'px'; }   // (under the clock, over the compass strip: the captions sit just below it)
    if (force || buffEl._h !== h2) { buffEl.innerHTML = h2; buffEl._h = h2; }
    return;
  }
  buffEl.classList.remove('ph'); buffEl.style.top = '';   // [mob]
  const h = show ? [...BUFFS.values()].map(b => `<div class="bf"><span class="nm">${b.eff.icon ? b.eff.icon + ' ' : ''}${b.eff.label || b.name}</span><span class="t">${b.dur <= 1.2 || b.dur >= 600 || b.eff.noTimer ? 'on' : Math.ceil(b.t) + 's'}</span><i style="width:${Math.max(0, b.t / b.dur * 100).toFixed(1)}%"></i></div>`).join('') : '';
  if (force || buffEl._h !== h) { buffEl.innerHTML = h; buffEl._h = h; }
}

// ---------------------------------------------------------------- MINI GAMES: an overlay host
// ctx.minigame(host => { ... }, { title }) → Promise(result). host: { el (your area), title(t), foot(html), close(result),
// onKey(fn(code, down, e)), onTick(fn(dt)), button(label, fn, cls), canvas(w, h), touch, mp }. In single player the
// world stops while it's open; online it can't, so you're out of harm's way (no damage) instead. Esc / ✕ closes it.
let MG = null;
function minigame(open, opt = {}) {
  if (MG || !E) return Promise.resolve(null);
  const G = E.G;
  return new Promise(resolve => {
    const root = document.createElement('div'); root.id = 'actGame';
    root.innerHTML = `<div class="box" role="dialog"><div class="hd"><b class="tt"></b><button class="cx" aria-label="Close">✕</button></div><div class="bd"></div><div class="ft"></div></div>`;
    document.body.appendChild(root);
    const el = root.querySelector('.bd'), prev = G.state;
    document.body.classList.add('actMG'); G.state = 'minigame'; E.keys && E.keys.clear && E.keys.clear(); if (G.mouse) G.mouse.left = G.mouse.right = false; G.useReq = false;
    let last = performance.now(), raf = 0;
    const host = MG = { el, root, keys: [], ticks: [], touch: !!E.TOUCH, mp: online(),
      title(t) { root.querySelector('.tt').textContent = t; return host; },
      foot(h) { root.querySelector('.ft').innerHTML = h; return host; },
      onKey(f) { host.keys.push(f); return host; }, onTick(f) { host.ticks.push(f); return host; },
      button(label, fn, cls = '') { const b = document.createElement('button'); b.className = 'mgb ' + cls; b.innerHTML = label; const go = e => { e.preventDefault(); e.stopPropagation(); fn(e); }; b.addEventListener('click', go); b.addEventListener('touchstart', go, { passive: false }); return b; },
      canvas(w = 320, h = 200) { const c = document.createElement('canvas'); const dpr = Math.min(2, devicePixelRatio || 1); c.width = w * dpr; c.height = h * dpr; c.style.aspectRatio = w + ' / ' + h; c.style.height = `min(${h}px, 44vh, calc((100vw - 60px) * ${(h / w).toFixed(4)}))`; c.style.width = 'auto'; c.style.maxWidth = '100%'; c.style.touchAction = 'none'; c.getContext('2d').scale(dpr, dpr); el.appendChild(c); return c; },
      close(result = null) {
        if (MG !== host) return; MG = null; cancelAnimationFrame(raf); root.remove(); document.body.classList.remove('actMG');
        if (G.state === 'minigame') G.state = prev === 'minigame' ? 'play' : prev || 'play';
        resolve(result);
      },
    };
    host.title(opt.title || 'Mini game');
    root.querySelector('.cx').addEventListener('click', () => host.close(null));
    root.querySelector('.cx').addEventListener('touchend', e => { e.preventDefault(); host.close(null); }, { passive: false });
    const loop = now => { if (MG !== host) return; raf = requestAnimationFrame(loop); const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const Pl = P(); if (!Pl || !Pl.alive || (online() && G.grabbedBy)) { host.close(null); return; }
      for (const f of host.ticks) { try { f(dt); } catch (e) { console.error(e); } } };
    raf = requestAnimationFrame(loop);
    try { open(host); } catch (e) { console.error('[act] minigame', e); host.close(null); }
  });
}

// ---------------------------------------------------------------- per-spot ctx
const TICKS = new Set();
function makeCtx(I) {
  const Pl = P(), S = Pl && Pl.s;
  const ctx = {
    spot: I, def: I.def, state: I.state, rec: I.rec, c: I.c, obj: I.obj,
    G: E.G, C: E.C, P: Pl, S, world: E.world, scene: E.scene, camera: E.camera, THREE, SND: E.SND, MP: E.MP, PEOPLE: E.PEOPLE, Z: E.Z, A,
    mp: online(), map: mapId(), touch: !!E.TOUCH,
    at: { x: I.x, y: I.floorY + I.y, z: I.z },
    pos: (dy = 0) => V(I.x, I.floorY + I.y + dy, I.z),
    // full-body pose: 'sit' | 'lie' | 'crouch' | 'lean' | 'hang' | 'stand' (or your own registerPose). Returns a handle.
    pose: (name, opt = {}) => startPose(name, { ...opt, stand: opt.stand || (name === 'lie' || name === 'hang' ? { x: S.pos.x, z: S.pos.z } : standOf(I)) }, I),
    leave: why => leave(why),
    posed: () => posed(),
    hands: (side, target, opt) => HANDS.add(side, target, opt),
    // a captured move on the real body: full-body acts (Interact, PickUp_Table, Chest_Open, Push, Fixing_Kneeling,
    // Dance_Simple, OverhandThrow ...) or { up: true } for the upper-body ones (Interact, Push, Consume, OverhandThrow ...)
    anim: (clip, opt = {}) => { if (!S) return 0; if (opt.up) { S.playUp(clip, opt); return (S.ups[clip] && S.ups[clip].dur) || 0; } S.play(clip, opt); return (S.acts[clip] && S.acts[clip].dur) || 0; },
    animStop: (fade = 0.3) => S && S.stopAct(fade),
    face: (x = I.x, z = I.z) => { if (!S) return; const y = Math.atan2(x - S.pos.x, z - S.pos.z); S.yaw = S.aimYaw = S.moveA = y; },
    sound: (name, pos = ctx.at, opt) => playFile(name, pos, opt),
    toast: (...a) => E.toast(...a), think: (...a) => E.think(...a),
    noise: (p = ctx.at, r = 10) => E.noise(p.isVector3 ? p : V(p.x, p.y || 0, p.z), r),
    buff: (n, s, eff) => buff(n, s, eff),
    minigame: (fn, opt) => minigame(fn, opt),
    later: (fn, s) => E.later(fn, s),
    tick: fn => { TICKS.add(fn); return () => TICKS.delete(fn); },
    addItem: (...a) => E.addItem(...a),
  };
  return ctx;
}
// where you get up to: in front of the thing (on open floor), else where you stood
function standOf(I) {
  const S = P().s, W = E.world; bodyAxes(I.yaw);
  for (const d of [0.62, 0.8, 0.5, 1.0]) { const x = I.x + fw.x * d, z = I.z + fw.z * d; if (!W.walkable || W.walkable(x, z)) return { x, z }; }
  return { x: S.pos.x, z: S.pos.z };
}

// ---------------------------------------------------------------- every frame (main.js step, after playerStep)
let runId = null;
export function update(dt) {
  if (!E) return;
  frameN++;
  const G = E.G;
  if (G.runId !== runId) { runId = G.runId; BUFFS.clear(); if (INST) for (const I of INST) if (I.def.reset) { try { I.def.reset(I, A); } catch (e) { console.error(e); } I.state = {}; } }
  updatePose(dt);
  HANDS.update(dt);
  for (const f of [...TICKS]) { let keep; try { keep = f(dt); } catch (e) { console.error('[act] tick', e); keep = false; } if (keep === false) TICKS.delete(f); }
  updateBuffs(dt);
  updatePick(dt);
  updateMarker();
  if (pinnedKey && performance.now() > pinnedT) pinnedKey = null;
  try { if (window.ZA && !window.ZA.ACT) window.ZA.ACT = API; } catch { }
}

// ---------------------------------------------------------------- styles (injected once)
function injectCSS() {
  if (document.getElementById('actCss')) return;
  const st = document.createElement('style'); st.id = 'actCss';
  st.textContent = `
#actPick { position: fixed; left: 50%; bottom: max(18vh, calc(env(safe-area-inset-bottom) + 120px)); transform: translateX(-50%); z-index: 60; display: flex; flex-direction: column; gap: 6px; padding: 10px; min-width: min(320px, calc(100vw - 24px)); max-width: calc(100vw - 24px); box-sizing: border-box; background: rgba(12,11,9,.86); border: 1px solid rgba(255,210,122,.5); border-radius: 8px; font-family: Oswald, system-ui, sans-serif; color: #f1e6cf; box-shadow: 0 8px 30px rgba(0,0,0,.5); pointer-events: auto; }
#actPick .hd { font-size: 13px; letter-spacing: .08em; text-transform: uppercase; color: #ffd27a; padding: 0 4px 2px; }
#actPick button { display: flex; align-items: center; gap: 10px; text-align: left; background: rgba(255,255,255,.06); color: inherit; border: 1px solid rgba(255,255,255,.12); border-radius: 6px; padding: 8px 10px; font: inherit; font-size: 16px; cursor: pointer; min-height: 44px; }
#actPick button:hover { background: rgba(255,210,122,.16); }
#actPick button b { flex: none; min-width: 26px; height: 26px; display: grid; place-items: center; border-radius: 4px; background: #ffd27a; color: #1a1408; font-size: 14px; padding: 0 4px; }
#actPick button span { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
#actPick button em { font-style: normal; font-size: 12px; opacity: .7; }
#actPick button.x b { background: rgba(255,255,255,.2); color: #f1e6cf; font-size: 11px; }
.actBadge { position: fixed; z-index: 59; width: 30px; height: 30px; margin: -15px 0 0 -15px; border-radius: 50%; background: #ffd27a; color: #1a1408; font: 700 16px/30px Oswald, system-ui, sans-serif; text-align: center; box-shadow: 0 0 0 3px rgba(0,0,0,.35), 0 0 14px rgba(255,210,122,.8); pointer-events: auto; cursor: pointer; }
#actBuffs { position: fixed; left: calc(env(safe-area-inset-left) + 12px); top: 46%; z-index: 7; display: flex; flex-direction: column; gap: 5px; pointer-events: none; font-family: Oswald, system-ui, sans-serif; }
#actBuffs .bf { position: relative; overflow: hidden; display: flex; gap: 10px; justify-content: space-between; min-width: 128px; max-width: 46vw; padding: 4px 9px 6px; background: rgba(10,10,9,.6); border: 1px solid rgba(140,220,140,.45); border-radius: 5px; color: #dff5d8; font-size: 13px; }
#actBuffs .bf .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } #actBuffs .bf .t { opacity: .75; flex: none; }
#actBuffs .bf i { position: absolute; left: 0; bottom: 0; height: 3px; background: #8fe08a; }
#actBuffs.ph { left: 50%; transform: translateX(-50%); flex-direction: row; gap: 4px; max-width: 46vw; flex-wrap: wrap; justify-content: center; }   /* [mob] phones: a row under the clock */
#actBuffs.ph .bf { min-width: 0; max-width: none; gap: 4px; padding: 1px 6px 3px; font-size: 11px; line-height: 16px; }
body.actMG #prompt { visibility: hidden; }
#actGame { position: fixed; inset: 0; z-index: 9000; display: grid; place-items: center; background: rgba(0,0,0,.45); padding: max(10px, env(safe-area-inset-top)) max(10px, env(safe-area-inset-right)) max(10px, env(safe-area-inset-bottom)) max(10px, env(safe-area-inset-left)); box-sizing: border-box; touch-action: none; }
#actGame .box { width: min(560px, 100%); max-height: 100%; overflow: auto; display: flex; flex-direction: column; background: rgba(16,14,11,.94); border: 1px solid rgba(255,210,122,.45); border-radius: 10px; color: #f1e6cf; font-family: Oswald, system-ui, sans-serif; box-shadow: 0 12px 40px rgba(0,0,0,.6); box-sizing: border-box; }
#actGame .hd { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-bottom: 1px solid rgba(255,255,255,.1); }
#actGame .hd .tt { flex: 1; min-width: 0; font-family: 'Bebas Neue', Oswald, sans-serif; font-size: 26px; letter-spacing: .04em; color: #ffd27a; overflow-wrap: anywhere; font-weight: 400; }
#actGame .cx { flex: none; width: 44px; height: 44px; border-radius: 6px; border: 1px solid rgba(255,255,255,.2); background: rgba(255,255,255,.06); color: inherit; font-size: 20px; cursor: pointer; }
#actGame .bd { padding: 12px; display: flex; flex-direction: column; align-items: center; gap: 10px; overflow-wrap: anywhere; }
#actGame .ft { padding: 0 12px 12px; font-size: 13px; opacity: .75; text-align: center; overflow-wrap: anywhere; } #actGame .ft:empty { display: none; }
#actGame .mgb { min-height: 48px; min-width: 96px; padding: 8px 16px; border-radius: 8px; border: 1px solid rgba(255,210,122,.55); background: rgba(255,210,122,.16); color: #fff3d6; font: 600 18px Oswald, system-ui, sans-serif; cursor: pointer; touch-action: manipulation; }
#actGame .mgb:active { background: rgba(255,210,122,.35); }
`;
  document.head.appendChild(st);
}

// ---------------------------------------------------------------- the module, for tests (window.ZA_ACT / ZA.ACT)
const API = { init, update, choose, contextAt, holding, posed, leave, eyeDrop, cam, mul, pinned, tapSelect, tapHit, registerSpot, registerKind, onBuild, registerPose, find, spaceFree, findFree,
  get instances() { return instances(); }, get pose() { return PZ; }, get pick() { return PICK; }, get buffs() { return BUFFS; }, get minigameOpen() { return !!MG; }, closePick, A,
  use: id => { const I = instances().find(i => i.id === id || i.def.id === id); if (I) runUse(I); return I; } };
export default API;
