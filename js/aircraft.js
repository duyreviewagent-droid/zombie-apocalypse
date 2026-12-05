// Zombie_Apocalypse — [air] what flies and what floats: a light police / news helicopter you can fly (parked on a pad
// or an open field on Maple Hollow, in the prison yard, by the desert airstrip) and motor boats on the jungle's river
// and at its dock. drive.js owns "what you're in" (its cur) and hands these over to here: physics, the seated pose,
// the camera, sound, the downwash and the wake, multiplayer (the pilot's machine flies it; everyone else sees it go,
// and one friend can ride along in the other seat).
//  - the helicopter: it needs fuel (a gas can tops it up) and a short start-up (the turbine spools, the blades blur).
//    W / S tilt the nose down / up (you fly the way it tilts), A / D turn it, Space climbs, C comes down; touch: the
//    stick tilts and turns, CLIMB / DOWN buttons. It can't go higher than ~55 m over the ground or out of the map.
//    Land gently: a hard landing hurts it, hitting a building fast (or the rotor clipping one) brings it down.
//    It's nothing to do with the story's rescue flight (heli.js): that one still comes for you.
//  - the boat: W throttle, S astern, A / D the helm. It goes where the water's deep enough, leaves a wake, and you
//    get off where there's a bank or the dock alongside.
import * as THREE from 'three';
import { buildHeli, buildBoat } from './vehicles.js';
import * as NET from './net.js';
import { aimBone, addTurn, clamp, lerp, damp, wrapPi, smooth, dampAngle } from './soldier.js';
import { tier } from './tex.js';

let E = null, H = null;   // E: drive.js's env; H: drive.js's helpers { hudToast, release(), seize(V, P), audio(), loadBuf(path), fill(T) }
export const crafts = [];
const rnd = (a, b) => a + Math.random() * (b - a);
const hash = i => { const x = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };
const UPV = new THREE.Vector3(0, 1, 0), tv = new THREE.Vector3(), tv2 = new THREE.Vector3(), tq = new THREE.Quaternion();
const HELI = { tilt: 0.3, thrust: 14, climb: 6, sink: 4.5, yawR: 1.25, maxAgl: 55, spool: 6.5, burn: 1 / 330, crashBody: 8.5, crashRotor: 5.5, landHard: 3.6, landCrash: 7.5 };
const BOAT = { acc: 5.2, back: 2.2, vmax: 14, burn: 1 / 420, draft: 0.3, deep: -0.86, water: -0.55 };
const mobile = () => { try { return !!tier(); } catch { return false; } };
const isTouch = () => { try { return document.body.classList.contains('touch') || matchMedia('(pointer: coarse)').matches; } catch { return false; } };
const toast = (t, k = 'grey') => { if (H && H.hudToast) H.hudToast(t, k); };
const toLocal = (V, x, z) => { const dx = x - V.x, dz = z - V.z, c = Math.cos(V.yaw), s = Math.sin(V.yaw); return { lx: dx * c - dz * s, lz: dx * s + dz * c }; };
const toWorld = (V, lx, lz, out = { x: 0, z: 0 }) => { const c = Math.cos(V.yaw), s = Math.sin(V.yaw); out.x = V.x + lx * c + lz * s; out.z = V.z - lx * s + lz * c; return out; };

// ---------------------------------------------------------------- the world: ground, water, room to land
const W = () => E.world;
const terrain = (x, z) => { const w = W(); return w.terrainH ? w.terrainH(x, z) : 0; };
function waterY(x, z) {   // the water's surface here, or null (the jungle's river and sea, any map's water rects)
  const w = W();
  if (w.mapId === 'jungle' && w.terrainH && terrain(x, z) < -0.62) return z > 116 ? -0.56 : -0.55;
  for (const r of w.waters || []) if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 && terrain(x, z) < r.y - 0.05) return r.y;
  return null;
}
// what a helicopter's skids would rest on here (decks, roofs and walkable tops count; water is a surface too)
function heliGround(x, z, y) { const g = W().groundY(x, z, y + 0.2, false), wy = waterY(x, z); return wy != null && wy > g ? wy : g; }
let WATERB = null;   // the map's invisible "deep water" barrier boxes: walls to walkers, not to a boat (or a helicopter)
function waterBoxes(off) { if (!WATERB) WATERB = (W().boxes || []).filter(b => b.mat === 'water'); for (const b of WATERB) b.off = off ? true : b._offW || false; }
const cp = { x: 0, z: 0, gy: 0 };
function inHouse(x, z, y) {   // inside a building's walls and under its roof (houseAt alone says "in" at any height when a building has no roof line)
  const Hh = W().houseAt(x, z, y); if (!Hh) return false;
  return Hh.yTop ? true : y < (Hh.wallH ? Hh.wallH + 2.4 : 7.5);
}
function boxHit(x, z, y, r) {   // a solid box at this point (height y)? → the push out of it {dx, dz, b}, or null
  cp.x = x; cp.z = z; cp.gy = y - 0.75;
  const b = W().collide(cp, r); if (!b) return null;
  return { dx: cp.x - x, dz: cp.z - z, b };
}
function clearSpot(x, z, R) {   // room for the rotor: no boxes 0..3.6 m up, no house, no roof, level, dry
  const w = W(), g0 = w.groundY(x, z, 0, true);
  if (waterY(x, z) != null) return false;
  for (let a = 0; a < 12; a++) for (const d of [0, R * 0.45, R * 0.8, R]) {
    const px = x + Math.cos(a / 12 * 6.283) * d, pz = z + Math.sin(a / 12 * 6.283) * d;
    if (w.houseAt(px, pz) || (w.roofY && w.roofY(px, pz) !== null)) return false;
    for (const hy of [0.9, 2.2, 3.4]) if (boxHit(px, pz, g0 + hy, 0.3)) return false;
    if (d <= R * 0.45 && Math.abs(w.groundY(px, pz, 0, true) - g0) > 0.35) return false;
  }
  for (const c of w.containers || []) if (c.x != null && Math.hypot(c.x - x, c.z - z) < 3) return false;
  for (const D of w.doors || []) { const dx0 = D.x ?? (D.p && D.p.x), dz0 = D.z ?? (D.p && D.p.z); if (dx0 != null && Math.hypot(dx0 - x, dz0 - z) < 4) return false; }
  return true;
}
function findPad(cands, avoid, edge = 10, keepOff = []) {
  const Bd = W().bounds;
  for (const c of cands) {
    if (!c) continue;
    for (const R of [0, 4, 8, 12, 16, 20, 25, 30]) for (let i = 0; i < (R ? 16 : 1); i++) {
      const a = i / 16 * Math.PI * 2 + R * 0.3, x = c.x + Math.sin(a) * R, z = c.z + Math.cos(a) * R;
      if (x < Bd.x0 + edge || x > Bd.x1 - edge || z < Bd.z0 + edge || z > Bd.z1 - edge) continue;
      if (keepOff.some(([x0, z0, x1, z1]) => x > x0 - 4.6 && x < x1 + 4.6 && z > z0 - 4.6 && z < z1 + 4.6)) continue;
      if (avoid.some(q => Math.hypot(q.x - x, q.z - z) < q.r)) continue;
      if (clearSpot(x, z, 6.2)) return { x, z, yaw: c.yaw ?? 0 };
    }
  }
  return null;
}

// ---------------------------------------------------------------- setup: where they're parked (same on every machine)
export function initAir(env, helpers) {
  E = env; H = helpers; WATERB = null;
  for (const V of crafts) { if (V.g && V.g.parent) V.g.parent.remove(V.g); if (V.wake) V.wake.dispose(); }
  crafts.length = 0;
  const w = W(), id = w.mapId || 'maple', MI = (E.C && E.C.mapInfo) || w.mapInfo || {}, SP = MI.spots || (w.jungle && w.jungle.SPOTS) || {};
  const avoid = [];
  for (const L of [MI.lz, MI.lz2, SP.lz, SP.helipad && id === 'prison' ? SP.helipad : null]) if (L && L.x != null) avoid.push({ x: L.x, z: L.z, r: 24 });   // never on the story's landing zone
  const pads = (w.helipads || []).map(p => ({ x: p.x, z: p.z, yaw: p.yaw || 0 }));   // a map (or the places file) can name its own pads
  const named = k => SP[k] && SP[k].x != null ? { x: SP[k].x, z: SP[k].z, yaw: SP[k].yaw || 0 } : null;
  const plan = {
    maple: { livery: 'police', at: [...pads, named('helipad'), named('hospital'), named('police'), { x: 62, z: -62, yaw: -2.4 }, { x: -62, z: -62, yaw: 2.4 }, { x: 62, z: 62, yaw: -0.8 }] },
    prison: { livery: 'corrections', at: [...pads, named('yard') ? { ...named('yard'), yaw: Math.PI / 2 } : null, { x: -14, z: 18, yaw: Math.PI / 2 }] },
    desert: { livery: 'news', at: [...pads, { x: 104.5, z: -35, yaw: Math.PI }, { x: 104.5, z: -5, yaw: Math.PI }, { x: 52, z: -40, yaw: Math.PI }], edge: 3.5, keepOff: [[85, -100, 99, 40], [70, -110, 82, 110]] },   // beside the airstrip (never on it: the mail plane lands there)
  }[id];
  if (plan) { const p = findPad(plan.at, avoid, plan.edge, plan.keepOff); if (p) addHeli(p, plan.livery); }
  if (id === 'jungle') {
    addBoat({ x: 36.3, z: 125.5, yaw: 0 }, 'MARLIN', 0xf0eee8);     // at the dock (west side, the RIO LENTO lies on the east)
    const zr = 40, xr = -25 + 22 * Math.sin((zr + 95) * 0.022);    // up the river, by the bank below the south bridge
    const dx = 22 * 0.022 * Math.cos((zr + 95) * 0.022);                  // (the river's run here: she lies along it, bow upstream)
    addBoat({ x: xr + 3.4, z: zr, yaw: Math.atan2(-dx, -1) }, 'LA GARZA', 0xe8dcc0);
  }
  crafts.forEach((V, i) => { V.idx = i; });
  keysHook(); touchUI();
}
function addHeli(p, livery) {
  const g = buildHeli(livery), U = g.userData; E.scene.add(g);
  const gy = heliGround(p.x, p.z, 0);
  const V = { kind: 'heli', air: true, g, U, name: U.livery.name, x: p.x, y: gy, z: p.z, yaw: p.yaw, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, yr: 0, rpm: 0, rot: 0, trot: 0,
    engineOn: false, fuel0: 0.55, fuel: 0.55, hp: 100, wreck: false, landed: true, home: { x: p.x, z: p.z, yaw: p.yaw }, hx: U.hx, hz: U.hz, v: 0 };
  crafts.push(V); look(V, 0);
  return V;
}
function addBoat(p, name, col) {
  const g = buildBoat(name, col), U = g.userData; E.scene.add(g);
  const V = { kind: 'boat', air: true, g, U, name: 'motor boat', x: p.x, y: BOAT.water - BOAT.draft, z: p.z, yaw: p.yaw, pitch: 0, roll: 0, v: 0, vs: 0, yr: 0, steer: 0, thr: 0, spin: 0,
    engineOn: false, fuel0: 0.75, fuel: 0.75, hp: 100, home: { x: p.x, z: p.z, yaw: p.yaw }, hx: U.hx, hz: U.hz, bob: hash(crafts.length) * 6 };
  V.wake = makeWake();
  crafts.push(V); look(V, 0);
  return V;
}
export function reset() {
  if (PASS) passengerOff(null, true);
  if (NET.isOnline()) { zIgn(false); return; }   // online the craft are everybody's: one player going down doesn't put them back
  for (const V of crafts) {
    if (V.snd) sndStop(V);
    const h = V.home; V.x = h.x; V.z = h.z; V.yaw = h.yaw; V.v = V.vs = V.vx = V.vy = V.vz = V.yr = 0; V.pitch = V.roll = 0; V.rpm = 0; V.thr = 0;
    V.engineOn = false; V.fuel = V.fuel0; V.hp = 100; V.remoteT = 0; V.remote = null; V.anim = null;
    if (V.kind === 'heli') { V.y = heliGround(h.x, h.z, 0); V.landed = true; if (V.wreck) unwreck(V); }
    else { V.y = BOAT.water - BOAT.draft; if (V.wake) V.wake.clear(); }
    look(V, 0);
  }
  zIgn(false);
}

