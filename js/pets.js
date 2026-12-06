// ============================================================================================================
// js/pets.js — PETS AND FARM ANIMALS. [w9]
//
//  - HOUSE CATS in two Maple homes: asleep on a bed or a sofa, wandering the rooms, winding round your legs (purring).
//    Pet one, pick it up (CARRY: both arms), feed it (then it's yours and follows you), name it. It hisses at the
//    dead (an early warning: "the cat's hissing at something") and bolts when they come close.
//  - HENS in a backyard coop on Maple (and the jungle village's coop): they peck about, lay eggs in the nest box
//    (collect them: fresh eggs go in any fridge, and the kitchen fries them), go in at night, and flap away
//    squawking from the dead and from anyone running at them.
//  - A COW in the jungle village (milk her into an empty bottle) — and the desert's goats can be milked too.
//  - SONGBIRDS on the grass that scatter when you run near (each player's own), and a PARROT on a perch in the
//    jungle village that repeats what it hears (gunshots, the dead, your dog, "hello", a whistle).
//  - Name any of them; your pets show on a chip under the squad bar (tap it: your cat comes to you).
// Online: the host runs the cats, hens and the cow (where they are, what they do, who carries the cat) and sends it
// 5x a second; everyone draws them. Asks (pet / feed / pick up / name / milk / eggs) go to the host.
// The four-legged ones are dog.js's rig (DogModel: two-bone legs, real gaits) with cat / cow proportions; the hens,
// parrot and songbirds are built here. Sounds are synthesised (Web Audio, original) or the game's CC0 clips.
// Saved with the run (G.stats.pets: which homes have cats, who's yours, the names, the eggs in the nest).
// Hooks: js/act/pets.js (the activities) calls install(A) once; everything runs on the activities' tick.
// ============================================================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
let MP = null;   /* (mp.js is loaded once the game runs: a static import here reordered the zombies.js <-> mpmodes.js cycle) */
import { C } from './state.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, k) => a + (b - a) * k;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const wrapPi = a => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
const dampK = (r, dt) => 1 - Math.exp(-r * dt);
const ZA = () => window.ZA || null;
const NET = () => MP && MP.NETMOD;
const mobile = () => !!C.mobile;
const online = () => { try { return !!(MP && MP.on()); } catch { return false; } };
const isClient = () => { try { return !!(MP && MP.isClient()); } catch { return false; } };
const myId = () => { try { return online() ? NET().localId : 1; } catch { return 1; } };
const mapId = () => { const z = ZA(); return (z && z.world && z.world.mapId) || 'maple'; };
const driving = () => { const z = ZA(); try { return !!(z && z.DRIVE && z.DRIVE.active && z.DRIVE.active()); } catch { return false; } };
function seeded(str) { let h = 2166136261; for (const ch of String(str)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); let a = h >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export const PETS = { A: null, ents: new Map(), coops: [], perch: null, cowHome: null, DogModel: null, move: null, ANSND: null, DOG: null, inst: null, chip: null };
let A = null;

// ---------------------------------------------------------------- shared helpers
function players() {
  const z = ZA(), L = []; if (!z || !z.P) return L;
  const P = z.P; if (P.alive) L.push({ id: myId(), u: P, pos: P.s.pos, gy: P.s.gy || 0, yaw: P.s.yaw, run: (P.s.speed || 0) > 3.4, car: driving(), me: true });
  if (online()) try { for (const u of NET().proxies()) if (u && u.alive && u.s && u.s.visible !== false) L.push({ id: u.netId, u, pos: u.s.pos, gy: u.s.gy ?? u.s.pos.y ?? 0, yaw: u.s.yaw || 0, run: (u.s.speed || 0) > 3.4, car: false }); } catch { }
  return L;
}
const playerById = id => players().find(q => q.id === id) || null;
function nearestP(x, z, L) { let b = null, bd = 1e9; for (const q of L) { const d = Math.hypot(q.pos.x - x, q.pos.z - z); if (d < bd) { bd = d; b = q; } } return b ? { q: b, d: bd } : null; }
function nearestDead(x, z, maxD) { const L = (ZA() && ZA().Z && ZA().Z.list) || []; let b = null, bd = maxD; for (const u of L) { if (!u || !u.alive || u.active === false || !u.s) continue; const d = Math.hypot(u.s.pos.x - x, u.s.pos.z - z); if (d < bd) { bd = d; b = u; } } return b ? { u: b, d: bd } : null; }
function loudNear(x, z, r, minLoud = 40) { for (const n of C.noises || []) if ((n.loud || 0) >= minLoud && Math.hypot(n.x - x, n.z - z) < r) return n; return null; }
const camD = (x, z) => { const c = ZA() && ZA().camera; return c ? Math.hypot(x - c.position.x, z - c.position.z) : 0; };
const say = (t, cls = 'grey', ic = null) => { try { A.toast(t, cls, ic); } catch { } };
const think = (t, s = 2.4) => { try { A.think(t, s); } catch { } };
const tV1 = V(), tV2 = V();
function seeLine(ax, ay, az, bx, by, bz) { const W = ZA().world; if (!W || !W.los) return true; return W.los(tV1.set(ax, ay, az), tV2.set(bx, by, bz)); }

// ============================================================================================================
// SOUND (Web Audio, synthesised here; original)
// ============================================================================================================
let NOISE = null;
function au() { const z = ZA(); const r = z && z.SND && z.SND.raw && z.SND.raw(); if (!r || !r.ctx || r.ctx.state === 'closed') return null; if (!NOISE) { const ac = r.ctx, b = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; NOISE = b; } return r; }
function place(ac, out, p, ref = 2) {
  const pn = ac.createPanner(); pn.panningModel = 'equalpower'; pn.distanceModel = 'inverse'; pn.refDistance = ref; pn.rolloffFactor = 1.2; pn.maxDistance = 200;
  if (pn.positionX) { pn.positionX.value = p.x; pn.positionY.value = p.y ?? 0.5; pn.positionZ.value = p.z; } else pn.setPosition(p.x, p.y ?? 0.5, p.z);
  pn.connect(out); return pn;
}
function bpf(ac, f, q) { const n = ac.createBiquadFilter(); n.type = 'bandpass'; n.frequency.value = f; n.Q.value = q; return n; }
function noiseSrc(ac, t, dur) { const s = ac.createBufferSource(); s.buffer = NOISE; s.loop = true; s.start(t, Math.random() * 0.8); s.stop(t + dur + 0.05); return s; }
function env(ac, t, a, h, r, g) { const e = ac.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(g, t + a); e.gain.setValueAtTime(g, t + a + h); e.gain.exponentialRampToValueAtTime(0.0001, t + a + h + r); return e; }
function far(p, m = 60) { return camD(p.x, p.z) > m; }
export const SFX = {
  // a cat's "mrrr-ow": a bright voice through two formants that open (ee → ow) and close
  meow(p, g = 1, kind = 0) {
    const r = au(); if (!r || far(p, 40)) return; const ac = r.ctx, out = place(ac, r.out, p, 1.5), t = ac.currentTime + 0.02;
    const d = kind === 1 ? rnd(0.25, 0.35) : rnd(0.5, 0.8), f0 = rnd(520, 640) * (kind === 1 ? 1.2 : 1);
    const o = ac.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0 * 0.85, t); o.frequency.linearRampToValueAtTime(f0 * 1.25, t + d * 0.35); o.frequency.exponentialRampToValueAtTime(f0 * 0.72, t + d);
    const vib = ac.createOscillator(), vg = ac.createGain(); vib.frequency.value = 6; vg.gain.value = 9; vib.connect(vg).connect(o.frequency);
    const f1 = bpf(ac, 900, 5), f2 = bpf(ac, 2200, 6); f1.frequency.setValueAtTime(700, t); f1.frequency.linearRampToValueAtTime(1150, t + d * 0.4); f1.frequency.linearRampToValueAtTime(650, t + d);
    f2.frequency.setValueAtTime(2600, t); f2.frequency.linearRampToValueAtTime(1500, t + d);
    const e = env(ac, t, 0.05, d * 0.6, d * 0.35, 0.32 * g), mix = ac.createGain(); mix.gain.value = 1;
    o.connect(f1).connect(mix); o.connect(f2).connect(mix); mix.connect(e).connect(out);
    o.start(t); vib.start(t); o.stop(t + d + 0.1); vib.stop(t + d + 0.1);
  },
  // the hiss: breathy noise through a narrow mouth, a spit at the start
  hiss(p, g = 1) {
    const r = au(); if (!r || far(p, 35)) return; const ac = r.ctx, out = place(ac, r.out, p, 1.6), t = ac.currentTime + 0.02, d = rnd(0.7, 1.1);
    const n = noiseSrc(ac, t, d), hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2400; const b = bpf(ac, 5200, 0.8);
    const e = env(ac, t, 0.025, d * 0.55, d * 0.4, 0.55 * g); n.connect(hp).connect(b).connect(e).connect(out);
    const sp = noiseSrc(ac, t, 0.05), sb = bpf(ac, 1800, 1.5), se = env(ac, t, 0.004, 0.01, 0.04, 0.5 * g); sp.connect(sb).connect(se).connect(out);
    // a low growl under it
    const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = rnd(95, 120); const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; const am = ac.createGain(); am.gain.value = 0.5;
    const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 22; lg.gain.value = 0.5; lfo.connect(lg).connect(am.gain);
    const ge = env(ac, t + d * 0.2, 0.1, d * 0.5, 0.3, 0.12 * g); o.connect(lp).connect(am).connect(ge).connect(out); o.start(t); lfo.start(t); o.stop(t + d + 0.5); lfo.stop(t + d + 0.5);
  },
  // the purr: a low rumble pulsing ~25 times a second, in and out with its breath. Returns { stop }
  purr(p, g = 1) {
    const r = au(); if (!r) return null; const ac = r.ctx, out = place(ac, r.out, p, 0.9), t = ac.currentTime + 0.02;
    const n = ac.createBufferSource(); n.buffer = NOISE; n.loop = true; const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 2;
    const am = ac.createGain(); am.gain.value = 0.5; const lfo = ac.createOscillator(); lfo.type = 'triangle'; lfo.frequency.value = rnd(23, 27); const lg = ac.createGain(); lg.gain.value = 0.5; lfo.connect(lg).connect(am.gain);
    const br = ac.createGain(); br.gain.value = 0.7; const blfo = ac.createOscillator(); blfo.frequency.value = 0.55; const bg = ac.createGain(); bg.gain.value = 0.3; blfo.connect(bg).connect(br.gain);
    const e = ac.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(0.5 * g, t + 0.5);
    n.connect(lp).connect(am).connect(br).connect(e).connect(out); n.start(t); lfo.start(t); blfo.start(t);
    return { pn: out, stop(f = 0.4) { try { const t2 = ac.currentTime; e.gain.cancelScheduledValues(t2); e.gain.setValueAtTime(Math.max(0.0001, e.gain.value), t2); e.gain.exponentialRampToValueAtTime(0.0001, t2 + f); n.stop(t2 + f + 0.05); lfo.stop(t2 + f + 0.05); blfo.stop(t2 + f + 0.05); } catch { } },
      move(q) { try { if (out.positionX) { out.positionX.value = q.x; out.positionY.value = q.y; out.positionZ.value = q.z; } } catch { } } };
  },
  // a hen: short "buk" clucks (n of them); alarm = fast and loud with a squawk on the end
  cluck(p, n = 2, alarm = false, g = 1) {
    const r = au(); if (!r || far(p, 40)) return; const ac = r.ctx, out = place(ac, r.out, p, 1.4); let t = ac.currentTime + 0.02;
    for (let i = 0; i < n; i++) {
      const f = rnd(380, 470) * (alarm ? 1.25 : 1), d = alarm ? 0.07 : 0.06, o = ac.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(f * 1.1, t); o.frequency.exponentialRampToValueAtTime(f * 0.8, t + d);
      const b = bpf(ac, alarm ? 1300 : 1000, 3), e = env(ac, t, 0.006, d * 0.4, d * 0.6, 0.22 * g); o.connect(b).connect(e).connect(out); o.start(t); o.stop(t + d + 0.05);
      t += alarm ? rnd(0.08, 0.12) : rnd(0.13, 0.22);
    }
    if (alarm) SFX.bawk(p, t - ac.currentTime, g * 0.9);
  },
  // the "ba-GAWK": a rising squawky voice
  bawk(p, delay = 0, g = 1) {
    const r = au(); if (!r || far(p, 45)) return; const ac = r.ctx, out = place(ac, r.out, p, 1.4), t = ac.currentTime + 0.02 + delay, d = rnd(0.32, 0.45);
    const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(520, t); o.frequency.linearRampToValueAtTime(780, t + d * 0.4); o.frequency.exponentialRampToValueAtTime(560, t + d);
    const f1 = bpf(ac, 1100, 4), f2 = bpf(ac, 2500, 5), mix = ac.createGain(), e = env(ac, t, 0.02, d * 0.5, d * 0.45, 0.25 * g);
    o.connect(f1).connect(mix); o.connect(f2).connect(mix); mix.connect(e).connect(out); o.start(t); o.stop(t + d + 0.1);
  },
  // the egg song: buk buk buk buk ba-GAWK
  eggSong(p) { SFX.cluck(p, 4, false, 1.1); SFX.bawk(p, 0.75, 1.1); },
  // a cow: a deep "mmm-OOO" (the mouth opens on the vowel)
  moo(p, g = 1) {
    const r = au(); if (!r || far(p, 90)) return; const ac = r.ctx, out = place(ac, r.out, p, 4), t = ac.currentTime + 0.02 + camD(p.x, p.z) / 343, d = rnd(1.3, 1.9);
    const o = ac.createOscillator(); o.type = 'sawtooth'; const f0 = rnd(105, 125);
    o.frequency.setValueAtTime(f0 * 0.9, t); o.frequency.linearRampToValueAtTime(f0 * 1.15, t + d * 0.3); o.frequency.linearRampToValueAtTime(f0, t + d * 0.7); o.frequency.exponentialRampToValueAtTime(f0 * 0.75, t + d);
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 3; lp.frequency.setValueAtTime(260, t); lp.frequency.linearRampToValueAtTime(950, t + d * 0.35); lp.frequency.linearRampToValueAtTime(600, t + d);
    const f2 = bpf(ac, 700, 4), mix = ac.createGain(); mix.gain.value = 1;
    const e = env(ac, t, 0.15, d * 0.6, d * 0.3, 0.6 * g);
    o.connect(lp).connect(mix); o.connect(f2).connect(mix); mix.connect(e).connect(out); o.start(t); o.stop(t + d + 0.2);
  },
  // songbirds: quick bright chirps (an alarm when they go up)
  chirp(p, n = 3, g = 1) {
    const r = au(); if (!r || far(p, 45)) return; const ac = r.ctx, out = place(ac, r.out, p, 2); let t = ac.currentTime + 0.02;
    for (let i = 0; i < n; i++) { const f = rnd(3200, 4600), d = rnd(0.04, 0.08), o = ac.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * rnd(1.2, 1.5), t + d * 0.5); o.frequency.exponentialRampToValueAtTime(f * 0.9, t + d);
      const e = env(ac, t, 0.004, d * 0.5, d * 0.5, 0.12 * g); o.connect(e).connect(out); o.start(t); o.stop(t + d + 0.03); t += rnd(0.06, 0.16); }
  },
  // wings: a burst of feathered flaps
  flap(p, dur = 0.8, g = 1) {
    if (PETS.ANSND && PETS.ANSND.flutter) { try { PETS.ANSND.flutter(p, dur, g); return; } catch { } }
    const r = au(); if (!r || far(p, 40)) return; const ac = r.ctx, out = place(ac, r.out, p, 1.5); let t = ac.currentTime + 0.02; const n = Math.round(dur * 14);
    for (let i = 0; i < n; i++) { const s = noiseSrc(ac, t, 0.05), b = bpf(ac, rnd(500, 900), 1), e = env(ac, t, 0.005, 0.01, 0.04, 0.3 * g * (1 - i / n * 0.6)); s.connect(b).connect(e).connect(out); t += 1 / 14; }
  },
  // a parrot's raw squawk
  squawk(p, g = 1) {
    const r = au(); if (!r || far(p, 60)) return; const ac = r.ctx, out = place(ac, r.out, p, 2.5), t = ac.currentTime + 0.02, d = rnd(0.25, 0.4);
    const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(900, t); o.frequency.linearRampToValueAtTime(1350, t + d * 0.3); o.frequency.exponentialRampToValueAtTime(700, t + d);
    const am = ac.createGain(); am.gain.value = 0.6; const lfo = ac.createOscillator(); lfo.frequency.value = 70; const lg = ac.createGain(); lg.gain.value = 0.4; lfo.connect(lg).connect(am.gain);
    const f1 = bpf(ac, 1600, 3), f2 = bpf(ac, 3000, 4), mix = ac.createGain(), e = env(ac, t, 0.01, d * 0.6, d * 0.35, 0.4 * g);
    o.connect(am); am.connect(f1).connect(mix); am.connect(f2).connect(mix); mix.connect(e).connect(out); o.start(t); lfo.start(t); o.stop(t + d + 0.1); lfo.stop(t + d + 0.1);
  },
  // a wolf whistle (you, or the parrot doing you)
  whistle(p, g = 1, k = 1) {
    const r = au(); if (!r) return; const ac = r.ctx, out = place(ac, r.out, p, 2), t = ac.currentTime + 0.02;
    for (const [a, b, c, t0, d] of [[1300, 2500, 2400, 0, 0.28], [1400, 2700, 1200, 0.38, 0.5]]) { const o = ac.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(a * k, t + t0); o.frequency.exponentialRampToValueAtTime(b * k, t + t0 + d * 0.45); o.frequency.exponentialRampToValueAtTime(c * k, t + t0 + d);
      const e = env(ac, t + t0, 0.03, d * 0.6, d * 0.3, 0.18 * g); o.connect(e).connect(out); o.start(t + t0); o.stop(t + t0 + d + 0.05); }
  },
  // milk squirting into a bottle / pail
  squirt(p, g = 1) {
    const r = au(); if (!r) return; const ac = r.ctx, out = place(ac, r.out, p, 1), t = ac.currentTime + 0.01, d = rnd(0.12, 0.18);
    const n = noiseSrc(ac, t, d), b = bpf(ac, rnd(2600, 3400), 2.5), e = env(ac, t, 0.01, d * 0.5, d * 0.4, 0.35 * g); n.connect(b).connect(e).connect(out);
    const o = ac.createOscillator(); o.frequency.setValueAtTime(rnd(900, 1300), t); o.frequency.exponentialRampToValueAtTime(600, t + 0.08); const oe = env(ac, t + 0.02, 0.005, 0.02, 0.06, 0.06 * g); o.connect(oe).connect(out); o.start(t); o.stop(t + 0.15);
  },
};

