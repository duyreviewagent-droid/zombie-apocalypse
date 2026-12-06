// js/act/homelife.js — [home] EVERYDAY LIFE in the rest of the house and the yard (Maple Hollow's houses first).
// What was already here stays where it is (lamps and room lights: common.js · curtains, windows: more.js · the grill,
// the mower, the hose, the mail, the garage door by hand, the piano: maple.js · TV channels and the remote: common.js).
// This file adds the rest of a normal day, each with the real body (poses, hand IK on real parts), real recordings,
// and the result shown to everybody online:
//   · LOCK / UNLOCK the front and back doors (a thumb-turn inside, your house key outside): a locked door takes far
//     less from the fists of the dead. Opening it unlocks it.
//   · the room lights' fixtures really glow · a lit window at night draws them · drawn curtains hide you (zombies.js)
//   · the GARAGE DOOR OPENER: a wall button, a ceiling motor that hums and lights while the door runs
//   · MAKE THE BED (yours is unmade on a new run; any bed you lie on is too)
//   · an ARMCHAIR in every living room: sit, then read a book (a real book in your hands)
//   · VIDEO GAMES: the console under the TV, the pad in your hands, DEAD ZONE on the TV itself
//   · CHARGE YOUR PHONE on the dresser (its battery % is the phone's own)
//   · the THERMOSTAT (heat / AC, the furnace rumbles) · a CEILING FAN with a pull chain
//   · the TRASH CAN out to the curb (wheel it) · the PORCH SWING · FILL THE DOG BOWL (dog.js's kennel, your dog eats)
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { C } from '../state.js';
import * as MP from '../mp.js';
import { arcadeGame } from './games.js';