// ---------------------------------------------------------------- what you can do with them (drive.js moreUses)
let lastP = null;
const flownBy = V => { if (!NET.isOnline()) return null; try { return NET.players().find(p => !p.me && p.veh && (p.veh[0] === 'h' || p.veh[0] === 'w') && crafts[p.veh[1]] === V) || null; } catch { return null; } };
function seatPt(V, side) { const d = V.kind === 'heli' ? V.U.doors[side] : null; if (d) { const w = toWorld(V, d.position.x, d.position.z); return { x: w.x, z: w.z }; } return toWorld(V, side ? 2.2 : -2.2, 0); }
export function uses(px, pz, P) {
  const out = []; if (!E) return out; if (P) lastP = P;
  const G = window.ZA && window.ZA.G, cans = (G && G.inv && G.inv.gascan) || 0, ctl = isTouch();
  for (const V of crafts) {
    const d0 = Math.hypot(V.x - px, V.z - pz); if (d0 > (V.kind === 'heli' ? 4.2 : 4.0)) continue;
    const pilot = flownBy(V);
    if (pilot) {   // online: a friend's at the controls — climb in beside them
      if (!pilot.alive || (NET.optOf && NET.optOf('pvp'))) continue;
      const busy = NET.players().some(q => q.veh && q.veh[0] === 'hp' && q.veh[1] === pilot.id);
      const low = V.kind === 'heli' ? V.y - heliGround(V.x, V.z, V.y) < 0.8 : true;
      if (busy || !low || Math.abs(V.v || 0) > 2.5) continue;
      out.push({ label: `Get in with ${pilot.name}`, sub: V.kind === 'heli' ? 'the left seat · E to get out once it\'s down' : 'ride in the boat · E to get off at a bank', at: { x: V.x, y: V.y + 1.2, z: V.z }, key: 'zaAirP' + V.idx, bias: -0.3, go: () => passengerOn(pilot.id, V) });
      continue;
    }
    if (V.wreck) { out.push({ label: 'Wrecked helicopter', sub: 'the rotor\'s gone and it\'s burning — it won\'t fly again', at: { x: V.x, y: V.y + 1.4, z: V.z }, key: 'zaAirW' + V.idx, go: () => toast('It\'s finished. Nothing left to fly.', 'grey') }); continue; }
    if (V.kind === 'heli' && V.rpm > 0.15 && !V.landed) continue;
    const dP = (() => { const a = seatPt(V, 0), b = V.kind === 'heli' ? seatPt(V, 1) : a; return Math.min(Math.hypot(a.x - px, a.z - pz), Math.hypot(b.x - px, b.z - pz), d0 * 0.8); })();
    if (V.kind === 'boat' && waterY(px, pz) != null && W().groundY(px, pz, 1, false) < -0.3) continue;   // (from the bank or the dock, not out of the river)
    if (dP > (V.kind === 'heli' ? 2.6 : 3.6)) continue;
    const dry = !(V.fuel > 0.004), pct = `${Math.round(V.fuel * 100)}% fuel`;
    const sub = V.kind === 'heli'
      ? (dry ? 'the tank\'s empty — fill it from a gas can' : `${pct} · ${ctl ? 'stick tilts and turns · CLIMB / DOWN · EXIT' : 'W / S tilt · A / D turn · Space climb · C down · E get out'}`)
      : (dry ? 'the tank\'s empty — fill it from a gas can' : `${pct} · ${ctl ? 'GAS / BRAKE · stick steers · EXIT' : 'W throttle · S astern · A / D steer · E get off'}`);
    out.push({ label: V.kind === 'heli' ? `Fly the ${V.name}` : `Drive the ${V.name}`, sub, at: { x: V.x, y: V.y + (V.kind === 'heli' ? 1.3 : 0.9), z: V.z }, key: 'zaAir' + V.idx, bias: -0.05, go: () => enter(lastP || (E.getP && E.getP()), V) });
    if (cans > 0 && V.fuel < 0.92) out.push({ label: `Fill the ${V.kind === 'heli' ? 'helicopter' : 'boat'}'s tank`, sub: `pour in your gas can · ${Math.round(V.fuel * 100)}% now`, at: { x: V.x, y: V.y + (V.kind === 'heli' ? 1.0 : 0.8), z: V.z }, key: 'zaAirF' + V.idx, bias: 0.05, go: () => H.fill(V) });
  }
  return out;
}
export function filled(V) { V.fuel = Math.min(1, V.fuel + (V.kind === 'heli' ? 0.5 : 0.6)); toast(`The ${V.kind === 'heli' ? 'helicopter' : 'boat'}'s tank: ${Math.round(V.fuel * 100)}%`, 'good'); }
export const fillName = V => V.kind === 'heli' ? 'helicopter' : 'boat';

// ---------------------------------------------------------------- getting in and out
let cur = null, rider = null, crouch0 = false;
export function enter(P, V) {
  if (!E || !P || cur || !V || V.wreck || flownBy(V)) return false;
  if (!H.seize(V, P)) return false;
  cur = V; rider = P; V.exitHeld = true; V.wantOut = false;
  const G = window.ZA && window.ZA.G; crouch0 = !!(G && G.crouch); if (G) G.crouch = false;
  P.s.vel.set(0, 0, 0); P.s.speed = 0; P.s.resetActs && P.s.resetActs();
  const d = seatPt(V, 0);
  V.anim = { t: 0, dur: 1.1, dir: 1, sx: P.s.pos.x, sz: P.s.pos.z, sy: P.s.pos.y, dx: d.x, dz: d.z };
  oneShot(V.kind === 'heli' ? 'r/door_open_1' : 'act/j_plop_0', 0.35);
  if (V.kind === 'heli') { V.landed = true; }
  hint(V);
  return true;
}
function hint(V) {
  if (V.kind === 'heli') toast(isTouch() ? 'Starting up… the stick tilts and turns it · CLIMB / DOWN go up and down' : 'Starting up… W / S tilt · A / D turn · Space climb · C down · E get out (land first)', 'grey');
  else toast(isTouch() ? 'GAS / BRAKE · the stick steers · EXIT at a bank or the dock' : 'W throttle · S astern · A / D steer · E get off at a bank or the dock', 'grey');
}
// out: returns true when you're out. force: at once, wherever (death, a new game)
export function exit(P = rider, force = false) {
  const V = cur; if (!V) return true;
  if (V.passenger) { if (!force && V.A.kind === 'heli' && (V.A.agl ?? 0) > 0.6) { nag(V.A, 'Too high to jump — wait till it lands'); return false; } if (!force && V.A.kind === 'boat' && !outSpot(V.A, 1)) { nag(V.A, 'No bank to step onto here'); return false; } passengerOff(); return true; }
  if (V.anim && !force) { if (V.anim.dir > 0) V.wantOut = true; return false; }
  let at = null;
  if (!force) {
    if (V.kind === 'heli' && !V.landed) { nag(V, 'Land it first — C (or DOWN) brings it down gently'); return false; }
    if (Math.abs(V.v || 0) > 1.6) { V.wantOut = true; return false; }
    at = outSpot(V, 0);
    if (!at) { nag(V, V.kind === 'boat' ? 'No bank to step onto — bring the boat in to the shore or the dock' : 'No room to get out here'); return false; }
  }
  if (!at) at = outSpot(V, 0) || fallSpot(V);
  if (force) { finishOut(V, P, at); return true; }
  V.anim = { t: 0, dur: 1.0, dir: -1, dx: at.x, dz: at.z, at };
  oneShot(V.kind === 'heli' ? 'r/door_open_2' : 'act/j_plop_1', 0.3);
  return false;
}
function nag(V, msg) { const t = E.C ? E.C.t : performance.now() / 1000; if ((V.nagT || 0) > t) return; V.nagT = t + 1.2; toast(msg, 'bad'); if (E.think) E.think(msg, 2); }
function outSpot(V, side) {   // somewhere solid to step out to, nearest your own door first
  const w = W(), tries = V.kind === 'heli'
    ? [[-1.45, 0.35], [-1.45, -0.5], [1.45, 0.35], [1.45, -0.5], [-2.2, 0.3], [2.2, 0.3], [0, 2.8], [-2.4, -1.4], [2.4, -1.4]]
    : [[-1.7, 0], [1.7, 0], [-2.3, 0.6], [2.3, 0.6], [-2.3, -0.8], [2.3, -0.8], [-2.9, 0], [2.9, 0], [0, 3.3], [-3.4, 0.3], [3.4, 0.3], [-3.4, -1.2], [3.4, -1.2], [0, -3.4]];
  for (const [lx, lz] of tries) {
    const q = toWorld(V, side ? -lx : lx, lz), gy = w.groundY(q.x, q.z, (V.y || 0) + 1.2, false);
    if (V.kind === 'boat' && (gy < -0.3 || waterY(q.x, q.z) != null && gy < -0.25)) continue;
    if (V.kind === 'heli' && Math.abs(gy - V.y) > 1.2) continue;
    const p = { x: q.x, z: q.z, gy };
    if (V.kind === 'boat') waterBoxes(false);
    w.collide(p, 0.33);
    if (Math.hypot(p.x - q.x, p.z - q.z) > 0.12 || w.houseAt(p.x, p.z, gy)) continue;
    const L = toLocal(V, p.x, p.z); if (Math.abs(L.lx) < V.hx + 0.15 && Math.abs(L.lz) < V.hz + 0.15) continue;
    return { x: p.x, z: p.z, y: gy };
  }
  return null;
}
function fallSpot(V) { const q = toWorld(V, -1.6, 0); return { x: q.x, z: q.z, y: W().groundY(q.x, q.z, 0, false) }; }
function finishOut(V, P, at) {
  V.anim = null; V.wantOut = false;
  if (V.kind === 'boat') { V.engineOn = false; V.thr = 0; }
  else { V.engineOn = false; }   // (the rotor runs down by itself)
  if (P && P.s) { P.s.place(at.x, at.z, V.yaw, at.y ?? W().groundY(at.x, at.z, 0, false)); P.s.pivot.rotation.set(0, V.yaw, 0); }
  const G = window.ZA && window.ZA.G; if (G) G.crouch = crouch0;
  zIgn(false);
  if (NET.isOnline()) NET.event('zaAir', { a: 'park', i: V.idx, x: r2(V.x), y: r2(V.y), z: r2(V.z), yaw: r2(V.yaw), f: r2(V.fuel), w: V.wreck ? 1 : 0 });
  cur = null; rider = null; touchShow(false);
  H.release(V);
}
const r2 = x => Math.round(x * 100) / 100;
export const active = () => !!cur;
export const current = () => cur;