// ============================================================================================================
// MODELS
// ============================================================================================================
// the cats (dog.js's rig at cat size: a flat face, upright ears, a long thin tail, fine legs)
export const CAT_BREEDS = [
  { name: 'ginger tabby', tan: [0.8, 0.46, 0.19], dark: [0.62, 0.32, 0.12], belly: [0.95, 0.83, 0.65], collar: 0x2f6fd0 },
  { name: 'grey tabby', tan: [0.47, 0.47, 0.49], dark: [0.3, 0.3, 0.33], belly: [0.72, 0.72, 0.73], collar: 0xc0392b },
  { name: 'black cat', tan: [0.06, 0.055, 0.06], dark: [0.04, 0.04, 0.045], belly: [0.075, 0.07, 0.075], collar: 0xd4a017 },
  { name: 'tuxedo cat', tan: [0.07, 0.065, 0.07], dark: [0.05, 0.05, 0.055], belly: [0.93, 0.93, 0.91], collar: 0x2e8b57 },
].map((b, i) => ({ sp: 'cat', id: 'cat' + i, ears: 'up', earK: 0.9, saddle: false, muzzle: 0.05, tailR: 0.022, tailL: 0.19, scale: 0.56, legK: 0.95, legR: 0.58, bodyW: 0.72, neckK: 0.62, neckTilt: 0.72, ...b }));
export const CAT_NAMES = ['Whiskers', 'Mittens', 'Luna', 'Oliver', 'Tiger', 'Smokey', 'Cleo', 'Pumpkin', 'Socks', 'Nala', 'Milo', 'Pepper', 'Ginger', 'Shadow', 'Biscuit', 'Misty'];
const COW_BREED = { sp: 'deer', id: 'cow', name: 'cow', ears: 'up', tan: [0.5, 0.33, 0.2], dark: [0.36, 0.23, 0.13], belly: [0.82, 0.72, 0.6], saddle: false, muzzle: 0.15, tailR: 0.018, tailL: 0.115, collar: null, scale: 2.25, legK: 1.16, legR: 1.75, bodyW: 1.45, neckK: 0.85, neckTilt: 0.42 };
const E3 = (rx, ry, rz, x = 0, y = 0, z = 0, s = 10) => new THREE.SphereGeometry(1, s, Math.max(6, s * 0.7 | 0)).scale(rx, ry, rz).translate(x, y, z);
function colGeo(g, rgb, speck = 0.08) {
  g = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const pos = g.attributes.position, n = pos.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const s = 1 - speck / 2 + Math.random() * speck; const c = typeof rgb === 'function' ? rgb(pos.getX(i), pos.getY(i), pos.getZ(i)) : rgb; a[i * 3] = c[0] * s; a[i * 3 + 1] = c[1] * s; a[i * 3 + 2] = c[2] * s; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
const mg = list => mergeGeometries(list);
let VMAT = null; const vmat = () => VMAT ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
let VMATS = null; const vmatS = () => VMATS ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.05 });   // (beaks, eyes, combs: a little shine)

