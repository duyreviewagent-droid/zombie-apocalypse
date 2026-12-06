// Zombie_Apocalypse — getting about faster: bicycles left around town, and the parked cars (about half still have
// their keys in them). One vehicle at a time; the lead's main loop calls update() while you're in one.
//  - cars: arcade-realistic — engine through four gears, brakes, reverse, a handbrake that lets the back step out,
//    steering that gets lighter-handed with speed, wheels that steer and roll, a body that rolls and pitches on its
//    springs, brake and reversing lights, headlights at night. The body is a ring of circles pushed out of the
//    town's solid boxes (so it stops dead at a wall and glances off a corner); hit the dead and they go down.
//  - bikes: pedal up to ~7 m/s, coast (the freewheel ticks), lean into the turns, put a foot down when you stop.
//    You sit on the saddle: hands on the grips, feet on the pedals, the cranks turning with the back wheel.
//  - a car you leave somewhere new stays solid: pushBodies() keeps people and zombies out of it (and of the bikes).
// Sound is its own small Web Audio graph (an engine whose note follows the revs, road and tyre noise, the chain).
import * as THREE from 'three';
import { tier, glowSprite } from './tex.js';
import { buildBike, bikeParked, makeDrivable, carSpec, setDoor, bikePaint, crackGlass, buildMoto, buildQuad, motoPaint } from './vehicles.js';
import * as NET from './net.js';   // [content] a passenger on the back of a friend's motorbike, car alarms everyone hears
import { aimBone, addTurn, clamp, lerp, damp, wrapPi, smooth, dampAngle } from './soldier.js';
import { knockDown } from './zombies.js';
import * as AIR from './aircraft.js';   // [air] the helicopter and the boats
import * as RIDES from './rides.js';   // [w9] skateboard, kick scooter, shopping cart, horse, armored truck, ride-on mower (rides.js)

let E = null;                    // { scene, world, SND, fx, camera, damage, noise, Z, C }
export const bikes = [];         // { kind: 'bike', g, U, x, z, yaw, y, v, steer, lean, crank, spin, home }
export const cars = [];          // { kind: 'car', C, g, type, spec, keys, x, z, yaw, v, vs, steer, ..., home, moved }
// [traffic] the town's own traffic (traffic.js): cars and bikes other people are driving. Solid to you, the dead and
// your car (pushBodies / collideCar / bikeStep), never yours to get in while they're driven. A car they leave behind
// comes over to cars[] (adoptCar) and is then just another parked car you can drive.
export const others = [];        // { kind: 'car'|'bike', ai: true, x, z, yaw, v, hx, hz, bo, belt, onHit(dx, dz, sp) }
let cur = null;                  // what you're in right now
const boxOwner = new Map();      // a parked car's static boxes → its entry here (so a car you ram gets shoved)
let rider = null;                // the player (P) while in it
const camT = { pos: new THREE.Vector3(), yaw: 0, dist: 6, height: 2, fov: 55, kind: null };
const tv = new THREE.Vector3(), tv2 = new THREE.Vector3(), tv3 = new THREE.Vector3(), tq = new THREE.Quaternion();
const UPV = new THREE.Vector3(0, 1, 0);
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------------------------------------------------------------- setup
export function initDrive(env) {
  E = env;
  // phones and tablets: the headlight exists (dark) from the start — adding a light the first time you drive would
  // recompile every shader in the scene at once (seconds of freeze on a phone)
  if (tier() && !spot.L && E.scene) { spot.L = new THREE.SpotLight(0xfff0d8, 0, 48, 0.62, 0.5, 1.3); spot.L.castShadow = false; E.scene.add(spot.L, spot.L.target); }
  const W = E.world;
  // the world breaks things (fences, hedges, bins...) and needs the effects, the sounds and the dead's ears for it
  if (!W.fx) W.fx = E.fx; if (!W.SND) W.SND = E.SND; if (!W.onNoise && E.noise) W.onNoise = E.noise;
  // the cars you could drive: parked, whole, not the ambulance. Dale's pickup too, once it has fuel and you have its
  // keys (main.js: world.truck.fueled = true, and hasKeys() in this env or world.truck.keysIn = true)
  let n = 0;
  for (const C of W.cars) {
    if (C.wreck || C.burnt || C.ambulance || (C.escape && C !== W.truck)) continue;
    const spec = carSpec(C.type), b = C.box;
    const bo = (b.x - C.x) * Math.sin(C.yaw) + (b.z - C.z) * Math.cos(C.yaw);
    const V = { kind: 'car', C, g: C.g, type: C.type, spec, keys: C.police ? true : ((n * 7 + 3) % 11) < 5 || n === 1, x: C.x, z: C.z, yaw: C.yaw, y: 0,
      v: 0, vs: 0, steer: 0, roll: 0, pitch: 0, spin: 0, rpm: 900, hx: b.hx, hz: b.hz, bo, belt: b.y1, top: C.cab ? C.cab.y1 : b.y1 + 0.5,
      home: { x: C.x, z: C.z, yaw: C.yaw }, moved: false, live: null, hitT: 0, wantOut: false, truck: C === W.truck,
      orig: { x: C.x, z: C.z, yaw: C.yaw, bx: b.x, bz: b.z, cx: C.cab ? C.cab.x : 0, cz: C.cab ? C.cab.z : 0 } };
    if (V.truck) V.keys = false;
    V.keys0 = V.keys;
    // the trunk (a search spot) rides along with the car
    V.trunks = W.containers.filter(c => c.car === C).map(c => ({ c, ...toLocal(V, c.x, c.z), st: c.stand ? toLocal(V, c.stand.x, c.stand.z) : null, dy: c.yaw - C.yaw, sdy: c.stand ? c.stand.yaw - C.yaw : 0 }));
    cars.push(V); n++;
    boxOwner.set(b, V); if (C.cab) boxOwner.set(C.cab, V);
  }
  // bicycles: on driveways and lawns in front of the houses (one by your own front door), by the park, the store
  const BIKE_PAINT = [0x8a1a14, 0x1a3a7a, 0x2a5a2a, 0xb8b2a0, 0x1a1a1a, 0xc89a1a, 0x5a2a6a, 0x2a6a7a].map((c, i) => bikePaint(c, i));   // painted, flaked, pinstriped, the maker's name on it
  const spots = [];
  const home = W.houses.find(H => H.x === -44 && H.z === 17);
  const byHouse = H => { const s = H.flip || 1; return [[s * -(H.hw - 2.4), H.hd + 2.6, Math.PI / 2 - 0.25], [s * (H.hw - 0.6), H.hd + 2.4, Math.PI / 2 + 0.3]].map(([lx, lz, ly]) => [H.x + lx * Math.cos(H.yaw) + lz * Math.sin(H.yaw), H.z - lx * Math.sin(H.yaw) + lz * Math.cos(H.yaw), H.yaw + ly]); };
  if (home) spots.push(...byHouse(home));
  // (these spots are Maple Hollow's streets — on another map they'd land on the pitch / in a cell block: that map lists its own, W.bikeSpots, or has none)
  if (!W.mapId || W.mapId === 'maple') {
    spots.push([-13.5, -10.2, Math.PI / 2 + 0.2], [-26.5, -10.4, -Math.PI / 2], [26.5, -10.8, Math.PI / 2], [14.2, 10.6, 0.3]);
    for (const H of W.houses) if (H !== home && (Math.abs(H.x) === 68 || Math.abs(H.z) === 66 || H.x === -92)) spots.push(...byHouse(H).slice(0, 1));
  } else if (W.bikeSpots) spots.push(...W.bikeSpots);
  for (const [x, z, yaw] of spots) {
    if (bikes.length >= 9) break;
    if (!freeSpot(x, z, 0.55) || bikes.some(B => Math.hypot(B.x - x, B.z - z) < 3)) continue;
    const g = buildBike(BIKE_PAINT[bikes.length % BIKE_PAINT.length]); E.scene.add(g);
    const B = { kind: 'bike', g, U: g.userData, x, z, yaw, y: W.groundY(x, z, 0, true), v: 0, steer: 0, lean: 0, crank: rnd(0, 6), spin: 0, foot: 1, home: { x, z, yaw } };
    park(B); bikes.push(B);
  }
  placeMotors();   // [content] motorbikes, dirt bikes, quads (and bicycles on the maps that had none)
  hookAlarms();    // [content] a parked car that's shot or rammed: its alarm goes off
  try { AIR.initAir(E, { hudToast, audio: () => audio() ? { AC, OUT } : null, loadBuf, fill: T => startSiphon(T, 'fill'),   // [air]
    seize: (V, P) => { if (cur) return false; cur = V; rider = P; return true; }, release: V => { if (cur === V) { cur = null; rider = null; } hudDirty = true; } }); } catch (e) { console.error('[air]', e); }
  try { RIDES.init(E, { hudToast, pushRect, cars, bikes, others, seize: (V, P) => { if (cur) return false; cur = V; rider = P; hudDirty = true; return true; }, release: V => { if (cur === V) { cur = null; rider = null; } hudDirty = true; } }); } catch (e) { console.error('[w9] rides', e); }   // [w9]
}
function freeSpot(x, z, r) {
  const W = E.world, p = { x, z, gy: 0 };
  W.collide(p, r); if (Math.hypot(p.x - x, p.z - z) > 0.02) return false;
  if (W.houseAt(x, z)) return false;
  for (const V of cars) if (inRect(V, x, z, r + 0.3)) return false;
  return true;
}
// a car's own frame: lx across (left +), lz along (front +)
function toLocal(V, x, z) { const dx = x - V.x, dz = z - V.z, c = Math.cos(V.yaw), s = Math.sin(V.yaw); return { lx: dx * c - dz * s, lz: dx * s + dz * c }; }
function toWorld(V, lx, lz, out = { x: 0, z: 0 }) { const c = Math.cos(V.yaw), s = Math.sin(V.yaw); out.x = V.x + lx * c + lz * s; out.z = V.z - lx * s + lz * c; return out; }
function inRect(V, x, z, pad = 0) { const { lx, lz } = toLocal(V, x, z); return Math.abs(lx) < V.hx + pad && Math.abs(lz - V.bo) < V.hz + pad; }
// a bike standing on its kickstand, leaning a little to the left
function park(B) {
  B.v = 0; B.lean = B.type === 'quad' ? 0 : B.down ? 1.25 : -0.16; B.steer = B.type === 'quad' ? 0 : B.down ? 0.5 : 0.35; B.pitch = 0; B.hopY = 0; B.hopV = 0;   // [content] (a quad stands on its four wheels)
  B.U.stand.rotation.set(0, 0, B.down ? -1.4 : 0);
  pose(B, 0);
  bikeParked(B.g, true);
}

// ---------------------------------------------------------------- what's there to get on / in (main.js context())
let lastP = null;
const friendOn = B => B.remoteT > 0 || (NET.isOnline() && (() => { try { return NET.players().some(p => !p.me && p.veh && p.veh[0] === 'b' && bikes[p.veh[1]] === B); } catch { return false; } })());   /* [content] a friend's on it (online): not yours to get on */
export function canUse(px, pz, P = null) {
  if (P) lastP = P;
  if (!E || cur) return null;
  let best = null, bd = 1.5, bestDoor = null;
  for (const B of bikes) { if (friendOn(B)) continue; const d = Math.hypot(B.x - px, B.z - pz) - (B.type === 'quad' ? 0.35 : 0); if (d < bd) { bd = d; best = B; } }   // [content] (not one a friend's riding)
  if (best && best.motor) return motorUse(best);   // [content]
  if (best) return { at: { x: best.x, y: 0.9, z: best.z }, key: best, label: 'Ride the bicycle', sub: 'W pedal · S brake · A / D steer · Shift sprint · Space jump · E get off', go: () => enter(lastP || (E.getP && E.getP()), best) };
  bd = 1.35;
  for (const V of cars) {
    if (V.C.hidden || (V.truck && !truckReady())) continue;   // (till then the truck is main.js's: fuel, keys, the escape)
    const door = toWorld(V, V.hx + 0.45, V.spec.cab.front + 0.35);
    const d = Math.hypot(door.x - px, door.z - pz); if (d < bd) { bd = d; best = V; bestDoor = door; }
  }
  if (!best) return null;
  const r = canUseCar(best);   // [act] where to point at it (the driver's door) for the one-button chooser
  if (r) { r.at = { x: bestDoor.x, y: (best.y || 0) + 1.0, z: bestDoor.z }; r.key = best; }
  return r;
}
function canUseCar(best) {
  const V = best, name = V.truck ? 'Dale\'s pickup' : V.C.police ? 'police cruiser' : V.type === 'suv' ? 'SUV' : V.type === 'pickup' ? 'pickup' : V.type === 'van' ? 'van' : 'car';
  if (V.truck) return { label: `Drive ${name}`, sub: 'tank full, keys in your hand · W / S drive · A / D steer · Space handbrake · E get out', go: () => enter(lastP || (E.getP && E.getP()), V) };
  // locked: try the handle; then (E again) put an elbow through the window and hotwire it — loud, and it takes a few seconds
  if (!V.keys) {
    const t = E.C ? E.C.t : 0;
    if (V.smashArm > t) return { label: `Smash the window & hotwire the ${name}`, sub: 'E: break in (loud — the dead will hear it) · then a few seconds under the dash', go: () => smashIn(lastP || (E.getP && E.getP()), V) };
    return { label: 'Locked — no keys', sub: `E: try the door · E again: smash the window and hotwire it`, go: () => { rattle(V); V.smashArm = t + 5; } };
  }
  return { label: `Drive the ${name}`, sub: 'the keys are in it · W / S drive · A / D steer · Space handbrake · E get out', go: () => enter(lastP || (E.getP && E.getP()), V) };
}

