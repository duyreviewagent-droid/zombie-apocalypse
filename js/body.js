// ============================================================================================================
// js/body.js — THE HUMAN BODY. [life:body]
//
// PUBLIC API (other modules call these; also on window.BODY):
//   import BODY from './body.js'           (or window.BODY)
//   BODY.relieve()          used a toilet (or a bush): the bladder is empty again
//   BODY.clean()            had a shower / a proper wash: the dirt (and the smell) is gone
//   BODY.rest(hours)        slept or rested that many in-game hours: tiredness goes down (8 h = fully rested)
//   BODY.setWet(v)          0..1 — how wet your clothes are (dry clothes on: 0; fell in the lake: 1)
//   BODY.setInsulation(v)   0..1 — how warm what you're wearing is (t-shirt 0, hoodie 0.4, winter coat 0.8)
//   BODY.state              live numbers: { bladder 0..100, tired 0..100, dirt 0..100, wet 0..1, temp -1 (freezing)
//                           .. 0 (fine) .. 1 (too hot), insulation 0..1, puff 0..1 (out of breath) }
//
// Gentle by design (a kid plays this): the needs never hurt you. They show up as small icons beside the vitals only
// when they matter, a thought now and then, and small effects — tired: the edges of your sight go soft, stamina comes
// back slower; very dirty: the dead smell you from a few metres further; cold / wet: you shiver and rub your arms;
// bursting for the loo: a tight little walk and a slower stamina refill. Easy is softer, Extreme is stronger.
//
// The little things real people do, on the real rig (soldier IK + bone turns), seen by everyone online:
//   yawning, stretching, rubbing your arms in the cold, wiping your forehead in the heat, scratching your head,
//   checking your phone (a real phone in your left hand), hands on knees getting your breath back after a sprint
//   (chest and shoulders heaving, the panting), shaky hands when you're badly hurt, a limp, a hand pressed on the
//   bleeding arm, a tight shuffle when you need the toilet.
// Toilets: the bathroom module calls BODY.relieve(); sitting on a toilet a few seconds does it too. Outside: aim at a
// bush or a hedge (only offered when you need to go) and USE / E / tap.
// Sleep: lying on any bed (common.js / safehouse.js poses 'lie') rests you as the clock runs; a night's sleep resets it.
// Eating / drinking animations already exist (main.js consumeAnim); not duplicated here.
//
// Hooks: main.js imports this file (+ runData / applyRun save lines); soldier.js calls Soldier.bodyHook after each
// body's own animation (the chest / limp / shiver go in there, before the arms are aimed); net.js pupHooks.post is
// chained for friends' bodies. Everything else runs from an ACT tick (js/act/core.js).
// ============================================================================================================
import * as THREE from 'three';
import ACT from './act/core.js';
import { Soldier, addTurn } from './soldier.js';
import * as NET from './net.js';
import { ICON_P, icon } from './icons.js';
import { WEAPONS } from './weapons.js';
import { C } from './state.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const k01 = (x, a, b) => clamp((x - a) / (b - a), 0, 1);
const rnd = (a, b) => a + Math.random() * (b - a);
const ZA = () => window.ZA;
const A = () => ACT.A;

// ---------------------------------------------------------------- the state
export const state = { bladder: 12, tired: 10, dirt: 0, wet: 0, temp: 0, insulation: 0, puff: 0 };
const ST = state;
function fresh() { Object.assign(ST, { bladder: 12, tired: 10, dirt: 0, wet: 0, temp: 0, puff: 0 }); }
// how hard the body pushes on this difficulty
const DK = { easy: 0.45, medium: 0.8, hard: 1, extreme: 1.3, apocalypse: 1.4, zombiex: 1.5 };
const dk = () => { const z = ZA(); return DK[z && z.save && z.save.diff] ?? 0.8; };

export function relieve(quiet) {   /* [integ] quiet === true: the caller says its own line (bathroom.js) */
  const was = ST.bladder; ST.bladder = 0;
  if (was > 35 && quiet !== true) { try { A().think(pickOne(['Ahh. Much better.', 'Phew. That\'s better.', 'Okay. Much better.']), 2.2); } catch { } }
  said.bl1 = said.bl2 = 0;
}
export function clean(quiet) {
  const was = ST.dirt; ST.dirt = 0;
  try { const W = window.ZA_WARD; if (W && W.washed) W.washed(); } catch { }   /* [integ] the shower clears the clothes' mud and blood too (wardrobe.js): one clean */
  if (was > 40 && quiet !== true) { try { A().think(pickOne(['Clean. I feel like a person again.', 'So much better. I didn\'t know how bad I smelled.']), 2.5); } catch { } }
  said.dirt = 0;
}
export function rest(hours = 1) {
  const h = Math.max(0, +hours || 0); if (!h) return;
  ST.tired = Math.max(0, ST.tired - h * 13);   // a full night (7-8 h): fresh
  if (h >= 4) said.ti1 = said.ti2 = 0;
}
export function setWet(v) { v = +v || 0; if (v > 1) v /= 100; ST.wet = clamp(v, 0, 1); wetExtT = performance.now(); }   /* [integ] someone (wardrobe.js) owns the wet: ours pauses */
let wetExtT = -1e9;
export function setInsulation(v) { v = +v || 0; if (v > 1) v /= 100; ST.insulation = clamp(v, 0, 1); }
export function snap() { return { b: Math.round(ST.bladder), t: Math.round(ST.tired), d: Math.round(ST.dirt), w: +ST.wet.toFixed(2), i: +ST.insulation.toFixed(2) }; }
export function restore(d) {
  fresh(); const z = ZA(); runSeen = z && z.G ? z.G.runId : runSeen;   // (newGame already bumped the run: don't wipe this)
  if (!d || typeof d !== 'object') return;
  ST.bladder = clamp(+d.b || 0, 0, 100); ST.tired = clamp(+d.t || 0, 0, 100); ST.dirt = clamp(+d.d || 0, 0, 100); ST.wet = clamp(+d.w || 0, 0, 1);
  if (d.i != null) ST.insulation = clamp(+d.i || 0, 0, 1);
}
const pickOne = a => a[Math.floor(Math.random() * a.length)];