function makeCat(v) {
  const m = new PETS.DogModel(CAT_BREEDS[v % CAT_BREEDS.length], ZA().scene);
  m.root.name = 'pet:cat';
  /* whiskers: fine pale lines either side of the muzzle */
  const wg = []; for (const sd of [1, -1]) for (let i = 0; i < 3; i++) { const c = new THREE.CylinderGeometry(0.0011, 0.0011, 0.11, 3).rotateZ(Math.PI / 2 + sd * (0.12 * (i - 1))).translate(sd * 0.075, -0.012 - i * 0.006, 0.1); wg.push(c); }
  const wm = new THREE.Mesh(mg(wg.map(g => g.toNonIndexed())), new THREE.MeshBasicMaterial({ color: 0xeeeeea, transparent: true, opacity: 0.7 })); m.head.add(wm);
  return m;
}
function makeCow() {
  const m = new PETS.DogModel(COW_BREED, ZA().scene); m.root.name = 'pet:cow';
  const bone = new THREE.MeshStandardMaterial({ color: 0xd9ceb4, roughness: 0.5 }), pink = new THREE.MeshStandardMaterial({ color: 0xd8968c, roughness: 0.55 });
  /* a cow's build on the deer rig: a thick neck, a broad head, short ears out sideways, a tuft on the tail */
  try { if (m.neck.children[0] && m.neck.children[0].isMesh) m.neck.children[0].scale.set(1.6, 1, 1.25); if (m.head.children[0] && m.head.children[0].isMesh) m.head.children[0].scale.set(1.25, 1.05, 1); } catch { }
  for (const er of m.ears) { er.scale.set(0.75, 0.5, 0.9); er.rotation.z = -er.userData.sd * 1.45; }
  { const tuft = new THREE.Mesh(E3(0.022, 0.022, 0.05, 0, 0, -0.12, 8), new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.9 })); m.tail[2].add(tuft); }
  const hg = []; for (const sd of [1, -1]) { const c = new THREE.ConeGeometry(0.015, 0.09, 8).translate(0, 0.035, 0).rotateZ(-sd * 1.1).rotateX(-0.3).translate(sd * 0.04, 0.07, -0.02); hg.push(c.toNonIndexed()); }
  const horns = new THREE.Mesh(mg(hg), bone); horns.castShadow = !mobile(); m.head.add(horns);
  const ug = [E3(0.062, 0.05, 0.075, 0, -0.14, -0.16, 12).toNonIndexed()]; for (const [x, z] of [[0.025, -0.13], [-0.025, -0.13], [0.025, -0.19], [-0.025, -0.19]]) ug.push(new THREE.CylinderGeometry(0.008, 0.007, 0.04, 6).translate(x, -0.2, z).toNonIndexed());
  for (const g of ug) for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const ud = new THREE.Mesh(mg(ug), pink); m.torso.add(ud);
  /* a bell on a leather strap */
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.008, 5, 18).rotateX(0.36 - Math.PI / 2).translate(0, 0.04, 0.03), new THREE.MeshStandardMaterial({ color: 0x3b2414, roughness: 0.7 })); m.neck.add(strap);
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.022, 0.035, 10).translate(0, -0.04, 0.1), new THREE.MeshStandardMaterial({ color: 0xb08a3a, roughness: 0.3, metalness: 0.85 })); m.neck.add(bell);
  return m;
}
// ---- hens (built here: a fluffy body and tail, a head and neck that peck, two wings, two scaly legs)
const HEN_COL = [{ f: [0.55, 0.3, 0.13], d: [0.25, 0.13, 0.06], l: [0.66, 0.4, 0.2] }, { f: [0.95, 0.93, 0.88], d: [0.86, 0.84, 0.8], l: [0.97, 0.96, 0.92] }, { f: [0.07, 0.07, 0.08], d: [0.05, 0.08, 0.07], l: [0.1, 0.1, 0.11] }];
const HENG = [];
function henGeo(v) {
  if (HENG[v]) return HENG[v];
  const c = HEN_COL[v], red = [0.75, 0.08, 0.06], yel = [0.9, 0.68, 0.2], blk = [0.02, 0.02, 0.02];
  const body = mg([colGeo(E3(0.1, 0.105, 0.15, 0, 0.3, 0, 12), c.f), colGeo(E3(0.085, 0.09, 0.08, 0, 0.31, 0.09, 10), c.l), colGeo(E3(0.088, 0.095, 0.085, 0, 0.33, -0.1, 10), c.f),
    ...[-1, 0, 1].map(k => colGeo(E3(0.014, 0.1, 0.06, k * 0.025, 0, 0, 8).rotateX(-0.55).rotateZ(k * 0.2).translate(k * 0.02, 0.42, -0.15), c.d))]);
  const head = mg([colGeo(E3(0.045, 0.08, 0.045, 0, 0.06, 0.02, 10), c.f), colGeo(E3(0.042, 0.045, 0.05, 0, 0.13, 0.05, 10), c.f),
    ...[[0.03, 0.016], [0.05, 0.019], [0.07, 0.015]].map(([z, r]) => colGeo(E3(0.008, r, r, 0, 0.17 + r * 0.4, z, 7), red)),
    colGeo(E3(0.009, 0.02, 0.012, 0.009, 0.085, 0.09, 6), red), colGeo(E3(0.009, 0.02, 0.012, -0.009, 0.085, 0.09, 6), red),
    colGeo(new THREE.ConeGeometry(0.012, 0.035, 7).rotateX(Math.PI / 2).translate(0, 0.122, 0.11), yel), colGeo(E3(0.008, 0.008, 0.008, 0.034, 0.14, 0.075, 6), blk), colGeo(E3(0.008, 0.008, 0.008, -0.034, 0.14, 0.075, 6), blk)]);
  const wing = mg([colGeo(E3(0.022, 0.065, 0.12, 0, -0.03, -0.05, 9), (x, y) => y < -0.05 ? c.d : c.f)]);
  const leg = mg([colGeo(E3(0.034, 0.05, 0.042, 0, 0.0, 0, 8), c.f), colGeo(new THREE.CylinderGeometry(0.008, 0.009, 0.2, 6).translate(0, -0.11, 0), yel),
    ...[-0.45, 0, 0.45].map(a => colGeo(new THREE.BoxGeometry(0.007, 0.006, 0.055).translate(0, 0, 0.026).rotateY(a).translate(0, -0.205, 0), yel)), colGeo(new THREE.BoxGeometry(0.006, 0.006, 0.03).translate(0, -0.205, -0.015), yel)]);
  return HENG[v] = { body, head, wing, leg };
}
function makeHen(v) {
  const G = henGeo(v % 3), root = new THREE.Group(), lo = mobile(), M = vmat();
  const mk = (geo, par, mat = M) => { const m = new THREE.Mesh(geo, mat); m.castShadow = !lo; par.add(m); return m; };
  const bodyG = new THREE.Group(); root.add(bodyG); mk(G.body, bodyG);
  const head = new THREE.Group(); head.position.set(0, 0.36, 0.1); bodyG.add(head); mk(G.head, head, vmatS());
  const wings = [1, -1].map(sd => { const w = new THREE.Group(); w.position.set(sd * 0.095, 0.34, 0.03); bodyG.add(w); mk(G.wing, w); w.userData.sd = sd; return w; });
  const legs = [1, -1].map(sd => { const l = new THREE.Group(); l.position.set(sd * 0.04, 0.215, 0.0); root.add(l); mk(G.leg, l); return l; });
  root.name = 'pet:hen';
  const H = { root, bodyG, head, wings, legs, ph: Math.random() * 6, peck: 0, flapK: 0, t: Math.random() * 9,
    animate(dt, a) {
      H.t += dt; const v = a.speed || 0, walking = v > 0.05;
      H.ph += dt * (walking ? 4 + v * 5 : 0);
      const sw = walking ? Math.sin(H.ph) * clamp(v * 1.4, 0, 0.8) : 0;
      legs[0].rotation.x = sw; legs[1].rotation.x = -sw;
      bodyG.position.y = walking ? Math.abs(Math.cos(H.ph)) * 0.012 : 0; bodyG.rotation.z = walking ? Math.sin(H.ph) * 0.06 : 0;
      H.peck = lerp(H.peck, a.peck ? 1 : 0, dampK(a.peck ? 14 : 6, dt));
      const pump = walking ? Math.sin(H.ph * 2) * 0.025 : 0;
      head.position.z = 0.1 + pump; head.rotation.x = H.peck * 1.15 + (a.alert ? -0.2 : 0); head.rotation.y = a.look || 0;
      bodyG.rotation.x = H.peck * 0.25 - (a.flap ? 0.25 : 0);
      H.flapK = lerp(H.flapK, a.flap ? 1 : 0, dampK(8, dt));
      for (const w of wings) { const sd = w.userData.sd; w.rotation.z = sd * H.flapK * (0.4 + Math.sin(H.t * 26) * 0.9); w.rotation.x = -H.flapK * 0.3; }
      root.position.y = (a.y || 0) + (a.flap ? Math.abs(Math.sin(H.t * 8)) * 0.18 : 0);
    },
    dispose() { root.parent && root.parent.remove(root); },
  };
  ZA().scene.add(root);
  return H;
}
// ---- the parrot (a scarlet macaw: red, a yellow band and blue on the wings, a long red-and-blue tail, a white face)
function makeParrot() {
  const red = [0.82, 0.08, 0.06], yel = [0.98, 0.78, 0.1], blu = [0.1, 0.3, 0.85], wht = [0.95, 0.93, 0.9], bone = [0.92, 0.88, 0.8], blk = [0.04, 0.04, 0.04];
  const root = new THREE.Group(), lo = mobile(), M = vmat(), MS = vmatS();
  const mk = (geo, par, mat = M) => { const m = new THREE.Mesh(geo, mat); m.castShadow = !lo; par.add(m); return m; };
  const body = mg([colGeo(E3(0.065, 0.12, 0.07, 0, 0.13, 0, 12).rotateX(0.22), red), colGeo(E3(0.03, 0.24, 0.012, 0, -0.1, -0.09, 8).rotateX(0.32), (x, y) => y < -0.08 ? blu : red),
    ...[1, -1].map(sd => colGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 5).translate(sd * 0.025, 0.02, 0.02), [0.3, 0.3, 0.32]))]);
  mk(body, root);
  const head = new THREE.Group(); head.position.set(0, 0.24, 0.03); root.add(head);
  mk(mg([colGeo(E3(0.05, 0.055, 0.058, 0, 0.035, 0.0, 12), red), colGeo(E3(0.022, 0.028, 0.02, 0.034, 0.03, 0.03, 8), wht), colGeo(E3(0.022, 0.028, 0.02, -0.034, 0.03, 0.03, 8), wht),
    colGeo(E3(0.007, 0.007, 0.007, 0.042, 0.04, 0.035, 6), blk), colGeo(E3(0.007, 0.007, 0.007, -0.042, 0.04, 0.035, 6), blk),
    colGeo(new THREE.ConeGeometry(0.02, 0.06, 8).rotateX(Math.PI / 2 + 0.75).translate(0, 0.02, 0.07), bone)]), head, MS);
  const jaw = new THREE.Group(); jaw.position.set(0, 0.005, 0.045); head.add(jaw);
  mk(colGeo(new THREE.ConeGeometry(0.014, 0.03, 7).rotateX(Math.PI / 2 - 0.3).translate(0, -0.006, 0.015), blk), jaw, MS);
  const wings = [1, -1].map(sd => { const w = new THREE.Group(); w.position.set(sd * 0.06, 0.18, 0.0); root.add(w); mk(colGeo(E3(0.022, 0.12, 0.06, 0, -0.06, -0.02, 9).rotateX(0.25), (x, y) => y > -0.02 ? red : y > -0.08 ? yel : blu), w); w.userData.sd = sd; return w; });
  root.name = 'pet:parrot';
  const Pq = { root, head, jaw, wings, t: 0, talk: 0, flap: 0, tilt: 0, tiltT: 2,
    animate(dt) {
      Pq.t += dt; Pq.talk = Math.max(0, Pq.talk - dt); Pq.flap = Math.max(0, Pq.flap - dt);
      if ((Pq.tiltT -= dt) <= 0) { Pq.tiltT = rnd(1.2, 4); Pq.tilt = rnd(-0.6, 0.6); }
      head.rotation.z = lerp(head.rotation.z, Pq.tilt, dampK(6, dt)); head.rotation.y = lerp(head.rotation.y, Pq.tilt * 0.8, dampK(4, dt));
      head.rotation.x = Pq.talk > 0 ? Math.sin(Pq.t * 18) * 0.15 : Math.sin(Pq.t * 0.7) * 0.05;
      jaw.rotation.x = Pq.talk > 0 ? 0.25 + Math.sin(Pq.t * 30) * 0.2 : 0;
      for (const w of wings) { const sd = w.userData.sd; w.rotation.z = sd * (Pq.flap > 0 ? 0.5 + Math.sin(Pq.t * 22) * 0.6 : 0); }
    },
  };
  ZA().scene.add(root);
  return Pq;
}

// ============================================================================================================
// THE ANIMALS (entities). Host: simulated. Client: drawn from the host's messages.
// e: { id, kind: 'cat'|'hen'|'cow', v (variant), key (save key), x, z, y, yaw, v, pose, st, holder, owner, name, ... }
// ============================================================================================================
const KC = { cat: 1, hen: 2, cow: 3 }, CK = { 1: 'cat', 2: 'hen', 3: 'cow' };
const POSES = ['stand', 'sit', 'lie', 'down'];
let nextId = 1;
function newEnt(kind, v, x, z, y, o = {}) {
  const e = { id: o.id ?? nextId++, kind, var: v, key: o.key || null, x, z, y, gy: y, yaw: o.yaw ?? Math.random() * 6.28, v: 0, turn: 0, kx: 0, kz: 0, stuckT: 0, lastX: x, lastZ: z,
    pose: 'stand', st: 'idle', t: 0, holder: 0, owner: 0, fol: false, name: o.name || '', m: null, flags: 0, sn: 0, sk: 0, snSeen: 0, growl: 0, sniff: 0, rest: 0, happy: 0.55, look: null,
    tx: x, tz: z, ty: y, tyaw: 0, tv: 0, ...o };
  PETS.ents.set(e.id, e); return e;
}
function dropEnt(e) { if (e.m) { try { e.m.dispose(); } catch { } e.m = null; } if (e.purr) { e.purr.stop(0.2); e.purr = null; } if (e.box) { e.box.off = true; } PETS.ents.delete(e.id); }
function clearEnts() { for (const e of [...PETS.ents.values()]) dropEnt(e); }
// the run save: G.stats.pets
export function saved() { const G = ZA() && ZA().G; if (!G) return {}; G.stats ||= {}; let s = G.stats.pets; if (!s || typeof s !== 'object') s = G.stats.pets = {}; s.own ||= {}; s.nm ||= {}; s.eggs ||= {}; return s; }
function remember(e) {
  if (isClient() || !e.key) return; const s = saved();
  if (e.name) s.nm[e.key] = e.name; else delete s.nm[e.key];
  if (e.kind === 'cat' && e.owner && e.owner === myId()) s.own[e.key] = { fol: e.fol ? 1 : 0 }; else delete s.own[e.key];
}
// play a sound here and (host) tell everybody: k 1 meow, 2 hiss, 3 cluck, 4 alarm, 5 moo, 6 egg song, 7 flap, 8 short mew
function snd(e, k) {
  const p = { x: e.x, y: e.y + (e.kind === 'cow' ? 1.4 : 0.3), z: e.z };
  if (k === 1) SFX.meow(p); else if (k === 8) SFX.meow(p, 0.8, 1); else if (k === 2) SFX.hiss(p); else if (k === 3) SFX.cluck(p, 2 + (Math.random() * 3 | 0)); else if (k === 4) { SFX.cluck(p, 5, true); SFX.flap(p, 0.7, 0.8); }
  else if (k === 5) SFX.moo(p); else if (k === 6) SFX.eggSong(p); else if (k === 7) SFX.flap(p, 0.6, 0.7);
  if (!isClient()) { e.sn = (e.sn + 1) % 250; e.sk = k; e.snSeen = e.sn; }
}

