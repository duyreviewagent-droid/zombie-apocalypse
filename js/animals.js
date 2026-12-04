// ============================================================================================================
// js/animals.js — WILDLIFE. [content]
//
// The world isn't only the dead:
//  - CROWS come down on the bodies in flocks (hop, peck, turn) and go up all at once when you come near or a gun goes
//    off: wings clattering, cawing. The dead hear that (it's a noise like a dropped pan). Local to each player.
//  - RATS in the houses: you walk in, one or two scurry along the skirting and vanish under something. Local.
//  - DEER on Maple's and the jungle's edges (a buck now and then), COYOTES in the desert: they graze / nose about,
//    freeze and stare when you come, and bolt (a gallop) from you, from gunfire and from the dead. Coyotes howl at night.
//  - Now and then a ZOMBIE DOG: low, fast, rotten. It stalks with a growl, charges and bites (a stagger, it makes you
//    bleed). Shoot it or hit it. More of them, more often, on the harder settings.
// The deer, coyotes and dead dogs are the host's online (it runs them and sends where they are 5x a second; a client's
// hits go to the host); the crows and rats are each player's own. All of it is procedural meshes: the four-legged ones
// are dog.js's rig (two-bone legs, real gaits) with other proportions; crows and rats are instanced (3 + 1 draws).
//
// Hooks: dog.js imports this file (it runs on the activities' per-frame tick). Guns hit them through combat.js's
// 'rayTargets' / 'hitTarget' events, swings by watching the melee swing land. Tests: window.ZA_ANIMALS.
// ============================================================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import ACT from './act/core.js';
import { C } from './state.js';
import { damage } from './combat.js';
import { DIFF as ZDIFF } from './zombies.js';
import * as NET from './net.js';
import { DogModel, DOG_SFX, moveBeast } from './dog.js';   // (circular: only used once the game runs)

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, k) => a + (b - a) * k;
const rnd = (a, b) => a + Math.random() * (b - a);
const wrapPi = a => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
const dampK = (r, dt) => 1 - Math.exp(-r * dt);
const ZA = () => window.ZA || null;
const A = () => ACT.A;
const mobile = () => !!C.mobile;
const online = () => { try { return !!(NET.isOnline() && NET.inGame()); } catch { return false; } };
const isClient = () => online() && NET.isClient();
const mapId = () => { const z = ZA(); return (z && z.world && z.world.mapId) || (z && z.MAP_ID) || 'maple'; };
const diffName = () => { const z = ZA(); return (z && z.save && z.save.diff) || 'medium'; };
let findPath = null;
import('./people.js').then(m => { findPath = m.findPath; }).catch(() => { });

// ---------------------------------------------------------------- SOUND (synthesised; the dead dog uses real clips too)
let NOISE = null;
function au() { const z = ZA(); const r = z && z.SND && z.SND.raw && z.SND.raw(); if (!r || !r.ctx || r.ctx.state === 'closed') return null; if (!NOISE) { const ac = r.ctx, b = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; NOISE = b; } return r; }
function earD(p) { const c = ZA() && ZA().camera; return c ? Math.hypot(p.x - c.position.x, p.z - c.position.z) : 0; }
function place(ac, out, p, ref = 2.5) {
  const pn = ac.createPanner(); pn.panningModel = 'equalpower'; pn.distanceModel = 'inverse'; pn.refDistance = ref; pn.rolloffFactor = 1.1; pn.maxDistance = 300;
  if (pn.positionX) { pn.positionX.value = p.x; pn.positionY.value = p.y ?? 0.5; pn.positionZ.value = p.z; } else pn.setPosition(p.x, p.y ?? 0.5, p.z);
  pn.connect(out); return pn;
}
function bpf(ac, f, q) { const n = ac.createBiquadFilter(); n.type = 'bandpass'; n.frequency.value = f; n.Q.value = q; return n; }
const SND = {
  // a crow: a harsh "kraa" — a buzzy voice through a narrow beak (two formants), falling at the end
  caw(p, n = 2, g = 1) {
    const r = au(); if (!r || earD(p) > 90) return; const ac = r.ctx, out = place(ac, r.out, p, 4); let t = ac.currentTime + 0.02 + earD(p) / 343;
    for (let i = 0; i < n; i++) {
      const f = rnd(480, 560), d = rnd(0.2, 0.3), o = ac.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 0.9, t); o.frequency.linearRampToValueAtTime(f * 1.08, t + 0.05); o.frequency.exponentialRampToValueAtTime(f * 0.72, t + d);
      const am = ac.createOscillator(); am.frequency.value = rnd(55, 75); const ag = ac.createGain(); ag.gain.value = 0.35; am.connect(ag);
      const v = ac.createGain(); v.gain.value = 0.65; ag.connect(v.gain);
      const e = ac.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(0.32 * g, t + 0.02); e.gain.setValueAtTime(0.28 * g, t + d * 0.6); e.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(v); for (const [ff, q] of [[1350, 4], [2500, 6], [800, 3]]) { const b = bpf(ac, ff, q); v.connect(b); b.connect(e); }
      e.connect(out); o.start(t); am.start(t); o.stop(t + d + 0.02); am.stop(t + d + 0.02);
      t += d + rnd(0.12, 0.3);
    }
  },
  // wings beating as a flock goes up: noise through a band, chopped by the wingbeats
  flutter(p, dur = 1.1, g = 1) {
    const r = au(); if (!r || earD(p) > 70) return; const ac = r.ctx, out = place(ac, r.out, p, 3), t = ac.currentTime + 0.01 + earD(p) / 343;
    const s = ac.createBufferSource(); s.buffer = NOISE; s.loop = true; const b = bpf(ac, 1100, 0.7);
    const ch = ac.createGain(); ch.gain.value = 0.5; const lfo = ac.createOscillator(); lfo.type = 'square'; lfo.frequency.setValueAtTime(15, t); lfo.frequency.linearRampToValueAtTime(9, t + dur); const lg = ac.createGain(); lg.gain.value = 0.5; lfo.connect(lg).connect(ch.gain);
    const e = ac.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(0.5 * g, t + 0.05); e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(b).connect(ch).connect(e).connect(out); s.start(t, Math.random() * 0.5); lfo.start(t); s.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
  },
  squeak(p, n = 3) {
    const r = au(); if (!r || earD(p) > 18) return; const ac = r.ctx, out = place(ac, r.out, p, 1.2); let t = ac.currentTime + 0.01;
    for (let i = 0; i < n; i++) { const o = ac.createOscillator(); o.type = 'sine'; const f = rnd(3600, 5200); o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * rnd(1.05, 1.25), t + 0.05);
      const e = ac.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(0.07, t + 0.008); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.07); o.connect(e).connect(out); o.start(t); o.stop(t + 0.08); t += rnd(0.07, 0.16); }
  },
  // a deer's alarm snort: a short blast of air through the nose
  snort(p) {
    const r = au(); if (!r || earD(p) > 70) return; const ac = r.ctx, out = place(ac, r.out, p, 4), t = ac.currentTime + 0.01 + earD(p) / 343;
    const s = ac.createBufferSource(); s.buffer = NOISE; const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(1400, t); lp.frequency.exponentialRampToValueAtTime(350, t + 0.3);
    const e = ac.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(0.7, t + 0.015); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    s.connect(lp).connect(e).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + 0.4);
  },
  // hooves / paws thudding off at a gallop
  thuds(p, n = 6, g = 1) {
    const r = au(); if (!r || earD(p) > 50) return; const ac = r.ctx, out = place(ac, r.out, p, 3); let t = ac.currentTime + 0.02 + earD(p) / 343;
    for (let i = 0; i < n; i++) { const o = ac.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.06); const e = ac.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(0.25 * g * (1 - i / n), t + 0.005); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.08); o.connect(e).connect(out); o.start(t); o.stop(t + 0.1); t += i % 4 === 3 ? 0.16 : 0.07; }
  },
  // a coyote: a rising, wavering howl and a run of yips
  howl(p) {
    const r = au(); if (!r || earD(p) > 260) return; const ac = r.ctx, out = place(ac, r.out, p, 30), t = ac.currentTime + 0.05 + earD(p) / 343;
    const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(520, t); o.frequency.linearRampToValueAtTime(980, t + 0.5); o.frequency.setValueAtTime(980, t + 1.2); o.frequency.linearRampToValueAtTime(700, t + 1.9);
    const vib = ac.createOscillator(); vib.frequency.value = 5.5; const vg = ac.createGain(); vg.gain.value = 18; vib.connect(vg).connect(o.frequency);
    const e = ac.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(0.16, t + 0.25); e.gain.setValueAtTime(0.14, t + 1.5); e.gain.linearRampToValueAtTime(0.0001, t + 2);
    const b = bpf(ac, 900, 1.2); o.connect(b).connect(e).connect(out); o.start(t); vib.start(t); o.stop(t + 2.05); vib.stop(t + 2.05);
    let u = t + 2.1; for (let i = 0; i < 6; i++) { const y = ac.createOscillator(); y.type = 'triangle'; const f = rnd(850, 1300); y.frequency.setValueAtTime(f, u); y.frequency.exponentialRampToValueAtTime(f * 1.4, u + 0.08); const ye = ac.createGain(); ye.gain.setValueAtTime(0.0001, u); ye.gain.linearRampToValueAtTime(0.1, u + 0.01); ye.gain.exponentialRampToValueAtTime(0.0001, u + 0.11); y.connect(ye).connect(out); y.start(u); y.stop(u + 0.13); u += rnd(0.1, 0.22); }
  },
};
// the dead dog: real growls and snarls from the zombie recordings (pitched for a dog's chest) over the synth growl
function zGrowl(p, g = 1) { try { A().sound('r/z_growl', p, { n: 24, rate: rnd(1.12, 1.3), gain: 0.55 * g, ref: 3 }); } catch { } try { DOG_SFX.growl(p, rnd(0.9, 1.4), 0.7 * g); } catch { } }
function zSnarl(p) { try { A().sound('r/z_yell', p, { n: 11, rate: rnd(1.3, 1.5), gain: 0.6, ref: 3 }); } catch { } try { DOG_SFX.snap(p); } catch { } }
function zDie(p) { try { A().sound('r/z_death', p, { n: 4, rate: 1.45, gain: 0.6, ref: 3 }); } catch { } try { DOG_SFX.yelp(p, 2); } catch { } }