// Dale's truck: drivable once it's fuelled and you've got the keys
function truckReady() {
  const T = E && E.world && E.world.truck; if (!T || !T.fueled) return false;
  return E.hasKeys ? !!E.hasKeys() : !!T.keysIn;
}
// ---------------------------------------------------------------- getting in and out
export function enter(P, V) {
  if (!E || cur || !P) return false;
  if (!V) V = nearest(P.s.pos.x, P.s.pos.z);
  if (!V || (V.kind === 'car' && !V.keys && !(V.truck && truckReady()))) return false;
  rider = P; cur = V; V.wantOut = false; V.v = 0; V.vs = 0; V.exitHeld = true;
  const car = V.kind === 'car';
  if (car) {
    V.live = makeDrivable(V.g, V.type);
    V.C.box.off = true;   // its own static box would stop it moving (the cabin box goes off with it)
    V.moved = true; V.pv = null;
    V.engineT = -0.3; V.hitT = 0; V.noiseT = 0;
    sound('doorOpen', V);
  } else {
    V.down = false; V.foot = 1;
    bikeParked(V.g, false);
    sound('bikeOn', V);
    if (V.motor) { V.engineT = -0.6; V.noiseT = 0; V.rpm = 300; V.dry = !(V.fuel > 0); }   // [content] a kick, and it catches (or doesn't: no gas)
  }
  P.s.vel.set(0, 0, 0); P.s.speed = 0;
  P.s.resetActs && P.s.resetActs();
  // walk the last step to the door, open it, climb in, pull it shut (or swing a leg over the bike, kick the stand up)
  const d = doorPt(V);
  V.anim = { t: 0, dur: car ? 1.0 : 0.5, dir: 1, sx: P.s.pos.x, sz: P.s.pos.z, dx: d.x, dz: d.z, lean0: V.lean, steer0: V.steer };
  camT.yaw = V.yaw; camT.kind = V.kind;
  return true;
}
// where you stand to get in: by the driver's door, or beside the bike
function doorPt(V) { return V.kind === 'car' ? toWorld(V, V.hx + 0.5, V.spec.cab.front + 0.25) : V.motor ? toWorld(V, V.hx + 0.42, -0.1) : toWorld(V, 0.55, -0.1); }
// out of it. force: no checks and no animation (death, new game, thrown off). Returns true when you're out.
export function exit(P = rider, force = false) {
  if (!cur) return true;
  const V = cur;
  if (V.pillion) { pillionOff(); return true; }   // [content]
  if (V.air) return AIR.exit(P, force);   // [air]
  if (V.ride) return RIDES.exit(P, force);   // [w9]
  if (V.anim && !force) { if (V.anim.dir > 0) V.wantOut = true; return false; }   // [mob] tapped while still climbing in: out as soon as you're sat
  if (!force && Math.abs(V.v) > (V.kind === 'car' ? 2.2 : 3)) { V.wantOut = true; return false; }   // slow down first (it brakes for you)
  const W = E.world;
  // step out by the door (or the other side, or behind) — wherever there's room
  const car = V.kind === 'car', cf = car ? V.spec.cab.front : 0;
  const tries = car
    ? [[V.hx + 0.55, cf + 0.3], [V.hx + 0.55, 0], [V.hx + 0.9, cf + 0.3], [-(V.hx + 0.55), cf + 0.3], [-(V.hx + 0.55), 0], [-(V.hx + 0.9), cf + 0.3], [0, V.bo - V.hz - 0.6], [0, V.bo + V.hz + 0.6],
       [V.hx + 0.55, V.bo - V.hz + 0.5], [-(V.hx + 0.55), V.bo - V.hz + 0.5], [V.hx + 1.3, 0], [-(V.hx + 1.3), 0], [0, V.bo - V.hz - 1.1], [0, V.bo + V.hz + 1.1]]   // [mob] the other side, the back, then wider
    : V.motor ? [[V.hx + 0.42, -0.1], [-(V.hx + 0.42), -0.1], [0, -(V.hz + 0.55)], [0, V.hz + 0.55], [V.hx + 0.8, 0], [-(V.hx + 0.8), 0], [V.hx + 0.5, 0.6], [-(V.hx + 0.5), -0.6]]   // [content]
    : [[0.55, -0.1], [-0.55, -0.1], [0, -1.2], [0, 1.2], [0.9, 0], [-0.9, 0]];
  let at = null;
  for (const r of [0.33, 0.26]) {
    for (const [lx, lz] of tries) {
      const w = toWorld(V, lx, lz), p = { x: w.x, z: w.z, gy: 0 };
      W.collide(p, r);
      if (Math.hypot(p.x - w.x, p.z - w.z) < 0.12 && !(car && inRect(V, p.x, p.z, 0.2)) && !W.houseAt(p.x, p.z)) { at = p; break; }
    }
    if (at) break;
  }
  if (!at && !force) {
    V.wantOut = false;
    if (!(V.noRoomT > (E.C ? E.C.t : 0))) { V.noRoomT = (E.C ? E.C.t : 0) + 0.8; const msg = car ? 'No room to open the doors — back up a little' : 'No room to get off here — move a little'; if (E.think) E.think(msg, 2); exitToast(msg); sound('rattle', V); }   // [mob] never a silent no
    return false;
  }
  if (!at) { const w = toWorld(V, V.hx + 0.6, 0); at = { x: w.x, z: w.z }; }
  if (force) { finishExit(V, P, at); return true; }
  // animated: switch off, open the door, climb out, shut it
  V.v = V.vs = 0; V.wantOut = false;
  if (car) { sound('stop', V); sound('doorOpen', V); }
  else sound('bikeOff', V);
  stopLoops();
  V.anim = { t: 0, dur: car ? 1.0 : 0.5, dir: -1, dx: at.x, dz: at.z, at, lean0: V.lean, steer0: V.steer };
  return false;
}
function exitToast(text) {   // [mob] a toast in the HUD's own toast list (drive.js has no toast of main.js's)
  try { const box = document.getElementById('toasts'); if (!box) return; const t = document.createElement('div'); t.className = 'toast bad'; t.textContent = text; box.appendChild(t); setTimeout(() => t.classList.add('out'), 2600); setTimeout(() => t.remove(), 3400); } catch { }
}
function finishExit(V, P, at) {
  const W = E.world;
  if (V.kind === 'car') {
    V.v = V.vs = 0; V.live.tail.emissiveIntensity = 0; V.live.rev.emissiveIntensity = 0; if (V.live.head) V.live.head.emissiveIntensity = 0;
    lampsDark(V);   // [fix100] the glow sprites and indicators go out with it
    headlight(null);
    radioOff();   // [content]
    for (const D of V.live.doors || []) setDoor(D, 0);
    settle(V);
    if (!V.anim) { sound('stop', V); sound('door', V); }
    unseatPassenger(V, at);
  } else { V.v = 0; park(V); if (!V.anim) sound('bikeOff', V); if (V.motor) { motorLamps(V, 0, false, true); headlight(null); } }   // [content]
  V.anim = null;
  stopLoops();
  for (const O of cars) if (O.pv) { O.pv = null; settle(O); }   // a car you shoved: left where it got to
  if (P) {
    const s = P.s;
    s.place(at.x, at.z, V.yaw, W.groundY(at.x, at.z, 0, false));
    s.pivot.rotation.set(0, V.yaw, 0);
  }
  cur = null; rider = null;
}
// getting in / out, one frame of it: the door swings on its hinge, the rider moves between the kerb and the seat
const TS = new THREE.Vector3(), TQ = new THREE.Quaternion();
function animStep(V, dt) {
  const A = V.anim, car = V.kind === 'car', s = rider.s, ent = A.dir > 0;
  A.t += dt; const k = Math.min(1, A.t / A.dur);
  // m: 0 = standing by the door, 1 = sat in the seat
  const m = ent ? smooth(0.25, 0.78, k) : 1 - smooth(0.12, 0.62, k);
  if (car) {
    const open = ent ? smooth(0, 0.28, k) * (1 - smooth(0.7, 0.94, k)) : smooth(0, 0.25, k) * (1 - smooth(0.72, 0.96, k));
    if (V.live.doors && V.live.doors[0]) setDoor(V.live.doors[0], open);
    if (!A.slam && k > (ent ? 0.9 : 0.93)) { A.slam = true; sound('door', V); }
    carLook(V, dt, {});
  } else {
    const up = ent ? smooth(0.35, 0.9, k) : 1 - smooth(0.1, 0.6, k);   // the kickstand: 0 down, 1 kicked up
    V.U.stand.rotation.set(0, 0, -1.4 * up);
    const e = smooth(0, 1, k);
    V.lean = lerp(A.lean0, V.type === 'quad' ? 0 : ent ? -0.13 : -0.16, e); V.steer = lerp(A.steer0, ent ? 0 : V.type === 'quad' ? 0 : 0.35, e);
    pose(V, dt);
  }
  // standing: walking the last step to the door (getting in), or at the spot you step out to
  const e0 = smooth(0, 0.25, k), px = ent ? lerp(A.sx, A.dx, e0) : A.dx, pz = ent ? lerp(A.sz, A.dz, e0) : A.dz;
  const gy = E.world.groundY(px, pz, 0, false), face = wrapPi(V.yaw - Math.PI / 2);
  if (m > 0.001) {
    V.out = car ? 1 - m : 0;   // half in: sat sideways on the seat edge, feet still out on the road
    seat(V, dt); V.out = 0;
    if (m < 0.999) { s.pivot.position.lerpVectors(TS.set(px, gy, pz), s.pivot.position, m); s.pivot.updateMatrixWorld(true); }
  } else {
    s.pivot.position.set(px, gy, pz); s.pos.gy = gy;
    s.yaw = s.aimYaw = s.moveA = ent ? face : V.yaw; s.pivot.rotation.set(0, s.yaw, 0);
  }
  if (k >= 1) {
    if (ent) { V.anim = null; if (car && V.hotwire) { V.hotwire = false; V.hotT = 2.6; V.crankT = 0; } else if (car) { V.engineT = -0.3; sound('start', V); if (V.radio) radioOn(V.radio); } else if (V.motor) motorStart(V); }   // [content] the radio comes back on where you left it
    else finishExit(V, rider, A.at);
  }
}
// a car left where it now stands: back where it started → its own box comes back on; anywhere else → pushBodies
// keeps it solid (and if the world can move boxes, its boxes go with it so shots and sight lines stop at it too)
function settle(V) {
  const W = E.world, C = V.C, h = V.home;
  C.x = V.x; C.z = V.z; C.yaw = V.yaw;
  if (Math.hypot(V.x - h.x, V.z - h.z) < 0.25 && Math.abs(wrapPi(V.yaw - h.yaw)) < 0.06) { V.moved = false; C.box.off = false; return; }
  if (W.moveBox) {
    const fx = Math.sin(V.yaw), fz = Math.cos(V.yaw), co = C.cab ? ((C.cab.x - h.x) * Math.sin(h.yaw) + (C.cab.z - h.z) * Math.cos(h.yaw)) : 0;
    W.moveBox(C.box, V.x + fx * V.bo, V.z + fz * V.bo, V.yaw);
    if (C.cab) W.moveBox(C.cab, V.x + fx * co, V.z + fz * co, V.yaw);
    C.box.off = false; V.moved = false; V.home = { x: V.x, z: V.z, yaw: V.yaw };
  }
}
function nearest(px, pz) {
  let best = null, bd = 1.6;
  for (const B of bikes) { if (friendOn(B)) continue; const d = Math.hypot(B.x - px, B.z - pz) - (B.type === 'quad' ? 0.35 : 0); if (d < bd) { bd = d; best = B; } }
  if (best) return best;
  for (const V of cars) { if (V.C.hidden || (V.truck && !truckReady())) continue; const door = toWorld(V, V.hx + 0.45, V.spec.cab.front + 0.35), d = Math.hypot(door.x - px, door.z - pz); if (d < bd) { bd = d; best = V; } }
  return best;
}
// ---------------------------------------------------------------- a passenger (Ben): rides up front beside you
export const bike = () => !!cur && cur.kind === 'bike' && !cur.motor && !cur.pillion;   // (a pedal bike: Space hops) [content]
export function seatPassenger(u) {
  const V = cur; if (!V || V.kind !== 'car' || V.pass || V.anim || !u || !u.s) return false;
  V.pass = u; u.gone = true; u.hidden = true; if (u.mel) u.mel.hideAll();
  u.s.place(V.x, V.z, V.yaw, V.y); u.s.setVisible(true);
  sound('door', V);
  return true;
}
function unseatPassenger(V, at) {
  const u = V.pass; if (!u) return; V.pass = null;
  const W = E.world, w = toWorld(V, -(V.hx + 0.55), V.spec.cab.front + 0.3), p = { x: w.x, z: w.z, gy: 0 };
  W.collide(p, 0.33);
  if (Math.hypot(p.x - w.x, p.z - w.z) > 0.15 || inRect(V, p.x, p.z, 0.2) || W.houseAt(p.x, p.z)) { p.x = at.x + Math.sin(V.yaw) * 0.8; p.z = at.z + Math.cos(V.yaw) * 0.8; }
  u.s.place(p.x, p.z, V.yaw, W.groundY(p.x, p.z, 0, false)); u.s.pivot.rotation.set(0, V.yaw, 0);
  u.gone = false; u.hidden = false; u.s.setVisible(true);
  if (u.mel) u.mel.set(u.weapon || 'fists');
}
function seatPassengerPose(V, dt) {
  const u = V.pass; if (!u || !u.s) return;
  if (!u.alive) { unseatPassenger(V, toWorld(V, V.hx + 0.6, 0)); return; }
  u.s.update(dt, { move: null, speed: 0, aimYaw: V.yaw, aimPitch: 0, combat: 0 });
  seat(V, dt, u, -1);
}
export const active = () => !!cur;
export const current = () => cur;
export function reset() {
  if (cur && rider) exit(rider, true); cur = null; rider = null; stopLoops();
  AIR.reset();   // [air] the helicopter back on its pad, the boats at their moorings, full of what fuel they had
  RIDES.reset();   // [w9]
  for (const V of cars) { if (V.pass) unseatPassenger(V, { x: V.x, z: V.z }); V.pv = null; V.anim = null; }
  for (const B of bikes) { B.anim = null; if (B.down) { B.down = false; park(B); } if (B.motor) { B.fuel = B.fuel0; B.engineOn = false; B.remoteT = 0; } }   // [content]
  for (const V of cars) { V.siphoned = false; V.radio = 0; }   // [content]
  radioOff(); if (SIPH && SIPH.snd) SIPH.snd.stop(); SIPH = null; PIL = null; alarmsReset();
  // a new game: every car back where it was parked (whole again), every bike back on its stand where it was
  for (const V of cars) restoreCar(V);
  clearSkids(); horn(false);
  for (const B of bikes) { const h = B.home; if (B.x === h.x && B.z === h.z && B.yaw === h.yaw) continue; B.x = h.x; B.z = h.z; B.yaw = h.yaw; B.y = E.world.groundY(h.x, h.z, 0, true); park(B); }
}
function restoreCar(V) {
  const o = V.orig, C = V.C, W = E.world;
  undent(V);
  if (V.keys0 !== undefined) V.keys = V.keys0;
  V.hp = 100; V.lampsDead = V.engineDead = false; V.hotT = 0; V.hotwire = false; V.smashArm = 0; if (V.cracked) { V.cracked = false; crackGlass(V.g, false); }
  if (V.live) for (const D of V.live.doors || []) setDoor(D, 0);
  V.tp = V.tr = 0;
  if (V.x === o.x && V.z === o.z && V.yaw === o.yaw && !V.moved) return;
  V.x = o.x; V.z = o.z; V.yaw = o.yaw; V.y = 0; V.v = V.vs = 0; V.steer = 0; V.roll = V.pitch = 0; V.bump = 0;
  V.g.position.set(o.x, 0, o.z); V.g.rotation.set(0, o.yaw, 0);
  if (V.live) { V.live.body.rotation.set(0, 0, 0); V.live.body.position.y = 0; for (const w of V.live.wheels) w.hub.rotation.y = 0; if (V.live.steerWheel) V.live.steerWheel.rotation.set(0.5, 0, 0); }
  C.x = o.x; C.z = o.z; C.yaw = o.yaw;
  if (W.moveBox) { W.moveBox(C.box, o.bx, o.bz, o.yaw); if (C.cab) W.moveBox(C.cab, o.cx, o.cz, o.yaw); }
  C.box.off = false; V.moved = false; V.home = { x: o.x, z: o.z, yaw: o.yaw };
  for (const T of V.trunks) { const w = toWorld(V, T.lx, T.lz); T.c.x = w.x; T.c.z = w.z; T.c.yaw = V.yaw + T.dy; if (T.st && T.c.stand) { const s2 = toWorld(V, T.st.lx, T.st.lz); T.c.stand.x = s2.x; T.c.stand.z = s2.z; T.c.stand.yaw = V.yaw + T.sdy; } }
}

// ---------------------------------------------------------------- keeping bodies out of moved cars and the bikes
// p: a position with x, z (and gy, the feet height); r its radius. Returns true if it was pushed.
export function pushBodies(p, r = 0.33) {
  if (!E) return false;
  let hit = false;
  const gy = p.gy || 0;
  for (const V of cars) {
    if (!V.moved && V !== cur) continue;
    if (gy > V.belt + 0.2) continue;
    hit = pushRect(p, r, V.x, V.z, V.yaw, V.hx, V.hz, V.bo) || hit;
  }
  for (const B of bikes) { if (B === cur || gy > (B.motor ? 1.0 : 0.9)) continue; hit = (B.motor ? pushRect(p, r * 0.9, B.x, B.z, B.yaw, B.hx, B.hz, 0) : pushRect(p, r * 0.8, B.x, B.z, B.yaw, 0.1, 0.78, -0.02)) || hit; }   // [content]
  for (const O of others) {   // [traffic]
    if (O.kind === 'car') { if (gy > O.belt + 0.2) continue; hit = pushRect(p, r, O.x, O.z, O.yaw, O.hx, O.hz, O.bo) || hit; }
    else if (gy <= 0.9) hit = pushRect(p, r * 0.8, O.x, O.z, O.yaw, 0.12, 0.8, -0.02) || hit;
  }
  AIR.solids((x, z, yaw, hx, hz, bo, y) => { if (gy > y + 1.7 || gy < y - 1.5) return; hit = pushRect(p, r, x, z, yaw, hx, hz, bo) || hit; });   // [air] a parked helicopter, a boat at the dock
  RIDES.solids((x, z, yaw, hx, hz, bo, y) => { if (gy > y + 1.7 || gy < y - 1.5) return; hit = pushRect(p, r, x, z, yaw, hx, hz, bo) || hit; });   // [w9] a parked horse, cart, truck, mower
  return hit;
}
// [traffic] a car somebody left (traffic.js): from now on it's one of the parked cars — keys in it, its boxes where it
// stands (the caller put them there), drivable, shoved by yours. releaseCar takes it back for a new run.
export function adoptCar(C, at, live = null) {
  if (!E || cars.some(V => V.C === C)) return null;
  const spec = carSpec(C.type), b = C.box, home = { x: at.x, z: at.z, yaw: at.yaw };
  const bo = (b.x - at.x) * Math.sin(at.yaw) + (b.z - at.z) * Math.cos(at.yaw);
  const V = { kind: 'car', C, g: C.g, type: C.type, spec, keys: true, x: at.x, z: at.z, yaw: at.yaw, y: at.y || 0,
    v: 0, vs: 0, steer: at.steer || 0, roll: 0, pitch: 0, spin: at.spin || 0, rpm: 900, hx: b.hx, hz: b.hz, bo, belt: b.y1, top: C.cab ? C.cab.y1 : b.y1 + 0.5,
    home, moved: false, live: live || (C.g.userData && C.g.userData.live) || null, hitT: 0, wantOut: false, truck: false, adopted: true, trunks: [],
    orig: { x: at.x, z: at.z, yaw: at.yaw, bx: b.x, bz: b.z, cx: C.cab ? C.cab.x : 0, cz: C.cab ? C.cab.z : 0 } };
  C.x = at.x; C.z = at.z; C.yaw = at.yaw; b.off = false; C.hidden = false;
  cars.push(V); boxOwner.set(b, V); if (C.cab) boxOwner.set(C.cab, V);
  return V;
}
export function releaseCar(C) {
  const i = cars.findIndex(V => V.C === C); if (i < 0) return;
  const V = cars[i];
  if (V === cur) exit(rider, true);
  if (V.pass) unseatPassenger(V, { x: V.x, z: V.z });
  undent(V); cars.splice(i, 1); boxOwner.delete(C.box); if (C.cab) boxOwner.delete(C.cab);
  C.box.off = true; C.hidden = true;
}
export function adoptBike(B) {
  if (!E || bikes.includes(B)) return;
  B.v = 0; B.anim = null; B.home = { x: B.x, z: B.z, yaw: B.yaw }; B.foot = 1;
  park(B); bikes.push(B);
}
export function releaseBike(B) {
  const i = bikes.indexOf(B); if (i < 0) return;
  if (B === cur) exit(rider, true);
  bikes.splice(i, 1); B.down = false; bikeParked(B.g, false);
}
function pushRect(p, r, x, z, yaw, hx, hz, bo) {
  const c = Math.cos(yaw), s = Math.sin(yaw), dx = p.x - x, dz = p.z - z;
  if (dx * dx + dz * dz > (hx + hz + r) ** 2) return false;
  const lx = dx * c - dz * s, lz = dx * s + dz * c - bo;
  const qx = clamp(lx, -hx, hx), qz = clamp(lz, -hz, hz), ex = lx - qx, ez = lz - qz, d2 = ex * ex + ez * ez;
  if (d2 >= r * r) return false;
  let nx, nz, pen;
  if (d2 > 1e-8) { const d = Math.sqrt(d2); nx = ex / d; nz = ez / d; pen = r - d; }
  else { const px = hx - Math.abs(lx), pz = hz - Math.abs(lz); if (px < pz) { nx = Math.sign(lx) || 1; nz = 0; pen = px + r; } else { nx = 0; nz = Math.sign(lz) || 1; pen = pz + r; } }
  p.x += (nx * c + nz * s) * pen; p.z += (-nx * s + nz * c) * pen;
  return true;
}

// ---------------------------------------------------------------- where the camera should be
// { pos: the point to look at (follow it), yaw: the heading to sit behind, dist, height, fov, kind }
export function cameraTarget() {
  if (!cur) return null;
  if (cur.air) return AIR.camera(cur, camT);   // [air]
  if (cur.ride) return RIDES.camera(cur, camT);   // [w9]
  const V = cur.pillion ? cur.B : cur;   // [content] (riding pillion: the camera follows the bike)
  if (V.kind === 'car') { camT.pos.set(V.x, V.y + 1.25, V.z); camT.dist = V.type === 'van' || V.type === 'pickup' ? 7.2 : 6.4; camT.height = 1.1; camT.fov = 58 + Math.min(10, Math.abs(V.v) * 0.5); }
  else if (V.motor) { camT.pos.set(V.x, V.y + 1.3, V.z); camT.dist = V.type === 'quad' ? 4.8 : 4.4; camT.height = 0.7; camT.fov = 56 + Math.min(12, Math.abs(V.v) * 0.45); }   // [content]
  else { camT.pos.set(V.x, V.y + 1.35, V.z); camT.dist = 3.6; camT.height = 0.5; camT.fov = 56 + Math.abs(V.v) * 0.6; }
  // reversing: the camera stays put a moment, then swings slowly round behind again (so a long reverse turn doesn't leave you looking sideways)
  camT.yaw = V.v < -0.5 && V.kind === 'car' ? dampAngle(camT.yaw, V.yaw, 0.8, 1 / 60) : V.yaw;
  // [realism] in a slide the camera looks part-way along where the car is actually going, not where its nose points
  if (V.kind === 'car' && V.v > 3 && Math.abs(V.vs || 0) > 0.3) { const s = Math.sin(V.yaw), c = Math.cos(V.yaw); camT.yaw = wrapPi(V.yaw + 0.55 * wrapPi(Math.atan2(s * V.v + c * V.vs, c * V.v - s * V.vs) - V.yaw)); }
  camT.speed = Math.abs(V.v);
  return camT;
}

// ---------------------------------------------------------------- every frame while you're in something
// input: { up, down, left, right, brake, exit } (booleans). Call after the player's soldier has been updated, so the
// seated pose goes on top of whatever the body was doing.
export function update(dt, input = {}) {
  if (!cur || !rider) return;
  const V = cur;
  if (V.pillion) { pillionStep(dt, input); return; }   // [content] on the back of a friend's motorbike
  if (V.air) { AIR.update(dt, input); return; }   // [air] flying the helicopter / driving a boat (or riding in a friend's)
  if (V.ride) { RIDES.update(dt, input); return; }   // [w9]
  idleCars(dt);
  if (V.anim) { if (V.anim.dir > 0) { if (input.exit && !V.exitHeld) { V.exitHeld = true; V.wantOut = true; } if (!input.exit) V.exitHeld = false; } animStep(V, dt); if (cur === V) seatPassengerPose(V, dt); return; }   // [mob] EXIT tapped while still climbing in: out as soon as you're sat
  if (input.exit && !V.exitHeld) { V.exitHeld = true; exit(rider); if (cur !== V || V.anim) return; }
  if (!input.exit) V.exitHeld = false;
  if (V.wantOut && Math.abs(V.v) < (V.kind === 'car' ? 2.2 : 3)) { exit(rider); if (cur !== V || V.anim) return; V.wantOut = false; }
  const steps = Math.max(1, Math.ceil(Math.abs(V.v) * dt / 0.12));
  for (let i = 0; i < steps && cur === V; i++) (V.kind === 'car' ? carStep : bikeStep)(V, dt / steps, input);
  if (cur !== V) return;   // thrown off
  hitThings(V, dt);
  if (cur !== V) return;
  if (V.kind === 'car') { carLook(V, dt, input); carDamageFx(V, dt); tyres(V, dt, input); hotwireStep(V, dt); radioTick(V, dt); } else { pose(V, dt, input); if (V.motor) motorLook(V, dt, input); }   // [content]
  seat(V, dt);
  seatPassengerPose(V, dt);
  sounds(V, dt, input);
  // the dead hear an engine a long way off; a bike only when it's close
  V.noiseT = (V.noiseT || 0) - dt;
  if (V.noiseT <= 0) { V.noiseT = 0.45; tv.set(V.x, 0, V.z); if (V.kind === 'car') E.noise(tv, 20 + Math.abs(V.v) * 1.6 + (input.up ? 6 : 0)); else if (V.motor) { if (V.engineOn) E.noise(tv, (V.type === 'quad' ? 13 : 15) + Math.abs(V.v) * 1.2 + (input.up ? 5 : 0)); } else if (Math.abs(V.v) > 1) E.noise(tv, 2.5); }   // [content] an engine: they hear it
}