// ---- where things go in a house
function houseFurn(H, kinds) { const W = ZA().world; return (W.furn || []).filter(r => r.house === H && kinds.includes(r.kind)); }
function bedSpot(r) {   // on top of the bed / sofa seat, and a floor point beside it to jump from
  const s = Math.sin(r.yaw), c = Math.cos(r.yaw), W = ZA().world;
  if (r.kind === 'bed') {
    const on = { x: r.x - s * 0.55, z: r.z - c * 0.55, y: 0.62 };
    if (r._floor) return { on, floor: r._floor };
    for (const k of [0.35, 0.6, 0.9]) for (const sd of [1, -1]) { const fx = on.x + c * sd * ((r.w || 1.8) / 2 + k), fz = on.z - s * sd * ((r.w || 1.8) / 2 + k); if (W.walkable(fx, fz)) return { on, floor: r._floor = { x: fx, z: fz } }; }
    return { on, floor: r._floor = walkNear(r.x - s * ((r.l || 2) / 2 + 0.3), r.z - c * ((r.l || 2) / 2 + 0.3)) };
  }
  if (!r._floor) { const fx = r.x + s * 0.65, fz = r.z + c * 0.65; r._floor = W.walkable(fx, fz) ? { x: fx, z: fz } : walkNear(fx, fz); }
  return { on: { x: r.x - s * 0.08, z: r.z - c * 0.08, y: (r.y || 0.48) + 0.03 }, floor: r._floor };
}
function walkNear(x, z) { const W = ZA().world; if (W.walkable(x, z)) return { x, z }; for (let R = 0.25; R <= 2; R += 0.25) for (let k = 0; k < 12; k++) { const a = k / 12 * 6.283, qx = x + Math.cos(a) * R, qz = z + Math.sin(a) * R; if (W.walkable(qx, qz)) return { x: qx, z: qz }; } return { x, z }; }
function houseSpot(H, R = Math.random) {   // a free place on the floor of this house
  const W = ZA().world, L = houseFurn(H, ['bed', 'sofa', 'chair', 'table', 'sink', 'stove', 'lamp']);
  for (let i = 0; i < 12; i++) {
    const r = L[Math.floor(R() * L.length)]; if (!r) break;
    const a = R() * 6.28, d = 0.6 + R() * 1.0, x = r.x + Math.sin(a) * d, z = r.z + Math.cos(a) * d;
    if (W.walkable(x, z) && W.houseAt && W.houseAt(x, z, 0.5) === H) return { x, z };
  }
  return { x: H.x, z: H.z };
}

// ---------------------------------------------------------------- a new run: who lives where
let curWorld = null, runSeen = null, built = false;
function setupRun() {
  clearEnts(); nextId = 1;
  const z = ZA(), W = z.world, G = z.G, m = mapId();
  for (const c of PETS.coops) { c.eggs = 0; c.layT = rnd(30, 70); }
  if (isClient()) return;   // (the host's game says who's where)
  const s = saved();
  for (const c of PETS.coops) c.eggs = clamp((s.eggs[c.key] | 0), 0, 6);
  if (m === 'maple') {
    // the cats: two homes (kept for the run)
    let homes = (W.houses || []).filter(H => H.sid && houseFurn(H, ['bed', 'sofa']).length);
    const start = (z.MAPINFO && z.MAPINFO.start) || { x: z.P.s.pos.x, z: z.P.s.pos.z };
    homes.sort((a, b) => Math.hypot(a.x - start.x, a.z - start.z) - Math.hypot(b.x - start.x, b.z - start.z));
    let ids = Array.isArray(s.catH) ? s.catH : null;
    if (!ids) { const near = homes.slice(0, 6); ids = []; while (ids.length < 2 && near.length) { const H = near.splice(Math.floor(Math.random() * near.length), 1)[0]; ids.push(H.id); } s.catH = ids; s.catV = ids.map(() => Math.random() * 4 | 0); s.catN = ids.map(() => pick(CAT_NAMES)); }
    ids.forEach((hid, i) => {
      const H = homes.find(h => h.id === hid); if (!H) return;
      const key = 'cat:' + hid, beds = houseFurn(H, ['bed', 'sofa']), r = pick(beds), bs = bedSpot(r);
      const e = newEnt('cat', (s.catV && s.catV[i]) | 0, bs.on.x, bs.on.z, bs.on.y, { key, H, tag: (s.catN && s.catN[i]) || pick(CAT_NAMES), name: s.nm[key] || '' });
      e.st = 'sleep'; e.onF = r; e.pose = 'lie'; e.t = rnd(0, 30); e.sleepFor = rnd(40, 120); e.trust = 0.4;
      const own = s.own[key];
      if (own) { e.owner = myId(); e.trust = 1; e.fol = !!own.fol; if (e.fol) { const P = z.P; placeNear(e, P.s.pos.x, P.s.pos.z, P.s.gy || 0); e.st = 'follow'; e.onF = null; e.pose = 'stand'; } }
    });
    // the hens round the coop
    const C0 = PETS.coops.find(c => c.hens); if (C0) for (let i = 0; i < (mobile() ? 4 : 5); i++) { const a = i * 1.3, x = C0.yard.x + Math.sin(a) * 1.5, zz = C0.yard.z + Math.cos(a) * 1.5; const e = newEnt('hen', i % 3, x, zz, W.groundY(x, zz, 0), { key: 'hen:' + i, coop: C0, name: s.nm['hen:' + i] || '' }); e.st = 'peck'; }
  }
  if (m === 'jungle' && PETS.cowHome) { const h = PETS.cowHome; const e = newEnt('cow', 0, h.x, h.z, W.groundY(h.x, h.z, 0), { key: 'cow', home: h, name: s.nm.cow || '' }); e.st = 'graze'; e.dryT = 0; }
}
function placeNear(e, x, z, gy, r = 1.2) {
  const W = ZA().world;
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2 + Math.PI, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r; if (W.walkable(px, pz) && seeLine(x, gy + 0.4, z, px, gy + 0.4, pz)) { e.x = px; e.z = pz; e.y = e.gy = W.groundY(px, pz, gy + 0.3); e.lastX = px; e.lastZ = pz; return; } }
  e.x = x; e.z = z; e.y = e.gy = gy;
}