// ---------------------------------------------------------------- icons (line icons in the HUD's own style)
Object.assign(ICON_P, {
  bdLoo: '<path d="M6.5 3h6v6.2h-6z"/><path d="M4 9.2h15.5c0 3.8-2.7 6.4-6.4 6.9l.7 4.9H8.4l.7-5.1C6.1 15.3 4 12.8 4 9.2z"/>',
  bdTired: '<path d="M4 6h6l-6 7h6"/><path d="M13.5 11.5H18l-4.5 5.5H18"/><path d="M15.5 3H19l-3.5 4H19"/>',
  bdDirt: '<path d="M7 21c-2-2.6 2-4.8 0-7.6s2-4.8 0-7.4"/><path d="M12 19c-2-2.6 2-4.8 0-7.6s2-4.8 0-7.4"/><path d="M17 21c-2-2.6 2-4.8 0-7.6s2-4.8 0-7.4"/>',
  bdCold: '<path d="M12 2.5v19M3.8 7.2l16.4 9.6M3.8 16.8l16.4-9.6"/><path d="M9.6 4l2.4 2.3L14.4 4M9.6 20l2.4-2.3 2.4 2.3"/>',
  bdHot: '<path d="M13.5 14.6V5.2a1.9 1.9 0 0 0-3.8 0v9.4a3.9 3.9 0 1 0 3.8 0z"/><path d="M11.6 9v7.5"/><path d="M17.5 5.5h3M17.5 9h2"/>',
  bdWet: '<path d="M8.5 4s4 4.4 4 7.3a4 4 0 0 1-8 0C4.5 8.4 8.5 4 8.5 4z"/><path d="M17 10.5s3 3.3 3 5.4a3 3 0 0 1-6 0c0-2.1 3-5.4 3-5.4z"/>',
});

// ---------------------------------------------------------------- pose helpers (the same rig maths as people.js)
const UP3 = V(0, 1, 0), bF = V(), bL = V(), q1 = V(), q2 = V(), q3 = V(), q4 = V();
function axes(S) { bF.set(Math.sin(S.yaw), 0, Math.cos(S.yaw)); bL.set(Math.cos(S.yaw), 0, -Math.sin(S.yaw)); }
const bpos = (S, n, o) => S.B[n].getWorldPosition(o);
function ik(S, side, p, f, s, curl, w) { if (w < 0.01) return; f.normalize(); s.addScaledVector(f, -s.dot(f)); if (s.lengthSq() < 1e-6) s.set(0, 1, 0); s.normalize(); S.reach(side, { p, f, s, curl, blend: true }, w); }
function bend(S, a1, a2, a0 = 0) { if (a0) addTurn(S.B.Spine, bL, a0); if (a1) addTurn(S.B.Spine1, bL, a1); if (a2) addTurn(S.B.Spine2, bL, a2); }
function nod(S, a) { if (a) addTurn(S.B.Head, bL, a); }
// one hand at a place on the body. side: 1 right, -1 left. fw / up / out in metres from the bone (out: away from the middle)
function handAt(S, side, base, fw, up, out, f, s, curl, w) {
  if (!S.B[base]) return;
  bpos(S, base, q1).addScaledVector(bF, fw).addScaledVector(UP3, up).addScaledVector(bL, -side * out);
  ik(S, side, q1, f, s, curl, w);
}
const envl = (t, dur) => Math.sin(clamp(t / Math.max(0.3, dur), 0, 1) * Math.PI);