// ---------------------------------------------------------------- shared helpers
function players() {   // every live player (you, and online the others): positions to flee from / to hunt
  const z = ZA(), L = []; if (!z || !z.P) return L;
  const P = z.P; if (P.alive) L.push({ u: P, pos: P.s.pos, me: true, car: !!(z.DRIVE && z.DRIVE.active && z.DRIVE.active()), run: (P.s.speed || 0) > 3.4 });
  if (online()) try { for (const u of NET.proxies()) if (u && u.alive && u.s && u.s.visible !== false) L.push({ u, pos: u.s.pos, me: false, car: false, run: (u.s.speed || 0) > 3.4 }); } catch { }
  return L;
}
function nearestPlayer(x, z, L = players()) { let b = null, bd = 1e9; for (const q of L) { const d = Math.hypot(q.pos.x - x, q.pos.z - z); if (d < bd) { bd = d; b = q; } } return b ? { q: b, d: bd } : null; }
function nearestDead(x, z, maxD) { const L = (ZA() && ZA().Z && ZA().Z.list) || []; let b = null, bd = maxD; for (const u of L) { if (!u || !u.alive || u.active === false || !u.s) continue; const d = Math.hypot(u.s.pos.x - x, u.s.pos.z - z); if (d < bd) { bd = d; b = u; } } return b ? { u: b, d: bd } : null; }
function loudNear(x, z, r, minLoud = 40) { for (const n of C.noises || []) if ((n.loud || 0) >= minLoud && Math.hypot(n.x - x, n.z - z) < r) return n; return null; }
function onScreen(x, y, z) { const cam = ZA().camera; if (!cam) return false; const v = V(x, y, z).project(cam); return v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1; }
function nearHouse(W, x, z, r) { for (const H of W.houses || []) if (Math.hypot(H.x - x, H.z - z) < r + Math.max(H.hw, H.hd)) return true; return false; }