// ---------------------------------------------------------------- the host's brains
function fleeGoal(e, from, dist = 8) {
  const W = ZA().world, a = Math.atan2(e.x - from.x, e.z - from.z);
  for (const off of [0, 0.6, -0.6, 1.2, -1.2, 2, -2]) { const x = e.x + Math.sin(a + off) * dist, z = e.z + Math.cos(a + off) * dist; if (W.walkable(x, z)) return { x, z }; }
  return null;
}
function hopTo(e, x, z, y, onF) { e.hop = { fx: e.x, fz: e.z, fy: e.y, tx: x, tz: z, ty: y, t: 0 }; e.yaw = Math.atan2(x - e.x, z - e.z); e.onF = onF || null; }
function catAI(e, dt, L) {
  const z = ZA(), W = z.world, G = z.G;
  e.t += dt; e.petT = Math.max(0, (e.petT || 0) - dt); e.eatT = Math.max(0, (e.eatT || 0) - dt); e.hissCD = (e.hissCD || 0) - dt; e.meowCD = (e.meowCD ?? rnd(20, 50)) - dt;
  let goal = null, speed = 0, pose = 'stand'; e.look = null; e.growl = 0; e.rest = 0; e.sniff = 0; e.happy = 0.6; e.purring = false; e.scared = false;
  if (e.hop) {   // jumping up onto / down off the furniture
    const h = e.hop; h.t += dt * 2.6; const k = Math.min(1, h.t); e.x = lerp(h.fx, h.tx, k); e.z = lerp(h.fz, h.tz, k); e.y = lerp(h.fy, h.ty, k) + Math.sin(Math.PI * k) * 0.35; e.v = 0;
    if (k >= 1) { e.hop = null; e.y = h.ty; e.lastX = e.x; e.lastZ = e.z; } return { goal: null, speed: 0, pose: 'stand', raw: true };
  }
  // the dead: hiss (warn), bolt when they come close
  const dz = nearestDead(e.x, e.z, 13);
  const sees = dz && (dz.d < 8.5 || seeLine(e.x, e.y + 0.3, e.z, dz.u.s.pos.x, (dz.u.s.gy || 0) + 0.9, dz.u.s.pos.z));
  if (sees && e.st !== 'flee' && e.eatT <= 0) {
    if (dz.d < 4.2) { e.st = 'flee'; e.t = 0; e.from = { x: dz.u.s.pos.x, z: dz.u.s.pos.z }; e.goal = null; snd(e, 1); }
    else if (e.st !== 'hiss') { e.st = 'hiss'; e.t = 0; e.hissCD = 0; }
  }
  const owner = e.owner ? playerById(e.owner) : null;
  const npl = nearestP(e.x, e.z, L);
  if (e.onF && e.st !== 'sleep' && e.st !== 'hiss' && e.petT <= 0) {   // on the bed / sofa and wants to go somewhere: down first
    if (e.st === 'flee' || e.st === 'follow' || e.st === 'rub' || e.st === 'wander' || e.st === 'gobed') { const bs = bedSpot(e.onF); hopTo(e, bs.floor.x, bs.floor.z, W.groundY(bs.floor.x, bs.floor.z, 0), null); return { goal: null, speed: 0, pose: 'stand', raw: true }; }
  }
  if (e.petT > 0) { pose = e.onF ? 'lie' : 'sit'; e.happy = 1; e.purring = true; e.rest = 0.3; e.look = e.petBy ? { x: e.petBy.x, y: e.y + 1.2, z: e.petBy.z } : null; return { goal, speed, pose }; }
  if (e.eatT > 0) { e.sniff = 1; e.happy = 0.9; return { goal, speed, pose: 'stand' }; }
  switch (e.st) {
    case 'sleep': {
      pose = 'lie'; e.rest = 1; e.happy = 0.7;
      if (npl && npl.d < 1.6 && e.t > 6 && Math.random() < dt * 0.08) { e.st = 'sit'; e.t = 0; }
      if (e.t > (e.sleepFor || 60)) { e.st = owner && e.fol ? 'follow' : 'wander'; e.t = 0; if (e.meowCD < 0) { snd(e, 8); e.meowCD = rnd(25, 60); } }
      if (owner && e.fol && Math.hypot(owner.pos.x - e.x, owner.pos.z - e.z) > 5) { e.st = 'follow'; e.t = 0; }
      break;
    }
    case 'sit': {   // awake on the spot, watching; grooming
      pose = e.onF ? 'lie' : 'sit'; e.look = npl && npl.d < 6 ? { x: npl.q.pos.x, y: npl.q.gy + 1.4, z: npl.q.pos.z } : null; e.sniff = Math.sin(e.t * 1.7) > 0.6 ? 0.6 : 0;
      if (e.t > rnd(5, 9)) { e.t = 0; const r = Math.random(); e.st = owner && e.fol ? 'follow' : npl && npl.d < 7 && (e.trust || 0) > 0.3 && r < 0.45 ? 'rub' : r < 0.7 ? 'wander' : 'gobed'; }
      break;
    }
    case 'wander': {
      if (!e.goal || e.t > 14) { e.goal = e.H ? houseSpot(e.H) : { x: e.x + rnd(-4, 4), z: e.z + rnd(-4, 4) }; e.t = 0; }
      goal = e.goal; speed = 0.75; e.happy = 0.6;
      if (Math.hypot(goal.x - e.x, goal.z - e.z) < 0.35 || e.stuckT > 1.5) { e.goal = null; e.st = 'sit'; e.t = 0; }
      if (owner && e.fol) e.st = 'follow';
      break;
    }
    case 'gobed': {
      if (!e.bed) { const L2 = e.H ? houseFurn(e.H, ['bed', 'sofa']) : []; e.bed = L2.length ? pick(L2) : null; if (!e.bed) { e.st = 'wander'; break; } }
      const bs = bedSpot(e.bed); goal = bs.floor; speed = 0.8;
      if (Math.hypot(goal.x - e.x, goal.z - e.z) < 0.35 || (e.t > 10 && Math.hypot(goal.x - e.x, goal.z - e.z) < 1.2)) { hopTo(e, bs.on.x, bs.on.z, bs.on.y, e.bed); e.bed = null; e.st = 'sleep'; e.t = 0; e.sleepFor = rnd(40, 140); }
      else if (e.t > 18) { e.bed = null; e.st = 'wander'; e.t = 0; }
      break;
    }
    case 'rub': {   // round your legs, purring, tail up
      const q = npl && npl.d < 9 ? npl.q : null; if (!q || e.t > 11) { e.st = owner && e.fol ? 'follow' : 'sit'; e.t = 0; break; }
      e.happy = 1; e.purring = true;
      const d = Math.hypot(q.pos.x - e.x, q.pos.z - e.z);
      if (d > 0.9) { goal = { x: q.pos.x, z: q.pos.z }; speed = 1.3; e.rubA = Math.atan2(e.x - q.pos.x, e.z - q.pos.z); }
      else {   // circle the feet: a weave in and out
        e.rubA = (e.rubA || 0) + dt * 1.5; const r = 0.36 + Math.sin(e.t * 3) * 0.05, tx = q.pos.x + Math.sin(e.rubA) * r, tz = q.pos.z + Math.cos(e.rubA) * r;
        const ny = Math.atan2(tx - e.x, tz - e.z); e.yaw = wrapPi(e.yaw + wrapPi(ny - e.yaw) * dampK(8, dt));
        const p = { x: lerp(e.x, tx, dampK(4, dt)), z: lerp(e.z, tz, dampK(4, dt)), gy: e.y }; W.collide(p, 0.1); e.v = Math.hypot(p.x - e.x, p.z - e.z) / Math.max(dt, 1e-3); e.x = p.x; e.z = p.z; e.y = W.groundY(e.x, e.z, e.y + 0.3);
        if (e.meowCD < 0) { snd(e, 8); e.meowCD = rnd(8, 20); }
        return { goal: null, speed: 0, pose: 'stand', raw: true };
      }
      break;
    }
    case 'hiss': {
      e.growl = 1; e.scared = false; e.happy = 0.1;
      if (dz) { e.look = { x: dz.u.s.pos.x, y: (dz.u.s.gy || 0) + 1, z: dz.u.s.pos.z }; const ty = Math.atan2(dz.u.s.pos.x - e.x, dz.u.s.pos.z - e.z); e.yaw = wrapPi(e.yaw + wrapPi(ty - e.yaw) * dampK(5, dt)); }
      if (e.hissCD <= 0 && dz) { snd(e, 2); e.hissCD = rnd(2.2, 3.4); e.hissed = (e.hissed || 0) + 1; }
      pose = e.onF ? 'lie' : 'stand';
      if (!sees && e.t > 3) { e.st = owner && e.fol ? 'follow' : 'wander'; e.t = 0; }
      break;
    }
    case 'flee': {
      e.scared = true; e.growl = 0.5; speed = 4.6;
      if (!e.goal || Math.hypot(e.goal.x - e.x, e.goal.z - e.z) < 0.8 || e.stuckT > 0.6) { const fr = dz ? dz.u.s.pos : e.from || { x: e.x + 1, z: e.z }; e.goal = (owner && e.fol && Math.hypot(owner.pos.x - fr.x, owner.pos.z - fr.z) > 3) ? { x: owner.pos.x, z: owner.pos.z } : fleeGoal(e, fr, 7); }
      goal = e.goal;
      if (e.t > 3.5 && (!dz || dz.d > 7)) { e.st = 'hiss'; e.t = 0; }
      break;
    }
    case 'follow': {
      if (!owner || !e.fol) { e.st = 'wander'; break; }
      const d = Math.hypot(owner.pos.x - e.x, owner.pos.z - e.z);
      if (d > 40 && !owner.car) { teleportNear(e, owner); break; }
      if (d > 2.2) { const a = owner.yaw + Math.PI + 0.6, gx = owner.pos.x + Math.sin(a) * 1.1, gz = owner.pos.z + Math.cos(a) * 1.1; goal = { x: gx, z: gz }; speed = d > 7 ? 4.4 : d > 4 ? 2.6 : 1.2; }
      else { pose = (owner.u.s.speed || 0) < 0.3 && e.t > 4 ? 'sit' : 'stand'; e.look = { x: owner.pos.x, y: owner.gy + 1.5, z: owner.pos.z }; if (e.t > 12 && Math.random() < dt * 0.15) { e.st = 'rub'; e.t = 0; } }
      break;
    }
    default: e.st = 'wander';
  }
  if (e.meowCD < 0 && npl && npl.d < 8 && e.st !== 'sleep' && e.st !== 'hiss') { snd(e, Math.random() < 0.5 ? 1 : 8); e.meowCD = rnd(25, 70); }
  return { goal, speed, pose };
}
function teleportNear(e, q) {
  const W = ZA().world;
  for (let i = 0; i < 10; i++) { const a = q.yaw + Math.PI + rnd(-1, 1), d = rnd(3, 6), x = q.pos.x + Math.sin(a) * d, z = q.pos.z + Math.cos(a) * d;
    if (!W.walkable(x, z)) continue; const y = W.groundY(x, z, q.gy + 0.3); if (Math.abs(y - q.gy) > 1) continue; e.x = x; e.z = z; e.y = e.gy = y; e.lastX = x; e.lastZ = z; e.path = null; e.onF = null; return; }
}
function stepSimple(e, dt, goal, speed, r = 0.12) {   // the hens: turn, walk, slide along walls
  const W = ZA().world; let want = 0;
  if (goal) { const dx = goal.x - e.x, dz = goal.z - e.z, gd = Math.hypot(dx, dz); if (gd > 0.08) { const ty = Math.atan2(dx, dz), dy = wrapPi(ty - e.yaw), tr = clamp(dy, -6 * dt, 6 * dt); e.yaw = wrapPi(e.yaw + tr); want = speed * clamp(1 - Math.abs(dy) / 2, 0.2, 1) * clamp(gd * 2, 0.3, 1); } }
  e.v = lerp(e.v, want, dampK(want > e.v ? 5 : 8, dt));
  const ox = e.x, oz = e.z; e.x += Math.sin(e.yaw) * e.v * dt; e.z += Math.cos(e.yaw) * e.v * dt;
  const p = { x: e.x, z: e.z, gy: e.y }; W.collide(p, r); e.x = p.x; e.z = p.z; e.y = W.groundY(e.x, e.z, e.y + 0.3);
  const prog = Math.hypot(e.x - ox, e.z - oz); if (goal && want > 0.3 && prog < want * dt * 0.3) e.stuckT += dt; else e.stuckT = Math.max(0, e.stuckT - dt);
}
function henAI(e, dt, L) {
  const z = ZA(), G = z.G, Cp = e.coop; e.t += dt; e.peckT = (e.peckT || 0) - dt;
  const night = G.hour < 6.3 || G.hour > 19.7;
  let goal = null, speed = 0; e.flapping = false; e.alert = false; e.pecking = false;
  if (night && e.st !== 'flee') { if (!e.inside) { goal = Cp.door; speed = 0.9; if (Math.hypot(goal.x - e.x, goal.z - e.z) < 0.35 || e.stuckT > 3) { e.inside = true; e.x = Cp.door.x; e.z = Cp.door.z; } } stepSimple(e, dt, e.inside ? null : goal, speed); return; }
  if (!night && e.inside) { e.inside = false; e.x = Cp.door.x; e.z = Cp.door.z; e.yaw = Cp.yaw; e.st = 'peck'; }
  // frightened: the dead, a car, somebody running at them (or right on top of them)
  const dz = nearestDead(e.x, e.z, 8.5); let scare = dz ? dz.u.s.pos : null;
  for (const q of L) { const d = Math.hypot(q.pos.x - e.x, q.pos.z - e.z); if (d < (q.car ? 10 : q.run ? 3.2 : 0.75)) scare = q.pos; }
  const lz = loudNear(e.x, e.z, 25, 40); if (lz) scare = lz;
  if (scare && (e.st !== 'flee' || e.t > 1.2)) { if (e.st !== 'flee') { snd(e, 4); } e.st = 'flee'; e.t = 0; e.goal = fleeGoal(e, scare, 5); }
  if (e.st === 'flee') { e.flapping = e.t < 1.4; e.alert = true; goal = e.goal; speed = e.flapping ? 3.6 : 2; if (!goal || e.t > 3.5 || Math.hypot(goal.x - e.x, goal.z - e.z) < 0.4) { e.st = 'peck'; e.t = 0; e.goal = null; } }
  else {
    // pecking about the yard, never far from the coop
    if (!e.goal && e.peckT <= 0) { if (Math.random() < 0.45) { const a = Math.random() * 6.28, d = rnd(0.5, 4.5), x = Cp.yard.x + Math.sin(a) * d, zz = Cp.yard.z + Math.cos(a) * d; if (ZA().world.walkable(x, zz)) e.goal = { x, z: zz }; } e.peckT = rnd(1.5, 5); }
    if (e.goal) { goal = e.goal; speed = 0.45; if (Math.hypot(goal.x - e.x, goal.z - e.z) < 0.2 || e.stuckT > 1.5) e.goal = null; }
    else { e.pecking = Math.sin(e.t * 5 + e.id) > 0.35; if (Math.random() < dt * 0.06) snd(e, 3); }
  }
  stepSimple(e, dt, goal, speed);
}
function cowAI(e, dt, L) {
  const z = ZA(), H = e.home; e.t += dt; e.mooCD = (e.mooCD ?? rnd(10, 40)) - dt; e.busyT = Math.max(0, (e.busyT || 0) - dt);
  let goal = null, speed = 0; e.sniff = 0; e.look = null; e.alert = 0;
  const dz = nearestDead(e.x, e.z, 11);
  if (dz && e.st !== 'flee') { e.st = 'flee'; e.t = 0; e.goal = fleeGoal(e, dz.u.s.pos, 12); snd(e, 5); }
  if (e.busyT > 0) { const q = nearestP(e.x, e.z, L); e.look = q ? { x: q.q.pos.x, y: q.q.gy + 1, z: q.q.pos.z } : null; return { goal: null, speed: 0, pose: 'stand' }; }
  if (e.st === 'flee') { e.alert = 1; goal = e.goal; speed = 3.4; if (!goal || e.t > 6 || e.stuckT > 1) { if (!dz || dz.d > 16) { e.st = 'graze'; e.t = 0; e.goal = null; } else e.goal = fleeGoal(e, dz.u.s.pos, 12); } }
  else {
    e.wanderT = (e.wanderT ?? 0) - dt;
    if (e.wanderT <= 0) { e.wanderT = rnd(6, 16); if (Math.random() < 0.5) { const a = Math.random() * 6.28, d = rnd(1, 6), x = H.x + Math.sin(a) * d, zz = H.z + Math.cos(a) * d; e.goal = ZA().world.walkable(x, zz) ? { x, z: zz } : null; } else e.goal = null; }
    if (e.goal && Math.hypot(e.goal.x - e.x, e.goal.z - e.z) > 0.6 && e.stuckT < 1.5) { goal = e.goal; speed = 0.65; } else { e.goal = null; e.sniff = Math.sin(e.t * 0.4) > -0.5 ? 1 : 0; }
    if (e.mooCD <= 0) { e.mooCD = rnd(35, 80); const q = nearestP(e.x, e.z, L); if (q && q.d < 70) snd(e, 5); }
  }
  return { goal, speed, pose: 'stand' };
}
// the cow is solid: its collider rides with it (switched off while it moves itself)
function cowBox(e) {
  const W = ZA().world; if (!W.solid) return;
  if (!e.box) { e.box = W.solid(e.x, e.z, 0.34, 0.95, e.yaw, e.y + 1.35, 'cloth', e.y, { vault: false }); e.bx = e.x; e.bz = e.z; e.byaw = e.yaw; }
  if (Math.hypot(e.x - e.bx, e.z - e.bz) > 0.08 || Math.abs(wrapPi(e.yaw - e.byaw)) > 0.06) { const s = Math.sin(e.yaw) * 0.1, c = Math.cos(e.yaw) * 0.1; W.moveBox(e.box, e.x + s, e.z + c, e.yaw); e.box.y0 = e.y; e.box.y1 = e.y + 1.35; e.bx = e.x; e.bz = e.z; e.byaw = e.yaw; }
}
function hostFrame(dt) {
  const z = ZA(), G = z.G, L = players();
  for (const e of PETS.ents.values()) {
    const npl = nearestP(e.x, e.z, L); const active = npl && npl.d < 70;
    if (e.holder) { const q = playerById(e.holder); if (!q) { e.holder = 0; } else { holdPose(e, q); continue; } }
    if (!active && !(e.kind === 'cat' && e.fol)) { e.v = 0; continue; }
    if (e.kind === 'cat') {
      const out = catAI(e, dt, L);
      if (!out.raw) { if (out.goal && PETS.move) e.mv = PETS.move(dt, out.goal, out.speed, e); else { e.v = lerp(e.v, 0, dampK(6, dt)); e.mv = 0; } }
      e.pose = out.goal ? 'stand' : out.pose;
      if (e.onF && !e.hop) { const bs = bedSpot(e.onF); e.y = bs.on.y; }
      // a hiss warns the players near it (each one's own game says it: see drawAll)
    } else if (e.kind === 'hen') henAI(e, dt, L);
    else if (e.kind === 'cow') {
      if (e.box) e.box.off = true;
      const out = cowAI(e, dt, L);
      if (out.goal && PETS.move) e.mv = PETS.move(dt, out.goal, out.speed, e); else { e.v = lerp(e.v, 0, dampK(5, dt)); e.mv = 0; e.turn = lerp(e.turn || 0, 0, dampK(5, dt)); }
      if (e.look) { /* (the head turns; the body stays) */ }
      cowBox(e); if (e.box) e.box.off = false;
      e.pose = 'stand';
    }
  }
  // the hens lay (by day, while the nest box isn't full)
  for (const Cp of PETS.coops) {
    if (G.hour < 6.5 || G.hour > 19) continue;
    if ((Cp.layT -= dt) <= 0) { Cp.layT = rnd(70, 130); if (Cp.eggs < 6) { Cp.eggs++; const s = saved(); s.eggs[Cp.key] = Cp.eggs; const p = { x: Cp.nest.x, y: Cp.nest.y, z: Cp.nest.z }; SFX.eggSong(p); if (online()) try { NET().event('petsnd', { c: Cp.key, k: 6 }); } catch { } } }
  }
}
// carried: in front of the carrier's chest (somebody else's arms; your own carry is CARRY's)
function holdPose(e, q) {
  if (q.me) return;   // (CARRY moves it)
  const a = q.yaw || 0; e.x = q.pos.x + Math.sin(a) * 0.32; e.z = q.pos.z + Math.cos(a) * 0.32; e.y = q.gy + 0.95; e.yaw = a + Math.PI / 2; e.v = 0; e.pose = 'sit';
}