// ---- the idles. pose(S, w, t, dur, hm, R): hm — the free hands: 2 both (empty hands), 1 the left (a blade / bat in the
// right), 0 none (a gun: both hands on it). R: { u } for a phone prop holder
const IDLE = {
  yawn: { dur: 2.5, need: 0, snd: 'r/v_yawn', sn: 3, pose(S, w, t, dur, hm) {
    const e = envl(t, dur);
    nod(S, -0.24 * w * e); addTurn(S.B.Neck, bL, -0.08 * w * e); bend(S, 0, -0.04 * w * e);
    if (hm >= 1) handAt(S, -1, 'Head', 0.13, -0.02, 0.0, q2.copy(bL).multiplyScalar(-1).addScaledVector(UP3, 0.5), q3.copy(UP3).addScaledVector(bF, -0.6), 0.3, w * e);
    S.setMorph(['jawOpen', 'mouthOpen'], 0.85 * w * e);
  } },
  stretch: { dur: 2.6, need: 2, pose(S, w, t, dur) {
    const e = envl(t, dur);
    bend(S, -0.08 * w * e, -0.09 * w * e); nod(S, -0.16 * w * e);
    for (const sd of [1, -1]) handAt(S, sd, 'Head', -0.02, 0.36, 0.12, q2.copy(UP3).addScaledVector(bL, sd * 0.2), q3.copy(bF), 0.6, w * e);
  } },
  rub: { dur: 3.4, need: 0, pose(S, w, t, dur, hm) {   // cold: hugging yourself, rubbing the upper arms; a hunch, shoulders up
    bend(S, 0.05 * w, 0.08 * w); nod(S, 0.06 * w);
    if (S.B.LeftShoulder) { addTurn(S.B.LeftShoulder, bF, -0.09 * w); addTurn(S.B.RightShoulder, bF, 0.09 * w); }
    const r = Math.sin(t * 8.5) * 0.045;
    if (hm >= 2) handAt(S, 1, 'LeftArm', 0.09, -0.17 + r, -0.02, q2.copy(bL).addScaledVector(bF, -0.3), q3.copy(UP3), 0.35, w);
    if (hm >= 1) handAt(S, -1, 'RightArm', 0.09, -0.17 - r, -0.02, q2.copy(bL).multiplyScalar(-1).addScaledVector(bF, -0.3), q3.copy(UP3), 0.35, w);
  } },
  brow: { dur: 1.7, need: 1, pose(S, w, t, dur) {   // hot: the back of the hand across the forehead
    const ph = clamp(t / Math.max(0.5, dur - 0.3), 0, 1);
    handAt(S, -1, 'Head', 0.16, 0.07, lerp(-0.1, 0.09, ph), q2.copy(bL).multiplyScalar(-1).addScaledVector(UP3, 0.2), q3.copy(UP3).multiplyScalar(-1).addScaledVector(bF, 1), 0.2, w);
    nod(S, -0.08 * w);
  } },
  scratch: { dur: 1.9, need: 1, pose(S, w, t) {
    const k = Math.sin(t * 14) * 0.02;
    handAt(S, -1, 'Head', -0.02, 0.12 + k, 0.04, q2.copy(bL).multiplyScalar(-0.8).addScaledVector(UP3, 0.2).addScaledVector(bF, -0.4), q3.copy(bF), 0.6, w);
    addTurn(S.B.Head, bF, 0.12 * w); nod(S, 0.1 * w);
  } },
  phone: { dur: 3.6, need: 1, pose(S, w, t, dur, hm, R) {   // a look at the phone, head down, thumb going
    bend(S, 0.03 * w, 0.05 * w); addTurn(S.B.Neck, bL, 0.22 * w); nod(S, 0.3 * w);
    handAt(S, -1, 'Spine2', 0.3, -0.04 + Math.sin(t * 1.3) * 0.006, -0.03, q2.copy(bF).multiplyScalar(0.7).addScaledVector(UP3, 0.45).addScaledVector(bL, -0.45), q3.copy(UP3).addScaledVector(bL, -0.3), 0.55, w);
    phoneOn(S, w > 0.5);
  } },
  knees: { dur: 3.0, need: 2, pose(S, w, t) {   // out of breath: hands on the knees, the back heaving
    const h = Math.sin(t * 7.5) * 0.03;
    bend(S, 0.4 * w, 0.28 * w + h * w, 0.36 * w); nod(S, -0.5 * w); addTurn(S.B.Neck, bL, -0.22 * w);
    for (const sd of [1, -1]) { const kn = S.B[sd > 0 ? 'RightLeg' : 'LeftLeg']; if (!kn) continue; kn.getWorldPosition(q1).addScaledVector(UP3, 0.13).addScaledVector(bF, 0.06); ik(S, sd, q1, q2.copy(UP3).multiplyScalar(-1).addScaledVector(bF, 0.5), q3.copy(bL).multiplyScalar(-sd), 0.4, w); }
  } },
  shuffle: { dur: 2.6, need: 0, pose(S, w, t) {   // bursting for the loo: knees together, hopping foot to foot
    const s = Math.sin(t * 6.5);
    addTurn(S.B.Hips, bF, 0.05 * s * w); if (S.B.LeftUpLeg) { addTurn(S.B.LeftUpLeg, bF, (-0.05 * s - 0.05) * w); addTurn(S.B.RightUpLeg, bF, (-0.05 * s + 0.05) * w); }
    bend(S, 0.05 * w, 0.04 * w); nod(S, 0.05 * w);
  } },
};
// a hand pressed on the bleeding arm (the right upper arm, the left hand over it)
function holdArm(S, w) {
  handAt(S, -1, 'RightArm', 0.06, -0.12, 0.02, q2.copy(bL).multiplyScalar(-1).addScaledVector(bF, -0.35), q3.copy(UP3).addScaledVector(bF, 0.3), 0.7, w);
  bend(S, 0.03 * w, 0.03 * w);
}
// badly hurt: the hands won't keep still (the gun shakes with them)
function shaky(S, w, t, seed) {
  if (!S.B.LeftForeArm) return;
  const a = 0.028 * w;
  addTurn(S.B.LeftForeArm, bF, Math.sin(t * 31 + seed) * a); addTurn(S.B.RightForeArm, bF, Math.sin(t * 27 + seed * 2) * a);
  if (S.B.LeftHand) { addTurn(S.B.LeftHand, bL, Math.sin(t * 37 + seed) * a * 0.8); addTurn(S.B.RightHand, bL, Math.sin(t * 41 + seed) * a * 0.8); }
}

// ---- torso: runs in Soldier.update (soldier.js hook), on top of the captured clip, before the arms aim
// f: { puff 0..1, cold 0..1, tired, limp, loo } ; the breath phase lives on the soldier (S._bph)
function torso(S, dt, f) {
  const B = S.B; if (!B.Spine2 || !B.Head) return;
  axes(S);
  const actW = S.act && S.acts[S.act] ? clamp(S.acts[S.act].w, 0, 1) : 0, free = 1 - actW; if (free < 0.05) return;
  const moving = S.speed > 0.35, t = C.t || 0;
  // breathing hard: the chest and the shoulders heave
  if (f.puff > 0.04) {
    S._bph = ((S._bph || 0) + dt * Math.PI * 2 * lerp(0.3, 1.35, f.puff)) % (Math.PI * 2);
    const br = Math.sin(S._bph) * lerp(0.008, 0.06, f.puff) * free;
    addTurn(B.Spine2, bL, -br); if (B.Neck) addTurn(B.Neck, bL, br * 0.6);
    if (B.LeftShoulder) { addTurn(B.LeftShoulder, bF, -br * 0.9); addTurn(B.RightShoulder, bF, br * 0.9); }
  }
  // cold: shivering (small and fast), shoulders up
  if (f.cold > 0.02) {
    const c = f.cold * free;
    addTurn(B.Spine2, bF, Math.sin(t * 37) * 0.012 * c); addTurn(B.Spine1, bL, Math.sin(t * 29) * 0.008 * c);
    if (B.LeftShoulder) { addTurn(B.LeftShoulder, bF, -0.06 * c); addTurn(B.RightShoulder, bF, 0.06 * c); }
  }
  // tired: a slump, the head heavy (standing about)
  if (f.tired > 0.02 && !moving) { bend(S, 0.03 * f.tired * free, 0.04 * f.tired * free); nod(S, 0.07 * f.tired * free); }
  // hurt: one leg favoured, the body dips over the other (the feet stay planted: the thighs counter-turn)
  if (f.limp > 0.02 && moving && B.LeftUpLeg) {
    const ph = Math.sin((S.phase || 0) * Math.PI * 2), hA = 0.075 * ph * f.limp * free;
    addTurn(B.Hips, bF, hA); addTurn(B.LeftUpLeg, bF, -hA); addTurn(B.RightUpLeg, bF, -hA); addTurn(B.Spine1, bF, -0.065 * ph * f.limp * free);
    addTurn(B.Spine, bL, 0.04 * f.limp * free);
  }
  // need the loo: a tight, knees-in little walk
  if (f.loo > 0.02 && moving && B.LeftUpLeg) {
    const k = f.loo * free;
    addTurn(B.LeftUpLeg, bF, -0.045 * k); addTurn(B.RightUpLeg, bF, 0.045 * k); bend(S, 0.035 * k, 0.02 * k);
  }
}