// ============================================================================================================
// CROWS (instanced: bodies, left wings, right wings)
// ============================================================================================================
const CROW = { body: null, wl: null, wr: null, birds: [], flocks: [], scanT: 0, N: 0, ready: false };
function crowGeo() {
  const parts = [];
  const ell = (rx, ry, rz, x, y, z, s = 10) => new THREE.SphereGeometry(1, s, Math.max(6, s * 0.7 | 0)).scale(rx, ry, rz).translate(x, y, z);
  parts.push(ell(0.06, 0.065, 0.13, 0, 0.13, 0));                 // body
  parts.push(ell(0.05, 0.052, 0.06, 0, 0.17, 0.1));               // breast / shoulders
  parts.push(ell(0.042, 0.044, 0.05, 0, 0.21, 0.15));             // head
  parts.push(new THREE.ConeGeometry(0.017, 0.07, 8).rotateX(Math.PI / 2).translate(0, 0.205, 0.215));   // the heavy beak
  parts.push(ell(0.045, 0.012, 0.11, 0, 0.12, -0.17, 8));          // tail (closed fan)
  for (const sd of [1, -1]) { parts.push(new THREE.CylinderGeometry(0.006, 0.005, 0.08, 5).translate(sd * 0.025, 0.04, 0.01)); parts.push(ell(0.016, 0.004, 0.026, sd * 0.025, 0.003, 0.02, 6)); }   // legs, toes
  const g = mergeGeometries(parts.map(p => { const q = p.index ? p.toNonIndexed() : p; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); return q; }));
  // the wing (right; the left is the same mirrored): from the shoulder out along +x, swept back, the primaries spread like fingers
  const sh = new THREE.Shape(); sh.moveTo(0, 0.05); sh.lineTo(0.12, 0.045); sh.lineTo(0.24, 0.02);
  for (let i = 0; i < 5; i++) { const x = 0.3 + i * 0.008, z = 0.0 - i * 0.03; sh.lineTo(x + 0.02, z - 0.005); sh.lineTo(x - 0.012, z - 0.022); }
  sh.lineTo(0.16, -0.12); sh.lineTo(0.06, -0.1); sh.lineTo(0, -0.06); sh.lineTo(0, 0.05);
  const w = new THREE.ShapeGeometry(sh, 2).rotateX(Math.PI / 2);   // lie flat: x out from the shoulder, the shape's y becomes +z (the leading edge forward)
  return { g, w };
}
function crowInit() {
  const z = ZA(); if (!z || !z.scene) return false;
  const { g, w } = crowGeo(), N = CROW.N = mobile() ? 14 : 26;
  const mat = new THREE.MeshStandardMaterial({ color: 0x141418, roughness: 0.42, metalness: 0.25 });   // a blue-black sheen
  const wm = new THREE.MeshStandardMaterial({ color: 0x18181d, roughness: 0.5, metalness: 0.2, side: THREE.DoubleSide });
  CROW.body = new THREE.InstancedMesh(g, mat, N); CROW.wl = new THREE.InstancedMesh(w, wm, N); CROW.wr = new THREE.InstancedMesh(w.clone().scale(-1, 1, 1), wm, N);   /* wl: the +x wing, wr: the -x one */
  for (const m of [CROW.body, CROW.wl, CROW.wr]) { m.frustumCulled = false; m.castShadow = !mobile(); m.count = 0; m.name = 'crows'; z.scene.add(m); }
  for (let i = 0; i < N; i++) CROW.birds.push({ on: false });
  CROW.ready = true; return true;
}
const cM = new THREE.Matrix4(), cW = new THREE.Matrix4(), cQ = new THREE.Quaternion(), cE = new THREE.Euler(), cP = V(), cS = V(1, 1, 1), cT = new THREE.Matrix4(), cR = new THREE.Matrix4();
function crowSites() {
  // bodies on the ground: the map's own, the dead you leave, dead animals
  const W = ZA().world, out = [];
  for (const c of W.containers || []) if (c.kind === 'corpse') out.push({ x: c.x, z: c.z, y: c.floorY != null ? c.floorY : W.groundY(c.x, c.z, 0), key: c });
  for (const b of BEASTS.values()) if (b.dead && b.deadT < 80) out.push({ x: b.x, z: b.z, y: b.y, key: b });
  return out;
}
function crowFrame(dt) {
  const z = ZA(), G = z.G, W = z.world, P = z.P, cam = z.camera;
  if (!CROW.ready && !crowInit()) return;
  const day = G.hour > 5.6 && G.hour < 20.2, out = G.phase === 'outbreak';
  // new flocks: on a body you can't be right next to, by day
  if ((CROW.scanT -= dt) <= 0) {
    CROW.scanT = 2.5;
    const maxF = mobile() ? 2 : 3;
    if (day && out && CROW.flocks.length < maxF) {
      const sites = crowSites().filter(s => !CROW.flocks.some(f => f.key === s.key) && !(s.key.crowT > G.t));
      let best = null, bd = 75;
      for (const s of sites) { const d = Math.hypot(s.x - cam.position.x, s.z - cam.position.z); if (d < 16 || d > bd) continue; if (W.houseAt && W.houseAt(s.x, s.z, s.y + 0.3)) continue; bd = d; best = s; }
      const free = CROW.birds.filter(b => !b.on);
      if (best && free.length >= 3) {
        const n = Math.min(free.length, 3 + Math.floor(Math.random() * (mobile() ? 3 : 5))), F = { key: best.key, x: best.x, z: best.z, y: best.y, birds: [], st: 'in', t: 0, said: false };
        const a0 = Math.random() * 6.28;
        for (let i = 0; i < n; i++) { const b = free[i]; const a = a0 + rnd(-0.6, 0.6), d = rnd(35, 55);
          Object.assign(b, { on: true, f: F, st: 'fly', x: best.x + Math.sin(a) * d, z: best.z + Math.cos(a) * d, y: best.y + rnd(14, 22), vx: 0, vy: 0, vz: 0, yaw: a + Math.PI, pitch: 0, roll: 0, ph: Math.random() * 6.28, flap: 1, t: 0,
            gx: best.x + Math.sin(i * 2.4) * rnd(0.4, 1.3), gz: best.z + Math.cos(i * 2.4) * rnd(0.4, 1.3), hopT: rnd(0.5, 3), peck: 0, delay: i * rnd(0.2, 0.6) });
          F.birds.push(b); }
        CROW.flocks.push(F);
      }
    }
  }
  // each flock: scared off? (you near, running near, a gun, a car) → up and away, the dead hear it
  const L = players();
  for (let fi = CROW.flocks.length - 1; fi >= 0; fi--) {
    const F = CROW.flocks[fi]; F.t += dt;
    if (F.st === 'in' || F.st === 'ground') {
      let scare = null;
      for (const q of L) { const d = Math.hypot(q.pos.x - F.x, q.pos.z - F.z); if (d < (q.car ? 25 : q.run ? 11 : 7)) scare = q.pos; }
      const lz = loudNear(F.x, F.z, 45, 50); if (lz) scare = lz;
      const dz = nearestDead(F.x, F.z, 3.2); if (dz) scare = dz.u.s.pos;
      if (!day) scare = scare || { x: F.x + 1, z: F.z };
      if (scare) {
        F.st = 'up'; F.t = 0; F.from = { x: scare.x, z: scare.z };
        const p = { x: F.x, y: F.y + 0.5, z: F.z }, onGround = F.birds.filter(b => b.st === 'ground').length;
        if (onGround) { SND.flutter(p, 1.2, Math.min(1.4, 0.5 + onGround * 0.15)); SND.caw(p, 3); setTimeout(() => SND.caw({ x: p.x + 2, y: p.y + 4, z: p.z }, 2, 0.8), 600);
          /* the racket carries: the dead come to see */ if (G.state === 'play') try { A().noise(V(F.x, F.y, F.z), 16); } catch { } }
        for (const b of F.birds) { b.st = 'fly'; const ax = b.x - F.from.x, az = b.z - F.from.z, l = Math.hypot(ax, az) || 1; b.vx = ax / l * rnd(2, 4); b.vz = az / l * rnd(2, 4); b.vy = rnd(2.5, 4.5); b.t = 0; b.circ = rnd(5, 9); b.ca = Math.atan2(b.x - F.x, b.z - F.z); }
      }
    }
    if (F.st === 'up') {
      // circling over it a while; then down again if it's quiet, or away
      if (F.t > 14) { const n = nearestPlayer(F.x, F.z, L); if (n && n.d > 18 && day && !loudNear(F.x, F.z, 45, 50) && !F.again) { F.again = true; F.st = 'in'; F.t = 0; for (const b of F.birds) { b.delay = rnd(0, 2); b.st = 'fly'; } }
        else { F.st = 'leave'; F.t = 0; const a = Math.random() * 6.28; for (const b of F.birds) { b.lx = Math.sin(a) * 200; b.lz = Math.cos(a) * 200; } } }
    }
    if (F.st === 'leave' && F.t > 14) { for (const b of F.birds) b.on = false; F.key.crowT = G.t + 120; CROW.flocks.splice(fi, 1); continue; }
    if (F.st === 'in' && F.birds.every(b => b.st === 'ground')) F.st = 'ground';
  }
  // each bird
  let n = 0; const t = G.t;
  for (const b of CROW.birds) {
    if (!b.on) continue; const F = b.f; b.t += dt;
    if (b.st === 'fly') {
      let tx, ty, tz, sp = 7;
      if (F.st === 'in') { if ((b.delay -= dt) > 0) { tx = F.x + Math.sin(b.t * 0.6 + b.ph) * 12; tz = F.z + Math.cos(b.t * 0.6 + b.ph) * 12; ty = F.y + 12; } else { tx = b.gx; tz = b.gz; ty = F.y; const d = Math.hypot(tx - b.x, tz - b.z); sp = clamp(d * 0.9, 1.2, 7); if (d < 0.25 && b.y - F.y < 0.3) { b.st = 'ground'; b.y = F.y; b.vx = b.vy = b.vz = 0; b.pitch = 0; } } }
      else if (F.st === 'leave') { tx = F.x + b.lx; tz = F.z + b.lz; ty = F.y + 30; sp = 9; }
      else { b.ca += dt * 0.55 * (b.ph > 3.14 ? 1 : -1); tx = F.x + Math.sin(b.ca) * b.circ; tz = F.z + Math.cos(b.ca) * b.circ; ty = F.y + 10 + Math.sin(b.t * 0.7 + b.ph) * 2; sp = 6; }
      if (b.st === 'fly') {
        const dx = tx - b.x, dy = ty - b.y, dz = tz - b.z, d = Math.hypot(dx, dy, dz) || 1, k = dampK(2.2, dt);
        b.vx = lerp(b.vx, dx / d * sp, k); b.vy = lerp(b.vy, dy / d * sp, k); b.vz = lerp(b.vz, dz / d * sp, k);
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        const ny = Math.atan2(b.vx, b.vz), turn = wrapPi(ny - b.yaw); b.yaw = wrapPi(b.yaw + turn * dampK(6, dt));
        b.roll = lerp(b.roll, clamp(-turn * 2, -0.7, 0.7), dampK(4, dt)); b.pitch = lerp(b.pitch, clamp(-b.vy * 0.08, -0.5, 0.5), dampK(4, dt));
        b.flap = b.vy > -0.8 || sp > 6.5 ? 1 : lerp(b.flap, 0.15, dampK(1.5, dt));   // flaps climbing, glides down
        b.ph += dt * (b.vy > 1 ? 15 : 11) * Math.max(0.25, b.flap);
      }
    } else {   // on the ground: hops, turns, pecks at the body
      b.hopT -= dt; b.peck = Math.max(0, b.peck - dt * 3); b.flap = lerp(b.flap, 0, dampK(8, dt)); b.roll = 0;
      if (b.hopT <= 0) { b.hopT = rnd(0.6, 2.8); const r = Math.random();
        if (r < 0.45) b.peck = 1; else if (r < 0.8) { const a = Math.random() * 6.28; b.hx = F.x + Math.sin(a) * rnd(0.3, 1.2); b.hz = F.z + Math.cos(a) * rnd(0.3, 1.2); b.hop = 0; } else b.yaw += rnd(-1.2, 1.2); }
      if (b.hop != null) { b.hop += dt * 3.2; const k = Math.min(1, b.hop); b.x = lerp(b.x, b.hx, k * 0.5); b.z = lerp(b.z, b.hz, k * 0.5); b.y = F.y + Math.sin(Math.PI * k) * 0.12; b.yaw = wrapPi(b.yaw + wrapPi(Math.atan2(b.hx - b.x, b.hz - b.z) - b.yaw) * 0.3); if (k >= 1) { b.hop = null; b.y = F.y; } }
      b.pitch = b.peck > 0 ? Math.sin(b.peck * Math.PI) * 0.7 : 0;
    }
    if (n >= CROW.N) continue;
    // matrices: the body, then each wing at its shoulder (spread and beating in the air, folded along the back on the ground)
    if (Math.hypot(b.x - cam.position.x, b.z - cam.position.z) > 140) continue;
    cE.set(b.pitch, b.yaw, b.roll, 'YXZ'); cQ.setFromEuler(cE); cM.compose(cP.set(b.x, b.y, b.z), cQ, cS.setScalar(1.05));
    CROW.body.setMatrixAt(n, cM);
    const air = b.st === 'fly', w = air ? Math.sin(b.ph) * 0.95 * b.flap + (1 - b.flap) * 0.08 : 0;
    for (const sd of [1, -1]) {
      cT.makeTranslation(sd * 0.04, 0.17, 0.06);
      if (air) cR.makeRotationZ(sd * w); else { cE.set(0.05, sd * 1.42, sd * -0.25, 'YXZ'); cR.makeRotationFromEuler(cE); }
      cW.multiplyMatrices(cM, cT).multiply(cR); if (!air) cW.scale(cS.set(0.78, 1, 0.78));
      (sd > 0 ? CROW.wl : CROW.wr).setMatrixAt(n, cW);
    }
    n++;
  }
  for (const m of [CROW.body, CROW.wl, CROW.wr]) { m.count = n; m.instanceMatrix.needsUpdate = true; }
}