// ============================================================================================================
// DRAWING (everyone)
// ============================================================================================================
let lastHissSaid = -99;
function ensureModel(e) {
  if (e.m) return e.m;
  try { e.m = e.kind === 'cat' ? makeCat(e.var) : e.kind === 'cow' ? makeCow() : makeHen(e.var); } catch (err) { console.error('[pets] model', err); return null; }
  e.m.root.userData.pet = e.id; return e.m;
}
function drawAll(dt, client) {
  const z = ZA(), cam = z.camera, G = z.G, me = myId(), lo = mobile();
  for (const e of PETS.ents.values()) {
    if (client && !(e.holder === me)) {
      const k = dampK(8, dt); e.x = lerp(e.x, e.tx, k); e.z = lerp(e.z, e.tz, k); e.y = lerp(e.y, e.ty, k); const dy = wrapPi(e.tyaw - e.yaw); e.yaw = wrapPi(e.yaw + dy * dampK(8, dt)); e.turn = dy * 3; e.v = lerp(e.v, e.tv, dampK(6, dt));
      if (e.sn !== e.snSeen) { e.snSeen = e.sn; snd(e, e.sk); }
    }
    if (!client && e.holder && e.holder !== me) { const q = playerById(e.holder); if (q) holdPose(e, q); }
    const d = Math.hypot(e.x - cam.position.x, e.z - cam.position.z), R = e.kind === 'cow' ? (lo ? 90 : 140) : (lo ? 30 : 60);
    if (e.kind === 'cat' && mine0(e, me)) e.walled = false; else if (e.kind === 'cat' && (e.inT = (e.inT || 0) - dt) <= 0) { e.inT = 0.5; const W = z.world, H = W && W.houseAt ? W.houseAt(e.x, e.z, e.y + 0.3) : null; e.walled = !!H && H !== (W.houseAt(cam.position.x, cam.position.z, cam.position.y) || null); }   /* [w9] integration: a cat indoors behind walls isn't drawn from out on the street */
    const hidden = e.kind === 'hen' && e.inside;
    if (e.kind === 'cat' && e.m && e.m.root) { const wh = e.walled && d > (lo ? 10 : 18); if (e.m.root.visible === wh) e.m.root.visible = !wh; if (wh) continue; }   // [w9]
    if (d > R + 10 || hidden) { if (e.m && (d > R + 25 || hidden)) { e.m.dispose(); e.m = null; } if (e.purr) { e.purr.stop(0.3); e.purr = null; } continue; }
    const m = ensureModel(e); if (!m) continue;
    const mine = e.holder === me;
    if (!mine) { m.root.position.set(e.x, e.y, e.z); if (e.kind === 'hen') m.root.rotation.y = e.yaw; else m.root.quaternion.setFromAxisAngle(UPV, e.yaw); }
    const farA = d > 25 && lo; if (farA && (e.skip = !e.skip)) continue;
    const ddt = farA ? dt * 2 : dt;
    if (e.kind === 'hen') m.animate(ddt, { speed: e.v, peck: !!(e.flags & 16) || e.pecking, flap: !!(e.flags & 4) || e.flapping, alert: !!(e.flags & 64) || e.alert, y: e.y });
    else {
      const fl = e.flags, hiss = client ? !!(fl & 1) : e.growl > 0.5, purr = client ? !!(fl & 2) : e.purring, rest = client ? !!(fl & 8) : e.rest > 0.5, sn = client ? !!(fl & 16) : e.sniff > 0.5, happy = client ? !!(fl & 32) : e.happy > 0.8;
      m.sniffK = lerp(m.sniffK, sn ? 1 : 0, dampK(e.kind === 'cow' ? 1.5 : 4, ddt)); m.growlK = lerp(m.growlK, hiss ? 1 : 0, dampK(6, ddt)); m.restK = lerp(m.restK, rest ? 1 : 0, dampK(1.2, ddt)); m.lungeK = 0;
      const pose = mine ? 'sit' : e.pose;
      m.animate(ddt, { pose, speed: mine ? 0 : client ? e.v : Math.min(e.v, (e.mv || 0) * 1.15 + 0.05), turn: e.turn || 0, lookAt: e.look, happy: e.kind === 'cow' ? 0.02 : happy ? 1 : hiss ? 0.05 : 0.6,
        wag: e.kind === 'cow' ? 0.25 + Math.sin(G.t * 0.7) * 0.2 : happy ? 0.12 : 0.05, pant: 0, alert: hiss || (fl & 64) ? 1 : 0, scared: client ? !!(fl & 4) : e.scared });
      if (e.kind === 'cat' && hiss) { const ears = m.ears; for (const er of ears) er.rotation.x = lerp(er.rotation.x, 0.9, dampK(10, ddt)); }   /* ears flat back */
      // the purr: only right next to it
      if (e.kind === 'cat') {
        const near = purr && d < 7 && G.state === 'play';
        if (near && !e.purr) e.purr = SFX.purr({ x: e.x, y: e.y + 0.25, z: e.z }, 0.9);
        else if (!near && e.purr) { e.purr.stop(0.5); e.purr = null; }
        if (e.purr) e.purr.move({ x: e.x, y: e.y + 0.25, z: e.z });
        // its hiss warns you (once in a while)
        if (hiss && !e.wasHiss && G.state === 'play' && z.P && z.P.alive) { const pd = Math.hypot(z.P.s.pos.x - e.x, z.P.s.pos.z - e.z); if (pd < 16 && G.t - lastHissSaid > 25) { lastHissSaid = G.t; say(`${e.name || 'The cat'} is hissing — something's out there`, 'warn', 'eye'); } }
        e.wasHiss = hiss;
      }
    }
  }
}
const UPV = V(0, 1, 0);
const mine0 = (e, me) => e.holder === me;   // [w9]

// ============================================================================================================
// ONLINE
// ============================================================================================================
let netHooked = false, sendT = 0, nameT = 0;
function hookNet() {
  if (netHooked || !NET()) return; netHooked = true;
  NET().on('event', m => {
    const d = m && m.d; if (!d || d.k !== 'ev' || !d.data || m.from === NET().localId) return;
    try {
      if (d.type === 'pets' && isClient()) recvState(d.data);
      else if (d.type === 'petsN' && isClient()) { for (const k in d.data.n || {}) { const e = PETS.ents.get(+k); if (e) e.name = String(d.data.n[k]).slice(0, 18); } for (const k in d.data.o || {}) { const e = PETS.ents.get(+k); if (e) { e.owner = d.data.o[k] | 0; e.fol = !!(d.data.f && d.data.f[k]); } } }
      else if (d.type === 'petdo' && !isClient()) doAct(PETS.ents.get(d.data.id | 0), d.data.k, d.data, m.from);
      else if (d.type === 'petsnd' && isClient()) { const Cp = PETS.coops.find(c => c.key === d.data.c); if (Cp && d.data.k === 6) SFX.eggSong({ x: Cp.nest.x, y: Cp.nest.y, z: Cp.nest.z }); }
    } catch (err) { console.warn('[pets] net', err); }
  });
}
function sendState(dt) {
  if (!online() || isClient()) return;
  if ((sendT -= dt) > 0) return;
  const L = players(), near = [...PETS.ents.values()].some(e => { const n = nearestP(e.x, e.z, L.filter(q => !q.me)); return n && n.d < 90; });
  sendT = near ? 0.2 : 1;
  const r10 = v => Math.round(v * 10), out = [];
  for (const e of PETS.ents.values()) {
    const fl = (e.growl > 0.5 ? 1 : 0) | (e.purring ? 2 : 0) | (e.scared || e.flapping ? 4 : 0) | (e.rest > 0.5 ? 8 : 0) | (e.sniff > 0.5 || e.pecking ? 16 : 0) | (e.happy > 0.8 ? 32 : 0) | (e.alert ? 64 : 0) | (e.inside ? 128 : 0) | (e.dryT > (ZA().G.t || 0) ? 256 : 0);
    out.push([e.id, KC[e.kind] * 10 + (e.var | 0), r10(e.x), r10(e.z), Math.round(e.y * 100), Math.round(e.yaw * 100), r10(e.v), POSES.indexOf(e.pose), fl, e.holder | 0, e.sn, e.sk, e.look ? Math.round(e.look.x) : null, e.look ? Math.round(e.look.z) : null]);
  }
  const c = PETS.coops.map(Cp => [Cp.key, Cp.eggs]);
  try { NET().event('pets', { e: out, c }); } catch { }
  if ((nameT -= sendT) <= 0) { nameT = 2.5; const n = {}, o = {}, f = {}; for (const e of PETS.ents.values()) { if (e.name) n[e.id] = e.name; if (e.owner) { o[e.id] = e.owner; if (e.fol) f[e.id] = 1; } } try { NET().event('petsN', { n, o, f }); } catch { } }
}
function recvState(d) {
  const z = ZA(); if (!z || !z.scene || !Array.isArray(d.e)) return;
  const seen = new Set(), me = myId();
  for (const r of d.e) {
    const [id, code, x, zz, y, yw, v, pc, fl, hold, sn, sk, lx, lz] = r, kind = CK[Math.floor(code / 10)]; if (!kind) continue; seen.add(id);
    let e = PETS.ents.get(id); if (!e || e.kind !== kind) { if (e) dropEnt(e); e = newEnt(kind, code % 10, x / 10, zz / 10, y / 100, { id, yaw: yw / 100 }); e.snSeen = sn; }
    e.tx = x / 10; e.tz = zz / 10; e.ty = y / 100; e.tyaw = yw / 100; e.tv = v / 10; e.pose = POSES[pc] || 'stand'; e.flags = fl; e.sn = sn; e.sk = sk; e.inside = !!(fl & 128); e.dry = !!(fl & 256);
    e.look = lx != null ? { x: lx, y: e.ty + (kind === 'cow' ? 1.5 : 0.8), z: lz } : null;
    if (!(e.holdLock > performance.now())) e.holder = hold | 0;
    if (Math.hypot(e.tx - e.x, e.tz - e.z) > 8) { e.x = e.tx; e.z = e.tz; e.y = e.ty; }
  }
  for (const e of [...PETS.ents.values()]) if (!seen.has(e.id) && !(e.holder === me)) dropEnt(e);
  if (Array.isArray(d.c)) for (const [k, n] of d.c) { const Cp = PETS.coops.find(c => c.key === k); if (Cp) Cp.eggs = n | 0; }
}