// ---------------------------------------------------------------- the phone in the hand (the same design as the townspeople's)
let phoneTex = null, phoneCv = null;
function drawPhone() {
  if (!phoneCv) { phoneCv = document.createElement('canvas'); phoneCv.width = 64; phoneCv.height = 134; }
  const g = phoneCv.getContext('2d'), z = ZA(), h = z && z.G ? z.G.hour || 12 : 12, hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  const gr = g.createLinearGradient(0, 0, 64, 134); gr.addColorStop(0, '#1d3557'); gr.addColorStop(0.6, '#3d5a80'); gr.addColorStop(1, '#98c1d9'); g.fillStyle = gr; g.fillRect(0, 0, 64, 134);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = 'bold 17px Helvetica, Arial, sans-serif'; g.fillText(`${hh}:${String(mm).padStart(2, '0')}`, 32, 34);
  g.font = '6px Helvetica, Arial, sans-serif'; g.fillText('No service', 32, 43);
  for (const y of [56, 78, 100]) { g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(5, y, 54, 17); g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(9, y + 4, 24, 3); g.fillRect(9, y + 10, 38, 2); }
  g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(22, 126, 20, 2);
  if (!phoneTex) { phoneTex = new THREE.CanvasTexture(phoneCv); phoneTex.colorSpace = THREE.SRGBColorSpace; } else phoneTex.needsUpdate = true;
  return phoneTex;
}
const sclV = V();
function phoneOn(S, on) {
  if (on && !S._bdPhone) {
    const hb = S.B.LeftHand; if (!hb) return;
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.148, 0.009), new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.35, metalness: 0.4 })); g.add(b);
    const cam = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.003, 12), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.1, metalness: 0.6 })); cam.rotation.x = Math.PI / 2; cam.position.set(-0.022, 0.058, -0.0055); g.add(cam);   /* the camera lens on the back */
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.064, 0.134), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: drawPhone(), emissiveIntensity: 0.8, roughness: 0.2 })); s.position.z = 0.0048; g.add(s);
    hb.updateWorldMatrix(true, false); hb.getWorldScale(sclV); hb.add(g);
    g.scale.set(1 / sclV.x, 1 / sclV.y, 1 / sclV.z); g.position.set(0, 0.085 / sclV.y, 0.03 / sclV.z); g.rotation.set(-1.35, 0, 0);
    S._bdPhone = g;
  }
  if (S._bdPhone) S._bdPhone.visible = !!on;
}

// ---------------------------------------------------------------- the local player
let LS = null;                 // the player's Soldier
let runSeen = null, lastHour = null, lastWater = null, lastHp = null, lastKills = 0, lastStam = null;
const L = { idle: null, still: 0, nextIdle: 6, sprintT: 0, armW: 0, smellT: 0, sitT: 0, bits: 0, sendT: 0, beatT: 0, hudT: 0, pantT: 0 };
const said = {}; const first = {};
const isGun = id => !!(id && WEAPONS[id]);
const handMode = w => (!w || w === 'fists') ? 2 : isGun(w) ? 0 : 1;
function note(key, gap, text, tip, ic) {
  const G = ZA().G; if ((said[key] || 0) > G.t) return; said[key] = G.t + gap;
  try { A().think(text, 3.4); if (tip && !first[key]) { first[key] = 1; A().toast(tip, 'grey', ic); } } catch { }
}
function zNear(x, z, r) { const L2 = ZA().Z.list; for (const u of L2) if (u.active && u.alive && (u.s.pos.x - x) ** 2 + (u.s.pos.z - z) ** 2 < r * r) return true; return false; }
function nearFire(p) {
  const W = ZA().world;
  for (const h of W.hazards || []) if (!h.off && h.kind === 'fire' && (h.x - p.x) ** 2 + (h.z - p.z) ** 2 < 42) return true;
  for (const e of W.emitters || []) if (!e.off && (e.pool || e.grill || e.kind === 'fire') && (e.x - p.x) ** 2 + (e.z - p.z) ** 2 < 30) return true;
  return false;
}
const playing = G => ['play', 'bag', 'note', 'phone'].includes(G.state) && G.phase && G.phase !== 'title';