// ============================================================================================================
// RATS (in houses; instanced)
// ============================================================================================================
const RAT = { im: null, list: [], seen: new Map(), N: 6 };
function ratInit() {
  const z = ZA(); const parts = [], cols = [];
  const ell = (rx, ry, rz, x, y, zz, s = 10) => new THREE.SphereGeometry(1, s, Math.max(6, s * 0.7 | 0)).scale(rx, ry, rz).translate(x, y, zz);
  const fur = [0.075, 0.062, 0.052], pink = [0.48, 0.3, 0.28], blk = [0.02, 0.02, 0.02];
  const add = (g, c) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); const a = new Float32Array(q.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { const v = 0.9 + Math.random() * 0.15; a[i] = c[0] * v; a[i + 1] = c[1] * v; a[i + 2] = c[2] * v; } q.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(q); };
  add(ell(0.045, 0.04, 0.085, 0, 0.045, 0), fur);                                  // body
  add(ell(0.035, 0.034, 0.045, 0, 0.05, 0.07), fur);                               // shoulders
  add(new THREE.ConeGeometry(0.028, 0.07, 9).rotateX(Math.PI / 2).translate(0, 0.045, 0.125), fur);   // the pointed head
  add(ell(0.006, 0.006, 0.006, 0, 0.044, 0.162, 6), pink);                         // nose
  for (const sd of [1, -1]) { add(ell(0.014, 0.016, 0.004, sd * 0.02, 0.075, 0.1, 8), pink); add(ell(0.005, 0.005, 0.005, sd * 0.017, 0.058, 0.13, 6), blk);   // ears, eyes
    add(ell(0.011, 0.007, 0.017, sd * 0.03, 0.006, 0.07, 6), pink); add(ell(0.012, 0.008, 0.02, sd * 0.032, 0.006, -0.05, 6), pink); }   // feet
  const curve = new THREE.CatmullRomCurve3([V(0, 0.035, -0.08), V(0.01, 0.02, -0.15), V(-0.02, 0.012, -0.22), V(0.02, 0.01, -0.28)]);
  add(new THREE.TubeGeometry(curve, 10, 0.0055, 5, false), pink);                  // the long bare tail
  const g = mergeGeometries(parts);
  RAT.im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), RAT.N);
  RAT.im.frustumCulled = false; RAT.im.count = 0; RAT.im.castShadow = false; RAT.im.name = 'rats'; z.scene.add(RAT.im);
}
function ratFrame(dt) {
  const z = ZA(), W = z.world, P = z.P, G = z.G;
  if (!RAT.im) ratInit();
  const px = P.s.pos.x, pz = P.s.pos.z, gy = P.s.gy || 0;
  const H = W.houseAt ? W.houseAt(px, pz, gy) : null;
  // walking into a house you haven't been in for a while: maybe rats
  if (H && H !== RAT.in) {
    RAT.in = H; const last = RAT.seen.get(H) ?? -1e9;
    if (G.t - last > 150 && Math.random() < (RAT.force ? 2 : 0.5)) {
      RAT.seen.set(H, G.t);
      const n = 1 + Math.floor(Math.random() * (mobile() ? 2 : 3)), c = Math.cos(H.yaw), s = Math.sin(H.yaw);
      for (let i = 0, k = 0; i < 30 && k < n && RAT.list.length < RAT.N; i++) {
        const lx = rnd(-H.hw + 0.6, H.hw - 0.6), lz = rnd(-H.hd + 0.6, H.hd - 0.6), x = H.x + lx * c + lz * s, zz = H.z - lx * s + lz * c;
        if (Math.hypot(x - px, zz - pz) < 3.5 || !W.walkable(x, zz)) continue;
        const y = W.groundY(x, zz, gy + 0.3); if (Math.abs(y - gy) > 0.4) continue;
        RAT.list.push({ x, z: zz, y, yaw: Math.random() * 6.28, v: 0, st: 'sniff', t: 0, runT: 0, ph: Math.random() * 6, k: 1, H }); k++;
      }
    }
  } else if (!H) RAT.in = null;
  let n = 0;
  for (let i = RAT.list.length - 1; i >= 0; i--) {
    const r = RAT.list[i]; r.t += dt;
    const dP = Math.hypot(r.x - px, r.z - pz);
    if (r.st === 'sniff') { r.v = 0; if (r.t > rnd(0.5, 3)) { r.st = 'run'; r.t = 0; r.yaw += rnd(-2, 2); r.runT = rnd(0.4, 1.2); } if (dP < 3.5) { r.st = 'flee'; r.t = 0; r.yaw = Math.atan2(r.x - px, r.z - pz) + rnd(-0.6, 0.6); SND.squeak({ x: r.x, y: r.y + 0.1, z: r.z }, 2 + (Math.random() * 3 | 0)); } }
    else if (r.st === 'run') { r.v = 1.6; if (r.t > r.runT) { r.st = 'sniff'; r.t = 0; } if (dP < 3.5) { r.st = 'flee'; r.t = 0; r.yaw = Math.atan2(r.x - px, r.z - pz); SND.squeak({ x: r.x, y: r.y + 0.1, z: r.z }, 3); } }
    else if (r.st === 'flee') { r.v = 3.8; if (r.t > 1.4) r.st = 'gone'; }
    if (r.v > 0) {
      const ox = r.x, oz = r.z; r.x += Math.sin(r.yaw) * r.v * dt; r.z += Math.cos(r.yaw) * r.v * dt;
      const p = { x: r.x, z: r.z, gy: r.y }; W.collide(p, 0.07); if (Math.hypot(p.x - r.x, p.z - r.z) > 0.002) r.yaw += (Math.random() < 0.5 ? 1 : -1) * 1.4;   /* along the wall */
      r.x = p.x; r.z = p.z; if (!W.walkable(r.x, r.z)) { r.x = ox; r.z = oz; r.yaw += 2; }
    }
    // gone: under the sofa / into a hole in the skirting (shrinks out of sight)
    if (r.st === 'gone') { r.k -= dt * 4; if (r.k <= 0) { RAT.list.splice(i, 1); continue; } }
    if (dP > 40 || (W.houseAt && W.houseAt(r.x, r.z, r.y) !== r.H)) { RAT.list.splice(i, 1); continue; }
    r.ph += dt * r.v * 22;
    cE.set(Math.sin(r.ph) * 0.05, r.yaw, 0, 'YXZ'); cQ.setFromEuler(cE);
    cM.compose(cP.set(r.x, r.y + Math.abs(Math.sin(r.ph)) * 0.012 * (r.v > 0 ? 1 : 0), r.z), cQ, cS.setScalar(Math.max(0.01, r.k) * 1.1));
    if (r.st === 'sniff') { cE.set(Math.sin(G.t * 9 + r.ph) * 0.03, 0, 0); cR.makeRotationFromEuler(cE); cM.multiply(cR); }
    RAT.im.setMatrixAt(n++, cM);
  }
  RAT.im.count = n; RAT.im.instanceMatrix.needsUpdate = true;
}