// ============================================================================================================
// WHAT YOU DO (from js/act/pets.js). On the host it happens; a client asks the host (and shows its own side).
// ============================================================================================================
export function act(e, k, data = {}) {
  if (!e && k !== 'eggs') return;
  if (isClient()) { try { NET().event('petdo', { id: e ? e.id : 0, k, ...data }, { to: NET().hostId() }); } catch { } if (e && (k === 'hold')) { e.holder = myId(); e.holdLock = performance.now() + 2000; } if (e && k === 'drop') { e.holder = 0; e.holdLock = performance.now() + 800; e.x = e.tx = data.x; e.z = e.tz = data.z; e.y = e.ty = data.y; } if (e && k === 'name') e.name = data.nm; if (e && (k === 'feed' || k === 'follow')) { e.owner = myId(); if (k === 'follow') e.fol = true; } if (e && k === 'stay') e.fol = false; return; }
  doAct(e, k, data, myId());
}
function doAct(e, k, d, from) {
  const G = ZA().G, q = playerById(from);
  if (k === 'eggs') { const Cp = PETS.coops.find(c => c.key === d.c); if (Cp) { Cp.eggs = 0; saved().eggs[Cp.key] = 0; } return; }
  if (!e) return;
  if (k === 'pet') { e.petT = e.kind === 'cat' ? 3.2 : 2.5; e.petBy = q ? { x: q.pos.x, z: q.pos.z } : null; e.trust = Math.min(1, (e.trust || 0) + 0.25); if (e.kind === 'cat' && e.st !== 'hiss' && e.st !== 'flee' && !e.onF) e.st = 'sit'; if (e.kind === 'cow') e.busyT = 3; e.t = 0; }
  else if (k === 'feed') { e.eatT = 3.2; e.trust = 1; e.owner = from; e.fol = true; e.st = 'follow'; e.t = 0; remember(e); }
  else if (k === 'follow') { if (e.owner && e.owner !== from) return; e.owner = from; e.fol = true; e.st = 'follow'; remember(e); }
  else if (k === 'stay') { e.fol = false; e.st = 'sit'; e.t = 0; remember(e); }
  else if (k === 'name') { e.name = String(d.nm || '').replace(/[<>]/g, '').trim().slice(0, 18); remember(e); }
  else if (k === 'hold') { e.holder = from; e.hop = null; e.onF = null; e.st = 'held'; e.path = null; }
  else if (k === 'drop') {
    e.holder = 0; e.st = e.owner && e.fol ? 'follow' : 'wander'; e.t = 0; e.goal = null; e.onF = null;
    if (isFinite(d.x) && isFinite(d.z)) { e.x = +d.x; e.z = +d.z; e.y = +d.y || ZA().world.groundY(e.x, e.z, 0); e.lastX = e.x; e.lastZ = e.z; e.path = null; }
    if (d.how === 'throw') { e.st = 'flee'; e.from = q ? { x: q.pos.x, z: q.pos.z } : { x: e.x + 1, z: e.z }; snd(e, 1); }
    /* put down on a bed / sofa: it curls up there */
    else { const W = ZA().world, f = (W.furn || []).find(r => (r.kind === 'bed' || r.kind === 'sofa') && Math.hypot(r.x - e.x, r.z - e.z) < (r.kind === 'bed' ? 1.1 : 0.6) && e.y > 0.3); if (f) { e.onF = f; e.st = 'sleep'; e.sleepFor = rnd(30, 90); e.pose = 'lie'; } }
  }
  else if (k === 'milk') { e.busyT = 5.5; e.dryT = G.t + 200; }
}

// ============================================================================================================
// THE PARROT (jungle village: on its perch; repeats what it hears). Each player's own.
// ============================================================================================================
const PAR = { m: null, mem: [], cd: 8, seenN: new WeakSet(), dogBq: 0, sayT: 0 };
function parrotHear(k, data) { if (!PETS.perch) return; PAR.mem.push({ k, data, t: (ZA().G.t || 0) }); if (PAR.mem.length > 4) PAR.mem.shift(); PAR.cd = Math.min(PAR.cd, rnd(2.5, 5)); }
export function parrotMimic(k, data) {
  const Pp = PETS.perch; if (!Pp) return; const p = { x: Pp.bird.x, y: Pp.bird.y + 0.25, z: Pp.bird.z };
  const m = PAR.m; if (m) { m.talk = 1.2; m.flap = k === 'gun' ? 0.6 : 0.2; }
  try {
    if (k === 'gun') A.sound('r/gun_pistol', p, { n: 4, rate: 1.35, gain: 0.22, ref: 2 });
    else if (k === 'moan') A.sound('r/z_moan', p, { n: 16, rate: 1.7, gain: 0.35, ref: 2 });
    else if (k === 'bark') { const D = PETS.DOG && PETS.DOG.SFX; if (D && D.bark) D.bark(p, 2, false, 0.6); else SFX.squawk(p); }
    else if (k === 'hello') A.sound(data && data.f ? 'r/v_hello_f' : 'r/v_hello_m', p, { n: data && data.f ? 9 : 1, rate: 1.55, gain: 0.45, ref: 2 });
    else if (k === 'laugh') A.sound('r/v_laugh_f', p, { n: 5, rate: 1.5, gain: 0.4, ref: 2 });
    else if (k === 'whistle') SFX.whistle(p, 0.9, 1.15);
    else if (k === 'meow') SFX.meow(p, 0.8);
    else if (k === 'moo') SFX.moo(p, 0.5);
    else SFX.squawk(p);
  } catch { }
  if (k !== 'squawk' && Math.random() < 0.5) setTimeout(() => SFX.squawk(p, 0.6), 1100);
}
function parrotFrame(dt) {
  const Pp = PETS.perch; if (!Pp) return;
  const z = ZA(), G = z.G, d = camD(Pp.bird.x, Pp.bird.z), lo = mobile();
  if (d > (lo ? 45 : 70)) { if (PAR.m) { PAR.m.root.parent && PAR.m.root.parent.remove(PAR.m.root); PAR.m = null; } return; }
  if (!PAR.m) { PAR.m = makeParrot(); PAR.m.root.position.set(Pp.bird.x, Pp.bird.y, Pp.bird.z); PAR.m.root.rotation.y = Pp.bird.yaw; }
  PAR.m.animate(dt);
  // what it hears (within 35 m): gunshots, the dead, a dog barking, a cow, a cat
  for (const n of C.noises || []) { if (PAR.seenN.has(n)) continue; PAR.seenN.add(n); if ((n.loud || 0) >= 40 && Math.hypot(n.x - Pp.bird.x, n.z - Pp.bird.z) < 45) parrotHear('gun'); }
  const zd = nearestDead(Pp.bird.x, Pp.bird.z, 22); if (zd && (PAR.zT = (PAR.zT || 0) - dt) <= 0) { PAR.zT = 30; parrotHear('moan'); }
  const D = PETS.DOG && PETS.DOG.dog; if (D && D.m && D.m.bq && D.m.bq.length && Math.hypot(D.x - Pp.bird.x, D.z - Pp.bird.z) < 30) { if ((PAR.dT = (PAR.dT || 0) - dt) <= 0) { PAR.dT = 20; parrotHear('bark'); } }
  for (const e of PETS.ents.values()) if (e.kind === 'cow' && e.sk === 5 && e.sn !== e.parSeen) { e.parSeen = e.sn; if (Math.hypot(e.x - Pp.bird.x, e.z - Pp.bird.z) < 40) parrotHear('moo'); }
  // ...and says it back a few seconds later; squawks now and then on its own
  PAR.cd -= dt;
  if (PAR.cd <= 0) {
    PAR.cd = rnd(14, 30);
    if (d < 40 && G.state === 'play') { const m = PAR.mem.shift(); parrotMimic(m ? m.k : (Math.random() < 0.3 ? 'whistle' : 'squawk'), m && m.data); }
  }
}

// ============================================================================================================
// SONGBIRDS (instanced; each player's own): on the grass by day, up and away when you run near
// ============================================================================================================
const BIRD = { body: null, wl: null, wr: null, list: [], N: 0, flock: null, nextT: 6, ready: false };
function birdInit() {
  const z = ZA(); if (!z || !z.scene) return false;
  const br = [0.5, 0.52, 0.58], bl = [0.62, 0.64, 0.7], dk = [0.18, 0.2, 0.24];   /* town pigeons: blue-grey, a darker head and tail */
  const g = mg([colGeo(E3(0.034, 0.033, 0.058, 0, 0.055, 0, 8), (x, y) => y < 0.045 ? bl : br), colGeo(E3(0.024, 0.024, 0.026, 0, 0.085, 0.045, 8), (x, y) => y > 0.09 ? dk : [0.32, 0.45, 0.4]),
    colGeo(new THREE.ConeGeometry(0.007, 0.018, 5).rotateX(Math.PI / 2).translate(0, 0.082, 0.075), dk), colGeo(E3(0.018, 0.004, 0.04, 0, 0.06, -0.07, 6), dk),
    ...[1, -1].map(sd => colGeo(new THREE.CylinderGeometry(0.0025, 0.0025, 0.03, 4).translate(sd * 0.012, 0.015, 0), dk))]);
  const sh = new THREE.Shape(); sh.moveTo(0, 0.02); sh.lineTo(0.05, 0.015); sh.lineTo(0.1, -0.005); sh.lineTo(0.085, -0.03); sh.lineTo(0.03, -0.04); sh.lineTo(0, -0.02); sh.lineTo(0, 0.02);
  const w = new THREE.ShapeGeometry(sh, 1).rotateX(Math.PI / 2);
  const N = BIRD.N = mobile() ? 6 : 10, M = vmat(), wm = new THREE.MeshStandardMaterial({ color: 0x6e7480, roughness: 0.8, side: THREE.DoubleSide });
  BIRD.body = new THREE.InstancedMesh(g, M, N); BIRD.wl = new THREE.InstancedMesh(w, wm, N); BIRD.wr = new THREE.InstancedMesh(w.clone().scale(-1, 1, 1), wm, N);
  for (const m of [BIRD.body, BIRD.wl, BIRD.wr]) { m.frustumCulled = false; m.castShadow = false; m.count = 0; m.name = 'songbirds'; z.scene.add(m); }
  BIRD.ready = true; return true;
}
const bM = new THREE.Matrix4(), bW = new THREE.Matrix4(), bQ = new THREE.Quaternion(), bE = new THREE.Euler(), bP = V(), bS = V(1, 1, 1), bT = new THREE.Matrix4(), bR = new THREE.Matrix4();
function birdSpot(cx, cz) {
  const W = ZA().world;
  for (let i = 0; i < 20; i++) {
    const a = Math.random() * 6.28, d = rnd(12, 26), x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d;
    if (!W.walkable(x, z) || (W.houseAt && W.houseAt(x, z, 0.5))) continue;
    const y = W.groundY(x, z, 0, true); if (W.roofY && W.roofY(x, z) !== null) continue;
    let ok = true; for (let k = 0; k < 5 && ok; k++) { const qx = x + Math.cos(k * 1.3) * 1.5, qz = z + Math.sin(k * 1.3) * 1.5; if (!W.walkable(qx, qz)) ok = false; } if (!ok) continue;
    return { x, z, y };
  }
  return null;
}
function birdsFrame(dt) {
  const z = ZA(), G = z.G, cam = z.camera, P = z.P; if (!P) return;
  if (!BIRD.ready && !birdInit()) return;
  const day = G.hour > 6 && G.hour < 19.5, rain = (z.world && z.world.rain) || 0;
  if (!BIRD.flock && day && rain < 0.5 && (BIRD.nextT -= dt) <= 0) {
    BIRD.nextT = rnd(20, 40);
    const s = birdSpot(P.s.pos.x, P.s.pos.z);
    if (s && !nearestDead(s.x, s.z, 10)) { const n = Math.min(BIRD.N, 3 + (Math.random() * (BIRD.N - 2) | 0)); BIRD.list = []; for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, r = rnd(0.2, 1.6); BIRD.list.push({ x: s.x + Math.sin(a) * r, z: s.z + Math.cos(a) * r, y: s.y, yaw: Math.random() * 6.28, st: 'ground', hopT: rnd(0.2, 2), peck: 0, ph: Math.random() * 6, vx: 0, vy: 0, vz: 0, pitch: 0 }); } BIRD.flock = { x: s.x, z: s.z, y: s.y, st: 'ground', t: 0 }; }
  }
  const F = BIRD.flock; let n = 0;
  if (F) {
    F.t += dt;
    if (F.st === 'ground') {
      let scare = null;
      for (const q of players()) { const d = Math.hypot(q.pos.x - F.x, q.pos.z - F.z); if (d < (q.car ? 18 : q.run ? 9 : 3.5)) scare = q.pos; }
      const lz = loudNear(F.x, F.z, 35, 30); if (lz) scare = lz; const dz = nearestDead(F.x, F.z, 4); if (dz) scare = dz.u.s.pos;
      if (!day) scare = scare || { x: F.x + 1, z: F.z };
      if (scare) { F.st = 'up'; F.t = 0; const p = { x: F.x, y: F.y + 0.4, z: F.z }; SFX.flap(p, 0.6, 0.6); SFX.chirp(p, 5, 1);
        for (const b of BIRD.list) { const ax = b.x - scare.x, az = b.z - scare.z, l = Math.hypot(ax, az) || 1; b.st = 'fly'; b.vx = ax / l * rnd(4, 6); b.vz = az / l * rnd(4, 6); b.vy = rnd(3, 5); b.delay = rnd(0, 0.25); } }
      else if (Math.random() < dt * 0.25 && camD(F.x, F.z) < 30) SFX.chirp({ x: F.x, y: F.y + 0.2, z: F.z }, 1 + (Math.random() * 2 | 0), 0.6);
    }
    if (F.st === 'up' && F.t > 6) { BIRD.flock = null; BIRD.list = []; }
    const t = G.t;
    for (const b of BIRD.list) {
      if (b.st === 'ground') {
        b.hopT -= dt; b.peck = Math.max(0, b.peck - dt * 4);
        if (b.hopT <= 0) { b.hopT = rnd(0.4, 2); const r = Math.random(); if (r < 0.45) b.peck = 1; else if (r < 0.85) { const a = Math.random() * 6.28; b.hx = b.x + Math.sin(a) * rnd(0.1, 0.35); b.hz = b.z + Math.cos(a) * rnd(0.1, 0.35); b.hop = 0; b.yaw = Math.atan2(b.hx - b.x, b.hz - b.z); } else b.yaw += rnd(-1.5, 1.5); }
        if (b.hop != null) { b.hop += dt * 6; const k = Math.min(1, b.hop); b.x = lerp(b.x, b.hx, k * 0.5); b.z = lerp(b.z, b.hz, k * 0.5); b.y = F.y + Math.sin(Math.PI * k) * 0.05; if (k >= 1) { b.hop = null; b.y = F.y; } }
        b.pitch = b.peck > 0 ? Math.sin(b.peck * Math.PI) * 0.8 : 0;
      } else {
        if ((b.delay -= dt) <= 0) {
        b.vy = Math.max(b.vy - dt * 1.2, 1.2); b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.yaw = Math.atan2(b.vx, b.vz); b.pitch = -0.4; b.ph += dt * 30; }
      }
      if (n >= BIRD.N) continue;
      bE.set(b.pitch, b.yaw, 0, 'YXZ'); bQ.setFromEuler(bE); bM.compose(bP.set(b.x, b.y, b.z), bQ, bS.setScalar(1.75));
      BIRD.body.setMatrixAt(n, bM);
      const air = b.st === 'fly', w = air ? Math.sin(b.ph) * 1.0 : 0;
      for (const sd of [1, -1]) {
        bT.makeTranslation(sd * 0.022, 0.07, 0.01);
        if (air) bR.makeRotationZ(sd * w); else { bE.set(0.05, sd * 1.45, sd * -0.3, 'YXZ'); bR.makeRotationFromEuler(bE); }
        bW.multiplyMatrices(bM, bT).multiply(bR); if (!air) bW.scale(bS.set(0.6, 1, 0.6));
        (sd > 0 ? BIRD.wl : BIRD.wr).setMatrixAt(n, bW);
      }
      n++;
    }
  }
  for (const m of [BIRD.body, BIRD.wl, BIRD.wr]) { if (m.count !== n || n) { m.count = n; m.instanceMatrix.needsUpdate = true; } m.visible = n > 0; }   /* [w9] integration: no empty draw calls */
}