function tick(dt) {
  const z = ZA(); if (!z || !z.G) return;
  const G = z.G, P = z.P, W = z.world;
  chainPup();
  if (G.runId !== runSeen) { runSeen = G.runId; fresh(); lastHour = null; L.idle = null; L.still = 0; for (const k in said) said[k] = 0; }
  if (!P || !P.s) return;
  LS = P.s;
  const S = P.s;
  if (!P.alive || !playing(G)) { lastHour = G.hour; lastWater = G.water; lastHp = P.hp; lastStam = G.stam; endIdle(true); eyes(0, dt); hud(dt, false); return; }
  const k = dk(), posed = ACT.posed(), PZ = ACT.pose, lying = posed === 'lie';
  let driving = false; try { driving = !!(z.DRIVE && z.DRIVE.active()); } catch { }
  // ---- the clock: how many in-game hours passed this frame (a sleep jumps it)
  let dh = 0; if (lastHour != null) { dh = G.hour - lastHour; if (dh < -12) dh += 24; if (dh < 0) dh = 0; } lastHour = G.hour;
  const big = dh > 0.4;   // the clock jumped (sleep, a skip)
  const gh = big ? 0 : dh;
  const night = G.hour >= 22 || G.hour < 6;
  const inside = !!G.inside || (G.insideK || 0) > 0.5 || driving;
  // ---- tiredness: up over the day (faster at night, and running), down lying in a bed (the hours you sleep)
  if (lying) { rest(dh + dt / 40); }
  else ST.tired = clamp(ST.tired + gh * 3.6 * (night ? 1.6 : 1) * k + dt * ST.puff * 0.012 * k, 0, 100);
  // ---- bladder: slowly, and with every drink
  const dw = lastWater != null ? G.water - lastWater : 0; lastWater = G.water;
  if (dw > 0.5 && dw < 80) ST.bladder += dw * 0.32 * (0.6 + 0.4 * k);
  ST.bladder = clamp(ST.bladder + gh * 4.5 * k, 0, 100);
  // on the toilet a few seconds (the bathroom module calls relieve() too; this is the fallback)
  if (posed === 'sit' && PZ && PZ.inst && PZ.inst.rec && PZ.inst.rec.kind === 'toilet' && PZ.phase === 'on' && !(PZ.inst.def && PZ.inst.def.id === 'bath.toilet')) { L.sitT += dt; if (L.sitT > 3 && ST.bladder > 20) relieve(); } else L.sitT = 0;
  // ---- dirt: fights, getting hurt, bleeding, mud in the rain; the rain rinses a little
  const kills = (G.stats && G.stats.kills) || 0; if (kills > lastKills && kills - lastKills < 20) ST.dirt += (kills - lastKills) * 2.4 * k; lastKills = kills;
  if (lastHp != null && P.hp < lastHp - 0.5) ST.dirt += (lastHp - P.hp) * 0.3 * k; lastHp = P.hp;
  if (G.bleed > 0) ST.dirt += dt * 0.25 * k;
  const rain = W.rain || 0, moving = S.speed > 0.35, out = !inside;
  if (out && moving && rain > 0.2) ST.dirt += dt * rain * 0.12 * k;
  if (out && moving && (W.mapId === 'jungle' || W.mapId === 'desert')) ST.dirt += dt * 0.025 * k;
  if (out && rain > 0.35 && ST.dirt > 25) ST.dirt -= dt * rain * 0.04;
  ST.dirt = clamp(ST.dirt, 0, 100);
  // ---- wet: rain (and snow) on you outdoors; dries indoors, by a fire, slowly in the open
  let WX = null; try { WX = window.ZA_EV && window.ZA_EV.WXS; } catch { }
  const snow = WX ? WX.snow || 0 : 0, fire = nearFire(S.pos);
  if (performance.now() - wetExtT < 1500) { /* [integ] the wardrobe sets it (the raincoat keeps you dry); a fire still dries you */ if (fire && !(out && rain > 0.05)) ST.wet -= dt / 35; }
  else if (out && rain > 0.05) ST.wet += dt * rain / 50;
  else if (out && snow > 0.05) ST.wet += dt * snow / 200;
  else ST.wet -= dt / (fire ? 35 : inside ? 140 : 360);
  ST.wet = clamp(ST.wet, 0, 1);
  // ---- temperature: the snow's cold (events.js), wet clothes, the night air; the sun (desert / jungle), running; what you wear
  const ins = ST.insulation, day = W.daylight ?? (1 - (W.night || 0));
  const cold = (WX ? WX.cold || 0 : 0) * (1 - 0.55 * ins) + ST.wet * (out ? 0.5 : 0.25) * (1 - 0.4 * ins) * (fire ? 0.3 : 1) + (out ? (W.night || 0) * (W.mapId === 'desert' ? 0.22 : 0.1) * (1 - 0.6 * ins) : 0);
  let heat = out ? day * (W.mapId === 'desert' ? 0.78 : W.mapId === 'jungle' ? 0.55 : 0.12) * (1 - Math.min(1, rain * 1.5)) * (1 - snow) : 0;
  heat += ST.puff * 0.3 + (fire ? 0.12 : 0); heat *= 1 + ins * 0.6;
  const target = clamp(heat - cold, -1, 1);
  ST.temp += (target - ST.temp) * Math.min(1, dt / 18);
  // ---- out of breath: sprinting fills it, standing empties it
  const sprint = S.speed > (S.vw || 1.5) * 1.6;
  if (sprint) { L.sprintT += dt; ST.puff = Math.min(1, ST.puff + dt / 9); } else { ST.puff = Math.max(G.stam < 20 ? 0.7 : 0, ST.puff - dt / (moving ? 12 : 7)); }
  if (!sprint && L.sprintT > 4 && ST.puff > 0.5 && L.pantT < G.t) { L.pantT = G.t + 10; L.kneesBy = G.t + 2.5; A().sound('r/v_pant', null, { n: 11, gain: 0.32 * (0.5 + ST.puff * 0.5) }); }
  if (L.kneesBy && G.t < L.kneesBy && S.speed < 0.25 && !L.idle && !posed && handMode(G.weapon) === 2 && !zNear(S.pos.x, S.pos.z, 10)) { L.kneesBy = 0; startIdle('knees'); }   /* stopped after a long sprint: hands on the knees */
  if (!sprint) L.sprintT = Math.max(0, L.sprintT - dt * 2);
  // ---- effects (gentle): stamina comes back slower when tired, bursting, frozen or overheated
  const pen = clamp((0.32 * k01(ST.tired, 55, 100) + 0.12 * k01(ST.bladder, 75, 100) + 0.18 * k01(-ST.temp, 0.35, 1) + 0.1 * k01(ST.temp, 0.5, 1)) * k, 0, 0.55);
  if (lastStam != null && !lying) { const dS = G.stam - lastStam; if (dS > 0 && dS < 30 * dt + 0.5 && pen > 0.01) G.stam = Math.max(lastStam, G.stam - dS * pen); }
  lastStam = G.stam;
  if (ST.temp > 0.5) G.water = Math.max(0, G.water - dt * 0.01 * k * k01(ST.temp, 0.5, 1));   // sweating it out
  // very dirty: the dead smell you a few metres further off (a faint "noise" where you stand, now and then)
  if (ST.dirt >= 70 && G.phase === 'outbreak' && (L.smellT -= dt) <= 0) { L.smellT = 2.5; A().noise({ x: S.pos.x, y: S.pos.y, z: S.pos.z }, (2 + 5 * k01(ST.dirt, 70, 100)) * k); }
  // ---- thoughts (each now and then, never spammy) and a tip the first time
  if (ST.bladder >= 70 && !lying) note('bl1', 200, pickOne(['I need the toilet.', 'I really need to pee...', 'Gotta find a bathroom.']), 'Need the toilet: use any toilet, or a bush outside (E)', 'bdLoo');
  if (ST.bladder >= 92) note('bl2', 150, pickOne(['I REALLY need to go. Now.', 'Bathroom. Bush. Anything!']), null);
  if (ST.tired >= 70 && !lying) note('ti1', 240, pickOne(['I\'m so tired...', 'I can barely keep my eyes open.', 'I need to sleep. A bed, anywhere.']), 'Tired: sleep in a bed (or your safehouse bed)', 'bdTired');
  if (ST.dirt >= 75) note('dirt', 260, pickOne(['Ugh. I stink. They can probably smell me.', 'I\'m covered in... everything. I need a shower.']), 'Very dirty: the dead can smell you. A shower fixes it', 'bdDirt');
  if (ST.temp <= -0.45) note('cold', 200, pickOne(['Brrr... so cold.', 'My hands are freezing.']), 'Cold: get indoors, by a fire, or into warmer clothes', 'bdCold');
  if (ST.temp >= 0.55) note('hot', 220, pickOne(['It\'s so hot...', 'This heat... I need some shade and water.']), 'Hot: find shade or go indoors; you get thirsty faster', 'bdHot');
  if (ST.wet >= 0.65 && out) note('wet', 260, pickOne(['Soaked right through.', 'I\'m dripping wet.']), 'Wet clothes make you cold: get inside or change', 'bdWet');
  // ---- the little things you do
  idleTick(dt, G, P, S, posed, driving);
  sync(dt, G, P);
  eyes(lying ? 0 : k01(ST.tired, 58, 100), dt);
  hud(dt, true);
}