export default function setup(A) {
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  const pick = L => L[Math.floor(Math.random() * L.length)];
  const ZA = () => window.ZA || {};
  const outbreak = () => !!(A.G && A.G.phase === 'outbreak');
  const powerOut = () => !!(A.world && A.world.powerOn === 0);
  const mobile = () => !!C.mobile;
  // a Maple house's own local frame (mirror included) — the same as world.js builds them in
  const HL = (H, lx, lz) => { const c = Math.cos(H.yaw), s = Math.sin(H.yaw), f = H.flip || 1; return [H.x + lx * f * c + lz * s, H.z - lx * f * s + lz * c]; };
  const HD = (H, dx, dz) => { const c = Math.cos(H.yaw), s = Math.sin(H.yaw), f = H.flip || 1; return [dx * f * c + dz * s, -dx * f * s + dz * c]; };
  const toL = (H, x, z) => { const c = Math.cos(H.yaw), s = Math.sin(H.yaw), f = H.flip || 1, dx = x - H.x, dz = z - H.z; return [(dx * c - dz * s) * f, dx * s + dz * c]; };
  const HY = (H, dx, dz) => { const [a, b] = HD(H, dx, dz); return Math.atan2(a, b); };   // the world yaw of a local direction
  const P3 = (H, lx, y, lz) => { const [x, z] = HL(H, lx, lz); return { x, y, z }; };
  const homesOf = W => [...new Set((W.furn || []).filter(f => f.kind === 'bed' && f.house && f.house.front).map(f => f.house))];
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E3 = new THREE.Euler(), SC = V3(1, 1, 1), UP = V3(0, 1, 0);
  const mat4 = (x, y, z, yaw, rx = 0, rz = 0) => { E3.set(rx, yaw, rz, 'YXZ'); Q.setFromEuler(E3); return new THREE.Matrix4().compose(V3(x, y, z), Q, SC); };
  const RB = (w, h, d, r = 0.03, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.05, h / 2.05, d / 2.05));
  const strip = g => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; };
  const put = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { g.rotateX(rx); g.rotateZ(rz); g.rotateY(ry); g.translate(x, y, z); return strip(g); };
  const instOf = (geo, mat, list, shadow = true) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); list.forEach((M, i) => m.setMatrixAt(i, M)); m.count = list.length; m.castShadow = shadow; m.receiveShadow = true; m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); return m; };
  const mpOn = () => { try { return MP.on(); } catch { return false; } };
  const send = d => { try { if (mpOn()) MP.NETMOD.event('home', d); } catch { } };
  const B = { built: null, chairs: [], games: [], thermo: [], fans: [], swings: [], chargers: [], ims: [] };   // what this file built on the map

  // ================================================================ BUILD: the furniture and fittings in every house
  A.onBuild('maple', (K) => {
    const W = K.W || A.world, MAT = K.MAT; B.built = W; for (const m of B.ims) m.removeFromParent(); B.ims = [];
    B.chairs = []; B.games = []; B.thermo = []; B.fans = []; B.swings = []; B.chargers = [];
    const homes = homesOf(W); if (!homes.length) return;
    const fab = MAT.fabric3 || MAT.fabric0 || std({ color: 0x6b5a48, roughness: 1 }), wood = MAT.walnut || std({ color: 0x5a3a22, roughness: 0.5 });
    const black = std({ color: 0x141416, roughness: 0.35, metalness: 0.1 }), grey = std({ color: 0x2a2b30, roughness: 0.55 }), white = std({ color: 0xeeeae2, roughness: 0.5 });
    const free = (x, z, hx, hz, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw);
      for (const b of W.boxes) { if (Math.abs(b.x - x) > 4 || Math.abs(b.z - z) > 4) continue; if (b.off || b.y0 > 1.6 || b.y1 < 0.1) continue; const dx = b.x - x, dz = b.z - z, lx = dx * c - dz * s, lz = dx * s + dz * c;
        if (b.r > 2) continue;   // (walls: only their own footprint counts, and the chairs sit in from them)
        if (Math.abs(lx) < hx + Math.min(b.r, 0.4) && Math.abs(lz) < hz + Math.min(b.r, 0.4)) return false; }
      for (const D of W.doors) if (Math.hypot(D.x - x, D.z - z) < 1.3) return false;
      return true; };
    // ---- the ARMCHAIR (by the front window, turned to the room): a padded base, a seat cushion, a raked back, rolled arms
    { const fabG = mergeGeometries([put(RB(0.86, 0.26, 0.8, 0.05), 0, 0.25, 0), put(RB(0.62, 0.13, 0.64, 0.05, 3), 0, 0.43, 0.06), put(RB(0.86, 0.62, 0.2, 0.07, 3), 0, 0.67, -0.31, -0.12),
        put(RB(0.6, 0.42, 0.13, 0.06, 3), 0, 0.71, -0.18, -0.16), put(RB(0.14, 0.27, 0.8, 0.06, 3), -0.37, 0.5, 0), put(RB(0.14, 0.27, 0.8, 0.06, 3), 0.37, 0.5, 0)]);
      const legG = mergeGeometries([-1, 1].flatMap(sx => [-1, 1].map(sz => put(new THREE.CylinderGeometry(0.022, 0.016, 0.12, 8), sx * 0.36, 0.06, sz * 0.33))));
      const list = [];
      for (const H of homes) {
        for (const [lx, lz, fx, fz] of [[0.3, 4.22, -0.75, -1], [-1.55, 4.2, 0.3, -1]]) {
          const [x, z] = HL(H, lx, lz), yaw = HY(H, fx, fz);
          if (!free(x, z, 0.44, 0.42, yaw)) continue;
          K.solid(x, z, 0.44, 0.42, yaw, 0.6, 'cloth');
          list.push(mat4(x, 0, z, yaw)); B.chairs.push({ H, x, z, yaw, seat: 0.5 }); break;
        }
      }
      const a = instOf(fabG, fab, list), b = instOf(legG, wood, list, false); K.scene ? K.scene.add(a, b) : A.scene.add(a, b); B.ims.push(a, b);
    }
    // ---- the GAMES CONSOLE on the TV cabinet (a green light on the front) and its controller beside it
    { const conG = mergeGeometries([put(RB(0.26, 0.055, 0.3, 0.012), 0, 0.583, 0), put(RB(0.2, 0.006, 0.24, 0.002), 0, 0.613, 0)]);
      const ledG = put(new THREE.BoxGeometry(0.004, 0.006, 0.03), 0.131, 0.585, 0.08);
      const padG = padGeo();
      const L1 = [], L2 = [];
      for (const H of homes) {
        const [cx, cz] = HL(H, -0.62, 3.05), [px, pz] = HL(H, -0.52, 3.38), cy = HY(H, -1, 0);
        L1.push(mat4(cx, 0, cz, cy));
        const pm = mat4(px, 0.555, pz, cy + 0.5); L2.push(pm);
        B.games.push({ H, x: px, z: pz, y: 0.57, padM: pm, i: B.games.length, tv: P3(H, -0.636, 1.025, 2.6), tvN: HD(H, -1, 0), kneel: HL(H, -1.75, 2.6), kneelYaw: HY(H, 1, 0) });
      }
      const ledM = std({ color: 0x1aff5a, emissive: 0x18ff50, emissiveIntensity: 1.6 });
      const a = instOf(conG, black, L1), b = instOf(ledG, ledM, L1, false), c = instOf(padG, grey, L2, false); A.scene.add(a, b, c); B.ims.push(a, b, c); B.padIM = c;
    }
    // ---- the THERMOSTAT on the living-room wall by the kitchen (a round-cornered box, a little lit display)
    { const body = put(RB(0.1, 0.12, 0.028, 0.012), 0, 0, 0.014), scr = put(new THREE.PlaneGeometry(0.06, 0.035), 0, 0.018, 0.0285);
      B.thermoTex = canvasTex(96, 56); const sm = new THREE.MeshBasicMaterial({ map: B.thermoTex, toneMapped: false });
      const L = [];
      for (const H of homes) { const [x, z] = HL(H, -0.6, 0.51), yaw = HY(H, 0, 1); L.push(mat4(x, 1.5, z, yaw)); B.thermo.push({ H, x, z, y: 1.5, yaw, set: 68 }); }
      const a = instOf(body, white, L, false), b = instOf(scr, sm, L, false); A.scene.add(a, b); B.ims.push(a, b);
    }
    // ---- the CHARGER on the dresser: a white cable from the socket by the floor up the back of the dresser to the top
    { const L = [];
      for (const H of homes) { const [x, z] = HL(H, 1.45, 3.3), yaw = HY(H, 1, 0), [ox, oz] = HL(H, 1.11, 3.3);
        L.push(mat4(x, 1.205, z, yaw)); B.chargers.push({ H, x, z, y: 1.215, yaw, plug: { x: ox, y: 0.3, z: oz } }); }
      const g = mergeGeometries([put(new THREE.CylinderGeometry(0.003, 0.003, 0.3, 5), 0, 0.004, -0.18, Math.PI / 2), put(new THREE.CylinderGeometry(0.003, 0.003, 0.92, 5), 0, -0.45, -0.33), put(RB(0.022, 0.012, 0.035, 0.004), 0, 0.006, -0.03), put(RB(0.05, 0.05, 0.03, 0.006), 0, -0.9, -0.33)]);
      const a = instOf(g, white, L, false); A.scene.add(a); B.ims.push(a);
    }
    // ---- the CEILING FAN in each living room (on the light: a brushed-nickel motor, five walnut blades) — made at run time
    for (const H of homes) { const [x, z] = HL(H, -2.5, 2.7); B.fans.push({ H, x, z, y: 2.8 }); }
    // ---- the PORCH SWING: a slatted bench on chains under the porch roof, beside the front door (where it fits)
    { const L = [];
      for (const H of homes) {
        const D = H.front; if (!D) continue; const [fdx] = toL(H, D.x, D.z);
        for (const sd of [1, -1]) {
          const lx = fdx + sd * 1.02, [x, z] = HL(H, lx, 6.25), yaw = HY(H, -sd, 0);   // (it faces across the porch, to the door)
          if (!free(x, z, 0.6, 0.3, yaw)) continue;
          const fy = 0.12;   // (the porch slab; W.groundY / W.near can't be asked while the map is still building — no grid yet)
          K.solid(x, z, 0.58, 0.28, yaw, fy + 0.6, 'wood', fy + 0.3);
          L.push(mat4(x, fy + 2.5, z, yaw)); B.swings.push({ H, x, z, yaw, fy, top: fy + 2.5, a: 0, va: 0, i: L.length - 1 }); break;
        }
      }
      B.swingIM = instOf(swingGeo(), MAT.oak || wood, L); A.scene.add(B.swingIM); B.ims.push(B.swingIM);
      B.chainIM = instOf(chainGeo(), MAT.darkMetal || black, L, false); A.scene.add(B.chainIM); B.ims.push(B.chainIM);
    }
  });
  function padGeo() {   // a games controller: a body, two grips, sticks, a d-pad and four face buttons
    const parts = [put(RB(0.15, 0.03, 0.075, 0.012, 3), 0, 0.015, 0)];
    for (const sx of [-1, 1]) parts.push(put(new THREE.SphereGeometry(0.03, 10, 8).scale(1, 0.6, 1.25), sx * 0.06, 0.012, -0.03));
    for (const sx of [-1, 1]) parts.push(put(new THREE.CylinderGeometry(0.011, 0.013, 0.014, 10), sx * 0.025, 0.035, 0.008));
    parts.push(put(new THREE.BoxGeometry(0.03, 0.006, 0.01), -0.05, 0.032, 0.012), put(new THREE.BoxGeometry(0.01, 0.006, 0.03), -0.05, 0.032, 0.012));
    for (const [bx, bz] of [[0.05, 0], [0.05, 0.022], [0.039, 0.011], [0.061, 0.011]]) parts.push(put(new THREE.CylinderGeometry(0.005, 0.005, 0.008, 8), bx, 0.033, bz));
    return mergeGeometries(parts);
  }
  function swingGeo() {   // origin at the hooks under the porch roof; the seat hangs 2.1 m below; long axis local x, it faces +z
    const y = -2.05, parts = [];
    for (let k = 0; k < 5; k++) parts.push(put(RB(1.12, 0.024, 0.085, 0.008), 0, y, -0.18 + k * 0.09));
    for (let k = 0; k < 4; k++) parts.push(put(RB(1.12, 0.075, 0.024, 0.008), 0, y + 0.12 + k * 0.1, -0.25, -0.18));
    for (const sx of [-1, 1]) { parts.push(put(RB(0.06, 0.04, 0.46, 0.012), sx * 0.56, y + 0.22, 0)); parts.push(put(RB(0.05, 0.22, 0.05, 0.01), sx * 0.56, y + 0.1, 0.16)); parts.push(put(RB(0.05, 0.5, 0.05, 0.01), sx * 0.56, y + 0.24, -0.26, -0.18)); }
    parts.push(put(RB(0.05, 0.05, 0.5, 0.01), -0.5, y - 0.03, 0), put(RB(0.05, 0.05, 0.5, 0.01), 0.5, y - 0.03, 0));
    return mergeGeometries(parts);
  }
  function chainGeo() {   // four chains, from the seat's corners up to two eye hooks
    const y = -2.05, parts = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const a = V3(sx * 0.56, y + (sz < 0 ? 0.62 : 0.24), sz * 0.22), b = V3(sx * 0.52, 0, 0), L = a.distanceTo(b);
      const g = new THREE.CylinderGeometry(0.006, 0.006, L, 5); g.translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize())); g.translate(a.x, a.y, a.z); parts.push(strip(g));
    }
    for (const sx of [-1, 1]) parts.push(put(new THREE.TorusGeometry(0.02, 0.005, 5, 10), sx * 0.52, -0.01, 0));
    return mergeGeometries(parts);
  }
  function canvasTex(w, h) { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.userData = { cv }; return t; }

  // ================================================================ RUN STATE (reset on a new run, saved with the run)
  let RS = { run: null }, pending = null;
  const run = () => { const G = A.G; if (G && RS.run !== G.runId) newRun(); return RS; };
  function newRun() {
    const G = A.G, W = A.world;
    // whatever was going on: stopped, put back
    if (RS.binObj) setBinHome();
    for (const D of (W && W.doors) || []) { if (D.hlock) { D.hlock = false; boltShow(D); } }
    for (const F of B.fans) { F.sp = 0; F.w = 0; if (F.hum) { F.hum.stop(0.2); F.hum = null; } }
    for (const S of B.swings) { S.a = 0; S.va = 0; swingSet(S); }
    for (const g of B.games) padShow(g, true);
    for (const k of Object.keys(BEDS)) unmake(BEDS[k].rec, false);
    if (RS.furnace) { RS.furnace.stop(0.3); RS.furnace = null; }
    if (RS.motor) { RS.motor.stop(0.2); RS.motor = null; }
    for (const T of B.thermo) T.set = 68;
    RS = { run: G ? G.runId : null, bat: null, chg: null, bowl: 0, binAt: 'home', said: {} };
    // your own bed: you only just got up
    const bed = G && G.home && (W.furn || []).find(f => f.kind === 'bed' && f.house === G.home); if (bed) unmake(bed, true);
    if (pending) { const d = pending; pending = null; applySnap(d); }
  }
  function snap() {
    const G = A.G, W = A.world; if (!G || !W) return null; run();
    const homeBed = (W.furn || []).find(f => f.kind === 'bed' && f.house === G.home);
    const T = B.thermo.find(t => t.H === G.home);
    return { v: 1, lk: (W.doors || []).filter(D => D.hlock).map(D => D.id), bat: RS.bat == null ? null : Math.round(RS.bat), made: homeBed ? !BEDS[bedKey(homeBed)] : true, th: T ? T.set : 68, bin: RS.binAt === 'curb' ? 1 : 0 };
  }
  function applySnap(d) {
    const W = A.world, G = A.G; if (!d || !W) return;
    for (const id of d.lk || []) { const D = W.doors[id]; if (D && !D.broken) { D.hlock = true; boltShow(D); } }
    if (d.bat != null) RS.bat = clamp(+d.bat || 0, 0, 100);
    if (d.made) { const bed = (W.furn || []).find(f => f.kind === 'bed' && f.house === G.home); if (bed) unmake(bed, false); }
    const T = B.thermo.find(t => t.H === G.home); if (T && d.th) T.set = clamp(+d.th, 60, 80);
    if (d.bin) RS.wantCurb = true;
  }
  try { window.ZA_HOME = { snap, restore: d => { pending = d || null; RS.run = null; }, get state() { return RS; }, B }; } catch { }

  // ================================================================ MULTIPLAYER: what everybody sees (lights, lamps, curtains, locks, fans, beds, garage)
  // Other files' spots (the lights, the lamps, the curtains) are watched by wrapping their use(): after you use one,
  // its new state goes out; a friend's copy plays the same use() with a "ghost" body (no hands, no sound of your own).
  const SYNC = {
    roomlight: { get: I => !!I.state.on },
    lamp: { get: I => !!I.state.on },
    'more.curtain': { get: I => !!(I.rec.b && I.rec.b._moDrawn) },
    'home.lock': { get: I => !!I.rec.D.hlock, set: (I, v) => { const D = I.rec.D; if (!!D.hlock !== !!v && !D.broken) { D.hlock = !!v; boltShow(D); A.sound('r/metal_hit', V3(D.x, 1.1, D.z), { n: 5, gain: 0.18, rate: 2.1, ref: 1.2 }); } } },
    'home.fan': { get: I => I.rec.F.sp | 0, set: (I, v) => fanSet(I.rec.F, v | 0, true) },
    'home.bed': { get: I => !!BEDS[bedKey(I.rec.bed)], set: (I, v) => unmake(I.rec.bed, !!v) },
    'home.gbtn': { get: I => (I.rec.g.want || 0) > 0.5, set: (I, v) => garageRun(I.rec, v ? 1 : 0, true) },
  };
  const keyOf = I => I.def.id + ':' + I.i;
  function shareLater(I, before) {
    const S = SYNC[I.def.id]; if (!S || !mpOn()) return;
    const go = () => { const v = S.get(I); if (v !== before) send({ s: keyOf(I), x: Math.round(I.x * 10) / 10, z: Math.round(I.z * 10) / 10, v }); };
    try { (ZA().later || ((f, s) => setTimeout(f, s * 1000)))(go, 0.9); } catch { setTimeout(go, 900); }
  }
  let wrapped = new WeakSet();
  function wrapUses() {
    for (const I of A.find.spots()) {
      const def = I.def; if (!SYNC[def.id] || wrapped.has(def)) continue; wrapped.add(def);
      const orig = def.use;
      def.use = function (c) { const I2 = c.spot, b4 = I2 ? SYNC[def.id].get(I2) : null; const r = orig.call(this, c); if (I2 && !c.ghost) shareLater(I2, b4); return r; };
    }
  }
  function ghostCtx(I) {
    const Pl = A.P, at = { x: I.x, y: I.floorY + I.y, z: I.z }, noop = () => { };
    return { ghost: true, spot: I, def: I.def, state: I.state, rec: I.rec, c: I.c, obj: I.obj, G: A.G, C, P: Pl, S: Pl && Pl.s, world: A.world, scene: A.scene, camera: A.camera, THREE, SND: A.SND, A,
      mp: true, map: A.map, touch: A.touch, at, pos: (dy = 0) => V3(at.x, at.y + dy, at.z), pose: () => ({ on: false, phase: 'out', w: 0 }), leave: noop, posed: () => null, hands: noop, anim: () => 0, animStop: noop, face: noop,
      sound: (n, p = at, o) => A.sound(n, p, o), toast: noop, think: noop, noise: noop, buff: noop, minigame: () => Promise.resolve(null), later: (f, s) => (ZA().later ? ZA().later(f, s) : setTimeout(f, s * 1000)), tick: f => { A.tick(f); return noop; }, addItem: noop };
  }
  try {
    MP.hooks.home = e => {
      if (!e || !e.s || !A.world) return;
      const [id, iS] = String(e.s).split(':'), i = +iS, S = SYNC[id]; if (!S) return;
      let I = A.find.spots(id).find(q => q.i === i);
      if (!I || (e.x != null && Math.hypot(I.x - e.x, I.z - e.z) > 0.6)) I = A.find.spots(id).slice().sort((a, b) => Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z))[0];
      if (!I || S.get(I) === e.v) return;
      if (S.set) S.set(I, e.v); else { try { I.def.use(ghostCtx(I)); } catch (er) { console.warn('[home] sync', er); } }
    };
  } catch { }

  // ================================================================ 1 · LOCK THE DOOR (front and back doors of every house; outside: only yours, with your key)
  const boltGeo = { turn: new THREE.BoxGeometry(0.014, 0.05, 0.014), rose: new THREE.CylinderGeometry(0.026, 0.026, 0.012, 16).rotateX(Math.PI / 2), cyl: new THREE.CylinderGeometry(0.018, 0.018, 0.014, 14).rotateX(Math.PI / 2), slot: new THREE.BoxGeometry(0.003, 0.016, 0.004) };
  const brass = std({ color: 0xb08a4a, roughness: 0.3, metalness: 0.9 }), darkM = std({ color: 0x1a1a1a, roughness: 0.6 });
  const DT = 0.045;
  function doorSides(D, H) {   // inside / outside sign of the leaf's local z (which face looks into the house)
    const c = Math.cos(D.yaw), s = Math.sin(D.yaw), nx = s, nz = c;   // local +z in the world
    const tx = H ? H.x - D.x : 0, tz = H ? H.z - D.z : 0; return (nx * tx + nz * tz) > 0 ? 1 : -1;
  }
  function doorPt(D, lx, y, lz) { const c = Math.cos(D.yaw), s = Math.sin(D.yaw); return { x: D.hx + lx * c + lz * s, y, z: D.hz - lx * s + lz * c }; }
  function boltShow(D) {   // the thumb-turn inside (upright: open; across: locked) and the key cylinder outside, on the leaf
    if (!D.pivot) return;
    if (!D._bolt) {
      const H = D.house || houseOfDoor(D), sIn = doorSides(D, H);
      const g = new THREE.Group(); g.position.set(D.w - 0.12, 1.14, 0); D.pivot.add(g);
      const rose = new THREE.Mesh(boltGeo.rose, brass); rose.position.z = sIn * (DT / 2 + 0.006); g.add(rose);
      const turn = new THREE.Mesh(boltGeo.turn, brass); turn.position.z = sIn * (DT / 2 + 0.018); g.add(turn);
      const cyl = new THREE.Mesh(boltGeo.cyl, brass); cyl.position.z = -sIn * (DT / 2 + 0.007); g.add(cyl);
      const slot = new THREE.Mesh(boltGeo.slot, darkM); slot.position.z = -sIn * (DT / 2 + 0.0145); g.add(slot);
      D._bolt = { g, turn, slot, a: 0 };
    }
    D._bolt.want = D.hlock ? Math.PI / 2 : 0;
  }
  const houseOfDoor = D => (A.world.houses || []).find(H => H.front === D) || (A.world.houses || []).find(H => H.rooms && toL(H, D.x, D.z).every((v, k) => Math.abs(v) < (k ? 5.3 : 6.3)));
  A.registerSpot({
    id: 'home.lock', map: 'maple', radius: 1.35,
    where: W => {
      const out = [];
      for (const H of homesOf(W)) for (const D of W.doors) {
        if (D.interior || D.glass || !(D === H.front || D.house === H && Math.abs(toL(H, D.x, D.z)[1]) > 4.6)) continue;
        if (out.some(o => o.rec.D === D)) continue;
        const sIn = doorSides(D, H); D._lockable = true;
        for (const side of [1, -1]) {   // 1: from inside (the thumb-turn) · -1: from outside (the key)
          const sd = sIn * side, p = doorPt(D, D.w - 0.12, 1.14, sd * (DT / 2 + 0.03)), st = doorPt(D, D.w - 0.35, 0, sd * 0.75);
          out.push({ x: p.x, z: p.z, y: 1.14, yaw: Math.atan2(p.x - st.x, p.z - st.z), floorY: D.pivot ? D.pivot.position.y : 0, rec: { D, H, inside: side > 0, front: D === H.front } });
        }
      }
      return out;
    },
    label: c => (c.rec.D.hlock ? 'Unlock ' : 'Lock ') + (c.rec.front ? 'the front door' : 'the back door'),
    sub: c => c.rec.inside ? (c.rec.D.hlock ? 'turn the deadbolt back' : 'the deadbolt — it holds them off much longer') : (c.rec.D.hlock ? 'your house key' : 'your house key — lock up behind you'),
    canUse: (G, P, c) => {
      const D = c.rec.D; if (D.broken || D.want > 0.5 || D.open > 0.05) return false;
      if (!c.rec.inside) return G.home === c.rec.H ? true : false;   // (somebody else's: you've no key — knock instead)
      return true;
    },
    use(c) {
      const D = c.rec.D, p = c.at, out = !c.rec.inside, lock = !D.hlock;
      c.face(p.x, p.z);
      if (out) c.sound('r/keys', p, { n: 7, gain: 0.4, ref: 1.5 });
      c.hands(1, out => { const q = boltWorld(D, c.rec.inside, out); return !!q; }, { inT: out ? 0.45 : 0.3, hold: 0.45, out: 0.3, curl: out ? 0.75 : 0.9 });
      c.later(() => {
        if (D.broken || D.want > 0.5) return;
        D.hlock = lock; boltShow(D);
        c.sound('r/metal_hit', V3(D.x, 1.1, D.z), { n: 5, gain: 0.28, rate: 2.0, ref: 1.4 }); c.SND.mech && c.SND.mech('switch', V3(p.x, p.y, p.z));
        if (!RS.said.lock && lock) { RS.said.lock = 1; c.think('Deadbolt\'s on. That buys me time if they come knocking.', 2.6); }
      }, out ? 0.65 : 0.45);
    },
  });
  const bw = new THREE.Vector3();
  function boltWorld(D, inside, out) {
    if (!D.pivot) return null; const H = D.house || houseOfDoor(D), sIn = doorSides(D, H) * (inside ? 1 : -1);
    D.pivot.updateMatrixWorld(true); bw.set(D.w - 0.12, 1.14, sIn * (DT / 2 + 0.035)).applyMatrix4(D.pivot.matrixWorld); out.copy ? out.copy(bw) : Object.assign(out, { x: bw.x, y: bw.y, z: bw.z }); return out;
  }
  // a locked door that opens (you, a friend, a neighbour) is unlocked; zombies.js reads D.hlock (they do 40% of the damage)
  function doorsStep(dt) {
    const Pp = A.P.s.pos;
    for (const D of A.world.doors) {
      if (D._lockable && !D._bolt && !D.broken && Math.abs(D.x - Pp.x) < 7 && Math.abs(D.z - Pp.z) < 7) boltShow(D);
      if (D.hlock && (D.broken || D.want > 0.5)) { D.hlock = false; boltShow(D); if (!D.broken && Math.hypot(D.x - A.P.s.pos.x, D.z - A.P.s.pos.z) < 3) A.sound('r/metal_hit', V3(D.x, 1.1, D.z), { n: 5, gain: 0.2, rate: 2.2, ref: 1.2 }); }
      const b = D._bolt; if (b && Math.abs(b.a - (b.want || 0)) > 1e-3) { b.a += clamp((b.want || 0) - b.a, -dt * 9, dt * 9); b.turn.rotation.z = b.a; b.slot.rotation.z = b.a; }
    }
  }

  // ================================================================ 2 · LIGHTS YOU CAN SEE · LIT WINDOWS DRAW THEM · CURTAINS HIDE YOU
  // the room light's fixture glows when its switch is on (common.js makes the light; this lights the glass)
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xfff1d2, toneMapped: false });
  let lightT = 0, ceilG = null;
  function lightsStep(dt) {
    if ((lightT -= dt) > 0) return; lightT = 0.25;
    const W = A.world; ceilG ||= new THREE.SphereGeometry(0.17, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1).rotateX(Math.PI);
    for (const I of A.find.spots('roomlight')) {
      const on = !!(I.state.on && I.state.L && I.state.L.intensity > 0) && !powerOut(), r = I.rec;
      if (on && !I.state._glow && r.lightAt) { const m = new THREE.Mesh(ceilG, glowMat); m.position.set(r.lightAt[0], (r.lightAt[1] || 2.5) + 0.18, r.lightAt[2]); m.scale.setScalar(1.04); A.scene.add(m); I.state._glow = m; }
      if (I.state._glow) I.state._glow.visible = on;
      if (on && powerOut() && I.state.L) I.state.L.intensity = 0;   // (the power went: the bulb's dead, the switch still on)
    }
    beacons();
  }
  // at night in the outbreak, a lit room with its curtains open shows from the street: the dead nearby drift to it
  let beaconT = 0;
  function beacons() {
    if ((beaconT -= 0.25) > 0) return; beaconT = 4;
    const W = A.world; if (!outbreak() || (W.daylight ?? 1) > 0.45) return;
    const curt = A.find.spots('more.curtain'), Zl = (ZA().Z && ZA().Z.list) || [];
    for (const kind of ['roomlight', 'lamp']) for (const I of A.find.spots(kind)) {
      if (!I.state.on || !I.state.L || !(I.state.L.intensity > 0)) continue;
      const lx = I.state.L.position.x, lz = I.state.L.position.z;
      const win = curt.filter(q => Math.hypot(q.rec.b.x - lx, q.rec.b.z - lz) < 5.2 && !q.rec.b._moDrawn)[0]; if (!win) continue;
      const b = win.rec.b, nx = Math.sin(b.yaw), nz = Math.cos(b.yaw), sd = (lx - b.x) * nx + (lz - b.z) * nz > 0 ? -1 : 1;
      const ox = b.x + nx * sd * 3, oz = b.z + nz * sd * 3;
      if (!Zl.some(u => u.active && !u.dead && Math.hypot(u.s.pos.x - ox, u.s.pos.z - oz) < 28)) continue;
      A.noise(V3(ox, 0, oz), 18);
      if (!RS.said.beacon && Math.hypot(A.P.s.pos.x - lx, A.P.s.pos.z - lz) < 9) { RS.said.beacon = 1; A.think('The light\'s on and the curtains are open... they can see it from the street.', 3.2); }
    }
  }
  // zombies.js canSee(): through a window with its curtains drawn there's nothing to see (an open or smashed one too)
  let curtT = -1, curtL = [];
  C.homeSee = (eye, tgt) => {
    const W = A.world; if (!W || W.mapId && W.mapId !== 'maple') return true;
    const now = performance.now(); if (now - curtT > 500) { curtT = now; curtL = A.find.spots('more.curtain').filter(I => I.rec.b && I.rec.b._moDrawn).map(I => I.rec.b); }
    for (const b of curtL) {
      const s = Math.sin(b.yaw), c = Math.cos(b.yaw);
      const z0 = (eye.x - b.x) * s + (eye.z - b.z) * c, z1 = (tgt.x - b.x) * s + (tgt.z - b.z) * c;
      if ((z0 > 0) === (z1 > 0)) continue;
      const k = z0 / (z0 - z1), x = eye.x + (tgt.x - eye.x) * k, z = eye.z + (tgt.z - eye.z) * k, y = eye.y + (tgt.y - eye.y) * k;
      if (Math.abs((x - b.x) * c - (z - b.z) * s) < b.hx + 0.15 && y > (b.y0 || 0) - 0.1 && y < (b.y1 || 2.8)) return false;
    }
    return true;
  };

  // ================================================================ 3 · THE GARAGE DOOR OPENER (a button by the door inside, a motor on the ceiling)
  const GO = { list: [] };
  function openerFor(g) {
    if (g._op) return g._op;
    const yaw = g.yaw, RL = g.RL; if (!RL) return null;
    const grp = new THREE.Group();
    const motor = new THREE.Mesh(RB(0.36, 0.17, 0.42, 0.03), std({ color: 0xd9d6cf, roughness: 0.55 })), [mx, mz] = RL(-0.25, 0); motor.position.set(mx, 2.42, mz); motor.rotation.y = yaw; motor.castShadow = true; grp.add(motor);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, 0.16), std({ color: 0xfff3d6, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.4, transparent: true, opacity: 0.85 })); lens.position.set(mx, 2.33, mz); lens.rotation.y = yaw; grp.add(lens);
    const [rx, rz] = RL(-1.55, 0); const rail = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.035, 0.05), std({ color: 0x8b8e93, metalness: 0.6, roughness: 0.4 })); rail.position.set(rx, 2.5, rz); rail.rotation.y = yaw; grp.add(rail);
    const [hx, hz] = RL(-0.25, 0); const hang = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.03), rail.material); hang.position.set(hx, 2.6, hz); grp.add(hang);
    const [bx, bz] = RL(-2.795, 1.55); const plate = new THREE.Mesh(RB(0.07, 0.1, 0.02, 0.006), std({ color: 0xf2efe8, roughness: 0.5 })); plate.position.set(bx, 1.3, bz); plate.rotation.y = yaw + Math.PI / 2; grp.add(plate);
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 14).rotateX(Math.PI / 2), std({ color: 0xc8302a, roughness: 0.4 })); const [ux, uz] = RL(-2.783, 1.55); btn.position.set(ux, 1.31, uz); btn.rotation.y = yaw + Math.PI / 2; grp.add(btn);
    A.scene.add(grp);
    const light = new THREE.PointLight(0xffd9a0, 0, 6, 1.6); light.position.set(mx, 2.28, mz); A.world.addLight(light);
    g._op = { grp, lens, light, btn, motorPos: V3(mx, 2.42, mz), btnPos: { x: ux, y: 1.31, z: uz }, lightT: 0 }; GO.list.push(g); return g._op;
  }
  function garageRun(rec, want, remote = false) {
    const g = rec.g, op = openerFor(g); if (!op) return;
    g.want = want; g.moving = true;
    if (g.snd) { g.snd.stop(0.2); g.snd = null; }
    g.snd = A.sound('act/mp_garage', { x: g.door.x, y: 1.3, z: g.door.z }, { gain: 0.45, rate: 0.82 });
    if (op.hum) op.hum.stop(0.1); op.hum = A.sound('act/j_gen', op.motorPos, { gain: 0.16, rate: 2.3, loop: true, ref: 2 });
    op.lightT = 30; op.light.intensity = 2.2; op.lens.material.emissiveIntensity = 1.4;
    if (!remote && outbreak()) A.noise(V3(g.door.x, 1, g.door.z), 12);
  }
  A.registerSpot({
    id: 'home.gbtn', map: 'maple', radius: 1.3, los: false, bias: -0.06,
    where: () => A.find.spots('maple.garage').map(I => { const g = I.rec.g; if (!g || !g.RL) return null; const [x, z] = g.RL(-2.76, 1.55); return { x, z, y: 1.31, yaw: g.yaw - Math.PI / 2, floorY: 0, rec: { g } }; }).filter(Boolean),
    label: c => (c.rec.g.want > 0.5 ? 'Close' : 'Open') + ' the garage door (button)',
    sub: c => powerOut() ? 'the opener — no power' : outbreak() ? 'the motor whines — they\'ll hear' : 'the opener on the ceiling does the work',
    canUse: (G, P, c) => { const g = c.rec.g; if (g.moving) return false; if (powerOut()) return 'Click. Nothing. The power\'s out — lift it by hand.'; return true; },
    use(c) {
      const g = c.rec.g, op = openerFor(g); if (!op) return;
      c.face(op.btnPos.x, op.btnPos.z);
      c.hands(1, { x: op.btnPos.x, y: op.btnPos.y, z: op.btnPos.z }, { inT: 0.3, hold: 0.15, out: 0.3, curl: 0.95 });
      c.later(() => { op.btn.scale.z = 0.5; c.SND.mech && c.SND.mech('switch', V3(op.btnPos.x, op.btnPos.y, op.btnPos.z)); }, 0.3);
      c.later(() => { op.btn.scale.z = 1; garageRun(c.rec, g.want > 0.5 ? 0 : 1); }, 0.42);
    },
    reset(I) { const g = I.rec.g, op = g && g._op; if (op) { if (op.hum) { op.hum.stop(0.1); op.hum = null; } op.light.intensity = 0; op.lens.material.emissiveIntensity = 0; op.lightT = 0; } },
  });
  function garageStep(dt) {
    for (const g of GO.list) { const op = g._op; if (!op) continue;
      if (op.hum && !g.moving) { op.hum.stop(0.25); op.hum = null; A.SND && A.SND.mech && A.SND.mech('switch', op.motorPos); }
      if (op.lightT > 0 && (op.lightT -= dt) <= 0) { op.light.intensity = 0; op.lens.material.emissiveIntensity = 0; } }
  }

  // ================================================================ 4 · MAKE THE BED
  const BEDS = {};   // key → { rec, m (the rumpled duvet), pil (a pillow knocked askew) }
  const bedKey = r => Math.round(r.x * 10) + ',' + Math.round(r.z * 10);
  let duvetG = null;
  function duvetGeo() {
    if (duvetG) return duvetG;
    const g = new THREE.PlaneGeometry(2.02, 2.1, 22, 22).rotateX(-Math.PI / 2), p = g.attributes.position;
    const lumps = [[0.3, -0.2, 0.15, 0.32], [-0.4, 0.35, 0.12, 0.28], [-0.1, -0.62, 0.1, 0.22], [0.55, 0.55, 0.09, 0.26], [-0.62, -0.3, 0.08, 0.2], [0.05, 0.25, 0.07, 0.16]];
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); let y = 0.02 + Math.sin(x * 7 + z * 3) * 0.018 + Math.sin(z * 11 - x * 4) * 0.014 + Math.max(0, Math.sin(x * 4.2 - z * 5.5)) * 0.03;   /* (folds and creases) */
      for (const [lx, lz, h, r] of lumps) y += h * Math.exp(-((x - lx) ** 2 + (z - lz) ** 2) / (r * r));
      const ex = Math.max(0, Math.abs(x) - 0.95); y -= ex * 3.2; if (z < -1.0) y -= (-1.0 - z) * 2.5; p.setY(i, y); }
    g.computeVertexNormals(); duvetG = g; return g;
  }
  let duvetM = null;
  function unmake(rec, messy) {
    const k = bedKey(rec), cur = BEDS[k];
    if (!messy) { if (cur) { cur.m.removeFromParent(); cur.pil.removeFromParent(); delete BEDS[k]; } return; }
    if (cur) return;
    const K = A.world.kit, MAT = K && K.MAT || {};
    duvetM ||= (() => { const m = MAT.pillowM ? MAT.pillowM.clone() : std({ roughness: 1 }); m.color = new THREE.Color(0xbcd0ea); m.side = THREE.DoubleSide; return m; })();   // a crumpled blue-grey duvet
    const H = rec.house, m = new THREE.Mesh(duvetGeo(), duvetM); m.castShadow = true; m.receiveShadow = true;
    const fx = Math.sin(rec.yaw), fz = Math.cos(rec.yaw);
    m.position.set(rec.x - fx * 0.45, (rec.floorY || 0) + rec.y + 0.012, rec.z - fz * 0.45); m.rotation.y = rec.yaw + 0.07; A.scene.add(m);
    const pil = new THREE.Mesh(RB(0.62, 0.14, 0.42, 0.06, 3), MAT.pillowM || duvetM); pil.castShadow = true;
    const [px, pz] = H ? HL(H, 4.0, 3.75) : [rec.x + fx * 0.4, rec.z + fz * 0.4];
    pil.position.set(px, (rec.floorY || 0) + rec.y + 0.1, pz); pil.rotation.set(0.25, rec.yaw + 0.9, 0.1, 'YXZ'); A.scene.add(pil);
    BEDS[k] = { rec, m, pil };
  }
  A.registerSpot({
    id: 'home.bed', map: 'maple', radius: 1.5,
    where: W => (W.furn || []).filter(f => f.kind === 'bed' && f.house).map(r => {
      const H = r.house, [x, z] = HL(H, 3.02, 2.85), [cx, cz] = HL(H, 4.3, 2.85);
      return { x, z, y: 0.75, yaw: Math.atan2(cx - x, cz - z), floorY: r.floorY || 0, rec: { bed: r, H, mid: { x: cx, z: cz } } };
    }),
    label: 'Make the bed', sub: c => c.G.phase === 'outbreak' ? 'why not — it feels normal' : 'Mom will check',
    canUse: (G, P, c) => !!BEDS[bedKey(c.rec.bed)],
    use(c) {
      const B2 = BEDS[bedKey(c.rec.bed)]; if (!B2) return;
      const r = c.rec.bed, fy = r.floorY || 0, top = fy + r.y + 0.06, fx = Math.sin(r.yaw), fz = Math.cos(r.yaw);
      const h = c.pose('lean', { bend: 0.5, leaveLabel: 'Stop' });
      const m = B2.m, pil = B2.pil, p0 = m.position.clone(), pp0 = pil.position.clone(), pr0 = pil.rotation.clone();
      const rx = Math.cos(r.yaw), rz = -Math.sin(r.yaw);   // across the bed
      let t = 0; const T = 3.2;
      const handAt = sd => out => { const k = ease(clamp(t / T, 0, 1)), along = -0.9 + k * 1.3 + Math.sin(t * 7 + sd) * 0.05; const across = sd * 0.25 + Math.sin(t * 5) * 0.12;
        out.x = c.rec.mid.x + fx * along + rx * across; out.z = c.rec.mid.z + fz * along + rz * across; out.y = top + 0.06; return true; };
      c.hands(1, handAt(1), { inT: 0.35, hold: T, out: 0.4, curl: 0.5 }); c.hands(-1, handAt(-1), { inT: 0.4, hold: T, out: 0.4, curl: 0.5 });
      c.sound('r/rummage', c.pos(0), { n: 29, gain: 0.32, rate: 1.1 }); c.later(() => c.sound('r/rummage', c.pos(0), { n: 29, gain: 0.3, rate: 0.95 }), 1.3); c.later(() => c.sound('r/bodyfall', c.pos(0), { n: 3, gain: 0.12, rate: 1.5 }), 2.5);
      c.tick(dt => {
        t += dt; if (!h.on && t < T) { return false; }
        const k = ease(clamp((t - 0.3) / (T - 0.5), 0, 1));
        m.scale.set(1, 1 - k * 0.85, 1 - k * 0.8); m.position.set(p0.x + fx * k * 0.75, p0.y + k * 0.03, p0.z + fz * k * 0.75);
        const kp = ease(clamp((t - 1.8) / 1.0, 0, 1)), [hx, hz] = c.rec.H ? HL(c.rec.H, 3.83, 4.58) : [pp0.x, pp0.z];
        pil.position.set(pp0.x + (hx - pp0.x) * kp, pp0.y + Math.sin(kp * Math.PI) * 0.25, pp0.z + (hz - pp0.z) * kp); pil.rotation.set(pr0.x * (1 - kp), pr0.y + (r.yaw - pr0.y) * kp, pr0.z * (1 - kp), 'YXZ');
        if (t >= T) { unmake(r, false); m.scale.set(1, 1, 1); c.later(() => h.on && c.leave('code'), 0.2); c.buff('tidy', 90, { label: 'Feels normal', icon: '🛏', stamina: 1.5 }); c.think(pick(['Bed made. Mom would be proud.', 'Hospital corners. Sort of.', 'There. One thing in this world is back in order.']), 2.6); shareLater(c.spot, true); return false; }
        return true;
      });
    },
  });
  // a bed you lie on is a bed you have to make (common.js's 'bed' spot: wrapped, not edited)
  function wrapBeds() {
    for (const I of A.find.spots('bed')) { const def = I.def; if (def._homeBed) continue; def._homeBed = true; const orig = def.use;
      def.use = function (c) { const r = orig.call(this, c); try { const rec = c.rec; if (rec && rec.kind === 'bed' && rec.house) c.later(() => { if (!BEDS[bedKey(rec)]) { unmake(rec, true); const J = A.find.spots('home.bed').find(q => q.rec.bed === rec); if (J) shareLater(J, false); } }, 1.4); } catch { } return r; }; }
  }

  // ================================================================ 5 · THE ARMCHAIR · A BOOK
  const BOOKS = [
    ['Maple Hollow: A Town History', 'The town grew up around Hollis\'s sawmill in 1888. The mill burned twice; both times the whole town rebuilt it in a summer. "Maple Hollow doesn\'t quit," the old sign said.', 'The town rebuilt everything once. Somebody will rebuild it again.'],
    ['Dale\'s Fishing Almanac (borrowed, never returned)', 'Fish bite best at dawn and dusk, when the light is low and the water is calm. Patience is the whole trick.', 'Dawn and dusk: the light is low. So is what they can see.'],
    ['The Neighbourhood Watch Handbook', 'Know your neighbours. Know the way out of your street. Lock your doors at night — most break-ins happen through a door somebody forgot.', 'Lock the front door. A locked door holds far longer.'],
    ['A Field Guide to First Aid', 'Clean the wound, press on it, wrap it tight. Bleeding that won\'t stop is the emergency: everything else can wait a minute.', 'Bleeding first. A bandage stops it.'],
    ['Grandpa\'s War Diary (1944)', '"We sat in the farmhouse with the lamps out and the shutters closed, and listened. They walked right past us. Nobody breathed."', 'Lights off and curtains closed: they pass right by.'],
  ];
  const bookGeo = new THREE.BoxGeometry(0.15, 0.022, 0.21), pageMat = std({ color: 0xeee6d2, roughness: 0.95 });
  const coverMats = [0x7a2a24, 0x24476e, 0x2f5a33, 0x6b5422, 0x4b2e5a].map(c => std({ color: c, roughness: 0.75 }));
  A.registerSpot({
    id: 'home.chair', map: 'maple', radius: 1.4,
    where: () => B.chairs.map((ch, i) => ({ x: ch.x + Math.sin(ch.yaw) * 0.18, z: ch.z + Math.cos(ch.yaw) * 0.18, y: 0.5, yaw: ch.yaw, floorY: 0, rec: { ch, i } })),
    label: 'Sit in the armchair', sub: c => 'then read a book' + (c.G.phase === 'outbreak' ? ' — rest your legs' : ''),
    use(c) {
      const ch = c.rec.ch, st = c.state;
      const h = c.pose('sit', {
        at: { x: ch.x, z: ch.z, y: 0.5, yaw: ch.yaw, floorY: 0 }, slump: 0.16, spread: 0.1, hands: st.reading ? 'free' : undefined,
        prompt: hh => hh.phase !== 'on' ? null : st.reading ? null : ({ label: 'Read a book', sub: c.touch ? 'move the stick to get up' : 'walk to get up', go: () => readChair(c, hh) }),
        update(dt, hh) { if (hh.phase === 'on') c.G.stam = Math.min(100, (c.G.stam || 0) + dt * 8); },
        onLeave() { st.reading = false; },
      });
      c.later(() => c.sound('r/bodyfall_3', c.at, { gain: 0.2, rate: 1.3, ref: 1.5 }), 0.5);
      void h;
    },
  });
  function readChair(c, hh) {
    const S = c.S, st = c.state; if (st.reading || !hh.on) return; st.reading = true;
    hh.opt.hands = 'free';
    st.page = ((st.page ?? Math.floor(Math.random() * BOOKS.length)) + 1) % BOOKS.length;
    const held = new THREE.Group(); const cover = new THREE.Mesh(bookGeo, coverMats[st.page % coverMats.length]); const pages = new THREE.Mesh(bookGeo, pageMat); pages.scale.set(0.95, 0.6, 0.94); pages.position.y = 0.012; held.add(cover, pages); held.scale.set(1.3, 1, 1);
    c.scene.add(held);
    const fwd = V3(), tmp = V3();
    const at = out => { const Bn = S.B.Spine2 || S.B.Spine1; Bn.getWorldPosition(out); fwd.set(Math.sin(S.yaw), 0, Math.cos(S.yaw)); out.addScaledVector(fwd, 0.34); out.y -= 0.2; return true; };
    c.tick(() => { if (!st.reading || !hh.on) { held.removeFromParent(); return false; } at(tmp); held.position.copy(tmp); held.rotation.set(-0.85, S.yaw, 0, 'YXZ'); return true; });
    const side = sd => out => { at(out); out.x += Math.cos(S.yaw) * 0.1 * sd; out.z -= Math.sin(S.yaw) * 0.1 * sd; return true; };
    c.hands(1, side(-1), { inT: 0.4, hold: Infinity, curl: 0.6 }); c.hands(-1, side(1), { inT: 0.4, hold: Infinity, curl: 0.6 });
    c.sound('act/page', c.at, { n: 3, gain: 0.6, ref: 1.5 });
    const done = () => { st.reading = false; held.removeFromParent(); c.hands(1, null); c.hands(-1, null); hh.opt.hands = undefined; };
    c.later(() => c.minigame(host => {
      const [t0, x0, tip0] = BOOKS[st.page]; host.title(t0);
      const p = document.createElement('div'); p.style.cssText = 'max-width:440px;font:16px/1.5 Georgia,serif;color:#f4ead2;background:rgba(255,248,230,.06);border:1px solid rgba(255,230,170,.18);border-radius:6px;padding:12px 14px;overflow-wrap:anywhere'; p.textContent = x0; host.el.appendChild(p);
      const tp = document.createElement('div'); tp.style.cssText = 'max-width:440px;font:14px/1.4 Oswald,system-ui,sans-serif;color:#bfe8b0;overflow-wrap:anywhere'; tp.textContent = '✎ ' + tip0; host.el.appendChild(tp);
      const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;justify-content:center';
      row.appendChild(host.button('Next chapter', () => { c.sound('act/page', c.at, { n: 3, gain: 0.6, ref: 1.5 }); st.page = (st.page + 1) % BOOKS.length; const [t2, x2, tp2] = BOOKS[st.page]; host.title(t2); p.textContent = x2; tp.textContent = '✎ ' + tp2; }));
      row.appendChild(host.button('Close the book', () => host.close(true))); host.el.appendChild(row);
      host.foot(c.touch ? '' : 'Esc or E to stop reading');
      host.onKey((code, down) => { if (down && (code === 'KeyE' || code === 'Enter')) host.close(true); });
    }, { title: BOOKS[st.page][0] }).then(r => { done(); c.sound('act/page', c.at, { n: 3, gain: 0.4, ref: 1.5, rate: 0.9 }); if (r) c.buff('calm', 120, { label: 'Calm', icon: '📖', stamina: 2, heal: 0.04 }); }), 0.5);
  }

  // ================================================================ 6 · VIDEO GAMES (the console under the TV; kneel in front of it with the pad)
  const padMatHeld = std({ color: 0x2a2b30, roughness: 0.55 });
  function padShow(g, on) { if (!B.padIM) return; B.padIM.setMatrixAt(g.i, on ? g.padM : ZERO); B.padIM.instanceMatrix.needsUpdate = true; }
  A.registerSpot({
    id: 'home.games', map: 'maple', radius: 1.35,
    where: () => B.games.map(g => ({ x: g.x, z: g.z, y: 0.6, yaw: Math.atan2(g.tvN[0], g.tvN[1]) + Math.PI, floorY: 0, rec: { g } })),
    label: 'Play video games', sub: c => (c.state.hi ? `DEAD ZONE · high score ${c.state.hi}` : 'DEAD ZONE on the console') + (c.G.phase === 'outbreak' ? ' — keep the volume down' : ''),
    canUse: (G, P, c) => powerOut() ? 'The screen stays black. No power.' : true,
    use(c) {
      const g = c.rec.g, S = c.S, st = c.state;
      c.face(g.x, g.z);
      c.hands(1, { x: g.x, y: 0.6, z: g.z }, { inT: 0.35, hold: 0.12, out: 0.25, curl: 0.95 });
      let pad = null, alive = true, screen = null, tex = null, tvLight = null;
      c.later(() => { padShow(g, false); pad = new THREE.Mesh(B.padIM.geometry, padMatHeld); c.scene.add(pad); c.SND.mech && c.SND.mech('switch', V3(g.tv.x, 0.6, g.tv.z)); }, 0.35);
      const hold = out => { const Bn = S.B.Spine2 || S.B.Spine1; Bn.getWorldPosition(out); out.x += Math.sin(S.yaw) * 0.32; out.z += Math.cos(S.yaw) * 0.32; out.y -= 0.28; return true; };
      const tmp = V3();
      c.tick(() => { if (!alive) return false; if (pad) { hold(tmp); pad.position.copy(tmp); pad.rotation.set(-0.5, S.yaw + Math.PI, 0, 'YXZ'); } return true; });
      c.later(() => {
        const [kx, kz] = g.kneel;
        const h = c.pose('crouch', { at: { x: kx, z: kz, y: 0.4, yaw: g.kneelYaw, floorY: 0 }, pivot: { x: kx, z: kz }, stand: { x: kx, z: kz }, leaveLabel: 'Put the pad down', onLeave() { finish(); } });
        const grip = sd => out => { hold(out); out.x += Math.cos(S.yaw) * 0.07 * sd; out.z -= Math.sin(S.yaw) * 0.07 * sd; out.y += 0.02; return true; };
        c.hands(1, grip(-1), { inT: 0.4, hold: Infinity, curl: 0.85 }); c.hands(-1, grip(1), { inT: 0.4, hold: Infinity, curl: 0.85 });
        c.noise(c.at, outbreak() ? 5 : 2);
        c.later(() => {
          if (!h.on) return;
          c.minigame(host => {
            const real = host.canvas.bind(host);
            host.canvas = (w, hh) => { const cv = real(w, hh); try { tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
              screen = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.645), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 }));
              screen.position.set(g.tv.x + g.tvN[0] * 0.004, g.tv.y, g.tv.z + g.tvN[1] * 0.004); screen.rotation.y = Math.atan2(g.tvN[0], g.tvN[1]); c.scene.add(screen);
              tvLight = new THREE.PointLight(0x7fb0ff, 1.2, 5, 1.8); tvLight.position.set(g.tv.x + g.tvN[0] * 0.6, g.tv.y, g.tv.z + g.tvN[1] * 0.6); c.world.addLight(tvLight); } catch { } return cv; };
            host.onTick(() => { if (tex) tex.needsUpdate = true; if (tvLight) tvLight.intensity = 0.9 + Math.random() * 0.5; });
            return arcadeGame(host, { hi: st.hi || 0, credit: () => true });
          }, { title: 'DEAD ZONE (console)' }).then(res => {
            if (res && res.score != null) { const nb = res.score > (st.hi || 0); st.hi = Math.max(st.hi || 0, res.hi || 0, res.score || 0); if (res.score > 0) c.toast(`DEAD ZONE: ${res.score}${nb ? ' — new high score!' : ''}`, nb ? 'good' : 'grey'); c.buff('goodmood', 90, { label: 'Good mood', icon: '🎮', heal: 0.1, stamina: 1.5 }); }
            if (h.on) c.leave('code'); else finish();
          });
        }, 0.6);
      }, 0.55);
      function finish() {
        if (!alive) return; alive = false;
        if (screen) { screen.removeFromParent(); screen.geometry.dispose(); screen.material.dispose(); } if (tex) tex.dispose(); if (tvLight) tvLight.intensity = 0;
        if (pad) pad.removeFromParent(); padShow(g, true); c.SND.mech && c.SND.mech('switch', V3(g.tv.x, 0.6, g.tv.z));
      }
    },
  });

  // ================================================================ 7 · CHARGE YOUR PHONE (the phone's battery is real now: it runs down, it charges)
  const phoneM = std({ color: 0x15161a, roughness: 0.3, metalness: 0.3 }), phoneScr = new THREE.MeshBasicMaterial({ color: 0x163a26, toneMapped: false });
  let chgMesh = null;
  A.registerSpot({
    id: 'home.charge', map: 'maple', radius: 1.3,
    where: () => B.chargers.map(ch => ({ x: ch.x, z: ch.z, y: 1.22, yaw: ch.yaw + Math.PI, floorY: 0, rec: { ch } })),
    label: c => RS.chg === c.rec.ch ? 'Unplug your phone' : 'Charge your phone',
    sub: c => { const b = Math.round(batNow()); return RS.chg === c.rec.ch ? `${b}% — ${powerOut() ? 'not charging: no power' : b >= 100 ? 'full' : 'charging'}` : `${b}% · the charger on the dresser`; },
    canUse: (G, P, c) => { if (G.role === 'inmate') return false; if (RS.chg && RS.chg !== c.rec.ch) return 'Your phone\'s charging somewhere else.'; return true; },
    use(c) {
      const ch = c.rec.ch, on = RS.chg !== ch; c.face(ch.x, ch.z);
      c.hands(1, { x: ch.x, y: ch.y + 0.02, z: ch.z }, { inT: 0.35, hold: 0.35, out: 0.3, curl: 0.7 });
      c.later(() => {
        if (on) {
          RS.chg = ch; chgMesh ||= (() => { const g = new THREE.Group(); const b = new THREE.Mesh(RB(0.075, 0.009, 0.155, 0.008), phoneM); const s = new THREE.Mesh(new THREE.PlaneGeometry(0.066, 0.14).rotateX(-Math.PI / 2), phoneScr); s.position.y = 0.0048; g.add(b, s); return g; })();
          chgMesh.position.set(ch.x, ch.y, ch.z); chgMesh.rotation.y = ch.yaw + 0.15; c.scene.add(chgMesh);
          c.sound('act/sd_beep', ch, { gain: 0.25, rate: 1.4, ref: 1 }); c.think(powerOut() ? 'No power. It just sits there.' : `${Math.round(batNow())}%. Charging.`, 2);
        } else { RS.chg = null; if (chgMesh) chgMesh.removeFromParent(); c.sound('r/keys', ch, { n: 7, gain: 0.15, rate: 1.8 }); c.toast(`Phone: ${Math.round(batNow())}%`, 'grey', 'phone'); }
      }, 0.35);
    },
    reset() { RS.chg = null; if (chgMesh) chgMesh.removeFromParent(); },
  });
  function batNow() { if (RS.bat == null) { const G = A.G; const hrs = G ? Math.max(0, (G.day - 1) * 24 + G.hour - (G.startHour || 0)) : 0; RS.bat = clamp(100 - hrs * 5.5, 3, 100); } return RS.bat; }
  let lastH = null;
  function phoneStep(dt) {
    const G = A.G; if (!G) return; batNow();
    const h = (G.day - 1) * 24 + G.hour; if (lastH == null || Math.abs(h - lastH) > 30) lastH = h;
    const dh = Math.max(0, h - lastH); lastH = h;
    if (RS.chg && !powerOut()) { RS.bat = Math.min(100, RS.bat + dt * 0.55); if (chgMesh) phoneScr.color.setHex(Math.floor(G.t * 1.2) % 2 ? 0x1f5a36 : 0x163a26); }
    else RS.bat = Math.max(1, RS.bat - dh * 5.5);
    G.phoneBat = RS.bat; G.phoneChg = !!(RS.chg && !powerOut());   // (main.js renderPhone shows these)
  }

  // ================================================================ 8 · THE THERMOSTAT (heat or AC; the furnace rumbles in the walls)
  function drawThermo(T) {
    const t = B.thermoTex; if (!t) return; const cv = t.userData.cv, g = cv.getContext('2d');
    g.fillStyle = '#0d1a14'; g.fillRect(0, 0, cv.width, cv.height);
    const off = powerOut(); g.fillStyle = off ? '#0d1a14' : '#7dffb0'; g.font = 'bold 34px Oswald, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (!off) { g.fillText(T.set + '°', cv.width / 2, cv.height / 2 - 4); g.font = '12px Oswald, system-ui, sans-serif'; g.fillText(T.set >= 70 ? 'HEAT' : T.set <= 65 ? 'COOL' : 'AUTO', cv.width / 2, cv.height - 9); }
    t.needsUpdate = true; B.thermoShown = T.H; B.thermoVal = T.set + (off ? 'x' : '');
  }
  A.registerSpot({
    id: 'home.thermo', map: 'maple', radius: 1.35,
    where: () => B.thermo.map(T => ({ x: T.x, z: T.z, y: 1.5, yaw: T.yaw + Math.PI, floorY: 0, rec: { T } })),
    label: c => `Thermostat — ${c.rec.T.set}°F`, sub: c => powerOut() ? 'the display\'s dead' : c.rec.T.set >= 70 ? 'the heat\'s on' : c.rec.T.set <= 65 ? 'the AC\'s on' : 'set it warmer or cooler',
    canUse: () => powerOut() ? 'Dead. No power, no heat.' : true,
    use(c) {
      const T = c.rec.T; c.face(T.x, T.z);
      const btn = dy => ({ x: T.x - Math.sin(T.yaw) * 0.0, y: T.y + dy, z: T.z });
      c.hands(1, btn(-0.03), { inT: 0.3, hold: 0.4, out: 0.3, curl: 0.95 });
      c.later(() => c.minigame(host => {
        const d = document.createElement('div'); d.style.cssText = 'font:700 56px Oswald,system-ui,sans-serif;color:#7dffb0;background:#0d1a14;border-radius:10px;padding:6px 26px;min-width:150px;text-align:center';
        const m = document.createElement('div'); m.style.cssText = 'font:15px Oswald,system-ui,sans-serif;opacity:.8;text-align:center';
        const show = () => { d.textContent = T.set + '°F'; m.textContent = T.set >= 70 ? 'HEAT — the furnace kicks on' : T.set <= 65 ? 'COOL — the AC unit outside hums' : 'AUTO — nothing running'; drawThermo(T); };
        const step = k => { T.set = clamp(T.set + k, 60, 80); c.SND.mech && c.SND.mech('switch', V3(T.x, T.y, T.z)); c.hands(1, btn(k > 0 ? 0.03 : -0.03), { inT: 0.12, hold: 0.08, out: 0.15, curl: 0.95 }); show(); };
        host.title('Thermostat'); host.el.appendChild(d); host.el.appendChild(m);
        const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:12px;flex-wrap:wrap;justify-content:center';
        row.appendChild(host.button('− Cooler', () => step(-1))); row.appendChild(host.button('+ Warmer', () => step(1))); row.appendChild(host.button('Done', () => host.close(true))); host.el.appendChild(row);
        host.foot(c.touch ? '' : '← → or − + to set it · E or Esc when you\'re done');
        host.onKey((code, down) => { if (!down) return; if (code === 'ArrowLeft' || code === 'Minus' || code === 'KeyA' || code === 'ArrowDown') step(-1); else if (code === 'ArrowRight' || code === 'Equal' || code === 'KeyD' || code === 'ArrowUp') step(1); else if (code === 'KeyE' || code === 'Enter') host.close(true); });
        show();
      }, { title: 'Thermostat' }).then(() => { if (outbreak() && (T.set >= 70 || T.set <= 65)) c.think(T.set >= 70 ? 'The furnace thumps on somewhere in the walls.' : 'Outside, the AC unit rattles to life. Loud.', 2.6); }), 0.35);
    },
  });
  let thermoT = 0;
  function thermoStep(dt) {
    if ((thermoT -= dt) > 0) return; thermoT = 0.5;
    const G = A.G, P = A.P; if (!G || !P) return;
    const W = A.world, here = G.inside || (W.houseAt && W.houseAt(P.s.pos.x, P.s.pos.z, (P.s.gy || 0) + 0.5));
    const T = here && B.thermo.find(t => t.H === here);
    if (T && (B.thermoShown !== T.H || B.thermoVal !== T.set + (powerOut() ? 'x' : ''))) drawThermo(T);
    const run = T && !powerOut() && (T.set >= 70 || T.set <= 65);
    if (run && !RS.furnace) RS.furnace = A.sound('act/j_gen', T.set >= 70 ? V3(T.x, 0.3, T.z) : P3(T.H, 6.6, 0.6, -3.2), { gain: T.set >= 70 ? 0.06 : 0.12, rate: T.set >= 70 ? 0.55 : 1.3, loop: true, ref: 2 });
    if (!run && RS.furnace) { RS.furnace.stop(0.8); RS.furnace = null; }
    if (run) { if (T.set >= 70 && ((W.daylight ?? 1) < 0.5 || (W.rain || 0) > 0.3)) A.buff('cozy', 3, { label: 'Warm inside', icon: '♨', stamina: 1.2, heal: 0.03 });
      if (T.set <= 65 && outbreak()) { RS.acT = (RS.acT || 0) - 0.5; if (RS.acT <= 0) { RS.acT = 6; const q = P3(T.H, 6.6, 0.5, -3.2); A.noise(V3(q.x, 0.5, q.z), 9); } } }
  }

  // ================================================================ 9 · THE CEILING FAN (pull the chain: low, high, off)
  const fanMats = {};
  function fanMake(F) {
    if (F.g) return F.g;
    const K = A.world.kit, MAT = (K && K.MAT) || {};
    fanMats.nickel ||= std({ color: 0xb9b7b2, metalness: 0.8, roughness: 0.3 }); fanMats.blade ||= MAT.walnut || std({ color: 0x5a3a22, roughness: 0.5 });
    const g = new THREE.Group(); g.position.set(F.x, F.y, F.z);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 8), fanMats.nickel); rod.position.y = -0.08; g.add(rod);
    const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.05, 16), fanMats.nickel); canopy.position.y = -0.025; g.add(canopy);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.2, 0.13, 24), fanMats.nickel); body.position.y = -0.135; g.add(body);
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), std({ color: 0xf4efe4, emissive: 0xffe9c2, emissiveIntensity: 0, roughness: 0.3, transparent: true, opacity: 0.9 })); bowl.position.y = -0.2; g.add(bowl); F.bowl = bowl;
    const blades = new THREE.Group(); blades.position.y = -0.17; g.add(blades);
    const bg = mergeGeometries([0, 1, 2, 3, 4].flatMap(k => { const a = k / 5 * Math.PI * 2; const bl = RB(0.6, 0.012, 0.14, 0.006); bl.rotateX(0.18); bl.translate(0.47, 0, 0); bl.rotateY(a);
      const ir = new THREE.BoxGeometry(0.16, 0.012, 0.03); ir.translate(0.2, 0.0, 0); ir.rotateY(a); return [strip(bl), strip(ir)]; }));
    const bm = new THREE.Mesh(bg, fanMats.blade); bm.castShadow = !mobile(); blades.add(bm);
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.42, 4), fanMats.nickel); chain.position.set(0.08, -0.46, 0); g.add(chain);
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), fanMats.nickel); bead.position.set(0.08, -0.68, 0); g.add(bead);
    A.scene.add(g); F.g = g; F.blades = blades; F.chain = chain; F.bead = bead; F.sp = F.sp || 0; F.w = F.w || 0; F.rot = 0; return g;
  }
  function fanSet(F, sp, remote = false) {
    fanMake(F); F.sp = sp;
    if (F.hum) { F.hum.stop(0.4); F.hum = null; }
    if (sp > 0 && !powerOut()) F.hum = A.sound('act/j_gen', V3(F.x, 2.5, F.z), { gain: 0.035 + sp * 0.015, rate: 2.6 + sp * 0.3, loop: true, ref: 1.6 });
  }
  A.registerSpot({
    id: 'home.fan', map: 'maple', radius: 1.6, los: false,
    where: () => B.fans.map(F => ({ x: F.x + 0.08, z: F.z, y: 2.12, yaw: 0, floorY: 0, rec: { F } })),
    label: c => ['Switch on the ceiling fan', 'Ceiling fan: faster', 'Switch off the ceiling fan'][c.rec.F.sp | 0], sub: c => powerOut() ? 'no power' : 'pull the chain',
    canUse: (G, P, c) => { fanMake(c.rec.F); if (G.home && G.home !== c.rec.F.H && G.inside !== c.rec.F.H) return false; return powerOut() && !(c.rec.F.sp > 0) ? 'It won\'t turn. The power\'s out.' : true; },
    use(c) {
      const F = c.rec.F; fanMake(F);
      const bead = out => { F.bead.getWorldPosition(out); return true; };
      c.face(F.x + 0.08, F.z);
      c.hands(1, bead, { inT: 0.35, hold: 0.3, out: 0.35, curl: 1 });
      c.later(() => { F.tug = 0.35; c.sound('act/mp_chain', V3(F.x, 2.2, F.z), { n: 4, gain: 0.25, rate: 1.6, ref: 1.2 }); c.SND.mech && c.SND.mech('switch', V3(F.x, 2.4, F.z)); fanSet(F, ((F.sp | 0) + 1) % 3); }, 0.4);
    },
  });
  let fanVisT = 0;
  function fansStep(dt) {
    const P = A.P; if (!P) return;
    const near = (fanVisT -= dt) <= 0; if (near) fanVisT = 0.5;
    for (const F of B.fans) {
      const d = Math.hypot(F.x - P.s.pos.x, F.z - P.s.pos.z);
      if (near) { const R = mobile() ? 12 : 22; if (!F.g && d < R - 4) fanMake(F); if (F.g) F.g.visible = d < R; }   /* [integ] phones: only the fans in the house you're at (8 draws each) */
      if (!F.g) continue;
      const want = powerOut() ? 0 : [0, 5, 10][F.sp | 0]; F.w += (want - F.w) * Math.min(1, dt * 0.6); if (F.w < 0.02 && want === 0) F.w = 0;
      if (F.g.visible && F.w) { F.blades.rotation.y += F.w * dt; }
      if (near && F.g.visible) { F.light ||= A.find.spots('roomlight').find(I => I.rec.lightAt && Math.hypot(I.rec.lightAt[0] - F.x, I.rec.lightAt[2] - F.z) < 0.4) || null; const on = !!(F.light && F.light.state.on && F.light.state.L && F.light.state.L.intensity > 0); F.bowl.material.emissiveIntensity = on ? 1.6 : 0; }
      if (F.tug > 0) { F.tug = Math.max(0, F.tug - dt); const k = Math.sin(F.tug / 0.35 * Math.PI) * 0.06; F.chain.scale.y = 1 + k * 1.5; F.chain.position.y = -0.46 - k * 0.32; F.bead.position.y = -0.68 - k * 0.63; }
      if (F.hum && (powerOut() || d > 30)) { F.hum.stop(0.3); F.hum = null; } else if (!F.hum && F.sp > 0 && !powerOut() && d < 25) fanSet(F, F.sp, true);
    }
  }

  // ================================================================ 10 · THE TRASH CAN OUT TO THE CURB (yours: a blue recycling bin by the side of the house)
  const BIN = { H: null };
  function binBuild() {
    const G = A.G, W = A.world, H = G && G.home; if (!H || !W || !H.front || BIN.H === H) return;
    if (BIN.obj) { BIN.obj.removeFromParent(); if (BIN.box) { BIN.box.off = true; } }
    BIN.H = H;
    const [hx, hz] = HL(H, -6.75, 3.6); let home = { x: hx, z: hz };
    if (!(W.walkable && W.walkable(hx, hz))) { const f = A.findFree(hx, hz, 0.7, 3); if (f) home = { x: f.x, z: f.z }; }
    // the curb: by the mailbox if there is one, else down the front walk
    const mb = W.boxes.find(b => Math.abs(b.hx - 0.13) < 1e-3 && Math.abs(b.hz - 0.25) < 1e-3 && Math.abs(b.y1 - 1.25) < 1e-3 && Math.abs(toL(H, b.x, b.z)[0]) < 11 && toL(H, b.x, b.z)[1] > 6);
    let curb; if (mb) { const [, mz] = toL(H, mb.x, mb.z), [mlx] = toL(H, mb.x, mb.z); const [cx, cz] = HL(H, mlx + (mlx > -3 ? -1.1 : 1.1), mz); curb = { x: cx, z: cz }; } else { const [cx, cz] = HL(H, -4.6, 10.6); curb = { x: cx, z: cz }; }
    const K = W.kit, MAT = (K && K.MAT) || {};
    const blue = std({ color: 0x1f4f9a, roughness: 0.6 }), lidM = std({ color: 0x1a438a, roughness: 0.5 }), rub = MAT.rubber || std({ color: 0x111111, roughness: 0.9 });
    const g = new THREE.Group(), gi = new THREE.Group(); gi.position.set(0, -0.1, 0.3); g.add(gi);   // (g: at the wheel axle — it tips back on its wheels)
    const body = new THREE.Mesh(RB(0.58, 1.0, 0.7, 0.04, 2).translate(0, 0.52, 0), blue); body.castShadow = true; body.receiveShadow = true; gi.add(body);
    const lid = new THREE.Mesh(RB(0.62, 0.05, 0.76, 0.02).translate(0, 1.04, 0.0), lidM); lid.castShadow = true; gi.add(lid);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 8).rotateZ(Math.PI / 2), lidM); handle.position.set(0, 1.02, -0.4); gi.add(handle);
    for (const sx of [-1, 1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 14).rotateZ(Math.PI / 2), rub); w.position.set(sx * 0.27, 0.1, -0.3); gi.add(w); }
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), std({ color: 0xe8f0ff, roughness: 0.7 })); lab.position.set(0, 0.7, 0.355); gi.add(lab);
    A.scene.add(g); BIN.obj = g; BIN.handle = handle; BIN.home = home; BIN.curb = curb;
    BIN.yaw0 = HY(H, 0, 1); BIN.x = home.x; BIN.z = home.z; BIN.yaw = BIN.yaw0; BIN.tilt = 0; BIN.carry = false;
    BIN.box = W.solid(home.x, home.z, 0.3, 0.36, BIN.yaw, 1.05, 'plastic', 0); W.moveBox(BIN.box, home.x, home.z, BIN.yaw);
    binPlace(); binSpot();
  }
  function binSpot() { const I = A.find.spots('home.bin')[0]; if (I) { I.x = BIN.obj ? BIN.x : 9e4; I.z = BIN.obj ? BIN.z : 9e4; } }
  function binPlace() { const g = BIN.obj; if (!g) return; g.position.set(BIN.x - Math.sin(BIN.yaw) * 0.3, 0.1, BIN.z - Math.cos(BIN.yaw) * 0.3); g.rotation.set(-BIN.tilt, BIN.yaw, 0, 'YXZ'); }
  function setBinHome() { if (!BIN.obj) return; BIN.carry = false; try { window.ZA_ACT.buffs.delete('bin'); } catch { } BIN.x = BIN.home.x; BIN.z = BIN.home.z; BIN.yaw = BIN.yaw0; BIN.tilt = 0; binPlace(); if (BIN.box) { BIN.box.off = false; A.world.moveBox(BIN.box, BIN.x, BIN.z, BIN.yaw); } if (BIN.roll) { BIN.roll.stop(0.2); BIN.roll = null; } }
  A.registerSpot({
    id: 'home.bin', map: 'maple', radius: 1.4, los: false,
    where: () => [{ x: BIN.obj ? BIN.x : 9e4, z: BIN.obj ? BIN.z : 9e4, y: 1.0, yaw: 0, floorY: 0, rec: { BIN } }],   // (one spot that follows the bin)
    label: () => BIN.carry ? 'Let go of the trash can' : RS.binAt === 'curb' ? 'Wheel the trash can back' : 'Wheel the trash can to the curb',
    sub: () => BIN.carry ? (Math.hypot(BIN.x - BIN.curb.x, BIN.z - BIN.curb.z) < 2.6 ? 'right here by the curb' : 'set it down') : RS.binAt === 'curb' ? 'back up by the house' : 'it\'s trash day',
    bias: () => BIN.carry ? -5 : 0,
    canUse: (G, P, c) => !!BIN.obj && !(ZA().DRIVE && ZA().DRIVE.active && ZA().DRIVE.active()) && (BIN.carry || !(() => { try { const Cy = window.ZA_CARRY, K = window.ZA_KB, Wd = window.ZA_WARD; return (Cy && Cy.busy && Cy.busy()) || (K && K.carry) || (Wd && Wd.ST && Wd.ST.hand); } catch { return false; } })() ? true : 'My hands are full.'),   /* [integ] both hands on the handle */
    use(c) {
      if (BIN.carry) { binDrop(c); return; }
      const S = c.S; c.face(BIN.x, BIN.z);
      const grip = sd => out => { BIN.handle.getWorldPosition(out); out.x += Math.cos(BIN.yaw) * 0.2 * sd; out.z -= Math.sin(BIN.yaw) * 0.2 * sd; return true; };
      c.hands(1, grip(1), { inT: 0.35, hold: Infinity, curl: 1 }); c.hands(-1, grip(-1), { inT: 0.35, hold: Infinity, curl: 1 });
      c.later(() => {
        BIN.carry = true; if (BIN.box) BIN.box.off = true; c.sound('r/metal_hit', V3(BIN.x, 0.5, BIN.z), { n: 5, gain: 0.12, rate: 0.7 });
        c.buff('bin', 9999, { label: 'Wheeling the bin', icon: '🗑', speed: 0.75 });
        c.tick(dt => {
          if (!BIN.carry) return false;
          const Pl = A.P; if (!Pl || !Pl.alive || Pl.hp < (BIN.hp0 ?? Pl.hp) - 0.5) { binDrop(null); return false; } BIN.hp0 = Pl.hp;
          const fx = Math.sin(S.yaw), fz = Math.cos(S.yaw), tx = S.pos.x + fx * 0.78, tz = S.pos.z + fz * 0.78;
          const mv = Math.hypot(tx - BIN.x, tz - BIN.z);
          BIN.x = tx; BIN.z = tz; BIN.yaw = S.yaw + Math.PI; BIN.tilt = Math.min(0.42, BIN.tilt + dt * 1.5); binPlace();
          const spd = mv / Math.max(dt, 1e-3);
          if (spd > 0.4 && !BIN.roll) BIN.roll = A.sound('act/mp_skate', V3(BIN.x, 0.2, BIN.z), { gain: 0.22, rate: 0.55, loop: true, ref: 2 });
          else if (spd <= 0.2 && BIN.roll) { BIN.roll.stop(0.2); BIN.roll = null; }
          binSpot();
          return true;
        });
      }, 0.38);
    },
  });
  function binDrop(c) {
    if (!BIN.carry) return; BIN.carry = false; BIN.tilt = 0; binPlace();
    if (BIN.roll) { BIN.roll.stop(0.2); BIN.roll = null; }
    const W = A.world; if (BIN.box) { BIN.box.off = false; W.moveBox(BIN.box, BIN.x, BIN.z, BIN.yaw); }
    try { window.ZA_ACT.buffs.delete('bin'); } catch { }
    if (c) { c.hands(1, null); c.hands(-1, null); }
    binSpot();
    A.sound('r/metal_hit', V3(BIN.x, 0.3, BIN.z), { n: 5, gain: 0.2, rate: 0.6 });
    const atCurb = Math.hypot(BIN.x - BIN.curb.x, BIN.z - BIN.curb.z) < 2.6, atHome = Math.hypot(BIN.x - BIN.home.x, BIN.z - BIN.home.z) < 2.2;
    if (atCurb && RS.binAt !== 'curb') { RS.binAt = 'curb'; A.toast('Trash day: the bin\'s out by the curb.', 'good', '🗑'); A.buff('tidy', 90, { label: 'Feels normal', icon: '🗑', stamina: 1.5 }); if (outbreak()) A.think('Nobody\'s coming to empty it. Habit, I guess.', 2.6); }
    else if (atHome && RS.binAt === 'curb') { RS.binAt = 'home'; A.toast('Bin\'s back by the house.', 'grey', '🗑'); }
  }

  // ================================================================ 11 · THE PORCH SWING
  function swingSet(S) { if (!B.swingIM) return; const M = mat4(S.x, S.top, S.z, S.yaw, S.a, 0); B.swingIM.setMatrixAt(S.i, M); B.chainIM.setMatrixAt(S.i, M); B.swingIM.instanceMatrix.needsUpdate = true; B.chainIM.instanceMatrix.needsUpdate = true; }
  let SWING = null;
  A.registerSpot({
    id: 'home.swing', map: 'maple', radius: 1.35,
    where: () => B.swings.map(S => ({ x: S.x + Math.sin(S.yaw) * 0.12, z: S.z + Math.cos(S.yaw) * 0.12, y: 0.47, yaw: S.yaw, floorY: S.fy, rec: { S } })),
    label: 'Sit on the porch swing', sub: c => c.G.phase === 'outbreak' ? 'it creaks — rest a minute' : 'a lazy Saturday',
    use(c) {
      const S = c.rec.S; SWING = S; S.va = 0.25;
      const h = c.pose('sit', { at: { x: S.x - Math.sin(S.yaw) * 0.04, z: S.z - Math.cos(S.yaw) * 0.04, y: 0.46, yaw: S.yaw, floorY: S.fy }, slump: 0.14, spread: 0.1,
        update(dt, hh) { if (hh.phase === 'on') c.G.stam = Math.min(100, (c.G.stam || 0) + dt * 8);
          const Z = (window.ZA_ACT || {}).pose; if (Z && Z.piv && Z.at && Z.name === 'sit') { const off = -Math.sin(S.a) * 2.05, fx = Math.sin(S.yaw), fz = Math.cos(S.yaw); Z.at.x = S.x + fx * off; Z.at.z = S.z + fz * off; Z.piv.x = Z.at.x + fx * 0.22; Z.piv.z = Z.at.z + fz * 0.22; } },
        onLeave() { SWING = null; } });
      c.later(() => c.sound('act/mp_creak', V3(S.x, 1.5, S.z), { gain: 0.35, ref: 2 }), 0.4);
      void h;
    },
  });
  function swingsStep(dt) {
    for (const S of B.swings) {
      if (SWING === S) { const want = 0.07; if (Math.abs(S.a) < 0.01 && Math.abs(S.va) < 0.05) S.va = 0.2; S.va += (-S.a * 6.5) * dt; if (Math.abs(S.va) < want * 2.5 && S.a * S.va > 0) S.va *= 1 + dt * 0.8; }
      else { if (!S.a && !S.va) continue; S.va += -S.a * 6.5 * dt; S.va *= 1 - dt * 0.8; if (Math.abs(S.a) < 0.002 && Math.abs(S.va) < 0.01) { S.a = 0; S.va = 0; } }
      const pa = S.a; S.a = clamp(S.a + S.va * dt, -0.1, 0.1);
      if (SWING === S && pa * S.a < 0 && Math.random() < 0.5) A.sound('act/mp_chain', V3(S.x, 2.4, S.z), { n: 4, gain: 0.08, rate: 0.9, ref: 1.5 });
      swingSet(S);
    }
  }

  // ================================================================ 12 · THE DOG BOWL (dog.js's kennel: a scoop of kibble; your dog comes and eats)
  const BOWL = { ken: null, heap: null, left: 0 };
  const DOGM = () => window.ZA_DOG || null;
  A.registerSpot({
    id: 'home.dogbowl', map: '*', radius: 1.4, los: false,
    where: () => [{ x: 9e4, z: 9e4, y: 0.3, yaw: 0, floorY: 0, rec: { p: V3(9e4, 0, 9e4) } }],   // (moved onto the kennel's bowl once dog.js has built it)
    label: () => BOWL.left > 0 ? 'Dog bowl' : 'Fill the dog bowl', sub: () => { const D = DOGM() && DOGM().dog; return D && D.owned ? `a scoop of kibble for ${D.name}` : 'kibble from the bag by the doghouse'; },
    canUse: () => !BOWL.ken ? false : BOWL.left > 0 ? 'Still full.' : true,
    use(c) {
      const p = c.rec.p, Dg = DOGM(), D = Dg && Dg.dog;
      c.pose('crouch', { at: { x: c.S.pos.x, z: c.S.pos.z, y: 0.3, yaw: Math.atan2(p.x - c.S.pos.x, p.z - c.S.pos.z), floorY: c.at.y - 0.3 }, pivot: { x: c.S.pos.x, z: c.S.pos.z }, enter: 0.35, exit: 0.45 });
      c.hands(1, { x: p.x, y: p.y + 0.12, z: p.z }, { inT: 0.5, hold: 0.9, out: 0.4, curl: 0.8 });
      c.later(() => c.sound('act/d_pour', p, { gain: 0.35, rate: 1.6, ref: 1.2 }), 0.5);
      c.later(() => {
        if (!BOWL.heap) { const g = []; for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, r = Math.random() * 0.075; g.push(strip(new THREE.SphereGeometry(0.013, 5, 4).translate(Math.cos(a) * r, 0.03 + Math.random() * 0.03 * (1 - r / 0.08), Math.sin(a) * r))); }
          BOWL.heap = new THREE.Mesh(mergeGeometries(g), std({ color: 0x6b4426, roughness: 0.9 })); }
        BOWL.heap.position.set(p.x, p.y - 0.02, p.z); BOWL.heap.scale.setScalar(1); c.scene.add(BOWL.heap); BOWL.left = 1;
        c.leave('code');
        if (D && D.owned && D.mode !== 'down') { D.act = { k: 'eat', t: 0 }; D.happy = 1; c.think(`${D.name}! Dinner!`, 1.8); try { Dg.SFX && Dg.SFX.whine && Dg.SFX.whine(V3(D.x, 0.5, D.z), 0.5, 0.8); } catch { } }
        else c.think('For later. If there is a later.', 2);
      }, 1.3);
    },
    reset() { BOWL.left = 0; if (BOWL.heap) BOWL.heap.removeFromParent(); },
  });
  function bowlStep(dt) {
    const Dg = DOGM(), KEN = Dg && Dg.kennel, I = A.find.spots('home.dogbowl')[0];
    if (I && KEN && KEN.g && (BOWL.ken !== KEN || I.x > 1e4)) { BOWL.ken = KEN; KEN.g.updateMatrixWorld(true); const p = V3(0.55, 0.05, -0.35).applyMatrix4(KEN.g.matrixWorld); I.x = p.x; I.z = p.z; I.floorY = p.y - 0.05; I.rec.p.copy(p); }
    if (I && !KEN && BOWL.ken) { BOWL.ken = null; I.x = I.z = 9e4; }
    if (BOWL.left > 0 && BOWL.heap) { const D = Dg && Dg.dog; if (D && D.owned && Math.hypot(D.x - BOWL.heap.position.x, D.z - BOWL.heap.position.z) < 1.0) { BOWL.left = Math.max(0, BOWL.left - dt / 6); BOWL.heap.scale.set(1, Math.max(0.05, BOWL.left), 1); if (BOWL.left <= 0) BOWL.heap.removeFromParent(); } }
  }

  // ================================================================ every frame
  let wrapT = 0;
  A.tick(dt => {
    const W = A.world, G = A.G; if (!W || !G) return true;
    if (W.mapId && W.mapId !== 'maple' && A.map !== 'maple') { bowlStep(dt); return true; }
    run();
    if ((wrapT -= dt) <= 0) { wrapT = 1; wrapUses(); wrapBeds(); for (const I of A.find.spots('home.gbtn')) openerFor(I.rec.g); if (G.state === 'play') binBuild(); if (RS.wantCurb && BIN.obj) { RS.wantCurb = false; BIN.x = BIN.curb.x; BIN.z = BIN.curb.z; binPlace(); if (BIN.box) W.moveBox(BIN.box, BIN.x, BIN.z, BIN.yaw); RS.binAt = 'curb'; binSpot(); } }
    try { doorsStep(dt); } catch (e) { console.warn('[home] doors', e); }
    lightsStep(dt); garageStep(dt); phoneStep(dt); thermoStep(dt); fansStep(dt); swingsStep(dt); bowlStep(dt);
    return true;
  });
}