// hotwiring: a few seconds under the dash, the starter turning over, then it catches
function hotwireStep(V, dt) {
  if (!(V.hotT > 0)) return;
  V.hotT -= dt; V.crankT = (V.crankT || 0) - dt;
  if (V.crankT <= 0 && V.hotT > 0.4) { V.crankT = 0.75; if (audio() && AC.state === 'running') { const t = AC.currentTime + 0.01; for (let i = 0; i < 4; i++) blip(t + i * 0.09, { f: 140, f1: 115, osc: 'sawtooth', noise: false, d: 0.07, g: 0.11 }); } blip0Spark(V); }
  V.engineT = -0.3;
  if (V.hotT <= 0) { V.hotT = 0; sound('start', V); }
}
function blip0Spark(V) { if (E.fx && E.fx.sparks) { const w = toWorld(V, V.hx - 0.5, V.spec.cab.front - 0.2); E.fx.sparks(tv3.set(w.x, (V.y || 0) + 0.55, w.z), 3); } }
// the horn (H) — on a bike, its bell. The dead hear a horn a long way off.
let hornK = false;
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', e => { if (e.code !== 'KeyH' || e.repeat || !cur || cur.anim) return; const el = e.target; if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return; horn(true); });
  window.addEventListener('keyup', e => { if (e.code === 'KeyH') horn(false); });
  window.addEventListener('blur', () => horn(false));
}
let HORN = null;
export function horn(on) {
  if (cur && cur.air) on = false;   // [air]
  if (cur && cur.ride && !cur.motor) on = false;   // [w9] (no bell on a horse or a skateboard)
  if (!E || !cur || cur.pillion) on = false;
  if (on === hornK) return; hornK = on;
  if (!audio()) return;
  const t = AC.currentTime;
  if (on && cur.kind === 'bike' && !cur.motor) { hornK = false; for (const dt0 of [0, 0.15]) for (const [f, g] of [[2350, 0.06], [3180, 0.035]]) { const o = AC.createOscillator(), e = AC.createGain(); o.frequency.value = f; e.gain.setValueAtTime(0, t + dt0); e.gain.linearRampToValueAtTime(g, t + dt0 + 0.004); e.gain.exponentialRampToValueAtTime(0.0003, t + dt0 + 0.9); o.connect(e).connect(OUT); o.start(t + dt0); o.stop(t + dt0 + 0.95); } E.noise(tv.set(cur.x, 0, cur.z), 8); return; }
  if (!HORN) { HORN = { g: AC.createGain(), lp: AC.createBiquadFilter() }; HORN.g.gain.value = 0; HORN.lp.type = 'lowpass'; HORN.lp.frequency.value = 1900; HORN.lp.connect(HORN.g).connect(OUT); for (const f of [392, 494]) { const o = AC.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(HORN.lp); o.start(); } }
  HORN.g.gain.cancelScheduledValues(t); HORN.g.gain.setTargetAtTime(on && !cur.engineDead ? 0.11 : 0, t, 0.015);
  if (on) { const lure = () => { if (!hornK || !cur) return; E.noise(tv.set(cur.x, 0, cur.z), 60); setTimeout(lure, 500); }; lure(); }
}
// ---- car physics: a bicycle model with a little slip; four gears for the sound
const CAR = { vmax: 18, acc: 6.5, brake: 11, rev: 5.5, revMax: 6, hand: 7, wbK: 1 };
// each kind its own engine: a police cruiser pulls hard and runs to ~85 km/h, a loaded van wheezes up to ~70
const CARS = { sedan: { vmax: 30, acc: 5.5 }, suv: { vmax: 27, acc: 5 }, pickup: { vmax: 26, acc: 5 }, van: { vmax: 24, acc: 4 }, police: { vmax: 36, acc: 7 } };
const carOf = V => (V.C && V.C.police ? CARS.police : CARS[V.type]) || CARS.sedan;
const GRIP = 8.5;   // m/s² the tyres hold sideways (~0.85 g); ask for more and the car runs wide and slides
// [fix100] keys, or the touch stick's analog steerX (touch.js puts it on G.input; -1 left .. 1 right)
function steerIn(I) { const k = (I.left ? 1 : 0) - (I.right ? 1 : 0); if (k) return k; const G = window.ZA && window.ZA.G, ax = I.steerX ?? (G && G.input ? G.input.steerX || 0 : 0); return Math.abs(ax) > 0.08 ? -clamp(ax, -1, 1) : 0; }
function carStep(V, dt, I) {
  const want = V.wantOut, up = I.up && !want, down = I.down && !want, hand = (I.brake && !want) || want;
  let a = 0; const v = V.v, CK = carOf(V);
  const pow = V.engineDead || V.hotT > 0 ? 0 : (V.hp ?? 100) < 25 ? 0.45 : 1;   // a dead engine pushes nothing; a burning one coughs along
  if (want) a = -Math.sign(v) * CAR.brake;
  else if (up) a = v < -0.3 ? CAR.brake : pow * CK.acc * Math.pow(Math.max(0, 1 - v / CK.vmax), 0.7) + (v < 0 ? CAR.brake : 0);
  else if (down) a = v > 0.3 ? -CAR.brake : -pow * CAR.rev * Math.max(0, 1 + v / CAR.revMax);
  // off the road: grass and mud drag at the tyres, the ruts throw the body about
  V.gkT = (V.gkT || 0) - dt; if (V.gkT <= 0) { V.gkT = 0.2; V.gk = E.world.groundKind ? E.world.groundKind(V.x, V.z) : 'asphalt'; }
  const rough = { grass: 1.5, mud: 2.2, sand: 2.0, dirt: 0.9, gravel: 0.7, leaves: 1.2 }[V.gk] || 0;
  if (rough && Math.abs(v) > 2.5 && Math.random() < dt * 4 * rough) V.bump = Math.max(V.bump || 0, 0.015 + Math.random() * 0.025 * Math.min(1, Math.abs(v) / 12));
  const drag = (0.3 + rough * (0.55 + 0.03 * Math.abs(v)) + 0.006 * v * v) * Math.sign(v);
  let nv = v + (a - drag) * dt;
  if (hand) nv -= Math.sign(nv) * Math.min(Math.abs(nv), CAR.hand * dt);
  if (!up && !down && Math.abs(nv) < 0.15) nv = 0;
  if ((up && v < 0 && nv > 0) || (down && v > 0.3 && nv < 0) || (want && v * nv < 0)) nv = 0;   // brake to a stop first, then the other way
  V.accel = (nv - v) / dt; V.v = nv;
  // steering: full lock when parking, much less at speed
  const lock = 0.62 / (1 + Math.abs(V.v) * 0.11), st = steerIn(I);
  V.steer = st ? clamp(V.steer + st * 2.2 * dt, -lock, lock) : V.steer * Math.exp(-6 * dt);
  V.steer = clamp(V.steer, -lock, lock);
  const wb = V.spec.wheelZ[0] - V.spec.wheelZ[1];
  let yr = V.v * Math.tan(V.steer) / wb;
  if (hand && Math.abs(V.v) > 4) yr *= 1.45;   // locked rear wheels: the back steps out
  // the tyres' limit: past it the car turns less than the wheels ask (understeer) and the excess goes into a slide
  const latA = Math.abs(V.v * yr);
  if (latA > GRIP && !hand) {
    const over = latA - GRIP;
    V.vs += -Math.sign(yr) * Math.sign(V.v) * over * 0.25 * dt;
    V.v -= Math.sign(V.v) * Math.min(Math.abs(V.v), over * 0.06 * dt);   // scrubbing speed
    yr *= GRIP / latA;
  }
  V.yawRate = yr;
  // velocity in the world, then turn the car under it: grip pulls it back in line with the wheels
  const hx = Math.sin(V.yaw), hz = Math.cos(V.yaw), lx = Math.cos(V.yaw), lz = -Math.sin(V.yaw);
  const wx = hx * V.v + lx * V.vs, wz = hz * V.v + lz * V.vs;
  V.yaw = wrapPi(V.yaw + yr * dt);
  const h2x = Math.sin(V.yaw), h2z = Math.cos(V.yaw), l2x = Math.cos(V.yaw), l2z = -Math.sin(V.yaw);
  V.v = wx * h2x + wz * h2z; V.vs = wx * l2x + wz * l2z;
  V.vs *= Math.exp(-(hand && Math.abs(V.v) > 4 ? 1.6 : 7) * dt);
  V.x += (h2x * V.v + l2x * V.vs) * dt; V.z += (h2z * V.v + l2z * V.vs) * dt;
  V.spin += V.v / V.spec.r * dt;
  ploughThrough(V);
  collideCar(V);
}
// fences, hedges, bins, mailboxes, young trees in the way: fast enough, and they go (the world breaks them, with their
// own sound and splinters); the car loses some speed, jolts, and takes a dent where it hit
function ploughThrough(V) {
  const W = E.world; if (!W.carBreak) return;
  const br = W.carBreak(V.x, V.z, V.yaw, V.hx, V.hz, V.bo, V.v, V.vs);
  if (!br || !br.hits) return;
  V.v *= 1 - br.slow; V.vs *= 1 - br.slow * 0.5;
  V.bump = Math.max(V.bump || 0, 0.03 + br.dent * 0.09);
  if (E.C) E.C.shake = Math.max(E.C.shake || 0, 0.06 + br.dent * 0.3);
  if (br.mat !== 'leaves' && br.dent > 0.15) crunch(Math.min(0.6, br.dent * 0.6));
  const L = toLocal(V, br.x, br.z);
  dent(V, br.dent, clamp(L.lx, -V.hx, V.hx), br.front);
}
// ---- dents: the panels round where it hit pushed in (the body's own copy of its geometry, put back on a new game)
const DM = new THREE.Matrix4(), DM2 = new THREE.Matrix4(), DM3 = new THREE.Matrix4(), DV = new THREE.Vector3();
const hash = i => { const x = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };
function dent(V, amt, lx = 0, front = true) {
  if (!V.live || amt < 0.03) return;
  V.dentT = (V.dentT || 0) + amt; if (V.dentT > 3) return;   // crumpled as far as it goes
  const body = V.live.body, zE = front ? V.bo + V.hz : V.bo - V.hz, depth = 0.42, push = 0.055 * Math.min(1, amt);
  V.g.updateMatrixWorld(true);
  DM.copy(V.g.matrixWorld).invert();
  body.traverse(m => {
    if (!m.isMesh || !m.geometry || !m.geometry.attributes.position || m.isSprite) return;
    DM2.multiplyMatrices(DM, m.matrixWorld); DM3.copy(DM2).invert();
    const pa0 = m.geometry.attributes.position; let any = false;
    for (let i = 0; i < pa0.count; i += 7) { DV.fromBufferAttribute(pa0, i).applyMatrix4(DM2); const dz = front ? zE - DV.z : DV.z - zE; if (dz < depth && dz > -0.08) { any = true; break; } }
    if (!any) return;
    if (!m.userData.dentGeo) { m.userData.dentGeo = m.geometry; m.geometry = m.geometry.clone(); }
    const pa = m.geometry.attributes.position; let ch = false;
    for (let i = 0; i < pa.count; i++) {
      DV.fromBufferAttribute(pa, i).applyMatrix4(DM2);
      const dz = front ? zE - DV.z : DV.z - zE; if (dz > depth || dz < -0.08) continue;
      const fl = 1 - Math.abs(DV.x - lx) / 0.75; if (fl <= 0) continue;
      const k = (1 - Math.max(0, dz) / depth) ** 1.5 * fl, h = hash(i);
      DV.z += (front ? -1 : 1) * push * k * (0.6 + 0.8 * h); DV.y -= push * 0.25 * k * hash(i + 7); DV.x += (h - 0.5) * push * 0.3 * k;
      DV.applyMatrix4(DM3); pa.setXYZ(i, DV.x, DV.y, DV.z); ch = true;
    }
    if (ch) { pa.needsUpdate = true; m.geometry.computeVertexNormals(); m.geometry.computeBoundingSphere(); }
  });
}
function undent(V) {
  if (!V.dentT) return; V.dentT = 0;
  V.g.traverse(m => { if (m.userData && m.userData.dentGeo) { m.geometry.dispose(); m.geometry = m.userData.dentGeo; delete m.userData.dentGeo; } });
}
// the ring of circles round the body, pushed out of every solid box; a hard hit stops you and bounces a little
const ring = new Map();
function ringOf(V) {
  const k = V.type + V.hx.toFixed(2) + V.hz.toFixed(2); let R = ring.get(k); if (R) return R;
  R = []; const r = 0.36, ex = V.hx - r, ez = V.hz - r;
  const nz = Math.ceil(2 * ez / 0.62), nx = Math.ceil(2 * ex / 0.62);
  for (let i = 0; i <= nz; i++) { const lz = -ez + 2 * ez * i / nz; R.push([ex, lz + V.bo], [-ex, lz + V.bo]); }
  for (let i = 1; i < nx; i++) { const lx = -ex + 2 * ex * i / nx; R.push([lx, ez + V.bo], [lx, -ez + V.bo]); }
  R.r = r; ring.set(k, R); return R;
}
const cp = { x: 0, z: 0, gy: 0 };
const LIEOPT = { ignoreBrkLie: true };   // a knocked-over bin or chair is not a wall to a car (world.js skips those boxes)
function collideCar(V) {
  const W = E.world, R = ringOf(V);
  let worst = 0, nx = 0, nz = 0, hitBox = null, other = null;
  for (let pass = 0; pass < 2; pass++) for (const [lx, lz] of R) {
    toWorld(V, lx, lz, cp); cp.gy = 0; const x0 = cp.x, z0 = cp.z;
    let b = W.collide(cp, R.r, LIEOPT), hitO = b && boxOwner.get(b);
    if (hitO === V) hitO = null;
    for (const O of cars) if (O !== V && O.moved && Math.hypot(O.x - V.x, O.z - V.z) < 8 && pushRect(cp, R.r, O.x, O.z, O.yaw, O.hx, O.hz, O.bo)) { b = b || { mat: 'metal' }; hitO = O; }
    for (const O of others) if (Math.hypot(O.x - V.x, O.z - V.z) < 8 && (O.kind === 'car' ? pushRect(cp, R.r, O.x, O.z, O.yaw, O.hx, O.hz, O.bo) : pushRect(cp, R.r, O.x, O.z, O.yaw, 0.15, 0.8, 0))) { b = b || { mat: 'metal' }; hitO = O; }   // [traffic]
    for (const O of bikes) if (O.motor && O !== cur && Math.hypot(O.x - V.x, O.z - V.z) < 7 && pushRect(cp, R.r, O.x, O.z, O.yaw, O.hx, O.hz, 0)) b = b || { mat: 'metal' };   // [content] a parked motorbike / quad is solid
    AIR.solids((x, z, yaw, hx, hz, bo) => { if (Math.hypot(x - V.x, z - V.z) < 9 && pushRect(cp, R.r, x, z, yaw, hx, hz, bo)) b = b || { mat: 'metal' }; });   // [air] a parked helicopter
    RIDES.solids((x, z, yaw, hx, hz, bo) => { if (Math.hypot(x - V.x, z - V.z) < 9 && pushRect(cp, R.r, x, z, yaw, hx, hz, bo)) b = b || { mat: 'metal' }; });   // [w9]
    const dx = cp.x - x0, dz = cp.z - z0, d = Math.hypot(dx, dz);
    if (d < 1e-5) continue;
    // move the body out, and turn it a little about the hit (a glancing blow swings the car)
    V.x += dx; V.z += dz;
    const c = Math.cos(V.yaw), s = Math.sin(V.yaw), rx = lx * c + lz * s, rz = -lx * s + lz * c;
    V.yaw = wrapPi(V.yaw + (dx * rz - dz * rx) / (rx * rx + rz * rz + 1) * 0.35);
    if (d > worst) { worst = d; nx = dx / d; nz = dz / d; hitBox = b; other = hitO || other; }
  }
  if (!worst) return;
  // what the impact did to the speed: the part going into the wall goes (and a bit comes back)
  const hx = Math.sin(V.yaw), hz = Math.cos(V.yaw), lx = Math.cos(V.yaw), lz = -Math.sin(V.yaw);
  const wx = hx * V.v + lx * V.vs, wz = hz * V.v + lz * V.vs, vn = wx * nx + wz * nz;
  if (vn >= 0) return;
  // another car: it takes part of the blow — shoved along (and turned) by it, dented where it was struck
  if (other && !other.ai && other.kind === 'car' && -vn > 1.5) alarm(other);   // [content] ram a parked car: its alarm goes off
  if (other && V.kind === 'car' && !other.pass && other !== cur) {
    shoveCar(other, -nx, -nz, -vn, V.x - nx * V.hz, V.z - nz * V.hz);
    const e2 = 0.1, ox = wx - (1 + e2) * vn * 0.55 * nx, oz = wz - (1 + e2) * vn * 0.55 * nz;   // a car gives: you lose about half
    V.v = ox * hx + oz * hz; V.vs = ox * lx + oz * lz;
    crash(V, -vn * 0.8, 'metal');
    if (-vn > 4.5 && !(V.dentHitT > 0)) { V.dentHitT = 0.4; const front = nx * hx + nz * hz < 0, hit = toLocal(V, V.x - nx * V.hz, V.z - nz * V.hz); dent(V, Math.min(1, (-vn - 3.5) / 7), clamp(hit.lx, -V.hx, V.hx), front); }
    return;
  }
  const e = -vn > 4 ? 0.22 : 0.05, ox = wx - (1 + e) * vn * nx, oz = wz - (1 + e) * vn * nz;
  V.v = ox * hx + oz * hz; V.vs = ox * lx + oz * lz;
  V.v *= -vn > 3 ? 0.55 : 0.9;
  crash(V, -vn, hitBox ? hitBox.mat : 'metal');
  if (-vn > 4.5 && V.kind === 'car' && !(V.dentHitT > 0)) {   // a real hit: the panels go in where it struck
    V.dentHitT = 0.4;
    const front = nx * hx + nz * hz < 0, hit = toLocal(V, V.x - nx * V.hz, V.z - nz * V.hz);
    dent(V, Math.min(1, (-vn - 3.5) / 7), clamp(hit.lx, -V.hx, V.hx), front);
  }
}
// a car shoved by yours: it gets a velocity (and a spin about where it was hit) that idleCars() rolls out
function shoveCar(O, dx, dz, sp, hx, hz) {
  if (O.ai) { if (O.onHit) O.onHit(dx, dz, sp, hx, hz); return; }   // [traffic] somebody else's car: traffic.js reacts
  if (!O.live) O.live = makeDrivable(O.g, O.type);
  if (!O.moved) { O.C.box.off = true; O.moved = true; }
  const k = 0.45 * sp;
  O.pv = O.pv || { x: 0, z: 0, w: 0 };
  O.pv.x += dx * k; O.pv.z += dz * k;
  const rx = hx - O.x, rz = hz - O.z;   // torque: the lever arm about its centre × the push
  O.pv.w += clamp((rz * dx - rx * dz) * k * 0.12, -1.2, 1.2);
  if (sp > 3.5) { const L = toLocal(O, hx, hz); dent(O, Math.min(1, (sp - 2.5) / 7), clamp(L.lx, -O.hx, O.hx), L.lz > O.bo); }
}
// shoved cars rolling to a stop (tyres scrubbing sideways), stopped by walls; then left solid where they are
function idleCars(dt) {
  const W = E.world;
  for (const O of cars) {
    if (!O.pv || O === cur) continue;
    const P = O.pv, d = Math.exp(-2.6 * dt);
    O.x += P.x * dt; O.z += P.z * dt; O.yaw = wrapPi(O.yaw + P.w * dt);
    P.x *= d; P.z *= d; P.w *= Math.exp(-3.5 * dt);
    const R = ringOf(O);
    for (const [lx, lz] of R) {
      toWorld(O, lx, lz, cp); cp.gy = 0; const x0 = cp.x, z0 = cp.z;
      W.collide(cp, R.r, LIEOPT);
      const ddx = cp.x - x0, ddz = cp.z - z0;
      if (ddx * ddx + ddz * ddz > 1e-8) { O.x += ddx; O.z += ddz; const l = Math.hypot(ddx, ddz), vn = (P.x * ddx + P.z * ddz) / l; if (vn < 0) { P.x -= vn * ddx / l * 1.2; P.z -= vn * ddz / l * 1.2; } }
    }
    O.y = E.world.groundY(O.x, O.z, 0, true);
    O.g.position.set(O.x, O.y, O.z); O.g.rotation.set(O.tp || 0, O.yaw, O.tr || 0, 'YXZ');
    for (const T of O.trunks) { const w = toWorld(O, T.lx, T.lz); T.c.x = w.x; T.c.z = w.z; T.c.yaw = O.yaw + T.dy; if (T.st && T.c.stand) { const s2 = toWorld(O, T.st.lx, T.st.lz); T.c.stand.x = s2.x; T.c.stand.z = s2.z; T.c.stand.yaw = O.yaw + T.sdy; } }
    O.C.x = O.x; O.C.z = O.z; O.C.yaw = O.yaw;
    if (Math.hypot(P.x, P.z) < 0.06 && Math.abs(P.w) < 0.03) { O.pv = null; settle(O); }
  }
}
function crash(V, sp, mat) {
  if (sp < 1.6 || V.hitT > 0) return;
  V.hitT = 0.35;
  const p = tv3.set(V.x, 0.7, V.z);
  if (E.SND.impact) E.SND.impact(p, 'metal', Math.min(2, sp / 5));
  if (sp > 3 && E.SND.impact) E.SND.impact(p, mat || 'concrete', Math.min(2, sp / 6));
  if (V.kind === 'car') crunch(Math.min(1, sp / 12));
  if (E.C) E.C.shake = Math.max(E.C.shake || 0, Math.min(0.8, sp * 0.05));
  E.noise(p, 15 + sp * 3);
  V.bump = Math.min(0.12, sp * 0.012);
  const lim = V.kind === 'car' ? carOf(V).vmax * 0.4 : V.motor ? MOTOR[V.type].bail * 0.55 : 5.5;   // hurts past ~40% of the car's top speed
  if (sp > lim && rider) E.damage(rider, (sp - lim) * (V.kind === 'car' ? 4 : V.motor ? 4.5 : 6), null, { crash: true });
  if (V.kind === 'bike' && sp > (V.motor ? MOTOR[V.type].bail : 6) && rider && cur === V) bail(V, sp);   // [content] a motorbike throws you at ~40 km/h into a wall
  if (V.motor && sp > 3) { V.hp = (V.hp ?? 100) - (sp - 3) * 4; }
  if (V.kind === 'car') hurtCar(V, sp, p);
}
// ---- what a car can take: smoke from under the bonnet, then fire; the glass crazes, the lamps go out, the engine dies
function hurtCar(V, sp, p) {
  if (sp < 3.2) return;
  V.hp = (V.hp ?? 100) - (sp - 3) * 5.5;
  if (V.hp < 72 && !V.cracked) { V.cracked = true; crackGlass(V.g, true); if (E.SND.glass) E.SND.glass(p.clone(), 0.6); }
  if (V.hp < 40) V.lampsDead = true;
  if (V.hp <= 0 && !V.engineDead) { V.engineDead = true; sound('stop', V); }
}
function carDamageFx(V, dt) {
  const hp = V.hp ?? 100; if (hp >= 60 || !E.fx) return;
  V.smokeT = (V.smokeT || 0) - dt; if (V.smokeT > 0) return;
  V.smokeT = hp < 25 ? 0.12 : 0.18 + hp / 160;
  const w = toWorld(V, 0, V.spec.L / 2 - 0.75), p = tv3.set(w.x, (V.y || 0) + 1.0, w.z);
  if (E.fx.smokePuff) E.fx.smokePuff(p, 1, hp < 25 ? 1.1 : 0.7, hp < 25 ? 0.12 : 0.45);
  if (hp < 25 && E.fx.fire) E.fx.fire(p, 1);
}
// ---- skid marks and tyre smoke while the tyres slide
let SKID = null;
const SKM = new THREE.Matrix4(), SKQ = new THREE.Quaternion();
function skidMark(x, z, yaw, y) {
  if (!SKID) {
    SKID = { m: new THREE.InstancedMesh(new THREE.PlaneGeometry(0.24, 0.42).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }), 700), i: 0, n: 0 };
    SKID.m.frustumCulled = false; SKID.m.count = 0; SKID.m.renderOrder = 1; E.scene.add(SKID.m);
  }
  SKM.compose(tv2.set(x, y + 0.025, z), SKQ.setFromAxisAngle(UPV, yaw), tv.set(1, 1, 1));   // [air] (car fix: reused, no new matrix per mark — skids laid every frame were feeding the phone's GC)
  SKID.m.setMatrixAt(SKID.i, SKM); SKID.i = (SKID.i + 1) % 700; SKID.n = Math.min(700, SKID.n + 1); SKID.m.count = SKID.n; SKID.m.instanceMatrix.needsUpdate = true;
}
export function clearSkids() { if (SKID) { SKID.i = SKID.n = 0; SKID.m.count = 0; } }
function tyres(V, dt, I) {
  const slide = Math.abs(V.vs) > 1.1 || (I.brake && Math.abs(V.v) > 4) || (I.down && V.v > 8) || (I.up && V.v < 3 && V.v > 0.5 && (V.hp ?? 100) > 25 && carOf(V).acc > 6.5);
  if (!slide) { V.skidL = null; return; }
  const wz = V.spec.wheelZ[1], hw = V.hx - 0.15;
  for (const sx of [-1, 1]) {
    const w = toWorld(V, sx * hw, wz), k = sx > 0 ? 'skA' : 'skB', last = V[k];
    if (!last || Math.hypot(w.x - last.x, w.z - last.z) > 0.32) { skidMark(w.x, w.z, V.yaw, V.y || 0); V[k] = { x: w.x, z: w.z }; }
  }
  V.tyreT = (V.tyreT || 0) - dt;
  if (V.tyreT <= 0 && E.fx && E.fx.smokePuff) { V.tyreT = 0.07; const w = toWorld(V, (Math.random() < 0.5 ? 1 : -1) * hw, wz); if (E.fx.tyreSmoke) E.fx.tyreSmoke(tv3.set(w.x, (V.y || 0) + 0.05, w.z), -Math.sin(V.yaw) * (V.v || 0), -Math.cos(V.yaw) * (V.v || 0), 1); else E.fx.smokePuff(tv3.set(w.x, (V.y || 0) + 0.25, w.z), 1, 0.45, 0.78); }   // [design] a low rolling cloud left behind the wheel
}
// off the bike: over the bars and onto the road; the bike goes down on its side and stays there till picked up
function bail(V, sp) {
  const P = rider; if (!P) return;
  const fx = Math.sin(V.yaw), fz = Math.cos(V.yaw);
  exit(P, true);
  V.down = V.type !== 'quad'; park(V);   // [content] (a quad stays on its wheels)
  if (P.alive !== false && P.s) {
    P.s.fly = { vx: fx * sp * 0.35, vy: 2 + sp * 0.12, vz: fz * sp * 0.35 };
    if (E.knockDown) E.knockDown(P, tv.set(fx, 0, fz));
  }
  if (E.SND.impact) E.SND.impact(tv3.set(V.x, 0.4, V.z), 'metal', 0.9);
  if (E.C) E.C.shake = Math.max(E.C.shake || 0, 0.5);
}