// ---- idles: pick one now and then when you're standing about
function wantIdle(G, P, S) {
  const hm = handMode(G.weapon), list = [];
  const add = (k, w) => { if (w > 0 && IDLE[k].need <= hm) list.push([k, w]); };
  add('yawn', ST.tired >= 50 ? 3 + ST.tired / 30 : 0);
  add('stretch', ST.tired >= 30 ? 1 : 0.25);
  add('rub', ST.temp <= -0.3 ? 5 : 0);
  add('brow', ST.temp >= 0.4 ? 4 : 0);
  add('scratch', 0.6 + (ST.dirt >= 40 ? 2 : 0));
  add('phone', G.phase === 'calm' ? 2 : 0.8);
  add('shuffle', ST.bladder >= 75 ? 4 : 0);
  if (ST.puff > 0.4) add('knees', 3);
  let sum = 0; for (const [, w] of list) sum += w; let r = Math.random() * sum;
  for (const [k, w] of list) { if ((r -= w) <= 0) return k; }
  return null;
}
function startIdle(k) {
  const z = ZA(), G = z.G, S = z.P.s, I = IDLE[k]; if (!I) return;
  L.idle = { k, t: 0, dur: I.dur * rnd(0.92, 1.1), w: 0, out: false };
  if (k === 'phone') drawPhone();
  if (I.snd) A().sound(I.snd, null, { n: I.sn, gain: 0.32 });
  L.still = 0; L.nextIdle = rnd(7, 14) * (ST.tired > 60 || ST.temp < -0.3 || ST.bladder > 75 ? 0.6 : 1);
  void G; void S;
}
function endIdle(now = false) { if (!L.idle) return; if (now) { L.idle = null; if (LS) phoneOn(LS, false); } else L.idle.out = true; }
function idleTick(dt, G, P, S, posed, driving) {
  const busy = !!posed || driving || !!G.search || !!G.hand || !!G.grabbedBy || G.state !== 'play' || G.mouse.left || G.mouse.right || G.scoped || (S.act && S.acts[S.act] && S.acts[S.act].w > 0.05) || !!S.up || (ZA().HANDS && ZA().HANDS.busy && ZA().HANDS.busy());
  const still = S.speed < 0.25 && S.jump.st === 'ground';
  if (busy || !still) { L.still = 0; endIdle(busy && !!posed); }
  else L.still += dt;
  if (!L.idle && L.still > 3 && (L.nextIdle -= dt) <= 0 && !zNear(S.pos.x, S.pos.z, 12)) { const k = wantIdle(G, P, S); if (k) startIdle(k); else L.nextIdle = 5; }
  const I = L.idle;
  if (I) {
    I.t += dt;
    if (I.t > I.dur) I.out = true;
    I.w = clamp(I.w + (I.out ? -dt / 0.3 : dt / 0.35), 0, 1);
    if (I.out && I.w <= 0) { L.idle = null; phoneOn(S, false); }
  }
  // the arms (after everything else posed them this frame)
  axes(S);
  const hm = handMode(G.weapon), e = L.idle ? L.idle.w * L.idle.w * (3 - 2 * L.idle.w) : 0;
  if (L.idle && e > 0.002) IDLE[L.idle.k].pose(S, e, L.idle.t, L.idle.dur, hm);
  else phoneOn(S, false);
  const wantArm = G.bleed > 0 && hm >= 1 && !busy && !(L.idle && L.idle.k !== 'rub' && L.idle.k !== 'shuffle');
  L.armW = clamp(L.armW + (wantArm ? dt / 0.4 : -dt / 0.3), 0, 1);
  if (L.armW > 0.01) holdArm(S, L.armW);
  if (P.hp < 30 && !posed) shaky(S, k01(30 - P.hp, 0, 20) * 0.7 + 0.3, C.t || G.t, 1.3);
}
// the torso flags for a body (local: from the state; a friend: from what they sent)
function flagsLocal(P) {
  const G = ZA().G;
  return { puff: ST.puff, cold: k01(-ST.temp, 0.3, 0.9), tired: k01(ST.tired, 65, 100), limp: P.hp < 35 ? k01(35 - P.hp, 0, 20) * 0.6 + 0.4 : 0, loo: k01(ST.bladder, 72, 95), bleed: G.bleed > 0 };
}
const F0 = { puff: 0, cold: 0, tired: 0, limp: 0, loo: 0 };
function flagsBits(b) { return { puff: b & 16 ? 0.8 : 0, cold: b & 2 ? 0.8 : 0, tired: b & 1 ? 0.7 : 0, limp: b & 8 ? 0.8 : 0, loo: b & 128 ? 0.8 : 0 }; }
// [life:body] soldier.js: after a body's own animation
Soldier.bodyHook = function (S, dt) {
  if (S === LS) {
    const z = ZA(); if (!z || !z.P || !z.P.alive || !playing(z.G) || ACT.posed()) return;
    torso(S, dt, flagsLocal(z.P));
  } else if (S._bodyId != null) {
    const R = REM.get(S._bodyId); if (!R || !R.b) return;
    torso(S, dt, flagsBits(R.b) || F0);
  }
};