// ---------------------------------------------------------------- every frame while you're in one (drive.js update)
const KEYC = { c: false };
let hooked = false;
function keysHook() {
  if (hooked) return; hooked = true;
  addEventListener('keydown', e => { if (e.code === 'KeyC') KEYC.c = true; }, true);
  addEventListener('keyup', e => { if (e.code === 'KeyC') KEYC.c = false; }, true);
  addEventListener('blur', () => { KEYC.c = false; });
  try { NET.on('event', m => { const d = m && m.d; if (!d || d.k !== 'ev' || d.type !== 'zaAir' || !d.data || m.from === NET.localId) return; netEvent(d.data); }); } catch { }
}
export function update(dt, I = {}) {
  const V = cur; if (!V || !rider) return;
  if (V.passenger) { passengerStep(dt, I); return; }
  if (V.anim) { if (V.anim.dir > 0) { if (I.exit && !V.exitHeld) { V.exitHeld = true; V.wantOut = true; } if (!I.exit) V.exitHeld = false; } animStep(V, dt); return; }
  if (I.exit && !V.exitHeld) { V.exitHeld = true; exit(rider); if (cur !== V || V.anim) return; }
  if (!I.exit) V.exitHeld = false;
  if (V.wantOut && Math.abs(V.v || 0) < 1.6 && (V.kind !== 'heli' || V.landed)) { exit(rider); if (cur !== V || V.anim) return; V.wantOut = false; }
  const steps = V.kind === 'heli' ? Math.max(1, Math.ceil(Math.hypot(V.vx, V.vy, V.vz) * dt / 0.5)) : 1;
  for (let i = 0; i < steps && cur === V; i++) (V.kind === 'heli' ? heliStep : boatStep)(V, dt / steps, I);
  if (cur !== V) return;
  look(V, dt);
  sitIn(rider, V, 0, dt);
  sounds(V, dt, true);
  if (V.kind === 'heli') { downwash(V, dt); zIgn(V.y - V.gy > 3); } else wakeStep(V, dt);
  V.noiseT = (V.noiseT || 0) - dt;
  if (V.noiseT <= 0) { V.noiseT = 0.5; tv.set(V.x, 0, V.z); if (V.kind === 'heli') { if (V.rpm > 0.1) E.noise(tv, 30 + V.rpm * 45); } else if (V.engineOn) E.noise(tv, 16 + Math.abs(V.v) * 1.4); }
  touchShow(V.kind === 'heli');
}
let zOn = false;
function zIgn(on) { const P = rider || (E && E.getP && E.getP()); if (!P) return; if (on) { P.zIgnore = true; zOn = true; } else if (zOn) { P.zIgnore = false; zOn = false; } }
// climbing in: the last step to the door, up into the seat (and the reverse)
function animStep(V, dt) {
  const A = V.anim, s = rider.s, ent = A.dir > 0;
  A.t += dt; const k = Math.min(1, A.t / A.dur);
  const m = ent ? smooth(0.25, 0.8, k) : 1 - smooth(0.12, 0.62, k);
  const e0 = smooth(0, 0.25, k), px = ent ? lerp(A.sx, A.dx, e0) : A.dx, pz = ent ? lerp(A.sz, A.dz, e0) : A.dz;
  const gy = ent ? W().groundY(px, pz, (A.sy || 0) + 0.5, false) : (A.at.y ?? W().groundY(px, pz, V.y + 1, false));
  look(V, dt); sounds(V, dt, true);
  if (m > 0.001) { sitIn(rider, V, 0, dt); if (m < 0.999) { s.pivot.position.lerpVectors(tv.set(px, gy, pz), s.pivot.position, m); s.pivot.updateMatrixWorld(true); } }
  else { s.pivot.position.set(px, gy, pz); s.pos.gy = gy; const face = Math.atan2(V.x - px, V.z - pz); s.yaw = s.aimYaw = s.moveA = face; s.pivot.rotation.set(0, face, 0); }
  if (k >= 1) {
    if (ent) { V.anim = null; startEngine(V); if (V.wantOut) { V.wantOut = false; exit(rider); } }
    else finishOut(V, rider, A.at);
  }
}
function startEngine(V) {
  if ((V.hp ?? 100) <= 0) { toast('It won\'t start — too badly damaged.', 'bad'); return; }
  if (!(V.fuel > 0.004)) { toast('The tank\'s empty. Pour in a gas can (siphon one out of a parked car).', 'bad'); oneShot('act/m_hiss_0', 0.2); return; }
  V.engineOn = true; V.startT = 0;
  oneShot(V.kind === 'boat' ? 'act/j_rope_0' : 'r/keys_2', 0.3);   // (the pull cord / the master switch and the starter)
}