// ---- the dead in the way: at speed they go down (and fly); slowly they're shoved aside
const hv = new THREE.Vector3();
function hitThings(V, dt) {
  V.hitT = Math.max(0, (V.hitT || 0) - dt); V.dentHitT = Math.max(0, (V.dentHitT || 0) - dt);
  const Z = E.Z; if (!Z || !Z.list) return;
  const car = V.kind === 'car', mot = !!V.motor, hx = car || mot ? V.hx : 0.25, hz = car || mot ? V.hz : 0.85, bo = car ? V.bo : 0;   // [content] mot: a motorbike / quad
  // people (not zombies): hit at speed, they go down hurt — the people code handles the reaction, witnesses and stats
  const hop = !car && (V.hopY || 0) > 0.25;   // a bunny hop clears a body on the road and the legs of one standing
  const PL = E.PEOPLE && E.C && (E.C.npcs || E.C.units);
  // the dead and the knocked-out lying in the road: a jolt as you go over (people.js lists the dead in C.units)
  if (E.PEOPLE && E.C && E.C.units && !hop) for (const u of E.C.units) {
    if (!u.npc || !u.s || !((!u.alive && u.st === 'down') || (u.alive && u.st === 'ko'))) continue;
    const p = u.s.pos, dx = p.x - V.x, dz = p.z - V.z; if (dx * dx + dz * dz > (hz + 1.5) ** 2) continue;
    const c = Math.cos(V.yaw), s = Math.sin(V.yaw), lx = dx * c - dz * s, lz = dx * s + dz * c - bo, t = E.C.t || 0;
    if (Math.abs(lx) < hx + 0.3 && Math.abs(lz) < hz + 0.3 && Math.abs(V.v) > 1 && !(u._carT > t)) {
      u._carT = t + 0.6; V.bump = Math.max(V.bump || 0, car ? 0.05 : 0.09);
      if (E.SND.stomp) E.SND.stomp(tv3.set(p.x, 0.3, p.z));
      if (u.alive && u.st === 'ko') E.PEOPLE.hurtNPC(u, 8 + Math.abs(V.v), rider, { part: 'body', crash: true });
      if (!car) V.v *= mot ? 0.85 : 0.7;
    }
  }
  if (PL && !hop) for (const u of E.C.npcs || []) {
    if (!u.alive || !u.npc || u.st === 'ko' || u.st === 'down') continue;
    const p = u.s.pos, dx = p.x - V.x, dz = p.z - V.z; if (dx * dx + dz * dz > (hz + 1.5) ** 2) continue;
    const c = Math.cos(V.yaw), s = Math.sin(V.yaw), lx = dx * c - dz * s, lz = dx * s + dz * c - bo;
    if (Math.abs(lx) > hx + 0.32 || Math.abs(lz) > hz + 0.32) continue;
    const sp = Math.abs(V.v), t = E.C.t || 0;
    if (sp > (car ? 2.5 : 2.2) && !(u._carT > t)) {
      u._carT = t + 0.8; const fwd = Math.sign(V.v) || 1, dir = { x: Math.sin(V.yaw) * fwd, y: 0, z: Math.cos(V.yaw) * fwd };
      // a bumper takes the legs; fast enough and they go over the hood and hit their head
      E.PEOPLE.hurtNPC(u, car ? sp * 4 : mot ? sp * 3 : 4 + sp * 1.5, rider, { dir, part: (car || mot) && sp > 9 ? 'head' : 'legs', crash: true, thrown: (car || mot) && sp > 9 });
      if (car && sp > 7) u.s.fly = { vx: dir.x * sp * 0.5, vy: 1.2 + sp * 0.1, vz: dir.z * sp * 0.5 };   // thrown, like the dead are
      else if (car && u.alive && E.PEOPLE.shoveNPC) E.PEOPLE.shoveNPC(u, dir, rider, true);              // a slow knock: they stagger
      if (E.SND.meleeHit) E.SND.meleeHit('blunt', tv3.set(p.x, 1, p.z), false, Math.min(1.4, sp / 8));
      if (E.fx && E.fx.blood && sp > 5) E.fx.blood(tv3.set(p.x, 1.0, p.z), tv2.set(dir.x, 0.3, dir.z), car ? 0.9 : 0.5);
      V.bump = Math.max(V.bump || 0, car ? 0.06 : 0.1); if (!car) V.v *= mot ? 0.7 : 0.5;
      if (mot) { if (sp > 8 && rider) { E.damage(rider, 3 + sp * 0.5, null, { crash: true }); if (V.type !== 'quad' && sp > 14 && cur === V) { bail(V, sp); return; } } }   // [content]
      else if (!car && sp > 4.5 && rider) { E.damage(rider, 4 + sp, null, { crash: true }); if (sp > 7 && cur === V) { bail(V, sp); return; } }
    }
  }
  for (const u of Z.list) {
    if (!u.alive || !u.active) continue;
    if (hop) continue;
    const p = u.s.pos, dx = p.x - V.x, dz = p.z - V.z;
    const bsc = u.bossT ? Math.max(1, u.s.root.scale.x || 1) : 1;   // [fix100] a boss is as wide as it's drawn
    if (dx * dx + dz * dz > (hz + 1.5 * bsc) ** 2) continue;
    const c = Math.cos(V.yaw), s = Math.sin(V.yaw), lx = dx * c - dz * s, lz = dx * s + dz * c - bo;
    const r = 0.32 * bsc;
    if (Math.abs(lx) > hx + r || Math.abs(lz) > hz + r) continue;
    if (u.bossT && u.bossT !== 'mini' && !(u.z && u.z.down > 0)) {   // [fix100] heavy: you don't knock it down, you crash into it
      const sp0 = Math.abs(V.v), t0 = E.C ? E.C.t : 0, sg = Math.sign(V.v) || 1, fx = Math.sin(V.yaw) * sg, fz = Math.cos(V.yaw) * sg;
      if (fx * dx + fz * dz > 0) {
        if (sp0 > 1.6 && !(u._carT > t0)) { u._carT = t0 + 1; E.damage(u, car ? sp0 * 2 : 2, rider, { dir: tv.set(fx, 0, fz).clone(), part: 'chest', vehicle: true }); crash(V, sp0, 'flesh'); if (cur !== V) return; }
        V.v = -sg * Math.min(1, sp0 * 0.15); V.vs = 0;
      }
      continue;
    }
    const sp = Math.abs(V.v) + Math.abs(V.vs || 0);
    const t = E.C ? E.C.t : 0;
    if (u.z && u.z.down > 0 && !u.s.fly) {   // one already on the road: roll over it (a jolt, a crunch), don't shove it
      if (sp > 1 && !(u._carT > t)) { u._carT = t + 0.6; V.bump = Math.max(V.bump || 0, car ? 0.05 : 0.09); E.damage(u, car ? 8 + sp : mot ? 5 + sp * 0.6 : 3, rider, { dir: tv.set(0, -1, 0).clone(), part: 'chest', vehicle: true }); if (E.SND.stomp) E.SND.stomp(tv3.set(p.x, 0.3, p.z)); if (!car) V.v *= mot ? 0.85 : 0.7; }
      continue;
    }
    if (sp > (car ? 2.5 : 2.2) && !(u._carT > t)) {
      u._carT = t + 0.8;
      // pushed along the way you're going, and out to the side it was hit on
      const fwd = Math.sign(V.v) || 1;
      hv.set(Math.sin(V.yaw) * fwd, 0, Math.cos(V.yaw) * fwd).addScaledVector(tv.set(Math.cos(V.yaw), 0, -Math.sin(V.yaw)), clamp(lx / (hx + r), -1, 1) * 0.5).normalize();
      const dmg = car ? (sp < 6 ? 18 : sp * sp * 0.45) : mot ? (sp < 6 ? 14 : sp * sp * (V.type === 'quad' ? 0.36 : 0.3)) : 6 + sp * 2;   // [content]
      const big = (car || mot) && sp > 9;
      E.damage(u, dmg, rider, { dir: hv.clone(), knock: 1, part: big && sp > 13 ? 'head' : 'chest', vehicle: true, fling: big ? { vx: hv.x * sp * 0.55, vy: 1.5 + sp * 0.12, vz: hv.z * sp * 0.55 } : null });
      if (u.alive) {
        if (u.z && !(u.z.down > 0)) knockDown(u, hv);
        if (big) u.s.fly = { vx: hv.x * sp * 0.5, vy: 1.4 + sp * 0.1, vz: hv.z * sp * 0.5 };
        else u.s.vel.set(hv.x * (1.5 + sp * 0.4), 0, hv.z * (1.5 + sp * 0.4));
      }
      if (E.SND.meleeHit) E.SND.meleeHit('blunt', tv3.set(p.x, 1, p.z), false, car ? 1.4 : mot ? 1.15 : 0.9);
      if ((car || mot) && E.SND.impact) E.SND.impact(tv3, 'metal', car ? 0.6 : 0.4);
      if (E.fx && E.fx.blood) E.fx.blood(tv3.set(p.x, 1.0, p.z), tv2.set(hv.x, 0.3, hv.z), car ? 1.2 : 0.6);
      if (E.C) E.C.shake = Math.max(E.C.shake || 0, car ? 0.18 : 0.25);
      V.v *= car ? (sp > 9 ? 0.93 : 0.85) : mot ? (V.type === 'quad' ? 0.86 : 0.78) : 0.45;   // a body is heavy: a bike nearly stops
      if (mot) { if (sp > 7 && rider) E.damage(rider, 2 + sp * 0.3, null, { crash: true }); if (V.type !== 'quad' && sp > 15 && rider && cur === V) { bail(V, sp); return; } }   // [content] a motorbike ploughs through; flat out, it throws you
      else if (!car && sp > 4.5 && rider) E.damage(rider, 4, null, { crash: true });
      if (!car && !mot && sp > 6 && rider && cur === V) { bail(V, sp); return; }   // into one at a sprint: over the bars
    } else {
      // slow: shove it aside (and it slows you)
      const q = { x: p.x, z: p.z, gy: 0 };
      if (pushRect(q, r, V.x, V.z, V.yaw, hx, hz, bo)) {
        p.x = q.x; p.z = q.z; V.v *= Math.exp(-(sp > 2.5 ? 0.4 : 2.5) * dt);
        // on a bike at walking pace one can get hold of you and drag you off
        const ev = E.C && E.C.events;
        if (!car && sp < 2.2 && rider && cur === V && !(u.z && u.z.down > 0) && !u.s.fly && ev && ev.zombieGrab && Math.random() < dt * 1.5) { const P = rider; exit(P, true); ev.zombieGrab(u); return; }
      }
    }
  }
}