// ============================================================================================================
// THE COOPS' NEST BOXES (the eggs you can see) and the HUD chip
// ============================================================================================================
let eggMesh = null;
function coopFrame(dt) {
  for (const Cp of PETS.coops) {
    if (!Cp.eggSlots) continue;
    const near = camD(Cp.nest.x, Cp.nest.z) < 30;
    if (near && !Cp.eggG) {
      eggMesh ||= new THREE.SphereGeometry(1, 10, 8).scale(0.021, 0.028, 0.021);
      const mat = new THREE.MeshStandardMaterial({ color: 0xe8d6b8, roughness: 0.55 }); Cp.eggG = new THREE.Group(); ZA().scene.add(Cp.eggG);
      Cp.eggMs = Cp.eggSlots.map(([x, y, z, r]) => { const m = new THREE.Mesh(eggMesh, mat); m.position.set(x, y, z); m.rotation.set(r, r * 2, 0); Cp.eggG.add(m); return m; });
    }
    if (!near && Cp.eggG) { Cp.eggG.parent && Cp.eggG.parent.remove(Cp.eggG); Cp.eggG = null; }
    if (Cp.eggMs) Cp.eggMs.forEach((m, i) => { m.visible = i < Cp.eggs; });
    if (Cp.lid) { Cp.lidA = lerp(Cp.lidA || 0, Cp.lidOpen > 0 ? 1 : 0, dampK(6, dt)); Cp.lidOpen = Math.max(0, (Cp.lidOpen || 0) - dt); Cp.lid.rotation.z = Cp.lidA * 1.1; }
  }
}
const PAW = `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><ellipse cx="12" cy="16" rx="4.6" ry="3.8"/><ellipse cx="6" cy="10.5" rx="1.9" ry="2.4"/><ellipse cx="9.6" cy="6.8" rx="1.9" ry="2.5"/><ellipse cx="14.4" cy="6.8" rx="1.9" ry="2.5"/><ellipse cx="18" cy="10.5" rx="1.9" ry="2.4"/></svg>`;
let chip = null, chipSig = '', chipFitT = 0;
function chipCSS() {
  if (document.getElementById('petChipCss')) return;
  const s = document.createElement('style'); s.id = 'petChipCss';
  s.textContent = `
#petChip { position: fixed; left: calc(env(safe-area-inset-left) + 10px); top: calc(env(safe-area-inset-top) + 96px); z-index: 31; display: flex; gap: 5px; flex-wrap: wrap; max-width: min(300px, 46vw); font-family: Oswald, system-ui, sans-serif; pointer-events: none; }
#petChip.hide, body.actMG #petChip, body.bagOpen #petChip { display: none; }
#petChip button { pointer-events: auto; display: flex; align-items: center; gap: 6px; min-height: 36px; padding: 2px 10px 2px 7px; border-radius: 18px; background: rgba(14,13,12,.66); border: 1px solid rgba(232,176,74,.55); color: #f1e6cf; font: inherit; cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; text-align: left; }
#petChip button svg { color: #e8b04a; flex: none; }
#petChip b { font-size: 13px; font-weight: 600; letter-spacing: .05em; line-height: 15px; white-space: nowrap; }
#petChip em { display: block; font-style: normal; font-size: 11px; opacity: .72; line-height: 13px; white-space: nowrap; }
#petChip em.bad { color: #ff9a7a; opacity: 1; }
#petChip button:active { background: rgba(255,210,122,.35); }
`;
  document.head.appendChild(s);
}
function myPets() { const me = myId(), out = []; for (const e of PETS.ents.values()) if (e.kind === 'cat' && e.owner === me) out.push(e); return out; }
function catDoing(e) { const me = myId(); if (e.holder === me) return 'in your arms'; if (e.holder) return 'being carried'; if (e.flags & 1 || e.growl > 0.5) return 'hissing!'; if (e.flags & 4 || e.scared) return 'running scared'; if (e.flags & 8 || e.rest > 0.5) return 'asleep'; if (e.fol) return 'following you'; return 'staying here'; }
function hud() {
  const z = ZA(); if (!z || !z.G) return;
  const G = z.G, L = (G.state === 'play' || G.state === 'dead') && z.P && z.P.alive ? myPets() : [];
  if (!chip) { chipCSS(); chip = document.createElement('div'); chip.id = 'petChip'; document.body.appendChild(chip); PETS.chip = chip; }
  chip.classList.toggle('hide', !L.length);
  if (!L.length) return;
  const sig = L.map(e => e.id + (e.name || '') + catDoing(e)).join('|');
  if (sig !== chipSig) {
    chipSig = sig;
    chip.innerHTML = L.map(e => `<button data-id="${e.id}" aria-label="Call ${esc(e.name || 'your cat')}">${PAW}<span><b>${esc((e.name || 'Your cat').toUpperCase())}</b><em class="${/hiss|scared/.test(catDoing(e)) ? 'bad' : ''}">${catDoing(e)}</em></span></button>`).join('');
    chip.querySelectorAll('button').forEach(b => { const go = ev => { ev.preventDefault(); ev.stopPropagation(); callPet(PETS.ents.get(+b.dataset.id)); }; b.addEventListener('click', go); b.addEventListener('touchstart', go, { passive: false }); });
  }
  // under the squad bar (when it shows), else in its place; on phones: the first spot that doesn't cover anything
  const n = performance.now(); if (n - chipFitT < 400) return; chipFitT = n;
  const R = id => { const el = document.getElementById(id); if (!el) return null; const q = el.getBoundingClientRect(), cs = getComputedStyle(el); return q.width > 2 && q.height > 2 && cs.display !== 'none' && cs.visibility !== 'hidden' ? q : null; };
  const sq = R('sqBar');
  chip.style.removeProperty('left'); chip.style.removeProperty('top');
  const b = chip.getBoundingClientRect(), w = b.width, h = b.height;
  const others = ['clock', 'vitals', 'obj', 'slots', 'zCount', 'tcT', 'compass', 'mmHud', 'sqBar', 'vDog'].map(R).filter(Boolean);
  const hit = q => q.top < 0 || q.bottom > innerHeight * 0.62 || q.right > innerWidth - 4 || others.some(o => q.left < o.right - 2 && q.right > o.left + 2 && q.top < o.bottom - 2 && q.bottom > o.top + 2);
  const cands = [];
  if (sq) cands.push([sq.left, sq.bottom + 6]);
  if (!sq || !hit({ left: b.left, right: b.left + w, top: b.top, bottom: b.top + h })) cands.unshift([b.left, b.top]);
  const v = R('vitals'), ob = R('obj'), ck = R('clock');
  if (v) cands.push([v.left, Math.max(v.bottom, ob ? ob.bottom : 0, sq ? sq.bottom : 0) + 6]);
  if (ck) cands.push([ck.left, ck.bottom + 4]);
  if (v && ck) cands.push([v.right + 6, ck.bottom + 4]);
  for (const [x, y] of cands) if (!hit({ left: x, right: x + w, top: y, bottom: y + h })) { chip.style.left = Math.round(x) + 'px'; chip.style.top = Math.round(y) + 'px'; return; }
  if (sq) { chip.style.left = Math.round(sq.left) + 'px'; chip.style.top = Math.round(sq.bottom + 6) + 'px'; }
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function callPet(e) {
  const z = ZA(); if (!e || !z || z.G.state !== 'play') return;
  const P = z.P; SFX.whistle({ x: P.s.pos.x, y: (P.s.gy || 0) + 1.6, z: P.s.pos.z }, 0.7, 1.3);
  if (e.holder === myId()) { think(`${e.name || 'The cat'} is right here in your arms.`, 2); return; }
  act(e, 'follow'); say(`"Here, ${e.name || 'kitty'}!" — ${e.name || 'your cat'} comes trotting`, 'grey', 'heart');
  if (PETS.perch && Math.hypot(PETS.perch.bird.x - P.s.pos.x, PETS.perch.bird.z - P.s.pos.z) < 30) parrotHear('whistle');
}

// ============================================================================================================
// THE FRAME + install
// ============================================================================================================
function clearAll() { clearEnts(); if (PAR.m) { PAR.m.root.parent && PAR.m.root.parent.remove(PAR.m.root); PAR.m = null; } BIRD.flock = null; BIRD.list = []; for (const Cp of PETS.coops) if (Cp.eggG) { Cp.eggG.parent && Cp.eggG.parent.remove(Cp.eggG); Cp.eggG = null; } }
function frame(dt) {
  const z = ZA(); if (!z || !z.G || !z.world || !z.world.walkable || !z.camera || !z.P) return;
  const G = z.G, W = z.world;
  if (W !== curWorld) { curWorld = W; clearAll(); if (BIRD.ready) { for (const m of [BIRD.body, BIRD.wl, BIRD.wr]) m.parent && m.parent.remove(m); BIRD.ready = false; } runSeen = null; }
  if (G.state === 'title') { if (PETS.ents.size) clearAll(); if (BIRD.ready) for (const m of [BIRD.body, BIRD.wl, BIRD.wr]) m.count = 0; hud(); return; }
  if (runSeen !== G.runId && (G.state === 'play' || G.state === 'intro' || G.state === 'news')) { runSeen = G.runId; try { setupRun(); } catch (e) { console.error('[pets] setup', e); } }
  hookNet();
  dt = Math.min(dt, 0.1);
  const live = G.state === 'play' || G.state === 'bag' || G.state === 'note' || G.state === 'phone' || G.state === 'dead' || (G.state === 'minigame' && online());
  if (live) {
    const client = isClient();
    if (!client) hostFrame(dt);
    drawAll(dt, client);
    sendState(dt);
    coopFrame(dt); parrotFrame(dt); birdsFrame(dt);
  }
  hud();
}
export function install(api) {
  A = PETS.A = api;
  import('./mp.js').then(m => { MP = m; }).catch(e => console.warn('[pets] mp.js', e));
  import('./dog.js').then(m => { PETS.DogModel = m.DogModel; PETS.move = m.moveBeast; PETS.DOG = m.DOG; }).catch(e => console.warn('[pets] dog.js', e));
  import('./animals.js').then(m => { PETS.ANSND = m.ANIMALS && m.ANIMALS.SND; }).catch(() => { });
  api.tick(dt => { if (!PETS.DogModel || !MP) return true; try { frame(dt); } catch (e) { if (!frame.err) { frame.err = 1; console.error('[pets]', e); } } return true; });
  try { window.ZA_PETS = PETS; } catch { }
}
Object.assign(PETS, { act, SFX, saved, parrotMimic, parrotHear, callPet, players, myId, isClient, online, CAT_BREEDS, BIRD, PAR, setupRun, bedSpot });