// ============================================================================================================
// DEER, COYOTES, ZOMBIE DOGS (dog.js's rig; the host runs them online)
// ============================================================================================================
const SP = {
  deer: { code: 1, hp: 70, run: 10.5, walk: 0.9, scare: 24, breed: { sp: 'deer', id: 'deer', name: 'deer', ears: 'up', tan: [0.4, 0.3, 0.22], dark: [0.3, 0.22, 0.16], belly: [0.92, 0.9, 0.86], saddle: false, muzzle: 0.15, tailR: 0.045, tailL: 0.06, collar: null, scale: 1.38, legK: 1.38, legR: 0.7, bodyW: 0.8, neckK: 1.7, neckTilt: 0.42 } },
  buck: { code: 2, hp: 90, run: 10.5, walk: 0.9, scare: 28, breed: { sp: 'deer', id: 'buck', name: 'deer', ears: 'up', tan: [0.37, 0.28, 0.2], dark: [0.27, 0.2, 0.14], belly: [0.92, 0.9, 0.86], saddle: false, muzzle: 0.16, tailR: 0.047, tailL: 0.06, collar: null, scale: 1.5, legK: 1.38, legR: 0.75, bodyW: 0.85, neckK: 1.65, neckTilt: 0.45, antlers: true } },
  coyote: { code: 3, hp: 45, run: 9.5, walk: 1.3, scare: 19, breed: { sp: 'coyote', id: 'coyote', name: 'coyote', ears: 'up', earK: 1.3, tan: [0.62, 0.5, 0.36], dark: [0.33, 0.27, 0.21], belly: [0.88, 0.84, 0.74], saddle: true, dm: false, muzzle: 0.155, tailR: 0.058, collar: null, scale: 0.9, legK: 1.1, legR: 0.8, bodyW: 0.8 } },
  zdog: { code: 4, hp: 55, run: 8.3, walk: 1.4, scare: 0, breed: { sp: 'zdog', id: 'zdog', name: 'dead dog', ears: 'up', tan: [0.36, 0.31, 0.26], dark: [0.1, 0.09, 0.08], belly: [0.44, 0.35, 0.31], saddle: true, rot: true, muzzle: 0.135, tailR: 0.04, collar: 0x3a2a1c, scale: 1.02, bodyW: 0.8 } },
};
const CODE_SP = {}; for (const k in SP) CODE_SP[SP[k].code] = k;
const POSE_C = ['stand', 'sit', 'lie', 'down'];
const BEASTS = new Map();   // id -> beast (host: simulated; client: drawn from the host's messages)
let nextId = 1, spawnT = 3, zdogT = 60, sendT = 0, netHooked = false, lastMap = null, runSeen = null;
const WILD = { maple: ['deer'], jungle: ['deer'], desert: ['coyote'], prison: ['coyote'] };
const WILD_N = { easy: 3, medium: 3, hard: 2, extreme: 2, apocalypse: 1, zombiex: 1 };
const ZDOG = { easy: [1, 260], medium: [1, 170], hard: [1, 130], extreme: [2, 95], apocalypse: [2, 75], zombiex: [3, 55] };   // most at once, seconds between them

function makeBeast(sp, x, z, y, id = null) {
  const zA = ZA(), S = SP[sp];
  const b = { id: id ?? nextId++, sp, S, m: new DogModel(S.breed, zA.scene), x, z, y, gy: y, yaw: Math.random() * 6.28, v: 0, turn: 0, kx: 0, kz: 0, stuckT: 0, lastX: x, lastZ: z,
    hp: S.hp, dead: false, deadT: 0, st: sp === 'zdog' ? 'stalk' : 'graze', t: 0, pose: 'stand', look: null, sniff: 0, growl: 0, lunge: 0, alert: 0, goal: null, wanderT: 0, biteCD: 1, growlCD: 1, farT: 0, fl: 0 };
  b.m.root.position.set(x, y, z); b.m.root.name = 'beast:' + sp;
  BEASTS.set(b.id, b); return b;
}
function dropBeast(b) { try { b.m.dispose(); } catch { } BEASTS.delete(b.id); }
function clearAll() { for (const b of [...BEASTS.values()]) dropBeast(b); for (const F of CROW.flocks) for (const bd of F.birds) bd.on = false; CROW.flocks.length = 0; RAT.list.length = 0; }

function spawnSpot(anchor, dMin, dMax, edge) {
  const W = ZA().world, B = W.bounds;
  for (let i = 0; i < 30; i++) {
    const a = Math.random() * 6.283, d = rnd(dMin, dMax), x = anchor.x + Math.sin(a) * d, z = anchor.z + Math.cos(a) * d;
    if (B && (x < B.x0 + 4 || x > B.x1 - 4 || z < B.z0 + 4 || z > B.z1 - 4)) continue;
    if (!W.walkable(x, z) || (W.houseAt && W.houseAt(x, z, 0.5))) continue;
    if (edge && B) { const e = Math.min(x - B.x0, B.x1 - x, z - B.z0, B.z1 - z); if (e > (edge === 'deer' ? 70 : 999) && nearHouse(W, x, z, 14)) continue; }   /* (the edges of the map / open ground, not the middle of a street) */
    if (edge === 'deer' && nearHouse(W, x, z, 8)) continue;
    const y = W.groundY(x, z, 0); if (Math.abs(y - (anchor.y || 0)) > 6) continue;
    if (onScreen(x, y + 0.6, z) && Math.hypot(x - anchor.x, z - anchor.z) < 70) continue;
    let ok = true; for (const q of players()) if (Math.hypot(q.pos.x - x, q.pos.z - z) < dMin * 0.8) ok = false; if (!ok) continue;
    return { x, z, y };
  }
  return null;
}
function hostSpawn(dt) {
  const z = ZA(), G = z.G, L = players(); if (!L.length) return;
  const mp = mapId(), dn = diffName();
  if ((spawnT -= dt) <= 0) {
    spawnT = 5;
    const kinds = WILD[mp];
    if (kinds) {
      const want = Math.min(WILD_N[dn] ?? 2, mobile() ? 2 : 4), have = [...BEASTS.values()].filter(b => b.sp !== 'zdog' && !b.dead).length;
      if (have < want) { const q = L[Math.floor(Math.random() * L.length)], s = spawnSpot({ x: q.pos.x, z: q.pos.z, y: q.u.s ? q.u.s.gy || 0 : 0 }, 45, 95, kinds[0]);
        if (s) { let sp = kinds[0]; if (sp === 'deer' && Math.random() < 0.3) sp = 'buck'; const b = makeBeast(sp, s.x, s.z, s.y);
          if (sp === 'coyote' && Math.random() < 0.5) { const s2 = spawnSpot({ x: s.x, z: s.z, y: s.y }, 2, 6, 'coyote'); if (s2) makeBeast('coyote', s2.x, s2.z, s2.y); } } }   // coyotes: often a pair
    }
  }
  // the dead dog: only once it's all gone bad (the outbreak), now and then
  if (G.phase === 'outbreak' && mp !== 'stadium') {
    const [maxZ, every] = ZDOG[dn] || ZDOG.medium;
    if ((zdogT -= dt) <= 0) {
      zdogT = every * rnd(0.7, 1.3);
      const have = [...BEASTS.values()].filter(b => b.sp === 'zdog' && !b.dead).length;
      if (have < maxZ) { const q = L[Math.floor(Math.random() * L.length)], s = spawnSpot({ x: q.pos.x, z: q.pos.z, y: q.u.s ? q.u.s.gy || 0 : 0 }, 38, 60, null);
        if (s && findPath) { const pth = findPath(s.x, s.z, q.pos.x, q.pos.z, mobile() ? 5000 : 10000); if (!pth || !pth.length) zdogT = 6; else { const b = makeBeast('zdog', s.x, s.z, s.y); b.tgt = q.u; zGrowl({ x: s.x, y: s.y + 0.5, z: s.z }, 1.3); } } else if (s) { const b = makeBeast('zdog', s.x, s.z, s.y); b.tgt = q.u; zGrowl({ x: s.x, y: s.y + 0.5, z: s.z }, 1.3); } else zdogT = 8; }
    }
  }
}