// ---------------------------------------------------------------- online: friends see it
const REM = new Map();   // player id -> { b: bits, i: idle key, t, dur, w }
function bitsNow(P) {
  const G = ZA().G; let b = 0;
  if (ST.tired >= 70) b |= 1; if (ST.temp <= -0.35) b |= 2; if (ST.temp >= 0.45) b |= 4; if (P.hp < 35) b |= 8;
  if (ST.puff > 0.4) b |= 16; if (P.hp < 30) b |= 32; if (G.bleed > 0) b |= 64; if (ST.bladder >= 75) b |= 128;
  return b;
}
let sentIdle = null;
function sync(dt, G, P) {
  if (!ACT.A.mp) return;
  const b = bitsNow(P), ik = L.idle && !L.idle.out ? L.idle.k : '';
  L.sendT -= dt; L.beatT -= dt;
  if ((b !== L.bits || ik !== sentIdle) && L.sendT <= 0 || (L.beatT <= 0 && (b || ik))) {
    L.bits = b; sentIdle = ik; L.sendT = 0.3; L.beatT = 8;
    try { NET.event('body', { b, i: ik, d: L.idle ? +L.idle.dur.toFixed(2) : 0 }); } catch { }
  }
}
try {
  NET.on('event', m => {
    const d = m && m.d; if (!d || d.k !== 'ev' || d.type !== 'body' || !d.data || m.from == null || m.from === NET.localId) return;
    const o = REM.get(m.from) || { b: 0, i: '', t: 0, dur: 0, w: 0 };
    o.b = d.data.b | 0;
    const i = IDLE[d.data.i] ? d.data.i : '';
    if (i && i !== o.i) { o.t = 0; o.dur = +d.data.d || IDLE[i].dur; o.w = 0; const R = remoteR(m.from); if (IDLE[i].snd && R) A().sound(IDLE[i].snd, { x: R.s.pos.x, y: R.s.pos.y + 1.6, z: R.s.pos.z }, { n: IDLE[i].sn, gain: 0.35, ref: 2 }); }
    o.i = i; REM.set(m.from, o);
  });
} catch (e) { console.warn('[body] net', e); }
const RS = new Map();   // player id -> R (puppet), seen in pupPost
const remoteR = id => RS.get(id) || null;
function remotePost(p, R, a, dt) {
  const S = R.s; if (!S) return;
  S._bodyId = p.id; RS.set(p.id, R);
  const o = REM.get(p.id); if (!o) return;
  if (!R.u.alive || R.veh) { phoneOn(S, false); return; }
  axes(S);
  const hm = handMode(a[12]);
  if (o.i) { o.t += dt; if (o.t > o.dur) o.i = ''; }
  o.w = clamp(o.w + (o.i ? dt / 0.35 : -dt / 0.3), 0, 1);
  if (o.w > 0.002 && (o.i || o.last)) { if (o.i) o.last = o.i; const I = IDLE[o.last]; if (I && I.need <= hm) I.pose(S, o.w * o.w * (3 - 2 * o.w), o.t, o.dur, hm); }
  if (o.w <= 0.002 || o.last !== 'phone') phoneOn(S, false);
  if (o.w <= 0.002) o.last = '';
  if (o.b & 64 && hm >= 1 && !o.i) holdArm(S, 0.95);
  if (o.b & 32) shaky(S, 0.8, C.t || 0, p.id * 0.7);
}
// net.js has one post-pose slot (mp.js uses it): chain ours after whatever's there
function chainPup() {
  const H = NET.pupHooks; if (!H || (H.post && H.post._body)) return;
  const prev = H.post;
  const f = (p, R, a, dt, lean) => { if (prev) prev(p, R, a, dt, lean); try { remotePost(p, R, a, dt); } catch (e) { if (!f.err) { f.err = 1; console.error('[body] remote', e); } } };
  f._body = true; if (prev) for (const k of Object.keys(prev)) if (k[0] === '_' && k !== '_body') f[k] = prev[k];   /* [life] keep the other wrappers' marks (carry.js): no endless re-wrapping */ H.post = f;
}

// ---------------------------------------------------------------- tired eyes: soft edges, a heavy blink now and then
let eyeEl = null, eyeK = -1, lidT = 4;
function eyes(k, dt) {
  if (!eyeEl) {
    eyeEl = document.createElement('div'); eyeEl.id = 'bdEyes';
    eyeEl.innerHTML = (C.mobile ? '' : '<i class="bl"></i>') + '<i class="vg"></i><i class="lt"></i><i class="lb"></i>';
    document.body.appendChild(eyeEl);
  }
  const kk = Math.round(k * 40) / 40;
  if (kk !== eyeK) { eyeK = kk; eyeEl.style.setProperty('--k', kk); eyeEl.style.setProperty('--b', (kk * 2.6).toFixed(2) + 'px'); eyeEl.classList.toggle('on', kk > 0); }
  if (k > 0.6) { lidT -= dt; if (lidT <= 0) { lidT = rnd(6, 11) * (1.4 - k * 0.6); eyeEl.classList.add('blink'); setTimeout(() => eyeEl && eyeEl.classList.remove('blink'), 650); } }
}