// ---- the helicopter's flight
const HS = [[0, 1.2, 1.9, 0.3], [0.72, 1.1, 0.3, 0.3], [-0.72, 1.1, 0.3, 0.3], [0, 1.6, -1.6, 0.3], [0, 1.68, -3.9, 0.2], [0, 1.9, -6.1, 0.25], [0.98, 0.15, 1.3, 0.15], [-0.98, 0.15, 1.3, 0.15], [0.98, 0.15, -1.4, 0.15], [-0.98, 0.15, -1.4, 0.15], [0, 2.3, -0.7, 0.3]];
const HM4 = new THREE.Matrix4(), HQ = new THREE.Quaternion(), HE = new THREE.Euler(), HV3 = new THREE.Vector3(), HP = new THREE.Vector3();
function heliStep(V, dt, I) {
  const G = window.ZA && window.ZA.G, st = G && G.stick && G.stick.m > 0.05 ? G.stick : null;
  const tiltIn = st ? clamp(st.y * 1.15, -1, 1) : (I.up ? 1 : 0) - (I.down ? 1 : 0);
  const yawIn = (I.left ? 1 : 0) - (I.right ? 1 : 0) || (st ? -clamp(st.x * 1.1, -1, 1) : 0);
  const liftIn = ((I.brake || TB.up) ? 1 : 0) - ((KEYC.c || TB.down) ? 1 : 0);
  // the engine: spools up on the starter, runs down without fuel; the tank drains with the work it does
  V.startT = (V.startT || 0) + dt;
  const pw = V.engineOn && V.fuel > 0 && V.hp > 0;
  if (pw) V.rpm = Math.min(1, V.rpm + dt / HELI.spool * (V.rpm < 0.25 ? 0.7 : 1.15));
  else V.rpm = Math.max(V.landed ? 0 : 0.78, V.rpm - dt / (V.landed ? 9 : 40));
  if (pw && V.rpm > 0.5) V.fuel = Math.max(0, V.fuel - HELI.burn * (0.35 + 0.65 * (V.landed ? 0 : 0.6 + 0.4 * Math.max(0, liftIn) + 0.3 * Math.abs(tiltIn))) * dt);
  if (V.engineOn && V.fuel <= 0) { V.engineOn = false; toast(V.landed ? 'Out of fuel.' : 'OUT OF FUEL — the engine\'s quit! Keep it level and get it down', 'bad'); oneShot('act/m_hiss_1', 0.25); }
  const fly = V.rpm >= 0.92 && pw, auto = !pw && !V.landed;   // power, or autorotating down without it
  if (V.landed && liftIn > 0 && !fly && V.engineOn && !(V.waitT > (E.C ? E.C.t : 0))) { V.waitT = (E.C ? E.C.t : 0) + 2.5; toast(`Spooling up… ${Math.round(V.rpm * 100)}% — wait for the rotor`, 'grey'); }
  // attitude: the nose tilts the way you push; the turn rate eases in; it banks into a turn with speed
  const hsp = Math.hypot(V.vx, V.vz);
  const tiltT = V.landed ? 0 : tiltIn * HELI.tilt * (tiltIn < 0 ? 0.7 : 1);
  V.pitch = damp(V.pitch, tiltT, 2.6, dt);
  const yrT = (V.landed ? (fly ? 0.45 : 0) : 1) * yawIn * HELI.yawR * (1 - 0.3 * smooth(5, 28, hsp));
  V.yr = damp(V.yr, yrT, 3.2, dt);
  V.yaw = wrapPi(V.yaw + V.yr * dt);
  // horizontal: thrust along the heading from the tilt, drag, and a little side-slip bleeding away
  const fx = Math.sin(V.yaw), fz = Math.cos(V.yaw), lx = Math.cos(V.yaw), lz = -Math.sin(V.yaw);
  if (!V.landed) {
    const thr = (fly ? 1 : auto ? 0.55 : 0) * HELI.thrust * Math.sin(V.pitch);
    const drag = 0.06 + 0.0028 * hsp;
    V.vx += (fx * thr - V.vx * drag) * dt; V.vz += (fz * thr - V.vz * drag) * dt;
    const vs = V.vx * lx + V.vz * lz; V.vx -= lx * vs * (1 - Math.exp(-1.3 * dt)); V.vz -= lz * vs * (1 - Math.exp(-1.3 * dt));
  } else { const k = Math.exp(-5 * dt); V.vx *= k; V.vz *= k; }
  // vertical: climb / sink / hold, a ceiling over the ground; no power: it comes down (pull up near the ground to cushion it)
  const gy = V.gy = Math.max(heliGround(V.x - lx * 0.9 + fx * 1.2, V.z - lz * 0.9 + fz * 1.2, V.y), heliGround(V.x + lx * 0.9 - fx * 1.2, V.z + lz * 0.9 - fz * 1.2, V.y), heliGround(V.x, V.z, V.y));
  const agl = V.y - gy;
  let vyT;
  if (fly) { vyT = liftIn > 0 ? HELI.climb : liftIn < 0 ? -HELI.sink * (agl < 4 ? 0.45 : 1) : 0; if (agl > HELI.maxAgl - 6) vyT = Math.min(vyT, (HELI.maxAgl - agl) * 0.6); }
  else if (auto) vyT = liftIn > 0 && agl < 6 ? -2.6 : liftIn < 0 ? -9 : -6.2;
  else vyT = V.landed ? 0 : -9;
  if (V.landed && !(fly && liftIn > 0)) vyT = 0;
  V.vy = damp(V.vy, vyT, fly ? 2.2 : 1.2, dt) + (!V.landed && fly && Math.abs(vyT) < 0.01 ? Math.sin((E.C ? E.C.t : 0) * 1.7) * 0.05 * dt : 0);
  if (V.landed && fly && liftIn > 0) { V.landed = false; V.vy = Math.max(V.vy, 0.6); oneShot('r/metal_hit_1', 0.08); }
  // move, then the world pushes back
  const ox = V.x, oy = V.y, oz = V.z;
  V.x += V.vx * dt; V.y += V.vy * dt; V.z += V.vz * dt;
  // the map's edge: a soft wall
  const Bd = W().bounds, m = 3;
  if (V.x < Bd.x0 + m || V.x > Bd.x1 - m || V.z < Bd.z0 + m || V.z > Bd.z1 - m) {
    const out = (V.x < Bd.x0 + m && V.vx < 0) || (V.x > Bd.x1 - m && V.vx > 0) || (V.z < Bd.z0 + m && V.vz < 0) || (V.z > Bd.z1 - m && V.vz > 0);
    V.x = clamp(V.x, Bd.x0 + m, Bd.x1 - m); V.z = clamp(V.z, Bd.z0 + m, Bd.z1 - m);
    if (out) { V.vx *= -0.2; V.vz *= -0.2; nag(V, 'That\'s as far as you can go — turn back'); }
  }
  // the ground (or a roof, a deck, the water)
  const g2 = Math.max(heliGround(V.x, V.z, V.y), gy - 0.0);
  if (V.y <= g2) {
    const sink = -V.vy, sp = Math.hypot(V.vx, V.vz);
    V.y = g2;
    if (!V.landed) {
      if (sink > HELI.landCrash || (sink > 2 && sp > 14) || Math.abs(V.roll) > 0.55) { crash(V, Math.max(sink, sp * 0.5)); return; }
      if (sink > HELI.landHard) { V.hp -= (sink - HELI.landHard) * 18; if (E.C) E.C.shake = Math.max(E.C.shake || 0, 0.5); thud(V, sink); if (rider) E.damage(rider, (sink - HELI.landHard) * 6, null, { crash: true }); toast('Hard landing!', 'bad'); if (V.hp <= 0) { crash(V, sink); return; } }
      else if (sink > 0.4) thud(V, sink * 0.5);
      if (waterY(V.x, V.z) != null) { crash(V, 6, true); return; }
      V.landed = true; V.vy = 0; V.pitch *= 0.3;
    }
    V.vy = Math.max(0, V.vy);
  } else if (V.landed && V.y > g2 + 0.05 && !(fly && liftIn > 0)) { V.y = Math.max(g2, V.y - 3 * dt); if (V.y <= g2 + 0.01) V.y = g2; }   // (a roof edge: settle down)
  // buildings, walls, poles, trees, hillsides: the cabin, the tail and the rotor's tips
  if (!V.landed || Math.hypot(V.x - ox, V.z - oz) > 0.001) {
    const hit = heliCollide(V); if (hit) {
      const sp = Math.hypot(V.vx, V.vy, V.vz), into = hit.n ? Math.max(0, -(V.vx * hit.n.x + V.vz * hit.n.z)) : sp;
      if ((hit.rotor && into > HELI.crashRotor) || into > HELI.crashBody) { crash(V, into); return; }
      V.x = ox + (hit.n ? hit.n.x * 0.08 : 0); V.y = Math.max(oy, gy); V.z = oz + (hit.n ? hit.n.z * 0.08 : 0);
      if (hit.n) { const vn = V.vx * hit.n.x + V.vz * hit.n.z; if (vn < 0) { V.vx -= 1.4 * vn * hit.n.x; V.vz -= 1.4 * vn * hit.n.z; } } else { V.vx *= -0.3; V.vz *= -0.3; V.vy = Math.min(V.vy, 0); }
      if (into > 1.2) { V.hp -= into * (hit.rotor ? 7 : 4); thud(V, into); if (E.C) E.C.shake = Math.max(E.C.shake || 0, Math.min(0.7, into * 0.1)); if (hit.rotor) toast('The rotor clipped something!', 'bad'); if (V.hp <= 0) { crash(V, into + 4); return; } }
    }
  }
  V.v = Math.hypot(V.vx, V.vz) * (V.vx * fx + V.vz * fz >= 0 ? 1 : -1);
  V.agl = V.y - V.gy;
  // bank: into the turn with speed, and with the side drift
  const rollT = V.landed ? 0 : -clamp(V.yr * hsp * 0.045 + yawIn * 0.05, -0.5, 0.5);
  V.roll = damp(V.roll, rollT, 2.4, dt);
}
function heliCollide(V) {
  const w = W(); V.g.updateMatrixWorld(true);
  HE.set(V.pitch, V.yaw, V.roll, 'YXZ'); HQ.setFromEuler(HE); HM4.compose(HP.set(V.x, V.y, V.z), HQ, HV3.set(1, 1, 1));
  waterBoxes(true);
  try {
    for (const [x, y, z, r] of HS) {
      tv.set(x, y, z).applyMatrix4(HM4);
      if (tv.y < V.gy + 0.25) continue;   // (skids on the ground: the ground's job)
      const h = boxHit(tv.x, tv.z, tv.y, r);
      if (h) { const l = Math.hypot(h.dx, h.dz) || 1; return { n: { x: h.dx / l, z: h.dz / l }, rotor: false }; }
      if (inHouse(tv.x, tv.z, tv.y)) return { n: null, rotor: false };
      if (terrain(tv.x, tv.z) > tv.y + 0.05) return { n: null, rotor: false };
    }
    const R = V.U.R - 0.25, n = mobile() ? 8 : 12, off = (V.frameN = ((V.frameN || 0) + 1) % 2) * Math.PI / n;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + off; tv.set(Math.cos(a) * R, 2.8, -0.12 + Math.sin(a) * R).applyMatrix4(HM4);
      if (tv.y < V.gy + 1.2) continue;
      const h = boxHit(tv.x, tv.z, tv.y, 0.12);
      if (h) { const l = Math.hypot(h.dx, h.dz) || 1; return { n: { x: h.dx / l, z: h.dz / l }, rotor: true }; }
      if (inHouse(tv.x, tv.z, tv.y) || terrain(tv.x, tv.z) > tv.y) { const d = Math.hypot(tv.x - V.x, tv.z - V.z) || 1; return { n: { x: (V.x - tv.x) / d, z: (V.z - tv.z) / d }, rotor: true }; }
    }
  } finally { waterBoxes(false); }
  return null;
}
function thud(V, sp) { tv.set(V.x, V.y + 0.6, V.z); if (E.SND.impact) E.SND.impact(tv.clone(), 'metal', Math.min(2, sp / 4)); E.noise(tv, 20 + sp * 3); }
// a crash: it comes down in pieces and burns; you're thrown clear, hurt (or worse)
function crash(V, sp, water = false) {
  V.wreck = true; V.engineOn = false; V.rpm = 0; V.hp = 0; V.landed = true; V.vx = V.vy = V.vz = V.yr = 0;
  V.y = heliGround(V.x, V.z, V.y + 0.5); V.pitch = 0.08; V.roll = 0.32;
  wreckLook(V);
  tv.set(V.x, V.y + 1.2, V.z);
  if (E.fx) { if (E.fx.explosion && !water) E.fx.explosion(tv.clone(), 0.6, { noDamage: true }); if (E.fx.smokePuff) E.fx.smokePuff(tv, 6, 1.6, 0.15); }
  if (E.SND.impact) { E.SND.impact(tv.clone(), 'metal', 2); E.SND.impact(tv.clone(), 'concrete', 2); }
  if (E.SND.glass) E.SND.glass(tv.clone(), 1);
  E.noise(tv, 90); if (E.C) E.C.shake = Math.max(E.C.shake || 0, 1.1);
  const P = rider;
  if (P && cur === V) {
    const at = outSpot(V, 0) || fallSpot(V);
    finishOut(V, P, at);
    if (P.alive) E.damage(P, clamp(16 + sp * 2.4, 20, 70), null, { crash: true });
    toast('CRASHED! You were thrown clear…', 'bad');
  }
  if (NET.isOnline()) NET.event('zaAir', { a: 'crash', i: V.idx, x: r2(V.x), y: r2(V.y), z: r2(V.z), yaw: r2(V.yaw) });
}
function wreckLook(V) {
  const U = V.U; if (U.burnt) return;
  U.burnt = true; U.paint.color.setHex(0x3a3430); U.paint.roughness = 0.9;
  U.blades.forEach((b, i) => { b.scale.x = 0.35 + 0.1 * i; }); U.disc.visible = false; U.tdisc.visible = false;
  for (const m of [U.navR, U.navG, U.beaconM, U.strobeM, U.lensM]) m.emissiveIntensity = 0; U.beam.visible = false;
  V.smokeT = 0; V.burnT = 90;
}
function unwreck(V) {
  const U = V.U; V.wreck = false; if (!U.burnt) return; U.burnt = false;
  U.paint.color.setHex(0xffffff); U.paint.roughness = 0.32; U.blades.forEach(b => { b.scale.x = 1; });
}