// ---- the host's brains
function fleeGoal(b, from, dist = 18) {
  const W = ZA().world; let a = Math.atan2(b.x - from.x, b.z - from.z);
  for (const off of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) { const x = b.x + Math.sin(a + off) * dist, z = b.z + Math.cos(a + off) * dist; if (W.walkable(x, z) && !(W.houseAt && W.houseAt(x, z, 0.5))) return { x, z }; }
  return { x: b.x + Math.sin(a) * 4, z: b.z + Math.cos(a) * 4 };
}
function wildAI(b, dt, L) {
  const S = b.S, W = ZA().world, G = ZA().G, n = nearestPlayer(b.x, b.z, L);
  let goal = null, speed = 0, pose = 'stand'; b.look = null; b.sniff = Math.max(0, b.sniff - dt);
  const near = n ? n.d : 1e9, dz = nearestDead(b.x, b.z, 12), gun = loudNear(b.x, b.z, 55, 40);
  const scareD = S.scare * (n && n.q.run ? 1.35 : n && n.q.car ? 2 : 1);
  if (b.st !== 'flee' && (near < scareD * 0.55 || gun || (dz && dz.d < 8) || b.hurt)) {
    b.st = 'flee'; b.t = 0; b.from = gun ? { x: gun.x, z: gun.z } : dz && (!n || dz.d < near) ? dz.u.s.pos : n ? n.q.pos : { x: b.x - Math.sin(b.yaw), z: b.z - Math.cos(b.yaw) }; b.goal = fleeGoal(b, b.from, 22); b.fl++;
    b.hurt = false;
  } else if (b.st === 'graze' && near < scareD) { b.st = 'alert'; b.t = 0; }
  b.t += dt;
  if (b.st === 'graze') {
    b.wanderT -= dt;
    if (b.wanderT <= 0) { b.wanderT = rnd(3, 9); if (Math.random() < 0.45) { const a = Math.random() * 6.28, r = rnd(2, 7), x = b.x + Math.sin(a) * r, z = b.z + Math.cos(a) * r; b.goal = W.walkable(x, z) ? { x, z } : null; } else b.goal = null; }
    if (b.goal && Math.hypot(b.goal.x - b.x, b.goal.z - b.z) > 0.4) { goal = b.goal; speed = S.walk; b.sniff = 0.6; }
    else { b.sniff = b.sp === 'coyote' ? (Math.sin(b.t * 0.7) > 0 ? 1 : 0.2) : (Math.sin(b.t * 0.45 + b.id) > -0.4 ? 1 : 0); if (b.sp === 'deer' && Math.random() < dt * 0.04) pose = 'stand'; }
    b.alert = Math.max(0, b.alert - dt);
  } else if (b.st === 'alert') {   // freeze, head up, stare at you; then back to grazing or off
    b.alert = 1; b.look = n ? { x: n.q.pos.x, y: (n.q.pos.y || 0) + 1.5, z: n.q.pos.z } : null;
    if (near > scareD * 1.3 && b.t > 3) b.st = 'graze';
    if (b.t > 2.5 && near < scareD * 0.8) { b.st = 'flee'; b.t = 0; b.from = n.q.pos; b.goal = fleeGoal(b, b.from, 22); b.fl++; }
  } else if (b.st === 'flee') {
    b.alert = 1; speed = S.run; goal = b.goal;
    if (!goal || Math.hypot(goal.x - b.x, goal.z - b.z) < 3 || b.stuckT > 0.8) { const fr = n && near < 40 ? n.q.pos : b.from; b.goal = goal = fleeGoal(b, fr, 22); }
    if (b.t > 9 && near > 55) { b.st = 'graze'; b.t = 0; b.goal = null; }
  }
  // the coyotes sing at night (the host says so; everybody hears it)
  if (b.sp === 'coyote' && (G.hour > 20.5 || G.hour < 5) && near > 25 && near < 110 && (b.howlT = (b.howlT ?? rnd(10, 40)) - dt) <= 0) { b.howlT = rnd(45, 100); SND.howl({ x: b.x, y: b.y + 0.6, z: b.z }); if (online()) try { NET.event('ansnd', { id: b.id, k: 'howl' }); } catch { } }
  return { goal, speed, pose };
}
function zdogAI(b, dt, L) {
  const z = ZA(), G = z.G, W = z.world;
  // who: whoever's nearest (and alive)
  if (!b.tgt || !b.tgt.alive || (b.retgtT = (b.retgtT || 0) - dt) <= 0) { b.retgtT = 2; const n = nearestPlayer(b.x, b.z, L); b.tgt = n ? n.q.u : null; b.tgtQ = n ? n.q : null; }
  const T = b.tgt; b.growlCD -= dt; b.biteCD -= dt; b.t += dt;
  if (!T) { b.st = 'roam'; }
  let goal = null, speed = 0, pose = 'stand';
  const tp = T && T.s.pos, d = T ? Math.hypot(tp.x - b.x, tp.z - b.z) : 1e9, sameFloor = T ? Math.abs((T.s.gy || 0) - b.y) < 1.3 : false;
  b.alert = 1; b.look = T ? { x: tp.x, y: (T.s.gy || 0) + 1.1, z: tp.z } : null;
  const car = b.tgtQ && b.tgtQ.car;
  if (b.st === 'roam') { b.wanderT -= dt; if (b.wanderT <= 0) { b.wanderT = rnd(2, 5); const a = Math.random() * 6.28; b.goal = { x: b.x + Math.sin(a) * 6, z: b.z + Math.cos(a) * 6 }; } goal = b.goal; speed = 1.6; b.sniff = 0.8; if (T && d < 40 && !(b.roamT > 0)) { b.st = 'stalk'; b.bestD = 1e9; } }
  else if (b.st === 'stalk') { goal = tp; speed = 3.6; b.growl = 0.8; if (d < 15 && sameFloor) { b.st = 'charge'; b.t = 0; zSnarl({ x: b.x, y: b.y + 0.4, z: b.z }); } if (d > 70) b.st = 'roam'; }
  else if (b.st === 'charge') {
    const spd = (b.S.run * (ZDIFF.cur && ZDIFF.cur.speed ? Math.min(1.35, 0.75 + ZDIFF.cur.speed * 0.25) : 1));
    goal = tp; speed = spd; b.growl = 1;
    if (car) { /* can't get at you in a car: it circles, snapping */ const a = b.t * 1.4; goal = { x: tp.x + Math.sin(a) * 3.5, z: tp.z + Math.cos(a) * 3.5 }; speed = 6; }
    else if (d < 1.55 && b.biteCD <= 0 && sameFloor && (!W.los || W.los(V(b.x, b.y + 0.4, b.z), V(tp.x, b.y + 0.4, tp.z)))) { b.st = 'bite'; b.t = 0; b.hit = false; b.lunge = 1; zSnarl({ x: b.x, y: b.y + 0.4, z: b.z }); }
    if (d > 26) b.st = 'stalk';
  } else if (b.st === 'bite') {
    goal = null; speed = 0; b.lunge = Math.max(0, 1 - b.t * 1.8);
    if (tp) b.yaw = wrapPi(b.yaw + wrapPi(Math.atan2(tp.x - b.x, tp.z - b.z) - b.yaw) * dampK(14, dt));
    if (!b.hit && b.t > 0.17) { b.hit = true;
      if (d < 1.75 && T.alive) {
        const dmg = rnd(6, 9) * ((ZDIFF.cur && ZDIFF.cur.dmg) || 1);   /* [content] softer (kid-friendly): ~25-30 hp over 7 s on medium, scaled by difficulty */
        if (T === z.P) { const by = { s: { pos: V(b.x, b.y, b.z) }, team: 77 }; try { damage(z.P, dmg, by, { bite: true, part: 'legs', dog: true }); } catch (e) { console.warn('[animals] bite', e); } G.bleed = Math.max(G.bleed || 0, 1); try { z.fx.blood(V(tp.x, 0.5 + (T.s.gy || 0), tp.z), V(0, 0.2, 0), 0.7); } catch { } }
        else if (T.remote) try { NET.hurtPlayer(T, dmg, null, { bite: 1 }); } catch { }
        try { z.SND.impact(V(tp.x, (T.s.gy || 0) + 0.4, tp.z), 'flesh', 0.6); } catch { }
      }
    }
    if (b.t > 0.55) { b.st = 'back'; b.t = 0; b.biteCD = rnd(1.8, 2.6); b.side = Math.random() < 0.5 ? 1 : -1; }
  } else if (b.st === 'back') {   // off a step, circling, then in again
    if (tp) { const a = Math.atan2(b.x - tp.x, b.z - tp.z) + b.side * 0.9; goal = { x: tp.x + Math.sin(a) * 3, z: tp.z + Math.cos(a) * 3 }; } speed = 5.5; b.growl = 1;
    if (b.t > 0.7) { b.st = 'charge'; b.t = 0; }
  }
  // can't get any closer (a wall, a fence with no way round): it gives up for a while and noses about
  if (b.st === 'charge' || b.st === 'stalk') { if (d < (b.bestD ?? 1e9) - 0.4) { b.bestD = d; b.noProg = 0; } else b.noProg = (b.noProg || 0) + dt;
    if (b.noProg > 6) { b.st = 'roam'; b.roamT = 8; b.noProg = 0; b.bestD = 1e9; } }
  if (b.roamT > 0) b.roamT -= dt;
  if (b.growlCD <= 0 && (b.st === 'stalk' || b.st === 'charge' || b.st === 'back') && d < 45) { b.growlCD = rnd(2.2, 4); zGrowl({ x: b.x, y: b.y + 0.45, z: b.z }, b.st === 'stalk' ? 0.8 : 1); if (online()) try { NET.event('ansnd', { id: b.id, k: 'growl' }); } catch { } }
  return { goal, speed, pose };
}
function hurtBeast(b, dmg, dir = null, by = 'me') {
  if (!b || b.dead) return;
  b.hp -= dmg; b.hurt = true;
  if (dir) { b.kx = (dir.x || 0) * 1.8; b.kz = (dir.z || 0) * 1.8; }
  const p = { x: b.x, y: b.y + 0.5, z: b.z };
  if (b.hp <= 0) { b.dead = true; b.deadT = 0; b.st = 'dead'; b.v = 0; if (b.sp === 'zdog') zDie(p); else if (b.sp === 'coyote') DOG_SFX.yelp(p, 2); else SND.snort(p);
    try { const S = ZA().STATS; S && S.event && S.event('activity', { id: 'animal.' + b.sp }); } catch { } }
  else { if (b.sp === 'zdog') { DOG_SFX.yelp(p, 1); if (b.st === 'roam' || b.st === 'stalk') b.st = 'charge'; } else if (b.sp === 'coyote') DOG_SFX.yelp(p, 1); }
}
function hostFrame(dt) {
  const z = ZA(), G = z.G, L = players();
  hostSpawn(dt);
  for (const b of [...BEASTS.values()]) {
    b.growl = Math.max(0, b.growl - dt * 0.8); b.lunge = Math.max(0, b.lunge - dt * 3);
    if (b.dead) { b.deadT += dt; b.pose = 'down'; moveBeast(dt, null, 0, b); if (b.deadT > (b.sp === 'zdog' ? 60 : 90)) dropBeast(b); continue; }
    const out = b.sp === 'zdog' ? zdogAI(b, dt, L) : wildAI(b, dt, L);
    b.pose = out.goal ? 'stand' : out.pose;
    b.mv = moveBeast(dt, out.goal, out.speed, b);
    // gone far from everyone: let it go
    const n = nearestPlayer(b.x, b.z, L); if (!n || n.d > 140) { if ((b.farT += dt) > 8) dropBeast(b); } else b.farT = 0;
  }
}