// ---------------------------------------------------------------- HUD: small icons beside the vitals, only when they matter
let hudEl = null;
function hud(dt, on) {
  if ((L.hudT -= dt) > 0) return; L.hudT = 0.25;
  if (!hudEl || !hudEl.isConnected) {
    const v = document.getElementById('vitals'); if (!v) return;
    hudEl = document.createElement('div'); hudEl.id = 'vBody'; v.appendChild(hudEl);
  }
  const chips = [];
  if (on) {
    const add = (ic, name, lvl, fill, tip) => chips.push(`<span class="bd ${lvl > 1 ? 'hi' : ''}" title="${tip}">${icon(ic)}<b>${name}</b><i style="width:${Math.round(clamp(fill, 0, 1) * 100)}%"></i></span>`);
    if (ST.bladder >= 60) add('bdLoo', 'TOILET', ST.bladder >= 88 ? 2 : 1, ST.bladder / 100, 'Need the toilet: any toilet, or a bush outside');
    if (ST.tired >= 55) add('bdTired', 'TIRED', ST.tired >= 85 ? 2 : 1, ST.tired / 100, 'Tired: sleep in a bed');
    if (ST.dirt >= 60) add('bdDirt', 'DIRTY', ST.dirt >= 85 ? 2 : 1, ST.dirt / 100, 'Dirty: the dead smell you. Take a shower');
    if (ST.temp <= -0.3) add('bdCold', 'COLD', ST.temp <= -0.6 ? 2 : 1, -ST.temp, 'Cold: get warm');
    else if (ST.temp >= 0.42) add('bdHot', 'HOT', ST.temp >= 0.7 ? 2 : 1, ST.temp, 'Hot: shade, water');
    if (ST.wet >= 0.3) add('bdWet', 'WET', ST.wet >= 0.75 ? 2 : 1, ST.wet, 'Wet clothes: you get cold');
  }
  const h = chips.join('');
  if (hudEl._h !== h) { hudEl._h = h; hudEl.innerHTML = h; hudEl.classList.toggle('on', !!h); }
}
function css() {
  if (document.getElementById('bdCss')) return;
  const st = document.createElement('style'); st.id = 'bdCss';
  st.textContent = `
#vBody { display: none; flex-wrap: wrap; gap: 5px; margin-top: 8px; pointer-events: none; }
#vBody.on { display: flex; }
#vBody .bd { position: relative; overflow: hidden; display: inline-flex; align-items: center; gap: 4px; height: 20px; padding: 0 6px 1px 4px; border-radius: 2px;
  background: rgba(255,255,255,.06); border: 1px solid rgba(255,210,122,.28); box-shadow: inset 0 1px 0 rgba(255,255,255,.1); color: #e8c98a;
  font: 500 10.5px/1 Oswald, system-ui, sans-serif; letter-spacing: .1em; white-space: nowrap; }
#vBody .bd .ic { width: 13px; height: 13px; flex: none; }
#vBody .bd i { position: absolute; left: 0; bottom: 0; height: 2px; background: linear-gradient(90deg, #a8722a, #e0a84e); opacity: .85; }
#vBody .bd.hi { color: #ffb4a4; border-color: rgba(255,90,64,.5); animation: bdHi 1.1s ease-in-out infinite alternate; }
#vBody .bd.hi i { background: linear-gradient(90deg, #8a1810, #ff5a40); }
@keyframes bdHi { from { box-shadow: inset 0 1px 0 rgba(255,255,255,.1); } to { box-shadow: inset 0 1px 0 rgba(255,255,255,.1), 0 0 7px rgba(255,90,64,.45); } }
body.touch #vBody { gap: 4px; margin-top: 6px; }
body.touch.phone #vBody .bd { padding: 0 5px 1px; height: 19px; }
body.touch.phone #vBody .bd b { display: none; }
body.touch.phone #vBody .bd .ic { width: 14px; height: 14px; }
@media (prefers-reduced-motion: reduce) { #vBody .bd.hi { animation: none; } }
#bdEyes { position: fixed; inset: 0; z-index: 3; pointer-events: none; opacity: 0; transition: opacity 1.2s; }
#bdEyes.on { opacity: 1; }
body.isdead #bdEyes, body.paused #bdEyes { opacity: 0 !important; }
#bdEyes i { position: absolute; inset: 0; }
#bdEyes .bl { -webkit-backdrop-filter: blur(var(--b, 0px)); backdrop-filter: blur(var(--b, 0px));
  -webkit-mask-image: radial-gradient(ellipse 72% 70% at 50% 50%, transparent 52%, #000 100%); mask-image: radial-gradient(ellipse 72% 70% at 50% 50%, transparent 52%, #000 100%); }
#bdEyes .vg { background: radial-gradient(ellipse 80% 75% at 50% 50%, transparent 55%, rgba(8,6,4,calc(var(--k, 0) * .55)) 100%); }
#bdEyes .lt, #bdEyes .lb { height: 0; background: linear-gradient(rgba(5,4,3,.92), rgba(5,4,3,.75)); transition: height .28s ease-in; }
#bdEyes .lt { bottom: auto; } #bdEyes .lb { top: auto; background: linear-gradient(rgba(5,4,3,.75), rgba(5,4,3,.92)); }
#bdEyes.blink .lt, #bdEyes.blink .lb { height: 34%; transition: height .32s ease-in; }
`;
  document.head.appendChild(st);
}
try { css(); } catch { }

// ---------------------------------------------------------------- behind a bush (outside, only offered when you need to go)
ACT.A.registerSpot({
  id: 'body.bush', map: '*', radius: 1.6, los: false,   /* (the same point as jungle.js's 'Hide in the bush': aimed at, E asks which) */
  where: W => (W.breakables || []).filter(it => it.kind === 'bush' || it.kind === 'hedge').map(it => ({ x: it.x, z: it.z, y: 0.6, yaw: 0, floorY: (W.groundY && W.groundY(it.x, it.z, 1)) || 0, rec: it })),
  canUse: (G, P, c) => {
    if (ST.bladder < 45 || c.rec.broken || G.inside || G.state !== 'play') return false;
    if (zNear(c.spot.x, c.spot.z, 14)) return 'Not with the dead this close';
    return true;
  },
  label: () => 'Go behind the bush',
  sub: () => 'when you gotta go...',
  use(c) {
    const S = c.S, px = S.pos.x, pz = S.pos.z, yaw = Math.atan2(c.spot.x - px, c.spot.z - pz);
    const d = Math.hypot(c.spot.x - px, c.spot.z - pz);
    let done = false;
    const finish = () => { if (done) return; done = true; relieve(); };
    let trickle = null; const hh = { t: 0 };
    const h = c.pose('stand', { at: { x: c.spot.x, z: c.spot.z, yaw, floorY: S.gy || 0 }, back: clamp(d, 0.75, 1.1), stand: { x: px, z: pz },
      prompt: () => ({ label: 'Done', sub: c.touch ? 'or move the stick' : 'or walk away', go: () => c.leave() }),
      onLeave: () => { if (trickle) trickle.stop(0.3); if (hh.t > 3.2) finish(); } });
    if (!h) return;
    c.sound('r/rummage', c.at, { n: 29, gain: 0.35, ref: 2 });
    c.later(() => { if (h.on) trickle = c.sound('act/d_pour', c.at, { gain: 0.16, rate: 1.25, ref: 1.5 }); }, 1.2);
    c.tick(dt => { if (!h.on) return false; hh.t += dt; if (hh.t > 5) { if (trickle) trickle.stop(0.4); finish(); c.sound('r/rummage', c.at, { n: 29, gain: 0.3, ref: 2 }); c.leave(); return false; } return true; });
    c.noise(c.at, 1.5);
  },
});

ACT.A.tick(dt => { try { tick(dt); } catch (e) { if (!tick.err) { tick.err = 1; console.error('[body]', e); } } return true; });

const BODY = { relieve, clean, rest, setWet, setInsulation, state, snap, restore, get idle() { return L.idle ? L.idle.k : null; }, startIdle, REM };
try { window.BODY = BODY; } catch { }
export default BODY;