// ---- the boat: throttle, the helm, a wake; the river's current; the banks and the dock push back
function boatStep(V, dt, I) {
  const G = window.ZA && window.ZA.G;
  V.startT = (V.startT || 0) + dt;
  const want = V.wantOut, on = V.engineOn && V.fuel > 0 && V.startT > 0.5;
  const thrT = want ? 0 : (I.up ? 1 : 0) - (I.down ? 1 : 0);
  V.thr = damp(V.thr, on ? thrT : 0, 4, dt);
  if (on) V.fuel = Math.max(0, V.fuel - BOAT.burn * (0.15 + 0.85 * Math.abs(V.thr)) * dt);
  if (V.engineOn && V.fuel <= 0) { V.engineOn = false; toast('Out of fuel — you\'re drifting', 'bad'); }
  const st = (I.left ? 1 : 0) - (I.right ? 1 : 0) || (() => { const ax = I.steerX ?? (G && G.input ? G.input.steerX || 0 : 0); return Math.abs(ax) > 0.08 ? -clamp(ax, -1, 1) : 0; })();
  V.steer = damp(V.steer, st * 0.6, 5, dt);
  const v = V.v, a = V.thr > 0 ? V.thr * BOAT.acc * Math.max(0, 1 - v / BOAT.vmax) : V.thr * BOAT.back * Math.max(0, 1 + v / 4.5);
  const drag = (0.22 + 0.035 * Math.abs(v)) * v + (want ? Math.sign(v) * 2.5 : 0);
  V.v = v + (a - drag) * dt;
  if (Math.abs(V.v) < 0.03 && !thrT) V.v = 0;
  // the helm: the outboard swings and pushes the stern round (with prop wash even when slow)
  const yr = V.steer * (clamp(0.18 + Math.abs(V.v) * 0.085, 0, 0.85) * Math.sign(V.v || 1) + Math.abs(V.thr) * 0.45 * (V.thr >= 0 ? 1 : -1));
  V.yr = damp(V.yr, yr, 3, dt);
  const hx = Math.sin(V.yaw), hz = Math.cos(V.yaw), lx = Math.cos(V.yaw), lz = -Math.sin(V.yaw);
  let wx = hx * V.v + lx * V.vs, wz = hz * V.v + lz * V.vs;
  V.yaw = wrapPi(V.yaw + V.yr * dt);
  const h2x = Math.sin(V.yaw), h2z = Math.cos(V.yaw), l2x = Math.cos(V.yaw), l2z = -Math.sin(V.yaw);
  V.v = wx * h2x + wz * h2z; V.vs = (wx * l2x + wz * l2z) * Math.exp(-1.6 * dt);
  // the current (the river runs south to the sea)
  let cx = 0, cz = 0; if (V.z < 114 && W().mapId === 'jungle') { const d = -25 + 22 * Math.sin((V.z + 1 + 95) * 0.022) - (-25 + 22 * Math.sin((V.z + 95) * 0.022)), l = Math.hypot(d, 1); cx = d / l * 0.45; cz = 1 / l * 0.45; }
  const ox = V.x, oz = V.z;
  V.x += (h2x * V.v + l2x * V.vs + cx) * dt; V.z += (h2z * V.v + l2z * V.vs + cz) * dt;
  boatCollide(V, ox, oz);
  V.agl = 0; V.gy = BOAT.water;
}
const BS = [[0, 2.55], [0.62, 1.7], [-0.62, 1.7], [1.0, 0.2], [-1.0, 0.2], [0.95, -2.5], [-0.95, -2.5], [0, -2.6]];
function boatCollide(V, ox, oz) {
  const w = W(); let worst = 0, nx = 0, nz = 0;
  waterBoxes(true);
  try {
    for (let pass = 0; pass < 2; pass++) for (const [lx, lz] of BS) {
      const q = toWorld(V, lx, lz);
      // too shallow here: push back towards deeper water (down the slope of the bed)
      const t = terrain(q.x, q.z);
      if (t > BOAT.deep) {
        const gx = terrain(q.x + 0.5, q.z) - terrain(q.x - 0.5, q.z), gz = terrain(q.x, q.z + 0.5) - terrain(q.x, q.z - 0.5), l = Math.hypot(gx, gz) || 1;
        const push = Math.min(0.25, (t - BOAT.deep) * 0.6 + 0.02); V.x -= gx / l * push; V.z -= gz / l * push;
        if (push > worst) { worst = push; nx = -gx / l; nz = -gz / l; }
      }
      // the dock, the piles, the big boat, rocks: solid boxes at the waterline
      const h = boxHit(q.x, q.z, 0.8, 0.3);
      if (h) { V.x += h.dx; V.z += h.dz; const l = Math.hypot(h.dx, h.dz); if (l > worst) { worst = l; nx = h.dx / l; nz = h.dz / l; } }
    }
  } finally { waterBoxes(false); }
  const Bd = w.bounds; V.x = clamp(V.x, Bd.x0 + 3, Bd.x1 - 3); V.z = clamp(V.z, Bd.z0 + 3, Bd.z1 - 3);
  if (!worst) return;
  const hx = Math.sin(V.yaw), hz = Math.cos(V.yaw), lx = Math.cos(V.yaw), lz = -Math.sin(V.yaw);
  const wx = hx * V.v + lx * V.vs, wz = hz * V.v + lz * V.vs, vn = wx * nx + wz * nz;
  if (vn >= 0) return;
  const ox2 = wx - 1.3 * vn * nx, oz2 = wz - 1.3 * vn * nz;
  V.v = (ox2 * hx + oz2 * hz) * 0.8; V.vs = ox2 * lx + oz2 * lz;
  if (-vn > 2.5 && !(V.bumpT > (E.C ? E.C.t : 0))) { V.bumpT = (E.C ? E.C.t : 0) + 0.5; thud(V, -vn); if (E.C) E.C.shake = Math.max(E.C.shake || 0, Math.min(0.5, -vn * 0.06)); if (-vn > 6 && rider) E.damage(rider, (-vn - 6) * 3, null, { crash: true }); }
}

// ---------------------------------------------------------------- how it looks this frame
function look(V, dt) {
  const U = V.U, g = V.g, t = E.C ? E.C.t : performance.now() / 1000;
  if (V.kind === 'heli') {
    g.position.set(V.x, V.y, V.z); g.rotation.set(0, V.yaw, 0);
    U.body.rotation.set(V.pitch, 0, V.roll, 'YXZ');
    if (!V.wreck) {
      V.rot += V.rpm * 6.6 * Math.PI * 2 * dt; V.trot += V.rpm * 32 * dt;
      U.rotor.rotation.y = V.rot % (Math.PI * 2); U.tail.rotation.x = V.trot % (Math.PI * 2);
      const blur = smooth(0.35, 0.8, V.rpm);
      U.disc.visible = blur > 0.02; U.disc.material.opacity = blur * 0.85;
      for (const b of U.blades) b.visible = blur < 0.97; U.tdisc.visible = blur > 0.02; U.tdisc.material.opacity = blur * 0.7; for (const b of U.tailBlades) b.visible = blur < 0.9;
      // lights: nav lights and the beacon with the battery on; the searchlight at night in the air
      const pwr = V.rpm > 0.05 || V === cur;
      U.navR.emissiveIntensity = U.navG.emissiveIntensity = pwr ? 1.6 : 0;
      U.beaconM.emissiveIntensity = pwr && (t % 1.1) < 0.12 ? 4 : 0;
      U.strobeM.emissiveIntensity = pwr && ((t + 0.5) % 1.4) < 0.06 ? 6 : 0;
      const night = smooth(0.25, 0.6, W().night || 0), beam = pwr && night > 0 && V.rpm > 0.6 && (V.agl || 0) > 1.5;
      U.lensM.emissiveIntensity = beam ? 3 : 0; U.beam.visible = beam; if (beam) U.beam.material.opacity = 0.07 * night;
      U.panelM.emissiveIntensity = pwr ? 0.25 + 0.6 * night : 0;
    } else if (dt > 0) {   // a wreck smoulders (fire for a while, then smoke)
      V.smokeT = (V.smokeT || 0) - dt; V.burnT = Math.max(0, (V.burnT || 0) - dt);
      if (V.smokeT <= 0 && E.fx) { V.smokeT = mobile() ? 0.35 : 0.2; tv.set(V.x, V.y + 1.6, V.z - 0.6); if (E.fx.smokePuff) E.fx.smokePuff(tv, 1, 1.3, 0.12); if (V.burnT > 0 && E.fx.fire) E.fx.fire(tv, 1); }
    }
  } else {
    V.bob += dt;
    const sea = V.z > 116 ? 1.6 : 1, sp = Math.abs(V.v);
    const plane = smooth(1.5, 6, sp) * (1 - 0.45 * smooth(8, 13, sp));
    const bobY = Math.sin(V.bob * 1.3) * 0.035 * sea + Math.sin(V.bob * 0.7 + 1) * 0.03 * sea;
    V.y = BOAT.water - BOAT.draft + bobY + plane * 0.08;
    const pT = -0.085 * plane - 0.03 * Math.max(0, V.thr) + Math.sin(V.bob * 1.1) * 0.012 * sea;
    const rT = -clamp((V.yr || 0) * sp * 0.035, -0.16, 0.16) + Math.sin(V.bob * 0.9 + 2) * 0.02 * sea;
    V.pitch = dt > 0 ? damp(V.pitch, pT, 2.5, dt) : pT; V.roll = dt > 0 ? damp(V.roll, rT, 2.5, dt) : rT;
    g.position.set(V.x, V.y, V.z); g.rotation.set(0, V.yaw, 0); U.hull.rotation.set(V.pitch, 0, V.roll, 'YXZ');
    U.motor.rotation.y = -(V.steer || 0) * 0.5; U.wheel.rotation.z = (V.steer || 0) * 2.2;
    V.spin += (V.engineOn ? 6 + Math.abs(V.thr) * 40 : 0) * dt * (V.thr < -0.05 ? -1 : 1); U.prop.rotation.z = V.spin;
  }
}