// ---- drawing (everyone) + the client side of the network
const SNDP = new Map();
function drawBeasts(dt, client) {
  const cam = ZA().camera;
  for (const b of BEASTS.values()) {
    if (client) {   // ease toward what the host said
      const k = dampK(8, dt); b.x = lerp(b.x, b.tx, k); b.z = lerp(b.z, b.tz, k); b.y = lerp(b.y, b.ty, k); const dy = wrapPi(b.tyaw - b.yaw); b.yaw = wrapPi(b.yaw + dy * dampK(8, dt)); b.turn = dy * 3; b.v = lerp(b.v, b.tv, dampK(6, dt));
      // sounds from what it does
      const p = { x: b.x, y: b.y + 0.45, z: b.z };
      if (b.sp === 'zdog' && b.lunge > 0.5 && !b.wasL) zSnarl(p); b.wasL = b.lunge > 0.5;
      if (b.dead && !b.wasDead) { if (b.sp === 'zdog') zDie(p); else if (b.sp === 'coyote') DOG_SFX.yelp(p, 2); } b.wasDead = b.dead;
    }
    if (b.fl !== b.flSeen) { b.flSeen = b.fl; if (b.fl) { const p = { x: b.x, y: b.y + 0.7, z: b.z }; if (b.sp !== 'coyote') SND.snort(p); SND.thuds(p, 8, b.sp === 'coyote' ? 0.5 : 1); } }
    const ed = Math.hypot(b.x - cam.position.x, b.z - cam.position.z), R = b.m.root;
    R.visible = ed < (mobile() ? 100 : 160); if (!R.visible) continue;
    R.position.set(b.x, b.y, b.z); R.rotation.y = b.yaw;
    const far = ed > 50 && mobile(); if (far && (b.skip = !b.skip)) continue;
    const m = b.m; m.sniffK = lerp(m.sniffK, b.sniff > 0.5 ? 1 : 0, dampK(3, dt)); m.growlK = lerp(m.growlK, b.growl > 0.4 ? 1 : 0, dampK(5, dt)); m.lungeK = lerp(m.lungeK, b.lunge, dampK(18, dt));
    const fleeing = b.st === 'flee' || (b.flag & 1);
    m.animate(far ? dt * 2 : dt, { pose: b.dead ? 'down' : b.pose, speed: client ? b.v : Math.min(b.v, (b.mv || 0) * 1.15 + 0.05), turn: b.turn || 0, lookAt: b.look, happy: b.sp === 'deer' && fleeing ? 0.95 : b.sp === 'zdog' ? 0.1 : 0.45, wag: b.sp === 'deer' ? 0 : b.sp === 'zdog' ? 0 : null, pant: b.sp === 'zdog' ? 0.6 : b.v > 4 ? 1 : 0, alert: b.alert || (b.flag & 2 ? 1 : 0), scared: b.sp === 'coyote' && fleeing });
  }
}
function hookNet() {
  if (netHooked) return; netHooked = true;
  NET.on('event', m => {
    const d = m && m.d; if (!d || d.k !== 'ev' || !d.data || m.from === NET.localId) return;
    if (d.type === 'an' && !NET.isHost()) recvState(d.data);
    else if (d.type === 'anhit' && NET.isHost()) { const b = BEASTS.get(d.data.id | 0); if (b) hurtBeast(b, clamp(+d.data.dmg || 0, 0, 400), d.data.dir ? { x: d.data.dir[0], z: d.data.dir[1] } : null, 'remote'); }
    else if (d.type === 'ansnd' && !NET.isHost()) { const b = BEASTS.get(d.data.id | 0); if (!b) return; const p = { x: b.x, y: b.y + 0.5, z: b.z }; if (d.data.k === 'howl') SND.howl(p); else if (d.data.k === 'growl') zGrowl(p, 0.9); }
  });
}
function sendState(dt) {
  if (!online() || !NET.isHost()) return;
  if ((sendT -= dt) > 0) return; sendT = 0.2;
  const L = []; for (const b of BEASTS.values()) L.push([b.id, b.S.code, Math.round(b.x * 10), Math.round(b.z * 10), Math.round(b.y * 10), Math.round(b.yaw * 100), Math.round(b.v * 10), POSE_C.indexOf(b.dead ? 'down' : b.pose), (b.st === 'flee' ? 1 : 0) | (b.alert > 0.5 ? 2 : 0) | (b.sniff > 0.5 ? 4 : 0) | (b.growl > 0.4 ? 8 : 0) | (b.lunge > 0.4 ? 16 : 0) | (b.dead ? 32 : 0), b.fl % 100, b.look ? Math.round(b.look.x) : null, b.look ? Math.round(b.look.z) : null]);
  if (!L.length && !sendState.had) return; sendState.had = L.length > 0;
  try { NET.event('an', { b: L }); } catch { }
}
function recvState(d) {
  const z = ZA(); if (!z || !z.scene || !Array.isArray(d.b)) return;
  const seen = new Set();
  for (const r of d.b) {
    const [id, code, x, zz, y, yw, v, pc, fl, fln, lx, lz] = r, sp = CODE_SP[code]; if (!sp) continue; seen.add(id);
    let b = BEASTS.get(id); if (!b) { b = makeBeast(sp, x / 10, zz / 10, y / 10, id); b.flSeen = fln; }
    b.tx = x / 10; b.tz = zz / 10; b.ty = y / 10; b.tyaw = yw / 100; b.tv = v / 10; b.pose = POSE_C[pc] || 'stand'; b.flag = fl;
    b.sniff = fl & 4 ? 1 : 0; b.growl = fl & 8 ? 1 : 0; b.lunge = fl & 16 ? 1 : 0; b.alert = fl & 2 ? 1 : 0; b.dead = !!(fl & 32); b.fl = fln;
    b.look = lx != null ? { x: lx, y: b.y + 1.4, z: lz } : null;
    if (Math.hypot(b.tx - b.x, b.tz - b.z) > 12) { b.x = b.tx; b.z = b.tz; b.y = b.ty; }
  }
  for (const b of [...BEASTS.values()]) if (!seen.has(b.id)) dropBeast(b);
}