// ---- the car's look: wheels, body on its springs, lights, steering wheel
const spot = { L: null };
// the dipped beam's pool of light on the road in front (an additive decal that rides with the car you're in)
let POOL = null;
function beamPool(V) {
  if (!POOL) {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256; const g = cv.getContext('2d');
    const gr = g.createRadialGradient(70, 230, 4, 70, 200, 190); gr.addColorStop(0, 'rgba(255,246,225,0.9)'); gr.addColorStop(0.45, 'rgba(255,240,210,0.35)'); gr.addColorStop(1, 'rgba(255,240,210,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(40, 256); g.lineTo(0, 40); g.lineTo(70, 0); g.lineTo(128, 70); g.lineTo(92, 256); g.closePath(); g.fill();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    POOL = new THREE.Mesh(new THREE.PlaneGeometry(9, 22).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    POOL.renderOrder = 2; POOL.rotation.y = Math.PI;
  }
  if (V.motor) {   // [content] a motorbike leans: its pool stays flat on the road, out in front of it
    if (POOL.parent !== E.scene) E.scene.add(POOL);
    const d = V.U.lampF.z + 10; POOL.position.set(V.x + Math.sin(V.yaw) * d, (V.y || 0) + 0.04, V.z + Math.cos(V.yaw) * d); POOL.rotation.y = V.yaw + Math.PI; POOL.scale.set(0.8, 1, 0.85);
    POOL.material.opacity = spot.L ? Math.min(0.5, spot.L.intensity / 120 * 0.5) : 0;
    return;
  }
  const body = V.live.body;
  if (POOL.parent !== body) { body.add(POOL); POOL.rotation.y = Math.PI; POOL.scale.set(1, 1, 1); }
  POOL.position.set(-0.3, 0.04, V.spec.L / 2 + 11.5);
  POOL.material.opacity = spot.L ? Math.min(0.55, spot.L.intensity / 170 * 0.55) : 0;
}
function headlight(V) {
  if (!V) { if (spot.L) spot.L.intensity = 0; if (POOL) POOL.material.opacity = 0; return; }
  // one light for both lamps, made the first time you drive (and kept, dark, so the scene's shaders never change again)
  if (!spot.L) { spot.L = new THREE.SpotLight(0xfff0d8, 0, 48, 0.62, 0.5, 1.3); spot.L.castShadow = false; }
  const body = V.live ? V.live.body : V.g, L = spot.L;   // [content] (a motorbike's: the lamp on its forks)
  if (L.parent !== body) { body.add(L); body.add(L.target); }
  // low beams: aimed down the road ~40 m ahead and a touch down, reaching ~80 m, a cut-off cone (the pool on the road below
  // is the 'cookie': brighter to the near right, as dipped headlights are)
  const fz = V.live ? V.spec.L / 2 - 0.1 : V.U.lampF.z + 0.06, fy = V.live ? 0.75 : V.U.lampF.y;
  L.position.set(0, fy, fz); L.target.position.set(0.6, fy - 1.35, fz + 40);
  L.distance = 80; L.angle = 0.5; L.penumbra = 0.55;
  beamPool(V);
}
const QW = { x: 0, z: 0 }, xz = o => [o.x, o.z];
const ROLL_MAX = { sedan: 0.05, suv: 0.068, pickup: 0.062, van: 0.08, police: 0.04 };
function carLook(V, dt, I) {
  const g = V.g, L = V.live, W = E.world, wz = V.spec.wheelZ, wb = wz[0] - wz[1], hw = V.hx - 0.12, mz = (wz[0] + wz[1]) / 2;
  // the ground under each wheel: the car sits on the plane through all four, pitched and rolled to the slope (a kerb
  // lifts one end, not the whole car); what the plane can't follow, each wheel's spring takes (it rises into its arch)
  const gW = [[hw, wz[0]], [-hw, wz[0]], [hw, wz[1]], [-hw, wz[1]]].map(([lx, lz]) => W.groundY(...xz(toWorld(V, lx, lz, QW)), 0, true));
  const yF = (gW[0] + gW[1]) / 2, yR = (gW[2] + gW[3]) / 2, yL = (gW[0] + gW[2]) / 2, yRt = (gW[1] + gW[3]) / 2, yC = (yF + yR) / 2;
  V.y = damp(V.y, yC, 14, dt);
  V.tp = damp(V.tp || 0, Math.atan2(yR - yF, wb), 12, dt); V.tr = damp(V.tr || 0, Math.atan2(yL - yRt, 2 * hw), 12, dt);
  g.position.set(V.x, V.y, V.z); g.rotation.set(V.tp, V.yaw, V.tr, 'YXZ');
  // springs: nose dips under braking, squats under power, leans out in a turn (a van more, a cop car less); a jolt on a hit
  const lat = (V.yawRate || 0) * V.v, rm = (V.C && V.C.police ? ROLL_MAX.police : ROLL_MAX[V.type]) || 0.05;
  V.pitch = damp(V.pitch, clamp(-(V.accel || 0) * 0.0045, -0.045, 0.035), 7, dt);
  V.roll = damp(V.roll, clamp(lat * 0.006 * (rm / 0.05), -rm, rm), 6, dt);
  V.bump = Math.max(0, (V.bump || 0) - dt * 0.4);
  const jolt = V.bump * Math.sin((E.C ? E.C.t : 0) * 40);
  L.body.rotation.set(V.pitch + jolt * 0.3, 0, V.roll, 'YXZ');
  L.body.position.y = Math.abs(V.v) > 3 ? Math.sin((E.C ? E.C.t : 0) * 13) * 0.003 * Math.min(1, Math.abs(V.v) / 15) : 0;
  V.susp = V.susp || [0, 0, 0, 0];
  for (const w of L.wheels) {
    w.spin.rotation.x = V.spin; w.hub.rotation.y = w.front ? V.steer : 0;
    const k = (w.front ? 0 : 2) + (w.sx > 0 ? 0 : 1), plane = yC + (w.front ? 1 : -1) * (yF - yR) / 2 + (w.sx > 0 ? 1 : -1) * (yL - yRt) / 2;
    V.susp[k] = damp(V.susp[k], clamp(gW[k] - plane, -0.07, 0.07), 18, dt);
    w.hub.position.y = L.r + V.susp[k];
  }
  if (L.steerWheel) L.steerWheel.rotation.set(0.5, 0, -V.steer * 3.2);
  // brake lights (and the reversing lamps); headlights after dark, coming on as the light goes (not all at once)
  const braking = (I.down && V.v > 0.3) || (I.up && V.v < -0.3) || I.brake || V.wantOut;
  const brake = V.ai ? !!I.brakeLit : braking;   // [traffic] its driver's foot on the brake
  const nk = smooth(0.18, 0.5, E.world.night || 0), dead = !!V.lampsDead;
  if (I.off) { lampsDark(V); return; }   // [fix100] a parked car (its owner indoors): every lamp off
  L.tail.emissiveIntensity = dead ? 0 : brake ? 2.2 : 0.35 + nk * 0.6;
  L.rev.emissiveIntensity = V.v < -0.2 && I.down ? 1.2 : 0;
  if (L.head) L.head.emissiveIntensity = dead ? 0 : nk * 2.5;
  // the indicators: blinking on the side it's turning to (both: the hazards)
  const ind = V.ai ? (I.ind || 0) : (!V.anim && Math.abs(V.v) < 9 && Math.abs(V.steer) > 0.28 ? Math.sign(V.steer) : 0);
  if (L.ind) {
    const on = Math.floor((E.C ? E.C.t : 0) / 0.38) % 2 === 0;
    if (!V.hazard) { L.ind[0].emissiveIntensity = on && (ind > 0 || ind === 2) ? 2.4 : 0; L.ind[1].emissiveIntensity = on && (ind < 0 && ind !== 2 || ind === 2) ? 2.4 : 0; }
    if (V === cur && ind && ind !== V.indWas && on) sound('tick', V);
  }
  V.indWas = ind;
  glows(V, nk, brake, dead);
  if (V === cur) { headlight(V); spot.L.intensity = dead ? 0 : nk * 170; }   // [traffic] (the one real headlight is yours)
  // the trunk (searchable) comes along
  for (const T of V.trunks) { const w = toWorld(V, T.lx, T.lz); T.c.x = w.x; T.c.z = w.z; T.c.yaw = V.yaw + T.dy; if (T.st && T.c.stand) { const s2 = toWorld(V, T.st.lx, T.st.lz); T.c.stand.x = s2.x; T.c.stand.z = s2.z; T.c.stand.yaw = V.yaw + T.sdy; } }
  V.C.x = V.x; V.C.z = V.z; V.C.yaw = V.yaw;
}
// the lamps' glow in the air (sprites): white at the front after dark, red at the back (bright under braking)
let GLOWM = null;
function lampsDark(V) {   // [fix100]
  const L = V.live; if (!L) return;
  L.tail.emissiveIntensity = 0; L.rev.emissiveIntensity = 0; if (L.head) L.head.emissiveIntensity = 0;
  if (L.ind && !V.hazard) for (const m of L.ind) m.emissiveIntensity = 0;
  if (L.glow) for (const o of L.glow.s) o.visible = false;
}
function glows(V, nk, brake, dead) {
  const L = V.live;
  if (!L.glow) {
    if (!GLOWM) GLOWM = { w: new THREE.SpriteMaterial({ map: glowSprite('255,244,220'), color: 0xfff2dc, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }), r: new THREE.SpriteMaterial({ map: glowSprite('255,60,40'), color: 0xff3020, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }) };
    const P = V.spec, hw2 = P.W / 2 - 0.28, mk = (m, x, y, z, s0) => { const o = new THREE.Sprite(m); o.position.set(x, y, z); o.scale.setScalar(s0); o.renderOrder = 3; L.body.add(o); return o; };
    const wm = GLOWM.w.clone(), rm = GLOWM.r.clone();
    L.glow = { wm, rm, s: [mk(wm, hw2, 0.72, P.L / 2 + 0.05, 0.9), mk(wm, -hw2, 0.72, P.L / 2 + 0.05, 0.9), mk(rm, hw2, 0.88, -P.L / 2 - 0.05, 0.6), mk(rm, -hw2, 0.88, -P.L / 2 - 0.05, 0.6)] };
  }
  const G = L.glow;
  G.wm.opacity = dead ? 0 : nk * 0.85;
  G.rm.opacity = dead ? 0 : brake ? 0.75 : nk * 0.35;
  for (const o of G.s) o.visible = (o.material === G.wm ? G.wm.opacity : G.rm.opacity) > 0.01;
}

// ---- bike physics
const BIKE = { vmax: 7.2, acc: 2.4, brake: 5.5, back: 0.9, sprintMax: 10.5, sprintAcc: 4.2 };
function bikeStep(B, dt, I) {
  if (B.motor) return motorStep(B, dt, I);   // [content]
  const want = B.wantOut, up = I.up && !want, down = I.down || want;
  B.leafT = Math.max(0, (B.leafT || 0) - dt);
  const v = B.v;
  let a = 0;
  // Shift: stand up on the pedals and sprint
  const spr = up && I.sprint, vmax = spr ? BIKE.sprintMax : BIKE.vmax;
  B.sprint = spr;
  if (up) a = v < 0 ? BIKE.brake : (spr ? BIKE.sprintAcc : BIKE.acc) * Math.pow(Math.max(0, 1 - v / vmax), 0.8) + 0.25;
  // Space: a bunny hop (curbs, a fallen branch, a body in the road)
  B.hopY = B.hopY || 0; B.hopV = B.hopV || 0;
  if (I.jump && B.hopY <= 0.001 && !want) { B.hopV = 3.1 + Math.min(1, Math.abs(v) / 8) * 0.6; B.hopT = 0; if (E.SND && E.SND.swing) E.SND.swing(0.15, null); }
  if (B.hopY > 0 || B.hopV > 0) { B.hopV -= 9.81 * dt; B.hopY = Math.max(0, B.hopY + B.hopV * dt); if (B.hopY === 0 && B.hopV < 0) { if (B.hopV < -2 && E.SND && E.SND.land) E.SND.land(Math.min(4, -B.hopV), true); B.landT = 0.22; B.hopV = 0; } }
  else if (down) a = v > 0.1 ? -BIKE.brake : (I.down && !want ? -1.2 : 0);
  const air = B.hopY > 0.02;
  if (air) a = 0;   // pedalling in the air does nothing
  const drag = (0.12 + 0.009 * v * v) * Math.sign(v);
  let nv = v + (a - drag) * dt;
  if (down && v > 0 && nv < 0 && !(I.down && !want && v < 0.1)) nv = 0;
  nv = Math.max(nv, -BIKE.back);
  if (!up && !down && Math.abs(nv) < 0.05) nv = 0;
  B.v = nv; B.pedal = up;
  const lock = 0.6 / (1 + Math.abs(B.v) * 0.38), st = steerIn(I);
  B.steer = st ? clamp(B.steer + st * 2.6 * dt * (air ? 0.3 : 1), -lock, lock) : B.steer * Math.exp(-7 * dt);
  B.steer = clamp(B.steer, -lock, lock);
  const yr = air ? (B.yawRate || 0) * 0.98 : B.v * Math.tan(B.steer) / B.U.base; B.yawRate = yr;   // no grip in the air: it keeps the turn it had
  B.yaw = wrapPi(B.yaw + yr * dt);
  const ox = B.x, oz = B.z;
  B.x += Math.sin(B.yaw) * B.v * dt; B.z += Math.cos(B.yaw) * B.v * dt;
  // a step up taller than a kerb ramp (a wall top, a raised deck) is a wall unless you hop it
  { const W0 = E.world, d0 = Math.sign(B.v) * 0.55, g0 = W0.groundY(ox + Math.sin(B.yaw) * d0, oz + Math.cos(B.yaw) * d0, 0, true), g1 = W0.groundY(B.x + Math.sin(B.yaw) * d0, B.z + Math.cos(B.yaw) * d0, 0, true);
    if (g1 - g0 > 0.2 && B.hopY < g1 - g0 - 0.05) { B.x = ox; B.z = oz; const sp = Math.abs(B.v); B.v = 0; crash(B, sp, 'concrete'); if (cur !== B) return; } }
  B.spin += B.v / B.U.r * dt;
  if (up && B.v > 0) B.crank += B.v / B.U.r / 2.6 * dt * (B.sprint ? 1.25 : 1);   // chainring 42 : cog 16 — the cranks turn 2.6 times slower than the wheel
  // two circles (front and back wheel) pushed out of the walls
  const W = E.world;
  let worst = 0, nx = 0, nz = 0, mat = null;
  for (const lz of [0.5, -0.45]) {
    const x0 = B.x + Math.sin(B.yaw) * lz, z0 = B.z + Math.cos(B.yaw) * lz;
    cp.x = x0; cp.z = z0; cp.gy = B.hopY || 0;   // in the air: whatever's lower than the hop passes under
    const b = W.collide(cp, 0.3);
    for (const O of cars) if (O.moved && Math.hypot(O.x - B.x, O.z - B.z) < 7) pushRect(cp, 0.3, O.x, O.z, O.yaw, O.hx, O.hz, O.bo);
    for (const O of others) if (O.kind === 'car' && Math.hypot(O.x - B.x, O.z - B.z) < 7) pushRect(cp, 0.3, O.x, O.z, O.yaw, O.hx, O.hz, O.bo);   // [traffic]
    for (const O of others) if (O.kind === 'bike' && Math.hypot(O.x - B.x, O.z - B.z) < 3 && pushRect(cp, 0.3, O.x, O.z, O.yaw, 0.15, 0.8, 0) && O.onHit) O.onHit(Math.sin(B.yaw), Math.cos(B.yaw), Math.abs(B.v));   // [fix100] bike vs bike
    for (const O of bikes) if (O !== B && Math.hypot(O.x - B.x, O.z - B.z) < 3.5) pushRect(cp, 0.3, O.x, O.z, O.yaw, O.motor ? O.hx : 0.1, O.motor ? O.hz : 0.78, O.motor ? 0 : -0.02);   // [fix100] parked bikes are solid   [content] (and the motorbikes)
    const dx = cp.x - x0, dz = cp.z - z0, d = Math.hypot(dx, dz);
    if (d < 1e-5) continue;
    B.x += dx; B.z += dz;
    if (d > worst) { worst = d; nx = dx / d; nz = dz / d; mat = b && b.mat; }
  }
  if (worst) {
    const vn = (Math.sin(B.yaw) * nx + Math.cos(B.yaw) * nz) * B.v;
    if (vn < 0) {
      B.v *= Math.max(0, 1 + vn / Math.max(0.5, Math.abs(B.v)) * 1.0); crash(B, -vn, mat);
      if (mat === 'leaves' && -vn > 1.5 && !(B.leafT > 0)) { B.leafT = 0.5; const p = tv3.set(B.x + Math.sin(B.yaw) * 0.6, 0.8, B.z + Math.cos(B.yaw) * 0.6); if (E.fx && E.fx.debris) E.fx.debris(p, tv2.set(Math.sin(B.yaw), 0, Math.cos(B.yaw)), 'leaf', Math.round(4 + -vn * 2), 0.5, 0.3); if (E.SND && E.SND.breakSound) E.SND.breakSound('leaves', p, 0.5, false); }
    }
  }
}
// the bike's look: lean, wheels, cranks, steering; parked: on its stand
function pose(B, dt = 0, I = {}) {
  const U = B.U, g = B.g, W = E.world, sf = Math.sin(B.yaw), cf = Math.cos(B.yaw);
  // both wheels on the ground: pitched to the slope (a driveway, a ramp), the frame between them
  const zf = U.zf ?? 0.5, zr = U.zr ?? 0.53;   // [content] (a motorbike's wheels are further apart)
  const yf = W.groundY(B.x + sf * zf, B.z + cf * zf, 0, true), yr = W.groundY(B.x - sf * zr, B.z - cf * zr, 0, true);
  const yG = (yf + yr) / 2, sl = Math.atan2(yf - yr, zf + zr);
  if (dt > 0) { B.slope = damp(B.slope ?? sl, sl, 14, dt); B.gY = damp(B.gY ?? yG, yG, 20, dt); } else { B.slope = sl; B.gY = yG; }
  B.y = B.gY + (B.hopY || 0) + (B.down ? 0.1 : 0);
  // a bunny hop: the front comes up first, then the back follows it (pitched about the wheel left on the ground)
  B.hopT = (B.hopT ?? 9) + dt;
  const ph = B.hopY > 0 ? Math.sin(Math.min(1, B.hopT / 0.5) * Math.PI) : 0;
  B.pitch = dt > 0 ? damp(B.pitch || 0, B.hopV > 0 ? -0.22 * ph : 0.08 * ph, 12, dt) : 0;
  if (U.quad) { quadPose(B, dt, sf, cf); return; }   // [content]
  if (B.remoteT > 0 && cur !== B) { const rv = B.rv || 0; B.lean = damp(B.lean || 0, -Math.atan(clamp(rv * (B.ryr || 0) / 9.81, -0.6, 0.6)) * (Math.abs(rv) > 1 ? 1 : 0) - (Math.abs(rv) < 0.5 ? 0.12 : 0), 6, dt); }   // [content] a friend riding it
  if (cur === B && !B.anim) {
    const lean = -Math.atan(clamp(B.v * (B.yawRate || 0) / 9.81, -0.7, 0.7)), stopped = Math.abs(B.v) < 0.4 && !I.up;
    B.foot = damp(B.foot ?? 0, stopped ? 1 : 0, 6, dt);
    B.standK = damp(B.standK || 0, B.sprint ? 1 : 0, 6, dt);
    const rock = Math.sin(B.crank) * 0.06 * B.standK;   // stood on the pedals, the bike rocks side to side under you
    B.lean = damp(B.lean, lean * (1 - B.foot) - 0.13 * B.foot + Math.sin((E.C ? E.C.t : 0) * 1.7) * 0.012 * (1 - B.foot) * Math.min(1, B.v) + rock, 8, dt);
  }
  const pOff = B.pitch < 0 ? -0.53 * Math.sin(B.pitch) : 0.5 * Math.sin(B.pitch);
  g.position.set(B.x, B.y + pOff, B.z); g.rotation.set(-B.slope + B.pitch, B.yaw, B.lean, 'YXZ');
  U.rear.rotation.x = B.spin; U.front.rotation.x = B.spin;
  U.steer.rotation.y = B.steer;
  U.crank.rotation.x = B.crank;
  for (const p of U.pedals) p.rotation.x = -B.crank;
}

// ---------------------------------------------------------------- the rider: sat in the seat, hands and feet placed
const HV = new THREE.Vector3(), TG = new THREE.Vector3(), FWD = new THREE.Vector3(), LEFT = new THREE.Vector3(), DOWN = new THREE.Vector3();
function seat(V, dt, P = rider, side0 = 1) {
  const s = P.s, piv = s.pivot, B = s.B, pass = side0 < 0;
  s.vel.set(0, 0, 0); s.speed = 0; s.yaw = s.aimYaw = s.moveA = V.yaw;
  const car = V.kind === 'car', g = V.g;
  // the pivot rides with the vehicle (and leans with a bike)
  const frame = car ? V.live.body : g;
  frame.updateMatrixWorld(true);
  piv.position.set(V.x, V.y, V.z);
  piv.quaternion.copy(frame.getWorldQuaternion(tq));
  const out = !pass && car ? (V.out || 0) : 0;
  if (out > 0) piv.quaternion.premultiply(TQ.setFromAxisAngle(UPV, out * Math.PI / 2));   // turned to face out of the door
  piv.updateMatrixWorld(true);
  // where the hips go, in the vehicle's frame
  const land = !car ? clamp((V.landT || 0) / 0.22, 0, 1) : 0;
  if (!car && !pass && dt > 0) V.landT = Math.max(0, (V.landT || 0) - dt);
  const stand = car ? 0 : (V.standK || 0);
  const pil = !car && side0 < -1, sd = pil ? V.U.pillion : V.U && V.U.saddle;   // [content] pil: the passenger on the back of a motorbike
  if (car) { const c = V.spec.cab; TG.set(0.33 * side0, c.f + 0.17, c.front + 0.17); }
  else TG.set(0, sd.position.y + 0.07 + 0.16 * stand - 0.06 * land, sd.position.z - 0.02 + 0.12 * stand);   // sprinting: up off the saddle
  frame.localToWorld(TG);
  B.Hips.getWorldPosition(HV);
  piv.position.add(TG.sub(HV)); piv.updateMatrixWorld(true);
  s.pos.gy = V.y;
  // the body: leaning back in a car seat, forward over the bars on a bike
  FWD.set(0, 0, 1).applyQuaternion(piv.quaternion); LEFT.set(1, 0, 0).applyQuaternion(piv.quaternion); DOWN.set(0, -1, 0).applyQuaternion(piv.quaternion);
  if (car) { addTurn(B.Spine, LEFT, -0.2); addTurn(B.Spine1, LEFT, -0.08); addTurn(B.Neck, LEFT, 0.12); addTurn(B.Head, LEFT, 0.1); }
  else {
    const pump = V.pedal ? Math.sin(V.crank * 2) * 0.03 : 0, crouch = (V.hopY > 0 ? 0.25 : 0) + land * 0.2;   // tucked over the bars in a hop, and soaking up the landing
    addTurn(B.Spine, LEFT, (pil ? 0.12 : !V.motor ? 0.4 : V.type === 'quad' ? 0.16 : V.type === 'dirt' ? 0.22 : 0.3) + crouch);   /* [content] upright on a quad, tucked on a road bike */ addTurn(B.Spine1, LEFT, 0.15); addTurn(B.Spine, FWD, pump + Math.sin(V.crank) * 0.12 * stand); addTurn(B.Neck, LEFT, -0.22 - crouch * 0.6); addTurn(B.Head, LEFT, -0.22);
  }
  // legs: the feet on the pedals (or one down on the road when the bike's stopped)
  for (const side of [-1, 1]) {
    const nm = side > 0 ? 'Right' : 'Left';
    if (car) { const c = V.spec.cab, dz = c.z1 - 0.14; TG.set(0.33 * side0 - side * 0.13, c.f + 0.1, dz - 0.06 - (side > 0 ? 0 : 0.05) - (pass ? 0.08 : 0)); frame.localToWorld(TG);
      if (out > 0) { TS.set(V.hx + 0.25 + out * 0.15, 0, c.front + 0.3 - side * 0.14); frame.localToWorld(TS); TS.y = E.world.groundY(TS.x, TS.z, 0, false) + 0.09; TG.lerp(TS, smooth(0, 0.6, out)); }
    }
    else {
      const ped = (pil ? V.U.ppegs : V.U.pedals)[side > 0 ? 1 : 0]; ped.getWorldPosition(TG); TG.addScaledVector(DOWN, -0.075).addScaledVector(FWD, -0.035);
      if (side < 0 && V.foot > 0.01 && !pil && V.type !== 'quad') { tv2.set(0.3, 0.09, -0.1); g.localToWorld(tv2); tv2.y = V.y + 0.09; TG.lerp(tv2, V.foot); }   // left foot down on the road
    }
    leg(B[nm + 'UpLeg'], B[nm + 'Leg'], B[nm + 'Foot'], B[nm + 'ToeBase'], TG, side);
  }
  // hands on the wheel at ten to two (they turn with it), or on the grips
  for (const side of [-1, 1]) {
    if (car && pass) { const c = V.spec.cab; TG.set(-0.33 - side * 0.16, c.f + 0.36, c.front + 0.5); frame.localToWorld(TG); }   // the passenger: hands on his knees
    else if (car) { const sw = V.live.steerWheel; TG.set(-side * 0.155, 0.06, 0); sw.localToWorld(TG); }
    else if (pil) { TG.set(-side * 0.17, V.U.pillion.position.y - 0.02, V.U.pillion.position.z + 0.06); g.localToWorld(TG); }   // [content] hands on the seat either side
    else V.U.grips[side > 0 ? 1 : 0].getWorldPosition(TG);
    const out = tv2.copy(LEFT).multiplyScalar(-side);   // out to that hand's own side
    const f = tv3.copy(FWD).multiplyScalar(car ? 0.55 : 0.8).addScaledVector(DOWN, car ? 0.25 : 0.45).addScaledVector(out, car ? -0.35 : 0.2).normalize();
    if (car) f.addScaledVector(UPV, 0.4).normalize();
    s.reach(side, { p: TG, f, s: tv.copy(out).negate(), curl: 1 }, 1);
  }
}
// two-bone leg: hip → knee → ankle at the target, the knee out in front; the foot kept flat-ish along the vehicle
const la = new THREE.Vector3(), lb = new THREE.Vector3(), lc = new THREE.Vector3(), ld = new THREE.Vector3(), le = new THREE.Vector3();
function leg(up, lo, foot, toe, target, side) {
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

// ---------------------------------------------------------------- sound: engine, road, tyres, the bike's chain
let AC = null, OUT = null, NB = null, TICK = null;
const LOOP = {};
function audio() {
  if (AC) return AC;
  try {
    const raw = E.SND && E.SND.raw && E.SND.raw();
    if (raw && raw.ctx) { AC = raw.ctx; OUT = raw.out; }
    else { AC = new (window.AudioContext || window.webkitAudioContext)(); OUT = AC.createGain(); OUT.gain.value = 0.8; OUT.connect(AC.destination); }
  } catch { AC = null; return null; }
  NB = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate); { const d = NB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  // one turn of a freewheel: 24 little pawl clicks
  TICK = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); { const d = TICK.getChannelData(0), n = AC.sampleRate / 24; for (let k = 0; k < 24; k++) for (let i = 0; i < 260; i++) d[Math.floor(k * n) + i] = (Math.random() * 2 - 1) * Math.exp(-i / 40) * (0.7 + Math.random() * 0.3); }
  loadRec();
  return AC;
}
// recorded car sounds (CC0 recordings in sounds/): an idle loop and an on-load loop crossfaded by the throttle and pitched
// with the revs, a door slam and a starter crank. Any that's missing: the synthesized ones below stand in.
const REC = {};
function loadRec() {
  if (REC.tried || !AC) return; REC.tried = true;
  // (there are no car engine recordings in sounds/ — the synthesized engine plays; the door is a real recorded door shutting)
  for (const [k, f] of [['door', 'door_close_2.mp3']]) fetch(`sounds/r/${f}`).then(r => r.ok ? r.arrayBuffer() : Promise.reject(0)).then(b => AC.decodeAudioData(b)).then(buf => { REC[k] = buf; }).catch(() => {});
}
function playRec(k, t, g = 0.6) { const b = REC[k]; if (!b) return false; const s = AC.createBufferSource(); s.buffer = b; const e = AC.createGain(); e.gain.value = g; s.connect(e).connect(OUT); s.start(t); return true; }
const noiseSrc = () => { const s = AC.createBufferSource(); s.buffer = NB; s.loop = true; s.start(); return s; };
function loops(kind) {
  if (LOOP[kind]) return LOOP[kind];
  if (!audio()) return null;
  const L = { g: AC.createGain() }; L.g.gain.value = 0; L.g.connect(OUT);
  if (kind === 'moto') {   // [content] a twin's (or a single's) bark: a pulse train at the firing rate through a resonant filter, a sub, intake rasp
    L.o1 = AC.createOscillator(); L.o1.type = 'sawtooth'; L.o2 = AC.createOscillator(); L.o2.type = 'square'; L.o3 = AC.createOscillator(); L.o3.type = 'sine';
    L.lp = AC.createBiquadFilter(); L.lp.type = 'lowpass'; L.lp.Q.value = 4;
    const g2 = AC.createGain(); g2.gain.value = 0.25; const g3 = AC.createGain(); g3.gain.value = 0.7;
    L.o1.connect(L.lp); L.o2.connect(g2).connect(L.lp); L.o3.connect(g3).connect(L.lp);
    L.am = AC.createGain(); L.am.gain.value = 0.6; L.lfo = AC.createOscillator(); L.lfo.type = 'square'; const lg = AC.createGain(); lg.gain.value = 0.4; L.lfo.connect(lg).connect(L.am.gain);   // the uneven beat of the cylinders
    L.eng = AC.createGain(); L.lp.connect(L.am).connect(L.eng).connect(L.g);
    L.hiss = AC.createBiquadFilter(); L.hiss.type = 'bandpass'; L.hiss.frequency.value = 1400; L.hiss.Q.value = 0.9; L.hg = AC.createGain(); L.hg.gain.value = 0;
    noiseSrc().connect(L.hiss).connect(L.hg).connect(L.g);
    for (const o of [L.o1, L.o2, L.o3, L.lfo]) o.start();
  }
  if (kind === 'car') {
    // the engine: two detuned saws and a sub an octave down at the firing rate, through a filter that opens with
    // the throttle; intake hiss on top
    L.o1 = AC.createOscillator(); L.o1.type = 'sawtooth'; L.o2 = AC.createOscillator(); L.o2.type = 'sawtooth'; L.o3 = AC.createOscillator(); L.o3.type = 'triangle';
    L.lp = AC.createBiquadFilter(); L.lp.type = 'lowpass'; L.lp.Q.value = 2.5;
    const g1 = AC.createGain(); g1.gain.value = 0.35; const g3 = AC.createGain(); g3.gain.value = 0.6;
    L.o1.connect(L.lp); L.o2.connect(g1).connect(L.lp); L.o3.connect(g3).connect(L.lp);
    L.eng = AC.createGain(); L.lp.connect(L.eng).connect(L.g);
    L.hiss = AC.createBiquadFilter(); L.hiss.type = 'bandpass'; L.hiss.frequency.value = 900; L.hiss.Q.value = 0.8; L.hg = AC.createGain(); L.hg.gain.value = 0;
    noiseSrc().connect(L.hiss).connect(L.hg).connect(L.g);
    for (const o of [L.o1, L.o2, L.o3]) o.start();
  }
  // road noise (both), tyre squeal (car), the freewheel and chain (bike)
  L.road = AC.createBiquadFilter(); L.road.type = 'lowpass'; L.road.frequency.value = kind === 'car' ? 420 : kind === 'moto' ? 600 : 900; L.rg = AC.createGain(); L.rg.gain.value = 0;
  noiseSrc().connect(L.road).connect(L.rg).connect(L.g);
  if (kind === 'car') { L.sq = AC.createBiquadFilter(); L.sq.type = 'bandpass'; L.sq.frequency.value = 1700; L.sq.Q.value = 6; L.sg = AC.createGain(); L.sg.gain.value = 0; noiseSrc().connect(L.sq).connect(L.sg).connect(L.g); }
  else if (kind === 'bike') {
    L.tick = AC.createBufferSource(); L.tick.buffer = TICK; L.tick.loop = true; L.tg = AC.createGain(); L.tg.gain.value = 0; L.tick.connect(L.tg).connect(L.g); L.tick.start();
    L.ch = AC.createBiquadFilter(); L.ch.type = 'bandpass'; L.ch.frequency.value = 2600; L.ch.Q.value = 1.5; L.cg = AC.createGain(); L.cg.gain.value = 0; noiseSrc().connect(L.ch).connect(L.cg).connect(L.g);
  }
  return (LOOP[kind] = L);
}
// set a gain now, and have it fall silent by itself if update() stops being called (paused, menu, tab hidden)
function hold(param, v, t) { param.cancelScheduledValues(t); param.setTargetAtTime(v, t, 0.04); param.setTargetAtTime(0, t + 0.3, 0.08); }
function sounds(V, dt, I) {
  const L = loops(V.motor ? 'moto' : V.kind); if (!L || AC.state !== 'running') return;
  const t = AC.currentTime, sp = Math.abs(V.v);
  if (V.motor) {   // [content] five gears, revs that climb and drop at each change, silent with the engine off
    const S = MOTOR[V.type], G = S.gears, th = I.up && !V.wantOut ? 1 : 0;
    let gi = 0; while (gi < G.length - 1 && sp > G[gi + 1]) gi++;
    const k = clamp((sp - G[gi]) / ((G[gi + 1] ?? S.vmax * 1.05) - G[gi]), 0, 1.1);
    const want = !V.engineOn ? 0 : V.engineT < 0.9 ? 1600 - V.engineT * 600 : S.idle + (sp > 0.4 || th ? k * (S.red - S.idle * 1.4) + S.idle * 0.4 : 0) + th * 700;
    V.rpm = damp(V.rpm || 0, want, th ? 7 : 5, dt);
    const f = Math.max(8, V.rpm / 60 * S.fire);
    L.o1.frequency.setTargetAtTime(f, t, 0.03); L.o2.frequency.setTargetAtTime(f * 0.5, t, 0.03); L.o3.frequency.setTargetAtTime(f * 0.5, t, 0.03); L.lfo.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    L.lp.frequency.setTargetAtTime(180 + f * 2.2 + th * 900, t, 0.05);
    L.eng.gain.setTargetAtTime(V.engineOn ? 0.13 + th * 0.09 : 0, t, 0.05);
    L.hg.gain.setTargetAtTime(V.engineOn ? th * 0.03 * Math.min(1.5, V.rpm / 4000) : 0, t, 0.08);
    L.rg.gain.setTargetAtTime(Math.min(1, sp / 20) * 0.08, t, 0.1);
    hold(L.g.gain, 0.9, t);
    return;
  }
  if (V.kind === 'car') {
    // the recorded engine, once its loops have loaded (the synth is faded out then)
    if (!L.rec && REC.idle && REC.rev) {
      L.rec = {};
      for (const k of ['idle', 'rev']) { const src = AC.createBufferSource(); src.buffer = REC[k]; src.loop = true; const gg = AC.createGain(); gg.gain.value = 0; src.connect(gg).connect(L.g); src.start(); L.rec[k] = src; L.rec[k + 'G'] = gg; }
    }
    // revs through four gears (reverse and first share a ratio); they climb in each and drop at the change
    const G = [0, 4.5, 8.5, 12.5, 99], th = I.up || I.down ? 1 : 0;
    let gi = 0; while (sp > G[gi + 1]) gi++;
    const k = gi === 3 ? sp / 16 : (sp - G[gi]) / (G[gi + 1] - G[gi]);
    // the starter cranks (engine silent), it catches at ~0.85 s with a flare to 1100 rpm, then settles to idle
    const on = V.engineT > 0.55;
    const want = V.engineT < 1.1 ? (on ? 1100 - (V.engineT - 0.55) * 400 : 250) : 850 + clamp(k, 0, 1.2) * (gi === 0 ? 3600 : 3000) * (sp > 0.3 || th ? 1 : 0) + th * 350;
    V.engineT += dt; V.rpm = damp(V.rpm, want, gi === 0 || V.rpmUp ? 6 : 9, dt);
    const f = V.rpm / 60 * 2;   // a four-cylinder fires twice a turn
    L.o1.frequency.setTargetAtTime(f, t, 0.03); L.o2.frequency.setTargetAtTime(f * 1.012, t, 0.03); L.o3.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    L.lp.frequency.setTargetAtTime(220 + f * 3 + th * 700, t, 0.05);
    if (L.rec) {
      const rate = clamp(V.rpm / 2500, 0.6, 2.2), load = on ? clamp(th * 0.8 + (V.rpm - 900) / 4000, 0, 1) : 0;
      L.rec.idle.playbackRate.setTargetAtTime(clamp(V.rpm / 900, 0.6, 2.2), t, 0.04); L.rec.rev.playbackRate.setTargetAtTime(rate, t, 0.04);
      L.rec.idleG.gain.setTargetAtTime(on ? 0.5 * (1 - load) : 0, t, 0.05); L.rec.revG.gain.setTargetAtTime(on ? 0.55 * load : 0, t, 0.05);
      L.eng.gain.setTargetAtTime(0, t, 0.05);
    } else L.eng.gain.setTargetAtTime(on ? 0.16 + th * 0.12 : 0, t, on ? 0.04 : 0.02);
    L.hg.gain.setTargetAtTime(on ? th * 0.02 * (V.rpm / 3000) : 0, t, 0.08);
    L.rg.gain.setTargetAtTime(Math.min(1, sp / 18) * 0.12, t, 0.1);
    L.sg.gain.setTargetAtTime(clamp((Math.abs(V.vs) - 0.7) * 0.06, 0, 0.14) + (I.brake && sp > 5 ? 0.05 : 0), t, 0.05);
    hold(L.g.gain, 0.9, t);
  } else {
    const rev = V.v / (2 * Math.PI * V.U.r);   // wheel turns a second
    L.tick.playbackRate.setTargetAtTime(Math.max(0.05, Math.abs(rev)), t, 0.05);
    L.tg.gain.setTargetAtTime(!V.pedal && sp > 0.4 ? 0.13 : 0, t, 0.05);
    L.cg.gain.setTargetAtTime(V.pedal ? 0.012 * Math.min(1, sp / 4) : 0, t, 0.08);
    L.rg.gain.setTargetAtTime(Math.min(1, sp / 7) * 0.05, t, 0.1);
    hold(L.g.gain, 0.9, t);
  }
}
function stopLoops() { if (!AC) return; const t = AC.currentTime; for (const k in LOOP) { const g = LOOP[k].g.gain; g.cancelScheduledValues(t); g.setTargetAtTime(0, t, 0.12); } }
// one-off sounds: doors, the starter, switching off, the chain on mounting, a locked handle, the crunch of a crash
function blip(t, { f = 400, type = 'lowpass', q = 1, d = 0.08, g = 0.3, noise = true, osc = null, f1 = null }) {
  const e = AC.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.004); e.gain.exponentialRampToValueAtTime(0.0005, t + d); e.connect(OUT);
  if (noise) { const s = AC.createBufferSource(); s.buffer = NB; const fl = AC.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; s.connect(fl).connect(e); s.start(t, Math.random()); s.stop(t + d + 0.02); }
  if (osc) { const o = AC.createOscillator(); o.type = osc; o.frequency.setValueAtTime(f, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + d); o.connect(e); o.start(t); o.stop(t + d + 0.02); }
}
function sound(kind, V) {
  if (!audio() || AC.state !== 'running') return;
  const t = AC.currentTime + 0.01;
  if (kind === 'doorOpen') { blip(t, { f: 2200, type: 'bandpass', q: 2, d: 0.04, g: 0.18 }); blip(t + 0.03, { f: 500, d: 0.06, g: 0.12 }); }   // the latch
  else if (kind === 'door') { if (playRec('door', t)) return; blip(t, { f: 900, q: 1.2, d: 0.05, g: 0.25 }); blip(t + 0.02, { f: 110, f1: 60, osc: 'sine', noise: false, d: 0.18, g: 0.55 }); blip(t + 0.02, { f: 350, d: 0.12, g: 0.25 }); }
  else if (kind === 'start') {   // the starter whirring, then it catches
    V.engineT = -0.3; if (playRec('start', t + 0.2)) return;
    for (let i = 0; i < 6; i++) blip(t + 0.25 + i * 0.09, { f: 140, f1: 120, osc: 'sawtooth', noise: false, d: 0.07, g: 0.12 });
    blip(t + 0.85, { f: 180, d: 0.35, g: 0.35 }); V.engineT = -0.3;
  }
  else if (kind === 'tick') { blip(t, { f: 2600, type: 'bandpass', q: 4, d: 0.02, g: 0.08 }); blip(t + 0.19, { f: 2100, type: 'bandpass', q: 4, d: 0.02, g: 0.07 }); }   // the indicator relay
  else if (kind === 'stop') { blip(t, { f: 60, f1: 30, osc: 'sawtooth', noise: false, d: 0.45, g: 0.25 }); }
  else if (kind === 'bikeOn' || kind === 'bikeOff') { blip(t, { f: 3200, type: 'bandpass', q: 3, d: 0.03, g: 0.2 }); blip(t + 0.07, { f: 2400, type: 'bandpass', q: 3, d: 0.03, g: 0.15 }); blip(t + 0.1, { f: 200, d: 0.08, g: 0.15 }); }
  else if (kind === 'rattle') for (let i = 0; i < 3; i++) { blip(t + i * 0.11, { f: 1800, type: 'bandpass', q: 2, d: 0.04, g: 0.3 }); blip(t + i * 0.11 + 0.02, { f: 300, d: 0.05, g: 0.2 }); }
}
function crunch(k) {
  if (!audio() || AC.state !== 'running') return;
  const t = AC.currentTime + 0.005;
  blip(t, { f: 90, f1: 40, osc: 'sine', noise: false, d: 0.25, g: 0.5 + k * 0.4 });
  blip(t, { f: 700, q: 0.7, type: 'bandpass', d: 0.18 + k * 0.2, g: 0.35 + k * 0.4 });
  for (let i = 0; i < 2 + k * 6; i++) blip(t + Math.random() * 0.15, { f: 2500 + Math.random() * 3000, type: 'bandpass', q: 4, d: 0.05, g: 0.12 + k * 0.15 });
}
function rattle(V) { sound('rattle', V); return false; }
// elbow through the driver's window (glass everywhere, a noise the dead come to), then in and hotwire it
function smashIn(P, V) {
  if (!P || cur) return;
  const w = toWorld(V, V.hx + 0.05, V.spec.cab.front), p = tv3.set(w.x, 1.1, w.z);
  if (E.SND.glass) E.SND.glass(p.clone(), 1); else if (E.SND.impact) E.SND.impact(p.clone(), 'metal', 1.2);
  if (E.fx && E.fx.debris) E.fx.debris(p.clone(), tv2.set(-Math.cos(V.yaw), 0.2, Math.sin(V.yaw)), 'plastic', 14, 0.6, 0.4);
  E.noise(p, 38);
  crackGlass(V.g, true); V.cracked = true;
  if (P.s && P.s.playUp) P.s.playUp('Push', { rate: 1.6, fade: 0.05 });
  V.keys = true; V.hotwire = true;
  enter(P, V);
}
// ================================================================ [content] motorbikes, dirt bikes, quads; fuel; the car
// radio; car alarms; a friend on the back of your motorbike (online)
// Every motor vehicle is a 'bike' (one rider, leans, same seat and steering rig) with motor: true and its own type.
const MOTOR = {
  moto: { name: 'motorbike', vmax: 28, acc: 7.2, brake: 9.5, back: 1.1, lock: 0.5, hx: 0.32, hz: 1.08, rough: 1.0, bail: 11, grip: 9.5, idle: 1100, red: 9000, fire: 1, gears: [0, 5, 10, 15, 20, 24], burn: 1 / 210 },
  dirt: { name: 'dirt bike', vmax: 23, acc: 7.8, brake: 8, back: 1.1, lock: 0.58, hx: 0.32, hz: 1.14, rough: 0.3, bail: 12, grip: 8.5, idle: 1500, red: 10500, fire: 0.5, gears: [0, 4.5, 9, 13.5, 18], burn: 1 / 190 },
  quad: { name: 'quad bike', vmax: 19, acc: 6.2, brake: 8, back: 4.5, lock: 0.55, hx: 0.66, hz: 1.02, rough: 0.25, bail: 14, grip: 6.5, idle: 1300, red: 8000, fire: 0.5, gears: [0, 4, 8, 12, 16], burn: 1 / 230 },
};
const MOTO_COLS = [0xa8160f, 0x14305e, 0x1d1d1f, 0xd8a11a, 0x2d5a2a, 0xc9c6bd, 0x4e5634];   /* [design] the last was a purple that read as a pink toy (the jungle quad by the south bridge): olive drab */
const isTouch = () => { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } };
// where they're left: each map's own plan, [type, a named spot of the map's], then the nearest clear, level, open-sky
// patch to it (same search on every player's machine, so online everyone has them in the same places)
function placeMotors() {
  const W = E.world, id = W.mapId || 'maple', MI = (E.C && E.C.mapInfo) || {}, SP = MI.spots || (W.jungle && W.jungle.SPOTS) || {};
  const at = k => { const q = typeof k === 'string' ? SP[k] : k; return q && q.x != null ? q : null; };
  const st = at(MI.start) || SP.start || null;
  const PLAN = {
    maple: [['moto', { x: -46, z: 9 }], ['dirt', { x: 26, z: -10 }], ['moto', { x: -14, z: 10 }]],
    desert: [['quad', 'home'], ['quad', 'gas'], ['dirt', 'square'], ['bike', 'kidHouse'], ['bike', 'cafe'], ['quad', 'clinic']],
    jungle: [['quad', 'start'], ['quad', 'ranger'], ['dirt', 'camp'], ['quad', 'bridgeS'], ['bike', 'beachCamp']],
    prison: [['moto', 'gate'], ['dirt', 'guardStart'], ['bike', 'visiting'], ['bike', 'helipad']],
    stadium: [['moto', 'start'], ['dirt', 'start'], ['bike', 'start'], ['bike', 'burgerVan']],
  }[id] || [['moto', 'start'], ['bike', 'start']];
  const hadBikes = bikes.length > 0;
  let n = 0;
  for (const [type, k] of PLAN) {
    if (type === 'bike' && hadBikes) continue;   // (Maple Hollow has its own bicycles already)
    const A = (k === 'start' ? st : at(k)) || st; if (!A) continue;
    const p = findSpot(A.x, A.z, type); if (!p) continue;
    if (type === 'bike') {
      const g = buildBike(bikePaint([0x8a1a14, 0x1a3a7a, 0x2a5a2a, 0xc89a1a][n % 4], n + 3)); E.scene.add(g);
      const B = { kind: 'bike', g, U: g.userData, x: p.x, z: p.z, yaw: p.yaw, y: W.groundY(p.x, p.z, 0, true), v: 0, steer: 0, lean: 0, crank: n, spin: 0, foot: 1, home: { x: p.x, z: p.z, yaw: p.yaw } };
      park(B); bikes.push(B);
    } else addMotor(type, p.x, p.z, p.yaw, n);
    n++;
  }
}
function addMotor(type, x, z, yaw, i) {
  const pt = motoPaint(MOTO_COLS[(i * 3 + type.length) % MOTO_COLS.length], i + type.length);
  const g = type === 'quad' ? buildQuad(pt) : buildMoto(pt, type === 'dirt' ? 'dirt' : 'street');
  E.scene.add(g);
  const S = MOTOR[type], U = g.userData;
  if (type === 'quad') { U.zf = 0.62; U.zr = 0.6; } else { U.zr = 0.7; U.zf = U.base - 0.7; }
  const B = { kind: 'bike', type, motor: true, g, U, x, z, yaw, y: E.world.groundY(x, z, 0, true), v: 0, steer: 0, lean: 0, crank: 0, spin: 0, foot: 1, home: { x, z, yaw },
    hx: S.hx, hz: S.hz, fuel0: [0.6, 0.85, 0.4, 1, 0.7, 0.5][i % 6], hp: 100, engineOn: false, remoteT: 0 };
  B.fuel = B.fuel0;
  park(B); bikes.push(B);
  return B;
}
function findSpot(x0, z0, type) {
  const r = type === 'quad' ? 1.15 : type === 'bike' ? 0.6 : 0.85;
  for (const R of [4, 5.5, 7, 9, 11, 13, 16, 19, 23]) for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2 + R * 0.37, x = x0 + Math.sin(a) * R, z = z0 + Math.cos(a) * R;
    if (!okSpot(x, z, r)) continue;
    // face the way with the longest clear run (so you can ride straight off, not into a wall)
    let best = -1, by = 0;
    for (let k = 0; k < 16; k++) {
      const y = k / 16 * Math.PI * 2, sx = Math.sin(y), sz = Math.cos(y); let run = 0;
      for (let d = 1; d <= 8; d += 1) { if (!freeSpot(x + sx * d, z + sz * d, Math.min(r, 0.7)) || (E.world.roofY && E.world.roofY(x + sx * d, z + sz * d) !== null)) break; run = d; }
      if (run > best) { best = run; by = y; }
    }
    if (best >= 4) return { x, z, yaw: wrapPi(by) };
  }
  return null;
}
function okSpot(x, z, r) {
  const W = E.world;
  if (!freeSpot(x, z, r)) return false;
  for (const [dx, dz] of [[r + 0.7, 0], [-r - 0.7, 0], [0, r + 1], [0, -r - 1]]) if (!freeSpot(x + dx, z + dz, 0.3)) return false;   // room all round it
  if (W.roofY && W.roofY(x, z) !== null) return false;   // under a roof: indoors
  if (W.walkable && !W.walkable(x, z)) return false;
  const gk = W.groundKind ? W.groundKind(x, z) : ''; if (gk === 'water' || gk === 'deep') return false;
  const g = W.groundY(x, z, 0, true); for (const [dx, dz] of [[1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1]]) if (Math.abs(W.groundY(x + dx, z + dz, 0, true) - g) > 0.18) return false;   // level ground
  for (const B of bikes) if (Math.hypot(B.x - x, B.z - z) < 3.2) return false;
  for (const c of W.containers || []) if (c.x != null && Math.hypot(c.x - x, c.z - z) < 1.9) return false;
  for (const D of W.doors || []) { const dx0 = D.x ?? (D.p && D.p.x), dz0 = D.z ?? (D.p && D.p.z); if (dx0 != null && Math.hypot(dx0 - x, dz0 - z) < 2.6) return false; }
  for (const h of W.hazards || []) if (h.x != null && Math.hypot(h.x - x, h.z - z) < (h.r || 1) + 2) return false;
  return true;
}
function motorUse(B) {
  const S = MOTOR[B.type], P = lastP || (E.getP && E.getP()), dry = !(B.fuel > 0.001);
  const ctl = isTouch() ? 'GAS / BRAKE · stick steers · EXIT gets off' : 'W throttle · S brake · A / D steer · Space rear brake · E get off';
  return { at: { x: B.x, y: (B.y || 0) + 0.9, z: B.z }, key: B, label: B.down ? `Pick up the ${S.name} and ride` : `Ride the ${S.name}`,
    sub: dry ? 'the tank\'s empty — fill it from a gas can (siphon one out of a parked car)' : `${Math.round(B.fuel * 100)}% gas · ${ctl}`, go: () => enter(P, B) };
}
function motorStart(B) {
  if (!(B.fuel > 0.001)) { B.engineOn = false; motorSound('sputter'); hudToast('Out of gas. Fill it from a gas can — or siphon one out of a parked car.', 'bad'); return; }
  if ((B.hp ?? 100) <= 0) { B.engineOn = false; motorSound('sputter'); hudToast('It won\'t start — wrecked.', 'bad'); return; }
  B.engineOn = true; B.engineT = 0; motorSound('kick');
  tv.set(B.x, 0, B.z); E.noise(tv, 24);
}
// ---- the ride: a throttle, five gears' worth of pull, front and back brakes, lean into the turns (a quad doesn't lean)
function motorStep(B, dt, I) {
  const S = MOTOR[B.type], want = B.wantOut, quad = B.type === 'quad', W = E.world;
  const up = I.up && !want, down = I.down && !want, rear = I.brake && !want;
  B.engineT = (B.engineT || 0) + dt;
  const on = B.engineOn && B.engineT > 0.45;
  if (on) B.fuel = Math.max(0, B.fuel - S.burn * (up ? 1 : 0.12) * dt);
  if (B.engineOn && B.fuel <= 0) { B.engineOn = false; motorSound('sputter'); hudToast('Out of gas!', 'bad'); }
  const pow = on ? ((B.hp ?? 100) < 30 ? 0.5 : 1) : 0, v = B.v;
  let a = 0;
  if (want) a = -Math.sign(v) * S.brake;
  else if (up) a = v < -0.3 ? S.brake : pow * S.acc * Math.pow(Math.max(0, 1 - v / S.vmax), 0.6);
  else if (down) a = v > 0.3 ? -S.brake : quad ? -pow * 3 * Math.max(0, 1 + v / S.back) : -0.9 * Math.max(0, 1 + v / S.back);   // a quad has reverse; on a motorbike you paddle it back with your feet
  B.gkT = (B.gkT || 0) - dt; if (B.gkT <= 0) { B.gkT = 0.2; B.gk = W.groundKind ? W.groundKind(B.x, B.z) : 'asphalt'; }
  const rough = { grass: 1.5, mud: 2.2, sand: 2.0, dirt: 0.9, gravel: 0.7, leaves: 1.2 }[B.gk] || 0, rk = rough * S.rough;
  if (rough && Math.abs(v) > 2.5 && Math.random() < dt * 4 * rough) B.bump = Math.max(B.bump || 0, 0.02 + Math.random() * 0.03 * Math.min(1, Math.abs(v) / 10));
  const drag = (0.22 + rk * (0.5 + 0.03 * Math.abs(v)) + 0.0042 * v * v) * Math.sign(v);
  let nv = v + (a - drag) * dt;
  if (rear) nv -= Math.sign(nv) * Math.min(Math.abs(nv), 5.5 * dt);
  if (!up && !down && Math.abs(nv) < 0.12) nv = 0;
  if ((up && v < 0 && nv > 0) || (down && v > 0.3 && nv < 0) || (want && v * nv < 0)) nv = 0;
  B.accel = (nv - v) / dt; B.v = nv; B.pedal = false;
  const lock = S.lock / (1 + Math.abs(B.v) * 0.13), st = steerIn(I);
  B.steer = st ? clamp(B.steer + st * 2.4 * dt, -lock, lock) : B.steer * Math.exp(-6 * dt);
  B.steer = clamp(B.steer, -lock, lock);
  let yr = B.v * Math.tan(B.steer) / B.U.base;
  if (rear && Math.abs(B.v) > 5) yr *= 1.3;   // the back wheel locked: it steps out
  const latA = Math.abs(B.v * yr);
  if (latA > S.grip) { B.v -= Math.sign(B.v) * Math.min(Math.abs(B.v), (latA - S.grip) * 0.05 * dt); yr *= S.grip / latA; }
  B.yawRate = yr; B.yaw = wrapPi(B.yaw + yr * dt);
  const ox = B.x, oz = B.z, sf = Math.sin(B.yaw), cf = Math.cos(B.yaw);
  B.x += sf * B.v * dt; B.z += cf * B.v * dt;
  B.spin += B.v / B.U.r * dt;
  // a step taller than a kerb is a wall
  { const d0 = Math.sign(B.v) * (B.hz - 0.25), g0 = W.groundY(ox + sf * d0, oz + cf * d0, 0, true), g1 = W.groundY(B.x + sf * d0, B.z + cf * d0, 0, true);
    if (g1 - g0 > (quad ? 0.3 : 0.24)) { B.x = ox; B.z = oz; const sp = Math.abs(B.v); B.v = 0; crash(B, sp, 'concrete'); if (cur !== B) return; } }
  if (rear && Math.abs(B.v) > 4) { const w = toWorld(B, 0, -(B.U.zr || 0.6)), l = B.skA; if (!l || Math.hypot(w.x - l.x, w.z - l.z) > 0.32) { skidMark(w.x, w.z, B.yaw, B.y || 0); B.skA = { x: w.x, z: w.z }; } }
  // the body: circles pushed out of walls, cars, the other bikes
  const circ = quad ? [[0.36, 0.55], [-0.36, 0.55], [0.36, -0.55], [-0.36, -0.55]] : [[0, 0.62], [0, 0.05], [0, -0.52]], rr = quad ? 0.32 : 0.3;
  let worst = 0, nx = 0, nz = 0, mat = null, hitCar = null;
  for (const [lx, lz] of circ) {
    toWorld(B, lx, lz, cp); const x0 = cp.x, z0 = cp.z; cp.gy = 0;
    const b = W.collide(cp, rr, LIEOPT), own = b && boxOwner.get(b); if (own) hitCar = own;
    for (const O of cars) if (O.moved && O !== cur && Math.hypot(O.x - B.x, O.z - B.z) < 7 && pushRect(cp, rr, O.x, O.z, O.yaw, O.hx, O.hz, O.bo)) hitCar = O;
    for (const O of others) if (Math.hypot(O.x - B.x, O.z - B.z) < 7) { if (O.kind === 'car') pushRect(cp, rr, O.x, O.z, O.yaw, O.hx, O.hz, O.bo); else if (pushRect(cp, rr, O.x, O.z, O.yaw, 0.15, 0.8, 0) && O.onHit) O.onHit(sf, cf, Math.abs(B.v)); }
    for (const O of bikes) if (O !== B && Math.hypot(O.x - B.x, O.z - B.z) < 4) pushRect(cp, rr, O.x, O.z, O.yaw, O.motor ? O.hx : 0.1, O.motor ? O.hz : 0.78, O.motor ? 0 : -0.02);
    const dx = cp.x - x0, dz = cp.z - z0, d = Math.hypot(dx, dz);
    if (d < 1e-5) continue;
    B.x += dx; B.z += dz;
    if (d > worst) { worst = d; nx = dx / d; nz = dz / d; mat = b && b.mat; }
  }
  if (worst) {
    const vn = (Math.sin(B.yaw) * nx + Math.cos(B.yaw) * nz) * B.v;
    if (vn < 0) { B.v *= Math.max(0, 1 + vn / Math.max(0.5, Math.abs(B.v))); if (hitCar && !hitCar.ai && -vn > 1.5) alarm(hitCar); crash(B, -vn, hitCar ? 'metal' : mat); }
  }
}
// a quad on its four wheels: pitched and rolled to the ground under them, the body rolling out a little in a turn
function quadPose(B, dt, sf, cf) {
  const U = B.U, W = E.world, g = B.g, lx = Math.cos(B.yaw), lz = -Math.sin(B.yaw), hw = 0.5, zf = U.zf, zr = U.zr;
  const yF = W.groundY(B.x + sf * zf, B.z + cf * zf, 0, true), yR = W.groundY(B.x - sf * zr, B.z - cf * zr, 0, true);
  const yL = W.groundY(B.x + lx * hw, B.z + lz * hw, 0, true), yRt = W.groundY(B.x - lx * hw, B.z - lz * hw, 0, true);
  const yG = (yF + yR) / 2, sl = Math.atan2(yF - yR, zf + zr), rl = Math.atan2(yL - yRt, 2 * hw);
  if (dt > 0) { B.slope = damp(B.slope ?? sl, sl, 12, dt); B.gY = damp(B.gY ?? yG, yG, 16, dt); B.rollG = damp(B.rollG ?? rl, rl, 12, dt); } else { B.slope = sl; B.gY = yG; B.rollG = rl; }
  const v = cur === B ? B.v : (B.rv || 0), yr = cur === B ? (B.yawRate || 0) : (B.ryr || 0);
  B.lean = dt > 0 ? damp(B.lean || 0, clamp(yr * v * 0.004, -0.05, 0.05), 6, dt) : 0;
  B.bump = Math.max(0, (B.bump || 0) - dt * 0.4);
  const jolt = B.bump * Math.sin((E.C ? E.C.t : 0) * 40);
  B.y = B.gY + Math.abs(jolt) * 0.3;
  g.position.set(B.x, B.y, B.z); g.rotation.set(-B.slope + jolt * 0.2, B.yaw, B.rollG + B.lean, 'YXZ');
  for (const w of U.wheels) { w.spin.rotation.x = B.spin; w.hub.rotation.y = w.front ? B.steer : 0; }
  U.steer.rotation.y = B.steer * 0.8;
  B.foot = 0; B.pitch = 0;
}
// ---- lamps: a daytime running light while the engine's on, the beam (the one pooled headlight) after dark, brake light
let MGLOW = null;
function motorLook(V, dt, I) {
  const nk = smooth(0.18, 0.5, E.world.night || 0), brake = (I.down && V.v > 0.3) || I.brake || V.wantOut;
  motorLamps(V, nk, brake, !V.engineOn);
  if (V.bump > 0 && E.C) E.C.shake = Math.max(E.C.shake || 0, V.bump * 0.8);
}
function motorLamps(V, nk, brake, off) {
  const U = V.U;
  U.headM.emissiveIntensity = off ? 0 : 0.6 + nk * 2.2;
  U.tailM.emissiveIntensity = off ? 0.12 : brake ? 2.4 : 0.35 + nk * 0.9;
  if (!V.glow) {
    if (!MGLOW) MGLOW = { w: new THREE.SpriteMaterial({ map: glowSprite('255,244,220'), color: 0xfff2dc, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }), r: new THREE.SpriteMaterial({ map: glowSprite('255,60,40'), color: 0xff3020, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }) };
    const wm = MGLOW.w.clone(), rm = MGLOW.r.clone(), grp = new THREE.Group();
    const mk = (m, p, s0) => { const o = new THREE.Sprite(m); o.position.copy(p); o.scale.setScalar(s0); o.renderOrder = 3; grp.add(o); return o; };
    const quad = V.type === 'quad', f = U.lampF, r = U.lampR;
    const s = quad ? [mk(wm, tv.set(0.17, f.y, f.z + 0.04), 0.55), mk(wm, tv.set(-0.17, f.y, f.z + 0.04), 0.55)] : [mk(wm, tv.set(f.x, f.y, f.z + 0.06), 0.7)];
    s.push(mk(rm, tv.set(r.x, r.y, r.z - 0.04), 0.45));
    V.g.add(grp); V.glow = { wm, rm, s, grp };
  }
  const G = V.glow;
  G.wm.opacity = off ? 0 : nk * 0.85; G.rm.opacity = off ? 0 : brake ? 0.7 : nk * 0.3;
  G.grp.visible = true;
  for (const o of G.s) o.visible = (o.material === G.wm ? G.wm.opacity : G.rm.opacity) > 0.01;
  if (V === cur) { if (off) headlight(null); else { headlight(V); spot.L.intensity = nk * 120; } }
}
function motorSound(kind) {
  if (!audio() || AC.state !== 'running') return;
  const t = AC.currentTime + 0.02;
  if (kind === 'kick') {   // the kick (or the button), the starter catching, a blip of the throttle
    blip(t, { f: 260, d: 0.08, g: 0.3 }); blip(t + 0.05, { f: 900, type: 'bandpass', q: 2, d: 0.05, g: 0.15 });
    for (let i = 0; i < 4; i++) blip(t + 0.15 + i * 0.07, { f: 90, f1: 70, osc: 'sawtooth', noise: false, d: 0.06, g: 0.16 });
    blip(t + 0.45, { f: 110, f1: 190, osc: 'sawtooth', noise: false, d: 0.3, g: 0.22 }); blip(t + 0.45, { f: 700, d: 0.25, g: 0.18 });
  } else if (kind === 'sputter') for (let i = 0; i < 5; i++) { blip(t + i * 0.16 + Math.random() * 0.05, { f: 70, f1: 40, osc: 'sawtooth', noise: false, d: 0.1, g: 0.2 - i * 0.03 }); blip(t + i * 0.16, { f: 500, d: 0.06, g: 0.12 }); }
}
// ---- recorded clips (the radio, siphoning, pouring): sounds/<path>.mp3, decoded once
const BUF = new Map();
function loadBuf(path) {
  if (!audio()) return Promise.reject(0);
  let p = BUF.get(path);
  if (!p) { p = fetch(`sounds/${path}.mp3`).then(r => r.ok ? r.arrayBuffer() : Promise.reject(0)).then(b => new Promise((ok, no) => AC.decodeAudioData(b, ok, no))); p.catch(() => BUF.delete(path)); BUF.set(path, p); }
  return p;
}
function playFile(path, gain = 0.5, loop = false) {
  const h = { src: null, stop() { if (this.src) { try { this.src.stop(); } catch { } this.src = null; } this.dead = true; } };
  loadBuf(path).then(b => { if (h.dead || !AC) return; const s = AC.createBufferSource(); s.buffer = b; s.loop = loop; const g = AC.createGain(); g.gain.value = gain; s.connect(g).connect(OUT); s.start(); h.src = s; }).catch(() => { });
  return h;
}
// ---- the car radio: O (or the radio button) — three stations, always 'live' (tune back in and it's moved on)
const STATIONS = [
  { name: 'KZMB 88.1', tag: 'Oldies Jukebox', files: ['act/d_juke_0', 'act/d_juke_1', 'act/d_juke_2', 'act/d_juke_3'], gap: 0.8, seed: 13 },
  { name: 'WHLW 97.3', tag: 'Disco Nights', files: ['act/m_disco', 'act/m_strum', 'act/m_disco', 'act/m_gtune'], gap: 0.4, seed: 71 },
  { name: 'AM 1610', tag: 'Emergency Broadcast', files: [0, 1, 2, 3, 4, 5, 6].flatMap(i => [`r/v_news_${i}`, `r/v_radio_${i}`, `r/v_radio_${i + 7 > 12 ? 12 : i + 7}`]), gap: 1.4, bed: 'act/j_static', seed: 5 },
];
let RAD = null, radTok = 0, radNoiseT = 0;
function radioChain() {
  if (RAD) return RAD;
  const hp = AC.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 140;
  const pk = AC.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 2300; pk.gain.value = 4;
  const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
  const g = AC.createGain(); g.gain.value = 0;
  hp.connect(pk).connect(lp).connect(g).connect(OUT);
  return (RAD = { in: hp, g, src: null, bed: null, idx: 0 });
}
function radioStop(R) { for (const k of ['src', 'bed']) if (R[k]) { try { R[k].onended = null; R[k].stop(); } catch { } R[k] = null; } }
function radioOn(idx) {
  if (!audio() || !idx) return;
  const R = radioChain(), tok = ++radTok, S = STATIONS[idx - 1]; R.idx = idx; radioStop(R);
  const t = AC.currentTime; R.g.gain.cancelScheduledValues(t); R.g.gain.setTargetAtTime(0.55, t, 0.05);
  blip(t + 0.01, { f: 2600, type: 'bandpass', q: 0.6, d: 0.35, g: 0.12 });   // the tuning hiss
  Promise.all(S.files.map(f => loadBuf(f).catch(() => null))).then(bufs => {
    bufs = bufs.filter(Boolean); if (tok !== radTok || !bufs.length) return;
    const lens = bufs.map(b => b.duration + S.gap), total = lens.reduce((a, b) => a + b, 0);
    let pos = (AC.currentTime + S.seed) % total, i = 0; while (i < lens.length - 1 && pos > lens[i]) { pos -= lens[i]; i++; }
    playTrack(tok, S, bufs, i, Math.min(pos, bufs[i].duration - 0.1));
  });
  if (S.bed) loadBuf(S.bed).then(b => { if (tok !== radTok) return; const s = AC.createBufferSource(); s.buffer = b; s.loop = true; const g = AC.createGain(); g.gain.value = 0.1; s.connect(g).connect(R.in); s.start(); R.bed = s; }).catch(() => { });
}
function playTrack(tok, S, bufs, i, off) {
  if (tok !== radTok || !RAD) return;
  const s = AC.createBufferSource(); s.buffer = bufs[i]; s.connect(RAD.in); s.start(AC.currentTime + 0.02, Math.max(0, off)); RAD.src = s;
  s.onended = () => { if (tok !== radTok) return; setTimeout(() => playTrack(tok, S, bufs, (i + 1) % bufs.length, 0), S.gap * 1000); };
}
function radioOff() { radTok++; if (!RAD || !AC) return; const t = AC.currentTime; RAD.g.gain.cancelScheduledValues(t); RAD.g.gain.setTargetAtTime(0, t, 0.06); const R = RAD, tk = radTok; setTimeout(() => { if (tk === radTok) radioStop(R); }, 300); RAD.idx = 0; }   /* [content] (was never stopping: idx is 0 by then — the static bed played on, silent, for ever) */
export function radioCycle() {
  const V = cur; if (!V || V.kind !== 'car' || V.anim) return;
  V.radio = ((V.radio || 0) + 1) % (STATIONS.length + 1);
  if (V.radio) { radioOn(V.radio); const S = STATIONS[V.radio - 1]; hudToast(`${S.name} · ${S.tag}`, 'grey'); } else { radioOff(); if (audio()) blip(AC.currentTime + 0.01, { f: 1800, type: 'bandpass', q: 3, d: 0.03, g: 0.15 }); hudToast('Radio off', 'grey'); }
  hudDirty = true;
}
function radioTick(V, dt) {
  if (!RAD || !V.radio || !RAD.idx) return;
  hold(RAD.g.gain, V.anim ? 0.2 : 0.55, AC.currentTime);   // (falls silent by itself if driving stops being updated: paused, a menu)
  radNoiseT -= dt; if (radNoiseT <= 0) { radNoiseT = 2.5; E.noise(tv.set(V.x, 0, V.z), 11); }   // the dead hear music too
}
if (typeof window !== 'undefined') window.addEventListener('keydown', e => { if (e.code !== 'KeyO' || e.repeat || !cur) return; const el = e.target; if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return; radioCycle(); });
// ---- car alarms: ram a parked car or shoot it and (if it has one — most do) it goes off: horn and lights, and every
// one of the dead within a long way hears it. Online, everyone hears it go.
const ALARMS = [];
function alarm(V, local = true) {
  const C = V && (V.C || V); if (!C || C.wreck || C.burnt || C.alarmDone || C.hidden || V === cur || V.truck) return;
  if (local && !C.alarm && !V.alarmable) return;   /* (world.js rolls C.alarm on each machine: a friend's alarm goes off here whatever this copy rolled) */
  C.alarmDone = true;
  if (E.SND.carAlarm) E.SND.carAlarm(tv3.set(C.x, 1, C.z).clone(), 14);
  ALARMS.push({ V, C, t: 0, dur: 14, nT: 0, local });
  if (local) { const P = E.getP && E.getP(); if (P && Math.hypot(P.s.pos.x - C.x, P.s.pos.z - C.z) < 30) hudToast('Car alarm! Every one of them heard that — move!', 'bad'); if (NET.isOnline()) NET.event('zaVeh', { a: 'alarm', i: cars.indexOf(V) }); }
}
function alarmsTick(dt) {
  for (let i = ALARMS.length - 1; i >= 0; i--) {
    const A = ALARMS[i]; A.t += dt;
    const on = A.t < A.dur && Math.floor(A.t / 0.4) % 2 === 0, lamps = (A.C.g && A.C.g.userData.lamps) || [];
    for (const m of lamps) m.emissiveIntensity = on ? 2.5 : 0;
    if (A.V.live && A.V.live.tail) A.V.live.tail.emissiveIntensity = on ? 1.6 : 0;
    if (A.local) { A.nT -= dt; if (A.nT <= 0 && A.t < A.dur) { A.nT = 2; E.noise(tv.set(A.C.x, 0, A.C.z), 60); } }
    if (A.t >= A.dur) { for (const m of lamps) m.emissiveIntensity = 0; if (A.V.live && A.V.live.tail) A.V.live.tail.emissiveIntensity = 0; ALARMS.splice(i, 1); }
  }
}
function alarmsReset() { for (const A of ALARMS) { for (const m of (A.C.g && A.C.g.userData.lamps) || []) m.emissiveIntensity = 0; } ALARMS.length = 0; }
let hooked = false;
function hookAlarms() {
  cars.forEach((V, i) => { V.alarmable = hash(i * 7 + 3) < 0.55; });   // (on top of world.js's own 35%: ~70% of cars have one)
  if (hooked) return; hooked = true;
  const ev = E.C && E.C.events;
  if (ev) { const prev = ev.hitBox; ev.hitBox = (b, dmg, u, p) => { if (prev) prev(b, dmg, u, p); const V = b && boxOwner.get(b); if (V && u && u.isPlayer) alarm(V); }; }   // a bullet into a parked car
  try { NET.on('event', m => { const d = m && m.d; if (!d || d.k !== 'ev' || d.type !== 'zaVeh' || !d.data) return; if (d.data.a === 'alarm') { const V = cars[d.data.i]; if (V) alarm(V, false); } }); } catch { }
}
// ---- siphoning a parked car's tank into a can, and filling a motorbike / quad from it
let SIPH = null;
export function moreUses(px, pz, P) {
  const out = []; if (!E || cur || SIPH) return out; if (P) lastP = P;
  const G = window.ZA && window.ZA.G, cans = (G && G.inv && G.inv.gascan) || 0;
  try { out.push(...AIR.uses(px, pz, P)); } catch (e) { console.error('[air]', e); }   // [air] fly the helicopter, drive a boat, fill their tanks, ride with a friend
  bikes.forEach((B, i) => {
    if (!B.motor || B.remoteT > 0 || cans <= 0 || B.fuel > 0.9) return;
    if (Math.hypot(B.x - px, B.z - pz) > 1.9) return;
    const S = MOTOR[B.type];
    out.push({ label: `Fill the ${S.name}'s tank`, sub: `pour in your gas can · ${Math.round(B.fuel * 100)}% now`, at: { x: B.x + Math.sin(B.yaw) * 0.2, y: (B.y || 0) + (B.type === 'quad' ? 0.85 : 1.0), z: B.z + Math.cos(B.yaw) * 0.2 }, key: 'zaFill' + i, bias: 0.04, go: () => startSiphon(B, 'fill') });
  });
  if (cans < 2) {
    let best = null, bd = 1.45, bp = null;
    for (const V of cars) {
      if (V.siphoned || V.C.hidden || V.truck || V === cur || V.pass) continue;
      const fd = toWorld(V, V.hx + 0.25, V.spec.wheelZ[1] - 0.3), d = Math.hypot(fd.x - px, fd.z - pz);
      if (d < bd) { bd = d; best = V; bp = fd; }
    }
    if (best) out.push({ label: 'Siphon gas out of the car', sub: 'about 5 s on your knees · fills a gas can · noisy', at: { x: bp.x, y: (best.y || 0) + 0.75, z: bp.z }, key: 'zaSiphon', go: () => startSiphon(best, 'siphon') });
  }
  // online: a friend on a motorbike — climb on the back
  if (NET.isOnline() && !(NET.optOf && NET.optOf('pvp'))) {
    const pl = NET.players();
    for (const p of pl) {
      if (p.me || !p.veh || p.veh[0] !== 'b' || !p.alive) continue;
      const B = bikes[p.veh[1]]; if (!B || !B.motor || B.type === 'quad' || !B.U.pillion) continue;
      if (pl.some(q => q.veh && q.veh[0] === 'r' && q.veh[1] === p.id)) continue;   // somebody's already on the back
      if (Math.hypot(B.x - px, B.z - pz) > 2.3) continue;
      out.push({ label: `Hop on the back with ${p.name}`, sub: 'ride pillion · E to get off', at: { x: B.x, y: (B.y || 0) + 1.0, z: B.z }, key: 'zaPil' + p.id, bias: -0.45, go: () => pillionOn(p.id, B) });
    }
  }
  return out;
}
function startSiphon(T, mode) {
  const P = lastP || (E.getP && E.getP()); if (!P || cur) return;
  SIPH = { T, mode, t: 0, dur: mode === 'fill' ? 2.6 : 5, x: P.s.pos.x, z: P.s.pos.z, P };
  if (P.s.play) P.s.play('Fixing_Kneeling', { loop: true, fade: 0.3 });
  const yaw = Math.atan2(T.x - P.s.pos.x, T.z - P.s.pos.z); P.s.yaw = P.s.aimYaw = yaw;
  SIPH.snd = playFile(mode === 'fill' ? 'act/d_pour' : 'act/j_slosh', 0.45, true);
  tv.set(T.x, 0, T.z); E.noise(tv, mode === 'fill' ? 4 : 7);
  hudDirty = true;
}
function siphonTick(dt) {
  const S = SIPH; if (!S) return;
  const P = S.P, G = window.ZA && window.ZA.G;
  const stop = () => { if (S.snd) S.snd.stop(); if (P.s.stopAct) P.s.stopAct(0.3); SIPH = null; hudDirty = true; };
  if (!P.alive || cur || (G && G.state !== 'play' && G.state !== 'bag') || Math.hypot(P.s.pos.x - S.x, P.s.pos.z - S.z) > 0.9 || (G && G.grabbedBy)) { stop(); return; }
  if (P.s.act !== 'Fixing_Kneeling' && P.s.play && S.t > 0.4 && S.t < S.dur - 0.3) P.s.play('Fixing_Kneeling', { loop: true, fade: 0.2 });
  S.t += dt;
  if (S.t < S.dur) return;
  stop();
  if (S.mode === 'siphon') {
    S.T.siphoned = true;
    if (window.ZA && window.ZA.addItem) window.ZA.addItem('gascan', 1);
    if (E.SND.pickup) E.SND.pickup('item');
    hudToast('Siphoned a can of gas — it\'ll run a motorbike or a quad', 'good');
  } else if (G && G.inv && G.inv.gascan > 0) {
    G.inv.gascan--; if (!G.inv.gascan) delete G.inv.gascan;
    if (S.T.air) AIR.filled(S.T);   // [air]
    else { S.T.fuel = 1; hudToast(`The ${MOTOR[S.T.type].name}'s tank is full`, 'good'); }
  }
}
// ---- online: on the back of a friend's motorbike (your seat goes where their bike goes; E gets you off)
let PIL = null;
function pillionOn(id, B) {
  const P = lastP || (E.getP && E.getP()); if (!P || cur) return;
  PIL = { kind: 'bike', pillion: true, motor: true, B, id, x: B.x, z: B.z, yaw: B.yaw, v: 0, y: B.y, exitHeld: true };
  cur = PIL; rider = P; P.s.vel.set(0, 0, 0); P.s.speed = 0; P.s.resetActs && P.s.resetActs();
  sound('bikeOn', B);
}
export const pillionVeh = () => (cur && cur.pillion ? ['r', cur.id] : cur && cur.air ? AIR.netVeh(cur) : RIDES.netVeh(cur));   /* [w9] (a ride, or pushing a cart on foot) */   // [air] (the helicopter / a boat: its own code for the others)
function pillionOff(msg) {
  const Q = PIL, P = rider; PIL = null; if (cur && cur.pillion) { cur = null; rider = null; }
  if (!Q || !P) return;
  const B = Q.B, W = E.world;
  for (const [lx, lz] of [[-(B.hx + 0.45), -0.3], [B.hx + 0.45, -0.3], [0, -(B.hz + 0.6)], [-(B.hx + 0.9), 0], [B.hx + 0.9, 0]]) {
    const w = toWorld(B, lx, lz), p = { x: w.x, z: w.z, gy: 0 }; W.collide(p, 0.33);
    if (Math.hypot(p.x - w.x, p.z - w.z) < 0.15) { P.s.place(p.x, p.z, B.yaw, W.groundY(p.x, p.z, 0, false)); break; }
  }
  P.s.pivot.rotation.set(0, B.yaw, 0);
  if (msg) hudToast(msg, 'grey');
}
function pillionStep(dt, I) {
  const Q = PIL; if (!Q) return;
  const p = NET.isOnline() ? NET.players().find(q => q.id === Q.id) : null;
  if (!p || !p.veh || p.veh[0] !== 'b' || bikes[p.veh[1]] !== Q.B) { pillionOff('Off the bike — your ride stopped'); return; }
  if (I.exit && !Q.exitHeld) { pillionOff(); return; }
  if (!I.exit) Q.exitHeld = false;
  const B = Q.B; Q.x = B.x; Q.z = B.z; Q.yaw = B.yaw; Q.y = B.y; Q.v = B.rv || 0;
  if (rider.s.update) rider.s.update(0, { move: null, speed: 0, aimYaw: B.yaw, aimPitch: 0, combat: 0 });
  seat(B, dt, rider, -2);
}
// ---- every frame (main.js step): alarms, siphoning, friends' motorbikes (and whoever's on the back), the little HUD
const BV = new THREE.Vector3();
export function tick(dt) {
  if (!E) return;
  alarmsTick(dt);
  siphonTick(dt);
  if (PIL && rider && rider.alive === false) pillionOff();   // (down on the back of the bike: you come off it)
  if (NET.isOnline()) remoteTick(dt);
  AIR.tick(dt); AIR.uiTick();   // [air] the craft nobody here is in: friends flying them, rotors running down, wakes
  RIDES.tick(dt);   // [w9]
  hudTick();
}
function remoteTick(dt) {
  const now = performance.now(), pl = NET.players();
  for (const B of bikes) {
    if (B === cur) { B.lx = B.x; B.lz = B.z; B.lyaw = B.yaw; continue; }
    const d = B.lx === undefined ? 0 : Math.hypot(B.x - B.lx, B.z - B.lz);
    if (d > 0.003 && d < 6) {   // moved by somebody else's game (net.js puts it where they are)
      const fwd = (B.x - B.lx) * Math.sin(B.yaw) + (B.z - B.lz) * Math.cos(B.yaw);
      B.rv = damp(B.rv || 0, (fwd / Math.max(dt, 1e-3)), 6, dt); B.ryr = damp(B.ryr || 0, wrapPi(B.yaw - (B.lyaw ?? B.yaw)) / Math.max(dt, 1e-3), 6, dt);
      if (!(B.remoteT > 0)) { bikeParked(B.g, false); B.down = false; B.U.stand.rotation.set(0, 0, -1.4); if (B.motor) B.engineOn = true; }
      B.remoteT = 1.2;
    } else if (B.remoteT > 0) { B.rv = damp(B.rv || 0, 0, 4, dt); B.ryr = damp(B.ryr || 0, 0, 4, dt); }
    if (pl.some(p => !p.me && p.veh && p.veh[0] === 'b' && bikes[p.veh[1]] === B)) {   /* [content] a friend sat on it, stopped: still theirs (not parked under them, not yours to take) */
      if (!(B.remoteT > 0)) { bikeParked(B.g, false); B.down = false; B.U.stand.rotation.set(0, 0, -1.4); if (B.motor) B.engineOn = true; B.rv = B.rv || 0; B.ryr = B.ryr || 0; }
      B.remoteT = 1.2;
    }
    B.lx = B.x; B.lz = B.z; B.lyaw = B.yaw;
    if (!(B.remoteT > 0)) continue;
    B.remoteT -= dt;
    B.spin += (B.rv || 0) / B.U.r * dt; B.steer = damp(B.steer, clamp((B.ryr || 0) * B.U.base / Math.max(2, Math.abs(B.rv || 0)), -0.4, 0.4), 6, dt);
    pose(B, dt);
    if (B.motor) motorLamps(B, smooth(0.18, 0.5, E.world.night || 0), false, false);
    if (B.remoteT <= 0) { if (B.motor) { B.engineOn = false; motorLamps(B, 0, false, true); } B.rv = 0; park(B); continue; }
    // the rider (their puppet) sat on it, and anyone on the back
    for (const p of pl) {
      const u = p.unit; if (!u || !u.s || p.me || !p.veh) continue;
      const onIt = p.veh[0] === 'b' && bikes[p.veh[1]] === B, back = p.veh[0] === 'r' && pl.some(q => q.id === p.veh[1] && q.veh && q.veh[0] === 'b' && bikes[q.veh[1]] === B);
      if (!onIt && !back) continue;
      if (back) { u.s.setVisible(true); if (u.s.update) u.s.update(dt, { move: null, speed: 0, aimYaw: B.yaw, aimPitch: 0, combat: 0 }); }
      else if (now - (u._seatT || 0) < 4) continue;   // (net.js poses a rider once a frame; this goes on top, once)
      u._seatT = now;
      try { seat(B, dt, u, back ? -2 : 1); } catch { }
    }
  }
  // your own bike: whoever's on your back
  if (cur && cur.motor && !cur.pillion) for (const p of pl) {
    const u = p.unit; if (!u || !u.s || p.me || !p.veh || p.veh[0] !== 'r' || p.veh[1] !== NET.localId) continue;
    u.s.setVisible(true); if (u.s.update) u.s.update(dt, { move: null, speed: 0, aimYaw: cur.yaw, aimPitch: 0, combat: 0 });
    try { seat(cur, dt, u, -2); } catch { }
  }
}
// ---- the HUD: speed, the gas gauge (motorbikes), the radio (cars), siphoning progress
let HUD = null, hudDirty = true, hudLast = '';
const RADIO_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="12" rx="2"/><path d="M7 8l10-5"/><circle cx="15.5" cy="14" r="3"/><path d="M6.5 12h4M6.5 15h4M6.5 18h4"/></svg>';
const GAS_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 6.5h9.5l4.5 4.5V21H5z"/><path d="M14.5 6.5V3h-5M9 12l5.5 5.5M14.5 12L9 17.5"/></svg>';
function hud() {
  if (HUD) return HUD;
  const st = document.createElement('style');
  st.textContent = `#zaVeh{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 14px);transform:translateX(-50%);z-index:40;display:none;align-items:center;gap:10px;padding:6px 10px;border-radius:14px;background:rgba(10,12,14,.6);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);color:#ece6d8;font:600 13px/1.1 Oswald,-apple-system,Helvetica,sans-serif;letter-spacing:.04em;pointer-events:none;box-shadow:0 2px 10px rgba(0,0,0,.35);max-width:calc(100vw - 32px);box-sizing:border-box;white-space:nowrap}
#zaVeh.on{display:flex}#zaVeh .zvSpd b{font-size:20px}#zaVeh .zvSpd small{font-size:10px;opacity:.7;margin-left:3px}
#zaVeh .zvFuel{display:flex;align-items:center;gap:5px}#zaVeh svg{width:17px;height:17px;flex:none}
#zaVeh .zvBar{width:56px;height:7px;border-radius:4px;background:rgba(255,255,255,.16);overflow:hidden}#zaVeh .zvBar i{display:block;height:100%;background:#e0b23a;border-radius:4px}#zaVeh .zvBar.low i{background:#e0442e}
#zaVeh button{pointer-events:auto;display:flex;align-items:center;gap:6px;border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.08);color:inherit;font:inherit;border-radius:10px;padding:4px 10px;min-height:36px;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
#zaVeh button.on{border-color:#e0b23a;color:#ffd77a}#zaVeh .zvSt{font-size:12px;overflow:hidden;text-overflow:ellipsis;max-width:34vw}
#zaVeh .zvProg{width:110px;height:8px;border-radius:4px;background:rgba(255,255,255,.16);overflow:hidden}#zaVeh .zvProg i{display:block;height:100%;background:#8fd16a}
#zaVeh [hidden]{display:none!important}#zaVeh .zvAlt{font-size:13px;color:#cfe6ff;letter-spacing:.06em}#zaVeh .zvAlt.st{color:#ffd77a}
#zaVeh .zvSt{background:none;color:inherit;padding:0;margin:0}
body.tcDrive #zaVeh{bottom:calc(env(safe-area-inset-bottom,0px) + 6px);gap:7px;padding:4px 8px;font-size:12px}body.tcDrive #zaVeh .zvSpd b{font-size:16px}body.tcDrive #zaVeh .zvSt{max-width:18vw}body.tcDrive #zaVeh .zvBar{width:40px}`;
  document.head.appendChild(st);
  const el = document.createElement('div'); el.id = 'zaVeh';
  el.innerHTML = `<span class="zvSpd"><b>0</b><small>KM/H</small></span><span class="zvFuel" hidden>${GAS_SVG}<span class="zvBar"><i></i></span></span><span class="zvAlt" hidden></span><button class="zvRad" hidden type="button" aria-label="Car radio (O)">${RADIO_SVG}<span class="zvSt">Radio off</span></button><span class="zvSip" hidden><span class="zvT">SIPHONING</span> <span class="zvProg"><i></i></span></span>`;
  document.body.appendChild(el);
  const btn = el.querySelector('.zvRad');
  const go = e => { e.preventDefault(); e.stopPropagation(); radioCycle(); };
  btn.addEventListener('pointerdown', go); btn.addEventListener('touchstart', e => e.stopPropagation(), { passive: true }); btn.addEventListener('mousedown', e => e.stopPropagation());
  HUD = { el, spd: el.querySelector('.zvSpd b'), fuel: el.querySelector('.zvFuel'), bar: el.querySelector('.zvFuel .zvBar'), barI: el.querySelector('.zvFuel .zvBar i'), rad: btn, st: btn.querySelector('.zvSt'), alt: el.querySelector('.zvAlt'), sip: el.querySelector('.zvSip'), sipT: el.querySelector('.zvSip .zvT'), prog: el.querySelector('.zvSip .zvProg i') };
  return HUD;
}
function hudTick() {
  const G = window.ZA && window.ZA.G, V = cur && !cur.pillion ? cur : null, playing = G && (G.state === 'play' || G.state === 'bag');
  const show = playing && ((V && !V.anim) || SIPH);
  if (!show) { if (HUD && HUD.el.classList.contains('on')) HUD.el.classList.remove('on'); return; }
  const H = hud();
  const air = V && V.air ? AIR.hudInfo(V) : V && V.ride ? RIDES.hudInfo(V) : null;   /* [w9] */   // [air] speed, fuel and the altitude (or the start-up)
  const sp = air ? air.spd : V ? Math.round(Math.abs(V.v) * 3.6) : 0, motor = V && V.motor, car = V && V.kind === 'car', gas = motor || (air && !air.pass), fuel = air ? air.fuel : motor ? V.fuel : 0;
  const k = [!!V, sp, gas ? Math.round(fuel * 50) : -1, car ? (V.radio || 0) : -1, SIPH ? Math.round(SIPH.t / SIPH.dur * 40) : -1, air ? `${air.alt}|${air.spool}` : ''].join();
  if (k === hudLast && !hudDirty && H.el.classList.contains('on')) return;
  hudLast = k; hudDirty = false;
  H.el.classList.add('on');
  H.spd.parentNode.hidden = !V; H.spd.textContent = sp;
  H.fuel.hidden = !gas; if (gas) { H.barI.style.width = Math.round(fuel * 100) + '%'; H.bar.classList.toggle('low', fuel < 0.2); }
  H.alt.hidden = !air || air.alt == null; if (air && air.alt != null) { H.alt.textContent = air.spool != null ? `START ${air.spool}%` : `ALT ${air.alt} m`; H.alt.classList.toggle('st', air.spool != null); }
  H.rad.hidden = !car; if (car) { const S = V.radio ? STATIONS[V.radio - 1] : null; H.st.textContent = S ? (document.body.classList.contains('tcDrive') ? S.name : `${S.name} · ${S.tag}`) : 'Radio off'; H.rad.classList.toggle('on', !!S); }
  H.sip.hidden = !SIPH; if (SIPH) { H.sipT.textContent = SIPH.mode === 'fill' ? 'FILLING THE TANK' : 'SIPHONING GAS'; H.prog.style.width = Math.round(Math.min(1, SIPH.t / SIPH.dur) * 100) + '%'; }
}
function hudToast(text, kind = 'grey') {
  try { const box = document.getElementById('toasts'); if (!box) return; const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = text; box.appendChild(t); setTimeout(() => t.classList.add('out'), 2800); setTimeout(() => t.remove(), 3600); } catch { }
}

// [traffic] the pieces traffic.js drives its own cars and bikes with (the same body, wheels, lights and seated pose)
export { seat as seatRider, pose as bikePose, carLook, ringOf, pushRect, toWorld as carToWorld, toLocal as carToLocal, LIEOPT, dent as dentCar };