// ---------------------------------------------------------------- the seated pose (pilot / driver: seat 0, passenger: 1)
const SV = new THREE.Vector3(), SH = new THREE.Vector3(), FWD = new THREE.Vector3(), LEFT = new THREE.Vector3(), DOWN = new THREE.Vector3();
function sitIn(u, V, k, dt) {
  const s = u.s, piv = s.pivot, B = s.B, U = V.U, S = U.seats[k], frame = V.kind === 'heli' ? U.body : U.hull;
  if (!B || !B.Hips) return;
  s.vel.set(0, 0, 0); s.speed = 0; s.yaw = s.aimYaw = s.moveA = V.yaw;
  frame.updateMatrixWorld(true);
  piv.position.set(V.x, V.y, V.z); piv.quaternion.copy(frame.getWorldQuaternion(tq)); piv.updateMatrixWorld(true);
  S.hip.getWorldPosition(SV); B.Hips.getWorldPosition(SH);
  piv.position.add(SV.sub(SH)); piv.updateMatrixWorld(true);
  // the soldier's own ground keeping: sat at this height, never "falling" out of the sky
  s.gy = s.gyT = V.y; s.pos.gy = V.y; if (s.jump) { s.jump.st = 'ground'; s.jump.y = 0; s.jump.fall = false; s.jump.vy = 0; }
  FWD.set(0, 0, 1).applyQuaternion(piv.quaternion); LEFT.set(1, 0, 0).applyQuaternion(piv.quaternion); DOWN.set(0, -1, 0).applyQuaternion(piv.quaternion);
  addTurn(B.Spine, LEFT, -0.14); addTurn(B.Spine1, LEFT, -0.06); addTurn(B.Neck, LEFT, 0.1); addTurn(B.Head, LEFT, 0.08);
  for (const side of [-1, 1]) { const nm = side > 0 ? 'Right' : 'Left'; S.feet[side > 0 ? 0 : 1].getWorldPosition(SV); leg(B[nm + 'UpLeg'], B[nm + 'Leg'], B[nm + 'Foot'], B[nm + 'ToeBase'], SV, side); }
  for (const side of [-1, 1]) {
    S.hands[side > 0 ? 1 : 0].getWorldPosition(SV);
    if (k === 0 && V.kind === 'boat' && U.wheel) { SV.set(-side * 0.15, 0.02, 0); U.wheel.localToWorld(SV); }   // both hands on the wheel (it turns them)
    const out = tv2.copy(LEFT).multiplyScalar(-side);
    const f = tv.copy(FWD).multiplyScalar(0.55).addScaledVector(DOWN, 0.35).addScaledVector(out, -0.2).normalize();
    s.reach(side, { p: SV, f, s: tv2.clone().negate(), curl: 1 }, 1);
  }
}
const la = new THREE.Vector3(), lb = new THREE.Vector3(), lc = new THREE.Vector3(), ld = new THREE.Vector3(), le = new THREE.Vector3();
function leg(up, lo, foot, toe, target, side) {   // two bones: hip → knee → ankle on the target, the knee out in front
  if (!up || !lo || !foot) return;
  up.getWorldPosition(la); lo.getWorldPosition(lb); foot.getWorldPosition(lc);
  const l1 = la.distanceTo(lb), l2 = lb.distanceTo(lc);
  const dv = ld.copy(target).sub(la); let dist = dv.length(); if (dist < 1e-4) return;
  const dn = dv.divideScalar(dist); dist = clamp(dist, Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.999);
  const cosA = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
  const pole = le.copy(FWD).addScaledVector(UPV, 0.3).addScaledVector(LEFT, -side * 0.12);
  pole.addScaledVector(dn, -pole.dot(dn)); if (pole.lengthSq() < 1e-6) pole.copy(FWD); pole.normalize();
  const knee = lb.copy(la).addScaledVector(dn, l1 * cosA).addScaledVector(pole, l1 * sinA);
  aimBone(up, lo, lc.copy(knee).sub(la), 1);
  lo.getWorldPosition(lb);
  aimBone(lo, foot, lc.copy(target).sub(lb), 1);
  if (toe) aimBone(foot, toe, lc.copy(FWD).addScaledVector(DOWN, 0.25), 0.85);
}

// ---------------------------------------------------------------- the camera (drive.js cameraTarget)
export function camera(V0, camT) {
  const V = V0.passenger ? V0.A : V0;
  if (V.kind === 'heli') { camT.pos.set(V.x, V.y + 1.7, V.z); camT.dist = 10.5 + Math.min(4, Math.hypot(V.vx, V.vz) * 0.12); camT.height = 1.6; camT.fov = 60 + Math.min(10, Math.hypot(V.vx, V.vz) * 0.3); camT.yaw = V.yaw; }
  else { camT.pos.set(V.x, V.y + 1.3, V.z); camT.dist = 7.2; camT.height = 1.2; camT.fov = 58 + Math.min(10, Math.abs(V.v) * 0.6); camT.yaw = V.v < -0.5 ? dampAngle(camT.yaw, V.yaw, 0.8, 1 / 60) : V.yaw; }
  camT.kind = V.kind; camT.speed = Math.abs(V.v || 0);
  return camT;
}
export function hudInfo(V0) {
  const V = V0.passenger ? V0.A : V0;
  return { spd: Math.round(Math.abs(V.v || 0) * 3.6), fuel: V.fuel, alt: V.kind === 'heli' ? Math.max(0, Math.round(V.agl || 0)) : null, spool: V.kind === 'heli' && V.engineOn && V.rpm < 0.92 ? Math.round(V.rpm * 100) : null, pass: !!V0.passenger };
}

// ---------------------------------------------------------------- the downwash: dust (spray over water) blown out under it
function downwash(V, dt) {
  if (!E.fx || !E.fx.dust || V.wreck) return;
  const agl = V.agl ?? (V.y - (V.gy || 0)); if (V.rpm < 0.4 || agl > 16) return;
  const k = V.rpm * (1 - agl / 16), rate = k * (mobile() ? 9 : 24);
  V.dustAcc = (V.dustAcc || 0) + rate * dt;
  if (V.dustAcc < 1) return;
  const gk = W().groundKind ? W().groundKind(V.x, V.z) : 'dirt', wet = waterY(V.x, V.z) != null;
  const col = wet ? [0.82, 0.86, 0.88] : { sand: [0.66, 0.55, 0.4], dirt: [0.48, 0.4, 0.3], gravel: [0.5, 0.46, 0.4], grass: [0.42, 0.42, 0.32], mud: [0.36, 0.3, 0.22], leaves: [0.4, 0.36, 0.26] }[gk] || [0.52, 0.5, 0.47];
  const lit = 0.35 + 0.65 * (W().daylight ?? 1);
  while (V.dustAcc >= 1) {
    V.dustAcc -= 1;
    const a = Math.random() * Math.PI * 2, r = rnd(1.5, 6.5) * (1 + agl / 12);
    const x = V.x + Math.cos(a) * r, z = V.z + Math.sin(a) * r, gy = wet ? (waterY(x, z) ?? V.gy) : W().groundY(x, z, (V.gy || 0) + 0.5, false);
    tv.set(x, gy + 0.05, z); const c3 = [col[0] * lit, col[1] * lit, col[2] * lit], out = rnd(3, 7) * k * (1.4 - r / 10);
    if (E.fx.blow) { E.fx.blow(tv, Math.cos(a) * out, Math.sin(a) * out, c3, rnd(1.0, 1.8) * (0.6 + k * 0.6)); if (wet && E.fx.splash && Math.random() < 0.5) E.fx.splash(tv, Math.cos(a) * out * 0.6, 1.5, Math.sin(a) * out * 0.6, 3, 1); }   // [design] blown OUT from under the rotor (a ring of spray over water)
    else E.fx.dust(tv, 1, c3, rnd(1.4, 2.6) * (0.6 + k * 0.6));
  }
}