// ---- guns and swings hit them
const tmp = V(), tmp2 = V();
function sphereHit(o, d, c, r) { const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z, bb = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - r * r, h = bb * bb - cc; if (h < 0) return -1; const t = -bb - Math.sqrt(h); return t > 0 ? t : -1; }
function beastSpheres(b) {
  const m = b.m, sc = m.sc, out = b._sph || (b._sph = [{ c: V(), r: 0, part: 'body' }, { c: V(), r: 0, part: 'body' }, { c: V(), r: 0, part: 'head' }]);
  m.root.updateMatrixWorld(true);
  m.torso.localToWorld(out[0].c.set(0, 0, 0.12)); out[0].r = 0.17 * sc;
  m.torso.localToWorld(out[1].c.set(0, 0.02, -0.2)); out[1].r = 0.15 * sc;
  m.head.localToWorld(out[2].c.set(0, 0, 0.06)); out[2].r = (b.sp === 'deer' ? 0.075 : 0.085) * sc;
  return out;
}
function rayBeasts(o, d, maxT) {
  let best = maxT, hit = null;
  for (const b of BEASTS.values()) {
    if (b.dead || !b.m.root.visible) continue;
    if (Math.abs(b.x - o.x) > maxT + 2 || Math.abs(b.z - o.z) > maxT + 2) continue;
    for (const s of beastSpheres(b)) { const t = sphereHit(o, d, s.c, s.r); if (t > 0 && t < best) { best = t; hit = { b, part: s.part, c: s.c }; } }
  }
  return hit ? { t: best, target: { __beast: hit.b }, local: hit.part, n: tmp2.copy(o).addScaledVector(d, best).sub(hit.c).normalize().clone() } : null;
}
function hitBeast(b, dmg, part, p, dir) {
  const z = ZA();
  try { z.fx.blood(p, dir, b.sp === 'zdog' ? 0.6 : 0.8); } catch { }
  try { z.SND.impact(p, part === 'head' ? 'fleshHead' : 'flesh', 0.8); } catch { }
  const amt = dmg * (part === 'head' ? 2.4 : 1), wouldDie = b.hp - amt <= 0;
  try { C.events.hitmarker && C.events.hitmarker(null, wouldDie, part === 'head'); } catch { }
  if (isClient()) { try { NET.event('anhit', { id: b.id, dmg: Math.round(amt), dir: [Math.round(dir.x * 100) / 100, Math.round(dir.z * 100) / 100] }, { to: NET.hostId() }); } catch { } b.flashT = 0.3; }
  else hurtBeast(b, amt, dir);
}
let myRay = null, myHit = null;
function hookCombat() {
  // combat.js asks C.events.rayTargets for anything else a shot can hit (and tells hitTarget when one is). Chain whatever
  // else is installed there, and re-wrap if somebody replaces it later.
  const ev = C.events;
  if (ev.rayTargets !== myRay) { const prev = ev.rayTargets; myRay = (o, d, t) => { const a = prev ? prev(o, d, t) : null, b = rayBeasts(o, d, a ? a.t : t); return b || a; }; ev.rayTargets = myRay; }
  if (ev.hitTarget !== myHit) { const prev = ev.hitTarget; myHit = (target, p, d, W, u, local) => { if (target && target.__beast) { if (u && u.isPlayer) hitBeast(target.__beast, (W && W.dmg) || 20, local, p, d); else hurtBeast(target.__beast, (W && W.dmg) || 20, d); return; } return prev ? prev(target, p, d, W, u, local) : undefined; }; ev.hitTarget = myHit; }
}
function meleeCheck() {
  const z = ZA(), MEL = z.MEL, P = z.P; if (!MEL || !P || !P.alive) return;
  const sw = MEL.swing; if (!sw || sw.__an || !(sw.t >= sw.hitAt)) return;
  sw.__an = true;
  const W = sw.W || MEL.W || {}, reach = (sw.push ? 1.2 : (W.reach || 1.1)) + 0.45, yaw = P.s.yaw, S = P.s;
  let best = null, bd = 1e9;
  for (const b of BEASTS.values()) { if (b.dead) continue; const dx = b.x - S.pos.x, dz = b.z - S.pos.z, d = Math.hypot(dx, dz); if (d > reach + 0.35 * b.m.sc || Math.abs(wrapPi(Math.atan2(dx, dz) - yaw)) > 0.95) continue; if (Math.abs(b.y - (S.gy || 0)) > 1.2) continue; if (d < bd) { bd = d; best = b; } }
  if (!best) return;
  const dir = V(best.x - S.pos.x, 0, best.z - S.pos.z).normalize(), p = V(best.x, best.y + 0.45 * best.m.sc, best.z);
  hitBeast(best, sw.push ? 4 : (W.dmg || 15) * (sw.power || 1) * 1.2, 'body', p, dir);
  if (!best.dead && sw.push) { best.kx = dir.x * 4; best.kz = dir.z * 4; }
}

// ---------------------------------------------------------------- the frame
function frame(dt) {
  const z = ZA(); if (!z || !z.G || !z.P || !z.world || !z.world.walkable || !z.camera) return;
  const G = z.G;
  if (G.state === 'title') { if (BEASTS.size || CROW.flocks.length) clearAll(); if (CROW.body) for (const m of [CROW.body, CROW.wl, CROW.wr]) m.count = 0; if (RAT.im) RAT.im.count = 0; return; }
  if (runSeen !== G.runId) { runSeen = G.runId; clearAll(); spawnT = 6; zdogT = (ZDOG[diffName()] || ZDOG.medium)[1] * rnd(0.4, 0.8); }
  hookNet(); hookCombat();
  dt = Math.min(dt, 0.1);
  const live = G.state === 'play' || G.state === 'bag' || G.state === 'note' || G.state === 'phone' || G.state === 'dead' || (G.state === 'minigame' && online());
  if (!live) return;
  meleeCheck();
  const client = isClient();
  if (!client) hostFrame(dt);
  drawBeasts(dt, client);
  sendState(dt);
  crowFrame(dt);
  ratFrame(dt);
}
ACT.A.tick(dt => { try { frame(dt); } catch (e) { if (!frame.err) { frame.err = 1; console.error('[animals]', e); } } return true; });

// for the dog (it growls at a dead dog) and tests
export function hostileNear(x, z, r) { let b = null, bd = r; for (const q of BEASTS.values()) if (q.sp === 'zdog' && !q.dead) { const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; b = q; } } return b ? { b, d: bd, pos: { x: b.x, y: b.y, z: b.z } } : null; }
export const ANIMALS = { BEASTS, CROW, RAT, SP, makeBeast, hurtBeast, hostileNear, SND,
  spawn: (sp, dist = 12) => { const z = ZA(), P = z.P, a = P.s.yaw, x = P.s.pos.x + Math.sin(a) * dist, zz = P.s.pos.z + Math.cos(a) * dist; return makeBeast(sp, x, zz, z.world.groundY(x, zz, P.s.gy || 0)); },
  crowsAt: (x, zz) => { const W = ZA().world; const c = W.container('corpse', x, zz, 0.3, 'Body', 0, null, { dyn: true }); CROW.scanT = 0; return c; },
};
try { window.ZA_ANIMALS = ANIMALS; } catch { }