// ---------------------------------------------------------------- the wake: a foam ribbon laid behind the stern
const WAKEN = 44;
let FOAM = null;
function foamTex() {
  if (FOAM) return FOAM;
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d');
  // across the ribbon: the two white edges of the V (the bow waves spreading), churned prop wash down the middle
  const gr = g.createLinearGradient(0, 0, 64, 0);
  for (const [o, a] of [[0, 0], [0.06, 0.75], [0.16, 0.25], [0.32, 0.12], [0.5, 0.55], [0.68, 0.12], [0.84, 0.25], [0.94, 0.75], [1, 0]]) gr.addColorStop(o, `rgba(255,255,255,${a})`);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 128);
  g.globalCompositeOperation = 'destination-out';   // broken up into bubbles and streaks
  for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(0,0,0,${(0.2 + Math.random() * 0.5).toFixed(2)})`; g.beginPath(); g.ellipse(Math.random() * 64, Math.random() * 128, 1 + Math.random() * 3, 2 + Math.random() * 7, 0, 0, 7); g.fill(); }
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 90; i++) { const x = Math.random() * 64; g.fillStyle = `rgba(255,255,255,${(Math.random() * 0.5).toFixed(2)})`; g.beginPath(); g.ellipse(x, Math.random() * 128, 0.8 + Math.random() * 1.6, 2 + Math.random() * 5, 0, 0, 7); g.fill(); }
  FOAM = new THREE.CanvasTexture(c); FOAM.wrapT = THREE.RepeatWrapping; FOAM.colorSpace = THREE.SRGBColorSpace; return FOAM;
}
function makeWake() {
  const pos = new Float32Array(WAKEN * 2 * 3), col = new Float32Array(WAKEN * 2 * 4).fill(1), uv = new Float32Array(WAKEN * 2 * 2), idx = [];
  for (let i = 0; i < WAKEN - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: foamTex(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  m.frustumCulled = false; m.renderOrder = 3; m.visible = false; E.scene.add(m);
  const P = [];
  return {
    m, P,
    add(x, z, yaw, sp, t) { P.unshift({ x, z, yaw, sp, t }); if (P.length > WAKEN) P.pop(); },
    clear() { P.length = 0; m.visible = false; },
    dispose() { E.scene.remove(m); g.dispose(); m.material.dispose(); },
    draw(now, life, y) {
      const n = Math.min(P.length, WAKEN); if (n < 2) { m.visible = false; return; }
      m.visible = true; let dist = 0;
      for (let i = 0; i < WAKEN; i++) {
        const q = P[Math.min(i, n - 1)], age = now - q.t, k = i < n ? clamp(1 - age / life, 0, 1) : 0;
        if (i > 0 && i < n) dist += Math.hypot(q.x - P[i - 1].x, q.z - P[i - 1].z);
        const w = 0.55 + age * (0.5 + q.sp * 0.16), c = Math.cos(q.yaw), s = Math.sin(q.yaw);
        pos[i * 6] = q.x + c * w; pos[i * 6 + 1] = y; pos[i * 6 + 2] = q.z - s * w;
        pos[i * 6 + 3] = q.x - c * w; pos[i * 6 + 4] = y; pos[i * 6 + 5] = q.z + s * w;
        const a = i === 0 ? 0 : k * clamp(q.sp / 6, 0.15, 1);   // (fades in from the transom, out with age)
        col[i * 8 + 3] = a; col[i * 8 + 7] = a;
        const v = dist / 6 - now * 0.05; uv[i * 4] = 0; uv[i * 4 + 1] = v; uv[i * 4 + 2] = 1; uv[i * 4 + 3] = v;
      }
      g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; g.attributes.uv.needsUpdate = true;
      m.material.color.setScalar(0.35 + 0.65 * (W().daylight ?? 1));
    },
  };
}
function wakeStep(V, dt) {
  const t = E.C ? E.C.t : performance.now() / 1000, Wk = V.wake; if (!Wk) return;
  const st = toWorld(V, 0, -2.6), sp = Math.abs(V.v), last = Wk.P[0];
  if (sp > 0.6 && (!last || Math.hypot(st.x - last.x, st.z - last.z) > 0.7 || t - last.t > 0.4)) Wk.add(st.x, st.z, V.yaw, sp, t);
  // the newest point rides with the stern, so the ribbon starts right at the transom
  if (Wk.P.length && sp > 0.6) { const q = Wk.P[0]; if (t - q.t < 0.4) { q.x = st.x; q.z = st.z; q.yaw = V.yaw; } }
  Wk.draw(t, 4.5, BOAT.water + 0.04);
  // spray off the bow when she's going
  if (sp > 3.5 && E.fx && E.fx.dust && Math.random() < dt * (mobile() ? 5 : 12) * Math.min(1, sp / 8)) { const sd = Math.random() < 0.5 ? 1 : -1, b = toWorld(V, sd * 0.8, 1.6); tv.set(b.x, BOAT.water + 0.15, b.z);
    if (E.fx.splash) { const c = Math.cos(V.yaw), s = Math.sin(V.yaw); E.fx.splash(tv, sd * c * sp * 0.25, 1.2 + sp * 0.12, -sd * s * sp * 0.25, mobile() ? 3 : 5, 1); } else E.fx.dust(tv, 1, [0.85, 0.88, 0.9], 0.9); }   // [design] the bow wave thrown out to the side
  if (sp > 1.5 && E.fx && E.fx.splash && Math.random() < dt * (mobile() ? 3 : 7)) { const st2 = toWorld(V, (Math.random() - 0.5) * 0.6, -2.5); tv.set(st2.x, BOAT.water + 0.05, st2.z); E.fx.splash(tv, 0, 0.6 + sp * 0.05, 0, 2, 0.8); }   // [design] the prop churning white at the stern
}

// ---------------------------------------------------------------- sound: the rotor (a recorded turbine, chopped by the blades), the outboard
const SND = { nb: null };
function noiseBuf(AC) { if (SND.nb) return SND.nb; const b = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return SND.nb = b; }
function sndMake(V) {
  const A = H.audio(); if (!A) return null; const { AC, OUT } = A; if (!AC || AC.state === 'closed') return null;
  const S = { out: AC.createGain(), srcs: [] }; S.out.gain.value = 0; S.out.connect(OUT);
  const loop = (buf, rate) => { const s = AC.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(); S.srcs.push(s); return s; };
  if (V.kind === 'heli') {
    // the blade slap: the turbine recording and a wash of air, both chopped at the blade-pass rate (2 blades × ~6.6 rev/s)
    S.chop = AC.createGain(); S.chop.gain.value = 0.5; S.chop.connect(S.out);
    S.lfo = AC.createOscillator(); S.lfo.type = 'sine'; S.lfo.frequency.value = 2; S.lfoG = AC.createGain(); S.lfoG.gain.value = 0.45; S.lfo.connect(S.lfoG).connect(S.chop.gain); S.lfo.start(); S.srcs.push(S.lfo);
    S.air = AC.createBiquadFilter(); S.air.type = 'bandpass'; S.air.frequency.value = 160; S.air.Q.value = 0.7; S.airG = AC.createGain(); S.airG.gain.value = 0.7;
    loop(noiseBuf(AC), 1).connect(S.air).connect(S.airG).connect(S.chop);
    S.turbG = AC.createGain(); S.turbG.gain.value = 0; S.lp = AC.createBiquadFilter(); S.lp.type = 'lowpass'; S.lp.frequency.value = 1400;
    S.whineG = AC.createGain(); S.whineG.gain.value = 0; S.hp = AC.createBiquadFilter(); S.hp.type = 'highpass'; S.hp.frequency.value = 1800;
    H.loadBuf('act/j_gen').then(b => { if (S.dead) return; S.gen = loop(b, 0.6); S.gen.connect(S.lp).connect(S.turbG).connect(S.chop); S.gen2 = loop(b, 1.4); S.gen2.connect(S.hp).connect(S.whineG).connect(S.out); }).catch(() => { });
  } else {
    S.motG = AC.createGain(); S.motG.gain.value = 0; S.motG.connect(S.out);
    S.washG = AC.createGain(); S.washG.gain.value = 0; S.washG.connect(S.out);
    H.loadBuf('act/mp_mower').then(b => { if (S.dead) return; S.mot = loop(b, 0.8); S.mot.connect(S.motG); }).catch(() => { });
    H.loadBuf('act/j_slosh').then(b => { if (S.dead) return; S.wash = loop(b, 1); S.wash.connect(S.washG); }).catch(() => { });
  }
  return S;
}
function sndStop(V) { const S = V.snd; if (!S) return; S.dead = true; V.snd = null; for (const s of S.srcs) { try { s.stop(); } catch { } } try { S.out.disconnect(); } catch { } }
function sounds(V, dt, mine) {
  const P = E.getP && E.getP(); if (!P) return;
  const d = mine ? 0 : Math.hypot(V.x - P.s.pos.x, V.y - P.s.pos.y, V.z - P.s.pos.z);
  const live = V.kind === 'heli' ? V.rpm > 0.02 && !V.wreck : V.engineOn || Math.abs(V.v) > 0.5;
  const reach = V.kind === 'heli' ? 220 : 60;
  if (!live || d > reach) { if (V.snd) { const S = V.snd, A = H.audio(); if (A && A.AC) S.out.gain.setTargetAtTime(0, A.AC.currentTime, 0.2); V.sndOffT = (V.sndOffT || 0) + dt; if (V.sndOffT > 1.5) sndStop(V); } return; }
  V.sndOffT = 0;
  const A = H.audio(); if (!A || !A.AC || A.AC.state !== 'running') return;
  const S = V.snd || (V.snd = sndMake(V)); if (!S) return;
  const t = A.AC.currentTime, fall = mine ? 1 : clamp(1 - d / reach, 0, 1) ** 2 * (V.kind === 'heli' ? 1.2 : 0.8);
  if (V.kind === 'heli') {
    const r = V.rpm, load = V.landed ? 0 : 0.3 + Math.abs(V.vy || 0) * 0.05 + Math.abs(V.pitch || 0);
    S.out.gain.setTargetAtTime((0.12 + 0.5 * r) * fall * (mine ? 0.8 : 1), t, 0.1);
    S.lfo.frequency.setTargetAtTime(Math.max(0.5, r * 13.2), t, 0.1);
    S.lfoG.gain.setTargetAtTime(0.25 + 0.25 * smooth(0.3, 0.9, r) + load * 0.1, t, 0.1);
    S.airG.gain.setTargetAtTime(0.3 + 0.9 * r * r + load * 0.4, t, 0.1); S.air.frequency.setTargetAtTime(110 + 90 * r, t, 0.1);
    S.turbG.gain.setTargetAtTime(0.35 + 0.5 * r, t, 0.1); if (S.gen) S.gen.playbackRate.setTargetAtTime(0.45 + 0.55 * r + load * 0.08, t, 0.15);
    S.whineG.gain.setTargetAtTime(0.06 + 0.16 * r, t, 0.1); if (S.gen2) S.gen2.playbackRate.setTargetAtTime(0.7 + 1.1 * r, t, 0.2);
  } else {
    const th = Math.abs(V.thr || 0), sp = Math.abs(V.v || 0);
    S.out.gain.setTargetAtTime(0.6 * fall, t, 0.1);
    S.motG.gain.setTargetAtTime(V.engineOn ? 0.16 + 0.32 * th : 0, t, 0.12); if (S.mot) S.mot.playbackRate.setTargetAtTime(0.62 + 0.75 * th + sp * 0.02, t, 0.15);
    S.washG.gain.setTargetAtTime(clamp(sp / 10, 0, 1) * 0.5, t, 0.15); if (S.wash) S.wash.playbackRate.setTargetAtTime(0.85 + sp * 0.03, t, 0.2);
  }
}
function oneShot(path, gain) { try { const A = H.audio(); if (!A || !A.AC) return; H.loadBuf(path).then(b => { const s = A.AC.createBufferSource(); s.buffer = b; const g = A.AC.createGain(); g.gain.value = gain; s.connect(g).connect(A.OUT); s.start(); }).catch(() => { }); } catch { } }

// ---------------------------------------------------------------- every frame, in or out: the rest of them (drive.js tick)
let FRAME = 0;
export function tick(dt) {
  if (!E) return;
  const online = NET.isOnline(), pl = online ? NET.players() : null;
  for (const V of crafts) {
    if (V === cur) continue;
    if (PASS && PASS.A === V) continue;   // (passengerStep moves it)
    const p = online ? pl.find(q => !q.me && q.veh && (q.veh[0] === 'h' || q.veh[0] === 'w') && crafts[q.veh[1]] === V) : null;
    if (p) { remoteFollow(V, p.veh, dt); V.remoteT = 1.2; V.remote = p.id; }
    else if (V.remoteT > 0) { V.remoteT -= dt; if (V.remoteT <= 0) { V.remote = null; V.engineOn = false; } }
    if (!p && V.kind === 'heli') {   // nobody flying it: the rotor runs down, it sits on the ground
      if (V.rpm > 0) V.rpm = Math.max(0, V.rpm - dt / 9);
      if (!V.wreck && !V.remote) { const g = heliGround(V.x, V.z, V.y); if (V.y > g + 0.01) { V.y = Math.max(g, V.y - 6 * dt); } V.agl = V.y - g; V.landed = V.y <= g + 0.02; V.pitch = damp(V.pitch, 0, 3, dt); V.roll = damp(V.roll, 0, 3, dt); }
    }
    if (!p && V.kind === 'boat' && !V.remote) { V.thr = damp(V.thr || 0, 0, 3, dt); V.v = damp(V.v || 0, 0, 0.6, dt); }
    const near = cullNear(V);
    if (near) { look(V, dt); if (V.kind === 'boat') wakeStep(V, dt); else if (V.rpm > 0.4) downwash(V, dt); }
    sounds(V, dt, false);
    if (online && p) seatRemote(V, p, pl, dt);
  }
  // my own craft: whoever's in the other seat
  if (online && cur && !cur.passenger) for (const q of pl) { if (q.me || !q.veh || q.veh[0] !== 'hp' || q.veh[1] !== NET.localId || !q.unit || !q.unit.s) continue; showSeated(q.unit, cur, 1, dt); }
  if (PASS) { if (!online) passengerOff(null, true); else passengerTick(); }
  // a friend who got out: their body takes the floor where they stepped out (a dock, a bank, a roof), not the river bed
  for (const [u, S] of SEATED) if (S.f !== FRAME) { SEATED.delete(u); const s = u.s; if (s && s.pos) { const g = W().groundY(s.pos.x, s.pos.z, Math.max(S.V.y, 0) + 1.2, false); s.gy = s.gyT = g; s.pos.gy = g; } }
  FRAME++;
}
function cullNear(V) { const P = E.getP && E.getP(); if (!P) return true; return Math.hypot(V.x - P.s.pos.x, V.z - P.s.pos.z) < 160; }
// a craft somebody else is flying: it goes where their game says (smoothed), its rotor turns at their revs
function remoteFollow(V, veh, dt) {
  const [, , x, z, yaw, y, pitch, roll, rpm, v] = veh;
  const far = Math.hypot(x - V.x, z - V.z) > 25;
  const k = far ? 1 : 1 - Math.exp(-12 * dt);
  V.x += (x - V.x) * k; V.z += (z - V.z) * k; V.y += ((y ?? V.y) - V.y) * k; V.yaw += wrapPi(yaw - V.yaw) * k;
  V.pitch += ((pitch || 0) - V.pitch) * k; V.roll += ((roll || 0) - V.roll) * k;
  V.v = v || 0;
  if (V.kind === 'heli') { V.rpm = (rpm || 0) / 100; V.vx = V.vz = 0; V.gy = heliGround(V.x, V.z, V.y); V.agl = V.y - V.gy; V.landed = V.agl < 0.05; if (V.wreck) unwreck(V); }
  else { V.thr = (rpm || 0) / 100; V.engineOn = true; }   // (look() puts the boat's own bob on y)
}
function seatRemote(V, p, pl, dt) {
  if (p.unit && p.unit.s) showSeated(p.unit, V, 0, dt);
  for (const q of pl) if (!q.me && q.veh && q.veh[0] === 'hp' && q.veh[1] === p.id && q.unit && q.unit.s) showSeated(q.unit, V, 1, dt);
}
const SEATED = new Map();   // friends' bodies sat in a craft on this screen → the craft (when they get out: back on their feet at the right floor)
function showSeated(u, V, k, dt) {
  u.s.setVisible(true); SEATED.set(u, { V, f: FRAME });
  try { if (u.s.update) u.s.update(dt, { move: null, speed: 0, aimYaw: V.yaw, aimPitch: 0, combat: 0 }); sitIn(u, V, k, dt); } catch { }
}
// what the others are told about mine: ['h' | 'w', index, x, z, yaw, y, pitch, roll, revs / throttle ×100, speed]
export function netVeh(V0) {
  if (!V0) return null;
  if (V0.passenger) return ['hp', V0.id];
  const V = V0;
  return [V.kind === 'heli' ? 'h' : 'w', V.idx, r2(V.x), r2(V.z), r2(V.yaw), r2(V.y), r2(V.pitch), r2(V.roll), Math.round((V.kind === 'heli' ? V.rpm : V.thr) * 100), r2(V.v || 0)];
}
function netEvent(d) {
  const V = crafts[d.i]; if (!V || V === cur) return;
  if (d.a === 'park') { V.x = d.x; V.y = d.y; V.z = d.z; V.yaw = d.yaw; if (d.f != null) V.fuel = d.f; V.remoteT = 0; V.remote = null; V.engineOn = false; if (V.kind === 'boat') { V.v = V.vs = 0; } look(V, 0); }
  if (d.a === 'crash' && V.kind === 'heli') { V.x = d.x; V.y = d.y; V.z = d.z; V.yaw = d.yaw; V.wreck = true; V.rpm = 0; V.pitch = 0.08; V.roll = 0.32; wreckLook(V); tv.set(V.x, V.y + 1.2, V.z); if (E.fx && E.fx.explosion) E.fx.explosion(tv.clone(), 0.8, { noDamage: true }); look(V, 0); if (PASS && PASS.A === V) passengerOff('The helicopter went down!', true, 30); }
}

// ---------------------------------------------------------------- online: riding in the other seat of a friend's craft
let PASS = null;
function passengerOn(id, V) {
  const P = lastP || (E.getP && E.getP()); if (!P || cur) return;
  const Q = { air: true, passenger: true, kind: V.kind, A: V, id, x: V.x, y: V.y, z: V.z, yaw: V.yaw, v: 0, exitHeld: true };
  if (!H.seize(Q, P)) return;
  PASS = Q; cur = Q; rider = P;
  P.s.vel.set(0, 0, 0); P.s.speed = 0; P.s.resetActs && P.s.resetActs();
  oneShot(V.kind === 'heli' ? 'r/door_close_1' : 'act/j_plop_0', 0.3);
  toast(V.kind === 'heli' ? 'Strapped in. E to get out once it\'s on the ground.' : 'Aboard. E to get off at a bank or the dock.', 'good');
}
function passengerStep(dt, I) {
  const Q = PASS; if (!Q || !rider) return;
  const V = Q.A;
  passengerFollow(dt);
  if (I.exit && !Q.exitHeld) { Q.exitHeld = true; exit(rider); if (cur !== Q) return; }
  if (!I.exit) Q.exitHeld = false;
  Q.x = V.x; Q.y = V.y; Q.z = V.z; Q.yaw = V.yaw; Q.v = V.v || 0;
  sitIn(rider, V, 1, dt);
  zIgn(V.kind === 'heli' && (V.agl ?? 0) > 3);
}
function passengerTick() {
  const Q = PASS, p = NET.players().find(q => q.id === Q.id);
  if (!p || !p.veh || (p.veh[0] !== 'h' && p.veh[0] !== 'w') || crafts[p.veh[1]] !== Q.A) { passengerOff(Q.A.kind === 'heli' ? 'Everybody out — the pilot shut it down' : 'Everybody off', true); return; }
  if (rider && rider.alive === false) passengerOff(null, true);
}
function passengerFollow(dt) {   // (the craft under you: moved by the pilot's updates)
  const Q = PASS; if (!Q) return; const pl = NET.players(), p = pl.find(q => q.id === Q.id); if (p && p.veh) remoteFollow(Q.A, p.veh, dt);
  look(Q.A, dt); sounds(Q.A, dt, true); if (Q.A.kind === 'heli') downwash(Q.A, dt); else wakeStep(Q.A, dt);
  if (p && p.unit && p.unit.s) showSeated(p.unit, Q.A, 0, dt);
}
function passengerOff(msg, force = false, hurt = 0) {
  const Q = PASS, P = rider; PASS = null; if (cur === Q) { cur = null; rider = null; }
  if (!Q || !P) return;
  const V = Q.A, at = outSpot(V, 1) || fallSpot(V);
  if (P.s) { P.s.place(at.x, at.z, V.yaw, at.y ?? W().groundY(at.x, at.z, 0, false)); P.s.pivot.rotation.set(0, V.yaw, 0); }
  zIgn(false);
  if (hurt && P.alive) E.damage(P, hurt, null, { crash: true });
  if (msg) toast(msg, 'grey');
  H.release(Q);
}

// ---------------------------------------------------------------- touch: CLIMB / DOWN while you fly (the stick tilts and turns)
const TB = { up: false, down: false, el: null };
function touchUI() {
  if (TB.el || typeof document === 'undefined') return;
  const st = document.createElement('style');
  st.textContent = `#zaFly{position:fixed;right:calc(env(safe-area-inset-right,0px) + 18px);bottom:calc(env(safe-area-inset-bottom,0px) + 18px);z-index:41;display:none;flex-direction:column;gap:12px;pointer-events:none}
#zaFly.on{display:flex}#zaFly button{pointer-events:auto;width:76px;height:76px;border-radius:50%;border:2px solid rgba(255,255,255,.35);background:rgba(16,20,24,.55);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);color:#ece6d8;font:700 12px/1 Oswald,-apple-system,Helvetica,sans-serif;letter-spacing:.06em;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
#zaFly button.dn{background:rgba(224,178,58,.45);border-color:#e0b23a}#zaFly svg{width:26px;height:26px}
body.zaFly .tb[data-b="gas"],body.zaFly .tb[data-b="brake"],body.zaFly .tb[data-b="hbrake"],body.zaFly .tb[data-b="horn"],body.zaBoat .tb[data-b="hbrake"],body.zaBoat .tb[data-b="horn"],body.zaRide .tb[data-b="gas"],body.zaRide .tb[data-b="brake"],body.zaRide .tb[data-b="hbrake"],body.zaRide .tb[data-b="horn"]{display:none!important}
@media (max-height:420px){#zaFly button{width:64px;height:64px}#zaFly{gap:8px}}`;
  document.head.appendChild(st);
  const el = document.createElement('div'); el.id = 'zaFly';
  const arrow = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  el.innerHTML = `<button type="button" data-k="up" aria-label="Climb">${arrow('M12 19V5M5 12l7-7 7 7')}CLIMB</button><button type="button" data-k="down" aria-label="Descend">${arrow('M12 5v14M5 12l7 7 7-7')}DOWN</button>`;
  document.body.appendChild(el); TB.el = el;
  for (const b of el.querySelectorAll('button')) {
    const k = b.dataset.k, set = on => { TB[k] = on; b.classList.toggle('dn', on); };
    b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch { } set(true); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, e => { e.stopPropagation(); set(false); });
    b.addEventListener('touchstart', e => { e.stopPropagation(); }, { passive: true });
    b.addEventListener('touchend', e => { e.stopPropagation(); }, { passive: true });
    b.addEventListener('contextmenu', e => e.preventDefault());
  }
}
function touchShow(on) {
  const G = window.ZA && window.ZA.G, show = on && isTouch() && G && G.state === 'play';
  if (TB.el) { const was = TB.el.classList.contains('on'); if (was !== !!show) { TB.el.classList.toggle('on', !!show); if (!show) { TB.up = TB.down = false; for (const b of TB.el.querySelectorAll('button')) b.classList.remove('dn'); } } }
  document.body.classList.toggle('zaFly', !!on && !!cur && cur.kind === 'heli' && !cur.passenger);
  document.body.classList.toggle('zaBoat', !!cur && cur.kind === 'boat' && !cur.passenger);   // (no handbrake or horn on a boat)
  document.body.classList.toggle('zaRide', !!cur && !!cur.passenger);                          // (riding along: only EXIT)
}
export function uiTick() { if (!cur || cur.passenger || cur.kind !== 'heli') touchShow(false); else touchShow(true); }

// ---------------------------------------------------------------- solid to everyone else (drive.js pushBodies / collideCar)
export function solids(fn) {
  for (const V of crafts) {
    if (V.kind === 'heli') { if ((V.agl || 0) > 1.8 || (V === cur && !V.landed)) continue; fn(V.x, V.z, V.yaw, 1.05, 1.95, 0, V.y); fn(...boomRect(V), V.y); }
    else fn(V.x, V.z, V.yaw, 1.05, 2.7, 0, V.y);
  }
}
const boomRect = V => { const c = toWorld(V, 0, -4.0); return [c.x, c.z, V.yaw, 0.25, 2.1, 0]; };
export const flying = () => !!(cur && !cur.passenger && cur.kind === 'heli' && !cur.landed);
